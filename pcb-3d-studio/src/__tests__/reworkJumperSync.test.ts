import { describe, expect, it } from 'vitest';
import { Color as ThreeColor } from 'three';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  createDefaultReworkMod, type ReworkMod,
} from '../plugins/rework/reworkData';
import {
  emptyReworkJumperSync, isEligibleJumperMod, isReworkJumperSyncOn,
  resolveVirtualJumpers, reworkJumperSyncForBoard,
  type VirtualJumper,
} from '../plugins/rework/reworkJumperSync';
import { whatIfBanner } from '../plugins/bom/virtualDepop';
import { serializeBomCsv, buildExcelSpreadsheetXml } from '../plugins/bom/bomExport';
import {
  buildConnectivity, buildPowerTreeFromRail, formatPowerTreeReport,
  serializePowerTreeCsv, serializePowerTreeJson, serializePowerTreeReport,
  type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  findPath, findPowerRailPaths, formatPathReport,
  VIRTUAL_JUMPER_HOP_PENALTY,
} from '../plugins/connectivity/connectivityPaths';
import {
  buildLogicalRouteOverlay, buildPowerTreeRouteOverlay,
} from '../plugins/connectivity/routeOverlayBuilder';
import { deriveRouteSteps } from '../plugins/connectivity/routeOverlayOrchestration';
import {
  buildRouteOverlayData, buildCopperPathOverlayMesh,
  copperPathOverlayColorRanges, copperPathOverlayPickSegments,
  ROUTE_OVERLAY_JUMPER_COLOR,
} from '../plugins/signals/CopperPathOverlay';
import {
  buildRouteSnapshotModel, buildRouteSnapshotPdfDeck,
  planRouteSnapshotLegend, redactRouteSnapshotJumperLabels,
  routeSnapshotLegendItems,
  serializeRouteSnapshotMarkdown,
} from '../plugins/connectivity/routeSnapshotExport';
import type { RouteOverlayOutcome } from '../plugins/connectivity/routeOverlayOrchestration';
import { prepareBinaryExport, prepareTextExport } from '../utils/exportGateway';
import { deckToPdf } from '../plugins/presentation/exporters';

function bom(refDes: string): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: `PN-${refDes}`,
    packageName: '0805', side: 'TOP', mount: 'SMT', populate: 'YES',
    pinCount: 0, nets: [], attributes: {}, extras: {},
    matchedExternal: false,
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

function graphOf(pins: PinSummary[], refs: string[]): ConnectivityGraph {
  const nets = [...new Set(pins.map((p) => p.netName).filter(Boolean))] as string[];
  return buildConnectivity({
    nets: nets.map(net), pins, bomRows: refs.map(bom),
    ipcGeometry: null, rawXml: null,
  });
}

/** 3.3V -> Q8 -> 1.8V -> L1 -> 1.8V_VDDA (mirrors virtualDepop fixture). */
function powerGraph(): ConnectivityGraph {
  return graphOf([
    pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
    pin('C1', '1', '1.8V'), pin('C1', '2', 'GND'),
    pin('R178', '1', '1.8V_VDDA'), pin('R178', '2', 'OUT_1V'),
  ], ['Q8', 'L1', 'C1', 'R178']);
}

function wireMod(patch: Partial<ReworkMod> = {}): ReworkMod {
  const mod = createDefaultReworkMod(1, 'white-wire');
  mod.label = 'W1';
  mod.fromTarget = 'pin/Q8.3';
  mod.fromDisplayLabel = 'Q8.3';
  mod.fromTargetResolved = true;
  mod.toTarget = 'pin/L1.1';
  mod.toDisplayLabel = 'L1.1';
  mod.toTargetResolved = true;
  return { ...mod, ...patch };
}

const jumper = (
  label: string, fromPinId: string, toPinId: string,
): VirtualJumper => ({ id: label, label, fromPinId, toPinId, estimated: true });

