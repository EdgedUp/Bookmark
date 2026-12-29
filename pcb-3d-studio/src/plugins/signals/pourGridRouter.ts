/**
 * Dense-pour grid router: last-resort connectivity between pour
 * attachment groups that straight-line hops (pairwise / sliding-window
 * + cutout-vertex waypoints) could not join, e.g. a plane pour with
 * hundreds of vias and anti-pads where the waypoint cap is exhausted
 * before the peripheral anti-pads are reached. Pure TypeScript, no
 * DOM/Three/worker APIs; the grid is discarded after the call (the
 * resulting pour edges live in the copper topology cache, so no
 * persisted-schema change is needed).
 *
 * Method: rasterize the pour bounding box (rectangular grid, aspect
 * preserved) and BFS (4-connected, no diagonals) over conservatively
 * walkable cells. A cell is walkable only when its centre and inset
 * corners (inset by a quarter cell) lie inside the pour ring and the
 * inset rectangle does not intersect any cutout interior (erosion, so
 * a walkable cell guarantees a copper corridor, not just a point).
 * Multi-source BFS seeds every attachment group at once; frontier
 * meetings between different groups emit a path (attachment -> snapped
 * cell centres -> attachment), union the groups, and BFS continues
 * until one group remains or the frontier is exhausted. Emitted
 * polylines are collinear-compressed, then greedily simplified by
 * line-of-sight; every emitted straight sub-segment is verified to
 * stay inside the pour ring and to not cross a cutout. BFS step
 * segments are verified the same way before traversal, so even the
 * un-simplified fallback polyline is segment-valid.
 *
 * Bounds (all constants below): at most {@link POUR_GRID_MAX_CELLS}
 * cells per pass, at most {@link POUR_GRID_MAX_PASSES} coarse-to-fine
 * passes (coarse whole-pour, finest grid over the unjoined-component
 * bounding box expanded by a margin, then finest whole-pour when the
 * refined region was smaller than the pour), and a wall-clock budget
 * checked inside the rasterize/BFS loops. Attachment snapping is
 * limited to one cell and {@link POUR_GRID_SNAP_MAX_MM} mm, with the
 * snap segment itself verified; an attachment that cannot snap, or a
 * channel narrower than the grid can resolve, stays disconnected and
 * is reported as a grid-resolution diagnostic instead of being
 * force-joined.
 *
 * Worst case, 373x250 mm pour with 446 vias/anti-pads: finest cell
 * ~0.597 mm on a 625x419 grid (261,875 cells, under the cap); the
 * coarse pass is skipped at this size (its snap radius would reject
 * most attachments), so the refined-region and finest whole-pour
 * passes process ~520k cells in total (~590k when a coarse pass does
 * run on a smaller pour). Transient memory
 * per pass is ~15 bytes/cell of typed arrays (walkable + two edge
 * validity maps + boundary map + parent/source/queue Int32 arrays),
 * i.e. under ~6 MB at the cap, plus the cutout/pour-edge spatial
 * indexes; everything is freed on return. Rasterization is scanline
 * (O(rows x pour edges) + O(cells x row-local cutouts) via the spatial
 * index), BFS is O(cells); measured ~0.3 s on the synthetic
 * 373x250 mm / 446-anti-pad full-split fixture in
 * pourGridRouter.test.ts, well under the 2 s budget, which hard-caps
 * pathological rings/cutout counts regardless.
 */
import { pointInRing } from '../../core/geometry/predicates';
import { SpatialIndex } from '../../core/spatialIndex';
import {
  distPointToRingBoundary, segIntersectT,
} from '../connectivity/connectivityGeometry';

/** Hard cap on grid cells per pass (rectangular pour bbox, not square). */
export const POUR_GRID_MAX_CELLS = 262_144;
/** Coarse whole-pour -> refined region -> finest whole-pour. */
export const POUR_GRID_MAX_PASSES = 3;
/** Wall-clock budget for all passes of one pour. */
export const POUR_GRID_TIME_BUDGET_MS = 2_000;
/** Attachment snap limit: at most one cell and at most this many mm. */
export const POUR_GRID_SNAP_MAX_MM = 0.5;
/** Finest cell floor: tiny pours do not need sub-0.05 mm rasterization. */
export const POUR_GRID_MIN_CELL_MM = 0.05;
/** Inset-corner offset as a fraction of the cell size (erosion). */
const INSET_FRACTION = 0.25;
/** Cap on line-of-sight segment checks per emitted path. */
const LOS_CHECK_CAP = 4_096;
const EPS = 1e-9;

