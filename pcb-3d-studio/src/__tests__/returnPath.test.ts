import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseIpc2581Geometry,
} from '../core/ipcGeometryParser';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import type {
  IpcBoardGeometry, IpcPolygonFeature,
} from '../core/ipcGeometryParser';
import type { IpcStackupData, IpcStackupLayerEntry } from '../core/ipcStackupParser';
import type { CopperPathHop } from '../plugins/signals/copperPathGraph';
import {
  analyzeReturnPath, buildReferencePourIndex, classifyReferenceNet,
  RETURN_PATH_MAX_SAMPLES_PER_HOP, returnPathSeverityFor,
} from '../plugins/signals/returnPath';
import { detectPlaneSplitCrossings } from '../plugins/signals/signalAnalyzer';
import { SignalsWorkerCore } from '../plugins/signals/signalsWorkerCore';
import {
  buildConnectivity, findPath,
} from '../plugins/connectivity/connectivity';
import {
  buildLogicalRouteOverlay, returnPathWarnings,
  routeOverlayNetEdgeKey, type RouteOverlayWarningKind,
} from '../plugins/connectivity/routeOverlayBuilder';
import {
  buildRouteSnapshotModel, buildRouteSnapshotPdfDeck,
  serializeRouteSnapshotMarkdown,
} from '../plugins/connectivity/routeSnapshotExport';
import type { PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import {
  serializePinPathSummary, serializeSignalReportCsvExtended,
  serializeSignalReportJson,
} from '../plugins/signals/signalExport';
import type { SignalAnalysisResult } from '../plugins/signals/signalAnalyzer';
import { prepareTextExport } from '../utils/exportGateway';

function rect(
  layerName: string, net: string,
  x1: number, y1: number, x2: number, y2: number,
  extra: Partial<IpcPolygonFeature> = {},
): IpcPolygonFeature {
  return {
    layerName, net,
    points: [
      { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
    ],
    ...extra,
  };
}

function geom(partial: Partial<IpcBoardGeometry>): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'GNDL', 'PWRL', 'BOTTOM'],
    layerSides: { TOP: 'TOP', GNDL: 'INTERNAL', PWRL: 'INTERNAL', BOTTOM: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: { minX: 0, minY: -10, maxX: 20, maxY: 10 },
    traces: [], pads: [], holes: [], polygons: [],
    components: [], packages: [], netPins: {},
    ...partial,
  };
}

function stackupLayer(
  layerName: string, materialType: string | null, sequence: number,
): IpcStackupLayerEntry {
  return {
    layerName, thicknessMm: 0.035, tolPlusMm: null, tolMinusMm: null,
    sequence, materialType, specRefs: [], material: null,
    copperWeightOz: 1, dielectricEr: null, color: null,
  };
}

function stackup(entries: Array<[string, string | null]>): IpcStackupData {
  const orderedLayers = entries.map(([name, mat], i) => stackupLayer(name, mat, i + 1));
  const layersByName: Record<string, IpcStackupLayerEntry> = {};
  for (const l of orderedLayers) layersByName[l.layerName] = l;
  return {
    unit: 'MILLIMETER', overallThicknessMm: null, whereMeasured: null,
    layersByName, orderedLayers, specsByName: {},
  };
}

/** Declared planes: TOP(sig) / GNDL(ground) / PWRL(power) / BOTTOM(sig). */
const declaredStackup = () => stackup([
  ['TOP', 'SIGNAL'], ['GNDL', 'GROUND'], ['PWRL', 'POWER'], ['BOTTOM', 'SIGNAL'],
]);

function hop(partial: Partial<CopperPathHop>): CopperPathHop {
  const from = partial.from ?? { x: 0, y: 0 };
  const to = partial.to ?? { x: 10, y: 0 };
  return {
    kind: 'trace', layerName: 'TOP', from, to,
    lengthMm: Math.hypot(to.x - from.x, to.y - from.y),
    widthMm: 0.2, copperOz: 1, er: 4.2, isInternal: false,
    resistanceOhm: 0, delayPs: 0, viaPour: false, estimated: false,
    ...partial,
  };
}

function analyze(
  geometry: IpcBoardGeometry,
  hops: CopperPathHop[],
  netName = 'SIG',
  su: IpcStackupData | null = declaredStackup(),
) {
  return analyzeReturnPath(hops, netName, buildReferencePourIndex(geometry, su));
}

