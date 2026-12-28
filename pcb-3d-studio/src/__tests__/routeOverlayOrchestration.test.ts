import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildConnectivity, buildPowerTreeFromRail, findPath,
  type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  buildRouteOverlayAsync, deriveRouteSteps, nextRouteStepIndex,
  routeStepIndexForPathStep, shouldHandleRouteEscape,
} from '../plugins/connectivity/routeOverlayOrchestration';
import { createSignalsWorkerClient } from '../plugins/signals/signalsWorkerClient';
import type { CopperPathHop, PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';

function bom(refDes: string, side = 'TOP'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: 'PART-1', packageName: '0402',
    side, mount: 'SMT', populate: 'YES', pinCount: 0, nets: [],
    attributes: {}, extras: {}, matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name: '', componentId: `comp/${refDes}`,
    refDes, netId: `net/${netName}`, netName,
  };
}
function net(name: string): NetSummary {
  return { id: `net/${name}`, name, pinCount: 0 };
}
function hop(partial: Partial<CopperPathHop>): CopperPathHop {
  return {
    kind: 'trace', layerName: 'F.Cu', from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
    lengthMm: 10, widthMm: 0.25, copperOz: 1, er: 4.2, isInternal: false,
    resistanceOhm: 0.01, delayPs: 60, viaPour: false, estimated: false, ...partial,
  };
}
function copper(netName: string, fromKey: string, toKey: string): PinToPinMetrics {
  const split = (k: string) => {
    const i = k.lastIndexOf('.');
    return { componentRef: k.slice(0, i), pin: k.slice(i + 1) };
  };
  return {
    found: true, netName, from: split(fromKey), to: split(toKey), metric: 'length',
    lengthMm: 10, delayPs: 0, resistanceOhm: 0, hops: [hop({ layerName: netName === '+3V3' ? 'B.Cu' : 'F.Cu' })],
    confidence: 'exact', estimated: false, diagnostics: [],
  };
}

/** LDO: J1 -+5V-> U1 (BOTTOM) -+3V3-> J2. */
function ldoGraph(): ConnectivityGraph {
  const graph = buildConnectivity({
    nets: ['+5V', 'GND', '+3V3'].map(net),
    pins: [
      pin('J1', '1', '+5V'), pin('J1', '2', 'GND'),
      pin('U1', '3', '+5V'), pin('U1', '2', 'GND'), pin('U1', '5', '+3V3'),
      pin('J2', '1', '+3V3'),
    ],
    bomRows: [bom('J1'), bom('U1', 'BOTTOM'), bom('J2')],
    ipcGeometry: null,
    rawXml: null,
  });
  const place = (key: string, x: number, y: number, layer: string) => {
    const p = graph.pins.find((candidate) => candidate.key === key)!;
    p.positionMm = { x, y };
    p.padLayers = [layer];
  };
  place('J1.1', 0, 0, 'F.Cu');
  place('U1.3', 8, 0, 'B.Cu');
  place('U1.5', 10, 2, 'B.Cu');
  place('J2.1', 20, 2, 'F.Cu');
  return graph;
}

const STAMP = { sessionId: 3, contentHash: 'abc', geometryVersion: 2 };

