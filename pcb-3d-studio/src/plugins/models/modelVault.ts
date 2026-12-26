import type { ModelComponent, ModelFormat, ModelRef, ModelSource } from '@boardui/viewer';
import { packageSpecKey, type PackageSpec } from './packageSpec';

/**
 * Local Model Vault core (iteration 2).
 *
 * Iteration-1 APIs are preserved: loadVaultSnapshot / importVaultFiles /
 * saveVaultMapping / deleteVaultModel / importVaultBundle /
 * serializeVaultBundle / parseVaultBundle / createVaultModelSource /
 * resolveVaultMapping / dedupeVaultModels / hashModelBytes /
 * validateVaultTransform / vaultTransformToModelTransform /
 * normalizeVaultKey / vaultFormatFromName / DEFAULT_VAULT_TRANSFORM.
 *
 * Iteration 2 adds pure helpers (import validation, health/repair,
 * search/filter/sort, conflicts, bundle validation + embedded binaries,
 * unresolved-queue grouping/decisions, suggested transforms) plus persisted
 * async wrappers around them. Pure helpers never touch IndexedDB/localStorage
 * so the UI can preview results before committing anything.
 */

export type VaultMappingScope = 'component' | 'part' | 'package' | 'family' | 'manual';
export interface VaultTransform {
  offsetMm: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
  pinOneCorner: 'nw' | 'ne' | 'sw' | 'se' | 'center';
}
export interface VaultModelMeta {
  id: string;
  /** Original file name; kept stable so format/stem derivation never breaks. */
  name: string;
  /** User rename (iteration 2). Display this instead of `name` when present. */
  displayName?: string;
  aliases: string[];
  format: ModelFormat;
  sizeBytes: number;
  stem: string;
  tags?: string[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}
export interface VaultMapping {
  id: string;
  modelId: string;
  scope: VaultMappingScope;
  match: string;
  boardSha256?: string;
  transform: VaultTransform;
  enabled: boolean;
  priority: number;
  origin: 'manual' | 'import' | 'bundle' | 'accepted-suggestion';
  createdAt: number;
  updatedAt: number;
}
export interface VaultSnapshot { models: VaultModelMeta[]; mappings: VaultMapping[]; storageAvailable: boolean; status: string }
export interface VaultBundleBinary {
  modelId: string;
  format: ModelFormat;
  sizeBytes: number;
  encoding: 'base64';
  dataBase64: string;
}
export interface VaultBundle {
  kind: 'pcb3d-model-vault';
  /** 1 = metadata/mappings only. 2 = may embed base64 binaries (explicit opt-in). */
  version: 1 | 2;
  exportedAt: string;
  includesBinaries?: boolean;
  models: VaultModelMeta[];
  mappings: VaultMapping[];
  binaries?: VaultBundleBinary[];
}

export const DEFAULT_VAULT_TRANSFORM: VaultTransform = {
  offsetMm: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1, pinOneCorner: 'nw',
};
export const VAULT_MODEL_EXTENSIONS = ['step', 'stp', 'obj', 'glb', 'gltf'] as const;
/** Hard per-file import cap; larger files are rejected before hashing/storage. */
export const MAX_VAULT_MODEL_BYTES = 64 * 1024 * 1024;
/** Files above this import with a large-file warning (quota pressure). */
export const VAULT_IMPORT_WARN_BYTES = 25 * 1024 * 1024;
/** Embedded-bundle decoded-binary cap accepted on import. */
export const MAX_VAULT_BUNDLE_BINARY_BYTES = 128 * 1024 * 1024;
/** Embedded bundles above this should be confirmed with the user first. */
export const VAULT_BUNDLE_WARN_BYTES = 10 * 1024 * 1024;
export const VAULT_QUEUE_DECISIONS_STORAGE_KEY = 'dla-pcb3d-vault-queue-decisions-v1';

const VAULT_SCOPES: readonly VaultMappingScope[] = ['component', 'part', 'package', 'family', 'manual'];
const SCOPE_RANK: Record<VaultMappingScope, number> = { component: 0, manual: 1, part: 2, package: 3, family: 4 };

export function normalizeVaultKey(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
export function vaultFormatFromName(name: string): ModelFormat | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'stp' || ext === 'step') return 'step';
  if (ext === 'obj' || ext === 'glb' || ext === 'gltf') return ext;
  return null;
}
export function formatVaultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KiB', 'MiB', 'GiB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i++) { value /= 1024; unit = units[i]; }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${unit}`;
}

/* ------------------------------------------------------------------ */
/* Normalization: tags / model meta / mappings / transforms            */
/* ------------------------------------------------------------------ */

/** Trim, drop empties, de-dupe case-insensitively (first spelling wins), cap count/length. */
export function normalizeVaultTags(tags: readonly string[] | string | undefined | null): string[] {
  const raw = typeof tags === 'string' ? tags.split(/[,\n;]+/) : tags ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of raw) {
    const clean = String(tag).trim().replace(/\s+/g, ' ').slice(0, 48);
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 32) break;
  }
  return out;
}

export function vaultModelDisplayName(model: Pick<VaultModelMeta, 'name' | 'displayName'>): string {
  return model.displayName?.trim() || model.name;
}

/** Fill defaults for records written by iteration 1 / older bundles. Never mutates input. */
export function normalizeVaultModelMeta(model: VaultModelMeta): VaultModelMeta {
  const displayName = model.displayName?.trim().slice(0, 200);
  const notes = model.notes?.trim().slice(0, 4000);
  return {
    ...model,
    displayName: displayName || undefined,
    aliases: [...new Set((model.aliases ?? []).filter((a) => typeof a === 'string' && a && a !== model.name))],
    format: model.format ?? vaultFormatFromName(model.name) ?? 'step',
    sizeBytes: Number.isFinite(model.sizeBytes) && model.sizeBytes > 0 ? model.sizeBytes : 0,
    stem: model.stem || model.name.replace(/\.[^.]+$/, ''),
    tags: normalizeVaultTags(model.tags),
    notes: notes || undefined,
    createdAt: Number.isFinite(model.createdAt) ? model.createdAt : 0,
    updatedAt: Number.isFinite(model.updatedAt) ? model.updatedAt : 0,
  };
}

export function normalizeVaultMapping(mapping: VaultMapping): VaultMapping {
  return {
    ...mapping,
    scope: VAULT_SCOPES.includes(mapping.scope) ? mapping.scope : 'package',
    match: String(mapping.match ?? '').trim(),
    transform: validateVaultTransform(mapping.transform ?? DEFAULT_VAULT_TRANSFORM),
    enabled: mapping.enabled !== false,
    priority: Number.isFinite(mapping.priority) ? mapping.priority : 0,
    origin: ['manual', 'import', 'bundle', 'accepted-suggestion'].includes(mapping.origin) ? mapping.origin : 'manual',
    createdAt: Number.isFinite(mapping.createdAt) ? mapping.createdAt : 0,
    updatedAt: Number.isFinite(mapping.updatedAt) ? mapping.updatedAt : 0,
  };
}

export function validateVaultTransform(t: VaultTransform): VaultTransform {
  const triple = (v: readonly number[]): [number, number, number] => [
    Number.isFinite(v[0]) ? v[0] : 0,
    Number.isFinite(v[1]) ? v[1] : 0,
    Number.isFinite(v[2]) ? v[2] : 0,
  ];
  const scale = Number.isFinite(t.scale) && t.scale > 0 ? Math.min(t.scale, 1000) : 1;
  return {
    offsetMm: triple(t.offsetMm ?? [0, 0, 0]),
    rotationDeg: triple(t.rotationDeg ?? [0, 0, 0]),
    scale,
    pinOneCorner: ['nw', 'ne', 'sw', 'se', 'center'].includes(t.pinOneCorner) ? t.pinOneCorner : 'nw',
  };
}
/** Pin-1 alignment is expressed as a Y rotation so vendor STEP orientation can be corrected without scaling. */
export function vaultTransformToModelTransform(t: VaultTransform): NonNullable<ModelRef['transform']> {
  const valid = validateVaultTransform(t);
  const pinOneRotation = { nw: 0, ne: 270, se: 180, sw: 90, center: 0 }[valid.pinOneCorner];
  return {
    offsetMm: valid.offsetMm,
    rotationDeg: [valid.rotationDeg[0], valid.rotationDeg[1] + pinOneRotation, valid.rotationDeg[2]],
    scale: valid.scale,
  };
}

export interface VaultModelPatch {
  /** Rename: sets displayName, keeps the original file name/format. Empty string clears it. */
  displayName?: string;
  tags?: readonly string[] | string;
  notes?: string;
  aliases?: readonly string[];
}
/** Pure rename/tags/notes update. Returns a new meta; `now` is injectable for tests. */
export function applyVaultModelPatch(model: VaultModelMeta, patch: VaultModelPatch, now = Date.now()): VaultModelMeta {
  return normalizeVaultModelMeta({
    ...model,
    displayName: patch.displayName !== undefined ? patch.displayName : model.displayName,
    tags: patch.tags !== undefined ? normalizeVaultTags(patch.tags) : model.tags,
    notes: patch.notes !== undefined ? patch.notes : model.notes,
    aliases: patch.aliases !== undefined ? [...patch.aliases] : model.aliases,
    updatedAt: now,
  });
}
/** Pure list version of applyVaultModelPatch; unknown ids return the list unchanged (copied). */
export function patchVaultModelList(
  models: readonly VaultModelMeta[], modelId: string, patch: VaultModelPatch, now = Date.now(),
): VaultModelMeta[] {
  return models.map((m) => (m.id === modelId ? applyVaultModelPatch(m, patch, now) : normalizeVaultModelMeta(m)));
}

/* ------------------------------------------------------------------ */
/* Import validation                                                   */
/* ------------------------------------------------------------------ */

export type VaultImportErrorCode =
  | 'unsupported-extension' | 'unsupported-mime' | 'empty-file' | 'too-large'
  | 'corrupt-step-header' | 'corrupt-glb-header' | 'corrupt-gltf' | 'corrupt-obj' | 'read-failed';
export type VaultImportWarningCode =
  | 'mime-mismatch' | 'large-file' | 'missing-step-footer' | 'no-obj-geometry';
export interface VaultImportIssue {
  code: VaultImportErrorCode | VaultImportWarningCode;
  severity: 'error' | 'warning';
  message: string;
}
export interface VaultImportCandidate {
  name: string;
  /** Browser File.type; often '' for STEP/OBJ — empty is always accepted. */
  type?: string;
  size?: number;
  bytes?: ArrayBuffer | Uint8Array;
}
export interface VaultImportValidation {
  ok: boolean;
  format: ModelFormat | null;
  sizeBytes: number;
  errors: VaultImportIssue[];
  warnings: VaultImportIssue[];
}
export interface VaultImportFileResult {
  name: string;
  status: 'added' | 'deduped' | 'skipped' | 'error';
  modelId?: string;
  format?: ModelFormat;
  sizeBytes: number;
  errors: VaultImportIssue[];
  warnings: VaultImportIssue[];
}
export interface VaultImportFilesResult {
  snapshot: VaultSnapshot;
  added: number;
  deduped: number;
  /** Names of files not imported (validation or read failure), as in iteration 1. */
  skipped: string[];
  /** Per-file detail for UI reporting (iteration 2). */
  results: VaultImportFileResult[];
}

const ALLOWED_MIME: Record<ModelFormat, readonly string[]> = {
  step: ['', 'application/octet-stream', 'model/step', 'application/step', 'application/x-step', 'text/plain'],
  obj: ['', 'application/octet-stream', 'model/obj', 'text/plain'],
  glb: ['', 'application/octet-stream', 'model/gltf-binary'],
  gltf: ['', 'application/octet-stream', 'model/gltf+json', 'application/json', 'text/plain'],
};

function bytesView(bytes: ArrayBuffer | Uint8Array): Uint8Array {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}
function decodeLatin1(view: Uint8Array, start: number, end: number): string {
  let out = '';
  const slice = view.subarray(Math.max(0, start), Math.min(view.length, end));
  for (let i = 0; i < slice.length; i += 8192) {
    out += String.fromCharCode(...slice.subarray(i, i + 8192));
  }
  return out;
}

/**
 * Validate one import candidate: extension, MIME (clearly-wrong types are
 * errors, unknown non-empty types are warnings because browsers report STEP /
 * OBJ inconsistently), empty/oversize, and — when bytes are supplied —
 * STEP Part-21 header, GLB magic/version/length, glTF JSON, OBJ binary check.
 */
export function validateVaultImport(
  candidate: VaultImportCandidate,
  options: { maxBytes?: number; warnBytes?: number } = {},
): VaultImportValidation {
  const errors: VaultImportIssue[] = [];
  const warnings: VaultImportIssue[] = [];
  const format = vaultFormatFromName(candidate.name ?? '');
  const view = candidate.bytes ? bytesView(candidate.bytes) : null;
  const sizeBytes = view ? view.byteLength : candidate.size ?? 0;
  const maxBytes = options.maxBytes ?? MAX_VAULT_MODEL_BYTES;
  const warnBytes = options.warnBytes ?? VAULT_IMPORT_WARN_BYTES;

  if (!format) {
    errors.push({
      code: 'unsupported-extension', severity: 'error',
      message: `"${candidate.name}" is not a supported model file (${VAULT_MODEL_EXTENSIONS.join(', ')}).`,
    });
    return { ok: false, format: null, sizeBytes, errors, warnings };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    errors.push({ code: 'empty-file', severity: 'error', message: `"${candidate.name}" is empty.` });
  } else if (sizeBytes > maxBytes) {
    errors.push({
      code: 'too-large', severity: 'error',
      message: `"${candidate.name}" is ${formatVaultBytes(sizeBytes)}, over the ${formatVaultBytes(maxBytes)} vault import limit.`,
    });
  } else if (sizeBytes > warnBytes) {
    warnings.push({
      code: 'large-file', severity: 'warning',
      message: `"${candidate.name}" is ${formatVaultBytes(sizeBytes)}; large models consume IndexedDB quota quickly.`,
    });
  }
  const mime = (candidate.type ?? '').split(';')[0].trim().toLowerCase();
  if (mime && !ALLOWED_MIME[format].includes(mime)) {
    if (/^(image|video|audio)\//.test(mime) || mime === 'application/pdf' || mime === 'text/html') {
      errors.push({
        code: 'unsupported-mime', severity: 'error',
        message: `"${candidate.name}" reports MIME type ${mime}, which cannot be a ${format.toUpperCase()} model.`,
      });
    } else {
      warnings.push({
        code: 'mime-mismatch', severity: 'warning',
        message: `"${candidate.name}" reports unexpected MIME type ${mime} for ${format.toUpperCase()}; content checks decide.`,
      });
    }
  }
  if (view && view.byteLength > 0) {
    if (format === 'step') {
      const head = decodeLatin1(view, 0, 8192).replace(/^﻿/, '');
      if (!/ISO-10303-21\s*;/.test(head.slice(0, 1024)) || !/HEADER\s*;/.test(head)) {
        errors.push({
          code: 'corrupt-step-header', severity: 'error',
          message: `"${candidate.name}" has no ISO-10303-21 / HEADER section; it is not a valid STEP Part-21 file.`,
        });
      } else if (!/END-ISO-10303-21\s*;/.test(decodeLatin1(view, view.byteLength - 4096, view.byteLength))) {
        warnings.push({
          code: 'missing-step-footer', severity: 'warning',
          message: `"${candidate.name}" lacks the END-ISO-10303-21 footer; the file may be truncated.`,
        });
      }
    } else if (format === 'glb') {
      const magic = view.byteLength >= 4 ? decodeLatin1(view, 0, 4) : '';
      if (view.byteLength < 12 || magic !== 'glTF') {
        errors.push({
          code: 'corrupt-glb-header', severity: 'error',
          message: `"${candidate.name}" lacks the glTF binary magic; it is not a valid GLB file.`,
        });
      } else {
        const version = new DataView(view.buffer, view.byteOffset, view.byteLength).getUint32(4, true);
        const declared = new DataView(view.buffer, view.byteOffset, view.byteLength).getUint32(8, true);
        if (version !== 2) {
          errors.push({ code: 'corrupt-glb-header', severity: 'error', message: `"${candidate.name}" is GLB version ${version}; only version 2 is supported.` });
        } else if (declared !== view.byteLength) {
          errors.push({
            code: 'corrupt-glb-header', severity: 'error',
            message: `"${candidate.name}" GLB header declares ${declared} bytes but the file is ${view.byteLength} bytes (truncated or corrupt).`,
          });
        }
      }
    } else if (format === 'gltf') {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(view)) as { asset?: { version?: unknown } };
        if (!parsed || typeof parsed !== 'object' || !parsed.asset) throw new Error('missing asset');
      } catch {
        errors.push({ code: 'corrupt-gltf', severity: 'error', message: `"${candidate.name}" is not valid glTF JSON (parse failed or asset section missing).` });
      }
    } else if (format === 'obj') {
      const head = view.subarray(0, 8192);
      if (head.includes(0)) {
        errors.push({ code: 'corrupt-obj', severity: 'error', message: `"${candidate.name}" contains binary data; it is not a text OBJ file.` });
      } else if (!/^\s*(v|f)\s/m.test(decodeLatin1(view, 0, 65536))) {
        warnings.push({ code: 'no-obj-geometry', severity: 'warning', message: `"${candidate.name}" has no vertex/face lines near the start; it may contain no geometry.` });
      }
    }
  }
  return { ok: errors.length === 0, format, sizeBytes, errors, warnings };
}
/** Convenience wrapper when bytes are already in hand. */
export function validateVaultModelBytes(
  name: string, bytes: ArrayBuffer | Uint8Array, options: { maxBytes?: number; type?: string } = {},
): VaultImportValidation {
  return validateVaultImport({ name, type: options.type, bytes }, options);
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
function rotr(x: number, n: number): number { return (x >>> n) | (x << (32 - n)); }
function sha256HexSync(buffer: ArrayBuffer): string {
  const input = new Uint8Array(buffer);
  const bitLen = input.length * 8;
  const paddedLen = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, '0')).join('');
}

export async function hashModelBytes(bytes: ArrayBuffer): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch { /* fall through to deterministic pure-JS SHA-256 */ }
  return sha256HexSync(bytes);
}

/** Merge same-id records: aliases/tags union, later displayName/notes win, size/updated max, created min. */
export function dedupeVaultModels(models: readonly VaultModelMeta[]): VaultModelMeta[] {
  const byId = new Map<string, VaultModelMeta>();
  for (const raw of models) {
    const model = normalizeVaultModelMeta(raw);
    const existing = byId.get(model.id);
    if (!existing) { byId.set(model.id, model); continue; }
    existing.aliases = [...new Set([...existing.aliases, model.name, ...model.aliases])].filter((a) => a !== existing.name);
    existing.tags = normalizeVaultTags([...(existing.tags ?? []), ...(model.tags ?? [])]);
    if (model.displayName) existing.displayName = model.displayName;
    if (model.notes) existing.notes = model.notes;
    existing.sizeBytes = Math.max(existing.sizeBytes, model.sizeBytes);
    existing.createdAt = Math.min(existing.createdAt || model.createdAt, model.createdAt || existing.createdAt);
    existing.updatedAt = Math.max(existing.updatedAt, model.updatedAt);
  }
  return [...byId.values()].sort((a, b) => vaultModelDisplayName(a).localeCompare(vaultModelDisplayName(b)));
}

export function resolveVaultMapping(
  component: Pick<ModelComponent, 'id' | 'refDes' | 'part' | 'package'>,
  spec: PackageSpec | undefined,
  mappings: readonly VaultMapping[],
  boardSha256?: string,
): VaultMapping | null {
  const candidates = mappings.filter((mapping) => {
    if (!mapping.enabled) return false;
    const match = normalizeVaultKey(mapping.match);
    switch (mapping.scope) {
      case 'component':
        return (!mapping.boardSha256 || mapping.boardSha256 === boardSha256) &&
          (match === normalizeVaultKey(component.refDes) || mapping.match === component.id);
      case 'manual':
        return match === normalizeVaultKey(component.package) || match === normalizeVaultKey(component.part) || mapping.match === component.id;
      case 'part': return match === normalizeVaultKey(component.part);
      case 'package': return match === normalizeVaultKey(component.package);
      case 'family': {
        if (!spec) return false;
        const familyKeys = [spec.family, spec.code, spec.subtype ?? '', spec.canonicalDesignation ?? '', packageSpecKey(spec)];
        return familyKeys.some((key) => normalizeVaultKey(key) === match || key === mapping.match);
      }
    }
  });
  candidates.sort((a, b) =>
    SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] || b.priority - a.priority || b.updatedAt - a.updatedAt);
  return candidates[0] ?? null;
}

/* ------------------------------------------------------------------ */
/* Search / filter / sort                                              */
/* ------------------------------------------------------------------ */

export type VaultModelSortKey = 'name' | 'size' | 'created' | 'updated' | 'format';
export interface VaultModelFilter {
  /** Whitespace-separated tokens, all must match name/displayName/aliases/stem/tags/notes/id/format. */
  query?: string;
  format?: ModelFormat | readonly ModelFormat[];
  tag?: string;
  /** Requires `mappings` argument to evaluate. */
  hasMappings?: boolean;
  minSizeBytes?: number;
  maxSizeBytes?: number;
  /** Model ids known to lack blobs (from checkVaultHealth); only those pass. */
  onlyMissingBlobIds?: ReadonlySet<string> | readonly string[];
}
export type VaultMappingSortKey = 'scope' | 'priority' | 'updated' | 'match';
export interface VaultMappingFilter {
  query?: string;
  scope?: VaultMappingScope | readonly VaultMappingScope[];
  modelId?: string;
  enabled?: boolean;
}
export interface VaultTagCount { tag: string; count: number }

function queryTokens(query: string | undefined): string[] {
  return (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
}
function matchesTokens(haystack: string, tokens: readonly string[]): boolean {
  const lower = haystack.toLowerCase();
  return tokens.every((token) => lower.includes(token));
}

export function filterVaultModels(
  models: readonly VaultModelMeta[], filter: VaultModelFilter = {}, mappings?: readonly VaultMapping[],
): VaultModelMeta[] {
  const tokens = queryTokens(filter.query);
  const formats = filter.format ? (Array.isArray(filter.format) ? filter.format : [filter.format]) : null;
  const mappedIds = mappings ? new Set(mappings.map((m) => m.modelId)) : null;
  const missing = filter.onlyMissingBlobIds ? new Set(filter.onlyMissingBlobIds) : null;
  const tag = filter.tag?.trim().toLowerCase();
  return models.map(normalizeVaultModelMeta).filter((model) => {
    if (formats && !formats.includes(model.format)) return false;
    if (tag && !(model.tags ?? []).some((t) => t.toLowerCase() === tag)) return false;
    if (filter.minSizeBytes !== undefined && model.sizeBytes < filter.minSizeBytes) return false;
    if (filter.maxSizeBytes !== undefined && model.sizeBytes > filter.maxSizeBytes) return false;
    if (missing && !missing.has(model.id)) return false;
    if (filter.hasMappings !== undefined && mappedIds && mappedIds.has(model.id) !== filter.hasMappings) return false;
    if (tokens.length) {
      const haystack = [model.name, model.displayName ?? '', model.stem, model.id, model.format,
        ...model.aliases, ...(model.tags ?? []), model.notes ?? ''].join(' ');
      if (!matchesTokens(haystack, tokens)) return false;
    }
    return true;
  });
}
export function searchVaultModels(
  models: readonly VaultModelMeta[], query: string, mappings?: readonly VaultMapping[],
): VaultModelMeta[] {
  return filterVaultModels(models, { query }, mappings);
}
export function sortVaultModels(
  models: readonly VaultModelMeta[], key: VaultModelSortKey = 'name', direction: 'asc' | 'desc' = 'asc',
): VaultModelMeta[] {
  const sign = direction === 'desc' ? -1 : 1;
  return [...models].sort((a, b) => {
    let cmp = 0;
    switch (key) {
      case 'size': cmp = a.sizeBytes - b.sizeBytes; break;
      case 'created': cmp = a.createdAt - b.createdAt; break;
      case 'updated': cmp = a.updatedAt - b.updatedAt; break;
      case 'format': cmp = a.format.localeCompare(b.format); break;
      default: cmp = vaultModelDisplayName(a).localeCompare(vaultModelDisplayName(b));
    }
    return sign * (cmp || vaultModelDisplayName(a).localeCompare(vaultModelDisplayName(b)));
  });
}
export function collectVaultTags(models: readonly VaultModelMeta[]): VaultTagCount[] {
  const counts = new Map<string, VaultTagCount>();
  for (const model of models) {
    for (const tag of normalizeVaultTags(model.tags)) {
      const entry = counts.get(tag.toLowerCase()) ?? { tag, count: 0 };
      entry.count++;
      counts.set(tag.toLowerCase(), entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function filterVaultMappings(
  mappings: readonly VaultMapping[], filter: VaultMappingFilter = {},
): VaultMapping[] {
  const tokens = queryTokens(filter.query);
  const scopes = filter.scope ? (Array.isArray(filter.scope) ? filter.scope : [filter.scope]) : null;
  return mappings.map(normalizeVaultMapping).filter((mapping) => {
    if (scopes && !scopes.includes(mapping.scope)) return false;
    if (filter.modelId && mapping.modelId !== filter.modelId) return false;
    if (filter.enabled !== undefined && mapping.enabled !== filter.enabled) return false;
    if (tokens.length && !matchesTokens(
      [mapping.match, mapping.scope, mapping.modelId, mapping.id, mapping.origin].join(' '), tokens)) return false;
    return true;
  });
}
export function searchVaultMappings(mappings: readonly VaultMapping[], query: string): VaultMapping[] {
  return filterVaultMappings(mappings, { query });
}
export function sortVaultMappings(
  mappings: readonly VaultMapping[], key: VaultMappingSortKey = 'scope', direction: 'asc' | 'desc' = 'asc',
): VaultMapping[] {
  const sign = direction === 'desc' ? -1 : 1;
  return [...mappings].sort((a, b) => {
    let cmp = 0;
    switch (key) {
      case 'priority': cmp = b.priority - a.priority; break;
      case 'updated': cmp = b.updatedAt - a.updatedAt; break;
      case 'match': cmp = a.match.localeCompare(b.match); break;
      default: cmp = SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] || b.priority - a.priority;
    }
    return sign * (cmp || b.updatedAt - a.updatedAt || a.match.localeCompare(b.match));
  });
}

/* ------------------------------------------------------------------ */
/* Mapping conflicts / clone / enable / bulk list ops / selection      */
/* ------------------------------------------------------------------ */

let mappingIdCounter = 0;
export function createVaultMappingId(seed?: string): string {
  const suffix = seed ? normalizeVaultKey(seed).slice(0, 40) : '';
  try {
    if (globalThis.crypto?.randomUUID) return `map-${suffix ? `${suffix}-` : ''}${globalThis.crypto.randomUUID()}`;
  } catch { /* fall through */ }
  mappingIdCounter++;
  return `map-${suffix ? `${suffix}-` : ''}${Date.now().toString(36)}-${mappingIdCounter}-${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export interface VaultMappingConflict {
  /** scope|normalizedMatch|boardSha256 grouping key. */
  key: string;
  scope: VaultMappingScope;
  match: string;
  normalizedMatch: string;
  boardSha256?: string;
  mappingIds: string[];
  modelIds: string[];
  enabledMappingIds: string[];
  /** Mapping resolveVaultMapping would pick among the enabled set (priority, then newest). */
  winnerMappingId: string | null;
  message: string;
}

function mappingGroupKey(mapping: VaultMapping): string {
  return `${mapping.scope}|${normalizeVaultKey(mapping.match)}|${mapping.boardSha256 ?? ''}`;
}
function mappingWinner(mappings: readonly VaultMapping[]): VaultMapping | null {
  const enabled = mappings.filter((m) => m.enabled);
  if (!enabled.length) return null;
  return [...enabled].sort((a, b) => b.priority - a.priority || b.updatedAt - a.updatedAt)[0];
}

/**
 * Same scope + same normalized match (+ same board) pointing at different
 * models. By default only enabled mappings conflict (disabled ones are inert);
 * pass includeDisabled to audit everything.
 */
export function detectVaultMappingConflicts(
  mappings: readonly VaultMapping[], options: { includeDisabled?: boolean } = {},
): VaultMappingConflict[] {
  const groups = new Map<string, VaultMapping[]>();
  for (const raw of mappings) {
    const mapping = normalizeVaultMapping(raw);
    if (!options.includeDisabled && !mapping.enabled) continue;
    const key = mappingGroupKey(mapping);
    groups.set(key, [...(groups.get(key) ?? []), mapping]);
  }
  const conflicts: VaultMappingConflict[] = [];
  for (const [key, group] of groups) {
    const modelIds = [...new Set(group.map((m) => m.modelId))];
    if (modelIds.length < 2) continue;
    const winner = mappingWinner(group);
    conflicts.push({
      key,
      scope: group[0].scope,
      match: group[0].match,
      normalizedMatch: normalizeVaultKey(group[0].match),
      boardSha256: group[0].boardSha256,
      mappingIds: group.map((m) => m.id),
      modelIds,
      enabledMappingIds: group.filter((m) => m.enabled).map((m) => m.id),
      winnerMappingId: winner?.id ?? null,
      message: `${group.length} ${group[0].scope} mappings for "${group[0].match}" point at ${modelIds.length} different models` +
        (winner ? `; "${winner.id}" currently wins (priority/newest).` : '; none are enabled.'),
    });
  }
  return conflicts.sort((a, b) => SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] || a.match.localeCompare(b.match));
}

