/**
 * Pure serializers for signal / copper-path results (Milestone 3).
 *
 * Kept separate from `signalAnalyzer` so the pin-to-pin and diff-pair
 * result types (copperPathGraph / signalsWorkerCore, which themselves
 * import signalAnalyzer) can be referenced type-only without a runtime
 * import cycle. Everything here is string-in/string-out: callers route
 * the output through `downloadTextFile` / `copyToClipboard`, which own
 * the redaction pipeline (exportGateway scrub + leak scan).
 */
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { formatReferenceSides } from './returnPath';
import type {
  CopperPathConfidence, CopperPinRef, PinToPinMetrics,
} from './copperPathGraph';
import type { SignalAnalysisResult } from './signalAnalyzer';
import type {
  DiffPairEndpoints, DiffPairPathResult, PinPathQueryResult, QueryTiming,
} from './signalsWorkerCore';

export interface SignalExportExtras {
  /** Latest completed pin-to-pin query, if any. */
  pinPath?: PinPathQueryResult | null;
  /** Completed diff-pair analyses keyed by pairKey (shown pairs). */
  diffPairPaths?: ReadonlyMap<string, DiffPairPathResult>
    | Readonly<Record<string, DiffPairPathResult>>;
  /** ISO timestamp; injectable for deterministic tests. */
  generatedAtIso?: string;
}

export function pinRefLabel(ref: CopperPinRef | string): string {
  return typeof ref === 'string' ? ref : `${ref.componentRef}.${ref.pin}`;
}

export function pathViaCount(path: PinToPinMetrics | null | undefined): number {
  return path ? path.hops.filter((h) => h.kind === 'via').length : 0;
}

/** Layers traversed in first-visit order (via hops contribute both ends). */
export function pathLayers(path: PinToPinMetrics | null | undefined): string[] {
  const out: string[] = [];
  if (!path) return out;
  for (const hop of path.hops) {
    if (!out.includes(hop.layerName)) out.push(hop.layerName);
    if (hop.toLayerName && !out.includes(hop.toLayerName)) out.push(hop.toLayerName);
  }
  return out;
}

export function confidenceLabel(confidence: CopperPathConfidence): string {
  switch (confidence) {
    case 'exact': return 'Length: exact copper path';
    case 'pour': return 'Length: pour hop (approx.)';
    case 'disconnected': return 'Length: disconnected';
  }
}

export function electricalLabel(estimated: boolean): string {
  return estimated ? 'Electrical: estimated' : 'Electrical: stackup-derived';
}

function diffMap(
  extras: SignalExportExtras | undefined,
): ReadonlyMap<string, DiffPairPathResult> {
  const raw = extras?.diffPairPaths;
  if (!raw) return new Map();
  return raw instanceof Map ? raw : new Map(Object.entries(raw));
}

function fmt(n: number | null | undefined, digits: number): string {
  return n === null || n === undefined || !Number.isFinite(n) ? '' : n.toFixed(digits);
}

function yesNo(v: boolean | null | undefined): string {
  return v === null || v === undefined ? '' : v ? 'YES' : 'NO';
}

/**
 * Extended signal CSV: the original per-net total-copper columns first
 * (unchanged order for existing consumers), then pin-to-pin columns for
 * the net the current pin query ran on, then diff-pair columns for nets
 * that belong to an analyzed pair. Blank where not applicable.
 */
