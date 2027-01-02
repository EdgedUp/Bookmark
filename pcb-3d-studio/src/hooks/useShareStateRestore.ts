import { useCallback, type RefObject } from 'react';
import type { BoardLightingOptions, BoardViewerElement } from '@boardui/viewer';
import {
  savePolarityOverrides,
  type PolarityOverridesMap,
} from '../plugins/models/polarityOverrides';
import { DEFAULT_APPEARANCE, useViewerStore } from '../state/viewerStore';
import { presetLighting } from '../utils/lightingConfig';
import type { ShareableViewState } from '../utils/urlState';
import { applyViewerCameraPose } from '../core/cameraNavigation';

export interface UseShareStateRestoreOptions {
  pendingShareStateRef: RefObject<ShareableViewState | null>;
  polarityOverridesRef: RefObject<PolarityOverridesMap>;
  setPolarityOverrides: (next: PolarityOverridesMap) => void;
  handleChangeLighting: (patch: Partial<BoardLightingOptions>) => void;
  enableBareBoard: (viewer?: BoardViewerElement | null) => boolean;
  highlightNet: (netId: string, netName: string, color?: string) => void;
  selectAndFocus: (id: string | null, shouldFocus?: boolean) => void;
}

/**
 * Restores URL-hash shareable viewer state (appearance, explode, clipping,
 * lighting, polarity overrides, bare board, layers, nets, selection, camera)
 * once a board finishes loading into `<board-viewer>`.
 */
export function useShareStateRestore({
  pendingShareStateRef,
  polarityOverridesRef,
  setPolarityOverrides,
  handleChangeLighting,
  enableBareBoard,
  highlightNet,
  selectAndFocus,
}: UseShareStateRestoreOptions) {
  return useCallback(
    (viewer: BoardViewerElement) => {
      const share = pendingShareStateRef.current;
      const store = useViewerStore.getState();
      if (!share) {
        viewer.setAppearance(store.appearance);
        if (store.explodeFactor > 0.001) viewer.setExplode(store.explodeFactor, false);
        viewer.setSilkscreenLabelsVisible(store.silkscreenLabelsVisible);
        return;
      }
      pendingShareStateRef.current = null;
      if (share.appearance) {
        const merged = { ...DEFAULT_APPEARANCE, ...share.appearance };
        store.setAppearance(merged);
        viewer.setAppearance(merged);
      }
      if (typeof share.explodeFactor === 'number') {
        store.setExplodeFactor(share.explodeFactor);
        viewer.setExplode(share.explodeFactor, false);
      }
      if (share.clippingPlane) {
        store.setClippingPlane(share.clippingPlane);
        viewer.setClippingPlane(share.clippingPlane);
      }
      if (typeof share.silkscreenLabelsVisible === 'boolean') {
        store.setSilkscreenLabelsVisible(share.silkscreenLabelsVisible);
        viewer.setSilkscreenLabelsVisible(share.silkscreenLabelsVisible);
      }
      if (typeof share.xray === 'boolean') {
        store.setXray(share.xray);
        viewer.setXray(share.xray);
      }
      if (share.lighting) {
        handleChangeLighting(presetLighting(share.lighting));
      }
      if (share.polarityOverrides?.length) {
        const next: PolarityOverridesMap = { ...polarityOverridesRef.current };
        for (const k of share.polarityOverrides) next[k] = true;
        polarityOverridesRef.current = next;
        setPolarityOverrides(next);
        savePolarityOverrides(next);
      }
      if (share.bareBoard) {
        enableBareBoard(viewer);
      }
      if (share.visibleLayerIds?.length || share.hiddenLayerIds?.length) {
        const layerIds = new Set(viewer.layers.map((l) => l.id));
        for (const id of share.visibleLayerIds ?? []) {
          if (layerIds.has(id)) viewer.setLayerVisible(id, true);
        }
        for (const id of share.hiddenLayerIds ?? []) {
          if (layerIds.has(id)) viewer.setLayerVisible(id, false);
        }
        store.setLayers(viewer.layers);
      }
      if (share.highlightedNets?.length) {
        const nets = useViewerStore.getState().nets;
        for (const item of share.highlightedNets) {
          const net = nets.find((n) => n.id === item.netId);
          highlightNet(item.netId, net?.name ?? item.netId.replace(/^net\//, ''), item.color);
        }
      }
      if (share.selectionId) {
        selectAndFocus(share.selectionId, false);
      }
      if (share.activeTab) {
        useViewerStore.getState().setActiveTab(share.activeTab);
      }
      if (share.camera) {
        applyViewerCameraPose(viewer, { ...share.camera, up: share.camera.up ?? [0, 1, 0] }, false);
      }
    },
    [
      enableBareBoard,
      handleChangeLighting,
      highlightNet,
      pendingShareStateRef,
      polarityOverridesRef,
      selectAndFocus,
      setPolarityOverrides,
    ],
  );
}
