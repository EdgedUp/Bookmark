import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_ERROR_RE =
  /\bChunkLoadError\b|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

/** True when an error looks like a stale/unreachable lazy chunk fetch. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const obj = err as { name?: unknown; message?: unknown };
    if (typeof obj.name === 'string' && CHUNK_ERROR_RE.test(obj.name)) return true;
    if (typeof obj.message === 'string' && CHUNK_ERROR_RE.test(obj.message)) return true;
  }
  return typeof err === 'string' && CHUNK_ERROR_RE.test(err);
}

export interface ErrorBoundaryProps {
  label?: string;
  variant?: 'root' | 'panel' | 'silent';
  /** Changing `resetKey` clears a captured error automatically (e.g. tab switch). */
  resetKey?: string | number | null;
  onError?: (error: Error, info: ErrorInfo) => void;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Isolates React render and lazy-chunk load errors so a failure in one panel
 * or 3D overlay never blanks the entire viewer. Offers Retry and (for stale
 * chunk errors) a full page Reload action.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.label ?? 'app'}]`, error, info.componentStack);
    this.props.onError?.(error, info);
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    const variant = this.props.variant ?? 'panel';
    if (variant === 'silent') return null;

    const label = this.props.label ?? 'Component';
    const staleChunk = isChunkLoadError(error);
    const title = staleChunk ? `${label} needs a reload` : `${label} encountered an error`;
    const detail = staleChunk
      ? 'A required module failed to load (for example after an update or offline switch).'
      : error.message || 'Unexpected rendering error.';

    if (variant === 'root') {
      return (
        <div
          role="alert"
          className="flex h-screen w-screen items-center justify-center bg-slate-950 p-6 text-slate-100"
        >
          <div className="max-w-md rounded-xl border border-rose-500/40 bg-slate-900/95 p-6 shadow-2xl">
            <h1 className="text-base font-semibold text-rose-300">{title}</h1>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{detail}</p>
            <div className="mt-4 flex gap-2">
              {!staleChunk && (
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="rounded-md border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  Try again
                </button>
              )}
              <button
                type="button"
                onClick={this.handleReload}
                className="rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
              >
                Reload viewer
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="m-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-100"
      >
        <div className="font-semibold text-rose-200">{title}</div>
        <p className="mt-1 text-rose-100/80">{detail}</p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="rounded border border-rose-400/40 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-slate-800"
          >
            Retry
          </button>
          {staleChunk && (
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500"
            >
              Reload app
            </button>
          )}
        </div>
      </div>
    );
  }
}
