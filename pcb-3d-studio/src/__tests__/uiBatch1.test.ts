import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ALL_WORKSPACE_TOOLS, WORKSPACES } from '../config/workspaces';
import { buildWhatIfCommandEntries } from '../hooks/whatIfCommandEntries';
import { contrastRatio } from '../utils/contrast';
import {
  dismissToast,
  enqueueToast,
  makeToast,
  resolveToastDisplay,
  toastDurationMs,
  TOAST_ERROR_MS,
  TOAST_INFO_MS,
  TOAST_QUEUE_CAP,
} from '../utils/toastQueue';
import {
  buildModeChips,
  capModeChips,
  isEditableTarget,
  popToolHistory,
  pushToolHistory,
  redactionPillLabel,
  rememberLastTab,
  resolveWorkspaceTab,
  shouldHandleToolBack,
  workspaceForDigit,
} from '../utils/toolNavigation';

describe('shortcut guards', () => {
  it('flags form fields and contenteditable, incl. nested', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'select' })).toBe(true);
    expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true }))
      .toBe(true);
    expect(isEditableTarget({
      tagName: 'SPAN',
      closest: (sel) => (sel.includes('contenteditable') ? {} : null),
    })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', closest: () => null }))
      .toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(undefined)).toBe(false);
  });

  it('digits map 1-6 incl. Info; out of range is null', () => {
    expect(WORKSPACES).toHaveLength(6);
    expect(ALL_WORKSPACE_TOOLS).toHaveLength(18);
    expect(workspaceForDigit(1)?.id).toBe('explore');
    expect(workspaceForDigit(6)?.id).toBe('info');
    expect(workspaceForDigit(0)).toBeNull();
    expect(workspaceForDigit(7)).toBeNull();
  });
});

describe('last-tab memory + tool history', () => {
  it('rail/digit resolution restores the remembered tool', () => {
    let memory = rememberLastTab({}, 'layers');
    memory = rememberLastTab(memory, 'nets');
    const explore = WORKSPACES[0];
    const signals = WORKSPACES[1];
    expect(resolveWorkspaceTab(memory, explore)).toBe('layers');
    expect(resolveWorkspaceTab(memory, signals)).toBe('nets');
    expect(resolveWorkspaceTab({}, explore)).toBe(explore.defaultTab);
    // Stale/foreign remembered tab falls back to default.
    expect(resolveWorkspaceTab({ explore: 'nets' }, explore))
      .toBe(explore.defaultTab);
    // No-op remember keeps identity.
    expect(rememberLastTab(memory, 'nets')).toBe(memory);
  });

  it('history dedupes consecutive, caps at 20, pops in order', () => {
    let stack = pushToolHistory([], 'bom');
    stack = pushToolHistory(stack, 'bom');
    expect(stack).toEqual(['bom']);
    stack = pushToolHistory(stack, 'layers');
    stack = pushToolHistory(stack, 'bom');
    expect(stack).toEqual(['bom', 'layers', 'bom']);
    const popped = popToolHistory(stack);
    expect(popped.target).toBe('bom');
    expect(popped.stack).toEqual(['bom', 'layers']);
    expect(popToolHistory([])).toEqual({ target: null, stack: [] });

    let big: ReturnType<typeof pushToolHistory> = [];
    const tabs = ALL_WORKSPACE_TOOLS.map((t) => t.id);
    for (let i = 0; i < 30; i += 1) {
      big = pushToolHistory(big, tabs[i % tabs.length]);
    }
    expect(big).toHaveLength(20);
  });

  it('Alt+Left back guard: stack, drawer focus, not typing', () => {
    const base = {
      key: 'ArrowLeft', altKey: true,
      target: { tagName: 'DIV', closest: () => null },
      stackLength: 2, drawerFocus: true,
    };
    expect(shouldHandleToolBack(base)).toBe(true);
    expect(shouldHandleToolBack({ ...base, stackLength: 0 })).toBe(false);
    expect(shouldHandleToolBack({ ...base, drawerFocus: false })).toBe(false);
    expect(shouldHandleToolBack({
      ...base, target: { tagName: 'INPUT' },
    })).toBe(false);
    expect(shouldHandleToolBack({
      ...base, target: { tagName: 'DIV', isContentEditable: true },
    })).toBe(false);
    expect(shouldHandleToolBack({ ...base, altKey: false })).toBe(false);
    expect(shouldHandleToolBack({ ...base, ctrlKey: true })).toBe(false);
    expect(shouldHandleToolBack({ ...base, key: 'ArrowRight' })).toBe(false);
  });
});

