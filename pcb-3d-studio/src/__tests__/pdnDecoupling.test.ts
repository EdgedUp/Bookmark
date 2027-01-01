import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import {
  classifyCap, parseCapacitanceF, runPdnDecouplingAudit,
} from '../plugins/pdn/pdnDecoupling';

function board(over: Partial<IpcBoardGeometry> = {}): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'GND_PLANE', 'PWR_PLANE', 'BOTTOM'],
    layerSides: {},
    profileOutline: [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 },
    ],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 80 },
    traces: [], polygons: [], pads: [], holes: [], components: [],
    packages: [], netPins: {},
    ...over,
  } as IpcBoardGeometry;
}
const comp = (refDes: string, x: number, y: number, part = '', packageRef = 'QFN') => ({
  refDes, part, packageRef, layerRef: 'TOP', side: 'TOP' as const,
  mountType: 'SMT', heightMm: null, x, y, rotationDeg: 0,
});
const pad = (ref: string, pin: string, net: string, x: number, y: number) => ({
  layerName: 'TOP', net, x, y, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5,
  componentRef: ref, pin,
});
const hole = (x: number, y: number, net: string) => ({
  name: `h${x}-${y}`, net, x, y, diameterMm: 0.3, padDiameterMm: 0.6,
  platingStatus: 'PLATED', fromLayer: 'TOP', toLayer: 'BOTTOM',
});
/** U1 load at (10,10) on +3V3/GND; decap C1 power pad at (cx,10). */
function loadBoard(cx: number, capPart = '100nF', extra: Partial<IpcBoardGeometry> = {}) {
  return board({
    components: [comp('U1', 10, 10), comp('C1', cx, 10, capPart, '0603')],
    pads: [
      pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
      pad('U1', '3', 'SIG_A', 12, 10),
      pad('C1', '1', '+3V3', cx, 10), pad('C1', '2', 'GND', cx + 1, 10),
    ],
    holes: [hole(cx + 1.5, 10, 'GND')],
    ...extra,
  });
}

describe('parseCapacitanceF / classifyCap', () => {
  it('parses common value strings, rejects ambiguous', () => {
    expect(parseCapacitanceF('100nF')).toBeCloseTo(1e-7);
    expect(parseCapacitanceF('0.1uF 0402')).toBeCloseTo(1e-7);
    expect(parseCapacitanceF('10µF/16V')).toBeCloseTo(1e-5);
    expect(parseCapacitanceF('4700pF')).toBeCloseTo(4.7e-9);
    expect(parseCapacitanceF('GRM155R71C104KA88')).toBeNull();
    expect(parseCapacitanceF('')).toBeNull();
    expect(classifyCap('10uF', '1206').capClass).toBe('bulk');
    expect(classifyCap('100nF', '0402').capClass).toBe('hf');
    expect(classifyCap('', '0603').capClass).toBe('hf');
    expect(classifyCap('', 'TANTALUM').capClass).toBe('bulk');
    expect(classifyCap('', 'QFN').capClass).toBe('unknown');
    expect(parseCapacitanceF('4u7')).toBeCloseTo(4.7e-6);
    expect(parseCapacitanceF('4n7')).toBeCloseTo(4.7e-9);
    expect(parseCapacitanceF('0u1')).toBeCloseTo(1e-7);
    expect(parseCapacitanceF('10u-0603')).toBeCloseTo(1e-5);
    expect(parseCapacitanceF('104F 100nF')).toBeCloseTo(1e-7);
    expect(parseCapacitanceF('ABC1F')).toBeNull();
    expect(parseCapacitanceF('100MF16V')).toBeNull();
    expect(parseCapacitanceF('0R1uF')).toBeNull();
    expect(classifyCap('', 'SMC0402').capClass).toBe('hf');
    expect(classifyCap('', '1005').capClass).toBe('hf');
    expect(classifyCap('', '0805').capClass).toBe('unknown');
  });
});

