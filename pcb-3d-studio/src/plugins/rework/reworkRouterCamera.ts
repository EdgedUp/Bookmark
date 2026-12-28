import type { ReworkPoint2D } from './reworkData';

/**
 * Pure camera / geometry helpers for the manual 2D rework router.
 *
 * The router camera is explicit state — {centerX, centerY, zoom} in board mm
 * plus SVG units-per-mm — never derived from the active wire's waypoints, so
 * dragging a bend cannot rescale the canvas. All mapping helpers are pure so
 * zoom-to-cursor invariance, letterbox mapping, segment insertion order and
 * drag-cancel behaviour can be unit tested without a DOM.
 */
export interface RouterCamera {
  centerX: number;
  centerY: number;
  /** SVG viewBox units per board mm. */
  zoom: number;
}

export interface RouterViewport {
  width: number;
  height: number;
}

export const ROUTER_MIN_ZOOM = 0.05;
export const ROUTER_MAX_ZOOM = 80;
/** Pointer travel (client px) before a press becomes a drag/pan. */
export const ROUTER_DRAG_THRESHOLD_PX = 4;

export function clampRouterZoom(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1;
  return Math.min(ROUTER_MAX_ZOOM, Math.max(ROUTER_MIN_ZOOM, zoom));
}

export function cameraBounds(camera: RouterCamera, vp: RouterViewport) {
  const halfX = vp.width / 2 / camera.zoom;
  const halfY = vp.height / 2 / camera.zoom;
  return {
    minX: camera.centerX - halfX,
    minY: camera.centerY - halfY,
    maxX: camera.centerX + halfX,
    maxY: camera.centerY + halfY,
  };
}

/** Board mm -> SVG viewBox units (y flipped: board +Y is up). */
export function mmToSvg(camera: RouterCamera, vp: RouterViewport, xMm: number, yMm: number) {
  return {
    x: vp.width / 2 + (xMm - camera.centerX) * camera.zoom,
    y: vp.height / 2 - (yMm - camera.centerY) * camera.zoom,
  };
}

export function svgToMm(camera: RouterCamera, vp: RouterViewport, x: number, y: number): ReworkPoint2D {
  return {
    xMm: camera.centerX + (x - vp.width / 2) / camera.zoom,
    yMm: camera.centerY - (y - vp.height / 2) / camera.zoom,
  };
}

/**
 * Client (CSS px) -> SVG viewBox units under the default SVG
 * preserveAspectRatio="xMidYMid meet" letterboxing: the viewBox is scaled by
 * min(rectW/vpW, rectH/vpH) and centred, leaving bars on the long axis.
 * Works for non-square / narrow containers where the rendered aspect differs
 * from the viewBox aspect.
 */
export function clientToSvgPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  vp: RouterViewport,
) {
  const uni = Math.min(rect.width / vp.width, rect.height / vp.height) || 1;
  const padL = (rect.width - vp.width * uni) / 2;
  const padT = (rect.height - vp.height * uni) / 2;
  return {
    x: (clientX - rect.left - padL) / uni,
    y: (clientY - rect.top - padT) / uni,
    /** CSS px per SVG unit (letterbox scale). */
    uni,
  };
}

export function clientToMmPoint(
  camera: RouterCamera,
  vp: RouterViewport,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): ReworkPoint2D {
  const svg = clientToSvgPoint(clientX, clientY, rect, vp);
  return svgToMm(camera, vp, svg.x, svg.y);
}

/**
 * Zoom by `factor` keeping `anchorMm` fixed on screen: the anchor's SVG
 * position is invariant, i.e. (anchor - center') * zoom' = (anchor - center)
 * * zoom on both axes (the y flip cancels because it applies to both sides).
 */
export function zoomCameraAt(camera: RouterCamera, anchorMm: ReworkPoint2D, factor: number): RouterCamera {
  const zoom = clampRouterZoom(camera.zoom * factor);
  const ratio = camera.zoom / zoom;
  return {
    centerX: anchorMm.xMm - (anchorMm.xMm - camera.centerX) * ratio,
    centerY: anchorMm.yMm - (anchorMm.yMm - camera.centerY) * ratio,
    zoom,
  };
}

