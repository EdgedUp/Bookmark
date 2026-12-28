import { describe, expect, it } from 'vitest';
import {
  AEROSPACE_WIRES,
  COMMON_PASSIVE_VALUES,
  autoFixModBendRadius,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  computeEffectiveBendRadii,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  exportReworkCsv,
  exportReworkMarkdown,
  formatReworkTarget,
  isChipPassivePackage,
  isExactPadOrViaTarget,
  isModPlaced,
  resolveWireSpec,
  reworkTravelerBlockers,
  unresolvedReworkTargets,
  validateBusReworkPairs,
  validateReworkModsArray,
} from '../plugins/rework/reworkData';

describe('reworkData', () => {
  it('ships an aerospace wire gauge database and supports manual override', () => {
    expect(AEROSPACE_WIRES.length).toBeGreaterThanOrEqual(8);
    expect(COMMON_PASSIVE_VALUES.resistor).toContain('100 Ω');

    const mod = createDefaultReworkMod(1);
    const std = resolveWireSpec(mod.wire);
    expect(std.spec).toContain('M22759');
    expect(std.ampacityA).toBeGreaterThan(0);

    const custom = resolveWireSpec({
      ...mod.wire,
      useCustom: true,
      customAwg: 'AWG 25 Special',
      customOdMm: 0.75,
      customAmpacityA: 3.5,
      customVoltageV: 1000,
      customResistanceOhmPerM: 0.11,
      customInsulation: 'Polyimide',
    });
    expect(custom.label).toBe('Custom AWG 25 Special');
    expect(custom.minBendRadiusMm).toBeCloseTo(3.0, 2);
    expect(custom.voltageRatingV).toBe(1000);
  });

  it('routes orthogonal wires, calculates bond points, and checks sharp bends', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.toPt = { xMm: 60, yMm: 20 };
    mod.routeStyle = 'orthogonal';
    mod.slackPct = 10;

    const route = buildReworkRoute(mod);
    expect(route.points.length).toBe(4);
    expect(route.lengthMm).toBeCloseTo(80, 1);
    expect(route.minBendAngleDeg).toBeCloseTo(90, 1);
    expect(route.bondPoints.length).toBeGreaterThanOrEqual(3);

    const sharp = {
      ...mod,
      waypoints: [{ xMm: 10, yMm: 0 }, { xMm: 0, yMm: 5 }],
    };
    const sharpRes = evaluateReworkCompliance(sharp);
    expect(sharpRes.status).toBe('fail');
    expect(sharpRes.checks.some((c) => c.id === 'bend-sharp')).toBe(true);
  });

  it('flags ampacity derating, voltage overrating, and deadbug/traveler warnings', () => {
    const mod = createDefaultReworkMod(2);
    mod.expectedCurrentA = 2.5; // > AWG 30 (1.4A)
    mod.expectedVoltageV = 800; // > 600V
    mod.adhesiveId = 'kapton';
    mod.components = [
      {
        id: 'c1',
        refDes: 'R_MOD1',
        category: 'resistor',
        value: '100 Ω',
        partNumber: '',
        pkg: '0603',
        mountMethod: 'inline-sleeve',
        sleeved: false,
        notes: '',
      },
    ];

    const res = evaluateReworkCompliance(mod);
    expect(res.status).toBe('fail');
    expect(res.checks.some((c) => c.id === 'ampacity-fail')).toBe(true);
    expect(res.checks.some((c) => c.id === 'voltage-fail')).toBe(true);
    expect(res.checks.some((c) => c.id === 'adhesive-temp')).toBe(true);
    expect(res.checks.some((c) => c.id === 'sleeve-c1')).toBe(true);
    expect(res.checks.some((c) => c.id === 'mpn-c1')).toBe(true);

    const md = exportReworkMarkdown('DemoBoard', [mod]);
    expect(md).toContain('# Board Modification / Rework Traveler — DemoBoard');
    expect(md).toContain('R_MOD1');

    const csv = exportReworkCsv([mod]);
    expect(csv).toContain('Label,Kind,Side,Status');
    expect(csv).toContain('W2');
  });
});

import {
  analyzeAffectedNets,
  autoRouteAvoidingObstacles,
  buildContinuityMatrix,
  buildFilletedSvgPath,
  checkNetBridgeWarning,
  checkRouteObstacles,
  computeAutoClearLiftMm,
  computeRouteCorners,
  computeWireStackOffsets,
  duplicateReworkMod,
  exportReworkEcoSummary,
  buildContinuityMatrix,
  exportReworkHtml,
  exportReworkMarkdownWithSteps,
  findNearestClearVia,
  generateTechnicianSteps,
  recommendWireSpec,
  summarizeReworkCutList,
  type ReworkObstacle,
} from '../plugins/rework/reworkRouting';

