import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { classifyEmcNet, runEmcStitchingAudit } from '../plugins/emc/emcStitching';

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
const hole = (x: number, y: number, net: string, from = 'TOP', to = 'BOTTOM') => ({
  name: `h${x}-${y}`, net, x, y, diameterMm: 0.3, padDiameterMm: 0.6,
  platingStatus: 'PLATED', fromLayer: from, toLayer: to,
});
const plane = (layerName: string, net: string) => ({
  layerName, net,
  points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
});

describe('classifyEmcNet', () => {
  it('classifies ground/power/high-speed/signal', () => {
    expect(classifyEmcNet('GND')).toBe('ground');
    expect(classifyEmcNet('AGND')).toBe('ground');
    expect(classifyEmcNet('+3V3')).toBe('power');
    expect(classifyEmcNet('USB_DP')).toBe('high-speed');
    expect(classifyEmcNet('NET42')).toBe('signal');
    expect(classifyEmcNet('NET42', new Set(['net42']))).toBe('high-speed');
    expect(classifyEmcNet('')).toBe('signal');
  });
});

describe('runEmcStitchingAudit', () => {
  it('flags signal via far from ground stitch, passes near one', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'GND'), hole(11, 10, 'SIG_A'), hole(60, 60, 'SIG_B')],
      polygons: [plane('GND_PLANE', 'GND')],
    }), null);
    const stitch = r.findings.filter((f) => f.category === 'via-stitch');
    expect(stitch.map((f) => f.netName)).toEqual(['SIG_B']);
    expect(stitch[0].severity).toBe('severe');
    expect(stitch[0].measuredMm).toBeGreaterThan(50);
    expect(stitch[0].suggestedStitch).toBeDefined();
    expect(r.score).toBeLessThan(100);
  });

  it('high-speed nets use stricter limits', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'GND'), hole(12, 10, 'CLK_OUT'), hole(12, 12, 'SIG_C')],
    }), null);
    const nets = r.findings.filter((f) => f.category === 'via-stitch').map((f) => f.netName);
    expect(nets).toContain('CLK_OUT'); // 2mm > 1.27 HS warn
    expect(nets).toContain('SIG_C'); // 2.83mm > 2.54 warn
  });

  it('detects reference transition ground to power', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'GND'), hole(10.5, 10, 'SIG_D', 'TOP', 'BOTTOM')],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', '+3V3')],
    }), null);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(true);
  });

  it('detects isolated ground island and edge gaps', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(5, 5, 'GND')],
      polygons: [
        plane('GND_PLANE', 'GND'),
        { layerName: 'TOP', net: 'GND', points: [
          { x: 70, y: 50 }, { x: 95, y: 50 }, { x: 95, y: 75 }, { x: 70, y: 75 }] },
      ],
    }), null);
    expect(r.byCategory['ground-island']).toBe(1); // TOP island, plane tied by via
    expect(r.byCategory['edge-stitch']).toBeGreaterThan(0);
  });

  it('connector return uses worst pin; what-if removal clears it', () => {
    const g = board({
      holes: [hole(10, 10, 'GND')],
      components: [{
        refDes: 'J1', part: '', packageRef: 'HDR', layerRef: 'TOP',
        side: 'TOP', mountType: 'SMT', heightMm: null, x: 90, y: 70, rotationDeg: 0,
      }],
      pads: [
        { layerName: 'TOP', net: 'SIG_E', x: 90, y: 70, widthMm: 1, heightMm: 1, diameterMm: 1, componentRef: 'J1', pin: '1' },
        { layerName: 'TOP', net: 'GND', x: 91, y: 70, widthMm: 1, heightMm: 1, diameterMm: 1, componentRef: 'J1', pin: '2' },
      ],
    });
    // Ground pin 1mm away => no finding. Remove ground pin proximity:
    const g2 = board({ ...g, pads: [g.pads[0]] });
    const r = runEmcStitchingAudit(g2, null);
    expect(r.byCategory['connector-return']).toBe(1);
    const rWhatIf = runEmcStitchingAudit(g2, null, { removedRefDes: new Set(['J1']) });
    expect(rWhatIf.byCategory['connector-return']).toBe(0);
    expect(rWhatIf.stats.whatIf).toBe(true);
  });

  it('jumper to ground counts as estimated stitch', () => {
    const g = board({ holes: [hole(10, 10, 'GND'), hole(60, 60, 'SIG_F')] });
    const r = runEmcStitchingAudit(g, null, {
      jumpers: [{ xMm: 60.5, yMm: 60, netName: 'GND' }],
    });
    expect(r.findings.filter((f) => f.category === 'via-stitch')).toHaveLength(0);
  });

  it('null geometry is honest, deterministic ordering', () => {
    const r = runEmcStitchingAudit(null, null);
    expect(r.findings).toHaveLength(0);
    expect(r.caveats.join(' ')).toMatch(/No parsed IPC/);
    const g = board({ holes: [hole(10, 10, 'GND'), hole(60, 60, 'B_NET'), hole(50, 60, 'A_NET')] });
    const a = runEmcStitchingAudit(g, null).findings.map((f) => f.id + f.netName);
    const b = runEmcStitchingAudit(g, null).findings.map((f) => f.id + f.netName);
    expect(a).toEqual(b);
  });

  it('testcase10 sample runs within budget', () => {
    const xml = readFileSync(
      join(process.cwd(), 'public/samples/testcase10-RevC-Full.xml'), 'utf8');
    const g = parseIpc2581Geometry(xml);
    const t0 = performance.now();
    const r = runEmcStitchingAudit(g, null);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(5000);
    expect(r.stats.signalVias + r.stats.groundVias).toBeGreaterThan(0);
    expect(r.findings.length).toBeLessThanOrEqual(500);
  }, 60000);
});

describe('edge gap wrap', () => {
  it('gap crossing outline start is one finding', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(50, 2, 'GND'), hole(50, 78, 'GND')],
    }), null);
    const edge = r.findings.filter((f) => f.category === 'edge-stitch');
    // Left+right runs each wrap-free; top/bottom partially covered.
    expect(edge.length).toBeGreaterThanOrEqual(2);
    expect(edge.every((f) => (f.measuredMm ?? 0) <= 360)).toBe(true);
  });
});
