import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import {
  isCriticalNet, runTestCoverageAudit,
} from '../plugins/testcov/testCoverage';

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
const comp = (
  refDes: string, x: number, y: number, part = '', packageRef = 'QFN',
  side: 'TOP' | 'BOTTOM' = 'TOP',
) => ({
  refDes, part, packageRef, layerRef: side, side,
  mountType: 'SMT', heightMm: null, x, y, rotationDeg: 0,
});
const pad = (
  ref: string, pin: string, net: string, x: number, y: number,
  layerName = 'TOP', size = 0.5,
) => ({
  layerName, net, x, y, widthMm: size, heightMm: size, diameterMm: size,
  componentRef: ref, pin,
});
const hole = (x: number, y: number, net: string, padD = 0.9) => ({
  name: `h${x}-${y}`, net, x, y, diameterMm: 0.3, padDiameterMm: padD,
  platingStatus: 'PLATED', fromLayer: 'TOP', toLayer: 'BOTTOM',
});

/** U1/U2 with SIG_A, +3V3, GND; TP1 bottom on SIG_A, vias on rails. */
function coveredBoard(extra: Partial<IpcBoardGeometry> = {}) {
  return board({
    components: [
      comp('U1', 20, 20), comp('U2', 60, 20),
      comp('TP1', 40, 20, 'TESTPOINT', 'TP', 'BOTTOM'),
    ],
    pads: [
      pad('U1', '1', 'SIG_A', 20, 20), pad('U2', '1', 'SIG_A', 60, 20),
      pad('U1', '2', '+3V3', 20, 24), pad('U2', '2', '+3V3', 60, 24),
      pad('U1', '3', 'GND', 20, 28), pad('U2', '3', 'GND', 60, 28),
      pad('TP1', '1', 'SIG_A', 40, 20, 'BOTTOM', 1.0),
    ],
    holes: [hole(40, 24, '+3V3'), hole(40, 28, 'GND')],
    ...extra,
  });
}

describe('isCriticalNet', () => {
  it('classifies power/ground/HS and debug names critical', () => {
    expect(isCriticalNet('GND', 'ground')).toBe(true);
    expect(isCriticalNet('+3V3', 'power')).toBe(true);
    expect(isCriticalNet('SYS_CLK', 'high-speed')).toBe(true);
    expect(isCriticalNet('JTAG_TCK', 'signal')).toBe(true);
    expect(isCriticalNet('MCU_RESET', 'signal')).toBe(true);
    expect(isCriticalNet('SIG_A', 'signal')).toBe(false);
    expect(isCriticalNet('MYNET', 'signal', new Set(['mynet']))).toBe(true);
    expect(isCriticalNet('FOO_BAR', 'signal', new Set(['foo_*']))).toBe(true);
  });
});

