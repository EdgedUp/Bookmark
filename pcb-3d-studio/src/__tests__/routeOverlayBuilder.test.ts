import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildConnectivity, buildPowerTreeFromRail, findAlternatePaths, findPath,
  type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  buildLogicalRouteOverlay, buildPowerChainRouteOverlay,
  buildPowerEdgeRouteOverlay, buildPowerTreeRouteOverlay,
  disconnectedDiagnosticSnippet,
  routeOverlayNetEdgeKey, ROUTE_OVERLAY_DEFAULT_MAX_HOPS,
  type ResolvedCopperHops,
} from '../plugins/connectivity/routeOverlayBuilder';
import type { CopperPathHop, PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import { deriveRouteSteps } from '../plugins/connectivity/routeOverlayOrchestration';

function bom(refDes: string, partNumber = 'PART-1', packageName = 'QFN-32'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber, packageName, side: 'TOP', mount: 'SMT',
    populate: 'YES', pinCount: 0, nets: [], attributes: {}, extras: {}, matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string | null): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name: '', componentId: `comp/${refDes}`, refDes,
    netId: netName ? `net/${netName}` : null, netName,
  };
}
function net(name: string): NetSummary {
  return { id: `net/${name}`, name, pinCount: 0 };
}

function hop(partial: Partial<CopperPathHop>): CopperPathHop {
  return {
    kind: 'trace', layerName: 'F.Cu',
    from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
    lengthMm: 10, widthMm: 0.25, copperOz: 1, er: 4.2, isInternal: false,
    resistanceOhm: 0.01, delayPs: 60, viaPour: false, estimated: false,
    ...partial,
  };
}
function copper(
  netName: string, fromKey: string, toKey: string,
  hops: CopperPathHop[], found = true,
): PinToPinMetrics {
  const split = (k: string) => {
    const i = k.lastIndexOf('.');
    return { componentRef: k.slice(0, i), pin: k.slice(i + 1) };
  };
  return {
    found, netName, from: split(fromKey), to: split(toKey), metric: 'length',
    lengthMm: hops.reduce((a, h) => a + h.lengthMm, 0),
    delayPs: 0, resistanceOhm: 0, hops,
    confidence: found ? 'exact' : 'disconnected', estimated: false, diagnostics: [],
  };
}

/** LDO board: J1 +5V -> U1 regulator -> +3V3 -> J2, C1 across GND/+3V3. */
function ldoGraph(): ConnectivityGraph {
  const pins = [
    pin('J1', '1', '+5V'), pin('J1', '2', 'GND'),
    pin('U1', '3', '+5V'), pin('U1', '2', 'GND'), pin('U1', '5', '+3V3'),
    pin('J2', '1', '+3V3'),
    pin('C1', '1', 'GND'), pin('C1', '2', '+3V3'),
  ];
  return buildConnectivity({
    nets: ['+5V', 'GND', '+3V3'].map(net),
    pins,
    bomRows: [
      bom('J1', 'CONN', 'CONN'), bom('U1', 'LDO-REG', 'SOT-223'),
      bom('J2', 'CONN', 'CONN'), bom('C1', '100nF capacitor', '0402'),
    ],
    ipcGeometry: null,
    rawXml: null,
  });
}

function ldoResolved(): ResolvedCopperHops {
  return new Map([
    // Endpoint segment: route starts on +5V, resolved from the J1 source pin.
    [routeOverlayNetEdgeKey('+5V', 'J1.1', 'U1.3'),
      copper('+5V', 'J1.1', 'U1.3', [
        hop({ from: { x: 0, y: 0 }, to: { x: 8, y: 0 } }),
        hop({
          kind: 'via', from: { x: 8, y: 0 }, to: { x: 8, y: 0 },
          layerName: 'F.Cu', toLayerName: 'B.Cu', lengthMm: 1.6,
        }),
      ])],
    [routeOverlayNetEdgeKey('+3V3', 'U1.5', 'J2.1'),
      copper('+3V3', 'U1.5', 'J2.1', [
        hop({
          kind: 'pour', viaPour: true, layerName: 'B.Cu',
          from: { x: 12, y: 2 }, to: { x: 20, y: 2 },
          planeHop: {
            layerName: 'B.Cu', netName: '+3V3', areaMm2: 1200,
            bboxMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
            estimated: true,
          },
        }),
      ])],
  ]);
}

