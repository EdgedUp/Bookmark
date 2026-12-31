/**
 * Accessory fit / clearance / snap / measure (pure, zero-dependency).
 *
 * Two tiers: (1) AABB estimate from local bounds — rotated/concave models
 * over-report collision. (2) When the overlay supplies parsed mesh
 * triangles, clearance is exact triangle-to-component-AABB distance via
 * a BVH (meshBvh.ts). When component mesh triangles are also supplied,
 * clearance is exact BVH-to-BVH triangle distance. Never DRC sign-off.
 *
 * Spatially bounded: component candidates come from the shared STR R-tree
 * (SpatialIndex) queried with the accessory box expanded by a search radius,
 * so cost scales with neighbourhood density, not board component count.
 * The returned collision/clearance list is capped; `truncated` says so.
 */
import type { GeometryBox } from '../../core/geometryIndex';
import { gltfToBoardMm } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { SpatialIndex } from '../../core/spatialIndex';
import {
  resolveAccessoryTransform,
  rotateOffsetMm,
  type AccessoryAnchor,
  type AnchorLookup,
  type UserAccessory,
} from './userAccessories';
import { TriangleBvh, TriangleBvhCache, type TriangleMm } from './meshBvh';

export type { TriangleMm };

export interface BoxMm {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
}

/** Model-local bounds in mm (pre-scale, model origin = accessory origin). */
export interface AccessoryLocalBoundsMm {
  min: [number, number, number];
  max: [number, number, number];
}

/** Fallback when the model geometry has not loaded yet (flagged estimated). */
export const ESTIMATED_LOCAL_BOUNDS_MM: AccessoryLocalBoundsMm = {
  min: [-2.5, 0, -2.5],
  max: [2.5, 2, 2.5],
};

const DEG = Math.PI / 180;

/** Three.js Euler XYZ: v' = Rx(Ry(Rz v)). Local axes: x=boardX, y=up, z=-boardY. */
function rotateEulerXyz(
  v: [number, number, number],
  rad: [number, number, number],
): [number, number, number] {
  const [cx, sx] = [Math.cos(rad[0]), Math.sin(rad[0])];
  const [cy, sy] = [Math.cos(rad[1]), Math.sin(rad[1])];
  const [cz, sz] = [Math.cos(rad[2]), Math.sin(rad[2])];
  // Rz
  let [x, y, z] = [v[0] * cz - v[1] * sz, v[0] * sz + v[1] * cz, v[2]];
  // Ry
  [x, y, z] = [x * cy + z * sy, y, -x * sy + z * cy];
  // Rx
  [x, y, z] = [x, y * cx - z * sx, y * sx + z * cx];
  return [x, y, z];
}

/**
 * Accessory world AABB in board mm: x=boardX, y=boardY, z=height above
 * board centre plane. `estimated` is true when local bounds are unknown.
 */
export function accessoryWorldBoxMm(
  acc: UserAccessory,
  lookup: AnchorLookup,
  localBounds?: AccessoryLocalBoundsMm | null,
): { box: BoxMm; estimated: boolean; warning: string | null } {
  const tf = resolveAccessoryTransform(acc, lookup);
  const local = localBounds ?? ESTIMATED_LOCAL_BOUNDS_MM;
  const posMm: [number, number, number] = [
    tf.positionM[0] * 1000,
    -tf.positionM[2] * 1000,
    tf.positionM[1] * 1000,
  ];
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const lx of [local.min[0], local.max[0]]) {
    for (const ly of [local.min[1], local.max[1]]) {
      for (const lz of [local.min[2], local.max[2]]) {
        const scaled: [number, number, number] = [lx * tf.scale, ly * tf.scale, lz * tf.scale];
        const r = rotateEulerXyz(scaled, tf.rotationRad);
        // world (x, up, -boardY) -> board (x, boardY=-z, height=up)
        const p: [number, number, number] = [posMm[0] + r[0], posMm[1] - r[2], posMm[2] + r[1]];
        for (let i = 0; i < 3; i++) {
          if (p[i] < min[i]) min[i] = p[i];
          if (p[i] > max[i]) max[i] = p[i];
        }
      }
    }
  }
  return {
    box: {
      min,
      max,
      center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    },
    estimated: !localBounds,
    warning: tf.warning,
  };
}

/** Transform one model-local point (mm, x/y-up/z) to board mm. */
export function transformAccessoryLocalPointMm(
  acc: UserAccessory,
  lookup: AnchorLookup,
  local: [number, number, number],
): [number, number, number] {
  const tf = resolveAccessoryTransform(acc, lookup);
  const scaled: [number, number, number] = [local[0] * tf.scale, local[1] * tf.scale, local[2] * tf.scale];
  const r = rotateEulerXyz(scaled, tf.rotationRad);
  return [tf.positionM[0] * 1000 + r[0], -tf.positionM[2] * 1000 - r[2], tf.positionM[1] * 1000 + r[1]];
}

/** Bulk local-triangle transform (resolves the accessory transform once). */
export function transformLocalTrianglesMm(
  acc: UserAccessory,
  lookup: AnchorLookup,
  triangles: readonly TriangleMm[],
): TriangleMm[] {
  const tf = resolveAccessoryTransform(acc, lookup);
  const pos: [number, number, number] = [
    tf.positionM[0] * 1000, -tf.positionM[2] * 1000, tf.positionM[1] * 1000,
  ];
  const point = (local: [number, number, number]): [number, number, number] => {
    const scaled: [number, number, number] = [local[0] * tf.scale, local[1] * tf.scale, local[2] * tf.scale];
    const r = rotateEulerXyz(scaled, tf.rotationRad);
    return [pos[0] + r[0], pos[1] - r[2], pos[2] + r[1]];
  };
  return triangles.map((tri) => ({ a: point(tri.a), b: point(tri.b), c: point(tri.c) }));
}