describe('jumper resolver', () => {
  const g = powerGraph();
  const index = { pins: g.pins, pinById: g.pinById };

  it('exact pin ids resolve estimated pin-to-pin', () => {
    const r = resolveVirtualJumpers([wireMod()], index);
    expect(r.jumpers).toEqual([{
      id: expect.any(String), label: 'W1',
      fromPinId: 'pin/Q8.3', toPinId: 'pin/L1.1', estimated: true,
    }]);
    expect(r.diagnostics[0].status).toBe('resolved');
    expect(r.diagnostics[0].message).toContain('Q8.3 → L1.1 (estimated)');
  });

  it('feat/ pad target resolves via exact unambiguous RefDes.Pin label', () => {
    const r = resolveVirtualJumpers([wireMod({
      fromTarget: 'feat/top_pads_1/4392', fromDisplayLabel: 'Q8.3',
    })], index);
    expect(r.jumpers[0]?.fromPinId).toBe('pin/Q8.3');
    // Bare label on a pad target: nearest-pin lookup found nothing.
    const bare = resolveVirtualJumpers([wireMod({
      fromTarget: 'feat/top_pads_1/4392', fromDisplayLabel: 'Q8',
    })], index);
    expect(bare.jumpers).toHaveLength(0);
    expect(bare.diagnostics[0].message).toContain('component-only target skipped');
    // Unknown label.
    const unknown = resolveVirtualJumpers([wireMod({
      fromTarget: 'feat/top_pads_1/4392', fromDisplayLabel: 'Q99.1',
    })], index);
    expect(unknown.jumpers).toHaveLength(0);
    expect(unknown.diagnostics[0].message).toContain('not found');
  });

  it('ambiguous RefDes.Pin key is skipped, never guessed', () => {
    const pins = [
      { id: 'pin/U1.1', refDes: 'U1', number: '1', componentId: 'comp/U1' },
      { id: 'pin/U1.1@NETB', refDes: 'U1', number: '1', componentId: 'comp/U1' },
      { id: 'pin/L1.1', refDes: 'L1', number: '1', componentId: 'comp/L1' },
    ];
    const r = resolveVirtualJumpers([wireMod({
      fromTarget: 'feat/top_pads_1/1', fromDisplayLabel: 'U1.1',
    })], { pins });
    expect(r.jumpers).toHaveLength(0);
    expect(r.diagnostics[0].message).toContain('ambiguous');
  });

  it('bare component-only targets skipped (deadbug wording for wire-and-deadbug)', () => {
    const white = resolveVirtualJumpers([wireMod({
      fromTarget: 'comp/Q8', fromDisplayLabel: 'Q8',
    })], index);
    expect(white.jumpers).toHaveLength(0);
    expect(white.diagnostics[0].message)
      .toContain('component-only target skipped — pick an exact pad');
    const deadbug = resolveVirtualJumpers([wireMod({
      kind: 'wire-and-deadbug', fromTarget: 'comp/Q8', fromDisplayLabel: 'Q8',
    })], index);
    expect(deadbug.diagnostics[0].message)
      .toContain('deadbug/component-only target skipped — pick an exact pad');
  });

  it('unresolved, typed, via, missing and same-pin ends are skipped', () => {
    const cases: Array<[Partial<ReworkMod>, string]> = [
      [{ fromTargetResolved: false }, 'unresolved'],
      [{ toTarget: 'Q8.1', toDisplayLabel: undefined }, 'not an exact pin id'],
      [{ fromTarget: 'via/123', fromDisplayLabel: 'Q8.3' }, 'via/hole target skipped'],
      [{ fromTarget: '', fromDisplayLabel: undefined }, 'no target'],
      [{ toTarget: 'pin/Q8.3', toDisplayLabel: 'Q8.3' }, 'same pin'],
    ];
    for (const [patch, needle] of cases) {
      const r = resolveVirtualJumpers([wireMod(patch)], index);
      expect(r.jumpers, needle).toHaveLength(0);
      expect(r.diagnostics[0].status).toBe('skipped');
      expect(r.diagnostics[0].message).toContain(needle);
    }
  });

  it('lifted-lead either end modeled on lead side; pad modes + legacy accepted', () => {
    for (const patch of [
      { fromTerminationMode: 'lifted-lead' as const },
      { toTerminationMode: 'lifted-lead' as const },
    ]) {
      const r = resolveVirtualJumpers([wireMod(patch)], index);
      expect(r.jumpers).toHaveLength(1);
      expect(r.liftedLeads).toHaveLength(1);
      expect(r.diagnostics[0].message).toContain('lifted lead modeled');
    }
    for (const mode of ['pad-with-lead', 'pad-lead-lifted', 'lifted-lead-and-pad'] as const) {
      const r = resolveVirtualJumpers([wireMod({
        fromTerminationMode: mode, toTerminationMode: mode,
      })], index);
      expect(r.jumpers, mode).toHaveLength(1);
    }
    // Legacy/imported: resolved flags + termination undefined.
    const legacy = resolveVirtualJumpers([wireMod({
      fromTargetResolved: undefined, toTargetResolved: undefined,
    })], index);
    expect(legacy.jumpers).toHaveLength(1);
  });

  it('eligibility: visible wire kinds only; wire-and-deadbug wire leg note', () => {
    expect(isEligibleJumperMod(wireMod())).toBe(true);
    expect(isEligibleJumperMod(wireMod({ kind: 'wire-and-deadbug' }))).toBe(true);
    expect(isEligibleJumperMod(wireMod({ kind: 'deadbug' }))).toBe(false);
    expect(isEligibleJumperMod(wireMod({ kind: 'remove-component' }))).toBe(false);
    expect(isEligibleJumperMod(wireMod({ visible: false }))).toBe(false);
    const r = resolveVirtualJumpers([
      wireMod({ kind: 'deadbug' }),
      wireMod({ visible: false }),
      wireMod({ kind: 'wire-and-deadbug' }),
    ], index);
    expect(r.jumpers).toHaveLength(1);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0].message)
      .toContain('wire leg only — deadbug component not modeled');
  });

  it('cutTraceRequired bridges with NOT-severed diagnostic', () => {
    const r = resolveVirtualJumpers([wireMod({ cutTraceRequired: true })], index);
    expect(r.jumpers[0].cutTraceRequired).toBe(true);
    expect(r.diagnostics[0].message)
      .toContain('trace cut required but NOT severed');
  });

  it('toggle helpers: default OFF, board swap resets', () => {
    let s = emptyReworkJumperSync('sha-a');
    expect(isReworkJumperSyncOn(s, 'sha-a')).toBe(false);
    s = { boardKey: 'sha-a', on: true };
    expect(isReworkJumperSyncOn(s, 'sha-a')).toBe(true);
    expect(isReworkJumperSyncOn(s, 'sha-b')).toBe(false);
    expect(reworkJumperSyncForBoard(s, 'sha-a')).toBe(s);
    expect(reworkJumperSyncForBoard(s, 'sha-b'))
      .toEqual({ boardKey: 'sha-b', on: false });
  });
});