describe('runPdnDecouplingAudit', () => {
  it('close decap passes; far decap flags load-distance severe', () => {
    const ok = runPdnDecouplingAudit(loadBoard(12));
    expect(ok.byCategory['load-distance']).toBe(0);
    expect(ok.stats.decaps).toBe(1);
    expect(ok.rails[0].rail).toBe('+3V3');
    const far = runPdnDecouplingAudit(loadBoard(40));
    const f = far.findings.find((x) => x.category === 'load-distance');
    expect(f?.severity).toBe('severe');
    expect(f?.capRefDes).toBe('C1');
    expect(f?.measuredMm).toBeCloseTo(30);
    expect(far.score).toBeLessThan(100);
  });

  it('load with no decap on rail is severe, measured null', () => {
    const g = loadBoard(12);
    g.components = g.components.filter((c) => c.refDes !== 'C1');
    g.pads = g.pads.filter((p) => p.componentRef !== 'C1');
    const r = runPdnDecouplingAudit(g);
    const f = r.findings.find((x) => x.category === 'load-distance');
    expect(f?.severity).toBe('severe');
    expect(f?.measuredMm).toBeNull();
    expect(r.rails[0].loadsWithoutCap).toBe(1);
  });

  it('cap ground stub flags cap-return; via-in-pad passes', () => {
    const stub = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      holes: [hole(30, 10, 'GND')],
      // Remove U1 ground pad proximity: move it far via extra pad set.
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 60),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
    }));
    expect(stub.byCategory['cap-return']).toBe(1);
    const vip = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      holes: [hole(13, 10, 'GND')],
    }));
    expect(vip.byCategory['cap-return']).toBe(0);
  });

  it('close cap with long ground return flags loop-inductance', () => {
    const r = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      holes: [hole(25, 10, 'GND')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 60),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
    }));
    expect(r.byCategory['loop-inductance']).toBe(1);
    expect(r.findings.find((f) => f.category === 'loop-inductance')?.loopNh)
      .toBeGreaterThan(5);
  });

  it('misconnected cap info; signal-signal AC cap silent', () => {
    const r = runPdnDecouplingAudit(board({
      components: [comp('C1', 10, 10, '100nF', '0603'), comp('C2', 20, 10, '100nF', '0603')],
      pads: [
        pad('C1', '1', '+3V3', 10, 10), pad('C1', '2', '+5V', 11, 10),
        pad('C2', '1', 'SIG_A', 20, 10), pad('C2', '2', 'SIG_B', 21, 10),
      ],
    }));
    expect(r.byCategory['cap-misconnected']).toBe(1);
    expect(r.stats.decaps).toBe(0);
  });

  it('rail coverage: ratio, bulk and HF mix', () => {
    const comps = [comp('C1', 12, 10, '100nF', '0603')];
    const pads = [
      pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
    ];
    for (let i = 1; i <= 4; i++) {
      comps.push(comp(`U${i}`, 10 + i * 3, 10));
      pads.push(pad(`U${i}`, '1', '+3V3', 10 + i * 3, 10));
      pads.push(pad(`U${i}`, '2', 'GND', 10 + i * 3, 12));
    }
    const r = runPdnDecouplingAudit(board({
      components: comps, pads, holes: [hole(13.5, 10, 'GND')],
    }));
    // 1 cap / 4 loads < 0.5 ratio + no bulk.
    expect(r.byCategory['rail-coverage']).toBe(2);
    expect(r.rails[0].hfCaps).toBe(1);
    expect(r.rails[0].knownCapacitanceF).toBeCloseTo(1e-7);
  });

  it('plane-pair: power pour without adjacent ground pour', () => {
    const plane = (layerName: string, net: string) => ({
      layerName, net,
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
    });
    const bad = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      polygons: [plane('PWR_PLANE', '+3V3'), plane('TOP', 'SIG_A')],
    }));
    expect(bad.byCategory['plane-pair']).toBe(1);
    const good = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      polygons: [plane('PWR_PLANE', '+3V3'), plane('GND_PLANE', 'GND')],
    }));
    expect(good.byCategory['plane-pair']).toBe(0);
  });

  it('what-if depop: removing only decap flags depop-impact severe', () => {
    const r = runPdnDecouplingAudit(loadBoard(12), {
      removedRefDes: new Set(['C1']),
    });
    expect(r.stats.whatIf).toBe(true);
    expect(r.stats.removedDecaps).toBe(1);
    expect(r.byCategory['depop-impact']).toBe(1);
    expect(r.findings.find((f) => f.category === 'depop-impact')?.severity)
      .toBe('severe');
  });

  it('what-if depop: nearest cap removed, next beyond severe warns', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'),
        comp('C2', 50, 10, '100nF', '0603'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('C2', '1', '+3V3', 50, 10), pad('C2', '2', 'GND', 51, 10),
      ],
      holes: [hole(13.5, 10, 'GND'), hole(51.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g, { removedRefDes: new Set(['C1']) });
    const f = r.findings.find((x) => x.category === 'depop-impact');
    expect(f?.severity).toBe('severe');
    expect(f?.capRefDes).toBe('C2');
  });

  it('null geometry honest; deterministic; thresholds sanitized', () => {
    const r = runPdnDecouplingAudit(null);
    expect(r.findings).toHaveLength(0);
    expect(r.caveats.join(' ')).toMatch(/No parsed IPC/);
    const g = loadBoard(40);
    const a = runPdnDecouplingAudit(g).findings.map((f) => f.id + f.category);
    const b = runPdnDecouplingAudit(g).findings.map((f) => f.id + f.category);
    expect(a).toEqual(b);
    const weird = runPdnDecouplingAudit(g, {
      thresholds: { capWarnMm: NaN, capSevereMm: 1 },
    });
    expect(weird.thresholds.capWarnMm).toBe(5);
    expect(weird.thresholds.capSevereMm).toBeGreaterThanOrEqual(5);
  });

  it('ground-domain preference: same-domain cap wins at equal distance', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 16, 10, '100nF', '0603'),
        comp('C2', 4, 10, '100nF', '0603'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'AGND', 10, 12),
        pad('C1', '1', '+3V3', 16, 10), pad('C1', '2', 'DGND', 17, 10),
        pad('C2', '1', '+3V3', 4, 10), pad('C2', '2', 'AGND', 3, 10),
      ],
      holes: [hole(17.5, 10, 'DGND'), hole(2.5, 10, 'AGND')],
    });
    const r = runPdnDecouplingAudit(g, { thresholds: { capWarnMm: 5 } });
    const f = r.findings.find((x) => x.category === 'load-distance');
    expect(f?.capRefDes).toBe('C2');
  });

  it('panel instances: same refDes caps counted per instance', () => {
    const instPad = (ref: string, pin: string, net: string, x: number, y: number, inst: string) =>
      ({ ...pad(ref, pin, net, x, y), stepInstance: inst });
    const g = board({
      components: [
        { ...comp('U1', 10, 10), stepInstance: 'A' },
        { ...comp('C1', 12, 10, '100nF', '0603'), stepInstance: 'A' },
        { ...comp('C1', 60, 10, '100nF', '0603'), stepInstance: 'B' },
      ],
      pads: [
        instPad('U1', '1', '+3V3', 10, 10, 'A'), instPad('U1', '2', 'GND', 10, 12, 'A'),
        instPad('C1', '1', '+3V3', 12, 10, 'A'), instPad('C1', '2', 'GND', 13, 10, 'A'),
        instPad('C1', '1', '+3V3', 60, 10, 'B'), instPad('C1', '2', 'GND', 61, 10, 'B'),
      ],
      holes: [hole(13.5, 10, 'GND'), hole(61.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.stats.decaps).toBe(2);
    expect(r.byCategory['load-distance']).toBe(0);
  });

  it('testcase10 sample runs within budget', () => {
    const xml = readFileSync(
      join(__dirname, '../../public/samples/testcase10-RevC-Full.xml'), 'utf8');
    const geo = parseIpc2581Geometry(xml);
    const t0 = Date.now();
    const r = runPdnDecouplingAudit(geo);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.score).not.toBeNull();
    expect(r.score!).toBeGreaterThanOrEqual(0);
    expect(r.score!).toBeLessThanOrEqual(100);
    // Sample load/decap rail names are disjoint: findings must
    // not claim high confidence (alias-split caveat path).
    const noCap = r.findings.filter((f) => f.category === 'load-distance'
      && f.measuredMm === null);
    if (noCap.length) {
      expect(noCap.every((f) => f.confidence === 'low')).toBe(true);
    }
    // SMC0402 x49 + SMC0805 x3 are capacitors in the sample.
    expect(r.stats.capacitors).toBeGreaterThan(0);
  });
});

