/**
 * Shared signals-worker client (route overlay Milestone 3).
 *
 * One worker (and one in-process fallback core) shared by the Signal
 * Path panel and the Connectivity route overlay, so the worker's
 * per-net queryPinPath topology cache is genuinely reused across
 * panels and tab switches instead of being rebuilt per panel mount.
 * The client is transport only: callers own their stale-result
 * policy through the `accept` callback (latest-per-kind tracker in
 * the Signal panel, generation + stamp guard in the route overlay),
 * evaluated when the response arrives. A response the caller no
 * longer accepts resolves to null.
 *
 * Board stamps are minted here so every panel agrees on
 * `geometryVersion` for the same geometry object identity — two
 * panels with independent counters would invalidate each other's
 * retained worker context and topology cache.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { CopperPathMetric, CopperPathQueryOptions, CopperPinRef } from './copperPathGraph';
import {
  SignalsWorkerCore,
  type PinPathQueryResult,
  type SignalsBoardStamp,
  type SignalsWorkerRequest,
  type SignalsWorkerResponse,
} from './signalsWorkerCore';

export interface SignalsWorkerSendOptions {
  /** Geometry/stackup injected only into the local fallback request
   *  (the worker request itself may omit them to reuse its retained
   *  board context). */
  fallbackGeometry?: IpcBoardGeometry | null;
  fallbackStackup?: IpcStackupData | null;
  /** Stale-result policy, evaluated on response arrival. */
  accept?: (response: SignalsWorkerResponse) => boolean;
}

export interface QueryPinPathArgs {
  stamp: SignalsBoardStamp;
  netName: string;
  fromPin: CopperPinRef | string;
  toPin: CopperPinRef | string;
  metric?: CopperPathMetric;
  options?: CopperPathQueryOptions;
  /** Include to (re)establish the worker's retained board context;
   *  omit on subsequent queries to reuse it (and its topology cache). */
  ipcGeometry?: IpcBoardGeometry | null;
  ipcStackup?: IpcStackupData | null;
}

interface PendingRequest {
  request: SignalsWorkerRequest;
  options: SignalsWorkerSendOptions;
  resolve: (response: SignalsWorkerResponse | null) => void;
}

export interface SignalsWorkerClient {
  stampFor(
    sessionId: number,
    contentHash: string | null,
    ipcGeometry: IpcBoardGeometry | null,
  ): SignalsBoardStamp;
  send(
    build: (requestId: number) => SignalsWorkerRequest,
    options?: SignalsWorkerSendOptions,
  ): Promise<SignalsWorkerResponse | null>;
  /** queryPinPath convenience: resolves the result, or null when the
   *  response was stale-dropped or the worker reported an error
   *  (error text is passed to `onError` when provided). */
  queryPinPath(
    args: QueryPinPathArgs,
    options?: SignalsWorkerSendOptions & { onError?: (message: string) => void },
  ): Promise<PinPathQueryResult | null>;
  dispose(): void;
}

export function createSignalsWorkerClient(
  workerFactory: () => Worker = () => new Worker(
    new URL('./signals.worker.ts', import.meta.url), { type: 'module' },
  ),
): SignalsWorkerClient {
  let worker: Worker | null = null;
  let workerFailed = false;
  let localCore: SignalsWorkerCore | null = null;
  let seq = 0;
  const pending = new Map<number, PendingRequest>();
  const geometryVersions = new WeakMap<object, number>();
  let geometrySeq = 0;

  const runLocal = (entry: PendingRequest): SignalsWorkerResponse | null => {
    if (!localCore) localCore = new SignalsWorkerCore();
    const { request, options } = entry;
    const localReq: SignalsWorkerRequest = request.kind === 'analyzeAll'
      ? request
      : {
        ...request,
        ipcGeometry: request.ipcGeometry ?? options.fallbackGeometry ?? null,
        ipcStackup: request.ipcStackup ?? options.fallbackStackup ?? null,
      };
    const response = localCore.handle(localReq);
    return !options.accept || options.accept(response) ? response : null;
  };

  const failWorker = () => {
    workerFailed = true;
    try { worker?.terminate(); } catch { /* already gone */ }
    worker = null;
    // Every in-flight request completes through the local core rather
    // than hanging; the shared core then retains board + topology.
    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) entry.resolve(runLocal(entry));
  };

  const ensureWorker = (): Worker | null => {
    if (workerFailed) return null;
    if (worker) return worker;
    try {
      worker = workerFactory();
    } catch {
      workerFailed = true;
      return null;
    }
    worker.addEventListener('message', (ev: MessageEvent<SignalsWorkerResponse>) => {
      const entry = pending.get(ev.data.requestId);
      if (!entry) return;
      pending.delete(ev.data.requestId);
      entry.resolve(
        !entry.options.accept || entry.options.accept(ev.data) ? ev.data : null,
      );
    });
    worker.addEventListener('error', failWorker);
    return worker;
  };

  const send: SignalsWorkerClient['send'] = (build, options = {}) => {
    const request = build(++seq);
    const entry: PendingRequest = { request, options, resolve: () => {} };
    const w = ensureWorker();
    if (!w) return Promise.resolve(runLocal(entry));
    return new Promise((resolve) => {
      entry.resolve = resolve;
      pending.set(request.requestId, entry);
      try {
        w.postMessage(request);
      } catch {
        pending.delete(request.requestId);
        failWorker();
        resolve(runLocal(entry));
      }
    });
  };

  return {
    stampFor(sessionId, contentHash, ipcGeometry) {
      let geometryVersion = 0;
      if (ipcGeometry) {
        geometryVersion = geometryVersions.get(ipcGeometry) ?? 0;
        if (!geometryVersion) {
          geometryVersion = ++geometrySeq;
          geometryVersions.set(ipcGeometry, geometryVersion);
        }
      }
      return { sessionId, contentHash, geometryVersion };
    },
    send,
    async queryPinPath(args, options = {}) {
      const { onError, ...sendOptions } = options;
      const response = await send((requestId) => ({
        kind: 'queryPinPath',
        requestId,
        stamp: args.stamp,
        netName: args.netName,
        fromPin: args.fromPin,
        toPin: args.toPin,
        metric: args.metric,
        options: args.options,
        ...(args.ipcGeometry !== undefined
          ? { ipcGeometry: args.ipcGeometry, ipcStackup: args.ipcStackup ?? null }
          : {}),
      }), sendOptions);
      if (!response) return null;
      if (response.kind === 'queryPinPath' && response.result) return response.result;
      onError?.(response.error ?? 'Pin-to-pin query failed.');
      return null;
    },
    dispose() {
      try { worker?.terminate(); } catch { /* already gone */ }
      worker = null;
      pending.clear();
      localCore = null;
    },
  };
}

let shared: SignalsWorkerClient | null = null;

/** Process-wide client: survives panel unmount/tab switches so the
 *  worker topology cache stays warm. Board-stamp changes invalidate
 *  the retained context inside the worker core itself. */
export function sharedSignalsWorkerClient(): SignalsWorkerClient {
  if (!shared) shared = createSignalsWorkerClient();
  return shared;
}
