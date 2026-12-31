const DB_NAME = 'pcb-3d-kicad-model-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'models';
const MAX_ENTRIES = 300;
const NEGATIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredKicadEntry {
  url: string;
  /** `null` represents a cached HTTP 404 (negative lookup). */
  bytes: ArrayBuffer | null;
  updatedAt: number;
}

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let openDbInstance: IDBDatabase | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'url' });
        }
      };
      req.onsuccess = () => {
        openDbInstance = req.result;
        // Let deleteDatabase (clear-all) proceed instead of blocking.
        req.result.onversionchange = () => {
          try { req.result.close(); } catch { /* ignore */ }
          if (openDbInstance === req.result) { openDbInstance = null; dbPromise = null; }
        };
        resolve(req.result);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

/**
 * Returns:
 * - `{ hit: true, bytes: ArrayBuffer }` on cached model hit
 * - `{ hit: true, bytes: null }` on fresh negative (404) hit
 * - `{ hit: false }` on miss or expired negative entry
 */
/** Close the cached connection so clear-all deleteDatabase is not blocked. */
export async function closeKicadCacheConnection(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  const db = openDbInstance ?? (pending ? await pending.catch(() => null) : null);
  openDbInstance = null;
  try { db?.close(); } catch { /* ignore close errors */ }
}

export async function idbGetKicadModel(
  url: string,
): Promise<{ hit: true; bytes: ArrayBuffer | null } | { hit: false }> {
  const db = await openDb();
  if (!db) return { hit: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(url);
      req.onsuccess = () => {
        const entry = req.result as StoredKicadEntry | undefined;
        if (!entry) {
          resolve({ hit: false });
          return;
        }
        if (entry.bytes === null && Date.now() - entry.updatedAt > NEGATIVE_TTL_MS) {
          resolve({ hit: false });
          return;
        }
        resolve({ hit: true, bytes: entry.bytes ? entry.bytes.slice(0) : null });
      };
      req.onerror = () => resolve({ hit: false });
    } catch {
      resolve({ hit: false });
    }
  });
}

async function pruneKicadStore(store: IDBObjectStore): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as string[]) ?? [];
        if (keys.length <= MAX_ENTRIES) {
          resolve();
          return;
        }
        const getAllReq = store.getAll();
        getAllReq.onsuccess = () => {
          const rows = (getAllReq.result as StoredKicadEntry[]) ?? [];
          rows.sort((a, b) => a.updatedAt - b.updatedAt);
          const dropCount = rows.length - MAX_ENTRIES;
          for (let i = 0; i < dropCount; i += 1) {
            store.delete(rows[i].url);
          }
          resolve();
        };
        getAllReq.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbPutKicadModel(url: string, bytes: ArrayBuffer | null): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const entry: StoredKicadEntry = {
        url,
        bytes: bytes ? bytes.slice(0) : null,
        updatedAt: Date.now(),
      };
      store.put(entry);
      void pruneKicadStore(store);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface KicadCacheStats {
  entryCount: number;
  modelCount: number;
  negativeCount: number;
  totalBytes: number;
}

export async function idbGetKicadCacheStats(): Promise<KicadCacheStats> {
  const empty: KicadCacheStats = { entryCount: 0, modelCount: 0, negativeCount: 0, totalBytes: 0 };
  const db = await openDb();
  if (!db) return empty;
  return new Promise<KicadCacheStats>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredKicadEntry[]) ?? [];
        let modelCount = 0;
        let negativeCount = 0;
        let totalBytes = 0;
        for (const r of rows) {
          if (r.bytes) {
            modelCount += 1;
            totalBytes += r.bytes.byteLength;
          } else {
            negativeCount += 1;
          }
        }
        resolve({ entryCount: rows.length, modelCount, negativeCount, totalBytes });
      };
      req.onerror = () => resolve(empty);
    } catch {
      resolve(empty);
    }
  });
}

export async function idbClearKicadModelCache(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

