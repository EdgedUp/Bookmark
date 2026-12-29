import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  effectiveRemovedIds, emptyReworkDnpSync, findActiveRemoveComponentMod,
  isActiveRemoveComponentMod, isReworkDnpSyncOn, isReworkSyncOnlyRemoved,
  promoteToReworkDnp,
  removeComponentModRefDes, resolveRemoveComponentModId,
  reworkDnpComponentIds, reworkDnpSyncForBoard,
} from '../plugins/rework/reworkDnpSync';
import { createDefaultReworkMod, type ReworkMod } from '../plugins/rework/reworkData';
import {
  emptyVirtualDepop, virtualDepopToggle, virtualDepopUndo, whatIfBanner,
} from '../plugins/bom/virtualDepop';
import { serializeBomCsv } from '../plugins/bom/bomExport';
import {
  buildConnectivity, buildPowerTreeFromRail, serializePowerTreeReport,
} from '../plugins/connectivity/connectivity';
import { findPath } from '../plugins/connectivity/connectivityPaths';
import {
  buildRouteSnapshotModel, serializeRouteSnapshotMarkdown,
} from '../plugins/connectivity/routeSnapshotExport';
import type { RouteOverlayOutcome } from '../plugins/connectivity/routeOverlayOrchestration';
import { prepareTextExport } from '../utils/exportGateway';

function bom(refDes: string, side = 'TOP'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: `PN-${refDes}`,
    packageName: '0805', side, mount: 'SMT', populate: 'YES',
    pinCount: 0, nets: [], attributes: {}, extras: {},
    matchedExternal: false,
  };
}
const rows = [bom('Q8'), bom('L1'), bom('C1', 'BOTTOM'), bom('U9')];

function removeMod(refDes: string, patch: Partial<ReworkMod> = {}): ReworkMod {
  const mod = createDefaultReworkMod(1, 'remove-component');
  mod.fromTarget = `comp/${refDes}`;
  mod.fromDisplayLabel = refDes;
  mod.fromTargetResolved = true;
  mod.toTarget = `comp/${refDes}`;
  mod.toDisplayLabel = refDes;
  mod.toTargetResolved = true;
  return { ...mod, ...patch };
}

describe('promote to Rework DNP', () => {
  it('creates a valid remove-component mod matching remove-part fields', () => {
    const result = promoteToReworkDnp([], {
      component: rows[2], // C1 on BOTTOM
      side: 'BOT',
      ptMm: { xMm: 12.34, yMm: -5.6 },
      resolved: true,
      bomRows: rows,
    });
    expect(result.created).toBe(true);
    expect(result.mods).toHaveLength(1);
    const mod = result.mod;
    expect(mod.kind).toBe('remove-component');
    expect(mod.visible).toBe(true);
    expect(mod.label).toMatch(/^REM/);
    expect(mod.side).toBe('BOT');
    expect(mod.fromTarget).toBe('comp/C1');
    expect(mod.fromDisplayLabel).toBe('C1');
    expect(mod.fromPt).toEqual({ xMm: 12.34, yMm: -5.6 });
    expect(mod.fromTargetResolved).toBe(true);
    expect(mod.toTarget).toBe('comp/C1');
    expect(mod.toDisplayLabel).toBe('C1');
    expect(mod.toPt).toEqual({ xMm: 12.34, yMm: -5.6 });
    expect(mod.toTargetResolved).toBe(true);
    expect(mod.notes).toContain('Remove / depopulate C1 (PN-C1)');
    expect(mod.notes).toContain('IPC-7711/7721 2.3.1');
    // Badge source: the promoted part is now "also in Rework".
    expect(reworkDnpComponentIds(result.mods, rows)).toEqual(new Set(['comp/C1']));
  });

  it('manual removal and undo stack are untouched by promotion', () => {
    let manual = emptyVirtualDepop('sha-a');
    manual = virtualDepopToggle(manual, 'comp/Q8');
    const undoBefore = manual.undoStack;
    const result = promoteToReworkDnp([], {
      component: rows[0], side: 'TOP',
      ptMm: { xMm: 1, yMm: 2 }, resolved: true, bomRows: rows,
    });
    expect(result.created).toBe(true);
    expect(manual.removedIds).toEqual(['comp/Q8']);
    expect(manual.undoStack).toBe(undoBefore);
    // Undo still restores the manual removal exactly as before.
    expect(virtualDepopUndo(manual).removedIds).toEqual([]);
    // row.populate never mutated.
    expect(rows[0].populate).toBe('YES');
  });

  it('dedupes active mods by component id and by refDes', () => {
    const existing = removeMod('Q8');
    const byId = promoteToReworkDnp([existing], {
      component: rows[0], side: 'TOP',
      ptMm: { xMm: 0, yMm: 0 }, resolved: true, bomRows: rows,
    });
    expect(byId.created).toBe(false);
    expect(byId.mod).toBe(existing);
    expect(byId.mods).toHaveLength(1);

    // Legacy/imported mod carrying only a refDes label still dedupes.
    const legacy = removeMod('Q8', {
      fromTarget: '', toTarget: '', fromDisplayLabel: 'q8',
      toDisplayLabel: undefined,
    });
    expect(findActiveRemoveComponentMod([legacy], rows[0], rows)).toBe(legacy);
    const byRefDes = promoteToReworkDnp([legacy], {
      component: rows[0], side: 'TOP',
      ptMm: { xMm: 0, yMm: 0 }, resolved: false, bomRows: rows,
    });
    expect(byRefDes.created).toBe(false);
    expect(byRefDes.mods).toHaveLength(1);
  });

  it('hidden or non-remove mods neither dedupe nor depopulate', () => {
    const hidden = removeMod('Q8', { visible: false });
    const wire = createDefaultReworkMod(2, 'white-wire');
    wire.fromTarget = 'comp/Q8';
    wire.fromDisplayLabel = 'Q8';
    expect(isActiveRemoveComponentMod(hidden)).toBe(false);
    expect(reworkDnpComponentIds([hidden, wire], rows)).toEqual(new Set());
    const result = promoteToReworkDnp([hidden, wire], {
      component: rows[0], side: 'TOP',
      ptMm: { xMm: 0, yMm: 0 }, resolved: true, bomRows: rows,
    });
    expect(result.created).toBe(true);
    expect(result.mods).toHaveLength(3);
  });

  it('resolves ids via target, refDes label, and pin label; junk is null', () => {
    expect(resolveRemoveComponentModId(removeMod('L1'), rows)).toBe('comp/L1');
    expect(resolveRemoveComponentModId(
      removeMod('L1', { fromTarget: 'L1', toTarget: '' }), rows,
    )).toBe('comp/L1');
    const pinLabel = removeMod('L1', {
      fromTarget: '', toTarget: '', fromDisplayLabel: 'L1.2',
      toDisplayLabel: undefined,
    });
    expect(removeComponentModRefDes(pinLabel)).toBe('L1');
    expect(resolveRemoveComponentModId(pinLabel, rows)).toBe('comp/L1');
    const foreign = removeMod('ZZ9');
    expect(resolveRemoveComponentModId(foreign, rows)).toBeNull();
    expect(reworkDnpComponentIds([foreign], rows)).toEqual(new Set());
  });
});

