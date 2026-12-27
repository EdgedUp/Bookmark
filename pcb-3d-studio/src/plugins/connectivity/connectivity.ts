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
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { detectDifferentialPairs } from '../search/commandIndex';

/* ------------------------------------------------------------------ types */

export type NetClass =
  | 'power' | 'ground' | 'clock' | 'reset' | 'control' | 'diff-pair'
  | 'bus' | 'test' | 'connector' | 'no-connect' | 'signal' | 'unknown';

export type ComponentKind =
  | 'ic' | 'connector' | 'testpoint' | 'passive' | 'discrete' | 'mechanical' | 'unknown';

export type Confidence = 'proven' | 'likely' | 'heuristic' | 'unknown';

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

/* --------------------------------------------------------- XML extraction */

export interface XmlPinRef { componentRef: string; pin: string; netName: string }
export interface XmlComponent { refDes: string; part: string; packageRef: string; layerRef: string }
export interface XmlPackage { name: string; pins: Array<{ number: string; name: string; type: string }> }
export interface XmlLayer { name: string; layerFunction: string; side: string }

export interface XmlConnectivity {
  /** net name -> pin refs declared under <Net>/<LogicalNet> */
  netPinRefs: Map<string, XmlPinRef[]>;
  allPinRefs: XmlPinRef[];
  components: XmlComponent[];
  packages: XmlPackage[];
  layers: XmlLayer[];
  /** net name -> padstack/hole (via-ish) count */
  viaCountByNet: Map<string, number>;
  /** net name -> set/layerfeature layers it appears on */
  layersByNet: Map<string, Set<string>>;
}

function parseAttrsLoose(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? '';
  return attrs;
}

/**
 * Defensive regex scan of IPC-2581 XML for connectivity facts, in the same
 * spirit as core/conformance.ts: comments, CDATA and processing instructions
 * are stripped first so commented-out nets never become connections.
 */
export function parseIpcConnectivityXml(xml: string): XmlConnectivity {
  const clean = xml.includes('<!--') || xml.includes('<![CDATA[') || xml.includes('<?')
    ? xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g, '')
    : xml;
  const out: XmlConnectivity = {
    netPinRefs: new Map(), allPinRefs: [], components: [], packages: [],
    layers: [], viaCountByNet: new Map(), layersByNet: new Map(),
  };
  const stack: string[] = [];
  let currentNet = '';
  let currentPackage: XmlPackage | null = null;
  let layerFeature = '';
  let setNet = '';
  let padStackNet: string | null = null;

  const noteLayer = (net: string, layer: string) => {
    if (!net || !layer) return;
    let s = out.layersByNet.get(net);
    if (!s) { s = new Set(); out.layersByNet.set(net, s); }
    s.add(layer);
  };

  const tagRe = /<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(clean)) !== null) {
    const closing = m[1] === '/';
    const name = m[2].toLowerCase().split(':').pop() ?? '';
    const selfClosing = m[4] === '/';
    if (closing) {
      if (name === 'net' || name === 'logicalnet') currentNet = '';
      else if (name === 'package' && currentPackage) { out.packages.push(currentPackage); currentPackage = null; }
      else if (name === 'layerfeature') { layerFeature = ''; setNet = ''; }
      else if (name === 'set') setNet = '';
      else if (name === 'padstack') padStackNet = null;
      const idx = stack.lastIndexOf(name);
      if (idx >= 0) stack.length = idx;
      continue;
    }
    const a = parseAttrsLoose(m[3] || '');
    switch (name) {
      case 'net':
      case 'logicalnet':
        currentNet = a.name ?? '';
        if (currentNet && !out.netPinRefs.has(currentNet)) out.netPinRefs.set(currentNet, []);
        break;
      case 'pinref': {
        const ref: XmlPinRef = {
          componentRef: a.componentref ?? a.component ?? '',
          pin: a.pin ?? a.pinname ?? '',
          netName: currentNet,
        };
        if (ref.componentRef) {
          out.allPinRefs.push(ref);
          if (currentNet) {
            const list = out.netPinRefs.get(currentNet) ?? [];
            list.push(ref);
            out.netPinRefs.set(currentNet, list);
          }
        }
        break;
      }
      case 'component':
        if (a.refdes) out.components.push({
          refDes: a.refdes, part: a.part ?? '', packageRef: a.packageref ?? '', layerRef: a.layerref ?? '',
        });
        break;
      case 'package':
        if (!currentPackage) currentPackage = { name: a.name ?? '', pins: [] };
        break;
      case 'pin':
        if (currentPackage && stack.includes('package')) {
          currentPackage.pins.push({ number: a.number ?? '', name: a.name ?? '', type: a.type ?? '' });
        }
        break;
      case 'layer':
        if (a.name) out.layers.push({ name: a.name, layerFunction: a.layerfunction ?? '', side: a.side ?? '' });
        break;
      case 'layerfeature':
        layerFeature = a.layerref ?? '';
        break;
      case 'set':
        setNet = a.net ?? '';
        noteLayer(setNet, layerFeature);
        break;
      case 'padstack': {
        padStackNet = a.net ?? '';
        if (padStackNet) out.viaCountByNet.set(padStackNet, (out.viaCountByNet.get(padStackNet) ?? 0) + 1);
        break;
      }
      case 'hole':
      case 'layerhole': {
        const net = padStackNet !== null ? padStackNet : setNet;
        const plating = (a.platingstatus ?? '').toUpperCase();
        if (net && padStackNet === null && plating.includes('VIA')) {
          out.viaCountByNet.set(net, (out.viaCountByNet.get(net) ?? 0) + 1);
        }
        break;
      }
      default:
        break;
    }
    if (!selfClosing) {
      stack.push(name);
    } else if (name === 'package' && currentPackage) {
      out.packages.push(currentPackage);
      currentPackage = null;
    } else if (name === 'net' || name === 'logicalnet') {
      currentNet = '';
    } else if (name === 'layerfeature') {
      layerFeature = '';
      setNet = '';
    } else if (name === 'set') {
      setNet = '';
    } else if (name === 'padstack') {
      padStackNet = null;
    }
  }
  if (currentPackage) out.packages.push(currentPackage);
  return out;
}

/* ------------------------------------------------------------ classification */

const GROUND_RE = /^(gnd|agnd|dgnd|pgnd|sgnd|vss|vssa|vssd|earth|chassis|shield|gnd[_-]?\d*|.*[_-]gnd)$/i;
const POWER_RE = /^(vcc|vdd|vdda|vddd|vbat|vbus|vin|vout|vref|vcore|vpll|vccint|vccaux|vddio|vccio|pwr|power|\+?\d+v\d*|\+?\d+\.\d+v|[-+]?\d+v|v\d+v\d*|.*[_-](vcc|vdd|pwr))$/i;
const CLOCK_RE = /(^|[_-])(clk|clock|xtal|osc|mclk|sclk|bclk|lrclk|pclk|hse|lse)([_-]|\d|$)/i;
const RESET_RE = /(^|[_-])(rst|reset|nrst|por|mclr|init)([_-]|\d|$)/i;
const CONTROL_RE = /(^|[_-])(en|enable|cs|ss|mosi|miso|sck|scl|sda|int|irq|gpio|ce|oe|we|rd|wr|ale|hold|wp|boot|mode|sel|addr|ctrl|ctl)([_-]|\d|$)/i;
const TEST_RE = /(^|[_-])(tp|test|jtag|swd|swdio|swclk|tdi|tdo|tck|tms|trst|debug|dbg)([_-]|\d|$)/i;
const NC_RE = /^(\$none\$?|none|no[_-]?net|unused|nc|n\/c|no[_-]?connect|unconnected|nc\d+|.*[_-]nc\d*)$/i;

export function classifyNetName(name: string): { classes: NetClass[]; evidence: Evidence[] } {
  const classes: NetClass[] = [];
  const evidence: Evidence[] = [];
  const add = (c: NetClass, label: string, conf: Confidence = 'likely') => {
    if (!classes.includes(c)) classes.push(c);
    evidence.push({ kind: 'name', label, confidence: conf });
  };
  const n = name.trim();
  if (!n) return { classes: ['unknown'], evidence: [{ kind: 'name', label: 'empty net name', confidence: 'unknown' }] };
  if (NC_RE.test(n)) add('no-connect', `name "${n}" matches no-connect convention`, 'proven');
  if (GROUND_RE.test(n)) add('ground', `name "${n}" matches ground convention`);
  else if (POWER_RE.test(n)) add('power', `name "${n}" matches power-rail convention`);
  if (CLOCK_RE.test(n)) add('clock', `name "${n}" contains clock token`);
  if (RESET_RE.test(n)) add('reset', `name "${n}" contains reset token`);
  if (TEST_RE.test(n)) add('test', `name "${n}" contains test/debug token`);
  if (CONTROL_RE.test(n) && !classes.includes('clock')) add('control', `name "${n}" contains control token`, 'heuristic');
  if (classes.length === 0) classes.push('signal');
  return { classes, evidence };
}

