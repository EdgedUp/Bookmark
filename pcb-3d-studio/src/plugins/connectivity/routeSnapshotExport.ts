/**
 * Exportable route / review snapshots (pure model + serialization +
 * fail-closed export orchestration).
 *
 * DOM-free: canvas capture lives in routeSnapshotCanvas.ts and is
 * injected here as `captureView`, so totals semantics, redaction
 * gating, stale-state aborts, and atomicity are unit-testable in Node.
 *
 * Totals semantics (also printed in every snapshot):
 * - logical / power-edge: series totals sum only resolved net legs,
 *   deduplicated by canonical (net, minPin, maxPin); parallel/branch
 *   legs are listed per step but excluded. A single power-edge route
 *   is one chosen series edge, so its legs count even when the edge
 *   was a parallel alternative inside the whole tree.
 * - power-tree: branching — no fake series sum; totals are n/a and
 *   the resolved unique-segment count is reported instead.
 * - fallback chords, component hops, and open-ended collapsed legs
 *   have no pin-to-pin metrics (n/a) and never enter delay/resistance
 *   totals. `partial` qualifies totals when any series net leg is
 *   unresolved, estimated, or truncated.
 */
import { deckToPdf, zipStore } from '../presentation/exporters';
import { DECK_THEMES, type Deck, type Slide } from '../presentation/types';
import {
  prepareBinaryExport, prepareTextExport, type ExportPolicy,
} from '../../utils/exportGateway';
import {
  CrossBoardExportError, mergePolicy, type DownloadTextOptions,
} from '../../utils/exportPipeline';
import {
  isCountedRouteWarning,
  type RouteOverlayLeg, type RouteOverlayReturnPathSummary,
  type RouteOverlayWarning,
} from './routeOverlayBuilder';
import type { RouteOverlayOutcome } from './routeOverlayOrchestration';
import { PLANE_HOP_LEGEND_LABEL } from '../signals/planeFill';
import { whatIfBanner } from '../bom/virtualDepop';

export type RouteSnapshotSelectionKind = 'logical' | 'power-tree' | 'power-edge';

export interface RouteSnapshotStepEntry {
  /** 1-based traversal index. */
  index: number;
  legId: string;
  kind: RouteOverlayLeg['kind'];
  label: string;
  netName: string | null;
  refDes: string | null;
  fromPin: string | null;
  toPin: string | null;
  side: string;
  layers: string[];
  viaCount: number | null;
  /** Resolved copper length, or geometric chord length when estimated. */
  lengthMm: number | null;
  delayPs: number | null;
  resistanceOhm: number | null;
  confidence: string | null;
  estimated: boolean;
  /** Parallel/branch leg: listed, excluded from series totals. */
  branch: boolean;
  countedInTotals: boolean;
  warnings: RouteOverlayWarning[];
  diagnostics: string[];
  /** Return-path summary for resolved legs; null when unresolved. */
  returnPath: RouteOverlayReturnPathSummary | null;
  /** White-wire jumper label for virtual-jumper steps. */
  virtualJumperLabel?: string | null;
}

export interface RouteSnapshotTotals {
  seriesLengthMm: number | null;
  seriesDelayPs: number | null;
  seriesResistanceOhm: number | null;
  partial: boolean;
  branching: boolean;
  resolvedUniqueSegments: number;
}

export interface RouteSnapshotModel {
  title: string;
  boardName: string;
  selectionKind: RouteSnapshotSelectionKind;
  depthMode: string;
  exportedAtIso: string;
  steps: RouteSnapshotStepEntry[];
  totals: RouteSnapshotTotals;
  warnings: RouteOverlayWarning[];
  warningCount: number;
  warningLegCount: number;
  /** WHAT-IF banner when components are virtually removed; refDes
   *  tokens scrubbed by prepareTextExport in redacted mode. */
  whatIfBanner: string | null;
  counts: {
    steps: number;
    renderedHops: number;
    totalHops: number;
    queriedSegments: number;
    resolvedSegments: number;
    denseNetNames: string[];
    queryTruncatedCount: number;
    truncated: boolean;
    branchLegCount: number;
  };
}

export interface BuildRouteSnapshotModelArgs {
  outcome: RouteOverlayOutcome;
  selectionKind: RouteSnapshotSelectionKind;
  title: string;
  boardName: string;
  depthMode: string;
  exportedAtIso: string;
  /** Virtually removed refDes (what-if depopulate), if any. */
  removedRefDes?: readonly string[];
  /** Resolved white-wire what-if jumpers assumed (toggle ON). */
  jumperCount?: number;
  /** Active what-if scenario name; scrubbed under redaction. */
  scenarioName?: string | null;
}