describe('DNP sync toggle + effective set', () => {
  const manual = new Set(['comp/C1']);
  const rework = new Set(['comp/Q8', 'comp/C1']);

  it('defaults OFF; OFF is manual-only, ON is the union', () => {
    const sync = emptyReworkDnpSync('sha-a');
    expect(sync.on).toBe(false);
    expect(isReworkDnpSyncOn(sync, 'sha-a')).toBe(false);
    expect(effectiveRemovedIds(manual, rework, false)).toBe(manual);
    expect(effectiveRemovedIds(manual, rework, true))
      .toEqual(new Set(['comp/C1', 'comp/Q8']));
  });

  it('OFF restores rework-only parts; manual stays', () => {
    const on = effectiveRemovedIds(manual, rework, true);
    expect(on.has('comp/Q8')).toBe(true);
    const off = effectiveRemovedIds(manual, rework, false);
    expect(off.has('comp/Q8')).toBe(false);
    expect(off.has('comp/C1')).toBe(true);
  });

  it('overlap: both sources must clear, in both directions', () => {
    // Manual + rework, sync OFF: still removed (manual).
    expect(effectiveRemovedIds(
      new Set(['comp/Q8']), new Set(['comp/Q8']), false,
    ).has('comp/Q8')).toBe(true);
    // Restore manual while sync ON: still removed until sync OFF.
    expect(effectiveRemovedIds(
      new Set<string>(), new Set(['comp/Q8']), true,
    ).has('comp/Q8')).toBe(true);
    expect(effectiveRemovedIds(
      new Set<string>(), new Set(['comp/Q8']), false,
    ).has('comp/Q8')).toBe(false);
    // Undo of the manual removal while sync ON behaves the same.
    let state = virtualDepopToggle(emptyVirtualDepop('sha-a'), 'comp/Q8');
    state = virtualDepopUndo(state);
    expect(effectiveRemovedIds(
      new Set(state.removedIds), new Set(['comp/Q8']), true,
    ).has('comp/Q8')).toBe(true);
  });

  it('sync-only detection drives context menu (no manual toggle)', () => {
    const on = effectiveRemovedIds(manual, rework, true);
    // Q8 hidden solely via sync; C1 manual (+rework overlap).
    expect(isReworkSyncOnlyRemoved('comp/Q8', manual, on)).toBe(true);
    expect(isReworkSyncOnlyRemoved('comp/C1', manual, on)).toBe(false);
    expect(isReworkSyncOnlyRemoved('comp/U9', manual, on)).toBe(false);
    // Sync OFF: Q8 no longer effective, manual C1 unchanged.
    const off = effectiveRemovedIds(manual, rework, false);
    expect(isReworkSyncOnlyRemoved('comp/Q8', manual, off)).toBe(false);
    expect(isReworkSyncOnlyRemoved('comp/C1', manual, off)).toBe(false);
  });

  it('board swap resets toggle OFF with no stale ids', () => {
    const on = { boardKey: 'sha-a', on: true };
    expect(isReworkDnpSyncOn(on, 'sha-b')).toBe(false);
    const swapped = reworkDnpSyncForBoard(on, 'sha-b');
    expect(swapped).toEqual({ boardKey: 'sha-b', on: false });
    expect(reworkDnpSyncForBoard(on, 'sha-a')).toBe(on);
    // Even if the old board's rework ids linger, OFF keeps them out.
    expect(effectiveRemovedIds(
      new Set<string>(), new Set(['comp/Q8']), isReworkDnpSyncOn(swapped, 'sha-b'),
    )).toEqual(new Set());
  });
});

