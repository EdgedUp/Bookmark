import {
  useCallback, useEffect, useMemo, useRef, useState, type RefObject,
} from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import {
  emptyVirtualDepop, virtualDepopForBoard, virtualDepopRemoveMany,
  virtualDepopRestoreAll, virtualDepopToggle, virtualDepopUndo,
  type VirtualDepopState,
} from '../plugins/bom/virtualDepop';

export interface VirtualDepopControls {
  removedIds: ReadonlySet<string>;
  removedCount: number;
  canUndo: boolean;
  toggle: (componentId: string) => void;
  removeMany: (componentIds: readonly string[]) => void;
  restoreAll: () => void;
  undo: () => void;
}

/**
 * Session-only virtual depopulate owner. One swappable
 * viewer.hide({ids}) disposer (ref-counted in @boardui/viewer, so it
 * composes with Bare Board), re-applied when modelsShown flips so a
 * runtime model swap cannot resurrect a removed part. Board swap
 * clears state + undo and drops the disposer without applying stale
 * ids to the new board. Global Clear never touches this.
 */
export function useVirtualDepop(
  viewerRef: RefObject<BoardViewerElement | null>,
  boardSha256: string,
  modelsShown: boolean,
) {
  const [state, setState] = useState<VirtualDepopState>(
    () => emptyVirtualDepop(boardSha256),
  );
  const restoreRef = useRef<(() => void) | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Board swap: clear everything, drop disposer (old ids are stale).
  const prevBoardRef = useRef(boardSha256);
  useEffect(() => {
    if (prevBoardRef.current === boardSha256) return;
    prevBoardRef.current = boardSha256;
    restoreRef.current?.();
    restoreRef.current = null;
    setState((s) => virtualDepopForBoard(s, boardSha256));
  }, [boardSha256]);

  const applyHide = useCallback((ids: readonly string[]) => {
    restoreRef.current?.();
    restoreRef.current = null;
    const viewer = viewerRef.current;
    if (!viewer?.loaded || ids.length === 0) return;
    // Only hide ids the viewer actually knows (stale-id guard).
    const known = new Set(viewer.ids('component'));
    const live = ids.filter((id) => known.has(id));
    if (live.length > 0) restoreRef.current = viewer.hide({ ids: live });
  }, [viewerRef]);

  // Re-apply on removal change and on model-source toggles.
  useEffect(() => {
    applyHide(state.removedIds);
  }, [state.removedIds, modelsShown, applyHide]);

  // Unmount: restore bodies if viewer still alive.
  useEffect(() => () => {
    restoreRef.current?.();
    restoreRef.current = null;
  }, []);

  const toggle = useCallback((componentId: string) => {
    setState((s) => virtualDepopToggle(
      virtualDepopForBoard(s, prevBoardRef.current), componentId,
    ));
  }, []);
  const removeMany = useCallback((componentIds: readonly string[]) => {
    setState((s) => virtualDepopRemoveMany(
      virtualDepopForBoard(s, prevBoardRef.current), componentIds,
    ));
  }, []);
  const restoreAll = useCallback(() => {
    setState((s) => virtualDepopRestoreAll(s));
  }, []);
  const undo = useCallback(() => {
    setState((s) => virtualDepopUndo(s));
  }, []);

  const removedIds = useMemo(
    () => new Set(state.removedIds), [state.removedIds],
  );
  const controls = useMemo<VirtualDepopControls>(() => ({
    removedIds,
    removedCount: state.removedIds.length,
    canUndo: state.undoStack.length > 0,
    toggle, removeMany, restoreAll, undo,
  }), [removedIds, state.removedIds.length, state.undoStack.length,
    toggle, removeMany, restoreAll, undo]);

  const reapply = useCallback(() => {
    applyHide(stateRef.current.removedIds);
  }, [applyHide]);
  return { controls, removedIds, state, reapply };
}