describe('PDN review regressions', () => {
  it('multi-cluster load: far pin cluster flags despite near cap', () => {
    const g = board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', '+3V3', 90, 10),
        pad('U1', '3', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    const f = r.findings.find((x) => x.category === 'load-distance');
    expect(f?.severity).toBe('severe');
    expect(f?.measuredMm).toBeCloseTo(78);
    expect(r.rails[0].worstLoadDistanceMm).toBeCloseTo(78);
  });

  it('common rail names AVDD/DVSS are audited, not invisible', () => {
    const g = board({
      components: [comp('U1', 10, 10), comp('C1', 60, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', 'AVDD', 10, 10), pad('U1', '2', 'DVSS', 10, 12),
        pad('C1', '1', 'AVDD', 60, 10), pad('C1', '2', 'DVSS', 61, 10),
      ],
      holes: [hole(61.5, 10, 'DVSS')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.stats.rails).toBe(1);
    expect(r.stats.decaps).toBe(1);
    expect(r.byCategory['load-distance']).toBe(1);
  });

  it('return stub: neighbor cap pad, NPTH, removed part do not mask; pour does', () => {
    const base = (extra: Partial<IpcBoardGeometry>) => board({
      components: [
        comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'),
        comp('C2', 14, 10, '100nF', '0603'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 60),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('C2', '1', '+3V3', 14, 10), pad('C2', '2', 'GND', 13.8, 10),
      ],
      holes: [hole(90, 10, 'GND')],
      ...extra,
    });
    // Neighboring cap ground pads are not plane returns.
    expect(runPdnDecouplingAudit(base({})).byCategory['cap-return']).toBe(2);
    // Non-plated hole at the pad is not a return via.
    const npth = base({
      holes: [{ ...hole(13, 10, 'GND'), platingStatus: 'NON_PLATED' }],
    });
    expect(runPdnDecouplingAudit(npth).byCategory['cap-return']).toBe(2);
    // Ground pour containing the pads AND a tied via is a return.
    const pour = base({
      holes: [hole(15, 10, 'GND')],
      polygons: [{
        layerName: 'TOP', net: 'GND',
        points: [{ x: 11, y: 8 }, { x: 16, y: 8 }, { x: 16, y: 12 }, { x: 11, y: 12 }],
      }],
    });
    expect(runPdnDecouplingAudit(pour).byCategory['cap-return']).toBe(0);
  });

  it('blind via not reaching cap layer does not count as return', () => {
    const g = board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 60),
        { ...pad('C1', '1', '+3V3', 12, 10), layerName: 'BOTTOM' },
        { ...pad('C1', '2', 'GND', 13, 10), layerName: 'BOTTOM' },
      ],
      holes: [{ ...hole(13.2, 10, 'GND'), fromLayer: 'TOP', toLayer: 'GND_PLANE' }],
    });
    expect(runPdnDecouplingAudit(g).byCategory['cap-return']).toBe(1);
  });

  it('panel instances isolated; loads counted per instance', () => {
    const ip = (ref: string, pin: string, net: string, x: number, y: number, inst: string) =>
      ({ ...pad(ref, pin, net, x, y), stepInstance: inst });
    const g = board({
      components: [
        { ...comp('U1', 99, 10), stepInstance: 'A' },
        { ...comp('U1', 60, 10), stepInstance: 'B' },
        { ...comp('C1', 101, 10, '100nF', '0603'), stepInstance: 'B' },
        { ...comp('C1', 62, 10, '100nF', '0603'), stepInstance: 'B' },
      ],
      pads: [
        ip('U1', '1', '+3V3', 99, 10, 'A'), ip('U1', '2', 'GND', 99, 12, 'A'),
        ip('U1', '1', '+3V3', 60, 10, 'B'), ip('U1', '2', 'GND', 60, 12, 'B'),
        ip('C1', '1', '+3V3', 101, 10, 'B'), ip('C1', '2', 'GND', 102, 10, 'B'),
        ip('C1', '1', '+3V3', 62, 10, 'B'), ip('C1', '2', 'GND', 63, 10, 'B'),
      ],
      holes: [
        { ...hole(102.5, 10, 'GND'), stepInstance: 'B' },
        { ...hole(63.5, 10, 'GND'), stepInstance: 'B' },
      ],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.stats.loads).toBe(2);
    expect(r.rails[0].loads).toBe(2);
    // Instance A load has no cap in its own instance.
    expect(r.byCategory['load-distance']).toBe(1);
  });

  it('same-net cap flagged; multi-terminal cap decomposes', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 20, 10, '100nF', '0603'),
        comp('C2', 12, 10, '100nF', '0603'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 20, 10), pad('C1', '2', '+3V3', 21, 10),
        pad('C2', '1', '+3V3', 12, 10), pad('C2', '2', 'GND', 13, 10),
        pad('C2', '3', 'GND', 12, 11),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['cap-misconnected']).toBe(1);
    expect(r.stats.decaps).toBe(1);
    expect(r.byCategory['load-distance']).toBe(0);
  });

  it('bulk-only and pF-only caps do not satisfy a load', () => {
    const bulk = runPdnDecouplingAudit(loadBoard(12, '1000uF'));
    expect(bulk.byCategory['load-distance']).toBe(1);
    const tiny = runPdnDecouplingAudit(loadBoard(12, '10pF'));
    expect(tiny.byCategory['load-distance']).toBe(1);
    const mid = runPdnDecouplingAudit(loadBoard(12, '470nF'));
    expect(mid.byCategory['rail-coverage']).toBe(0);
  });

  it('ferrite-split rail aliases to the decap rail', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'),
        comp('FB1', 20, 10, 'ferrite bead', '0603'),
      ],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', 'VCC', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('FB1', '1', 'VCC', 20, 10), pad('FB1', '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['load-distance']).toBe(0);
    expect(r.rails).toHaveLength(1);
  });

  it('plane-pair: corner fragment does not reference the rail pour', () => {
    const plane = (layerName: string, net: string, x0: number, x1: number) => ({
      layerName, net,
      points: [{ x: x0, y: 0 }, { x: x1, y: 0 }, { x: x1, y: 80 }, { x: x0, y: 80 }],
    });
    const frag = runPdnDecouplingAudit(loadBoard(12, '100nF', {
      polygons: [plane('PWR_PLANE', '+3V3', 0, 100), plane('GND_PLANE', 'GND', 99, 100)],
    }));
    expect(frag.byCategory['plane-pair']).toBe(1);
  });

  it('depop crossing warn (not only severe) and class loss flag', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'),
        comp('C2', 19, 10, '10uF', '1206'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('C2', '1', '+3V3', 19, 10), pad('C2', '2', 'GND', 20, 10),
      ],
      holes: [hole(13.5, 10, 'GND'), hole(20.5, 10, 'GND')],
    });
    // Removing HF C1: next adequate cap is none (C2 bulk) + class loss.
    const r = runPdnDecouplingAudit(g, { removedRefDes: new Set(['C1']) });
    expect(r.byCategory['depop-impact']).toBeGreaterThanOrEqual(1);
  });

  it('score null with no loads; single no-cap load capped at 49', () => {
    expect(runPdnDecouplingAudit(board({})).score).toBeNull();
    const g = loadBoard(12);
    g.components = g.components.filter((c) => c.refDes !== 'C1');
    g.pads = g.pads.filter((p) => p.componentRef !== 'C1');
    expect(runPdnDecouplingAudit(g).score).toBeLessThanOrEqual(49);
  });

  it('threshold caps: absurd warn distance cannot disable audit', () => {
    const r = runPdnDecouplingAudit(loadBoard(40), {
      thresholds: { capWarnMm: 1e9, capSevereMm: 1e9 },
    });
    expect(r.thresholds.capWarnMm).toBeLessThanOrEqual(100);
    expect(r.byCategory['load-distance']).toBe(0); // 30mm < capped 100mm warn
    const r2 = runPdnDecouplingAudit(loadBoard(40), {
      thresholds: { capWarnMm: 1e9 },
    });
    expect(r2.thresholds.capSevereMm).toBeGreaterThanOrEqual(r2.thresholds.capWarnMm);
  });
});