describe('effective set drives path/power/banners', () => {
  function pin(refDes: string, number: string, netName: string | null): PinSummary {
    return {
      id: `pin/${refDes}.${number}`, number, name: '',
      componentId: `comp/${refDes}`, refDes,
      netId: netName ? `net/${netName}` : null, netName,
    };
  }
  const net = (name: string): NetSummary => ({ id: `net/${name}`, name, pinCount: 0 });
  const graph = buildConnectivity({
    nets: ['3.3V', '1.8V', '1.8V_VDDA', 'GND'].map(net),
    pins: [
      pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
      pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
      pin('C1', '1', '1.8V'), pin('C1', '2', 'GND'),
      ...Array.from({ length: 24 }, (_, i) => pin('U9', String(i + 1), i === 0 ? '1.8V' : null)),
    ],
    bomRows: rows,
    ipcGeometry: null, rawXml: null,
  });
  // Q8 removed only via an active rework mod; nothing manual.
  const reworkIds = reworkDnpComponentIds([removeMod('Q8')], rows);
  const effectiveOn = effectiveRemovedIds(new Set(), reworkIds, true);
  const effectiveOff = effectiveRemovedIds(new Set(), reworkIds, false);

  it('pathfinding banned only while sync ON', () => {
    expect(findPath(graph, '3.3V', '1.8V_VDDA', {
      removedComponentIds: effectiveOff,
    }).found).toBe(true);
    const broken = findPath(graph, '3.3V', '1.8V_VDDA', {
      removedComponentIds: effectiveOn,
    });
    expect(broken.found).toBe(false);
    expect(broken.note).toContain('virtually removed');
  });

  it('power tree terminator + WHAT-IF note only while sync ON', () => {
    const treeOff = buildPowerTreeFromRail(graph, '3.3V', 4, {
      voltageRailsOnly: true, excludedComponentIds: effectiveOff,
    });
    expect(treeOff.removedTerminators ?? []).toHaveLength(0);
    const treeOn = buildPowerTreeFromRail(graph, '3.3V', 4, {
      voltageRailsOnly: true, excludedComponentIds: effectiveOn,
    });
    expect(treeOn.nodes.map((n) => n.netName)).toEqual(['3.3V']);
    expect(treeOn.removedTerminators).toHaveLength(1);
    expect(treeOn.removedTerminators![0].refDes).toBe('Q8');
    expect(treeOn.note).toContain('WHAT-IF');
    const redacted = serializePowerTreeReport(graph, treeOn, { redact: true });
    expect(redacted).not.toContain('Q8');
    expect(redacted).not.toContain('1.8V');
  });

  it('BOM + route snapshot banners carry the synced removal, redacted', () => {
    const refDesOn = rows.filter((r) => effectiveOn.has(r.id)).map((r) => r.refDes);
    expect(whatIfBanner(refDesOn)).toContain('WHAT-IF: 1 component(s)');
    const csv = serializeBomCsv(rows, [], effectiveOn);
    expect(csv).toContain('# WHAT-IF: 1 component(s) virtually removed (Q8)');
    expect(serializeBomCsv(rows, [], effectiveOff)).not.toContain('WHAT-IF');

    const outcome = {
      result: { legs: [], renderedHops: 0, totalHops: 0, truncated: false },
      steps: [], queriedCount: 0, resolvedCount: 0,
      denseNetNames: [], queryTruncatedCount: 0, errors: [],
    } as unknown as RouteOverlayOutcome;
    const model = buildRouteSnapshotModel({
      outcome, selectionKind: 'logical', title: '3.3V to 1.8V_VDDA',
      boardName: 'board', depthMode: 'xray',
      exportedAtIso: '2026-12-29T00:00:00.000Z', removedRefDes: refDesOn,
    });
    expect(serializeRouteSnapshotMarkdown(model, { includeImages: false }))
      .toContain('WHAT-IF: 1 component(s) virtually removed (Q8)');

    const prepared = prepareTextExport(
      {
        format: 'csv', label: 'bom',
        policy: {
          redacted: true, classification: 'PUBLIC',
          forbiddenTokens: ['Q8', 'PN-Q8'],
        },
        boardIdentity: { boardName: 'board', sourceSha256: null },
      },
      csv,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).toContain('WHAT-IF: 1 component(s) virtually removed');
      expect(prepared.content).not.toContain('Q8');
    }
  });
});