function canonicalLegKey(leg: RouteOverlayLeg): string | null {
  if (!leg.netName || !leg.fromPin || !leg.toPin) return null;
  const [a, b] = leg.fromPin < leg.toPin
    ? [leg.fromPin, leg.toPin] : [leg.toPin, leg.fromPin];
  return JSON.stringify([leg.netName, a, b]);
}

function legWarnings(leg: RouteOverlayLeg): RouteOverlayWarning[] {
  const seen = new Set<string>();
  const out: RouteOverlayWarning[] = [];
  for (const w of [...leg.warnings, ...leg.segments.flatMap((s) => s.warnings)]) {
    const key = `${w.kind}\u0000${w.subject ?? ''}\u0000${w.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

export function buildRouteSnapshotModel(
  args: BuildRouteSnapshotModelArgs,
): RouteSnapshotModel {
  const { outcome, selectionKind } = args;
  const branching = selectionKind === 'power-tree';
  const countedKeys = new Set<string>();
  const resolvedKeys = new Set<string>();
  let seriesLengthMm = 0;
  let seriesDelayPs = 0;
  let seriesResistanceOhm = 0;
  let partial = outcome.result.truncated || outcome.queryTruncatedCount > 0;

  const steps: RouteSnapshotStepEntry[] = outcome.result.legs.map((leg, i) => {
    const step = outcome.steps[i];
    const metrics = leg.metrics ?? null;
    // Branch = parallel alternative inside a branching tree. A chosen
    // power-edge is a single series path even if parallelIndex > 0.
    const branch = branching && leg.parallelIndex > 0;
    const key = canonicalLegKey(leg);
    let countedInTotals = false;
    if (metrics && key) {
      resolvedKeys.add(key);
      if (!branching && !branch && !countedKeys.has(key)) {
        countedKeys.add(key);
        countedInTotals = true;
        seriesLengthMm += metrics.lengthMm;
        seriesDelayPs += metrics.delayPs;
        seriesResistanceOhm += metrics.resistanceOhm;
      }
    }
    if (!branching && !branch && leg.kind === 'net'
      && (!metrics || metrics.estimated || leg.estimated)) {
      partial = true;
    }
    // A series jumper hop has no copper metrics: totals are partial.
    if (!branching && !branch && leg.kind === 'virtual-jumper') {
      partial = true;
    }
    // Geometric chord length only for a single fallback/component
    // segment. Open-ended multi-hop copper legs have metrics: null by
    // design; reporting hop 0's length as the leg length would mislead.
    const onlySegment = leg.segments.length === 1 ? leg.segments[0] : null;
    const chordLength = onlySegment
      && (onlySegment.kind === 'fallback-chord' || onlySegment.kind === 'component-hop')
      ? onlySegment.lengthMm : null;
    const layers = metrics?.layers
      ?? [...new Set(leg.segments.flatMap(
        (s) => [s.layerName, s.toLayerName].filter((l): l is string => Boolean(l)),
      ))];
    return {
      index: i + 1,
      legId: leg.legId,
      kind: leg.kind,
      label: step?.label ?? leg.netName ?? leg.refDes ?? leg.legId,
      netName: leg.netName,
      refDes: leg.refDes,
      fromPin: leg.fromPin,
      toPin: leg.toPin,
      side: step?.side ?? leg.side ?? 'TOP',
      layers,
      viaCount: metrics ? metrics.viaCount : null,
      lengthMm: metrics ? metrics.lengthMm : chordLength,
      delayPs: metrics ? metrics.delayPs : null,
      resistanceOhm: metrics ? metrics.resistanceOhm : null,
      confidence: metrics ? metrics.confidence : null,
      estimated: metrics ? metrics.estimated : true,
      branch,
      countedInTotals,
      warnings: legWarnings(leg),
      virtualJumperLabel: leg.jumperLabel ?? null,
      diagnostics: metrics
        ? [...metrics.diagnostics, ...(metrics.returnPath?.diagnostics ?? [])]
        : [],
      returnPath: metrics?.returnPath ?? null,
    };
  });

  const warnings: RouteOverlayWarning[] = [];
  const seenWarnings = new Set<string>();
  for (const step of steps) {
    for (const w of step.warnings) {
      const key = `${w.kind}\u0000${w.subject ?? ''}\u0000${w.message}`;
      if (seenWarnings.has(key)) continue;
      seenWarnings.add(key);
      warnings.push(w);
    }
  }

  return {
    title: args.title,
    boardName: args.boardName,
    selectionKind,
    depthMode: args.depthMode,
    exportedAtIso: args.exportedAtIso,
    steps,
    totals: {
      seriesLengthMm: branching ? null : seriesLengthMm,
      seriesDelayPs: branching ? null : seriesDelayPs,
      seriesResistanceOhm: branching ? null : seriesResistanceOhm,
      partial,
      branching,
      resolvedUniqueSegments: resolvedKeys.size,
    },
    warnings,
    // Info notes (open-rail) are listed but never counted as warnings.
    warningCount: warnings.filter(isCountedRouteWarning).length,
    warningLegCount: outcome.result.legs.filter(
      (l) => l.tintOverride === 'warning'
        && legWarnings(l).some(isCountedRouteWarning),
    ).length,
    whatIfBanner: whatIfBanner(
      args.removedRefDes ?? [], args.jumperCount ?? 0, args.scenarioName,
    ),
    counts: {
      steps: steps.length,
      renderedHops: outcome.result.renderedHops,
      totalHops: outcome.result.totalHops,
      queriedSegments: outcome.queriedCount,
      resolvedSegments: outcome.resolvedCount,
      denseNetNames: [...outcome.denseNetNames],
      queryTruncatedCount: outcome.queryTruncatedCount,
      truncated: outcome.result.truncated,
      branchLegCount: steps.filter((s) => s.branch).length,
    },
  };
}

/** Identifiable snapshot title from traversal labels (endpoints / chain / root rail).
 *  Net/refDes tokens in the title are scrubbed by prepareTextExport in
 *  redacted mode like every other snapshot field. */
export function deriveRouteSnapshotTitle(
  selectionKind: RouteSnapshotSelectionKind,
  outcome: RouteOverlayOutcome,
): string {
  const labels = outcome.steps.map((s) => s.label).filter(Boolean);
  if (labels.length === 0) {
    return selectionKind === 'power-tree' ? 'Power tree'
      : selectionKind === 'power-edge' ? 'Power edge' : 'Logical route';
  }
  if (selectionKind === 'power-tree') {
    const root = outcome.result.legs[0]?.netName ?? labels[0];
    return `Power tree — ${root}`;
  }
  if (selectionKind === 'power-edge') {
    const chain = labels.filter((l, i) => i === 0 || l !== labels[i - 1]);
    if (chain.length > 6) {
      return `${chain[0]} → … → ${chain[chain.length - 1]} (${labels.length} legs)`;
    }
    return chain.join(' → ');
  }
  const first = labels[0]; const last = labels[labels.length - 1];
  return first === last ? first : `${first} → ${last}`;
}

/* ------------------------------------------------------------- formatting */

export function formatMm(v: number | null): string {
  return v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(3)} mm`;
}
export function formatPs(v: number | null): string {
  return v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(1)} ps`;
}
export function formatOhm(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'n/a';
  return Math.abs(v) < 1 ? `${(v * 1000).toFixed(2)} mΩ` : `${v.toFixed(4)} Ω`;
}

function totalsSummary(model: RouteSnapshotModel): string {
  const t = model.totals;
  if (t.branching) {
    return `Series totals n/a (branching power tree) · `
      + `${t.resolvedUniqueSegments} resolved unique segment(s)`;
  }
  return `Series length ${formatMm(t.seriesLengthMm)} · `
    + `delay ${formatPs(t.seriesDelayPs)} · `
    + `resistance ${formatOhm(t.seriesResistanceOhm)}`
    + (t.partial ? ' (partial)' : '');
}

export interface RouteSnapshotLegendItem {
  key: string;
  label: string;
  color: string;
  /** 'ring' = entry/exit rings only (plane hop; no fill/chord).
   *  'dashed' = dashed chord (what-if jumper). */
  swatch: 'bar' | 'ring' | 'dashed';
}

export const ROUTE_SNAPSHOT_JUMPER_LEGEND: RouteSnapshotLegendItem = {
  key: 'jumper', label: 'what-if jumper (estimated)',
  color: '#e879f9', swatch: 'dashed',
};

const LEGEND_ITEMS: RouteSnapshotLegendItem[] = [
  { key: 'copper', label: 'copper (start → end)', color: '#38bdf8', swatch: 'bar' },
  { key: 'pour', label: 'pour hop', color: '#22d3ee', swatch: 'bar' },
  { key: 'plane', label: PLANE_HOP_LEGEND_LABEL, color: '#22d3ee', swatch: 'ring' },
  { key: 'fallback', label: 'estimated chord', color: '#94a3b8', swatch: 'bar' },
  { key: 'component', label: 'component hop (assumed)', color: '#a78bfa', swatch: 'bar' },
  { key: 'warning', label: 'shortcut / capacitor warning', color: '#facc15', swatch: 'bar' },
];

/** Legend for a model: jumper item only when the route uses one. */
export function routeSnapshotLegendItems(
  model: RouteSnapshotModel,
): RouteSnapshotLegendItem[] {
  const hasJumper = model.steps.some((s) => s.kind === 'virtual-jumper');
  return hasJumper ? [...LEGEND_ITEMS, ROUTE_SNAPSHOT_JUMPER_LEGEND] : LEGEND_ITEMS;
}

function mdCell(v: string): string {
  return v.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
}

export function formatReturnPath(step: RouteSnapshotStepEntry): string {
  const rp = step.returnPath;
  if (!rp || rp.minCoveragePct === null) return 'n/a';
  const parts = [`${rp.minCoveragePct.toFixed(1)}% cov`];
  if (rp.worstGapMm > 0) parts.push(`gap ${rp.worstGapMm.toFixed(2)} mm`);
  if (rp.crossesSplitCount > 0) parts.push(`split x${rp.crossesSplitCount}`);
  if (rp.referenceTransitionCount > 0) {
    parts.push(`ref-transition x${rp.referenceTransitionCount}`);
  }
  if (rp.referenceSidesLabel) parts.push(rp.referenceSidesLabel);
  if (rp.estimated) parts.push('est.');
  return parts.join(', ');
}

function stepFlags(step: RouteSnapshotStepEntry): string {
  const flags: string[] = [];
  if (step.branch) flags.push('branch');
  if (step.estimated) flags.push('est.');
  if (step.confidence) flags.push(step.confidence);
  for (const w of step.warnings) {
    flags.push(w.severity === 'info' ? `ℹ ${w.kind}` : `⚠ ${w.kind}`);
  }
  return flags.join(', ');
}

export function serializeRouteSnapshotMarkdown(
  model: RouteSnapshotModel,
  opts: { includeImages: boolean },
): string {
  const lines: string[] = [];
  lines.push(`# Route Snapshot — ${mdCell(model.title)}`, '');
  if (model.whatIfBanner) lines.push(`> **${mdCell(model.whatIfBanner)}**`, '');
  lines.push(`- Board: ${mdCell(model.boardName || 'board')}`);
  lines.push(`- Exported: ${model.exportedAtIso}`);
  lines.push(`- Selection: ${model.selectionKind} · depth mode: ${model.depthMode}`);
  lines.push(`- Steps: ${model.counts.steps} · hops ${model.counts.renderedHops}/${model.counts.totalHops}`
    + ` · copper resolved ${model.counts.resolvedSegments}/${model.counts.queriedSegments} segment(s)`);
  if (model.counts.denseNetNames.length > 0) {
    lines.push(`- Dense nets as chords: ${model.counts.denseNetNames.map(mdCell).join(', ')}`);
  }
  if (model.counts.queryTruncatedCount > 0) {
    lines.push(`- Segments past query cap: ${model.counts.queryTruncatedCount}`);
  }
  if (model.counts.truncated) lines.push('- Truncated at hop/edge cap');
  const infoCount = model.warnings.length - model.warningCount;
  lines.push(`- Warnings: ${model.warningCount} (${model.warningLegCount} warning leg(s))`
    + (infoCount > 0 ? ` · ${infoCount} info note(s)` : ''), '');
  lines.push('## Totals', '', totalsSummary(model), '');
  lines.push('> Totals sum only resolved series net legs (deduplicated); '
    + 'parallel/branch legs are listed but excluded. Fallback chords, '
    + 'component hops, and open-ended collapsed legs are n/a and never '
    + 'enter delay/resistance totals.'
    + (model.totals.partial ? ' Totals are partial: some series legs are unresolved, estimated, or truncated.' : ''), '');
  lines.push('## Legend', '');
  for (const item of routeSnapshotLegendItems(model)) lines.push(`- ${item.label}`);
  lines.push('');
  if (opts.includeImages) {
    lines.push('## 3D view', '', '![Route snapshot 3D view](route-snapshot.png)', '');
  }
  lines.push('## Steps', '');
  lines.push('| # | Step | Pins | Side | Layers | Via | Length | Delay | Resistance | Return path | Flags |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const step of model.steps) {
    const pins = step.fromPin && step.toPin
      ? `${step.fromPin} → ${step.toPin}` : step.fromPin ?? step.toPin ?? 'n/a';
    lines.push(`| ${step.index} | ${mdCell(step.label)} | ${mdCell(pins)} | ${step.side} `
      + `| ${mdCell(step.layers.join(', ') || 'n/a')} | ${step.viaCount ?? 'n/a'} `
      + `| ${formatMm(step.lengthMm)}${step.estimated && step.delayPs === null ? ' est.' : ''} `
      + `| ${formatPs(step.delayPs)} | ${formatOhm(step.resistanceOhm)} `
      + `| ${mdCell(formatReturnPath(step))} `
      + `| ${mdCell(stepFlags(step))} |`);
  }
  lines.push('');
  if (model.warnings.length > 0) {
    lines.push('## Warnings', '');
    for (const w of model.warnings) {
      lines.push(`- **${w.kind}**${w.subject ? ` (${mdCell(w.subject)})` : ''}: ${mdCell(w.message)}`);
    }
    lines.push('');
  }
  const diagnostics = model.steps.flatMap(
    (s) => s.diagnostics.map((d) => `- Step ${s.index}: ${mdCell(d)}`),
  );
  if (diagnostics.length > 0) {
    lines.push('## Diagnostics', '', ...diagnostics, '');
  }
  return lines.join('\n');
}

