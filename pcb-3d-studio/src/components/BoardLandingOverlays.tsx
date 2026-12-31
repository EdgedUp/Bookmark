import { Box, FolderOpen } from 'lucide-react';
import { BUNDLED_SAMPLES, type BundledSample } from '../core/samples';
import type { ClassifiedImportError } from '../utils/importErrors';

export interface ImportErrorBannerProps {
  error: ClassifiedImportError;
  lastImportFileName: string | null;
  redactionEnabled: boolean;
  hasBoard: boolean;
  boardName: string | null;
  hasDiagnostics: boolean;
  scrubText: (text: string) => string;
  onDismiss: () => void;
  onRetry: () => void;
  onOpenDiagnostics: () => void;
}

export function ImportErrorBanner({
  error,
  lastImportFileName,
  redactionEnabled,
  hasBoard,
  boardName,
  hasDiagnostics,
  scrubText,
  onDismiss,
  onRetry,
  onOpenDiagnostics,
}: ImportErrorBannerProps) {
  return (
    <div
      id="importErrorBanner"
      data-testid="import-error-banner"
      data-error-kind={error.kind}
      role="alert"
      className="pointer-events-auto absolute left-1/2 top-3 z-30 w-[min(560px,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-rose-500/70 bg-rose-950/95 p-3 text-xs text-rose-100 shadow-2xl backdrop-blur"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-semibold text-rose-100">
            {error.title}
            {lastImportFileName ? ` — ${redactionEnabled ? 'REDACTED' : lastImportFileName}` : ''}
          </div>
          <div className="text-[11px] leading-relaxed text-rose-200">
            {scrubText(error.message)}
          </div>
          <div className="text-[11px] leading-relaxed text-rose-200/80">
            {scrubText(error.detail)}
          </div>
          {hasBoard && (
            <div className="font-mono text-[10px] text-emerald-300">
              Previous board preserved: {redactionEnabled ? 'REDACTED' : boardName}
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss import error"
          className="shrink-0 rounded px-1.5 py-0.5 text-rose-200 hover:bg-rose-900/70"
          onClick={onDismiss}
        >
          ✕
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {error.retryable && (
          <button
            id="retryImportBtn"
            data-testid="retry-import-btn"
            type="button"
            className="rounded border border-rose-300/60 bg-rose-800/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
            onClick={onRetry}
          >
            Retry
          </button>
        )}
        {hasDiagnostics && (
          <button
            type="button"
            className="rounded border border-rose-400/40 bg-rose-950/70 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-rose-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
            onClick={onOpenDiagnostics}
          >
            Open diagnostics
          </button>
        )}
        <button
          type="button"
          className="rounded border border-rose-400/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

const LANDING_FEATURES = [
  ['Explore', 'Parts, layers, stackup & 3D models'],
  ['Signals', 'Power trees, net paths & impedance'],
  ['Verify', 'Design Checks, measure & rev diff'],
  ['Review', 'Sign-off, 3D pins & slide decks'],
] as const;

export function BoardEmptyStateOverlay({
  onLoadSample,
  onOpenTutorials,
}: {
  onLoadSample: (sample: BundledSample) => void;
  onOpenTutorials?: () => void;
}) {
  return (
    <div
      id="pcbEmptyState"
      className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
    >
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-slate-700/80 bg-slate-900/95 p-6 text-center shadow-2xl backdrop-blur">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-950/70 text-cyan-400">
          <Box className="h-7 w-7" />
        </div>
        <h1 className="text-lg font-semibold tracking-tight text-slate-100">
          3D IPC-2581 PCB Inspection Studio
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          Open an IPC-2581 <code>.xml</code>, <code>.cvg</code>, or <code>.glb</code> board
          or drop it anywhere here. Parsing and 3D conversion run 100% locally in WebAssembly.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => document.getElementById('pcbFileInput')?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Open Local File</span>
          </button>
          {BUNDLED_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              data-sample-btn={sample.id}
              onClick={() => onLoadSample(sample)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500 hover:bg-slate-700 transition-colors"
              title={sample.description}
            >
              {sample.name}{' '}
              <span className="font-mono text-[11px] text-cyan-400">{sample.format}</span>
              {sample.sizeLabel && (
                <span className="ml-1 font-mono text-[11px] text-amber-300">{sample.sizeLabel}</span>
              )}
            </button>
          ))}
        </div>
        {onOpenTutorials && (
          <div className="mt-3">
            <button
              type="button"
              id="landingTutorialsBtn"
              data-testid="landing-tutorials-btn"
              onClick={onOpenTutorials}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:border-cyan-400 hover:bg-cyan-950/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <span>Interactive Tutorials &amp; Real-World Examples</span>
              <kbd className="rounded border border-cyan-500/40 bg-slate-900/70 px-1 font-mono text-[10px] text-cyan-300">?</kbd>
            </button>
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-4 text-left sm:grid-cols-4">
          {LANDING_FEATURES.map(([title, desc]) => (
            <div key={title} className="rounded-lg bg-slate-950/60 p-2">
              <div className="text-[11px] font-semibold text-cyan-300">{title}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-slate-400">{desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
