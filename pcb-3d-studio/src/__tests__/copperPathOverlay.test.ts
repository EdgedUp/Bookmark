import { describe, expect, it } from 'vitest';
import { Color as ThreeColor, PerspectiveCamera, Vector3 } from 'three';
import {
  applyCopperPathOverlayDepthMode,
  applyCopperPathOverlayHover,
  buildCopperPathBoardOccluder,
  buildCopperPathOverlayData,
  buildCopperPathOverlayMesh,
  copperPathLayerColor,
  copperPathOverlayColorRanges,
  copperPathOverlayPickSegments,
  createCopperPathOverlayPickAttempt,
  createLegacyOcclusionPredicate,
  detachCopperPathOverlayMesh,
  disposeCopperPathOverlayMesh,
  isCopperPathPickDisabled,
  resolveStableViewerHost,
  COPPER_PATH_OVERLAY_ID,
  lookupCopperPathRangeForFace,
  perspectiveCorrectPickSegmentT,
  pickCopperPathOverlay,
  COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
  buildRouteOverlayData,
  buildRouteOverlayPlaceholderData,
  copperPathOverlayGeometryLegs,
  EMPTY_LEGS,
  EMPTY_ROUTE_LEGS,
  ROUTE_OVERLAY_FALLBACK_COLOR,
  ROUTE_OVERLAY_OPEN_RAIL_COLOR,
  ROUTE_OVERLAY_WARNING_COLOR,
  chevronSizeMm,
  ghostedRouteColor,
  pourDashPatternMm,
  visualHalfWidthMm,
  CHEVRON_MAX_SIZE_MM,
  POUR_DASH_GAP_MAX_MM,
  POUR_DASH_MAX_MM,
} from '../plugins/signals/CopperPathOverlay';
import type { CopperPathHop, PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import type {
  RouteOverlayLeg, RouteOverlayResult, RouteOverlaySegment,
} from '../plugins/connectivity/routeOverlayBuilder';
import type { CopperPathViewerHost } from '../plugins/signals/CopperPathOverlay';

function hop(partial: Partial<CopperPathHop>): CopperPathHop {
  return {
    kind: 'trace', layerName: 'F.Cu',
    from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
    lengthMm: 10, widthMm: 0.25, copperOz: 1, er: 4.2, isInternal: false,
    resistanceOhm: 0.01, delayPs: 60, viaPour: false, estimated: false,
    ...partial,
  };
}

function path(netName: string, hops: CopperPathHop[], found = true): PinToPinMetrics {
  return {
    found, netName,
    from: { componentRef: 'U1', pin: '1' }, to: { componentRef: 'J1', pin: '1' },
    metric: 'length',
    lengthMm: hops.reduce((a, h) => a + h.lengthMm, 0),
    delayPs: 0, resistanceOhm: 0, hops,
    confidence: found ? 'exact' : 'disconnected', estimated: false, diagnostics: [],
  };
}

const opts = {
  boardThicknessMm: 1.6,
  conductorLayers: ['F.Cu', 'In1.Cu', 'B.Cu'],
  layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
  viewerLayers: [],
};

describe('buildCopperPathOverlayData', () => {
  it('drops disconnected/missing legs and caps hops with truncation flag', () => {
    const many = Array.from({ length: 10 }, (_, i) => hop({
      from: { x: i, y: 0 }, to: { x: i + 1, y: 0 }, lengthMm: 1,
    }));
    const data = buildCopperPathOverlayData([
      { id: 'P', label: 'P', colorMode: 'leg', color: '#22d3ee', path: path('DP', many) },
      { id: 'N', label: 'N', colorMode: 'leg', color: '#f472b6', path: path('DN', many, false) },
      { id: 'X', label: 'X', colorMode: 'leg', color: '#fff', path: null },
    ], null, 6)!;
    expect(data.legs.map((l) => l.id)).toEqual(['P']);
    expect(data.totalHops).toBe(10);
    expect(data.renderedHops).toBe(6);
    expect(data.truncated).toBe(true);
  });

  it('validates hover leg/hop', () => {
    const inputs = [{
      id: 'pin', label: 'SIG', colorMode: 'layer' as const, color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }];
    expect(buildCopperPathOverlayData(inputs, { legId: 'pin', hopIndex: 0 })!.hovered)
      .toEqual({ legId: 'pin', hopIndex: 0 });
    expect(buildCopperPathOverlayData(inputs, { legId: 'pin', hopIndex: 5 })!.hovered).toBeNull();
    expect(buildCopperPathOverlayData(inputs, { legId: 'nope', hopIndex: null })!.hovered).toBeNull();
  });

  it('returns null when nothing found', () => {
    expect(buildCopperPathOverlayData([
      { id: 'pin', label: 'SIG', colorMode: 'layer', color: '#fff', path: path('SIG', [], false) },
    ])).toBeNull();
  });
});

describe('copperPathLayerColor', () => {
  it('top cyan, bottom orange, inner distinct, unknown slate', () => {
    expect(copperPathLayerColor('F.Cu', opts.conductorLayers)).toBe('#22d3ee');
    expect(copperPathLayerColor('B.Cu', opts.conductorLayers)).toBe('#f59e0b');
    expect(copperPathLayerColor('In1.Cu', opts.conductorLayers)).not.toBe('#22d3ee');
    expect(copperPathLayerColor('???', opts.conductorLayers)).toBe('#e2e8f0');
  });
});

describe('buildCopperPathOverlayMesh', () => {
  it('builds trace + via barrel + pour geometry with vertex colors', () => {
    const data = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [
        hop({}),
        hop({
          kind: 'via', from: { x: 10, y: 0 }, to: { x: 10, y: 0 },
          layerName: 'F.Cu', toLayerName: 'B.Cu', lengthMm: 1.6,
        }),
        hop({
          kind: 'pour', viaPour: true, layerName: 'B.Cu',
          from: { x: 10, y: 0 }, to: { x: 20, y: 5 }, lengthMm: 11,
        }),
      ]),
    }])!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    expect(mesh).not.toBeNull();
    const pos = mesh.geometry.getAttribute('position');
    const col = mesh.geometry.getAttribute('color');
    expect(pos.count).toBeGreaterThan(50);
    expect(col.count).toBe(pos.count);
    expect(mesh.geometry.getIndex()!.count).toBeGreaterThan(50);
    // Via barrel spans board thickness: y range covers both faces.
    let minY = Infinity; let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxY - minY).toBeGreaterThan(0.0016);
    mesh.geometry.dispose();
  });

  it('diff P/N legs keep leg colors; hover dims other leg', () => {
    const mk = (net: string) => path(net, [hop({})]);
    const data = buildCopperPathOverlayData([
      { id: 'P', label: 'P', colorMode: 'leg', color: '#22d3ee', path: mk('DP') },
      { id: 'N', label: 'N', colorMode: 'leg', color: '#f472b6', path: mk('DN') },
    ], { legId: 'P', hopIndex: null })!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    const col = mesh.geometry.getAttribute('color');
    let maxR = 0; let maxB = 0;
    for (let i = 0; i < col.count; i++) {
      maxR = Math.max(maxR, col.getX(i));
      maxB = Math.max(maxB, col.getZ(i));
    }
    // Hovered P brightened toward white; N pink still present but dimmed.
    expect(maxB).toBeGreaterThan(0.8);
    expect(maxR).toBeGreaterThan(0.4);
    mesh.geometry.dispose();
  });

  it('hover is color-only: positions/geometry untouched, clearing restores base', () => {
    const inputs = [{
      id: 'pin', label: 'SIG', colorMode: 'layer' as const, color: '#22d3ee',
      path: path('SIG', [
        hop({}),
        hop({ layerName: 'B.Cu', from: { x: 10, y: 0 }, to: { x: 20, y: 0 } }),
      ]),
    }];
    const mesh = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData(inputs)!, opts,
    )!;
    const geometry = mesh.geometry;
    const posAttr = geometry.getAttribute('position');
    const posBefore = Array.from(posAttr.array as Float32Array);
    const colBefore = Array.from(
      geometry.getAttribute('color').array as Float32Array,
    );
    expect(applyCopperPathOverlayHover(mesh, { legId: 'pin', hopIndex: 0 }))
      .toBe(true);
    // Same geometry + position attribute, identical positions.
    expect(mesh.geometry).toBe(geometry);
    expect(geometry.getAttribute('position')).toBe(posAttr);
    expect(Array.from(posAttr.array as Float32Array)).toEqual(posBefore);
    // Colors changed (hop 0 brightened, hop 1 dimmed).
    const colAfter = Array.from(
      geometry.getAttribute('color').array as Float32Array,
    );
    expect(colAfter).not.toEqual(colBefore);
    expect(Math.max(...colAfter)).toBeGreaterThan(Math.max(...colBefore));
    // Clearing hover restores exact base colors.
    expect(applyCopperPathOverlayHover(mesh, null)).toBe(true);
    expect(Array.from(geometry.getAttribute('color').array as Float32Array))
      .toEqual(colBefore);
    mesh.geometry.dispose();
  });

  it('built geometry is identical with and without hover', () => {
    const inputs = [{
      id: 'pin', label: 'SIG', colorMode: 'layer' as const, color: '#22d3ee',
      path: path('SIG', [hop({}), hop({ from: { x: 10, y: 0 }, to: { x: 10, y: 8 } })]),
    }];
    const plain = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData(inputs)!, opts,
    )!;
    const hovered = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData(inputs, { legId: 'pin', hopIndex: 1 })!, opts,
    )!;
    expect(Array.from(hovered.geometry.getAttribute('position').array as Float32Array))
      .toEqual(Array.from(plain.geometry.getAttribute('position').array as Float32Array));
    expect(Array.from(hovered.geometry.getIndex()!.array as Uint16Array))
      .toEqual(Array.from(plain.geometry.getIndex()!.array as Uint16Array));
    plain.geometry.dispose();
    hovered.geometry.dispose();
  });

  it('depth mode defaults to xray; occluded depth-tests, toggle is material-only', () => {
    expect(COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE).toBe('xray');
    const inputs = [{
      id: 'pin', label: 'SIG', colorMode: 'layer' as const, color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }];
    const data = buildCopperPathOverlayData(inputs)!;
    expect(data.depthMode).toBe('xray');
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    const mat = mesh.material as import('three').MeshBasicMaterial;
    expect(mat.depthTest).toBe(false);
    const geometry = mesh.geometry;
    applyCopperPathOverlayDepthMode(mesh, 'occluded');
    expect(mat.depthTest).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mesh.geometry).toBe(geometry);
    applyCopperPathOverlayDepthMode(mesh, 'xray');
    expect(mat.depthTest).toBe(false);
    mesh.geometry.dispose();
    // Occluded at build time via data.
    const occ = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData(inputs, null, 6000, 'occluded')!, opts,
    )!;
    expect((occ.material as import('three').MeshBasicMaterial).depthTest).toBe(true);
    occ.geometry.dispose();
  });

  it('board occluder is a depth-only slab from bounds + thickness', () => {
    const occluder = buildCopperPathBoardOccluder(
      { min: [-0.05, -0.01, -0.03], max: [0.05, 0.02, 0.03] }, 1.6,
    )!;
    expect(occluder).not.toBeNull();
    const mat = occluder.material as import('three').MeshBasicMaterial;
    expect(mat.colorWrite).toBe(false);
    expect(mat.depthWrite).toBe(true);
    expect(mat.depthTest).toBe(true);
    occluder.geometry.computeBoundingBox();
    const bb = occluder.geometry.boundingBox!;
    expect(bb.max.x - bb.min.x).toBeCloseTo(0.1, 6);
    expect(bb.max.y - bb.min.y).toBeCloseTo(0.0016, 6);
    expect(bb.max.z - bb.min.z).toBeCloseTo(0.06, 6);
    expect(occluder.position.y).toBe(0);
    occluder.geometry.dispose();
    expect(buildCopperPathBoardOccluder(
      { min: [0, 0, 0], max: [0, 0, 0] }, 1.6,
    )).toBeNull();
  });

  it('hidden viewer layers skip hops', () => {
    const data = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!;
    const mesh = buildCopperPathOverlayMesh(data, {
      ...opts,
      viewerLayers: [{ id: 'f.cu', name: 'F.Cu', visible: false }],
    });
    expect(mesh).toBeNull();
  });
});