describe('PDN review regressions (alias order / instance / adequacy)', () => {
  it('.1uF parses as 100 nF HF, not 1 uF bulk', () => {
    expect(parseCapacitanceF('.1uF')).toBeCloseTo(1e-7);
    expect(parseCapacitanceF('.01uF')).toBeCloseTo(1e-8);
    expect(classifyCap('.1uF', '0603').capClass).toBe('hf');
  });
  it('alias canonical name independent of which side is seen first', () => {
    const g = board({
      components: [
        comp('FB1', 20, 10, 'ferrite bead', '0603'),
        comp('C1', 12, 10, '100nF', '0603'), comp('U1', 10, 10),
      ],
      pads: [
        pad('FB1', '1', '+3V3', 20, 10), pad('FB1', '2', 'FILT_3V3', 21, 10),
        pad('C1', '1', 'FILT_3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['load-distance']).toBe(0);
    expect(r.rails).toHaveLength(1);
  });
  it('identity panel instance cannot borrow another instance decap', () => {
    const g = loadBoard(12);
    g.components = g.components.map((c) => (c.refDes === 'C1'
      ? { ...c, stepInstance: 'board[1,0]' } : c));
    g.pads = g.pads.map((p) => (p.componentRef === 'C1'
      ? { ...p, stepInstance: 'board[1,0]' } : p));
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['load-distance']).toBe(1);
  });
  it('unknown large-package cap is not adequate HF; charger IC is not a decap', () => {
    const big = runPdnDecouplingAudit(loadBoard(12, 'GRM32ER71A476KE15', {
      components: [comp('U1', 10, 10), comp('C1', 12, 10, 'GRM32ER71A476KE15', '1210')],
    }));
    expect(big.byCategory['load-distance']).toBe(1);
    const charger = board({
      components: [comp('U1', 10, 10, 'capacitor charger IC')],
      pads: [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)],
      holes: [hole(11, 10, 'GND')],
    });
    const r = runPdnDecouplingAudit(charger);
    expect(r.stats.decaps).toBe(0);
    expect(r.byCategory['load-distance']).toBe(1);
  });
  it('isolated ground pour island is not a perfect return', () => {
    const g = loadBoard(12, '100nF', {
      holes: [hole(90, 70, 'GND')],
      polygons: [{
        layerName: 'TOP', net: 'GND',
        points: [{ x: 11, y: 8 }, { x: 16, y: 8 }, { x: 16, y: 12 }, { x: 11, y: 12 }],
      }],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['cap-return']).toBe(1);
  });
  it('loop-aware cap choice: farther cap with via beats near cap with long stub', () => {
    const g = board({
      components: [
        comp('U1', 10, 10), comp('C1', 11, 10, '100nF', '0603'),
        comp('C2', 12, 14, '100nF', '0603'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 11, 10), pad('C1', '2', 'GND', 11, 20),
        pad('C2', '1', '+3V3', 12, 14), pad('C2', '2', 'GND', 13, 14),
      ],
      holes: [hole(13.5, 14, 'GND')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['loop-inductance']).toBe(0);
  });
  it('all loads warned does not score in the 90s', () => {
    const components = []; const pads = []; const holes = [];
    for (let i = 0; i < 40; i++) {
      const x = 10 + (i % 10) * 20; const y = 10 + Math.floor(i / 10) * 20;
      components.push(comp(`U${i + 1}`, x, y), comp(`C${i + 1}`, x + 7, y, '100nF', '0603'));
      pads.push(
        pad(`U${i + 1}`, '1', '+3V3', x, y), pad(`U${i + 1}`, '2', 'GND', x, y + 2),
        pad(`C${i + 1}`, '1', '+3V3', x + 7, y), pad(`C${i + 1}`, '2', 'GND', x + 8, y),
      );
      holes.push(hole(x + 8.5, y, 'GND'));
    }
    const r = runPdnDecouplingAudit(board({ components, pads, holes }));
    expect(r.counts.warning).toBeGreaterThanOrEqual(40);
    expect(r.score).toBeLessThan(75);
  });
});

describe('PDN review round 3 regressions', () => {
  const aliasBoard = (linkRef: string, linkPart: string) => board({
    components: [
      comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'),
      comp(linkRef, 20, 10, linkPart, '0603'),
    ],
    pads: [
      pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
      pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      pad(linkRef, '1', '+3V3', 20, 10), pad(linkRef, '2', 'VCC_FILT', 21, 10),
    ],
    holes: [hole(13.5, 10, 'GND')],
  });
  it('ordinary resistor/inductor values do not alias rails; 0-ohm does', () => {
    for (const [ref, part] of [
      ['R5', '100 ohm'], ['R5', '10R'], ['R5', '0.1 ohm'],
      ['L1', '0.47uH'], ['L1', '10uH'],
    ] as const) {
      const r = runPdnDecouplingAudit(aliasBoard(ref, part));
      expect(r.byCategory['load-distance'], `${ref} ${part}`).toBe(1);
      expect(r.score).toBeLessThanOrEqual(49);
    }
    for (const part of ['0 ohm', '0R', '0R0', '0']) {
      const r = runPdnDecouplingAudit(aliasBoard('R5', part));
      expect(r.byCategory['load-distance'], part).toBe(0);
    }
  });

  it('capacitor array CA1 is a decap, not a load', () => {
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CA1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CA1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const r = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CA1', 13, 10, '4x100nF array', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(r.stats.decaps).toBe(4);
    expect(r.stats.loads).toBe(1);
    expect(r.byCategory['load-distance']).toBe(0);
  });

  it('small-chip >=1uF ceramic satisfies a load; large bulk does not', () => {
    expect(runPdnDecouplingAudit(loadBoard(12, '1uF'))
      .byCategory['load-distance']).toBe(0);
    expect(runPdnDecouplingAudit(loadBoard(12, '10uF'))
      .byCategory['load-distance']).toBe(0);
    const tantalum = board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '10uF tantalum', '7343')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(tantalum)
      .byCategory['load-distance']).toBe(1);
  });

  it('chassis Y-cap is not circuit decoupling', () => {
    const g = board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'DGND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'CHASSIS', 13, 10),
      ],
      holes: [hole(13.5, 10, 'CHASSIS')],
    });
    const r = runPdnDecouplingAudit(g);
    expect(r.byCategory['load-distance']).toBe(1);
    expect(r.stats.decaps).toBe(0);
    expect(r.findings.some((f) => f.category === 'cap-misconnected'
      && /Y-cap/.test(f.evidence))).toBe(true);
  });

  it('capacitance thousands separators and farad scan-continue', () => {
    expect(parseCapacitanceF('4,700uF')).toBeCloseTo(4.7e-3);
    expect(parseCapacitanceF('1,000uF')).toBeCloseTo(1e-3);
    expect(parseCapacitanceF('104F 1F')).toBeCloseTo(1);
  });

  it('pour-heavy board stays within perf budget', () => {
    const polygons = [];
    for (let i = 0; i < 800; i++) {
      const x = (i % 40) * 10; const y = Math.floor(i / 40) * 10;
      const rect = (net: string, layerName: string, dx = 0, dy = 0, w = 9) => ({
        net, layerName,
        points: [
          { x: x + dx, y: y + dy }, { x: x + dx + w, y: y + dy },
          { x: x + dx + w, y: y + dy + w }, { x: x + dx, y: y + dy + w },
        ],
      });
      polygons.push(rect('+3V3', 'PWR_PLANE'));
      polygons.push(rect('GND', 'GND_PLANE'));
      polygons.push({ ...rect('GND', 'GND_PLANE', 2, 2, 1), isHole: true });
    }
    const components = []; const pads = []; const holes = [];
    for (let i = 0; i < 200; i++) {
      const x = 5 + (i % 20) * 18; const y = 5 + Math.floor(i / 20) * 25;
      components.push(comp(`U${i + 1}`, x, y), comp(`C${i + 1}`, x + 3, y, '100nF', '0603'));
      pads.push(
        pad(`U${i + 1}`, '1', '+3V3', x, y), pad(`U${i + 1}`, '2', 'GND', x, y + 2),
        pad(`C${i + 1}`, '1', '+3V3', x + 3, y), pad(`C${i + 1}`, '2', 'GND', x + 4, y),
      );
      holes.push(hole(x + 4.5, y, 'GND'));
    }
    const t0 = performance.now();
    const r = runPdnDecouplingAudit(board({ polygons, components, pads, holes }));
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.stats.loads).toBe(200);
  });
});

