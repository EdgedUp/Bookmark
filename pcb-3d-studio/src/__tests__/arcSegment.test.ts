import { describe, expect, it } from 'vitest';
import {
  ARC_DRC_MAX_SEGMENTS,
  arcSegmentBboxMm,
  expandArcSegment,
  expandArcSegmentWithMeta,
  sampleArcPolyline,
  type ArcSegmentLike,
} from '../core/geometry/arcSegment';
import { arcPolyline, arcTraceBboxMm } from '../plugins/connectivity/connectivityGeometry';

const makeArc = (overrides: Partial<ArcSegmentLike> = {}): ArcSegmentLike => ({
  x1: 0,
  y1: 0,
  x2: 20,
  y2: 0,
  lengthMm: Math.PI * 10,
  isArc: true,
  centerX: 10,
  centerY: 0,
  clockwise: true,
  ...overrides,
});

describe('core/geometry/arcSegment', () => {
  it('passes non-arc segments through unchanged', () => {
    const seg = makeArc({ isArc: false, lengthMm: 20 });
    const res = expandArcSegmentWithMeta(seg);
    expect(res.fallbackReason).toBeNull();
    expect(res.capped).toBe(false);
    expect(res.segments).toEqual([seg]);
  });

  it('rejects missing center, missing direction, degenerate radius, and inconsistent radius', () => {
    expect(sampleArcPolyline(makeArc({ centerX: undefined })).fallbackReason).toBe('missing-center');
    expect(sampleArcPolyline(makeArc({ centerY: Number.NaN })).fallbackReason).toBe('missing-center');
    expect(sampleArcPolyline(makeArc({ clockwise: undefined })).fallbackReason).toBe('missing-direction');
    expect(sampleArcPolyline(makeArc({ x1: 10, y1: 0, x2: 10, y2: 0 })).fallbackReason).toBe('degenerate-radius');
    expect(sampleArcPolyline(makeArc({ x2: 25 })).fallbackReason).toBe('inconsistent-radius');

    // DRC expandArcSegment never guesses CCW when clockwise is omitted.
    const noDir = expandArcSegmentWithMeta(makeArc({ clockwise: undefined }));
    expect(noDir.fallbackReason).toBe('missing-direction');
    expect(noDir.segments).toHaveLength(1);
    expect(noDir.segments[0].isArc).toBe(true);
  });

  it('expands CW and CCW semicircles onto opposite sides of the chord', () => {
    const cw = sampleArcPolyline(makeArc({ clockwise: true }));
    const ccw = sampleArcPolyline(makeArc({ clockwise: false }));
    expect(cw.fallbackReason).toBeNull();
    expect(ccw.fallbackReason).toBeNull();
    expect(cw.points[Math.floor(cw.points.length / 2)].y).toBeGreaterThan(9.9);
    expect(ccw.points[Math.floor(ccw.points.length / 2)].y).toBeLessThan(-9.9);
    expect(cw.points[cw.points.length - 1]).toEqual({ x: 20, y: 0 });
  });

  it('handles full-circle arcs instead of collapsing to a zero-length line', () => {
    const full = makeArc({ x1: 20, y1: 0, x2: 20, y2: 0, centerX: 10, centerY: 0, clockwise: false });
    const sample = sampleArcPolyline(full);
    expect(sample.fallbackReason).toBeNull();
    expect(sample.points.length).toBeGreaterThan(16);
    const bbox = arcSegmentBboxMm(full);
    expect(bbox.minX).toBeCloseTo(0, 6);
    expect(bbox.maxX).toBeCloseTo(20, 6);
    expect(bbox.minY).toBeCloseTo(-10, 6);
    expect(bbox.maxY).toBeCloseTo(10, 6);

    const expanded = expandArcSegment(full);
    expect(expanded.length).toBeGreaterThan(16);
    const length = expanded.reduce((s, seg) => s + seg.lengthMm, 0);
    expect(length).toBeCloseTo(2 * Math.PI * 10, 1);
  });

  it('honors sagitta bound for connectivity and capped budget for DRC', () => {
    const largeArc = makeArc({
      x1: 100, y1: 0, x2: 0, y2: 100, centerX: 0, centerY: 0, clockwise: false,
    });
    const fine = sampleArcPolyline(largeArc);
    expect(fine.fallbackReason).toBeNull();
    expect(fine.capped).toBe(false);
    // Mid-chord distance from true circle radius should stay <= 0.001 mm.
    let maxSagitta = 0;
    for (let i = 1; i < fine.points.length; i++) {
      const a = fine.points[i - 1];
      const b = fine.points[i];
      const midR = Math.hypot((a.x + b.x) / 2, (a.y + b.y) / 2);
      maxSagitta = Math.max(maxSagitta, Math.abs(100 - midR));
    }
    expect(maxSagitta).toBeLessThanOrEqual(0.0011);

    const capped = sampleArcPolyline(largeArc, { maxSegments: 16 });
    expect(capped.capped).toBe(true);
    expect(capped.points).toHaveLength(17);

    const drc = expandArcSegment(largeArc);
    expect(drc.length).toBeLessThanOrEqual(ARC_DRC_MAX_SEGMENTS);
  });

  it('keeps connectivityGeometry arcPolyline and arcTraceBboxMm identical', () => {
    const arc = makeArc();
    expect(arcPolyline(arc)).toEqual({
      points: sampleArcPolyline(arc).points,
      capped: sampleArcPolyline(arc).capped,
    });
    expect(arcTraceBboxMm(arc)).toEqual(arcSegmentBboxMm(arc));
    expect(arcPolyline(makeArc({ clockwise: undefined }))).toBeNull();
  });
});
