/**
 * Portable Accessories Pack (.zip) & Reusable Board Snapshot Bundle (.zip).
 *
 * Pure, zero-dependency STORE-ZIP serializer/deserializer (reuses zipStore from
 * presentation/exporters.ts) with central-directory CRC32 verification and
 * path-traversal rejection. Keeps raw IPC-2581 XML untouched; allows saving
 * and re-opening parsed board data + GLB + positioned .stp/.glb accessories
 * instantaneously later without re-parsing XML.
 *
 * Redaction: every export checks mergePolicy monotonically and fails closed
 * on binary bundles (.zip, .glb, .stp, raw parsed-board.json) when active.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import type { ConnectivityGraph } from '../connectivity/connectivity';
import type { ConformanceReport } from '../../core/conformanceTypes';
import { zipStore, type ZipEntry } from '../presentation/exporters';
import {
  mergePolicy,
  safeFileStem,
  type DownloadTextOptions,
} from '../../utils/exportPipeline';
import { prepareBinaryExport } from '../../utils/exportGateway';
import type { VaultModelMeta } from './modelVaultTypes';
import { isSha256Hex, sha256HexSync } from './sha256Hex';
import {
  USER_ACCESSORIES_SCHEMA_VERSION,
  normalizeUserAccessory,
  type UserAccessory,
} from './userAccessories';

import {
  validateAnnotationsList,
  type ReviewAnnotation,
} from '../annotations/annotationSchema';
import {
  validateReworkModsArray,
  type ReworkMod,
} from '../rework/reworkData';
import type { MeasurementResult } from '../measure/measureMath';

export const ACCESSORIES_PACK_KIND = 'pcb3d-accessories-pack';
export const BOARD_SNAPSHOT_KIND = 'pcb3d-board-snapshot';
export const BUNDLE_SCHEMA_VERSION = 3;
/** Highest manifest schema this build can open without a warning. */
export const SUPPORTED_BUNDLE_SCHEMA_VERSION = 3;
export const WORKSPACE_SCHEMA_VERSION = 1;
/** Models larger than 10 MiB use async crypto.subtle SHA-256 on import. */
export const ASYNC_HASH_THRESHOLD_BYTES = 10 * 1024 * 1024;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Bytes(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function isSafeZipPath(name: string): boolean {
  if (!name || name.startsWith('/') || name.includes('\\') || name.includes('\0')) return false;
  return !name.split('/').some((seg) => seg === '..');
}

/**
 * Parse a STORE-compressed ZIP via its central directory, verifying every
 * entry's CRC32 and rejecting path traversal or compressed entries.
 */
export function zipReadStore(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOff = -1;
  const minOff = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOff; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOff = i;
      break;
    }
  }
  if (eocdOff < 0) throw new Error('Invalid ZIP bundle: end-of-central-directory missing.');
  const entryCount = view.getUint16(eocdOff + 10, true);
  const cdSize = view.getUint32(eocdOff + 12, true);
  const cdOffset = view.getUint32(eocdOff + 16, true);
  if (cdOffset + cdSize > bytes.length) {
    throw new Error('Invalid ZIP bundle: truncated central directory.');
  }

  const dec = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  let pos = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP bundle: malformed central directory entry.');
    }
    const method = view.getUint16(pos + 10, true);
    const expectedCrc = view.getUint32(pos + 16, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (!isSafeZipPath(name)) {
      throw new Error(`Invalid ZIP bundle: unsafe entry path "${name}".`);
    }
    if (method !== 0) {
      throw new Error(`Unsupported ZIP compression (${method}) on "${name}"; expected STORE.`);
    }
    if (compSize !== uncompSize) {
      throw new Error(`Invalid ZIP bundle: size mismatch on "${name}".`);
    }
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP bundle: missing local header for "${name}".`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + uncompSize > bytes.length) {
      throw new Error(`Invalid ZIP bundle: truncated entry "${name}".`);
    }
    const data = bytes.slice(dataStart, dataStart + uncompSize);
    const actualCrc = crc32Bytes(data);
    if (actualCrc !== expectedCrc) {
      throw new Error(`Invalid ZIP bundle: CRC mismatch on "${name}".`);
    }
    out.set(name, data);
  }
  return out;
}

export interface AccessoriesPackManifest {
  kind: typeof ACCESSORIES_PACK_KIND;
  schemaVersion: number;
  boardSha256: string;
  boardName: string;
  exportedAtIso: string;
  accessories: UserAccessory[];
  models: VaultModelMeta[];
}

export interface ParsedBoardSnapshotPayload {
  schemaVersion: number;
  boardSha256: string;
  boardName: string;
  boardThicknessMm: number | null;
  exportedBy: string | null;
  functionMode: string | null;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  bomRows: BomRow[];
  pins: PinSummary[];
  nets: NetSummary[];
  connectivityGraph?: ConnectivityGraph | null;
  conformanceReport?: ConformanceReport | null;
}

export interface SnapshotAccessoryCompat {
  id: string;
  /** Vault model id = SHA-256 hex of the model bytes. */
  modelId: string;
  modelHash: string;
  side: string;
  scale: number;
  anchor: UserAccessory['anchor'];
  material?: UserAccessory['material'];
  groupId?: string;
  groupName?: string;
  linkedMirrorOf?: string;
}

export interface SnapshotModelCompat {
  modelId: string;
  /** SHA-256 hex of model bytes (vault ids are content hashes). */
  modelHash: string;
  format: string;
  sizeBytes: number;
}

/** Optional opt-in workspace state bundled inside workspace.json (default OFF). */
export interface SnapshotWorkspacePayload {
  schemaVersion: number;
  externalBom?: {
    fileName: string | null;
    columns: string[];
    extrasByRowId: Record<string, Record<string, string>>;
  };
  annotations?: ReviewAnnotation[];
  reworkMods?: ReworkMod[];
  savedMeasurements?: MeasurementResult[];
  enclosureMaxZMm?: number | null;
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function normalizeSavedMeasurements(raw: unknown, warnings: string[]): MeasurementResult[] | undefined {
  if (!Array.isArray(raw)) {
    warnings.push('Workspace section "savedMeasurements" was dropped: expected an array.');
    return undefined;
  }
  const out: MeasurementResult[] = [];
  let rejected = 0;
  for (const item of raw) {
    if (!isPlainRecord(item)) { rejected++; continue; }
    const center = (v: unknown): [number, number, number] | null =>
      Array.isArray(v) && v.length === 3 && v.every(isFiniteNumber)
        ? [v[0], v[1], v[2]] as [number, number, number]
        : null;
    const fromCenterMm = center(item.fromCenterMm);
    const toCenterMm = center(item.toCenterMm);
    const numericKeys = ['dxMm', 'dyMm', 'dzMm', 'euclideanMm', 'xyDistanceMm', 'clearance3dMm', 'clearanceXyMm', 'clearanceZMm'] as const;
    if (typeof item.id !== 'string' || !item.id.trim()
      || typeof item.fromId !== 'string' || typeof item.toId !== 'string'
      || !fromCenterMm || !toCenterMm
      || !numericKeys.every((k) => isFiniteNumber(item[k]))) {
      rejected++;
      continue;
    }
    out.push({
      id: item.id,
      label: typeof item.label === 'string' ? item.label : '',
      fromId: item.fromId,
      toId: item.toId,
      fromCenterMm,
      toCenterMm,
      dxMm: item.dxMm as number,
      dyMm: item.dyMm as number,
      dzMm: item.dzMm as number,
      euclideanMm: item.euclideanMm as number,
      xyDistanceMm: item.xyDistanceMm as number,
      clearance3dMm: item.clearance3dMm as number,
      clearanceXyMm: item.clearanceXyMm as number,
      clearanceZMm: item.clearanceZMm as number,
    });
  }
  if (rejected > 0) {
    warnings.push(`Workspace section "savedMeasurements": dropped ${rejected} malformed measurement(s).`);
  }
  return out;
}

/**
 * Validate/normalize an untrusted workspace.json payload section by section.
 * Fail-safe contract: never throws; a malformed section is dropped (with a
 * warning) while valid sibling sections survive, and unknown keys are
 * stripped so a corrupt/hand-edited snapshot cannot throw mid-open or
 * persist garbage into the store / rework storage. Mirrors the per-accessory
 * normalization accessories already get via normalizeUserAccessory.
 */
export function normalizeSnapshotWorkspacePayload(raw: unknown): {
  workspace: SnapshotWorkspacePayload | null;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!isPlainRecord(raw) || !isFiniteNumber(raw.schemaVersion)) {
    return {
      workspace: null,
      warnings: ['Workspace payload was dropped: missing or invalid schemaVersion.'],
    };
  }
  const workspace: SnapshotWorkspacePayload = { schemaVersion: raw.schemaVersion };

  if (raw.externalBom !== undefined) {
    const bom = raw.externalBom;
    if (!isPlainRecord(bom) || !Array.isArray(bom.columns)) {
      warnings.push('Workspace section "externalBom" was dropped: expected an object with a columns array.');
    } else {
      const columns = bom.columns.filter((c): c is string => typeof c === 'string' && c.length > 0);
      if (columns.length !== bom.columns.length) {
        warnings.push('Workspace section "externalBom": dropped non-string column name(s).');
      }
      const extrasByRowId: Record<string, Record<string, string>> = {};
      if (bom.extrasByRowId !== undefined && !isPlainRecord(bom.extrasByRowId)) {
        warnings.push('Workspace section "externalBom": extrasByRowId was dropped (expected an object).');
      } else if (isPlainRecord(bom.extrasByRowId)) {
        let droppedRows = 0;
        let droppedCells = 0;
        for (const [rowId, cells] of Object.entries(bom.extrasByRowId)) {
          if (!isPlainRecord(cells)) { droppedRows++; continue; }
          const clean: Record<string, string> = {};
          for (const [col, val] of Object.entries(cells)) {
            if (typeof val === 'string') clean[col] = val;
            else droppedCells++;
          }
          extrasByRowId[rowId] = clean;
        }
        if (droppedRows > 0 || droppedCells > 0) {
          warnings.push(`Workspace section "externalBom": dropped ${droppedRows} malformed row(s) and ${droppedCells} non-string cell(s).`);
        }
      }
      if (columns.length > 0) {
        workspace.externalBom = {
          fileName: typeof bom.fileName === 'string' ? bom.fileName : null,
          columns,
          extrasByRowId,
        };
      } else {
        warnings.push('Workspace section "externalBom" was dropped: no valid columns.');
      }
    }
  }

  if (raw.annotations !== undefined) {
    if (!Array.isArray(raw.annotations)) {
      warnings.push('Workspace section "annotations" was dropped: expected an array.');
    } else {
      const { annotations, rejected } = validateAnnotationsList(raw.annotations);
      workspace.annotations = annotations;
      if (rejected > 0) {
        warnings.push(`Workspace section "annotations": dropped ${rejected} malformed annotation(s).`);
      }
    }
  }

  if (raw.reworkMods !== undefined) {
    if (!Array.isArray(raw.reworkMods)) {
      warnings.push('Workspace section "reworkMods" was dropped: expected an array.');
    } else {
      const { mods, rejected } = validateReworkModsArray(raw.reworkMods);
      workspace.reworkMods = mods;
      if (rejected > 0) {
        warnings.push(`Workspace section "reworkMods": dropped ${rejected} malformed rework mod(s).`);
      }
    }
  }

  if (raw.savedMeasurements !== undefined) {
    const measurements = normalizeSavedMeasurements(raw.savedMeasurements, warnings);
    if (measurements) workspace.savedMeasurements = measurements;
  }

  if (raw.enclosureMaxZMm !== undefined && raw.enclosureMaxZMm !== null) {
    if (isFiniteNumber(raw.enclosureMaxZMm) && raw.enclosureMaxZMm > 0) {
      workspace.enclosureMaxZMm = raw.enclosureMaxZMm;
    } else {
      warnings.push('Workspace section "enclosureMaxZMm" was dropped: expected a positive number or null.');
    }
  }

  return { workspace, warnings };
}

/** Opt-in workspace sections (enclosure max-Z is manifest metadata, not opt-in workspace state). */
export function workspaceOptInSections(workspace: SnapshotWorkspacePayload | null | undefined): string[] {
  if (!workspace) return [];
  const sections: string[] = [];
  if (workspace.externalBom) sections.push('externalBom');
  if (workspace.annotations) sections.push('annotations');
  if (workspace.reworkMods) sections.push('reworkMods');
  if (workspace.savedMeasurements) sections.push('savedMeasurements');
  return sections;
}

export interface BoardSnapshotManifest {
  kind: typeof BOARD_SNAPSHOT_KIND;
  schemaVersion: number;
  boardSha256: string;
  boardName: string;
  sourceFileName: string | null;
  includesRawXml: boolean;
  hasGlb: boolean;
  accessoryCount: number;
  modelCount: number;
  exportedAtIso: string;
  /** Opt-in workspace sections stored inside workspace.json (audit trail). */
  workspaceSections?: string[];
  enclosureMaxZMm?: number | null;
  /** v2/v3 compatibility block: per-accessory transform/anchor/material + model hashes. */
  compatibility?: {
    boardSha256: string;
    accessorySchemaVersion: number;
    accessories: SnapshotAccessoryCompat[];
    models: SnapshotModelCompat[];
  };
}

export interface BuiltBundleModel {
  meta: VaultModelMeta;
  bytes: Uint8Array;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function safeModelEntryName(meta: VaultModelMeta): string {
  const safeId = meta.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = meta.format === 'step' ? 'stp' : meta.format;
  return `models/${safeId}.${ext}`;
}

export function buildAccessoriesPackZip(args: {
  boardSha256: string;
  boardName: string;
  exportedAtIso: string;
  accessories: readonly UserAccessory[];
  models: readonly BuiltBundleModel[];
}): Uint8Array {
  const manifest: AccessoriesPackManifest = {
    kind: ACCESSORIES_PACK_KIND,
    schemaVersion: USER_ACCESSORIES_SCHEMA_VERSION,
    boardSha256: args.boardSha256,
    boardName: args.boardName,
    exportedAtIso: args.exportedAtIso,
    accessories: [...args.accessories],
    models: args.models.map((m) => m.meta),
  };
  const entries: ZipEntry[] = [
    { name: 'accessories.json', data: enc.encode(JSON.stringify(manifest, null, 2)) },
    ...args.models
      .slice()
      .sort((a, b) => a.meta.id.localeCompare(b.meta.id))
      .map((m) => ({ name: safeModelEntryName(m.meta), data: m.bytes })),
  ];
  return zipStore(entries, args.exportedAtIso);
}

export interface ParsedAccessoriesPack {
  manifest: AccessoriesPackManifest;
  accessories: UserAccessory[];
  modelBytesById: Map<string, { meta: VaultModelMeta; bytes: Uint8Array }>;
  compatibilityWarnings: string[];
}

/** Non-fatal compatibility diagnostics shared by pack + snapshot parsing. */
export function bundleCompatibilityWarnings(args: {
  schemaVersion: number;
  manifestBoardSha256?: string;
  payloadBoardSha256?: string;
  accessories: readonly UserAccessory[];
  models: readonly VaultModelMeta[];
  modelBytesById: ReadonlyMap<string, { meta: VaultModelMeta; bytes: Uint8Array }>;
  /** v2/v3 snapshot compatibility block models (modelHash = SHA-256 of bytes). */
  compatModels?: readonly SnapshotModelCompat[];
  /** When true, skip sync hashing for models > ASYNC_HASH_THRESHOLD_BYTES. */
  deferLargeHashes?: boolean;
  /** Populated with deferred entries when deferLargeHashes is enabled. */
  deferredChecks?: Array<{ modelId: string; expectedHash: string; label: string }>;
}): string[] {
  const warnings: string[] = [];
  if (args.schemaVersion > SUPPORTED_BUNDLE_SCHEMA_VERSION) {
    warnings.push(`Bundle manifest schema v${args.schemaVersion} is newer than supported v${SUPPORTED_BUNDLE_SCHEMA_VERSION}; some data may be ignored.`);
  }
  if (args.manifestBoardSha256 && args.payloadBoardSha256
    && args.manifestBoardSha256 !== args.payloadBoardSha256) {
    warnings.push('Manifest board SHA does not match the bundled board SHA; accessories may be anchored to a different board revision.');
  }
  const modelIds = new Set(args.models.map((m) => m.id));
  for (const acc of args.accessories) {
    if (!modelIds.has(acc.modelId) || !args.modelBytesById.has(acc.modelId)) {
      warnings.push(`Accessory "${acc.label}" references model ${acc.modelId.slice(0, 12)}… which is missing from the bundle; it will not render until the model is re-uploaded.`);
    }
  }
  for (const meta of args.models) {
    const entry = args.modelBytesById.get(meta.id);
    if (entry && meta.sizeBytes > 0 && entry.bytes.length !== meta.sizeBytes) {
      warnings.push(`Model "${meta.name}" size mismatch (manifest ${meta.sizeBytes} B, bundle ${entry.bytes.length} B); content hash may not match.`);
    }
  }
  const hashChecked = new Set<string>();
  const verifyHash = (modelId: string, expectedHash: string, label: string) => {
    if (!isSha256Hex(expectedHash)) return;
    const key = `${modelId}|${expectedHash.toLowerCase()}`;
    if (hashChecked.has(key)) return;
    hashChecked.add(key);
    const entry = args.modelBytesById.get(modelId);
    if (!entry) return;
    if (args.deferLargeHashes && entry.bytes.length > ASYNC_HASH_THRESHOLD_BYTES) {
      args.deferredChecks?.push({ modelId, expectedHash: expectedHash.toLowerCase(), label });
      return;
    }
    const actual = sha256HexSync(entry.bytes);
    if (actual !== expectedHash.toLowerCase()) {
      warnings.push(`Model "${label}" content hash mismatch (manifest SHA-256 ${expectedHash.slice(0, 12)}…, bundle ${actual.slice(0, 12)}…); model bytes may have been swapped or corrupted — re-export the bundle or re-upload the model.`);
    }
  };
  for (const meta of args.models) verifyHash(meta.id, meta.id, meta.name);
  for (const compat of args.compatModels ?? []) {
    const entry = args.modelBytesById.get(compat.modelId);
    if (entry && compat.sizeBytes > 0 && entry.bytes.length !== compat.sizeBytes
      && !warnings.some((w) => w.includes('size mismatch') && w.includes(entry.meta.name))) {
      warnings.push(`Model "${entry.meta.name}" size mismatch (manifest ${compat.sizeBytes} B, bundle ${entry.bytes.length} B); content hash may not match.`);
    }
    verifyHash(compat.modelId, compat.modelHash, entry?.meta.name ?? compat.modelId.slice(0, 12));
  }
  return warnings;
}

/** Verify large (>10 MiB) model hashes off the sync path via Web Crypto SHA-256. */
export async function verifyDeferredModelHashesAsync(
  checks: ReadonlyArray<{ modelId: string; expectedHash: string; label: string }>,
  modelBytesById: ReadonlyMap<string, { meta: VaultModelMeta; bytes: Uint8Array }>,
): Promise<string[]> {
  const warnings: string[] = [];
  for (const check of checks) {
    const entry = modelBytesById.get(check.modelId);
    if (!entry) continue;
    let actual: string;
    try {
      if (globalThis.crypto?.subtle) {
        const digest = await globalThis.crypto.subtle.digest('SHA-256', entry.bytes as BufferSource);
        actual = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      } else {
        actual = sha256HexSync(entry.bytes);
      }
    } catch {
      actual = sha256HexSync(entry.bytes);
    }
    if (actual !== check.expectedHash.toLowerCase()) {
      warnings.push(`Model "${check.label}" content hash mismatch (manifest SHA-256 ${check.expectedHash.slice(0, 12)}…, bundle ${actual.slice(0, 12)}…); model bytes may have been swapped or corrupted — re-export the bundle or re-upload the model.`);
    }
  }
  return warnings;
}

export function parseAccessoriesPackZip(
  zipBytes: Uint8Array,
  opts?: { deferLargeHashes?: boolean; deferredChecks?: Array<{ modelId: string; expectedHash: string; label: string }> },
): ParsedAccessoriesPack {
  const files = zipReadStore(zipBytes);
  const rawJson = files.get('accessories.json');
  if (!rawJson) throw new Error('Accessories pack is missing accessories.json.');
  const manifest = JSON.parse(dec.decode(rawJson)) as AccessoriesPackManifest;
  if (manifest.kind !== ACCESSORIES_PACK_KIND) {
    throw new Error('Selected ZIP is not a valid Accessories Pack.');
  }
  const accessories = (manifest.accessories ?? [])
    .map((a) => normalizeUserAccessory(a, manifest.boardSha256))
    .filter((a): a is UserAccessory => a !== null);
  const modelBytesById = new Map<string, { meta: VaultModelMeta; bytes: Uint8Array }>();
  for (const meta of manifest.models ?? []) {
    const data = files.get(safeModelEntryName(meta));
    if (data) modelBytesById.set(meta.id, { meta, bytes: data });
  }
  return {
    manifest, accessories, modelBytesById,
    compatibilityWarnings: bundleCompatibilityWarnings({
      schemaVersion: manifest.schemaVersion,
      manifestBoardSha256: manifest.boardSha256,
      accessories,
      models: manifest.models ?? [],
      modelBytesById,
      deferLargeHashes: opts?.deferLargeHashes,
      deferredChecks: opts?.deferredChecks,
    }),
  };
}

export async function parseAccessoriesPackZipAsync(zipBytes: Uint8Array): Promise<ParsedAccessoriesPack> {
  const deferredChecks: Array<{ modelId: string; expectedHash: string; label: string }> = [];
  const parsed = parseAccessoriesPackZip(zipBytes, { deferLargeHashes: true, deferredChecks });
  if (deferredChecks.length > 0) {
    const extra = await verifyDeferredModelHashesAsync(deferredChecks, parsed.modelBytesById);
    parsed.compatibilityWarnings.push(...extra);
  }
  return parsed;
}

export function buildBoardSnapshotZip(args: {
  board: ParsedBoardSnapshotPayload;
  sourceFileName: string | null;
  glbBytes: Uint8Array | null;
  accessories: readonly UserAccessory[];
  models: readonly BuiltBundleModel[];
  rawXmlText?: string | null;
  workspace?: SnapshotWorkspacePayload | null;
  enclosureMaxZMm?: number | null;
  exportedAtIso: string;
}): Uint8Array {
  const includesRawXml = Boolean(args.rawXmlText);
  // Enclosure max-Z alone never forces a workspace.json: it is non-sensitive
  // height-envelope metadata already carried on the manifest
  // (manifest.enclosureMaxZMm, restored as a fallback), so workspace.json is
  // written only when at least one opt-in workspace section is present. When
  // opt-in sections are present, max-Z rides along inside workspace.json too.
  const optInSections = workspaceOptInSections(args.workspace);
  const hasWorkspaceFile = Boolean(args.workspace) && optInSections.length > 0;
  const workspaceSections = hasWorkspaceFile
    ? [...optInSections,
      ...(args.workspace?.enclosureMaxZMm !== undefined && args.workspace.enclosureMaxZMm !== null
        ? ['enclosureMaxZMm']
        : [])]
    : [];
  const manifestEnclosureMaxZMm = args.enclosureMaxZMm !== undefined
    ? args.enclosureMaxZMm
    : args.workspace?.enclosureMaxZMm;
  const manifest: BoardSnapshotManifest = {
    kind: BOARD_SNAPSHOT_KIND,
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    boardSha256: args.board.boardSha256,
    boardName: args.board.boardName,
    sourceFileName: args.sourceFileName,
    includesRawXml,
    hasGlb: Boolean(args.glbBytes && args.glbBytes.length > 0),
    accessoryCount: args.accessories.length,
    modelCount: args.models.length,
    exportedAtIso: args.exportedAtIso,
    ...(workspaceSections.length > 0 ? { workspaceSections } : {}),
    ...(manifestEnclosureMaxZMm !== undefined ? { enclosureMaxZMm: manifestEnclosureMaxZMm } : {}),
    compatibility: {
      boardSha256: args.board.boardSha256,
      accessorySchemaVersion: USER_ACCESSORIES_SCHEMA_VERSION,
      accessories: args.accessories.map((a) => ({
        id: a.id, modelId: a.modelId, modelHash: a.modelId,
        side: a.side, scale: a.scale, anchor: a.anchor,
        ...(a.material ? { material: a.material } : {}),
        ...(a.groupId ? { groupId: a.groupId } : {}),
        ...(a.groupName ? { groupName: a.groupName } : {}),
        ...(a.linkedMirrorOf ? { linkedMirrorOf: a.linkedMirrorOf } : {}),
      })),
      models: args.models.map((m) => ({
        modelId: m.meta.id, modelHash: m.meta.id,
        format: m.meta.format, sizeBytes: m.bytes.length,
      })),
    },
  };
  const accManifest: AccessoriesPackManifest = {
    kind: ACCESSORIES_PACK_KIND,
    schemaVersion: USER_ACCESSORIES_SCHEMA_VERSION,
    boardSha256: args.board.boardSha256,
    boardName: args.board.boardName,
    exportedAtIso: args.exportedAtIso,
    accessories: [...args.accessories],
    models: args.models.map((m) => m.meta),
  };
  const entries: ZipEntry[] = [
    { name: 'manifest.json', data: enc.encode(JSON.stringify(manifest, null, 2)) },
    { name: 'parsed-board.json', data: enc.encode(JSON.stringify(args.board)) },
    { name: 'accessories.json', data: enc.encode(JSON.stringify(accManifest, null, 2)) },
  ];
  if (hasWorkspaceFile && args.workspace) {
    entries.push({ name: 'workspace.json', data: enc.encode(JSON.stringify(args.workspace)) });
  }
  if (args.glbBytes && args.glbBytes.length > 0) {
    entries.push({ name: 'board.glb', data: args.glbBytes });
  }
  if (includesRawXml && args.rawXmlText) {
    entries.push({ name: 'source.xml', data: enc.encode(args.rawXmlText) });
  }
  for (const m of args.models.slice().sort((a, b) => a.meta.id.localeCompare(b.meta.id))) {
    entries.push({ name: safeModelEntryName(m.meta), data: m.bytes });
  }
  return zipStore(entries, args.exportedAtIso);
}

export interface ParsedBoardSnapshotBundle {
  manifest: BoardSnapshotManifest;
  board: ParsedBoardSnapshotPayload;
  glbBytes: Uint8Array | null;
  rawXmlText: string | null;
  workspace: SnapshotWorkspacePayload | null;
  accessories: UserAccessory[];
  modelBytesById: Map<string, { meta: VaultModelMeta; bytes: Uint8Array }>;
  compatibilityWarnings: string[];
}

export function isBoardSnapshotZip(zipBytes: Uint8Array): boolean {
  try {
    const files = zipReadStore(zipBytes);
    const m = files.get('manifest.json');
    if (!m) return false;
    const parsed = JSON.parse(dec.decode(m)) as Partial<BoardSnapshotManifest>;
    return parsed.kind === BOARD_SNAPSHOT_KIND;
  } catch {
    return false;
  }
}

export function parseBoardSnapshotZip(
  zipBytes: Uint8Array,
  opts?: { deferLargeHashes?: boolean; deferredChecks?: Array<{ modelId: string; expectedHash: string; label: string }> },
): ParsedBoardSnapshotBundle {
  const files = zipReadStore(zipBytes);
  const manifestRaw = files.get('manifest.json');
  const boardRaw = files.get('parsed-board.json');
  if (!manifestRaw || !boardRaw) {
    throw new Error('Board snapshot bundle is missing manifest.json or parsed-board.json.');
  }
  const manifest = JSON.parse(dec.decode(manifestRaw)) as BoardSnapshotManifest;
  if (manifest.kind !== BOARD_SNAPSHOT_KIND) {
    throw new Error('Selected ZIP is not a valid Board Snapshot bundle.');
  }
  const board = JSON.parse(dec.decode(boardRaw)) as ParsedBoardSnapshotPayload;
  const glbBytes = files.get('board.glb') ?? null;
  const rawXmlBytes = files.get('source.xml');
  const rawXmlText = rawXmlBytes ? dec.decode(rawXmlBytes) : null;
  const workspaceRaw = files.get('workspace.json');
  let workspace: SnapshotWorkspacePayload | null = null;
  const workspaceWarnings: string[] = [];
  if (workspaceRaw) {
    try {
      const normalized = normalizeSnapshotWorkspacePayload(JSON.parse(dec.decode(workspaceRaw)));
      workspace = normalized.workspace;
      workspaceWarnings.push(...normalized.warnings);
    } catch {
      workspace = null;
      workspaceWarnings.push('Workspace payload was dropped: workspace.json is not valid JSON.');
    }
  }

  let accessories: UserAccessory[] = [];
  const modelBytesById = new Map<string, { meta: VaultModelMeta; bytes: Uint8Array }>();
  const accRaw = files.get('accessories.json');
  const accManifest = accRaw
    ? (JSON.parse(dec.decode(accRaw)) as AccessoriesPackManifest)
    : null;
  if (accManifest) {
    accessories = (accManifest.accessories ?? [])
      .map((a) => normalizeUserAccessory(a, board.boardSha256))
      .filter((a): a is UserAccessory => a !== null);
    for (const meta of accManifest.models ?? []) {
      const data = files.get(safeModelEntryName(meta));
      if (data) modelBytesById.set(meta.id, { meta, bytes: data });
    }
  }
  const compatibilityWarnings = bundleCompatibilityWarnings({
    schemaVersion: manifest.schemaVersion,
    manifestBoardSha256: manifest.compatibility?.boardSha256 ?? manifest.boardSha256,
    payloadBoardSha256: board.boardSha256,
    accessories,
    models: accManifest?.models ?? [],
    modelBytesById,
    compatModels: manifest.compatibility?.models ?? [],
    deferLargeHashes: opts?.deferLargeHashes,
    deferredChecks: opts?.deferredChecks,
  });
  if (!manifest.compatibility) {
    compatibilityWarnings.push('Legacy snapshot manifest (no compatibility block); model hashes/transforms were not verified.');
  }
  compatibilityWarnings.push(...workspaceWarnings);
  if (workspace && workspace.schemaVersion > WORKSPACE_SCHEMA_VERSION) {
    compatibilityWarnings.push(`Workspace payload v${workspace.schemaVersion} is newer than supported v${WORKSPACE_SCHEMA_VERSION}; some fields may be ignored.`);
  }
  return { manifest, board, glbBytes, rawXmlText, workspace, accessories, modelBytesById, compatibilityWarnings };
}

export async function parseBoardSnapshotZipAsync(zipBytes: Uint8Array): Promise<ParsedBoardSnapshotBundle> {
  const deferredChecks: Array<{ modelId: string; expectedHash: string; label: string }> = [];
  const parsed = parseBoardSnapshotZip(zipBytes, { deferLargeHashes: true, deferredChecks });
  if (deferredChecks.length > 0) {
    const extra = await verifyDeferredModelHashesAsync(deferredChecks, parsed.modelBytesById);
    parsed.compatibilityWarnings.push(...extra);
  }
  return parsed;
}

/**
 * Redaction gate for binary accessory/snapshot ZIP exports: merges global
 * policy monotonically and fails closed whenever redaction is active.
 */
export function gateBundleExport(
  kind: 'accessories-pack' | 'board-snapshot',
  bytes: Uint8Array,
  boardName: string,
  sourceSha256: string | null,
  localOpts?: DownloadTextOptions & { workspaceSections?: readonly string[] },
): { ok: true; fileName: string } | { ok: false; reason: string } {
  const ctx = mergePolicy({
    ...localOpts,
    boardName,
    sourceSha256,
  });
  if (ctx.policy.redacted) {
    const wsNote = localOpts?.workspaceSections?.length
      ? ` (incl. workspace: ${localOpts.workspaceSections.join(', ')})`
      : '';
    return {
      ok: false,
      reason: `${kind === 'board-snapshot' ? 'Board snapshot' : 'Accessories pack'} ZIP${wsNote} withheld — binary exports containing board/CAD/workspace data are blocked while redaction is active.`,
    };
  }
  const label = `${safeFileStem(boardName)}-${kind}`;
  const gate = prepareBinaryExport(
    { format: 'zip', label, policy: ctx.policy, boardIdentity: ctx.boardIdentity },
    bytes,
  );
  if (!gate.ok) return { ok: false, reason: gate.reason };
  return { ok: true, fileName: `${label}.zip` };
}
