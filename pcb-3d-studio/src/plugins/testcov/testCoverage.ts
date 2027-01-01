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
  stepInstance?: string;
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
    truncated: boolean; listTruncated?: boolean; spacingCapped?: boolean; whatIf: boolean;
    totalFindings?: number; shownFindings?: number;
  };
  caveats: string[];
  thresholds: TestcovThresholds;
}

const CRITICAL_NAME_RE = /(^|[_-])(reset|rst|nrst|mrst|jtag|swd|swclk|swdio|tck|tms|tdi|tdo|trst|prog|boot|bootsel|enable|pgood|wake|wakeup|irq|interrupt|int|en|pg)([_-]|$|\d)|^(nrst|mrst|nreset|wakeup|bootsel|int\d*)$|[_-](rst|reset|en|pg)([_-]|$|\d)|^(pwr|sys|mcu)[_-]?(rst|reset)/i;
const NO_CONNECT_RE = /^(nc\d*|n\/c|no[_-]?connect|unconnected|not[_-]?connected)([_-].*)?$/i;
/** Typical ICT spring-probe force per probe (newtons). */
export const PROBE_FORCE_N = 0.65;

export function isCriticalNet(
  name: string, netClass: EmcNetClass, criticalTags?: ReadonlySet<string>,
): boolean {
  const segment = name.trim().split('/').filter(Boolean).pop() ?? name.trim();
  if (criticalTags?.size) {
    const key = segment.toLowerCase();
    if (criticalTags.has(name.trim().toLowerCase())) return true;
    if (criticalTags.has(key)) return true;
    for (const pat of criticalTags) {
      if (!pat.includes('*')) continue;
      const re = new RegExp(`^${pat.split('*').map(
        (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      if (re.test(key)) return true;
    }
  }
  return netClass !== 'signal' || CRITICAL_NAME_RE.test(segment);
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
  hasGeometry: boolean;
  isolatedAccess?: number;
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
    'Via probing uses solder-mask openings when present (tented vias excluded); without mask data, untented vias are assumed.',
    'Component-pad access is marginal (solder-joint probing); only dedicated test points and vias count as testable.',
    'Clearance uses outer pads, holes, trace segments, and pour polygons with cutouts; obstruction uses component pad fields, not 3D bodies or fixture keepouts. Access on copper islands disconnected from component pins is downgraded when trace/pour geometry proves isolation.',
    'What-if removal of a component leaves its bare pads probeable; only removed test points lose access.',
    'DC-link components (ferrite beads, 0-ohm/jumper resistors, net ties) are treated as continuity between their nets; open/DNP links are excluded when the part text says so.',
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
  const declaredTop = layers.find((l) =>
    (geometry.layerSides?.[l] ?? '').toUpperCase() === 'TOP');
  const declaredBottom = layers.find((l) =>
    (geometry.layerSides?.[l] ?? '').toUpperCase() === 'BOTTOM');
  const topLayer = declaredTop ?? layers[0] ?? null;
  const bottomLayer = declaredBottom
    ?? (layers.length > 1 ? layers[layers.length - 1] : null);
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
    if (!layerName.trim()) return null;
    if (!layers.length) return 'TOP';
    const declared = (geometry.layerSides?.[layerName] ?? '').toUpperCase();
    if (declared === 'TOP') return 'TOP';
    if (declared === 'BOTTOM') return 'BOTTOM';
    if (declared === 'INTERNAL'
      && layerName !== topLayer && layerName !== bottomLayer) return null;
    if (topLayer && layerName === topLayer) return 'TOP';
    if (bottomLayer && layerName === bottomLayer) return 'BOTTOM';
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
    fromLayer?: string, toLayer?: string, fallbackPadLayer?: string,
  ): Set<'TOP' | 'BOTTOM'> => {
    const sides = new Set<'TOP' | 'BOTTOM'>();
    const res = resolveSpanLayers(fromLayer, toLayer, layers, fallbackPadLayer);
    if (res.layers?.length) {
      if (topLayer && res.layers.includes(topLayer)) sides.add('TOP');
      if (bottomLayer && res.layers.includes(bottomLayer)) sides.add('BOTTOM');
      return sides;
    }
    // Declared but unresolvable span: no proven outer access.
    if (fromLayer || toLayer) return sides;
    const fb = fallbackPadLayer ? sideOfLayer(fallbackPadLayer) : null;
    if (fb) sides.add(fb);
    return sides;
  };
  const compKey = (refDes: string, stepInstance?: string) =>
    `${refDes}|${stepInstance ?? ''}`;
  const compKind = new Map<string, ReturnType<typeof inferComponentKind>>();
  const compSide = new Map<string, string>();
  const compPart = new Map<string, string>();
  let testPoints = 0; let removedTestPoints = 0;
  for (const c of geometry.components ?? []) {
    const kind = inferComponentKind(c.refDes, c.part, c.packageRef);
    compKind.set(compKey(c.refDes, c.stepInstance), kind);
    compSide.set(compKey(c.refDes, c.stepInstance), c.side);
    compPart.set(compKey(c.refDes, c.stepInstance),
      `${c.part ?? ''} ${c.packageRef ?? ''}`);
    if (kind === 'testpoint') {
      testPoints += 1;
      if (removed.has(c.refDes)) removedTestPoints += 1;
    }
  }
  const kindOfPad = (pad: IpcPadFeature) => (pad.componentRef
    ? compKind.get(compKey(pad.componentRef, pad.stepInstance))
      ?? inferComponentKind(pad.componentRef)
    : undefined);


  // ---- Ferrite / 0-ohm / jumper / net-tie alias union ----
  // DC-continuous splits (+3V3 -> FB1 -> 3V3_FILT) share probe
  // access; without union they false-flag pad-only/severe.
  const aliasParent = new Map<string, string>();
  const aliasFind = (k: string): string => {
    let root = k;
    while (aliasParent.get(root) && aliasParent.get(root) !== root) {
      root = aliasParent.get(root)!;
    }
    let cur = k;
    while (aliasParent.get(cur) && aliasParent.get(cur) !== root) {
      const nxt = aliasParent.get(cur)!;
      aliasParent.set(cur, root); cur = nxt;
    }
    return root;
  };
  const aliasKeyOf = (name: string, stepInstance?: string) =>
    `${name.trim().toLowerCase()}|${stepInstance ?? ''}`;
  {
    const byComp = new Map<string, Set<string>>();
    for (const pad of geometry.pads ?? []) {
      if (!pad.componentRef || !pad.net?.trim()) continue;
      const ck = compKey(pad.componentRef, pad.stepInstance);
      const set = byComp.get(ck) ?? new Set<string>();
      set.add(aliasKeyOf(pad.net, pad.stepInstance));
      byComp.set(ck, set);
    }
    for (const [ck, netKeys] of byComp) {
      if (netKeys.size < 2 || netKeys.size > 16) continue;
      const refDes = ck.split('|')[0];
      const prefix = (/^[A-Za-z]+/.exec(refDes)?.[0] ?? '').toUpperCase();
      const text = (compPart.get(ck) ?? '').toLowerCase();
      const veto = /connector|header|jack|receptacle|thermistor|ntc|sensor|selectable|divider|feedback|choke|common[-\s]?mode/.test(text)
        || (prefix === 'FB' && /resistor/.test(text))
        || /\bopen\b|not fitted|dnf|dnp|do not populate/.test(text);
      const isLink = !removed.has(refDes) && !veto && (
        prefix === 'FB'
        || (prefix === 'SJ' && /closed|bridged|shunted|populated|0\s*ohm/.test(text))
        || (prefix === 'RA' && /jumper|0\s*ohm|net[-\s]?tie/.test(text))
        || (prefix === 'JP' && /closed|bridged|shunted|populated|0\s*ohm/.test(text))
        || (prefix === 'NT' && (/net[-\s]?tie/.test(text) || !text.trim()))
        || (prefix === 'L' && /ferrite[-\s]?bead/.test(text)
          && !/inductor|core|\d+\s*(u|µ|n)h|henry/.test(text))
        || (['R', 'RN', ''].includes(prefix)
          && /jumper|net[-\s]?tie|ferrite/.test(text))
        || (prefix === 'R' && /(^|\b)0\s*(ohm|Ω|r\b)|0rl\b|jumper/.test(text)));
      if (!isLink) continue;
      if (netKeys.size === 2) {
        const classes = [...netKeys].map((k) =>
          classifyEmcNet(k.split('|')[0], tags));
        if (classes.includes('ground') && classes.includes('power')) continue;
      }
      const unionKeys = (a: string, b: string) => {
        for (const k of [a, b]) if (!aliasParent.has(k)) aliasParent.set(k, k);
        const ra = aliasFind(a); const rb = aliasFind(b);
        if (ra === rb) return;
        const groupClasses = new Set<string>();
        for (const k of aliasParent.keys()) {
          if (aliasFind(k) === ra || aliasFind(k) === rb) {
            groupClasses.add(classifyEmcNet(k.split('|')[0], tags));
          }
        }
        if (groupClasses.has('ground') && groupClasses.has('power')) return;
        aliasParent.set(ra, rb);
      };
      if (netKeys.size === 2) {
        const [a, b] = [...netKeys]; unionKeys(a, b);
      } else if (prefix === 'FB' && netKeys.size === 3) {
        const nonGround = [...netKeys].filter((k) =>
          classifyEmcNet(k.split('|')[0], tags) !== 'ground');
        if (nonGround.length === 2) unionKeys(nonGround[0], nonGround[1]);
      } else if (['RN', 'RA', 'FB'].includes(prefix)) {
        const ckInstance = ck.split('|')[1] || undefined;
        const pads = [...new Map((geometry.pads ?? [])
          .filter((pad) => pad.componentRef === refDes && pad.net?.trim()
            && pad.stepInstance === ckInstance)
          .map((pad) => [`${pad.pin ?? ''}|${pad.net}`, pad])).values()]
          .sort((x, y) => (x.pin ?? '').localeCompare(y.pin ?? '',
            undefined, { numeric: true }));
        const pinNums = pads.map((pad) => Number(pad.pin));
        if (pinNums.every((n) => Number.isFinite(n) && n >= 1)
          && new Set(pinNums).size === pads.length && pads.length >= 4) {
          const byPin = new Map(pads.map((pad, i) => [pinNums[i], pad]));
          const maxPin = Math.max(...pinNums);
          for (const pad of pads) {
            const other = byPin.get(maxPin + 1 - Number(pad.pin));
            if (other && Number(pad.pin) < Number(other.pin)) {
              unionKeys(aliasKeyOf(pad.net!, pad.stepInstance),
                aliasKeyOf(other.net!, other.stepInstance));
            }
          }
        } else {
        const used = new Set<number>();
        for (let i = 0; i < pads.length; i++) {
          if (used.has(i)) continue;
          let bestJ = -1; let bestD = Infinity;
          for (let j = 0; j < pads.length; j++) {
            if (j === i || used.has(j)) continue;
            const d = Math.hypot(pads[i].x - pads[j].x, pads[i].y - pads[j].y);
            if (d < bestD) { bestD = d; bestJ = j; }
          }
          if (bestJ >= 0) {
            used.add(i); used.add(bestJ);
            unionKeys(aliasKeyOf(pads[i].net!, pads[i].stepInstance),
              aliasKeyOf(pads[bestJ].net!, pads[bestJ].stepInstance));
          }
        }
        }
      }
    }
  }
  const aliasCanonical = new Map<string, string>();
  const aliasMembers = new Map<string, string[]>();
  {
    const groups = new Map<string, string[]>();
    const seenNames = new Map<string, string>();
    const noteName = (name?: string, stepInstance?: string) => {
      if (!name?.trim()) return;
      const k = aliasKeyOf(name, stepInstance);
      if (!seenNames.has(k)) seenNames.set(k, name.trim());
    };
    for (const pad of geometry.pads ?? []) noteName(pad.net, pad.stepInstance);
    for (const hole of geometry.holes ?? []) noteName(hole.net, hole.stepInstance);
    for (const [k, display] of seenNames) {
      if (!aliasParent.has(k)) continue;
      const root = aliasFind(k);
      const arr = groups.get(root) ?? [];
      arr.push(display); groups.set(root, arr);
    }
    const classRank = { ground: 0, power: 1, 'high-speed': 2, signal: 3 } as const;
    for (const [root, names] of groups) {
      const best = [...names].sort((a, b) =>
        classRank[classifyEmcNet(a, tags)] - classRank[classifyEmcNet(b, tags)]
        || a.length - b.length || a.localeCompare(b))[0];
      aliasCanonical.set(root, best);
      aliasMembers.set(root, names);
    }
  }
  const canonNet = (name: string, stepInstance?: string): string => {
    const k = aliasKeyOf(name, stepInstance);
    if (!aliasParent.has(k)) return name.trim();
    return aliasCanonical.get(aliasFind(k)) ?? name.trim();
  };

  // ---- Solder-mask openings / outer annular / co-located pads ----
  const isMaskLayer = (layerName: string) =>
    /(^|[_\-.\s])(sm|pm|ss|soldermask|solder|paste|silk|mask)([_\-.\s]|$)/i.test(layerName)
    || /topmask|botmask|bottommask/i.test(layerName);
  const isSolderMaskLayer = (layerName: string) =>
    /(^|[_\-.\s])(sm|soldermask|mask|solder)([_\-.\s]|$)/i.test(layerName);
  const maskSideOf = (layerName: string): 'TOP' | 'BOTTOM' | null => {
    const declared = (geometry.layerSides?.[layerName] ?? '').toUpperCase();
    if (declared === 'TOP' || declared === 'BOTTOM') return declared;
    if (/bot|^b\./i.test(layerName)) return 'BOTTOM';
    if (/top|^f\./i.test(layerName)) return 'TOP';
    return null;
  };
  interface Located { x: number; y: number; d: number; net: string; stepInstance?: string; refDes?: string; side?: 'TOP' | 'BOTTOM' }
  const bucketKey = (x: number, y: number) =>
    `${Math.round(x * 2)},${Math.round(y * 2)}`;
  const bucketize = (items: Located[]) => {
    const m = new Map<string, Located[]>();
    for (const it of items) {
      const k = bucketKey(it.x, it.y);
      const arr = m.get(k) ?? []; arr.push(it); m.set(k, arr);
    }
    return m;
  };
  const nearLocated = (
    m: Map<string, Located[]>, x: number, y: number, tol = 0.08,
  ): Located[] => {
    const out: Located[] = [];
    const bx = Math.round(x * 2); const by = Math.round(y * 2);
    const span = Math.max(1, Math.ceil(tol * 2));
    for (let dx = -span; dx <= span; dx++) for (let dy = -span; dy <= span; dy++) {
      for (const it of m.get(`${bx + dx},${by + dy}`) ?? []) {
        if (Math.hypot(it.x - x, it.y - y) <= tol) out.push(it);
      }
    }
    return out;
  };
  const maskOpenings: Record<'TOP' | 'BOTTOM', Located[]> = { TOP: [], BOTTOM: [] };
  const outerAnnular: Record<'TOP' | 'BOTTOM', Located[]> = { TOP: [], BOTTOM: [] };
  const compPadLocated: Located[] = [];
  const compPadCount = new Map<string, number>();
  const compNetCount = new Map<string, Set<string>>();
  for (const pad of geometry.pads ?? []) {
    const d = Math.min(pad.widthMm || pad.diameterMm || 0,
      pad.heightMm || pad.diameterMm || 0) || pad.diameterMm || 0;
    if (isSolderMaskLayer(pad.layerName)) {
      const ms = maskSideOf(pad.layerName);
      if (ms && d > 0) {
        maskOpenings[ms].push({
          x: pad.x, y: pad.y, d, net: (pad.net ?? '').trim(),
          stepInstance: pad.stepInstance,
        });
      }
      continue;
    }
    const side = sideOfLayer(pad.layerName);
    if (side && d > 0) {
      outerAnnular[side].push({
        x: pad.x, y: pad.y, d, net: (pad.net ?? '').trim(),
        stepInstance: pad.stepInstance, refDes: pad.componentRef,
      });
    }
    if (pad.componentRef) {
      compPadLocated.push({
        x: pad.x, y: pad.y, d, net: (pad.net ?? '').trim(),
        stepInstance: pad.stepInstance, refDes: pad.componentRef,
        side: side ?? undefined,
      });
      const ck = compKey(pad.componentRef, pad.stepInstance);
      if (side) compPadCount.set(ck, (compPadCount.get(ck) ?? 0) + 1);
      const ns = compNetCount.get(ck) ?? new Set<string>();
      if (pad.net?.trim()) ns.add(pad.net.trim().toLowerCase());
      compNetCount.set(ck, ns);
    }
  }
  for (const mo of geometry.maskOpenings ?? []) {
    maskOpenings[mo.side].push({
      x: mo.x, y: mo.y, d: mo.diameterMm, net: '',
      stepInstance: mo.stepInstance,
    });
  }
  const maskBuckets = {
    TOP: bucketize(maskOpenings.TOP), BOTTOM: bucketize(maskOpenings.BOTTOM),
  };
  const annularBuckets = {
    TOP: bucketize(outerAnnular.TOP), BOTTOM: bucketize(outerAnnular.BOTTOM),
  };
  const compPadBucket = bucketize(compPadLocated);
  const isPlated = (raw?: string): boolean => {
    const v = (raw ?? '').toUpperCase().replace(/[-_\s]/g, '');
    if (['NONPLATED', 'NPTH', 'UNPLATED', 'NOTPLATED', 'TOOLING',
      'TOOLINGHOLE'].includes(v)) return false;
    if (['VIA', 'PLATED', 'PTH', 'PLATEDTHROUGH', 'PLATEDTHROUGHHOLE',
      'THROUGH', 'THROUGHHOLE', ''].includes(v)) return true;
    return /PLATED|PTH|VIA/.test(v) && !/NON|NOT|UN/.test(v);
  };

  // ---- Collect nets + access points ----
  const nets = new Map<string, NetInfo>();
  const pinSets = new Map<string, Set<string>>();
  const centroid = new Map<string, { sx: number; sy: number; n: number }>();
  // Panel instances are physically separate boards: the same net
  // name in two instances needs probe access in each.
  const netKey = (name: string, stepInstance?: string) =>
    `${name.trim().toLowerCase()}|${stepInstance ?? ''}`;
  const netOf = (name: string, stepInstance?: string): NetInfo | null => {
    const n = canonNet(name, stepInstance);
    const aliasRoot = aliasParent.has(aliasKeyOf(name, stepInstance))
      ? aliasFind(aliasKeyOf(name, stepInstance)) : null;
    const members0 = (aliasRoot ? aliasMembers.get(aliasRoot) : undefined) ?? [n];
    if (!n || members0.every((m) =>
      NO_CONNECT_RE.test(m.trim())
      || NO_CONNECT_RE.test(m.split('/').filter(Boolean).pop() ?? m))) return null;
    const key = netKey(n, stepInstance);
    let info = nets.get(key);
    if (!info) {
      const members = members0;
      const netClass = members.some((m) =>
        classifyEmcNet(m, { signal: tags.signal }) === 'signal'
        && [...(tags.signal ?? [])].some((t) =>
          t === m.toLowerCase()
          || (t.includes('*') && new RegExp(
            `^${t.split('*').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`,
          ).test(m.toLowerCase()))))
        ? 'signal' as EmcNetClass : classifyEmcNet(n, tags);
      info = {
        name: n, stepInstance, netClass,
        critical: members.some((m) => isCriticalNet(m, netClass, criticalTags)),
        pinCount: 0, cx: 0, cy: 0, access: [], tier: 'none', hasGeometry: false,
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
  const bareTpSeen = new Set<string>();
  const baselineDedicated = new Set<string>();
  /** Apply mask-opening tenting/target and outer-annular target. */
  const pushAccess = (a: AccessPoint) => {
    let targetMm = a.targetMm;
    if (a.kind === 'via') {
      const ann = nearLocated(annularBuckets[a.side], a.x, a.y)
        .filter((it) => canonNet(it.net, it.stepInstance).toLowerCase()
          === a.net.toLowerCase()
          && it.stepInstance === a.stepInstance);
      if (ann.length) targetMm = Math.min(...ann.map((it) => it.d));
    }
    if (maskOpenings[a.side].some((o) => o.stepInstance === a.stepInstance)
      || (a.stepInstance
        ? (geometry.maskSidesByInstance?.[a.stepInstance] ?? []).includes(a.side)
        : (geometry.maskSidesByInstance?.['']
            ?? geometry.maskSides ?? []).includes(a.side))) {
      const openings = nearLocated(maskBuckets[a.side], a.x, a.y, 3.5)
        .filter((o) => o.stepInstance === a.stepInstance
          && Math.hypot(o.x - a.x, o.y - a.y)
          <= Math.max(0.08, o.d / 2)
          && (o.d >= 1 || !nearLocated(compPadBucket, o.x, o.y, 0.08).some((cp) =>
            cp.side === a.side && cp.stepInstance === a.stepInstance
            && Math.hypot(cp.x - a.x, cp.y - a.y) > 0.08
            && canonNet(cp.net, cp.stepInstance).toLowerCase()
              !== a.net.toLowerCase())));
      if (!openings.length && (a.kind === 'via' || a.kind === 'testpoint')) {
        return; // tented via / test point
      }
      if (openings.length) {
        targetMm = targetMm > 0
          ? Math.min(targetMm, Math.min(...openings.map((o) => o.d)))
          : Math.min(...openings.map((o) => o.d));
      }
    }
    accessRaw.push({ ...a, targetMm });
    return true;
  };
  const coLocatedCompPad = (
    x: number, y: number, net: string, stepInstance?: string,
    side?: 'TOP' | 'BOTTOM',
  ) => nearLocated(compPadBucket, x, y, 0.15).find((it) => it.refDes
    && (!side || it.side === side)
    && Math.hypot(it.x - x, it.y - y) <= 0.15
    && canonNet(it.net, it.stepInstance).toLowerCase() === net.toLowerCase()
    && it.stepInstance === stepInstance
    && compKind.get(compKey(it.refDes, it.stepInstance)) !== 'testpoint');
  for (const pad of geometry.pads ?? []) {
    if (isMaskLayer(pad.layerName)) continue;
    const info = pad.net ? netOf(pad.net, pad.stepInstance) : null;
    if (!info) continue;
    info.hasGeometry = true;
    if (pad.componentRef) {
      notePin(netKey(info.name, info.stepInstance), pad.x, pad.y,
        `${pad.componentRef}|${pad.stepInstance ?? ''}|${pad.pin ?? `${pad.x},${pad.y}`}`);
    } else {
      const c = centroid.get(netKey(info.name, info.stepInstance))
        ?? { sx: 0, sy: 0, n: 0 };
      c.sx += pad.x; c.sy += pad.y; c.n += 1;
      centroid.set(netKey(info.name, info.stepInstance), c);
    }
    const kind = kindOfPad(pad);
    const targetMm = Math.min(
      pad.widthMm || pad.diameterMm || 0, pad.heightMm || pad.diameterMm || 0)
      || pad.diameterMm || 0;
    const usage = (pad.padUsage ?? '').toUpperCase();
    if (usage === 'VIA') {
      // Span first: buried span grants no outer access even when a
      // fragment sits on an outer layer; no span = pad layer only.
      const spanSides = sidesOfSpan(pad.fromLayer, pad.toLayer, pad.layerName);
      const occupied = pad.componentRef && kind !== 'testpoint';
      for (const viaSide of spanSides) {
        pushAccess({
          net: info.name, x: pad.x, y: pad.y, side: viaSide,
          kind: occupied ? 'pad' : 'via',
          targetMm: pad.diameterMm || targetMm,
          layerName: viaSide === 'TOP' ? topLayer : bottomLayer,
          refDes: pad.componentRef, stepInstance: pad.stepInstance,
        });
      }
      continue;
    }
    const side = sideOfLayer(pad.layerName);
    if (!side) continue;
    const tpPadCount = compPadCount.get(
      compKey(pad.componentRef ?? '', pad.stepInstance)) ?? 0;
    const tpNetCount = compNetCount.get(
      compKey(pad.componentRef ?? '', pad.stepInstance))?.size ?? 0;
    const tpText = (compPart.get(
      compKey(pad.componentRef ?? '', pad.stepInstance)) ?? '').toLowerCase();
    const tpGuard = pad.componentRef
      && !/^(TP|TPT)/i.test(pad.componentRef)
      && (tpPadCount > 8
        || (!/test[-\s]?point|testpoint/.test(tpText)
      && tpNetCount < Math.max(2, tpPadCount - 1)
      && (tpPadCount > 8 || (tpPadCount > 4 && tpNetCount <= 2))));
    if (kind === 'testpoint' && pad.componentRef && !tpGuard) {
      const accepted = pushAccess({
        net: info.name, x: pad.x, y: pad.y, side,
        kind: removed.has(pad.componentRef) ? 'pad' : 'testpoint',
        targetMm, layerName: pad.layerName, refDes: pad.componentRef,
        stepInstance: pad.stepInstance,
      });
      const tentedRemoved = removed.has(pad.componentRef)
        && (maskOpenings[side].some((o) => o.stepInstance === pad.stepInstance)
          || (pad.stepInstance
            ? (geometry.maskSidesByInstance?.[pad.stepInstance] ?? [])
              .includes(side)
            : (geometry.maskSides ?? []).includes(side)))
        && !nearLocated(maskBuckets[side], pad.x, pad.y, 1.5).some((o) =>
          o.stepInstance === pad.stepInstance
          && Math.hypot(o.x - pad.x, o.y - pad.y) <= Math.max(0.08, o.d / 2));
      if (accepted && !tentedRemoved) {
        baselineDedicated.add(netKey(info.name, info.stepInstance));
      }
    } else if (pad.componentRef && kind !== 'mechanical') {
      pushAccess({
        net: info.name, x: pad.x, y: pad.y, side, kind: 'pad',
        targetMm, layerName: pad.layerName, refDes: pad.componentRef,
        stepInstance: pad.stepInstance,
      });
    } else if (!pad.componentRef
      && !/fiducial|mounting|tooling|mechanical|thermal|plane|keepout/i.test(pad.padUsage ?? '')) {
      // Bare outer pad: dedicated only with explicit test-point
      // usage; otherwise pad-tier (via annulars, terminations,
      // edge fingers are not test points).
      const explicitTp = /TEST|PROBE/.test(usage);
      if (explicitTp) {
        const bk = `${Math.round(pad.x * 20)},${Math.round(pad.y * 20)}|${pad.stepInstance ?? ''}`;
        if (!bareTpSeen.has(bk)) { bareTpSeen.add(bk); bareTestPads += 1; }
      }
      const acceptedBare = pushAccess({
        net: info.name, x: pad.x, y: pad.y, side,
        kind: explicitTp ? 'testpoint' : 'pad',
        targetMm, layerName: pad.layerName, stepInstance: pad.stepInstance,
      });
      if (explicitTp && acceptedBare) {
        baselineDedicated.add(netKey(info.name, info.stepInstance));
      }
    }
  }
  for (const hole of geometry.holes ?? []) {
    const info = hole.net ? netOf(hole.net, hole.stepInstance) : null;
    if (!info) continue;
    info.hasGeometry = true;
    const c = centroid.get(netKey(info.name, info.stepInstance))
      ?? { sx: 0, sy: 0, n: 0 };
    c.sx += hole.x; c.sy += hole.y; c.n += 1;
    centroid.set(netKey(info.name, info.stepInstance), c);
    if (!isPlated(hole.platingStatus)) continue;
    // Representative slot hole: the slot feature below carries
    // access; without slot features, treat it as via access.
    if (hole.isSlot && (geometry.slots ?? []).some((sl) =>
      Math.hypot(sl.x - hole.x, sl.y - hole.y) <= 0.1
      && sl.stepInstance === hole.stepInstance
      && isPlated(sl.platingStatus)
      && canonNet(sl.net ?? '', sl.stepInstance).toLowerCase()
        === info.name.toLowerCase())) continue;
    const targetMm = hole.padDiameterMm ?? 0;
    const sides = sidesOfSpan(hole.fromLayer, hole.toLayer);
    if (!sides.size && !hole.fromLayer && !hole.toLayer) {
      sides.add('TOP'); sides.add('BOTTOM');
    }
    for (const side of sides) {
      const occSide = coLocatedCompPad(
        hole.x, hole.y, info.name, hole.stepInstance, side);
      pushAccess({
        net: info.name, x: hole.x, y: hole.y, side,
        kind: occSide ? 'pad' : 'via',
        targetMm, layerName: side === 'TOP' ? topLayer : bottomLayer,
        refDes: occSide?.refDes, stepInstance: hole.stepInstance,
      });
    }
  }
  for (const slot of geometry.slots ?? []) {
    const info = slot.net ? netOf(slot.net, slot.stepInstance) : null;
    if (!info) continue;
    info.hasGeometry = true;
    if (!isPlated(slot.platingStatus)) continue;
    const sides = sidesOfSpan(slot.fromLayer, slot.toLayer, slot.layerName);
    if (!sides.size && !slot.fromLayer && !slot.toLayer
      && (!slot.layerName || /drill|rout/i.test(slot.layerName))) {
      sides.add('TOP'); sides.add('BOTTOM');
    }
    for (const side of sides) {
      const occSide = coLocatedCompPad(
        slot.x, slot.y, info.name, slot.stepInstance, side);
      pushAccess({
        net: info.name, x: slot.x, y: slot.y, side,
        kind: occSide ? 'pad' : 'via',
        targetMm: 0, // slot void width is not an annular target; unknown
        layerName: side === 'TOP' ? topLayer : bottomLayer,
        refDes: occSide?.refDes, stepInstance: slot.stepInstance,
      });
    }
  }
  const variantNetNames = new Set([...nets.values()]
    .filter((n) => n.stepInstance).map((n) => n.name.toLowerCase()));
  for (const [net, pins] of Object.entries(geometry.netPins ?? {})) {
    // netPins has no instance dimension; skip when panel-instance
    // variants of the net already carry their own pin sets.
    const hasVariant = variantNetNames.has(net.trim().toLowerCase());
    if (hasVariant) {
      for (const info of nets.values()) {
        if (info.name.toLowerCase() !== canonNet(net).toLowerCase()
          && info.name.toLowerCase() !== net.trim().toLowerCase()) continue;
        const key = netKey(info.name, info.stepInstance);
        const set = pinSets.get(key) ?? new Set<string>();
        pins.forEach((label) => {
          const dot = label.indexOf('.');
          set.add(dot > 0
            ? `${label.slice(0, dot)}|${info.stepInstance ?? ''}|${label.slice(dot + 1)}`
            : label);
        });
        pinSets.set(key, set);
      }
      continue;
    }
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
    const existing = nets.get(netKey(
      canonNet(trace.net, trace.stepInstance), trace.stepInstance));
    if (existing) { existing.hasGeometry = true; continue; }
    const info = netOf(trace.net, trace.stepInstance);
    if (info) {
      info.hasGeometry = true;
      const c = centroid.get(netKey(info.name, info.stepInstance))
        ?? { sx: 0, sy: 0, n: 0 };
      c.sx += trace.x1; c.sy += trace.y1; c.n += 1;
      centroid.set(netKey(info.name, info.stepInstance), c);
    }
  }
  for (const poly of geometry.polygons ?? []) {
    if (!poly.net?.trim() || poly.isHole) continue;
    const info = netOf(poly.net, poly.stepInstance);
    if (info) {
      info.hasGeometry = true;
      if (poly.points.length) {
        const c = centroid.get(netKey(info.name, info.stepInstance))
          ?? { sx: 0, sy: 0, n: 0 };
        c.sx += poly.points[0].x; c.sy += poly.points[0].y; c.n += 1;
        centroid.set(netKey(info.name, info.stepInstance), c);
      }
    }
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
    const pinSet = pinSets.get(netKey(info.name, info.stepInstance));
    info.pinCount = pinSet
      ? [...pinSet].filter((k) => {
        const ref = k.split('|')[0];
        return compKind.get(compKey(ref, info.stepInstance)) !== 'testpoint';
      }).length : 0;
    const c = centroid.get(netKey(info.name, info.stepInstance));
    if (c && c.n) { info.cx = c.sx / c.n; info.cy = c.sy / c.n; }
    if (info.access.some((a) => a.kind === 'testpoint')) info.tier = 'dedicated';
    else if (info.access.some((a) => a.kind === 'via')) info.tier = 'via';
    else if (info.access.length) info.tier = 'pad-only';
    else info.tier = 'none';
    // Denominator: every net with component pins (single-pin stubs
    // included) or critical nets with geometry. Netlist-only nets
    // (no geometry) and bare-pad-only nets are excluded.
    if (info.hasGeometry && (info.pinCount >= 1 || info.critical)) {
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
  interface ObstacleRect {
    net: string; x: number; y: number; w: number; h: number; rot: number;
    side: 'TOP' | 'BOTTOM'; refDes?: string; stepInstance?: string;
    round?: boolean;
  }
  interface ObstacleSeg {
    net: string; side: 'TOP' | 'BOTTOM' | null; stepInstance?: string;
    x1: number; y1: number; x2: number; y2: number; r: number;
    kind: 'trace' | 'pour' | 'outline' | 'slot';
  }
  const CELL = 2;
  const rectGrid = new Map<string, ObstacleRect[]>();
  const segGrid = new Map<string, ObstacleSeg[]>();
  const largeRects: ObstacleRect[] = [];
  const largeSegs: ObstacleSeg[] = [];
  const gridInsert = <T,>(
    grid: Map<string, T[]>, large: T[], item: T,
    minX: number, minY: number, maxX: number, maxY: number, cell = CELL,
  ) => {
    if (maxX - minX > 40 || maxY - minY > 40) { large.push(item); return; }
    for (let cx = Math.floor(minX / cell); cx <= Math.floor(maxX / cell); cx++) {
      for (let cy = Math.floor(minY / cell); cy <= Math.floor(maxY / cell); cy++) {
        const k = `${cx},${cy}`;
        const arr = grid.get(k) ?? []; arr.push(item); grid.set(k, arr);
      }
    }
  };
  const gridQuery = <T,>(
    grid: Map<string, T[]>, large: T[], x: number, y: number, radius: number,
    cell = CELL, includeLarge = true,
  ): T[] => {
    const out: T[] = includeLarge ? [...large] : [];
    const seen = new Set<T>(includeLarge ? large : []);
    for (let cx = Math.floor((x - radius) / cell);
      cx <= Math.floor((x + radius) / cell); cx++) {
      for (let cy = Math.floor((y - radius) / cell);
        cy <= Math.floor((y + radius) / cell); cy++) {
        for (const it of grid.get(`${cx},${cy}`) ?? []) {
          if (!seen.has(it)) { seen.add(it); out.push(it); }
        }
      }
    }
    return out;
  };
  const addRect = (r: ObstacleRect) => {
    const rad = Math.hypot(r.w, r.h) / 2;
    gridInsert(rectGrid, largeRects, r, r.x - rad, r.y - rad, r.x + rad, r.y + rad);
  };
  const addSeg = (sg: ObstacleSeg) => {
    gridInsert(segGrid, largeSegs, sg,
      Math.min(sg.x1, sg.x2) - sg.r, Math.min(sg.y1, sg.y2) - sg.r,
      Math.max(sg.x1, sg.x2) + sg.r, Math.max(sg.y1, sg.y2) + sg.r);
  };
  const compBoxes = new Map<string, {
    refDes: string; side: string; stepInstance?: string;
    minX: number; minY: number; maxX: number; maxY: number;
    pads: Array<{ x: number; y: number }>;
  }>();
  for (const pad of geometry.pads ?? []) {
    if (isMaskLayer(pad.layerName)) continue;
    const side = sideOfLayer(pad.layerName);
    if (!side) continue;
    if (!/fiducial|mounting|tooling/i.test(pad.padUsage ?? '')) addRect({
      net: pad.net?.trim() ? canonNet(pad.net, pad.stepInstance) : '(no net)',
      x: pad.x, y: pad.y,
      w: pad.widthMm || pad.diameterMm || 0.1,
      h: pad.heightMm || pad.diameterMm || 0.1,
      rot: pad.rotationDeg ?? 0, side,
      refDes: pad.componentRef, stepInstance: pad.stepInstance,
      round: pad.shapeKind === 'round' || pad.shapeKind === 'annulus',
    });
    if (pad.componentRef && !removed.has(pad.componentRef)) {
      const key = compKey(pad.componentRef, pad.stepInstance);
      const hw = (pad.widthMm || pad.diameterMm || 0) / 2;
      const hh = (pad.heightMm || pad.diameterMm || 0) / 2;
      const box = compBoxes.get(key) ?? {
        refDes: pad.componentRef,
        side: (compSide.get(key) && compSide.get(key) !== 'OTHER')
          ? compSide.get(key)! : side,
        stepInstance: pad.stepInstance,
        minX: pad.x - hw, minY: pad.y - hh, maxX: pad.x + hw, maxY: pad.y + hh,
        pads: [],
      };
      box.minX = Math.min(box.minX, pad.x - hw);
      box.maxX = Math.max(box.maxX, pad.x + hw);
      box.minY = Math.min(box.minY, pad.y - hh);
      box.maxY = Math.max(box.maxY, pad.y + hh);
      box.pads.push({ x: pad.x, y: pad.y });
      compBoxes.set(key, box);
    }
  }
  for (const hole of geometry.holes ?? []) {
    const sides = sidesOfSpan(hole.fromLayer, hole.toLayer);
    const obsSides = sides.size ? sides
      : (!hole.fromLayer && !hole.toLayer ? ['TOP', 'BOTTOM'] as const : []);
    for (const side of obsSides) {
      const d = hole.padDiameterMm ?? hole.diameterMm;
      addRect({
        net: hole.net?.trim() ? canonNet(hole.net, hole.stepInstance) : '(no net)',
        x: hole.x, y: hole.y, w: d, h: d, rot: 0, side, round: true,
        stepInstance: hole.stepInstance,
      });
    }
  }
  for (const slot of geometry.slots ?? []) {
    const sides = sidesOfSpan(slot.fromLayer, slot.toLayer, slot.layerName);
    const pts = slot.points?.length >= 2 ? slot.points
      : [{ x: slot.x - slot.widthMm / 2, y: slot.y },
        { x: slot.x + slot.widthMm / 2, y: slot.y }];
    const obsSides = sides.size ? sides
      : (!slot.fromLayer && !slot.toLayer && !slot.layerName
        ? ['TOP', 'BOTTOM'] as const : []);
    for (const side of obsSides) {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i]; const b = pts[(i + 1) % pts.length];
        addSeg({
          net: slot.net?.trim() ? canonNet(slot.net, slot.stepInstance) : '(no net)',
          side, stepInstance: slot.stepInstance,
          x1: a.x, y1: a.y, x2: b.x, y2: b.y, r: 0, kind: 'slot',
        });
      }
    }
  }
  for (const trace of geometry.traces ?? []) {
    const side = sideOfLayer(trace.layerName);
    if (!side) continue;
    const net = trace.net?.trim()
      ? canonNet(trace.net, trace.stepInstance) : '(no net)';
    const r = (trace.widthMm || 0.1) / 2;
    if (trace.isArc && trace.centerX !== undefined && trace.centerY !== undefined) {
      const cx = trace.centerX; const cy = trace.centerY;
      const radius = Math.hypot(trace.x1 - cx, trace.y1 - cy);
      let a0 = Math.atan2(trace.y1 - cy, trace.x1 - cx);
      let a1 = Math.atan2(trace.y2 - cy, trace.x2 - cx);
      if (trace.clockwise) { while (a1 > a0) a1 -= Math.PI * 2; }
      else { while (a1 < a0) a1 += Math.PI * 2; }
      const steps = Math.max(2, Math.min(256,
        Math.ceil(Math.abs(a1 - a0) * radius / 0.5)));
      let prev = { x: trace.x1, y: trace.y1 };
      for (let i = 1; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        const pt = i === steps
          ? { x: trace.x2, y: trace.y2 }
          : { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
        addSeg({
          net, side, stepInstance: trace.stepInstance,
          x1: prev.x, y1: prev.y, x2: pt.x, y2: pt.y, r, kind: 'trace',
        });
        prev = pt;
      }
    } else {
      addSeg({
        net, side, stepInstance: trace.stepInstance,
        x1: trace.x1, y1: trace.y1, x2: trace.x2, y2: trace.y2, r, kind: 'trace',
      });
    }
  }
  interface Pour {
    net: string; side: 'TOP' | 'BOTTOM'; stepInstance?: string;
    points: Array<{ x: number; y: number }>; isHole: boolean;
    minX: number; maxX: number; minY: number; maxY: number;
    yBuckets: Map<number, Array<[number, number, number, number]>>;
  }
  const pours: Pour[] = [];
  for (const poly of geometry.polygons ?? []) {
    const side = sideOfLayer(poly.layerName);
    if (!side || poly.points.length < 3) continue;
    let minX = Infinity; let maxX = -Infinity;
    let minY = Infinity; let maxY = -Infinity;
    for (const pt of poly.points) {
      minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
      minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
    }
    const net = poly.net?.trim()
      ? canonNet(poly.net, poly.stepInstance) : '(no net)';
    const yBuckets = new Map<number, Array<[number, number, number, number]>>();
    for (let i = 0, j = poly.points.length - 1; i < poly.points.length; j = i++) {
      const a = poly.points[j]; const b = poly.points[i];
      addSeg({
        net, side, stepInstance: poly.stepInstance,
        x1: a.x, y1: a.y, x2: b.x, y2: b.y, r: 0, kind: 'pour',
      });
      const y0 = Math.floor(Math.min(a.y, b.y) / CELL);
      const y1 = Math.floor(Math.max(a.y, b.y) / CELL);
      if (y1 - y0 <= 512) {
        for (let yy = y0; yy <= y1; yy++) {
          const arr = yBuckets.get(yy) ?? [];
          arr.push([a.x, a.y, b.x, b.y]); yBuckets.set(yy, arr);
        }
      }
    }
    pours.push({
      net, side, stepInstance: poly.stepInstance, points: poly.points,
      isHole: Boolean(poly.isHole), minX, maxX, minY, maxY, yBuckets,
    });
  }
  const pointInPour = (pour: Pour, x: number, y: number): boolean => {
    if (x < pour.minX || x > pour.maxX || y < pour.minY || y > pour.maxY) {
      return false;
    }
    let inside = false;
    const edges = pour.yBuckets.get(Math.floor(y / CELL))
      ?? pour.points.map((pt, i) => {
        const prev = pour.points[(i + pour.points.length - 1) % pour.points.length];
        return [prev.x, prev.y, pt.x, pt.y] as [number, number, number, number];
      });
    for (const [xj, yj, xi, yi] of edges) {
      if ((yi > y) !== (yj > y)
        && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const outlineRings = [
    ...(geometry.profileOutlines?.length
      ? geometry.profileOutlines
      : geometry.profileOutline?.length ? [geometry.profileOutline] : []),
    ...(geometry.profileCutouts ?? []),
  ].filter((r) => r.length >= 2);
  for (const ring of outlineRings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]; const b = ring[(i + 1) % ring.length];
      addSeg({
        net: '(board)', side: null, x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        r: 0, kind: 'outline',
      });
    }
  }
  const boxGrid = new Map<string, Array<(typeof compBoxes) extends Map<string, infer V> ? V : never>>();
  const largeBoxes: Array<(typeof compBoxes) extends Map<string, infer V> ? V : never> = [];
  for (const box of compBoxes.values()) {
    gridInsert(boxGrid, largeBoxes, box, box.minX, box.minY, box.maxX, box.maxY);
  }

  // ---- Island downgrade: copper-connectivity graph ----
  // Access counts only if its copper component reaches a component
  // pin (excluding test points). Features union by geometry overlap
  // on compatible layers; via/hole barrels bridge their span.
  {
    interface GFeature {
      net: string; instance?: string; layers: Set<string>;
      kind: 'pad' | 'hole' | 'trace' | 'pour';
      x: number; y: number; x2?: number; y2?: number; r: number;
      points?: Array<{ x: number; y: number }>;
      yBuckets?: Map<number, Array<[number, number, number, number]>>;
      isPin: boolean; refDes?: string; layerMask?: number;
      w?: number; h?: number; rot?: number;
      cutouts?: Array<Array<{ x: number; y: number }>>;
      minX: number; minY: number; maxX: number; maxY: number;
    }
    const layerSetOf = (layerName?: string, from?: string, to?: string) => {
      const set = new Set<string>();
      const res = resolveSpanLayers(from, to, layers, layerName);
      if (res.layers?.length) for (const l of res.layers) set.add(l);
      else if (layerName) set.add(layerName);
      if (!from && !to && !layerName) for (const l of layers) set.add(l);
      return set;
    };
    const arcPoints = (trace: NonNullable<IpcBoardGeometry['traces']>[number]) => {
      const cx = trace.centerX!; const cy = trace.centerY!;
      const radius = Math.hypot(trace.x1 - cx, trace.y1 - cy);
      let a0 = Math.atan2(trace.y1 - cy, trace.x1 - cx);
      let a1 = Math.atan2(trace.y2 - cy, trace.x2 - cx);
      if (trace.clockwise) { while (a1 > a0) a1 -= Math.PI * 2; }
      else { while (a1 < a0) a1 += Math.PI * 2; }
      const steps = Math.max(2, Math.min(256,
        Math.ceil(Math.abs(a1 - a0) * radius / 0.5)));
      const pts = [{ x: trace.x1, y: trace.y1 }];
      for (let i = 1; i < steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
      }
      pts.push({ x: trace.x2, y: trace.y2 });
      return pts;
    };
    const feats: GFeature[] = [];
    for (const pad of geometry.pads ?? []) {
      if (isMaskLayer(pad.layerName) || !pad.net?.trim()) continue;
      const r = Math.min(pad.widthMm || pad.diameterMm, pad.heightMm || pad.diameterMm, pad.diameterMm || Infinity) / 2;
      feats.push({
        net: canonNet(pad.net, pad.stepInstance).toLowerCase(),
        instance: pad.stepInstance, layers: layerSetOf(pad.layerName, pad.fromLayer, pad.toLayer),
        kind: 'pad', x: pad.x, y: pad.y, r,
        w: pad.widthMm || pad.diameterMm, h: pad.heightMm || pad.diameterMm,
        rot: pad.rotationDeg ?? 0,
        isPin: Boolean(pad.componentRef)
          && kindOfPad(pad) !== 'testpoint' && kindOfPad(pad) !== 'mechanical',
        refDes: pad.componentRef,
        minX: pad.x - Math.max(pad.widthMm, pad.heightMm, pad.diameterMm) / 2,
        minY: pad.y - Math.max(pad.widthMm, pad.heightMm, pad.diameterMm) / 2,
        maxX: pad.x + Math.max(pad.widthMm, pad.heightMm, pad.diameterMm) / 2,
        maxY: pad.y + Math.max(pad.widthMm, pad.heightMm, pad.diameterMm) / 2,
      });
    }
    for (const hole of geometry.holes ?? []) {
      if (!hole.net?.trim() || !isPlated(hole.platingStatus)) continue;
      const r = (hole.padDiameterMm ?? hole.diameterMm) / 2;
      feats.push({
        net: canonNet(hole.net, hole.stepInstance).toLowerCase(),
        instance: hole.stepInstance, layers: layerSetOf(undefined, hole.fromLayer, hole.toLayer),
        kind: 'hole', x: hole.x, y: hole.y, r, isPin: false,
        minX: hole.x - r, minY: hole.y - r, maxX: hole.x + r, maxY: hole.y + r,
      });
    }
    for (const slot of geometry.slots ?? []) {
      if (!slot.net?.trim() || !isPlated(slot.platingStatus)) continue;
      const r = Math.min(slot.widthMm, slot.heightMm) / 2;
      feats.push({
        net: canonNet(slot.net, slot.stepInstance).toLowerCase(),
        instance: slot.stepInstance,
        layers: layerSetOf(slot.layerName, slot.fromLayer, slot.toLayer),
        kind: 'hole', x: slot.x, y: slot.y, r, isPin: false,
        w: slot.widthMm, h: slot.heightMm, rot: slot.rotationDeg ?? 0,
        minX: slot.x - Math.max(slot.widthMm, slot.heightMm) / 2,
        minY: slot.y - Math.max(slot.widthMm, slot.heightMm) / 2,
        maxX: slot.x + Math.max(slot.widthMm, slot.heightMm) / 2,
        maxY: slot.y + Math.max(slot.widthMm, slot.heightMm) / 2,
      });
    }
    for (const trace of geometry.traces ?? []) {
      if (!trace.net?.trim()) continue;
      const r = (trace.widthMm || 0.1) / 2;
      if (trace.isArc && trace.centerX !== undefined && trace.centerY !== undefined) {
        const pts = arcPoints(trace);
        for (let i = 1; i < pts.length; i++) {
          feats.push({
            net: canonNet(trace.net, trace.stepInstance).toLowerCase(),
            instance: trace.stepInstance, layers: layerSetOf(trace.layerName),
            kind: 'trace', x: pts[i - 1].x, y: pts[i - 1].y,
            x2: pts[i].x, y2: pts[i].y, r, isPin: false,
            minX: Math.min(pts[i - 1].x, pts[i].x) - r,
            minY: Math.min(pts[i - 1].y, pts[i].y) - r,
            maxX: Math.max(pts[i - 1].x, pts[i].x) + r,
            maxY: Math.max(pts[i - 1].y, pts[i].y) + r,
          });
        }
        continue;
      }
      feats.push({
        net: canonNet(trace.net, trace.stepInstance).toLowerCase(),
        instance: trace.stepInstance, layers: layerSetOf(trace.layerName),
        kind: 'trace', x: trace.x1, y: trace.y1, x2: trace.x2, y2: trace.y2, r,
        isPin: false,
        minX: Math.min(trace.x1, trace.x2) - r, minY: Math.min(trace.y1, trace.y2) - r,
        maxX: Math.max(trace.x1, trace.x2) + r, maxY: Math.max(trace.y1, trace.y2) + r,
      });
    }
    for (const poly of geometry.polygons ?? []) {
      if (!poly.net?.trim() || poly.isHole || poly.points.length < 3) continue;
      let minX = Infinity; let maxX = -Infinity;
      let minY = Infinity; let maxY = -Infinity;
      for (const pt of poly.points) {
        minX = Math.min(minX, pt.x); maxX = Math.max(maxX, pt.x);
        minY = Math.min(minY, pt.y); maxY = Math.max(maxY, pt.y);
      }
      feats.push({
        net: canonNet(poly.net, poly.stepInstance).toLowerCase(),
        instance: poly.stepInstance, layers: layerSetOf(poly.layerName),
        kind: 'pour', x: poly.points[0].x, y: poly.points[0].y, r: 0,
        points: poly.points, isPin: false, minX, minY, maxX, maxY,
      });
    }
    for (const f of feats) {
      if (f.kind !== 'pour') continue;
      f.cutouts = (geometry.polygons ?? [])
        .filter((poly) => poly.isHole && poly.points.length >= 3
          && (!poly.net?.trim()
            || canonNet(poly.net, poly.stepInstance).toLowerCase() === f.net)

          && poly.stepInstance === f.instance
          && layerSetOf(poly.layerName).size
          && [...layerSetOf(poly.layerName)].some((l) => f.layers.has(l)))
        .map((poly) => poly.points);
    }
    {
      const bitOf = new Map<string, number>();
      for (const f of feats) {
        let mask = 0;
        for (const l of f.layers) {
          let bit = bitOf.get(l);
          if (bit === undefined && bitOf.size < 30) {
            bit = 1 << bitOf.size; bitOf.set(l, bit);
          }
          if (bit) mask |= bit;
        }
        f.layerMask = mask;
      }
    }
    const layerCompat = (a: GFeature, b: GFeature) =>
      ((a.layerMask ?? 0) & (b.layerMask ?? 0)) !== 0
      || [...a.layers].some((l) => b.layers.has(l));
    for (const f of feats) {
      if (f.kind !== 'pour' || !f.points) continue;
      const yb = new Map<number, Array<[number, number, number, number]>>();
      const pts = f.points;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[j]; const b = pts[i];
        const y0 = Math.floor(Math.min(a.y, b.y) / CELL);
        const y1 = Math.floor(Math.max(a.y, b.y) / CELL);
        if (y1 - y0 > 512) continue;
        for (let yy = y0; yy <= y1; yy++) {
          const arr = yb.get(yy) ?? [];
          arr.push([a.x, a.y, b.x, b.y]); yb.set(yy, arr);
        }
      }
      f.yBuckets = yb;
    }
    const parent = feats.map((_, i) => i);
    const find = (i: number): number => {
      let root = i;
      while (parent[root] !== root) root = parent[root];
      while (parent[i] !== root) { const n = parent[i]; parent[i] = root; i = n; }
      return root;
    };
    const union = (a: number, b: number) => {
      const ra = find(a); const rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };
    const pointInPoly = (pts: Array<{ x: number; y: number }>, x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i].x; const yi = pts[i].y;
        const xj = pts[j].x; const yj = pts[j].y;
        if ((yi > y) !== (yj > y)
          && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const pointInFeat = (f: GFeature, x: number, y: number) => {
      if (x < f.minX || x > f.maxX || y < f.minY || y > f.maxY) return false;
      const edges = f.yBuckets?.get(Math.floor(y / CELL));
      if (!edges) return pointInPoly(f.points!, x, y);
      let inside = false;
      for (const [xj, yj, xi, yi] of edges) {
        if ((yi > y) !== (yj > y)
          && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) return false;
      return !(f.cutouts ?? []).some((cut) => pointInPoly(cut, x, y));
    };
    const segIntersect = (
      ax: number, ay: number, bx: number, by: number,
      cx: number, cy: number, dx: number, dy: number,
    ) => {
      const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
      const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
      const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
      return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
    };
    const segSegDist = (a: GFeature, b: GFeature) => {
      if (segIntersect(a.x, a.y, a.x2 ?? a.x, a.y2 ?? a.y,
        b.x, b.y, b.x2 ?? b.x, b.y2 ?? b.y)) return 0;
      const pts: Array<[number, number, GFeature]> = [
        [a.x, a.y, b], [a.x2 ?? a.x, a.y2 ?? a.y, b],
        [b.x, b.y, a], [b.x2 ?? b.x, b.y2 ?? b.y, a],
      ];
      return Math.min(...pts.map(([x, y, f]) =>
        distToSegment(x, y, f.x, f.y, f.x2 ?? f.x, f.y2 ?? f.y)));
    };
    const touches = (a: GFeature, b: GFeature): boolean => {
      const tol = 0.06;
      if (a.kind === 'pour' || b.kind === 'pour') {
        const pour = a.kind === 'pour' ? a : b;
        const other = pour === a ? b : a;
        if (other.kind === 'pour') {
          if (other.points!.some((pt) => pointInFeat(pour, pt.x, pt.y))
            || pour.points!.some((pt) => pointInFeat(other, pt.x, pt.y))) {
            return true;
          }
          const pp = pour.points!; const op = other.points!;
          for (let i = 0, j = pp.length - 1; i < pp.length; j = i++) {
            for (let k = 0, l = op.length - 1; k < op.length; l = k++) {
              if (segIntersect(pp[j].x, pp[j].y, pp[i].x, pp[i].y,
                op[l].x, op[l].y, op[k].x, op[k].y)) return true;
            }
          }
          return false;
        }
        if (pointInFeat(pour, other.x, other.y)) return true;
        if (other.w && other.h) {
          const cos = Math.cos((other.rot ?? 0) * Math.PI / 180);
          const sin = Math.sin((other.rot ?? 0) * Math.PI / 180);
          for (const [lx, ly] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
            const cx = other.x + (lx * other.w / 2) * cos
              - (ly * other.h / 2) * sin;
            const cy = other.y + (lx * other.w / 2) * sin
              + (ly * other.h / 2) * cos;
            if (pointInFeat(pour, cx, cy)) return true;
          }
        }
        if (other.kind === 'trace'
          && pointInFeat(pour, other.x2 ?? other.x, other.y2 ?? other.y)) {
          return true;
        }
        // Edge proximity / crossing
        const pts = pour.points!;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          if (other.kind === 'trace' && segIntersect(
            other.x, other.y, other.x2 ?? other.x, other.y2 ?? other.y,
            pts[j].x, pts[j].y, pts[i].x, pts[i].y)) return true;
          if (distToSegment(other.x, other.y, pts[j].x, pts[j].y, pts[i].x, pts[i].y)
            <= other.r + tol) return true;
          if (other.kind === 'trace'
            && distToSegment(other.x2 ?? other.x, other.y2 ?? other.y,
              pts[j].x, pts[j].y, pts[i].x, pts[i].y) <= other.r + tol) return true;
          if (other.kind === 'trace'
            && Math.min(
              distToSegment(pts[j].x, pts[j].y, other.x, other.y,
                other.x2 ?? other.x, other.y2 ?? other.y),
              distToSegment(pts[i].x, pts[i].y, other.x, other.y,
                other.x2 ?? other.x, other.y2 ?? other.y)) <= other.r + tol) {
            return true;
          }
        }
        return false;
      }
      if (a.kind === 'trace' && b.kind === 'trace') {
        return segSegDist(a, b) <= a.r + b.r + tol;
      }
      const pointRectDist = (f: GFeature, x: number, y: number) => {
        if (!f.w || !f.h) return Math.hypot(x - f.x, y - f.y) - f.r;
        const cos = Math.cos(-(f.rot ?? 0) * Math.PI / 180);
        const sin = Math.sin(-(f.rot ?? 0) * Math.PI / 180);
        const dx = x - f.x; const dy = y - f.y;
        const lx = Math.abs(dx * cos - dy * sin);
        const ly = Math.abs(dx * sin + dy * cos);
        const ex = Math.max(lx - f.w / 2, 0);
        const ey = Math.max(ly - f.h / 2, 0);
        return (ex === 0 && ey === 0)
          ? -Math.min(f.w / 2 - lx, f.h / 2 - ly)
          : Math.hypot(ex, ey);
      };
      if (a.kind === 'trace' || b.kind === 'trace') {
        const tr = a.kind === 'trace' ? a : b;
        const pt = tr === a ? b : a;
        if (pointRectDist(pt, tr.x, tr.y) <= tr.r + tol
          || pointRectDist(pt, tr.x2 ?? tr.x, tr.y2 ?? tr.y) <= tr.r + tol) {
          return true;
        }
        // Exact segment-to-oriented-rect distance in pad-local frame
        if (!pt.w || !pt.h) {
          return distToSegment(pt.x, pt.y, tr.x, tr.y,
            tr.x2 ?? tr.x, tr.y2 ?? tr.y) <= tr.r + pt.r + tol;
        }
        const cos = Math.cos(-(pt.rot ?? 0) * Math.PI / 180);
        const sin = Math.sin(-(pt.rot ?? 0) * Math.PI / 180);
        const local = (x: number, y: number) => {
          const dx = x - pt.x; const dy = y - pt.y;
          return { x: dx * cos - dy * sin, y: dx * sin + dy * cos };
        };
        const la = local(tr.x, tr.y);
        const lb = local(tr.x2 ?? tr.x, tr.y2 ?? tr.y);
        const hw = pt.w / 2; const hh = pt.h / 2;
        const corners = [
          { x: -hw, y: -hh }, { x: hw, y: -hh },
          { x: hw, y: hh }, { x: -hw, y: hh },
        ];
        let best = Math.min(pointRectDist(pt, tr.x, tr.y),
          pointRectDist(pt, tr.x2 ?? tr.x, tr.y2 ?? tr.y));
        for (let i = 0; i < 4; i++) {
          const c = corners[i]; const d = corners[(i + 1) % 4];
          if (segIntersect(la.x, la.y, lb.x, lb.y, c.x, c.y, d.x, d.y)) {
            best = Math.min(best, 0);
          }
          best = Math.min(best,
            distToSegment(c.x, c.y, la.x, la.y, lb.x, lb.y));
        }
        return best <= tr.r + tol;
      }
      if (pointRectDist(a, b.x, b.y) <= b.r + tol
        || pointRectDist(b, a.x, a.y) <= a.r + tol) return true;
      const cornersOf = (f: GFeature) => {
        const cos = Math.cos((f.rot ?? 0) * Math.PI / 180);
        const sin = Math.sin((f.rot ?? 0) * Math.PI / 180);
        const hw = (f.w ?? f.r * 2) / 2; const hh = (f.h ?? f.r * 2) / 2;
        return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(
          ([lx, ly]) => ({
            x: f.x + lx * cos - ly * sin,
            y: f.y + lx * sin + ly * cos,
          }));
      };
      return cornersOf(a).some((c) => pointRectDist(b, c.x, c.y) <= tol)
        || cornersOf(b).some((c) => pointRectDist(a, c.x, c.y) <= tol);
    };
    const featGrid = new Map<string, number[]>();
    const largeFeats: number[] = [];
    const segCells = (f: GFeature) => {
      const cells = new Set<string>();
      const len = Math.hypot((f.x2 ?? f.x) - f.x, (f.y2 ?? f.y) - f.y);
      const steps = Math.min(2000, Math.max(1, Math.ceil(len / Math.max(0.4, Math.min(f.r, 12)))));
      for (let k = 0; k <= steps; k++) {
        const x = f.x + (((f.x2 ?? f.x) - f.x) * k) / steps;
        const y = f.y + (((f.y2 ?? f.y) - f.y) * k) / steps;
        const rr = Math.min(f.r, 12);
        for (let cx = Math.floor((x - rr - 0.15) / 0.5);
          cx <= Math.floor((x + rr + 0.15) / 0.5); cx++) {
          for (let cy = Math.floor((y - rr - 0.15) / 0.5);
            cy <= Math.floor((y + rr + 0.15) / 0.5); cy++) {
            cells.add(`${cx},${cy}`);
          }
        }
      }
      return cells;
    };
    feats.forEach((f, i) => {
      if (f.kind === 'pour') return;
      if (f.kind === 'trace') {
        for (const k of segCells(f)) {
          const arr = featGrid.get(k) ?? []; arr.push(i); featGrid.set(k, arr);
        }
        return;
      }
      gridInsert(featGrid, largeFeats, i,
        f.minX - 0.1, f.minY - 0.1, f.maxX + 0.1, f.maxY + 0.1, 0.5);
    });
    const netsWithCopper = new Set(feats
      .filter((f) => f.kind === 'trace' || f.kind === 'pour')
      .map((f) => `${f.net}|${f.instance ?? ''}`));
    const seenStamp = new Int32Array(feats.length);
    feats.forEach((f, i) => {
      if (f.kind === 'pour') return;
      const queryCells: string[] = [];
      if (f.kind === 'trace') {
        queryCells.push(...segCells(f));
      } else {
        const radius = Math.min(20, Math.max(f.maxX - f.minX, f.maxY - f.minY) / 2 + 0.2);
        for (let cx = Math.floor((((f.minX + f.maxX) / 2) - radius) / 0.5);
          cx <= Math.floor((((f.minX + f.maxX) / 2) + radius) / 0.5); cx++) {
          for (let cy = Math.floor((((f.minY + f.maxY) / 2) - radius) / 0.5);
            cy <= Math.floor((((f.minY + f.maxY) / 2) + radius) / 0.5); cy++) {
            queryCells.push(`${cx},${cy}`);
          }
        }
      }
      for (const cellKey of queryCells) {
        {
          for (const j of featGrid.get(cellKey) ?? []) {
            if (j <= i || seenStamp[j] === i + 1) continue;
            seenStamp[j] = i + 1;
            const g = feats[j];
            if (g.kind === 'pour' || g.net !== f.net) continue;
            if (g.instance !== f.instance) continue;
            if (!layerCompat(f, g)
              && !(f.kind === 'pad' && g.kind === 'pad'
                && Math.hypot(f.x - g.x, f.y - g.y) <= 0.05)) continue;
            if (touches(f, g)) union(i, j);
          }
        }
      }
    });
    {
      const byNetAll = new Map<string, number[]>();
      feats.forEach((f, i) => {
        const arr = byNetAll.get(f.net) ?? []; arr.push(i); byNetAll.set(f.net, arr);
      });
      for (const i of largeFeats) {
        const f = feats[i];
        for (const j of byNetAll.get(f.net) ?? []) {
          if (j === i) continue;
          const g = feats[j];
          if (g.kind === 'pour') continue;
          if (g.instance !== f.instance) continue;
          if (!layerCompat(f, g)) continue;
          if (g.maxX < f.minX - 0.1 || g.minX > f.maxX + 0.1
            || g.maxY < f.minY - 0.1 || g.minY > f.maxY + 0.1) continue;
          if (touches(f, g)) union(i, j);
        }
      }
    }
    {
      const byNet = new Map<string, number[]>();
      feats.forEach((f, i) => {
        const arr = byNet.get(f.net) ?? []; arr.push(i); byNet.set(f.net, arr);
      });
      feats.forEach((f, i) => {
        if (f.kind !== 'pour') return;
        for (const j of byNet.get(f.net) ?? []) {
          if (j === i) continue;
          const g = feats[j];
          if (g.instance !== f.instance) continue;
          if (!layerCompat(f, g)) continue;
          if (g.maxX < f.minX || g.minX > f.maxX
            || g.maxY < f.minY || g.minY > f.maxY) continue;
          if (touches(f, g)) union(i, j);
        }
      });
    }
    const rootHasPin = new Map<number, boolean>();
    feats.forEach((f, i) => {
      if (f.isPin) rootHasPin.set(find(i), true);
    });
    // Access -> feature node by coords/net/instance
    const featByCoord = new Map<string, number[]>();
    feats.forEach((f, i) => {
      if (f.kind === 'trace' || f.kind === 'pour') return;
      const k = `${f.net}|${Math.round(f.x * 20)},${Math.round(f.y * 20)}`;
      const arr = featByCoord.get(k) ?? []; arr.push(i); featByCoord.set(k, arr);
    });
    const netsWithPin = new Set(feats.filter((f) => f.isPin).map((f) => `${f.net}|${f.instance ?? ''}`));
    for (const info of audited) {
      const instKey = `${info.name.toLowerCase()}|${info.stepInstance ?? ''}`;
      if (!netsWithCopper.has(instKey)) continue;
      if (!netsWithPin.has(instKey)) continue;
      let isolated = 0;
      for (const a of info.access) {
        if (a.kind === 'pad'
          && !(a.refDes && removed.has(a.refDes))) continue;
        const cands = featByCoord.get(
          `${info.name.toLowerCase()}|${Math.round(a.x * 20)},${Math.round(a.y * 20)}`) ?? [];
        const outer = (a.side === 'TOP' ? topLayer : bottomLayer) ?? '';
        const node = cands
          .filter((i) => feats[i].instance === a.stepInstance)
          .sort((i, j) => {
            const score = (k: number) =>
              (feats[k].layers.has(outer) ? 2 : 0)
              + (a.kind === 'testpoint' && feats[k].kind === 'pad' ? 1 : 0)
              + (a.kind === 'via' && feats[k].kind === 'hole' ? 1 : 0);
            return score(j) - score(i);
          })[0];
        if (node === undefined) continue;
        if (!rootHasPin.get(find(node))) {
          if (a.kind !== 'pad') isolated += 1;
          a.kind = 'pad';
          if (!info.access.some((x) => x.kind === 'testpoint')) {
            baselineDedicated.delete(netKey(info.name, info.stepInstance));
          }
        }
      }
      if (isolated) {
        info.isolatedAccess = isolated;
        if (info.access.some((x) => x.kind === 'testpoint')) info.tier = 'dedicated';
        else if (info.access.some((x) => x.kind === 'via')) info.tier = 'via';
        else if (info.access.length) info.tier = 'pad-only';
        else info.tier = 'none';
      }
    }
  }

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
    const searchR = thresholds.clearanceWarnMm + probe.targetMm / 2;
    for (const p of gridQuery(rectGrid, largeRects, probe.x, probe.y, searchR)) {
      if (p.side !== probe.side) continue;
      if (p.stepInstance !== probe.stepInstance
        && Math.hypot(p.x - probe.x, p.y - probe.y) <= 0.05) continue;
      if (p.net.toLowerCase() === probe.net.toLowerCase()) continue;
      const dx = probe.x - p.x; const dy = probe.y - p.y;
      const cos = Math.cos(-p.rot * Math.PI / 180);
      const sin = Math.sin(-p.rot * Math.PI / 180);
      const lx = Math.abs(dx * cos - dy * sin);
      const ly = Math.abs(dx * sin + dy * cos);
      const ex = Math.max(lx - p.w / 2, 0);
      const ey = Math.max(ly - p.h / 2, 0);
      const edgeDist = p.round
        ? Math.hypot(dx, dy) - Math.min(p.w, p.h) / 2
        : (ex === 0 && ey === 0)
          ? -Math.min(p.w / 2 - lx, p.h / 2 - ly)
          : Math.hypot(ex, ey);
      const clear = edgeDist - probe.targetMm / 2;
      if (clear < clearanceMm) {
        clearanceMm = clear; clearanceNet = p.net; clearanceRefDes = p.refDes;
      }
    }
    for (const sg of gridQuery(segGrid, largeSegs, probe.x, probe.y,
      Math.max(searchR, thresholds.edgeWarnMm))) {
      if (sg.kind === 'outline') continue;
      if (sg.side !== probe.side) continue;
      if (sg.net.toLowerCase() === probe.net.toLowerCase()) continue;
      const clear = distToSegment(probe.x, probe.y, sg.x1, sg.y1, sg.x2, sg.y2)
        - sg.r - probe.targetMm / 2;
      if (clear < clearanceMm) {
        clearanceMm = clear; clearanceNet = sg.net; clearanceRefDes = undefined;
      }
    }
    // Inside another-net pour (not in its cutout): negative clearance.
    for (const pour of pours) {
      if (pour.isHole || pour.side !== probe.side) continue;
      if (pour.net.toLowerCase() === probe.net.toLowerCase()) continue;
      if (!pointInPour(pour, probe.x, probe.y)) continue;
      const inCutout = pours.some((cut) => cut.isHole
        && cut.side === probe.side
        && cut.stepInstance === pour.stepInstance
        && (cut.net === '(no net)'
          || cut.net.toLowerCase() === pour.net.toLowerCase()
          || cut.net.toLowerCase() === probe.net.toLowerCase())
        && cut.maxX >= pour.minX && cut.minX <= pour.maxX
        && cut.maxY >= pour.minY && cut.minY <= pour.maxY
        && pointInPour(cut, probe.x, probe.y));
      if (inCutout) continue;
      let depth = thresholds.clearanceWarnMm + 0.01;
      for (const sg of gridQuery(segGrid, largeSegs, probe.x, probe.y,
        thresholds.clearanceWarnMm + 2)) {
        if (sg.kind !== 'pour' || sg.side !== probe.side) continue;
        depth = Math.min(depth,
          distToSegment(probe.x, probe.y, sg.x1, sg.y1, sg.x2, sg.y2));
      }
      const clear = Math.min(clearanceMm, -depth - probe.targetMm / 2);
      if (clear < clearanceMm || clearanceNet === null) {
        clearanceMm = clear; clearanceNet = pour.net; clearanceRefDes = undefined;
      }
    }
    let obstructedBy: string | null = null;
    for (const box of gridQuery(boxGrid, largeBoxes, probe.x, probe.y, 0)) {
      if (box.refDes === probe.refDes) continue;
      if (box.side !== probe.side && box.side !== 'OTHER') continue;
      const kind = compKind.get(compKey(box.refDes, box.stepInstance));
      if (kind === 'testpoint' || kind === 'mechanical') continue;
      const boxW = box.maxX - box.minX; const boxH = box.maxY - box.minY;
      if (probe.x > box.minX && probe.x < box.maxX
        && probe.y > box.minY && probe.y < box.maxY
        && (Math.min(boxW, boxH) >= 3
          || box.pads.some((pd) => Math.hypot(pd.x - probe.x, pd.y - probe.y) <= 1.5))) {
        obstructedBy = box.refDes;
        break;
      }
    }
    let edgeMm = Infinity;
    if (outlineRings.length) {
      for (const sg of gridQuery(segGrid, largeSegs, probe.x, probe.y,
        thresholds.edgeWarnMm)) {
        if (sg.kind !== 'outline') continue;
        edgeMm = Math.min(edgeMm,
          distToSegment(probe.x, probe.y, sg.x1, sg.y1, sg.x2, sg.y2));
      }
    }
    const quality = { clearanceMm, clearanceNet, clearanceRefDes, obstructedBy, edgeMm };
    qualityCache.set(probe, quality);
    return quality;
  };

  // ---- Chosen probes: best access per net by quality ----
  // Quality-first: a clean bottom via beats a tiny/obstructed or
  // top-only test point for a single-sided bottom fixture.
  const chosen: AccessPoint[] = [];
  const probeScore = (a: AccessPoint) => {
    const q = qualityOf(a);
    return KIND_RANK[a.kind] * 1.5
      + (a.side === 'BOTTOM' ? 12 : 0)
      + Math.min(a.targetMm || 0.5, 1.5) * 3
      + Math.min(Math.max(q.clearanceMm, -1), 1) * 4
      - (q.obstructedBy ? 200 : 0)
      - (q.edgeMm < thresholds.edgeWarnMm ? 5 : 0)
      - (a.targetMm > 0 && a.targetMm < thresholds.targetSevereMm ? 8 : 0)
      - (q.clearanceMm < thresholds.clearanceSevereMm ? 8 : 0);
  };
  for (const info of audited) {
    // Unique TPs by refDes/coords (TH TP top+bottom = one TP).
    const tpByKey = new Map<string, AccessPoint>();
    for (const a of info.access) {
      if (a.kind !== 'testpoint') continue;
      const k = a.refDes ?? `${Math.round(a.x * 20)},${Math.round(a.y * 20)}`;
      const prev = tpByKey.get(k);
      if (!prev || probeScore(a) > probeScore(prev)) tpByKey.set(k, a);
    }
    const tps = [...tpByKey.values()];
    const sortedCands = info.access.filter((a) => a.kind !== 'pad')
      .sort((a, b) =>
        (b.side === 'BOTTOM' ? 1 : 0) - (a.side === 'BOTTOM' ? 1 : 0)
        || b.targetMm - a.targetMm);
    const candidates = [
      ...sortedCands.filter((a) => a.kind === 'testpoint'),
      ...sortedCands.filter((a) => a.kind !== 'testpoint'
        && a.side === 'BOTTOM').slice(0, 4000),
      ...sortedCands.filter((a) => a.kind !== 'testpoint'
        && a.side === 'TOP').slice(0, 1000),
    ];
    if ((info.netClass === 'ground' || info.netClass === 'power') && tps.length) {
      // Fixture subset: greedily keep TPs at buildable spacing.
      const sorted = [...tps].sort((a, b) => probeScore(b) - probeScore(a));
      const cleanTp = (tp: AccessPoint) => {
        const q = qualityOf(tp);
        return !q.obstructedBy
          && q.clearanceMm >= thresholds.clearanceSevereMm
          && (tp.targetMm <= 0 || tp.targetMm >= thresholds.targetSevereMm);
      };
      const anyClean = sorted.some(cleanTp);
      const kept: AccessPoint[] = [];
      for (const tp of sorted) {
        if (kept.length >= 16) break;
        if (anyClean && !cleanTp(tp)) continue;
        if (kept.some((k) => k.side === tp.side
          && Math.hypot(k.x - tp.x, k.y - tp.y) < thresholds.spacingSevereMm)) {
          continue;
        }
        kept.push(tp);
      }
      const bestVia = candidates.filter((a) => a.kind === 'via')
        .sort((a, b) => probeScore(b) - probeScore(a))[0];
      if (bestVia && kept.length
        && probeScore(bestVia) > Math.max(...kept.map(probeScore)) + 6) {
        chosen.push(bestVia);
      } else {
        chosen.push(...(kept.length ? kept : [sorted[0]]));
      }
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
        refDes: tps[0].refDes, stepInstance: info.stepInstance,
      });
    }
  }

  for (const info of audited) {
    const cands = info.access.filter((a) => a.kind !== 'pad');
    if (cands.length && cands.every((a) => qualityOf(a).obstructedBy)
      && (info.tier === 'dedicated' || info.tier === 'via')) {
      info.tier = 'pad-only';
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
        refDes: best?.refDes, stepInstance: info.stepInstance,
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
        refDes: best?.refDes, stepInstance: info.stepInstance,
      });
    }
    if (info.isolatedAccess) {
      add({
        category: 'pad-only-access', severity: 'warning',
        netName: info.name, layerName: best?.layerName ?? null,
        xMm: best?.x ?? info.cx, yMm: best?.y ?? info.cy,
        measuredMm: null, limitMm: null, risk: 65, confidence: 'medium',
        evidence: `${info.isolatedAccess} dedicated/via access point(s) sit on copper disconnected from this net's component pins (island); they do not test the net.`,
        suggestion: 'Connect the test point copper to the net or move it onto routed copper.',
        refDes: best?.refDes, stepInstance: info.stepInstance,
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

  // Prune optional ground/power probes that create severe findings
  // when another probe for the same net remains.
  {
    const byNetChosen = new Map<string, AccessPoint[]>();
    for (const p of chosen) {
      const k = `${p.net.toLowerCase()}|${p.stepInstance ?? ''}`;
      const arr = byNetChosen.get(k) ?? []; arr.push(p); byNetChosen.set(k, arr);
    }
    for (let i = chosen.length - 1; i >= 0; i--) {
      const p = chosen[i];
      const info = audited.find((n) =>
        n.name.toLowerCase() === p.net.toLowerCase()
        && n.stepInstance === p.stepInstance);
      if (!info || (info.netClass !== 'ground' && info.netClass !== 'power')) {
        continue;
      }
      const siblings = byNetChosen.get(
        `${p.net.toLowerCase()}|${p.stepInstance ?? ''}`) ?? [];
      if (siblings.length <= 1) continue;
      const q = qualityOf(p);
      const severeQuality = q.obstructedBy
        || q.clearanceMm < thresholds.clearanceSevereMm
        || (p.targetMm > 0 && p.targetMm < thresholds.targetSevereMm);
      const severeSpacing = chosen.some((o) => o !== p
        && o.side === p.side
        && o.net.toLowerCase() !== p.net.toLowerCase()
        && Math.hypot(o.x - p.x, o.y - p.y) < thresholds.spacingSevereMm);
      if (severeQuality || severeSpacing) {
        chosen.splice(i, 1);
        siblings.splice(siblings.indexOf(p), 1);
      }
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
        refDes: probe.refDes, stepInstance: probe.stepInstance,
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
        refDes: probe.refDes, stepInstance: probe.stepInstance, otherNetName: q.clearanceNet,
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
        refDes: probe.refDes, stepInstance: probe.stepInstance,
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
        refDes: probe.refDes, stepInstance: probe.stepInstance,
      });
    }
  }

  // All-obstructed nets contribute no placeable probe.
  {
    const obstructedNets = new Set(audited
      .filter((info) => {
        const cands = info.access.filter((a) => a.kind !== 'pad');
        return cands.length && cands.every((a) => qualityOf(a).obstructedBy);
      })
      .map((info) => `${info.name.toLowerCase()}|${info.stepInstance ?? ''}`));
    for (let i = chosen.length - 1; i >= 0; i--) {
      const p = chosen[i];
      if (obstructedNets.has(`${p.net.toLowerCase()}|${p.stepInstance ?? ''}`)) {
        chosen.splice(i, 1);
      }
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
  // Severe pairs first so the generation cap cannot starve them.
  for (const passLimit of [thresholds.spacingSevereMm, thresholds.spacingWarnMm]) {
    for (const p of chosen) {
      const r = passLimit;
      for (let cx = Math.floor((p.x - r) / CELL);
        cx <= Math.floor((p.x + r) / CELL); cx++) {
        for (let cy = Math.floor((p.y - r) / CELL);
          cy <= Math.floor((p.y + r) / CELL); cy++) {
          for (const q of probeGrid.get(`${p.side}|${cx},${cy}`) ?? []) {
            if (q === p) continue;
            if (q.stepInstance !== p.stepInstance
              && Math.hypot(p.x - q.x, p.y - q.y) <= 0.05) continue;
            if (q.net.toLowerCase() === p.net.toLowerCase()
              && q.stepInstance === p.stepInstance) continue;
            const d = Math.hypot(p.x - q.x, p.y - q.y);
            if (d >= passLimit) continue;
            const pairKey = [p, q]
              .map((a) => `${a.net.toLowerCase()}|${a.stepInstance ?? ''}@${a.x.toFixed(2)},${a.y.toFixed(2)}`)
              .sort().join('|');
            if (spacingPairs.has(pairKey)) continue;
            if (spacingPairs.size >= 2000) { spacingCapped = true; continue; }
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
              refDes: p.refDes, stepInstance: p.stepInstance, otherNetName: q.net,
            });
          }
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
  const qualityCats = ['target-size', 'probe-clearance', 'probe-spacing',
    'edge-clearance', 'obstruction'];
  const severeQuality = new Set(findings
    .filter((f) => f.severity === 'severe' && qualityCats.includes(f.category))
    .map((f) => `${f.category}|${f.netName.toLowerCase()}|${f.stepInstance ?? ''}`)).size;
  const warnQuality = new Set(findings
    .filter((f) => f.severity === 'warning' && qualityCats.includes(f.category))
    .map((f) => `${f.category}|${f.netName.toLowerCase()}|${f.stepInstance ?? ''}`)).size;
  const qualityDenom = Math.max(1, audited.length);
  if (severeQuality > 0) {
    score -= Math.round(30 * Math.min(1,
      Math.sqrt(severeQuality / qualityDenom) * 1.5));
  }
  if (warnQuality > 0) {
    score -= Math.round(15 * Math.min(1,
      Math.sqrt(warnQuality / qualityDenom) * 1.5));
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
      listTruncated: truncated, spacingCapped,
      whatIf: removed.size > 0,
      totalFindings: findings.length, shownFindings: shown.length,
    },
    caveats, thresholds,
  };
}
