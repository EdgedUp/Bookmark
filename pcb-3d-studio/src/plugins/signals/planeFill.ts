/**
 * Plane-hop fill payload (pure, DOM/Three-free).
 *
 * A pour hop inside a plane-sized pour is distributed copper: there is
 * no single physical path between the entry and exit points, so the
 * overlay fills the connected pour polygon translucently instead of
 * drawing the solver's straight/BFS chord as if current followed it.
 * This module owns the plane-sized thresholds, the bounded polygon
 * payload plumbed from the copper graph to the overlay, and — when a
 * boundary-crossing cutout can split one ring into disconnected
 * islands — extraction of only the connected component containing the
 * hop, so a split plane never fills its disconnected half.
 */
import { pointInRing, segmentsIntersect } from '../../core/geometry/predicates';

export interface PlaneFillPoint { x: number; y: number }

/** Legend text shared by route/signal/snapshot surfaces. */
export const PLANE_HOP_LEGEND_LABEL =
  'plane hop — distributed copper, no single path';

/** Plane-sized threshold: net copper area at least this many mm² … */
export const PLANE_FILL_MIN_AREA_MM2 = 100;
/** … AND the smaller bbox dimension at least this many mm, so a long
 *  narrow pour (large area, ribbon-like) keeps its dashed ribbon. */
export const PLANE_FILL_MIN_BBOX_DIM_MM = 5;
/** Hard vertex budget for one fill payload (outer + cutout rings). */
export const PLANE_FILL_MAX_VERTICES = 4096;
/** Outer-ring vertex cap within the total budget. */
export const PLANE_FILL_MAX_OUTER_VERTICES = 1024;
/** Per-cutout-ring vertex cap within the total budget. */
export const PLANE_FILL_MAX_CUTOUT_VERTICES = 64;
/** Fill opacity: translucent so copper/components stay readable. */
export const PLANE_FILL_OPACITY = 0.25;
/** Raster cap for split-component extraction (cells, whole pour bbox). */
export const PLANE_FILL_COMPONENT_MAX_CELLS = 65_536;
/** Max split-component extractions per pour; further components keep
 *  the dashed ribbon (diagnostic) instead of re-rasterizing. */
export const PLANE_FILL_MAX_COMPONENTS_PER_POUR = 8;

/**
 * Bounded connected-pour polygon carried on a pour hop / route segment.
 * Optional and backwards-compatible: older producers omit it and the
 * overlay falls back to the capped dashed ribbon. `cutouts` are scoped
 * to this pour (layer-compatible, same StepRepeat instance) and fully
 * interior, so earcut-style triangulation can leave them unfilled.
 * Coordinates are board mm; `areaMm2` is net of cutouts (approximate
 * when `componentApproximated` — raster-extracted split component).
 */
export interface CopperPourPolygon {
  outer: PlaneFillPoint[];
  cutouts: PlaneFillPoint[][];
  layerName: string;
  netName: string;
  stepInstance?: string;
  areaMm2: number;
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number };
  /** Vertex caps dropped/sampled ring points (diagnostic surfaced). */
  truncated: boolean;
  /** Split-component boundary came from the bounded raster, not the
   *  exact ring (only when a boundary-crossing cutout splits the pour). */
  componentApproximated?: boolean;
}

export function ringAreaMm2(ring: readonly PlaneFillPoint[]): number {
  let shoelace = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    shoelace += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
  }
  return Math.abs(shoelace) / 2;
}

export function ringBbox(
  ring: readonly PlaneFillPoint[],
): CopperPourPolygon['bboxMm'] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pt of ring) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY };
}

/** Plane-sized = area AND min bbox dimension both clear thresholds. */
export function isPlaneSizedPour(
  areaMm2: number,
  bboxMm: CopperPourPolygon['bboxMm'],
): boolean {
  const minDim = Math.min(bboxMm.maxX - bboxMm.minX, bboxMm.maxY - bboxMm.minY);
  return areaMm2 >= PLANE_FILL_MIN_AREA_MM2
    && minDim >= PLANE_FILL_MIN_BBOX_DIM_MM;
}

