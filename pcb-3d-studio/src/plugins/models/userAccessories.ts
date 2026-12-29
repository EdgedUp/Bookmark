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
export const ENCLOSURE_MAX_Z_NAMESPACE = 'dla-pcb3d-enclosure-max-z';
export const USER_ACCESSORIES_SCHEMA_VERSION = 1;

export type AccessorySide = 'TOP' | 'BOTTOM';
export type AccessoryVec3 = [number, number, number];

export type AccessoryMaterialPreset =
  | 'original'
  | 'brass'
  | 'stainless'
  | 'black-anodized'
  | 'nylon'
  | 'custom';

export interface AccessoryMaterialOverride {
  preset: AccessoryMaterialPreset;
  /** Valid 6-digit hex (e.g. "#3b82f6") used when preset === 'custom'. */
  customColorHex?: string;
}

export const ACCESSORY_MATERIAL_PRESETS: Record<
  Exclude<AccessoryMaterialPreset, 'original' | 'custom'>,
  { label: string; colorHex: string; metalness: number; roughness: number }
> = {
  brass: { label: 'Brass', colorHex: '#c9a24b', metalness: 0.85, roughness: 0.28 },
  stainless: { label: 'Stainless Steel', colorHex: '#b8c0c8', metalness: 0.9, roughness: 0.25 },
  'black-anodized': { label: 'Black Anodized', colorHex: '#334155', metalness: 0.65, roughness: 0.42 },
  nylon: { label: 'Nylon (Ivory)', colorHex: '#e5e0d0', metalness: 0.0, roughness: 0.72 },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeAccessoryMaterial(raw: unknown): AccessoryMaterialOverride | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<AccessoryMaterialOverride>;
  const valid: AccessoryMaterialPreset[] = ['original', 'brass', 'stainless', 'black-anodized', 'nylon', 'custom'];
  const preset = valid.includes(obj.preset as AccessoryMaterialPreset)
    ? (obj.preset as AccessoryMaterialPreset)
    : 'original';
  if (preset === 'original') return { preset: 'original' };
  if (preset === 'custom') {
    const hex = typeof obj.customColorHex === 'string' && HEX_COLOR_RE.test(obj.customColorHex.trim())
      ? obj.customColorHex.trim().toLowerCase()
      : '#64748b';
    return { preset: 'custom', customColorHex: hex };
  }
  return { preset };
}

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
  /** Optional visual finish override (never alters source CAD file). */
  material?: AccessoryMaterialOverride;
  /** Optional group id for collective move/hide/lock/delete. */
  groupId?: string;
  groupName?: string;
  /** Linked mirror partner id: syncs modelId, dz, scale, material, side. */
  linkedMirrorOf?: string;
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
  const material = normalizeAccessoryMaterial(raw.material);
  const groupId = typeof raw.groupId === 'string' && raw.groupId.trim() ? raw.groupId.trim() : undefined;
  const groupName = typeof raw.groupName === 'string' && raw.groupName.trim() ? raw.groupName.trim() : undefined;
  const linkedMirrorOf = typeof raw.linkedMirrorOf === 'string' && raw.linkedMirrorOf.trim()
    ? raw.linkedMirrorOf.trim()
    : undefined;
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
    ...(material ? { material } : {}),
    ...(groupId ? { groupId } : {}),
    ...(groupName ? { groupName } : {}),
    ...(linkedMirrorOf ? { linkedMirrorOf } : {}),
    includeInBom,
    ...(bom ? { bom } : {}),
    createdAt: clampFinite(raw.createdAt, now),
    updatedAt: clampFinite(raw.updatedAt, now),
  };
}

