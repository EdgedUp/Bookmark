import { normalizeIpc2581Compatibility } from './ipc2581Compatibility';
import {
  sanitizeIpc2581Stackup,
  summarizeStackupSanitization,
  type StackupSanitizationSummary,
} from './ipcStackupSanitizer';
import {
  REPAIR_TRANSFORMS,
  hashConformanceText,
  redactDetail,
  redactSnippet,
  type ConformanceFilter,
  type ConformanceFinding,
  type ConformanceReport,
  type ConformanceSeverity,
  type RepairConflict,
  type RepairPlan,
  type RepairPreset,
  type RepairPreview,
  type RepairTransformId,
} from './conformanceTypes';

/**
 * Order selected transforms canonically and flag dependency/conflict issues:
 * ordinal-pins without pinref-case (when casing variants exist), redundant
 * selections with nothing to repair, and review-safety transforms.
 */
export function planRepairTransforms(
  selected: ReadonlySet<RepairTransformId>,
  report?: ConformanceReport | null,
): RepairPlan {
  const order = [...selected].sort((x, y) => REPAIR_TRANSFORMS[x].order - REPAIR_TRANSFORMS[y].order);
  const conflicts: RepairConflict[] = [];
  const casingPresent = report ? report.compatibility.pinRefCaseNormalizations > 0 : true;
  if (selected.has('ordinal-pins') && !selected.has('pinref-case') && casingPresent) {
    conflicts.push({
      code: 'missing-dependency', severity: 'warning',
      message: 'Ordinal-pin repair depends on PinRef casing normalization: without it the reader may still reject the PinRefs that address the renumbered pins.',
      transforms: ['ordinal-pins', 'pinref-case'],
    });
  }
  if (report) {
    for (const id of order) {
      if (!report.repairableTransforms.includes(id)) {
        conflicts.push({
          code: 'redundant-selection', severity: 'info',
          message: `${REPAIR_TRANSFORMS[id].label} is selected but analysis found nothing for it to repair; it will be a no-op.`,
          transforms: [id],
        });
      }
    }
  }
  if (selected.has('stackup-repair')) {
    conflicts.push({
      code: 'review-safety', severity: 'info',
      message: 'Stackup repair is review-safety: it may synthesize dielectric layers or rescale thicknesses. Check the before/after totals before fabrication use.',
      transforms: ['stackup-repair'],
    });
  }
  return { order, conflicts };
}

/** Transform selection for a preset, limited to transforms analysis found work for. */
export function presetRepairSelection(report: ConformanceReport, preset: RepairPreset): Set<RepairTransformId> {
  if (preset === 'none') return new Set();
  return new Set(report.repairableTransforms.filter(
    (id) => preset === 'all' || REPAIR_TRANSFORMS[id].safety === 'safe',
  ));
}

/** Finding-id selection for a preset (UI checkboxes are per-finding). */
export function presetFindingSelection(report: ConformanceReport, preset: RepairPreset): Set<string> {
  const transforms = presetRepairSelection(report, preset);
  return new Set(report.findings.filter((f) => f.repairId && transforms.has(f.repairId)).map((f) => f.id));
}

