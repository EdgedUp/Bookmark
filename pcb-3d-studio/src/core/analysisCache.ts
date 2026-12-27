import { analyzeIpc2581Conformance, type ConformanceReport } from './conformance';
import { buildConnectivityMemo, type ConnectivityGraph } from '../plugins/connectivity/connectivity';
import type { IpcBoardGeometry } from './ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from './pluginTypes';

const MAX_CACHE_ENTRIES = 4;

interface ConnCacheEntry {
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
  value: ConnectivityGraph;
}

interface ConfCacheEntry {
  rawXml: string;
  value: ConformanceReport;
}

const connCache = new Map<string, ConnCacheEntry>();
const confCache = new Map<string, ConfCacheEntry>();

function lruSet<V>(map: Map<string, V>, key: string, value: V): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function clearAnalysisCache(): void {
  connCache.clear();
  confCache.clear();
}

export function setCachedConnectivityMemo(params: {
  boardKey: string;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
  value: ConnectivityGraph;
}): void {
  lruSet(connCache, params.boardKey, {
    nets: params.nets,
    pins: params.pins,
    bomRows: params.bomRows,
    ipcGeometry: params.ipcGeometry,
    rawXml: params.rawXml,
    value: params.value,
  });
}

export function peekCachedConnectivityMemo(params: {
  boardKey: string;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
}): ConnectivityGraph | null {
  if (!params.nets.length) return null;
  const entry = connCache.get(params.boardKey);
  if (
    entry &&
    entry.nets === params.nets &&
    entry.pins === params.pins &&
    entry.bomRows === params.bomRows &&
    entry.ipcGeometry === params.ipcGeometry &&
    entry.rawXml === params.rawXml
  ) {
    // Refresh recency in LRU order.
    lruSet(connCache, params.boardKey, entry);
    return entry.value;
  }
  return null;
}

export function getCachedConnectivityMemo(params: {
  boardKey: string;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
}): ConnectivityGraph | null {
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

export function setCachedConformanceReport(
  boardKey: string,
  rawXml: string | null,
  report: ConformanceReport,
): void {
  if (!rawXml) return;
  lruSet(confCache, boardKey, { rawXml, value: report });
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
  const value = analyzeIpc2581Conformance(rawXml);
  setCachedConformanceReport(boardKey, rawXml, value);
  return value;
}
