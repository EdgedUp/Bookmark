import type { ReworkPoint2D, ReworkSide } from './reworkData';
import { checkRouteObstacles, type ReworkObstacle } from './reworkRouting';
import { polylineLengthMm, projectPointToPolyline } from './reworkBondPoints';

/**
 * Phase 4 router clarity/safety helpers (pure, DOM-free):
 * deterministic collision-avoided endpoint labels with leader lines,
 * near-wire stake placement threshold, long-press delete-menu timing,
 * live length/clearance feedback for drag previews, and the undo/redo
 * keyboard mapping. Everything is board/mod agnostic.
 */

// ---------------------------------------------------------------------------
// Label layout
// ---------------------------------------------------------------------------

export interface RouterLabelInput {
  id: string;
  text: string;
  /** Anchor point in SVG viewBox units (the pin/marker the label names). */
  anchor: { x: number; y: number };
  /** Higher places first and wins the close spots (active mod > others). */
  priority: number;
  fontSize?: number;
}

export interface PlacedRouterLabel {
  id: string;
  text: string;
  anchor: { x: number; y: number };
  /** Label box top-left in SVG units. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** True when the box sits far enough from its anchor to need a leader line. */
  leader: boolean;
}

export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Monospace-ish text metrics matching the router's fontFamily="monospace". */
export function estimateLabelBox(text: string, fontSize = 8): { width: number; height: number } {
  return { width: Math.ceil(text.length * fontSize * 0.62) + 4, height: fontSize + 4 };
}

function overlapArea(a: LabelBox, b: LabelBox): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// Candidate centre offsets, nearest ring first, clockwise from upper-right
// (the historic fixed spot). Deterministic order = deterministic layout.
const LABEL_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1],
];
const LABEL_RADII = [10, 18, 27, 38, 52, 70, 92];

/**
 * Greedy deterministic label placement: labels place in priority order
 * (ties broken by id), each taking the candidate box with the least
 * overlap against already-placed labels and fixed obstacle boxes, then
 * least out-of-viewport area, then nearest to its anchor. With enough
 * room this yields zero overlaps; in a dense cluster it minimises them
 * and flags displaced labels for a leader line back to the anchor.
 */
