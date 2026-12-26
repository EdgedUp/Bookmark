/**
 * Lightweight typed wrapper managing a Web Worker's lifecycle, request IDs,
 * optional streaming progress callbacks, cancellation, and error teardown.
 */

export interface ManagedWorkerOptions<TRes extends { id: number; type: string }> {
  createWorker: () => Worker;
  isProgress?: (msg: TRes) => boolean;
  onProgress?: (msg: TRes, id: number) => void;
  isError?: (msg: TRes) => string | null;
}

export interface ManagedWorkerClient<TReq extends object, TRes extends { id: number; type: string }> {
  send(
    request: TReq,
    transfer?: Transferable[],
    onStage?: (msg: TRes) => void,
  ): Promise<TRes>;
  cancelAll(reason?: string): void;
  dispose(): void;
  readonly activeCount: number;
}

interface PendingEntry<TRes> {
  resolve: (msg: TRes) => void;
  reject: (err: Error) => void;
  onStage?: (msg: TRes) => void;
}

export function createManagedWorker<
  TReq extends object,
  TRes extends { id: number; type: string },
>(options: ManagedWorkerOptions<TRes>): ManagedWorkerClient<TReq, TRes> {
  let worker: Worker | null = null;
  let nextId = 0;
  const pending = new Map<number, PendingEntry<TRes>>();

  const failAndReset = (reason: string, name = 'Error') => {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    if (pending.size > 0) {
      const err = new Error(reason);
      err.name = name;
      for (const entry of pending.values()) entry.reject(err);
      pending.clear();
    }
  };

  const ensureWorker = (): Worker => {
    if (worker) return worker;
    const w = options.createWorker();
    w.addEventListener('message', (ev: MessageEvent<TRes>) => {
      const data = ev.data;
      const entry = pending.get(data.id);
      if (!entry) return;
      if (options.isProgress?.(data)) {
        entry.onStage?.(data);
        options.onProgress?.(data, data.id);
        return;
      }
      pending.delete(data.id);
      const errMsg = options.isError?.(data) ?? null;
      if (errMsg !== null) entry.reject(new Error(errMsg));
      else entry.resolve(data);
    });
    w.addEventListener('error', (ev) => failAndReset(ev.message || 'Worker error'));
    w.addEventListener('messageerror', () => failAndReset('Worker serialization error'));
    worker = w;
    return w;
  };

  return {
    get activeCount() {
      return pending.size;
    },
    send(request, transfer = [], onStage) {
      return new Promise<TRes>((resolve, reject) => {
        try {
          const w = ensureWorker();
          const id = ++nextId;
          pending.set(id, { resolve, reject, onStage });
          w.postMessage({ ...request, id }, transfer);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    cancelAll(reason = 'Worker request superseded') {
      failAndReset(reason, 'AbortError');
    },
    dispose() {
      failAndReset('Worker disposed', 'AbortError');
    },
  };
}
