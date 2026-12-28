import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { getRealDevicePixelRatio } from '../../utils/pixelRatioCap';
import { packageSpecKey, resolvePackageSpec, type PackageSpec } from '../models/packageSpec';
import {
  buildProceduralPackageGeometry,
  resolveModelQuality,
  type ModelQualityPreset,
  type ResolvedModelQuality,
} from '../models/proceduralPackages';
import {
  LruCache,
  estimateGpuMemoryBytes,
  type LruCacheStats,
} from './geometryCache';

export {
  LruCache,
  estimateGeometryBytes,
  estimateGpuMemoryBytes,
  formatBytes,
  GPU_BYTES_PER_VERTEX,
  GPU_BYTES_PER_PART,
  type LruCacheStats,
  type LruCacheOptions,
} from './geometryCache';

export interface LoadTimings {
  parseMs: number | null;
  conversionMs: number | null;
  modelResolutionMs: number | null;
  totalMs: number | null;
}
/** One row of the per-family vertex/triangle table (unique geometry). */
export interface FamilyGeometryRow {
  family: string;
  components: number;
  uniqueSpecs: number;
  vertices: number;
  triangles: number;
  parts: number;
  drawCallProxy: number;
  geometryMs: number;
  /** Share of total unique vertices, 0..100. */
  vertexSharePct: number;
  estimatedGpuBytes: number;
}

export interface GeometryStats {
  uniqueSpecs: number;
  components: number;
  vertices: number;
  triangles: number;
  drawCallProxy: number;
  slowestFamilies: Array<{ family: string; components: number; vertices: number; geometryMs: number }>;
  /** Full per-family table, sorted by vertices descending. */
  families: FamilyGeometryRow[];
  /** Estimated GPU-resident bytes for the unique geometries. */
  estimatedGpuBytes: number;
}
export interface BenchmarkResult {
  componentCount: number;
  uniqueSpecs: number;
  quality: ResolvedModelQuality;
  resolveMs: number;
  geometryMs: number;
  vertices: number;
  triangles: number;
  drawCallProxy: number;
  slowestFamilies: GeometryStats['slowestFamilies'];
  families?: FamilyGeometryRow[];
  estimatedGpuBytes?: number;
  /** ISO timestamp of the run; set by runSyntheticBenchmark. */
  runAtIso?: string;
  preset?: ModelQualityPreset;
}

export interface GeometryVertexCount {
  vertices: number;
  triangles: number;
  parts: number;
  /** Build time of the original (uncached) build, so cached rows stay comparable. */
  ms: number;
  cached: boolean;
  estimatedGpuBytes: number;
}

/** LRU of per-spec geometry counts; panel recomputes hit instead of rebuilding. */
const geometryStatsCache = new LruCache<Omit<GeometryVertexCount, 'cached'>>({
  maxEntries: 512,
  sizeOf: () => 128,
});

export function getGeometryStatsCacheStats(): LruCacheStats {
  return geometryStatsCache.stats();
}

export function clearGeometryStatsCache(resetStats = false): void {
  geometryStatsCache.clear(resetStats);
}

export function setGeometryStatsCacheLimits(limits: { maxEntries?: number }): void {
  geometryStatsCache.setLimits(limits);
}

export function geometryVertexCount(
  spec: PackageSpec,
  quality: ResolvedModelQuality,
  options: { useCache?: boolean } = {},
): GeometryVertexCount {
  const key = `${packageSpecKey(spec)}:${quality}`;
  if (options.useCache !== false) {
    const hit = geometryStatsCache.get(key);
    if (hit) return { ...hit, cached: true };
  }
  const started = performance.now();
  const geometry = buildProceduralPackageGeometry(spec, quality);
  let vertices = 0;
  for (const part of geometry.parts) {
    const position = (part.geometry as { getAttribute?: (name: string) => { count: number } | undefined }).getAttribute?.('position');
    vertices += position?.count ?? 0;
    (part.geometry as { dispose?: () => void }).dispose?.();
    (part.material as { dispose?: () => void } | undefined)?.dispose?.();
  }
  const result = {
    vertices,
    triangles: Math.floor(vertices / 3),
    parts: geometry.parts.length,
    ms: performance.now() - started,
    estimatedGpuBytes: estimateGpuMemoryBytes({ vertices, parts: geometry.parts.length }),
  };
  if (options.useCache !== false) geometryStatsCache.set(key, result);
  return { ...result, cached: false };
}

