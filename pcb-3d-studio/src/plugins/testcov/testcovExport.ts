/**
 * Test coverage / probe access audit export: MD + PDF + heatmap
 * PNG in one ZIP via ExportGateway. Redacted policy => Markdown
 * only, every field scrubbed (net names, refDes, coordinates,
 * measured geometry, board name), binaries withheld. Mirrors
 * pdnExport.
 */
import { deckToPdf, zipStore } from '../presentation/exporters';
import { DECK_THEMES, type Deck, type Slide } from '../presentation/types';
import {
  prepareBinaryExport, prepareTextExport, type ExportPolicy,
} from '../../utils/exportGateway';
import {
  CrossBoardExportError, mergePolicy, type DownloadTextOptions,
} from '../../utils/exportPipeline';
import type { TestcovAuditResult, TestcovFinding } from './testCoverage';

export interface TestcovExportModel {
  boardName: string;
  exportedAtIso: string;
  result: TestcovAuditResult;
}

const fmt = (v: number | null, unit = 'mm') =>
  (v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(2)} ${unit}`);
const fmtPct = (v: number | null) =>
  (v === null || !Number.isFinite(v) ? 'n/a' : `${v.toFixed(1)}%`);

/** Escape board-derived text for Markdown headings/tables. */
const escMd = (v: string) => v
  .replace(/[\r\n]+/g, ' ')
  .replace(/([\\`<>[\]()#|])/g, '\\$1');

export function redactTestcovModel(model: TestcovExportModel): TestcovExportModel {
  // One stable alias per net, shared by findings and partners.
  const alias = new Map<string, string>();
  const aliasFor = (net: string) => {
    if (net === '(board)') return net;
    let a = alias.get(net);
    if (!a) { a = `NET-${alias.size + 1}`; alias.set(net, a); }
    return a;
  };
  const scrub = (f: TestcovFinding): TestcovFinding => ({
    ...f,
    netName: aliasFor(f.netName), layerName: f.layerName ? 'LAYER' : null,
    otherNetName: f.otherNetName ? aliasFor(f.otherNetName) : undefined,
    // NaN marks withheld coordinates (serialized as "withheld",
    // never as a fake (0, 0) location).
    xMm: NaN, yMm: NaN, refDes: undefined,
    // Measured distances / coverage are derived board geometry.
    measuredMm: null, limitMm: null, measuredUnit: undefined,
    evidence: 'Redacted finding detail withheld.',
    suggestion: 'See unredacted audit for suggested action.',
  });
  return {
    boardName: 'REDACTED', exportedAtIso: model.exportedAtIso,
    result: {
      ...model.result,
      findings: model.result.findings.map(scrub),
      // Aggregate counts/coverage stay: they are the audit result,
      // not board geometry. Per-net identity is aliased above.
    },
  };
}

