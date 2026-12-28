/**
 * Hover commit coalescing (step 5: hover isolation).
 *
 * The viewer's `bui-hover` event fires at pointer rate while sweeping across
 * a dense board. Committing every distinct element to the zustand store
 * re-rendered the whole App tree per element crossed. This coalescer sits in
 * front of the store commit:
 *
 * - Same id+kind as the committed hover (or as the pending hover) is a
 *   no-op: no store write, no re-render, and the settle timer is not reset,
 *   so re-reporting the same element cannot starve the commit.
 * - A different non-null hover replaces the pending one and (re)arms a
 *   short settle timer; only the element the pointer settles on for
 *   {@link HOVER_COMMIT_SETTLE_MS} is committed. A continuous sweep commits
 *   nothing until it pauses.
 * - Clearing hover (null) commits immediately and cancels any pending
 *   commit, so the hover card never lingers after the pointer leaves.
 * - Returning to the already-committed element cancels a pending commit
 *   for an element crossed in between.
 *
 * Selection-critical paths stay synchronous: the store flushes any pending
 * hover before applying a selection, and cancels pending hover on board
 * session changes so a hover from a previous board can never commit onto
 * the next one.
 *
 * Pure and scheduler-injectable so the dedupe/coalesce logic is unit
 * testable without timers or a DOM.
 */

/** How long the pointer must settle on an element before hover commits. */
export const HOVER_COMMIT_SETTLE_MS = 64;

/** The identity fields that define "the same hover" for dedupe. */
export interface HoverIdentity {
  id: string;
  kind: string;
}

/** True when both hovers are null, or share the same id and kind. */
export function isSameHover(
  a: HoverIdentity | null | undefined,
  b: HoverIdentity | null | undefined,
): boolean {
  if (a == null || b == null) return a == null && b == null;
  return a.id === b.id && a.kind === b.kind;
}

export type HoverOfferResult = 'noop' | 'committed' | 'scheduled';

/** Timer abstraction; defaults to the global setTimeout/clearTimeout. */
export interface HoverScheduler {
  schedule: (callback: () => void, delayMs: number) => unknown;
  cancel: (handle: unknown) => void;
}

const defaultScheduler: HoverScheduler = {
  schedule: (callback, delayMs) => setTimeout(callback, delayMs),
  cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class HoverCoalescer<T extends HoverIdentity> {
  private pending: T | null = null;
  private hasPending = false;
  private timer: unknown = null;

  constructor(
    private readonly commit: (next: T | null) => void,
    private readonly delayMs: number = HOVER_COMMIT_SETTLE_MS,
    private readonly scheduler: HoverScheduler = defaultScheduler,
  ) {}

  /** The hover waiting for the settle timer, if any. */
  get pendingHover(): T | null {
    return this.hasPending ? this.pending : null;
  }

  get hasPendingHover(): boolean {
    return this.hasPending;
  }

  /**
   * Offer a new hover value against the currently committed one.
   * See the module doc for the dedupe / settle / immediate-clear rules.
   */
  offer(next: T | null, current: T | null): HoverOfferResult {
    if (next === null) {
      this.cancel();
      if (current === null) return 'noop';
      this.commit(null);
      return 'committed';
    }
    if (isSameHover(next, current)) {
      // Pointer came back to the committed element; drop anything crossed
      // in between instead of committing it a beat later.
      this.cancel();
      return 'noop';
    }
    if (this.hasPending && isSameHover(next, this.pending)) {
      // Already waiting on this element; do not reset the settle timer.
      return 'scheduled';
    }
    this.pending = next;
    this.hasPending = true;
    this.armTimer();
    return 'scheduled';
  }

  /**
   * Commit the pending hover immediately (selection-critical path).
   * Returns true when a pending hover was flushed.
   */
  flush(): boolean {
    if (!this.hasPending) return false;
    const next = this.pending;
    this.cancel();
    this.commit(next);
    return true;
  }

  /** Drop any pending hover without committing it. */
  cancel(): void {
    if (this.timer !== null) {
      this.scheduler.cancel(this.timer);
      this.timer = null;
    }
    this.pending = null;
    this.hasPending = false;
  }

  private armTimer(): void {
    if (this.timer !== null) this.scheduler.cancel(this.timer);
    this.timer = this.scheduler.schedule(() => {
      this.timer = null;
      if (!this.hasPending) return;
      const next = this.pending;
      this.pending = null;
      this.hasPending = false;
      this.commit(next);
    }, this.delayMs);
  }
}
