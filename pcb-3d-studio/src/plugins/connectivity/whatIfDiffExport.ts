/**
 * What-If Change Diff export (pure model + fail-closed orchestration).
 *
 * MD + chunked PDF + PNG (opaque capped legend footer) in one
 * deterministic atomic in-memory ZIP; any failure or stale-state
 * signature change after capture downloads zero files. Redaction
 * merges monotonically (mergePolicy): redacted exports are
 * Markdown only, every serialized field scrubbed (rows, chains,
 * causes, labels, ledger, scenario, filename), binaries withheld
 * with an explanatory toast and no dangling image reference.
 */
import { deckToPdf, zipStore } from '../presentation/exporters';
import { DECK_THEMES, type Deck, type Slide } from '../presentation/types';
import {
  prepareBinaryExport, prepareTextExport, type ExportPolicy,
} from '../../utils/exportGateway';
import {
  CrossBoardExportError, mergePolicy, type DownloadTextOptions,
} from '../../utils/exportPipeline';
import type {
  RouteSnapshotCaptureResult, RouteSnapshotLegendPlan,
} from './routeSnapshotExport';
import {
  DIFF_STATUS_ORDER, type WhatIfChangeDiff, type WhatIfDiffRow,
} from './whatIfChangeDiff';

export const WHATIF_DIFF_PDF_ROWS_PER_SLIDE = 8;
export const WHATIF_DIFF_LEGEND_MAX_ROWS = 8;

export const WHATIF_DIFF_BANNER = 'WHAT-IF CHANGE DIFF — estimated '
  + 'model, not as-built. Lifted leads are modeled severed; trace '
  + 'cuts are NOT modeled (existing copper is not severed).';

export interface WhatIfDiffExportModel {
  boardName: string;
  scenarioName: string | null;
  exportedAtIso: string;
  diff: WhatIfChangeDiff;
  viewMode: string;
  selectedRowId: string | null;
}

/** Stale-state signature: board/scenario/removed/toggles/jumpers
 *  (incl. sides)/lifted/route/tree opts/selected row. */
export function whatIfDiffSignature(parts: {
  boardKey: string | null;
  scenarioName: string | null;
  removedIds: readonly string[];
  dnpSyncOn: boolean;
  jumperSyncOn: boolean;
  jumpers: ReadonlyArray<{
    id: string; fromPinId: string; toPinId: string;
    fromSide?: string; toSide?: string; cutTraceRequired?: boolean;
  }>;
  lifted: ReadonlyArray<{ pinId: string; mode: string }>;
  routeFrom: string;
  routeTo: string;
  pathMode: string;
  powerTreeRoot: string | null;
  powerTreeAllDomains: boolean;
  avoidPowerGround: boolean;
  treeDepth: number;
  voltageRailsOnly: boolean;
  viewMode: string;
  selectedRowId: string | null;
}): string {
  return JSON.stringify({
    board: parts.boardKey,
    scenario: parts.scenarioName,
    removed: [...parts.removedIds].sort(),
    dnp: parts.dnpSyncOn,
    jumpersOn: parts.jumperSyncOn,
    jumpers: parts.jumpers.map((j) => [
      j.id, j.fromPinId, j.fromSide ?? 'pad',
      j.toPinId, j.toSide ?? 'pad', Boolean(j.cutTraceRequired),
    ]).sort(),
    lifted: parts.lifted.map((l) => [l.pinId, l.mode]).sort(),
    route: [parts.routeFrom, parts.routeTo, parts.pathMode,
      parts.avoidPowerGround],
    tree: [parts.treeDepth, parts.voltageRailsOnly,
      parts.powerTreeRoot, parts.powerTreeAllDomains],
    view: parts.viewMode,
    selected: parts.selectedRowId,
  });
}

const fmtMm = (v: number | null): string =>
  v === null ? 'n/a' : `${v.toFixed(2)} mm`;
const chainText = (tokens: string[]): string =>
  tokens.length ? tokens.join(' → ') : '(no path)';
const mdCell = (v: string): string =>
  v.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