describe('reworkRouting', () => {
  it('auto-sizes lightest aerospace wire for air vs vacuum derating', () => {
    const air = recommendWireSpec({ expectedCurrentA: 1.5, expectedVoltageV: 28, lengthMm: 50, deratingMode: 'air' });
    expect(air.wire?.ampacityA).toBeGreaterThanOrEqual(1.5 / 0.8);

    const vac = recommendWireSpec({ expectedCurrentA: 1.5, expectedVoltageV: 28, lengthMm: 50, deratingMode: 'vacuum' });
    expect(vac.wire?.ampacityA).toBeGreaterThanOrEqual(1.5 / 0.6);
    expect((vac.wire?.awg ?? 99)).toBeLessThanOrEqual(air.wire?.awg ?? 0);
  });

  it('detects obstacle crossings and auto-routes around them', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromPt = { xMm: 0, yMm: 10 };
    mod.toPt = { xMm: 40, yMm: 10 };
    mod.routeStyle = 'direct';
    const obs: ReworkObstacle[] = [
      { id: 'u1', label: 'U1', kind: 'component', minXMm: 15, minYMm: 5, maxXMm: 25, maxYMm: 15, heightMm: 4 },
    ];
    const hits = checkRouteObstacles([mod.fromPt, mod.toPt], obs);
    expect(hits).toHaveLength(1);
    expect(hits[0].obstacle.id).toBe('u1');

    const detour = autoRouteAvoidingObstacles(mod, obs);
    expect(detour.length).toBeGreaterThan(0);
    expect(checkRouteObstacles([mod.fromPt, ...detour, mod.toPt], obs)).toHaveLength(0);
  });

  it('builds rounded fillet paths and flags sharp corners', () => {
    const d = buildFilletedSvgPath([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }], 8);
    expect(d).toContain('Q 40.0 0.0');
    const sharp = computeRouteCorners([{ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 0, yMm: 5 }]);
    expect(sharp[0].sharp).toBe(true);
  });

  it('flags conflicting power/ground net bridges without cut trace', () => {
    expect(checkNetBridgeWarning('3V3', '3V3', false)?.severity).toBe('ok');
    expect(checkNetBridgeWarning('5V', 'GND', false)?.severity).toBe('fail');
    expect(checkNetBridgeWarning('5V', 'GND', true)?.severity).toBe('warn');
  });

  it('generates technician checklist, cut-list summary, duplicate, and HTML/SVG traveler', () => {
    const mod = createDefaultReworkMod(1);
    mod.cutTraceRequired = true;
    const copy = duplicateReworkMod(mod, 2);
    expect(copy.label).toBe('W2');
    expect(copy.id).not.toBe(mod.id);

    const steps = generateTechnicianSteps(mod);
    expect(steps.some((s) => s.phase === 'Isolate')).toBe(true);
    expect(steps.some((s) => s.phase === 'Stake / Bond')).toBe(true);

    const summary = summarizeReworkCutList([mod, copy]);
    expect(summary.totalMods).toBe(2);
    expect(summary.wireGroups).toHaveLength(1);
    expect(summary.wireGroups[0].count).toBe(2);

    const html = exportReworkHtml('FlightBoard', [mod, copy]);
    expect(html).toContain('<svg');
    expect(html).toContain('Technician Sign-Off Checklist');
    expect(html).toContain('FlightBoard');
  });

  it('flags heavy wire on small SMT packages and keeps remove-component exports clean', () => {
    const heavy = createDefaultReworkMod(1, 'white-wire');
    expect(isModPlaced(heavy)).toBe(false);
    heavy.wire = { ...heavy.wire, specId: 'm22759-34-22' }; // OD 1.27 mm
    heavy.fromTarget = 'comp/R1';
    heavy.toTarget = 'comp/U1';
    expect(isModPlaced(heavy)).toBe(true);
    const heavyRes = evaluateReworkCompliance(heavy, ['0402', 'QFN-32']);
    expect(heavyRes.checks.some((c) => c.id === 'pad-pull-strength')).toBe(true);

    const rem = createDefaultReworkMod(2, 'remove-component');
    rem.fromTarget = 'comp/R9';
    rem.fromPt = { xMm: 12, yMm: 8 };
    expect(isModPlaced(rem)).toBe(true);
    const remMd = exportReworkMarkdown('FlightBoard', [rem]);
    expect(remMd).toContain('Remove / Depopulate (DNP)');
    expect(remMd).not.toContain('Cut length');
    const remCsv = exportReworkCsv([rem]);
    expect(remCsv).toContain('remove-component');
    expect(remCsv).not.toContain('M22759');
    const remHtml = exportReworkHtml('FlightBoard', [rem]);
    expect(remHtml).toContain('DNP');
    expect(remHtml).not.toContain('Cut length');
  });

  it('validates lifted-lead termination modes, heat-shrink sleeving, and steps', () => {
    const mod = createDefaultReworkMod(3, 'white-wire');
    mod.fromTarget = 'pin/U1.4';
    mod.toTarget = 'pin/R5.1';
    mod.fromPt = { xMm: 10, yMm: 12 };
    mod.toPt = { xMm: 22, yMm: 14 };
    mod.fromTerminationMode = 'lifted-lead';
    mod.fromHeatshrink = false;
    mod.toTerminationMode = 'pad-lead-lifted';

    const resNoHs = evaluateReworkCompliance(mod);
    expect(resNoHs.checks.some((c) => c.id === 'term-heatshrink-End A' && c.severity === 'warn')).toBe(true);
    expect(resNoHs.checks.some((c) => c.id === 'term-lift-pad-End B' && c.severity === 'warn')).toBe(true);

    mod.fromHeatshrink = true;
    mod.toTerminationMode = 'lifted-lead-and-pad';
    mod.toHeatshrink = true;
    const resWithHs = evaluateReworkCompliance(mod);
    expect(resWithHs.checks.some((c) => c.id === 'term-lifted-ok-End A' && c.severity === 'pass')).toBe(true);
    expect(resWithHs.checks.some((c) => c.id === 'term-lifted-ok-End B' && c.severity === 'pass')).toBe(true);

    const steps = generateTechnicianSteps(mod);
    expect(steps.some((s) => s.phase === 'Lift & Terminate (A)' && s.instruction.includes('heat-shrink'))).toBe(true);
    expect(steps.some((s) => s.phase === 'Lift & Terminate (B)' && s.instruction.includes('pad underneath'))).toBe(true);

    expect(exportReworkMarkdown('FlightBoard', [mod])).toContain('Lifted lead + heat-shrink');
    expect(exportReworkCsv([mod])).toContain('Lead + pad bridge + heat-shrink');
    expect(exportReworkHtml('FlightBoard', [mod])).toContain('Lifted lead + HS');
  });

  it('classifies exact pad/via targets and formats readable rework labels', () => {
    expect(isExactPadOrViaTarget({ id: 'pin/U1.4', kind: 'pin' })).toBe(true);
    expect(isExactPadOrViaTarget({ id: 'via/12:10.0,5.0', kind: 'feature' })).toBe(true);
    expect(isExactPadOrViaTarget({ id: 'hole/3:4.0,2.0', kind: 'component' })).toBe(true);
    expect(isExactPadOrViaTarget({ id: 'comp/U1', kind: 'component' })).toBe(false);
    expect(isExactPadOrViaTarget(null)).toBe(false);

    const samplePins = [{ id: 'pin/U1.4', refDes: 'U1', number: '4', netName: 'VCC_3V3' }];
    expect(formatReworkTarget('pin/U1.4', samplePins)).toBe('U1.4');
    expect(formatReworkTarget('comp/R9', samplePins)).toBe('R9');
    expect(formatReworkTarget('', samplePins)).toBe('—');
  });

  it('routes around connector bodies and holes via A* and ignores opposite-side parts', () => {
    const mod = createDefaultReworkMod(4, 'white-wire');
    mod.side = 'TOP';
    mod.fromTarget = 'pin/J1.12';
    mod.toTarget = 'pin/R593.1';
    mod.fromPt = { xMm: 64, yMm: 118 };
    mod.toPt = { xMm: 52, yMm: 112 };

    const obstacles = [
      { id: 'comp/J1', label: 'J1', kind: 'component' as const, side: 'TOP' as const, minXMm: 50, minYMm: 117.5, maxXMm: 78, maxYMm: 121 },
      { id: 'hole/1', label: 'MTG', kind: 'hole' as const, minXMm: 57, minYMm: 113, maxXMm: 60, maxYMm: 116 },
      { id: 'comp/BOT1', label: 'BOT1', kind: 'component' as const, side: 'BOT' as const, minXMm: 50, minYMm: 110, maxXMm: 70, maxYMm: 118 },
    ];

    // Direct line plows through J1's body & the hole, but ignores BOT1
    const directHits = checkRouteObstacles([mod.fromPt, mod.toPt], obstacles, 'TOP');
    expect(directHits.some((h) => h.obstacle.id === 'comp/J1')).toBe(true);
    expect(directHits.some((h) => h.obstacle.id === 'hole/1')).toBe(true);
    expect(directHits.some((h) => h.obstacle.id === 'comp/BOT1')).toBe(false);

    // A* router produces clean intermediate waypoints clearing the hole and connector body
    const wps = autoRouteAvoidingObstacles(mod, obstacles, 0.8);
    expect(wps.length).toBeGreaterThanOrEqual(1);
    const routedHits = checkRouteObstacles([mod.fromPt, ...wps, mod.toPt], obstacles, 'TOP');
    expect(routedHits.length).toBeLessThan(directHits.length);
  });

  it('builds deterministic shared centerline for 2D/3D parity and auto-stacks crossing wires', () => {
    const w1 = createDefaultReworkMod(1, 'white-wire');
    w1.fromTarget = 'pin/U8.33';
    w1.toTarget = 'pin/R118.2';
    w1.fromPt = { xMm: 10, yMm: 20 };
    w1.toPt = { xMm: 16, yMm: 8 };
    w1.waypoints = [{ xMm: 12, yMm: 14 }];

    const route = buildReworkRoute(w1);
    const centerline = buildReworkFilletedCenterline(route.points, 2.0, 6);
    expect(centerline[0]).toEqual(w1.fromPt);
    expect(centerline[centerline.length - 1]).toEqual(w1.toPt);
    expect(centerline.length).toBeGreaterThan(route.points.length);

    const w2 = createDefaultReworkMod(2, 'white-wire');
    w2.fromTarget = 'pin/U8.33'; // shared pin with w1
    w2.toTarget = 'pin/R115.1';
    w2.fromPt = { xMm: 10, yMm: 20 };
    w2.toPt = { xMm: 20, yMm: 10 };

    const analysis = computeWireStackOffsets([w1, w2]);
    expect(analysis.stackTiers.get(w1.id)).toBe(0);
    expect(analysis.stackTiers.get(w2.id)).toBe(1);
    expect(analysis.overlaps.some((o) => o.kind === 'shared-pin')).toBe(true);
  });

  it('computes effective bend radii, auto-fixes tight corners, estimates parasitics, checks through-board chafe, and exports ECO summary', () => {
    const tight = createDefaultReworkMod(5, 'white-wire');
    tight.fromTarget = 'pin/U1.1';
    tight.toTarget = 'pin/U2.1';
    tight.fromPt = { xMm: 0, yMm: 0 };
    tight.toPt = { xMm: 10, yMm: 0 };
    tight.waypoints = [{ xMm: 1, yMm: 1 }, { xMm: 2, yMm: 0 }];
    tight.routeStyle = 'direct';

    const radii = computeEffectiveBendRadii([tight.fromPt, ...tight.waypoints, tight.toPt], 3.0);
    expect(radii.length).toBe(2);
    expect(Math.min(...radii)).toBeLessThan(3.0);

    const fixed = autoFixModBendRadius(tight);
    expect(Array.isArray(fixed)).toBe(true);
    expect(fixed.length).toBeLessThan(tight.waypoints.length);

    const res = evaluateReworkCompliance(tight);
    expect(res.parasitics.inductanceNh).toBeGreaterThan(0);
    expect(res.parasitics.capacitancePf).toBeGreaterThan(0);
    expect(res.parasitics.propDelayPs).toBeGreaterThan(0);
    expect(res.parasitics.maxSafeFreqMhz).toBeGreaterThan(0);
    expect(res.checks.some((c) => c.id === 'bend-radius-tight')).toBe(true);

    // Through-board jumper flags chafe protection
    const thru = createDefaultReworkMod(6, 'white-wire');
    thru.fromTarget = 'pin/U3.1';
    thru.toTarget = 'pin/U4.1';
    thru.fromPt = { xMm: 10, yMm: 10 };
    thru.toPt = { xMm: 30, yMm: 10 };
    thru.side = 'TOP';
    thru.toSide = 'BOT';
    thru.transitionViaPt = { xMm: 20, yMm: 10 };
    const thruRes = evaluateReworkCompliance(thru);
    expect(thruRes.checks.some((c) => c.id === 'via-chafe-protection')).toBe(true);

    // ECO summary export
    const eco = exportReworkEcoSummary('TestBoard', [tight, thru]);
    expect(eco).toContain('ECO Rework Summary — TestBoard');
    expect(eco).toContain('U1.1');
    expect(eco).toContain('TOP→BOT');

    // Traveler HTML emits both locator map and zoomed rework zone detail
    const html = exportReworkHtml('TestBoard', [thru], [
      { x: 0, y: 0 },
      { x: 160, y: 0 },
      { x: 160, y: 120 },
      { x: 0, y: 120 },
    ]);
    expect(html).toContain('Full board locator');
    expect(html).toContain('Zoomed rework zone detail');
    expect(html).toContain('stroke-dasharray="4 2"');
    expect(html).toContain('Pre-Power DMM Continuity / Isolation Matrix');
    expect(html).toContain('Traveler Sign-Off &amp; Traceability');
    expect(html).toContain('2D close-up — W6');
  });

  it('flags lifted leads on chip passives, resets lifted leads on duplicate, checks cutPt, computes auto-clear height, and builds DMM matrix', () => {
    expect(isChipPassivePackage('0805', 'C216.1')).toBe(true);
    expect(isChipPassivePackage('TSSOP-48', 'U8.37')).toBe(false);

    const mod = createDefaultReworkMod(7, 'white-wire');
    mod.fromTarget = 'pin/U8.37';
    mod.fromDisplayLabel = 'U8.37';
    mod.toTarget = 'pin/C216.1';
    mod.toDisplayLabel = 'C216.1';
    mod.fromPt = { xMm: 10, yMm: 10 };
    mod.toPt = { xMm: 30, yMm: 10 };
    mod.fromTerminationMode = 'lifted-lead';
    mod.fromHeatshrink = true;
    mod.toTerminationMode = 'pad-lead-lifted';
    mod.cutTraceRequired = true;

    const evalRes = evaluateReworkCompliance(mod, ['TSSOP-48', '0805']);
    expect(evalRes.checks.some((c) => c.id === 'term-chip-passive-End B')).toBe(true);
    expect(evalRes.checks.some((c) => c.id === 'cut-trace-unplaced')).toBe(true);

    // Duplicate resets lifted leads by default (#1 guardrail)
    const dup = duplicateReworkMod(mod, 8);
    expect(dup.fromTerminationMode).toBe('pad-with-lead');
    expect(dup.toTerminationMode).toBe('pad-with-lead');
    expect(dup.fromHeatshrink).toBe(false);

    // Custom bond points override auto-spacing (#6)
    mod.customBondPoints = [{ xMm: 15, yMm: 10, kind: 'strain-relief' }];
    mod.cutPt = { xMm: 20, yMm: 10 };
    const r = buildReworkRoute(mod);
    expect(r.bondPoints).toHaveLength(1);
    expect(r.bondPoints[0]).toEqual({ xMm: 15, yMm: 10 });

    // Auto-clear height (#5)
    const obs: ReworkObstacle[] = [
      { id: 'c1', label: 'L1', kind: 'component', side: 'TOP', minXMm: 18, minYMm: 8, maxXMm: 22, maxYMm: 12, heightMm: 2.5 },
    ];
    const clear = computeAutoClearLiftMm([mod.fromPt, mod.toPt], obs, 'TOP', 0.56);
    expect(clear.maxObstacleHeightMm).toBe(2.5);
    expect(clear.liftHeightMm).toBeGreaterThan(2.5);

    // DMM continuity matrix (#8)
    const dmm = buildContinuityMatrix([mod]);
    expect(dmm.some((row) => row.checkType === 'Isolation' && row.expected.includes('OPEN'))).toBe(true);
    expect(dmm.some((row) => row.checkType === 'Continuity' && row.probeA === 'U8.37' && row.probeB === 'C216.1')).toBe(true);

    // Affected nets fanout (#2)
    const samplePins = [
      { id: 'pin/U8.37', refDes: 'U8', number: '37', netName: '3V3_ENET' },
      { id: 'pin/R1.1', refDes: 'R1', number: '1', netName: '3V3_ENET' },
      { id: 'pin/C216.1', refDes: 'C216', number: '1', netName: 'GND' },
      { id: 'pin/U2.9', refDes: 'U2', number: '9', netName: 'GND' },
    ];
    const fanout = analyzeAffectedNets(mod, samplePins);
    expect(fanout).not.toBeNull();
    expect(fanout!.fromPinCount).toBe(1);
    expect(fanout!.toPinCount).toBe(1);
    expect(fanout!.summary).toContain('3V3_ENET');

    // Nearest clear via (#8) — real IpcHoleFeature shape
    const holes = [
      { name: 'V_TINY', net: '', x: 20.1, y: 10, diameterMm: 0.3, platingStatus: 'VIA' },
      { name: 'V_CLEAR', net: '', x: 22, y: 10, diameterMm: 0.9, platingStatus: 'NONPLATED', fromLayer: 'TOP', toLayer: 'BOT' },
      { name: 'V_FAR', net: '', x: 40, y: 10, diameterMm: 1.2, platingStatus: 'NONPLATED', fromLayer: 'TOP', toLayer: 'BOT' },
    ];
    const best = findNearestClearVia({ xMm: 20, yMm: 10 }, holes, 0.56);
    expect(best?.name).toBe('V_CLEAR');
    expect(best?.clearsWire).toBe(true);
    expect(best?.safetyStatus).toBe('safe');
  });

  it('enforces audit safety fixes: via net/plating ranking, DNP parallel caveat, lifted-lead isolation, and import validation', async () => {
    const { validateReworkModsArray, loadReworkMods, saveReworkMods } = await import('../plugins/rework/reworkData');
    const { buildContinuityMatrix, checkRouteObstacles, findNearestClearVia, generateTechnicianSteps } = await import('../plugins/rework/reworkRouting');
    const { classifyNetName } = await import('../plugins/connectivity/connectivity');
    const { classifyPowerComponentRole } = await import('../plugins/connectivity/powerTree');
    const { normalizeIpc2581Compatibility } = await import('../core/ipc2581Compatibility');
    const { escapeCsvCell } = await import('../utils/activeBomHandoff');

    // 1. Via picker uses IpcHoleFeature shape: 'VIA' is plated, partial span is unsafe, NPTH through-span is safe
    const viaCandidates = [
      { name: 'V_OTHER_NET', net: '5V_MAIN', x: 20.5, y: 10, diameterMm: 1.0, platingStatus: 'VIA', fromLayer: 'TOP', toLayer: 'BOT' },
      { name: 'V_BLIND', net: '', x: 21.0, y: 10, diameterMm: 1.0, platingStatus: 'NONPLATED', fromLayer: 'TOP', toLayer: 'L2' },
      { name: 'V_SAME_PTH', net: '3V3_ENET', x: 22.0, y: 10, diameterMm: 1.0, platingStatus: 'VIA', fromLayer: 'TOP', toLayer: 'BOT' },
      { name: 'V_SAFE_NPTH', net: '', x: 24, y: 10, diameterMm: 1.0, platingStatus: 'NONPLATED', fromLayer: 'TOP', toLayer: 'BOT' },
    ];
    const spanCtx = { topLayerName: 'TOP', botLayerName: 'BOT' };
    const safest = findNearestClearVia({ xMm: 20, yMm: 10 }, viaCandidates, 0.56, 0.15, '3V3_ENET', spanCtx);
    expect(safest?.name).toBe('V_SAFE_NPTH');
    expect(safest?.safetyStatus).toBe('safe');
    expect(findNearestClearVia({ xMm: 20, yMm: 10 }, [viaCandidates[0]], 0.56, 0.15, '3V3_ENET', spanCtx)?.safetyStatus).toBe('unsafe');
    expect(findNearestClearVia({ xMm: 20, yMm: 10 }, [viaCandidates[1]], 0.56, 0.15, '3V3_ENET', spanCtx)?.safetyStatus).toBe('unsafe');
    expect(findNearestClearVia({ xMm: 20, yMm: 10 }, [viaCandidates[2]], 0.56, 0.15, '3V3_ENET', spanCtx)?.safetyStatus).toBe('verify');

    // 1b. Shared CSV encoder: trim-then-check = + - @ | with numeric exemption
    expect(escapeCsvCell('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)");
    expect(escapeCsvCell('|cmd')).toBe("'|cmd");
    expect(escapeCsvCell('  @foo')).toBe("'  @foo");
    expect(escapeCsvCell('-1.25')).toBe('-1.25');
    expect(escapeCsvCell('+3.3e2')).toBe('+3.3e2');
    expect(escapeCsvCell(' -bad')).toBe("' -bad");

    // 2. Exact Liang-Barsky obstacle check catches a thin obstacle that sparse sampling could step over
    const thinObs = [{
      id: 'c-thin',
      kind: 'component' as const,
      label: 'R_THIN',
      side: 'TOP' as const,
      minXMm: 49.95,
      minYMm: -5,
      maxXMm: 50.05,
      maxYMm: 5,
    }];
    const hits = checkRouteObstacles([{ xMm: 0, yMm: 0 }, { xMm: 100, yMm: 0 }], thinObs, 'TOP');
    expect(hits.length).toBe(1);
    expect(hits[0].obstacle.id).toBe('c-thin');

    // 3. Through-board traveler steps include feed-through + opposite-side inspection
    const thruMod = createDefaultReworkMod(2, 'white-wire');
    thruMod.fromPt = { xMm: 10, yMm: 10 };
    thruMod.toPt = { xMm: 25, yMm: 10 };
    thruMod.side = 'TOP';
    thruMod.toSide = 'BOT';
    thruMod.fromTerminationMode = 'lifted-lead';
    thruMod.fromTarget = 'U1.4';
    thruMod.toTarget = 'R2.1';
    thruMod.fromNetName = 'SIG_A';
    thruMod.toNetName = 'SIG_B';
    const steps = generateTechnicianSteps(thruMod);
    expect(steps.some((s) => /Feed Through/i.test(s.phase))).toBe(true);
    expect(steps.some((s) => /BOTH TOP and BOT/i.test(s.instruction))).toBe(true);

    // 4. DMM matrix includes lifted-lead isolation check + DNP parallel-path caveat
    const dnpMod = createDefaultReworkMod(3, 'remove-component');
    dnpMod.fromPt = { xMm: 5, yMm: 5 };
    dnpMod.toPt = { xMm: 5, yMm: 5 };
    dnpMod.fromTarget = 'R9.1';
    dnpMod.fromNetName = 'NET_X';
    const dmm = buildContinuityMatrix([thruMod, dnpMod]);
    expect(dmm.some((r) => r.checkType === 'Isolation' && /lifted lead/i.test(r.probeA))).toBe(true);
    expect(dmm.some((r) => r.expected.includes('parallel paths'))).toBe(true);

    // 5. Schema-validated imports reject malformed entries
    const validated = validateReworkModsArray([thruMod, { bad: true }, { id: 'x', label: 'L', kind: 'nope', side: 'TOP', fromPt: { xMm: 0, yMm: 0 }, toPt: { xMm: 1, yMm: 1 } }]);
    expect(validated.mods).toHaveLength(1);
    expect(validated.rejected).toBe(2);

    // 6. Hashless keys refused by loadReworkMods / saveReworkMods
    saveReworkMods('default', [thruMod]);
    expect(loadReworkMods('default')).toEqual([]);
    expect(loadReworkMods('unknown')).toEqual([]);

    // 7. Classification fixes: LED1/FID1 no longer misclassified; VCC_3V3/AVDD_1V8 are power; RELAY_NC is not proven NC
    expect(classifyPowerComponentRole({ refDes: 'LED1', pinIds: ['1', '2'] })).toBe('other');
    expect(classifyPowerComponentRole({ refDes: 'FID1', pinIds: ['1'] })).toBe('other');
    expect(classifyPowerComponentRole({ refDes: 'L1', pinIds: ['1', '2'] })).toBe('inductor/choke');
    expect(classifyNetName('VCC_3V3').classes).toContain('power');
    expect(classifyNetName('AVDD_1V8').classes).toContain('power');
    expect(classifyNetName('RELAY_NC').classes).not.toContain('no-connect');

    // 8. Non-self-closing <pinref>...</pinref> renames both open and close tags cleanly
    const compat = normalizeIpc2581Compatibility('<Net name="A"><pinref Pin="1" ComponentRef="R1"></pinref></Net>', { drillPads: false });
    expect(compat.xml).toContain('<PinRef pin="1" componentRef="R1"></PinRef>');
    expect(compat.xml).not.toContain('</pinref>');
  });
});