export function summarizeGeometryStats(
  specs: readonly PackageSpec[],
  quality: ResolvedModelQuality,
  options: { useCache?: boolean } = {},
): GeometryStats {
  const unique = new Map<string, { spec: PackageSpec; components: number }>();
  for (const spec of specs) {
    const key = packageSpecKey(spec);
    const entry = unique.get(key) ?? { spec, components: 0 };
    entry.components++;
    unique.set(key, entry);
  }
  let vertices = 0;
  let parts = 0;
  let drawCallProxy = 0;
  const byFamily = new Map<string, FamilyGeometryRow>();
  for (const { spec, components } of unique.values()) {
    if (spec.family === 'testpoint') continue;
    const stats = geometryVertexCount(spec, quality, options);
    // Viewer shares geometry by model key; draw calls scale with instances/parts, vertices with unique geometry.
    vertices += stats.vertices;
    parts += stats.parts;
    drawCallProxy += stats.parts * components;
    const family = byFamily.get(spec.family) ?? {
      family: spec.family, components: 0, uniqueSpecs: 0, vertices: 0, triangles: 0,
      parts: 0, drawCallProxy: 0, geometryMs: 0, vertexSharePct: 0, estimatedGpuBytes: 0,
    };
    family.components += components;
    family.uniqueSpecs++;
    family.vertices += stats.vertices;
    family.triangles += stats.triangles;
    family.parts += stats.parts;
    family.drawCallProxy += stats.parts * components;
    family.geometryMs += stats.ms;
    family.estimatedGpuBytes += stats.estimatedGpuBytes;
    byFamily.set(spec.family, family);
  }
  const families = [...byFamily.values()].sort((a, b) => b.vertices - a.vertices);
  for (const family of families) {
    family.vertexSharePct = vertices ? (family.vertices / vertices) * 100 : 0;
  }
  return {
    uniqueSpecs: unique.size,
    components: specs.length,
    vertices,
    triangles: Math.floor(vertices / 3),
    drawCallProxy,
    slowestFamilies: [...families]
      .sort((a, b) => b.geometryMs - a.geometryMs)
      .slice(0, 8)
      .map(({ family, components, vertices: v, geometryMs }) => ({ family, components, vertices: v, geometryMs })),
    families,
    estimatedGpuBytes: estimateGpuMemoryBytes({ vertices, parts }),
  };
}

const SYNTHETIC_PACKAGES: Array<{ packageName: string; partName: string; refDes: string; pinCount: number; weight: number }> = [
  { packageName: 'RESC1106X84N', partName: 'RM0402', refDes: 'R', pinCount: 2, weight: 34 },
  { packageName: 'CAPC1005X60N', partName: 'CDR01', refDes: 'C', pinCount: 2, weight: 18 },
  { packageName: 'CAPC185X100X137L40M', partName: 'CAP', refDes: 'C', pinCount: 2, weight: 10 },
  { packageName: 'CWR19_CASE_B', partName: 'CWR19AB105KB', refDes: 'C', pinCount: 2, weight: 6 },
  { packageName: 'fp14_hyw__space_c', partName: '5962F07A0701VXC', refDes: 'U', pinCount: 14, weight: 8 },
  { packageName: 'fp86_hyw_hxsr06432dv', partName: '5962H1023201VXC', refDes: 'U', pinCount: 86, weight: 3 },
  { packageName: 'cqfp77_mil_5962h1321201vxc', partName: '5962H1321201VXC', refDes: 'U', pinCount: 77, weight: 3 },
  { packageName: 'LGA255-127P16X16_21', partName: '5962F07A0101VUC', refDes: 'U', pinCount: 255, weight: 2 },
  { packageName: 'LGA728CP127_27X27_3', partName: '58039037-006', refDes: 'U', pinCount: 728, weight: 1 },
  { packageName: 'DIODFN3_1015X751X3', partName: '5962F0052302VYC', refDes: 'U', pinCount: 3, weight: 5 },
  { packageName: 'tp1_0bfa5_tp_rnd_028', partName: 'TP-RND-028', refDes: 'TP', pinCount: 1, weight: 10 },
];

export function syntheticPackageSpecs(componentCount: number): PackageSpec[] {
  const totalWeight = SYNTHETIC_PACKAGES.reduce((sum, item) => sum + item.weight, 0);
  const specs: PackageSpec[] = [];
  let index = 0;
  while (specs.length < componentCount) {
    for (const item of SYNTHETIC_PACKAGES) {
      const count = Math.max(1, Math.round((item.weight / totalWeight) * componentCount / 10));
      for (let i = 0; i < count && specs.length < componentCount; i++) {
        specs.push(resolvePackageSpec({
          packageName: item.packageName,
          partName: item.partName,
          refDes: `${item.refDes}${++index}`,
          pinCount: item.pinCount,
        }));
      }
      if (specs.length >= componentCount) break;
    }
  }
  return specs;
}

