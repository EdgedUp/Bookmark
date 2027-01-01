/**
 * Test coverage / probe access audit (pure, DOM-free).
 *
 * Estimates ICT / flying-probe testability from parsed geometry:
 * every net is tiered by its best probe access (dedicated test
 * point > via/plated hole > component pad only > none), then the
 * chosen probe per net (plus every dedicated test point) is checked
 * for target size, clearance to other-net copper and component
 * bodies, same-side probe spacing, board-edge distance, and
 * obstruction under component bodies. Board-level checks cover
 * testable-net coverage, critical-net coverage, estimated fixture
 * force, ground-probe ratio, and what-if depop impact (removing a
 * test point that a net depends on).
 *
 * Honesty rules: heuristic audit, NOT a fixture design or a
 * boundary-scan / functional-test model. Solder-mask tenting,
 * probe-tip style, and fixture-vendor rules are not in IPC-2581
 * geometry; via probing assumes untented vias at low confidence.
 * Component-pad probing is reported as marginal access, never as
 * equivalent to a dedicated test point.
 */
import type { IpcBoardGeometry, IpcPadFeature } from '../../core/ipcGeometryParser';
import { classifyEmcNet, type EmcNetClass, type EmcNetTags } from '../emc/emcSettings';
import { inferComponentKind } from '../connectivity/componentKind';
import { resolveSpanLayers } from '../connectivity/connectivityGeometry';
import {
  TESTCOV_DEFAULT_THRESHOLDS, TESTCOV_THRESHOLD_CAPS,
  type TestcovThresholds,
} from './testcovSettings';

export { TESTCOV_DEFAULT_THRESHOLDS, type TestcovThresholds };

export type TestcovSeverity = 'info' | 'warning' | 'severe';
export type TestcovCategory =
  | 'untestable-net' | 'pad-only-access' | 'top-only-access'
  | 'target-size' | 'probe-clearance' | 'probe-spacing'
  | 'edge-clearance' | 'obstruction' | 'coverage'
  | 'fixture' | 'depop-impact' | 'redundant-testpoint';

export const TESTCOV_CATEGORIES: TestcovCategory[] = [
  'untestable-net', 'pad-only-access', 'top-only-access',
  'target-size', 'probe-clearance', 'probe-spacing',
  'edge-clearance', 'obstruction', 'coverage',
  'fixture', 'depop-impact', 'redundant-testpoint',
];

export interface TestcovOptions {
  thresholds?: Partial<TestcovThresholds>;
  groundNets?: readonly string[];
  powerNets?: readonly string[];
  signalNets?: readonly string[];
  criticalNets?: readonly string[];
  removedRefDes?: ReadonlySet<string>;
  maxFindings?: number;
}

export interface TestcovFinding {
  id: string;
  category: TestcovCategory;
  severity: TestcovSeverity;
  netName: string;
  layerName: string | null;
  xMm: number;
  yMm: number;
  measuredMm: number | null;
  limitMm: number | null;
  /** Unit of measuredMm/limitMm (default mm). */
  measuredUnit?: 'mm' | '%' | 'N' | 'count';
  risk: number;
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
  suggestion: string;
  refDes?: string;
  /** Other net involved (spacing/clearance partner). */
  otherNetName?: string;
}

export type AccessTier = 'dedicated' | 'via' | 'pad-only' | 'none';

export interface TestcovClassSummary {
  netClass: EmcNetClass | 'critical';
  nets: number;
  testable: number;
  dedicated: number;
  padOnly: number;
  untestable: number;
  coveragePct: number | null;
}

export interface TestcovAuditResult {
  findings: TestcovFinding[];
  /** Null when no nets were identified (nothing to score). */
  score: number | null;
  counts: Record<TestcovSeverity, number>;
  byCategory: Record<TestcovCategory, number>;
  classes: TestcovClassSummary[];
  stats: {
    nets: number; testableNets: number; dedicatedNets: number;
    viaOnlyNets: number; padOnlyNets: number; untestableNets: number;
    criticalNets: number; criticalTestable: number;
    coveragePct: number | null; criticalCoveragePct: number | null;
    testPoints: number; removedTestPoints: number;
    probes: number; bottomProbes: number; topProbes: number;
    groundProbes: number; estimatedForceN: number;
    truncated: boolean; whatIf: boolean;
    totalFindings?: number; shownFindings?: number;
  };
  caveats: string[];
  thresholds: TestcovThresholds;
}

const CRITICAL_NAME_RE = /(^|[_-])(reset|rst|jtag|swd|swclk|swdio|tck|tms|tdi|tdo|trst|prog|boot|enable|pgood|wake|irq|interrupt)([_-]|$|\d)/i;
const NO_CONNECT_RE = /^(nc|n\/c|no[_-]?connect|unconnected|not[_-]?connected)([_-].*)?$/i;
/** Typical ICT spring-probe force per probe (newtons). */
export const PROBE_FORCE_N = 0.65;

