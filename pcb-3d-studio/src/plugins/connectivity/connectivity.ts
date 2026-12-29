/**
 * Connectivity Graph & Net Cross-Probe engine (#8).
 *
 * Pure TypeScript, no DOM. Builds a bipartite component<->net graph (with pin
 * nodes) from whatever the viewer already has: NetSummary/PinSummary/BomRow
 * lists, parsed IPC-2581 geometry, and optionally the raw IPC-2581 XML.
 *
 * Honesty rules:
 *  - Logical connectivity (netlist membership) and physical connectivity
 *    (copper geometry) are tracked separately, each with a confidence.
 *  - Nothing is invented: a connection only exists if a pin record, a
 *    PinRef, a pad, or a trace/hole says so. Traversing *through* a
 *    component in pathfinding is labelled as an unproven logical hop.
 *  - Heuristic findings (short candidates, ground-return proximity, ...)
 *    are labelled `heuristic`; only directly-observed facts are `proven`.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { pointInRing } from '../../core/geometry/predicates';
import type { XmlTokenStream } from '../../core/ipcXmlScanner';
import { detectDifferentialPairs } from '../search/commandIndex';
import { isCopperLayerFunction } from '../../core/layerFunction';
import { inferComponentKind, type ComponentKind } from './componentKind';

export { inferComponentKind, isCapacitorComponent, type ComponentKind } from './componentKind';

/* ------------------------------------------------------------------ types */

export type NetClass =
  | 'power' | 'ground' | 'clock' | 'reset' | 'control' | 'diff-pair'
  | 'bus' | 'test' | 'connector' | 'no-connect' | 'signal' | 'unknown';

export type Confidence = 'proven' | 'likely' | 'heuristic' | 'unknown' | 'estimated';

export interface Evidence {
  kind: string;
  label: string;
  confidence: Confidence;
}

export interface ConnectivityInput {
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml?: string | null;
  /** Optional token stream bound to the exact `rawXml` string. */
  rawTokenStream?: XmlTokenStream | null;
  onProgress?: (stage: string) => void;
}

export interface ConnComponent {
  id: string;
  refDes: string;
  partNumber: string;
  packageName: string;
  side: string;
  mount: string;
  kind: ComponentKind;
  pinIds: string[];
  netIds: string[];
  /** Distinct nets touched. */
  degree: number;
  sources: string[];
}

export interface ConnPin {
  id: string;
  /** `REFDES.number` */
  key: string;
  refDes: string;
  number: string;
  name: string;
  componentId: string;
  netId: string | null;
  netName: string | null;
  isNoConnect: boolean;
  /** Pad layers observed in geometry, if any. */
  padLayers: string[];
  positionMm: { x: number; y: number } | null;
  sources: string[];
}

export type CopperIslandFeatureType = 'trace' | 'pad' | 'hole' | 'polygon';

/** One physical feature belonging to a copper island (representative sample). */
export interface CopperIslandFeature {
  type: CopperIslandFeatureType;
  /** Index into the matching IpcBoardGeometry array (traces/pads/holes/polygons). */
  index: number;
  /**
   * Layer(s) the feature occupies: its own layer for traces/pads/polygons,
   * the resolved span layers for via pads and plated holes. Empty when the
   * layer/span could not be resolved (never guessed).
   */
  layers: string[];
  /** Representative point (mm, board coordinates). */
  x: number;
  y: number;
  /** Pad owner, when the exporter recorded it. */
  refDes?: string;
  pin?: string;
  /** Hole name, when the exporter recorded it. */
  name?: string;
}

/**
 * One disconnected piece of physical copper within a net. Exported on
 * ConnNet only when physicalIslands > 1, so single-island nets (the vast
 * majority) carry no membership payload across the worker/IDB boundary.
 */
export interface CopperIsland {
  /** 1-based, largest island first. */
  index: number;
  /** Total distinct physical features in this island. */
  featureCount: number;
  /** Conductor layers present, in stackup order. */
  layers: string[];
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number };
  featureCounts: Record<CopperIslandFeatureType, number>;
  /** Representative features, capped at COPPER_ISLAND_FEATURE_CAP. */
  features: CopperIslandFeature[];
}

/** Cap on representative features exported per copper island. */
export const COPPER_ISLAND_FEATURE_CAP = 8;

/**
 * Cap on copper islands persisted/exported per net (largest first).
 * A fragmented plane net can have thousands of islands; persisting all
 * of them (each with representative features) would blow the worker/IDB
 * payload. `physicalIslands` and `copperIslandsTotal` keep the true
 * total and `copperIslandsTruncated` the omitted count.
 */
export const COPPER_ISLAND_CAP = 64;

/** Caps for the on-demand color overlay (never persisted). */
export const COPPER_ISLAND_OVERLAY_ISLAND_CAP = 64;
export const COPPER_ISLAND_OVERLAY_FEATURE_CAP = 6000;

/**
 * Island overlay palette (colorblind-leaning categorical set, cycled
 * with the island index label distinguishing repeats past its length).
 */
export const COPPER_ISLAND_COLORS: readonly string[] = [
  '#f43f5e', '#22d3ee', '#facc15', '#4ade80', '#e879f9', '#fb923c',
  '#818cf8', '#2dd4bf', '#f472b6', '#a3e635', '#38bdf8', '#fbbf24',
  '#c084fc', '#34d399', '#f87171', '#60a5fa', '#eab308', '#00c2a8',
  '#fb7185', '#67e8f9', '#fde047', '#86efac', '#d8b4fe', '#fdba74',
];

/** Overlay/legend color for a 1-based copper island index. */
export function copperIslandColor(islandIndex: number): string {
  const i = Math.max(1, Math.floor(islandIndex) || 1) - 1;
  return COPPER_ISLAND_COLORS[i % COPPER_ISLAND_COLORS.length];
}

/**
 * One drawable feature of the copper-island color overlay, built on
 * demand from parsed geometry coordinates (never persisted, no viewer
 * element ids). Traces/polygons carry a polyline/ring in `points`;
 * pads/holes carry a centre plus size. `layers` is conductor-only in
 * stackup order when resolvable, else the raw feature layer(s) so
 * layer-visibility matching still has a name to work with.
 */
export interface CopperIslandOverlayPrimitive {
  islandIndex: number;
  color: string;
  type: CopperIslandFeatureType;
  /** Index into the matching IpcBoardGeometry array. */
  featureIndex: number;
  layers: string[];
  points?: Array<{ x: number; y: number }>;
  /**
   * Polygon primitives only: cutout/anti-pad rings fully inside the
   * pour on a compatible layer, so the overlay triangulation leaves
   * them unfilled. Partially-overlapping cutouts are omitted (they
   * cannot be earcut holes without clipping); connectivity math
   * still excludes them exactly.
   */
  cutouts?: Array<Array<{ x: number; y: number }>>;
  x?: number;
  y?: number;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  rotationDeg?: number;
  shapeKind?: string;
}

export interface CopperIslandOverlayIsland {
  index: number;
  color: string;
  featureCount: number;
  renderedFeatureCount: number;
  layers: string[];
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number };
}

/**
 * Bounded overlay payload for one multi-island net, recomputed from
 * geometry for the selected net only (see buildCopperIslandOverlay).
 * Totals are true counts; rendered/truncated report the caps honestly.
 */
export interface CopperIslandOverlayData {
  netName: string;
  totalIslands: number;
  renderedIslands: number;
  truncatedIslands: number;
  totalFeatures: number;
  renderedFeatures: number;
  truncatedFeatures: number;
  islands: CopperIslandOverlayIsland[];
  primitives: CopperIslandOverlayPrimitive[];
}

export interface ConnNet {
  id: string;
  name: string;
  netClass: NetClass;
  classes: NetClass[];
  evidence: Evidence[];
  confidence: Confidence;
  pinIds: string[];
  componentIds: string[];
  /** Number of pins on the net (logical fanout). */
  fanout: number;
  /** Number of distinct components touched. */
  degree: number;
  /** Conductor (copper) layers only — never DRILL/ROUT/mask/silk/etc. */
  layers: string[];
  layerLengthsMm: Record<string, number>;
  traceLengthMm: number;
  segmentCount: number;
  padCount: number;
  viaCount: number;
  sides: string[];
  hasTestpoint: boolean;
  testpointRefDes: string[];
  hasConnector: boolean;
  isStub: boolean;
  isSinglePin: boolean;
  /** Physical copper islands, or null when geometry cannot tell. */
  physicalIslands: number | null;
  /**
   * Per-island membership diagnostics, largest first, capped at
   * COPPER_ISLAND_CAP. Present only when physicalIslands > 1; absent
   * (not empty) for single-island/unknown nets to bound worker/IDB
   * payload.
   */
  copperIslands?: CopperIsland[];
  /** True island total (= physicalIslands); present with copperIslands. */
  copperIslandsTotal?: number;
  /** Islands omitted by the COPPER_ISLAND_CAP (0 when none omitted). */
  copperIslandsTruncated?: number;
  physicalConfidence: Confidence;
  warnings: string[];
  sources: string[];
}

export interface DiffPairInfo {
  label: string;
  positiveNetId: string;
  negativeNetId: string;
  positiveLengthMm: number;
  negativeLengthMm: number;
  deltaLengthMm: number;
  sharedComponentIds: string[];
  confidence: Confidence;
  evidence: Evidence[];
}

export interface BusGroup {
  name: string;
  netIds: string[];
  indices: number[];
  missingIndices: number[];
  confidence: Confidence;
}

export interface LogicalIsland {
  id: string;
  componentIds: string[];
  netIds: string[];
  pinCount: number;
  isMain: boolean;
}

export interface ConnectorPinMap {
  componentId: string;
  refDes: string;
  partNumber: string;
  pins: Array<{ pinId: string; number: string; name: string; netId: string | null; netName: string | null; netClass: NetClass | null }>;
}

export interface ConnectivityAnalytics {
  componentCount: number;
  netCount: number;
  pinCount: number;
  connectedPinCount: number;
  unconnectedPinIds: string[];
  noConnectPinIds: string[];
  singlePinNetIds: string[];
  stubNetIds: string[];
  danglingPinIds: string[];
  duplicatePinRefs: Array<{ key: string; count: number; netNames: string[] }>;
  pinsOnMultipleNets: Array<{ key: string; netNames: string[] }>;
  /** Nets sorted by fanout desc. */
  fanoutRanking: Array<{ netId: string; fanout: number }>;
  /** Components sorted by distinct-net degree desc. */
  hubs: Array<{ componentId: string; refDes: string; degree: number }>;
  islands: LogicalIsland[];
  isolatedSubcircuits: LogicalIsland[];
  /** Bipartite articulation points: removing them splits the graph. */
  articulationComponentIds: string[];
  criticalNetIds: string[];
  classCounts: Partial<Record<NetClass, number>>;
  diffPairs: DiffPairInfo[];
  buses: BusGroup[];
  testpointCoverage: { coveredNetIds: string[]; uncoveredSignalNetIds: string[]; ratio: number };
  connectorMaps: ConnectorPinMap[];
  maxFanout: number;
  avgFanout: number;
}

export type CheckSeverity = 'error' | 'warning' | 'info';

export interface IntegrityCheck {
  id: string;
  code: string;
  severity: CheckSeverity;
  title: string;
  detail: string;
  confidence: Confidence;
  netId?: string;
  netName?: string;
  componentId?: string;
  pinId?: string;
  evidence: Evidence[];
}

export interface ConnectivityGraph {
  nets: ConnNet[];
  pins: ConnPin[];
  components: ConnComponent[];
  netById: Map<string, ConnNet>;
  pinById: Map<string, ConnPin>;
  componentById: Map<string, ConnComponent>;
  /** Bipartite adjacency: `net:<id>` / `comp:<id>` -> neighbour node ids. */
  adjacency: Map<string, string[]>;
  analytics: ConnectivityAnalytics;
  checks: IntegrityCheck[];
  sources: { pinRecords: boolean; geometry: boolean; rawXml: boolean };
}

import {
  parseIpcConnectivityXml,
} from './connectivityXml';

export {
  CONNECTIVITY_RAW_STREAM_MAX_CHARS,
  parseIpcConnectivityXml,
  type XmlPinRef,
  type XmlComponent,
  type XmlPackage,
  type XmlLayer,
  type XmlConnectivity,
} from './connectivityXml';


/* ------------------------------------------------------------ classification */

const GROUND_RE = /^(gnd|agnd|dgnd|pgnd|sgnd|vss|vssa|vssd|earth|chassis|shield|gnd[_-]?\d*|.*[_-]gnd)$/i;
const POWER_RE = /^(?:(?:vcc|vdd|avdd|dvdd|pvdd|iovdd|vddio|vbat|vbus|vin|vout|vref|vcore|vpll|vccint|vccaux|vccio|vaux|vsys|pwr|power)(?:[_-]?\d+(?:\.\d+)?v\d*|[_-][a-z0-9]*\d+v\d*)?|[pn]?[+-]?\d+(?:\.\d+)?v\d*(?:[_-][a-z0-9]+)*|v\d+v\d*|.*[_-](?:vcc|vdd|avdd|dvdd|pwr))$/i;
const CLOCK_RE = /(^|[_-])(clk|clock|xtal|osc|mclk|sclk|bclk|lrclk|pclk|hse|lse)([_-]|\d|$)/i;
const RESET_RE = /(^|[_-])(rst|reset|nrst|por|mclr|init)([_-]|\d|$)/i;
const CONTROL_RE = /(^|[_-])(en|enable|cs|ss|mosi|miso|sck|scl|sda|int|irq|gpio|ce|oe|we|rd|wr|ale|hold|wp|boot|mode|sel|addr|ctrl|ctl)([_-]|\d|$)/i;
const TEST_RE = /(^|[_-])(tp|test|jtag|swd|swdio|swclk|tdi|tdo|tck|tms|trst|debug|dbg)([_-]|\d|$)/i;
// Anchored whole-name match: Altium writes "No Net" / "No Connect" with a
// space, other tools use NoNet / NO_NET / no-connect / Not Connected.
// Repeated whitespace is normalized before matching. The anchors keep nets
// merely containing those substrings (NO_NET_1, ANONET, NO_CONNECTIVITY)
// from being classified no-connect.
const EXPLICIT_NC_RE = /^(\$none\$?|none|no[\s_-]*net|unused|nc|n\/c|no[\s_-]*connect|not[\s_-]*connected|unconnected|nc\d+)$/i;
const SUFFIX_NC_RE = /.*[_-]nc\d*$/i;
const RELAY_NC_RE = /(?:relay|sw|switch|contact|rly)[_-]nc\d*$/i;
const normalizeNetNameForClassification = (name: string): string =>
  name.trim().replace(/\s+/g, ' ');
const isNoConnectNetName = (name: string): boolean => {
  const normalized = normalizeNetNameForClassification(name);
  return EXPLICIT_NC_RE.test(normalized)
    || (SUFFIX_NC_RE.test(normalized) && !RELAY_NC_RE.test(normalized));
};

export function classifyNetName(name: string): { classes: NetClass[]; evidence: Evidence[] } {
  const classes: NetClass[] = [];
  const evidence: Evidence[] = [];
  const add = (c: NetClass, label: string, conf: Confidence = 'likely') => {
    if (!classes.includes(c)) classes.push(c);
    evidence.push({ kind: 'name', label, confidence: conf });
  };
  const n = normalizeNetNameForClassification(name);
  if (!n) return { classes: ['unknown'], evidence: [{ kind: 'name', label: 'empty net name', confidence: 'unknown' }] };
  if (EXPLICIT_NC_RE.test(n)) add('no-connect', `name "${n}" matches explicit no-connect convention`, 'proven');
  else if (SUFFIX_NC_RE.test(n) && !RELAY_NC_RE.test(n)) add('no-connect', `name "${n}" ends with _NC (verify not a normally-closed contact)`, 'heuristic');
  if (GROUND_RE.test(n)) add('ground', `name "${n}" matches ground convention`);
  else if (POWER_RE.test(n)) add('power', `name "${n}" matches power-rail convention`);
  if (CLOCK_RE.test(n)) add('clock', `name "${n}" contains clock token`);
  if (RESET_RE.test(n)) add('reset', `name "${n}" contains reset token`);
  if (TEST_RE.test(n)) add('test', `name "${n}" contains test/debug token`);
  if (CONTROL_RE.test(n) && !classes.includes('clock')) add('control', `name "${n}" contains control token`, 'heuristic');
  if (classes.length === 0) classes.push('signal');
  return { classes, evidence };
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/* ------------------------------------------------------------------- build */

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    let root = x;
    while (this.parent.has(root) && this.parent.get(root) !== root) root = this.parent.get(root)!;
    let cur = x;
    while (this.parent.has(cur) && this.parent.get(cur) !== root) {
      const next = this.parent.get(cur)!;
      this.parent.set(cur, root);
      cur = next;
    }
    if (!this.parent.has(x)) this.parent.set(x, x);
    return this.parent.get(x) === x ? x : this.find(this.parent.get(x)!);
  }
  union(a: string, b: string): void {
    const ra = this.find(a); const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
  roots(items: Iterable<string>): Set<string> {
    const s = new Set<string>();
    for (const i of items) s.add(this.find(i));
    return s;
  }
}

const qKey = (x: number, y: number, cell = 0.1) => `${Math.round(x / cell)}:${Math.round(y / cell)}`;

interface PhysicalNetInfo {
  layers: Map<string, number>;
  segments: number;
  pads: number;
  vias: number;
  islands: number | null;
  /** Membership diagnostics (capped); set only when islands > 1. */
  copperIslands?: CopperIsland[];
  copperIslandsTotal?: number;
  copperIslandsTruncated?: number;
  /**
   * Full per-island member metadata (largest first, uncapped), retained
   * only when analyzePhysical is asked for overlay membership of one
   * net. Transient: never copied onto ConnNet / persisted.
   */
  islandMembers?: AnchorFeatureMeta[][];
  /** Uncapped island summaries aligned with islandMembers (transient). */
  islandSummaries?: CopperIsland[];
  padLayerByPinKey: Map<string, string[]>;
  padPosByPinKey: Map<string, { x: number; y: number }>;
}