export function runSyntheticBenchmark(componentCount: number, preset: ModelQualityPreset = 'auto'): BenchmarkResult {
  const quality = resolveModelQuality(preset, componentCount);
  const resolveStarted = performance.now();
  const specs = syntheticPackageSpecs(componentCount);
  const resolveMs = performance.now() - resolveStarted;
  const geometryStarted = performance.now();
  // Bypass the stats cache: a benchmark must measure real builds, not hits.
  const stats = summarizeGeometryStats(specs, quality, { useCache: false });
  const geometryMs = performance.now() - geometryStarted;
  return {
    componentCount,
    uniqueSpecs: stats.uniqueSpecs,
    quality,
    resolveMs,
    geometryMs,
    vertices: stats.vertices,
    triangles: stats.triangles,
    drawCallProxy: stats.drawCallProxy,
    slowestFamilies: stats.slowestFamilies,
    families: stats.families,
    estimatedGpuBytes: stats.estimatedGpuBytes,
    runAtIso: new Date().toISOString(),
    preset,
  };
}

export function usedJsHeapMb(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / (1024 * 1024) : null;
}

/* ------------------------------------------------------------------ */
/* Adaptive Auto quality: device signals + FPS hysteresis              */
/* ------------------------------------------------------------------ */

export interface DeviceSignals {
  componentCount: number;
  uniqueSpecs?: number;
  /** Recent FPS, if measured. Unknown FPS never downgrades a normal board. */
  fps?: number | null;
  /** Alternative to fps: p95 frame time in ms. */
  frameP95Ms?: number | null;
  devicePixelRatio?: number | null;
  hardwareConcurrency?: number | null;
  /** navigator.deviceMemory (GiB, Chromium only). */
  deviceMemoryGb?: number | null;
}

const QUALITY_TIERS: ResolvedModelQuality[] = ['high', 'balanced', 'performance'];
const tierIndex = (quality: ResolvedModelQuality): number => QUALITY_TIERS.indexOf(quality);
const tierAt = (index: number): ResolvedModelQuality =>
  QUALITY_TIERS[Math.min(QUALITY_TIERS.length - 1, Math.max(0, index))];

/** Read device signals from the browser; all fields null where unsupported. */
export function readDeviceSignals(componentCount: number, uniqueSpecs = 0): DeviceSignals {
  const nav = typeof navigator !== 'undefined'
    ? navigator as Navigator & { deviceMemory?: number }
    : undefined;
  return {
    componentCount,
    uniqueSpecs,
    devicePixelRatio: typeof window !== 'undefined' ? getRealDevicePixelRatio() : null,
    hardwareConcurrency: nav?.hardwareConcurrency ?? null,
    deviceMemoryGb: nav?.deviceMemory ?? null,
  };
}

export interface AdaptiveQualityDecision {
  quality: ResolvedModelQuality;
  /** Count-based Auto tier before device/FPS adjustment. */
  baseQuality: ResolvedModelQuality;
  /** Best tier hysteresis upgrades may reach (one above base, never above high). */
  ceilingQuality: ResolvedModelQuality;
  reasons: string[];
}

/**
 * Initial Auto tier from board size + device capability + (optional) FPS.
 * Normal boards stay High unless FPS is actually poor or the device is weak
 * on multiple signals at once; a single weak signal never downgrades.
 */
export function initialAdaptiveQuality(signals: DeviceSignals): AdaptiveQualityDecision {
  const baseQuality = resolveModelQuality('auto', signals.componentCount, signals.uniqueSpecs ?? 0);
  const reasons: string[] = [`base ${baseQuality} for ${signals.componentCount} components`];
  let index = tierIndex(baseQuality);

  const fps = signals.fps ?? (signals.frameP95Ms ? 1000 / signals.frameP95Ms : null);
  if (fps != null && Number.isFinite(fps)) {
    if (fps < 20) { index += 2; reasons.push(`fps ${fps.toFixed(0)} < 20: down two tiers`); }
    else if (fps < 30) { index += 1; reasons.push(`fps ${fps.toFixed(0)} < 30: down one tier`); }
  }

  let weakPoints = 0;
  if (signals.hardwareConcurrency != null && signals.hardwareConcurrency <= 2) weakPoints++;
  if (signals.deviceMemoryGb != null && signals.deviceMemoryGb <= 2) weakPoints++;
  if ((signals.devicePixelRatio ?? 1) >= 2.5 && signals.componentCount >= 801) weakPoints++;
  if (weakPoints >= 2) {
    index += 1;
    reasons.push(`weak device (${weakPoints} signals: cores/memory/DPR): down one tier`);
  }

  return {
    quality: tierAt(index),
    baseQuality,
    ceilingQuality: tierAt(tierIndex(baseQuality) - 1),
    reasons,
  };
}

/** Suggested renderer pixel-ratio cap per tier (coordinator applies it). */
export function recommendRenderPixelRatio(quality: ResolvedModelQuality, devicePixelRatio = 1): number {
  const cap = quality === 'performance' ? 1.25 : 1.5; // matches app pixel-ratio cap
  return Math.min(Math.max(devicePixelRatio || 1, 1), cap);
}

