/**
 * Analysis cache facade: re-exports the lightweight LRU store from
 * `analysisCacheStore.ts` plus synchronous compute-on-miss helpers used by
 * lazy inspector panels.
 */
import { analyzeIpc2581Conformance, type ConformanceReport } from './conformance';
import { buildConnectivityMemo, type ConnectivityGraph } from '../plugins/connectivity/connectivity';
import {
  confCache,
  lruSet,
  peekCachedConnectivityMemo,
  preparedConfCache,
  setCachedConformanceReport,
  setCachedConnectivityMemo,
  type ConnCacheKey,
} from './analysisCacheStore';

export {
  clearAnalysisCache,
  clearPendingConnectivityMemo,
  getPendingConnectivityMemo,
  peekCachedConnectivityMemo,
  registerPendingConnectivityMemo,
  setCachedConformanceReport,
  setCachedConnectivityMemo,
  setPreparedConformanceInputs,
} from './analysisCacheStore';

export function getCachedConnectivityMemo(params: ConnCacheKey): ConnectivityGraph | null {
  if (!params.nets.length) return null;
  const cached = peekCachedConnectivityMemo(params);
  if (cached) return cached;
  const value = buildConnectivityMemo({
    nets: params.nets,
    pins: params.pins,
    bomRows: params.bomRows,
    ipcGeometry: params.ipcGeometry,
    rawXml: params.rawXml,
  });
  setCachedConnectivityMemo({ ...params, value });
  return value;
}

export function getCachedConformanceReport(
  boardKey: string,
  rawXml: string | null,
): ConformanceReport | null {
  if (!rawXml) return null;
  const entry = confCache.get(boardKey);
  if (entry && entry.rawXml === rawXml) {
    lruSet(confCache, boardKey, entry);
    return entry.value;
  }
  const stash = preparedConfCache.get(boardKey);
  const value = analyzeIpc2581Conformance(
    rawXml,
    stash && stash.rawXml === rawXml ? stash.prepared : undefined,
  );
  setCachedConformanceReport(boardKey, rawXml, value);
  return value;
}
