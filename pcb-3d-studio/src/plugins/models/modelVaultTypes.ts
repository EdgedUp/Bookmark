import type { ModelFormat } from '@boardui/viewer';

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

export interface VaultSnapshot {
  models: VaultModelMeta[];
  mappings: VaultMapping[];
  storageAvailable: boolean;
  status: string;
}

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
  offsetMm: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  scale: 1,
  pinOneCorner: 'nw',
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