export interface AdaptiveQualityOptions {
  preset?: ModelQualityPreset;
  componentCount?: number;
  uniqueSpecs?: number;
  device?: Omit<DeviceSignals, 'componentCount' | 'uniqueSpecs'>;
  /** Minimum ms between downgrades. */
  downgradeDwellMs?: number;
  /** Minimum ms between upgrades (longer: upgrades are the oscillation risk). */
  upgradeDwellMs?: number;
  downgradeFps?: number;
  upgradeFps?: number;
  downgradeSamples?: number;
  upgradeSamples?: number;
  nowMs?: number;
}

export interface AdaptiveQualityUpdate {
  quality: ResolvedModelQuality;
  changed: boolean;
  reason: string;
  preset: ModelQualityPreset;
  baseQuality: ResolvedModelQuality;
  ceilingQuality: ResolvedModelQuality;
}

/**
 * Hysteresis controller for Auto. Downgrades need consecutive low-FPS
 * samples past a dwell; upgrades need more consecutive high-FPS samples past
 * a longer dwell and never exceed one tier above the count-based base. The
 * wide band between thresholds (default 28–55 fps) holds the current tier.
 * A manual preset overrides everything and never adapts.
 */
export class AdaptiveQualityController {
  private preset: ModelQualityPreset;
  private componentCount: number;
  private uniqueSpecs: number;
  private readonly device: AdaptiveQualityOptions['device'];
  private readonly downgradeDwellMs: number;
  private readonly upgradeDwellMs: number;
  private readonly downgradeFps: number;
  private readonly upgradeFps: number;
  private readonly downgradeSamples: number;
  private readonly upgradeSamples: number;
  private current: ResolvedModelQuality;
  private baseQuality: ResolvedModelQuality;
  private ceilingQuality: ResolvedModelQuality;
  private lastChangeMs: number;
  private lowStreak = 0;
  private highStreak = 0;

  constructor(options: AdaptiveQualityOptions = {}) {
    this.preset = options.preset ?? 'auto';
    this.componentCount = options.componentCount ?? 0;
    this.uniqueSpecs = options.uniqueSpecs ?? 0;
    this.device = options.device;
    this.downgradeDwellMs = options.downgradeDwellMs ?? 4000;
    this.upgradeDwellMs = options.upgradeDwellMs ?? 10000;
    this.downgradeFps = options.downgradeFps ?? 28;
    this.upgradeFps = options.upgradeFps ?? 55;
    this.downgradeSamples = options.downgradeSamples ?? 3;
    this.upgradeSamples = options.upgradeSamples ?? 5;
    const decision = initialAdaptiveQuality({
      componentCount: this.componentCount,
      uniqueSpecs: this.uniqueSpecs,
      ...this.device,
    });
    this.baseQuality = decision.baseQuality;
    this.ceilingQuality = decision.ceilingQuality;
    this.current = this.preset === 'auto' ? decision.quality : this.preset;
    this.lastChangeMs = options.nowMs ?? 0;
  }

  get quality(): ResolvedModelQuality {
    return this.preset === 'auto' ? this.current : this.preset;
  }

  /** Manual override: a non-auto preset pins quality; 'auto' resumes adapting. */
  setPreset(preset: ModelQualityPreset, nowMs = 0): AdaptiveQualityUpdate {
    const before = this.quality;
    this.preset = preset;
    this.lowStreak = 0;
    this.highStreak = 0;
    if (preset === 'auto') {
      const decision = initialAdaptiveQuality({
        componentCount: this.componentCount, uniqueSpecs: this.uniqueSpecs, ...this.device,
      });
      this.current = decision.quality;
      this.baseQuality = decision.baseQuality;
      this.ceilingQuality = decision.ceilingQuality;
    }
    const changed = this.quality !== before;
    if (changed) this.lastChangeMs = nowMs;
    return this.snapshot(changed, preset === 'auto' ? 'auto resumed' : `manual override ${preset}`);
  }

  /** New board: recompute base/ceiling; clamp down to base immediately, never up. */
  setBoard(componentCount: number, uniqueSpecs = 0, nowMs = 0): AdaptiveQualityUpdate {
    const before = this.quality;
    this.componentCount = componentCount;
    this.uniqueSpecs = uniqueSpecs;
    const decision = initialAdaptiveQuality({ componentCount, uniqueSpecs, ...this.device });
    this.baseQuality = decision.baseQuality;
    this.ceilingQuality = decision.ceilingQuality;
    if (tierIndex(this.current) < tierIndex(decision.quality)) {
      this.current = decision.quality;
    }
    this.lowStreak = 0;
    this.highStreak = 0;
    const changed = this.quality !== before;
    if (changed) this.lastChangeMs = nowMs;
    return this.snapshot(changed, `board ${componentCount} components`);
  }

