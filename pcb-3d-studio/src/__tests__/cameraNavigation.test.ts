import { describe, expect, it } from 'vitest';
import {
  clampTargetToBoard,
  orbitFromPose,
  panPose,
  poseFromOrbit,
  rotateOrbit,
  zoomPose,
  type CameraPose,
} from '../core/cameraNavigation';

const bounds = { min: [-0.05, 0, -0.04] as [number, number, number], max: [0.05, 0.005, 0.04] as [number, number, number] };
const topPose: CameraPose = { position: [0, 0.2, 0.001], target: [0, 0, 0] };

describe('camera navigation math', () => {
  it('rotates past the top pole without locking (unwrapped polar)', () => {
    const start = orbitFromPose(topPose);
    expect(start.polar).toBeLessThan(0.02);
    // Drag up repeatedly: polar keeps decreasing through 0, camera goes
    // underneath instead of clamping at the pole.
    let pose = topPose;
    let orbit = start;
    for (let i = 0; i < 10; i++) {
      const next = rotateOrbit(pose, 0, 120, 800, orbit);
      pose = next.pose;
      orbit = next.orbit;
    }
    expect(orbit.polar).toBeLessThan(-1);
    expect(pose.position[1]).toBeLessThan(0);
    // And it can rotate all the way back.
    const back = rotateOrbit(pose, 0, -1200, 800, orbit);
    expect(back.orbit.polar).toBeCloseTo(start.polar, 5);
    expect(back.pose.position[1]).toBeGreaterThan(0.19);
  });

  it('rotates past the bottom pole and azimuth is unrestricted', () => {
    const bottom: CameraPose = { position: [0, -0.2, 0.001], target: [0, 0, 0] };
    const { orbit, pose } = rotateOrbit(bottom, 1600, -400, 800);
    expect(orbit.polar).toBeGreaterThan(Math.PI);
    expect(pose.position[1]).toBeGreaterThan(0);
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

  it('pose/orbit round-trips', () => {
    const pose: CameraPose = { position: [0.08, 0.12, 0.15], target: [0.01, 0, -0.02] };
    const round = poseFromOrbit(pose.target, orbitFromPose(pose));
    round.position.forEach((v, i) => expect(v).toBeCloseTo(pose.position[i], 9));
  });
});
