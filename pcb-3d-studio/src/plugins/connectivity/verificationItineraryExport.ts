/**
 * Verification Itinerary export (pure model + fail-closed orchestration).
 *
 * MD + chunked PDF + PNG (opaque capped legend footer) in one
 * deterministic atomic in-memory ZIP; any failure or stale-state
 * signature change after capture downloads zero files. Redaction
 * merges monotonically (mergePolicy): redacted exports are Markdown
 * only, every serialized identity field scrubbed (stops, chains,
 * causes, coverage, diagnostics, checklist notes/sign-off, board,
 * scenario, filename), binaries withheld with an explanatory toast
 * and no dangling image reference. Checklist done-state and
 * pass/fail counts survive redaction; notes and names do not.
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
import { whatIfDiffSignature } from './whatIfDiffExport';
import type {
  VerificationItineraryResult,
} from './verificationItineraryEngine';
import type {
  VerificationItinerary,
} from '../rework/verificationItinerary';

export const ITINERARY_PDF_LEGS_PER_SLIDE = 8;
export const ITINERARY_LEGEND_MAX_LEGS = 8;

export const ITINERARY_BANNER = 'REWORK VERIFICATION ITINERARY — '
  + 'estimated what-if model, not as-built. Lifted leads are modeled '
  + 'severed; trace cuts are NOT modeled (existing copper is not '
  + 'severed).';

export interface VerificationItineraryExportModel {
  boardName: string;
  scenarioName: string | null;
  exportedAtIso: string;
  itinerary: VerificationItinerary;
  result: VerificationItineraryResult;
  viewMode: string;
  selectedLegIndex: number | null;
}

/** Stale-state signature: diff signature parts + full itinerary. */
export function verificationItinerarySignature(parts: {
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
  itinerary: VerificationItinerary;
  viewMode: string;
  selectedLegIndex: number | null;
}): string {
  return JSON.stringify({
    diff: whatIfDiffSignature({
      boardKey: parts.boardKey,
      scenarioName: parts.scenarioName,
      removedIds: parts.removedIds,
      dnpSyncOn: parts.dnpSyncOn,
      jumperSyncOn: parts.jumperSyncOn,
      jumpers: parts.jumpers,
      lifted: parts.lifted,
      routeFrom: '', routeTo: '', pathMode: 'itinerary',
      powerTreeRoot: null, powerTreeAllDomains: false,
      avoidPowerGround: false, treeDepth: 0, voltageRailsOnly: false,
      viewMode: parts.viewMode,
      selectedRowId: parts.selectedLegIndex === null
        ? null : String(parts.selectedLegIndex),
    }),
    itinerary: parts.itinerary,
  });
}

const chainText = (tokens: string[]): string =>
  tokens.length ? tokens.join(' → ') : '(no path)';
const mdCell = (v: string): string =>
  v.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

