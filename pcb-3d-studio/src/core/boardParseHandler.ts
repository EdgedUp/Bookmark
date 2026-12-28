import {
  analyzeIpc2581Conformance,
  type ConformanceReport,
  type PreparedConformanceInputs,
} from './conformance';
import {
  buildConversionDiagnosticBundle,
  type ConversionDiagnosticBundle,
  type GlbLayerZRange,
} from './conversionDiagnostics';
import { buildGeometryIndexFromGlb, exportGeometryIndexData, type SerializedGeometryIndexData } from './geometryIndex';
import { normalizeIpc2581Compatibility } from './ipc2581Compatibility';
import { parseIpc2581Geometry, type IpcBoardGeometry } from './ipcGeometryParser';
import { parseIpc2581Stackup, type IpcStackupData } from './ipcStackupParser';
import { createXmlTokenStream } from './ipcXmlScanner';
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
  | 'building-connectivity'
  | 'building-diagnostics';

export type BoardParseWorkerRequest =
  | { id: number; type: 'prepare'; xmlText: string; autoRepairStackup: boolean }
  | { id: number; type: 'prepareBytes'; xmlBytes: ArrayBuffer; autoRepairStackup: boolean }
  | { id: number; type: 'parseIpc'; effectiveXmlText: string }
  | { id: number; type: 'parseGlb'; glbBytes: ArrayBuffer }
  | { id: number; type: 'analyzeConformance'; xmlText: string; prepared?: PreparedConformanceInputs }
  | {
      id: number;
      type: 'buildConnectivity';
      nets: readonly NetSummary[];
      pins: readonly PinSummary[];
      bomRows: readonly BomRow[];
      ipcGeometry: IpcBoardGeometry | null;
      rawXml: string | null;
    }
  | {
      id: number;
      type: 'warmAnalyses';
      xmlText: string;
      prepared?: PreparedConformanceInputs;
      includeConformance: boolean;
      connectivity: {
        nets: readonly NetSummary[];
        pins: readonly PinSummary[];
        bomRows: readonly BomRow[];
        ipcGeometry: IpcBoardGeometry | null;
      } | null;
    }
  | {
      id: number;
      type: 'buildDiagnostics';
      rawXmlText: string | null;
      warnings: Parameters<typeof buildConversionDiagnosticBundle>[0]['warnings'];
      fileName: string | null;
      boardName: string | null;
      glbBytes: ArrayBuffer | null;
      glbLayers?: GlbLayerZRange[];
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
      compatibility: PreparedConformanceInputs['compatibility'];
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
      type: 'warmAnalyses';
      report?: ConformanceReport;
      graph?: ConnectivityGraph;
    }
  | {
      id: number;
      type: 'buildDiagnostics';
      bundle: ConversionDiagnosticBundle;
    }
  | {
      id: number;
      type: 'error';
      error: string;
    };

const textDecoder = new TextDecoder('utf-8');

function runPrepare(
  id: number,
  xmlText: string,
  autoRepairStackup: boolean,
  includeRawXml: boolean,
  emit: (msg: BoardParseWorkerResponse) => void,
): void {
  const started = performance.now();
  emit({ id, type: 'stage', stage: 'normalizing' });
  const compat = normalizeIpc2581Compatibility(xmlText);
  emit({ id, type: 'stage', stage: 'sanitizing-stackup' });
  const sanitization = sanitizeIpc2581Stackup(compat.xml);
  const stackupSanitization = summarizeStackupSanitization(sanitization);
  const effectiveXmlText =
    autoRepairStackup && sanitization.repaired ? sanitization.xml : compat.xml;
  emit({
    id,
    type: 'prepare',
    ...(includeRawXml ? { xmlText } : {}),
    effectiveXmlText,
    changed: effectiveXmlText !== xmlText,
    drillPadsRewritten: compat.drillPadsRewritten,
    drillNonPlated: compat.drillNonPlated,
    compatibility: {
      pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
      ordinalPinPackages: compat.ordinalPinPackages,
      ordinalPinsNormalized: compat.ordinalPinsNormalized,
      drillPrimitiveRefsUnresolved: compat.drillPrimitiveRefsUnresolved,
    },
    stackupSanitization,
    parseMs: performance.now() - started,
  });
}

/**
 * Pure message handler shared between `boardParse.worker.ts` and unit tests.
 */
