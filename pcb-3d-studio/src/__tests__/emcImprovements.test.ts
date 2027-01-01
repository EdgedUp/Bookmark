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
    for (const n of ['VREG_3V3', 'LDO_3V3', 'VREG', 'SYS_LDO',
      'AVDD', 'DVDD', 'PVDD', 'IOVDD', 'MGTAVCC', 'VTT', 'VTTL', 'VEE',
      'VPP', '3V3A', '5VA', '12VIN', '+5VSB', '1P8V', 'V1P8', 'CPU_3V3',
      'CORE_1V8', 'RAIL_5V', 'VMOTOR', 'VLED', 'PP3V3']) {
      expect(classifyEmcNet(n), n).toBe('power');
    }
    for (const n of ['AVSS', 'DVSS', 'CGND', 'BGND', 'EGND', 'FGND',
      'PWR_RTN', 'COMMON']) {
      expect(classifyEmcNet(n), n).toBe('ground');
    }
    for (const n of ['VSYNC', '3V3_EN', 'VCC_SENSE', 'GND_SENSE']) {
      expect(classifyEmcNet(n), n).toBe('signal');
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
        { layerName: 'TOP', net: 'GND', isHole: true, points: [
          { x: 78, y: 58 }, { x: 82, y: 58 }, { x: 82, y: 62 }, { x: 78, y: 62 }] },
      ],
    }), null);
    expect(r.findings.some(
      (f) => f.category === 'ground-island' && /isolated/.test(f.evidence))).toBe(true);
  });

  it('connector: TH duplicates deduped, HS limits, USB shield info, unrelated ground pad does not count', () => {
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
        // Ground pad on a different component 1mm from SIG_Q does
        // NOT count as a connector return.
        pad({ net: 'GND', x: 90, y: 67, componentRef: 'R1', pin: '1' }),
      ],
    }), null);
    const conn = r.findings.filter((f) => f.category === 'connector-return');
    // USB_DP flagged once (deduped) despite two layer pads; SIG_Q
    // also flagged (unrelated ground pad is not a return).
    expect(r.stats.connectorPinsFlagged).toBe(2);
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

describe('EMC review cycle: what-if/density/classification', () => {
  const comp = (refDes: string, x: number, y: number, pkg = 'HDR') => ({
    refDes, part: '', packageRef: pkg, layerRef: 'TOP', side: 'TOP' as const,
    mountType: 'TH', heightMm: null, x, y, rotationDeg: 0,
  });
  it('removed TH pins neither stitch nor get checked', () => {
    const r = runEmcStitchingAudit(board({
      components: [comp('J1', 10, 10), comp('J2', 60, 60)],
      holes: [hole(10, 10, 'GND'), hole(11, 10, 'SIG_A'), hole(60, 60, 'SIG_B')],
      pads: [
        pad({ net: 'GND', x: 10, y: 10, componentRef: 'J1', pin: '1' }),
        pad({ net: 'SIG_B', x: 60, y: 60, componentRef: 'J2', pin: '1' }),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null, { removedRefDes: new Set(['J1', 'J2']) });
    expect(r.findings.filter((f) => f.category === 'via-stitch')
      .map((f) => f.netName)).toEqual(['SIG_A']);
    expect(r.stats.groundVias).toBe(0);
  });
  it('large-IC density counts TH ground pin once', () => {
    const pads = [];
    for (let i = 0; i < 100; i++) {
      pads.push(pad({
        net: i < 2 ? 'GND' : `SIG${i}`, x: 50 + (i % 10),
        y: 40 + Math.floor(i / 10), componentRef: 'U1', pin: String(i + 1),
      }));
    }
    const r = runEmcStitchingAudit(board({
      components: [comp('U1', 55, 45, 'BGA')],
      packages: [{ name: 'BGA', outlineBoundsMm: { minX: -10, minY: -10, maxX: 10, maxY: 10 } }] as never,
      holes: [hole(50, 40, 'GND'), hole(51, 40, 'GND')],
      pads, polygons: [plane('GND_PLANE', 'GND')],
    }), null);
    const f = r.findings.find((x) => x.category === 'ground-density');
    expect(f?.evidence).toMatch(/has 2 ground/);
  });
  it('classification: GNDPLANE/GNDPWR/EARTHGND ground, HCLK/PCLK high-speed', () => {
    for (const n of ['GNDPLANE', 'GNDPWR', 'EARTHGND', 'SHIELDGND']) {
      expect(classifyEmcNet(n), n).toBe('ground');
    }
    for (const n of ['HCLK', 'PCLK', 'FCLK_OUT']) {
      expect(classifyEmcNet(n), n).toBe('high-speed');
    }
    expect(classifyEmcNet('SCLK')).toBe('signal');
  });
  it('maxFindings NaN falls back to default cap', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(50, 40, 'SIG_A')],
    }), null, { maxFindings: NaN });
    expect(r.stats.shownFindings).toBe(r.findings.length);
    expect(r.stats.truncated).toBe(false);
  });
});

