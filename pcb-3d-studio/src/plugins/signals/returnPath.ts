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
 * Via coverage is sampled on a 16-point ring around the barrel on
 * each side (never the centre, which sits in the via's own antipad;
 * the centred antipad cutout is ignored, other cutouts still count).
 * A via on a power/ground net is a "power-rail via": its ring gap is
 * info only, excluded from warning counts/tint, while reference
 * transitions warn exactly as for signal vias.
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
 * - Panelized `stepInstance` pours are kept as per-instance variants of
 *   a candidate and never mixed: a hop/segment is matched to its own
 *   instance (explicit `stepInstance` when the hop carries one, else the
 *   instance whose pour contains the hop midpoint/endpoints). Only when
 *   no instance can be determined does the largest-area variant serve,
 *   flagged estimated. Cutouts — net-labelled and unlabelled alike — are
 *   scoped to the selected instance the same way, so another instance's
 *   hole never cuts this instance's pour.
 * - Stripline semantics: when reference planes sit on BOTH adjacent
 *   layers, return current uses both, so the WORST side drives the
 *   hop's severity/coverage/gap and any warning (warn if ANY adjacent
 *   reference splits below threshold). Per-side results are exposed on
 *   `referenceSides` (+ worst/best) so a solid far plane never masks a
 *   split near plane. Microstrip (one adjacent reference) is unchanged.
 *   This is the same conclusion `detectPlaneSplitCrossings` reaches by
 *   checking every adjacent reference.
 * - Empty-net pours are intentionally never a reference (see above),
 *   even on plane-named layers: e.g. testcase10-RevC-Full.xml exports
 *   six plane layers (GND1..GND5, PWR3) whose single pour each carries
 *   an empty net, so those layers report unknown-geometry and board
 *   planeCrossings stay 0 rather than inventing a GND net from the
 *   layer name. Fixture counts are pinned in returnPath.test.ts so a
 *   parser/export change here is visible, not silent.
 *
 * The coverage predicate (`isCoveredByReferencePlane`) and pour index
 * are shared with `detectPlaneSplitCrossings` in signalAnalyzer.ts so
 * board-level plane-crossing warnings and per-hop return-path results
 * use identical scoping and cannot contradict each other.
 */
import { normalizeLayerFunction } from '../../core/layerFunction';
import type { IpcBoardGeometry, IpcPolygonFeature } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
// pointInRing (core/geometry/predicates) is algorithm-identical to the
// drcEngine pointInPolygon this module originally imported — same
// ray-casting loop, same half-open edge rule, so boundary points
// (on edge/vertex) classify identically. Using the core predicate
// avoids coupling signals to the DRC plugin; equivalence on boundary
// cases is pinned in returnPath.test.ts.
import { pointInRing } from '../../core/geometry/predicates';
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
/** Via return-path ring samples per reference side. The via centre
 *  itself sits in its own antipad, so centre coverage is meaningless;
 *  coverage is covered/total ring samples around the barrel. */
export const RETURN_PATH_VIA_RING_SAMPLES = 16;
/** Default ring radius when no pad/antipad clearance was parsed
 *  (flagged estimated). */
export const RETURN_PATH_VIA_RING_DEFAULT_RADIUS_MM = 0.4;
/** Ring sits this far outside the parsed pad/antipad radius. */
export const RETURN_PATH_VIA_RING_CLEARANCE_MARGIN_MM = 0.05;
/** Ring radius cap: a huge pad/antipad must not sample distant plane. */
export const RETURN_PATH_VIA_RING_MAX_RADIUS_MM = 1.0;
/** An isHole cutout whose bbox centre is within this distance of the
 *  via centre is the via's own antipad and is ignored for ring
 *  coverage (its radius still sets the ring radius when parsed). */
export const RETURN_PATH_VIA_ANTIPAD_CENTRE_TOLERANCE_MM = 0.05;
/** Max half-extent for a centred cutout to count as the via's own
 *  antipad when pad/drill diameters are unknown. Larger centred
 *  cutouts are plane splits/voids and still uncover ring samples.
 *  With pad/drill known the cap scales from those (see sampleViaRing). */