const fullGnd = () => geom({ polygons: [rect('GNDL', 'GND', -5, -5, 15, 5)] });

describe('returnPath engine', () => {
  it('full coverage over a declared ground plane: 100%, ok, not estimated', () => {
    const res = analyze(fullGnd(), [hop({})]);
    const h = res.hops[0];
    expect(h.status).toBe('sampled');
    expect(h.coveragePct).toBe(100);
    expect(h.uncoveredMm).toBe(0);
    expect(h.worstGap).toBeNull();
    expect(h.crossesSplit).toBe(false);
    expect(h.severity).toBe('ok');
    expect(h.referenceLayer).toBe('GNDL');
    expect(h.referenceNet).toBe('GND');
    expect(h.referenceClass).toBe('ground');
    expect(h.estimated).toBe(false);
    expect(res.summary.minCoveragePct).toBe(100);
    expect(res.summary.warningCount).toBe(0);
  });

  it('split crossing exact math: 2 mm void in a 10 mm hop', () => {
    const g = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 4, 5),
        rect('GNDL', 'GND', 6, -5, 15, 5),
      ],
    });
    const h = analyze(g, [hop({})]).hops[0];
    // 40 samples at 0.25 mm; midpoints in [4,6] = 8 uncovered intervals.
    expect(h.sampleCount).toBe(40);
    expect(h.sampleStepMm).toBeCloseTo(0.25, 9);
    expect(h.coveragePct).toBeCloseTo(80, 9);
    expect(h.uncoveredMm).toBeCloseTo(2, 9);
    expect(h.worstGap?.startMm).toBeCloseTo(4, 9);
    expect(h.worstGap?.lengthMm).toBeCloseTo(2, 9);
    expect(h.worstGap?.x).toBeCloseTo(5, 9);
    expect(h.worstGap?.y).toBeCloseTo(0, 9);
    expect(h.crossesSplit).toBe(true);
    expect(h.severity).toBe('warning');
  });

  it('endpoint clearance counts uncovered but never crossesSplit; 90%/1.0mm boundary passes', () => {
    const g = geom({ polygons: [rect('GNDL', 'GND', 1, -5, 15, 5)] });
    const h = analyze(g, [hop({})]).hops[0];
    expect(h.coveragePct).toBeCloseTo(90, 9);
    expect(h.uncoveredMm).toBeCloseTo(1, 9);
    expect(h.worstGap?.lengthMm).toBeCloseTo(1, 9);
    expect(h.crossesSplit).toBe(false);
    expect(h.severity).toBe('ok'); // warn is strictly <90% or >1.0 mm
  });

  it('threshold boundaries 90 / 50 / 1.0', () => {
    expect(returnPathSeverityFor(90, 1.0)).toBe('ok');
    expect(returnPathSeverityFor(89.99, 0)).toBe('warning');
    expect(returnPathSeverityFor(100, 1.0001)).toBe('warning');
    expect(returnPathSeverityFor(50, 0)).toBe('warning');
    expect(returnPathSeverityFor(49.99, 0)).toBe('severe');
    expect(returnPathSeverityFor(100, 0)).toBe('ok');
  });

  it('scoped isHole cutout subtracts; unrelated-net cutout does not', () => {
    const scoped = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GNDL', 'GND', 4, -1, 6, 1, { isHole: true }),
      ],
    });
    const h1 = analyze(scoped, [hop({})]).hops[0];
    expect(h1.coveragePct).toBeCloseTo(80, 9);
    expect(h1.crossesSplit).toBe(true);

    const unrelated = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GNDL', '+5V', 4, -1, 6, 1, { isHole: true }),
      ],
    });
    const h2 = analyze(unrelated, [hop({})]).hops[0];
    expect(h2.coveragePct).toBe(100);
    expect(h2.crossesSplit).toBe(false);

    // Unlabelled cutout: layer-wide heuristic, labelled estimated.
    const unlabelled = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GNDL', '', 4, -1, 6, 1, { isHole: true }),
      ],
    });
    const h3 = analyze(unlabelled, [hop({})]).hops[0];
    expect(h3.coveragePct).toBeCloseTo(80, 9);
    expect(h3.estimated).toBe(true);
    expect(h3.estimatedReasons.join(' ')).toMatch(/heuristic/);
  });

  it('adjacent signal layer is info only, never a discontinuity warning', () => {
    const g = geom({
      conductorLayers: ['TOP', 'INNER_SIG', 'GNDL', 'BOTTOM'],
      polygons: [
        rect('INNER_SIG', 'OTHER', -5, -5, 15, 5),
        rect('GNDL', 'GND', -5, -5, 15, 5),
      ],
    });
    const su = stackup([
      ['TOP', 'SIGNAL'], ['INNER_SIG', 'SIGNAL'],
      ['GNDL', 'GROUND'], ['BOTTOM', 'SIGNAL'],
    ]);
    const res = analyze(g, [hop({})], 'SIG', su);
    const h = res.hops[0];
    expect(h.status).toBe('no-reference');
    expect(h.severity).toBe('info');
    expect(h.coveragePct).toBeNull();
    expect(h.diagnostics.join(' ')).toMatch(/no adjacent reference plane/);
    expect(res.summary.warningCount).toBe(0);
    expect(res.summary.severeCount).toBe(0);
  });

  it('unknown geometry is n/a estimated (plane layer without pours; unknown layer)', () => {
    const noPours = analyze(geom({ polygons: [] }), [hop({})]).hops[0];
    expect(noPours.status).toBe('unknown');
    expect(noPours.severity).toBe('info');
    expect(noPours.coveragePct).toBeNull();
    expect(noPours.estimated).toBe(true);

    const badLayer = analyze(fullGnd(), [hop({ layerName: 'NOPE' })]).hops[0];
    expect(badLayer.status).toBe('unknown');
    expect(badLayer.estimated).toBe(true);
    expect(badLayer.coveragePct).toBeNull();
  });

  it('via reference transition GND -> +3V3 warns even at 100% coverage', () => {
    const g = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('PWRL', '+3V3', -5, -5, 15, 5),
      ],
    });
    const via = hop({
      kind: 'via', layerName: 'TOP', toLayerName: 'BOTTOM',
      from: { x: 5, y: 0 }, to: { x: 5, y: 0 }, lengthMm: 1.6,
    });
    const res = analyze(g, [via]);
    const h = res.hops[0];
    expect(h.coveragePct).toBe(100);
    expect(h.referenceTransition).toEqual({
      fromNet: 'GND', toNet: '+3V3',
      fromClass: 'ground', toClass: 'power', changed: true,
    });
    expect(h.severity).toBe('warning');
    expect(res.summary.referenceTransitionCount).toBe(1);
  });

  it('via GND1 -> GND2 transition warns; same net does not', () => {
    const g = geom({
      conductorLayers: ['TOP', 'GNDL', 'GND2L', 'BOTTOM'],
      polygons: [
        rect('GNDL', 'GND1', -5, -5, 15, 5),
        rect('GND2L', 'GND2', -5, -5, 15, 5),
      ],
    });
    const su = stackup([
      ['TOP', 'SIGNAL'], ['GNDL', 'GROUND'], ['GND2L', 'GROUND'], ['BOTTOM', 'SIGNAL'],
    ]);
    const via = hop({
      kind: 'via', layerName: 'TOP', toLayerName: 'BOTTOM',
      from: { x: 5, y: 0 }, to: { x: 5, y: 0 }, lengthMm: 1.6,
    });
    const h = analyze(g, [via], 'SIG', su).hops[0];
    expect(h.referenceTransition?.changed).toBe(true);
    expect(h.referenceTransition?.fromClass).toBe('ground');
    expect(h.referenceTransition?.toClass).toBe('ground');
    expect(h.severity).toBe('warning');

    const same = geom({
      conductorLayers: ['TOP', 'GNDL', 'GND2L', 'BOTTOM'],
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GND2L', 'GND', -5, -5, 15, 5),
      ],
    });
    const h2 = analyze(same, [via], 'SIG', su).hops[0];
    expect(h2.referenceTransition?.changed).toBe(false);
    expect(h2.severity).toBe('ok');
  });

  it('via with reference on one side only is info, not a gap warning', () => {
    const g = geom({
      conductorLayers: ['TOP', 'GNDL', 'INNER_SIG', 'BOTTOM'],
      polygons: [rect('GNDL', 'GND', -5, -5, 15, 5)],
    });
    const su = stackup([
      ['TOP', 'SIGNAL'], ['GNDL', 'GROUND'],
      ['INNER_SIG', 'SIGNAL'], ['BOTTOM', 'SIGNAL'],
    ]);
    const via = hop({
      kind: 'via', layerName: 'TOP', toLayerName: 'BOTTOM',
      from: { x: 5, y: 0 }, to: { x: 5, y: 0 }, lengthMm: 1.6,
    });
    const h = analyze(g, [via], 'SIG', su).hops[0];
    expect(h.severity).toBe('info');
    expect(h.referenceTransition).toBeNull();
    expect(h.coveragePct).toBeNull();
    expect(h.viaSides?.[0].covered).toBe(true);
    expect(h.viaSides?.[1].covered).toBeNull();
  });

  it('self-net exclusion is normalized; empty pour net is not a reference', () => {
    // Signal net is the ground net itself (case/space variants).
    const self = analyze(fullGnd(), [hop({})], ' gnd ').hops[0];
    expect(self.status).toBe('no-reference');
    expect(self.severity).toBe('info');
    expect(self.referenceNet).toBeNull();

    const emptyNet = geom({ polygons: [rect('GNDL', '', -5, -5, 15, 5)] });
    const h = analyze(emptyNet, [hop({})]).hops[0];
    expect(h.status).toBe('unknown');
    expect(h.coveragePct).toBeNull();
    expect(h.estimated).toBe(true);
    expect(h.diagnostics.join(' ')).toMatch(/empty\/unassigned/);
  });

  it('ground vs power reference class', () => {
    expect(classifyReferenceNet('GND')).toBe('ground');
    expect(classifyReferenceNet('AGND')).toBe('ground');
    expect(classifyReferenceNet('GND2')).toBe('ground');
    expect(classifyReferenceNet('+3V3')).toBe('power');
    expect(classifyReferenceNet('VCC')).toBe('power');
    expect(classifyReferenceNet('SIG')).toBeNull();
    expect(classifyReferenceNet('')).toBeNull();

    const g = geom({ polygons: [rect('PWRL', '+3V3', -5, -5, 15, 5)] });
    const h = analyze(g, [hop({ layerName: 'BOTTOM' })]).hops[0];
    expect(h.referenceClass).toBe('power');
    expect(h.referenceNet).toBe('+3V3');
    expect(h.coveragePct).toBe(100);
  });

  it('inferred plane function (no layerFunction) is estimated', () => {
    const g = geom({
      conductorLayers: ['TOP', 'INNER1', 'BOTTOM'],
      polygons: [rect('INNER1', 'GND', -5, -5, 15, 5)],
    });
    const su = stackup([['TOP', null], ['INNER1', null], ['BOTTOM', null]]);
    const h = analyze(g, [hop({})], 'SIG', su).hops[0];
    expect(h.coveragePct).toBe(100);
    expect(h.estimated).toBe(true);
    expect(h.estimatedReasons.join(' ')).toMatch(/inferred/);
  });

  it('pour / contact / pad hops are n/a and never sampled', () => {
    const res = analyze(fullGnd(), [
      hop({ kind: 'pour', layerName: 'GNDL', viaPour: true }),
      hop({ kind: 'contact', from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, lengthMm: 0 }),
      hop({ kind: 'pad', from: { x: 1, y: 0 }, to: { x: 1, y: 0 }, lengthMm: 0 }),
      hop({ from: { x: 2, y: 0 }, to: { x: 2, y: 0 }, lengthMm: 0 }),
    ]);
    for (const h of res.hops) {
      expect(h.status).toBe('na');
      expect(h.severity).toBe('na');
      expect(h.coveragePct).toBeNull();
      expect(h.sampleCount).toBeNull();
    }
    expect(res.summary.worstSeverity).toBe('na');
    expect(res.summary.minCoveragePct).toBeNull();
  });

  it('capped sampling records actual stepMm and flags estimated', () => {
    const long = 600; // 2400 uncapped samples > cap
    const g = geom({
      boardBoundsMm: { minX: 0, minY: -10, maxX: long, maxY: 10 },
      polygons: [rect('GNDL', 'GND', -5, -5, long + 5, 5)],
    });
    const h = analyze(g, [hop({ to: { x: long, y: 0 } })]).hops[0];
    expect(h.sampleCount).toBe(RETURN_PATH_MAX_SAMPLES_PER_HOP);
    expect(h.sampleStepMm).toBeCloseTo(long / RETURN_PATH_MAX_SAMPLES_PER_HOP, 9);
    expect(h.sampleStepMm!).toBeGreaterThan(0.25);
    expect(h.estimated).toBe(true);
    expect(h.estimatedReasons.join(' ')).toMatch(/capped/);
    expect(h.coveragePct).toBe(100);
  });

  it('arc hops are estimated (chord sampling)', () => {
    const h = analyze(fullGnd(), [hop({ isArc: true })]).hops[0];
    expect(h.coveragePct).toBe(100);
    expect(h.estimated).toBe(true);
    expect(h.estimatedReasons.join(' ')).toMatch(/arc hop/);
  });

  it('antipad caveat: holes present => estimated with reason', () => {
    const g = fullGnd();
    g.holes = [{
      name: 'V1', net: 'SIG', x: 5, y: 3, diameterMm: 0.3,
      padDiameterMm: 0.6, platingStatus: 'VIA',
    }];
    const h = analyze(g, [hop({})]).hops[0];
    expect(h.estimated).toBe(true);
    expect(h.estimatedReasons.join(' ')).toMatch(/antipad/);
  });

  it('panelized stepInstance pours are not mixed', () => {
    const g = geom({
      polygons: [
        rect('GNDL', 'GND', -5, -5, 5, 5, { stepInstance: 'board[0,0]' }),
        rect('GNDL', 'GND', 5, -5, 15, 5, { stepInstance: 'board[1,0]' }),
      ],
    });
    const h = analyze(g, [hop({})]).hops[0];
    // Only one instance group counts: half the hop is uncovered.
    expect(h.coveragePct).toBeCloseTo(50, 9);
    expect(h.estimated).toBe(true);
    expect(h.estimatedReasons.join(' ')).toMatch(/stepInstance/);
  });

  it('reconciles with detectPlaneSplitCrossings (shared scoping)', () => {
    const g = geom({
      traces: [{
        layerName: 'TOP', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0,
        widthMm: 0.2, lengthMm: 10, isArc: false,
      }],
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GNDL', 'GND', 4, -1, 6, 1, { isHole: true }),
      ],
    });
    const crossings = detectPlaneSplitCrossings(g, declaredStackup(), new Set());
    expect(crossings).toHaveLength(1);
    expect(crossings[0].refPlaneLayer).toBe('GNDL');
    const h = analyze(g, [hop({})]).hops[0];
    expect(h.crossesSplit).toBe(true);
    expect(h.coveragePct).toBeLessThan(100);

    // Unrelated-net cutout: neither detector flags it.
    const g2 = geom({
      traces: g.traces,
      polygons: [
        rect('GNDL', 'GND', -5, -5, 15, 5),
        rect('GNDL', '+5V', 4, -1, 6, 1, { isHole: true }),
      ],
    });
    expect(detectPlaneSplitCrossings(g2, declaredStackup(), new Set()))
      .toHaveLength(0);
    expect(analyze(g2, [hop({})]).hops[0].coveragePct).toBe(100);
  });

  it('worker production path: queryPinPath returns returnPath', () => {
    const g = geom({
      traces: [{
        layerName: 'TOP', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0,
        widthMm: 0.2, lengthMm: 10, isArc: false,
      }],
      pads: [
        {
          layerName: 'TOP', net: 'SIG', x: 0, y: 0, widthMm: 0.6,
          heightMm: 0.6, diameterMm: 0.6, componentRef: 'U1', pin: '1',
        },
        {
          layerName: 'TOP', net: 'SIG', x: 10, y: 0, widthMm: 0.6,
          heightMm: 0.6, diameterMm: 0.6, componentRef: 'U2', pin: '1',
        },
      ],
      polygons: [
        rect('GNDL', 'GND', -5, -5, 4, 5),
        rect('GNDL', 'GND', 6, -5, 15, 5),
      ],
    });
    const core = new SignalsWorkerCore();
    const stamp = { sessionId: 1, contentHash: 'x', geometryVersion: 1 };
    const resp = core.handle({
      kind: 'queryPinPath', requestId: 1, stamp,
      netName: 'SIG', fromPin: 'U1.1', toPin: 'U2.1',
      ipcGeometry: g, ipcStackup: declaredStackup(),
    });
    expect(resp.kind).toBe('queryPinPath');
    if (resp.kind !== 'queryPinPath' || !resp.result) throw new Error('no result');
    const rp = resp.result.path.returnPath;
    expect(rp).toBeDefined();
    expect(rp!.hops.length).toBe(resp.result.path.hops.length);
    expect(rp!.summary.crossesSplitCount).toBeGreaterThanOrEqual(1);
    expect(rp!.summary.minCoveragePct).toBeLessThan(100);
    expect(rp!.summary.worstSeverity).toBe('warning');
  });
});

