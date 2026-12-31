import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import { classifyEmcNet, runEmcStitchingAudit } from '../plugins/emc/emcStitching';
import { redactEmcModel, serializeEmcMarkdown } from '../plugins/emc/emcExport';
import {
  normalizeEmcSettings, normalizeEmcSettingsRecord,
} from '../plugins/emc/EmcPanel';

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
  name: `h${x}-${y}-${net}`, net, x, y, diameterMm: 0.3, padDiameterMm: 0.6,
  platingStatus: 'PLATED', fromLayer: from, toLayer: to,
});
const plane = (layerName: string, net: string, pts = [
  { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }]) => ({
  layerName, net, points: pts,
});
const pad = (over: Record<string, unknown>) => ({
  layerName: 'TOP', net: 'SIG', x: 0, y: 0, widthMm: 1, heightMm: 1,
  diameterMm: 1, ...over,
});

describe('EMC classification corpus v2', () => {
  it('new ground/power names, SCLK/SWCLK not HS, signal+wildcard overrides', () => {
    for (const n of ['AGND_PWR', 'EARTH_1', 'PE', '0V', 'CHASSIS_2', 'SHIELD_GND']) {
      expect(classifyEmcNet(n), n).toBe('ground');
    }
    for (const n of ['VREG_3V3', 'LDO_3V3', 'VREG', 'SYS_LDO']) {
      expect(classifyEmcNet(n), n).toBe('power');
    }
    for (const n of ['SCLK', 'SWCLK', 'SPI_SCLK']) {
      expect(classifyEmcNet(n), n).toBe('signal');
    }
    expect(classifyEmcNet('CLK_OUT')).toBe('high-speed');
    expect(classifyEmcNet('SYS_CLK')).toBe('high-speed');
    // Force-signal beats a ground regex; wildcards match.
    expect(classifyEmcNet('GND', { signal: new Set(['gnd']) })).toBe('signal');
    expect(classifyEmcNet('MYREF_1', { ground: new Set(['myref*']) })).toBe('ground');
    expect(classifyEmcNet('NET42', { signal: new Set(['net*']), ground: new Set(['net42']) }))
      .toBe('signal');
  });
});

