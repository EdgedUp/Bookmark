import { gltfToBoardMm, type GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { pointInPolygon } from '../drc/drcEngine';
import { DIFF_PAIR_PATTERNS } from '../search/commandIndex';

export interface SignalAnalysisOptions {
  defaultCopperOz: number;
  defaultEr: number;
  temperatureC: number;
}

export interface SignalLayerBreakdown {
  layerName: string;
  lengthMm: number;
  avgWidthMm: number;
  copperOz: number;
  resistanceOhm: number;
  delayPs: number;
}

export interface SignalNetMetrics {
  netId: string;
  netName: string;
  pinCount: number;
  segmentCount: number;
  totalLengthMm: number;
  avgWidthMm: number;
  minWidthMm: number;
  viaCount: number;
  dcResistanceOhm: number;
  propDelayPs: number;
  perLayer: SignalLayerBreakdown[];
  isEstimated: boolean;
}

export interface DiffPairSkew {
  pairKey: string;
  positiveNetId: string;
  positiveNetName: string;
  negativeNetId: string;
  negativeNetName: string;
  positiveLengthMm: number;
  negativeLengthMm: number;
  deltaLengthMm: number;
  deltaDelayPs: number;
}

export interface PlaneSplitCrossing {
  netId: string;
  netName: string;
  signalLayer: string;
  refPlaneLayer: string;
  xMm: number;
  yMm: number;
  isDiffPair: boolean;
  reason: 'cutout-void' | 'plane-split';
}

export interface SignalAnalysisResult {
  nets: SignalNetMetrics[];
  diffPairs: DiffPairSkew[];
  planeCrossings: PlaneSplitCrossing[];
  totalTraceLengthMm: number;
  totalVias: number;
  isEstimated: boolean;
  /** Distinguishes GLB MST pin-span estimates from IPC-2581 total-copper upper bounds. */
  source?: 'glb-estimate' | 'ipc-total-copper';
}

const RHO_CU_20C = 1.68e-8; // ohm·m
const ALPHA_CU = 0.00393; // /°C
const OZ_TO_M = 34.798e-6; // 1 oz copper thickness in metres
const C_MM_PER_PS = 0.299792458; // speed of light in mm/ps
const VIA_RESISTANCE_OHM = 0.0005; // ~0.5 mΩ nominal plated via

function normalizeNetKey(name: string): string {
  return name.trim().toLowerCase();
}

function effectiveEr(er: number): number {
  const clamped = Math.max(1, er);
  // Microstrip approximation on FR-4 (~6.2–7.0 ps/mm around Er=4.2..4.5)
  return (clamped + 1) / 2 + ((clamped - 1) / 2) * 0.72;
}

export function copperResistanceOhm(
  lengthMm: number,
  widthMm: number,
  copperOz: number,
  temperatureC = 25,
): number {
  if (lengthMm <= 0) return 0;
  const wM = Math.max(widthMm, 0.025) * 1e-3;
  const tM = Math.max(copperOz, 0.25) * OZ_TO_M;
  const rho = RHO_CU_20C * (1 + ALPHA_CU * (temperatureC - 20));
  return rho * ((lengthMm * 1e-3) / (wM * tM));
}

export function propagationDelayPs(
  lengthMm: number,
  dielectricEr: number,
  internalLayer = false,
): number {
  if (lengthMm <= 0) return 0;
  const erEff = internalLayer ? Math.max(1, dielectricEr) : effectiveEr(dielectricEr);
  return (lengthMm * Math.sqrt(erEff)) / C_MM_PER_PS;
}

export function isInternalLayer(
  layerName: string,
  geometry: Pick<IpcBoardGeometry, 'layerSides'> | null,
): boolean {
  const side = geometry?.layerSides?.[layerName];
  if (side) return side.toUpperCase() === 'INTERNAL';
  return /^(?:in(?:n(?:er)?)?|int(?:ernal)?|l[2-9]|mid|gnd\d*|pwr\d*|plane\d*|sig\d+)/i.test(layerName.trim()) &&
    !/^(?:f\.|b\.|top|bot|bottom|l1$|front|back)/i.test(layerName.trim());
}

export function resolveLayerCopperOz(
  layerName: string,
  stackup: IpcStackupData | null,
  fallbackOz: number,
): number {
  const entry = stackup?.layersByName[layerName];
  if (entry?.copperWeightOz && entry.copperWeightOz > 0) return entry.copperWeightOz;
  if (entry?.thicknessMm && entry.thicknessMm > 0) {
    const inferred = entry.thicknessMm / 0.034798;
    if (inferred >= 0.25 && inferred <= 8) return inferred;
  }
  return fallbackOz;
}

function resolveBoardEr(stackup: IpcStackupData | null, fallbackEr: number): number {
  if (stackup) {
    const ers = stackup.orderedLayers
      .map((l) => l.dielectricEr)
      .filter((v): v is number => typeof v === 'number' && v >= 1.5 && v <= 12);
    if (ers.length > 0) {
      return ers.reduce((a, b) => a + b, 0) / ers.length;
    }
  }
  return fallbackEr;
}

/**
 * Resolves dielectric Er for a specific conductor layer from adjacent
 * dielectric layers in `stackup.orderedLayers`, falling back to `fallbackEr`.
 */
export function resolveLayerDielectricEr(
  layerName: string,
  stackup: IpcStackupData | null,
  fallbackEr: number,
): number {
  if (!stackup?.orderedLayers.length) return fallbackEr;
  const idx = stackup.orderedLayers.findIndex((l) => l.layerName === layerName);
  if (idx < 0) return fallbackEr;
  const adjacent: number[] = [];
  for (const offset of [-1, 1]) {
    const neighbor = stackup.orderedLayers[idx + offset];
    if (
      neighbor?.dielectricEr !== null &&
      neighbor?.dielectricEr !== undefined &&
      neighbor.dielectricEr >= 1.5 &&
      neighbor.dielectricEr <= 12
    ) {
      adjacent.push(neighbor.dielectricEr);
    }
  }
  if (!adjacent.length) return fallbackEr;
  return adjacent.reduce((a, b) => a + b, 0) / adjacent.length;
}

export interface LayerElectricalParams {
  copperOz: number;
  er: number;
  /** True when copper weight came from the stackup (not the fallback). */
  copperOzFromStackup: boolean;
  /** True when Er came from an adjacent stackup dielectric (not fallback). */
  erFromStackup: boolean;
}

/**
 * Per-layer copper weight + dielectric Er with provenance, so callers
 * (copper path graph) can flag electrically-estimated results when the
 * stackup did not supply a value. Resolution itself is exactly
 * {@link resolveLayerCopperOz} / {@link resolveLayerDielectricEr}.
 */
export function resolveLayerElectrical(
  layerName: string,
  stackup: IpcStackupData | null,
  fallbackOz: number,
  fallbackEr: number,
): LayerElectricalParams {
  const entry = stackup?.layersByName[layerName];
  const copperOzFromStackup = Boolean(
    entry && ((entry.copperWeightOz && entry.copperWeightOz > 0)
      || (entry.thicknessMm && entry.thicknessMm > 0
        && entry.thicknessMm / 0.034798 >= 0.25
        && entry.thicknessMm / 0.034798 <= 8)),
  );
  let erFromStackup = false;
  if (stackup?.orderedLayers.length) {
    const idx = stackup.orderedLayers.findIndex((l) => l.layerName === layerName);
    if (idx >= 0) {
      erFromStackup = [-1, 1].some((offset) => {
        const er = stackup.orderedLayers[idx + offset]?.dielectricEr;
        return er !== null && er !== undefined && er >= 1.5 && er <= 12;
      });
    }
  }
  return {
    copperOz: resolveLayerCopperOz(layerName, stackup, fallbackOz),
    er: resolveLayerDielectricEr(layerName, stackup, fallbackEr),
    copperOzFromStackup,
    erFromStackup,
  };
}

/**
 * Approximate IPC-2141 microstrip / stripline single-ended impedance (ohms).
 */
export function estimateImpedanceOhm(
  widthMm: number,
  dielectricHeightMm: number,
  er: number,
  copperOz = 1,
  internal = false,
): number {
  const w = Math.max(widthMm, 0.01);
  const h = Math.max(dielectricHeightMm, 0.01);
  const t = Math.max(copperOz * 0.034798, 0.005);
  const effEr = Math.max(er, 1.0);
  if (internal) {
    return (60 / Math.sqrt(effEr)) * Math.log((4 * (2 * h + t)) / (0.67 * Math.PI * (0.8 * w + t)));
  }
  return (87 / Math.sqrt(effEr + 1.41)) * Math.log((5.98 * h) / (0.8 * w + t));
}

function mstLengthMm(points: ReadonlyArray<[number, number]>): number {
  const n = points.length;
  if (n < 2) return 0;
  const visited = new Uint8Array(n);
  const minDist = new Float64Array(n);
  minDist.fill(Infinity);
  minDist[0] = 0;
  let total = 0;
  for (let step = 0; step < n; step++) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && minDist[i] < bestDist) {
        bestDist = minDist[i];
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    visited[bestIdx] = 1;
    total += bestDist;
    const bx = points[bestIdx][0];
    const by = points[bestIdx][1];
    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const d = Math.hypot(bx - points[j][0], by - points[j][1]);
      if (d < minDist[j]) minDist[j] = d;
    }
  }
  return total;
}

