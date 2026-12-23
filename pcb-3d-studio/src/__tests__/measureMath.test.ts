import { describe, expect, it } from 'vitest';
import { computeMeasurement, formatDistance } from '../plugins/measure/measureMath';

describe('measureMath', () => {
  it('computes 3D Euclidean distance, deltas, and AABB clearance', () => {
    const boxA = { min: [0, 0, 0], max: [0.002, 0.001, 0.002], center: [0.001, 0.0005, 0.001] } as const;
    const boxB = { min: [0.005, 0, -0.004], max: [0.007, 0.001, -0.002], center: [0.006, 0.0005, -0.003] } as const;
    const m = computeMeasurement('cmp/A', 'cmp/B', { ...boxA, min: [...boxA.min], max: [...boxA.max], center: [...boxA.center] }, { ...boxB, min: [...boxB.min], max: [...boxB.max], center: [...boxB.center] }, 't1');
    // In board mm: A is X[0..2], Y[-2..0], Z[0..1]; B is X[5..7], Y[2..4], Z[0..1]
    expect(m.dxMm).toBeCloseTo(5, 4);
    expect(m.dyMm).toBeCloseTo(4, 4);
    expect(m.dzMm).toBeCloseTo(0, 4);
    expect(m.euclideanMm).toBeCloseTo(Math.hypot(5, 4, 0), 4);
    // Box gaps: X=3, Y=2, Z=0
    expect(m.clearance3dMm).toBeCloseTo(Math.hypot(3, 2, 0), 4);
    expect(formatDistance(2.54, 'mm')).toBe('2.540 mm');
    expect(formatDistance(2.54, 'mils')).toBe('100.00 mil');
  });

  it('reports zero clearance for overlapping bounding boxes', () => {
    const a = { min: [0, 0, 0] as [number, number, number], max: [0.004, 0.001, 0.004] as [number, number, number], center: [0.002, 0.0005, 0.002] as [number, number, number] };
    const b = { min: [0.002, 0, 0.002] as [number, number, number], max: [0.006, 0.001, 0.006] as [number, number, number], center: [0.004, 0.0005, 0.004] as [number, number, number] };
    const m = computeMeasurement('cmp/A', 'cmp/B', a, b, 't2');
    expect(m.clearance3dMm).toBe(0);
    expect(m.clearanceXyMm).toBe(0);
  });
});