export function serializeVerificationItineraryMarkdown(
  model: VerificationItineraryExportModel,
  opts: { includeImages: boolean },
): string {
  const { itinerary, result } = model;
  const lines: string[] = [
    `# ${itinerary.name}`,
    '',
    `> **${ITINERARY_BANNER}**`,
    '',
    `- Board: ${model.boardName || 'board'}`,
    ...(model.scenarioName
      ? [`- WHAT-IF scenario "${model.scenarioName}"`] : []),
    `- Exported: ${model.exportedAtIso}`,
    `- View: ${model.viewMode}`,
    `- Verdict: ${result.verdict.toUpperCase()}`
      + `${result.verdictReasons.length
        ? ` (${result.verdictReasons.join('; ')})` : ''}`,
    `- Legs: ${result.legs.length} `
      + `(pass ${result.counts.pass}, fail ${result.counts.fail}, `
      + `unknown ${result.counts.unknown})`,
    `- Mod coverage: ${result.coverageCounts.mapped} mapped, `
      + `${result.coverageCounts.unverified} unverified`
      + `${result.hiddenModCount
        ? `, ${result.hiddenModCount} hidden excluded` : ''}`,
    '',
    '## Stops',
    '',
  ];
  if (result.stops.length === 0) {
    lines.push('No stops.', '');
  } else {
    lines.push(
      '| # | Kind | Stop | Notes |',
      '|---|---|---|---|',
    );
    for (const stop of result.stops) {
      const notes = [
        stop.stop.breakBefore && stop.index > 0 ? 'segment start' : '',
        stop.revisitOf !== null
          ? `revisits stop ${stop.revisitOf + 1}` : '',
        stop.removedComponent ? 'ghost DNP (virtually removed)' : '',
        stop.lifted ? 'lifted lead modeled' : '',
        stop.diagnostic ?? '',
      ].filter(Boolean).join('; ');
      lines.push(
        `| ${stop.index + 1} | ${stop.stop.kind} `
        + `| ${mdCell(stop.stop.label ?? stop.stop.spec)} `
        + `| ${mdCell(notes || '—')} |`,
      );
    }
    lines.push('');
  }
  lines.push('## Legs', '');
  if (result.legs.length === 0) {
    lines.push('No legs evaluated.', '');
  } else {
    lines.push(
      '| Leg | From → To | Expected | Result | Change | Baseline chain | What-if chain | Causes | Check |',
      '|---|---|---|---|---|---|---|---|---|',
    );
    for (const leg of result.legs) {
      const check = [
        leg.check.done ? 'done' : 'open',
        leg.check.note,
        leg.check.signoff ? `signed ${leg.check.signoff}` : '',
      ].filter(Boolean).join('; ');
      lines.push(
        `| ${leg.index + 1} `
        + `| ${mdCell(`${leg.fromLabel} → ${leg.toLabel}`)} `
        + `| ${leg.expected} | ${leg.status} | ${leg.change} `
        + `| ${mdCell(chainText(leg.baselineChain))} `
        + `| ${mdCell(chainText(leg.effectiveChain))} `
        + `| ${mdCell(leg.causes.join(', ') || '—')}`
        + `${leg.causesEstimated ? ' (attribution estimated)' : ''} `
        + `| ${mdCell(check)} |`,
      );
    }
    lines.push('');
    for (const leg of result.legs) {
      for (const warning of leg.warnings) {
        lines.push(
          `- Leg ${leg.index + 1} `
          + `(${leg.fromLabel} → ${leg.toLabel}): ${warning}`,
        );
      }
    }
    lines.push('');
  }
  lines.push('## Mod coverage', '');
  if (result.coverage.length === 0) {
    lines.push('No active rework mods.', '');
  } else {
    for (const entry of result.coverage) {
      lines.push(
        `- ${entry.label} (${entry.kind}): ${entry.status}`
        + `${entry.legIndices.length
          ? ` — leg(s) ${entry.legIndices.map((i) => i + 1).join(', ')}`
          : ''}`
        + `${entry.partial ? ' (partial)' : ''}`
        + `${entry.reason ? ` — ${entry.reason}` : ''}`,
      );
      for (const warning of entry.warnings) {
        lines.push(`  - ${warning}`);
      }
    }
    lines.push('');
  }
  if (result.diagnostics.length > 0) {
    lines.push('## Diagnostics', '');
    for (const d of result.diagnostics) {
      lines.push(`- [${d.kind}] ${d.message}`);
    }
    lines.push('');
  }
  const { signoff } = itinerary;
  lines.push('## Sign-off', '');
  if (signoff.by || signoff.at || signoff.note) {
    lines.push(
      `- Signed: ${signoff.by || '(unnamed)'}`
      + `${signoff.at ? ` at ${signoff.at}` : ''}`,
      ...(signoff.note ? [`- Note: ${signoff.note}`] : []),
      '',
    );
  } else {
    lines.push('- Not signed off (optional).', '');
  }
  if (opts.includeImages) {
    lines.push(
      '![Verification itinerary 3D view](verification-itinerary.png)', '',
    );
  }
  lines.push(
    'Legend: numbered badges = stops (worst adjacent leg status; '
    + 'hollow = ghost DNP), emerald = pass, red = fail, amber = '
    + 'unknown, dashed = as-built baseline chain, cyan/fuchsia = '
    + 'white-wire jumper, violet split ring = lifted lead.',
  );
  return lines.join('\n');
}

/**
 * Redacted model: every identity-bearing field replaced wholesale.
 * Statuses, expectations, counts, and checklist done-state survive;
 * specs, labels, chains, causes, coverage identities, diagnostics,
 * notes, and sign-off names do not.
 */
