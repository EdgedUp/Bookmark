import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_TOOL_ENTRIES } from '../config/workspaces';
import {
  filterWorkspaceTools,
  loadToolPrefs,
  parseToolPrefs,
  recordRecentTool,
  saveToolPrefs,
  togglePinnedTool,
  TOOL_PREFS_KEY,
} from '../utils/toolPrefs';
import {
  appendToastHistory,
  filterToastHistory,
  makeToast,
  markToastHistoryRead,
  shouldRecordToastHistory,
  unreadToastHistoryCount,
} from '../utils/toastQueue';
import {
  isGroundNetName,
  isPowerNetName,
  parseRailVoltage,
  pickTracePowerTarget,
} from '../utils/tracePowerTarget';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('Batch 3A All Tools prefs (recent/pinned/filter)', () => {
  it('validates stored prefs against known tools, dedupes, caps recent', () => {
    expect(parseToolPrefs(null)).toEqual({ recent: [], pinned: [] });
    expect(parseToolPrefs('not json')).toEqual({ recent: [], pinned: [] });
    expect(parseToolPrefs('{"recent":"bom"}')).toEqual({ recent: [], pinned: [] });
    const parsed = parseToolPrefs(JSON.stringify({
      recent: ['bom', 'bogus', 'bom', 'nets', 'drc', 'diff', 'review', 'rework', 'stats'],
      pinned: ['connectivity', 'nope', 'connectivity', 42],
    }));
    expect(parsed.recent).toEqual(['bom', 'nets', 'drc', 'diff', 'review']);
    expect(parsed.pinned).toEqual(['connectivity']);
  });

  it('records recent most-first capped at 5 and toggles pins', () => {
    let prefs = { recent: [] as never[], pinned: [] as never[] };
    for (const tab of ['bom', 'nets', 'drc', 'bom', 'diff', 'review', 'rework'] as const) {
      prefs = recordRecentTool(prefs, tab);
    }
    expect(prefs.recent).toEqual(['rework', 'review', 'diff', 'bom', 'drc']);
    // Re-recording the current head is a no-op (same identity).
    expect(recordRecentTool(prefs, 'rework')).toBe(prefs);
    prefs = togglePinnedTool(prefs, 'connectivity');
    expect(prefs.pinned).toEqual(['connectivity']);
    prefs = togglePinnedTool(prefs, 'connectivity');
    expect(prefs.pinned).toEqual([]);
  });

  it('persists via injected storage and survives blocked storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    saveToolPrefs({ recent: ['bom'], pinned: ['drc'] }, storage);
    expect(store.has(TOOL_PREFS_KEY)).toBe(true);
    expect(loadToolPrefs(storage)).toEqual({ recent: ['bom'], pinned: ['drc'] });
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(loadToolPrefs(blocked)).toEqual({ recent: [], pinned: [] });
    expect(() => saveToolPrefs({ recent: [], pinned: [] }, blocked)).not.toThrow();
  });

  it('filters by label/description/keywords, all terms required', () => {
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, '')).toHaveLength(28);
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'power tree').map((t) => t.id))
      .toContain('connectivity');
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'BOM').map((t) => t.id))
      .toContain('bom');
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'zzzz')).toEqual([]);
    // Audits/sub-tools are findable by name and old keywords.
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'emc').map((t) => t.id))
      .toContain('emc-stitching');
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'pdn').map((t) => t.id))
      .toContain('pdn-decoupling');
    expect(filterWorkspaceTools(ALL_TOOL_ENTRIES, 'probe').map((t) => t.id))
      .toContain('test-coverage');
  });

  it('pins/recents accept sub-tool ids and reject unknown ids', () => {
    const parsed = parseToolPrefs(JSON.stringify({
      recent: ['emc-stitching', 'bogus', 'power-tree'],
      pinned: ['test-coverage', 'nope'],
    }));
    expect(parsed.recent).toEqual(['emc-stitching', 'power-tree']);
    expect(parsed.pinned).toEqual(['test-coverage']);
    let prefs = { recent: [] as never[], pinned: [] as never[] };
    prefs = recordRecentTool(prefs, 'pdn-decoupling');
    prefs = togglePinnedTool(prefs, 'pdn-decoupling');
    expect(prefs.recent).toEqual(['pdn-decoupling']);
    expect(prefs.pinned).toEqual(['pdn-decoupling']);
  });

  it('inspector wires filter, pinned, recent (excl. current), pin buttons', () => {
    const inspector = src('../components/WorkspaceInspector.tsx');
    expect(inspector).toContain('data-testid="all-tools-filter"');
    expect(inspector).toContain('data-testid="all-tools-pinned"');
    expect(inspector).toContain('data-testid="all-tools-recent"');
    expect(inspector).toContain('all-tools-pin-${tool.id}');
    expect(inspector).toContain("id !== activeTab");
    expect(inspector).toContain('recordRecentTool(prev, activeTab)');
    // Esc clears filter before closing.
    expect(inspector).toContain("if (toolFilter) {");
  });
});

