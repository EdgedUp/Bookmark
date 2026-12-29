/**
 * Return-path discontinuity analysis (pure, DOM-free).
 *
 * For every hop of a resolved pin-to-pin copper path, sample the hop
 * centreline against the nearest adjacent reference plane (ground or
 * power pour on the copper layer immediately above/below in stackup
 * order) and quantify how much of the hop actually has a continuous
 * return path underneath it: coverage %, uncovered length, worst gap,
 * split crossings, and — for vias — reference-net transitions between
 * the two sides (GND -> +3V3 is a discontinuity even at 100% coverage).
 *
 * Data-model reality this engine is honest about:
 * - `IpcPolygonFeature` is a flat list: no polygon-minus-holes tree and
 *   no drill/via antipad geometry. `isHole` cutouts are therefore scoped
 *   to the reference net they are labelled with; unlabelled cutouts are
 *   subtracted layer-wide only as a labelled heuristic, and antipad
 *   clearances are unmodelled (estimated + caveat when holes exist).
 * - `IpcStackupLayerEntry` carries no `layerFunction`. Plane function is
 *   taken from a parsed declaration when one survives in `materialType`
 *   (classified via `isCopperLayerFunction` / exact function names),
 *   otherwise inferred from layer name / dominant pour net and flagged
 *   estimated. An adjacent signal layer is never a reference: that is
 *   reported as info ("no adjacent reference plane"), never a warning.
 * - The signal's own net is excluded as its own reference (normalized,
 *   trimmed, case-insensitive), and pours with an empty/unassigned net
 *   are not proven ground/power, so they never serve as a reference.
 * - Panelized `stepInstance` pours are restricted to a single instance
 *   group (largest reference area) instead of mixing instances.
 *
 * The coverage predicate (`isCoveredByReferencePlane`) and pour index
 * are shared with `detectPlaneSplitCrossings` in signalAnalyzer.ts so
 * board-level plane-crossing warnings and per-hop return-path results
 * use identical scoping and cannot contradict each other.
 */
import { normalizeLayerFunction } from '../../core/layerFunction';
import type { IpcBoardGeometry, IpcPolygonFeature } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { pointInPolygon } from '../drc/drcEngine';
import type { CopperPathHop } from './copperPathGraph';

/* ------------------------------------------------------------ thresholds */

/** Centreline sampling step ceiling (mm). */
export const RETURN_PATH_SAMPLE_STEP_MM = 0.25;
/** Sample cap per hop; longer hops record the actual (larger) step. */
export const RETURN_PATH_MAX_SAMPLES_PER_HOP = 2000;
/** Warn when reference coverage drops below this percent. */
export const RETURN_PATH_WARN_COVERAGE_PCT = 90;
/** Severe when reference coverage drops below this percent. */
export const RETURN_PATH_SEVERE_COVERAGE_PCT = 50;
/** Warn when the worst uncovered gap exceeds this length (mm). */
export const RETURN_PATH_WARN_GAP_MM = 1.0;
/** Reference-net candidates evaluated per plane layer (split planes). */
export const RETURN_PATH_MAX_REFERENCE_CANDIDATES = 4;

export type ReferenceClass = 'ground' | 'power';
export type ReturnPathSeverity = 'ok' | 'info' | 'warning' | 'severe' | 'na';
export type ReturnPathHopStatus =
  | 'sampled'        // trace hop sampled against a reference plane
  | 'via'            // via hop evaluated on both sides
  | 'no-reference'   // adjacent copper exists but is not a reference plane
  | 'unknown'        // geometry/stackup insufficient to judge (n/a, estimated)
  | 'na';            // pour / contact / pad / zero-length: not applicable

/* ------------------------------------------------- shared coverage helper */

export interface ReferencePolyBox {
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  net: string;
  layerName: string;
  stepInstance?: string;
}

export function computeReferencePolyBox(poly: IpcPolygonFeature): ReferencePolyBox {
  const points = poly.points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let shoelace = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    shoelace += a.x * b.y - b.x * a.y;
  }
  return {
    points, minX, minY, maxX, maxY,
    area: Math.abs(shoelace) / 2,
    net: poly.net ?? '',
    layerName: poly.layerName,
    ...(poly.stepInstance ? { stepInstance: poly.stepInstance } : {}),
  };
}

/**
 * Shared coverage predicate: covered = inside a reference solid and
 * outside every (already net-scoped) cutout. Used verbatim by both the
 * per-hop sampler below and `detectPlaneSplitCrossings`.
 */