export function pourPolygonVertexCount(poly: CopperPourPolygon): number {
  return poly.outer.length
    + poly.cutouts.reduce((sum, ring) => sum + ring.length, 0);
}

/** Stride-sample a ring to `cap` points (first point kept, ring order
 *  preserved). Returns the input copy untouched when already bounded. */
export function sampleRing(
  ring: readonly PlaneFillPoint[],
  cap: number,
): { points: PlaneFillPoint[]; truncated: boolean } {
  if (ring.length <= cap) {
    return { points: ring.map((p) => ({ x: p.x, y: p.y })), truncated: false };
  }
  const stride = ring.length / cap;
  const points: PlaneFillPoint[] = [];
  for (let i = 0; i < cap; i++) {
    const p = ring[Math.floor(i * stride)];
    points.push({ x: p.x, y: p.y });
  }
  return { points, truncated: true };
}

export interface ScopedCutout {
  points: readonly PlaneFillPoint[];
}

/**
 * Split scoped cutouts into interior holes (every vertex inside the
 * pour ring — safe earcut holes) and boundary-crossing cutouts (they
 * intersect the pour but are not interior, so they can split the ring
 * into disconnected islands and cannot be earcut holes). Cutouts that
 * do not touch the pour at all are dropped.
 */
export function classifyPourCutouts(
  outer: readonly PlaneFillPoint[],
  cutouts: readonly ScopedCutout[],
): { interior: PlaneFillPoint[][]; boundaryCrossing: PlaneFillPoint[][] } {
  const interior: PlaneFillPoint[][] = [];
  const boundaryCrossing: PlaneFillPoint[][] = [];
  const bbox = ringBbox(outer);
  for (const cut of cutouts) {
    const pts = cut.points;
    if (pts.length < 3) continue;
    const cb = ringBbox(pts);
    if (cb.maxX < bbox.minX || cb.minX > bbox.maxX
      || cb.maxY < bbox.minY || cb.minY > bbox.maxY) continue;
    if (pts.every((pt) => pointInRing(pt.x, pt.y, outer))) {
      interior.push(pts.map((p) => ({ x: p.x, y: p.y })));
      continue;
    }
    // Not interior: does it actually intersect the pour copper?
    const touches = pts.some((pt) => pointInRing(pt.x, pt.y, outer))
      || outer.some((pt) => pointInRing(pt.x, pt.y, pts))
      || ringEdgesIntersect(outer, pts);
    if (touches) boundaryCrossing.push(pts.map((p) => ({ x: p.x, y: p.y })));
  }
  return { interior, boundaryCrossing };
}

function ringEdgesIntersect(
  a: readonly PlaneFillPoint[],
  b: readonly PlaneFillPoint[],
): boolean {
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    for (let k = 0, l = b.length - 1; k < b.length; l = k++) {
      if (segmentsIntersect(
        { x1: a[j].x, y1: a[j].y, x2: a[i].x, y2: a[i].y },
        { x1: b[l].x, y1: b[l].y, x2: b[k].x, y2: b[k].y },
      )) return true;
    }
  }
  return false;
}

export interface PlaneFillBuildResult {
  polygon: CopperPourPolygon;
  diagnostics: string[];
}

/**
 * Build the bounded fill payload for one connected pour ring plus its
 * interior cutouts. Largest cutouts win the vertex budget; anything
 * sampled/dropped sets `truncated` and a diagnostic (never silent).
 */