describe('buildRouteOverlayAsync (logical LDO)', () => {
  it('queries distinct pin-to-pin segments, stamps result, derives steps', async () => {
    const graph = ldoGraph();
    const path = findPath(graph, 'J1.1', 'J2.1', { avoidPowerGround: true });
    expect(path.found).toBe(true);
    const calls: string[] = [];
    const outcome = await buildRouteOverlayAsync({
      graph,
      selection: { kind: 'logical', path },
      stamp: STAMP,
      layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
      queryPinPath: async (netName, from, to) => {
        calls.push(`${netName}:${from}->${to}`);
        return copper(netName, from, to);
      },
    });
    expect(outcome).not.toBeNull();
    expect(calls).toEqual(['+5V:J1.1->U1.3', '+3V3:U1.5->J2.1']);
    expect(outcome!.queriedCount).toBe(2);
    expect(outcome!.resolvedCount).toBe(2);
    expect(outcome!.result.stamp).toEqual(STAMP);
    expect(outcome!.result.legs.map((l) => l.netName ?? l.refDes))
      .toEqual(['+5V', 'U1', '+3V3']);
    expect(outcome!.result.legs[0].segments[0].kind).toBe('trace');
    // Steps: one per leg, BOTTOM approach for the bottom-side regulator.
    expect(outcome!.steps.map((s) => s.side)).toEqual(['TOP', 'BOTTOM', 'BOTTOM']);
    expect(outcome!.steps[1].label).toContain('U1');
    expect(outcome!.steps[0].bboxMm).not.toBeNull();
    // Pin path-step maps to the following leg.
    const pinStep = path.steps.findIndex((s) => s.label === 'U1.3');
    expect(routeStepIndexForPathStep(outcome!.steps, pinStep)).toBe(1);
  });

  it('aborts with null when the stamp guard goes stale mid-run', async () => {
    const graph = ldoGraph();
    const path = findPath(graph, 'J1.1', 'J2.1', { avoidPowerGround: true });
    let current = true;
    const outcome = await buildRouteOverlayAsync({
      graph,
      selection: { kind: 'logical', path },
      stamp: STAMP,
      isCurrent: () => current,
      queryPinPath: async (netName, from, to) => {
        current = false; // board switched during first query
        return copper(netName, from, to);
      },
    });
    expect(outcome).toBeNull();
  });

  it('dense nets and worker errors degrade to estimated chords', async () => {
    const graph = ldoGraph();
    graph.netById.get('net/+5V')!.segmentCount = 9000;
    const path = findPath(graph, 'J1.1', 'J2.1', { avoidPowerGround: true });
    const calls: string[] = [];
    const outcome = await buildRouteOverlayAsync({
      graph,
      selection: { kind: 'logical', path },
      stamp: STAMP,
      queryPinPath: async (netName) => {
        calls.push(netName);
        throw new Error('worker exploded');
      },
    });
    expect(calls).toEqual(['+3V3']); // dense +5V never queried
    expect(outcome!.denseNetNames).toEqual(['+5V']);
    expect(outcome!.errors[0]).toContain('worker exploded');
    const [denseLeg, , errorLeg] = outcome!.result.legs;
    expect(denseLeg.segments[0].kind).toBe('fallback-chord');
    expect(denseLeg.warnings.some((w) => w.kind === 'dense-net')).toBe(true);
    expect(errorLeg.segments[0].kind).toBe('fallback-chord');
    expect(errorLeg.segments[0].dashed).toBe(true);
  });

  it('query cap truncates in traversal order', async () => {
    const graph = ldoGraph();
    const path = findPath(graph, 'J1.1', 'J2.1', { avoidPowerGround: true });
    const outcome = await buildRouteOverlayAsync({
      graph,
      selection: { kind: 'logical', path },
      stamp: STAMP,
      maxQueries: 1,
      queryPinPath: async (netName, from, to) => copper(netName, from, to),
    });
    expect(outcome!.queriedCount).toBe(1);
    expect(outcome!.queryTruncatedCount).toBe(1);
    expect(outcome!.result.legs[2].segments[0].kind).toBe('fallback-chord');
  });
});

describe('buildRouteOverlayAsync (power edge F1 -> D2)', () => {
  it('resolves the collapsed intermediate net between series components', async () => {
    const graph = buildConnectivity({
      nets: ['VBUS', 'MID', 'VCC', 'GND'].map(net),
      pins: [
        pin('J1', '1', 'VBUS'), pin('F1', '1', 'VBUS'), pin('F1', '2', 'MID'),
        pin('D2', '1', 'MID'), pin('D2', '2', 'VCC'), pin('U1', '1', 'VCC'),
        pin('J1', '2', 'GND'), pin('U1', '2', 'GND'),
      ],
      bomRows: [bom('J1'), bom('F1'), bom('D2'), bom('U1')],
      ipcGeometry: null,
      rawXml: null,
    });
    const tree = buildPowerTreeFromRail(graph, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.found).toBe(true);
    const edge = tree.edges.find(
      (e) => e.viaComponents.map((c) => c.refDes).join('->') === 'F1->D2',
    );
    expect(edge, JSON.stringify(tree.edges)).toBeTruthy();
    const calls: string[] = [];
    const outcome = await buildRouteOverlayAsync({
      graph,
      selection: { kind: 'power-edge', edge: edge!, depth: 1 },
      stamp: STAMP,
      queryPinPath: async (netName, from, to) => {
        calls.push(`${netName}:${from}->${to}`);
        return copper(netName, from, to);
      },
    });
    // Rail bridges are open-ended (no query); only MID F1.2->D2.1 resolves.
    expect(calls).toEqual(['MID:F1.2->D2.1']);
    expect(outcome!.steps.map((s) => s.netName ?? s.refDes))
      .toEqual(['VBUS', 'F1', 'MID', 'D2', 'VCC']);
    expect(outcome!.result.legs[2].segments[0].kind).toBe('trace');
  });
});

describe('buildRouteOverlayAsync (whole power tree cap)', () => {
  it('caps parallel-edge explosions at 64 edges with truncation flag', async () => {
    const graph = buildConnectivity({
      nets: ['VBUS', 'VCC'].map(net),
      pins: [pin('F1', '1', 'VBUS'), pin('F1', '2', 'VCC')],
      bomRows: [bom('F1')],
      ipcGeometry: null,
      rawXml: null,
    });
    const edge = {
      fromNetId: 'net/VBUS', toNetId: 'net/VCC', componentId: 'comp/F1',
      refDes: 'F1', partNumber: '', role: 'fuse/protection' as const,
      viaComponents: [{
        componentId: 'comp/F1', refDes: 'F1', partNumber: '',
        role: 'fuse/protection' as const, fromPin: '1', toPin: '2',
      }],
      collapsedNetNames: [], chainTruncated: false,
    };
    const tree = {
      found: true, rootLabel: 'VBUS', rootNetId: 'net/VBUS', maxDepth: 1,
      nodes: [
        { netId: 'net/VBUS', netName: 'VBUS', depth: 0 },
        { netId: 'net/VCC', netName: 'VCC', depth: 1 },
      ],
      edges: Array.from({ length: 500 }, () => edge),
      note: '',
    } as never;
    const outcome = await buildRouteOverlayAsync({
      graph, selection: { kind: 'power-tree', tree }, stamp: STAMP,
      queryPinPath: async () => null,
    });
    expect(outcome!.result.truncated).toBe(true);
    expect(outcome!.result.legs.length).toBeLessThanOrEqual(64 * 3);
  });
});

