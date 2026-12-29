import {
  useCallback, useEffect, useMemo, useRef, useState, type RefObject,
} from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import {
  createPlanePeekController, type PlanePeekControls,
} from '../plugins/signals/planePeek';
import type { PlaneHopMetadata } from '../plugins/signals/planeFill';
import { useViewerStore } from '../state/viewerStore';

export interface UsePlanePeekOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  /** Board identity stamp: snapshot taken under another board is
   *  stale and dropped without restoring on clear/swap. */
  boardSha256: string;
  /** Any bare-board change ends Peek (restore first). */
  bareBoard: boolean;
  showToast: (msg: string) => void;
}

/**
 * App-level owner of the one plane Peek (see planePeek.ts for the
 * controller contract). Panels receive `controls` only — they never
 * touch the viewer. Clear/restore triggers wired here and in App:
 * toggle off, Clear highlights, route close / signal overlay off
 * (panel onClear), any layer-control mutation incl. isolateLayerNames
 * (App passes `clear` as useLayerControls' before-change callback,
 * so restore runs before the user's layer change applies),
 * bareBoard change, board swap (stale drop, no restore), panel
 * unmount (panel effect), and App unmount.
 */
export function usePlanePeek({
  viewerRef, boardSha256, bareBoard, showToast,
}: UsePlanePeekOptions) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const boardShaRef = useRef(boardSha256);
  boardShaRef.current = boardSha256;

  const controllerRef = useRef<ReturnType<typeof createPlanePeekController> | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createPlanePeekController({
      getViewer: () => viewerRef.current,
      onLayersChanged: () => {
        const viewer = viewerRef.current;
        if (viewer?.loaded) {
          useViewerStore.getState().setLayers(viewer.layers);
        }
      },
    });
  }
  const controller = controllerRef.current;

  const sync = useCallback(() => {
    setActiveKey(controller.activeKey);
  }, [controller]);

  const toggle = useCallback((meta: PlaneHopMetadata) => {
    const wasActive = controller.activeKey !== null;
    const next = controller.toggle(meta, boardShaRef.current || null);
    sync();
    if (next) {
      showToast(
        `Peeking plane ${meta.layerName} (isolated with drill + outer layers): native highlight tints `
        + `${meta.netName} on all visible layers; layer visibility `
        + 'restores when Peek is turned off.',
      );
    } else if (!wasActive) {
      showToast('Could not peek plane — viewer not ready or net unknown.');
    }
  }, [controller, showToast, sync]);

  /** Clear + restore, stale-board guarded. */
  const clear = useCallback(() => {
    if (controller.activeKey === null) return;
    controller.clear(boardShaRef.current || null);
    sync();
  }, [controller, sync]);

  // Board swap: drop the stale snapshot without restoring old layer
  // ids onto the new board.
  const prevBoardShaRef = useRef(boardSha256);
  useEffect(() => {
    if (prevBoardShaRef.current === boardSha256) return;
    prevBoardShaRef.current = boardSha256;
    controller.clearStale();
    sync();
  }, [boardSha256, controller, sync]);

  // Bare-board toggle (either direction) ends Peek with restore.
  const prevBareRef = useRef(bareBoard);
  useEffect(() => {
    if (prevBareRef.current === bareBoard) return;
    prevBareRef.current = bareBoard;
    clear();
  }, [bareBoard, clear]);

  // App unmount: restore if the viewer is still alive.
  useEffect(() => () => {
    controller.clear(boardShaRef.current || null);
  }, [controller]);

  const controls = useMemo<PlanePeekControls>(() => ({
    activeKey,
    onToggle: toggle,
    onClear: clear,
  }), [activeKey, toggle, clear]);

  return { controls, clear, toggle, activeKey };
}
