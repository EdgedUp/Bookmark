import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandArcSegment } from '../core/geometry/arcSegment';
import {
  parseIpc2581Geometry,
  type IpcBoardGeometry, type IpcHoleFeature, type IpcPadFeature,
  type IpcPolygonFeature, type IpcTraceSegment,
} from '../core/ipcGeometryParser';
import { parseIpc2581Stackup, type IpcStackupData, type IpcStackupLayerEntry } from '../core/ipcStackupParser';
import { buildConnectivity } from '../plugins/connectivity/connectivity';
import {
  buildCopperPathGraph, findPinToPinPath, queryPinToPin,
} from '../plugins/signals/copperPathGraph';
import { propagationDelayPs } from '../plugins/signals/signalAnalyzer';

function trace(partial: Partial<IpcTraceSegment>): IpcTraceSegment {
  const x1 = partial.x1 ?? 0, y1 = partial.y1 ?? 0, x2 = partial.x2 ?? 10, y2 = partial.y2 ?? 0;
  return {
    layerName: 'TOP', net: 'SIG', x1, y1, x2, y2,
    widthMm: 0.2, lengthMm: Math.hypot(x2 - x1, y2 - y1), isArc: false,
    ...partial,
  };
}

function pad(partial: Partial<IpcPadFeature>): IpcPadFeature {
  return {
    layerName: 'TOP', net: 'SIG', x: 0, y: 0,
    widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6,
    ...partial,
  };
}

function hole(partial: Partial<IpcHoleFeature>): IpcHoleFeature {
  return {
    name: 'V1', net: 'SIG', x: 0, y: 0, diameterMm: 0.3, padDiameterMm: 0.6,
    platingStatus: 'VIA', ...partial,
  };
}

function geom(partial: Partial<IpcBoardGeometry>): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'BOTTOM'],
    layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: null,
    traces: [], pads: [], holes: [], polygons: [],
    components: [], packages: [], netPins: {},
    ...partial,
  };
}

function stackupLayer(partial: Partial<IpcStackupLayerEntry> & { layerName: string }): IpcStackupLayerEntry {
  return {
    thicknessMm: null, tolPlusMm: null, tolMinusMm: null, sequence: null,
    materialType: null, specRefs: [], material: null,
    copperWeightOz: null, dielectricEr: null, color: null,
    ...partial,
  };
}

/** 4-layer stackup: 1 oz copper, 0.2 mm Er=4.4 dielectrics, 0.74 mm total. */
function fourLayerStackup(): IpcStackupData {
  const ordered: IpcStackupLayerEntry[] = [];
  const names = ['L1', 'L2', 'L3', 'L4'];
  names.forEach((name, i) => {
    ordered.push(stackupLayer({
      layerName: name, thicknessMm: 0.035, sequence: ordered.length + 1,
      materialType: 'CONDUCTOR', copperWeightOz: 1,
    }));
    if (i < names.length - 1) {
      ordered.push(stackupLayer({
        layerName: `D${i + 1}`, thicknessMm: 0.2, sequence: ordered.length + 1,
        materialType: 'DIELECTRIC', dielectricEr: 4.4,
      }));
    }
  });
  const layersByName: Record<string, IpcStackupLayerEntry> = {};
  for (const l of ordered) layersByName[l.layerName] = l;
  return {
    unit: 'MILLIMETER', overallThicknessMm: 0.74, whereMeasured: null,
    layersByName, orderedLayers: ordered, specsByName: {},
  };
}