export function serializeWhatIfDiffMarkdown(
  model: WhatIfDiffExportModel,
  opts: { includeImages: boolean },
): string {
  const { diff } = model;
  const lines: string[] = [
    '# What-If Change Diff',
    '',
    `> **${WHATIF_DIFF_BANNER}**`,
    '',
    `- Board: ${model.boardName || 'board'}`,
    ...(model.scenarioName
      ? [`- WHAT-IF scenario "${model.scenarioName}"`] : []),
    `- Exported: ${model.exportedAtIso}`,
    `- View: ${model.viewMode}`,
    `- Rail root: ${diff.railRootLabel ?? 'n/a'}`,
    `- Changes: ${diff.rows.length} `
      + `(${DIFF_STATUS_ORDER.map((s) => `${s} ${diff.counts[s]}`).join(', ')})`,
    `- Unchanged pairs omitted: ${diff.unchangedCount}`,
    `- Evaluated pairs: ${diff.evaluatedPairs}`
      + `${diff.truncated ? ' (truncated at caps)' : ''}`,
    '',
    '## Mod ledger',
    '',
    `- Manual removals: ${diff.ledger.manualRemoved.join(', ') || 'none'}`,
    `- Rework DNP removals: ${diff.ledger.reworkRemoved.join(', ') || 'none'}`,
    ...diff.ledger.jumpers.map((j) =>
      `- Jumper ${j.label}: ${j.fromLabel} (${j.fromSide}) → `
      + `${j.toLabel} (${j.toSide})`
      + `${j.parallelCount > 1 ? ` ×${j.parallelCount} parallel` : ''}`
      + `${j.cutTraceRequired ? ' — trace cut required (NOT modeled)' : ''}`),
    ...diff.ledger.lifted.map((l) =>
      `- Lifted ${l.pinKey}: ${l.mode} (${l.labels.join(', ')}) — modeled severed`),
    ...diff.ledger.skipped.map((m) => `- Skipped: ${m}`),
    `- ${diff.ledger.cutTraceNote}`,
    '',
    '## Changes',
    '',
  ];
  if (diff.rows.length === 0) {
    lines.push('No from-to changes under the current what-if mods.', '');
  } else {
    lines.push(
      '| Status | From | To | Baseline chain | What-if chain | Δ length | Causes |',
      '|---|---|---|---|---|---|---|',
    );
    for (const row of diff.rows) {
      lines.push(`| ${row.status} | ${mdCell(row.fromLabel)} `
        + `| ${mdCell(row.toLabel)} | ${mdCell(chainText(row.baselineChain))} `
        + `| ${mdCell(chainText(row.effectiveChain))} `
        + `| ${row.lengthDeltaMm === null ? 'n/a' : `${row.lengthDeltaMm >= 0 ? '+' : ''}${row.lengthDeltaMm.toFixed(2)} mm`} `
        + `| ${mdCell(row.causes.join(', ') || '—')}`
        + `${row.causesEstimated ? ' (attribution estimated)' : ''} |`);
    }
    lines.push('');
    for (const row of diff.rows) {
      if (row.estimatedNote) {
        lines.push(`- ${row.fromLabel} → ${row.toLabel}: ${row.estimatedNote}`);
      }
    }
    lines.push('');
  }
  if (opts.includeImages) {
    lines.push('![What-if diff 3D view](whatif-diff.png)', '');
  }
  lines.push(
    'Legend: red dashed = severed (as-built chain), amber = rerouted '
    + 'what-if chain, emerald/cyan dashed = bridged, violet split '
    + 'ring = lifted lead.',
  );
  return lines.join('\n');
}

/**
 * Redacted diff: every identity-bearing field replaced wholesale
 * (labels, specs, chain tokens, causes, ledger, scenario, board);
 * counts/statuses/lengths survive. Gateway token scrubbing then
 * runs on top as a second fail-closed layer.
 */