describe('EMC adversarial review cycle 2', () => {
  it('stitch tying both reference planes counts (need not reach endpoints)', () => {
    const r = runEmcStitchingAudit(board({
      holes: [
        hole(11, 10, 'GND', 'GND_PLANE', 'PWR_PLANE'),
        hole(90, 70, 'GND'),
        hole(10, 10, 'SIG_A'),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(false);
  });
  it('in-span other domain does not cover endpoint domain', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'DGND1', 'SIG1', 'AGND1', 'DGND2', 'BOTTOM'],
      holes: [
        hole(11, 10, 'AGND'), hole(90, 70, 'DGND'), hole(10, 10, 'SIG_A'),
      ],
      polygons: [
        plane('DGND1', 'DGND'), plane('AGND1', 'AGND'), plane('DGND2', 'DGND'),
      ],
    }), null);
    const f = r.findings.find((x) => x.category === 'via-stitch');
    expect(f?.evidence).toMatch(/DGND/);
    expect(f!.measuredMm!).toBeGreaterThan(50);
  });
  it('small ground fill on signal layer is not a reference plane', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'SIG2', 'PWR_PLANE', 'BOTTOM'],
      holes: [hole(10, 10, 'SIG_A'), hole(11, 10, 'GND')],
      polygons: [
        { layerName: 'SIG2', net: 'GND', points: [
          { x: 90, y: 70 }, { x: 92, y: 70 }, { x: 92, y: 72 }, { x: 90, y: 72 }] },
        plane('PWR_PLANE', '+3V3'),
      ],
    }), null);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(false);
  });
  it('assumed span caps confidence; stacked blind vias stay separate', () => {
    const assumed = runEmcStitchingAudit(board({
      holes: [
        { ...hole(10, 10, 'GND'), fromLayer: undefined, toLayer: undefined },
        hole(14, 10, 'SIG_A'),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null);
    expect(assumed.findings.find((f) => f.category === 'via-stitch')?.confidence)
      .toBe('medium');
    const stacked = runEmcStitchingAudit(board({
      pads: [
        pad({ layerName: 'TOP', net: 'SIG_A', x: 10, y: 10, padUsage: 'VIA', fromLayer: 'TOP', toLayer: 'GND_PLANE' }),
        pad({ layerName: 'BOTTOM', net: 'SIG_A', x: 10, y: 10, padUsage: 'VIA', fromLayer: 'PWR_PLANE', toLayer: 'BOTTOM' }),
      ],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', '+3V3')],
    }), null);
    expect(stacked.stats.signalVias).toBe(2);
    expect(stacked.findings.some((f) => f.category === 'reference-transition')).toBe(false);
  });
  it('classification sense/enable/status and HS control nets', () => {
    for (const n of ['3V3_EN', '5V_OK', '1V8_PGOOD', 'GND_SENSE', 'AGND_SENSE',
      'USB_C_CC1', 'HDMI_CEC', 'TX_EN']) {
      expect(classifyEmcNet(n), n).toBe('signal');
    }
    expect(classifyEmcNet('PE_1')).toBe('ground');
    expect(classifyEmcNet('RTN')).toBe('ground');
    expect(classifyEmcNet('CLKIN')).toBe('high-speed');
    expect(classifyEmcNet('USB_DP')).toBe('high-speed');
  });
  it('island wrong-domain ties, touching fragments, jumper tie', () => {
    const wrong = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'DGND'), hole(15, 15, 'DGND')],
      polygons: [{ layerName: 'TOP', net: 'AGND', points: [
        { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }] }],
    }), null);
    expect(wrong.findings.some(
      (f) => f.category === 'ground-island' && /isolated/.test(f.evidence))).toBe(true);
    const touching = runEmcStitchingAudit(board({
      holes: [hole(10, 40, 'GND'), hole(20, 40, 'GND')],
      polygons: [
        { layerName: 'TOP', net: 'GND', points: [
          { x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 80 }, { x: 0, y: 80 }] },
        { layerName: 'TOP', net: 'GND', points: [
          { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 50, y: 80 }] },
      ],
    }), null);
    expect(touching.findings.some((f) => f.category === 'ground-island')).toBe(false);
    const jumper = runEmcStitchingAudit(board({
      polygons: [{ layerName: 'TOP', net: 'GND', points: [
        { x: 40, y: 30 }, { x: 60, y: 30 }, { x: 60, y: 50 }, { x: 40, y: 50 }] }],
    }), null, { jumpers: [{ xMm: 50, yMm: 40, netName: 'GND' },
      { xMm: 52, yMm: 40, netName: 'GND' }] });
    expect(jumper.findings.some((f) => f.category === 'ground-island')).toBe(false);
  });
  it('edge dense cluster dedupe keeps spacing', () => {
    const holes = [];
    for (let x = 0; x <= 100; x += 0.4) holes.push(hole(x, 1, 'GND'));
    for (let x = 5; x <= 95; x += 10) holes.push(hole(x, 78, 'GND'));
    for (let y = 5; y <= 75; y += 10) { holes.push(hole(2, y, 'GND')); holes.push(hole(98, y, 'GND')); }
    const r = runEmcStitchingAudit(board({ holes }), null);
    expect(r.findings.some(
      (f) => f.category === 'edge-stitch' && (f.measuredMm ?? 0) > 50)).toBe(false);
  });
  it('chassis shell pad counts as bonding point', () => {
    const holes = [];
    for (let x = 5; x <= 95; x += 10) { holes.push(hole(x, 2, 'GND')); holes.push(hole(x, 78, 'GND')); }
    const r = runEmcStitchingAudit(board({
      holes,
      pads: [pad({ net: 'CHASSIS', x: 50, y: 1, componentRef: 'J1', pin: 'SH' }),
        pad({ net: 'CHASSIS', x: 50, y: 79, componentRef: 'J2', pin: 'SH' })],
    }), null);
    expect(r.findings.some(
      (f) => f.category === 'chassis-bond' && /no chassis/.test(f.evidence))).toBe(false);
  });
  it('plane-split user ground tag honored; cap reserve bounded', () => {
    const traces = [{ layerName: 'TOP', net: 'USB_DP', x1: 10, y1: 40, x2: 90, y2: 40,
      widthMm: 0.2, lengthMm: 80, isArc: false }];
    const split = [
      { layerName: 'GND_PLANE', net: 'COMMON', points: [
        { x: 0, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 80 }, { x: 0, y: 80 }] },
      { layerName: 'GND_PLANE', net: 'COMMON', points: [
        { x: 55, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 55, y: 80 }] },
    ];
    const r = runEmcStitchingAudit(board({
      traces: traces as never, polygons: split,
    }), null, { groundNets: ['COMMON'] });
    expect(r.findings.some((f) => f.category === 'plane-split')).toBe(true);
    const capped = runEmcStitchingAudit(board({
      holes: [hole(50, 40, 'SIG_A')],
    }), null, { maxFindings: 1 });
    expect(capped.findings.length).toBeLessThanOrEqual(1);
  });
  it('density sliding window catches corner-split HS field', () => {
    const holes = [];
    for (const [cx, cy] of [[48, 38], [52, 38], [48, 42], [52, 42]]) {
      for (let i = 0; i < 4; i++) holes.push(hole(cx + i * 0.5, cy, `USB_DP${cx}${cy}${i}`));
    }
    const r = runEmcStitchingAudit(board({ holes }), null);
    expect(r.findings.some((f) => f.category === 'ground-density')).toBe(true);
  });
});

