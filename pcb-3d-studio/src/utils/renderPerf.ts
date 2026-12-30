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

let forcedEnabled: boolean | null = null;
const entries = new Map<string, RenderPerfEntry>();

function isPerfQueryEnabled(): boolean {
  if (forcedEnabled !== null) return forcedEnabled;
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('perf') === '1';
  } catch {
    return false;
  }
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

export function recordRender(name: string): void {
  if (!isPerfQueryEnabled()) return;
  getOrCreate(name).renders += 1;
}

export function recordCommit(name: string, durationMs: number): void {
  if (!isPerfQueryEnabled()) return;
  const e = getOrCreate(name);
  e.commits += 1;
  e.totalDurationMs += durationMs;
  if (durationMs > e.maxDurationMs) e.maxDurationMs = durationMs;
}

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
  if (typeof window === 'undefined') return;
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

if (typeof window !== 'undefined' && isPerfQueryEnabled()) {
  installWindowHook();
}

const onRender: ProfilerOnRenderCallback = (id, _phase, actualDuration) => {
  recordCommit(id, actualDuration);
};

/**
 * Lightweight React.Profiler wrapper that renders children directly with zero
 * profiler overhead unless `?perf=1` (or test mode) is enabled.
 */
export function PerfProfiler({ id, children }: { id: string; children: ReactNode }) {
  if (!isPerfQueryEnabled()) return children as ReactNode;
  return createElement(Profiler, { id, onRender }, children);
}
