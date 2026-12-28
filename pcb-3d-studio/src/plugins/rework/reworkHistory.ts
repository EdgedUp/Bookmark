/**
 * Snapshot undo/redo history for rework mods (pure, DOM-free).
 *
 * Every committed edit — bend add/move/delete, stake add/move/delete/
 * auto-stake, cut/via placement, mod field edits, 3D-pick edits arriving
 * from outside the panel — pushes the previous mods array as one snapshot,
 * so one undo restores exactly the pre-edit state. Drags commit once on
 * pointer release (the router only calls commit then), never per
 * pointermove. Rapid same-field typing (label/notes) coalesces into a
 * single snapshot so it cannot flood the capped stack.
 */

export interface ReworkHistory<T> {
  past: T[];
  future: T[];
  /** Coalescing bookkeeping for the most recent commit. */
  lastCoalesceKey: string | null;
  lastCommitMs: number;
}

export const REWORK_HISTORY_CAP = 30;
export const REWORK_COALESCE_WINDOW_MS = 1000;

export function createReworkHistory<T>(): ReworkHistory<T> {
  return { past: [], future: [], lastCoalesceKey: null, lastCommitMs: 0 };
}

export function resetReworkHistory<T>(history: ReworkHistory<T>): void {
  history.past = [];
  history.future = [];
  history.lastCoalesceKey = null;
  history.lastCommitMs = 0;
}

/**
 * Record `current` (the state being replaced) before applying an edit.
 * With a coalesceKey matching the previous commit inside the window, the
 * existing snapshot stands (typing burst = one undo step). Any commit
 * clears the redo stack. Returns true when a snapshot was pushed.
 */
export function historyCommit<T>(
  history: ReworkHistory<T>,
  current: T,
  opts: { coalesceKey?: string | null; nowMs?: number; cap?: number } = {},
): boolean {
  const nowMs = opts.nowMs ?? Date.now();
  const coalesceKey = opts.coalesceKey ?? null;
  const coalesced =
    coalesceKey !== null &&
    coalesceKey === history.lastCoalesceKey &&
    nowMs - history.lastCommitMs <= REWORK_COALESCE_WINDOW_MS &&
    history.past.length > 0;
  history.future = [];
  history.lastCoalesceKey = coalesceKey;
  history.lastCommitMs = nowMs;
  if (coalesced) return false;
  history.past.push(current);
  const cap = opts.cap ?? REWORK_HISTORY_CAP;
  while (history.past.length > cap) history.past.shift();
  return true;
}

/** Step back: returns the snapshot to restore, or null when nothing to undo. */
export function historyUndo<T>(history: ReworkHistory<T>, current: T): T | null {
  const prev = history.past.pop();
  if (prev === undefined) return null;
  history.future.push(current);
  history.lastCoalesceKey = null;
  return prev;
}

/** Step forward: returns the snapshot to restore, or null when no redo. */
export function historyRedo<T>(history: ReworkHistory<T>, current: T): T | null {
  const next = history.future.pop();
  if (next === undefined) return null;
  history.past.push(current);
  history.lastCoalesceKey = null;
  return next;
}

export function historyCanUndo<T>(history: ReworkHistory<T>): boolean {
  return history.past.length > 0;
}

export function historyCanRedo<T>(history: ReworkHistory<T>): boolean {
  return history.future.length > 0;
}
