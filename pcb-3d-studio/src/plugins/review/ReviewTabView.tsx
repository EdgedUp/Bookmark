import { useMemo } from 'react';
import { getCachedConformanceReport, getCachedConnectivityMemo } from '../../core/analysisCache';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { StackupSanitizationSummary } from '../../core/ipcStackupSanitizer';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import type { BoardDiffReport } from '../diff/boardDiffEngine';
import type { DrcReport } from '../drc/drcEngine';
import type { EmcAuditResult } from '../emc/emcStitching';
import type { PdnAuditResult } from '../pdn/pdnDecoupling';
import type { TestcovAuditResult } from '../testcov/testCoverage';
import type { PackageDiagnosticGroup } from '../models/modelDiagnostics';
import { ReviewPanel, type PendingFindingDraft } from './ReviewPanel';
import { buildAutoFindings, buildEcoChanges } from './reviewIntegration';

export interface ReviewTabViewProps {
  boardName: string;
  boardSha256: string;
  bomRows: readonly BomRow[];
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  ipcGeometry: IpcBoardGeometry | null;
  rawOriginalXmlText: string | null;
  stackupSanitization: StackupSanitizationSummary | null;
  drcReport: DrcReport | null;
  emcResult?: EmcAuditResult | null;
  pdnResult?: PdnAuditResult | null;
  pdnStale?: boolean;
  testcovResult?: TestcovAuditResult | null;
  testcovStale?: boolean;
  diffReport: BoardDiffReport | null;
  modelGroups: readonly PackageDiagnosticGroup[];
  selection: { id: string; label: string; kind: string } | null;
  pendingFindingDraft: PendingFindingDraft | null;
  onConsumePendingDraft: () => void;
  onFocusElement: (id: string) => void;
  onHighlightNet: (netId: string, netName: string) => void;
  onOpenNet: (netId: string, netName: string) => void;
  onToast: (message: string) => void;
}

export default function ReviewTabView(props: ReviewTabViewProps) {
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

  const autoFindings = useMemo(
    () =>
      props.boardName
        ? buildAutoFindings({
            conformance,
            drc: props.drcReport,
            emc: props.emcResult,
            pdn: props.pdnResult,
            pdnStale: props.pdnStale,
            testcov: props.testcovResult,
            testcovStale: props.testcovStale,
            modelGroups: props.modelGroups,
            connectivityChecks: connectivity?.checks ?? [],
            stackup: props.stackupSanitization,
            bomRows: props.bomRows,
          })
        : [],
    [
      props.boardName,
      conformance,
      props.drcReport,
      props.emcResult,
      props.pdnResult,
      props.pdnStale,
      props.testcovResult,
      props.testcovStale,
      props.modelGroups,
      connectivity,
      props.stackupSanitization,
      props.bomRows,
    ],
  );

  const ecoChanges = useMemo(() => buildEcoChanges(props.diffReport), [props.diffReport]);

  return (
    <ReviewPanel
      boardName={props.boardName}
      boardKey={boardKey}
      selection={props.selection}
      autoFindings={autoFindings}
      ecoChanges={ecoChanges}
      ecoBaselineLabel={props.diffReport ? `${props.diffReport.revAName} vs ${props.diffReport.revBName}` : undefined}
      pendingFindingDraft={props.pendingFindingDraft}
      onConsumePendingDraft={props.onConsumePendingDraft}
      onFocusElement={props.onFocusElement}
      onHighlightNet={props.onHighlightNet}
      onOpenNet={props.onOpenNet}
      onToast={props.onToast}
    />
  );
}
