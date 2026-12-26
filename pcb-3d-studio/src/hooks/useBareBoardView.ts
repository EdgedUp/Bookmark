import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';

/**
 * Manages the Bare Board view (hiding/restoring all components via `viewer.hide`),
 * keeping the hide override synced across board loads and runtime model toggles.
 */
export function useBareBoardView(
  viewerRef: RefObject<BoardViewerElement | null>,
  boardSha256: string,
  modelsShown: boolean,
  showToast: (msg: string) => void,
) {
  const [bareBoard, setBareBoard] = useState(false);
  const restoreRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    restoreRef.current?.();
    restoreRef.current = null;
    setBareBoard(false);
  }, [boardSha256]);

  const reapplyBareBoard = useCallback((viewer: BoardViewerElement | null = viewerRef.current) => {
    if (!viewer?.loaded) return;
    const compIds = viewer.ids('component');
    if (compIds.length === 0) return;
    restoreRef.current?.();
    restoreRef.current = viewer.hide({ ids: compIds });
  }, [viewerRef]);

  useEffect(() => {
    if (!bareBoard) return;
    reapplyBareBoard();
  }, [bareBoard, modelsShown, reapplyBareBoard]);

  const enableBareBoard = useCallback((viewer: BoardViewerElement | null = viewerRef.current): boolean => {
    if (!viewer?.loaded) return false;
    const compIds = viewer.ids('component');
    if (compIds.length === 0) return false;
    restoreRef.current?.();
    restoreRef.current = viewer.hide({ ids: compIds });
    setBareBoard(true);
    return true;
  }, [viewerRef]);

  const disableBareBoard = useCallback(() => {
    restoreRef.current?.();
    restoreRef.current = null;
    setBareBoard(false);
  }, []);

  const handleToggleBareBoard = useCallback(() => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded) return;
    if (restoreRef.current) {
      disableBareBoard();
      showToast('Components shown.');
      return;
    }
    const compIds = viewer.ids('component');
    if (compIds.length === 0) {
      showToast('No components found to hide.');
      return;
    }
    restoreRef.current = viewer.hide({ ids: compIds });
    setBareBoard(true);
    showToast(`Bare board view — hid ${compIds.length} component${compIds.length === 1 ? '' : 's'}.`);
  }, [disableBareBoard, showToast, viewerRef]);

  return {
    bareBoard,
    reapplyBareBoard,
    enableBareBoard,
    disableBareBoard,
    handleToggleBareBoard,
  };
}