function seg(partial: Partial<RouteOverlaySegment>): RouteOverlaySegment {
  return {
    kind: 'trace', segmentIndex: 0, stepIndex: 0, netName: 'N',
    fromPin: 'U1.1', toPin: 'J1.1', refDes: null,
    from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
    points: [{ x: 0, y: 0 }, { x: 10, y: 0 }],
    layerName: 'F.Cu', toLayerName: null, estimated: false, dashed: false,
    warnings: [], tintOverride: null, zOffsetMm: 0, sourceHopKind: 'trace',
    lengthMm: 10, widthMm: 0.25, viaPour: false, ...partial,
  };
}
function leg(partial: Partial<RouteOverlayLeg>): RouteOverlayLeg {
  return {
    legId: 'route:0', legIndex: 0, kind: 'net', stepIndex: 0,
    netName: 'N', netId: 'n1', refDes: null, componentId: null,
    fromPin: 'U1.1', toPin: 'J1.1', side: null, bodyHeightMm: null,
    depth: null, parallelIndex: 0, zOffsetMm: 0, estimated: false,
    warnings: [], tintOverride: null, segments: [seg({})], ...partial,
  };
}
function result(legs: RouteOverlayLeg[]): RouteOverlayResult {
  const hops = legs.reduce((a, l) => a + l.segments.length, 0);
  return { legs, totalHops: hops, renderedHops: hops, truncated: false, stamp: null };
}
function yRange(mesh: import('three').Mesh): [number, number] {
  const pos = mesh.geometry.getAttribute('position');
  let mn = Infinity; let mx = -Infinity;
  for (let i = 0; i < pos.count; i++) { mn = Math.min(mn, pos.getY(i)); mx = Math.max(mx, pos.getY(i)); }
  return [mn, mx];
}