export function buildPlaneFillPolygon(args: {
  outer: readonly PlaneFillPoint[];
  interiorCutouts: readonly (readonly PlaneFillPoint[])[];
  layerName: string;
  netName: string;
  stepInstance?: string;
  componentApproximated?: boolean;
  /** Net area override (raster component area); default ring-minus-holes. */
  areaMm2?: number;
}): PlaneFillBuildResult {
  const diagnostics: string[] = [];
  let truncated = false;
  const outerSample = sampleRing(args.outer, PLANE_FILL_MAX_OUTER_VERTICES);
  truncated = truncated || outerSample.truncated;
  let budget = PLANE_FILL_MAX_VERTICES - outerSample.points.length;
  const sortedCutouts = [...args.interiorCutouts]
    .filter((ring) => ring.length >= 3)
    .sort((a, b) => ringAreaMm2(b) - ringAreaMm2(a));
  const cutouts: PlaneFillPoint[][] = [];
  let droppedCutouts = 0;
  for (const ring of sortedCutouts) {
    if (budget < 3) { droppedCutouts++; continue; }
    const cap = Math.min(PLANE_FILL_MAX_CUTOUT_VERTICES, budget);
    const sampled = sampleRing(ring, cap);
    truncated = truncated || sampled.truncated;
    budget -= sampled.points.length;
    cutouts.push(sampled.points);
  }
  if (droppedCutouts > 0) truncated = true;
  const areaMm2 = args.areaMm2 ?? Math.max(
    0,
    ringAreaMm2(args.outer)
      - args.interiorCutouts.reduce((sum, ring) => sum + ringAreaMm2(ring), 0),
  );
  if (truncated) {
    diagnostics.push(
      `plane fill on ${args.layerName}: polygon truncated to `
      + `${outerSample.points.length + cutouts.reduce((s, r) => s + r.length, 0)} `
      + `vertices (cap ${PLANE_FILL_MAX_VERTICES})`
      + (droppedCutouts > 0 ? `; ${droppedCutouts} smallest cutout(s) omitted` : ''),
    );
  }
  return {
    polygon: {
      outer: outerSample.points,
      cutouts,
      layerName: args.layerName,
      netName: args.netName,
      ...(args.stepInstance ? { stepInstance: args.stepInstance } : {}),
      areaMm2,
      bboxMm: ringBbox(args.outer),
      truncated,
      ...(args.componentApproximated ? { componentApproximated: true } : {}),
    },
    diagnostics,
  };
}

/* ------------------------------------------- split-component extraction */

/** Scanline x-intervals of a ring at height y (even-odd crossings). */
function ringIntervalsAtY(
  ring: readonly PlaneFillPoint[],
  y: number,
): Array<[number, number]> {
  const xs: number[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
      xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
  }
  xs.sort((m, n) => m - n);
  const intervals: Array<[number, number]> = [];
  for (let i = 0; i + 1 < xs.length; i += 2) intervals.push([xs[i], xs[i + 1]]);
  return intervals;
}

/**
 * Extract only the connected copper component containing `seed` from a
 * pour ring minus ALL scoped cutouts (interior + boundary-crossing),
 * via a bounded raster flood fill + cell-union boundary tracing.
 * Returns null when the seed cannot be placed in walkable copper —
 * callers then fall back to the dashed ribbon rather than filling a
 * possibly-disconnected whole pour. Boundary accuracy is one raster
 * cell; the result is flagged `componentApproximated`.
 */