describe('buildLogicalRouteOverlay', () => {
  it('LDO +5V -> J2: [+5V copper, U1 hop, +3V3 copper] in step order', () => {
    const g = ldoGraph();
    const pathResult = findPath(g, '+5V', 'J2', { avoidPowerGround: true });
    expect(pathResult.steps.map((s) => s.label)).toEqual([
      '+5V', 'U1.3', 'U1', 'U1.5', '+3V3', 'J2.1', 'J2',
    ]);
    const stamp = { sessionId: 7, contentHash: 'abc123', geometryVersion: 3 };
    const result = buildLogicalRouteOverlay(g, pathResult, ldoResolved(), {
      stamp, componentBodyHeightsMm: new Map([['U1', 1.8]]),
    });
    expect(result.stamp).toEqual(stamp);
    expect(result.truncated).toBe(false);
    expect(result.legs.map((l) => l.netName ?? l.refDes)).toEqual(['+5V', 'U1', '+3V3']);
    expect(result.legs.map((l) => l.kind)).toEqual(['net', 'component-hop', 'net']);
    expect(result.legs.map((l) => l.stepIndex)).toEqual([0, 2, 4]);
    expect(new Set(result.legs.map((l) => l.legId)).size).toBe(3);

    const [inLeg, u1Leg, outLeg] = result.legs;
    expect(inLeg.fromPin).toBeNull(); // route starts on the +5V net itself
    expect(inLeg.toPin).toBe('U1.3');
    expect(inLeg.segments.map((s) => s.kind)).toEqual(['trace', 'via']);
    expect(inLeg.segments[1].toLayerName).toBe('B.Cu');
    expect(inLeg.estimated).toBe(false);

    expect(u1Leg.fromPin).toBe('U1.3');
    expect(u1Leg.toPin).toBe('U1.5');
    expect(u1Leg.side).toBe('TOP');
    expect(u1Leg.bodyHeightMm).toBe(1.8);
    expect(u1Leg.segments).toHaveLength(1);
    expect(u1Leg.segments[0].kind).toBe('component-hop');
    expect(u1Leg.segments[0].estimated).toBe(true); // logical assumption

    expect(outLeg.fromPin).toBe('U1.5');
    expect(outLeg.toPin).toBe('J2.1');
    expect(outLeg.segments.map((s) => s.kind)).toEqual(['pour']);
    // Plane-hop metadata passes through by reference, no coordinates.
    expect(outLeg.segments[0].planeHop).toMatchObject({
      layerName: 'B.Cu', netName: '+3V3', estimated: true,
    });
    expect(outLeg.segments[0]).not.toHaveProperty('pourPolygon');
    // Step player carries distinct plane hops for Peek chips.
    const steps = deriveRouteSteps(result, {});
    expect(steps[2].planeHops).toHaveLength(1);
    expect(steps[2].planeHops[0].layerName).toBe('B.Cu');
    expect(steps[0].planeHops).toEqual([]);
    // +3V3 is an intermediate power net: shortcut warning overrides tint.
    expect(pathResult.shortcutNets).toEqual(['+3V3']);
    expect(outLeg.warnings.map((w) => w.kind)).toContain('shortcut-net');
    expect(outLeg.tintOverride).toBe('warning');
    expect(outLeg.segments[0].tintOverride).toBe('warning');
    expect(inLeg.tintOverride).toBeNull();
  });

  it('alternate through GND + C1 carries shortcut and capacitor warnings', () => {
    const g = ldoGraph();
    const alternates = findAlternatePaths(g, '+5V', 'J2', 4, { avoidPowerGround: true });
    const alt = alternates.find(
      (a) => a.shortcutNets.includes('GND') && a.capacitorComponents.includes('C1'),
    );
    expect(alt).toBeDefined();
    const result = buildLogicalRouteOverlay(g, alt!, new Map());
    const gndLeg = result.legs.find((l) => l.netName === 'GND')!;
    expect(gndLeg).toBeDefined();
    expect(gndLeg.warnings.map((w) => w.kind)).toContain('shortcut-net');
    expect(gndLeg.tintOverride).toBe('warning');
    const c1Leg = result.legs.find((l) => l.refDes === 'C1')!;
    expect(c1Leg).toBeDefined();
    expect(c1Leg.kind).toBe('component-hop');
    expect(c1Leg.warnings.map((w) => w.kind)).toContain('capacitor-component');
    expect(c1Leg.tintOverride).toBe('warning');
    expect(c1Leg.segments[0].warnings.map((w) => w.kind)).toContain('capacitor-component');
    // Step order preserved across the whole alternate.
    const stepIndexes = result.legs.map((l) => l.stepIndex);
    expect(stepIndexes).toEqual([...stepIndexes].sort((a, b) => a - b));
  });

  it('disconnected, dense and missing copper degrade to estimated dashed chords', () => {
    const g = ldoGraph();
    const pathResult = findPath(g, '+5V', 'J2', { avoidPowerGround: true });
    const resolved: ResolvedCopperHops = new Map([
      [routeOverlayNetEdgeKey('+3V3', 'U1.5', 'J2.1'),
        copper('+3V3', 'U1.5', 'J2.1', [], false)],
    ]);
    const result = buildLogicalRouteOverlay(g, pathResult, resolved, {
      denseNetNames: ['+5V'],
    });
    const [inLeg, , outLeg] = result.legs;
    expect(inLeg.segments[0].kind).toBe('fallback-chord');
    expect(inLeg.segments[0].estimated).toBe(true);
    expect(inLeg.segments[0].dashed).toBe(true);
    // Open-ended endpoint leg: info note, not a dense-net warning,
    // even though +5V is dense (copper is not queried open-ended).
    expect(inLeg.warnings.map((w) => w.kind)).toContain('open-rail');
    expect(inLeg.warnings.map((w) => w.kind)).not.toContain('dense-net');
    expect(outLeg.segments[0].kind).toBe('fallback-chord');
    expect(outLeg.segments[0].estimated).toBe(true);
    expect(outLeg.warnings.map((w) => w.kind)).toContain('disconnected-copper');

    const missing = buildLogicalRouteOverlay(g, pathResult, new Map());
    expect(missing.legs[0].warnings.map((w) => w.kind)).toContain('open-rail');
    expect(missing.legs[0].segments[0].kind).toBe('fallback-chord');
    // Two-pin leg without resolved copper keeps missing-copper.
    expect(missing.legs[2].warnings.map((w) => w.kind)).toContain('missing-copper');
  });

  it('open-rail: info severity, exact wording, no warning tint', () => {
    const g = ldoGraph();
    const pathResult = findPath(g, '+5V', 'J2', { avoidPowerGround: true });
    const result = buildLogicalRouteOverlay(g, pathResult, new Map());
    const inLeg = result.legs[0];
    expect(inLeg.fromPin).toBeNull();
    const note = inLeg.warnings.find((w) => w.kind === 'open-rail')!;
    expect(note.severity).toBe('info');
    expect(note.message).toBe(
      'Open-ended rail leg for +5V; copper is not queried without two '
      + 'pin endpoints (showing estimated chord).',
    );
    expect(inLeg.tintOverride).toBeNull();
    expect(inLeg.segments[0].tintOverride).toBeNull();
    expect(inLeg.segments[0].warnings).toContain(note);
  });

  it('disconnected-copper appends prioritized diagnostic snippet (<=160 chars)', () => {
    const long = `pour on SECRET_LAYER: 3 attachment groups could not be `
      + `joined without crossing a cutout ${'x'.repeat(200)}`;
    const diagnostics = [
      'pour on SECRET_LAYER: grid routing at cell 0.597 mm found no walkable path',
      'disconnected island note',
      'pour on SECRET_LAYER: cutout waypoints capped at 768; pour hops remain estimated',
      long,
    ];
    const snippet = disconnectedDiagnosticSnippet(diagnostics)!;
    expect(snippet.length).toBeLessThanOrEqual(160);
    expect(snippet).toContain('could not be joined');
    // Priority: capped > grid > generic disconnected.
    expect(disconnectedDiagnosticSnippet(diagnostics.slice(0, 3)))
      .toContain('waypoints capped');
    expect(disconnectedDiagnosticSnippet(diagnostics.slice(0, 2)))
      .toContain('grid routing');
    expect(disconnectedDiagnosticSnippet([diagnostics[1]]))
      .toContain('disconnected island');
    expect(disconnectedDiagnosticSnippet(['unrelated'])).toBeNull();

    const g = ldoGraph();
    const pathResult = findPath(g, '+5V', 'J2', { avoidPowerGround: true });
    const disc = copper('+3V3', 'U1.5', 'J2.1', [], false);
    disc.diagnostics = diagnostics;
    const result = buildLogicalRouteOverlay(g, pathResult, new Map([
      [routeOverlayNetEdgeKey('+3V3', 'U1.5', 'J2.1'), disc],
    ]));
    const outLeg = result.legs.find((l) => l.netName === '+3V3')!;
    const warning = outLeg.warnings.find((w) => w.kind === 'disconnected-copper')!;
    expect(warning.message).toContain('Diagnostic: pour on SECRET_LAYER');
    expect(warning.message).toContain('could not be joined');
    expect(warning.severity).not.toBe('info');
  });

  it('hop cap truncates in traversal order with flag (custom and 6000 default)', () => {
    const g = ldoGraph();
    const pathResult = findPath(g, '+5V', 'J2', { avoidPowerGround: true });
    const many = Array.from({ length: 10 }, (_, i) => hop({
      from: { x: i, y: 0 }, to: { x: i + 1, y: 0 }, lengthMm: 1,
    }));
    const resolved: ResolvedCopperHops = new Map([
      [routeOverlayNetEdgeKey('+5V', null, 'U1.3'), copper('+5V', 'J1.1', 'U1.3', many)],
    ]);
    const capped = buildLogicalRouteOverlay(g, pathResult, resolved, { maxHops: 4 });
    expect(capped.truncated).toBe(true);
    expect(capped.renderedHops).toBe(4);
    expect(capped.totalHops).toBeGreaterThan(4);
    // First leg keeps its first 4 hops, in order; later legs dropped.
    expect(capped.legs).toHaveLength(1);
    expect(capped.legs[0].segments.map((s) => s.from?.x)).toEqual([0, 1, 2, 3]);

    expect(ROUTE_OVERLAY_DEFAULT_MAX_HOPS).toBe(6000);
    const huge = Array.from({ length: 6001 }, (_, i) => hop({
      from: { x: i, y: 0 }, to: { x: i + 1, y: 0 }, lengthMm: 1,
    }));
    const defaulted = buildLogicalRouteOverlay(g, pathResult, new Map([
      [routeOverlayNetEdgeKey('+5V', null, 'U1.3'), copper('+5V', 'J1.1', 'U1.3', huge)],
    ]));
    expect(defaulted.truncated).toBe(true);
    expect(defaulted.renderedHops).toBe(6000);
  });
});

