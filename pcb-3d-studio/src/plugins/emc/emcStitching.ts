/**
 * EMC stitching audit (pure, DOM-free).
 *
 * Finds return-current discontinuities — signal vias far from a ground
 * stitch via in the correct return domain, reference-net transitions,
 * plane-split crossings (reusing the signals engine so results cannot
 * contradict it), isolated/single-tie ground islands, board-edge and
 * cutout stitching gaps, connector return gaps, diff-pair stitch
 * asymmetry, reference-plane perforation, ground-density and chassis
 * bonding gaps — with an estimated return detour and relative risk.
 *
 * Honesty rules: heuristic audit, NOT an EMC compliance verdict. Net
 * classification is name/tag based; reference nets are resolved
 * spatially (point-in-pour at the via) with dominant-pour fallback at
 * lower confidence; via spans resolve vendor aliases (top_pads_1,
 * d_1_28, ...) through the shared connectivity span resolver;
 * suggested stitch locations are search areas that avoid known
 * pads/holes/components/cutouts/trace copper where possible, not
 * manufacturable placements (keepouts/antipad rules unmodelled).
 */
import type { IpcBoardGeometry, IpcPoint2D } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { pointInRing } from '../../core/geometry/predicates';
import { normalizeLayerFunction } from '../../core/layerFunction';
import { detectPlaneSplitCrossingsDetailed } from '../signals/signalAnalyzer';
import { resolveSpanLayers } from '../connectivity/connectivityGeometry';
import { DIFF_PAIR_PATTERNS } from '../search/commandIndex';
import {
  classifyEmcNet, EMC_DEFAULT_THRESHOLDS,
  type EmcNetClass, type EmcNetTags, type EmcThresholds,
} from './emcSettings';

export {
  classifyEmcNet, EMC_DEFAULT_THRESHOLDS,
  type EmcNetClass, type EmcNetTags, type EmcThresholds,
};

export type EmcSeverity = 'info' | 'warning' | 'severe';
export type EmcCategory =
  | 'via-stitch' | 'reference-transition' | 'plane-split'
  | 'ground-island' | 'edge-stitch' | 'connector-return'
  | 'diff-pair' | 'plane-perforation' | 'ground-density' | 'chassis-bond';

export const EMC_CATEGORIES: EmcCategory[] = [
  'via-stitch', 'reference-transition', 'plane-split', 'ground-island',
  'edge-stitch', 'connector-return', 'diff-pair', 'plane-perforation',
  'ground-density', 'chassis-bond',
];

export interface EmcOptions {
  thresholds?: Partial<EmcThresholds>;
  /** User tags (exact or `*` wildcard, case-insensitive). Signal
   *  override wins over every heuristic, then ground, power, HS. */
  highSpeedNets?: readonly string[];
  groundNets?: readonly string[];
  powerNets?: readonly string[];
  signalNets?: readonly string[];
  removedRefDes?: ReadonlySet<string>;
  jumpers?: ReadonlyArray<{ xMm: number; yMm: number; netName: string }>;
  maxFindings?: number;
}

export interface EmcFinding {
  id: string;
  category: EmcCategory;
  severity: EmcSeverity;
  netName: string;
  netClass: EmcNetClass;
  layerName: string | null;
  /** Reference plane layer/net for Peek targeting, when known. */
  referenceLayerName?: string | null;
  referenceNetName?: string | null;
  xMm: number;
  yMm: number;
  measuredMm: number | null;
  limitMm: number | null;
  detourMm: number;
  risk: number;
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
  suggestion: string;
  suggestedStitch?: { xMm: number; yMm: number };
  refDes?: string;
}

export interface EmcAuditResult {
  findings: EmcFinding[];
  score: number;
  counts: Record<EmcSeverity, number>;
  byCategory: Record<EmcCategory, number>;
  stats: {
    signalVias: number; groundVias: number; highSpeedVias: number;
    powerVias?: number; thPins?: number;
    groundIslands: number; isolatedIslands: number;
    edgeSamples: number; connectors: number;
    truncated: boolean; whatIf: boolean;
    planeSplitTruncated?: boolean;
    connectorPinsFlagged?: number;
    totalFindings?: number; shownFindings?: number;
  };
  caveats: string[];
  thresholds: EmcThresholds;
}

const CONNECTOR_RE = /^(j|cn|conn)\d/i;
const CONNECTOR_PKG_RE = /conn|header|receptacle|plug|hdr|usb|rj45|sma|terminal|socket|jack|dsub|db9|molex|jst|shielded/i;
const SHIELDED_PKG_RE = /usb|rj45|sma|dsub|db9|shielded/i;
const CHASSIS_RE = /chassis|earth|shield|^pe$/i;

/** Differential pairs with both partners present. Case-sensitive
 *  stem pairing first (Data_P/data_p are distinct nets); a
 *  case-insensitive match is used only when unambiguous. */
export function diffPairPairs(names: Iterable<string>): Array<[string, string]> {
  const all = [...names].filter(Boolean);
  const exact = new Set(all);
  const byUpper = new Map<string, string[]>();
  for (const n of all) {
    const arr = byUpper.get(n.toUpperCase()) ?? [];
    arr.push(n); byUpper.set(n.toUpperCase(), arr);
  }
  const out: Array<[string, string]> = [];
  const paired = new Set<string>();
  for (const orig of all) {
    if (paired.has(orig)) continue;
    for (const { re, negSfx, posSfx, minStem } of DIFF_PAIR_PATTERNS) {
      const m = re.exec(orig.toUpperCase());
      if (!m?.[1] || (minStem && m[1].length < minStem)) continue;
      const stemExact = orig.slice(0, orig.length - posSfx.length);
      let partner: string | undefined;
      // Exact-case stem + suffix variants of the negative leg.
      for (const cand of [stemExact + negSfx, stemExact + negSfx.toLowerCase()]) {
        if (exact.has(cand) && cand !== orig && !paired.has(cand)) { partner = cand; break; }
      }
      if (!partner) {
        const cands = (byUpper.get(`${m[1]}${negSfx}`) ?? [])
          .filter((c) => c !== orig && !paired.has(c));
        const stems = (byUpper.get(orig.toUpperCase()) ?? [])
          .filter((c) => !paired.has(c));
        if (cands.length === 1 && stems.length === 1) partner = cands[0];
      }
      if (partner) {
        paired.add(orig); paired.add(partner);
        out.push([orig, partner]);
        break;
      }
    }
  }
  return out;
}

export function diffPairNetNames(names: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const [a, b] of diffPairPairs(names)) { out.add(a); out.add(b); }
  return out;
}

/* Spatial grid nearest-neighbour (expanding ring search). */
class PointGrid<T extends { x: number; y: number }> {
  private cells = new Map<string, T[]>();
  private pts: T[];
  readonly count: number;
  constructor(private cellMm: number, pts: T[]) {
    this.pts = pts;
    this.count = pts.length;
    for (const p of pts) {
      const k = `${Math.floor(p.x / cellMm)},${Math.floor(p.y / cellMm)}`;
      const arr = this.cells.get(k);
      if (arr) arr.push(p); else this.cells.set(k, [p]);
    }
  }
  nearest(x: number, y: number, accept?: (p: T) => boolean): (T & { dist: number }) | null {
    if (!this.count) return null;
    let best: (T & { dist: number }) | null = null;
    const consider = (p: T) => {
      if (accept && !accept(p)) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.dist) best = { ...p, dist: d };
    };
    if (this.count <= 1024) {
      for (const p of this.pts) consider(p);
      return best;
    }
    const cx = Math.floor(x / this.cellMm);
    const cy = Math.floor(y / this.cellMm);
    for (let ring = 0; ring < 512; ring++) {
      if (ring > 32) { for (const p of this.pts) consider(p); break; }
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const arr = this.cells.get(`${cx + dx},${cy + dy}`);
          if (arr) for (const p of arr) consider(p);
        }
      }
      if (best && (best as { dist: number }).dist <= ring * this.cellMm) break;
    }
    return best;
  }
  inBox(minX: number, minY: number, maxX: number, maxY: number): T[] {
    const out: T[] = [];
    const x0 = Math.floor(minX / this.cellMm); const x1 = Math.floor(maxX / this.cellMm);
    const y0 = Math.floor(minY / this.cellMm); const y1 = Math.floor(maxY / this.cellMm);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > this.cells.size * 4 + 64) {
      return this.pts.filter((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = this.cells.get(`${cx},${cy}`);
        if (!arr) continue;
        for (const p of arr) {
          if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) out.push(p);
        }
      }
    }
    return out;
  }
}

function polyArea(pts: readonly IpcPoint2D[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}
function bboxOf(pts: readonly IpcPoint2D[]) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}
const sevRank: Record<EmcSeverity, number> = { severe: 0, warning: 1, info: 2 };

/** A layer-transition point: via, through-hole component pin, or
 *  mounting hole. Span indices are conductor-layer indices resolved
 *  through vendor aliases; null = span unknown (never guessed). */
type SpanKind = 'full' | 'fragment' | 'partial' | 'assumed' | 'unknown';
interface Transition {
  x: number; y: number; net: string;
  lo: number | null; hi: number | null;
  spanKind: SpanKind;
  kind: 'via' | 'th-pin' | 'mounting';
  refDes?: string; pin?: string;
  stepInstance?: string;
}

function spanIndices(
  from: string | undefined, to: string | undefined,
  layers: readonly string[], fallback?: string,
): { lo: number; hi: number; kind: SpanKind } | null {
  const span = resolveSpanLayers(from, to, layers, fallback);
  if (!span.layers?.length) return null;
  const idx = span.layers
    .map((l) => layers.indexOf(l)).filter((i) => i >= 0);
  if (!idx.length) return null;
  return { lo: Math.min(...idx), hi: Math.max(...idx), kind: span.kind };
}