describe('PDN review cycle-3 regressions', () => {
  it('0R00 / 0.0 ohm alias; chassis GND variants are Y-caps; CN array decaps', () => {
    const alias = (ref: string, part: string) => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, '0603')],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    for (const part of ['0R00', '0.0 ohm', '0.00 ohm']) {
      expect(runPdnDecouplingAudit(alias('R5', part))
        .byCategory['load-distance'], part).toBe(0);
    }
    expect(runPdnDecouplingAudit(alias('LINK1', '0R0'))
      .byCategory['load-distance']).toBe(0);
    for (const gnd of ['CHASSISGND', 'EARTHGND', 'FGND', 'FRAME_GND', 'EGND', 'SAFETY_GND']) {
      const r = runPdnDecouplingAudit(board({
        components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
        pads: [
          pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'DGND', 10, 12),
          pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', gnd, 13, 10),
        ],
        holes: [hole(13.5, 10, gnd)],
      }));
      expect(r.byCategory['load-distance'], gnd).toBe(1);
      expect(r.stats.decaps, gnd).toBe(0);
    }
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, '4x100nF array', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.stats.decaps).toBe(4);
    expect(cn.byCategory['load-distance']).toBe(0);
    expect(parseCapacitanceF('0603,100nF')).toBeCloseTo(1e-7, 12);
    expect(parseCapacitanceF('1,000,000pF')).toBeCloseTo(1e-6, 12);
  });

  it('isolated island pour with many vias stays within perf budget', () => {
    const ring = [];
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      ring.push({ x: 50 + Math.cos(a) * 40, y: 40 + Math.sin(a) * 30 });
    }
    const components = []; const pads = []; const holes = [];
    for (let i = 0; i < 200; i++) {
      const x = 20 + (i % 20) * 3; const y = 20 + Math.floor(i / 20) * 4;
      components.push(comp(`U${i + 1}`, x, y), comp(`C${i + 1}`, x + 1, y, '100nF', '0603'));
      pads.push(
        pad(`U${i + 1}`, '1', '+3V3', x, y), pad(`U${i + 1}`, '2', 'GND', x, y + 1),
        pad(`C${i + 1}`, '1', '+3V3', x + 1, y), pad(`C${i + 1}`, '2', 'GND', x + 1.5, y),
      );
    }
    for (let i = 0; i < 5000; i++) {
      holes.push(hole(5 + (i % 100) * 0.9, 5 + Math.floor(i / 100) * 1.5, 'GND'));
    }
    const t0 = performance.now();
    runPdnDecouplingAudit(board({
      components, pads, holes,
      polygons: [{ layerName: 'TOP', net: 'GND', points: ring }],
    }));
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('PDN review cycle-4 regressions', () => {
  it('secondary specs do not alias; header-mount cap array decaps', () => {
    const alias = (ref: string, part: string) => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, '0603')],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    for (const [ref, part] of [
      ['L1', '10uH DCR 0.0 ohm'], ['R5', '0R01'], ['R5', '0R001'],
    ] as const) {
      expect(runPdnDecouplingAudit(alias(ref, part))
        .byCategory['load-distance'], `${ref} ${part}`).toBe(1);
    }
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, 'capacitor array, header mount', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.stats.decaps).toBe(4);
    expect(cn.byCategory['load-distance']).toBe(0);
  });

  it('many overlapping board-sized pours stay within perf budget', () => {
    const polygons = [];
    for (let i = 0; i < 500; i++) {
      polygons.push({
        net: '+3V3', layerName: 'PWR_PLANE',
        points: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 500 }, { x: 0, y: 500 }],
      });
      polygons.push({
        net: 'GND', layerName: 'GND_PLANE',
        points: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 500 }, { x: 0, y: 500 }],
      });
    }
    const t0 = performance.now();
    runPdnDecouplingAudit(board({
      polygons,
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    }));
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('PDN review cycle-5 regressions', () => {
  it('jumper footprint with real resistor and DCR specs do not alias', () => {
    const alias = (ref: string, part: string, pkg = '0603') => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, pkg)],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(alias('R5', '100 ohm', 'JUMPER_0603'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('L1', '4u7 DCR 0.0 ohm'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('R5', '0R0J'))
      .byCategory['load-distance']).toBe(0);
    expect(parseCapacitanceF('1,000uF16V')).toBeCloseTo(1e-3, 9);
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, '4x100nF header mount', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.stats.decaps).toBe(4);
    expect(cn.byCategory['load-distance']).toBe(0);
  });

  it('uncovered duplicate big pours stay within perf budget', () => {
    const polygons = [];
    for (let i = 0; i < 500; i++) {
      polygons.push({
        net: '+3V3', layerName: 'PWR_PLANE',
        points: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 500 }, { x: 0, y: 500 }],
      });
      polygons.push({
        net: 'GND', layerName: 'GND_PLANE',
        points: [{ x: 600, y: 0 }, { x: 1100, y: 0 }, { x: 1100, y: 500 }, { x: 600, y: 500 }],
      });
    }
    const t0 = performance.now();
    const r = runPdnDecouplingAudit(board({
      polygons,
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    }));
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.byCategory['plane-pair']).toBe(1);
  });
});

