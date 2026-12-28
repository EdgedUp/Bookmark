import { describe, expect, it } from 'vitest';
import {
  bendStats,
  cameraBounds,
  clientToMmPoint,
  clientToSvgPoint,
  fitCameraToPoints,
  insertBendIntoWaypoints,
  isBeyondDragThreshold,
  mmToSvg,
  nearestRouteSegment,
  niceScaleBar,
  panCameraBySvgDelta,
  pinchCamera,
  projectPointToSegment,
  resolveDragEnd,
  svgToMm,
  zoomCameraAt,
  type RouterCamera,
} from '../plugins/rework/reworkRouterCamera';

describe('reworkRouterCamera', () => {
  it('zoom-to-cursor keeps the anchor mm point invariant on screen (non-square viewport)', () => {
    const vp = { width: 340, height: 200 };
    const cam: RouterCamera = { centerX: 42, centerY: 17, zoom: 3.2 };
    const anchor = { xMm: 55.5, yMm: 8.25 };
    const before = mmToSvg(cam, vp, anchor.xMm, anchor.yMm);
    for (const factor of [1.6, 0.5, 4, 0.1]) {
      const next = zoomCameraAt(cam, anchor, factor);
      const after = mmToSvg(next, vp, anchor.xMm, anchor.yMm);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
      expect(next.zoom).toBeCloseTo(Math.min(80, Math.max(0.05, cam.zoom * factor)), 9);
    }
  });

  it('zoom-to-cursor invariance holds in a narrow/tall viewport and at zoom clamps', () => {
    const vp = { width: 140, height: 420 };
    const cam: RouterCamera = { centerX: -10, centerY: 90, zoom: 60 };
    const anchor = { xMm: -9, yMm: 88 };
    const before = mmToSvg(cam, vp, anchor.xMm, anchor.yMm);
    const clamped = zoomCameraAt(cam, anchor, 10); // clamps to 80
    expect(clamped.zoom).toBe(80);
    const after = mmToSvg(clamped, vp, anchor.xMm, anchor.yMm);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('letterbox mapping: wide container centres the viewBox with side bars', () => {
    const vp = { width: 340, height: 200 };
    // Container 680x200: uni = min(2, 1) = 1, side bars of 170px each.
    const rect = { left: 100, top: 50, width: 680, height: 200 };
    expect(clientToSvgPoint(100 + 170, 50, rect, vp)).toMatchObject({ x: 0, y: 0, uni: 1 });
    expect(clientToSvgPoint(100 + 170 + 340, 50 + 200, rect, vp)).toMatchObject({ x: 340, y: 200 });
    // A click in the letterbox bar maps outside the viewBox, not clamped.
    expect(clientToSvgPoint(100, 150, rect, vp).x).toBe(-170);
  });

  it('letterbox mapping: narrow container centres with top/bottom bars and round-trips mm', () => {
    const vp = { width: 340, height: 200 };
    // Container 170x400: uni = min(0.5, 2) = 0.5, drawn 170x100, bars 150px.
    const rect = { left: 0, top: 0, width: 170, height: 400 };
    expect(clientToSvgPoint(0, 150, rect, vp)).toMatchObject({ x: 0, y: 0, uni: 0.5 });
    expect(clientToSvgPoint(170, 250, rect, vp)).toMatchObject({ x: 340, y: 200 });
    const cam: RouterCamera = { centerX: 30, centerY: 20, zoom: 4 };
    // ViewBox centre (170,100) is at client (85, 200) and is the camera centre.
    const mm = clientToMmPoint(cam, vp, 85, 200, rect);
    expect(mm.xMm).toBeCloseTo(30, 9);
    expect(mm.yMm).toBeCloseTo(20, 9);
    // svgToMm/mmToSvg round-trip including the y flip.
    const svg = mmToSvg(cam, vp, 35, 15);
    expect(svgToMm(cam, vp, svg.x, svg.y)).toEqual({ xMm: 35, yMm: 15 });
    expect(mmToSvg(cam, vp, 30, 25).y).toBeLessThan(vp.height / 2); // +Y mm is up
  });

  it('pan moves content with the pointer and fit centres the point set', () => {
    const cam: RouterCamera = { centerX: 10, centerY: 10, zoom: 2 };
    const panned = panCameraBySvgDelta(cam, 20, -10);
    expect(panned.centerX).toBe(0); // dragged right 20 units @2/mm -> centre -10mm
    expect(panned.centerY).toBe(5); // dragged up 10 units -> centre -5mm
    const vp = { width: 340, height: 200 };
    const fit = fitCameraToPoints([{ xMm: 0, yMm: 0 }, { xMm: 100, yMm: 40 }], vp, 20);
    expect(fit.centerX).toBe(50);
    expect(fit.centerY).toBe(20);
    expect(fit.zoom).toBeCloseTo(3, 9); // min(300/100, 160/40)
    const b = cameraBounds(fit, vp);
    expect(b.minX).toBeLessThan(0);
    expect(b.maxX).toBeGreaterThan(100);
    // Degenerate single point still yields a finite camera.
    const single = fitCameraToPoints([{ xMm: 5, yMm: 5 }], vp);
    expect(Number.isFinite(single.zoom)).toBe(true);
    expect(single.centerX).toBe(5);
  });

  it('pinch zooms about the start anchor and tracks the moving midpoint', () => {
    const vp = { width: 340, height: 200 };
    const start: RouterCamera = { centerX: 30, centerY: 20, zoom: 2 };
    const anchor = svgToMm(start, vp, 200, 80); // mm under fingers at start
    const next = pinchCamera(start, anchor, { x: 230, y: 60 }, vp, 2);
    expect(next.zoom).toBe(4);
    const pos = mmToSvg(next, vp, anchor.xMm, anchor.yMm);
    expect(pos.x).toBeCloseTo(230, 9);
    expect(pos.y).toBeCloseTo(60, 9);
  });

  it('right-click vs right-drag threshold: <=4px is a click, >4px is a drag', () => {
    const start = { x: 100, y: 100 };
    expect(isBeyondDragThreshold(start, { x: 100, y: 100 })).toBe(false);
    expect(isBeyondDragThreshold(start, { x: 103, y: 102 })).toBe(false); // ~3.6px
    expect(isBeyondDragThreshold(start, { x: 104, y: 100 })).toBe(false); // exactly 4
    expect(isBeyondDragThreshold(start, { x: 105, y: 100 })).toBe(true);
    expect(isBeyondDragThreshold(start, { x: 103, y: 104 })).toBe(true); // 5px diagonal
  });

  it('segment projection clamps to endpoints and nearest segment picks the closest leg', () => {
    const proj = projectPointToSegment({ xMm: 5, yMm: 3 }, { xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 });
    expect(proj.point).toEqual({ xMm: 5, yMm: 0 });
    expect(proj.t).toBe(0.5);
    expect(proj.distanceMm).toBe(3);
    const clamped = projectPointToSegment({ xMm: -4, yMm: 0 }, { xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 });
    expect(clamped.t).toBe(0);
    expect(clamped.point).toEqual({ xMm: 0, yMm: 0 });
    const route = [{ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 10, yMm: 10 }];
    const near = nearestRouteSegment(route, { xMm: 12, yMm: 6 });
    expect(near?.segmentIndex).toBe(1);
    expect(near?.point).toEqual({ xMm: 10, yMm: 6 });
    expect(near?.midpoint).toEqual({ xMm: 10, yMm: 5 });
  });

  it('insert bend preserves route order on first/middle/last segments', () => {
    const route = [
      { xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 10, yMm: 10 }, { xMm: 20, yMm: 10 },
    ];
    const first = insertBendIntoWaypoints(route, null, 0, { xMm: 5, yMm: 0 });
    expect(first.insertedIndex).toBe(0);
    expect(first.waypoints.map((p) => p.xMm)).toEqual([5, 10, 10]);
    const mid = insertBendIntoWaypoints(route, null, 1, { xMm: 10, yMm: 5 });
    expect(mid.insertedIndex).toBe(1);
    expect(mid.waypoints).toEqual([
      { xMm: 10, yMm: 0 }, { xMm: 10, yMm: 5 }, { xMm: 10, yMm: 10 },
    ]);
    const last = insertBendIntoWaypoints(route, null, 2, { xMm: 15, yMm: 10 });
    expect(last.insertedIndex).toBe(2);
    expect(last.waypoints.map((p) => p.xMm)).toEqual([10, 10, 15]);
  });

  it('insert bend excludes the via point and materialises synthetic corners', () => {
    // Through-board: route [A, via, wp, B], viaIndex=1.
    const viaRoute = [
      { xMm: 0, yMm: 0 }, { xMm: 4, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 20, yMm: 0 },
    ];
    const beforeWp = insertBendIntoWaypoints(viaRoute, 1, 1, { xMm: 7, yMm: 0 });
    expect(beforeWp.waypoints).toEqual([{ xMm: 7, yMm: 0 }, { xMm: 10, yMm: 0 }]);
    const afterWp = insertBendIntoWaypoints(viaRoute, 1, 2, { xMm: 15, yMm: 0 });
    expect(afterWp.waypoints).toEqual([{ xMm: 10, yMm: 0 }, { xMm: 15, yMm: 0 }]);
    // No waypoints yet: orthogonal synthetic corners become real bends.
    const synthetic = [
      { xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 10, yMm: 10 }, { xMm: 20, yMm: 10 },
    ];
    const grown = insertBendIntoWaypoints(synthetic, null, 0, { xMm: 5, yMm: 2 });
    expect(grown.waypoints).toHaveLength(3);
    expect(grown.waypoints[0]).toEqual({ xMm: 5, yMm: 2 });
    // Duplicate of an existing bend does not insert.
    const dup = insertBendIntoWaypoints(synthetic, null, 1, { xMm: 10, yMm: 0 });
    expect(dup.inserted).toBe(false);
    expect(dup.insertedIndex).toBe(0);
  });

  it('Esc-cancelled drag restores the original and commits nothing; release commits once', () => {
    const original = { xMm: 10, yMm: 10 };
    const preview = { xMm: 14, yMm: 6 };
    expect(resolveDragEnd(original, preview, true)).toEqual({ commit: null, restored: original });
    expect(resolveDragEnd(original, null, false)).toEqual({ commit: null, restored: original });
    expect(resolveDragEnd(original, preview, false)).toEqual({ commit: preview, restored: original });
  });

  it('bend stats and scale bar pick sensible values', () => {
    const stats = bendStats({ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }, { xMm: 10, yMm: 10 });
    expect(stats.prevLengthMm).toBe(10);
    expect(stats.nextLengthMm).toBe(10);
    expect(stats.angleDeg).toBeCloseTo(90, 9);
    expect(stats.inHeadingDeg).toBeCloseTo(0, 9);
    expect(stats.outHeadingDeg).toBeCloseTo(90, 9);
    expect(niceScaleBar(6.4)).toEqual({ mm: 10, px: 64 });
    expect(niceScaleBar(0.64).mm).toBe(100);
    expect(niceScaleBar(64).mm).toBe(1);
  });
});
