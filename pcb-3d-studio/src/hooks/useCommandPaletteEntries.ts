import { useMemo, type RefObject } from 'react';
import type { BoardLightingOptions, BoardViewerElement } from '@boardui/viewer';
import { ALL_WORKSPACE_TOOLS, getWorkspaceForTab } from '../config/workspaces';
import type { BomRow, CommandEntry, NetSummary, PinSummary } from '../core/pluginTypes';
import type { DrcRuleConfig } from '../plugins/drc/drcEngine';
import type { PackageSpec } from '../plugins/models/packageSpec';
import type { PolarityOverridesMap } from '../plugins/models/polarityOverrides';
import { buildUnifiedCommandIndex, nextHighlightColor } from '../plugins/search/commandIndex';
import { useViewerStore } from '../state/viewerStore';
import { presetLighting } from '../utils/lightingConfig';

export interface UseCommandPaletteEntriesOptions {
  open: boolean;
  viewerRef: RefObject<BoardViewerElement | null>;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  layers: BoardViewerElement['layers'];
  packageSpecById: Map<string, PackageSpec>;
  polarityOverridesRef: RefObject<PolarityOverridesMap>;
  clearAllHighlights: () => void;
  focusElement: (id: string) => void;
  handleChangeLighting: (patch: Partial<BoardLightingOptions>) => void;
  handleRunDrc: (config: DrcRuleConfig) => void;
  handleShareView: () => Promise<void>;
  handleToggleBareBoard: () => void;
  highlightNet: (netId: string, netName: string, color?: string) => void;
  selectAndFocus: (id: string | null, focus?: boolean) => void;
  toggleLayer: (layerId: string, visible: boolean) => void;
  showToast: (msg: string) => void;
  /** Batch 1A What-If/mode actions built by App (live state). */
  whatIfEntries?: CommandEntry[];
}

/**
 * Builds the unified Ctrl+K command palette index lazily only while the palette is open.
 */
