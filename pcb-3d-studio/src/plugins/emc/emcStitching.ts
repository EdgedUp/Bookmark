/**
 * EMC stitching audit (pure, DOM-free).
 *
 * Finds return-current discontinuities — signal vias far from a ground
 * stitch via, reference-net transitions, plane-split crossings (reusing
 * the signals engine so results cannot contradict it), isolated ground
 * islands, board-edge stitching gaps, and connector return gaps — with
 * an estimated return detour and relative risk per finding.
 *
 * Honesty rules: this is a heuristic audit, NOT an EMC compliance
 * verdict. Net classification is name/tag based; empty-net pours are
 * never invented into ground; antipad clearances are unmodelled;
 * suggested stitch locations are estimates that ignore keepouts.
 */
import type { IpcBoardGeometry, IpcPoint2D } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { pointInRing } from '../../core/geometry/predicates';
import { detectPlaneSplitCrossings } from '../signals/signalAnalyzer';

export type EmcSeverity = 'info' | 'warning' | 'severe';
export type EmcCategory =
  | 'via-stitch' | 'reference-transition' | 'plane-split'
  | 'ground-island' | 'edge-stitch' | 'connector-return';
export type EmcNetClass = 'ground' | 'power' | 'high-speed' | 'signal';

export interface EmcThresholds {
  /** Signal via → nearest ground via, warn above (mm). */
  stitchWarnMm: number;
  stitchSevereMm: number;
  /** Stricter limits for high-speed-tagged/classified nets. */
  highSpeedWarnMm: number;
  highSpeedSevereMm: number;
  /** Board-edge ground-via spacing gap, warn/severe above (mm). */
  edgeGapWarnMm: number;
  edgeGapSevereMm: number;
  /** Connector signal pin → nearest ground pin/via (mm). */
  connectorWarnMm: number;
  connectorSevereMm: number;
}

export const EMC_DEFAULT_THRESHOLDS: EmcThresholds = {
  stitchWarnMm: 2.54, stitchSevereMm: 5.08,
  highSpeedWarnMm: 1.27, highSpeedSevereMm: 2.54,
  edgeGapWarnMm: 12.7, edgeGapSevereMm: 25.4,
  connectorWarnMm: 2.54, connectorSevereMm: 5.08,
};

export interface EmcOptions {
  thresholds?: Partial<EmcThresholds>;
  /** User-tagged high-speed net names (exact, case-insensitive). */
  highSpeedNets?: readonly string[];
  /** What-if: refDes virtually removed — their pads stop counting as
   *  connector returns / ground ties. Copper itself stays. */
  removedRefDes?: ReadonlySet<string>;
  /** What-if jumper endpoints (board mm) tying two nets; a jumper to a
   *  ground net counts as an estimated stitch point. */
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
  xMm: number;
  yMm: number;
  /** Measured distance/gap (mm); null when not distance-based. */
  measuredMm: number | null;
  limitMm: number | null;
  /** Estimated added return-path length (mm), relative only. */
  detourMm: number;
  /** Relative risk 0..100 (ranking only, not a field strength). */
  risk: number;
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
  suggestion: string;
  suggestedStitch?: { xMm: number; yMm: number };
  refDes?: string;
}

export interface EmcAuditResult {
  findings: EmcFinding[];
  /** 100 = no findings; relative audit score, not compliance. */
  score: number;
  counts: Record<EmcSeverity, number>;
  byCategory: Record<EmcCategory, number>;
  stats: {
    signalVias: number; groundVias: number; highSpeedVias: number;
    groundIslands: number; isolatedIslands: number;
    edgeSamples: number; connectors: number;
    truncated: boolean; whatIf: boolean;
  };
  caveats: string[];
  thresholds: EmcThresholds;
}