export const RETURN_PATH_VIA_ANTIPAD_MAX_RADIUS_MM = 0.75;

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
    if (pointInRing(x, y, s.points)) {
      inSolid = true;
      break;
    }
  }
  if (!inSolid) return { covered: false, inHole: false };
  for (const h of cutouts) {
    if (x < h.minX || x > h.maxX || y < h.minY || y > h.maxY) continue;
    if (pointInRing(x, y, h.points)) {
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

/**
 * One panel instance's slice of a reference candidate. Solids and
 * cutouts (net-labelled AND unlabelled) are scoped to this instance:
 * a cutout carrying a different `stepInstance` never appears here.
 * Unlabelled-instance cutouts (`stepInstance` absent) cannot be
 * attributed to an instance and are included in every variant as the
 * labelled heuristic.
 */
export interface ReferenceInstanceVariant {
  /** StepRepeat instance path; null for unlabelled (non-panelized) pours. */
  stepInstance: string | null;
  areaMm2: number;
  solids: ReferencePolyBox[];
  cutouts: ReferencePolyBox[];
  /** True when unlabelled-net cutouts were subtracted (heuristic). */
  heuristicCutouts: boolean;
}

export interface ReferenceCandidate {
  /** Reference net as spelled on the pours. */
  net: string;
  referenceClass: ReferenceClass | null;
  /** Area of the largest instance variant (the default `solids`). */
  areaMm2: number;
  /**
   * Default solids/cutouts: the largest-area instance variant. Callers
   * that know the hop/segment position must select the matching
   * variant via `selectReferenceVariant` instead of using these.
   */
  solids: ReferencePolyBox[];
  cutouts: ReferencePolyBox[];
  /** True when any variant subtracts unlabelled cutouts (heuristic). */
  heuristicCutouts: boolean;
  /** True when pours span multiple stepInstance variants. */
  stepInstanceRestricted: boolean;
  /** Per-instance variants, largest area first. Always >= 1 entry. */
  instanceVariants: ReferenceInstanceVariant[];
}

export interface SelectedReferenceVariant {
  variant: ReferenceInstanceVariant;
  /** How the variant was chosen. */
  matchedBy: 'single' | 'explicit' | 'contained' | 'largest-fallback';
  /** True only for the largest-area fallback (instance undetermined). */
  estimated: boolean;
  reason: string | null;
}

/**
 * Pick the instance variant serving a hop/segment. Explicit
 * `stepInstance` wins; else the variant whose pour solids contain the
 * probe points (midpoint first, then endpoints — a variant must
 * contain strictly more probes than every other, so a hop straddling
 * two instances is ambiguous, not guessed); else the largest-area
 * variant flagged estimated. Single-variant candidates never estimate.
 */
export function selectReferenceVariant(
  candidate: ReferenceCandidate,
  probes: ReadonlyArray<{ x: number; y: number }>,
  explicitStepInstance?: string | null,
): SelectedReferenceVariant {
  const variants = candidate.instanceVariants;
  if (variants.length <= 1) {
    return { variant: variants[0], matchedBy: 'single', estimated: false, reason: null };
  }
  if (explicitStepInstance) {
    const hit = variants.find((v) => v.stepInstance === explicitStepInstance);
    if (hit) {
      return { variant: hit, matchedBy: 'explicit', estimated: false, reason: null };
    }
  }
  let best: ReferenceInstanceVariant | null = null;
  let bestScore = 0;
  let tied = false;
  let variantsHit = 0;
  for (const variant of variants) {
    let score = 0;
    for (const probe of probes) {
      const inside = variant.solids.some((s) => probe.x >= s.minX && probe.x <= s.maxX
        && probe.y >= s.minY && probe.y <= s.maxY
        && pointInRing(probe.x, probe.y, s.points));
      if (inside) score++;
    }
    if (score > 0) variantsHit++;
    if (score > bestScore) {
      best = variant;
      bestScore = score;
      tied = false;
    } else if (score === bestScore && score > 0) {
      tied = true;
    }
  }
  // Probes landing in two instances = hop straddles instances (or the
  // boundary classification is ambiguous): never guess by score.
  if (best && !tied && variantsHit === 1) {
    return { variant: best, matchedBy: 'contained', estimated: false, reason: null };
  }
  return {
    variant: variants[0],
    matchedBy: 'largest-fallback',
    estimated: true,
    reason: 'panelized stepInstance pours: hop instance could not be '
      + 'determined; largest-area instance used',
  };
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
  classifyNet: (net: string) => ReferenceClass | null = classifyReferenceNet,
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
    const dominantClass = dominant ? classifyNet(dominant.net) : null;
    const dominantShare = dominant && totalPourArea > 0
      ? dominant.area / totalPourArea : 0;
    const hasLargeClassifiedPour = netsByArea.some(
      (n) => classifyNet(n.net) !== null && n.area >= boardArea * 0.15,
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
          (n) => classifyNet(n.net) !== null,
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
        const cls = classifyNet(group.net) ?? declaredClass;
        const isDominant = dominant !== null
          && normalizeReturnPathNet(group.net) === normalizeReturnPathNet(dominant.net);
        // Unclassifiable nets only serve when they dominate a plane layer
        // (split plane of an oddly-named net); class stays unknown.
        if (cls === null && !isDominant) continue;
        if (candidates.length >= RETURN_PATH_MAX_REFERENCE_CANDIDATES) break;
        const groupSolids = solids.filter(
          (s) => normalizeReturnPathNet(s.net) === normalizeReturnPathNet(group.net),
        );
        const scopedCutouts = cutouts.filter(
          (c) => normalizeReturnPathNet(c.net) === normalizeReturnPathNet(group.net),
        );
        // Panelization guard: never mix stepInstance pour groups. Each
        // instance becomes its own variant; BOTH net-labelled and
        // unlabelled cutouts are scoped to the variant's instance, so
        // another instance's hole cannot cut this instance's pour.
        // (Cutouts with no stepInstance at all stay in every variant:
        // unattributable, subtracted as the labelled heuristic.)
        const instanceKeys = [...new Set(
          groupSolids.map((s) => s.stepInstance ?? ''),
        )];
        const instanceVariants: ReferenceInstanceVariant[] = instanceKeys
          .map((key) => {
            const variantSolids = groupSolids.filter(
              (s) => (s.stepInstance ?? '') === key,
            );
            const inInstance = (c: ReferencePolyBox) =>
              !c.stepInstance || c.stepInstance === key;
            const variantUnlabelled = unlabelledCutouts.filter(inInstance);
            return {
              stepInstance: key === '' ? null : key,
              areaMm2: variantSolids.reduce((sum, s) => sum + s.area, 0),
              solids: variantSolids,
              cutouts: [
                ...scopedCutouts.filter(inInstance),
                ...variantUnlabelled,
              ],
              heuristicCutouts: variantUnlabelled.length > 0,
            };
          })
          .sort((a, b) => b.areaMm2 - a.areaMm2);
        const largest = instanceVariants[0];
        candidates.push({
          net: group.net,
          referenceClass: cls,
          areaMm2: largest.areaMm2,
          solids: largest.solids,
          cutouts: largest.cutouts,
          heuristicCutouts: instanceVariants.some((v) => v.heuristicCutouts),
          stepInstanceRestricted: instanceVariants.length > 1,
          instanceVariants,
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

/** Which side of the signal layer a reference sits on, in stackup order. */
export type ReferenceSide = 'above' | 'below';

export interface ResolvedReference {
  referenceLayer: string;
  /** 'above' = previous copper layer in stackup order, 'below' = next. */
  side: ReferenceSide;
  candidate: ReferenceCandidate;
  functionEstimated: boolean;
  functionReasons: string[];
}

/** Adjacent plane layer whose pour geometry cannot prove a reference. */
export interface UnresolvedReferenceSide {
  side: ReferenceSide;
  referenceLayer: string;
  reason: string;
}

export type ReferenceResolution =
  | {
      status: 'reference';
      options: ResolvedReference[];
      /** Plane sides that exist but could not be judged (estimated). */
      unresolvedSides: UnresolvedReferenceSide[];
    }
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
  const unresolvedSides: UnresolvedReferenceSide[] = [];
  let sawAdjacent = false;
  let unknownReason: string | null = null;
  let selfOnly = false;
  for (const adjIdx of [idx - 1, idx + 1]) {
    if (adjIdx < 0 || adjIdx >= index.orderedCopperLayers.length) continue;
    sawAdjacent = true;
    const side: ReferenceSide = adjIdx < idx ? 'above' : 'below';
    const info = index.layers.get(index.orderedCopperLayers[adjIdx]);
    if (!info || info.planeFunction !== 'plane') continue;
    if (info.candidates.length === 0) {
      unknownReason = info.geometryUnknownReason
        ?? 'reference plane geometry unknown';
      unresolvedSides.push({
        side, referenceLayer: info.layerName, reason: unknownReason,
      });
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
        side,
        candidate,
        functionEstimated: info.functionEstimated,
        functionReasons: info.functionReasons,
      });
    }
  }
  if (options.length > 0) return { status: 'reference', options, unresolvedSides };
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

/**
 * Per-side reference result for a trace hop. Stripline hops carry two
 * entries (above + below); microstrip hops one. A side whose plane
 * geometry is unknown carries coveragePct null and severity 'info'
 * (estimated at hop level) — it never silently disappears.
 */
export interface ReturnPathReferenceSide {
  side: ReferenceSide;
  referenceLayer: string;
  referenceNet: string | null;
  referenceClass: ReferenceClass | null;
  coveragePct: number | null;
  uncoveredMm: number;
  worstGap: ReturnPathGap | null;
  crossesSplit: boolean;
  severity: ReturnPathSeverity;
  /** Panel instance actually sampled; null when unlabelled/unknown. */
  stepInstance: string | null;
}

/** Compact per-side label, e.g. "L2 GND 80% / L4 +3V3 100%". */
export function formatReferenceSides(
  sides: readonly ReturnPathReferenceSide[] | undefined,
): string {
  if (!sides?.length) return '';
  return sides.map((s) => {
    const cov = s.coveragePct !== null ? `${s.coveragePct.toFixed(0)}%` : 'n/a';
    return `${s.referenceLayer} ${s.referenceNet ?? '?'} ${cov}`;
  }).join(' / ');
}

export interface ViaReferenceSide {
  layerName: string;
  referenceLayer: string | null;
  referenceNet: string | null;
  referenceClass: ReferenceClass | null;
  /** Ring coverage at/above the warn threshold; null when no
   *  reference/unknown. (Centre coverage is never used: the centre
   *  sits in the via's own antipad.) */
  covered: boolean | null;
  /** Ring samples covered / total on this side; null when unjudged. */
  coveragePct?: number | null;
  coveredSamples?: number | null;
  totalSamples?: number | null;
  /** Ring radius used on this side (mm); null when unjudged. */
  ringRadiusMm?: number | null;
  /** True when the radius fell back to the named default / cap. */
  ringEstimated?: boolean;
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
  /** Via hops on a power/ground net (existing classifier): a ring
   *  coverage gap is info only ("power-rail via"), excluded from
   *  warning/severe counts and route tint. Reference transitions
   *  still warn exactly as for signal vias. */
  powerRailVia?: boolean;
  /**
   * Trace hops only: every adjacent reference side sampled. The hop's
   * headline coveragePct/uncoveredMm/worstGap/reference* fields mirror
   * `worstSide` (stripline: worst side drives the warning).
   */
  referenceSides?: ReturnPathReferenceSide[];
  worstSide?: ReturnPathReferenceSide | null;
  bestSide?: ReturnPathReferenceSide | null;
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
  selection?: SelectedReferenceVariant,
): void {
  if (ref.functionEstimated) {
    for (const r of ref.functionReasons) addEstimated(result, r);
  }
  if (ref.candidate.referenceClass === null) {
    addEstimated(result, 'reference net class unknown (not proven ground/power)');
  }
  if (selection ? selection.variant.heuristicCutouts : ref.candidate.heuristicCutouts) {
    addEstimated(
      result,
      'unlabelled isHole cutouts subtracted layer-wide (heuristic; '
      + 'flat polygon model has no hole tree)',
    );
  }
  if (selection?.estimated && selection.reason) {
    addEstimated(result, selection.reason);
  }
  if (index.hasHoles) {
    addEstimated(
      result,
      'drill/via antipad clearances approximated (centred antipad '
      + 'ignored for via ring sampling; no parsed clearance geometry)',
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
  variant: ReferenceInstanceVariant,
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
      x, y, variant.solids, variant.cutouts,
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
  // Per-side sampling. Within one side (one reference layer, possibly a
  // split plane of several nets) the best-coverage candidate wins: the
  // hop belongs to the reference region it mostly runs over and the
  // remainder is the gap. Ties prefer ground, then larger pour area.
  // Across sides (stripline: planes above AND below) the WORST side
  // drives severity/coverage/gap — return current uses both planes, so
  // a split on either side is a discontinuity even if the other side
  // is solid. That matches detectPlaneSplitCrossings, which flags a
  // crossing on ANY adjacent reference.
  const probes = [
    { x: (hop.from.x + hop.to.x) / 2, y: (hop.from.y + hop.to.y) / 2 },
    hop.from, hop.to,
  ];
  interface SideEval {
    ref: ResolvedReference;
    selection: SelectedReferenceVariant;
    sampled: SampledCoverage;
    side: ReturnPathReferenceSide;
  }
  const byLayer = new Map<string, ResolvedReference[]>();
  for (const ref of resolution.options) {
    const arr = byLayer.get(ref.referenceLayer) ?? [];
    arr.push(ref);
    byLayer.set(ref.referenceLayer, arr);
  }
  const evals: SideEval[] = [];
  for (const refs of byLayer.values()) {
    let best: SideEval | null = null;
    for (const ref of refs) {
      const selection = selectReferenceVariant(
        ref.candidate, probes, hop.stepInstance,
      );
      const sampled = sampleHopCoverage(hop, lengthMm, selection.variant);
      if (!best
        || sampled.coveragePct > best.sampled.coveragePct + 1e-9
        || (Math.abs(sampled.coveragePct - best.sampled.coveragePct) <= 1e-9
          && ((ref.candidate.referenceClass === 'ground'
                && best.ref.candidate.referenceClass !== 'ground')
            || (ref.candidate.referenceClass === best.ref.candidate.referenceClass
              && selection.variant.areaMm2 > best.selection.variant.areaMm2)))) {
        best = {
          ref, selection, sampled,
          side: {
            side: ref.side,
            referenceLayer: ref.referenceLayer,
            referenceNet: ref.candidate.net,
            referenceClass: ref.candidate.referenceClass,
            coveragePct: sampled.coveragePct,
            uncoveredMm: sampled.uncoveredMm,
            worstGap: sampled.worstGap,
            crossesSplit: sampled.crossesSplit,
            severity: returnPathSeverityFor(
              sampled.coveragePct, sampled.worstGap?.lengthMm ?? 0,
            ),
            stepInstance: selection.variant.stepInstance,
          },
        };
      }
    }
    evals.push(best!);
  }
  // Above before below, regardless of candidate discovery order.
  evals.sort((a, b) => (a.side.side === b.side.side
    ? 0 : a.side.side === 'above' ? -1 : 1));
  const sides: ReturnPathReferenceSide[] = evals.map((e) => e.side);
  for (const unresolved of resolution.unresolvedSides) {
    sides.push({
      side: unresolved.side,
      referenceLayer: unresolved.referenceLayer,
      referenceNet: null,
      referenceClass: null,
      coveragePct: null,
      uncoveredMm: 0,
      worstGap: null,
      crossesSplit: false,
      severity: 'info',
      stepInstance: null,
    });
    addEstimated(
      result,
      `${unresolved.referenceLayer}: ${unresolved.reason} `
      + '(that reference side could not be judged)',
    );
    result.diagnostics.push(
      `${unresolved.referenceLayer}: ${unresolved.reason}`,
    );
  }
  sides.sort((a, b) => (a.side === b.side ? 0 : a.side === 'above' ? -1 : 1));
  const judged = evals.map((e) => e.side);
  const worstSide = [...judged].sort((a, b) =>
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
    || (a.coveragePct ?? Infinity) - (b.coveragePct ?? Infinity)
    || (b.worstGap?.lengthMm ?? 0) - (a.worstGap?.lengthMm ?? 0))[0];
  const bestSide = [...judged].sort((a, b) =>
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || (b.coveragePct ?? -Infinity) - (a.coveragePct ?? -Infinity))[0];
  const worstEval = evals.find((e) => e.side === worstSide)!;

  result.status = 'sampled';
  result.referenceSides = sides;
  result.worstSide = worstSide;
  result.bestSide = bestSide;
  // Headline fields mirror the worst side (microstrip: the only side,
  // identical to the pre-per-side behaviour).
  result.coveragePct = worstSide.coveragePct;
  result.uncoveredMm = worstSide.uncoveredMm;
  result.worstGap = worstSide.worstGap;
  result.crossesSplit = judged.some((s) => s.crossesSplit);
  result.referenceLayer = worstSide.referenceLayer;
  result.referenceNet = worstSide.referenceNet;
  result.referenceClass = worstSide.referenceClass;
  result.sampleStepMm = worstEval.sampled.sampleStepMm;
  result.sampleCount = worstEval.sampled.sampleCount;
  result.severity = worstSide.severity;
  for (const e of evals) {
    applyReferenceCaveats(result, e.ref, index, e.selection);
    if (e.sampled.capped) {
      addEstimated(
        result,
        `sampling capped at ${RETURN_PATH_MAX_SAMPLES_PER_HOP} samples/hop; `
        + `actual step ${e.sampled.sampleStepMm.toFixed(3)} mm`,
      );
    }
    if (e.side.crossesSplit) {
      result.diagnostics.push(
        `crosses reference split/void on ${e.side.referenceLayer} `
        + `(${e.side.referenceNet}): worst gap `
        + `${(e.side.worstGap?.lengthMm ?? 0).toFixed(2)} mm`,
      );
    }
  }
  if (judged.length > 1) {
    result.diagnostics.push(
      `stripline references ${formatReferenceSides(sides)}; `
      + 'worst side drives the return-path warning',
    );
  }
  if (hop.isArc) {
    addEstimated(
      result,
      'arc hop sampled along its straight chord (no arc vertices on hop)',
    );
  }
  return result;
}

interface ViaRingSample {
  coveredSamples: number;
  totalSamples: number;
  coveragePct: number;
  ringRadiusMm: number;
  ringEstimated: boolean;
}

/**
 * Sample the reference plane on a ring around the via barrel instead
 * of at its centre (the centre always sits in the via's own antipad,
 * which previously read as 0% / severe on a solid plane). Radius:
 * just outside the parsed antipad (centred isHole cutout) or pad
 * radius when either was parsed, else the named default flagged
 * estimated; capped so a huge pad cannot sample distant copper.
 * The centred antipad cutout itself is ignored for coverage; every
 * other cutout (split slot, void) still uncovers its ring samples.
 */
function sampleViaRing(
  hop: CopperPathHop,
  variant: ReferenceInstanceVariant,
): ViaRingSample {
  const cx = hop.from.x;
  const cy = hop.from.y;
  // Antipad size guard: a large symmetric split slot/void centred on
  // the via is NOT its antipad. Cap centred-cutout half-extent from
  // pad/drill when parsed (antipad ~ pad + clearance), else named cap.
  const padR = hop.viaPadDiameterMm && hop.viaPadDiameterMm > 0
    ? hop.viaPadDiameterMm / 2 : null;
  const drillR = hop.viaDrillDiameterMm && hop.viaDrillDiameterMm > 0
    ? hop.viaDrillDiameterMm / 2 : null;
  const antipadMaxRadiusMm = padR !== null
    ? Math.max(padR * 1.5, padR + 0.25)
    : drillR !== null
      ? Math.max(drillR * 3, drillR + 0.35)
      : RETURN_PATH_VIA_ANTIPAD_MAX_RADIUS_MM;
  const centredCutouts: ReferencePolyBox[] = [];
  const otherCutouts: ReferencePolyBox[] = [];
  for (const cut of variant.cutouts) {
    const centreDist = Math.hypot(
      (cut.minX + cut.maxX) / 2 - cx,
      (cut.minY + cut.maxY) / 2 - cy,
    );
    const containsCentre = cx >= cut.minX && cx <= cut.maxX
      && cy >= cut.minY && cy <= cut.maxY;
    const halfExtentMm = Math.max(
      (cut.maxX - cut.minX) / 2, (cut.maxY - cut.minY) / 2,
    );
    if (containsCentre
      && centreDist <= RETURN_PATH_VIA_ANTIPAD_CENTRE_TOLERANCE_MM
      && halfExtentMm <= antipadMaxRadiusMm) {
      centredCutouts.push(cut);
    } else {
      otherCutouts.push(cut);
    }
  }
  let parsedRadiusMm: number | null = null;
  for (const cut of centredCutouts) {
    // Radial extent of the antipad: farthest ring vertex.
    for (const pt of cut.points) {
      const r = Math.hypot(pt.x - cx, pt.y - cy);
      if (parsedRadiusMm === null || r > parsedRadiusMm) parsedRadiusMm = r;
    }
  }
  if (hop.viaPadDiameterMm && hop.viaPadDiameterMm > 0) {
    const padRadius = hop.viaPadDiameterMm / 2;
    if (parsedRadiusMm === null || padRadius > parsedRadiusMm) {
      parsedRadiusMm = padRadius;
    }
  }
  let ringRadiusMm: number;
  let ringEstimated = false;
  if (parsedRadiusMm !== null && parsedRadiusMm > 0) {
    ringRadiusMm = parsedRadiusMm + RETURN_PATH_VIA_RING_CLEARANCE_MARGIN_MM;
  } else {
    ringRadiusMm = RETURN_PATH_VIA_RING_DEFAULT_RADIUS_MM;
    ringEstimated = true;
  }
  if (ringRadiusMm > RETURN_PATH_VIA_RING_MAX_RADIUS_MM) {
    ringRadiusMm = RETURN_PATH_VIA_RING_MAX_RADIUS_MM;
    ringEstimated = true;
  }
  const totalSamples = RETURN_PATH_VIA_RING_SAMPLES;
  let coveredSamples = 0;
  for (let i = 0; i < totalSamples; i++) {
    const angle = (i / totalSamples) * Math.PI * 2;
    const x = cx + Math.cos(angle) * ringRadiusMm;
    const y = cy + Math.sin(angle) * ringRadiusMm;
    if (isCoveredByReferencePlane(x, y, variant.solids, otherCutouts).covered) {
      coveredSamples++;
    }
  }
  return {
    coveredSamples,
    totalSamples,
    coveragePct: (coveredSamples / totalSamples) * 100,
    ringRadiusMm,
    ringEstimated,
  };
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
        coveragePct: null, coveredSamples: null, totalSamples: null,
        ringRadiusMm: null, ringEstimated: false,
      });
      refs.push(null);
      continue;
    }
    for (const unresolved of resolution.unresolvedSides) {
      addEstimated(
        result,
        `${unresolved.referenceLayer}: ${unresolved.reason} `
        + '(that reference side could not be judged)',
      );
    }
    // Ring coverage: prefer the candidate covering most of the ring
    // around the barrel, then ground, then larger area (same
    // determinism rule as trace hops). Panel instance is matched to
    // the via centre like trace hops.
    let best: {
      ref: ResolvedReference;
      selection: SelectedReferenceVariant;
      ring: ViaRingSample;
    } | null = null;
    for (const ref of resolution.options) {
      const selection = selectReferenceVariant(
        ref.candidate, [hop.from], hop.stepInstance,
      );
      const ring = sampleViaRing(hop, selection.variant);
      if (!best
        || ring.coveragePct > best.ring.coveragePct + 1e-9
        || (Math.abs(ring.coveragePct - best.ring.coveragePct) <= 1e-9
          && ((ref.candidate.referenceClass === 'ground'
                && best.ref.candidate.referenceClass !== 'ground')
            || (ref.candidate.referenceClass === best.ref.candidate.referenceClass
              && selection.variant.areaMm2 > best.selection.variant.areaMm2)))) {
        best = { ref, selection, ring };
      }
    }
    refs.push(best!.ref);
    sides.push({
      layerName,
      referenceLayer: best!.ref.referenceLayer,
      referenceNet: best!.ref.candidate.net,
      referenceClass: best!.ref.candidate.referenceClass,
      covered: best!.ring.coveragePct >= RETURN_PATH_WARN_COVERAGE_PCT,
      coveragePct: best!.ring.coveragePct,
      coveredSamples: best!.ring.coveredSamples,
      totalSamples: best!.ring.totalSamples,
      ringRadiusMm: best!.ring.ringRadiusMm,
      ringEstimated: best!.ring.ringEstimated,
    });
    if (best!.ring.ringEstimated) {
      addEstimated(
        result,
        'via return-path ring radius estimated '
        + `(${best!.ring.ringRadiusMm.toFixed(2)} mm; no parsed `
        + 'pad/antipad clearance, or radius capped)',
      );
    }
    applyReferenceCaveats(result, best!.ref, index, best!.selection);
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
    // Coverage is covered/total ring samples across both sides.
    const coveredSamples = sides.reduce(
      (sum, s) => sum + (s.coveredSamples ?? 0), 0,
    );
    const totalSamples = sides.reduce(
      (sum, s) => sum + (s.totalSamples ?? 0), 0,
    );
    result.coveragePct = totalSamples > 0
      ? (coveredSamples / totalSamples) * 100 : null;
    result.sampleCount = totalSamples > 0 ? totalSamples : null;
    result.severity = result.coveragePct !== null
      ? returnPathSeverityFor(result.coveragePct, 0) : 'info';
    // Power/ground via (existing classifier, no new regex): the via
    // IS the rail changing layers; a reference ring gap around it is
    // expected plane geometry, not a signal return discontinuity.
    // Info only — excluded from warning/severe counts and tint.
    // Reference transitions below still warn unchanged.
    const powerRailVia = classifyReferenceNet(netName) !== null;
    result.powerRailVia = powerRailVia;
    if (powerRailVia
      && (result.severity === 'warning' || result.severity === 'severe')) {
      result.diagnostics.push(
        `power-rail via on ${netName}: reference ring coverage `
        + `${result.coveragePct?.toFixed(1)}% `
        + `(${coveredSamples}/${totalSamples} samples) — info only, `
        + 'not counted as a signal return-path warning',
      );
      result.severity = 'info';
    }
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
    if (totalSamples > 0 && coveredSamples < totalSamples && !powerRailVia) {
      result.diagnostics.push(
        'via reference ring outside reference pour on at least one side '
        + `(${coveredSamples}/${totalSamples} ring samples covered)`,
      );
    }
  } else if (fromRef || toRef) {
    const only = (fromRef ?? toRef)!;
    result.powerRailVia = classifyReferenceNet(netName) !== null;
    result.sampleCount = sides.reduce(
      (sum, s) => sum + (s.totalSamples ?? 0), 0,
    ) || null;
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
    result.powerRailVia = classifyReferenceNet(netName) !== null;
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
