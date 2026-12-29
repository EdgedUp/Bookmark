import { useCallback, useRef, useState, type RefObject } from 'react';
import { OPTIONAL_ROLES, type BoardViewerElement } from '@boardui/viewer';
import { useViewerStore } from '../state/viewerStore';

export type LayerPreset =
  | 'all-board'
  | 'copper'
  | 'top'
  | 'bottom'
  | 'all'
  | 'signals'
  | 'no-planes'
  | 'planes';

export interface UseLayerControlsOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  /** Runs before every visibility mutation (toggle/isolate/preset/
   *  isolateLayerNames): App clears plane Peek here so its snapshot
   *  restore happens before — never undoes — the user's change. */
  onBeforeVisibilityChange?: () => void;
}

/**
 * Layer visibility, preset, and auto-isolate controls synchronized with the
 * BoardViewer element and Zustand store (extracted from App.tsx).
 */
export function useLayerControls({
  viewerRef, onBeforeVisibilityChange,
}: UseLayerControlsOptions) {
  const [autoIsolateLayer, setAutoIsolateLayer] = useState(false);
  const autoIsolateLayerRef = useRef(autoIsolateLayer);
  autoIsolateLayerRef.current = autoIsolateLayer;

  const toggleLayer = useCallback((id: string, visible: boolean) => {
    onBeforeVisibilityChange?.();
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.setLayerVisible(id, visible);
      useViewerStore.getState().setLayers(viewer.layers);
    } catch {
      // ignore
    }
  }, [viewerRef, onBeforeVisibilityChange]);

  const isolateLayer = useCallback((id: string) => {
    onBeforeVisibilityChange?.();
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    for (const l of viewer.layers) {
      viewer.setLayerVisible(l.id, l.id === id);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, [viewerRef, onBeforeVisibilityChange]);

  const applyLayerPreset = useCallback((preset: LayerPreset) => {
    onBeforeVisibilityChange?.();
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    const isPlaneName = (name: string) =>
      /(?:^|[_\-.\s])(gnd|pgnd|agnd|dgnd|pwr|power|vcc|vdd|plane|ground)(?:$|[_\-.\s\d])/i.test(name);
    for (const l of viewer.layers) {
      let show = true;
      const isOptional = Boolean(l.role && OPTIONAL_ROLES.has(l.role));
      if (preset === 'all-board') show = !isOptional;
      else if (preset === 'copper') show = l.kind === 'layer' && l.role === 'COPPER';
      else if (preset === 'top') show = l.kind === 'drill' || (!isOptional && l.side === 'TOP');
      else if (preset === 'bottom') show = l.kind === 'drill' || (!isOptional && l.side === 'BOTTOM');
      else if (preset === 'signals') show = l.kind === 'drill' || ((/signal/i.test(l.name) || l.role === 'COPPER') && !isPlaneName(l.name)) || l.role === 'SOLDERMASK' || l.role === 'SILKSCREEN';
      else if (preset === 'no-planes') show = !isOptional && !isPlaneName(l.name);
      else if (preset === 'planes') show = l.kind === 'drill' || isPlaneName(l.name);
      else show = true;
      viewer.setLayerVisible(l.id, show);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, [viewerRef, onBeforeVisibilityChange]);

  const isolateLayerByName = useCallback(
    (layerName: string) => {
      onBeforeVisibilityChange?.();
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded || !layerName) return;
      const needle = layerName.trim().toLowerCase();
      const match =
        viewer.layers.find((l) => l.name.trim().toLowerCase() === needle) ??
        viewer.layers.find((l) => l.id.trim().toLowerCase() === needle || l.id.toLowerCase().endsWith(`/${needle}`));
      if (!match) return;
      for (const l of viewer.layers) {
        viewer.setLayerVisible(l.id, l.id === match.id || l.kind === 'drill');
      }
      useViewerStore.getState().setLayers(viewer.layers);
    },
    [viewerRef, onBeforeVisibilityChange],
  );

  const isolateLayerNames = useCallback(
    (layerNames: string[]) => {
      onBeforeVisibilityChange?.();
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded || layerNames.length === 0) return;
      const keys = new Set(layerNames.map((n) => n.trim().toLowerCase()));
      for (const l of viewer.layers) {
        const hit =
          l.kind === 'drill' ||
          keys.has(l.name.trim().toLowerCase()) ||
          keys.has(l.id.trim().toLowerCase());
        viewer.setLayerVisible(l.id, hit);
      }
      useViewerStore.getState().setLayers(viewer.layers);
    },
    [viewerRef, onBeforeVisibilityChange],
  );

  return {
    autoIsolateLayer,
    setAutoIsolateLayer,
    autoIsolateLayerRef,
    toggleLayer,
    isolateLayer,
    applyLayerPreset,
    isolateLayerByName,
    isolateLayerNames,
  };
}
