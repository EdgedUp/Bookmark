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
const MAX_STORED_ENTRIES = 6;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

interface StoredEnvelope<T> {
  key: string;
  contentHash: string;
  schemaVersion: number;
  updatedAt: number;
  value: T;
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
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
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
        resolve(env.value);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function pruneOldEntries(store: IDBObjectStore): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredEnvelope<unknown>[]) ?? [];
        if (rows.length <= MAX_STORED_ENTRIES) {
          resolve();
          return;
        }
        rows.sort((a, b) => a.updatedAt - b.updatedAt);
        const dropCount = rows.length - MAX_STORED_ENTRIES;
        for (let i = 0; i < dropCount; i += 1) {
          store.delete(rows[i].key);
        }
        resolve();
      };
      req.onerror = () => resolve();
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
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const env: StoredEnvelope<T> = {
        key: makeKey(hashKey),
        contentHash: hashKey,
        schemaVersion: ANALYSIS_IDB_SCHEMA_VERSION,
        updatedAt: Date.now(),
        value,
      };
      store.put(env);
      void pruneOldEntries(store);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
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
