import { afterEach, describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import {
  buildFarSimplifiedPackageGeometry,
  buildProceduralPackageGeometry,
  clearProceduralCaches,
  getOrBuildProceduralGeometry,
  getProceduralCacheStats,
  resolveModelQuality,
  setProceduralGeometryCacheLimits,
} from '../plugins/models/proceduralPackages';
import {
  AdaptiveQualityController,
  FrameTimeTracker,
  LruCache,
  appendBenchmarkHistory,
  benchmarksToCsv,
  benchmarksToJson,
  buildLoadWaterfall,
  clearGeometryStatsCache,
  compareBenchmark,
  compareBenchmarks,
  estimateGpuMemoryBytes,
  findBenchmarkBaseline,
  formatBytes,
  geometryVertexCount,
  getGeometryStatsCacheStats,
  initialAdaptiveQuality,
  loadBenchmarkHistory,
  loadPersistedQualityPreset,
  parseBenchmarkJson,
  parseQualityPreset,
  recommendDistanceLod,
  recommendRenderPixelRatio,
  runSyntheticBenchmark,
  saveBenchmarkHistory,
  savePersistedQualityPreset,
  summarizeFrameTimes,
  summarizeGeometryStats,
  syntheticPackageSpecs,
  type BenchmarkResult,
  type StorageLike,
} from '../plugins/performance/performance';

function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

function benchmark(overrides: Partial<BenchmarkResult> = {}): BenchmarkResult {
  return {
    componentCount: 801, uniqueSpecs: 11, quality: 'balanced',
    resolveMs: 10, geometryMs: 100, vertices: 10000, triangles: 3333,
    drawCallProxy: 2000, slowestFamilies: [], estimatedGpuBytes: 320000,
    runAtIso: '2026-12-24T00:00:00.000Z', preset: 'auto',
    ...overrides,
  };
}

function vertices(spec: ReturnType<typeof resolvePackageSpec>, quality: 'high' | 'performance'): number {
  const geometry = buildProceduralPackageGeometry(spec, quality);
  return geometry.parts.reduce((sum, part) => {
    const position = (part.geometry as { getAttribute: (n: string) => { count: number } }).getAttribute('position');
    return sum + position.count;
  }, 0);
}

describe('large-board performance', () => {
  it('auto quality preserves high on normal boards and scales down large boards', () => {
    expect(resolveModelQuality('auto', 100)).toBe('high');
    expect(resolveModelQuality('auto', 801)).toBe('balanced');
    expect(resolveModelQuality('auto', 2500)).toBe('performance');
    expect(resolveModelQuality('high', 5000)).toBe('high');
  });

  it('performance LOD reduces large array geometry', () => {
    const spec = resolvePackageSpec({ packageName: 'LGA728CP127_27X27_3', partName: '58039037-006', refDes: 'U16', pinCount: 728 });
    expect(vertices(spec, 'performance')).toBeLessThan(vertices(spec, 'high'));
  });

  it('synthetic benchmarks cover 801/2500/5000 with shared unique geometry', () => {
    for (const count of [801, 2500, 5000]) {
      const specs = syntheticPackageSpecs(count);
      expect(specs).toHaveLength(count);
      const result = runSyntheticBenchmark(count, 'auto');
      expect(result.componentCount).toBe(count);
      expect(result.uniqueSpecs).toBeLessThan(30);
      expect(result.vertices).toBeGreaterThan(0);
      expect(result.drawCallProxy).toBeGreaterThan(count);
    }
  });
});

describe('adaptive auto quality', () => {
  it('preserves High on normal boards without fps, even with one weak signal', () => {
    expect(initialAdaptiveQuality({ componentCount: 200 }).quality).toBe('high');
    expect(initialAdaptiveQuality({ componentCount: 200, hardwareConcurrency: 2 }).quality).toBe('high');
    expect(initialAdaptiveQuality({ componentCount: 200, devicePixelRatio: 3 }).quality).toBe('high');
    expect(initialAdaptiveQuality({ componentCount: 200, fps: 60 }).quality).toBe('high');
  });

  it('downgrades for poor fps and for multiple weak device signals', () => {
    expect(initialAdaptiveQuality({ componentCount: 200, fps: 25 }).quality).toBe('balanced');
    expect(initialAdaptiveQuality({ componentCount: 200, fps: 15 }).quality).toBe('performance');
    expect(initialAdaptiveQuality({ componentCount: 801, fps: 15 }).quality).toBe('performance');
    expect(initialAdaptiveQuality({
      componentCount: 900, hardwareConcurrency: 2, deviceMemoryGb: 2, devicePixelRatio: 3,
    }).quality).toBe('performance');
    // frame p95 is an fps alternative: 50ms p95 = 20fps boundary -> one tier
    expect(initialAdaptiveQuality({ componentCount: 200, frameP95Ms: 40 }).quality).toBe('balanced');
  });

  it('manual override never adapts', () => {
    const controller = new AdaptiveQualityController({ preset: 'high', componentCount: 5000, nowMs: 0 });
    expect(controller.quality).toBe('high');
    for (let i = 1; i <= 10; i++) {
      const update = controller.update({ fps: 5, nowMs: i * 10000 });
      expect(update.changed).toBe(false);
      expect(update.quality).toBe('high');
    }
    expect(controller.setPreset('performance', 200000).quality).toBe('performance');
    expect(controller.update({ fps: 120, nowMs: 300000 }).quality).toBe('performance');
  });

  it('hysteresis: downgrade needs streak + dwell, band holds, upgrade is slower and capped', () => {
    const controller = new AdaptiveQualityController({
      preset: 'auto', componentCount: 900, nowMs: 0,
      downgradeSamples: 3, upgradeSamples: 5, downgradeDwellMs: 4000, upgradeDwellMs: 10000,
    });
    expect(controller.quality).toBe('balanced');
    // Two low samples then recovery: streak resets, no downgrade.
    controller.update({ fps: 20, nowMs: 5000 });
    controller.update({ fps: 20, nowMs: 6000 });
    expect(controller.update({ fps: 40, nowMs: 7000 }).quality).toBe('balanced');
    // Three low samples but inside dwell since construction? lastChange=0, now>=4000 ok.
    controller.update({ fps: 20, nowMs: 8000 });
    controller.update({ fps: 20, nowMs: 9000 });
    const down = controller.update({ fps: 20, nowMs: 10000 });
    expect(down).toMatchObject({ quality: 'performance', changed: true });
    // Immediate high fps cannot upgrade: dwell + longer streak.
    for (let i = 0; i < 5; i++) {
      expect(controller.update({ fps: 90, nowMs: 11000 + i * 1000 }).changed).toBe(false);
    }
    // After upgrade dwell, sustained high fps upgrades one tier only...
    let update = controller.update({ fps: 90, nowMs: 21000 });
    for (let i = 1; i < 5 && !update.changed; i++) {
      update = controller.update({ fps: 90, nowMs: 21000 + i * 1000 });
    }
    expect(update).toMatchObject({ quality: 'balanced', changed: true });
    // ...and never above the ceiling (one above base = high for 801-class? base balanced, ceiling high)
    expect(update.ceilingQuality).toBe('high');
    let now = 40000;
    for (let i = 0; i < 5; i++) update = controller.update({ fps: 90, nowMs: now += 1000 });
    expect(update.quality).toBe('high');
    for (let i = 0; i < 5; i++) update = controller.update({ fps: 90, nowMs: now += 10000 });
    expect(update.quality).toBe('high'); // capped at ceiling
  });

  it('setBoard clamps down to the new base immediately but never upgrades', () => {
    const controller = new AdaptiveQualityController({ preset: 'auto', componentCount: 100, nowMs: 0 });
    expect(controller.quality).toBe('high');
    expect(controller.setBoard(5000, 0, 1000)).toMatchObject({ quality: 'performance', changed: true });
    expect(controller.setBoard(100, 0, 2000).quality).toBe('performance');
  });

  it('persisted preset helpers validate and survive blocked storage', () => {
    const storage = fakeStorage();
    expect(loadPersistedQualityPreset(storage)).toBe('auto');
    expect(savePersistedQualityPreset('balanced', storage)).toBe(true);
    expect(loadPersistedQualityPreset(storage)).toBe('balanced');
    expect(parseQualityPreset('ultra')).toBeNull();
    expect(loadPersistedQualityPreset(fakeStorage({ 'pcb3d-model-quality-preset-v1': 'ultra' }))).toBe('auto');
    const blocked: StorageLike = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(loadPersistedQualityPreset(blocked)).toBe('auto');
    expect(savePersistedQualityPreset('high', blocked)).toBe(false);
    expect(loadPersistedQualityPreset(null)).toBe('auto');
  });

  it('pixel ratio recommendation caps by tier', () => {
    expect(recommendRenderPixelRatio('high', 3)).toBe(1.5);
    expect(recommendRenderPixelRatio('balanced', 3)).toBe(1.5);
    expect(recommendRenderPixelRatio('performance', 3)).toBe(1.25);
    expect(recommendRenderPixelRatio('performance', 1)).toBe(1);
  });
});

describe('LRU geometry cache', () => {
  it('evicts least-recently-used, promotes on get, tracks hit rate', () => {
    const evicted: string[] = [];
    const cache = new LruCache<number>({ maxEntries: 3, onEvict: (_v, key) => evicted.push(key) });
    cache.set('a', 1); cache.set('b', 2); cache.set('c', 3);
    expect(cache.get('a')).toBe(1); // a now MRU
    expect(cache.get('missing')).toBeUndefined();
    cache.set('d', 4); // evicts b (LRU)
    expect(evicted).toEqual(['b']);
    expect(cache.keys()).toEqual(['c', 'a', 'd']);
    const stats = cache.stats();
    expect(stats).toMatchObject({ size: 3, maxEntries: 3, hits: 1, misses: 1, evictions: 1 });
    expect(stats.hitRate).toBeCloseTo(0.5);
    expect(cache.peek('c')).toBe(3);
    expect(cache.stats().hits).toBe(1); // peek does not count/promote
  });

  it('enforces byte budget and bypasses oversize entries', () => {
    const cache = new LruCache<number>({ maxEntries: 100, maxBytes: 100, sizeOf: (v) => v });
    expect(cache.set('a', 60)).toBe(true);
    expect(cache.set('b', 60)).toBe(true); // evicts a to fit
    expect(cache.has('a')).toBe(false);
    expect(cache.stats().estimatedBytes).toBe(60);
    expect(cache.set('huge', 101)).toBe(false);
    expect(cache.has('huge')).toBe(false);
    expect(cache.stats()).toMatchObject({ bypassed: 1, evictions: 1 });
    cache.setLimits({ maxBytes: 10 });
    expect(cache.stats().size).toBe(0);
  });

  it('procedural geometry cache clones on hit and evicts under a small cap', () => {
    clearProceduralCaches(true);
    setProceduralGeometryCacheLimits({ maxEntries: 2, maxBytes: null });
    try {
      const specs = ['RESC1106X84N', 'CAPC1005X60N', 'RESC2013X84N'].map((packageName, i) =>
        resolvePackageSpec({ packageName, partName: 'X', refDes: `R${i}`, pinCount: 2 }));
      const first = getOrBuildProceduralGeometry(specs[0], 'high');
      // Disposing the handed-out clone must not break the cached template.
      for (const part of first.parts) (part.geometry as { dispose: () => void }).dispose();
      const second = getOrBuildProceduralGeometry(specs[0], 'high');
      expect(second.parts.length).toBeGreaterThan(0);
      expect(second.parts[0].geometry).not.toBe(first.parts[0].geometry);
      getOrBuildProceduralGeometry(specs[1], 'high');
      getOrBuildProceduralGeometry(specs[2], 'high'); // evicts LRU (specs[0] or [1])
      const stats = getProceduralCacheStats().geometry;
      expect(stats.size).toBeLessThanOrEqual(2);
      expect(stats.hits).toBeGreaterThanOrEqual(1);
      expect(stats.evictions).toBeGreaterThanOrEqual(1);
      expect(stats.estimatedBytes).toBeGreaterThan(0);
      expect(stats.hitRate).toBeGreaterThan(0);
    } finally {
      setProceduralGeometryCacheLimits({ maxEntries: 256, maxBytes: 64 * 1024 * 1024 });
      clearProceduralCaches(true);
    }
  });

  it('geometry stats cache hits on recompute and benchmarks bypass it', () => {
    clearGeometryStatsCache(true);
    const spec = resolvePackageSpec({ packageName: 'RESC1106X84N', partName: 'RM0402', refDes: 'R1', pinCount: 2 });
    expect(geometryVertexCount(spec, 'high').cached).toBe(false);
    expect(geometryVertexCount(spec, 'high').cached).toBe(true);
    expect(getGeometryStatsCacheStats()).toMatchObject({ hits: 1, misses: 1 });
    expect(geometryVertexCount(spec, 'high', { useCache: false }).cached).toBe(false);
  });
});

describe('stats, waterfall, frame times', () => {
  it('per-family table sums to totals with GPU estimate and shares', () => {
    const specs = syntheticPackageSpecs(801);
    const stats = summarizeGeometryStats(specs, 'balanced', { useCache: false });
    expect(stats.families.length).toBeGreaterThan(3);
    expect(stats.families.reduce((sum, f) => sum + f.vertices, 0)).toBe(stats.vertices);
    expect(stats.families.reduce((sum, f) => sum + f.triangles, 0)).toBeLessThanOrEqual(stats.triangles + stats.families.length);
    expect(stats.families.reduce((sum, f) => sum + f.vertexSharePct, 0)).toBeCloseTo(100, 0);
    expect(stats.estimatedGpuBytes).toBeGreaterThan(stats.vertices * 32);
    expect(stats.families[0].vertices).toBeGreaterThanOrEqual(stats.families[1].vertices);
    expect(estimateGpuMemoryBytes({ vertices: 1000, parts: 2 })).toBe(1000 * 32 + 2048);
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(null)).toBe('—');
  });

  it('load waterfall sequences stages, fills other, keeps missing rows', () => {
    const { rows, totalMs } = buildLoadWaterfall({
      parseMs: 100, conversionMs: 50, modelResolutionMs: null, totalMs: 200,
    });
    expect(totalMs).toBe(200);
    expect(rows.map((r) => r.id)).toEqual(['parse', 'conversion', 'model-resolution', 'other']);
    expect(rows[0]).toMatchObject({ startMs: 0, endMs: 100, sharePct: 50 });
    expect(rows[2].missing).toBe(true);
    expect(rows[3].ms).toBe(50);
    expect(buildLoadWaterfall({ parseMs: null, conversionMs: null, modelResolutionMs: null, totalMs: null }).totalMs).toBe(0);
  });

  it('frame summary computes p95, long tasks and jank', () => {
    const samples = [...Array(95).fill(16), ...Array(5).fill(80)];
    const summary = summarizeFrameTimes(samples);
    expect(summary.count).toBe(100);
    expect(summary.p50Ms).toBe(16);
    expect(summary.p95Ms).toBeGreaterThan(16);
    expect(summary.longTaskCount).toBe(5);
    expect(summary.jankCount).toBe(5);
    expect(summary.longTaskExcessMs).toBe(150);
    const tracker = new FrameTimeTracker(3);
    [10, 20, 30, 40].forEach((ms) => tracker.push(ms));
    expect(tracker.size).toBe(3);
    expect(tracker.summary().maxMs).toBe(40);
    expect(summarizeFrameTimes([]).fps).toBe(0);
  });
});