describe('Batch 3A toast history (warn/error/actionable ring)', () => {
  it('records only warn/error/actionable, newest first, capped', () => {
    expect(shouldRecordToastHistory(makeToast(1, 'saved'))).toBe(false);
    expect(shouldRecordToastHistory(makeToast(2, 'careful', { kind: 'warn' }))).toBe(true);
    expect(shouldRecordToastHistory(makeToast(3, 'boom', { kind: 'error' }))).toBe(true);
    expect(shouldRecordToastHistory(
      makeToast(4, 'removed', { action: { label: 'Undo', onClick: () => {} } }),
    )).toBe(true);

    let history = appendToastHistory([], makeToast(1, 'saved'), 1000);
    expect(history).toEqual([]);
    history = appendToastHistory(history, makeToast(2, 'careful', { kind: 'warn' }), 2000);
    history = appendToastHistory(history, makeToast(3, 'boom', { kind: 'error' }), 3000);
    expect(history.map((e) => e.msg)).toEqual(['boom', 'careful']);
    // Dedupe refreshes to top as unread.
    history = markToastHistoryRead(history);
    expect(unreadToastHistoryCount(history)).toBe(0);
    history = appendToastHistory(history, makeToast(4, 'careful', { kind: 'warn' }), 4000);
    expect(history.map((e) => e.msg)).toEqual(['careful', 'boom']);
    expect(unreadToastHistoryCount(history)).toBe(1);
    // Cap.
    for (let i = 0; i < 60; i++) {
      history = appendToastHistory(history, makeToast(100 + i, `e${i}`, { kind: 'error' }), 5000 + i);
    }
    expect(history).toHaveLength(50);
    expect(history[0].msg).toBe('e59');
  });

  it('filters warn+error vs all (actionable info only in all)', () => {
    let history = appendToastHistory([], makeToast(1, 'w', { kind: 'warn' }), 1);
    history = appendToastHistory(
      history,
      makeToast(2, 'undoable', { action: { label: 'Undo', onClick: () => {} } }),
      2,
    );
    expect(filterToastHistory(history, 'all')).toHaveLength(2);
    expect(filterToastHistory(history, 'warn-error').map((e) => e.msg)).toEqual(['w']);
    // Actionable info does not inflate the unread warn/error badge.
    expect(unreadToastHistoryCount(history)).toBe(1);
  });

  it('toolbar bell + popover wiring, copy via App redaction path', () => {
    const toolbar = src('../components/TopToolbar.tsx');
    expect(toolbar).toContain('data-testid="toast-history-btn"');
    expect(toolbar).toContain('data-testid="toast-history-unread"');
    expect(toolbar).toContain('data-testid="toast-history-popover"');
    expect(toolbar).toContain('Warn+Error');
    const app = src('../App.tsx');
    expect(app).toContain('appendToastHistory(prev, item, Date.now())');
    expect(app).toContain('onCopyToastHistory');
    expect(app).toContain('copyToClipboard(msg)');
  });
});

