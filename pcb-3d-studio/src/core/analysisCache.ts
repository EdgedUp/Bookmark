import { analyzeIpc2581Conformance, type ConformanceReport } from './conformance';
import { buildConnectivityMemo, type ConnectivityGraph } from '../plugins/connectivity/connectivity';
import type { IpcBoardGeometry } from './ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from './pluginTypes';

let lastConnKey = '';
let lastConnInputs: {
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
} | null = null;
let lastConnValue: ConnectivityGraph | null = null;

export function setCachedConnectivityMemo(params: {
  boardKey: string;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  bomRows: readonly BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml: string | null;
  value: ConnectivityGraph;
}): void {
  lastConnKey = params.boardKey;
  lastConnInputs = {
    nets: params.nets,
    pins: params.pins,
    bomRows: params.bomRows,
    ipcGeometry: params.ipcGeometry,
    rawXml: params.rawXml,
  };
  lastConnValue = params.value;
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
  if (
    lastConnValue &&
    lastConnInputs &&
    lastConnKey === params.boardKey &&
    lastConnInputs.nets === params.nets &&
    lastConnInputs.pins === params.pins &&
    lastConnInputs.bomRows === params.bomRows &&
    lastConnInputs.ipcGeometry === params.ipcGeometry &&
    lastConnInputs.rawXml === params.rawXml
  ) {
    return lastConnValue;
  }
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

let lastConfKey = '';
let lastConfXml: string | null = null;
let lastConfValue: ConformanceReport | null = null;

export function setCachedConformanceReport(
  boardKey: string,
  rawXml: string | null,
  report: ConformanceReport,
): void {
  lastConfKey = boardKey;
  lastConfXml = rawXml;
  lastConfValue = report;
}

export function getCachedConformanceReport(
  boardKey: string,
  rawXml: string | null,
): ConformanceReport | null {
  if (!rawXml) return null;
  if (lastConfValue && lastConfKey === boardKey && lastConfXml === rawXml) {
    return lastConfValue;
  }
  const value = analyzeIpc2581Conformance(rawXml);
  setCachedConformanceReport(boardKey, rawXml, value);
  return value;
}
