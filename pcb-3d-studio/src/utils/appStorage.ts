/**
 * Centralized, versioned, schema-validated `localStorage` gateway for the
 * 3D IPC-2581 PCB Viewer (`dla-pcb3d-*`).
 *
 * - Every value is wrapped in `{ v: number, data: T }`.
 * - Corrupt JSON, unknown schema versions (without a matching `migrate`), or
 *   failed `validate` checks safely return `defaultValue` instead of throwing.
 * - Writes delegate to `safeStorageSet` so quota and privacy-mode errors are
 *   returned structurally rather than silently dropped.
 * - Cross-app shared keys (`dla-milspec-theme-v1`, `dla-milspec-active-bom-v1`,
 *   `dla-milspec-cross-probe-v1`) keep their exact names and are never cleared
 *   unless the user explicitly opts in.
 */
import { safeStorageSet, type SafeStorageResult } from './safeStorage';

export const THEME_SHARED_KEY = 'dla-milspec-theme-v1';
export const ACTIVE_BOM_SHARED_KEY = 'dla-milspec-active-bom-v1';
export const CROSS_PROBE_SHARED_KEY = 'dla-milspec-cross-probe-v1';

export const APP_STORAGE_KEYS = Object.freeze({
  firstRunHint: 'dla-pcb3d-first-run-hint-v1',
  modelSourcePrefs: 'dla-pcb3d-model-source-prefs-v1',
  stepDetail: 'dla-pcb3d-step-detail-v1',
});

/** Exact shared keys coordinated with other apps in the suite (preserved on clear unless opted in). */
export const SHARED_CROSS_APP_STORAGE_KEYS: readonly string[] = Object.freeze([
  THEME_SHARED_KEY,
  ACTIVE_BOM_SHARED_KEY,
  CROSS_PROBE_SHARED_KEY,
]);

/** Key prefixes owned exclusively by this viewer. */
export const APP_STORAGE_PREFIXES: readonly string[] = Object.freeze([
  'dla-pcb3d-',
  'dla-pcb3d::',
  'pcb3d-model-source:',
]);

/** Legacy exact keys owned exclusively by this viewer (included in scoped clear). */
export const APP_STORAGE_LEGACY_KEYS: readonly string[] = Object.freeze([
  'pcb3d-package-verifier-waivers-v1',
  'pcb3d-model-quality-preset-v1',
  'pcb3d-benchmark-history-v1',
  'dla-milspec-pcb3d-polarity-v1',
  'dla-milspec-pcb3d-lighting-v1',
]);

/** IndexedDB databases owned exclusively by this viewer. */
export const APP_IDB_DATABASES: readonly string[] = Object.freeze([
  'pcb-3d-analysis-cache-v1',
  'pcb-3d-kicad-model-cache-v1',
  'dla-pcb3d-step-mesh-cache-v1',
  'dla-pcb3d-model-vault-v1',
]);

/** Cache Storage name prefixes owned exclusively by this viewer (never wipes suite-wide SW cache). */
export const APP_CACHE_STORAGE_PREFIXES: readonly string[] = Object.freeze([
  'pcb-3d-',
  'dla-pcb3d-',
]);

const SHARED_KEY_SET = new Set<string>(SHARED_CROSS_APP_STORAGE_KEYS);
const LEGACY_KEY_SET = new Set<string>(APP_STORAGE_LEGACY_KEYS);

export interface StorageEnvelope<T> {
  v: number;
  data: T;
}

export interface AppStorageSpec<T> {
  version: number;
  defaultValue: T;
  validate: (raw: unknown) => raw is T;
  /** Optional upgrade hook when an envelope has `parsed.v !== spec.version`. */
  migrate?: (oldVersion: number, raw: unknown) => T | null;
  /** Optional parser for pre-envelope legacy values (e.g. plain string flags). */
  parseLegacy?: (raw: string) => T | null;
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export function getDefaultLocalStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
    return null;
  } catch {
    return null;
  }
}

export function isSharedCrossAppKey(key: string): boolean {
  return SHARED_KEY_SET.has(key);
}

export function isAppOwnedStorageKey(key: string): boolean {
  if (!key || SHARED_KEY_SET.has(key)) return false;
  if (LEGACY_KEY_SET.has(key)) return true;
  return APP_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export function isAppOwnedCacheName(name: string): boolean {
  return APP_CACHE_STORAGE_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function isEnvelope(value: unknown): value is StorageEnvelope<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as { v?: unknown }).v === 'number' &&
    Number.isFinite((value as { v: number }).v) &&
    'data' in value
  );
}