describe('redaction pill + mode chips', () => {
  it('pill shows when redacted OR classification is not Internal', () => {
    expect(redactionPillLabel(false, 'Internal')).toBeNull();
    expect(redactionPillLabel(true, 'Internal')).toBe('REDACTED');
    expect(redactionPillLabel(true, 'CUI')).toBe('REDACTED · CUI');
    expect(redactionPillLabel(false, 'ITAR')).toBe('ITAR');
    expect(redactionPillLabel(false, '')).toBeNull();
  });

  it('chips: What-If not dismissible, sync chips dismissible, capped', () => {
    const chips = buildModeChips({
      xray: true, bareBoard: true, measureMode: true,
      peekLayer: 'L3_GND', removedCount: 4,
      dnpSyncOn: true, dnpCount: 2, jumperSyncOn: true, jumperCount: 1,
    });
    expect(chips.map((c) => c.id)).toEqual([
      'xray', 'bare', 'measure', 'peek', 'whatif', 'dnp-sync', 'jumper-sync',
    ]);
    expect(chips.find((c) => c.id === 'whatif')?.dismissible).toBe(false);
    expect(chips.find((c) => c.id === 'whatif')?.label)
      .toBe('What-If: 4 removed');
    expect(chips.find((c) => c.id === 'dnp-sync')?.dismissible).toBe(true);
    expect(chips.find((c) => c.id === 'jumper-sync')?.label).toBe('1 jumper');
    const { visible, overflow } = capModeChips(chips);
    expect(visible).toHaveLength(5);
    expect(overflow.map((c) => c.id)).toEqual(['dnp-sync', 'jumper-sync']);
    expect(buildModeChips({
      xray: false, bareBoard: false, measureMode: false, peekLayer: null,
      removedCount: 0, dnpSyncOn: false, dnpCount: 0,
      jumperSyncOn: false, jumperCount: 0,
    })).toEqual([]);
  });
});

describe('Ctrl+K What-If entries', () => {
  const actions = () => ({
    undoRemoval: vi.fn(),
    restoreAllRemoved: vi.fn(),
    hideAllDnp: vi.fn(),
    saveScenario: vi.fn(),
    loadScenario: vi.fn(),
    toggleDnpSync: vi.fn(),
    toggleJumperSync: vi.fn(),
    clearPlanePeek: vi.fn(),
    exportRouteSnapshot: vi.fn(),
    toast: vi.fn(),
  });
  const fresh = {
    canUndoRemoval: false, manualRemovedCount: 0, dnpCandidateCount: 0,
    dnpSyncOn: false, jumperSyncOn: false, peekActive: false,
    hasRoute: false,
  };

  it('all nine entries exist on a fresh board; load always works', () => {
    const a = actions();
    const entries = buildWhatIfCommandEntries(fresh, a);
    expect(entries.map((e) => e.title)).toEqual([
      'Undo Virtual Removal',
      'Restore All Removed Parts',
      'Hide All DNP Parts',
      'Save What-If Scenario',
      'Load What-If Scenario',
      'Toggle Rework DNP Sync',
      'Toggle Jumper Sync',
      'Clear Plane Peek',
      'Export Route Snapshot',
    ]);
    entries[4].execute();
    expect(a.loadScenario).toHaveBeenCalledTimes(1);
    // No route: toast, no export. Nothing to undo: toast.
    entries[8].execute();
    entries[0].execute();
    expect(a.exportRouteSnapshot).not.toHaveBeenCalled();
    expect(a.undoRemoval).not.toHaveBeenCalled();
    expect(a.toast).toHaveBeenCalledTimes(2);
    // Save always routes to the fail-closed handler.
    entries[3].execute();
    expect(a.saveScenario).toHaveBeenCalledTimes(1);
  });

  it('active state executes the real actions', () => {
    const a = actions();
    const entries = buildWhatIfCommandEntries({
      canUndoRemoval: true, manualRemovedCount: 3, dnpCandidateCount: 2,
      dnpSyncOn: true, jumperSyncOn: false, peekActive: true,
      hasRoute: true,
    }, a);
    for (const e of entries) e.execute();
    expect(a.undoRemoval).toHaveBeenCalledTimes(1);
    expect(a.restoreAllRemoved).toHaveBeenCalledTimes(1);
    expect(a.hideAllDnp).toHaveBeenCalledTimes(1);
    expect(a.toggleDnpSync).toHaveBeenCalledTimes(1);
    expect(a.toggleJumperSync).toHaveBeenCalledTimes(1);
    expect(a.clearPlanePeek).toHaveBeenCalledTimes(1);
    expect(a.exportRouteSnapshot).toHaveBeenCalledTimes(1);
    expect(a.toast).not.toHaveBeenCalled();
  });
});