export function geometryBoxToBoardMm(box: GeometryBox): BoxMm {
  const a = gltfToBoardMm(box.min);
  const b = gltfToBoardMm(box.max);
  const min: [number, number, number] = [
    Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]),
  ];
  const max: [number, number, number] = [
    Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2]),
  ];
  return { min, max, center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] };
}

export function boardMmBoxToGeometryBox(box: BoxMm): GeometryBox {
  // board (x, y, height) -> glTF metres (x, height, -y)
  const min: [number, number, number] = [box.min[0] / 1000, box.min[2] / 1000, -box.max[1] / 1000];
  const max: [number, number, number] = [box.max[0] / 1000, box.max[2] / 1000, -box.min[1] / 1000];
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  };
}

function axisGap(aMin: number, aMax: number, bMin: number, bMax: number): number {
  if (aMax < bMin) return bMin - aMax;
  if (bMax < aMin) return aMin - bMax;
  return 0;
}

function axisOverlap(aMin: number, aMax: number, bMin: number, bMax: number): number {
  return Math.min(aMax, bMax) - Math.max(aMin, bMin);
}

export interface FitComponent {
  id: string;
  refDes: string;
  box: BoxMm;
  /** World-frame component mesh triangles; enables exact mesh-to-mesh fit. */
  trianglesMm?: readonly TriangleMm[];
  /** Stable identity for BVH caching (model hash + transform signature). */
  meshKey?: string;
}

export interface FitEntry {
  componentId: string;
  refDes: string;
  clearance3dMm: number;
  clearanceXyMm: number;
  /** >0 on all axes => AABBs interpenetrate (estimated collision). */
  overlapDepthMm: number;
  collision: boolean;
  isAnchor: boolean;
  /** True when clearance3dMm is exact mesh-to-AABB (BVH), not AABB-AABB. */
  exactMesh?: boolean;
  /** True when both accessory and component meshes were exact (BVH-BVH). */
  exactMeshBoth?: boolean;
}

export interface AccessoryFitReport {
  box: BoxMm;
  estimated: boolean;
  warning: string | null;
  /** Nearest entries first, capped at `limit`. Anchor contact is listed but
   *  excluded from `minClearanceMm` / `collisionCount` (it is expected). */
  entries: FitEntry[];
  minClearanceMm: number | null;
  nearestRefDes: string | null;
  collisionCount: number;
  candidateCount: number;
  truncated: boolean;
  /** Signed: >0 inside outline by that margin, <0 overhang beyond edge. */
  boardEdgeClearanceMm: number | null;
  overhangsBoard: boolean;
  caveat: string;
  /** True when mesh triangles were supplied and clearances are exact. */
  exactMesh: boolean;
}

export const FIT_CAVEAT =
  'Estimated AABB fit only (accessory + component bounding boxes, not mesh-accurate). Verify interference in 3D.';
export const FIT_CAVEAT_EXACT_MESH =
  'Exact accessory-mesh to component-AABB clearance (BVH). Component geometry is its bounding box; verify interference in 3D.';
export const FIT_CAVEAT_EXACT_MESH_BOTH =
  'Exact accessory-mesh to component-mesh clearance (BVH-BVH triangle distance). Verify interference in 3D before sign-off.';

/** Shared bounded cache so repeat fit checks reuse component BVHs. */
export const componentBvhCache = new TriangleBvhCache(64, 48 * 1024 * 1024);

function pointInPolygon(x: number, y: number, pts: ReadonlyArray<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegment(
  x: number, y: number,
  a: { x: number; y: number }, b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}

const EDGE_EPS_MM = 1e-9;

function distToPolygon(x: number, y: number, pts: ReadonlyArray<{ x: number; y: number }>): number {
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    d = Math.min(d, distToSegment(x, y, pts[i], pts[(i + 1) % pts.length]));
  }
  return d;
}

/** Signed distance to a polygon: +depth inside, -distance outside. */
function signedDistToPolygon(x: number, y: number, pts: ReadonlyArray<{ x: number; y: number }>): number {
  const d = distToPolygon(x, y, pts);
  return pointInPolygon(x, y, pts) ? d : -d;
}

type Pt = { x: number; y: number };

function segmentIntersectsRectInterior(a: Pt, b: Pt, rect: { minX: number; minY: number; maxX: number; maxY: number }): boolean {
  // Liang-Barsky against the eps-shrunk rect: touching the boundary alone
  // (clearance 0) does not count as intrusion.
  const minX = rect.minX + EDGE_EPS_MM;
  const maxX = rect.maxX - EDGE_EPS_MM;
  const minY = rect.minY + EDGE_EPS_MM;
  const maxY = rect.maxY - EDGE_EPS_MM;
  if (minX > maxX || minY > maxY) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const clip = (p: number, q: number): boolean => {
    if (Math.abs(p) < 1e-15) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, a.x - minX) && clip(dx, maxX - a.x)
    && clip(-dy, a.y - minY) && clip(dy, maxY - a.y) && t0 <= t1;
}

function polygonEdgesIntersectRect(
  pts: ReadonlyArray<Pt>,
  rect: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  for (let i = 0; i < pts.length; i++) {
    if (segmentIntersectsRectInterior(pts[i], pts[(i + 1) % pts.length], rect)) return true;
  }
  return false;
}