export function filterConformanceFindings(
  findings: readonly ConformanceFinding[],
  filter: ConformanceFilter,
): ConformanceFinding[] {
  const query = filter.query?.trim().toLowerCase();
  return findings.filter((f) => {
    if (filter.severities && filter.severities.size > 0 && !filter.severities.has(f.severity)) return false;
    if (filter.categories && filter.categories.size > 0 && !filter.categories.has(f.category)) return false;
    if (filter.onlyRepairable && !f.repairId) return false;
    if (query && !`${f.title} ${f.detail} ${f.code} ${f.category} ${f.severity}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

function coreApply(xml: string, order: RepairTransformId[]): { xml: string; applied: RepairTransformId[]; stackup: StackupSanitizationSummary } {
  let current = xml;
  const applied: RepairTransformId[] = [];
  const selected = new Set(order);
  if (selected.has('pinref-case') || selected.has('ordinal-pins')) {
    const result = normalizeIpc2581Compatibility(current, {
      pinRefCase: selected.has('pinref-case'),
      ordinalPins: selected.has('ordinal-pins'),
      drillPads: false,
    });
    if (result.changed) {
      current = result.xml;
      if (selected.has('pinref-case') && result.pinRefCaseNormalizations) applied.push('pinref-case');
      if (selected.has('ordinal-pins') && result.ordinalPinPackages) applied.push('ordinal-pins');
    }
  }
  let stackup = summarizeStackupSanitization(sanitizeIpc2581Stackup(current));
  if (selected.has('stackup-repair')) {
    const result = sanitizeIpc2581Stackup(current);
    stackup = summarizeStackupSanitization(result);
    if (result.repaired) { current = result.xml; applied.push('stackup-repair'); }
  }
  return { xml: current, applied, stackup };
}

function lineMultisetDiff(before: string, after: string): { addedLines: number; removedLines: number } {
  const counts = new Map<string, number>();
  for (const line of before.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1);
  let addedLines = 0;
  for (const line of after.split('\n')) {
    const n = counts.get(line) ?? 0;
    if (n > 0) counts.set(line, n - 1);
    else addedLines++;
  }
  let removedLines = 0;
  for (const n of counts.values()) removedLines += n;
  return { addedLines, removedLines };
}

export function applyConformanceRepairsWithAnalyzer(
  xml: string,
  selected: ReadonlySet<RepairTransformId>,
  analyze: (sourceXml: string) => ConformanceReport,
  report?: ConformanceReport | null,
): RepairPreview {
  const before = report ?? analyze(xml);
  const plan = planRepairTransforms(selected, before);
  const { xml: current, applied, stackup } = coreApply(xml, plan.order);
  const changed = current !== xml;
  const after = changed ? analyze(current) : before;

  const codeCounts = (r: ConformanceReport) => {
    const map = new Map<string, number>();
    for (const f of r.findings) map.set(f.code, (map.get(f.code) ?? 0) + 1);
    return map;
  };
  const beforeCodes = codeCounts(before);
  const afterCodes = codeCounts(after);
  const resolvedCodes = [...beforeCodes.keys()].filter((c) => !afterCodes.has(c)).sort();
  const newCodes = [...afterCodes.keys()].filter((c) => !beforeCodes.has(c)).sort();
  let persistentFindings = 0;
  for (const [code, n] of beforeCodes) persistentFindings += Math.min(n, afterCodes.get(code) ?? 0);

  // Idempotence: re-applying the same selection must be a no-op.
  const second = coreApply(current, plan.order);
  const remainingRepairable = after.findings.filter((f) => f.repairId && selected.has(f.repairId)).length;
  const conflicts = [...plan.conflicts];
  if (second.xml !== current) {
    conflicts.push({
      code: 'non-idempotent-repair', severity: 'warning',
      message: `Selected repair is not idempotent: re-applying it to the repaired XML changes it again (${second.applied.join(', ') || 'further edits'}). Export once from the original; do not iterate the repair on its own output.`,
      transforms: second.applied.length ? second.applied : plan.order,
    });
  }

  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const rawLines = xml ? xml.split('\n').length : 0;
  const repairedLines = current ? current.split('\n').length : 0;
  const { addedLines, removedLines } = changed ? lineMultisetDiff(xml, current) : { addedLines: 0, removedLines: 0 };
  return {
    xml: current,
    selected: plan.order,
    order: plan.order,
    conflicts,
    applied,
    changed,
    rawBytes: bytes(xml),
    repairedBytes: bytes(current),
    rawLines,
    repairedLines,
    diff: {
      byteDelta: bytes(current) - bytes(xml),
      lineDelta: repairedLines - rawLines,
      addedLines, removedLines,
      findingsBefore: before.counts,
      findingsAfter: after.counts,
      resolvedCodes, newCodes, persistentFindings,
    },
    idempotence: {
      checked: true,
      idempotent: second.xml === current,
      secondPassApplied: second.applied,
      remainingRepairable,
    },
    hashes: { algorithm: 'fnv1a-32', raw: hashConformanceText(xml), repaired: hashConformanceText(current) },
    stackup,
  };
}

/** Dated, filesystem-safe export names: `<board>-20261224-1930.repaired.xml`, etc. */
export function conformanceExportFileNames(
  boardName: string,
  date: Date = new Date(),
): { repaired: string; auditJson: string; auditMarkdown: string } {
  const stem = (boardName || 'board').replace(/\.(xml|cvg)$/i, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '') || 'board';
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return {
    repaired: `${stem}-${stamp}.repaired.xml`,
    auditJson: `${stem}-${stamp}.conformance-audit.json`,
    auditMarkdown: `${stem}-${stamp}.conformance-audit.md`,
  };
}

export function serializeConformanceAudit(
  report: ConformanceReport,
  preview: RepairPreview | null,
  options: {
    redact?: boolean;
    fileName?: string | null;
    selectedFindingIds?: ReadonlySet<string>;
    selectedTransforms?: ReadonlySet<RepairTransformId>;
  } = {},
): { json: string; markdown: string } {
  const redact = options.redact ?? true;
  const selectedIds = options.selectedFindingIds ?? new Set<string>();
  const selectedTransforms = options.selectedTransforms
    ? [...options.selectedTransforms].sort((x, y) => REPAIR_TRANSFORMS[x].order - REPAIR_TRANSFORMS[y].order)
    : preview?.selected ?? [];
  const unselectedTransforms = report.repairableTransforms.filter((id) => !selectedTransforms.includes(id));
  const payload = {
    kind: 'ipc2581-conformance-audit', version: 2, generatedAt: report.generatedAt,
    fileName: redact ? '[redacted]' : options.fileName ?? null,
    vendor: {
      id: report.vendor.vendor, label: report.vendor.label, confidence: report.vendor.confidence,
      evidence: redact ? report.vendor.evidence.map(() => '[redacted]') : report.vendor.evidence,
      guidance: report.vendor.guidance,
    },
    revision: report.revision, xmlVersion: report.xmlVersion, encoding: report.encoding,
    units: report.units, functionMode: report.functionMode, functionLevel: report.functionLevel,
    layers: report.layerCount, packages: report.packageCount, components: report.componentCount,
    bomItems: report.bomItemCount, bomRefDes: report.bomRefDesCount,
    nets: report.netCount, pinRefs: report.pinRefCount,
    lineStats: report.lineStats,
    counts: report.counts, byCategory: report.byCategory,
    compatibility: report.compatibility,
    stackup: {
      unit: report.stackup.unit, copper: report.stackup.copperLayerCount,
      dielectric: report.stackup.dielectricLayerCount,
      rawTotalThicknessMm: report.stackup.rawTotalThicknessMm,
      repairedTotalThicknessMm: report.stackup.repairedTotalThicknessMm,
      overallThicknessMm: report.stackup.overallThicknessMm,
      appliedScale: report.stackup.appliedScale, appliedScaleReason: report.stackup.appliedScaleReason,
      synthesizedDielectricCount: report.stackup.synthesizedDielectricCount,
    },
    selection: {
      selectedTransforms,
      unselectedTransforms,
      selectedFindingIds: [...selectedIds],
      unselectedFindingIds: report.findings.filter((f) => !selectedIds.has(f.id)).map((f) => f.id),
    },
    repairPreview: preview ? {
      applied: preview.applied, order: preview.order, changed: preview.changed,
      conflicts: preview.conflicts,
      rawBytes: preview.rawBytes, repairedBytes: preview.repairedBytes,
      rawLines: preview.rawLines, repairedLines: preview.repairedLines,
      diff: preview.diff,
      idempotence: preview.idempotence,
      hashes: preview.hashes,
    } : null,
    findings: report.findings.map((f) => ({
      ...f,
      selected: selectedIds.has(f.id),
      detail: redact ? redactDetail(f.detail) : f.detail,
      snippet: redact ? redactSnippet(f.snippet) : f.snippet,
    })),
  };
  const md = [
    '# IPC-2581 Conformance Audit', '',
    `Generated: ${report.generatedAt}`,
    `Exporter: ${report.vendor.label} (${(report.vendor.confidence * 100).toFixed(0)}% confidence); revision: ${report.revision ?? 'unknown'}`,
    `Units: ${report.units ?? 'unknown'}; function mode: ${report.functionMode ?? 'unknown'}${report.functionLevel ? ` level ${report.functionLevel}` : ''}; encoding: ${report.encoding ?? 'undeclared'}`,
    `Layers: ${report.layerCount}; packages: ${report.packageCount}; components: ${report.componentCount}; BOM items: ${report.bomItemCount}`,
    `Findings: ${report.counts.error} error, ${report.counts.warning} warning, ${report.counts.info} info`,
    `Selected repairs: ${selectedTransforms.join(', ') || 'none'}; unselected repairable: ${unselectedTransforms.join(', ') || 'none'}`,
    preview
      ? `Preview: applied ${preview.applied.join(', ') || 'none'} in order ${preview.order.join(' → ') || '—'}; bytes ${preview.rawBytes} → ${preview.repairedBytes}; lines +${preview.diff.addedLines}/-${preview.diff.removedLines}; findings ${preview.diff.findingsBefore.error + preview.diff.findingsBefore.warning + preview.diff.findingsBefore.info} → ${preview.diff.findingsAfter.error + preview.diff.findingsAfter.warning + preview.diff.findingsAfter.info}; idempotent: ${preview.idempotence.idempotent ? 'yes' : 'NO'}; hashes (${preview.hashes.algorithm}) raw ${preview.hashes.raw} → repaired ${preview.hashes.repaired}`
      : 'Repairs: preview not generated',
    ...(preview && preview.conflicts.length ? ['', '## Repair conflicts / notes', '', ...preview.conflicts.map((c) => `- [${c.severity}] ${c.message}`)] : []),
    '', '## Findings', '',
    ...payload.findings.map((f) => `- **${f.severity.toUpperCase()}** [${f.category}] ${f.title} (\`${f.code}\`, ×${f.count}, confidence ${f.confidence.toFixed(2)}${f.line ? `, line ${f.line}` : ''}${f.selected ? ', selected' : ''}): ${f.detail}${f.proposedRepair ? ` Proposed repair: ${f.proposedRepair}` : ''}`),
    '', '## Exporter guidance', '',
    ...report.vendor.guidance.map((g) => `- ${g}`),
  ].join('\n');
  return { json: JSON.stringify(payload, null, 2), markdown: md };
}

export type { ConformanceSeverity };