export interface PourGridPolygon {
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PourGridAttachment {
  x: number;
  y: number;
  /** Initial union-find group id (attachments sharing it are joined). */
  group: number;
}

export interface PourGridPath {
  /** Indices into the attachments array passed to {@link routePourGrid}. */
  fromIndex: number;
  toIndex: number;
  /** Simplified polyline, attachment point to attachment point. */
  points: Array<{ x: number; y: number }>;
  /** Segment count before line-of-sight simplification. */
  rawSegments: number;
  simplifiedSegments: number;
}

export interface PourGridResult {
  paths: PourGridPath[];
  /** Human-readable, layer/net-free (caller prefixes context). */
  diagnostics: string[];
  initialGroups: number;
  remainingGroups: number;
  /** Cell size (mm, larger axis) of the last pass run; 0 if none ran. */
  cellMm: number;
  passes: number;
  /** Largest grid (cells) built by any pass; never exceeds the cap. */
  maxCellsUsed: number;
  /** simplified/raw segment ratio over all paths; 1 when no paths. */
  simplificationRatio: number;
  /** Attachments in still-unjoined groups that could not snap. */
  unsnappedCount: number;
  timedOut: boolean;
}

export interface PourGridOptions {
  maxCells?: number;
  timeBudgetMs?: number;
  now?: () => number;
}

/* ------------------------------------------------------------ predicates */

function strictlyInsideRing(
  px: number, py: number, ring: ReadonlyArray<{ x: number; y: number }>,
): boolean {
  return pointInRing(px, py, ring) && distPointToRingBoundary(px, py, ring) > EPS;
}

/** True when the open segment passes through a cutout interior. */
export function segmentCrossesCutout(
  x1: number, y1: number, x2: number, y2: number,
  cutouts: readonly PourGridPolygon[],
): boolean {
  const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
  const rx = x2 - x1, ry = y2 - y1;
  for (const h of cutouts) {
    if (maxX < h.minX || minX > h.maxX || maxY < h.minY || minY > h.maxY) continue;
    const ts = [0, 1];
    const pts = h.points;
    for (let k = 0, l = pts.length - 1; k < pts.length; l = k++) {
      const t = segIntersectT(x1, y1, rx, ry, pts[l].x, pts[l].y, pts[k].x - pts[l].x, pts[k].y - pts[l].y);
      if (t !== null) ts.push(t);
    }
    ts.sort((m, n) => m - n);
    for (let k = 0; k + 1 < ts.length; k++) {
      const tm = (ts[k] + ts[k + 1]) / 2;
      if (strictlyInsideRing(x1 + rx * tm, y1 + ry * tm, pts)) return true;
    }
    if (strictlyInsideRing(x1, y1, pts) || strictlyInsideRing(x2, y2, pts)) return true;
  }
  return false;
}

interface RingEdge { x1: number; y1: number; x2: number; y2: number }

interface RouterContext {
  pour: PourGridPolygon;
  cutouts: readonly PourGridPolygon[];
  cutoutIndex: SpatialIndex<number>;
  pourEdges: RingEdge[];
  pourEdgeIndex: SpatialIndex<number>;
}

function makeContext(
  pour: PourGridPolygon, cutouts: readonly PourGridPolygon[],
): RouterContext {
  const pourEdges: RingEdge[] = [];
  const pts = pour.points;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    pourEdges.push({ x1: pts[j].x, y1: pts[j].y, x2: pts[i].x, y2: pts[i].y });
  }
  return {
    pour,
    cutouts,
    cutoutIndex: SpatialIndex.bulkLoad(cutouts.map((h, i) => ({
      minX: h.minX, minY: h.minY, maxX: h.maxX, maxY: h.maxY, item: i,
    }))),
    pourEdges,
    pourEdgeIndex: SpatialIndex.bulkLoad(pourEdges.map((e, i) => ({
      minX: Math.min(e.x1, e.x2), minY: Math.min(e.y1, e.y2),
      maxX: Math.max(e.x1, e.x2), maxY: Math.max(e.y1, e.y2), item: i,
    }))),
  };
}

function cutoutsNearSegment(
  ctx: RouterContext, x1: number, y1: number, x2: number, y2: number,
): PourGridPolygon[] {
  return ctx.cutoutIndex.search({
    minX: Math.min(x1, x2), minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2), maxY: Math.max(y1, y2),
  }).map((e) => ctx.cutouts[e.item]);
}

