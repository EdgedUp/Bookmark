/**
 * PDN decoupling audit export: MD + PDF + heatmap PNG in one ZIP via
 * ExportGateway. Redacted policy => Markdown only, every field
 * scrubbed (rail names, refDes, coordinates, board name), binaries
 * withheld. Mirrors emcExport.
 */
import { deckToPdf, zipStore } from '../presentation/exporters';
import { DECK_THEMES, type Deck, type Slide } from '../presentation/types';
import {
  prepareBinaryExport, prepareTextExport, type ExportPolicy,
} from '../../utils/exportGateway';
import {
  CrossBoardExportError, mergePolicy, type DownloadTextOptions,
} from '../../utils/exportPipeline';
import type { PdnAuditResult, PdnFinding } from './pdnDecoupling';

export interface PdnExportModel {
  boardName: string;
  exportedAtIso: string;
  result: PdnAuditResult;
}

const fmt = (v: number | null) =>
  (v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(2)} mm`);
const fmtCap = (f: number | null) => {
  if (f === null || !Number.isFinite(f)) return 'unknown';
  if (f >= 1e-3) return `${(f * 1e3).toFixed(2)} mF`;
  if (f >= 1e-6) return `${(f * 1e6).toFixed(2)} uF`;
  if (f >= 1e-9) return `${(f * 1e9).toFixed(1)} nF`;
  return `${(f * 1e12).toFixed(0)} pF`;
};

/** Escape board-derived text for Markdown headings/tables. */
const escMd = (v: string) => v
  .replace(/[\r\n]+/g, ' ')
  .replace(/([\\`<>[\]()#|])/g, '\\$1');

export function redactPdnModel(model: PdnExportModel): PdnExportModel {
  // One stable alias per rail, shared by findings and rail rows.
  const alias = new Map<string, string>();
  const aliasFor = (rail: string) => {
    let a = alias.get(rail);
    if (!a) { a = `RAIL-${alias.size + 1}`; alias.set(rail, a); }
    return a;
  };
  model.result.rails.forEach((r) => aliasFor(r.rail));
  const scrub = (f: PdnFinding): PdnFinding => ({
    ...f,
    netName: aliasFor(f.netName), layerName: f.layerName ? 'LAYER' : null,
    // NaN marks withheld coordinates (serialized as "withheld",
    // never as a fake (0, 0) location).
    xMm: NaN, yMm: NaN, refDes: undefined, capRefDes: undefined,
    // Measured distances / loop estimates are derived board
    // geometry: withhold.
    measuredMm: null, limitMm: null, loopNh: null,
    evidence: 'Redacted finding detail withheld.',
    suggestion: 'See unredacted audit for suggested action.',
  });
  return {
    boardName: 'REDACTED', exportedAtIso: model.exportedAtIso,
    result: {
      ...model.result,
      findings: model.result.findings.map(scrub),
      rails: model.result.rails.map((r) => ({
        ...r, rail: aliasFor(r.rail),
        worstLoadDistanceMm: null, medianLoadDistanceMm: null,
        // Total known capacitance is a topology fingerprint.
        knownCapacitanceF: null,
      })),
    },
  };
}

