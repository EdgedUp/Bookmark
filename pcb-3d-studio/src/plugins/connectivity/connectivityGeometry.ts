/**
 * Pure 2D copper contact geometry, via/drill span resolution, arc sampling,
 * polygon/cutout predicates, layer compatibility, and DDA grid traversal.
 *
 * Extracted verbatim from connectivity.ts so the core graph builder and
 * physical analyzer stay focused and easier to maintain.
 */
import { pointInRing, segmentToSegmentDistance } from '../../core/geometry/predicates';

/** Contact tolerance (mm) shared by island analysis and the copper path graph. */
export const CONTACT_EPS_MM = 0.015;
export const TRACE_CELL_MM = 1.0;

export interface PadContactShape {
  /** Scalar contact radius: round diameter/2, else min(w,h)/2 (never circumradius). */
  contactRadiusMm: number;
  /** Spatial search radius: rect circumradius hypot(w,h)/2, else contact radius. */
  searchRadiusMm: number;
  /** Oriented rect for square/rect pads; absent for round pads (rotation-invariant). */
  rect?: OrientedRect;
}

/**
 * Pad shape inference from the geometry parser's width/height/diameter:
 * a Circle primitive yields diameter == width == height (round, stays
 * round under rotation); RectCenter/RectRound/Oval yield width/height
 * with diameter max(w,h) (dictionary) or min(w,h) (inline), so a square
 * pad is only distinguishable from round when diameter != width.
 * Ambiguous w == h == diameter is treated as round: contact radius w/2
 * is exact for round and conservative (no corner false-contact) for square.
 */
export function padContactShape(p: {
  x: number;
  y: number;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  rotationDeg?: number;
  shapeKind?: string;
}): PadContactShape {
  const w = p.widthMm ?? 0;
  const h = p.heightMm ?? 0;
  const d = p.diameterMm ?? 0;
  const hasRectDims = w > 0 && h > 0;
  const tol = Math.max(0.01, 0.02 * Math.max(w, h, d));
  const isRound = p.shapeKind === 'round' || p.shapeKind === 'annulus'
    ? d > 0 || hasRectDims
    : p.shapeKind
      ? false
      : d > 0 && (!hasRectDims || (Math.abs(w - d) <= tol && Math.abs(h - d) <= tol));
  if (isRound) {
    const rd=Math.max(d,w,h); return { contactRadiusMm: rd / 2, searchRadiusMm: rd / 2 };
  }
  if (hasRectDims) {
    const theta = ((p.rotationDeg ?? 0) * Math.PI) / 180;
    return {
      contactRadiusMm: Math.min(w, h) / 2,
      searchRadiusMm: Math.max(Math.hypot(w, h) / 2, d / 2),
      rect: {
        cx: p.x, cy: p.y, halfW: w / 2, halfH: h / 2,
        cos: Math.cos(theta), sin: Math.sin(theta),
      },
    };
  }
  const only = Math.max(w, h, d);
  return { contactRadiusMm: only / 2, searchRadiusMm: only / 2 };
}

/**
 * Vendor drill/pad layer-name parsing. Encoded index/range takes precedence
 * over top/bot shortcuts (`top_pads_2` is layer 2, not layer 1). A matched
 * index outside the stackup is invalid (unknown span), never guessed.
 */
type IndexParse =
  | { kind: 'index'; idx: number; inferred: boolean }
  | { kind: 'invalid'; reason: string }
  | { kind: 'none' };

function parseVendorLayerIndex(layerName: string, conductorCount: number): IndexParse {
  if (!layerName || conductorCount <= 0) return { kind: 'none' };
  const s = layerName.trim().toLowerCase();
  if (s === 'f.cu' || s === 'top' || s === 'gtl') return { kind: 'index', idx: 0, inferred: true };
  if (s === 'b.cu' || s === 'bot' || s === 'bottom' || s === 'gbl') {
    return { kind: 'index', idx: conductorCount - 1, inferred: true };
  }
  const inMatch = /(?:^|[^a-z])(?:in|inner)_?(\d+)(?:\.cu|[^0-9]|$)/.exec(s);
  if (inMatch) {
    // KiCad In1.Cu is the second copper layer (F.Cu is first).
    const num = Number(inMatch[1]);
    if (!Number.isInteger(num) || num < 1 || num + 1 > conductorCount) {
      return { kind: 'invalid', reason: `inner layer ${inMatch[1]} in "${layerName}" is outside stackup` };
    }
    return { kind: 'index', idx: num, inferred: true };
  }
  const patterns = [
    /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via|layer|cu|sig|signal|plane)_?(\d+)(?:[^0-9]|$)/,
    /(?:^|[^a-z])l(\d+)(?:\.cu|[^0-9]|$)/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (!m) continue;
    const idx = Number(m[1]);
    if (!Number.isInteger(idx) || idx < 1 || idx > conductorCount) {
      return { kind: 'invalid', reason: `layer index ${m[1]} in "${layerName}" is outside stackup 1..${conductorCount}` };
    }
    return { kind: 'index', idx: idx - 1, inferred: true };
  }
  if (/^top(?:_|$)/.test(s)) return { kind: 'index', idx: 0, inferred: true };
  if (/^(?:bot|bottom)(?:_|$)/.test(s)) return { kind: 'index', idx: conductorCount - 1, inferred: true };
  return { kind: 'none' };
}

