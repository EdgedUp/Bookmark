import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Minimal in-memory IndexedDB fake covering exactly the surface
 * analysisIdbCache uses (open/upgrade, get/put/getAll/clear).
 */
function installFakeIndexedDb(seed: Record<string, Map<string, unknown>> = {}) {
  const stores = new Map<string, Map<string, unknown>>(
    Object.entries(seed).map(([name, rows]) => [name, new Map(rows)]),
  );
  const makeStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const rows = stores.get(name)!;
    const request = <T>(result: T) => {
      const req: { result: T; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
        result, onsuccess: null, onerror: null,
      };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    };
    return {
      get: (key: string) => request(rows.get(key)),
      put: (value: { key: string }) => { rows.set(value.key, value); return request(value.key); },
      getAll: () => request([...rows.values()]),
      delete: (key: string) => { rows.delete(key); return request(undefined); },
      clear: () => { rows.clear(); return request(undefined); },
    };
  };
  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => makeStore(name),
    transaction: (names: string | string[]) => {
      const tx: {
        objectStore: (name: string) => ReturnType<typeof makeStore>;
        oncomplete: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null;
      } = {
        objectStore: (name: string) => makeStore(name),
        oncomplete: null, onerror: null, onabort: null,
      };
      void names;
      // Complete after the synchronous put/getAll the caller issues.
      queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()));
      return tx;
    },
  };
  const indexedDB = {
    open: () => {
      const req: {
        result: typeof db;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onblocked: (() => void) | null;
      } = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => { req.onupgradeneeded?.(); req.onsuccess?.(); });
      return req;
    },
  };
  vi.stubGlobal('indexedDB', indexedDB);
  return stores;
}

const HASH = 'a'.repeat(64);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('analysis IDB cache schema version', () => {
  // v5 (copper islands capped at 64 + total/truncated counts,
  // normalized feature layers, arc bbox) is shared with persisted
  // ConformanceReports: bumping invalidates both stores, so each
  // analysis recomputes once on next open and then re-caches at v5.
  // v4 graphs would parse but keep uncapped islands / stale feature
  // layers, so they must miss too.
  it('v4 entries are invalidated and v5 round-trips (connectivity + conformance)', async () => {
    const staleConn = {
      key: `v4:${HASH}`, contentHash: HASH, schemaVersion: 4, updatedAt: 1,
      value: { nets: [{ name: '+3.3V', layers: ['F.Cu', 'B.Cu'], physicalIslands: 2 }] },
    };
    const staleConf = {
      key: `v4:${HASH}`, contentHash: HASH, schemaVersion: 4, updatedAt: 1,
      value: { layerCount: 32 },
    };
    // Also a v5-keyed envelope carrying a v4 schemaVersion must miss.
    const mislabeled = { ...staleConn, key: `v5:${'b'.repeat(64)}`, contentHash: 'b'.repeat(64) };
    const stores = installFakeIndexedDb({
      connectivity: new Map([[staleConn.key, staleConn], [mislabeled.key, mislabeled]]),
      conformance: new Map([[staleConf.key, staleConf]]),
    });
    const cache = await import('../core/analysisIdbCache');
    expect(cache.ANALYSIS_IDB_SCHEMA_VERSION).toBe(5);

    await expect(cache.loadPersistedConnectivityGraph(HASH)).resolves.toBeNull();
    await expect(cache.loadPersistedConformanceReport(HASH)).resolves.toBeNull();
    await expect(cache.loadPersistedConnectivityGraph('b'.repeat(64))).resolves.toBeNull();

    const graph = {
      nets: [{
        name: 'SIG', layers: ['F.Cu'], physicalIslands: 70,
        copperIslandsTotal: 70, copperIslandsTruncated: 69,
        copperIslands: [{
          index: 1, featureCount: 1, layers: ['F.Cu'],
          bboxMm: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
          featureCounts: { trace: 1, pad: 0, hole: 0, polygon: 0 },
          features: [{ type: 'trace', index: 0, layers: ['F.Cu'], x: 0.5, y: 0.5 }],
        }],
      }],
    } as never;
    const report = { layerCount: 32 } as never;
    await cache.savePersistedConnectivityGraph(HASH, graph);
    await cache.savePersistedConformanceReport(HASH, report);

    await expect(cache.loadPersistedConnectivityGraph(HASH)).resolves.toEqual(graph);
    await expect(cache.loadPersistedConformanceReport(HASH)).resolves.toEqual(report);
    const stored = stores.get('connectivity')!.get(`v5:${HASH}`) as { schemaVersion: number };
    expect(stored.schemaVersion).toBe(5);
  });
});
