/**
 * Copper path graph (Milestone 1): per-net physical copper topology with
 * pin-to-pin Dijkstra queries. Pure TypeScript, no DOM/Three.
 *
 * Topology vs weights are separate: {@link buildCopperPathGraph} splits
 * traces at T/X junctions, pin-pad projections, via/PTH centres and pour
 * entries exactly once; {@link queryPinToPin} then weights the same graph
 * for a selectable metric (length | delay | resistance) and re-weights
 * freely for temperature / Er / copper-oz / stackup changes without
 * re-splitting.
 *
 * Contact/span semantics are shared with connectivity island analysis
 * (CONTACT_EPS_MM, resolveSpanLayers, oriented-rect distances, DDA grid
 * walk, hole exclusion, point-in-pour) and arc expansion with DRC
 * (expandArcSegment), so `found === false` iff the two pins sit on
 * different physical copper islands, modulo the documented pour-hop
 * approximation: pour traversal is a straight-line hop between
 * attachment points in the same pour (outside cutouts, never crossing
 * an `isHole` cutout; cutout vertices act as waypoints so a hop can
 * route around an anti-pad). When those hops still leave attachment
 * groups unjoined (dense pour, waypoint cap exhausted), a bounded
 * grid BFS (pourGridRouter) routes through walkable copper cells as a
 * last resort. Pour hops are flagged `viaPour` and the
 * result confidence drops to 'pour'; electrical estimation (fallback
 * stackup z, assumed span, default Er/copper, unknown drill) is the
 * separate `estimated` flag.
 */
import { expandArcSegment } from '../../core/geometry/arcSegment';
import {
  pointInRing, pointToSegmentDistance, segmentIntersection, segmentToSegmentDistance,
} from '../../core/geometry/predicates';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import {
  CONTACT_EPS_MM, distPointToRingBoundary, layersCompatible, orientedRectDistance,
  padContactShape, pointExcludedByHole, pointInOrNearPolygon, pointToOrientedRectDist,
  polygonsOverlapOutsideCutouts, rectCorners, resolveLayerIndexForCompat, resolveSpanLayers,
  segIntersectT, segmentToOrientedRectDist, walkSegmentGridCells,
  type PadContactShape, type PolyBox, type SpanResolutionResult,
} from '../connectivity/connectivity';
import {
  copperResistanceOhm, isInternalLayer, propagationDelayPs, resolveLayerElectrical,
} from './signalAnalyzer';
import { routePourGrid, segmentCrossesCutout } from './pourGridRouter';
import {
  buildPlaneFillPolygon, classifyPourCutouts,
  extractConnectedPourComponent, isPlaneSizedPour,
  PLANE_FILL_MAX_COMPONENTS_PER_POUR, pourPolygonVertexCount,
  ringAreaMm2, ringBbox,
  type CopperPourPolygon,
} from './planeFill';
import type { ReturnPathAnalysis } from './returnPath';

export type { CopperPourPolygon } from './planeFill';

/** Distinct pourPolygon vertices per query past which a diagnostic
 *  notes worker postMessage size (each polygon already capped). */
export const POUR_POLYGON_MESSAGE_VERTEX_WARN = 16384;

/* ------------------------------------------------------------------ types */

export type CopperPathMetric = 'length' | 'delay' | 'resistance';
export type CopperPathHopKind = 'trace' | 'via' | 'pour' | 'contact' | 'pad';
export type CopperPathConfidence = 'exact' | 'pour' | 'disconnected';

export interface CopperPinRef {
  componentRef: string;
  pin: string;
}

export interface CopperPathHop {
  kind: CopperPathHopKind;
  layerName: string;
  /** Via barrel hops only: layer at the far end of the barrel. */
  toLayerName?: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  lengthMm: number;
  widthMm: number;
  copperOz: number;
  er: number;
  isInternal: boolean;
  resistanceOhm: number;
  delayPs: number;
  viaPour: boolean;
  estimated: boolean;
  /** Trace hop derived from an arc segment (chord sub-segments). */
  isArc?: boolean;
  /** StepRepeat instance of the source trace (panelized boards). */
  stepInstance?: string;
  /**
   * Pour hops in a plane-sized pour only: bounded connected-pour
   * polygon (outer ring + scoped interior cutouts) for the plane-hop
   * fill overlay. Shared by reference across hops in the same pour
   * (structured clone preserves identity); absent on narrow pours,
   * which keep the capped dashed ribbon. Visual only — never feeds
   * widthMm/resistance.
   */
  pourPolygon?: CopperPourPolygon;
  /** Via hops only: parsed pad diameter (return-path ring radius). */
  viaPadDiameterMm?: number;
  /** Via hops only: parsed drill diameter. */
  viaDrillDiameterMm?: number;
}

export interface PinToPinMetrics {
  found: boolean;
  netName: string;
  from: CopperPinRef;
  to: CopperPinRef;
  metric: CopperPathMetric;
  /** Totals are exactly the sum over hops (invariant for every metric). */
  lengthMm: number;
  delayPs: number;
  resistanceOhm: number;
  hops: CopperPathHop[];
  confidence: CopperPathConfidence;
  /** Electrical estimation (pour / fallback z / default Er/oz / assumed
   * span / unknown drill), independent of topology confidence. */
  estimated: boolean;
  diagnostics: string[];
  /** Return-path discontinuity analysis, attached by the signals worker
   *  queryPinPath path (not persisted; absent on bare graph queries). */
  returnPath?: ReturnPathAnalysis;
}

export interface CopperPathQueryOptions {
  metric?: CopperPathMetric;
  stackup?: IpcStackupData | null;
  temperatureC?: number;
  defaultCopperOz?: number;
  defaultEr?: number;
  /** Overrides win over stackup values and clear that estimated source. */
  copperOzOverride?: number;
  erOverride?: number;
}

export interface CopperGraphNode {
  id: number;
  x: number;
  y: number;
  layerName: string;
}

export interface CopperGraphEdge {
  a: number;
  b: number;
  kind: CopperPathHopKind;
  layerName: string;
  toLayerName?: string;
  /** Geometric XY length; via barrels store 0 and derive z at query time. */
  lengthMm: number;
  widthMm: number;
  viaFromLayerIdx?: number;
  viaToLayerIdx?: number;
  drillDiameterMm?: number;
  padDiameterMm?: number;
  /** Plane-sized pour edges only: shared fill payload (see hop). */
  pourPolygon?: CopperPourPolygon;
  /** Topology-level estimation (assumed span, unknown drill, ...). */
  estimated?: boolean;
  /** Edge split from an arc trace segment. */
  isArc?: boolean;
  /** StepRepeat instance of the source trace (panelized boards). */
  stepInstance?: string;
}

export interface CopperPathGraph {
  netName: string;
  conductorLayers: string[];
  layerSides: Record<string, string>;
  nodes: CopperGraphNode[];
  edges: CopperGraphEdge[];
  adjacency: Array<Array<{ edge: number; other: number }>>;
  /** `REFDES.pin` -> terminal node ids (all layers of the pin's pads). */
  pinTerminals: Map<string, number[]>;
  diagnostics: string[];
  stats: {
    traceSegments: number;
    subSegments: number;
    pads: number;
    holes: number;
    pours: number;
    nodes: number;
    edges: number;
  };
}

/* --------------------------------------------------------------- helpers */

const CELL_MM = 1;
const RADIUS_TIER_CAPS_MM = [0.25, 0.5, 1, 2, 4] as const;
const SPLIT_MERGE_MM = 1e-3;
const POUR_PAIRWISE_MAX = 128;
const POUR_WAYPOINT_CAP = 768;
const VIA_PLATING_MM = 0.025;
const RHO_CU_20C = 1.68e-8;
const ALPHA_CU = 0.00393;

function radiusTier(radiusMm: number): number {
  for (let i = 0; i < RADIUS_TIER_CAPS_MM.length; i++) {
    if (radiusMm <= RADIUS_TIER_CAPS_MM[i]) return i;
  }
  return RADIUS_TIER_CAPS_MM.length;
}

function pinKey(ref: CopperPinRef): string {
  return `${ref.componentRef}.${ref.pin}`;
}

export function normalizePinRef(ref: CopperPinRef | string): CopperPinRef {
  if (typeof ref !== 'string') return { componentRef: ref.componentRef, pin: ref.pin };
  const dot = ref.lastIndexOf('.');
  if (dot <= 0) return { componentRef: ref, pin: '' };
  return { componentRef: ref.slice(0, dot), pin: ref.slice(dot + 1) };
}

interface Split {
  t: number;
  x: number;
  y: number;
  nodeId: number;
}

interface SubSeg {
  layerName: string;
  layerKey: string;
  x1: number; y1: number; x2: number; y2: number;
  widthMm: number;
  halfW: number;
  len: number;
  isArc: boolean;
  stepInstance?: string;
  splits: Split[];
}

function addSplit(seg: SubSeg, t: number): Split {
  const tc = Math.max(0, Math.min(1, t));
  const split: Split = {
    t: tc,
    x: seg.x1 + (seg.x2 - seg.x1) * tc,
    y: seg.y1 + (seg.y2 - seg.y1) * tc,
    nodeId: -1,
  };
  seg.splits.push(split);
  return split;
}

function projectionT(px: number, py: number, seg: SubSeg): number {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-18) return 0;
  return Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq));
}