export function inferComponentKind(refDes: string, partNumber = '', packageName = ''): ComponentKind {
  const prefix = (/^[A-Za-z]+/.exec(refDes)?.[0] ?? '').toUpperCase();
  const hay = `${partNumber} ${packageName}`.toLowerCase();
  if (prefix === 'TP' || prefix === 'TPT' || /test\s?point/.test(hay)) return 'testpoint';
  if (['J', 'P', 'CN', 'CON', 'X'].includes(prefix) || /connector|header|receptacle|usb|rj45|terminal/.test(hay)) return 'connector';
  if (['R', 'C', 'L', 'FB', 'F', 'RV', 'RT'].includes(prefix)) return 'passive';
  if (['D', 'Q', 'LED', 'CR'].includes(prefix)) return 'discrete';
  if (['U', 'IC', 'M'].includes(prefix)) return 'ic';
  if (['MH', 'H', 'MP', 'FID'].includes(prefix) || /mounting|fiducial|standoff/.test(hay)) return 'mechanical';
  if (['Y', 'X', 'SW', 'S', 'K', 'T'].includes(prefix)) return 'discrete';
  return 'unknown';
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
  padLayerByPinKey: Map<string, string[]>;
  padPosByPinKey: Map<string, { x: number; y: number }>;
}

const ATTACH_TOL_MM = 0.35;
const ATTACH_TOL_SQ = ATTACH_TOL_MM * ATTACH_TOL_MM;

function distPointToSegSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const rx = px - projX;
  const ry = py - projY;
  return rx * rx + ry * ry;
}

interface PolyBox {
  layerName: string;
  net: string;
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  anchorKey: string;
}

function pointInOrNearPolygon(x: number, y: number, poly: PolyBox): boolean {
  if (
    x < poly.minX - ATTACH_TOL_MM ||
    x > poly.maxX + ATTACH_TOL_MM ||
    y < poly.minY - ATTACH_TOL_MM ||
    y > poly.maxY + ATTACH_TOL_MM
  ) {
    return false;
  }
  const pts = poly.points;
  const n = pts.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi) {
      inside = !inside;
    }
  }
  if (inside) return true;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    if (distPointToSegSq(x, y, pts[j].x, pts[j].y, pts[i].x, pts[i].y) <= ATTACH_TOL_SQ) {
      return true;
    }
  }
  return false;
}

function layersCompatible(a: string, b: string, layerSides: Record<string, string>): boolean {
  if (!a || !b || a === '*' || b === '*' || a === b) return true;
  if (/pads/i.test(a) || /pads/i.test(b)) {
    const sideA = layerSides[a]?.toUpperCase();
    const sideB = layerSides[b]?.toUpperCase();
    if ((sideA === 'TOP' || sideA === 'BOTTOM') && sideA === sideB) return true;
  }
  return false;
}

function analyzePhysical(geom: IpcBoardGeometry): Map<string, PhysicalNetInfo> {
  const byNet = new Map<string, PhysicalNetInfo>();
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
  const anchor = (net: string, layer: string, x: number, y: number): string => {
    const k = `${layer || '*'}|${qKey(x, y)}`;
    anchors.get(net)?.add(k);
    return k;
  };

  // Pre-index copper pours / planes (`geom.polygons`) by net so pads, traces,
  // and vias landing on a same-net pour union into one physical copper island.
  const polysByNet = new Map<string, PolyBox[]>();
  if (geom.polygons?.length) {
    for (let i = 0; i < geom.polygons.length; i++) {
      const poly = geom.polygons[i];
      if (!poly.net || poly.points.length < 3) continue;
      const info = get(poly.net);
      if (poly.layerName && !info.layers.has(poly.layerName)) info.layers.set(poly.layerName, 0);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of poly.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      const anchorKey = `poly|${poly.layerName || '*'}|${i}`;
      ufFor(poly.net).find(anchorKey);
      anchors.get(poly.net)?.add(anchorKey);
      const box: PolyBox = {
        layerName: poly.layerName,
        net: poly.net,
        points: poly.points,
        minX,
        minY,
        maxX,
        maxY,
        anchorKey,
      };
      const list = polysByNet.get(poly.net) ?? [];
      list.push(box);
      polysByNet.set(poly.net, list);
    }
    // Union overlapping same-net, compatible-layer polygons.
    for (const [net, polys] of polysByNet) {
      if (polys.length < 2) continue;
      const uf = ufFor(net);
      for (let i = 0; i < polys.length; i++) {
        const a = polys[i];
        for (let j = i + 1; j < polys.length; j++) {
          const b = polys[j];
          if (!layersCompatible(a.layerName, b.layerName, geom.layerSides)) continue;
          if (
            a.maxX + ATTACH_TOL_MM < b.minX ||
            b.maxX + ATTACH_TOL_MM < a.minX ||
            a.maxY + ATTACH_TOL_MM < b.minY ||
            b.maxY + ATTACH_TOL_MM < a.minY
          ) {
            continue;
          }
          const overlaps =
            a.points.some((pt) => pointInOrNearPolygon(pt.x, pt.y, b)) ||
            b.points.some((pt) => pointInOrNearPolygon(pt.x, pt.y, a));
          if (overlaps) uf.union(a.anchorKey, b.anchorKey);
        }
      }
    }
  }

  // 4 mm per-net spatial grid of polygons to avoid scanning every pour on a net
  // for every trace endpoint, pad, and via.
  const POLY_CELL_MM = 4;
  const polyGrid = new Map<string, PolyBox[]>();
  const polyOversizedByNet = new Map<string, PolyBox[]>();
  for (const [net, polys] of polysByNet) {
    for (const poly of polys) {
      const minBx = Math.floor((poly.minX - ATTACH_TOL_MM) / POLY_CELL_MM);
      const maxBx = Math.floor((poly.maxX + ATTACH_TOL_MM) / POLY_CELL_MM);
      const minBy = Math.floor((poly.minY - ATTACH_TOL_MM) / POLY_CELL_MM);
      const maxBy = Math.floor((poly.maxY + ATTACH_TOL_MM) / POLY_CELL_MM);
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

  const attachPolygons = (net: string, layer: string, x: number, y: number, selfAnchor: string) => {
    const bx = Math.floor(x / POLY_CELL_MM);
    const by = Math.floor(y / POLY_CELL_MM);
    const cell = polyGrid.get(`${net}|${bx}:${by}`);
    const oversized = polyOversizedByNet.get(net);
    if (!cell && !oversized) return;
    const uf = ufFor(net);
    if (cell) {
      for (const poly of cell) {
        if (layer !== '*' && !layersCompatible(layer, poly.layerName, geom.layerSides)) continue;
        if (pointInOrNearPolygon(x, y, poly)) {
          uf.union(selfAnchor, poly.anchorKey);
        }
      }
    }
    if (oversized) {
      for (const poly of oversized) {
        if (layer !== '*' && !layersCompatible(layer, poly.layerName, geom.layerSides)) continue;
        if (pointInOrNearPolygon(x, y, poly)) {
          uf.union(selfAnchor, poly.anchorKey);
        }
      }
    }
  };

  // Spatial index of trace and pad endpoints keyed per net (0.5 mm grid) for attachment and via bridging.
  const endpointIndex = new Map<string, Array<{ layer: string; x: number; y: number }>>();
  const addEndpoint = (net: string, layer: string, x: number, y: number) => {
    const k = `${net}|${qKey(x, y, 0.5)}`;
    const list = endpointIndex.get(k) ?? [];
    list.push({ layer, x, y });
    endpointIndex.set(k, list);
  };

  // Coarse 1 mm spatial grid of trace segments for mid-segment T-junction / via hits.
  const traceGrid = new Map<string, Array<{ layer: string; x1: number; y1: number; x2: number; y2: number; anchorKey: string }>>();
  for (const t of geom.traces) {
    if (!t.net) continue;
    const info = get(t.net);
    info.layers.set(t.layerName, (info.layers.get(t.layerName) ?? 0) + t.lengthMm);
    info.segments += 1;
    const uf = ufFor(t.net);
    const a1 = anchor(t.net, t.layerName, t.x1, t.y1);
    const a2 = anchor(t.net, t.layerName, t.x2, t.y2);
    uf.union(a1, a2);
    attachPolygons(t.net, t.layerName, t.x1, t.y1, a1);
    attachPolygons(t.net, t.layerName, t.x2, t.y2, a2);
    addEndpoint(t.net, t.layerName, t.x1, t.y1);
    addEndpoint(t.net, t.layerName, t.x2, t.y2);

    const minBx = Math.floor((Math.min(t.x1, t.x2) - ATTACH_TOL_MM));
    const maxBx = Math.floor((Math.max(t.x1, t.x2) + ATTACH_TOL_MM));
    const minBy = Math.floor((Math.min(t.y1, t.y2) - ATTACH_TOL_MM));
    const maxBy = Math.floor((Math.max(t.y1, t.y2) + ATTACH_TOL_MM));
    if ((maxBx - minBx + 1) * (maxBy - minBy + 1) <= 256) {
      const segEntry = { layer: t.layerName, x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2, anchorKey: a1 };
      for (let bx = minBx; bx <= maxBx; bx++) {
        for (let by = minBy; by <= maxBy; by++) {
          const gk = `${t.net}|${bx}:${by}`;
          const list = traceGrid.get(gk) ?? [];
          list.push(segEntry);
          traceGrid.set(gk, list);
        }
      }
    }
  }

  const attachMidSegments = (net: string, layer: string, x: number, y: number, selfAnchor: string) => {
    const uf = ufFor(net);
    const bx = Math.floor(x);
    const by = Math.floor(y);
    const list = traceGrid.get(`${net}|${bx}:${by}`);
    if (!list) return;
    for (const seg of list) {
      if (layer !== '*' && !layersCompatible(layer, seg.layer, geom.layerSides)) continue;
      if (distPointToSegSq(x, y, seg.x1, seg.y1, seg.x2, seg.y2) <= ATTACH_TOL_SQ) {
        uf.union(selfAnchor, seg.anchorKey);
      }
    }
  };

  const attachLayer = (net: string, layer: string, x: number, y: number) => {
    // Union with same-net, compatible-layer endpoints, mid-segments, and pours within 0.35 mm.
    const uf = ufFor(net);
    const self = anchor(net, layer, x, y);
    const bx = Math.round(x / 0.5); const by = Math.round(y / 0.5);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const e of endpointIndex.get(`${net}|${bx + dx}:${by + dy}`) ?? []) {
        if (layersCompatible(e.layer, layer, geom.layerSides) && Math.hypot(e.x - x, e.y - y) <= ATTACH_TOL_MM) {
          uf.union(self, `${e.layer || '*'}|${qKey(e.x, e.y)}`);
        }
      }
    }
    attachMidSegments(net, layer, x, y, self);
    attachPolygons(net, layer, x, y, self);
    return self;
  };
  const attachBridge = (net: string, x: number, y: number) => {
    // Union a via/PTH/layerless anchor across all layers at this XY within 0.35 mm.
    const uf = ufFor(net);
    const self = anchor(net, '*', x, y);
    const bx = Math.round(x / 0.5); const by = Math.round(y / 0.5);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const e of endpointIndex.get(`${net}|${bx + dx}:${by + dy}`) ?? []) {
        if (Math.hypot(e.x - x, e.y - y) <= ATTACH_TOL_MM) {
          uf.union(self, `${e.layer || '*'}|${qKey(e.x, e.y)}`);
        }
      }
    }
    attachMidSegments(net, '*', x, y, self);
    attachPolygons(net, '*', x, y, self);
    return self;
  };
  for (const p of geom.pads) {
    if (!p.net) continue;
    const info = get(p.net);
    info.pads += 1;
    if (p.layerName && !info.layers.has(p.layerName)) info.layers.set(p.layerName, 0);
    const isViaPad = (p.padUsage ?? '').toUpperCase() === 'VIA';
    if (p.layerName && !isViaPad) {
      attachLayer(p.net, p.layerName, p.x, p.y);
      addEndpoint(p.net, p.layerName, p.x, p.y);
    } else {
      attachBridge(p.net, p.x, p.y);
      addEndpoint(p.net, p.layerName || '*', p.x, p.y);
    }
    if (p.componentRef && p.pin) {
      const key = `${p.componentRef}.${p.pin}`;
      const layers = info.padLayerByPinKey.get(key) ?? [];
      if (p.layerName && !layers.includes(p.layerName)) layers.push(p.layerName);
      info.padLayerByPinKey.set(key, layers);
      if (!info.padPosByPinKey.has(key)) info.padPosByPinKey.set(key, { x: p.x, y: p.y });
    }
  }
  const viaSeen = new Set<string>();
  for (const h of geom.holes) {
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
    if (isPlated) attachBridge(h.net, h.x, h.y);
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
  for (const [net, info] of byNet) {
    const uf = ufs.get(net);
    const set = anchors.get(net);
    info.islands = uf && set && set.size > 0 ? uf.roots(set).size : null;
  }
  return byNet;
}