/** Clone with a fresh id (unless overrides.id is given) and fresh timestamps. */
export function cloneVaultMapping(
  mapping: VaultMapping, overrides: Partial<VaultMapping> = {}, now = Date.now(),
): VaultMapping {
  const base = normalizeVaultMapping(mapping);
  return normalizeVaultMapping({
    ...base,
    ...overrides,
    id: overrides.id ?? createVaultMappingId(`${base.scope}-${base.match}`),
    transform: validateVaultTransform(overrides.transform ?? base.transform),
    createdAt: now,
    updatedAt: now,
  });
}
export function withVaultMappingEnabled(mapping: VaultMapping, enabled: boolean, now = Date.now()): VaultMapping {
  return { ...normalizeVaultMapping(mapping), enabled, updatedAt: now };
}
export function toggleVaultMappingEnabled(mapping: VaultMapping, now = Date.now()): VaultMapping {
  return withVaultMappingEnabled(mapping, !mapping.enabled, now);
}
export function setVaultMappingsEnabled(
  mappings: readonly VaultMapping[], mappingIds: Iterable<string>, enabled: boolean, now = Date.now(),
): VaultMapping[] {
  const ids = new Set(mappingIds);
  return mappings.map((m) => (ids.has(m.id) ? withVaultMappingEnabled(m, enabled, now) : normalizeVaultMapping(m)));
}
/** Pure bulk delete from a mapping list. */
export function removeVaultMappings(mappings: readonly VaultMapping[], mappingIds: Iterable<string>): VaultMapping[] {
  const ids = new Set(mappingIds);
  return mappings.filter((m) => !ids.has(m.id)).map(normalizeVaultMapping);
}

