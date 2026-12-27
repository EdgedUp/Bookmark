import type { IpcBoardGeometry, IpcTraceSegment } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { SpatialIndex, type SpatialEntry } from '../../core/spatialIndex';
import { escapeCsvCell } from '../../utils/activeBomHandoff';

export type DrcPresetId = 'standard' | 'advanced' | 'aerospace';

export type DrcRuleId =
  | 'annular-ring'
  | 'trace-clearance'
  | 'drill-clearance'
  | 'hole-clearance'
  | 'thermal-relief'
  | 'edge-clearance'
  | 'trace-width'
  | 'component-overlap'
  | 'floating-copper'
  | 'single-pin-net'
  | 'unrouted-net';

export interface DrcRuleConfig {
  minAnnularRingMm: number;
  minTraceClearanceMm: number;
  minEdgeClearanceMm: number;
  minTraceWidthMm: number;
  minComponentClearanceMm: number;
  minHoleToHoleMm?: number;
  maxViolations: number;
  maxPerRule?: number;
  disabledRules?: readonly DrcRuleId[];
}

export const ALL_DRC_RULES: ReadonlyArray<{ id: DrcRuleId; label: string }> = [
  { id: 'annular-ring', label: 'Annular Ring' },
  { id: 'trace-clearance', label: 'Trace Clearance' },
  { id: 'drill-clearance', label: 'Drill Clearance' },
  { id: 'hole-clearance', label: 'Hole-to-Hole Wall' },
  { id: 'thermal-relief', label: 'Thermal Relief' },
  { id: 'edge-clearance', label: 'Board Edge' },
  { id: 'trace-width', label: 'Trace Width' },
  { id: 'component-overlap', label: 'Component Overlap' },
  { id: 'floating-copper', label: 'Floating Copper' },
  { id: 'single-pin-net', label: 'Single-Pin Net' },
  { id: 'unrouted-net', label: 'Unrouted Net' },
];

const DUMMY_NET_RE = /^(?:\$NONE\$|NONE|NC|NC[_-].*|NO[_-]?CONNECT.*|UNCONNECTED.*|DUMMY.*)$/i;

export function isDummyNetName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return DUMMY_NET_RE.test(trimmed);
}

