import type { ConformanceReport } from './conformance';
import type { ConnectivityGraph } from '../plugins/connectivity/connectivity';

/**
 * Bump when ConnectivityGraph or ConformanceReport serialized shape changes
 * or parser semantics change in ways that invalidate previously cached entries.
 *
 * v3: ConnNet.layers is conductor-only (DRILL/ROUT/non-conductor
 * LayerFeature membership no longer leaks in). This version is shared
 * with persisted ConformanceReports, so the bump also invalidates
 * those: both analyses recompute once on next open, then re-cache.
 *
 * v4: ConnNet.copperIslands membership diagnostics (multi-island nets
 * only) and the empty-conductorLayers XML fallback for net.layers.
 * The new field is additive/optional, so v3 entries would still parse,
 * but they would never gain island diagnostics (or corrected layers)
 * until evicted; the bump forces one recompute. As with v3, the
 * shared version also invalidates persisted ConformanceReports.
 *
 * v5: copperIslands capped at the largest 64 per net with
 * copperIslandsTotal/copperIslandsTruncated counts, representative
 * feature layers normalized conductor-only/stackup-order, and arc
 * traces contributing exact/sagitta-padded bbox. v4 entries would
 * parse but keep uncapped islands and stale layers/bboxes until
 * evicted, so both caches recompute once.
 *
 * v6: spaced/repeated-whitespace no-connect names (Altium "No Net",
 * "No  Net", "Not Connected") classify as no-connect. Graphs cached
 * before that classification fix can retain "No Net" as a signal net,
 * letting logical pathfinding teleport through unconnected pins and
 * emitting bogus island warnings. The bump forces connectivity (and,
 * via the shared version, conformance) to recompute once.
 *
 * v7: a non-VIA pad with no layer/span always counts as its own
 * physical copper island, regardless of feature processing order.
 * Previously it was excluded from the island count and membership
 * when it happened to be processed before every other feature of its
 * net, so cached v6 graphs can undercount islands for such nets.
 */
export const ANALYSIS_IDB_SCHEMA_VERSION = 7;

const DB_NAME = 'pcb-3d-analysis-cache-v1';
const DB_VERSION = 1;
const STORE_CONN = 'connectivity';
const STORE_CONF = 'conformance';
export const ANALYSIS_IDB_MAX_ENTRIES = 6;
/** Combined soft byte cap across connectivity + conformance stores (32 MiB). */
export const ANALYSIS_IDB_MAX_BYTES = 32 * 1024 * 1024;
const MAX_STORED_ENTRIES = ANALYSIS_IDB_MAX_ENTRIES;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export interface AnalysisCacheStats {
  available: boolean;
  entryCount: number;
  connectivityEntries: number;
  conformanceEntries: number;
  totalBytes: number;
  maxBytes: number;
  maxEntriesPerStore: number;
}

interface StoredEnvelope<T> {
  key: string;
  contentHash: string;
  schemaVersion: number;
  updatedAt: number;
  lastAccessedAt?: number;
  sizeBytes?: number;
  value: T;
}

function estimateSerializedBytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (!json) return 0;
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(json).byteLength;
    return json.length * 2;
  } catch {
    return 0;
  }
}

function normalizeHashKey(boardKey: string): string | null {
  const k = (boardKey || '').trim().toLowerCase();
  return SHA256_HEX_RE.test(k) ? k : null;
}

