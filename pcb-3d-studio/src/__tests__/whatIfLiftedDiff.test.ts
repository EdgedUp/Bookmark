import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  createDefaultReworkMod, type ReworkMod,
} from '../plugins/rework/reworkData';
import {
  resolveVirtualJumpers, type LiftedLeadPin, type VirtualJumper,
} from '../plugins/rework/reworkJumperSync';
import {
  buildConnectivity, buildPowerTreeFromRail,
  type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  findPath, MULTI_PIN_IC_HOP_PENALTY,
} from '../plugins/connectivity/connectivityPaths';
import {
  buildWhatIfChangeDiff, normalizeChainTokens,
  DIFF_MAX_PAIRS, DIFF_MAX_SEEDS,
} from '../plugins/connectivity/whatIfChangeDiff';
import { scenarioLoadedSummary } from '../plugins/bom/whatIfScenario';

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
/** 3.3V -> Q8 -> 1.8V -> L1 -> 1.8V_VDDA; C1 decap on 1.8V. */
function powerGraph(): ConnectivityGraph {
  return graphOf([
    pin('J1', '1', '3.3V'),
    pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
    pin('C1', '1', '1.8V'), pin('C1', '2', 'GND'),
    pin('R178', '1', '1.8V_VDDA'), pin('R178', '2', 'OUT_1V'),
  ], ['J1', 'Q8', 'L1', 'C1', 'R178']);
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
  sides: Partial<VirtualJumper> = {},
): VirtualJumper => ({
  id: label, label, fromPinId, toPinId, estimated: true, ...sides,
});
const lifted = (
  pinId: string, mode: LiftedLeadPin['mode'], label = 'W1',
): LiftedLeadPin => ({ pinId, mode, modIds: [label], labels: [label] });