/** Closest-point parameters between two segments (intersection wins). */
function closestSegParams(
  a: SubSeg, b: SubSeg,
): { ta: number; tb: number; pa: { x: number; y: number }; pb: { x: number; y: number }; dist: number } {
  const hit = segmentIntersection(a, b);
  if (hit) {
    return { ta: hit.t, tb: hit.u, pa: { x: hit.x, y: hit.y }, pb: { x: hit.x, y: hit.y }, dist: 0 };
  }
  let best: { ta: number; tb: number; dist: number } | null = null;
  const consider = (ta: number, tb: number) => {
    const pa = { x: a.x1 + (a.x2 - a.x1) * ta, y: a.y1 + (a.y2 - a.y1) * ta };
    const pb = { x: b.x1 + (b.x2 - b.x1) * tb, y: b.y1 + (b.y2 - b.y1) * tb };
    const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
    if (!best || dist < best.dist) best = { ta, tb, dist };
  };
  consider(0, projectionT(a.x1, a.y1, b));
  consider(1, projectionT(a.x2, a.y2, b));
  consider(projectionT(b.x1, b.y1, a), 0);
  consider(projectionT(b.x2, b.y2, a), 1);
  const { ta, tb, dist } = best!;
  return {
    ta, tb, dist,
    pa: { x: a.x1 + (a.x2 - a.x1) * ta, y: a.y1 + (a.y2 - a.y1) * ta },
    pb: { x: b.x1 + (b.x2 - b.x1) * tb, y: b.y1 + (b.y2 - b.y1) * tb },
  };
}

function closestPointOnRing(
  px: number, py: number, ring: ReadonlyArray<{ x: number; y: number }>,
): { x: number; y: number; dist: number } {
  let best = { x: px, y: py, dist: Infinity };
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j].x, ay = ring[j].y, bx = ring[i].x, by = ring[i].y;
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq <= 1e-18 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const qx = ax + dx * t, qy = ay + dy * t;
    const dist = Math.hypot(px - qx, py - qy);
    if (dist < best.dist) best = { x: qx, y: qy, dist };
  }
  return best;
}

function strictlyInsideRing(
  px: number, py: number, ring: ReadonlyArray<{ x: number; y: number }>,
): boolean {
  return pointInRing(px, py, ring) && distPointToRingBoundary(px, py, ring) > 1e-9;
}

/* ------------------------------------------------------------ graph build */

interface BridgeFeature {
  kind: 'pad' | 'hole';
  index: number;
  x: number;
  y: number;
  shape: PadContactShape;
  /** Attach layers; empty = isolated (unknown span / no layer). */
  layers: string[];
  span?: SpanResolutionResult;
  isViaPad: boolean;
  componentRef?: string;
  pin?: string;
  drillDiameterMm?: number;
  padDiameterMm?: number;
  /** Fragment non-leader: attaches through the leader feature only. */
  fragmentLeader?: BridgeFeature;
  nodeByLayer: Map<string, number>;
  primaryNode: number;
}

interface PendingLink {
  aSplit?: Split;
  bSplit?: Split;
  aFeature?: BridgeFeature;
  bFeature?: BridgeFeature;
  /** Layer the feature end must be reachable on (segment layer). */
  aFeatureLayer?: string;
  bFeatureLayer?: string;
  kind: CopperPathHopKind;
  layerName: string;
  lengthMm: number;
  widthMm: number;
  estimated?: boolean;
}

interface PourAttachment {
  pourIdx: number;
  x: number;
  y: number;
  /** Owner node, or split whose node owns this attachment point. */
  nodeId: number;
  split?: Split;
}