describe('route overlay mesh (Milestone 2)', () => {
  it('component arch lifts toward body side: TOP above, BOTTOM below', () => {
    const mk = (side: string) => buildCopperPathOverlayMesh(
      buildRouteOverlayData(result([leg({
        kind: 'component-hop', refDes: 'F1', side, bodyHeightMm: 1.2,
        segments: [seg({ kind: 'component-hop', refDes: 'F1' })],
      })]))!, opts)!;
    const top = mk('TOP'); const bot = mk('BOTTOM');
    expect(yRange(top)[1]).toBeGreaterThan(0.0016); // above top face + body
    expect(yRange(bot)[0]).toBeLessThan(-0.0016);
    top.geometry.dispose(); bot.geometry.dispose();
  });

  it('pour dashes denser than fallback sparse dashes; fallback slate', () => {
    const pour = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ segments: [seg({ kind: 'pour', viaPour: true })] }),
    ]))!, opts)!;
    const fb = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ segments: [seg({ kind: 'fallback-chord', estimated: true, dashed: true })] }),
    ]))!, opts)!;
    expect(pour.geometry.getAttribute('position').count)
      .toBeGreaterThan(fb.geometry.getAttribute('position').count);
    const col = fb.geometry.getAttribute('color');
    const slate = new ThreeColor(ROUTE_OVERLAY_FALLBACK_COLOR);
    let found = false;
    for (let i = 0; i < col.count; i++) {
      if (Math.abs(col.getX(i) - slate.r) < 0.01) found = true;
    }
    expect(found).toBe(true);
    pour.geometry.dispose(); fb.geometry.dispose();
  });

  it('warning tint overrides progress tint; chevrons add geometry on long trace', () => {
    const warn = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ tintOverride: 'warning', segments: [seg({ tintOverride: 'warning' })] }),
    ]))!, opts)!;
    const col = warn.geometry.getAttribute('color');
    const wc = new ThreeColor(ROUTE_OVERLAY_WARNING_COLOR);
    let found = false;
    for (let i = 0; i < col.count; i++) {
      if (Math.abs(col.getX(i) - wc.r) < 0.01 && Math.abs(col.getY(i) - wc.g) < 0.01) found = true;
    }
    expect(found).toBe(true);
    const short = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ segments: [seg({ to: { x: 1, y: 0 }, lengthMm: 1 })] }),
    ]))!, opts)!;
    const long = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ segments: [seg({})] }),
    ]))!, opts)!;
    // Long trace carries chevron triangles beyond ribbon+discs+rings delta.
    expect(long.geometry.getAttribute('position').count)
      .toBeGreaterThan(short.geometry.getAttribute('position').count);
    warn.geometry.dispose(); short.geometry.dispose(); long.geometry.dispose();
  });

  it('parallel legs offset in Z only, XY identical', () => {
    const a = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ legId: 'a', parallelIndex: 0, zOffsetMm: 0 }),
    ]))!, opts)!;
    const b = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'b', parallelIndex: 2, zOffsetMm: 0.03,
        segments: [seg({ zOffsetMm: 0.03 })],
      }),
    ]))!, opts)!;
    const pa = a.geometry.getAttribute('position');
    const pb = b.geometry.getAttribute('position');
    expect(pb.count).toBe(pa.count);
    for (let i = 0; i < pa.count; i++) {
      expect(pb.getX(i)).toBeCloseTo(pa.getX(i), 9);
      expect(pb.getZ(i)).toBeCloseTo(pa.getZ(i), 9);
      expect(pb.getY(i) - pa.getY(i)).toBeCloseTo(0.00003, 9);
    }
    a.geometry.dispose(); b.geometry.dispose();
  });

  it('route hover is color-only, geometry identity preserved', () => {
    const data = buildRouteOverlayData(result([
      leg({ legId: 'a' }),
      leg({ legId: 'b', legIndex: 1, segments: [seg({ from: { x: 10, y: 0 }, to: { x: 20, y: 0 } })] }),
    ]))!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    const geometry = mesh.geometry;
    const posBefore = Array.from(geometry.getAttribute('position').array as Float32Array);
    expect(applyCopperPathOverlayHover(mesh, { legId: 'a', hopIndex: 0 })).toBe(true);
    expect(mesh.geometry).toBe(geometry);
    expect(Array.from(geometry.getAttribute('position').array as Float32Array)).toEqual(posBefore);
    mesh.geometry.dispose();
  });

  it('buildRouteOverlayData validates hover and empty result', () => {
    expect(buildRouteOverlayData(null)).toBeNull();
    expect(buildRouteOverlayData(result([]))).toBeNull();
    expect(buildRouteOverlayData(result([leg({})]), { legId: 'x', hopIndex: 0 })!.hovered).toBeNull();
    expect(buildRouteOverlayData(result([leg({})]), { legId: 'route:0', hopIndex: 0 })!.hovered)
      .toEqual({ legId: 'route:0', hopIndex: 0 });
  });

  it('hover/step/depth publishes keep geometry-legs identity (no rebuild)', () => {
    const res = result([
      leg({ legId: 'a' }),
      leg({ legId: 'b', legIndex: 1, segments: [seg({ from: { x: 10, y: 0 }, to: { x: 20, y: 0 } })] }),
    ]);
    const step1 = buildRouteOverlayData(res, { legId: 'a', hopIndex: null })!;
    const step2 = buildRouteOverlayData(res, { legId: 'b', hopIndex: null }, 'occluded')!;
    // Same shared empty legs + same routeLegs reference across
    // hover/step/depth: geometry effect deps are unchanged, so the
    // update is vertex-color / material only.
    expect(step1.legs).toBe(EMPTY_LEGS);
    expect(step2.legs).toBe(EMPTY_LEGS);
    expect(step1.routeLegs).toBe(res.legs);
    expect(step2.routeLegs).toBe(res.legs);
    expect(copperPathOverlayGeometryLegs(step1)).toBe(EMPTY_LEGS);
    expect(copperPathOverlayGeometryLegs(step2)).toBe(EMPTY_LEGS);
    expect(step2.depthMode).toBe('occluded');
    // Even a caller publishing a fresh [] literal in route mode is
    // normalized to EMPTY_LEGS for the geometry dependency.
    const freshLiteral = { ...step1, legs: [] };
    expect(copperPathOverlayGeometryLegs(freshLiteral)).toBe(EMPTY_LEGS);
    // Non-route data keeps its real legs identity.
    const copper = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!;
    expect(copperPathOverlayGeometryLegs(copper)).toBe(copper.legs);
    expect(copperPathOverlayGeometryLegs(null)).toBeNull();
    // Placeholder shares both empty references and carries depth mode.
    const ph1 = buildRouteOverlayPlaceholderData();
    const ph2 = buildRouteOverlayPlaceholderData('occluded');
    expect(ph1.legs).toBe(EMPTY_LEGS);
    expect(ph1.routeLegs).toBe(EMPTY_ROUTE_LEGS);
    expect(ph2.legs).toBe(ph1.legs);
    expect(ph2.routeLegs).toBe(ph1.routeLegs);
    expect(ph1.depthMode).toBe('xray');
    expect(ph2.depthMode).toBe('occluded');
    expect(buildCopperPathOverlayMesh(ph1, opts)).toBeNull();
  });

  it('long narrow pour/fallback dashes scale period: full length, bounded', () => {
    const mk = (kind: 'pour' | 'fallback-chord', lenMm: number) =>
      buildCopperPathOverlayMesh(buildRouteOverlayData(result([
        leg({
          segments: [seg({
            kind, viaPour: kind === 'pour', widthMm: 0,
            from: { x: 0, y: 0 }, to: { x: lenMm, y: 0 }, lengthMm: lenMm,
          })],
        }),
      ]))!, opts)!;
    for (const kind of ['pour', 'fallback-chord'] as const) {
      // 500mm narrow hop: unscaled 240-dash cap truncated pour at
      // ~163mm. Scaled period must draw dashes to near the far end.
      const mesh = mk(kind, 500);
      const pos = mesh.geometry.getAttribute('position');
      let maxX = -Infinity;
      for (let i = 0; i < pos.count; i++) maxX = Math.max(maxX, pos.getX(i));
      expect(maxX).toBeGreaterThan(0.49); // metres: reaches ~500mm end
      // Bounded: 10x longer hop adds only chevrons, not 10x dashes.
      const longer = mk(kind, 5000);
      const longerCount = longer.geometry.getAttribute('position').count;
      expect(longerCount).toBeLessThan(pos.count * 1.6);
      mesh.geometry.dispose(); longer.geometry.dispose();
    }
  });

  it('endpoint rings respect warning/fallback tint of first/last leg', () => {
    // First leg fallback (slate), last leg warning (yellow): rings at
    // x=0 and x=20 must carry those tints, not progress cyan/orange.
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'a',
        segments: [seg({ kind: 'fallback-chord', estimated: true, dashed: true })],
      }),
      leg({
        legId: 'b', legIndex: 1, tintOverride: 'warning',
        segments: [seg({
          tintOverride: 'warning',
          from: { x: 10, y: 0 }, to: { x: 20, y: 0 },
        })],
      }),
    ]))!, opts)!;
    const pos = mesh.geometry.getAttribute('position');
    const col = mesh.geometry.getAttribute('color');
    // Ring vertices: annulus radius 0.23-0.43mm around the endpoint
    // (segment ribbons/discs stay within ~0.21mm of the centreline).
    const ringColors = (cxMm: number) => {
      const out: Array<[number, number, number]> = [];
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) * 1000 - cxMm;
        const dy = -pos.getZ(i) * 1000;
        const r = Math.hypot(dx, dy);
        if (r > 0.22 && r < 0.44) out.push([col.getX(i), col.getY(i), col.getZ(i)]);
      }
      return out;
    };
    const slate = new ThreeColor(ROUTE_OVERLAY_FALLBACK_COLOR);
    const warn = new ThreeColor(ROUTE_OVERLAY_WARNING_COLOR);
    const start = ringColors(0);
    const end = ringColors(20);
    expect(start.length).toBeGreaterThan(0);
    expect(end.length).toBeGreaterThan(0);
    for (const [r, g, b] of start) {
      expect(Math.abs(r - slate.r)).toBeLessThan(0.01);
      expect(Math.abs(g - slate.g)).toBeLessThan(0.01);
      expect(Math.abs(b - slate.b)).toBeLessThan(0.01);
    }
    for (const [r, g, b] of end) {
      expect(Math.abs(r - warn.r)).toBeLessThan(0.01);
      expect(Math.abs(g - warn.g)).toBeLessThan(0.01);
      expect(Math.abs(b - warn.b)).toBeLessThan(0.01);
    }
    mesh.geometry.dispose();
  });
});

