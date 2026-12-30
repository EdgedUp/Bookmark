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
    verify: 'Verify',
    checks: 'Checks',
    saved: 'Saved',
  },
  rework: {
    editor: 'Mods & Router',
    reference: 'Reference',
    export: 'Traveler',
  },
};

const SUBTAB_ALIASES: Partial<Record<PluginTabId, Readonly<Record<string, string>>>> = {
  // Links minted before Rework persistence used section names that do
  // not match the panel's actual sub-tab ids; canonicalize them.
  rework: { mods: 'editor', route: 'editor', compliance: 'reference' },
};

export function sanitizeSubTab(tab: PluginTabId | undefined | null, raw: string | null | undefined): string | null {
  if (!tab || !raw) return null;
  const clean = raw.trim().toLowerCase();
  const allowed = SUBTAB_ALLOWLIST[tab];
  if (allowed && Object.prototype.hasOwnProperty.call(allowed, clean)) return clean;
  const alias = SUBTAB_ALIASES[tab]?.[clean];
  return alias && allowed && Object.prototype.hasOwnProperty.call(allowed, alias) ? alias : null;
}

/**
 * Roving tabindex target: the selected tab when enabled, otherwise the
 * first enabled tab, otherwise -1 (all disabled). Guarantees exactly
 * one keyboard-tabbable tab whenever any tab is enabled, even when the
 * active/first tab is disabled.
 */
export function rovingTabIndex(
  items: ReadonlyArray<{ id: string; disabled?: boolean }>,
  activeId: string,
): number {
  const active = items.findIndex((t) => t.id === activeId && !t.disabled);
  if (active >= 0) return active;
  return items.findIndex((t) => !t.disabled);
}

export function formatSubTabLabel(tab: PluginTabId | undefined | null, sub: string | null | undefined): string | null {
  const valid = sanitizeSubTab(tab, sub);
  if (!valid || !tab) return null;
  return SUBTAB_ALLOWLIST[tab]?.[valid] ?? null;
}

/**
 * One-shot guard distinguishing a panel's own sub-tab reports echoing
 * back through the parent from genuine external navigation.
 *
 * Each distinct emission is queued once. When the parent prop later
 * arrives with a queued value, that entry (and any older coalesced
 * emissions before it) is consumed and treated as an echo. Once the
 * echo has been consumed, the same value arriving again is external
 * navigation — e.g. revisiting a previously visited sub-tab while the
 * panel stays mounted — and must be adopted. This replaces a permanent
 * "ever emitted" set, which silently swallowed such revisits.
 */
export interface SubTabEchoGuard {
  pending: string[];
  lastEmitted: string | null;
}

const SUBTAB_ECHO_PENDING_CAP = 16;

export function createSubTabEchoGuard(): SubTabEchoGuard {
  return { pending: [], lastEmitted: null };
}

/**
 * Record a panel emission. Returns false for a consecutive duplicate
 * (the parent state already holds that value, so no echo will follow
 * and queueing it would swallow a later external revisit).
 */
export function recordSubTabEmission(guard: SubTabEchoGuard, value: string): boolean {
  if (guard.lastEmitted === value) return false;
  guard.lastEmitted = value;
  guard.pending.push(value);
  if (guard.pending.length > SUBTAB_ECHO_PENDING_CAP) {
    guard.pending.splice(0, guard.pending.length - SUBTAB_ECHO_PENDING_CAP);
  }
  return true;
}

/**
 * True when `next` is a queued echo of our own report; consumes it
 * (and any older coalesced emissions) so it can only match once.
 * False means the value is external navigation and should be adopted.
 */
export function consumeSubTabEcho(guard: SubTabEchoGuard, next: string): boolean {
  const idx = guard.pending.indexOf(next);
  if (idx < 0) return false;
  guard.pending.splice(0, idx + 1);
  return true;
}

export function resetSubTabEchoGuard(guard: SubTabEchoGuard): void {
  guard.pending.length = 0;
  guard.lastEmitted = null;
}

/**
 * Menu keyboard scope: keys are handled only while focus is inside the
 * menu (or on its anchor for Escape). Tab closes the menu and lets the
 * browser move focus onward from the anchor; focus outside the menu
 * means the menu must never swallow Arrow/Home/End/Escape.
 */
export type MenuKeyAction = 'close-tab' | 'close-escape' | 'roving' | null;

export function menuKeyAction(
  key: string,
  focusInsideMenu: boolean,
  focusOnAnchor = false,
): MenuKeyAction {
  if (key === 'Tab') return focusInsideMenu ? 'close-tab' : null;
  if (key === 'Escape') return focusInsideMenu || focusOnAnchor ? 'close-escape' : null;
  if (!focusInsideMenu) return null;
  return key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End'
    ? 'roving'
    : null;
}
