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
      put: (value: { key: string; metaKey?: string }) => { rows.set(value.metaKey ?? value.key, value); return request(value.metaKey ?? value.key); },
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
  // v7 (no-layer pads always count as their own copper island) is
  // shared with persisted ConformanceReports: bumping invalidates
  // both stores, so each analysis recomputes once on next open and
  // then re-caches at v7. v6 graphs would parse but can undercount
  // physicalIslands for nets whose first feature was a no-layer pad.
  it('v6 entries are invalidated and v7 round-trips (connectivity + conformance)', async () => {
    const staleConn = {
      key: `v6:${HASH}`, contentHash: HASH, schemaVersion: 6, updatedAt: 1,
      value: { nets: [{ name: 'No Net', netClass: 'signal', layers: ['Top Layer'], physicalIslands: 5 }] },
    };
    const staleConf = {
      key: `v6:${HASH}`, contentHash: HASH, schemaVersion: 6, updatedAt: 1,
      value: { layerCount: 32 },
    };
    // Also a v7-keyed envelope carrying a v6 schemaVersion must miss.
    const mislabeled = { ...staleConn, key: `v7:${'b'.repeat(64)}`, contentHash: 'b'.repeat(64) };
    const stores = installFakeIndexedDb({
      connectivity: new Map([[staleConn.key, staleConn], [mislabeled.key, mislabeled]]),
      conformance: new Map([[staleConf.key, staleConf]]),
    });
    const cache = await import('../core/analysisIdbCache');
    expect(cache.ANALYSIS_IDB_SCHEMA_VERSION).toBe(8);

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
    const stored = stores.get('connectivity')!.get(`v8:${HASH}`) as { schemaVersion: number };
    expect(stored.schemaVersion).toBe(8);
  });
});