describe('reverse picking (lookup / raycast / fallback)', () => {
  /** Camera above the board centre, slightly offset in +Z (world). */
  function topCamera(): PerspectiveCamera {
    const camera = new PerspectiveCamera(35, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    camera.position.set(0.005, 0.05, 0.008);
    camera.lookAt(0.005, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return camera;
  }
  /** NDC of a board-mm point at a world height in mm. */
  function ndcOf(
    camera: PerspectiveCamera, xMm: number, yMm: number, heightMm: number,
  ): [number, number] {
    const v = new Vector3(xMm / 1000, heightMm / 1000, -yMm / 1000)
      .project(camera);
    return [v.x, v.y];
  }
  const slab = () => buildCopperPathBoardOccluder(
    { min: [-0.02, -0.001, -0.02], max: [0.03, 0.001, 0.02] }, 1.6,
  )!;

  it('ranges partition the vertex buffer; every triangle in one range', () => {
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'a',
        segments: [
          seg({ segmentIndex: 0 }),
          seg({
            segmentIndex: 1, kind: 'via', layerName: 'F.Cu', toLayerName: 'B.Cu',
            from: { x: 10, y: 0 }, to: { x: 10, y: 0 },
          }),
          seg({
            segmentIndex: 2, kind: 'pour', viaPour: true, layerName: 'B.Cu',
            from: { x: 10, y: 0 }, to: { x: 20, y: 5 },
          }),
        ],
      }),
      leg({
        legId: 'b', legIndex: 1, kind: 'component-hop', refDes: 'U1',
        side: 'TOP', bodyHeightMm: 1,
        segments: [seg({
          segmentIndex: 0, kind: 'component-hop',
          from: { x: 20, y: 5 }, to: { x: 26, y: 5 },
        })],
      }),
    ]))!, opts)!;
    const ranges = copperPathOverlayColorRanges(mesh);
    const vertexCount = mesh.geometry.getAttribute('position').count;
    let expected = 0;
    for (const range of ranges) {
      expect(range.start).toBe(expected); // monotonic, no gaps/overlaps
      expect(range.count).toBeGreaterThan(0);
      expected += range.count;
    }
    expect(expected).toBe(vertexCount);
    const index = mesh.geometry.getIndex()!;
    const rangeOfVertex = (v: number) => ranges.findIndex(
      (r) => v >= r.start && v < r.start + r.count,
    );
    for (let face = 0; face * 3 < index.count; face++) {
      const r0 = rangeOfVertex(index.getX(face * 3));
      expect(r0).toBeGreaterThanOrEqual(0);
      expect(rangeOfVertex(index.getX(face * 3 + 1))).toBe(r0);
      expect(rangeOfVertex(index.getX(face * 3 + 2))).toBe(r0);
      // Lookup agrees with the containing range (rings -> null hop).
      const range = ranges[r0];
      expect(lookupCopperPathRangeForFace(mesh, face)).toEqual({
        legId: range.legId,
        hopIndex: range.hopIndex < 0 ? null : range.hopIndex,
      });
    }
    // Trace, via, pour, arch and both endpoint rings are represented.
    const keys = new Set(ranges.map((r) => `${r.legId}:${r.hopIndex}`));
    expect(keys).toEqual(new Set(['a:0', 'a:1', 'a:2', 'b:0', 'a:-1', 'b:-1']));
    expect(lookupCopperPathRangeForFace(mesh, null)).toBeNull();
    expect(lookupCopperPathRangeForFace(mesh, -1)).toBeNull();
    expect(lookupCopperPathRangeForFace(mesh, 999999)).toBeNull();
    disposeCopperPathOverlayMesh(mesh);
  });

  it('exact raycast picks trace / via / arch / ring; miss returns null', () => {
    const camera = topCamera();
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [
        hop({}),
        hop({
          kind: 'via', from: { x: 10, y: 0 }, to: { x: 10, y: 0 },
          layerName: 'F.Cu', toLayerName: 'B.Cu', lengthMm: 1.6,
        }),
        hop({ layerName: 'B.Cu', from: { x: 10, y: 0 }, to: { x: 20, y: 0 } }),
      ]),
    }])!, opts)!;
    const at = (x: number, y: number, h: number) => {
      const [nx, ny] = ndcOf(camera, x, y, h);
      return pickCopperPathOverlay(mesh, camera, nx, ny);
    };
    expect(at(5, 0, 0.86)).toEqual({ legId: 'pin', hopIndex: 0 });
    // Via barrel top disc (wider than the trace end disc it overlaps).
    expect(at(10, 0.27, 0.86)).toEqual({ legId: 'pin', hopIndex: 1 });
    // Endpoint ring at the path start (annulus, off-centre point).
    expect(at(0.35, 0, 0.89)).toEqual({ legId: 'pin', hopIndex: null });
    // Far from any geometry: miss.
    expect(at(5, 15, 0.86)).toBeNull();
    disposeCopperPathOverlayMesh(mesh);

    const arch = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        kind: 'component-hop', refDes: 'U1', side: 'TOP', bodyHeightMm: 1,
        segments: [seg({
          kind: 'component-hop', from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
        })],
      }),
    ]))!, opts)!;
    const [ax, ay] = ndcOf(camera, 5, 0, 0.8 + 0.12 + 1);
    expect(pickCopperPathOverlay(arch, camera, ax, ay))
      .toEqual({ legId: 'route:0', hopIndex: 0 });
    disposeCopperPathOverlayMesh(arch);
  });

  it('occluded mode rejects behind-slab geometry; xray picks through', () => {
    const camera = topCamera();
    // Bottom-layer trace: behind the slab from this camera.
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({ layerName: 'B.Cu' })]),
    }])!, opts)!;
    const [nx, ny] = ndcOf(camera, 5, 0, -0.86);
    const occluder = slab();
    expect(pickCopperPathOverlay(mesh, camera, nx, ny, occluder)).toBeNull();
    expect(pickCopperPathOverlay(mesh, camera, nx, ny, null))
      .toEqual({ legId: 'pin', hopIndex: 0 });
    disposeCopperPathOverlayMesh(mesh);
    disposeCopperPathOverlayMesh(occluder);

    // Top-layer trace stays pickable in occluded mode.
    const top = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!, opts)!;
    const [tx, ty] = ndcOf(camera, 5, 0, 0.86);
    const occluder2 = slab();
    expect(pickCopperPathOverlay(top, camera, tx, ty, occluder2))
      .toEqual({ legId: 'pin', hopIndex: 0 });
    disposeCopperPathOverlayMesh(top);
    disposeCopperPathOverlayMesh(occluder2);
  });

  it('6 CSS-px fallback picks near misses, respects slab, CSS-size based', () => {
    const camera = topCamera();
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({ widthMm: 0.1 })]),
    }])!, opts)!;
    const [nx, ny] = ndcOf(camera, 5, 0, 0.86);
    const css = { cssWidth: 1000, cssHeight: 1000 };
    // 4 CSS px above the centreline: exact ribbon missed, fallback hits.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny + (4 / 1000) * 2, null, css))
      .toEqual({ legId: 'pin', hopIndex: 0 });
    // 10 CSS px away: outside the fallback radius.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny + (10 / 1000) * 2, null, css))
      .toBeNull();
    // Same NDC offset at half the CSS size is 2 CSS px: still hits —
    // the radius is CSS pixels, never device pixels.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny + (4 / 1000) * 2, null, {
      cssWidth: 500, cssHeight: 500,
    })).toEqual({ legId: 'pin', hopIndex: 0 });
    // Without a CSS size there is no fallback.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny + (4 / 1000) * 2))
      .toBeNull();
    disposeCopperPathOverlayMesh(mesh);

    // Behind-slab fallback candidate rejected in occluded mode.
    const bottom = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({ layerName: 'B.Cu', widthMm: 0.1 })]),
    }])!, opts)!;
    const [bx, by] = ndcOf(camera, 5, 0, -0.86);
    const occluder = slab();
    expect(pickCopperPathOverlay(
      bottom, camera, bx, by + (4 / 1000) * 2, occluder, css,
    )).toBeNull();
    expect(pickCopperPathOverlay(
      bottom, camera, bx, by + (4 / 1000) * 2, null, css,
    )).toEqual({ legId: 'pin', hopIndex: 0 });
    disposeCopperPathOverlayMesh(bottom);
    disposeCopperPathOverlayMesh(occluder);
  });

  it('perspective-correct segment t: screen midpoint is not world midpoint', () => {
    // Equal depths: identity. Far endpoint twice as deep: the
    // screen-space midpoint sits 2/3 along the world segment.
    expect(perspectiveCorrectPickSegmentT(0.5, 1, 1)).toBeCloseTo(0.5, 12);
    expect(perspectiveCorrectPickSegmentT(0.5, 1, 2)).toBeCloseTo(2 / 3, 12);
    expect(perspectiveCorrectPickSegmentT(0.5, 2, 1)).toBeCloseTo(1 / 3, 12);
    expect(perspectiveCorrectPickSegmentT(0, 1, 5)).toBe(0);
    expect(perspectiveCorrectPickSegmentT(1, 1, 5)).toBe(1);
    // Round-trip: world u -> screen s -> recovered u.
    for (const u of [0.1, 0.37, 0.8]) {
      const wA = 0.03; const wB = 0.11;
      const s = (u / wB) / ((1 - u) / wA + u / wB);
      expect(perspectiveCorrectPickSegmentT(s, wA, wB)).toBeCloseTo(u, 12);
    }
  });

  it('fallback slab test uses candidate line of sight, not click-ray depth', () => {
    const camera = topCamera();
    const css = { cssWidth: 1000, cssHeight: 1000 };
    // Near-face trace, click 4 CSS px toward the camera from the
    // centreline: the click ray's slab hit is closer than the
    // candidate point by more than the old 1e-5 m tolerance, which
    // wrongly rejected this legitimate top-face fallback pick.
    const top = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({ widthMm: 0.1 })]),
    }])!, opts)!;
    const [tx, ty] = ndcOf(camera, 5, 0, 0.86);
    const occluder = slab();
    expect(pickCopperPathOverlay(
      top, camera, tx, ty - (4 / 1000) * 2, occluder, css,
    )).toEqual({ legId: 'pin', hopIndex: 0 });
    disposeCopperPathOverlayMesh(top);
    disposeCopperPathOverlayMesh(occluder);

    // Bottom trace ending just inside the slab's +X edge; the click
    // lands just outside the edge, so the click ray misses the slab
    // entirely — but the candidate endpoint is behind it and must
    // not pick in Occluded mode (X-ray still picks through).
    const bottom = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({
        layerName: 'B.Cu', widthMm: 0.1,
        from: { x: 25, y: 0 }, to: { x: 29.9, y: 0 },
      })]),
    }])!, opts)!;
    const [cx, cy] = ndcOf(camera, 30.2, 0, -0.86);
    const occluder2 = slab();
    expect(pickCopperPathOverlay(bottom, camera, cx, cy, occluder2, css))
      .toBeNull();
    // X-ray picks the endpoint ring at that same point.
    expect(pickCopperPathOverlay(bottom, camera, cx, cy, null, css))
      .toEqual({ legId: 'pin', hopIndex: null });
    disposeCopperPathOverlayMesh(bottom);
    disposeCopperPathOverlayMesh(occluder2);
  });

  it('hidden layers emit no pick segments; disposed mesh never picks', () => {
    const data = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [
        hop({}),
        hop({ layerName: 'B.Cu', from: { x: 0, y: 8 }, to: { x: 10, y: 8 } }),
      ]),
    }])!;
    const mesh = buildCopperPathOverlayMesh(data, {
      ...opts,
      viewerLayers: [{ id: 'b.cu', name: 'B.Cu', visible: false }],
    })!;
    const segs = copperPathOverlayPickSegments(mesh);
    expect(segs.some((s) => s.hopIndex === 1)).toBe(false);
    expect(segs.some((s) => s.hopIndex === 0)).toBe(true);
    const camera = topCamera();
    const [nx, ny] = ndcOf(camera, 5, 8, -0.86);
    expect(pickCopperPathOverlay(mesh, camera, nx, ny, null, {
      cssWidth: 1000, cssHeight: 1000,
    })).toBeNull();
    disposeCopperPathOverlayMesh(mesh);
    const [tx, ty] = ndcOf(camera, 5, 0, 0.86);
    expect(pickCopperPathOverlay(mesh, camera, tx, ty)).toBeNull();
    expect(pickCopperPathOverlay(null, camera, tx, ty)).toBeNull();
  });

  it('pick attempt: measure/pin guard, pose sync, onPick via deps', () => {
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!, opts)!;
    const picks: unknown[] = [];
    let disabled = true;
    const attempt = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => 'xray',
      isPickDisabled: () => disabled,
      getCameraPose: () => ({
        position: [0.005, 0.05, 0.008], target: [0.005, 0, 0],
      }),
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: (pick) => picks.push(pick),
    });
    // Centre of the viewport is the trace midpoint projection-ish;
    // compute the exact client point from the same camera math.
    const camera = topCamera();
    const [nx, ny] = ndcOf(camera, 5, 0, 0.86);
    const clientX = ((nx + 1) / 2) * 1000;
    const clientY = ((1 - ny) / 2) * 1000;
    expect(attempt(clientX, clientY)).toBe(false); // measure/pin guard
    expect(picks).toEqual([]);
    disabled = false;
    expect(attempt(clientX, clientY)).toBe(true);
    expect(picks).toEqual([{ legId: 'pin', hopIndex: 0 }]);
    // Miss: attempt declines so the viewer pick proceeds.
    expect(attempt(10, 10)).toBe(false);
    expect(picks).toHaveLength(1);
    disposeCopperPathOverlayMesh(mesh);
    expect(attempt(clientX, clientY)).toBe(false); // stale/disposed guard
  });

  it('uses toneMapped=false, renderOrder=11, and real scene occlusionDistance only in occluded mode', () => {
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!, opts)!;
    const mat = mesh.material as { toneMapped: boolean };
    expect(mat.toneMapped).toBe(false);
    expect(mesh.renderOrder).toBe(11);

    const camera = topCamera();
    const [nx, ny] = ndcOf(camera, 5, 0, 0.86);
    const clientX = ((nx + 1) / 2) * 1000;
    const clientY = ((1 - ny) / 2) * 1000;

    // Closer opaque component blocks pick in occluded mode.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny, null, {
      occlusionDistance: 0.01,
    })).toBeNull();
    // Farther opaque surface (board behind trace) allows pick in occluded mode.
    expect(pickCopperPathOverlay(mesh, camera, nx, ny, null, {
      occlusionDistance: 0.2,
    })).toEqual({ legId: 'pin', hopIndex: 0 });

    let mode: 'xray' | 'occluded' = 'xray';
    let occlusionCalls = 0;
    const attempt = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => mode,
      isPickDisabled: () => false,
      getCameraPose: () => ({ position: [0.005, 0.05, 0.008], target: [0.005, 0, 0] }),
      hasSceneOcclusion: () => true,
      getOcclusionDistance: () => { occlusionCalls += 1; return 0.01; },
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: () => {},
    });
    expect(attempt(clientX, clientY)).toBe(true);
    expect(occlusionCalls).toBe(0);
    mode = 'occluded';
    expect(attempt(clientX, clientY)).toBe(false);
    expect(occlusionCalls).toBe(1);

    // Pick-first: empty miss triggers zero occlusion raycasts even in occluded mode.
    let atPointCalls = 0;
    const atPointAttempt = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => 'occluded',
      isPickDisabled: () => false,
      getCameraPose: () => ({ position: [0.005, 0.05, 0.008], target: [0.005, 0, 0] }),
      hasSceneOcclusion: () => true,
      getOcclusionDistanceAtPoint: () => { atPointCalls += 1; return null; },
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: () => {},
    });
    expect(atPointAttempt(10, 10)).toBe(false);
    expect(atPointCalls).toBe(0);
    expect(atPointAttempt(clientX, clientY)).toBe(true);
    expect(atPointCalls).toBe(1);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('passes bounded maxDistance to getOcclusionDistanceAtPoint, caps fallback candidates, and re-queries legacy cache for deeper candidates', () => {
    const data = buildCopperPathOverlayData([
      { id: 'legA', label: 'A', colorMode: 'leg', color: '#22d3ee', path: path('A', [hop({ from: { x: 0, y: 0 }, to: { x: 10, y: 0 } })]) },
      { id: 'legB', label: 'B', colorMode: 'leg', color: '#f59e0b', path: path('B', [hop({ from: { x: 0, y: 0.05 }, to: { x: 10, y: 0.05 } })]) },
      { id: 'legC', label: 'C', colorMode: 'leg', color: '#34d399', path: path('C', [hop({ from: { x: 0, y: 0.1 }, to: { x: 10, y: 0.1 } })]) },
    ])!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    const camera = topCamera();
    const [nx, ny] = ndcOf(camera, 5, 0, 0.86);
    const clientX = ((nx + 1) / 2) * 1000;
    const clientY = ((1 - ny) / 2) * 1000;

    // 1. Exact candidate-ray bounds check
    const seen: Array<{ x: number; y: number; z: number; max?: number }> = [];
    const bounded = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => 'occluded',
      isPickDisabled: () => false,
      getCameraPose: () => ({ position: [0.005, 0.05, 0.008], target: [0.005, 0, 0] }),
      hasSceneOcclusion: () => true,
      getOcclusionDistanceAtPoint: (x, y, z, max) => {
        seen.push({ x, y, z, max });
        return null;
      },
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: () => {},
    });
    expect(bounded(clientX, clientY)).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0].max).toBeGreaterThan(0);
    expect(seen[0].max).toBeLessThan(0.06);

    // 2. Fallback candidate cap: miss exact ribbon, reject first 2 occluded candidates, stop before 3rd.
    let capChecks = 0;
    const cappedPick = pickCopperPathOverlay(mesh, camera, nx, ny + 0.03, null, {
      cssWidth: 1000,
      cssHeight: 1000,
      fallbackCssPx: 60,
      maxFallbackCandidates: 2,
      isPointOccluded: () => {
        capChecks += 1;
        return true;
      },
    });
    expect(cappedPick).toBeNull();
    expect(capChecks).toBe(2);

    // 3. Legacy cache re-queries when a deeper candidate exceeds the cached shallow miss.
    const queriedLimits: number[] = [];
    const legacyAttempt = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => 'occluded',
      isPickDisabled: () => false,
      getCameraPose: () => ({ position: [0.005, 0.05, 0.008], target: [0.005, 0, 0] }),
      hasSceneOcclusion: () => true,
      getOcclusionDistance: (_cx, _cy, max) => {
        queriedLimits.push(max ?? Infinity);
        return null;
      },
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: () => {},
    });
    expect(legacyAttempt(clientX, clientY)).toBe(true);
    expect(queriedLimits.length).toBeGreaterThanOrEqual(1);
    disposeCopperPathOverlayMesh(mesh);

    // Forced deeper second candidate: a shallow null (miss) is only valid
    // up to its limit, so the deeper candidate must re-query with the
    // larger limit and then see the occluder between the two depths.
    const limits: number[] = [];
    const occluded = createLegacyOcclusionPredicate(
      (_cx, _cy, max) => {
        limits.push(max ?? Infinity);
        // Opaque body at 0.04: invisible to a 0.03-limited query.
        return (max ?? Infinity) > 0.04 ? 0.04 : null;
      },
      clientX, clientY,
    );
    expect(occluded([0, 0, 0], 0.03)).toBe(false); // shallow candidate wins
    expect(occluded([0, 0, 0], 0.05)).toBe(true); // deeper: re-query finds body
    expect(limits).toEqual([0.03, 0.05]);
    // A found hit is final: no further re-queries for deeper candidates.
    expect(occluded([0, 0, 0], 0.09)).toBe(true);
    expect(limits).toEqual([0.03, 0.05]);
  });
});


