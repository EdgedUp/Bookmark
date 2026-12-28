import { describe, expect, it } from 'vitest';
import { Color as ThreeColor } from 'three';
import {
  applyCopperPathOverlayDepthMode,
  applyCopperPathOverlayHover,
  buildCopperPathBoardOccluder,
  buildCopperPathOverlayData,
  buildCopperPathOverlayMesh,
  copperPathLayerColor,
  COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
  buildRouteOverlayData,
  buildRouteOverlayPlaceholderData,
  copperPathOverlayGeometryLegs,
  EMPTY_LEGS,
  EMPTY_ROUTE_LEGS,
  ROUTE_OVERLAY_FALLBACK_COLOR,
  ROUTE_OVERLAY_WARNING_COLOR,
} from '../plugins/signals/CopperPathOverlay';
import type { CopperPathHop, PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import type {
  RouteOverlayLeg, RouteOverlayResult, RouteOverlaySegment,
} from '../plugins/connectivity/routeOverlayBuilder';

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