/**
 * Segment-in-ring check: split the segment at every pour-boundary
 * crossing (spatial-index candidates only) and sample each
 * sub-segment midpoint; boundary-hugging samples count as inside.
 */
function segmentInsidePour(
  ctx: RouterContext, x1: number, y1: number, x2: number, y2: number,
): boolean {
  const ring = ctx.pour.points;
  const rx = x2 - x1, ry = y2 - y1;
  if (Math.hypot(rx, ry) <= EPS) {
    return pointInRing(x1, y1, ring) || distPointToRingBoundary(x1, y1, ring) <= 1e-7;
  }
  const ts = [0, 1];
  const hits = ctx.pourEdgeIndex.search({
    minX: Math.min(x1, x2), minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2), maxY: Math.max(y1, y2),
  });
  for (const hit of hits) {
    const e = ctx.pourEdges[hit.item];
    const t = segIntersectT(x1, y1, rx, ry, e.x1, e.y1, e.x2 - e.x1, e.y2 - e.y1);
    if (t !== null) ts.push(t);
  }
  ts.sort((m, n) => m - n);
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1] - ts[k] <= EPS) continue;
    const tm = (ts[k] + ts[k + 1]) / 2;
    const mx = x1 + rx * tm, my = y1 + ry * tm;
    if (!pointInRing(mx, my, ring)
      && distPointToRingBoundary(mx, my, ring) > 1e-7) return false;
  }
  return true;
}

function segmentValid(
  ctx: RouterContext, x1: number, y1: number, x2: number, y2: number,
): boolean {
  return !segmentCrossesCutout(x1, y1, x2, y2, cutoutsNearSegment(ctx, x1, y1, x2, y2))
    && segmentInsidePour(ctx, x1, y1, x2, y2);
}

