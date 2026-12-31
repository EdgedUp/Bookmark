/**
 * EMC audit worker client: runs the pure engine off the main thread
 * for large boards, with stage progress and cancellation (terminate
 * + recreate via the managed worker). Falls back to in-process
 * execution on file:// or worker failure — board loading over
 * file:// must keep working.
 */
import {
  createManagedWorker, isFileProtocol, type ManagedWorkerClient,
} from '../../utils/managedWorker';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import {
  runEmcStitchingAudit, type EmcAuditResult, type EmcOptions,
} from './emcStitching';

export interface EmcWorkerRequest {
  id: number;
  geometry: IpcBoardGeometry | null;
  stackup: IpcStackupData | null;
  options: Omit<EmcOptions, 'removedRefDes'> & { removedRefDes?: string[] };
}
export type EmcWorkerResponse =
  | { id: number; stage: 'running' }
  | { id: number; stage: 'done'; result: EmcAuditResult }
  | { id: number; stage: 'error'; message: string };

export interface EmcWorkerClient {
  run(
    geometry: IpcBoardGeometry | null,
    stackup: IpcStackupData | null,
    options: EmcOptions,
    onStage?: (stage: string) => void,
  ): Promise<EmcAuditResult>;
  cancel(): void;
  dispose(): void;
}

export function createEmcWorkerClient(
  workerFactory?: () => Worker,
): EmcWorkerClient {
  const createWorker = workerFactory
    ?? (() => new Worker(new URL('./emc.worker.ts', import.meta.url), { type: 'module' }));
  const fileProtocol = workerFactory === undefined && isFileProtocol();
  let disposed = false;
  let cancelRequested = false;
  const client: ManagedWorkerClient<EmcWorkerRequest, EmcWorkerResponse> =
    createManagedWorker<EmcWorkerRequest, EmcWorkerResponse>({
      createWorker,
      idleTimeoutMs: 60_000,
      isProgress: (msg) => msg.stage === 'running',
      isError: (msg) => (msg.stage === 'error' ? msg.message : null),
      onCrash: () => { /* next run retries a fresh worker */ },
    });
  const runLocal = (
    geometry: IpcBoardGeometry | null,
    stackup: IpcStackupData | null,
    options: EmcOptions,
  ) => runEmcStitchingAudit(geometry, stackup, options);
  return {
    async run(geometry, stackup, options, onStage) {
      if (disposed) throw new Error('EMC worker disposed');
      cancelRequested = false;
      const runLocalCancellable = async (stage: string) => {
        onStage?.(stage);
        // Yield so the running state paints before the synchronous run.
        await new Promise((r) => setTimeout(r, 0));
        if (cancelRequested || disposed) throw new Error('EMC audit canceled');
        return runLocal(geometry, stackup, options);
      };
      if (fileProtocol) return runLocalCancellable('running (main thread)');
      onStage?.('running');
      let workerStarted = false;
      try {
        const { removedRefDes, ...rest } = options;
        const response = await client.send({
          id: 0, geometry, stackup,
          options: { ...rest, removedRefDes: removedRefDes ? [...removedRefDes] : undefined },
        } as EmcWorkerRequest, [], (msg) => {
          if (msg.stage === 'running') workerStarted = true;
          onStage?.(msg.stage);
        });
        if (response.stage !== 'done') throw new Error('EMC worker protocol error');
        return response.result;
      } catch (err) {
        if (disposed || cancelRequested
          || (err instanceof Error && /cancel/i.test(err.message))) throw err;
        // Only construction/clone failure (before the worker's
        // 'running' stage) falls back to the main thread. An engine
        // error or crash mid-run is surfaced — re-running the same
        // audit synchronously would freeze the UI and likely throw
        // again. The next run retries a fresh worker.
        if (workerStarted) throw err;
        return runLocalCancellable('running (main thread fallback)');
      }
    },
    cancel() { cancelRequested = true; client.cancelAll('EMC audit canceled'); },
    dispose() { disposed = true; client.dispose(); },
  };
}
