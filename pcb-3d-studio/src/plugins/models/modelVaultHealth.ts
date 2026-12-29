/**
 * Pure vault mapping conflict detection, health checks, and snapshot repair
 * (extracted from modelVault.ts). Zero IndexedDB/localStorage access.
 */
import type { VaultMapping, VaultMappingScope, VaultModelMeta, VaultSnapshot } from './modelVaultTypes';
import {
  dedupeVaultModels,
  normalizeVaultKey,
  normalizeVaultMapping,
  normalizeVaultModelMeta,
  SCOPE_RANK,
  setVaultMappingsEnabled,
  vaultModelDisplayName,
} from './modelVaultNormalize';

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