type RangeParse =
  | { kind: 'range'; range: [number, number] }
  | { kind: 'invalid'; reason: string }
  | { kind: 'none' };

function parseVendorLayerRange(layerName: string, conductorCount: number): RangeParse {
  if (!layerName || conductorCount <= 0) return { kind: 'none' };
  const s = layerName.trim().toLowerCase();
  const patterns = [
    /(?:^|[^a-z])(?:d|drill|via|buried|blind)[_-]?(\d+)\s*(?:[_:\-]|_to_|-to-)\s*(?:l|cu|in)?_?(\d+)(?:[^0-9]|$)/,
    /(?:^|[^a-z])l(\d+)\s*(?:[_:\-]|_to_|-to-)\s*l(\d+)(?:[^0-9]|$)/,
    /(?:^|[^a-z])(?:layer|cu|sig|signal|plane)_?(\d+)\s*(?:[_:\-]|_to_|-to-)\s*(?:layer|cu|sig|signal|plane)?_?(\d+)(?:[^0-9]|$)/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > conductorCount || b < 1 || b > conductorCount) {
      return { kind: 'invalid', reason: `layer range ${m[1]}-${m[2]} in "${layerName}" is outside stackup 1..${conductorCount}` };
    }
    return { kind: 'range', range: [Math.min(a, b) - 1, Math.max(a, b) - 1] };
  }
  return { kind: 'none' };
}

export interface SpanResolutionResult {
  layers: string[] | null;
  status: 'explicit' | 'inferred-vendor' | 'pad-layer' | 'partial-span' | 'assumed-through' | 'unknown';
  /**
   * Span provenance for duplicate-via union: 'fragment' = exporter pad-layer
   * only (no declared from/to; complementary fragments at one XY are one
   * physical via), 'partial' = declared span with a missing/unresolvable
   * endpoint (must not union with another via unless known layers overlap),
   * 'full' = both endpoints/range resolved, 'assumed'/'unknown' as labelled.
   */
  kind: 'full' | 'fragment' | 'partial' | 'assumed' | 'unknown';
  reason?: string;
}

