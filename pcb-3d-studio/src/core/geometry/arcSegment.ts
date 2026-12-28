/**
 * Shared arc-trace validation, sagitta-bounded sampling, chord expansion,
 * and exact bounding-box helpers.
 *
 * Pure TypeScript, no DOM/Three dependencies. Shared across connectivity,
 * copper path graph, and DRC so every consumer enforces identical
 * validation guards (missing center, missing direction, degenerate or
 * inconsistent radius, full-circle sweep) while picking its own chord
 * budget via `ArcSampleOptions`.
 */

export const ARC_DEFAULT_SAGITTA_MM = 0.001;
export const ARC_DEFAULT_MAX_SEGMENTS = 720;
export const ARC_DRC_MAX_STEP_RAD = Math.PI / 48;
export const ARC_DRC_MAX_SEGMENTS = 64;

export interface ArcEndpointsLike {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  centerX?: number;
  centerY?: number;
  clockwise?: boolean;
  lengthMm?: number;
}

export interface ArcSegmentLike extends ArcEndpointsLike {
  lengthMm: number;
  isArc: boolean;
}

export type ArcFallbackReason =
  | 'missing-center'
  | 'missing-direction'
  | 'degenerate-radius'
  | 'inconsistent-radius';

export interface ArcSampleOptions {
  /** Max allowed chord-to-arc sagitta error in mm (default 0.001). */
  sagittaMm?: number;
  /** Optional angular step ceiling in radians (e.g. DRC uses pi/48). */
  maxStepRad?: number;
  /** Upper bound on emitted chord segments (default 720). */
  maxSegments?: number;
}

export interface ArcSampleResult {
  points: Array<{ x: number; y: number }>;
  capped: boolean;
  fallbackReason: ArcFallbackReason | null;
}

/**
 * Validate and sample an arc into a polyline of points lying on the arc
 * circle (with final vertex exactly at (x2, y2)). Returns `points: []`
 * and a `fallbackReason` when metadata is missing, direction is unknown
 * (no guessed major/minor arc), radius is degenerate, or start/end radii
 * disagree beyond tolerance.
 */