describe('EMC span aliases + spatial reference (Stage A)', () => {
  const xpedition = () => board({
    conductorLayers: Array.from({ length: 28 }, (_, i) =>
      i === 0 ? 'top' : i === 27 ? 'bot' : i === 18 ? 'pwr_19' : `sig_${i + 1}`),
    holes: [
      hole(10, 10, 'GND', 'd_1_28', 'd_1_28'),
      hole(11, 10, 'SIG_A', 'top_pads_1', 'bot_pads_28'),
      hole(60, 60, 'SIG_B', 'top_pads_1', 'bot_pads_28'),
    ],
    polygons: [plane('pwr_19', 'GND')],
  });
  it('Xpedition aliases resolve: near via covered, far via flagged with reference', () => {
    const r = runEmcStitchingAudit(xpedition(), null);
    const stitch = r.findings.filter((f) => f.category === 'via-stitch');
    expect(stitch.map((f) => f.netName)).toEqual(['SIG_B']);
    expect(r.stats.groundVias).toBe(1);
    expect(stitch[0].referenceLayerName).toBe('pwr_19');
    expect(stitch[0].referenceNetName).toBe('GND');
  });

  it('split plane: minority domain judged against its own net spatially', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'REF_PLANE', 'BOTTOM'],
      holes: [
        hole(10, 10, 'AGND'), // near, wrong domain for DGND side
        hole(11, 10, 'SIG_D', 'TOP', 'BOTTOM'),
        hole(80, 60, 'DGND'),
        hole(20, 10, 'SIG_A', 'TOP', 'BOTTOM'), // AGND side, 10mm from AGND via
      ],
      polygons: [
        plane('REF_PLANE', 'AGND', [
          { x: 0, y: 0 }, { x: 70, y: 0 }, { x: 70, y: 80 }, { x: 0, y: 80 }]),
        plane('REF_PLANE', 'DGND', [
          { x: 70, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 70, y: 80 }]),
      ],
    }), null);
    // SIG_D at x=11 is over AGND (spatial), so AGND stitch covers it.
    const stitch = r.findings.filter((f) => f.category === 'via-stitch');
    expect(stitch.map((f) => f.netName)).not.toContain('SIG_D');
    expect(stitch.find((f) => f.netName === 'SIG_A')?.evidence).toMatch(/AGND/);
  });

  it('chosen-candidate span confidence: unknown-span via elsewhere does not downgrade', () => {
    const r = runEmcStitchingAudit(board({
      holes: [
        hole(50, 50, 'GND', 'MYSTERY_A', 'MYSTERY_B'), // unknown span, far away
        hole(10, 10, 'GND'),
        hole(14, 10, 'SIG_A'),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    const f = r.findings.find((x) => x.category === 'via-stitch')!;
    expect(f.measuredMm).toBeCloseTo(4, 5);
    expect(f.confidence).toBe('high');
  });

  it('VIA pad fragments on alias layers count as transitions/stitches', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['L1', 'L2', 'L3', 'L4'],
      pads: [
        pad({ layerName: 'd_1_4', net: 'GND', x: 10, y: 10, padUsage: 'VIA' }),
        pad({ layerName: 'top_pads_1', net: 'SIG_A', x: 11, y: 10, padUsage: 'VIA' }),
        pad({ layerName: 'bot_pads_4', net: 'SIG_A', x: 11, y: 10, padUsage: 'VIA' }),
        pad({ layerName: 'd_1_4', net: 'SIG_B', x: 60, y: 60, padUsage: 'VIA' }),
      ],
      polygons: [plane('L2', 'GND'), plane('L3', 'GND')],
    }), null);
    expect(r.stats.groundVias).toBe(1);
    expect(r.stats.signalVias).toBe(2);
    expect(r.findings.filter((f) => f.category === 'via-stitch')
      .map((f) => f.netName)).toEqual(['SIG_B']);
  });

  it('through-hole pins: signal TH checked, ground TH counts as stitch', () => {
    const comp = (refDes: string, x: number, y: number) => ({
      refDes, part: '', packageRef: 'HDR', layerRef: 'TOP', side: 'TOP' as const,
      mountType: 'TH', heightMm: null, x, y, rotationDeg: 0,
    });
    const r = runEmcStitchingAudit(board({
      components: [comp('J1', 11, 10), comp('J2', 60, 60)],
      holes: [hole(10, 10, 'GND'), hole(11, 10, 'SIG_A'), hole(60, 60, 'SIG_B')],
      pads: [
        pad({ net: 'GND', x: 10, y: 10, componentRef: 'J1', pin: '1' }),
        pad({ net: 'SIG_A', x: 11, y: 10, componentRef: 'J1', pin: '2' }),
        pad({ layerName: 'BOTTOM', net: 'SIG_A', x: 11, y: 10, componentRef: 'J1', pin: '2' }),
        pad({ net: 'SIG_B', x: 60, y: 60, componentRef: 'J2', pin: '1' }),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    expect(r.stats.thPins).toBeGreaterThanOrEqual(2);
    expect(r.findings.filter((f) => f.category === 'via-stitch')
      .map((f) => f.netName)).toEqual(['SIG_B']);
  });

  it('power via reference transition flags', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'GND'), hole(10.5, 10, '+3V3')],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', '+5V')],
    }), null);
    expect(r.stats.powerVias).toBe(1);
    expect(r.findings.some(
      (f) => f.category === 'reference-transition' && f.netName === '+3V3')).toBe(true);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(false);
  });

  it('dielectric thickness weights weak reference', () => {
    const stackup = {
      unit: 'MILLIMETER', overallThicknessMm: null, whereMeasured: null,
      layersByName: {}, specsByName: {},
      orderedLayers: [
        { layerName: 'TOP', thicknessMm: 0.035, materialType: 'CONDUCTOR' },
        { layerName: 'core1', thicknessMm: 0.8, materialType: 'DIELECTRIC' },
        { layerName: 'GND_PLANE', thicknessMm: 0.035, materialType: 'CONDUCTOR' },
        { layerName: 'core2', thicknessMm: 0.1, materialType: 'DIELECTRIC' },
        { layerName: 'PWR_PLANE', thicknessMm: 0.035, materialType: 'CONDUCTOR' },
        { layerName: 'core3', thicknessMm: 0.1, materialType: 'DIELECTRIC' },
        { layerName: 'BOTTOM', thicknessMm: 0.035, materialType: 'CONDUCTOR' },
      ],
    } as unknown as IpcStackupData;
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'GND'), hole(14, 10, 'SIG_A', 'TOP', 'GND_PLANE')],
      polygons: [plane('GND_PLANE', 'GND')],
    }), stackup);
    const f = r.findings.find((x) => x.category === 'via-stitch')!;
    expect(f.evidence).toMatch(/0\.80 mm dielectric/);
  });
});

