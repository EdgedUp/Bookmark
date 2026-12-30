import { Profiler, type ProfilerOnRenderCallback, type ReactNode, createElement } from 'react';

export interface RenderPerfEntry {
  renders: number;
  commits: number;
  totalDurationMs: number;
  maxDurationMs: number;
}

export interface RenderPerfApi {
  enabled: boolean;
  getCounts: () => Record<string, number>;
  getSummary: () => Record<string, RenderPerfEntry>;
  reset: () => void;
  printTable: () => void;
}

/**
 * Compile-time gate, mirroring GPU_DEBUG_ENABLED: render instrumentation
 * exists only in dev builds and the explicit E2E-debug build
 * (VITE_PCB3D_E2E_DEBUG=1, temp outDir). In the shipped production bundle
 * this is `false`, `?perf=1` enables nothing, no `__pcb3dPerf` hook is
 * installed, and the exported recorders collapse to no-ops the minifier
 * can drop at call sites.
 */
export const RENDER_PERF_ENABLED: boolean =
  import.meta.env.DEV || __PCB3D_E2E_DEBUG__;

let forcedEnabled: boolean | null = null;
let cachedQueryEnabled: boolean | null = null;
const entries = new Map<string, RenderPerfEntry>();

function isPerfQueryEnabled(): boolean {
  if (!RENDER_PERF_ENABLED) return false;
  if (forcedEnabled !== null) return forcedEnabled;
  // Parse the query string once, not on every render.
  if (cachedQueryEnabled !== null) return cachedQueryEnabled;
  if (typeof window === 'undefined') {
    cachedQueryEnabled = false;
    return false;
  }
  try {
    cachedQueryEnabled =
      new URLSearchParams(window.location.search).get('perf') === '1';
  } catch {
    cachedQueryEnabled = false;
  }
  return cachedQueryEnabled;
}

export function isRenderPerfEnabled(): boolean {
  return isPerfQueryEnabled();
}

function getOrCreate(name: string): RenderPerfEntry {
  let e = entries.get(name);
  if (!e) {
    e = { renders: 0, commits: 0, totalDurationMs: 0, maxDurationMs: 0 };
    entries.set(name, e);
  }
  return e;
}

function recordRenderImpl(name: string): void {
  if (!isPerfQueryEnabled()) return;
  getOrCreate(name).renders += 1;
}

function recordCommitImpl(name: string, durationMs: number): void {
  if (!isPerfQueryEnabled()) return;
  const e = getOrCreate(name);
  e.commits += 1;
  e.totalDurationMs += durationMs;
  if (durationMs > e.maxDurationMs) e.maxDurationMs = durationMs;
}

const noop = (): void => {};

export const recordRender: (name: string) => void = RENDER_PERF_ENABLED
  ? recordRenderImpl
  : noop;
export const recordCommit: (name: string, durationMs: number) => void =
  RENDER_PERF_ENABLED ? recordCommitImpl : noop;

export function resetRenderPerf(): void {
  entries.clear();
}

export function getRenderPerfCounts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of entries) out[k] = v.renders || v.commits;
  return out;
}

export function getRenderPerfSummary(): Record<string, RenderPerfEntry> {
  const out: Record<string, RenderPerfEntry> = {};
  for (const [k, v] of entries) out[k] = { ...v };
  return out;
}

/** Test-only toggle for Vitest/Node render-count regression checks. */
export function setRenderPerfEnabledForTest(enabled: boolean | null): void {
  forcedEnabled = enabled;
  if (enabled === true) installWindowHook();
}

function installWindowHook(): void {
  if (!RENDER_PERF_ENABLED || typeof window === 'undefined') return;
  const w = window as Window & { __pcb3dPerf?: RenderPerfApi };
  if (w.__pcb3dPerf) return;
  w.__pcb3dPerf = {
    get enabled() {
      return isPerfQueryEnabled();
    },
    getCounts: getRenderPerfCounts,
    getSummary: getRenderPerfSummary,
    reset: resetRenderPerf,
    printTable: () => {
      if (typeof console.table === 'function') console.table(getRenderPerfSummary());
    },
  };
}

if (RENDER_PERF_ENABLED && typeof window !== 'undefined' && isPerfQueryEnabled()) {
  installWindowHook();
}

const onRender: ProfilerOnRenderCallback = (id, _phase, actualDuration) => {
  recordCommit(id, actualDuration);
};

/**
 * React.Profiler wrapper active only in dev/E2E-debug builds with
 * `?perf=1` (or test mode); in production it renders children directly.
 */
export function PerfProfiler({ id, children }: { id: string; children: ReactNode }) {
  if (!isPerfQueryEnabled()) return children as ReactNode;
  return createElement(Profiler, { id, onRender }, children);
}