/** Sutherland-Hodgman clip of a polygon by the footprint rect. */
function clipPolygonToRect(
  pts: ReadonlyArray<Pt>,
  rect: { minX: number; minY: number; maxX: number; maxY: number },
): Pt[] {
  const clipEdge = (poly: Pt[], inside: (p: Pt) => boolean, cross: (a: Pt, b: Pt) => Pt): Pt[] => {
    if (poly.length === 0) return poly;
    const out: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i];
      const prev = poly[(i + poly.length - 1) % poly.length];
      const curIn = inside(cur);
      const prevIn = inside(prev);
      if (curIn && !prevIn) out.push(cross(prev, cur), cur);
      else if (curIn) out.push(cur);
      else if (prevIn) out.push(cross(prev, cur));
    }
    return out;
  };
  const lerpAt = (a: Pt, b: Pt, axis: 'x' | 'y', v: number): Pt => {
    const d = b[axis] - a[axis];
    const t = Math.abs(d) < 1e-15 ? 0 : (v - a[axis]) / d;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  };
  let poly = pts.map((p) => ({ ...p }));
  poly = clipEdge(poly, (p) => p.x >= rect.minX, (a, b) => lerpAt(a, b, 'x', rect.minX));
  poly = clipEdge(poly, (p) => p.x <= rect.maxX, (a, b) => lerpAt(a, b, 'x', rect.maxX));
  poly = clipEdge(poly, (p) => p.y >= rect.minY, (a, b) => lerpAt(a, b, 'y', rect.minY));
  poly = clipEdge(poly, (p) => p.y <= rect.maxY, (a, b) => lerpAt(a, b, 'y', rect.maxY));
  return poly;
}

function segmentSegmentDist(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const orient = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (((o1 > 0) !== (o2 > 0)) && ((o3 > 0) !== (o4 > 0))) return 0;
  return Math.min(
    distToSegment(c.x, c.y, a, b), distToSegment(d.x, d.y, a, b),
    distToSegment(a.x, a.y, c, d), distToSegment(b.x, b.y, c, d),
  );
}

/**
 * Board-edge clearance for the accessory footprint rect.
 *
 * Semantics: clearanceMm > 0 = footprint fully on board material, that far
 * from the nearest outline/cutout edge. clearanceMm < 0 = overhang: part of
 * the footprint lies outside the outline or over a cutout, and |value| is
 * the estimated intrusion depth. clearanceMm = 0 = exactly touching an
 * edge (not an overhang). `overhangs` is true iff clearanceMm < 0.
 *
 * Detection is polygon/rect based, not corner sampling alone: a cutout or
 * outline notch/slot wholly or partly inside the footprint (spanning slot,
 * small cutout under the accessory) is caught via edge/rect intersection
 * and polygon clipping even when every corner and the centre are clear.
 */
export function boardEdgeClearanceMm(
  box: BoxMm,
  outlines: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
  cutouts: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>> = [],
): { clearanceMm: number | null; overhangs: boolean } {
  const rings = outlines.filter((r) => r.length >= 3);
  if (rings.length === 0) return { clearanceMm: null, overhangs: false };
  const cuts = cutouts.filter((r) => r.length >= 3);
  const rect = { minX: box.min[0], minY: box.min[1], maxX: box.max[0], maxY: box.max[1] };
  const signedAt = (x: number, y: number): number => {
    // Inside any outline ring counts as on-board; a cutout interior is
    // forbidden with negative depth, its exterior gives +distance to edge.
    let signed = -Infinity;
    for (const ring of rings) signed = Math.max(signed, signedDistToPolygon(x, y, ring));
    for (const cut of cuts) signed = Math.min(signed, -signedDistToPolygon(x, y, cut));
    return signed;
  };
  const samples: Array<[number, number]> = [
    [rect.minX, rect.minY], [rect.maxX, rect.minY],
    [rect.maxX, rect.maxY], [rect.minX, rect.maxY],
    [box.center[0], box.center[1]],
    [(rect.minX + rect.maxX) / 2, rect.minY], [(rect.minX + rect.maxX) / 2, rect.maxY],
    [rect.minX, (rect.minY + rect.maxY) / 2], [rect.maxX, (rect.minY + rect.maxY) / 2],
  ];
  let worst = Infinity;
  for (const [x, y] of samples) worst = Math.min(worst, signedAt(x, y));

  // Intrusion detection beyond samples.
  let intrusionDepth = 0;
  for (const cut of cuts) {
    const cornerInCut = samples.slice(0, 4).some(([x, y]) => signedDistToPolygon(x, y, cut) > EDGE_EPS_MM);
    const vertexInRect = cut.some((p) => p.x > rect.minX + EDGE_EPS_MM && p.x < rect.maxX - EDGE_EPS_MM
      && p.y > rect.minY + EDGE_EPS_MM && p.y < rect.maxY - EDGE_EPS_MM);
    if (cornerInCut || vertexInRect || polygonEdgesIntersectRect(cut, rect)) {
      const overlap = clipPolygonToRect(cut, rect);
      if (overlap.length >= 3) {
        const xs = overlap.map((p) => p.x);
        const ys = overlap.map((p) => p.y);
        const w = Math.max(...xs) - Math.min(...xs);
        const h = Math.max(...ys) - Math.min(...ys);
        // Estimated depth: half the overlap's smaller extent (a spanning
        // slot reports ~half its width). Only used when no sample already
        // measured a deeper signed intrusion.
        if (w > EDGE_EPS_MM && h > EDGE_EPS_MM) {
          intrusionDepth = Math.max(intrusionDepth, Math.min(w, h) / 2);
        }
      }
    }
  }
  // Outline notch / board edge crossing the footprint interior while all
  // corners remain inside (concave outline), or spanning two outlines.
  const outlineCrosses = rings.some((ring) => polygonEdgesIntersectRect(ring, rect));
  if (outlineCrosses && worst >= 0) {
    // Rare path: grid-sample the footprint for the deepest intrusion.
    const N = 24;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const x = rect.minX + ((rect.maxX - rect.minX) * i) / N;
        const y = rect.minY + ((rect.maxY - rect.minY) * j) / N;
        worst = Math.min(worst, signedAt(x, y));
      }
    }
    if (worst >= 0) intrusionDepth = Math.max(intrusionDepth, EDGE_EPS_MM);
  }
  if (intrusionDepth > 0) worst = Math.min(worst, -intrusionDepth);

  if (worst > 0) {
    // Fully clear: true clearance is the rect-boundary distance to the
    // containing outline ring and to every cutout edge (samples alone can
    // overstate it when an edge passes near a footprint side).
    const rectEdges: Array<[Pt, Pt]> = [
      [{ x: rect.minX, y: rect.minY }, { x: rect.maxX, y: rect.minY }],
      [{ x: rect.maxX, y: rect.minY }, { x: rect.maxX, y: rect.maxY }],
      [{ x: rect.maxX, y: rect.maxY }, { x: rect.minX, y: rect.maxY }],
      [{ x: rect.minX, y: rect.maxY }, { x: rect.minX, y: rect.minY }],
    ];
    const containing = rings.filter((ring) => pointInPolygon(box.center[0], box.center[1], ring));
    let best = worst;
    for (const ring of [...containing, ...cuts]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        // Bbox prefilter: edge farther than current best cannot improve it.
        const dx = Math.max(rect.minX - Math.max(a.x, b.x), Math.min(a.x, b.x) - rect.maxX, 0);
        const dy = Math.max(rect.minY - Math.max(a.y, b.y), Math.min(a.y, b.y) - rect.maxY, 0);
        if (Math.hypot(dx, dy) >= best) continue;
        for (const [c, d] of rectEdges) best = Math.min(best, segmentSegmentDist(a, b, c, d));
      }
    }
    worst = best;
  }
  if (!Number.isFinite(worst)) return { clearanceMm: null, overhangs: false };
  const clearanceMm = Math.abs(worst) <= EDGE_EPS_MM ? 0 : worst;
  return { clearanceMm, overhangs: clearanceMm < 0 };
}