describe('EMC adversarial review cycle 3', () => {
  it('one domain stitch does not tie the other domain', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(11, 10, 'DGND'), hole(10, 10, 'SIG_A')],
      polygons: [plane('GND_PLANE', 'DGND'), plane('PWR_PLANE', 'AGND')],
    }), null);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(true);
  });
  it('outer coplanar fill does not mask inner reference transition', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'SIG_A'), hole(11, 10, 'AGND'), hole(12, 10, 'DGND')],
      polygons: [
        plane('TOP', 'GND'), plane('GND_PLANE', 'AGND'),
        plane('PWR_PLANE', 'DGND'), plane('BOTTOM', 'GND'),
      ],
    }), null);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(true);
  });
  it('removed SMT pad over via does not delete the via', () => {
    const comp = {
      refDes: 'U1', part: '', packageRef: 'QFN', layerRef: 'TOP',
      side: 'TOP' as const, mountType: 'SMT', heightMm: null,
      x: 10, y: 10, rotationDeg: 0,
    };
    const r = runEmcStitchingAudit(board({
      components: [comp],
      holes: [hole(10, 10, 'GND'), hole(11, 10, 'SIG_A')],
      pads: [pad({ net: 'GND', x: 10, y: 10, componentRef: 'U1', pin: '1' })],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null, { removedRefDes: new Set(['U1']) });
    expect(r.stats.groundVias).toBe(1);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(false);
  });
  it('reference transition case-insensitive net identity', () => {
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'SIG_A'), hole(11, 10, 'GND')],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'gnd')],
    }), null);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(false);
  });
});

