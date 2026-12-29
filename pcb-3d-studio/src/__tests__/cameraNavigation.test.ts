import { describe, expect, it } from 'vitest';
import {
  attachCameraNavigation,
  clampTargetToBoard,
  orbitFromPose,
  panPose,
  poseForBoardBboxMm,
  poseFromOrbit,
  rotateOrbit,
  VIEWER_CAMERA_FOV_DEG,
  zoomPose,
  type CameraPose,
} from '../core/cameraNavigation';

const bounds = { min: [-0.05, 0, -0.04] as [number, number, number], max: [0.05, 0.005, 0.04] as [number, number, number] };
const topPose: CameraPose = { position: [0, 0.2, 0.001], target: [0, 0, 0] };

describe('camera navigation math', () => {
  it('exposes the shared viewer FOV constant overlays must match', () => {
    expect(VIEWER_CAMERA_FOV_DEG).toBe(35);
  });

  it('rotates smoothly to the underside without pole flip', () => {
    const start = orbitFromPose(topPose);
    expect(start.polar).toBeLessThan(0.02);
    // Drag up repeatedly: polar keeps decreasing through 0, camera goes
    // underneath instead of clamping at the pole.
    let pose = topPose;
    let orbit = start;
    for (let i = 0; i < 10; i++) {
      const next = rotateOrbit(pose, 0, -120, 800, orbit);
      pose = next.pose;
      orbit = next.orbit;
    }
    expect(orbit.polar).toBeCloseTo(Math.PI - 0.02, 5);
    expect(pose.position[1]).toBeLessThan(0);
    // And it can rotate all the way back.
    const back = rotateOrbit(pose, 0, 1200, 800, orbit);
    expect(back.orbit.polar).toBeCloseTo(0.02, 5);
    expect(back.pose.position[1]).toBeGreaterThan(0.19);
  });

  it('clamps at bottom pole and azimuth is unrestricted', () => {
    const bottom: CameraPose = { position: [0, -0.2, 0.001], target: [0, 0, 0] };
    const { orbit, pose } = rotateOrbit(bottom, 1600, -400, 800);
    expect(orbit.polar).toBeCloseTo(Math.PI - 0.02, 5);
    expect(pose.position[1]).toBeLessThan(0);
    const spun = rotateOrbit(topPose, 8000, 0, 800);
    expect(Math.abs(spun.orbit.azimuth)).toBeGreaterThan(4 * Math.PI);
  });

  it('pans in screen space and clamps the target near the board', () => {
    const side: CameraPose = { position: [0.2, 0.02, 0], target: [0, 0, 0] };
    const panned = panPose(side, 100, 0, 800, bounds);
    // Camera looks along -X, so screen-right is -Z; dragging right moves
    // the target toward +Z (board follows cursor).
    expect(panned.target[2]).toBeGreaterThan(0);
    const far = panPose(side, 100000, 100000, 800, bounds);
    const diag = Math.hypot(0.1, 0.005, 0.08);
    expect(Math.abs(far.target[0])).toBeLessThanOrEqual(0.05 + diag * 0.75 + 1e-9);
    expect(Math.abs(far.target[2])).toBeLessThanOrEqual(0.04 + diag * 0.75 + 1e-9);
    expect(clampTargetToBoard([10, 10, 10], bounds)[0]).toBeLessThan(0.2);
  });

  it('zooms toward the cursor and clamps distance', () => {
    const pose: CameraPose = { position: [0, 0.2, 0.1], target: [0, 0, 0] };
    const zoomed = zoomPose(pose, 0.5, { x: 0.8, y: 0 }, bounds, 1.6);
    const dist = Math.hypot(
      zoomed.position[0] - zoomed.target[0],
      zoomed.position[1] - zoomed.target[1],
      zoomed.position[2] - zoomed.target[2],
    );
    expect(dist).toBeCloseTo(Math.hypot(0.2, 0.1) * 0.5, 6);
    expect(zoomed.target[0]).toBeGreaterThan(0); // pulled toward cursor side
    const extreme = zoomPose(pose, 1e-9, { x: 0, y: 0 }, bounds);
    const minDist = Math.hypot(
      extreme.position[0] - extreme.target[0],
      extreme.position[1] - extreme.target[1],
      extreme.position[2] - extreme.target[2],
    );
    expect(minDist).toBeGreaterThan(0);
    const far = zoomPose(pose, 1e9, { x: 0, y: 0 }, bounds);
    const farDist = Math.hypot(
      far.position[0] - far.target[0],
      far.position[1] - far.target[1],
      far.position[2] - far.target[2],
    );
    expect(farDist).toBeLessThanOrEqual(Math.hypot(0.1, 0.005, 0.08) * 30 + 1e-9);
  });

  it('frames a board bbox (copper island zoom): centre, side, fit distance', () => {
    // 20x10 mm island centred at (20, 25) mm; board mid-plane y=0.001 m.
    const bbox = { minX: 10, minY: 20, maxX: 30, maxY: 30 };
    const top = poseForBoardBboxMm(bbox, 0.001, 1)!;
    expect(top.target).toEqual([0.02, 0.001, -0.025]);
    expect(top.position[0]).toBe(0.02);
    expect(top.position[1]).toBeGreaterThan(0.001);
    // Distance fits the bbox diagonal at 35° FOV with 15% margin.
    const spanM = Math.hypot(20, 10) / 1000;
    const fitM = (spanM / 2 / Math.tan((35 * Math.PI) / 360)) * 1.15;
    expect(top.position[1] - 0.001).toBeCloseTo(fitM, 9);
    expect(top.position[2]).toBeCloseTo(-0.025 + fitM * 0.18, 9);
    // Bottom-side island approaches from below.
    const bottom = poseForBoardBboxMm(bbox, 0.001, -1)!;
    expect(bottom.position[1]).toBeCloseTo(0.001 - fitM, 9);
    expect(bottom.position[2]).toBeCloseTo(-0.025 - fitM * 0.18, 9);
    // Tiny island: distance floor keeps a single pad from filling screen.
    const tiny = poseForBoardBboxMm({ minX: 0, minY: 0, maxX: 0.5, maxY: 0.5 }, 0, 1)!;
    expect(tiny.position[1]).toBeCloseTo(0.018, 9);
    // Non-finite bbox rejected.
    expect(poseForBoardBboxMm({ minX: NaN, minY: 0, maxX: 1, maxY: 1 }, 0)).toBeNull();
  });

  it('pose/orbit round-trips', () => {
    const pose: CameraPose = { position: [0.08, 0.12, 0.15], target: [0.01, 0, -0.02] };
    const round = poseFromOrbit(pose.target, orbitFromPose(pose));
    round.position.forEach((v, i) => expect(v).toBeCloseTo(pose.position[i], 9));
  });
});


