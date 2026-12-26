import { useMemo } from 'react';
import type { BoardViewerElement, LayerState } from '@boardui/viewer';
import { getCachedConformanceReport, getCachedConnectivityMemo } from '../../core/analysisCache';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { StackupSanitizationSummary } from '../../core/ipcStackupSanitizer';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import type { DrcReport } from '../drc/drcEngine';
import type { ModelDiagnosticSummary, PackageDiagnosticGroup } from '../models/modelDiagnostics';
import type { PackageSpec } from '../models/packageSpec';
import { checklistProgress, computeReadiness, evaluateGate, loadReviewSession } from '../review/review';
import type { PresentationInput } from './data';
import { PresentationPanel } from './PresentationPanel';

export interface PresentationTabViewProps {
  boardName: string;
  boardSha256: string;
  exportedBy: string | null;
  functionMode: string | null;
  boardThicknessMm: number | null;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  layers: LayerState[];
  geometryIndex: GeometryIndex | null;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  stackupSanitization: StackupSanitizationSummary | null;
  packageSpecById: ReadonlyMap<string, PackageSpec>;
  modelDiagnostics: { groups: PackageDiagnosticGroup[]; summary: ModelDiagnosticSummary };
  drcReport: DrcReport | null;
  rawOriginalXmlText: string | null;
  rawXmlText: string | null;
  getViewer: () => BoardViewerElement | null;
  onToast: (message: string) => void;
}

export default function PresentationTabView(props: PresentationTabViewProps) {
  const boardKey = props.boardSha256 || props.boardName || 'no-board';

  const connectivity = useMemo(
    () =>
      getCachedConnectivityMemo({
        boardKey,
        nets: props.nets,
        pins: props.pins,
        bomRows: props.bomRows,
        ipcGeometry: props.ipcGeometry,
        rawXml: props.rawOriginalXmlText,
      }),
    [boardKey, props.nets, props.pins, props.bomRows, props.ipcGeometry, props.rawOriginalXmlText],
  );

  const conformance = useMemo(
    () => getCachedConformanceReport(boardKey, props.rawOriginalXmlText),
    [boardKey, props.rawOriginalXmlText],
  );

  const input = useMemo<PresentationInput | null>(() => {
    if (!props.boardName) return null;
    let reviewSummary: PresentationInput['reviewSummary'] = null;
    try {
      const { session } = loadReviewSession(window.localStorage, boardKey);
      if (session) {
        const openBySeverity = (['critical', 'major', 'minor', 'info'] as const).map((severity) => ({
          severity,
          count: session.findings.filter(
            (f) => f.severity === severity && (f.status === 'open' || f.status === 'action'),
          ).length,
        }));
        reviewSummary = {
          readiness: computeReadiness(session).score,
          openBySeverity,
          checklistPct: checklistProgress(session).percent,
          gate: evaluateGate(session).ready ? 'READY' : 'BLOCKED',
        };
      }
    } catch {
      reviewSummary = null;
    }
    return {
      boardName: props.boardName,
      boardSha256: props.boardSha256,
      exportedBy: props.exportedBy,
      functionMode: props.functionMode,
      boardThicknessMm: props.boardThicknessMm,
      bomRows: props.bomRows,
      nets: props.nets,
      pins: props.pins,
      layers: props.layers,
      geometryIndex: props.geometryIndex,
      ipcGeometry: props.ipcGeometry,
      ipcStackup: props.ipcStackup,
      stackupSanitization: props.stackupSanitization,
      packageSpecById: props.packageSpecById,
      modelDiagnostics: props.modelDiagnostics,
      connectivity,
      conformance,
      drcReport: props.drcReport,
      reviewSummary,
      rawXmlText: props.rawOriginalXmlText ?? props.rawXmlText,
    };
  }, [
    boardKey,
    props.boardName,
    props.boardSha256,
    props.exportedBy,
    props.functionMode,
    props.boardThicknessMm,
    props.bomRows,
    props.nets,
    props.pins,
    props.layers,
    props.geometryIndex,
    props.ipcGeometry,
    props.ipcStackup,
    props.stackupSanitization,
    props.packageSpecById,
    props.modelDiagnostics,
    connectivity,
    conformance,
    props.drcReport,
    props.rawOriginalXmlText,
    props.rawXmlText,
  ]);

  return (
    <PresentationPanel
      boardName={props.boardName}
      boardKey={boardKey}
      input={input}
      getViewer={props.getViewer}
      onToast={props.onToast}
    />
  );
}