export function isCoveredByReferencePlane(
  x: number,
  y: number,
  solids: readonly ReferencePolyBox[],
  cutouts: readonly ReferencePolyBox[],
): { covered: boolean; inHole: boolean } {
  let inSolid = false;
  for (const s of solids) {
    if (x < s.minX || x > s.maxX || y < s.minY || y > s.maxY) continue;
    if (pointInPolygon(x, y, s.points)) {
      inSolid = true;
      break;
    }
  }
  if (!inSolid) return { covered: false, inHole: false };
  for (const h of cutouts) {
    if (x < h.minX || x > h.maxX || y < h.minY || y > h.maxY) continue;
    if (pointInPolygon(x, y, h.points)) {
      return { covered: false, inHole: true };
    }
  }
  return { covered: true, inHole: false };
}

/* ------------------------------------------------------- net classification */

/** Normalized comparison key: trimmed, case-insensitive. */
export function normalizeReturnPathNet(net: string | null | undefined): string {
  return (net ?? '').trim().toLowerCase();
}

const GROUND_NET_RE =
  /^(?:a|d|p|chassis|earth)?gnd\d*(?:[_./-].*)?$|^(?:ground|vss|earth|chassis|0v\d*|gndplane)$/i;
const POWER_NET_RE =
  /^[+-]?\d+(?:\.\d+)?v\d*$|^[+-]?\d+v\d+(?:[_./-].*)?$|^(?:vcc|vdd|vbus|vin|vout|vbat|vsys|pwr|power|vreg|vcore|vio|vref)(?:\d+|[_./-].*)?$/i;

/** Ground/power classification of a net name; null when unproven. */
export function classifyReferenceNet(net: string | null | undefined): ReferenceClass | null {
  const name = (net ?? '').trim();
  if (!name) return null;
  if (GROUND_NET_RE.test(name)) return 'ground';
  if (POWER_NET_RE.test(name)) return 'power';
  return null;
}

/* -------------------------------------------------------- reference index */

export interface ReferenceCandidate {
  /** Reference net as spelled on the pours. */
  net: string;
  referenceClass: ReferenceClass | null;
  areaMm2: number;
  solids: ReferencePolyBox[];
  /** Cutouts scoped to this net, plus unlabelled heuristic cutouts. */
  cutouts: ReferencePolyBox[];
  /** True when unlabelled cutouts were subtracted layer-wide (heuristic). */
  heuristicCutouts: boolean;
  /** True when panelized pours were restricted to one stepInstance. */
  stepInstanceRestricted: boolean;
}

export interface ReferenceLayerInfo {
  layerName: string;
  /** 'plane' layers can serve as reference; 'signal' never can. */
  planeFunction: 'plane' | 'signal' | 'unknown';
  /** True when plane function was inferred, not declared. */
  functionEstimated: boolean;
  functionReasons: string[];
  candidates: ReferenceCandidate[];
  /** Plane layer exists but pour geometry cannot prove a reference. */
  geometryUnknownReason: string | null;
}

export interface ReferencePourIndex {
  /** Copper layers in stackup order (adjacency is defined on this). */
  orderedCopperLayers: string[];
  layers: Map<string, ReferenceLayerInfo>;
  /** Drill/via holes exist: antipad clearances are unmodelled. */
  hasHoles: boolean;
  diagnostics: string[];
}

const PLANE_FUNCTIONS = new Set(['PLANE', 'POWER', 'GROUND', 'POWERPLANE', 'GROUNDPLANE', 'GND']);
const SIGNAL_FUNCTIONS = new Set(['SIGNAL']);
const PLANE_NAME_RE = /(gnd|ground|pwr|power|vcc|vdd|plane)/i;

function orderedCopperLayers(
  geometry: IpcBoardGeometry,
  stackup: IpcStackupData | null,
): string[] {
  const conductorSet = new Set(geometry.conductorLayers);
  const ordered: string[] = [];
  if (stackup?.orderedLayers?.length) {
    const sorted = [...stackup.orderedLayers]
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    for (const l of sorted) {
      const fn = normalizeLayerFunction(l.materialType);
      const isCu = conductorSet.has(l.layerName)
        || (l.copperWeightOz !== null && l.copperWeightOz > 0)
        || PLANE_FUNCTIONS.has(fn) || SIGNAL_FUNCTIONS.has(fn)
        || fn === 'CONDUCTOR' || fn === 'MIXED'
        || /copper|conductor|plane/i.test(l.materialType ?? '');
      if (isCu && !ordered.includes(l.layerName)) ordered.push(l.layerName);
    }
  }
  if (ordered.length < 2) {
    for (const name of geometry.conductorLayers) {
      if (!ordered.includes(name)) ordered.push(name);
    }
  }
  return ordered;
}