export function buildConnectivity(input: ConnectivityInput): ConnectivityGraph {
  const geom = input.ipcGeometry;
  const report = input.onProgress;
  if (input.rawXml) report?.('Parsing connectivity XML…');
  const xml = input.rawXml ? parseIpcConnectivityXml(input.rawXml) : null;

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
      isNoConnect: !net || NC_RE.test(net.name), padLayers: [], positionMm: null, sources: ['pins'],
    });
  }
  const addDerivedPin = (refDes: string, number: string, netName: string, source: string) => {
    const key = `${refDes}.${number}`;
    const net = ensureNet(`net/${netName}`, netName, source);
    const existing = (pinByKey.get(key) ?? []).find((p) => p.netId === net.id || p.netId === null);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (existing.netId === null) { existing.netId = net.id; existing.netName = net.name; existing.isNoConnect = NC_RE.test(net.name); }
      return;
    }
    const comp = ensureComponent(refDes, {}, source);
    comp.kind = inferComponentKind(comp.refDes, comp.partNumber, comp.packageName);
    const pinId = pinById.has(`pin/${key}`) ? `pin/${key}@${netName}` : `pin/${key}`;
    addPin({
      id: pinId, key, refDes, number, name: '', componentId: comp.id,
      netId: net.id, netName: net.name, isNoConnect: NC_RE.test(net.name),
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
  const physical = geom ? analyzePhysical(geom) : new Map<string, PhysicalNetInfo>();
  for (const [netName, info] of physical) {
    const net = ensureNet(`net/${netName}`, netName, 'geometry');
    net.layerLengthsMm = Object.fromEntries([...info.layers.entries()].sort((a, b) => b[1] - a[1]));
    net.layers = Object.keys(net.layerLengthsMm);
    net.traceLengthMm = [...info.layers.values()].reduce((s, v) => s + v, 0);
    net.segmentCount = info.segments;
    net.padCount = info.pads;
    net.viaCount = info.vias;
    net.physicalIslands = info.islands;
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

function segSegDistance(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): number {
  const ptSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
    const vx = x2 - x1; const vy = y2 - y1;
    const len2 = vx * vx + vy * vy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
    return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
  };
  // Crossing test
  const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const o1 = orient(ax, ay, bx, by, cx, cy); const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay); const o4 = orient(cx, cy, dx, dy, bx, by);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o3 !== 0) return 0;
  return Math.min(
    ptSeg(ax, ay, cx, cy, dx, dy), ptSeg(bx, by, cx, cy, dx, dy),
    ptSeg(cx, cy, ax, ay, bx, by), ptSeg(dx, dy, ax, ay, bx, by),
  );
}

