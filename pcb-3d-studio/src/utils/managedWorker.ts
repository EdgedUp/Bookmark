/**
 * Unified typed wrapper managing Web Worker lifecycles across the viewer:
 * request IDs, streaming progress callbacks, board-scoped cancellation,
 * crash/serialization teardown & reset, optional idle termination, and
 * compatibility with both real `Worker` instances and minimal test mocks.
 */

export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  addEventListener?: (type: string, listener: (ev: any) => void) => void;
  onmessage?: ((ev: any) => any) | null;
  onerror?: ((ev: any) => any) | null;
}

export interface ManagedWorkerOptions<TRes extends Record<string, any>> {
  createWorker: () => WorkerLike;
  /** Property name carrying the monotonic request ID (default `'id'`). */
  idField?: string;
  /** Terminate idle workers after this many ms with zero pending requests. */
  idleTimeoutMs?: number;
  /** Invoked when the worker terminates due to idle inactivity. */
  onIdleTerminate?: () => void;
  /** Invoked when the worker crashes (`error` or `messageerror`) and resets. */
  onCrash?: (error: Error) => void;
  /** Call `preventDefault()` on worker error events when supported. */
  preventErrorDefault?: boolean;
  /** True when a message is a non-terminal progress/stage update. */
  isProgress?: (msg: TRes) => boolean;
  onProgress?: (msg: TRes, id: number) => void;
  /** Optional synchronous callback fired when a non-progress response settles. */
  onResult?: (msg: TRes, id: number) => void;
  /** Return an error message string to reject the pending request, or null. */
  isError?: (msg: TRes) => string | null;
}

export interface ManagedWorkerSendOptions {
  /** Optional board identity tag enabling targeted `cancelBoard(boardId)`. */
  boardId?: string | number;
  /** Optional explicit request ID (defaults to client's monotonic counter). */
  id?: number;
}

export interface ManagedWorkerClient<
  TReq extends object,
  TRes extends Record<string, any>,
> {
  send(
    request: TReq,
    transfer?: Transferable[],
    onStage?: (msg: TRes) => void,
    sendOptions?: ManagedWorkerSendOptions,
  ): Promise<TRes>;
  cancelBoard(boardId: string | number, reason?: string): number;
  cancelAll(reason?: string): void;
  dispose(): void;
  readonly activeCount: number;
  readonly hasWorker: boolean;
}

interface PendingEntry<TReq extends object, TRes> {
  resolve: (msg: TRes) => void;
  reject: (err: Error) => void;
  onStage?: (msg: TRes) => void;
  boardId?: string | number;
  /** Full payload (request + id) retained so board cancellation can
   *  terminate a worker with a deep stale queue and replay survivors. */
  payload: TReq & Record<string, unknown>;
  /** Transferables are detached by the first post and cannot replay. */
  replayable: boolean;
}

/** True when the app is opened directly from disk over `file://`. */
export function isFileProtocol(): boolean {
  return typeof location !== 'undefined' && location.protocol === 'file:';
}

export function createManagedWorker<
  TReq extends object,
  TRes extends Record<string, any>,