/**
 * Pan so the content follows a pointer dragged by (dxSvg, dySvg) SVG units:
 * dragging right/down moves the view centre left/up in board mm.
 */
export function panCameraBySvgDelta(camera: RouterCamera, dxSvg: number, dySvg: number): RouterCamera {
  return {
    centerX: camera.centerX - dxSvg / camera.zoom,
    centerY: camera.centerY + dySvg / camera.zoom,
    zoom: camera.zoom,
  };
}

/**
 * Two-finger pinch: zoom by `factor` about the mm point that was under the
 * fingers at gesture start, while that point tracks the current finger
 * midpoint (svgMid), giving simultaneous pinch-zoom and two-finger pan.
 */
export function pinchCamera(
  startCamera: RouterCamera,
  anchorMm: ReworkPoint2D,
  svgMid: { x: number; y: number },
  vp: RouterViewport,
  factor: number,
): RouterCamera {
  const zoom = clampRouterZoom(startCamera.zoom * factor);
  return {
    centerX: anchorMm.xMm - (svgMid.x - vp.width / 2) / zoom,
    centerY: anchorMm.yMm + (svgMid.y - vp.height / 2) / zoom,
    zoom,
  };
}

/** Fit a set of board-mm points into the viewport with padding (SVG units). */
export function fitCameraToPoints(
  points: readonly ReworkPoint2D[],
  vp: RouterViewport,
  padPx = 18,
): RouterCamera {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (!Number.isFinite(p.xMm) || !Number.isFinite(p.yMm)) continue;
    if (p.xMm < minX) minX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm > maxY) maxY = p.yMm;
  }
  if (!Number.isFinite(minX)) return { centerX: 30, centerY: 20, zoom: clampRouterZoom(vp.width / 60) };
  const spanX = Math.max(4, maxX - minX);
  const spanY = Math.max(4, maxY - minY);
  const zoom = clampRouterZoom(
    Math.min((vp.width - padPx * 2) / spanX, (vp.height - padPx * 2) / spanY),
  );
  return { centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2, zoom };
}

/** True once pointer travel exceeds the click-vs-drag threshold. */
export function isBeyondDragThreshold(
  start: { x: number; y: number },
  current: { x: number; y: number },
  thresholdPx: number = ROUTER_DRAG_THRESHOLD_PX,
): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) > thresholdPx;
}

export interface SegmentProjection {
  point: ReworkPoint2D;
  /** 0..1 along a->b. */
  t: number;
  distanceMm: number;
}

export function projectPointToSegment(
  pt: ReworkPoint2D,
  a: ReworkPoint2D,
  b: ReworkPoint2D,
): SegmentProjection {
  const dx = b.xMm - a.xMm;
  const dy = b.yMm - a.yMm;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.min(1, Math.max(0, ((pt.xMm - a.xMm) * dx + (pt.yMm - a.yMm) * dy) / lenSq));
  const point = { xMm: a.xMm + dx * t, yMm: a.yMm + dy * t };
  return { point, t, distanceMm: Math.hypot(pt.xMm - point.xMm, pt.yMm - point.yMm) };
}

export interface NearestSegment extends SegmentProjection {
  segmentIndex: number;
  midpoint: ReworkPoint2D;
}

export function nearestRouteSegment(
  routePoints: readonly ReworkPoint2D[],
  pt: ReworkPoint2D,
): NearestSegment | null {
  let best: NearestSegment | null = null;
  for (let i = 0; i < routePoints.length - 1; i++) {
    const proj = projectPointToSegment(pt, routePoints[i], routePoints[i + 1]);
    if (!best || proj.distanceMm < best.distanceMm) {
      best = {
        ...proj,
        segmentIndex: i,
        midpoint: {
          xMm: (routePoints[i].xMm + routePoints[i + 1].xMm) / 2,
          yMm: (routePoints[i].yMm + routePoints[i + 1].yMm) / 2,
        },
      };
    }
  }
  return best;
}