describe('benchmark export, history, regression', () => {
  it('JSON round-trips and CSV has header + rows', () => {
    const results = [benchmark(), benchmark({ componentCount: 2500, quality: 'performance' })];
    const parsed = parseBenchmarkJson(benchmarksToJson(results, { exportedAtIso: '2026-12-24T00:00:00.000Z' }));
    expect(parsed).toHaveLength(2);
    expect(parsed[1].quality).toBe('performance');
    expect(parseBenchmarkJson(JSON.stringify(results))).toHaveLength(2);
    expect(() => parseBenchmarkJson('{"nope":true}')).toThrow();
    const csv = benchmarksToCsv(results);
    expect(csv.split('\n')[0]).toContain('componentCount');
    expect(csv).toContain('801');
    expect(csv.trim().split('\n')).toHaveLength(3);
  });

  it('history appends capped, persists, and finds same-count/quality baseline', () => {
    let history: BenchmarkResult[] = [];
    for (let i = 0; i < 35; i++) history = appendBenchmarkHistory(history, benchmark({ geometryMs: 100 + i }), 30);
    expect(history).toHaveLength(30);
    expect(history[29].geometryMs).toBe(134);
    const storage = fakeStorage();
    expect(saveBenchmarkHistory(history, storage)).toBe(true);
    expect(loadBenchmarkHistory(storage)).toHaveLength(30);
    expect(loadBenchmarkHistory(fakeStorage({ 'pcb3d-benchmark-history-v1': 'junk' }))).toEqual([]);
    const current = benchmark({ geometryMs: 200 });
    expect(findBenchmarkBaseline(history, current)?.geometryMs).toBe(134);
    expect(findBenchmarkBaseline(history, benchmark({ componentCount: 5000 }))).toBeNull();
  });

  it('regression thresholds: warn/fail/improvement with timing noise floor', () => {
    const baseline = benchmark();
    expect(compareBenchmark(benchmark({ geometryMs: 101 }), baseline).status).toBe('ok'); // 1ms noise
    expect(compareBenchmark(benchmark({ geometryMs: 115 }), baseline).status).toBe('warn');
    expect(compareBenchmark(benchmark({ geometryMs: 130 }), baseline).status).toBe('regression');
    expect(compareBenchmark(benchmark({ vertices: 8000 }), baseline).status).toBe('improvement');
    expect(compareBenchmark(benchmark(), null).status).toBe('no-baseline');
    const custom = compareBenchmark(benchmark({ geometryMs: 115 }), baseline, { warnPct: 20, failPct: 40 });
    expect(custom.status).toBe('ok');
    const batch = compareBenchmarks([benchmark({ geometryMs: 130 })], [baseline]);
    expect(batch[0].metrics.find((m) => m.metric === 'geometryMs')?.deltaPct).toBeCloseTo(30);
  });
});