/** Same-layer copper of different nets closer than the sum of half-widths. */
export function findShortCandidates(
  geom: IpcBoardGeometry, limit = 100,
): Array<{ netA: string; netB: string; layer: string; gapMm: number; x: number; y: number }> {
  const cell = 2; // mm
  const buckets = new Map<string, number[]>();
  const traces = geom.traces.filter((t) => t.net);
  traces.forEach((t, i) => {
    const halfW = Math.max(0, t.widthMm / 2);
    const minX = Math.floor((Math.min(t.x1, t.x2) - halfW) / cell);
    const maxX = Math.floor((Math.max(t.x1, t.x2) + halfW) / cell);
    const minY = Math.floor((Math.min(t.y1, t.y2) - halfW) / cell);
    const maxY = Math.floor((Math.max(t.y1, t.y2) + halfW) / cell);
    if ((maxX - minX + 1) * (maxY - minY + 1) > 400) return; // pathological long segment: skip bucketing
    for (let gx = minX; gx <= maxX; gx++) for (let gy = minY; gy <= maxY; gy++) {
      const k = `${t.layerName}|${gx}:${gy}`;
      const list = buckets.get(k) ?? [];
      list.push(i);
      buckets.set(k, list);
    }
  });
  const seen = new Set<string>();
  const out: Array<{ netA: string; netB: string; layer: string; gapMm: number; x: number; y: number }> = [];
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length && out.length < limit; i++) {
      for (let j = i + 1; j < list.length && out.length < limit; j++) {
        const a = traces[list[i]]; const b = traces[list[j]];
        if (a.net === b.net) continue;
        const pairKey = list[i] < list[j] ? `${list[i]}:${list[j]}` : `${list[j]}:${list[i]}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        const d = segSegDistance(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
        const clearance = (a.widthMm + b.widthMm) / 2;
        if (d < clearance) {
          const [netA, netB] = [a.net, b.net].sort();
          out.push({
            netA, netB, layer: a.layerName, gapMm: d - clearance,
            x: (a.x1 + a.x2) / 2, y: (a.y1 + a.y2) / 2,
          });
        }
      }
    }
    if (out.length >= limit) break;
  }
  // Dedupe by net pair + layer, keep worst (most negative) gap.
  const byPair = new Map<string, (typeof out)[number]>();
  for (const c of out) {
    const k = `${c.netA}|${c.netB}|${c.layer}`;
    const prev = byPair.get(k);
    if (!prev || c.gapMm < prev.gapMm) byPair.set(k, c);
  }
  return [...byPair.values()].sort((a, b) => a.gapMm - b.gapMm);
}

/** Min distance from each signal net's copper to any ground copper (grid). */
export function groundReturnDistances(
  graph: ConnectivityGraph, geom: IpcBoardGeometry,
): Map<string, number> {
  const groundNames = new Set(
    graph.nets.filter((n) => n.netClass === 'ground').map((n) => n.name.toLowerCase()),
  );
  const cell = 5;
  const grid = new Map<string, Array<{ x: number; y: number }>>();
  const addPt = (x: number, y: number) => {
    const k = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
    const list = grid.get(k) ?? [];
    list.push({ x, y });
    grid.set(k, list);
  };
  for (const t of geom.traces) if (groundNames.has(t.net.toLowerCase())) { addPt(t.x1, t.y1); addPt(t.x2, t.y2); }
  for (const p of geom.pads) if (groundNames.has(p.net.toLowerCase())) addPt(p.x, p.y);
  const result = new Map<string, number>();
  if (grid.size === 0) return result;
  const nearest = (x: number, y: number): number => {
    let best = Infinity;
    const bx = Math.floor(x / cell); const by = Math.floor(y / cell);
    for (let ring = 0; ring <= 3 && best === Infinity; ring++) {
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        for (const pt of grid.get(`${bx + dx}:${by + dy}`) ?? []) {
          best = Math.min(best, Math.hypot(pt.x - x, pt.y - y));
        }
      }
    }
    return best;
  };
  const samples = new Map<string, Array<{ x: number; y: number }>>();
  for (const t of geom.traces) {
    if (!t.net || groundNames.has(t.net.toLowerCase())) continue;
    const list = samples.get(t.net) ?? [];
    if (list.length < 24) list.push({ x: (t.x1 + t.x2) / 2, y: (t.y1 + t.y2) / 2 });
    samples.set(t.net, list);
  }
  for (const [net, pts] of samples) {
    let worst = 0;
    for (const pt of pts) {
      const d = nearest(pt.x, pt.y);
      if (Number.isFinite(d)) worst = Math.max(worst, d);
    }
    if (worst > 0) result.set(net, worst);
  }
  return result;
}

function computeIntegrityChecks(
  graph: ConnectivityGraph, input: ConnectivityInput, xml: XmlConnectivity | null,
): IntegrityCheck[] {
  const checks: IntegrityCheck[] = [];
  let seq = 0;
  const add = (c: Omit<IntegrityCheck, 'id'>) => checks.push({ ...c, id: `check/${++seq}` });
  const a = graph.analytics;

  for (const dup of a.pinsOnMultipleNets) {
    add({
      code: 'pin-multiple-nets', severity: 'error', confidence: 'proven',
      title: `Pin ${dup.key} appears on ${dup.netNames.length} nets`,
      detail: `Nets: ${dup.netNames.join(', ')}. A physical pin can only join one net; one of these records is wrong or a short exists.`,
      evidence: [{ kind: 'netlist', label: `${dup.key} -> ${dup.netNames.join(' / ')}`, confidence: 'proven' }],
    });
  }
  for (const dup of a.duplicatePinRefs) {
    if (dup.netNames.length > 1) continue;
    add({
      code: 'duplicate-pin-ref', severity: 'warning', confidence: 'proven',
      title: `Duplicate pin reference ${dup.key} (×${dup.count})`,
      detail: 'The same refdes.pin is declared more than once; fanout counts may be inflated.',
      evidence: [{ kind: 'netlist', label: `${dup.count} records for ${dup.key}`, confidence: 'proven' }],
    });
  }
  for (const netId of a.singlePinNetIds) {
    const net = graph.netById.get(netId)!;
    if (net.netClass === 'no-connect' || net.hasTestpoint) continue;
    add({
      code: 'single-pin-net', severity: 'warning', confidence: 'proven', netId, netName: net.name,
      title: `Single-pin net ${net.name}`,
      detail: `Only ${graph.pinById.get(net.pinIds[0])?.key ?? 'one pin'} is on this net — stub, missing PinRef, or intentional NC.`,
      evidence: [{ kind: 'netlist', label: 'fanout = 1', confidence: 'proven' }],
    });
  }
  if (a.unconnectedPinIds.length > 0) {
    const sample = a.unconnectedPinIds.slice(0, 8).map((id) => graph.pinById.get(id)?.key ?? id);
    add({
      code: 'unconnected-pins', severity: 'info', confidence: 'proven',
      title: `${a.unconnectedPinIds.length} pins with no net`,
      detail: `Examples: ${sample.join(', ')}${a.unconnectedPinIds.length > sample.length ? ', …' : ''}. Verify against datasheet NC pins.`,
      evidence: [{ kind: 'netlist', label: `${a.unconnectedPinIds.length} pins lack a net assignment`, confidence: 'proven' }],
    });
  }
  const anyViasParsed = graph.nets.some((n) => n.viaCount > 0);
  if (!anyViasParsed && graph.sources.geometry && graph.nets.some((n) => n.fanout >= 10)) {
    add({
      code: 'via-data-unparsed', severity: 'info', confidence: 'heuristic',
      title: 'No via-to-net assignments were parsed from this export',
      detail: 'Zero vias were attributed to any net, which almost certainly means this exporter\'s via/padstack structure was not recognized — not that the board has no vias. Per-rail via warnings are suppressed until via data parses.',
      evidence: [{ kind: 'geometry', label: 'viaCount = 0 for every net', confidence: 'heuristic' }],
    });
  }
  for (const net of graph.nets) {
    if (net.netClass !== 'no-connect' && net.fanout >= 2 && net.physicalIslands !== null && net.physicalIslands > 1) {
      add({
        code: 'open-candidate', severity: 'warning', confidence: 'likely', netId: net.id, netName: net.name,
        title: `Net ${net.name}: ${net.physicalIslands} physical copper islands`,
        detail: `Logically one net (${net.fanout} pins) but copper geometry forms ${net.physicalIslands} disconnected islands — possible open, or plane/pour copper missing from the export.`,
        evidence: [{ kind: 'geometry', label: `${net.segmentCount} segments, ${net.padCount} pads, ${net.viaCount} vias`, confidence: 'likely' }],
      });
    }
    if (anyViasParsed && (net.netClass === 'power' || net.netClass === 'ground') && net.fanout >= 10 && net.viaCount === 0 && graph.sources.geometry) {
      add({
        code: 'power-via-count', severity: 'warning', confidence: 'heuristic', netId: net.id, netName: net.name,
        title: `${net.name}: ${net.fanout} pins but no vias found`,
        detail: 'A rail this large normally stitches layers with vias; check the export includes padstacks or that the rail is single-layer by design.',
        evidence: [{ kind: 'geometry', label: `fanout ${net.fanout}, vias 0, pads ${net.padCount}`, confidence: 'heuristic' }],
      });
    }
    if (net.fanout >= 2 && graph.sources.geometry && net.segmentCount === 0 && net.padCount === 0
      && !['power', 'ground', 'no-connect'].includes(net.netClass)) {
      add({
        code: 'no-copper', severity: 'warning', confidence: 'likely', netId: net.id, netName: net.name,
        title: `Net ${net.name} has no routed copper`,
        detail: `${net.fanout} pins logically connected but no traces or pads in geometry — unrouted, or geometry export is incomplete.`,
        evidence: [{ kind: 'geometry', label: '0 segments, 0 pads', confidence: 'likely' }],
      });
    }
  }
  if (input.ipcGeometry) {
    for (const s of findShortCandidates(input.ipcGeometry)) {
      add({
        code: 'short-candidate', severity: 'error', confidence: 'heuristic',
        title: `Possible short: ${s.netA} ↔ ${s.netB} on ${s.layer}`,
        detail: `Copper edges overlap by ${Math.abs(s.gapMm).toFixed(3)} mm near (${s.x.toFixed(2)}, ${s.y.toFixed(2)}) mm. Heuristic: pours/planes and arc approximation can false-positive; verify in CAD.`,
        evidence: [{ kind: 'geometry', label: `edge gap ${s.gapMm.toFixed(3)} mm on ${s.layer}`, confidence: 'heuristic' }],
      });
    }
    const distances = groundReturnDistances(graph, input.ipcGeometry);
    for (const [netName, worst] of distances) {
      if (worst <= 10) continue;
      const net = graph.nets.find((n) => n.name === netName);
      if (!net || net.netClass === 'power') continue;
      add({
        code: 'ground-return', severity: 'info', confidence: 'heuristic', netId: net.id, netName,
        title: `${netName}: ground return up to ${worst.toFixed(1)} mm away`,
        detail: 'Sampled trace midpoints are far from any ground copper; check return path / reference plane continuity.',
        evidence: [{ kind: 'geometry', label: `worst sampled distance ${worst.toFixed(1)} mm`, confidence: 'heuristic' }],
      });
    }
  }
  if (xml) {
    const knownRefs = new Set(graph.components.map((c) => c.refDes));
    const bomRefs = new Set(input.bomRows.map((r) => r.refDes));
    const missing = new Map<string, number>();
    for (const ref of xml.allPinRefs) {
      if (!bomRefs.has(ref.componentRef) && input.bomRows.length > 0) {
        missing.set(ref.componentRef, (missing.get(ref.componentRef) ?? 0) + 1);
      }
    }
    for (const [refDes, count] of missing) {
      add({
        code: 'missing-pinref-component', severity: 'warning', confidence: 'proven',
        title: `PinRefs reference ${refDes}, absent from BOM`,
        detail: `${count} PinRef(s) point at a component with no BOM row — variant/DNP part or stale netlist.`,
        evidence: [{ kind: 'xml', label: `${count} PinRefs for ${refDes}`, confidence: 'proven' }],
      });
    }
    void knownRefs;
    // Pin numbers not present in the component's package definition.
    const pkgByName = new Map(xml.packages.map((p) => [p.name, p]));
    const compPkg = new Map(xml.components.map((c) => [c.refDes, c.packageRef]));
    const badPins = new Map<string, string[]>();
    for (const ref of xml.allPinRefs) {
      const pkg = pkgByName.get(compPkg.get(ref.componentRef) ?? '');
      if (!pkg || pkg.pins.length === 0 || !ref.pin) continue;
      const known = pkg.pins.some((p) => p.number === ref.pin || p.name === ref.pin);
      if (!known) {
        const list = badPins.get(ref.componentRef) ?? [];
        if (!list.includes(ref.pin)) list.push(ref.pin);
        badPins.set(ref.componentRef, list);
      }
    }
    for (const [refDes, bad] of badPins) {
      add({
        code: 'pinref-unknown-pin', severity: 'warning', confidence: 'likely',
        title: `${refDes}: PinRef pin(s) ${bad.join(', ')} not in package`,
        detail: `Package ${compPkg.get(refDes)} defines no such pin number/name — ordinal-vs-name addressing or wrong package.`,
        evidence: [{ kind: 'xml', label: `unknown pins ${bad.join(', ')}`, confidence: 'likely' }],
      });
    }
  }
  for (const bus of a.buses) {
    if (bus.missingIndices.length > 0) {
      add({
        code: 'bus-gap', severity: 'info', confidence: 'heuristic',
        title: `Bus ${bus.name} missing index ${bus.missingIndices.join(', ')}`,
        detail: `Members ${bus.indices.join(', ')} present; gaps may be intentional or a renamed net.`,
        evidence: [{ kind: 'naming', label: `${bus.netIds.length} bus members`, confidence: 'heuristic' }],
      });
    }
  }
  const sevRank: Record<CheckSeverity, number> = { error: 0, warning: 1, info: 2 };
  return checks.sort((x, y) => sevRank[x.severity] - sevRank[y.severity] || x.title.localeCompare(y.title));
}

/* ------------------------------------------------------------- pathfinding */

export type PathNodeKind = 'pin' | 'component' | 'net';
export interface PathStep {
  kind: PathNodeKind;
  id: string;
  label: string;
  /** How we arrived here from the previous step. */
  via: 'start' | 'net-membership' | 'component-internal' | 'pin-of-component';
  confidence: Confidence;
}
export interface PathResult {
  found: boolean;
  steps: PathStep[];
  /** Nets traversed, in order. */
  netIds: string[];
  componentIds: string[];
  hops: number;
  cost: number;
  physical: {
    layers: string[];
    viaCount: number;
    copperLengthMm: number;
    layerTransitions: number;
    manhattanMm: number | null;
    estimated: boolean;
  };
  note: string;
}
export interface PathOptions {
  /** Penalty for traversing through a component (internal path unproven). */
  componentPenalty?: number;
  avoidPowerGround?: boolean;
  /** Extra cost per mm of routed copper on traversed nets. */
  lengthWeight?: number;
  bannedNodeIds?: ReadonlySet<string>;
}

/** Resolve "U1", "U1.3", a net name, or a raw id to a graph node id. */
export function resolveEndpoint(
  graph: ConnectivityGraph, spec: string,
): { kind: PathNodeKind; id: string; label: string } | null {
  const s = spec.trim();
  if (!s) return null;
  if (graph.pinById.has(s)) { const p = graph.pinById.get(s)!; return { kind: 'pin', id: p.id, label: p.key }; }
  if (graph.componentById.has(s)) { const c = graph.componentById.get(s)!; return { kind: 'component', id: c.id, label: c.refDes }; }
  if (graph.netById.has(s)) { const n = graph.netById.get(s)!; return { kind: 'net', id: n.id, label: n.name }; }
  const pin = graph.pins.find((p) => p.key.toLowerCase() === s.toLowerCase());
  if (pin) return { kind: 'pin', id: pin.id, label: pin.key };
  const comp = graph.components.find((c) => c.refDes.toLowerCase() === s.toLowerCase());
  if (comp) return { kind: 'component', id: comp.id, label: comp.refDes };
  const net = graph.nets.find((n) => n.name.toLowerCase() === s.toLowerCase());
  if (net) return { kind: 'net', id: net.id, label: net.name };
  return null;
}

type NodeId = string; // pin:<id> | comp:<id> | net:<id>

function neighbours(
  graph: ConnectivityGraph, node: NodeId, opts: Required<Omit<PathOptions, 'bannedNodeIds'>>,
): Array<{ node: NodeId; cost: number; via: PathStep['via']; confidence: Confidence }> {
  const out: Array<{ node: NodeId; cost: number; via: PathStep['via']; confidence: Confidence }> = [];
  if (node.startsWith('pin:')) {
    const pin = graph.pinById.get(node.slice(4));
    if (!pin) return out;
    if (pin.netId) {
      const net = graph.netById.get(pin.netId);
      if (net && net.netClass !== 'no-connect') {
        const railPenalty = opts.avoidPowerGround && (net.netClass === 'power' || net.netClass === 'ground') ? 50 : 0;
        out.push({
          node: `net:${pin.netId}`,
          cost: 1 + railPenalty + net.traceLengthMm * opts.lengthWeight,
          via: 'net-membership', confidence: 'proven',
        });
      }
    }
    out.push({ node: `comp:${pin.componentId}`, cost: opts.componentPenalty, via: 'component-internal', confidence: 'heuristic' });
  } else if (node.startsWith('net:')) {
    const net = graph.netById.get(node.slice(4));
    if (!net || net.netClass === 'no-connect') return out;
    for (const pid of net.pinIds) {
      out.push({ node: `pin:${pid}`, cost: 0.1, via: 'net-membership', confidence: 'proven' });
    }
  } else if (node.startsWith('comp:')) {
    const comp = graph.componentById.get(node.slice(5));
    if (!comp) return out;
    for (const pid of comp.pinIds) {
      out.push({ node: `pin:${pid}`, cost: 0.1, via: 'pin-of-component', confidence: 'proven' });
    }
  }
  return out;
}

class MinHeap {
  private keys: number[] = [];
  private vals: NodeId[] = [];
  get size(): number { return this.keys.length; }
  push(key: number, val: NodeId): void {
    this.keys.push(key); this.vals.push(val);
    let i = this.keys.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent] <= this.keys[i]) break;
      [this.keys[parent], this.keys[i]] = [this.keys[i], this.keys[parent]];
      [this.vals[parent], this.vals[i]] = [this.vals[i], this.vals[parent]];
      i = parent;
    }
  }
  pop(): { key: number; val: NodeId } | null {
    if (this.keys.length === 0) return null;
    const top = { key: this.keys[0], val: this.vals[0] };
    const lastKey = this.keys.pop()!; const lastVal = this.vals.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastKey; this.vals[0] = lastVal;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1;
        let smallest = i;
        if (l < this.keys.length && this.keys[l] < this.keys[smallest]) smallest = l;
        if (r < this.keys.length && this.keys[r] < this.keys[smallest]) smallest = r;
        if (smallest === i) break;
        [this.keys[smallest], this.keys[i]] = [this.keys[i], this.keys[smallest]];
        [this.vals[smallest], this.vals[i]] = [this.vals[i], this.vals[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

const nodeKind = (node: NodeId): PathNodeKind =>
  node.startsWith('pin:') ? 'pin' : node.startsWith('net:') ? 'net' : 'component';
const nodeRawId = (node: NodeId): string => node.slice(node.indexOf(':') + 1);
const toNode = (kind: PathNodeKind, id: string): NodeId =>
  kind === 'pin' ? `pin:${id}` : kind === 'net' ? `net:${id}` : `comp:${id}`;

export function findPath(
  graph: ConnectivityGraph, fromSpec: string, toSpec: string, options: PathOptions = {},
): PathResult {
  const empty: PathResult = {
    found: false, steps: [], netIds: [], componentIds: [], hops: 0, cost: 0,
    physical: { layers: [], viaCount: 0, copperLengthMm: 0, layerTransitions: 0, manhattanMm: null, estimated: true },
    note: '',
  };
  const from = resolveEndpoint(graph, fromSpec);
  const to = resolveEndpoint(graph, toSpec);
  if (!from || !to) {
    return { ...empty, note: `Could not resolve ${!from ? `"${fromSpec}"` : `"${toSpec}"`} to a pin, component, or net.` };
  }
  const opts = {
    componentPenalty: options.componentPenalty ?? 4,
    avoidPowerGround: options.avoidPowerGround ?? false,
    lengthWeight: options.lengthWeight ?? 0,
  };
  const start = toNode(from.kind, from.id);
  const goal = toNode(to.kind, to.id);
  const banned = options.bannedNodeIds ?? new Set<string>();
  const dist = new Map<NodeId, number>([[start, 0]]);
  const prev = new Map<NodeId, { from: NodeId; via: PathStep['via']; confidence: Confidence }>();
  const heap = new MinHeap();
  heap.push(0, start);
  const settled = new Set<NodeId>();
  while (heap.size > 0) {
    const { key: d, val: node } = heap.pop()!;
    if (settled.has(node)) continue;
    settled.add(node);
    if (node === goal) break;
    for (const edge of neighbours(graph, node, opts)) {
      if (banned.has(edge.node) && edge.node !== goal) continue;
      const nd = d + edge.cost;
      if (nd < (dist.get(edge.node) ?? Infinity)) {
        dist.set(edge.node, nd);
        prev.set(edge.node, { from: node, via: edge.via, confidence: edge.confidence });
        heap.push(nd, edge.node);
      }
    }
  }
  if (!dist.has(goal)) {
    return { ...empty, note: `No logical path between ${from.label} and ${to.label} (separate islands, or only reachable through unconnected pins).` };
  }
  const nodes: NodeId[] = [goal];
  while (nodes[nodes.length - 1] !== start) {
    const p = prev.get(nodes[nodes.length - 1]);
    if (!p) break;
    nodes.push(p.from);
  }
  nodes.reverse();
  const steps: PathStep[] = nodes.map((node, i) => {
    const kind = nodeKind(node);
    const id = nodeRawId(node);
    const label = kind === 'pin' ? graph.pinById.get(id)?.key ?? id
      : kind === 'net' ? graph.netById.get(id)?.name ?? id
      : graph.componentById.get(id)?.refDes ?? id;
    const arrival = i === 0 ? null : prev.get(node);
    return {
      kind, id, label,
      via: i === 0 ? 'start' : arrival?.via ?? 'net-membership',
      confidence: i === 0 ? 'proven' : arrival?.confidence ?? 'proven',
    };
  });
  const netIds = steps.filter((s) => s.kind === 'net').map((s) => s.id);
  const componentIds = steps.filter((s) => s.kind === 'component').map((s) => s.id);
  const layers = new Set<string>();
  let viaCount = 0; let copper = 0; let transitions = 0;
  for (const id of netIds) {
    const net = graph.netById.get(id);
    if (!net) continue;
    net.layers.forEach((l) => layers.add(l));
    viaCount += net.viaCount;
    copper += net.traceLengthMm;
    transitions += Math.max(0, net.layers.length - 1);
  }
  const fromPin = from.kind === 'pin' ? graph.pinById.get(from.id) : null;
  const toPin = to.kind === 'pin' ? graph.pinById.get(to.id) : null;
  const manhattan = fromPin?.positionMm && toPin?.positionMm
    ? Math.abs(fromPin.positionMm.x - toPin.positionMm.x) + Math.abs(fromPin.positionMm.y - toPin.positionMm.y)
    : null;
  const throughComponent = steps.slice(0, -1).some((s) => s.via === 'component-internal');
  return {
    found: true, steps, netIds, componentIds,
    hops: Math.max(0, steps.length - 1), cost: dist.get(goal) ?? 0,
    physical: {
      layers: [...layers], viaCount, copperLengthMm: copper,
      layerTransitions: transitions, manhattanMm: manhattan,
      estimated: copper === 0,
    },
    note: throughComponent
      ? 'Path traverses at least one component internally — that hop is a logical assumption, not proven copper.'
      : 'Every hop is proven net membership.',
  };
}

/** k alternate paths by successively banning one intermediate node. */
export function findAlternatePaths(
  graph: ConnectivityGraph, fromSpec: string, toSpec: string, k = 3, options: PathOptions = {},
): PathResult[] {
  const primary = findPath(graph, fromSpec, toSpec, options);
  if (!primary.found) return [primary];
  const results = [primary];
  const signatures = new Set([primary.steps.map((s) => `${s.kind}:${s.id}`).join('>')]);
  const intermediates = primary.steps.slice(1, -1).filter((s) => s.kind !== 'pin');
  for (const mid of intermediates) {
    if (results.length >= k) break;
    const banned = new Set([toNode(mid.kind, mid.id)]);
    const alt = findPath(graph, fromSpec, toSpec, { ...options, bannedNodeIds: banned });
    if (!alt.found) continue;
    const sig = alt.steps.map((s) => `${s.kind}:${s.id}`).join('>');
    if (signatures.has(sig)) continue;
    signatures.add(sig);
    results.push(alt);
  }
  return results;
}

export function formatPathReport(path: PathResult, fromLabel: string, toLabel: string): string {
  if (!path.found) return `No path ${fromLabel} -> ${toLabel}. ${path.note}`;
  const lines = [
    `Path ${fromLabel} -> ${toLabel}: ${path.hops} hops, cost ${path.cost.toFixed(2)}`,
    path.steps.map((s) => s.label).join(' -> '),
    `Nets: ${path.netIds.length}, layers: ${path.physical.layers.join(', ') || 'unknown'}, vias: ${path.physical.viaCount}, copper: ${path.physical.copperLengthMm.toFixed(2)} mm${path.physical.estimated ? ' (no routed length; estimate unavailable)' : ''}`,
    path.note,
  ];
  return lines.join('\n');
}

/* ----------------------------------------------------------- power-tree/rail */

export type PowerComponentRole =
  | 'inductor/choke'
  | 'fuse/protection'
  | 'diode/rectifier'
  | 'transistor/switch'
  | 'series-resistor'
  | 'switch/relay'
  | 'regulator/opamp'
  | 'other';

export interface PowerTreeNode {
  netId: string;
  netName: string;
  netClass: NetClass;
  depth: number;
  parentNetId: string | null;
  viaComponentId: string | null;
  viaComponentRef: string | null;
  viaComponentPart: string | null;
  viaComponentRole: PowerComponentRole | null;
  pinCount: number;
  layers: string[];
  viaCount: number;
  copperLengthMm: number;
  childrenNetIds: string[];
  loadComponents: Array<{ id: string; refDes: string; partNumber: string; pinCount: number }>;
}

export interface PowerTreeEdge {
  fromNetId: string;
  toNetId: string;
  componentId: string;
  refDes: string;
  partNumber: string;
  role: PowerComponentRole;
}

export interface PowerTreeResult {
  found: boolean;
  rootLabel: string;
  rootNetId: string | null;
  maxDepth: number;
  nodes: PowerTreeNode[];
  edges: PowerTreeEdge[];
  note: string;
}

export function classifyPowerComponentRole(comp: Pick<ConnComponent, 'refDes' | 'pinIds'>): PowerComponentRole {
  const ref = comp.refDes.trim().toUpperCase();
  if (/^(?:L|FB|FL)\d*/.test(ref)) return 'inductor/choke';
  if (/^(?:F|FU|PTC|RT)\d*/.test(ref)) return 'fuse/protection';
  if (/^(?:D|CR|VR)\d*/.test(ref)) return 'diode/rectifier';
  if (/^(?:Q|M|FET)\d*/.test(ref)) return 'transistor/switch';
  if (/^(?:R|RN)\d*/.test(ref) && comp.pinIds.length <= 8) return 'series-resistor';
  if (/^(?:SW|S|K)\d*/.test(ref)) return 'switch/relay';
  if (/^(?:U|IC|REG|PS)\d*/.test(ref) && comp.pinIds.length <= 20) return 'regulator/opamp';
  return 'other';
}

export function isPowerPathComponent(comp: Pick<ConnComponent, 'refDes' | 'pinIds'>): boolean {
  const role = classifyPowerComponentRole(comp);
  return role !== 'other';
}

/**
 * Finds paths between two rails/pins/components restricted strictly to DC
 * power-delivery components (inductors, ferrite beads, fuses, diodes, MOSFETs,
 * series resistors, switches, and <=20-pin regulators/op-amps), blocking GND
 * and large digital ICs so paths never shortcut through ground or an ASIC.
 */
export function findPowerRailPaths(
  graph: ConnectivityGraph,
  fromSpec: string,
  toSpec: string,
  k = 3,
): PathResult[] {
  const from = resolveEndpoint(graph, fromSpec);
  const to = resolveEndpoint(graph, toSpec);
  const banned = new Set<string>();
  for (const net of graph.nets) {
    if (net.netClass === 'ground' || net.netClass === 'no-connect') {
      const id = `net:${net.id}`;
      if (id !== (from ? toNode(from.kind, from.id) : '') && id !== (to ? toNode(to.kind, to.id) : '')) {
        banned.add(id);
      }
    }
  }
  for (const comp of graph.components) {
    if (!isPowerPathComponent(comp)) {
      const id = `comp:${comp.id}`;
      if (id !== (from ? toNode(from.kind, from.id) : '') && id !== (to ? toNode(to.kind, to.id) : '')) {
        banned.add(id);
      }
    }
  }
  return findAlternatePaths(graph, fromSpec, toSpec, k, {
    avoidPowerGround: false,
    componentPenalty: 2.5,
    bannedNodeIds: banned,
  });
}

/**
 * Expands a Power Distribution Tree starting from a root rail, component, or
 * pin across series power components up to `maxDepth` hops, recording every
 * downstream/upstream rail and the major load ICs (>20 pins) on each rail.
 */
export function buildPowerTreeFromRail(
  graph: ConnectivityGraph,
  rootSpec: string,
  maxDepth = 4,
): PowerTreeResult {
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
  if (resolved.kind === 'net') {
    startNetId = resolved.id;
  } else if (resolved.kind === 'pin') {
    startNetId = graph.pinById.get(resolved.id)?.netId ?? null;
  } else {
    const comp = graph.componentById.get(resolved.id);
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

  const visitedNets = new Map<string, PowerTreeNode>();
  const edges: PowerTreeEdge[] = [];
  const queue: Array<{ netId: string; depth: number }> = [];

  const makeNode = (
    net: ConnNet,
    depth: number,
    parentNetId: string | null,
    viaComp: ConnComponent | null,
  ): PowerTreeNode => {
    const seenLoadIds = new Set<string>();
    const loadComponents: PowerTreeNode['loadComponents'] = [];
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const comp = graph.componentById.get(pin.componentId);
      if (!comp || seenLoadIds.has(comp.id)) continue;
      if (comp.pinIds.length > 20 || /^J\d*/i.test(comp.refDes)) {
        seenLoadIds.add(comp.id);
        loadComponents.push({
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
      layers: [...net.layers],
      viaCount: net.viaCount,
      copperLengthMm: net.traceLengthMm,
      childrenNetIds: [],
      loadComponents: loadComponents.slice(0, 12),
    };
  };

  const rootNode = makeNode(rootNet, 0, null, null);
  visitedNets.set(rootNet.id, rootNode);
  queue.push({ netId: rootNet.id, depth: 0 });

  while (queue.length > 0 && visitedNets.size < 80) {
    const { netId, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;
    const net = graph.netById.get(netId);
    const parentNode = visitedNets.get(netId);
    if (!net || !parentNode) continue;

    // Collect unique power-path components attached to this rail.
    const seenComps = new Set<string>();
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin || seenComps.has(pin.componentId)) continue;
      seenComps.add(pin.componentId);
      const comp = graph.componentById.get(pin.componentId);
      if (!comp || !isPowerPathComponent(comp)) continue;

      const role = classifyPowerComponentRole(comp);
      for (const cPid of comp.pinIds) {
        const cPin = graph.pinById.get(cPid);
        if (!cPin?.netId || cPin.netId === netId) continue;
        const nextNet = graph.netById.get(cPin.netId);
        if (!nextNet || nextNet.netClass === 'ground' || nextNet.netClass === 'no-connect') continue;
        if (visitedNets.has(nextNet.id)) continue;

        const childNode = makeNode(nextNet, depth + 1, netId, comp);
        visitedNets.set(nextNet.id, childNode);
        parentNode.childrenNetIds.push(nextNet.id);
        edges.push({
          fromNetId: netId,
          toNetId: nextNet.id,
          componentId: comp.id,
          refDes: comp.refDes,
          partNumber: comp.partNumber,
          role,
        });
        queue.push({ netId: nextNet.id, depth: depth + 1 });
        if (visitedNets.size >= 80) break;
      }
      if (visitedNets.size >= 80) break;
    }
  }

  const nodes = [...visitedNets.values()];
  return {
    found: true,
    rootLabel: rootNet.name,
    rootNetId: rootNet.id,
    maxDepth,
    nodes,
    edges,
    note: `Expanded ${nodes.length} rail(s) and ${edges.length} power-element hop(s) from ${rootNet.name} (GND, capacitors, and >20-pin ICs excluded as pass-throughs).`,
  };
}

export function formatPowerTreeReport(tree: PowerTreeResult): string {
  if (!tree.found) return `Power tree unavailable for ${tree.rootLabel}: ${tree.note}`;
  const lines = [`Power Tree from ${tree.rootLabel} (${tree.nodes.length} rails, ${tree.edges.length} hops):`];
  for (const n of tree.nodes) {
    const indent = '  '.repeat(n.depth);
    const via = n.viaComponentRef ? `via ${n.viaComponentRef} (${n.viaComponentRole}) -> ` : '';
    const loads = n.loadComponents.length ? ` | loads: ${n.loadComponents.map((l) => l.refDes).join(', ')}` : '';
    lines.push(`${indent}- ${via}${n.netName} (${n.pinCount} pins, ${n.viaCount} vias, layers: ${n.layers.join('/') || '?'})${loads}`);
  }
  lines.push(tree.note);
  return lines.join('\n');
}

/* ------------------------------------------------------------------ queries */

export interface NetFilter {
  query?: string;
  classes?: readonly NetClass[];
  minFanout?: number;
  maxFanout?: number;
  layer?: string;
  side?: string;
  componentKind?: ComponentKind;
  onlyWarnings?: boolean;
  onlyUntested?: boolean;
}

export function filterNets(graph: ConnectivityGraph, filter: NetFilter): ConnNet[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  return graph.nets.filter((net) => {
    if (q && !net.name.toLowerCase().includes(q) && !net.id.toLowerCase().includes(q)) return false;
    if (filter.classes && filter.classes.length > 0 && !filter.classes.some((c) => net.classes.includes(c))) return false;
    if (filter.minFanout !== undefined && net.fanout < filter.minFanout) return false;
    if (filter.maxFanout !== undefined && net.fanout > filter.maxFanout) return false;
    if (filter.layer && !net.layers.includes(filter.layer)) return false;
    if (filter.side && !net.sides.some((s) => s.toLowerCase().includes(filter.side!.toLowerCase()))) return false;
    if (filter.componentKind && !net.componentIds.some((id) => graph.componentById.get(id)?.kind === filter.componentKind)) return false;
    if (filter.onlyWarnings && net.warnings.length === 0) return false;
    if (filter.onlyUntested && net.hasTestpoint) return false;
    return true;
  });
}

export interface Neighborhood {
  componentIds: string[];
  netIds: string[];
  /** BFS distance (bipartite hops) per node id `comp:<id>`/`net:<id>`. */
  distance: Map<string, number>;
}

export function neighborhood(
  graph: ConnectivityGraph,
  spec: string,
  hops: number,
  options: { skipPowerGround?: boolean } = {},
): Neighborhood {
  const resolved = resolveEndpoint(graph, spec);
  const distance = new Map<string, number>();
  if (!resolved) return { componentIds: [], netIds: [], distance };
  let start: NodeId;
  if (resolved.kind === 'pin') {
    const pin = graph.pinById.get(resolved.id);
    start = pin?.netId ? `net:${pin.netId}` : `comp:${pin?.componentId ?? ''}`;
  } else {
    start = toNode(resolved.kind, resolved.id);
  }
  distance.set(start, 0);
  let frontier = [start];
  for (let d = 1; d <= hops; d++) {
    const next: NodeId[] = [];
    for (const node of frontier) {
      for (const nb of graph.adjacency.get(node) ?? []) {
        if (distance.has(nb)) continue;
        if (options.skipPowerGround && nb.startsWith('net:')) {
          const net = graph.netById.get(nb.slice(4));
          if (net && (net.netClass === 'power' || net.netClass === 'ground')) continue;
        }
        distance.set(nb, d);
        next.push(nb);
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  const componentIds: string[] = [];
  const netIds: string[] = [];
  for (const node of distance.keys()) {
    if (node.startsWith('comp:')) componentIds.push(node.slice(5));
    else netIds.push(node.slice(4));
  }
  return { componentIds, netIds, distance };
}

export function commonNets(graph: ConnectivityGraph, compSpecA: string, compSpecB: string): ConnNet[] {
  const a = resolveEndpoint(graph, compSpecA);
  const b = resolveEndpoint(graph, compSpecB);
  if (!a || !b) return [];
  const compA = a.kind === 'component' ? graph.componentById.get(a.id) : null;
  const compB = b.kind === 'component' ? graph.componentById.get(b.id) : null;
  if (!compA || !compB) return [];
  const setB = new Set(compB.netIds);
  return compA.netIds.filter((id) => setB.has(id))
    .map((id) => graph.netById.get(id)).filter((n): n is ConnNet => Boolean(n));
}

export function netsOnLayer(graph: ConnectivityGraph, layer: string): ConnNet[] {
  return graph.nets.filter((n) => n.layers.includes(layer));
}

export function allLayers(graph: ConnectivityGraph): string[] {
  const s = new Set<string>();
  for (const n of graph.nets) n.layers.forEach((l) => s.add(l));
  return [...s].sort(naturalCompare);
}

/** Deterministic radial layout for the SVG graph view. */
export function layoutNeighborhood(
  graph: ConnectivityGraph, centerSpec: string, hops: number,
  opts: { collapsePowerGround?: boolean; maxNodes?: number } = {},
): {
  nodes: Array<{ nodeId: string; kind: 'component' | 'net'; id: string; label: string; x: number; y: number; ring: number; netClass?: NetClass; degree: number }>;
  edges: Array<{ from: string; to: string }>;
  truncated: boolean;
} {
  const hood = neighborhood(graph, centerSpec, hops, { skipPowerGround: Boolean(opts.collapsePowerGround) });
  const maxNodes = opts.maxNodes ?? 140;
  const entries = [...hood.distance.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const truncated = entries.length > maxNodes;
  const kept = entries.slice(0, maxNodes);
  const keptSet = new Set(kept.map(([n]) => n));
  const byRing = new Map<number, string[]>();
  for (const [node, d] of kept) {
    const list = byRing.get(d) ?? [];
    list.push(node);
    byRing.set(d, list);
  }
  const nodes = kept.map(([node, ring]) => {
    const ringNodes = byRing.get(ring)!;
    const idx = ringNodes.indexOf(node);
    const angle = ring === 0 ? 0 : (idx / Math.max(1, ringNodes.length)) * Math.PI * 2 + ring * 0.35;
    const radius = ring * 130;
    const id = node.slice(node.indexOf(':') + 1);
    const isNet = node.startsWith('net:');
    const net = isNet ? graph.netById.get(id) : undefined;
    const comp = !isNet ? graph.componentById.get(id) : undefined;
    return {
      nodeId: node, kind: isNet ? 'net' as const : 'component' as const, id,
      label: isNet ? net?.name ?? id : comp?.refDes ?? id,
      x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, ring,
      netClass: net?.netClass,
      degree: isNet ? net?.degree ?? 0 : comp?.degree ?? 0,
    };
  });
  const edges: Array<{ from: string; to: string }> = [];
  const edgeSeen = new Set<string>();
  for (const [node] of kept) {
    for (const nb of graph.adjacency.get(node) ?? []) {
      if (!keptSet.has(nb)) continue;
      const key = [node, nb].sort().join('|');
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      edges.push({ from: node, to: nb });
    }
  }
  return { nodes, edges, truncated };
}

/* ------------------------------------------------------------------ exports */

export interface ExportOptions { boardName?: string; redact?: boolean }

function redactor(graph: ConnectivityGraph, redact: boolean) {
  const netMap = new Map<string, string>();
  const compMap = new Map<string, string>();
  if (redact) {
    [...graph.nets].sort((a, b) => a.name.localeCompare(b.name))
      .forEach((n, i) => netMap.set(n.name, `NET_${String(i + 1).padStart(4, '0')}`));
    [...graph.components].sort((a, b) => a.refDes.localeCompare(b.refDes))
      .forEach((c, i) => compMap.set(c.refDes, `COMP_${String(i + 1).padStart(4, '0')}`));
  }
  return {
    net: (name: string) => netMap.get(name) ?? name,
    ref: (refDes: string) => compMap.get(refDes) ?? refDes,
    part: (part: string) => (redact && part ? 'REDACTED' : part),
    board: (name: string) => (redact ? 'redacted-board' : name || 'pcb-board'),
  };
}

export function serializeConnectivityJson(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const payload = {
    version: 1,
    kind: 'connectivity',
    board: r.board(opts.boardName ?? ''),
    exportedAt: new Date().toISOString(),
    redacted: Boolean(opts.redact),
    sources: graph.sources,
    summary: {
      components: graph.analytics.componentCount,
      nets: graph.analytics.netCount,
      pins: graph.analytics.pinCount,
      islands: graph.analytics.islands.length,
      classCounts: graph.analytics.classCounts,
      testpointCoverageRatio: graph.analytics.testpointCoverage.ratio,
    },
    nets: graph.nets.map((n) => ({
      name: r.net(n.name), class: n.netClass, classes: n.classes, confidence: n.confidence,
      fanout: n.fanout, degree: n.degree, layers: n.layers, traceLengthMm: n.traceLengthMm,
      vias: n.viaCount, pads: n.padCount, physicalIslands: n.physicalIslands,
      hasTestpoint: n.hasTestpoint, warnings: n.warnings,
      pins: n.pinIds.map((pid) => {
        const p = graph.pinById.get(pid);
        return p ? `${r.ref(p.refDes)}.${p.number}` : pid;
      }),
    })),
    components: graph.components.map((c) => ({
      refDes: r.ref(c.refDes), partNumber: r.part(c.partNumber),
      package: opts.redact ? 'REDACTED' : c.packageName, kind: c.kind,
      side: c.side, degree: c.degree, pinCount: c.pinIds.length,
    })),
    diffPairs: graph.analytics.diffPairs.map((p) => ({
      label: opts.redact ? 'REDACTED' : p.label,
      positive: r.net(graph.netById.get(p.positiveNetId)?.name ?? p.positiveNetId),
      negative: r.net(graph.netById.get(p.negativeNetId)?.name ?? p.negativeNetId),
      deltaLengthMm: p.deltaLengthMm, confidence: p.confidence,
    })),
    buses: graph.analytics.buses.map((b) => ({
      name: opts.redact ? 'REDACTED' : b.name, members: b.netIds.length, missingIndices: b.missingIndices,
    })),
    checks: graph.checks.map((c) => ({
      code: c.code, severity: c.severity, confidence: c.confidence,
      title: opts.redact ? c.code : c.title,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function serializeGraphJson(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const nodes = [
    ...graph.components.map((c) => ({ id: `comp:${opts.redact ? r.ref(c.refDes) : c.id}`, kind: 'component', label: r.ref(c.refDes), componentKind: c.kind, degree: c.degree })),
    ...graph.nets.map((n) => ({ id: `net:${opts.redact ? r.net(n.name) : n.id}`, kind: 'net', label: r.net(n.name), netClass: n.netClass, fanout: n.fanout })),
  ];
  const edges: Array<{ source: string; target: string; pin: string }> = [];
  for (const pin of graph.pins) {
    if (!pin.netId) continue;
    const comp = graph.componentById.get(pin.componentId);
    const net = graph.netById.get(pin.netId);
    if (!comp || !net) continue;
    edges.push({
      source: `comp:${opts.redact ? r.ref(comp.refDes) : comp.id}`,
      target: `net:${opts.redact ? r.net(net.name) : net.id}`,
      pin: pin.number,
    });
  }
  return JSON.stringify({ version: 1, board: r.board(opts.boardName ?? ''), redacted: Boolean(opts.redact), nodes, edges }, null, 2);
}

export function serializeNetlistCsv(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const lines = [['Net', 'Class', 'Fanout', 'Components', 'Layers', 'Trace Length (mm)', 'Vias', 'Testpoint', 'Pins'].map(escapeCsvCell).join(',')];
  for (const n of [...graph.nets].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push([
      r.net(n.name), n.netClass, n.fanout, n.degree, n.layers.join(' '),
      n.traceLengthMm.toFixed(3), n.viaCount, n.hasTestpoint ? 'YES' : 'NO',
      n.pinIds.map((pid) => { const p = graph.pinById.get(pid); return p ? `${r.ref(p.refDes)}.${p.number}` : pid; }).join(' '),
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function serializePinNetCsv(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const lines = [['RefDes', 'Pin', 'Pin Name', 'Net', 'Net Class', 'Component Kind', 'Part Number', 'Pad Layers'].map(escapeCsvCell).join(',')];
  const sorted = [...graph.pins].sort((a, b) => naturalCompare(a.key, b.key));
  for (const p of sorted) {
    const comp = graph.componentById.get(p.componentId);
    const net = p.netId ? graph.netById.get(p.netId) : null;
    lines.push([
      r.ref(p.refDes), p.number, opts.redact ? '' : p.name,
      p.netName ? r.net(p.netName) : '', net?.netClass ?? '',
      comp?.kind ?? '', r.part(comp?.partNumber ?? ''), p.padLayers.join(' '),
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function serializeConnectivityMarkdown(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const a = graph.analytics;
  const lines: string[] = [
    `# Connectivity report — ${r.board(opts.boardName ?? '')}`,
    '',
    `- Components: ${a.componentCount} · Nets: ${a.netCount} · Pins: ${a.pinCount} (${a.connectedPinCount} connected)`,
    `- Logical islands: ${a.islands.length} (main: ${a.islands[0]?.componentIds.length ?? 0} components)`,
    `- Testpoint coverage: ${(a.testpointCoverage.ratio * 100).toFixed(1)}% of signal nets`,
    `- Sources: ${Object.entries(graph.sources).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}`,
    '',
    '## Net classes',
    '',
    ...Object.entries(a.classCounts).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
      .map(([cls, count]) => `- ${cls}: ${count}`),
    '',
    '## Highest fanout nets',
    '',
    ...a.fanoutRanking.slice(0, 15).map(({ netId, fanout }) => {
      const n = graph.netById.get(netId)!;
      return `- ${r.net(n.name)} (${n.netClass}) — ${fanout} pins, ${n.degree} components, ${n.viaCount} vias, ${n.traceLengthMm.toFixed(1)} mm`;
    }),
    '',
    '## Differential pairs',
    '',
    ...(a.diffPairs.length
      ? a.diffPairs.map((p) => `- ${opts.redact ? 'REDACTED' : p.label}: Δ ${p.deltaLengthMm.toFixed(2)} mm (${p.confidence})`)
      : ['- none detected']),
    '',
    '## Buses',
    '',
    ...(a.buses.length
      ? a.buses.map((b) => `- ${opts.redact ? 'REDACTED' : b.name}: ${b.netIds.length} members${b.missingIndices.length ? `, missing ${b.missingIndices.join(', ')}` : ''}`)
      : ['- none detected']),
    '',
    `## Integrity checks (${graph.checks.length})`,
    '',
    ...(graph.checks.length
      ? graph.checks.slice(0, 100).map((c) => `- [${c.severity}/${c.confidence}] ${opts.redact ? c.code : c.title}`)
      : ['- no findings']),
    '',
    '_Heuristic findings are labelled as such and need CAD verification; logical connectivity does not prove copper continuity._',
  ];
  return lines.join('\n');
}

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
