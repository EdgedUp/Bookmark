import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { isPopulatedValue } from '../plugins/bom/bomUtils';
import {
  emptyVirtualDepop, ghostHitTest, hasActivePowerTree, isGhostPickDrag,
  shouldHandleVirtualDepopUndo, virtualDepopForBoard,
  virtualDepopImpactSummary, virtualDepopRemoveMany, virtualDepopRestoreAll,
  virtualDepopToggle, virtualDepopUndo, whatIfBanner,
  VIRTUAL_DEPOP_UNDO_CAP, type GhostRect,
} from '../plugins/bom/virtualDepop';
import { buildGhostLinePositions, ghostRectCorners } from '../plugins/bom/VirtualDepopGhostOverlay';
import { serializeBomCsv, buildExcelSpreadsheetXml } from '../plugins/bom/bomExport';
import {
  buildConnectivity, buildPowerTreeFromRail, formatPowerTreeReport,
  serializePowerTreeCsv, serializePowerTreeJson, serializePowerTreeReport,
} from '../plugins/connectivity/connectivity';
import { findAlternatePaths, findPath } from '../plugins/connectivity/connectivityPaths';
import {
  buildRouteSnapshotModel, buildRouteSnapshotPdfDeck,
  planRouteSnapshotLegend, serializeRouteSnapshotMarkdown,
} from '../plugins/connectivity/routeSnapshotExport';
import type { RouteOverlayOutcome } from '../plugins/connectivity/routeOverlayOrchestration';
import { prepareBinaryExport, prepareTextExport } from '../utils/exportGateway';
import { deckToPdf } from '../plugins/presentation/exporters';

function bom(refDes: string, populate = 'YES'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: `PN-${refDes}`, packageName: '0805',
    side: 'TOP', mount: 'SMT', populate, pinCount: 0, nets: [], attributes: {},
    extras: {}, matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string | null): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name: '',
    componentId: `comp/${refDes}`, refDes,
    netId: netName ? `net/${netName}` : null, netName,
  };
}
const net = (name: string): NetSummary => ({ id: `net/${name}`, name, pinCount: 0 });

/** 3.3V -> Q8 -> 1.8V -> L1 -> 1.8V_VDDA, decaps C1/C2 on 1.8V, load U9 (24p). */
function graph() {
  const pins: PinSummary[] = [
    pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
    pin('C1', '1', '1.8V'), pin('C1', '2', 'GND'),
    pin('C2', '1', '1.8V'), pin('C2', '2', 'GND'),
    ...Array.from({ length: 24 }, (_, i) => pin('U9', String(i + 1), i === 0 ? '1.8V' : null)),
  ];
  return buildConnectivity({
    nets: ['3.3V', '1.8V', '1.8V_VDDA', 'GND'].map(net),
    pins,
    bomRows: ['Q8', 'L1', 'C1', 'C2', 'U9'].map((r) => bom(r)),
    ipcGeometry: null, rawXml: null,
  });
}

