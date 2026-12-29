/**
 * Pure normalization, selection, and formatting helpers for the Local Model
 * Vault (extracted from modelVault.ts). Zero IndexedDB/localStorage access.
 */
import type { ModelFormat, ModelRef } from '@boardui/viewer';
import {
  DEFAULT_VAULT_TRANSFORM,
  type VaultMapping,
  type VaultMappingScope,
  type VaultModelMeta,
  type VaultSnapshot,
  type VaultTransform,
} from './modelVaultTypes';

export const VAULT_SCOPES: readonly VaultMappingScope[] = ['component', 'part', 'package', 'family', 'manual'];
export const SCOPE_RANK: Record<VaultMappingScope, number> = { component: 0, manual: 1, part: 2, package: 3, family: 4 };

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
