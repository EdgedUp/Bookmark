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
import { evaluateReworkCompliance, loadReworkMods, type ReworkMod } from '../rework/reworkData';
import { buildRouteSvgMarkup } from '../rework/reworkRouting';
import type { PresentationInput } from './data';
import { PresentationPanel } from './PresentationPanel';
import { getDefaultLocalStorage } from '../../utils/safeStorage';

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
  verificationSummary?: PresentationInput['verificationSummary'];
  rawOriginalXmlText: string | null;
  rawXmlText: string | null;
  reworkMods?: readonly ReworkMod[];
  getViewer: () => BoardViewerElement | null;
  onToast: (message: string) => void;
}

export default function PresentationTabView(props: PresentationTabViewProps) {
  const boardKey = props.boardSha256;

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
      const storage = getDefaultLocalStorage();
      const { session } = storage ? loadReviewSession(storage, boardKey) : { session: null };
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
    let reworkSummary: PresentationInput['reworkSummary'] = null;
    try {
      const mods = props.reworkMods ?? loadReworkMods(boardKey);
      if (mods.length > 0) {
        let passCount = 0;
        let warnCount = 0;
        let failCount = 0;
        let dnpCount = 0;
        const wireSummary: string[] = [];
        for (const m of mods) {
          if (m.kind === 'remove-component') dnpCount += 1;
          const res = evaluateReworkCompliance(m);
          if (res.status === 'pass') passCount += 1;
          else if (res.status === 'warn') warnCount += 1;
          else failCount += 1;
          const fromLbl = m.fromDisplayLabel || m.fromTarget || `${m.fromPt.xMm.toFixed(1)},${m.fromPt.yMm.toFixed(1)}mm`;
          const toLbl = m.toDisplayLabel || m.toTarget || `${m.toPt.xMm.toFixed(1)},${m.toPt.yMm.toFixed(1)}mm`;
          if (m.kind === 'remove-component') {
            wireSummary.push(`${m.label}: Remove/DNP ${fromLbl} [${m.status}]`);
          } else {
            wireSummary.push(`${m.label}: ${fromLbl} → ${toLbl} (${res.wire.label}, ${res.route.totalWithSlackMm.toFixed(1)} mm) [${res.status.toUpperCase()}]`);
          }
        }
        reworkSummary = {
          modCount: mods.length,
          dnpCount,
          passCount,
          warnCount,
          failCount,
          wireSummary: wireSummary.slice(0, 12),
          svg: buildRouteSvgMarkup(mods, props.ipcGeometry?.profileOutline ?? []),
        };
      }
    } catch {
      reworkSummary = null;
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
      verificationSummary: props.verificationSummary ?? null,
      reviewSummary,
      reworkSummary,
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
    props.verificationSummary,
    props.reworkMods,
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
