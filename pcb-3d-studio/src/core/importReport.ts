/**
 * Import quality report built strictly from existing pipeline diagnostics
 * (conversionDiagnostics, stackupSanitization, conformanceReport, compatibility
 * counters, and tessellation tolerance tier). No extra XML parsing is performed.
 */
import type { ConformanceReport, PreparedConformanceInputs } from './conformance';
import type { ConversionDiagnosticBundle } from './conversionDiagnostics';
import type { StackupSanitizationSummary } from './ipcStackupSanitizerTypes';
import type { ConversionToleranceDetails } from '../utils/conversionTolerance';
import {
  getActiveExportContext,
  prepareTextExport,
  type ExportBoardIdentity,
  type ExportPolicy,
} from '../utils/exportGateway';

export type ImportConfidence = 'High' | 'Medium' | 'Low' | 'Unknown';

export interface ImportReportCategoryCounts {
  droppedFeatures: Record<string, number>;
  repairedFeatures: Record<string, number>;
  totalDropped: number;
  totalRepaired: number;
}

export interface ImportStackupAction {
  code: string;
  message: string;
  layerName?: string;
}

export interface ImportReport {
  version: 1;
  boardName: string | null;
  fileName: string | null;
  generatedAt: string;
  confidence: ImportConfidence;
  confidenceReasons: string[];
  categories: ImportReportCategoryCounts;
  stackupRepaired: boolean;
  stackupActions: ImportStackupAction[];
  unsupportedElements: string[];
  tolerance: ConversionToleranceDetails | null;
  warningUniqueCount: number;
  warningTotalOccurrences: number;
  exceptionCount: number;
  conformanceSummary: {
    errors: number;
    warnings: number;
    info: number;
    vendorLabel: string;
    revision: string | null;
  } | null;
  summaryChipText: string;
}

export interface BuildImportReportInput {
  boardName: string | null;
  fileName: string | null;
  conversionDiagnostics: ConversionDiagnosticBundle | null;
  stackupSanitization: StackupSanitizationSummary | null;
  conformanceReport?: ConformanceReport | null;
  compatibility?: PreparedConformanceInputs['compatibility'] | null;
  tolerance?: ConversionToleranceDetails | null;
  drillPadsRewritten?: number;
  drillNonPlated?: number;
  /** True when source had no IPC diagnostics (e.g. pre-converted GLB). */
  diagnosticsUnavailable?: boolean;
  generatedAt?: string;
}

const DROPPED_WARNING_RE = /\b(drop(?:ped|ping)?|skip(?:ped|ping)?|omit(?:ted|ting)?|ignor(?:ed|ing)?|unresolved|missing|failed to build|could not (?:parse|build|resolve))\b/i;
const UNSUPPORTED_WARNING_RE = /\b(unsupported|unknown (?:element|tag|primitive|mode|shape|layer|function)|not (?:yet )?supported)\b/i;
const ELEMENT_TOKEN_RE = /<([A-Za-z_][\w.:-]*)\b|`([A-Za-z_][\w.:-]*)`|'([A-Za-z_][\w.:-]*)'/g;
// @boardui/converter skips <LogicalNet> during 3D mesh conversion because
// connectivityXml.ts parses <LogicalNet> directly for net/pin analysis.
const HANDLED_ELSEWHERE_WARNING_RE = /\bskipped\s+unknown\s+element\s+<?LogicalNet>?\b(?:\s+in\s+Step\b)?/i;

function addCount(map: Record<string, number>, category: string, delta: number): void {
  if (!Number.isFinite(delta) || delta <= 0) return;
  map[category] = (map[category] ?? 0) + delta;
}

function classifyWarningCategory(message: string): string {
  if (/\b(drill|hole|via|slot)\b/i.test(message)) return 'drill';
  if (/\b(stackup|dielectric|layer|thickness)\b/i.test(message)) return 'stackup';
  if (/\b(pad|padstack|land)\b/i.test(message)) return 'pad';
  if (/\b(arc|poly|contour|trace|line|outline|profile)\b/i.test(message)) return 'geometry';
  if (/\b(component|package|bom|refdes|pin)\b/i.test(message)) return 'component';
  if (/\b(net|connectivity)\b/i.test(message)) return 'net';
  if (/\b(silk|legend|text|font)\b/i.test(message)) return 'silkscreen';
  return 'other';
}

