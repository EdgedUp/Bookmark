/**
 * Exact 2D computational geometry predicates for DRC, rework routing,
 * shorts/clearance detection, and copper polygon-with-holes analysis.
 *
 * Pure TypeScript, zero DOM dependencies, deterministic floating-point math.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface Segment2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Capsule2D extends Segment2D {
  /** Half-width (radius) of the trace/wire capsule. */
  radius: number;
}

export interface PolygonWithHoles {
  outer: readonly Vec2[];
  holes?: ReadonlyArray<readonly Vec2[]>;
}

const EPS = 1e-12;

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= EPS) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return (
    px >= Math.min(ax, bx) - EPS &&
    px <= Math.max(ax, bx) + EPS &&
    py >= Math.min(ay, by) - EPS &&
    py <= Math.max(ay, by) + EPS
  );
}

/**
 * Computes exact intersection point of two non-collinear segments, or null.
 * Returns parameter `t` along segment A and `u` along segment B in [0, 1].
 */
export function segmentIntersection(
  a: Segment2D,
  b: Segment2D,
): { x: number; y: number; t: number; u: number } | null {
  const rX = a.x2 - a.x1;
  const rY = a.y2 - a.y1;
  const sX = b.x2 - b.x1;
  const sY = b.y2 - b.y1;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) <= EPS) return null;
  const qpX = b.x1 - a.x1;
  const qpY = b.y1 - a.y1;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  const tc = Math.max(0, Math.min(1, t));
  const uc = Math.max(0, Math.min(1, u));
  return { x: a.x1 + tc * rX, y: a.y1 + tc * rY, t: tc, u: uc };
}

export function segmentsIntersect(a: Segment2D, b: Segment2D): boolean {
  const o1 = orient(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1);
  const o2 = orient(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2);
  const o3 = orient(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1);
  const o4 = orient(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2);
  if (((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
      ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))) {
    return true;
  }
  if (Math.abs(o1) <= EPS && onSegment(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1)) return true;
  if (Math.abs(o2) <= EPS && onSegment(a.x1, a.y1, a.x2, a.y2, b.x2, b.y2)) return true;
  if (Math.abs(o3) <= EPS && onSegment(b.x1, b.y1, b.x2, b.y2, a.x1, a.y1)) return true;
  if (Math.abs(o4) <= EPS && onSegment(b.x1, b.y1, b.x2, b.y2, a.x2, a.y2)) return true;
  return false;
}

export function segmentToSegmentDistance(a: Segment2D, b: Segment2D): number {
  if (segmentsIntersect(a, b)) return 0;
  return Math.min(
    pointToSegmentDistance(a.x1, a.y1, b.x1, b.y1, b.x2, b.y2),
    pointToSegmentDistance(a.x2, a.y2, b.x1, b.y1, b.x2, b.y2),
    pointToSegmentDistance(b.x1, b.y1, a.x1, a.y1, a.x2, a.y2),
    pointToSegmentDistance(b.x2, b.y2, a.x1, a.y1, a.x2, a.y2),
  );
}

/** Exact edge-to-edge clearance between two width-aware capsules (negative = overlap). */
export function capsuleClearance(a: Capsule2D, b: Capsule2D): number {
  return segmentToSegmentDistance(a, b) - a.radius - b.radius;
}

/** Ray-casting point-in-ring test (returns false for rings with < 3 points). */
export function pointInRing(px: number, py: number, ring: readonly Vec2[]): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersects = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Exact point-in-polygon respecting cutout holes (antipads / islands). */
export function pointInPolygonWithHoles(px: number, py: number, poly: PolygonWithHoles): boolean {
  if (!pointInRing(px, py, poly.outer)) return false;
  if (poly.holes) {
    for (const hole of poly.holes) {
      if (pointInRing(px, py, hole)) return false;
    }
  }
  return true;
}

/** Minimum unsigned distance from point to any outer or hole boundary edge. */
export function pointToPolygonBoundaryDistance(px: number, py: number, poly: PolygonWithHoles): number {
  let minD = Infinity;
  const scan = (ring: readonly Vec2[]) => {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const d = pointToSegmentDistance(px, py, ring[j].x, ring[j].y, ring[i].x, ring[i].y);
      if (d < minD) minD = d;
    }
  };
  scan(poly.outer);
  if (poly.holes) {
    for (const hole of poly.holes) scan(hole);
  }
  return minD;
}

/** Exact signed annular ring width (padRadius - drillRadius). */
export function computeAnnularRingMm(padDiameterMm: number, drillDiameterMm: number): number {
  return (padDiameterMm - drillDiameterMm) / 2;
}
