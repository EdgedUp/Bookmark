import type { ReactNode } from 'react';
import {
  useAppStoreSelector,
  useAppStoreShallow,
  type AppSafeState,
} from '../state/storeSlices';

/**
 * Narrow render-prop subscription boundary. Only the subtree returned by
 * `children` re-renders when `selector(state)` changes, keeping the root App
 * component cold on high-frequency store updates. `hovered` is excluded at
 * compile time via `AppSafeState`.
 */
export function StoreSlice<T>({
  selector,
  children,
}: {
  selector: (state: AppSafeState) => T;
  children: (value: T) => ReactNode;
}) {
  const value = useAppStoreSelector(selector);
  return <>{children(value)}</>;
}

export function StoreShallowSlice<T>({
  selector,
  children,
}: {
  selector: (state: AppSafeState) => T;
  children: (value: T) => ReactNode;
}) {
  const value = useAppStoreShallow(selector);
  return <>{children(value)}</>;
}

/**
 * Isolated board-load progress overlay: subscribes directly to `loading`,
 * `progressText`, and `progressFraction` so progress ticks never re-render App.
 */
export function LoadingProgressOverlay() {
  const { loading, progressText, progressFraction } = useAppStoreShallow((s) => ({
    loading: s.loading,
    progressText: s.progressText,
    progressFraction: s.progressFraction,
  }));
  if (!loading) return null;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
      <div className="w-72 rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs shadow-2xl">
        <div className="mb-2 flex items-center justify-between font-medium text-slate-100">
          <span>{progressText || 'Converting IPC-2581...'}</span>
          <span className="font-mono text-cyan-400">
            {Math.round(Math.min(1, Math.max(0, progressFraction)) * 100)}%
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-cyan-500 transition-all duration-150"
            style={{ width: `${Math.max(5, Math.min(100, progressFraction * 100))}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Isolated component-model streaming progress bar: subscribes directly to
 * `modelStatus` so streaming ticks never re-render App during orbiting.
 */
export function ModelProgressOverlay({ hasSources }: { hasSources: boolean }) {
  const slice = useAppStoreShallow((s) => ({
    loading: s.loading,
    modelsShown: s.modelsShown,
    modelStatus: s.modelStatus,
    measureMode: s.measureMode,
    pinMode: s.pinMode,
  }));
  if (
    slice.loading ||
    !slice.modelsShown ||
    !hasSources ||
    !slice.modelStatus ||
    slice.modelStatus.complete ||
    slice.modelStatus.total <= 0
  ) {
    return null;
  }
  const pct = (slice.modelStatus.done / slice.modelStatus.total) * 100;
  return (
    <div
      className={`absolute left-1/2 z-20 w-80 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 p-3 text-xs shadow-2xl ${
        slice.measureMode || slice.pinMode ? 'top-12' : 'top-3'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between text-slate-100">
        <span>Loading component models…</span>
        <span className="font-mono text-cyan-400">
          {slice.modelStatus.done} / {slice.modelStatus.total} ({Math.round(pct)}%)
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-cyan-500 transition-all duration-300"
          style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
        />
      </div>
      <div className="mt-1 text-[10px] text-slate-400">
        Board is usable while models stream in; bar disappears at 100%.
      </div>
    </div>
  );
}