describe('unresolved rework targets (P0-3)', () => {
  it('bus wizard validation rejects unresolved/self pairs atomically, accepts resolved', () => {
    expect(validateBusReworkPairs([
      { fromTarget: 'pin/U1.1', toTarget: 'pin/U2.1', fromPt: { xMm: 1, yMm: 1 }, toPt: { xMm: 2, yMm: 2 } },
      { fromTarget: 'pin/NOPE.9', toTarget: 'pin/U2.2', fromPt: null, toPt: { xMm: 3, yMm: 3 } },
    ])).toEqual(['pair 2 Start (A) "pin/NOPE.9"']);
    expect(validateBusReworkPairs([
      { fromTarget: 'U1.1', toTarget: 'u1.1', fromPt: { xMm: 1, yMm: 1 }, toPt: { xMm: 1, yMm: 1 } },
    ])).toHaveLength(1);
    expect(validateBusReworkPairs([
      { fromTarget: 'pin/U1.1', toTarget: 'pin/U2.1', fromPt: { xMm: 1, yMm: 1 }, toPt: { xMm: 2, yMm: 2 } },
    ])).toEqual([]);
  });

  it('unresolved mod fails compliance, is not placed, and traveler/steps/DMM are blocked', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromTarget = 'pin/NOPE.9';
    mod.fromTargetResolved = false;
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.toTarget = 'pin/U2.1';
    mod.toTargetResolved = true;
    mod.toPt = { xMm: 20, yMm: 0 };
    mod.toNetName = 'SIG_B';
    expect(unresolvedReworkTargets(mod)).toHaveLength(1);
    expect(isModPlaced(mod)).toBe(false);
    const res = evaluateReworkCompliance(mod);
    expect(res.status).toBe('fail');
    expect(res.checks.some((c) => c.id === 'unresolved-target' && c.severity === 'fail')).toBe(true);
    const steps = generateTechnicianSteps(mod);
    expect(steps).toHaveLength(1);
    expect(steps[0].instruction).toContain('Do not solder');
    expect(buildContinuityMatrix([mod])).toEqual([]);
    const md = exportReworkMarkdownWithSteps('B', [mod], exportReworkMarkdown('B', [mod]));
    expect(md).toContain('DO NOT RELEASE');
    expect(md).not.toContain('Cut length');
    expect(exportReworkHtml('B', [mod])).toContain('DO NOT RELEASE');
    expect(exportReworkEcoSummary('B', [mod])).toContain('DO NOT RELEASE');
  });

  it('net check fails rail-to-rail without cut, warns cross-net and unknown net', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromTarget = 'pin/U1.1'; mod.toTarget = 'pin/U2.1';
    mod.fromTargetResolved = true; mod.toTargetResolved = true;
    mod.fromPt = { xMm: 0, yMm: 0 }; mod.toPt = { xMm: 30, yMm: 0 };
    mod.fromNetName = '5V'; mod.toNetName = 'GND';
    expect(evaluateReworkCompliance(mod).checks.some((c) => c.id === 'net-bridge' && c.severity === 'fail')).toBe(true);
    mod.cutTraceRequired = true; mod.cutPt = { xMm: 15, yMm: 0 };
    expect(evaluateReworkCompliance(mod).checks.some((c) => c.id === 'net-bridge' && c.severity === 'warn')).toBe(true);
    mod.fromNetName = 'SIG_A'; mod.toNetName = null;
    expect(evaluateReworkCompliance(mod).checks.some((c) => c.id === 'net-unverified')).toBe(true);
    // live net context overrides stored names
    expect(evaluateReworkCompliance(mod, [], { fromNetName: 'SIG_A', toNetName: 'SIG_A' })
      .checks.some((c) => c.id === 'net-unverified' || c.id === 'net-bridge')).toBe(false);
  });

  it('import validation rejects malformed resolution/net fields', () => {
    const mod = createDefaultReworkMod(1);
    const bad = { ...mod, fromTargetResolved: 'yes' };
    expect(validateReworkModsArray([bad]).rejected).toBe(1);
    expect(validateReworkModsArray([{ ...mod, fromTargetResolved: false, fromNetName: null }]).mods).toHaveLength(1);
  });

  it('legacy bond points without kind import as staking; invalid kind rejects', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.toPt = { xMm: 40, yMm: 0 };
    const legacy = {
      ...mod,
      customBondPoints: [
        { xMm: 10, yMm: 0 },
        { xMm: 25, yMm: 0, tMm: 25 },
        { xMm: 32, yMm: 0, kind: 'tie-down', tMm: 32 },
      ],
    };
    const res = validateReworkModsArray([legacy]);
    expect(res.rejected).toBe(0);
    expect(res.mods[0].customBondPoints?.map((bp) => bp.kind)).toEqual(['staking', 'staking', 'tie-down']);
    // Traveler export shows the defaulted kind, never "undefined".
    const md = exportReworkMarkdown('LegacyBoard', res.mods);
    expect(md).toContain('staking @');
    expect(md).not.toContain('undefined @');
    const badKind = { ...mod, customBondPoints: [{ xMm: 10, yMm: 0, kind: 'glue' }] };
    expect(validateReworkModsArray([badKind]).rejected).toBe(1);
  });
});