describe('PDN review cycle-6 regressions', () => {
  it('resistor notation and ferrite keyword do not alias real parts', () => {
    const alias = (ref: string, part: string, pkg = '0603') => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, pkg)],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    for (const part of ['100R', '4k7', '0R1', '0.1 ohm', '100mohm']) {
      expect(runPdnDecouplingAudit(alias('R5', part, 'JUMPER_0603'))
        .byCategory['load-distance']).toBe(1);
    }
    expect(runPdnDecouplingAudit(alias('R5', '100 ohm', 'FERRITE_0603'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('L1', '10uH ferrite core'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('FB1', 'ferrite bead 600 ohm'))
      .byCategory['load-distance']).toBe(0);
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CA1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CA1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const ca = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CA1', 13, 10, 'cable assembly 100nF', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(ca.stats.decaps).toBe(0);
  });

  it('near-duplicate big pours stay within perf budget', () => {
    const polygons = [];
    for (let i = 0; i < 200; i++) {
      const o = i * 0.01;
      polygons.push({
        net: 'GND', layerName: 'TOP',
        points: [{ x: o, y: 0 }, { x: 500 + o, y: 0 }, { x: 500 + o, y: 500 }, { x: o, y: 500 }],
      });
    }
    const components = [comp('U1', 10, 10)];
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    const holes = [];
    for (let i = 0; i < 200; i++) {
      components.push(comp(`C${i + 1}`, 20 + i, 20, '100nF', '0603'));
      pads.push(pad(`C${i + 1}`, '1', '+3V3', 20 + i, 20));
      pads.push(pad(`C${i + 1}`, '2', 'GND', 21 + i, 20));
    }
    for (let i = 0; i < 5000; i++) holes.push(hole(i % 500, Math.floor(i / 500) * 10, 'GND'));
    const t0 = performance.now();
    runPdnDecouplingAudit(board({ polygons, components, pads, holes }));
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('PDN review cycle-7 regressions', () => {
  it('ohm symbol, thousands, FB/JP values, plural non-cap nouns', () => {
    const alias = (ref: string, part: string, pkg = '0603') => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, pkg)],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(alias('R5', '100Ω', 'JUMPER_0603'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('R5', '1,000 ohm', 'JUMPER_0603'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('R5', '0Ω'))
      .byCategory['load-distance']).toBe(0);
    expect(runPdnDecouplingAudit(alias('JP1', '100 ohm'))
      .byCategory['load-distance']).toBe(1);
    expect(runPdnDecouplingAudit(alias('FB1', '10uH ferrite core'))
      .byCategory['load-distance']).toBe(1);
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, 'MLCC connectors', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.stats.decaps).toBe(0);
  });

  it('many-vertex near-duplicate pours stay within perf budget', () => {
    const polygons = [];
    for (let i = 0; i < 500; i++) {
      const o = i * 0.01;
      const points = [];
      for (let k = 0; k < 360; k++) {
        const a = (k / 360) * Math.PI * 2;
        points.push({ x: 250 + o + Math.cos(a) * 240, y: 250 + Math.sin(a) * 240 });
      }
      polygons.push({ net: 'GND', layerName: 'TOP', points });
    }
    const components = [comp('U1', 10, 10)];
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    const holes = [];
    for (let i = 0; i < 200; i++) {
      components.push(comp(`C${i + 1}`, 20 + i, 20, '100nF', '0603'));
      pads.push(pad(`C${i + 1}`, '1', '+3V3', 20 + i, 20));
      pads.push(pad(`C${i + 1}`, '2', 'GND', 21 + i, 20));
    }
    for (let i = 0; i < 5000; i++) holes.push(hole(i % 500, Math.floor(i / 500) * 10, 'GND'));
    const t0 = performance.now();
    runPdnDecouplingAudit(board({ polygons, components, pads, holes }));
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('PDN review cycle-8 regressions', () => {
  it('trailing-zero sub-ohm vetoed; bulk array elements adequate', () => {
    const alias = (ref: string, part: string, pkg = '0603') => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, pkg)],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(alias('JP1', '0.10 ohm'))
      .byCategory['load-distance']).toBe(1);
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, '4x10uF array', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.byCategory['load-distance']).toBe(0);
  });
});

describe('PDN review cycle-9 regressions', () => {
  it('milliohm R-notation vetoed; single-pair array not adequate', () => {
    const alias = (ref: string, part: string, pkg = '0603') => board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp(ref, 20, 10, part, pkg)],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad(ref, '1', '+3V3', 20, 10), pad(ref, '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(alias('JP1', '100mR'))
      .byCategory['load-distance']).toBe(1);
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 12, 10, '10uF capacitor array', '7343')],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('CN1', '1', '+3V3', 12, 10), pad('CN1', '2', 'GND', 13, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    }));
    expect(cn.byCategory['load-distance']).toBe(1);
  });
});