describe('virtual depop state', () => {
  it('toggle/removeMany/restoreAll/undo with immutable snapshots', () => {
    let s = emptyVirtualDepop('sha-a');
    s = virtualDepopToggle(s, 'comp/Q8');
    expect(s.removedIds).toEqual(['comp/Q8']);
    const snap = s.removedIds;
    s = virtualDepopRemoveMany(s, ['comp/L1', 'comp/Q8']);
    expect(s.removedIds).toEqual(['comp/Q8', 'comp/L1']);
    expect(snap).toEqual(['comp/Q8']); // prior snapshot untouched
    s = virtualDepopUndo(s);
    expect(s.removedIds).toEqual(['comp/Q8']);
    s = virtualDepopRestoreAll(s);
    expect(s.removedIds).toEqual([]);
    s = virtualDepopUndo(s);
    expect(s.removedIds).toEqual(['comp/Q8']);
  });

  it('undo stack capped at 50', () => {
    let s = emptyVirtualDepop('sha-a');
    for (let i = 0; i < 80; i++) s = virtualDepopToggle(s, `comp/R${i}`);
    expect(s.undoStack.length).toBe(VIRTUAL_DEPOP_UNDO_CAP);
  });

  it('board swap clears state + undo; same board keeps', () => {
    let s = virtualDepopToggle(emptyVirtualDepop('sha-a'), 'comp/Q8');
    expect(virtualDepopForBoard(s, 'sha-a')).toBe(s);
    s = virtualDepopForBoard(s, 'sha-b');
    expect(s.removedIds).toEqual([]);
    expect(s.undoStack).toEqual([]);
  });

  it('what-if banner caps refDes list', () => {
    expect(whatIfBanner([])).toBeNull();
    expect(whatIfBanner(['Q8'])).toContain('WHAT-IF: 1 component(s) virtually removed (Q8)');
    const many = whatIfBanner(Array.from({ length: 15 }, (_, i) => `R${i}`))!;
    expect(many).toContain('+3 more');
  });

  it('impact summary names broken path and stopped rails', () => {
    const msg = virtualDepopImpactSummary({
      refDes: 'Q8', pathBefore: true, pathAfter: false,
      pathLabel: '3.3V → 1.8V_VDDA', railsBefore: 3, railsAfter: 1,
    });
    expect(msg).toContain('broke 3.3V → 1.8V_VDDA');
    expect(msg).toContain('2 downstream rail(s) unpowered');
  });
});

describe('isPopulatedValue (shared DNP predicate)', () => {
  it('word-boundary anchored', () => {
    for (const v of ['DNP', 'dnp', 'DNF', 'UNPOPULATED', 'NOT POPULATED',
      'DO NOT POPULATE', 'NO-POP', 'NO POP', 'NO', 'DNP - variant B']) {
      expect(isPopulatedValue(v), v).toBe(false);
    }
    for (const v of ['YES', 'POPULATED', 'NOTES: see ECO', 'NORMAL', '', 'UNKNOWN', null, undefined]) {
      expect(isPopulatedValue(v), String(v)).toBe(true);
    }
  });
});

describe('ghost outline + hit test', () => {
  const rect = (id: string, l: number, t: number, r: number, b: number): GhostRect => ({
    componentId: id, refDes: id, side: 'TOP', left: l, top: t, right: r, bottom: b,
  });
  it('smallest containing rect wins; miss returns null', () => {
    const rects = [rect('big', 0, 0, 200, 200), rect('small', 90, 90, 110, 110)];
    expect(ghostHitTest(rects, 100, 100)?.componentId).toBe('small');
    expect(ghostHitTest(rects, 10, 10)?.componentId).toBe('big');
    expect(ghostHitTest(rects, 500, 500)).toBeNull();
  });
  it('nearest depth beats smaller far-side rect; same-face nesting smallest wins', () => {
    const nearBig = { ...rect('near', 0, 0, 200, 200), depth: 0.30 };
    const farSmall = { ...rect('far', 90, 90, 110, 110), side: 'BOTTOM' as const, depth: 0.305 };
    expect(ghostHitTest([farSmall, nearBig], 100, 100)?.componentId).toBe('near');
    const nested = { ...rect('nested', 90, 90, 110, 110), depth: 0.3004 };
    expect(ghostHitTest([nearBig, nested], 100, 100)?.componentId).toBe('nested');
  });
  it('drag threshold matches camera slop (4px)', () => {
    expect(isGhostPickDrag(0, 0, 3, 0)).toBe(false);
    expect(isGhostPickDrag(0, 0, 5, 0)).toBe(true);
  });
  it('TOP/BOTTOM face corners and line positions', () => {
    const box = { min: [0, -0.001, 0] as [number, number, number], max: [0.01, 0.002, 0.01] as [number, number, number], center: [0.005, 0, 0.005] as [number, number, number] };
    const top = ghostRectCorners({ componentId: 'c', refDes: 'Q8', side: 'TOP', box });
    const bot = ghostRectCorners({ componentId: 'c', refDes: 'Q8', side: 'BOTTOM', box });
    expect(top[0][1]).toBe(0.002);
    expect(bot[0][1]).toBe(-0.001);
    // 4 edges + 2 diagonals = 6 segments = 36 floats
    expect(buildGhostLinePositions([{ componentId: 'c', refDes: 'Q8', side: 'TOP', box }]).length).toBe(36);
  });
});

