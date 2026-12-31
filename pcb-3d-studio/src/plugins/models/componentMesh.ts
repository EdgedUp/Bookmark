/**
 * Component body-mesh triangles for exact accessory fit.
 *
 * Builds world-frame (board mm) triangles from the package assembly
 * body/lid/seal/thermal solids (terminals excluded — the body is the
 * interference volume), rotated/mirrored by placement and anchored so
 * the mesh XY centre and Z base match the measured component box from
 * the geometry index. Anchoring to the measured box avoids depending
 * on package-origin conventions; shape comes from the resolved spec.
 */
import { buildPackageAssembly } from './packageAssembly';
import type { PackageSpec } from './packageSpec';
import type { BoxMm } from './accessoryFit';
import type { TriangleMm, Vec3Mm } from './meshBvh';

const MAX_TRIANGLES = 4000;

export function componentMeshTriangles(
  spec: PackageSpec,
  box: BoxMm,
  opts: { rotationDeg?: number; side?: string } = {},
): TriangleMm[] {
  let solids;
  try {
    solids = buildPackageAssembly(spec).solids;
  } catch {
    return [];
  }
  const rot = ((opts.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rot); const sin = Math.sin(rot);
  const bottom = (opts.side ?? '').toUpperCase() === 'BOTTOM';
  const mirrorX = bottom ? -1 : 1;
  // Local -> board XY (before anchoring); z stays package-local height.
  const local: TriangleMm[] = [];
  const push = (a: Vec3Mm, b: Vec3Mm, c: Vec3Mm) => {
    if (local.length < MAX_TRIANGLES) local.push({ a, b, c });
  };
  for (const solid of solids) {
    if (solid.role === 'terminal' || solid.role === 'marking') continue;
    const ring = solid.footprintMm;
    if (ring.length < 3) continue;
    const top = solid.topFootprintMm?.length === ring.length ? solid.topFootprintMm : ring;
    const pt = (p: { x: number; y: number }, z: number): Vec3Mm => {
      const x = mirrorX * p.x; const y = p.y;
      return [x * cos - y * sin, x * sin + y * cos, z];
    };
    // Top/bottom fans from ring centroid (body footprints are convex
    // or star-shaped in practice: rect/chamfer/outline).
    const centroid = (pts: Array<{ x: number; y: number }>, z: number) => pt({
      x: pts.reduce((t, p) => t + p.x, 0) / pts.length,
      y: pts.reduce((t, p) => t + p.y, 0) / pts.length,
    }, z);
    const cTop = centroid(top, solid.zTopMm);
    const cBot = centroid(ring, solid.zBottomMm);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const b0 = pt(ring[i], solid.zBottomMm); const b1 = pt(ring[j], solid.zBottomMm);
      const t0 = pt(top[i], solid.zTopMm); const t1 = pt(top[j], solid.zTopMm);
      push(cBot, b1, b0);
      push(cTop, t0, t1);
      push(b0, b1, t1);
      push(b0, t1, t0);
    }
  }
  if (!local.length) return [];
  let minX = Infinity; let maxX = -Infinity;
  let minY = Infinity; let maxY = -Infinity;
  let minZ = Infinity; let maxZ = -Infinity;
  for (const t of local) for (const v of [t.a, t.b, t.c]) {
    minX = Math.min(minX, v[0]); maxX = Math.max(maxX, v[0]);
    minY = Math.min(minY, v[1]); maxY = Math.max(maxY, v[1]);
    minZ = Math.min(minZ, v[2]); maxZ = Math.max(maxZ, v[2]);
  }
  const dx = (box.min[0] + box.max[0]) / 2 - (minX + maxX) / 2;
  const dy = (box.min[1] + box.max[1]) / 2 - (minY + maxY) / 2;
  // Top side: mesh base at box bottom. Bottom side: mesh hangs from
  // box top (height direction flipped).
  const mapZ = (z: number) => bottom
    ? box.max[2] - (z - minZ)
    : box.min[2] + (z - minZ);
  void maxZ;
  const shift = (v: Vec3Mm): Vec3Mm => [v[0] + dx, v[1] + dy, mapZ(v[2])];
  return local.map((t) => ({ a: shift(t.a), b: shift(t.b), c: shift(t.c) }));
}