/** Liang-Barsky clip of a segment to a closed rect; null when disjoint. */
function clipSegmentToRect(
  x1: number, y1: number, x2: number, y2: number,
  minX: number, minY: number, maxX: number, maxY: number,
): [number, number] | null {
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) <= EPS) {
      if (q[i] < 0) return null;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

/**
 * True when the (inset) cell rect intersects a cutout interior:
 * a sample strictly inside, a cutout vertex strictly inside the rect,
 * or a cutout edge passing through the rect interior. Boundary
 * contact alone does not block (copper may hug an anti-pad edge).
 */
function rectIntersectsCutout(
  minX: number, minY: number, maxX: number, maxY: number,
  cx: number, cy: number, cutout: PourGridPolygon,
): boolean {
  if (maxX <= cutout.minX || minX >= cutout.maxX
    || maxY <= cutout.minY || minY >= cutout.maxY) return false;
  const pts = cutout.points;
  if (strictlyInsideRing(cx, cy, pts)) return true;
  for (const [sx, sy] of [
    [minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY],
  ] as const) {
    if (strictlyInsideRing(sx, sy, pts)) return true;
  }
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j], b = pts[i];
    if (a.x > minX + EPS && a.x < maxX - EPS && a.y > minY + EPS && a.y < maxY - EPS) {
      return true;
    }
    const clipped = clipSegmentToRect(a.x, a.y, b.x, b.y, minX, minY, maxX, maxY);
    if (!clipped) continue;
    const tm = (clipped[0] + clipped[1]) / 2;
    const mx = a.x + (b.x - a.x) * tm, my = a.y + (b.y - a.y) * tm;
    if (mx > minX + EPS && mx < maxX - EPS && my > minY + EPS && my < maxY - EPS) {
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ grid */

interface Grid {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  originX: number;
  originY: number;
  walkable: Uint8Array;
  /** edgeH[j*cols+i]: step (i,j)->(i+1,j) is segment-valid. */
  edgeH: Uint8Array;
  /** edgeV[j*cols+i]: step (i,j)->(i,j+1) is segment-valid. */
  edgeV: Uint8Array;
}

/** X-intervals of the pour ring interior at height y (scanline). */
function scanlineIntervals(ctx: RouterContext, y: number): number[] {
  const xs: number[] = [];
  for (const e of ctx.pourEdges) {
    if ((e.y1 <= y && e.y2 > y) || (e.y2 <= y && e.y1 > y)) {
      xs.push(e.x1 + ((y - e.y1) / (e.y2 - e.y1)) * (e.x2 - e.x1));
    }
  }
  xs.sort((a, b) => a - b);
  return xs;
}

interface Region { minX: number; minY: number; maxX: number; maxY: number }

function gridDims(
  region: Region, targetCellMm: number, maxCells: number,
): { cols: number; rows: number } {
  const w = Math.max(region.maxX - region.minX, EPS);
  const h = Math.max(region.maxY - region.minY, EPS);
  let cols = Math.max(1, Math.round(w / targetCellMm));
  let rows = Math.max(1, Math.round(h / targetCellMm));
  if (cols * rows > maxCells) {
    // Rectangular cap: preserve aspect, never exceed the cell budget.
    cols = Math.max(1, Math.floor(Math.sqrt(maxCells * (w / h))));
    rows = Math.max(1, Math.floor(maxCells / cols));
    while (cols * rows > maxCells) rows -= 1;
  }
  return { cols, rows };
}

function buildGrid(
  ctx: RouterContext, region: Region, targetCellMm: number,
  maxCells: number, deadline: number, now: () => number,
): Grid | null {
  const { cols, rows } = gridDims(region, targetCellMm, maxCells);
  const cellW = (region.maxX - region.minX) / cols;
  const cellH = (region.maxY - region.minY) / rows;
  const dx = cellW * INSET_FRACTION;
  const dy = cellH * INSET_FRACTION;
  const cells = cols * rows;
  const walkable = new Uint8Array(cells);
  const rowCutouts: number[][] = new Array(rows);

  for (let j = 0; j < rows; j++) {
    if ((j & 31) === 0 && now() > deadline) return null;
    const cy = region.minY + (j + 0.5) * cellH;
    const sampleYs = [cy - dy, cy, cy + dy];
    const intervals = sampleYs.map((y) => scanlineIntervals(ctx, y));
    // Index band spans the FULL cell height, not just the inset
    // erosion band: stepValid reuses rowCutouts for vertical steps,
    // and a thin horizontal split sitting between the inset bands of
    // adjacent rows must still be indexed or the step would skip
    // segmentCrossesCutout and false-short across the split. The
    // walkable test below keeps INSET_FRACTION erosion unchanged.
    const candidates = ctx.cutoutIndex.search({
      minX: region.minX, minY: cy - cellH / 2, maxX: region.maxX, maxY: cy + cellH / 2,
    }).map((e) => e.item);
    rowCutouts[j] = candidates;
    const pointers = [0, 0, 0];
    for (let i = 0; i < cols; i++) {
      const cx = region.minX + (i + 0.5) * cellW;
      const lo = cx - dx, hi = cx + dx;
      let inside = true;
      for (let s = 0; s < 3; s++) {
        const xs = intervals[s];
        let p = pointers[s];
        while (p + 1 < xs.length && xs[p + 1] < lo - EPS) p += 2;
        pointers[s] = p;
        if (p + 1 >= xs.length || xs[p] > lo + EPS || xs[p + 1] < hi - EPS) {
          inside = false;
          break;
        }
      }
      if (!inside) continue;
      let blocked = false;
      for (const ci of candidates) {
        if (rectIntersectsCutout(
          lo, cy - dy, hi, cy + dy, cx, cy, ctx.cutouts[ci],
        )) { blocked = true; break; }
      }
      if (!blocked) walkable[j * cols + i] = 1;
    }
  }

  // Cells touched by the pour boundary need exact segment-in-ring
  // checks for their BFS steps; interior cells cannot exit the pour
  // without crossing the boundary inside the cell.
  const boundaryCell = new Uint8Array(cells);
  for (const e of ctx.pourEdges) {
    const i0 = Math.max(0, Math.floor((Math.min(e.x1, e.x2) - region.minX) / cellW));
    const i1 = Math.min(cols - 1, Math.floor((Math.max(e.x1, e.x2) - region.minX) / cellW));
    const j0 = Math.max(0, Math.floor((Math.min(e.y1, e.y2) - region.minY) / cellH));
    const j1 = Math.min(rows - 1, Math.floor((Math.max(e.y1, e.y2) - region.minY) / cellH));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (boundaryCell[j * cols + i]) continue;
        const x0 = region.minX + i * cellW, y0 = region.minY + j * cellH;
        if (clipSegmentToRect(e.x1, e.y1, e.x2, e.y2, x0, y0, x0 + cellW, y0 + cellH)) {
          boundaryCell[j * cols + i] = 1;
        }
      }
    }
  }

  const edgeH = new Uint8Array(cells);
  const edgeV = new Uint8Array(cells);
  const seenStamp = new Int32Array(ctx.cutouts.length);
  let stamp = 0;
  const stepValid = (
    i: number, j: number, ni: number, nj: number,
  ): boolean => {
    const x1 = region.minX + (i + 0.5) * cellW;
    const y1 = region.minY + (j + 0.5) * cellH;
    const x2 = region.minX + (ni + 0.5) * cellW;
    const y2 = region.minY + (nj + 0.5) * cellH;
    stamp += 1;
    const near: PourGridPolygon[] = [];
    for (const row of nj === j ? [j] : [j, nj]) {
      for (const ci of rowCutouts[row]) {
        if (seenStamp[ci] === stamp) continue;
        seenStamp[ci] = stamp;
        const h = ctx.cutouts[ci];
        if (Math.max(x1, x2) >= h.minX && Math.min(x1, x2) <= h.maxX
          && Math.max(y1, y2) >= h.minY && Math.min(y1, y2) <= h.maxY) {
          near.push(h);
        }
      }
    }
    if (near.length > 0 && segmentCrossesCutout(x1, y1, x2, y2, near)) return false;
    if ((boundaryCell[j * cols + i] || boundaryCell[nj * cols + ni])
      && !segmentInsidePour(ctx, x1, y1, x2, y2)) return false;
    return true;
  };
  for (let j = 0; j < rows; j++) {
    if ((j & 31) === 0 && now() > deadline) return null;
    for (let i = 0; i < cols; i++) {
      const idx = j * cols + i;
      if (!walkable[idx]) continue;
      if (i + 1 < cols && walkable[idx + 1] && stepValid(i, j, i + 1, j)) {
        edgeH[idx] = 1;
      }
      if (j + 1 < rows && walkable[idx + cols] && stepValid(i, j, i, j + 1)) {
        edgeV[idx] = 1;
      }
    }
  }

  return {
    cols, rows, cellW, cellH,
    originX: region.minX, originY: region.minY,
    walkable, edgeH, edgeV,
  };
}

