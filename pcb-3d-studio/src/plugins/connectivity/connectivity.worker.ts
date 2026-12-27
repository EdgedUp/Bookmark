import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { buildConnectivityMemo, type ConnectivityGraph } from './connectivity';

export interface ConnectivityWorkerRequest {
  id: number;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
}

export interface ConnectivityWorkerResponse {
  id: number;
  stage?: string;
  graph?: ConnectivityGraph;
  error?: string;
}

const workerSelf = self as unknown as {
  postMessage: (msg: ConnectivityWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<ConnectivityWorkerRequest>) => {
  const { id, nets, pins, bomRows, ipcGeometry, rawXml } = event.data;
  try {
    const graph = buildConnectivityMemo({
      nets,
      pins,
      bomRows,
      ipcGeometry,
      rawXml,
      onProgress: (stage) => {
        workerSelf.postMessage({ id, stage });
      },
    });
    workerSelf.postMessage({ id, graph });
  } catch (err) {
    workerSelf.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
