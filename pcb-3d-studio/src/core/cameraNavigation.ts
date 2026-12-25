/**
 * Robust camera navigation over the vendored viewer's public camera API.
 *
 * Why not the built-in OrbitControls alone: it clamps polar angle to
 * [0, π], so vertical drag stops dead at the top/bottom poles ("camera
 * gets locked"), pans in the board plane rather than screen space, and
 * zoom-to-cursor can walk the orbit target far off the board. This module
 * keeps an *unwrapped* azimuth/polar pair, so rotation continues smoothly
 * over the top and underneath; pans in screen space with the target
 * clamped near the board; zooms toward the cursor; and supports keyboard
 * orbit/pan/roll, pinch, double-click home, and a reset button.
 *
 * Pure math is exported for unit tests; `attachCameraNavigation` wires DOM
 * pointer/wheel/keyboard events on the viewport container in the capture
 * phase. Plain clicks pass through untouched so picking/selection in the
 * viewer keeps working — takeover only begins after a drag threshold, at
 * which point the pre-drag pose is restored before applying our delta.
 */

export type Vec3 = [number, number, number];

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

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
  // Nudge off the exact pole so lookAt(up=+Y) stays well-defined.
  const safeSin = Math.abs(sinPolar) < 1e-4 ? (sinPolar < 0 ? -1e-4 : 1e-4) : sinPolar;
  const offset: Vec3 = [
    orbit.distance * safeSin * Math.sin(orbit.azimuth),
    orbit.distance * Math.cos(orbit.polar),
    orbit.distance * safeSin * Math.cos(orbit.azimuth),
  ];
  return { position: add(target, offset), target: [...target] as Vec3 };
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
  let right = cross(forward, [0, 1, 0]);
  if (length(right) < 1e-6) right = [1, 0, 0];
  right = normalize(right);
  const up = normalize(cross(right, forward));
  return { forward, right, up };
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
  fovDeg = 35,
): CameraPose {
  const { right, up } = cameraBasis(pose);
  const distance = Math.max(length(sub(pose.position, pose.target)), 1e-9);
  const worldPerPx = (2 * distance * Math.tan((fovDeg * Math.PI) / 360)) /
    Math.max(viewportHeightPx, 1);
  const shift = add(scale(right, -dxPx * worldPerPx), scale(up, dyPx * worldPerPx));
  const target = clampTargetToBoard(add(pose.target, shift), bounds);
  const applied = sub(target, pose.target);
  return { position: add(pose.position, applied), target };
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
  fovDeg = 35,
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
  return { position, target };
}

/** Roll the camera around the view axis by moving the target orbit basis. */
export function rollPose(pose: CameraPose, radians: number): CameraPose {
  // The viewer renders with world-up lookAt, so a true roll is expressed
  // as an azimuth shift combined with polar reflection past the pole;
  // practically Q/E orbit around the board normal when near top/bottom
  // and yaw otherwise. Keep it simple and predictable: yaw by radians.
  const orbit = orbitFromPose(pose);
  return poseFromOrbit(pose.target, { ...orbit, azimuth: orbit.azimuth + radians });
}

export interface CameraNavigationHost {
  getPose(): CameraPose | null;
  setPose(pose: CameraPose): void;
  getBounds(): BoardBoundsLike | null;
  /** Home/reset view (frame board). */
  resetView(): void;
  isLoaded(): boolean;
}