describe('findPath with virtual jumpers', () => {
  it('penalty constant sits between physical hop and rail shortcut', () => {
    expect(VIRTUAL_JUMPER_HOP_PENALTY).toBe(25);
    expect(VIRTUAL_JUMPER_HOP_PENALTY).toBeGreaterThan(4);
    expect(VIRTUAL_JUMPER_HOP_PENALTY).toBeLessThan(50);
    expect(VIRTUAL_JUMPER_HOP_PENALTY).toBeLessThan(120);
  });

  it('jumper-only path: cost 25, estimated, no copper/vias invented', () => {
    const g = graphOf([
      pin('U1', '1', 'SIG_A'), pin('U2', '1', 'SIG_B'),
    ], ['U1', 'U2']);
    const r = findPath(g, 'U1.1', 'U2.1', {
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/U2.1')],
    });
    expect(r.found).toBe(true);
    expect(r.cost).toBe(VIRTUAL_JUMPER_HOP_PENALTY);
    expect(r.virtualJumperLabels).toEqual(['W1']);
    expect(r.steps[1].via).toBe('virtual-jumper');
    expect(r.steps[1].confidence).toBe('estimated');
    expect(r.steps[1].jumperLabel).toBe('W1');
    expect(r.physical.estimated).toBe(true);
    expect(r.physical.copperLengthMm).toBe(0);
    expect(r.physical.viaCount).toBe(0);
    expect(r.note).toContain('what-if jumper');
    expect(formatPathReport(r, 'U1.1', 'U2.1')).toContain('W1 (estimated)');
    // Bidirectional.
    expect(findPath(g, 'U2.1', 'U1.1', {
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/U2.1')],
    }).found).toBe(true);
    // Without the jumper: no path (as-built unchanged).
    expect(findPath(g, 'U1.1', 'U2.1').found).toBe(false);
  });

  it('physical series path beats jumper; jumper beats rail shortcut and IC hop', () => {
    // Physical: SIG_A -R1- SIG_B.
    const phys = graphOf([
      pin('U1', '1', 'SIG_A'), pin('R1', '1', 'SIG_A'), pin('R1', '2', 'SIG_B'),
      pin('U2', '1', 'SIG_B'),
    ], ['U1', 'R1', 'U2']);
    const withJumper = findPath(phys, 'U1.1', 'U2.1', {
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/U2.1')],
    });
    expect(withJumper.found).toBe(true);
    expect(withJumper.virtualJumperLabels).toEqual([]);
    expect(withJumper.cost).toBeLessThan(VIRTUAL_JUMPER_HOP_PENALTY);

    // Rail shortcut: SIG_A -R1- 5V -R2- SIG_B with avoidPowerGround.
    const rail = graphOf([
      pin('U1', '1', 'SIG_A'), pin('R1', '1', 'SIG_A'), pin('R1', '2', '5V'),
      pin('R2', '1', '5V'), pin('R2', '2', 'SIG_B'), pin('U2', '1', 'SIG_B'),
    ], ['U1', 'R1', 'R2', 'U2']);
    const railPath = findPath(rail, 'U1.1', 'U2.1', {
      avoidPowerGround: true,
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/U2.1')],
    });
    expect(railPath.virtualJumperLabels).toEqual(['W1']);
    expect(railPath.shortcutNets).toEqual([]);

    // Multi-pin IC internal hop (120) loses to the jumper.
    const icPins = [
      pin('U1', '1', 'SIG_A'), pin('U2', '1', 'SIG_B'),
      pin('U16', '1', 'SIG_A'), pin('U16', '2', 'SIG_B'),
      ...Array.from({ length: 8 }, (_, i) => pin('U16', String(i + 3), null)),
    ];
    const ic = graphOf(icPins, ['U1', 'U2', 'U16']);
    const icPath = findPath(ic, 'U1.1', 'U2.1', {
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/U2.1')],
    });
    expect(icPath.virtualJumperLabels).toEqual(['W1']);
    expect(icPath.multiPinIcComponents).toEqual([]);
    const icOnly = findPath(ic, 'U1.1', 'U2.1');
    expect(icOnly.multiPinIcComponents).toEqual(['U16']);
    expect(icOnly.cost).toBeGreaterThan(120);
  });

  it('removed Q8/R178: bare-pad jumper bridges, internal hops stay banned', () => {
    const g = powerGraph();
    const removed = new Set(['comp/Q8', 'comp/R178']);
    expect(findPath(g, '3.3V', 'OUT_1V', { removedComponentIds: removed }).found)
      .toBe(false);
    const r = findPath(g, '3.3V', 'OUT_1V', {
      removedComponentIds: removed,
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/R178.2')],
    });
    expect(r.found).toBe(true);
    expect(r.virtualJumperLabels).toEqual(['W1']);
    const compLabels = r.steps.filter((s) => s.kind === 'component')
      .map((s) => s.label);
    expect(compLabels).not.toContain('Q8');
    expect(compLabels).not.toContain('R178');
  });

  it('jumper cycles terminate without repeated pins', () => {
    const g = graphOf([
      pin('U1', '1', 'A'), pin('U2', '1', 'B'), pin('U3', '1', 'C'),
    ], ['U1', 'U2', 'U3']);
    const r = findPath(g, 'U1.1', 'U3.1', {
      virtualJumpers: [
        jumper('W1', 'pin/U1.1', 'pin/U2.1'),
        jumper('W2', 'pin/U2.1', 'pin/U3.1'),
        jumper('W3', 'pin/U3.1', 'pin/U1.1'),
        jumper('W4', 'pin/U2.1', 'pin/U1.1'),
      ],
    });
    expect(r.found).toBe(true);
    const pinLabels = r.steps.filter((s) => s.kind === 'pin').map((s) => s.label);
    expect(new Set(pinLabels).size).toBe(pinLabels.length);
  });

  it('physical metrics come from nets only, unchanged by jumper', () => {
    const g = powerGraph();
    for (const n of g.nets) { n.traceLengthMm = 10; n.viaCount = 2; }
    const r = findPath(g, '3.3V', '1.8V_VDDA', {
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    expect(r.found).toBe(true);
    // Nets traversed: 3.3V + 1.8V_VDDA at 10mm/2 vias each (the
    // jumper lands on L1.1; 1.8V copper is not traversed).
    expect(r.physical.copperLengthMm).toBe(20);
    expect(r.physical.viaCount).toBe(4);
    expect(r.physical.estimated).toBe(true);
  });

  it('findPowerRailPaths passes jumpers + removed through', () => {
    const g = powerGraph();
    const paths = findPowerRailPaths(g, '3.3V', '1.8V_VDDA', 3, {
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    expect(paths[0].found).toBe(true);
    expect(paths[0].virtualJumperLabels).toEqual(['W1']);
  });
});

describe('power tree with virtual jumpers', () => {
  function splitGraph(): ConnectivityGraph {
    const g = graphOf([
      pin('J1', '1', 'VIN_5V'), pin('L1', '1', 'VIN_5V'), pin('L1', '2', 'SPLIT_3V3'),
      pin('TP1', '1', 'SPLIT_3V3'),
      pin('R9', '1', '1.8V'), pin('R9', '2', '1.1V'),
      pin('C1', '1', '1.8V'), pin('C1', '2', 'GND'),
    ], ['J1', 'L1', 'TP1', 'R9', 'C1']);
    for (const n of g.nets) n.physicalIslands = 1;
    const split = g.nets.find((n) => n.name === 'SPLIT_3V3')!;
    split.physicalIslands = 2;
    split.copperIslands = [
      {
        index: 1, featureCount: 2, layers: ['F.Cu'],
        bboxMm: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        featureCounts: { trace: 1, pad: 1, hole: 0, polygon: 0 },
        features: [{ type: 'pad', index: 0, layers: ['F.Cu'], x: 0, y: 0, refDes: 'L1', pin: '2' }],
      },
      {
        index: 2, featureCount: 1, layers: ['F.Cu'],
        bboxMm: { minX: 5, minY: 5, maxX: 6, maxY: 6 },
        featureCounts: { trace: 0, pad: 1, hole: 0, polygon: 0 },
        features: [{ type: 'pad', index: 1, layers: ['F.Cu'], x: 5, y: 5, refDes: 'TP1', pin: '1' }],
      },
    ];
    split.copperIslandsTotal = 2;
    split.copperIslandsTruncated = 0;
    return g;
  }

  it('split island: jumper on unreached island does not leak', () => {
    const g = splitGraph();
    const tree = buildPowerTreeFromRail(g, 'VIN_5V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [jumper('W1', 'pin/TP1.1', 'pin/R9.1')],
    });
    expect(tree.nodes.map((n) => n.netName)).toContain('SPLIT_3V3');
    expect(tree.nodes.map((n) => n.netName)).not.toContain('1.8V');
  });

  it('jumper from reached island feeds rail estimated; downstream propagates', () => {
    const g = splitGraph();
    const tree = buildPowerTreeFromRail(g, 'VIN_5V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [jumper('W1', 'pin/L1.2', 'pin/R9.1')],
    });
    const rail = tree.nodes.find((n) => n.netName === '1.8V')!;
    expect(rail.estimated).toBe(true);
    expect(rail.viaJumperLabel).toBe('W1');
    const downstream = tree.nodes.find((n) => n.netName === '1.1V')!;
    expect(downstream.estimated).toBe(true);
    const edge = tree.edges.find((e) => e.toNetId === rail.netId)!;
    expect(edge.viaJumperLabel).toBe('W1');
    expect(edge.viaJumperFromPinKey).toBe('L1.2');
    expect(edge.viaJumperToPinKey).toBe('R9.1');
    expect(edge.estimated).toBe(true);
    expect(formatPowerTreeReport(tree)).toContain('W1 (white-wire what-if jumper, estimated)');
    expect(tree.note).toContain('WHAT-IF: white-wire jumper(s) assumed');
    // As-built tree unchanged without jumpers.
    const base = buildPowerTreeFromRail(g, 'VIN_5V', 4, { voltageRailsOnly: true });
    expect(base.nodes.map((n) => n.netName)).not.toContain('1.8V');
    expect(base.nodes.every((n) => !n.estimated)).toBe(true);
  });

  it('same-net island bridge energizes second island estimated', () => {
    const g = splitGraph();
    const tree = buildPowerTreeFromRail(g, 'VIN_5V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [
        jumper('W1', 'pin/L1.2', 'pin/TP1.1'),
        jumper('W2', 'pin/TP1.1', 'pin/R9.1'),
      ],
    });
    const rail = tree.nodes.find((n) => n.netName === '1.8V');
    expect(rail?.estimated).toBe(true);
    expect(rail?.viaJumperLabel).toBe('W2');
  });

  it('unknown island membership: estimated + island-unknown caveat', () => {
    const g = powerGraph(); // physicalIslands null everywhere
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      excludedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    const rail = tree.nodes.find((n) => n.netName === '1.8V_VDDA')!;
    expect(rail.estimated).toBe(true);
    expect(rail.islandUnknown).toBe(true);
    expect(tree.note).toContain('island-unknown caveat');
    expect(formatPowerTreeReport(tree)).toContain('island unknown');
  });

  it('collapsed chain with two jumpers keeps every jumper leg', () => {
    const g = graphOf([
      pin('TP1', '1', '3.3V'), pin('TP2', '1', 'MID_A'),
      pin('TP3', '1', 'MID_A'), pin('TP4', '1', 'MID_B'),
      pin('L1', '1', 'MID_B'), pin('L1', '2', '1.8V'),
    ], ['TP1', 'TP2', 'TP3', 'TP4', 'L1']);
    for (const n of g.nets) n.physicalIslands = 1;
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [
        jumper('W1', 'pin/TP1.1', 'pin/TP2.1'),
        jumper('W2', 'pin/TP3.1', 'pin/TP4.1'),
      ],
    });
    const edge = tree.edges.find((e) => e.toNetId === 'net/1.8V')!;
    expect(edge.viaJumperLabel).toBe('W1');
    expect(edge.viaJumperLabels).toEqual(['W1', 'W2']);
    expect(edge.viaJumpers).toEqual([
      { label: 'W1', fromPinKey: 'TP1.1', toPinKey: 'TP2.1' },
      { label: 'W2', fromPinKey: 'TP3.1', toPinKey: 'TP4.1' },
    ]);
    const report = formatPowerTreeReport(tree);
    expect(report).toContain('W1 (white-wire what-if jumper, estimated)');
    expect(report).toContain('W2 (white-wire what-if jumper, estimated)');
    const overlay = buildPowerTreeRouteOverlay(g, tree, new Map());
    expect(overlay.legs.filter((l) => l.kind === 'virtual-jumper')
      .map((l) => l.jumperLabel)).toEqual(['W1', 'W2']);
    const json = JSON.parse(serializePowerTreeJson(g, tree, { redact: true }));
    const redactedEdge = json.edges.find(
      (e: { viaJumperLabels: string[] }) => e.viaJumperLabels.length > 0,
    );
    expect(redactedEdge.viaJumperLabels).toEqual(['what-if jumper', 'what-if jumper']);
    expect(redactedEdge.viaJumpers).toEqual([
      { label: 'what-if jumper', fromPinKey: 'REDACTED', toPinKey: 'REDACTED' },
      { label: 'what-if jumper', fromPinKey: 'REDACTED', toPinKey: 'REDACTED' },
    ]);
    expect(serializePowerTreeCsv(g, tree, {})).toContain('W1>W2');
    expect(serializePowerTreeCsv(g, tree, { redact: true }))
      .toContain('what-if jumper>what-if jumper');
  });

  it('proven arrival clears estimated jumper/island provenance', () => {
    const g = graphOf([
      pin('TP1', '1', '3.3V'), pin('TP2', '1', '1.8V'),
      pin('L1', '1', '3.3V'), pin('L1', '2', 'MID_A'),
      pin('R9', '1', 'MID_A'), pin('R9', '2', '1.8V'),
    ], ['TP1', 'TP2', 'L1', 'R9']);
    for (const n of g.nets) n.physicalIslands = 1;
    // 1.8V split: proven exit pin R9.2 is island-known, jumper exit
    // TP2.1 is not — jumper arrival is estimated + island-unknown,
    // collapsed L1 -> MID_A -> R9 proven chain arrives later.
    const railNet = g.nets.find((n) => n.name === '1.8V')!;
    railNet.physicalIslands = 2;
    railNet.copperIslands = [{
      index: 1, featureCount: 1, layers: ['F.Cu'],
      bboxMm: { minX: 0, minY: 0, maxX: 1, maxY: 1 },
      featureCounts: { trace: 0, pad: 1, hole: 0, polygon: 0 },
      features: [{ type: 'pad', index: 0, layers: ['F.Cu'], x: 0, y: 0, refDes: 'R9', pin: '2' }],
    }];
    railNet.copperIslandsTotal = 2;
    railNet.copperIslandsTruncated = 1;
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [jumper('W1', 'pin/TP1.1', 'pin/TP2.1')],
    });
    const rail = tree.nodes.find((n) => n.netName === '1.8V')!;
    expect(rail.estimated).toBe(false);
    expect(rail.viaJumperLabel).toBeNull();
    expect(rail.islandUnknown).toBe(false);
  });

  it('jumper cycle terminates; node metrics unchanged', () => {
    const g = splitGraph();
    const base = buildPowerTreeFromRail(g, 'VIN_5V', 4, { voltageRailsOnly: true });
    const tree = buildPowerTreeFromRail(g, 'VIN_5V', 4, {
      voltageRailsOnly: true,
      virtualJumpers: [
        jumper('W1', 'pin/L1.2', 'pin/R9.1'),
        jumper('W2', 'pin/R9.2', 'pin/L1.1'),
        jumper('W3', 'pin/R9.1', 'pin/L1.2'),
      ],
    });
    const names = tree.nodes.map((n) => n.netName);
    expect(new Set(names).size).toBe(names.length);
    const splitBase = base.nodes.find((n) => n.netName === 'SPLIT_3V3')!;
    const splitTree = tree.nodes.find((n) => n.netName === 'SPLIT_3V3')!;
    expect(splitTree.copperLengthMm).toBe(splitBase.copperLengthMm);
    expect(splitTree.viaCount).toBe(splitBase.viaCount);
    expect(splitTree.pinCount).toBe(splitBase.pinCount);
  });
});

