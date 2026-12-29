/**
 * What-If Change Diff state, 3D overlay builder, row focus, and atomic export
 * hook extracted from ConnectivityPanel.tsx (Stage 4 / #9).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectivityGraph, PowerTreeResult } from './connectivity';
import { buildWhatIfChangeDiff, type WhatIfDiffRow } from './whatIfChangeDiff';
import {
  buildWhatIfDiffOverlay,
  diffRowFocusEndpoint,
  waitForWhatIfDiffOverlayPaint,
  type WhatIfDiffViewMode,
} from './whatIfDiffOverlay';
import {
  exportWhatIfDiff,
  whatIfDiffSignature,
  type WhatIfDiffExportModel,
} from './whatIfDiffExport';
import type { RouteSnapshotCaptureResult } from './routeSnapshotExport';
import type {
  JumperDiagnostic,
  LiftedLeadPin,
  VirtualJumper,
} from '../rework/reworkJumperSync';
import { getActiveExportContext } from '../../utils/exportGateway';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import { nextHighlightColor } from '../search/commandIndex';

export interface UseWhatIfDiffStateArgs {
  graph: ConnectivityGraph;
  boardName: string;
  boardKey?: string | null;
  effectiveBoardKey: string;
  scenarioName?: string | null;
  redact: boolean;
  removedComponentIds?: ReadonlySet<string>;
  manualRemovedIds?: ReadonlySet<string>;
  reworkRemovedIds?: ReadonlySet<string>;
  dnpSyncOn: boolean;
  jumperSyncOn: boolean;
  virtualJumpers?: readonly VirtualJumper[];
  liftedLeads?: readonly LiftedLeadPin[];
  jumperDiagnostics?: readonly JumperDiagnostic[];
  pathFrom: string;
  pathTo: string;
  pathMode: 'logical' | 'power';
  powerTree: PowerTreeResult | null;
  avoidRails: boolean;
  treeDepth: number;
  voltageRailsOnly: boolean;
  onCaptureDiffView?: (
    model: WhatIfDiffExportModel,
  ) => Promise<RouteSnapshotCaptureResult | null>;
  onClearHighlights?: () => void;
  onHighlightNet: (netId: string, netName: string, color: string) => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onSelectNetId: (netId: string) => void;
  onToast?: (msg: string) => void;
}

export function useWhatIfDiffState(args: UseWhatIfDiffStateArgs) {
  const {
    graph,
    boardName,
    boardKey,
    effectiveBoardKey,
    scenarioName,
    redact,
    removedComponentIds,
    manualRemovedIds,
    reworkRemovedIds,
    dnpSyncOn,
    jumperSyncOn,
    virtualJumpers,
    liftedLeads,
    jumperDiagnostics,
    pathFrom,
    pathTo,
    pathMode,
    powerTree,
    avoidRails,
    treeDepth,
    voltageRailsOnly,
    onCaptureDiffView,
    onClearHighlights,
    onHighlightNet,
    onFocusElement,
    onSelectElement,
    onSelectNetId,
    onToast,
  } = args;

  const [diffViewMode, setDiffViewMode] = useState<WhatIfDiffViewMode>('diff');
  const [diffSelectedRowId, setDiffSelectedRowId] = useState<string | null>(null);
  const [diffOverlayOn, setDiffOverlayOn] = useState(true);
  const diffOverlayOnRef = useRef(diffOverlayOn);
  diffOverlayOnRef.current = diffOverlayOn;
  const [diffExporting, setDiffExporting] = useState(false);
  const diffExportingRef = useRef(false);

  const diffHasMods = (removedComponentIds?.size ?? 0) > 0
    || (virtualJumpers?.length ?? 0) > 0
    || (liftedLeads?.length ?? 0) > 0;

  const whatIfDiff = useMemo(() => buildWhatIfChangeDiff({
    graph,
    removedComponentIds,
    manualRemovedIds,
    reworkRemovedIds,
    virtualJumpers,
    liftedPins: liftedLeads,
    diagnostics: jumperDiagnostics,
    activeRoute: pathFrom.trim() && pathTo.trim()
      ? { fromSpec: pathFrom.trim(), toSpec: pathTo.trim() } : null,
    powerTreeRoot: powerTree?.rootLabel
      && !powerTree.rootLabel.startsWith('All Supply')
      ? powerTree.rootLabel : null,
    powerTreeAllDomains: Boolean(
      powerTree?.rootLabel.startsWith('All Supply'),
    ),
    avoidPowerGround: avoidRails,
    treeDepth,
    voltageRailsOnly,
  }), [graph, removedComponentIds, manualRemovedIds, reworkRemovedIds,
    virtualJumpers, liftedLeads, jumperDiagnostics, pathFrom, pathTo,
    powerTree, avoidRails, treeDepth, voltageRailsOnly]);

  const diffOverlay = useMemo(() => buildWhatIfDiffOverlay(
    graph, whatIfDiff, liftedLeads ?? [], {
      view: diffViewMode, selectedRowId: diffSelectedRowId,
    },
  ), [graph, whatIfDiff, liftedLeads, diffViewMode, diffSelectedRowId]);

  // Board swap disposes diff selection/overlay state.
  useEffect(() => {
    setDiffSelectedRowId(null);
    setDiffViewMode('diff');
    setDiffOverlayOn(true);
  }, [effectiveBoardKey]);

  const diffSignature = whatIfDiffSignature({
    boardKey: boardKey ?? null,
    scenarioName: scenarioName ?? null,
    removedIds: [...(removedComponentIds ?? [])],
    dnpSyncOn,
    jumperSyncOn,
    jumpers: virtualJumpers ?? [],
    lifted: liftedLeads ?? [],
    routeFrom: pathFrom,
    routeTo: pathTo,
    pathMode,
    powerTreeRoot: powerTree?.rootLabel ?? null,
    powerTreeAllDomains: Boolean(
      powerTree?.rootLabel.startsWith('All Supply'),
    ),
    avoidPowerGround: avoidRails,
    treeDepth,
    voltageRailsOnly,
    viewMode: diffViewMode,
    selectedRowId: diffSelectedRowId,
  });
  const diffSignatureRef = useRef(diffSignature);
  diffSignatureRef.current = diffSignature;

  const handleExportDiff = useCallback(async () => {
    if (diffExportingRef.current) return;
    diffExportingRef.current = true;
    setDiffExporting(true);
    try {
      const model: WhatIfDiffExportModel = {
        boardName,
        scenarioName: scenarioName ?? null,
        exportedAtIso: new Date().toISOString(),
        diff: whatIfDiff,
        viewMode: diffViewMode,
        selectedRowId: diffSelectedRowId,
      };
      await exportWhatIfDiff({
        model,
        signature: diffSignatureRef.current,
        getLiveSignature: () => diffSignatureRef.current,
        localRedact: redact,
        boardName,
        sourceSha256: boardKey
          || getActiveExportContext().boardIdentity.sourceSha256 || null,
        captureView: async () => {
          // Export PNG must show the diff legs: if the overlay is
          // toggled off, enable it temporarily, wait until the
          // expected legs are mounted and painted (not a fixed
          // delay), capture, then restore the user's prior toggle.
          const priorOverlayOn = diffOverlayOn;
          try {
            if (!priorOverlayOn) setDiffOverlayOn(true);
            const painted = await waitForWhatIfDiffOverlayPaint(
              diffOverlay.result.legs.map((leg) => leg.legId),
            );
            if (!painted) {
              throw new Error(
                'Diff overlay did not paint in time for capture.',
              );
            }
            if (!onCaptureDiffView) {
              throw new Error('3D view capture is unavailable.');
            }
            return await onCaptureDiffView(model);
          } finally {
            if (!priorOverlayOn && diffOverlayOnRef.current) {
              setDiffOverlayOn(false);
            }
          }
        },
        downloadText: (content, filename, opts) =>
          downloadTextFile(content, filename, 'text/markdown;charset=utf-8', opts),
        downloadBundle: (bytes, filename, opts) =>
          downloadBlobFile(
            new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
            filename, opts,
          ),
        toast: (msg) => onToast?.(msg),
      });
    } finally {
      diffExportingRef.current = false;
      setDiffExporting(false);
    }
  }, [boardKey, boardName, diffOverlay, diffOverlayOn, diffSelectedRowId,
    diffViewMode, onCaptureDiffView, onToast, redact, scenarioName, whatIfDiff]);

  const handleSelectDiffRow = useCallback((row: WhatIfDiffRow | null) => {
    setDiffSelectedRowId(row?.id ?? null);
    if (!row) return;
    setDiffOverlayOn(true);
    // Focus/highlight the from endpoint (pin pad, component, or
    // net); All Supply Domains rail rows fall back to the target
    // rail (toSpec) since their fromSpec is a synthetic label.
    const ep = diffRowFocusEndpoint(graph, row);
    if (!ep) {
      onToast?.(`${row.status}: ${row.fromLabel} → ${row.toLabel}`);
      return;
    }
    if (ep.kind === 'net') {
      const n = graph.netById.get(ep.id);
      if (n) {
        onClearHighlights?.();
        onHighlightNet(n.id, n.name, nextHighlightColor([]));
        onFocusElement(n.id);
        onSelectNetId(n.id);
      }
    } else if (ep.kind === 'pin' || ep.kind === 'lead') {
      const pin = graph.pinById.get(ep.id);
      if (pin?.netId) {
        const n = graph.netById.get(pin.netId);
        if (n) {
          onClearHighlights?.();
          onHighlightNet(n.id, n.name, nextHighlightColor([]));
        }
      }
      onFocusElement(ep.id);
      onSelectElement?.(ep.id);
    } else {
      onFocusElement(ep.id);
      onSelectElement?.(ep.id);
    }
    onToast?.(`${row.status}: ${row.fromLabel} → ${row.toLabel}`);
  }, [graph, onClearHighlights, onFocusElement, onHighlightNet,
    onSelectElement, onSelectNetId, onToast]);

  return {
    diffViewMode,
    setDiffViewMode,
    diffSelectedRowId,
    diffOverlayOn,
    setDiffOverlayOn,
    diffExporting,
    diffHasMods,
    whatIfDiff,
    diffOverlay,
    handleExportDiff,
    handleSelectDiffRow,
  };
}