export function serializePdnMarkdown(
  model: PdnExportModel, opts: { includeImages: boolean },
): string {
  const r = model.result;
  const lines: string[] = [
    '# PDN Decoupling Audit',
    '',
    `Board: ${escMd(model.boardName)}`,
    `Exported: ${model.exportedAtIso}`,
    `Score: ${r.score === null ? 'n/a (no load rails identified)' : `${r.score}/100`} (relative audit score — not PDN impedance simulation)`,
    `Findings: ${r.counts.severe} severe, ${r.counts.warning} warning, ${r.counts.info} info`,
    `Rails: ${r.stats.rails}, loads: ${r.stats.loads} (${r.stats.loadRails} load-rails), decaps: ${r.stats.decaps} of ${r.stats.capacitors} capacitors${r.stats.whatIf ? ' · WHAT-IF removals applied (not as-built)' : ''}`,
    ...(r.stats.truncated
      ? [`Findings list capped at ${r.findings.length} of ${r.stats.totalFindings ?? r.findings.length} total (severes first, per-category slots reserved where space allows); counts/score cover all findings.`]
      : []),
    `By category: ${Object.entries(r.byCategory).filter(([, n]) => n > 0)
      .map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`,
    '',
    '## Rails',
    '',
    '| Rail | Loads | Decaps | Bulk | HF | Known C | Median load dist | Worst load dist | Loads w/o cap |',
    '|---|---|---|---|---|---|---|---|---|',
    ...r.rails.map((rail) => `| ${escMd(rail.rail)} | ${rail.loads} | ${rail.decaps} | ${rail.bulkCaps} | ${rail.hfCaps} | ${fmtCap(rail.knownCapacitanceF)} | ${fmt(rail.medianLoadDistanceMm)} | ${fmt(rail.worstLoadDistanceMm)} | ${rail.loadsWithoutCap} |`),
    '',
    '## Method & thresholds',
    `- Cap distance warn/severe: ${r.thresholds.capWarnMm}/${r.thresholds.capSevereMm} mm; loop warn/severe: ${r.thresholds.loopWarnNh}/${r.thresholds.loopSevereNh} nH (estimated)`,
    `- Cap return stub warn/severe: ${r.thresholds.returnWarnMm}/${r.thresholds.returnSevereMm} mm; min decaps per load: ${r.thresholds.minCapsPerLoad}`,
    ...r.caveats.map((c) => `- ${escMd(c)}`),
    '',
  ];
  if (opts.includeImages) lines.push('![PDN heatmap](pdn-heatmap.png)', '');
  lines.push('## Findings', '');
  if (!r.findings.length) lines.push('No findings at current thresholds.', '');
  for (const f of r.findings) {
    lines.push(
      `### [${f.severity.toUpperCase()}] ${f.category} — ${escMd(f.netName)}`,
      Number.isFinite(f.xMm)
        ? `- Location: (${f.xMm.toFixed(2)}, ${f.yMm.toFixed(2)}) mm${f.layerName ? `, layer ${escMd(f.layerName)}` : ''}${f.refDes ? `, ${escMd(f.refDes)}` : ''}${f.capRefDes ? `, nearest cap ${escMd(f.capRefDes)}` : ''}`
        : '- Location: withheld (redaction)',
      `- Measured: ${fmt(f.measuredMm)} (limit ${fmt(f.limitMm)}), estimated loop ${f.loopNh === null ? 'n/a' : `${f.loopNh.toFixed(1)} nH`}, risk ${f.risk}/100, confidence ${f.confidence}`,
      `- Evidence: ${escMd(f.evidence)}`,
      `- Suggestion: ${escMd(f.suggestion)}`,
      '',
    );
  }
  return lines.join('\n');
}

