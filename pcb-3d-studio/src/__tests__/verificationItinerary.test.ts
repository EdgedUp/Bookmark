import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildConnectivity, type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  evaluateVerificationItinerary, itineraryStopsFromActiveMods,
  itineraryStopsFromDiffRows, itineraryStopsFromRoute,
  searchItineraryStops,
} from '../plugins/connectivity/verificationItineraryEngine';
import { buildWhatIfChangeDiff } from '../plugins/connectivity/whatIfChangeDiff';
import {
  appendItineraryStops, createItineraryStop,
  duplicateItineraryStop, emptyVerificationItinerary,
  itineraryForScenario, moveItineraryStop,
  parseVerificationItinerary, removeItineraryStop,
  ITINERARY_MAX_LEGS, type VerificationItinerary,
} from '../plugins/rework/verificationItinerary';
import {
  createDefaultReworkMod, type ReworkMod,
} from '../plugins/rework/reworkData';

function bom(refDes: string): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: `PN-${refDes}`,
    packageName: '0805', side: 'TOP', mount: 'SMT', populate: 'YES',
    pinCount: 0, nets: [], attributes: {}, extras: {},
    matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name: '',
    componentId: `comp/${refDes}`, refDes,
    netId: `net/${netName}`, netName,
  };
}
const net = (name: string): NetSummary => ({ id: `net/${name}`, name, pinCount: 0 });

function graph(): ConnectivityGraph {
  const pins = [
    pin('J1', '1', '3.3V'), pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
    pin('R178', '1', '1.8V_VDDA'), pin('R178', '2', 'OUT_1V'),
    pin('C9', '1', 'OUT_1V'), pin('C9', '2', 'GND'),
    pin('TP1', '1', 'GND'),
  ];
  const g = buildConnectivity({
    nets: [...new Set(pins.map((p) => p.netName))].map((n) => net(n!)),
    pins,
    bomRows: ['J1', 'Q8', 'L1', 'R178', 'C9', 'TP1'].map(bom),
    ipcGeometry: null, rawXml: null,
  });
  g.pins.forEach((p, i) => {
    p.positionMm = { x: i * 5, y: i * 2 };
    p.padLayers = ['F.Cu'];
  });
  return g;
}

function itinerary(
  stops: Array<[string, string, ('connected' | 'severed')?]>,
): VerificationItinerary {
  const base = emptyVerificationItinerary('Verify rail');
  return {
    ...base,
    stops: stops.map(([kind, spec, expected], i) => createItineraryStop({
      id: `stop-${i + 1}`,
      kind: kind as 'pin' | 'component' | 'net',
      spec,
      breakBefore: i === 0,
      expectedFromPrev: expected ?? 'connected',
    })),
  };
}

function wireMod(overrides: Partial<ReworkMod> = {}): ReworkMod {
  const mod = createDefaultReworkMod(1, 'white-wire');
  return {
    ...mod, id: 'w1', label: 'W1', visible: true,
    fromTarget: 'pin/J1.1', fromDisplayLabel: 'J1.1',
    toTarget: 'pin/L1.1', toDisplayLabel: 'L1.1',
    ...overrides,
  };
}