describe('explode guard, host identity, and host-swap cleanup', () => {
  function fakeHost(camera: PerspectiveCamera | null) {
    const cleared: Array<{ id: string; mesh: unknown }> = [];
    const host: CopperPathViewerHost = {
      setOverlay: () => {},
      clearOverlay: (id, mesh) => { cleared.push({ id, mesh }); },
      requestRender: () => {},
      getOverlayCamera: () => camera,
      getOcclusionDistanceAtPoint: () => null,
      getOcclusionDistance: () => null,
    };
    return { host, cleared };
  }

  it('explodeActive disables picking even when measure/pin modes are off', () => {
    expect(isCopperPathPickDisabled(false, true)).toBe(true);
    expect(isCopperPathPickDisabled(true, false)).toBe(true);
    expect(isCopperPathPickDisabled(false, false)).toBe(false);
    expect(isCopperPathPickDisabled(undefined, undefined)).toBe(false);

    // Through the production pick attempt: exploded => attempt declines
    // and onPick never fires, even for a dead-on click.
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!, opts)!;
    const camera = new PerspectiveCamera(35, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    camera.position.set(0.005, 0.05, 0.008);
    camera.lookAt(0.005, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const v = new Vector3(0.005, 0.00086, 0).project(camera);
    const clientX = ((v.x + 1) / 2) * 1000;
    const clientY = ((1 - v.y) / 2) * 1000;
    let explodeActive = true;
    const picks: unknown[] = [];
    const attempt = createCopperPathOverlayPickAttempt({
      getMesh: () => mesh,
      getOccluder: () => null,
      getDepthMode: () => 'xray',
      isPickDisabled: () => isCopperPathPickDisabled(false, explodeActive),
      getCameraPose: () => ({ position: [0.005, 0.05, 0.008], target: [0.005, 0, 0] }),
      getContainerRect: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
      getBoardBounds: () => null,
      getBoardThicknessMm: () => 1.6,
      onPick: (pick) => picks.push(pick),
    });
    expect(attempt(clientX, clientY)).toBe(false);
    expect(picks).toEqual([]);
    explodeActive = false;
    expect(attempt(clientX, clientY)).toBe(true);
    expect(picks).toHaveLength(1);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('host-swap cleanup clears only its own mesh on its own mounted host', () => {
    const meshA = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'a', label: 'A', colorMode: 'leg', color: '#22d3ee',
      path: path('A', [hop({})]),
    }])!, opts)!;
    const meshB = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'b', label: 'B', colorMode: 'leg', color: '#f472b6',
      path: path('B', [hop({})]),
    }])!, opts)!;
    const camA = new PerspectiveCamera();
    const camB = new PerspectiveCamera();
    const a = fakeHost(camA);
    const b = fakeHost(camB);
    // Mount A on host A, swap to B on host B, then run A's stale cleanup:
    // it must clear meshA on host A only, never touch host B / meshB.
    detachCopperPathOverlayMesh(a.host, meshA);
    expect(a.cleared).toEqual([{ id: COPPER_PATH_OVERLAY_ID, mesh: meshA }]);
    expect(b.cleared).toEqual([]);
    detachCopperPathOverlayMesh(b.host, meshB);
    expect(b.cleared).toEqual([{ id: COPPER_PATH_OVERLAY_ID, mesh: meshB }]);
    // No host (legacy canvas mode) is a safe no-op.
    expect(() => detachCopperPathOverlayMesh(null, meshA)).not.toThrow();
    disposeCopperPathOverlayMesh(meshA);
    disposeCopperPathOverlayMesh(meshB);
  });

  it('wrapper-object hosts are stabilized by camera identity, viewer swaps adopted', () => {
    const cam = new PerspectiveCamera();
    const wrapper1 = fakeHost(cam).host;
    const wrapper2 = fakeHost(cam).host; // fresh object, same viewer
    expect(resolveStableViewerHost(wrapper1, wrapper2)).toBe(wrapper1);
    const otherCam = new PerspectiveCamera();
    const swapped = fakeHost(otherCam).host;
    expect(resolveStableViewerHost(wrapper1, swapped)).toBe(swapped);
    expect(resolveStableViewerHost(wrapper1, null)).toBeNull();
    expect(resolveStableViewerHost(null, wrapper2)).toBe(wrapper2);
    // Camera not ready yet: adopt fresh wrapper rather than pinning stale.
    const notReady = fakeHost(null).host;
    expect(resolveStableViewerHost(wrapper1, notReady)).toBe(notReady);
  });
});


