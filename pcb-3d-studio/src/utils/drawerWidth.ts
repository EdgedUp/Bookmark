/**
 * Inspector drawer width persistence (Batch 2A).
 *
 * The stored width is the user's preference (drag-resize or the
 * Expand/Compact header toggle, 392 <-> 540). The rendered width is
 * additionally clamped by CSS `max-w-[58vw]` on desktop, so a stored
 * 540 on a narrow window renders narrower WITHOUT overwriting the
 * stored preference — widening the window restores 540. The pure
 * helpers here encode that contract for tests.
 */
import { getDefaultLocalStorage, safeStorageSet } from './safeStorage';

export const DRAWER_WIDTH_KEY = 'dla-pcb3d-drawer-width-v1';
export const DRAWER_COMPACT_WIDTH = 392;
export const DRAWER_EXPANDED_WIDTH = 540;
export const DRAWER_MIN_WIDTH = 320;
export const DRAWER_MAX_WIDTH = 640;

export function clampDrawerWidth(w: number): number {
  if (!Number.isFinite(w)) return DRAWER_COMPACT_WIDTH;
  return Math.max(DRAWER_MIN_WIDTH, Math.min(DRAWER_MAX_WIDTH, Math.round(w)));
}

/** Expand/Compact toggle target for the current width. */
export function toggledDrawerWidth(current: number): number {
  const mid = (DRAWER_COMPACT_WIDTH + DRAWER_EXPANDED_WIDTH) / 2;
  return current >= mid ? DRAWER_COMPACT_WIDTH : DRAWER_EXPANDED_WIDTH;
}

export function isDrawerExpanded(current: number): boolean {
  return current >= (DRAWER_COMPACT_WIDTH + DRAWER_EXPANDED_WIDTH) / 2;
}

/**
 * Effective rendered width: stored preference clamped to 58vw on
 * desktop (>640px). Never mutates the stored value.
 */
export function effectiveDrawerWidth(stored: number, viewportWidth: number): number {
  const clamped = clampDrawerWidth(stored);
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 640) return clamped;
  return Math.min(clamped, Math.round(viewportWidth * 0.58));
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  return getDefaultLocalStorage();
}

export function loadDrawerWidth(storage: StorageLike | null = defaultStorage()): number {
  try {
    const raw = storage?.getItem(DRAWER_WIDTH_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampDrawerWidth(parsed);
    }
  } catch { /* file:// or private browsing */ }
  return DRAWER_COMPACT_WIDTH;
}

export function saveDrawerWidth(
  w: number,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    if (storage) safeStorageSet(DRAWER_WIDTH_KEY, String(clampDrawerWidth(w)), storage);
  } catch { /* file:// or private browsing */ }
}