describe('PDN review cycle-10 regressions', () => {
  it('underscore header veto, spaced milliohm, multi-rail array', () => {
    const pads = [pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12)];
    for (let i = 0; i < 4; i++) {
      pads.push(pad('CN1', `${i * 2 + 1}`, '+3V3', 12 + i, 10));
      pads.push(pad('CN1', `${i * 2 + 2}`, 'GND', 12 + i, 11));
    }
    const cn = runPdnDecouplingAudit(board({
      components: [comp('U1', 10, 10), comp('CN1', 13, 10, 'MLCC_header', '1206x4')],
      pads, holes: [hole(13, 11.5, 'GND')],
    }));
    expect(cn.stats.decaps).toBe(0);
    const alias = board({
      components: [comp('U1', 10, 10), comp('C1', 12, 10, '100nF', '0603'), comp('JP1', 20, 10, '100 mR')],
      pads: [
        pad('U1', '1', 'VCC_FILT', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('C1', '1', '+3V3', 12, 10), pad('C1', '2', 'GND', 13, 10),
        pad('JP1', '1', '+3V3', 20, 10), pad('JP1', '2', 'VCC_FILT', 21, 10),
      ],
      holes: [hole(13.5, 10, 'GND')],
    });
    expect(runPdnDecouplingAudit(alias).byCategory['load-distance']).toBe(1);
    const multi = runPdnDecouplingAudit(board({
      components: [
        comp('U1', 10, 10), comp('U2', 30, 10),
        comp('CN1', 20, 10, '4x10uF array', '1206x4'),
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
        pad('U2', '1', '+5V', 30, 10), pad('U2', '2', 'GND', 30, 12),
        pad('CN1', '1', '+3V3', 12, 10), pad('CN1', '2', 'GND', 12, 11),
        pad('CN1', '3', '+5V', 28, 10), pad('CN1', '4', 'GND', 28, 11),
      ],
      holes: [hole(12, 11.5, 'GND'), hole(28, 11.5, 'GND')],
    }));
    expect(multi.byCategory['load-distance']).toBe(0);
  });
});