describe('depop re-derive + undo guards', () => {
  it('removed-root tree (found=false, rootLabel set) stays active for restore', () => {
    const g = graph();
    const removedRoot = buildPowerTreeFromRail(g, 'Q8', 4, {
      excludedComponentIds: new Set(['Q8']),
    });
    expect(removedRoot.found).toBe(false);
    expect(hasActivePowerTree(removedRoot)).toBe(true);
    expect(hasActivePowerTree(null)).toBe(false);
    expect(hasActivePowerTree({ found: false, rootLabel: '' })).toBe(false);
    expect(hasActivePowerTree({ found: true, rootLabel: '' })).toBe(true);
    // Restore re-derive from the same rootLabel succeeds.
    const restored = buildPowerTreeFromRail(g, removedRoot.rootLabel, 4, {});
    expect(restored.found).toBe(true);
  });
  it('Ctrl+Z only: shift/redo and typing targets ignored', () => {
    const base = { ctrlKey: true, metaKey: false, shiftKey: false, key: 'z' };
    expect(shouldHandleVirtualDepopUndo(base, null)).toBe(true);
    expect(shouldHandleVirtualDepopUndo({ ...base, shiftKey: true, key: 'Z' }, null)).toBe(false);
    expect(shouldHandleVirtualDepopUndo(base, { isContentEditable: true })).toBe(false);
    expect(shouldHandleVirtualDepopUndo(base, {
      closest: (sel: string) => (sel.includes('contenteditable') ? {} : null),
    })).toBe(false);
    expect(shouldHandleVirtualDepopUndo({ ...base, ctrlKey: false }, null)).toBe(false);
  });
});

describe('pathfinding with removed components', () => {
  it('banned comp breaks bridge; bare pad endpoint still queryable', () => {
    const g = graph();
    const removed = new Set(['comp/Q8']);
    const broken = findPath(g, '3.3V', '1.8V_VDDA', { removedComponentIds: removed });
    expect(broken.found).toBe(false);
    expect(broken.note).toContain('virtually removed');
    // Bare pad Q8.1 (on 1.8V) to L1.2 side still routes over copper nets.
    const pad = findPath(g, 'Q8.1', '1.8V_VDDA', { removedComponentIds: removed });
    expect(pad.found).toBe(true);
    expect(pad.steps.map((s) => s.label)).not.toContain('Q8');
  });

  it('component endpoint on removed part returns explicit message (id or refDes)', () => {
    const g = graph();
    for (const removed of [new Set(['comp/Q8']), new Set(['Q8'])]) {
      const r = findAlternatePaths(g, 'Q8', '1.8V_VDDA', 3, { removedComponentIds: removed });
      expect(r[0].found).toBe(false);
      expect(r[0].note).toContain('Q8 is virtually removed (what-if)');
      expect(r[0].note).toContain('bare pad like Q8.');
    }
  });

  it('as-built path unchanged without removed set', () => {
    const g = graph();
    expect(findPath(g, '3.3V', '1.8V_VDDA').found).toBe(true);
  });
});