export function serializeTestcovMarkdown(
  model: TestcovExportModel, opts: { includeImages: boolean },
): string {
  const r = model.result;
  const lines: string[] = [
    '# Test Coverage / Probe Access Audit',
    '',
    `Board: ${escMd(model.boardName)}`,
    `Exported: ${model.exportedAtIso}`,
    `Score: ${r.score === null ? 'n/a (no nets identified)' : `${r.score}/100`} (relative audit score — not a fixture design)`,
    `Coverage: ${fmtPct(r.stats.coveragePct)} testable (${r.stats.testableNets}/${r.stats.nets} nets), critical ${fmtPct(r.stats.criticalCoveragePct)} (${r.stats.criticalTestable}/${r.stats.criticalNets})`,
    `Access tiers: ${r.stats.dedicatedNets} dedicated, ${r.stats.viaOnlyNets} via-only, ${r.stats.padOnlyNets} pad-only, ${r.stats.untestableNets} untestable`,
    `Probes: ${r.stats.probes} chosen (${r.stats.bottomProbes} bottom, ${r.stats.topProbes} top), ${r.stats.testPoints} test points, estimated fixture force ${r.stats.estimatedForceN.toFixed(0)} N${r.stats.whatIf ? ' · WHAT-IF removals applied (not as-built)' : ''}`,
    `Findings: ${r.counts.severe} severe, ${r.counts.warning} warning, ${r.counts.info} info`,
    ...(r.stats.listTruncated
      ? [`Findings list capped at ${r.findings.length} of ${r.stats.totalFindings ?? r.findings.length} generated (severes first, per-category slots reserved where space allows).`]
      : []),
    ...(r.stats.spacingCapped
      ? ['Probe-spacing generation capped at 2000 pairs (severes first); counts/score cover generated findings.']
      : []),
    `By category: ${Object.entries(r.byCategory).filter(([, n]) => n > 0)
      .map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`,
    '',
    '## Coverage by net class',
    '',
    '| Class | Nets | Testable | Dedicated | Pad-only | Untestable | Coverage |',
    '|---|---|---|---|---|---|---|',
    ...r.classes.map((c) => `| ${c.netClass === 'critical' ? 'critical (subset)' : c.netClass} | ${c.nets} | ${c.testable} | ${c.dedicated} | ${c.padOnly} | ${c.untestable} | ${fmtPct(c.coveragePct)} |`),
    '',
    '## Method & thresholds',
    `- Target diameter warn/severe below: ${r.thresholds.targetWarnMm}/${r.thresholds.targetSevereMm} mm; clearance warn/severe below: ${r.thresholds.clearanceWarnMm}/${r.thresholds.clearanceSevereMm} mm`,
    `- Probe spacing warn/severe below: ${r.thresholds.spacingWarnMm}/${r.thresholds.spacingSevereMm} mm; edge warn/severe below: ${r.thresholds.edgeWarnMm}/${r.thresholds.edgeSevereMm} mm`,
    `- Coverage warn/severe below: ${r.thresholds.coverageWarnPct}%/${r.thresholds.coverageSeverePct}%; fixture force warn above: ${r.thresholds.forceWarnN} N`,
    ...r.caveats.map((c) => `- ${escMd(c)}`),
    '',
  ];
  if (opts.includeImages) lines.push('![Test coverage heatmap](testcov-heatmap.png)', '');
  lines.push('## Findings', '');
  if (!r.findings.length) lines.push('No findings at current thresholds.', '');
  for (const f of r.findings) {
    lines.push(
      `### [${f.severity.toUpperCase()}] ${f.category} — ${escMd(f.netName)}`,
      Number.isFinite(f.xMm)
        ? `- Location: (${f.xMm.toFixed(2)}, ${f.yMm.toFixed(2)}) mm${f.layerName ? `, layer ${escMd(f.layerName)}` : ''}${f.refDes ? `, ${escMd(f.refDes)}` : ''}${f.otherNetName ? `, partner ${escMd(f.otherNetName)}` : ''}`
        : '- Location: withheld (redaction)',
      `- Measured: ${fmt(f.measuredMm, f.measuredUnit ?? 'mm')} (limit ${fmt(f.limitMm, f.measuredUnit ?? 'mm')}), risk ${f.risk}/100, confidence ${f.confidence}`,
      `- Evidence: ${escMd(f.evidence)}`,
      `- Suggestion: ${escMd(f.suggestion)}`,
      '',
    );
  }
  return lines.join('\n');
}