export function resolveSpanLayers(
  fromLayer: string | undefined,
  toLayer: string | undefined,
  conductorLayers: readonly string[],
  fallbackPadLayer?: string,
): SpanResolutionResult {
  const n = conductorLayers.length;
  if (n === 0) return { layers: null, status: 'unknown', kind: 'unknown', reason: 'no conductor layers in stackup' };
  fromLayer = fromLayer?.trim() || undefined;
  toLayer = toLayer?.trim() || undefined;
  fallbackPadLayer = fallbackPadLayer?.trim() || undefined;

  const resolveOne = (name: string | undefined): IndexParse => {
    if (!name) return { kind: 'none' };
    const low = name.trim().toLowerCase();
    const exact = conductorLayers.findIndex((l) => l.toLowerCase() === low);
    if (exact >= 0) return { kind: 'index', idx: exact, inferred: false };
    return parseVendorLayerIndex(name, n);
  };
  const unknown = (reason: string): SpanResolutionResult => ({ layers: [], status: 'unknown', kind: 'unknown', reason });

  // Combined range name when from/to is the same drill layer (e.g. `d_1_4`).
  if (fromLayer && toLayer && fromLayer.trim().toLowerCase() === toLayer.trim().toLowerCase()) {
    const sameRange = parseVendorLayerRange(fromLayer, n);
    if (sameRange.kind === 'invalid') return unknown(sameRange.reason);
    if (sameRange.kind === 'range') {
      return { layers: conductorLayers.slice(sameRange.range[0], sameRange.range[1] + 1), status: 'inferred-vendor', kind: 'full' };
    }
  }

  if (fromLayer && toLayer) {
    const a = resolveOne(fromLayer);
    const b = resolveOne(toLayer);
    if (a.kind === 'invalid') return unknown(a.reason);
    if (b.kind === 'invalid') return unknown(b.reason);
    if (a.kind === 'index' && b.kind === 'index') {
      const lo = Math.min(a.idx, b.idx);
      const hi = Math.max(a.idx, b.idx);
      return {
        layers: conductorLayers.slice(lo, hi + 1),
        status: a.inferred || b.inferred ? 'inferred-vendor' : 'explicit',
        kind: 'full',
      };
    }
    for (const name of [fromLayer, toLayer]) {
      const range = parseVendorLayerRange(name, n);
      if (range.kind === 'invalid') return unknown(range.reason);
      if (range.kind === 'range') {
        const other = name === fromLayer ? b : a;
        if (other.kind === 'index' && (other.idx < range.range[0] || other.idx > range.range[1])) {
          return unknown(`conflicting span: range in "${name}" excludes explicit layer ${conductorLayers[other.idx]}`);
        }
        return { layers: conductorLayers.slice(range.range[0], range.range[1] + 1), status: 'inferred-vendor', kind: 'full' };
      }
    }
    // One endpoint known: attach conservatively to that layer only.
    const known = a.kind === 'index' ? a : b.kind === 'index' ? b : null;
    if (known) {
      return {
        layers: [conductorLayers[known.idx]],
        status: 'partial-span',
        kind: 'partial',
        reason: `partial span (${fromLayer} -> ${toLayer}); attached to known layer ${conductorLayers[known.idx]} only`,
      };
    }
    return unknown(`unresolvable span (${fromLayer} -> ${toLayer})`);
  }

  for (const name of [fromLayer, toLayer, fallbackPadLayer]) {
    if (!name) continue;
    const range = parseVendorLayerRange(name, n);
    if (range.kind === 'invalid') return unknown(range.reason);
    if (range.kind === 'range') {
      return { layers: conductorLayers.slice(range.range[0], range.range[1] + 1), status: 'inferred-vendor', kind: 'full' };
    }
  }

  // Single-ended declared span with one known layer: conservative
  // single-layer attach. This is a declared partial span, not an exporter
  // fragment, so duplicate-via union requires known-layer overlap.
  const single = resolveOne(fromLayer ?? toLayer);
  if (single.kind === 'invalid') return unknown(single.reason);
  if (single.kind === 'index') {
    return {
      layers: [conductorLayers[single.idx]],
      status: 'partial-span',
      kind: 'partial',
      reason: `single-ended partial span (${fromLayer ?? '?'} -> ${toLayer ?? '?'}); attached to known layer ${conductorLayers[single.idx]} only`,
    };
  }

  // Single known pad layer: conservative, bridges that layer only. With no
  // declared from/to this is an exporter fragment (duplicate VIA pads at
  // the same XY on complementary layers are one physical via); with a
  // declared but unresolvable endpoint it stays a partial span.
  const padRef = resolveOne(fallbackPadLayer);
  if (padRef.kind === 'invalid') return unknown(padRef.reason);
  if (padRef.kind === 'index') {
    if (fromLayer || toLayer) {
      return {
        layers: [conductorLayers[padRef.idx]],
        status: 'partial-span',
        kind: 'partial',
        reason: `partial span (${fromLayer ?? '?'} -> ${toLayer ?? '?'}); attached to pad layer ${conductorLayers[padRef.idx]} only`,
      };
    }
    return {
      layers: [conductorLayers[padRef.idx]],
      status: 'pad-layer',
      kind: 'fragment',
      reason: `associated with pad layer ${fallbackPadLayer} only (no full span declared)`,
    };
  }

  // Completely undeclared span: IPC-2581 shorthand assumption, labelled as
  // assumed (never explicit) and surfaced as a diagnostic by the caller.
  if (!fromLayer && !toLayer && !fallbackPadLayer) {
    return {
      layers: conductorLayers.slice(),
      status: 'assumed-through',
      kind: 'assumed',
      reason: 'no layer span declared; assumed through-via across all conductor layers',
    };
  }

  return unknown(`unresolvable span (${fromLayer ?? '?'} -> ${toLayer ?? '?'})`);
}

function distPointToSegSq(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const ex = px - x1;
    const ey = py - y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const rx = px - projX;
  const ry = py - projY;
  return rx * rx + ry * ry;
}