export function compareNetPair(
  pairKey: string,
  pos: SignalNetMetrics,
  neg: SignalNetMetrics,
): DiffPairSkew {
  return {
    pairKey,
    positiveNetId: pos.netId,
    positiveNetName: pos.netName,
    negativeNetId: neg.netId,
    negativeNetName: neg.netName,
    positiveLengthMm: pos.totalLengthMm,
    negativeLengthMm: neg.totalLengthMm,
    deltaLengthMm: pos.totalLengthMm - neg.totalLengthMm,
    deltaDelayPs: pos.propDelayPs - neg.propDelayPs,
  };
}

export function detectDiffPairs(metrics: readonly SignalNetMetrics[]): DiffPairSkew[] {
  const byName = new Map<string, SignalNetMetrics>();
  for (const m of metrics) byName.set(m.netName.toUpperCase(), m);
  const used = new Set<string>();
  const pairs: DiffPairSkew[] = [];

  for (const m of metrics) {
    const upper = m.netName.toUpperCase();
    if (used.has(m.netId) || m.totalLengthMm <= 0) continue;
    for (const { re, posSfx, negSfx, minStem } of DIFF_PAIR_PATTERNS) {
      const match = re.exec(upper);
      if (!match || !match[1]) continue;
      if (minStem && match[1].length < minStem) continue;
      const partnerName = `${match[1]}${negSfx}`;
      const partner = byName.get(partnerName);
      if (partner && partner.netId !== m.netId && !used.has(partner.netId)) {
        used.add(m.netId);
        used.add(partner.netId);
        pairs.push(compareNetPair(`${match[1]} (${posSfx}/${negSfx})`, m, partner));
        break;
      }
    }
  }
  return pairs.sort((a, b) => Math.abs(b.deltaLengthMm) - Math.abs(a.deltaLengthMm));
}

