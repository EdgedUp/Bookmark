/**
 * User-Added 3D Accessory Models (pure data model, math & persistence).
 *
 * Stores standalone uploaded CAD models (.stp/.step/.glb/.gltf/.obj in
 * modelVault IDB) positioned relative to the board or an existing component
 * (e.g., connector spacers anchored to J1) without modifying source IPC-2581
 * XML. Persisted per boardSha256 via boardStorage (file://-safe).
 */
import type { BomRow } from '../../core/pluginTypes';
import type { GeometryBox } from '../../core/geometryIndex';
import {
  readBoardStorageJson,
  writeBoardStorageJson,
} from '../../utils/boardStorage';

export const USER_ACCESSORIES_NAMESPACE = 'dla-pcb3d-user-accessories';
export const USER_ACCESSORIES_SCHEMA_VERSION = 1;

export type AccessorySide = 'TOP' | 'BOTTOM';
export type AccessoryVec3 = [number, number, number];

export type AccessoryAnchor =
  | {
    kind: 'board';
    xMm: number;
    yMm: number;
    zOffsetMm: number;
    rotationDeg: AccessoryVec3;
  }
  | {
    kind: 'component';
    refDes: string;
    dxMm: number;
    dyMm: number;
    dzMm: number;
    rotationDeg: AccessoryVec3;
  };

export interface AccessoryBomMeta {
  refDes: string;
  partNumber: string;
  description?: string;
  manufacturer?: string;
  populate: 'YES' | 'NO';
  qty: number;
  notes?: string;
}

export interface UserAccessory {
  id: string;
  boardSha256: string;
  label: string;
  modelId: string;
  side: AccessorySide;
  anchor: AccessoryAnchor;
  scale: number;
  visible: boolean;
  /** Locked accessories ignore transform edits/nudges/snap (still selectable). */
  locked?: boolean;
  /** Per-accessory opacity 0.05..1 (multiplied by X-ray opacity in overlay). */
  opacity?: number;
  /** Opt-in BOM inclusion (defaults false so purely visual items stay out). */
  includeInBom: boolean;
  bom?: AccessoryBomMeta;
  createdAt: number;
  updatedAt: number;
}

export interface ResolvedAccessoryTransform {
  /** World coordinates in metres (x = boardX, y = up/Z, z = -boardY). */
  positionM: [number, number, number];
  /** Euler rotation in radians (XYZ). */
  rotationRad: [number, number, number];
  scale: number;
  /** Set when anchored to a missing or virtually removed component. */
  warning: string | null;
}

export interface AnchorLookup {
  getComponentBox: (compId: string) => GeometryBox | null;
  findComponent: (refDes: string) => { id: string; refDes: string; side?: string; rotationDeg?: number } | null;
  removedComponentIds?: ReadonlySet<string>;
  boardThicknessMm?: number | null;
}

const DEG_TO_RAD = Math.PI / 180;