function boardAreaMm2(geometry: IpcBoardGeometry): number {
  const b = geometry.boardBoundsMm;
  if (b) return Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY));
  const outline = geometry.profileOutline ?? [];
  if (outline.length >= 3) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of outline) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
    if (maxX > minX && maxY > minY) return (maxX - minX) * (maxY - minY);
  }
  return 100 * 100;
}

/**
 * Build the per-board reference-pour index. Owned by the signals worker
 * board context (cleared on board swap); never a global unbounded cache.
 */
export function buildReferencePourIndex(
  geometry: IpcBoardGeometry | null,
  stackup: IpcStackupData | null,
): ReferencePourIndex {
  const diagnostics: string[] = [];
  if (!geometry) {
    return {
      orderedCopperLayers: [], layers: new Map(), hasHoles: false,
      diagnostics: ['no IPC geometry: return-path reference unknown'],
    };
  }
  const ordered = orderedCopperLayers(geometry, stackup);
  const boardArea = boardAreaMm2(geometry);

  const solidsByLayer = new Map<string, ReferencePolyBox[]>();
  const cutoutsByLayer = new Map<string, ReferencePolyBox[]>();
  for (const poly of geometry.polygons ?? []) {
    if (poly.points.length < 3) continue;
    const box = computeReferencePolyBox(poly);
    const map = poly.isHole ? cutoutsByLayer : solidsByLayer;
    const arr = map.get(poly.layerName) ?? [];
    arr.push(box);
    map.set(poly.layerName, arr);
  }

  const layers = new Map<string, ReferenceLayerInfo>();
  for (const layerName of ordered) {
    const solids = solidsByLayer.get(layerName) ?? [];
    const cutouts = cutoutsByLayer.get(layerName) ?? [];
    const entry = stackup?.layersByName[layerName];
    const declaredFn = normalizeLayerFunction(entry?.materialType);
    const reasons: string[] = [];

    // Pour area by net (empty/unassigned nets are never proven reference).
    const areaByNet = new Map<string, { net: string; area: number }>();
    let totalPourArea = 0;
    for (const s of solids) {
      totalPourArea += s.area;
      const key = normalizeReturnPathNet(s.net);
      if (!key) continue;
      const cur = areaByNet.get(key) ?? { net: s.net.trim(), area: 0 };
      cur.area += s.area;
      areaByNet.set(key, cur);
    }
    const netsByArea = [...areaByNet.values()].sort((a, b) => b.area - a.area);
    const dominant = netsByArea[0] ?? null;
    const dominantClass = dominant ? classifyReferenceNet(dominant.net) : null;
    const dominantShare = dominant && totalPourArea > 0
      ? dominant.area / totalPourArea : 0;
    const hasLargeClassifiedPour = netsByArea.some(
      (n) => classifyReferenceNet(n.net) !== null && n.area >= boardArea * 0.15,
    );

    let planeFunction: ReferenceLayerInfo['planeFunction'];
    let functionEstimated = false;
    let declaredClass: ReferenceClass | null = null;
    if (PLANE_FUNCTIONS.has(declaredFn)) {
      planeFunction = 'plane';
      declaredClass = declaredFn.startsWith('GROUND') || declaredFn === 'GND'
        ? 'ground'
        : declaredFn.startsWith('POWER') ? 'power' : null;
      reasons.push(`declared plane function (${declaredFn})`);
    } else if (SIGNAL_FUNCTIONS.has(declaredFn)) {
      planeFunction = 'signal';
      reasons.push('declared signal function (SIGNAL)');
    } else {
      // No usable layerFunction on the stackup entry: infer from the
      // dominant pour net / layer name. Inference is always estimated.
      const nameSuggestsPlane = PLANE_NAME_RE.test(layerName);
      // A plane-named layer (GND2, PWR1, ...) is a plane even when its
      // pours carry no net or were not exported as polygons; coverage
      // then reports unknown-geometry instead of pretending the layer
      // is signal copper. Empty-net pours still never serve as the
      // reference itself (not proven ground/power).
      const exactPlaneName = /^(?:gnd|ground|pwr|power|vcc|vdd|plane)\d*$/i
        .test(layerName.trim());
      // Dominant-share alone is not enough: a signal layer with small
      // ground-fill fragments has a dominant GND pour too. Require the
      // classified pour to also cover a meaningful board fraction.
      const inferred = exactPlaneName
        || (dominantClass !== null
          && (hasLargeClassifiedPour
            || (dominantShare >= 0.5 && totalPourArea >= boardArea * 0.15)))
        || (nameSuggestsPlane && netsByArea.some(
          (n) => classifyReferenceNet(n.net) !== null,
        ));
      if (inferred) {
        planeFunction = 'plane';
        functionEstimated = true;
        reasons.push(
          'plane function inferred from dominant pour net / layer name '
          + '(stackup carries no layerFunction)',
        );
      } else if (solids.length > 0 || entry) {
        planeFunction = 'signal';
        functionEstimated = true;
        reasons.push('no dominant ground/power pour: treated as signal layer');
      } else {
        planeFunction = 'unknown';
        functionEstimated = true;
        reasons.push('layer function unknown (no stackup entry or pours)');
      }
    }

    const candidates: ReferenceCandidate[] = [];
    let geometryUnknownReason: string | null = null;
    if (planeFunction === 'plane') {
      const unlabelledCutouts = cutouts.filter(
        (c) => normalizeReturnPathNet(c.net) === '',
      );
      for (const group of netsByArea) {
        const cls = classifyReferenceNet(group.net) ?? declaredClass;
        const isDominant = dominant !== null
          && normalizeReturnPathNet(group.net) === normalizeReturnPathNet(dominant.net);
        // Unclassifiable nets only serve when they dominate a plane layer
        // (split plane of an oddly-named net); class stays unknown.
        if (cls === null && !isDominant) continue;
        if (candidates.length >= RETURN_PATH_MAX_REFERENCE_CANDIDATES) break;
        let groupSolids = solids.filter(
          (s) => normalizeReturnPathNet(s.net) === normalizeReturnPathNet(group.net),
        );
        let scopedCutouts = cutouts.filter(
          (c) => normalizeReturnPathNet(c.net) === normalizeReturnPathNet(group.net),
        );
        // Panelization guard: never mix stepInstance pour groups.
        const instances = new Set(
          groupSolids.map((s) => s.stepInstance).filter(Boolean),
        );
        let stepInstanceRestricted = false;
        if (instances.size > 1) {
          const areaByInstance = new Map<string, number>();
          for (const s of groupSolids) {
            const key = s.stepInstance ?? '';
            areaByInstance.set(key, (areaByInstance.get(key) ?? 0) + s.area);
          }
          const keep = [...areaByInstance.entries()]
            .sort((a, b) => b[1] - a[1])[0][0];
          groupSolids = groupSolids.filter((s) => (s.stepInstance ?? '') === keep);
          scopedCutouts = scopedCutouts.filter(
            (c) => !c.stepInstance || c.stepInstance === keep,
          );
          stepInstanceRestricted = true;
        }
        candidates.push({
          net: group.net,
          referenceClass: cls,
          areaMm2: groupSolids.reduce((sum, s) => sum + s.area, 0),
          solids: groupSolids,
          cutouts: [...scopedCutouts, ...unlabelledCutouts],
          heuristicCutouts: unlabelledCutouts.length > 0,
          stepInstanceRestricted,
        });
      }
      if (candidates.length === 0) {
        geometryUnknownReason = solids.length === 0
          ? 'reference plane layer has no pour geometry'
          : 'reference pours have no proven ground/power net '
            + '(empty/unassigned pour net is not a proven reference)';
      }
    }

    layers.set(layerName, {
      layerName, planeFunction, functionEstimated,
      functionReasons: reasons, candidates, geometryUnknownReason,
    });
  }

  return {
    orderedCopperLayers: ordered,
    layers,
    hasHoles: (geometry.holes?.length ?? 0) > 0,
    diagnostics,
  };
}

