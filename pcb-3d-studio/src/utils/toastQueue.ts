/**
 * Toast queue (UI/UX Batch 1B) — pure logic, no React/DOM.
 *
 * `showToast(msg)` stays backwards compatible everywhere; callers may
 * pass `{ kind, action, durationMs }`. The queue is capped, dedupes a
 * repeated message (refreshing it to the newest position instead of
 * stacking copies), and errors linger longer than info.
 */

export type ToastKind = 'info' | 'warn' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  kind?: ToastKind;
  action?: ToastAction;
  durationMs?: number;
}

export type ShowToast = (msg: string, opts?: ToastOptions) => void;

export interface ToastItem {
  id: number;
  msg: string;
  kind: ToastKind;
  action?: ToastAction;
  durationMs: number;
}

export const TOAST_QUEUE_CAP = 4;
export const TOAST_INFO_MS = 3600;
export const TOAST_WARN_MS = 5000;
export const TOAST_ERROR_MS = 7000;

export function toastDurationMs(kind: ToastKind, override?: number): number {
  if (override !== undefined && Number.isFinite(override) && override > 0) {
    return override;
  }
  if (kind === 'error') return TOAST_ERROR_MS;
  if (kind === 'warn') return TOAST_WARN_MS;
  return TOAST_INFO_MS;
}

export function makeToast(
  id: number,
  msg: string,
  opts?: ToastOptions,
): ToastItem {
  const kind = opts?.kind ?? 'info';
  return {
    id,
    msg,
    kind,
    action: opts?.action,
    durationMs: toastDurationMs(kind, opts?.durationMs),
  };
}

/**
 * Append `item`, deduping an identical (msg, kind) already queued
 * (the old copy is removed and the fresh one lands newest, so its
 * timer restarts), then drop oldest entries beyond `cap`.
 * `removedIds` lists every id that left the queue (dedupe + evict)
 * so the owner can clear their timers.
 */
export function enqueueToast(
  queue: readonly ToastItem[],
  item: ToastItem,
  cap: number = TOAST_QUEUE_CAP,
): { queue: ToastItem[]; removedIds: number[] } {
  const removedIds: number[] = [];
  const kept = queue.filter((t) => {
    if (t.msg === item.msg && t.kind === item.kind) {
      removedIds.push(t.id);
      return false;
    }
    return true;
  });
  kept.push(item);
  while (kept.length > Math.max(1, cap)) {
    const evicted = kept.shift();
    if (evicted) removedIds.push(evicted.id);
  }
  return { queue: kept, removedIds };
}

export function dismissToast(
  queue: readonly ToastItem[],
  id: number,
): ToastItem[] {
  return queue.filter((t) => t.id !== id);
}

/**
 * Which toast surface renders. When the queue prop is provided
 * (even empty) it is authoritative — the legacy single-message
 * field must never resurface a dismissed toast. Legacy renders
 * only when the queue prop is omitted entirely.
 */
export function resolveToastDisplay(
  toasts: readonly ToastItem[] | undefined,
  legacyMessage: string | null,
): 'queue' | 'legacy' | 'none' {
  if (toasts !== undefined) return toasts.length > 0 ? 'queue' : 'none';
  return legacyMessage ? 'legacy' : 'none';
}

/* ------------------------------------------------------ toast history */

/**
 * Session-only notification history (UI Batch 3A). Only warn/error
 * and actionable toasts are retained — plain info confirmations are
 * noise once dismissed. Never persisted.
 */
export interface ToastHistoryEntry {
  id: number;
  msg: string;
  kind: ToastKind;
  /** Epoch ms when the toast was shown (refreshed on dedupe). */
  timestamp: number;
  actionable: boolean;
  read: boolean;
}

export const TOAST_HISTORY_CAP = 50;

export function shouldRecordToastHistory(item: ToastItem): boolean {
  return item.kind === 'warn' || item.kind === 'error' || Boolean(item.action);
}

/**
 * Append to history (newest first), deduping an identical
 * (msg, kind) entry by refreshing it to the top as unread, then
 * cap the ring buffer. Returns the input unchanged when the toast
 * is not history-worthy.
 */
export function appendToastHistory(
  history: readonly ToastHistoryEntry[],
  item: ToastItem,
  timestamp: number,
  cap: number = TOAST_HISTORY_CAP,
): ToastHistoryEntry[] {
  if (!shouldRecordToastHistory(item)) return [...history];
  const entry: ToastHistoryEntry = {
    id: item.id,
    msg: item.msg,
    kind: item.kind,
    timestamp,
    actionable: Boolean(item.action),
    read: false,
  };
  const kept = history.filter(
    (e) => !(e.msg === entry.msg && e.kind === entry.kind),
  );
  return [entry, ...kept].slice(0, Math.max(1, cap));
}

export function unreadToastHistoryCount(
  history: readonly ToastHistoryEntry[],
): number {
  return history.filter(
    (e) => !e.read && (e.kind === 'warn' || e.kind === 'error'),
  ).length;
}

export function markToastHistoryRead(
  history: readonly ToastHistoryEntry[],
): ToastHistoryEntry[] {
  if (history.every((e) => e.read)) return [...history];
  return history.map((e) => (e.read ? e : { ...e, read: true }));
}

export type ToastHistoryFilter = 'all' | 'warn-error';

export function filterToastHistory(
  history: readonly ToastHistoryEntry[],
  filter: ToastHistoryFilter,
): ToastHistoryEntry[] {
  if (filter === 'all') return [...history];
  return history.filter((e) => e.kind === 'warn' || e.kind === 'error');
}