describe('Batch 3A Trace Power target picker', () => {
  it('parses rail voltages in common spellings', () => {
    expect(parseRailVoltage('3.3V')).toBe(3.3);
    expect(parseRailVoltage('3V3')).toBe(3.3);
    expect(parseRailVoltage('P1V8')).toBe(1.8);
    expect(parseRailVoltage('-12V')).toBe(-12);
    expect(parseRailVoltage('5V_ENET')).toBe(5);
    expect(parseRailVoltage('V12')).toBe(12);
    expect(parseRailVoltage('CLK_100M')).toBeNull();
    expect(parseRailVoltage('GND')).toBeNull();
  });

  it('classifies power vs ground vs signal', () => {
    expect(isGroundNetName('GND')).toBe(true);
    expect(isGroundNetName('AGND')).toBe(true);
    expect(isPowerNetName('GND')).toBe(false);
    expect(isPowerNetName('VDD')).toBe(true);
    expect(isPowerNetName('VBUS')).toBe(true);
    expect(isPowerNetName('1.8V_VDDA')).toBe(true);
    expect(isPowerNetName('VSYNC')).toBe(false);
    expect(isPowerNetName('SDA')).toBe(false);
  });

  it('prefers highest-voltage non-GND rail, deterministic ties', () => {
    const pins = [
      { netName: 'GND' }, { netName: '3.3V' }, { netName: '5V' },
      { netName: 'SDA' }, { netName: '5V' }, { netName: null },
    ];
    expect(pickTracePowerTarget('U16', pins))
      .toEqual({ target: '5V', kind: 'net', voltage: 5 });
    // Order independence.
    expect(pickTracePowerTarget('U16', [...pins].reverse()).target).toBe('5V');
    // Named supply beats no-power fallback; numeric beats named.
    expect(pickTracePowerTarget('U1', [{ netName: 'VDD' }, { netName: 'GND' }]).target)
      .toBe('VDD');
    expect(pickTracePowerTarget('U1', [{ netName: 'VDD' }, { netName: '1.8V' }]).target)
      .toBe('1.8V');
    // No power net: refDes fallback.
    expect(pickTracePowerTarget('R178', [{ netName: 'NET_A' }, { netName: 'GND' }]))
      .toEqual({ target: 'R178', kind: 'component', voltage: null });
  });

  it('selection card + connectivity power-focus wiring', () => {
    const card = src('../components/ElementDetailsCard.tsx');
    expect(card).toContain('data-testid="element-action-trace-power"');
    expect(card).toContain('Trace Power · {tracePowerLabel}');
    expect(card).toContain('data-testid="element-action-route-snapshot"');
    const app = src('../App.tsx');
    expect(app).toContain('pickTracePowerTarget(row.refDes, pins)');
    expect(app).toContain("mode: 'power'");
    expect(app).toContain('hasRouteSnapshot={hasRouteSnapshotExporter}');
    const panel = src('../plugins/connectivity/ConnectivityPanel.tsx');
    expect(panel).toContain("focusMode === 'power'");
    expect(panel).toContain('consumedFocusTokenRef');
    expect(panel).toContain("setPathMode('power')");
  });
});