/**
 * Anchor metadata recorded during physical analysis: one entry per
 * distinct physical feature, keyed to the union-find anchor that
 * represents it. Transient (worker-local); only the capped per-island
 * summary is exported, and only for multi-island nets.
 */
interface AnchorFeatureMeta {
  anchorKey: string;
  type: CopperIslandFeatureType;
  index: number;
  layers: string[];
  x: number;
  y: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  refDes?: string;
  pin?: string;
  name?: string;
}

import {
  CONTACT_EPS_MM,
  TRACE_CELL_MM,
  padContactShape,
  resolveSpanLayers,
  pointToOrientedRectDist,
  orientedRectDistance,
  arcPolyline,
  arcTraceBboxMm,
  segEntryDistance,
  pointToSegEntryDistSq,
  rectToSegEntryDist,
  RADIUS_TIER_CAPS_MM,
  radiusTier,
  pointInOrNearPolygon,
  segIntersectT,
  polygonsOverlapOutsideCutouts,
  resolveLayerIndexForCompat,
  layersCompatible,
  walkSegmentGridCells,
  type PadContactShape,
  type SpanResolutionResult,
  type OrientedRect,
  type PolyBox,
  type TraceSegEntry,
  type EndpointEntry,
} from './connectivityGeometry';

export {
  CONTACT_EPS_MM,
  padContactShape,
  resolveSpanLayers,
  distPointToRingBoundary,
  pointToOrientedRectDist,
  segmentToOrientedRectDist,
  rectCorners,
  orientedRectDistance,
  pointExcludedByHole,
  pointInOrNearPolygon,
  segIntersectT,
  polygonsOverlapOutsideCutouts,
  resolveLayerIndexForCompat,
  layersCompatible,
  walkSegmentGridCells,
  type PadContactShape,
  type SpanResolutionResult,
  type OrientedRect,
  type PolyBox,
} from './connectivityGeometry';


interface PhysicalAnalysisResult {
  byNet: Map<string, PhysicalNetInfo>;
  unknownSpanCount: number;
  unknownSpanExamples: string[];
  assumedSpanCount: number;
  assumedSpanExamples: string[];
  partialSpanCount: number;
  partialSpanExamples: string[];
  arcTraceCount: number;
}