export function redactVerificationItineraryModel(
  model: VerificationItineraryExportModel,
): VerificationItineraryExportModel {
  const redactChain = (tokens: string[]) => tokens.map(
    (t) => `${t.split(':')[0]}:REDACTED`,
  );
  const redactCause = (c: string) => c.startsWith('removed')
    ? 'removed REDACTED'
    : c.startsWith('jumper') ? 'jumper what-if jumper'
      : 'lifted REDACTED';
  const itinerary: VerificationItinerary = {
    ...model.itinerary,
    name: 'Rework verification (redacted)',
    stops: model.itinerary.stops.map((stop, i) => ({
      ...stop,
      id: `stop-${i + 1}`,
      spec: 'REDACTED',
      label: undefined,
      check: {
        done: stop.check.done,
        note: stop.check.note ? 'REDACTED' : '',
        signoff: stop.check.signoff ? 'REDACTED' : '',
      },
    })),
    signoff: {
      by: model.itinerary.signoff.by ? 'REDACTED' : '',
      at: model.itinerary.signoff.at,
      note: model.itinerary.signoff.note ? 'REDACTED' : '',
    },
  };
  const r = model.result;
  return {
    boardName: 'REDACTED',
    scenarioName: null,
    exportedAtIso: model.exportedAtIso,
    itinerary,
    viewMode: model.viewMode,
    selectedLegIndex: model.selectedLegIndex,
    result: {
      ...r,
      stops: r.stops.map((stop, i) => ({
        ...stop,
        stop: itinerary.stops[i],
        resolved: stop.resolved
          ? { ...stop.resolved, id: 'REDACTED', label: 'REDACTED' }
          : null,
        diagnostic: stop.diagnostic ? 'Stop diagnostic (redacted).' : null,
      })),
      legs: r.legs.map((leg) => ({
        ...leg,
        id: `itinerary:leg:${leg.index}`,
        fromLabel: 'REDACTED',
        toLabel: 'REDACTED',
        fromSpec: 'REDACTED',
        toSpec: 'REDACTED',
        baselineChain: redactChain(leg.baselineChain),
        effectiveChain: redactChain(leg.effectiveChain),
        usesJumper: leg.usesJumper.map(() => 'what-if jumper'),
        usesLifted: leg.usesLifted.map(() => 'REDACTED'),
        causes: leg.causes.map(redactCause),
        warnings: leg.warnings.map(() => 'Leg warning (redacted).'),
        check: {
          done: leg.check.done,
          note: leg.check.note ? 'REDACTED' : '',
          signoff: leg.check.signoff ? 'REDACTED' : '',
        },
        baselinePath: null,
        effectivePath: null,
      })),
      coverage: r.coverage.map((entry, i) => ({
        ...entry,
        modId: `mod-${i + 1}`,
        label: 'what-if mod',
        reason: entry.reason ? 'Unverified (redacted reason).' : null,
        warnings: entry.warnings.map(() => 'Coverage warning (redacted).'),
      })),
      diagnostics: r.diagnostics.map((d) => ({
        kind: d.kind,
        message: 'Diagnostic (redacted).',
      })),
      verdictReasons: r.verdictReasons.map(
        () => 'Verdict reason (redacted).',
      ),
    },
  };
}

export function chunkItineraryPdfLegs<T>(legs: T[]): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < legs.length; i += ITINERARY_PDF_LEGS_PER_SLIDE) {
    chunks.push(legs.slice(i, i + ITINERARY_PDF_LEGS_PER_SLIDE));
  }
  return chunks;
}