describe('slender pour visuals / open-rail marker / hidden-layer ghost', () => {
  it('visualHalfWidthMm caps pour at 0.4 half, floors 0.08, bounds trace', () => {
    expect(visualHalfWidthMm(20, 'pour')).toBeLessThanOrEqual(0.4);
    expect(visualHalfWidthMm(20, 'pour')).toBeCloseTo(0.4);
    expect(visualHalfWidthMm(20, 'viaPour')).toBeCloseTo(0.4);
    expect(visualHalfWidthMm(0, 'pour')).toBeCloseTo(0.08);
    expect(visualHalfWidthMm(null, 'pour')).toBeCloseTo(0.08);
    expect(visualHalfWidthMm(0.25, 'trace')).toBeCloseTo(0.2125);
    expect(visualHalfWidthMm(5, 'trace')).toBeLessThanOrEqual(0.6);
    expect(visualHalfWidthMm(5, 'pad')).toBeLessThanOrEqual(0.6);
    expect(visualHalfWidthMm(0, 'via')).toBeCloseTo(0.08);
    expect(visualHalfWidthMm(0, 'contact')).toBeCloseTo(0.08);
    const pattern = pourDashPatternMm(visualHalfWidthMm(20, 'pour'));
    expect(pattern.dashMm).toBeLessThanOrEqual(POUR_DASH_MAX_MM);
    expect(pattern.gapMm).toBeLessThanOrEqual(POUR_DASH_GAP_MAX_MM);
    expect(chevronSizeMm(visualHalfWidthMm(20, 'pour')))
      .toBeLessThanOrEqual(CHEVRON_MAX_SIZE_MM);
    expect(chevronSizeMm(10)).toBeLessThanOrEqual(CHEVRON_MAX_SIZE_MM);
  });

  it('widthMm=20 pour draws slender (signal + route); electricals untouched', () => {
    const pourHop = hop({
      kind: 'pour', viaPour: true, widthMm: 20, resistanceOhm: 0.00123,
      from: { x: 0, y: 0 }, to: { x: 30, y: 0 }, lengthMm: 30,
    });
    const signalPath = path('1.8V', [pourHop]);
    signalPath.resistanceOhm = 0.00123;
    const mesh = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: '1.8V', colorMode: 'layer', color: '#22d3ee',
      path: signalPath,
    }])!, opts)!;
    const pos = mesh.geometry.getAttribute('position');
    let maxAbsZMm = 0;
    for (let i = 0; i < pos.count; i++) {
      // Centreline is y=0 board => world z=0; ribbon+chevron extent
      // must stay slender, not 20mm*1.7 wide. Endpoint rings (0.42)
      // are the widest allowed feature.
      maxAbsZMm = Math.max(maxAbsZMm, Math.abs(pos.getZ(i) * 1000));
    }
    expect(maxAbsZMm).toBeLessThanOrEqual(0.43);
    expect(pourHop.widthMm).toBe(20);
    expect(pourHop.resistanceOhm).toBe(0.00123);
    expect(signalPath.resistanceOhm).toBe(0.00123);
    mesh.geometry.dispose();

    const routeSeg = seg({
      kind: 'pour', viaPour: true, widthMm: 20,
      from: { x: 0, y: 0 }, to: { x: 30, y: 0 }, lengthMm: 30,
    });
    const routeLeg = leg({ segments: [routeSeg] });
    routeLeg.metrics = {
      found: true, lengthMm: 30, delayPs: 1, resistanceOhm: 0.00123,
      viaCount: 0, layers: ['F.Cu'], confidence: 'exact',
      estimated: false, diagnostics: [], returnPath: null,
    };
    const routeMesh = buildCopperPathOverlayMesh(
      buildRouteOverlayData(result([routeLeg]))!, opts,
    )!;
    const rpos = routeMesh.geometry.getAttribute('position');
    let rMax = 0;
    for (let i = 0; i < rpos.count; i++) {
      rMax = Math.max(rMax, Math.abs(rpos.getZ(i) * 1000));
    }
    expect(rMax).toBeLessThanOrEqual(0.43);
    expect(routeSeg.widthMm).toBe(20);
    expect(routeLeg.metrics.resistanceOhm).toBe(0.00123);
    routeMesh.geometry.dispose();
  });

  it('open-rail single-endpoint fallback: neutral marker, -1 pick, step hover', () => {
    const openSeg = seg({
      kind: 'fallback-chord', estimated: true, dashed: true,
      from: { x: 5, y: 5 }, to: null, toPin: null,
      points: [{ x: 5, y: 5 }], widthMm: null, lengthMm: null,
      tintOverride: 'warning',
      warnings: [{
        kind: 'open-rail', subject: '1.8V', severity: 'info',
        message: 'Open-ended rail leg',
      }],
    });
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ legId: 'open', tintOverride: 'warning', segments: [openSeg] }),
    ]))!, opts)!;
    expect(mesh).not.toBeNull();
    const ranges = copperPathOverlayColorRanges(mesh);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].hopIndex).toBe(-1);
    // Neutral slate, not amber warning, despite tintOverride.
    const slate = new ThreeColor(ROUTE_OVERLAY_OPEN_RAIL_COLOR);
    const warn = new ThreeColor(ROUTE_OVERLAY_WARNING_COLOR);
    expect(ranges[0].baseColor[0]).toBeCloseTo(slate.r, 5);
    expect(ranges[0].baseColor[1]).toBeCloseTo(slate.g, 5);
    expect(Math.abs(ranges[0].baseColor[1] - warn.g)).toBeGreaterThan(0.1);
    const picks = copperPathOverlayPickSegments(mesh);
    expect(picks).toHaveLength(1);
    expect(picks[0].hopIndex).toBe(-1);
    expect(picks[0].from[0]).toBeCloseTo(0.005);
    expect(picks[0].from).toEqual(picks[0].to);
    // Whole-leg (step) hover brightens the marker from its base.
    const colBefore = Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    );
    expect(applyCopperPathOverlayHover(mesh, { legId: 'open', hopIndex: null }))
      .toBe(true);
    const colAfter = Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    );
    expect(Math.max(...colAfter)).toBeGreaterThan(Math.max(...colBefore));
    // Marker geometry is at the known pin.
    const pos = mesh.geometry.getAttribute('position');
    let near = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.hypot(pos.getX(i) * 1000 - 5, -pos.getZ(i) * 1000 - 5) < 0.5) near++;
    }
    expect(near).toBe(pos.count);
    mesh.geometry.dispose();

    // Mirrored: only `to` known.
    const mesh2 = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'open2',
        segments: [seg({
          kind: 'fallback-chord', estimated: true, dashed: true,
          from: null, fromPin: null, to: { x: 9, y: 1 },
          points: [{ x: 9, y: 1 }], widthMm: null,
        })],
      }),
    ]))!, opts)!;
    expect(copperPathOverlayPickSegments(mesh2)[0].from[0]).toBeCloseTo(0.009);
    mesh2.geometry.dispose();
  });

  it('hidden inner route segment ghosts at actual Z, pickable, hover keeps muted base; depth modes', () => {
    const hiddenOpts = {
      ...opts,
      viewerLayers: [
        { id: 'f.cu', name: 'F.Cu', visible: true },
        { id: 'in1.cu', name: 'In1.Cu', visible: false },
        { id: 'b.cu', name: 'B.Cu', visible: true },
      ],
    };
    const mk = (depthMode: 'xray' | 'occluded') => buildCopperPathOverlayMesh(
      buildRouteOverlayData(result([
        leg({
          legId: 'inner',
          segments: [seg({ layerName: 'In1.Cu' })],
        }),
        leg({
          legId: 'arch', legIndex: 1, kind: 'component-hop', refDes: 'Q8',
          side: 'TOP', bodyHeightMm: 1,
          segments: [seg({
            kind: 'component-hop', refDes: 'Q8', layerName: 'In1.Cu',
            from: { x: 10, y: 0 }, to: { x: 20, y: 0 },
          })],
        }),
      ]), null, depthMode)!,
      hiddenOpts,
    )!;
    const mesh = mk('xray');
    expect(mesh).not.toBeNull();
    expect((mesh.material as import('three').MeshBasicMaterial).depthTest)
      .toBe(false);
    const ranges = copperPathOverlayColorRanges(mesh);
    const inner = ranges.find((r) => r.legId === 'inner' && r.hopIndex === 0)!;
    expect(inner).toBeDefined();
    expect(inner.count).toBeGreaterThan(0);
    // Muted base: equals ghosted progress color, dimmer than cyan.
    const ghost = ghostedRouteColor(new ThreeColor('#22d3ee'));
    expect(inner.baseColor[0]).toBeCloseTo(ghost.r, 5);
    expect(inner.baseColor[1]).toBeCloseTo(ghost.g, 5);
    expect(inner.baseColor[1]).toBeLessThan(new ThreeColor('#22d3ee').g * 0.8);
    // Geometry at actual inner-layer Z (mid-plane + lift), not top.
    const pos = mesh.geometry.getAttribute('position');
    let maxInnerY = -Infinity;
    for (let i = inner.start; i < inner.start + inner.count; i++) {
      maxInnerY = Math.max(maxInnerY, Math.abs(pos.getY(i) * 1000));
    }
    expect(maxInnerY).toBeLessThan(0.2);
    // Pickable: pick segment recorded for the ghosted segment.
    expect(copperPathOverlayPickSegments(mesh)
      .some((s) => s.legId === 'inner' && s.hopIndex === 0)).toBe(true);
    // Component arch stays visible (not ghosted) despite hidden layer.
    const arch = ranges.find((r) => r.legId === 'arch' && r.hopIndex === 0)!;
    const archGhost = ghostedRouteColor(
      new ThreeColor('#22d3ee').lerp(new ThreeColor('#fb923c'), 1),
    );
    expect(Math.abs(arch.baseColor[0] - archGhost.r)).toBeGreaterThan(0.05);
    // Hover recolor derives from muted base; clearing restores it.
    const base = Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    );
    applyCopperPathOverlayHover(mesh, { legId: 'arch', hopIndex: null });
    const col = mesh.geometry.getAttribute('color');
    expect(col.getX(inner.start)).toBeCloseTo(inner.baseColor[0] * 0.32, 5);
    applyCopperPathOverlayHover(mesh, null);
    expect(Array.from(col.array as Float32Array)).toEqual(base);
    mesh.geometry.dispose();
    // Occluded: same ghost geometry, material depth-tests.
    const occ = mk('occluded');
    expect((occ.material as import('three').MeshBasicMaterial).depthTest)
      .toBe(true);
    expect(copperPathOverlayColorRanges(occ)
      .some((r) => r.legId === 'inner' && r.count > 0)).toBe(true);
    occ.geometry.dispose();
    // Single-net signal hop on hidden layer still skips entirely.
    const signal = buildCopperPathOverlayMesh(buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({ layerName: 'In1.Cu' })]),
    }])!, hiddenOpts);
    expect(signal).toBeNull();
  });
});