describe('Batch 3A dock popovers + mobile grouping + minimap labels', () => {
  it('popovers live outside the overflow-x-auto dock', () => {
    const dock = src('../components/ViewportDock.tsx');
    const dockIdx = dock.indexOf('id="viewportDock"');
    const depopIdx = dock.indexOf('id="virtualDepopPopover"');
    const helpIdx = dock.indexOf('id="viewportHelpPopover"');
    expect(dockIdx).toBeGreaterThan(-1);
    // Dock element closes before either popover renders.
    const dockClose = dock.indexOf('</div>', dock.indexOf('id="viewportHelpBtn"'));
    expect(depopIdx).toBeGreaterThan(dockClose);
    expect(helpIdx).toBeGreaterThan(dockClose);
    expect(dock).toContain('relative flex max-w-[96vw] justify-center');
    // Focus returns to triggers on Esc/close.
    expect(dock).toContain('helpBtnRef.current?.focus()');
    expect(dock).toContain('depopBtnRef.current?.focus()');
  });

  it('mobile View/Display/Tools menus; Clear + What-If stay on bar', () => {
    const dock = src('../components/ViewportDock.tsx');
    expect(dock).toContain('dock-mobile-${menu}-btn');
    expect(dock).toContain('dock-mobile-${mobileMenu}-menu');
    expect(dock).toContain("sm:hidden");
    expect(dock).toContain('desktopBtn');
    // Clear + What-If are not desktop-only.
    const clearIdx = dock.indexOf('id="clearVisualsBtn"');
    expect(dock.slice(clearIdx, clearIdx + 400)).not.toContain('desktopBtn');
    const depopBtnIdx = dock.indexOf('id="virtualDepopBadgeBtn"');
    expect(dock.slice(depopBtnIdx, depopBtnIdx + 400)).not.toContain('desktopBtn');
    // Help reachable from mobile Tools menu.
    expect(dock).toContain('Controls &amp; Shortcuts');
  });

  it('minimap Labels toggles existing silkscreen state', () => {
    const hud = src('../components/BoardMiniMapHud.tsx');
    expect(hud).toContain('data-testid="minimap-labels-toggle"');
    expect(hud).toContain('onToggleSilkscreenLabels(!silkscreenLabelsVisible)');
    const app = src('../App.tsx');
    expect(app).toContain('silkscreenLabelsVisible={state.silkscreenLabelsVisible}');
    expect(app).toContain('onToggleSilkscreenLabels={handleToggleSilkscreenLabels}');
  });
});

describe('Batch 3A P1/P2 review fixes', () => {
  it('moved dock popovers + mobile menus opt back into pointer events', () => {
    const dock = src('../components/ViewportDock.tsx');
    // Ancestor in App.tsx is pointer-events-none; every surface moved
    // out of #viewportDock must re-enable hit-testing or clicks inside
    // pass through to the viewport (click-outside dismissal).
    for (const id of ['id="virtualDepopPopover"', 'id="viewportHelpPopover"']) {
      const idx = dock.indexOf(id);
      expect(idx).toBeGreaterThan(-1);
      expect(dock.slice(idx, idx + 400)).toContain('pointer-events-auto');
    }
    const menuIdx = dock.indexOf('dock-mobile-${mobileMenu}-menu');
    expect(menuIdx).toBeGreaterThan(-1);
    expect(dock.slice(menuIdx, menuIdx + 400)).toContain('pointer-events-auto');
  });

  it('light theme keeps white text on saturated badge fills', () => {
    const css = src('../index.css');
    for (const sel of [
      ".bg-rose-600.text-white",
      ".bg-amber-700.text-white",
      ".bg-cyan-600.text-white",
      ".bg-emerald-600.text-white",
    ]) {
      expect(css).toContain(`:root[data-theme='light'] ${sel}`);
    }
    // Cyan/emerald 600 + white is <4.5:1; fills darken one step via semantic tokens.
    expect(css).toContain('--pcb-accent-fill: #0e7490');
    expect(css).toContain('--pcb-ok-fill: #047857');
    expect(css).toContain('background-color: var(--pcb-accent-fill)');
    expect(css).toContain('background-color: var(--pcb-ok-fill)');
  });

  it('All Tools is a dialog (filter input + pin toggles), not a menu', () => {
    const inspector = src('../components/WorkspaceInspector.tsx');
    const idx = inspector.indexOf('id="allToolsPopover"');
    expect(inspector.slice(idx, idx + 200)).toContain('role="dialog"');
    expect(inspector).toContain('aria-haspopup="dialog"');
    expect(inspector).not.toContain('role="menuitem"');
  });

  it('toast history marks read for entries arriving while open', () => {
    const toolbar = src('../components/TopToolbar.tsx');
    expect(toolbar).toContain('if (historyOpen && unreadHistory > 0) onToastHistoryOpen?.();');
  });
});
