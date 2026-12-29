/**
 * Virtual component removal ("What-If Depopulate") — pure state logic.
 *
 * Non-destructive overlay on the as-built board: physical copper
 * (pads/traces/vias/pours) is never touched; only the 3D body is
 * hidden and component-through logical linkages are banned on query.
 * Session-only, keyed to the board identity stamp; never persisted.
 */

export const VIRTUAL_DEPOP_UNDO_CAP = 50;
/** Right-click drag beyond this (CSS px) is a pan, not a ghost pick. */
export const GHOST_PICK_DRAG_THRESHOLD_PX = 4; // matches cameraNavigation clickSlop

export interface VirtualDepopState {
  boardKey: string;
  /** Viewer component ids (== BomRow.id == ConnComponent.id). */
  removedIds: readonly string[];
  /** Immutable snapshots, oldest first, capped. */
  undoStack: readonly (readonly string[])[];
}

export function emptyVirtualDepop(boardKey: string): VirtualDepopState {
  return { boardKey, removedIds: [], undoStack: [] };
}

function withUndo(
  state: VirtualDepopState,
  removedIds: readonly string[],
): VirtualDepopState {
  if (
    removedIds.length === state.removedIds.length
    && removedIds.every((id, i) => id === state.removedIds[i])
  ) return state;
  const undoStack = [...state.undoStack, [...state.removedIds]]
    .slice(-VIRTUAL_DEPOP_UNDO_CAP);
  return { ...state, removedIds: [...removedIds], undoStack };
}

export function virtualDepopToggle(
  state: VirtualDepopState, componentId: string,
): VirtualDepopState {
  return state.removedIds.includes(componentId)
    ? withUndo(state, state.removedIds.filter((id) => id !== componentId))
    : withUndo(state, [...state.removedIds, componentId]);
}

export function virtualDepopRemoveMany(
  state: VirtualDepopState, componentIds: readonly string[],
): VirtualDepopState {
  const next = [...state.removedIds];
  for (const id of componentIds) if (!next.includes(id)) next.push(id);
  return withUndo(state, next);
}

/** Atomic replace (scenario load): one undo snapshot, so a single
 *  Ctrl+Z restores the prior manual set. Ids deduped, order kept.
 *  Manual only — Rework-sync ids never enter through here. */
export function virtualDepopReplace(
  state: VirtualDepopState, componentIds: readonly string[],
): VirtualDepopState {
  return withUndo(state, [...new Set(componentIds)]);
}

export function virtualDepopRestoreAll(
  state: VirtualDepopState,
): VirtualDepopState {
  return withUndo(state, []);
}

export function virtualDepopUndo(
  state: VirtualDepopState,
): VirtualDepopState {
  const prev = state.undoStack[state.undoStack.length - 1];
  if (!prev) return state;
  return {
    ...state,
    removedIds: [...prev],
    undoStack: state.undoStack.slice(0, -1),
  };
}

/** Board swap: drop everything (ids from another board must never apply). */
export function virtualDepopForBoard(
  state: VirtualDepopState, boardKey: string,
): VirtualDepopState {
  return state.boardKey === boardKey ? state : emptyVirtualDepop(boardKey);
}

/**
 * WHAT-IF banner stamped on every export while parts are virtually
 * removed. RefDes list is capped; callers run the whole string
 * through ExportGateway redaction like every other serialized field.
 */
export function whatIfBanner(
  removedRefDes: readonly string[],
  jumperCount = 0,
  scenarioName?: string | null,
): string | null {
  const jumpers = Math.max(0, Math.floor(jumperCount) || 0);
  if (removedRefDes.length === 0 && jumpers === 0) return null;
  const parts: string[] = [];
  if (removedRefDes.length > 0) {
    const shown = removedRefDes.slice(0, 12).join(', ');
    const more = removedRefDes.length > 12
      ? `, +${removedRefDes.length - 12} more` : '';
    parts.push(`${removedRefDes.length} component(s) virtually removed `
      + `(${shown}${more})`);
  }
  if (jumpers > 0) {
    parts.push(`${jumpers} white-wire jumper(s) assumed (estimated)`);
  }
  // Scenario name rides the banner so plain-text exports carry it;
  // callers pass it through ExportGateway redaction scrubbing like
  // every other serialized field (forbidden tokens in the name are
  // aliased, and the leak scanner fails closed).
  const name = (scenarioName ?? '').replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 80);
  const label = name ? `WHAT-IF scenario "${name}": ` : 'WHAT-IF: ';
  return `${label}${parts.join(', ')} — not the as-built board`;
}