/* ------------------------------------------------------------- resolution */

export interface ResolvedReference {
  referenceLayer: string;
  candidate: ReferenceCandidate;
  functionEstimated: boolean;
  functionReasons: string[];
}

export type ReferenceResolution =
  | { status: 'reference'; options: ResolvedReference[] }
  | { status: 'no-reference'; reason: string }
  | { status: 'unknown'; reason: string };

/**
 * Reference options for a signal layer: candidate pours on the copper
 * layers immediately adjacent in stackup order. The signal's own net is
 * excluded. Adjacent signal layers yield 'no-reference' (info), never a
 * discontinuity; unknown layer/stackup geometry yields 'unknown' (n/a).
 */
export function resolveReferenceOptions(
  index: ReferencePourIndex,
  signalLayer: string,
  hopNetName: string,
): ReferenceResolution {
  const idx = index.orderedCopperLayers.indexOf(signalLayer);
  if (idx < 0) {
    return {
      status: 'unknown',
      reason: `signal layer ${signalLayer} not in ordered copper stackup`,
    };
  }
  const hopNet = normalizeReturnPathNet(hopNetName);
  const options: ResolvedReference[] = [];
  let sawAdjacent = false;
  let unknownReason: string | null = null;
  let selfOnly = false;
  for (const adjIdx of [idx - 1, idx + 1]) {
    if (adjIdx < 0 || adjIdx >= index.orderedCopperLayers.length) continue;
    sawAdjacent = true;
    const info = index.layers.get(index.orderedCopperLayers[adjIdx]);
    if (!info || info.planeFunction !== 'plane') continue;
    if (info.candidates.length === 0) {
      unknownReason = info.geometryUnknownReason
        ?? 'reference plane geometry unknown';
      continue;
    }
    const usable = info.candidates.filter(
      (c) => normalizeReturnPathNet(c.net) !== hopNet,
    );
    if (usable.length === 0) {
      selfOnly = true;
      continue;
    }
    for (const candidate of usable) {
      options.push({
        referenceLayer: info.layerName,
        candidate,
        functionEstimated: info.functionEstimated,
        functionReasons: info.functionReasons,
      });
    }
  }
  if (options.length > 0) return { status: 'reference', options };
  if (unknownReason) return { status: 'unknown', reason: unknownReason };
  if (selfOnly) {
    return {
      status: 'no-reference',
      reason: 'adjacent reference pour is the signal net itself (self-reference excluded)',
    };
  }
  return {
    status: 'no-reference',
    reason: sawAdjacent
      ? 'no adjacent reference plane'
      : 'no adjacent copper layer (single-layer / edge of stackup)',
  };
}