export function layoutRouterLabels(
  labels: readonly RouterLabelInput[],
  viewport: { width: number; height: number },
  fixedBoxes: readonly LabelBox[] = [],
): PlacedRouterLabel[] {
  const ordered = [...labels].sort(
    (a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const placed: PlacedRouterLabel[] = [];
  const occupied: LabelBox[] = [...fixedBoxes];
  for (const label of ordered) {
    const { width, height } = estimateLabelBox(label.text, label.fontSize ?? 8);
    let best: { box: LabelBox; score: number } | null = null;
    for (const radius of LABEL_RADII) {
      for (const [dx, dy] of LABEL_DIRECTIONS) {
        const cx = label.anchor.x + dx * radius * (dx !== 0 && dy !== 0 ? 0.85 : 1) + (dx > 0 ? width / 2 : dx < 0 ? -width / 2 : 0);
        const cy = label.anchor.y + dy * radius * (dx !== 0 && dy !== 0 ? 0.85 : 1);
        const box: LabelBox = { x: cx - width / 2, y: cy - height / 2, width, height };
        let overlap = 0;
        for (const other of occupied) overlap += overlapArea(box, other);
        const outX = Math.max(0, -box.x) + Math.max(0, box.x + width - viewport.width);
        const outY = Math.max(0, -box.y) + Math.max(0, box.y + height - viewport.height);
        const outArea = outX * height + outY * width;
        // Overlap dominates, then leaving the viewport, then distance.
        const score = overlap * 1000 + outArea * 10 + radius;
        if (!best || score < best.score) best = { box, score };
        if (overlap === 0 && outArea === 0 && radius === LABEL_RADII[0]) break;
      }
      if (best && best.score <= radius + 1) break; // clean spot on this ring
    }
    const box = best!.box;
    const nearestEdgeDx = Math.max(box.x - label.anchor.x, 0, label.anchor.x - (box.x + width));
    const nearestEdgeDy = Math.max(box.y - label.anchor.y, 0, label.anchor.y - (box.y + height));
    placed.push({
      id: label.id,
      text: label.text,
      anchor: label.anchor,
      x: box.x,
      y: box.y,
      width,
      height,
      leader: Math.hypot(nearestEdgeDx, nearestEdgeDy) > 9,
    });
    occupied.push(box);
  }
  // Return in the caller's order so rendering keys stay stable.
  const byId = new Map(placed.map((p) => [p.id, p]));
  return labels.map((l) => byId.get(l.id)!).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Stake near-wire threshold
// ---------------------------------------------------------------------------

/** Screen-space grab distance for placing a stake, SVG units (~CSS px). */
export const STAKE_NEAR_WIRE_PX = 16;

/**
 * Near-wire threshold in board mm for a camera zoom (SVG units per mm):
 * a constant ~16 screen px, clamped so it never demands sub-mm precision
 * zoomed far in nor accepts a stake centimetres away zoomed far out.
 */
export function stakeNearWireThresholdMm(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 2;
  return Math.min(4, Math.max(0.6, STAKE_NEAR_WIRE_PX / zoom));
}

export interface StakePlacementVerdict {
  accept: boolean;
  distanceMm: number;
  thresholdMm: number;
  /** Projection of the click onto the wire (where the stake would land). */
  point: ReworkPoint2D | null;
  tMm: number | null;
}

/** Decide whether a Stake-mode click is close enough to the wire to place. */
export function evaluateStakePlacement(
  routePoints: readonly ReworkPoint2D[],
  clickMm: ReworkPoint2D,
  zoom: number,
): StakePlacementVerdict {
  const thresholdMm = stakeNearWireThresholdMm(zoom);
  const proj = projectPointToPolyline(routePoints, clickMm);
  if (!proj) {
    return { accept: false, distanceMm: Infinity, thresholdMm, point: null, tMm: null };
  }
  return {
    accept: proj.distanceMm <= thresholdMm,
    distanceMm: proj.distanceMm,
    thresholdMm,
    point: proj.point,
    tMm: proj.tMm,
  };
}

// ---------------------------------------------------------------------------
// Long-press (touch delete menu)
// ---------------------------------------------------------------------------

export const LONG_PRESS_MS = 500;
export const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

export interface LongPressSample {
  startMs: number;
  nowMs: number;
  start: { x: number; y: number };
  current: { x: number; y: number };
  /** Active pointers; a second finger (pinch) cancels the long-press. */
  pointerCount: number;
}

/** True once the press has held long enough without drifting or pinching. */
export function shouldFireLongPress(sample: LongPressSample): boolean {
  return (
    sample.pointerCount === 1 &&
    sample.nowMs - sample.startMs >= LONG_PRESS_MS &&
    !isLongPressCancelledByMove(sample.start, sample.current)
  );
}

export function isLongPressCancelledByMove(
  start: { x: number; y: number },
  current: { x: number; y: number },
  tolerancePx: number = LONG_PRESS_MOVE_TOLERANCE_PX,
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > tolerancePx;
}

// ---------------------------------------------------------------------------
// Live length + clearance feedback (drag previews included)
// ---------------------------------------------------------------------------

/** Minimum centreline distance between two segments, mm. */
export function segmentSegmentDistanceMm(
  a1: ReworkPoint2D,
  a2: ReworkPoint2D,
  b1: ReworkPoint2D,
  b2: ReworkPoint2D,
): number {
  const orient = (p: ReworkPoint2D, q: ReworkPoint2D, r: ReworkPoint2D) =>
    (q.xMm - p.xMm) * (r.yMm - p.yMm) - (q.yMm - p.yMm) * (r.xMm - p.xMm);
  const onSeg = (p: ReworkPoint2D, q: ReworkPoint2D, r: ReworkPoint2D) =>
    q.xMm >= Math.min(p.xMm, r.xMm) - 1e-9 && q.xMm <= Math.max(p.xMm, r.xMm) + 1e-9 &&
    q.yMm >= Math.min(p.yMm, r.yMm) - 1e-9 && q.yMm <= Math.max(p.yMm, r.yMm) + 1e-9;
  const d1 = orient(b1, b2, a1);
  const d2 = orient(b1, b2, a2);
  const d3 = orient(a1, a2, b1);
  const d4 = orient(a1, a2, b2);
  const crosses =
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  if (crosses || (d1 === 0 && onSeg(b1, a1, b2)) || (d2 === 0 && onSeg(b1, a2, b2)) ||
      (d3 === 0 && onSeg(a1, b1, a2)) || (d4 === 0 && onSeg(a1, b2, a2))) {
    return 0;
  }
  const pointSeg = (p: ReworkPoint2D, s: ReworkPoint2D, e: ReworkPoint2D) => {
    const dx = e.xMm - s.xMm;
    const dy = e.yMm - s.yMm;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.xMm - s.xMm) * dx + (p.yMm - s.yMm) * dy) / lenSq));
    return Math.hypot(p.xMm - (s.xMm + dx * t), p.yMm - (s.yMm + dy * t));
  };
  return Math.min(
    pointSeg(a1, b1, b2),
    pointSeg(a2, b1, b2),
    pointSeg(b1, a1, a2),
    pointSeg(b2, a1, a2),
  );
}

