import type { ReworkBondKind, ReworkBondPoint, ReworkPoint2D, ReworkSide } from './reworkData';

/**
 * Arc-length staking math (Phase 3).
 *
 * A custom bond point stores xMm/yMm (board position, for every existing
 * consumer: 2D router, 3D overlay, traveler) plus tMm, its distance along
 * the wire polyline (A -> waypoints -> B, via inserted by buildReworkRoute)
 * measured from A. tMm is the durable identity of a stake: when bends move,
 * are added or deleted, the stake is reprojected at the same arc length on
 * the new polyline (clamped to the new total), so stakes ride the wire
 * instead of being stranded at stale board coordinates. Legacy points that
 * only carry x/y are migrated on the first reproject by projecting them to
 * the nearest segment of the new polyline, which also stamps their tMm.
 */

const round2 = (n: number) => Number(n.toFixed(2));
const EPS = 1e-9;

export interface PolylineProjection {
  /** Nearest point on the polyline. */
  point: ReworkPoint2D;
  /** Arc length from the first polyline point to `point`, mm. */
  tMm: number;
  /** Perpendicular distance from the query point to the polyline, mm. */
  distanceMm: number;
  segmentIndex: number;
  /** 0..1 position within the segment. */
  segmentT: number;
  totalMm: number;
}

export function polylineLengthMm(points: readonly ReworkPoint2D[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    total += Math.hypot(points[i + 1].xMm - points[i].xMm, points[i + 1].yMm - points[i].yMm);
  }
  return total;
}

/** Nearest point on a polyline (clamped to segment endpoints). */
export function projectPointToPolyline(
  points: readonly ReworkPoint2D[],
  pt: ReworkPoint2D,
): PolylineProjection | null {
  if (points.length === 0) return null;
  const totalMm = polylineLengthMm(points);
  if (points.length === 1) {
    return {
      point: { ...points[0] },
      tMm: 0,
      distanceMm: Math.hypot(pt.xMm - points[0].xMm, pt.yMm - points[0].yMm),
      segmentIndex: 0,
      segmentT: 0,
      totalMm,
    };
  }
  let best: PolylineProjection | null = null;
  let accum = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.xMm - a.xMm;
    const dy = b.yMm - a.yMm;
    const lenSq = dx * dx + dy * dy;
    const segLen = Math.sqrt(lenSq);
    const segT = lenSq <= EPS
      ? 0
      : Math.max(0, Math.min(1, ((pt.xMm - a.xMm) * dx + (pt.yMm - a.yMm) * dy) / lenSq));
    const proj = { xMm: a.xMm + dx * segT, yMm: a.yMm + dy * segT };
    const distanceMm = Math.hypot(pt.xMm - proj.xMm, pt.yMm - proj.yMm);
    if (!best || distanceMm < best.distanceMm - EPS) {
      best = {
        point: proj,
        tMm: accum + segLen * segT,
        distanceMm,
        segmentIndex: i,
        segmentT: segT,
        totalMm,
      };
    }
    accum += segLen;
  }
  return best;
}

export interface ArcLengthPoint {
  point: ReworkPoint2D;
  /** Clamped arc length actually used. */
  tMm: number;
  totalMm: number;
  segmentIndex: number;
}

/** Point at arc length tMm from the first polyline point (clamped). */
export function pointAtArcLength(
  points: readonly ReworkPoint2D[],
  tMm: number,
): ArcLengthPoint | null {
  if (points.length === 0) return null;
  const totalMm = polylineLengthMm(points);
  const t = Math.max(0, Math.min(totalMm, Number.isFinite(tMm) ? tMm : 0));
  if (points.length === 1 || totalMm <= EPS) {
    return { point: { ...points[0] }, tMm: 0, totalMm, segmentIndex: 0 };
  }
  let accum = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
    if (segLen <= EPS) continue;
    if (t <= accum + segLen || i === points.length - 2) {
      const segT = Math.max(0, Math.min(1, (t - accum) / segLen));
      return {
        point: { xMm: a.xMm + (b.xMm - a.xMm) * segT, yMm: a.yMm + (b.yMm - a.yMm) * segT },
        tMm: t,
        totalMm,
        segmentIndex: i,
      };
    }
    accum += segLen;
  }
  return { point: { ...points[points.length - 1] }, tMm: totalMm, totalMm, segmentIndex: points.length - 2 };
}

export function bondPointAtArcLength(
  points: readonly ReworkPoint2D[],
  tMm: number,
  kind: ReworkBondKind = 'staking',
): ReworkBondPoint | null {
  const at = pointAtArcLength(points, tMm);
  if (!at) return null;
  return { xMm: round2(at.point.xMm), yMm: round2(at.point.yMm), kind, tMm: round2(at.tMm) };
}

