import { analyzeIpc2581Conformance, type ConformanceReport } from './conformance';
import { buildGeometryIndexFromGlb, exportGeometryIndexData, type SerializedGeometryIndexData } from './geometryIndex';
import { normalizeIpc2581Compatibility } from './ipc2581Compatibility';
import { parseIpc2581Geometry, type IpcBoardGeometry } from './ipcGeometryParser';
import { parseIpc2581Stackup, type IpcStackupData } from './ipcStackupParser';
import {
  sanitizeIpc2581Stackup,
  summarizeStackupSanitization,
  type StackupSanitizationSummary,
} from './ipcStackupSanitizer';
import type { BomRow, NetSummary, PinSummary } from './pluginTypes';
import { buildConnectivityMemo, type ConnectivityGraph } from '../plugins/connectivity/connectivity';

export type BoardParseStage =
  | 'decoding-xml'
  | 'normalizing'
  | 'sanitizing-stackup'
  | 'parsing-geometry'
  | 'indexing-glb'
  | 'analyzing-conformance'
  | 'building-connectivity';

export type BoardParseWorkerRequest =
  | { id: number; type: 'prepare'; xmlText: string; autoRepairStackup: boolean }
  | { id: number; type: 'prepareBytes'; xmlBytes: ArrayBuffer; autoRepairStackup: boolean }
  | { id: number; type: 'parseIpc'; effectiveXmlText: string }
  | { id: number; type: 'parseGlb'; glbBytes: ArrayBuffer }
  | { id: number; type: 'analyzeConformance'; xmlText: string }
  | {
      id: number;
      type: 'buildConnectivity';
      nets: readonly NetSummary[];
      pins: readonly PinSummary[];
      bomRows: readonly BomRow[];
      ipcGeometry: IpcBoardGeometry | null;
      rawXml: string | null;
    };

export type BoardParseWorkerResponse =
  | {
      id: number;
      type: 'stage';
      stage: BoardParseStage;
    }
  | {
      id: number;
      type: 'prepare';
      xmlText?: string;
      effectiveXmlText: string;
      changed: boolean;
      drillPadsRewritten: number;
      drillNonPlated: number;
      stackupSanitization: StackupSanitizationSummary;
      parseMs: number;
    }
  | {
      id: number;
      type: 'parseIpc';
      ipcStackup: IpcStackupData;
      ipcGeometry: IpcBoardGeometry;
    }
  | {
      id: number;
      type: 'parseGlb';
      geometryData: SerializedGeometryIndexData;
    }
  | {
      id: number;
      type: 'analyzeConformance';
      report: ConformanceReport;
    }
  | {
      id: number;
      type: 'buildConnectivity';
      graph: ConnectivityGraph;
    }
  | {
      id: number;
      type: 'error';
      error: string;
    };

interface WorkerScope {
  postMessage: (msg: BoardParseWorkerResponse) => void;
  addEventListener: typeof self.addEventListener;
}

const workerSelf = self as unknown as WorkerScope;
const textDecoder = new TextDecoder('utf-8');

function runPrepare(id: number, xmlText: string, autoRepairStackup: boolean, includeRawXml: boolean): void {
  const started = performance.now();
  workerSelf.postMessage({ id, type: 'stage', stage: 'normalizing' });
  const compat = normalizeIpc2581Compatibility(xmlText);
  workerSelf.postMessage({ id, type: 'stage', stage: 'sanitizing-stackup' });
  const sanitization = sanitizeIpc2581Stackup(compat.xml);
  const stackupSanitization = summarizeStackupSanitization(sanitization);
  const effectiveXmlText =
    autoRepairStackup && sanitization.repaired ? sanitization.xml : compat.xml;
  workerSelf.postMessage({
    id,
    type: 'prepare',
    ...(includeRawXml ? { xmlText } : {}),
    effectiveXmlText,
    changed: effectiveXmlText !== xmlText,
    drillPadsRewritten: compat.drillPadsRewritten,
    drillNonPlated: compat.drillNonPlated,
    stackupSanitization,
    parseMs: performance.now() - started,
  });
}

workerSelf.addEventListener('message', (event: MessageEvent<BoardParseWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'prepare') {
      runPrepare(req.id, req.xmlText, req.autoRepairStackup, false);
      return;
    }
    if (req.type === 'prepareBytes') {
      workerSelf.postMessage({ id: req.id, type: 'stage', stage: 'decoding-xml' });
      const xmlText = textDecoder.decode(req.xmlBytes);
      runPrepare(req.id, xmlText, req.autoRepairStackup, true);
      return;
    }
    if (req.type === 'parseIpc') {
      workerSelf.postMessage({ id: req.id, type: 'stage', stage: 'parsing-geometry' });
      const ipcStackup = parseIpc2581Stackup(req.effectiveXmlText);
      const ipcGeometry = parseIpc2581Geometry(req.effectiveXmlText);
      workerSelf.postMessage({
        id: req.id,
        type: 'parseIpc',
        ipcStackup,
        ipcGeometry,
      });
      return;
    }
    if (req.type === 'parseGlb') {
      workerSelf.postMessage({ id: req.id, type: 'stage', stage: 'indexing-glb' });
      const index = buildGeometryIndexFromGlb(req.glbBytes);
      workerSelf.postMessage({
        id: req.id,
        type: 'parseGlb',
        geometryData: exportGeometryIndexData(index),
      });
      return;
    }
    if (req.type === 'analyzeConformance') {
      workerSelf.postMessage({ id: req.id, type: 'stage', stage: 'analyzing-conformance' });
      const report = analyzeIpc2581Conformance(req.xmlText);
      workerSelf.postMessage({ id: req.id, type: 'analyzeConformance', report });
      return;
    }
    if (req.type === 'buildConnectivity') {
      workerSelf.postMessage({ id: req.id, type: 'stage', stage: 'building-connectivity' });
      const graph = buildConnectivityMemo({
        nets: req.nets,
        pins: req.pins,
        bomRows: req.bomRows,
        ipcGeometry: req.ipcGeometry,
        rawXml: req.rawXml,
      });
      workerSelf.postMessage({ id: req.id, type: 'buildConnectivity', graph });
    }
  } catch (err) {
    workerSelf.postMessage({
      id: req.id,
      type: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