/* ------------------------------------------------------------------- BFS */

class UnionFind {
  private parent: number[];
  constructor(n: number) { this.parent = Array.from({ length: n }, (_, i) => i); }
  find(i: number): number {
    let root = i;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[i] !== root) {
      const next = this.parent[i];
      this.parent[i] = root;
      i = next;
    }
    return root;
  }
  union(a: number, b: number): boolean {
    const ra = this.find(a), rb = this.find(b);
    if (ra === rb) return false;
    this.parent[ra] = rb;
    return true;
  }
  roots(): Set<number> {
    return new Set(this.parent.map((_, i) => this.find(i)));
  }
}

function simplifyPath(
  ctx: RouterContext, raw: Array<{ x: number; y: number }>,
): Array<{ x: number; y: number }> {
  // Collinear compression first (Manhattan runs collapse to turns).
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of raw) {
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) <= EPS) continue;
    pts.push(p);
    while (pts.length >= 3) {
      const a = pts[pts.length - 3], b = pts[pts.length - 2], c = pts[pts.length - 1];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (Math.abs(cross) <= 1e-9 && dot > 0) pts.splice(pts.length - 2, 1);
      else break;
    }
  }
  if (pts.length <= 2) return pts;
  // Greedy line-of-sight: farthest reachable vertex, every emitted
  // segment verified inside the pour and clear of cutouts. Adjacent
  // compressed segments are unions of already-verified BFS steps /
  // snap segments, so they are always emittable as the fallback.
  const out = [pts[0]];
  let checks = 0;
  let i = 0;
  while (i < pts.length - 1) {
    let next = i + 1;
    for (let j = pts.length - 1; j > i + 1; j--) {
      if (checks >= LOS_CHECK_CAP) break;
      checks += 1;
      if (segmentValid(ctx, pts[i].x, pts[i].y, pts[j].x, pts[j].y)) {
        next = j;
        break;
      }
    }
    out.push(pts[next]);
    i = next;
  }
  return out;
}

interface PassOutcome {
  unsnapped: number[];
  timedOut: boolean;
}