const GROUND_RE = /^([adps]?gnd[a-z]?([_-]?\d+)?|gnd([_-][a-z0-9]+)*|vss[a-z]?([_-]?\d+)?|earth|chassis|shield|.*[_-]gnd([_-]?\d+)?)$/i;
const POWER_RE = /^([+-]?(\d+(\.\d+)?v\d*|p\d+v\d*)([_-].*)?|vcc|vdd|vdda|vddd|vin|vout|vbus|vbat|vcore|vpll|pwr|power|.*[_-](vcc|vdd|pwr))$/i;
// rf/ant/eth only as delimited tokens: PERF/GRANT/TOGETHER are not HS.
const HIGHSPEED_RE = /(clk|clock|usb|hdmi|pcie|pci_e|sata|rgmii|sgmii|lvds|mipi|ddr|serdes|(^|[_-])(eth|rf|ant|tx|rx)\d*([_-]|$)|[_-][pn]$)/i;
const CONNECTOR_RE = /^(j|cn|conn)\d/i;
const CONNECTOR_PKG_RE = /conn|header|receptacle|plug|hdr/i;

export function classifyEmcNet(
  name: string,
  highSpeedTags?: ReadonlySet<string>,
): EmcNetClass {
  const n = name.trim();
  if (!n) return 'signal';
  if (GROUND_RE.test(n)) return 'ground';
  if (highSpeedTags?.has(n.toLowerCase())) return 'high-speed';
  if (POWER_RE.test(n)) return 'power';
  if (HIGHSPEED_RE.test(n)) return 'high-speed';
  return 'signal';
}

/* Spatial grid nearest-neighbour (expanding ring search). */
class PointGrid {
  private cells = new Map<string, Array<{ x: number; y: number }>>();
  private pts: Array<{ x: number; y: number }>;
  constructor(private cellMm: number, pts: Array<{ x: number; y: number }>) {
    this.pts = pts;
    for (const p of pts) {
      const k = `${Math.floor(p.x / cellMm)},${Math.floor(p.y / cellMm)}`;
      const arr = this.cells.get(k);
      if (arr) arr.push(p); else this.cells.set(k, [p]);
    }
    this.count = pts.length;
  }
  readonly count: number;
  nearest(x: number, y: number): { x: number; y: number; dist: number } | null {
    if (!this.count) return null;
    const cx = Math.floor(x / this.cellMm);
    const cy = Math.floor(y / this.cellMm);
    const bestRef: { best: { x: number; y: number; dist: number } | null } = { best: null };
    // Sparse/clustered points: ring scan is O(ring^2) map lookups and
    // explodes when the nearest stitch is far away. Brute force over
    // a bounded point set is cheaper and exact.
    if (this.count <= 2048) {
      let best: { x: number; y: number; dist: number } | null = null;
      for (const p of this.pts) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (!best || d < best.dist) best = { x: p.x, y: p.y, dist: d };
      }
      return best;
    }
    for (let ring = 0; ring < 512; ring++) {
      if (ring > 32) {
        // Nearest is >~80mm away despite many points (clustered):
        // finish exactly by brute force instead of scanning rings.
        for (const p of this.pts) {
          const d = Math.hypot(p.x - x, p.y - y);
          if (!bestRef.best || d < bestRef.best.dist) bestRef.best = { x: p.x, y: p.y, dist: d };
        }
        break;
      }
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const arr = this.cells.get(`${cx + dx},${cy + dy}`);
          if (!arr) continue;
          for (const p of arr) {
            const d = Math.hypot(p.x - x, p.y - y);
            if (!bestRef.best || d < bestRef.best.dist) bestRef.best = { x: p.x, y: p.y, dist: d };
          }
        }
      }
      // Any unexplored cell is at least ring*cellMm away.
      if (bestRef.best && bestRef.best.dist <= ring * this.cellMm) break;
    }
    return bestRef.best;
  }
}

interface ViaPoint { x: number; y: number; net: string; from?: string; to?: string }