/** Read a raw string value safely (used only for cross-app shared keys with their own format). */
export function readRawAppStorage(
  key: string,
  storage: Pick<Storage, 'getItem'> | null = getDefaultLocalStorage(),
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Read and validate a versioned `{ v, data }` entry, falling back to `defaultValue` on any error. */
export function readAppStorage<T>(
  key: string,
  spec: AppStorageSpec<T>,
  storage: Pick<Storage, 'getItem'> | null = getDefaultLocalStorage(),
): T {
  const raw = readRawAppStorage(key, storage);
  if (raw === null) return spec.defaultValue;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isEnvelope(parsed)) {
      if (parsed.v === spec.version) {
        return spec.validate(parsed.data) ? parsed.data : spec.defaultValue;
      }
      if (spec.migrate) {
        const migrated = spec.migrate(parsed.v, parsed.data);
        if (migrated !== null && spec.validate(migrated)) return migrated;
      }
      return spec.defaultValue;
    }
  } catch {
    // Non-JSON value: allow parseLegacy to upgrade pre-envelope strings.
  }
  if (spec.parseLegacy) {
    try {
      const legacy = spec.parseLegacy(raw);
      if (legacy !== null && spec.validate(legacy)) return legacy;
    } catch {
      // ignore legacy parse failures
    }
  }
  return spec.defaultValue;
}

/** Persist a value wrapped in `{ v, data }` using `safeStorageSet` (returns structured quota errors). */
export function writeAppStorage<T>(
  key: string,
  data: T,
  version: number,
  storage: Pick<Storage, 'setItem'> | null = getDefaultLocalStorage(),
): SafeStorageResult {
  let serialized: string;
  try {
    const envelope: StorageEnvelope<T> = { v: version, data };
    serialized = JSON.stringify(envelope);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  return safeStorageSet(key, serialized, storage);
}

export function removeAppStorage(
  key: string,
  storage: Pick<Storage, 'removeItem'> | null = getDefaultLocalStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function isStringRecord(raw: unknown): raw is Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  for (const val of Object.values(raw)) {
    if (typeof val !== 'string') return false;
  }
  return true;
}

const LEGACY_MODEL_SOURCE_PREFIX = 'pcb3d-model-source:';

const MODEL_SOURCE_PREFS_SPEC: AppStorageSpec<Record<string, string>> = {
  version: 1,
  defaultValue: {},
  validate: isStringRecord,
};

/**
 * Loads per-package model source preferences from the versioned key, merging
 * any legacy `pcb3d-model-source:<pkg>` keys for backwards compatibility.
 */
export function loadModelSourcePrefs(
  storage: StorageLike | null = getDefaultLocalStorage(),
): Record<string, string> {
  const merged: Record<string, string> = {};
  if (storage) {
    try {
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k?.startsWith(LEGACY_MODEL_SOURCE_PREFIX)) {
          const pkg = k.slice(LEGACY_MODEL_SOURCE_PREFIX.length);
          const val = storage.getItem(k);
          if (pkg && typeof val === 'string') merged[pkg] = val;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  const current = readAppStorage(APP_STORAGE_KEYS.modelSourcePrefs, MODEL_SOURCE_PREFS_SPEC, storage);
  return { ...merged, ...current };
}

export function saveModelSourcePref(
  pkg: string,
  source: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
): SafeStorageResult {
  const next = loadModelSourcePrefs(storage);
  next[pkg] = source;
  const res = writeAppStorage(APP_STORAGE_KEYS.modelSourcePrefs, next, 1, storage);
  if (res.ok) removeAppStorage(`${LEGACY_MODEL_SOURCE_PREFIX}${pkg}`, storage);
  return res;
}

export function removeModelSourcePref(
  pkg: string,
  storage: StorageLike | null = getDefaultLocalStorage(),
): boolean {
  const next = loadModelSourcePrefs(storage);
  delete next[pkg];
  removeAppStorage(`${LEGACY_MODEL_SOURCE_PREFIX}${pkg}`, storage);
  const res = writeAppStorage(APP_STORAGE_KEYS.modelSourcePrefs, next, 1, storage);
  return res.ok;
}

export interface LocalStorageUsageSummary {
  available: boolean;
  appKeyCount: number;
  appBytes: number;
  sharedKeyCount: number;
  sharedBytes: number;
}

function utf8ByteLength(text: string): number {
  try {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).byteLength;
  } catch {
    // fallback below
  }
  return text.length * 2;
}

export function getLocalStorageUsageSummary(
  storage: StorageLike | null = getDefaultLocalStorage(),
): LocalStorageUsageSummary {
  if (!storage) {
    return { available: false, appKeyCount: 0, appBytes: 0, sharedKeyCount: 0, sharedBytes: 0 };
  }
  let appKeyCount = 0;
  let appBytes = 0;
  let sharedKeyCount = 0;
  let sharedBytes = 0;
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (!k) continue;
      const v = storage.getItem(k) ?? '';
      const bytes = utf8ByteLength(k) + utf8ByteLength(v);
      if (isSharedCrossAppKey(k)) {
        sharedKeyCount += 1;
        sharedBytes += bytes;
      } else if (isAppOwnedStorageKey(k)) {
        appKeyCount += 1;
        appBytes += bytes;
      }
    }
  } catch {
    return { available: false, appKeyCount: 0, appBytes: 0, sharedKeyCount: 0, sharedBytes: 0 };
  }
  return { available: true, appKeyCount, appBytes, sharedKeyCount, sharedBytes };
}

