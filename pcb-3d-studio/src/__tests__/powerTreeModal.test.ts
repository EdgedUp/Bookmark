import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PowerTreeModal } from '../plugins/connectivity/PowerTreeModal';
import {
  planRailSnapshotExport,
  railRouteSelectionKey,
  waitForRailRouteReady,
} from '../plugins/connectivity/powerTreeRailActions';
import type { PowerTreeResult } from '../plugins/connectivity/powerTree';
import type { ConnectivityGraph } from '../plugins/connectivity/connectivity';
import {
  registerActiveExportContextProvider,
} from '../utils/exportGateway';
import { mergePolicy } from '../utils/exportPipeline';

function tree(): PowerTreeResult {
  const node = (netId: string, netName: string, depth: number) => ({
    netId, netName, netClass: 'power' as const, depth,
    parentNetId: depth ? 'net/VBUS' : null,
    viaComponentId: depth ? 'comp/U1' : null,
    viaComponentRef: depth ? 'U1' : null,
    viaComponentPart: null, viaComponentRole: null,
    pinCount: 4, decapCount: 1, layers: ['F.Cu'], viaCount: 2,
    copperLengthMm: 12.5, childrenNetIds: [], loadComponents: [],
  });
  return {
    found: true,
    rootLabel: 'VBUS',
    rootNetId: 'net/VBUS',
    maxDepth: 1,
    nodes: [node('net/VBUS', 'VBUS', 0), node('net/+3V3', '+3V3', 1)],
    edges: [{
      fromNetId: 'net/VBUS', toNetId: 'net/+3V3', componentId: 'comp/U1',
      refDes: 'U1', partNumber: 'LDO', role: 'regulator' as const,
      viaComponents: [{
        componentId: 'comp/U1', refDes: 'U1', partNumber: 'LDO',
        role: 'regulator' as const, fromPin: '1', toPin: '2',
      }],
      collapsedNetNames: [], chainTruncated: false,
    }],
    note: '',
  };
}

const graph = {} as ConnectivityGraph;

function renderModal(extra: Record<string, unknown> = {}): string {
  return renderToString(React.createElement(PowerTreeModal, {
    tree: tree(),
    graph,
    onClose: vi.fn(),
    onHighlightNets: vi.fn(),
    onStep: vi.fn(),
    onCopy: vi.fn(),
    onRouteRail: vi.fn(),
    onExportRailSnapshot: vi.fn(),
    ...extra,
  }));
}

afterEach(() => registerActiveExportContextProvider(null));

describe('PowerTreeModal quick actions wiring', () => {
  it('renders Peek, Show Route in 3D, and Export Snapshot for the selected rail', () => {
    const html = renderModal();
    expect(html).toContain('Peek 3D');
    expect(html).toContain('Show Route in 3D');
    expect(html).toContain('Export Snapshot');
    expect(html).toContain('data-testid="power-tree-show-route"');
    expect(html).toContain('data-testid="power-tree-export-snapshot"');
    expect(html).not.toContain('Exporting');
  });

  it('snapshotExporting renders busy/disabled Export Snapshot', () => {
    const html = renderModal({ snapshotExporting: true });
    expect(html).toContain('Exporting');
    expect(html).toContain('aria-busy="true"');
    const button = html.slice(html.indexOf('power-tree-export-snapshot') - 200,
      html.indexOf('power-tree-export-snapshot') + 200);
    expect(button).toContain('disabled');
  });

  it('missing handlers render disabled quick actions with explanatory titles', () => {
    const html = renderModal({ onRouteRail: undefined, onExportRailSnapshot: undefined });
    expect(html).toContain('Show Route in 3D is unavailable');
    expect(html).toContain('Export Snapshot is unavailable');
  });
});

