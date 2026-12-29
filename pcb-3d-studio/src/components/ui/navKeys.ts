/**
 * Pure keyboard roving-focus and sub-tab allow-list helpers (Stage 3 / #8).
 * DOM-free so navigation rules are 100% unit-testable.
 */
import type { PluginTabId } from '../../core/pluginTypes';

export type RovingOrientation = 'horizontal' | 'vertical' | 'both';

/**
 * Compute the next focusable index for arrow/Home/End keyboard navigation,
 * wrapping around boundaries and skipping disabled items. Returns `null` when
 * the key is not a roving-navigation key or no enabled item exists.
 */
export function nextRovingIndex(
  key: string,
  currentIndex: number,
  total: number,
  orientation: RovingOrientation = 'horizontal',
  isDisabled?: (index: number) => boolean,
): number | null {
  if (total <= 0) return null;
  const allowHoriz = orientation === 'horizontal' || orientation === 'both';
  const allowVert = orientation === 'vertical' || orientation === 'both';

  let step: -1 | 1 | 'home' | 'end' | null = null;
  if ((allowHoriz && key === 'ArrowRight') || (allowVert && key === 'ArrowDown')) {
    step = 1;
  } else if ((allowHoriz && key === 'ArrowLeft') || (allowVert && key === 'ArrowUp')) {
    step = -1;
  } else if (key === 'Home') {
    step = 'home';
  } else if (key === 'End') {
    step = 'end';
  }
  if (step === null) return null;

  const usable = (i: number) => !isDisabled || !isDisabled(i);
  if (step === 'home') {
    for (let i = 0; i < total; i++) if (usable(i)) return i;
    return null;
  }
  if (step === 'end') {
    for (let i = total - 1; i >= 0; i--) if (usable(i)) return i;
    return null;
  }
  const start = currentIndex >= 0 && currentIndex < total ? currentIndex : 0;
  for (let offset = 1; offset <= total; offset++) {
    const candidate = (start + step * offset + total * 2) % total;
    if (usable(candidate)) return candidate;
  }
  return null;
}

/** Strict allow-list of shareable sub-tabs per tool (non-identifying UI keys). */
export const SUBTAB_ALLOWLIST: Partial<Record<PluginTabId, Readonly<Record<string, string>>>> = {
  connectivity: {
    nets: 'Nets',
    graph: 'Graph',
    path: 'Path',
    power: 'Power Tree',
    changes: 'Changes',
    checks: 'Checks',
    saved: 'Saved',
  },
  rework: {
    mods: 'Mods',
    route: 'Router',
    compliance: 'Compliance',
    reference: 'Reference',
    export: 'Traveler',
  },
};

export function sanitizeSubTab(tab: PluginTabId | undefined | null, raw: string | null | undefined): string | null {
  if (!tab || !raw) return null;
  const clean = raw.trim().toLowerCase();
  const allowed = SUBTAB_ALLOWLIST[tab];
  return allowed && Object.prototype.hasOwnProperty.call(allowed, clean) ? clean : null;
}

export function formatSubTabLabel(tab: PluginTabId | undefined | null, sub: string | null | undefined): string | null {
  const valid = sanitizeSubTab(tab, sub);
  if (!valid || !tab) return null;
  return SUBTAB_ALLOWLIST[tab]?.[valid] ?? null;
}