describe('lifted-lead resolver', () => {
  const g = powerGraph();
  const index = { pins: g.pins, pinById: g.pinById };

  it('lifted-lead resolves with lead side + liftedLeads entry', () => {
    const r = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'lifted-lead' })], index,
    );
    expect(r.jumpers).toHaveLength(1);
    expect(r.jumpers[0].fromSide).toBe('lead');
    expect(r.jumpers[0].toSide).toBeUndefined();
    expect(r.liftedLeads).toEqual([{
      pinId: 'pin/Q8.3', mode: 'lifted-lead',
      modIds: [expect.any(String)], labels: ['W1'],
    }]);
    expect(r.diagnostics[0].message).toContain('lifted lead modeled');
    expect(r.diagnostics[0].message).toContain('Q8.3 (lead)');
  });

  it('pad-lead-lifted wire on pad; lifted-lead-and-pad bonded note, no sever', () => {
    const pad = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'pad-lead-lifted' })], index,
    );
    expect(pad.jumpers[0].fromSide).toBe('pad');
    expect(pad.liftedLeads[0].mode).toBe('pad-lead-lifted');
    const bonded = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'lifted-lead-and-pad' })], index,
    );
    expect(bonded.jumpers[0].fromSide).toBe('pad');
    expect(bonded.liftedLeads).toHaveLength(0);
    expect(bonded.diagnostics[0].message).toContain('bonded to pad');
    const normal = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'pad-with-lead' })], index,
    );
    expect(normal.liftedLeads).toHaveLength(0);
  });

  it('same-mode duplicate dedupes lifted, keeps parallel jumpers', () => {
    const a = wireMod({ fromTerminationMode: 'lifted-lead' });
    const b = wireMod({ fromTerminationMode: 'lifted-lead', label: 'W2' });
    b.id = 'mod-w2';
    const r = resolveVirtualJumpers([a, b], index);
    expect(r.jumpers).toHaveLength(2);
    expect(r.liftedLeads).toHaveLength(1);
    expect(r.liftedLeads[0].labels).toEqual(['W1', 'W2']);
  });

  it('disagreeing modes fail closed: conflicting mods skipped', () => {
    const a = wireMod({ fromTerminationMode: 'lifted-lead' });
    const b = wireMod({ fromTerminationMode: 'pad-lead-lifted', label: 'W2' });
    b.id = 'mod-w2';
    const r = resolveVirtualJumpers([a, b], index);
    expect(r.jumpers).toHaveLength(0);
    expect(r.liftedLeads).toHaveLength(0);
    expect(r.diagnostics.every((d) => d.status === 'skipped')).toBe(true);
    expect(r.diagnostics[0].message).toContain('conflicting termination modes');
    // Sever vs bonded also conflicts.
    const c = wireMod({ fromTerminationMode: 'pad-with-lead', label: 'W3' });
    c.id = 'mod-w3';
    const r2 = resolveVirtualJumpers([a, c], index);
    expect(r2.jumpers).toHaveLength(0);
  });

  it('removed comp: pad-lead-lifted bare pad allowed, lifted-lead skipped', () => {
    const removed = { removedComponentIds: new Set(['comp/Q8']) };
    const pad = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'pad-lead-lifted' })], index, removed,
    );
    expect(pad.jumpers).toHaveLength(1);
    const lead = resolveVirtualJumpers(
      [wireMod({ fromTerminationMode: 'lifted-lead' })], index, removed,
    );
    expect(lead.jumpers).toHaveLength(0);
    expect(lead.diagnostics[0].message).toContain('virtually removed');
  });

  it('legacy undefined + lifted-lead same pin: pad+lead intercept, no conflict', () => {
    // Legacy wire has no termination claim and lands on the pad;
    // the lifted-lead wire lands on the lead. Both resolve.
    const legacy = wireMod({ label: 'W0' });
    legacy.id = 'mod-legacy';
    const liftedMod = wireMod({ fromTerminationMode: 'lifted-lead' });
    const r = resolveVirtualJumpers([legacy, liftedMod], index);
    expect(r.jumpers).toHaveLength(2);
    expect(r.jumpers.find((j) => j.label === 'W0')?.fromSide)
      .toBeUndefined();
    expect(r.jumpers.find((j) => j.label === 'W1')?.fromSide)
      .toBe('lead');
    expect(r.liftedLeads).toHaveLength(1);
    expect(r.diagnostics.every((d) => d.status === 'resolved'))
      .toBe(true);
  });

  it('cutTraceRequired note: trace cuts NOT severed', () => {
    const r = resolveVirtualJumpers(
      [wireMod({ cutTraceRequired: true })], index,
    );
    expect(r.jumpers[0].cutTraceRequired).toBe(true);
    expect(r.diagnostics[0].message).toContain('NOT severed');
  });
});