/** Bond point for a board-space click, snapped onto the wire. */
export function bondPointFromProjection(
  points: readonly ReworkPoint2D[],
  pt: ReworkPoint2D,
  kind: ReworkBondKind = 'staking',
): ReworkBondPoint | null {
  const proj = projectPointToPolyline(points, pt);
  if (!proj) return null;
  return { xMm: round2(proj.point.xMm), yMm: round2(proj.point.yMm), kind, tMm: round2(proj.tMm) };
}

/**
 * Reproject stakes onto a changed polyline. Points with tMm keep their arc
 * length (clamped to the new total); legacy x/y-only points snap to the
 * nearest segment and gain a tMm (migration). Kind is preserved.
 */
export function reprojectBondPoints(
  points: readonly ReworkPoint2D[],
  bondPoints: readonly ReworkBondPoint[],
): ReworkBondPoint[] {
  // Legacy/imported points may omit kind; they are staking points.
  if (points.length === 0) return bondPoints.map((bp) => ({ ...bp, kind: bp.kind ?? 'staking' }));
  return bondPoints.map((bp) => {
    const kind = bp.kind ?? 'staking';
    if (typeof bp.tMm === 'number' && Number.isFinite(bp.tMm) && bp.tMm >= 0) {
      return bondPointAtArcLength(points, bp.tMm, kind) ?? { ...bp, kind };
    }
    return bondPointFromProjection(points, bp, kind) ?? { ...bp, kind };
  });
}

/** Effective arc length of a stake (legacy points are projected). */
export function bondPointTMm(points: readonly ReworkPoint2D[], bp: ReworkBondPoint): number {
  if (typeof bp.tMm === 'number' && Number.isFinite(bp.tMm) && bp.tMm >= 0) {
    return Math.min(bp.tMm, polylineLengthMm(points));
  }
  return projectPointToPolyline(points, bp)?.tMm ?? 0;
}

/**
 * Convert the auto-spaced points into custom stakes (stamped with tMm).
 * UX decision: the first custom stake seeds from the auto set instead of
 * replacing it, so existing stakes never vanish when the user adds one.
 */
export function seedBondPointsFromAuto(
  points: readonly ReworkPoint2D[],
  autoPoints: readonly ReworkPoint2D[],
): ReworkBondPoint[] {
  return autoPoints
    .map((p) => bondPointFromProjection(points, p, 'staking'))
    .filter((bp): bp is ReworkBondPoint => bp !== null);
}

export const DUPLICATE_STAKE_MIN_GAP_MM = 1;

/** User-facing explanation when the 1 mm duplicate-stake guard rejects an add. */
export function duplicateStakeHint(existingTMm: number): string {
  return `Stake not added — within ${DUPLICATE_STAKE_MIN_GAP_MM} mm of the existing stake at ${existingTMm.toFixed(1)} mm along the wire. Place it at least ${DUPLICATE_STAKE_MIN_GAP_MM} mm away to add another.`;
}

export interface AddBondPointResult {
  points: ReworkBondPoint[];
  added: boolean;
  /** Arc length of the stake the new one duplicated, when rejected. */
  duplicateOfTMm: number | null;
  /** Hint to surface to the user when rejected, else null. */
  hint: string | null;
}

/**
 * Add a stake, seeding from the auto set first when no custom stakes exist.
 * A new stake within 1 mm (arc length) of a seeded/existing one is treated
 * as grabbing that stake: the seeded set is returned unchanged and the
 * verdict carries a hint so callers can tell the user why nothing was added
 * (instead of silently swallowing the click or claiming success).
 */
export function addBondPointSeededWithVerdict(
  points: readonly ReworkPoint2D[],
  existingCustom: readonly ReworkBondPoint[] | undefined,
  autoPoints: readonly ReworkPoint2D[],
  next: ReworkBondPoint,
): AddBondPointResult {
  const base = existingCustom && existingCustom.length > 0
    ? reprojectBondPoints(points, existingCustom)
    : seedBondPointsFromAuto(points, autoPoints);
  const nextT = bondPointTMm(points, next);
  const duplicate = base.find(
    (bp) => Math.abs(bondPointTMm(points, bp) - nextT) < DUPLICATE_STAKE_MIN_GAP_MM,
  );
  if (duplicate) {
    const duplicateOfTMm = bondPointTMm(points, duplicate);
    return { points: base, added: false, duplicateOfTMm, hint: duplicateStakeHint(duplicateOfTMm) };
  }
  return {
    points: [...base, { ...next, kind: next.kind ?? 'staking', tMm: round2(nextT) }],
    added: true,
    duplicateOfTMm: null,
    hint: null,
  };
}