describe('power tree with excluded components', () => {
  it('stops at removed series part with terminator; downstream unpowered', () => {
    const g = graph();
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true, excludedComponentIds: new Set(['comp/Q8']),
    });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['3.3V']);
    expect(tree.removedTerminators).toHaveLength(1);
    expect(tree.removedTerminators![0].refDes).toBe('Q8');
    expect(tree.removedTerminators![0].downstreamNetNames).toContain('1.8V');
    expect(tree.note).toContain('WHAT-IF');
    expect(formatPowerTreeReport(tree)).toContain('~~Q8~~ Removed (what-if)');
  });

  it('decap/load counts decrement; copper metrics intact', () => {
    const g = graph();
    const base = buildPowerTreeFromRail(g, '3.3V', 4, { voltageRailsOnly: true });
    const rail = base.nodes.find((n) => n.netName === '1.8V')!;
    expect(rail.decapCount).toBe(2);
    expect(rail.loadComponents.map((l) => l.refDes)).toContain('U9');
    const whatIf = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      excludedComponentIds: new Set(['comp/C1', 'comp/U9']),
    });
    const wRail = whatIf.nodes.find((n) => n.netName === '1.8V')!;
    expect(wRail.decapCount).toBe(1);
    expect(wRail.decapTotal).toBe(2);
    expect(wRail.loadComponents.map((l) => l.refDes)).not.toContain('U9');
    expect(wRail.removedLoadComponents?.map((l) => l.refDes)).toContain('U9');
    expect(wRail.copperLengthMm).toBe(rail.copperLengthMm);
    expect(wRail.pinCount).toBe(rail.pinCount);
    expect(wRail.viaCount).toBe(rail.viaCount);
  });

  it('removed root component explicit; serializers redact terminators', () => {
    const g = graph();
    const root = buildPowerTreeFromRail(g, 'Q8', 4, {
      excludedComponentIds: new Set(['Q8']),
    });
    expect(root.found).toBe(false);
    expect(root.note).toContain('virtually removed');
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true, excludedComponentIds: new Set(['comp/Q8']),
    });
    const redactedReport = serializePowerTreeReport(g, tree, { redact: true });
    expect(redactedReport).not.toContain('Q8');
    expect(redactedReport).not.toContain('1.8V');
    const redactedJson = serializePowerTreeJson(g, tree, { redact: true });
    expect(redactedJson).not.toContain('"Q8"');
    expect(redactedJson).not.toContain('1.8V');
    expect(JSON.parse(redactedJson).removedTerminators).toHaveLength(1);
    const csv = serializePowerTreeCsv(g, tree, {});
    expect(csv).toContain('What-If Removed Terminators');
    expect(csv).toContain('Q8');
  });
});

describe('BOM export what-if banner', () => {
  const rows = [bom('Q8'), bom('L1')];
  it('CSV banner + status column only when removed', () => {
    expect(serializeBomCsv(rows, [])).not.toContain('WHAT-IF');
    const csv = serializeBomCsv(rows, [], new Set(['comp/Q8']));
    expect(csv).toContain('# WHAT-IF: 1 component(s) virtually removed (Q8)');
    expect(csv).toContain('What-If Status');
    expect(csv).toContain('Virtually removed (what-if)');
    // populate untouched
    expect(csv).toContain('YES');
  });
  it('Excel banner row + status column', () => {
    const xml = buildExcelSpreadsheetXml(rows, [], new Set(['Q8']));
    expect(xml).toContain('WHAT-IF: 1 component(s) virtually removed (Q8)');
    expect(xml).toContain('What-If Status');
    expect(buildExcelSpreadsheetXml(rows, [])).not.toContain('WHAT-IF');
  });
});