export function distPointToRingBoundary(px: number, py: number, ring: ReadonlyArray<{ x: number; y: number }>): number {
  let minSq = Infinity;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const dSq = distPointToSegSq(px, py, ring[j].x, ring[j].y, ring[i].x, ring[i].y);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

export interface OrientedRect {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  cos: number;
  sin: number;
}

export function pointToOrientedRectDist(px: number, py: number, r: OrientedRect): number {
  const dx = px - r.cx;
  const dy = py - r.cy;
  // Transform point into rectangle local frame (rotate by -theta).
  const lx = dx * r.cos + dy * r.sin;
  const ly = -dx * r.sin + dy * r.cos;
  const ox = Math.max(0, Math.abs(lx) - r.halfW);
  const oy = Math.max(0, Math.abs(ly) - r.halfH);
  return Math.hypot(ox, oy);
}

export function segmentToOrientedRectDist(
  x1: number, y1: number, x2: number, y2: number, r: OrientedRect,
): number {
  // Transform segment into rectangle local frame (axis-aligned box [-halfW..halfW] x [-halfH..halfH]).
  const dx1 = x1 - r.cx, dy1 = y1 - r.cy;
  const dx2 = x2 - r.cx, dy2 = y2 - r.cy;
  const ax1 = dx1 * r.cos + dy1 * r.sin;
  const ay1 = -dx1 * r.sin + dy1 * r.cos;
  const ax2 = dx2 * r.cos + dy2 * r.sin;
  const ay2 = -dx2 * r.sin + dy2 * r.cos;

  // Quick inside check for endpoints.
  if (Math.abs(ax1) <= r.halfW && Math.abs(ay1) <= r.halfH) return 0;
  if (Math.abs(ax2) <= r.halfW && Math.abs(ay2) <= r.halfH) return 0;

  // Exact distance to the 4 edges of the axis-aligned rect (also returns 0 if segment crosses rect).
  const seg = { x1: ax1, y1: ay1, x2: ax2, y2: ay2 };
  const e1 = segmentToSegmentDistance(seg, { x1: -r.halfW, y1: -r.halfH, x2: r.halfW, y2: -r.halfH });
  if (e1 === 0) return 0;
  const e2 = segmentToSegmentDistance(seg, { x1: r.halfW, y1: -r.halfH, x2: r.halfW, y2: r.halfH });
  if (e2 === 0) return 0;
  const e3 = segmentToSegmentDistance(seg, { x1: r.halfW, y1: r.halfH, x2: -r.halfW, y2: r.halfH });
  if (e3 === 0) return 0;
  const e4 = segmentToSegmentDistance(seg, { x1: -r.halfW, y1: r.halfH, x2: -r.halfW, y2: -r.halfH });
  return Math.min(e1, e2, e3, e4);
}


export function rectCorners(r: OrientedRect): Array<{ x: number; y: number }> {
  const local = [
    { x: -r.halfW, y: -r.halfH }, { x: r.halfW, y: -r.halfH },
    { x: r.halfW, y: r.halfH }, { x: -r.halfW, y: r.halfH },
  ];
  // Inverse of point transform: rotate by +theta.
  return local.map((pt) => ({
    x: r.cx + pt.x * r.cos - pt.y * r.sin,
    y: r.cy + pt.x * r.sin + pt.y * r.cos,
  }));
}

/** Exact distance between two oriented rectangles (0 when overlapping/touching). */
export function orientedRectDistance(a: OrientedRect, b: OrientedRect): number {
  const ca = rectCorners(a);
  const cb = rectCorners(b);
  if (ca.some((pt) => pointToOrientedRectDist(pt.x, pt.y, b) === 0)) return 0;
  if (cb.some((pt) => pointToOrientedRectDist(pt.x, pt.y, a) === 0)) return 0;
  let min = Infinity;
  for (let i = 0; i < 4; i++) {
    const a1 = ca[i], a2 = ca[(i + 1) % 4];
    for (let j = 0; j < 4; j++) {
      const b1 = cb[j], b2 = cb[(j + 1) % 4];
      const d = segmentToSegmentDistance(
        { x1: a1.x, y1: a1.y, x2: a2.x, y2: a2.y },
        { x1: b1.x, y1: b1.y, x2: b2.x, y2: b2.y },
      );
      if (d < min) min = d;
      if (min === 0) return 0;
    }
  }
  return min;
}

/**
 * Sagitta-bounded arc polyline (error <= ~0.001 mm unless segment cap hit).
 * Returns null when center is missing/degenerate (caller counts diagnostic).
 */
export function arcPolyline(t: {
  x1: number; y1: number; x2: number; y2: number;
  centerX?: number; centerY?: number; clockwise?: boolean;
}): { points: Array<{ x: number; y: number }>; capped: boolean } | null {
  if (t.centerX === undefined || t.centerY === undefined) return null;
  const cx = t.centerX, cy = t.centerY;
  const r = Math.hypot(t.x1 - cx, t.y1 - cy);
  if (r <= 1e-9) return null;
  if (t.clockwise === undefined) return null; // direction unknown: diagnostic, no guessed major arc
  const rEnd = Math.hypot(t.x2 - cx, t.y2 - cy);
  if (Math.abs(rEnd - r) > Math.max(0.01, r * 0.01)) return null; // inconsistent radii
  const a1 = Math.atan2(t.y1 - cy, t.x1 - cx);
  const a2 = Math.atan2(t.y2 - cy, t.x2 - cx);
  let delta = t.clockwise ? a1 - a2 : a2 - a1;
  while (delta < 0) delta += Math.PI * 2;
  while (delta > Math.PI * 2) delta -= Math.PI * 2;
  if (delta <= 1e-7 && Math.hypot(t.x2 - t.x1, t.y2 - t.y1) <= 1e-5) delta = Math.PI * 2;
  const eps = 0.001;
  const step = r > eps ? 2 * Math.acos(Math.max(-1, 1 - eps / r)) : Math.PI / 8;
  const wanted = Math.max(2, Math.ceil(delta / Math.max(step, 1e-6)));
  const capped = wanted > 720;
  const n = Math.min(720, wanted);
  const dir = t.clockwise ? -1 : 1;
  const points: Array<{ x: number; y: number }> = [{ x: t.x1, y: t.y1 }];
  for (let i = 1; i < n; i++) {
    const a = a1 + dir * (delta * i) / n;
    points.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  points.push({ x: t.x2, y: t.y2 });
  return { points, capped };
}

/**
 * Bounding box of an arc trace (centreline), for island bbox / Zoom
 * framing. The sampled arc polyline can miss the true bulge extremum
 * (segment cap on large radii, or no polyline at all when the centre /
 * direction is unusable), which would clip the arc when framing.
 * With a consistent centre + direction the exact cardinal extrema on
 * the swept arc are included; otherwise the chord bbox is padded by a
 * sagitta estimate (from centre+chord, or from arc length vs chord)
 * so framing still contains the likely bulge.
 */
export function arcTraceBboxMm(t: {
  x1: number; y1: number; x2: number; y2: number;
  centerX?: number; centerY?: number; clockwise?: boolean; lengthMm?: number;
}): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Math.min(t.x1, t.x2), maxX = Math.max(t.x1, t.x2);
  let minY = Math.min(t.y1, t.y2), maxY = Math.max(t.y1, t.y2);
  const chord = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
  const cx = t.centerX, cy = t.centerY;
  if (cx !== undefined && cy !== undefined && Number.isFinite(cx) && Number.isFinite(cy)) {
    const r1 = Math.hypot(t.x1 - cx, t.y1 - cy);
    const r2 = Math.hypot(t.x2 - cx, t.y2 - cy);
    const r = (r1 + r2) / 2;
    if (r > 1e-9 && t.clockwise !== undefined
      && Math.abs(r2 - r1) <= Math.max(0.01, r1 * 0.01)) {
      // Exact: endpoints plus any cardinal extremum the sweep passes.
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
      // Centre known but direction/radii unusable: pad by the minor-arc
      // sagitta on every side (bulge direction unknown).
      const half = Math.min(chord / 2, r);
      const sagitta = r - Math.sqrt(Math.max(0, r * r - half * half));
      const pad = Math.max(sagitta, 0.05);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
  }
  // No usable centre: estimate sagitta from arc length vs chord
  // (L ≈ chord + 8s²/(3·chord)); fall back to a small fixed margin.
  let pad = 0.1;
  if (t.lengthMm !== undefined && chord > 1e-9 && t.lengthMm > chord) {
    pad = Math.min(chord / 2, Math.sqrt((3 * chord * (t.lengthMm - chord)) / 8));
    pad = Math.max(pad, 0.05);
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function segEntryDistance(
  a: { x1: number; y1: number; x2: number; y2: number; points?: ReadonlyArray<{ x: number; y: number }> },
  b: { x1: number; y1: number; x2: number; y2: number; points?: ReadonlyArray<{ x: number; y: number }> },
  maxDist = Infinity,
): number {
  const pa = a.points ?? [{ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }];
  const pb = b.points ?? [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }];
  if (Number.isFinite(maxDist)) {
    const bb = (pts: ReadonlyArray<{ x: number; y: number }>) => ({
      minX: Math.min(...pts.map((q) => q.x)), maxX: Math.max(...pts.map((q) => q.x)),
      minY: Math.min(...pts.map((q) => q.y)), maxY: Math.max(...pts.map((q) => q.y)),
    });
    const ba = bb(pa), bbb = bb(pb);
    if (ba.maxX + maxDist < bbb.minX || bbb.maxX + maxDist < ba.minX ||
        ba.maxY + maxDist < bbb.minY || bbb.maxY + maxDist < ba.minY) return maxDist + 1;
  }
  let min = Infinity;
  for (let i = 0; i + 1 < pa.length; i++) {
    for (let j = 0; j + 1 < pb.length; j++) {
      const d = segmentToSegmentDistance(
        { x1: pa[i].x, y1: pa[i].y, x2: pa[i + 1].x, y2: pa[i + 1].y },
        { x1: pb[j].x, y1: pb[j].y, x2: pb[j + 1].x, y2: pb[j + 1].y },
      );
      if (d < min) min = d;
      if (min === 0) return 0;
    }
  }
  return min;
}

export function pointToSegEntryDistSq(
  x: number, y: number,
  seg: { x1: number; y1: number; x2: number; y2: number; points?: ReadonlyArray<{ x: number; y: number }> },
): number {
  const pts = seg.points ?? [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }];
  let min = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = distPointToSegSq(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    if (d < min) min = d;
  }
  return min;
}

export function rectToSegEntryDist(
  rect: OrientedRect,
  seg: { x1: number; y1: number; x2: number; y2: number; points?: ReadonlyArray<{ x: number; y: number }> },
): number {
  const pts = seg.points ?? [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }];
  let min = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = segmentToOrientedRectDist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rect);
    if (d < min) min = d;
    if (min === 0) return 0;
  }
  return min;
}