/* -------------------------------------------------------------- hop model */

export interface ReturnPathGap {
  /** Distance from hop start to gap start (mm, along the chord). */
  startMm: number;
  lengthMm: number;
  /** Gap midpoint in board coordinates. */
  x: number;
  y: number;
}

export interface ReferenceTransition {
  fromNet: string;
  toNet: string;
  fromClass: ReferenceClass | null;
  toClass: ReferenceClass | null;
  /** Normalized reference nets differ (GND -> +3V3, GND1 -> GND2, ...). */
  changed: boolean;
}

export interface ViaReferenceSide {
  layerName: string;
  referenceLayer: string | null;
  referenceNet: string | null;
  referenceClass: ReferenceClass | null;
  /** Point coverage at the via centre; null when no reference/unknown. */
  covered: boolean | null;
}

export interface ReturnPathHopResult {
  hopIndex: number;
  kind: CopperPathHop['kind'];
  layerName: string;
  toLayerName?: string;
  status: ReturnPathHopStatus;
  severity: ReturnPathSeverity;
  /** Percent of sampled centreline over reference copper; null = n/a. */
  coveragePct: number | null;
  uncoveredMm: number;
  worstGap: ReturnPathGap | null;
  /** Uncovered run bounded by covered copper on both sides. */
  crossesSplit: boolean;
  referenceLayer: string | null;
  referenceNet: string | null;
  referenceClass: ReferenceClass | null;
  estimated: boolean;
  estimatedReasons: string[];
  diagnostics: string[];
  /** Actual sampling step used (recorded when the sample cap binds). */
  sampleStepMm: number | null;
  sampleCount: number | null;
  /** Via hops only. */
  referenceTransition?: ReferenceTransition | null;
  viaSides?: ViaReferenceSide[];
}

export interface ReturnPathSummary {
  /** Worst hop by severity, then lowest coverage; null when none sampled. */
  worstHopIndex: number | null;
  worstSeverity: ReturnPathSeverity;
  minCoveragePct: number | null;
  totalUncoveredMm: number;
  worstGapMm: number;
  warningCount: number;
  severeCount: number;
  infoCount: number;
  crossesSplitCount: number;
  referenceTransitionCount: number;
  estimated: boolean;
}

export interface ReturnPathAnalysis {
  hops: ReturnPathHopResult[];
  summary: ReturnPathSummary;
  diagnostics: string[];
  estimated: boolean;
}

/** Threshold severity for a sampled coverage/gap pair (boundaries pass). */
export function returnPathSeverityFor(
  coveragePct: number,
  worstGapMm: number,
): 'ok' | 'warning' | 'severe' {
  if (coveragePct < RETURN_PATH_SEVERE_COVERAGE_PCT) return 'severe';
  if (coveragePct < RETURN_PATH_WARN_COVERAGE_PCT
    || worstGapMm > RETURN_PATH_WARN_GAP_MM) return 'warning';
  return 'ok';
}

const SEVERITY_RANK: Record<ReturnPathSeverity, number> = {
  severe: 4, warning: 3, info: 2, ok: 1, na: 0,
};

function baseHop(
  hop: CopperPathHop,
  hopIndex: number,
): ReturnPathHopResult {
  return {
    hopIndex,
    kind: hop.kind,
    layerName: hop.layerName,
    ...(hop.toLayerName ? { toLayerName: hop.toLayerName } : {}),
    status: 'na',
    severity: 'na',
    coveragePct: null,
    uncoveredMm: 0,
    worstGap: null,
    crossesSplit: false,
    referenceLayer: null,
    referenceNet: null,
    referenceClass: null,
    estimated: false,
    estimatedReasons: [],
    diagnostics: [],
    sampleStepMm: null,
    sampleCount: null,
  };
}

