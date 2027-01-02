import { useCallback, type RefObject } from 'react';
import type {
  BoardAppearanceOptions,
  BoardViewerElement,
  ClippingPlaneConfig,
} from '@boardui/viewer';
import type { DrcRuleConfig } from '../plugins/drc/drcEngine';
import type { ExportKind, ParsedSuperCommand } from '../plugins/search/commandParser';
import { useViewerStore } from '../state/viewerStore';
import { formatElementCoordsMm, type FormattedElementCoords } from '../utils/exportPipeline';
import { resetViewerCameraUp } from '../core/cameraNavigation';
import type { LayerPreset } from './useLayerControls';

export interface UseSuperCommandDispatcherOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  applyLayerPreset: (preset: LayerPreset) => void;
  clearAllHighlights: () => void;
  focusElement: (id: string) => void;
  handleChangeAppearance: (patch: Partial<BoardAppearanceOptions>) => void;
  handleChangeClipping: (plane: ClippingPlaneConfig | null) => void;
  handleChangeExplode: (factor: number, animate?: boolean) => void;
  handleCopyCoords: (coords: FormattedElementCoords, id: string) => void;
  handleExport: (kind: ExportKind) => void | Promise<void>;
  handleRunDrc: (config: DrcRuleConfig) => void;
  handleShareView: () => void | Promise<void>;
  handleToggleSilkscreenLabels: (on: boolean) => void;
  highlightNet: (netId: string, netName: string, color?: string) => void;
  selectAndFocus: (id: string | null, shouldFocus?: boolean) => void;
  showToast: (msg: string) => void;
}

/**
 * Dispatches parsed command-bar super-commands against the active viewer,
 * store, and action handlers (extracted from App.tsx).
 */