export interface PolyBox {
  id: number;
  layerName: string;
  net: string;
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  anchorKey: string;
}

export interface TraceSegEntry {
  id: number;
  layer: string;
  /** Polyline approximation for arcs (sagitta-bounded); undefined = straight. */
  points?: ReadonlyArray<{ x: number; y: number }>;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm: number;
  /** Radius tier of the half-width (radiusTier(widthMm / 2)), precomputed
   * so per-tier searches never recompute it per candidate. */
  tier: number;
  anchorKey: string;
}

export interface EndpointEntry {
  layer: string;
  /** All layers this endpoint is reachable from (span bridge / fragment
   * group registers one entry instead of one per layer). */
  layers?: readonly string[];
  x: number;
  y: number;
  /** Contact radius (never circumradius); rect endpoints use rect distance. */
  contactRadiusMm: number;
  /** Spatial extent (rect circumradius); drives radius-tier indexing. */
  searchRadiusMm: number;
  rect?: OrientedRect;
  anchorKey: string;
}

/** Radius tiers for spatial indexes: a query scans each tier with a radius
 * based on that tier's cap plus the querying feature's own radius, so one
 * large pad/trace on a net no longer inflates every small feature's search. */
export const RADIUS_TIER_CAPS_MM = [0.25, 0.5, 1, 2, 4] as const;
export function radiusTier(radiusMm: number): number {
  for (let i = 0; i < RADIUS_TIER_CAPS_MM.length; i++) {
    if (radiusMm <= RADIUS_TIER_CAPS_MM[i]) return i;
  }
  return RADIUS_TIER_CAPS_MM.length; // oversized: scanned as a list
}

