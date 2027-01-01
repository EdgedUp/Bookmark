/**
 * PDN decoupling audit (pure, DOM-free).
 *
 * Finds decoupling weaknesses per power rail: load ICs whose nearest
 * decap on the rail is far (or absent), estimated mounting-loop
 * inductance (load pin -> cap power pad -> cap ground pad -> ground
 * via), cap ground-return stubs, rail coverage (caps per load,
 * bulk/HF mix), caps not connected power-to-ground, power pours
 * with no adjacent ground pour, and what-if depop impact (removing
 * caps that a rail/load depends on).
 *
 * Honesty rules: heuristic audit, NOT a PDN impedance simulation.
 * Net classification is name/tag based (shared with the EMC audit);
 * capacitance is parsed from part strings when present and otherwise
 * inferred from package class at low confidence; loop inductance is
 * a relative estimate (~0.6 nH/mm of loop + via transitions), not a
 * field solve. Distances are straight-line pad-to-pad, not routed
 * copper length.
 */
import type { IpcBoardGeometry, IpcPadFeature } from '../../core/ipcGeometryParser';
import { pointInRing } from '../../core/geometry/predicates';
import { classifyEmcNet, type EmcNetTags } from '../emc/emcSettings';
import { inferComponentKind, isCapacitorComponent } from '../connectivity/componentKind';
import { resolveSpanLayers } from '../connectivity/connectivityGeometry';
import {
  PDN_DEFAULT_THRESHOLDS, PDN_THRESHOLD_CAPS, type PdnThresholds,
} from './pdnSettings';

export { PDN_DEFAULT_THRESHOLDS, type PdnThresholds };

export type PdnSeverity = 'info' | 'warning' | 'severe';
export type PdnCategory =
  | 'load-distance' | 'loop-inductance' | 'cap-return'
  | 'rail-coverage' | 'cap-misconnected' | 'plane-pair'
  | 'depop-impact';

export const PDN_CATEGORIES: PdnCategory[] = [
  'load-distance', 'loop-inductance', 'cap-return', 'rail-coverage',
  'cap-misconnected', 'plane-pair', 'depop-impact',
];

export interface PdnOptions {
  thresholds?: Partial<PdnThresholds>;
  groundNets?: readonly string[];
  powerNets?: readonly string[];
  signalNets?: readonly string[];
  removedRefDes?: ReadonlySet<string>;
  maxFindings?: number;
}

export interface PdnFinding {
  id: string;
  category: PdnCategory;
  severity: PdnSeverity;
  /** Rail (power net) the finding belongs to. */
  netName: string;
  layerName: string | null;
  xMm: number;
  yMm: number;
  measuredMm: number | null;
  limitMm: number | null;
  /** Estimated loop inductance when relevant. */
  loopNh: number | null;
  risk: number;
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
  suggestion: string;
  refDes?: string;
  /** Nearest decap refDes for load findings. */
  capRefDes?: string;
}

export interface PdnRailSummary {
  rail: string;
  loads: number;
  loadPins: number;
  decaps: number;
  bulkCaps: number;
  hfCaps: number;
  midCaps: number;
  unknownCaps: number;
  /** Sum of parsed capacitances (farads); null when none parsed. */
  knownCapacitanceF: number | null;
  worstLoadDistanceMm: number | null;
  medianLoadDistanceMm: number | null;
  loadsWithoutCap: number;
}

export interface PdnAuditResult {
  findings: PdnFinding[];
  /** Null when no load rails were identified (nothing to score —
   *  a perfect 100 would be false assurance). */
  score: number | null;
  counts: Record<PdnSeverity, number>;
  byCategory: Record<PdnCategory, number>;
  rails: PdnRailSummary[];
  stats: {
    rails: number; loads: number; loadRails: number;
    decaps: number; capacitors: number; removedDecaps: number;
    truncated: boolean; whatIf: boolean;
    totalFindings?: number; shownFindings?: number;
  };
  caveats: string[];
  thresholds: PdnThresholds;
}

/** Parse capacitance from a part/value string. Returns farads or
 *  null. Handles 100nF, 0.1uF, 10µF, 4700pF, 10u/16V, 4u7 / 4n7 /
 *  0u1 (European R-notation), 1mF. Bare EIA codes (104) are
 *  deliberately NOT parsed — too ambiguous inside manufacturer
 *  part numbers. Implausible matches are skipped and scanning
 *  continues (a leading "104F" code must not hide a later 100nF);
 *  the farad/mF units are anchored so MPN fragments like "ABC1F"
 *  or "100MF16V" (tolerance code) do not parse as bulk. */
export function parseCapacitanceF(rawText: string): number | null {
  if (!rawText) return null;
  // Thousands separators: "4,700uF" is 4700 uF, not 700 uF. Only
  // strip when the group is followed by a capacitance unit or
  // end-of-string, so "0603,100nF" (package,value) is untouched.
  const text = rawText.replace(
    /(?<![0-9])([1-9]\d{0,2}(?:[,_]\d{3})+)(?=[\s_-]*(?:pf|nf|uf|µf|μf|mf|f|p|n|u|µ|μ)(?![a-z])|\.\d+[\s_-]*(?:pf|nf|uf|µf|μf|mf|f|p|n|u|µ|μ)(?![a-z])|\s*$)/gi,
    (m) => m.replace(/[,_]/g, ''));
  const plausible = (f: number) => f >= 1e-13 && f <= 10;
  // R-notation: 4u7 = 4.7uF, 0u1 = 0.1uF, 4n7 = 4.7nF.
  const rNotation = /(?:^|[^0-9a-z])(\d+)([pnuµμ])(\d)(?![0-9])/gi;
  for (let m = rNotation.exec(text); m; m = rNotation.exec(text)) {
    const unit = m[2].toLowerCase();
    const scale = unit === 'p' ? 1e-12 : unit === 'n' ? 1e-9 : 1e-6;
    const f = Number(`${m[1]}.${m[3]}`) * scale;
    if (plausible(f)) return f;
  }
  const withUnit = /(\d+(?:\.\d+)?|\.\d+)[\s_-]*(pf|nf|uf|µf|μf)(?![a-z])/gi;
  for (let m = withUnit.exec(text); m; m = withUnit.exec(text)) {
    // "0R1uF" is resistor R-notation (0.1 ohm), not 1 uF.
    if (/\d[rR]$/.test(text.slice(0, m.index))) continue;
    const unit = m[2].toLowerCase();
    const scale = unit.startsWith('p') ? 1e-12
      : unit.startsWith('n') ? 1e-9 : 1e-6;
    const f = Number(m[1]) * scale;
    if (plausible(f)) return f;
  }
  // mF / F only as explicit standalone units (case-sensitive mF).
  const milli = /(\d+(?:\.\d+)?|\.\d+)[\s_-]*mF(?![a-zA-Z])/g;
  for (let m = milli.exec(text); m; m = milli.exec(text)) {
    const f = Number(m[1]) * 1e-3;
    if (plausible(f)) return f;
  }
  const farad = /(?:^|[^0-9a-zA-Z])(\d+(?:\.\d+)?|\.\d+)[\s_-]*F(?![a-zA-Z])/g;
  for (let m = farad.exec(text); m; m = farad.exec(text)) {
    const f = Number(m[1]);
    if (plausible(f)) return f;
  }
  // Bare unit letter: 100n, 10u/16V, 10u-0603, 10u) — but not 100nH.
  const bare = /(\d+(?:\.\d+)?|\.\d+)[\s_-]*(p|n|u|µ|μ)(?=[\s,/\-_)]|$)/gi;
  for (let m = bare.exec(text); m; m = bare.exec(text)) {
    const unit = m[2].toLowerCase();
    const scale = unit === 'p' ? 1e-12 : unit === 'n' ? 1e-9 : 1e-6;
    const f = Number(m[1]) * scale;
    if (plausible(f)) return f;
  }
  return null;
}

export type CapClass = 'bulk' | 'hf' | 'mid' | 'unknown';

/** Classify a decap as bulk/HF from parsed value, else package. */
export function classifyCap(
  part: string, packageRef: string,
): { capClass: CapClass; capacitanceF: number | null; confidence: 'high' | 'low' } {
  const capacitanceF = parseCapacitanceF(`${part} ${packageRef}`);
  if (capacitanceF !== null) {
    return {
      capacitanceF, confidence: 'high',
      // Epsilon: 100nF parses as 1.0000000000000001e-7.
      capClass: capacitanceF >= 0.99e-6 ? 'bulk' : capacitanceF <= 1.01e-7 ? 'hf' : 'mid',
    };
  }
  const hay = `${part} ${packageRef}`.toLowerCase();
  if (/electrolytic|tantalum|polymer|can\b|radial/.test(hay)) {
    return { capClass: 'bulk', capacitanceF: null, confidence: 'low' };
  }
  // Small chip packages (imperial + metric, vendor-prefixed like
  // SMC0402 / C0603) are usually HF ceramics. 0805+ is ambiguous
  // (10 uF 0805 is common bulk), so it stays unknown.
  if (/(0201|0402|0603|0603|1005|1608)(?![0-9])/.test(hay)) {
    return { capClass: 'hf', capacitanceF: null, confidence: 'low' };
  }
  return { capClass: 'unknown', capacitanceF: null, confidence: 'low' };
}

interface Decap {
  key: string;
  refDes: string;
  stepInstance?: string;
  rail: string;
  groundNet: string;
  powerPads: IpcPadFeature[];
  groundPads: IpcPadFeature[];
  capClass: CapClass;
  capacitanceF: number | null;
  classConfidence: 'high' | 'low';
  removed: boolean;
  packageRef: string;
  partRef: string;
  /** Ground net is earth/chassis/shield: a Y-cap return, not a
   *  circuit-ground return (unless the load grounds there). */
  chassisReturn: boolean;
  arrayElement?: boolean;
  returnPad: IpcPadFeature | null;
  /** Ground pad to nearest plated ground via reaching its layer,
   *  or 0 when the pad sits in a same-net ground pour. Null when
   *  no return path was found. */
  returnStubMm: number | null;
}

