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

export const ACCESSORIES_PACK_KIND = 'pcb3d-accessories-pack';
export const BOARD_SNAPSHOT_KIND = 'pcb3d-board-snapshot';
export const BUNDLE_SCHEMA_VERSION = 2;
/** Highest manifest schema this build can open without a warning. */
export const SUPPORTED_BUNDLE_SCHEMA_VERSION = 2;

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
}

export interface SnapshotModelCompat {
  modelId: string;
  /** SHA-256 hex of model bytes (vault ids are content hashes). */
  modelHash: string;
  format: string;
  sizeBytes: number;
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
  /** v2 compatibility block: per-accessory transform/anchor + model hashes
   *  so a mismatch is diagnosable before anything is restored. */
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
  /** v2 snapshot compatibility block models (modelHash = SHA-256 of bytes). */
  compatModels?: readonly SnapshotModelCompat[];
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
  // Content-hash verification: vault model ids and the v2 compatibility
  // modelHash are SHA-256 of the model bytes. A same-length byte swap
  // passes the size check above, so verify the digest itself. Non-fatal
  // (same pattern as the warnings above): the model still imports under
  // its true content hash, but the user is told it is not the manifest's
  // model. Legacy/non-hash ids are skipped (nothing to verify against).
  const hashChecked = new Set<string>();
  const verifyHash = (modelId: string, expectedHash: string, label: string) => {
    if (!isSha256Hex(expectedHash)) return;
    const key = `${modelId}|${expectedHash.toLowerCase()}`;
    if (hashChecked.has(key)) return;
    hashChecked.add(key);
    const entry = args.modelBytesById.get(modelId);
    if (!entry) return;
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

export function parseAccessoriesPackZip(zipBytes: Uint8Array): ParsedAccessoriesPack {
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
    }),
  };
}

export function buildBoardSnapshotZip(args: {
  board: ParsedBoardSnapshotPayload;
  sourceFileName: string | null;
  glbBytes: Uint8Array | null;
  accessories: readonly UserAccessory[];
  models: readonly BuiltBundleModel[];
  rawXmlText?: string | null;
  exportedAtIso: string;
}): Uint8Array {
  const includesRawXml = Boolean(args.rawXmlText);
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
    compatibility: {
      boardSha256: args.board.boardSha256,
      accessorySchemaVersion: USER_ACCESSORIES_SCHEMA_VERSION,
      accessories: args.accessories.map((a) => ({
        id: a.id, modelId: a.modelId, modelHash: a.modelId,
        side: a.side, scale: a.scale, anchor: a.anchor,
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

export function parseBoardSnapshotZip(zipBytes: Uint8Array): ParsedBoardSnapshotBundle {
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
  });
  if (!manifest.compatibility) {
    compatibilityWarnings.push('Legacy snapshot manifest (no compatibility block); model hashes/transforms were not verified.');
  }
  return { manifest, board, glbBytes, rawXmlText, accessories, modelBytesById, compatibilityWarnings };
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
  localOpts?: DownloadTextOptions,
): { ok: true; fileName: string } | { ok: false; reason: string } {
  const ctx = mergePolicy({
    ...localOpts,
    boardName,
    sourceSha256,
  });
  if (ctx.policy.redacted) {
    return {
      ok: false,
      reason: `${kind === 'board-snapshot' ? 'Board snapshot' : 'Accessories pack'} ZIP withheld — binary exports containing board/CAD data are blocked while redaction is active.`,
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