export function redactWhatIfDiffModel(
  model: WhatIfDiffExportModel,
): WhatIfDiffExportModel {
  const row = (r: WhatIfDiffRow, i: number): WhatIfDiffRow => ({
    ...r,
    id: `diff:redacted:${i}`,
    fromLabel: 'REDACTED',
    toLabel: 'REDACTED',
    fromSpec: 'REDACTED',
    toSpec: 'REDACTED',
    baselineChain: r.baselineChain.map((t) =>
      `${t.split(':')[0]}:REDACTED`),
    effectiveChain: r.effectiveChain.map((t) =>
      `${t.split(':')[0]}:REDACTED`),
    usesJumper: r.usesJumper.map(() => 'what-if jumper'),
    usesLifted: r.usesLifted.map(() => 'REDACTED'),
    causes: r.causes.map((c) =>
      c.startsWith('removed') ? 'removed REDACTED'
        : c.startsWith('jumper') ? 'jumper what-if jumper'
        : 'lifted REDACTED'),
    baselinePath: null,
    effectivePath: null,
  });
  const d = model.diff;
  return {
    boardName: 'REDACTED',
    scenarioName: null,
    exportedAtIso: model.exportedAtIso,
    viewMode: model.viewMode,
    selectedRowId: null,
    diff: {
      ...d,
      rows: d.rows.map(row),
      railRootLabel: d.railRootLabel ? 'REDACTED' : null,
      ledger: {
        manualRemoved: d.ledger.manualRemoved.map(() => 'REDACTED'),
        reworkRemoved: d.ledger.reworkRemoved.map(() => 'REDACTED'),
        jumpers: d.ledger.jumpers.map((j) => ({
          ...j, label: 'what-if jumper',
          fromLabel: 'REDACTED', toLabel: 'REDACTED',
        })),
        lifted: d.ledger.lifted.map((l) => ({
          ...l, pinKey: 'REDACTED',
          labels: l.labels.map(() => 'what-if jumper'),
        })),
        skipped: d.ledger.skipped.map(() => 'skipped mod (redacted)'),
        conflicting: d.ledger.conflicting
          .map(() => 'conflicting mod (redacted)'),
        cutTraceRequired: d.ledger.cutTraceRequired
          .map(() => 'what-if jumper'),
        cutTraceNote: d.ledger.cutTraceNote,
      },
    },
  };
}

export function chunkWhatIfDiffPdfRows(
  rows: WhatIfDiffRow[],
): WhatIfDiffRow[][] {
  const chunks: WhatIfDiffRow[][] = [];
  for (let i = 0; i < rows.length; i += WHATIF_DIFF_PDF_ROWS_PER_SLIDE) {
    chunks.push(rows.slice(i, i + WHATIF_DIFF_PDF_ROWS_PER_SLIDE));
  }
  return chunks;
}

export function buildWhatIfDiffPdfDeck(
  model: WhatIfDiffExportModel,
  jpegDataUrl: string | null,
  opts: { classification?: string } = {},
): Deck {
  const { diff } = model;
  const slides: Slide[] = [{
    id: 'diff-cover',
    section: 'what-if diff',
    kicker: 'What-if change diff',
    title: 'What-If Change Diff',
    subtitle: `${model.boardName || 'board'} · ${diff.rows.length} change(s) · ${model.exportedAtIso.slice(0, 10)}`,
    elements: [
      {
        kind: 'metrics',
        metrics: DIFF_STATUS_ORDER.slice(0, 3).map((s): { label: string; value: string } => ({
          label: s, value: String(diff.counts[s]),
        })).concat([{
          label: 'rail Δ',
          value: String(diff.counts['rail-lost']
            + diff.counts['rail-gained'] + diff.counts.reparented),
        }]),
      },
      ...(jpegDataUrl
        ? [{ kind: 'image' as const, imageKey: 'diff-view', caption: '3D view with diff overlay (legend in footer)' }]
        : [{ kind: 'callout' as const, tone: 'info' as const, title: '3D view', text: 'No captured view embedded.' }]),
      {
        kind: 'bullets',
        items: [
          WHATIF_DIFF_BANNER,
          `Unchanged pairs omitted: ${diff.unchangedCount}`,
          'Legend: red dashed severed · amber rerouted · '
            + 'emerald/cyan dashed bridged · violet split ring lifted lead',
        ],
      },
    ],
    notes: WHATIF_DIFF_BANNER,
  }];
  const chunks = chunkWhatIfDiffPdfRows(diff.rows);
  chunks.forEach((chunk, ci) => {
    slides.push({
      id: `diff-rows-${ci + 1}`,
      section: 'what-if diff',
      kicker: 'Changes',
      title: `Changes ${ci * WHATIF_DIFF_PDF_ROWS_PER_SLIDE + 1}–`
        + `${ci * WHATIF_DIFF_PDF_ROWS_PER_SLIDE + chunk.length} of ${diff.rows.length}`,
      subtitle: chunks.length > 1 ? `Page ${ci + 1} of ${chunks.length}` : undefined,
      elements: [{
        kind: 'table',
        columns: ['Status', 'From → To', 'Baseline', 'What-if', 'Δ mm', 'Causes'],
        numericCols: [4],
        rows: chunk.map((r) => [
          r.status,
          `${r.fromLabel} → ${r.toLabel}`,
          chainText(r.baselineChain),
          chainText(r.effectiveChain),
          r.lengthDeltaMm === null ? 'n/a' : r.lengthDeltaMm.toFixed(2),
          r.causes.join(', ')
            + (r.causesEstimated ? ' (attribution estimated)' : ''),
        ]),
      }],
      notes: '',
    });
  });
  const ledgerLines = [
    `Manual removals: ${diff.ledger.manualRemoved.join(', ') || 'none'}`,
    `Rework DNP removals: ${diff.ledger.reworkRemoved.join(', ') || 'none'}`,
    ...diff.ledger.jumpers.map((j) =>
      `Jumper ${j.label}: ${j.fromLabel} (${j.fromSide}) → ${j.toLabel} (${j.toSide})`
      + `${j.parallelCount > 1 ? ` ×${j.parallelCount} parallel` : ''}`
      + `${j.cutTraceRequired ? ' — trace cut NOT modeled' : ''}`),
    ...diff.ledger.lifted.map((l) =>
      `Lifted ${l.pinKey}: ${l.mode} (${l.labels.join(', ')})`),
    ...diff.ledger.skipped.map((m) => `Skipped: ${m}`),
    diff.ledger.cutTraceNote,
  ];
  for (let i = 0; i < ledgerLines.length; i += 12) {
    slides.push({
      id: `diff-ledger-${i}`,
      section: 'what-if diff',
      kicker: 'Mod ledger',
      title: 'Mod ledger',
      elements: [{
        kind: 'bullets', items: ledgerLines.slice(i, i + 12),
      }],
      notes: '',
    });
  }
  return {
    title: 'What-If Change Diff',
    subtitle: WHATIF_DIFF_BANNER,
    author: '',
    classification: opts.classification ?? '',
    revision: '',
    boardLabel: model.boardName,
    dateIso: model.exportedAtIso,
    theme: DECK_THEMES['light-print'],
    slides,
    images: jpegDataUrl ? { 'diff-view': jpegDataUrl } : {},
    redaction: {
      boardName: false, netNames: false, partNumbers: false, refDes: false,
    },
    provenance: [],
  };
}

