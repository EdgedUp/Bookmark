import type { StepMeshData } from './stepMesh';

export const STEP_MESH_CACHE_DB = 'dla-pcb3d-step-mesh-cache-v1';
export const DEFAULT_STEP_CACHE_MAX_ENTRIES = 48;
export const DEFAULT_STEP_CACHE_MAX_BYTES = 120 * 1024 * 1024;

export interface StepMeshCacheEntryMeta {
  key: string;
  byteLength: number;
  updatedAt: number;
}

export interface StepMeshCacheAdapter {
  get(key: string): Promise<StepMeshData[] | null>;
  put(key: string, meshes: StepMeshData[]): Promise<void>;
  clear(): Promise<void>;
}

export function estimateStepMeshesBytes(meshes: readonly StepMeshData[]): number {
  let bytes = 0;
  for (const mesh of meshes) {
    bytes += mesh.positions.byteLength + mesh.normals.byteLength + mesh.index.byteLength;
  }
  return bytes;
}

/**
 * Pure LRU eviction planner. Returns keys to delete so remaining entries stay
 * within both `maxEntries` and `maxBytes`.
 */
export function planStepMeshCacheEvictions(
  entries: readonly StepMeshCacheEntryMeta[],
  maxEntries = DEFAULT_STEP_CACHE_MAX_ENTRIES,
  maxBytes = DEFAULT_STEP_CACHE_MAX_BYTES,
): string[] {
  const sorted = [...entries].sort((a, b) => a.updatedAt - b.updatedAt || a.key.localeCompare(b.key));
  let totalBytes = 0;
  for (const entry of sorted) totalBytes += Math.max(0, entry.byteLength);
  let remainingCount = sorted.length;
  const evict: string[] = [];
  for (const entry of sorted) {
    if (remainingCount <= maxEntries && totalBytes <= maxBytes) break;
    evict.push(entry.key);
    remainingCount--;
    totalBytes -= Math.max(0, entry.byteLength);
  }
  return evict;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(STEP_MESH_CACHE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meshes')) {
          db.createObjectStore('meshes', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => { req.result.onversionchange = () => { try { req.result.close(); } catch { /* ignore */ } }; resolve(req.result); };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGetAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result ?? []) as T[]);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getCachedStepMeshes(cacheKey: string): Promise<StepMeshData[] | null> {
  const db = await openCacheDb();
  if (!db) return null;
  try {
    const record = await idbGet<{ key: string; meshes?: StepMeshData[] }>(db, 'meshes', cacheKey);
    if (!record || !Array.isArray(record.meshes) || record.meshes.length === 0) return null;
    // Best-effort LRU touch on separate lightweight meta store.
    try {
      const meta = await idbGet<StepMeshCacheEntryMeta>(db, 'meta', cacheKey);
      if (meta) {
        const tx = db.transaction('meta', 'readwrite');
        tx.objectStore('meta').put({ ...meta, updatedAt: Date.now() });
      }
    } catch {
      // ignore touch error
    }
    return record.meshes;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function putCachedStepMeshes(
  cacheKey: string,
  meshes: StepMeshData[],
  options: { maxEntries?: number; maxBytes?: number } = {},
): Promise<void> {
  if (!meshes.length) return;
  const maxEntries = options.maxEntries ?? DEFAULT_STEP_CACHE_MAX_ENTRIES;
  const maxBytes = options.maxBytes ?? DEFAULT_STEP_CACHE_MAX_BYTES;
  const byteLength = estimateStepMeshesBytes(meshes);
  if (byteLength > maxBytes) return;

  const db = await openCacheDb();
  if (!db) return;
  try {
    const entryMeta: StepMeshCacheEntryMeta = {
      key: cacheKey,
      byteLength,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(['meta', 'meshes'], 'readwrite');
        tx.objectStore('meta').put(entryMeta);
        tx.objectStore('meshes').put({ key: cacheKey, meshes });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });

    const allMeta = await idbGetAll<StepMeshCacheEntryMeta>(db, 'meta');
    const toEvict = planStepMeshCacheEvictions(allMeta, maxEntries, maxBytes);
    if (toEvict.length > 0) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(['meta', 'meshes'], 'readwrite');
          const metaStore = tx.objectStore('meta');
          const meshStore = tx.objectStore('meshes');
          for (const key of toEvict) {
            metaStore.delete(key);
            meshStore.delete(key);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } catch {
    // ignore quota / IDB errors
  } finally {
    db.close();
  }
}

export async function clearStepMeshCache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(['meta', 'meshes'], 'readwrite');
        tx.objectStore('meta').clear();
        tx.objectStore('meshes').clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // ignore
  } finally {
    db.close();
  }
}

export const defaultStepMeshCache: StepMeshCacheAdapter = {
  get: getCachedStepMeshes,
  put: (key, meshes) => putCachedStepMeshes(key, meshes),
  clear: clearStepMeshCache,
};
