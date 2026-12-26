import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  analyzeSignals,
  type SignalAnalysisOptions,
  type SignalAnalysisResult,
} from './signalAnalyzer';

export interface SignalsWorkerRequest {
  id: number;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  options: SignalAnalysisOptions;
}

export interface SignalsWorkerResponse {
  id: number;
  result?: SignalAnalysisResult;
  error?: string;
}

const workerSelf = self as unknown as {
  postMessage: (msg: SignalsWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener('message', (event: MessageEvent<SignalsWorkerRequest>) => {
  const { id, ipcGeometry, ipcStackup, nets, pins, options } = event.data;
  try {
    const result = analyzeSignals(ipcGeometry, ipcStackup, nets, pins, null, options);
    workerSelf.postMessage({ id, result });
  } catch (err) {
    workerSelf.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