describe('toast queue', () => {
  it('durations: error ~7s, info 3.6s, override wins', () => {
    expect(toastDurationMs('error')).toBe(TOAST_ERROR_MS);
    expect(toastDurationMs('info')).toBe(TOAST_INFO_MS);
    expect(toastDurationMs('warn')).toBeGreaterThan(TOAST_INFO_MS);
    expect(toastDurationMs('error', 1000)).toBe(1000);
    expect(makeToast(1, 'x').kind).toBe('info');
  });

  it('caps at 4 dropping oldest, order preserved', () => {
    let queue = [] as ReturnType<typeof makeToast>[];
    const removed: number[] = [];
    for (let i = 1; i <= 6; i += 1) {
      const r = enqueueToast(queue, makeToast(i, `m${i}`));
      queue = r.queue;
      removed.push(...r.removedIds);
    }
    expect(queue).toHaveLength(TOAST_QUEUE_CAP);
    expect(queue.map((t) => t.msg)).toEqual(['m3', 'm4', 'm5', 'm6']);
    expect(removed).toEqual([1, 2]);
  });

  it('dedupes same msg+kind, refreshing to newest; action/dismiss', () => {
    const onClick = vi.fn();
    let { queue } = enqueueToast([], makeToast(1, 'Removed U1', {
      action: { label: 'Undo', onClick },
    }));
    ({ queue } = enqueueToast(queue, makeToast(2, 'other')));
    const r = enqueueToast(queue, makeToast(3, 'Removed U1', {
      action: { label: 'Undo', onClick },
    }));
    expect(r.removedIds).toEqual([1]);
    expect(r.queue.map((t) => t.id)).toEqual([2, 3]);
    r.queue[1].action?.onClick();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(dismissToast(r.queue, 3).map((t) => t.id)).toEqual([2]);
    // Same msg, different kind is not a dupe.
    const r2 = enqueueToast(r.queue, makeToast(4, 'Removed U1', {
      kind: 'error',
    }));
    expect(r2.queue.map((t) => t.id)).toEqual([2, 3, 4]);
  });
});

describe('targeted contrast pairs (Batch 1B)', () => {
  // [label, fg, bg, min] — light values are the index.css mapped
  // colors; dark values are the Tailwind palette colors used.
  const pairs: Array<[string, string, string, number]> = [
    ['light pill/chip amber text', '#92400e', '#fef3c7', 4.5],
    ['light toast-error/chip rose text', '#9f1239', '#ffe4e6', 4.5],
    ['light chip cyan text on white', '#075985', '#ffffff', 4.5],
    ['light review gate BLOCKED', '#991b1b', '#fee2e2', 4.5],
    ['light review gate READY', '#065f46', '#d1fae5', 4.5],
    ['light rework jumper-sync fuchsia', '#86198f', '#fae8ff', 4.5],
    ['light muted text on white', '#475569', '#ffffff', 4.5],
    ['light muted text on slate-200 surface', '#475569', '#e2e8f0', 4.5],
    ['light control border on white (UI)', '#64748b', '#ffffff', 3],
    ['light pill border amber-600 (UI)', '#d97706', '#ffffff', 3],
    ['light chip border rose-600 (UI)', '#e11d48', '#ffffff', 3],
    ['light chip border cyan-600 (UI)', '#0891b2', '#ffffff', 3],
    ['rail badge white on rose-600', '#ffffff', '#e11d48', 4.5],
    ['rail badge white on amber-700', '#ffffff', '#b45309', 4.5],
    ['dark pill amber-100 on amber-950', '#fef3c7', '#451a03', 4.5],
    ['dark toast-error rose-100 on rose-950', '#ffe4e6', '#4c0519', 4.5],
    ['dark chip cyan-100 on slate-900', '#cffafe', '#0f172a', 4.5],
    ['dark review gate red-200 on red-950', '#fecaca', '#450a0a', 4.5],
    ['dark review gate emerald-200 on emerald-950', '#a7f3d0', '#022c22', 4.5],
    ['dark rework slate-400 on slate-900', '#94a3b8', '#0f172a', 4.5],
    ['dark toast info slate-100 on slate-900', '#f1f5f9', '#0f172a', 4.5],
  ];
  it.each(pairs)('%s >= %s:1', (_label, fg, bg, min) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
  });
  it('ratio is symmetric and black/white is 21', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#92400e', '#fef3c7'))
      .toBeCloseTo(contrastRatio('#fef3c7', '#92400e'), 10);
  });
});