export interface VaultSelection {
  modelIds?: Iterable<string>;
  mappingIds?: Iterable<string>;
  /** Default true when modelIds are given: also take mappings pointing at selected models. */
  includeMappingsForSelectedModels?: boolean;
}
/**
 * Subset a snapshot for export/preview.
 * - modelIds only: those models + (by default) their mappings.
 * - mappingIds only: those mappings + the models they reference (bundle stays valid).
 * - both: union of the two rules. Neither: everything.
 */
export function selectVaultSnapshot(snapshot: VaultSnapshot, selection: VaultSelection = {}): VaultSnapshot {
  const modelIds = selection.modelIds ? new Set(selection.modelIds) : null;
  const mappingIds = selection.mappingIds ? new Set(selection.mappingIds) : null;
  if (!modelIds && !mappingIds) {
    return { ...snapshot, models: dedupeVaultModels(snapshot.models), mappings: snapshot.mappings.map(normalizeVaultMapping) };
  }
  const includeForModels = selection.includeMappingsForSelectedModels !== false;
  const mappings = snapshot.mappings.map(normalizeVaultMapping).filter((m) =>
    (mappingIds?.has(m.id) ?? false) || (includeForModels && modelIds !== null && modelIds.has(m.modelId)));
  const referenced = new Set(mappings.map((m) => m.modelId));
  const models = dedupeVaultModels(snapshot.models).filter((m) =>
    (modelIds?.has(m.id) ?? false) || referenced.has(m.id));
  const keptModelIds = new Set(models.map((m) => m.id));
  return {
    ...snapshot,
    models,
    // Never export a mapping whose model was not selected.
    mappings: mappings.filter((m) => keptModelIds.has(m.modelId)),
  };
}

/* ------------------------------------------------------------------ */
/* Health check + repair                                               */
/* ------------------------------------------------------------------ */

export interface VaultHealthIssue {
  code: 'missing-blob' | 'orphan-blob' | 'orphan-mapping' | 'duplicate-model' | 'duplicate-name'
    | 'duplicate-mapping' | 'mapping-conflict' | 'empty-match';
  severity: 'error' | 'warning' | 'info';
  message: string;
  modelId?: string;
  mappingId?: string;
}
export interface VaultHealthReport {
  ok: boolean;
  /** False when blobIds were not supplied: missing/orphan blob lists are then empty/unknown. */
  checkedBlobs: boolean;
  modelCount: number;
  mappingCount: number;
  totalModelBytes: number;
  disabledMappingCount: number;
  missingBlobModelIds: string[];
  orphanBlobIds: string[];
  orphanMappingIds: string[];
  duplicateModelIds: string[];
  duplicateModelGroups: { id: string; count: number; names: string[] }[];
  duplicateNameGroups: { normalizedName: string; modelIds: string[]; names: string[] }[];
  /** Extra mapping ids beyond the keeper for exact duplicates (same scope/match/board/model). */
  duplicateMappingIds: string[];
  conflicts: VaultMappingConflict[];
  issues: VaultHealthIssue[];
}

export function checkVaultHealth(
  snapshot: Pick<VaultSnapshot, 'models' | 'mappings'>,
  options: { blobIds?: Iterable<string> | null } = {},
): VaultHealthReport {
  const models = snapshot.models.map(normalizeVaultModelMeta);
  const mappings = snapshot.mappings.map(normalizeVaultMapping);
  const modelIds = new Set(models.map((m) => m.id));
  const issues: VaultHealthIssue[] = [];

  const byId = new Map<string, VaultModelMeta[]>();
  for (const model of models) byId.set(model.id, [...(byId.get(model.id) ?? []), model]);
  const duplicateModelGroups = [...byId.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([id, group]) => ({ id, count: group.length, names: group.map((m) => m.name) }));
  for (const group of duplicateModelGroups) {
    issues.push({ code: 'duplicate-model', severity: 'warning', modelId: group.id, message: `Model ${group.id.slice(0, 12)}… has ${group.count} metadata records (${group.names.join(', ')}); dedupe merges them.` });
  }

  const byName = new Map<string, VaultModelMeta[]>();
  for (const model of dedupeVaultModels(models)) {
    const key = normalizeVaultKey(model.stem);
    byName.set(key, [...(byName.get(key) ?? []), model]);
  }
  const duplicateNameGroups = [...byName.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([normalizedName, group]) => ({ normalizedName, modelIds: group.map((m) => m.id), names: group.map((m) => m.name) }));
  for (const group of duplicateNameGroups) {
    issues.push({ code: 'duplicate-name', severity: 'info', message: `${group.names.length} different models share the name stem "${group.names[0]}" (${group.names.join(', ')}); check they are really distinct revisions.` });
  }

  const orphanMappingIds = mappings.filter((m) => !modelIds.has(m.modelId)).map((m) => m.id);
  for (const mapping of mappings.filter((m) => !modelIds.has(m.modelId))) {
    issues.push({ code: 'orphan-mapping', severity: 'error', mappingId: mapping.id, modelId: mapping.modelId, message: `Mapping "${mapping.id}" (${mapping.scope}: ${mapping.match}) points at missing model ${mapping.modelId.slice(0, 12)}…` });
  }
  for (const mapping of mappings.filter((m) => !m.match)) {
    issues.push({ code: 'empty-match', severity: 'error', mappingId: mapping.id, message: `Mapping "${mapping.id}" has an empty match string and can never resolve.` });
  }

  const exactGroups = new Map<string, VaultMapping[]>();
  for (const mapping of mappings) {
    const key = `${mappingGroupKey(mapping)}|${mapping.modelId}`;
    exactGroups.set(key, [...(exactGroups.get(key) ?? []), mapping]);
  }
  const duplicateMappingIds: string[] = [];
  for (const group of exactGroups.values()) {
    if (group.length < 2) continue;
    const keeper = [...group].sort((a, b) =>
      Number(b.enabled) - Number(a.enabled) || b.priority - a.priority || b.updatedAt - a.updatedAt)[0];
    for (const extra of group.filter((m) => m.id !== keeper.id)) {
      duplicateMappingIds.push(extra.id);
      issues.push({ code: 'duplicate-mapping', severity: 'warning', mappingId: extra.id, message: `Mapping "${extra.id}" duplicates "${keeper.id}" (${extra.scope}: ${extra.match} → same model).` });
    }
  }

  const conflicts = detectVaultMappingConflicts(mappings);
  for (const conflict of conflicts) {
    issues.push({ code: 'mapping-conflict', severity: 'warning', message: conflict.message });
  }

  const checkedBlobs = options.blobIds !== undefined && options.blobIds !== null;
  const blobIds = checkedBlobs ? new Set(options.blobIds) : new Set<string>();
  const missingBlobModelIds = checkedBlobs
    ? dedupeVaultModels(models).filter((m) => !blobIds.has(m.id)).map((m) => m.id) : [];
  for (const modelId of missingBlobModelIds) {
    const model = models.find((m) => m.id === modelId);
    issues.push({ code: 'missing-blob', severity: 'error', modelId, message: `Model "${model ? vaultModelDisplayName(model) : modelId}" has metadata/mappings but no stored bytes; re-import the file or an embedded bundle.` });
  }
  const orphanBlobIds = checkedBlobs ? [...blobIds].filter((id) => !modelIds.has(id)) : [];
  for (const blobId of orphanBlobIds) {
    issues.push({ code: 'orphan-blob', severity: 'warning', modelId: blobId, message: `Stored bytes ${blobId.slice(0, 12)}… have no model metadata; cleanup can reclaim them.` });
  }

  return {
    ok: !issues.some((i) => i.severity === 'error'),
    checkedBlobs,
    modelCount: dedupeVaultModels(models).length,
    mappingCount: mappings.length,
    totalModelBytes: dedupeVaultModels(models).reduce((sum, m) => sum + m.sizeBytes, 0),
    disabledMappingCount: mappings.filter((m) => !m.enabled).length,
    missingBlobModelIds,
    orphanBlobIds,
    orphanMappingIds,
    duplicateModelIds: duplicateModelGroups.map((g) => g.id),
    duplicateModelGroups,
    duplicateNameGroups,
    duplicateMappingIds,
    conflicts,
    issues,
  };
}

export interface VaultRepairOptions {
  blobIds?: Iterable<string> | null;
  /** Default true. */
  dedupeModels?: boolean;
  /** Default true. */
  removeOrphanMappings?: boolean;
  /** Default true (exact duplicates only; conflicts are kept unless disabled below). */
  removeDuplicateMappings?: boolean;
  /** Default false: metadata is kept so re-importing the file restores mappings. */
  removeMissingBlobModels?: boolean;
  /** Default false: when true, non-winner enabled mappings in each conflict are disabled. */
  disableConflictingMappings?: boolean;
}
export interface VaultRepairResult {
  snapshot: VaultSnapshot;
  removedModelIds: string[];
  removedMappingIds: string[];
  disabledMappingIds: string[];
  orphanBlobIds: string[];
  reportBefore: VaultHealthReport;
  reportAfter: VaultHealthReport;
}