describe('EMC edge/island/connector semantics (Stage C)', () => {
  it('zero ground vias: severe whole-perimeter edge finding', () => {
    const r = runEmcStitchingAudit(board({ holes: [hole(50, 40, 'SIG_A')] }), null);
    const edge = r.findings.find((f) => f.category === 'edge-stitch')!;
    expect(edge.severity).toBe('severe');
    expect(edge.measuredMm).toBeCloseTo(360, 0);
    expect(edge.evidence).toMatch(/no ground stitch/);
  });

  it('edge spacing is via-to-via projection, suggested stitch inset', () => {
    const holes = [hole(5, 2, 'GND'), hole(35, 2, 'GND'), hole(65, 2, 'GND'),
      hole(95, 2, 'GND'), hole(95, 78, 'GND'), hole(65, 78, 'GND'),
      hole(35, 78, 'GND'), hole(5, 78, 'GND')];
    const r = runEmcStitchingAudit(board({ holes }), null);
    const edge = r.findings.filter((f) => f.category === 'edge-stitch');
    expect(edge.length).toBeGreaterThan(0);
    // 30mm spacing along top/bottom edges.
    expect(edge.some((f) => Math.abs((f.measuredMm ?? 0) - 30) < 2)).toBe(true);
    for (const f of edge) {
      const s = f.suggestedStitch!;
      expect(s.xMm).toBeGreaterThan(0); expect(s.xMm).toBeLessThan(100);
      expect(s.yMm).toBeGreaterThan(0); expect(s.yMm).toBeLessThan(80);
    }
  });

  it('internal cutout edge evaluated', () => {
    const holes = [];
    for (let x = 5; x <= 95; x += 10) { holes.push(hole(x, 2, 'GND')); holes.push(hole(x, 78, 'GND')); }
    for (let y = 5; y <= 75; y += 10) { holes.push(hole(2, y, 'GND')); holes.push(hole(98, y, 'GND')); }
    const r = runEmcStitchingAudit(board({
      holes,
      profileCutouts: [[
        { x: 40, y: 30 }, { x: 60, y: 30 }, { x: 60, y: 50 }, { x: 40, y: 50 }]],
    }), null);
    expect(r.findings.some(
      (f) => f.category === 'edge-stitch' && /cutout/i.test(f.evidence))).toBe(true);
  });

  it('single-tie large island and small isolated island info', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(80, 60, 'GND'), hole(10, 10, 'GND'), hole(12, 10, 'GND')],
      polygons: [
        { layerName: 'TOP', net: 'GND', points: [
          { x: 70, y: 50 }, { x: 95, y: 50 }, { x: 95, y: 75 }, { x: 70, y: 75 }] },
        { layerName: 'TOP', net: 'GND', points: [
          { x: 40, y: 40 }, { x: 44, y: 40 }, { x: 44, y: 44 }, { x: 40, y: 44 }] },
      ],
    }), null);
    const islands = r.findings.filter((f) => f.category === 'ground-island');
    expect(islands.some((f) => /single ground tie/.test(f.evidence))).toBe(true);
    expect(islands.some((f) => f.severity === 'info' && /isolated/.test(f.evidence))).toBe(true);
  });

  it('antipad hole ring negates island tie', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(80, 60, 'GND')],
      polygons: [
        { layerName: 'TOP', net: 'GND', points: [
          { x: 70, y: 50 }, { x: 95, y: 50 }, { x: 95, y: 75 }, { x: 70, y: 75 }] },
        { layerName: 'TOP', net: 'SIG_X', isHole: true, points: [
          { x: 78, y: 58 }, { x: 82, y: 58 }, { x: 82, y: 62 }, { x: 78, y: 62 }] },
      ],
    }), null);
    expect(r.findings.some(
      (f) => f.category === 'ground-island' && /isolated/.test(f.evidence))).toBe(true);
  });

  it('connector: TH duplicates deduped, HS limits, USB shield info, nearby ground pad counts', () => {
    const comp = (refDes: string, pkg: string, x: number, y: number) => ({
      refDes, part: '', packageRef: pkg, layerRef: 'TOP', side: 'TOP' as const,
      mountType: 'TH', heightMm: null, x, y, rotationDeg: 0,
    });
    const r = runEmcStitchingAudit(board({
      components: [comp('U5', 'USB_C_RECEPTACLE', 90, 70), comp('R1', '0805', 88, 70)],
      holes: [hole(10, 10, 'GND')],
      pads: [
        pad({ net: 'USB_DP', x: 90, y: 70, componentRef: 'U5', pin: 'A6' }),
        pad({ layerName: 'BOTTOM', net: 'USB_DP', x: 90, y: 70, componentRef: 'U5', pin: 'A6' }),
        pad({ net: 'SIG_Q', x: 90, y: 66, componentRef: 'U5', pin: 'B1' }),
        // Ground pad on a different component 1mm from SIG_Q counts.
        pad({ net: 'GND', x: 90, y: 67, componentRef: 'R1', pin: '1' }),
      ],
    }), null);
    const conn = r.findings.filter((f) => f.category === 'connector-return');
    // USB_DP flagged once (deduped) despite two layer pads.
    expect(r.stats.connectorPinsFlagged).toBe(1);
    expect(conn.some((f) => f.severity === 'info' && /shell/.test(f.evidence))).toBe(true);
    expect(conn.find((f) => f.netName === 'USB_DP')?.suggestedStitch).toBeDefined();
  });
});