describe('toast legacy fallback (P1 regression)', () => {
  it('dismissed queue never resurfaces the legacy banner', () => {
    // Queue provided but empty (all dismissed) + stale legacy msg.
    expect(resolveToastDisplay([], 'last dismissed')).toBe('none');
    expect(resolveToastDisplay([makeToast(1, 'x')], 'x')).toBe('queue');
    // Legacy only when queue prop omitted entirely.
    expect(resolveToastDisplay(undefined, 'legacy')).toBe('legacy');
    expect(resolveToastDisplay(undefined, null)).toBe('none');
  });
});

describe('light-theme selector coverage', () => {
  it('every used bg-amber/rose-950 opacity has a light override', () => {
    const srcRoot = new URL('../', import.meta.url);
    const used = new Set<string>();
    const walk = (dir: URL) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir);
        if (entry.isDirectory()) walk(child);
        else if (entry.name.endsWith('.tsx')) {
          const text = readFileSync(child, 'utf8');
          for (const m of text.matchAll(/(?<![\w:-])bg-(amber|rose)-950(?:\/(\d+))?/g)) {
            used.add(m[2] ? `bg-${m[1]}-950/${m[2]}` : `bg-${m[1]}-950`);
          }
        }
      }
    };
    walk(srcRoot);
    expect(used.size).toBeGreaterThan(10);
    expect(used.has('bg-amber-950/95')).toBe(true);
    expect(used.has('bg-rose-950/95')).toBe(true);
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const missing = [...used].filter((cls) => {
      const selector = `.${cls.replace('/', '\\/')}`;
      return !css.includes(`[data-theme='light'] ${selector}`);
    });
    expect(missing).toEqual([]);
  });

  it('every used saturated text palette class (incl. opacity variants) has a light override', () => {
    const srcRoot = new URL('../', import.meta.url);
    const used = new Set<string>();
    const walk = (dir: URL) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, dir);
        if (entry.isDirectory()) walk(child);
        else if (entry.name.endsWith('.tsx')) {
          const text = readFileSync(child, 'utf8');
          for (const m of text.matchAll(/(?<![\w:-])text-(amber|rose|red|emerald|cyan|fuchsia)-(\d+)(?:\/(\d+))?/g)) {
            used.add(m[3] ? `text-${m[1]}-${m[2]}/${m[3]}` : `text-${m[1]}-${m[2]}`);
          }
        }
      }
    };
    walk(srcRoot);
    expect(used.size).toBeGreaterThan(20);
    expect(used.has('text-rose-100/80')).toBe(true);
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const missing = [...used].filter((cls) => {
      const selector = `.${cls.replace('/', '\\/')}`;
      return !css.includes(`[data-theme='light'] ${selector}`);
    });
    expect(missing).toEqual([]);
  });

  it('WhatIfDiffTab uses semantic .pcb-* tokens with zero dark-tint palette classes', () => {
    const tab = readFileSync(
      new URL('../plugins/connectivity/WhatIfDiffTab.tsx', import.meta.url),
      'utf8',
    );
    expect(tab).toContain('pcb-badge-danger');
    expect(tab).toContain('pcb-badge-ok');
    expect(tab).toContain('pcb-chip-active');
    const legacy = [...tab.matchAll(
      /(?<![\w:-])((?:bg|text)-(?:red|emerald|cyan|amber|rose|fuchsia)-(?:50|100|200|300|900|950)(?:\/\d+)?)/g,
    )].map((m) => m[1]);
    expect(legacy).toEqual([]);
  });
});