function addEstimated(result: ReturnPathHopResult, reason: string): void {
  result.estimated = true;
  if (!result.estimatedReasons.includes(reason)) {
    result.estimatedReasons.push(reason);
  }
}

function applyReferenceCaveats(
  result: ReturnPathHopResult,
  ref: ResolvedReference,
  index: ReferencePourIndex,
): void {
  if (ref.functionEstimated) {
    for (const r of ref.functionReasons) addEstimated(result, r);
  }
  if (ref.candidate.referenceClass === null) {
    addEstimated(result, 'reference net class unknown (not proven ground/power)');
  }
  if (ref.candidate.heuristicCutouts) {
    addEstimated(
      result,
      'unlabelled isHole cutouts subtracted layer-wide (heuristic; '
      + 'flat polygon model has no hole tree)',
    );
  }
  if (ref.candidate.stepInstanceRestricted) {
    addEstimated(
      result,
      'panelized stepInstance pours restricted to one instance group',
    );
  }
  if (index.hasHoles) {
    addEstimated(
      result,
      'drill/via antipad clearances not modeled (no antipad geometry)',
    );
  }
}

interface SampledCoverage {
  coveragePct: number;
  uncoveredMm: number;
  worstGap: ReturnPathGap | null;
  crossesSplit: boolean;
  sampleStepMm: number;
  sampleCount: number;
  capped: boolean;
}

function sampleHopCoverage(
  hop: CopperPathHop,
  lengthMm: number,
  ref: ResolvedReference,
): SampledCoverage {
  const uncapped = Math.max(1, Math.ceil(lengthMm / RETURN_PATH_SAMPLE_STEP_MM));
  const sampleCount = Math.min(uncapped, RETURN_PATH_MAX_SAMPLES_PER_HOP);
  const stepMm = lengthMm / sampleCount;
  const covered: boolean[] = new Array(sampleCount);
  let coveredCount = 0;
  for (let i = 0; i < sampleCount; i++) {
    const t = (i + 0.5) / sampleCount;
    const x = hop.from.x + (hop.to.x - hop.from.x) * t;
    const y = hop.from.y + (hop.to.y - hop.from.y) * t;
    covered[i] = isCoveredByReferencePlane(
      x, y, ref.candidate.solids, ref.candidate.cutouts,
    ).covered;
    if (covered[i]) coveredCount++;
  }
  let worstRun = 0;
  let worstStart = -1;
  let run = 0;
  let runStart = 0;
  let crossesSplit = false;
  for (let i = 0; i <= sampleCount; i++) {
    if (i < sampleCount && !covered[i]) {
      if (run === 0) runStart = i;
      run++;
      continue;
    }
    if (run > 0) {
      // Bounded by covered copper on both sides = split crossing.
      // Endpoint clearance (run touching either end) never counts.
      if (runStart > 0 && i < sampleCount) crossesSplit = true;
      if (run > worstRun) {
        worstRun = run;
        worstStart = runStart;
      }
      run = 0;
    }
  }
  const worstGap: ReturnPathGap | null = worstRun > 0
    ? (() => {
        const startMm = worstStart * stepMm;
        const gapLen = worstRun * stepMm;
        const midT = (startMm + gapLen / 2) / lengthMm;
        return {
          startMm,
          lengthMm: gapLen,
          x: hop.from.x + (hop.to.x - hop.from.x) * midT,
          y: hop.from.y + (hop.to.y - hop.from.y) * midT,
        };
      })()
    : null;
  return {
    coveragePct: (coveredCount / sampleCount) * 100,
    uncoveredMm: (sampleCount - coveredCount) * stepMm,
    worstGap,
    crossesSplit,
    sampleStepMm: stepMm,
    sampleCount,
    capped: uncapped > RETURN_PATH_MAX_SAMPLES_PER_HOP,
  };
}

