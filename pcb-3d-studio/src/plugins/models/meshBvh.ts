/**
 * Triangle BVH for exact accessory-mesh clearance.
 *
 * The AABB fit check over-reports interference for rotated/concave
 * accessories. When the overlay has parsed the accessory mesh, its
 * triangles (board mm, world frame) go into this BVH and clearance to a
 * component AABB is the true minimum triangle-to-box distance (0 when
 * any triangle intersects the box), pruned by node bounds. Component
 * geometry is still its GLB AABB — exact on the accessory side only.
 */

export type Vec3Mm = [number, number, number];
export interface TriangleMm {
  a: Vec3Mm;
  b: Vec3Mm;
  c: Vec3Mm;
}
export interface BoxMmLike {
  min: Vec3Mm;
  max: Vec3Mm;
}

interface BvhNode {
  min: Vec3Mm;
  max: Vec3Mm;
  left: BvhNode | null;
  right: BvhNode | null;
  /** Triangle indices when leaf. */
  tris: number[] | null;
}

const LEAF_SIZE = 8;

function triBounds(tri: TriangleMm): { min: Vec3Mm; max: Vec3Mm } {
  return {
    min: [
      Math.min(tri.a[0], tri.b[0], tri.c[0]),
      Math.min(tri.a[1], tri.b[1], tri.c[1]),
      Math.min(tri.a[2], tri.b[2], tri.c[2]),
    ],
    max: [
      Math.max(tri.a[0], tri.b[0], tri.c[0]),
      Math.max(tri.a[1], tri.b[1], tri.c[1]),
      Math.max(tri.a[2], tri.b[2], tri.c[2]),
    ],
  };
}

export class TriangleBvh {
  readonly triangleCount: number;
  private readonly tris: TriangleMm[];
  private readonly root: BvhNode | null;

  constructor(triangles: readonly TriangleMm[]) {
    this.tris = triangles.filter((t) =>
      [...t.a, ...t.b, ...t.c].every(Number.isFinite));
    this.triangleCount = this.tris.length;
    this.root = this.tris.length
      ? this.build(this.tris.map((_, i) => i))
      : null;
  }

  private build(indices: number[]): BvhNode {
    const min: Vec3Mm = [Infinity, Infinity, Infinity];
    const max: Vec3Mm = [-Infinity, -Infinity, -Infinity];
    const centroidMin: Vec3Mm = [Infinity, Infinity, Infinity];
    const centroidMax: Vec3Mm = [-Infinity, -Infinity, -Infinity];
    for (const i of indices) {
      const bounds = triBounds(this.tris[i]);
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], bounds.min[axis]);
        max[axis] = Math.max(max[axis], bounds.max[axis]);
        const centroid = (bounds.min[axis] + bounds.max[axis]) / 2;
        centroidMin[axis] = Math.min(centroidMin[axis], centroid);
        centroidMax[axis] = Math.max(centroidMax[axis], centroid);
      }
    }
    if (indices.length <= LEAF_SIZE) {
      return { min, max, left: null, right: null, tris: indices };
    }
    let axis = 0;
    let bestExtent = -1;
    for (let a = 0; a < 3; a++) {
      const extent = centroidMax[a] - centroidMin[a];
      if (extent > bestExtent) {
        bestExtent = extent;
        axis = a;
      }
    }
    if (bestExtent <= 1e-9) {
      return { min, max, left: null, right: null, tris: indices };
    }
    const sorted = [...indices].sort((i, j) => {
      const bi = triBounds(this.tris[i]);
      const bj = triBounds(this.tris[j]);
      return (bi.min[axis] + bi.max[axis]) - (bj.min[axis] + bj.max[axis]);
    });
    const mid = Math.floor(sorted.length / 2);
    return {
      min,
      max,
      left: this.build(sorted.slice(0, mid)),
      right: this.build(sorted.slice(mid)),
      tris: null,
    };
  }

  /** World bounds, or null for an empty mesh. */
  get bounds(): BoxMmLike | null {
    return this.root ? { min: [...this.root.min] as Vec3Mm, max: [...this.root.max] as Vec3Mm } : null;
  }

  /**
   * Exact minimum distance to another triangle mesh (0 = intersect/touch).
   * BVH node pairs are pruned by their AABB gap, so cost tracks the closest
   * region rather than the full triangle cross-product.
   */
  distanceToBvhMm(other: TriangleBvh): number {
    if (!this.root || !other.root) return Infinity;
    let best = Infinity;
    const stack: Array<[BvhNode, BvhNode]> = [[this.root, other.root]];
    while (stack.length) {
      const [a, b] = stack.pop()!;
      if (boxDistanceMm(a, b) >= best) continue;
      if (a.tris && b.tris) {
        for (const i of a.tris) {
          for (const j of b.tris) {
            const d = triangleTriangleDistanceMm(this.tris[i], other.tris[j]);
            if (d < best) best = d;
            if (best === 0) return 0;
          }
        }
      } else if (a.tris) {
        if (b.left) stack.push([a, b.left]);
        if (b.right) stack.push([a, b.right]);
      } else if (b.tris) {
        if (a.left) stack.push([a.left, b]);
        if (a.right) stack.push([a.right, b]);
      } else {
        if (a.left && b.left) stack.push([a.left, b.left]);
        if (a.left && b.right) stack.push([a.left, b.right]);
        if (a.right && b.left) stack.push([a.right, b.left]);
        if (a.right && b.right) stack.push([a.right, b.right]);
      }
    }
    return best;
  }

  /** Exact minimum distance from any triangle to the box (0 = intersect). */
  distanceToBoxMm(box: BoxMmLike): number {
    if (!this.root) return Infinity;
    let best = Infinity;
    const stack: BvhNode[] = [this.root];
    while (stack.length) {
      const node = stack.pop()!;
      if (boxDistanceMm(node, box) >= best) continue;
      if (node.tris) {
        for (const i of node.tris) {
          const d = triangleBoxDistanceMm(this.tris[i], box);
          if (d < best) best = d;
          if (best === 0) return 0;
        }
      } else {
        if (node.left) stack.push(node.left);
        if (node.right) stack.push(node.right);
      }
    }
    return best;
  }
}

