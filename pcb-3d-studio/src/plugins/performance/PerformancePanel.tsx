import { useEffect, useMemo, useRef, useState } from 'react';
import type { PackageSpec } from '../models/packageSpec';
import {
  getProceduralCacheStats,
  resolveModelQuality,
  type ModelQualityPreset,
  type ResolvedModelQuality,
} from '../models/proceduralPackages';
import {
  AdaptiveQualityController,
  FrameTimeTracker,
  appendBenchmarkHistory,
  benchmarksToCsv,
  benchmarksToJson,
  buildLoadWaterfall,
  compareBenchmark,
  findBenchmarkBaseline,
  formatBytes,
  getGeometryStatsCacheStats,
  initialAdaptiveQuality,
  loadBenchmarkHistory,
  observeLongTasks,
  readDeviceSignals,
  recommendRenderPixelRatio,
  runSyntheticBenchmark,
  saveBenchmarkHistory,
  savePersistedQualityPreset,
  summarizeGeometryStats,
  usedJsHeapMb,
  type BenchmarkComparison,
  type BenchmarkResult,
  type FrameTimeSummary,
  type LoadTimings,
} from './performance';

export interface PerformancePanelProps {
  componentCount: number;
  specs: readonly PackageSpec[];
  qualityPreset: ModelQualityPreset;
  timings: LoadTimings;
  onQualityPreset: (preset: ModelQualityPreset) => void;
  onToast: (msg: string) => void;
  /**
   * Optional: coordinator wiring for adaptive Auto. When provided and the
   * preset is 'auto', called whenever the hysteresis controller changes tier.
   * Manual presets never trigger it.
   */
  onAdaptiveQuality?: (quality: ResolvedModelQuality, reason: string) => void;
}

