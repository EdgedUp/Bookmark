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
import { detectPlaneSplitCrossings } from '../signals/signalAnalyzer';
import { resolveSpanLayers } from '../connectivity/connectivityGeometry';
import { DIFF_PAIR_PATTERNS } from '../search/commandIndex';
import {
  EMC_DEFAULT_THRESHOLDS, type EmcThresholds,
} from './emcSettings';

export { EMC_DEFAULT_THRESHOLDS, type EmcThresholds };

export type EmcSeverity = 'info' | 'warning' | 'severe';
export type EmcCategory =
  | 'via-stitch' | 'reference-transition' | 'plane-split'
  | 'ground-island' | 'edge-stitch' | 'connector-return'
  | 'diff-pair' | 'plane-perforation' | 'ground-density' | 'chassis-bond';
export type EmcNetClass = 'ground' | 'power' | 'high-speed' | 'signal';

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

const GROUND_RE = /^([adps]?gnd[a-z]?\d*([_-][a-z0-9]+)*|vss[a-z0-9]*([_-][a-z0-9]+)*|(earth|chassis|shield)([_-][a-z0-9]+)*|.*[_-]gnd([_-][a-z0-9]+)*|gndref|refgnd|pe|0v([_-][a-z0-9]+)*)$/i;
const POWER_RE = /^([+-]?(\d+(\.\d+)?v\d*|p\d+v\d*)([_-].*)?|v(cc|dd|dda|ddd|ddio|ddcore|in|out|bus|bat|core|pll|ref|aux|ana|dig|io|reg|sys)[a-z0-9]*([_-][a-z0-9]+)*|(vreg|ldo)([_-][a-z0-9]+)*|.*[_-](vcc|vdd|vbus|pwr|vreg|ldo)([_-][a-z0-9]+)*|pwr|power)$/i;
// clk only as a delimited token (CLK_OUT, SYS_CLK): SCLK/SWCLK are
// not automatically high-speed. rf/ant/eth likewise token-delimited.
// Bare _P/_N is NOT high-speed (RESET_P); diff pairs need a partner.
const HIGHSPEED_RE = /(clock|usb|hdmi|displayport|pcie|pci_e|sata|ethernet|rgmii|sgmii|lvds|mipi|ddr|serdes|thunderbolt|(^|[_-])(clk|sysclk|mclk|eth|rf|ant|tx|rx|dp|dn)\d*([_-]|$)|[_-]clk\d*$|(^|[_-])rf(out|in)([_-]|$|\d)|[_-](dp|dn)$)/i;
const CONNECTOR_RE = /^(j|cn|conn)\d/i;
const CONNECTOR_PKG_RE = /conn|header|receptacle|plug|hdr|usb|rj45|sma|terminal|socket|jack|dsub|db9|molex|jst|shielded/i;
const SHIELDED_PKG_RE = /usb|rj45|sma|dsub|db9|shielded/i;
const CHASSIS_RE = /chassis|earth|shield|^pe$/i;

export interface EmcNetTags {
  highSpeed?: ReadonlySet<string>;
  ground?: ReadonlySet<string>;
  power?: ReadonlySet<string>;
  signal?: ReadonlySet<string>;
}