/**
 * Interior route points that are editable bends. The through-board via point
 * (viaIndex) is owned by transitionViaPt, not the waypoint list. When a mod
 * has no waypoints yet, synthetic manhattan/orthogonal corners appear here so
 * inserting a first bend materialises them and preserves the routed shape.
 */
export function editableInteriorPoints(
  routePoints: readonly ReworkPoint2D[],
  viaIndex: number | null,
): ReworkPoint2D[] {
  const out: ReworkPoint2D[] = [];
  for (let i = 1; i < routePoints.length - 1; i++) {
    if (i === viaIndex) continue;
    out.push({ xMm: routePoints[i].xMm, yMm: routePoints[i].yMm });
  }
  return out;
}

export interface InsertBendResult {
  waypoints: ReworkPoint2D[];
  insertedIndex: number;
  /** False when the point duplicates an existing bend (no commit needed). */
  inserted: boolean;
}

/**
 * Insert a bend on route segment `segmentIndex` at `point`, preserving route
 * order: the new waypoint lands after every editable interior point at or
 * before that segment's start, and before all later bends.
 */
export function insertBendIntoWaypoints(
  routePoints: readonly ReworkPoint2D[],
  viaIndex: number | null,
  segmentIndex: number,
  point: ReworkPoint2D,
): InsertBendResult {
  const editable = editableInteriorPoints(routePoints, viaIndex);
  const dupIdx = editable.findIndex((p) => Math.hypot(p.xMm - point.xMm, p.yMm - point.yMm) < 0.01);
  if (dupIdx >= 0) return { waypoints: editable, insertedIndex: dupIdx, inserted: false };
  let insertAt = 0;
  for (let i = 1; i <= segmentIndex && i < routePoints.length - 1; i++) {
    if (i !== viaIndex) insertAt++;
  }
  const waypoints = [...editable];
  waypoints.splice(insertAt, 0, { xMm: point.xMm, yMm: point.yMm });
  return { waypoints, insertedIndex: insertAt, inserted: true };
}

export interface BendStats {
  prevLengthMm: number;
  nextLengthMm: number;
  /** Interior angle at the bend, degrees (180 = straight). */
  angleDeg: number;
  /** Direction of travel into / out of the bend, degrees from +X axis. */
  inHeadingDeg: number;
  outHeadingDeg: number;
}

export function bendStats(prev: ReworkPoint2D, pt: ReworkPoint2D, next: ReworkPoint2D): BendStats {
  const ax = prev.xMm - pt.xMm;
  const ay = prev.yMm - pt.yMm;
  const bx = next.xMm - pt.xMm;
  const by = next.yMm - pt.yMm;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  const cos = la === 0 || lb === 0 ? 1 : Math.min(1, Math.max(-1, (ax * bx + ay * by) / (la * lb)));
  const heading = (dx: number, dy: number) => (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    prevLengthMm: la,
    nextLengthMm: lb,
    angleDeg: (Math.acos(cos) * 180) / Math.PI,
    inHeadingDeg: heading(pt.xMm - prev.xMm, pt.yMm - prev.yMm),
    outHeadingDeg: heading(next.xMm - pt.xMm, next.yMm - pt.yMm),
  };
}

/** Pick a round scale-bar length (mm) whose on-screen width is near targetPx. */
export function niceScaleBar(zoom: number, targetPx = 64): { mm: number; px: number } {
  const steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
  let best = steps[0];
  for (const s of steps) {
    if (Math.abs(s * zoom - targetPx) < Math.abs(best * zoom - targetPx)) best = s;
  }
  return { mm: best, px: best * zoom };
}

/**
 * Drag-session resolution: a cancelled drag (Esc / pointercancel / pinch
 * takeover) restores the original point and commits nothing; a released drag
 * commits the preview point exactly once.
 */
export function resolveDragEnd(
  original: ReworkPoint2D,
  preview: ReworkPoint2D | null,
  cancelled: boolean,
): { commit: ReworkPoint2D | null; restored: ReworkPoint2D } {
  if (cancelled || !preview) return { commit: null, restored: original };
  return { commit: preview, restored: original };
}