function analyzePhysical(
  geom: IpcBoardGeometry,
  opts: { retainIslandMembers?: boolean } = {},
): PhysicalAnalysisResult {
  const byNet = new Map<string, PhysicalNetInfo>();
  let unknownSpanCount = 0;
  const unknownSpanExamples: string[] = [];
  let assumedSpanCount = 0;
  const assumedSpanExamples: string[] = [];
  let partialSpanCount = 0;
  const partialSpanExamples: string[] = [];
  let arcTraceCount = 0;

  const get = (net: string): PhysicalNetInfo => {
    let v = byNet.get(net);
    if (!v) {
      v = { layers: new Map(), segments: 0, pads: 0, vias: 0, islands: null, padLayerByPinKey: new Map(), padPosByPinKey: new Map() };
      byNet.set(net, v);
    }
    return v;
  };
  // Per-net union-find over layer-qualified feature anchor points.
  const ufs = new Map<string, UnionFind>();
  const anchors = new Map<string, Set<string>>();
  const ufFor = (net: string) => {
    let uf = ufs.get(net);
    if (!uf) { uf = new UnionFind(); ufs.set(net, uf); anchors.set(net, new Set()); }
    return uf;
  };
  // Anchors are unique per feature, never quantized by position: sharing
  // an anchor IS a union, so keying by a 0.1 mm cell silently connected
  // stub ends / pads up to ~0.1 mm apart on the same layer, bypassing
  // the exact contact tests (half-widths + CONTACT_EPS_MM) below.
  // Features now join only through those geometry checks (trace-vs-trace
  // capsule distance, endpointTouches, attachMidSegments/Polygons, span
  // overlap), which already cover coincident endpoints and pad-on-trace.
  let nextAnchorId = 0;
  const anchor = (net: string, layer: string, _x: number, _y: number): string => {
    const k = `${layer || '*'}|#${nextAnchorId++}`;
    anchors.get(net)?.add(k);
    return k;
  };
  // One metadata entry per distinct feature (a trace's two endpoint
  // anchors share one entry on the first; VIA fragment pads each record
  // against their group leader's anchor). Grouped by union-find root at
  // the end; discarded unless the net has >1 island.
  const featureMetaByNet = new Map<string, AnchorFeatureMeta[]>();
  const recordFeature = (net: string, meta: AnchorFeatureMeta): void => {
    const list = featureMetaByNet.get(net) ?? [];
    list.push(meta);
    featureMetaByNet.set(net, list);
  };

  // Separate solid copper pours from cutout/anti-pad holes (`isHole === true`).
  // Cutouts apply across ALL nets on compatible layers (empty/different-net anti-pads still exclude copper).
  const polysByNet = new Map<string, PolyBox[]>();
  const allCutoutHoles: PolyBox[] = [];
  if (geom.polygons?.length) {
    for (let i = 0; i < geom.polygons.length; i++) {
      const poly = geom.polygons[i];
      if (poly.points.length < 3) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of poly.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      const box: PolyBox = {
        id: i,
        layerName: poly.layerName,
        net: poly.net ?? '',
        points: poly.points,
        minX,
        minY,
        maxX,
        maxY,
        anchorKey: `poly|${poly.layerName || '*'}|${i}`,
        ...(poly.stepInstance ? { stepInstance: poly.stepInstance } : {}),
      };
      if (poly.isHole) {
        allCutoutHoles.push(box);
        continue;
      }
      if (!poly.net) continue;
      const info = get(poly.net);
      if (poly.layerName && !info.layers.has(poly.layerName)) info.layers.set(poly.layerName, 0);
      ufFor(poly.net).find(box.anchorKey);
      anchors.get(poly.net)?.add(box.anchorKey);
      recordFeature(poly.net, {
        anchorKey: box.anchorKey, type: 'polygon', index: i,
        layers: poly.layerName ? [poly.layerName] : [],
        x: (minX + maxX) / 2, y: (minY + maxY) / 2,
        minX, minY, maxX, maxY,
      });
      const list = polysByNet.get(poly.net) ?? [];
      list.push(box);
      polysByNet.set(poly.net, list);
    }
  }

  // 4 mm per-net spatial grid of solid polygons (also indexes polygon pairs).
  const POLY_CELL_MM = 4;
  const polyGrid = new Map<string, PolyBox[]>();
  const polyOversizedByNet = new Map<string, PolyBox[]>();
  for (const [net, polys] of polysByNet) {
    for (const poly of polys) {
      const minBx = Math.floor((poly.minX - CONTACT_EPS_MM) / POLY_CELL_MM);
      const maxBx = Math.floor((poly.maxX + CONTACT_EPS_MM) / POLY_CELL_MM);
      const minBy = Math.floor((poly.minY - CONTACT_EPS_MM) / POLY_CELL_MM);
      const maxBy = Math.floor((poly.maxY + CONTACT_EPS_MM) / POLY_CELL_MM);
      if ((maxBx - minBx + 1) * (maxBy - minBy + 1) > 256) {
        const list = polyOversizedByNet.get(net) ?? [];
        list.push(poly);
        polyOversizedByNet.set(net, list);
        continue;
      }
      for (let bx = minBx; bx <= maxBx; bx++) {
        for (let by = minBy; by <= maxBy; by++) {
          const gk = `${net}|${bx}:${by}`;
          const list = polyGrid.get(gk) ?? [];
          list.push(poly);
          polyGrid.set(gk, list);
        }
      }
    }
  }
  // Union overlapping same-net polygons via grid candidates (+ oversized vs all),
  // overlap evaluated outside cutouts.
  for (const [net, polys] of polysByNet) {
    if (polys.length < 2) continue;
    const uf = ufFor(net);
    const seenPairs = new Set<string>();
    const consider = (a: PolyBox, b: PolyBox) => {
      if (a.id === b.id) return;
      const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
      if (seenPairs.has(key)) return;
      seenPairs.add(key);
      if (!layersCompatible(a.layerName, b.layerName, geom.layerSides, geom.conductorLayers)) return;
      if (
        a.maxX + CONTACT_EPS_MM < b.minX || b.maxX + CONTACT_EPS_MM < a.minX ||
        a.maxY + CONTACT_EPS_MM < b.minY || b.maxY + CONTACT_EPS_MM < a.minY
      ) return;
      if (polygonsOverlapOutsideCutouts(a, b, allCutoutHoles, geom.layerSides, geom.conductorLayers)) {
        uf.union(a.anchorKey, b.anchorKey);
      }
    };
    for (const poly of polys) {
      const minBx = Math.floor((poly.minX - CONTACT_EPS_MM) / POLY_CELL_MM);
      const maxBx = Math.floor((poly.maxX + CONTACT_EPS_MM) / POLY_CELL_MM);
      const minBy = Math.floor((poly.minY - CONTACT_EPS_MM) / POLY_CELL_MM);
      const maxBy = Math.floor((poly.maxY + CONTACT_EPS_MM) / POLY_CELL_MM);
      if ((maxBx - minBx + 1) * (maxBy - minBy + 1) <= 256) {
        for (let bx = minBx; bx <= maxBx; bx++) {
          for (let by = minBy; by <= maxBy; by++) {
            for (const other of polyGrid.get(`${net}|${bx}:${by}`) ?? []) consider(poly, other);
          }
        }
      }
      for (const other of polyOversizedByNet.get(net) ?? []) consider(poly, other);
    }
  }

  const attachSegmentPolygons = (
    net: string, layer: string,
    x1: number, y1: number, x2: number, y2: number,
    radiusMm: number, selfAnchor: string,
  ) => {
    const polys = polysByNet.get(net) ?? [];
    if (polys.length === 0) return;
    const uf = ufFor(net);
    // Segment bbox expanded by tol; PolyBox min/max are precomputed, so
    // polygons and cutouts whose bbox misses it are skipped before any
    // per-edge collect / point-in-ring work. A cutout outside the expanded
    // bbox cannot intersect the segment, so collect would add nothing.
    const tol = radiusMm + CONTACT_EPS_MM;
    const segMinX = Math.min(x1, x2) - tol;
    const segMaxX = Math.max(x1, x2) + tol;
    const segMinY = Math.min(y1, y2) - tol;
    const segMaxY = Math.max(y1, y2) + tol;
    for (const poly of polys) {
      if (!layersCompatible(layer, poly.layerName, geom.layerSides, geom.conductorLayers)) continue;
      if (segMaxX < poly.minX || segMinX > poly.maxX ||
          segMaxY < poly.minY || segMinY > poly.maxY) continue;
      const rx = x2 - x1, ry = y2 - y1;
      const ts = [0, 1];
      const collect = (ring: ReadonlyArray<{ x: number; y: number }>) => {
        for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
          const t = segIntersectT(x1, y1, rx, ry, ring[l].x, ring[l].y, ring[k].x - ring[l].x, ring[k].y - ring[l].y);
          if (t !== null) ts.push(t);
        }
      };
      collect(poly.points);
      for (const h of allCutoutHoles) {
        if (!layersCompatible(layer, h.layerName, geom.layerSides, geom.conductorLayers)) continue;
        if (segMaxX < h.minX || segMinX > h.maxX ||
            segMaxY < h.minY || segMinY > h.maxY) continue;
        collect(h.points);
      }
      ts.sort((m, n) => m - n);
      const probes: number[] = [...ts];
      for (let k = 0; k + 1 < ts.length; k++) probes.push((ts[k] + ts[k + 1]) / 2);
      if (probes.some((t) => pointInOrNearPolygon(x1 + rx * t, y1 + ry * t, poly, radiusMm, allCutoutHoles, geom.layerSides, undefined, radiusMm, geom.conductorLayers))) {
        uf.union(selfAnchor, poly.anchorKey);
      }
    }
  };

  const layerMatches = (candidate: string, layer: string | readonly string[]): boolean => {
    if (typeof layer === 'string') {
      return layer === '*' || layersCompatible(layer, candidate, geom.layerSides, geom.conductorLayers);
    }
    return layer.some((l) => layersCompatible(l, candidate, geom.layerSides, geom.conductorLayers));
  };

  const attachPolygons = (
    net: string, layer: string | readonly string[], x: number, y: number,
    contactRadiusMm: number, selfAnchor: string, rect?: OrientedRect,
    searchRadiusMm: number = contactRadiusMm,
  ) => {
    // Grid search uses circumradius; polygon contact uses contact radius/rect.
    const tol = Math.max(0, searchRadiusMm, contactRadiusMm) + CONTACT_EPS_MM;
    const minBx = Math.floor((x - tol) / POLY_CELL_MM);
    const maxBx = Math.floor((x + tol) / POLY_CELL_MM);
    const minBy = Math.floor((y - tol) / POLY_CELL_MM);
    const maxBy = Math.floor((y + tol) / POLY_CELL_MM);
    const oversized = polyOversizedByNet.get(net);
    const uf = ufFor(net);
    const checked = new Set<string>();
    if ((maxBx - minBx + 1) * (maxBy - minBy + 1) > 256) {
      for (const poly of polysByNet.get(net) ?? []) {
        if (!layerMatches(poly.layerName, layer)) continue;
        if (pointInOrNearPolygon(x, y, poly, contactRadiusMm, allCutoutHoles, geom.layerSides, rect, searchRadiusMm, geom.conductorLayers)) {
          uf.union(selfAnchor, poly.anchorKey);
        }
      }
      return;
    }
    for (let bx = minBx; bx <= maxBx; bx++) {
      for (let by = minBy; by <= maxBy; by++) {
        const cell = polyGrid.get(`${net}|${bx}:${by}`);
        if (!cell) continue;
        for (const poly of cell) {
          if (checked.has(poly.anchorKey)) continue;
          checked.add(poly.anchorKey);
          if (!layerMatches(poly.layerName, layer)) continue;
          if (pointInOrNearPolygon(x, y, poly, contactRadiusMm, allCutoutHoles, geom.layerSides, rect, searchRadiusMm, geom.conductorLayers)) {
            uf.union(selfAnchor, poly.anchorKey);
          }
        }
      }
    }
    if (oversized) {
      for (const poly of oversized) {
        if (checked.has(poly.anchorKey)) continue;
        if (!layerMatches(poly.layerName, layer)) continue;
        if (pointInOrNearPolygon(x, y, poly, contactRadiusMm, allCutoutHoles, geom.layerSides, rect, searchRadiusMm, geom.conductorLayers)) {
          uf.union(selfAnchor, poly.anchorKey);
        }
      }
    }
  };

  // Spatial index of trace and pad endpoints keyed per net (0.5 mm grid) with width/radius/oriented rect.
  const EP_CELL_MM = 0.5;
  const endpointIndex = new Map<string, EndpointEntry[]>();
  const endpointsByNet = new Map<string, EndpointEntry[]>();
  const endpointTiersByNet = new Map<string, Set<number>>();
  const oversizedEndpointsByNet = new Map<string, EndpointEntry[]>();
  const addEndpoint = (
    net: string, layer: string, x: number, y: number, contactRadiusMm: number,
    anchorKey: string, rect?: OrientedRect, searchRadiusMm: number = contactRadiusMm,
    layers?: readonly string[],
  ) => {
    const entry: EndpointEntry = { layer, layers, x, y, contactRadiusMm, searchRadiusMm, rect, anchorKey };
    const tier = radiusTier(searchRadiusMm);
    const tiers = endpointTiersByNet.get(net) ?? new Set<number>();
    tiers.add(tier);
    endpointTiersByNet.set(net, tiers);
    if (tier >= RADIUS_TIER_CAPS_MM.length) {
      const big = oversizedEndpointsByNet.get(net) ?? [];
      big.push(entry);
      oversizedEndpointsByNet.set(net, big);
    } else {
      const k = `${net}|${tier}|${qKey(x, y, EP_CELL_MM)}`;
      const list = endpointIndex.get(k) ?? [];
      list.push(entry);
      endpointIndex.set(k, list);
    }
    const all = endpointsByNet.get(net) ?? [];
    all.push(entry);
    endpointsByNet.set(net, all);
  };
  const endpointCandidates = (net: string, x: number, y: number, searchRadiusMm: number): EndpointEntry[] => {
    // Per-feature search: each radius tier is scanned only as far as this
    // feature's own radius plus that tier's cap can reach.
    const tiers = endpointTiersByNet.get(net);
    if (!tiers) return [];
    const bx = Math.round(x / EP_CELL_MM);
    const by = Math.round(y / EP_CELL_MM);
    const out: EndpointEntry[] = [];
    for (const tier of tiers) {
      if (tier >= RADIUS_TIER_CAPS_MM.length) {
        for (const e of oversizedEndpointsByNet.get(net) ?? []) out.push(e);
        continue;
      }
      const epRadius = Math.max(1, Math.ceil((searchRadiusMm + RADIUS_TIER_CAPS_MM[tier] + CONTACT_EPS_MM) / EP_CELL_MM));
      if (epRadius > 32) return endpointsByNet.get(net) ?? [];
      for (let dx = -epRadius; dx <= epRadius; dx++) {
        for (let dy = -epRadius; dy <= epRadius; dy++) {
          for (const e of endpointIndex.get(`${net}|${tier}|${bx + dx}:${by + dy}`) ?? []) out.push(e);
        }
      }
    }
    return out;
  };

  // 1 mm true-DDA spatial grid of trace segments (never drops long/diagonal or corner-clipped segments).
  const traceGrid = new Map<string, TraceSegEntry[]>();
  const traceEntriesByNet = new Map<string, TraceSegEntry[]>();
  const traceTiersByNet = new Map<string, Set<number>>();
  let nextTraceId = 0;
  for (let traceIndex = 0; traceIndex < geom.traces.length; traceIndex++) {
    const t = geom.traces[traceIndex];
    if (!t.net) continue;
    const info = get(t.net);
    info.layers.set(t.layerName, (info.layers.get(t.layerName) ?? 0) + t.lengthMm);
    info.segments += 1;
    const uf = ufFor(t.net);
    const halfW = Math.max(0, (t.widthMm ?? 0) / 2);
    const a1 = anchor(t.net, t.layerName, t.x1, t.y1);
    const a2 = anchor(t.net, t.layerName, t.x2, t.y2);
    uf.union(a1, a2);
    attachPolygons(t.net, t.layerName, t.x1, t.y1, halfW, a1);
    attachPolygons(t.net, t.layerName, t.x2, t.y2, halfW, a2);
    addEndpoint(t.net, t.layerName, t.x1, t.y1, halfW, a1);
    addEndpoint(t.net, t.layerName, t.x2, t.y2, halfW, a2);

    let arcPoints: Array<{ x: number; y: number }> | undefined;
    if (t.isArc) {
      const arc = arcPolyline(t);
      if (!arc || arc.capped) arcTraceCount += 1;
      if (arc) arcPoints = arc.points;
    }
    {
      const pts0 = arcPoints ?? [{ x: t.x1, y: t.y1 }, { x: t.x2, y: t.y2 }];
      for (let i = 0; i + 1 < pts0.length; i++) {
        attachSegmentPolygons(t.net, t.layerName, pts0[i].x, pts0[i].y, pts0[i + 1].x, pts0[i + 1].y, halfW, a1);
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of pts0) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      if (t.isArc) {
        // Exact/sagitta-padded arc bbox: the sampled polyline (or bare
        // chord when no polyline) can miss the bulge extremum, so Zoom
        // framing on the island bbox would clip the arc.
        const ab = arcTraceBboxMm(t);
        minX = Math.min(minX, ab.minX);
        minY = Math.min(minY, ab.minY);
        maxX = Math.max(maxX, ab.maxX);
        maxY = Math.max(maxY, ab.maxY);
      }
      const midPt = arcPoints && arcPoints.length > 2
        ? (() => {
          const at = (arcPoints.length - 1) / 2;
          const lo = arcPoints[Math.floor(at)];
          const hi = arcPoints[Math.ceil(at)];
          const f = at - Math.floor(at);
          return { x: lo.x + (hi.x - lo.x) * f, y: lo.y + (hi.y - lo.y) * f };
        })()
        : { x: (t.x1 + t.x2) / 2, y: (t.y1 + t.y2) / 2 };
      recordFeature(t.net, {
        anchorKey: a1, type: 'trace', index: traceIndex,
        layers: t.layerName ? [t.layerName] : [],
        x: midPt.x, y: midPt.y,
        minX: minX - halfW, minY: minY - halfW, maxX: maxX + halfW, maxY: maxY + halfW,
      });
    }
    const segTier = radiusTier(halfW);
    const segEntry: TraceSegEntry = {
      id: nextTraceId++,
      layer: t.layerName,
      x1: t.x1,
      y1: t.y1,
      x2: t.x2,
      y2: t.y2,
      widthMm: Math.max(0, t.widthMm ?? 0),
      tier: segTier,
      anchorKey: a1,
      points: arcPoints,
    };
    const prior = traceEntriesByNet.get(t.net) ?? [];
    const checkOther = (other: TraceSegEntry) => {
      if (!layersCompatible(t.layerName, other.layer, geom.layerSides, geom.conductorLayers)) return;
      const dist = segEntryDistance(segEntry, other, halfW + other.widthMm / 2 + CONTACT_EPS_MM);
      if (dist <= halfW + other.widthMm / 2 + CONTACT_EPS_MM) uf.union(a1, other.anchorKey);
    };
    // Trace-vs-trace search is per radius tier: each tier is scanned only
    // as far as this segment's half-width plus that tier's cap can reach,
    // so one oversized trace on the net no longer forces every narrow
    // trace into a full prior-segment scan. seenOther is shared across
    // tiers and cells so each prior segment is checked at most once.
    const seenOther = new Set<number>();
    const pts = arcPoints ?? [{ x: t.x1, y: t.y1 }, { x: t.x2, y: t.y2 }];
    for (const tier of traceTiersByNet.get(t.net) ?? []) {
      const tierCap = tier < RADIUS_TIER_CAPS_MM.length ? RADIUS_TIER_CAPS_MM[tier] : Infinity;
      const padCells = Math.max(1, Math.ceil((halfW + tierCap + CONTACT_EPS_MM) / TRACE_CELL_MM));
      if (padCells > 32) {
        // Oversized tier (or oversized self): exact check against every
        // prior segment of this tier only.
        for (const other of prior) {
          if (other.tier !== tier || seenOther.has(other.id)) continue;
          seenOther.add(other.id);
          checkOther(other);
        }
        continue;
      }
      for (let i = 0; i + 1 < pts.length; i++) {
        walkSegmentGridCells(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, TRACE_CELL_MM, (bx, by) => {
          for (let dx = -padCells; dx <= padCells; dx++) {
            for (let dy = -padCells; dy <= padCells; dy++) {
              const list = traceGrid.get(`${t.net}|${tier}|${bx + dx}:${by + dy}`);
              if (!list) continue;
              for (const other of list) {
                if (seenOther.has(other.id)) continue;
                seenOther.add(other.id);
                checkOther(other);
              }
            }
          }
        });
      }
    }
    const segTiers = traceTiersByNet.get(t.net) ?? new Set<number>();
    segTiers.add(segTier);
    traceTiersByNet.set(t.net, segTiers);
    for (let i = 0; i + 1 < pts.length; i++) {
      walkSegmentGridCells(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, TRACE_CELL_MM, (bx, by) => {
        const gk = `${t.net}|${segTier}|${bx}:${by}`;
        const own = traceGrid.get(gk) ?? [];
        own.push(segEntry);
        traceGrid.set(gk, own);
      });
    }
    prior.push(segEntry);
    traceEntriesByNet.set(t.net, prior);
  }

  const attachMidSegments = (
    net: string,
    layer: string | readonly string[],
    x: number,
    y: number,
    contactRadiusMm: number,
    selfAnchor: string,
    rect?: OrientedRect,
    searchRadiusMm: number = contactRadiusMm,
  ) => {
    const uf = ufFor(net);
    // Per-feature search: scan each trace-width tier only as far as this
    // feature's search radius plus that tier's cap can reach. Grid search
    // uses circumradius; segment contact uses contact radius/rect.
    const candidates: TraceSegEntry[] = [];
    const bx = Math.floor(x / TRACE_CELL_MM);
    const by = Math.floor(y / TRACE_CELL_MM);
    const seen = new Set<number>();
    for (const tier of traceTiersByNet.get(net) ?? []) {
      const tierCap = tier < RADIUS_TIER_CAPS_MM.length ? RADIUS_TIER_CAPS_MM[tier] : Infinity;
      const cellRadius = Math.max(1, Math.ceil((searchRadiusMm + tierCap + CONTACT_EPS_MM) / TRACE_CELL_MM));
      if (cellRadius > 32) {
        for (const seg of traceEntriesByNet.get(net) ?? []) {
          if (seg.tier !== tier || seen.has(seg.id)) continue;
          seen.add(seg.id);
          candidates.push(seg);
        }
        continue;
      }
      for (let dx = -cellRadius; dx <= cellRadius; dx++) {
        for (let dy = -cellRadius; dy <= cellRadius; dy++) {
          for (const seg of traceGrid.get(`${net}|${tier}|${bx + dx}:${by + dy}`) ?? []) {
            if (seen.has(seg.id)) continue;
            seen.add(seg.id);
            candidates.push(seg);
          }
        }
      }
    }
    for (const seg of candidates) {
      if (!layerMatches(seg.layer, layer)) continue;
      const segHalfW = seg.widthMm / 2;
      if (rect) {
        if (rectToSegEntryDist(rect, seg) <= segHalfW + CONTACT_EPS_MM) uf.union(selfAnchor, seg.anchorKey);
      } else {
        const touchTol = contactRadiusMm + segHalfW + CONTACT_EPS_MM;
        if (pointToSegEntryDistSq(x, y, seg) <= touchTol * touchTol) uf.union(selfAnchor, seg.anchorKey);
      }
    }
  };

  const endpointTouches = (
    x: number, y: number, contactRadiusMm: number, rect: OrientedRect | undefined, e: EndpointEntry,
  ): boolean => {
    if (rect && e.rect) return orientedRectDistance(rect, e.rect) <= CONTACT_EPS_MM;
    if (rect) return pointToOrientedRectDist(e.x, e.y, rect) <= e.contactRadiusMm + CONTACT_EPS_MM;
    if (e.rect) return pointToOrientedRectDist(x, y, e.rect) <= contactRadiusMm + CONTACT_EPS_MM;
    return Math.hypot(e.x - x, e.y - y) <= contactRadiusMm + e.contactRadiusMm + CONTACT_EPS_MM;
  };

  const attachLayer = (net: string, layer: string, x: number, y: number, shape: PadContactShape) => {
    const uf = ufFor(net);
    const self = anchor(net, layer, x, y);
    const seenAnchors = new Set<string>();
    for (const e of endpointCandidates(net, x, y, shape.searchRadiusMm)) {
      if (seenAnchors.has(e.anchorKey)) continue;
      const reachable = e.layers
        ? e.layers.some((l) => layersCompatible(l, layer, geom.layerSides, geom.conductorLayers))
        : layersCompatible(e.layer, layer, geom.layerSides, geom.conductorLayers);
      if (!reachable) continue;
      seenAnchors.add(e.anchorKey);
      if (endpointTouches(x, y, shape.contactRadiusMm, shape.rect, e)) uf.union(self, e.anchorKey);
    }
    attachMidSegments(net, layer, x, y, shape.contactRadiusMm, self, shape.rect, shape.searchRadiusMm);
    attachPolygons(net, layer, x, y, shape.contactRadiusMm, self, shape.rect, shape.searchRadiusMm);
    return self;
  };

  const attachSpanBridge = (
    net: string,
    x: number,
    y: number,
    shape: PadContactShape,
    span: SpanResolutionResult,
  ) => {
    const uf = ufFor(net);
    if (span.status === 'unknown') {
      unknownSpanCount += 1;
      if (unknownSpanExamples.length < 8) unknownSpanExamples.push(`${net} @ (${x.toFixed(2)}, ${y.toFixed(2)}): ${span.reason ?? 'unknown'}`);
      // Unique anchor: unknown-span features at the same XY must never
      // union with each other (stacked vias with unresolvable spans).
      return anchor(net, `span:unknown:${unknownSpanCount}`, x, y);
    }
    if (span.status === 'assumed-through') {
      assumedSpanCount += 1;
      if (assumedSpanExamples.length < 8) assumedSpanExamples.push(`${net} @ (${x.toFixed(2)}, ${y.toFixed(2)}): ${span.reason ?? 'assumed through'}`);
    }
    if (span.kind === 'partial') {
      partialSpanCount += 1;
      if (partialSpanExamples.length < 8) partialSpanExamples.push(`${net} @ (${x.toFixed(2)}, ${y.toFixed(2)}): ${span.reason ?? 'partial span'}`);
    }
    const spanLayers = span.layers ?? [];
    if (spanLayers.length === 0) return anchor(net, 'span:empty', x, y);
    const layerAllowed = (candidate: string): boolean => {
      if (!candidate || candidate === '*') return true;
      return spanLayers.some((l) => layersCompatible(candidate, l, geom.layerSides, geom.conductorLayers));
    };
    const self = anchor(net, `span:${spanLayers[0]}-${spanLayers[spanLayers.length - 1]}`, x, y);
    const seenAnchors = new Set<string>();
    for (const e of endpointCandidates(net, x, y, shape.searchRadiusMm)) {
      if (seenAnchors.has(e.anchorKey)) continue;
      const reachable = e.layers ? e.layers.some((l) => layerAllowed(l)) : layerAllowed(e.layer);
      if (!reachable) continue;
      seenAnchors.add(e.anchorKey);
      if (endpointTouches(x, y, shape.contactRadiusMm, shape.rect, e)) uf.union(self, e.anchorKey);
    }
    // One spatial scan for the whole span (not one per layer): candidates
    // are layer-filtered against the full span layer set.
    attachMidSegments(net, spanLayers, x, y, shape.contactRadiusMm, self, shape.rect, shape.searchRadiusMm);
    attachPolygons(net, spanLayers, x, y, shape.contactRadiusMm, self, shape.rect, shape.searchRadiusMm);
    return self;
  };

  // Duplicate VIA pads at same XY: union only when known span layers
  // overlap, or when both are exporter fragments (pad-layer only, no
  // declared from/to) of one physical via on complementary layers.
  // Declared partial/single-ended spans are NOT fragments: a partial
  // L1->? via must not union with a partial ?->L4 via, and stacked blind
  // vias (disjoint spans, e.g. L1-L2 + L3-L4) stay separate; unknown
  // spans never union; non-VIA pads never enter this map.
  const viaPadsByXy = new Map<string, Array<{ anchorKey: string; span: SpanResolutionResult }>>();
  const spansOverlap = (a: SpanResolutionResult, b: SpanResolutionResult): boolean => {
    if (a.kind === 'unknown' || b.kind === 'unknown') return false;
    if (a.kind === 'fragment' && b.kind === 'fragment') return true;
    const aLayers = a.layers ?? [];
    const bLayers = b.layers ?? [];
    return aLayers.some((l) => bLayers.some((m) => layersCompatible(l, m, geom.layerSides, geom.conductorLayers)));
  };
  // VIA fragment dedupe: exporters replicate one physical via as a VIA pad
  // on nearly every copper layer (pad-layer only, no declared from/to =>
  // span kind 'fragment'). Fragments at the same net+XY with identical
  // shape are attached ONCE as a single bridge over the union of their
  // layers, instead of one bridge + endpoint set per layer. This preserves
  // prior semantics exactly: fragment-fragment same-XY pads already unioned
  // into one island, and each layer's traces/pours/endpoints are still
  // checked against the bridge. Guards: only kind 'fragment' groups --
  // declared partial, blind/buried (full), assumed-through, and unknown
  // spans are never grouped, so stacked/partial vias cannot merge here;
  // differing shapes form separate groups (still unioned as fragments, as
  // before, but each attaches with its own shape).
  interface ViaFragmentGroup {
    net: string;
    x: number;
    y: number;
    shape: PadContactShape;
    layers: Set<string>;
    aliasNames: Set<string>;
    leaderIndex: number;
    /** Anchor created at the leader; non-leader fragments record against it. */
    leaderAnchorKey?: string;
  }
  const shapeSig = (shape: PadContactShape): string => {
    const r = shape.rect;
    const rectSig = r
      ? `r${r.halfW.toFixed(4)},${r.halfH.toFixed(4)},${r.cos.toFixed(4)},${r.sin.toFixed(4)}`
      : 'round';
    return `${shape.contactRadiusMm.toFixed(4)}|${shape.searchRadiusMm.toFixed(4)}|${rectSig}`;
  };
  const fragmentGroupByPad = new Map<number, ViaFragmentGroup>();
  const fragmentLayersByPad = new Map<number, string[]>();
  {
    const groups = new Map<string, ViaFragmentGroup>();
    geom.pads.forEach((p, idx) => {
      if (!p.net || (p.padUsage ?? '').toUpperCase() !== 'VIA') return;
      const span = resolveSpanLayers(p.fromLayer, p.toLayer, geom.conductorLayers, p.layerName);
      if (span.kind !== 'fragment' || !span.layers?.length) return;
      const shape = padContactShape(p);
      const key = `${p.net}|${p.x.toFixed(3)}|${p.y.toFixed(3)}|${shapeSig(shape)}`;
      let group = groups.get(key);
      if (!group) {
        group = { net: p.net, x: p.x, y: p.y, shape, layers: new Set(), aliasNames: new Set(), leaderIndex: idx };
        groups.set(key, group);
      }
      for (const l of span.layers) group.layers.add(l);
      if (p.layerName && !geom.conductorLayers.includes(p.layerName)) group.aliasNames.add(p.layerName);
      fragmentGroupByPad.set(idx, group);
      fragmentLayersByPad.set(idx, [...span.layers]);
    });
  }
  geom.pads.forEach((p, padIndex) => {
    if (!p.net) return;
    const info = get(p.net);
    info.pads += 1;
    if (p.layerName && !info.layers.has(p.layerName)) info.layers.set(p.layerName, 0);
    const shape = padContactShape(p);
    const isViaPad = (p.padUsage ?? '').toUpperCase() === 'VIA';
    const fragmentGroup = fragmentGroupByPad.get(padIndex);
    const recordPad = (anchorKey: string, layers: string[]): void => {
      const r = shape.rect;
      const ex = r
        ? Math.abs(r.cos) * r.halfW + Math.abs(r.sin) * r.halfH
        : shape.searchRadiusMm;
      const ey = r
        ? Math.abs(r.sin) * r.halfW + Math.abs(r.cos) * r.halfH
        : shape.searchRadiusMm;
      recordFeature(p.net, {
        anchorKey, type: 'pad', index: padIndex, layers,
        x: p.x, y: p.y,
        minX: p.x - ex, minY: p.y - ey, maxX: p.x + ex, maxY: p.y + ey,
        ...(p.componentRef ? { refDes: p.componentRef } : {}),
        ...(p.pin ? { pin: p.pin } : {}),
      });
    };
    if (fragmentGroup && fragmentGroup.leaderIndex !== padIndex) {
      // Non-leader fragment: attach happens once at the leader over the
      // group's full layer union; this pad still records membership
      // against the leader's anchor (leader is processed first).
      if (fragmentGroup.leaderAnchorKey) {
        recordPad(fragmentGroup.leaderAnchorKey, fragmentLayersByPad.get(padIndex) ?? []);
      }
    } else if (p.layerName && !isViaPad) {
      const a = attachLayer(p.net, p.layerName, p.x, p.y, shape);
      recordPad(a, [p.layerName]);
      addEndpoint(p.net, p.layerName, p.x, p.y, shape.contactRadiusMm, a, shape.rect, shape.searchRadiusMm);
    } else if (!isViaPad && !p.layerName && !p.fromLayer && !p.toLayer) {
      // Non-VIA pad with no layer/span: excluded from bridging and from
      // duplicate-via union; isolated anchor, no endpoint.
      recordPad(anchor(p.net, `pad:no-layer:${info.pads}`, p.x, p.y), []);
    } else {
      const span: SpanResolutionResult = fragmentGroup
        ? {
            // Union of fragment layers in stackup order.
            layers: geom.conductorLayers.filter((l) => fragmentGroup.layers.has(l)),
            status: 'pad-layer',
            kind: 'fragment',
          }
        : resolveSpanLayers(p.fromLayer, p.toLayer, geom.conductorLayers, p.layerName);
      const a = attachSpanBridge(p.net, p.x, p.y, shape, span);
      if (fragmentGroup) fragmentGroup.leaderAnchorKey = a;
      recordPad(a, fragmentGroup
        ? (fragmentLayersByPad.get(padIndex) ?? [])
        : span.status === 'unknown' ? [] : [...(span.layers ?? [])]);
      if (isViaPad && span.status !== 'unknown') {
        const viaKey = `${p.net}|${p.x.toFixed(3)}|${p.y.toFixed(3)}`;
        const priors = viaPadsByXy.get(viaKey) ?? [];
        for (const prior of priors) {
          if (spansOverlap(span, prior.span)) ufFor(p.net).union(a, prior.anchorKey);
        }
        priors.push({ anchorKey: a, span });
        viaPadsByXy.set(viaKey, priors);
      }
      // Endpoint layer is span-qualified, never '*': a stacked blind or
      // partial via must not be reachable from layers outside its known
      // span. A non-conductor pad-layer alias (top_pads_2, bot_pads) is
      // registered only when it resolves (by encoded index, not side) to a
      // conductor layer inside the known span; an opposite-side alias on a
      // partial/blind via would otherwise leak the via to that outer layer
      // for pads processed after it (order-dependent false bridge). One
      // endpoint entry carries the whole layer set.
      if (span.status !== 'unknown' && span.layers?.length) {
        const epLayers = new Set<string>(span.layers);
        const aliasNames = fragmentGroup ? fragmentGroup.aliasNames : new Set(p.layerName ? [p.layerName] : []);
        for (const alias of aliasNames) {
          if (geom.conductorLayers.includes(alias)) continue;
          const aliasIdx = resolveLayerIndexForCompat(alias, geom.conductorLayers);
          if (aliasIdx !== null && aliasIdx >= 0 && epLayers.has(geom.conductorLayers[aliasIdx])) {
            epLayers.add(alias);
          }
        }
        const epLayerList = [...epLayers];
        addEndpoint(p.net, epLayerList[0], p.x, p.y, shape.contactRadiusMm, a, shape.rect, shape.searchRadiusMm, epLayerList);
      }
    }
    if (p.componentRef && p.pin) {
      const key = `${p.componentRef}.${p.pin}`;
      const layers = info.padLayerByPinKey.get(key) ?? [];
      if (p.layerName && !layers.includes(p.layerName)) layers.push(p.layerName);
      info.padLayerByPinKey.set(key, layers);
      if (!info.padPosByPinKey.has(key)) info.padPosByPinKey.set(key, { x: p.x, y: p.y });
    }
  });
  const viaSeen = new Set<string>();
  for (let holeIndex = 0; holeIndex < geom.holes.length; holeIndex++) {
    const h = geom.holes[holeIndex];
    if (!h.net) continue;
    const info = get(h.net);
    const plating = h.platingStatus.toUpperCase();
    const isVia = plating.includes('VIA');
    const isPlated = isVia || plating === 'PLATED';
    if (isVia) {
      const key = `${h.net}|${h.x.toFixed(3)}|${h.y.toFixed(3)}`;
      if (!viaSeen.has(key)) {
        viaSeen.add(key);
        info.vias += 1;
      }
    }
    if (isPlated) {
      const span = resolveSpanLayers(h.fromLayer, h.toLayer, geom.conductorLayers);
      const viaRad = Math.max(h.padDiameterMm ?? 0, h.diameterMm ?? 0) / 2;
      const ha = attachSpanBridge(h.net, h.x, h.y, { contactRadiusMm: viaRad, searchRadiusMm: viaRad }, span);
      recordFeature(h.net, {
        anchorKey: ha, type: 'hole', index: holeIndex,
        layers: span.status === 'unknown' ? [] : [...(span.layers ?? [])],
        x: h.x, y: h.y,
        minX: h.x - viaRad, minY: h.y - viaRad, maxX: h.x + viaRad, maxY: h.y + viaRad,
        ...(h.name ? { name: h.name } : {}),
      });
      if (span.status !== 'unknown' && span.layers?.length) {
        addEndpoint(h.net, span.layers[0], h.x, h.y, viaRad, ha, undefined, viaRad, span.layers);
      }
    }
  }
  // Exporters that emit vias as padUsage="VIA" pads (one per layer, no
  // Hole/PadStack): count each net+XY once across both holes and pads.
  for (const p of geom.pads) {
    if (!p.net || (p.padUsage ?? '').toUpperCase() !== 'VIA') continue;
    const key = `${p.net}|${p.x.toFixed(3)}|${p.y.toFixed(3)}`;
    if (viaSeen.has(key)) continue;
    viaSeen.add(key);
    get(p.net).vias += 1;
  }
  const conductorOrder = new Map(geom.conductorLayers.map((l, i) => [l, i]));
  // Coordinates rounded to 1 µm: full float precision (inch-unit
  // exports) would inflate the worker/IDB payload for no diagnostic
  // gain. Bbox rounds outward so it still contains the island.
  const roundMm = (v: number) => Math.round(v * 1000) / 1000;
  const floorMm = (v: number) => Math.floor(v * 1000) / 1000;
  const ceilMm = (v: number) => Math.ceil(v * 1000) / 1000;
  const typeRank: Record<CopperIslandFeatureType, number> = {
    pad: 0, hole: 1, trace: 2, polygon: 3,
  };
  // Conductor-only layers in stackup order (exact names), matching
  // ConnNet.layers / island.layers. With no conductor layers declared,
  // keep the raw layers (deduped) rather than wiping them.
  const normalizeLayers = (layers: Iterable<string>): string[] => {
    const unique = [...new Set(layers)];
    if (geom.conductorLayers.length === 0) return unique;
    return unique
      .filter((l) => conductorOrder.has(l))
      .sort((a, b) => (conductorOrder.get(a) ?? 0) - (conductorOrder.get(b) ?? 0));
  };
  for (const [net, info] of byNet) {
    const uf = ufs.get(net);
    const set = anchors.get(net);
    info.islands = uf && set && set.size > 0 ? uf.roots(set).size : null;
    // Membership diagnostics only for multi-island nets: grouping the
    // recorded anchor metadata by union-find root. Single-island nets
    // export nothing, bounding worker/IDB payload on large boards.
    if (!uf || !set || info.islands === null || info.islands <= 1) continue;
    const byRoot = new Map<string, AnchorFeatureMeta[]>();
    for (const meta of featureMetaByNet.get(net) ?? []) {
      // Skip metadata whose anchor never entered the anchor set (e.g. a
      // no-layer pad processed before any other feature of its net):
      // it is excluded from the island count, so it must be excluded
      // from membership too, keeping the two consistent.
      if (!set.has(meta.anchorKey)) continue;
      const root = uf.find(meta.anchorKey);
      const list = byRoot.get(root) ?? [];
      list.push(meta);
      byRoot.set(root, list);
    }
    const grouped: Array<{ island: CopperIsland; metas: AnchorFeatureMeta[] }> =
      [...byRoot.values()].map((metas) => {
      const featureCounts: Record<CopperIslandFeatureType, number> = {
        trace: 0, pad: 0, hole: 0, polygon: 0,
      };
      const layerSet = new Set<string>();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const m of metas) {
        featureCounts[m.type] += 1;
        for (const l of m.layers) layerSet.add(l);
        if (m.minX < minX) minX = m.minX;
        if (m.minY < minY) minY = m.minY;
        if (m.maxX > maxX) maxX = m.maxX;
        if (m.maxY > maxY) maxY = m.maxY;
      }
      const layers = normalizeLayers(layerSet);
      // Representative features: pin pads first (most diagnostic), then
      // holes, traces, polygons; stable by geometry index within a type.
      const features = [...metas]
        .sort((a, b) =>
          Number(Boolean(b.refDes)) - Number(Boolean(a.refDes))
          || typeRank[a.type] - typeRank[b.type]
          || a.index - b.index)
        .slice(0, COPPER_ISLAND_FEATURE_CAP)
        .map((m): CopperIslandFeature => ({
          // Same conductor-only, stackup-order normalization as
          // island.layers, so feature tooltips never name DRILL/alias
          // layers the island itself does not claim.
          type: m.type, index: m.index, layers: normalizeLayers(m.layers),
          x: roundMm(m.x), y: roundMm(m.y),
          ...(m.refDes ? { refDes: m.refDes } : {}),
          ...(m.pin ? { pin: m.pin } : {}),
          ...(m.name ? { name: m.name } : {}),
        }));
      return {
        metas,
        island: {
          index: 0, // assigned after sorting, largest first
          featureCount: metas.length,
          layers,
          bboxMm: {
            minX: floorMm(minX), minY: floorMm(minY),
            maxX: ceilMm(maxX), maxY: ceilMm(maxY),
          },
          featureCounts,
          features,
        },
      };
      });
    grouped.sort((a, b) =>
      b.island.featureCount - a.island.featureCount
      || a.island.bboxMm.minX - b.island.bboxMm.minX
      || a.island.bboxMm.minY - b.island.bboxMm.minY
      || a.island.bboxMm.maxX - b.island.bboxMm.maxX
      || a.island.bboxMm.maxY - b.island.bboxMm.maxY);
    grouped.forEach(({ island }, i) => { island.index = i + 1; });
    // Persist only the largest COPPER_ISLAND_CAP islands; the true
    // total (physicalIslands) and omitted count ride along so the UI
    // can say exactly what was truncated.
    info.copperIslands = grouped.slice(0, COPPER_ISLAND_CAP).map((g) => g.island);
    info.copperIslandsTotal = info.islands;
    info.copperIslandsTruncated = Math.max(0, info.islands - info.copperIslands.length);
    if (opts.retainIslandMembers) {
      info.islandMembers = grouped.map((g) => g.metas);
      info.islandSummaries = grouped.map((g) => g.island);
    }
  }
  return { byNet, unknownSpanCount, unknownSpanExamples, assumedSpanCount, assumedSpanExamples, partialSpanCount, partialSpanExamples, arcTraceCount };
}

