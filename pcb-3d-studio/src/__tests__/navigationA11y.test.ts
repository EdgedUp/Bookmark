import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  consumeSubTabEcho,
  createSubTabEchoGuard,
  formatSubTabLabel,
  menuKeyAction,
  nextRovingIndex,
  recordSubTabEmission,
  resetSubTabEchoGuard,
  rovingTabIndex,
  sanitizeSubTab,
} from '../components/ui/navKeys';
import {
  decodeViewStateHash,
  encodeViewStateHash,
  replaceNavHash,
} from '../utils/urlState';

describe('shared roving-focus navigation (Stage 3 / #8)', () => {
  it('moves horizontally with wrap-around and ignores vertical keys', () => {
    expect(nextRovingIndex('ArrowRight', 0, 4, 'horizontal')).toBe(1);
    expect(nextRovingIndex('ArrowRight', 3, 4, 'horizontal')).toBe(0);
    expect(nextRovingIndex('ArrowLeft', 0, 4, 'horizontal')).toBe(3);
    expect(nextRovingIndex('ArrowDown', 0, 4, 'horizontal')).toBeNull();
    expect(nextRovingIndex('Home', 2, 4, 'horizontal')).toBe(0);
    expect(nextRovingIndex('End', 1, 4, 'horizontal')).toBe(3);
  });

  it('moves vertically and skips disabled items', () => {
    const disabled = (i: number) => i === 1 || i === 3;
    expect(nextRovingIndex('ArrowDown', 0, 4, 'vertical', disabled)).toBe(2);
    expect(nextRovingIndex('ArrowDown', 2, 4, 'vertical', disabled)).toBe(0);
    expect(nextRovingIndex('ArrowUp', 0, 4, 'vertical', disabled)).toBe(2);
    expect(nextRovingIndex('Home', 2, 4, 'vertical', (i) => i === 0)).toBe(1);
    expect(nextRovingIndex('End', 0, 4, 'vertical', (i) => i === 3)).toBe(2);
    expect(nextRovingIndex('ArrowRight', 0, 2, 'vertical', () => true)).toBeNull();
  });

  it('validates allow-listed sub-tabs and formats breadcrumb labels', () => {
    expect(sanitizeSubTab('connectivity', 'changes')).toBe('changes');
    expect(sanitizeSubTab('connectivity', 'POWER')).toBe('power');
    expect(sanitizeSubTab('connectivity', 'evil-net-name')).toBeNull();
    expect(sanitizeSubTab('bom', 'changes')).toBeNull();
    expect(formatSubTabLabel('connectivity', 'power')).toBe('Power Tree');
    expect(formatSubTabLabel('connectivity', 'changes')).toBe('Changes');
    expect(formatSubTabLabel('rework', 'export')).toBe('Traveler');
    expect(formatSubTabLabel('rework', 'editor')).toBe('Mods & Router');
    // Legacy section names canonicalize to actual panel sub-tab ids.
    expect(sanitizeSubTab('rework', 'mods')).toBe('editor');
    expect(sanitizeSubTab('rework', 'route')).toBe('editor');
    expect(sanitizeSubTab('rework', 'compliance')).toBe('reference');
    expect(formatSubTabLabel('bom', 'changes')).toBeNull();
  });
});

describe('roving tabindex target (disabled-tab edge)', () => {
  const items = [
    { id: 'a', disabled: true },
    { id: 'b' },
    { id: 'c' },
  ];
  it('selected enabled tab is tabbable', () => {
    expect(rovingTabIndex(items, 'c')).toBe(2);
  });
  it('disabled active tab falls back to first enabled', () => {
    expect(rovingTabIndex(items, 'a')).toBe(1);
  });
  it('unknown active id falls back to first enabled', () => {
    expect(rovingTabIndex(items, 'zzz')).toBe(1);
  });
  it('all disabled yields no tabbable tab', () => {
    expect(rovingTabIndex([{ id: 'a', disabled: true }], 'a')).toBe(-1);
    expect(rovingTabIndex([], 'a')).toBe(-1);
  });
});