export function buildTestcovPdfDeck(
  model: TestcovExportModel, jpegDataUrl: string, classification: string,
): Deck {
  const r = model.result;
  const slides: Slide[] = [{
    id: 'testcov-summary', section: 'Test coverage',
    kicker: 'Test coverage / probe access audit',
    title: `Score ${r.score === null ? 'n/a' : `${r.score}/100`} — coverage ${fmtPct(r.stats.coveragePct)}, ${r.counts.severe} severe, ${r.counts.warning} warning`,
    subtitle: 'Relative heuristic audit, not a fixture design.',
    elements: [
      { kind: 'image', imageKey: 'heatmap', caption: 'Finding heatmap (board coordinates)' },
      {
        kind: 'table',
        columns: ['Class', 'Nets', 'Testable', 'Dedicated', 'Untestable', 'Coverage'],
        rows: r.classes.map((c) => [
          c.netClass === 'critical' ? 'critical (subset)' : c.netClass, String(c.nets), String(c.testable),
          String(c.dedicated), String(c.untestable), fmtPct(c.coveragePct),
        ]),
      },
      { kind: 'bullets', items: ['PDF findings tables omit location/evidence/suggestion — see Markdown export for full detail.', ...(r.stats.listTruncated ? [`Findings list capped at ${r.findings.length} of ${r.stats.totalFindings ?? r.findings.length} generated.`] : []), ...(r.stats.spacingCapped ? ['Spacing generation capped at 2000 pairs (severes first).'] : []), ...r.caveats] },
    ],
    notes: '',
  }];
  const per = 10;
  for (let i = 0; i < r.findings.length; i += per) {
    slides.push({
      id: `testcov-findings-${i}`, section: 'Test coverage', kicker: 'Findings',
      title: `Findings ${i + 1}–${Math.min(i + per, r.findings.length)}`,
      elements: [{
        kind: 'table',
        columns: ['Severity', 'Category', 'Net', 'Measured', 'Risk'],
        rows: r.findings.slice(i, i + per).map((f) => [
          f.severity, f.category, f.netName, fmt(f.measuredMm, f.measuredUnit ?? 'mm'), String(f.risk),
        ]),
      }],
      notes: '',
    });
  }
  return {
    title: 'Test Coverage / Probe Access Audit', subtitle: model.boardName,
    author: 'pcb-3d-studio', classification, revision: '1',
    boardLabel: model.boardName, dateIso: model.exportedAtIso,
    theme: DECK_THEMES['dark-engineering'], slides,
    images: { heatmap: jpegDataUrl },
    redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
    provenance: [],
  };
}

export interface ExportTestcovArgs {
  model: TestcovExportModel;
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

export async function exportTestcovAudit(
  args: ExportTestcovArgs,
): Promise<{ ok: boolean; redacted: boolean; reason?: string }> {
  let redacted = args.localRedact;
  try {
    const check = () => {
      if (args.signature !== args.getLiveSignature()) {
        throw new CrossBoardExportError(
          'Test coverage export canceled — board, thresholds, or findings changed.');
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
      const md = serializeTestcovMarkdown(redactTestcovModel(args.model), { includeImages: false });
      check();
      args.downloadText(md, 'test-coverage-audit.md', { ...downloadOpts, format: 'md' });
      args.toast('Test coverage audit exported (redacted Markdown only — PNG/PDF/ZIP withheld).');
      return { ok: true, redacted: true };
    }
    if (!args.heatmapPngBytes.length || !args.heatmapJpegDataUrl) {
      throw new Error('Test coverage heatmap capture failed — run the audit first.');
    }
    const md = serializeTestcovMarkdown(args.model, { includeImages: true });
    const preparedMd = prepareTextExport(
      { format: 'md', label: 'test-coverage-audit', policy, boardIdentity }, md);
    if (!preparedMd.ok) throw new Error(preparedMd.reason);
    const pdfBytes = deckToPdf(buildTestcovPdfDeck(args.model, args.heatmapJpegDataUrl, policy.classification));
    const zipBytes = zipStore([
      { name: 'test-coverage-audit.md', data: new TextEncoder().encode(preparedMd.content) },
      { name: 'test-coverage-audit.pdf', data: pdfBytes },
      { name: 'testcov-heatmap.png', data: args.heatmapPngBytes },
    ], args.model.exportedAtIso);
    const gates = (['png', 'pdf', 'zip'] as const).map((format) => {
      const bytes = format === 'png' ? args.heatmapPngBytes
        : format === 'pdf' ? pdfBytes : zipBytes;
      const gate = prepareBinaryExport(
        { format, label: 'test-coverage-audit', policy, boardIdentity }, bytes);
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