function fourLayerGeom(partial: Partial<IpcBoardGeometry>): IpcBoardGeometry {
  return geom({
    conductorLayers: ['L1', 'L2', 'L3', 'L4'],
    layerSides: { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM' },
    ...partial,
  });
}

function physicalIslands(geometry: IpcBoardGeometry, netName: string): number | null {
  const g = buildConnectivity({
    nets: [{ id: `net/${netName}`, name: netName, pinCount: 0 }],
    pins: [], bomRows: [], ipcGeometry: geometry,
  });
  return g.nets.find((n) => n.name === netName)?.physicalIslands ?? null;
}

describe('copperPathGraph topology', () => {
  it('T-junction: stub is split off and excluded from the through path', () => {
    const geometry = geom({
      traces: [
        trace({ x1: 0, y1: 0, x2: 20, y2: 0 }),
        trace({ x1: 10, y1: 0, x2: 10, y2: 8 }),
      ],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 20, y: 0, componentRef: 'U2', pin: '1' }),
        pad({ x: 10, y: 8, componentRef: 'TP1', pin: '1' }),
      ],
    });
    const through = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(through.found).toBe(true);
    expect(through.lengthMm).toBeCloseTo(20, 9);
    expect(through.hops.every((h) => h.from.y === 0 && h.to.y === 0)).toBe(true);
    expect(through.confidence).toBe('exact');
    const toStub = findPinToPinPath(geometry, 'SIG', 'U1.1', 'TP1.1');
    expect(toStub.lengthMm).toBeCloseTo(18, 9);
  });

  it('X crossing: both traces split at the crossing point', () => {
    const geometry = geom({
      traces: [
        trace({ x1: 0, y1: 0, x2: 20, y2: 0 }),
        trace({ x1: 10, y1: -10, x2: 10, y2: 10 }),
      ],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 10, y: 10, componentRef: 'U2', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.lengthMm).toBeCloseTo(20, 9);
    expect(result.hops.some((h) =>
      (h.from.x === 10 && h.from.y === 0) || (h.to.x === 10 && h.to.y === 0))).toBe(true);
  });

  it('pin-pad projection splits the trace at the closest point', () => {
    const geometry = geom({
      traces: [trace({ x1: 0, y1: 0, x2: 20, y2: 0 })],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 10, y: 0.3, widthMm: 0.8, heightMm: 0.8, diameterMm: 0.8, componentRef: 'U2', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.lengthMm).toBeCloseTo(10.3, 9);
  });

  it('rotated rect pin pad is an exact terminal', () => {
    const geometry = geom({
      traces: [trace({ x1: 0, y1: 0, x2: 20, y2: 0 })],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({
          x: 20, y: 0, widthMm: 2, heightMm: 0.5, diameterMm: 2,
          shapeKind: 'rect', rotationDeg: 90, componentRef: 'U2', pin: '3',
        }),
      ],
    });
    const result = findPinToPinPath(geometry, 'SIG', { componentRef: 'U1', pin: '1' }, { componentRef: 'U2', pin: '3' });
    expect(result.found).toBe(true);
    expect(result.lengthMm).toBeCloseTo(20, 9);
    const missing = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.4');
    expect(missing.found).toBe(false);
    expect(missing.diagnostics.join(' ')).toContain('U2.4');
  });

  it('arc length matches the shared DRC expandArcSegment chord sum', () => {
    const arc = trace({
      x1: 0, y1: 0, x2: 20, y2: 0, isArc: true,
      centerX: 10, centerY: 0, clockwise: true, lengthMm: Math.PI * 10,
    });
    const geometry = geom({
      traces: [arc],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
    });
    const drcLength = expandArcSegment(arc).reduce((s, seg) => s + seg.lengthMm, 0);
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.lengthMm).toBeCloseTo(drcLength, 9);
    expect(result.hops.every((h) => h.kind === 'trace')).toBe(true);
  });
});

