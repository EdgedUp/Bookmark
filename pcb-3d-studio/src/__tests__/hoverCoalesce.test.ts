import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementInfo } from '@boardui/viewer';
import {
  HOVER_COMMIT_SETTLE_MS,
  HoverCoalescer,
  isSameHover,
  type HoverScheduler,
} from '../state/hoverCoalesce';
import { useViewerStore } from '../state/viewerStore';

const el = (id: string, kind: ElementInfo['kind'] = 'component'): ElementInfo => ({
  id,
  kind,
  properties: {},
});

/** Manual scheduler: records timers instead of running them. */
function fakeScheduler() {
  let nextHandle = 1;
  const timers = new Map<number, { callback: () => void; delayMs: number }>();
  const scheduler: HoverScheduler = {
    schedule: (callback, delayMs) => {
      const handle = nextHandle++;
      timers.set(handle, { callback, delayMs });
      return handle;
    },
    cancel: (handle) => {
      timers.delete(handle as number);
    },
  };
  return {
    scheduler,
    get pendingCount() {
      return timers.size;
    },
    get delays() {
      return [...timers.values()].map((t) => t.delayMs);
    },
    fireAll() {
      const due = [...timers.values()];
      timers.clear();
      for (const t of due) t.callback();
    },
  };
}

describe('isSameHover', () => {
  it('treats null/null as same and null/element as different', () => {
    expect(isSameHover(null, null)).toBe(true);
    expect(isSameHover(null, el('cmp/U1'))).toBe(false);
    expect(isSameHover(el('cmp/U1'), null)).toBe(false);
  });

  it('dedupes on id+kind, not object identity or properties', () => {
    const a = el('cmp/U1');
    const b = { ...el('cmp/U1'), properties: { refDes: 'U1' } };
    expect(isSameHover(a, b)).toBe(true);
    expect(isSameHover(a, el('cmp/U2'))).toBe(false);
    expect(isSameHover(a, el('cmp/U1', 'pin'))).toBe(false);
  });
});

describe('HoverCoalescer', () => {
  it('uses a 50-80ms settle delay by default', () => {
    expect(HOVER_COMMIT_SETTLE_MS).toBeGreaterThanOrEqual(50);
    expect(HOVER_COMMIT_SETTLE_MS).toBeLessThanOrEqual(80);
    const fake = fakeScheduler();
    const coalescer = new HoverCoalescer<ElementInfo>(() => {}, undefined, fake.scheduler);
    coalescer.offer(el('cmp/U1'), null);
    expect(fake.delays).toEqual([HOVER_COMMIT_SETTLE_MS]);
  });

  it('coalesces a sweep: only the settled element commits', () => {
    const fake = fakeScheduler();
    const commits: Array<ElementInfo | null> = [];
    const coalescer = new HoverCoalescer<ElementInfo>((n) => commits.push(n), 64, fake.scheduler);

    expect(coalescer.offer(el('cmp/U1'), null)).toBe('scheduled');
    expect(coalescer.offer(el('cmp/U2'), null)).toBe('scheduled');
    expect(coalescer.offer(el('cmp/U3'), null)).toBe('scheduled');
    // Each new element re-arms the single settle timer; nothing committed yet.
    expect(fake.pendingCount).toBe(1);
    expect(commits).toEqual([]);

    fake.fireAll();
    expect(commits.map((c) => c?.id)).toEqual(['cmp/U3']);
    expect(coalescer.hasPendingHover).toBe(false);
  });

  it('does not reset the settle timer when the pending element repeats', () => {
    const fake = fakeScheduler();
    const commits: Array<ElementInfo | null> = [];
    const coalescer = new HoverCoalescer<ElementInfo>((n) => commits.push(n), 64, fake.scheduler);

    coalescer.offer(el('cmp/U1'), null);
    expect(coalescer.offer(el('cmp/U1'), null)).toBe('scheduled');
    expect(coalescer.offer(el('cmp/U1'), null)).toBe('scheduled');
    expect(fake.pendingCount).toBe(1);

    fake.fireAll();
    expect(commits.map((c) => c?.id)).toEqual(['cmp/U1']);
  });

  it('dedupes against the committed hover and drops crossed elements', () => {
    const fake = fakeScheduler();
    const commits: Array<ElementInfo | null> = [];
    const coalescer = new HoverCoalescer<ElementInfo>((n) => commits.push(n), 64, fake.scheduler);
    const current = el('cmp/U1');

    // Sweep onto U2, then back to the committed U1 before settling.
    coalescer.offer(el('cmp/U2'), current);
    expect(coalescer.offer(el('cmp/U1'), current)).toBe('noop');
    expect(fake.pendingCount).toBe(0);
    fake.fireAll();
    expect(commits).toEqual([]);
  });

  it('commits clear immediately and cancels any pending hover', () => {
    const fake = fakeScheduler();
    const commits: Array<ElementInfo | null> = [];
    const coalescer = new HoverCoalescer<ElementInfo>((n) => commits.push(n), 64, fake.scheduler);

    coalescer.offer(el('cmp/U2'), el('cmp/U1'));
    expect(coalescer.offer(null, el('cmp/U1'))).toBe('committed');
    expect(commits).toEqual([null]);
    expect(fake.pendingCount).toBe(0);
    fake.fireAll();
    expect(commits).toEqual([null]);

    // Clearing when already clear is a no-op (no store write).
    expect(coalescer.offer(null, null)).toBe('noop');
    expect(commits).toEqual([null]);
  });

  it('flush commits pending immediately; cancel drops it', () => {
    const fake = fakeScheduler();
    const commits: Array<ElementInfo | null> = [];
    const coalescer = new HoverCoalescer<ElementInfo>((n) => commits.push(n), 64, fake.scheduler);

    expect(coalescer.flush()).toBe(false);
    coalescer.offer(el('cmp/U1'), null);
    expect(coalescer.flush()).toBe(true);
    expect(commits.map((c) => c?.id)).toEqual(['cmp/U1']);
    expect(fake.pendingCount).toBe(0);

    coalescer.offer(el('cmp/U2'), el('cmp/U1'));
    coalescer.cancel();
    fake.fireAll();
    expect(commits.map((c) => c?.id)).toEqual(['cmp/U1']);
  });
});