export type FitComponentIndex = SpatialIndex<FitComponent>;

/**
 * Build the component R-tree ONCE per board/component set and pass it to
 * every evaluateAccessoryFit call. Rebuilding per accessory made fit cost
 * O(accessories x components) on every nudge.
 */
export function buildFitComponentIndex(components: readonly FitComponent[]): FitComponentIndex {
  return SpatialIndex.bulkLoad(components.map((c) => ({
    minX: c.box.min[0], minY: c.box.min[1], maxX: c.box.max[0], maxY: c.box.max[1], item: c,
  })));
}

export function evaluateAccessoryFit(args: {
  accessory: UserAccessory;
  lookup: AnchorLookup;
  localBounds?: AccessoryLocalBoundsMm | null;
  /** Model-local mesh triangles (mm); enables exact BVH clearance. */
  localTriangles?: readonly TriangleMm[] | null;
  components: readonly FitComponent[];
  /** Prebuilt index over `components` (see buildFitComponentIndex). When
   *  omitted one is built for this call only. */
  componentIndex?: FitComponentIndex;
  outlines?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;
  cutouts?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;
  /** Neighbourhood search radius beyond the accessory box (mm). */
  searchRadiusMm?: number;
  limit?: number;
}): AccessoryFitReport {
  const { box, estimated, warning } = accessoryWorldBoxMm(args.accessory, args.lookup, args.localBounds);
  const limit = Math.min(50, Math.max(1, args.limit ?? 12));
  const radius = Math.max(1, args.searchRadiusMm ?? 15);
  const index = args.componentIndex ?? buildFitComponentIndex(args.components);
  const candidates = index.search({
    minX: box.min[0] - radius, minY: box.min[1] - radius,
    maxX: box.max[0] + radius, maxY: box.max[1] + radius,
  }).map((e) => e.item);
  const bvh = args.localTriangles?.length
    ? new TriangleBvh(transformLocalTrianglesMm(args.accessory, args.lookup, args.localTriangles))
    : null;
  const anchorRef = args.accessory.anchor.kind === 'component'
    ? args.accessory.anchor.refDes.trim().toLowerCase()
    : null;
  const entries: FitEntry[] = candidates.map((c) => {
    const gx = axisGap(box.min[0], box.max[0], c.box.min[0], c.box.max[0]);
    const gy = axisGap(box.min[1], box.max[1], c.box.min[1], c.box.max[1]);
    const gz = axisGap(box.min[2], box.max[2], c.box.min[2], c.box.max[2]);
    const overlap = Math.min(
      axisOverlap(box.min[0], box.max[0], c.box.min[0], c.box.max[0]),
      axisOverlap(box.min[1], box.max[1], c.box.min[1], c.box.max[1]),
      axisOverlap(box.min[2], box.max[2], c.box.min[2], c.box.max[2]),
    );
    const componentBvh = bvh && c.trianglesMm?.length
      ? componentBvhCache.getOrBuild(c.meshKey ?? c.id, c.trianglesMm)
      : null;
    const exactClearance = bvh
      ? (componentBvh ? bvh.distanceToBvhMm(componentBvh) : bvh.distanceToBoxMm(c.box))
      : null;
    return {
      componentId: c.id,
      refDes: c.refDes,
      clearance3dMm: exactClearance ?? Math.hypot(gx, gy, gz),
      clearanceXyMm: Math.hypot(gx, gy),
      overlapDepthMm: Math.max(0, overlap),
      // Exact mesh intersection wins; AABB overlap alone no longer flags
      // a collision when the mesh is known to clear the component box.
      collision: exactClearance !== null ? exactClearance <= 1e-9 : overlap > 1e-6,
      isAnchor: anchorRef !== null && c.refDes.trim().toLowerCase() === anchorRef,
      exactMesh: exactClearance !== null,
      exactMeshBoth: Boolean(componentBvh),
    };
  }).sort((a, b) => (a.collision === b.collision
    ? a.clearance3dMm - b.clearance3dMm
    : a.collision ? -1 : 1));
  const nonAnchor = entries.filter((e) => !e.isAnchor);
  const edge = boardEdgeClearanceMm(box, args.outlines ?? [], args.cutouts ?? []);
  return {
    box,
    estimated,
    warning,
    entries: entries.slice(0, limit),
    minClearanceMm: nonAnchor.length > 0 ? nonAnchor[0].clearance3dMm : null,
    nearestRefDes: nonAnchor.length > 0 ? nonAnchor[0].refDes : null,
    collisionCount: nonAnchor.filter((e) => e.collision).length,
    candidateCount: candidates.length,
    truncated: entries.length > limit,
    boardEdgeClearanceMm: edge.clearanceMm,
    overhangsBoard: edge.overhangs,
    caveat: entries.some((e) => e.exactMeshBoth) ? FIT_CAVEAT_EXACT_MESH_BOTH : bvh ? FIT_CAVEAT_EXACT_MESH : FIT_CAVEAT,
    exactMesh: Boolean(bvh),
  };
}

