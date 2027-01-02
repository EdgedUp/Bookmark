import { useCallback, type RefObject } from 'react';
import { OPTIONAL_ROLES, type BoardViewerElement, type LightingPreset } from '@boardui/viewer';
import type { ExportKind } from '../plugins/search/commandParser';
import type { PolarityOverridesMap } from '../plugins/models/polarityOverrides';
import { useViewerStore } from '../state/viewerStore';
import type { PcbThemeMode } from '../utils/themeSync';
import { buildShareableUrl } from '../utils/urlState';
import { readViewerCameraPose } from '../core/cameraNavigation';
import {
  buildEcadCoordsCsv,
  buildNetlistCsv,
  buildNetlistJson,
  copyToClipboard,
  downloadBlobFile,
  downloadDataUrl,
  downloadTextFile,
  safeFileStem,
} from '../utils/exportPipeline';

export interface UseExportActionsOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  themeMode: PcbThemeMode;
  bareBoard: boolean;
  lightingPreset: LightingPreset;
  polarityOverridesRef: RefObject<PolarityOverridesMap>;
  enableBareBoard: (viewer?: BoardViewerElement | null) => boolean;
  disableBareBoard: () => void;
  showToast: (msg: string) => void;
  removedComponentIds?: ReadonlySet<string>;
  /** BOM rows incl. opt-in user accessories (non-PCB). Falls back to store rows. */
  effectiveBomRows?: readonly import('../core/pluginTypes').BomRow[];
  /** Resolved white-wire what-if jumpers assumed (toggle ON). */
  jumperCount?: number;
  /** Active What-If scenario name for the export banner. */
  scenarioName?: string | null;
}

/**
 * Encapsulates PNG, PNG-pair, GLB, BOM (CSV/XLS), Netlist, Centroids,
 * and Shareable URL export actions, lazy-loading heavy export helpers on demand.
 */