describe('EMC P2 checks', () => {
  it('diff-pair asymmetry', () => {
    const r = runEmcStitchingAudit(board({
      holes: [
        hole(10, 10, 'GND'),
        hole(11, 10, 'DATA_P'), hole(11, 12, 'DATA_N'),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    // P leg 1mm from stitch, N leg 2.24mm: asymmetry 1.24 < 1.27 no flag.
    expect(r.byCategory['diff-pair']).toBe(0);
    const r2 = runEmcStitchingAudit(board({
      holes: [
        hole(10, 10, 'GND'),
        hole(11, 10, 'DATA_P'), hole(14, 12, 'DATA_N'),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    expect(r2.byCategory['diff-pair']).toBe(1);
  });

  it('plane perforation under HS routing', () => {
    const holes = [hole(5, 5, 'GND'), hole(95, 75, 'GND')];
    const polys: unknown[] = [plane('GND_PLANE', 'GND')];
    for (let i = 0; i < 6; i++) {
      const x = 41 + (i % 3) * 3; const y = 41 + Math.floor(i / 3) * 3;
      polys.push({ layerName: 'GND_PLANE', net: `SIG_${i}`, isHole: true, points: [
        { x, y }, { x: x + 2.4, y }, { x: x + 2.4, y: y + 2.4 }, { x, y: y + 2.4 }] });
    }
    const r = runEmcStitchingAudit(board({
      holes,
      polygons: polys as never,
      traces: [{
        layerName: 'TOP', net: 'USB_DP', x1: 40, y1: 45, x2: 50, y2: 45,
        widthMm: 0.2, lengthMm: 10, isArc: false,
      }],
    }), null);
    expect(r.byCategory['plane-perforation']).toBeGreaterThanOrEqual(1);
  });

  it('HS via field density + chassis bonding gap', () => {
    const holes = [hole(5, 2, 'CHASSIS'), hole(95, 78, 'GND')];
    for (let i = 0; i < 10; i++) holes.push(hole(42 + (i % 5), 42 + Math.floor(i / 5) * 2, `USB_D${i}_P`));
    const r = runEmcStitchingAudit(board({ holes }), null);
    expect(r.byCategory['ground-density']).toBeGreaterThanOrEqual(1);
    expect(r.byCategory['chassis-bond']).toBeGreaterThanOrEqual(1);
  });

  it('per-category cap reserve: edge findings survive via-stitch flood', () => {
    const holes = [hole(0, 0, 'GND')];
    for (let i = 0; i < 200; i++) holes.push(hole(50 + (i % 20), 60 + Math.floor(i / 20), `SIG_${i}`));
    const r = runEmcStitchingAudit(board({ holes }), null, { maxFindings: 20 });
    expect(r.findings).toHaveLength(20);
    expect(r.findings.some((f) => f.category === 'edge-stitch')).toBe(true);
    expect(r.stats.totalFindings).toBeGreaterThan(20);
    expect(r.stats.shownFindings).toBe(20);
  });

  it('large-board perf fixture stays bounded', () => {
    const holes = [];
    for (let i = 0; i < 4000; i++) {
      holes.push(hole((i % 80) * 4.6 + 2, Math.floor(i / 80) * 4.9 + 2,
        i % 40 === 0 ? 'GND' : `SIG_${i % 500}`, 'top_pads_1', 'bot_pads_28'));
    }
    const pads = [];
    for (let i = 0; i < 10000; i++) {
      pads.push(pad({ net: `SIG_${i % 500}`, x: (i % 100) * 3.7 + 1,
        y: Math.floor(i / 100) * 2.45 + 1,
        componentRef: `U${i % 801}`, pin: `${i % 40}` }));
    }
    const components = Array.from({ length: 801 }, (_, i) => ({
      refDes: `U${i}`, part: '', packageRef: 'QFP', layerRef: 'TOP',
      side: 'TOP' as const, mountType: 'SMT', heightMm: null,
      x: (i * 31) % 370, y: (i * 47) % 250, rotationDeg: 0,
    }));
    const g = board({
      conductorLayers: Array.from({ length: 28 }, (_, i) => `L${i + 1}`),
      profileOutline: [{ x: 0, y: 0 }, { x: 373, y: 0 }, { x: 373, y: 250 }, { x: 0, y: 250 }],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 373, maxY: 250 },
      holes, pads, components,
      packages: [{
        name: 'QFP', heightMm: 1, outlineBoundsMm: { minX: -5, minY: -5, maxX: 5, maxY: 5 },
        assemblyBoundsMm: null, pins: [],
      }],
      polygons: [plane('L2', 'GND', [
        { x: 0, y: 0 }, { x: 373, y: 0 }, { x: 373, y: 250 }, { x: 0, y: 250 }])],
    });
    const t0 = performance.now();
    const r = runEmcStitchingAudit(g, null);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(4000);
    expect(r.stats.signalVias).toBeGreaterThan(2000);
  }, 30000);
});

describe('EMC export/settings honesty', () => {
  it('redacted markdown withholds location, notes truncation', () => {
    const holes = [hole(0, 0, 'GND')];
    for (let i = 0; i < 30; i++) holes.push(hole(50 + i, 60, `SECRET_NET_${i}`));
    const r = runEmcStitchingAudit(board({ holes }), null, { maxFindings: 5 });
    const md = serializeEmcMarkdown(
      { boardName: 'secret-board', exportedAtIso: '2026-12-31', result: r },
      { includeImages: false });
    expect(md).toMatch(/capped at 5 of/);
    const red = serializeEmcMarkdown(redactEmcModel(
      { boardName: 'secret-board', exportedAtIso: '2026-12-31', result: r }),
    { includeImages: false });
    expect(red).not.toMatch(/SECRET_NET|secret-board/);
    expect(red).toMatch(/Location: withheld/);
    expect(red).not.toMatch(/\(0\.00, 0\.00\)/);
  });

  it('settings normalization deep-validates and prunes', () => {
    const bad = normalizeEmcSettings({
      thresholds: { stitchWarnMm: 'x', stitchSevereMm: 9 },
      highSpeedTags: 42, groundTags: 'GNDX',
    } as never);
    expect(bad.thresholds.stitchWarnMm).toBeGreaterThan(0);
    expect(bad.thresholds.stitchSevereMm).toBe(9);
    expect(bad.highSpeedTags).toBe('');
    expect(bad.groundTags).toBe('GNDX');
    expect(bad.signalTags).toBe('');
    const many: Record<string, unknown> = {};
    for (let i = 0; i < 40; i++) many[`board${i}`] = { highSpeedTags: `N${i}` };
    const pruned = normalizeEmcSettingsRecord(many);
    expect(Object.keys(pruned).length).toBeLessThanOrEqual(24);
    expect(normalizeEmcSettingsRecord('junk')).toEqual({});
    expect(normalizeEmcSettingsRecord(null)).toEqual({});
  });
});