// ---------------------------------------------------------------- snap ----

export type SnapTargetKind = 'pin' | 'pad' | 'board-edge' | 'component';
export interface SnapTarget {
  kind: SnapTargetKind;
  label: string;
  xMm: number;
  yMm: number;
  /** Yaw to align accessory rotationDeg[1] to, when meaningful. */
  rotationDeg?: number;
  refDes?: string;
}

/**
 * Snap targets from parsed IPC geometry: component centres, package pins
 * (placement transform incl. bottom mirror), pads, and board outline
 * vertices + edge midpoints (edge angle as yaw). Bounded + deduped.
 */
export function buildSnapTargets(
  ipc: IpcBoardGeometry | null,
  opts: {
    nearXMm?: number; nearYMm?: number; radiusMm?: number; limit?: number;
    /** Restrict to these kinds BEFORE the limit cap applies. */
    kinds?: readonly SnapTargetKind[];
    /** Case-insensitive substring match on label/refDes, before the cap. */
    query?: string;
  } = {},
): SnapTarget[] {
  if (!ipc) return [];
  const out: SnapTarget[] = [];
  const pkgByName = new Map(ipc.packages.map((p) => [p.name, p]));
  for (const comp of ipc.components) {
    out.push({
      kind: 'component', label: `${comp.refDes} centre`,
      xMm: comp.x, yMm: comp.y, rotationDeg: comp.rotationDeg, refDes: comp.refDes,
    });
    const pkg = pkgByName.get(comp.packageRef);
    if (pkg) {
      for (const pin of pkg.pins) {
        const local = rotateOffsetMm(pin.x, pin.y, comp.rotationDeg, Boolean(comp.mirror));
        out.push({
          kind: 'pin', label: `${comp.refDes}.${pin.number}`,
          xMm: comp.x + local.x, yMm: comp.y + local.y,
          rotationDeg: comp.rotationDeg, refDes: comp.refDes,
        });
      }
    }
  }
  for (const pad of ipc.pads) {
    out.push({
      kind: 'pad',
      label: pad.componentRef ? `${pad.componentRef}.${pad.pin ?? 'pad'}` : (pad.net ? `pad ${pad.net}` : 'pad'),
      xMm: pad.x, yMm: pad.y, rotationDeg: pad.rotationDeg,
      ...(pad.componentRef ? { refDes: pad.componentRef } : {}),
    });
  }
  const outlines = ipc.profileOutlines?.length ? ipc.profileOutlines : [ipc.profileOutline];
  for (const ring of outlines) {
    if (!ring || ring.length < 2) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const angle = Math.atan2(b.y - a.y, b.x - a.x) / DEG;
      out.push({ kind: 'board-edge', label: `Board edge (${a.x.toFixed(1)}, ${a.y.toFixed(1)})`, xMm: a.x, yMm: a.y, rotationDeg: angle });
      out.push({
        kind: 'board-edge', label: 'Board edge midpoint',
        xMm: (a.x + b.x) / 2, yMm: (a.y + b.y) / 2, rotationDeg: angle,
      });
    }
  }
  const query = opts.query?.trim().toLowerCase() ?? '';
  const filtered = out.filter((t) => (
    (!opts.kinds || opts.kinds.length === 0 || opts.kinds.includes(t.kind))
    && (!query || t.label.toLowerCase().includes(query)
      || (t.refDes ?? '').toLowerCase().includes(query))
  ));
  const seen = new Set<string>();
  const deduped = filtered.filter((t) => {
    const key = `${t.kind}|${t.label}|${t.xMm.toFixed(4)}|${t.yMm.toFixed(4)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return Number.isFinite(t.xMm) && Number.isFinite(t.yMm);
  });
  const limit = Math.min(500, Math.max(1, opts.limit ?? 200));
  if (opts.nearXMm !== undefined && opts.nearYMm !== undefined) {
    const radius = opts.radiusMm ?? 25;
    return deduped
      .map((t) => ({ t, d: Math.hypot(t.xMm - opts.nearXMm!, t.yMm - opts.nearYMm!) }))
      .filter(({ d }) => d <= radius)
      .sort((a, b) => a.d - b.d)
      .slice(0, limit)
      .map(({ t }) => t);
  }
  return deduped.slice(0, limit);
}

export function normalizeYawDeg(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/**
 * Exact snap: accessory origin lands on the target board XY. Component-
 * anchored accessories invert the anchor rotation/mirror so dx/dy are exact;
 * dz and (unless alignRotation) rotation are preserved. Locked = no-op.
 * Caller records undo history before applying.
 */
export function snapAccessoryToTarget(
  acc: UserAccessory,
  target: SnapTarget,
  lookup: AnchorLookup,
  opts: { alignRotation?: boolean } = {},
): UserAccessory {
  if (acc.locked) return acc;
  const yaw = opts.alignRotation && target.rotationDeg !== undefined
    ? normalizeYawDeg(target.rotationDeg)
    : null;
  let anchor: AccessoryAnchor;
  if (acc.anchor.kind === 'board') {
    anchor = {
      ...acc.anchor,
      xMm: target.xMm,
      yMm: target.yMm,
      rotationDeg: yaw === null
        ? [...acc.anchor.rotationDeg] as [number, number, number]
        : [acc.anchor.rotationDeg[0], yaw, acc.anchor.rotationDeg[2]],
    };
  } else {
    const comp = lookup.findComponent(acc.anchor.refDes);
    const box = comp ? lookup.getComponentBox(comp.id) : null;
    if (!comp || !box) return acc;
    const cxMm = box.center[0] * 1000;
    const cyMm = -box.center[2] * 1000;
    const want = { x: target.xMm - cxMm, y: target.yMm - cyMm };
    // Invert rotateOffsetMm(dx, dy, rot, mirror): unrotate, then unmirror.
    const unrot = rotateOffsetMm(want.x, want.y, -(comp.rotationDeg ?? 0), false);
    const dxMm = acc.side === 'BOTTOM' ? -unrot.x : unrot.x;
    // rotationDeg[1] is relative to component yaw in resolveAccessoryTransform.
    const relYaw = yaw === null ? null : normalizeYawDeg(yaw - (comp.rotationDeg ?? 0));
    anchor = {
      ...acc.anchor,
      dxMm,
      dyMm: unrot.y,
      rotationDeg: relYaw === null
        ? [...acc.anchor.rotationDeg] as [number, number, number]
        : [acc.anchor.rotationDeg[0], relYaw, acc.anchor.rotationDeg[2]],
    };
  }
  return { ...acc, anchor, updatedAt: Date.now() };
}

/** Accessory-centre board XY (mm), for snap-target neighbourhood queries. */
export function accessoryBoardXyMm(
  acc: UserAccessory,
  lookup: AnchorLookup,
): { xMm: number; yMm: number } {
  const tf = resolveAccessoryTransform(acc, lookup);
  return { xMm: tf.positionM[0] * 1000, yMm: -tf.positionM[2] * 1000 };
}

// ------------------------------------------------------------- measure ----

export interface AccessoryMeasureResult {
  label: string;
  centerDistanceMm: number;
  xyDistanceMm: number;
  dxMm: number;
  dyMm: number;
  dzMm: number;
  clearance3dMm: number;
  clearanceXyMm: number;
  estimated: boolean;
}

export function measureAccessoryToBox(
  acc: UserAccessory,
  lookup: AnchorLookup,
  localBounds: AccessoryLocalBoundsMm | null | undefined,
  otherLabel: string,
  otherBox: BoxMm,
): AccessoryMeasureResult {
  const { box, estimated } = accessoryWorldBoxMm(acc, lookup, localBounds);
  const dxMm = otherBox.center[0] - box.center[0];
  const dyMm = otherBox.center[1] - box.center[1];
  const dzMm = otherBox.center[2] - box.center[2];
  const gx = axisGap(box.min[0], box.max[0], otherBox.min[0], otherBox.max[0]);
  const gy = axisGap(box.min[1], box.max[1], otherBox.min[1], otherBox.max[1]);
  const gz = axisGap(box.min[2], box.max[2], otherBox.min[2], otherBox.max[2]);
  return {
    label: `${acc.bom?.refDes || acc.label} → ${otherLabel}`,
    centerDistanceMm: Math.hypot(dxMm, dyMm, dzMm),
    xyDistanceMm: Math.hypot(dxMm, dyMm),
    dxMm, dyMm, dzMm,
    clearance3dMm: Math.hypot(gx, gy, gz),
    clearanceXyMm: Math.hypot(gx, gy),
    estimated,
  };
}

// ------------------------------------------------------ seat on surface ----

export interface SeatOnSurfaceResult {
  accessory: UserAccessory;
  deltaMm: number;
  estimated: boolean;
  skippedLocked: boolean;
}

/**
 * Drop or raise an accessory along its side normal (dzMm / zOffsetMm) so the
 * lowest rotated/scaled face sits flush against the board surface or anchor top
 * (TOP: box.min[z] === anchorFaceZ; BOTTOM: box.max[z] === anchorFaceZ).
 * Uses `localBounds` when loaded, otherwise flags `estimated: true`.
 */
export function seatAccessoryOnSurface(
  acc: UserAccessory,
  lookup: AnchorLookup,
  localBounds?: AccessoryLocalBoundsMm | null,
): SeatOnSurfaceResult {
  if (acc.locked) {
    return { accessory: acc, deltaMm: 0, estimated: !localBounds, skippedLocked: true };
  }
  const { box, estimated } = accessoryWorldBoxMm(acc, lookup, localBounds);
  const halfThickMm = Math.max(0.1, (lookup.boardThicknessMm ?? 1.6) / 2);
  let targetFaceZMm = acc.side === 'BOTTOM' ? -halfThickMm : halfThickMm;
  if (acc.anchor.kind === 'component') {
    const comp = lookup.findComponent(acc.anchor.refDes);
    const compBox = comp ? lookup.getComponentBox(comp.id) : null;
    if (comp && compBox) {
      targetFaceZMm = (acc.side === 'BOTTOM' ? compBox.min[1] : compBox.max[1]) * 1000;
    }
  }
  // For TOP, raise/lower so box.min[2] == targetFaceZMm (delta > 0 lifts up).
  // For BOTTOM, zSign is -1 so moving outward along -Y corresponds to +dzMm.
  const deltaMm = acc.side === 'BOTTOM'
    ? (box.max[2] - targetFaceZMm)
    : (targetFaceZMm - box.min[2]);
  const anchor: AccessoryAnchor = acc.anchor.kind === 'component'
    ? { ...acc.anchor, dzMm: Number((acc.anchor.dzMm + deltaMm).toFixed(4)) }
    : { ...acc.anchor, zOffsetMm: Number((acc.anchor.zOffsetMm + deltaMm).toFixed(4)) };
  return {
    accessory: { ...acc, anchor, updatedAt: Date.now() },
    deltaMm,
    estimated,
    skippedLocked: false,
  };
}

// ----------------------------------------- accessory-to-accessory fit ----

export interface AccessoryPairFitEntry {
  idA: string;
  idB: string;
  labelA: string;
  labelB: string;
  clearance3dMm: number;
  clearanceXyMm: number;
  overlapDepthMm: number;
  collision: boolean;
  lockedPair: boolean;
  estimated: boolean;
}

export interface AccessoryToAccessoryReport {
  pairs: AccessoryPairFitEntry[];
  collisionCount: number;
  collidingIds: Set<string>;
  /** Hidden accessories are excluded from collision checks (view-only rule). */
  skippedHiddenCount: number;
  truncated: boolean;
  caveat: string;
}

/**
 * Spatially bounded accessory-to-accessory AABB collision/clearance check.
 * Explicit rules:
 * - Hidden accessories (`visible === false`) are excluded (`skippedHiddenCount`).
 * - Locked accessories DO participate (so collisions against fixed hardware
 *   are still caught); such pairs are flagged `lockedPair: true`.
 */
export function evaluateAccessoryToAccessoryFit(args: {
  accessories: readonly UserAccessory[];
  lookup: AnchorLookup;
  modelBoundsMm?: ReadonlyMap<string, AccessoryLocalBoundsMm>;
  searchRadiusMm?: number;
  limit?: number;
}): AccessoryToAccessoryReport {
  const limit = Math.min(100, Math.max(1, args.limit ?? 40));
  const radius = Math.max(0.5, args.searchRadiusMm ?? 10);
  const visible = args.accessories.filter((a) => a.visible);
  const skippedHiddenCount = args.accessories.length - visible.length;
  if (visible.length < 2) {
    return {
      pairs: [],
      collisionCount: 0,
      collidingIds: new Set(),
      skippedHiddenCount,
      truncated: false,
      caveat: FIT_CAVEAT,
    };
  }
  const items = visible.map((acc) => {
    const local = args.modelBoundsMm?.get(acc.modelId) ?? null;
    const { box, estimated } = accessoryWorldBoxMm(acc, args.lookup, local);
    return { acc, box, estimated };
  });
  const idx = SpatialIndex.bulkLoad(items.map((it) => ({
    minX: it.box.min[0], minY: it.box.min[1],
    maxX: it.box.max[0], maxY: it.box.max[1],
    item: it,
  })));
  const seen = new Set<string>();
  const all: AccessoryPairFitEntry[] = [];
  for (const a of items) {
    const hits = idx.search({
      minX: a.box.min[0] - radius, minY: a.box.min[1] - radius,
      maxX: a.box.max[0] + radius, maxY: a.box.max[1] + radius,
    });
    for (const h of hits) {
      const b = h.item;
      if (a.acc.id === b.acc.id) continue;
      const key = a.acc.id < b.acc.id ? `${a.acc.id}|${b.acc.id}` : `${b.acc.id}|${a.acc.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const gx = axisGap(a.box.min[0], a.box.max[0], b.box.min[0], b.box.max[0]);
      const gy = axisGap(a.box.min[1], a.box.max[1], b.box.min[1], b.box.max[1]);
      const gz = axisGap(a.box.min[2], a.box.max[2], b.box.min[2], b.box.max[2]);
      const overlap = Math.min(
        axisOverlap(a.box.min[0], a.box.max[0], b.box.min[0], b.box.max[0]),
        axisOverlap(a.box.min[1], a.box.max[1], b.box.min[1], b.box.max[1]),
        axisOverlap(a.box.min[2], a.box.max[2], b.box.min[2], b.box.max[2]),
      );
      all.push({
        idA: a.acc.id,
        idB: b.acc.id,
        labelA: a.acc.label,
        labelB: b.acc.label,
        clearance3dMm: Math.hypot(gx, gy, gz),
        clearanceXyMm: Math.hypot(gx, gy),
        overlapDepthMm: Math.max(0, overlap),
        collision: overlap > 1e-6,
        lockedPair: Boolean(a.acc.locked || b.acc.locked),
        estimated: a.estimated || b.estimated,
      });
    }
  }
  all.sort((a, b) => (a.collision === b.collision
    ? a.clearance3dMm - b.clearance3dMm
    : a.collision ? -1 : 1));
  const collidingIds = new Set<string>();
  let collisionCount = 0;
  for (const p of all) {
    if (p.collision) {
      collisionCount += 1;
      collidingIds.add(p.idA);
      collidingIds.add(p.idB);
    }
  }
  return {
    pairs: all.slice(0, limit),
    collisionCount,
    collidingIds,
    skippedHiddenCount,
    truncated: all.length > limit,
    caveat: FIT_CAVEAT,
  };
}