export function createAccessoryId(seed = 'acc'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${seed}-${Date.now().toString(36)}-${rand}`;
}

export function clampFinite(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeVec3(raw: unknown, fallback: AccessoryVec3 = [0, 0, 0]): AccessoryVec3 {
  if (!Array.isArray(raw) || raw.length !== 3) return [...fallback] as AccessoryVec3;
  return [
    clampFinite(raw[0], fallback[0]),
    clampFinite(raw[1], fallback[1]),
    clampFinite(raw[2], fallback[2]),
  ];
}

export function normalizeUserAccessory(raw: Partial<UserAccessory> | null | undefined, boardSha256: string): UserAccessory | null {
  if (!raw || typeof raw !== 'object') return null;
  const modelId = typeof raw.modelId === 'string' ? raw.modelId.trim() : '';
  if (!modelId) return null;
  const side: AccessorySide = raw.side === 'BOTTOM' ? 'BOTTOM' : 'TOP';
  const rawAnchor = raw.anchor;
  let anchor: AccessoryAnchor;
  if (rawAnchor && rawAnchor.kind === 'component' && typeof rawAnchor.refDes === 'string' && rawAnchor.refDes.trim()) {
    anchor = {
      kind: 'component',
      refDes: rawAnchor.refDes.trim(),
      dxMm: clampFinite(rawAnchor.dxMm),
      dyMm: clampFinite(rawAnchor.dyMm),
      dzMm: clampFinite(rawAnchor.dzMm),
      rotationDeg: normalizeVec3(rawAnchor.rotationDeg),
    };
  } else {
    const b = rawAnchor && rawAnchor.kind === 'board' ? rawAnchor : null;
    anchor = {
      kind: 'board',
      xMm: clampFinite(b?.xMm),
      yMm: clampFinite(b?.yMm),
      zOffsetMm: clampFinite(b?.zOffsetMm),
      rotationDeg: normalizeVec3(b?.rotationDeg),
    };
  }
  const scaleRaw = clampFinite(raw.scale, 1);
  const scale = scaleRaw > 0.001 && scaleRaw <= 1000 ? scaleRaw : 1;
  const includeInBom = Boolean(raw.includeInBom);
  const bom = raw.bom && typeof raw.bom === 'object'
    ? {
      refDes: String(raw.bom.refDes ?? '').trim(),
      partNumber: String(raw.bom.partNumber ?? '').trim(),
      ...(raw.bom.description ? { description: String(raw.bom.description).trim() } : {}),
      ...(raw.bom.manufacturer ? { manufacturer: String(raw.bom.manufacturer).trim() } : {}),
      populate: (raw.bom.populate === 'NO' ? 'NO' : 'YES') as 'YES' | 'NO',
      qty: Math.max(1, Math.round(clampFinite(raw.bom.qty, 1))),
      ...(raw.bom.notes ? { notes: String(raw.bom.notes).trim() } : {}),
    }
    : undefined;
  const now = Date.now();
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createAccessoryId(),
    boardSha256: typeof raw.boardSha256 === 'string' && raw.boardSha256 ? raw.boardSha256 : boardSha256,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : 'Accessory',
    modelId,
    side,
    anchor,
    scale,
    visible: raw.visible !== false,
    locked: Boolean(raw.locked),
    opacity: Math.min(1, Math.max(0.05, clampFinite(raw.opacity, 1) || 1)),
    includeInBom,
    ...(bom ? { bom } : {}),
    createdAt: clampFinite(raw.createdAt, now),
    updatedAt: clampFinite(raw.updatedAt, now),
  };
}

export function loadUserAccessories(boardKey: string): UserAccessory[] {
  if (!boardKey) return [];
  const raw = readBoardStorageJson<unknown>(USER_ACCESSORIES_NAMESPACE, boardKey);
  if (!Array.isArray(raw)) return [];
  const out: UserAccessory[] = [];
  for (const item of raw) {
    const norm = normalizeUserAccessory(item as Partial<UserAccessory>, boardKey);
    if (norm) out.push(norm);
  }
  return out;
}

export function saveUserAccessories(boardKey: string, items: readonly UserAccessory[]): boolean {
  if (!boardKey) return false;
  return writeBoardStorageJson(USER_ACCESSORIES_NAMESPACE, boardKey, items).ok;
}

/**
 * Rotate a 2D offset (dx, dy) in board mm by `angleDeg` CCW.
 * For BOTTOM side, X is mirrored across the anchor local frame so left/right
 * offsets stay intuitive from the component's perspective.
 */
export function rotateOffsetMm(
  dxMm: number,
  dyMm: number,
  angleDeg: number,
  mirrorX = false,
): { x: number; y: number } {
  const xLocal = mirrorX ? -dxMm : dxMm;
  const rad = angleDeg * DEG_TO_RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: xLocal * c - dyMm * s,
    y: xLocal * s + dyMm * c,
  };
}

/**
 * Resolve a UserAccessory into Three.js world coordinates (metres, Y-up).
 * Coordinate convention matches Rework3DOverlay / VirtualDepopGhostOverlay:
 * worldX = boardXMm / 1000, worldZ = -boardYMm / 1000.
 */
export function resolveAccessoryTransform(
  acc: UserAccessory,
  lookup: AnchorLookup,
): ResolvedAccessoryTransform {
  const halfThickMm = Math.max(0.1, (lookup.boardThicknessMm ?? 1.6) / 2);
  const baseSideY = acc.side === 'BOTTOM' ? -halfThickMm : halfThickMm;
  const zSign = acc.side === 'BOTTOM' ? -1 : 1;

  if (acc.anchor.kind === 'board') {
    const [rx, ry, rz] = acc.anchor.rotationDeg;
    return {
      positionM: [
        acc.anchor.xMm / 1000,
        (baseSideY + zSign * acc.anchor.zOffsetMm) / 1000,
        -acc.anchor.yMm / 1000,
      ],
      rotationRad: [
        (rx + (acc.side === 'BOTTOM' ? 180 : 0)) * DEG_TO_RAD,
        ry * DEG_TO_RAD,
        rz * DEG_TO_RAD,
      ],
      scale: acc.scale,
      warning: null,
    };
  }

  const comp = lookup.findComponent(acc.anchor.refDes);
  const box = comp ? lookup.getComponentBox(comp.id) : null;
  if (!comp || !box) {
    return {
      positionM: [0, (baseSideY + zSign * acc.anchor.dzMm) / 1000, 0],
      rotationRad: [
        (acc.anchor.rotationDeg[0] + (acc.side === 'BOTTOM' ? 180 : 0)) * DEG_TO_RAD,
        acc.anchor.rotationDeg[1] * DEG_TO_RAD,
        acc.anchor.rotationDeg[2] * DEG_TO_RAD,
      ],
      scale: acc.scale,
      warning: `Anchor component "${acc.anchor.refDes}" not found on this board — positioned at origin.`,
    };
  }
  const removed = lookup.removedComponentIds?.has(comp.id) ?? false;
  const compRotDeg = comp.rotationDeg ?? 0;
  const isBottom = acc.side === 'BOTTOM';
  const rotated = rotateOffsetMm(acc.anchor.dxMm, acc.anchor.dyMm, compRotDeg, isBottom);
  const cxMm = box.center[0] * 1000;
  const cyMm = -box.center[2] * 1000;
  const anchorFaceY = isBottom ? box.min[1] : box.max[1];
  const [rx, ry, rz] = acc.anchor.rotationDeg;
  return {
    positionM: [
      (cxMm + rotated.x) / 1000,
      anchorFaceY + (zSign * acc.anchor.dzMm) / 1000,
      -(cyMm + rotated.y) / 1000,
    ],
    rotationRad: [
      (rx + (isBottom ? 180 : 0)) * DEG_TO_RAD,
      (ry + compRotDeg) * DEG_TO_RAD,
      rz * DEG_TO_RAD,
    ],
    scale: acc.scale,
    warning: removed
      ? `Anchor "${comp.refDes}" is virtually removed (what-if).`
      : null,
  };
}

/** Duplicate an accessory with optional X-axis mirroring (handy for L/R spacers). */
export function duplicateAccessory(
  acc: UserAccessory,
  opts: { mirrorX?: boolean; existingRefDes?: ReadonlySet<string> } = {},
): UserAccessory {
  const mirror = Boolean(opts.mirrorX);
  const nextAnchor: AccessoryAnchor = acc.anchor.kind === 'component'
    ? {
      ...acc.anchor,
      dxMm: mirror ? -acc.anchor.dxMm : acc.anchor.dxMm + 2,
      rotationDeg: [...acc.anchor.rotationDeg] as AccessoryVec3,
    }
    : {
      ...acc.anchor,
      xMm: mirror ? -acc.anchor.xMm : acc.anchor.xMm + 2,
      rotationDeg: [...acc.anchor.rotationDeg] as AccessoryVec3,
    };
  let nextBom: AccessoryBomMeta | undefined;
  if (acc.bom) {
    const baseRef = acc.bom.refDes || 'SP1';
    const nextRef = nextAvailableRefDes(baseRef, opts.existingRefDes ?? new Set());
    nextBom = { ...acc.bom, refDes: nextRef };
  }
  const now = Date.now();
  return {
    ...acc,
    id: createAccessoryId(),
    locked: false,
    visible: true,
    label: mirror ? `${acc.label} (Mirrored)` : `${acc.label} Copy`,
    anchor: nextAnchor,
    ...(nextBom ? { bom: nextBom } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function nextAvailableRefDes(
  seed: string,
  taken: ReadonlySet<string>,
): string {
  const upperTaken = new Set([...taken].map((r) => r.trim().toUpperCase()));
  const m = seed.trim().match(/^([A-Za-z]+)(\d*)$/);
  const prefix = (m ? m[1] : 'SP').toUpperCase();
  let n = m && m[2] ? Math.max(1, Number(m[2])) : 1;
  while (upperTaken.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

export interface AccessoryValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateUserAccessory(
  acc: UserAccessory,
  boardBomRows: readonly Pick<BomRow, 'refDes'>[],
  otherAccessories: readonly UserAccessory[],
): AccessoryValidationResult {
  const errors: string[] = [];
  if (!acc.modelId.trim()) errors.push('Select or upload a 3D model file.');
  if (!(acc.scale > 0 && Number.isFinite(acc.scale))) errors.push('Scale must be a positive number.');
  if (acc.includeInBom) {
    const ref = acc.bom?.refDes.trim() ?? '';
    if (!ref) {
      errors.push('RefDes is required when Include in BOM is enabled.');
    } else {
      const upper = ref.toUpperCase();
      if (boardBomRows.some((r) => r.refDes.trim().toUpperCase() === upper)) {
        errors.push(`RefDes "${ref}" collides with an existing board component.`);
      }
      if (otherAccessories.some(
        (o) => o.id !== acc.id && o.includeInBom && o.bom?.refDes.trim().toUpperCase() === upper,
      )) {
        errors.push(`RefDes "${ref}" is already used by another BOM-included accessory.`);
      }
    }
    if (!acc.bom?.partNumber.trim()) {
      errors.push('Part Number / MPN is required when Include in BOM is enabled.');
    }
  }
  return { ok: errors.length === 0, errors };
}

export const USER_ACCESSORY_BOM_ID_PREFIX = 'acc/';

export function isUserAccessoryBomId(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(USER_ACCESSORY_BOM_ID_PREFIX));
}

export function userAccessoryIdFromBomId(bomId: string): string {
  return bomId.slice(USER_ACCESSORY_BOM_ID_PREFIX.length);
}

/**
 * Convert a BOM-included UserAccessory into a non-electrical BomRow.
 * Carries zero pins and zero nets so connectivity/DRC ignore it cleanly.
 */
export function accessoryToBomRow(acc: UserAccessory): BomRow | null {
  // Hide is a view state only; a BOM-included accessory stays in the BOM
  // (and exports) while hidden. Remove includeInBom to drop it.
  if (!acc.includeInBom || !acc.bom?.refDes.trim()) return null;
  const attrs: Record<string, string> = {
    Source: 'user-accessory',
    Category: 'Mechanical (non-PCB)',
    Quantity: String(acc.bom.qty),
  };
  if (acc.bom.description) attrs.Description = acc.bom.description;
  if (acc.bom.manufacturer) attrs.Manufacturer = acc.bom.manufacturer;
  if (acc.anchor.kind === 'component') attrs.AnchorRefDes = acc.anchor.refDes;
  if (acc.bom.notes) attrs.Notes = acc.bom.notes;
  return {
    id: `${USER_ACCESSORY_BOM_ID_PREFIX}${acc.id}`,
    refDes: acc.bom.refDes.trim(),
    partNumber: acc.bom.partNumber.trim(),
    packageName: acc.label,
    side: acc.side,
    mount: 'OTHER',
    populate: acc.bom.populate,
    pinCount: 0,
    nets: [],
    attributes: attrs,
    extras: { _source: 'user-accessory', _accessoryId: acc.id, _modelId: acc.modelId, Quantity: String(acc.bom.qty), Category: 'Mechanical (non-PCB)', Source: 'user-accessory' },
    matchedExternal: false,
  };
}

/** Merge raw parsed board BOM rows with opt-in user accessories (hidden included). */
export function mergeBomWithAccessories(
  rawRows: readonly BomRow[],
  accessories: readonly UserAccessory[],
): BomRow[] {
  const extras = accessories
    .map(accessoryToBomRow)
    .filter((r): r is BomRow => r !== null);
  if (extras.length === 0) return rawRows as BomRow[];
  return [...rawRows, ...extras];
}

export const ACCESSORY_NUDGE_STEPS_MM = [0.05, 0.1, 0.5, 1] as const;

/** Reset placement offsets/rotation/scale, keeping anchor identity + BOM meta. */
export function resetAccessoryTransform(acc: UserAccessory): UserAccessory {
  const anchor: AccessoryAnchor = acc.anchor.kind === 'component'
    ? { ...acc.anchor, dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] }
    : { ...acc.anchor, xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: [0, 0, 0] };
  return { ...acc, anchor, scale: 1, updatedAt: Date.now() };
}

/** Nudge along board/anchor-local axis 0=X 1=Y 2=Z by stepMm (signed). Locked = no-op. */
export function nudgeAccessory(acc: UserAccessory, axis: 0 | 1 | 2, stepMm: number): UserAccessory {
  if (acc.locked || !Number.isFinite(stepMm)) return acc;
  const anchor: AccessoryAnchor = acc.anchor.kind === 'component'
    ? {
      ...acc.anchor,
      dxMm: acc.anchor.dxMm + (axis === 0 ? stepMm : 0),
      dyMm: acc.anchor.dyMm + (axis === 1 ? stepMm : 0),
      dzMm: acc.anchor.dzMm + (axis === 2 ? stepMm : 0),
    }
    : {
      ...acc.anchor,
      xMm: acc.anchor.xMm + (axis === 0 ? stepMm : 0),
      yMm: acc.anchor.yMm + (axis === 1 ? stepMm : 0),
      zOffsetMm: acc.anchor.zOffsetMm + (axis === 2 ? stepMm : 0),
    };
  return { ...acc, anchor, updatedAt: Date.now() };
}

/**
 * Rectangular array: rows x cols copies spaced pitchXMm/pitchYMm from the
 * source (source cell skipped). Bounded to 64 copies; RefDes allocated
 * sequentially against existingRefDes + already-allocated copies.
 */
export function arrayAccessory(
  acc: UserAccessory,
  opts: { rows: number; cols: number; pitchXMm: number; pitchYMm: number; existingRefDes?: ReadonlySet<string> },
): UserAccessory[] {
  const rows = Math.min(8, Math.max(1, Math.round(opts.rows) || 1));
  const cols = Math.min(8, Math.max(1, Math.round(opts.cols) || 1));
  const taken = new Set(opts.existingRefDes ?? []);
  if (acc.bom?.refDes) taken.add(acc.bom.refDes);
  const out: UserAccessory[] = [];
  for (let r = 0; r < rows && out.length < 64; r++) {
    for (let c = 0; c < cols && out.length < 64; c++) {
      if (r === 0 && c === 0) continue;
      const dx = c * (Number.isFinite(opts.pitchXMm) ? opts.pitchXMm : 0);
      const dy = r * (Number.isFinite(opts.pitchYMm) ? opts.pitchYMm : 0);
      const anchor: AccessoryAnchor = acc.anchor.kind === 'component'
        ? { ...acc.anchor, dxMm: acc.anchor.dxMm + dx, dyMm: acc.anchor.dyMm + dy, rotationDeg: [...acc.anchor.rotationDeg] as AccessoryVec3 }
        : { ...acc.anchor, xMm: acc.anchor.xMm + dx, yMm: acc.anchor.yMm + dy, rotationDeg: [...acc.anchor.rotationDeg] as AccessoryVec3 };
      let bom: AccessoryBomMeta | undefined;
      if (acc.bom) {
        const ref = nextAvailableRefDes(acc.bom.refDes || 'SP1', taken);
        taken.add(ref);
        bom = { ...acc.bom, refDes: ref };
      }
      const now = Date.now();
      out.push({
        ...acc, id: createAccessoryId(), locked: false, visible: true,
        label: `${acc.label} [${r + 1},${c + 1}]`, anchor,
        ...(bom ? { bom } : {}), createdAt: now, updatedAt: now,
      });
    }
  }
  return out;
}