function downloadText(filename: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PerformancePanel({ componentCount, specs, qualityPreset, timings, onQualityPreset, onToast, onAdaptiveQuality }: PerformancePanelProps) {
  const [fps, setFps] = useState<number | null>(null);
  const [frameSummary, setFrameSummary] = useState<FrameTimeSummary | null>(null);
  const [longTaskCount, setLongTaskCount] = useState(0);
  const [benchmarks, setBenchmarks] = useState<Array<{ result: BenchmarkResult; comparison: BenchmarkComparison | null }>>([]);
  const [history, setHistory] = useState<BenchmarkResult[]>(() => loadBenchmarkHistory());
  const [statsVersion, setStatsVersion] = useState(0);
  const framesRef = useRef(0);
  const trackerRef = useRef(new FrameTimeTracker(600));
  const adaptiveRef = useRef<AdaptiveQualityController | null>(null);
  const onAdaptiveRef = useRef(onAdaptiveQuality);
  onAdaptiveRef.current = onAdaptiveQuality;

  const uniqueSpecs = useMemo(
    () => new Set(specs.map((s) => `${s.family}:${s.code}:${s.pinCount}`)).size,
    [specs],
  );
  const device = useMemo(() => readDeviceSignals(componentCount, uniqueSpecs), [componentCount, uniqueSpecs]);
  const adaptiveDecision = useMemo(
    () => initialAdaptiveQuality({ ...device, fps }),
    [device, fps],
  );
  const quality = resolveModelQuality(qualityPreset, componentCount, uniqueSpecs);
  const stats = useMemo(() => {
    void statsVersion;
    return specs.length ? summarizeGeometryStats(specs, quality) : null;
  }, [specs, quality, statsVersion]);
  const heapMb = usedJsHeapMb();
  const waterfall = useMemo(() => buildLoadWaterfall(timings), [timings]);
  const cacheStats = getProceduralCacheStats();
  const statsCache = getGeometryStatsCacheStats();

  useEffect(() => {
    if (!adaptiveRef.current) {
      adaptiveRef.current = new AdaptiveQualityController({
        preset: qualityPreset,
        componentCount,
        uniqueSpecs,
        device,
        nowMs: performance.now(),
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    adaptiveRef.current?.setPreset(qualityPreset, performance.now());
  }, [qualityPreset]);

  useEffect(() => {
    adaptiveRef.current?.setBoard(componentCount, uniqueSpecs, performance.now());
  }, [componentCount, uniqueSpecs]);

  useEffect(() => {
    const disconnect = observeLongTasks(() => setLongTaskCount((count) => count + 1));
    return () => disconnect?.();
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastFrame = last;
    const resetClock = () => {
      const now = performance.now();
      last = now;
      lastFrame = now;
      framesRef.current = 0;
    };
    const onVisibilityChange = () => {
      if (!document.hidden) resetClock();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const tick = (now: number) => {
      const dt = now - lastFrame;
      lastFrame = now;
      if (dt > 0 && dt <= 250) {
        framesRef.current++;
        trackerRef.current.push(dt);
      } else if (dt > 250) {
        framesRef.current = 0;
        last = now;
      }
      if (now - last >= 1000 && framesRef.current > 0) {
        const measuredFps = Math.round((framesRef.current * 1000) / (now - last));
        setFps(measuredFps);
        const summary = trackerRef.current.summary();
        setFrameSummary(summary);
        const update = adaptiveRef.current?.update({
          fps: measuredFps,
          frameP95Ms: summary.count ? summary.p95Ms : null,
          nowMs: now,
        });
        if (update?.changed) onAdaptiveRef.current?.(update.quality, update.reason);
        framesRef.current = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const runBenchmark = (count: number) => {
    const result = runSyntheticBenchmark(count, qualityPreset);
    const baseline = findBenchmarkBaseline(history, result);
    const comparison = compareBenchmark(result, baseline);
    const nextHistory = appendBenchmarkHistory(history, result);
    setHistory(nextHistory);
    saveBenchmarkHistory(nextHistory);
    setBenchmarks((prev) => [{ result, comparison: baseline ? comparison : null }, ...prev.filter((b) => b.result.componentCount !== count)]);
    onToast(
      `Synthetic ${count}-component benchmark: ${result.vertices.toLocaleString()} unique vertices at ${result.quality}` +
      (baseline ? ` (${comparison.status} vs previous run).` : '.'),
    );
  };
  const fmtMs = (value: number | null) => value == null ? '—' : `${value.toFixed(1)} ms`;
  const exportable = benchmarks.length ? benchmarks.map((b) => b.result) : history.slice(-3);

  return (
    <div id="performancePanel" className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="font-semibold text-slate-100">Large-Board Performance &amp; Visual Quality</div>
        <label className="block text-slate-300">Quality preset
          <select
            id="modelQualityPreset"
            value={qualityPreset}
            onChange={(e) => {
              const preset = e.target.value as ModelQualityPreset;
              savePersistedQualityPreset(preset);
              onQualityPreset(preset);
            }}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5"
          >
            <option value="auto">Auto (adaptive: board size + device + FPS hysteresis)</option>
            <option value="high">High — exact leads/balls/columns</option>
            <option value="balanced">Balanced — reduced segments, capped array detail</option>
            <option value="performance">Performance — aggressive LOD for large boards</option>
          </select>
        </label>
        <div id="performanceSummary" className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300">
          <span>Resolved quality: {quality}</span><span>FPS: {fps ?? '—'}</span>
          <span>Adaptive Auto: {adaptiveDecision.quality} (base {adaptiveDecision.baseQuality})</span>
          <span>Frame p95: {frameSummary?.count ? `${frameSummary.p95Ms.toFixed(1)} ms` : '—'}</span>
          <span>Long tasks: {longTaskCount} obs · {frameSummary?.longTaskCount ?? 0} frames &gt;50ms</span>
          <span>Jank frames: {frameSummary?.jankCount ?? 0}</span>
          <span>Components: {componentCount}</span><span>Unique specs: {stats?.uniqueSpecs ?? 0}</span>
          <span>Unique vertices: {stats?.vertices.toLocaleString() ?? 0}</span>
          <span>Unique triangles: {stats?.triangles.toLocaleString() ?? 0}</span>
          <span>Draw-call proxy: {stats?.drawCallProxy.toLocaleString() ?? 0}</span>
          <span>Est. GPU geometry: {formatBytes(stats?.estimatedGpuBytes)}</span>
          <span>JS heap: {heapMb == null ? 'unavailable' : `${heapMb.toFixed(1)} MB`}</span>
          <span>Device: {device.hardwareConcurrency ?? '?'} cores · {device.deviceMemoryGb ?? '?'} GB · DPR {(device.devicePixelRatio ?? 1).toFixed(2)}→{recommendRenderPixelRatio(quality, device.devicePixelRatio ?? 1).toFixed(2)}</span>
          <span>Geometry cache: {cacheStats.geometry.size}/{cacheStats.geometry.maxEntries} · hit {(cacheStats.geometry.hitRate * 100).toFixed(0)}% · evict {cacheStats.geometry.evictions} · {formatBytes(cacheStats.geometry.estimatedBytes)}</span>
          <span>Stats cache: {statsCache.size}/{statsCache.maxEntries} · hit {(statsCache.hitRate * 100).toFixed(0)}% · evict {statsCache.evictions}</span>
        </div>
        <div className="text-[11px] text-slate-500">{adaptiveDecision.reasons.join('; ')}</div>
        <p className="text-[11px] text-slate-400">
          Geometry templates are LRU-cached by package-spec key + quality (cloned on load; the viewer disposes its copy).
          Balanced/Performance reduce curve segments and sample very large lead/ball/column arrays; far zoom can use a
          simplified silhouette for huge arrays. Body dimensions, selection, and measurement stay exact — switch to High
          for exact detail when zooming/measuring.
        </p>
        <button type="button" className="rounded border border-slate-700 bg-slate-800 px-2 py-1" onClick={() => setStatsVersion((v) => v + 1)}>
          Recompute geometry stats
        </button>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="font-semibold text-slate-200">Load timeline ({fmtMs(waterfall.totalMs || null)})</div>
        <div id="loadWaterfall" className="space-y-1">
          {waterfall.rows.map((row) => (
            <div key={row.id} className="font-mono text-[11px] text-slate-300">
              <div className="flex justify-between">
                <span>{row.label}{row.missing ? ' (not measured)' : ''}</span>
                <span>{fmtMs(row.ms)} · {row.sharePct.toFixed(0)}%</span>
              </div>
              <div className="relative h-1.5 rounded bg-slate-800">
                <div
                  className="absolute h-1.5 rounded bg-cyan-500/70"
                  style={{
                    left: `${waterfall.totalMs ? (row.startMs / waterfall.totalMs) * 100 : 0}%`,
                    width: `${Math.max(row.sharePct, row.ms ? 1 : 0)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="font-semibold text-slate-200">Package families (unique geometry)</div>
        <div className="grid grid-cols-[1fr_auto] gap-x-3 font-mono text-[11px] text-slate-300">
          {(stats?.families ?? []).slice(0, 10).map((family) => (
            <div key={family.family} className="contents">
              <span>{family.family} ×{family.components} ({family.uniqueSpecs} unique)</span>
              <span>{family.vertices.toLocaleString()} verts · {family.triangles.toLocaleString()} tris · {family.vertexSharePct.toFixed(0)}% · {formatBytes(family.estimatedGpuBytes)} · {family.geometryMs.toFixed(1)} ms</span>
            </div>
          ))}
        </div>
        {!stats && <div className="text-slate-500">Load a board to profile package geometry.</div>}
      </div>

      <div className="rounded border border-cyan-800/60 bg-cyan-950/20 p-2.5 space-y-2">
        <div className="font-semibold text-cyan-100">Synthetic benchmark</div>
        <div className="flex flex-wrap gap-1.5">
          {[801, 2500, 5000].map((count) => (
            <button key={count} type="button" data-benchmark-count={count} onClick={() => runBenchmark(count)}
              className="rounded border border-cyan-600/50 bg-cyan-950/50 px-2 py-1 text-cyan-100">
              Run {count.toLocaleString()}
            </button>
          ))}
          <button type="button" disabled={!exportable.length}
            onClick={() => downloadText('pcb3d-benchmarks.json', benchmarksToJson(exportable), 'application/json')}
            className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-200 disabled:opacity-40">
            Export JSON
          </button>
          <button type="button" disabled={!exportable.length}
            onClick={() => downloadText('pcb3d-benchmarks.csv', benchmarksToCsv(exportable), 'text/csv')}
            className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-slate-200 disabled:opacity-40">
            Export CSV
          </button>
        </div>
        <div id="benchmarkResults" className="space-y-1.5">
          {benchmarks.map(({ result: b, comparison }) => {
            return (
              <div key={b.componentCount} className="rounded bg-slate-950/60 px-2 py-1.5 font-mono text-[11px] text-slate-300">
                {b.componentCount.toLocaleString()} comps · {b.uniqueSpecs} unique · {b.quality} · resolve {b.resolveMs.toFixed(1)} ms · geometry {b.geometryMs.toFixed(1)} ms · {b.vertices.toLocaleString()} verts · {b.triangles.toLocaleString()} tris · draw proxy {b.drawCallProxy.toLocaleString()} · GPU {formatBytes(b.estimatedGpuBytes)}
                {comparison && comparison.status !== 'no-baseline' && (
                  <span className={comparison.status === 'regression' ? 'text-red-300' : comparison.status === 'warn' ? 'text-amber-300' : 'text-emerald-300'}>
                    {' '}· vs baseline: {comparison.status}
                    {comparison.metrics.filter((m) => m.deltaPct != null && Math.abs(m.deltaPct) >= 10)
                      .map((m) => ` ${m.metric} ${m.deltaPct! >= 0 ? '+' : ''}${m.deltaPct!.toFixed(0)}%`).join('')}
                  </span>
                )}
              </div>
            );
          })}
          {benchmarks.length === 0 && (
            <div className="text-slate-500">
              Benchmarks resolve synthetic hi-rel package mixes and build each unique procedural geometry once.
              {history.length ? ` ${history.length} prior run(s) in history for regression comparison.` : ''}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