interface PolyBox {
  points: ReadonlyArray<{ x: number; y: number }>;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
}

function computePolyBox(points: ReadonlyArray<{ x: number; y: number }>): PolyBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let shoelace = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
    shoelace += a.x * b.y - b.x * a.y;
  }
  return { points, minX, minY, maxX, maxY, area: Math.abs(shoelace) / 2 };
}

function isCoveredByPlane(
  x: number,
  y: number,
  solids: readonly PolyBox[],
  holes: readonly PolyBox[],
): { covered: boolean; inHole: boolean } {
  let inSolid = false;
  for (const s of solids) {
    if (x < s.minX || x > s.maxX || y < s.minY || y > s.maxY) continue;
    if (pointInPolygon(x, y, s.points)) {
      inSolid = true;
      break;
    }
  }
  if (!inSolid) return { covered: false, inHole: false };
  for (const h of holes) {
    if (x < h.minX || x > h.maxX || y < h.minY || y > h.maxY) continue;
    if (pointInPolygon(x, y, h.points)) {
      return { covered: false, inHole: true };
    }
  }
  return { covered: true, inHole: false };
}

export function detectPlaneSplitCrossings(
  geometry: IpcBoardGeometry | null,
  stackup: IpcStackupData | null,
  diffPairNetIds: ReadonlySet<string>,
): PlaneSplitCrossing[] {
  if (!geometry?.polygons?.length || !geometry.traces.length) return [];

  const boardW = geometry.boardBoundsMm
    ? Math.max(1, geometry.boardBoundsMm.maxX - geometry.boardBoundsMm.minX)
    : 100;
  const boardH = geometry.boardBoundsMm
    ? Math.max(1, geometry.boardBoundsMm.maxY - geometry.boardBoundsMm.minY)
    : 100;
  const boardArea = boardW * boardH;

  const conductorSet = new Set(geometry.conductorLayers);
  const orderedCopper: string[] = [];
  if (stackup?.orderedLayers?.length) {
    const sorted = [...stackup.orderedLayers].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    for (const l of sorted) {
      const isCu =
        conductorSet.has(l.layerName) ||
        (l.copperWeightOz !== null && l.copperWeightOz > 0) ||
        /copper|conductor|plane/i.test(l.materialType ?? '');
      if (isCu && !orderedCopper.includes(l.layerName)) orderedCopper.push(l.layerName);
    }
  }
  if (orderedCopper.length < 2) {
    for (const name of geometry.conductorLayers) {
      if (!orderedCopper.includes(name)) orderedCopper.push(name);
    }
  }
  if (orderedCopper.length < 2) return [];

  const solidsByLayer = new Map<string, PolyBox[]>();
  const holesByLayer = new Map<string, PolyBox[]>();
  for (const p of geometry.polygons) {
    if (p.points.length < 3) continue;
    const box = computePolyBox(p.points);
    const map = p.isHole ? holesByLayer : solidsByLayer;
    const arr = map.get(p.layerName) ?? [];
    arr.push(box);
    map.set(p.layerName, arr);
  }

  const refPlaneSet = new Set<string>();
  const planeNameRe = /(gnd|ground|pwr|power|vcc|vdd|plane)/i;
  for (const layerName of orderedCopper) {
    const solids = solidsByLayer.get(layerName);
    if (!solids?.length) continue;
    const hasLargePour = solids.some((s) => s.area >= boardArea * 0.15);
    if (hasLargePour || planeNameRe.test(layerName)) {
      refPlaneSet.add(layerName);
    }
  }
  if (refPlaneSet.size === 0) return [];

  const layerIndex = new Map(orderedCopper.map((name, idx) => [name, idx]));
  const tracesByLayer = new Map<string, typeof geometry.traces>();
  for (const t of geometry.traces) {
    if (!t.net || t.lengthMm < 0.4) continue;
    const arr = tracesByLayer.get(t.layerName) ?? [];
    arr.push(t);
    tracesByLayer.set(t.layerName, arr);
  }

  const crossings: PlaneSplitCrossing[] = [];
  const seenBuckets = new Map<string, Array<[number, number]>>();
  const MAX_CROSSINGS = 80;

  for (const [sigLayer, rawTraces] of tracesByLayer.entries()) {
    const idx = layerIndex.get(sigLayer);
    if (idx === undefined) continue;
    const adjPlanes: string[] = [];
    if (idx > 0 && refPlaneSet.has(orderedCopper[idx - 1])) adjPlanes.push(orderedCopper[idx - 1]);
    if (idx + 1 < orderedCopper.length && refPlaneSet.has(orderedCopper[idx + 1])) {
      adjPlanes.push(orderedCopper[idx + 1]);
    }
    if (adjPlanes.length === 0) continue;

    // Prioritize diff-pair nets before general traces
    const traces = [...rawTraces].sort((a, b) => {
      const da = diffPairNetIds.has(`net/${a.net}`) ? 1 : 0;
      const db = diffPairNetIds.has(`net/${b.net}`) ? 1 : 0;
      return db - da;
    });

    for (const seg of traces) {
      if (crossings.length >= MAX_CROSSINGS * 2) break;
      const netId = `net/${seg.net}`;
      const isDiffPair = diffPairNetIds.has(netId);
      for (const refPlaneLayer of adjPlanes) {
        const solids = solidsByLayer.get(refPlaneLayer) ?? [];
        const holes = holesByLayer.get(refPlaneLayer) ?? [];
        const startCov = isCoveredByPlane(seg.x1, seg.y1, solids, holes);
        const endCov = isCoveredByPlane(seg.x2, seg.y2, solids, holes);
        if (!startCov.covered || !endCov.covered) continue;

        for (const t of [0.25, 0.5, 0.75]) {
          const sx = seg.x1 + (seg.x2 - seg.x1) * t;
          const sy = seg.y1 + (seg.y2 - seg.y1) * t;
          const midCov = isCoveredByPlane(sx, sy, solids, holes);
          if (!midCov.covered) {
            const key = `${netId}|${sigLayer}|${refPlaneLayer}`;
            const pts = seenBuckets.get(key) ?? [];
            if (pts.some(([px, py]) => Math.hypot(sx - px, sy - py) < 2.0)) break;
            pts.push([sx, sy]);
            seenBuckets.set(key, pts);
            crossings.push({
              netId,
              netName: seg.net,
              signalLayer: sigLayer,
              refPlaneLayer,
              xMm: sx,
              yMm: sy,
              isDiffPair,
              reason: midCov.inHole ? 'cutout-void' : 'plane-split',
            });
            break;
          }
        }
      }
    }
  }

  crossings.sort((a, b) => Number(b.isDiffPair) - Number(a.isDiffPair));
  return crossings.slice(0, MAX_CROSSINGS);
}