/**
 * Cutout rings to leave unfilled when triangulating one overlay pour:
 * `isHole` polygons on a layer compatible with the pour whose every
 * vertex lies inside the pour ring (earcut holes must be interior;
 * a cutout crossing the pour edge is omitted rather than corrupting
 * the triangulation). Bounded: largest rings first, at most
 * OVERLAY_CUTOUT_CAP rings of at most 64 sampled points each, so a
 * pour with thousands of anti-pads cannot blow the vertex budget.
 */
const OVERLAY_CUTOUT_CAP = 128;
function overlayCutoutsForPolygon(
  geom: IpcBoardGeometry,
  poly: { layerName: string; points: Array<{ x: number; y: number }> },
  polygonPointCap: number,
  samplePoints: (
    points: Array<{ x: number; y: number }>, cap: number,
  ) => Array<{ x: number; y: number }>,
): Array<Array<{ x: number; y: number }>> {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pt of poly.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const candidates: Array<{ points: Array<{ x: number; y: number }>; area: number }> = [];
  for (const cut of geom.polygons ?? []) {
    if (!cut.isHole || cut.points.length < 3) continue;
    if (!layersCompatible(poly.layerName, cut.layerName, geom.layerSides, geom.conductorLayers)) continue;
    let cMinX = Infinity, cMinY = Infinity, cMaxX = -Infinity, cMaxY = -Infinity;
    for (const pt of cut.points) {
      if (pt.x < cMinX) cMinX = pt.x;
      if (pt.y < cMinY) cMinY = pt.y;
      if (pt.x > cMaxX) cMaxX = pt.x;
      if (pt.y > cMaxY) cMaxY = pt.y;
    }
    if (cMinX < minX || cMaxX > maxX || cMinY < minY || cMaxY > maxY) continue;
    if (!cut.points.every((pt) => pointInRing(pt.x, pt.y, poly.points))) continue;
    candidates.push({
      points: cut.points,
      area: Math.max(0, cMaxX - cMinX) * Math.max(0, cMaxY - cMinY),
    });
  }
  candidates.sort((a, b) => b.area - a.area);
  const pointCap = Math.max(8, Math.min(64, polygonPointCap));
  return candidates
    .slice(0, OVERLAY_CUTOUT_CAP)
    .map((c) => samplePoints(c.points, pointCap));
}

/**
 * Recompute island membership for ONE net and build the bounded color
 * overlay payload. Full membership is never persisted (a fragmented
 * plane net would carry thousands of islands × features in IDB); this
 * runs analyzePhysical on a geometry subset containing only the net's
 * own traces/pads/holes/polygons plus every polygon cutout (cutouts
 * exclude copper across nets). Physical analysis is per-net except for
 * cutouts, so the subset yields the same islands as the full board.
 * Returns null for single-island/unknown nets (no overlay payload).
 */
export function buildCopperIslandOverlay(
  geom: IpcBoardGeometry | null,
  netName: string,
  opts: { islandCap?: number; featureCap?: number } = {},
): CopperIslandOverlayData | null {
  if (!geom || !netName) return null;
  // Geometry net names are exact, but a netlist-declared ConnNet name
  // can differ in case from the geometry spelling; resolve to the
  // geometry's own spelling (exact match preferred).
  const geometryNetNames = new Set<string>();
  for (const t of geom.traces) if (t.net) geometryNetNames.add(t.net);
  for (const p of geom.pads) if (p.net) geometryNetNames.add(p.net);
  for (const h of geom.holes) if (h.net) geometryNetNames.add(h.net);
  for (const p of geom.polygons ?? []) if (p.net && !p.isHole) geometryNetNames.add(p.net);
  const resolvedNetName = geometryNetNames.has(netName)
    ? netName
    : [...geometryNetNames].find((n) => n.toLowerCase() === netName.toLowerCase());
  if (!resolvedNetName) return null;
  const islandCap = Math.max(1, Math.floor(opts.islandCap ?? COPPER_ISLAND_OVERLAY_ISLAND_CAP));
  const featureCap = Math.max(1, Math.floor(opts.featureCap ?? COPPER_ISLAND_OVERLAY_FEATURE_CAP));

  const traceOrig: number[] = [];
  const padOrig: number[] = [];
  const holeOrig: number[] = [];
  const polyOrig: number[] = [];
  const subset: IpcBoardGeometry = {
    ...geom,
    traces: geom.traces.filter((t, i) => {
      if (t.net !== resolvedNetName) return false;
      traceOrig.push(i);
      return true;
    }),
    pads: geom.pads.filter((p, i) => {
      if (p.net !== resolvedNetName) return false;
      padOrig.push(i);
      return true;
    }),
    holes: geom.holes.filter((h, i) => {
      if (h.net !== resolvedNetName) return false;
      holeOrig.push(i);
      return true;
    }),
    polygons: (geom.polygons ?? []).filter((p, i) => {
      if (!p.isHole && p.net !== resolvedNetName) return false;
      polyOrig.push(i);
      return true;
    }),
    components: [],
    netPins: {},
  };
  if (subset.traces.length + subset.pads.length + subset.holes.length
    + (subset.polygons?.filter((p) => !p.isHole).length ?? 0) === 0) return null;

  const info = analyzePhysical(subset, { retainIslandMembers: true }).byNet.get(resolvedNetName);
  if (!info || info.islands === null || info.islands <= 1
    || !info.islandMembers || !info.islandSummaries
    || info.islandSummaries.length <= 1) return null;

  const conductorOrder = new Map(geom.conductorLayers.map((l, i) => [l, i]));
  const normalizeLayers = (layers: readonly string[]): string[] => {
    const unique = [...new Set(layers)];
    if (geom.conductorLayers.length === 0) return unique;
    const conductor = unique
      .filter((l) => conductorOrder.has(l))
      .sort((a, b) => (conductorOrder.get(a) ?? 0) - (conductorOrder.get(b) ?? 0));
    // Fall back to raw names (alias layers) so visibility matching works.
    return conductor.length > 0 ? conductor : unique;
  };
  const origIndex = (meta: AnchorFeatureMeta): number =>
    meta.type === 'trace' ? traceOrig[meta.index] ?? meta.index
      : meta.type === 'pad' ? padOrig[meta.index] ?? meta.index
        : meta.type === 'hole' ? holeOrig[meta.index] ?? meta.index
          : polyOrig[meta.index] ?? meta.index;

  // Interleave feature types within an island so a capped island still
  // shows pads/holes/traces/polygons, not just the first-recorded type.
  const interleave = (metas: AnchorFeatureMeta[]): AnchorFeatureMeta[] => {
    const byType = new Map<CopperIslandFeatureType, AnchorFeatureMeta[]>();
    for (const m of [...metas].sort((a, b) => a.index - b.index)) {
      const list = byType.get(m.type) ?? [];
      list.push(m);
      byType.set(m.type, list);
    }
    const order: CopperIslandFeatureType[] = ['pad', 'hole', 'trace', 'polygon'];
    const out: AnchorFeatureMeta[] = [];
    let added = true;
    for (let round = 0; added; round++) {
      added = false;
      for (const type of order) {
        const m = byType.get(type)?.[round];
        if (m) { out.push(m); added = true; }
      }
    }
    return out;
  };

  const renderedIslandCount = Math.min(info.islandSummaries.length, islandCap);
  const ordered = info.islandMembers.slice(0, renderedIslandCount).map(interleave);
  // Fair feature allocation: equal quota per rendered island first,
  // then leftover budget to the largest islands with features remaining.
  const take = ordered.map(() => 0);
  let budget = featureCap;
  const quota = Math.floor(featureCap / Math.max(1, renderedIslandCount));
  for (let i = 0; i < ordered.length && budget > 0; i++) {
    const extra = i < featureCap % Math.max(1, renderedIslandCount) ? 1 : 0;
    take[i] = Math.min(ordered[i].length, quota + extra, budget);
    budget -= take[i];
  }
  for (let i = 0; i < ordered.length && budget > 0; i++) {
    const add = Math.min(ordered[i].length - take[i], budget);
    take[i] += add;
    budget -= add;
  }

  const samplePoints = (
    points: Array<{ x: number; y: number }>, cap: number,
  ): Array<{ x: number; y: number }> => {
    if (points.length <= cap) return points.map((p) => ({ x: p.x, y: p.y }));
    const stride = (points.length - 1) / (cap - 1);
    const out: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < cap; i++) {
      const p = points[Math.round(i * stride)];
      out.push({ x: p.x, y: p.y });
    }
    return out;
  };

  // Adaptive point sampling: arc/polygon rings must not turn the
  // feature cap into an unbounded vertex count on trace-heavy nets.
  let selectedTraces = 0;
  let selectedPolygons = 0;
  for (let i = 0; i < renderedIslandCount; i++) {
    for (const meta of ordered[i].slice(0, take[i])) {
      if (meta.type === 'trace') selectedTraces += 1;
      else if (meta.type === 'polygon') selectedPolygons += 1;
    }
  }
  const tracePointCap = Math.max(9, Math.min(97, Math.floor(120_000 / Math.max(1, selectedTraces))));
  const polygonPointCap = Math.max(32, Math.min(1024, Math.floor(120_000 / Math.max(1, selectedPolygons))));

  const primitives: CopperIslandOverlayPrimitive[] = [];
  const islands: CopperIslandOverlayIsland[] = [];
  let totalFeatures = 0;
  for (const summary of info.islandSummaries) totalFeatures += summary.featureCount;

  for (let i = 0; i < renderedIslandCount; i++) {
    const summary = info.islandSummaries[i];
    const color = copperIslandColor(summary.index);
    let rendered = 0;
    for (const meta of ordered[i].slice(0, take[i])) {
      const featureIndex = origIndex(meta);
      const base = {
        islandIndex: summary.index, color, type: meta.type,
        featureIndex, layers: normalizeLayers(meta.layers),
      };
      if (meta.type === 'trace') {
        const t = geom.traces[featureIndex];
        if (!t) continue;
        const arc = t.isArc ? arcPolyline(t) : null;
        primitives.push({
          ...base,
          points: samplePoints(
            arc?.points ?? [{ x: t.x1, y: t.y1 }, { x: t.x2, y: t.y2 }], tracePointCap),
          widthMm: Math.max(0, t.widthMm ?? 0),
        });
      } else if (meta.type === 'pad') {
        const p = geom.pads[featureIndex];
        if (!p) continue;
        primitives.push({
          ...base, x: p.x, y: p.y,
          widthMm: p.widthMm, heightMm: p.heightMm, diameterMm: p.diameterMm,
          rotationDeg: p.rotationDeg ?? 0, shapeKind: p.shapeKind,
        });
      } else if (meta.type === 'hole') {
        const h = geom.holes[featureIndex];
        if (!h) continue;
        primitives.push({
          ...base, x: h.x, y: h.y,
          diameterMm: Math.max(h.padDiameterMm ?? 0, h.diameterMm ?? 0),
        });
      } else {
        const poly = geom.polygons?.[featureIndex];
        if (!poly || poly.points.length < 3) continue;
        primitives.push({
          ...base,
          points: samplePoints(poly.points, polygonPointCap),
          cutouts: overlayCutoutsForPolygon(geom, poly, polygonPointCap, samplePoints),
        });
      }
      rendered += 1;
    }
    islands.push({
      index: summary.index, color,
      featureCount: summary.featureCount,
      renderedFeatureCount: rendered,
      layers: summary.layers,
      bboxMm: summary.bboxMm,
    });
  }

  return {
    netName,
    totalIslands: info.islands,
    renderedIslands: islands.length,
    truncatedIslands: Math.max(0, info.islands - islands.length),
    totalFeatures,
    renderedFeatures: primitives.length,
    truncatedFeatures: Math.max(0, totalFeatures - primitives.length),
    islands,
    primitives,
  };
}

