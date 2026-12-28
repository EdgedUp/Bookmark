import type { IpcBoardGeometry, IpcTraceSegment } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { SpatialIndex, type SpatialEntry } from '../../core/spatialIndex';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { checkAnnularRings } from './pourDrc';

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

  // 1. Annular Ring Check (shared exact geometry helper)
  for (const finding of checkAnnularRings(geometry.holes, config.minAnnularRingMm - 1e-5)) {
    push({
      rule: 'annular-ring',
      severity: finding.annularRingMm <= 0 ? 'error' : 'warning',
      message: `Hole ${finding.holeName} annular ring ${finding.annularRingMm.toFixed(3)} mm < ${config.minAnnularRingMm.toFixed(3)} mm`,
      measuredMm: finding.annularRingMm,
      limitMm: config.minAnnularRingMm,
      netName: finding.net || undefined,
      xMm: finding.xMm,
      yMm: finding.yMm,
      targetIds: finding.net ? [`net/${finding.net}`] : [],
    });
  }

  // 2. Minimum Trace Width & Floating Copper Check
  const netTraceCounts = new Map<string, number>();
  // Board material = inside any profile outline and outside every
  // profile cutout (panel outlines + repeat instances + routed slots).
  const profileOutlines = (geometry.profileOutlines && geometry.profileOutlines.length > 0
    ? geometry.profileOutlines
    : [geometry.profileOutline]
  ).filter((ring) => ring.length >= 3);
  const profileCutouts = (geometry.profileCutouts ?? []).filter((ring) => ring.length >= 3);
  const hasProfile = profileOutlines.length > 0;
  let profileMinX = Infinity;
  let profileMaxX = -Infinity;
  let profileMinY = Infinity;
  let profileMaxY = -Infinity;
  if (hasProfile) {
    for (const ring of profileOutlines) {
      for (const p of ring) {
        if (p.x < profileMinX) profileMinX = p.x;
        if (p.x > profileMaxX) profileMaxX = p.x;
        if (p.y < profileMinY) profileMinY = p.y;
        if (p.y > profileMaxY) profileMaxY = p.y;
      }
    }
  }
  const isPointInsideBoard = (x: number, y: number): boolean => {
    if (!hasProfile) return true;
    if (x < profileMinX || x > profileMaxX || y < profileMinY || y > profileMaxY) return false;
    if (!profileOutlines.some((ring) => pointInPolygon(x, y, ring))) return false;
    return !profileCutouts.some((ring) => pointInPolygon(x, y, ring));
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

  // 3. Board-Edge Clearance Check (Traces & Holes vs profile outlines
  // and cutout edges). With several outlines (panel + instances) the
  // nearest edge of any ring governs; a trace in a panel rail far from
  // a board outline is still measured against the panel edge.
  if (hasProfile) {
    const edgeRings = [...profileOutlines, ...profileCutouts];
    const segmentToPolygonEdgeDist = (x1: number, y1: number, x2: number, y2: number): number => {
      let minD = Infinity;
      for (const poly of edgeRings) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const d = segmentToSegmentDist(x1, y1, x2, y2, a.x, a.y, b.x, b.y);
          if (d < minD) minD = d;
          if (minD === 0) return 0;
        }
      }
      return minD;
    };
    const pointToEdgeDist = (x: number, y: number): number => {
      let minD = Infinity;
      for (const poly of edgeRings) {
        const d = pointToPolygonEdgeDist(x, y, poly);
        if (d < minD) minD = d;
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
      const edgeDist = pointToEdgeDist(h.x, h.y) - holeRadius;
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

  // 4. Pad-aware copper clearance per conductor layer: trace capsules,
  // exact pad shapes (round vs oriented rect), polygon pours with anti-pad
  // cutouts, and drill/via effective copper (pad diameter, not just drill).
  // Every foreign-net pair on a shared layer is checked; a spatial index
  // expanded by only the clearance limit bounds candidate pairs.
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
    const steps = Math.max(2, Math.min(64, Math.ceil(delta / (Math.PI / 48))));
    const out: IpcTraceSegment[] = [];
    let px = seg.x1;
    let py = seg.y1;
    for (let s = 1; s <= steps; s++) {
      const ang = seg.clockwise ? a1 - (delta * s) / steps : a1 + (delta * s) / steps;
      const nx = s === steps ? seg.x2 : cx + r * Math.cos(ang);
      const ny = s === steps ? seg.y2 : cy + r * Math.sin(ang);
      out.push({ ...seg, x1: px, y1: py, x2: nx, y2: ny, lengthMm: Math.hypot(nx - px, ny - py), isArc: false });
      px = nx;
      py = ny;
    }
    return out;
  };

  // Canonical layer resolution: exact conductor name, else vendor alias
  // (top_pads_2 = layer 2, F.Cu/B.Cu/In1.Cu, L3, ...). Unknown names keep
  // their own normalized key so same-name features still check together.
  const conductorOrder = new Map<string, number>();
  geometry.conductorLayers.forEach((name, idx) => conductorOrder.set(name.toLowerCase(), idx));
  const resolveLayerIdx = (layerName: string | undefined): number | null => {
    if (!layerName) return null;
    const s = layerName.trim().toLowerCase();
    if (/(?:mask|silk|paste|solder|legend|fab|assembly|courtyard)/.test(s)) return null;
    const n = geometry.conductorLayers.length;
    if (n === 0) return null;
    // Encoded alias index wins over exact listing (exporters append e.g.
    // top_pads_1 after TOP/BOTTOM in the conductor list).
    const aliasM = /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via)_?(\d+)(?:[^0-9]|$)/.exec(s);
    if (aliasM) {
      const idx = Number(aliasM[1]);
      if (idx >= 1 && idx <= n) return idx - 1;
    }
    const exact = conductorOrder.get(s);
    if (exact !== undefined) return exact;
    if (s === 'f.cu' || s === 'top' || s === 'gtl') return 0;
    if (s === 'b.cu' || s === 'bot' || s === 'bottom' || s === 'gbl') return n - 1;
    const inM = /(?:^|[^a-z])(?:in|inner)_?(\d+)(?:\.cu|[^0-9]|$)/.exec(s);
    if (inM) {
      const num = Number(inM[1]);
      return num >= 1 && num < n ? num : null;
    }
    for (const re of [
      /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via|layer|cu|sig|signal|plane)_?(\d+)(?:[^0-9]|$)/,
      /(?:^|[^a-z])l(\d+)(?:\.cu|[^0-9]|$)/,
    ]) {
      const m = re.exec(s);
      if (m) {
        const idx = Number(m[1]);
        return idx >= 1 && idx <= n ? idx - 1 : null;
      }
    }
    if (/^top(?:_|$)/.test(s)) return 0;
    if (/^(?:bot|bottom)(?:_|$)/.test(s)) return n - 1;
    return null;
  };
  const layerKeyOf = (layerName: string | undefined): string => {
    const idx = resolveLayerIdx(layerName);
    if (idx !== null) return `L${idx}`;
    return `N:${(layerName ?? '').trim().toLowerCase()}`;
  };
  const layerDisplayOf = (key: string, fallback: string): string =>
    key.startsWith('L') ? geometry.conductorLayers[Number(key.slice(1))] ?? fallback : fallback;
  const spanLayerKeys = (fromLayer?: string, toLayer?: string): string[] | null => {
    if (!fromLayer && !toLayer) return null;
    const i1 = resolveLayerIdx(fromLayer);
    const i2 = resolveLayerIdx(toLayer);
    if (fromLayer && toLayer && (i1 === null || i2 === null)) return null;
    if (i1 === null && i2 === null) return null;
    const lo = Math.min(i1 ?? i2!, i2 ?? i1!);
    const hi = Math.max(i1 ?? i2!, i2 ?? i1!);
    const keys: string[] = [];
    for (let i = lo; i <= hi; i++) keys.push(`L${i}`);
    return keys;
  };
  const allConductorKeys = geometry.conductorLayers.map((_, i) => `L${i}`);

  interface OrientedRect { cx: number; cy: number; halfW: number; halfH: number; cos: number; sin: number }
  const rectCorners = (r: OrientedRect) =>
    [
      { x: -r.halfW, y: -r.halfH }, { x: r.halfW, y: -r.halfH },
      { x: r.halfW, y: r.halfH }, { x: -r.halfW, y: r.halfH },
    ].map((p) => ({ x: r.cx + p.x * r.cos - p.y * r.sin, y: r.cy + p.x * r.sin + p.y * r.cos }));
  const pointToRectDist = (px: number, py: number, r: OrientedRect): number => {
    const dx = px - r.cx;
    const dy = py - r.cy;
    const lx = Math.abs(dx * r.cos + dy * r.sin) - r.halfW;
    const ly = Math.abs(-dx * r.sin + dy * r.cos) - r.halfH;
    if (lx <= 0 && ly <= 0) return 0;
    return Math.hypot(Math.max(lx, 0), Math.max(ly, 0));
  };
  const segmentToRectDist = (x1: number, y1: number, x2: number, y2: number, r: OrientedRect): number => {
    if (pointToRectDist(x1, y1, r) === 0 || pointToRectDist(x2, y2, r) === 0) return 0;
    const c = rectCorners(r);
    let min = Infinity;
    for (let i = 0; i < 4; i++) {
      const a = c[i];
      const b = c[(i + 1) % 4];
      min = Math.min(min, segmentToSegmentDist(x1, y1, x2, y2, a.x, a.y, b.x, b.y));
      if (min === 0) return 0;
    }
    return min;
  };
  const rectToRectDist = (a: OrientedRect, b: OrientedRect): number => {
    const ca = rectCorners(a);
    const cb = rectCorners(b);
    if (ca.some((p) => pointToRectDist(p.x, p.y, b) === 0)) return 0;
    if (cb.some((p) => pointToRectDist(p.x, p.y, a) === 0)) return 0;
    let min = Infinity;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        min = Math.min(min, segmentToSegmentDist(
          ca[i].x, ca[i].y, ca[(i + 1) % 4].x, ca[(i + 1) % 4].y,
          cb[j].x, cb[j].y, cb[(j + 1) % 4].x, cb[(j + 1) % 4].y,
        ));
        if (min === 0) return 0;
      }
    }
    return min;
  };

  type CopperKind = 'trace' | 'pad' | 'polygon' | 'hole';
  interface CopperItem {
    kind: CopperKind;
    net: string;
    label: string;
    layerKey: string;
    layerName: string;
    minX: number; minY: number; maxX: number; maxY: number;
    cx: number; cy: number;
    seg?: IpcTraceSegment;
    circleR?: number;
    rect?: OrientedRect;
    points?: ReadonlyArray<{ x: number; y: number }>;
    cutouts?: Array<ReadonlyArray<{ x: number; y: number }>>;
    holeSpanTag?: string;
    checkAllNets?: boolean;
  }
  const itemsByLayer = new Map<string, CopperItem[]>();
  const addItem = (item: CopperItem) => {
    const list = itemsByLayer.get(item.layerKey) ?? [];
    list.push(item);
    itemsByLayer.set(item.layerKey, list);
  };
  const bboxOfPoints = (pts: ReadonlyArray<{ x: number; y: number }>) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  };

  for (const seg of geometry.traces) {
    if (!seg.net) continue;
    for (const part of expandSegment(seg)) {
      const hw = Math.max(0, part.widthMm) / 2;
      const key = layerKeyOf(part.layerName);
      addItem({
        kind: 'trace', net: part.net, label: `Trace (${part.net})`,
        layerKey: key, layerName: layerDisplayOf(key, part.layerName),
        minX: Math.min(part.x1, part.x2) - hw, minY: Math.min(part.y1, part.y2) - hw,
        maxX: Math.max(part.x1, part.x2) + hw, maxY: Math.max(part.y1, part.y2) + hw,
        cx: (part.x1 + part.x2) / 2, cy: (part.y1 + part.y2) / 2, seg: part, checkAllNets: isDummyNetName(part.net),
      });
    }
  }

  // Pad shape inference mirrors connectivity: diameter == width == height
  // is round (rotation-invariant); otherwise oriented rect from w/h.
  const padShape = (pad: (typeof geometry.pads)[number]): { circleR?: number; rect?: OrientedRect; extent: number } | null => {
    const w = pad.widthMm ?? 0;
    const h = pad.heightMm ?? 0;
    const d = pad.diameterMm ?? 0;
    const tol = Math.max(0.01, 0.02 * Math.max(w, h, d));
    // Ambiguous w==h==diameter (round vs square RectCenter indistinguishable
    // in parser output): treated round; square-corner clearance needs shape
    // kind carried through the parser (tracked P1 primitive coverage).
    if (d > 0 && (!(w > 0 && h > 0) || (Math.abs(w - d) <= tol && Math.abs(h - d) <= tol))) {
      return { circleR: d / 2, extent: d / 2 };
    }
    if (w > 0 && h > 0) {
      const theta = ((pad.rotationDeg ?? 0) * Math.PI) / 180;
      return {
        rect: { cx: pad.x, cy: pad.y, halfW: w / 2, halfH: h / 2, cos: Math.cos(theta), sin: Math.sin(theta) },
        extent: Math.hypot(w, h) / 2,
      };
    }
    const only = Math.max(w, h, d);
    return only > 0 ? { circleR: only / 2, extent: only / 2 } : null;
  };
  const knownLayerKeys = new Set<string>([
    ...allConductorKeys,
    ...geometry.traces.map((t) => layerKeyOf(t.layerName)),
    ...(geometry.polygons ?? []).map((p) => layerKeyOf(p.layerName)),
  ]);
  const solidsByLayerKey = new Map<string, Array<{ net: string; points: ReadonlyArray<{x:number;y:number}>; bb: ReturnType<typeof bboxOfPoints> }>>();
  const cutoutsByLayerKey = new Map<string, Array<{ points: ReadonlyArray<{x:number;y:number}>; bb: ReturnType<typeof bboxOfPoints> }>>();
  for (const poly of geometry.polygons ?? []) {
    if (poly.points.length < 3) continue;
    const k = layerKeyOf(poly.layerName);
    const entry = { net: poly.net, points: poly.points, bb: bboxOfPoints(poly.points) };
    const map = poly.isHole ? cutoutsByLayerKey : solidsByLayerKey;
    const list = map.get(k) ?? [];
    list.push(entry);
    map.set(k, list);
  }
  // 'cutout' = center inside an anti-pad cutout of a foreign pour (real pad
  // copper); 'solid' = inside foreign pour with no cutout (anti-pad marker
  // fragment / pad-removed); null = not covered.
  const foreignPourState = (layerKey: string, net: string, x: number, y: number): 'cutout' | 'solid' | null => {
    let covered = false;
    for (const poly of solidsByLayerKey.get(layerKey) ?? []) {
      if (poly.net && poly.net === net) continue;
      const bb = poly.bb;
      if (x < bb.minX || x > bb.maxX || y < bb.minY || y > bb.maxY) continue;
      if (!pointInPolygon(x, y, poly.points)) continue;
      covered = true;
      for (const cut of cutoutsByLayerKey.get(layerKey) ?? []) {
        const cb = cut.bb;
        if (x < cb.minX || x > cb.maxX || y < cb.minY || y > cb.maxY) continue;
        if (pointInPolygon(x, y, cut.points)) return 'cutout';
      }
    }
    return covered ? 'solid' : null;
  };
  const padItemXY = new Set<string>();
  for (const pad of geometry.pads) {
    if (!pad.net) continue;
    const shape = padShape(pad);
    if (!shape) continue;
    let keys: string[];
    const span = spanLayerKeys(pad.fromLayer, pad.toLayer);
    if (pad.layerName && resolveLayerIdx(pad.layerName) !== null) keys = [layerKeyOf(pad.layerName)];
    else if (span) keys = span;
    else if (pad.layerName) {
      // Soldermask/silkscreen/paste pad copies are not copper.
      if (!knownLayerKeys.has(layerKeyOf(pad.layerName))) continue;
      keys = [layerKeyOf(pad.layerName)];
    } else {
      // Layerless pad: outer layers only, never replicated internally.
      keys = allConductorKeys.length
        ? [...new Set([allConductorKeys[0], allConductorKeys[allConductorKeys.length - 1]])]
        : ['N:'];
    }
    // Pad fragments inside a foreign pour with no anti-pad cutout are
    // clearance markers / pad-removed, not copper. Inside a cutout the
    // pad is real copper and stays.
    keys = keys.filter((key) => {
      if (foreignPourState(key, pad.net, pad.x, pad.y) !== 'solid') return true;
      const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
      const isInternal = idx > 0 && idx < geometry.conductorLayers.length - 1;
      return !((pad.padUsage ?? '').toUpperCase() === 'VIA' || isInternal);
    });
    if (!keys.length) continue;
    for (const key of keys) {
      padItemXY.add(`${key}|${Math.round(pad.x * 1000)}|${Math.round(pad.y * 1000)}`);
      addItem({
        kind: 'pad', net: pad.net,
        label: `Pad (${pad.net})${pad.componentRef ? ` ${pad.componentRef}` : ''}`,
        layerKey: key, layerName: layerDisplayOf(key, pad.layerName || 'all layers'),
        minX: pad.x - shape.extent, minY: pad.y - shape.extent,
        maxX: pad.x + shape.extent, maxY: pad.y + shape.extent,
        cx: pad.x, cy: pad.y, circleR: shape.circleR, rect: shape.rect, checkAllNets: isDummyNetName(pad.net),
      });
    }
  }

  // Polygons with associated anti-pad cutouts. A cutout belongs to a solid
  // on the same layer containing its center (net match when declared);
  // unassociated cutouts apply layer-wide (legacy exporter shape).
  const solidPolys = (geometry.polygons ?? []).filter((p) => !p.isHole && p.net && p.points.length >= 3);
  const cutoutPolys = (geometry.polygons ?? []).filter((p) => p.isHole && p.points.length >= 3);
  const cutoutsBySolid = new Map<number, Array<ReadonlyArray<{ x: number; y: number }>>>();
  const layerWideCutouts = new Map<string, Array<ReadonlyArray<{ x: number; y: number }>>>();
  for (const cut of cutoutPolys) {
    const cutKey = layerKeyOf(cut.layerName);
    const bb = bboxOfPoints(cut.points);
    const ccx = (bb.minX + bb.maxX) / 2;
    const ccy = (bb.minY + bb.maxY) / 2;
    let assigned = false;
    solidPolys.forEach((solid, si) => {
      if (layerKeyOf(solid.layerName) !== cutKey) return;
      if (cut.net && solid.net !== cut.net) return;
      const sb = bboxOfPoints(solid.points);
      if (ccx < sb.minX || ccx > sb.maxX || ccy < sb.minY || ccy > sb.maxY) return;
      if (!pointInPolygon(ccx, ccy, solid.points)) return;
      const list = cutoutsBySolid.get(si) ?? [];
      list.push(cut.points);
      cutoutsBySolid.set(si, list);
      assigned = true;
    });
    if (!assigned) {
      const list = layerWideCutouts.get(cutKey) ?? [];
      list.push(cut.points);
      layerWideCutouts.set(cutKey, list);
    }
  }
  solidPolys.forEach((poly, si) => {
    const key = layerKeyOf(poly.layerName);
    const bb = bboxOfPoints(poly.points);
    addItem({
      kind: 'polygon', net: poly.net, label: `polygon (${poly.net})`,
      layerKey: key, layerName: layerDisplayOf(key, poly.layerName),
      ...bb, cx: (bb.minX + bb.maxX) / 2, cy: (bb.minY + bb.maxY) / 2,
      points: poly.points,
      cutouts: [...(cutoutsBySolid.get(si) ?? []), ...(layerWideCutouts.get(key) ?? [])], checkAllNets: isDummyNetName(poly.net),
    });
  });

  // Holes: effective copper is the pad diameter for plated holes (the old
  // drill-only radius passed foreign traces overlapping the via pad);
  // NPTH has no pad and is checked against every net.
  const padDiamByLayerXY = new Map<string, number>();
  for (const pad of geometry.pads) {
    if (!pad.layerName) continue;
    const d = Math.max(pad.diameterMm ?? 0, pad.widthMm ?? 0, pad.heightMm ?? 0);
    if (!(d > 0)) continue;
    const k = `${layerKeyOf(pad.layerName)}|${Math.round(pad.x * 1000)}|${Math.round(pad.y * 1000)}`;
    padDiamByLayerXY.set(k, Math.max(padDiamByLayerXY.get(k) ?? 0, d));
  }
  for (const hole of geometry.holes) {
    const isNonPlated = !hole.net || hole.platingStatus === 'NONPLATED';
    if (!(hole.diameterMm > 0)) continue;
    const span = spanLayerKeys(hole.fromLayer, hole.toLayer);
    const keys = span ?? [...new Set([...allConductorKeys, ...itemsByLayer.keys()])];
    const spanTag = !hole.fromLayer && !hole.toLayer ? '[TH]' : `[${hole.fromLayer ?? '?'}–${hole.toLayer ?? '?'}]`;
    for (const key of keys) {
      // padDiameterMm is the max over all layers (often the plane anti-pad
      // clearance). Per layer: matching pad feature wins; foreign plane
      // layers see only the barrel; outer layers keep the pad; internal
      // layers without a pad feature are pad-removed (drill only) when the
      // export carries pad features at all.
      let effD = hole.diameterMm;
      if (!isNonPlated) {
        const xyKey = `${key}|${Math.round(hole.x * 1000)}|${Math.round(hole.y * 1000)}`;
        const matchD = padDiamByLayerXY.get(xyKey);
        const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
        const isOuter = idx === 0 || idx === geometry.conductorLayers.length - 1;
        const spanLo = span?.[0];
        const spanHi = span?.[span.length - 1];
        const isSpanEndpoint = !!span && (key === spanLo || key === spanHi);
        const pourState = foreignPourState(key, hole.net, hole.x, hole.y);
        if (padItemXY.has(xyKey)) effD = hole.diameterMm; // exact pad item already checked
        else if (pourState === 'solid') effD = hole.diameterMm;
        else if (matchD && pourState !== 'cutout') effD = Math.max(hole.diameterMm, matchD);
        else if (isOuter || isSpanEndpoint || geometry.pads.length === 0 || pourState === 'cutout') {
          effD = Math.max(hole.diameterMm, hole.padDiameterMm ?? 0, matchD ?? 0);
        }
      }
      addItem({
        kind: 'hole', net: hole.net,
        label: hole.net ? `Via/Hole (${hole.net}) ${spanTag}` : `NPTH drill ${spanTag}`,
        layerKey: key, layerName: layerDisplayOf(key, key),
        minX: hole.x - effD / 2, minY: hole.y - effD / 2,
        maxX: hole.x + effD / 2, maxY: hole.y + effD / 2,
        cx: hole.x, cy: hole.y, circleR: effD / 2,
        holeSpanTag: spanTag, checkAllNets: isNonPlated || isDummyNetName(hole.net),
      });
    }
  }

  const cutoutBboxCache = new WeakMap<object, ReturnType<typeof bboxOfPoints>>();
  const cachedBbox = (pts: ReadonlyArray<{ x: number; y: number }>) => {
    let bb = cutoutBboxCache.get(pts);
    if (!bb) { bb = bboxOfPoints(pts); cutoutBboxCache.set(pts, bb); }
    return bb;
  };
  const inCutout = (item: CopperItem, x: number, y: number): ReadonlyArray<{ x: number; y: number }> | null => {
    for (const cut of item.cutouts ?? []) {
      const bb = cachedBbox(cut);
      if (x < bb.minX || x > bb.maxX || y < bb.minY || y > bb.maxY) continue;
      if (pointInPolygon(x, y, cut)) return cut;
    }
    return null;
  };
  const inRegion = (item: CopperItem, x: number, y: number): boolean =>
    !!item.points && pointInPolygon(x, y, item.points) && !inCutout(item, x, y);
  const edgeDistCapped = (
    pts: ReadonlyArray<{ x: number; y: number }>,
    distToEdge: (a: { x: number; y: number }, b: { x: number; y: number }) => number,
  ): number => {
    let min = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = distToEdge(pts[i], pts[(i + 1) % pts.length]);
      if (d < min) min = d;
      if (min === 0) return 0;
    }
    return min;
  };
  // Signed gap from a non-polygon shape to a polygon region (solid minus cutouts).
  const shapeToPolygonGap = (shape: CopperItem, poly: CopperItem): number => {
    const pts = poly.points!;
    if (shape.kind === 'trace' && shape.seg) {
      const s = shape.seg;
      const hw = Math.max(0, s.widthMm) / 2;
      const crosses = edgeDistCapped(pts, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y)) === 0;
      if (inRegion(poly, s.x1, s.y1) || inRegion(poly, s.x2, s.y2) || (crosses && !inCutout(poly, shape.cx, shape.cy))) {
        // Centerline in copper, or crossing the solid boundary outside a cutout.
        if (inRegion(poly, s.x1, s.y1) || inRegion(poly, s.x2, s.y2)) return -hw;
        // Crossing only through a cutout is not copper contact; verify a
        // boundary crossing point lies outside every cutout.
        let contact = false;
        for (let i = 0; i < pts.length && !contact; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          if (segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y) > 0) continue;
          // Sample the crossing neighbourhood: midpoint of closest approach
          // is on the boundary; nudge along the segment both ways.
          for (const t of [0.25, 0.5, 0.75]) {
            const x = s.x1 + (s.x2 - s.x1) * t;
            const y = s.y1 + (s.y2 - s.y1) * t;
            if (inRegion(poly, x, y)) { contact = true; break; }
          }
          if (!inCutout(poly, a.x, a.y) && !inCutout(poly, b.x, b.y)) contact = true;
        }
        if (contact) return -hw;
      }
      let min = edgeDistCapped(pts, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y));
      for (const cut of (poly.cutouts ?? []).filter((c) => { const cb = cachedBbox(c); return cb.maxX >= shape.minX - 1 && cb.minX <= shape.maxX + 1 && cb.maxY >= shape.minY - 1 && cb.minY <= shape.maxY + 1; })) {
        min = Math.min(min, edgeDistCapped(cut, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y)));
      }
      return min - hw;
    }
    if (shape.rect) {
      const r = shape.rect;
      const corners = rectCorners(r);
      const overlaps =
        corners.some((p) => inRegion(poly, p.x, p.y)) ||
        pts.some((p) => pointToRectDist(p.x, p.y, r) === 0 && !inCutout(poly, p.x, p.y)) ||
        edgeDistCapped(pts, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r)) === 0;
      if (overlaps) {
        // Rect wholly inside a cutout touches no copper.
        const cut = inCutout(poly, r.cx, r.cy);
        if (cut && corners.every((p) => pointInPolygon(p.x, p.y, cut))) {
          return edgeDistCapped(cut, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r));
        }
        if (!cut || corners.some((p) => inRegion(poly, p.x, p.y))) return -Math.min(r.halfW, r.halfH);
      }
      let min = edgeDistCapped(pts, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r));
      for (const cut of (poly.cutouts ?? []).filter((c) => { const cb = cachedBbox(c); return cb.maxX >= shape.minX - 1 && cb.minX <= shape.maxX + 1 && cb.maxY >= shape.minY - 1 && cb.minY <= shape.maxY + 1; })) {
        min = Math.min(min, edgeDistCapped(cut, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r)));
      }
      return min;
    }
    const r = shape.circleR ?? 0;
    const cut = inCutout(poly, shape.cx, shape.cy);
    if (cut) return pointToPolygonEdgeDist(shape.cx, shape.cy, cut) - r;
    if (pointInPolygon(shape.cx, shape.cy, pts)) return -(pointToPolygonEdgeDist(shape.cx, shape.cy, pts) + r);
    let min = pointToPolygonEdgeDist(shape.cx, shape.cy, pts);
    for (const c of poly.cutouts ?? []) min = Math.min(min, pointToPolygonEdgeDist(shape.cx, shape.cy, c));
    return min - r;
  };
  const segSegCapped = (p:{x:number;y:number},q:{x:number;y:number},u:{x:number;y:number},v:{x:number;y:number}): number => {
    const gx = Math.max(0, Math.max(Math.min(p.x,q.x)-Math.max(u.x,v.x), Math.min(u.x,v.x)-Math.max(p.x,q.x)));
    const gy = Math.max(0, Math.max(Math.min(p.y,q.y)-Math.max(u.y,v.y), Math.min(u.y,v.y)-Math.max(p.y,q.y)));
    if (Math.hypot(gx, gy) >= Math.max(config.minTraceClearanceMm, 0.001)) return Math.hypot(gx, gy);
    return segmentToSegmentDist(p.x, p.y, q.x, q.y, u.x, u.y, v.x, v.y);
  };
  const polygonToPolygonGap = (a: CopperItem, b: CopperItem): number => {
    const aPts = a.points!;
    const bPts = b.points!;
    const overlaps =
      aPts.some((p) => inRegion(b, p.x, p.y)) ||
      bPts.some((p) => inRegion(a, p.x, p.y)) ||
      edgeDistCapped(aPts, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v))) === 0;
    if (overlaps) {
      // Edge crossing confined to a cutout of either pour is not contact:
      // require a vertex/edge sample in the other region.
      const sampleIn = (from: CopperItem, to: CopperItem): boolean => {
        const fp = from.points!;
        for (let i = 0; i < fp.length; i++) {
          const p = fp[i];
          const q = fp[(i + 1) % fp.length];
          for (const t of [0, 0.25, 0.5, 0.75]) {
            if (inRegion(to, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t)) return true;
          }
        }
        return false;
      };
      if (sampleIn(a, b) || sampleIn(b, a)) return -0.001;
    }
    let min = edgeDistCapped(aPts, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v)));
    for (const cut of a.cutouts ?? []) {
      min = Math.min(min, edgeDistCapped(cut, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v))));
    }
    for (const cut of b.cutouts ?? []) {
      min = Math.min(min, edgeDistCapped(aPts, (p, q) => edgeDistCapped(cut, (u, v) => segSegCapped(p, q, u, v))));
    }
    return min;
  };
  const copperGap = (a: CopperItem, b: CopperItem): number => {
    if (a.kind === 'polygon' && b.kind === 'polygon') return polygonToPolygonGap(a, b);
    if (a.kind === 'polygon') return shapeToPolygonGap(b, a);
    if (b.kind === 'polygon') return shapeToPolygonGap(a, b);
    if (a.kind === 'trace' && b.kind === 'trace') {
      const sa = a.seg!;
      const sb = b.seg!;
      return segmentToSegmentDist(sa.x1, sa.y1, sa.x2, sa.y2, sb.x1, sb.y1, sb.x2, sb.y2) - (sa.widthMm + sb.widthMm) / 2;
    }
    if (a.kind === 'trace' || b.kind === 'trace') {
      const trace = a.kind === 'trace' ? a : b;
      const other = a.kind === 'trace' ? b : a;
      const s = trace.seg!;
      const hw = Math.max(0, s.widthMm) / 2;
      if (other.rect) return segmentToRectDist(s.x1, s.y1, s.x2, s.y2, other.rect) - hw;
      return pointToSegmentDist(other.cx, other.cy, s.x1, s.y1, s.x2, s.y2) - (other.circleR ?? 0) - hw;
    }
    if (a.rect && b.rect) return rectToRectDist(a.rect, b.rect);
    if (a.rect) return pointToRectDist(b.cx, b.cy, a.rect) - (b.circleR ?? 0);
    if (b.rect) return pointToRectDist(a.cx, a.cy, b.rect) - (a.circleR ?? 0);
    return Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.circleR ?? 0) - (b.circleR ?? 0);
  };

  const minClear = config.minTraceClearanceMm;
  // Worst gap per (layer, net pair, location) so replicated via pads/holes
  // and arc chords report once instead of flooding counts.
  const worst = new Map<string, { a: CopperItem; b: CopperItem; gap: number; x: number; y: number }>();
  for (const items of itemsByLayer.values()) {
    if (items.length < 2) continue;
    const entries: SpatialEntry<{ idx: number; item: CopperItem }>[] = items.map((item, idx) => ({
      minX: item.minX, minY: item.minY, maxX: item.maxX, maxY: item.maxY, item: { idx, item },
    }));
    const tree = SpatialIndex.bulkLoad(entries);
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i].item.item;
      const candidates = tree.search({
        minX: a.minX - minClear, minY: a.minY - minClear,
        maxX: a.maxX + minClear, maxY: a.maxY + minClear,
      });
      for (const cand of candidates) {
        if (cand.item.idx <= i) continue;
        const b = cand.item.item;
        if (a.net && b.net && a.net === b.net && !a.checkAllNets && !b.checkAllNets) continue;
        if (!a.net && !a.checkAllNets) continue;
        if (!b.net && !b.checkAllNets) continue;
        // Bbox lower bound already >= limit: exact gap cannot violate.
        const bboxGap = Math.hypot(
          Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX)),
          Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY)),
        );
        if (bboxGap >= minClear && minClear > 0) continue;
        const gap = copperGap(a, b);
        if (!(gap < minClear - 1e-5)) continue;
        const anchor = a.kind === 'pad' || a.kind === 'hole' ? a : b.kind === 'pad' || b.kind === 'hole' ? b : null;
        const x = anchor ? anchor.cx : (a.cx + b.cx) / 2;
        const y = anchor ? anchor.cy : (a.cy + b.cy) / 2;
        const nets = [a.net || '__NPTH__', b.net || '__NPTH__'].sort();
        const key = `${a.layerKey}|${nets[0]}|${nets[1]}|${Math.round(x * 10)}|${Math.round(y * 10)}`;
        const prev = worst.get(key);
        if (!prev || gap < prev.gap) worst.set(key, { a, b, gap, x, y });
      }
    }
  }
  for (const { a, b, gap, x, y } of worst.values()) {
    const isDrill = a.kind === 'hole' || b.kind === 'hole';
    const detail = gap < 0 ? `overlap ${Math.abs(gap).toFixed(3)} mm` : `clearance ${gap.toFixed(3)} mm`;
    push({
      rule: isDrill ? 'drill-clearance' : 'trace-clearance',
      severity: gap < minClear * (isDrill ? 0.5 : 0.6) ? 'error' : 'warning',
      message: `${a.label} ${detail} to ${b.label} on ${a.layerName} < ${minClear.toFixed(3)} mm`,
      measuredMm: Math.max(0, gap),
      limitMm: minClear,
      layerName: a.layerName,
      netName: a.net || b.net || undefined,
      xMm: x,
      yMm: y,
      targetIds: [a.net ? `net/${a.net}` : '', b.net ? `net/${b.net}` : ''].filter(Boolean),
    });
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
