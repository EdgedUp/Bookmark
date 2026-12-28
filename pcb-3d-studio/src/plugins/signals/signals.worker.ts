/**
 * Signals worker shell: analyzeAll (board summary), queryPinPath and
 * analyzeDiffPair (on-demand copper paths) over the pure
 * {@link SignalsWorkerCore}. All protocol/cache logic lives in the core
 * so it is unit-testable without Worker globals.
 */
import {
  SignalsWorkerCore,
  type LegacySignalsWorkerRequest,
  type SignalsWorkerRequest,
  type SignalsWorkerResponse,
} from './signalsWorkerCore';

export type {
  AnalyzeAllRequest, AnalyzeDiffPairRequest, DiffPairEndpoints, DiffPairPathResult,
  LegacySignalsWorkerRequest, PerfTier, PinPathQueryResult, QueryPinPathRequest,
  QueryTiming, SignalsBoardStamp, SignalsCacheStats, SignalsRequestKind,
  SignalsWorkerRequest, SignalsWorkerResponse,
} from './signalsWorkerCore';
export { perfTierForSegmentCount, SignalsRequestTracker, stampsEqual } from './signalsWorkerCore';

const core = new SignalsWorkerCore();

const workerSelf = self as unknown as {
  postMessage: (msg: SignalsWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
};

workerSelf.addEventListener(
  'message',
  (event: MessageEvent<SignalsWorkerRequest | LegacySignalsWorkerRequest>) => {
    workerSelf.postMessage(core.handle(event.data));
  },
);
