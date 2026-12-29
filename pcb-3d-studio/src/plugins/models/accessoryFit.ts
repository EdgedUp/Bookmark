/**
 * Accessory fit / clearance / snap / measure (pure, zero-dependency).
 *
 * ESTIMATED: accessory world bounds are an axis-aligned bounding box (AABB)
 * of the model's local bounds under its transform — not a mesh-accurate
 * interference check. Rotated/non-rectangular models over-report collision;
 * concave models can under-report. Component bounds are likewise GLB AABBs.
 * Treat results as a fit estimate to verify in 3D, never as DRC sign-off.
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
}

export const FIT_CAVEAT =
  'Estimated AABB fit only (accessory + component bounding boxes, not mesh-accurate). Verify interference in 3D.';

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

export function boardEdgeClearanceMm(
  box: BoxMm,
  outlines: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
  cutouts: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>> = [],
): { clearanceMm: number | null; overhangs: boolean } {
  const rings = outlines.filter((r) => r.length >= 3);
  if (rings.length === 0) return { clearanceMm: null, overhangs: false };
  const corners: Array<[number, number]> = [
    [box.min[0], box.min[1]], [box.max[0], box.min[1]],
    [box.max[0], box.max[1]], [box.min[0], box.max[1]],
    [box.center[0], box.center[1]],
  ];
  let worst = Infinity;
  let overhangs = false;
  for (const [x, y] of corners) {
    let bestSigned = -Infinity;
    for (const ring of rings) {
      let d = Infinity;
      for (let i = 0; i < ring.length; i++) {
        d = Math.min(d, distToSegment(x, y, ring[i], ring[(i + 1) % ring.length]));
      }
      const signed = pointInPolygon(x, y, ring) ? d : -d;
      if (signed > bestSigned) bestSigned = signed;
    }
    for (const cut of cutouts) {
      if (cut.length >= 3 && pointInPolygon(x, y, cut)) bestSigned = Math.min(bestSigned, 0);
    }
    if (bestSigned < 0) overhangs = true;
    if (bestSigned < worst) worst = bestSigned;
  }
  return { clearanceMm: Number.isFinite(worst) ? worst : null, overhangs };
}

export function evaluateAccessoryFit(args: {
  accessory: UserAccessory;
  lookup: AnchorLookup;
  localBounds?: AccessoryLocalBoundsMm | null;
  components: readonly FitComponent[];
  outlines?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;
  cutouts?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>;
  /** Neighbourhood search radius beyond the accessory box (mm). */
  searchRadiusMm?: number;
  limit?: number;
}): AccessoryFitReport {
  const { box, estimated, warning } = accessoryWorldBoxMm(args.accessory, args.lookup, args.localBounds);
  const limit = Math.min(50, Math.max(1, args.limit ?? 12));
  const radius = Math.max(1, args.searchRadiusMm ?? 15);
  const index = SpatialIndex.bulkLoad(args.components.map((c) => ({
    minX: c.box.min[0], minY: c.box.min[1], maxX: c.box.max[0], maxY: c.box.max[1], item: c,
  })));
  const candidates = index.search({
    minX: box.min[0] - radius, minY: box.min[1] - radius,
    maxX: box.max[0] + radius, maxY: box.max[1] + radius,
  }).map((e) => e.item);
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
    return {
      componentId: c.id,
      refDes: c.refDes,
      clearance3dMm: Math.hypot(gx, gy, gz),
      clearanceXyMm: Math.hypot(gx, gy),
      overlapDepthMm: Math.max(0, overlap),
      collision: overlap > 1e-6,
      isAnchor: anchorRef !== null && c.refDes.trim().toLowerCase() === anchorRef,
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
    caveat: FIT_CAVEAT,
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
  opts: { nearXMm?: number; nearYMm?: number; radiusMm?: number; limit?: number } = {},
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
  const seen = new Set<string>();
  const deduped = out.filter((t) => {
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
