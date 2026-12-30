import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import {
  ALL_DRC_RULES,
  clearDrcIndexCache,
  createDrcContext,
  DRC_PRESETS,
  DRC_RULES,
  DrcCancelledError,
  runDrcChecks,
  runDrcChecksAsync,
  selectActiveDrcRules,
  type DrcProgressEvent,
} from '../plugins/drc/drcEngine';
import { createDrcWorkerHandler } from '../plugins/drc/drc.worker';
import {
  buildSyntheticAllRulesFixture,
  deriveInputsFromGeometry,
  DRC_GOLDEN_FIXTURES,
  type DrcGoldenFile,
} from './drcGoldenCapture';

const goldenPath = path.resolve(__dirname, 'fixtures/drc-golden-snapshots.json');
const goldenFile = JSON.parse(fs.readFileSync(goldenPath, 'utf8')) as DrcGoldenFile;
const golden = goldenFile.fixtures;
const studioRoot = path.resolve(__dirname, '../..');

async function waitForResponse<T>(
  responses: readonly T[],
  predicate: (r: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const hit = responses.find(predicate);
    if (hit) return hit;
    if (Date.now() > deadline) throw new Error('timed out waiting for worker response');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function loadFixture(relPath: string) {
  const xml = fs.readFileSync(path.join(studioRoot, relPath), 'utf8');
  const geom = parseIpc2581Geometry(xml);
  const { bomRows, nets, pins } = deriveInputsFromGeometry(geom);
  return { geom, bomRows, nets, pins };
}

describe('DRC rule modules golden snapshots (exact stored order and IDs)', () => {
  it('registers every rule in ALL_DRC_RULES exactly once with declared indexes', () => {
    const ruleIds = DRC_RULES.map((r) => r.id).sort();
    const allIds = ALL_DRC_RULES.map((r) => r.id).sort();
    expect(ruleIds).toEqual(allIds);
    for (const rule of DRC_RULES) {
      expect(typeof rule.run).toBe('function');
      expect(Array.isArray(rule.requiredIndexes)).toBe(true);
    }
  });

  for (const fx of DRC_GOLDEN_FIXTURES) {
    it(`reproduces golden violations exactly (order + IDs) for ${fx.id}`, () => {
      const { geom, bomRows, nets, pins } = loadFixture(fx.relPath);
      const report = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
      const expected = golden[fx.id];
      expect(report.errorCount).toBe(expected.errorCount);
      expect(report.warningCount).toBe(expected.warningCount);
      expect(report.truncated).toBe(expected.truncated);
      const actualJson = JSON.stringify(report.violations);
      expect(actualJson).toBe(expected.violationsJson);
      expect(Object.keys(report.ruleTimingsMs ?? {}).length).toBe(DRC_RULES.length);
    }, 30_000);
  }

  it('synthetic all-rules fixture triggers every rule in stored violations', () => {
    const { geom, bomRows, nets, pins } = buildSyntheticAllRulesFixture();
    const report = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    const expected = golden['synthetic-all-rules'];
    expect(report.errorCount).toBe(expected.errorCount);
    expect(report.warningCount).toBe(expected.warningCount);
    expect(JSON.stringify(report.violations)).toBe(expected.violationsJson);
    expect(new Set(report.violations.map((v) => v.rule))).toEqual(
      new Set(ALL_DRC_RULES.map((r) => r.id)),
    );
  });

  it('golden corpus covers every rule across fixtures', () => {
    const covered = new Set<string>();
    for (const entry of Object.values(golden)) {
      for (const v of JSON.parse(entry.violationsJson) as Array<{ rule: string }>) covered.add(v.rule);
    }
    expect(covered).toEqual(new Set(ALL_DRC_RULES.map((r) => r.id)));
    expect(goldenFile.schemaVersion).toBe(2);
    expect(goldenFile.generatedBy).toContain('capture-drc-golden');
  });
});

describe('DrcContext lazy shared spatial indexes, filtering, progress, and cancellation', () => {
  it('builds zero spatial indexes when only non-spatial rules are enabled', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[2].relPath);
    const ctx = createDrcContext(geom, bomRows, nets, pins, {
      ...DRC_PRESETS.standard.config,
      enabledRules: ['annular-ring', 'trace-width', 'single-pin-net', 'unrouted-net'],
    });
    const active = selectActiveDrcRules({
      enabledRules: ['annular-ring', 'trace-width', 'single-pin-net', 'unrouted-net'],
    });
    for (const r of active) for (const _finding of r.run(ctx)) { /* consume stream */ }
    expect(ctx.getIndexBuildStats().builtIndexes).toEqual([]);
  });

  it('reuses a single holes R-tree across hole-clearance and thermal-relief', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[4].relPath);
    const ctx = createDrcContext(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    const holeRules = selectActiveDrcRules({ enabledRules: ['hole-clearance', 'thermal-relief'] });
    for (const r of holeRules) for (const _finding of r.run(ctx)) { /* consume stream */ }
    const { builtIndexes } = ctx.getIndexBuildStats();
    expect(builtIndexes.filter((id) => id === 'holes')).toHaveLength(1);
    expect(builtIndexes).toContain('planeSolids');
  });

  it('emits per-rule progress and respects enabledRules / disabledRules', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[0].relPath);
    const events: DrcProgressEvent[] = [];
    const report = runDrcChecks(
      geom,
      bomRows,
      nets,
      pins,
      {
        ...DRC_PRESETS.standard.config,
        enabledRules: ['annular-ring', 'trace-width', 'edge-clearance'],
        disabledRules: ['trace-width'],
      },
      { onProgress: (p) => events.push(p) },
    );
    expect(events.map((e) => `${e.phase}:${e.currentRule}`)).toEqual([
      'starting:annular-ring',
      'completed:annular-ring',
      'starting:edge-clearance',
      'completed:edge-clearance',
    ]);
    expect(events.map((e) => e.completedRules)).toEqual([0, 1, 1, 2]);
    expect(events.every((e) => e.totalRules === 2)).toBe(true);
    expect(Object.keys(report.ruleTimingsMs ?? {})).toEqual(['annular-ring', 'edge-clearance']);
  });

  it('cancels cooperatively between rules and inside hot loops', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[5].relPath);
    let checks = 0;
    expect(() =>
      runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config, {
        cancelCheckInterval: 10,
        isCancelled: () => ++checks >= 3,
      }),
    ).toThrow(DrcCancelledError);
  });

  it('supports async rule-stepped execution and cancellation', async () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[2].relPath);
    const seen: string[] = [];
    const report = await runDrcChecksAsync(
      geom,
      bomRows,
      nets,
      pins,
      DRC_PRESETS.standard.config,
      { onProgress: (p) => { if (p.phase === 'completed') seen.push(p.currentRule); } },
    );
    expect(seen).toHaveLength(DRC_RULES.length);
    expect(report.errorCount).toBe(golden['ldo-pcb'].errorCount);

    let cancel = false;
    await expect(
      runDrcChecksAsync(geom, bomRows, nets, pins, DRC_PRESETS.standard.config, {
        onProgress: (p) => {
          if (p.phase === 'completed' && p.completedRules >= 2) cancel = true;
        },
        isCancelled: () => cancel,
      }),
    ).rejects.toThrow(DrcCancelledError);
  });
});