  update(sample: { fps?: number | null; frameP95Ms?: number | null; nowMs: number }): AdaptiveQualityUpdate {
    if (this.preset !== 'auto') return this.snapshot(false, `manual override ${this.preset}`);
    const fps = sample.fps ?? (sample.frameP95Ms ? 1000 / sample.frameP95Ms : null);
    if (fps == null || !Number.isFinite(fps)) return this.snapshot(false, 'no fps sample');

    if (fps < this.downgradeFps) {
      this.lowStreak++;
      this.highStreak = 0;
      if (
        this.lowStreak >= this.downgradeSamples &&
        sample.nowMs - this.lastChangeMs >= this.downgradeDwellMs &&
        tierIndex(this.current) < QUALITY_TIERS.length - 1
      ) {
        this.current = tierAt(tierIndex(this.current) + 1);
        this.lowStreak = 0;
        this.lastChangeMs = sample.nowMs;
        return this.snapshot(true, `fps ${fps.toFixed(0)} sustained below ${this.downgradeFps}`);
      }
      return this.snapshot(false, `low fps streak ${this.lowStreak}/${this.downgradeSamples}`);
    }
    if (fps > this.upgradeFps) {
      this.highStreak++;
      this.lowStreak = 0;
      if (
        this.highStreak >= this.upgradeSamples &&
        sample.nowMs - this.lastChangeMs >= this.upgradeDwellMs &&
        tierIndex(this.current) > tierIndex(this.ceilingQuality)
      ) {
        this.current = tierAt(tierIndex(this.current) - 1);
        this.highStreak = 0;
        this.lastChangeMs = sample.nowMs;
        return this.snapshot(true, `fps ${fps.toFixed(0)} sustained above ${this.upgradeFps}`);
      }
      return this.snapshot(false, `high fps streak ${this.highStreak}/${this.upgradeSamples}`);
    }
    this.lowStreak = 0;
    this.highStreak = 0;
    return this.snapshot(false, 'fps inside hysteresis band');
  }

