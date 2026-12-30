import type { IpcBoardGeometry, IpcHoleFeature, IpcTraceSegment } from '../../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../../core/pluginTypes';
import type { SpatialEntry, SpatialIndex } from '../../../core/spatialIndex';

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

export type DrcSpatialIndexId =
  | 'profile'
  | 'copperByLayer'
  | 'holes'
  | 'planeSolids'
  | 'components';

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
  enabledRules?: readonly DrcRuleId[];
}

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

export type DrcViolationInput = Omit<DrcViolation, 'id'>;

export interface DrcReport {
  checkedTraces: number;
  checkedHoles: number;
  checkedComponents: number;
  checkedNets: number;
  errorCount: number;
  warningCount: number;
  truncated: boolean;
  elapsedMs: number;
  /** Per-rule emit/filter time, excluding spatial-index builds and shared computations below. */
  ruleTimingsMs?: Partial<Record<DrcRuleId, number>>;
  /** Lazy spatial-index build time, excluded from ruleTimingsMs. */
  indexTimingsMs?: Partial<Record<DrcSpatialIndexId, number>>;
  /** Shared computations (e.g. trace+drill clearance pair scan), excluded from ruleTimingsMs. */
  sharedTimingsMs?: Partial<Record<DrcSharedComputationId, number>>;
  violations: DrcViolation[];
}

export type DrcSharedComputationId = 'clearance';

export interface DrcProgressEvent {
  /** 'starting' fires before the rule runs; 'completed' after it finishes. */
  phase: 'starting' | 'completed';
  completedRules: number;
  totalRules: number;
  currentRule: DrcRuleId;
  label: string;
  elapsedMs: number;
}

export interface DrcCheckOptions {
  onProgress?: (progress: DrcProgressEvent) => void;
  isCancelled?: () => boolean;
  cancelCheckInterval?: number;
}

export class DrcCancelledError extends Error {
  constructor(message = 'DRC cancelled') {
    super(message);
    this.name = 'DrcCancelledError';
  }
}

export interface LocalBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface OrientedRect {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  cos: number;
  sin: number;
}

export type CopperKind = 'trace' | 'pad' | 'polygon' | 'hole';

export interface CopperItem {
  kind: CopperKind;
  net: string;
  label: string;
  layerKey: string;
  layerName: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  seg?: IpcTraceSegment;
  circleR?: number;
  rect?: OrientedRect;
  points?: ReadonlyArray<{ x: number; y: number }>;
  cutouts?: Array<ReadonlyArray<{ x: number; y: number }>>;
  holeSpanTag?: string;
  checkAllNets?: boolean;
}

export interface ClearancePair {
  a: CopperItem;
  b: CopperItem;
  gap: number;
  x: number;
  y: number;
}

export interface ProfileData {
  profileOutlines: Array<ReadonlyArray<{ x: number; y: number }>>;
  profileCutouts: Array<ReadonlyArray<{ x: number; y: number }>>;
  hasProfile: boolean;
  edgeRings: Array<ReadonlyArray<{ x: number; y: number }>>;
  isPointInsideBoard: (x: number, y: number) => boolean;
}

export interface HoleIndexEntry {
  h: IpcHoleFeature;
  idx: number;
  r: number;
}