export interface GhostRect {
  componentId: string;
  refDes: string;
  side: 'TOP' | 'BOTTOM';
  /** Screen-space rect (CSS px, client coords). */
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Camera distance to ghost centre (world metres); nearer wins. */
  depth?: number;
}

/** Depth differences below this are same-face nesting, not far-side. */
export const GHOST_DEPTH_TOLERANCE_M = 0.001;

/**
 * Ghost right-click hit-test: nearest depth wins (a far-side ghost
 * must never steal clicks from the facing side); within the depth
 * tolerance the smallest containing rect wins (nested footprints).
 * Padded by a few px so thin parts stay clickable.
 * Left-clicks never call this — they pass through to bare pads.
 */
export function ghostHitTest(
  rects: readonly GhostRect[], clientX: number, clientY: number,
  padPx = 4,
): GhostRect | null {
  let best: GhostRect | null = null;
  let bestArea = Infinity;
  let bestDepth = Infinity;
  for (const r of rects) {
    if (
      clientX < r.left - padPx || clientX > r.right + padPx
      || clientY < r.top - padPx || clientY > r.bottom + padPx
    ) continue;
    const area = Math.max(1, r.right - r.left) * Math.max(1, r.bottom - r.top);
    const depth = r.depth ?? Infinity;
    const nearer = depth < bestDepth - GHOST_DEPTH_TOLERANCE_M;
    const sameFace = Math.abs(depth - bestDepth) <= GHOST_DEPTH_TOLERANCE_M
      || !Number.isFinite(depth) || !Number.isFinite(bestDepth);
    if (!best || nearer || (sameFace && area < bestArea)) {
      best = r; bestArea = area; bestDepth = depth;
    }
  }
  return best;
}

export function isGhostPickDrag(
  downX: number, downY: number, upX: number, upY: number,
): boolean {
  return Math.hypot(upX - downX, upY - downY) > GHOST_PICK_DRAG_THRESHOLD_PX;
}

/**
 * Active power tree for depop re-derive: a removed-root tree has
 * found=false but a rootLabel, and must re-run when the root is
 * restored/undone instead of staying stuck on the removed message.
 */
export function hasActivePowerTree(
  tree: { found: boolean; rootLabel?: string } | null | undefined,
): boolean {
  return Boolean(tree && (tree.found || tree.rootLabel?.trim()));
}

/** Ctrl/Cmd+Z depop undo guard: not redo (Shift), not while typing. */
export function shouldHandleVirtualDepopUndo(
  e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key: string },
  target: {
    closest?: (sel: string) => unknown;
    isContentEditable?: boolean;
  } | null | undefined,
): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return false;
  if (e.key.toLowerCase() !== 'z') return false;
  if (target?.isContentEditable) return false;
  if (target?.closest?.(
    'input, select, textarea, [contenteditable="true"], [contenteditable=""]',
  )) return false;
  return true;
}

/** Bounded before/after impact summary for the removal toast. */
export function virtualDepopImpactSummary(args: {
  refDes: string;
  pathBefore: boolean | null;
  pathAfter: boolean | null;
  pathLabel?: string | null;
  railsBefore: number | null;
  railsAfter: number | null;
}): string {
  const parts: string[] = [];
  if (args.pathBefore && args.pathAfter === false) {
    parts.push(`broke ${args.pathLabel ?? 'the active path'}`);
  } else if (args.pathBefore && args.pathAfter) {
    parts.push('active path rerouted/still connected');
  }
  if (
    args.railsBefore !== null && args.railsAfter !== null
    && args.railsAfter < args.railsBefore
  ) {
    const stopped = args.railsBefore - args.railsAfter;
    parts.push(`${stopped} downstream rail(s) unpowered (what-if)`);
  }
  const detail = parts.length ? ` — ${parts.join('; ')}` : '';
  return `${args.refDes} virtually removed${detail}; bare pads remain visible.`;
}