export function buildWhatIfDiffBundle(
  parts: { mdBytes: Uint8Array; pdfBytes: Uint8Array; pngBytes: Uint8Array },
  exportedAtIso: string,
): Uint8Array {
  // Deterministic: fixed entry order/names, zipStore timestamps
  // derive from exportedAtIso, CRC32 per entry.
  return zipStore([
    { name: 'whatif-diff.md', data: parts.mdBytes },
    { name: 'whatif-diff.pdf', data: parts.pdfBytes },
    { name: 'whatif-diff.png', data: parts.pngBytes },
  ], exportedAtIso);
}

/** Pure opaque-footer legend plan for the diff PNG (capped rows). */
export function planWhatIfDiffLegend(
  model: WhatIfDiffExportModel, imageWidth: number,
): RouteSnapshotLegendPlan {
  const w = Math.max(320, imageWidth || 320);
  const fontPx = Math.min(26, Math.max(11, w * 0.014));
  const paddingPx = Math.min(24, Math.max(8, w * 0.012));
  const lineHeightPx = fontPx * 1.35;
  const visible = model.diff.rows.slice(0, WHATIF_DIFF_LEGEND_MAX_ROWS);
  const moreCount = model.diff.rows.length - visible.length;
  const legendItems = [
    { key: 'severed', label: 'severed (as-built)', color: '#ef4444', swatch: 'dashed' as const },
    { key: 'rerouted', label: 'rerouted', color: '#f59e0b', swatch: 'bar' as const },
    { key: 'bridged', label: 'bridged (what-if)', color: '#10b981', swatch: 'dashed' as const },
    { key: 'lifted', label: 'lifted lead', color: '#a78bfa', swatch: 'ring' as const },
  ];
  const availW = Math.max(160, w - paddingPx * 2);
  let legendRows = 1;
  let rowW = 0;
  for (const item of legendItems) {
    const iw = fontPx * 1.6 + fontPx * 1.25 + item.label.length * fontPx * 0.55;
    if (rowW > 0 && rowW + iw > availW) { legendRows += 1; rowW = iw; }
    else rowW += iw;
  }
  const visibleSteps = visible.map((r, i) =>
    `${i + 1}. [${r.status}] ${r.fromLabel} → ${r.toLabel}`
    + `${r.causesEstimated ? ' (attribution estimated)' : ''}`);
  const lines = 1 + legendRows + visibleSteps.length
    + (moreCount > 0 ? 1 : 0);
  return {
    fontPx,
    paddingPx,
    swatchWPx: fontPx * 1.6,
    swatchHPx: Math.max(4, fontPx * 0.35),
    lineHeightPx,
    footerHeightPx: Math.ceil(paddingPx * 2 + lineHeightPx * lines),
    visibleSteps,
    moreText: moreCount > 0 ? `+${moreCount} more — full list in MD/PDF` : null,
    summaryText: `WHAT-IF CHANGE DIFF · ${model.diff.rows.length} change(s) · `
      + 'lifted leads modeled; trace cuts NOT severed',
    legendItems,
    legendRows,
  };
}

