/**
 * Standard camera navigation over the vendored viewer's public camera API.
 *
 * Controls (no inertia, no damping, zero motion after release):
 * left-drag is a quaternion trackball: the camera offset and its up
 * vector rotate together around the current screen axes, with no polar
 * clamp, no fixed world-up lookAt, and no flip or forced upright pose
 * at either pole. Right/middle-drag (or Shift+left-drag) pans in screen
 * space, wheel zooms toward the cursor, one finger trackballs and two
 * fingers pinch-zoom/pan on touch. The pose is applied synchronously
 * from the pointer position on every move, so tracking is 1:1 and the
 * camera stops the instant the pointer stops.
 *
 * Why intercept everything in the capture phase: the vendored viewer runs
 * three.js OrbitControls with damping enabled on its canvas. The previous
 * implementation let OrbitControls see the first few pixels of a drag
 * (accumulating damped spherical delta), then took over and swallowed
 * pointerup in capture — so OrbitControls never left its drag state and
 * kept rotating on plain hover after release, while its damping residue
 * fought the re-asserted pose. That was the post-release glitch. Now
 * OrbitControls never receives pointer/wheel input at all: every drag
 * event is stopped in capture before it reaches the canvas, and a plain
 * click is forwarded to the viewer as a synthetic press/release via
 * `host.pickAt` so picking/selection still works. Hover (no buttons)
 * passes through untouched.
 *
 * Pure math is exported for unit tests.
 */

export type Vec3 = [number, number, number];

/**
 * Vertical FOV (degrees) of the vendored board viewer camera. Single
 * source of truth for every pose/overlay computation that must match
 * the viewer's projection (pan/zoom math, island zoom framing, and
 * the camera-locked overlay canvases); do not hardcode 35 elsewhere.
 */
export const VIEWER_CAMERA_FOV_DEG = 35;

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  /**
   * Screen-up direction. Optional only for legacy/canonical poses;
   * trackball poses always carry it so orientation survives poles,
   * roll, overlays, capture/restore, and pan/zoom.
   */
  up?: Vec3;
}

export const WORLD_UP: Vec3 = [0, 1, 0];

export interface BoardBoundsLike {
  min: Vec3;
  max: Vec3;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: Vec3): Vec3 => {
  const len = length(a) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
};

export type Quaternion = [number, number, number, number];

export function quaternionFromAxisAngle(axis: Vec3, radians: number): Quaternion {
  const n = normalize(axis);
  const half = radians / 2;
  const s = Math.sin(half);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(half)];
}