>(options: ManagedWorkerOptions<TRes>): ManagedWorkerClient<TReq, TRes> {
  const idField = options.idField ?? 'id';
  let worker: WorkerLike | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let nextId = 0;
  const pending = new Map<number, PendingEntry<TReq, TRes>>();

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const terminateWorker = () => {
    clearIdleTimer();
    const w = worker;
    worker = null;
    if (w) {
      try {
        w.onmessage = null;
        w.onerror = null;
      } catch {
        // ignore readonly handler properties on strict Worker subclasses
      }
      try {
        w.terminate();
      } catch {
        // ignore already-terminated worker
      }
    }
  };

  const scheduleIdleIfNeeded = () => {
    clearIdleTimer();
    const timeout = options.idleTimeoutMs;
    if (!worker || pending.size > 0 || !timeout || timeout <= 0) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (worker && pending.size === 0) {
        terminateWorker();
        options.onIdleTerminate?.();
      }
    }, timeout);
  };

  const failAndReset = (reason: string, name = 'Error', isCrash = false) => {
    terminateWorker();
    const err = new Error(reason);
    err.name = name;
    if (pending.size > 0) {
      const entries = [...pending.values()];
      pending.clear();
      for (const entry of entries) entry.reject(err);
    }
    if (isCrash) {
      options.onCrash?.(err);
    }
  };

  const handleMessage = (owner: WorkerLike, data: TRes) => {
    if (worker !== owner || !data || typeof data !== 'object') return;
    const rawId = data[idField];
    if (typeof rawId !== 'number') return;
    const entry = pending.get(rawId);
    if (!entry) return;
    if (options.isProgress?.(data)) {
      entry.onStage?.(data);
      options.onProgress?.(data, rawId);
      return;
    }
    pending.delete(rawId);
    const errMsg = options.isError?.(data) ?? null;
    if (errMsg !== null) entry.reject(new Error(errMsg));
    else entry.resolve(data);
    scheduleIdleIfNeeded();
    options.onResult?.(data, rawId);
  };

  const ensureWorker = (): WorkerLike => {
    clearIdleTimer();
    if (worker) return worker;
    const w = options.createWorker();
    const onMessage = (ev: MessageEvent<TRes>) => handleMessage(w, ev.data);
    const onError = (ev?: { message?: string; preventDefault?: () => void }) => {
      if (worker !== w) return;
      if (options.preventErrorDefault) ev?.preventDefault?.();
      failAndReset(ev?.message || 'Worker error', 'Error', true);
    };
    const onMessageError = () => {
      if (worker !== w) return;
      failAndReset('Worker serialization error', 'Error', true);
    };
    if (typeof w.addEventListener === 'function') {
      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      w.addEventListener('messageerror', onMessageError);
    } else {
      w.onmessage = onMessage;
      w.onerror = onError;
    }
    worker = w;
    return w;
  };

  return {
    get activeCount() {
      return pending.size;
    },
    get hasWorker() {
      return worker !== null;
    },
    send(request, transfer = [], onStage, sendOptions) {
      return new Promise<TRes>((resolve, reject) => {
        let id: number | null = null;
        try {
          const requestedId = sendOptions?.id;
          if (typeof requestedId === 'number') {
            id = requestedId;
          } else {
            do {
              id = ++nextId;
            } while (pending.has(id));
          }
          if (pending.has(id)) {
            reject(new Error(`Duplicate worker request id ${id}`));
            return;
          }
          if (id > nextId) nextId = id;
          const w = ensureWorker();
          const payload = { ...request, [idField]: id } as TReq & Record<string, unknown>;
          pending.set(id, {
            resolve,
            reject,
            onStage,
            boardId: sendOptions?.boardId,
            payload,
            replayable: transfer.length === 0,
          });
          if (transfer.length > 0) w.postMessage(payload, transfer);
          else w.postMessage(payload);
        } catch (err) {
          if (id !== null) pending.delete(id);
          const wrapped = err instanceof Error ? err : new Error(String(err));
          scheduleIdleIfNeeded();
          reject(wrapped);
        }
      });
    },
    cancelBoard(boardId, reason = `Worker request cancelled for board ${String(boardId)}`) {
      const toCancel: Array<PendingEntry<TReq, TRes>> = [];
      for (const [id, entry] of pending) {
        if (entry.boardId === boardId) {
          pending.delete(id);
          toCancel.push(entry);
        }
      }
      if (toCancel.length === 0) {
        scheduleIdleIfNeeded();
        return 0;
      }
      // Rejecting promises alone does not stop work already queued inside
      // the worker: a deep stale queue (e.g. procedural builds for the old
      // board) would still compute sequentially ahead of the new board.
      // Terminate and recreate, replaying surviving requests with their
      // original ids. Survivors carrying transferables cannot replay
      // (buffers detached on first post), so keep that worker instead of
      // disturbing them.
      const survivors = [...pending.values()];
      if (worker && survivors.every((entry) => entry.replayable)) {
        terminateWorker();
        if (survivors.length > 0) {
          try {
            const w = ensureWorker();
            for (const entry of survivors) w.postMessage(entry.payload);
          } catch (err) {
            const wrapped = err instanceof Error ? err : new Error(String(err));
            terminateWorker();
            pending.clear();
            for (const entry of survivors) entry.reject(wrapped);
          }
        }
      }
      const err = new Error(reason);
      err.name = 'AbortError';
      for (const entry of toCancel) entry.reject(err);
      scheduleIdleIfNeeded();
      return toCancel.length;
    },
    cancelAll(reason = 'Worker request superseded') {
      failAndReset(reason, 'AbortError', false);
    },
    dispose() {
      failAndReset('Worker disposed', 'AbortError', false);
    },
  };
}