export function buildVerificationItineraryPdfDeck(
  model: VerificationItineraryExportModel,
  jpegDataUrl: string | null,
  opts: { classification?: string } = {},
): Deck {
  const { itinerary, result } = model;
  const slides: Slide[] = [{
    id: 'itinerary-cover',
    section: 'verification itinerary',
    kicker: 'Rework verification itinerary',
    title: itinerary.name,
    subtitle: `${model.boardName || 'board'} · verdict `
      + `${result.verdict.toUpperCase()} · `
      + `${model.exportedAtIso.slice(0, 10)}`,
    elements: [
      {
        kind: 'metrics',
        metrics: [
          { label: 'pass', value: String(result.counts.pass) },
          { label: 'fail', value: String(result.counts.fail) },
          { label: 'unknown', value: String(result.counts.unknown) },
          {
            label: 'mods mapped',
            value: `${result.coverageCounts.mapped}/`
              + `${result.coverage.length}`,
          },
        ],
      },
      ...(jpegDataUrl
        ? [{
          kind: 'image' as const, imageKey: 'itinerary-view',
          caption: '3D view with numbered stop badges (legend in footer)',
        }]
        : [{
          kind: 'callout' as const, tone: 'info' as const,
          title: '3D view', text: 'No captured view embedded.',
        }]),
      {
        kind: 'bullets',
        items: [
          ITINERARY_BANNER,
          ...result.verdictReasons,
          'Legend: emerald pass · red fail · amber unknown · '
            + 'dashed as-built baseline · hollow badge ghost DNP',
        ],
      },
    ],
    notes: ITINERARY_BANNER,
  }];
  const chunks = chunkItineraryPdfLegs(result.legs);
  chunks.forEach((chunk, ci) => {
    slides.push({
      id: `itinerary-legs-${ci + 1}`,
      section: 'verification itinerary',
      kicker: 'Legs',
      title: `Legs ${ci * ITINERARY_PDF_LEGS_PER_SLIDE + 1}–`
        + `${ci * ITINERARY_PDF_LEGS_PER_SLIDE + chunk.length} `
        + `of ${result.legs.length}`,
      subtitle: chunks.length > 1
        ? `Page ${ci + 1} of ${chunks.length}` : undefined,
      elements: [{
        kind: 'table',
        columns: [
          'Leg', 'From → To', 'Expected', 'Result', 'Change', 'Check',
        ],
        numericCols: [0],
        rows: chunk.map((leg) => [
          String(leg.index + 1),
          `${leg.fromLabel} → ${leg.toLabel}`,
          leg.expected,
          leg.status,
          leg.change,
          [
            leg.check.done ? 'done' : 'open',
            leg.check.note,
            leg.check.signoff ? `signed ${leg.check.signoff}` : '',
          ].filter(Boolean).join('; '),
        ]),
      }],
      notes: '',
    });
  });
  const coverageLines = result.coverage.map((entry) =>
    `${entry.label} (${entry.kind}): ${entry.status}`
    + `${entry.legIndices.length
      ? ` — leg(s) ${entry.legIndices.map((i) => i + 1).join(', ')}` : ''}`
    + `${entry.partial ? ' (partial)' : ''}`
    + `${entry.reason ? ` — ${entry.reason}` : ''}`);
  const diagLines = result.diagnostics.map(
    (d) => `[${d.kind}] ${d.message}`,
  );
  const signoffLines = itinerary.signoff.by || itinerary.signoff.at
    ? [
      `Signed: ${itinerary.signoff.by || '(unnamed)'}`
        + `${itinerary.signoff.at ? ` at ${itinerary.signoff.at}` : ''}`,
      ...(itinerary.signoff.note ? [itinerary.signoff.note] : []),
    ]
    : ['Not signed off (optional).'];
  const tailLines = [
    ...coverageLines, ...diagLines, ...signoffLines,
  ];
  for (let i = 0; i < tailLines.length; i += 12) {
    slides.push({
      id: `itinerary-coverage-${i}`,
      section: 'verification itinerary',
      kicker: 'Coverage & sign-off',
      title: 'Mod coverage, diagnostics & sign-off',
      elements: [{
        kind: 'bullets', items: tailLines.slice(i, i + 12),
      }],
      notes: '',
    });
  }
  return {
    title: itinerary.name,
    subtitle: ITINERARY_BANNER,
    author: '',
    classification: opts.classification ?? '',
    revision: '',
    boardLabel: model.boardName,
    dateIso: model.exportedAtIso,
    theme: DECK_THEMES['light-print'],
    slides,
    images: jpegDataUrl ? { 'itinerary-view': jpegDataUrl } : {},
    redaction: {
      boardName: false, netNames: false, partNumbers: false, refDes: false,
    },
    provenance: [],
  };
}

export function buildVerificationItineraryBundle(
  parts: { mdBytes: Uint8Array; pdfBytes: Uint8Array; pngBytes: Uint8Array },
  exportedAtIso: string,
): Uint8Array {
  return zipStore([
    { name: 'verification-itinerary.md', data: parts.mdBytes },
    { name: 'verification-itinerary.pdf', data: parts.pdfBytes },
    { name: 'verification-itinerary.png', data: parts.pngBytes },
  ], exportedAtIso);
}