/** Pure repair preview: returns a cleaned snapshot plus exactly what changed. */
export function repairVaultSnapshot(snapshot: VaultSnapshot, options: VaultRepairOptions = {}): VaultRepairResult {
  const reportBefore = checkVaultHealth(snapshot, { blobIds: options.blobIds });
  let models = options.dedupeModels === false
    ? snapshot.models.map(normalizeVaultModelMeta) : dedupeVaultModels(snapshot.models);
  let mappings = snapshot.mappings.map(normalizeVaultMapping);
  const removedModelIds: string[] = [];
  const removedMappingIds = new Set<string>();
  const disabledMappingIds: string[] = [];

  if (options.removeMissingBlobModels && reportBefore.checkedBlobs) {
    const missing = new Set(reportBefore.missingBlobModelIds);
    removedModelIds.push(...missing);
    models = models.filter((m) => !missing.has(m.id));
    for (const mapping of mappings.filter((m) => missing.has(m.modelId))) removedMappingIds.add(mapping.id);
    mappings = mappings.filter((m) => !missing.has(m.modelId));
  }
  if (options.removeOrphanMappings !== false) {
    const ids = new Set(models.map((m) => m.id));
    for (const mapping of mappings.filter((m) => !ids.has(m.modelId) || !m.match)) removedMappingIds.add(mapping.id);
    mappings = mappings.filter((m) => ids.has(m.modelId) && m.match);
  }
  if (options.removeDuplicateMappings !== false) {
    const dupes = new Set(checkVaultHealth({ models, mappings }).duplicateMappingIds);
    for (const id of dupes) removedMappingIds.add(id);
    mappings = mappings.filter((m) => !dupes.has(m.id));
  }
  if (options.disableConflictingMappings) {
    for (const conflict of detectVaultMappingConflicts(mappings)) {
      for (const id of conflict.enabledMappingIds) {
        if (id !== conflict.winnerMappingId) disabledMappingIds.push(id);
      }
    }
    mappings = setVaultMappingsEnabled(mappings, disabledMappingIds, false);
  }
  const repaired: VaultSnapshot = {
    ...snapshot, models, mappings,
    status: `Vault repair: removed ${removedModelIds.length} model(s), ${removedMappingIds.size} mapping(s)` +
      (disabledMappingIds.length ? `, disabled ${disabledMappingIds.length} conflicting mapping(s)` : '') + '.',
  };
  return {
    snapshot: repaired,
    removedModelIds,
    removedMappingIds: [...removedMappingIds],
    disabledMappingIds,
    orphanBlobIds: reportBefore.orphanBlobIds,
    reportBefore,
    reportAfter: checkVaultHealth(repaired, { blobIds: options.blobIds }),
  };
}

/* ------------------------------------------------------------------ */
/* Storage quota estimate                                              */
/* ------------------------------------------------------------------ */

export interface VaultStorageEstimate {
  modelCount: number;
  mappingCount: number;
  totalModelBytes: number;
  metadataBytes: number;
  /** Model bytes + metadata JSON; IndexedDB overhead makes real usage somewhat higher. */
  estimatedBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
  availableBytes: number | null;
  usageRatio: number | null;
  overQuota: boolean;
  warning: string | null;
  source: 'navigator-storage' | 'snapshot-only';
}

/** Pure estimate; pass quota/usage from navigator.storage.estimate() when available. */
export function estimateVaultStorage(
  snapshot: Pick<VaultSnapshot, 'models' | 'mappings'>,
  options: { quotaBytes?: number | null; usageBytes?: number | null } = {},
): VaultStorageEstimate {
  const models = dedupeVaultModels(snapshot.models);
  const totalModelBytes = models.reduce((sum, m) => sum + m.sizeBytes, 0);
  const metadataBytes = new TextEncoder().encode(JSON.stringify({ models, mappings: snapshot.mappings })).byteLength;
  const estimatedBytes = totalModelBytes + metadataBytes;
  const quotaBytes = options.quotaBytes && options.quotaBytes > 0 ? options.quotaBytes : null;
  const usageBytes = options.usageBytes !== undefined && options.usageBytes !== null
    ? options.usageBytes : (quotaBytes ? estimatedBytes : null);
  const usageRatio = quotaBytes && usageBytes !== null ? usageBytes / quotaBytes : null;
  let warning: string | null = null;
  if (usageRatio !== null && usageRatio >= 1) {
    warning = `Vault storage is over quota (${formatVaultBytes(usageBytes ?? 0)} of ${formatVaultBytes(quotaBytes ?? 0)}); imports may fail until models are deleted.`;
  } else if (usageRatio !== null && usageRatio >= 0.95) {
    warning = `Vault storage is ${(usageRatio * 100).toFixed(0)}% full (${formatVaultBytes(usageBytes ?? 0)} of ${formatVaultBytes(quotaBytes ?? 0)}); delete unused models soon.`;
  } else if (usageRatio !== null && usageRatio >= 0.8) {
    warning = `Vault storage is ${(usageRatio * 100).toFixed(0)}% full (${formatVaultBytes(usageBytes ?? 0)} of ${formatVaultBytes(quotaBytes ?? 0)}).`;
  }
  return {
    modelCount: models.length,
    mappingCount: snapshot.mappings.length,
    totalModelBytes,
    metadataBytes,
    estimatedBytes,
    quotaBytes,
    usageBytes,
    availableBytes: quotaBytes && usageBytes !== null ? Math.max(0, quotaBytes - usageBytes) : null,
    usageRatio,
    overQuota: usageRatio !== null && usageRatio >= 1,
    warning,
    source: quotaBytes ? 'navigator-storage' : 'snapshot-only',
  };
}

/** Async estimate using navigator.storage.estimate() when the browser exposes it. */
export async function getVaultStorageEstimate(
  snapshot?: Pick<VaultSnapshot, 'models' | 'mappings'>,
): Promise<VaultStorageEstimate> {
  const snap = snapshot ?? await loadVaultSnapshot();
  try {
    const storage = (globalThis.navigator as Navigator | undefined)?.storage;
    if (storage?.estimate) {
      const estimate = await storage.estimate();
      return estimateVaultStorage(snap, { quotaBytes: estimate.quota ?? null, usageBytes: estimate.usage ?? null });
    }
  } catch { /* fall through to snapshot-only */ }
  return estimateVaultStorage(snap);
}

/* ------------------------------------------------------------------ */
/* Bundle: schema validation, size estimate, embedded binaries         */
/* ------------------------------------------------------------------ */

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LUT = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i++) BASE64_LUT[BASE64_ALPHABET.charCodeAt(i)] = i;
BASE64_LUT[61] = 0; // '='
export function bytesToBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytesView(bytes);
  if (typeof btoa === 'function') {
    let bin = '';
    const CHUNK = 32768;
    for (let i = 0; i < view.length; i += CHUNK) {
      bin += String.fromCharCode(...view.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }
  const chunks: string[] = [];
  let out = '';
  for (let i = 0; i < view.length; i += 3) {
    const a = view[i];
    const b = i + 1 < view.length ? view[i + 1] : 0;
    const c = i + 2 < view.length ? view[i + 2] : 0;
    out += BASE64_ALPHABET[a >> 2]
      + BASE64_ALPHABET[((a & 3) << 4) | (b >> 4)]
      + (i + 1 < view.length ? BASE64_ALPHABET[((b & 15) << 2) | (c >> 6)] : '=')
      + (i + 2 < view.length ? BASE64_ALPHABET[c & 63] : '=');
    if (out.length >= 16384) { chunks.push(out); out = ''; }
  }
  if (out) chunks.push(out);
  return chunks.join('');
}
export function isValidBase64(text: string): boolean {
  return typeof text === 'string' && text.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(text);
}
export function base64ToBytes(text: string): Uint8Array {
  if (!isValidBase64(text)) throw new Error('Invalid base64 data in vault bundle.');
  if (typeof atob === 'function') {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let offset = 0;
  for (let i = 0; i < text.length; i += 4) {
    const v0 = BASE64_LUT[text.charCodeAt(i)];
    const v1 = BASE64_LUT[text.charCodeAt(i + 1)];
    const v2 = BASE64_LUT[text.charCodeAt(i + 2)];
    const v3 = BASE64_LUT[text.charCodeAt(i + 3)];
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (offset < out.length) out[offset++] = (triple >> 16) & 255;
    if (offset < out.length) out[offset++] = (triple >> 8) & 255;
    if (offset < out.length) out[offset++] = triple & 255;
  }
  return out;
}
export function base64EncodedSize(byteLength: number): number {
  return byteLength <= 0 ? 0 : 4 * Math.ceil(byteLength / 3);
}

export interface VaultBundleSizeEstimate {
  modelCount: number;
  mappingCount: number;
  metadataBytes: number;
  binaryBytes: number;
  base64Bytes: number;
  estimatedTotalBytes: number;
  includesBinaries: boolean;
  /** True when the embedded bundle is large enough to confirm with the user first. */
  requiresConfirmation: boolean;
  warning: string | null;
}

/** Estimate export size before building it; binaries inflate ~33% as base64. */
export function estimateVaultBundleSize(
  snapshot: VaultSnapshot,
  options: { includeBinaries?: boolean; selection?: VaultSelection } = {},
): VaultBundleSizeEstimate {
  const selected = options.selection ? selectVaultSnapshot(snapshot, options.selection) : snapshot;
  const models = dedupeVaultModels(selected.models);
  const metadataBytes = new TextEncoder().encode(JSON.stringify({
    kind: 'pcb3d-model-vault', version: options.includeBinaries ? 2 : 1,
    models, mappings: selected.mappings,
  })).byteLength;
  const binaryBytes = options.includeBinaries ? models.reduce((sum, m) => sum + m.sizeBytes, 0) : 0;
  const base64Bytes = models.reduce((sum, m) => sum + base64EncodedSize(options.includeBinaries ? m.sizeBytes : 0), 0);
  const estimatedTotalBytes = metadataBytes + base64Bytes;
  const requiresConfirmation = Boolean(options.includeBinaries) && estimatedTotalBytes > VAULT_BUNDLE_WARN_BYTES;
  return {
    modelCount: models.length,
    mappingCount: selected.mappings.length,
    metadataBytes,
    binaryBytes,
    base64Bytes,
    estimatedTotalBytes,
    includesBinaries: Boolean(options.includeBinaries),
    requiresConfirmation,
    warning: requiresConfirmation
      ? `Embedded bundle will be about ${formatVaultBytes(estimatedTotalBytes)} (base64 inflates binaries by ~33%). ` +
        'Metadata-only export is far smaller but requires re-importing model files on the other machine.'
      : null,
  };
}

export interface VaultBundleValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Normalized bundle when ok; null when structural errors make it unusable. */
  bundle: VaultBundle | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Structural schema/version validation with normalization. Core fields are
 * strict (kind, version 1|2, model id/name/format, mapping id/modelId/match/
 * scope, binary base64/size/ownership); optional fields are coerced with
 * warnings so iteration-1 bundles keep importing.
 */
export function validateVaultBundle(
  value: unknown, options: { maxEmbeddedBytes?: number } = {},
): VaultBundleValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['Vault bundle is not a JSON object.'], warnings, bundle: null };
  if (value.kind !== 'pcb3d-model-vault') errors.push(`Vault bundle kind must be "pcb3d-model-vault" (got ${JSON.stringify(value.kind)}).`);
  if (value.version !== 1 && value.version !== 2) errors.push(`Unsupported vault bundle version ${JSON.stringify(value.version)}; this build reads versions 1 and 2.`);
  if (!Array.isArray(value.models)) errors.push('Vault bundle "models" must be an array.');
  if (!Array.isArray(value.mappings)) errors.push('Vault bundle "mappings" must be an array.');
  if (value.binaries !== undefined && !Array.isArray(value.binaries)) errors.push('Vault bundle "binaries" must be an array when present.');
  if (errors.length) return { ok: false, errors, warnings, bundle: null };

  const rawModels = value.models as unknown[];
  const rawMappings = value.mappings as unknown[];
  const rawBinaries = (value.binaries as unknown[] | undefined) ?? [];
  if (rawModels.length > 10000 || rawMappings.length > 50000) {
    errors.push('Vault bundle is implausibly large (model/mapping count cap exceeded).');
  }

  const models: VaultModelMeta[] = [];
  const seenModelIds = new Set<string>();
  rawModels.forEach((raw, index) => {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !raw.name) {
      errors.push(`Bundle model #${index} is missing a string id/name.`);
      return;
    }
    const derived = vaultFormatFromName(raw.name);
    if (!derived) { errors.push(`Bundle model "${raw.name}" has an unsupported extension.`); return; }
    if (raw.format !== undefined && raw.format !== derived) {
      errors.push(`Bundle model "${raw.name}" declares format ${JSON.stringify(raw.format)} but its extension means ${derived}.`);
      return;
    }
    if (seenModelIds.has(raw.id)) warnings.push(`Bundle contains duplicate model id ${raw.id.slice(0, 12)}…; records were merged.`);
    seenModelIds.add(raw.id);
    if (raw.sizeBytes !== undefined && (typeof raw.sizeBytes !== 'number' || !Number.isFinite(raw.sizeBytes) || raw.sizeBytes < 0)) {
      warnings.push(`Bundle model "${raw.name}" has an invalid sizeBytes; treated as 0.`);
    }
    models.push(normalizeVaultModelMeta({
      id: raw.id,
      name: raw.name,
      displayName: typeof raw.displayName === 'string' ? raw.displayName : undefined,
      aliases: Array.isArray(raw.aliases) ? raw.aliases.filter((a): a is string => typeof a === 'string') : [],
      format: derived,
      sizeBytes: typeof raw.sizeBytes === 'number' && raw.sizeBytes > 0 ? raw.sizeBytes : 0,
      stem: typeof raw.stem === 'string' && raw.stem ? raw.stem : raw.name.replace(/\.[^.]+$/, ''),
      tags: Array.isArray(raw.tags) ? raw.tags.filter((t): t is string => typeof t === 'string') : undefined,
      notes: typeof raw.notes === 'string' ? raw.notes : undefined,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
    }));
  });
  const dedupedModels = dedupeVaultModels(models);
  const modelById = new Map(dedupedModels.map((m) => [m.id, m]));

  const mappingsById = new Map<string, VaultMapping>();
  rawMappings.forEach((raw, index) => {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id ||
        typeof raw.modelId !== 'string' || typeof raw.match !== 'string' || !raw.match.trim()) {
      errors.push(`Bundle mapping #${index} is missing a string id/modelId/match.`);
      return;
    }
    if (!modelById.has(raw.modelId)) {
      errors.push(`Bundle mapping "${raw.id}" points at model ${raw.modelId.slice(0, 12)}… which is not in the bundle.`);
      return;
    }
    if (raw.scope !== undefined && !VAULT_SCOPES.includes(raw.scope as VaultMappingScope)) {
      errors.push(`Bundle mapping "${raw.id}" has unknown scope ${JSON.stringify(raw.scope)}.`);
      return;
    }
    if (mappingsById.has(raw.id)) warnings.push(`Bundle contains duplicate mapping id "${raw.id}"; the last record wins.`);
    mappingsById.set(raw.id, normalizeVaultMapping({
      id: raw.id,
      modelId: raw.modelId,
      scope: (raw.scope as VaultMappingScope | undefined) ?? 'package',
      match: raw.match,
      boardSha256: typeof raw.boardSha256 === 'string' ? raw.boardSha256 : undefined,
      transform: isRecord(raw.transform) ? (raw.transform as unknown as VaultTransform) : DEFAULT_VAULT_TRANSFORM,
      enabled: raw.enabled !== false,
      priority: typeof raw.priority === 'number' ? raw.priority : 0,
      origin: (typeof raw.origin === 'string' ? raw.origin : 'bundle') as VaultMapping['origin'],
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
    }));
  });

  const binaries: VaultBundleBinary[] = [];
  const binaryModelIds = new Set<string>();
  let embeddedBytes = 0;
  rawBinaries.forEach((raw, index) => {
    if (!isRecord(raw) || typeof raw.modelId !== 'string' || typeof raw.dataBase64 !== 'string') {
      errors.push(`Bundle binary #${index} is missing modelId/dataBase64.`);
      return;
    }
    const model = modelById.get(raw.modelId);
    if (!model) { errors.push(`Bundle binary #${index} belongs to unknown model ${raw.modelId.slice(0, 12)}…`); return; }
    if (binaryModelIds.has(raw.modelId)) { errors.push(`Bundle contains two binaries for model "${model.name}".`); return; }
    if (raw.encoding !== undefined && raw.encoding !== 'base64') {
      errors.push(`Bundle binary for "${model.name}" uses unsupported encoding ${JSON.stringify(raw.encoding)}.`);
      return;
    }
    if (!isValidBase64(raw.dataBase64)) { errors.push(`Bundle binary for "${model.name}" is not valid base64.`); return; }
    const decodedSize = (raw.dataBase64.length / 4) * 3 - (raw.dataBase64.endsWith('==') ? 2 : raw.dataBase64.endsWith('=') ? 1 : 0);
    if (typeof raw.sizeBytes === 'number' && raw.sizeBytes !== decodedSize) {
      errors.push(`Bundle binary for "${model.name}" declares ${raw.sizeBytes} bytes but decodes to ${decodedSize}.`);
      return;
    }
    if (model.sizeBytes > 0 && model.sizeBytes !== decodedSize) {
      errors.push(`Bundle binary for "${model.name}" decodes to ${decodedSize} bytes but the model record says ${model.sizeBytes}.`);
      return;
    }
    binaryModelIds.add(raw.modelId);
    embeddedBytes += decodedSize;
    binaries.push({ modelId: raw.modelId, format: model.format, sizeBytes: decodedSize, encoding: 'base64', dataBase64: raw.dataBase64 });
  });
  const maxEmbedded = options.maxEmbeddedBytes ?? MAX_VAULT_BUNDLE_BINARY_BYTES;
  if (embeddedBytes > maxEmbedded) {
    errors.push(`Embedded binaries total ${formatVaultBytes(embeddedBytes)}, over the ${formatVaultBytes(maxEmbedded)} import cap.`);
  } else if (embeddedBytes > VAULT_BUNDLE_WARN_BYTES) {
    warnings.push(`Embedded binaries total ${formatVaultBytes(embeddedBytes)}; importing will consume that much IndexedDB quota.`);
  }
  if (binaries.length && value.version === 1) {
    warnings.push('Version-1 bundle carries embedded binaries; accepted, but re-export will write version 2.');
  }
  if (value.includesBinaries === false && binaries.length) {
    errors.push('Bundle declares includesBinaries=false but contains binaries; refusing inconsistent bundle.');
  }
  if (value.includesBinaries === true && !binaries.length) {
    warnings.push('Bundle declares includesBinaries=true but contains no binaries; model files must be re-imported.');
  }
  if (errors.length) return { ok: false, errors, warnings, bundle: null };
  return {
    ok: true,
    errors,
    warnings,
    bundle: {
      kind: 'pcb3d-model-vault',
      version: binaries.length ? 2 : ((value.version as 1 | 2) ?? 1),
      exportedAt: typeof value.exportedAt === 'string' ? value.exportedAt : '',
      includesBinaries: binaries.length > 0,
      models: dedupedModels,
      mappings: [...mappingsById.values()],
      binaries: binaries.length ? binaries : undefined,
    },
  };
}