describe('route snapshot what-if banner', () => {
  const outcome = {
    result: {
      legs: [], renderedHops: 0, totalHops: 0, truncated: false,
    },
    steps: [], queriedCount: 0, resolvedCount: 0,
    denseNetNames: [], queryTruncatedCount: 0, errors: [],
  } as unknown as RouteOverlayOutcome;
  const model = (removedRefDes?: string[]) => buildRouteSnapshotModel({
    outcome, selectionKind: 'logical', title: '3.3V to 1.8V_VDDA',
    boardName: 'board', depthMode: 'xray',
    exportedAtIso: '2026-12-29T00:00:00.000Z', removedRefDes,
  });
  it('MD/PDF/PNG legend all carry banner; absent as-built', () => {
    const m = model(['Q8', 'L1']);
    expect(m.whatIfBanner).toContain('WHAT-IF: 2 component(s)');
    expect(serializeRouteSnapshotMarkdown(m, { includeImages: false }))
      .toContain('WHAT-IF: 2 component(s) virtually removed (Q8, L1)');
    const deck = buildRouteSnapshotPdfDeck(m, null);
    expect(JSON.stringify(deck.slides)).toContain('WHAT-IF: 2 component(s)');
    expect(planRouteSnapshotLegend(m, 1200).summaryText).toContain('WHAT-IF');
    const clean = model();
    expect(clean.whatIfBanner).toBeNull();
    expect(serializeRouteSnapshotMarkdown(clean, { includeImages: false }))
      .not.toContain('WHAT-IF');
  });
});

describe('redacted policy WHAT-IF exports', () => {
  const policy = {
    redacted: true, classification: 'PUBLIC',
    forbiddenTokens: ['Q8', 'L1', 'PN-Q8', 'PN-L1', 'SECRET_BOARD'],
  };
  const identity = { boardName: 'SECRET_BOARD', sourceSha256: null };
  it('BOM CSV banner/status scrub refDes but keep WHAT-IF marking', () => {
    const csv = serializeBomCsv([bom('Q8'), bom('L1')], [], new Set(['comp/Q8']));
    expect(csv).toContain('# WHAT-IF: 1 component(s) virtually removed (Q8)');
    const prepared = prepareTextExport(
      { format: 'csv', label: 'bom', policy, boardIdentity: identity }, csv,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).toContain('WHAT-IF: 1 component(s) virtually removed');
      expect(prepared.content).toContain('What-If Status');
      expect(prepared.content).toContain('Virtually removed (what-if)');
      expect(prepared.content).not.toContain('Q8');
      expect(prepared.content).not.toContain('L1');
      expect(prepared.content).not.toContain('PN-');
    }
    const xml = buildExcelSpreadsheetXml([bom('Q8')], [], new Set(['comp/Q8']));
    const preparedXml = prepareTextExport(
      { format: 'xml', label: 'bom', policy, boardIdentity: identity }, xml,
    );
    expect(preparedXml.ok).toBe(true);
    if (preparedXml.ok) {
      expect(preparedXml.content).toContain('WHAT-IF');
      expect(preparedXml.content).not.toContain('Q8');
    }
  });
  it('route snapshot MD banner scrubs; PDF withheld fail-closed', () => {
    const outcome = {
      result: { legs: [], renderedHops: 0, totalHops: 0, truncated: false },
      steps: [], queriedCount: 0, resolvedCount: 0,
      denseNetNames: [], queryTruncatedCount: 0, errors: [],
    } as unknown as RouteOverlayOutcome;
    const m = buildRouteSnapshotModel({
      outcome, selectionKind: 'logical', title: 'route',
      boardName: 'SECRET_BOARD', depthMode: 'xray',
      exportedAtIso: '2026-12-29T00:00:00.000Z', removedRefDes: ['Q8', 'L1'],
    });
    const md = serializeRouteSnapshotMarkdown(m, { includeImages: false });
    expect(md).toContain('WHAT-IF: 2 component(s) virtually removed (Q8, L1)');
    const prepared = prepareTextExport(
      { format: 'md', label: 'route-snapshot', policy, boardIdentity: identity }, md,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).toContain('WHAT-IF: 2 component(s) virtually removed');
      expect(prepared.content).not.toContain('Q8');
      expect(prepared.content).not.toContain('L1');
    }
    const deck = buildRouteSnapshotPdfDeck(m, null, { classification: 'PUBLIC' });
    expect(JSON.stringify(deck.slides)).toContain('WHAT-IF: 2 component(s)');
    const gate = prepareBinaryExport(
      { format: 'pdf', label: 'route-snapshot', policy, boardIdentity: identity },
      deckToPdf(deck),
    );
    expect(gate.ok).toBe(false);
  });
});
