/**
 * PDN audit worker client: runs the pure engine off the main thread
 * for large boards, with stage progress and cancellation (terminate
 * + recreate via the managed worker). Falls back to in-process
 * execution on file:// or worker failure — board loading over
 * file:// must keep working.
 */
import {
  createManagedWorker, isFileProtocol, type ManagedWorkerClient,
} from '../../utils/managedWorker';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import {
  runPdnDecouplingAudit, type PdnAuditResult, type PdnOptions,
} from './pdnDecoupling';

export interface PdnWorkerRequest {
  id: number;
  geometry: IpcBoardGeometry | null;
  options: Omit<PdnOptions, 'removedRefDes'> & { removedRefDes?: string[] };
}
export type PdnWorkerResponse =
  | { id: number; stage: 'running' }
  | { id: number; stage: 'done'; result: PdnAuditResult }
  | { id: number; stage: 'error'; message: string };

export interface PdnWorkerClient {
  run(
    geometry: IpcBoardGeometry | null,
    options: PdnOptions,
    onStage?: (stage: string) => void,
  ): Promise<PdnAuditResult>;
  cancel(): void;
  dispose(): void;
}

export function createPdnWorkerClient(
  workerFactory?: () => Worker,
): PdnWorkerClient {
  const createWorker = workerFactory
    ?? (() => new Worker(new URL('./pdn.worker.ts', import.meta.url), { type: 'module' }));
  const fileProtocol = workerFactory === undefined && isFileProtocol();
  let disposed = false;
  // Per-run cancel token: a shared boolean lets a canceled run
  // resurrect when the next run resets the flag.
  let currentToken: { cancelled: boolean } | null = null;
  const client: ManagedWorkerClient<PdnWorkerRequest, PdnWorkerResponse> =
    createManagedWorker<PdnWorkerRequest, PdnWorkerResponse>({
      createWorker,
      idleTimeoutMs: 60_000,
      isProgress: (msg) => msg.stage === 'running',
      isError: (msg) => (msg.stage === 'error' ? msg.message : null),
      onCrash: () => { /* next run retries a fresh worker */ },
    });
  const runLocal = (
    geometry: IpcBoardGeometry | null,
    options: PdnOptions,
  ) => runPdnDecouplingAudit(geometry, options);
  return {
    async run(geometry, options, onStage) {
      if (disposed) throw new Error('PDN worker disposed');
      const token = { cancelled: false };
      currentToken = token;
      const cancelError = () => {
        const e = new Error('PDN audit canceled');
        e.name = 'PdnCanceledError';
        return e;
      };
      const runLocalCancellable = async (stage: string) => {
        onStage?.(stage);
        // Yield so the running state paints before the synchronous run.
        await new Promise((r) => setTimeout(r, 0));
        if (token.cancelled || disposed) throw cancelError();
        const r = runLocal(geometry, options);
        if (token.cancelled || disposed) throw cancelError();
        return r;
      };
      if (fileProtocol) return runLocalCancellable('running (main thread — cancel unavailable)');
      onStage?.('running');
      let workerStarted = false;
      try {
        const { removedRefDes, ...rest } = options;
        // Strip fields the engine never reads (traces, packages,
        // netPins dominate structured-clone cost on large boards).
        const payloadGeometry = geometry ? {
          ...geometry, traces: [], packages: [], netPins: {},
        } : null;
        const response = await client.send({
          id: 0, geometry: payloadGeometry,
          options: { ...rest, removedRefDes: removedRefDes ? [...removedRefDes] : undefined },
        } as PdnWorkerRequest, [], (msg) => {
          if (msg.stage === 'running') workerStarted = true;
          onStage?.(msg.stage);
        });
        if (response.stage !== 'done') throw new Error('PDN worker protocol error');
        return response.result;
      } catch (err) {
        if (token.cancelled) throw cancelError();
        if (disposed
          || (err instanceof Error && err.name === 'PdnCanceledError')
          || (err instanceof Error && /PDN audit canceled/.test(err.message))) {
          throw err;
        }
        // Only construction/clone failure (before the worker's
        // 'running' stage) falls back to the main thread. An engine
        // error or crash mid-run is surfaced — re-running the same
        // audit synchronously would freeze the UI and likely throw
        // again. The next run retries a fresh worker.
        if (workerStarted) {
          // Engine error/crash: terminate so the next run gets a
          // fresh worker instead of a possibly wedged one.
          client.cancelAll('PDN worker reset after error');
          throw err;
        }
        return runLocalCancellable('running (main thread fallback — cancel unavailable)');
      }
    },
    cancel() {
      if (currentToken) currentToken.cancelled = true;
      client.cancelAll('PDN audit canceled');
    },
    dispose() { disposed = true; client.dispose(); },
  };
}