describe('distance LOD', () => {
  it('High is always exact; far huge arrays simplify; zoom-in is exact', () => {
    expect(recommendDistanceLod({
      resolvedQuality: 'high', componentCount: 5000, pinCount: 728, projectedSizePx: 10,
    }).lod).toBe('exact');
    expect(recommendDistanceLod({
      resolvedQuality: 'performance', componentCount: 5000, pinCount: 728, family: 'lga', projectedSizePx: 30,
    })).toMatchObject({ lod: 'far-simplified', buildQuality: 'far', renderingOnly: true });
    expect(recommendDistanceLod({
      resolvedQuality: 'balanced', componentCount: 900, pinCount: 14, projectedSizePx: 300,
    }).lod).toBe('exact');
    expect(recommendDistanceLod({
      resolvedQuality: 'balanced', componentCount: 900, cameraDistanceMm: 600, boardDiagonalMm: 200,
    }).lod).toBe('performance');
    expect(recommendDistanceLod({ resolvedQuality: 'balanced', componentCount: 900 }).lod).toBe('balanced');
  });

  it('far-simplified huge array keeps body extent with far fewer vertices', () => {
    const spec = resolvePackageSpec({ packageName: 'LGA728CP127_27X27_3', partName: '58039037-006', refDes: 'U16', pinCount: 728 });
    const far = buildFarSimplifiedPackageGeometry(spec);
    const farVertices = far.parts.reduce((sum, part) => {
      const position = (part.geometry as { getAttribute: (n: string) => { count: number } }).getAttribute('position');
      return sum + position.count;
    }, 0);
    expect(farVertices).toBeLessThan(vertices(spec, 'performance') / 4);
    const body = far.parts[0].geometry as unknown as {
      computeBoundingBox: () => void;
      boundingBox: { min: { x: number; z: number }; max: { x: number; z: number } };
    };
    body.computeBoundingBox();
    expect((body.boundingBox.max.x - body.boundingBox.min.x) * 1000).toBeCloseTo(spec.bodyXmm, 0);
    expect((body.boundingBox.max.z - body.boundingBox.min.z) * 1000).toBeCloseTo(spec.bodyYmm, 0);
  });
});

afterEach(() => {
  clearProceduralCaches(true);
  clearGeometryStatsCache(true);
});