describe('hidden rework mods and traveler export', () => {
  const unresolved = (label: string, visible: boolean) => {
    const mod = createDefaultReworkMod(1);
    mod.label = label;
    mod.visible = visible;
    mod.fromTarget = 'pin/NOPE.9';
    mod.fromTargetResolved = false;
    mod.toTarget = 'pin/U2.1';
    mod.toTargetResolved = true;
    mod.toPt = { xMm: 20, yMm: 0 };
    return mod;
  };
  const placed = (label: string, visible: boolean) => {
    const mod = createDefaultReworkMod(2);
    mod.label = label;
    mod.visible = visible;
    mod.fromTarget = 'pin/U1.1';
    mod.fromTargetResolved = true;
    mod.toTarget = 'pin/U2.1';
    mod.toTargetResolved = true;
    mod.toPt = { xMm: 20, yMm: 0 };
    return mod;
  };

  it('hidden unresolved mods do not block; visible unresolved do; mixed blocks only on visible', () => {
    expect(reworkTravelerBlockers([unresolved('HID1', false)])).toEqual([]);
    expect(reworkTravelerBlockers([unresolved('VIS1', true)])).toEqual([
      'VIS1: Start (A) "pin/NOPE.9" is unresolved',
    ]);
    expect(reworkTravelerBlockers([unresolved('HID1', false), unresolved('VIS1', true)])).toEqual([
      'VIS1: Start (A) "pin/NOPE.9" is unresolved',
    ]);
    expect(reworkTravelerBlockers([placed('OK1', true), unresolved('HID1', false)])).toEqual([]);
  });

  it('traveler exports exclude hidden mods entirely', () => {
    const mods = [placed('VISOK', true), unresolved('HIDBAD', false)];
    const md = exportReworkMarkdown('B', mods);
    expect(md).toContain('VISOK');
    expect(md).not.toContain('HIDBAD');
    expect(md).not.toContain('DO NOT RELEASE');
    const csv = exportReworkCsv(mods);
    expect(csv).toContain('VISOK');
    expect(csv).not.toContain('HIDBAD');
    const html = exportReworkHtml('B', mods);
    expect(html).toContain('VISOK');
    expect(html).not.toContain('HIDBAD');
    expect(html).not.toContain('DO NOT RELEASE');
    const eco = exportReworkEcoSummary('B', mods);
    expect(eco).toContain('VISOK');
    expect(eco).not.toContain('HIDBAD');
    expect(eco).toContain('(1 mod(s))');
    const steps = exportReworkMarkdownWithSteps('B', mods, md);
    expect(steps).not.toContain('HIDBAD');
    expect(buildContinuityMatrix(mods).every((r) => r.modLabel === 'VISOK')).toBe(true);
    expect(buildContinuityMatrix(mods).length).toBeGreaterThan(0);
  });

  it('all-hidden traveler is empty, not blocked', () => {
    const mods = [unresolved('HIDBAD', false)];
    expect(exportReworkMarkdown('B', mods)).toContain('No visible rework modifications');
    expect(exportReworkCsv(mods).split('\n')).toHaveLength(1);
    expect(exportReworkHtml('B', mods)).not.toContain('HIDBAD');
    expect(exportReworkEcoSummary('B', mods)).toContain('(0 mod(s))');
  });
});