describe('verification itinerary engine (Stage 1)', () => {
  it('passes connected, fails severed expectation, classifies bridged/rerouted', () => {
    const g = graph();
    const jumper = {
      id: 'w1', label: 'W1', fromPinId: 'pin/J1.1',
      toPinId: 'pin/L1.1', estimated: true as const,
    };
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'J1.1'],
        ['pin', 'L1.1', 'connected'],
        ['pin', 'R178.1', 'connected'],
        ['net', 'OUT_1V', 'connected'],
      ]),
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper],
      reworkMods: [wireMod()],
      jumperSyncOn: true,
      dnpSyncOn: true,
    });
    expect(result.legs.map((l) => l.status)).toEqual(['pass', 'pass', 'pass']);
    // J1.1->L1.1 baseline goes through Q8; what-if reroutes via W1.
    expect(result.legs[0].change).toBe('rerouted');
    expect(result.legs[0].usesJumper).toEqual(['W1']);
    expect(result.legs[0].causes).toContain('jumper W1');
    expect(result.legs[0].estimated).toBe(true);
    expect(result.coverage[0]).toMatchObject({
      status: 'mapped', legIndices: [0],
    });
    expect(result.verdict).toBe('pass');
  });

  it('severed leg passes when removal cuts it; connected expectation fails', () => {
    const g = graph();
    const severed = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'L1.1'], ['pin', 'L1.2', 'severed'],
      ]),
      removedComponentIds: new Set(['comp/L1']),
    });
    expect(severed.legs[0]).toMatchObject({
      status: 'pass', change: 'severed',
      baselineFound: true, effectiveFound: false,
    });
    expect(severed.legs[0].causes).toContain('removed L1');
    const connected = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'L1.1'], ['pin', 'L1.2', 'connected'],
      ]),
      removedComponentIds: new Set(['comp/L1']),
    });
    expect(connected.legs[0].status).toBe('fail');
    expect(connected.verdict).toBe('fail');
  });

  it('duplicate/revisit stops and self-loops are explicit cycles', () => {
    const g = graph();
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'J1.1'], ['pin', 'Q8.3'], ['pin', 'J1.1'],
        ['pin', 'J1.1', 'severed'],
      ]),
    });
    expect(result.stops[2].revisitOf).toBe(0);
    expect(result.legs[1].cycle).toBe(true);
    expect(result.legs[1].status).toBe('pass');
    expect(result.legs[2].selfLoop).toBe(true);
    // Same node is trivially connected to itself: severed fails.
    expect(result.legs[2].status).toBe('fail');
    expect(result.diagnostics.some((d) => d.kind === 'cycle')).toBe(true);
  });

  it('unresolved / kind-mismatch stops are unknown, never guessed', () => {
    const g = graph();
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'NOPE.1'], ['component', 'J1.1'], ['net', '3.3V'],
      ]),
    });
    expect(result.legs.map((l) => l.status)).toEqual(['unknown', 'unknown']);
    expect(result.diagnostics.some((d) => d.kind === 'unresolved')).toBe(true);
    expect(result.diagnostics.some((d) => d.kind === 'conflict')).toBe(true);
    expect(result.verdict).toBe('unknown');
  });

  it('capacitor hop is unknown for DC continuity', () => {
    const g = graph();
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([
        ['pin', 'R178.2'], ['pin', 'TP1.1', 'connected'],
      ]),
    });
    // R178.2 -> OUT_1V -> C9 -> GND -> TP1.1 crosses C9 internally.
    if (result.legs[0].effectiveFound) {
      expect(result.legs[0].status).toBe('unknown');
      expect(result.legs[0].warnings.join(' ')).toMatch(/capacitor/i);
    } else {
      expect(result.legs[0].status).toBe('fail');
    }
  });

  it('coverage: skipped/conflict, sync-off, deadbug, cut-trace partial', () => {
    const g = graph();
    const deadbug = {
      ...createDefaultReworkMod(2, 'deadbug'),
      id: 'd1', label: 'D1', visible: true,
      fromTarget: 'pin/J1.1', fromDisplayLabel: 'J1.1',
      toTarget: 'pin/L1.1', toDisplayLabel: 'L1.1',
    };
    const cut = wireMod({ cutTraceRequired: true });
    const hidden = wireMod({ id: 'w9', label: 'W9', visible: false });
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([['pin', 'J1.1'], ['pin', 'L1.1']]),
      virtualJumpers: [{
        id: 'w1', label: 'W1', fromPinId: 'pin/J1.1',
        toPinId: 'pin/L1.1', cutTraceRequired: true, estimated: true,
      }],
      diagnostics: [{
        modId: 'd1', label: 'D1', status: 'skipped',
        message: 'D1: conflicting termination modes on J1.1 — skipped',
      }],
      reworkMods: [cut, deadbug, hidden],
      jumperSyncOn: true,
    });
    expect(result.hiddenModCount).toBe(1);
    expect(result.coverage).toHaveLength(2);
    expect(result.coverage[0]).toMatchObject({
      status: 'mapped', partial: true,
    });
    expect(result.coverage[0].warnings.join(' ')).toMatch(/Trace cut/);
    expect(result.coverage[1].status).toBe('unverified');
    expect(result.diagnostics.some((d) => d.kind === 'conflict')).toBe(true);
    expect(result.diagnostics.some((d) => d.kind === 'cut-trace')).toBe(true);

    const syncOff = evaluateVerificationItinerary({
      graph: g,
      itinerary: itinerary([['pin', 'J1.1'], ['pin', 'L1.1']]),
      reworkMods: [wireMod()],
      jumperSyncOn: false,
    });
    expect(syncOff.coverage[0].status).toBe('unverified');
    expect(syncOff.coverage[0].reason).toMatch(/sync is off/i);
  });

  it('remove-component coverage maps across the part; DNP sync off unverified', () => {
    const g = graph();
    const remove = {
      ...createDefaultReworkMod(3, 'remove-component'),
      id: 'r1', label: 'R1', visible: true,
      fromTarget: 'comp/L1', fromDisplayLabel: 'L1',
      toTarget: 'comp/L1', toDisplayLabel: 'L1',
    };
    const stops = itineraryStopsFromActiveMods(g, [remove]);
    expect(stops.map((s) => s.spec)).toEqual(['L1.1', 'L1.2']);
    expect(stops[1].expectedFromPrev).toBe('severed');
    const on = evaluateVerificationItinerary({
      graph: g,
      itinerary: { ...emptyVerificationItinerary(), stops },
      removedComponentIds: new Set(['comp/L1']),
      reworkMods: [remove],
      dnpSyncOn: true,
    });
    expect(on.legs[0].status).toBe('pass');
    expect(on.coverage[0].status).toBe('mapped');
    const off = evaluateVerificationItinerary({
      graph: g,
      itinerary: { ...emptyVerificationItinerary(), stops },
      reworkMods: [remove],
      dnpSyncOn: false,
    });
    expect(off.coverage[0].status).toBe('unverified');
    expect(off.coverage[0].reason).toMatch(/DNP sync is off/);
  });

  it('caps legs and diagnostics deterministically', () => {
    const g = graph();
    const stops = Array.from({ length: ITINERARY_MAX_LEGS + 5 }, (_, i) =>
      createItineraryStop({
        id: `stop-${i + 1}`, kind: 'pin',
        spec: i % 2 ? 'Q8.3' : 'J1.1', breakBefore: i === 0,
      }));
    const result = evaluateVerificationItinerary({
      graph: g,
      itinerary: { ...emptyVerificationItinerary(), stops },
    });
    expect(result.legs.length).toBeLessThanOrEqual(ITINERARY_MAX_LEGS);
    expect(result.truncated).toBe(true);
    expect(result.diagnostics.length).toBeLessThanOrEqual(64);
  });

  it('import builders: route, Changes rows as segments, search cap', () => {
    const g = graph();
    expect(itineraryStopsFromRoute(g, 'J1.1', '3.3V')
      .map((s) => [s.kind, s.spec])).toEqual([
      ['pin', 'J1.1'], ['net', '3.3V'],
    ]);
    const diff = buildWhatIfChangeDiff({
      graph: g,
      removedComponentIds: new Set(['comp/L1']),
      activeRoute: { fromSpec: 'J1.1', toSpec: 'R178.1' },
    });
    const imported = itineraryStopsFromDiffRows(g, diff.rows);
    expect(imported.length).toBe(diff.rows.length * 2);
    expect(imported.filter((s) => s.breakBefore)).toHaveLength(diff.rows.length);
    const severedRow = diff.rows.findIndex((r) => r.status === 'severed');
    if (severedRow >= 0) {
      expect(imported[severedRow * 2 + 1].expectedFromPrev).toBe('severed');
    }
    expect(searchItineraryStops(g, '1', 3)).toHaveLength(3);
    expect(searchItineraryStops(g, '')).toEqual([]);
  });

  it('stop ops: append segment, move, duplicate, remove keep ids unique', () => {
    let it0 = emptyVerificationItinerary();
    const seg = itineraryStopsFromRoute(graph(), 'J1.1', 'L1.1');
    it0 = appendItineraryStops(it0, seg).itinerary;
    it0 = appendItineraryStops(it0, seg, { segment: true }).itinerary;
    expect(it0.stops).toHaveLength(4);
    expect(new Set(it0.stops.map((s) => s.id)).size).toBe(4);
    expect(it0.stops[2].breakBefore).toBe(true);
    it0 = moveItineraryStop(it0, 3, -1);
    expect(it0.stops[2].spec).toBe('L1.1');
    it0 = duplicateItineraryStop(it0, 0);
    expect(it0.stops[1].spec).toBe(it0.stops[0].spec);
    expect(it0.stops[1].id).not.toBe(it0.stops[0].id);
    it0 = removeItineraryStop(it0, 0);
    expect(it0.stops).toHaveLength(4);
  });

  it('scenario embed round-trips and rejects defects zero-throw', () => {
    const base = itinerary([
      ['pin', 'J1.1'], ['pin', 'L1.1', 'severed'],
    ]);
    base.stops[1].check = { done: true, note: 'probed', signoff: 'TM' };
    base.signoff = { by: 'Tim', at: '2026-12-30T00:00:00.000Z', note: 'ok' };
    const embedded = itineraryForScenario(base);
    const parsed = parseVerificationItinerary(
      JSON.parse(JSON.stringify(embedded)),
    );
    expect(parsed.ok && parsed.itinerary).toEqual(base);
    for (const bad of [
      null, [], { version: 2, name: 'x', stops: [] },
      { version: 1, name: 'x', stops: [{ id: 'a', kind: 'via', spec: 'J1.1' }] },
      {
        version: 1, name: 'x',
        stops: [
          { id: 'a', kind: 'pin', spec: 'J1.1' },
          { id: 'a', kind: 'pin', spec: 'L1.1' },
        ],
      },
      { version: 1, name: 'x', stops: [], evil: true },
      JSON.parse('{"version":1,"name":"x","stops":[],"__proto__":{}}'),
    ]) {
      let out: ReturnType<typeof parseVerificationItinerary> | undefined;
      expect(() => { out = parseVerificationItinerary(bad); }).not.toThrow();
      expect(out?.ok).toBe(false);
    }
  });
});