export function buildConnectivity(input: ConnectivityInput): ConnectivityGraph {
  const geom = input.ipcGeometry;
  const report = input.onProgress;
  if (input.rawXml) report?.('Parsing connectivity XML…');
  const xml = input.rawXml
    ? parseIpcConnectivityXml(input.rawXml, input.rawTokenStream)
    : null;

  report?.('Indexing components, nets & pins…');
  /* components: BOM first, then geometry placements, then XML, then pins */
  const components: ConnComponent[] = [];
  const compByRef = new Map<string, ConnComponent>();
  const ensureComponent = (
    refDes: string, init: Partial<ConnComponent>, source: string,
  ): ConnComponent => {
    let c = compByRef.get(refDes);
    if (!c) {
      c = {
        id: init.id ?? `comp/${refDes}`, refDes, partNumber: '', packageName: '',
        side: '', mount: '', kind: 'unknown', pinIds: [], netIds: [], degree: 0, sources: [],
      };
      compByRef.set(refDes, c);
      components.push(c);
    }
    if (init.id && c.sources.length === 0) c.id = init.id;
    if (init.partNumber && !c.partNumber) c.partNumber = init.partNumber;
    if (init.packageName && !c.packageName) c.packageName = init.packageName;
    if (init.side && !c.side) c.side = init.side;
    if (init.mount && !c.mount) c.mount = init.mount;
    if (!c.sources.includes(source)) c.sources.push(source);
    return c;
  };
  for (const row of input.bomRows) {
    ensureComponent(row.refDes, {
      id: row.id, partNumber: row.partNumber, packageName: row.packageName,
      side: row.side, mount: row.mount,
    }, 'bom');
  }
  if (geom) for (const c of geom.components) {
    ensureComponent(c.refDes, { partNumber: c.part, packageName: c.packageRef, side: c.side, mount: c.mountType }, 'geometry');
  }
  if (xml) for (const c of xml.components) {
    ensureComponent(c.refDes, { partNumber: c.part, packageName: c.packageRef }, 'xml');
  }
  for (const c of components) c.kind = inferComponentKind(c.refDes, c.partNumber, c.packageName);

  /* nets: declared list first so ids stay stable for highlight wiring */
  const nets: ConnNet[] = [];
  const netById = new Map<string, ConnNet>();
  const netByName = new Map<string, ConnNet>();
  const ensureNet = (id: string, name: string, source: string): ConnNet => {
    let n = netById.get(id) ?? netByName.get(name.toLowerCase());
    if (!n) {
      n = {
        id, name, netClass: 'signal', classes: [], evidence: [], confidence: 'unknown',
        pinIds: [], componentIds: [], fanout: 0, degree: 0, layers: [], layerLengthsMm: {},
        traceLengthMm: 0, segmentCount: 0, padCount: 0, viaCount: 0, sides: [],
        hasTestpoint: false, testpointRefDes: [], hasConnector: false,
        isStub: false, isSinglePin: false, physicalIslands: null,
        physicalConfidence: 'unknown', warnings: [], sources: [],
      };
      nets.push(n);
      netById.set(id, n);
      netByName.set(name.toLowerCase(), n);
    }
    if (!n.sources.includes(source)) n.sources.push(source);
    return n;
  };
  for (const n of input.nets) ensureNet(n.id, n.name, 'netlist');

  /* pins: records, then XML PinRefs, then geometry netPins */
  const pins: ConnPin[] = [];
  const pinById = new Map<string, ConnPin>();
  const pinByKey = new Map<string, ConnPin[]>();
  const addPin = (pin: ConnPin) => {
    pins.push(pin);
    if (!pinById.has(pin.id)) pinById.set(pin.id, pin);
    const list = pinByKey.get(pin.key) ?? [];
    list.push(pin);
    pinByKey.set(pin.key, list);
  };
  for (const p of input.pins) {
    const comp = ensureComponent(p.refDes, { id: p.componentId || undefined }, 'pins');
    comp.kind = inferComponentKind(comp.refDes, comp.partNumber, comp.packageName);
    let net: ConnNet | null = null;
    if (p.netId || p.netName) net = ensureNet(p.netId ?? `net/${p.netName}`, p.netName ?? p.netId ?? '', 'pins');
    addPin({
      id: p.id, key: `${p.refDes}.${p.number}`, refDes: p.refDes, number: p.number,
      name: p.name, componentId: comp.id, netId: net?.id ?? null, netName: net?.name ?? null,
      isNoConnect: !net || isNoConnectNetName(net.name), padLayers: [], positionMm: null, sources: ['pins'],
    });
  }
  const addDerivedPin = (refDes: string, number: string, netName: string, source: string) => {
    const key = `${refDes}.${number}`;
    const net = ensureNet(`net/${netName}`, netName, source);
    const existing = (pinByKey.get(key) ?? []).find((p) => p.netId === net.id || p.netId === null);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (existing.netId === null) { existing.netId = net.id; existing.netName = net.name; existing.isNoConnect = isNoConnectNetName(net.name); }
      return;
    }
    const comp = ensureComponent(refDes, {}, source);
    comp.kind = inferComponentKind(comp.refDes, comp.partNumber, comp.packageName);
    const pinId = pinById.has(`pin/${key}`) ? `pin/${key}@${netName}` : `pin/${key}`;
    addPin({
      id: pinId, key, refDes, number, name: '', componentId: comp.id,
      netId: net.id, netName: net.name, isNoConnect: isNoConnectNetName(net.name),
      padLayers: [], positionMm: null, sources: [source],
    });
  };
  if (xml) for (const [netName, refs] of xml.netPinRefs) {
    ensureNet(`net/${netName}`, netName, 'xml');
    for (const r of refs) if (r.pin) addDerivedPin(r.componentRef, r.pin, netName, 'xml');
  }
  if (geom) for (const [netName, labels] of Object.entries(geom.netPins)) {
    ensureNet(`net/${netName}`, netName, 'geometry');
    for (const label of labels) {
      const dot = label.lastIndexOf('.');
      if (dot > 0) addDerivedPin(label.slice(0, dot), label.slice(dot + 1), netName, 'geometry');
    }
  }

  /* physical geometry per net */
  if (geom) report?.('Analyzing copper & island connectivity…');
  const physicalResult = geom
    ? analyzePhysical(geom)
    : { byNet: new Map<string, PhysicalNetInfo>(), unknownSpanCount: 0, unknownSpanExamples: [], assumedSpanCount: 0, assumedSpanExamples: [], partialSpanCount: 0, partialSpanExamples: [], arcTraceCount: 0 };
  const physical = physicalResult.byNet;
  for (const [netName, info] of physical) {
    const net = ensureNet(`net/${netName}`, netName, 'geometry');
    net.layerLengthsMm = Object.fromEntries([...info.layers.entries()].sort((a, b) => b[1] - a[1]));
    net.layers = Object.keys(net.layerLengthsMm);
    net.traceLengthMm = [...info.layers.values()].reduce((s, v) => s + v, 0);
    net.segmentCount = info.segments;
    net.padCount = info.pads;
    net.viaCount = info.vias;
    net.physicalIslands = info.islands;
    if (info.copperIslands) {
      net.copperIslands = info.copperIslands;
      net.copperIslandsTotal = info.copperIslandsTotal;
      net.copperIslandsTruncated = info.copperIslandsTruncated;
    }
    net.physicalConfidence = info.segments > 0 ? 'likely' : info.pads > 0 ? 'heuristic' : 'unknown';
    for (const [key, layers] of info.padLayerByPinKey) {
      for (const pin of pinByKey.get(key) ?? []) {
        pin.padLayers = [...new Set([...pin.padLayers, ...layers])];
        pin.positionMm = pin.positionMm ?? info.padPosByPinKey.get(key) ?? null;
      }
    }
  }
  if (xml) {
    for (const [netName, count] of xml.viaCountByNet) {
      const net = netByName.get(netName.toLowerCase());
      if (net && net.viaCount === 0) net.viaCount = count;
    }
    for (const [netName, layers] of xml.layersByNet) {
      const net = netByName.get(netName.toLowerCase());
      if (net) net.layers = [...new Set([...net.layers, ...layers])];
    }
  }
  /* net.layers is conductor-only. LayerFeature/Set membership also
   * names DRILL/ROUT/mask/silk layers (a via's drill feature carries
   * the net), and every downstream consumer — serializers, layer
   * filter, Isolate Layers, power tree, path layer transitions —
   * means copper layers. Geometry's conductorLayers is authoritative
   * when non-empty (it already resolves vendor mislabels, e.g. a
   * dielectric declared CONDUCTOR). An empty conductorLayers list means
   * geometry could not resolve the stackup, not that the board has no
   * copper: fall back to the XML <Layer> definitions (copper functions
   * only) instead of wiping net.layers/traceLengthMm. XML-only uses
   * that same fallback; unknown layer names are preserved only when
   * neither source declares layers, so a definition-less export does
   * not lose its layer info. Layer-name matching is exact-case. */
  {
    let allowed: Set<string> | null = null;
    let order: Map<string, number> | null = null;
    if (geom && geom.conductorLayers.length > 0) {
      allowed = new Set(geom.conductorLayers);
      order = new Map(geom.conductorLayers.map((l, i) => [l, i]));
    } else if (xml && xml.layers.length > 0) {
      allowed = new Set();
      order = new Map();
      for (const def of xml.layers) {
        if (!order.has(def.name)) order.set(def.name, order.size);
        if (isCopperLayerFunction(def.layerFunction)) allowed.add(def.name);
      }
    }
    if (allowed && order) {
      for (const net of nets) {
        net.layers = [...new Set(net.layers)]
          .filter((l) => allowed.has(l))
          .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
        const lengths = Object.entries(net.layerLengthsMm)
          .filter(([l]) => allowed.has(l));
        if (lengths.length !== Object.keys(net.layerLengthsMm).length) {
          net.layerLengthsMm = Object.fromEntries(lengths);
          net.traceLengthMm = lengths.reduce((sum, [, v]) => sum + v, 0);
        }
      }
    }
  }

  /* wire pins <-> nets <-> components (O(P) via Sets) */
  const compById = new Map(components.map((c) => [c.id, c]));
  const compPinSets = new Map<string, Set<string>>();
  const netPinSets = new Map<string, Set<string>>();
  for (const pin of pins) {
    const comp = compById.get(pin.componentId);
    if (comp) {
      let set = compPinSets.get(comp.id);
      if (!set) { set = new Set(); compPinSets.set(comp.id, set); }
      if (!set.has(pin.id)) { set.add(pin.id); comp.pinIds.push(pin.id); }
    }
    if (pin.netId) {
      const net = netById.get(pin.netId);
      if (net) {
        let set = netPinSets.get(net.id);
        if (!set) { set = new Set(); netPinSets.set(net.id, set); }
        if (!set.has(pin.id)) { set.add(pin.id); net.pinIds.push(pin.id); }
      }
    }
  }
  for (const net of nets) {
    const compIds = new Set<string>();
    const sides = new Set<string>();
    for (const pid of net.pinIds) {
      const pin = pinById.get(pid);
      if (!pin) continue;
      compIds.add(pin.componentId);
      const comp = compById.get(pin.componentId);
      if (comp?.side) sides.add(comp.side);
      if (comp?.kind === 'testpoint') { net.hasTestpoint = true; if (!net.testpointRefDes.includes(comp.refDes)) net.testpointRefDes.push(comp.refDes); }
      if (comp?.kind === 'connector') net.hasConnector = true;
    }
    net.componentIds = [...compIds];
    net.fanout = net.pinIds.length;
    net.degree = compIds.size;
    net.sides = [...sides];
    net.isSinglePin = net.fanout === 1;
    net.isStub = net.fanout <= 1
      || (net.fanout === 2 && net.hasTestpoint && !net.hasConnector);
  }
  for (const comp of components) {
    const netIds = new Set<string>();
    for (const pid of comp.pinIds) {
      const netId = pinById.get(pid)?.netId;
      if (netId) netIds.add(netId);
    }
    comp.netIds = [...netIds];
    comp.degree = netIds.size;
  }

  report?.('Classifying nets, buses & diff pairs…');
  /* classification (name + structure + diff/bus membership) */
  for (const net of nets) {
    const { classes, evidence } = classifyNetName(net.name);
    net.classes = classes;
    net.evidence = evidence;
    if (net.hasTestpoint && !net.classes.includes('test')) {
      net.classes.push('test');
      net.evidence.push({ kind: 'structure', label: `testpoint ${net.testpointRefDes.join(', ')} attached`, confidence: 'proven' });
    }
    if (net.hasConnector && net.fanout <= 4 && net.classes.includes('signal')) {
      net.evidence.push({ kind: 'structure', label: 'terminates on a connector', confidence: 'proven' });
    }
    if ((net.classes.includes('power') || net.classes.includes('ground')) && net.fanout >= 8) {
      net.evidence.push({ kind: 'structure', label: `high fanout (${net.fanout} pins) consistent with a rail`, confidence: 'likely' });
    }
    net.confidence = net.evidence.some((e) => e.confidence === 'proven') ? 'proven'
      : net.evidence.some((e) => e.confidence === 'likely') ? 'likely' : 'heuristic';
  }
  const diffPairs = computeDiffPairs(nets, compById);
  for (const pair of diffPairs) {
    for (const id of [pair.positiveNetId, pair.negativeNetId]) {
      const net = netById.get(id);
      if (net && !net.classes.includes('diff-pair')) {
        net.classes.unshift('diff-pair');
        net.evidence.push({ kind: 'pairing', label: `differential pair "${pair.label}"`, confidence: pair.confidence });
      }
    }
  }
  const buses = computeBuses(nets);
  for (const bus of buses) for (const id of bus.netIds) {
    const net = netById.get(id);
    if (net && !net.classes.includes('bus')) {
      net.classes.push('bus');
      net.evidence.push({ kind: 'naming', label: `member of bus ${bus.name}[${bus.indices[0]}..${bus.indices[bus.indices.length - 1]}]`, confidence: 'likely' });
    }
  }
  const classPriority: NetClass[] = ['no-connect', 'ground', 'power', 'diff-pair', 'clock', 'reset', 'test', 'bus', 'control', 'connector', 'signal', 'unknown'];
  for (const net of nets) {
    net.netClass = classPriority.find((c) => net.classes.includes(c)) ?? 'signal';
    if (net.isSinglePin && net.netClass !== 'no-connect') net.warnings.push('single-pin net');
    if (net.netClass !== 'no-connect' && net.physicalIslands !== null && net.physicalIslands > 1 && net.fanout >= 2) {
      net.warnings.push(`${net.physicalIslands} physical copper islands`);
    }
    if (net.fanout >= 2 && net.segmentCount === 0 && geom && net.netClass !== 'no-connect') net.warnings.push('no routed copper found');
  }

  /* bipartite adjacency (O(E) via Sets) */
  const adjacency = new Map<string, string[]>();
  const adjacencySets = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    let set = adjacencySets.get(a);
    let list = adjacency.get(a);
    if (!set || !list) {
      set = new Set();
      list = [];
      adjacencySets.set(a, set);
      adjacency.set(a, list);
    }
    if (!set.has(b)) { set.add(b); list.push(b); }
  };
  for (const net of nets) {
    if (net.netClass === 'no-connect') continue;
    for (const cid of net.componentIds) { link(`net:${net.id}`, `comp:${cid}`); link(`comp:${cid}`, `net:${net.id}`); }
  }

  report?.('Computing analytics & integrity checks…');
  const graph: ConnectivityGraph = {
    nets, pins, components, netById, pinById, componentById: compById, adjacency,
    analytics: undefined as unknown as ConnectivityAnalytics,
    checks: [],
    sources: { pinRecords: input.pins.length > 0, geometry: Boolean(geom), rawXml: Boolean(xml) },
  };
  graph.analytics = computeAnalytics(graph, diffPairs, buses);
  graph.checks = computeIntegrityChecks(graph, input, xml);
  if (physicalResult.unknownSpanCount > 0) {
    graph.checks.push({
      id: 'check/unknown-via-span',
      code: 'unknown-via-span',
      severity: 'warning',
      confidence: 'proven',
      title: `${physicalResult.unknownSpanCount} via/drill(s) have unknown layer span`,
      detail: `These plated holes/vias could not be mapped to explicit or vendor-indexed stackup layers and were conservatively NOT bridged across layers. Examples: ${physicalResult.unknownSpanExamples.join('; ')}`,
      evidence: physicalResult.unknownSpanExamples.map((label) => ({ kind: 'geometry', label, confidence: 'proven' })),
    });
  }
  if (physicalResult.assumedSpanCount > 0) {
    graph.checks.push({
      id: 'check/assumed-through-via-span',
      code: 'assumed-through-via-span',
      severity: 'info',
      confidence: 'heuristic',
      title: `${physicalResult.assumedSpanCount} via/drill(s) assumed through-span (no span declared)`,
      detail: `These plated holes/vias declared no layer span and were assumed to bridge all conductor layers. Examples: ${physicalResult.assumedSpanExamples.join('; ')}`,
      evidence: physicalResult.assumedSpanExamples.map((label) => ({ kind: 'geometry', label, confidence: 'heuristic' })),
    });
  }
  if (physicalResult.partialSpanCount > 0) {
    graph.checks.push({
      id: 'check/partial-via-span',
      code: 'partial-via-span',
      severity: 'info',
      confidence: 'heuristic',
      title: `${physicalResult.partialSpanCount} via/drill(s) have a partial layer span`,
      detail: `These plated holes/vias declared only one resolvable span endpoint and were attached to that known layer only (not bridged to other layers, and not unioned with same-XY vias unless known layers overlap). Examples: ${physicalResult.partialSpanExamples.join('; ')}`,
      evidence: physicalResult.partialSpanExamples.map((label) => ({ kind: 'geometry', label, confidence: 'heuristic' })),
    });
  }
  if (physicalResult.arcTraceCount > 0) {
    graph.checks.push({
      id: 'check/arc-chord-approximation',
      code: 'arc-chord-approximation',
      severity: 'info',
      confidence: 'heuristic',
      title: `${physicalResult.arcTraceCount} arc trace segment(s) approximated (missing center or segment cap)`,
      detail: 'Arc traces with a center are checked as sagitta-bounded polylines (error <= ~0.001 mm). Counted arcs lacked a center or hit the segment cap and used a coarser approximation.',
      evidence: [],
    });
  }
  return graph;
}