describe('DRC streaming caps, timing attribution, and worker bookkeeping', () => {
  it('streams findings through caps with exact counts and first-stored IDs', () => {
    const traces = Array.from({ length: 5000 }, (_, i) => ({
      layerName: 'TOP',
      net: 'N',
      x1: i % 100,
      y1: Math.floor(i / 100),
      x2: (i % 100) + 0.5,
      y2: Math.floor(i / 100),
      widthMm: 0.1,
      lengthMm: 0.5,
      isArc: false,
    }));
    const geom = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP'],
      layerSides: { TOP: 'TOP' },
      profileOutline: [
        { x: -10, y: -10 },
        { x: 200, y: -10 },
        { x: 200, y: 200 },
        { x: -10, y: 200 },
      ],
      boardBoundsMm: { minX: -10, minY: -10, maxX: 200, maxY: 200 },
      traces,
      pads: [],
      holes: [],
      components: [],
      netPins: {},
    } as Parameters<typeof runDrcChecks>[0];
    const report = runDrcChecks(geom, [], [], [], {
      ...DRC_PRESETS.standard.config,
      enabledRules: ['trace-width'],
    });
    expect(report.warningCount).toBe(5000);
    expect(report.violations).toHaveLength(60);
    expect(report.violations[0].id).toBe('drc-1');
    expect(report.violations[59].id).toBe('drc-60');
    expect(report.truncated).toBe(true);
  });

  it('attributes index builds and shared clearance scan outside rule timings', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[4].relPath);
    const report = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(report.indexTimingsMs?.copperByLayer).toBeGreaterThanOrEqual(0);
    expect(report.sharedTimingsMs?.clearance).toBeGreaterThan(0);
    for (const ms of Object.values(report.ruleTimingsMs ?? {})) {
      expect(Number.isFinite(ms)).toBe(true);
      expect(ms).toBeGreaterThanOrEqual(0);
    }
    // requiredIndexes are actually ensured by the engine, not just declared.
    const ctx = createDrcContext(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    ctx.ensureIndexes(['holes']);
    expect(ctx.getIndexBuildStats().builtIndexes).toEqual(['holes']);
  });

  it('worker handler ignores idle cancels and cleans up after cancel/result', async () => {
    const responses: Array<{ type?: string }> = [];
    const handler = createDrcWorkerHandler((msg) => responses.push(msg));
    handler.handle({ type: 'cancel', id: 999 });
    expect(handler.activeCount()).toBe(0);
    expect(handler.cancelledCount()).toBe(0);

    const { geom, bomRows, nets, pins } = buildSyntheticAllRulesFixture();
    handler.handle({ type: 'run', id: 1, geometry: geom, bomRows, nets, pins, config: DRC_PRESETS.standard.config });
    handler.handle({ type: 'cancel', id: 1 });
    await waitForResponse(responses, (r) => r.type === 'cancelled');
    expect(handler.activeCount()).toBe(0);
    expect(handler.cancelledCount()).toBe(0);

    handler.handle({ type: 'run', id: 2, geometry: geom, bomRows, nets, pins, config: DRC_PRESETS.standard.config });
    await waitForResponse(responses, (r) => r.type === 'result');
    expect(handler.activeCount()).toBe(0);
    expect(handler.cancelledCount()).toBe(0);
  });

  it('reuses cached spatial indexes across configs, invalidates on mutation, and honors clearDrcIndexCache', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[4].relPath);
    clearDrcIndexCache(geom);

    const cold = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(cold.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);

    // Repeat run with a different rule preset reuses geometry indexes (0 ms rebuild).
    const warmAdv = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.advanced.config);
    expect(warmAdv.indexTimingsMs?.copperByLayer).toBe(0);
    expect(warmAdv.indexTimingsMs?.holes).toBe(0);
    expect(warmAdv.indexTimingsMs?.components).toBe(0);

    // Exact parity against a freshly rebuilt advanced run.
    clearDrcIndexCache(geom);
    const coldAdv = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.advanced.config);
    expect(coldAdv.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);
    expect(JSON.stringify(warmAdv.violations)).toBe(JSON.stringify(coldAdv.violations));

    // clearDrcIndexCache() with no argument clears all entries.
    clearDrcIndexCache();
    const afterClearAll = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(afterClearAll.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);

    // Mutating array length invalidates the cached slot automatically.
    const saved = geom.traces.pop()!;
    const afterLenChange = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(afterLenChange.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);
    geom.traces.push(saved);

    // Restoring original length also invalidates, then next run hits cache.
    const rebuiltAfterRestore = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(rebuiltAfterRestore.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);

    // Same-length in-place swap of the first element ref also invalidates.
    const warmAgain = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(warmAgain.indexTimingsMs?.copperByLayer).toBe(0);
    const origFirst = geom.traces[0];
    geom.traces[0] = { ...origFirst, widthMm: origFirst.widthMm + 0.05 };
    const afterSwap = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    expect(afterSwap.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);
    geom.traces[0] = origFirst;

    // BOM identity change (same refDes, new ids) invalidates the component
    // index, whose entries embed bom ids.
    runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    const renamedBom = bomRows.map((b) => ({ ...b, id: `${b.id}-v2` }));
    const afterBomChange = runDrcChecks(geom, renamedBom, nets, pins, DRC_PRESETS.standard.config);
    expect(afterBomChange.indexTimingsMs?.components).toBeGreaterThan(0);
    // Re-cloned but identical BOM still hits (worker structured-clone path).
    const reclonedBom = renamedBom.map((b) => ({ ...b }));
    const afterReclone = runDrcChecks(geom, reclonedBom, nets, pins, DRC_PRESETS.standard.config);
    expect(afterReclone.indexTimingsMs?.components).toBe(0);

    // Packages participate in the signature (component boxes derive from them).
    if (geom.packages.length > 0) {
      const origPkg = geom.packages[0];
      geom.packages[0] = { ...origPkg };
      const afterPkgSwap = runDrcChecks(geom, reclonedBom, nets, pins, DRC_PRESETS.standard.config);
      expect(afterPkgSwap.indexTimingsMs?.components).toBeGreaterThan(0);
      geom.packages[0] = origPkg;
    }
  });

  it('keeps out-of-range numeric layer names unmapped instead of top/bot fallback', () => {
    const mkTrace = (layerName: string, net: string, y: number) => ({
      layerName, net, x1: 0, y1: y, x2: 5, y2: y, widthMm: 0.2, lengthMm: 5, isArc: false,
    });
    const geom = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP', 'BOT'],
      layerSides: { TOP: 'TOP', BOT: 'BOTTOM' },
      profileOutline: [
        { x: -10, y: -10 }, { x: 20, y: -10 }, { x: 20, y: 20 }, { x: -10, y: 20 },
      ],
      boardBoundsMm: { minX: -10, minY: -10, maxX: 20, maxY: 20 },
      traces: [
        mkTrace('top_layer_99', 'A', 0),
        mkTrace('bot_pads_99', 'B', 2),
        mkTrace('layer_99', 'C', 4),
        mkTrace('top_copper', 'D', 6),
        mkTrace('bottom_copper', 'E', 8),
        mkTrace('top_layer_1', 'F', 10),
      ],
      pads: [],
      holes: [],
      components: [],
      packages: [],
      netPins: {},
    } as Parameters<typeof runDrcChecks>[0];
    const ctx = createDrcContext(geom, [], [], [], DRC_PRESETS.standard.config);
    const keys = [...ctx.getCopperLayerData().itemsByLayer.keys()].sort();
    expect(keys).toEqual(['L0', 'L1', 'N:bot_pads_99', 'N:layer_99', 'N:top_layer_99']);
  });

  it('worker handler caches keyed geometry across repeat runs and rejects unknown boardKey without geometry', async () => {
    const responses: Array<{ id?: number; type?: string; error?: string; code?: string; report?: { indexTimingsMs?: Record<string, number>; errorCount: number } }> = [];
    const handler = createDrcWorkerHandler((msg) => responses.push(msg));

    // Unknown boardKey without geometry fails explicitly instead of running empty DRC.
    handler.handle({ type: 'run', id: 1, boardKey: 7, bomRows: [], nets: [], pins: [], config: DRC_PRESETS.standard.config });
    expect(responses[0]).toMatchObject({ id: 1, type: 'error' });

    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[4].relPath);
    clearDrcIndexCache(geom);
    handler.handle({ type: 'run', id: 2, boardKey: 7, geometry: geom, bomRows, nets, pins, config: DRC_PRESETS.standard.config });
    const first = await waitForResponse(responses, (r) => r.id === 2 && r.type === 'result');
    expect(first?.report?.indexTimingsMs?.copperByLayer).toBeGreaterThan(0);

    // Repeat run omits geometry and reuses both cached geometry and WeakMap indexes.
    handler.handle({ type: 'run', id: 3, boardKey: 7, bomRows, nets, pins, config: DRC_PRESETS.advanced.config });
    const second = await waitForResponse(responses, (r) => r.id === 3 && r.type === 'result');
    expect(second?.report?.indexTimingsMs?.copperByLayer).toBe(0);

    // Release drops retained geometry: same boardKey now misses explicitly
    // with the machine-readable code the host uses to resend geometry once.
    handler.handle({ type: 'release' });
    expect(handler.cachedBoardKey()).toBeNull();
    handler.handle({ type: 'run', id: 4, boardKey: 7, bomRows, nets, pins, config: DRC_PRESETS.standard.config });
    const missed = responses.find((r) => r.id === 4);
    expect(missed).toMatchObject({ type: 'error', code: 'missing-geometry' });
  });
});