export function multiplyQuaternions(a: Quaternion, b: Quaternion): Quaternion {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  const q: Quaternion = [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
  const len = Math.hypot(...q) || 1;
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function rotateVectorByQuaternion(v: Vec3, q: Quaternion): Vec3 {
  const [x, y, z, w] = q;
  const qv: Vec3 = [x, y, z];
  const uv = cross(qv, v);
  const uuv = cross(qv, uv);
  return add(v, add(scale(uv, 2 * w), scale(uuv, 2)));
}

export interface SphericalOrbit {
  azimuth: number;
  /** Unwrapped: may go below 0 or above π when rotating over the poles. */
  polar: number;
  distance: number;
}

export function orbitFromPose(pose: CameraPose): SphericalOrbit {
  const offset = sub(pose.position, pose.target);
  const distance = Math.max(length(offset), 1e-9);
  return {
    azimuth: Math.atan2(offset[0], offset[2]),
    polar: Math.acos(Math.min(1, Math.max(-1, offset[1] / distance))),
    distance,
  };
}

export function poseFromOrbit(target: Vec3, orbit: SphericalOrbit): CameraPose {
  const sinPolar = Math.sin(orbit.polar);
  const cosPolar = Math.cos(orbit.polar);
  const offset: Vec3 = [
    orbit.distance * sinPolar * Math.sin(orbit.azimuth),
    orbit.distance * cosPolar,
    orbit.distance * sinPolar * Math.cos(orbit.azimuth),
  ];
  // Continuous screen-up for this spherical path, including exact poles:
  // top -> -Z, side -> +Y, bottom -> +Z for azimuth 0.
  const up = normalize([
    -cosPolar * Math.sin(orbit.azimuth),
    sinPolar,
    -cosPolar * Math.cos(orbit.azimuth),
  ]);
  return { position: add(target, offset), target: [...target] as Vec3, up };
}

/** Rotate by pixel deltas; polar is intentionally unclamped. */
export function rotateOrbit(
  pose: CameraPose,
  dxPx: number,
  dyPx: number,
  viewportHeightPx: number,
  startOrbit?: SphericalOrbit,
): { pose: CameraPose; orbit: SphericalOrbit } {
  const orbit = startOrbit ?? orbitFromPose(pose);
  const speed = (2 * Math.PI) / Math.max(viewportHeightPx, 1);
  const next: SphericalOrbit = {
    azimuth: orbit.azimuth - dxPx * speed,
    polar: orbit.polar - dyPx * speed,
    distance: orbit.distance,
  };
  return { pose: poseFromOrbit(pose.target, next), orbit: next };
}

export function cameraBasis(pose: CameraPose): { forward: Vec3; right: Vec3; up: Vec3 } {
  const forward = normalize(sub(pose.target, pose.position));
  const hint = pose.up && pose.up.every(Number.isFinite) && length(pose.up) > 1e-9
    ? normalize(pose.up)
    : WORLD_UP;
  let right = cross(forward, hint);
  if (length(right) < 1e-6) {
    // Legacy pose exactly on a pole with no usable up: pick the world
    // axis least aligned with forward. Trackball poses carry a real
    // up and never need this fallback during a drag.
    const fallback: Vec3 = Math.abs(forward[1]) < 0.9 ? WORLD_UP : [0, 0, -1];
    right = cross(forward, fallback);
  }
  right = normalize(right);
  const up = normalize(cross(right, forward));
  return { forward, right, up };
}

/**
 * Quaternion trackball rotation from a drag-start pose.
 *
 * Horizontal travel rotates around the start screen-up axis and
 * vertical travel around the start screen-right axis. The combined
 * quaternion rotates both the target offset and screen-up, so the
 * camera can pitch/roll through either pole and continue indefinitely
 * without a clamp, lookAt flip, or forced upright correction. Using
 * total travel from the drag start (not accumulated increments) makes
 * returning the pointer to its start restore the exact start pose.
 */
export function rotateTrackball(
  pose: CameraPose,
  dxPx: number,
  dyPx: number,
  viewportHeightPx: number,
): CameraPose {
  const { right, up } = cameraBasis(pose);
  const speed = (2 * Math.PI) / Math.max(viewportHeightPx, 1);
  const q = multiplyQuaternions(
    quaternionFromAxisAngle(up, -dxPx * speed),
    quaternionFromAxisAngle(right, dyPx * speed),
  );
  const offset = rotateVectorByQuaternion(sub(pose.position, pose.target), q);
  return {
    position: add(pose.target, offset),
    target: [...pose.target] as Vec3,
    up: normalize(rotateVectorByQuaternion(up, q)),
  };
}

export function boardDiagonal(bounds: BoardBoundsLike | null): number {
  if (!bounds) return 0.2;
  return Math.max(length(sub(bounds.max, bounds.min)), 1e-4);
}

export function clampTargetToBoard(target: Vec3, bounds: BoardBoundsLike | null): Vec3 {
  if (!bounds) return target;
  const diag = boardDiagonal(bounds);
  const margin = diag * 0.75;
  return [
    Math.min(bounds.max[0] + margin, Math.max(bounds.min[0] - margin, target[0])),
    Math.min(bounds.max[1] + diag * 0.5, Math.max(bounds.min[1] - diag * 0.5, target[1])),
    Math.min(bounds.max[2] + margin, Math.max(bounds.min[2] - margin, target[2])),
  ];
}

/** Screen-space pan: drag right moves the board right, at any polar angle. */
export function panPose(
  pose: CameraPose,
  dxPx: number,
  dyPx: number,
  viewportHeightPx: number,
  bounds: BoardBoundsLike | null,
  fovDeg = VIEWER_CAMERA_FOV_DEG,
): CameraPose {
  const { right, up } = cameraBasis(pose);
  const distance = Math.max(length(sub(pose.position, pose.target)), 1e-9);
  const worldPerPx = (2 * distance * Math.tan((fovDeg * Math.PI) / 360)) /
    Math.max(viewportHeightPx, 1);
  const shift = add(scale(right, -dxPx * worldPerPx), scale(up, dyPx * worldPerPx));
  const target = clampTargetToBoard(add(pose.target, shift), bounds);
  const applied = sub(target, pose.target);
  return { position: add(pose.position, applied), target, up: [...up] as Vec3 };
}

/**
 * Zoom toward the cursor: dolly along the cursor ray so the board point
 * under the cursor stays under the cursor. `ndc` is [-1,1] cursor position.
 */
export function zoomPose(
  pose: CameraPose,
  factor: number,
  ndc: { x: number; y: number },
  bounds: BoardBoundsLike | null,
  aspect = 1.6,
  fovDeg = VIEWER_CAMERA_FOV_DEG,
): CameraPose {
  const diag = boardDiagonal(bounds);
  const minDistance = diag / 500;
  const maxDistance = diag * 30;
  const offset = sub(pose.position, pose.target);
  const distance = Math.max(length(offset), 1e-9);
  const nextDistance = Math.min(maxDistance, Math.max(minDistance, distance * factor));
  const appliedFactor = nextDistance / distance;
  const { forward, right, up } = cameraBasis(pose);
  const tanY = Math.tan((fovDeg * Math.PI) / 360);
  const ray = normalize(add(
    add(forward, scale(right, ndc.x * tanY * aspect)),
    scale(up, ndc.y * tanY),
  ));
  // Point on the cursor ray at target depth; move both camera and target
  // toward it by the zoom fraction so it remains under the cursor.
  const depth = dot(sub(pose.target, pose.position), forward);
  const cursorPoint = add(pose.position, scale(ray, depth / Math.max(dot(ray, forward), 1e-6)));
  const pull = 1 - appliedFactor;
  const target = clampTargetToBoard(add(pose.target, scale(sub(cursorPoint, pose.target), pull)), bounds);
  const position = add(target, scale(offset, appliedFactor));
  return { position, target, up: [...up] as Vec3 };
}

/** True roll around the view axis; position and target do not move. */
export function rollPose(pose: CameraPose, radians: number): CameraPose {
  const { forward, up } = cameraBasis(pose);
  const q = quaternionFromAxisAngle(forward, radians);
  return {
    position: [...pose.position] as Vec3,
    target: [...pose.target] as Vec3,
    up: normalize(rotateVectorByQuaternion(up, q)),
  };
}

/**
 * Camera pose framing a board-space bbox (mm, IPC coordinates: x right,
 * y up on the board, world z = -y). Used for click-to-zoom on a copper
 * island. `boardYCenterM` is the world Y of the board mid-plane;
 * `sideSign` +1 approaches from above (top), -1 from below (bottom),
 * matching the DRC-violation zoom. Distance fits the bbox diagonal at
 * the viewer's FOV (VIEWER_CAMERA_FOV_DEG) with margin, with a floor so a single pad does
 * not fill the screen. Returns null for a non-finite bbox.
 */
export function poseForBoardBboxMm(
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number },
  boardYCenterM: number,
  sideSign: 1 | -1 = 1,
  fovDeg = VIEWER_CAMERA_FOV_DEG,
): CameraPose | null {
  const { minX, minY, maxX, maxY } = bboxMm;
  if (![minX, minY, maxX, maxY, boardYCenterM].every(Number.isFinite)) return null;
  const cx = (minX + maxX) / 2000;
  const cz = -(minY + maxY) / 2000;
  const spanM = Math.hypot(Math.abs(maxX - minX), Math.abs(maxY - minY)) / 1000;
  const fitM = (spanM / 2 / Math.tan((fovDeg * Math.PI) / 360)) * 1.15;
  const dist = Math.max(0.018, fitM);
  return {
    target: [cx, boardYCenterM, cz],
    position: [cx, boardYCenterM + sideSign * dist, cz + sideSign * dist * 0.18],
  };
}

export interface ViewerCameraLike {
  getCameraState(): { position: Vec3; target: Vec3; up?: Vec3 } | null;
  setCameraState(state: CameraPose, animate?: boolean): void;
  getOverlayCamera?: () => {
    up: { x: number; y: number; z: number; set(x: number, y: number, z: number): void };
  } | null;
}

/**
 * Read the full pose including live screen-up. The vendored
 * getCameraState() currently returns position/target only, while
 * getOverlayCamera() exposes the live PerspectiveCamera; reading its
 * up here is what lets the app ship trackball orientation without a
 * binary vendor repack. If a future vendor build returns up itself,
 * that value wins.
 */
export function readViewerCameraPose(
  viewer: ViewerCameraLike | null | undefined,
): CameraPose | null {
  const pose = viewer?.getCameraState();
  if (!pose) return null;
  if (pose.up?.every(Number.isFinite) && length(pose.up) > 1e-9) {
    return {
      position: [...pose.position] as Vec3,
      target: [...pose.target] as Vec3,
      up: normalize(pose.up),
    };
  }
  const liveUp = viewer?.getOverlayCamera?.()?.up;
  const up: Vec3 = liveUp && [liveUp.x, liveUp.y, liveUp.z].every(Number.isFinite) &&
      Math.hypot(liveUp.x, liveUp.y, liveUp.z) > 1e-9
    ? normalize([liveUp.x, liveUp.y, liveUp.z])
    : [...WORLD_UP] as Vec3;
  return {
    position: [...pose.position] as Vec3,
    target: [...pose.target] as Vec3,
    up,
  };
}

/**
 * Apply a pose and its screen-up. Up is written to the live camera
 * before setCameraState(), whose OrbitControls.update() lookAt then
 * uses that up instead of flipping at a pole. Poses without up
 * preserve the live screen-up, so animated focus flights do not snap
 * roll; canonical/reset/share poses carry explicit up when intended.
 */
export function applyViewerCameraPose(
  viewer: ViewerCameraLike | null | undefined,
  pose: CameraPose,
  animate = false,
): void {
  if (!viewer) return;
  const live = viewer.getOverlayCamera?.()?.up;
  const up = pose.up?.every(Number.isFinite) && length(pose.up) > 1e-9
    ? normalize(pose.up)
    : live && [live.x, live.y, live.z].every(Number.isFinite) &&
        Math.hypot(live.x, live.y, live.z) > 1e-9
      ? normalize([live.x, live.y, live.z])
      : WORLD_UP;
  live?.set(up[0], up[1], up[2]);
  viewer.setCameraState({ ...pose, up: [...up] as Vec3 }, animate);
}

/** Restore canonical world-up before frame/focus/setView/reset. */
export function resetViewerCameraUp(
  viewer: Pick<ViewerCameraLike, 'getOverlayCamera'> | null | undefined,
): void {
  viewer?.getOverlayCamera?.()?.up.set(WORLD_UP[0], WORLD_UP[1], WORLD_UP[2]);
}

export interface CameraNavigationHost {
  getPose(): CameraPose | null;
  setPose(pose: CameraPose): void;
  getBounds(): BoardBoundsLike | null;
  /** Home/reset view (frame board). */
  resetView(): void;
  isLoaded(): boolean;
  /**
   * Forward a plain click (press+release with minimal travel) to the
   * viewer's picker. Called on pointerup after restoring the pre-click
   * pose, so selection happens exactly where the user clicked.
   */
  pickAt?(clientX: number, clientY: number, pointerId: number, pointerType: string): void;
  /**
   * Reverse-pick intercept for overlay geometry (copper path / route):
   * offered a stationary primary click (max travel and release offset
   * both < 5px) after the pre-click pose is restored, before the
   * viewer's own pick. Return true when the overlay consumed the
   * click (viewer pick suppressed; drag state and pointer capture
   * are already released by then, so nothing dangles). Return false
   * on a miss and the click proceeds exactly as before. Orbit drags
   * (>= 5px), pans, right/middle clicks and UI-control targets never
   * reach this hook.
   */
  interceptPick?(clientX: number, clientY: number): boolean;
  /** Right-click (press+release, minimal travel; right-drag still pans). */
  onContextPick?(clientX: number, clientY: number, pointerId: number, pointerType: string): void;
}

export interface CameraNavigationOptions {
  /** Max pointer travel (px) that still counts as a click for picking. */
  clickSlopPx?: number;
}

/** Marker set on synthetic pick events so capture handlers ignore them. */
export const SYNTHETIC_PICK_EVENT = '__pcbSyntheticPick';

interface DragState {
  pointerId: number;
  pointerType: string;
  button: number;
  mode: 'rotate' | 'pan';
  startX: number;
  startY: number;
  startPose: CameraPose;
  movedPx: number;
}

/**
 * Attach capture-phase navigation to a viewport container element.
 * Returns a detach function.
 */
export function attachCameraNavigation(
  element: HTMLElement,
  host: CameraNavigationHost,
  options: CameraNavigationOptions = {},
): () => void {
  const clickSlop = options.clickSlopPx ?? 4;
  let drag: DragState | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  /** Pointers left over after a pinch ends; ignored until they lift. */
  const ignored = new Set<number>();
  let pinch: { distance: number; center: { x: number; y: number }; pose: CameraPose } | null = null;
  const rect = () => element.getBoundingClientRect();
  const isInteractiveTarget = (event: Event): boolean => {
    const target = event.target as HTMLElement | null;
    return Boolean(target?.closest?.(
      'button, input, select, textarea, a, [data-camera-nav-ignore], [data-annotation-widget]',
    ));
  };
  const isSyntheticPick = (event: Event): boolean =>
    Boolean((event as unknown as Record<string, unknown>)[SYNTHETIC_PICK_EVENT]);
  const capture = (pointerId: number) => {
    try { element.setPointerCapture(pointerId); } catch { /* synthetic/inactive pointer */ }
  };
  const release = (pointerId: number) => {
    try {
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    } catch { /* already released */ }
  };
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const applyDrag = (state: DragState, clientX: number, clientY: number) => {
    const dx = clientX - state.startX;
    const dy = clientY - state.startY;
    state.movedPx = Math.max(state.movedPx, Math.hypot(dx, dy));
    const r = rect();
    if (state.mode === 'pan') {
      host.setPose(panPose(state.startPose, dx, dy, r.height, host.getBounds()));
    } else {
      host.setPose(rotateTrackball(state.startPose, dx, dy, r.height));
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (isSyntheticPick(event) || !host.isLoaded() || isInteractiveTarget(event)) return;
    if (event.pointerType === 'mouse' && event.button > 2) return;
    const pose = host.getPose();
    if (!pose && pointers.size === 0) return;
    element.focus({ preventScroll: true });
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    capture(event.pointerId);
    stop(event);
    if (pointers.size === 2) {
      // Second finger: switch to pinch from the current pose, no jump.
      const [a, b] = [...pointers.values()];
      if (pose) {
        pinch = {
          distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          pose,
        };
      }
      drag = null;
      return;
    }
    if (pointers.size > 2 || drag) {
      ignored.add(event.pointerId);
      return;
    }
    if (!pose) return;
    const pan = event.button === 1 || event.button === 2 ||
      (event.button === 0 && event.shiftKey && event.pointerType === 'mouse');
    drag = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      button: event.button,
      mode: pan ? 'pan' : 'rotate',
      startX: event.clientX,
      startY: event.clientY,
      startPose: pose,
      movedPx: 0,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (isSyntheticPick(event)) return;
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const r = rect();
      // Anchor zoom to the initial pinch center so pan tracks 1:1 at every zoom level.
      let pose = zoomPose(
        pinch.pose,
        pinch.distance / distance,
        {
          x: ((pinch.center.x - r.left) / Math.max(r.width, 1)) * 2 - 1,
          y: -(((pinch.center.y - r.top) / Math.max(r.height, 1)) * 2 - 1),
        },
        host.getBounds(),
        r.width / Math.max(r.height, 1),
      );
      pose = panPose(pose, center.x - pinch.center.x, center.y - pinch.center.y, r.height, host.getBounds());
      host.setPose(pose);
      stop(event);
      return;
    }
    if (drag && event.pointerId === drag.pointerId) {
      // Failsafe: a mouse move with no buttons held means the release was
      // missed (outside window, capture loss, ...). End the drag here and
      // do NOT rotate — camera must never follow a released mouse.
      if (event.pointerType === 'mouse' && event.buttons === 0) {
        drag = null;
        pointers.delete(event.pointerId);
        release(event.pointerId);
        return;
      }
      applyDrag(drag, event.clientX, event.clientY);
      stop(event);
      return;
    }
    // No active drag: hover passes through to the viewer for highlighting.
    // A move with buttons held that we did not start (e.g. pressed on a
    // widget) is left alone too.
  };

  const endPointer = (event: PointerEvent, cancelled: boolean) => {
    if (isSyntheticPick(event)) return;
    const wasPinching = pinch !== null;
    const hadPointer = pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (wasPinching) {
      // Remaining finger must not resume orbiting mid-gesture (jump).
      for (const id of pointers.keys()) ignored.add(id);
    }
    if (ignored.delete(event.pointerId) || (wasPinching && hadPointer && !drag)) {
      release(event.pointerId);
      stop(event);
      return;
    }
    if (!drag || event.pointerId !== drag.pointerId) return;
    const state = drag;
    drag = null;
    release(event.pointerId);
    stop(event);
    const releaseOffsetPx = Math.hypot(
      event.clientX - state.startX, event.clientY - state.startY,
    );
    if (!cancelled && state.button === 0 && state.mode === 'rotate' &&
        state.movedPx < 5 && releaseOffsetPx < 5) {
      // Stationary click: undo the sub-slop rotation first so both
      // the overlay intercept and the viewer pick raycast from the
      // exact pose the user clicked in. Capture/drag state are
      // already released above, so a consumed click cannot dangle.
      host.setPose(state.startPose);
      if (host.interceptPick?.(event.clientX, event.clientY)) return;
      if (state.movedPx <= clickSlop && releaseOffsetPx <= clickSlop) {
        host.pickAt?.(event.clientX, event.clientY, event.pointerId, event.pointerType);
      } else if (!cancelled) {
        // Between viewer click slop and the 5px intercept bound, a
        // miss keeps the pre-existing behaviour: land on the
        // release point.
        applyDrag(state, event.clientX, event.clientY);
      }
      return;
    }
    if (!cancelled && state.button === 2 && state.movedPx <= clickSlop &&
        Math.hypot(event.clientX - state.startX, event.clientY - state.startY) <= clickSlop) {
      host.setPose(state.startPose);
      host.onContextPick?.(event.clientX, event.clientY, event.pointerId, event.pointerType);
      return;
    }
    if (!cancelled) {
      // Land exactly on the release point; nothing moves after this.
      applyDrag(state, event.clientX, event.clientY);
    }
  };
  const onPointerUp = (event: PointerEvent) => endPointer(event, false);
  const onPointerCancel = (event: PointerEvent) => endPointer(event, true);

  const onWheel = (event: WheelEvent) => {
    if (!host.isLoaded() || isInteractiveTarget(event)) return;
    const pose = host.getPose();
    if (!pose) return;
    const r = rect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? r.height : 1;
    const delta = Math.max(-240, Math.min(240, event.deltaY * unit));
    const factor = Math.exp(delta * 0.0011);
    host.setPose(zoomPose(
      pose,
      factor,
      {
        x: ((event.clientX - r.left) / Math.max(r.width, 1)) * 2 - 1,
        y: -(((event.clientY - r.top) / Math.max(r.height, 1)) * 2 - 1),
      },
      host.getBounds(),
      r.width / Math.max(r.height, 1),
    ));
    stop(event);
  };

  const onContextMenu = (event: Event) => {
    if (host.isLoaded() && !isInteractiveTarget(event)) event.preventDefault();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!host.isLoaded() || isInteractiveTarget(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const pose = host.getPose();
    if (!pose) return;
    const r = rect();
    const step = event.shiftKey ? 90 : 36;
    const key = event.key.toLowerCase();
    let next: CameraPose | null = null;
    const keyRotate = (dx: number, dy: number): CameraPose =>
      rotateTrackball(pose, dx, dy, r.height);
    if (event.key === 'ArrowLeft') next = keyRotate(step, 0);
    else if (event.key === 'ArrowRight') next = keyRotate(-step, 0);
    else if (event.key === 'ArrowUp') next = keyRotate(0, step);
    else if (event.key === 'ArrowDown') next = keyRotate(0, -step);
    else if (key === 'a') next = panPose(pose, step, 0, r.height, host.getBounds());
    else if (key === 'd') next = panPose(pose, -step, 0, r.height, host.getBounds());
    else if (key === 'w') next = panPose(pose, 0, step, r.height, host.getBounds());
    else if (key === 's') next = panPose(pose, 0, -step, r.height, host.getBounds());
    else if (key === 'q' || key === 'e') {
      next = rollPose(pose, key === 'q' ? Math.PI / 24 : -Math.PI / 24);
    }
    else if (key === '+' || key === '=') next = zoomPose(pose, 0.85, { x: 0, y: 0 }, host.getBounds());
    else if (key === '-' || key === '_') next = zoomPose(pose, 1.18, { x: 0, y: 0 }, host.getBounds());
    else if (event.key === 'Home') {
      event.preventDefault();
      host.resetView();
      return;
    }
    if (next) {
      event.preventDefault();
      host.setPose(next);
    }
  };

  const onBlur = () => {
    pointers.clear();
    ignored.clear();
    drag = null;
    pinch = null;
  };

  element.addEventListener('pointerdown', onPointerDown, true);
  element.addEventListener('pointermove', onPointerMove, true);
  element.addEventListener('pointerup', onPointerUp, true);
  element.addEventListener('pointercancel', onPointerCancel, true);
  // Release outside the viewport must still end the drag.
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('pointercancel', onPointerCancel, true);
  element.addEventListener('lostpointercapture', onPointerCancel, true);
  element.addEventListener('wheel', onWheel, { capture: true, passive: false });
  element.addEventListener('contextmenu', onContextMenu, true);
  element.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onBlur);
  return () => {
    element.removeEventListener('pointerdown', onPointerDown, true);
    element.removeEventListener('pointermove', onPointerMove, true);
    element.removeEventListener('pointerup', onPointerUp, true);
    element.removeEventListener('pointercancel', onPointerCancel, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerCancel, true);
    element.removeEventListener('lostpointercapture', onPointerCancel, true);
    element.removeEventListener('wheel', onWheel, true);
    element.removeEventListener('contextmenu', onContextMenu, true);
    element.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
  };
}

export const CAMERA_NAV_HELP =
  'Left-drag: free trackball rotate (no pole stops) · Right/middle-drag or Shift+drag: pan · ' +
  'Wheel: zoom to cursor · Click: select · Home / Reset view: frame board upright · Arrows: rotate · WASD: pan · Q/E: roll · +/-: zoom';