export function pointExcludedByHole(
  x: number,
  y: number,
  layer: string,
  contactRadiusMm: number,
  holes: readonly PolyBox[],
  layerSides: Record<string, string>,
  rect?: OrientedRect,
  conductorLayers: readonly string[] = [],
): boolean {
  for (const h of holes) {
    if (layer !== '*' && !layersCompatible(layer, h.layerName, layerSides, conductorLayers)) continue;
    if (rect) {
      // Shape-aware: excluded only when the whole rect (corners + edge
      // midpoints + center) lies inside the cutout.
      const corners = rectCorners(rect);
      const samples = [{ x, y }, ...corners];
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        samples.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
      if (samples.every((pt) => pointInRing(pt.x, pt.y, h.points))) return true;
      continue;
    }
    if (x < h.minX || x > h.maxX || y < h.minY || y > h.maxY) continue;
    if (!pointInRing(x, y, h.points)) continue;
    if (contactRadiusMm <= 0 || distPointToRingBoundary(x, y, h.points) > contactRadiusMm + CONTACT_EPS_MM) {
      return true;
    }
  }
  return false;
}

export function pointInOrNearPolygon(
  x: number,
  y: number,
  poly: PolyBox,
  contactRadiusMm: number,
  cutoutHoles: readonly PolyBox[],
  layerSides: Record<string, string>,
  rect?: OrientedRect,
  searchRadiusMm: number = contactRadiusMm,
  conductorLayers: readonly string[] = [],
): boolean {
  // Bounding-box rejection uses the search (circum) radius so a rect corner
  // can still reach the polygon; contact tests below use contact radius/rect.
  const tol = Math.max(0, searchRadiusMm, contactRadiusMm) + CONTACT_EPS_MM;
  if (
    x < poly.minX - tol ||
    x > poly.maxX + tol ||
    y < poly.minY - tol ||
    y > poly.maxY + tol
  ) {
    return false;
  }
  if (cutoutHoles.length > 0) {
    // Shape samples: attach only if some sample lies in solid copper outside
    // every cutout (union of anti-pads counts, not just a single hole).
    const samples: Array<{ x: number; y: number }> = [{ x, y }];
    if (rect) {
      const corners = rectCorners(rect);
      samples.push(...corners);
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4];
        samples.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        samples.push({ x: x + (corners[i].x - x) / 2, y: y + (corners[i].y - y) / 2 });
      }
    } else if (contactRadiusMm > 0) {
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        samples.push({ x: x + contactRadiusMm * Math.cos(ang), y: y + contactRadiusMm * Math.sin(ang) });
        samples.push({ x: x + (contactRadiusMm / 2) * Math.cos(ang), y: y + (contactRadiusMm / 2) * Math.sin(ang) });
      }
    }
    // Pre-filter cutouts by bbox against the tol square around (x, y):
    // tol is the search radius (+ eps), so every sample lies inside
    // [x-tol, x+tol] x [y-tol, y+tol] and a hole whose bbox misses that
    // square cannot contain any sample. Exact, not point-only.
    const relevantHoles = cutoutHoles.filter(
      (h) => layersCompatible(poly.layerName, h.layerName, layerSides, conductorLayers) &&
        h.maxX >= x - tol && h.minX <= x + tol &&
        h.maxY >= y - tol && h.minY <= y + tol,
    );
    const insideHole = (px: number, py: number) => relevantHoles.some(
      (h) => pointInRing(px, py, h.points),
    );
    if (samples.some((pt) => pointInRing(pt.x, pt.y, poly.points) && !insideHole(pt.x, pt.y))) return true;
    if (samples.every((pt) => insideHole(pt.x, pt.y))) return false;
    if (pointExcludedByHole(x, y, poly.layerName, contactRadiusMm, relevantHoles, layerSides, rect, conductorLayers)) return false;
  }
  const pts = poly.points;
  if (rect) {
    if (pointInRing(x, y, pts)) return true;
    if (rectCorners(rect).some((pt) => pointInRing(pt.x, pt.y, pts))) return true;
    if (pts.some((pt) => pointToOrientedRectDist(pt.x, pt.y, rect) <= CONTACT_EPS_MM)) return true;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if (segmentToOrientedRectDist(pts[j].x, pts[j].y, pts[i].x, pts[i].y, rect) <= CONTACT_EPS_MM) return true;
    }
    return false;
  }
  if (pointInRing(x, y, pts)) return true;
  const contactTol = Math.max(0, contactRadiusMm) + CONTACT_EPS_MM;
  const tolSq = contactTol * contactTol;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    if (distPointToSegSq(x, y, pts[j].x, pts[j].y, pts[i].x, pts[i].y) <= tolSq) {
      return true;
    }
  }
  return false;
}

