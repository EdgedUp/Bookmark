/**
 * EMC stitching audit worker shell: stage progress, then the pure
 * engine. Cancellation is terminate+recreate from the client.
 */
import { runEmcStitchingAudit } from './emcStitching';
import type { EmcWorkerRequest, EmcWorkerResponse } from './emcWorkerClient';

const workerSelf = self as unknown as {
  postMessage: (msg: EmcWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<EmcWorkerRequest>) => {
  const { id, geometry, stackup, options } = event.data;
  workerSelf.postMessage({ id, stage: 'running' });
  try {
    const result = runEmcStitchingAudit(geometry, stackup, {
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