export interface ClearLocalStorageResult {
  removedKeys: string[];
  skippedSharedKeys: string[];
}

export function clearAppLocalStorage(opts?: {
  includeSharedKeys?: boolean;
  storage?: StorageLike | null;
}): ClearLocalStorageResult {
  const storage = opts?.storage !== undefined ? opts.storage : getDefaultLocalStorage();
  const includeShared = opts?.includeSharedKeys === true;
  const removedKeys: string[] = [];
  const skippedSharedKeys: string[] = [];
  if (!storage) return { removedKeys, skippedSharedKeys };
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k) keys.push(k);
    }
    for (const k of keys) {
      if (isSharedCrossAppKey(k)) {
        if (includeShared) {
          storage.removeItem(k);
          removedKeys.push(k);
        } else {
          skippedSharedKeys.push(k);
        }
      } else if (isAppOwnedStorageKey(k)) {
        storage.removeItem(k);
        removedKeys.push(k);
      }
    }
  } catch {
    // ignore storage errors
  }
  return { removedKeys, skippedSharedKeys };
}

export async function clearAppCacheStorage(
  cachesApi: Pick<CacheStorage, 'keys' | 'delete'> | null | undefined = typeof caches !== 'undefined'
    ? caches
    : null,
): Promise<string[]> {
  if (!cachesApi) return [];
  const deleted: string[] = [];
  try {
    const names = await cachesApi.keys();
    for (const name of names) {
      if (isAppOwnedCacheName(name)) {
        const ok = await cachesApi.delete(name);
        if (ok) deleted.push(name);
      }
    }
  } catch {
    // ignore cache storage errors (e.g. file://)
  }
  return deleted;
}

export async function deleteAppIndexedDb(dbName: string): Promise<boolean> {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return false;
  } catch {
    return false;
  }
  return new Promise<boolean>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export interface ClearAllAppDataResult {
  localStorage: ClearLocalStorageResult;
  deletedDatabases: string[];
  deletedCaches: string[];
}

/**
 * Clears all local data owned by 3D IPC-2581 PCB Viewer while leaving other
 * apps' keys and suite-wide caches untouched. Shared cross-app keys are only
 * removed when `includeSharedKeys` is explicitly true.
 */
export async function clearAllAppSavedData(opts?: {
  includeSharedKeys?: boolean;
  beforeDeleteDatabases?: () => Promise<void> | void;
}): Promise<ClearAllAppDataResult> {
  const localStorageResult = clearAppLocalStorage({ includeSharedKeys: opts?.includeSharedKeys });
  if (opts?.beforeDeleteDatabases) {
    try {
      await opts.beforeDeleteDatabases();
    } catch {
      // proceed with database deletion
    }
  }
  const deletedDatabases: string[] = [];
  for (const dbName of APP_IDB_DATABASES) {
    const ok = await deleteAppIndexedDb(dbName);
    if (ok) deletedDatabases.push(dbName);
  }
  const deletedCaches = await clearAppCacheStorage();
  return {
    localStorage: localStorageResult,
    deletedDatabases,
    deletedCaches,
  };
}