describe('lifted-lead pathfinding', () => {
  const g = powerGraph();

  it('pad-lead-lifted blocks pin-comp, keeps pin-net and pad jumper', () => {
    const opts = {
      liftedPins: [lifted('pin/Q8.3', 'pad-lead-lifted')],
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1', { fromSide: 'pad' })],
    };
    // Pad to its net still works.
    expect(findPath(g, 'Q8.3', '3.3V', opts).found).toBe(true);
    // Pad to component: severed (no other route into Q8 except via
    // 1.8V net -> Q8.1, which is a real alternate; use comp query
    // from pad with rails avoided still finds it, so check direct
    // token chain does not start pin->comp).
    const toComp = findPath(g, 'Q8.3', 'Q8', opts);
    expect(toComp.steps[1]?.kind).not.toBe('component');
    // Pad jumper bridges to L1.1 pad.
    const bridged = findPath(g, 'Q8.3', 'L1.1', opts);
    expect(bridged.virtualJumperLabels).toContain('W1');
  });

  it('lifted-lead: lead node bonds comp+wire only, never pad net', () => {
    const opts = {
      liftedPins: [lifted('pin/Q8.3', 'lifted-lead')],
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/L1.1', { fromSide: 'lead' })],
    };
    // Component query reaches remote pad through lead + jumper
    // (3.3V is only reachable that way once Q8.3 is lifted).
    const compRemote = findPath(g, 'Q8', 'J1.1', {
      liftedPins: opts.liftedPins,
      virtualJumpers: [jumper('W1', 'pin/Q8.3', 'pin/J1.1', { fromSide: 'lead' })],
    });
    expect(compRemote.found).toBe(true);
    expect(compRemote.liftedLeadPinIds).toContain('pin/Q8.3');
    expect(compRemote.virtualJumperLabels).toContain('W1');
    // Pin query is the pad: pad net does not reach the lead wire
    // directly; Q8.3 pad -> 3.3V only (Q8 severed at that pin, but
    // Q8.1 on 1.8V is reachable via L1... check chain has no lead
    // step adjacent to pad net token at start).
    const pad = findPath(g, 'Q8.3', 'L1.1', opts);
    // Pad net is isolated from the lead wire: no path at all.
    expect(pad.found).toBe(false);
    expect(normalizeChainTokens(g, pad)).toEqual([]);
    // Severed: without jumper, Q8 comp cannot reach 3.3V through
    // the lifted pin (only via 1.8V->... no path back to 3.3V).
    const severed = findPath(g, 'Q8', '3.3V', {
      liftedPins: [lifted('pin/Q8.3', 'lifted-lead')],
    });
    expect(severed.found).toBe(false);
  });

  it('lead entry keeps multi-pin IC penalty (not bypassed)', () => {
    const pins: PinSummary[] = [pin('J1', '1', '3.3V'), pin('J2', '1', '1.8V')];
    for (let i = 1; i <= 10; i++) {
      pins.push(pin('U1', String(i), i === 1 ? '3.3V' : i === 2 ? '1.8V' : `SIG${i}`));
    }
    const big = graphOf(pins, ['J1', 'J2', 'U1']);
    const base = findPath(big, 'J1.1', 'J2.1');
    const viaLead = findPath(big, 'J2.1', 'J1.1', {
      liftedPins: [lifted('pin/U1.1', 'lifted-lead')],
      virtualJumpers: [jumper('W1', 'pin/U1.1', 'pin/J1.1', { fromSide: 'lead' })],
    });
    expect(viaLead.found).toBe(true);
    expect(viaLead.multiPinIcComponents).toContain('U1');
    expect(viaLead.cost).toBeGreaterThan(MULTI_PIN_IC_HOP_PENALTY);
    expect(base.cost).toBeGreaterThan(MULTI_PIN_IC_HOP_PENALTY);
  });
});

