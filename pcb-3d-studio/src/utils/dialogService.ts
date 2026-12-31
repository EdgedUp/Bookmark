/**
 * Promise-based in-app dialog queue replacing blocking native
 * `window.confirm()` / `window.prompt()` calls.
 *
 * Non-blocking (never freezes Web Workers or timers), theme-aware, focus-trapped
 * via `<ConfirmDialogHost />`, and FIFO-queued so consecutive dialogs never
 * clobber each other.
 */

export type DialogTone = 'default' | 'danger';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
}

export interface PromptDialogOptions {
  title?: string;
  message: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface ActiveConfirmDialog {
  id: number;
  kind: 'confirm';
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: DialogTone;
  resolve: (value: boolean) => void;
}

export interface ActivePromptDialog {
  id: number;
  kind: 'prompt';
  title: string;
  message: string;
  placeholder: string;
  initialValue: string;
  confirmLabel: string;
  cancelLabel: string;
  resolve: (value: string | null) => void;
}

export type ActiveDialog = ActiveConfirmDialog | ActivePromptDialog;

type Listener = (current: ActiveDialog | null) => void;

let nextId = 1;
let queue: ActiveDialog[] = [];
const listeners = new Set<Listener>();
let hostCount = 0;

function notify(): void {
  const current = queue[0] ?? null;
  for (const listener of listeners) listener(current);
}

/** Called by `<ConfirmDialogHost />` on mount/unmount so callers know a UI host exists. */
export function registerDialogHost(): () => void {
  hostCount += 1;
  // Requests queued before the host mounted (e.g. during first paint)
  // become visible now instead of silently resolving as cancelled.
  notify();
  let registered = true;
  return () => {
    if (!registered) return;
    registered = false;
    hostCount = Math.max(0, hostCount - 1);
    // Last host gone: cancel everything so no promise hangs forever
    // waiting for a UI that will never render.
    if (hostCount === 0) resetDialogQueue();
  };
}

export function hasDialogHost(): boolean {
  return hostCount > 0;
}

export function getCurrentDialog(): ActiveDialog | null {
  return queue[0] ?? null;
}

export function subscribeDialog(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function requestConfirm(input: ConfirmDialogOptions | string): Promise<boolean> {
  const opts: ConfirmDialogOptions = typeof input === 'string' ? { message: input } : input;
  return new Promise<boolean>((resolve) => {
    queue.push({
      id: nextId++,
      kind: 'confirm',
      title: opts.title ?? 'Please confirm',
      message: opts.message,
      confirmLabel: opts.confirmLabel ?? 'Continue',
      cancelLabel: opts.cancelLabel ?? 'Cancel',
      tone: opts.tone ?? 'default',
      resolve,
    });
    if (queue.length === 1) notify();
  });
}

export function requestPrompt(input: PromptDialogOptions | string): Promise<string | null> {
  const opts: PromptDialogOptions = typeof input === 'string' ? { message: input } : input;
  return new Promise<string | null>((resolve) => {
    queue.push({
      id: nextId++,
      kind: 'prompt',
      title: opts.title ?? 'Enter details',
      message: opts.message,
      placeholder: opts.placeholder ?? '',
      initialValue: opts.initialValue ?? '',
      confirmLabel: opts.confirmLabel ?? 'OK',
      cancelLabel: opts.cancelLabel ?? 'Cancel',
      resolve,
    });
    if (queue.length === 1) notify();
  });
}

export function resolveCurrentDialog(result: boolean | string | null): void {
  const active = queue.shift();
  if (!active) return;
  if (active.kind === 'confirm') {
    active.resolve(result === true);
  } else {
    active.resolve(typeof result === 'string' ? result : null);
  }
  notify();
}

export function isDialogOpen(): boolean {
  return queue.length > 0;
}

/** Cancels and clears any queued dialogs (host unmount / tests). */
export function resetDialogQueue(): void {
  const pending = queue;
  queue = [];
  for (const item of pending) {
    if (item.kind === 'confirm') item.resolve(false);
    else item.resolve(null);
  }
  notify();
}