describe('route player helpers', () => {
  it('nextRouteStepIndex clamps at both ends', () => {
    expect(nextRouteStepIndex(0, -1, 3)).toBe(0);
    expect(nextRouteStepIndex(0, 1, 3)).toBe(1);
    expect(nextRouteStepIndex(2, 1, 3)).toBe(2);
    expect(nextRouteStepIndex(0, 1, 0)).toBe(-1);
  });

  it('Esc guard: input/modal/contentEditable own the key', () => {
    expect(shouldHandleRouteEscape({ key: 'Escape' })).toBe(true);
    expect(shouldHandleRouteEscape({ key: 'Escape', targetTagName: 'INPUT' })).toBe(false);
    expect(shouldHandleRouteEscape({ key: 'Escape', targetTagName: 'SELECT' })).toBe(false);
    expect(shouldHandleRouteEscape({ key: 'Escape', targetIsContentEditable: true })).toBe(false);
    expect(shouldHandleRouteEscape({ key: 'Escape', modalOpen: true })).toBe(false);
    expect(shouldHandleRouteEscape({ key: 'Enter' })).toBe(false);
  });

  it('deriveRouteSteps pads degenerate bboxes and flags warnings', () => {
    const graph = ldoGraph();
    const path = findPath(graph, 'J1.1', 'J2.1', { avoidPowerGround: true });
    return buildRouteOverlayAsync({
      graph,
      selection: { kind: 'logical', path },
      stamp: STAMP,
      queryPinPath: async () => null,
    }).then((outcome) => {
      const steps = deriveRouteSteps(outcome!.result, {});
      for (const step of steps) {
        expect(step.bboxMm!.maxX - step.bboxMm!.minX).toBeGreaterThanOrEqual(2);
        expect(step.bboxMm!.maxY - step.bboxMm!.minY).toBeGreaterThanOrEqual(2);
      }
    });
  });
});

describe('shared signals worker client', () => {
  it('stampFor: stable geometryVersion per geometry identity', () => {
    const client = createSignalsWorkerClient(() => { throw new Error('no worker'); });
    const geomA = { traces: [] } as unknown as IpcBoardGeometry;
    const geomB = { traces: [] } as unknown as IpcBoardGeometry;
    const a1 = client.stampFor(1, 'hash', geomA);
    const a2 = client.stampFor(1, 'hash', geomA);
    const b = client.stampFor(1, 'hash', geomB);
    expect(a1).toEqual(a2);
    expect(b.geometryVersion).not.toBe(a1.geometryVersion);
    expect(client.stampFor(1, 'hash', null).geometryVersion).toBe(0);
    client.dispose();
  });

  it('local fallback reuses queryPinPath topology cache; accept drops stale', async () => {
    const client = createSignalsWorkerClient(() => { throw new Error('no worker'); });
    const geometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP', 'BOTTOM'],
      layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
      profileOutline: [], boardBoundsMm: null,
      traces: [{
        layerName: 'TOP', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0,
        widthMm: 0.2, lengthMm: 10, isArc: false,
      }],
      pads: [
        { layerName: 'TOP', net: 'SIG', x: 0, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, componentRef: 'U1', pin: '1' },
        { layerName: 'TOP', net: 'SIG', x: 10, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, componentRef: 'J1', pin: '1' },
      ],
      holes: [], polygons: [], components: [], packages: [], netPins: {},
    } as unknown as IpcBoardGeometry;
    const stamp = client.stampFor(1, 'hash', geometry);
    const args = {
      stamp, netName: 'SIG',
      fromPin: { componentRef: 'U1', pin: '1' },
      toPin: { componentRef: 'J1', pin: '1' },
      ipcGeometry: geometry, ipcStackup: null,
    };
    const first = await client.queryPinPath(args, { fallbackGeometry: geometry });
    expect(first?.path.found).toBe(true);
    expect(first?.timing.cacheHit).toBe(false);
    // Second query omits geometry: retained context + topology cache hit.
    const { ipcGeometry: _omit, ipcStackup: _omit2, ...rest } = args;
    const second = await client.queryPinPath(rest, { fallbackGeometry: geometry });
    expect(second?.path.found).toBe(true);
    expect(second?.timing.cacheHit).toBe(true);
    const stale = await client.queryPinPath(rest, {
      fallbackGeometry: geometry, accept: () => false,
    });
    expect(stale).toBeNull();
    client.dispose();
  });
});