export function buildPdnPdfDeck(
  model: PdnExportModel, jpegDataUrl: string, classification: string,
): Deck {
  const r = model.result;
  const slides: Slide[] = [{
    id: 'pdn-summary', section: 'PDN', kicker: 'PDN decoupling audit',
    title: `Score ${r.score === null ? 'n/a' : `${r.score}/100`} — ${r.counts.severe} severe, ${r.counts.warning} warning`,
    subtitle: 'Relative heuristic audit, not PDN impedance simulation.',
    elements: [
      { kind: 'image', imageKey: 'heatmap', caption: 'Finding heatmap (board coordinates)' },
      {
        kind: 'table',
        columns: ['Rail', 'Loads', 'Decaps', 'Bulk', 'HF', 'Worst dist'],
        rows: r.rails.slice(0, 12).map((rail) => [
          rail.rail, String(rail.loads), String(rail.decaps),
          String(rail.bulkCaps), String(rail.hfCaps),
          fmt(rail.worstLoadDistanceMm),
        ]),
      },
      { kind: 'bullets', items: ['PDF findings tables omit location/evidence/suggestion — see Markdown export for full detail.', ...r.caveats, ...(r.rails.length > 12 ? [`Rail table truncated to 12 of ${r.rails.length} rails in PDF; Markdown export lists all.`] : [])] },
    ],
    notes: '',
  }];
  const per = 10;
  for (let i = 0; i < r.findings.length; i += per) {
    slides.push({
      id: `pdn-findings-${i}`, section: 'PDN', kicker: 'Findings',
      title: `Findings ${i + 1}–${Math.min(i + per, r.findings.length)}`,
      elements: [{
        kind: 'table',
        columns: ['Severity', 'Category', 'Rail', 'Measured', 'Risk'],
        rows: r.findings.slice(i, i + per).map((f) => [
          f.severity, f.category, f.netName, fmt(f.measuredMm), String(f.risk),
        ]),
      }],
      notes: '',
    });
  }
  return {
    title: 'PDN Decoupling Audit', subtitle: model.boardName,
    author: 'pcb-3d-studio', classification, revision: '1',
    boardLabel: model.boardName, dateIso: model.exportedAtIso,
    theme: DECK_THEMES['dark-engineering'], slides,
    images: { heatmap: jpegDataUrl },
    redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    provenance: [],
  };
}

export interface ExportPdnArgs {
  model: PdnExportModel;
  signature: string;
  getLiveSignature: () => string;
  localRedact: boolean;
  boardName: string;
  sourceSha256: string | null;
  heatmapPngBytes: Uint8Array;
  heatmapJpegDataUrl: string;
  downloadText: (content: string, filename: string, opts: DownloadTextOptions) => void;
  downloadBundle: (bytes: Uint8Array, filename: string, opts: DownloadTextOptions) => void;
  toast: (msg: string) => void;
}

export async function exportPdnAudit(
  args: ExportPdnArgs,
): Promise<{ ok: boolean; redacted: boolean; reason?: string }> {
  let redacted = args.localRedact;
  try {
    const check = () => {
      if (args.signature !== args.getLiveSignature()) {
        throw new CrossBoardExportError(
          'PDN export canceled — board, thresholds, or findings changed.');
      }
    };
    check();
    const merged = mergePolicy({
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName, sourceSha256: args.sourceSha256,
    });
    redacted = merged.policy.redacted;
    const policy: ExportPolicy = merged.policy;
    const boardIdentity = { boardName: args.boardName, sourceSha256: args.sourceSha256 };
    const downloadOpts: DownloadTextOptions = {
      policy: { redacted: args.localRedact, classification: '' },
      boardName: args.boardName, sourceSha256: args.sourceSha256,
    };
    if (redacted) {
      const md = serializePdnMarkdown(redactPdnModel(args.model), { includeImages: false });
      check();
      args.downloadText(md, 'pdn-decoupling-audit.md', { ...downloadOpts, format: 'md' });
      args.toast('PDN audit exported (redacted Markdown only — PNG/PDF/ZIP withheld).');
      return { ok: true, redacted: true };
    }
    if (!args.heatmapPngBytes.length || !args.heatmapJpegDataUrl) {
      throw new Error('PDN heatmap capture failed — run the audit first.');
    }
    const md = serializePdnMarkdown(args.model, { includeImages: true });
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'pdn-decoupling-audit', policy, boardIdentity }, md);
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const pdfBytes = deckToPdf(buildPdnPdfDeck(args.model, args.heatmapJpegDataUrl, policy.classification));
    const zipBytes = zipStore([
      { name: 'pdn-decoupling-audit.md', data: new TextEncoder().encode(preparedMd.content) },
      { name: 'pdn-decoupling-audit.pdf', data: pdfBytes },
      { name: 'pdn-heatmap.png', data: args.heatmapPngBytes },
    ], args.model.exportedAtIso);
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? args.heatmapPngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        { format, label: 'pdn-decoupling-audit', policy, boardIdentity }, bytes);
      if (!gate.ok) throw new Error(gate.reason);
      return gate;
    });
    check();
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