export function isCriticalNet(
  name: string, netClass: EmcNetClass, criticalTags?: ReadonlySet<string>,
): boolean {
  if (criticalTags?.size) {
    const key = name.trim().toLowerCase();
    if (criticalTags.has(key)) return true;
    for (const pat of criticalTags) {
      if (!pat.includes('*')) continue;
      const re = new RegExp(`^${pat.split('*').map(
        (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      if (re.test(key)) return true;
    }
  }
  return netClass !== 'signal' || CRITICAL_NAME_RE.test(name);
}

interface AccessPoint {
  net: string;
  x: number; y: number;
  side: 'TOP' | 'BOTTOM';
  kind: 'testpoint' | 'via' | 'pad';
  targetMm: number;
  layerName: string | null;
  refDes?: string;
  stepInstance?: string;
}

interface NetInfo {
  name: string;
  stepInstance?: string;
  netClass: EmcNetClass;
  critical: boolean;
  pinCount: number;
  cx: number; cy: number;
  access: AccessPoint[];
  tier: AccessTier;
}

const KIND_RANK = { testpoint: 3, via: 2, pad: 1 } as const;

function sanitizeThresholds(
  partial?: Partial<TestcovThresholds>,
): TestcovThresholds {
  const t = { ...TESTCOV_DEFAULT_THRESHOLDS };
  if (partial) {
    for (const k of Object.keys(t) as Array<keyof TestcovThresholds>) {
      const v = partial[k];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        t[k] = Math.min(v, TESTCOV_THRESHOLD_CAPS[k]);
      }
    }
  }
  t.targetSevereMm = Math.min(t.targetSevereMm, t.targetWarnMm);
  t.coverageSeverePct = Math.min(t.coverageSeverePct, t.coverageWarnPct);
  t.clearanceSevereMm = Math.min(t.clearanceSevereMm, t.clearanceWarnMm);
  t.spacingSevereMm = Math.min(t.spacingSevereMm, t.spacingWarnMm);
  t.edgeSevereMm = Math.min(t.edgeSevereMm, t.edgeWarnMm);
  return t;
}

function distToSegment(
  px: number, py: number, x1: number, y1: number, x2: number, y2: number,
): number {
  const dx = x2 - x1; const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const u = len2 === 0 ? 0
    : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + u * dx), py - (y1 + u * dy));
}

export function runTestCoverageAudit(
  geometry: IpcBoardGeometry | null,
  options: TestcovOptions = {},
): TestcovAuditResult {
  const thresholds = sanitizeThresholds(options.thresholds);
  const caveats = [
    'Heuristic probe-access audit — not a fixture design, boundary-scan, or functional-test model.',
    'Via probing assumes untented vias; solder-mask tenting is not in the parsed geometry.',
    'Component-pad access is marginal (solder-joint probing); only dedicated test points and vias count as testable.',
    'Clearance uses outer pads, holes, sampled traces, and pour polygons; obstruction uses component pad bounding boxes, not 3D bodies or fixture keepouts.',
    'What-if removal of a component leaves its bare pads probeable; only removed test points lose access.',
  ];
  const empty = (score: number | null): TestcovAuditResult => ({
    findings: [], score,
    counts: { info: 0, warning: 0, severe: 0 },
    byCategory: Object.fromEntries(
      TESTCOV_CATEGORIES.map((c) => [c, 0])) as Record<TestcovCategory, number>,
    classes: [],
    stats: {
      nets: 0, testableNets: 0, dedicatedNets: 0, viaOnlyNets: 0,
      padOnlyNets: 0, untestableNets: 0, criticalNets: 0,
      criticalTestable: 0, coveragePct: null, criticalCoveragePct: null,
      testPoints: 0, removedTestPoints: 0, probes: 0, bottomProbes: 0,
      topProbes: 0, groundProbes: 0, estimatedForceN: 0,
      truncated: false, whatIf: Boolean(options.removedRefDes?.size),
    },
    caveats, thresholds,
  });
  if (!geometry) return empty(null);

  const tags: EmcNetTags = {
    ground: new Set((options.groundNets ?? []).map((s) => s.toLowerCase())),
    power: new Set((options.powerNets ?? []).map((s) => s.toLowerCase())),
    signal: new Set((options.signalNets ?? []).map((s) => s.toLowerCase())),
  };
  const criticalTags = new Set(
    (options.criticalNets ?? []).map((s) => s.toLowerCase()));
  const removed = options.removedRefDes ?? new Set<string>();
  const layers = geometry.conductorLayers ?? [];
  const topLayer = layers[0] ?? null;
  const bottomLayer = layers.length > 1 ? layers[layers.length - 1] : null;
  const sideCache = new Map<string, 'TOP' | 'BOTTOM' | null>();
  const sideOfLayer = (layerName: string): 'TOP' | 'BOTTOM' | null => {
    const cached = sideCache.get(layerName);
    if (cached !== undefined) return cached;
    const result = sideOfLayerUncached(layerName);
    sideCache.set(layerName, result);
    return result;
  };
  const sideOfLayerUncached = (layerName: string): 'TOP' | 'BOTTOM' | null => {
    // Solder-mask/paste/silkscreen layers are not probeable copper
    // even when declared TOP/BOTTOM (SM_TOP via openings etc.).
    if (/(^|[_-])(sm|pm|ss|soldermask|paste|silk|mask)([_-]|$)/i.test(layerName)) {
      return null;
    }
    if (!layers.length) return 'TOP';
    if (topLayer && layerName === topLayer) return 'TOP';
    if (bottomLayer && layerName === bottomLayer) return 'BOTTOM';
    const declared = (geometry.layerSides?.[layerName] ?? '').toUpperCase();
    if (declared === 'TOP') return 'TOP';
    if (declared === 'BOTTOM') return 'BOTTOM';
    // Vendor pad/drill layers (top_pads_1, bot_pads_28, d_1_28) are
    // not conductor names; resolve them to stackup indices.
    const resolved = resolveSpanLayers(layerName, layerName, layers).layers;
    if (resolved?.length) {
      if (topLayer && resolved.includes(topLayer)) return 'TOP';
      if (bottomLayer && resolved.includes(bottomLayer)) return 'BOTTOM';
    }
    return null;
  };
  const sidesOfSpan = (
    fromLayer?: string, toLayer?: string,
  ): Set<'TOP' | 'BOTTOM'> => {
    const sides = new Set<'TOP' | 'BOTTOM'>();
    const resolved = resolveSpanLayers(fromLayer, toLayer, layers).layers;
    if (resolved?.length) {
      if (topLayer && resolved.includes(topLayer)) sides.add('TOP');
      if (bottomLayer && resolved.includes(bottomLayer)) sides.add('BOTTOM');
      return sides;
    }
    const fromSide = fromLayer ? sideOfLayer(fromLayer) : null;
    const toSide = toLayer ? sideOfLayer(toLayer) : null;
    if (fromSide) sides.add(fromSide);
    if (toSide) sides.add(toSide);
    return sides;
  };

  const compKey = (refDes: string, stepInstance?: string) =>
    `${refDes}|${stepInstance ?? ''}`;
  const compKind = new Map<string, ReturnType<typeof inferComponentKind>>();
  const compSide = new Map<string, string>();
  let testPoints = 0; let removedTestPoints = 0;
  for (const c of geometry.components ?? []) {
    const kind = inferComponentKind(c.refDes, c.part, c.packageRef);
    compKind.set(compKey(c.refDes, c.stepInstance), kind);
    compSide.set(compKey(c.refDes, c.stepInstance), c.side);
    if (kind === 'testpoint') {
      testPoints += 1;
      if (removed.has(c.refDes)) removedTestPoints += 1;
    }
  }
  const kindOfPad = (pad: IpcPadFeature) => (pad.componentRef
    ? compKind.get(compKey(pad.componentRef, pad.stepInstance))
      ?? inferComponentKind(pad.componentRef)
    : undefined);

  // ---- Collect nets + access points ----
  const nets = new Map<string, NetInfo>();
  const pinSets = new Map<string, Set<string>>();
  const centroid = new Map<string, { sx: number; sy: number; n: number }>();
  // Panel instances are physically separate boards: the same net
  // name in two instances needs probe access in each.
  const netKey = (name: string, stepInstance?: string) =>
    `${name.trim().toLowerCase()}|${stepInstance ?? ''}`;
  const netOf = (name: string, stepInstance?: string): NetInfo | null => {
    const n = name.trim();
    if (!n || NO_CONNECT_RE.test(n)) return null;
    const key = netKey(n, stepInstance);
    let info = nets.get(key);
    if (!info) {
      const netClass = classifyEmcNet(n, tags);
      info = {
        name: n, stepInstance, netClass,
        critical: isCriticalNet(n, netClass, criticalTags),
        pinCount: 0, cx: 0, cy: 0, access: [], tier: 'none',
      };
      nets.set(key, info);
    }
    return info;
  };
  const notePin = (net: string, x: number, y: number, pinKey?: string) => { // net = netKey
    const c = centroid.get(net) ?? { sx: 0, sy: 0, n: 0 };
    c.sx += x; c.sy += y; c.n += 1;
    centroid.set(net, c);
    if (pinKey) {
      const s = pinSets.get(net) ?? new Set<string>();
      s.add(pinKey);
      pinSets.set(net, s);
    }
  };

  const accessRaw: AccessPoint[] = [];
  let bareTestPads = 0;
  // Baseline (pre-removal) dedicated access, for depop impact.
  const baselineDedicated = new Set<string>();
  for (const pad of geometry.pads ?? []) {
    const info = pad.net ? netOf(pad.net, pad.stepInstance) : null;
    if (!info) continue;
    if (pad.componentRef && pad.pin) {
      notePin(netKey(info.name, info.stepInstance), pad.x, pad.y,
        `${pad.componentRef}|${pad.stepInstance ?? ''}|${pad.pin}`);
    } else {
      notePin(netKey(info.name, info.stepInstance), pad.x, pad.y);
    }
    const side = sideOfLayer(pad.layerName);
    if (!side) continue;
    const kind = kindOfPad(pad);
    const targetMm = Math.min(
      pad.widthMm || pad.diameterMm || 0, pad.heightMm || pad.diameterMm || 0)
      || pad.diameterMm || 0;
    if (kind === 'testpoint' && pad.componentRef) {
      baselineDedicated.add(netKey(info.name, info.stepInstance));
      accessRaw.push({
        net: info.name, x: pad.x, y: pad.y, side,
        // Depopulated TP footprint pad remains probeable as a pad.
        kind: removed.has(pad.componentRef) ? 'pad' : 'testpoint',
        targetMm, layerName: pad.layerName, refDes: pad.componentRef,
        stepInstance: pad.stepInstance,
      });
    } else if ((pad.padUsage ?? '').toUpperCase() === 'VIA') {
      const spanSides = sidesOfSpan(pad.fromLayer, pad.toLayer);
      for (const viaSide of spanSides.size ? spanSides : [side]) {
        accessRaw.push({
          net: info.name, x: pad.x, y: pad.y, side: viaSide, kind: 'via',
          targetMm: pad.diameterMm || targetMm, layerName: pad.layerName,
          stepInstance: pad.stepInstance,
        });
      }
    } else if (pad.componentRef && kind !== 'mechanical') {
      accessRaw.push({
        net: info.name, x: pad.x, y: pad.y, side, kind: 'pad',
        targetMm, layerName: pad.layerName, refDes: pad.componentRef,
        stepInstance: pad.stepInstance,
      });
    } else if (!pad.componentRef
      && !/fiducial|mounting|tooling|mechanical|thermal|plane|keepout/i.test(pad.padUsage ?? '')) {
      // Bare outer pad with no component: a layout test pad.
      bareTestPads += 1;
      accessRaw.push({
        net: info.name, x: pad.x, y: pad.y, side, kind: 'testpoint',
        targetMm, layerName: pad.layerName, stepInstance: pad.stepInstance,
      });
      baselineDedicated.add(netKey(info.name, info.stepInstance));
    }
  }
  for (const hole of geometry.holes ?? []) {
    const info = hole.net ? netOf(hole.net, hole.stepInstance) : null;
    if (!info) continue;
    notePin(netKey(info.name, info.stepInstance), hole.x, hole.y);
    // Parser default platingStatus is 'VIA'; IPC values include
    // PLATED / NONPLATED / UNPLATED / NPTH.
    const plating = (hole.platingStatus ?? '').toUpperCase();
    const plated = !/NON|UNPLATED|NPTH|TOOLING/.test(plating)
      && /VIA|PLATED/.test(plating || 'VIA');
    if (!plated || hole.isSlot) continue;
    // Unknown annular ring: target 0 = unknown, never judged
    // against the drill diameter.
    const targetMm = hole.padDiameterMm ?? 0;
    const sides = sidesOfSpan(hole.fromLayer, hole.toLayer);
    if (!sides.size && !hole.fromLayer && !hole.toLayer) {
      sides.add('TOP'); sides.add('BOTTOM');
    }
    for (const side of sides) {
      accessRaw.push({
        net: info.name, x: hole.x, y: hole.y, side, kind: 'via',
        targetMm, layerName: side === 'TOP' ? topLayer : bottomLayer,
        stepInstance: hole.stepInstance,
      });
    }
  }
  const variantNetNames = new Set([...nets.values()]
    .filter((n) => n.stepInstance).map((n) => n.name.toLowerCase()));
  for (const [net, pins] of Object.entries(geometry.netPins ?? {})) {
    // netPins has no instance dimension; skip when panel-instance
    // variants of the net already carry their own pin sets.
    const hasVariant = variantNetNames.has(net.trim().toLowerCase());
    if (hasVariant) continue;
    const info = netOf(net);
    if (info && pins.length) {
      const key = netKey(info.name, info.stepInstance);
      const s = pinSets.get(key) ?? new Set<string>();
      pins.forEach((label) => {
        const dot = label.indexOf('.');
        s.add(dot > 0
          ? `${label.slice(0, dot)}|${info.stepInstance ?? ''}|${label.slice(dot + 1)}`
          : label);
      });
      pinSets.set(key, s);
    }
  }

  for (const trace of geometry.traces ?? []) {
    if (!trace.net) continue;
    const existing = nets.get(netKey(trace.net, trace.stepInstance));
    if (existing) continue;
    const info = netOf(trace.net, trace.stepInstance);
    if (info?.critical) notePin(netKey(info.name, info.stepInstance), trace.x1, trace.y1);
    else if (info) nets.delete(netKey(info.name, info.stepInstance));
  }
  // Dedupe coincident access (VIA pad + hole, per-layer fragments):
  // same net/side/rounded position keeps the best kind/target.
  const accessByKey = new Map<string, AccessPoint>();
  for (const a of accessRaw) {
    const key = `${a.net}|${a.side}|${Math.round(a.x * 20)},${Math.round(a.y * 20)}|${a.stepInstance ?? ''}`;
    const prev = accessByKey.get(key);
    if (!prev || KIND_RANK[a.kind] > KIND_RANK[prev.kind]
      || (KIND_RANK[a.kind] === KIND_RANK[prev.kind]
        && a.targetMm > prev.targetMm)) {
      accessByKey.set(key, a);
    }
  }
  for (const a of accessByKey.values()) nets.get(netKey(a.net, a.stepInstance))?.access.push(a);

  // Nets worth auditing: >= 2 pins, or critical/power/ground.
  const audited: NetInfo[] = [];
  for (const info of nets.values()) {
    const pinSetSize = pinSets.get(netKey(info.name, info.stepInstance))?.size ?? 0;
    const centroidN = centroid.get(netKey(info.name, info.stepInstance))?.n ?? 0;
    info.pinCount = pinSetSize || (centroidN >= 2 ? 2 : centroidN);
    const c = centroid.get(netKey(info.name, info.stepInstance));
    if (c && c.n) { info.cx = c.sx / c.n; info.cy = c.sy / c.n; }
    if (info.access.some((a) => a.kind === 'testpoint')) info.tier = 'dedicated';
    else if (info.access.some((a) => a.kind === 'via')) info.tier = 'via';
    else if (info.access.length) info.tier = 'pad-only';
    else info.tier = 'none';
    if (info.pinCount >= 2 || info.critical) {
      audited.push(info);
    }
  }
  if (!audited.length) return empty(null);
  audited.sort((a, b) => a.name.localeCompare(b.name));

  const findings: TestcovFinding[] = [];
  let seq = 0;
  const add = (f: Omit<TestcovFinding, 'id'>) => {
    seq += 1;
    findings.push({ ...f, id: `tc-${seq}` });
  };

  // ---- Spatial indexes for clearance / obstruction ----
  interface ObstaclePad {
    net: string; x: number; y: number; r: number;
    side: 'TOP' | 'BOTTOM'; refDes?: string; stepInstance?: string;
  }
  const obstaclePads: ObstaclePad[] = [];
  const compBoxes = new Map<string, {
    refDes: string; side: string; stepInstance?: string;
    minX: number; minY: number; maxX: number; maxY: number;
  }>();
  for (const pad of geometry.pads ?? []) {
    const side = sideOfLayer(pad.layerName);
    if (!side || !pad.net) continue;
    obstaclePads.push({
      net: pad.net.trim(), x: pad.x, y: pad.y,
      r: Math.max(pad.widthMm, pad.heightMm, pad.diameterMm) / 2,
      side, refDes: pad.componentRef, stepInstance: pad.stepInstance,
    });
    if (pad.componentRef && !removed.has(pad.componentRef)) {
      const key = compKey(pad.componentRef, pad.stepInstance);
      const box = compBoxes.get(key) ?? {
        refDes: pad.componentRef,
        side: compSide.get(key) ?? side,
        stepInstance: pad.stepInstance,
        minX: pad.x, minY: pad.y, maxX: pad.x, maxY: pad.y,
      };
      box.minX = Math.min(box.minX, pad.x); box.maxX = Math.max(box.maxX, pad.x);
      box.minY = Math.min(box.minY, pad.y); box.maxY = Math.max(box.maxY, pad.y);
      compBoxes.set(key, box);
    }
  }
  // Holes (annular rings / drill keepouts) are probe obstacles too.
  for (const hole of geometry.holes ?? []) {
    const sides = sidesOfSpan(hole.fromLayer, hole.toLayer);
    for (const side of sides.size ? sides : ['TOP', 'BOTTOM'] as const) {
      obstaclePads.push({
        net: (hole.net ?? '').trim(), x: hole.x, y: hole.y,
        r: (hole.padDiameterMm ?? hole.diameterMm) / 2,
        side, stepInstance: hole.stepInstance,
      });
    }
  }
  // Outer-layer traces sampled into the obstacle grid.
  for (const trace of geometry.traces ?? []) {
    const side = sideOfLayer(trace.layerName);
    if (!side || !trace.net) continue;
    const len = Math.hypot(trace.x2 - trace.x1, trace.y2 - trace.y1);
    const steps = Math.max(1, Math.min(200, Math.ceil(len / 1)));
    for (let i = 0; i <= steps; i++) {
      obstaclePads.push({
        net: trace.net.trim(),
        x: trace.x1 + ((trace.x2 - trace.x1) * i) / steps,
        y: trace.y1 + ((trace.y2 - trace.y1) * i) / steps,
        r: (trace.widthMm || 0.1) / 2,
        side, stepInstance: trace.stepInstance,
      });
    }
  }
  // Outer-layer pours: bbox-prefiltered polygon clearance.
  const pours = (geometry.polygons ?? [])
    .filter((poly) => !poly.isHole && poly.net && poly.points.length >= 3)
    .map((poly) => {
      const xs = poly.points.map((pt) => pt.x);
      const ys = poly.points.map((pt) => pt.y);
      return {
        net: poly.net.trim(), side: sideOfLayer(poly.layerName),
        points: poly.points, stepInstance: poly.stepInstance,
        minX: Math.min(...xs), maxX: Math.max(...xs),
        minY: Math.min(...ys), maxY: Math.max(...ys),
      };
    })
    .filter((poly) => poly.side);
  const CELL = 2;
  const grid = new Map<string, ObstaclePad[]>();
  for (const p of obstaclePads) {
    const key = `${p.side}|${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
    const arr = grid.get(key) ?? [];
    arr.push(p);
    grid.set(key, arr);
  }
  const nearbyPads = (x: number, y: number, side: string, radius: number) => {
    const out: ObstaclePad[] = [];
    const c0x = Math.floor((x - radius) / CELL);
    const c1x = Math.floor((x + radius) / CELL);
    const c0y = Math.floor((y - radius) / CELL);
    const c1y = Math.floor((y + radius) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cy = c0y; cy <= c1y; cy++) {
        const arr = grid.get(`${side}|${cx},${cy}`);
        if (arr) out.push(...arr);
      }
    }
    return out;
  };
  const outlineRings = [
    ...(geometry.profileOutlines?.length
      ? geometry.profileOutlines
      : geometry.profileOutline?.length ? [geometry.profileOutline] : []),
    ...(geometry.profileCutouts ?? []),
  ].filter((r) => r.length >= 2);

  interface ProbeQuality {
    clearanceMm: number; clearanceNet: string | null;
    clearanceRefDes?: string; obstructedBy: string | null;
    edgeMm: number;
  }
  const qualityCache = new Map<AccessPoint, ProbeQuality>();
  const qualityOf = (probe: AccessPoint): ProbeQuality => {
    const hit = qualityCache.get(probe);
    if (hit) return hit;
    let clearanceMm = Infinity; let clearanceNet: string | null = null;
    let clearanceRefDes: string | undefined;
    const searchR = thresholds.clearanceWarnMm + probe.targetMm / 2 + 3;
    for (const p of nearbyPads(probe.x, probe.y, probe.side, searchR)) {
      if (p.net.toLowerCase() === probe.net.toLowerCase()) continue;
      if (p.stepInstance !== probe.stepInstance
        && p.stepInstance && probe.stepInstance) continue;
      const clear = Math.hypot(p.x - probe.x, p.y - probe.y)
        - p.r - probe.targetMm / 2;
      if (clear < clearanceMm) {
        clearanceMm = clear; clearanceNet = p.net; clearanceRefDes = p.refDes;
      }
    }
    for (const pour of pours) {
      if (pour.side !== probe.side) continue;
      if (pour.net.toLowerCase() === probe.net.toLowerCase()) continue;
      if (pour.stepInstance !== probe.stepInstance
        && pour.stepInstance && probe.stepInstance) continue;
      const expand = thresholds.clearanceWarnMm + probe.targetMm / 2;
      if (probe.x < pour.minX - expand || probe.x > pour.maxX + expand
        || probe.y < pour.minY - expand || probe.y > pour.maxY + expand) continue;
      let inside = false;
      let edge = Infinity;
      const pts = pour.points;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i].x; const yi = pts[i].y;
        const xj = pts[j].x; const yj = pts[j].y;
        if ((yi > probe.y) !== (yj > probe.y)
          && probe.x < ((xj - xi) * (probe.y - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
        edge = Math.min(edge, distToSegment(probe.x, probe.y, xj, yj, xi, yi));
      }
      const clear = (inside ? -edge : edge) - probe.targetMm / 2;
      if (clear < clearanceMm) {
        clearanceMm = clear; clearanceNet = pour.net; clearanceRefDes = undefined;
      }
    }
    let obstructedBy: string | null = null;
    for (const box of compBoxes.values()) {
      if (box.refDes === probe.refDes) continue;
      if (box.side !== probe.side && box.side !== 'OTHER') continue;
      if (box.stepInstance !== probe.stepInstance
        && box.stepInstance && probe.stepInstance) continue;
      const kind = compKind.get(compKey(box.refDes, box.stepInstance));
      if (kind === 'testpoint' || kind === 'mechanical') continue;
      const w = box.maxX - box.minX; const h = box.maxY - box.minY;
      if (w < 1.5 || h < 1.5) continue;
      if (probe.x > box.minX && probe.x < box.maxX
        && probe.y > box.minY && probe.y < box.maxY) {
        obstructedBy = box.refDes;
        break;
      }
    }
    let edgeMm = Infinity;
    for (const ring of outlineRings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]; const b = ring[(i + 1) % ring.length];
        edgeMm = Math.min(edgeMm,
          distToSegment(probe.x, probe.y, a.x, a.y, b.x, b.y));
      }
    }
    const quality = { clearanceMm, clearanceNet, clearanceRefDes, obstructedBy, edgeMm };
    qualityCache.set(probe, quality);
    return quality;
  };

  // ---- Chosen probes: best access per net by quality ----
  // One probe per net (ground/power keep every dedicated TP for
  // fixture current/return), chosen by kind, side, target,
  // clearance, obstruction, and edge distance so a clean alternate
  // via is preferred over an obstructed one.
  const chosen: AccessPoint[] = [];
  const probeScore = (a: AccessPoint) => {
    const q = qualityOf(a);
    return KIND_RANK[a.kind] * 10
      + (a.side === 'BOTTOM' ? 5 : 0)
      + Math.min(a.targetMm || 0.5, 1.5) * 2
      + Math.min(Math.max(q.clearanceMm, -1), 1) * 3
      - (q.obstructedBy ? 25 : 0)
      - (q.edgeMm < thresholds.edgeWarnMm ? 5 : 0);
  };
  for (const info of audited) {
    const tps = info.access.filter((a) => a.kind === 'testpoint');
    const candidates = info.access.filter((a) => a.kind !== 'pad');
    if ((info.netClass === 'ground' || info.netClass === 'power') && tps.length) {
      chosen.push(...tps);
    } else if (candidates.length) {
      chosen.push([...candidates].sort((a, b) => probeScore(b) - probeScore(a))[0]);
    }
    if (tps.length > 1 && info.netClass !== 'ground' && info.netClass !== 'power') {
      add({
        category: 'redundant-testpoint', severity: 'info',
        netName: info.name, layerName: tps[0].layerName,
        xMm: tps[0].x, yMm: tps[0].y,
        measuredMm: null, limitMm: null, risk: 10, confidence: 'high',
        evidence: `${tps.length} dedicated test points on one net; fixture needs one probe.`,
        suggestion: 'Keep the best-clearance test point; reclaim the others or document the redundancy.',
        refDes: tps[0].refDes,
      });
    }
  }

  // ---- Per-net access findings ----
  for (const info of audited) {
    const best = [...info.access].sort((a, b) =>
      KIND_RANK[b.kind] - KIND_RANK[a.kind] || b.targetMm - a.targetMm)[0];
    if (info.tier === 'none') {
      add({
        category: 'untestable-net',
        severity: info.critical ? 'severe' : 'warning',
        netName: info.name, layerName: null,
        xMm: info.cx, yMm: info.cy,
        measuredMm: null, limitMm: null,
        risk: info.critical ? 90 : 55, confidence: 'high',
        evidence: `${info.netClass} net with ${info.pinCount} pin(s) has no test point, via, or outer pad access.`,
        suggestion: 'Add a dedicated test point (bottom side preferred) or expose a via on an outer layer.',
      });
    } else if (info.tier === 'pad-only' && info.critical) {
      add({
        category: 'pad-only-access', severity: 'warning',
        netName: info.name, layerName: best?.layerName ?? null,
        xMm: best?.x ?? info.cx, yMm: best?.y ?? info.cy,
        measuredMm: best?.targetMm ?? null, limitMm: thresholds.targetWarnMm,
        risk: 60, confidence: 'medium',
        evidence: `Critical ${info.netClass} net is only probeable on a component pad (${best?.refDes ?? 'unknown'}); solder-joint probing is unreliable.`,
        suggestion: 'Add a dedicated test point or via access for this net.',
        refDes: best?.refDes,
      });
    } else if ((info.tier === 'dedicated' || info.tier === 'via')
      && info.critical
      && info.access.every((a) => a.side === 'TOP')) {
      add({
        category: 'top-only-access', severity: 'info',
        netName: info.name, layerName: best?.layerName ?? null,
        xMm: best?.x ?? info.cx, yMm: best?.y ?? info.cy,
        measuredMm: null, limitMm: null, risk: 25, confidence: 'medium',
        evidence: 'Critical net access is top-side only; a bottom fixture cannot probe it without a clamshell.',
        suggestion: 'Mirror access to the bottom side if a single-sided fixture is planned.',
        refDes: best?.refDes,
      });
    }
    if (removed.size && baselineDedicated.has(netKey(info.name, info.stepInstance))
      && info.tier !== 'dedicated') {
      add({
        category: 'depop-impact',
        severity: info.tier === 'none' || info.tier === 'pad-only'
          ? 'severe' : 'warning',
        netName: info.name, layerName: best?.layerName ?? null,
        xMm: best?.x ?? info.cx, yMm: best?.y ?? info.cy,
        measuredMm: null, limitMm: null,
        risk: info.tier === 'via' ? 45 : 85, confidence: 'high',
        evidence: `What-if removal deletes the dedicated test point; net drops to ${info.tier} access.`,
        suggestion: 'Do not depopulate this test point, or add alternate access first.',
      });
    }
  }

  // ---- Per-probe checks ----
  for (const probe of chosen) {
    const q = qualityOf(probe);
    if (probe.targetMm > 0 && probe.targetMm < thresholds.targetWarnMm) {
      const severe = probe.targetMm < thresholds.targetSevereMm;
      add({
        category: 'target-size', severity: severe ? 'severe' : 'warning',
        netName: probe.net, layerName: probe.layerName,
        xMm: probe.x, yMm: probe.y,
        measuredMm: probe.targetMm,
        limitMm: severe ? thresholds.targetSevereMm : thresholds.targetWarnMm,
        risk: severe ? 75 : 45, confidence: probe.kind === 'via' ? 'medium' : 'high',
        evidence: `${probe.kind} target is ${probe.targetMm.toFixed(2)} mm; ICT targets are typically >= ${thresholds.targetWarnMm.toFixed(2)} mm.`,
        suggestion: 'Enlarge the test pad / annular ring or add a dedicated test point.',
        refDes: probe.refDes,
      });
    }
    if (q.clearanceNet && q.clearanceMm < thresholds.clearanceWarnMm) {
      const severe = q.clearanceMm < thresholds.clearanceSevereMm;
      add({
        category: 'probe-clearance', severity: severe ? 'severe' : 'warning',
        netName: probe.net, layerName: probe.layerName,
        xMm: probe.x, yMm: probe.y,
        measuredMm: q.clearanceMm,
        limitMm: severe ? thresholds.clearanceSevereMm : thresholds.clearanceWarnMm,
        risk: severe ? 80 : 50, confidence: 'medium',
        evidence: `Best probe target is ${q.clearanceMm.toFixed(2)} mm (edge) from ${q.clearanceNet} copper${q.clearanceRefDes ? ` (${q.clearanceRefDes})` : ''} on the ${probe.side.toLowerCase()} side; probe head / target tolerance may short or miss.`,
        suggestion: 'Move the test point or increase clearance to neighboring copper.',
        refDes: probe.refDes, otherNetName: q.clearanceNet,
      });
    }
    if (q.obstructedBy) {
      add({
        category: 'obstruction', severity: 'severe',
        netName: probe.net, layerName: probe.layerName,
        xMm: probe.x, yMm: probe.y,
        measuredMm: null, limitMm: null, risk: 85, confidence: 'medium',
        evidence: `Best ${probe.kind} access sits under the ${q.obstructedBy} pad field; a fixture probe cannot reach it.`,
        suggestion: 'Move access outside the component body or add a test point in open area.',
        refDes: probe.refDes,
      });
    }
    if (outlineRings.length && q.edgeMm < thresholds.edgeWarnMm) {
      const severe = q.edgeMm < thresholds.edgeSevereMm;
      add({
        category: 'edge-clearance', severity: severe ? 'severe' : 'warning',
        netName: probe.net, layerName: probe.layerName,
        xMm: probe.x, yMm: probe.y,
        measuredMm: q.edgeMm,
        limitMm: severe ? thresholds.edgeSevereMm : thresholds.edgeWarnMm,
        risk: severe ? 70 : 40, confidence: 'high',
        evidence: `Best probe is ${q.edgeMm.toFixed(2)} mm from the board outline/cutout; fixture gasket and tooling pins need edge keepout.`,
        suggestion: 'Move the test point inward from the board edge.',
        refDes: probe.refDes,
      });
    }
  }

  // ---- Probe spacing (same side, chosen probes) ----
  const probeGrid = new Map<string, AccessPoint[]>();
  for (const p of chosen) {
    const key = `${p.side}|${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
    const arr = probeGrid.get(key) ?? [];
    arr.push(p);
    probeGrid.set(key, arr);
  }
  const spacingPairs = new Set<string>();
  let spacingCapped = false;
  for (const p of chosen) {
    const r = thresholds.spacingWarnMm;
    for (let cx = Math.floor((p.x - r) / CELL);
      cx <= Math.floor((p.x + r) / CELL); cx++) {
      for (let cy = Math.floor((p.y - r) / CELL);
        cy <= Math.floor((p.y + r) / CELL); cy++) {
        for (const q of probeGrid.get(`${p.side}|${cx},${cy}`) ?? []) {
          if (q === p) continue;
          if (q.net.toLowerCase() === p.net.toLowerCase()
            && q.stepInstance === p.stepInstance) continue;
          if (spacingPairs.size >= 2000) { spacingCapped = true; continue; }
          const pairKey = [p, q]
            .map((a) => `${a.net.toLowerCase()}|${a.stepInstance ?? ''}@${a.x.toFixed(2)},${a.y.toFixed(2)}`)
            .sort().join('|');
          if (spacingPairs.has(pairKey)) continue;
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d >= thresholds.spacingWarnMm) continue;
          spacingPairs.add(pairKey);
          const severe = d < thresholds.spacingSevereMm;
          add({
            category: 'probe-spacing', severity: severe ? 'severe' : 'warning',
            netName: p.net, layerName: p.layerName,
            xMm: (p.x + q.x) / 2, yMm: (p.y + q.y) / 2,
            measuredMm: d,
            limitMm: severe ? thresholds.spacingSevereMm : thresholds.spacingWarnMm,
            risk: severe ? 75 : 45, confidence: 'high',
            evidence: `Probes for ${p.net} and ${q.net} are ${d.toFixed(2)} mm apart on the ${p.side.toLowerCase()} side; standard ICT spacing is >= ${thresholds.spacingWarnMm.toFixed(2)} mm.`,
            suggestion: 'Spread test points or accept smaller/angled probes at fixture cost.',
            refDes: p.refDes, otherNetName: q.net,
          });
        }
      }
    }
  }

  // ---- Coverage / fixture board-level ----
  const testable = audited.filter(
    (n) => n.tier === 'dedicated' || n.tier === 'via');
  const critical = audited.filter((n) => n.critical);
  const criticalTestable = critical.filter(
    (n) => n.tier === 'dedicated' || n.tier === 'via');
  const coveragePct = audited.length
    ? (testable.length / audited.length) * 100 : null;
  const criticalCoveragePct = critical.length
    ? (criticalTestable.length / critical.length) * 100 : null;
  const bounds = geometry.boardBoundsMm;
  const centerX = bounds ? (bounds.minX + bounds.maxX) / 2 : 0;
  const centerY = bounds ? (bounds.minY + bounds.maxY) / 2 : 0;
  if (coveragePct !== null && coveragePct < thresholds.coverageWarnPct) {
    const severe = coveragePct < thresholds.coverageSeverePct;
    add({
      category: 'coverage', severity: severe ? 'severe' : 'warning',
      netName: '(board)', layerName: null, xMm: centerX, yMm: centerY,
      measuredMm: coveragePct, measuredUnit: '%',
      limitMm: severe ? thresholds.coverageSeverePct : thresholds.coverageWarnPct,
      risk: severe ? 85 : 55, confidence: 'medium',
      evidence: `${testable.length}/${audited.length} nets (${coveragePct.toFixed(1)}%) have dedicated/via probe access; critical coverage ${criticalCoveragePct === null ? 'n/a' : `${criticalCoveragePct.toFixed(1)}%`}.`,
      suggestion: 'Add test points to untestable nets, critical nets first.',
    });
  }
  const bottomProbes = chosen.filter((p) => p.side === 'BOTTOM').length;
  const topProbes = chosen.length - bottomProbes;
  // Fixture can place ground probes at any ground access point,
  // not just the one chosen probe per ground net.
  const groundLocations = new Set<string>();
  for (const n of audited) {
    if (n.netClass !== 'ground') continue;
    for (const a of n.access) {
      if (a.kind === 'pad' || a.side !== 'BOTTOM') continue;
      groundLocations.add(
        `${Math.round(a.x * 20)},${Math.round(a.y * 20)}|${a.stepInstance ?? ''}`);
    }
  }
  const groundProbes = groundLocations.size;
  // Single-sided fixture force: bottom probes only.
  const estimatedForceN = bottomProbes * PROBE_FORCE_N;
  if (estimatedForceN > thresholds.forceWarnN) {
    add({
      category: 'fixture', severity: 'warning',
      netName: '(board)', layerName: null, xMm: centerX, yMm: centerY,
      measuredMm: estimatedForceN, measuredUnit: 'N', limitMm: thresholds.forceWarnN,
      risk: 50, confidence: 'low',
      evidence: `${bottomProbes} bottom probes at ~${PROBE_FORCE_N} N each estimate ${estimatedForceN.toFixed(0)} N total fixture force; vacuum fixtures may need press assist.`,
      suggestion: 'Confirm fixture actuation budget or reduce probe count (redundant test points first).',
    });
  }
  if (bottomProbes >= 20 && groundProbes < Math.ceil(bottomProbes / 20)) {
    add({
      category: 'fixture', severity: 'info',
      netName: '(board)', layerName: null, xMm: centerX, yMm: centerY,
      measuredMm: groundProbes, measuredUnit: 'count', limitMm: Math.ceil(bottomProbes / 20),
      risk: 30, confidence: 'low',
      evidence: `Only ${groundProbes} bottom ground access location(s) for ${bottomProbes} bottom probes; ICT fixtures typically want >= 1 ground per 20 probes.`,
      suggestion: 'Add ground test points distributed across the board.',
    });
  }

  // ---- Score / counts / cap ----
  const dedicatedRatio = audited.length
    ? audited.filter((n) => n.tier === 'dedicated').length / audited.length : 0;
  let score = Math.round(100 * (
    0.55 * ((coveragePct ?? 0) / 100)
    + 0.30 * ((criticalCoveragePct ?? coveragePct ?? 0) / 100)
    + 0.15 * dedicatedRatio));
  if (findings.some((f) => f.category === 'untestable-net'
    && f.severity === 'severe')) score = Math.min(score, 79);
  if (coveragePct !== null && coveragePct < thresholds.coverageSeverePct) {
    score = Math.min(score, 49);
  }
  const severeQuality = findings.filter((f) => f.severity === 'severe'
    && ['target-size', 'probe-clearance', 'probe-spacing',
      'edge-clearance', 'obstruction'].includes(f.category)).length;
  if (severeQuality > 0) {
    score -= Math.min(30, Math.round(6 * Math.sqrt(severeQuality)));
  }
  score = Math.max(0, Math.min(100, score));

  const counts: Record<TestcovSeverity, number> = {
    info: 0, warning: 0, severe: 0,
  };
  const byCategory = Object.fromEntries(
    TESTCOV_CATEGORIES.map((c) => [c, 0])) as Record<TestcovCategory, number>;
  for (const f of findings) {
    counts[f.severity] += 1;
    byCategory[f.category] += 1;
  }
  const sevRank = { severe: 0, warning: 1, info: 2 } as const;
  findings.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]
    || b.risk - a.risk || a.netName.localeCompare(b.netName)
    || a.category.localeCompare(b.category));
  const maxFindings = Number.isFinite(options.maxFindings)
    ? Math.max(1, Math.min(2000, options.maxFindings as number)) : 500;
  let shown = findings;
  let truncated = false;
  if (findings.length > maxFindings) {
    truncated = true;
    // Reserve slots per category so one flood cannot starve others.
    const reserve = Math.max(1, Math.floor(maxFindings / TESTCOV_CATEGORIES.length / 2));
    const picked = new Set<string>();
    for (const cat of TESTCOV_CATEGORIES) {
      let n = 0;
      for (const f of findings) {
        if (f.category !== cat || n >= reserve) continue;
        picked.add(f.id); n += 1;
      }
    }
    for (const f of findings) {
      if (picked.size >= maxFindings) break;
      picked.add(f.id);
    }
    shown = findings.filter((f) => picked.has(f.id)).slice(0, maxFindings);
  }

  const classSummary = (
    label: EmcNetClass | 'critical', subset: NetInfo[],
  ): TestcovClassSummary => {
    const t = subset.filter((n) => n.tier === 'dedicated' || n.tier === 'via');
    return {
      netClass: label, nets: subset.length, testable: t.length,
      dedicated: subset.filter((n) => n.tier === 'dedicated').length,
      padOnly: subset.filter((n) => n.tier === 'pad-only').length,
      untestable: subset.filter((n) => n.tier === 'none').length,
      coveragePct: subset.length ? (t.length / subset.length) * 100 : null,
    };
  };
  const classes = (['ground', 'power', 'high-speed', 'signal'] as EmcNetClass[])
    .map((c) => classSummary(c, audited.filter((n) => n.netClass === c)))
    .filter((c) => c.nets > 0);
  if (critical.length) classes.push(classSummary('critical', critical));

  return {
    findings: shown, score, counts, byCategory, classes,
    stats: {
      nets: audited.length,
      testableNets: testable.length,
      dedicatedNets: audited.filter((n) => n.tier === 'dedicated').length,
      viaOnlyNets: audited.filter((n) => n.tier === 'via').length,
      padOnlyNets: audited.filter((n) => n.tier === 'pad-only').length,
      untestableNets: audited.filter((n) => n.tier === 'none').length,
      criticalNets: critical.length,
      criticalTestable: criticalTestable.length,
      coveragePct, criticalCoveragePct,
      testPoints: testPoints + bareTestPads, removedTestPoints,
      probes: chosen.length, bottomProbes, topProbes, groundProbes,
      estimatedForceN, truncated: truncated || spacingCapped,
      whatIf: removedTestPoints > 0,
      totalFindings: findings.length, shownFindings: shown.length,
    },
    caveats, thresholds,
  };
}
