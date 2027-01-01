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
import { classifyEmcNet, type EmcNetTags } from '../emc/emcSettings';
import { inferComponentKind, isCapacitorComponent } from '../connectivity/componentKind';
import { PDN_DEFAULT_THRESHOLDS, type PdnThresholds } from './pdnSettings';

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
  unknownCaps: number;
  /** Sum of parsed capacitances (farads); null when none parsed. */
  knownCapacitanceF: number | null;
  worstLoadDistanceMm: number | null;
  medianLoadDistanceMm: number | null;
  loadsWithoutCap: number;
}

export interface PdnAuditResult {
  findings: PdnFinding[];
  score: number;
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
 *  null. Handles 100nF, 0.1uF, 10µF, 4700pF, 10u/16V, 1mF. Bare
 *  EIA codes (104) are deliberately NOT parsed — too ambiguous
 *  inside manufacturer part numbers. */
export function parseCapacitanceF(text: string): number | null {
  if (!text) return null;
  const m = /(\d+(?:\.\d+)?)\s*(pf|nf|uf|µf|μf|mf|f)(?![a-z])/i.exec(text)
    ?? /(\d+(?:\.\d+)?)\s*(p|n|u|µ|μ)(?=[\s,/]|$)/i.exec(text);
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = m[2].toLowerCase();
  const scale = unit.startsWith('p') ? 1e-12
    : unit.startsWith('n') ? 1e-9
      : unit.startsWith('u') || unit.startsWith('µ') || unit.startsWith('μ') ? 1e-6
        : unit.startsWith('m') ? 1e-3 : 1;
  const farads = value * scale;
  // Reject implausible parses (e.g. "16V" style false hits, farad-scale).
  return farads >= 1e-13 && farads <= 1 ? farads : null;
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
  if (/\b(0201|0402|0603|0805)\b/.test(hay)) {
    return { capClass: 'hf', capacitanceF: null, confidence: 'low' };
  }
  return { capClass: 'unknown', capacitanceF: null, confidence: 'low' };
}

interface Decap {
  key: string;
  refDes: string;
  rail: string;
  groundNet: string;
  powerPad: IpcPadFeature;
  groundPad: IpcPadFeature;
  capClass: CapClass;
  capacitanceF: number | null;
  classConfidence: 'high' | 'low';
  removed: boolean;
  /** Ground-pad to nearest same-net ground via/pad distance. */
  returnStubMm: number | null;
}

interface LoadRail {
  refDes: string;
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
    if (!Number.isFinite(v) || v <= 0) thresholds[k] = PDN_DEFAULT_THRESHOLDS[k];
  }
  thresholds.capSevereMm = Math.max(thresholds.capSevereMm, thresholds.capWarnMm);
  thresholds.loopSevereNh = Math.max(thresholds.loopSevereNh, thresholds.loopWarnNh);
  thresholds.returnSevereMm = Math.max(thresholds.returnSevereMm, thresholds.returnWarnMm);
  thresholds.minCapsPerLoad = Math.min(thresholds.minCapsPerLoad, 10);
  const maxFindings = Math.max(1, Math.floor(options.maxFindings ?? 500) || 500);
  const removed = options.removedRefDes ?? new Set<string>();
  const tags: EmcNetTags = {
    ground: new Set((options.groundNets ?? []).map((n) => n.toLowerCase())),
    power: new Set((options.powerNets ?? []).map((n) => n.toLowerCase())),
    signal: new Set((options.signalNets ?? []).map((n) => n.toLowerCase())),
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
  ];
  const result: PdnAuditResult = {
    findings: [], score: 100,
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

  /* Ground connection points per ground net (holes + pads) for
   * cap return-stub measurement. */
  const groundPtsByNet = new Map<string, Array<{ x: number; y: number; ref?: string }>>();
  const addGroundPt = (net: string, x: number, y: number, ref?: string) => {
    const arr = groundPtsByNet.get(net) ?? [];
    arr.push({ x, y, ref });
    groundPtsByNet.set(net, arr);
  };
  for (const h of geometry.holes) {
    if (h.net && classify(h.net) === 'ground') addGroundPt(h.net, h.x, h.y);
  }
  for (const pad of geometry.pads) {
    if (pad.net && classify(pad.net) === 'ground') {
      addGroundPt(pad.net, pad.x, pad.y,
        pad.componentRef ? instKey(pad.componentRef, pad.stepInstance) : undefined);
    }
  }
  const returnStub = (cap: { key: string; groundNet: string; groundPad: IpcPadFeature }) => {
    const pts = groundPtsByNet.get(cap.groundNet) ?? [];
    let best: number | null = null;
    for (const p of pts) {
      if (p.ref === cap.key) continue; // the cap's own pads
      const d = dist(cap.groundPad.x, cap.groundPad.y, p.x, p.y);
      if (best === null || d < best) best = d;
      if (best === 0) break;
    }
    return best;
  };

  /* Capacitors: decaps are power-to-ground; others are reported
   * only when a power/ground net is involved (signal-signal AC
   * coupling is legitimate and silent). */
  const findings: PdnFinding[] = [];
  let seq = 0;
  const push = (f: Omit<PdnFinding, 'id'>) => {
    seq += 1;
    findings.push({ ...f, id: `pdn-${seq}` });
  };
  const decaps: Decap[] = [];
  let capacitorCount = 0;
  for (const key of [...keySet].sort()) {
    const refDes = refOfKey(key);
    const comp = compByKey.get(key);
    const pads = padsByKey.get(key) ?? [];
    if (!isCapacitorComponent(refDes, comp?.part ?? '', comp?.packageRef ?? '')) continue;
    capacitorCount += 1;
    // Distinct nets with a representative pad each (first seen).
    const padByNet = new Map<string, IpcPadFeature>();
    for (const p of pads) if (p.net && !padByNet.has(p.net)) padByNet.set(p.net, p);
    const nets = [...padByNet.keys()];
    if (nets.length !== 2) continue; // unconnected / multi-terminal: silent
    const [a, b] = nets;
    const ca = classify(a); const cb = classify(b);
    const isDecap = (ca === 'power' && cb === 'ground') || (ca === 'ground' && cb === 'power');
    if (!isDecap) {
      const involvesRail = ca === 'power' || cb === 'power'
        || ca === 'ground' || cb === 'ground';
      const bothSignalish = (ca === 'signal' || ca === 'high-speed')
        && (cb === 'signal' || cb === 'high-speed');
      if (involvesRail && !bothSignalish && !removed.has(refDes)) {
        const pad = padByNet.get(a)!;
        push({
          category: 'cap-misconnected', severity: 'info',
          netName: ca === 'power' ? a : cb === 'power' ? b : a,
          layerName: pad.layerName, xMm: pad.x, yMm: pad.y,
          measuredMm: null, limitMm: null, loopNh: null, risk: 20,
          confidence: 'medium',
          evidence: `${refDes} connects ${a} (${ca}) to ${b} (${cb}) — not a power-to-ground decap, so it does not decouple a rail.`,
          suggestion: 'Confirm intent (AC coupling / rail-to-rail / snubber) or rewire to the rail ground.',
          refDes,
        });
      }
      continue;
    }
    const rail = ca === 'power' ? a : b;
    const groundNet = ca === 'ground' ? a : b;
    const { capClass, capacitanceF, confidence } = classifyCap(
      comp?.part ?? '', comp?.packageRef ?? '');
    const decap: Decap = {
      key, refDes, rail, groundNet,
      powerPad: padByNet.get(rail)!, groundPad: padByNet.get(groundNet)!,
      capClass, capacitanceF, classConfidence: confidence,
      removed: removed.has(refDes), returnStubMm: null,
    };
    decap.returnStubMm = returnStub(decap);
    decaps.push(decap);
  }
  const activeDecaps = decaps.filter((d) => !d.removed);
  result.stats.capacitors = capacitorCount;
  result.stats.decaps = activeDecaps.length;
  result.stats.removedDecaps = decaps.length - activeDecaps.length;

  /* Loads: ICs (or >=8-pin non-connector/passive parts) with power
   * pins, grouped per rail. */
  const loadRails: LoadRail[] = [];
  const loadRefSet = new Set<string>();
  for (const key of [...keySet].sort()) {
    const refDes = refOfKey(key);
    if (removed.has(refDes)) continue;
    const comp = compByKey.get(key);
    // Dedupe TH pins repeated per layer (same pin id, same XY).
    const seenPin = new Set<string>();
    const pads = (padsByKey.get(key) ?? []).filter((p) => {
      const pk = p.pin ?? `${p.x},${p.y},${p.net}`;
      if (seenPin.has(pk)) return false;
      seenPin.add(pk);
      return true;
    });
    if (!pads.length) continue;
    const kind = inferComponentKind(refDes, comp?.part ?? '', comp?.packageRef ?? '');
    const pinCount = new Set(pads.map((p) => p.pin ?? `${p.x},${p.y}`)).size;
    const isLoad = kind === 'ic' || (pinCount >= 8 && kind !== 'connector'
      && kind !== 'passive' && kind !== 'mechanical' && kind !== 'testpoint');
    if (!isLoad) continue;
    const byRail = new Map<string, IpcPadFeature[]>();
    const groundNets = new Set<string>();
    for (const p of pads) {
      if (!p.net) continue;
      const c = classify(p.net);
      if (c === 'power') {
        const arr = byRail.get(p.net) ?? [];
        arr.push(p);
        byRail.set(p.net, arr);
      } else if (c === 'ground') groundNets.add(p.net);
    }
    for (const [rail, pins] of [...byRail.entries()].sort()) {
      loadRefSet.add(refDes);
      loadRails.push({
        refDes, rail, pins, groundNets,
        x: comp?.x ?? pins[0].x, y: comp?.y ?? pins[0].y,
        layerName: comp?.layerRef ?? pins[0].layerName,
      });
    }
  }
  result.stats.loads = loadRefSet.size;
  result.stats.loadRails = loadRails.length;

  const decapsByRail = new Map<string, Decap[]>();
  for (const d of activeDecaps) {
    const arr = decapsByRail.get(d.rail) ?? [];
    arr.push(d);
    decapsByRail.set(d.rail, arr);
  }
  const allDecapsByRail = new Map<string, Decap[]>();
  for (const d of decaps) {
    const arr = allDecapsByRail.get(d.rail) ?? [];
    arr.push(d);
    allDecapsByRail.set(d.rail, arr);
  }

  /** Nearest decap for a load-rail; same-ground-domain caps win
   *  ties and get a small effective-distance preference. */
  const nearestCap = (lr: LoadRail, caps: Decap[]) => {
    let best: { cap: Decap; d: number; pin: IpcPadFeature } | null = null;
    for (const cap of caps) {
      for (const pin of lr.pins) {
        const d = dist(pin.x, pin.y, cap.powerPad.x, cap.powerPad.y);
        const eff = lr.groundNets.size && !lr.groundNets.has(cap.groundNet)
          ? d * 1.25 : d;
        if (!best || eff < best.d) best = { cap, d: eff, pin };
      }
    }
    return best
      ? { cap: best.cap, pin: best.pin, d: dist(best.pin.x, best.pin.y, best.cap.powerPad.x, best.cap.powerPad.y) }
      : null;
  };
  const loopNh = (dMm: number, cap: Decap) => {
    const stub = cap.returnStubMm ?? thresholds.returnSevereMm;
    // ~0.6 nH/mm loop + ~0.4 nH per via transition (cap power via
    // assumed unless via-in-pad stub is zero on the ground side).
    return 0.6 * (dMm + stub) + (stub === 0 ? 0.4 : 0.8);
  };

  /* Per load-rail distance + loop findings; rail aggregates. */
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
  for (const lr of loadRails) {
    const agg = aggFor(lr.rail);
    agg.loads.add(lr.refDes);
    agg.loadPins += lr.pins.length;
    const caps = decapsByRail.get(lr.rail) ?? [];
    const near = nearestCap(lr, caps);
    if (!near) {
      agg.withoutCap += 1;
      push({
        category: 'load-distance', severity: 'severe',
        netName: lr.rail, layerName: lr.layerName, xMm: lr.x, yMm: lr.y,
        measuredMm: null, limitMm: thresholds.capWarnMm, loopNh: null,
        risk: 90, confidence: 'high',
        evidence: `${lr.refDes} draws ${lr.rail} on ${lr.pins.length} pin(s) but no populated decap connects ${lr.rail} to ground anywhere on the board.`,
        suggestion: `Add local decoupling for ${lr.refDes} on ${lr.rail} (HF ceramic at the pins plus bulk nearby).`,
        refDes: lr.refDes,
      });
      continue;
    }
    agg.distances.push(near.d);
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
        evidence: `Nearest ${lr.rail} decap to ${lr.refDes} is ${near.cap.refDes} at ${near.d.toFixed(2)} mm (pin-to-pad); estimated loop ${loop.toFixed(1)} nH.`,
        suggestion: `Move/add a decap within ${thresholds.capWarnMm} mm of the ${lr.refDes} ${lr.rail} pins, ground via beside the cap.`,
        refDes: lr.refDes, capRefDes: near.cap.refDes,
      });
    } else if (loop > thresholds.loopWarnNh) {
      const severe = loop > thresholds.loopSevereNh;
      push({
        category: 'loop-inductance', severity: severe ? 'severe' : 'warning',
        netName: lr.rail, layerName: lr.layerName,
        xMm: near.pin.x, yMm: near.pin.y,
        measuredMm: near.d, limitMm: thresholds.capWarnMm,
        loopNh: loop, risk: severe ? 70 : 45, confidence: 'medium',
        evidence: `${lr.refDes} decap ${near.cap.refDes} is close (${near.d.toFixed(2)} mm) but the estimated mounting loop is ${loop.toFixed(1)} nH — ground return stub ${near.cap.returnStubMm === null ? 'unknown (no ground via/pad found)' : `${near.cap.returnStubMm.toFixed(2)} mm`} dominates.`,
        suggestion: 'Shorten the cap ground return: via-in-pad or ground via immediately beside the cap ground pad.',
        refDes: lr.refDes, capRefDes: near.cap.refDes,
      });
    }
  }

  /* Cap ground-return stubs. */
  for (const cap of activeDecaps) {
    if (cap.returnStubMm === null) {
      push({
        category: 'cap-return', severity: 'warning',
        netName: cap.rail, layerName: cap.groundPad.layerName,
        xMm: cap.groundPad.x, yMm: cap.groundPad.y,
        measuredMm: null, limitMm: thresholds.returnWarnMm, loopNh: null,
        risk: 60, confidence: 'medium',
        evidence: `${cap.refDes} (${cap.rail} decap) ground pad has no other ${cap.groundNet} via/pad on the board to return through.`,
        suggestion: `Add a ${cap.groundNet} via beside ${cap.refDes} ground pad.`,
        refDes: cap.refDes,
      });
    } else if (cap.returnStubMm > thresholds.returnWarnMm) {
      const severe = cap.returnStubMm > thresholds.returnSevereMm;
      push({
        category: 'cap-return', severity: severe ? 'severe' : 'warning',
        netName: cap.rail, layerName: cap.groundPad.layerName,
        xMm: cap.groundPad.x, yMm: cap.groundPad.y,
        measuredMm: cap.returnStubMm,
        limitMm: severe ? thresholds.returnSevereMm : thresholds.returnWarnMm,
        loopNh: null, risk: severe ? 65 : 40, confidence: 'high',
        evidence: `${cap.refDes} (${cap.rail} decap) ground pad is ${cap.returnStubMm.toFixed(2)} mm from the nearest ${cap.groundNet} via/pad — return stub adds loop inductance.`,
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
    const unknown = caps.filter((c) => c.capClass === 'unknown').length;
    const known = caps.filter((c) => c.capacitanceF !== null);
    result.rails.push({
      rail,
      loads: agg?.loads.size ?? 0,
      loadPins: agg?.loadPins ?? 0,
      decaps: caps.length, bulkCaps: bulk, hfCaps: hf, unknownCaps: unknown,
      knownCapacitanceF: known.length
        ? known.reduce((s, c) => s + (c.capacitanceF ?? 0), 0) : null,
      worstLoadDistanceMm: agg?.worst ?? null,
      medianLoadDistanceMm: agg ? median(agg.distances) : null,
      loadsWithoutCap: agg?.withoutCap ?? 0,
    });
    if (!agg || agg.loads.size === 0) continue;
    const ratio = caps.length / agg.loads.size;
    if (caps.length > 0 && ratio < thresholds.minCapsPerLoad) {
      push({
        category: 'rail-coverage', severity: 'warning',
        netName: rail, layerName: null,
        xMm: caps[0].powerPad.x, yMm: caps[0].powerPad.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 50,
        confidence: 'medium',
        evidence: `${rail} has ${caps.length} decap(s) for ${agg.loads.size} load(s) (${ratio.toFixed(2)} per load, below ${thresholds.minCapsPerLoad}).`,
        suggestion: `Add decaps on ${rail}, one HF ceramic per load power-pin cluster.`,
      });
    }
    if (caps.length > 0 && bulk === 0 && agg.loads.size >= 2) {
      push({
        category: 'rail-coverage', severity: 'info',
        netName: rail, layerName: null,
        xMm: caps[0].powerPad.x, yMm: caps[0].powerPad.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 25,
        confidence: unknown === caps.length ? 'low' : 'medium',
        evidence: `${rail} decaps include no identified bulk capacitor (>=1 uF) for ${agg.loads.size} loads — low-frequency PDN impedance may be high.`,
        suggestion: `Add bulk capacitance on ${rail} near the regulator/entry point.`,
      });
    }
    if (caps.length > 0 && hf === 0 && agg.loads.size >= 2) {
      push({
        category: 'rail-coverage', severity: 'info',
        netName: rail, layerName: null,
        xMm: caps[0].powerPad.x, yMm: caps[0].powerPad.y,
        measuredMm: null, limitMm: null, loopNh: null, risk: 25,
        confidence: unknown === caps.length ? 'low' : 'medium',
        evidence: `${rail} decaps include no identified HF ceramic (<=100 nF) for ${agg.loads.size} loads.`,
        suggestion: `Add HF ceramics on ${rail} at the load pins.`,
      });
    }
  }
  result.stats.rails = result.rails.length;

  /* Plane pair: power pour with no adjacent-layer ground pour. */
  const pourNetsByLayer = new Map<string, Set<string>>();
  for (const poly of geometry.polygons ?? []) {
    if (poly.isHole || !poly.net) continue;
    const set = pourNetsByLayer.get(poly.layerName) ?? new Set<string>();
    set.add(poly.net);
    pourNetsByLayer.set(poly.layerName, set);
  }
  const layers = geometry.conductorLayers;
  for (const rail of [...railNames].sort()) {
    const railLayers = layers.filter((l) => pourNetsByLayer.get(l)?.has(rail));
    if (!railLayers.length) continue;
    const hasAdjacentGround = railLayers.some((l) => {
      const i = layers.indexOf(l);
      return [layers[i - 1], layers[i + 1]].some((adj) => adj
        && [...(pourNetsByLayer.get(adj) ?? [])].some((n) => classify(n) === 'ground'));
    });
    if (!hasAdjacentGround) {
      const agg = railAgg.get(rail);
      if (!agg || agg.loads.size === 0) continue;
      const cap = (decapsByRail.get(rail) ?? [])[0];
      push({
        category: 'plane-pair', severity: 'info',
        netName: rail, layerName: railLayers[0],
        xMm: cap?.powerPad.x ?? geometry.boardBoundsMm?.minX ?? 0,
        yMm: cap?.powerPad.y ?? geometry.boardBoundsMm?.minY ?? 0,
        measuredMm: null, limitMm: null, loopNh: null, risk: 30,
        confidence: 'low',
        evidence: `${rail} pour on ${railLayers.join('/')} has no adjacent-layer ground pour — plane-pair capacitance is low and spreading inductance high.`,
        suggestion: `Reference ${rail} against a solid ground plane on an adjacent layer where stackup allows.`,
      });
    }
  }

  /* What-if depop impact: rails/loads that depended on removed
   * decaps (baseline = removed caps populated). */
  if (removed.size) {
    for (const rail of [...allDecapsByRail.keys()].sort()) {
      const all = allDecapsByRail.get(rail) ?? [];
      const active = decapsByRail.get(rail) ?? [];
      const removedCaps = all.filter((d) => d.removed);
      if (!removedCaps.length) continue;
      const railLoads = loadRails.filter((lr) => lr.rail === rail);
      if (active.length === 0 && railLoads.length) {
        push({
          category: 'depop-impact', severity: 'severe',
          netName: rail, layerName: null,
          xMm: removedCaps[0].powerPad.x, yMm: removedCaps[0].powerPad.y,
          measuredMm: null, limitMm: null, loopNh: null, risk: 85,
          confidence: 'high',
          evidence: `WHAT-IF: removing ${removedCaps.map((c) => c.refDes).join(', ')} leaves ${rail} with no decaps for ${railLoads.length} load(s).`,
          suggestion: `Keep at least one decap on ${rail} or accept the PDN risk explicitly.`,
          refDes: removedCaps[0].refDes,
        });
        continue;
      }
      for (const lr of railLoads) {
        const before = nearestCap(lr, all);
        const after = nearestCap(lr, active);
        if (before && after && before.cap.removed
          && after.d > thresholds.capSevereMm && before.d <= thresholds.capSevereMm) {
          push({
            category: 'depop-impact', severity: 'warning',
            netName: rail, layerName: lr.layerName, xMm: lr.x, yMm: lr.y,
            measuredMm: after.d, limitMm: thresholds.capSevereMm,
            loopNh: loopNh(after.d, after.cap), risk: 60, confidence: 'high',
            evidence: `WHAT-IF: ${lr.refDes} nearest ${rail} decap was removed ${before.cap.refDes} at ${before.d.toFixed(2)} mm; next is ${after.cap.refDes} at ${after.d.toFixed(2)} mm.`,
            suggestion: `Keep ${before.cap.refDes} populated or add a replacement near ${lr.refDes}.`,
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
  const denom = Math.max(20, result.stats.loadRails);
  const penalty = (result.counts.severe * 6 + result.counts.warning * 2
    + result.counts.info * 0.5) * (20 / denom);
  result.score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  if (result.stats.whatIf) {
    caveats.push('WHAT-IF: virtually removed components applied — not as-built.');
  }
  if (result.stats.truncated) {
    caveats.push(`Findings list capped at ${shown.length} of ${findings.length} (per-category slots reserved); counts/score cover all findings.`);
  }
  if (!result.stats.loads) {
    caveats.push('No load ICs with power pins identified — check net classification tags.');
  }
  return result;
}