/** Metadata-only by default (iteration-1 behavior). Embedded export is async: exportVaultBundle. */
export function serializeVaultBundle(
  snapshot: VaultSnapshot, options: { selection?: VaultSelection; exportedAt?: string } = {},
): string {
  const selected = options.selection ? selectVaultSnapshot(snapshot, options.selection) : snapshot;
  const bundle: VaultBundle = {
    kind: 'pcb3d-model-vault', version: 1, exportedAt: options.exportedAt ?? new Date().toISOString(),
    includesBinaries: false,
    models: dedupeVaultModels(selected.models),
    mappings: selected.mappings.map(normalizeVaultMapping),
  };
  return JSON.stringify(bundle, null, 2);
}
/** Metadata-only export of a selection (bulk export selected models/mappings). */
export function serializeSelectedVaultBundle(snapshot: VaultSnapshot, selection: VaultSelection): string {
  return serializeVaultBundle(snapshot, { selection });
}

export function parseVaultBundle(text: string, options: { maxEmbeddedBytes?: number } = {}): VaultBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Vault bundle is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  const validation = validateVaultBundle(parsed, options);
  if (!validation.ok || !validation.bundle) {
    throw new Error(`Invalid vault bundle: ${validation.errors.join(' ')}`);
  }
  return validation.bundle;
}

/** Decode embedded binaries from an already-validated bundle. */
export function extractVaultBundleBinaries(bundle: VaultBundle): { modelId: string; bytes: ArrayBuffer }[] {
  return (bundle.binaries ?? []).map((binary) => {
    const decoded = base64ToBytes(binary.dataBase64);
    return { modelId: binary.modelId, bytes: decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength) as ArrayBuffer };
  });
}

/* ------------------------------------------------------------------ */
/* Unresolved queue: grouping, search, decisions, suggested transform  */
/* ------------------------------------------------------------------ */

/** Structural subset of PackageSpec so diagnostics groups can be passed directly. */
export interface VaultSpecLike {
  family?: string;
  code?: string;
  subtype?: string;
  canonicalDesignation?: string;
  passiveKind?: string;
  material?: string;
  leadForm?: string;
  bodyXmm?: number;
  bodyYmm?: number;
  bodyZmm?: number;
  pinCount?: number;
  pitchMm?: number;
  columnHeightMm?: number;
  polarized?: boolean;
  pinOne?: { x: number; y: number };
}
/** Accepts PackageDiagnosticGroup-shaped objects as well as loose rows. */
export interface VaultUnresolvedInput {
  key?: string;
  packageName?: string;
  package?: string;
  partName?: string;
  part?: string;
  partNumbers?: readonly string[];
  refDes?: string | readonly string[];
  componentCount?: number;
  count?: number;
  outcomes?: Readonly<Record<string, number | undefined>>;
  details?: readonly string[];
  spec?: VaultSpecLike | PackageSpec;
  family?: string;
}
export type VaultQueueDecisionStatus = 'accepted' | 'rejected';
export interface VaultQueueDecision {
  key: string;
  packageName: string;
  status: VaultQueueDecisionStatus;
  modelId?: string;
  mappingId?: string;
  note?: string;
  decidedAt: number;
}
export type VaultQueueDecisionMap = Record<string, VaultQueueDecision>;
export interface VaultUnresolvedGroup {
  key: string;
  packageName: string;
  normalizedPackage: string;
  family: string;
  partNumbers: string[];
  refDes: string[];
  componentCount: number;
  unresolvedCount: number;
  outcomes: Record<string, number>;
  details: string[];
  sourceKeys: string[];
  status: 'pending' | VaultQueueDecisionStatus;
  decision?: VaultQueueDecision;
  suggestedScope: 'package';
  suggestedMatch: string;
  suggestedTransform: VaultTransform;
  suggestionRationale: string[];
}

export interface VaultTransformSuggestion {
  transform: VaultTransform;
  rationale: string[];
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Suggested transform defaults from a spec-like input. Identity offset/rotation
 * (vendor models are assumed board-seated, pin-1 at NW) unless the spec says
 * otherwise: pin-1 quadrant from spec.pinOne, scale from model-vs-spec body
 * size when the candidate model's body dimensions are known (catches inch/mm
 * vendor files). Always a suggestion — rationale explains each non-default.
 */
export function suggestVaultTransform(
  input: VaultSpecLike | VaultUnresolvedInput | PackageSpec | null | undefined,
  options: { modelBodyMm?: { x: number; y: number; z?: number } } = {},
): VaultTransformSuggestion {
  const spec: VaultSpecLike = (input && typeof input === 'object' && 'spec' in input && input.spec)
    ? input.spec as VaultSpecLike
    : ((input ?? {}) as VaultSpecLike);
  const rationale: string[] = [];
  const transform: VaultTransform = {
    offsetMm: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1, pinOneCorner: 'nw',
  };
  if (spec.pinOne && Number.isFinite(spec.pinOne.x) && Number.isFinite(spec.pinOne.y)) {
    const { x, y } = spec.pinOne;
    if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) transform.pinOneCorner = 'center';
    else transform.pinOneCorner = `${y >= 0 ? 'n' : 's'}${x >= 0 ? 'e' : 'w'}` as VaultTransform['pinOneCorner'];
    if (transform.pinOneCorner !== 'nw') {
      rationale.push(`Pin 1 sits in the ${transform.pinOneCorner.toUpperCase()} quadrant per the package spec; verify the vendor model's pin-1 marker matches.`);
    }
  }
  const model = options.modelBodyMm;
  if (model && spec.bodyXmm && spec.bodyYmm && model.x > 0 && model.y > 0) {
    const ratios = [spec.bodyXmm / model.x, spec.bodyYmm / model.y].filter((r) => Number.isFinite(r) && r > 0);
    if (ratios.length) {
      const scale = Math.exp(ratios.reduce((sum, r) => sum + Math.log(r), 0) / ratios.length);
      if (Math.abs(scale - 1) > 0.02) {
        transform.scale = Math.round(Math.min(Math.max(scale, 0.001), 1000) * 10000) / 10000;
        const inchLike = Math.abs(scale - 25.4) / 25.4 < 0.05 || Math.abs(scale - 1 / 25.4) * 25.4 < 0.05;
        rationale.push(
          `Model body ${model.x}×${model.y} mm vs spec body ${spec.bodyXmm}×${spec.bodyYmm} mm suggests scale ${transform.scale}` +
          (inchLike ? ' (inch/mm unit mismatch).' : '.'));
      }
    }
  }
  if (spec.family === 'cga' || spec.leadForm === 'column') {
    rationale.push('Column-attach package: confirm the model includes columns; if it is land-only, add a Z offset for column height.');
  }
  if (spec.polarized) {
    rationale.push('Polarized part: check the model polarity marker against pin 1 before accepting.');
  }
  if (!rationale.length) rationale.push('Identity transform: model assumed board-seated with pin 1 at NW; verify orientation in the preview.');
  const confidence: VaultTransformSuggestion['confidence'] =
    spec.bodyXmm && spec.pinOne ? 'high' : spec.family && spec.family !== 'generic' ? 'medium' : 'low';
  return { transform: validateVaultTransform(transform), rationale, confidence };
}

const UNRESOLVED_OUTCOMES = ['procedural', 'generic', 'placeholder', 'failed'] as const;

/**
 * Group unresolved/generated packages by normalized package + spec identity.
 * Inputs with outcome counts contribute only their unresolved outcomes
 * (procedural/generic/placeholder/failed, matching the panel queue); inputs
 * without outcomes count in full. Decisions mark groups accepted/rejected.
 */