describe('PDN review cycle-11 regressions', () => {
  it('spread caps/holes over near-duplicate pours within budget', () => {
    const polygons = [];
    for (let i = 0; i < 500; i++) {
      const o = i * 0.01;
      const points = [];
      for (let k = 0; k < 360; k++) {
        const a = (k / 360) * Math.PI * 2;
        points.push({ x: 250 + o + Math.cos(a) * 240, y: 250 + Math.sin(a) * 240 });
      }
      polygons.push({ net: 'GND', layerName: 'TOP', points });
    }
    const components = [comp('U1', 250, 250)];
    const pads = [pad('U1', '1', '+3V3', 250, 250), pad('U1', '2', 'GND', 250, 252)];
    const holes = [];
    for (let i = 0; i < 200; i++) {
      const x = 50 + (i % 20) * 20; const y = 50 + Math.floor(i / 20) * 40;
      components.push(comp(`C${i + 1}`, x, y, '100nF', '0603'));
      pads.push(pad(`C${i + 1}`, '1', '+3V3', x, y));
      pads.push(pad(`C${i + 1}`, '2', 'GND', x + 1, y));
    }
    for (let i = 0; i < 5000; i++) {
      holes.push(hole(20 + (i % 100) * 4.6, 20 + Math.floor(i / 100) * 9.2, 'GND'));
    }
    const t0 = performance.now();
    runPdnDecouplingAudit(board({ polygons, components, pads, holes }));
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('PDN review cycle-15 regressions', () => {
  it('grouped thousands with separator units parse correctly', () => {
    expect(parseCapacitanceF('4,700_uF')).toBeCloseTo(4.7e-3, 9);
    expect(parseCapacitanceF('1,000_uF')).toBeCloseTo(1e-3, 9);
    expect(parseCapacitanceF('0603,100_nF')).toBeCloseTo(1e-7, 12);
  });
});