describe('URL hash deep-links for tools & sub-tabs (Stage 3 / #8)', () => {
  it('supports rework tab and allow-listed sub= round-trip', () => {
    const hash = encodeViewStateHash({
      activeTab: 'connectivity',
      activeSubTab: 'changes',
    });
    expect(hash).toBe('#tab=connectivity&sub=changes');
    expect(decodeViewStateHash(hash)).toEqual({
      activeTab: 'connectivity',
      activeSubTab: 'changes',
    });

    const reworkHash = encodeViewStateHash({
      activeTab: 'rework',
      activeSubTab: 'export',
    });
    expect(decodeViewStateHash(reworkHash)).toEqual({
      activeTab: 'rework',
      activeSubTab: 'export',
    });
    expect(encodeViewStateHash({ activeTab: 'rework', activeSubTab: 'editor' }))
      .toBe('#tab=rework&sub=editor');
    expect(decodeViewStateHash('#tab=rework&sub=mods')).toEqual({
      activeTab: 'rework',
      activeSubTab: 'editor',
    });
  });

  it('rejects arbitrary sub= values and keeps redacted shares free of identifiers', () => {
    expect(decodeViewStateHash('#tab=connectivity&sub=VCC_SECRET')).toEqual({
      activeTab: 'connectivity',
    });
    const redacted = encodeViewStateHash({
      redacted: true,
      sampleId: 'secret-board',
      highlightedNets: [{ netId: 'net/SECRET', color: '#ff0000' }],
      activeTab: 'connectivity',
      activeSubTab: 'changes',
    });
    expect(redacted).toBe('#tab=connectivity&sub=changes');
    expect(redacted).not.toContain('secret');
    expect(redacted).not.toContain('SECRET');
  });

  it('replaceNavHash updates tab/sub without wiping share camera/nets', () => {
    expect(replaceNavHash('#cam=1,2,3,0,0,0&xray=1', 'connectivity', 'changes'))
      .toBe('#cam=1%2C2%2C3%2C0%2C0%2C0&xray=1&tab=connectivity&sub=changes');
    expect(replaceNavHash('#tab=connectivity&sub=changes&xray=1', 'bom', null))
      .toBe('#xray=1');
  });
});