export function groupUnresolvedQueue(
  items: readonly VaultUnresolvedInput[],
  options: { decisions?: VaultQueueDecisionMap; includeResolved?: boolean } = {},
): VaultUnresolvedGroup[] {
  const groups = new Map<string, VaultUnresolvedGroup & { spec?: VaultSpecLike }>();
  for (const item of items) {
    const packageName = (item.packageName ?? item.package ?? '').trim() || '(unnamed package)';
    const spec = item.spec as VaultSpecLike | undefined;
    const family = spec?.family ?? item.family ?? 'generic';
    const specKey = [family, spec?.code ?? '', spec?.subtype ?? '', spec?.canonicalDesignation ?? '']
      .map((part) => normalizeVaultKey(part)).join('|');
    const key = `${normalizeVaultKey(packageName)}|${specKey}`;
    const componentCount = item.componentCount ?? item.count ?? 1;
    let unresolvedCount = componentCount;
    const outcomes: Record<string, number> = {};
    if (item.outcomes) {
      for (const [kind, count] of Object.entries(item.outcomes)) {
        if (count) outcomes[kind] = (outcomes[kind] ?? 0) + count;
      }
      unresolvedCount = UNRESOLVED_OUTCOMES.reduce((sum, kind) => sum + (item.outcomes?.[kind] ?? 0), 0);
      if (unresolvedCount === 0 && !options.includeResolved) continue;
    }
    let group = groups.get(key);
    if (!group) {
      const suggestion = suggestVaultTransform(spec ?? { family });
      group = {
        key,
        packageName,
        normalizedPackage: normalizeVaultKey(packageName),
        family,
        partNumbers: [],
        refDes: [],
        componentCount: 0,
        unresolvedCount: 0,
        outcomes: {},
        details: [],
        sourceKeys: [],
        status: 'pending',
        suggestedScope: 'package',
        suggestedMatch: packageName,
        suggestedTransform: suggestion.transform,
        suggestionRationale: suggestion.rationale,
        spec,
      };
      groups.set(key, group);
    }
    group.componentCount += componentCount;
    group.unresolvedCount += unresolvedCount;
    for (const [kind, count] of Object.entries(outcomes)) group.outcomes[kind] = (group.outcomes[kind] ?? 0) + count;
    const partNumbers = [...(item.partNumbers ?? []), item.partName ?? item.part ?? ''].filter(Boolean);
    for (const part of partNumbers) if (!group.partNumbers.includes(part) && group.partNumbers.length < 8) group.partNumbers.push(part);
    const refDes = typeof item.refDes === 'string' ? [item.refDes] : [...(item.refDes ?? [])];
    for (const ref of refDes) if (ref && !group.refDes.includes(ref) && group.refDes.length < 12) group.refDes.push(ref);
    for (const detail of item.details ?? []) {
      if (detail && !group.details.includes(detail) && group.details.length < 6) group.details.push(detail);
    }
    if (item.key && !group.sourceKeys.includes(item.key)) group.sourceKeys.push(item.key);
  }
  const result = [...groups.values()].map(({ spec: _spec, ...group }) => group);
  const withDecisions = options.decisions ? applyQueueDecisionsToGroups(result, options.decisions) : result;
  return withDecisions.sort((a, b) =>
    b.unresolvedCount - a.unresolvedCount || b.componentCount - a.componentCount ||
    a.packageName.localeCompare(b.packageName));
}

export interface VaultUnresolvedFilter {
  query?: string;
  status?: VaultUnresolvedGroup['status'] | readonly VaultUnresolvedGroup['status'][];
  family?: string;
  minUnresolvedCount?: number;
}
export function filterUnresolvedQueue(
  groups: readonly VaultUnresolvedGroup[], filter: VaultUnresolvedFilter = {},
): VaultUnresolvedGroup[] {
  const tokens = queryTokens(filter.query);
  const statuses = filter.status ? (Array.isArray(filter.status) ? filter.status : [filter.status]) : null;
  return groups.filter((group) => {
    if (statuses && !statuses.includes(group.status)) return false;
    if (filter.family && group.family !== filter.family) return false;
    if (filter.minUnresolvedCount !== undefined && group.unresolvedCount < filter.minUnresolvedCount) return false;
    if (tokens.length && !matchesTokens(
      [group.packageName, group.family, ...group.partNumbers, ...group.refDes, ...group.details].join(' '), tokens)) return false;
    return true;
  });
}
export function searchUnresolvedQueue(groups: readonly VaultUnresolvedGroup[], query: string): VaultUnresolvedGroup[] {
  return filterUnresolvedQueue(groups, { query });
}

/** Pure decision-map update; returns a new map. */
export function applyQueueDecision(
  decisions: VaultQueueDecisionMap, decision: VaultQueueDecision,
): VaultQueueDecisionMap {
  return { ...decisions, [decision.key]: { ...decision } };
}
export function clearQueueDecision(decisions: VaultQueueDecisionMap, key: string): VaultQueueDecisionMap {
  const next = { ...decisions };
  delete next[key];
  return next;
}
export function applyQueueDecisionsToGroups(
  groups: readonly VaultUnresolvedGroup[], decisions: VaultQueueDecisionMap,
): VaultUnresolvedGroup[] {
  return groups.map((group) => {
    const decision = decisions[group.key];
    return decision
      ? { ...group, status: decision.status, decision }
      : { ...group, status: 'pending' as const, decision: undefined };
  });
}
export function serializeVaultQueueDecisions(decisions: VaultQueueDecisionMap): string {
  return JSON.stringify({ kind: 'pcb3d-vault-queue-decisions', version: 1, decisions }, null, 2);
}
/** Throws on malformed input; loadVaultQueueDecisions is the forgiving variant. */
export function parseVaultQueueDecisions(text: string): VaultQueueDecisionMap {
  const parsed = JSON.parse(text) as unknown;
  if (!isRecord(parsed) || parsed.kind !== 'pcb3d-vault-queue-decisions' || parsed.version !== 1 || !isRecord(parsed.decisions)) {
    throw new Error('Not a vault queue-decisions record (kind/version/decisions).');
  }
  const out: VaultQueueDecisionMap = {};
  for (const [key, raw] of Object.entries(parsed.decisions)) {
    if (!isRecord(raw) || (raw.status !== 'accepted' && raw.status !== 'rejected')) continue;
    out[key] = {
      key,
      packageName: typeof raw.packageName === 'string' ? raw.packageName : '',
      status: raw.status,
      modelId: typeof raw.modelId === 'string' ? raw.modelId : undefined,
      mappingId: typeof raw.mappingId === 'string' ? raw.mappingId : undefined,
      note: typeof raw.note === 'string' ? raw.note : undefined,
      decidedAt: typeof raw.decidedAt === 'number' ? raw.decidedAt : 0,
    };
  }
  return out;
}

export interface VaultKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
function defaultQueueStorage(): VaultKeyValueStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // some file:// contexts throw on access
  }
}
// Session fallback so accept/reject still works when localStorage is unavailable.
let sessionQueueDecisions: VaultQueueDecisionMap = {};
export function loadVaultQueueDecisions(storage: VaultKeyValueStorage | null = defaultQueueStorage()): VaultQueueDecisionMap {
  if (!storage) return { ...sessionQueueDecisions };
  try {
    const text = storage.getItem(VAULT_QUEUE_DECISIONS_STORAGE_KEY);
    return text ? parseVaultQueueDecisions(text) : {};
  } catch {
    return { ...sessionQueueDecisions };
  }
}
export function saveVaultQueueDecisions(
  decisions: VaultQueueDecisionMap, storage: VaultKeyValueStorage | null = defaultQueueStorage(),
): VaultQueueDecisionMap {
  sessionQueueDecisions = { ...decisions };
  try {
    storage?.setItem(VAULT_QUEUE_DECISIONS_STORAGE_KEY, serializeVaultQueueDecisions(decisions));
  } catch { /* session copy above still holds */ }
  return { ...decisions };
}
/** Record one accept/reject decision and persist it; returns the full map. */
export function recordVaultQueueDecision(
  decision: VaultQueueDecision, storage: VaultKeyValueStorage | null = defaultQueueStorage(),
): VaultQueueDecisionMap {
  return saveVaultQueueDecisions(applyQueueDecision(loadVaultQueueDecisions(storage), decision), storage);
}
export function forgetVaultQueueDecision(
  key: string, storage: VaultKeyValueStorage | null = defaultQueueStorage(),
): VaultQueueDecisionMap {
  return saveVaultQueueDecisions(clearQueueDecision(loadVaultQueueDecisions(storage), key), storage);
}

/** Build the package-scope mapping an accepted queue suggestion creates. */
export function createSuggestedVaultMapping(
  group: Pick<VaultUnresolvedGroup, 'packageName' | 'suggestedMatch' | 'suggestedTransform'>,
  modelId: string,
  options: { id?: string; transform?: VaultTransform; priority?: number; now?: number } = {},
): VaultMapping {
  const now = options.now ?? Date.now();
  return normalizeVaultMapping({
    id: options.id ?? createVaultMappingId(`package-${group.suggestedMatch}`),
    modelId,
    scope: 'package',
    match: group.suggestedMatch || group.packageName,
    transform: validateVaultTransform(options.transform ?? group.suggestedTransform),
    enabled: true,
    priority: options.priority ?? 0,
    origin: 'accepted-suggestion',
    createdAt: now,
    updatedAt: now,
  });
}
/** Pure accept: mapping + decision record (persist via acceptUnresolvedSuggestion). */
export function acceptUnresolvedGroup(
  group: VaultUnresolvedGroup, modelId: string,
  options: { id?: string; transform?: VaultTransform; priority?: number; note?: string; now?: number } = {},
): { mapping: VaultMapping; decision: VaultQueueDecision } {
  const now = options.now ?? Date.now();
  const mapping = createSuggestedVaultMapping(group, modelId, { ...options, now });
  return {
    mapping,
    decision: {
      key: group.key, packageName: group.packageName, status: 'accepted',
      modelId, mappingId: mapping.id, note: options.note, decidedAt: now,
    },
  };
}
export function rejectUnresolvedGroup(
  group: Pick<VaultUnresolvedGroup, 'key' | 'packageName'>,
  options: { note?: string; now?: number } = {},
): VaultQueueDecision {
  return {
    key: group.key, packageName: group.packageName, status: 'rejected',
    note: options.note, decidedAt: options.now ?? Date.now(),
  };
}

/** Clone any mapping into a package-scope mapping so every same-package part uses it. */
export function createPackageMappingFromMapping(
  mapping: VaultMapping, packageName: string, overrides: Partial<VaultMapping> = {}, now = Date.now(),
): VaultMapping {
  return cloneVaultMapping(mapping, {
    scope: 'package', match: packageName, boardSha256: undefined,
    origin: 'accepted-suggestion', enabled: true, ...overrides,
  }, now);
}
export interface VaultApplyToPackageResult {
  mappings: VaultMapping[];
  /** The package mapping now in effect (existing same-model one is reused, not duplicated). */
  mapping: VaultMapping;
  created: boolean;
  /** Enabled mappings for the same package pointing at other models. */
  conflictingMappingIds: string[];
  disabledMappingIds: string[];
}
/**
 * Apply a mapping to every part with the same package. Reuses an existing
 * same-package/same-model mapping; other-model mappings are reported as
 * conflicts and only disabled when replaceExisting is set.
 */
export function applyVaultMappingToSamePackage(
  mappings: readonly VaultMapping[],
  source: VaultMapping,
  packageName: string,
  options: { replaceExisting?: boolean; id?: string; now?: number } = {},
): VaultApplyToPackageResult {
  const now = options.now ?? Date.now();
  const normalized = mappings.map(normalizeVaultMapping);
  const samePackage = normalized.filter((m) =>
    m.scope === 'package' && normalizeVaultKey(m.match) === normalizeVaultKey(packageName));
  const existing = samePackage.find((m) => m.modelId === source.modelId);
  const conflicting = samePackage.filter((m) => m.modelId !== source.modelId && m.enabled);
  const mapping = existing
    ? withVaultMappingEnabled(existing, true, now)
    : createPackageMappingFromMapping(source, packageName, options.id ? { id: options.id } : {}, now);
  let next = existing
    ? normalized.map((m) => (m.id === mapping.id ? mapping : m))
    : [...normalized, mapping];
  const disabledMappingIds = options.replaceExisting ? conflicting.map((m) => m.id) : [];
  if (disabledMappingIds.length) next = setVaultMappingsEnabled(next, disabledMappingIds, false, now);
  return {
    mappings: next,
    mapping,
    created: !existing,
    conflictingMappingIds: conflicting.map((m) => m.id),
    disabledMappingIds,
  };
}

/* ------------------------------------------------------------------ */
/* IndexedDB adapter (graceful when unavailable, e.g. some file://)    */
/* ------------------------------------------------------------------ */

