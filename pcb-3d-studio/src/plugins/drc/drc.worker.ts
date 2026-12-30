import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  DrcCancelledError,
  runDrcChecksAsync,
  type DrcProgressEvent,
  type DrcReport,
  type DrcRuleConfig,
} from './drcEngine';

export interface DrcWorkerRunRequest {
  type?: 'run';
  id: number;
  geometry: IpcBoardGeometry;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  config: DrcRuleConfig;
}

export interface DrcWorkerCancelRequest {
  type: 'cancel';
  id: number;
}

export type DrcWorkerRequest = DrcWorkerRunRequest | DrcWorkerCancelRequest;

export interface DrcWorkerResponse {
  id: number;
  type?: 'progress' | 'result' | 'cancelled' | 'error';
  progress?: DrcProgressEvent;
  report?: DrcReport;
  cancelled?: boolean;
  error?: string;
}

const workerSelf = self as unknown as {
  postMessage: (msg: DrcWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

const cancelledIds = new Set<number>();

workerSelf.addEventListener('message', (event: MessageEvent<DrcWorkerRequest>) => {
  const data = event.data;
  if (data.type === 'cancel') {
    cancelledIds.add(data.id);
    return;
  }

  const { id, geometry, bomRows, nets, pins, config } = data;
  cancelledIds.delete(id);

  void runDrcChecksAsync(geometry, bomRows, nets, pins, config, {
    isCancelled: () => cancelledIds.has(id),
    onProgress: (progress) => {
      if (cancelledIds.has(id)) return;
      workerSelf.postMessage({ id, type: 'progress', progress });
    },
  })
    .then((report) => {
      if (cancelledIds.has(id)) {
        cancelledIds.delete(id);
        workerSelf.postMessage({ id, type: 'cancelled', cancelled: true });
        return;
      }
      workerSelf.postMessage({ id, type: 'result', report });
    })
    .catch((err) => {
      if (err instanceof DrcCancelledError || cancelledIds.has(id)) {
        cancelledIds.delete(id);
        workerSelf.postMessage({ id, type: 'cancelled', cancelled: true });
        return;
      }
      workerSelf.postMessage({
        id,
        type: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    });
});