describe('EMC adversarial review cycle 4', () => {
  it('inner signal-layer fill does not mask reference transition', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'SIG2', 'GND_PLANE', 'PWR_PLANE', 'BOTTOM'],
      holes: [
        hole(10, 10, 'SIG_A', 'SIG2', 'BOTTOM'),
        hole(11, 10, 'DGND'), hole(12, 10, 'AGND'),
      ],
      polygons: [
        { layerName: 'SIG2', net: 'DGND', points: [
          { x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 80 }, { x: 0, y: 80 }] },
        plane('GND_PLANE', 'AGND'), plane('PWR_PLANE', 'DGND'),
      ],
    }), null);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(true);
  });
  it('stitch in wrong split-plane region does not count', () => {
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'REF_PLANE', 'BOTTOM'],
      holes: [hole(9, 10, 'SIG_A'), hole(11, 10, 'DGND')],
      polygons: [
        { layerName: 'REF_PLANE', net: 'DGND', points: [
          { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 80 }, { x: 0, y: 80 }] },
        { layerName: 'REF_PLANE', net: 'AGND', points: [
          { x: 10, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 10, y: 80 }] },
      ],
    }), null);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(true);
  });
  it('removed OTHER mount pad over via does not delete via', () => {
    const comp = {
      refDes: 'JP1', part: '', packageRef: 'JUMPER', layerRef: 'TOP',
      side: 'TOP' as const, mountType: 'OTHER', heightMm: null,
      x: 10, y: 10, rotationDeg: 0,
    };
    const r = runEmcStitchingAudit(board({
      components: [comp],
      holes: [hole(10, 10, 'GND'), hole(11, 10, 'SIG_A')],
      pads: [pad({ net: 'GND', x: 10, y: 10, componentRef: 'JP1', pin: '1' })],
      polygons: [plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND')],
    }), null, { removedRefDes: new Set(['JP1']) });
    expect(r.stats.groundVias).toBe(1);
  });
});

describe('EMC adversarial review cycle 5', () => {
  it('declared SIGNAL vetoes plane-name/area inference', () => {
    const stackup = {
      unit: 'MILLIMETER', overallThicknessMm: null, whereMeasured: null,
      layersByName: { GND_SIG: { materialType: 'SIGNAL' } },
      specsByName: {}, orderedLayers: [],
    } as never;
    const r = runEmcStitchingAudit(board({
      conductorLayers: ['TOP', 'GND_SIG', 'GND_PLANE', 'PWR_PLANE', 'BOTTOM'],
      holes: [
        hole(10, 10, 'SIG_A', 'GND_SIG', 'BOTTOM'),
        hole(11, 10, 'DGND'), hole(12, 10, 'AGND'),
      ],
      polygons: [
        plane('GND_SIG', 'DGND'), plane('GND_PLANE', 'AGND'),
        plane('PWR_PLANE', 'DGND'),
      ],
    }), stackup);
    expect(r.findings.some((f) => f.category === 'reference-transition')).toBe(true);
  });
  it('ground via in its own antipad ring does not stitch', () => {
    const ring = (layerName: string) => ({
      layerName, net: 'GND', isHole: true, points: [
        { x: 10.5, y: 9.5 }, { x: 11.5, y: 9.5 },
        { x: 11.5, y: 10.5 }, { x: 10.5, y: 10.5 }],
    });
    const r = runEmcStitchingAudit(board({
      holes: [hole(10, 10, 'SIG_A'), hole(11, 10, 'GND')],
      polygons: [
        plane('GND_PLANE', 'GND'), plane('PWR_PLANE', 'GND'),
        ring('GND_PLANE'), ring('PWR_PLANE'),
      ],
    }), null);
    expect(r.findings.some((f) => f.category === 'via-stitch')).toBe(true);
  });
});