function extractUnsupportedToken(message: string): string | null {
  ELEMENT_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ELEMENT_TOKEN_RE.exec(message)) !== null) {
    const token = m[1] || m[2] || m[3];
    if (token && token.length <= 48) return token;
  }
  return null;
}

function sumValues(record: Record<string, number>): number {
  return Object.values(record).reduce((acc, n) => acc + n, 0);
}

function plural(n: number, singular: string, pluralWord = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralWord}`;
}

export function formatImportSummaryChip(params: {
  confidence: ImportConfidence;
  totalRepaired: number;
  totalDropped: number;
  unsupportedCount: number;
  warningCount: number;
  exceptionCount: number;
}): string {
  const parts: string[] = [];
  if (params.exceptionCount > 0) {
    parts.push(plural(params.exceptionCount, 'exception'));
  }
  if (params.totalRepaired > 0) {
    parts.push(plural(params.totalRepaired, 'repair'));
  }
  if (params.totalDropped > 0) {
    parts.push(`${params.totalDropped} dropped`);
  }
  if (params.unsupportedCount > 0) {
    parts.push(`${params.unsupportedCount} unsupported`);
  }
  if (parts.length === 0 && params.warningCount > 0) {
    parts.push(plural(params.warningCount, 'warning'));
  }
  if (parts.length === 0) {
    return 'Clean import';
  }
  return `Imported with ${parts.join(' · ')}`;
}

export function buildImportReport(input: BuildImportReportInput): ImportReport {
  const droppedFeatures: Record<string, number> = {};
  const repairedFeatures: Record<string, number> = {};
  const stackupActions: ImportStackupAction[] = [];
  const unsupportedSet = new Set<string>();

  const diag = input.conversionDiagnostics;
  const stackup = input.stackupSanitization;
  const conf = input.conformanceReport ?? null;
  const compat = input.compatibility ?? null;

  // 1. Repaired features from compatibility & drill transforms
  if (input.drillPadsRewritten && input.drillPadsRewritten > 0) {
    // One aggregate category: a normal Xpedition export rewrites thousands
    // of drill Pads to Holes; that is one normalization, not 3971 repairs.
    addCount(repairedFeatures, 'drill', 1);
  }
  if (compat) {
    addCount(repairedFeatures, 'pinref-case', compat.pinRefCaseNormalizations ?? 0);
    addCount(repairedFeatures, 'ordinal-pins', compat.ordinalPinsNormalized ?? 0);
    addCount(droppedFeatures, 'drill-ref', compat.drillPrimitiveRefsUnresolved ?? 0);
  }

  // 2. Stackup sanitization actions (existing summary, no reparsing)
  if (stackup) {
    for (const issue of stackup.issues) {
      stackupActions.push({
        code: issue.code,
        message: issue.message,
        ...(issue.layerName ? { layerName: issue.layerName } : {}),
      });
      if (
        issue.code === 'dielectric-function-normalized' ||
        issue.code === 'copper-function-normalized' ||
        issue.code === 'misclassified-dielectric' ||
        issue.code === 'thickness-unit-rescaled' ||
        issue.code === 'copper-thickness-rescaled' ||
        issue.code === 'thickness-proportionally-rescaled' ||
        issue.code === 'missing-dielectric-thickness-filled' ||
        issue.code === 'dielectric-layers-synthesized'
      ) {
        addCount(repairedFeatures, 'stackup', 1);
      }
    }
  }

  // 3. Dropped features & unsupported elements from conversionDiagnostics warnings
  let handledLogicalNetOccurrences = 0;
  let effectiveWarningUniqueCount = 0;
  let effectiveWarningOccurrences = 0;
  if (diag) {
    for (const w of diag.warnings) {
      const count = Math.max(1, w.occurrences || 1);
      if (HANDLED_ELSEWHERE_WARNING_RE.test(w.message)) {
        handledLogicalNetOccurrences += count;
        continue;
      }
      effectiveWarningUniqueCount += 1;
      effectiveWarningOccurrences += count;
      const cat = classifyWarningCategory(w.message);
      if (UNSUPPORTED_WARNING_RE.test(w.message)) {
        const token = extractUnsupportedToken(w.message) ?? cat;
        unsupportedSet.add(token);
      }
      if (DROPPED_WARNING_RE.test(w.message)) {
        addCount(droppedFeatures, cat, count);
      }
    }
  }

  // 4. Conformance findings (only when cached/available)
  if (conf) {
    for (const f of conf.findings) {
      if (f.code === 'unknown-function-mode' || f.code === 'unusual-revision' || /unsupported|unknown/i.test(f.code)) {
        const token = extractUnsupportedToken(f.title) ?? f.code;
        unsupportedSet.add(token);
      }
      if (/unresolved|orphan|missing|unknown-component/i.test(f.code) && f.severity !== 'info') {
        // Avoid double-counting drill-ref already recorded from compat.
        if (f.code !== 'unresolved-drill-primitive-ref') {
          addCount(droppedFeatures, f.category, Math.max(1, f.count || 1));
        }
      }
    }
  }

  const totalDropped = sumValues(droppedFeatures);
  const totalRepaired = sumValues(repairedFeatures);
  const unsupportedElements = [...unsupportedSet].sort();
  const warningUniqueCount = diag?.uniqueWarningCount ?? 0;
  const warningTotalOccurrences = diag?.totalOccurrences ?? 0;
  const exceptionCount = diag?.exceptionCount ?? 0;
  const confErrors = conf?.counts.error ?? 0;
  const confWarnings = conf?.counts.warning ?? 0;
  const stackupRepaired = Boolean(stackup?.repaired);
  const synthesizedDielectrics = Boolean(
    stackup?.issues.some((i) => i.code === 'dielectric-layers-synthesized' || i.code === 'no-dielectric-layers'),
  );

  // 5. Confidence rating + explicit reasons
  const reasons: string[] = [];
  let confidence: ImportConfidence = 'High';

  const mark = (level: ImportConfidence, reason: string) => {
    reasons.push(reason);
    if (level === 'Low' || (level === 'Medium' && confidence === 'High')) {
      confidence = level;
    }
  };

  if (exceptionCount > 0) mark('Low', `${plural(exceptionCount, 'conversion exception')} occurred.`);
  if (confErrors > 0) mark('Low', `${plural(confErrors, 'conformance error')} detected.`);
  if (totalDropped > 0) mark('Low', `${plural(totalDropped, 'feature')} dropped or unresolved.`);
  if (synthesizedDielectrics) mark('Low', 'Dielectric stackup layers were missing or synthesized.');
  if (effectiveWarningOccurrences >= 25) {
    mark('Low', `High warning volume (${effectiveWarningOccurrences} total occurrences).`);
  }

  if (totalRepaired > 0) mark('Medium', `${plural(totalRepaired, 'automatic repair')} applied during import.`);
  if (stackupRepaired && totalRepaired === 0) mark('Medium', 'Stackup sanitization repaired layer metadata or thickness.');
  if (unsupportedElements.length > 0) {
    mark('Medium', `${plural(unsupportedElements.length, 'unsupported or unrecognized element')}.`);
  }
  if (confWarnings > 0) mark('Medium', `${plural(confWarnings, 'conformance warning')} reported.`);
  if (effectiveWarningUniqueCount > 0 && effectiveWarningOccurrences < 25) {
    mark('Medium', `${plural(effectiveWarningUniqueCount, 'unique conversion warning')} (${effectiveWarningOccurrences} total).`);
  }
  if (input.tolerance && input.tolerance.tierIndex >= 2) {
    mark('Medium', `Coarser tessellation tolerance used: ${input.tolerance.tierLabel}.`);
  }
  if (input.drillPadsRewritten && input.drillPadsRewritten > 0) {
    reasons.push(
      `${input.drillPadsRewritten} drill Pad element(s) normalized to Hole (counted as one repair category)` +
        (input.drillNonPlated ? `, including ${input.drillNonPlated} non-plated.` : '.'),
    );
  }
  if (handledLogicalNetOccurrences > 0) {
    reasons.push(
      `${plural(handledLogicalNetOccurrences, 'converter notice')} for <LogicalNet> skipped during 3D conversion (parsed directly for connectivity analysis).`,
    );
  }
  if (input.diagnosticsUnavailable && reasons.length === 0) {
    confidence = 'Unknown';
    reasons.push('No IPC-2581 conversion diagnostics for this source (e.g. pre-converted GLB); import quality is unknown, not verified clean.');
  }
  if (reasons.length === 0) {
    reasons.push('No conversion errors, dropped features, or automatic repairs recorded.');
  }

  const summaryChipText = confidence === 'Unknown'
    ? 'Import quality unknown (no IPC diagnostics)'
    : formatImportSummaryChip({
    confidence,
    totalRepaired,
    totalDropped,
    unsupportedCount: unsupportedElements.length,
    warningCount: effectiveWarningUniqueCount,
      exceptionCount,
    });

  return {
    version: 1,
    boardName: input.boardName,
    fileName: input.fileName,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    confidence,
    confidenceReasons: reasons,
    categories: {
      droppedFeatures,
      repairedFeatures,
      totalDropped,
      totalRepaired,
    },
    stackupRepaired,
    stackupActions,
    unsupportedElements,
    tolerance: input.tolerance ?? null,
    warningUniqueCount,
    warningTotalOccurrences,
    exceptionCount,
    conformanceSummary: conf
      ? {
          errors: conf.counts.error,
          warnings: conf.counts.warning,
          info: conf.counts.info,
          vendorLabel: conf.vendor.label,
          revision: conf.revision,
        }
      : null,
    summaryChipText,
  };
}

/**
 * Redacts proprietary identifiers (board name, file name, layer names,
 * quoted tokens) before passing the report through ExportGateway.
 */
export type FieldRedactionDecision = 'redact' | 'scrub' | 'safe-metadata' | 'omit';

/**
 * Exhaustive redaction decision for every top-level field on `ImportReport`.
 * Drift tests verify `Object.keys(buildImportReport(...))` matches this table
 * so newly added fields cannot slip into redacted exports without a decision.
 */
export const IMPORT_REPORT_REDACTION_DECISIONS: Readonly<Record<keyof ImportReport, FieldRedactionDecision>> = Object.freeze({
  version: 'safe-metadata',
  boardName: 'redact',
  fileName: 'redact',
  generatedAt: 'safe-metadata',
  confidence: 'safe-metadata',
  confidenceReasons: 'scrub',
  categories: 'scrub',
  stackupRepaired: 'safe-metadata',
  stackupActions: 'scrub',
  unsupportedElements: 'scrub',
  tolerance: 'safe-metadata',
  warningUniqueCount: 'safe-metadata',
  warningTotalOccurrences: 'safe-metadata',
  exceptionCount: 'safe-metadata',
  conformanceSummary: 'scrub',
  summaryChipText: 'scrub',
});

export function redactImportReport(report: ImportReport): ImportReport {
  let idx = 0;
  const layerMap = new Map<string, string>();
  const registerLayer = (name: string): string => {
    const existing = layerMap.get(name);
    if (existing) return existing;
    idx += 1;
    const label = `REDACTED_LAYER_${idx}`;
    layerMap.set(name, label);
    return label;
  };
  for (const a of report.stackupActions) {
    if (a.layerName) registerLayer(a.layerName);
  }
  const fileStem = report.fileName ? report.fileName.replace(/\.[^.]+$/, '') : null;
  const redactMsg = (msg: string): string => {
    let out = msg;
    if (report.boardName) out = out.split(report.boardName).join('REDACTED_BOARD');
    if (report.fileName) out = out.split(report.fileName).join('REDACTED_FILE');
    if (fileStem && fileStem.length >= 2) out = out.split(fileStem).join('REDACTED_FILE');
    for (const [raw, alias] of layerMap.entries()) {
      if (raw.length >= 2) out = out.split(raw).join(alias);
    }
    return out;
  };

  const redactCountMap = (record: Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(record)) {
      const safeKey = redactMsg(k);
      out[safeKey] = (out[safeKey] ?? 0) + v;
    }
    return out;
  };

  const stackupActions = report.stackupActions.map((a) => ({
    code: redactMsg(a.code),
    message: redactMsg(a.message),
    ...(a.layerName ? { layerName: registerLayer(a.layerName) } : {}),
  }));

  const tolerance = report.tolerance
    ? {
        tierIndex: report.tolerance.tierIndex,
        tierLabel: redactMsg(report.tolerance.tierLabel),
        toleranceM: report.tolerance.toleranceM,
        toleranceUm: report.tolerance.toleranceUm,
        maxBytes: report.tolerance.maxBytes,
        maxFeatures: report.tolerance.maxFeatures,
        xmlBytes: report.tolerance.xmlBytes,
        estimatedFeatures: report.tolerance.estimatedFeatures,
      }
    : null;

  const conformanceSummary = report.conformanceSummary
    ? {
        errors: report.conformanceSummary.errors,
        warnings: report.conformanceSummary.warnings,
        info: report.conformanceSummary.info,
        vendorLabel: report.conformanceSummary.vendorLabel ? redactMsg(report.conformanceSummary.vendorLabel) : '',
        revision: report.conformanceSummary.revision ? 'REDACTED_REV' : null,
      }
    : null;

  return {
    version: report.version,
    boardName: report.boardName ? 'REDACTED_BOARD' : null,
    fileName: report.fileName ? 'REDACTED_FILE' : null,
    generatedAt: report.generatedAt,
    confidence: report.confidence,
    confidenceReasons: report.confidenceReasons.map(redactMsg),
    categories: {
      droppedFeatures: redactCountMap(report.categories.droppedFeatures),
      repairedFeatures: redactCountMap(report.categories.repairedFeatures),
      totalDropped: report.categories.totalDropped,
      totalRepaired: report.categories.totalRepaired,
    },
    stackupRepaired: report.stackupRepaired,
    stackupActions,
    unsupportedElements: report.unsupportedElements.map(redactMsg),
    tolerance,
    warningUniqueCount: report.warningUniqueCount,
    warningTotalOccurrences: report.warningTotalOccurrences,
    exceptionCount: report.exceptionCount,
    conformanceSummary,
    summaryChipText: redactMsg(report.summaryChipText),
  };
}

/**
 * Serializes a redacted ImportReport as JSON gated through ExportGateway's
 * fail-closed leak scanner (`prepareTextExport`).
 */
export function serializeRedactedImportReportJson(
  report: ImportReport,
  opts?: {
    policy?: Partial<ExportPolicy>;
    boardIdentity?: ExportBoardIdentity;
  },
):
  | { ok: true; json: string; fileName: string; scrubbedCount?: number }
  | { ok: false; reason: string; hits: string[] } {
  const active = getActiveExportContext();
  // Always merge active board forbidden tokens with caller tokens (never drop active tokens).
  const mergedTokens = [
    ...(active.policy.forbiddenTokens ?? []),
    ...(opts?.policy?.forbiddenTokens ?? []),
  ];
  const policy: ExportPolicy = {
    redacted: true,
    classification: opts?.policy?.classification ?? active.policy.classification ?? 'Internal',
    forbiddenTokens: mergedTokens,
  };
  const boardIdentity: ExportBoardIdentity = opts?.boardIdentity ?? active.boardIdentity;
  const redacted = redactImportReport(report);
  const rawJson = JSON.stringify(redacted, null, 2);
  const res = prepareTextExport(
    {
      format: 'json',
      label: 'import-report',
      policy,
      boardIdentity,
    },
    rawJson,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason, hits: res.hits };
  }
  return {
    ok: true,
    json: res.content,
    fileName: res.fileName,
    scrubbedCount: res.scrubbedCount,
  };
}