export function useExportActions({
  viewerRef,
  themeMode,
  bareBoard,
  lightingPreset,
  polarityOverridesRef,
  enableBareBoard,
  disableBareBoard,
  showToast,
  removedComponentIds,
  effectiveBomRows,
  jumperCount = 0,
  scenarioName = null,
}: UseExportActionsOptions) {
  const handleExport = useCallback(
    async (kind: ExportKind) => {
      const s = useViewerStore.getState();
      const stem = safeFileStem(s.boardName);
      // Capture board identity before any await; download helpers fail
      // closed if the board changed while the export was prepared.
      const sourceSha256 = s.boardSha256 || null;
      if ((kind === 'png-transparent' || kind === 'png' || kind === 'png-pair')
        && (removedComponentIds?.size ?? 0) > 0) {
        showToast(`WHAT-IF: ${removedComponentIds!.size} component(s) virtually removed in this capture — not as-built.`);
      }
      if (kind === 'png-transparent') {
        // Clean board export: scene overlays excluded.
        const dataUrl = viewerRef.current?.capturePng({ transparent: true, scale: 2, includeOverlays: false });
        if (!dataUrl) {
          showToast('Screenshot failed — viewer is not ready.');
          return;
        }
        downloadDataUrl(dataUrl, `${stem}-transparent.png`, { sourceSha256 });
        showToast(`Exported ${stem}-transparent.png`);
        return;
      }
      if (kind === 'png') {
        const bg = themeMode === 'dark' ? '#0f172a' : '#f1f5f9';
        const rawUrl = viewerRef.current?.capturePng({
          scale: 2,
          background: bg,
          includeOverlays: false,
        });
        if (!rawUrl) {
          showToast('Screenshot failed — viewer is not ready.');
          return;
        }
        let dataUrl = rawUrl;
        const { compositeDataUrlWithCanvas, findAccessoriesCanvas } = await import('../plugins/presentation/capture');
        const accCanvas = findAccessoriesCanvas();
        if (accCanvas) {
          dataUrl = await compositeDataUrlWithCanvas(rawUrl, accCanvas, { background: bg, format: 'image/png' });
        }
        downloadDataUrl(dataUrl, `${stem}.png`, { sourceSha256 });
        showToast(accCanvas ? `Exported ${stem}.png (incl. visible accessories)` : `Exported ${stem}.png`);
        return;
      }
      if (kind === 'png-pair') {
        const viewer = viewerRef.current;
        if (!viewer?.loaded) {
          showToast('Screenshot pair failed — viewer is not ready.');
          return;
        }
        const bg = themeMode === 'dark' ? '#0f172a' : '#f1f5f9';
        // Load the compositor before toggling bare-board state so no await
        // sits between disable/capture/restore.
        const { compositeDataUrlWithCanvas, findAccessoriesCanvas } = await import('../plugins/presentation/capture');
        const accCanvas = findAccessoriesCanvas();
        const wasBare = bareBoard;
        if (wasBare) disableBareBoard();
        // Scene overlays excluded from both; accessories are populated
        // hardware, so they composite into the populated shot only — the
        // bare shot stays a bare board (same camera throughout).
        const populatedRawUrl = viewer.capturePng({ scale: 2, background: bg, includeOverlays: false });
        const hideForBare = viewer.hide({ ids: viewer.ids('component') });
        const bareUrl = viewer.capturePng({ scale: 2, background: bg, includeOverlays: false });
        hideForBare();
        if (wasBare) enableBareBoard(viewer);
        if (!populatedRawUrl || !bareUrl) {
          showToast('Screenshot pair failed — could not capture both views.');
          return;
        }
        const populatedUrl = accCanvas
          ? await compositeDataUrlWithCanvas(populatedRawUrl, accCanvas, { background: bg, format: 'image/png' })
          : populatedRawUrl;
        downloadDataUrl(populatedUrl, `${stem}-populated.png`, { sourceSha256 });
        downloadDataUrl(bareUrl, `${stem}-bare.png`, { sourceSha256 });
        showToast(accCanvas
          ? `Exported ${stem}-populated.png (incl. visible accessories) & ${stem}-bare.png`
          : `Exported ${stem}-populated.png & ${stem}-bare.png`);
        return;
      }
      if (kind === 'glb') {
        if (!s.glbBytes) return;
        downloadBlobFile(new Blob([s.glbBytes], { type: 'model/gltf-binary' }), `${stem}.glb`, { format: 'glb', rawBytes: new Uint8Array(s.glbBytes), sourceSha256 });
        showToast(`Exported ${stem}.glb`);
        return;
      }
      if (kind === 'bom-csv' || kind === 'bom-xls') {
        const rows = effectiveBomRows ?? s.bomRows;
        const cols = s.externalBomColumns;
        const { exportBomCsv, exportBomExcel, formatBomExportSummary } = await import('../plugins/bom/bomExport');
        const summary = formatBomExportSummary(rows);
        if (kind === 'bom-csv') {
          exportBomCsv(rows, cols, s.boardName, sourceSha256, removedComponentIds, jumperCount, scenarioName);
          showToast(`Exported ${stem}-bom.csv (${summary})`);
        } else {
          exportBomExcel(rows, cols, s.boardName, sourceSha256, removedComponentIds, jumperCount, scenarioName);
          showToast(`Exported ${stem}-bom.xls (${summary})`);
        }
        return;
      }
      if (kind === 'netlist-json') {
        downloadTextFile(
          buildNetlistJson(s.boardName, s.nets, s.pins),
          `${stem}-netlist.json`,
          'application/json;charset=utf-8',
          { sourceSha256 },
        );
        showToast(`Exported ${stem}-netlist.json (${s.nets.length} nets)`);
        return;
      }
      if (kind === 'netlist-csv') {
        downloadTextFile(
          buildNetlistCsv(s.nets, s.pins),
          `${stem}-netlist.csv`,
          'text/csv;charset=utf-8',
          { sourceSha256 },
        );
        showToast(`Exported ${stem}-netlist.csv`);
        return;
      }
      if (kind === 'coords-csv') {
        downloadTextFile(
          buildEcadCoordsCsv(s.bomRows, s.geometryIndex),
          `${stem}-centroids.csv`,
          'text/csv;charset=utf-8',
          { sourceSha256 },
        );
        showToast(`Exported ${stem}-centroids.csv (${s.bomRows.length} rows)`);
      }
    },
    [bareBoard, disableBareBoard, effectiveBomRows, enableBareBoard, jumperCount, removedComponentIds, scenarioName, showToast, themeMode, viewerRef],
  );

  const handleShareView = useCallback(async () => {
    const s = useViewerStore.getState();
    const viewer = viewerRef.current;
    const hiddenLayerIds: string[] = [];
    const visibleLayerIds: string[] = [];
    for (const l of s.layers) {
      const isOptional = Boolean(l.role && OPTIONAL_ROLES.has(l.role));
      if (!isOptional && !l.visible) hiddenLayerIds.push(l.id);
      if (isOptional && l.visible) visibleLayerIds.push(l.id);
    }
    const overrides = polarityOverridesRef.current;
    const redacted = s.redactionEnabled;
    const url = buildShareableUrl(window.location.href, {
      redacted,
      sampleId: redacted ? null : s.sampleId,
      camera: readViewerCameraPose(viewer),
      highlightedNets: redacted ? [] : s.highlightedNets,
      hiddenLayerIds: redacted ? [] : hiddenLayerIds,
      visibleLayerIds: redacted ? [] : visibleLayerIds,
      xray: s.xray,
      bareBoard,
      lighting: lightingPreset,
      polarityOverrides: redacted ? [] : Object.keys(overrides).filter((k) => overrides[k]),
      explodeFactor: s.explodeFactor,
      clippingPlane: s.clippingPlane,
      silkscreenLabelsVisible: s.silkscreenLabelsVisible,
      appearance: s.appearance,
      selectionId: redacted ? null : (s.selection?.id ?? null),
      activeTab: s.activeTab,
    });
    const copied = await copyToClipboard(url, { sourceSha256: s.boardSha256 || null });
    // Never write a redacted share URL into history on a failed/blocked
    // copy; history is a leak surface of its own.
    if (copied.ok || (!redacted && copied.reason === 'clipboard')) {
      window.history.replaceState(null, '', url);
    }
    showToast(copied.ok ? 'Shareable URL copied to clipboard.' : (copied.reason === 'policy' ? (copied.message ?? 'Copy blocked by redaction policy.') : 'Updated URL hash with current view.'));
  }, [bareBoard, lightingPreset, polarityOverridesRef, showToast, viewerRef, removedComponentIds, jumperCount]);

  return { handleExport, handleShareView };
}