describe('rail route selection + snapshot plan', () => {
  it('root rail maps to power-tree, fed rail to its incoming power-edge', () => {
    expect(railRouteSelectionKey(tree(), 'net/VBUS')).toBe('power-tree');
    expect(railRouteSelectionKey(tree(), 'net/+3V3')).toBe('power-edge:0');
    expect(railRouteSelectionKey(tree(), 'net/NOPE')).toBeNull();
    expect(railRouteSelectionKey(null, 'net/VBUS')).toBeNull();
  });

  it('mismatch refusal: unrelated active route is never exported', () => {
    // Active logical route, target +3V3 rail: must activate, not export.
    expect(planRailSnapshotExport({
      tree: tree(), netId: 'net/+3V3',
      activeSelectionKey: 'logical:0', activeOutcomeReady: true,
    })).toEqual({ action: 'activate-then-export', selectionKey: 'power-edge:0' });
    // Same key but outcome not ready: still activate/await.
    expect(planRailSnapshotExport({
      tree: tree(), netId: 'net/+3V3',
      activeSelectionKey: 'power-edge:0', activeOutcomeReady: false,
    }).action).toBe('activate-then-export');
    // Only exact key + ready outcome exports the active route.
    expect(planRailSnapshotExport({
      tree: tree(), netId: 'net/+3V3',
      activeSelectionKey: 'power-edge:0', activeOutcomeReady: true,
    })).toEqual({ action: 'export-active', selectionKey: 'power-edge:0' });
    // Unknown rail refuses outright.
    const refused = planRailSnapshotExport({
      tree: tree(), netId: 'net/NOPE',
      activeSelectionKey: 'power-tree', activeOutcomeReady: true,
    });
    expect(refused.action).toBe('refuse');
  });

  it('wait resolves ready, and refuses on board/selection/tree change, error, timeout', async () => {
    const noSleep = async () => {};
    let polls = 0;
    const ready = await waitForRailRouteReady({
      targetSelectionKey: 'power-edge:0', boardKey: 'sha', sleep: noSleep,
      getState: () => ({
        selectionKey: 'power-edge:0', boardKey: 'sha',
        outcomeReady: ++polls >= 3, error: null,
      }),
    });
    expect(ready.status).toBe('ready');

    const mismatch = await waitForRailRouteReady({
      targetSelectionKey: 'power-edge:0', boardKey: 'sha', sleep: noSleep,
      getState: () => ({
        selectionKey: 'logical:1', boardKey: 'sha', outcomeReady: true, error: null,
      }),
    });
    expect(mismatch.status).toBe('mismatch');

    const treeA = { id: 'a' };
    const reroot = await waitForRailRouteReady({
      targetSelectionKey: 'power-edge:0', boardKey: 'sha', identityToken: treeA,
      sleep: noSleep,
      getState: () => ({
        selectionKey: 'power-edge:0', boardKey: 'sha', identityToken: { id: 'b' },
        outcomeReady: true, error: null,
      }),
    });
    expect(reroot.status).toBe('mismatch');

    const errored = await waitForRailRouteReady({
      targetSelectionKey: 'power-edge:0', boardKey: 'sha', sleep: noSleep,
      getState: () => ({
        selectionKey: 'power-edge:0', boardKey: 'sha',
        outcomeReady: false, error: 'worker failed',
      }),
    });
    expect(errored.status).toBe('error');
    if (errored.status === 'error') expect(errored.reason).toContain('worker failed');

    let t = 0;
    const timedOut = await waitForRailRouteReady({
      targetSelectionKey: 'power-edge:0', boardKey: 'sha', timeoutMs: 250,
      intervalMs: 100, sleep: async (ms) => { t += ms; }, now: () => t,
      getState: () => ({
        selectionKey: 'power-edge:0', boardKey: 'sha', outcomeReady: false, error: null,
      }),
    });
    expect(timedOut.status).toBe('timeout');
  });
});

describe('redaction passthrough (live policy, monotonic)', () => {
  it('local redact=false cannot disable live redaction; live classification survives', () => {
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'CUI', forbiddenTokens: ['SECRET'] },
      boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: 'a'.repeat(64) },
    }));
    // The exact local policy shape the rail snapshot path passes
    // (classification '' = no local label, live marking survives).
    const merged = mergePolicy({ policy: { redacted: false, classification: '' } });
    expect(merged.policy.redacted).toBe(true);
    expect(merged.policy.classification).toBe('CUI');
    expect(merged.policy.forbiddenTokens).toContain('SECRET');
  });
});
