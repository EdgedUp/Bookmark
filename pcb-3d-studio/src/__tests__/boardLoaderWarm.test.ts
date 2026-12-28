import { describe, expect, it, vi } from 'vitest';
import { warmBoardAnalyses } from '../hooks/useBoardLoader';

// Exercises the warm-analyses orchestration useBoardLoader drives after a
// board load; the React hook / viewer WASM are not mounted.

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe('warmBoardAnalyses (loader warm cache)', () => {
  it('cached graph resolves immediately while conformance warm is in flight', async () => {
    const cachedGraph = { id: 'cached-graph' };
    const report = { id: 'fresh-report' };
    const warm = deferred<{ report: typeof report }>();
    const cacheGraph = vi.fn();
    const cacheReport = vi.fn();
    const runWarm = vi.fn(() => warm.promise);

    const pending = warmBoardAnalyses({
      loadCachedReport: async () => null,
      loadCachedGraph: async () => cachedGraph,
      hasNets: true,
      isCurrentGeneration: () => true,
      cacheReport,
      cacheGraph,
      runWarm,
    });

    // Conformance warm is still in flight (deferred unresolved), yet the
    // pending connectivity promise resolves with the cached graph, which
    // was memoized before resolution.
    await expect(pending).resolves.toBe(cachedGraph);
    expect(cacheGraph).toHaveBeenCalledTimes(1);
    expect(cacheGraph).toHaveBeenCalledWith(cachedGraph);
    expect(runWarm).toHaveBeenCalledTimes(1);
    expect(runWarm).toHaveBeenCalledWith({
      includeConformance: true,
      includeConnectivity: false,
    });
    expect(cacheReport).not.toHaveBeenCalled();

    // Background conformance still populates the report cache.
    warm.resolve({ report });
    await flush();
    expect(cacheReport).toHaveBeenCalledTimes(1);
    expect(cacheReport).toHaveBeenCalledWith(report);
  });

  it('stale generation prevents detached conformance from populating the cache', async () => {
    const cachedGraph = { id: 'cached-graph' };
    const warm = deferred<{ report: { id: string } }>();
    let current = true;
    const cacheGraph = vi.fn();
    const cacheReport = vi.fn();

    const pending = warmBoardAnalyses({
      loadCachedReport: async () => null,
      loadCachedGraph: async () => cachedGraph,
      hasNets: true,
      isCurrentGeneration: () => current,
      cacheReport,
      cacheGraph,
      runWarm: () => warm.promise,
    });
    await expect(pending).resolves.toBe(cachedGraph);
    expect(cacheGraph).toHaveBeenCalledTimes(1);

    // A newer load supersedes this generation while conformance runs.
    current = false;
    warm.resolve({ report: { id: 'stale-report' } });
    await flush();
    expect(cacheReport).not.toHaveBeenCalled();
  });

  it('stale generation prevents awaited connectivity warm from populating caches', async () => {
    const warm = deferred<{ report: { id: string }; graph: { id: string } }>();
    let current = true;
    const cacheGraph = vi.fn();
    const cacheReport = vi.fn();
    const runWarm = vi.fn(() => warm.promise);

    const pending = warmBoardAnalyses({
      loadCachedReport: async () => null,
      loadCachedGraph: async () => null,
      hasNets: true,
      isCurrentGeneration: () => current,
      cacheReport,
      cacheGraph,
      runWarm,
    });
    await flush();
    expect(runWarm).toHaveBeenCalledWith({
      includeConformance: true,
      includeConnectivity: true,
    });

    current = false;
    warm.resolve({ report: { id: 'stale-report' }, graph: { id: 'stale-graph' } });
    await expect(pending).resolves.toBeNull();
    expect(cacheReport).not.toHaveBeenCalled();
    expect(cacheGraph).not.toHaveBeenCalled();
  });

  it('detached conformance failure is swallowed, cached graph still resolves', async () => {
    const cachedGraph = { id: 'cached-graph' };
    const cacheReport = vi.fn();
    const pending = warmBoardAnalyses({
      loadCachedReport: async () => null,
      loadCachedGraph: async () => cachedGraph,
      hasNets: true,
      isCurrentGeneration: () => true,
      cacheReport,
      cacheGraph: vi.fn(),
      runWarm: async () => {
        throw new Error('worker gone');
      },
    });
    await expect(pending).resolves.toBe(cachedGraph);
    await flush();
    expect(cacheReport).not.toHaveBeenCalled();
  });
});