function runPass(
  ctx: RouterContext, grid: Grid,
  attachments: readonly PourGridAttachment[],
  uf: UnionFind, paths: PourGridPath[],
  deadline: number, now: () => number,
): PassOutcome {
  const { cols, rows, cellW, cellH, originX, originY } = grid;
  const cells = cols * rows;
  const centre = (idx: number) => ({
    x: originX + ((idx % cols) + 0.5) * cellW,
    y: originY + (Math.floor(idx / cols) + 0.5) * cellH,
  });

  // Snap each attachment to a walkable cell in its own or an
  // adjacent cell (<= 1 cell each axis). The 0.5 mm budget is
  // measured to the nearest point on the cell rect, not the cell
  // centre: on a 0.597 mm cell the adjacent centre is 0.597 mm
  // away even when solid copper starts 0.05 mm from the pin.
  // Both att -> entry and entry -> centre are segment-validated,
  // and the entry point rides along in emitted paths so the
  // simplification fallback never assumes att -> centre is clear.
  const seedCell = new Int32Array(attachments.length).fill(-1);
  const seedEntry: Array<{ x: number; y: number } | null> =
    attachments.map(() => null);
  const unsnapped: number[] = [];
  attachments.forEach((att, ai) => {
    const ai0 = Math.floor((att.x - originX) / cellW);
    const aj0 = Math.floor((att.y - originY) / cellH);
    let best = -1;
    let bestEntryDist = Infinity;
    let bestCentreDist = Infinity;
    let bestEntry: { x: number; y: number } | null = null;
    for (let j = Math.max(0, aj0 - 1); j <= Math.min(rows - 1, aj0 + 1); j++) {
      for (let i = Math.max(0, ai0 - 1); i <= Math.min(cols - 1, ai0 + 1); i++) {
        const idx = j * cols + i;
        if (!grid.walkable[idx]) continue;
        const minX = originX + i * cellW, maxX = minX + cellW;
        const minY = originY + j * cellH, maxY = minY + cellH;
        const entry = {
          x: Math.min(maxX, Math.max(minX, att.x)),
          y: Math.min(maxY, Math.max(minY, att.y)),
        };
        const entryDist = Math.hypot(entry.x - att.x, entry.y - att.y);
        if (entryDist > POUR_GRID_SNAP_MAX_MM + EPS) continue;
        const c = centre(idx);
        const centreDist = Math.hypot(c.x - att.x, c.y - att.y);
        if (entryDist > bestEntryDist + EPS
          || (entryDist >= bestEntryDist - EPS && centreDist >= bestCentreDist)) continue;
        if (!segmentValid(ctx, att.x, att.y, entry.x, entry.y)) continue;
        if (!segmentValid(ctx, entry.x, entry.y, c.x, c.y)) continue;
        best = idx;
        bestEntryDist = entryDist;
        bestCentreDist = centreDist;
        bestEntry = entry;
      }
    }
    seedCell[ai] = best;
    seedEntry[ai] = bestEntry;
    if (best < 0) unsnapped.push(ai);
  });

  const parent = new Int32Array(cells).fill(-1);
  const sourceAtt = new Int32Array(cells).fill(-1);
  const queue = new Int32Array(cells);
  let head = 0, tail = 0;

  let remaining = uf.roots().size;
  const emitPath = (attA: number, cellA: number, attB: number, cellB: number) => {
    const chainA: Array<{ x: number; y: number }> = [];
    for (let c = cellA; c >= 0; c = parent[c]) chainA.push(centre(c));
    chainA.reverse();
    const chainB: Array<{ x: number; y: number }> = [];
    for (let c = cellB; c >= 0; c = parent[c]) chainB.push(centre(c));
    const entryA = seedEntry[attA];
    const entryB = seedEntry[attB];
    const raw = [
      { x: attachments[attA].x, y: attachments[attA].y },
      ...(entryA ? [entryA] : []),
      ...chainA, ...chainB,
      ...(entryB ? [entryB] : []),
      { x: attachments[attB].x, y: attachments[attB].y },
    ];
    const points = simplifyPath(ctx, raw);
    paths.push({
      fromIndex: attA, toIndex: attB, points,
      rawSegments: raw.length - 1,
      simplifiedSegments: points.length - 1,
    });
    if (uf.union(attA, attB)) remaining -= 1;
  };

  // Seeds: several attachments may snap to the same cell.
  const seedsByCell = new Map<number, number[]>();
  seedCell.forEach((cell, ai) => {
    if (cell < 0) return;
    const list = seedsByCell.get(cell) ?? [];
    list.push(ai);
    seedsByCell.set(cell, list);
  });
  for (const [cell, list] of seedsByCell) {
    parent[cell] = -2; // seed marker (chain terminator, distinct from -1)
    sourceAtt[cell] = list[0];
    queue[tail++] = cell;
    for (let k = 1; k < list.length; k++) {
      if (uf.find(list[0]) !== uf.find(list[k])) {
        // Parent chain is just the shared cell for both ends.
        parent[cell] = -2;
        emitPath(list[0], cell, list[k], cell);
      }
    }
  }
  // Normalise seed parents for chain walks in emitPath (stop at <0).
  // (parent[cell] === -2 already terminates the for loop condition c>=0
  // after pushing the seed centre, because the next c is -2.)

  let pops = 0;
  while (head < tail) {
    if (remaining <= 1) break;
    const idx = queue[head++];
    pops += 1;
    if ((pops & 8191) === 0 && now() > deadline) {
      return { unsnapped, timedOut: true };
    }
    const i = idx % cols;
    const j = Math.floor(idx / cols);
    const neighbours: Array<[number, boolean]> = [
      [idx - 1, i > 0 && grid.edgeH[idx - 1] === 1],
      [idx + 1, i + 1 < cols && grid.edgeH[idx] === 1],
      [idx - cols, j > 0 && grid.edgeV[idx - cols] === 1],
      [idx + cols, j + 1 < rows && grid.edgeV[idx] === 1],
    ];
    for (const [nIdx, traversable] of neighbours) {
      if (!traversable || !grid.walkable[nIdx]) continue;
      if (sourceAtt[nIdx] < 0) {
        sourceAtt[nIdx] = sourceAtt[idx];
        parent[nIdx] = idx;
        queue[tail++] = nIdx;
      } else if (sourceAtt[nIdx] !== sourceAtt[idx]
        && uf.find(sourceAtt[idx]) !== uf.find(sourceAtt[nIdx])) {
        emitPath(sourceAtt[idx], idx, sourceAtt[nIdx], nIdx);
      }
    }
  }
  return { unsnapped, timedOut: false };
}

