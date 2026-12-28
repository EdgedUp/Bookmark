/**
 * Shared arc-trace expansion: an arc segment becomes a polyline of
 * straight chord segments (angular step pi/48, capped at 64 chords).
 * Extracted verbatim from the DRC engine's local `expandSegment` so DRC
 * clearance checks and the copper path graph measure arcs identically.
 * Pure TypeScript, no DOM/Three dependencies.
 */

export interface ArcSegmentLike {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthMm: number;
  isArc: boolean;
  centerX?: number;
  centerY?: number;
  clockwise?: boolean;
}

/**
 * Expand one trace segment into straight sub-segments. Non-arc segments
 * (and arcs without a usable centre) pass through unchanged as a
 * single-element array. Chord endpoints lie on the arc circle; the final
 * chord ends exactly at (x2, y2). Each chord's `lengthMm` is its chord
 * length, so the summed length is the DRC arc length (chord sum, not the
 * true arc length).
 */
export function expandArcSegment<T extends ArcSegmentLike>(seg: T): T[] {
  if (!seg.isArc || seg.centerX === undefined || seg.centerY === undefined) return [seg];
  const cx = seg.centerX;
  const cy = seg.centerY;
  const r = Math.hypot(seg.x1 - cx, seg.y1 - cy);
  if (r <= 1e-6) return [seg];
  const a1 = Math.atan2(seg.y1 - cy, seg.x1 - cx);
  const a2 = Math.atan2(seg.y2 - cy, seg.x2 - cx);
  let delta = seg.clockwise ? a1 - a2 : a2 - a1;
  while (delta < 0) delta += Math.PI * 2;
  while (delta > Math.PI * 2) delta -= Math.PI * 2;
  const steps = Math.max(2, Math.min(64, Math.ceil(delta / (Math.PI / 48))));
  const out: T[] = [];
  let px = seg.x1;
  let py = seg.y1;
  for (let s = 1; s <= steps; s++) {
    const ang = seg.clockwise ? a1 - (delta * s) / steps : a1 + (delta * s) / steps;
    const nx = s === steps ? seg.x2 : cx + r * Math.cos(ang);
    const ny = s === steps ? seg.y2 : cy + r * Math.sin(ang);
    out.push({ ...seg, x1: px, y1: py, x2: nx, y2: ny, lengthMm: Math.hypot(nx - px, ny - py), isArc: false });
    px = nx;
    py = ny;
  }
  return out;
}