function computeDiffPairs(nets: ConnNet[], compById: Map<string, ConnComponent>): DiffPairInfo[] {
  const summaries: NetSummary[] = nets.map((n) => ({ id: n.id, name: n.name, pinCount: n.fanout }));
  const byId = new Map(nets.map((n) => [n.id, n]));
  const pairs: DiffPairInfo[] = [];
  const used = new Set<string>();
  const push = (label: string, posId: string, negId: string) => {
    if (used.has(posId) || used.has(negId) || posId === negId) return;
    const pos = byId.get(posId); const neg = byId.get(negId);
    if (!pos || !neg) return;
    used.add(posId); used.add(negId);
    const shared = pos.componentIds.filter((c) => neg.componentIds.includes(c));
    const evidence: Evidence[] = [{ kind: 'naming', label: `complementary suffixes on "${label}"`, confidence: 'likely' }];
    if (shared.length > 0) evidence.push({ kind: 'structure', label: `share component(s) ${shared.map((c) => compById.get(c)?.refDes ?? c).join(', ')}`, confidence: 'likely' });
    const bothRouted = pos.traceLengthMm > 0 && neg.traceLengthMm > 0;
    if (bothRouted) evidence.push({ kind: 'geometry', label: `routed lengths ${pos.traceLengthMm.toFixed(1)} / ${neg.traceLengthMm.toFixed(1)} mm`, confidence: 'likely' });
    pairs.push({
      label, positiveNetId: posId, negativeNetId: negId,
      positiveLengthMm: pos.traceLengthMm, negativeLengthMm: neg.traceLengthMm,
      deltaLengthMm: pos.traceLengthMm - neg.traceLengthMm,
      sharedComponentIds: shared,
      confidence: shared.length > 0 || bothRouted ? 'likely' : 'heuristic',
      evidence,
    });
  };
  for (const cand of detectDifferentialPairs(summaries)) push(cand.label, cand.posNet.id, cand.negNet.id);
  // Extra suffix conventions the shared detector does not cover.
  const byName = new Map(nets.map((n) => [n.name.toUpperCase(), n]));
  const extra: Array<[RegExp, string]> = [
    [/^(.*?)TXP$/, 'TXN'], [/^(.*?)RXP$/, 'RXN'], [/^(.*?)_POS$/, '_NEG'],
    [/^(.*?)\+$/, '-'], [/^(.*?)_H$/, '_L'],
  ];
  for (const net of nets) {
    const up = net.name.toUpperCase();
    for (const [re, negSfx] of extra) {
      const m = re.exec(up);
      if (!m || m[1].length < 2) continue;
      const partner = byName.get(`${m[1]}${negSfx}`);
      if (partner) { push(m[1], net.id, partner.id); break; }
    }
  }
  return pairs.sort((a, b) => Math.abs(b.deltaLengthMm) - Math.abs(a.deltaLengthMm));
}

function computeBuses(nets: ConnNet[]): BusGroup[] {
  const groups = new Map<string, Array<{ net: ConnNet; index: number }>>();
  for (const net of nets) {
    const m = /^([A-Za-z][A-Za-z0-9_]*?)(?:\[(\d+)\]|_(\d+)|(\d+))$/.exec(net.name.trim());
    if (!m) continue;
    const index = Number(m[2] ?? m[3] ?? m[4]);
    if (!Number.isFinite(index) || index > 512) continue;
    const list = groups.get(m[1].toUpperCase()) ?? [];
    list.push({ net, index });
    groups.set(m[1].toUpperCase(), list);
  }
  const buses: BusGroup[] = [];
  for (const [name, members] of groups) {
    const indices = [...new Set(members.map((x) => x.index))].sort((a, b) => a - b);
    if (indices.length < 3) continue;
    const span = indices[indices.length - 1] - indices[0] + 1;
    if (span > indices.length * 3) continue; // too sparse to call a bus
    const missing = [];
    for (let i = indices[0]; i <= indices[indices.length - 1]; i++) if (!indices.includes(i)) missing.push(i);
    buses.push({
      name, netIds: members.sort((a, b) => a.index - b.index).map((x) => x.net.id),
      indices, missingIndices: missing, confidence: missing.length === 0 ? 'likely' : 'heuristic',
    });
  }
  return buses.sort((a, b) => b.netIds.length - a.netIds.length);
}

/* --------------------------------------------------------------- analytics */

/** Iterative Tarjan articulation points on the bipartite graph (no recursion). */
export function articulationPoints(adjacency: Map<string, string[]>): Set<string> {
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const result = new Set<string>();
  let time = 0;
  for (const start of adjacency.keys()) {
    if (disc.has(start)) continue;
    // stack frames: node, parent, child iterator index, tree-children count
    const stack: Array<{ node: string; parent: string | null; idx: number; children: number }> = [
      { node: start, parent: null, idx: 0, children: 0 },
    ];
    disc.set(start, ++time); low.set(start, time);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const neighbours = adjacency.get(frame.node) ?? [];
      if (frame.idx < neighbours.length) {
        const next = neighbours[frame.idx++];
        if (next === frame.parent) continue;
        if (disc.has(next)) {
          low.set(frame.node, Math.min(low.get(frame.node)!, disc.get(next)!));
        } else {
          frame.children += 1;
          disc.set(next, ++time); low.set(next, time);
          stack.push({ node: next, parent: frame.node, idx: 0, children: 0 });
        }
      } else {
        stack.pop();
        if (frame.parent !== null) {
          const parent = frame.parent;
          low.set(parent, Math.min(low.get(parent)!, low.get(frame.node)!));
          const parentFrame = stack[stack.length - 1];
          const parentIsRoot = parentFrame !== undefined && parentFrame.parent === null && parentFrame.node === parent;
          if (!parentIsRoot && low.get(frame.node)! >= disc.get(parent)!) result.add(parent);
          if (parentIsRoot && parentFrame.children > 1) result.add(parent);
        }
      }
    }
  }
  return result;
}

function computeAnalytics(
  graph: ConnectivityGraph, diffPairs: DiffPairInfo[], buses: BusGroup[],
): ConnectivityAnalytics {
  const { nets, pins, components } = graph;
  const unconnected = pins.filter((p) => !p.netId);
  const noConnect = pins.filter((p) => p.netId && p.isNoConnect);
  const byKey = new Map<string, ConnPin[]>();
  for (const p of pins) {
    const list = byKey.get(p.key) ?? [];
    list.push(p);
    byKey.set(p.key, list);
  }
  const duplicatePinRefs: ConnectivityAnalytics['duplicatePinRefs'] = [];
  const pinsOnMultipleNets: ConnectivityAnalytics['pinsOnMultipleNets'] = [];
  for (const [key, list] of byKey) {
    const netNames = [...new Set(list.map((p) => p.netName).filter((x): x is string => Boolean(x)))];
    if (list.length > 1) duplicatePinRefs.push({ key, count: list.length, netNames });
    if (netNames.length > 1) pinsOnMultipleNets.push({ key, netNames });
  }

  // Logical islands over bipartite graph; isolated components stand alone.
  const visited = new Set<string>();
  const islands: LogicalIsland[] = [];
  const nodes = [...graph.adjacency.keys()];
  for (const start of nodes) {
    if (visited.has(start)) continue;
    const queue = [start];
    visited.add(start);
    const compIds: string[] = [];
    const netIds: string[] = [];
    while (queue.length > 0) {
      const node = queue.pop()!;
      if (node.startsWith('comp:')) compIds.push(node.slice(5));
      else netIds.push(node.slice(4));
      for (const next of graph.adjacency.get(node) ?? []) {
        if (!visited.has(next)) { visited.add(next); queue.push(next); }
      }
    }
    islands.push({
      id: `island/${islands.length + 1}`, componentIds: compIds, netIds,
      pinCount: netIds.reduce((s, id) => s + (graph.netById.get(id)?.fanout ?? 0), 0),
      isMain: false,
    });
  }
  for (const comp of components) {
    if (!visited.has(`comp:${comp.id}`) && comp.netIds.length === 0) {
      islands.push({ id: `island/${islands.length + 1}`, componentIds: [comp.id], netIds: [], pinCount: comp.pinIds.length, isMain: false });
    }
  }
  islands.sort((a, b) => b.componentIds.length - a.componentIds.length);
  if (islands.length > 0) islands[0].isMain = true;

  const articulation = articulationPoints(graph.adjacency);
  const classCounts: Partial<Record<NetClass, number>> = {};
  for (const n of nets) classCounts[n.netClass] = (classCounts[n.netClass] ?? 0) + 1;

  const signalNets = nets.filter((n) => !['power', 'ground', 'no-connect'].includes(n.netClass) && n.fanout >= 2);
  const covered = signalNets.filter((n) => n.hasTestpoint).map((n) => n.id);

  const connectorMaps: ConnectorPinMap[] = components
    .filter((c) => c.kind === 'connector')
    .map((c) => ({
      componentId: c.id, refDes: c.refDes, partNumber: c.partNumber,
      pins: c.pinIds
        .map((pid) => graph.pinById.get(pid))
        .filter((p): p is ConnPin => Boolean(p))
        .sort((a, b) => naturalCompare(a.number, b.number))
        .map((p) => ({
          pinId: p.id, number: p.number, name: p.name, netId: p.netId, netName: p.netName,
          netClass: p.netId ? graph.netById.get(p.netId)?.netClass ?? null : null,
        })),
    }));

  const fanouts = nets.map((n) => n.fanout);
  return {
    componentCount: components.length,
    netCount: nets.length,
    pinCount: pins.length,
    connectedPinCount: pins.length - unconnected.length - noConnect.length,
    unconnectedPinIds: unconnected.map((p) => p.id),
    noConnectPinIds: noConnect.map((p) => p.id),
    singlePinNetIds: nets.filter((n) => n.isSinglePin).map((n) => n.id),
    stubNetIds: nets.filter((n) => n.isStub).map((n) => n.id),
    danglingPinIds: [
      ...unconnected.map((p) => p.id),
      ...nets.filter((n) => n.isSinglePin).flatMap((n) => n.pinIds),
    ],
    duplicatePinRefs: duplicatePinRefs.sort((a, b) => naturalCompare(a.key, b.key)),
    pinsOnMultipleNets: pinsOnMultipleNets.sort((a, b) => naturalCompare(a.key, b.key)),
    fanoutRanking: [...nets].sort((a, b) => b.fanout - a.fanout).map((n) => ({ netId: n.id, fanout: n.fanout })),
    hubs: [...components].sort((a, b) => b.degree - a.degree)
      .map((c) => ({ componentId: c.id, refDes: c.refDes, degree: c.degree })),
    islands,
    isolatedSubcircuits: islands.filter((i) => !i.isMain),
    articulationComponentIds: [...articulation].filter((n) => n.startsWith('comp:')).map((n) => n.slice(5)),
    criticalNetIds: [...articulation].filter((n) => n.startsWith('net:')).map((n) => n.slice(4)),
    classCounts,
    diffPairs,
    buses,
    testpointCoverage: {
      coveredNetIds: covered,
      uncoveredSignalNetIds: signalNets.filter((n) => !n.hasTestpoint).map((n) => n.id),
      ratio: signalNets.length > 0 ? covered.length / signalNets.length : 0,
    },
    connectorMaps,
    maxFanout: fanouts.length ? Math.max(...fanouts) : 0,
    avgFanout: fanouts.length ? fanouts.reduce((s, v) => s + v, 0) / fanouts.length : 0,
  };
}

/* --------------------------------------------------------- integrity checks */

import { computeIntegrityChecks } from './connectivityChecks';
export { findShortCandidates, groundReturnDistances } from './connectivityChecks';

/* ------------------------------------------------------------- pathfinding */

import { resolveEndpoint } from './connectivityPaths';
export {
  findAlternatePaths,
  findPath,
  findPowerRailPaths,
  formatPathReport,
  hasRegulatorKeyword,
  isMultiPinIcHop,
  multiPinIcHopPenalty,
  resolveEndpoint,
  MULTI_PIN_IC_HOP_PENALTY,
  MULTI_PIN_IC_REGULATOR_MAX_PINS,
  VIRTUAL_JUMPER_HOP_PENALTY,
  type PathNodeKind,
  type PathOptions,
  type PathResult,
  type PathStep,
} from './connectivityPaths';

/* ----------------------------------------------------------- power-tree/rail */

import {
  classifyPowerComponentRole,
  isPowerPathComponent,
  isVoltageSupplyRailName,
  listVoltageSupplyRails,
  POWER_TREE_CHAIN_CAP,
  type PowerTreeEdge,
  type PowerTreeNode,
  type PowerTreeOptions,
  type PowerTreeLiftedTerminator,
  type PowerTreeRemovedTerminator,
  type PowerTreeResult,
  type PowerTreeViaComponent,
} from './powerTree';

export {
  classifyPowerComponentRole,
  extractNominalVoltage,
  findPrimaryPowerInputRail,
  formatPowerTreeReport,
  isPowerPathComponent,
  isVoltageSupplyRailName,
  listVoltageSupplyRails,
  powerTreeChainLabel,
  powerTreeCollapsedLabel,
  powerTreeJumperLabels,
  POWER_TREE_CHAIN_CAP,
  type PowerComponentRole,
  type PowerTreeEdge,
  type PowerTreeNode,
  type PowerTreeLiftedTerminator,
  type PowerTreeOptions,
  type PowerTreeRemovedTerminator,
  type PowerTreeResult,
  type PowerTreeViaComponent,
} from './powerTree';


/**
 * Expands a Power Distribution Tree starting from a root rail, component, or
 * pin across series power components up to `maxDepth` hops, recording every
 * downstream/upstream rail, decoupling capacitor count, and major load ICs (>20 pins).
 */