/** Parameter t along segment p->p+r where it intersects q->q+s, or null. */
export function segIntersectT(
  px: number, py: number, rx: number, ry: number,
  qx: number, qy: number, sx: number, sy: number,
): number | null {
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) <= 1e-12) return null;
  const t = ((qx - px) * sy - (qy - py) * sx) / denom;
  const u = ((qx - px) * ry - (qy - py) * rx) / denom;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return Math.max(0, Math.min(1, t));
}

/**
 * Polygon overlap outside cutouts: sample each edge at midpoints between
 * critical parameters (intersections with the other polygon and with every
 * cutout), so overlap that exists only inside an anti-pad does not union.
 */
export function polygonsOverlapOutsideCutouts(
  a: PolyBox,
  b: PolyBox,
  cutoutHoles: readonly PolyBox[],
  layerSides: Record<string, string>,
  conductorLayers: readonly string[] = [],
): boolean {
  const inBothOutsideHole = (x: number, y: number): boolean =>
    pointInOrNearPolygon(x, y, a, 0, cutoutHoles, layerSides, undefined, 0, conductorLayers) &&
    pointInOrNearPolygon(x, y, b, 0, cutoutHoles, layerSides, undefined, 0, conductorLayers);
  if (a.points.some((pt) => inBothOutsideHole(pt.x, pt.y))) return true;
  if (b.points.some((pt) => inBothOutsideHole(pt.x, pt.y))) return true;
  const relevantHoles = cutoutHoles.filter(
    (h) => layersCompatible(a.layerName, h.layerName, layerSides, conductorLayers) &&
      h.maxX >= Math.min(a.minX, b.minX) && h.minX <= Math.max(a.maxX, b.maxX) &&
      h.maxY >= Math.min(a.minY, b.minY) && h.minY <= Math.max(a.maxY, b.maxY),
  );
  const edgeSample = (poly: PolyBox, other: PolyBox): boolean => {
    const pts = poly.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const p = pts[j], q = pts[i];
      const rx = q.x - p.x, ry = q.y - p.y;
      const ts = [0, 1];
      const collect = (ring: ReadonlyArray<{ x: number; y: number }>) => {
        for (let k = 0, l = ring.length - 1; k < ring.length; l = k++) {
          const t = segIntersectT(p.x, p.y, rx, ry, ring[l].x, ring[l].y, ring[k].x - ring[l].x, ring[k].y - ring[l].y);
          if (t !== null) ts.push(t);
        }
      };
      collect(other.points);
      for (const h of relevantHoles) collect(h.points);
      ts.sort((m, n) => m - n);
      for (let k = 0; k + 1 < ts.length; k++) {
        const tm = (ts[k] + ts[k + 1]) / 2;
        if (inBothOutsideHole(p.x + rx * tm, p.y + ry * tm)) return true;
      }
      // Touching at a point/edge endpoint outside cutouts also connects.
      for (const t of ts) {
        if (inBothOutsideHole(p.x + rx * t, p.y + ry * t)) return true;
      }
    }
    return false;
  };
  return edgeSample(a, b) || edgeSample(b, a);
}

/**
 * Resolve a layer name to a conductor index for compatibility checks.
 * Exact conductor names win; vendor pad/drill aliases resolve by encoded
 * index (`top_pads_2` is layer 2, `bot_pads_27` is layer 27 -- never by
 * side alone, which would leak a blind/partial via to the opposite outer
 * layer). Unindexed `top_pads`/`bot_pads` resolve to first/last conductor.
 * Returns null when unresolvable, -1 when an encoded index is out of range.
 */
/**
 * Memoized by conductor-layer array identity + raw name: a board has only a
 * handful of distinct layer names but millions of candidate pairs, so the
 * regex/findIndex resolution below must run once per name, not per pair.
 * Conductor arrays are treated as immutable (geometry builds them once);
 * a fresh array simply gets a fresh cache. WeakMap lets board caches be
 * collected with their geometry.
 */
const layerIndexCache = new WeakMap<readonly string[], Map<string, number | null>>();

export function resolveLayerIndexForCompat(
  name: string,
  conductorLayers: readonly string[],
): number | null {
  let byName = layerIndexCache.get(conductorLayers);
  if (!byName) {
    byName = new Map();
    layerIndexCache.set(conductorLayers, byName);
  }
  const hit = byName.get(name);
  if (hit !== undefined) return hit;
  const resolved = resolveLayerIndexForCompatUncached(name, conductorLayers);
  byName.set(name, resolved);
  return resolved;
}