// -------------------------------------------------- max-Z height envelope ----

export interface HeightEnvelopeItem {
  id: string;
  label: string;
  kind: 'accessory' | 'component';
  side: 'TOP' | 'BOTTOM';
  /** Height extending outward from the board's surface face (mm). */
  heightAboveSurfaceMm: number;
  protrusionMm: number;
  exceedsLimit: boolean;
  estimated: boolean;
}

export interface HeightEnvelopeReport {
  maxHeightMm: number | null;
  topMaxMm: number;
  bottomMaxMm: number;
  totalStackMm: number;
  exceedingItems: HeightEnvelopeItem[];
  tallestTop: HeightEnvelopeItem | null;
  tallestBottom: HeightEnvelopeItem | null;
  estimated: boolean;
}

export function evaluateHeightEnvelope(args: {
  accessories: readonly UserAccessory[];
  lookup: AnchorLookup;
  modelBoundsMm?: ReadonlyMap<string, AccessoryLocalBoundsMm>;
  components?: readonly FitComponent[];
  maxHeightMm?: number | null;
}): HeightEnvelopeReport {
  const halfThickMm = Math.max(0.1, (args.lookup.boardThicknessMm ?? 1.6) / 2);
  const limit = args.maxHeightMm !== null && args.maxHeightMm !== undefined && Number.isFinite(args.maxHeightMm) && args.maxHeightMm > 0
    ? args.maxHeightMm
    : null;
  const items: HeightEnvelopeItem[] = [];
  let anyEstimated = false;

  for (const acc of args.accessories) {
    if (!acc.visible) continue;
    const { box, estimated } = accessoryWorldBoxMm(acc, args.lookup, args.modelBoundsMm?.get(acc.modelId) ?? null);
    if (estimated) anyEstimated = true;
    const topH = Math.max(0, box.max[2] - halfThickMm);
    const botH = Math.max(0, -halfThickMm - box.min[2]);
    const h = acc.side === 'BOTTOM' ? botH : topH;
    const protrusion = limit !== null ? Math.max(0, h - limit) : 0;
    items.push({
      id: acc.id,
      label: acc.label,
      kind: 'accessory',
      side: acc.side,
      heightAboveSurfaceMm: h,
      protrusionMm: protrusion,
      exceedsLimit: limit !== null && protrusion > 1e-6,
      estimated,
    });
  }

  for (const comp of args.components ?? []) {
    if (args.lookup.removedComponentIds?.has(comp.id)) continue;
    const topH = Math.max(0, comp.box.max[2] - halfThickMm);
    const botH = Math.max(0, -halfThickMm - comp.box.min[2]);
    const isBottom = botH > topH;
    const h = isBottom ? botH : topH;
    const protrusion = limit !== null ? Math.max(0, h - limit) : 0;
    items.push({
      id: comp.id,
      label: comp.refDes,
      kind: 'component',
      side: isBottom ? 'BOTTOM' : 'TOP',
      heightAboveSurfaceMm: h,
      protrusionMm: protrusion,
      exceedsLimit: limit !== null && protrusion > 1e-6,
      estimated: false,
    });
  }

  const topItems = items.filter((i) => i.side === 'TOP').sort((a, b) => b.heightAboveSurfaceMm - a.heightAboveSurfaceMm);
  const botItems = items.filter((i) => i.side === 'BOTTOM').sort((a, b) => b.heightAboveSurfaceMm - a.heightAboveSurfaceMm);
  const topMaxMm = topItems[0]?.heightAboveSurfaceMm ?? 0;
  const bottomMaxMm = botItems[0]?.heightAboveSurfaceMm ?? 0;
  const exceedingItems = items.filter((i) => i.exceedsLimit).sort((a, b) => b.protrusionMm - a.protrusionMm);

  return {
    maxHeightMm: limit,
    topMaxMm,
    bottomMaxMm,
    totalStackMm: topMaxMm + halfThickMm * 2 + bottomMaxMm,
    exceedingItems,
    tallestTop: topItems[0] ?? null,
    tallestBottom: botItems[0] ?? null,
    estimated: anyEstimated,
  };
}

// -------------------------------------------------- camera focus helper ----

/**
 * Compute a smooth 3/4 camera pose framing an accessory world box (world metres, Y up).
 */
export function cameraPoseForAccessory(
  acc: UserAccessory,
  lookup: AnchorLookup,
  localBounds?: AccessoryLocalBoundsMm | null,
): { position: [number, number, number]; target: [number, number, number] } {
  const { box } = accessoryWorldBoxMm(acc, lookup, localBounds);
  const gBox = boardMmBoxToGeometryBox(box);
  const dx = Math.max(0.004, gBox.max[0] - gBox.min[0]);
  const dy = Math.max(0.004, gBox.max[1] - gBox.min[1]);
  const dz = Math.max(0.004, gBox.max[2] - gBox.min[2]);
  const diag = Math.hypot(dx, dy, dz);
  const dist = Math.max(0.025, diag * 2.8);
  const signY = acc.side === 'BOTTOM' ? -1 : 1;
  return {
    target: gBox.center,
    position: [
      gBox.center[0] + dist * 0.55,
      gBox.center[1] + signY * dist * 0.62,
      gBox.center[2] + dist * 0.55,
    ],
  };
}