export const DRC_PRESETS: Readonly<Record<DrcPresetId, { label: string; config: DrcRuleConfig }>> = {
  standard: {
    label: 'Standard (6/6 mil)',
    config: {
      minAnnularRingMm: 0.125,
      minTraceClearanceMm: 0.15,
      minEdgeClearanceMm: 0.3,
      minTraceWidthMm: 0.15,
      minComponentClearanceMm: 0.1,
      minHoleToHoleMm: 0.25,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
  advanced: {
    label: 'HDI / Fine (4/4 mil)',
    config: {
      minAnnularRingMm: 0.08,
      minTraceClearanceMm: 0.1,
      minEdgeClearanceMm: 0.2,
      minTraceWidthMm: 0.1,
      minComponentClearanceMm: 0.05,
      minHoleToHoleMm: 0.2,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
  aerospace: {
    label: 'IPC Class 3 (Aero)',
    config: {
      minAnnularRingMm: 0.15,
      minTraceClearanceMm: 0.2,
      minEdgeClearanceMm: 0.5,
      minTraceWidthMm: 0.18,
      minComponentClearanceMm: 0.25,
      minHoleToHoleMm: 0.35,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
};

export interface DrcViolation {
  id: string;
  rule: DrcRuleId;
  severity: 'error' | 'warning';
  message: string;
  measuredMm?: number;
  limitMm?: number;
  layerName?: string;
  netName?: string;
  xMm?: number;
  yMm?: number;
  targetIds: string[];
}

export interface DrcReport {
  checkedTraces: number;
  checkedHoles: number;
  checkedComponents: number;
  checkedNets: number;
  errorCount: number;
  warningCount: number;
  truncated: boolean;
  elapsedMs: number;
  violations: DrcViolation[];
}

export function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const o1 = orient(ax, ay, bx, by, cx, cy);
  const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay);
  const o4 = orient(cx, cy, dx, dy, bx, by);
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

export function segmentToSegmentDist(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): number {
  if (segmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4)) return 0;
  return Math.min(
    pointToSegmentDist(x1, y1, x3, y3, x4, y4),
    pointToSegmentDist(x2, y2, x3, y3, x4, y4),
    pointToSegmentDist(x3, y3, x1, y1, x2, y2),
    pointToSegmentDist(x4, y4, x1, y1, x2, y2),
  );
}

export function pointToPolygonEdgeDist(
  px: number,
  py: number,
  poly: ReadonlyArray<{ x: number; y: number }>,
): number {
  if (poly.length < 2) return Infinity;
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const d = pointToSegmentDist(px, py, a.x, a.y, b.x, b.y);
    if (d < minD) minD = d;
  }
  return minD;
}

export function pointInPolygon(
  px: number,
  py: number,
  poly: ReadonlyArray<{ x: number; y: number }>,
): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function runDrcChecks(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
): DrcReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const errorViolations: DrcViolation[] = [];
  const warningViolations: DrcViolation[] = [];
  let truncated = false;
  let errorCount = 0;
  let warningCount = 0;
  let nextId = 1;

  const disabledRuleSet = new Set<DrcRuleId>(config.disabledRules ?? []);
  const maxPerRule = config.maxPerRule ?? 60;
  const perRuleStored = new Map<DrcRuleId, number>();

  const push = (v: Omit<DrcViolation, 'id'>) => {
    if (disabledRuleSet.has(v.rule)) return;
    const id = `drc-${nextId++}`;
    const storedForRule = perRuleStored.get(v.rule) ?? 0;
    if (v.severity === 'error') {
      errorCount++;
      if (storedForRule < maxPerRule && errorViolations.length < config.maxViolations) {
        errorViolations.push({ ...v, id });
        perRuleStored.set(v.rule, storedForRule + 1);
      } else {
        truncated = true;
      }
    } else {
      warningCount++;
      if (storedForRule < maxPerRule && warningViolations.length < config.maxViolations) {
        warningViolations.push({ ...v, id });
        perRuleStored.set(v.rule, storedForRule + 1);
      } else {
        truncated = true;
      }
    }
  };

  // 1. Annular Ring Check
  for (const h of geometry.holes) {
    if (h.padDiameterMm === null) continue;
    const isPlated = h.platingStatus.includes('VIA') || h.platingStatus === 'PLATED';
    if (!isPlated) continue;
    const ring = (h.padDiameterMm - h.diameterMm) / 2;
    if (ring < config.minAnnularRingMm - 1e-5) {
      push({
        rule: 'annular-ring',
        severity: ring <= 0 ? 'error' : 'warning',
        message: `Hole ${h.name || 'via'} annular ring ${ring.toFixed(3)} mm < ${config.minAnnularRingMm.toFixed(3)} mm`,
        measuredMm: ring,
        limitMm: config.minAnnularRingMm,
        netName: h.net || undefined,
        xMm: h.x,
        yMm: h.y,
        targetIds: h.net ? [`net/${h.net}`] : [],
      });
    }
  }

  // 2. Minimum Trace Width & Floating Copper Check
  const netTraceCounts = new Map<string, number>();
  const hasProfile = geometry.profileOutline.length >= 3;
  let profileMinX = Infinity;
  let profileMaxX = -Infinity;
  let profileMinY = Infinity;
  let profileMaxY = -Infinity;
  if (hasProfile) {
    for (const p of geometry.profileOutline) {
      if (p.x < profileMinX) profileMinX = p.x;
      if (p.x > profileMaxX) profileMaxX = p.x;
      if (p.y < profileMinY) profileMinY = p.y;
      if (p.y > profileMaxY) profileMaxY = p.y;
    }
  }
  const isPointInsideBoard = (x: number, y: number): boolean => {
    if (!hasProfile) return true;
    if (x < profileMinX || x > profileMaxX || y < profileMinY || y > profileMaxY) return false;
    return pointInPolygon(x, y, geometry.profileOutline);
  };
  for (const seg of geometry.traces) {
    if (seg.net) {
      netTraceCounts.set(seg.net, (netTraceCounts.get(seg.net) ?? 0) + 1);
    } else {
      const midX = (seg.x1 + seg.x2) / 2;
      const midY = (seg.y1 + seg.y2) / 2;
      // Ignore unassigned copper text/legend artwork placed completely outside the board outline.
      if (
        !hasProfile ||
        isPointInsideBoard(seg.x1, seg.y1) ||
        isPointInsideBoard(seg.x2, seg.y2) ||
        isPointInsideBoard(midX, midY)
      ) {
        push({
          rule: 'floating-copper',
          severity: 'warning',
          message: `Unassigned copper segment on ${seg.layerName} (${seg.lengthMm.toFixed(2)} mm)`,
          layerName: seg.layerName,
          xMm: midX,
          yMm: midY,
          targetIds: [],
        });
      }
    }

    if (seg.widthMm < config.minTraceWidthMm - 1e-5) {
      push({
        rule: 'trace-width',
        severity: 'warning',
        message: `Trace width ${seg.widthMm.toFixed(3)} mm on ${seg.layerName} < ${config.minTraceWidthMm.toFixed(3)} mm`,
        measuredMm: seg.widthMm,
        limitMm: config.minTraceWidthMm,
        layerName: seg.layerName,
        netName: seg.net || undefined,
        xMm: (seg.x1 + seg.x2) / 2,
        yMm: (seg.y1 + seg.y2) / 2,
        targetIds: seg.net ? [`net/${seg.net}`] : [],
      });
    }
  }

  // 3. Board-Edge Clearance Check (Traces & Holes vs Profile Polygon)
  if (geometry.profileOutline.length >= 3) {
    const poly = geometry.profileOutline;
    const segmentToPolygonEdgeDist = (x1: number, y1: number, x2: number, y2: number): number => {
      let minD = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const d = segmentToSegmentDist(x1, y1, x2, y2, a.x, a.y, b.x, b.y);
        if (d < minD) minD = d;
        if (minD === 0) return 0;
      }
      return minD;
    };
    for (const seg of geometry.traces) {
      const midX = (seg.x1 + seg.x2) / 2;
      const midY = (seg.y1 + seg.y2) / 2;
      const edgeDist = segmentToPolygonEdgeDist(seg.x1, seg.y1, seg.x2, seg.y2) - seg.widthMm / 2;
      if (edgeDist < config.minEdgeClearanceMm - 1e-5) {
        push({
          rule: 'edge-clearance',
          severity: edgeDist < 0.05 ? 'error' : 'warning',
          message: `Trace edge clearance ${Math.max(0, edgeDist).toFixed(3)} mm on ${seg.layerName} < ${config.minEdgeClearanceMm.toFixed(3)} mm`,
          measuredMm: Math.max(0, edgeDist),
          limitMm: config.minEdgeClearanceMm,
          layerName: seg.layerName,
          netName: seg.net || undefined,
          xMm: midX,
          yMm: midY,
          targetIds: seg.net ? [`net/${seg.net}`] : [],
        });
      }
    }
    for (const h of geometry.holes) {
      const holeRadius = Math.max(h.diameterMm, h.padDiameterMm ?? 0) / 2;
      const edgeDist = pointToPolygonEdgeDist(h.x, h.y, poly) - holeRadius;
      if (edgeDist < config.minEdgeClearanceMm - 1e-5) {
        push({
          rule: 'edge-clearance',
          severity: edgeDist < 0.05 ? 'error' : 'warning',
          message: `Hole ${h.name || 'via'} edge clearance ${Math.max(0, edgeDist).toFixed(3)} mm < ${config.minEdgeClearanceMm.toFixed(3)} mm`,
          measuredMm: Math.max(0, edgeDist),
          limitMm: config.minEdgeClearanceMm,
          netName: h.net || undefined,
          xMm: h.x,
          yMm: h.y,
          targetIds: h.net ? [`net/${h.net}`] : [],
        });
      }
    }
  }

  // 4. Trace-to-Trace Clearance Check per Conductor Layer via SpatialIndex R-Tree
  // Arc segments with center/direction metadata are sampled into short chords
  // so curved routing clearances are accurate rather than chord-approximated.
  const expandSegment = (seg: IpcTraceSegment): IpcTraceSegment[] => {
    if (!seg.isArc || seg.centerX === undefined || seg.centerY === undefined) return [seg];
    const cx = seg.centerX;
    const cy = seg.centerY;
    const r = Math.hypot(seg.x1 - cx, seg.y1 - cy);
    if (r <= 1e-6) return [seg];
    const a1 = Math.atan2(seg.y1 - cy, seg.x1 - cx);
    const a2 = Math.atan2(seg.y2 - cy, seg.x2 - cx);
    let delta = seg.clockwise ? a1 - a2 : a2 - a1;
    while (delta < 0) delta += Math.PI * 2;
    while (delta > Math.PI * 2) delta -= Math.PI * 2;
    const steps = Math.max(2, Math.min(24, Math.ceil(delta / (Math.PI / 12))));
    const out: IpcTraceSegment[] = [];
    let px = seg.x1;
    let py = seg.y1;
    for (let s = 1; s <= steps; s++) {
      const ang = seg.clockwise ? a1 - (delta * s) / steps : a1 + (delta * s) / steps;
      const nx = s === steps ? seg.x2 : cx + r * Math.cos(ang);
      const ny = s === steps ? seg.y2 : cy + r * Math.sin(ang);
      out.push({
        ...seg,
        x1: px,
        y1: py,
        x2: nx,
        y2: ny,
        lengthMm: Math.hypot(nx - px, ny - py),
        isArc: false,
      });
      px = nx;
      py = ny;
    }
    return out;
  };

  const byLayer = new Map<string, IpcTraceSegment[]>();
  for (const seg of geometry.traces) {
    const list = byLayer.get(seg.layerName) ?? [];
    for (const part of expandSegment(seg)) list.push(part);
    byLayer.set(seg.layerName, list);
  }
  // Polygon-to-pad clearance for solid copper pours, respecting anti-pad cutout holes (isHole) on every layer.
  if (geometry.polygons?.length && geometry.pads.length) {
    type HoleEntry = {
      points: ReadonlyArray<{ x: number; y: number }>;
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    };
    const holesByLayer = new Map<string, HoleEntry[]>();
    for (const h of geometry.polygons) {
      if (!h.isHole || h.points.length < 3) continue;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of h.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      const arr = holesByLayer.get(h.layerName) ?? [];
      arr.push({ points: h.points, minX, minY, maxX, maxY });
      holesByLayer.set(h.layerName, arr);
    }

    for (const p of geometry.polygons) {
      if (p.isHole || !p.net || p.points.length < 3) continue;
      let pMinX = Infinity;
      let pMinY = Infinity;
      let pMaxX = -Infinity;
      let pMaxY = -Infinity;
      for (const pt of p.points) {
        if (pt.x < pMinX) pMinX = pt.x;
        if (pt.y < pMinY) pMinY = pt.y;
        if (pt.x > pMaxX) pMaxX = pt.x;
        if (pt.y > pMaxY) pMaxY = pt.y;
      }
      const layerHoles = holesByLayer.get(p.layerName) ?? [];
      const padTol = config.minTraceClearanceMm + 0.5;
      for (const pad of geometry.pads) {
        if (!pad.net || pad.net === p.net) continue;
        if (pad.layerName && pad.layerName !== p.layerName) continue;
        if (
          pad.x < pMinX - padTol ||
          pad.x > pMaxX + padTol ||
          pad.y < pMinY - padTol ||
          pad.y > pMaxY + padTol
        ) {
          continue;
        }

        let inCutout: HoleEntry | null = null;
        for (const h of layerHoles) {
          if (pad.x < h.minX || pad.x > h.maxX || pad.y < h.minY || pad.y > h.maxY) continue;
          if (pointInPolygon(pad.x, pad.y, h.points)) {
            inCutout = h;
            break;
          }
        }

        let edgeDist: number;
        if (inCutout) {
          edgeDist = pointToPolygonEdgeDist(pad.x, pad.y, inCutout.points) - pad.diameterMm / 2;
        } else if (pointInPolygon(pad.x, pad.y, p.points)) {
          edgeDist = -(pointToPolygonEdgeDist(pad.x, pad.y, p.points) + pad.diameterMm / 2);
        } else {
          edgeDist = pointToPolygonEdgeDist(pad.x, pad.y, p.points) - pad.diameterMm / 2;
        }

        if (edgeDist < config.minTraceClearanceMm - 1e-5) {
          push({
            rule: 'trace-clearance',
            severity: edgeDist < 0 ? 'error' : 'warning',
            message: `Pad (${pad.net}) clearance ${Math.max(0, edgeDist).toFixed(3)} mm to polygon (${p.net}) on ${p.layerName} < ${config.minTraceClearanceMm.toFixed(3)} mm`,
            measuredMm: Math.max(0, edgeDist),
            limitMm: config.minTraceClearanceMm,
            layerName: p.layerName,
            netName: pad.net,
            xMm: pad.x,
            yMm: pad.y,
            targetIds: [`net/${pad.net}`, `net/${p.net}`],
          });
        }
      }
    }
  }
  const clearancePad = config.minTraceClearanceMm + 0.5;
  for (const [layerName, segs] of byLayer.entries()) {
    const indexed: SpatialEntry<{ idx: number; seg: IpcTraceSegment }>[] = segs.map((seg, idx) => ({
      minX: Math.min(seg.x1, seg.x2) - seg.widthMm / 2,
      minY: Math.min(seg.y1, seg.y2) - seg.widthMm / 2,
      maxX: Math.max(seg.x1, seg.x2) + seg.widthMm / 2,
      maxY: Math.max(seg.y1, seg.y2) + seg.widthMm / 2,
      item: { idx, seg },
    }));
    const tree = SpatialIndex.bulkLoad(indexed);
    for (let i = 0; i < indexed.length; i++) {
      const a = indexed[i];
      const candidates = tree.search({
        minX: a.minX - clearancePad,
        minY: a.minY - clearancePad,
        maxX: a.maxX + clearancePad,
        maxY: a.maxY + clearancePad,
      });
      for (const b of candidates) {
        if (b.item.idx <= i) continue;
        const sa = a.item.seg;
        const sb = b.item.seg;
        if (!sa.net || !sb.net || sa.net === sb.net) continue;
        const centerDist = segmentToSegmentDist(sa.x1, sa.y1, sa.x2, sa.y2, sb.x1, sb.y1, sb.x2, sb.y2);
        const gap = centerDist - (sa.widthMm + sb.widthMm) / 2;
        if (gap < config.minTraceClearanceMm - 1e-5) {
          push({
            rule: 'trace-clearance',
            severity: gap < config.minTraceClearanceMm * 0.6 ? 'error' : 'warning',
            message: `Clearance ${Math.max(0, gap).toFixed(3)} mm between ${sa.net} and ${sb.net} on ${layerName} < ${config.minTraceClearanceMm.toFixed(3)} mm`,
            measuredMm: Math.max(0, gap),
            limitMm: config.minTraceClearanceMm,
            layerName,
            netName: sa.net,
            xMm: (sa.x1 + sb.x1) / 2,
            yMm: (sa.y1 + sb.y1) / 2,
            targetIds: [`net/${sa.net}`, `net/${sb.net}`],
          });
        }
      }
    }

    // Precompute vertical layer-span index map for blind/buried/back-drill filtering
    // (holes without fromLayer/toLayer default to full through-hole span).
    const conductorLayerOrder = new Map<string, number>();
    geometry.conductorLayers.forEach((name, idx) => {
      conductorLayerOrder.set(name.toLowerCase(), idx);
    });
    const lastLayerIdx = Math.max(0, geometry.conductorLayers.length - 1);
    const resolveHoleSpan = (h: (typeof geometry.holes)[number]): [number, number] => {
      if (!h.fromLayer && !h.toLayer) return [0, lastLayerIdx];
      const i1 = h.fromLayer ? conductorLayerOrder.get(h.fromLayer.toLowerCase()) : undefined;
      const i2 = h.toLayer ? conductorLayerOrder.get(h.toLayer.toLowerCase()) : undefined;
      if (i1 === undefined && i2 === undefined) return [0, lastLayerIdx];
      if (i1 !== undefined && i2 === undefined) return [i1, i1];
      if (i1 === undefined && i2 !== undefined) return [i2, i2];
      return [Math.min(i1!, i2!), Math.max(i1!, i2!)];
    };
    const holeSpansLayer = (h: (typeof geometry.holes)[number], targetLayer: string): boolean => {
      if (!h.fromLayer && !h.toLayer) return true;
      const idx = conductorLayerOrder.get(targetLayer.toLowerCase());
      if (idx === undefined) return true;
      const [lo, hi] = resolveHoleSpan(h);
      return idx >= lo && idx <= hi;
    };
    const formatHoleSpan = (h: (typeof geometry.holes)[number]): string => {
      if (!h.fromLayer && !h.toLayer) return '[TH]';
      return `[${h.fromLayer ?? '?'}–${h.toLayer ?? '?'}]`;
    };

    // Drill / via hole-to-copper trace clearance on this layer (NPTH checked against all nets).
    // Only holes whose vertical span intersects `layerName` are checked, and multi-segment
    // collisions for the same (hole, layer, traceNet) are deduplicated to the worst-case gap.
    if (geometry.holes.length > 0 && indexed.length > 0) {
      for (let hIdx = 0; hIdx < geometry.holes.length; hIdx++) {
        const h = geometry.holes[hIdx];
        if (!holeSpansLayer(h, layerName)) continue;
        const holeRadius = h.diameterMm / 2;
        if (holeRadius <= 0) continue;
        const candidates = tree.search({
          minX: h.x - holeRadius - clearancePad,
          minY: h.y - holeRadius - clearancePad,
          maxX: h.x + holeRadius + clearancePad,
          maxY: h.y + holeRadius + clearancePad,
        });
        const isNonPlated = !h.net || h.platingStatus === 'NONPLATED';
        const worstByNet = new Map<string, { seg: IpcTraceSegment; gap: number }>();
        for (const cand of candidates) {
          const seg = cand.item.seg;
          if (!isNonPlated && h.net && seg.net && h.net === seg.net) continue;
          const gap =
            pointToSegmentDist(h.x, h.y, seg.x1, seg.y1, seg.x2, seg.y2) -
            holeRadius -
            seg.widthMm / 2;
          if (gap < config.minTraceClearanceMm - 1e-5) {
            const netKey = seg.net || '__unassigned__';
            const prev = worstByNet.get(netKey);
            if (!prev || gap < prev.gap) worstByNet.set(netKey, { seg, gap });
          }
        }
        const spanTag = formatHoleSpan(h);
        for (const { seg, gap } of worstByNet.values()) {
          const detail =
            gap < 0
              ? `overlap ${Math.abs(gap).toFixed(3)} mm`
              : `clearance ${gap.toFixed(3)} mm`;
          push({
            rule: 'drill-clearance',
            severity: gap < config.minTraceClearanceMm * 0.5 ? 'error' : 'warning',
            message: `${h.net ? `Via/Hole (${h.net})` : 'NPTH drill'} ${spanTag} ${detail} to ${seg.net || 'copper'} on ${layerName} < ${config.minTraceClearanceMm.toFixed(3)} mm`,
            measuredMm: Math.max(0, gap),
            limitMm: config.minTraceClearanceMm,
            layerName,
            netName: seg.net || h.net || undefined,
            xMm: h.x,
            yMm: h.y,
            targetIds: [
              seg.net ? `net/${seg.net}` : '',
              h.net ? `net/${h.net}` : '',
            ].filter(Boolean),
          });
        }
      }
    }
  }

  // 4b. Via-to-via / hole-to-hole wall spacing check (prevents drill breakout during fabrication)
  const minHoleToHoleMm = config.minHoleToHoleMm ?? 0.25;
  const orderMap4b = new Map<string, number>();
  geometry.conductorLayers.forEach((name, idx) => orderMap4b.set(name.toLowerCase(), idx));
  const lastIdx4b = Math.max(0, geometry.conductorLayers.length - 1);
  const spanOf = (h: (typeof geometry.holes)[number]): [number, number] => {
    if (!h.fromLayer && !h.toLayer) return [0, lastIdx4b];
    const i1 = h.fromLayer ? orderMap4b.get(h.fromLayer.toLowerCase()) : undefined;
    const i2 = h.toLayer ? orderMap4b.get(h.toLayer.toLowerCase()) : undefined;
    if (i1 === undefined && i2 === undefined) return [0, lastIdx4b];
    if (i1 !== undefined && i2 === undefined) return [i1, i1];
    if (i1 === undefined && i2 !== undefined) return [i2, i2];
    return [Math.min(i1!, i2!), Math.max(i1!, i2!)];
  };
  const spansOverlap = (a: (typeof geometry.holes)[number], b: (typeof geometry.holes)[number]): boolean => {
    const [loA, hiA] = spanOf(a);
    const [loB, hiB] = spanOf(b);
    return loA <= hiB && loB <= hiA;
  };
  const holeIntersectsLayer = (h: (typeof geometry.holes)[number], targetLayer: string): boolean => {
    if (!h.fromLayer && !h.toLayer) return true;
    const idx = orderMap4b.get(targetLayer.toLowerCase());
    if (idx === undefined) return true;
    const [lo, hi] = spanOf(h);
    return idx >= lo && idx <= hi;
  };

  if (geometry.holes.length > 1 && minHoleToHoleMm > 0) {
    const holeEntries = geometry.holes
      .map((h, idx) => ({ h, idx, r: Math.max(0, h.diameterMm / 2) }))
      .filter((e) => e.r > 0)
      .map(({ h, idx, r }) => ({
        minX: h.x - r,
        minY: h.y - r,
        maxX: h.x + r,
        maxY: h.y + r,
        item: { h, idx, r },
      }));
    const holeTree = SpatialIndex.bulkLoad(holeEntries);
    for (let i = 0; i < holeEntries.length; i++) {
      const a = holeEntries[i];
      const candidates = holeTree.search({
        minX: a.minX - minHoleToHoleMm,
        minY: a.minY - minHoleToHoleMm,
        maxX: a.maxX + minHoleToHoleMm,
        maxY: a.maxY + minHoleToHoleMm,
      });
      for (const b of candidates) {
        if (b.item.idx <= a.item.idx) continue;
        if (!spansOverlap(a.item.h, b.item.h)) continue;
        const centerDist = Math.hypot(b.item.h.x - a.item.h.x, b.item.h.y - a.item.h.y);
        const wallGap = centerDist - a.item.r - b.item.r;
        if (wallGap < minHoleToHoleMm - 1e-5) {
          const detail =
            wallGap < 0
              ? `overlap ${Math.abs(wallGap).toFixed(3)} mm`
              : `wall spacing ${wallGap.toFixed(3)} mm`;
          push({
            rule: 'hole-clearance',
            severity: wallGap < minHoleToHoleMm * 0.5 ? 'error' : 'warning',
            message: `Hole-to-hole ${detail} between ${a.item.h.name || a.item.h.net || 'drill'} and ${b.item.h.name || b.item.h.net || 'drill'} < ${minHoleToHoleMm.toFixed(3)} mm`,
            measuredMm: Math.max(0, wallGap),
            limitMm: minHoleToHoleMm,
            netName: a.item.h.net || b.item.h.net || undefined,
            xMm: (a.item.h.x + b.item.h.x) / 2,
            yMm: (a.item.h.y + b.item.h.y) / 2,
            targetIds: [
              a.item.h.net ? `net/${a.item.h.net}` : '',
              b.item.h.net ? `net/${b.item.h.net}` : '',
            ].filter(Boolean),
          });
        }
      }
    }
  }

  // 4c. Thermal-relief / starved-pad heuristic on power & ground planes
  if (geometry.polygons?.length && geometry.pads.length > 0 && geometry.holes.length >= 3) {
    const planeSolidsByLayer = new Map<string, Array<{ net: string; points: { x: number; y: number }[]; minX: number; minY: number; maxX: number; maxY: number }>>();
    for (const p of geometry.polygons) {
      if (p.isHole || !p.net || p.points.length < 3) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of p.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      if ((maxX - minX) * (maxY - minY) < 25) continue;
      const arr = planeSolidsByLayer.get(p.layerName) ?? [];
      arr.push({ net: p.net, points: p.points, minX, minY, maxX, maxY });
      planeSolidsByLayer.set(p.layerName, arr);
    }
    if (planeSolidsByLayer.size > 0) {
      const foreignHoleIndex = SpatialIndex.bulkLoad(
        geometry.holes
          .filter((h) => h.diameterMm > 0)
          .map((h) => ({
            minX: h.x - h.diameterMm / 2,
            minY: h.y - h.diameterMm / 2,
            maxX: h.x + h.diameterMm / 2,
            maxY: h.y + h.diameterMm / 2,
            item: h,
          })),
      );
      for (const pad of geometry.pads) {
        if (!pad.net || !pad.componentRef) continue;
        const planes = planeSolidsByLayer.get(pad.layerName);
        if (!planes?.length) continue;
        const matchPlane = planes.find(
          (pl) =>
            pl.net === pad.net &&
            pad.x >= pl.minX &&
            pad.x <= pl.maxX &&
            pad.y >= pl.minY &&
            pad.y <= pl.maxY &&
            pointInPolygon(pad.x, pad.y, pl.points),
        );
        if (!matchPlane) continue;
        const radius = Math.max(1.0, pad.diameterMm * 1.5);
        const nearby = foreignHoleIndex.search({
          minX: pad.x - radius,
          minY: pad.y - radius,
          maxX: pad.x + radius,
          maxY: pad.y + radius,
        });
        let foreignCount = 0;
        for (const n of nearby) {
          if (n.item.net === pad.net) continue;
          if (!holeIntersectsLayer(n.item, pad.layerName)) continue;
          if (Math.hypot(n.item.x - pad.x, n.item.y - pad.y) <= radius) foreignCount++;
        }
        if (foreignCount >= 3) {
          push({
            rule: 'thermal-relief',
            severity: 'warning',
            message: `Potential starved thermal relief on ${pad.componentRef} (${pad.net}) on ${pad.layerName}: ${foreignCount} foreign drills within ${radius.toFixed(2)} mm`,
            measuredMm: radius,
            layerName: pad.layerName,
            netName: pad.net,
            xMm: pad.x,
            yMm: pad.y,
            targetIds: [`net/${pad.net}`, `cmp/${pad.componentRef}`],
          });
        }
      }
    }
  }

  // 5. Component Courtyard Overlap Check (same board side, composite footprints + offset-preserving rotation)
  interface LocalBox { minX: number; minY: number; maxX: number; maxY: number }
  const rotateLocalBox = (b: LocalBox, cx: number, cy: number, cosRaw: number, sinRaw: number): LocalBox => {
    const lcx = (b.minX + b.maxX) / 2;
    const lcy = (b.minY + b.maxY) / 2;
    const rx = Math.max(0.05, (b.maxX - b.minX) / 2);
    const ry = Math.max(0.05, (b.maxY - b.minY) / 2);
    const wcx = cx + lcx * cosRaw - lcy * sinRaw;
    const wcy = cy + lcx * sinRaw + lcy * cosRaw;
    const absCos = Math.abs(cosRaw);
    const absSin = Math.abs(sinRaw);
    const hx = rx * absCos + ry * absSin;
    const hy = rx * absSin + ry * absCos;
    return { minX: wcx - hx, minY: wcy - hy, maxX: wcx + hx, maxY: wcy + hy };
  };
  const decomposePinCross = (
    pinPts: ReadonlyArray<{ x: number; y: number; widthMm?: number; heightMm?: number }>,
  ): LocalBox[] | null => {
    if (pinPts.length < 8) return null;
    let minPx = Infinity;
    let maxPx = -Infinity;
    let minPy = Infinity;
    let maxPy = -Infinity;
    for (const p of pinPts) {
      if (p.x < minPx) minPx = p.x;
      if (p.x > maxPx) maxPx = p.x;
      if (p.y < minPy) minPy = p.y;
      if (p.y > maxPy) maxPy = p.y;
    }
    const spanX = maxPx - minPx;
    const spanY = maxPy - minPy;
    if (spanX < 1.5 || spanY < 1.5) return null;

    const tolX = spanX * 0.22;
    const tolY = spanY * 0.22;
    const north: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
    const south: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
    const west: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
    const east: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
    let interiorCount = 0;
    for (const p of pinPts) {
      const isN = p.y >= maxPy - tolY;
      const isS = p.y <= minPy + tolY;
      const isW = p.x <= minPx + tolX;
      const isE = p.x >= maxPx - tolX;
      if (!isN && !isS && !isW && !isE) {
        interiorCount++;
        continue;
      }
      if (isN) north.push(p);
      if (isS) south.push(p);
      if (isW) west.push(p);
      if (isE) east.push(p);
    }

    // Keep solid box for real grid arrays (BGA/LGA/CGA with many interior balls/lands),
    // but tolerate a few exposed thermal/ground pads inside a 4-sided perimeter package.
    if (
      interiorCount > Math.max(4, pinPts.length * 0.2) ||
      north.length < 2 ||
      south.length < 2 ||
      west.length < 2 ||
      east.length < 2
    ) {
      return null;
    }

    const bankBox = (
      group: ReadonlyArray<{ x: number; y: number; widthMm?: number; heightMm?: number }>,
    ): LocalBox => {
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      for (const p of group) {
        const hw = Math.max(0.1, (p.widthMm ?? 0.35) / 2);
        const hh = Math.max(0.1, (p.heightMm ?? 0.35) / 2);
        if (p.x - hw < bx0) bx0 = p.x - hw;
        if (p.y - hh < by0) by0 = p.y - hh;
        if (p.x + hw > bx1) bx1 = p.x + hw;
        if (p.y + hh > by1) by1 = p.y + hh;
      }
      return { minX: bx0, minY: by0, maxX: bx1, maxY: by1 };
    };

    const nBox = bankBox(north);
    const sBox = bankBox(south);
    const wBox = bankBox(west);
    const eBox = bankBox(east);
    const boxes: LocalBox[] = [nBox, sBox, wBox, eBox];
    const bodyMinX = Math.min(wBox.maxX, eBox.minX);
    const bodyMaxX = Math.max(wBox.maxX, eBox.minX);
    const bodyMinY = Math.min(sBox.maxY, nBox.minY);
    const bodyMaxY = Math.max(sBox.maxY, nBox.minY);
    if (bodyMaxX > bodyMinX + 0.1 && bodyMaxY > bodyMinY + 0.1) {
      boxes.push({ minX: bodyMinX, minY: bodyMinY, maxX: bodyMaxX, maxY: bodyMaxY });
    }
    return boxes;
  };

  // Pre-index placed pads by component refDes as a fallback when <Package><Pin> is empty/sparse.
  const padsByCompRef = new Map<string, Array<{ x: number; y: number; widthMm?: number; heightMm?: number }>>();
  for (const pad of geometry.pads) {
    if (!pad.componentRef) continue;
    const key = pad.componentRef.toUpperCase();
    const list = padsByCompRef.get(key) ?? [];
    list.push({
      x: pad.x,
      y: pad.y,
      widthMm: pad.diameterMm > 0 ? pad.diameterMm : undefined,
      heightMm: pad.diameterMm > 0 ? pad.diameterMm : undefined,
    });
    padsByCompRef.set(key, list);
  }

  const subBoxCache = new Map<string, { boxes: LocalBox[]; isCross: boolean }>();
  const getLocalSubBoxes = (
    pkg: typeof geometry.packages extends Array<infer T> | undefined ? T | undefined : never,
  ): { boxes: LocalBox[]; isCross: boolean } => {
    const key = pkg?.name.toUpperCase() ?? '__DEFAULT__';
    const cached = subBoxCache.get(key);
    if (cached) return cached;

    const bounds = pkg?.outlineBoundsMm ?? pkg?.assemblyBoundsMm;
    const fallback: LocalBox = bounds
      ? { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY }
      : { minX: -0.6, minY: -0.6, maxX: 0.6, maxY: 0.6 };

    const cross = decomposePinCross(pkg?.pins ?? []);
    const result = cross ? { boxes: cross, isCross: true } : { boxes: [fallback], isCross: false };
    subBoxCache.set(key, result);
    return result;
  };
  const boxGap = (a: LocalBox, b: LocalBox): number => {
    const gx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
    const gy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
    return Math.hypot(gx, gy);
  };

  const compEntries: SpatialEntry<{ refDes: string; side: string; id: string; boxes: LocalBox[]; isCross: boolean }>[] = [];
  const bomByRef = new Map(bomRows.map((b) => [b.refDes.toUpperCase(), b]));
  const pkgByName = new Map((geometry.packages ?? []).map((p) => [p.name.toUpperCase(), p]));
  for (const c of geometry.components) {
    const pkg = pkgByName.get((c.packageRef || '').toUpperCase());
    const localResult = getLocalSubBoxes(pkg);
    const rad = (c.rotationDeg * Math.PI) / 180;
    const cosRaw = Math.cos(rad);
    const sinRaw = Math.sin(rad);
    let worldBoxes: LocalBox[];
    let isCross = localResult.isCross;
    if (isCross) {
      worldBoxes = localResult.boxes.map((b) => rotateLocalBox(b, c.x, c.y, cosRaw, sinRaw));
    } else {
      // Fallback: try decomposing from actual world-space placed pads for this component.
      const padCross = decomposePinCross(padsByCompRef.get(c.refDes.toUpperCase()) ?? []);
      if (padCross) {
        worldBoxes = padCross;
        isCross = true;
      } else {
        worldBoxes = localResult.boxes.map((b) => rotateLocalBox(b, c.x, c.y, cosRaw, sinRaw));
      }
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const wb of worldBoxes) {
      if (wb.minX < minX) minX = wb.minX;
      if (wb.minY < minY) minY = wb.minY;
      if (wb.maxX > maxX) maxX = wb.maxX;
      if (wb.maxY > maxY) maxY = wb.maxY;
    }
    const bom = bomByRef.get(c.refDes.toUpperCase());
    compEntries.push({
      minX,
      minY,
      maxX,
      maxY,
      item: { refDes: c.refDes, side: c.side, id: bom?.id ?? `cmp/${c.refDes}`, boxes: worldBoxes, isCross },
    });
  }
  const compTree = SpatialIndex.bulkLoad(compEntries);
  for (let i = 0; i < compEntries.length; i++) {
    const a = compEntries[i];
    const hits = compTree.search({
      minX: a.minX - config.minComponentClearanceMm,
      minY: a.minY - config.minComponentClearanceMm,
      maxX: a.maxX + config.minComponentClearanceMm,
      maxY: a.maxY + config.minComponentClearanceMm,
    });
    for (const b of hits) {
      if (b.item.refDes <= a.item.refDes) continue;
      if (a.item.side !== b.item.side) continue;
      let gap = Infinity;
      let bestMidX = (a.minX + a.maxX + b.minX + b.maxX) / 4;
      let bestMidY = (a.minY + a.maxY + b.minY + b.maxY) / 4;
      for (const ba of a.item.boxes) {
        for (const bb of b.item.boxes) {
          const g = boxGap(ba, bb);
          if (g < gap) {
            gap = g;
            bestMidX = (Math.max(ba.minX, bb.minX) + Math.min(ba.maxX, bb.maxX)) / 2;
            bestMidY = (Math.max(ba.minY, bb.minY) + Math.min(ba.maxY, bb.maxY)) / 2;
            if (!Number.isFinite(bestMidX)) bestMidX = (ba.minX + ba.maxX + bb.minX + bb.maxX) / 4;
            if (!Number.isFinite(bestMidY)) bestMidY = (ba.minY + ba.maxY + bb.minY + bb.maxY) / 4;
          }
          if (gap === 0) break;
        }
        if (gap === 0) break;
      }
      if (gap < config.minComponentClearanceMm - 1e-5) {
        const dist = Math.hypot((a.minX + a.maxX - b.minX - b.maxX) / 2, (a.minY + a.maxY - b.minY - b.maxY) / 2);
        const modeTag = a.item.isCross || b.item.isCross ? 'cross' : 'box';
        push({
          rule: 'component-overlap',
          severity: gap === 0 ? 'error' : 'warning',
          message: `Close component courtyards: ${a.item.refDes} ↔ ${b.item.refDes} (gap ${gap.toFixed(2)} mm, centers ${dist.toFixed(2)} mm on ${a.item.side}) [${modeTag}]`,
          measuredMm: gap,
          limitMm: config.minComponentClearanceMm,
          xMm: bestMidX,
          yMm: bestMidY,
          targetIds: [a.item.id, b.item.id],
        });
      }
    }
  }

  // 6. ERC: Single-pin nets & Unrouted multi-pin nets
  const pinsByNet = new Map<string, number>();
  for (const p of pins) {
    if (!p.netName) continue;
    pinsByNet.set(p.netName, (pinsByNet.get(p.netName) ?? 0) + 1);
  }
  const netPolygonCounts = new Map<string, number>();
  for (const poly of geometry.polygons ?? []) {
    if (!poly.net || poly.isHole) continue;
    netPolygonCounts.set(poly.net, (netPolygonCounts.get(poly.net) ?? 0) + 1);
  }
  const netPadCounts = new Map<string, number>();
  for (const pad of geometry.pads) {
    if (!pad.net) continue;
    netPadCounts.set(pad.net, (netPadCounts.get(pad.net) ?? 0) + 1);
  }
  for (const n of nets) {
    if (isDummyNetName(n.name)) continue;
    const pinCount = Math.max(n.pinCount, pinsByNet.get(n.name) ?? 0);
    const hasCopper =
      (netTraceCounts.get(n.name) ?? 0) > 0 ||
      (netPolygonCounts.get(n.name) ?? 0) > 0 ||
      (netPadCounts.get(n.name) ?? 0) > 1;
    if (pinCount === 1) {
      push({
        rule: 'single-pin-net',
        severity: 'warning',
        message: `Single-pin net "${n.name}" (possible unconnected / floating pin)`,
        netName: n.name,
        targetIds: [n.id],
      });
    } else if (pinCount >= 2 && geometry.traces.length > 0 && !hasCopper) {
      push({
        rule: 'unrouted-net',
        severity: 'error',
        message: `Multi-pin net "${n.name}" (${pinCount} pins) has no copper trace, pour, or multi-pad geometry`,
        netName: n.name,
        targetIds: [n.id],
      });
    }
  }

  const violations = [
    ...errorViolations,
    ...warningViolations.slice(0, Math.max(0, config.maxViolations - errorViolations.length)),
  ];
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    checkedTraces: geometry.traces.length,
    checkedHoles: geometry.holes.length,
    checkedComponents: geometry.components.length,
    checkedNets: nets.length,
    errorCount,
    warningCount,
    truncated: truncated || errorViolations.length + warningViolations.length > config.maxViolations,
    elapsedMs: Number((t1 - t0).toFixed(2)),
    violations,
  };
}

export function serializeDrcReportCsv(report: DrcReport): string {
  const headers = [
    'ID',
    'Rule',
    'Severity',
    'Message',
    'Measured (mm)',
    'Limit (mm)',
    'Layer',
    'Net',
    'X (mm)',
    'Y (mm)',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const v of report.violations) {
    lines.push(
      [
        v.id,
        v.rule,
        v.severity.toUpperCase(),
        v.message,
        v.measuredMm !== undefined ? v.measuredMm.toFixed(4) : '',
        v.limitMm !== undefined ? v.limitMm.toFixed(4) : '',
        v.layerName ?? '',
        v.netName ?? '',
        v.xMm !== undefined ? v.xMm.toFixed(3) : '',
        v.yMm !== undefined ? v.yMm.toFixed(3) : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
