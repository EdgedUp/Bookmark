import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { runDrcChecks, type DrcReport, type DrcRuleConfig } from './drcEngine';

export interface DrcWorkerRequest {
  id: number;
  geometry: IpcBoardGeometry;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  config: DrcRuleConfig;
}

export interface DrcWorkerResponse {
  id: number;
  report?: DrcReport;
  error?: string;
}

const workerSelf = self as unknown as {
  postMessage: (msg: DrcWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<DrcWorkerRequest>) => {
  const { id, geometry, bomRows, nets, pins, config } = event.data;
  try {
    const report = runDrcChecks(geometry, bomRows, nets, pins, config);
    workerSelf.postMessage({ id, report });
  } catch (err) {
    workerSelf.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