interface LoadRail {
  key: string;
  refDes: string;
  stepInstance?: string;
  rail: string;
  pins: IpcPadFeature[];
  groundNets: Set<string>;
  x: number; y: number;
  layerName: string | null;
}

const dist = (ax: number, ay: number, bx: number, by: number) =>
  Math.hypot(ax - bx, ay - by);

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function runPdnDecouplingAudit(
  geometry: IpcBoardGeometry | null,
  options: PdnOptions = {},
): PdnAuditResult {
  const thresholds: PdnThresholds = { ...PDN_DEFAULT_THRESHOLDS, ...options.thresholds };
  // Sanitize: non-finite / non-positive fall back to defaults;
  // severe never below warn (mirrors EMC threshold handling).
  for (const k of Object.keys(thresholds) as Array<keyof PdnThresholds>) {
    const v = thresholds[k];
    thresholds[k] = (!Number.isFinite(v) || v < 0
      || (v === 0 && k !== 'minCapsPerLoad'))
      ? PDN_DEFAULT_THRESHOLDS[k]
      : Math.min(v, PDN_THRESHOLD_CAPS[k]);
  }
  thresholds.capSevereMm = Math.max(thresholds.capSevereMm, thresholds.capWarnMm);
  thresholds.loopSevereNh = Math.max(thresholds.loopSevereNh, thresholds.loopWarnNh);
  thresholds.returnSevereMm = Math.max(thresholds.returnSevereMm, thresholds.returnWarnMm);
  const maxFindings = Number.isFinite(options.maxFindings)
    ? Math.max(1, Math.min(5000, Math.floor(options.maxFindings!)))
    : 500;
  const removed = options.removedRefDes ?? new Set<string>();
  const tagSet = (nets?: readonly string[]) => new Set(
    (nets ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean));
  const tags: EmcNetTags = {
    ground: tagSet(options.groundNets),
    power: tagSet(options.powerNets),
    signal: tagSet(options.signalNets),
  };
  const classCache = new Map<string, ReturnType<typeof classifyEmcNet>>();
  const classify = (net: string) => {
    let c = classCache.get(net);
    if (!c) { c = classifyEmcNet(net, tags); classCache.set(net, c); }
    return c;
  };

  const caveats: string[] = [
    'Heuristic decoupling audit — not a PDN impedance simulation or compliance verdict.',
    'Net classes are name/tag based; capacitance parsed from part strings when present, else package-class inference.',
    'Distances are straight-line pad-to-pad; loop inductance is a relative estimate (~0.6 nH/mm + via transitions).',
    'Virtual jumpers are not modelled; what-if removals are.',
    'Rails split by ferrite/0-ohm/net-tie are aliased when the link component is identifiable; unidentified splits can make a decoupled rail look bare (confidence is downgraded when load and decap rail sets are disjoint).',
  ];
  const result: PdnAuditResult = {
    findings: [], score: null,
    counts: { info: 0, warning: 0, severe: 0 },
    byCategory: Object.fromEntries(PDN_CATEGORIES.map((c) => [c, 0])) as Record<PdnCategory, number>,
    rails: [],
    stats: {
      rails: 0, loads: 0, loadRails: 0, decaps: 0, capacitors: 0,
      removedDecaps: 0, truncated: false, whatIf: removed.size > 0,
    },
    caveats, thresholds,
  };
  if (!geometry) {
    caveats.push('No parsed IPC geometry — load a board first.');
    return result;
  }

  /* Component pads grouped by refDes+panel instance: repeat
   * instances share a refDes, and merging them would invent
   * multi-net caps / phantom load pins at other instances. */
  const instKey = (refDes: string, stepInstance?: string) =>
    `${refDes}|${stepInstance ?? ''}`;
  const padsByKey = new Map<string, IpcPadFeature[]>();
  for (const pad of geometry.pads) {
    if (!pad.componentRef) continue;
    const k = instKey(pad.componentRef, pad.stepInstance);
    const arr = padsByKey.get(k) ?? [];
    arr.push(pad);
    padsByKey.set(k, arr);
  }
  const compByKey = new Map<string, (typeof geometry.components)[number]>();
  for (const c of geometry.components) {
    const k = instKey(c.refDes, c.stepInstance);
    if (!compByKey.has(k)) compByKey.set(k, c);
  }
  const keySet = new Set<string>([...padsByKey.keys(), ...compByKey.keys()]);
  const refOfKey = (k: string) => k.slice(0, k.lastIndexOf('|'));

  /* Net aliases: rails split by ferrite / 0-ohm / jumper / net-tie
   * are one DC rail for decoupling. Union-find over power-power
   * and ground-ground link components; canonical display name is
   * the shortest non-FILT alias (GND wins for grounds). Case and
   * whitespace variants also collapse. */
  const aliasParent = new Map<string, string>();
  const aliasNames = new Map<string, string[]>();
  const netKey = (net: string) => net.trim().toLowerCase();
  const aliasFind = (k: string): string => {
    let root = k;
    while (aliasParent.get(root) && aliasParent.get(root) !== root) {
      root = aliasParent.get(root)!;
    }
    aliasParent.set(k, root);
    return root;
  };
  const aliasUnion = (a: string, b: string) => {
    const ra = aliasFind(netKey(a)); const rb = aliasFind(netKey(b));
    if (ra !== rb) aliasParent.set(rb, ra);
  };
  for (const key of keySet) {
    const refDes = refOfKey(key);
    if (removed.has(refDes)) continue; // removed link splits the rail
    const comp = compByKey.get(key);
    const prefix = (/^[A-Za-z]+/.exec(refDes)?.[0] ?? '').toUpperCase();
    const part = `${comp?.part ?? ''} ${comp?.packageRef ?? ''}`
      .toLowerCase()
      .replace(/(?<![0-9])([1-9]\d{0,2}(?:[,_]\d{3})+)(?![0-9])/g,
        (m) => m.replace(/[,_]/g, ''))
      .replace(/_+/g, ' ');
    // Zero-value link only when the zero is the whole value:
    // "100 ohm" / "10R" / "0.1 ohm" / "0.47uH" are HF isolation,
    // not rail aliases.
    const zeroValue = /(?<![0-9.])0(r0+[jfkmb]?(?![0-9a-z])|\.0+\s*(ohm|ω|r(?![0-9a-z]))|r(?![0-9a-z])|[\s_-]*(ohm|ω))/.test(part)
      || /(?<![0-9.])0{3}[jfkmb]?(?![0-9a-z])/.test(part)
      || ((prefix === 'R' || prefix === 'L')
        && /^(0(r0+[jfkmb]?|\s*(ohm|ω|r)?)?|0{2,}r?)(\s|$)/.test(part.trim()));
    // A secondary spec must not alias: inductor DCR ("10uH DCR
    // 0.0 ohm", R-notation "4u7"), cap ESR, winding/contact
    // resistance, or a nonzero resistance value present.
    const inductanceVeto = /\d\s*(uh|nh|mh|µh|μh|h)\b|henry/.test(part)
      || /\d[pnuµμ]\d/.test(part);
    const resistanceVeto = /(?<![0-9.])[1-9]\d*(\.\d+)?[\s_-]*(ohm|ω)/.test(part)
      || /(?:[1-9]\d*\.\d+|0\.\d*[1-9]\d*|\.\d*[1-9]\d*)[\s_-]*((m[\s_-]?)?ohms?|milliohm|m[\s_-]*ω|ω)/.test(part)
      || /(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)[\s_-]*(mohm|milliohm|mω)/.test(part)
      || /\b[1-9]\d*(?:\.\d+)?[rkm](?:\d+)?\b|0r[1-9]/.test(part)
      || /(?:[1-9]\d*(?:\.\d+)?[\s_-]*m[rω](?:\d+)?|0[\s_-]*mr[1-9])\b/.test(part)
      || /(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)[\s_-]*(?:milli|micro)[\s_-]?(?:ohms?|ω)(?![a-z])/.test(part)
      || /(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)[\s_-]*(?:milli|micro)[\s_-]?r(?![a-z])/.test(part)
      || /[1-9]\d*(?:\.\d+)?[\s_-]+m[\s_-]*(?:ohms?|ω)(?![a-z])/.test(part)
      || /(?:[1-9]\d*(?:\.\d+)?|0?\.\d*[1-9]\d*)[\s_-]*(?:[uµμ][\s_-]?(?:ohms?|ω)|[uµμ]r(?![a-z]))/.test(part)
      || /0r0*[1-9]|0[\s_-]*mr0*[1-9]/.test(part);
    const valueVeto = inductanceVeto || resistanceVeto
      || /\b(dcr|esr|winding|contact)\b/.test(part);
    const nonLinkPrefix = ['D', 'C', 'CA', 'CP', 'CAP', 'BC', 'EC', 'TC', 'SC', 'CN', 'Q', 'U', 'IC', 'LED', 'CR', 'T', 'TR', 'SW', 'K', 'VR', 'X', 'J', 'TP']
      .includes(prefix);
    const isLink = (prefix === 'FB' && !inductanceVeto)
      || ((prefix === 'JP' || prefix === 'NT') && !valueVeto)
      || (/ferrite|bead/.test(part) && !nonLinkPrefix && !inductanceVeto
        && !((prefix === 'R' || prefix === 'RN') && resistanceVeto))
      || (/jumper|net[ -]?tie/.test(part) && !nonLinkPrefix && !valueVeto)
      || (zeroValue && !nonLinkPrefix && !valueVeto);
    if (!isLink) continue;
    const nets = [...new Set((padsByKey.get(key) ?? [])
      .map((p) => p.net?.trim()).filter(Boolean) as string[])];
    if (nets.length === 3) {
      // 3-terminal ferrite: two power terminals + ground.
      const pw = nets.filter((n) => classify(n) === 'power');
      if (pw.length === 2) aliasUnion(pw[0], pw[1]);
      continue;
    }
    if (nets.length !== 2) continue;
    const [a, b] = nets;
    const ca = classify(a); const cb = classify(b);
    if ((ca === 'power' && cb === 'power') || (ca === 'ground' && cb === 'ground')) {
      aliasUnion(a, b);
    }
  }
  const canonNet = (net: string): string => {
    const trimmed = net.trim();
    const root = aliasFind(netKey(trimmed));
    let names = aliasNames.get(root);
    if (!names) { names = []; aliasNames.set(root, names); }
    if (!names.includes(trimmed)) names.push(trimmed);
    const sorted = [...names].sort((a, b) =>
      Number(/filt/i.test(a)) - Number(/filt/i.test(b))
      || a.length - b.length || a.localeCompare(b));
    return classify(trimmed) === 'ground' && names.some((n) => /^gnd$/i.test(n))
      ? names.find((n) => /^gnd$/i.test(n))! : sorted[0];
  };
  // Pre-register every net name so the canonical alias is stable
  // regardless of which side of a ferrite split is seen first.
  for (const pad of geometry.pads) if (pad.net?.trim()) canonNet(pad.net);
  for (const h of geometry.holes) if (h.net?.trim()) canonNet(h.net);
  for (const poly of geometry.polygons ?? []) {
    if (poly.net?.trim()) canonNet(poly.net);
  }
  // Component-to-component matching is instance-strict: the
  // identity-transform panel instance has no stepInstance and must
  // not borrow another instance's decap. Board-level copper
  // (vias/pours without an instance) may serve any instance.
  const instanceMatch = (a?: string, b?: string) => a === b;
  const copperInstanceMatch = (a?: string, b?: string) =>
    !a || !b || a === b;

  /* Ground return points: plated holes/vias only (component pads
   * are endpoints, not plane returns — a neighboring cap's ground
   * pad must not mask a missing via). Span must reach the cap
   * pad's layer; vendor layer aliases resolve via the shared
   * span resolver. Deduped by XY+net+instance; grid-indexed. */
  const layers = geometry.conductorLayers;
  const layerIndexOf = (name?: string): number => {
    if (!name) return -1;
    const exact = layers.findIndex((l) => l.toLowerCase() === name.trim().toLowerCase());
    if (exact >= 0) return exact;
    const span = resolveSpanLayers(name, name, layers);
    if (span.layers?.length === 1) return layers.indexOf(span.layers[0]);
    return -1;
  };
  interface GroundPt {
    x: number; y: number; lo: number | null; hi: number | null;
    stepInstance?: string;
  }
  const groundGridByNet = new Map<string, Map<string, GroundPt[]>>();
  const groundCountByNet = new Map<string, number>();
  const seenGroundPt = new Set<string>();
  const addGroundPt = (net: string, pt: GroundPt) => {
    const canon = canonNet(net);
    const dedupe = `${canon}|${pt.x.toFixed(3)},${pt.y.toFixed(3)}|${pt.stepInstance ?? ''}|${pt.lo}-${pt.hi}`;
    if (seenGroundPt.has(dedupe)) return;
    seenGroundPt.add(dedupe);
    let grid = groundGridByNet.get(canon);
    if (!grid) { grid = new Map(); groundGridByNet.set(canon, grid); }
    const cell = `${Math.floor(pt.x / 5)},${Math.floor(pt.y / 5)}`;
    const arr = grid.get(cell) ?? [];
    arr.push(pt);
    grid.set(cell, arr);
    groundCountByNet.set(canon, (groundCountByNet.get(canon) ?? 0) + 1);
  };
  const spanOf = (from?: string, to?: string, fallback?: string) => {
    const span = resolveSpanLayers(from, to, layers, fallback);
    if (!span.layers?.length) return { lo: null, hi: null };
    const idx = span.layers.map((l) => layers.indexOf(l)).filter((i) => i >= 0);
    return idx.length
      ? { lo: Math.min(...idx), hi: Math.max(...idx) }
      : { lo: null, hi: null };
  };
  const removedPadPts = new Set<string>();
  if (removed.size) {
    for (const pad of geometry.pads) {
      if (pad.componentRef && removed.has(pad.componentRef)) {
        removedPadPts.add(`${pad.x.toFixed(3)},${pad.y.toFixed(3)}`);
      }
    }
  }
  for (const h of geometry.holes) {
    if (!h.net || classify(h.net) !== 'ground') continue;
    if (removedPadPts.has(`${h.x.toFixed(3)},${h.y.toFixed(3)}`)) continue;
    if (/non|npth|unplated/i.test(h.platingStatus ?? '')) continue;
    addGroundPt(h.net, {
      x: h.x, y: h.y, ...spanOf(h.fromLayer, h.toLayer),
      stepInstance: h.stepInstance,
    });
  }
  for (const pad of geometry.pads) {
    if (!pad.net || classify(pad.net) !== 'ground') continue;
    const isViaPad = !pad.componentRef || /via/i.test(pad.padUsage ?? '');
    if (!isViaPad) continue;
    if (pad.componentRef && removed.has(pad.componentRef)) continue;
    addGroundPt(pad.net, {
      x: pad.x, y: pad.y,
      ...spanOf(pad.fromLayer, pad.toLayer, pad.layerName),
      stepInstance: pad.stepInstance,
    });
  }
  /* Ground pours by layer+net for direct-pour return (stub 0) and
   * plane-pair overlap. Hole rings negate containment. */
  interface Pour {
    layerIdx: number; layerName: string; net: string;
    points: Array<{ x: number; y: number }>;
    bb: { minX: number; minY: number; maxX: number; maxY: number };
    area: number; stepInstance?: string; hash?: number; coarseHash?: number;
  }
  const pours: Pour[] = [];
  const holeRings: Pour[] = [];
  const seenPourKeys = new Set<string>();
  for (const poly of geometry.polygons ?? []) {
    if (!poly.net || poly.points.length < 3) continue;
    const idx = layerIndexOf(poly.layerName);
    if (idx < 0) continue;
    let area2 = 0;
    const bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    poly.points.forEach((pt, i) => {
      const q = poly.points[(i + 1) % poly.points.length];
      area2 += pt.x * q.y - q.x * pt.y;
      bb.minX = Math.min(bb.minX, pt.x); bb.maxX = Math.max(bb.maxX, pt.x);
      bb.minY = Math.min(bb.minY, pt.y); bb.maxY = Math.max(bb.maxY, pt.y);
    });
    const pour: Pour = {
      layerIdx: idx, layerName: layers[idx], net: canonNet(poly.net),
      points: poly.points, bb, area: Math.abs(area2) / 2,
      stepInstance: poly.stepInstance,
    };
    let hash = 0x811c9dc5;
    let coarseHash = 0x811c9dc5;
    for (const pt of poly.points) {
      hash = Math.imul(hash ^ Math.round(pt.x * 1000), 0x01000193);
      hash = Math.imul(hash ^ Math.round(pt.y * 1000), 0x01000193);
      coarseHash = Math.imul(coarseHash ^ Math.round(pt.x), 0x01000193);
      coarseHash = Math.imul(coarseHash ^ Math.round(pt.y), 0x01000193);
    }
    const dedupeKey = `${poly.isHole ? 'h' : 'p'}|${pour.layerIdx}|${pour.net}|${
      pour.stepInstance ?? ''}|${poly.points.length}|${hash >>> 0}`;
    if (seenPourKeys.has(dedupeKey)) continue;
    seenPourKeys.add(dedupeKey);
    pour.hash = hash >>> 0;
    pour.coarseHash = coarseHash >>> 0;
    if (poly.isHole) holeRings.push(pour);
    else pours.push(pour);
  }
  // Hole rings indexed by layer+net+10mm cell (board-sized rings
  // to a small always-checked list): a linear scan per inPour call
  // is O(samples x rings) on pour-heavy boards.
  const holeRingGrid = new Map<string, Pour[]>();
  const bigHoleRings = new Map<string, Pour[]>();
  for (const h of holeRings) {
    const base = `${h.layerIdx}|${h.net}`;
    const c0x = Math.floor(h.bb.minX / 10); const c1x = Math.floor(h.bb.maxX / 10);
    const c0y = Math.floor(h.bb.minY / 10); const c1y = Math.floor(h.bb.maxY / 10);
    if ((c1x - c0x + 1) * (c1y - c0y + 1) > 64) {
      const arr = bigHoleRings.get(base) ?? [];
      arr.push(h);
      bigHoleRings.set(base, arr);
      continue;
    }
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cy = c0y; cy <= c1y; cy++) {
        const k = `${base}|${cx},${cy}`;
        const arr = holeRingGrid.get(k) ?? [];
        arr.push(h);
        holeRingGrid.set(k, arr);
      }
    }
  }
  // Y-bucketed edge index per pour so containment is sublinear in
  // vertex count (near-duplicate many-vertex pours otherwise make
  // every via/sample scan the whole ring).
  interface EdgeIndex {
    bh: number;
    buckets: Map<number, Array<[number, number, number, number]>>;
    always: Array<[number, number, number, number]>;
  }
  const edgeIndexCache = new Map<Pour, EdgeIndex | null>();
  const ringContains = (pour: Pour, x: number, y: number): boolean => {
    const pts = pour.points;
    if (pts.length < 3) return false;
    if (pts.length <= 32) return pointInRing(x, y, pts);
    let idx = edgeIndexCache.get(pour);
    if (idx === undefined) {
      const bh = Math.max(0.5, (pour.bb.maxY - pour.bb.minY) / 32);
      idx = { bh, buckets: new Map(), always: [] };
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const edge: [number, number, number, number] =
          [pts[i].x, pts[i].y, pts[j].x, pts[j].y];
        const b0 = Math.floor(Math.min(edge[1], edge[3]) / bh);
        const b1 = Math.floor(Math.max(edge[1], edge[3]) / bh);
        if (b1 - b0 > 64) { idx.always.push(edge); continue; }
        for (let b = b0; b <= b1; b++) {
          const list = idx.buckets.get(b) ?? [];
          list.push(edge);
          idx.buckets.set(b, list);
        }
      }
      edgeIndexCache.set(pour, idx);
    }
    if (!idx) return pointInRing(x, y, pts);
    let inside = false;
    const test = (e: [number, number, number, number]) => {
      if ((e[1] > y) !== (e[3] > y)
        && x < ((e[2] - e[0]) * (y - e[1])) / (e[3] - e[1]) + e[0]) {
        inside = !inside;
      }
    };
    for (const e of idx.buckets.get(Math.floor(y / idx.bh)) ?? []) test(e);
    for (const e of idx.always) test(e);
    return inside;
  };
  const inPour = (pour: Pour, x: number, y: number) => {
    if (!(x >= pour.bb.minX && x <= pour.bb.maxX && y >= pour.bb.minY
      && y <= pour.bb.maxY && ringContains(pour, x, y))) return false;
    const base = `${pour.layerIdx}|${pour.net}`;
    const cellRings = holeRingGrid.get(
      `${base}|${Math.floor(x / 10)},${Math.floor(y / 10)}`) ?? [];
    const bigRings = bigHoleRings.get(base) ?? [];
    const rings = bigRings.length ? [...cellRings, ...bigRings] : cellRings;
    return !rings.some((h) => copperInstanceMatch(h.stepInstance, pour.stepInstance)
      && x >= h.bb.minX && x <= h.bb.maxX && y >= h.bb.minY
      && y <= h.bb.maxY && ringContains(h, x, y));
  };
  // Spatial index over pours (10 mm cells by layer) so return-stub and
  // plane-pair queries do not scan every pour fragment per cap /
  // per sample point.
  const pourGrid = new Map<string, Pour[]>();
  // Pours covering many cells go to a per-layer big list checked
  // with bbox-reject + short-circuit; putting board-sized pours
  // in every cell makes each cell list huge on split-plane boards.
  const bigPoursByLayer = new Map<number, Pour[]>();
  for (const pour of pours) {
    const c0x = Math.floor(pour.bb.minX / 10); const c1x = Math.floor(pour.bb.maxX / 10);
    const c0y = Math.floor(pour.bb.minY / 10); const c1y = Math.floor(pour.bb.maxY / 10);
    if ((c1x - c0x + 1) * (c1y - c0y + 1) > 64) {
      const arr = bigPoursByLayer.get(pour.layerIdx) ?? [];
      arr.push(pour);
      bigPoursByLayer.set(pour.layerIdx, arr);
      continue;
    }
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cy = c0y; cy <= c1y; cy++) {
        const k = `${pour.layerIdx}|${cx},${cy}`;
        const arr = pourGrid.get(k) ?? [];
        arr.push(pour);
        pourGrid.set(k, arr);
      }
    }
  }
  const poursAt = (layerIdx: number, x: number, y: number): Pour[] => {
    const cell = pourGrid.get(
      `${layerIdx}|${Math.floor(x / 10)},${Math.floor(y / 10)}`) ?? [];
    const big = bigPoursByLayer.get(layerIdx) ?? [];
    return big.length ? [...cell, ...big] : cell;
  };
  /** Short-circuit ground coverage at a point (no per-sample
   *  candidate-list allocation). */
  const groundCoveredAt = (
    adjLayers: number[], bigGrounds: Pour[], rp: Pour, x: number, y: number,
  ): boolean => {
    for (const li of adjLayers) {
      const cell = pourGrid.get(
        `${li}|${Math.floor(x / 10)},${Math.floor(y / 10)}`) ?? [];
      for (const gp of cell) {
        if (classify(gp.net) === 'ground'
          && copperInstanceMatch(gp.stepInstance, rp.stepInstance)
          && inPour(gp, x, y)) return true;
      }
    }
    for (const gp of bigGrounds) {
      if (x < gp.bb.minX || x > gp.bb.maxX || y < gp.bb.minY || y > gp.bb.maxY) continue;
      if (inPour(gp, x, y)) return true;
    }
    return false;
  };
  // Precomputed populated-cell coordinates per ground net so the
  // expanding-radius search does not re-split cell keys per cap.
  const groundCellsByNet = new Map<string, Array<{ cx: number; cy: number; pts: GroundPt[] }>>();
  for (const [net, grid] of groundGridByNet) {
    groundCellsByNet.set(net, [...grid.entries()].map(([k, pts]) => {
      const [cx, cy] = k.split(',').map(Number);
      return { cx, cy, pts };
    }));
  }
  const viaExistsCache = new Map<string, boolean>();
  const viaExistsInPour = (
    pour: Pour, net: string, spanOk: (pt: GroundPt) => boolean,
    spanKey: string,
  ): boolean => {
    const key = `${pour.layerIdx}|${net}|${pour.stepInstance ?? ''}|${pour.points.length}|${pour.hash ?? 0}|${spanKey}`;
    const cached = viaExistsCache.get(key);
    if (cached !== undefined) return cached;
    let found = false;
    const grid = groundGridByNet.get(net);
    if (grid) {
      const c0x = Math.floor(pour.bb.minX / 5);
      const c1x = Math.floor(pour.bb.maxX / 5);
      const c0y = Math.floor(pour.bb.minY / 5);
      const c1y = Math.floor(pour.bb.maxY / 5);
      outer:
      for (let cx = c0x; cx <= c1x; cx++) {
        for (let cy = c0y; cy <= c1y; cy++) {
          for (const pt of grid.get(`${cx},${cy}`) ?? []) {
            if (spanOk(pt) && inPour(pour, pt.x, pt.y)) {
              found = true;
              break outer;
            }
          }
        }
      }
    }
    viaExistsCache.set(key, found);
    return found;
  };
  const returnStub = (cap: Decap): number | null => {
    const cells = groundCellsByNet.get(cap.groundNet) ?? [];
    const spanOk = (pt: GroundPt, padIdx: number) =>
      copperInstanceMatch(pt.stepInstance, cap.stepInstance)
      && !(padIdx >= 0 && pt.lo !== null && pt.hi !== null
        && (padIdx < pt.lo || padIdx > pt.hi));
    let best: number | null = null;
    let bestPad: IpcPadFeature | null = null;
    const consider = (d: number, pad: IpcPadFeature) => {
      if (best === null || d < best) { best = d; bestPad = pad; }
    };
    for (const pad of cap.groundPads) {
      if (best === 0) break;
      const padIdx = layerIndexOf(pad.layerName);
      // Pad in a same-net pour: only a tied pour is a return. An
      // isolated pour island must not read as stub 0; a via inside
      // the pour gives a small effective stub.
      if (padIdx >= 0) {
        const seenPour = new Set<string>();
        for (const pour of poursAt(padIdx, pad.x, pad.y)) {
          if (pour.net !== cap.groundNet
            || !copperInstanceMatch(pour.stepInstance, cap.stepInstance)
            || !inPour(pour, pad.x, pad.y)) continue;
          const pourKey = `${pour.layerIdx}|${pour.net}|${
            pour.stepInstance ?? ''}|${pour.points.length}|${pour.hash ?? 0}`;
          if (seenPour.has(pourKey)) continue;
          seenPour.add(pourKey);
          // In-pour vias computed once per pour (cached); per cap
          // this is a plain nearest-distance scan, so an isolated
          // island with no tied via costs one pass total, not
          // caps x vias x pour-vertices.
          // Effective stub caps at 1mm for vias beyond 10mm, so
          // only the nearest via within 10mm matters exactly;
          // search the pour's via grid in expanding radii instead
          // of scanning every in-pour via per cap.
          const groundGrid = groundGridByNet.get(cap.groundNet);
          let viaInPour: number | null = null;
          const visitedCells = new Set<string>();
          for (const radius of [2.5, 5, 10]) {
            const c0x = Math.floor((pad.x - radius) / 5);
            const c1x = Math.floor((pad.x + radius) / 5);
            const c0y = Math.floor((pad.y - radius) / 5);
            const c1y = Math.floor((pad.y + radius) / 5);
            for (let cx = c0x; cx <= c1x; cx++) {
              for (let cy = c0y; cy <= c1y; cy++) {
                const cellKey = `${cx},${cy}`;
                if (visitedCells.has(cellKey)) continue;
                visitedCells.add(cellKey);
                for (const pt of groundGrid?.get(cellKey) ?? []) {
                  if (!spanOk(pt, padIdx)) continue;
                  const d = dist(pad.x, pad.y, pt.x, pt.y);
                  if (viaInPour !== null && d >= viaInPour) continue;
                  if (!inPour(pour, pt.x, pt.y)) continue;
                  viaInPour = d;
                }
              }
            }
            if (viaInPour !== null && viaInPour <= radius) break;
          }
          if (viaInPour !== null) consider(Math.min(1, viaInPour * 0.1), pad);
          else if (viaExistsInPour(pour, cap.groundNet,
            (pt) => spanOk(pt, padIdx),
            `${padIdx}|${cap.stepInstance ?? ''}`)) consider(1, pad);
          if (best !== null && best <= 0.05) break;
        }
      }
      if (!cells.length) continue;
      const grid = groundGridByNet.get(cap.groundNet);
      const visited = new Set<string>();
      for (const radius of [5, 10, 20, 40, 80, 160, 320, 640, 1280]) {
        const c0x = Math.floor((pad.x - radius) / 5);
        const c1x = Math.floor((pad.x + radius) / 5);
        const c0y = Math.floor((pad.y - radius) / 5);
        const c1y = Math.floor((pad.y + radius) / 5);
        const bboxCells = (c1x - c0x + 1) * (c1y - c0y + 1);
        if (grid && bboxCells <= grid.size * 2) {
          for (let cx = c0x; cx <= c1x; cx++) {
            for (let cy = c0y; cy <= c1y; cy++) {
              const key = `${cx},${cy}`;
              if (visited.has(key)) continue;
              visited.add(key);
              for (const pt of grid.get(key) ?? []) {
                if (!spanOk(pt, padIdx)) continue;
                consider(dist(pad.x, pad.y, pt.x, pt.y), pad);
              }
            }
          }
        } else {
          for (const cell of cells) {
            if (cell.cx < c0x || cell.cx > c1x || cell.cy < c0y || cell.cy > c1y) continue;
            const key = `${cell.cx},${cell.cy}`;
            if (visited.has(key)) continue;
            visited.add(key);
            for (const pt of cell.pts) {
              if (!spanOk(pt, padIdx)) continue;
              consider(dist(pad.x, pad.y, pt.x, pt.y), pad);
            }
          }
        }
        if (best !== null && best <= radius) break;
      }
    }
    cap.returnPad = bestPad;
    return best;
  };
  /* Capacitors: decaps are power-to-ground (multi-terminal and
   * array parts decompose into power/ground pad pairs); others
   * are reported only when a power/ground net is involved
   * (signal-signal AC coupling is legitimate and silent). */
  const findings: PdnFinding[] = [];
  let seq = 0;
  const push = (f: Omit<PdnFinding, 'id'>) => {
    seq += 1;
    findings.push({ ...f, id: `pdn-${seq}` });
  };
  const decaps: Decap[] = [];
  let capacitorCount = 0;
  const CHASSIS_RE = /(^|[_-])(earth|chassis|shield|frame|chs|fg|pe|safety|case|shell|metal|enclosure)(gnd)?([_-]|$|\d)|^(fgnd|egnd|chgnd|chassisgnd|earthgnd|shieldgnd)\d*$|(^|[_-])(e|ch)[_-]gnd\d*$/i;
  const groundTagRes = [...(tags.ground ?? [])]
    .filter((pat) => pat.includes('*'))
    .map((pat) => new RegExp(`^${pat.split('*')
      .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`));
  const tagMatchesGround = (net: string) => {
    const key = net.trim().toLowerCase();
    return (tags.ground?.has(key) ?? false)
      || groundTagRes.some((re) => re.test(key));
  };
  for (const key of [...keySet].sort()) {
    const refDes = refOfKey(key);
    const comp = compByKey.get(key);
    // Collapse padstack duplicates to terminals (xy+net), preferring
    // the component-side layer so TH terminals count once.
    const terminalByKey = new Map<string, IpcPadFeature>();
    for (const pd of padsByKey.get(key) ?? []) {
      const pk = `${pd.x.toFixed(3)},${pd.y.toFixed(3)}|${pd.net ? canonNet(pd.net) : ''}`;
      const existing = terminalByKey.get(pk);
      if (!existing) { terminalByKey.set(pk, pd); continue; }
      const side = comp?.side;
      const prefer = (layer: string) => layer === comp?.layerRef
        || (side === 'TOP' && /top/i.test(layer))
        || (side === 'BOTTOM' && /bot/i.test(layer));
      if (!prefer(existing.layerName ?? '') && prefer(pd.layerName ?? '')) {
        terminalByKey.set(pk, pd);
      }
    }
    const pads = [...terminalByKey.values()];
    if (!isCapacitorComponent(refDes, comp?.part ?? '', comp?.packageRef ?? '')) continue;
    if (!removed.has(refDes)) capacitorCount += 1;
    const stepInstance = comp?.stepInstance ?? pads[0]?.stepInstance;
    const padsByNet = new Map<string, IpcPadFeature[]>();
    for (const p of pads) {
      if (!p.net?.trim()) continue;
      const canon = canonNet(p.net);
      const arr = padsByNet.get(canon) ?? [];
      arr.push(p);
      padsByNet.set(canon, arr);
    }
    const nets = [...padsByNet.keys()];
    const powerNets = nets.filter((n) => classify(n) === 'power');
    const groundNets = nets.filter((n) => classify(n) === 'ground');
    const firstPad = pads.find((p) => p.net?.trim()) ?? pads[0];
    if (!powerNets.length || !groundNets.length) {
      if (!removed.has(refDes) && firstPad) {
        if (nets.length <= 1) {
          const missingNet = pads.some((p) => !p.net?.trim());
          push({
            category: 'cap-misconnected',
            severity: missingNet && nets.length === 1 ? 'info' : 'warning',
            netName: nets[0] ?? 'NO_NET',
            layerName: firstPad.layerName, xMm: firstPad.x, yMm: firstPad.y,
            measuredMm: null, limitMm: null, loopNh: null, risk: 45,
            confidence: 'high',
            evidence: nets.length === 1
              ? `${refDes} has both terminals on ${nets[0]} — shorted/misplaced capacitor, decouples nothing.`
              : `${refDes} has no connected nets in the export — unconnected capacitor.`,
            suggestion: 'Check placement/net assignment; a decap must span rail to ground.',
            refDes,
          });
        } else {
          const involvesRail = nets.some((n) => {
            const c = classify(n);
            return c === 'power' || c === 'ground';
          });
          const allSignalish = nets.every((n) => {
            const c = classify(n);
            return c === 'signal' || c === 'high-speed';
          });
          if (involvesRail && !allSignalish) {
            const railRail = powerNets.length >= 2;
            push({
              category: 'cap-misconnected', severity: 'info',
              netName: powerNets[0] ?? nets[0],
              layerName: firstPad.layerName, xMm: firstPad.x, yMm: firstPad.y,
              measuredMm: null, limitMm: null, loopNh: null, risk: 20,
              confidence: 'low',
              evidence: railRail
                ? `${refDes} connects ${nets.join(' to ')} — possible rail-to-rail/bootstrap decap; not counted as rail-to-ground decoupling.`
                : `${refDes} connects ${nets.map((n) => `${n} (${classify(n)})`).join(' to ')} — not a power-to-ground decap.`,
              suggestion: 'Confirm intent (AC coupling / rail-to-rail / snubber / reset) or rewire to the rail ground.',
              refDes,
            });
          }
        }
      }
      continue;
    }
    const { capClass, capacitanceF, confidence } = classifyCap(
      comp?.part ?? '', comp?.packageRef ?? '');
    const distinctPins = new Set(pads.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}|${p.net ? canonNet(p.net) : ''}`)).size;
    for (const rail of powerNets) {
      const powerPads = padsByNet.get(rail)!;
      // Nearest ground net to this rail's pads.
      let groundNet = groundNets[0];
      let bestGroundD = Infinity;
      for (const gn of groundNets) {
        for (const pp of powerPads) {
          for (const gp of padsByNet.get(gn)!) {
            const d = dist(pp.x, pp.y, gp.x, gp.y);
            if (d < bestGroundD) { bestGroundD = d; groundNet = gn; }
          }
        }
      }
      const groundPads = padsByNet.get(groundNet)!;
      const makeDecap = (
        pp: IpcPadFeature[], gp: IpcPadFeature[], suffix: string,
        arrayElement = false,
      ) => {
        const decap: Decap = {
          key: `${key}${suffix}`, refDes, stepInstance, rail, groundNet,
          powerPads: pp, groundPads: gp,
          capClass,
          capacitanceF: capacitanceF === null ? null
            : capacitanceF / powerNets.length,
          classConfidence: confidence,
          removed: removed.has(refDes), returnStubMm: null,
          packageRef: comp?.packageRef ?? '', partRef: comp?.part ?? '',
          chassisReturn: CHASSIS_RE.test(groundNet)
            && !tagMatchesGround(groundNet),
          arrayElement,
          returnPad: null,
        };
        decap.returnStubMm = returnStub(decap);
        decaps.push(decap);
      };
      const arrayLike = /^(CA|CN)\d/i.test(refDes)
        || /array|network/i.test(`${comp?.part ?? ''} ${comp?.packageRef ?? ''}`);
      if (arrayLike && distinctPins >= 4 && powerPads.length > 1 && groundPads.length > 1) {
        // Capacitor array: pair power/ground pads greedily by
        // proximity so each element counts once.
        const freeGround = [...groundPads];
        powerPads.forEach((pp, i) => {
          let gi = 0; let gd = Infinity;
          freeGround.forEach((gp, j) => {
            const d = dist(pp.x, pp.y, gp.x, gp.y);
            if (d < gd) { gd = d; gi = j; }
          });
          const gp = freeGround.splice(gi, 1)[0] ?? groundPads[0];
          makeDecap([pp], [gp], `#${rail}#${i}`, true);
        });
      } else {
        const totalPowerPads = powerNets.reduce(
          (n, rn) => n + (padsByNet.get(rn)?.length ?? 0), 0);
        const totalGroundPads = groundNets.reduce(
          (n, gn) => n + (padsByNet.get(gn)?.length ?? 0), 0);
        makeDecap(powerPads, groundPads, powerNets.length > 1 ? `#${rail}` : '',
          arrayLike && distinctPins >= 4 && totalPowerPads > 1
            && (groundPads.length > 1
              || (powerNets.length > 1
                && totalGroundPads >= powerNets.length)));
      }
    }
  }
  const activeDecaps = decaps.filter((d) => !d.removed);
  result.stats.capacitors = capacitorCount;
  result.stats.decaps = activeDecaps.length;
  result.stats.removedDecaps = decaps.length - activeDecaps.length;

  /* Loads: ICs/regulators (or >=8-pin unknown parts) with power
   * pins, grouped per rail and panel instance. */
  const loadRails: LoadRail[] = [];
  const loadKeySet = new Set<string>();
  for (const key of [...keySet].sort()) {
    const refDes = refOfKey(key);
    if (removed.has(refDes)) continue;
    const comp = compByKey.get(key);
    const seenPin = new Set<string>();
    const pads = (padsByKey.get(key) ?? []).filter((p) => {
      const pk = `${p.x.toFixed(3)},${p.y.toFixed(3)}|${p.net ? canonNet(p.net) : ''}`;
      if (seenPin.has(pk)) return false;
      seenPin.add(pk);
      return true;
    });
    if (!pads.length) continue;
    const kind = inferComponentKind(refDes, comp?.part ?? '', comp?.packageRef ?? '');
    const pinCount = new Set(pads.map((p) => p.pin ?? `${p.x},${p.y}`)).size;
    const isLoad = kind === 'ic' || (pinCount >= 8 && kind === 'unknown');
    if (!isLoad) continue;
    const byRail = new Map<string, IpcPadFeature[]>();
    const groundNets = new Set<string>();
    for (const p of pads) {
      if (!p.net?.trim()) continue;
      const c = classify(p.net);
      if (c === 'power') {
        const rail = canonNet(p.net);
        const arr = byRail.get(rail) ?? [];
        arr.push(p);
        byRail.set(rail, arr);
      } else if (c === 'ground') groundNets.add(canonNet(p.net));
    }
    for (const [rail, pins] of [...byRail.entries()].sort()) {
      loadKeySet.add(key);
      loadRails.push({
        key, refDes, stepInstance: comp?.stepInstance ?? pins[0].stepInstance,
        rail, pins, groundNets,
        x: comp?.x ?? pins[0].x, y: comp?.y ?? pins[0].y,
        layerName: comp?.layerRef ?? pins[0].layerName,
      });
    }
  }
  result.stats.loads = loadKeySet.size;
  result.stats.loadRails = loadRails.length;

  // Chassis/earth/shield Y-caps do not return load current to
  // circuit ground: they count as decaps only for loads that
  // actually ground to that net. Others are reported as info.
  const decapEligible = (d: Decap) => !d.chassisReturn
    || loadRails.some((lr) => lr.rail === d.rail
      && lr.groundNets.has(d.groundNet));
  const eligibleActive = activeDecaps.filter(decapEligible);
  result.stats.decaps = eligibleActive.length;
  for (const d of activeDecaps) {
    if (decapEligible(d)) continue;
    const gp = d.groundPads[0];
    push({
      category: 'cap-misconnected', severity: 'info',
      netName: d.rail, layerName: gp.layerName, xMm: gp.x, yMm: gp.y,
      measuredMm: null, limitMm: null, loopNh: null, risk: 20,
      confidence: 'medium',
      evidence: `${d.refDes} connects ${d.rail} to ${d.groundNet} (chassis/earth) — EMI Y-cap, not counted as circuit-ground decoupling.`,
      suggestion: 'Confirm EMI intent; add rail-to-circuit-ground decoupling at the loads.',
      refDes: d.refDes,
    });
  }
  const decapsByRail = new Map<string, Decap[]>();
  for (const d of eligibleActive) {
    const arr = decapsByRail.get(d.rail) ?? [];
    arr.push(d);
    decapsByRail.set(d.rail, arr);
  }
  const allDecapsByRail = new Map<string, Decap[]>();
  for (const d of decaps.filter(decapEligible)) {
    const arr = allDecapsByRail.get(d.rail) ?? [];
    arr.push(d);
    allDecapsByRail.set(d.rail, arr);
  }
  const loadRailNames = new Set(loadRails.map((lr) => lr.rail));
  const decapRailNames = new Set(decapsByRail.keys());
  const railsDisjoint = loadRailNames.size > 0 && decapRailNames.size > 0
    && [...loadRailNames].every((r) => !decapRailNames.has(r));

  /** A cap adequate as a load's local HF decap: not bulk-only and
   *  not a parsed sub-nF part (10 pF does not decouple a rail). */
  const isAdequateHf = (cap: Decap) => {
    if (cap.capacitanceF !== null && cap.capacitanceF < 1e-9) return false;
    const hay = `${cap.partRef} ${cap.packageRef}`;
    if (cap.capClass === 'bulk') {
      // A >=1 uF MLCC in a small chip package (<=0805) decouples
      // HF about as well as 100 nF in the same package (LDO rails
      // are routinely decoupled with 1-10 uF ceramic only).
      // Electrolytic/tantalum/radial bulk and large values do not.
      const smallTok = /(?<![0-9])(0201|0402|0603|0805|1005|1608|2012)(?![0-9])/;
      const largeTok = /(?<![0-9])(1206|1210|1812|2220|3216|3225|3528|4532|7343)(?![0-9])/;
      const smallCeramic = cap.capacitanceF !== null
        && cap.capacitanceF <= 47e-6
        && (smallTok.test(cap.packageRef)
          || (!largeTok.test(cap.packageRef) && smallTok.test(cap.partRef)))
        && !/electrolytic|tantalum|polymer|radial|can\b|\btaj/i.test(hay);
      // Array elements: the package token is the array body, not
      // the element; a <=47 uF ceramic element decouples like the
      // small-chip MLCC above.
      const arrayCeramic = cap.arrayElement
        && cap.capacitanceF !== null && cap.capacitanceF <= 47e-6
        && !/electrolytic|tantalum|polymer|radial|can\b|\btaj/i.test(hay);
      return smallCeramic || arrayCeramic;
    }
    // Unknown-class large packages (1210+, tantalum cans) are
    // usually bulk; an unparsed MPN must not pass as HF ceramic.
    if (cap.capClass === 'unknown') {
      // Array elements in a normal array body (1206x4) pass even
      // unparsed; tantalum-size bodies (7343 etc.) need a parsed
      // value to prove they are not bulk.
      const largeTok = cap.arrayElement
        && !(cap.capacitanceF !== null && cap.capacitanceF <= 47e-6)
        ? /(3528|4532|6032|7343|7360|7361|2917|tantalum|electrolytic|polymer|taj)/i
        : /(1206|1210|1812|2220|3216|3225|3528|4532|7343|tantalum|electrolytic|polymer)/i;
      if (!(cap.arrayElement && cap.capacitanceF !== null
          && cap.capacitanceF <= 47e-6)
        && largeTok.test(hay)) return false;
    }
    return true;
  };
  interface PinNearest { cap: Decap; d: number }
  /** Nearest cap to one pin (instance-scoped). Same-ground-domain
   *  caps are preferred only inside the warn band or within 10%
   *  of the true nearest, so "nearest" evidence stays honest. */
  const nearestCapToPin = (
    lr: LoadRail, pin: IpcPadFeature, caps: Decap[],
  ): PinNearest | null => {
    const candidates: PinNearest[] = [];
    for (const cap of caps) {
      if (!instanceMatch(cap.stepInstance, lr.stepInstance)) continue;
      if (cap.chassisReturn && !lr.groundNets.has(cap.groundNet)) continue;
      let d = Infinity;
      for (const pp of cap.powerPads) d = Math.min(d, dist(pin.x, pin.y, pp.x, pp.y));
      if (Number.isFinite(d)) candidates.push({ cap, d });
    }
    if (!candidates.length) return null;
    const band = (d: number) => (d <= thresholds.capWarnMm ? 0
      : d <= thresholds.capSevereMm ? 1 : 2);
    const bestBand = Math.min(...candidates.map((c) => band(c.d)));
    const inBand = candidates.filter((c) => band(c.d) === bestBand);
    // Within the warn band, the mounting loop (distance + return
    // stub) decides which cap actually decouples the pin; a cap
    // 1 mm away with a 10 mm ground stub loses to a 2 mm cap with
    // a via beside it. Outside warn, nearest distance drives the
    // finding. Same-ground-domain preference applies only inside
    // the same band and near-equal loop/distance.
    const metric = (c: PinNearest) => (bestBand === 0
      ? c.d + (c.cap.returnStubMm ?? 5) : c.d);
    inBand.sort((a, b) => metric(a) - metric(b));
    const best = inBand[0];
    const sameDomain = inBand.filter(
      (c) => lr.groundNets.has(c.cap.groundNet));
    // Inside the warn band a same-ground-domain cap is the real
    // return path even if a foreign-domain cap is closer.
    if (bestBand === 0 && sameDomain.length
      && metric(sameDomain[0]) <= metric(best) * 2 + 1) return sameDomain[0];
    const same = sameDomain[0];
    if (same && metric(same) <= metric(best) * 1.1 + 0.25) return same;
    return best;
  };
  interface LoadEval {
    worst: (PinNearest & { pin: IpcPadFeature }) | null;
    medianD: number | null;
    uncoveredPins: number;
    anyCap: PinNearest | null;
  }
  /** Per-pin evaluation: a multi-cluster BGA load passes only if
   *  every power pin cluster has a nearby adequate decap. */
  const evaluateLoad = (lr: LoadRail, caps: Decap[]): LoadEval => {
    const adequate = caps.filter(isAdequateHf);
    const distances: number[] = [];
    let worst: LoadEval['worst'] = null;
    let uncoveredPins = 0;
    for (const pin of lr.pins) {
      const near = nearestCapToPin(lr, pin, adequate);
      if (!near) continue;
      distances.push(near.d);
      if (near.d > thresholds.capWarnMm) uncoveredPins += 1;
      if (!worst || near.d > worst.d) worst = { ...near, pin };
    }
    let anyCap: PinNearest | null = null;
    for (const pin of lr.pins) {
      const near = nearestCapToPin(lr, pin, caps);
      if (near && (!anyCap || near.d < anyCap.d)) anyCap = near;
    }
    return {
      worst, medianD: median(distances), uncoveredPins, anyCap,
    };
  };
  const loopNh = (dMm: number, cap: Decap) => {
    // Fixed physical proxy for an unknown return (never a user
    // threshold, or the estimate would move with settings).
    const stub = cap.returnStubMm ?? 5;
    return 0.6 * (dMm + stub) + 0.4 + Math.min(stub, 1) * 0.4;
  };

  /* Per load-rail distance + loop findings; rail aggregates.
   * Distance is per power pin: the worst pin cluster drives the
   * finding, so a cap near one BGA corner cannot pass pins on the
   * far side. */
  interface RailAgg {
    loads: Set<string>; loadPins: number; distances: number[];
    worst: number | null; withoutCap: number;
  }
  const railAgg = new Map<string, RailAgg>();
  const aggFor = (rail: string): RailAgg => {
    let a = railAgg.get(rail);
    if (!a) {
      a = { loads: new Set(), loadPins: 0, distances: [], worst: null, withoutCap: 0 };
      railAgg.set(rail, a);
    }
    return a;
  };
  const loadEvals = new Map<LoadRail, LoadEval>();
  for (const lr of loadRails) {
    const agg = aggFor(lr.rail);
    agg.loads.add(lr.key);
    agg.loadPins += lr.pins.length;
    const caps = decapsByRail.get(lr.rail) ?? [];
    const evaluation = evaluateLoad(lr, caps);
    loadEvals.set(lr, evaluation);
    const near = evaluation.worst;
    if (!near) {
      agg.withoutCap += 1;
      const bulkOnly = evaluation.anyCap !== null;
      push({
        category: 'load-distance', severity: 'severe',
        netName: lr.rail, layerName: lr.layerName, xMm: lr.x, yMm: lr.y,
        measuredMm: evaluation.anyCap?.d ?? null,
        limitMm: thresholds.capWarnMm, loopNh: null,
        risk: 90, confidence: railsDisjoint ? 'low' : 'medium',
        evidence: bulkOnly
          ? `${lr.refDes} draws ${lr.rail} on ${lr.pins.length} pin(s); nearest decap ${evaluation.anyCap!.cap.refDes} is bulk/sub-nF class only — no HF ceramic decouples the pins.`
          : `${lr.refDes} draws ${lr.rail} on ${lr.pins.length} pin(s) but no populated decap connects ${lr.rail} to ground${railsDisjoint ? ' under that net name (load and decap rail names are disjoint — check ferrite/0-ohm alias splits or add power tags)' : ' on that rail name (check ferrite/0-ohm alias splits, panel instance, or add power tags)'}.`,
        suggestion: `Add local HF decoupling for ${lr.refDes} on ${lr.rail} (ceramic at the pins plus bulk nearby).`,
        refDes: lr.refDes,
        capRefDes: evaluation.anyCap?.cap.refDes,
      });
      continue;
    }
    if (evaluation.medianD !== null) agg.distances.push(evaluation.medianD);
    agg.worst = agg.worst === null ? near.d : Math.max(agg.worst, near.d);
    const loop = loopNh(near.d, near.cap);
    if (near.d > thresholds.capWarnMm) {
      const severe = near.d > thresholds.capSevereMm;
      push({
        category: 'load-distance', severity: severe ? 'severe' : 'warning',
        netName: lr.rail, layerName: lr.layerName,
        xMm: near.pin.x, yMm: near.pin.y,
        measuredMm: near.d,
        limitMm: severe ? thresholds.capSevereMm : thresholds.capWarnMm,
        loopNh: loop, risk: severe ? 80 : 55, confidence: 'high',
        evidence: `${lr.refDes} worst ${lr.rail} pin is ${near.d.toFixed(2)} mm from decap ${near.cap.refDes} (${evaluation.uncoveredPins}/${lr.pins.length} pins beyond ${thresholds.capWarnMm} mm); estimated loop ${loop.toFixed(2)} nH.`,
        suggestion: `Move/add decaps within ${thresholds.capWarnMm} mm of every ${lr.refDes} ${lr.rail} pin cluster, ground via beside each cap.`,
        refDes: lr.refDes, capRefDes: near.cap.refDes,
      });
    } else if (loop > thresholds.loopWarnNh) {
      const severe = loop > thresholds.loopSevereNh;
      push({
        category: 'loop-inductance', severity: severe ? 'severe' : 'warning',
        netName: lr.rail, layerName: lr.layerName,
        xMm: near.pin.x, yMm: near.pin.y,
        measuredMm: near.d, limitMm: null,
        loopNh: loop, risk: severe ? 70 : 45, confidence: 'medium',
        evidence: `${lr.refDes} decap ${near.cap.refDes} is close (${near.d.toFixed(2)} mm) but the estimated mounting loop is ${loop.toFixed(2)} nH (limit ${severe ? thresholds.loopSevereNh : thresholds.loopWarnNh} nH) — ground return stub ${near.cap.returnStubMm === null ? 'unknown (no plated ground via/pour found)' : `${near.cap.returnStubMm.toFixed(2)} mm`} dominates.`,
        suggestion: 'Shorten the cap ground return: via-in-pad or ground via immediately beside the cap ground pad.',
        refDes: lr.refDes, capRefDes: near.cap.refDes,
      });
    }
  }

  /* Cap ground-return stubs. */
  for (const cap of eligibleActive) {
    const gp = cap.returnPad ?? cap.groundPads[0];
    if (cap.returnStubMm === null) {
      push({
        category: 'cap-return', severity: 'warning',
        netName: cap.rail, layerName: gp.layerName,
        xMm: gp.x, yMm: gp.y,
        measuredMm: null, limitMm: thresholds.returnWarnMm, loopNh: null,
        risk: 60, confidence: 'medium',
        evidence: `${cap.refDes} (${cap.rail} decap) ground pad has no plated ${cap.groundNet} via reaching its layer and does not sit in a ${cap.groundNet} pour.`,
        suggestion: `Add a ${cap.groundNet} via beside ${cap.refDes} ground pad.`,
        refDes: cap.refDes,
      });
    } else if (cap.returnStubMm > thresholds.returnWarnMm) {
      const severe = cap.returnStubMm > thresholds.returnSevereMm;
      push({
        category: 'cap-return', severity: severe ? 'severe' : 'warning',
        netName: cap.rail, layerName: gp.layerName,
        xMm: gp.x, yMm: gp.y,
        measuredMm: cap.returnStubMm,
        limitMm: severe ? thresholds.returnSevereMm : thresholds.returnWarnMm,
        loopNh: null, risk: severe ? 65 : 40, confidence: 'high',
        evidence: `${cap.refDes} (${cap.rail} decap) ground pad is ${cap.returnStubMm.toFixed(2)} mm from the nearest plated ${cap.groundNet} via reaching its layer — return stub adds loop inductance.`,
        suggestion: `Place a ${cap.groundNet} via immediately beside ${cap.refDes} ground pad (via-in-pad if allowed).`,
        refDes: cap.refDes,
      });
    }
  }

  /* Rail coverage + summaries (rails from loads and decaps). */
  const railNames = new Set<string>([...railAgg.keys(), ...decapsByRail.keys()]);
  for (const rail of [...railNames].sort()) {
    const agg = railAgg.get(rail);
    const caps = decapsByRail.get(rail) ?? [];
    const bulk = caps.filter((c) => c.capClass === 'bulk').length;
    const hf = caps.filter((c) => c.capClass === 'hf').length;
    const mid = caps.filter((c) => c.capClass === 'mid').length;
    const unknown = caps.filter((c) => c.capClass === 'unknown').length;
    const known = caps.filter((c) => c.capacitanceF !== null);
    result.rails.push({
      rail,
      loads: agg?.loads.size ?? 0,
      loadPins: agg?.loadPins ?? 0,
      decaps: caps.length, bulkCaps: bulk, hfCaps: hf, midCaps: mid,
      unknownCaps: unknown,
      knownCapacitanceF: known.length
        ? known.reduce((s, c) => s + (c.capacitanceF ?? 0), 0) : null,
      worstLoadDistanceMm: agg?.worst ?? null,
      medianLoadDistanceMm: agg ? median(agg.distances) : null,
      loadsWithoutCap: agg?.withoutCap ?? 0,
    });
    if (!agg || agg.loads.size === 0 || caps.length === 0) continue;
    const at = caps[0].powerPads[0];
    const classConfidence = caps.every((c) => c.classConfidence === 'low')
      ? 'low' as const : 'medium' as const;
    const ratio = caps.length / agg.loads.size;
    if (ratio < thresholds.minCapsPerLoad) {
      push({
        category: 'rail-coverage', severity: 'warning',
        netName: rail, layerName: null, xMm: at.x, yMm: at.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 50,
        confidence: 'medium',
        evidence: `${rail} has ${caps.length} decap(s) for ${agg.loads.size} load(s) (${ratio.toFixed(2)} per load, below ${thresholds.minCapsPerLoad}).`,
        suggestion: `Add decaps on ${rail}, one HF ceramic per load power-pin cluster.`,
      });
    }
    // Mid-value ceramics (e.g. 470 nF) serve both roles partially;
    // they must not trigger both absence infos.
    if (bulk + mid === 0) {
      push({
        category: 'rail-coverage', severity: 'info',
        netName: rail, layerName: null, xMm: at.x, yMm: at.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 25,
        confidence: classConfidence,
        evidence: `${rail} decaps include no identified bulk/mid capacitor (>=100 nF) for ${agg.loads.size} load(s) — low-frequency PDN impedance may be high.`,
        suggestion: `Add bulk capacitance on ${rail} near the regulator/entry point.`,
      });
    }
    if (hf + mid === 0
      && !caps.some((c) => c.capClass === 'bulk' && isAdequateHf(c))) {
      push({
        category: 'rail-coverage', severity: 'info',
        netName: rail, layerName: null, xMm: at.x, yMm: at.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 25,
        confidence: classConfidence,
        evidence: `${rail} decaps include no identified HF/mid ceramic (<1 uF) for ${agg.loads.size} load(s).`,
        suggestion: `Add HF ceramics on ${rail} at the load pins.`,
      });
    }
  }
  result.stats.rails = result.rails.length;

  /* Plane pair: each power pour layer needs an adjacent-layer
   * ground pour with real bbox overlap (a corner fragment does
   * not reference a full-board rail pour). */
  const groundPourLayers = new Set(pours
    .filter((p) => classify(p.net) === 'ground').map((p) => p.layerIdx));
  const planePairMemo = new Map<string, boolean>();
  for (const rail of [...railNames].sort()) {
    const agg = railAgg.get(rail);
    if (!agg || agg.loads.size === 0) continue;
    const railPours = pours.filter((p) => p.net === rail && p.area > 25);
    if (!railPours.length) continue;
    const unreferenced = railPours.filter((rp) => {
      const bucket = `${rp.layerIdx}|${rp.net}|${rp.stepInstance ?? ''}|${
        Math.round(rp.bb.minX * 2)},${Math.round(rp.bb.minY * 2)},${
        Math.round(rp.bb.maxX * 2)},${Math.round(rp.bb.maxY * 2)}|${
        Math.round(rp.area)}|${rp.points.length}|${rp.hash ?? 0}`;
      const memo = planePairMemo.get(bucket);
      if (memo !== undefined) return memo;
      const verdict = planePairUnreferenced(rp);
      planePairMemo.set(bucket, verdict);
      return verdict;
    });
    function planePairUnreferenced(rp: Pour): boolean {
      const adjLayers = [rp.layerIdx - 1, rp.layerIdx + 1]
        .filter((i) => i >= 0 && i < layers.length);
      if (!adjLayers.some((li) => groundPourLayers.has(li))) return true;
      // Big ground pours prefiltered once per rail pour by bbox
      // overlap, not rescanned per sample point.
      const bigGrounds = adjLayers.flatMap(
        (li) => bigPoursByLayer.get(li) ?? []).filter((gp) =>
        classify(gp.net) === 'ground'
        && copperInstanceMatch(gp.stepInstance, rp.stepInstance)
        && gp.bb.maxX >= rp.bb.minX && gp.bb.minX <= rp.bb.maxX
        && gp.bb.maxY >= rp.bb.minY && gp.bb.minY <= rp.bb.maxY);
      // Sample the rail pour's actual copper (bbox arithmetic
      // credits L-shaped ground fragments with full coverage).
      const w = rp.bb.maxX - rp.bb.minX; const h = rp.bb.maxY - rp.bb.minY;
      const steps = 24;
      let inside = 0; let covered = 0;
      const totalSamples = steps * steps;
      let sampled = 0;
      sampleLoop:
      for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps; j++) {
          sampled++;
          const x = rp.bb.minX + ((i + 0.5) / steps) * w;
          const y = rp.bb.minY + ((j + 0.5) / steps) * h;
          if (!inPour(rp, x, y)) continue;
          inside++;
          if (groundCoveredAt(adjLayers, bigGrounds, rp, x, y)) covered++;
          // Early exit once the 0.1 threshold is mathematically
          // decided either way.
          const remaining = totalSamples - sampled;
          if (covered / totalSamples >= 0.1) break sampleLoop;
          if ((covered + remaining) / (inside + remaining) < 0.1
            && inside > 0) break sampleLoop;
        }
      }
      return inside === 0 || covered / inside < 0.1;
    }
    if (unreferenced.length) {
      const rp = unreferenced[0];
      push({
        category: 'plane-pair', severity: 'info',
        netName: rail, layerName: rp.layerName,
        xMm: (rp.bb.minX + rp.bb.maxX) / 2,
        yMm: (rp.bb.minY + rp.bb.maxY) / 2,
        measuredMm: null, limitMm: null, loopNh: null, risk: 30,
        confidence: 'low',
        evidence: `${rail} pour on ${[...new Set(unreferenced.map((p) => p.layerName))].join('/')} has no adjacent-layer ground pour overlapping it — plane-pair capacitance is low and spreading inductance high.`,
        suggestion: `Reference ${rail} against a solid ground plane on an adjacent layer where stackup allows.`,
      });
    }
  }

  /* What-if depop impact: rails/loads/classes that depended on
   * removed decaps (baseline = removed caps populated). */
  if (removed.size) {
    for (const rail of [...allDecapsByRail.keys()].sort()) {
      const all = allDecapsByRail.get(rail) ?? [];
      const active = decapsByRail.get(rail) ?? [];
      const removedCaps = all.filter((d) => d.removed);
      if (!removedCaps.length) continue;
      const railLoads = loadRails.filter((lr) => lr.rail === rail);
      if (!railLoads.length) continue;
      const at = removedCaps[0].powerPads[0];
      if (active.length === 0) {
        push({
          category: 'depop-impact', severity: 'severe',
          netName: rail, layerName: null, xMm: at.x, yMm: at.y,
          measuredMm: null, limitMm: null, loopNh: null, risk: 85,
          confidence: 'high',
          evidence: `WHAT-IF: removing ${[...new Set(removedCaps.map((c) => c.refDes))].join(', ')} leaves ${rail} with no decaps for ${railLoads.length} load-rail(s).`,
          suggestion: `Keep at least one decap on ${rail} or accept the PDN risk explicitly.`,
          refDes: removedCaps[0].refDes,
        });
        continue;
      }
      const classOf = (caps: Decap[]) => ({
        bulk: caps.some((c) => c.capClass === 'bulk' || c.capClass === 'mid'),
        hf: caps.some((c) => c.capClass === 'hf' || c.capClass === 'mid'),
      });
      const beforeClass = classOf(all);
      const afterClass = classOf(active);
      if ((beforeClass.bulk && !afterClass.bulk)
        || (beforeClass.hf && !afterClass.hf)) {
        push({
          category: 'depop-impact', severity: 'warning',
          netName: rail, layerName: null, xMm: at.x, yMm: at.y,
          measuredMm: null, limitMm: null, loopNh: null, risk: 55,
          confidence: 'high',
          evidence: `WHAT-IF: removing ${[...new Set(removedCaps.map((c) => c.refDes))].join(', ')} strips ${rail} of its ${beforeClass.bulk && !afterClass.bulk ? 'bulk/mid' : 'HF/mid'} decoupling class.`,
          suggestion: `Keep a ${beforeClass.bulk && !afterClass.bulk ? 'bulk' : 'HF'} decap populated on ${rail}.`,
          refDes: removedCaps[0].refDes,
        });
      }
      for (const lr of railLoads) {
        const before = evaluateLoad(lr, all).worst;
        const after = loadEvals.get(lr)?.worst ?? null;
        if (before && !after && before.d <= thresholds.capSevereMm) {
          push({
            category: 'depop-impact', severity: 'severe',
            netName: rail, layerName: lr.layerName, xMm: lr.x, yMm: lr.y,
            measuredMm: null, limitMm: thresholds.capWarnMm,
            loopNh: null, risk: 80, confidence: 'high',
            evidence: `WHAT-IF: ${lr.refDes} worst ${rail} pin was ${before.d.toFixed(2)} mm from decap ${before.cap.refDes}; after removal no adequate HF decap remains on ${rail}.`,
            suggestion: `Keep the removed decap populated or add a replacement near ${lr.refDes}.`,
            refDes: lr.refDes, capRefDes: before.cap.refDes,
          });
        } else if (before && after
          && ((before.d <= thresholds.capWarnMm && after.d > thresholds.capWarnMm)
            || (before.d <= thresholds.capSevereMm && after.d > thresholds.capSevereMm))) {
          const severe = after.d > thresholds.capSevereMm;
          push({
            category: 'depop-impact', severity: severe ? 'severe' : 'warning',
            netName: rail, layerName: lr.layerName, xMm: lr.x, yMm: lr.y,
            measuredMm: after.d,
            limitMm: severe ? thresholds.capSevereMm : thresholds.capWarnMm,
            loopNh: loopNh(after.d, after.cap), risk: severe ? 75 : 60,
            confidence: 'high',
            evidence: `WHAT-IF: ${lr.refDes} worst ${rail} pin was ${before.d.toFixed(2)} mm from a decap; after removal it is ${after.d.toFixed(2)} mm from ${after.cap.refDes}.`,
            suggestion: `Keep the removed decap populated or add a replacement near ${lr.refDes}.`,
            refDes: lr.refDes, capRefDes: after.cap.refDes,
          });
        }
      }
    }
  }

  /* Selection: per-category reserved slots; counts/score cover all. */
  const sevRank: Record<PdnSeverity, number> = { severe: 0, warning: 1, info: 2 };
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
  let shown = findings;
  if (findings.length > maxFindings) {
    const present = PDN_CATEGORIES.filter((c) => result.byCategory[c] > 0);
    const reserve = Math.max(1, Math.floor(maxFindings / (present.length * 2)));
    const chosen = new Set<string>();
    // Severes are never displaced by reserved info findings.
    for (const f of findings) {
      if (chosen.size >= maxFindings) break;
      if (f.severity === 'severe') chosen.add(f.id);
    }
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
  result.stats.truncated = shown.length < findings.length;
  result.stats.shownFindings = shown.length;
  result.findings = shown;
  if (result.stats.loadRails > 0) {
    // Per-load-rail penalty without a large floor: one load with
    // no decap must not score in the 90s. Caps keep any severe
    // finding from reading as a near-pass.
    const denom = Math.max(4, result.stats.loadRails);
    const penalty = (result.counts.severe * 15 + result.counts.warning * 8
      + result.counts.info * 1) * (4 / denom);
    let score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
    if (result.rails.some((r) => r.loadsWithoutCap > 0)) score = Math.min(score, 49);
    else if (result.counts.severe > 0) score = Math.min(score, 79);
    result.score = score;
  }
  if (result.stats.whatIf) {
    caveats.push('WHAT-IF: virtually removed components applied — not as-built.');
  }
  if (result.stats.truncated) {
    caveats.push(`Findings list capped at ${shown.length} of ${findings.length} (severes first, per-category slots reserved where space allows); counts/score cover all findings.`);
  }
  if (!result.stats.loads) {
    caveats.push('No load ICs with power pins identified — check net classification tags.');
  }
  return result;
}