/**
 * Redacted snapshot Markdown: jumper labels and the scenario name
 * are user/mod identities the export gateway's board-token list
 * does not know, so scrub them here (fail closed, counts/banner
 * preserved) before the gateway scrubs refDes/net tokens. The
 * scenario name is dropped wholesale — token scrubbing alone would
 * leave the rest of a free-text name behind. Endpoint pin refs
 * ride the refDes tokens; the generic legend stays.
 */
export function redactRouteSnapshotJumperLabels(
  model: RouteSnapshotModel,
  markdown: string,
): string {
  const labels = [...new Set(model.steps
    .map((s) => s.virtualJumperLabel)
    .filter((l): l is string => Boolean(l)))]
    .sort((a, b) => b.length - a.length);
  let out = markdown.replace(
    /WHAT-IF scenario "(?:[^"\\]|\\.)*":/g, 'WHAT-IF:',
  );
  for (const label of labels) {
    // Word-boundary match only: a short label like "W1" must not
    // mangle unrelated tokens ("SW1", "PWM1", "W10").
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(
      new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'g'),
      'what-if jumper',
    );
  }
  return out;
}

/* ------------------------------------------------------------------- PDF */

/** Max step rows per PDF slide (960x540 page). Long wrapped pin/layer
 *  cells make rows up to ~51pt, so chunking is height-budgeted below:
 *  12 short rows fit, wrapped rows chunk fewer per slide instead of
 *  being truncated by the table renderer. */