export function extractConnectedPourComponent(args: {
  outer: readonly PlaneFillPoint[];
  cutouts: readonly (readonly PlaneFillPoint[])[];
  seed: PlaneFillPoint;
  layerName: string;
  netName: string;
  stepInstance?: string;
}): PlaneFillBuildResult | null {
  const bbox = ringBbox(args.outer);
  const widthMm = bbox.maxX - bbox.minX;
  const heightMm = bbox.maxY - bbox.minY;
  if (!(widthMm > 0) || !(heightMm > 0)) return null;
  // Rectangular grid preserving aspect, total cells under the cap.
  const aspect = widthMm / heightMm;
  let cols = Math.max(8, Math.min(512,
    Math.round(Math.sqrt(PLANE_FILL_COMPONENT_MAX_CELLS * aspect))));
  let rows = Math.max(8, Math.min(512,
    Math.round(PLANE_FILL_COMPONENT_MAX_CELLS / cols)));
  while (cols * rows > PLANE_FILL_COMPONENT_MAX_CELLS) {
    if (cols > rows) cols--; else rows--;
  }
  const cellW = widthMm / cols;
  const cellH = heightMm / rows;
  const walkable = new Uint8Array(cols * rows);
  const cutoutBboxes = args.cutouts.map((ring) => ringBbox(ring));
  for (let row = 0; row < rows; row++) {
    const y = bbox.minY + (row + 0.5) * cellH;
    const pourIntervals = ringIntervalsAtY(args.outer, y);
    if (pourIntervals.length === 0) continue;
    const cutIntervals: Array<[number, number]> = [];
    args.cutouts.forEach((ring, idx) => {
      const cb = cutoutBboxes[idx];
      if (y < cb.minY || y > cb.maxY) return;
      for (const iv of ringIntervalsAtY(ring, y)) cutIntervals.push(iv);
    });
    for (let col = 0; col < cols; col++) {
      const x = bbox.minX + (col + 0.5) * cellW;
      if (!pourIntervals.some(([a, b]) => x >= a && x <= b)) continue;
      if (cutIntervals.some(([a, b]) => x >= a && x <= b)) continue;
      walkable[row * cols + col] = 1;
    }
  }
  // Seed cell: nearest walkable cell within a small search radius.
  const seedCol = Math.floor((args.seed.x - bbox.minX) / cellW);
  const seedRow = Math.floor((args.seed.y - bbox.minY) / cellH);
  let start = -1;
  for (let radius = 0; radius <= 4 && start < 0; radius++) {
    for (let dr = -radius; dr <= radius && start < 0; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const r = seedRow + dr;
        const c = seedCol + dc;
        if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
        if (walkable[r * cols + c]) { start = r * cols + c; break; }
      }
    }
  }
  if (start < 0) return null;
  const flooded = new Uint8Array(cols * rows);
  const queue = [start];
  flooded[start] = 1;
  let floodedCount = 0;
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head];
    floodedCount++;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const neighbours = [
      r > 0 ? idx - cols : -1,
      r + 1 < rows ? idx + cols : -1,
      c > 0 ? idx - 1 : -1,
      c + 1 < cols ? idx + 1 : -1,
    ];
    for (const n of neighbours) {
      if (n >= 0 && walkable[n] && !flooded[n]) {
        flooded[n] = 1;
        queue.push(n);
      }
    }
  }
  // Cell-union boundary: directed edges with flooded copper on the
  // left (CCW outer loops, CW hole loops in board XY, y up).
  interface Edge { from: string; to: string; fx: number; fy: number; tx: number; ty: number }
  const edgesByFrom = new Map<string, Edge[]>();
  const key = (gx: number, gy: number) => `${gx},${gy}`;
  const addEdge = (fx: number, fy: number, tx: number, ty: number) => {
    const edge: Edge = { from: key(fx, fy), to: key(tx, ty), fx, fy, tx, ty };
    const arr = edgesByFrom.get(edge.from) ?? [];
    arr.push(edge);
    edgesByFrom.set(edge.from, arr);
  };
  const isFlooded = (r: number, c: number) =>
    r >= 0 && r < rows && c >= 0 && c < cols && flooded[r * cols + c] === 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isFlooded(r, c)) continue;
      // Grid coords: x right, y up; row 0 is the bottom (minY).
      if (!isFlooded(r - 1, c)) addEdge(c, r, c + 1, r);         // bottom, east
      if (!isFlooded(r, c + 1)) addEdge(c + 1, r, c + 1, r + 1); // right, north
      if (!isFlooded(r + 1, c)) addEdge(c + 1, r + 1, c, r + 1); // top, west
      if (!isFlooded(r, c - 1)) addEdge(c, r + 1, c, r);         // left, south
    }
  }
  const used = new Set<Edge>();
  const loops: PlaneFillPoint[][] = [];
  for (const edges of edgesByFrom.values()) {
    for (const first of edges) {
      if (used.has(first)) continue;
      const loop: PlaneFillPoint[] = [];
      let edge: Edge | undefined = first;
      let guard = 0;
      while (edge && !used.has(edge) && guard++ < cols * rows * 4) {
        used.add(edge);
        loop.push({
          x: bbox.minX + edge.fx * cellW,
          y: bbox.minY + edge.fy * cellH,
        });
        const candidates: Edge[] = (edgesByFrom.get(edge.to) ?? [])
          .filter((e: Edge) => !used.has(e));
        if (candidates.length === 0) break;
        // At pinch vertices prefer the sharpest right turn so lobes
        // stay separate loops instead of one self-touching figure.
        const dx = edge.tx - edge.fx;
        const dy = edge.ty - edge.fy;
        candidates.sort((a: Edge, b: Edge) => {
          const turn = (e: Edge) => {
            const ex = e.tx - e.fx;
            const ey = e.ty - e.fy;
            // cross > 0 = left turn; prefer right (cross < 0), then straight.
            return dx * ey - dy * ex;
          };
          return turn(a) - turn(b);
        });
        const nextEdge: Edge = candidates[0];
        edge = nextEdge;
        // Loop closed when we return to the start vertex: the next
        // edge belongs to another loop (or is `first`, already used).
        if (nextEdge.from === first.from && loop.length >= 3) break;
      }
      if (loop.length >= 3) loops.push(simplifyCollinear(loop));
    }
  }
  if (loops.length === 0) return null;
  const signedArea = (ring: readonly PlaneFillPoint[]): number => {
    let sum = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      sum += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
    }
    return sum / 2;
  };
  const outers = loops.filter((ring) => signedArea(ring) > 0);
  const holes = loops.filter((ring) => signedArea(ring) < 0);
  if (outers.length === 0) return null;
  // Outer loop containing the seed wins; else the largest.
  const outer = outers.find((ring) => pointInRing(args.seed.x, args.seed.y, ring))
    ?? [...outers].sort((a, b) => ringAreaMm2(b) - ringAreaMm2(a))[0];
  const innerHoles = holes.filter((ring) =>
    ring.length >= 3 && pointInRing(ring[0].x, ring[0].y, outer));
  const cellMm = Math.max(cellW, cellH);
  const result = buildPlaneFillPolygon({
    outer,
    interiorCutouts: innerHoles,
    layerName: args.layerName,
    netName: args.netName,
    stepInstance: args.stepInstance,
    componentApproximated: true,
    areaMm2: floodedCount * cellW * cellH,
  });
  result.diagnostics.push(
    `plane fill on ${args.layerName}: split pour — filled connected `
    + `component only (boundary approximated at ${cellMm.toFixed(3)} mm raster)`,
  );
  if (outers.length > 1) {
    result.diagnostics.push(
      `plane fill on ${args.layerName}: component boundary has `
      + `${outers.length} outer loops (pinch point); filled the loop `
      + 'containing the hop entry',
    );
  }
  return result;
}

function simplifyCollinear(
  ring: readonly PlaneFillPoint[],
): PlaneFillPoint[] {
  if (ring.length < 4) return ring.map((p) => ({ ...p }));
  const out: PlaneFillPoint[] = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i + ring.length - 1) % ring.length];
    const cur = ring[i];
    const next = ring[(i + 1) % ring.length];
    const cross = (cur.x - prev.x) * (next.y - cur.y)
      - (cur.y - prev.y) * (next.x - cur.x);
    if (Math.abs(cross) > 1e-12) out.push({ x: cur.x, y: cur.y });
  }
  return out.length >= 3 ? out : ring.map((p) => ({ ...p }));
}