export function loadEnclosureMaxZMm(boardKey: string): number | null {
  if (!boardKey) return null;
  const raw = readBoardStorageJson<unknown>(ENCLOSURE_MAX_Z_NAMESPACE, boardKey);
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function saveEnclosureMaxZMm(boardKey: string, maxHeightMm: number | null): boolean {
  if (!boardKey) return false;
  const val = maxHeightMm !== null && Number.isFinite(maxHeightMm) && maxHeightMm > 0
    ? Number(maxHeightMm.toFixed(3))
    : null;
  return writeBoardStorageJson(ENCLOSURE_MAX_Z_NAMESPACE, boardKey, val).ok;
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

/** Flip accessory 180 deg around local X axis (wrapped to [-180, 180]). Locked = no-op. */
export function flipAccessoryZ(acc: UserAccessory): UserAccessory {
  if (acc.locked) return acc;
  const rx = ((acc.anchor.rotationDeg[0] + 180 + 180) % 360 + 360) % 360 - 180;
  return {
    ...acc,
    anchor: {
      ...acc.anchor,
      rotationDeg: [rx, acc.anchor.rotationDeg[1], acc.anchor.rotationDeg[2]],
    },
    updatedAt: Date.now(),
  };
}

// -------------------------------------------- groups & linked mirrors ----

/**
 * Duplicate an accessory into a linked mirrored pair sharing a groupId.
 * Model swaps, scale, side, material, and dz changes stay synced via syncLinkedMirror.
 */
export function createLinkedMirrorPair(
  acc: UserAccessory,
  existingRefDes: ReadonlySet<string> = new Set(),
): { updatedSource: UserAccessory; mirror: UserAccessory; groupId: string; groupName: string } {
  const groupId = acc.groupId ?? createAccessoryId('grp');
  const groupName = acc.groupName ?? `${acc.label} Pair`;
  const mirrorCopy = duplicateAccessory(acc, { mirrorX: true, existingRefDes });
  const updatedSource: UserAccessory = {
    ...acc,
    groupId,
    groupName,
    linkedMirrorOf: mirrorCopy.id,
    updatedAt: Date.now(),
  };
  const mirror: UserAccessory = {
    ...mirrorCopy,
    groupId,
    groupName,
    linkedMirrorOf: acc.id,
  };
  return { updatedSource, mirror, groupId, groupName };
}

export function groupAccessories(
  items: readonly UserAccessory[],
  ids: ReadonlySet<string>,
  groupName: string,
): UserAccessory[] {
  if (ids.size === 0) return [...items];
  const groupId = createAccessoryId('grp');
  const cleanName = groupName.trim() || 'Accessory Group';
  const now = Date.now();
  return items.map((a) => (ids.has(a.id)
    ? { ...a, groupId, groupName: cleanName, updatedAt: now }
    : a));
}

export function ungroupAccessory(items: readonly UserAccessory[], id: string): UserAccessory[] {
  const target = items.find((a) => a.id === id);
  if (!target) return [...items];
  const peerId = target.linkedMirrorOf;
  const now = Date.now();
  return items.map((a) => {
    if (a.id === id) {
      const next = { ...a, updatedAt: now };
      delete next.groupId;
      delete next.groupName;
      delete next.linkedMirrorOf;
      return next;
    }
    if (peerId && a.id === peerId && a.linkedMirrorOf === id) {
      const next = { ...a, updatedAt: now };
      delete next.linkedMirrorOf;
      return next;
    }
    return a;
  });
}

export function applyGroupVisibility(
  items: readonly UserAccessory[],
  groupId: string,
  visible: boolean,
): UserAccessory[] {
  const now = Date.now();
  return items.map((a) => (a.groupId === groupId ? { ...a, visible, updatedAt: now } : a));
}

export function applyGroupLock(
  items: readonly UserAccessory[],
  groupId: string,
  locked: boolean,
): UserAccessory[] {
  const now = Date.now();
  return items.map((a) => (a.groupId === groupId ? { ...a, locked, updatedAt: now } : a));
}

export function deleteAccessoryGroup(
  items: readonly UserAccessory[],
  groupId: string,
): UserAccessory[] {
  return items.filter((a) => a.groupId !== groupId);
}

/**
 * Explicit "next accessory anchors here" intent set from the component
 * context menu ("Add Accessory anchored to J1…"). Scoped to one board: a
 * pending anchor from another board must never apply after a board swap.
 */
export interface PendingAccessoryAnchor {
  refDes: string;
  side: AccessorySide;
  boardSha256: string;
}

export function createPendingAccessoryAnchor(
  refDes: string,
  side: AccessorySide,
  boardSha256: string,
): PendingAccessoryAnchor | null {
  const clean = refDes.trim();
  if (!clean || !boardSha256) return null;
  return { refDes: clean, side, boardSha256 };
}

/** Pending anchor for the currently loaded board, or null (board swapped / none set). */
export function pendingAnchorForBoard(
  pending: PendingAccessoryAnchor | null | undefined,
  boardSha256: string | null | undefined,
): PendingAccessoryAnchor | null {
  if (!pending || !boardSha256 || pending.boardSha256 !== boardSha256) return null;
  return pending;
}

/**
 * Slab-method ray vs axis-aligned box test (world units, any consistent
 * scale). Used to gate Alt/Shift accessory drags on actually hitting the
 * selected accessory instead of hijacking every modifier click.
 */
export function rayIntersectsAabb(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): boolean {
  let tMin = 0;
  let tMax = Number.POSITIVE_INFINITY;
  for (let axis = 0; axis < 3; axis++) {
    const o = origin[axis];
    const d = direction[axis];
    if (!Number.isFinite(o) || !Number.isFinite(d)) return false;
    if (Math.abs(d) < 1e-12) {
      if (o < min[axis] || o > max[axis]) return false;
      continue;
    }
    let t1 = (min[axis] - o) / d;
    let t2 = (max[axis] - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  return true;
}

export function moveAccessoryGroup(
  items: readonly UserAccessory[],
  groupId: string,
  axis: 0 | 1 | 2,
  stepMm: number,
): UserAccessory[] {
  return items.map((a) => (a.groupId === groupId ? nudgeAccessory(a, axis, stepMm) : a));
}

/**
 * Apply `patch` to `targetId` and propagate model/dz/scale/material/side edits
 * to its linked mirror partner (unless the partner is locked).
 */
export function syncLinkedMirror(
  items: readonly UserAccessory[],
  targetId: string,
  patch: Partial<UserAccessory>,
): UserAccessory[] {
  const source = items.find((a) => a.id === targetId);
  if (!source) return [...items];
  const now = Date.now();
  const nextSource: UserAccessory = { ...source, ...patch, updatedAt: now };
  const peerId = source.linkedMirrorOf;
  return items.map((a) => {
    if (a.id === targetId) return nextSource;
    if (!peerId || a.id !== peerId || a.locked) return a;
    const peerAnchor: AccessoryAnchor = (() => {
      if (!patch.anchor) return a.anchor;
      const srcZ = nextSource.anchor.kind === 'component'
        ? nextSource.anchor.dzMm
        : nextSource.anchor.zOffsetMm;
      return a.anchor.kind === 'component'
        ? { ...a.anchor, dzMm: srcZ }
        : { ...a.anchor, zOffsetMm: srcZ };
    })();
    return {
      ...a,
      ...(patch.modelId !== undefined ? { modelId: nextSource.modelId } : {}),
      ...(patch.scale !== undefined ? { scale: nextSource.scale } : {}),
      ...(patch.side !== undefined ? { side: nextSource.side } : {}),
      ...(patch.material !== undefined ? { material: nextSource.material } : {}),
      ...(patch.anchor !== undefined ? { anchor: peerAnchor } : {}),
      updatedAt: now,
    };
  });
}
