/**
 * Test coverage audit worker client: runs the pure engine off the main thread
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
  runTestCoverageAudit, type TestcovAuditResult, type TestcovOptions,
} from './testCoverage';

export interface TestcovWorkerRequest {
  id: number;
  geometry: IpcBoardGeometry | null;
  options: Omit<TestcovOptions, 'removedRefDes'> & { removedRefDes?: string[] };
}
export type TestcovWorkerResponse =
  | { id: number; stage: 'running' }
  | { id: number; stage: 'done'; result: TestcovAuditResult }
  | { id: number; stage: 'error'; message: string };

export interface TestcovWorkerClient {
  run(
    geometry: IpcBoardGeometry | null,
    options: TestcovOptions,
    onStage?: (stage: string) => void,
  ): Promise<TestcovAuditResult>;
  cancel(): void;
  dispose(): void;
}

export function createTestcovWorkerClient(
  workerFactory?: () => Worker,
): TestcovWorkerClient {
  const createWorker = workerFactory
    ?? (() => new Worker(new URL('./testcov.worker.ts', import.meta.url), { type: 'module' }));
  const fileProtocol = workerFactory === undefined && isFileProtocol();
  let disposed = false;
  // Per-run cancel token: a shared boolean lets a canceled run
  // resurrect when the next run resets the flag.
  let currentToken: { cancelled: boolean } | null = null;
  const client: ManagedWorkerClient<TestcovWorkerRequest, TestcovWorkerResponse> =
    createManagedWorker<TestcovWorkerRequest, TestcovWorkerResponse>({
      createWorker,
      idleTimeoutMs: 60_000,
      isProgress: (msg) => msg.stage === 'running',
      isError: (msg) => (msg.stage === 'error' ? msg.message : null),
      onCrash: () => { /* next run retries a fresh worker */ },
    });
  const runLocal = (
    geometry: IpcBoardGeometry | null,
    options: TestcovOptions,
  ) => runTestCoverageAudit(geometry, options);
  return {
    async run(geometry, options, onStage) {
      if (disposed) throw new Error('Testcov worker disposed');
      const token = { cancelled: false };
      currentToken = token;
      const cancelError = () => {
        const e = new Error('Test coverage audit canceled');
        e.name = 'TestcovCanceledError';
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
        // Strip packages (engine never reads them; they dominate
        // structured-clone cost). Traces/polygons stay: clearance
        // checks other-net copper.
        const payloadGeometry = geometry ? {
          ...geometry, packages: [],
        } : null;
        const response = await client.send({
          id: 0, geometry: payloadGeometry,
          options: { ...rest, removedRefDes: removedRefDes ? [...removedRefDes] : undefined },
        } as TestcovWorkerRequest, [], (msg) => {
          if (msg.stage === 'running') workerStarted = true;
          onStage?.(msg.stage);
        });
        if (response.stage !== 'done') throw new Error('Testcov worker protocol error');
        return response.result;
      } catch (err) {
        if (token.cancelled) throw cancelError();
        if (disposed
          || (err instanceof Error && err.name === 'TestcovCanceledError')
          || (err instanceof Error && /Test coverage audit canceled/.test(err.message))) {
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
          client.cancelAll('Testcov worker reset after error');
          throw err;
        }
        return runLocalCancellable('running (main thread fallback — cancel unavailable)');
      }
    },
    cancel() {
      if (currentToken) currentToken.cancelled = true;
      client.cancelAll('Test coverage audit canceled');
    },
    dispose() { disposed = true; client.dispose(); },
  };
}