describe('WorkspaceInspector & ConnectivityPanel adopt shared a11y primitives', () => {
  it('uses nav breadcrumb, Tabs, and TabPanel in WorkspaceInspector', () => {
    const inspector = readFileSync(
      new URL('../components/WorkspaceInspector.tsx', import.meta.url),
      'utf8',
    );
    expect(inspector).toContain('aria-label="Breadcrumb"');
    expect(inspector).toContain('<Tabs');
    expect(inspector).toContain('<TabPanel');
    expect(inspector).toContain('id="pcbInspectorTabPanel"');
  });

  it('wires Menu primitive into the mobile dock menu', () => {
    const dock = readFileSync(
      new URL('../components/ViewportDock.tsx', import.meta.url),
      'utf8',
    );
    expect(dock).toContain("from './ui/Menu'");
    expect(dock).toContain('<Menu');
    expect(dock).toContain('dock-mobile-${mobileMenu}-menu');
  });

  it('persists Rework sub-tab through App breadcrumb/hash with board-swap reset', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('reworkSubTab');
    expect(app).toContain('initialSubTab={reworkSubTab}');
    expect(app).toContain('onSubTabChange={setReworkSubTab}');
    expect(app).toContain('prevBoardShaRef');
    expect(app).toContain('setConnectivitySubTab(null)');
    expect(app).toContain('setReworkSubTab(null)');
    const rework = readFileSync(
      new URL('../plugins/rework/ReworkPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(rework).toContain('onSubTabChange?.(subTab)');
    expect(rework).toContain("sanitizeSubTab('rework', initialSubTab)");
  });

  it('uses shared Tabs in ConnectivityPanel', () => {
    const panel = readFileSync(
      new URL('../plugins/connectivity/ConnectivityPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(panel).toContain('<Tabs');
    expect(panel).toContain('onSubTabChange');
  });
});

describe('Menu keyboard scope (P2: no global capture)', () => {
  it('handles roving/Escape/Tab only with focus inside the menu', () => {
    expect(menuKeyAction('ArrowDown', true)).toBe('roving');
    expect(menuKeyAction('Home', true)).toBe('roving');
    expect(menuKeyAction('End', true)).toBe('roving');
    expect(menuKeyAction('Escape', true)).toBe('close-escape');
    expect(menuKeyAction('Tab', true)).toBe('close-tab');
  });
  it('never swallows keys when focus is outside the menu', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape', 'Tab']) {
      expect(menuKeyAction(key, false)).toBeNull();
    }
  });
  it('Escape on the anchor closes; arrows on the anchor do not rove', () => {
    expect(menuKeyAction('Escape', false, true)).toBe('close-escape');
    expect(menuKeyAction('ArrowDown', false, true)).toBeNull();
    expect(menuKeyAction('Tab', false, true)).toBeNull();
  });
  it('wires scoped keys, breakpoint close, and checkbox toggles', () => {
    const menu = readFileSync(
      new URL('../components/ui/Menu.tsx', import.meta.url),
      'utf8',
    );
    expect(menu).toContain('menuKeyAction');
    expect(menu).toContain('menuitemcheckbox');
    const dock = readFileSync(
      new URL('../components/ViewportDock.tsx', import.meta.url),
      'utf8',
    );
    expect(dock).toContain("matchMedia('(min-width: 640px)')");
    expect(dock).toContain('role="menuitemcheckbox" aria-checked={xray}');
    expect(dock).toContain('role="menuitemcheckbox" aria-checked={measureMode}');
    const mobile = dock.slice(dock.indexOf('{mobileMenu && ('));
    expect(mobile).not.toContain('aria-pressed');
  });
});
describe('sub-tab echo guard (one-shot, external revisit adopts)', () => {
  it('consumes each emission echo exactly once', () => {
    const guard = createSubTabEchoGuard();
    expect(recordSubTabEmission(guard, 'nets')).toBe(true);
    expect(consumeSubTabEcho(guard, 'nets')).toBe(true);
    // Same value again is no longer an echo.
    expect(consumeSubTabEcho(guard, 'nets')).toBe(false);
  });

  it('external revisit of a previously visited sub-tab is adopted', () => {
    const guard = createSubTabEchoGuard();
    recordSubTabEmission(guard, 'nets');
    expect(consumeSubTabEcho(guard, 'nets')).toBe(true);
    recordSubTabEmission(guard, 'changes');
    expect(consumeSubTabEcho(guard, 'changes')).toBe(true);
    // Genuine external navigation back to 'nets' while mounted.
    expect(consumeSubTabEcho(guard, 'nets')).toBe(false);
  });

  it('stale delayed echo does not clobber a newer local tab', () => {
    const guard = createSubTabEchoGuard();
    recordSubTabEmission(guard, 'nets');
    recordSubTabEmission(guard, 'changes');
    // Delayed 'nets' echo arrives after local switch to 'changes'.
    expect(consumeSubTabEcho(guard, 'nets')).toBe(true);
    expect(consumeSubTabEcho(guard, 'changes')).toBe(true);
    expect(consumeSubTabEcho(guard, 'nets')).toBe(false);
  });

  it('duplicate consecutive emissions queue only one echo', () => {
    const guard = createSubTabEchoGuard();
    expect(recordSubTabEmission(guard, 'editor')).toBe(true);
    expect(recordSubTabEmission(guard, 'editor')).toBe(false);
    expect(consumeSubTabEcho(guard, 'editor')).toBe(true);
    expect(consumeSubTabEcho(guard, 'editor')).toBe(false);
  });

  it('reset clears pending echoes for board-swap defaults', () => {
    const guard = createSubTabEchoGuard();
    recordSubTabEmission(guard, 'export');
    resetSubTabEchoGuard(guard);
    expect(consumeSubTabEcho(guard, 'export')).toBe(false);
    expect(recordSubTabEmission(guard, 'editor')).toBe(true);
  });

  it('both panels use the one-shot guard instead of an ever-emitted set', () => {
    for (const rel of [
      '../plugins/connectivity/ConnectivityPanel.tsx',
      '../plugins/rework/ReworkPanel.tsx',
    ]) {
      const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(src).toContain('createSubTabEchoGuard');
      expect(src).toContain('consumeSubTabEcho');
      expect(src).not.toContain('emittedSubTabsRef');
    }
  });
});

describe('lazy overlay preload + loading affordance', () => {
  it('preloads ghost/rework chunks on idle and shows a fallback chip', () => {
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('loadVirtualDepopGhostOverlay');
    expect(app).toContain('loadRework3DOverlay');
    expect(app).toContain('preloadLazyOverlays');
    expect(app).toContain('requestIdleCallback(preloadLazyOverlays');
    expect(app).toContain('OverlayLoadingFallback label="Loading removed-part outlines…"');
    expect(app).toContain('OverlayLoadingFallback label="Loading rework overlay…"');
    const views = readFileSync(
      new URL('../components/HoverIsolatedViews.tsx', import.meta.url),
      'utf8',
    );
    expect(views).toContain('data-testid="overlay-loading-fallback"');
    expect(views).toContain('pointer-events-none');
  });
});