export function addBondPointSeeded(
  points: readonly ReworkPoint2D[],
  existingCustom: readonly ReworkBondPoint[] | undefined,
  autoPoints: readonly ReworkPoint2D[],
  next: ReworkBondPoint,
): ReworkBondPoint[] {
  return addBondPointSeededWithVerdict(points, existingCustom, autoPoints, next).points;
}

/**
 * Evenly spaced interior stakes so every gap (A->first, between, last->B)
 * is <= spacingMm. A wire no longer than the spacing gets one midpoint
 * stake. Replaces the custom set (undoable at the call site).
 */
export function autoStakePoints(
  points: readonly ReworkPoint2D[],
  spacingMm: number,
  kind: ReworkBondKind = 'staking',
): ReworkBondPoint[] {
  const total = polylineLengthMm(points);
  if (total <= EPS || !Number.isFinite(spacingMm) || spacingMm <= 0) return [];
  const segments = Math.max(2, Math.ceil(total / spacingMm));
  const out: ReworkBondPoint[] = [];
  for (let i = 1; i < segments; i += 1) {
    const bp = bondPointAtArcLength(points, (total * i) / segments, kind);
    if (bp) out.push(bp);
  }
  return out;
}

export interface BondSpacingEntry {
  /** Index into the caller's bond-point array. */
  index: number;
  bp: ReworkBondPoint;
  tMm: number;
  side: ReworkSide;
  /** Gap from the previous stake (or A) to this one. */
  gapFromPrevMm: number;
  gapExceeds: boolean;
}

export interface BondSpacingGap {
  fromLabel: string;
  toLabel: string;
  fromTMm: number;
  toTMm: number;
  gapMm: number;
  exceeds: boolean;
}

export interface BondSpacingAnalysis {
  totalMm: number;
  maxSpacingMm: number;
  /** Stakes sorted by arc length. */
  entries: BondSpacingEntry[];
  /** All gaps including both endpoints (A and B). */
  gaps: BondSpacingGap[];
  hasViolation: boolean;
}

/** Board side a stake sits on, from the route's per-segment sides. */
export function sideAtArcLength(
  points: readonly ReworkPoint2D[],
  segmentSides: readonly ReworkSide[],
  tMm: number,
  fallback: ReworkSide = 'TOP',
): ReworkSide {
  const at = pointAtArcLength(points, tMm);
  if (!at) return fallback;
  return segmentSides[at.segmentIndex] ?? segmentSides[segmentSides.length - 1] ?? fallback;
}

export function analyzeBondSpacing(
  points: readonly ReworkPoint2D[],
  bondPoints: readonly ReworkBondPoint[],
  maxSpacingMm: number,
  segmentSides: readonly ReworkSide[] = [],
  fallbackSide: ReworkSide = 'TOP',
): BondSpacingAnalysis {
  const totalMm = polylineLengthMm(points);
  const max = Number.isFinite(maxSpacingMm) && maxSpacingMm > 0 ? maxSpacingMm : 25;
  const sorted = bondPoints
    .map((bp, index) => ({ bp, index, tMm: bondPointTMm(points, bp) }))
    .sort((a, b) => a.tMm - b.tMm);
  const entries: BondSpacingEntry[] = [];
  const gaps: BondSpacingGap[] = [];
  let prevT = 0;
  let prevLabel = 'A';
  sorted.forEach((entry, i) => {
    const gap = entry.tMm - prevT;
    const exceeds = gap > max + EPS;
    entries.push({
      index: entry.index,
      bp: entry.bp,
      tMm: entry.tMm,
      side: sideAtArcLength(points, segmentSides, entry.tMm, fallbackSide),
      gapFromPrevMm: gap,
      gapExceeds: exceeds,
    });
    gaps.push({ fromLabel: prevLabel, toLabel: `S${i + 1}`, fromTMm: prevT, toTMm: entry.tMm, gapMm: gap, exceeds });
    prevT = entry.tMm;
    prevLabel = `S${i + 1}`;
  });
  const tailGap = totalMm - prevT;
  gaps.push({
    fromLabel: prevLabel,
    toLabel: 'B',
    fromTMm: prevT,
    toTMm: totalMm,
    gapMm: tailGap,
    exceeds: tailGap > max + EPS,
  });
  return { totalMm, maxSpacingMm: max, entries, gaps, hasViolation: gaps.some((g) => g.exceeds) };
}

/**
 * Mirror stakes for an A<->B swap (with waypoints reversed, the physical
 * wire is unchanged): same board spots, t measured from the new A.
 */
export function mirrorBondPoints(
  points: readonly ReworkPoint2D[],
  bondPoints: readonly ReworkBondPoint[],
): ReworkBondPoint[] {
  const total = polylineLengthMm(points);
  return bondPoints.map((bp) => ({ ...bp, kind: bp.kind ?? 'staking', tMm: round2(total - bondPointTMm(points, bp)) }));
}
