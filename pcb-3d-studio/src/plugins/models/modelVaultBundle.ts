/**
 * Pure vault storage quota estimation and bundle validation/serialization
 * (extracted from modelVault.ts). Zero IndexedDB/localStorage access.
 */
import {
  DEFAULT_VAULT_TRANSFORM,
  MAX_VAULT_BUNDLE_BINARY_BYTES,
  VAULT_BUNDLE_WARN_BYTES,
  type VaultBundle,
  type VaultBundleBinary,
  type VaultMapping,
  type VaultMappingScope,
  type VaultModelMeta,
  type VaultSnapshot,
  type VaultTransform,
} from './modelVaultTypes';
import {
  dedupeVaultModels,
  formatVaultBytes,
  normalizeVaultMapping,
  normalizeVaultModelMeta,
  selectVaultSnapshot,
  VAULT_SCOPES,
  vaultFormatFromName,
  type VaultSelection,
} from './modelVaultNormalize';
import {
  base64EncodedSize,
  base64ToBytes,
  bytesToBase64,
  isValidBase64,
} from './vaultBase64';

export { base64EncodedSize, base64ToBytes, bytesToBase64, isValidBase64 };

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

export function isRecord(value: unknown): value is Record<string, unknown> {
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