describe('copperPathGraph vias and spans', () => {
  it('through via: span-aware barrel z from stackup, exact electricals', () => {
    const geometry = fourLayerGeom({
      traces: [
        trace({ layerName: 'L1', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'L4', x1: 10, y1: 0, x2: 20, y2: 0 }),
      ],
      pads: [
        pad({ layerName: 'L1', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'L4', x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
      holes: [hole({ x: 10, y: 0, fromLayer: 'L1', toLayer: 'L4' })],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1', { stackup: fourLayerStackup() });
    expect(result.found).toBe(true);
    const viaHops = result.hops.filter((h) => h.kind === 'via');
    expect(viaHops.map((h) => [h.layerName, h.toLayerName])).toEqual([
      ['L1', 'L2'], ['L2', 'L3'], ['L3', 'L4'],
    ]);
    // L1 centre 0.0175 -> L4 centre 0.7225.
    expect(viaHops.reduce((s, h) => s + h.lengthMm, 0)).toBeCloseTo(0.705, 9);
    expect(result.lengthMm).toBeCloseTo(20.705, 9);
    expect(result.confidence).toBe('exact');
    expect(result.estimated).toBe(false);
  });

  it('blind via never bridges outside its span; buried via likewise', () => {
    const geometry = fourLayerGeom({
      traces: [
        trace({ layerName: 'L1', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'L2', x1: 10, y1: 0, x2: 20, y2: 0 }),
        trace({ layerName: 'L4', x1: 10, y1: 5, x2: 20, y2: 5 }),
        trace({ layerName: 'L1', x1: 10, y1: 0, x2: 10, y2: 5 }),
      ],
      pads: [
        pad({ layerName: 'L1', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'L2', x: 20, y: 0, componentRef: 'U2', pin: '1' }),
        pad({ layerName: 'L4', x: 20, y: 5, componentRef: 'U3', pin: '1' }),
      ],
      holes: [hole({ x: 10, y: 0, fromLayer: 'L1', toLayer: 'L2' })],
    });
    // L1 -> blind via -> L2 works.
    expect(findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1').found).toBe(true);
    // The L4 trace only touches the via XY column on L1 geometry, not the
    // barrel: no bridge to L4.
    const toBottom = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U3.1');
    expect(toBottom.found).toBe(false);
    expect(toBottom.confidence).toBe('disconnected');
  });

  it('unknown-span via: diagnostic, no bridge, island parity', () => {
    const geometry = geom({
      traces: [
        trace({ layerName: 'TOP', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'BOTTOM', x1: 10, y1: 0, x2: 20, y2: 0 }),
      ],
      pads: [
        pad({ layerName: 'TOP', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'BOTTOM', x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
      holes: [hole({ x: 10, y: 0, fromLayer: 'MYSTERY_DRILL', toLayer: 'OTHER_THING' })],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(false);
    expect(result.diagnostics.join(' ')).toContain('unknown-span');
    expect(physicalIslands(geometry, 'SIG')).toBeGreaterThan(1);
  });

  it('no stackup: proportional barrel fallback flagged estimated, confidence stays exact', () => {
    const geometry = geom({
      traces: [
        trace({ layerName: 'TOP', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'BOTTOM', x1: 10, y1: 0, x2: 20, y2: 0 }),
      ],
      pads: [
        pad({ layerName: 'TOP', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'BOTTOM', x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
      holes: [hole({ x: 10, y: 0, fromLayer: 'TOP', toLayer: 'BOTTOM' })],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.hops.filter((h) => h.kind === 'via')[0].lengthMm).toBeCloseTo(1.6, 9);
    expect(result.confidence).toBe('exact');
    expect(result.estimated).toBe(true);
  });
});

describe('copperPathGraph pours', () => {
  const pourPoly = (partial: Partial<IpcPolygonFeature>): IpcPolygonFeature => ({
    layerName: 'TOP', net: 'GND',
    points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 }],
    ...partial,
  });

  it('anti-pad pin inside a cutout is disconnected from the pour', () => {
    const geometry = geom({
      polygons: [
        pourPoly({}),
        pourPoly({
          net: '', isHole: true,
          points: [{ x: 28, y: 8 }, { x: 32, y: 8 }, { x: 32, y: 12 }, { x: 28, y: 12 }],
        }),
      ],
      pads: [
        pad({ net: 'GND', x: 5, y: 10, componentRef: 'U1', pin: '1' }),
        pad({ net: 'GND', x: 30, y: 10, componentRef: 'U2', pin: '1' }),
        pad({ net: 'GND', x: 35, y: 10, componentRef: 'U3', pin: '1' }),
      ],
    });
    const antiPad = findPinToPinPath(geometry, 'GND', 'U1.1', 'U2.1');
    expect(antiPad.found).toBe(false);
    expect(antiPad.confidence).toBe('disconnected');
    const inPour = findPinToPinPath(geometry, 'GND', 'U1.1', 'U3.1');
    expect(inPour.found).toBe(true);
    expect(inPour.confidence).toBe('pour');
    expect(inPour.estimated).toBe(true);
    expect(inPour.hops.some((h) => h.viaPour)).toBe(true);
    // Straight line U1->U3 crosses the anti-pad cutout, so the pour hop
    // routes around it: longer than the 30 mm straight distance.
    expect(inPour.lengthMm).toBeGreaterThan(30);
    expect(inPour.lengthMm).toBeLessThan(32);
  });

  it('pour hop never crosses an isHole cutout (routes around via waypoints)', () => {
    const geometry = geom({
      polygons: [
        pourPoly({}),
        pourPoly({
          net: '', isHole: true,
          points: [{ x: 18, y: 8 }, { x: 22, y: 8 }, { x: 22, y: 12 }, { x: 18, y: 12 }],
        }),
      ],
      pads: [
        pad({ net: 'GND', x: 5, y: 10, componentRef: 'U1', pin: '1' }),
        pad({ net: 'GND', x: 35, y: 10, componentRef: 'U2', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, 'GND', 'U1.1', 'U2.1');
    expect(result.found).toBe(true);
    expect(result.lengthMm).toBeGreaterThan(30);
    for (const hop of result.hops.filter((h) => h.viaPour)) {
      const midX = (hop.from.x + hop.to.x) / 2;
      const midY = (hop.from.y + hop.to.y) / 2;
      const midInCutout = midX > 18 && midX < 22 && midY > 8 && midY < 12;
      expect(midInCutout).toBe(false);
      // Sample the whole hop: no interior point inside the cutout.
      for (let s = 1; s < 20; s++) {
        const x = hop.from.x + ((hop.to.x - hop.from.x) * s) / 20;
        const y = hop.from.y + ((hop.to.y - hop.from.y) * s) / 20;
        expect(x > 18.001 && x < 21.999 && y > 8.001 && y < 11.999).toBe(false);
      }
    }
  });
});

describe('copperPathGraph electricals', () => {
  it('microstrip (outer) vs stripline (inner) delay', () => {
    const geometry = fourLayerGeom({
      traces: [
        trace({ layerName: 'L1', net: 'OUTER', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'L2', net: 'INNER', x1: 0, y1: 5, x2: 10, y2: 5 }),
      ],
      pads: [
        pad({ layerName: 'L1', net: 'OUTER', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'L1', net: 'OUTER', x: 10, y: 0, componentRef: 'U2', pin: '1' }),
        pad({ layerName: 'L2', net: 'INNER', x: 0, y: 5, componentRef: 'U3', pin: '1' }),
        pad({ layerName: 'L2', net: 'INNER', x: 10, y: 5, componentRef: 'U4', pin: '1' }),
      ],
    });
    const stackup = fourLayerStackup();
    const outer = findPinToPinPath(geometry, 'OUTER', 'U1.1', 'U2.1', { stackup });
    const inner = findPinToPinPath(geometry, 'INNER', 'U3.1', 'U4.1', { stackup });
    expect(outer.delayPs).toBeCloseTo(propagationDelayPs(10, 4.4, false), 6);
    expect(inner.delayPs).toBeCloseTo(propagationDelayPs(10, 4.4, true), 6);
    expect(inner.delayPs).toBeGreaterThan(outer.delayPs);
    expect(outer.hops[0].isInternal).toBe(false);
    expect(inner.hops[0].isInternal).toBe(true);
    expect(outer.estimated).toBe(false);
    expect(inner.estimated).toBe(false);
  });

  it('metric sum invariant for length, delay and resistance; reweight without re-split', () => {
    const geometry = fourLayerGeom({
      traces: [
        trace({ layerName: 'L1', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'L4', x1: 10, y1: 0, x2: 25, y2: 0 }),
      ],
      pads: [
        pad({ layerName: 'L1', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'L4', x: 25, y: 0, componentRef: 'U2', pin: '1' }),
      ],
      holes: [hole({ x: 10, y: 0, fromLayer: 'L1', toLayer: 'L4' })],
    });
    const graph = buildCopperPathGraph(geometry, 'SIG');
    const stackup = fourLayerStackup();
    for (const metric of ['length', 'delay', 'resistance'] as const) {
      const result = queryPinToPin(graph, 'U1.1', 'U2.1', { metric, stackup });
      expect(result.found).toBe(true);
      expect(result.lengthMm).toBeCloseTo(result.hops.reduce((s, h) => s + h.lengthMm, 0), 12);
      expect(result.delayPs).toBeCloseTo(result.hops.reduce((s, h) => s + h.delayPs, 0), 12);
      expect(result.resistanceOhm).toBeCloseTo(result.hops.reduce((s, h) => s + h.resistanceOhm, 0), 15);
    }
    const base = queryPinToPin(graph, 'U1.1', 'U2.1', { stackup, temperatureC: 25 });
    const hot = queryPinToPin(graph, 'U1.1', 'U2.1', { stackup, temperatureC: 85 });
    expect(hot.resistanceOhm).toBeGreaterThan(base.resistanceOhm);
    expect(hot.lengthMm).toBeCloseTo(base.lengthMm, 12);
    const highEr = queryPinToPin(graph, 'U1.1', 'U2.1', { stackup, erOverride: 9 });
    expect(highEr.delayPs).toBeGreaterThan(base.delayPs);
    expect(highEr.lengthMm).toBeCloseTo(base.lengthMm, 12);
    const thickCu = queryPinToPin(graph, 'U1.1', 'U2.1', { stackup, copperOzOverride: 2 });
    expect(thickCu.resistanceOhm).toBeLessThan(base.resistanceOhm);
    // Same topology object reused for every reweight above.
    expect(graph.stats.nodes).toBeGreaterThan(0);
  });

  it('diff pair with identical stubs: solver-level skew is zero', () => {
    const mkNet = (net: string, y: number): { traces: IpcTraceSegment[]; pads: IpcPadFeature[] } => ({
      traces: [
        trace({ net, x1: 0, y1: y, x2: 30, y2: y }),
        trace({ net, x1: 15, y1: y, x2: 15, y2: y + 6 }),
      ],
      pads: [
        pad({ net, x: 0, y, componentRef: net === 'DP' ? 'U1' : 'U2', pin: '1' }),
        pad({ net, x: 30, y, componentRef: net === 'DP' ? 'U3' : 'U4', pin: '1' }),
        pad({ net, x: 15, y: y + 6, componentRef: net === 'DP' ? 'TP1' : 'TP2', pin: '1' }),
      ],
    });
    const dp = mkNet('DP', 0);
    const dn = mkNet('DN', 2);
    const geometry = geom({
      traces: [...dp.traces, ...dn.traces],
      pads: [...dp.pads, ...dn.pads],
    });
    const p = findPinToPinPath(geometry, 'DP', 'U1.1', 'U3.1');
    const n = findPinToPinPath(geometry, 'DN', 'U2.1', 'U4.1');
    expect(p.found && n.found).toBe(true);
    expect(p.lengthMm - n.lengthMm).toBe(0);
    expect(p.delayPs - n.delayPs).toBe(0);
  });
});

describe('copperPathGraph island parity vs connectivity', () => {
  it('found iff pins share a physical island', () => {
    const connected = geom({
      traces: [trace({ x1: 0, y1: 0, x2: 20, y2: 0 })],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
    });
    expect(physicalIslands(connected, 'SIG')).toBe(1);
    expect(findPinToPinPath(connected, 'SIG', 'U1.1', 'U2.1').found).toBe(true);

    const disconnected = geom({
      traces: [
        trace({ x1: 0, y1: 0, x2: 5, y2: 0 }),
        trace({ x1: 20, y1: 0, x2: 25, y2: 0 }),
      ],
      pads: [
        pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ x: 25, y: 0, componentRef: 'U2', pin: '1' }),
      ],
    });
    expect(physicalIslands(disconnected, 'SIG')).toBe(2);
    const result = findPinToPinPath(disconnected, 'SIG', 'U1.1', 'U2.1');
    expect(result.found).toBe(false);
    expect(result.confidence).toBe('disconnected');
    expect(result.hops).toEqual([]);
  });
});

describe('copperPathGraph sample-board performance sanity', () => {
  const samplePath = (rel: string) => path.resolve(__dirname, '../../public/samples', rel);

  function largestNetQuery(geometry: IpcBoardGeometry, label: string): void {
    const traceCountByNet = new Map<string, number>();
    for (const t of geometry.traces) {
      if (t.net) traceCountByNet.set(t.net, (traceCountByNet.get(t.net) ?? 0) + 1);
    }
    const pinPadsByNet = new Map<string, Set<string>>();
    for (const p of geometry.pads) {
      if (!p.net || !p.componentRef || !p.pin) continue;
      const set = pinPadsByNet.get(p.net) ?? new Set<string>();
      set.add(`${p.componentRef}.${p.pin}`);
      pinPadsByNet.set(p.net, set);
    }
    const candidates = [...traceCountByNet.entries()]
      .filter(([net]) => (pinPadsByNet.get(net)?.size ?? 0) >= 2)
      .sort((a, b) => b[1] - a[1]);
    expect(candidates.length, `${label}: nets with >=2 pin pads`).toBeGreaterThan(0);
    const [net, traces] = candidates[0];
    const pins = [...pinPadsByNet.get(net)!];
    const t0 = performance.now();
    const graph = buildCopperPathGraph(geometry, net);
    const buildMs = performance.now() - t0;
    const t1 = performance.now();
    const result = queryPinToPin(graph, pins[0], pins[1]);
    const queryMs = performance.now() - t1;
    // eslint-disable-next-line no-console
    console.info(
      `[copperPathGraph perf] ${label} net=${net} traces=${traces} `
      + `nodes=${graph.stats.nodes} edges=${graph.stats.edges} `
      + `build=${buildMs.toFixed(1)}ms query=${queryMs.toFixed(1)}ms found=${result.found}`,
    );
    expect(buildMs).toBeLessThan(5000);
    expect(queryMs).toBeLessThan(5000);
    // Plane-hop metadata stays lightweight on real fixtures: no
    // coordinate payload rides the worker message.
    for (const hop of result.hops) {
      expect(hop).not.toHaveProperty('pourPolygon');
      if (!hop.planeHop) continue;
      expect(Object.keys(hop.planeHop).sort()).toEqual(
        expect.arrayContaining(['areaMm2', 'bboxMm', 'estimated', 'layerName', 'netName']),
      );
      expect(JSON.stringify(hop.planeHop).length).toBeLessThan(300);
    }
  }

  it('miao single-net build+query', () => {
    const xml = fs.readFileSync(samplePath('kicad-miao/miao.xml'), 'utf8');
    largestNetQuery(parseIpc2581Geometry(xml), 'miao');
  });

  it('LDO single-net build+query', () => {
    const xml = fs.readFileSync(samplePath('altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const geometry = parseIpc2581Geometry(xml);
    const stackup = parseIpc2581Stackup(xml);
    expect(stackup.orderedLayers.length).toBeGreaterThan(0);
    largestNetQuery(geometry, 'LDO');
  });

  it('testcase10 bounded net query', () => {
    const file = samplePath('testcase10-RevC-Full.xml');
    if (!fs.existsSync(file)) return;
    const xml = fs.readFileSync(file, 'utf8');
    const t0 = performance.now();
    const geometry = parseIpc2581Geometry(xml);
    const parseMs = performance.now() - t0;
    const traceCountByNet = new Map<string, number>();
    for (const t of geometry.traces) {
      if (t.net) traceCountByNet.set(t.net, (traceCountByNet.get(t.net) ?? 0) + 1);
    }
    const pinPadsByNet = new Map<string, Set<string>>();
    for (const p of geometry.pads) {
      if (!p.net || !p.componentRef || !p.pin) continue;
      const set = pinPadsByNet.get(p.net) ?? new Set<string>();
      set.add(`${p.componentRef}.${p.pin}`);
      pinPadsByNet.set(p.net, set);
    }
    // Bounded: a mid-size net (not the plane net), still thousands of
    // features board-wide.
    const candidates = [...traceCountByNet.entries()]
      .filter(([net, count]) => count >= 20 && count <= 3000 && (pinPadsByNet.get(net)?.size ?? 0) >= 2)
      .sort((a, b) => b[1] - a[1]);
    expect(candidates.length).toBeGreaterThan(0);
    const [net, traces] = candidates[0];
    const t1 = performance.now();
    const graph = buildCopperPathGraph(geometry, net);
    // This plane net is fragmented into ~1000 islands; pick two pins
    // from the largest graph component and verify component count
    // parity against connectivity's physicalIslands.
    const comp = new Int32Array(graph.nodes.length).fill(-1);
    let componentCount = 0;
    for (let i = 0; i < graph.nodes.length; i++) {
      if (comp[i] >= 0) continue;
      const stack = [i];
      comp[i] = componentCount;
      while (stack.length) {
        const n = stack.pop()!;
        for (const e of graph.adjacency[n]) {
          if (comp[e.other] < 0) {
            comp[e.other] = componentCount;
            stack.push(e.other);
          }
        }
      }
      componentCount += 1;
    }
    const pinsByComponent = new Map<number, string[]>();
    for (const [pin, nodeIds] of graph.pinTerminals) {
      const list = pinsByComponent.get(comp[nodeIds[0]]) ?? [];
      list.push(pin);
      pinsByComponent.set(comp[nodeIds[0]], list);
    }
    const largestPinGroup = [...pinsByComponent.values()].sort((a, b) => b.length - a.length)[0];
    expect(largestPinGroup.length).toBeGreaterThanOrEqual(2);
    const result = queryPinToPin(graph, largestPinGroup[0], largestPinGroup[1]);
    const buildQueryMs = performance.now() - t1;
    expect(result.found).toBe(true);
    expect(componentCount).toBe(physicalIslands(geometry, net));
    // eslint-disable-next-line no-console
    console.info(
      `[copperPathGraph perf] testcase10 net=${net} traces=${traces} `
      + `nodes=${graph.stats.nodes} edges=${graph.stats.edges} `
      + `parse=${parseMs.toFixed(1)}ms build+query=${buildQueryMs.toFixed(1)}ms found=${result.found}`,
    );
    expect(buildQueryMs).toBeLessThan(10000);
  }, 120_000);
});

describe('copperPathGraph plane-hop metadata plumbing', () => {
  const rectPoly = (
    layerName: string, net: string,
    x1: number, y1: number, x2: number, y2: number,
    extra: Partial<IpcPolygonFeature> = {},
  ): IpcPolygonFeature => ({
    layerName, net,
    points: [
      { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
    ],
    ...extra,
  });

  it('plane pour hop carries lightweight metadata, no coordinates', () => {
    const geometry = geom({
      conductorLayers: ['TOP', 'PWR19', 'BOTTOM'],
      layerSides: { TOP: 'TOP', PWR19: 'INTERNAL', BOTTOM: 'BOTTOM' },
      polygons: [
        rectPoly('PWR19', '1.8V', 0, 0, 40, 30, { stepInstance: 'S1' }),
        // Interior antipad cutout, same instance: scoped, area netted.
        rectPoly('PWR19', '', 18, 13, 22, 17,
          { isHole: true, stepInstance: 'S1' }),
        // Other instance's cutout must not cut this instance's pour.
        rectPoly('PWR19', '', 8, 8, 12, 12,
          { isHole: true, stepInstance: 'S2' }),
      ],
      pads: [
        pad({ layerName: 'PWR19', net: '1.8V', x: 5, y: 15, componentRef: 'Q8', pin: '1' }),
        pad({ layerName: 'PWR19', net: '1.8V', x: 35, y: 15, componentRef: 'L1', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, '1.8V', 'Q8.1', 'L1.1');
    expect(result.found).toBe(true);
    const pourHops = result.hops.filter((h) => h.viaPour);
    expect(pourHops.length).toBeGreaterThan(0);
    const meta = pourHops[0].planeHop!;
    expect(meta).toBeDefined();
    expect(meta.layerName).toBe('PWR19');
    expect(meta.netName).toBe('1.8V');
    expect(meta.stepInstance).toBe('S1');
    expect(meta.bboxMm).toEqual({ minX: 0, minY: 0, maxX: 40, maxY: 30 });
    // Whole-ring area net of the same-instance cutout only.
    expect(meta.areaMm2).toBeCloseTo(40 * 30 - 16, 6);
    // Intersecting scoped cutout: whole-pour figures are estimated.
    expect(meta.estimated).toBe(true);
    // No coordinate payload anywhere on the hop.
    for (const hop of pourHops) {
      expect(hop).not.toHaveProperty('pourPolygon');
      expect(hop.planeHop).not.toHaveProperty('outer');
      expect(hop.planeHop).not.toHaveProperty('cutouts');
    }
    expect(JSON.stringify(meta).length).toBeLessThan(300);
    // Shared by reference across hops in the same pour.
    for (const hop of pourHops) expect(hop.planeHop).toBe(meta);
    // Electrical width untouched by the visual metadata.
    expect(pourHops[0].widthMm).toBeGreaterThan(0);
    expect(result.resistanceOhm).toBeGreaterThan(0);
  });

  it('disjoint pours: metadata is per-pour, exact without cutouts', () => {
    const geometry = geom({
      polygons: [
        rectPoly('TOP', '1.8V', 0, 0, 40, 30),
        // Disconnected island of the same net/layer (split plane).
        rectPoly('TOP', '1.8V', 60, 0, 110, 30),
      ],
      pads: [
        pad({ net: '1.8V', x: 5, y: 15, componentRef: 'Q8', pin: '1' }),
        pad({ net: '1.8V', x: 35, y: 15, componentRef: 'L1', pin: '1' }),
        pad({ net: '1.8V', x: 85, y: 15, componentRef: 'U9', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, '1.8V', 'Q8.1', 'L1.1');
    expect(result.found).toBe(true);
    const meta = result.hops.find((h) => h.viaPour)?.planeHop!;
    // This pour only — never the whole net/layer extent.
    expect(meta.bboxMm).toEqual({ minX: 0, minY: 0, maxX: 40, maxY: 30 });
    expect(meta.areaMm2).toBeCloseTo(1200, 6);
    expect(meta.estimated).toBe(false);
  });

  it('ring split by slot: whole-pour metadata flagged estimated', () => {
    const geometry = geom({
      polygons: [
        rectPoly('TOP', '1.8V', 0, 0, 60, 30),
        // Full-height slot cutout splitting the ring into two islands.
        rectPoly('TOP', '', 28, -5, 32, 35, { isHole: true }),
      ],
      pads: [
        pad({ net: '1.8V', x: 5, y: 15, componentRef: 'Q8', pin: '1' }),
        pad({ net: '1.8V', x: 20, y: 15, componentRef: 'L1', pin: '1' }),
        pad({ net: '1.8V', x: 45, y: 15, componentRef: 'U9', pin: '1' }),
        pad({ net: '1.8V', x: 55, y: 15, componentRef: 'U10', pin: '1' }),
      ],
    });
    const left = findPinToPinPath(geometry, '1.8V', 'Q8.1', 'L1.1');
    expect(left.found).toBe(true);
    const leftMeta = left.hops.find((h) => h.viaPour)?.planeHop!;
    expect(leftMeta).toBeDefined();
    // Documented approximation: whole-pour bbox/area (component is
    // the left island only), honestly flagged estimated. No fill is
    // drawn from this, so nothing paints across the slot.
    expect(leftMeta.bboxMm).toEqual({ minX: 0, minY: 0, maxX: 60, maxY: 30 });
    expect(leftMeta.estimated).toBe(true);
    const right = findPinToPinPath(geometry, '1.8V', 'U9.1', 'U10.1');
    expect(right.found).toBe(true);
    expect(right.hops.find((h) => h.viaPour)?.planeHop?.estimated).toBe(true);
    // Across the slot is genuinely disconnected.
    expect(findPinToPinPath(geometry, '1.8V', 'Q8.1', 'U9.1').found)
      .toBe(false);
  });

  it('narrow long pour carries no metadata (dashed ribbon downstream)', () => {
    const geometry = geom({
      polygons: [rectPoly('TOP', '1.8V', 0, -1, 100, 1)],
      pads: [
        pad({ net: '1.8V', x: 5, y: 0, componentRef: 'Q8', pin: '1' }),
        pad({ net: '1.8V', x: 95, y: 0, componentRef: 'L1', pin: '1' }),
      ],
    });
    const result = findPinToPinPath(geometry, '1.8V', 'Q8.1', 'L1.1');
    expect(result.found).toBe(true);
    for (const hop of result.hops) {
      expect(hop.planeHop).toBeUndefined();
      expect(hop).not.toHaveProperty('pourPolygon');
    }
  });

  it('via hop carries parsed pad/drill diameters for ring radius', () => {
    const geometry = fourLayerGeom({
      traces: [
        trace({ layerName: 'L1', x1: 0, y1: 0, x2: 10, y2: 0 }),
        trace({ layerName: 'L4', x1: 10, y1: 0, x2: 20, y2: 0 }),
      ],
      pads: [
        pad({ layerName: 'L1', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
        pad({ layerName: 'L4', x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      ],
      holes: [hole({
        x: 10, y: 0, fromLayer: 'L1', toLayer: 'L4',
        diameterMm: 0.3, padDiameterMm: 0.65,
      })],
    });
    const result = findPinToPinPath(geometry, 'SIG', 'U1.1', 'U2.1');
    const via = result.hops.find((h) => h.kind === 'via')!;
    expect(via).toBeDefined();
    expect(via.viaPadDiameterMm).toBeCloseTo(0.65);
    expect(via.viaDrillDiameterMm).toBeCloseTo(0.3);
  });
});