function collectVias(g: IpcBoardGeometry): ViaPoint[] {
  const seen = new Map<string, ViaPoint>();
  const add = (v: ViaPoint) => {
    if (!v.net) return;
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.net.toLowerCase()},${v.from ?? ''},${v.to ?? ''}`;
    const prev = seen.get(k);
    if (!prev) seen.set(k, v);
    else { /* same span duplicate */ }
  };
  for (const h of g.holes) {
    if (/non|npth|tooling/i.test(h.platingStatus)) continue;
    add({ x: h.x, y: h.y, net: h.net, from: h.fromLayer, to: h.toLayer });
  }
  for (const p of g.pads) {
    if (p.fromLayer && p.toLayer && p.fromLayer !== p.toLayer && !p.componentRef) {
      add({ x: p.x, y: p.y, net: p.net, from: p.fromLayer, to: p.toLayer });
    }
  }
  return [...seen.values()];
}

function polyArea(pts: readonly IpcPoint2D[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]; const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

const sevRank: Record<EmcSeverity, number> = { severe: 0, warning: 1, info: 2 };

export function runEmcStitchingAudit(
  geometry: IpcBoardGeometry | null,
  stackup: IpcStackupData | null,
  options: EmcOptions = {},
): EmcAuditResult {
  const thresholds: EmcThresholds = { ...EMC_DEFAULT_THRESHOLDS, ...options.thresholds };
  // Sanitize: panel clearing a field yields 0; NaN/negative/inverted
  // warn>severe would flag everything or divide by zero in risk.
  for (const k of Object.keys(thresholds) as Array<keyof EmcThresholds>) {
    if (!Number.isFinite(thresholds[k]) || thresholds[k] <= 0) {
      thresholds[k] = EMC_DEFAULT_THRESHOLDS[k];
    }
  }
  thresholds.stitchSevereMm = Math.max(thresholds.stitchSevereMm, thresholds.stitchWarnMm);
  thresholds.highSpeedSevereMm = Math.max(thresholds.highSpeedSevereMm, thresholds.highSpeedWarnMm);
  thresholds.edgeGapSevereMm = Math.max(thresholds.edgeGapSevereMm, thresholds.edgeGapWarnMm);
  thresholds.connectorSevereMm = Math.max(thresholds.connectorSevereMm, thresholds.connectorWarnMm);
  const tags = new Set((options.highSpeedNets ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean));
  const removed = options.removedRefDes ?? new Set<string>();
  const maxFindings = options.maxFindings ?? 500;
  const findings: EmcFinding[] = [];
  const caveats = [
    'Heuristic audit only — not an EMC compliance verdict or field simulation.',
    'Net classes are name/tag based; verify ground/power/high-speed assignments.',
    'Suggested stitch locations ignore keepouts, antipads and manufacturability.',
    'Reference-transition check compares adjacent reference classes per side; a shared class on either side counts as a common return.',
  ];
  const empty: EmcAuditResult = {
    findings, score: 100,
    counts: { info: 0, warning: 0, severe: 0 },
    byCategory: {
      'via-stitch': 0, 'reference-transition': 0, 'plane-split': 0,
      'ground-island': 0, 'edge-stitch': 0, 'connector-return': 0,
    },
    stats: {
      signalVias: 0, groundVias: 0, highSpeedVias: 0, groundIslands: 0,
      isolatedIslands: 0, edgeSamples: 0, connectors: 0,
      truncated: false, whatIf: removed.size > 0 || (options.jumpers?.length ?? 0) > 0,
    },
    caveats, thresholds,
  };
  if (!geometry) { caveats.push('No parsed IPC geometry — load an IPC-2581 board.'); return empty; }
  const g = geometry;
  const cls = (net: string) => classifyEmcNet(net, tags);

  const vias = collectVias(g);
  const groundVias = vias.filter((v) => cls(v.net) === 'ground');
  const jumperStitches = (options.jumpers ?? [])
    .filter((j) => cls(j.netName) === 'ground')
    .map((j) => ({ x: j.xMm, y: j.yMm }));
  const stitchGrid = new PointGrid(2.54, [
    ...groundVias.map((v) => ({ x: v.x, y: v.y })), ...jumperStitches,
  ]);
  empty.stats.groundVias = groundVias.length;
  if (!groundVias.length) caveats.push('No ground vias identified — stitch distances are unbounded.');

  /* Dominant pour net class per conductor layer (reference estimate). */
  const layerRefClass = new Map<string, EmcNetClass>();
  {
    const areaByLayerNet = new Map<string, Map<string, number>>();
    for (const poly of g.polygons ?? []) {
      if (poly.isHole || !poly.net) continue;
      const m = areaByLayerNet.get(poly.layerName) ?? new Map();
      m.set(poly.net, (m.get(poly.net) ?? 0) + polyArea(poly.points));
      areaByLayerNet.set(poly.layerName, m);
    }
    for (const [layer, m] of areaByLayerNet) {
      let bestNet = ''; let bestArea = 0;
      for (const [net, area] of m) if (area > bestArea) { bestArea = area; bestNet = net; }
      const c = cls(bestNet);
      if (c === 'ground' || c === 'power') layerRefClass.set(layer, c);
    }
  }
  const layers = g.conductorLayers;
  const adjacentRefs = (layer: string | undefined): Set<EmcNetClass> => {
    const out = new Set<EmcNetClass>();
    if (!layer) return out;
    const i = layers.indexOf(layer);
    if (i < 0) return out; // unknown layer: never judge its own pour
    for (const j of [i - 1, i + 1]) {
      const c = layers[j] ? layerRefClass.get(layers[j]) : undefined;
      if (c) out.add(c);
    }
    return out;
  };

  const clampStitch = (x: number, y: number) => {
    const b = g.boardBoundsMm;
    if (!b) return { xMm: x + 0.8, yMm: y };
    return {
      xMm: Math.min(Math.max(x + 0.8, b.minX + 0.4), b.maxX - 0.4),
      yMm: Math.min(Math.max(y, b.minY + 0.4), b.maxY - 0.4),
    };
  };

  /* 1+2. Signal-via stitching + reference transitions. */
  let fid = 0;
  for (const v of vias) {
    const c = cls(v.net);
    if (c === 'ground' || c === 'power') continue;
    empty.stats.signalVias++;
    const hs = c === 'high-speed';
    if (hs) empty.stats.highSpeedVias++;
    const warn = hs ? thresholds.highSpeedWarnMm : thresholds.stitchWarnMm;
    const severe = hs ? thresholds.highSpeedSevereMm : thresholds.stitchSevereMm;
    const near = stitchGrid.nearest(v.x, v.y);
    const dist = near?.dist ?? Infinity;
    if (dist > warn) {
      const severity: EmcSeverity = dist > severe ? 'severe' : 'warning';
      findings.push({
        id: `emc-${fid++}`, category: 'via-stitch', severity,
        netName: v.net, netClass: c, layerName: v.from ?? v.to ?? null,
        xMm: v.x, yMm: v.y,
        measuredMm: Number.isFinite(dist) ? dist : null, limitMm: warn,
        detourMm: Number.isFinite(dist) ? 2 * dist : 0,
        risk: Math.min(100, Math.round((dist / severe) * (hs ? 70 : 50))),
        confidence: near ? 'high' : 'medium',
        evidence: near
          ? `Nearest ground stitch via ${dist.toFixed(2)} mm away (limit ${warn} mm${hs ? ', high-speed' : ''}).`
          : 'No ground stitch via on the board.',
        suggestion: 'Add a ground stitch via beside this signal via, tied to the reference plane(s).',
        suggestedStitch: clampStitch(v.x, v.y),
      });
    }
    const refsFrom = adjacentRefs(v.from);
    const refsTo = adjacentRefs(v.to);
    const refFrom = [...refsFrom].join('/');
    const refTo = [...refsTo].join('/');
    // Stripline between two references: only flag when neither side
    // shares a reference class with the other (no common return).
    if (refsFrom.size && refsTo.size
      && ![...refsFrom].some((c) => refsTo.has(c))) {
      findings.push({
        id: `emc-${fid++}`, category: 'reference-transition',
        severity: hs ? 'severe' : 'warning',
        netName: v.net, netClass: c, layerName: v.to ?? v.from ?? null,
        xMm: v.x, yMm: v.y, measuredMm: null, limitMm: null,
        detourMm: near ? 2 * near.dist : 0,
        risk: hs ? 80 : 55, confidence: 'medium',
        evidence: `Reference changes ${refFrom} → ${refTo} across this via (${v.from ?? '?'} → ${v.to ?? '?'}); return current must find a decoupling/stitch path.`,
        suggestion: 'Add a nearby ground stitch via and/or local decoupling between the two reference nets.',
        suggestedStitch: clampStitch(v.x, v.y),
      });
    }
  }

  /* 3. Plane-split crossings — shared signals engine. */
  for (const c of detectPlaneSplitCrossings(g, stackup, new Set())) {
    const nc = cls(c.netName);
    findings.push({
      id: `emc-${fid++}`, category: 'plane-split',
      severity: nc === 'high-speed' ? 'severe' : 'warning',
      netName: c.netName, netClass: nc, layerName: c.signalLayer,
      xMm: c.xMm, yMm: c.yMm, measuredMm: null, limitMm: null,
      detourMm: 0, risk: nc === 'high-speed' ? 85 : 60, confidence: 'medium',
      evidence: `Trace crosses ${c.reason === 'cutout-void' ? 'a cutout void' : 'a plane split'} in reference ${c.refPlaneLayer}.`,
      suggestion: 'Reroute over continuous reference copper or bridge the split with stitching/decoupling.',
    });
  }

  /* 4. Ground islands: pours with no ground via/pad tie. */
  const groundPads = g.pads.filter(
    (p) => cls(p.net) === 'ground' && !(p.componentRef && removed.has(p.componentRef)),
  );
  for (const poly of g.polygons ?? []) {
    if (poly.isHole || cls(poly.net) !== 'ground' || poly.points.length < 3) continue;
    const area = polyArea(poly.points);
    if (area < 25) continue;
    empty.stats.groundIslands++;
    const xs = poly.points.map((p) => p.x); const ys = poly.points.map((p) => p.y);
    const bb = {
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minY: Math.min(...ys), maxY: Math.max(...ys),
    };
    const inBox = (x: number, y: number) =>
      x >= bb.minX && x <= bb.maxX && y >= bb.minY && y <= bb.maxY;
    const polyIdx = layers.indexOf(poly.layerName);
    const spanCovers = (v: ViaPoint) => {
      if (polyIdx < 0 || !v.from || !v.to) return true; // unknown: assume
      const a = layers.indexOf(v.from); const b = layers.indexOf(v.to);
      if (a < 0 || b < 0) return true;
      return polyIdx >= Math.min(a, b) && polyIdx <= Math.max(a, b);
    };
    const tied = groundVias.some((v) => spanCovers(v) && inBox(v.x, v.y)
        && pointInRing(v.x, v.y, poly.points))
      || groundPads.some((p) => p.layerName === poly.layerName
        && inBox(p.x, p.y) && pointInRing(p.x, p.y, poly.points));
    if (!tied) {
      empty.stats.isolatedIslands++;
      // Area centroid; vertex average can lie outside a concave pour,
      // so fall back to an interior sample, then a polygon vertex.
      let a2 = 0; let cx = 0; let cy = 0;
      for (let i = 0; i < poly.points.length; i++) {
        const p0 = poly.points[i]; const q = poly.points[(i + 1) % poly.points.length];
        const cross = p0.x * q.y - q.x * p0.y;
        a2 += cross; cx += (p0.x + q.x) * cross; cy += (p0.y + q.y) * cross;
      }
      if (Math.abs(a2) > 1e-9) { cx /= 3 * a2; cy /= 3 * a2; }
      else {
        cx = poly.points.reduce((t, p) => t + p.x, 0) / poly.points.length;
        cy = poly.points.reduce((t, p) => t + p.y, 0) / poly.points.length;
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
      findings.push({
        id: `emc-${fid++}`, category: 'ground-island', severity: 'warning',
        netName: poly.net, netClass: 'ground', layerName: poly.layerName,
        xMm: cx, yMm: cy, measuredMm: null, limitMm: null,
        detourMm: 0, risk: 45, confidence: 'medium',
        evidence: `Ground pour (${area.toFixed(0)} mm²) on ${poly.layerName} has no ground via or pad tie inside it — possible isolated island.`,
        suggestion: 'Tie the island to the main ground with stitch vias, or remove the pour.',
        suggestedStitch: { xMm: cx, yMm: cy },
      });
    }
  }

  /* 5. Edge stitching gaps along the profile outline. */
  const outline = g.profileOutline;
  if (outline.length >= 3 && groundVias.length) {
    const step = 2.54;
    const samples: Array<{ x: number; y: number; along: number; covered: boolean }> = [];
    let along = 0;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]; const b = outline[(i + 1) % outline.length];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.floor(segLen / step));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        const near = stitchGrid.nearest(x, y);
        samples.push({
          x, y, along,
          covered: near !== null && near.dist <= thresholds.stitchSevereMm,
        });
        along += segLen / n;
      }
    }
    empty.stats.edgeSamples = samples.length;
    const perimeter = along;
    // Circular gap scan: rotate to a covered sample so a gap wrapping
    // the outline start is one finding, not two.
    const startIdx = samples.findIndex((sm) => sm.covered);
    const ring = startIdx >= 0
      ? [...samples.slice(startIdx), ...samples.slice(0, startIdx)]
      : samples;
    let gapStart: (typeof samples)[number] | null = null;
    let gapAlong = 0;
    let gapSamples: Array<{ x: number; y: number }> = [];
    const flushGap = (endPt: { x: number; y: number }, gap: number) => {
      if (!gapStart || gap <= thresholds.edgeGapWarnMm) return;
      // Midpoint sample along the perimeter run: the chord midpoint
      // of a corner-wrapping gap can lie off-board.
      const mid = gapSamples[Math.floor(gapSamples.length / 2)] ?? endPt;
      findings.push({
        id: `emc-${fid++}`, category: 'edge-stitch',
        severity: gap > thresholds.edgeGapSevereMm ? 'severe' : 'warning',
        netName: groundVias[0].net, netClass: 'ground', layerName: null,
        xMm: mid.x, yMm: mid.y,
        measuredMm: gap, limitMm: thresholds.edgeGapWarnMm,
        detourMm: gap / 2,
        risk: Math.min(100, Math.round((gap / thresholds.edgeGapSevereMm) * 50)),
        confidence: 'medium',
        evidence: `Board-edge run of ${gap.toFixed(1)} mm with no ground via within ${thresholds.stitchSevereMm} mm of the edge (limit ${thresholds.edgeGapWarnMm} mm).`,
        suggestion: 'Add edge ground stitch vias along this perimeter run.',
        suggestedStitch: { xMm: mid.x, yMm: mid.y },
      });
    };
    let prevAlong = ring.length ? ring[0].along : 0;
    for (let i = 0; i <= ring.length; i++) {
      const sm = ring[i % ring.length];
      if (i === ring.length) {
        if (gapStart) flushGap(ring[0], gapAlong + ((ring[0].along - prevAlong + perimeter) % perimeter));
        break;
      }
      const delta = i === 0 ? 0 : (sm.along - prevAlong + perimeter) % perimeter;
      if (gapStart) gapAlong += delta;
      if (sm.covered) {
        if (gapStart) { flushGap(sm, gapAlong); gapStart = null; gapAlong = 0; gapSamples = []; }
      } else if (!gapStart) {
        gapStart = sm; gapAlong = 0; gapSamples = [sm];
      } else {
        gapSamples.push(sm);
      }
      prevAlong = sm.along;
    }
  } else if (outline.length < 3) {
    caveats.push('No board profile outline — edge stitching not evaluated.');
  }

  /* 6. Connector return: signal pins far from any ground pin/via. */
  const connectorRefs = new Set(
    g.components
      .filter((c) => CONNECTOR_RE.test(c.refDes) || CONNECTOR_PKG_RE.test(c.packageRef)
        || (/^[px]\d/i.test(c.refDes) && CONNECTOR_PKG_RE.test(c.packageRef)))
      .map((c) => c.refDes),
  );
  empty.stats.connectors = connectorRefs.size;
  if (connectorRefs.size) {
    const returnGrid = new PointGrid(2.54, [
      ...groundVias.map((v) => ({ x: v.x, y: v.y })), ...jumperStitches,
      ...groundPads.filter((p) => p.componentRef && connectorRefs.has(p.componentRef))
        .map((p) => ({ x: p.x, y: p.y })),
    ]);
    const worstByConnector = new Map<string, EmcFinding>();
    for (const p of g.pads) {
      if (!p.componentRef || !connectorRefs.has(p.componentRef)) continue;
      if (removed.has(p.componentRef)) continue;
      const c = cls(p.net);
      if (c === 'ground' || c === 'power' || !p.net) continue;
      const near = returnGrid.nearest(p.x, p.y);
      const dist = near?.dist ?? Infinity;
      if (dist <= thresholds.connectorWarnMm) continue;
      const f: EmcFinding = {
        id: `emc-${fid++}`, category: 'connector-return',
        severity: dist > thresholds.connectorSevereMm ? 'severe' : 'warning',
        netName: p.net, netClass: c, layerName: p.layerName,
        xMm: p.x, yMm: p.y,
        measuredMm: Number.isFinite(dist) ? dist : null,
        limitMm: thresholds.connectorWarnMm,
        detourMm: Number.isFinite(dist) ? 2 * dist : 0,
        risk: Math.min(100, Math.round((dist / thresholds.connectorSevereMm) * 60)),
        confidence: near ? 'high' : 'medium',
        evidence: `Connector ${p.componentRef} pin ${p.pin ?? '?'} (${p.net}) is ${Number.isFinite(dist) ? `${dist.toFixed(2)} mm` : 'unbounded'} from the nearest ground pin/via.`,
        suggestion: 'Add ground pins/vias interleaved with signal pins and bond the shell to chassis/ground.',
        refDes: p.componentRef,
      };
      const prev = worstByConnector.get(p.componentRef);
      if (!prev || (f.measuredMm ?? Infinity) > (prev.measuredMm ?? Infinity)) {
        worstByConnector.set(p.componentRef, f);
      }
    }
    findings.push(...worstByConnector.values());
  }

  findings.sort((a, b) =>
    sevRank[a.severity] - sevRank[b.severity]
    || b.risk - a.risk
    || a.category.localeCompare(b.category)
    || a.netName.localeCompare(b.netName)
    || a.xMm - b.xMm || a.yMm - b.yMm);
  empty.stats.truncated = findings.length > maxFindings;
  empty.findings = findings.slice(0, maxFindings);
  // Counts/score describe the whole audit; counting only the capped
  // list would understate severity exactly on the worst boards.
  for (const f of findings) {
    empty.counts[f.severity]++;
    empty.byCategory[f.category]++;
  }
  empty.score = Math.max(0, Math.round(
    100 - empty.counts.severe * 6 - empty.counts.warning * 2 - empty.counts.info * 0.5,
  ));
  if (empty.stats.whatIf) {
    caveats.push('WHAT-IF: virtually removed components/jumpers applied — not as-built.');
  }
  return empty;
}