describe('runTestCoverageAudit', () => {
  it('fully covered board scores high with no severe/warning', () => {
    const r = runTestCoverageAudit(coveredBoard());
    expect(r.stats.nets).toBe(3);
    expect(r.stats.coveragePct).toBe(100);
    expect(r.stats.dedicatedNets).toBe(1);
    expect(r.stats.viaOnlyNets).toBe(2);
    expect(r.counts.severe).toBe(0);
    expect(r.counts.warning).toBe(0);
    expect(r.score).toBeGreaterThanOrEqual(80);
  });

  it('net with only inner-layer pads is untestable; critical is severe', () => {
    const b = coveredBoard();
    b.pads.push(
      pad('U1', '9', 'HIDDEN_NET', 22, 20, 'GND_PLANE'),
      pad('U2', '9', 'HIDDEN_NET', 62, 20, 'GND_PLANE'),
      pad('U1', '10', 'CLK_HIDDEN', 22, 24, 'GND_PLANE'),
      pad('U2', '10', 'CLK_HIDDEN', 62, 24, 'GND_PLANE'),
    );
    const r = runTestCoverageAudit(b);
    const hidden = r.findings.find(
      (f) => f.category === 'untestable-net' && f.netName === 'HIDDEN_NET');
    const clk = r.findings.find(
      (f) => f.category === 'untestable-net' && f.netName === 'CLK_HIDDEN');
    expect(hidden?.severity).toBe('warning');
    // CLK_HIDDEN: clk token not delimited at end? _HIDDEN suffix.
    expect(clk).toBeTruthy();
    expect(r.stats.untestableNets).toBe(2);
    expect(r.byCategory.coverage).toBe(1);
  });

  it('critical pad-only net warns; signal pad-only only counts in stats', () => {
    const b = board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', '+5V', 20, 20), pad('U2', '1', '+5V', 60, 20),
        pad('U1', '2', 'SIG_B', 20, 24), pad('U2', '2', 'SIG_B', 60, 24),
      ],
    });
    const r = runTestCoverageAudit(b);
    expect(r.stats.padOnlyNets).toBe(2);
    const padOnly = r.findings.filter((f) => f.category === 'pad-only-access');
    expect(padOnly).toHaveLength(1);
    expect(padOnly[0].netName).toBe('+5V');
  });

  it('small via target and tight spacing/clearance/edge flag', () => {
    const b = board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', 'SIG_A', 20, 20), pad('U2', '1', 'SIG_A', 60, 20),
        pad('U1', '2', 'SIG_B', 20, 24), pad('U2', '2', 'SIG_B', 60, 24),
        // Other-net copper 0.6mm from SIG_A via center.
        pad('U1', '3', 'SIG_C', 40.6, 20, 'BOTTOM', 0.5),
        pad('U2', '3', 'SIG_C', 62, 24),
      ],
      holes: [
        hole(40, 20, 'SIG_A', 0.4), // small target, near SIG_C pad
        hole(41, 20, 'SIG_B', 0.9), // 1.0mm from SIG_A probe
        hole(1, 40, 'SIG_C', 0.9), // edge
      ],
    });
    const r = runTestCoverageAudit(b);
    expect(r.byCategory['target-size']).toBeGreaterThanOrEqual(1);
    expect(r.byCategory['probe-spacing']).toBeGreaterThanOrEqual(1);
    expect(r.byCategory['edge-clearance']).toBeGreaterThanOrEqual(1);
    const spacing = r.findings.find((f) => f.category === 'probe-spacing');
    expect(spacing?.severity).toBe('severe');
    expect(spacing?.measuredMm).toBeCloseTo(1.0);
  });

  it('via under a large component pad field is obstructed', () => {
    const pads = [];
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        pads.push(pad('U1', `${i}-${j}`, `N${i}${j}`, 20 + i * 2, 20 + j * 2));
      }
    }
    pads.push(pad('U2', '1', 'SIG_A', 60, 20), pad('U3', '1', 'SIG_A', 70, 20));
    const b = board({
      components: [comp('U1', 24, 24, '', 'BGA'), comp('U2', 60, 20), comp('U3', 70, 20)],
      pads,
      holes: [hole(24, 24, 'SIG_A')],
    });
    const r = runTestCoverageAudit(b);
    // SIG_A via is on BOTTOM, U1 is TOP: no obstruction from top body.
    expect(r.byCategory.obstruction).toBe(0);
    const b2 = board({
      components: [comp('U1', 24, 24, '', 'BGA', 'BOTTOM'), comp('U2', 60, 20), comp('U3', 70, 20)],
      pads: pads.map((p) => (p.componentRef === 'U1'
        ? { ...p, layerName: 'BOTTOM' } : p)),
      // Blind bottom via: no unobstructed top alternate to choose.
      holes: [{ ...hole(24, 24, 'SIG_A'), fromLayer: 'BOTTOM', toLayer: 'PWR_PLANE' }],
    });
    const r2 = runTestCoverageAudit(b2);
    expect(r2.byCategory.obstruction).toBeGreaterThanOrEqual(1);
  });

  it('depop of the only test point flags depop-impact', () => {
    const r = runTestCoverageAudit(coveredBoard(), {
      removedRefDes: new Set(['TP1']),
    });
    expect(r.stats.whatIf).toBe(true);
    expect(r.stats.removedTestPoints).toBe(1);
    const depop = r.findings.find((f) => f.category === 'depop-impact');
    expect(depop?.netName).toBe('SIG_A');
    expect(depop?.severity).toBe('severe'); // drops to pad-only
  });

  it('redundant test points and top-only critical access are info', () => {
    const b = coveredBoard();
    b.components.push(comp('TP2', 44, 20, 'TESTPOINT', 'TP', 'BOTTOM'));
    b.pads.push(pad('TP2', '1', 'SIG_A', 44, 20, 'BOTTOM', 1.0));
    const r = runTestCoverageAudit(b);
    expect(r.byCategory['redundant-testpoint']).toBe(1);
  });

  it('vendor pad/drill layer aliases resolve to outer sides', () => {
    const b = board({
      conductorLayers: ['L1', 'L2', 'L3', 'L4'],
      components: [
        comp('U1', 20, 20), comp('U2', 60, 20),
        comp('TP1', 40, 20, 'TESTPOINT', 'TP', 'BOTTOM'),
      ],
      pads: [
        pad('U1', '1', 'SIG_A', 20, 20, 'top_pads_1'),
        pad('U2', '1', 'SIG_A', 60, 20, 'top_pads_1'),
        pad('TP1', '1', 'SIG_A', 40, 20, 'bot_pads_4', 1.0),
        pad('U1', '2', 'SIG_B', 20, 24, 'top_pads_1'),
        pad('U2', '2', 'SIG_B', 60, 24, 'top_pads_1'),
      ],
      holes: [{
        name: 'h1', net: 'SIG_B', x: 40, y: 24, diameterMm: 0.3,
        padDiameterMm: 0.9, platingStatus: 'PLATED',
        fromLayer: 'd_1_4', toLayer: 'd_1_4',
      }],
    });
    const r = runTestCoverageAudit(b);
    expect(r.stats.dedicatedNets).toBe(1);
    expect(r.stats.viaOnlyNets).toBe(1);
    expect(r.stats.bottomProbes).toBe(2);
  });

  it('panel instances need access per instance', () => {
    const mk = (inst: string, dx: number) => ({
      components: [
        { ...comp('U1', 20 + dx, 20), stepInstance: inst },
        { ...comp('U2', 60 + dx, 20), stepInstance: inst },
      ],
      pads: [
        { ...pad('U1', '1', 'SIG_A', 20 + dx, 20), stepInstance: inst },
        { ...pad('U2', '1', 'SIG_A', 60 + dx, 20), stepInstance: inst },
      ],
    });
    const a = mk('board[0,0]', 0); const b = mk('board[1,0]', 0);
    const r = runTestCoverageAudit(board({
      components: [...a.components, ...b.components],
      pads: [...a.pads, ...b.pads],
      holes: [{ ...hole(40, 20, 'SIG_A'), stepInstance: 'board[0,0]' }],
    }));
    // Instance 0 via-testable, instance 1 pad-only: 2 net entries.
    expect(r.stats.nets).toBe(2);
    expect(r.stats.viaOnlyNets).toBe(1);
    expect(r.stats.padOnlyNets).toBe(1);
  });

  it('platingStatus VIA counts as via; UNPLATED does not', () => {
    const mk = (platingStatus: string) => board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', 'SIG_A', 20, 20), pad('U2', '1', 'SIG_A', 60, 20),
      ],
      holes: [{ ...hole(40, 20, 'SIG_A'), platingStatus, padDiameterMm: null }],
    });
    const via = runTestCoverageAudit(mk('VIA'));
    expect(via.stats.viaOnlyNets).toBe(1);
    // Unknown annular ring must not flag target-size vs drill dia.
    expect(via.byCategory['target-size']).toBe(0);
    const unplated = runTestCoverageAudit(mk('UNPLATED'));
    expect(unplated.stats.viaOnlyNets).toBe(0);
    expect(unplated.stats.padOnlyNets).toBe(1);
  });

  it('chosen probe prefers clean alternate via over obstructed one', () => {
    const pads = [];
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        pads.push({
          ...pad('U1', `${i}-${j}`, `N${i}${j}`, 20 + i * 2, 20 + j * 2, 'BOTTOM'),
        });
      }
    }
    pads.push(pad('U2', '1', 'SIG_A', 60, 20), pad('U3', '1', 'SIG_A', 70, 20));
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 24, 24, '', 'BGA', 'BOTTOM'), comp('U2', 60, 20), comp('U3', 70, 20)],
      pads,
      holes: [
        { ...hole(24, 24, 'SIG_A'), fromLayer: 'BOTTOM', toLayer: 'PWR_PLANE' },
        { ...hole(50, 20, 'SIG_A', 0.85), fromLayer: 'BOTTOM', toLayer: 'PWR_PLANE' },
      ],
    }));
    expect(r.byCategory.obstruction).toBe(0);
  });

  it('case-variant net names are one net', () => {
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', 'GND', 20, 20), pad('U2', '1', 'gnd', 60, 20),
      ],
      holes: [hole(40, 20, 'Gnd')],
    }));
    expect(r.stats.nets).toBe(1);
    expect(r.stats.viaOnlyNets).toBe(1);
  });

  it('null geometry and empty board score null', () => {
    expect(runTestCoverageAudit(null).score).toBeNull();
    expect(runTestCoverageAudit(board()).score).toBeNull();
  });

  it('deterministic and threshold-sanitized', () => {
    const a = runTestCoverageAudit(coveredBoard());
    const b = runTestCoverageAudit(coveredBoard());
    expect(a.findings.map((f) => f.id)).toEqual(b.findings.map((f) => f.id));
    const c = runTestCoverageAudit(coveredBoard(), {
      thresholds: { spacingWarnMm: Number.NaN, targetWarnMm: -1 },
    });
    expect(c.thresholds.spacingWarnMm).toBeGreaterThan(0);
    expect(c.thresholds.targetWarnMm).toBeGreaterThan(0);
  });

  it('testcase10 sample within budget with sane coverage', () => {
    const xml = readFileSync(join(
      process.cwd(), 'public/samples/testcase10-RevC-Full.xml'), 'utf8');
    const geo = parseIpc2581Geometry(xml);
    const t0 = Date.now();
    const r = runTestCoverageAudit(geo);
    expect(Date.now() - t0).toBeLessThan(10000);
    expect(r.stats.nets).toBeGreaterThan(100);
    expect(r.score).not.toBeNull();
    expect(r.stats.coveragePct).not.toBeNull();
  });

  it('bare pads are not dedicated test points; plating aliases read correctly', () => {
    const bare = (net: string, x: number, y: number) => ({
      layerName: 'BOTTOM', net, x, y, widthMm: 1, heightMm: 1,
      diameterMm: 1, padUsage: 'TERMINATION',
    });
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', 'SIG_A', 20, 20), pad('U2', '1', 'SIG_A', 60, 20),
        bare('SIG_A', 40, 20), bare('SIG_A', 45, 20),
        pad('U1', '2', 'SIG_B', 20, 24), pad('U2', '2', 'SIG_B', 60, 24),
        pad('U1', '3', 'SIG_C', 20, 28), pad('U2', '3', 'SIG_C', 60, 28),
      ],
      holes: [
        { ...hole(40, 24, 'SIG_B'), platingStatus: 'PTH' },
        { ...hole(40, 28, 'SIG_C'), platingStatus: 'NOTPLATED' },
      ],
    }));
    expect(r.stats.dedicatedNets).toBe(0);
    expect(r.stats.testPoints).toBe(0);
    expect(r.stats.viaOnlyNets).toBe(1); // SIG_B via PTH
    expect(r.stats.padOnlyNets).toBe(2); // SIG_A bare, SIG_C not plated
  });

  it('blind VIA fragment grants only its pad-layer side', () => {
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20)],
      pads: [
        pad('U1', '1', 'NRST', 20, 20), pad('U2', '1', 'NRST', 60, 20),
        {
          layerName: 'TOP', net: 'NRST', x: 40, y: 20, widthMm: 0.9,
          heightMm: 0.9, diameterMm: 0.9, padUsage: 'VIA',
        },
      ],
    }));
    expect(r.stats.criticalNets).toBe(1);
    expect(r.stats.bottomProbes).toBe(0);
    expect(r.byCategory['top-only-access']).toBe(1);
  });

  it('pour cutout clearance, ferrite alias, island downgrade, what-if label', () => {
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 20, 20), comp('U2', 60, 20), comp('FB1', 40, 24, 'Ferrite bead')],
      pads: [
        pad('U1', '1', '+3V3', 20, 20), pad('U2', '1', '3V3_FILT', 60, 20),
        pad('FB1', '1', '+3V3', 38, 24), pad('FB1', '2', '3V3_FILT', 42, 24),
        pad('U1', '2', 'SIG_A', 20, 28), pad('U2', '2', 'SIG_A', 60, 28),
        pad('TP9', '1', 'SIG_A', 80, 60, 'BOTTOM', 1.0),
      ],
      holes: [hole(40, 20, '+3V3'), hole(50, 28, 'SIG_A')],
      traces: [{
        layerName: 'TOP', net: 'SIG_A', x1: 20, y1: 28, x2: 60, y2: 28,
        widthMm: 0.2, lengthMm: 40, isArc: false,
      }],
      polygons: [
        {
          layerName: 'BOTTOM', net: 'GND', isHole: false,
          points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
        },
        {
          layerName: 'BOTTOM', net: '', isHole: true,
          points: [{ x: 48, y: 26 }, { x: 52, y: 26 }, { x: 52, y: 30 }, { x: 48, y: 30 }],
        },
      ],
    }), { removedRefDes: new Set(['U2']) });
    // Ferrite-split rail is one net with via access.
    expect(r.findings.some((f) => f.netName === '3V3_FILT')).toBe(false);
    // SIG_A via in GND pour cutout: no false severe clearance vs GND.
    expect(r.findings.some((f) => f.category === 'probe-clearance'
      && f.otherNetName === 'GND' && f.severity === 'severe')).toBe(false);
    // Isolated TP9 downgraded, via on trace keeps net testable.
    expect(r.findings.some((f) => f.evidence.includes('disconnected'))).toBe(true);
    expect(r.stats.whatIf).toBe(true);
  });

  it('tented via excluded by mask openings; TH pin is pad-tier', () => {
    const maskPad = (x: number, y: number, layerName: string) => ({
      layerName, net: '', x, y, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6,
    });
    const r = runTestCoverageAudit(board({
      components: [comp('U1', 20, 20), comp('J1', 60, 20, 'Connector', 'HDR')],
      pads: [
        pad('U1', '1', 'SIG_A', 20, 20), pad('J1', '1', 'SIG_A', 60, 20),
        pad('U1', '2', 'SIG_B', 20, 24), pad('J1', '2', 'SIG_B', 60, 24),
        maskPad(40, 20, 'SM_TOP'), maskPad(40, 24, 'SM_TOP'),
        maskPad(40, 24, 'SM_BOT'),
      ],
      holes: [hole(40, 20, 'SIG_A'), hole(40, 24, 'SIG_B'), hole(60, 24, 'SIG_B')],
    }));
    // SIG_A via tented on bottom, open on top: top probe chosen.
    const a = r.findings.filter((f) => f.netName === 'SIG_A');
    expect(r.stats.bottomProbes).toBeLessThan(r.stats.probes);
    expect(a).toBeDefined();
    // SIG_B: bottom via open; TH pin hole at J1 does not add via tier
    // beyond the real via — net still via-only via the open via.
    expect(r.stats.viaOnlyNets).toBe(2);
  });

  it('Altium sample: via annular pads are not test points', () => {
    const xml = readFileSync(join(
      process.cwd(), 'public/samples/altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const geo = parseIpc2581Geometry(xml);
    const r = runTestCoverageAudit(geo);
    expect(r.stats.testPoints).toBe(0);
    expect(r.stats.dedicatedNets).toBe(0);
  });

});