export function serializeSignalReportCsvExtended(
  result: SignalAnalysisResult,
  extras?: SignalExportExtras,
): string {
  const sourceLabel = result.source ?? (result.isEstimated ? 'glb-estimate' : 'ipc-total-copper');
  const pin = extras?.pinPath ?? null;
  const diffs = diffMap(extras);
  const headers = [
    'Net Name', 'Net ID', 'Pins', 'Segments',
    'Total Copper Upper Bound (mm)', 'Avg Width (mm)', 'Min Width (mm)', 'Vias',
    'DC Resistance Upper Bound (ohm)', 'Prop Delay Upper Bound (ps)',
    'Estimated', 'Source',
    // Pin-to-pin (only on the queried net's row)
    'Pin Path From', 'Pin Path To', 'Pin Path Metric', 'Pin Path Found',
    'Pin Path Length (mm)', 'Pin Path Stub/Branch (mm)',
    'Pin Path Resistance (ohm)', 'Pin Path Delay (ps)', 'Pin Path Vias',
    'Pin Path Layers', 'Pin Path Hops', 'Pin Path Length Confidence',
    'Pin Path Electrical Estimated', 'Pin Path Diagnostics',
    'Return Path Min Coverage (%)', 'Return Path Worst Gap (mm)',
    'Return Path Uncovered (mm)', 'Return Path Warnings',
    'Return Path Severe', 'Return Path Split Crossings',
    'Return Path Ref Transitions', 'Return Path Reference Sides',
    'Return Path Estimated',
    'Return Path Diagnostics',
    // Diff pair (only on member nets of an analyzed pair)
    'Diff Pair', 'Diff Pair Role', 'Diff Skew Source', 'Diff Ambiguous',
    'Diff Endpoints', 'Diff Leg Pin Length (mm)', 'Diff Leg Stub (mm)',
    'Diff Delta Length (mm)', 'Diff Delta Delay (ps)', 'Diff Delta Vias',
    'Diff Length Confidence', 'Diff Electrical Estimated', 'Diff Diagnostics',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];

  // netName (lowercase) -> { pair, role } for analyzed pairs, resolved
  // through the result's own pair table so names stay authoritative.
  const diffByNet = new Map<string, { path: DiffPairPathResult; role: 'positive' | 'negative' }>();
  for (const pair of result.diffPairs) {
    const path = diffs.get(pair.pairKey);
    if (!path) continue;
    diffByNet.set(pair.positiveNetName.toLowerCase(), { path, role: 'positive' });
    diffByNet.set(pair.negativeNetName.toLowerCase(), { path, role: 'negative' });
  }

  for (const n of result.nets) {
    const p = pin && pin.path.netName.toLowerCase() === n.netName.toLowerCase()
      ? pin.path : null;
    const d = diffByNet.get(n.netName.toLowerCase());
    const leg = d ? (d.role === 'positive' ? d.path.positivePath : d.path.negativePath) : null;
    const legStub = d ? (d.role === 'positive' ? d.path.positiveStubMm : d.path.negativeStubMm) : null;
    const endpoints = d?.path.endpoints
      ? `${pinRefLabel(d.path.endpoints.positiveFrom)}->${pinRefLabel(d.path.endpoints.positiveTo)}`
        + ` / ${pinRefLabel(d.path.endpoints.negativeFrom)}->${pinRefLabel(d.path.endpoints.negativeTo)}`
      : '';
    lines.push([
      n.netName, n.netId, n.pinCount, n.segmentCount,
      fmt(n.totalLengthMm, 4), fmt(n.avgWidthMm, 4), fmt(n.minWidthMm, 4), n.viaCount,
      fmt(n.dcResistanceOhm, 6), fmt(n.propDelayPs, 2),
      yesNo(n.isEstimated), sourceLabel,
      p ? pinRefLabel(p.from) : '', p ? pinRefLabel(p.to) : '',
      p?.metric ?? '', p ? yesNo(p.found) : '',
      p ? fmt(p.lengthMm, 4) : '',
      p && p.found ? fmt(Math.max(0, n.totalLengthMm - p.lengthMm), 4) : '',
      p ? fmt(p.resistanceOhm, 6) : '', p ? fmt(p.delayPs, 2) : '',
      p ? pathViaCount(p) : '', p ? pathLayers(p).join(' > ') : '',
      p ? p.hops.length : '', p?.confidence ?? '',
      p ? yesNo(p.estimated) : '', p ? p.diagnostics.join('; ') : '',
      fmt(p?.returnPath?.summary.minCoveragePct, 1),
      p?.returnPath ? fmt(p.returnPath.summary.worstGapMm, 3) : '',
      p?.returnPath ? fmt(p.returnPath.summary.totalUncoveredMm, 3) : '',
      p?.returnPath?.summary.warningCount ?? '',
      p?.returnPath?.summary.severeCount ?? '',
      p?.returnPath?.summary.crossesSplitCount ?? '',
      p?.returnPath?.summary.referenceTransitionCount ?? '',
      p?.returnPath
        ? formatReferenceSides(p.returnPath.hops.find(
          (h) => h.hopIndex === p.returnPath!.summary.worstHopIndex,
        )?.referenceSides)
        : '',
      p?.returnPath ? yesNo(p.returnPath.summary.estimated) : '',
      p?.returnPath ? p.returnPath.diagnostics.join('; ') : '',
      d?.path.pairKey ?? '', d?.role ?? '', d?.path.skewSource ?? '',
      d ? yesNo(d.path.ambiguous) : '', endpoints,
      leg ? fmt(leg.lengthMm, 4) : '', fmt(legStub, 4),
      fmt(d?.path.deltaLengthMm, 4), fmt(d?.path.deltaDelayPs, 2),
      d?.path.deltaViaCount ?? '', leg?.confidence ?? '',
      leg ? yesNo(leg.estimated) : '', d ? d.path.diagnostics.join('; ') : '',
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

function serializePath(path: PinToPinMetrics | null): unknown {
  if (!path) return null;
  return {
    found: path.found,
    netName: path.netName,
    from: pinRefLabel(path.from),
    to: pinRefLabel(path.to),
    metric: path.metric,
    lengthMm: path.lengthMm,
    delayPs: path.delayPs,
    resistanceOhm: path.resistanceOhm,
    viaCount: pathViaCount(path),
    layers: pathLayers(path),
    lengthConfidence: path.confidence,
    electricalEstimated: path.estimated,
    diagnostics: path.diagnostics,
    hops: path.hops.map((h) => ({
      kind: h.kind,
      layerName: h.layerName,
      ...(h.toLayerName ? { toLayerName: h.toLayerName } : {}),
      from: h.from, to: h.to,
      lengthMm: h.lengthMm, widthMm: h.widthMm,
      copperOz: h.copperOz, er: h.er, isInternal: h.isInternal,
      resistanceOhm: h.resistanceOhm, delayPs: h.delayPs,
      viaPour: h.viaPour, estimated: h.estimated,
      ...(h.isArc ? { isArc: true } : {}),
      ...(h.stepInstance ? { stepInstance: h.stepInstance } : {}),
      ...(h.viaPadDiameterMm ? { viaPadDiameterMm: h.viaPadDiameterMm } : {}),
      ...(h.viaDrillDiameterMm
        ? { viaDrillDiameterMm: h.viaDrillDiameterMm } : {}),
      // Plane-hop fill: summary only, never the polygon coordinates.
      // layerName/netName/stepInstance are plain text scrubbed by the
      // export gateway like every other serialized field.
      ...(h.pourPolygon
        ? {
          planeHop: {
            layerName: h.pourPolygon.layerName,
            netName: h.pourPolygon.netName,
            ...(h.pourPolygon.stepInstance
              ? { stepInstance: h.pourPolygon.stepInstance } : {}),
            areaMm2: h.pourPolygon.areaMm2,
            bboxMm: h.pourPolygon.bboxMm,
            vertexCount: h.pourPolygon.outer.length
              + h.pourPolygon.cutouts.reduce((s, r) => s + r.length, 0),
            cutoutCount: h.pourPolygon.cutouts.length,
            truncated: h.pourPolygon.truncated,
            componentApproximated:
              h.pourPolygon.componentApproximated ?? false,
          },
        }
        : {}),
    })),
    // Every serialized return-path field (referenceNet/referenceLayer,
    // per-side referenceSides/worstSide/bestSide incl. stepInstance,
    // transition nets, diagnostics, estimated reasons) is plain text
    // routed through the export gateway scrub + leak scan by callers.
    returnPath: path.returnPath
      ? {
        summary: path.returnPath.summary,
        diagnostics: path.returnPath.diagnostics,
        estimated: path.returnPath.estimated,
        hops: path.returnPath.hops.map((h) => ({
          hopIndex: h.hopIndex, kind: h.kind,
          layerName: h.layerName,
          ...(h.toLayerName ? { toLayerName: h.toLayerName } : {}),
          status: h.status, severity: h.severity,
          coveragePct: h.coveragePct, uncoveredMm: h.uncoveredMm,
          worstGap: h.worstGap, crossesSplit: h.crossesSplit,
          referenceLayer: h.referenceLayer,
          referenceNet: h.referenceNet,
          referenceClass: h.referenceClass,
          estimated: h.estimated, estimatedReasons: h.estimatedReasons,
          diagnostics: h.diagnostics,
          sampleStepMm: h.sampleStepMm, sampleCount: h.sampleCount,
          ...(h.powerRailVia !== undefined
            ? { powerRailVia: h.powerRailVia } : {}),
          ...(h.referenceTransition !== undefined
            ? { referenceTransition: h.referenceTransition } : {}),
          // Via ring detail: layer/reference names are plain text
          // scrubbed by the gateway; counts/radius are numbers.
          ...(h.viaSides
            ? {
              viaSides: h.viaSides.map((side) => ({
                layerName: side.layerName,
                referenceLayer: side.referenceLayer,
                referenceNet: side.referenceNet,
                referenceClass: side.referenceClass,
                covered: side.covered,
                coveragePct: side.coveragePct ?? null,
                coveredSamples: side.coveredSamples ?? null,
                totalSamples: side.totalSamples ?? null,
                ringRadiusMm: side.ringRadiusMm ?? null,
                ringEstimated: side.ringEstimated ?? false,
              })),
            }
            : {}),
          // Per-side stripline detail: referenceLayer/referenceNet/
          // stepInstance inside each side are plain text scrubbed by
          // the export gateway like the headline reference fields.
          ...(h.referenceSides
            ? {
              referenceSides: h.referenceSides.map((side) => ({
                side: side.side,
                referenceLayer: side.referenceLayer,
                referenceNet: side.referenceNet,
                referenceClass: side.referenceClass,
                coveragePct: side.coveragePct,
                uncoveredMm: side.uncoveredMm,
                worstGap: side.worstGap,
                crossesSplit: side.crossesSplit,
                severity: side.severity,
                stepInstance: side.stepInstance,
              })),
              worstSide: h.worstSide ?? null,
              bestSide: h.bestSide ?? null,
            }
            : {}),
        })),
      }
      : null,
  };
}

function serializeTiming(timing: QueryTiming): unknown {
  return {
    tier: timing.tier, segmentCount: timing.segmentCount,
    budgetMs: timing.budgetMs, buildMs: timing.buildMs,
    queryMs: timing.queryMs, cacheHit: timing.cacheHit,
  };
}

function serializeEndpoints(endpoints: DiffPairEndpoints | null): unknown {
  if (!endpoints) return null;
  return {
    positiveFrom: pinRefLabel(endpoints.positiveFrom),
    positiveTo: pinRefLabel(endpoints.positiveTo),
    negativeFrom: pinRefLabel(endpoints.negativeFrom),
    negativeTo: pinRefLabel(endpoints.negativeTo),
  };
}

/** Full structured JSON export: totals, nets, pin path, diff pairs, crossings. */
export function serializeSignalReportJson(
  result: SignalAnalysisResult,
  extras?: SignalExportExtras,
): string {
  const diffs = diffMap(extras);
  const payload = {
    version: 2,
    kind: 'pcb3d-signal-report',
    generatedAt: extras?.generatedAtIso ?? new Date().toISOString(),
    source: result.source ?? (result.isEstimated ? 'glb-estimate' : 'ipc-total-copper'),
    totals: {
      totalCopperUpperBoundMm: result.totalTraceLengthMm,
      totalVias: result.totalVias,
      netCount: result.nets.length,
      diffPairCount: result.diffPairs.length,
      planeCrossingCount: result.planeCrossings.length,
    },
    nets: result.nets.map((n) => ({
      netId: n.netId, netName: n.netName, pinCount: n.pinCount,
      segmentCount: n.segmentCount,
      totalCopperUpperBoundMm: n.totalLengthMm,
      avgWidthMm: n.avgWidthMm, minWidthMm: n.minWidthMm,
      viaCount: n.viaCount,
      dcResistanceUpperBoundOhm: n.dcResistanceOhm,
      propDelayUpperBoundPs: n.propDelayPs,
      isEstimated: n.isEstimated,
      perLayer: n.perLayer,
    })),
    pinPath: extras?.pinPath
      ? { ...serializePath(extras.pinPath.path) as object, timing: serializeTiming(extras.pinPath.timing) }
      : null,
    diffPairs: result.diffPairs.map((pair) => {
      const path = diffs.get(pair.pairKey);
      return {
        pairKey: pair.pairKey,
        positiveNetId: pair.positiveNetId, positiveNetName: pair.positiveNetName,
        negativeNetId: pair.negativeNetId, negativeNetName: pair.negativeNetName,
        totalCopper: {
          positiveLengthMm: pair.positiveLengthMm,
          negativeLengthMm: pair.negativeLengthMm,
          deltaLengthMm: pair.deltaLengthMm,
          deltaDelayPs: pair.deltaDelayPs,
        },
        analysis: path ? {
          skewSource: path.skewSource,
          ambiguous: path.ambiguous,
          candidates: path.candidates,
          endpoints: serializeEndpoints(path.endpoints),
          positivePath: serializePath(path.positivePath),
          negativePath: serializePath(path.negativePath),
          deltaLengthMm: path.deltaLengthMm,
          deltaDelayPs: path.deltaDelayPs,
          deltaViaCount: path.deltaViaCount,
          positiveStubMm: path.positiveStubMm,
          negativeStubMm: path.negativeStubMm,
          timing: path.timing.map(serializeTiming),
          diagnostics: path.diagnostics,
        } : null,
      };
    }),
    planeCrossings: result.planeCrossings,
  };
  return JSON.stringify(payload, null, 2);
}

/** Human-readable pin-path summary for clipboard copy. */
export function serializePinPathSummary(
  query: PinPathQueryResult,
  totalCopperMm?: number | null,
): string {
  const p = query.path;
  const lines = [
    `Pin-to-pin copper path: ${p.netName} ${pinRefLabel(p.from)} -> ${pinRefLabel(p.to)} (metric: ${p.metric})`,
    p.found
      ? `Length ${p.lengthMm.toFixed(3)} mm`
        + (totalCopperMm != null
          ? ` of ${totalCopperMm.toFixed(3)} mm total copper (stub/branch ${Math.max(0, totalCopperMm - p.lengthMm).toFixed(3)} mm)`
          : '')
      : 'No copper path found (disconnected).',
    `Resistance ${(p.resistanceOhm * 1000).toFixed(2)} mOhm · Delay ${p.delayPs.toFixed(1)} ps · Vias ${pathViaCount(p)} · Hops ${p.hops.length}`,
    `Layers: ${pathLayers(p).join(' > ') || '(none)'}`,
    `${confidenceLabel(p.confidence)} · ${electricalLabel(p.estimated)}`,
    `Query: ${query.timing.tier} tier, ${query.timing.segmentCount} segments, `
      + `build ${query.timing.buildMs.toFixed(2)} ms, query ${query.timing.queryMs.toFixed(2)} ms`
      + `${query.timing.cacheHit ? ' (topology cache hit)' : ''}`,
  ];
  if (p.returnPath) {
    const rp = p.returnPath.summary;
    lines.push(
      `Return path: worst ${rp.worstSeverity}`
      + (rp.minCoveragePct !== null
        ? `, min reference coverage ${rp.minCoveragePct.toFixed(1)}%` : '')
      + `, worst gap ${rp.worstGapMm.toFixed(2)} mm`
      + `, uncovered ${rp.totalUncoveredMm.toFixed(2)} mm`
      + (rp.crossesSplitCount ? `, split crossings ${rp.crossesSplitCount}` : '')
      + (rp.referenceTransitionCount
        ? `, reference transitions ${rp.referenceTransitionCount}` : '')
      + (rp.estimated ? ' (estimated)' : ''),
    );
    const worst = p.returnPath.hops.find((h) => h.hopIndex === rp.worstHopIndex);
    if (worst?.referenceSides && worst.referenceSides.length > 1) {
      lines.push(
        `Worst hop references: ${formatReferenceSides(worst.referenceSides)}`
        + ' (worst side drives warning)',
      );
    } else if (worst?.referenceNet) {
      lines.push(
        `Worst hop reference: ${worst.referenceNet}`
        + (worst.referenceLayer ? ` on ${worst.referenceLayer}` : '')
        + (worst.referenceClass ? ` (${worst.referenceClass})` : ''),
      );
    }
    if (p.returnPath.diagnostics.length) {
      lines.push(`Return-path diagnostics: ${p.returnPath.diagnostics.join('; ')}`);
    }
  }
  if (p.diagnostics.length) lines.push(`Diagnostics: ${p.diagnostics.join('; ')}`);
  return lines.join('\n');
}

/** Human-readable diff-pair summary for clipboard copy. */
export function serializeDiffPairSummary(path: DiffPairPathResult): string {
  const lines = [
    `Differential pair ${path.pairKey}: skew source ${path.skewSource}`
      + (path.ambiguous ? ' (ambiguous endpoints)' : ''),
  ];
  if (path.endpoints) {
    lines.push(
      `Endpoints P ${pinRefLabel(path.endpoints.positiveFrom)}->${pinRefLabel(path.endpoints.positiveTo)}`
      + ` · N ${pinRefLabel(path.endpoints.negativeFrom)}->${pinRefLabel(path.endpoints.negativeTo)}`,
    );
  }
  const leg = (label: string, p: PinToPinMetrics | null, stub: number | null) => {
    if (!p) return;
    lines.push(
      `${label}: ${p.found ? `${p.lengthMm.toFixed(3)} mm` : 'disconnected'}`
      + (stub != null ? `, stub/branch ${stub.toFixed(3)} mm` : '')
      + `, ${confidenceLabel(p.confidence).toLowerCase()}, ${electricalLabel(p.estimated).toLowerCase()}`,
    );
  };
  leg('Positive', path.positivePath, path.positiveStubMm);
  leg('Negative', path.negativePath, path.negativeStubMm);
  lines.push(
    `Delta length ${path.deltaLengthMm == null ? 'n/a' : `${path.deltaLengthMm.toFixed(3)} mm`}`
    + ` · Delta delay ${path.deltaDelayPs == null ? 'n/a' : `${path.deltaDelayPs.toFixed(1)} ps`}`
    + ` · Delta vias ${path.deltaViaCount ?? 'n/a'}`,
  );
  if (path.diagnostics.length) lines.push(`Diagnostics: ${path.diagnostics.join('; ')}`);
  return lines.join('\n');
}