describe('DRC worker host recovery wiring (useAnalysisWorkers)', () => {
  it('resends geometry once on missing-geometry, idle-releases, and clears cache on board swap', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../hooks/useAnalysisWorkers.ts'),
      'utf8',
    );
    expect(src).toContain("res.code === 'missing-geometry'");
    expect(src).toContain('retriedMissingGeometry');
    expect(src).toContain('drcWorkerBoardKeyRef.current = null');
    expect(src).toContain('DRC_WORKER_IDLE_RELEASE_MS = 60_000');
    expect(src).toContain('idleTimeoutMs: DRC_WORKER_IDLE_RELEASE_MS');
    // Board-swap subscription + before-load clear are the production
    // callers of the index-cache eviction.
    expect(src).toContain('useViewerStore.subscribe');
    expect(src).toContain('drcIndexCacheRegistry.clear(prev.ipcGeometry)');
    expect(src).toContain('drcIndexCacheRegistry.clear(outgoing)');
  });
});

describe('DRC big-board benchmark (testcase10-RevC-Full.xml, informational)', () => {
  // No absolute-ms assertion: author-machine baselines fail on slower/faster
  // runners. Regression gating is the same-runner perf budget
  // (scripts/bench-pcb3d.mjs --compare-to); this only logs a local median.
  it('logs a warmed median and exact counts', () => {
    const { geom, bomRows, nets, pins } = loadFixture(DRC_GOLDEN_FIXTURES[5].relPath);
    runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config); // warmup
    const samples: number[] = [];
    let lastReport = null;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      lastReport = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
      samples.push(Number((performance.now() - t0).toFixed(2)));
    }
    const medianMs = [...samples].sort((a, b) => a - b)[1];
    console.log(
      `[DRC bench testcase10] runs=${JSON.stringify(samples)} median=${medianMs}ms indexes=${JSON.stringify(lastReport!.indexTimingsMs)} shared=${JSON.stringify(lastReport!.sharedTimingsMs)} rules=${JSON.stringify(lastReport!.ruleTimingsMs)}`,
    );
    expect(Number.isFinite(medianMs)).toBe(true);
    expect(medianMs).toBeGreaterThan(0);
    expect(lastReport!.errorCount).toBe(golden['testcase10'].errorCount);
    expect(lastReport!.warningCount).toBe(golden['testcase10'].warningCount);
    expect(lastReport!.violations.length).toBeLessThanOrEqual(DRC_PRESETS.standard.config.maxViolations);
  }, 60_000);
});