export function analyzeSignals(
  geometry: IpcBoardGeometry | null,
  stackup: IpcStackupData | null,
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  geometryIndex: GeometryIndex | null,
  options: SignalAnalysisOptions,
): SignalAnalysisResult {
  const er = resolveBoardEr(stackup, options.defaultEr);
  const netByKey = new Map<string, NetSummary>();
  for (const n of nets) {
    netByKey.set(normalizeNetKey(n.name), n);
    netByKey.set(normalizeNetKey(n.id), n);
  }

  const hasTraces = Boolean(geometry && geometry.traces.length > 0);
  if (!hasTraces) {
    // Graceful GLB-only fallback using pin MST span estimates
    const ptsByNet = new Map<string, Array<[number, number]>>();
    for (const p of pins) {
      if (!p.netId || !geometryIndex) continue;
      const box = geometryIndex.getBox(p.id);
      if (!box) continue;
      const mm = gltfToBoardMm(box.center);
      const list = ptsByNet.get(p.netId) ?? [];
      list.push([mm[0], mm[1]]);
      ptsByNet.set(p.netId, list);
    }
    const out: SignalNetMetrics[] = nets.map((n) => {
      const len = mstLengthMm(ptsByNet.get(n.id) ?? []);
      const width = 0.2;
      return {
        netId: n.id,
        netName: n.name,
        pinCount: n.pinCount,
        segmentCount: 0,
        totalLengthMm: len,
        avgWidthMm: width,
        minWidthMm: width,
        viaCount: 0,
        dcResistanceOhm: copperResistanceOhm(len, width, options.defaultCopperOz, options.temperatureC),
        propDelayPs: propagationDelayPs(len, er),
        perLayer: len > 0
          ? [{
              layerName: 'ESTIMATED (MST)',
              lengthMm: len,
              avgWidthMm: width,
              copperOz: options.defaultCopperOz,
              resistanceOhm: copperResistanceOhm(len, width, options.defaultCopperOz, options.temperatureC),
              delayPs: propagationDelayPs(len, er),
            }]
          : [],
        isEstimated: true,
      };
    });
    out.sort((a, b) => b.totalLengthMm - a.totalLengthMm);
    return {
      nets: out,
      diffPairs: detectDiffPairs(out),
      planeCrossings: [],
      totalTraceLengthMm: out.reduce((s, m) => s + m.totalLengthMm, 0),
      totalVias: 0,
      isEstimated: true,
      source: 'glb-estimate',
    };
  }

  const g = geometry!;
  const traceMap = new Map<
    string,
    Map<string, { len: number; widthSum: number; minW: number; count: number; rSum: number }>
  >();
  const viaCounts = new Map<string, number>();

  for (const h of g.holes) {
    if (!h.net) continue;
    const isVia = h.platingStatus.toUpperCase().includes('VIA');
    if (!isVia) continue;
    const matched = netByKey.get(normalizeNetKey(h.net));
    const key = matched ? matched.id : `net/${h.net}`;
    viaCounts.set(key, (viaCounts.get(key) ?? 0) + 1);
  }

  for (const seg of g.traces) {
    if (!seg.net) continue;
    const matched = netByKey.get(normalizeNetKey(seg.net));
    const key = matched ? matched.id : `net/${seg.net}`;
    let layerMap = traceMap.get(key);
    if (!layerMap) {
      layerMap = new Map();
      traceMap.set(key, layerMap);
    }
    const oz = resolveLayerCopperOz(seg.layerName, stackup, options.defaultCopperOz);
    const cur = layerMap.get(seg.layerName) ?? { len: 0, widthSum: 0, minW: Infinity, count: 0, rSum: 0 };
    cur.len += seg.lengthMm;
    cur.widthSum += seg.widthMm * seg.lengthMm;
    cur.minW = Math.min(cur.minW, seg.widthMm);
    cur.count += 1;
    cur.rSum += copperResistanceOhm(seg.lengthMm, seg.widthMm, oz, options.temperatureC);
    layerMap.set(seg.layerName, cur);
  }

  const seenIds = new Set<string>();
  const out: SignalNetMetrics[] = [];

  const buildMetric = (netId: string, netName: string, pinCount: number): SignalNetMetrics => {
    seenIds.add(netId);
    const layerMap = traceMap.get(netId);
    const viaCount = viaCounts.get(netId) ?? 0;
    const perLayer: SignalLayerBreakdown[] = [];
    let totalLen = 0;
    let totalWeightedW = 0;
    let minW = Infinity;
    let segCount = 0;
    let rSum = viaCount * VIA_RESISTANCE_OHM;
    let delaySum = 0;

    if (layerMap) {
      for (const [layerName, agg] of layerMap.entries()) {
        const avgW = agg.len > 0 ? agg.widthSum / agg.len : 0.2;
        const oz = resolveLayerCopperOz(layerName, stackup, options.defaultCopperOz);
        const layerEr = resolveLayerDielectricEr(layerName, stackup, er);
        const delayPs = propagationDelayPs(agg.len, layerEr, isInternalLayer(layerName, g));
        perLayer.push({
          layerName,
          lengthMm: agg.len,
          avgWidthMm: avgW,
          copperOz: oz,
          resistanceOhm: agg.rSum,
          delayPs,
        });
        totalLen += agg.len;
        totalWeightedW += agg.widthSum;
        minW = Math.min(minW, agg.minW);
        segCount += agg.count;
        rSum += agg.rSum;
        delaySum += delayPs;
      }
      perLayer.sort((a, b) => b.lengthMm - a.lengthMm);
    }

    return {
      netId,
      netName,
      pinCount,
      segmentCount: segCount,
      totalLengthMm: totalLen,
      avgWidthMm: totalLen > 0 ? totalWeightedW / totalLen : 0,
      minWidthMm: Number.isFinite(minW) ? minW : 0,
      viaCount,
      dcResistanceOhm: totalLen > 0 || viaCount > 0 ? rSum : 0,
      propDelayPs: delaySum,
      perLayer,
      isEstimated: true,
    };
  };

  for (const n of nets) {
    out.push(buildMetric(n.id, n.name, n.pinCount));
  }
  for (const netId of traceMap.keys()) {
    if (!seenIds.has(netId)) {
      out.push(buildMetric(netId, netId.replace(/^net\//, ''), 0));
    }
  }

  out.sort((a, b) => b.totalLengthMm - a.totalLengthMm || a.netName.localeCompare(b.netName));
  const diffPairs = detectDiffPairs(out);
  const diffPairNetIds = new Set<string>();
  for (const p of diffPairs) {
    diffPairNetIds.add(p.positiveNetId);
    diffPairNetIds.add(p.negativeNetId);
  }
  return {
    nets: out,
    diffPairs,
    planeCrossings: detectPlaneSplitCrossings(g, stackup, diffPairNetIds),
    totalTraceLengthMm: out.reduce((s, m) => s + m.totalLengthMm, 0),
    totalVias: [...viaCounts.values()].reduce((s, c) => s + c, 0),
    isEstimated: true,
    source: 'ipc-total-copper',
  };
}

export function formatResistance(ohm: number): string {
  if (ohm <= 0) return '0 mΩ';
  if (ohm < 1) return `${(ohm * 1000).toFixed(1)} mΩ`;
  return `${ohm.toFixed(3)} Ω`;
}

export function serializeSignalReportCsv(result: SignalAnalysisResult): string {
  const sourceLabel = result.source ?? (result.isEstimated ? 'glb-estimate' : 'ipc-total-copper');
  const headers = [
    'Net Name',
    'Net ID',
    'Pins',
    'Segments',
    'Total Copper Upper Bound (mm)',
    'Avg Width (mm)',
    'Min Width (mm)',
    'Vias',
    'DC Resistance Upper Bound (ohm)',
    'Prop Delay Upper Bound (ps)',
    'Estimated',
    'Source',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const n of result.nets) {
    lines.push(
      [
        n.netName,
        n.netId,
        n.pinCount,
        n.segmentCount,
        n.totalLengthMm.toFixed(4),
        n.avgWidthMm.toFixed(4),
        n.minWidthMm.toFixed(4),
        n.viaCount,
        n.dcResistanceOhm.toFixed(6),
        n.propDelayPs.toFixed(2),
        n.isEstimated ? 'YES' : 'NO',
        sourceLabel,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function serializePlaneCrossingsCsv(crossings: readonly PlaneSplitCrossing[]): string {
  const headers = ['Net', 'Diff Pair', 'Signal Layer', 'Ref Plane Layer', 'Reason', 'X (mm)', 'Y (mm)'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const c of crossings) {
    lines.push(
      [
        c.netName,
        c.isDiffPair ? 'YES' : 'NO',
        c.signalLayer,
        c.refPlaneLayer,
        c.reason,
        c.xMm.toFixed(3),
        c.yMm.toFixed(3),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