export const ROUTE_SNAPSHOT_PDF_ROWS_PER_SLIDE = 12;
export const ROUTE_SNAPSHOT_PDF_WARNINGS_PER_SLIDE = 14;
export const ROUTE_SNAPSHOT_PDF_DIAGNOSTICS_PER_SLIDE = 10;

/** Conservative wrapped-row height estimate (pt) for PDF chunking. */
function pdfStepRowHeight(step: RouteSnapshotStepEntry): number {
  const cells: Array<[string, number]> = [
    [String(step.index), 4], [step.label, 18],
    [step.fromPin && step.toPin ? `${step.fromPin} -> ${step.toPin}` : step.fromPin ?? step.toPin ?? 'n/a', 18],
    [step.layers.join(', ') || 'n/a', 22],
    [step.viaCount === null ? 'n/a' : String(step.viaCount), 5],
    [formatMm(step.lengthMm), 12], [formatPs(step.delayPs), 10],
    [formatOhm(step.resistanceOhm), 10], [formatReturnPath(step), 18],
    [stepFlags(step), 18],
  ];
  const lines = Math.max(1, ...cells.map(
    ([text, cap]) => Math.min(3, Math.ceil(text.length / cap)),
  ));
  return lines * 14.4 + 8;
}

/** Height-budgeted step chunks: no slide's rows overflow layoutSlide. */
export function chunkRouteSnapshotPdfSteps(
  steps: RouteSnapshotStepEntry[],
): RouteSnapshotStepEntry[][] {
  const ROW_BUDGET_PT = 320; // avail ~346pt minus table header
  const chunks: RouteSnapshotStepEntry[][] = [];
  let chunk: RouteSnapshotStepEntry[] = [];
  let used = 0;
  for (const step of steps) {
    const h = pdfStepRowHeight(step);
    if (chunk.length > 0
      && (chunk.length >= ROUTE_SNAPSHOT_PDF_ROWS_PER_SLIDE || used + h > ROW_BUDGET_PT)) {
      chunks.push(chunk); chunk = []; used = 0;
    }
    chunk.push(step); used += h;
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

export function buildRouteSnapshotPdfDeck(
  model: RouteSnapshotModel,
  jpegDataUrl: string | null,
  opts: { classification?: string } = {},
): Deck {
  const t = model.totals;
  const slides: Slide[] = [];
  slides.push({
    id: 'route-cover',
    section: 'route',
    kicker: 'Route snapshot',
    title: model.title,
    subtitle: `${model.boardName || 'board'} · ${model.selectionKind} · depth ${model.depthMode} · ${model.exportedAtIso.slice(0, 10)}`,
    elements: [
      {
        kind: 'metrics',
        metrics: [
          {
            label: 'Series length',
            value: t.branching ? 'n/a' : formatMm(t.seriesLengthMm),
            sub: t.branching ? 'branching power tree' : t.partial ? 'partial' : 'resolved series',
          },
          { label: 'Delay', value: t.branching ? 'n/a' : formatPs(t.seriesDelayPs) },
          { label: 'Resistance', value: t.branching ? 'n/a' : formatOhm(t.seriesResistanceOhm) },
          {
            label: 'Warnings',
            value: String(model.warningCount),
            sub: `${model.counts.steps} steps · ${t.resolvedUniqueSegments} resolved segment(s)`,
          },
        ],
      },
      ...(jpegDataUrl
        ? [{ kind: 'image' as const, imageKey: 'route-view', caption: '3D view with route overlay (legend in footer)' }]
        : [{ kind: 'callout' as const, tone: 'info' as const, title: '3D view', text: 'No captured view embedded.' }]),
      {
        kind: 'bullets' as const,
        items: [
          ...(model.whatIfBanner ? [model.whatIfBanner] : []),
          `Legend: ${routeSnapshotLegendItems(model).map((i) => i.label).join(' · ')}`,
          totalsSummary(model),
        ],
      },
    ],
    notes: totalsSummary(model),
  });

  const stepChunks = chunkRouteSnapshotPdfSteps(model.steps);
  let chunkStart = 0;
  for (let ci = 0; ci < stepChunks.length; ci++) {
    const chunk = stepChunks[ci];
    const start = chunkStart;
    chunkStart += chunk.length;
    const page = ci + 1;
    const pages = stepChunks.length;
    slides.push({
      id: `route-steps-${page}`,
      section: 'route',
      kicker: 'Ordered steps',
      title: `Steps ${start + 1}–${start + chunk.length} of ${model.steps.length}`,
      subtitle: pages > 1 ? `Page ${page} of ${pages}` : undefined,
      elements: [{
        kind: 'table',
        columns: ['#', 'Step', 'Pins', 'Layers', 'Via', 'Length', 'Delay', 'R', 'Return', 'Flags'],
        numericCols: [0, 4, 5, 6, 7],
        rows: chunk.map((step) => [
          String(step.index),
          step.label,
          step.fromPin && step.toPin ? `${step.fromPin} -> ${step.toPin}` : step.fromPin ?? step.toPin ?? 'n/a',
          step.layers.join(', ') || 'n/a',
          step.viaCount === null ? 'n/a' : String(step.viaCount),
          formatMm(step.lengthMm),
          formatPs(step.delayPs),
          formatOhm(step.resistanceOhm),
          formatReturnPath(step),
          stepFlags(step),
        ]),
      }],
      notes: '',
    });
  }

  for (let start = 0; start < model.warnings.length; start += ROUTE_SNAPSHOT_PDF_WARNINGS_PER_SLIDE) {
    const chunk = model.warnings.slice(start, start + ROUTE_SNAPSHOT_PDF_WARNINGS_PER_SLIDE);
    slides.push({
      id: `route-warnings-${start}`,
      section: 'route',
      kicker: 'Warnings',
      title: 'Warning details',
      elements: [{
        kind: 'bullets',
        items: chunk.map((w) => `${w.severity === 'info' ? '[info] ' : ''}${w.kind}${w.subject ? ` (${w.subject})` : ''}: ${w.message}`),
      }],
      notes: '',
    });
  }

  const diagnostics = model.steps.flatMap(
    (s) => s.diagnostics.map((d) => `Step ${s.index}: ${d}`),
  );
  for (let start = 0; start < diagnostics.length; start += ROUTE_SNAPSHOT_PDF_DIAGNOSTICS_PER_SLIDE) {
    const chunk = diagnostics.slice(start, start + ROUTE_SNAPSHOT_PDF_DIAGNOSTICS_PER_SLIDE);
    slides.push({
      id: `route-diagnostics-${start}`,
      section: 'route',
      kicker: 'Diagnostics',
      title: 'Diagnostic details',
      elements: [{ kind: 'bullets', items: chunk }],
      notes: '',
    });
  }

  return {
    title: `Route Snapshot — ${model.title}`,
    subtitle: totalsSummary(model),
    author: '',
    classification: opts.classification ?? '',
    revision: '',
    boardLabel: model.boardName,
    dateIso: model.exportedAtIso,
    theme: DECK_THEMES['light-print'],
    slides,
    images: jpegDataUrl ? { 'route-view': jpegDataUrl } : {},
    redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    provenance: [],
  };
}

export function buildRouteSnapshotBundle(
  parts: { mdBytes: Uint8Array; pdfBytes: Uint8Array; pngBytes: Uint8Array },
  exportedAtIso: string,
): Uint8Array {
  return zipStore([
    { name: 'route-snapshot.md', data: parts.mdBytes },
    { name: 'route-snapshot.pdf', data: parts.pdfBytes },
    { name: 'route-snapshot.png', data: parts.pngBytes },
  ], exportedAtIso);
}

/* ------------------------------------------------------------ legend plan */

export interface RouteSnapshotLegendPlan {
  fontPx: number;
  paddingPx: number;
  swatchWPx: number;
  swatchHPx: number;
  lineHeightPx: number;
  footerHeightPx: number;
  visibleSteps: string[];
  moreText: string | null;
  summaryText: string;
  legendItems: RouteSnapshotLegendItem[];
  /** Footer rows budgeted for legend swatches (wraps on narrow images). */
  legendRows: number;
}

/** Pure footer-legend layout for the exported PNG (capped step list). */
export function planRouteSnapshotLegend(
  model: RouteSnapshotModel,
  imageWidth: number,
): RouteSnapshotLegendPlan {
  const w = Math.max(320, imageWidth || 320);
  const fontPx = Math.min(26, Math.max(11, w * 0.014));
  const paddingPx = Math.min(24, Math.max(8, w * 0.012));
  const lineHeightPx = fontPx * 1.35;
  const maxSteps = Math.min(8, Math.max(3, Math.floor(w / 200)));
  const visible = model.steps.slice(0, maxSteps);
  const moreCount = model.steps.length - visible.length;
  const visibleSteps = visible.map((s) => {
    const warn = s.warnings.some(isCountedRouteWarning) ? ' ⚠' : '';
    const branch = s.branch ? ' [branch]' : '';
    return `${s.index}. ${s.label} — ${formatMm(s.lengthMm)} / ${formatPs(s.delayPs)}${branch}${warn}`;
  });
  const moreText = moreCount > 0
    ? `+${moreCount} more — full list in MD/PDF` : null;
  // Budget legend wrap rows: estimate each item at swatch + gaps +
  // ~0.55em/char label width against the padded image width.
  const availW = Math.max(160, w - paddingPx * 2);
  const legendItems = routeSnapshotLegendItems(model);
  const itemWidths = legendItems.map(
    (i) => fontPx * 1.6 + fontPx * 1.25 + i.label.length * fontPx * 0.55,
  );
  let legendRows = 1;
  let rowW = 0;
  for (const iw of itemWidths) {
    if (rowW > 0 && rowW + iw > availW) { legendRows += 1; rowW = iw; }
    else rowW += iw;
  }
  const lines = 1 + legendRows + visibleSteps.length + (moreText ? 1 : 0);
  return {
    fontPx,
    paddingPx,
    swatchWPx: fontPx * 1.6,
    swatchHPx: Math.max(4, fontPx * 0.35),
    lineHeightPx,
    footerHeightPx: Math.ceil(paddingPx * 2 + lineHeightPx * lines),
    visibleSteps,
    moreText,
    summaryText: `${model.title} · ${totalsSummary(model)} · ${model.warningCount} warning(s)`
      + (model.whatIfBanner ? ` · ${model.whatIfBanner}` : ''),
    legendItems: legendItems.map((i) => ({ ...i })),
    legendRows,
  };
}

/* ------------------------------------------------------------ orchestration */

export interface RouteSnapshotIdentity {
  sourceSha256: string | null;
  selectionKey: string | null;
  legIds: string[];
  /** Board session token: distinguishes synthetic/no-SHA boards that
   *  share selectionKey/legIds. Panel always supplies it. */
  routeSessionId?: string | number | null;
}

export interface RouteSnapshotCaptureResult {
  pngBytes: Uint8Array;
  jpegDataUrl: string;
}

export interface ExportRouteSnapshotArgs {
  model: RouteSnapshotModel;
  identity: RouteSnapshotIdentity;
  getLiveIdentity: () => RouteSnapshotIdentity;
  localRedact: boolean;
  boardName: string;
  captureView: () => Promise<RouteSnapshotCaptureResult | null>;
  downloadText: (content: string, filename: string, opts: DownloadTextOptions) => void;
  downloadBundle: (bytes: Uint8Array, filename: string, opts: DownloadTextOptions) => void;
  toast: (msg: string) => void;
  /** Injectable for atomicity tests; defaults to deckToPdf(bundle deck). */
  buildPdf?: (model: RouteSnapshotModel, jpegDataUrl: string, classification: string) => Uint8Array;
  buildBundle?: typeof buildRouteSnapshotBundle;
}

const STALE_MESSAGE = 'Route snapshot canceled — board or active route changed.';

function identityMatches(a: RouteSnapshotIdentity, b: RouteSnapshotIdentity): boolean {
  return a.sourceSha256 === b.sourceSha256
    && (a.routeSessionId ?? null) === (b.routeSessionId ?? null)
    && a.selectionKey === b.selectionKey
    && a.legIds.length === b.legIds.length
    && a.legIds.every((id, i) => id === b.legIds[i]);
}

/**
 * Fail-closed snapshot export. Redacted: Markdown only (binary
 * artifacts withheld by policy, toast explains). Unredacted: capture,
 * composite inputs, MD/PDF/PNG/ZIP are all built and gated before the
 * single download — any failure downloads zero files.
 */
export async function exportRouteSnapshot(
  args: ExportRouteSnapshotArgs,
): Promise<{ ok: boolean; redacted: boolean; reason?: string }> {
  const { model, identity } = args;
  let redacted = args.localRedact;
  try {
    if (!identityMatches(identity, args.getLiveIdentity())) {
      throw new CrossBoardExportError(STALE_MESSAGE);
    }
    // Classification monotonicity: local side carries no label, so the
    // active policy classification survives untouched (PUBLIC is not
    // raised, ITAR/CUI/CONFIDENTIAL never lowered); redaction merges
    // monotonically (local toggle can only enable).
    const merged = mergePolicy({
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName,
      sourceSha256: identity.sourceSha256,
    });
    redacted = merged.policy.redacted;
    let policy: ExportPolicy = merged.policy;
    // Re-read live policy after async boundaries: if redaction flipped
    // on mid-export, abort fail-closed with zero downloads (injected
    // downloaders bypass downloadBlobFile's own mergePolicy re-check).
    const recheckPolicy = () => {
      const fresh = mergePolicy({
        policy: { redacted: args.localRedact, classification: '' },
        boardName: args.boardName,
        sourceSha256: identity.sourceSha256,
      });
      if (fresh.policy.redacted && !redacted) {
        redacted = true;
        throw new Error('Route snapshot canceled — redaction policy '
          + 'enabled during export; binary artifacts withheld.');
      }
      policy = fresh.policy;
    };
    const boardIdentity = {
      boardName: args.boardName,
      sourceSha256: identity.sourceSha256,
    };
    const downloadOpts: DownloadTextOptions = {
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName,
      sourceSha256: identity.sourceSha256,
    };

    if (redacted) {
      const md = redactRouteSnapshotJumperLabels(
        model, serializeRouteSnapshotMarkdown(model, { includeImages: false }),
      );
      if (!identityMatches(identity, args.getLiveIdentity())) {
        throw new CrossBoardExportError(STALE_MESSAGE);
      }
      args.downloadText(md, 'route-snapshot.md', { ...downloadOpts, format: 'md' });
      args.toast('Route snapshot exported (redacted Markdown only — '
        + 'PNG/PDF/ZIP withheld by the redaction policy).');
      return { ok: true, redacted: true };
    }

    const capture = await args.captureView();
    if (!capture || capture.pngBytes.length === 0 || !capture.jpegDataUrl) {
      throw new Error('3D view capture failed — viewer not ready or blank frame.');
    }
    if (!identityMatches(identity, args.getLiveIdentity())) {
      throw new CrossBoardExportError(STALE_MESSAGE);
    }
    recheckPolicy();

    const md = serializeRouteSnapshotMarkdown(model, { includeImages: true });
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'route-snapshot', policy, boardIdentity }, md,
    );
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const mdBytes = new TextEncoder().encode(preparedMd.content);

    const buildPdf = args.buildPdf
      ?? ((m, jpeg, classification) => deckToPdf(
        buildRouteSnapshotPdfDeck(m, jpeg, { classification }),
      ));
    const pdfBytes = buildPdf(model, capture.jpegDataUrl, policy.classification);
    const buildBundle = args.buildBundle ?? buildRouteSnapshotBundle;
    const zipBytes = buildBundle(
      { mdBytes, pdfBytes, pngBytes: capture.pngBytes },
      model.exportedAtIso,
    );

    // Gate every binary artifact through the fail-closed gateway.
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? capture.pngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        { format, label: 'route-snapshot', policy, boardIdentity }, bytes,
      );
      if (!gate.ok) throw new Error(gate.reason);
      return gate;
    });
    const zipGate = gates[2];

    if (!identityMatches(identity, args.getLiveIdentity())) {
      throw new CrossBoardExportError(STALE_MESSAGE);
    }
    recheckPolicy();
    args.downloadBundle(zipBytes, zipGate.fileName, {
      ...downloadOpts, format: 'zip', rawBytes: zipBytes,
    });
    args.toast(`Exported ${zipGate.fileName}`);
    return { ok: true, redacted: false };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    args.toast(reason);
    return { ok: false, redacted, reason };
  }
}
