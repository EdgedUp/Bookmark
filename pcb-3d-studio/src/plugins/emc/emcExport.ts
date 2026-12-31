/**
 * EMC stitching audit export: MD + PDF + heatmap PNG in one ZIP via
 * ExportGateway. Redacted policy => Markdown only, every field scrubbed
 * (net names, refDes, coordinates, board name), binaries withheld.
 */
import { deckToPdf, zipStore } from '../presentation/exporters';
import { DECK_THEMES, type Deck, type Slide } from '../presentation/types';
import {
  prepareBinaryExport, prepareTextExport, type ExportPolicy,
} from '../../utils/exportGateway';
import {
  CrossBoardExportError, mergePolicy, type DownloadTextOptions,
} from '../../utils/exportPipeline';
import type { EmcAuditResult, EmcFinding } from './emcStitching';

export interface EmcExportModel {
  boardName: string;
  exportedAtIso: string;
  result: EmcAuditResult;
}

const fmt = (v: number | null) => (v === null ? 'n/a' : `${v.toFixed(2)} mm`);

export function redactEmcModel(model: EmcExportModel): EmcExportModel {
  const scrub = (f: EmcFinding, i: number): EmcFinding => ({
    ...f,
    netName: `NET-${i + 1}`, layerName: f.layerName ? 'LAYER' : null,
    referenceLayerName: f.referenceLayerName ? 'LAYER' : null,
    referenceNetName: f.referenceNetName ? 'NET' : null,
    // NaN marks withheld coordinates (serialized as "withheld",
    // never as a fake (0, 0) location).
    xMm: NaN, yMm: NaN, refDes: undefined, suggestedStitch: undefined,
    // Measured/detour distances are derived board geometry: withhold.
    measuredMm: null, limitMm: null, detourMm: NaN,
    evidence: 'Redacted finding detail withheld.',
    suggestion: 'See unredacted audit for suggested action.',
  });
  return {
    boardName: 'REDACTED', exportedAtIso: model.exportedAtIso,
    result: { ...model.result, findings: model.result.findings.map(scrub) },
  };
}

export function serializeEmcMarkdown(
  model: EmcExportModel, opts: { includeImages: boolean },
): string {
  const r = model.result;
  const lines: string[] = [
    '# EMC Stitching Audit',
    '',
    `Board: ${model.boardName}`,
    `Exported: ${model.exportedAtIso}`,
    `Score: ${r.score}/100 (relative audit score — not EMC compliance)`,
    `Findings: ${r.counts.severe} severe, ${r.counts.warning} warning, ${r.counts.info} info`,
    `Signal vias: ${r.stats.signalVias} (${r.stats.highSpeedVias} high-speed), ground vias: ${r.stats.groundVias}`,
    ...(r.stats.truncated
      ? [`Findings list capped at ${r.findings.length} of ${r.stats.totalFindings ?? r.findings.length} total (per-category slots reserved); counts/score cover all findings.`]
      : []),
    `By category: ${Object.entries(r.byCategory).filter(([, n]) => n > 0)
      .map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`, 
    '',
    '## Method & thresholds',
    `- Stitch warn/severe: ${r.thresholds.stitchWarnMm}/${r.thresholds.stitchSevereMm} mm; high-speed ${r.thresholds.highSpeedWarnMm}/${r.thresholds.highSpeedSevereMm} mm`,
    `- Edge gap warn/severe: ${r.thresholds.edgeGapWarnMm}/${r.thresholds.edgeGapSevereMm} mm; connector ${r.thresholds.connectorWarnMm}/${r.thresholds.connectorSevereMm} mm`,
    ...r.caveats.map((c) => `- ${c}`),
    '',
  ];
  if (opts.includeImages) lines.push('![EMC heatmap](emc-heatmap.png)', '');
  lines.push('## Findings', '');
  if (!r.findings.length) lines.push('No findings at current thresholds.', '');
  for (const f of r.findings) {
    lines.push(
      `### [${f.severity.toUpperCase()}] ${f.category} — ${f.netName}`,
      Number.isFinite(f.xMm)
        ? `- Location: (${f.xMm.toFixed(2)}, ${f.yMm.toFixed(2)}) mm${f.layerName ? `, layer ${f.layerName}` : ''}${f.refDes ? `, ${f.refDes}` : ''}`
        : '- Location: withheld (redaction)',
      `- Measured: ${fmt(f.measuredMm)} (limit ${fmt(f.limitMm)}), estimated detour ${Number.isFinite(f.detourMm) ? `${f.detourMm.toFixed(2)} mm` : 'withheld'}, risk ${f.risk}/100, confidence ${f.confidence}`,
      `- Evidence: ${f.evidence}`,
      `- Suggestion: ${f.suggestion}`,
      ...(f.suggestedStitch
        ? [`- Suggested stitch (estimated): (${f.suggestedStitch.xMm.toFixed(2)}, ${f.suggestedStitch.yMm.toFixed(2)}) mm`]
        : []),
      '',
    );
  }
  return lines.join('\n');
}