function analyzeTraceHop(
  hop: CopperPathHop,
  hopIndex: number,
  netName: string,
  index: ReferencePourIndex,
): ReturnPathHopResult {
  const result = baseHop(hop, hopIndex);
  const lengthMm = Math.hypot(hop.to.x - hop.from.x, hop.to.y - hop.from.y);
  if (!(lengthMm > 1e-9)) {
    result.diagnostics.push('zero-length trace hop: return path n/a');
    return result;
  }
  const resolution = resolveReferenceOptions(index, hop.layerName, netName);
  if (resolution.status !== 'reference') {
    result.status = resolution.status === 'unknown' ? 'unknown' : 'no-reference';
    result.severity = 'info';
    result.diagnostics.push(resolution.reason);
    if (resolution.status === 'unknown') {
      addEstimated(result, resolution.reason);
    }
    return result;
  }
  // Best-coverage candidate wins (split planes: the hop belongs to the
  // reference region it mostly runs over; the remainder is the gap).
  // Ties prefer ground, then larger pour area, for determinism.
  let best: { ref: ResolvedReference; sampled: SampledCoverage } | null = null;
  for (const ref of resolution.options) {
    const sampled = sampleHopCoverage(hop, lengthMm, ref);
    if (!best
      || sampled.coveragePct > best.sampled.coveragePct + 1e-9
      || (Math.abs(sampled.coveragePct - best.sampled.coveragePct) <= 1e-9
        && ((ref.candidate.referenceClass === 'ground'
              && best.ref.candidate.referenceClass !== 'ground')
          || (ref.candidate.referenceClass === best.ref.candidate.referenceClass
            && ref.candidate.areaMm2 > best.ref.candidate.areaMm2)))) {
      best = { ref, sampled };
    }
  }
  const { ref, sampled } = best!;
  result.status = 'sampled';
  result.coveragePct = sampled.coveragePct;
  result.uncoveredMm = sampled.uncoveredMm;
  result.worstGap = sampled.worstGap;
  result.crossesSplit = sampled.crossesSplit;
  result.referenceLayer = ref.referenceLayer;
  result.referenceNet = ref.candidate.net;
  result.referenceClass = ref.candidate.referenceClass;
  result.sampleStepMm = sampled.sampleStepMm;
  result.sampleCount = sampled.sampleCount;
  result.severity = returnPathSeverityFor(
    sampled.coveragePct, sampled.worstGap?.lengthMm ?? 0,
  );
  applyReferenceCaveats(result, ref, index);
  if (sampled.capped) {
    addEstimated(
      result,
      `sampling capped at ${RETURN_PATH_MAX_SAMPLES_PER_HOP} samples/hop; `
      + `actual step ${sampled.sampleStepMm.toFixed(3)} mm`,
    );
  }
  if (hop.isArc) {
    addEstimated(
      result,
      'arc hop sampled along its straight chord (no arc vertices on hop)',
    );
  }
  if (result.crossesSplit) {
    result.diagnostics.push(
      `crosses reference split/void on ${ref.referenceLayer} `
      + `(${ref.candidate.net}): worst gap `
      + `${(sampled.worstGap?.lengthMm ?? 0).toFixed(2)} mm`,
    );
  }
  return result;
}

function analyzeViaHop(
  hop: CopperPathHop,
  hopIndex: number,
  netName: string,
  index: ReferencePourIndex,
): ReturnPathHopResult {
  const result = baseHop(hop, hopIndex);
  result.status = 'via';
  const sideLayers = [hop.layerName, hop.toLayerName ?? hop.layerName];
  const sides: ViaReferenceSide[] = [];
  const refs: Array<ResolvedReference | null> = [];
  let sawUnknown = false;
  let sawNoReference = false;
  for (const layerName of sideLayers) {
    const resolution = resolveReferenceOptions(index, layerName, netName);
    if (resolution.status !== 'reference') {
      if (resolution.status === 'unknown') sawUnknown = true;
      else sawNoReference = true;
      result.diagnostics.push(`${layerName}: ${resolution.reason}`);
      sides.push({
        layerName, referenceLayer: null, referenceNet: null,
        referenceClass: null, covered: null,
      });
      refs.push(null);
      continue;
    }
    // Point coverage: prefer a candidate covering the via centre, then
    // ground, then larger area (same determinism rule as trace hops).
    let best: { ref: ResolvedReference; covered: boolean } | null = null;
    for (const ref of resolution.options) {
      const covered = isCoveredByReferencePlane(
        hop.from.x, hop.from.y, ref.candidate.solids, ref.candidate.cutouts,
      ).covered;
      if (!best
        || (covered && !best.covered)
        || (covered === best.covered
          && ref.candidate.referenceClass === 'ground'
          && best.ref.candidate.referenceClass !== 'ground')) {
        best = { ref, covered };
      }
    }
    refs.push(best!.ref);
    sides.push({
      layerName,
      referenceLayer: best!.ref.referenceLayer,
      referenceNet: best!.ref.candidate.net,
      referenceClass: best!.ref.candidate.referenceClass,
      covered: best!.covered,
    });
    applyReferenceCaveats(result, best!.ref, index);
  }
  result.viaSides = sides;
  const [fromRef, toRef] = refs;
  if (fromRef && toRef) {
    const transition: ReferenceTransition = {
      fromNet: fromRef.candidate.net,
      toNet: toRef.candidate.net,
      fromClass: fromRef.candidate.referenceClass,
      toClass: toRef.candidate.referenceClass,
      changed: normalizeReturnPathNet(fromRef.candidate.net)
        !== normalizeReturnPathNet(toRef.candidate.net),
    };
    result.referenceTransition = transition;
    result.referenceLayer = fromRef.referenceLayer;
    result.referenceNet = fromRef.candidate.net;
    result.referenceClass = fromRef.candidate.referenceClass;
    const coveredSides = sides.filter((s) => s.covered).length;
    result.coveragePct = (coveredSides / sides.length) * 100;
    result.severity = returnPathSeverityFor(result.coveragePct, 0);
    if (transition.changed) {
      // Reference-net change is a discontinuity even at 100% coverage.
      if (SEVERITY_RANK[result.severity] < SEVERITY_RANK.warning) {
        result.severity = 'warning';
      }
      result.diagnostics.push(
        `reference transition ${transition.fromNet} -> ${transition.toNet} `
        + 'across via (return current must change planes)',
      );
    }
    if (coveredSides < sides.length) {
      result.diagnostics.push(
        'via centre outside reference pour on at least one side',
      );
    }
  } else if (fromRef || toRef) {
    const only = (fromRef ?? toRef)!;
    result.referenceTransition = null;
    result.referenceLayer = only.referenceLayer;
    result.referenceNet = only.candidate.net;
    result.referenceClass = only.candidate.referenceClass;
    result.coveragePct = null;
    result.severity = 'info';
    result.diagnostics.push(
      'reference plane on one side of via only (info, not a gap warning)',
    );
    if (sawUnknown) addEstimated(result, 'reference geometry unknown on one via side');
  } else {
    result.referenceTransition = null;
    result.coveragePct = null;
    result.severity = 'info';
    result.status = sawUnknown && !sawNoReference ? 'unknown' : 'via';
    if (sawUnknown) addEstimated(result, 'reference geometry unknown at via');
  }
  return result;
}

