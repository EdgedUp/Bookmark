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
 *
 * v8: mirrored StepRepeat layer assignment, step-instance provenance
 * on identity repeats, and test-point component-kind classification
 * changed parser/connectivity output for the same board hash.
 */
export const ANALYSIS_IDB_SCHEMA_VERSION = 8;

const DB_NAME = 'pcb-3d-analysis-cache-v1';
const DB_VERSION = 2;
const STORE_CONN = 'connectivity';
const STORE_CONF = 'conformance';
const STORE_META = 'meta';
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

/** Lightweight LRU metadata row; prune/stats read only these, never values. */
interface StoredMeta {
  metaKey: string;
  storeName: string;
  key: string;
  contentHash: string;
  schemaVersion: number;
  updatedAt: number;
  lastAccessedAt: number;
  sizeBytes: number;
}

function metaKeyOf(storeName: string, key: string): string {
  return `${storeName}:${key}`;
}

function metaOf(storeName: string, env: StoredEnvelope<unknown>): StoredMeta {
  return {
    metaKey: metaKeyOf(storeName, env.key),
    storeName,
    key: env.key,
    contentHash: env.contentHash,
    schemaVersion: env.schemaVersion,
    updatedAt: env.updatedAt,
    lastAccessedAt: entryAccessTime(env),
    sizeBytes: entrySizeOf(env),
  };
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
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'metaKey' });
          // Backfill metadata for pre-v2 entries inside the upgrade
          // transaction so prune/stats never need to load values.
          const tx = req.transaction;
          if (tx) {
            const metaStore = tx.objectStore(STORE_META);
            for (const storeName of [STORE_CONN, STORE_CONF]) {
              const cursorReq = tx.objectStore(storeName).openCursor();
              cursorReq.onsuccess = () => {
                const cursor = cursorReq.result;
                if (!cursor) return;
                const env = cursor.value as StoredEnvelope<unknown>;
                if (env && typeof env.key === 'string') metaStore.put(metaOf(storeName, env));
                cursor.continue();
              };
            }
          }
        }
      };
      req.onsuccess = () => {
        openDbInstance = req.result;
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

/** Close the cached IDB connection so `indexedDB.deleteDatabase` is not blocked. */
export async function closeAnalysisCacheConnection(): Promise<void> {
  const pending = dbPromise;
  dbPromise = null;
  const db = openDbInstance ?? (pending ? await pending.catch(() => null) : null);
  openDbInstance = null;
  try {
    db?.close();
  } catch {
    // ignore close errors
  }
}

function touchEntryLru<T>(db: IDBDatabase, storeName: string, env: StoredEnvelope<T>): void {
  try {
    // Re-read inside the write transaction: a concurrent newer put wins,
    // and a pruned entry is never resurrected by a stale touch.
    const tx = db.transaction([storeName, STORE_META], 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.get(env.key);
    req.onsuccess = () => {
      const current = req.result as StoredEnvelope<T> | undefined;
      if (!current || current.updatedAt !== env.updatedAt || current.contentHash !== env.contentHash) return;
      const touched = { ...current, lastAccessedAt: Date.now() };
      store.put(touched);
      tx.objectStore(STORE_META).put(metaOf(storeName, touched));
    };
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

function readAllMeta(store: IDBObjectStore): Promise<StoredMeta[]> {
  return new Promise<StoredMeta[]>((resolve) => {
    try {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredMeta[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * Prune from metadata rows only (values are never loaded). The byte cap
 * is soft for the protected newest entry: a single entry larger than
 * the cap is kept rather than evicting the board just analyzed.
 */
function pruneOldEntries(
  db: IDBDatabase,
  activeStoreName: string,
  protectedKey: string,
): Promise<void> {
  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_CONN, STORE_CONF, STORE_META], 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
      const metaStore = tx.objectStore(STORE_META);
      const req = metaStore.getAll();
      req.onsuccess = () => {
        const rows = ((req.result as StoredMeta[]) ?? [])
          .filter((r) => r && typeof r.key === 'string' && typeof r.storeName === 'string');
        const deleted = new Set<string>();
        const deleteRow = (row: StoredMeta) => {
          tx.objectStore(row.storeName).delete(row.key);
          metaStore.delete(row.metaKey);
          deleted.add(row.metaKey);
        };
        for (const storeName of [STORE_CONN, STORE_CONF]) {
          const inStore = rows
            .filter((r) => r.storeName === storeName)
            .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
          let remaining = inStore.length;
          for (const row of inStore) {
            if (remaining <= MAX_STORED_ENTRIES) break;
            if (storeName === activeStoreName && row.key === protectedKey) continue;
            deleteRow(row);
            remaining -= 1;
          }
        }
        const survivors = rows.filter((r) => !deleted.has(r.metaKey));
        let totalBytes = survivors.reduce((sum, r) => sum + Math.max(0, r.sizeBytes || 0), 0);
        if (totalBytes > ANALYSIS_IDB_MAX_BYTES) {
          survivors.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
          for (const row of survivors) {
            if (totalBytes <= ANALYSIS_IDB_MAX_BYTES) break;
            if (row.storeName === activeStoreName && row.key === protectedKey) continue;
            deleteRow(row);
            totalBytes -= Math.max(0, row.sizeBytes || 0);
          }
        }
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
  const now = Date.now();
  const key = makeKey(hashKey);
  const env: StoredEnvelope<T> = {
    key,
    contentHash: hashKey,
    schemaVersion: ANALYSIS_IDB_SCHEMA_VERSION,
    updatedAt: now,
    lastAccessedAt: now,
    // Value JSON plus envelope/key overhead estimate.
    sizeBytes: estimateSerializedBytes(value) + key.length + 128,
    value,
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([storeName, STORE_META], 'readwrite');
      tx.objectStore(storeName).put(env);
      tx.objectStore(STORE_META).put(metaOf(storeName, env));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  await pruneOldEntries(db, storeName, key);
}

export async function getAnalysisCacheStats(
  opts?: { avoidCreate?: boolean },
): Promise<AnalysisCacheStats> {
  const empty: AnalysisCacheStats = {
    available: false,
    entryCount: 0,
    connectivityEntries: 0,
    conformanceEntries: 0,
    totalBytes: 0,
    maxBytes: ANALYSIS_IDB_MAX_BYTES,
    maxEntriesPerStore: ANALYSIS_IDB_MAX_ENTRIES,
  };
  if (opts?.avoidCreate && !dbPromise && !openDbInstance) {
    // Do not recreate a just-deleted database merely to report stats.
    try {
      const idb = indexedDB as IDBFactory & {
        databases?: () => Promise<Array<{ name?: string }>>;
      };
      if (typeof idb.databases === 'function') {
        const names = (await idb.databases()).map((d) => d.name);
        if (!names.includes(DB_NAME)) return { ...empty, available: true };
      } else {
        return empty;
      }
    } catch {
      return empty;
    }
  }
  const db = await openDb();
  if (!db) return empty;
  try {
    const tx = db.transaction([STORE_META], 'readonly');
    const rows = await readAllMeta(tx.objectStore(STORE_META));
    let totalBytes = 0;
    let connectivityEntries = 0;
    let conformanceEntries = 0;
    for (const r of rows) {
      totalBytes += Math.max(0, r.sizeBytes || 0);
      if (r.storeName === STORE_CONN) connectivityEntries += 1;
      else if (r.storeName === STORE_CONF) conformanceEntries += 1;
    }
    return {
      available: true,
      entryCount: connectivityEntries + conformanceEntries,
      connectivityEntries,
      conformanceEntries,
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
      const tx = db.transaction([STORE_CONN, STORE_CONF, STORE_META], 'readwrite');
      tx.objectStore(STORE_CONN).clear();
      tx.objectStore(STORE_CONF).clear();
      tx.objectStore(STORE_META).clear();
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