describe('viewerStore hover wiring', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const s = useViewerStore.getState();
    s.setHovered(null);
    s.setSelection(null);
    vi.runAllTimers();
  });

  afterEach(() => {
    useViewerStore.getState().setHovered(null);
    vi.useRealTimers();
  });

  it('commits only the settled hover during a sweep', () => {
    const s = useViewerStore.getState();
    s.setHovered(el('cmp/U1'));
    s.setHovered(el('cmp/U2'));
    s.setHovered(el('cmp/U3'));
    expect(useViewerStore.getState().hovered).toBeNull();

    vi.advanceTimersByTime(HOVER_COMMIT_SETTLE_MS - 1);
    expect(useViewerStore.getState().hovered).toBeNull();
    vi.advanceTimersByTime(1);
    expect(useViewerStore.getState().hovered?.id).toBe('cmp/U3');
  });

  it('dedupes same id/kind with no store notification', () => {
    const s = useViewerStore.getState();
    const first = el('cmp/U1');
    s.setHovered(first);
    vi.advanceTimersByTime(HOVER_COMMIT_SETTLE_MS);
    expect(useViewerStore.getState().hovered).toBe(first);

    let notifications = 0;
    const unsubscribe = useViewerStore.subscribe(() => {
      notifications++;
    });
    s.setHovered({ ...el('cmp/U1'), properties: { refDes: 'U1' } });
    vi.runAllTimers();
    unsubscribe();
    expect(notifications).toBe(0);
    expect(useViewerStore.getState().hovered).toBe(first);
  });

  it('clears immediately, cancelling a pending hover', () => {
    const s = useViewerStore.getState();
    s.setHovered(el('cmp/U1'));
    vi.advanceTimersByTime(HOVER_COMMIT_SETTLE_MS);
    expect(useViewerStore.getState().hovered?.id).toBe('cmp/U1');

    s.setHovered(el('cmp/U2'));
    s.setHovered(null);
    expect(useViewerStore.getState().hovered).toBeNull();
    vi.runAllTimers();
    expect(useViewerStore.getState().hovered).toBeNull();
  });

  it('flushes pending hover synchronously on selection', () => {
    const s = useViewerStore.getState();
    s.setHovered(el('cmp/U1'));
    expect(useViewerStore.getState().hovered).toBeNull();

    s.setSelection(el('cmp/U1'), 'cmp/U1');
    expect(useViewerStore.getState().hovered?.id).toBe('cmp/U1');
    expect(useViewerStore.getState().selection?.id).toBe('cmp/U1');
    vi.runAllTimers();
    expect(useViewerStore.getState().hovered?.id).toBe('cmp/U1');
  });

  it('cancels pending hover on board session change', () => {
    const s = useViewerStore.getState();
    s.setHovered(el('cmp/U1'));
    s.beginSession('sample', 'next-board');
    expect(useViewerStore.getState().hovered).toBeNull();
    vi.runAllTimers();
    expect(useViewerStore.getState().hovered).toBeNull();
  });
});