const DB_NAME = 'dla-pcb3d-model-vault-v1';
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('modelMeta')) db.createObjectStore('modelMeta', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('modelBlobs')) db.createObjectStore('modelBlobs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('mappings')) db.createObjectStore('mappings', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}
function idbAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve) => {
    try {
      const request = db.transaction(store, 'readonly').objectStore(store).getAll();
      request.onsuccess = () => resolve((request.result ?? []) as T[]);
      request.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
function idbAllKeys(db: IDBDatabase, store: string): Promise<string[]> {
  return new Promise((resolve) => {
    try {
      const request = db.transaction(store, 'readonly').objectStore(store).getAllKeys();
      request.onsuccess = () => resolve((request.result ?? []).map(String));
      request.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
function idbPut(db: IDBDatabase, store: string, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}
function idbDelete(db: IDBDatabase, store: string, key: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}
function idbPutModelAtomic(db: IDBDatabase, meta: VaultModelMeta, bytes: ArrayBuffer): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(['modelMeta', 'modelBlobs'], 'readwrite');
      tx.objectStore('modelMeta').put(meta);
      tx.objectStore('modelBlobs').put({ id: meta.id, bytes });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}
function idbGetBlob(db: IDBDatabase, id: string): Promise<ArrayBuffer | null> {
  return new Promise((resolve) => {
    try {
      const request = db.transaction('modelBlobs', 'readonly').objectStore('modelBlobs').get(id);
      request.onsuccess = () => resolve((request.result as { bytes?: ArrayBuffer } | undefined)?.bytes ?? null);
      request.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

// Session fallback keeps the vault usable when IndexedDB is unavailable.
const sessionBlobs = new Map<string, ArrayBuffer>();
let sessionSnapshot: VaultSnapshot = { models: [], mappings: [], storageAvailable: false, status: 'IndexedDB unavailable; session-only vault.' };
let vaultHydrated = false;

function commitSession(snapshot: VaultSnapshot): VaultSnapshot {
  sessionSnapshot = snapshot;
  return snapshot;
}

async function getAuthoritativeSnapshot(): Promise<VaultSnapshot> {
  if (vaultHydrated) return sessionSnapshot;
  return loadVaultSnapshot();
}

export async function loadVaultSnapshot(): Promise<VaultSnapshot> {
  const db = await openDb();
  if (!db) return { ...sessionSnapshot, models: [...sessionSnapshot.models], mappings: [...sessionSnapshot.mappings] };
  let models: VaultModelMeta[] = [];
  let mappings: VaultMapping[] = [];
  try {
    [models, mappings] = await Promise.all([
      idbAll<VaultModelMeta>(db, 'modelMeta'),
      idbAll<VaultMapping>(db, 'mappings'),
    ]);
  } finally {
    db.close();
  }
  const snapshot: VaultSnapshot = {
    models: dedupeVaultModels(models),
    mappings: mappings.map(normalizeVaultMapping),
    storageAvailable: true,
    status: `IndexedDB vault: ${models.length} model(s), ${mappings.length} mapping(s).`,
  };
  // Keep only session-only records imported while IDB was unavailable.
  if (!sessionSnapshot.storageAvailable) {
    const knownModels = new Set(snapshot.models.map((m) => m.id));
    const knownMappings = new Set(snapshot.mappings.map((m) => m.id));
    snapshot.models = dedupeVaultModels([
      ...snapshot.models,
      ...sessionSnapshot.models.filter((m) => !knownModels.has(m.id) && sessionBlobs.has(m.id)),
    ]);
    snapshot.mappings = [
      ...snapshot.mappings,
      ...sessionSnapshot.mappings.filter((m) => !knownMappings.has(m.id)),
    ];
  }
  // Dedupe strictly by mapping id so board-scoped, cloned, conflicting, and disabled records survive.
  const byId = new Map<string, VaultMapping>();
  for (const m of snapshot.mappings) {
    const prev = byId.get(m.id);
    if (!prev || m.updatedAt >= prev.updatedAt) byId.set(m.id, m);
  }
  snapshot.mappings = [...byId.values()];
  vaultHydrated = true;
  return commitSession(snapshot);
}

/** Stored model ids with bytes available (IndexedDB ∪ session). */
export async function listVaultBlobIds(): Promise<string[]> {
  const ids = new Set(sessionBlobs.keys());
  const db = await openDb();
  if (db) {
    try {
      for (const id of await idbAllKeys(db, 'modelBlobs')) ids.add(id);
    } finally {
      db.close();
    }
  }
  return [...ids];
}
export async function loadVaultModelBytes(modelId: string): Promise<ArrayBuffer | null> {
  const cached = sessionBlobs.get(modelId);
  if (cached && cached.byteLength > 0) return cached.slice(0);
  const db = await openDb();
  if (!db) return null;
  let bytes: ArrayBuffer | null = null;
  try {
    bytes = await idbGetBlob(db, modelId);
  } finally {
    db.close();
  }
  if (bytes) {
    sessionBlobs.set(modelId, bytes);
    return bytes.slice(0);
  }
  return null;
}
/** Health check including a real missing/orphan blob scan. */
export async function checkVaultHealthWithBlobs(snapshot?: VaultSnapshot): Promise<VaultHealthReport> {
  const snap = snapshot ?? await loadVaultSnapshot();
  return checkVaultHealth(snap, { blobIds: await listVaultBlobIds() });
}

/**
 * Import model files with per-file validation. One bad file never aborts the
 * batch: it lands in `skipped`/`results` with its error codes. Duplicates
 * (same content hash) merge as aliases, as in iteration 1.
 */
export async function importVaultFiles(
  files: readonly File[], options: { maxBytes?: number } = {},
): Promise<VaultImportFilesResult> {
  const current = await loadVaultSnapshot();
  const db = await openDb();
  let added = 0;
  let deduped = 0;
  const skipped: string[] = [];
  const results: VaultImportFileResult[] = [];
  const models = current.models.map((m) => ({ ...m, aliases: [...m.aliases] }));
  try {
    for (const file of files) {
      let bytes: ArrayBuffer;
      try {
        bytes = await file.arrayBuffer();
      } catch (err) {
        const issue: VaultImportIssue = {
          code: 'read-failed', severity: 'error',
          message: `Could not read "${file.name}": ${err instanceof Error ? err.message : String(err)}`,
        };
        skipped.push(file.name);
        results.push({ name: file.name, status: 'error', sizeBytes: file.size ?? 0, errors: [issue], warnings: [] });
        continue;
      }
      const validation = validateVaultImport(
        { name: file.name, type: file.type, size: file.size, bytes }, options);
      if (!validation.ok || !validation.format) {
        skipped.push(file.name);
        results.push({
          name: file.name, status: 'skipped', sizeBytes: validation.sizeBytes,
          errors: validation.errors, warnings: validation.warnings,
        });
        continue;
      }
      const id = await hashModelBytes(bytes);
      const existing = models.find((m) => m.id === id);
      const now = Date.now();
      if (existing) {
        const nextAliases = existing.name !== file.name && !existing.aliases.includes(file.name)
          ? [...existing.aliases, file.name]
          : existing.aliases;
        const updated = normalizeVaultModelMeta({ ...existing, aliases: nextAliases, updatedAt: now });
        if (db && !(await idbPut(db, 'modelMeta', updated))) {
          skipped.push(file.name);
          results.push({
            name: file.name, status: 'error', modelId: id, format: validation.format, sizeBytes: validation.sizeBytes,
            errors: [{ code: 'read-failed', severity: 'error', message: `IndexedDB failed to update metadata for "${file.name}" (storage quota may be full).` }],
            warnings: validation.warnings,
          });
          continue;
        }
        const idx = models.indexOf(existing);
        models[idx] = updated;
        deduped++;
        results.push({
          name: file.name, status: 'deduped', modelId: id, format: validation.format,
          sizeBytes: validation.sizeBytes, errors: [], warnings: validation.warnings,
        });
      } else {
        const meta: VaultModelMeta = normalizeVaultModelMeta({
          id, name: file.name, aliases: [], format: validation.format, sizeBytes: bytes.byteLength,
          stem: file.name.replace(/\.[^.]+$/, ''), tags: [], createdAt: now, updatedAt: now,
        });
        if (db && !(await idbPutModelAtomic(db, meta, bytes))) {
          skipped.push(file.name);
          results.push({
            name: file.name, status: 'error', modelId: id, format: validation.format, sizeBytes: validation.sizeBytes,
            errors: [{ code: 'read-failed', severity: 'error', message: `IndexedDB failed to store "${file.name}" (storage quota may be full).` }],
            warnings: validation.warnings,
          });
          continue;
        }
        models.push(meta);
        added++;
        results.push({
          name: file.name, status: 'added', modelId: id, format: validation.format,
          sizeBytes: validation.sizeBytes, errors: [], warnings: validation.warnings,
        });
      }
      if (!sessionBlobs.has(id)) sessionBlobs.set(id, bytes.slice(0));
    }
  } finally {
    db?.close();
  }
  const failed = results.filter((r) => r.status === 'skipped' || r.status === 'error').length;
  const snapshot: VaultSnapshot = {
    models: dedupeVaultModels(models), mappings: current.mappings,
    storageAvailable: Boolean(db),
    status: db
      ? `Imported ${added} model(s), ${deduped} duplicate(s) deduped${failed ? `, ${failed} file(s) rejected` : ''}.`
      : 'IndexedDB unavailable; imported models are session-only.',
  };
  commitSession(snapshot);
  return { snapshot, added, deduped, skipped, results };
}

/**
 * Atomically deletes `deleteIds` and upserts `upsert` mappings in a single
 * IndexedDB readwrite transaction, updating the in-memory authoritative cache.
 */
export async function replaceVaultMappings(
  upsert: readonly VaultMapping[],
  deleteIds: Iterable<string> = [],
): Promise<VaultSnapshot> {
  const current = await getAuthoritativeSnapshot();
  const deletedSet = new Set(deleteIds);
  const now = Date.now();
  const valid = upsert.map((m) => ({ ...normalizeVaultMapping(m), updatedAt: now }));
  const replacedSet = new Set(valid.map((m) => m.id));
  const next = [
    ...current.mappings.filter((m) => !deletedSet.has(m.id) && !replacedSet.has(m.id)),
    ...valid,
  ];
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('mappings', 'readwrite');
          const store = tx.objectStore('mappings');
          for (const id of deletedSet) store.delete(id);
          for (const mapping of valid) store.put(mapping);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    } finally {
      db.close();
    }
  }
  return commitSession({
    ...current,
    mappings: next,
    storageAvailable: Boolean(db),
    status: db ? 'Mapping saved to IndexedDB vault.' : 'Mapping saved for this session only.',
  });
}

export async function saveVaultMapping(mapping: VaultMapping): Promise<VaultSnapshot> {
  return replaceVaultMappings([mapping]);
}
/** Bulk upsert mappings (clone/accept/apply-to-package flows save through here). */
export async function saveVaultMappings(mappings: readonly VaultMapping[]): Promise<VaultSnapshot> {
  return replaceVaultMappings(mappings);
}

export async function deleteVaultMapping(mappingId: string): Promise<VaultSnapshot> {
  return bulkDeleteVaultMappings([mappingId]);
}
export async function bulkDeleteVaultMappings(mappingIds: Iterable<string>): Promise<VaultSnapshot> {
  const ids = new Set(mappingIds);
  const current = await getAuthoritativeSnapshot();
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('mappings', 'readwrite');
          const store = tx.objectStore('mappings');
          for (const id of ids) store.delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    } finally {
      db.close();
    }
  }
  return commitSession({
    ...current,
    mappings: current.mappings.filter((m) => !ids.has(m.id)),
    storageAvailable: Boolean(db),
    status: `Deleted ${ids.size} mapping(s) from vault.`,
  });
}

export async function deleteVaultModel(modelId: string): Promise<VaultSnapshot> {
  const snapshot = await bulkDeleteVaultModels([modelId]);
  return commitSession({ ...snapshot, status: 'Model and its mappings deleted from vault.' });
}
/** Bulk delete models, their blobs, and every mapping pointing at them. */
export async function bulkDeleteVaultModels(modelIds: Iterable<string>): Promise<VaultSnapshot> {
  const ids = new Set(modelIds);
  const current = await getAuthoritativeSnapshot();
  const db = await openDb();
  if (db) {
    for (const id of ids) {
      await idbDelete(db, 'modelMeta', id);
      await idbDelete(db, 'modelBlobs', id);
    }
    for (const mapping of current.mappings.filter((m) => ids.has(m.modelId))) {
      await idbDelete(db, 'mappings', mapping.id);
    }
    db.close();
  }
  for (const id of ids) sessionBlobs.delete(id);
  return commitSession({
    ...current,
    models: current.models.filter((m) => !ids.has(m.id)),
    mappings: current.mappings.filter((m) => !ids.has(m.modelId)),
    storageAvailable: Boolean(db),
    status: `Deleted ${ids.size} model(s) and their mappings from vault.`,
  });
}

/** Persisted rename/tags/notes update. Throws when the model is not in the vault. */
export async function updateVaultModel(modelId: string, patch: VaultModelPatch): Promise<VaultSnapshot> {
  const current = await getAuthoritativeSnapshot();
  const existing = current.models.find((m) => m.id === modelId);
  if (!existing) throw new Error(`Vault model ${modelId} not found.`);
  const updated = applyVaultModelPatch(existing, patch);
  const db = await openDb();
  if (db) { await idbPut(db, 'modelMeta', updated); db.close(); }
  return commitSession({
    ...current,
    models: current.models.map((m) => (m.id === modelId ? updated : m)),
    storageAvailable: Boolean(db),
    status: `Updated "${vaultModelDisplayName(updated)}".`,
  });
}
export function renameVaultModel(modelId: string, displayName: string): Promise<VaultSnapshot> {
  return updateVaultModel(modelId, { displayName });
}
export function setVaultModelTags(modelId: string, tags: readonly string[] | string): Promise<VaultSnapshot> {
  return updateVaultModel(modelId, { tags });
}
export function setVaultModelNotes(modelId: string, notes: string): Promise<VaultSnapshot> {
  return updateVaultModel(modelId, { notes });
}

/** Persisted enable/disable for one mapping. Throws when unknown. */
export async function updateVaultMappingEnabled(mappingId: string, enabled: boolean): Promise<VaultSnapshot> {
  const current = await getAuthoritativeSnapshot();
  const existing = current.mappings.find((m) => m.id === mappingId);
  if (!existing) throw new Error(`Vault mapping ${mappingId} not found.`);
  return replaceVaultMappings([withVaultMappingEnabled(existing, enabled)]);
}
export async function bulkSetVaultMappingsEnabled(
  mappingIds: Iterable<string>, enabled: boolean,
): Promise<VaultSnapshot> {
  const ids = new Set(mappingIds);
  const current = await getAuthoritativeSnapshot();
  return replaceVaultMappings(
    current.mappings.filter((m) => ids.has(m.id)).map((m) => withVaultMappingEnabled(m, enabled)));
}

/**
 * Apply repairVaultSnapshot to the stored vault: deletes orphan/duplicate
 * mappings (and missing-blob models / orphan blobs when opted in), persists
 * deduped metadata and disabled conflicts. Defaults are non-destructive to
 * model metadata.
 */
export async function cleanupVaultStorage(
  options: VaultRepairOptions & { deleteOrphanBlobs?: boolean } = {},
): Promise<VaultRepairResult> {
  const current = await loadVaultSnapshot();
  const blobIds = await listVaultBlobIds();
  const repair = repairVaultSnapshot(current, { ...options, blobIds });
  const db = await openDb();
  if (db) {
    for (const id of repair.removedMappingIds) await idbDelete(db, 'mappings', id);
    for (const id of repair.removedModelIds) {
      await idbDelete(db, 'modelMeta', id);
      await idbDelete(db, 'modelBlobs', id);
    }
    if (options.deleteOrphanBlobs !== false) {
      for (const id of repair.orphanBlobIds) await idbDelete(db, 'modelBlobs', id);
    }
    for (const model of repair.snapshot.models) await idbPut(db, 'modelMeta', model);
    for (const mapping of repair.snapshot.mappings.filter((m) => repair.disabledMappingIds.includes(m.id))) {
      await idbPut(db, 'mappings', mapping);
    }
    db.close();
  }
  for (const id of repair.removedModelIds) sessionBlobs.delete(id);
  if (options.deleteOrphanBlobs !== false) {
    for (const id of repair.orphanBlobIds) sessionBlobs.delete(id);
  }
  const snapshot = commitSession({ ...repair.snapshot, storageAvailable: Boolean(db) });
  return { ...repair, snapshot };
}

/* ------------------------------------------------------------------ */
/* Bundle export/import with optional embedded binaries                */
/* ------------------------------------------------------------------ */

export interface VaultBundleExportResult {
  text: string;
  bundle: VaultBundle;
  estimate: VaultBundleSizeEstimate;
  warning: string | null;
  embeddedModelIds: string[];
  /** Selected models whose bytes were unavailable and therefore not embedded. */
  missingModelIds: string[];
}

/**
 * Export a bundle. Metadata/mappings only unless includeBinaries is
 * explicitly true, in which case model bytes are embedded as base64
 * (version 2) and the size estimate/warning describe the inflation.
 */
export async function exportVaultBundle(
  snapshot: VaultSnapshot,
  options: {
    includeBinaries?: boolean;
    selection?: VaultSelection;
    loadBytes?: (modelId: string) => Promise<ArrayBuffer | null>;
    exportedAt?: string;
  } = {},
): Promise<VaultBundleExportResult> {
  const selected = options.selection ? selectVaultSnapshot(snapshot, options.selection) : snapshot;
  const models = dedupeVaultModels(selected.models);
  const estimate = estimateVaultBundleSize(selected, { includeBinaries: options.includeBinaries });
  const binaries: VaultBundleBinary[] = [];
  const missingModelIds: string[] = [];
  if (options.includeBinaries) {
    const loadBytes = options.loadBytes ?? loadVaultModelBytes;
    for (const model of models) {
      const bytes = await loadBytes(model.id);
      if (!bytes) { missingModelIds.push(model.id); continue; }
      binaries.push({
        modelId: model.id, format: model.format, sizeBytes: bytes.byteLength,
        encoding: 'base64', dataBase64: bytesToBase64(bytes),
      });
    }
  }
  const bundle: VaultBundle = {
    kind: 'pcb3d-model-vault',
    version: binaries.length ? 2 : 1,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    includesBinaries: binaries.length > 0,
    models,
    mappings: selected.mappings.map(normalizeVaultMapping),
    binaries: binaries.length ? binaries : undefined,
  };
  const warnings = [estimate.warning];
  if (missingModelIds.length) {
    warnings.push(`${missingModelIds.length} model(s) had no stored bytes and were exported as metadata only.`);
  }
  return {
    text: JSON.stringify(bundle, null, 2),
    bundle,
    estimate,
    warning: warnings.filter(Boolean).join(' ') || null,
    embeddedModelIds: binaries.map((b) => b.modelId),
    missingModelIds,
  };
}
/** Embedded export; refuses to run without the explicit opt-in flag. */
export async function serializeVaultBundleWithBinaries(
  snapshot: VaultSnapshot,
  options: { includeBinaries: true; selection?: VaultSelection; loadBytes?: (modelId: string) => Promise<ArrayBuffer | null> },
): Promise<VaultBundleExportResult> {
  if (options.includeBinaries !== true) {
    throw new Error('Embedded-binary export requires explicit includeBinaries: true; use serializeVaultBundle for metadata-only export.');
  }
  return exportVaultBundle(snapshot, options);
}

export interface VaultBundleImportResult {
  snapshot: VaultSnapshot;
  bundle: VaultBundle;
  restoredModelIds: string[];
  /** Bundle models still lacking bytes after import (metadata-only entries). */
  missingModelIds: string[];
  skippedBinaries: { modelId: string; reason: string }[];
  warnings: string[];
}

/**
 * Import a bundle, restoring embedded binaries when present. Restored bytes
 * are re-validated (format header + content hash must match the model id)
 * before storage; corrupt entries are skipped and reported, never stored.
 * Existing local metadata edits (rename/tags/notes) and mappings win over
 * bundle copies.
 */
export async function importVaultBundleDetailed(
  text: string, options: { maxEmbeddedBytes?: number } = {},
): Promise<VaultBundleImportResult> {
  const validation = (() => {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (err) {
      throw new Error(`Vault bundle is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
    return validateVaultBundle(parsed, options);
  })();
  if (!validation.ok || !validation.bundle) {
    throw new Error(`Invalid vault bundle: ${validation.errors.join(' ')}`);
  }
  const bundle = validation.bundle;
  const current = await loadVaultSnapshot();
  const db = await openDb();
  const warnings = [...validation.warnings];
  const restoredModelIds: string[] = [];
  const skippedBinaries: { modelId: string; reason: string }[] = [];

  const modelById = new Map(bundle.models.map((m) => [m.id, m]));
  const models = dedupeVaultModels([...bundle.models, ...current.models]);
  const mappings = [...current.mappings];
  try {
    for (const binary of bundle.binaries ?? []) {
      const model = modelById.get(binary.modelId);
      if (!model) continue;
      const bytes = base64ToBytes(binary.dataBase64);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const check = validateVaultModelBytes(model.name, buffer);
      if (!check.ok) {
        skippedBinaries.push({ modelId: model.id, reason: check.errors.map((e) => e.message).join(' ') });
        continue;
      }
      const hash = await hashModelBytes(buffer);
      if (hash !== model.id) {
        skippedBinaries.push({ modelId: model.id, reason: `Content hash ${hash.slice(0, 12)}… does not match model id ${model.id.slice(0, 12)}…; bytes not stored.` });
        continue;
      }
      if (db && !(await idbPut(db, 'modelBlobs', { id: model.id, bytes: buffer }))) {
        skippedBinaries.push({ modelId: model.id, reason: 'IndexedDB failed to store embedded binary (storage quota may be full).' });
        continue;
      }
      sessionBlobs.set(model.id, buffer.slice(0));
      restoredModelIds.push(model.id);
    }

    // Local records last so local rename/tags/notes win the dedupe merge.
    for (const mapping of bundle.mappings) {
      if (!mappings.some((m) => m.id === mapping.id)) {
        mappings.push(mapping);
        if (db) await idbPut(db, 'mappings', mapping);
      }
    }
    if (db) {
      const bundleIds = new Set(bundle.models.map((m) => m.id));
      for (const model of models.filter((m) => bundleIds.has(m.id))) await idbPut(db, 'modelMeta', model);
    }
  } finally {
    db?.close();
  }
  const blobIds = new Set(await listVaultBlobIds());
  const missingModelIds = bundle.models.filter((m) => !blobIds.has(m.id)).map((m) => m.id);
  const snapshot = commitSession({
    models, mappings, storageAvailable: Boolean(db),
    status: `Imported vault bundle: ${bundle.models.length} model record(s), ${bundle.mappings.length} mapping(s)` +
      (restoredModelIds.length ? `, restored ${restoredModelIds.length} embedded model file(s)` : '') +
      (missingModelIds.length ? `; ${missingModelIds.length} model(s) still need their files re-imported` : '') +
      (skippedBinaries.length ? `; ${skippedBinaries.length} embedded file(s) rejected as corrupt` : '') + '.',
  });
  return { snapshot, bundle, restoredModelIds, missingModelIds, skippedBinaries, warnings };
}

export async function importVaultBundle(text: string): Promise<VaultSnapshot> {
  return (await importVaultBundleDetailed(text)).snapshot;
}

/* ------------------------------------------------------------------ */
/* Queue accept/reject persistence                                     */
/* ------------------------------------------------------------------ */

/** Accept a queue suggestion: save its package mapping + persist the decision. */
export async function acceptUnresolvedSuggestion(
  group: VaultUnresolvedGroup, modelId: string,
  options: {
    id?: string; transform?: VaultTransform; priority?: number; note?: string;
    storage?: VaultKeyValueStorage | null;
  } = {},
): Promise<{ snapshot: VaultSnapshot; mapping: VaultMapping; decision: VaultQueueDecision; decisions: VaultQueueDecisionMap }> {
  const { mapping, decision } = acceptUnresolvedGroup(group, modelId, options);
  const snapshot = await saveVaultMappings([mapping]);
  const decisions = recordVaultQueueDecision(decision, options.storage ?? defaultQueueStorage());
  return { snapshot, mapping, decision, decisions };
}
/** Reject a queue suggestion: persist the decision only (no mapping created). */
export function rejectUnresolvedSuggestion(
  group: Pick<VaultUnresolvedGroup, 'key' | 'packageName'>,
  options: { note?: string; storage?: VaultKeyValueStorage | null } = {},
): { decision: VaultQueueDecision; decisions: VaultQueueDecisionMap } {
  const decision = rejectUnresolvedGroup(group, options);
  const decisions = recordVaultQueueDecision(decision, options.storage ?? defaultQueueStorage());
  return { decision, decisions };
}

export interface VaultComponentCandidate {
  id: string;
  refDes: string;
  partNumber: string;
  packageName: string;
}

function transformsEqual(a: VaultTransform | undefined, b: VaultTransform | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.scale === b.scale &&
    a.pinOneCorner === b.pinOneCorner &&
    a.offsetMm[0] === b.offsetMm[0] &&
    a.offsetMm[1] === b.offsetMm[1] &&
    a.offsetMm[2] === b.offsetMm[2] &&
    a.rotationDeg[0] === b.rotationDeg[0] &&
    a.rotationDeg[1] === b.rotationDeg[1] &&
    a.rotationDeg[2] === b.rotationDeg[2]
  );
}

/**
 * Pure helper: returns component IDs that match a given mapping's scope/match
 * rule (respecting boardSha256 when scoped to a board).
 */
export function findComponentsMatchingMapping(
  rows: readonly VaultComponentCandidate[],
  mapping: VaultMapping,
  specById?: ReadonlyMap<string, PackageSpec>,
  boardSha256?: string,
): string[] {
  const normalized = normalizeVaultMapping(mapping);
  const key = normalizeVaultKey(normalized.match);
  if (!key) return [];
  if (normalized.boardSha256 && boardSha256 && normalized.boardSha256 !== boardSha256) return [];
  const matched: string[] = [];
  for (const row of rows) {
    const spec = specById?.get(row.id);
    if (normalized.scope === 'component') {
      if (normalizeVaultKey(row.refDes) === key || normalizeVaultKey(row.id) === key) matched.push(row.id);
    } else if (normalized.scope === 'part') {
      if (row.partNumber && normalizeVaultKey(row.partNumber) === key) matched.push(row.id);
    } else if (normalized.scope === 'package') {
      if (row.packageName && normalizeVaultKey(row.packageName) === key) matched.push(row.id);
    } else if (normalized.scope === 'manual') {
      if (
        (row.packageName && normalizeVaultKey(row.packageName) === key) ||
        (row.partNumber && normalizeVaultKey(row.partNumber) === key)
      ) {
        matched.push(row.id);
      }
    } else if (normalized.scope === 'family' && spec) {
      if (
        normalizeVaultKey(packageSpecKey(spec)) === key ||
        normalizeVaultKey(spec.family) === key
      ) {
        matched.push(row.id);
      }
    }
  }
  return matched;
}

/**
 * Pure helper: returns every component ID whose winning mapping id, modelId,
 * or transform changed between `prevMappings` and `nextMappings`.
 */
export function findComponentsAffectedByMappingChange(
  rows: readonly VaultComponentCandidate[],
  prevMappings: readonly VaultMapping[],
  nextMappings: readonly VaultMapping[],
  specById: ReadonlyMap<string, PackageSpec>,
  boardSha256?: string,
): string[] {
  const affected: string[] = [];
  for (const row of rows) {
    const comp = { id: row.id, refDes: row.refDes, part: row.partNumber, package: row.packageName };
    const spec = specById.get(row.id);
    const prev = resolveVaultMapping(comp, spec, prevMappings, boardSha256);
    const next = resolveVaultMapping(comp, spec, nextMappings, boardSha256);
    if (prev?.id !== next?.id || prev?.modelId !== next?.modelId || !transformsEqual(prev?.transform, next?.transform)) {
      affected.push(row.id);
    }
  }
  return affected;
}

export function createVaultModelSource(options: {
  snapshot: VaultSnapshot;
  getSnapshot?: () => VaultSnapshot;
  specById: ReadonlyMap<string, PackageSpec>;
  boardSha256?: string;
  loadBytes?: (modelId: string) => Promise<ArrayBuffer | null>;
}): ModelSource {
  const modelMapCache = new WeakMap<VaultSnapshot, Map<string, VaultModelMeta>>();
  const getModelsById = (snap: VaultSnapshot) => {
    let map = modelMapCache.get(snap);
    if (!map) {
      map = new Map(snap.models.map((m) => [m.id, m]));
      modelMapCache.set(snap, map);
    }
    return map;
  };
  const loadCache = new Map<string, Promise<ArrayBuffer | null>>();
  const loadBytes = options.loadBytes ?? loadVaultModelBytes;
  return {
    name: 'Local Model Vault (IndexedDB)',
    async resolve(component) {
      const snap = options.getSnapshot ? options.getSnapshot() : options.snapshot;
      const mapping = resolveVaultMapping(component, options.specById.get(component.id), snap.mappings, options.boardSha256);
      if (!mapping) return null;
      const model = getModelsById(snap).get(mapping.modelId);
      if (!model) return null;
      return {
        key: `vault:${model.id}:${model.format}`,
        format: model.format,
        immutable: true,
        transform: vaultTransformToModelTransform(mapping.transform),
        load: async () => {
          let pending = loadCache.get(model.id);
          if (!pending) {
            pending = loadBytes(model.id).then((buf) => {
              if (!buf) loadCache.delete(model.id);
              return buf;
            }).catch((err) => {
              loadCache.delete(model.id);
              throw err;
            });
            loadCache.set(model.id, pending);
          }
          const bytes = await pending;
          return bytes && bytes.byteLength > 0 ? bytes.slice(0) : null;
        },
      };
    },
  };
}