export function buildPowerTreeFromRail(
  graph: ConnectivityGraph,
  rootSpec: string,
  maxDepth = 4,
  options: PowerTreeOptions = {},
): PowerTreeResult {
  const voltageRailsOnly = Boolean(options.voltageRailsOnly);
  const excludedIds = new Set<string>();
  for (const spec of options.excludedComponentIds ?? []) {
    const comp = graph.componentById.get(spec)
      ?? graph.components.find((c) => c.refDes === spec);
    if (comp) excludedIds.add(comp.id);
  }
  // Stage 3B white-wire jumpers, validated against the graph:
  // endpoints that are not graph pins never traverse. Their presence
  // switches expansion to pin-island-aware mode (below); without
  // jumpers the traversal is exactly the as-built logical one.
  const jumpers = (options.virtualJumpers ?? []).filter((j) =>
    j.fromPinId !== j.toPinId
    && graph.pinById.has(j.fromPinId) && graph.pinById.has(j.toPinId));
  // Lifted leads, validated; lead-side jumper ends imply the sever
  // even if liftedPins was not passed (fail closed).
  const liftedByPin = new Map<string, { pinId: string; mode: 'pad-lead-lifted' | 'lifted-lead'; modIds: string[]; labels: string[] }>();
  for (const l of options.liftedPins ?? []) {
    if (graph.pinById.has(l.pinId)) liftedByPin.set(l.pinId, l);
  }
  for (const j of jumpers) {
    for (const [pinId, side] of [[j.fromPinId, j.fromSide], [j.toPinId, j.toSide]] as const) {
      if (side === 'lead' && !liftedByPin.has(pinId)) {
        liftedByPin.set(pinId, {
          pinId, mode: 'lifted-lead', modIds: [j.id], labels: [j.label],
        });
      }
    }
  }
  const islandAware = jumpers.length > 0;
  let islandUnknownSeen = false;
  let jumperHopSeen = false;

  /**
   * Copper island a pin sits on, when knowable. Single-island nets
   * are island 1; split nets match the pin against the exported
   * copperIslands representative pad features. Null physicalIslands,
   * a truncated island list, or a pin absent from the representative
   * sample is unknown — expansion then assumes the whole net and
   * marks the hop estimated with an island-unknown caveat.
   */
  const islandOfPin = (
    net: ConnNet, pin: ConnPin,
  ): { index: number | null; unknown: boolean } => {
    if (!islandAware) return { index: null, unknown: false };
    if (net.physicalIslands === 1) return { index: 1, unknown: false };
    if (net.physicalIslands !== null && net.physicalIslands > 1
      && net.copperIslands && net.copperIslands.length > 0) {
      for (const island of net.copperIslands) {
        if (island.features.some(
          (f) => f.refDes === pin.refDes && f.pin === pin.number,
        )) {
          return { index: island.index, unknown: false };
        }
      }
    }
    return { index: null, unknown: true };
  };

  const resolved = resolveEndpoint(graph, rootSpec);
  if (!resolved) {
    return {
      found: false,
      rootLabel: rootSpec,
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: `Could not resolve "${rootSpec}" to a net, component, or pin.`,
    };
  }
  let startNetId: string | null = null;
  let rootPin: ConnPin | null = null;
  if (resolved.kind === 'net') {
    startNetId = resolved.id;
  } else if (resolved.kind === 'pin') {
    rootPin = graph.pinById.get(resolved.id) ?? null;
    startNetId = rootPin?.netId ?? null;
  } else {
    const comp = graph.componentById.get(resolved.id);
    if (comp && excludedIds.has(comp.id)) {
      return {
        found: false,
        rootLabel: resolved.label,
        rootNetId: null,
        maxDepth,
        nodes: [],
        edges: [],
        removedTerminators: [],
        note: `${comp.refDes} is virtually removed (what-if) — restore it or root the tree at a rail/pad.`,
      };
    }
    if (comp) {
      for (const pid of comp.pinIds) {
        const nid = graph.pinById.get(pid)?.netId ?? null;
        const net = nid ? graph.netById.get(nid) : null;
        if (net && net.netClass !== 'ground' && net.netClass !== 'no-connect') {
          startNetId = net.id;
          break;
        }
      }
    }
  }
  const rootNet = startNetId ? graph.netById.get(startNetId) : null;
  if (!rootNet) {
    return {
      found: false,
      rootLabel: resolved.label,
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: `Endpoint "${resolved.label}" has no non-ground net to expand a power tree from.`,
    };
  }

  const visitedAll = new Set<string>();
  const removedTerminators: PowerTreeRemovedTerminator[] = [];
  const terminatorKeys = new Set<string>();
  const liftedTerminators: PowerTreeLiftedTerminator[] = [];
  const liftedTerminatorKeys = new Set<string>();
  /** (anchorNet, comp) already credited as lifted-fed load/decap. */
  const liftedFedKeys = new Set<string>();
  const shownNodes = new Map<string, PowerTreeNode>();
  const edges: PowerTreeEdge[] = [];
  const emittedEdgeKeys = new Set<string>();
  const queuedStateKeys = new Set<string>();
  interface BridgeEntry {
    /** Null for a white-wire jumper hop (jumperLabel set instead). */
    comp: ConnComponent | null;
    jumperLabel: string | null;
    fromPin: string | null;
    toPin: string | null;
    fromPinId: string | null;
    toPinId: string | null;
  }
  interface QueueItem {
    netId: string;
    anchorNetId: string;
    anchorDepth: number;
    /** Ordered series elements collapsed since the anchor rail. */
    bridgeChain: BridgeEntry[];
    /** Non-V intermediate net names collapsed since the anchor rail. */
    collapsedNets: string[];
    chainTruncated: boolean;
    /** Nets on this path (ancestors + collapsed intermediates) for cycle protection. */
    pathNetIds: ReadonlySet<string>;
    /** Copper island reached on netId; null = whole net (root /
     *  single-island / island-unknown expansion). Visited identity
     *  is (netId, islandIndex), so a split net reached on a second
     *  island expands again from that island's pins. */
    islandIndex: number | null;
    /** Reached via jumper / downstream of one / unknown island. */
    estimated: boolean;
    islandUnknown: boolean;
  }
  const queue: QueueItem[] = [];
  const chainKeyOf = (chain: readonly BridgeEntry[]): string =>
    chain.map((e) => (e.comp
      ? `${e.comp.id}:${e.fromPin ?? ''}>${e.toPin ?? ''}`
      : `jumper:${e.jumperLabel ?? ''}:${e.fromPinId ?? ''}>${e.toPinId ?? ''}`))
      .join('|');
  const enqueue = (item: QueueItem): void => {
    // A collapsed net reached via a different series chain is a distinct
    // parallel path and must expand separately; identical states dedupe.
    // Island identity is part of the state: the same net on another
    // copper island is a different energization.
    const key = `${item.anchorNetId}\u0000${item.netId}`
      + `\u0000${item.islandIndex ?? 'all'}\u0000${chainKeyOf(item.bridgeChain)}`;
    if (queuedStateKeys.has(key)) return;
    queuedStateKeys.add(key);
    queue.push(item);
  };

  const makeNode = (
    net: ConnNet,
    depth: number,
    parentNetId: string | null,
    viaComp: ConnComponent | null,
    flags: { estimated?: boolean; viaJumperLabel?: string | null; islandUnknown?: boolean } = {},
  ): PowerTreeNode => {
    const seenLoadIds = new Set<string>();
    const seenDecapIds = new Set<string>();
    const seenDecapTotalIds = new Set<string>();
    const loadComponents: PowerTreeNode['loadComponents'] = [];
    const removedLoadComponents: NonNullable<PowerTreeNode['removedLoadComponents']> = [];
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const comp = graph.componentById.get(pin.componentId);
      if (!comp) continue;
      // Lifted pin: severed from this pad rail — it neither decaps
      // nor loads the rail through this pin (another non-lifted pin
      // of the same part on the net still qualifies it; a lead-side
      // jumper feed credits it as estimated, once).
      if (liftedByPin.has(pid)) {
        if (/^C\d/i.test(comp.refDes)) seenDecapTotalIds.add(comp.id);
        continue;
      }
      if (/^C\d/i.test(comp.refDes)) {
        seenDecapTotalIds.add(comp.id);
        if (!excludedIds.has(comp.id)) seenDecapIds.add(comp.id);
      }
      if (!seenLoadIds.has(comp.id) && (comp.pinIds.length > 20 || /^J\d*/i.test(comp.refDes))) {
        seenLoadIds.add(comp.id);
        (excludedIds.has(comp.id) ? removedLoadComponents : loadComponents).push({
          id: comp.id,
          refDes: comp.refDes,
          partNumber: comp.partNumber,
          pinCount: comp.pinIds.length,
        });
      }
    }
    loadComponents.sort((a, b) => b.pinCount - a.pinCount || a.refDes.localeCompare(b.refDes));
    return {
      netId: net.id,
      netName: net.name,
      netClass: net.netClass,
      depth,
      parentNetId,
      viaComponentId: viaComp?.id ?? null,
      viaComponentRef: viaComp?.refDes ?? null,
      viaComponentPart: viaComp?.partNumber ?? null,
      viaComponentRole: viaComp ? classifyPowerComponentRole(viaComp) : null,
      pinCount: net.fanout,
      decapCount: seenDecapIds.size,
      decapTotal: seenDecapTotalIds.size,
      layers: [...net.layers],
      viaCount: net.viaCount,
      copperLengthMm: net.traceLengthMm,
      childrenNetIds: [],
      loadComponents: loadComponents.slice(0, 12),
      removedLoadComponents: removedLoadComponents.slice(0, 12),
      removedTerminators: [],
      ...(liftedByPin.size > 0
        ? { liftedTerminators: [], estimatedDecapCount: 0 } : {}),
      ...(flags.estimated ? { estimated: true } : {}),
      ...(flags.viaJumperLabel ? { viaJumperLabel: flags.viaJumperLabel } : {}),
      ...(flags.islandUnknown ? { islandUnknown: true } : {}),
    };
  };

  // Root island: a pin root energizes only that pin's island; a
  // net/component root is the operator asserting the rail, so the
  // whole net (all islands) expands.
  const rootIsland = rootPin
    ? islandOfPin(rootNet, rootPin)
    : { index: null, unknown: false };
  if (rootIsland.unknown) islandUnknownSeen = true;
  const rootNode = makeNode(rootNet, 0, null, null, {
    islandUnknown: rootIsland.unknown,
  });
  shownNodes.set(rootNet.id, rootNode);
  visitedAll.add(rootNet.id);
  enqueue({
    netId: rootNet.id,
    anchorNetId: rootNet.id,
    anchorDepth: 0,
    bridgeChain: [],
    collapsedNets: [],
    chainTruncated: false,
    pathNetIds: new Set([rootNet.id]),
    islandIndex: rootIsland.index,
    estimated: false,
    islandUnknown: rootIsland.unknown,
  });

  const MAX_VISITED = voltageRailsOnly ? 220 : 80;
  const MAX_SHOWN = 80;
  // Distinct collapsed chains re-expand shared intermediates (parallel paths),
  // so bound total processed states independently of distinct-net count.
  const MAX_STATES = 6000;
  let processedStates = 0;

  while (queue.length > 0 && visitedAll.size < MAX_VISITED && processedStates < MAX_STATES) {
    const item = queue.shift()!;
    processedStates += 1;
    const {
      netId, anchorNetId, anchorDepth, bridgeChain, collapsedNets,
      chainTruncated, pathNetIds,
    } = item;
    // Depth guard applies to rail hops only: a long collapsed series chain at
    // a deep anchor is bounded by POWER_TREE_CHAIN_CAP, not by maxDepth.
    if (anchorDepth >= maxDepth) continue;
    const net = graph.netById.get(netId);
    if (!net) continue;

    /**
     * May expansion leave this net through `pin`? In island-aware
     * mode a pin known to sit on a different copper island than the
     * one reached must not leak energization across the split;
     * unknown membership is allowed but flags the hop estimated.
     */
    const pinGate = (pin: ConnPin): { allowed: boolean; unknown: boolean } => {
      if (!islandAware || item.islandIndex === null) {
        return { allowed: true, unknown: item.islandUnknown };
      }
      const m = islandOfPin(net, pin);
      if (m.unknown) return { allowed: true, unknown: true };
      return { allowed: m.index === item.islandIndex, unknown: false };
    };

    /** Shared hop handling for component and jumper bridges. */
    const hop = (
      entryOrEntries: BridgeEntry | BridgeEntry[],
      nextNet: ConnNet,
      exitPin: ConnPin,
      hopUnknown: boolean,
    ): void => {
      const entries = Array.isArray(entryOrEntries)
        ? entryOrEntries : [entryOrEntries];
      const arrival = islandOfPin(nextNet, exitPin);
      const estimated = item.estimated
        || entries.some((e) => e.jumperLabel !== null)
        || hopUnknown || arrival.unknown;
      if (hopUnknown || arrival.unknown) islandUnknownSeen = true;
      if (entries.some((e) => e.jumperLabel !== null)) jumperHopSeen = true;
      const nextChain = [...bridgeChain, ...entries];
      const isVoltage = !voltageRailsOnly || isVoltageSupplyRailName(nextNet.name);
      if (isVoltage) {
        // Edge emission is separate from BFS expansion: a parallel path into
        // an already-shown rail still emits its own edge. Expansion is
        // keyed by (net, island): a rail already shown but reached on a
        // new island expands again from that island's pins.
        const edgeKey = `${anchorNetId}\u0000${nextNet.id}\u0000${chainKeyOf(nextChain)}`;
        if (emittedEdgeKeys.has(edgeKey)) return;
        const firstDiscovery = !shownNodes.has(nextNet.id);
        if (firstDiscovery && shownNodes.size >= MAX_SHOWN) return;
        emittedEdgeKeys.add(edgeKey);
        visitedAll.add(nextNet.id);
        const keptChain = nextChain.slice(0, POWER_TREE_CHAIN_CAP);
        const viaComponents: PowerTreeViaComponent[] = keptChain
          .filter((e) => e.comp !== null)
          .map((e) => ({
            componentId: e.comp!.id,
            refDes: e.comp!.refDes,
            partNumber: e.comp!.partNumber,
            role: classifyPowerComponentRole(e.comp!),
            fromPin: e.fromPin,
            toPin: e.toPin,
          }));
        const jumperEntries = keptChain.filter((e) => e.jumperLabel !== null);
        const jumperEntry = jumperEntries[0];
        const viaJumperLabel = jumperEntry?.jumperLabel ?? null;
        const pinKeyOf = (pinId: string | null): string | null =>
          (pinId ? graph.pinById.get(pinId)?.key ?? null : null);
        const viaJumpers = jumperEntries.map((e) => ({
          label: e.jumperLabel!,
          fromPinKey: pinKeyOf(e.fromPinId),
          toPinKey: pinKeyOf(e.toPinId),
        }));
        const first = viaComponents[0];
        edges.push({
          fromNetId: anchorNetId,
          toNetId: nextNet.id,
          componentId: first?.componentId ?? '',
          refDes: first?.refDes ?? viaJumperLabel ?? '',
          partNumber: first?.partNumber ?? '',
          role: first?.role ?? 'other',
          viaComponents,
          collapsedNetNames: collapsedNets.slice(0, POWER_TREE_CHAIN_CAP),
          chainTruncated: chainTruncated || nextChain.length > POWER_TREE_CHAIN_CAP,
          ...(viaJumperLabel ? {
            viaJumperLabel,
            viaJumperLabels: viaJumpers.map((j) => j.label),
            viaJumpers,
            viaJumperFromPinKey: viaJumpers[0]?.fromPinKey ?? null,
            viaJumperToPinKey: viaJumpers[0]?.toPinKey ?? null,
          } : {}),
          ...(estimated ? { estimated: true } : {}),
        });
        if (firstDiscovery) {
          const parentNode = shownNodes.get(anchorNetId);
          const childNode = makeNode(
            nextNet, anchorDepth + 1, anchorNetId,
            keptChain.find((e) => e.comp !== null)?.comp ?? null,
            {
              estimated,
              viaJumperLabel,
              islandUnknown: hopUnknown || arrival.unknown,
            },
          );
          shownNodes.set(nextNet.id, childNode);
          if (parentNode && !parentNode.childrenNetIds.includes(nextNet.id)) {
            parentNode.childrenNetIds.push(nextNet.id);
          }
        } else if (!estimated) {
          // A later proven arrival upgrades an estimated node flag;
          // downstream nodes already emitted stay estimated
          // (conservative — never the reverse).
          const existing = shownNodes.get(nextNet.id);
          if (existing?.estimated) {
            existing.estimated = false;
            // Proven arrival: stale jumper/island provenance must not
            // linger on a node that is no longer estimated.
            existing.viaJumperLabel = null;
            existing.islandUnknown = false;
          }
        }
        enqueue({
          netId: nextNet.id,
          anchorNetId: nextNet.id,
          anchorDepth: anchorDepth + 1,
          bridgeChain: [],
          collapsedNets: [],
          chainTruncated: false,
          pathNetIds: new Set([...pathNetIds, nextNet.id]),
          islandIndex: arrival.index,
          estimated,
          islandUnknown: hopUnknown || arrival.unknown,
        });
      } else {
        // Collapse the intermediate non-V net: append the element and net
        // name to the chain and keep BFS anchored at the last shown rail.
        // Beyond the cap, traversal continues but the chain is flagged
        // truncated and only the first POWER_TREE_CHAIN_CAP elements emit.
        visitedAll.add(nextNet.id);
        const truncated = chainTruncated || nextChain.length > POWER_TREE_CHAIN_CAP;
        enqueue({
          netId: nextNet.id,
          anchorNetId,
          anchorDepth,
          bridgeChain: truncated ? nextChain.slice(0, POWER_TREE_CHAIN_CAP) : nextChain,
          collapsedNets: [...collapsedNets, nextNet.name].slice(0, POWER_TREE_CHAIN_CAP),
          chainTruncated: truncated,
          pathNetIds: new Set([...pathNetIds, nextNet.id]),
          islandIndex: arrival.index,
          estimated,
          islandUnknown: hopUnknown || arrival.unknown,
        });
      }
    };

    // ---- lifted-lead helpers (what-if sever + lead-jumper feed) ----
    const recordLiftedTerminator = (
      comp: ConnComponent, pin: ConnPin, downstream: string[],
    ): void => {
      const lifted = liftedByPin.get(pin.id);
      if (!lifted || excludedIds.has(comp.id)) return;
      const key = `${anchorNetId}\u0000${comp.id}\u0000${pin.id}`;
      if (liftedTerminatorKeys.has(key)) return;
      liftedTerminatorKeys.add(key);
      const anchorNode = shownNodes.get(anchorNetId);
      const term: PowerTreeLiftedTerminator = {
        componentId: comp.id,
        refDes: comp.refDes,
        partNumber: comp.partNumber,
        pinKey: pin.key,
        mode: lifted.mode,
        labels: [...lifted.labels],
        fromNetId: anchorNetId,
        fromNetName: anchorNode?.netName ?? net.name,
        downstreamNetNames: [...new Set(downstream)].sort(),
      };
      liftedTerminators.push(term);
      anchorNode?.liftedTerminators?.push(term);
    };
    /** Credit a lead-jumper-fed load/decap on the anchor rail once
     *  (parallel jumpers / re-arrivals never double-count). */
    const creditLiftedFeed = (
      comp: ConnComponent, liftedPin: ConnPin, jumperLabel: string,
    ): void => {
      if (excludedIds.has(comp.id)) return;
      const anchorNode = shownNodes.get(anchorNetId);
      if (!anchorNode) return;
      const key = `${anchorNetId}\u0000${comp.id}`;
      if (liftedFedKeys.has(key)) return;
      // Already counted through a non-lifted pin on the anchor net.
      const anchorNet = graph.netById.get(anchorNetId);
      const alreadyCounted = (anchorNet?.pinIds ?? []).some((pid) => {
        const ap = graph.pinById.get(pid);
        return ap?.componentId === comp.id && !liftedByPin.has(pid);
      });
      if (alreadyCounted) { liftedFedKeys.add(key); return; }
      liftedFedKeys.add(key);
      if (/^C\d/i.test(comp.refDes)) {
        anchorNode.decapCount = (anchorNode.decapCount ?? 0) + 1;
        anchorNode.estimatedDecapCount =
          (anchorNode.estimatedDecapCount ?? 0) + 1;
        if ((anchorNode.decapTotal ?? 0) < (anchorNode.decapCount ?? 0)) {
          anchorNode.decapTotal = anchorNode.decapCount;
        }
      }
      if ((comp.pinIds.length > 20 || /^J\d*/i.test(comp.refDes))
        && !anchorNode.loadComponents.some((l) => l.id === comp.id)
        && !(anchorNode.removedLoadComponents ?? [])
          .some((l) => l.id === comp.id)) {
        anchorNode.loadComponents.push({
          id: comp.id, refDes: comp.refDes,
          partNumber: comp.partNumber, pinCount: comp.pinIds.length,
          estimated: true, viaJumperLabel: jumperLabel,
          liftedPinKey: liftedPin.key,
        });
      }
    };
    /**
     * Expand through a power-path component entered at `entryPin`
     * (a normal pin, or a lifted lead fed by a jumper prefix).
     * Lifted exit pins sever to their pad net; a lead-side jumper
     * on an exit pin re-feeds onward (pad net, or the next
     * component's lead) as estimated provenance. Cycle-safe via
     * pathNetIds + chain component/jumper dedupe.
     */
    const expandThroughComp = (
      comp: ConnComponent,
      entryPin: ConnPin,
      prefix: BridgeEntry[],
      hopUnknown: boolean,
    ): void => {
      const seenNextNets = new Set<string>();
      for (const cPid of comp.pinIds) {
        if (cPid === entryPin.id) continue;
        const cPin = graph.pinById.get(cPid);
        if (!cPin) continue;
        const compEntry: BridgeEntry = {
          comp, jumperLabel: null,
          fromPin: entryPin.number, toPin: cPin.number,
          fromPinId: entryPin.id, toPinId: cPin.id,
        };
        if (bridgeChain.some((e) => e.comp?.id === comp.id
          && e.fromPin === entryPin.number && e.toPin === cPin.number)) {
          continue;
        }
        if (liftedByPin.has(cPid)) {
          // Severed exit: terminator note + optional lead-jumper feed.
          const downNet = cPin.netId ? graph.netById.get(cPin.netId) : null;
          recordLiftedTerminator(comp, cPin,
            downNet && downNet.netClass !== 'ground'
              && downNet.netClass !== 'no-connect' ? [downNet.name] : []);
          for (const jumper of jumpers) {
            const ends = [
              [jumper.fromPinId, jumper.fromSide, jumper.toPinId, jumper.toSide],
              [jumper.toPinId, jumper.toSide, jumper.fromPinId, jumper.fromSide],
            ] as const;
            for (const [srcId, srcSide, dstId, dstSide] of ends) {
              if (srcId !== cPid || srcSide !== 'lead') continue;
              const dstPin = graph.pinById.get(dstId);
              if (!dstPin) continue;
              const jumperEntry: BridgeEntry = {
                comp: null, jumperLabel: jumper.label,
                fromPin: cPin.number, toPin: dstPin.number,
                fromPinId: srcId, toPinId: dstId,
              };
              const chainSoFar = [...bridgeChain, ...prefix, compEntry];
              if (chainSoFar.some((e) => e.jumperLabel === jumper.label
                && e.fromPinId === srcId && e.toPinId === dstId)) continue;
              if (dstSide === 'lead') {
                const dstComp = graph.componentById.get(dstPin.componentId);
                if (!dstComp || excludedIds.has(dstComp.id)) continue;
                creditLiftedFeed(dstComp, dstPin, jumper.label);
                if (isPowerPathComponent(dstComp)
                  && !chainSoFar.some((e) => e.comp?.id === dstComp.id)) {
                  expandThroughComp(dstComp, dstPin,
                    [...prefix, compEntry, jumperEntry], hopUnknown);
                }
              } else if (dstPin.netId && dstPin.netId !== netId
                && !pathNetIds.has(dstPin.netId)) {
                const nextNet = graph.netById.get(dstPin.netId);
                if (!nextNet || nextNet.netClass === 'ground'
                  || nextNet.netClass === 'no-connect') continue;
                hop([...prefix, compEntry, jumperEntry],
                  nextNet, dstPin, hopUnknown);
              }
            }
          }
          continue;
        }
        if (!cPin.netId || cPin.netId === netId
          || seenNextNets.has(cPin.netId)) continue;
        seenNextNets.add(cPin.netId);
        const nextNet = graph.netById.get(cPin.netId);
        if (!nextNet || nextNet.netClass === 'ground'
          || nextNet.netClass === 'no-connect') continue;
        if (pathNetIds.has(nextNet.id)) continue;
        hop([...prefix, compEntry], nextNet, cPin, hopUnknown);
      }
    };

    // Collect unique power-path components attached to this net, keeping the
    // first island-allowed non-lifted pin as entry. A component whose
    // only island-allowed pins here are lifted is severed from this
    // rail (lifted terminator, no expansion).
    const entryPinByComp = new Map<string, { pin: ConnPin; unknown: boolean }>();
    const liftedEntryByComp = new Map<string, ConnPin>();
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const gate = pinGate(pin);
      if (!gate.allowed) continue;
      if (liftedByPin.has(pid)) {
        if (!liftedEntryByComp.has(pin.componentId)) {
          liftedEntryByComp.set(pin.componentId, pin);
        }
        continue;
      }
      if (entryPinByComp.has(pin.componentId)) continue;
      entryPinByComp.set(pin.componentId, { pin, unknown: gate.unknown });
    }
    for (const [compId, liftedPin] of liftedEntryByComp) {
      if (entryPinByComp.has(compId)) continue;
      const comp = graph.componentById.get(compId);
      if (!comp || !isPowerPathComponent(comp)) continue;
      const downstream = new Set<string>();
      for (const cPid of comp.pinIds) {
        const cPin = graph.pinById.get(cPid);
        if (!cPin?.netId || cPin.netId === netId) continue;
        const dn = graph.netById.get(cPin.netId);
        if (dn && dn.netClass !== 'ground' && dn.netClass !== 'no-connect') {
          downstream.add(dn.name);
        }
      }
      recordLiftedTerminator(comp, liftedPin, [...downstream]);
    }
    for (const [compId, entryInfo] of entryPinByComp) {
      const comp = graph.componentById.get(compId);
      if (!comp || !isPowerPathComponent(comp)) continue;
      if (excludedIds.has(comp.id)) {
        // What-if terminator: record once per (anchor rail, part),
        // naming the downstream nets it would have fed; no expansion.
        const key = `${anchorNetId}\u0000${comp.id}`;
        if (!terminatorKeys.has(key)) {
          terminatorKeys.add(key);
          const downstream = new Set<string>();
          for (const cPid of comp.pinIds) {
            const cPin = graph.pinById.get(cPid);
            if (!cPin?.netId || cPin.netId === netId) continue;
            const dn = graph.netById.get(cPin.netId);
            if (dn && dn.netClass !== 'ground' && dn.netClass !== 'no-connect') {
              downstream.add(dn.name);
            }
          }
          const anchorNode = shownNodes.get(anchorNetId);
          const term: PowerTreeRemovedTerminator = {
            componentId: comp.id,
            refDes: comp.refDes,
            partNumber: comp.partNumber,
            fromNetId: anchorNetId,
            fromNetName: anchorNode?.netName ?? net.name,
            downstreamNetNames: [...downstream].sort(),
          };
          removedTerminators.push(term);
          anchorNode?.removedTerminators?.push(term);
        }
        continue;
      }
      expandThroughComp(comp, entryInfo.pin, [], entryInfo.unknown);
    }

    // White-wire jumpers leaving this net. Only a pad-side end
    // triggers from its pad net (island gate on the pad); a
    // lead-side end never energizes from the pad net — instead the
    // wire feeds that component's lead (estimated), expanding
    // through it when it is a power-path part. Bare pads of removed
    // components bridge fine. A pad-to-pad jumper landing on
    // another island of the same net energizes that island
    // (estimated) without a self-edge; a jumper to a net already
    // on this path is a cycle.
    for (const jumper of jumpers) {
      for (const [srcId, srcSide, dstId, dstSide] of [
        [jumper.fromPinId, jumper.fromSide, jumper.toPinId, jumper.toSide],
        [jumper.toPinId, jumper.toSide, jumper.fromPinId, jumper.fromSide],
      ] as const) {
        if (srcSide === 'lead') continue;
        const srcPin = graph.pinById.get(srcId);
        const dstPin = graph.pinById.get(dstId);
        if (!srcPin || !dstPin || srcPin.netId !== netId) continue;
        const gate = pinGate(srcPin);
        if (!gate.allowed) continue;
        if (bridgeChain.some((e) => e.jumperLabel === jumper.label
          && e.fromPinId === srcId && e.toPinId === dstId)) continue;
        const entry: BridgeEntry = {
          comp: null, jumperLabel: jumper.label,
          fromPin: srcPin.number, toPin: dstPin.number,
          fromPinId: srcId, toPinId: dstId,
        };
        if (dstSide === 'lead') {
          const dstComp = graph.componentById.get(dstPin.componentId);
          if (!dstComp || excludedIds.has(dstComp.id)) continue;
          jumperHopSeen = true;
          if (gate.unknown) islandUnknownSeen = true;
          creditLiftedFeed(dstComp, dstPin, jumper.label);
          if (isPowerPathComponent(dstComp)
            && !bridgeChain.some((e) => e.comp?.id === dstComp.id)) {
            expandThroughComp(dstComp, dstPin, [entry], gate.unknown);
          }
          continue;
        }
        if (!dstPin.netId) continue;
        if (dstPin.netId === netId) {
          // Whole net already energized (net/component root): the
          // same-net jumper adds nothing.
          if (item.islandIndex === null && !item.islandUnknown) continue;
          const arrival = islandOfPin(net, dstPin);
          if (arrival.index !== null && arrival.index === item.islandIndex) continue;
          jumperHopSeen = true;
          if (gate.unknown || arrival.unknown) islandUnknownSeen = true;
          enqueue({
            netId,
            anchorNetId,
            anchorDepth,
            bridgeChain,
            collapsedNets,
            chainTruncated,
            pathNetIds,
            islandIndex: arrival.index,
            estimated: true,
            islandUnknown: gate.unknown || arrival.unknown,
          });
          continue;
        }
        if (pathNetIds.has(dstPin.netId)) continue;
        const nextNet = graph.netById.get(dstPin.netId);
        if (!nextNet || nextNet.netClass === 'ground'
          || nextNet.netClass === 'no-connect') continue;
        hop(entry, nextNet, dstPin, gate.unknown);
      }
    }
  }

  const nodes = [...shownNodes.values()];
  const hiddenCount = voltageRailsOnly ? Math.max(0, visitedAll.size - shownNodes.size) : 0;
  const whatIfNote = removedTerminators.length
    ? ` WHAT-IF: ${removedTerminators.length} removed series part(s) `
      + `(${removedTerminators.map((t) => t.refDes).join(', ')}) stop expansion; downstream rails unpowered.`
    : '';
  const liftedNote = liftedTerminators.length
    ? ` WHAT-IF: ${liftedTerminators.length} lifted lead(s) `
      + `(${liftedTerminators.map((t) => t.pinKey).join(', ')}) sever `
      + 'expansion from their pad rails; lead-side jumpers re-feed '
      + 'as estimated where modeled.'
    : '';
  const jumperNote = jumperHopSeen
    ? ' WHAT-IF: white-wire jumper(s) assumed (estimated) — rails reached '
      + 'through them are not as-built energized.'
      + (islandUnknownSeen
        ? ' Copper-island membership was unknown for some hops '
          + '(island-unknown caveat); those expansions assumed the whole net.'
        : '')
    : islandUnknownSeen
      ? ' Copper-island membership was unknown for some hops '
        + '(island-unknown caveat); those expansions assumed the whole net.'
      : '';
  return {
    found: true,
    rootLabel: rootNet.name,
    rootNetId: rootNet.id,
    maxDepth,
    nodes,
    edges,
    removedTerminators,
    ...(liftedByPin.size > 0 ? { liftedTerminators } : {}),
    note: (voltageRailsOnly
      ? `Expanded ${nodes.length} supply voltage rail(s) and ${edges.length} hop(s) from ${rootNet.name}${hiddenCount ? ` (${hiddenCount} non-V intermediate net(s) collapsed)` : ''}.`
      : `Expanded ${nodes.length} rail(s) and ${edges.length} power-element hop(s) from ${rootNet.name} (GND, capacitors, and >20-pin ICs excluded as pass-throughs).`) + whatIfNote + liftedNote + jumperNote,
  };
}