export function useSuperCommandDispatcher({
  viewerRef,
  applyLayerPreset,
  clearAllHighlights,
  focusElement,
  handleChangeAppearance,
  handleChangeClipping,
  handleChangeExplode,
  handleCopyCoords,
  handleExport,
  handleRunDrc,
  handleShareView,
  handleToggleSilkscreenLabels,
  highlightNet,
  selectAndFocus,
  showToast,
}: UseSuperCommandDispatcherOptions) {
  return useCallback(
    (cmd: ParsedSuperCommand): boolean => {
      const s = useViewerStore.getState();
      const viewer = viewerRef.current;
      const resolveElementId = (raw: string): string | null => {
        const needle = raw.trim().toLowerCase();
        if (!needle) return null;
        const comp = s.bomRows.find(
          (r) => r.id.toLowerCase() === needle || r.refDes.toLowerCase() === needle,
        );
        if (comp) return comp.id;
        const net = s.nets.find(
          (n) => n.id.toLowerCase() === needle || n.name.toLowerCase() === needle,
        );
        if (net) return net.id;
        const pin = s.pins.find(
          (p) =>
            p.id.toLowerCase() === needle ||
            `${p.refDes}.${p.number}`.toLowerCase() === needle ||
            `${p.refDes}-${p.number}`.toLowerCase() === needle,
        );
        if (pin) return pin.id;
        if (viewer?.loaded && viewer.info(raw.trim())) return raw.trim();
        return null;
      };
      const matchLayers = (query: string) => {
        const needle = query.trim().toLowerCase();
        const exact = s.layers.filter(
          (l) => l.id.toLowerCase() === needle || l.name.toLowerCase() === needle,
        );
        if (exact.length > 0) return exact;
        return s.layers.filter((l) =>
          `${l.id} ${l.name} ${l.role ?? ''} ${l.side ?? ''}`.toLowerCase().includes(needle),
        );
      };

      switch (cmd.type) {
        case 'focus': {
          const targetId = resolveElementId(cmd.target);
          if (!targetId) {
            showToast(`Could not find "${cmd.target}".`);
            return false;
          }
          selectAndFocus(targetId, true);
          return true;
        }
        case 'net': {
          const needle = cmd.name.trim().toLowerCase();
          const net =
            s.nets.find((n) => n.name.toLowerCase() === needle || n.id.toLowerCase() === needle) ??
            s.nets.find((n) => n.name.toLowerCase().includes(needle));
          if (!net) {
            showToast(`Net "${cmd.name}" not found.`);
            return false;
          }
          highlightNet(net.id, net.name, cmd.color);
          focusElement(net.id);
          s.setActiveTab('nets');
          return true;
        }
        case 'clear-nets':
          clearAllHighlights();
          showToast('Cleared all net highlights.');
          return true;
        case 'explode':
          handleChangeExplode(cmd.percent / 100, s.explodeAnimated);
          showToast(`Layer explode set to ${Math.round(cmd.percent)}%.`);
          return true;
        case 'slice': {
          if (cmd.axis === 'off') {
            handleChangeClipping(null);
            showToast('Cross-section clipping plane disabled.');
            return true;
          }
          const bounds = viewer?.getBoardBounds() ?? null;
          const idx = cmd.axis === 'x' ? 0 : cmd.axis === 'y' ? 1 : 2;
          const lo = bounds ? bounds.min[idx] : -0.05;
          const hi = bounds ? bounds.max[idx] : 0.05;
          const span = Math.max(hi - lo, 0.001);
          const pct = Math.max(0, Math.min(100, cmd.percent ?? 50));
          const position = (lo - span * 0.02) + (pct / 100) * (span * 1.04);
          handleChangeClipping({ axis: cmd.axis, position, flip: Boolean(cmd.flip) });
          showToast(`Clip ${cmd.axis.toUpperCase()} @ ${Math.round(pct)}%${cmd.flip ? ' (flipped)' : ''}`);
          return true;
        }
        case 'labels': {
          const next = cmd.mode === 'toggle' ? !s.silkscreenLabelsVisible : cmd.mode === 'on';
          handleToggleSilkscreenLabels(next);
          showToast(`3D silkscreen RefDes labels ${next ? 'shown' : 'hidden'}.`);
          return true;
        }
        case 'procedural': {
          const next = cmd.mode === 'toggle' ? !s.proceduralModelsEnabled : cmd.mode === 'on';
          s.setProceduralModelsEnabled(next);
          showToast(`Procedural 3D packages ${next ? 'enabled' : 'disabled'}.`);
          return true;
        }
        case 'drc':
          s.setActiveTab('drc');
          if (s.ipcGeometry) {
            void import('../plugins/drc/drcEngine').then(({ DRC_PRESETS }) => {
              handleRunDrc(DRC_PRESETS.standard.config);
            });
          }
          return true;
        case 'assembly':
          s.setActiveTab('assembly');
          s.setAssemblyMode(true);
          return true;
        case 'view':
          if (!viewer?.loaded) return false;
          if (cmd.preset === 'fit') { resetViewerCameraUp(viewer); viewer.frame(); }
          else { resetViewerCameraUp(viewer); viewer.setView(cmd.preset); }
          return true;
        case 'xray': {
          const next = cmd.mode === 'toggle' ? !s.xray : cmd.mode === 'on';
          s.setXray(next);
          viewer?.setXray(next);
          showToast(`X-Ray mode ${next ? 'enabled' : 'disabled'}.`);
          return true;
        }
        case 'hide-layer':
        case 'show-layer': {
          if (!viewer?.loaded) return false;
          const matches = matchLayers(cmd.query);
          if (matches.length === 0) {
            showToast(`No layer matches "${cmd.query}".`);
            return false;
          }
          const visible = cmd.type === 'show-layer';
          for (const l of matches) viewer.setLayerVisible(l.id, visible);
          s.setLayers(viewer.layers);
          showToast(`${visible ? 'Shown' : 'Hidden'} ${matches.length} layer(s).`);
          return true;
        }
        case 'isolate-layer': {
          if (!viewer?.loaded) return false;
          const matches = matchLayers(cmd.query);
          if (matches.length === 0) {
            showToast(`No layer matches "${cmd.query}".`);
            return false;
          }
          const keep = new Set(matches.map((l) => l.id));
          for (const l of viewer.layers) viewer.setLayerVisible(l.id, keep.has(l.id));
          s.setLayers(viewer.layers);
          showToast(`Isolated ${matches.length} layer(s).`);
          return true;
        }
        case 'layers-reset':
          applyLayerPreset('all-board');
          showToast('Restored default board layers.');
          return true;
        case 'finish':
          handleChangeAppearance({ padFinish: cmd.preset });
          showToast(`Pad finish set to ${cmd.preset.toUpperCase()}.`);
          return true;
        case 'mask':
          handleChangeAppearance({
            solderMaskPreset: cmd.preset,
            solderMaskColor: undefined,
            ...(cmd.finish ? { solderMaskFinish: cmd.finish } : {}),
          });
          showToast(`Solder mask set to ${cmd.preset}${cmd.finish ? ` (${cmd.finish})` : ''}.`);
          return true;
        case 'silk':
          handleChangeAppearance({ silkscreenColor: cmd.preset });
          showToast(`Silkscreen ink set to ${cmd.preset}.`);
          return true;
        case 'export':
          handleExport(cmd.kind);
          return true;
        case 'copy-link':
          void handleShareView();
          return true;
        case 'copy-xy': {
          const id = cmd.target ? resolveElementId(cmd.target) : (s.selection?.id ?? null);
          if (!id || !s.geometryIndex) {
            showToast(cmd.target ? `No bounds found for "${cmd.target}".` : 'Select an element first.');
            return false;
          }
          const box = s.geometryIndex.getBox(id);
          if (!box) {
            showToast(`No 3D bounds found for ${id}.`);
            return false;
          }
          handleCopyCoords(formatElementCoordsMm(box), id);
          return true;
        }
      }
    },
    [
      applyLayerPreset,
      clearAllHighlights,
      focusElement,
      handleChangeAppearance,
      handleChangeClipping,
      handleChangeExplode,
      handleCopyCoords,
      handleExport,
      handleRunDrc,
      handleShareView,
      handleToggleSilkscreenLabels,
      highlightNet,
      selectAndFocus,
      showToast,
      viewerRef,
    ],
  );
}