describe('attachCameraNavigation (standard controls, no drift)', () => {
  type Handler = (event: never) => void;
  function harness(interceptPick?: (x: number, y: number) => boolean) {
    const handlers = new Map<string, Handler[]>();
    let captured = false;
    let captureReleases = 0;
    const element = {
      addEventListener: (type: string, fn: Handler) => {
        handlers.set(type, [...(handlers.get(type) ?? []), fn]);
      },
      removeEventListener: () => {},
      focus: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
      setPointerCapture: () => { captured = true; },
      hasPointerCapture: () => captured,
      releasePointerCapture: () => { captured = false; captureReleases++; },
    };
    (globalThis as Record<string, unknown>).window = {
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    let pose: CameraPose = { position: [0, 0.16, 0.12], target: [0, 0, 0] };
    const setPoseCalls: CameraPose[] = [];
    const picks: Array<[number, number]> = [];
    const contextPicks: Array<[number, number]> = [];
    let resets = 0;
    const detach = attachCameraNavigation(element as never, {
      getPose: () => pose,
      setPose: (next) => { pose = next; setPoseCalls.push(next); },
      getBounds: () => bounds,
      resetView: () => { resets++; },
      isLoaded: () => true,
      pickAt: (x, y) => { picks.push([x, y]); },
      interceptPick,
      onContextPick: (x, y) => { contextPicks.push([x, y]); },
    });
    const fire = (type: string, props: Record<string, unknown> = {}) => {
      const event = {
        pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1,
        clientX: 600, clientY: 400, shiftKey: false, deltaY: 0, deltaMode: 0,
        target: { closest: () => null },
        stopped: false, prevented: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; },
        ...props,
      };
      for (const fn of handlers.get(type) ?? []) fn(event as never);
      return event;
    };
    return {
      fire, detach, picks, contextPicks, setPoseCalls,
      get pose() { return pose; }, get resets() { return resets; },
      get captured() { return captured; },
      get captureReleases() { return captureReleases; },
    };
  }

  it('azimuth full revolutions; polar clamps shy of poles', () => {
    const start: CameraPose = { position: [0.05, 0.16, 0.12], target: [0, 0, 0] };
    const spun = rotateOrbit(start, 1600, 1600, 800); // 2 full turns each axis
    expect(Math.abs(spun.orbit.azimuth - orbitFromPose(start).azimuth)).toBeCloseTo(4 * Math.PI, 9);
    expect(spun.orbit.polar).toBeCloseTo(0.02, 5);
  });

  it('left-drag rotates from the first pixel, stops events, and never moves after release', () => {
    const h = harness();
    const start = h.pose;
    expect(h.fire('pointerdown').stopped).toBe(true);
    h.fire('pointermove', { clientX: 603, clientY: 400 });
    expect(h.pose.position).not.toEqual(start.position); // immediate, no threshold
    h.fire('pointermove', { clientX: 600, clientY: 400 + 800 }); // full polar turn
    const atUp = h.fire('pointerup', { clientX: 600, clientY: 1200, buttons: 0 });
    expect(atUp.stopped).toBe(true);
    const releasedPose = h.pose;
    const calls = h.setPoseCalls.length;
    // Hover after release must pass through (for highlighting) and not rotate.
    const hover = h.fire('pointermove', { clientX: 900, clientY: 200, buttons: 0 });
    expect(hover.stopped).toBe(false);
    expect(h.pose).toBe(releasedPose);
    expect(h.setPoseCalls.length).toBe(calls);
    expect(h.picks).toEqual([]);
    h.detach();
  });

  it('missed release: move with buttons=0 ends drag without rotating', () => {
    const h = harness();
    h.fire('pointerdown');
    h.fire('pointermove', { clientX: 700, clientY: 400 });
    const midDrag = h.pose;
    const calls = h.setPoseCalls.length;
    // No pointerup ever arrives; next move reports no buttons held.
    h.fire('pointermove', { clientX: 900, clientY: 200, buttons: 0 });
    expect(h.pose).toBe(midDrag);
    expect(h.setPoseCalls.length).toBe(calls);
    h.fire('pointermove', { clientX: 100, clientY: 100, buttons: 0 });
    expect(h.pose).toBe(midDrag);
    h.detach();
  });

  it('plain click restores the pose and forwards a pick', () => {
    const h = harness();
    const start = h.pose;
    h.fire('pointerdown');
    h.fire('pointermove', { clientX: 602, clientY: 401 });
    h.fire('pointerup', { clientX: 602, clientY: 401, buttons: 0 });
    expect(h.pose).toEqual(start);
    expect(h.picks).toEqual([[602, 401]]);
    h.detach();
  });

  it('overlay intercept hit suppresses viewer pick, releases capture, next click works', () => {
    const offered: Array<[number, number]> = [];
    let consume = true;
    const h = harness((x, y) => { offered.push([x, y]); return consume; });
    const start = h.pose;
    h.fire('pointerdown');
    expect(h.captured).toBe(true);
    h.fire('pointermove', { clientX: 602, clientY: 401 });
    h.fire('pointerup', { clientX: 602, clientY: 401, buttons: 0 });
    expect(offered).toEqual([[602, 401]]);
    expect(h.picks).toEqual([]); // viewer pick suppressed: overlay wins
    expect(h.pose).toEqual(start); // pre-click pose restored for raycast
    expect(h.captured).toBe(false); // suppression does not dangle capture
    expect(h.captureReleases).toBeGreaterThan(0);
    // Next stationary click is not dead: miss falls through to viewer.
    consume = false;
    h.fire('pointerdown');
    h.fire('pointerup', { buttons: 0 });
    expect(offered).toHaveLength(2);
    expect(h.picks).toEqual([[600, 400]]);
    expect(h.captured).toBe(false);
    h.detach();
  });

  it('orbit drag >= 5px is never intercepted and still rotates', () => {
    const offered: Array<[number, number]> = [];
    const h = harness((x, y) => { offered.push([x, y]); return true; });
    const start = h.pose;
    h.fire('pointerdown');
    h.fire('pointermove', { clientX: 640, clientY: 400 });
    h.fire('pointerup', { clientX: 640, clientY: 400, buttons: 0 });
    expect(offered).toEqual([]);
    expect(h.picks).toEqual([]);
    expect(h.pose.position).not.toEqual(start.position);
    // Out-and-back drag: max travel >= 5px even though release is home.
    h.fire('pointerdown');
    h.fire('pointermove', { clientX: 640, clientY: 400 });
    h.fire('pointermove', { clientX: 601, clientY: 400 });
    h.fire('pointerup', { clientX: 601, clientY: 400, buttons: 0 });
    expect(offered).toEqual([]);
    expect(h.picks).toEqual([]);
    h.detach();
  });

  it('right-drag pans, wheel zooms, double-click does not reset', () => {
    const h = harness();
    h.fire('pointerdown', { button: 2, buttons: 2 });
    h.fire('pointermove', { clientX: 700, clientY: 450, button: 2, buttons: 2 });
    h.fire('pointerup', { clientX: 700, clientY: 450, button: 2, buttons: 0 });
    expect(h.pose.target).not.toEqual([0, 0, 0]);
    expect(h.picks).toEqual([]);
    expect(h.contextPicks).toEqual([]); // right-DRAG pans, no menu
    const distBefore = Math.hypot(...h.pose.position.map((v, i) => v - h.pose.target[i]));
    const wheel = h.fire('wheel', { deltaY: -120 });
    expect(wheel.stopped).toBe(true);
    const distAfter = Math.hypot(...h.pose.position.map((v, i) => v - h.pose.target[i]));
    expect(distAfter).toBeLessThan(distBefore);
    const calls = h.setPoseCalls.length;
    h.fire('dblclick');
    expect(h.resets).toBe(0);
    expect(h.setPoseCalls.length).toBe(calls);
    h.detach();
  });

  it('right-click (minimal travel) fires context pick without panning', () => {
    const h = harness();
    const start = h.pose;
    h.fire('pointerdown', { button: 2, buttons: 2 });
    h.fire('pointermove', { clientX: 602, clientY: 401, button: 2, buttons: 2 });
    h.fire('pointerup', { clientX: 602, clientY: 401, button: 2, buttons: 0 });
    expect(h.contextPicks).toEqual([[602, 401]]);
    expect(h.pose).toEqual(start);
    h.detach();
  });

  it('two-finger pinch zooms and the remaining finger does not jump-orbit', () => {
    const h = harness();
    h.fire('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 500, clientY: 400 });
    h.fire('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 700, clientY: 400 });
    const distBefore = Math.hypot(...h.pose.position.map((v, i) => v - h.pose.target[i]));
    h.fire('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 900, clientY: 400 });
    const distAfter = Math.hypot(...h.pose.position.map((v, i) => v - h.pose.target[i]));
    expect(distAfter).toBeLessThan(distBefore);
    h.fire('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 900, clientY: 400, buttons: 0 });
    const releasedPose = h.pose;
    h.fire('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 300, clientY: 100 });
    expect(h.pose).toBe(releasedPose);
    h.detach();
  });
});
