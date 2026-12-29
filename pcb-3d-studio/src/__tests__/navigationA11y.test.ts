import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formatSubTabLabel,
  nextRovingIndex,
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
    expect(formatSubTabLabel('bom', 'changes')).toBeNull();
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

  it('uses shared Tabs in ConnectivityPanel', () => {
    const panel = readFileSync(
      new URL('../plugins/connectivity/ConnectivityPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(panel).toContain('<Tabs');
    expect(panel).toContain('onSubTabChange');
  });
});