function collectTransitions(
  g: IpcBoardGeometry, layers: readonly string[],
  removed: ReadonlySet<string> = new Set(),
): Transition[] {
  // What-if removed components: their pins neither transition nor
  // stitch (consistent with groundPads/connector handling). A TH
  // barrel is identified by the removed component's pad over it.
  const removedPadKeys = new Set<string>();
  const mountByRef = new Map(g.components.map((c) => [c.refDes, c.mountType]));
  for (const p of g.pads) {
    if (!p.net || !p.componentRef || !removed.has(p.componentRef)) continue;
    // Only a through-hole barrel pad kills the hole; an SMT pad of a
    // removed part sitting over an unrelated via does not.
    const isThPad = (p.fromLayer && p.toLayer && p.fromLayer !== p.toLayer)
      || /^(th|through)/i.test(mountByRef.get(p.componentRef) ?? '');
    if (isThPad) {
      removedPadKeys.add(`${p.x.toFixed(3)},${p.y.toFixed(3)},${p.net.toLowerCase()}`);
    }
  }
  const out: Transition[] = [];
  const byXyNet = new Map<string, Transition[]>();
  const add = (t: Transition) => {
    const key = `${t.x.toFixed(3)},${t.y.toFixed(3)},${t.net.toLowerCase()}`;
    const priors = byXyNet.get(key) ?? [];
    for (const p of priors) {
      const samePin = !p.refDes || !t.refDes
        || (p.refDes === t.refDes && p.pin === t.pin);
      const sameInstance = !p.stepInstance || !t.stepInstance
        || p.stepInstance === t.stepInstance;
      const identicalSpan = p.lo === t.lo && p.hi === t.hi;
      const weakSpan = ['fragment', 'assumed', 'unknown'].includes(p.spanKind)
        || ['fragment', 'assumed', 'unknown'].includes(t.spanKind);
      const holePadPair = (p.kind !== 'via') !== (t.kind !== 'via');
      // Stacked blind vias with distinct declared spans are distinct
      // transitions — never union them into a through via.
      if (samePin && sameInstance && (identicalSpan || weakSpan || holePadPair)) {
        // Same physical barrel (hole + TH pad, VIA fragments, ...):
        // union the known span, keep the most specific identity.
        if (p.lo !== null && t.lo !== null) {
          p.lo = Math.min(p.lo, t.lo); p.hi = Math.max(p.hi!, t.hi!);
        } else if (p.lo === null && t.lo !== null) { p.lo = t.lo; p.hi = t.hi; }
        if (p.kind === 'via' && t.kind !== 'via') {
          p.kind = t.kind; p.refDes = t.refDes; p.pin = t.pin;
        }
        return;
      }
    }
    priors.push(t);
    byXyNet.set(key, priors);
    out.push(t);
  };
  const platedHoles = g.holes.filter(
    (h) => h.net && !/non|npth|tooling/i.test(h.platingStatus)
      && !removedPadKeys.has(
        `${h.x.toFixed(3)},${h.y.toFixed(3)},${h.net.toLowerCase()}`));
  const holeByXyNet = new Map<string, (typeof platedHoles)[number]>();
  for (const h of platedHoles) {
    holeByXyNet.set(`${h.x.toFixed(3)},${h.y.toFixed(3)},${h.net.toLowerCase()}`, h);
    const span = spanIndices(h.fromLayer, h.toLayer, layers);
    add({
      x: h.x, y: h.y, net: h.net,
      lo: span?.lo ?? null, hi: span?.hi ?? null,
      spanKind: span?.kind ?? 'unknown',
      kind: /mount|mh\d|shield/i.test(h.name) ? 'mounting' : 'via',
      stepInstance: h.stepInstance,
    });
  }
  // VIA-usage pad fragments (Cadence/Xpedition: one pad per layer on
  // alias layers like d_1_28 / top_pads_1) union into one transition.
  const fragGroups = new Map<string, Transition>();
  for (const p of g.pads) {
    if (!p.net) continue;
    if (p.componentRef && removed.has(p.componentRef)) continue;
    const isViaPad = (p.padUsage ?? '').toUpperCase() === 'VIA';
    if (isViaPad) {
      const span = spanIndices(p.fromLayer, p.toLayer, layers, p.layerName);
      if (span?.kind !== 'fragment') {
        // Declared-span VIA pad: its own transition (stacked blind
        // vias at one XY must not union).
        add({
          x: p.x, y: p.y, net: p.net,
          lo: span?.lo ?? null, hi: span?.hi ?? null,
          spanKind: span?.kind ?? 'unknown', kind: 'via',
          stepInstance: p.stepInstance,
        });
        continue;
      }
      const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.net.toLowerCase()},${p.stepInstance ?? ''}`;
      const prev = fragGroups.get(key);
      if (prev) {
        if (prev.lo !== null && span) {
          prev.lo = Math.min(prev.lo, span.lo); prev.hi = Math.max(prev.hi!, span.hi);
        } else if (prev.lo === null && span) { prev.lo = span.lo; prev.hi = span.hi; }
      } else {
        fragGroups.set(key, {
          x: p.x, y: p.y, net: p.net,
          lo: span?.lo ?? null, hi: span?.hi ?? null,
          spanKind: 'fragment', kind: 'via', stepInstance: p.stepInstance,
        });
      }
      continue;
    }
    const declaredSpan = p.fromLayer && p.toLayer && p.fromLayer !== p.toLayer;
    const hole = holeByXyNet.get(
      `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.net.toLowerCase()}`);
    if (declaredSpan) {
      const span = spanIndices(p.fromLayer, p.toLayer, layers, p.layerName);
      add({
        x: p.x, y: p.y, net: p.net,
        lo: span?.lo ?? null, hi: span?.hi ?? null,
        spanKind: span?.kind ?? 'unknown',
        kind: p.componentRef ? 'th-pin' : 'via',
        refDes: p.componentRef, pin: p.pin, stepInstance: p.stepInstance,
      });
    } else if (p.componentRef && hole) {
      // Through-hole component pin / mounting pad over a plated hole.
      const span = spanIndices(hole.fromLayer, hole.toLayer, layers);
      add({
        x: p.x, y: p.y, net: p.net,
        lo: span?.lo ?? null, hi: span?.hi ?? null,
        spanKind: span?.kind ?? 'unknown',
        kind: /mount|mh|shield/i.test(p.pin ?? '') ? 'mounting' : 'th-pin',
        refDes: p.componentRef, pin: p.pin, stepInstance: p.stepInstance,
      });
    }
  }
  for (const t of fragGroups.values()) add(t);
  return out;
}

interface RefPour {
  layerIdx: number; layerName: string; net: string;
  points: IpcPoint2D[]; area: number;
  bb: ReturnType<typeof bboxOf>;
}
interface RefHit {
  layerIdx: number; layerName: string; net: string;
  spatial: boolean; dielectricMm: number | null;
}

export function runEmcStitchingAudit(
  geometry: IpcBoardGeometry | null,
  stackup: IpcStackupData | null,
  options: EmcOptions = {},
): EmcAuditResult {
  const thresholds: EmcThresholds = { ...EMC_DEFAULT_THRESHOLDS, ...options.thresholds };
  for (const k of Object.keys(thresholds) as Array<keyof EmcThresholds>) {
    if (!Number.isFinite(thresholds[k]) || thresholds[k] <= 0) {
      thresholds[k] = EMC_DEFAULT_THRESHOLDS[k];
    }
  }
  thresholds.stitchSevereMm = Math.max(thresholds.stitchSevereMm, thresholds.stitchWarnMm);
  thresholds.highSpeedSevereMm = Math.max(thresholds.highSpeedSevereMm, thresholds.highSpeedWarnMm);
  thresholds.edgeGapSevereMm = Math.max(thresholds.edgeGapSevereMm, thresholds.edgeGapWarnMm);
  thresholds.connectorSevereMm = Math.max(thresholds.connectorSevereMm, thresholds.connectorWarnMm);
  const tagSet = (xs?: readonly string[]) =>
    new Set((xs ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean));
  const tags: EmcNetTags = {
    highSpeed: tagSet(options.highSpeedNets),
    ground: tagSet(options.groundNets),
    power: tagSet(options.powerNets),
    signal: tagSet(options.signalNets),
  };
  const removed = options.removedRefDes ?? new Set<string>();
  const maxFindings = Number.isFinite(options.maxFindings)
    ? Math.min(5000, Math.max(1, Math.floor(options.maxFindings!))) : 500;
  const findings: EmcFinding[] = [];
  const caveats = [
    'Heuristic audit only — not an EMC compliance verdict or field simulation.',
    'Net classes are name/tag based; verify ground/power/high-speed assignments.',
    'Suggested stitch locations are search areas avoiding known pads/holes/components/cutouts/trace copper where possible — keepouts and antipad rules are not modelled.',
    'Reference nets are resolved spatially at each via on qualifying plane layers (no dominant-pour fallback); endpoint reference domains must each be stitched.',
    'Stitch candidates must match each endpoint reference ground net and tie the reference layer(s) when known; unknown span/reference lowers confidence.',
    'Dielectric thickness weights reference strength when the stackup declares it; adjacency alone is binary otherwise.',
  ];
  const byCategory = Object.fromEntries(
    EMC_CATEGORIES.map((c) => [c, 0])) as Record<EmcCategory, number>;
  const result: EmcAuditResult = {
    findings, score: 100,
    counts: { info: 0, warning: 0, severe: 0 },
    byCategory,
    stats: {
      signalVias: 0, groundVias: 0, highSpeedVias: 0, powerVias: 0, thPins: 0,
      groundIslands: 0, isolatedIslands: 0,
      edgeSamples: 0, connectors: 0,
      truncated: false, whatIf: removed.size > 0 || (options.jumpers?.length ?? 0) > 0,
      totalFindings: 0, shownFindings: 0,
    },
    caveats, thresholds,
  };
  if (!geometry) { caveats.push('No parsed IPC geometry — load an IPC-2581 board.'); return result; }
  const g = geometry;
  const layers = g.conductorLayers;
  const clsCache = new Map<string, EmcNetClass>();
  const cls = (net: string): EmcNetClass => {
    let c = clsCache.get(net);
    if (!c) { c = classifyEmcNet(net, tags); clsCache.set(net, c); }
    return c;
  };
  const allNets = new Set<string>();
  for (const t of g.traces) if (t.net) allNets.add(t.net);
  for (const p of g.pads) if (p.net) allNets.add(p.net);
  for (const h of g.holes) if (h.net) allNets.add(h.net);
  const pairs = diffPairPairs(allNets);
  const diffNets = new Set<string>();
  for (const [a, b] of pairs) { diffNets.add(a); diffNets.add(b); }
  const isHighSpeed = (net: string) =>
    cls(net) === 'high-speed' || (diffNets.has(net) && cls(net) === 'signal');

  /* Reference pours (ground/power solids) + antipad hole rings. */
  const refPoursByLayer = new Map<number, RefPour[]>();
  interface HoleRing { net: string; points: IpcPoint2D[]; bb: ReturnType<typeof bboxOf>; area: number; stepInstance?: string }
  const holeRingsByLayer = new Map<number, HoleRing[]>();
  const seenHoleRings = new Set<string>();
  const layerIndexOf = (name: string): number => {
    const exact = layers.indexOf(name);
    if (exact >= 0) return exact;
    const span = spanIndices(name, name, layers);
    return span && span.lo === span.hi ? span.lo : -1;
  };
  for (const poly of g.polygons ?? []) {
    if (poly.points.length < 3) continue;
    const idx = layerIndexOf(poly.layerName);
    if (idx < 0) continue;
    if (poly.isHole) {
      const bb = bboxOf(poly.points);
      const area = polyArea(poly.points);
      // Dedupe duplicate/step-variant rings (perforation double-count).
      const key = `${idx}|${poly.net.toLowerCase()}|${bb.minX.toFixed(2)},${bb.minY.toFixed(2)},${bb.maxX.toFixed(2)},${bb.maxY.toFixed(2)}|${area.toFixed(2)}`;
      if (seenHoleRings.has(key)) continue;
      seenHoleRings.add(key);
      const arr = holeRingsByLayer.get(idx) ?? [];
      arr.push({ net: poly.net, points: poly.points, bb, area, stepInstance: poly.stepInstance });
      holeRingsByLayer.set(idx, arr);
    } else if (poly.net && (cls(poly.net) === 'ground' || cls(poly.net) === 'power')) {
      const arr = refPoursByLayer.get(idx) ?? [];
      arr.push({
        layerIdx: idx, layerName: layers[idx], net: poly.net,
        points: poly.points, area: polyArea(poly.points), bb: bboxOf(poly.points),
      });
      refPoursByLayer.set(idx, arr);
    }
  }
  // Plane gating: a signal layer with small ground-fill fragments is
  // not a reference plane. Require declared plane function, or
  // ground/power pours covering a meaningful board fraction, or a
  // plane-named layer with substantial pours.
  const declaredLayerKind = (idx: number): 'plane' | 'signal' | null => {
    const fn = normalizeLayerFunction(
      stackup?.layersByName[layers[idx]]?.materialType);
    if (['PLANE', 'POWER', 'GROUND', 'POWERPLANE', 'GROUNDPLANE', 'GND'].includes(fn)) {
      return 'plane';
    }
    if (fn === 'SIGNAL' || fn === 'MIXED') return 'signal';
    return null;
  };
  {
    const b = g.boardBoundsMm;
    const boardArea = b ? Math.max(1, (b.maxX - b.minX) * (b.maxY - b.minY)) : 10000;
    for (const [idx, pours] of [...refPoursByLayer]) {
      const total = pours.reduce((sum, x) => sum + x.area, 0);
      const declared = declaredLayerKind(idx);
      const planeName = /(gnd|ground|pwr|power|vcc|vdd|plane)/i.test(layers[idx]);
      // Explicit SIGNAL/MIXED declaration vetoes area/name inference.
      const qualifies = declared === 'plane'
        || (declared === null && (total >= boardArea * 0.15
          || (planeName && total >= boardArea * 0.05)));
      if (!qualifies) refPoursByLayer.delete(idx);
    }
  }
  const refPourGridByLayer = new Map<number, PointGrid<RefPour & { x: number; y: number }>>();
  const bigRefPoursByLayer = new Map<number, RefPour[]>();
  for (const [idx, pours] of refPoursByLayer) {
    const small = pours.filter(
      (x) => x.bb.maxX - x.bb.minX <= 40 && x.bb.maxY - x.bb.minY <= 40);
    bigRefPoursByLayer.set(idx, pours.filter((x) => !small.includes(x)));
    refPourGridByLayer.set(idx, new PointGrid(10, small.map((x) => ({
      ...x, x: (x.bb.minX + x.bb.maxX) / 2, y: (x.bb.minY + x.bb.maxY) / 2,
    }))));
  }
  // Hole rings spatially indexed by center (big rings scanned).
  const holeRingGridByLayer = new Map<number, PointGrid<HoleRing & { x: number; y: number }>>();
  const bigHoleRingsByLayer = new Map<number, HoleRing[]>();
  for (const [idx, rings] of holeRingsByLayer) {
    const small = rings.filter((h) => h.bb.maxX - h.bb.minX <= 10 && h.bb.maxY - h.bb.minY <= 10);
    bigHoleRingsByLayer.set(idx, rings.filter((h) => !small.includes(h)));
    holeRingGridByLayer.set(idx, new PointGrid(5, small.map((h) => ({
      ...h, x: (h.bb.minX + h.bb.maxX) / 2, y: (h.bb.minY + h.bb.maxY) / 2,
    }))));
  }
  const inHoleRing = (
    idx: number, x: number, y: number, pourNet?: string,
  ): boolean => {
    const scoped = (h: HoleRing) => !pourNet || !h.net
      || h.net.toLowerCase() === pourNet.toLowerCase();
    const grid = holeRingGridByLayer.get(idx);
    const candidates = [
      ...(grid ? grid.inBox(x - 5, y - 5, x + 5, y + 5) : []),
      ...(bigHoleRingsByLayer.get(idx) ?? []),
    ];
    for (const h of candidates) {
      if (!scoped(h)) continue;
      if (x >= h.bb.minX && x <= h.bb.maxX && y >= h.bb.minY && y <= h.bb.maxY
        && pointInRing(x, y, h.points)) return true;
    }
    return false;
  };
  /* Dielectric thickness between adjacent conductors from stackup. */
  const stackupPos = new Map<string, number>();
  stackup?.orderedLayers?.forEach((e, i) => stackupPos.set(e.layerName.toLowerCase(), i));
  const conductorLower = new Set(layers.map((l) => l.toLowerCase()));
  const dielectricBetween = (a: number, b: number): number | null => {
    if (!stackup?.orderedLayers?.length) return null;
    const pa = stackupPos.get(layers[a]?.toLowerCase() ?? '');
    const pb = stackupPos.get(layers[b]?.toLowerCase() ?? '');
    if (pa === undefined || pb === undefined) return null;
    let sum = 0; let seen = false;
    for (let i = Math.min(pa, pb) + 1; i < Math.max(pa, pb); i++) {
      const e = stackup.orderedLayers[i];
      if (conductorLower.has(e.layerName.toLowerCase())) continue;
      if (e.thicknessMm !== null && e.thicknessMm > 0) { sum += e.thicknessMm; seen = true; }
    }
    return seen ? sum : null;
  };
  const referenceAt = (idx: number, x: number, y: number): RefHit | null => {
    const pours = refPoursByLayer.get(idx);
    if (!pours?.length) return null;
    // Spatial only: no dominant-pour fallback (a via over a void or
    // outside every pour has unknown reference, not the biggest net).
    // A point inside the pour's own antipad ring still references
    // that pour; other nets' rings never negate it.
    let spatial: RefPour | null = null;
    const grid = refPourGridByLayer.get(idx);
    const candidates = [
      ...(grid ? grid.inBox(x - 20, y - 20, x + 20, y + 20) : []),
      ...(bigRefPoursByLayer.get(idx) ?? []),
    ];
    for (const p of candidates) {
      if (x >= p.bb.minX && x <= p.bb.maxX && y >= p.bb.minY && y <= p.bb.maxY
        && pointInRing(x, y, p.points)) {
        if (!spatial || p.area < spatial.area) spatial = p;
      }
    }
    if (!spatial) return null;
    return {
      layerIdx: idx, layerName: spatial.layerName, net: spatial.net,
      spatial: true, dielectricMm: null,
    };
  };
  /** Adjacent reference hits for a conductor layer index at (x,y). */
  const adjacentRefs = (idx: number | null, x: number, y: number): RefHit[] => {
    if (idx === null) return [];
    // Endpoint on an inner plane layer references that plane; outer
    // coplanar fill does not replace adjacent inner references.
    if (idx > 0 && idx < layers.length - 1) {
      const declared = declaredLayerKind(idx);
      const declaredPlane = declared === 'plane'
        || (declared === null
          && /(gnd|ground|pwr|power|vcc|vdd|plane)/i.test(layers[idx]));
      if (declaredPlane) {
        const own = referenceAt(idx, x, y);
        if (own) return [own];
      }
    }
    const out: RefHit[] = [];
    for (const j of [idx - 1, idx + 1]) {
      if (j < 0 || j >= layers.length) continue;
      const hit = referenceAt(j, x, y);
      if (hit) out.push({ ...hit, dielectricMm: dielectricBetween(idx, j) });
    }
    return out;
  };
  const refsForTransition = (t: Transition): {
    from: RefHit[]; to: RefHit[]; all: RefHit[]; endpoint: RefHit[]; inSpan: RefHit[];
  } => {
    const from = adjacentRefs(t.lo, t.x, t.y);
    const to = t.hi !== null && t.hi !== t.lo ? adjacentRefs(t.hi, t.x, t.y) : from;
    const seen = new Set<string>();
    const all: RefHit[] = [];
    // A through via also passes inner reference planes inside its
    // span (e.g. pwr_19 on a 28-layer board): those are return
    // domains too, not only the endpoint-adjacent layers.
    const inSpan: RefHit[] = [];
    if (t.lo !== null && t.hi !== null && t.hi - t.lo > 1) {
      for (const idx of refPoursByLayer.keys()) {
        if (idx <= t.lo || idx >= t.hi) continue;
        const hit = referenceAt(idx, t.x, t.y);
        if (hit) inSpan.push(hit);
      }
    }
    const endpoint: RefHit[] = [];
    for (const h of [...from, ...to]) {
      const k = `${h.layerIdx}|${h.net.toLowerCase()}`;
      if (!seen.has(k)) { seen.add(k); endpoint.push(h); all.push(h); }
    }
    for (const h of inSpan) {
      const k = `${h.layerIdx}|${h.net.toLowerCase()}`;
      if (!seen.has(k)) { seen.add(k); all.push(h); }
    }
    return { from, to, all, endpoint, inSpan };
  };
  const pickReference = (refs: RefHit[]): RefHit | null => {
    if (!refs.length) return null;
    return [...refs].sort((a, b) =>
      (cls(a.net) === 'ground' ? 0 : 1) - (cls(b.net) === 'ground' ? 0 : 1)
      || (a.dielectricMm ?? 9) - (b.dielectricMm ?? 9))[0];
  };

  /* Suggested stitch search (lazy: only for findings that survive
   * the cap, so a board with thousands of findings does not pay the
   * candidate search for findings nobody will see). Obstacles,
   * component boxes and trace segments are spatially indexed. */
  interface Obstacle { x: number; y: number; r: number }
  const obstacles: Obstacle[] = [
    ...g.pads.map((p) => ({ x: p.x, y: p.y, r: Math.max(p.widthMm, p.heightMm) / 2 + 0.35 })),
    ...g.holes.map((h) => ({ x: h.x, y: h.y, r: (h.padDiameterMm || h.diameterMm) / 2 + 0.35 })),
  ];
  const obstacleGrid = new PointGrid(5, obstacles.filter((o) => o.r <= 2.5));
  const bigObstacles = obstacles.filter((o) => o.r > 2.5);
  const pkgByName = new Map(g.packages.map((p) => [p.name, p]));
  interface CompBox { cx: number; cy: number; ex: number; ey: number }
  const compBoxes: CompBox[] = [];
  for (const c of g.components) {
    if (removed.has(c.refDes)) continue;
    const bb = pkgByName.get(c.packageRef)?.outlineBoundsMm;
    if (!bb) continue;
    const hw = (bb.maxX - bb.minX) / 2; const hh = (bb.maxY - bb.minY) / 2;
    const th = ((c.rotationDeg ?? 0) * Math.PI) / 180;
    compBoxes.push({
      cx: c.x, cy: c.y,
      ex: Math.abs(Math.cos(th)) * hw + Math.abs(Math.sin(th)) * hh,
      ey: Math.abs(Math.sin(th)) * hw + Math.abs(Math.cos(th)) * hh,
    });
  }
  const compGrid = new PointGrid(20, compBoxes
    .filter((b) => b.ex <= 20 && b.ey <= 20)
    .map((b) => ({ x: b.cx, y: b.cy, box: b })));
  const bigCompBoxes = compBoxes.filter((b) => b.ex > 20 || b.ey > 20);
  interface TraceSeg { x1: number; y1: number; x2: number; y2: number; r: number; x: number; y: number }
  const traceSegs: TraceSeg[] = g.traces.map((t) => ({
    x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2,
    r: t.widthMm / 2 + 0.3, x: (t.x1 + t.x2) / 2, y: (t.y1 + t.y2) / 2,
  }));
  // Sample every segment into the grid so long traces are indexed
  // too (a per-candidate scan of all long traces is quadratic).
  const traceSamples: Array<{ x: number; y: number; seg: TraceSeg }> = [];
  for (const seg of traceSegs) {
    const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
    const n = Math.max(1, Math.ceil(len / 4));
    for (let i = 0; i <= n; i++) {
      traceSamples.push({
        x: seg.x1 + ((seg.x2 - seg.x1) * i) / n,
        y: seg.y1 + ((seg.y2 - seg.y1) * i) / n,
        seg,
      });
    }
  }
  const traceGrid = new PointGrid(5, traceSamples);
  const segDist = (px: number, py: number, s: TraceSeg): number => {
    const dx = s.x2 - s.x1; const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / len2)) : 0;
    return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
  };
  const allPours = (g.polygons ?? [])
    .filter((p) => !p.isHole && p.net && p.points.length >= 3)
    .map((p) => ({ net: p.net, points: p.points, bb: bboxOf(p.points) }));
  const smallPours = allPours.filter(
    (p) => p.bb.maxX - p.bb.minX <= 20 && p.bb.maxY - p.bb.minY <= 20);
  const bigPours = allPours.filter((p) => !smallPours.includes(p));
  const pourGrid = new PointGrid(10, smallPours.map((p) => ({
    x: (p.bb.minX + p.bb.maxX) / 2, y: (p.bb.minY + p.bb.maxY) / 2, pour: p,
  })));
  const suggestStitch = (
    x: number, y: number, insideRing?: IpcPoint2D[], refNet?: string,
  ): { xMm: number; yMm: number } | null => {
    const b = g.boardBoundsMm;
    // Avoid pours that are not the reference net (wrong-domain
    // ground pours included); reference pour itself is fine.
    const nearbyPours = [
      ...pourGrid.inBox(x - 15.5, y - 15.5, x + 15.5, y + 15.5).map((e) => e.pour),
      ...bigPours,
    ].filter((p) =>
      (!refNet ? cls(p.net) !== 'ground'
        : p.net.toLowerCase() !== refNet.toLowerCase())
      && p.bb.maxX >= x - 5.5 && p.bb.minX <= x + 5.5
      && p.bb.maxY >= y - 5.5 && p.bb.minY <= y + 5.5);
    const clear = (cx: number, cy: number, strict: boolean): boolean => {
      if (b && (cx < b.minX + 0.4 || cx > b.maxX - 0.4
        || cy < b.minY + 0.4 || cy > b.maxY - 0.4)) return false;
      if (g.profileOutline.length >= 3 && !pointInRing(cx, cy, g.profileOutline)) return false;
      for (const cut of g.profileCutouts ?? []) {
        if (cut.length >= 3 && pointInRing(cx, cy, cut)) return false;
      }
      if (insideRing && !pointInRing(cx, cy, insideRing)) return false;
      for (const o of obstacleGrid.inBox(cx - 2.5, cy - 2.5, cx + 2.5, cy + 2.5)) {
        if (Math.hypot(cx - o.x, cy - o.y) < o.r) return false;
      }
      for (const o of bigObstacles) {
        if (Math.hypot(cx - o.x, cy - o.y) < o.r) return false;
      }
      for (const e of compGrid.inBox(cx - 20, cy - 20, cx + 20, cy + 20)) {
        if (Math.abs(cx - e.box.cx) <= e.box.ex && Math.abs(cy - e.box.cy) <= e.box.ey) return false;
      }
      for (const box of bigCompBoxes) {
        if (Math.abs(cx - box.cx) <= box.ex && Math.abs(cy - box.cy) <= box.ey) return false;
      }
      if (strict) {
        const checked = new Set<TraceSeg>();
        for (const s of traceGrid.inBox(cx - 5, cy - 5, cx + 5, cy + 5)) {
          if (checked.has(s.seg)) continue;
          checked.add(s.seg);
          if (segDist(cx, cy, s.seg) < s.seg.r) return false;
        }
        for (const p of nearbyPours) {
          if (cx >= p.bb.minX && cx <= p.bb.maxX && cy >= p.bb.minY && cy <= p.bb.maxY
            && pointInRing(cx, cy, p.points)) return false;
        }
      }
      return true;
    };
    for (const r of [0.8, 1.2, 1.6, 2.2, 3.0, 4.0, 5.0]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const cx = x + Math.cos(a) * r; const cy = y + Math.sin(a) * r;
        if (clear(cx, cy, true)) return { xMm: cx, yMm: cy };
      }
    }
    // No clear candidate: no suggestion rather than an unchecked
    // point that may sit in a cutout/component/wrong pour.
    return null;
  };
  const pendingSuggest = new Map<string, { x: number; y: number; ring?: IpcPoint2D[]; refNet?: string }>();
  let fid = 0;
  const push = (
    f: Omit<EmcFinding, 'id'>, suggest?: { x: number; y: number; ring?: IpcPoint2D[]; refNet?: string },
  ): EmcFinding => {
    const finding: EmcFinding = { ...f, id: `emc-${fid++}` };
    findings.push(finding);
    if (suggest) pendingSuggest.set(finding.id, suggest);
    return finding;
  };

  const transitions = collectTransitions(g, layers, removed);
  const groundTransitions = transitions.filter((t) => cls(t.net) === 'ground');
  result.stats.groundVias = groundTransitions.length;
  result.stats.thPins = transitions.filter((t) => t.kind === 'th-pin').length;
  interface StitchPoint {
    x: number; y: number; net: string; netLower: string;
    lo: number | null; hi: number | null; jumper?: boolean;
    spanKind: SpanKind;
  }
  const jumperStitches: StitchPoint[] = (options.jumpers ?? [])
    .filter((j) => cls(j.netName) === 'ground')
    .map((j) => ({
      x: j.xMm, y: j.yMm, net: j.netName, netLower: j.netName.toLowerCase(),
      lo: null, hi: null, jumper: true, spanKind: 'unknown' as SpanKind,
    }));
  const stitchPoints: StitchPoint[] = [
    ...groundTransitions.map((t) => ({
      x: t.x, y: t.y, net: t.net, netLower: t.net.toLowerCase(),
      lo: t.lo, hi: t.hi, spanKind: t.spanKind,
    })),
    ...jumperStitches,
  ];
  const stitchGrid = new PointGrid(2.54, stitchPoints);
  // Partitioned by net: wrong-domain candidates never enter the
  // nearest search (accept-filter rejection was quadratic).
  const stitchGridByNet = new Map<string, PointGrid<StitchPoint>>();
  {
    const byNet = new Map<string, StitchPoint[]>();
    for (const pt of stitchPoints) {
      const arr = byNet.get(pt.netLower) ?? [];
      arr.push(pt); byNet.set(pt.netLower, arr);
    }
    for (const [net, pts] of byNet) stitchGridByNet.set(net, new PointGrid(2.54, pts));
  }
  if (!groundTransitions.length) {
    caveats.push('No ground vias/pins identified — stitch distances are unbounded.');
  }
  const stitchTieCache = new Map<StitchPoint, Map<number, boolean>>();
  const stitchTiesLayer = (pt: StitchPoint, layerIdx: number, net: string): boolean => {
    let perLayer = stitchTieCache.get(pt);
    if (!perLayer) { perLayer = new Map(); stitchTieCache.set(pt, perLayer); }
    let tied = perLayer.get(layerIdx);
    if (tied === undefined) {
      const hit = referenceAt(layerIdx, pt.x, pt.y);
      tied = Boolean(hit && hit.net.toLowerCase() === net
        && !inHoleRing(layerIdx, pt.x, pt.y, net));
      perLayer.set(layerIdx, tied);
    }
    return tied;
  };
  const nearestStitch = (
    x: number, y: number, groundRefs: RefHit[], reqLo: number | null, reqHi: number | null,
  ) => {
    const accept = (pt: StitchPoint) => {
      // Candidate must tie every ground-reference layer (touch the
      // single reference, or span between both references). It need
      // not reach the signal endpoints.
      if (reqLo !== null && reqHi !== null && pt.lo !== null && pt.hi !== null
        && pt.spanKind !== 'assumed' && pt.spanKind !== 'unknown') {
        if (pt.lo > reqLo || pt.hi < reqHi) return false;
      }
      return true;
    };
    if (!groundRefs.length) return stitchGrid.nearest(x, y, accept);
    // Every endpoint domain needs its own stitch: distance is the
    // worst (max) per-domain nearest, never one domain covering
    // another. Span requirement is per-domain reference layers.
    let worst: (StitchPoint & { dist: number }) | null = null;
    const byNet = new Map<string, RefHit[]>();
    for (const r of groundRefs) {
      const arr = byNet.get(r.net.toLowerCase()) ?? [];
      arr.push(r); byNet.set(r.net.toLowerCase(), arr);
    }
    for (const [net, refs] of byNet) {
      const grid = stitchGridByNet.get(net);
      if (!grid) return null;
      const lo = Math.min(...refs.map((r) => r.layerIdx));
      const hi = Math.max(...refs.map((r) => r.layerIdx));
      const near = grid.nearest(x, y, (pt) => {
        if (pt.lo !== null && pt.hi !== null
          && pt.spanKind !== 'assumed' && pt.spanKind !== 'unknown') {
          if (pt.lo > lo || pt.hi < hi) return false;
        }
        // The stitch barrel must actually land in this domain's
        // pour on each reference layer (split-plane region check).
        if (!pt.jumper) {
          for (const ref of refs) {
            if (!stitchTiesLayer(pt, ref.layerIdx, net)) return false;
          }
        }
        return true;
      });
      if (!near) return null;
      if (!worst || near.dist > worst.dist) worst = near;
    }
    return worst;
  };

  /* 1+2. Signal/power transition stitching + reference transitions. */
  interface ViaStitchInfo { x: number; y: number; dist: number }
  const stitchInfoByNet = new Map<string, ViaStitchInfo[]>();
  for (const t of transitions) {
    const c = cls(t.net);
    if (c === 'ground') continue;
    const hs = isHighSpeed(t.net);
    if (c === 'power') result.stats.powerVias = (result.stats.powerVias ?? 0) + 1;
    else {
      result.stats.signalVias++;
      if (hs) result.stats.highSpeedVias++;
    }
    const refs = refsForTransition(t);
    // Return domain = endpoint references; in-span planes only when
    // endpoints have no ground reference (stripline-style spans).
    const endpointGround = refs.endpoint.filter((r) => cls(r.net) === 'ground');
    const groundRefs = endpointGround.length
      ? endpointGround
      : refs.inSpan.filter((r) => cls(r.net) === 'ground');
    const refPick = pickReference(refs.endpoint.length ? refs.endpoint : refs.all);
    const reqLo = groundRefs.length
      ? Math.min(...groundRefs.map((r) => r.layerIdx)) : null;
    const reqHi = groundRefs.length
      ? Math.max(...groundRefs.map((r) => r.layerIdx)) : null;
    const near = nearestStitch(t.x, t.y, groundRefs, reqLo, reqHi);
    const dist = near?.dist ?? Infinity;
    if (c !== 'power') {
      const arr = stitchInfoByNet.get(t.net) ?? [];
      arr.push({ x: t.x, y: t.y, dist });
      stitchInfoByNet.set(t.net, arr);
    }
    const spatialKnown = groundRefs.length > 0;
    const chosenSpanKnown = near !== null && !near.jumper
      && (near.spanKind === 'full' || near.spanKind === 'fragment');
    const signalSpanKnown = t.spanKind === 'full' || t.spanKind === 'fragment';
    const weakDielectric = refPick?.dielectricMm !== null
      && refPick?.dielectricMm !== undefined && refPick.dielectricMm > 0.4;
    if (c !== 'power') {
      const warn = hs ? thresholds.highSpeedWarnMm : thresholds.stitchWarnMm;
      const severe = hs ? thresholds.highSpeedSevereMm : thresholds.stitchSevereMm;
      if (dist > warn) {
        const domain = groundRefs.length
          ? [...new Set(groundRefs.map((r) => r.net))].join('/') : 'ground';
        push({
          category: 'via-stitch',
          severity: dist > severe ? 'severe' : 'warning',
          netName: t.net, netClass: hs ? 'high-speed' : c,
          layerName: t.lo !== null ? layers[t.lo] : null,
          referenceLayerName: refPick?.layerName ?? null,
          referenceNetName: refPick?.net ?? null,
          xMm: t.x, yMm: t.y,
          measuredMm: Number.isFinite(dist) ? dist : null, limitMm: warn,
          detourMm: Number.isFinite(dist) ? 2 * dist : 0,
          risk: Math.min(100, Math.round((dist / severe) * (hs ? 70 : 50))
            + (weakDielectric ? 10 : 0)),
          confidence: near && groundRefs.length && spatialKnown && chosenSpanKnown
            && signalSpanKnown ? 'high' : near ? 'medium' : 'low',
          evidence: near
            ? `Nearest ${domain} stitch ${near.jumper ? '(what-if jumper) ' : ''}${dist.toFixed(2)} mm away (limit ${warn} mm${hs ? ', high-speed' : ''})${spatialKnown && chosenSpanKnown && signalSpanKnown ? '' : '; reference/span not fully known'}${weakDielectric ? `; reference across ${refPick!.dielectricMm!.toFixed(2)} mm dielectric (weak return)` : ''}.`
            : `No ${domain} stitch spanning the reference layers.`,
          suggestion: 'Add a ground stitch via beside this transition, tied to the reference plane(s).',
          refDes: t.refDes,
        }, { x: t.x, y: t.y, refNet: groundRefs[0]?.net });
      }
    }
    const fromNets = new Set(refs.from.map((r) => r.net.toLowerCase()));
    const toNets = new Set(refs.to.map((r) => r.net.toLowerCase()));
    if (t.lo !== null && t.hi !== null && t.lo !== t.hi
      && (t.spanKind === 'full' || t.spanKind === 'fragment')
      && fromNets.size && toNets.size
      && ![...fromNets].some((n) => toNets.has(n))) {
      push({
        category: 'reference-transition',
        severity: hs ? 'severe' : 'warning',
        netName: t.net, netClass: hs ? 'high-speed' : c,
        layerName: layers[t.hi],
        referenceLayerName: refPick?.layerName ?? null,
        referenceNetName: refPick?.net ?? null,
        xMm: t.x, yMm: t.y, measuredMm: null, limitMm: null,
        detourMm: near ? 2 * near.dist : 0,
        risk: hs ? 80 : 55,
        confidence: t.spanKind === 'full' ? 'high' : 'medium',
        evidence: `Reference changes ${[...new Set(refs.from.map((r) => r.net))].join('/')} → ${[...new Set(refs.to.map((r) => r.net))].join('/')} across this ${t.kind} (${layers[t.lo]} → ${layers[t.hi]}); return current must find a decoupling/stitch path.`,
        suggestion: 'Add a nearby ground stitch via and/or local decoupling between the two reference nets.',
        refDes: t.refDes,
      }, { x: t.x, y: t.y });
    }
  }

  /* Diff-pair stitch asymmetry: ground return much closer to one leg. */
  for (const [netA, netB] of pairs) {
    const aVias = stitchInfoByNet.get(netA) ?? [];
    const bVias = [...(stitchInfoByNet.get(netB) ?? [])];
    for (const a of aVias) {
      let bestIdx = -1; let bestD = Infinity;
      bVias.forEach((b, i) => {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      });
      if (bestIdx < 0 || bestD > 5) continue;
      const b = bVias[bestIdx];
      if (!Number.isFinite(a.dist) || !Number.isFinite(b.dist)) continue;
      const asym = Math.abs(a.dist - b.dist);
      if (asym <= thresholds.highSpeedWarnMm
        || Math.max(a.dist, b.dist) <= thresholds.highSpeedWarnMm) {
        // Well-matched pair consumes its partner; a merely
        // unflagged asymmetry does not steal another leg's partner.
        if (Math.max(a.dist, b.dist) <= thresholds.highSpeedWarnMm) {
          bVias.splice(bestIdx, 1);
        }
        continue;
      }
      bVias.splice(bestIdx, 1);
      push({
        category: 'diff-pair', severity: asym > thresholds.highSpeedSevereMm ? 'severe' : 'warning',
        netName: netA, netClass: 'high-speed', layerName: null,
        xMm: (a.x + b.x) / 2, yMm: (a.y + b.y) / 2,
        measuredMm: asym, limitMm: thresholds.highSpeedWarnMm,
        detourMm: asym, risk: Math.min(100, 40 + Math.round(asym * 15)),
        confidence: 'medium',
        evidence: `Diff pair ${netA}/${netB}: nearest ground stitch ${a.dist.toFixed(2)} mm from one leg vs ${b.dist.toFixed(2)} mm from the other — asymmetric return.`,
        suggestion: 'Place a ground stitch via symmetrically beside the pair transition.',
      }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }

  /* 3. Plane-split crossings — shared signals engine. */
  const priorityNetIds = new Set<string>();
  for (const net of diffNets) priorityNetIds.add(`net/${net}`);
  for (const net of allNets) if (isHighSpeed(net)) priorityNetIds.add(`net/${net}`);
  const splitResult = detectPlaneSplitCrossingsDetailed(
    g, stackup, priorityNetIds,
    (net) => {
      const c = cls(net);
      return c === 'ground' || c === 'power' ? c : null;
    });
  if (splitResult.truncated) {
    result.stats.planeSplitTruncated = true;
    result.stats.truncated = true;
    caveats.push('Plane-split crossings hit the detector cap (80) — counts/score may understate plane-split findings.');
  }
  // Stripline: both reference sides split at one XY is one crossing.
  const seenCrossings = new Set<string>();
  const crossings = splitResult.crossings.filter((c) => {
    const key = `${c.netName.toLowerCase()}|${Math.round(c.xMm * 2)},${Math.round(c.yMm * 2)}`;
    if (seenCrossings.has(key)) return false;
    seenCrossings.add(key);
    return true;
  });
  for (const c of crossings) {
    const nc: EmcNetClass = isHighSpeed(c.netName) ? 'high-speed' : cls(c.netName);
    const refIdx = layerIndexOf(c.refPlaneLayer);
    const refHit = refIdx >= 0 ? referenceAt(refIdx, c.xMm, c.yMm) : null;
    push({
      category: 'plane-split',
      severity: nc === 'high-speed' ? 'severe' : 'warning',
      netName: c.netName, netClass: nc, layerName: c.signalLayer,
      referenceLayerName: c.refPlaneLayer,
      referenceNetName: refHit?.net ?? null,
      xMm: c.xMm, yMm: c.yMm, measuredMm: null, limitMm: null,
      detourMm: 0, risk: nc === 'high-speed' ? 85 : 60, confidence: 'medium',
      evidence: `Trace crosses ${c.reason === 'cutout-void' ? 'a cutout void' : 'a plane split'} in reference ${c.refPlaneLayer}.`,
      suggestion: 'Reroute over continuous reference copper or bridge the split with stitching/decoupling.',
    });
  }

  /* 4. Ground islands: isolated or single-tie pours. Touching
   * same-net same-layer fragments union first; ties must be the
   * pour's own net (wrong-domain vias do not tie it); what-if
   * jumpers landing in the pour count. Tie count caps at 2. */
  const groundPads = g.pads.filter(
    (p) => cls(p.net) === 'ground' && !(p.componentRef && removed.has(p.componentRef)));
  const groundPadGrid = new PointGrid(5, groundPads.map((p) => ({
    x: p.x, y: p.y, net: p.net, layerIdx: layerIndexOf(p.layerName),
  })));
  const groundTransGrid = new PointGrid(5, groundTransitions);
  {
    interface IslandPoly {
      net: string; layerName: string; layerIdx: number;
      points: IpcPoint2D[]; area: number; bb: ReturnType<typeof bboxOf>;
    }
    const islandPolys: IslandPoly[] = [];
    for (const poly of g.polygons ?? []) {
      if (poly.isHole || cls(poly.net) !== 'ground' || poly.points.length < 3) continue;
      const area = polyArea(poly.points);
      if (area < 5) continue;
      islandPolys.push({
        net: poly.net, layerName: poly.layerName,
        layerIdx: layerIndexOf(poly.layerName),
        points: poly.points, area, bb: bboxOf(poly.points),
      });
    }
    const parent = islandPolys.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const vertexEdgeDist = (pts: IpcPoint2D[], ring: IpcPoint2D[]): number => {
      let best = Infinity;
      for (const pt of pts) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]; const b = ring[(i + 1) % ring.length];
          const dx = b.x - a.x; const dy = b.y - a.y;
          const len2 = dx * dx + dy * dy;
          const t = len2 ? Math.max(0, Math.min(1,
            ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2)) : 0;
          best = Math.min(best, Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)));
          if (best <= 0.05) return best;
        }
      }
      return best;
    };
    const sortedIdx = islandPolys.map((_, i) => i)
      .sort((a, b) => islandPolys[a].bb.minX - islandPolys[b].bb.minX);
    for (let ii = 0; ii < sortedIdx.length; ii++) {
      const a = islandPolys[sortedIdx[ii]];
      for (let jj = ii + 1; jj < sortedIdx.length; jj++) {
        const b = islandPolys[sortedIdx[jj]];
        if (b.bb.minX > a.bb.maxX + 0.05) break;
        if (a.net.toLowerCase() !== b.net.toLowerCase() || a.layerIdx !== b.layerIdx) continue;
        if (b.bb.minY > a.bb.maxY + 0.05 || a.bb.minY > b.bb.maxY + 0.05) continue;
        const samplePts = (pts: IpcPoint2D[]) => {
          if (pts.length <= 64) return pts;
          const stride = Math.ceil(pts.length / 64);
          return pts.filter((_, i) => i % stride === 0);
        };
        const aPts = samplePts(a.points); const bPts = samplePts(b.points);
        const touching = aPts.some((pt) => pointInRing(pt.x, pt.y, b.points))
          || bPts.some((pt) => pointInRing(pt.x, pt.y, a.points))
          || vertexEdgeDist(aPts, bPts) <= 0.05
          || vertexEdgeDist(bPts, aPts) <= 0.05;
        if (touching) parent[find(sortedIdx[ii])] = find(sortedIdx[jj]);
      }
    }
    const groups = new Map<number, IslandPoly[]>();
    islandPolys.forEach((poly, i) => {
      const root = find(i);
      const arr = groups.get(root) ?? [];
      arr.push(poly); groups.set(root, arr);
    });
    for (const group of groups.values()) {
      const area = group.reduce((sum, x) => sum + x.area, 0);
      const poly = [...group].sort((a, b) => b.area - a.area)[0];
      const polyIdx = poly.layerIdx;
      result.stats.groundIslands++;
      const tieXy = new Set<string>();
      const addTie = (x: number, y: number) => {
        if (tieXy.size < 2) tieXy.add(`${x.toFixed(2)},${y.toFixed(2)}`);
      };
      for (const frag of group) {
        if (tieXy.size >= 2) break;
        const bb = frag.bb;
        for (const v of groundTransGrid.inBox(bb.minX, bb.minY, bb.maxX, bb.maxY)) {
          if (v.net.toLowerCase() !== frag.net.toLowerCase()) continue;
          if (polyIdx >= 0 && v.lo !== null && v.hi !== null
            && (polyIdx < v.lo || polyIdx > v.hi)) continue;
          if (pointInRing(v.x, v.y, frag.points)
            && !(polyIdx >= 0 && inHoleRing(polyIdx, v.x, v.y, frag.net))) {
            addTie(v.x, v.y);
            if (tieXy.size >= 2) break;
          }
        }
        if (tieXy.size >= 2) break;
        for (const p of groundPadGrid.inBox(bb.minX, bb.minY, bb.maxX, bb.maxY)) {
          if (p.layerIdx !== polyIdx) continue;
          if (p.net.toLowerCase() !== frag.net.toLowerCase()) continue;
          if (pointInRing(p.x, p.y, frag.points)
            && !(polyIdx >= 0 && inHoleRing(polyIdx, p.x, p.y, frag.net))) {
            addTie(p.x, p.y);
            if (tieXy.size >= 2) break;
          }
        }
        for (const j of jumperStitches) {
          if (j.netLower !== frag.net.toLowerCase()) continue;
          if (pointInRing(j.x, j.y, frag.points)) addTie(j.x, j.y);
        }
      }
      const ties = tieXy.size;
      const isolated = ties === 0;
      const singleTie = ties === 1 && area >= 100;
      if (!isolated && !singleTie) continue;
      if (isolated) result.stats.isolatedIslands++;
      const bb = poly.bb;
      let a2 = 0; let cx = 0; let cy = 0;
      for (let i = 0; i < poly.points.length; i++) {
        const p0 = poly.points[i]; const q = poly.points[(i + 1) % poly.points.length];
        const cross = p0.x * q.y - q.x * p0.y;
        a2 += cross; cx += (p0.x + q.x) * cross; cy += (p0.y + q.y) * cross;
      }
      if (Math.abs(a2) > 1e-9) { cx /= 3 * a2; cy /= 3 * a2; }
      else {
        cx = poly.points.reduce((sum, pt) => sum + pt.x, 0) / poly.points.length;
        cy = poly.points.reduce((sum, pt) => sum + pt.y, 0) / poly.points.length;
      }
      if (!pointInRing(cx, cy, poly.points)) {
        let found = false;
        for (let ix = 1; ix < 10 && !found; ix++) {
          for (let iy = 1; iy < 10 && !found; iy++) {
            const x = bb.minX + ((bb.maxX - bb.minX) * ix) / 10;
            const y = bb.minY + ((bb.maxY - bb.minY) * iy) / 10;
            if (pointInRing(x, y, poly.points)) { cx = x; cy = y; found = true; }
          }
        }
        if (!found) { cx = poly.points[0].x; cy = poly.points[0].y; }
      }
      push({
        category: 'ground-island',
        severity: isolated ? (area >= 25 ? 'warning' : 'info')
          : area >= 250 ? 'warning' : 'info',
        netName: poly.net, netClass: 'ground', layerName: layers[polyIdx] ?? poly.layerName,
        referenceLayerName: layers[polyIdx] ?? poly.layerName,
        referenceNetName: poly.net,
        xMm: cx, yMm: cy, measuredMm: null, limitMm: null,
        detourMm: 0, risk: isolated ? 45 : 35, confidence: 'medium',
        evidence: isolated
          ? `Ground pour (${area.toFixed(0)} mm²) on ${poly.layerName} has no ${poly.net} via/pad tie inside it (antipad clearances excluded) — isolated island.`
          : `Ground pour (${area.toFixed(0)} mm²) on ${poly.layerName} has a single ground tie (${poly.net}) — resonant stub risk.`,
        suggestion: isolated
          ? 'Tie the island to the main ground with stitch vias, or remove the pour.'
          : 'Add additional stitch ties distributed across the pour.',
      }, { x: cx, y: cy, ring: poly.points, refNet: poly.net });
    }
  }

  /* 5. Edge/cutout stitching: spacing between ground-via projections
   * onto the perimeter (true via-to-via spacing estimate, not the
   * uncovered-sample run which understates it). */
  const boardCentroid = g.profileOutline.length >= 3
    ? {
      x: g.profileOutline.reduce((s, p) => s + p.x, 0) / g.profileOutline.length,
      y: g.profileOutline.reduce((s, p) => s + p.y, 0) / g.profileOutline.length,
    } : { x: 0, y: 0 };
  const edgeFindings = (ring: IpcPoint2D[], label: string, category: EmcCategory) => {
    if (ring.length < 3) return 0;
    const step = 1.27;
    const samples: Array<{ x: number; y: number; along: number }> = [];
    let along = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]; const b = ring[(i + 1) % ring.length];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.floor(segLen / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, along });
        along += segLen / n;
      }
    }
    const perimeter = along;
    if (!samples.length || perimeter <= 0) return 0;
    const sampleGrid = new PointGrid(5, samples);
    const insetMax = Math.max(6.35, thresholds.stitchSevereMm * 1.5);
    const projections: number[] = [];
    const edgePoints = category === 'chassis-bond'
      ? [
        ...transitions.filter((t) => CHASSIS_RE.test(t.net))
          .map((t) => ({ x: t.x, y: t.y })),
        ...g.pads.filter((pad) => CHASSIS_RE.test(pad.net)
          && !(pad.componentRef && removed.has(pad.componentRef)))
          .map((pad) => ({ x: pad.x, y: pad.y })),
        ...jumperStitches.filter((j) => CHASSIS_RE.test(j.net)),
      ]
      : stitchPoints;
    for (const p of edgePoints) {
      const near = sampleGrid.nearest(p.x, p.y);
      if (near && near.dist <= insetMax) projections.push(near.along);
    }
    projections.sort((a, b) => a - b);
    const deduped: number[] = [];
    for (const v of projections) {
      if (!deduped.length || v - deduped[deduped.length - 1] > 0.5) deduped.push(v);
    }
    const warn = category === 'chassis-bond'
      ? thresholds.edgeGapWarnMm * 6 : thresholds.edgeGapWarnMm;
    const severe = category === 'chassis-bond'
      ? Math.max(warn, thresholds.edgeGapSevereMm * 5)
      : thresholds.edgeGapSevereMm;
    const sampleAt = (alongPos: number) => {
      const wrapped = ((alongPos % perimeter) + perimeter) % perimeter;
      let best = samples[0]; let bestD = Infinity;
      for (const s of samples) {
        const d = Math.min(Math.abs(s.along - wrapped),
          perimeter - Math.abs(s.along - wrapped));
        if (d < bestD) { bestD = d; best = s; }
      }
      return best;
    };
    const emit = (gap: number, midAlong: number, noPoints: boolean) => {
      if (gap <= warn) return;
      const mid = sampleAt(midAlong);
      const dx = boardCentroid.x - mid.x; const dy = boardCentroid.y - mid.y;
      const dl = Math.hypot(dx, dy) || 1;
      const inset = { x: mid.x + (dx / dl) * 1.2, y: mid.y + (dy / dl) * 1.2 };
      push({
        category,
        severity: gap > severe ? 'severe' : 'warning',
        netName: groundTransitions[0]?.net ?? 'GND', netClass: 'ground',
        layerName: null, xMm: mid.x, yMm: mid.y,
        measuredMm: gap, limitMm: warn, detourMm: gap / 2,
        risk: Math.min(100, Math.round((gap / severe) * 50)),
        confidence: 'medium',
        evidence: noPoints
          ? `${label}: no ${category === 'chassis-bond' ? 'chassis bonding point' : 'ground stitch via'} within ${insetMax.toFixed(1)} mm of the perimeter (${perimeter.toFixed(0)} mm run).`
          : `${label}: ${gap.toFixed(1)} mm between adjacent ${category === 'chassis-bond' ? 'chassis bonding points' : 'ground stitch vias'} along the perimeter (limit ${warn} mm).`,
        suggestion: category === 'chassis-bond'
          ? 'Add chassis/shield bonding points along this perimeter run.'
          : 'Add edge ground stitch vias along this perimeter run (inset from the outline).',
      }, { x: inset.x, y: inset.y });
    };
    if (!deduped.length) {
      emit(perimeter, perimeter / 2, true);
    } else if (deduped.length === 1) {
      emit(perimeter, deduped[0] + perimeter / 2, false);
    } else {
      for (let i = 0; i < deduped.length; i++) {
        const a = deduped[i];
        const b = deduped[(i + 1) % deduped.length];
        const gap = i + 1 < deduped.length ? b - a : perimeter - a + b;
        emit(gap, a + gap / 2, false);
      }
    }
    return samples.length;
  };
  if (g.profileOutline.length >= 3) {
    result.stats.edgeSamples = edgeFindings(g.profileOutline, 'Board edge', 'edge-stitch');
    for (const cut of g.profileCutouts ?? []) {
      edgeFindings(cut, 'Internal cutout edge', 'edge-stitch');
    }
    const hasChassis = [...allNets].some((n) => CHASSIS_RE.test(n) && cls(n) === 'ground');
    if (hasChassis) edgeFindings(g.profileOutline, 'Chassis bonding', 'chassis-bond');
    else caveats.push('No chassis/earth/shield net identified — chassis bonding not evaluated.');
  } else {
    caveats.push('No board profile outline — edge stitching not evaluated.');
  }

  /* 6. Connector return. Identity is refDes+stepInstance (panel
   * instances of one refDes are distinct connectors). Returns are
   * ground stitch transitions/jumpers plus the connector's own
   * ground pins — an unrelated component's ground pad on another
   * layer/domain is not a connector return. */
  const connectorComps = g.components.filter((c) =>
    CONNECTOR_RE.test(c.refDes) || CONNECTOR_PKG_RE.test(c.packageRef));
  const compKeyOf = (refDes: string, stepInstance?: string) =>
    `${refDes}|${stepInstance ?? ''}`;
  const connectorKeys = new Set(connectorComps.map((c) => compKeyOf(c.refDes, c.stepInstance)));
  const connectorRefDes = new Set(connectorComps.map((c) => c.refDes));
  result.stats.connectors = connectorKeys.size;
  if (connectorKeys.size) {
    const keysByRefDes = new Map<string, string[]>();
    for (const c of connectorComps) {
      const arr = keysByRefDes.get(c.refDes) ?? [];
      arr.push(compKeyOf(c.refDes, c.stepInstance));
      keysByRefDes.set(c.refDes, arr);
    }
    const normalizeKey = (
      refDes: string, stepInstance?: string, x?: number, y?: number,
    ): string => {
      const key = compKeyOf(refDes, stepInstance);
      if (connectorKeys.has(key)) return key;
      const candidates = keysByRefDes.get(refDes) ?? [];
      if (candidates.length === 1) return candidates[0];
      if (candidates.length > 1 && x !== undefined && y !== undefined) {
        // Panel pads without stepInstance: nearest instance wins.
        let best = candidates[0]; let bestD = Infinity;
        for (const c of connectorComps) {
          if (c.refDes !== refDes) continue;
          const d = Math.hypot(c.x - x, c.y - y);
          if (d < bestD) { bestD = d; best = compKeyOf(c.refDes, c.stepInstance); }
        }
        return best;
      }
      return key;
    };
    const ownGroundPads = new Map<string, Array<{ x: number; y: number }>>();
    for (const pad of groundPads) {
      if (!pad.componentRef || !connectorRefDes.has(pad.componentRef)) continue;
      const key = normalizeKey(pad.componentRef, pad.stepInstance, pad.x, pad.y);
      const arr = ownGroundPads.get(key) ?? [];
      arr.push({ x: pad.x, y: pad.y });
      ownGroundPads.set(key, arr);
    }
    const seenPins = new Set<string>();
    const worstByConnector = new Map<string, EmcFinding>();
    const flaggedByConnector = new Map<string, number>();
    const shieldByConnector = new Set<string>();
    for (const p of g.pads) {
      if (!p.componentRef || !connectorRefDes.has(p.componentRef)) continue;
      const key = normalizeKey(p.componentRef, p.stepInstance, p.x, p.y);
      if (!connectorKeys.has(key)) continue;
      if (CHASSIS_RE.test(p.net)) shieldByConnector.add(key);
      if (removed.has(p.componentRef)) continue;
      const pinKey = `${key}|${p.pin ?? `${p.x.toFixed(2)},${p.y.toFixed(2)}`}`;
      if (seenPins.has(pinKey)) continue;
      seenPins.add(pinKey);
      const c = cls(p.net);
      if (c === 'ground' || c === 'power' || !p.net) continue;
      const hs = isHighSpeed(p.net);
      const warn = hs ? thresholds.highSpeedWarnMm : thresholds.connectorWarnMm;
      const severe = hs ? thresholds.highSpeedSevereMm : thresholds.connectorSevereMm;
      const nearStitch = stitchGrid.nearest(p.x, p.y);
      let dist = nearStitch?.dist ?? Infinity;
      for (const gp of ownGroundPads.get(key) ?? []) {
        dist = Math.min(dist, Math.hypot(gp.x - p.x, gp.y - p.y));
      }
      if (dist <= warn) continue;
      flaggedByConnector.set(key, (flaggedByConnector.get(key) ?? 0) + 1);
      const f: EmcFinding = {
        id: `emc-${fid++}`, category: 'connector-return',
        severity: dist > severe ? 'severe' : 'warning',
        netName: p.net, netClass: hs ? 'high-speed' : c, layerName: p.layerName,
        xMm: p.x, yMm: p.y,
        measuredMm: Number.isFinite(dist) ? dist : null, limitMm: warn,
        detourMm: Number.isFinite(dist) ? 2 * dist : 0,
        risk: Math.min(100, Math.round((dist / severe) * 60)),
        confidence: Number.isFinite(dist) ? 'medium' : 'low',
        evidence: `Connector ${p.componentRef} pin ${p.pin ?? '?'} (${p.net}) is ${Number.isFinite(dist) ? `${dist.toFixed(2)} mm` : 'unbounded'} from the nearest ground stitch/own ground pin${hs ? ' (high-speed limit)' : ''}.`,
        suggestion: 'Add ground pins/vias interleaved with signal pins and bond the shell to chassis/ground.',
        refDes: p.componentRef,
      };
      const prev = worstByConnector.get(key);
      if (!prev || (f.measuredMm ?? Infinity) > (prev.measuredMm ?? Infinity)) {
        if (prev) pendingSuggest.delete(prev.id);
        worstByConnector.set(key, f);
        pendingSuggest.set(f.id, { x: p.x, y: p.y });
      }
    }
    for (const [key, f] of worstByConnector) {
      const n = flaggedByConnector.get(key) ?? 1;
      if (n > 1) f.evidence += ` (${n} pins on this connector exceed the limit; worst shown.)`;
      findings.push(f);
    }
    result.stats.connectorPinsFlagged =
      [...flaggedByConnector.values()].reduce((a, b) => a + b, 0);
    for (const comp of connectorComps) {
      if (removed.has(comp.refDes)) continue;
      const key = compKeyOf(comp.refDes, comp.stepInstance);
      if (SHIELDED_PKG_RE.test(comp.packageRef) && !shieldByConnector.has(key)) {
        push({
          category: 'connector-return', severity: 'info',
          netName: 'SHIELD', netClass: 'ground', layerName: comp.layerRef,
          xMm: comp.x, yMm: comp.y, measuredMm: null, limitMm: null,
          detourMm: 0, risk: 30, confidence: 'low',
          evidence: `Shielded-type connector ${comp.refDes} (${comp.packageRef}) has no chassis/earth/shield pin in the export — shell bonding unverified.`,
          suggestion: 'Bond the connector shell to chassis/ground at the entry point.',
          refDes: comp.refDes,
        });
      }
    }
  }

  /* 7. Reference-plane perforation: antipad void density in a
   * sliding 10x10 mm window (fixed cells split clusters on cell
   * boundaries), flagged where high-speed routing references it. */
  {
    const cellMm = 10;
    const hsCells = new Set<string>();
    for (const t of g.traces) {
      if (!isHighSpeed(t.net)) continue;
      const idx = layerIndexOf(t.layerName);
      if (idx < 0) continue;
      const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
      const n = Math.max(1, Math.ceil(len / (cellMm / 2)));
      for (let i = 0; i <= n; i++) {
        const mx = t.x1 + ((t.x2 - t.x1) * i) / n;
        const my = t.y1 + ((t.y2 - t.y1) * i) / n;
        for (const refIdx of [idx - 1, idx + 1]) {
          hsCells.add(`${refIdx}|${Math.floor(mx / cellMm)},${Math.floor(my / cellMm)}`);
        }
      }
    }
    for (const [idx, rings] of holeRingsByLayer) {
      if (!refPoursByLayer.has(idx) || rings.length < 4) continue;
      const centers = rings.map((h) => ({
        x: (h.bb.minX + h.bb.maxX) / 2, y: (h.bb.minY + h.bb.maxY) / 2,
        area: h.area, bb: h.bb,
      }));
      const grid = new PointGrid(cellMm, centers);
      interface Win { ratio: number; count: number; cx: number; cy: number }
      const windows: Win[] = [];
      for (const c of centers) {
        const near = grid.inBox(
          c.x - cellMm / 2, c.y - cellMm / 2, c.x + cellMm / 2, c.y + cellMm / 2);
        if (near.length < 4) continue;
        // Clip each ring's area to the window (bbox overlap
        // fraction) so rings straddling the edge / duplicates do
        // not inflate the void ratio.
        const voidArea = near.reduce((sum, n) => {
          const ox = Math.max(0, Math.min(n.bb.maxX, c.x + cellMm / 2)
            - Math.max(n.bb.minX, c.x - cellMm / 2));
          const oy = Math.max(0, Math.min(n.bb.maxY, c.y + cellMm / 2)
            - Math.max(n.bb.minY, c.y - cellMm / 2));
          const bbArea = Math.max(1e-9,
            (n.bb.maxX - n.bb.minX) * (n.bb.maxY - n.bb.minY));
          return sum + n.area * Math.min(1, (ox * oy) / bbArea);
        }, 0);
        windows.push({
          ratio: Math.min(1, voidArea / (cellMm * cellMm)),
          count: near.length, cx: c.x, cy: c.y,
        });
      }
      windows.sort((a, b) => b.ratio - a.ratio);
      const emitted: Array<{ x: number; y: number }> = [];
      for (const w of windows) {
        const hs = hsCells.has(
          `${idx}|${Math.floor(w.cx / cellMm)},${Math.floor(w.cy / cellMm)}`);
        if (w.ratio <= 0.3 || (!hs && w.ratio <= 0.4)) continue;
        if (emitted.some((e) => Math.hypot(e.x - w.cx, e.y - w.cy) < cellMm)) continue;
        emitted.push({ x: w.cx, y: w.cy });
        const refHit = referenceAt(idx, w.cx, w.cy);
        push({
          category: 'plane-perforation',
          severity: hs && w.ratio > 0.5 ? 'severe' : 'warning',
          netName: refHit?.net ?? 'GND', netClass: 'ground',
          layerName: layers[idx], referenceLayerName: layers[idx],
          referenceNetName: refHit?.net ?? null,
          xMm: w.cx, yMm: w.cy,
          measuredMm: null, limitMm: null, detourMm: 0,
          risk: Math.min(100, Math.round(w.ratio * (hs ? 110 : 80))),
          confidence: 'low',
          evidence: `Reference plane ${layers[idx]} is ~${Math.round(w.ratio * 100)}% antipad void in a 10×10 mm window (${w.count} cutouts)${hs ? ' under high-speed routing' : ''} — narrow copper bridges raise return inductance.`,
          suggestion: 'Reduce antipad merging (smaller clearances, staggered vias) or reroute high-speed traces over solid reference.',
        });
      }
    }
  }

  /* 8. Ground density: HS via fields and large IC/BGA footprints. */
  {
    const cellMm = 10;
    const hsTransitions = transitions.filter(
      (t) => cls(t.net) !== 'ground' && cls(t.net) !== 'power' && isHighSpeed(t.net));
    const hsGrid = new PointGrid(cellMm, hsTransitions);
    const emittedDensity: Array<{ x: number; y: number }> = [];
    for (const t of hsTransitions) {
      const inWindow = hsGrid.inBox(
        t.x - cellMm / 2, t.y - cellMm / 2, t.x + cellMm / 2, t.y + cellMm / 2);
      if (inWindow.length < 8) continue;
      const cx = inWindow.reduce((sum, v) => sum + v.x, 0) / inWindow.length;
      const cy = inWindow.reduce((sum, v) => sum + v.y, 0) / inWindow.length;
      if (emittedDensity.some((e) => Math.hypot(e.x - cx, e.y - cy) < cellMm)) continue;
      const ground = stitchGrid.inBox(
        t.x - cellMm / 2, t.y - cellMm / 2, t.x + cellMm / 2, t.y + cellMm / 2).length;
      if (ground >= Math.ceil(inWindow.length / 4)) continue;
      emittedDensity.push({ x: cx, y: cy });
      push({
        category: 'ground-density', severity: 'warning',
        netName: groundTransitions[0]?.net ?? 'GND', netClass: 'ground',
        layerName: null, xMm: cx, yMm: cy,
        measuredMm: null, limitMm: null, detourMm: 0, risk: 50,
        confidence: 'medium',
        evidence: `High-speed via field: ${inWindow.length} HS transitions vs ${ground} ground stitches in a sliding 10×10 mm window (target ≥1 ground per 4 HS).`,
        suggestion: 'Interleave ground stitch vias through the high-speed via field.',
      }, { x: cx, y: cy });
    }
    const compInstKey = (refDes: string, stepInstance?: string) =>
      `${refDes}|${stepInstance ?? ''}`;
    const groundPadXyByComp = new Map<string, Set<string>>();
    for (const p of groundPads) {
      if (p.componentRef) {
        const k = compInstKey(p.componentRef, p.stepInstance);
        const set = groundPadXyByComp.get(k) ?? new Set<string>();
        set.add(`${p.x.toFixed(2)},${p.y.toFixed(2)}`);
        groundPadXyByComp.set(k, set);
      }
    }
    const pinsByComp = new Map<string, Set<string>>();
    for (const p of g.pads) {
      if (!p.componentRef || !p.pin) continue;
      const k = compInstKey(p.componentRef, p.stepInstance);
      const set = pinsByComp.get(k) ?? new Set();
      set.add(p.pin);
      pinsByComp.set(k, set);
    }
    for (const c of g.components) {
      if (removed.has(c.refDes)) continue;
      const bb = pkgByName.get(c.packageRef)?.outlineBoundsMm;
      const area = bb ? (bb.maxX - bb.minX) * (bb.maxY - bb.minY) : 0;
      const pinCount = pinsByComp.get(compInstKey(c.refDes, c.stepInstance))?.size ?? 0;
      if (pinCount < 100 && area < 144) continue;
      if (!bb) continue;
      const hw = (bb.maxX - bb.minX) / 2 + 2; const hh = (bb.maxY - bb.minY) / 2 + 2;
      // Unique ground points: a TH ground pin is both a stitch
      // transition and a ground pad — count it once.
      const groundXy = new Set(stitchGrid
        .inBox(c.x - hw, c.y - hh, c.x + hw, c.y + hh)
        .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`));
      for (const xy of groundPadXyByComp.get(compInstKey(c.refDes, c.stepInstance)) ?? []) groundXy.add(xy);
      const ground = groundXy.size;
      const density = area > 0 ? (ground / area) * 100 : 0;
      if (ground >= 4 && density >= 1) continue;
      push({
        category: 'ground-density',
        severity: ground === 0 ? 'warning' : 'info',
        netName: groundTransitions[0]?.net ?? 'GND', netClass: 'ground',
        layerName: c.layerRef, xMm: c.x, yMm: c.y,
        measuredMm: null, limitMm: null, detourMm: 0, risk: 40,
        confidence: 'low',
        evidence: `Large device ${c.refDes} (${pinCount} pins, ~${area.toFixed(0)} mm²) has ${ground} ground vias/pads in/around its footprint (${density.toFixed(1)} per 100 mm²).`,
        suggestion: 'Add ground vias/balls distributed under and around the device.',
        refDes: c.refDes,
      });
    }
  }

  /* Selection: per-category reserved slots so one noisy category
   * cannot starve the rest of the capped list. Counts/score always
   * describe the full audit. */
  findings.sort((a, b) =>
    sevRank[a.severity] - sevRank[b.severity]
    || b.risk - a.risk
    || a.category.localeCompare(b.category)
    || a.netName.localeCompare(b.netName)
    || a.xMm - b.xMm || a.yMm - b.yMm);
  for (const f of findings) {
    result.counts[f.severity]++;
    result.byCategory[f.category]++;
  }
  result.stats.totalFindings = findings.length;
  let shown: EmcFinding[];
  if (findings.length <= maxFindings) {
    shown = findings;
  } else {
    const present = EMC_CATEGORIES.filter((c) => result.byCategory[c] > 0);
    const reserve = Math.max(1, Math.floor(maxFindings / (present.length * 2)));
    const chosen = new Set<string>();
    for (const cat of present) {
      let taken = 0;
      for (const f of findings) {
        if (taken >= reserve || chosen.size >= maxFindings) break;
        if (f.category === cat && !chosen.has(f.id)) { chosen.add(f.id); taken++; }
      }
    }
    for (const f of findings) {
      if (chosen.size >= maxFindings) break;
      chosen.add(f.id);
    }
    shown = findings.filter((f) => chosen.has(f.id));
  }
  result.stats.truncated = result.stats.truncated || shown.length < findings.length;
  result.stats.shownFindings = shown.length;
  for (const f of shown) {
    const s = pendingSuggest.get(f.id);
    if (s && !f.suggestedStitch) {
      const suggested = suggestStitch(s.x, s.y, s.ring, s.refNet);
      if (suggested) f.suggestedStitch = suggested;
    }
  }
  result.findings = shown;
  const denom = Math.max(20, result.stats.signalVias);
  const penalty = (result.counts.severe * 6 + result.counts.warning * 2
    + result.counts.info * 0.5) * (20 / denom);
  result.score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  if (result.stats.whatIf) {
    caveats.push('WHAT-IF: virtually removed components/jumpers applied — not as-built.');
  }
  if (result.stats.truncated) {
    caveats.push(`Findings list capped at ${shown.length} of ${findings.length} (per-category slots reserved); counts/score cover all findings.`);
  }
  return result;
}