export function boxDistanceMm(a: BoxMmLike, b: BoxMmLike): number {
  let sum = 0;
  for (let axis = 0; axis < 3; axis++) {
    const gap = Math.max(a.min[axis] - b.max[axis], b.min[axis] - a.max[axis], 0);
    sum += gap * gap;
  }
  return Math.sqrt(sum);
}

function clampToBox(p: Vec3Mm, box: BoxMmLike): Vec3Mm {
  return [
    Math.max(box.min[0], Math.min(box.max[0], p[0])),
    Math.max(box.min[1], Math.min(box.max[1], p[1])),
    Math.max(box.min[2], Math.min(box.max[2], p[2])),
  ];
}

function pointInBox(p: Vec3Mm, box: BoxMmLike): boolean {
  return p[0] >= box.min[0] && p[0] <= box.max[0]
    && p[1] >= box.min[1] && p[1] <= box.max[1]
    && p[2] >= box.min[2] && p[2] <= box.max[2];
}

function sub(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot(a: Vec3Mm, b: Vec3Mm): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function length(a: Vec3Mm): number {
  return Math.sqrt(dot(a, a));
}

/** Closest distance from point to triangle (Ericson, RTCD 5.1.5). */
export function pointTriangleDistanceMm(p: Vec3Mm, tri: TriangleMm): number {
  const ab = sub(tri.b, tri.a);
  const ac = sub(tri.c, tri.a);
  const ap = sub(p, tri.a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  let closest: Vec3Mm;
  if (d1 <= 0 && d2 <= 0) {
    closest = tri.a;
  } else {
    const bp = sub(p, tri.b);
    const d3 = dot(ab, bp);
    const d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) {
      closest = tri.b;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        closest = [tri.a[0] + v * ab[0], tri.a[1] + v * ab[1], tri.a[2] + v * ab[2]];
      } else {
        const cp = sub(p, tri.c);
        const d5 = dot(ab, cp);
        const d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) {
          closest = tri.c;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            closest = [tri.a[0] + w * ac[0], tri.a[1] + w * ac[1], tri.a[2] + w * ac[2]];
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
              const bc = sub(tri.c, tri.b);
              closest = [tri.b[0] + w * bc[0], tri.b[1] + w * bc[1], tri.b[2] + w * bc[2]];
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom;
              const w = vc * denom;
              closest = [
                tri.a[0] + ab[0] * v + ac[0] * w,
                tri.a[1] + ab[1] * v + ac[1] * w,
                tri.a[2] + ab[2] * v + ac[2] * w,
              ];
            }
          }
        }
      }
    }
  }
  return length(sub(p, closest));
}

