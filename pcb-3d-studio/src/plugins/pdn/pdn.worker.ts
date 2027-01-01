/**
 * PDN decoupling audit worker shell: stage progress, then the pure
 * engine. Cancellation is terminate+recreate from the client.
 */
import { runPdnDecouplingAudit } from './pdnDecoupling';
import type { PdnWorkerRequest, PdnWorkerResponse } from './pdnWorkerClient';

const workerSelf = self as unknown as {
  postMessage: (msg: PdnWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<PdnWorkerRequest>) => {
  const { id, geometry, options } = event.data;
  workerSelf.postMessage({ id, stage: 'running' });
  try {
    const result = runPdnDecouplingAudit(geometry, {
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