export interface ExportWhatIfDiffArgs {
  model: WhatIfDiffExportModel;
  /** Signature captured before any await. */
  signature: string;
  getLiveSignature: () => string;
  localRedact: boolean;
  boardName: string;
  sourceSha256: string | null;
  captureView: () => Promise<RouteSnapshotCaptureResult | null>;
  downloadText: (content: string, filename: string, opts: DownloadTextOptions) => void;
  downloadBundle: (bytes: Uint8Array, filename: string, opts: DownloadTextOptions) => void;
  toast: (msg: string) => void;
  buildPdf?: (model: WhatIfDiffExportModel, jpeg: string, classification: string) => Uint8Array;
  buildBundle?: typeof buildWhatIfDiffBundle;
}

const STALE = 'What-if diff export canceled — board, mods, or selection changed.';

export async function exportWhatIfDiff(
  args: ExportWhatIfDiffArgs,
): Promise<{ ok: boolean; redacted: boolean; reason?: string }> {
  let redacted = args.localRedact;
  try {
    if (args.signature !== args.getLiveSignature()) {
      throw new CrossBoardExportError(STALE);
    }
    const merged = mergePolicy({
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName,
      sourceSha256: args.sourceSha256,
    });
    redacted = merged.policy.redacted;
    let policy: ExportPolicy = merged.policy;
    const recheck = () => {
      if (args.signature !== args.getLiveSignature()) {
        throw new CrossBoardExportError(STALE);
      }
      const fresh = mergePolicy({
        policy: { redacted: args.localRedact, classification: '' },
        boardName: args.boardName,
        sourceSha256: args.sourceSha256,
      });
      if (fresh.policy.redacted && !redacted) {
        redacted = true;
        throw new Error('What-if diff export canceled — redaction '
          + 'policy enabled during export; binary artifacts withheld.');
      }
      policy = fresh.policy;
    };
    const boardIdentity = {
      boardName: args.boardName, sourceSha256: args.sourceSha256,
    };
    const downloadOpts: DownloadTextOptions = {
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName,
      sourceSha256: args.sourceSha256,
    };

    if (redacted) {
      const md = serializeWhatIfDiffMarkdown(
        redactWhatIfDiffModel(args.model), { includeImages: false },
      );
      recheck();
      args.downloadText(md, 'whatif-diff.md', { ...downloadOpts, format: 'md' });
      args.toast('What-if diff exported (redacted Markdown only — '
        + 'PNG/PDF/ZIP withheld by the redaction policy).');
      return { ok: true, redacted: true };
    }

    const capture = await args.captureView();
    if (!capture || capture.pngBytes.length === 0 || !capture.jpegDataUrl) {
      throw new Error('3D view capture failed — viewer not ready or blank frame.');
    }
    recheck();

    const md = serializeWhatIfDiffMarkdown(args.model, { includeImages: true });
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'whatif-diff', policy, boardIdentity }, md,
    );
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const mdBytes = new TextEncoder().encode(preparedMd.content);
    const buildPdf = args.buildPdf
      ?? ((m, jpeg, classification) => deckToPdf(
        buildWhatIfDiffPdfDeck(m, jpeg, { classification }),
      ));
    const pdfBytes = buildPdf(args.model, capture.jpegDataUrl, policy.classification);
    const buildBundle = args.buildBundle ?? buildWhatIfDiffBundle;
    const zipBytes = buildBundle(
      { mdBytes, pdfBytes, pngBytes: capture.pngBytes },
      args.model.exportedAtIso,
    );
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? capture.pngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        { format, label: 'whatif-diff', policy, boardIdentity }, bytes,
      );
      if (!gate.ok) throw new Error(gate.reason);
      return gate;
    });
    recheck();
    args.downloadBundle(zipBytes, gates[2].fileName, {
      ...downloadOpts, format: 'zip', rawBytes: zipBytes,
    });
    args.toast(`Exported ${gates[2].fileName}`);
    return { ok: true, redacted: false };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    args.toast(reason);
    return { ok: false, redacted, reason };
  }
}

export { fmtMm as formatDiffMm };