export function buildEmcPdfDeck(
  model: EmcExportModel, jpegDataUrl: string, classification: string,
): Deck {
  const r = model.result;
  const slides: Slide[] = [{
    id: 'emc-summary', section: 'EMC', kicker: 'EMC stitching audit',
    title: `Score ${r.score}/100 — ${r.counts.severe} severe, ${r.counts.warning} warning`,
    subtitle: 'Relative heuristic audit, not EMC compliance.',
    elements: [
      { kind: 'image', imageKey: 'heatmap', caption: 'Finding heatmap (board coordinates)' },
      { kind: 'bullets', items: r.caveats },
    ],
    notes: '',
  }];
  const per = 10;
  for (let i = 0; i < r.findings.length; i += per) {
    slides.push({
      id: `emc-findings-${i}`, section: 'EMC', kicker: 'Findings',
      title: `Findings ${i + 1}–${Math.min(i + per, r.findings.length)}`,
      elements: [{
        kind: 'table',
        columns: ['Severity', 'Category', 'Net', 'Measured', 'Risk'],
        rows: r.findings.slice(i, i + per).map((f) => [
          f.severity, f.category, f.netName, fmt(f.measuredMm), String(f.risk),
        ]),
      }],
      notes: '',
    });
  }
  return {
    title: 'EMC Stitching Audit', subtitle: model.boardName,
    author: 'pcb-3d-studio', classification, revision: '1',
    boardLabel: model.boardName, dateIso: model.exportedAtIso,
    theme: DECK_THEMES['dark-engineering'], slides,
    images: { heatmap: jpegDataUrl },
    redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    provenance: [],
  };
}

export interface ExportEmcArgs {
  model: EmcExportModel;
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

export async function exportEmcAudit(
  args: ExportEmcArgs,
): Promise<{ ok: boolean; redacted: boolean; reason?: string }> {
  let redacted = args.localRedact;
  try {
    const check = () => {
      if (args.signature !== args.getLiveSignature()) {
        throw new CrossBoardExportError(
          'EMC export canceled — board, thresholds, or findings changed.');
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
      const md = serializeEmcMarkdown(redactEmcModel(args.model), { includeImages: false });
      check();
      args.downloadText(md, 'emc-stitching-audit.md', { ...downloadOpts, format: 'md' });
      args.toast('EMC audit exported (redacted Markdown only — PNG/PDF/ZIP withheld).');
      return { ok: true, redacted: true };
    }
    if (!args.heatmapPngBytes.length || !args.heatmapJpegDataUrl) {
      throw new Error('EMC heatmap capture failed — run the audit first.');
    }
    const md = serializeEmcMarkdown(args.model, { includeImages: true });
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'emc-stitching-audit', policy, boardIdentity }, md);
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const pdfBytes = deckToPdf(buildEmcPdfDeck(args.model, args.heatmapJpegDataUrl, policy.classification));
    const zipBytes = zipStore([
      { name: 'emc-stitching-audit.md', data: new TextEncoder().encode(preparedMd.content) },
      { name: 'emc-stitching-audit.pdf', data: pdfBytes },
      { name: 'emc-heatmap.png', data: args.heatmapPngBytes },
    ], args.model.exportedAtIso);
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? args.heatmapPngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        { format, label: 'emc-stitching-audit', policy, boardIdentity }, bytes);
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