export function useCommandPaletteEntries({
  open,
  viewerRef,
  bomRows,
  nets,
  pins,
  layers,
  packageSpecById,
  polarityOverridesRef,
  clearAllHighlights,
  focusElement,
  handleChangeLighting,
  handleRunDrc,
  handleShareView,
  handleToggleBareBoard,
  highlightNet,
  selectAndFocus,
  toggleLayer,
  showToast,
  whatIfEntries = [],
}: UseCommandPaletteEntriesOptions): CommandEntry[] {
  return useMemo<CommandEntry[]>(() => {
    if (!open) return [];
    const extraActions: CommandEntry[] = [
      ...whatIfEntries,
      { id: 'act:top', kind: 'action', title: 'Camera: Top View', subtitle: 'Shortcut: T', badge: 'VIEW', searchText: 'camera top view', execute: () => viewerRef.current?.setView('top') },
      { id: 'act:bottom', kind: 'action', title: 'Camera: Bottom View', subtitle: 'Shortcut: B', badge: 'VIEW', searchText: 'camera bottom view', execute: () => viewerRef.current?.setView('bottom') },
      { id: 'act:iso', kind: 'action', title: 'Camera: Isometric View', subtitle: 'Shortcut: I', badge: 'VIEW', searchText: 'camera iso isometric', execute: () => viewerRef.current?.setView('iso') },
      { id: 'act:xray', kind: 'action', title: 'Toggle X-Ray Mode', subtitle: 'Shortcut: X', badge: 'MODE', searchText: 'xray translucent', execute: () => useViewerStore.getState().setXray(!useViewerStore.getState().xray) },
      {
        id: 'act:silkscreen-labels',
        kind: 'action',
        title: 'Toggle Silkscreen Labels',
        subtitle: `3D RefDes labels · currently ${useViewerStore.getState().silkscreenLabelsVisible ? 'on' : 'off'}`,
        badge: 'VIEW',
        searchText: 'silkscreen labels refdes projection toggle',
        execute: () => {
          const store = useViewerStore.getState();
          const next = !store.silkscreenLabelsVisible;
          store.setSilkscreenLabelsVisible(next);
          viewerRef.current?.setSilkscreenLabelsVisible(next);
        },
      },
      { id: 'act:bare-board', kind: 'action', title: 'Toggle Bare Board View (Hide Components)', subtitle: 'Shortcut: Shift+B', badge: 'VIEW', searchText: 'bare board hide remove components pads vias', execute: handleToggleBareBoard },
      {
        id: 'act:polarity-audit',
        kind: 'action',
        title: 'Audit Polarity & Pin-1 Overrides',
        subtitle: 'Pulse polarized parts and summarize flipped overrides',
        badge: 'PIN1',
        searchText: 'polarity pin 1 diode cathode audit flip override',
        execute: () => {
          const viewer = viewerRef.current;
          const rows = useViewerStore.getState().bomRows;
          const polarizedIds: string[] = [];
          for (const row of rows) {
            const spec = packageSpecById.get(row.id);
            if (spec && (spec.polarized || spec.pinOne || spec.polarityFlipped)) {
              polarizedIds.push(row.id);
            }
          }
          const overrideCount = Object.keys(polarityOverridesRef.current).filter(
            (k) => polarityOverridesRef.current[k],
          ).length;
          if (viewer?.loaded && polarizedIds.length > 0) {
            viewer.highlight({ ids: polarizedIds }, { color: '#f59e0b' });
            viewer.setPulseHighlight(polarizedIds.slice(0, 64), '#f59e0b');
          }
          showToast(
            `Polarity audit: ${polarizedIds.length} marked component${polarizedIds.length === 1 ? '' : 's'}, ${overrideCount} user override${overrideCount === 1 ? '' : 's'}.`,
          );
        },
      },
      { id: 'act:light-studio', kind: 'action', title: 'Lighting: Studio Soft (Low Glare)', subtitle: 'Default balanced fill lighting', badge: 'LIGHT', searchText: 'lighting studio soft low glare ambient', execute: () => handleChangeLighting(presetLighting('studio-soft')) },
      { id: 'act:light-matte', kind: 'action', title: 'Lighting: Matte Inspection', subtitle: 'Flat even light, minimal glare', badge: 'LIGHT', searchText: 'lighting matte inspection flat no glare', execute: () => handleChangeLighting(presetLighting('matte-inspection')) },
      { id: 'act:light-classic', kind: 'action', title: 'Lighting: Classic', subtitle: 'High-contrast directional light', badge: 'LIGHT', searchText: 'lighting classic bright directional', execute: () => handleChangeLighting(presetLighting('classic')) },
      { id: 'act:tutorials', kind: 'action', title: 'Open Interactive Tutorials & Field Guide', subtitle: 'Shortcut: ? · Tours, real-world examples, glossary & command cookbook', badge: 'HELP', searchText: 'tutorial tutorials guide help learn field guide examples cookbook glossary onboarding', execute: () => useViewerStore.getState().setTutorialsOpen(true) },
      { id: 'act:measure', kind: 'action', title: 'Toggle Measurement Mode', subtitle: 'Shortcut: M', badge: 'TOOL', searchText: 'measure distance clearance', execute: () => { const s = useViewerStore.getState(); s.setMeasureMode(!s.measureMode); s.setActiveTab('measure'); } },
      { id: 'act:clear-hl', kind: 'action', title: 'Clear All Net Highlights', subtitle: 'Remove color overlays', badge: 'NET', searchText: 'clear net highlight', execute: clearAllHighlights },
      { id: 'act:share-url', kind: 'action', title: 'Copy Shareable View URL', subtitle: 'Serializes camera, nets, layers & finish', badge: 'SHARE', searchText: 'copy share link url hash', execute: () => { void handleShareView(); } },
      { id: 'act:finish-panel', kind: 'action', title: 'Open Finish & Realism Panel', subtitle: 'Solder mask, ENIG/HASL pads, silkscreen & inspection presets', badge: 'PBR', searchText: 'finish realism solder mask enig hasl explode presets lighting', execute: () => { const s = useViewerStore.getState(); s.setSectionOpen(false); s.setAppearanceOpen(true); } },
      { id: 'act:section-panel', kind: 'action', title: 'Open Section & Explode Panel', subtitle: 'Layer explode & cross-section clipping plane', badge: 'VIEW', searchText: 'section explode slice clipping plane', execute: () => { const s = useViewerStore.getState(); s.setAppearanceOpen(false); s.setSectionOpen(true); } },
      { id: 'act:drc', kind: 'action', title: 'Run Design Checks (Worker)', subtitle: 'Verify · DFM/ERC engine: annular ring, trace clearance, edge, single-pin', badge: 'VERIFY', searchText: 'drc dfm erc checks worker verify', execute: () => { const s = useViewerStore.getState(); s.setActiveTab('drc'); if (s.ipcGeometry) { void import('../plugins/drc/drcEngine').then(({ DRC_PRESETS }) => handleRunDrc(DRC_PRESETS.standard.config)); } } },
      { id: 'act:assembly', kind: 'action', title: 'Open Assembly & Soldering Guide', subtitle: 'Review · Step-by-step pulsing placement checklist', badge: 'REVIEW', searchText: 'assembly soldering guide pulse review', execute: () => { const s = useViewerStore.getState(); s.setActiveTab('assembly'); s.setAssemblyMode(true); } },
      ...ALL_WORKSPACE_TOOLS.filter((t) => t.id !== 'drc' && t.id !== 'assembly' && t.id !== 'measure').map((tool) => {
        const ws = getWorkspaceForTab(tool.id);
        return {
          id: `tool:${tool.id}`,
          kind: 'action' as const,
          title: `Open ${tool.label}`,
          subtitle: `${ws.label} · ${tool.description}`,
          badge: ws.label.toUpperCase(),
          searchText: `${tool.label} ${tool.description} ${tool.keywords} ${ws.label}`,
          execute: () => useViewerStore.getState().setActiveTab(tool.id),
        };
      }),
    ];
    return buildUnifiedCommandIndex({
      bomRows,
      nets,
      pins,
      layers,
      extraActions,
      onSelectComponent: (id) => {
        selectAndFocus(id, true);
        useViewerStore.getState().setActiveTab('bom');
      },
      onJumpNet: (netId) => {
        const net = useViewerStore.getState().nets.find((n) => n.id === netId);
        if (net) {
          const used = useViewerStore.getState().highlightedNets.map((h) => h.color);
          highlightNet(netId, net.name, nextHighlightColor(used));
        }
        focusElement(netId);
        useViewerStore.getState().setActiveTab('nets');
      },
      onJumpPin: (pinId) => selectAndFocus(pinId, true),
      onToggleLayer: (layerId) => {
        const layer = useViewerStore.getState().layers.find((l) => l.id === layerId);
        if (layer) toggleLayer(layerId, !layer.visible);
      },
    });
  }, [
    bomRows,
    clearAllHighlights,
    focusElement,
    handleChangeLighting,
    handleRunDrc,
    handleShareView,
    handleToggleBareBoard,
    highlightNet,
    layers,
    nets,
    open,
    packageSpecById,
    pins,
    polarityOverridesRef,
    selectAndFocus,
    showToast,
    toggleLayer,
    whatIfEntries,
    viewerRef,
  ]);
}
