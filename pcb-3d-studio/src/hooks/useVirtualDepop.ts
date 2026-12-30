import {
  useCallback, useEffect, useMemo, useRef, useState, type RefObject,
} from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import {
  emptyVirtualDepop, virtualDepopForBoard, virtualDepopRemoveMany,
  virtualDepopReplace,
  virtualDepopRestoreAll, virtualDepopToggle, virtualDepopUndo,
  type VirtualDepopState,
} from '../plugins/bom/virtualDepop';

export interface VirtualDepopControls {
  /** Manual removals only — toggle/undo/restore act on these. */
  removedIds: ReadonlySet<string>;
  removedCount: number;
  canUndo: boolean;
  toggle: (componentId: string) => void;
  removeMany: (componentIds: readonly string[]) => void;
  /** Atomic replace of the manual set (scenario load); one undo. */
  replace: (componentIds: readonly string[]) => void;
  restoreAll: () => void;
  undo: () => void;
  /** Stage 3A: manual ∪ (sync ON ? active rework DNP : ∅). Display,
   *  export, ghost and connectivity consumers read the effective set;
   *  absent = manual only. */
  effectiveRemovedIds?: ReadonlySet<string>;
  effectiveRemovedCount?: number;
  /** Component ids with an active remove-component rework mod. */
  reworkDnpIds?: ReadonlySet<string>;
  reworkDnpSyncOn?: boolean;
  /** Promote a manually removed part to a remove-component mod. */
  onPromoteToRework?: (componentId: string) => void;
  /** Stage 4: active scenario name (session-only; clears on board
   *  swap, restore-all, or any manual removal change). */
  scenarioName?: string | null;
  scenarioNote?: string | null;
  /** Resolved white-wire what-if jumpers (Stage 3B toggle ON). */
  jumperCount?: number;
  /** Save current manual set + Rework sync toggles as scenario JSON. */
  onSaveScenario?: (name: string, note: string) => void;
  /** Load a scenario JSON file (allowed with zero removals). */
  onLoadScenarioFile?: (file: File) => void;
  /** Open App's single shared scenario file input. */
  onRequestLoadScenario?: () => void;
  /** Manual-removal toast with inline Undo (board-stale guarded). */
  onRemovalToast?: (msg: string, componentId: string) => void;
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
  /** Extra ids hidden alongside manual removals (Stage 3A rework DNP
   *  sync while ON; empty set while OFF). Never enters the manual
   *  state or its undo stack. */
  extraRemovedIds?: ReadonlySet<string>,
  /** GPU-recovery remount generation: reapply after BoardViewer remount. */
  viewerGeneration = 0,
  /** Bumped when the remounted viewer's GLB reload completes. */
  viewerReadyGeneration = 0,
) {
  const [state, setState] = useState<VirtualDepopState>(
    () => emptyVirtualDepop(boardSha256),
  );
  const restoreRef = useRef<(() => void) | null>(null);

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

  // Effective set = manual ∪ extra (rework DNP while sync ON). The
  // single hide disposer always applies the effective set, so sync
  // OFF restores rework-only bodies and manual ones stay hidden.
  const effectiveRemovedIds = useMemo<ReadonlySet<string>>(() => {
    // Board-swap render before the clear effect lands: stale manual
    // ids from the previous board must never hide new-board parts.
    const manual = state.boardKey === boardSha256 ? state.removedIds : [];
    const out = new Set(manual);
    if (extraRemovedIds) for (const id of extraRemovedIds) out.add(id);
    return out;
  }, [state.removedIds, state.boardKey, boardSha256, extraRemovedIds]);
  const effectiveRef = useRef(effectiveRemovedIds);
  effectiveRef.current = effectiveRemovedIds;

  // Re-apply on removal change, model-source toggles, and
  // GPU-recovery remount/reload (old disposer died with the old
  // viewer; generation bump no-ops until loaded, ready bump hides).
  useEffect(() => {
    applyHide([...effectiveRemovedIds]);
  }, [effectiveRemovedIds, modelsShown, applyHide, viewerGeneration, viewerReadyGeneration]);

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
  const replace = useCallback((componentIds: readonly string[]) => {
    setState((s) => virtualDepopReplace(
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
    toggle, removeMany, replace, restoreAll, undo,
  }), [removedIds, state.removedIds.length, state.undoStack.length,
    toggle, removeMany, replace, restoreAll, undo]);

  const reapply = useCallback(() => {
    applyHide([...effectiveRef.current]);
  }, [applyHide]);
  return { controls, removedIds, effectiveRemovedIds, state, reapply };
}