export interface CameraNavigationOptions {
  dragThresholdPx?: number;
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
  const threshold = options.dragThresholdPx ?? 4;
  interface DragState {
    pointerId: number;
    button: number;
    mode: 'rotate' | 'pan';
    startX: number;
    startY: number;
    startPose: CameraPose;
    startOrbit: SphericalOrbit;
    active: boolean;
    shiftKey: boolean;
  }
  let drag: DragState | null = null;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; center: { x: number; y: number }; pose: CameraPose } | null = null;
  let enforceTimer = 0;

  const rect = () => element.getBoundingClientRect();
  const isInteractiveTarget = (event: Event): boolean => {
    const target = event.target as HTMLElement | null;
    return Boolean(target?.closest?.('button, input, select, textarea, a, [data-camera-nav-ignore]'));
  };

  /** Kill OrbitControls damping residue after takeover by re-asserting pose. */
  const enforcePose = (pose: CameraPose) => {
    cancelAnimationFrame(enforceTimer);
    let frames = 0;
    const step = () => {
      host.setPose(pose);
      if (++frames < 12) enforceTimer = requestAnimationFrame(step);
    };
    enforceTimer = requestAnimationFrame(step);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (!host.isLoaded() || isInteractiveTarget(event)) return;
    element.focus({ preventScroll: true });
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const pose = host.getPose();
      if (pose) {
        pinch = {
          distance: Math.hypot(a.x - b.x, a.y - b.y),
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          pose,
        };
      }
      drag = null;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const pose = host.getPose();
    if (!pose) return;
    const pan = event.button === 1 || event.button === 2 || event.shiftKey;
    drag = {
      pointerId: event.pointerId,
      button: event.button,
      mode: pan ? 'pan' : 'rotate',
      startX: event.clientX,
      startY: event.clientY,
      startPose: pose,
      startOrbit: orbitFromPose(pose),
      active: pan, // pan takes over immediately; rotate waits for threshold so clicks pick
      shiftKey: event.shiftKey,
    };
    if (pan) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const r = rect();
      let pose = zoomPose(
        pinch.pose,
        pinch.distance / Math.max(distance, 1),
        {
          x: ((center.x - r.left) / Math.max(r.width, 1)) * 2 - 1,
          y: -(((center.y - r.top) / Math.max(r.height, 1)) * 2 - 1),
        },
        host.getBounds(),
        r.width / Math.max(r.height, 1),
      );
      pose = panPose(pose, center.x - pinch.center.x, center.y - pinch.center.y, r.height, host.getBounds());
      host.setPose(pose);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < threshold) return;
      drag.active = true;
      // Undo the few pixels of built-in orbit before takeover.
      host.setPose(drag.startPose);
    }
    const r = rect();
    const pose = drag.mode === 'pan'
      ? panPose(drag.startPose, dx, dy, r.height, host.getBounds())
      : rotateOrbit(drag.startPose, dx, dy, r.height, drag.startOrbit).pose;
    host.setPose(pose);
    event.preventDefault();
    event.stopPropagation();
  };

  const endPointer = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && event.pointerId === drag.pointerId) {
      if (drag.active) {
        const pose = host.getPose();
        if (pose) enforcePose(pose);
        event.preventDefault();
        event.stopPropagation();
      }
      drag = null;
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (!host.isLoaded() || isInteractiveTarget(event)) return;
    const pose = host.getPose();
    if (!pose) return;
    const r = rect();
    const factor = Math.exp(Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 240) * 0.0016);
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
    event.preventDefault();
    event.stopPropagation();
  };

  const onContextMenu = (event: Event) => {
    if (host.isLoaded() && !isInteractiveTarget(event)) event.preventDefault();
  };

  const onDoubleClick = (event: MouseEvent) => {
    if (!host.isLoaded() || isInteractiveTarget(event)) return;
    event.preventDefault();
    event.stopPropagation();
    host.resetView();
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
    if (event.key === 'ArrowLeft') next = rotateOrbit(pose, step, 0, r.height).pose;
    else if (event.key === 'ArrowRight') next = rotateOrbit(pose, -step, 0, r.height).pose;
    else if (event.key === 'ArrowUp') next = rotateOrbit(pose, 0, step, r.height).pose;
    else if (event.key === 'ArrowDown') next = rotateOrbit(pose, 0, -step, r.height).pose;
    else if (key === 'a') next = panPose(pose, step, 0, r.height, host.getBounds());
    else if (key === 'd') next = panPose(pose, -step, 0, r.height, host.getBounds());
    else if (key === 'w') next = panPose(pose, 0, step, r.height, host.getBounds());
    else if (key === 's') next = panPose(pose, 0, -step, r.height, host.getBounds());
    else if (key === 'q') next = rollPose(pose, Math.PI / 24);
    else if (key === 'e') next = rollPose(pose, -Math.PI / 24);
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
      enforcePose(next);
    }
  };

  const onBlur = () => {
    pointers.clear();
    drag = null;
    pinch = null;
  };

  element.addEventListener('pointerdown', onPointerDown, true);
  element.addEventListener('pointermove', onPointerMove, true);
  element.addEventListener('pointerup', endPointer, true);
  element.addEventListener('pointercancel', endPointer, true);
  element.addEventListener('wheel', onWheel, { capture: true, passive: false });
  element.addEventListener('contextmenu', onContextMenu, true);
  element.addEventListener('dblclick', onDoubleClick, true);
  element.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onBlur);
  return () => {
    cancelAnimationFrame(enforceTimer);
    element.removeEventListener('pointerdown', onPointerDown, true);
    element.removeEventListener('pointermove', onPointerMove, true);
    element.removeEventListener('pointerup', endPointer, true);
    element.removeEventListener('pointercancel', endPointer, true);
    element.removeEventListener('wheel', onWheel, true);
    element.removeEventListener('contextmenu', onContextMenu, true);
    element.removeEventListener('dblclick', onDoubleClick, true);
    element.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
  };
}

export const CAMERA_NAV_HELP =
  'Drag: rotate (over the top/underneath too) · Right/middle-drag or Shift+drag: pan · ' +
  'Wheel: zoom to cursor · Double-click / Home: reset view · Arrows: orbit · WASD: pan · Q/E: roll · +/-: zoom';
