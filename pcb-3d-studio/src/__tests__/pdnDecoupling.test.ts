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
    expect(f?.severity).toBe('warning');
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
        comp('U1', 10, 10),
        { ...comp('C1', 12, 10, '100nF', '0603'), stepInstance: 'A' },
        { ...comp('C1', 60, 10, '100nF', '0603'), stepInstance: 'B' },
      ],
      pads: [
        pad('U1', '1', '+3V3', 10, 10), pad('U1', '2', 'GND', 10, 12),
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
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
    // SMC0402 x49 + SMC0805 x3 are capacitors in the sample.
    expect(r.stats.capacitors).toBeGreaterThan(0);
  });
});