/**
 * Analyze return-path continuity for every hop of a resolved path.
 * Pure: geometry/stackup enter only through the prebuilt pour index.
 */
export function analyzeReturnPath(
  hops: readonly CopperPathHop[],
  netName: string,
  index: ReferencePourIndex,
): ReturnPathAnalysis {
  const results = hops.map((hop, i) => {
    switch (hop.kind) {
      case 'trace':
        return analyzeTraceHop(hop, i, netName, index);
      case 'via':
        return analyzeViaHop(hop, i, netName, index);
      case 'pour': {
        const r = baseHop(hop, i);
        r.diagnostics.push('pour hop is plane copper itself: return path n/a');
        return r;
      }
      case 'contact':
      case 'pad': {
        const r = baseHop(hop, i);
        r.diagnostics.push(`${hop.kind} hop: return path n/a (not sampled)`);
        return r;
      }
    }
  });

  let worst: ReturnPathHopResult | null = null;
  for (const r of results) {
    if (!worst
      || SEVERITY_RANK[r.severity] > SEVERITY_RANK[worst.severity]
      || (SEVERITY_RANK[r.severity] === SEVERITY_RANK[worst.severity]
        && (r.coveragePct ?? Infinity) < (worst.coveragePct ?? Infinity))) {
      worst = r;
    }
  }
  const sampled = results.filter((r) => r.coveragePct !== null);
  const diagnostics: string[] = [...index.diagnostics];
  for (const r of results) {
    for (const reason of r.estimatedReasons) {
      const line = `return-path estimated: ${reason}`;
      if (!diagnostics.includes(line)) diagnostics.push(line);
    }
  }
  const summary: ReturnPathSummary = {
    worstHopIndex: worst && worst.severity !== 'na' ? worst.hopIndex : null,
    worstSeverity: worst?.severity ?? 'na',
    minCoveragePct: sampled.length
      ? Math.min(...sampled.map((r) => r.coveragePct!)) : null,
    totalUncoveredMm: results.reduce((s, r) => s + r.uncoveredMm, 0),
    worstGapMm: Math.max(0, ...results.map((r) => r.worstGap?.lengthMm ?? 0)),
    warningCount: results.filter((r) => r.severity === 'warning').length,
    severeCount: results.filter((r) => r.severity === 'severe').length,
    infoCount: results.filter((r) => r.severity === 'info').length,
    crossesSplitCount: results.filter((r) => r.crossesSplit).length,
    referenceTransitionCount: results.filter(
      (r) => r.referenceTransition?.changed,
    ).length,
    estimated: results.some((r) => r.estimated),
  };
  return {
    hops: results,
    summary,
    diagnostics,
    estimated: summary.estimated,
  };
}
