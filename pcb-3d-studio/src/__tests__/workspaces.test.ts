import { describe, expect, it } from 'vitest';
import type { PluginTabId } from '../core/pluginTypes';
import {
  ALL_WORKSPACE_TOOLS,
  WORKSPACES,
  getToolMeta,
  getWorkspaceForTab,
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
  it('groups all 18 PluginTabId tools exactly once across 5 compact workspaces', () => {
    expect(WORKSPACES).toHaveLength(5);
    const seen = ALL_WORKSPACE_TOOLS.map((t) => t.id);
    expect(seen).toHaveLength(EXPECTED_TAB_IDS.length);
    expect(new Set(seen).size).toBe(EXPECTED_TAB_IDS.length);
    for (const id of EXPECTED_TAB_IDS) {
      expect(seen).toContain(id);
    }
    for (const ws of WORKSPACES) {
      expect(ws.tools.length).toBeGreaterThanOrEqual(2);
      expect(ws.tools.length).toBeLessThanOrEqual(5);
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