describe('returnPath wiring (route warning, snapshot, exports, redaction)', () => {
  const REF_NET = 'GND_SECRET_REF';
  const REF_LAYER = 'REF_LAYER_SECRET';
  const SIG_NET = 'SIG_SECRET';

  function secretCopper(): PinToPinMetrics {
    const g = geom({
      conductorLayers: ['TOP', REF_LAYER, 'BOTTOM'],
      polygons: [
        rect(REF_LAYER, REF_NET, -5, -5, 4, 5),
        rect(REF_LAYER, REF_NET, 6, -5, 15, 5),
      ],
      holes: [{
        name: 'V1', net: SIG_NET, x: 5, y: 3, diameterMm: 0.3,
        padDiameterMm: 0.6, platingStatus: 'VIA',
      }],
    });
    const su = stackup([['TOP', 'SIGNAL'], [REF_LAYER, 'GROUND'], ['BOTTOM', 'SIGNAL']]);
    const hops = [hop({})];
    return {
      found: true, netName: SIG_NET,
      from: { componentRef: 'U1', pin: '1' }, to: { componentRef: 'U2', pin: '1' },
      metric: 'length', lengthMm: 10, delayPs: 60, resistanceOhm: 0.01,
      hops, confidence: 'exact', estimated: false, diagnostics: [],
      returnPath: analyzeReturnPath(hops, SIG_NET, buildReferencePourIndex(g, su)),
    };
  }

  function scrub(text: string, format: 'md' | 'json' | 'csv' | 'txt'): string {
    const prepared = prepareTextExport({
      format, label: 'return-path-test',
      policy: {
        redacted: true, classification: '',
        forbiddenTokens: [SIG_NET, REF_NET, REF_LAYER, 'TOP', 'U1', 'U2', 'SECRET_BOARD'],
      },
      boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: null },
    }, text);
    if (!prepared.ok) throw new Error(prepared.reason);
    return prepared.content;
  }

  it('exhaustive warning-kind switch compiles incl. return-path-gap', () => {
    const label = (kind: RouteOverlayWarningKind): string => {
      switch (kind) {
        case 'shortcut-net': return 'shortcut';
        case 'capacitor-component': return 'capacitor';
        case 'disconnected-copper': return 'disconnected';
        case 'dense-net': return 'dense';
        case 'missing-copper': return 'missing';
        case 'chain-truncated': return 'truncated';
        case 'return-path-gap': return 'return-path';
        default: {
          const never: never = kind;
          return never;
        }
      }
    };
    expect(label('return-path-gap')).toBe('return-path');
  });

  it('route overlay leg carries return-path-gap warning, tint and metrics', () => {
    const graph = buildConnectivity({
      nets: [{ id: `net/${SIG_NET}`, name: SIG_NET, pinCount: 2 }],
      pins: [
        {
          id: 'pin/U1.1', number: '1', name: '', componentId: 'comp/U1',
          refDes: 'U1', netId: `net/${SIG_NET}`, netName: SIG_NET,
        },
        {
          id: 'pin/U2.1', number: '1', name: '', componentId: 'comp/U2',
          refDes: 'U2', netId: `net/${SIG_NET}`, netName: SIG_NET,
        },
      ],
      bomRows: [], ipcGeometry: null, rawXml: null,
    });
    const path = findPath(graph, 'U1.1', 'U2.1');
    const copper = secretCopper();
    const result = buildLogicalRouteOverlay(graph, path, new Map([
      [routeOverlayNetEdgeKey(SIG_NET, 'U1.1', 'U2.1'), copper],
    ]));
    const leg = result.legs.find((l) => l.netName === SIG_NET)!;
    expect(leg.warnings.map((w) => w.kind)).toContain('return-path-gap');
    expect(leg.warnings[0].subject).toBe(SIG_NET);
    expect(leg.warnings[0].message).toContain(REF_NET);
    expect(leg.warnings[0].message).toContain(REF_LAYER);
    expect(leg.tintOverride).toBe('warning');
    expect(leg.segments[0].warnings.map((w) => w.kind))
      .toContain('return-path-gap');
    expect(leg.segments[0].tintOverride).toBe('warning');
    expect(leg.metrics?.returnPath?.minCoveragePct).toBeCloseTo(80, 9);
    expect(leg.metrics?.returnPath?.crossesSplitCount).toBe(1);
    expect(returnPathWarnings(copper)).toHaveLength(1);
  });

  it('snapshot MD/PDF carry warning + diagnostics; redacted scrub removes every reference field', () => {
    const copper = secretCopper();
    const warnings = returnPathWarnings(copper);
    const model = buildRouteSnapshotModel({
      outcome: {
        result: {
          legs: [{
            legId: 'leg0', legIndex: 0, kind: 'net', stepIndex: 0,
            netName: SIG_NET, netId: `net/${SIG_NET}`, refDes: null,
            componentId: null, fromPin: 'U1.1', toPin: 'U2.1', side: null,
            bodyHeightMm: null, depth: null, parallelIndex: 0, zOffsetMm: 0,
            estimated: false, warnings, tintOverride: 'warning',
            segments: [],
            metrics: {
              found: true, lengthMm: 10, delayPs: 60, resistanceOhm: 0.01,
              viaCount: 0, layers: ['TOP'], confidence: 'exact',
              estimated: false, diagnostics: [],
              returnPath: {
                worstSeverity: copper.returnPath!.summary.worstSeverity,
                minCoveragePct: copper.returnPath!.summary.minCoveragePct,
                totalUncoveredMm: copper.returnPath!.summary.totalUncoveredMm,
                worstGapMm: copper.returnPath!.summary.worstGapMm,
                warningCount: 1, severeCount: 0, crossesSplitCount: 1,
                referenceTransitionCount: 0, estimated: true,
                diagnostics: copper.returnPath!.diagnostics,
              },
            },
          }],
          totalHops: 1, renderedHops: 1, truncated: false, stamp: null,
        },
        steps: [{
          index: 0, legId: 'leg0', kind: 'net', stepIndex: 0,
          label: SIG_NET, netName: SIG_NET, refDes: null, fromPin: 'U1.1',
          toPin: 'U2.1', side: 'TOP', bboxMm: null, estimated: false,
          warning: true,
        }],
        queriedCount: 1, resolvedCount: 1, denseNetNames: [],
        queryTruncatedCount: 0, errors: [],
      } as never,
      selectionKind: 'logical', title: SIG_NET, boardName: 'SECRET_BOARD',
      depthMode: 'xray', exportedAtIso: '2026-12-28T00:00:00.000Z',
    });
    const md = serializeRouteSnapshotMarkdown(model, { includeImages: false });
    expect(md).toContain('return-path-gap');
    expect(md).toContain('80.0% cov');
    expect(md).toContain(REF_NET);
    expect(md).toContain('antipad');
    const deckJson = JSON.stringify(buildRouteSnapshotPdfDeck(model, null));
    expect(deckJson).toContain('return-path-gap');
    expect(deckJson).toContain('80.0% cov');
    expect(deckJson).toContain(REF_NET);
    // Redaction audit: every serialized field (MD table, warnings,
    // diagnostics, PDF slide text) scrubs through the gateway.
    for (const text of [md, deckJson]) {
      const clean = scrub(text, 'md');
      expect(clean).not.toContain(SIG_NET);
      expect(clean).not.toContain(REF_NET);
      expect(clean).not.toContain(REF_LAYER);
      expect(clean).not.toContain('SECRET_BOARD');
    }
  });

  it('signalExport JSON/CSV/summary serialize returnPath and scrub clean', () => {
    const copper = secretCopper();
    const result: SignalAnalysisResult = {
      nets: [{
        netId: `net/${SIG_NET}`, netName: SIG_NET, pinCount: 2,
        segmentCount: 1, totalLengthMm: 10, avgWidthMm: 0.2,
        minWidthMm: 0.2, viaCount: 0, dcResistanceOhm: 0.01,
        propDelayPs: 60, perLayer: [], isEstimated: false,
      }],
      diffPairs: [], planeCrossings: [], totalTraceLengthMm: 10,
      totalVias: 0, isEstimated: false, source: 'ipc-total-copper',
    };
    const query = {
      path: copper,
      timing: {
        tier: 'small' as const, segmentCount: 1, budgetMs: 5,
        buildMs: 1, queryMs: 1, cacheHit: false,
      },
    };
    const json = serializeSignalReportJson(result, { pinPath: query });
    expect(json).toContain('"returnPath"');
    expect(json).toContain(REF_NET);
    expect(json).toContain(REF_LAYER);
    expect(json).toContain('antipad');
    const csv = serializeSignalReportCsvExtended(result, { pinPath: query });
    expect(csv).toContain('Return Path Min Coverage (%)');
    expect(csv).toContain('80.0');
    const summary = serializePinPathSummary(query, 10);
    expect(summary).toContain('Return path: worst warning');
    expect(summary).toContain(REF_NET);
    for (const [text, format] of [
      [json, 'json'], [csv, 'csv'], [summary, 'txt'],
    ] as const) {
      const clean = scrub(text, format);
      expect(clean).not.toContain(SIG_NET);
      expect(clean).not.toContain(REF_NET);
      expect(clean).not.toContain(REF_LAYER);
    }
  });
});