  private snapshot(changed: boolean, reason: string): AdaptiveQualityUpdate {
    return {
      quality: this.quality,
      changed,
      reason,
      preset: this.preset,
      baseQuality: this.baseQuality,
      ceilingQuality: this.ceilingQuality,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Persisted quality preset                                            */
/* ------------------------------------------------------------------ */

export const QUALITY_PRESET_STORAGE_KEY = 'pcb3d-model-quality-preset-v1';
export const BENCHMARK_HISTORY_STORAGE_KEY = 'pcb3d-benchmark-history-v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // file:// / privacy modes may throw on access
  }
}

export function parseQualityPreset(value: unknown): ModelQualityPreset | null {
  return value === 'auto' || value === 'high' || value === 'balanced' || value === 'performance'
    ? value
    : null;
}

/** Load the persisted preset; defaults to 'auto' on missing/corrupt/blocked storage. */
export function loadPersistedQualityPreset(storage: StorageLike | null = defaultStorage()): ModelQualityPreset {
  try {
    return parseQualityPreset(storage?.getItem(QUALITY_PRESET_STORAGE_KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

/** Persist the preset. Returns false when storage is unavailable/blocked. */
export function savePersistedQualityPreset(
  preset: ModelQualityPreset,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(QUALITY_PRESET_STORAGE_KEY, preset);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Frame-time statistics / long tasks                                  */
/* ------------------------------------------------------------------ */

export interface FrameTimeSummary {
  count: number;
  meanMs: number;
  fps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  /** Frames over the 50 ms long-task threshold. */
  longTaskCount: number;
  /** Frames over 2× a 60 Hz budget (33.4 ms). */
  jankCount: number;
  /** Total ms spent beyond 50 ms in long frames. */
  longTaskExcessMs: number;
}

export function percentile(sortedAscending: readonly number[], p: number): number {
  if (!sortedAscending.length) return 0;
  const rank = Math.min(1, Math.max(0, p)) * (sortedAscending.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return sortedAscending[low];
  return sortedAscending[low] + (sortedAscending[high] - sortedAscending[low]) * (rank - low);
}

export const LONG_TASK_MS = 50;
export const JANK_FRAME_MS = 1000 / 30;

export function summarizeFrameTimes(samplesMs: readonly number[]): FrameTimeSummary {
  const samples = samplesMs.filter((ms) => Number.isFinite(ms) && ms > 0);
  if (!samples.length) {
    return { count: 0, meanMs: 0, fps: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, longTaskCount: 0, jankCount: 0, longTaskExcessMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const meanMs = samples.reduce((sum, ms) => sum + ms, 0) / samples.length;
  const long = samples.filter((ms) => ms > LONG_TASK_MS);
  return {
    count: samples.length,
    meanMs,
    fps: meanMs ? 1000 / meanMs : 0,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted[sorted.length - 1],
    longTaskCount: long.length,
    jankCount: samples.filter((ms) => ms > JANK_FRAME_MS).length,
    longTaskExcessMs: long.reduce((sum, ms) => sum + (ms - LONG_TASK_MS), 0),
  };
}

/** Fixed-capacity ring buffer of recent frame times. */
export class FrameTimeTracker {
  private samples: number[] = [];
  constructor(private readonly capacity = 600) {}

  push(frameMs: number): void {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return;
    this.samples.push(frameMs);
    if (this.samples.length > this.capacity) {
      this.samples.splice(0, this.samples.length - this.capacity);
    }
  }

  summary(): FrameTimeSummary {
    return summarizeFrameTimes(this.samples);
  }

  reset(): void {
    this.samples = [];
  }

  get size(): number {
    return this.samples.length;
  }
}

/**
 * Observe real long tasks via PerformanceObserver where available.
 * Returns a disconnect function, or null when unsupported (Firefox/Safari
 * historically, Node). Never throws.
 */
export function observeLongTasks(
  onLongTask: (entry: { durationMs: number; startMs: number }) => void,
): (() => void) | null {
  try {
    if (typeof PerformanceObserver === 'undefined') return null;
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        onLongTask({ durationMs: entry.duration, startMs: entry.startTime });
      }
    });
    observer.observe({ entryTypes: ['longtask'] });
    return () => observer.disconnect();
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Load timeline waterfall                                             */
/* ------------------------------------------------------------------ */

export interface WaterfallStage {
  id: string;
  label: string;
  ms: number | null;
  /** Offset from load start (sequential stages). */
  startMs: number;
  endMs: number;
  /** Share of total, 0..100. */
  sharePct: number;
  missing: boolean;
}

/**
 * Sequential waterfall rows for arbitrary stages. When totalMs exceeds the
 * stage sum, an "other" row accounts for the remainder; missing stages are
 * kept as zero-width rows so the UI can show what was not measured.
 */
export function buildWaterfall(
  stages: ReadonlyArray<{ id: string; label: string; ms: number | null }>,
  totalMs?: number | null,
): { rows: WaterfallStage[]; totalMs: number } {
  const measured = stages.reduce((sum, stage) => sum + Math.max(0, stage.ms ?? 0), 0);
  const total = Math.max(measured, totalMs ?? 0);
  const rows: WaterfallStage[] = [];
  let cursor = 0;
  for (const stage of stages) {
    const ms = Math.max(0, stage.ms ?? 0);
    rows.push({
      id: stage.id,
      label: stage.label,
      ms: stage.ms,
      startMs: cursor,
      endMs: cursor + ms,
      sharePct: total ? (ms / total) * 100 : 0,
      missing: stage.ms == null,
    });
    cursor += ms;
  }
  if (total > measured + 0.05) {
    rows.push({
      id: 'other',
      label: 'Other / unmeasured',
      ms: total - measured,
      startMs: cursor,
      endMs: total,
      sharePct: ((total - measured) / total) * 100,
      missing: false,
    });
  }
  return { rows, totalMs: total };
}

export function buildLoadWaterfall(timings: LoadTimings): { rows: WaterfallStage[]; totalMs: number } {
  return buildWaterfall(
    [
      { id: 'parse', label: 'Parse', ms: timings.parseMs },
      { id: 'conversion', label: 'Conversion', ms: timings.conversionMs },
      { id: 'model-resolution', label: 'Model resolution', ms: timings.modelResolutionMs },
    ],
    timings.totalMs,
  );
}

/* ------------------------------------------------------------------ */
/* Distance / zoom-aware LOD recommendation                            */
/* ------------------------------------------------------------------ */

export type LodLevel = 'exact' | 'balanced' | 'performance' | 'far-simplified';

export interface DistanceLodInput {
  resolvedQuality: ResolvedModelQuality;
  componentCount: number;
  pinCount?: number;
  family?: string;
  /** Camera distance to the component/board, mm. */
  cameraDistanceMm?: number | null;
  boardDiagonalMm?: number | null;
  /** Projected on-screen size of the component, px (preferred when known). */
  projectedSizePx?: number | null;
}

export interface DistanceLodRecommendation {
  lod: LodLevel;
  /** Quality to build with, or 'far' for buildFarSimplifiedPackageGeometry. */
  buildQuality: ResolvedModelQuality | 'far';
  reason: string;
  /** LOD is rendering-only: selection/measurement use board geometry. */
  renderingOnly: true;
}

/**
 * Recommend a render LOD from zoom/distance. High quality is always exact.
 * Zoomed-in focused components may render exact even on a Balanced board;
 * far huge arrays collapse to the far-simplified silhouette. Without any
 * distance signal the resolved board quality is returned unchanged.
 */
export function recommendDistanceLod(input: DistanceLodInput): DistanceLodRecommendation {
  const done = (lod: LodLevel, reason: string): DistanceLodRecommendation => ({
    lod,
    buildQuality: lod === 'exact' ? 'high' : lod === 'far-simplified' ? 'far' : lod,
    reason,
    renderingOnly: true,
  });
  if (input.resolvedQuality === 'high') return done('exact', 'High quality is always exact');

  const hugeArray = (input.pinCount ?? 0) >= 256 ||
    ((input.family === 'lga' || input.family === 'cga' || input.family === 'bga') && (input.pinCount ?? 0) >= 128);
  const px = input.projectedSizePx ?? null;
  const ratio = input.cameraDistanceMm != null && input.boardDiagonalMm
    ? input.cameraDistanceMm / input.boardDiagonalMm
    : null;

  if (px != null && Number.isFinite(px)) {
    if (px >= 240) return done('exact', `projected ${px.toFixed(0)}px: focused component exact`);
    if (hugeArray && px < 48) return done('far-simplified', `huge array at ${px.toFixed(0)}px: far silhouette`);
    if (px < 24 && input.componentCount >= 2500) return done('far-simplified', `tiny ${px.toFixed(0)}px on huge board: far silhouette`);
    if (px < 64) return done('performance', `projected ${px.toFixed(0)}px: performance LOD`);
    return done(input.resolvedQuality, `projected ${px.toFixed(0)}px: board quality`);
  }
  if (ratio != null && Number.isFinite(ratio)) {
    if (ratio <= 0.35) return done('exact', `camera ${ratio.toFixed(2)}× board diagonal: zoomed in, exact`);
    if (hugeArray && ratio >= 2.5) return done('far-simplified', `huge array at ${ratio.toFixed(1)}× diagonal: far silhouette`);
    if (ratio >= 4 && input.componentCount >= 2500) return done('far-simplified', `far view of huge board: far silhouette`);
    if (ratio >= 2) return done('performance', `camera ${ratio.toFixed(1)}× diagonal: performance LOD`);
    return done(input.resolvedQuality, `camera ${ratio.toFixed(2)}× diagonal: board quality`);
  }
  return done(input.resolvedQuality, 'no distance signal: board quality');
}

/* ------------------------------------------------------------------ */
/* Benchmark export / history / regression comparison                  */
/* ------------------------------------------------------------------ */

export const BENCHMARK_EXPORT_SCHEMA = 'pcb3d-benchmark-v1';

export function benchmarksToJson(
  results: readonly BenchmarkResult[],
  meta: { exportedAtIso?: string } = {},
): string {
  return JSON.stringify(
    {
      schema: BENCHMARK_EXPORT_SCHEMA,
      exportedAtIso: meta.exportedAtIso ?? new Date().toISOString(),
      results,
    },
    null,
    2,
  );
}

const BENCHMARK_CSV_COLUMNS = [
  'runAtIso', 'componentCount', 'uniqueSpecs', 'preset', 'quality',
  'resolveMs', 'geometryMs', 'vertices', 'triangles', 'drawCallProxy', 'estimatedGpuBytes',
] as const;

function csvCell(value: unknown): string {
  return escapeCsvCell(value == null ? '' : value);
}

export function benchmarksToCsv(results: readonly BenchmarkResult[]): string {
  const lines = [BENCHMARK_CSV_COLUMNS.join(',')];
  for (const result of results) {
    lines.push(BENCHMARK_CSV_COLUMNS.map((column) => {
      const value = result[column];
      return csvCell(typeof value === 'number' ? Number(value.toFixed(3)) : value);
    }).join(','));
  }
  return lines.join('\n') + '\n';
}

function isBenchmarkResult(value: unknown): value is BenchmarkResult {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return typeof r.componentCount === 'number' &&
    typeof r.uniqueSpecs === 'number' &&
    (r.quality === 'high' || r.quality === 'balanced' || r.quality === 'performance') &&
    typeof r.resolveMs === 'number' &&
    typeof r.geometryMs === 'number' &&
    typeof r.vertices === 'number' &&
    typeof r.triangles === 'number' &&
    typeof r.drawCallProxy === 'number';
}

/** Parse an exported benchmark JSON (envelope or bare array). Throws on bad input. */
export function parseBenchmarkJson(text: string): BenchmarkResult[] {
  const parsed: unknown = JSON.parse(text);
  const results = Array.isArray(parsed)
    ? parsed
    : (parsed as { results?: unknown })?.results;
  if (!Array.isArray(results) || !results.every(isBenchmarkResult)) {
    throw new Error('Not a pcb3d benchmark export: expected results with componentCount/quality/timings');
  }
  return results.map((r) => ({ ...r, slowestFamilies: r.slowestFamilies ?? [] }));
}

export interface BenchmarkHistory {
  entries: BenchmarkResult[];
}

export const BENCHMARK_HISTORY_CAP = 30;

/** Append a run (newest last), capped. Pure: returns a new history. */
export function appendBenchmarkHistory(
  history: readonly BenchmarkResult[],
  result: BenchmarkResult,
  cap = BENCHMARK_HISTORY_CAP,
): BenchmarkResult[] {
  return [...history, result].slice(-Math.max(1, cap));
}

/** Most recent prior run with the same component count + quality, if any. */
export function findBenchmarkBaseline(
  history: readonly BenchmarkResult[],
  current: BenchmarkResult,
): BenchmarkResult | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (entry === current) continue;
    if (entry.componentCount === current.componentCount && entry.quality === current.quality) {
      return entry;
    }
  }
  return null;
}

export function loadBenchmarkHistory(storage: StorageLike | null = defaultStorage()): BenchmarkResult[] {
  try {
    const raw = storage?.getItem(BENCHMARK_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return parseBenchmarkJson(raw);
  } catch {
    return [];
  }
}

export function saveBenchmarkHistory(
  history: readonly BenchmarkResult[],
  storage: StorageLike | null = defaultStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(BENCHMARK_HISTORY_STORAGE_KEY, benchmarksToJson(history));
    return true;
  } catch {
    return false;
  }
}

export type RegressionStatus = 'ok' | 'warn' | 'regression' | 'improvement' | 'no-baseline';

export interface BenchmarkMetricComparison {
  metric: 'resolveMs' | 'geometryMs' | 'vertices' | 'triangles' | 'drawCallProxy' | 'estimatedGpuBytes';
  current: number;
  baseline: number | null;
  deltaPct: number | null;
  status: RegressionStatus;
}

export interface BenchmarkComparison {
  componentCount: number;
  quality: ResolvedModelQuality;
  status: RegressionStatus;
  metrics: BenchmarkMetricComparison[];
}

export interface RegressionThresholds {
  /** % worse than baseline that counts as a warning. Default 10. */
  warnPct?: number;
  /** % worse than baseline that counts as a regression. Default 25. */
  failPct?: number;
  /** Timing deltas below this many ms are noise and never flag. Default 2. */
  minTimingDeltaMs?: number;
}

const STATUS_RANK: Record<RegressionStatus, number> = {
  'no-baseline': 0, improvement: 0, ok: 1, warn: 2, regression: 3,
};

/**
 * Compare a run against a baseline (same count+quality expected). Lower is
 * better for every metric. Timing metrics respect a noise floor so sub-ms
 * jitter on fast machines does not flag.
 */
export function compareBenchmark(
  current: BenchmarkResult,
  baseline: BenchmarkResult | null,
  thresholds: RegressionThresholds = {},
): BenchmarkComparison {
  const warnPct = thresholds.warnPct ?? 10;
  const failPct = thresholds.failPct ?? 25;
  const minTimingDeltaMs = thresholds.minTimingDeltaMs ?? 2;
  const metricNames: BenchmarkMetricComparison['metric'][] = [
    'resolveMs', 'geometryMs', 'vertices', 'triangles', 'drawCallProxy', 'estimatedGpuBytes',
  ];
  const metrics = metricNames.map((metric): BenchmarkMetricComparison => {
    const currentValue = current[metric] ?? 0;
    const baselineValue = baseline ? (baseline[metric] ?? null) : null;
    if (baselineValue == null || baselineValue === 0) {
      return { metric, current: currentValue, baseline: baselineValue, deltaPct: null, status: 'no-baseline' };
    }
    const deltaPct = ((currentValue - baselineValue) / baselineValue) * 100;
    const isTiming = metric === 'resolveMs' || metric === 'geometryMs';
    let status: RegressionStatus = 'ok';
    if (isTiming && Math.abs(currentValue - baselineValue) < minTimingDeltaMs) status = 'ok';
    else if (deltaPct >= failPct) status = 'regression';
    else if (deltaPct >= warnPct) status = 'warn';
    else if (deltaPct <= -warnPct) status = 'improvement';
    return { metric, current: currentValue, baseline: baselineValue, deltaPct, status };
  });
  let status: RegressionStatus = baseline ? 'ok' : 'no-baseline';
  for (const metric of metrics) {
    if (STATUS_RANK[metric.status] > STATUS_RANK[status]) status = metric.status;
  }
  if (status === 'ok' && metrics.some((metric) => metric.status === 'improvement')) {
    status = 'improvement';
  }
  return { componentCount: current.componentCount, quality: current.quality, status, metrics };
}

/** Compare a batch against a history/baseline set, matching count+quality. */
export function compareBenchmarks(
  current: readonly BenchmarkResult[],
  baselines: readonly BenchmarkResult[],
  thresholds: RegressionThresholds = {},
): BenchmarkComparison[] {
  return current.map((result) => compareBenchmark(result, findBenchmarkBaseline(baselines, result), thresholds));
}