describe('overlay + snapshot jumper rendering', () => {
  function overlayGraph(): ConnectivityGraph {
    const g = powerGraph();
    const pos: Record<string, { x: number; y: number }> = {
      'pin/Q8.3': { x: 0, y: 0 }, 'pin/Q8.1': { x: 2, y: 0 },
      'pin/L1.1': { x: 10, y: 0 }, 'pin/L1.2': { x: 12, y: 0 },
    };
    for (const p of g.pins) {
      p.positionMm = pos[p.id] ?? { x: 20, y: 5 };
      p.padLayers = ['F.Cu'];
    }
    return g;
  }

  it('logical overlay: dashed fuchsia jumper leg, pickable rings, no metrics', () => {
    const g = overlayGraph();
    const path = findPath(g, '3.3V', '1.8V_VDDA', {
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    const result = buildLogicalRouteOverlay(g, path, new Map());
    const leg = result.legs.find((l) => l.kind === 'virtual-jumper')!;
    expect(leg).toBeTruthy();
    expect(leg.jumperLabel).toBe('W1');
    expect(leg.metrics).toBeNull();
    expect(leg.segments).toHaveLength(1);
    expect(leg.segments[0].kind).toBe('virtual-jumper');
    expect(leg.segments[0].dashed).toBe(true);
    expect(leg.segments[0].estimated).toBe(true);
    expect(leg.segments[0].lengthMm).toBeNull();
    const steps = deriveRouteSteps(result);
    expect(steps.find((s) => s.kind === 'virtual-jumper')?.label)
      .toContain('W1 what-if jumper');

    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result), {
      boardThicknessMm: 1.6,
      conductorLayers: ['F.Cu', 'B.Cu'],
      layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
      viewerLayers: [],
    })!;
    expect(mesh).toBeTruthy();
    // Pick segments: chord + both endpoint rings for the jumper leg.
    const picks = copperPathOverlayPickSegments(mesh)
      .filter((s) => s.legId === leg.legId);
    expect(picks.length).toBeGreaterThanOrEqual(3);
    // Fuchsia base color on the jumper range.
    const ranges = copperPathOverlayColorRanges(mesh)
      .filter((r) => r.legId === leg.legId);
    expect(ranges.length).toBeGreaterThan(0);
    const c = new ThreeColor(ROUTE_OVERLAY_JUMPER_COLOR);
    const expected = [c.r, c.g, c.b];
    expect(ROUTE_OVERLAY_JUMPER_COLOR).toBe('#e879f9');
    ranges[0].baseColor.forEach((v, i) => {
      expect(Math.abs(v - expected[i])).toBeLessThan(0.02);
    });
  });

  it('power-tree overlay emits jumper leg between bridge and exit', () => {
    const g = overlayGraph();
    for (const n of g.nets) n.physicalIslands = 1;
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      excludedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    const result = buildPowerTreeRouteOverlay(g, tree, new Map());
    const leg = result.legs.find((l) => l.kind === 'virtual-jumper');
    expect(leg?.jumperLabel).toBe('W1');
    expect(leg?.fromPin).toBe('Q8.3');
    expect(leg?.toPin).toBe('L1.1');
  });

  it('snapshot: banner counts, legend item, partial totals, MD step', () => {
    const g = overlayGraph();
    const path = findPath(g, '3.3V', '1.8V_VDDA', {
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    const result = buildLogicalRouteOverlay(g, path, new Map());
    const outcome: RouteOverlayOutcome = {
      result, steps: deriveRouteSteps(result),
      queriedCount: 0, resolvedCount: 0, denseNetNames: [],
      queryTruncatedCount: 0, errors: [],
    };
    const model = buildRouteSnapshotModel({
      outcome, selectionKind: 'logical', title: '3.3V to 1.8V_VDDA',
      boardName: 'board', depthMode: 'xray',
      exportedAtIso: '2026-12-29T00:00:00.000Z',
      removedRefDes: ['Q8'], jumperCount: 1, scenarioName: 'SECRETBOARD rail test',
    });
    expect(model.whatIfBanner).toContain('WHAT-IF scenario "SECRETBOARD rail test": 1 component(s) virtually removed (Q8)');
    expect(model.whatIfBanner).toContain('1 white-wire jumper(s) assumed (estimated)');
    expect(model.totals.partial).toBe(true);
    const jumperStep = model.steps.find((s) => s.kind === 'virtual-jumper')!;
    expect(jumperStep.virtualJumperLabel).toBe('W1');
    expect(jumperStep.lengthMm).toBeNull();
    expect(jumperStep.countedInTotals).toBe(false);
    expect(routeSnapshotLegendItems(model).map((i) => i.label))
      .toContain('what-if jumper (estimated)');
    const md = serializeRouteSnapshotMarkdown(model, { includeImages: false });
    expect(md).toContain('what-if jumper (estimated)');
    expect(md).toContain('WHAT-IF');
    expect(planRouteSnapshotLegend(model, 1200).legendItems
      .some((i) => i.key === 'jumper' && i.swatch === 'dashed')).toBe(true);
    expect(JSON.stringify(buildRouteSnapshotPdfDeck(model, null).slides))
      .toContain('what-if jumper (estimated)');
    // Redacted MD: jumper label scrubbed, banner count preserved.
    const redactedMd = redactRouteSnapshotJumperLabels(model, md);
    expect(redactedMd).not.toContain('W1');
    expect(redactedMd).toContain('1 white-wire jumper(s) assumed (estimated)');
    expect(redactedMd).toContain('what-if jumper (estimated)');
  });

  it('jumper label redaction is word-boundary: W1 does not mangle SW1/PWM1/W10', () => {
    const model = {
      steps: [{ virtualJumperLabel: 'W1' }],
    } as unknown as Parameters<typeof redactRouteSnapshotJumperLabels>[0];
    const out = redactRouteSnapshotJumperLabels(
      model, 'W1 SW1 PWM1 W10 (W1) W1. W1_A _W1',
    );
    expect(out).toBe(
      'what-if jumper SW1 PWM1 W10 (what-if jumper) what-if jumper. W1_A _W1',
    );
  });
});

describe('what-if banner + redacted exports', () => {
  it('banner wording: exact legacy, jumper-only, combined', () => {
    expect(whatIfBanner([])).toBeNull();
    expect(whatIfBanner([], 0)).toBeNull();
    expect(whatIfBanner(['Q8']))
      .toBe('WHAT-IF: 1 component(s) virtually removed (Q8) — not the as-built board');
    expect(whatIfBanner(['Q8'], 0))
      .toBe('WHAT-IF: 1 component(s) virtually removed (Q8) — not the as-built board');
    expect(whatIfBanner([], 1))
      .toBe('WHAT-IF: 1 white-wire jumper(s) assumed (estimated) — not the as-built board');
    expect(whatIfBanner(['Q8'], 2)).toContain('1 component(s)');
    expect(whatIfBanner(['Q8'], 2)).toContain('2 white-wire jumper(s)');
  });

  it('BOM CSV/Excel carry jumper banner even with no removals', () => {
    const rows = [bom('Q8'), bom('L1')];
    expect(serializeBomCsv(rows, [], undefined, 1))
      .toContain('# WHAT-IF: 1 white-wire jumper(s) assumed (estimated)');
    expect(buildExcelSpreadsheetXml(rows, [], undefined, 1))
      .toContain('WHAT-IF: 1 white-wire jumper(s)');
    expect(serializeBomCsv(rows, [])).not.toContain('WHAT-IF');
  });

  it('power-tree serializers: banner counts preserved, labels/refs/nets scrubbed', () => {
    const g = powerGraph();
    for (const n of g.nets) n.physicalIslands = 1;
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      excludedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1')],
    });
    const opts = { removedRefDes: ['Q8'], jumperCount: 1, scenarioName: 'SECRETBOARD rail test' };
    const report = serializePowerTreeReport(g, tree, opts);
    expect(report).toContain('WHAT-IF scenario "SECRETBOARD rail test": 1 component(s) virtually removed (Q8)');
    expect(report).toContain('1 white-wire jumper(s)');
    expect(report).toContain('W1 (white-wire what-if jumper, estimated)');

    const redacted = { ...opts, redact: true };
    for (const out of [
      serializePowerTreeReport(g, tree, redacted),
      serializePowerTreeJson(g, tree, redacted),
      serializePowerTreeCsv(g, tree, redacted),
    ]) {
      expect(out).toContain('WHAT-IF: 1 component(s) virtually removed');
      expect(out).toContain('1 white-wire jumper(s) assumed (estimated)');
      expect(out).not.toContain('W1');
      expect(out).not.toContain('Q8');
      expect(out).not.toContain('L1');
      expect(out).not.toContain('1.8V');
      expect(out).not.toContain('3.3V');
      expect(out).not.toContain('SECRETBOARD');
      expect(out).not.toContain('rail test');
    }
    const json = JSON.parse(serializePowerTreeJson(g, tree, redacted));
    expect(json.whatIfBanner).toContain('1 white-wire jumper(s)');
    const jumperNode = json.nodes.find(
      (n: { viaJumperLabel: string | null }) => n.viaJumperLabel,
    );
    expect(jumperNode.viaJumperLabel).toBe('what-if jumper');
    expect(jumperNode.estimated).toBe(true);
    const csv = serializePowerTreeCsv(g, tree, opts);
    expect(csv).toContain('Via Jumper');
    expect(csv).toContain('W1');
  });

  it('prepareTextExport scrubs banner refDes, keeps counts; PDF withheld', () => {
    const policy = {
      redacted: true, classification: 'PUBLIC',
      forbiddenTokens: ['Q8', 'L1', 'PN-Q8', 'SECRET_BOARD'],
    };
    const identity = { boardName: 'SECRET_BOARD', sourceSha256: null };
    const csv = serializeBomCsv([bom('Q8'), bom('L1')], [], new Set(['comp/Q8']), 1);
    const prepared = prepareTextExport(
      { format: 'csv', label: 'bom', policy, boardIdentity: identity }, csv,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).toContain('WHAT-IF: 1 component(s) virtually removed');
      expect(prepared.content).toContain('1 white-wire jumper(s) assumed (estimated)');
      expect(prepared.content).not.toContain('Q8');
    }
    // Snapshot MD through the gateway + binary PDF gate fail-closed.
    const outcome = {
      result: { legs: [], renderedHops: 0, totalHops: 0, truncated: false },
      steps: [], queriedCount: 0, resolvedCount: 0,
      denseNetNames: [], queryTruncatedCount: 0, errors: [],
    } as unknown as RouteOverlayOutcome;
    const model = buildRouteSnapshotModel({
      outcome, selectionKind: 'logical', title: 'route',
      boardName: 'SECRET_BOARD', depthMode: 'xray',
      exportedAtIso: '2026-12-29T00:00:00.000Z',
      removedRefDes: ['Q8'], jumperCount: 1,
      scenarioName: 'SECRET_BOARD rail test',
    });
    expect(model.whatIfBanner).toContain('SECRET_BOARD rail test');
    const md = redactRouteSnapshotJumperLabels(
      model, serializeRouteSnapshotMarkdown(model, { includeImages: false }),
    );
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'route-snapshot', policy, boardIdentity: identity }, md,
    );
    expect(preparedMd.ok).toBe(true);
    if (preparedMd.ok) {
      expect(preparedMd.content).toContain('1 white-wire jumper(s)');
      expect(preparedMd.content).not.toContain('Q8');
      expect(preparedMd.content).not.toContain('SECRET_BOARD');
      expect(preparedMd.content).not.toContain('rail test');
    }
    const gate = prepareBinaryExport(
      { format: 'pdf', label: 'route-snapshot', policy, boardIdentity: identity },
      deckToPdf(buildRouteSnapshotPdfDeck(model, null, { classification: 'PUBLIC' })),
    );
    expect(gate.ok).toBe(false);
  });
});