/* ----------------------------------------------------------------- entry */

export function routePourGrid(
  pour: PourGridPolygon,
  cutouts: readonly PourGridPolygon[],
  attachments: readonly PourGridAttachment[],
  options: PourGridOptions = {},
): PourGridResult {
  const maxCells = Math.max(1, Math.floor(options.maxCells ?? POUR_GRID_MAX_CELLS));
  const now = options.now ?? (() => Date.now());
  const deadline = now() + (options.timeBudgetMs ?? POUR_GRID_TIME_BUDGET_MS);

  const uf = new UnionFind(attachments.length);
  const firstOfGroup = new Map<number, number>();
  attachments.forEach((att, i) => {
    const first = firstOfGroup.get(att.group);
    if (first === undefined) firstOfGroup.set(att.group, i);
    else uf.union(first, i);
  });
  const initialGroups = uf.roots().size;
  const empty: PourGridResult = {
    paths: [], diagnostics: [], initialGroups,
    remainingGroups: initialGroups, cellMm: 0, passes: 0,
    maxCellsUsed: 0, simplificationRatio: 1, unsnappedCount: 0,
    timedOut: false,
  };
  const pourW = pour.maxX - pour.minX;
  const pourH = pour.maxY - pour.minY;
  if (initialGroups <= 1 || attachments.length < 2 || pourW <= 0 || pourH <= 0) {
    return empty;
  }

  const ctx = makeContext(pour, cutouts);
  const pourRegion: Region = {
    minX: pour.minX, minY: pour.minY, maxX: pour.maxX, maxY: pour.maxY,
  };
  const finestCell = Math.max(
    POUR_GRID_MIN_CELL_MM, Math.sqrt((pourW * pourH) / maxCells),
  );

  // Refined region: unjoined-component (attachment) bbox plus margin,
  // clipped to the pour. Clustered attachments get a finer cell than
  // the whole-pour grid under the same cell cap.
  let attMinX = Infinity, attMinY = Infinity, attMaxX = -Infinity, attMaxY = -Infinity;
  for (const att of attachments) {
    attMinX = Math.min(attMinX, att.x); attMaxX = Math.max(attMaxX, att.x);
    attMinY = Math.min(attMinY, att.y); attMaxY = Math.max(attMaxY, att.y);
  }
  const marginX = Math.max(2 * finestCell, pourW * 0.125);
  const marginY = Math.max(2 * finestCell, pourH * 0.125);
  const region: Region = {
    minX: Math.max(pour.minX, attMinX - marginX),
    minY: Math.max(pour.minY, attMinY - marginY),
    maxX: Math.min(pour.maxX, attMaxX + marginX),
    maxY: Math.min(pour.maxY, attMaxY + marginY),
  };
  const regionArea = Math.max(0, region.maxX - region.minX)
    * Math.max(0, region.maxY - region.minY);
  const regionCell = Math.max(
    POUR_GRID_MIN_CELL_MM, Math.sqrt(regionArea / maxCells),
  );

  const specs: Array<{ region: Region; targetCell: number }> = [];
  if (finestCell * 2 <= 1) {
    specs.push({ region: pourRegion, targetCell: finestCell * 2 });
  }
  specs.push({ region, targetCell: regionCell });
  if (regionArea < pourW * pourH * 0.95 || regionCell > finestCell * 1.01) {
    specs.push({ region: pourRegion, targetCell: finestCell });
  }

  const paths: PourGridPath[] = [];
  let passes = 0;
  let cellMm = 0;
  let maxCellsUsed = 0;
  let timedOut = false;
  let lastUnsnapped: number[] = [];
  for (const spec of specs.slice(0, POUR_GRID_MAX_PASSES)) {
    if (uf.roots().size <= 1) break;
    if (now() > deadline) { timedOut = true; break; }
    const grid = buildGrid(ctx, spec.region, spec.targetCell, maxCells, deadline, now);
    if (!grid) { timedOut = true; break; }
    passes += 1;
    cellMm = Math.max(grid.cellW, grid.cellH);
    maxCellsUsed = Math.max(maxCellsUsed, grid.cols * grid.rows);
    const outcome = runPass(ctx, grid, attachments, uf, paths, deadline, now);
    lastUnsnapped = outcome.unsnapped;
    if (outcome.timedOut) { timedOut = true; break; }
    // Grid arrays go out of scope here; nothing is retained.
  }

  const remainingGroups = uf.roots().size;
  const rawTotal = paths.reduce((s, p) => s + p.rawSegments, 0);
  const simpTotal = paths.reduce((s, p) => s + p.simplifiedSegments, 0);
  const simplificationRatio = rawTotal > 0 ? simpTotal / rawTotal : 1;

  // Unsnapped attachments only matter when their whole group failed
  // to snap (a group with one snapped attachment can still join).
  const unsnappedSet = new Set(lastUnsnapped);
  const snappedRoots = new Set(
    attachments.map((_, i) => i).filter((i) => !unsnappedSet.has(i))
      .map((i) => uf.find(i)),
  );
  const unsnappedCount = remainingGroups > 1
    ? lastUnsnapped.filter((ai) => !snappedRoots.has(uf.find(ai))).length
    : 0;

  const diagnostics: string[] = [];
  const cellLabel = cellMm > 0 ? cellMm.toFixed(3) : 'n/a';
  diagnostics.push(
    `grid routing at cell ${cellLabel} mm joined `
    + `${initialGroups - remainingGroups} of ${initialGroups - 1} `
    + `attachment group merge(s); ${remainingGroups} group(s) remain; `
    + `simplification ratio ${simplificationRatio.toFixed(3)} `
    + `(${simpTotal}/${rawTotal} segments)`,
  );
  if (remainingGroups > 1 && unsnappedCount > 0) {
    diagnostics.push(
      `grid routing at cell ${cellLabel} mm: ${unsnappedCount} attachment(s) `
      + `could not snap within ${POUR_GRID_SNAP_MAX_MM} mm to walkable `
      + `copper (grid resolution)`,
    );
  } else if (remainingGroups > 1 && !timedOut) {
    diagnostics.push(
      `grid routing at cell ${cellLabel} mm found no walkable path joining `
      + `the remaining ${remainingGroups} group(s) `
      + `(grid resolution or cutout split)`,
    );
  }
  if (timedOut) {
    diagnostics.push(
      `grid routing stopped at the ${options.timeBudgetMs ?? POUR_GRID_TIME_BUDGET_MS} ms `
      + `time budget at cell ${cellLabel} mm; ${remainingGroups} group(s) remain`,
    );
  }

  return {
    paths, diagnostics, initialGroups, remainingGroups, cellMm, passes,
    maxCellsUsed, simplificationRatio, unsnappedCount, timedOut,
  };
}