export function sampleArcPolyline(
  t: ArcEndpointsLike,
  opts: ArcSampleOptions = {},
): ArcSampleResult {
  if (t.centerX === undefined || t.centerY === undefined
    || !Number.isFinite(t.centerX) || !Number.isFinite(t.centerY)) {
    return { points: [], capped: false, fallbackReason: 'missing-center' };
  }
  const cx = t.centerX;
  const cy = t.centerY;
  const r = Math.hypot(t.x1 - cx, t.y1 - cy);
  if (r <= 1e-9) {
    return { points: [], capped: false, fallbackReason: 'degenerate-radius' };
  }
  if (t.clockwise === undefined) {
    // Direction unknown: never guess a major/minor arc.
    return { points: [], capped: false, fallbackReason: 'missing-direction' };
  }
  const rEnd = Math.hypot(t.x2 - cx, t.y2 - cy);
  if (Math.abs(rEnd - r) > Math.max(0.01, r * 0.01)) {
    return { points: [], capped: false, fallbackReason: 'inconsistent-radius' };
  }

  const a1 = Math.atan2(t.y1 - cy, t.x1 - cx);
  const a2 = Math.atan2(t.y2 - cy, t.x2 - cx);
  let delta = t.clockwise ? a1 - a2 : a2 - a1;
  while (delta < 0) delta += Math.PI * 2;
  while (delta > Math.PI * 2) delta -= Math.PI * 2;
  if (delta <= 1e-7 && Math.hypot(t.x2 - t.x1, t.y2 - t.y1) <= 1e-5) {
    delta = Math.PI * 2;
  }

  const maxSegments = Math.max(2, opts.maxSegments ?? ARC_DEFAULT_MAX_SEGMENTS);
  let step: number;
  if (opts.maxStepRad !== undefined && opts.sagittaMm === undefined) {
    step = opts.maxStepRad;
  } else {
    const eps = opts.sagittaMm ?? ARC_DEFAULT_SAGITTA_MM;
    const sagittaStep = r > eps ? 2 * Math.acos(Math.max(-1, 1 - eps / r)) : Math.PI / 8;
    step = opts.maxStepRad !== undefined ? Math.min(sagittaStep, opts.maxStepRad) : sagittaStep;
  }

  const wanted = Math.max(2, Math.ceil(delta / Math.max(step, 1e-6)));
  const capped = wanted > maxSegments;
  const n = Math.min(maxSegments, wanted);
  const dir = t.clockwise ? -1 : 1;
  const points: Array<{ x: number; y: number }> = [{ x: t.x1, y: t.y1 }];
  for (let i = 1; i < n; i++) {
    const a = a1 + (dir * (delta * i)) / n;
    points.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  points.push({ x: t.x2, y: t.y2 });
  return { points, capped, fallbackReason: null };
}

/**
 * Expand one trace segment into straight sub-segments along with cap and
 * fallback diagnostics. Defaults to the DRC angular-step budget
 * (`pi/48`, max `64` chords) so spatial-index size stays bounded.
 */
export function expandArcSegmentWithMeta<T extends ArcSegmentLike>(
  seg: T,
  opts: ArcSampleOptions = { maxStepRad: ARC_DRC_MAX_STEP_RAD, maxSegments: ARC_DRC_MAX_SEGMENTS },
): { segments: T[]; capped: boolean; fallbackReason: ArcFallbackReason | null } {
  if (!seg.isArc) return { segments: [seg], capped: false, fallbackReason: null };
  const sample = sampleArcPolyline(seg, opts);
  if (sample.fallbackReason !== null || sample.points.length < 2) {
    return { segments: [seg], capped: false, fallbackReason: sample.fallbackReason };
  }
  const segments: T[] = [];
  for (let i = 1; i < sample.points.length; i++) {
    const prev = sample.points[i - 1];
    const next = sample.points[i];
    segments.push({
      ...seg,
      x1: prev.x,
      y1: prev.y,
      x2: next.x,
      y2: next.y,
      lengthMm: Math.hypot(next.x - prev.x, next.y - prev.y),
      isArc: false,
    });
  }
  return { segments, capped: sample.capped, fallbackReason: null };
}

/**
 * Expand one trace segment into straight sub-segments. Non-arc segments
 * (and arcs that fail validation) pass through unchanged as a
 * single-element array. Chord endpoints lie on the arc circle; the final
 * chord ends exactly at (x2, y2).
 */
export function expandArcSegment<T extends ArcSegmentLike>(
  seg: T,
  opts?: ArcSampleOptions,
): T[] {
  return expandArcSegmentWithMeta(seg, opts).segments;
}

/**
 * Bounding box of an arc trace (centreline), for island bbox / Zoom
 * framing. With a consistent centre + direction the exact cardinal extrema
 * on the swept arc are included; otherwise the chord bbox is padded by a
 * sagitta estimate so framing still contains the likely bulge.
 */
export function arcSegmentBboxMm(t: ArcEndpointsLike): {
  minX: number; minY: number; maxX: number; maxY: number;
} {
  let minX = Math.min(t.x1, t.x2);
  let maxX = Math.max(t.x1, t.x2);
  let minY = Math.min(t.y1, t.y2);
  let maxY = Math.max(t.y1, t.y2);
  const chord = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
  const cx = t.centerX;
  const cy = t.centerY;
  if (cx !== undefined && cy !== undefined && Number.isFinite(cx) && Number.isFinite(cy)) {
    const r1 = Math.hypot(t.x1 - cx, t.y1 - cy);
    const r2 = Math.hypot(t.x2 - cx, t.y2 - cy);
    const r = (r1 + r2) / 2;
    if (r > 1e-9 && t.clockwise !== undefined
      && Math.abs(r2 - r1) <= Math.max(0.01, r1 * 0.01)) {
      const a1 = Math.atan2(t.y1 - cy, t.x1 - cx);
      const a2 = Math.atan2(t.y2 - cy, t.x2 - cx);
      const dir = t.clockwise ? -1 : 1;
      let delta = dir > 0 ? a2 - a1 : a1 - a2;
      while (delta < 0) delta += Math.PI * 2;
      while (delta > Math.PI * 2) delta -= Math.PI * 2;
      if (delta <= 1e-7 && chord <= 1e-5) delta = Math.PI * 2;
      for (const theta of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
        let swept = dir * (theta - a1);
        while (swept < 0) swept += Math.PI * 2;
        while (swept >= Math.PI * 2) swept -= Math.PI * 2;
        if (swept > delta + 1e-9) continue;
        const px = cx + r1 * Math.cos(theta);
        const py = cy + r1 * Math.sin(theta);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      return { minX, minY, maxX, maxY };
    }
    if (r > 1e-9) {
      const half = Math.min(chord / 2, r);
      const sagitta = r - Math.sqrt(Math.max(0, r * r - half * half));
      const pad = Math.max(sagitta, 0.05);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
  }
  let pad = 0.1;
  if (t.lengthMm !== undefined && chord > 1e-9 && t.lengthMm > chord) {
    pad = Math.min(chord / 2, Math.sqrt((3 * chord * (t.lengthMm - chord)) / 8));
    pad = Math.max(pad, 0.05);
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}
