import { useCallback, useRef, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import { applyViewerCameraPose, poseForBoardBboxMm } from '../core/cameraNavigation';
import type { RouteOverlayStep } from '../plugins/connectivity/routeOverlayOrchestration';
import { nextHighlightColor } from '../plugins/search/commandIndex';
import { useViewerStore } from '../state/viewerStore';

export interface UseHighlightControlsOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  bareBoardRef: RefObject<boolean>;
  disableBareBoardRef: RefObject<() => void>;
  showToast: (msg: string) => void;
}

/**
 * Net highlighting disposer map, element focus, route-step camera framing,
 * and selection+focus helpers (extracted from App.tsx).
 */
export function useHighlightControls({
  viewerRef,
  bareBoardRef,
  disableBareBoardRef,
  showToast,
}: UseHighlightControlsOptions) {
  const netHighlightDisposersRef = useRef<Map<string, () => void>>(new Map());

  const clearHighlightDisposers = useCallback(() => {
    netHighlightDisposersRef.current.clear();
  }, []);

  // Clear all active net highlights helper
  const clearAllHighlights = useCallback(() => {
    for (const dispose of netHighlightDisposersRef.current.values()) {
      try {
        dispose();
      } catch {
        // board may have been unloaded already
      }
    }
    netHighlightDisposersRef.current.clear();
    useViewerStore.getState().setHighlightedNets([]);
  }, []);

  const highlightNet = useCallback((netId: string, netName: string, color?: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
    }
    const resolvedColor =
      color ??
      nextHighlightColor(
        useViewerStore
          .getState()
          .highlightedNets.filter((h) => h.netId !== netId)
          .map((h) => h.color),
      );
    try {
      const dispose = viewer.highlight({ net: netId }, { color: resolvedColor });
      netHighlightDisposersRef.current.set(netId, dispose);
      const curr = useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId);
      useViewerStore.getState().setHighlightedNets([...curr, { netId, netName, color: resolvedColor }]);
    } catch (err) {
      showToast(`Could not highlight net: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [showToast, viewerRef]);

  const removeNetHighlight = useCallback((netId: string) => {
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
      netHighlightDisposersRef.current.delete(netId);
    }
    useViewerStore
      .getState()
      .setHighlightedNets(useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId));
  }, []);

  const focusElement = useCallback((id: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.focus(id);
    } catch {
      // unknown element id
    }
  }, [viewerRef]);

  /** Route step player focus: frame the leg bbox approaching from its
   *  TOP/BOTTOM side; element focus fallback when geometry is unknown. */
  const handleRouteStepFocus = useCallback((step: RouteOverlayStep) => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded) return;
    if (step.bboxMm) {
      const bounds = viewer.getBoardBounds();
      const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
      const pose = poseForBoardBboxMm(
        step.bboxMm, yCenter, step.side === 'BOTTOM' ? -1 : 1,
      );
      if (pose) {
        applyViewerCameraPose(viewer, pose, true);
        return;
      }
    }
    if (step.elementId) focusElement(step.elementId);
  }, [focusElement, viewerRef]);

  const selectAndFocus = useCallback(
    (id: string | null, shouldFocus = false) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded) return;
      try {
        viewer.select(id);
        const info = id ? viewer.info(id) : null;
        const resolvedComp =
          info?.kind === 'component'
            ? info.id
            : typeof info?.properties?.component === 'string'
              ? info.properties.component
              : null;
        if (shouldFocus && resolvedComp && bareBoardRef.current) {
          disableBareBoardRef.current();
          showToast('Exited Bare Board view to reveal selected component.');
        }
        useViewerStore.getState().setSelection(info, resolvedComp);
        if (id && shouldFocus) viewer.focus(id);
      } catch {
        // ignore unknown element
      }
    },
    [bareBoardRef, disableBareBoardRef, showToast, viewerRef],
  );

  return {
    clearHighlightDisposers,
    clearAllHighlights,
    highlightNet,
    removeNetHighlight,
    focusElement,
    handleRouteStepFocus,
    selectAndFocus,
  };
}