/** Minimum centreline clearance between two wire polylines, mm. */
export function polylineClearanceMm(
  a: readonly ReworkPoint2D[],
  b: readonly ReworkPoint2D[],
): number {
  let best = Infinity;
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      const d = segmentSegmentDistanceMm(a[i], a[i + 1], b[j], b[j + 1]);
      if (d < best) best = d;
      if (best === 0) return 0;
    }
  }
  return best;
}

export interface LiveRouteFeedback {
  /** Centreline length of the (possibly drag-preview) route, mm. */
  lengthMm: number;
  /** Obstacle labels the route currently crosses (existing check, reused). */
  obstacleHitLabels: string[];
  /** Nearest other wire on the same side, if any. */
  nearestOtherWire: { label: string; clearanceMm: number } | null;
  /** Human warnings: obstacle crossings + tight other-wire clearance. */
  warnings: string[];
}

export interface OtherWireRoute {
  label: string;
  points: readonly ReworkPoint2D[];
}

/**
 * Feedback for the route as it stands right now — during a bend/stake drag
 * the caller passes the preview polyline, so length and warnings track the
 * pointer instead of waiting for release. Obstacle clearance reuses
 * checkRouteObstacles (same logic as the panel/3D); other-wire clearance
 * is the minimum centreline distance to each same-side wire.
 */
export function computeLiveRouteFeedback(opts: {
  points: readonly ReworkPoint2D[];
  obstacles?: readonly ReworkObstacle[];
  side?: ReworkSide;
  otherWires?: readonly OtherWireRoute[];
  /** Warn when another wire comes closer than this centreline distance. */
  clearanceWarnMm?: number;
}): LiveRouteFeedback {
  const lengthMm = polylineLengthMm(opts.points);
  const hits = opts.obstacles?.length
    ? checkRouteObstacles(opts.points, opts.obstacles, opts.side)
    : [];
  const obstacleHitLabels = hits.map((h) => h.obstacle.label);
  let nearestOtherWire: LiveRouteFeedback['nearestOtherWire'] = null;
  for (const other of opts.otherWires ?? []) {
    if (other.points.length < 2) continue;
    const clearanceMm = polylineClearanceMm(opts.points, other.points);
    if (!nearestOtherWire || clearanceMm < nearestOtherWire.clearanceMm) {
      nearestOtherWire = { label: other.label, clearanceMm };
    }
  }
  const warnings: string[] = [];
  if (obstacleHitLabels.length > 0) {
    warnings.push(
      `crosses ${obstacleHitLabels.slice(0, 3).join(', ')}${obstacleHitLabels.length > 3 ? ` +${obstacleHitLabels.length - 3} more` : ''}`,
    );
  }
  const warnMm = opts.clearanceWarnMm ?? 1;
  if (nearestOtherWire && nearestOtherWire.clearanceMm < warnMm) {
    warnings.push(
      nearestOtherWire.clearanceMm === 0
        ? `crosses wire ${nearestOtherWire.label}`
        : `${nearestOtherWire.clearanceMm.toFixed(1)} mm from wire ${nearestOtherWire.label}`,
    );
  }
  return { lengthMm, obstacleHitLabels, nearestOtherWire, warnings };
}

// ---------------------------------------------------------------------------
// Undo/redo keyboard mapping
// ---------------------------------------------------------------------------

export type UndoRedoAction = 'undo' | 'redo';

/** Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo; else null. */
export function undoRedoActionForKey(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): UndoRedoAction | null {
  if (e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  const key = e.key.toLowerCase();
  if (key === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !e.shiftKey) return 'redo';
  return null;
}
