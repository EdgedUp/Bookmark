import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  clearDrcIndexCache,
  DrcCancelledError,
  runDrcChecksAsync,
  type DrcProgressEvent,
  type DrcReport,
  type DrcRuleConfig,
} from './drcEngine';

export interface DrcWorkerRunRequest {
  type?: 'run';
  id: number;
  boardKey?: number;
  geometry?: IpcBoardGeometry;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  config: DrcRuleConfig;
}

export interface DrcWorkerCancelRequest {
  type: 'cancel';
  id: number;
}

/** Drop retained board geometry + its cached indexes (board swap / idle). */
export interface DrcWorkerReleaseRequest {
  type: 'release';
}

export type DrcWorkerRequest = DrcWorkerRunRequest | DrcWorkerCancelRequest | DrcWorkerReleaseRequest;

export interface DrcWorkerResponse {
  id: number;
  type?: 'progress' | 'result' | 'cancelled' | 'error';
  progress?: DrcProgressEvent;
  report?: DrcReport;
  cancelled?: boolean;
  error?: string;
  /** Machine-readable error kind so the host can recover (resend geometry). */
  code?: 'missing-geometry';
}

/**
 * Message handler with bounded bookkeeping: a cancel for an unknown or
 * already-finished id is ignored instead of leaking into a permanent set,
 * and both sets are cleaned when a run settles. The host also terminates
 * the worker on cancel, so this is the cooperative path between rules.
 *
 * Also retains the single most recent keyed `geometry` so repeat DRC runs
 * on the same board reuse the worker's WeakMap spatial index cache without
 * re-cloning the full geometry across the worker boundary. Retention is
 * bounded: a `release` message, a board swap, or host idle-termination
 * drops the geometry and evicts its cached indexes.
 */
export function createDrcWorkerHandler(postMessage: (msg: DrcWorkerResponse) => void) {
  const activeIds = new Set<number>();
  const cancelledIds = new Set<number>();
  let cachedBoardKey: number | null = null;
  let cachedGeometry: IpcBoardGeometry | null = null;

  const releaseCachedGeometry = (): void => {
    if (cachedGeometry) clearDrcIndexCache(cachedGeometry);
    cachedBoardKey = null;
    cachedGeometry = null;
  };

  const handle = (data: DrcWorkerRequest): void => {
    if (data.type === 'release') {
      releaseCachedGeometry();
      return;
    }
    if (data.type === 'cancel') {
      if (activeIds.has(data.id)) cancelledIds.add(data.id);
      return;
    }

    const { id, boardKey, bomRows, nets, pins, config } = data;
    let geometry: IpcBoardGeometry | null = data.geometry ?? null;
    if (geometry) {
      if (cachedGeometry && cachedGeometry !== geometry) {
        // Board swap: evict the previous board's indexes immediately.
        clearDrcIndexCache(cachedGeometry);
      }
      if (boardKey !== undefined) {
        cachedBoardKey = boardKey;
        cachedGeometry = geometry;
      } else {
        cachedBoardKey = null;
        cachedGeometry = null;
      }
    } else if (boardKey !== undefined && boardKey === cachedBoardKey) {
      geometry = cachedGeometry;
    }
    if (!geometry) {
      postMessage({
        id,
        type: 'error',
        error: 'DRC worker missing board geometry for cached boardKey',
        code: 'missing-geometry',
      });
      return;
    }

    activeIds.add(id);
    cancelledIds.delete(id);

    void runDrcChecksAsync(geometry, bomRows, nets, pins, config, {
      isCancelled: () => cancelledIds.has(id),
      onProgress: (progress) => {
        if (cancelledIds.has(id)) return;
        postMessage({ id, type: 'progress', progress });
      },
    })
      .then((report) => {
        if (cancelledIds.has(id)) {
          postMessage({ id, type: 'cancelled', cancelled: true });
          return;
        }
        postMessage({ id, type: 'result', report });
      })
      .catch((err) => {
        if (err instanceof DrcCancelledError || cancelledIds.has(id)) {
          postMessage({ id, type: 'cancelled', cancelled: true });
          return;
        }
        postMessage({
          id,
          type: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        activeIds.delete(id);
        cancelledIds.delete(id);
      });
  };

  return {
    handle,
    activeCount: () => activeIds.size,
    cancelledCount: () => cancelledIds.size,
    cachedBoardKey: () => cachedBoardKey,
  };
}

const workerSelf = (typeof self !== 'undefined' ? self : null) as unknown as {
  postMessage: (msg: DrcWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
} | null;

if (workerSelf && typeof workerSelf.addEventListener === 'function') {
  const handler = createDrcWorkerHandler((msg) => workerSelf.postMessage(msg));
  workerSelf.addEventListener('message', (event: MessageEvent<DrcWorkerRequest>) => {
    handler.handle(event.data);
  });
}