function makeKey(hashKey: string): string {
  return `v${ANALYSIS_IDB_SCHEMA_VERSION}:${hashKey}`;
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
        if (!db.objectStoreNames.contains(STORE_CONN)) {
          db.createObjectStore(STORE_CONN, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_CONF)) {
          db.createObjectStore(STORE_CONF, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        openDbInstance = req.result;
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

/** Close the cached IDB connection so `indexedDB.deleteDatabase` is not blocked. */
export function closeAnalysisCacheConnection(): void {
  try {
    if (openDbInstance && typeof openDbInstance.close === 'function') {
      openDbInstance.close();
    }
  } catch {
    // ignore close errors
  }
  openDbInstance = null;
  dbPromise = null;
}

function touchEntryLru<T>(db: IDBDatabase, storeName: string, env: StoredEnvelope<T>): void {
  try {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put({
      ...env,
      lastAccessedAt: Date.now(),
    });
  } catch {
    // non-fatal: read already succeeded
  }
}

async function idbGet<T>(storeName: string, boardKey: string): Promise<T | null> {
  const hashKey = normalizeHashKey(boardKey);
  if (!hashKey) return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(makeKey(hashKey));
      req.onsuccess = () => {
        const env = req.result as StoredEnvelope<T> | undefined;
        if (
          !env ||
          env.schemaVersion !== ANALYSIS_IDB_SCHEMA_VERSION ||
          env.contentHash !== hashKey
        ) {
          resolve(null);
          return;
        }
        touchEntryLru(db, storeName, env);
        resolve(env.value);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function entrySizeOf(env: StoredEnvelope<unknown>): number {
  return typeof env.sizeBytes === 'number' && Number.isFinite(env.sizeBytes) && env.sizeBytes >= 0
    ? env.sizeBytes
    : estimateSerializedBytes(env.value);
}

function entryAccessTime(env: StoredEnvelope<unknown>): number {
  return typeof env.lastAccessedAt === 'number' && Number.isFinite(env.lastAccessedAt)
    ? env.lastAccessedAt
    : env.updatedAt;
}

function readAllFromStore(store: IDBObjectStore): Promise<StoredEnvelope<unknown>[]> {
  return new Promise<StoredEnvelope<unknown>[]>((resolve) => {
    try {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredEnvelope<unknown>[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function pruneOldEntries(
  db: IDBDatabase,
  activeStoreName: string,
  protectedKey: string,
): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_CONN, STORE_CONF], 'readwrite');
      const connStore = tx.objectStore(STORE_CONN);
      const confStore = tx.objectStore(STORE_CONF);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();

      let connRows: StoredEnvelope<unknown>[] | null = null;
      let confRows: StoredEnvelope<unknown>[] | null = null;
      const runPrune = () => {
        if (!connRows || !confRows) return;
        const deleted = new Set<string>();
        const prunePerStore = (storeName: string, store: IDBObjectStore, rows: StoredEnvelope<unknown>[]) => {
          if (rows.length <= MAX_STORED_ENTRIES) return;
          const sorted = [...rows].sort((a, b) => entryAccessTime(a) - entryAccessTime(b));
          let remaining = sorted.length;
          for (const row of sorted) {
            if (remaining <= MAX_STORED_ENTRIES) break;
            if (storeName === activeStoreName && row.key === protectedKey) continue;
            store.delete(row.key);
            deleted.add(`${storeName}:${row.key}`);
            remaining -= 1;
          }
        };
        prunePerStore(STORE_CONN, connStore, connRows);
        prunePerStore(STORE_CONF, confStore, confRows);

        const survivors: Array<{
          storeName: string;
          store: IDBObjectStore;
          row: StoredEnvelope<unknown>;
          bytes: number;
          atime: number;
        }> = [];
        let totalBytes = 0;
        for (const row of connRows) {
          if (deleted.has(`${STORE_CONN}:${row.key}`)) continue;
          const bytes = entrySizeOf(row);
          totalBytes += bytes;
          survivors.push({ storeName: STORE_CONN, store: connStore, row, bytes, atime: entryAccessTime(row) });
        }
        for (const row of confRows) {
          if (deleted.has(`${STORE_CONF}:${row.key}`)) continue;
          const bytes = entrySizeOf(row);
          totalBytes += bytes;
          survivors.push({ storeName: STORE_CONF, store: confStore, row, bytes, atime: entryAccessTime(row) });
        }
        if (totalBytes > ANALYSIS_IDB_MAX_BYTES) {
          survivors.sort((a, b) => a.atime - b.atime);
          for (const item of survivors) {
            if (totalBytes <= ANALYSIS_IDB_MAX_BYTES) break;
            if (item.storeName === activeStoreName && item.row.key === protectedKey) continue;
            item.store.delete(item.row.key);
            totalBytes -= item.bytes;
          }
        }
      };

      const reqConn = connStore.getAll();
      reqConn.onsuccess = () => {
        connRows = (reqConn.result as StoredEnvelope<unknown>[]) ?? [];
        runPrune();
      };
      reqConn.onerror = () => {
        connRows = [];
        runPrune();
      };

      const reqConf = confStore.getAll();
      reqConf.onsuccess = () => {
        confRows = (reqConf.result as StoredEnvelope<unknown>[]) ?? [];
        runPrune();
      };
      reqConf.onerror = () => {
        confRows = [];
        runPrune();
      };
    } catch {
      resolve();
    }
  });
}

async function idbPut<T>(storeName: string, boardKey: string, value: T): Promise<void> {
  const hashKey = normalizeHashKey(boardKey);
  if (!hashKey) return;
  const db = await openDb();
  if (!db) return;
  const now = Date.now();
  const key = makeKey(hashKey);
  const env: StoredEnvelope<T> = {
    key,
    contentHash: hashKey,
    schemaVersion: ANALYSIS_IDB_SCHEMA_VERSION,
    updatedAt: now,
    lastAccessedAt: now,
    sizeBytes: estimateSerializedBytes(value),
    value,
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(env);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  await pruneOldEntries(db, storeName, key);
}

export async function getAnalysisCacheStats(): Promise<AnalysisCacheStats> {
  const empty: AnalysisCacheStats = {
    available: false,
    entryCount: 0,
    connectivityEntries: 0,
    conformanceEntries: 0,
    totalBytes: 0,
    maxBytes: ANALYSIS_IDB_MAX_BYTES,
    maxEntriesPerStore: ANALYSIS_IDB_MAX_ENTRIES,
  };
  const db = await openDb();
  if (!db) return empty;
  try {
    const tx = db.transaction([STORE_CONN, STORE_CONF], 'readonly');
    const [connRows, confRows] = await Promise.all([
      readAllFromStore(tx.objectStore(STORE_CONN)),
      readAllFromStore(tx.objectStore(STORE_CONF)),
    ]);
    let totalBytes = 0;
    for (const r of connRows) totalBytes += entrySizeOf(r);
    for (const r of confRows) totalBytes += entrySizeOf(r);
    return {
      available: true,
      entryCount: connRows.length + confRows.length,
      connectivityEntries: connRows.length,
      conformanceEntries: confRows.length,
      totalBytes,
      maxBytes: ANALYSIS_IDB_MAX_BYTES,
      maxEntriesPerStore: ANALYSIS_IDB_MAX_ENTRIES,
    };
  } catch {
    return empty;
  }
}

export async function idbClearAnalysisCache(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_CONN, STORE_CONF], 'readwrite');
      tx.objectStore(STORE_CONN).clear();
      tx.objectStore(STORE_CONF).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function loadPersistedConnectivityGraph(boardKey: string): Promise<ConnectivityGraph | null> {
  return idbGet<ConnectivityGraph>(STORE_CONN, boardKey);
}

export function savePersistedConnectivityGraph(
  boardKey: string,
  graph: ConnectivityGraph,
): Promise<void> {
  return idbPut<ConnectivityGraph>(STORE_CONN, boardKey, graph);
}

export function loadPersistedConformanceReport(boardKey: string): Promise<ConformanceReport | null> {
  return idbGet<ConformanceReport>(STORE_CONF, boardKey);
}

export function savePersistedConformanceReport(
  boardKey: string,
  report: ConformanceReport,
): Promise<void> {
  return idbPut<ConformanceReport>(STORE_CONF, boardKey, report);
}