describe('lifted-lead power tree', () => {
  const g = powerGraph();

  it('severs original rail with lifted terminator note', () => {
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      liftedPins: [lifted('pin/Q8.3', 'lifted-lead')],
    });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['3.3V']);
    expect(tree.liftedTerminators).toHaveLength(1);
    expect(tree.liftedTerminators?.[0].pinKey).toBe('Q8.3');
    expect(tree.liftedTerminators?.[0].downstreamNetNames).toContain('1.8V');
    expect(tree.note).toContain('lifted lead');
  });

  it('lead jumper feeds comp + downstream rails estimated, no double count', () => {
    // Wire from 3.3V pad J1.1 to lifted Q8.3 lead re-feeds Q8.
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      liftedPins: [lifted('pin/Q8.3', 'lifted-lead')],
      virtualJumpers: [
        jumper('W1', 'pin/J1.1', 'pin/Q8.3', { toSide: 'lead' }),
        jumper('W2', 'pin/J1.1', 'pin/Q8.3', { toSide: 'lead' }),
      ],
    });
    const names = tree.nodes.map((n) => n.netName);
    expect(names).toContain('1.8V');
    expect(names).toContain('1.8V_VDDA');
    const rail18 = tree.nodes.find((n) => n.netName === '1.8V');
    expect(rail18?.estimated).toBe(true);
    expect(rail18?.viaJumperLabel).toBe('W1');
    // One node per rail despite parallel jumpers.
    expect(names.filter((n) => n === '1.8V')).toHaveLength(1);
  });

  it('lifted decap stops counting; lead-fed decap counts estimated once', () => {
    const severed = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      liftedPins: [lifted('pin/C1.1', 'lifted-lead')],
    });
    const rail = severed.nodes.find((n) => n.netName === '1.8V');
    expect(rail?.decapCount).toBe(0);
    expect(rail?.decapTotal).toBe(1);
    const fed = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      liftedPins: [lifted('pin/C1.1', 'lifted-lead')],
      virtualJumpers: [
        jumper('W1', 'pin/Q8.1', 'pin/C1.1', { toSide: 'lead' }),
        jumper('W2', 'pin/Q8.1', 'pin/C1.1', { toSide: 'lead' }),
      ],
    });
    const fedRail = fed.nodes.find((n) => n.netName === '1.8V');
    expect(fedRail?.decapCount).toBe(1);
    expect(fedRail?.estimatedDecapCount).toBe(1);
  });

  it('cycle: lead jumper back to root rail does not loop or duplicate', () => {
    const tree = buildPowerTreeFromRail(g, '3.3V', 4, {
      voltageRailsOnly: true,
      liftedPins: [lifted('pin/L1.1', 'lifted-lead')],
      virtualJumpers: [jumper('W1', 'pin/J1.1', 'pin/L1.1', { toSide: 'lead' })],
    });
    const names = tree.nodes.map((n) => n.netName);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('1.8V_VDDA');
  });
});