describe('returnPath fixture smoke (bounded sample boards)', () => {
  const samplePath = (rel: string) =>
    path.resolve(__dirname, '../../public/samples', rel);

  function smoke(label: string, rel: string): void {
    const file = samplePath(rel);
    if (!fs.existsSync(file)) {
      console.info(`[returnPath smoke] ${label}: sample missing, skipped`);
      return;
    }
    const xml = fs.readFileSync(file, 'utf8');
    const geometry = parseIpc2581Geometry(xml);
    const stackupData = parseIpc2581Stackup(xml);
    const index = buildReferencePourIndex(geometry, stackupData);
    const planes = [...index.layers.values()]
      .filter((l) => l.planeFunction === 'plane')
      .map((l) => `${l.layerName}[${l.candidates.map((c) => `${c.net}:${c.referenceClass ?? '?'}`).join(',')}]${l.functionEstimated ? '(est)' : ''}`);
    // Bounded signal net: modest trace count, at least two pins, not a
    // ground/power net itself. Try a few candidates until one resolves.
    const tracesByNet = new Map<string, number>();
    for (const t of geometry.traces) {
      if (t.net) tracesByNet.set(t.net, (tracesByNet.get(t.net) ?? 0) + 1);
    }
    const pinsByNet = new Map<string, Set<string>>();
    for (const pad of geometry.pads) {
      if (!pad.net || !pad.componentRef || !pad.pin) continue;
      const set = pinsByNet.get(pad.net) ?? new Set<string>();
      set.add(`${pad.componentRef}.${pad.pin}`);
      pinsByNet.set(pad.net, set);
    }
    const candidates = [...tracesByNet.entries()]
      .filter(([net, count]) => count >= 3 && count <= 400
        && classifyReferenceNet(net) !== 'ground'
        && (pinsByNet.get(net)?.size ?? 0) >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    expect(candidates.length).toBeGreaterThan(0);
    const core = new SignalsWorkerCore();
    const stamp = { sessionId: 1, contentHash: label, geometryVersion: 1 };
    let reported = false;
    for (const [net] of candidates) {
      const pins = [...pinsByNet.get(net)!];
      const resp = core.handle({
        kind: 'queryPinPath', requestId: 1, stamp, netName: net,
        fromPin: pins[0], toPin: pins[1],
        ipcGeometry: geometry, ipcStackup: stackupData,
      });
      if (resp.kind !== 'queryPinPath' || !resp.result?.path.found) continue;
      const rp = resp.result.path.returnPath;
      expect(rp).toBeDefined();
      const s = rp!.summary;
      const worst = rp!.hops.find((h) => h.hopIndex === s.worstHopIndex);
      console.info(
        `[returnPath smoke] ${label} net=${net} hops=${resp.result.path.hops.length} `
        + `planes=${planes.join(' ') || '(none)'} `
        + `worst=${s.worstSeverity} minCoverage=${s.minCoveragePct?.toFixed(1) ?? 'n/a'}% `
        + `worstGap=${s.worstGapMm.toFixed(2)}mm uncovered=${s.totalUncoveredMm.toFixed(2)}mm `
        + `warn=${s.warningCount} severe=${s.severeCount} info=${s.infoCount} `
        + `splits=${s.crossesSplitCount} transitions=${s.referenceTransitionCount} `
        + `estimated=${s.estimated} worstRef=${worst?.referenceNet ?? 'n/a'}@${worst?.referenceLayer ?? 'n/a'}`,
      );
      reported = true;
      break;
    }
    expect(reported).toBe(true);
  }

  it('kicad-miao/miao.xml', () => smoke('miao', 'kicad-miao/miao.xml'), 60_000);
  it('altium-ldo-pcb/LDO-PCB.cvg', () => smoke('ldo', 'altium-ldo-pcb/LDO-PCB.cvg'), 60_000);
  it('testcase10-RevC-Full.xml', () => smoke('testcase10', 'testcase10-RevC-Full.xml'), 120_000);
});
