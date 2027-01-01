/**
 * Test coverage audit worker shell: stage progress, then the pure
 * engine. Cancellation is terminate+recreate from the client.
 */
import { runTestCoverageAudit } from './testCoverage';
import type { TestcovWorkerRequest, TestcovWorkerResponse } from './testcovWorkerClient';

const workerSelf = self as unknown as {
  postMessage: (msg: TestcovWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<TestcovWorkerRequest>) => {
  const id = typeof event.data?.id === 'number' ? event.data.id : 0;
  try {
    const { geometry, options } = event.data;
    if (!options || typeof options !== 'object') {
      throw new Error('Testcov worker protocol error: missing options');
    }
    workerSelf.postMessage({ id, stage: 'running' });
    const result = runTestCoverageAudit(geometry, {
      ...options,
      removedRefDes: options.removedRefDes
        ? new Set(options.removedRefDes) : undefined,
    });
    workerSelf.postMessage({ id, stage: 'done', result });
  } catch (err) {
    workerSelf.postMessage({
      id, stage: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