function resolveLayerIndexForCompatUncached(
  name: string,
  conductorLayers: readonly string[],
): number | null {
  const n = conductorLayers.length;
  if (!name || n === 0) return null;
  const low = name.trim().toLowerCase();
  // Pad/drill aliases carry their layer in the name; that encoding wins
  // even when an exporter also lists the alias itself among conductor
  // layers (e.g. `top_pads_1` appended after TOP/BOTTOM is still layer 1).
  const aliasIdx =
    /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via)_?(\d+)(?:[^0-9]|$)/.exec(low);
  if (aliasIdx) {
    const idx = Number(aliasIdx[1]);
    return idx >= 1 && idx <= n ? idx - 1 : -1;
  }
  if (/^(?:top_pads|pads_top)(?:_|$)/.test(low)) return 0;
  if (/^(?:bot_pads|bottom_pads|pads_bot|pads_bottom)(?:_|$)/.test(low)) return n - 1;
  const exact = conductorLayers.findIndex((l) => l.toLowerCase() === low);
  if (exact >= 0) return exact;
  if (low === 'f.cu' || low === 'top' || low === 'gtl') return 0;
  if (low === 'b.cu' || low === 'bot' || low === 'bottom' || low === 'gbl') return n - 1;
  const inMatch = /(?:^|[^a-z])(?:in|inner)_?(\d+)(?:\.cu|[^0-9]|$)/.exec(low);
  if (inMatch) {
    const num = Number(inMatch[1]);
    return num >= 1 && num + 1 <= n ? num : -1;
  }
  const idxMatch =
    /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via|layer|cu)_?(\d+)(?:[^0-9]|$)/.exec(low) ??
    /(?:^|[^a-z])l(\d+)(?:\.cu|[^0-9]|$)/.exec(low);
  if (idxMatch) {
    const idx = Number(idxMatch[1]);
    return idx >= 1 && idx <= n ? idx - 1 : -1;
  }
  if (/^top(?:_|$)/.test(low)) return 0;
  if (/^(?:bot|bottom)(?:_|$)/.test(low)) return n - 1;
  return null;
}

const NO_CONDUCTOR_LAYERS: readonly string[] = [];

export function layersCompatible(
  a: string,
  b: string,
  layerSides: Record<string, string>,
  conductorLayers: readonly string[] = NO_CONDUCTOR_LAYERS,
): boolean {
  if (!a || !b || a === '*' || b === '*' || a === b) return true;
  const idxA = resolveLayerIndexForCompat(a, conductorLayers);
  const idxB = resolveLayerIndexForCompat(b, conductorLayers);
  // An encoded index outside the stackup never matches another layer.
  if (idxA === -1 || idxB === -1) return false;
  if (idxA !== null && idxB !== null) return idxA === idxB;
  // One side unresolvable: fall back to side matching only for pad-layer
  // aliases with no encoded index (indexed aliases resolved above).
  if (/pads/i.test(a) || /pads/i.test(b)) {
    const sideA = layerSides[a]?.toUpperCase();
    const sideB = layerSides[b]?.toUpperCase();
    if ((sideA === 'TOP' || sideA === 'BOTTOM') && sideA === sideB) return true;
  }
  return false;
}

/**
 * Exact Amanatides & Woo DDA grid traversal: visits every grid cell intersected
 * by the line segment (x1, y1) -> (x2, y2), never skipping corner-clipped cells.
 */
export function walkSegmentGridCells(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cellSize: number,
  visit: (bx: number, by: number) => void,
): void {
  let bx = Math.floor(x1 / cellSize);
  let by = Math.floor(y1 / cellSize);
  const endBx = Math.floor(x2 / cellSize);
  const endBy = Math.floor(y2 / cellSize);
  visit(bx, by);
  if (bx === endBx && by === endBy) return;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(cellSize / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(cellSize / dy) : Infinity;
  let tMaxX = stepX > 0
    ? ((bx + 1) * cellSize - x1) / dx
    : stepX < 0
      ? (bx * cellSize - x1) / dx
      : Infinity;
  let tMaxY = stepY > 0
    ? ((by + 1) * cellSize - y1) / dy
    : stepY < 0
      ? (by * cellSize - y1) / dy
      : Infinity;

  // Guard against degenerate floating-point drift on very long segments.
  const maxSteps = Math.abs(endBx - bx) + Math.abs(endBy - by) + 4;
  for (let i = 0; i < maxSteps; i++) {
    if (bx === endBx && by === endBy) break;
    if (tMaxX < tMaxY) {
      tMaxX += tDeltaX;
      bx += stepX;
    } else if (tMaxY < tMaxX) {
      tMaxY += tDeltaY;
      by += stepY;
    } else {
      // Exact corner crossing: visit both adjacent orthogonal cells before stepping diagonally.
      visit(bx + stepX, by);
      visit(bx, by + stepY);
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
      bx += stepX;
      by += stepY;
    }
    visit(bx, by);
  }
}