/**
 * Discovers every independent DC supply voltage domain on the board and merges
 * them into a single full-board PowerTreeResult overview (max 120 rails).
 */
export function buildAllPowerTrees(
  graph: ConnectivityGraph,
  maxDepth = 4,
  options: PowerTreeOptions = { voltageRailsOnly: true },
): PowerTreeResult {
  const candidates = listVoltageSupplyRails(graph);
  if (candidates.length === 0) {
    return {
      found: false,
      rootLabel: 'All Supply Rails',
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: 'No realistic supply voltage rails containing "V" were detected on this board.',
    };
  }
  const seenNetIds = new Set<string>();
  const allNodes: PowerTreeNode[] = [];
  const allEdges: PowerTreeEdge[] = [];
  const allTerminators: PowerTreeRemovedTerminator[] = [];
  const terminatorSeen = new Set<string>();
  const allLiftedTerminators: PowerTreeLiftedTerminator[] = [];
  const liftedTerminatorSeen = new Set<string>();
  let domainCount = 0;

  for (const rail of candidates) {
    if (seenNetIds.has(rail.id)) continue;
    if (allNodes.length >= 120) break;
    const sub = buildPowerTreeFromRail(graph, rail.name, maxDepth, options);
    if (!sub.found || sub.nodes.length === 0) continue;
    const freshNodes = sub.nodes.filter((n) => !seenNetIds.has(n.netId));
    if (freshNodes.length === 0) continue;
    domainCount++;
    for (const n of freshNodes) {
      seenNetIds.add(n.netId);
      allNodes.push(n);
    }
    for (const t of sub.removedTerminators ?? []) {
      const key = `${t.fromNetId}\u0000${t.componentId}`;
      if (!terminatorSeen.has(key)) { terminatorSeen.add(key); allTerminators.push(t); }
    }
    for (const t of sub.liftedTerminators ?? []) {
      const key = `${t.fromNetId}\u0000${t.componentId}\u0000${t.pinKey}`;
      if (!liftedTerminatorSeen.has(key)) {
        liftedTerminatorSeen.add(key); allLiftedTerminators.push(t);
      }
    }
    const freshSet = new Set(freshNodes.map((n) => n.netId));
    for (const e of sub.edges) {
      if (freshSet.has(e.fromNetId) && freshSet.has(e.toNetId)) {
        allEdges.push(e);
      }
    }
  }

  return {
    found: allNodes.length > 0,
    rootLabel: `All Supply Domains (${domainCount})`,
    rootNetId: allNodes[0]?.netId ?? null,
    maxDepth,
    nodes: allNodes,
    edges: allEdges,
    removedTerminators: allTerminators,
    ...(allLiftedTerminators.length
      ? { liftedTerminators: allLiftedTerminators } : {}),
    note: `Combined ${domainCount} independent supply domain(s): ${allNodes.length} rail(s) and ${allEdges.length} hop(s).`
      + (allTerminators.length
        ? ` WHAT-IF: ${allTerminators.length} removed series part(s) stop expansion.`
        : '')
      + (allLiftedTerminators.length
        ? ` WHAT-IF: ${allLiftedTerminators.length} lifted lead(s) sever expansion from pad rails.`
        : ''),
  };
}

/* ------------------------------------------------------------------ queries */

export {
  allLayers,
  commonNets,
  filterNets,
  layoutNeighborhood,
  neighborhood,
  netsOnLayer,
  type Neighborhood,
  type NetFilter,
} from './connectivityQueries';

/* ------------------------------------------------------------------ exports */

export {
  serializeConnectivityJson,
  serializeConnectivityMarkdown,
  serializeGraphJson,
  serializeNetlistCsv,
  serializePinNetCsv,
  serializePowerTreeCsv,
  serializePowerTreeJson,
  serializePowerTreeReport,
  type ExportOptions,
} from './connectivitySerializers';

/* --------------------------------------------------------------------- memo */

const graphCache = new WeakMap<ConnectivityInput, ConnectivityGraph>();

/** Memoized build keyed by input object identity (panel re-renders). */
export function buildConnectivityMemo(input: ConnectivityInput): ConnectivityGraph {
  const cached = graphCache.get(input);
  if (cached) return cached;
  const graph = buildConnectivity(input);
  graphCache.set(input, graph);
  return graph;
}