export function buildCopperPathGraph(
  geometry: IpcBoardGeometry,
  netName: string,
): CopperPathGraph {
  const diagnostics: string[] = [];
  const conductorLayers = geometry.conductorLayers ?? [];
  const layerSides = geometry.layerSides ?? {};

  // Resolve net spelling against geometry (exact preferred, else unique
  // case-insensitive), mirroring buildCopperIslandOverlay.
  const geometryNets = new Set<string>();
  for (const t of geometry.traces) if (t.net) geometryNets.add(t.net);
  for (const p of geometry.pads) if (p.net) geometryNets.add(p.net);
  for (const h of geometry.holes) if (h.net) geometryNets.add(h.net);
  for (const p of geometry.polygons ?? []) if (p.net && !p.isHole) geometryNets.add(p.net);
  const net = geometryNets.has(netName)
    ? netName
    : [...geometryNets].find((n) => n.toLowerCase() === netName.toLowerCase()) ?? netName;
  if (!geometryNets.has(net)) diagnostics.push(`net "${netName}" has no copper geometry`);

  const compatCache = new Map<string, boolean>();
  const compatible = (a: string, b: string): boolean => {
    const key = `${a}\u0000${b}`;
    let v = compatCache.get(key);
    if (v === undefined) {
      v = layersCompatible(a, b, layerSides, conductorLayers);
      compatCache.set(key, v);
    }
    return v;
  };
  const layerKeyOf = (layerName: string): string => {
    const idx = resolveLayerIndexForCompat(layerName, conductorLayers);
    return idx !== null && idx >= 0 ? `i${idx}` : `n:${layerName}`;
  };

  const nodes: CopperGraphNode[] = [];
  const edges: CopperGraphEdge[] = [];
  const addNode = (x: number, y: number, layerName: string): number => {
    const id = nodes.length;
    nodes.push({ id, x, y, layerName });
    return id;
  };
  const addEdge = (edge: CopperGraphEdge): void => {
    if (edge.a === edge.b) return;
    edges.push(edge);
  };

  /* Pours + cutouts (cutouts exclude copper across all nets). */
  const pours: PolyBox[] = [];
  const cutouts: PolyBox[] = [];
  (geometry.polygons ?? []).forEach((poly, i) => {
    if (poly.points.length < 3) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of poly.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    const box: PolyBox = {
      id: i, layerName: poly.layerName, net: poly.net ?? '', points: poly.points,
      minX, minY, maxX, maxY, anchorKey: `poly|${poly.layerName}|${i}`,
      ...(poly.stepInstance ? { stepInstance: poly.stepInstance } : {}),
    };
    if (poly.isHole) cutouts.push(box);
    else if (poly.net === net) pours.push(box);
  });
  const pourAreaMm2 = pours.map((pour) => {
    let shoelace = 0;
    const pts = pour.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      shoelace += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    }
    return Math.abs(shoelace) / 2;
  });
  // Cutouts excluding copper from this pour: layer-compatible, and on
  // panelized boards a cutout from a different StepRepeat instance
  // does not cut this instance's pour. Unlabelled cutouts and
  // foreign-net anti-pads always apply; an unlabelled pour keeps all.
  const cutoutsForLayer = (pour: PolyBox): PolyBox[] =>
    cutouts.filter((h) => compatible(pour.layerName, h.layerName)
      && (!pour.stepInstance || !h.stepInstance
        || h.stepInstance === pour.stepInstance));

  /* Trace sub-segments (arcs expanded exactly as DRC expands them). */
  const subSegs: SubSeg[] = [];
  let traceSegmentCount = 0;
  for (const trace of geometry.traces) {
    if (trace.net !== net) continue;
    traceSegmentCount += 1;
    for (const part of expandArcSegment(trace)) {
      const seg: SubSeg = {
        layerName: part.layerName,
        layerKey: layerKeyOf(part.layerName),
        x1: part.x1, y1: part.y1, x2: part.x2, y2: part.y2,
        widthMm: Math.max(0, part.widthMm ?? 0),
        halfW: Math.max(0, (part.widthMm ?? 0) / 2),
        len: Math.hypot(part.x2 - part.x1, part.y2 - part.y1),
        // Arc expansion emits straight chords; remember the provenance so
        // return-path sampling can flag chord sampling as estimated.
        isArc: trace.isArc,
        ...(trace.stepInstance ? { stepInstance: trace.stepInstance } : {}),
        splits: [],
      };
      addSplit(seg, 0);
      addSplit(seg, 1);
      subSegs.push(seg);
    }
  }

  /* Pad / hole bridge features, classified exactly as connectivity. */
  const features: BridgeFeature[] = [];
  let unknownSpanCount = 0;
  let assumedSpanCount = 0;
  const noteSpan = (span: SpanResolutionResult, x: number, y: number): void => {
    if (span.status === 'unknown') {
      unknownSpanCount += 1;
      if (unknownSpanCount <= 8) {
        diagnostics.push(
          `unknown-span via @ (${x.toFixed(2)}, ${y.toFixed(2)}): ${span.reason ?? 'unresolvable span'} — not bridged`,
        );
      }
    } else if (span.status === 'assumed-through') {
      assumedSpanCount += 1;
    }
  };

  // VIA fragment groups (exporter replicates one via as a pad per layer):
  // leader attaches once over the union of fragment layers.
  const shapeSig = (shape: PadContactShape): string => {
    const r = shape.rect;
    const rectSig = r
      ? `r${r.halfW.toFixed(4)},${r.halfH.toFixed(4)},${r.cos.toFixed(4)},${r.sin.toFixed(4)}`
      : 'round';
    return `${shape.contactRadiusMm.toFixed(4)}|${shape.searchRadiusMm.toFixed(4)}|${rectSig}`;
  };
  interface FragmentGroup { leaderPadIndex: number; layers: Set<string> }
  const fragmentGroupByPad = new Map<number, FragmentGroup>();
  {
    const groups = new Map<string, FragmentGroup>();
    geometry.pads.forEach((p, idx) => {
      if (p.net !== net || (p.padUsage ?? '').toUpperCase() !== 'VIA') return;
      const span = resolveSpanLayers(p.fromLayer, p.toLayer, conductorLayers, p.layerName);
      if (span.kind !== 'fragment' || !span.layers?.length) return;
      const key = `${p.x.toFixed(3)}|${p.y.toFixed(3)}|${shapeSig(padContactShape(p))}`;
      let group = groups.get(key);
      if (!group) {
        group = { leaderPadIndex: idx, layers: new Set() };
        groups.set(key, group);
      }
      for (const l of span.layers) group.layers.add(l);
      fragmentGroupByPad.set(idx, group);
    });
  }

  const featureByPadIndex = new Map<number, BridgeFeature>();
  geometry.pads.forEach((p, padIndex) => {
    if (p.net !== net) return;
    const shape = padContactShape(p);
    const isViaPad = (p.padUsage ?? '').toUpperCase() === 'VIA';
    const feature: BridgeFeature = {
      kind: 'pad', index: padIndex, x: p.x, y: p.y, shape,
      layers: [], isViaPad,
      componentRef: p.componentRef, pin: p.pin,
      padDiameterMm: Math.max(p.diameterMm ?? 0, p.widthMm ?? 0, p.heightMm ?? 0) || undefined,
      nodeByLayer: new Map(), primaryNode: -1,
    };
    const group = fragmentGroupByPad.get(padIndex);
    if (group && group.leaderPadIndex !== padIndex) {
      // Attached through the leader; resolved after all pads are read.
      feature.layers = [];
    } else if (p.layerName && !isViaPad) {
      feature.layers = [p.layerName];
    } else if (!isViaPad && !p.layerName && !p.fromLayer && !p.toLayer) {
      feature.layers = []; // no layer/span: isolated, never bridges
    } else if (group) {
      feature.span = {
        layers: conductorLayers.filter((l) => group.layers.has(l)),
        status: 'pad-layer', kind: 'fragment',
      };
      feature.layers = [...(feature.span.layers ?? [])];
    } else {
      feature.span = resolveSpanLayers(p.fromLayer, p.toLayer, conductorLayers, p.layerName);
      noteSpan(feature.span, p.x, p.y);
      feature.layers = feature.span.status === 'unknown' ? [] : [...(feature.span.layers ?? [])];
    }
    features.push(feature);
    featureByPadIndex.set(padIndex, feature);
  });
  // Link fragment non-leaders to their leader feature.
  for (const [padIndex, group] of fragmentGroupByPad) {
    if (group.leaderPadIndex === padIndex) continue;
    const feature = featureByPadIndex.get(padIndex);
    const leader = featureByPadIndex.get(group.leaderPadIndex);
    if (feature && leader) feature.fragmentLeader = leader;
  }

  let holeCount = 0;
  geometry.holes.forEach((h, holeIndex) => {
    if (h.net !== net) return;
    const plating = h.platingStatus.toUpperCase();
    const isVia = plating.includes('VIA');
    const isPlated = isVia || plating === 'PLATED';
    if (!isPlated) return; // non-plated holes carry no copper path
    holeCount += 1;
    const span = resolveSpanLayers(h.fromLayer, h.toLayer, conductorLayers);
    noteSpan(span, h.x, h.y);
    const viaRad = Math.max(h.padDiameterMm ?? 0, h.diameterMm ?? 0) / 2;
    features.push({
      kind: 'hole', index: holeIndex, x: h.x, y: h.y,
      shape: { contactRadiusMm: viaRad, searchRadiusMm: viaRad },
      layers: span.status === 'unknown' ? [] : [...(span.layers ?? [])],
      span, isViaPad: false,
      drillDiameterMm: h.diameterMm > 0 ? h.diameterMm : undefined,
      padDiameterMm: h.padDiameterMm ?? undefined,
      nodeByLayer: new Map(), primaryNode: -1,
    });
  });
  if (unknownSpanCount > 8) diagnostics.push(`…and ${unknownSpanCount - 8} more unknown-span vias (not bridged)`);
  if (assumedSpanCount > 0) {
    diagnostics.push(`${assumedSpanCount} via(s) with no declared span assumed through all conductor layers`);
  }

  const pendingLinks: PendingLink[] = [];
  const pourAttachments: PourAttachment[] = [];
  const waypointNodeIds = new Set<number>();

  /* Spatial grid over sub-segments (DDA walk, radius tiers). */
  const segGrid = new Map<string, number[]>();
  const oversizedSegs: number[] = [];
  const segTiersPresent = new Set<number>();
  subSegs.forEach((seg, idx) => {
    const tier = radiusTier(seg.halfW);
    segTiersPresent.add(tier);
    if (tier >= RADIUS_TIER_CAPS_MM.length) {
      oversizedSegs.push(idx);
      return;
    }
    walkSegmentGridCells(seg.x1, seg.y1, seg.x2, seg.y2, CELL_MM, (bx, by) => {
      const key = `${tier}|${bx}:${by}`;
      const list = segGrid.get(key) ?? [];
      list.push(idx);
      segGrid.set(key, list);
    });
  });
  const segCandidatesNearPoint = (x: number, y: number, searchRadiusMm: number): number[] => {
    const out: number[] = [];
    const seen = new Set<number>();
    const bx = Math.floor(x / CELL_MM);
    const by = Math.floor(y / CELL_MM);
    for (const tier of segTiersPresent) {
      if (tier >= RADIUS_TIER_CAPS_MM.length) {
        for (const idx of oversizedSegs) if (!seen.has(idx)) { seen.add(idx); out.push(idx); }
        continue;
      }
      const radius = Math.max(1, Math.ceil((searchRadiusMm + RADIUS_TIER_CAPS_MM[tier] + CONTACT_EPS_MM) / CELL_MM));
      if (radius > 32) {
        subSegs.forEach((seg, idx) => {
          if (radiusTier(seg.halfW) === tier && !seen.has(idx)) { seen.add(idx); out.push(idx); }
        });
        continue;
      }
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          for (const idx of segGrid.get(`${tier}|${bx + dx}:${by + dy}`) ?? []) {
            if (!seen.has(idx)) { seen.add(idx); out.push(idx); }
          }
        }
      }
    }
    return out;
  };

  /* Trace-vs-trace junctions: split both segments at the contact point(s)
   * (T, X, endpoint, collinear overlap) and link the split nodes. */
  {
    const seenStamp = new Int32Array(subSegs.length).fill(-1);
    subSegs.forEach((seg, i) => {
      const candidates = new Set<number>();
      for (const tier of segTiersPresent) {
        if (tier >= RADIUS_TIER_CAPS_MM.length) {
          for (const j of oversizedSegs) if (j > i) candidates.add(j);
          continue;
        }
        const padCells = Math.max(
          1, Math.ceil((seg.halfW + RADIUS_TIER_CAPS_MM[tier] + CONTACT_EPS_MM) / CELL_MM),
        );
        if (padCells > 32) {
          subSegs.forEach((other, j) => {
            if (j > i && radiusTier(other.halfW) === tier) candidates.add(j);
          });
          continue;
        }
        walkSegmentGridCells(seg.x1, seg.y1, seg.x2, seg.y2, CELL_MM, (bx, by) => {
          for (let dx = -padCells; dx <= padCells; dx++) {
            for (let dy = -padCells; dy <= padCells; dy++) {
              for (const j of segGrid.get(`${tier}|${bx + dx}:${by + dy}`) ?? []) {
                if (j > i && seenStamp[j] !== i) {
                  seenStamp[j] = i;
                  candidates.add(j);
                }
              }
            }
          }
        });
      }
      for (const j of candidates) {
        const other = subSegs[j];
        if (other.layerKey !== seg.layerKey) continue;
        const tol = seg.halfW + other.halfW + CONTACT_EPS_MM;
        const dist = segmentToSegmentDistance(seg, other);
        if (dist > tol) continue;
        const widthMm = Math.min(seg.widthMm, other.widthMm) || Math.max(seg.widthMm, other.widthMm);
        // Collinear overlap: split at both overlap ends so a path can
        // enter/leave the shared run at either end.
        const cross = (seg.x2 - seg.x1) * (other.y2 - other.y1)
          - (seg.y2 - seg.y1) * (other.x2 - other.x1);
        const parallel = seg.len > 1e-9 && other.len > 1e-9
          && Math.abs(cross) <= 1e-9 * seg.len * other.len;
        let linked = false;
        if (parallel) {
          const t0 = projectionT(other.x1, other.y1, seg);
          const t1 = projectionT(other.x2, other.y2, seg);
          const lo = Math.max(0, Math.min(t0, t1));
          const hi = Math.min(1, Math.max(t0, t1));
          if ((hi - lo) * seg.len > SPLIT_MERGE_MM) {
            for (const ta of [lo, hi]) {
              const px = seg.x1 + (seg.x2 - seg.x1) * ta;
              const py = seg.y1 + (seg.y2 - seg.y1) * ta;
              const tb = projectionT(px, py, other);
              pendingLinks.push({
                aSplit: addSplit(seg, ta), bSplit: addSplit(other, tb),
                kind: 'contact', layerName: seg.layerName,
                lengthMm: dist, widthMm,
              });
            }
            linked = true;
          }
        }
        if (!linked) {
          const closest = closestSegParams(seg, other);
          pendingLinks.push({
            aSplit: addSplit(seg, closest.ta), bSplit: addSplit(other, closest.tb),
            kind: 'contact', layerName: seg.layerName,
            lengthMm: closest.dist, widthMm,
          });
        }
      }
    });
  }

  /* Feature (pad/via/PTH) vs trace: split the trace at the projection /
   * closest point, link feature centre to that split node. */
  for (const feature of features) {
    if (feature.layers.length === 0 || feature.fragmentLeader) continue;
    const { shape } = feature;
    for (const idx of segCandidatesNearPoint(feature.x, feature.y, shape.searchRadiusMm)) {
      const seg = subSegs[idx];
      if (!feature.layers.some((l) => compatible(l, seg.layerName))) continue;
      let t: number;
      if (shape.rect) {
        if (segmentToOrientedRectDist(seg.x1, seg.y1, seg.x2, seg.y2, shape.rect) > seg.halfW + CONTACT_EPS_MM) continue;
        const centerT = projectionT(feature.x, feature.y, seg);
        const candidateTs = [0, 1, centerT];
        const corners = rectCorners(shape.rect);
        for (const corner of corners) candidateTs.push(projectionT(corner.x, corner.y, seg));
        for (let k = 0; k < 4; k++) {
          const a = corners[k];
          const b = corners[(k + 1) % 4];
          const hit = segmentIntersection(seg, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          if (hit) candidateTs.push(hit.t);
        }
        let bestT = centerT;
        let bestDist = Infinity;
        for (const ct of candidateTs) {
          const px = seg.x1 + (seg.x2 - seg.x1) * ct;
          const py = seg.y1 + (seg.y2 - seg.y1) * ct;
          const d = pointToOrientedRectDist(px, py, shape.rect);
          if (d < bestDist - 1e-12
            || (Math.abs(d - bestDist) <= 1e-12 && Math.abs(ct - centerT) < Math.abs(bestT - centerT))) {
            bestDist = d;
            bestT = ct;
          }
        }
        t = bestT;
      } else {
        const tol = shape.contactRadiusMm + seg.halfW + CONTACT_EPS_MM;
        if (pointToSegmentDistance(feature.x, feature.y, seg.x1, seg.y1, seg.x2, seg.y2) > tol) continue;
        t = projectionT(feature.x, feature.y, seg);
      }
      const split = addSplit(seg, t);
      pendingLinks.push({
        aFeature: feature, aFeatureLayer: seg.layerName, bSplit: split,
        kind: feature.kind === 'pad' ? 'pad' : 'contact',
        layerName: seg.layerName,
        lengthMm: Math.hypot(feature.x - split.x, feature.y - split.y),
        widthMm: seg.widthMm,
      });
    }
  }

  /* Trace vs pour: probe critical parameters (pour/cutout crossings)
   * exactly as connectivity's attachSegmentPolygons, attach at the
   * extreme qualifying probes outside cutouts. */
  pours.forEach((pour, pourIdx) => {
    const pourCutouts = cutoutsForLayer(pour);
    for (const seg of subSegs) {
      if (!compatible(seg.layerName, pour.layerName)) continue;
      const tol = seg.halfW + CONTACT_EPS_MM;
      if (Math.max(seg.x1, seg.x2) + tol < pour.minX || Math.min(seg.x1, seg.x2) - tol > pour.maxX
        || Math.max(seg.y1, seg.y2) + tol < pour.minY || Math.min(seg.y1, seg.y2) - tol > pour.maxY) continue;
      const rx = seg.x2 - seg.x1, ry = seg.y2 - seg.y1;
      const ts = [0, 1];
      const collect = (ring: ReadonlyArray<{ x: number; y: number }>) => {
        for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
          const t = segIntersectT(seg.x1, seg.y1, rx, ry, ring[l].x, ring[l].y, ring[k].x - ring[l].x, ring[k].y - ring[l].y);
          if (t !== null) ts.push(t);
        }
      };
      collect(pour.points);
      for (const h of pourCutouts) {
        if (Math.max(seg.x1, seg.x2) + tol < h.minX || Math.min(seg.x1, seg.x2) - tol > h.maxX
          || Math.max(seg.y1, seg.y2) + tol < h.minY || Math.min(seg.y1, seg.y2) - tol > h.maxY) continue;
        collect(h.points);
      }
      ts.sort((m, n) => m - n);
      const probes = [...ts];
      for (let k = 0; k + 1 < ts.length; k++) probes.push((ts[k] + ts[k + 1]) / 2);
      const qualifying = probes.filter((t) => pointInOrNearPolygon(
        seg.x1 + rx * t, seg.y1 + ry * t, pour, seg.halfW, pourCutouts, layerSides,
        undefined, seg.halfW, conductorLayers,
      ));
      if (qualifying.length === 0) continue;
      const outsideCutouts = qualifying.filter((t) => {
        const px = seg.x1 + rx * t, py = seg.y1 + ry * t;
        return !pourCutouts.some((h) => strictlyInsideRing(px, py, h.points));
      });
      const chosen = outsideCutouts.length > 0 ? outsideCutouts : qualifying;
      const extremes = [...new Set([Math.min(...chosen), Math.max(...chosen)])];
      for (const t of extremes) {
        const split = addSplit(seg, t);
        let ax = split.x, ay = split.y;
        if (outsideCutouts.length === 0) {
          // Capsule grazes solid copper from inside an anti-pad: witness
          // on the cutout boundary so pour hops start outside the cutout.
          for (const h of pourCutouts) {
            if (strictlyInsideRing(ax, ay, h.points)) {
              const nearest = closestPointOnRing(ax, ay, h.points);
              ax = nearest.x;
              ay = nearest.y;
            }
          }
        }
        pourAttachments.push({ pourIdx, x: ax, y: ay, nodeId: -1, split });
      }
    }
  });

  /* Finalize trace splits: sort, merge within 1e-3 mm, emit nodes/edges. */
  for (const seg of subSegs) {
    seg.splits.sort((a, b) => a.t - b.t);
    const kept: Split[] = [];
    for (const split of seg.splits) {
      const prev = kept[kept.length - 1];
      if (prev && (split.t - prev.t) * seg.len <= SPLIT_MERGE_MM) {
        split.nodeId = prev.nodeId;
        continue;
      }
      split.nodeId = addNode(split.x, split.y, seg.layerName);
      kept.push(split);
    }
    for (let k = 0; k + 1 < kept.length; k++) {
      const a = kept[k];
      const b = kept[k + 1];
      addEdge({
        a: a.nodeId, b: b.nodeId, kind: 'trace', layerName: seg.layerName,
        lengthMm: Math.hypot(b.x - a.x, b.y - a.y), widthMm: seg.widthMm,
        ...(seg.isArc ? { isArc: true } : {}),
        ...(seg.stepInstance ? { stepInstance: seg.stepInstance } : {}),
      });
    }
    if (kept.length === 1) {
      // Zero-length trace: its single node still carries contacts.
      seg.splits.forEach((s) => { s.nodeId = kept[0].nodeId; });
    }
  }

  /* Feature nodes: one per attach layer, barrel edges between
   * consecutive span layers (z derived at query time from stackup). */
  const featureNodeForLayer = (feature: BridgeFeature, layerName: string): number => {
    const exact = feature.nodeByLayer.get(layerName);
    if (exact !== undefined) return exact;
    for (const [layer, nodeId] of feature.nodeByLayer) {
      if (compatible(layer, layerName)) return nodeId;
    }
    return feature.primaryNode;
  };
  for (const feature of features) {
    const layers = feature.layers.length > 0 ? feature.layers : [''];
    // Dedupe layers resolving to the same conductor index (aliases),
    // preferring the conductor name itself; sort by stackup order.
    const byIdx = new Map<string, string>();
    for (const layer of layers) {
      const idx = resolveLayerIndexForCompat(layer, conductorLayers);
      const key = idx !== null && idx >= 0 ? `i${idx}` : `n:${layer}`;
      const existing = byIdx.get(key);
      if (!existing || (idx !== null && idx >= 0 && conductorLayers[idx] === layer)) {
        byIdx.set(key, layer);
      }
    }
    const orderedLayers = [...byIdx.values()].sort((a, b) => {
      const ia = resolveLayerIndexForCompat(a, conductorLayers);
      const ib = resolveLayerIndexForCompat(b, conductorLayers);
      return (ia !== null && ia >= 0 ? ia : Number.MAX_SAFE_INTEGER)
        - (ib !== null && ib >= 0 ? ib : Number.MAX_SAFE_INTEGER);
    });
    for (const layer of orderedLayers) {
      const nodeId = addNode(feature.x, feature.y, layer);
      feature.nodeByLayer.set(layer, nodeId);
      if (feature.primaryNode < 0) feature.primaryNode = nodeId;
    }
    const assumed = feature.span?.status === 'assumed-through';
    for (let k = 0; k + 1 < orderedLayers.length; k++) {
      const fromLayer = orderedLayers[k];
      const toLayer = orderedLayers[k + 1];
      addEdge({
        a: feature.nodeByLayer.get(fromLayer)!,
        b: feature.nodeByLayer.get(toLayer)!,
        kind: 'via', layerName: fromLayer, toLayerName: toLayer,
        lengthMm: 0,
        widthMm: feature.drillDiameterMm ?? feature.padDiameterMm ?? 0.3,
        viaFromLayerIdx: resolveLayerIndexForCompat(fromLayer, conductorLayers) ?? -1,
        viaToLayerIdx: resolveLayerIndexForCompat(toLayer, conductorLayers) ?? -1,
        drillDiameterMm: feature.drillDiameterMm,
        padDiameterMm: feature.padDiameterMm,
        estimated: assumed || feature.drillDiameterMm === undefined ? true : undefined,
      });
    }
  }
  // Fragment non-leaders join their leader with a zero contact.
  for (const feature of features) {
    if (!feature.fragmentLeader) continue;
    addEdge({
      a: feature.primaryNode, b: feature.fragmentLeader.primaryNode,
      kind: 'contact', layerName: feature.fragmentLeader.layers[0] ?? '',
      lengthMm: 0, widthMm: feature.padDiameterMm ?? 0.3,
    });
  }

  /* Resolve pending split/feature links into edges. */
  for (const link of pendingLinks) {
    const a = link.aSplit ? link.aSplit.nodeId
      : featureNodeForLayer(link.aFeature!, link.aFeatureLayer ?? link.layerName);
    const b = link.bSplit ? link.bSplit.nodeId
      : featureNodeForLayer(link.bFeature!, link.bFeatureLayer ?? link.layerName);
    if (a < 0 || b < 0) continue;
    addEdge({
      a, b, kind: link.kind, layerName: link.layerName,
      lengthMm: link.lengthMm, widthMm: link.widthMm, estimated: link.estimated,
    });
  }

  /* Feature-vs-feature contact (pad-pad, pad-hole, hole-hole) with
   * connectivity's endpointTouches semantics; plus same-XY via-pad
   * union when spans overlap or both are exporter fragments. */
  {
    const endpointTouches = (a: BridgeFeature, b: BridgeFeature): boolean => {
      const ra = a.shape.rect;
      const rb = b.shape.rect;
      if (ra && rb) return orientedRectDistance(ra, rb) <= CONTACT_EPS_MM;
      if (ra) return pointToOrientedRectDist(b.x, b.y, ra) <= b.shape.contactRadiusMm + CONTACT_EPS_MM;
      if (rb) return pointToOrientedRectDist(a.x, a.y, rb) <= a.shape.contactRadiusMm + CONTACT_EPS_MM;
      return Math.hypot(b.x - a.x, b.y - a.y)
        <= a.shape.contactRadiusMm + b.shape.contactRadiusMm + CONTACT_EPS_MM;
    };
    const spansOverlap = (a: BridgeFeature, b: BridgeFeature): boolean => {
      if (!a.span || !b.span) return false;
      if (a.span.kind === 'unknown' || b.span.kind === 'unknown') return false;
      if (a.span.kind === 'fragment' && b.span.kind === 'fragment') return true;
      return a.layers.some((l) => b.layers.some((m) => compatible(l, m)));
    };
    const attachable = features.filter((f) => f.layers.length > 0 && !f.fragmentLeader);
    const grid = new Map<string, BridgeFeature[]>();
    const oversized: BridgeFeature[] = [];
    const tiersPresent = new Set<number>();
    for (const f of attachable) {
      const tier = radiusTier(f.shape.searchRadiusMm);
      tiersPresent.add(tier);
      if (tier >= RADIUS_TIER_CAPS_MM.length) {
        oversized.push(f);
        continue;
      }
      const key = `${tier}|${Math.floor(f.x / CELL_MM)}:${Math.floor(f.y / CELL_MM)}`;
      const list = grid.get(key) ?? [];
      list.push(f);
      grid.set(key, list);
    }
    const seenPairs = new Set<string>();
    const featureId = new Map<BridgeFeature, number>(features.map((f, i) => [f, i]));
    for (const a of attachable) {
      const candidates = new Set<BridgeFeature>(oversized);
      const bx = Math.floor(a.x / CELL_MM);
      const by = Math.floor(a.y / CELL_MM);
      for (const tier of tiersPresent) {
        if (tier >= RADIUS_TIER_CAPS_MM.length) continue;
        const radius = Math.max(
          1, Math.ceil((a.shape.searchRadiusMm + RADIUS_TIER_CAPS_MM[tier] + CONTACT_EPS_MM) / CELL_MM),
        );
        if (radius > 32) {
          for (const f of attachable) if (radiusTier(f.shape.searchRadiusMm) === tier) candidates.add(f);
          continue;
        }
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dy = -radius; dy <= radius; dy++) {
            for (const f of grid.get(`${tier}|${bx + dx}:${by + dy}`) ?? []) candidates.add(f);
          }
        }
      }
      for (const b of candidates) {
        if (b === a) continue;
        const ia = featureId.get(a)!;
        const ib = featureId.get(b)!;
        const pairKey = ia < ib ? `${ia}:${ib}` : `${ib}:${ia}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const sameXyViaPads = a.isViaPad && b.isViaPad
          && a.x.toFixed(3) === b.x.toFixed(3) && a.y.toFixed(3) === b.y.toFixed(3)
          && spansOverlap(a, b);
        const commonLayer = a.layers.find((l) => b.layers.some((m) => compatible(l, m)));
        if (!sameXyViaPads && (!commonLayer || !endpointTouches(a, b))) continue;
        const layerName = commonLayer ?? a.layers[0] ?? '';
        addEdge({
          a: featureNodeForLayer(a, layerName),
          b: featureNodeForLayer(b, layerName),
          kind: 'contact', layerName,
          lengthMm: sameXyViaPads ? 0 : Math.hypot(b.x - a.x, b.y - a.y),
          widthMm: Math.min(
            2 * a.shape.contactRadiusMm || 0.3,
            2 * b.shape.contactRadiusMm || 0.3,
          ),
        });
      }
    }
  }

  /* Feature vs pour: pointInOrNearPolygon semantics (anti-pad pins stay
   * disconnected); witness point inside solid copper outside cutouts. */
  const featurePourWitness = (
    feature: BridgeFeature, pour: PolyBox, pourCutouts: readonly PolyBox[],
  ): { x: number; y: number } | null => {
    const { shape } = feature;
    if (!pointInOrNearPolygon(
      feature.x, feature.y, pour, shape.contactRadiusMm, pourCutouts, layerSides,
      shape.rect, shape.searchRadiusMm, conductorLayers,
    )) return null;
    const samples: Array<{ x: number; y: number }> = [{ x: feature.x, y: feature.y }];
    if (shape.rect) {
      const corners = rectCorners(shape.rect);
      samples.push(...corners);
      for (let i = 0; i < 4; i++) {
        const c = corners[i];
        const d = corners[(i + 1) % 4];
        samples.push({ x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 });
        samples.push({ x: feature.x + (c.x - feature.x) / 2, y: feature.y + (c.y - feature.y) / 2 });
      }
    } else if (shape.contactRadiusMm > 0) {
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        samples.push({
          x: feature.x + shape.contactRadiusMm * Math.cos(ang),
          y: feature.y + shape.contactRadiusMm * Math.sin(ang),
        });
        samples.push({
          x: feature.x + (shape.contactRadiusMm / 2) * Math.cos(ang),
          y: feature.y + (shape.contactRadiusMm / 2) * Math.sin(ang),
        });
      }
    }
    for (const s of samples) {
      if (pointInRing(s.x, s.y, pour.points)
        && !pourCutouts.some((h) => strictlyInsideRing(s.x, s.y, h.points))
        && !pointExcludedByHole(s.x, s.y, pour.layerName, 0, pourCutouts, layerSides, undefined, conductorLayers)) {
        return s;
      }
    }
    // Boundary-proximity attachment: witness on the nearest boundary
    // (pour edge from outside, cutout edge from inside an anti-pad).
    if (pointInRing(feature.x, feature.y, pour.points)) {
      for (const h of pourCutouts) {
        if (strictlyInsideRing(feature.x, feature.y, h.points)) {
          const nearest = closestPointOnRing(feature.x, feature.y, h.points);
          return { x: nearest.x, y: nearest.y };
        }
      }
      return { x: feature.x, y: feature.y };
    }
    const nearest = closestPointOnRing(feature.x, feature.y, pour.points);
    return { x: nearest.x, y: nearest.y };
  };

  pours.forEach((pour, pourIdx) => {
    const pourCutouts = cutoutsForLayer(pour);
    for (const feature of features) {
      if (feature.layers.length === 0 || feature.fragmentLeader) continue;
      if (!feature.layers.some((l) => compatible(l, pour.layerName))) continue;
      const tol = feature.shape.searchRadiusMm + CONTACT_EPS_MM;
      if (feature.x + tol < pour.minX || feature.x - tol > pour.maxX
        || feature.y + tol < pour.minY || feature.y - tol > pour.maxY) continue;
      const witness = featurePourWitness(feature, pour, pourCutouts);
      if (!witness) continue;
      const ownerNode = featureNodeForLayer(feature, pour.layerName);
      let nodeId = ownerNode;
      if (Math.hypot(witness.x - feature.x, witness.y - feature.y) > 1e-9) {
        nodeId = addNode(witness.x, witness.y, pour.layerName);
        addEdge({
          a: ownerNode, b: nodeId,
          kind: feature.kind === 'pad' ? 'pad' : 'contact',
          layerName: pour.layerName,
          lengthMm: Math.hypot(witness.x - feature.x, witness.y - feature.y),
          widthMm: Math.max(0.05, 2 * feature.shape.contactRadiusMm),
        });
      }
      pourAttachments.push({ pourIdx, x: witness.x, y: witness.y, nodeId });
    }
  });

  /* Pour vs pour overlap outside cutouts: shared witness point. */
  const pourOverlapWitness = (a: PolyBox, b: PolyBox): { x: number; y: number } | null => {
    const aCutouts = cutoutsForLayer(a);
    const bCutouts = cutoutsForLayer(b);
    const overlapCutouts = [...new Map(
      [...aCutouts, ...bCutouts].map((h) => [h.id, h]),
    ).values()];
    const inBoth = (x: number, y: number): boolean =>
      pointInOrNearPolygon(x, y, a, 0, aCutouts, layerSides, undefined, 0, conductorLayers)
      && pointInOrNearPolygon(x, y, b, 0, bCutouts, layerSides, undefined, 0, conductorLayers)
      && !aCutouts.some((h) => strictlyInsideRing(x, y, h.points))
      && !bCutouts.some((h) => strictlyInsideRing(x, y, h.points));
    for (const pt of a.points) if (inBoth(pt.x, pt.y)) return { x: pt.x, y: pt.y };
    for (const pt of b.points) if (inBoth(pt.x, pt.y)) return { x: pt.x, y: pt.y };
    const edgeWitness = (poly: PolyBox, other: PolyBox): { x: number; y: number } | null => {
      const pts = poly.points;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const p = pts[j], q = pts[i];
        const rx = q.x - p.x, ry = q.y - p.y;
        const ts = [0, 1];
        const collect = (ring: ReadonlyArray<{ x: number; y: number }>) => {
          for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
            const t = segIntersectT(p.x, p.y, rx, ry, ring[l].x, ring[l].y, ring[k].x - ring[l].x, ring[k].y - ring[l].y);
            if (t !== null) ts.push(t);
          }
        };
        collect(other.points);
        for (const h of overlapCutouts) collect(h.points);
        ts.sort((m, n) => m - n);
        for (let k = 0; k + 1 < ts.length; k++) {
          const tm = (ts[k] + ts[k + 1]) / 2;
          const x = p.x + rx * tm, y = p.y + ry * tm;
          if (inBoth(x, y)) return { x, y };
        }
        for (const t of ts) {
          const x = p.x + rx * t, y = p.y + ry * t;
          if (inBoth(x, y)) return { x, y };
        }
      }
      return null;
    };
    return edgeWitness(a, b) ?? edgeWitness(b, a);
  };
  for (let i = 0; i < pours.length; i++) {
    for (let j = i + 1; j < pours.length; j++) {
      const a = pours[i];
      const b = pours[j];
      if (!compatible(a.layerName, b.layerName)) continue;
      if (a.maxX + CONTACT_EPS_MM < b.minX || b.maxX + CONTACT_EPS_MM < a.minX
        || a.maxY + CONTACT_EPS_MM < b.minY || b.maxY + CONTACT_EPS_MM < a.minY) continue;
      const pairCutouts = [...new Map(
        [...cutoutsForLayer(a), ...cutoutsForLayer(b)].map((h) => [h.id, h]),
      ).values()];
      if (!polygonsOverlapOutsideCutouts(a, b, pairCutouts, layerSides, conductorLayers)) continue;
      const witness = pourOverlapWitness(a, b)
        ?? { x: (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) / 2,
             y: (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2 };
      const nodeA = addNode(witness.x, witness.y, a.layerName);
      const nodeB = addNode(witness.x, witness.y, b.layerName);
      addEdge({
        a: nodeA, b: nodeB, kind: 'contact', layerName: a.layerName,
        lengthMm: 0, widthMm: 0.5,
      });
      pourAttachments.push({ pourIdx: i, x: witness.x, y: witness.y, nodeId: nodeA });
      pourAttachments.push({ pourIdx: j, x: witness.x, y: witness.y, nodeId: nodeB });
    }
  }

  /* Resolve trace-split pour attachments to nodes. */
  for (const attachment of pourAttachments) {
    if (attachment.split) {
      const splitNode = attachment.split.nodeId;
      if (Math.hypot(attachment.x - attachment.split.x, attachment.y - attachment.split.y) <= 1e-9) {
        attachment.nodeId = splitNode;
      } else {
        attachment.nodeId = addNode(attachment.x, attachment.y, pours[attachment.pourIdx].layerName);
        addEdge({
          a: splitNode, b: attachment.nodeId, kind: 'contact',
          layerName: pours[attachment.pourIdx].layerName,
          lengthMm: Math.hypot(attachment.x - attachment.split.x, attachment.y - attachment.split.y),
          widthMm: 0.2,
        });
      }
      attachment.split = undefined;
    }
  }

  /* Pour hops: straight-line edges between attachment points (plus
   * cutout-vertex waypoints) in the same pour, never crossing a cutout.
   * Small sets are fully pairwise; large sets use nearest neighbours
   * plus closest-valid-pair component merging so island parity holds. */
  pours.forEach((pour, pourIdx) => {
    const attachments = pourAttachments.filter((a) => a.pourIdx === pourIdx && a.nodeId >= 0);
    if (attachments.length < 2) return;
    const pourCutouts = cutoutsForLayer(pour);
    interface PourPoint { x: number; y: number; nodeId: number }
    const points: PourPoint[] = attachments.map((a) => ({ x: a.x, y: a.y, nodeId: a.nodeId }));
    // Waypoints around cutouts that could block a straight hop.
    const attMinX = Math.min(...attachments.map((a) => a.x));
    const attMaxX = Math.max(...attachments.map((a) => a.x));
    const attMinY = Math.min(...attachments.map((a) => a.y));
    const attMaxY = Math.max(...attachments.map((a) => a.y));
    const relevantCutouts = pourCutouts.filter((h) =>
      h.maxX >= attMinX && h.minX <= attMaxX && h.maxY >= attMinY && h.minY <= attMaxY);
    if (relevantCutouts.length > 0) {
      const centroidX = (attMinX + attMaxX) / 2;
      const centroidY = (attMinY + attMaxY) / 2;
      const sortedCutouts = [...relevantCutouts].sort((a, b) => {
        const da = Math.hypot((a.minX + a.maxX) / 2 - centroidX, (a.minY + a.maxY) / 2 - centroidY);
        const db = Math.hypot((b.minX + b.maxX) / 2 - centroidX, (b.minY + b.maxY) / 2 - centroidY);
        return da - db;
      });
      let waypointCount = 0;
      let capped = false;
      for (const h of sortedCutouts) {
        for (const pt of h.points) {
          if (waypointCount >= POUR_WAYPOINT_CAP) { capped = true; break; }
          if (!pointInRing(pt.x, pt.y, pour.points)
            && distPointToRingBoundary(pt.x, pt.y, pour.points) > 1e-9) continue;
          if (relevantCutouts.some((o) => o !== h && strictlyInsideRing(pt.x, pt.y, o.points))) continue;
          const waypointNodeId = addNode(pt.x, pt.y, pour.layerName);
          waypointNodeIds.add(waypointNodeId);
          points.push({ x: pt.x, y: pt.y, nodeId: waypointNodeId });
          waypointCount += 1;
        }
        if (capped) break;
      }
      if (capped) {
        diagnostics.push(
          `pour on ${pour.layerName}: cutout waypoints capped at ${POUR_WAYPOINT_CAP}; pour hops remain estimated`,
        );
      }
    }
    const widthMm = Math.min(20, Math.max(0.2, Math.sqrt(Math.max(pourAreaMm2[pourIdx], 0.04)) / 2));
    // Edges created for this pour, for plane-fill payload assignment.
    const pourEdgeIndices: number[] = [];
    const addPourEdge = (edge: CopperGraphEdge): void => {
      const before = edges.length;
      addEdge(edge);
      if (edges.length > before) pourEdgeIndices.push(edges.length - 1);
    };
    const addedPairs = new Set<string>();
    const parent = points.map((_, i) => i);
    const find = (i: number): number => {
      let root = i;
      while (parent[root] !== root) root = parent[root];
      while (parent[i] !== root) { const next = parent[i]; parent[i] = root; i = next; }
      return root;
    };
    const tryAddPourEdge = (i: number, j: number): boolean => {
      if (i === j) return false;
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (addedPairs.has(key)) return true;
      const a = points[i];
      const b = points[j];
      if (segmentCrossesCutout(a.x, a.y, b.x, b.y, pourCutouts)) return false;
      addedPairs.add(key);
      addPourEdge({
        a: a.nodeId, b: b.nodeId, kind: 'pour', layerName: pour.layerName,
        lengthMm: Math.hypot(b.x - a.x, b.y - a.y), widthMm, estimated: true,
        ...(pour.stepInstance ? { stepInstance: pour.stepInstance } : {}),
      });
      const ra = find(i);
      const rb = find(j);
      if (ra !== rb) parent[ra] = rb;
      return true;
    };
    if (points.length <= POUR_PAIRWISE_MAX) {
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) tryAddPourEdge(i, j);
      }
    } else {
      // Nearest neighbours within an x-sorted sliding window.
      const order = points.map((_, i) => i).sort((a, b) => points[a].x - points[b].x);
      const position = new Map(order.map((idx, pos) => [idx, pos]));
      const WINDOW = 64;
      const NEIGHBOURS = 12;
      for (let i = 0; i < points.length; i++) {
        const pos = position.get(i)!;
        const candidates: Array<{ j: number; dist: number }> = [];
        for (let p = Math.max(0, pos - WINDOW); p <= Math.min(order.length - 1, pos + WINDOW); p++) {
          const j = order[p];
          if (j === i) continue;
          candidates.push({ j, dist: Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) });
        }
        candidates.sort((a, b) => a.dist - b.dist);
        let added = 0;
        for (const c of candidates) {
          if (added >= NEIGHBOURS) break;
          if (tryAddPourEdge(i, c.j)) added += 1;
        }
      }
      // Merge remaining components via closest valid cross-component pair.
      for (let round = 0; round < points.length; round++) {
        const roots = new Set(points.map((_, i) => find(i)));
        if (roots.size <= 1) break;
        const crossPairs: Array<{ i: number; j: number; dist: number }> = [];
        for (let pos = 0; pos < order.length; pos++) {
          const i = order[pos];
          for (let p = pos + 1; p <= Math.min(order.length - 1, pos + WINDOW * 2); p++) {
            const j = order[p];
            if (find(i) === find(j)) continue;
            crossPairs.push({
              i, j, dist: Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y),
            });
          }
        }
        crossPairs.sort((a, b) => a.dist - b.dist);
        let merged = false;
        for (const pair of crossPairs) {
          if (tryAddPourEdge(pair.i, pair.j)) { merged = true; break; }
        }
        if (!merged) break; // grid fallback below gets the last word
      }
    }

    /* Dense-pour grid fallback: only when straight hops left
     * attachment groups unjoined (small-set pairwise included).
     * The router repeats coarse-to-fine BFS passes internally until
     * one group remains or no pass makes progress; each emitted
     * polyline becomes pour edges through intermediate nodes and
     * unions its endpoint attachment groups here. */
    const attachmentRoots = () => new Set(
      attachments.map((_, i) => find(i)),
    );
    if (attachmentRoots().size > 1) {
      const grid = routePourGrid(pour, pourCutouts, attachments.map((a, i) => ({
        x: a.x, y: a.y, group: find(i),
      })));
      for (const path of grid.paths) {
        let prevNode = attachments[path.fromIndex].nodeId;
        let prevPoint = path.points[0];
        for (let k = 1; k < path.points.length; k++) {
          const pt = path.points[k];
          const nodeId = k === path.points.length - 1
            ? attachments[path.toIndex].nodeId
            : addNode(pt.x, pt.y, pour.layerName);
          addPourEdge({
            a: prevNode, b: nodeId, kind: 'pour', layerName: pour.layerName,
            lengthMm: Math.hypot(pt.x - prevPoint.x, pt.y - prevPoint.y),
            widthMm, estimated: true,
            ...(pour.stepInstance ? { stepInstance: pour.stepInstance } : {}),
          });
          prevNode = nodeId;
          prevPoint = pt;
        }
        const ra = find(path.fromIndex);
        const rb = find(path.toIndex);
        if (ra !== rb) parent[ra] = rb;
      }
      for (const d of grid.diagnostics) {
        diagnostics.push(`pour on ${pour.layerName}: ${d}`);
      }
      const remaining = attachmentRoots().size;
      if (remaining > 1) {
        diagnostics.push(
          `pour on ${pour.layerName}: ${remaining} attachment groups could not be joined without crossing a cutout`,
        );
      }
    }

    /* Plane-hop fill payload: plane-sized pours only (narrow pours
     * keep the dashed ribbon and carry no polygon). The payload is
     * this pour's connected copper only — never every pour of the
     * net/layer. Interior cutouts ride along as holes; when a
     * boundary-crossing cutout can split the ring, each pour-edge
     * component gets its own raster-extracted connected component
     * seeded at an edge endpoint, so a disconnected island of the
     * same ring is never filled. One shared object per component. */
    if (pourEdgeIndices.length > 0
      && isPlaneSizedPour(pourAreaMm2[pourIdx], ringBbox(pour.points))) {
      const { interior, boundaryCrossing } = classifyPourCutouts(
        pour.points, pourCutouts,
      );
      const netArea = Math.max(
        0,
        pourAreaMm2[pourIdx]
          - interior.reduce((sum, ring) => sum + ringAreaMm2(ring), 0),
      );
      if (boundaryCrossing.length === 0) {
        if (isPlaneSizedPour(netArea, ringBbox(pour.points))) {
          const built = buildPlaneFillPolygon({
            outer: pour.points,
            interiorCutouts: interior,
            layerName: pour.layerName,
            netName: net,
            stepInstance: pour.stepInstance,
            areaMm2: netArea,
          });
          for (const idx of pourEdgeIndices) {
            edges[idx].pourPolygon = built.polygon;
          }
          diagnostics.push(...built.diagnostics);
        }
      } else {
        // Group this pour's edges by endpoint connectivity; extract
        // one component per group (seeded inside that group).
        const groupParent = new Map<number, number>();
        const gFind = (n: number): number => {
          let root = n;
          while ((groupParent.get(root) ?? root) !== root) {
            root = groupParent.get(root)!;
          }
          return root;
        };
        for (const idx of pourEdgeIndices) {
          const e = edges[idx];
          if (!groupParent.has(e.a)) groupParent.set(e.a, e.a);
          if (!groupParent.has(e.b)) groupParent.set(e.b, e.b);
          const ra = gFind(e.a);
          const rb = gFind(e.b);
          if (ra !== rb) groupParent.set(ra, rb);
        }
        const byGroup = new Map<number, number[]>();
        for (const idx of pourEdgeIndices) {
          const root = gFind(edges[idx].a);
          const arr = byGroup.get(root) ?? [];
          arr.push(idx);
          byGroup.set(root, arr);
        }
        const allCutouts = [...interior, ...boundaryCrossing];
        let extracted = 0;
        for (const groupEdges of byGroup.values()) {
          if (extracted >= PLANE_FILL_MAX_COMPONENTS_PER_POUR) {
            diagnostics.push(
              `pour on ${pour.layerName}: plane fill component cap `
              + `(${PLANE_FILL_MAX_COMPONENTS_PER_POUR}) reached; `
              + 'remaining pour hops keep dashed ribbon',
            );
            break;
          }
          extracted++;
          const seedNode = nodes[edges[groupEdges[0]].a];
          const built = extractConnectedPourComponent({
            outer: pour.points,
            cutouts: allCutouts,
            seed: { x: seedNode.x, y: seedNode.y },
            layerName: pour.layerName,
            netName: net,
            stepInstance: pour.stepInstance,
          });
          if (!built) {
            diagnostics.push(
              `pour on ${pour.layerName}: plane fill component could not `
              + 'be extracted; pour hop keeps dashed ribbon',
            );
            continue;
          }
          if (!isPlaneSizedPour(built.polygon.areaMm2, built.polygon.bboxMm)) {
            continue; // component itself is ribbon-sized
          }
          for (const idx of groupEdges) {
            edges[idx].pourPolygon = built.polygon;
          }
          diagnostics.push(...built.diagnostics);
        }
      }
    }
  });

  /* Prune pour waypoints that earned no hop (all segments blocked), so
   * node/component counts stay physical. */
  if (waypointNodeIds.size > 0) {
    const degree = new Int32Array(nodes.length);
    for (const edge of edges) {
      degree[edge.a] += 1;
      degree[edge.b] += 1;
    }
    const removable = new Set([...waypointNodeIds].filter((id) => degree[id] === 0));
    if (removable.size > 0) {
      const remap = new Int32Array(nodes.length).fill(-1);
      const keptNodes: CopperGraphNode[] = [];
      nodes.forEach((node, oldId) => {
        if (removable.has(oldId)) return;
        remap[oldId] = keptNodes.length;
        keptNodes.push({ ...node, id: keptNodes.length });
      });
      nodes.length = 0;
      nodes.push(...keptNodes);
      for (const edge of edges) {
        edge.a = remap[edge.a];
        edge.b = remap[edge.b];
      }
      for (const feature of features) {
        feature.primaryNode = remap[feature.primaryNode];
        for (const [layer, nodeId] of feature.nodeByLayer) {
          feature.nodeByLayer.set(layer, remap[nodeId]);
        }
      }
      for (const attachment of pourAttachments) {
        if (attachment.nodeId >= 0) attachment.nodeId = remap[attachment.nodeId];
      }
    }
  }

  /* Pin terminals: exact componentRef+pin pads, all their layer nodes. */
  const pinTerminals = new Map<string, number[]>();
  for (const feature of features) {
    if (feature.kind !== 'pad' || !feature.componentRef || !feature.pin) continue;
    const key = `${feature.componentRef}.${feature.pin}`;
    const list = pinTerminals.get(key) ?? [];
    for (const nodeId of feature.nodeByLayer.values()) {
      if (!list.includes(nodeId)) list.push(nodeId);
    }
    pinTerminals.set(key, list);
  }

  const adjacency: CopperPathGraph['adjacency'] = nodes.map(() => []);
  edges.forEach((edge, edgeIdx) => {
    adjacency[edge.a].push({ edge: edgeIdx, other: edge.b });
    adjacency[edge.b].push({ edge: edgeIdx, other: edge.a });
  });

  return {
    netName: net,
    conductorLayers: [...conductorLayers],
    layerSides: { ...layerSides },
    nodes, edges, adjacency, pinTerminals, diagnostics,
    stats: {
      traceSegments: traceSegmentCount,
      subSegments: subSegs.length,
      pads: features.filter((f) => f.kind === 'pad').length,
      holes: holeCount,
      pours: pours.length,
      nodes: nodes.length,
      edges: edges.length,
    },
  };
}

/* ----------------------------------------------------------------- query */

interface ConductorZ {
  zByIdx: Map<number, number>;
  totalMm: number;
  estimated: boolean;
}

/**
 * Conductor-layer centre z from stackup thicknesses. Falls back to
 * proportional spacing over the board thickness (overall stackup
 * thickness, else 1.6 mm) flagged estimated — never invents a span,
 * only the barrel length inside an already-resolved span.
 */
function conductorZ(graph: CopperPathGraph, stackup: IpcStackupData | null): ConductorZ {
  const n = graph.conductorLayers.length;
  const fallback = (): ConductorZ => {
    const totalMm = stackup?.overallThicknessMm && stackup.overallThicknessMm > 0
      ? stackup.overallThicknessMm : 1.6;
    const zByIdx = new Map<number, number>();
    for (let i = 0; i < n; i++) zByIdx.set(i, n > 1 ? (totalMm * i) / (n - 1) : 0);
    return { zByIdx, totalMm, estimated: true };
  };
  if (!stackup?.orderedLayers.length || n === 0) return fallback();
  const ordered = [...stackup.orderedLayers].sort(
    (a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER),
  );
  const zByName = new Map<string, number>();
  let z = 0;
  for (const layer of ordered) {
    if (layer.thicknessMm === null || !(layer.thicknessMm >= 0)) return fallback();
    zByName.set(layer.layerName, z + layer.thicknessMm / 2);
    z += layer.thicknessMm;
  }
  const zByIdx = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const layerZ = zByName.get(graph.conductorLayers[i]);
    if (layerZ === undefined) return fallback();
    zByIdx.set(i, layerZ);
  }
  return { zByIdx, totalMm: z, estimated: false };
}

interface EdgeWeight {
  lengthMm: number;
  delayPs: number;
  resistanceOhm: number;
  widthMm: number;
  copperOz: number;
  er: number;
  isInternal: boolean;
  estimated: boolean;
}

export function queryPinToPin(
  graph: CopperPathGraph,
  fromRef: CopperPinRef | string,
  toRef: CopperPinRef | string,
  options: CopperPathQueryOptions = {},
): PinToPinMetrics {
  const from = normalizePinRef(fromRef);
  const to = normalizePinRef(toRef);
  const metric = options.metric ?? 'length';
  const stackup = options.stackup ?? null;
  const temperatureC = options.temperatureC ?? 25;
  const defaultCopperOz = options.defaultCopperOz ?? 1;
  const defaultEr = options.defaultEr ?? 4.2;
  const diagnostics = [...graph.diagnostics];
  const disconnected = (extra?: string): PinToPinMetrics => ({
    found: false, netName: graph.netName, from, to, metric,
    lengthMm: 0, delayPs: 0, resistanceOhm: 0, hops: [],
    confidence: 'disconnected', estimated: false,
    diagnostics: extra ? [...diagnostics, extra] : diagnostics,
  });

  const sources = graph.pinTerminals.get(pinKey(from));
  const targets = graph.pinTerminals.get(pinKey(to));
  if (!sources?.length) return disconnected(`pin ${pinKey(from)} has no pad on net ${graph.netName}`);
  if (!targets?.length) return disconnected(`pin ${pinKey(to)} has no pad on net ${graph.netName}`);
  if (pinKey(from) === pinKey(to)) {
    return {
      found: true, netName: graph.netName, from, to, metric,
      lengthMm: 0, delayPs: 0, resistanceOhm: 0, hops: [],
      confidence: 'exact', estimated: false, diagnostics,
    };
  }

  const zInfo = conductorZ(graph, stackup);
  const nConductors = graph.conductorLayers.length;
  const layerInternal = (layerName: string): boolean => {
    const idx = resolveLayerIndexForCompat(layerName, graph.conductorLayers);
    if (idx !== null && idx >= 0 && nConductors >= 2) return idx > 0 && idx < nConductors - 1;
    return isInternalLayer(layerName, { layerSides: graph.layerSides });
  };

  const weightCache = new Map<number, EdgeWeight>();
  const weightOf = (edgeIdx: number): EdgeWeight => {
    const cached = weightCache.get(edgeIdx);
    if (cached) return cached;
    const edge = graph.edges[edgeIdx];
    const electrical = resolveLayerElectrical(edge.layerName, stackup, defaultCopperOz, defaultEr);
    const copperOz = options.copperOzOverride ?? electrical.copperOz;
    const er = options.erOverride ?? electrical.er;
    const internal = layerInternal(edge.layerName);
    let estimated = Boolean(edge.estimated)
      || (options.copperOzOverride === undefined && !electrical.copperOzFromStackup)
      || (options.erOverride === undefined && !electrical.erFromStackup);
    let lengthMm = edge.lengthMm;
    let resistanceOhm: number;
    let delayPs: number;
    let hopCopperOz = copperOz;
    if (edge.kind === 'via') {
      const fromIdx = edge.viaFromLayerIdx ?? -1;
      const toIdx = edge.viaToLayerIdx ?? -1;
      if (fromIdx >= 0 && toIdx >= 0 && zInfo.zByIdx.has(fromIdx) && zInfo.zByIdx.has(toIdx)) {
        lengthMm = Math.abs(zInfo.zByIdx.get(toIdx)! - zInfo.zByIdx.get(fromIdx)!);
        if (zInfo.estimated) estimated = true;
      } else {
        lengthMm = zInfo.totalMm / Math.max(1, nConductors - 1);
        estimated = true;
      }
      const drillMm = edge.drillDiameterMm ?? Math.max(0.1, edge.widthMm / 2);
      const rho = RHO_CU_20C * (1 + ALPHA_CU * (temperatureC - 20));
      const barrelAreaM2 = Math.PI * (drillMm * 1e-3) * (VIA_PLATING_MM * 1e-3);
      resistanceOhm = lengthMm > 0 ? (rho * (lengthMm * 1e-3)) / barrelAreaM2 : 0;
      delayPs = propagationDelayPs(lengthMm, er, true);
      hopCopperOz = VIA_PLATING_MM / 0.034798;
    } else {
      resistanceOhm = copperResistanceOhm(lengthMm, Math.max(edge.widthMm, 0.025), copperOz, temperatureC);
      delayPs = propagationDelayPs(lengthMm, er, internal);
    }
    if (edge.kind === 'pour') estimated = true;
    const weight: EdgeWeight = {
      lengthMm, delayPs, resistanceOhm,
      widthMm: edge.widthMm, copperOz: hopCopperOz, er,
      isInternal: internal, estimated,
    };
    weightCache.set(edgeIdx, weight);
    return weight;
  };
  const metricWeight = (w: EdgeWeight): number =>
    metric === 'length' ? w.lengthMm : metric === 'delay' ? w.delayPs : w.resistanceOhm;

  // Dijkstra (binary heap), multi-source / multi-target.
  const dist = new Float64Array(graph.nodes.length).fill(Infinity);
  const prevNode = new Int32Array(graph.nodes.length).fill(-1);
  const prevEdge = new Int32Array(graph.nodes.length).fill(-1);
  const targetSet = new Set(targets);
  const heap: Array<{ node: number; d: number }> = [];
  const heapPush = (node: number, d: number): void => {
    heap.push({ node, d });
    let i = heap.length - 1;
    while (i > 0) {
      const parentIdx = (i - 1) >> 1;
      if (heap[parentIdx].d <= heap[i].d) break;
      [heap[parentIdx], heap[i]] = [heap[i], heap[parentIdx]];
      i = parentIdx;
    }
  };
  const heapPop = (): { node: number; d: number } | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (last && heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left].d < heap[smallest].d) smallest = left;
        if (right < heap.length && heap[right].d < heap[smallest].d) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  for (const source of sources) {
    if (dist[source] > 0) {
      dist[source] = 0;
      heapPush(source, 0);
    }
  }
  let reached = -1;
  while (heap.length > 0) {
    const { node, d } = heapPop()!;
    if (d > dist[node]) continue;
    if (targetSet.has(node)) {
      reached = node;
      break;
    }
    for (const { edge: edgeIdx, other } of graph.adjacency[node]) {
      const nd = d + metricWeight(weightOf(edgeIdx));
      if (nd < dist[other] - 1e-15) {
        dist[other] = nd;
        prevNode[other] = node;
        prevEdge[other] = edgeIdx;
        heapPush(other, nd);
      }
    }
  }
  if (reached < 0) {
    return disconnected(
      `pins ${pinKey(from)} and ${pinKey(to)} are on disconnected copper islands of net ${graph.netName}`,
    );
  }

  const pathEdges: Array<{ edgeIdx: number; fromNode: number; toNode: number }> = [];
  for (let node = reached; prevEdge[node] >= 0; node = prevNode[node]) {
    pathEdges.push({ edgeIdx: prevEdge[node], fromNode: prevNode[node], toNode: node });
  }
  pathEdges.reverse();

  const hops: CopperPathHop[] = [];
  for (const { edgeIdx, fromNode, toNode } of pathEdges) {
    const edge = graph.edges[edgeIdx];
    const w = weightOf(edgeIdx);
    // Compact zero hops (coincident contacts) out of the report; their
    // length/delay/resistance are zero so the sum invariant is preserved.
    if (w.lengthMm <= 1e-12 && w.delayPs <= 1e-12 && w.resistanceOhm <= 1e-15) continue;
    const a = graph.nodes[fromNode];
    const b = graph.nodes[toNode];
    const forward = edge.a === fromNode;
    hops.push({
      kind: edge.kind,
      layerName: forward ? edge.layerName : (edge.toLayerName ?? edge.layerName),
      ...(edge.kind === 'via'
        ? { toLayerName: forward ? edge.toLayerName : edge.layerName }
        : {}),
      from: { x: a.x, y: a.y },
      to: { x: b.x, y: b.y },
      lengthMm: w.lengthMm,
      widthMm: w.widthMm,
      copperOz: w.copperOz,
      er: w.er,
      isInternal: w.isInternal,
      resistanceOhm: w.resistanceOhm,
      delayPs: w.delayPs,
      viaPour: edge.kind === 'pour',
      estimated: w.estimated,
      ...(edge.isArc ? { isArc: true } : {}),
      ...(edge.stepInstance ? { stepInstance: edge.stepInstance } : {}),
      ...(edge.pourPolygon ? { pourPolygon: edge.pourPolygon } : {}),
      ...(edge.kind === 'via' && edge.padDiameterMm
        ? { viaPadDiameterMm: edge.padDiameterMm } : {}),
      ...(edge.kind === 'via' && edge.drillDiameterMm
        ? { viaDrillDiameterMm: edge.drillDiameterMm } : {}),
    });
  }

  // Worker postMessage payload guardrail (design note): pourPolygon
  // is shared per connected component and vertex-capped, but a query
  // spanning many distinct planes can still grow the message. Surface
  // it as a diagnostic past a named total instead of silently bloating.
  {
    const distinct = new Set<CopperPourPolygon>();
    let vertices = 0;
    for (const h of hops) {
      if (h.pourPolygon && !distinct.has(h.pourPolygon)) {
        distinct.add(h.pourPolygon);
        vertices += pourPolygonVertexCount(h.pourPolygon);
      }
    }
    if (vertices > POUR_POLYGON_MESSAGE_VERTEX_WARN) {
      diagnostics.push(
        `pour polygons: ${distinct.size} distinct plane(s), ${vertices} `
        + 'vertices in worker message (vertex-capped per polygon)',
      );
    }
  }

  return {
    found: true,
    netName: graph.netName,
    from, to, metric,
    lengthMm: hops.reduce((s, h) => s + h.lengthMm, 0),
    delayPs: hops.reduce((s, h) => s + h.delayPs, 0),
    resistanceOhm: hops.reduce((s, h) => s + h.resistanceOhm, 0),
    hops,
    confidence: hops.some((h) => h.viaPour) ? 'pour' : 'exact',
    estimated: hops.some((h) => h.estimated),
    diagnostics,
  };
}

/** Convenience: build the per-net graph and query one pin pair. */
export function findPinToPinPath(
  geometry: IpcBoardGeometry,
  netName: string,
  fromRef: CopperPinRef | string,
  toRef: CopperPinRef | string,
  options: CopperPathQueryOptions = {},
): PinToPinMetrics {
  return queryPinToPin(buildCopperPathGraph(geometry, netName), fromRef, toRef, options);
}