describe('plane-hop fill (distributed copper, no single path)', () => {
  const planePoly = (
    x1: number, y1: number, x2: number, y2: number,
    extra: Partial<import('../plugins/signals/planeFill').CopperPourPolygon> = {},
  ): import('../plugins/signals/planeFill').CopperPourPolygon => ({
    outer: [
      { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
    ],
    cutouts: [],
    layerName: 'In1.Cu',
    netName: '1.8V',
    areaMm2: Math.abs(x2 - x1) * Math.abs(y2 - y1),
    bboxMm: {
      minX: Math.min(x1, x2), minY: Math.min(y1, y2),
      maxX: Math.max(x1, x2), maxY: Math.max(y1, y2),
    },
    truncated: false,
    ...extra,
  });
  const planeSeg = (
    poly: import('../plugins/signals/planeFill').CopperPourPolygon,
    partial: Partial<RouteOverlaySegment> = {},
  ) => seg({
    kind: 'pour', viaPour: true, layerName: 'In1.Cu', widthMm: 20,
    from: { x: 5, y: 5 }, to: { x: 35, y: 25 }, lengthMm: 36,
    pourPolygon: poly, ...partial,
  });

  it('plane fill: translucent material, zero ribbon/chevron, rings, pick', () => {
    const poly = planePoly(0, 0, 40, 30, {
      cutouts: [[
        { x: 18, y: 13 }, { x: 22, y: 13 }, { x: 22, y: 17 }, { x: 18, y: 17 },
      ]],
      areaMm2: 40 * 30 - 16,
    });
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ legId: 'plane', segments: [planeSeg(poly)] }),
    ]))!, opts)!;
    expect(mesh).not.toBeNull();
    // Separate translucent fill material group, depthWrite off.
    expect(Array.isArray(mesh.material)).toBe(true);
    const mats = mesh.material as import('three').MeshBasicMaterial[];
    expect(mats).toHaveLength(2);
    expect(mats[1].opacity).toBeCloseTo(0.25);
    expect(mats[1].depthWrite).toBe(false);
    expect(mats[1].transparent).toBe(true);
    expect(mesh.geometry.groups).toHaveLength(2);
    // Zero ribbon/chevron: every vertex is a polygon corner/cutout
    // vertex or within ring radius of the entry/exit attachments.
    const corners = [...poly.outer, ...poly.cutouts[0]];
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * 1000;
      const y = -pos.getZ(i) * 1000;
      const nearCorner = corners.some(
        (c) => Math.hypot(c.x - x, c.y - y) < 1e-3,
      );
      const nearRing = Math.hypot(x - 5, y - 5) <= 0.43
        || Math.hypot(x - 35, y - 25) <= 0.43;
      expect(nearCorner || nearRing).toBe(true);
      // Actual inner-layer Z (mid-plane + lift), not top/bottom.
      expect(Math.abs(pos.getY(i) * 1000)).toBeLessThan(0.2);
    }
    // Pick segments are entry/exit points only — no chord centreline.
    const picks = copperPathOverlayPickSegments(mesh);
    expect(picks.length).toBeGreaterThanOrEqual(2);
    for (const p of picks) expect(p.from).toEqual(p.to);
    // Fill triangles are NOT raycast-pickable: clicking the middle
    // of the board-spanning fill must not hijack the pick; the
    // entry ring (group 0) stays pickable, hover groups retained.
    const camera = new PerspectiveCamera(35, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    camera.position.set(0.02, 0.08, 0.01);
    camera.lookAt(0.02, 0, -0.015);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const v = new Vector3(0.01, 0, -0.025).project(camera);
    expect(pickCopperPathOverlay(mesh, camera, v.x, v.y)).toBeNull();
    const ringV = new Vector3(0.005, 0, -0.005).project(camera);
    expect(pickCopperPathOverlay(mesh, camera, ringV.x, ringV.y))
      .toEqual({ legId: 'plane', hopIndex: 0 });
    // Hover brightens from baseColor; clearing restores exactly.
    const base = Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    );
    applyCopperPathOverlayHover(mesh, { legId: 'plane', hopIndex: 0 });
    const hovered = Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    );
    expect(Math.max(...hovered)).toBeGreaterThan(Math.max(...base));
    applyCopperPathOverlayHover(mesh, null);
    expect(Array.from(
      mesh.geometry.getAttribute('color').array as Float32Array,
    )).toEqual(base);
    // X-ray/Occluded toggles both materials, geometry untouched.
    applyCopperPathOverlayDepthMode(mesh, 'occluded');
    expect(mats.every((m) => m.depthTest && !m.depthWrite)).toBe(true);
    applyCopperPathOverlayDepthMode(mesh, 'xray');
    expect(mats.every((m) => !m.depthTest && !m.depthWrite)).toBe(true);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('repeated hops in same pour fill once; hover any member highlights', async () => {
    const { copperPathOverlayPlaneHopGroups } = await import(
      '../plugins/signals/CopperPathOverlay'
    );
    const poly = planePoly(0, 0, 40, 30);
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'snake',
        segments: [
          planeSeg(poly, { segmentIndex: 0, from: { x: 5, y: 5 }, to: { x: 15, y: 10 } }),
          planeSeg(poly, { segmentIndex: 1, from: { x: 15, y: 10 }, to: { x: 25, y: 20 } }),
          planeSeg(poly, { segmentIndex: 2, from: { x: 25, y: 20 }, to: { x: 35, y: 25 } }),
        ],
      }),
    ]))!, opts)!;
    const groups = copperPathOverlayPlaneHopGroups(mesh);
    expect(groups).toHaveLength(1);
    expect(groups[0].members).toEqual([0, 1, 2]);
    // One fill (4 outer vertices) + entry/exit rings only.
    const pos = mesh.geometry.getAttribute('position');
    let cornerVerts = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * 1000;
      const y = -pos.getZ(i) * 1000;
      if (poly.outer.some((c) => Math.hypot(c.x - x, c.y - y) < 1e-3)) {
        cornerVerts++;
      }
    }
    expect(cornerVerts).toBe(4);
    // Hovering the middle snake hop brightens the shared fill range.
    const range = copperPathOverlayColorRanges(mesh)
      .find((r) => r.hopIndex === 0)!;
    const col = mesh.geometry.getAttribute('color');
    const before = col.getX(range.start);
    applyCopperPathOverlayHover(mesh, { legId: 'snake', hopIndex: 1 });
    expect(col.getX(range.start)).toBeGreaterThan(before);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('narrow long pour stays capped dashed ribbon (area alone insufficient)', () => {
    // 100 x 2 mm: area 200 mm² clears the area threshold, min bbox
    // dimension 2 mm does not — ribbon, single material, chord pick.
    const poly = planePoly(0, -1, 100, 1);
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({
        legId: 'narrow',
        segments: [planeSeg(poly, {
          from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, lengthMm: 100,
        })],
      }),
    ]))!, opts)!;
    expect(Array.isArray(mesh.material)).toBe(false);
    const picks = copperPathOverlayPickSegments(mesh);
    expect(picks.some((p) => p.from[0] !== p.to[0])).toBe(true);
    // Ribbon stays slender despite widthMm=20 electrical width.
    const pos = mesh.geometry.getAttribute('position');
    let maxAbsZMm = 0;
    for (let i = 0; i < pos.count; i++) {
      maxAbsZMm = Math.max(maxAbsZMm, Math.abs(pos.getZ(i) * 1000));
    }
    expect(maxAbsZMm).toBeLessThanOrEqual(0.6);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('hidden inner plane ghosts at actual Z (route + signal), pickable', () => {
    const hiddenOpts = {
      ...opts,
      viewerLayers: [
        { id: 'f.cu', name: 'F.Cu', visible: true },
        { id: 'in1.cu', name: 'In1.Cu', visible: false },
        { id: 'b.cu', name: 'B.Cu', visible: true },
      ],
    };
    const poly = planePoly(0, 0, 40, 30);
    const routeMesh = buildCopperPathOverlayMesh(
      buildRouteOverlayData(result([
        leg({ legId: 'plane', segments: [planeSeg(poly)] }),
      ]))!,
      hiddenOpts,
    )!;
    const range = copperPathOverlayColorRanges(routeMesh)
      .find((r) => r.hopIndex === 0)!;
    const ghost = ghostedRouteColor(new ThreeColor('#22d3ee'));
    expect(range.baseColor[0]).toBeCloseTo(ghost.r, 5);
    expect(range.baseColor[1]).toBeCloseTo(ghost.g, 5);
    expect(copperPathOverlayPickSegments(routeMesh).length)
      .toBeGreaterThanOrEqual(2);
    disposeCopperPathOverlayMesh(routeMesh);

    // Signal plane hop on a hidden layer ghosts instead of skipping.
    const signalMesh = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData([{
        id: 'pin', label: '1.8V', colorMode: 'layer', color: '#22d3ee',
        path: path('1.8V', [hop({
          kind: 'pour', viaPour: true, layerName: 'In1.Cu',
          from: { x: 5, y: 5 }, to: { x: 35, y: 25 },
          lengthMm: 36, widthMm: 20, pourPolygon: poly,
        })]),
      }])!,
      hiddenOpts,
    )!;
    expect(signalMesh).not.toBeNull();
    expect(Array.isArray(signalMesh.material)).toBe(true);
    const sRange = copperPathOverlayColorRanges(signalMesh)
      .find((r) => r.hopIndex === 0)!;
    const layerGhost = ghostedRouteColor(
      new ThreeColor(copperPathLayerColor('In1.Cu', opts.conductorLayers)),
    );
    expect(sRange.baseColor[0]).toBeCloseTo(layerGhost.r, 5);
    disposeCopperPathOverlayMesh(signalMesh);
  });

  it('fill face group excluded from face lookup; hover group retained', async () => {
    const {
      copperPathOverlayPlaneFillFaceStart, isCopperPathPlaneFillFace,
      lookupCopperPathRangeForFace, copperPathOverlayPlaneHopGroups,
    } = await import('../plugins/signals/CopperPathOverlay');
    const poly = planePoly(0, 0, 40, 30);
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ legId: 'plane', segments: [planeSeg(poly)] }),
    ]))!, opts)!;
    const faceStart = copperPathOverlayPlaneFillFaceStart(mesh)!;
    expect(faceStart).toBeGreaterThan(0);
    expect(faceStart).toBe(mesh.geometry.groups[1].start / 3);
    expect(isCopperPathPlaneFillFace(mesh, faceStart)).toBe(true);
    expect(isCopperPathPlaneFillFace(mesh, faceStart - 1)).toBe(false);
    expect(lookupCopperPathRangeForFace(mesh, faceStart)).toBeNull();
    expect(lookupCopperPathRangeForFace(mesh, 0))
      .toEqual({ legId: 'plane', hopIndex: 0 });
    expect(copperPathOverlayPlaneHopGroups(mesh)).toHaveLength(1);
    disposeCopperPathOverlayMesh(mesh);
  });

  it('signal triangulation failure on hidden layer ghosts ribbon', () => {
    const hiddenOpts = {
      ...opts,
      viewerLayers: [
        { id: 'f.cu', name: 'F.Cu', visible: true },
        { id: 'in1.cu', name: 'In1.Cu', visible: false },
        { id: 'b.cu', name: 'B.Cu', visible: true },
      ],
    };
    // Degenerate collinear outer ring: plane-sized metadata passes,
    // triangulation yields no faces -> dashed ribbon fallback.
    const poly = planePoly(0, 0, 40, 30, {
      outer: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }],
    });
    const mesh = buildCopperPathOverlayMesh(
      buildCopperPathOverlayData([{
        id: 'pin', label: '1.8V', colorMode: 'layer', color: '#22d3ee',
        path: path('1.8V', [hop({
          kind: 'pour', viaPour: true, layerName: 'In1.Cu',
          from: { x: 5, y: 5 }, to: { x: 35, y: 25 },
          lengthMm: 36, widthMm: 20, pourPolygon: poly,
        })]),
      }])!,
      hiddenOpts,
    );
    expect(mesh).not.toBeNull();
    const range = copperPathOverlayColorRanges(mesh!)
      .find((r) => r.hopIndex === 0)!;
    expect(range.count).toBeGreaterThan(0);
    const layerGhost = ghostedRouteColor(
      new ThreeColor(copperPathLayerColor('In1.Cu', opts.conductorLayers)),
    );
    expect(range.baseColor[0]).toBeCloseTo(layerGhost.r, 5);
    expect(copperPathOverlayPickSegments(mesh!)
      .some((seg) => seg.hopIndex === 0)).toBe(true);
    disposeCopperPathOverlayMesh(mesh!);
  });

  it('vertex cap enforced at overlay with diagnostic', async () => {
    const { copperPathOverlayPlaneFillDiagnostics } = await import(
      '../plugins/signals/CopperPathOverlay'
    );
    const many = Array.from({ length: 6000 }, (_, i) => {
      const a = (i / 6000) * Math.PI * 2;
      return { x: 20 + Math.cos(a) * 20, y: 15 + Math.sin(a) * 15 };
    });
    const poly = planePoly(0, 0, 40, 30, { outer: many });
    const mesh = buildCopperPathOverlayMesh(buildRouteOverlayData(result([
      leg({ legId: 'big', segments: [planeSeg(poly)] }),
    ]))!, opts)!;
    const range = copperPathOverlayColorRanges(mesh)
      .find((r) => r.hopIndex === 0)!;
    // Fill vertices capped (plus entry/exit ring vertices).
    expect(range.count).toBeLessThanOrEqual(4096 + 200);
    expect(copperPathOverlayPlaneFillDiagnostics(mesh).join(' '))
      .toMatch(/truncated/);
    disposeCopperPathOverlayMesh(mesh);
  });
});