export function handleBoardParseRequest(
  req: BoardParseWorkerRequest,
  emit: (msg: BoardParseWorkerResponse) => void,
): void {
  try {
    if (req.type === 'prepare') {
      runPrepare(req.id, req.xmlText, req.autoRepairStackup, false, emit);
      return;
    }
    if (req.type === 'prepareBytes') {
      emit({ id: req.id, type: 'stage', stage: 'decoding-xml' });
      const xmlText = textDecoder.decode(req.xmlBytes);
      runPrepare(req.id, xmlText, req.autoRepairStackup, true, emit);
      return;
    }
    if (req.type === 'parseIpc') {
      emit({ id: req.id, type: 'stage', stage: 'parsing-geometry' });
      // One shared token stream for both parsers, bound to the exact
      // effective (post-compatibility/sanitization) string in this
      // request. It cannot be built in runPrepare: prepare/parseIpc are
      // separate worker messages and tokens do not cross postMessage.
      const tokenStream = createXmlTokenStream(req.effectiveXmlText);
      const ipcStackup = parseIpc2581Stackup(tokenStream);
      const ipcGeometry = parseIpc2581Geometry(tokenStream);
      emit({ id: req.id, type: 'parseIpc', ipcStackup, ipcGeometry });
      return;
    }
    if (req.type === 'parseGlb') {
      emit({ id: req.id, type: 'stage', stage: 'indexing-glb' });
      const index = buildGeometryIndexFromGlb(req.glbBytes);
      emit({ id: req.id, type: 'parseGlb', geometryData: exportGeometryIndexData(index) });
      return;
    }
    if (req.type === 'analyzeConformance') {
      emit({ id: req.id, type: 'stage', stage: 'analyzing-conformance' });
      const report = analyzeIpc2581Conformance(req.xmlText, req.prepared);
      emit({ id: req.id, type: 'analyzeConformance', report });
      return;
    }
    if (req.type === 'buildConnectivity') {
      emit({ id: req.id, type: 'stage', stage: 'building-connectivity' });
      const graph = buildConnectivityMemo({
        nets: req.nets,
        pins: req.pins,
        bomRows: req.bomRows,
        ipcGeometry: req.ipcGeometry,
        rawXml: req.rawXml,
      });
      emit({ id: req.id, type: 'buildConnectivity', graph });
      return;
    }
    if (req.type === 'warmAnalyses') {
      // Final 7d/7e activation: when both raw-XML analyses are needed,
      // tokenize the exact raw string once in this worker and hand the
      // same raw-bound stream to conformance + connectivity. This is
      // what makes the token walks pay on large boards (each parser's
      // standalone tokenization measured as a regression, so their
      // string-only paths keep size caps). When only one analysis is
      // requested, pass no stream and let that parser's measured cap
      // decide — tokenizing solely for one large analysis would regress.
      // The stream lives only for this request; nothing is retained in
      // the worker between messages.
      const rawTokenStream =
        req.includeConformance && req.connectivity
          ? createXmlTokenStream(req.xmlText)
          : undefined;
      let report: ConformanceReport | undefined;
      let graph: ConnectivityGraph | undefined;
      const errors: unknown[] = [];
      if (req.includeConformance) {
        emit({ id: req.id, type: 'stage', stage: 'analyzing-conformance' });
        try {
          report = analyzeIpc2581Conformance(req.xmlText, req.prepared, rawTokenStream);
        } catch (err) {
          errors.push(err);
        }
      }
      if (req.connectivity) {
        emit({ id: req.id, type: 'stage', stage: 'building-connectivity' });
        try {
          graph = buildConnectivityMemo({
            nets: req.connectivity.nets,
            pins: req.connectivity.pins,
            bomRows: req.connectivity.bomRows,
            ipcGeometry: req.connectivity.ipcGeometry,
            rawXml: req.xmlText,
            rawTokenStream,
          });
        } catch (err) {
          errors.push(err);
        }
      }
      // Preserve the old separate-task isolation: one analysis failing
      // must not discard the other's result. Only surface an error when
      // nothing requested succeeded.
      if (errors.length > 0 && report === undefined && graph === undefined) {
        throw errors[0];
      }
      emit({ id: req.id, type: 'warmAnalyses', report, graph });
      return;
    }
    if (req.type === 'buildDiagnostics') {
      emit({ id: req.id, type: 'stage', stage: 'building-diagnostics' });
      const bundle = buildConversionDiagnosticBundle({
        rawXmlText: req.rawXmlText,
        warnings: req.warnings,
        fileName: req.fileName,
        boardName: req.boardName,
        glbBytes: req.glbBytes,
        glbLayers: req.glbLayers,
      });
      emit({ id: req.id, type: 'buildDiagnostics', bundle });
    }
  } catch (err) {
    emit({
      id: req.id,
      type: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