describe('what-if change diff', () => {
  const g = powerGraph();

  it('removed series part severs pairs + rail-lost, ledger splits manual/rework', () => {
    const diff = buildWhatIfChangeDiff({
      graph: g,
      removedComponentIds: new Set(['comp/Q8']),
      manualRemovedIds: new Set(['comp/Q8']),
      reworkRemovedIds: new Set(),
      activeRoute: { fromSpec: 'J1.1', toSpec: 'R178.1' },
    });
    const severed = diff.rows.filter((r) => r.status === 'severed');
    expect(severed.length).toBeGreaterThan(0);
    expect(severed[0].tier).toBe(1);
    expect(diff.rows.some((r) => r.status === 'rail-lost'
      && r.toLabel === '1.8V')).toBe(true);
    expect(diff.ledger.manualRemoved).toEqual(['Q8']);
    expect(diff.ledger.reworkRemoved).toEqual([]);
    expect(diff.unchangedCount).toBeGreaterThanOrEqual(0);
  });

  it('jumper bridges, lifted severs pad-comp, causes estimated with >1 mod', () => {
    const diff = buildWhatIfChangeDiff({
      graph: g,
      removedComponentIds: new Set(['comp/Q8']),
      virtualJumpers: [jumper('W1', 'pin/J1.1', 'pin/L1.1', { cutTraceRequired: true })],
      liftedPins: [lifted('pin/L1.1', 'pad-lead-lifted')],
      diagnostics: [{
        modId: 'x', label: 'W9', status: 'skipped',
        message: 'W9: conflicting termination modes on L1.1 — skipped (fail closed)',
      }],
    });
    expect(diff.rows.some((r) => r.status === 'bridged'
      || r.status === 'rerouted')).toBe(true);
    expect(diff.ledger.cutTraceRequired).toEqual(['W1']);
    expect(diff.ledger.cutTraceNote).toContain('NOT modeled');
    expect(diff.ledger.conflicting).toHaveLength(1);
    expect(diff.ledger.lifted[0].pinKey).toBe('L1.1');
    const multi = diff.rows.find((r) => r.causes.length > 1);
    if (multi) {
      expect(multi.causesEstimated).toBe(true);
      expect(multi.estimatedNote).toContain('Attribution estimated');
    }
  });

  it('normalization ignores length/cost jitter: same tokens = unchanged', () => {
    const a = findPath(g, 'J1.1', 'R178.1');
    const b = { ...a, cost: a.cost + 999,
      physical: { ...a.physical, copperLengthMm: 12345 } };
    expect(normalizeChainTokens(g, a)).toEqual(normalizeChainTokens(g, b));
    // No mods: zero rows, everything unchanged/omitted.
    const diff = buildWhatIfChangeDiff({
      graph: g, activeRoute: { fromSpec: 'J1.1', toSpec: 'R178.1' },
    });
    expect(diff.rows).toHaveLength(0);
    expect(diff.unchangedCount).toBe(1);
  });

  it('caps pairs/seeds deterministically and flags truncation', () => {
    const pins: PinSummary[] = [pin('J1', '1', '3.3V')];
    const refs = ['J1'];
    const jumpers: VirtualJumper[] = [];
    for (let i = 1; i <= 80; i++) {
      pins.push(pin(`R${i}`, '1', `SIG${i}`), pin(`R${i}`, '2', 'GND'));
      refs.push(`R${i}`);
      jumpers.push(jumper(`W${i}`, 'pin/J1.1', `pin/R${i}.1`));
    }
    const big = graphOf(pins, refs);
    const diff = buildWhatIfChangeDiff({ graph: big, virtualJumpers: jumpers });
    expect(diff.evaluatedPairs).toBeLessThanOrEqual(DIFF_MAX_PAIRS);
    expect(diff.seedCount).toBeLessThanOrEqual(DIFF_MAX_SEEDS);
    expect(diff.truncated).toBe(true);
    const again = buildWhatIfChangeDiff({ graph: big, virtualJumpers: jumpers });
    expect(again.rows.map((r) => r.id)).toEqual(diff.rows.map((r) => r.id));
  });

  it('seed cap: rejected pair does not block already-seeded pair', () => {
    const diff = buildWhatIfChangeDiff({
      graph: g,
      caps: { maxSeeds: 4 },
      virtualJumpers: [
        jumper('W1', 'pin/J1.1', 'pin/Q8.3'),
        jumper('W2', 'pin/L1.1', 'pin/R178.1'),
        // W3 needs 2 new seeds over the cap: rejected, and must
        // not inflate the seed set...
        jumper('W3', 'pin/Q8.1', 'pin/L1.2'),
        // ...so W4 (both endpoints already seeded) still evaluates.
        jumper('W4', 'pin/J1.1', 'pin/L1.1'),
      ],
    });
    expect(diff.seedCount).toBeLessThanOrEqual(4);
    expect(diff.evaluatedPairs).toBeGreaterThanOrEqual(3);
    expect(diff.truncated).toBe(true);
  });

  it('all-domains power diff is not narrowed to primary rail', () => {
    const diff = buildWhatIfChangeDiff({
      graph: g,
      removedComponentIds: new Set(['comp/Q8']),
      powerTreeAllDomains: true,
    });
    expect(diff.railRootLabel).toBe('All Supply Domains');
    const railRows = diff.rows.filter((r) => r.kind === 'rail');
    expect(railRows.length).toBeGreaterThan(0);
    expect(railRows.every(
      (r) => r.fromLabel === 'All Supply Domains',
    )).toBe(true);
  });

  it('scenario summary notes lifted-lead modeling, schema unchanged', () => {
    const summary = scenarioLoadedSummary({
      scenario: {
        version: 1, boardSha256: 'x', removedRefDes: [],
        applyReworkDnp: false, applyReworkJumpers: true,
      } as never,
      resolution: {
        matchedIds: [], missingRefDes: [], ambiguousRefDes: [],
      } as never,
    });
    expect(summary).toContain('lifted-lead modeling');
    expect(summary).toContain('trace cuts not severed');
  });
});