/** Segment-segment closest distance (Ericson, RTCD 5.1.9). */
export function segmentSegmentDistanceMm(
  p1: Vec3Mm, q1: Vec3Mm, p2: Vec3Mm, q2: Vec3Mm,
): number {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s: number;
  let t: number;
  if (a <= 1e-12 && e <= 1e-12) return length(r);
  if (a <= 1e-12) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = dot(d1, r);
    if (e <= 1e-12) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      s = denom > 1e-12 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }
  const c1: Vec3Mm = [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s];
  const c2: Vec3Mm = [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t];
  return length(sub(c1, c2));
}

const BOX_EDGES: Array<[number, number]> = [
  [0, 1], [1, 3], [3, 2], [2, 0],
  [4, 5], [5, 7], [7, 6], [6, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

function boxCorners(box: BoxMmLike): Vec3Mm[] {
  const corners: Vec3Mm[] = [];
  for (let i = 0; i < 8; i++) {
    corners.push([
      i & 1 ? box.max[0] : box.min[0],
      i & 2 ? box.max[1] : box.min[1],
      i & 4 ? box.max[2] : box.min[2],
    ]);
  }
  return corners;
}

/** Separating-axis triangle/AABB intersection test. */
export function triangleIntersectsBox(tri: TriangleMm, box: BoxMmLike): boolean {
  const center: Vec3Mm = [
    (box.min[0] + box.max[0]) / 2,
    (box.min[1] + box.max[1]) / 2,
    (box.min[2] + box.max[2]) / 2,
  ];
  const extents: Vec3Mm = [
    (box.max[0] - box.min[0]) / 2,
    (box.max[1] - box.min[1]) / 2,
    (box.max[2] - box.min[2]) / 2,
  ];
  const v = [sub(tri.a, center), sub(tri.b, center), sub(tri.c, center)];
  // Box axes.
  for (let axis = 0; axis < 3; axis++) {
    const lo = Math.min(v[0][axis], v[1][axis], v[2][axis]);
    const hi = Math.max(v[0][axis], v[1][axis], v[2][axis]);
    if (lo > extents[axis] || hi < -extents[axis]) return false;
  }
  const edges = [sub(v[1], v[0]), sub(v[2], v[1]), sub(v[0], v[2])];
  const normal = cross(edges[0], edges[1]);
  // Triangle plane.
  const planeDist = Math.abs(dot(normal, v[0]));
  const planeRadius = extents[0] * Math.abs(normal[0])
    + extents[1] * Math.abs(normal[1])
    + extents[2] * Math.abs(normal[2]);
  if (planeDist > planeRadius) return false;
  // Edge x box-axis cross products.
  for (const edge of edges) {
    for (let axis = 0; axis < 3; axis++) {
      const unit: Vec3Mm = [0, 0, 0];
      unit[axis] = 1;
      const testAxis = cross(edge, unit);
      if (length(testAxis) < 1e-12) continue;
      const projections = v.map((p) => dot(testAxis, p));
      const radius = extents[0] * Math.abs(testAxis[0])
        + extents[1] * Math.abs(testAxis[1])
        + extents[2] * Math.abs(testAxis[2]);
      if (Math.min(...projections) > radius || Math.max(...projections) < -radius) return false;
    }
  }
  return true;
}

/**
 * Exact triangle-to-AABB distance: 0 on intersection, else the minimum
 * over box corners→triangle, triangle vertices→box, and edge↔edge pairs.
 */
export function triangleBoxDistanceMm(tri: TriangleMm, box: BoxMmLike): number {
  if (triangleIntersectsBox(tri, box)) return 0;
  let best = Infinity;
  for (const vertex of [tri.a, tri.b, tri.c]) {
    if (pointInBox(vertex, box)) return 0;
    best = Math.min(best, length(sub(vertex, clampToBox(vertex, box))));
  }
  const corners = boxCorners(box);
  for (const corner of corners) {
    best = Math.min(best, pointTriangleDistanceMm(corner, tri));
  }
  const triEdges: Array<[Vec3Mm, Vec3Mm]> = [[tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]];
  for (const [p, q] of triEdges) {
    for (const [i, j] of BOX_EDGES) {
      best = Math.min(best, segmentSegmentDistanceMm(p, q, corners[i], corners[j]));
    }
  }
  return best;
}

/** Segment/triangle intersection (Möller–Trumbore, inclusive bounds). */
export function segmentIntersectsTriangle(p: Vec3Mm, q: Vec3Mm, tri: TriangleMm): boolean {
  const dir = sub(q, p);
  const e1 = sub(tri.b, tri.a);
  const e2 = sub(tri.c, tri.a);
  const h = cross(dir, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-12) {
    // Parallel/coplanar: an endpoint or edge crossing still counts.
    if (pointTriangleDistanceMm(p, tri) <= 1e-9 || pointTriangleDistanceMm(q, tri) <= 1e-9) return true;
    const edges: Array<[Vec3Mm, Vec3Mm]> = [[tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]];
    return edges.some(([a, b]) => segmentSegmentDistanceMm(p, q, a, b) <= 1e-9);
  }
  const inv = 1 / det;
  const s = sub(p, tri.a);
  const u = inv * dot(s, h);
  if (u < -1e-9 || u > 1 + 1e-9) return false;
  const r = cross(s, e1);
  const v = inv * dot(dir, r);
  if (v < -1e-9 || u + v > 1 + 1e-9) return false;
  const t = inv * dot(e2, r);
  return t >= -1e-9 && t <= 1 + 1e-9;
}

/**
 * Exact triangle-to-triangle distance: 0 on intersection, else the minimum
 * over vertex-to-triangle and edge-to-edge pairs.
 */
export function triangleTriangleDistanceMm(a: TriangleMm, b: TriangleMm): number {
  const edgesA: Array<[Vec3Mm, Vec3Mm]> = [[a.a, a.b], [a.b, a.c], [a.c, a.a]];
  const edgesB: Array<[Vec3Mm, Vec3Mm]> = [[b.a, b.b], [b.b, b.c], [b.c, b.a]];
  for (const [p, q] of edgesA) if (segmentIntersectsTriangle(p, q, b)) return 0;
  for (const [p, q] of edgesB) if (segmentIntersectsTriangle(p, q, a)) return 0;
  let best = Infinity;
  for (const p of [a.a, a.b, a.c]) best = Math.min(best, pointTriangleDistanceMm(p, b));
  for (const p of [b.a, b.b, b.c]) best = Math.min(best, pointTriangleDistanceMm(p, a));
  for (const [p, q] of edgesA) {
    for (const [r, s] of edgesB) best = Math.min(best, segmentSegmentDistanceMm(p, q, r, s));
  }
  return best;
}

/**
 * Bounded LRU cache of BVHs keyed by caller identity (model hash + transform
 * signature). Keeps repeated fit checks from rebuilding component/accessory
 * BVHs while capping retained triangle memory.
 */
function triangleFingerprint(triangles: readonly TriangleMm[]): string {
  // Full-content fingerprint: a reused key must never resurrect a BVH built
  // for different geometry (e.g. same component id on another board).
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (const tri of triangles) {
    for (const pt of [tri.a, tri.b, tri.c]) {
      for (const value of pt) {
        const q = Math.round(value * 1e6);
        h1 = Math.imul(h1 ^ (q | 0), 0x01000193);
        h2 = Math.imul(h2 ^ Math.floor(q / 4294967296), 0x85ebca6b);
      }
    }
  }
  return `${triangles.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

export class TriangleBvhCache {
  private readonly entries = new Map<string, {
    bvh: TriangleBvh;
    bytes: number;
    source: readonly TriangleMm[];
    fingerprint: string;
  }>();
  private bytes = 0;
  hits = 0;
  misses = 0;

  constructor(
    readonly maxEntries = 32,
    readonly maxBytes = 32 * 1024 * 1024,
  ) {}

  getOrBuild(key: string, triangles: readonly TriangleMm[]): TriangleBvh {
    const cached = this.entries.get(key);
    if (cached && (cached.source === triangles ||
        cached.fingerprint === triangleFingerprint(triangles))) {
      this.hits++;
      cached.source = triangles;
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached.bvh;
    }
    if (cached) {
      this.entries.delete(key);
      this.bytes -= cached.bytes;
    }
    this.misses++;
    const bvh = new TriangleBvh(triangles);
    // 9 float64 coordinates + node overhead estimate per triangle.
    const bytes = bvh.triangleCount * 128;
    if (bytes <= this.maxBytes) {
      this.entries.set(key, { bvh, bytes, source: triangles, fingerprint: triangleFingerprint(triangles) });
      this.bytes += bytes;
      while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
        const oldest = this.entries.keys().next().value;
        if (oldest === undefined) break;
        const evicted = this.entries.get(oldest)!;
        this.entries.delete(oldest);
        this.bytes -= evicted.bytes;
      }
    }
    return bvh;
  }

  stats(): { entries: number; bytes: number; hits: number; misses: number } {
    return { entries: this.entries.size, bytes: this.bytes, hits: this.hits, misses: this.misses };
  }

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
  }
}
