import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { buildConnectivity } from '../plugins/connectivity/connectivity';
import {
  findAlternatePaths,
  findPath,
  formatPathReport,
  hasRegulatorKeyword,
  isMultiPinIcHop,
  multiPinIcHopPenalty,
  MULTI_PIN_IC_HOP_PENALTY,
  type MultiPinHopComponent,
} from '../plugins/connectivity/connectivityPaths';

function bom(refDes: string, partNumber = 'PART-1', packageName = 'QFN-16'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber, packageName, side: 'TOP',
    mount: 'SMT', populate: 'YES', pinCount: 0, nets: [], attributes: {},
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
function net(name: string): NetSummary {
  return { id: `net/${name}`, name, pinCount: 0 };
}

/**
 * Dual-rail synthetic: 3.3V -> 1.8V_VDDA either through generic
 * 16-pin U16 internally, or the real series path Q8 (3-pin) ->
 * 1.8V -> L1 (2-pin). Costs: Q8/L1 = 0.1+4+0.1+1+0.1+4+0.1+1 =
 * 10.4; U16 = 0.1+(4+120)+0.1+1 = 125.2. With avoidPowerGround the
 * intermediate 1.8V power net adds 50 to the Q8/L1 route (60.4);
 * endpoint rails are never penalized.
 */
function dualRailGraph(u16Part = 'GENERIC-16', u16Package = 'QFN-16') {
  const pins: PinSummary[] = [
    pin('U16', '1', '3.3V'),
    pin('U16', '2', '1.8V_VDDA'),
    ...Array.from({ length: 14 }, (_, i) => pin('U16', String(i + 3), null)),
    pin('Q8', '1', '3.3V'), pin('Q8', '2', '1.8V'), pin('Q8', '3', null),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
  ];
  return buildConnectivity({
    nets: ['3.3V', '1.8V', '1.8V_VDDA'].map(net),
    pins,
    bomRows: [
      bom('U16', u16Part, u16Package),
      bom('Q8', 'MOSFET', 'SOT-23'),
      bom('L1', 'INDUCTOR', '0805'),
    ],
    ipcGeometry: null, rawXml: null,
  });
}

describe('multi-pin IC hop penalty', () => {
  it('constant is 120, between power shortcut (50) and capacitor (400)', () => {
    expect(MULTI_PIN_IC_HOP_PENALTY).toBe(120);
  });

  it('Q8->1.8V->L1 beats generic 16-pin U16, avoidPowerGround off and on', () => {
    const g = dualRailGraph();
    const off = findAlternatePaths(g, '3.3V', '1.8V_VDDA', 3, {
      avoidPowerGround: false,
    });
    expect(off[0].steps.map((s) => s.label)).toContain('Q8');
    expect(off[0].steps.map((s) => s.label)).toContain('L1');
    expect(off[0].cost).toBeCloseTo(10.4, 6);
    expect(off[0].multiPinIcComponents).toEqual([]);
    const u16Alt = off.find((r) => r.steps.some((s) => s.label === 'U16'));
    expect(u16Alt).toBeDefined();
    expect(u16Alt!.cost).toBeCloseTo(125.2, 6);
    expect(u16Alt!.multiPinIcComponents).toEqual(['U16']);
    expect(u16Alt!.note).toContain('Dual-rail IC hop through U16');
    expect(u16Alt!.note).toContain('verify internally connected');
    expect(formatPathReport(u16Alt!, '3.3V', '1.8V_VDDA'))
      .toContain('Dual-rail IC hop: U16');

    const on = findAlternatePaths(g, '3.3V', '1.8V_VDDA', 3, {
      avoidPowerGround: true,
    });
    expect(on[0].steps.map((s) => s.label)).toContain('Q8');
    expect(on[0].steps.map((s) => s.label)).toContain('L1');
    expect(on[0].cost).toBeCloseTo(60.4, 6);
    const u16On = on.find((r) => r.steps.some((s) => s.label === 'U16'));
    expect(u16On).toBeDefined();
    expect(u16On!.cost).toBeCloseTo(125.2, 6);
    expect(u16On!.multiPinIcComponents).toEqual(['U16']);
  });

  it('LDO-keyword part (TPS7A LDO) is exempt; bare TPS7A20 is not', () => {
    const ldo = dualRailGraph('TPS7A20 LDO', 'WSON-8');
    const path = findPath(ldo, '3.3V', '1.8V_VDDA');
    expect(path.steps.map((s) => s.label)).toContain('U16');
    expect(path.cost).toBeCloseTo(5.2, 6);
    expect(path.multiPinIcComponents).toEqual([]);

    const bare = dualRailGraph('TPS7A20', 'WSON-8');
    const barePath = findPath(bare, '3.3V', '1.8V_VDDA', {
      bannedNodeIds: new Set(['comp:comp/Q8']),
    });
    expect(barePath.cost).toBeCloseTo(125.2, 6);
    expect(barePath.multiPinIcComponents).toEqual(['U16']);
  });

  it('LM358 (loose LM prefix, no keyword) is penalized', () => {
    const comp: MultiPinHopComponent = {
      refDes: 'U17', partNumber: 'LM358', packageName: 'SOIC-8',
      kind: 'ic', pinIds: Array.from({ length: 8 }, (_, i) => `p${i}`),
    };
    expect(hasRegulatorKeyword(comp)).toBe(false);
    expect(isMultiPinIcHop(comp)).toBe(true);
    expect(multiPinIcHopPenalty(comp)).toBe(120);
    for (const part of ['LT3080', 'ADP3338', 'TPS7A20', 'LM1117']) {
      expect(hasRegulatorKeyword({ partNumber: part, packageName: 'SOT-223' }))
        .toBe(false);
    }
  });

  it('regulator keywords are word-ish and pin-capped at 64', () => {
    const mk = (partNumber: string, pins: number): MultiPinHopComponent => ({
      refDes: 'U1', partNumber, packageName: 'QFN',
      kind: 'ic', pinIds: Array.from({ length: pins }, (_, i) => `p${i}`),
    });
    for (const part of [
      'XYZ LDO', 'TPS7A-LDO', 'DC-DC BUCK', 'BOOST CONVERTER',
      'PMIC-1', 'DCDC MODULE', 'VREG 3V3', 'VOLTAGE REGULATOR',
      'LOAD_SW IC', 'EFUSE 5A', 'eFuse',
    ]) {
      expect(isMultiPinIcHop(mk(part, 16)), part).toBe(false);
    }
    // Keyword buried in a longer alphanumeric token: not word-ish.
    expect(isMultiPinIcHop(mk('XYZLDO123', 16))).toBe(true);
    // Big SoC is never exempt by keyword alone.
    expect(isMultiPinIcHop(mk('PMIC SOC', 100))).toBe(true);
    expect(isMultiPinIcHop(mk('PMIC', 64))).toBe(false);
    expect(isMultiPinIcHop(mk('PMIC', 65))).toBe(true);
  });

  it('2/3/4-pin Q/L/R/F/FB/D keep base penalty only; thresholds', () => {
    const mk = (
      refDes: string, kind: string, pins: number,
    ): MultiPinHopComponent => ({
      refDes, partNumber: 'PART', packageName: 'PKG', kind,
      pinIds: Array.from({ length: pins }, (_, i) => `p${i}`),
    });
    for (const [ref, kind, pins] of [
      ['Q8', 'discrete', 3], ['L1', 'passive', 2], ['R1', 'passive', 2],
      ['F1', 'passive', 2], ['FB1', 'passive', 2], ['D1', 'discrete', 2],
      ['Q9', 'discrete', 4],
    ] as const) {
      expect(multiPinIcHopPenalty(mk(ref, kind, pins)), ref).toBe(0);
    }
    expect(isMultiPinIcHop(mk('U1', 'ic', 4))).toBe(false);
    expect(isMultiPinIcHop(mk('U1', 'ic', 5))).toBe(true);
    expect(isMultiPinIcHop(mk('J1', 'connector', 7))).toBe(false);
    expect(isMultiPinIcHop(mk('J1', 'connector', 8))).toBe(true);
  });

  it('start/goal components and explicit bridges are exempt', () => {
    const g = dualRailGraph();
    // Goal component: entering U16 costs base penalty only.
    const toU16 = findPath(g, '3.3V', 'U16');
    expect(toU16.cost).toBeCloseTo(4.1, 6);
    expect(toU16.multiPinIcComponents).toEqual([]);
    // Start component.
    const fromU16 = findPath(g, 'U16', '1.8V_VDDA');
    expect(fromU16.cost).toBeCloseTo(1.1, 6);
    expect(fromU16.multiPinIcComponents).toEqual([]);
    // Explicit bridge/via exemption by refDes and by component id.
    for (const spec of ['U16', 'comp/U16']) {
      const bridged = findPath(g, '3.3V', '1.8V_VDDA', {
        exemptComponentIds: new Set([spec]),
      });
      expect(bridged.steps.map((s) => s.label)).toContain('U16');
      expect(bridged.cost).toBeCloseTo(5.2, 6);
      expect(bridged.multiPinIcComponents).toEqual([]);
    }
    // A pin endpoint does NOT exempt its own component.
    const pinStart = findPath(g, 'U16.1', '1.8V_VDDA', {
      bannedNodeIds: new Set(['comp:comp/Q8']),
    });
    expect(pinStart.multiPinIcComponents).toEqual(['U16']);
    expect(pinStart.cost).toBeGreaterThan(120);
  });

  it('not-found result carries empty multiPinIcComponents', () => {
    const g = dualRailGraph();
    expect(findPath(g, 'NOPE', 'U16').multiPinIcComponents).toEqual([]);
  });
});