export interface PlaneSolidEntry {
  net: string;
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ComponentIndexEntry {
  refDes: string;
  side: string;
  id: string;
  boxes: LocalBox[];
  isCross: boolean;
}

export interface CopperLayerData {
  itemsByLayer: Map<string, CopperItem[]>;
  treesByLayer: Map<string, SpatialIndex<{ idx: number; item: CopperItem }>>;
}

export interface DrcContext {
  readonly geometry: IpcBoardGeometry;
  readonly bomRows: readonly BomRow[];
  readonly nets: readonly NetSummary[];
  readonly pins: readonly PinSummary[];
  readonly config: DrcRuleConfig;
  readonly netTraceCounts: Map<string, number>;
  readonly netPolygonCounts: Map<string, number>;
  readonly netPadCounts: Map<string, number>;
  readonly pinsByNet: Map<string, number>;
  getProfile(): ProfileData;
  getCopperLayerData(): CopperLayerData;
  iterateClearanceViolations(rule: 'trace-clearance' | 'drill-clearance'): Iterable<DrcViolationInput>;
  /** Build declared spatial indexes up front so their cost is not attributed to a rule. */
  ensureIndexes(ids: readonly DrcSpatialIndexId[]): void;
  getSharedComputationTimingsMs(): Partial<Record<DrcSharedComputationId, number>>;
  getHoleIndex(): { entries: SpatialEntry<HoleIndexEntry>[]; tree: SpatialIndex<HoleIndexEntry> | null };
  getPlaneSolidsByLayer(): Map<string, PlaneSolidEntry[]>;
  getComponentIndex(): { entries: SpatialEntry<ComponentIndexEntry>[]; tree: SpatialIndex<ComponentIndexEntry> | null };
  holeIntersectsLayer(h: IpcHoleFeature, targetLayer: string): boolean;
  spansOverlap(a: IpcHoleFeature, b: IpcHoleFeature): boolean;
  checkCancelled(iteration: number): void;
  getIndexBuildStats(): {
    builtIndexes: DrcSpatialIndexId[];
    indexTimingsMs: Partial<Record<DrcSpatialIndexId, number>>;
  };
}

export interface DrcRuleModule {
  readonly id: DrcRuleId;
  readonly label: string;
  readonly requiredIndexes: readonly DrcSpatialIndexId[];
  /** Stream findings; the engine counts/caps each one without retaining the full list. */
  run(ctx: DrcContext): Iterable<DrcViolationInput>;
}

/* ------------------------------------------- Shared geometry primitives */

const DUMMY_NET_RE = /^(?:\$NONE\$|NONE|NC|NC[_-].*|NO[_-]?CONNECT.*|UNCONNECTED.*|DUMMY.*)$/i;

export function isDummyNetName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return DUMMY_NET_RE.test(trimmed);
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

export function bboxOfPoints(pts: ReadonlyArray<{ x: number; y: number }>): LocalBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function rectCorners(r: OrientedRect): Array<{ x: number; y: number }> {
  return [
    { x: -r.halfW, y: -r.halfH },
    { x: r.halfW, y: -r.halfH },
    { x: r.halfW, y: r.halfH },
    { x: -r.halfW, y: r.halfH },
  ].map((p) => ({
    x: r.cx + p.x * r.cos - p.y * r.sin,
    y: r.cy + p.x * r.sin + p.y * r.cos,
  }));
}

export function pointToRectDist(px: number, py: number, r: OrientedRect): number {
  const dx = px - r.cx;
  const dy = py - r.cy;
  const lx = Math.abs(dx * r.cos + dy * r.sin) - r.halfW;
  const ly = Math.abs(-dx * r.sin + dy * r.cos) - r.halfH;
  if (lx <= 0 && ly <= 0) return 0;
  return Math.hypot(Math.max(lx, 0), Math.max(ly, 0));
}

export function segmentToRectDist(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: OrientedRect,
): number {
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
}

export function rectToRectDist(a: OrientedRect, b: OrientedRect): number {
  const ca = rectCorners(a);
  const cb = rectCorners(b);
  if (ca.some((p) => pointToRectDist(p.x, p.y, b) === 0)) return 0;
  if (cb.some((p) => pointToRectDist(p.x, p.y, a) === 0)) return 0;
  let min = Infinity;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      min = Math.min(
        min,
        segmentToSegmentDist(
          ca[i].x,
          ca[i].y,
          ca[(i + 1) % 4].x,
          ca[(i + 1) % 4].y,
          cb[j].x,
          cb[j].y,
          cb[(j + 1) % 4].x,
          cb[(j + 1) % 4].y,
        ),
      );
      if (min === 0) return 0;
    }
  }
  return min;
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
