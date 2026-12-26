import { gltfToBoardMm, type GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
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

export interface SignalAnalysisResult {
  nets: SignalNetMetrics[];
  diffPairs: DiffPairSkew[];
  totalTraceLengthMm: number;
  totalVias: number;
  isEstimated: boolean;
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

function isInternalLayer(layerName: string, geometry: IpcBoardGeometry | null): boolean {
  const side = geometry?.layerSides?.[layerName];
  if (side) return side.toUpperCase() === 'INTERNAL';
  return /^(?:in(?:n(?:er)?)?|int(?:ernal)?|l[2-9]|mid|gnd\d*|pwr\d*|plane\d*|sig\d+)/i.test(layerName.trim()) &&
    !/^(?:f\.|b\.|top|bot|bottom|l1$|front|back)/i.test(layerName.trim());
}

function resolveLayerCopperOz(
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
      totalTraceLengthMm: out.reduce((s, m) => s + m.totalLengthMm, 0),
      totalVias: 0,
      isEstimated: true,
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
      isEstimated: false,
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
  return {
    nets: out,
    diffPairs: detectDiffPairs(out),
    totalTraceLengthMm: out.reduce((s, m) => s + m.totalLengthMm, 0),
    totalVias: [...viaCounts.values()].reduce((s, c) => s + c, 0),
    isEstimated: false,
  };
}

export function formatResistance(ohm: number): string {
  if (ohm <= 0) return '0 mΩ';
  if (ohm < 1) return `${(ohm * 1000).toFixed(1)} mΩ`;
  return `${ohm.toFixed(3)} Ω`;
}

export function serializeSignalReportCsv(result: SignalAnalysisResult): string {
  const headers = [
    'Net Name',
    'Net ID',
    'Pins',
    'Segments',
    'Total Length (mm)',
    'Avg Width (mm)',
    'Min Width (mm)',
    'Vias',
    'DC Resistance (ohm)',
    'Prop Delay (ps)',
    'Estimated',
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
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
