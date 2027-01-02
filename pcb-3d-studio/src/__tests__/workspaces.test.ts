import { describe, expect, it } from 'vitest';
import type { PluginTabId } from '../core/pluginTypes';
import { readFileSync } from 'node:fs';
import {
  ALL_TOOL_ENTRIES,
  ALL_WORKSPACE_TOOLS,
  SUB_TOOLS,
  WORKSPACES,
  getToolEntry,
  getToolMeta,
  getWorkspaceForTab,
  isToolEntryId,
  toolEntriesForWorkspace,
} from '../config/workspaces';

const EXPECTED_TAB_IDS: PluginTabId[] = [
  'bom',
  'stackup',
  'nets',
  'layers',
  'signals',
  'assembly',
  'measure',
  'annotations',
  'models',
  'drc',
  'diff',
  'conformance',
  'performance',
  'connectivity',
  'review',
  'rework',
  'present',
  'stats',
];

describe('workspace navigation taxonomy', () => {
  it('groups all 18 PluginTabId tools exactly once across 6 workspaces', () => {
    expect(WORKSPACES).toHaveLength(6);
    const seen = ALL_WORKSPACE_TOOLS.map((t) => t.id);
    expect(seen).toHaveLength(EXPECTED_TAB_IDS.length);
    expect(new Set(seen).size).toBe(EXPECTED_TAB_IDS.length);
    for (const id of EXPECTED_TAB_IDS) {
      expect(seen).toContain(id);
    }
    for (const ws of WORKSPACES) {
      expect(ws.tools.length).toBeGreaterThanOrEqual(1);
      expect(ws.tools.length).toBeLessThanOrEqual(4);
      expect(ws.tools.some((t) => t.id === ws.defaultTab)).toBe(true);
    }
  });

  it('resolves every tool back to its owning workspace and metadata', () => {
    for (const ws of WORKSPACES) {
      for (const tool of ws.tools) {
        expect(getWorkspaceForTab(tool.id).id).toBe(ws.id);
        expect(getToolMeta(tool.id)).toEqual(tool);
      }
    }
  });
});

describe('sub-tool registry (feature visibility Stage 1)', () => {
  it('registers audits and sub-tools exactly once with valid parents', () => {
    const ids = ALL_TOOL_ENTRIES.map((e) => e.id);
    expect(ids).toHaveLength(28);
    expect(new Set(ids).size).toBe(28);
    for (const id of [
      'emc-stitching', 'pdn-decoupling', 'test-coverage', 'power-tree',
      'net-graph', 'net-path', 'return-path', 'accessory-fit',
      'what-if', 'polarity-audit',
    ] as const) {
      expect(isToolEntryId(id)).toBe(true);
      const entry = getToolEntry(id);
      expect(entry.kind).toBe('subtool');
      expect(EXPECTED_TAB_IDS).toContain(entry.parentTab);
      expect(entry.keywords.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
    }
    expect(isToolEntryId('bogus-tool')).toBe(false);
    // Every workspace surface list includes its sub-tools.
    expect(toolEntriesForWorkspace('verify').map((e) => e.id)).toEqual(
      expect.arrayContaining(['drc', 'emc-stitching', 'pdn-decoupling', 'test-coverage']),
    );
  });

  it('section anchors exist in the panels they deep-link to', () => {
    const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
    const panelBySection: Record<string, string> = {
      'design-check-emc': '../plugins/emc/EmcPanel.tsx',
      'design-check-pdn': '../plugins/pdn/PdnPanel.tsx',
      'design-check-testcov': '../plugins/testcov/TestcovPanel.tsx',
      'user-accessories-section': '../plugins/models/UserAccessoriesSection.tsx',
      'signal-pin-card': '../plugins/signals/SignalPathPanel.tsx',
    };
    for (const entry of SUB_TOOLS) {
      if (!entry.sectionId) continue;
      const file = panelBySection[entry.sectionId];
      expect(file, `no panel mapped for ${entry.sectionId}`).toBeTruthy();
      expect(src(file)).toContain(`id="${entry.sectionId}"`);
    }
  });

  it('one registry drives All Tools, Ctrl+K, Home and the launcher', () => {
    const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
    expect(src('../components/WorkspaceInspector.tsx')).toContain('ALL_TOOL_ENTRIES');
    expect(src('../hooks/useCommandPaletteEntries.ts')).toContain('ALL_TOOL_ENTRIES');
    const home = src('../components/WorkflowHome.tsx');
    expect(home).toContain('data-testid="workflow-all-tools"');
    expect(home).toContain('auditStatus');
    expect(src('../components/TopToolbar.tsx')).toContain('data-testid="top-all-tools-btn"');
    expect(src('../App.tsx')).toContain('navigateToolEntry');
  });
});