function tagMatches(set: ReadonlySet<string> | undefined, key: string): boolean {
  if (!set?.size) return false;
  if (set.has(key)) return true;
  for (const pat of set) {
    if (!pat.includes('*')) continue;
    const re = new RegExp(`^${pat.split('*').map(
      (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    if (re.test(key)) return true;
  }
  return false;
}

export function classifyEmcNet(
  name: string,
  tags?: ReadonlySet<string> | EmcNetTags,
): EmcNetClass {
  const n = name.trim();
  if (!n) return 'signal';
  const t: EmcNetTags = tags && typeof (tags as ReadonlySet<string>).has === 'function'
    ? { highSpeed: tags as ReadonlySet<string> } : ((tags as EmcNetTags) ?? {});
  const key = n.toLowerCase();
  if (tagMatches(t.signal, key)) return 'signal';
  if (tagMatches(t.ground, key)) return 'ground';
  if (tagMatches(t.power, key)) return 'power';
  if (tagMatches(t.highSpeed, key)) return 'high-speed';
  if (GROUND_RE.test(n)) return 'ground';
  if (POWER_RE.test(n)) return 'power';
  if (HIGHSPEED_RE.test(n)) return 'high-speed';
  return 'signal';
}

/** Differential pairs with both partners present. */
export function diffPairPairs(names: Iterable<string>): Array<[string, string]> {
  const upper = new Map<string, string>();
  for (const n of names) if (n) upper.set(n.toUpperCase(), n);
  const out: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (const [up, orig] of upper) {
    for (const { re, negSfx, minStem } of DIFF_PAIR_PATTERNS) {
      const m = re.exec(up);
      if (!m?.[1] || (minStem && m[1].length < minStem)) continue;
      const partner = upper.get(`${m[1]}${negSfx}`);
      if (partner && partner !== orig) {
        const key = [orig, partner].sort().join('|');
        if (!seen.has(key)) { seen.add(key); out.push([orig, partner]); }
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
interface Transition {
  x: number; y: number; net: string;
  lo: number | null; hi: number | null;
  kind: 'via' | 'th-pin' | 'mounting';
  refDes?: string; pin?: string;
}

function spanIndices(
  from: string | undefined, to: string | undefined,
  layers: readonly string[], fallback?: string,
): { lo: number; hi: number } | null {
  const span = resolveSpanLayers(from, to, layers, fallback);
  if (!span.layers?.length) return null;
  const idx = span.layers
    .map((l) => layers.indexOf(l)).filter((i) => i >= 0);
  if (!idx.length) return null;
  return { lo: Math.min(...idx), hi: Math.max(...idx) };
}

function collectTransitions(
  g: IpcBoardGeometry, layers: readonly string[],
): Transition[] {
  const out: Transition[] = [];
  const byXyNet = new Map<string, Transition[]>();
  const add = (t: Transition) => {
    const key = `${t.x.toFixed(3)},${t.y.toFixed(3)},${t.net.toLowerCase()}`;
    const priors = byXyNet.get(key) ?? [];
    for (const p of priors) {
      const overlap = p.lo === null || t.lo === null
        || (Math.max(p.lo, t.lo!) <= Math.min(p.hi!, t.hi!));
      const samePin = !p.refDes || !t.refDes
        || (p.refDes === t.refDes && p.pin === t.pin);
      if (overlap && samePin) {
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
    (h) => h.net && !/non|npth|tooling/i.test(h.platingStatus));
  const holeByXyNet = new Map<string, (typeof platedHoles)[number]>();
  for (const h of platedHoles) {
    holeByXyNet.set(`${h.x.toFixed(3)},${h.y.toFixed(3)},${h.net.toLowerCase()}`, h);
    const span = spanIndices(h.fromLayer, h.toLayer, layers);
    add({
      x: h.x, y: h.y, net: h.net,
      lo: span?.lo ?? null, hi: span?.hi ?? null,
      kind: /mount|mh\d|shield/i.test(h.name) ? 'mounting' : 'via',
    });
  }
  // VIA-usage pad fragments (Cadence/Xpedition: one pad per layer on
  // alias layers like d_1_28 / top_pads_1) union into one transition.
  const fragGroups = new Map<string, Transition>();
  for (const p of g.pads) {
    if (!p.net) continue;
    const isViaPad = (p.padUsage ?? '').toUpperCase() === 'VIA';
    if (isViaPad) {
      const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.net.toLowerCase()}`;
      const span = spanIndices(p.fromLayer, p.toLayer, layers, p.layerName);
      const prev = fragGroups.get(key);
      if (prev) {
        if (prev.lo !== null && span) {
          prev.lo = Math.min(prev.lo, span.lo); prev.hi = Math.max(prev.hi!, span.hi);
        } else if (prev.lo === null && span) { prev.lo = span.lo; prev.hi = span.hi; }
      } else {
        fragGroups.set(key, {
          x: p.x, y: p.y, net: p.net,
          lo: span?.lo ?? null, hi: span?.hi ?? null, kind: 'via',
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
        kind: p.componentRef ? 'th-pin' : 'via',
        refDes: p.componentRef, pin: p.pin,
      });
    } else if (p.componentRef && hole) {
      // Through-hole component pin / mounting pad over a plated hole.
      const span = spanIndices(hole.fromLayer, hole.toLayer, layers);
      add({
        x: p.x, y: p.y, net: p.net,
        lo: span?.lo ?? null, hi: span?.hi ?? null,
        kind: /mount|mh|shield/i.test(p.pin ?? '') ? 'mounting' : 'th-pin',
        refDes: p.componentRef, pin: p.pin,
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
  const maxFindings = Math.min(5000, Math.max(1, options.maxFindings ?? 500));
  const findings: EmcFinding[] = [];
  const caveats = [
    'Heuristic audit only — not an EMC compliance verdict or field simulation.',
    'Net classes are name/tag based; verify ground/power/high-speed assignments.',
    'Suggested stitch locations are search areas avoiding known pads/holes/components/cutouts/trace copper where possible — keepouts and antipad rules are not modelled.',
    'Reference nets are resolved spatially at each via (dominant-pour fallback lowers confidence); only a shared exact reference net counts as a common return.',
    'Stitch candidates must match the reference ground net and span the signal/reference layers when known; unknown span/reference lowers confidence.',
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
  const holeRingsByLayer = new Map<number, Array<{ net: string; points: IpcPoint2D[]; bb: ReturnType<typeof bboxOf>; area: number }>>();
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
      const arr = holeRingsByLayer.get(idx) ?? [];
      arr.push({ net: poly.net, points: poly.points, bb: bboxOf(poly.points), area: polyArea(poly.points) });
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
  const inHoleRing = (idx: number, x: number, y: number): boolean => {
    for (const h of holeRingsByLayer.get(idx) ?? []) {
      if (x >= h.bb.minX && x <= h.bb.maxX && y >= h.bb.minY && y <= h.bb.maxY
        && pointInRing(x, y, h.points)) return true;
    }
    return false;
  };
  /* Dielectric thickness between adjacent conductors from stackup. */
  const dielectricBetween = (a: number, b: number): number | null => {
    if (!stackup?.orderedLayers?.length) return null;
    const pos = new Map<string, number>();
    stackup.orderedLayers.forEach((e, i) => pos.set(e.layerName.toLowerCase(), i));
    const pa = pos.get(layers[a]?.toLowerCase() ?? '');
    const pb = pos.get(layers[b]?.toLowerCase() ?? '');
    if (pa === undefined || pb === undefined) return null;
    let sum = 0; let seen = false;
    for (let i = Math.min(pa, pb) + 1; i < Math.max(pa, pb); i++) {
      const e = stackup.orderedLayers[i];
      if (layers.some((l) => l.toLowerCase() === e.layerName.toLowerCase())) continue;
      if (e.thicknessMm !== null && e.thicknessMm > 0) { sum += e.thicknessMm; seen = true; }
    }
    return seen ? sum : null;
  };
  const dominantPourByLayer = new Map<number, RefPour>();
  for (const [idx, pours] of refPoursByLayer) {
    let best: RefPour | null = null;
    for (const p of pours) if (!best || p.area > best.area) best = p;
    if (best) dominantPourByLayer.set(idx, best);
  }
  const referenceAt = (idx: number, x: number, y: number): RefHit | null => {
    const pours = refPoursByLayer.get(idx);
    if (!pours?.length) return null;
    let spatial: RefPour | null = null;
    const dominant = dominantPourByLayer.get(idx) ?? null;
    for (const p of pours) {
      if (x >= p.bb.minX && x <= p.bb.maxX && y >= p.bb.minY && y <= p.bb.maxY
        && pointInRing(x, y, p.points) && !inHoleRing(idx, x, y)) {
        if (!spatial || p.area < spatial.area) spatial = p;
      }
    }
    const hit = spatial ?? dominant;
    if (!hit) return null;
    return {
      layerIdx: idx, layerName: hit.layerName, net: hit.net,
      spatial: Boolean(spatial), dielectricMm: null,
    };
  };
  /** Adjacent reference hits for a conductor layer index at (x,y). */
  const adjacentRefs = (idx: number | null, x: number, y: number): RefHit[] => {
    if (idx === null) return [];
    const out: RefHit[] = [];
    for (const j of [idx - 1, idx + 1]) {
      if (j < 0 || j >= layers.length) continue;
      const hit = referenceAt(j, x, y);
      if (hit) out.push({ ...hit, dielectricMm: dielectricBetween(idx, j) });
    }
    return out;
  };
  const refsForTransition = (t: Transition): { from: RefHit[]; to: RefHit[]; all: RefHit[] } => {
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
    for (const h of [...from, ...to, ...inSpan]) {
      const k = `${h.layerIdx}|${h.net.toLowerCase()}`;
      if (!seen.has(k)) { seen.add(k); all.push(h); }
    }
    return { from, to, all };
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
  const otherPours = (g.polygons ?? [])
    .filter((p) => !p.isHole && p.net && cls(p.net) !== 'ground' && p.points.length >= 3)
    .map((p) => ({ points: p.points, bb: bboxOf(p.points) }));
  const suggestStitch = (
    x: number, y: number, insideRing?: IpcPoint2D[],
  ): { xMm: number; yMm: number } => {
    const b = g.boardBoundsMm;
    const nearbyPours = otherPours.filter((p) =>
      p.bb.maxX >= x - 3.5 && p.bb.minX <= x + 3.5
      && p.bb.maxY >= y - 3.5 && p.bb.minY <= y + 3.5);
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
    for (const strict of [true, false]) {
      for (const r of [0.8, 1.2, 1.6, 2.2, 3.0]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const cx = x + Math.cos(a) * r; const cy = y + Math.sin(a) * r;
          if (clear(cx, cy, strict)) return { xMm: cx, yMm: cy };
        }
      }
    }
    if (insideRing) return { xMm: x, yMm: y };
    if (!b) return { xMm: x + 0.8, yMm: y };
    return {
      xMm: Math.min(Math.max(x + 0.8, b.minX + 0.4), b.maxX - 0.4),
      yMm: Math.min(Math.max(y, b.minY + 0.4), b.maxY - 0.4),
    };
  };
  const pendingSuggest = new Map<string, { x: number; y: number; ring?: IpcPoint2D[] }>();
  let fid = 0;
  const push = (
    f: Omit<EmcFinding, 'id'>, suggest?: { x: number; y: number; ring?: IpcPoint2D[] },
  ): EmcFinding => {
    const finding: EmcFinding = { ...f, id: `emc-${fid++}` };
    findings.push(finding);
    if (suggest) pendingSuggest.set(finding.id, suggest);
    return finding;
  };

  const transitions = collectTransitions(g, layers);
  const groundTransitions = transitions.filter((t) => cls(t.net) === 'ground');
  result.stats.groundVias = groundTransitions.length;
  result.stats.thPins = transitions.filter((t) => t.kind === 'th-pin').length;
  interface StitchPoint {
    x: number; y: number; net: string; netLower: string;
    lo: number | null; hi: number | null; jumper?: boolean;
  }
  const jumperStitches: StitchPoint[] = (options.jumpers ?? [])
    .filter((j) => cls(j.netName) === 'ground')
    .map((j) => ({
      x: j.xMm, y: j.yMm, net: j.netName, netLower: j.netName.toLowerCase(),
      lo: null, hi: null, jumper: true,
    }));
  const stitchPoints: StitchPoint[] = [
    ...groundTransitions.map((t) => ({
      x: t.x, y: t.y, net: t.net, netLower: t.net.toLowerCase(), lo: t.lo, hi: t.hi,
    })),
    ...jumperStitches,
  ];
  const stitchGrid = new PointGrid(2.54, stitchPoints);
  if (!groundTransitions.length) {
    caveats.push('No ground vias/pins identified — stitch distances are unbounded.');
  }
  const nearestStitch = (
    x: number, y: number, groundRefs: RefHit[], reqLo: number | null, reqHi: number | null,
  ) => {
    const refLowers = groundRefs.map((r) => r.net.toLowerCase());
    return stitchGrid.nearest(x, y, (pt) => {
      if (refLowers.length && !refLowers.includes(pt.netLower)) return false;
      if (reqLo !== null && reqHi !== null && pt.lo !== null && pt.hi !== null) {
        if (pt.lo > reqLo || pt.hi < reqHi) return false;
      }
      return true;
    });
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
    const groundRefs = refs.all.filter((r) => cls(r.net) === 'ground');
    const refPick = pickReference(refs.all);
    const reqLo = t.lo !== null
      ? Math.min(t.lo, ...refs.all.map((r) => r.layerIdx)) : null;
    const reqHi = t.hi !== null
      ? Math.max(t.hi, ...refs.all.map((r) => r.layerIdx)) : null;
    const near = nearestStitch(t.x, t.y, groundRefs, reqLo, reqHi);
    const dist = near?.dist ?? Infinity;
    if (c !== 'power') {
      const arr = stitchInfoByNet.get(t.net) ?? [];
      arr.push({ x: t.x, y: t.y, dist });
      stitchInfoByNet.set(t.net, arr);
    }
    const spatialKnown = refs.all.length > 0 && refs.all.every((r) => r.spatial);
    const chosenSpanKnown = near !== null && near.lo !== null && !near.jumper;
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
            ? 'high' : near ? 'medium' : 'low',
          evidence: near
            ? `Nearest ${domain} stitch ${near.jumper ? '(what-if jumper) ' : ''}${dist.toFixed(2)} mm away (limit ${warn} mm${hs ? ', high-speed' : ''})${spatialKnown && chosenSpanKnown ? '' : '; reference/span not fully known'}${weakDielectric ? `; reference across ${refPick!.dielectricMm!.toFixed(2)} mm dielectric (weak return)` : ''}.`
            : `No ${domain} stitch spanning the reference layers.`,
          suggestion: 'Add a ground stitch via beside this transition, tied to the reference plane(s).',
          refDes: t.refDes,
        }, { x: t.x, y: t.y });
      }
    }
    const fromNets = new Set(refs.from.map((r) => r.net));
    const toNets = new Set(refs.to.map((r) => r.net));
    if (t.lo !== null && t.hi !== null && t.lo !== t.hi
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
        confidence: spatialKnown ? 'high' : 'medium',
        evidence: `Reference changes ${[...fromNets].join('/')} → ${[...toNets].join('/')} across this ${t.kind} (${layers[t.lo]} → ${layers[t.hi]}); return current must find a decoupling/stitch path.`,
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
      const b = bVias.splice(bestIdx, 1)[0];
      if (!Number.isFinite(a.dist) || !Number.isFinite(b.dist)) continue;
      const asym = Math.abs(a.dist - b.dist);
      if (asym <= thresholds.highSpeedWarnMm
        || Math.max(a.dist, b.dist) <= thresholds.highSpeedWarnMm) continue;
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
  const crossings = detectPlaneSplitCrossings(g, stackup, priorityNetIds);
  if (crossings.length >= 80) {
    result.stats.planeSplitTruncated = true;
    result.stats.truncated = true;
    caveats.push('Plane-split crossings hit the detector cap (80) — counts/score may understate plane-split findings.');
  }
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

  /* 4. Ground islands: isolated or single-tie pours. */
  const groundPads = g.pads.filter(
    (p) => cls(p.net) === 'ground' && !(p.componentRef && removed.has(p.componentRef)));
  const groundPadGrid = new PointGrid(5, groundPads.map((p) => ({
    x: p.x, y: p.y, layerIdx: layerIndexOf(p.layerName),
  })));
  const groundTransGrid = new PointGrid(5, groundTransitions);
  for (const poly of g.polygons ?? []) {
    if (poly.isHole || cls(poly.net) !== 'ground' || poly.points.length < 3) continue;
    const area = polyArea(poly.points);
    if (area < 5) continue;
    result.stats.groundIslands++;
    const bb = bboxOf(poly.points);
    const polyIdx = layerIndexOf(poly.layerName);
    const tieXy = new Set<string>();
    for (const v of groundTransGrid.inBox(bb.minX, bb.minY, bb.maxX, bb.maxY)) {
      if (polyIdx >= 0 && v.lo !== null && v.hi !== null
        && (polyIdx < v.lo || polyIdx > v.hi)) continue;
      if (pointInRing(v.x, v.y, poly.points)
        && !(polyIdx >= 0 && inHoleRing(polyIdx, v.x, v.y))) {
        tieXy.add(`${v.x.toFixed(2)},${v.y.toFixed(2)}`);
      }
    }
    for (const p of groundPadGrid.inBox(bb.minX, bb.minY, bb.maxX, bb.maxY)) {
      if (p.layerIdx !== polyIdx) continue;
      if (pointInRing(p.x, p.y, poly.points)
        && !(polyIdx >= 0 && inHoleRing(polyIdx, p.x, p.y))) {
        tieXy.add(`${p.x.toFixed(2)},${p.y.toFixed(2)}`);
      }
    }
    const ties = tieXy.size;
    const isolated = ties === 0;
    const singleTie = ties === 1 && area >= 100;
    if (!isolated && !singleTie) continue;
    if (isolated) result.stats.isolatedIslands++;
    // Interior point: area centroid, else interior sample, else vertex.
    let a2 = 0; let cx = 0; let cy = 0;
    for (let i = 0; i < poly.points.length; i++) {
      const p0 = poly.points[i]; const q = poly.points[(i + 1) % poly.points.length];
      const cross = p0.x * q.y - q.x * p0.y;
      a2 += cross; cx += (p0.x + q.x) * cross; cy += (p0.y + q.y) * cross;
    }
    if (Math.abs(a2) > 1e-9) { cx /= 3 * a2; cy /= 3 * a2; }
    else {
      cx = poly.points.reduce((s, p) => s + p.x, 0) / poly.points.length;
      cy = poly.points.reduce((s, p) => s + p.y, 0) / poly.points.length;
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
        ? `Ground pour (${area.toFixed(0)} mm²) on ${poly.layerName} has no ground via/pad tie inside it (antipad clearances excluded) — isolated island.`
        : `Ground pour (${area.toFixed(0)} mm²) on ${poly.layerName} has a single ground tie — resonant stub risk.`,
      suggestion: isolated
        ? 'Tie the island to the main ground with stitch vias, or remove the pour.'
        : 'Add additional stitch ties distributed across the pour.',
    }, { x: cx, y: cy, ring: poly.points });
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
      ? transitions.filter((t) => CHASSIS_RE.test(t.net))
        .map((t) => ({ x: t.x, y: t.y }))
      : stitchPoints;
    for (const p of edgePoints) {
      const near = sampleGrid.nearest(p.x, p.y);
      if (near && near.dist <= insetMax) projections.push(near.along);
    }
    projections.sort((a, b) => a - b);
    const deduped = projections.filter(
      (v, i) => i === 0 || v - projections[i - 1] > 0.5);
    const warn = category === 'chassis-bond' ? 76.2 : thresholds.edgeGapWarnMm;
    const severe = category === 'chassis-bond' ? 127 : thresholds.edgeGapSevereMm;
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

  /* 6. Connector return. Pins deduped per component+pin (TH pads
   * repeat per layer); HS pins use HS limits; ground pads on any
   * component count as returns. */
  const connectorComps = g.components.filter((c) =>
    CONNECTOR_RE.test(c.refDes) || CONNECTOR_PKG_RE.test(c.packageRef));
  const connectorRefs = new Set(connectorComps.map((c) => c.refDes));
  result.stats.connectors = connectorRefs.size;
  if (connectorRefs.size) {
    const returnPts = new Map<string, { x: number; y: number }>();
    for (const p of stitchPoints) returnPts.set(`${p.x.toFixed(2)},${p.y.toFixed(2)}`, p);
    for (const p of groundPads) {
      returnPts.set(`${p.x.toFixed(2)},${p.y.toFixed(2)}`, { x: p.x, y: p.y });
    }
    const returnGrid = new PointGrid(2.54, [...returnPts.values()]);
    const seenPins = new Set<string>();
    const worstByConnector = new Map<string, EmcFinding>();
    const flaggedByConnector = new Map<string, number>();
    const shieldByConnector = new Map<string, boolean>();
    for (const p of g.pads) {
      if (!p.componentRef || !connectorRefs.has(p.componentRef)) continue;
      if (CHASSIS_RE.test(p.net)) shieldByConnector.set(p.componentRef, true);
      if (removed.has(p.componentRef)) continue;
      const pinKey = `${p.componentRef}|${p.pin ?? `${p.x.toFixed(2)},${p.y.toFixed(2)}`}`;
      if (seenPins.has(pinKey)) continue;
      seenPins.add(pinKey);
      const c = cls(p.net);
      if (c === 'ground' || c === 'power' || !p.net) continue;
      const hs = isHighSpeed(p.net);
      const warn = hs ? thresholds.highSpeedWarnMm : thresholds.connectorWarnMm;
      const severe = hs ? thresholds.highSpeedSevereMm : thresholds.connectorSevereMm;
      const near = returnGrid.nearest(p.x, p.y);
      const dist = near?.dist ?? Infinity;
      if (dist <= warn) continue;
      flaggedByConnector.set(p.componentRef,
        (flaggedByConnector.get(p.componentRef) ?? 0) + 1);
      const f: EmcFinding = {
        id: `emc-${fid++}`, category: 'connector-return',
        severity: dist > severe ? 'severe' : 'warning',
        netName: p.net, netClass: hs ? 'high-speed' : c, layerName: p.layerName,
        xMm: p.x, yMm: p.y,
        measuredMm: Number.isFinite(dist) ? dist : null, limitMm: warn,
        detourMm: Number.isFinite(dist) ? 2 * dist : 0,
        risk: Math.min(100, Math.round((dist / severe) * 60)),
        confidence: near ? 'high' : 'medium',
        evidence: `Connector ${p.componentRef} pin ${p.pin ?? '?'} (${p.net}) is ${Number.isFinite(dist) ? `${dist.toFixed(2)} mm` : 'unbounded'} from the nearest ground pin/via${hs ? ' (high-speed limit)' : ''}.`,
        suggestion: 'Add ground pins/vias interleaved with signal pins and bond the shell to chassis/ground.',
        refDes: p.componentRef,
      };
      const prev = worstByConnector.get(p.componentRef);
      if (!prev || (f.measuredMm ?? Infinity) > (prev.measuredMm ?? Infinity)) {
        if (prev) pendingSuggest.delete(prev.id);
        worstByConnector.set(p.componentRef, f);
        pendingSuggest.set(f.id, { x: p.x, y: p.y });
      }
    }
    for (const f of worstByConnector.values()) {
      const n = flaggedByConnector.get(f.refDes ?? '') ?? 1;
      if (n > 1) f.evidence += ` (${n} pins on this connector exceed the limit; worst shown.)`;
      findings.push(f);
    }
    result.stats.connectorPinsFlagged =
      [...flaggedByConnector.values()].reduce((a, b) => a + b, 0);
    for (const comp of connectorComps) {
      if (removed.has(comp.refDes)) continue;
      if (SHIELDED_PKG_RE.test(comp.packageRef) && !shieldByConnector.get(comp.refDes)) {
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
      const mx = (t.x1 + t.x2) / 2; const my = (t.y1 + t.y2) / 2;
      for (const refIdx of [idx - 1, idx + 1]) {
        hsCells.add(`${refIdx}|${Math.floor(mx / cellMm)},${Math.floor(my / cellMm)}`);
      }
    }
    for (const [idx, rings] of holeRingsByLayer) {
      if (!refPoursByLayer.has(idx) || rings.length < 4) continue;
      const centers = rings.map((h) => ({
        x: (h.bb.minX + h.bb.maxX) / 2, y: (h.bb.minY + h.bb.maxY) / 2,
        area: h.area,
      }));
      const grid = new PointGrid(cellMm, centers);
      interface Win { ratio: number; count: number; cx: number; cy: number }
      const windows: Win[] = [];
      for (const c of centers) {
        const near = grid.inBox(
          c.x - cellMm / 2, c.y - cellMm / 2, c.x + cellMm / 2, c.y + cellMm / 2);
        if (near.length < 4) continue;
        const voidArea = near.reduce((sum, n) => sum + n.area, 0);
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
    const hsByCell = new Map<string, { n: number; cx: number; cy: number }>();
    for (const t of transitions) {
      if (cls(t.net) === 'ground' || cls(t.net) === 'power' || !isHighSpeed(t.net)) continue;
      const key = `${Math.floor(t.x / cellMm)},${Math.floor(t.y / cellMm)}`;
      const cell = hsByCell.get(key) ?? { n: 0, cx: 0, cy: 0 };
      cell.n++; cell.cx += t.x; cell.cy += t.y;
      hsByCell.set(key, cell);
    }
    for (const [key, cell] of hsByCell) {
      if (cell.n < 8) continue;
      const [gx, gy] = key.split(',').map(Number);
      const ground = stitchGrid.inBox(
        gx * cellMm, gy * cellMm, (gx + 1) * cellMm, (gy + 1) * cellMm).length;
      if (ground >= Math.ceil(cell.n / 4)) continue;
      push({
        category: 'ground-density', severity: 'warning',
        netName: groundTransitions[0]?.net ?? 'GND', netClass: 'ground',
        layerName: null, xMm: cell.cx / cell.n, yMm: cell.cy / cell.n,
        measuredMm: null, limitMm: null, detourMm: 0, risk: 50,
        confidence: 'medium',
        evidence: `High-speed via field: ${cell.n} HS transitions vs ${ground} ground stitches in this 10×10 mm cell (target ≥1 ground per 4 HS).`,
        suggestion: 'Interleave ground stitch vias through the high-speed via field.',
      }, { x: cell.cx / cell.n, y: cell.cy / cell.n });
    }
    const groundPadsByComp = new Map<string, number>();
    for (const p of groundPads) {
      if (p.componentRef) {
        groundPadsByComp.set(p.componentRef,
          (groundPadsByComp.get(p.componentRef) ?? 0) + 1);
      }
    }
    const pinsByComp = new Map<string, Set<string>>();
    for (const p of g.pads) {
      if (!p.componentRef || !p.pin) continue;
      const set = pinsByComp.get(p.componentRef) ?? new Set();
      set.add(p.pin);
      pinsByComp.set(p.componentRef, set);
    }
    for (const c of g.components) {
      if (removed.has(c.refDes)) continue;
      const bb = pkgByName.get(c.packageRef)?.outlineBoundsMm;
      const area = bb ? (bb.maxX - bb.minX) * (bb.maxY - bb.minY) : 0;
      const pinCount = pinsByComp.get(c.refDes)?.size ?? 0;
      if (pinCount < 100 && area < 144) continue;
      if (!bb) continue;
      const hw = (bb.maxX - bb.minX) / 2 + 2; const hh = (bb.maxY - bb.minY) / 2 + 2;
      const ground = stitchGrid.inBox(c.x - hw, c.y - hh, c.x + hw, c.y + hh).length
        + (groundPadsByComp.get(c.refDes) ?? 0);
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
        if (taken >= reserve) break;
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
    if (s && !f.suggestedStitch) f.suggestedStitch = suggestStitch(s.x, s.y, s.ring);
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
