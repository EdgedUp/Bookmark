/**
 * Unified async-task primitive combining a monotonic generation token,
 * `AbortController` / `AbortSignal`, and guarded error propagation.
 *
 * Replaces ad-hoc sequence counters and ref flags across loaders, workers,
 * and analysis panels so superseded or aborted tasks never mutate state or
 * fall back silently after cancellation.
 */

export interface AsyncTaskContext {
  readonly token: number;
  readonly signal: AbortSignal;
  isCurrent(): boolean;
}

export type AsyncTaskResult<T> =
  | { status: 'ok'; value: T; token: number }
  | { status: 'aborted'; token: number }
  | { status: 'stale'; token: number }
  | { status: 'error'; error: Error; token: number };

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

export interface AsyncTaskRunner {
  run<T>(fn: (ctx: AsyncTaskContext) => Promise<T>): Promise<AsyncTaskResult<T>>;
  cancel(reason?: string): void;
  readonly activeToken: number;
}

export function createAsyncTaskRunner(): AsyncTaskRunner {
  let currentToken = 0;
  let activeController: AbortController | null = null;

  const cancel = (reason = 'Superseded by newer task') => {
    currentToken += 1;
    if (activeController) {
      activeController.abort(new DOMException(reason, 'AbortError'));
      activeController = null;
    }
  };

  const run = async <T>(
    fn: (ctx: AsyncTaskContext) => Promise<T>,
  ): Promise<AsyncTaskResult<T>> => {
    cancel('Superseded by newer task');
    const token = currentToken;
    const controller = new AbortController();
    activeController = controller;
    const ctx: AsyncTaskContext = {
      token,
      signal: controller.signal,
      isCurrent: () => currentToken === token && !controller.signal.aborted,
    };

    try {
      const value = await fn(ctx);
      if (controller.signal.aborted) return { status: 'aborted', token };
      if (currentToken !== token) return { status: 'stale', token };
      return { status: 'ok', value, token };
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) {
        return { status: 'aborted', token };
      }
      if (currentToken !== token) return { status: 'stale', token };
      return {
        status: 'error',
        error: err instanceof Error ? err : new Error(String(err)),
        token,
      };
    } finally {
      if (activeController === controller) activeController = null;
    }
  };

  return {
    run,
    cancel,
    get activeToken() {
      return currentToken;
    },
  };
}

/**
 * Yields control back to the browser event loop during main-thread fallback
 * work, preferring `scheduler.yield()`, then `MessageChannel`, then `setTimeout`.
 */
export function yieldToMain(): Promise<void> {
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof sched?.yield === 'function') return sched.yield();
  if (typeof MessageChannel === 'function') {
    return new Promise((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => resolve();
      ch.port2.postMessage(undefined);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Returns an async yield function that yields roughly once per `budgetMs`
 * (default 8 ms) so main-thread `file://` fallbacks stay responsive.
 */
export function createChunkYielder(budgetMs = 8): () => Promise<void> {
  const now = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  let lastYield = now();
  return async () => {
    const t = now();
    if (t - lastYield >= budgetMs) {
      await yieldToMain();
      lastYield = now();
    }
  };
}