/** Pure opaque-footer legend plan for the itinerary PNG (capped). */
export function planVerificationItineraryLegend(
  model: VerificationItineraryExportModel, imageWidth: number,
): RouteSnapshotLegendPlan {
  const w = Math.max(320, imageWidth || 320);
  const fontPx = Math.min(26, Math.max(11, w * 0.014));
  const paddingPx = Math.min(24, Math.max(8, w * 0.012));
  const lineHeightPx = fontPx * 1.35;
  const visible = model.result.legs.slice(0, ITINERARY_LEGEND_MAX_LEGS);
  const moreCount = model.result.legs.length - visible.length;
  const legendItems = [
    { key: 'pass', label: 'pass', color: '#10b981', swatch: 'bar' as const },
    { key: 'fail', label: 'fail', color: '#ef4444', swatch: 'bar' as const },
    { key: 'unknown', label: 'unknown', color: '#f59e0b', swatch: 'bar' as const },
    { key: 'badge', label: 'numbered stop (hollow = ghost DNP)', color: '#38bdf8', swatch: 'ring' as const },
    { key: 'lifted', label: 'lifted lead', color: '#a78bfa', swatch: 'ring' as const },
  ];
  const availW = Math.max(160, w - paddingPx * 2);
  let legendRows = 1;
  let rowW = 0;
  for (const item of legendItems) {
    const iw = fontPx * 1.6 + fontPx * 1.25
      + item.label.length * fontPx * 0.55;
    if (rowW > 0 && rowW + iw > availW) { legendRows += 1; rowW = iw; }
    else rowW += iw;
  }
  const visibleSteps = visible.map((leg) =>
    `${leg.fromStopIndex + 1}→${leg.toStopIndex + 1}. `
    + `[${leg.status}] ${leg.fromLabel} → ${leg.toLabel} `
    + `(expected ${leg.expected})`);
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
    summaryText: `VERIFICATION ITINERARY · verdict `
      + `${model.result.verdict.toUpperCase()} · pass `
      + `${model.result.counts.pass} / fail ${model.result.counts.fail} `
      + `/ unknown ${model.result.counts.unknown} · trace cuts NOT severed`,
    legendItems,
    legendRows,
  };
}

export interface ExportVerificationItineraryArgs {
  model: VerificationItineraryExportModel;
  signature: string;
  getLiveSignature: () => string;
  localRedact: boolean;
  boardName: string;
  sourceSha256: string | null;
  captureView: () => Promise<RouteSnapshotCaptureResult | null>;
  downloadText: (
    content: string, filename: string, opts: DownloadTextOptions,
  ) => void;
  downloadBundle: (
    bytes: Uint8Array, filename: string, opts: DownloadTextOptions,
  ) => void;
  toast: (msg: string) => void;
  buildPdf?: (
    model: VerificationItineraryExportModel,
    jpeg: string, classification: string,
  ) => Uint8Array;
  buildBundle?: typeof buildVerificationItineraryBundle;
}

const STALE = 'Verification itinerary export canceled — board, mods, '
  + 'itinerary, or selection changed.';

export async function exportVerificationItinerary(
  args: ExportVerificationItineraryArgs,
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
        throw new Error('Verification itinerary export canceled — '
          + 'redaction policy enabled during export; binary '
          + 'artifacts withheld.');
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
      const md = serializeVerificationItineraryMarkdown(
        redactVerificationItineraryModel(args.model),
        { includeImages: false },
      );
      recheck();
      args.downloadText(md, 'verification-itinerary.md', {
        ...downloadOpts, format: 'md',
      });
      args.toast('Verification itinerary exported (redacted Markdown '
        + 'only — PNG/PDF/ZIP withheld by the redaction policy).');
      return { ok: true, redacted: true };
    }

    const capture = await args.captureView();
    if (!capture || capture.pngBytes.length === 0 || !capture.jpegDataUrl) {
      throw new Error('3D view capture failed — viewer not ready or blank frame.');
    }
    recheck();

    const md = serializeVerificationItineraryMarkdown(args.model, {
      includeImages: true,
    });
    const preparedMd = prepareTextExport(
      {
        format: 'md', label: 'verification-itinerary',
        policy, boardIdentity,
      },
      md,
    );
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const mdBytes = new TextEncoder().encode(preparedMd.content);
    const buildPdf = args.buildPdf
      ?? ((m, jpeg, classification) => deckToPdf(
        buildVerificationItineraryPdfDeck(m, jpeg, { classification }),
      ));
    const pdfBytes = buildPdf(args.model, capture.jpegDataUrl, policy.classification);
    const buildBundle = args.buildBundle
      ?? buildVerificationItineraryBundle;
    const zipBytes = buildBundle(
      { mdBytes, pdfBytes, pngBytes: capture.pngBytes },
      args.model.exportedAtIso,
    );
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? capture.pngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        {
          format, label: 'verification-itinerary',
          policy, boardIdentity,
        },
        bytes,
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