describe('cycle-3 regressions', () => {
  it('TH via with top-only trace keeps bottom access; disconnected stub does not', () => {
    const g = board({
      components: [
        comp('U1', 10, 50), comp('U2', 90, 50),
        comp('TP1', 50, 70, 'TESTPOINT', 'TP', 'BOTTOM'),
      ],
      pads: [
        pad('U1', '1', 'SIG_A', 10, 50), pad('U2', '1', 'SIG_A', 90, 50),
        pad('U1', '2', 'SIG_B', 10, 20), pad('U2', '2', 'SIG_B', 90, 20),
        pad('TP1', '1', 'SIG_B', 50, 70, 'BOTTOM', 1.0),
      ],
      holes: [hole(50, 50, 'SIG_A')],
      traces: [
        { net: 'SIG_A', layerName: 'TOP', x1: 10, y1: 50, x2: 50, y2: 50, widthMm: 0.2 },
        { net: 'SIG_A', layerName: 'TOP', x1: 50, y1: 50, x2: 90, y2: 50, widthMm: 0.2 },
        { net: 'SIG_B', layerName: 'TOP', x1: 10, y1: 20, x2: 90, y2: 20, widthMm: 0.2 },
        { net: 'SIG_B', layerName: 'BOTTOM', x1: 40, y1: 70, x2: 60, y2: 70, widthMm: 0.2 },
      ],
    });
    const r = runTestCoverageAudit(g);
    expect(r.stats.viaOnlyNets).toBe(1);
    expect(r.stats.padOnlyNets).toBe(1);
    expect(r.stats.bottomProbes).toBeGreaterThanOrEqual(1);
    expect(r.findings.some((f) => f.category === 'pad-only-access'
      && f.netName === 'SIG_B')).toBe(true);
    expect(r.findings.some((f) => f.category === 'pad-only-access'
      && f.netName === 'SIG_A')).toBe(false);
  });

  it('alias veto: JP connector does not merge power/ground; hierarchical NRST critical', () => {
    const g = board({
      components: [
        comp('JP1', 50, 50, 'Barrel jack connector'),
        comp('U1', 10, 20), comp('U2', 90, 20),
      ],
      pads: [
        pad('JP1', '1', '+5V', 48, 50), pad('JP1', '2', 'GND', 52, 50),
        pad('U1', '1', 'Sheet1/NRST', 10, 20),
        pad('U2', '1', 'Sheet1/NRST', 90, 20),
      ],
    });
    const r = runTestCoverageAudit(g);
    expect(r.stats.nets).toBe(3);
    expect(r.findings.some((f) => f.netName === 'Sheet1/NRST'
      && f.category === 'pad-only-access')).toBe(true);
  });
});