/** Real miao board graph + power tree (same construction as connectivity tests). */
function miaoGraphAndTree() {
  const xml = fs.readFileSync(
    path.resolve(__dirname, '../../public/samples/kicad-miao/miao.xml'), 'utf8');
  const geom = parseIpc2581Geometry(xml);
  const pins: PinSummary[] = [];
  const refs = new Set<string>();
  for (const [netName, keys] of Object.entries(geom.netPins)) {
    for (const k of keys) {
      const i = k.lastIndexOf('.');
      const ref = k.slice(0, i);
      refs.add(ref);
      pins.push(pin(ref, k.slice(i + 1), netName));
    }
  }
  const g = buildConnectivity({
    nets: Object.keys(geom.netPins).map(net),
    pins,
    bomRows: [...refs].map((r) => bom(r)),
    ipcGeometry: geom,
    rawXml: xml,
  });
  const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
  return { g, tree };
}

describe('power tree route overlay', () => {
  it('miao VBUS -> VCC: bridge, F1 hop, collapsed Net-(D2-A), D2 hop, VCC exit', () => {
    const { g, tree } = miaoGraphAndTree();
    expect(tree.found).toBe(true);
    const nameOf = (id: string) => g.netById.get(id)?.name;
    const edge = tree.edges.find(
      (e) => nameOf(e.fromNetId) === 'VBUS' && nameOf(e.toNetId) === 'VCC')!;
    expect(edge.viaComponents.map((c) => c.refDes)).toEqual(['F1', 'D2']);
    expect(edge.collapsedNetNames).toEqual(['Net-(D2-A)']);

    const [f1, d2] = edge.viaComponents;
    const collapsedFrom = `F1.${f1.toPin}`;
    const collapsedTo = `D2.${d2.fromPin}`;
    const resolved: ResolvedCopperHops = new Map([
      [routeOverlayNetEdgeKey('Net-(D2-A)', collapsedFrom, collapsedTo),
        copper('Net-(D2-A)', collapsedFrom, collapsedTo, [
          hop({ from: { x: 30, y: 5 }, to: { x: 34, y: 5 } }),
        ])],
    ]);
    const result = buildPowerEdgeRouteOverlay(g, edge, resolved);
    expect(result.legs.map((l) => l.netName ?? l.refDes)).toEqual([
      'VBUS', 'F1', 'Net-(D2-A)', 'D2', 'VCC',
    ]);
    expect(result.legs.map((l) => l.kind)).toEqual([
      'net', 'component-hop', 'net', 'component-hop', 'net',
    ]);
    const [bridge, f1Leg, collapsed, d2Leg, exit] = result.legs;
    expect(bridge.fromPin).toBeNull();
    expect(bridge.toPin).toBe(`F1.${f1.fromPin}`);
    expect(f1Leg.fromPin).toBe(`F1.${f1.fromPin}`);
    expect(f1Leg.toPin).toBe(collapsedFrom);
    expect(collapsed.fromPin).toBe(collapsedFrom);
    expect(collapsed.toPin).toBe(collapsedTo);
    expect(collapsed.segments.map((s) => s.kind)).toEqual(['trace']);
    expect(collapsed.estimated).toBe(false);
    expect(d2Leg.fromPin).toBe(collapsedTo);
    expect(d2Leg.toPin).toBe(`D2.${d2.toPin}`);
    expect(exit.fromPin).toBe(`D2.${d2.toPin}`);
    expect(exit.toPin).toBeNull();
    // Unresolved bridge/exit are estimated fallback chords, not dropped.
    expect(bridge.segments[0].kind).toBe('fallback-chord');
    expect(exit.segments[0].kind).toBe('fallback-chord');
    expect(result.truncated).toBe(false);
  });

  it('whole tree is BFS depth order; root-to-node chain follows parents', () => {
    const { g, tree } = miaoGraphAndTree();
    const whole = buildPowerTreeRouteOverlay(g, tree, new Map());
    const depths = whole.legs.map((l) => l.depth ?? -1);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    expect(whole.legs.some((l) => l.netName === 'Net-(D2-A)')).toBe(true);

    const target = tree.nodes.find((n) => n.netName === '+3.3V')!;
    const chain = buildPowerChainRouteOverlay(g, tree, target.netId, new Map());
    const labels = chain.legs.map((l) => l.netName ?? l.refDes);
    expect(labels[0]).toBe('VBUS');
    expect(labels).toContain('Net-(D2-A)');
    expect(labels.indexOf('VCC')).toBeLessThan(labels.lastIndexOf('+3.3V'));
    expect(labels[labels.length - 1]).toBe('+3.3V');
    const chainDepths = chain.legs.map((l) => l.depth ?? -1);
    expect(chainDepths).toEqual([...chainDepths].sort((a, b) => a - b));

    // Depth cap truncates whole-tree output and flags it.
    const shallow = buildPowerTreeRouteOverlay(g, tree, new Map(), { maxDepth: 1 });
    expect(shallow.truncated).toBe(true);
    expect(shallow.legs.every((l) => (l.depth ?? Infinity) <= 1)).toBe(true);
    expect(shallow.legs.length).toBeLessThan(whole.legs.length);
  });

  it('parallel edges stay separate legs with Z-only offset, XY untouched', () => {
    const pins = [
      pin('F1', '1', 'VBUS'), pin('F1', '2', 'VCC'),
      pin('F2', '1', 'VBUS'), pin('F2', '2', 'VCC'),
    ];
    const g = buildConnectivity({
      nets: ['VBUS', 'VCC'].map(net), pins,
      bomRows: [bom('F1'), bom('F2')], ipcGeometry: null, rawXml: null,
    });
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.edges).toHaveLength(2);
    const bridgeHop = hop({ from: { x: 1, y: 2 }, to: { x: 3, y: 2 } });
    const resolved: ResolvedCopperHops = new Map([
      [routeOverlayNetEdgeKey('VBUS', null, 'F1.1'), copper('VBUS', 'J1.1', 'F1.1', [bridgeHop])],
      [routeOverlayNetEdgeKey('VBUS', null, 'F2.1'), copper('VBUS', 'J1.1', 'F2.1', [bridgeHop])],
    ]);
    const result = buildPowerTreeRouteOverlay(g, tree, resolved);
    const bridges = result.legs.filter((l) => l.netName === 'VBUS');
    expect(bridges).toHaveLength(2);
    expect(bridges[0].legId).not.toBe(bridges[1].legId);
    expect(bridges.map((l) => l.parallelIndex)).toEqual([0, 1]);
    expect(bridges.map((l) => l.zOffsetMm)).toEqual([0, 0.015]);
    // Same XY geometry on both parallel legs; only Z separates them.
    expect(bridges[0].segments[0].from).toEqual(bridges[1].segments[0].from);
    expect(bridges[0].segments[0].to).toEqual(bridges[1].segments[0].to);
    expect(bridges[0].segments[0].zOffsetMm).toBe(0);
    expect(bridges[1].segments[0].zOffsetMm).toBeCloseTo(0.015);
    // Component hops of the parallel edges are likewise separated.
    const compLegs = result.legs.filter((l) => l.kind === 'component-hop');
    expect(compLegs.map((l) => l.refDes).sort()).toEqual(['F1', 'F2']);
    expect(new Set(compLegs.map((l) => l.zOffsetMm))).toEqual(new Set([0, 0.015]));
  });

  it('edge cap truncates whole-tree output in BFS order with flag', () => {
    const { g, tree } = miaoGraphAndTree();
    const capped = buildPowerTreeRouteOverlay(g, tree, new Map(), { maxEdges: 1 });
    expect(capped.truncated).toBe(true);
    // Only the first BFS edge (VBUS -> VCC) remains.
    expect(capped.legs.map((l) => l.netName ?? l.refDes)).toEqual([
      'VBUS', 'F1', 'Net-(D2-A)', 'D2', 'VCC',
    ]);
  });
});
