/**
 * Lightweight in-memory LRU cache store for connectivity and conformance
 * results. Deliberately free of runtime imports from `connectivity.ts`,
 * `conformance.ts`, `ipcStackupSanitizer.ts`, and `ipc2581Compatibility.ts`
 * so the entry chunk (`useBoardLoader`) does not eagerly pull those analysis
 * engines into initial paint.
 */
import type { ConformanceReport } from './conformanceTypes';
import type { PreparedConformanceInputs } from './conformance';
import type { ConnectivityGraph } from '../plugins/connectivity/connectivity';
import {
  idbClearAnalysisCache,
  savePersistedConformanceReport,
  savePersistedConnectivityGraph,
} from './analysisIdbCache';
import type { IpcBoardGeometry } from './ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from './pluginTypes';
import { isValidBoardKey } from '../utils/boardStorage';

const MAX_CACHE_ENTRIES = 4;

export interface ConnCacheKey {
  boardKey: string;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
}

export interface ConnCacheEntry extends Omit<ConnCacheKey, 'boardKey'> {
  value: ConnectivityGraph;
}

interface PendingConnEntry extends Omit<ConnCacheKey, 'boardKey'> {
  promise: Promise<ConnectivityGraph | null>;
}

export interface ConfCacheEntry {
  rawXml: string;
  value: ConformanceReport;
}

export const connCache = new Map<string, ConnCacheEntry>();
export const pendingConnCache = new Map<string, PendingConnEntry>();
export const confCache = new Map<string, ConfCacheEntry>();
export const preparedConfCache = new Map<string, { rawXml: string; prepared: PreparedConformanceInputs }>();

export function matchesConnKey(
  entry: Omit<ConnCacheKey, 'boardKey'> | undefined,
  params: ConnCacheKey,
): boolean {
  return Boolean(
    entry &&
    entry.nets === params.nets &&
    entry.pins === params.pins &&
    entry.bomRows === params.bomRows &&
    entry.ipcGeometry === params.ipcGeometry &&
    entry.rawXml === params.rawXml,
  );
}

export function lruSet<V>(map: Map<string, V>, key: string, value: V): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/** Stash prepare-stage results so a later synchronous conformance run for
 * the same board/XML skips duplicate compatibility + sanitization scans. */
export function setPreparedConformanceInputs(
  boardKey: string,
  rawXml: string,
  prepared: PreparedConformanceInputs,
): void {
  lruSet(preparedConfCache, boardKey, { rawXml, prepared });
}

export function clearAnalysisCache(): void {
  connCache.clear();
  pendingConnCache.clear();
  confCache.clear();
  preparedConfCache.clear();
  void idbClearAnalysisCache();
}

export function registerPendingConnectivityMemo(
  params: ConnCacheKey & { promise: Promise<ConnectivityGraph | null> },
): void {
  const entry: PendingConnEntry = {
    nets: params.nets,
    pins: params.pins,
    bomRows: params.bomRows,
    ipcGeometry: params.ipcGeometry,
    rawXml: params.rawXml,
    promise: params.promise,
  };
  pendingConnCache.set(params.boardKey, entry);
  void params.promise.finally(() => {
    if (pendingConnCache.get(params.boardKey) === entry) {
      pendingConnCache.delete(params.boardKey);
    }
  });
}

export function getPendingConnectivityMemo(
  params: ConnCacheKey,
): Promise<ConnectivityGraph | null> | null {
  if (!params.nets.length) return null;
  const entry = pendingConnCache.get(params.boardKey);
  return matchesConnKey(entry, params) ? entry!.promise : null;
}

export function clearPendingConnectivityMemo(boardKey?: string): void {
  if (boardKey) pendingConnCache.delete(boardKey);
  else pendingConnCache.clear();
}

export function setCachedConnectivityMemo(params: ConnCacheKey & { value: ConnectivityGraph }): void {
  lruSet(connCache, params.boardKey, {
    nets: params.nets,
    pins: params.pins,
    bomRows: params.bomRows,
    ipcGeometry: params.ipcGeometry,
    rawXml: params.rawXml,
    value: params.value,
  });
  pendingConnCache.delete(params.boardKey);
  if (isValidBoardKey(params.boardKey)) {
    void savePersistedConnectivityGraph(params.boardKey, params.value);
  }
}

export function peekCachedConnectivityMemo(params: ConnCacheKey): ConnectivityGraph | null {
  if (!params.nets.length) return null;
  const entry = connCache.get(params.boardKey);
  if (matchesConnKey(entry, params)) {
    lruSet(connCache, params.boardKey, entry!);
    return entry!.value;
  }
  return null;
}

export function setCachedConformanceReport(
  boardKey: string,
  rawXml: string | null,
  report: ConformanceReport,
): void {
  if (!rawXml) return;
  lruSet(confCache, boardKey, { rawXml, value: report });
  if (isValidBoardKey(boardKey)) {
    void savePersistedConformanceReport(boardKey, report);
  }
}
