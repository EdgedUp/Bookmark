import type { ModelComponent, ModelRef, ModelSource } from '@boardui/viewer';
import type { BomRow } from '../../core/pluginTypes';
import { packageSpecKey, summarizePackageSpec, type PackageSpec } from './packageSpec';
import {
  applyPackageWaiver,
  exportPackageVerificationsCsv,
  exportPackageVerificationsJson,
  exportPackageVerificationsMarkdown,
  filterConflictsOnly,
  findPackageWaiver,
  formatPackageVerificationText,
  verifyPackage,
  type ConflictsOnlyOptions,
  type PackageVerification,
  type PackageVerificationExportRow,
  type PackageVerifierWaiver,
} from './packageVerifier';

export {
  acknowledgePackageGroup,
  clearPackageGroupWaiver,
  loadPackageVerifierWaivers,
  savePackageVerifierWaivers,
  PACKAGE_VERIFIER_WAIVER_STORAGE_KEY,
} from './packageVerifier';
export type {
  ConflictsOnlyOptions,
  PackageVerifierWaiver,
  WaiverStorageLike,
} from './packageVerifier';

export type ModelOutcomeKind =
  | 'vault'
  | 'local'
  | 'kicad-exact'
  | 'kicad-alias'
  | 'kicad-proxy'
  | 'procedural'
  | 'generic'
  | 'placeholder'
  | 'no-model'
  | 'failed';

export interface ComponentModelOutcome {
  componentId: string;
  refDes: string;
  packageName: string;
  kind: ModelOutcomeKind;
  detail?: string;
  candidatePath?: string;
  score?: number;
}

export interface PackageDiagnosticGroup {
  key: string;
  packageName: string;
  spec: PackageSpec;
  componentCount: number;
  refDes: string[];
  outcomes: Partial<Record<ModelOutcomeKind, number>>;
  details: string[];
  partNumbers: string[];
  verification: PackageVerification;
  /** Chosen-model candidate paths (e.g. KiCad STEP), unique, capped. */
  candidatePaths?: string[];
  /** Waiver applied to this group, if any (see packageVerifier waivers). */
  waiver?: PackageVerifierWaiver;
}

export interface ModelDiagnosticSummary {
  components: number;
  uniquePackages: number;
  vault: number;
  local: number;
  kicadExact: number;
  kicadAlias: number;
  kicadClose: number;
  kicadProxy: number;
  procedural: number;
  generic: number;
  placeholder: number;
  noModel: number;
  failed: number;
  kicadUtility: number;
  /** All verifier conflicts, weighted by component count (unchanged). */
  verificationConflicts: number;
  // Iteration 2 (always populated by buildPackageDiagnostics):
  /** Active (unwaived) conflicts, weighted by component count. */
  activeVerificationConflicts?: number;
  /** Waived conflicts, weighted by component count. */
  waivedVerificationConflicts?: number;
  groupsWithConflicts?: number;
  groupsWithActiveConflicts?: number;
  verificationErrorGroups?: number;
  verificationWarningGroups?: number;
  verificationInfoGroups?: number;
}

export interface BuildPackageDiagnosticsOptions {
  /** Per-group waivers; matched by group.key, expired waivers ignored. */
  waivers?: readonly PackageVerifierWaiver[];
}

export function buildPackageDiagnostics(
  rows: readonly BomRow[],
  specById: ReadonlyMap<string, PackageSpec>,
  outcomeById: ReadonlyMap<string, ComponentModelOutcome>,
  options: BuildPackageDiagnosticsOptions = {},
): { groups: PackageDiagnosticGroup[]; summary: ModelDiagnosticSummary } {
  const groups = new Map<string, PackageDiagnosticGroup>();
  const summary: ModelDiagnosticSummary = {
    components: rows.length,
    uniquePackages: 0,
    vault: 0,
    local: 0,
    kicadExact: 0,
    kicadAlias: 0,
    kicadClose: 0,
    kicadProxy: 0,
    procedural: 0,
    generic: 0,
    placeholder: 0,
    noModel: 0,
    failed: 0,
    kicadUtility: 0,
    verificationConflicts: 0,
    activeVerificationConflicts: 0,
    waivedVerificationConflicts: 0,
    groupsWithConflicts: 0,
    groupsWithActiveConflicts: 0,
    verificationErrorGroups: 0,
    verificationWarningGroups: 0,
    verificationInfoGroups: 0,
  };

  for (const row of rows) {
    const spec = specById.get(row.id);
    if (!spec) continue;
    const key = `${row.packageName}\u0000${packageSpecKey(spec)}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        packageName: row.packageName || '(unnamed package)',
        spec,
        componentCount: 0,
        refDes: [],
        outcomes: {},
        details: [],
        partNumbers: [],
        candidatePaths: [],
        verification: verifyPackage({ packageName: row.packageName, partNumber: row.partNumber, refDes: row.refDes, pinCount: row.pinCount, spec }),
      };
      groups.set(key, group);
    }
    group.componentCount++;
    if (group.refDes.length < 6) group.refDes.push(row.refDes);
    if (row.partNumber && !group.partNumbers.includes(row.partNumber) && group.partNumbers.length < 3) group.partNumbers.push(row.partNumber);

    const outcome = outcomeById.get(row.id);
    const kind: ModelOutcomeKind = spec.family === 'testpoint' && outcome?.kind !== 'vault' ? 'no-model' : outcome?.kind ??
      (spec.family === 'generic' ? 'generic' : 'placeholder');
    group.outcomes[kind] = (group.outcomes[kind] ?? 0) + 1;
    const detail = spec.family === 'testpoint' && kind === 'no-model'
      ? 'Test point — layout pad only, no model'
      : outcome?.candidatePath
      ? `${outcome.detail ?? kind}: ${outcome.candidatePath}`
      : outcome?.detail;
    if (detail && !group.details.includes(detail) && group.details.length < 4) {
      group.details.push(detail);
    }
    if (outcome?.candidatePath && group.candidatePaths
      && !group.candidatePaths.includes(outcome.candidatePath)
      && group.candidatePaths.length < 4) {
      group.candidatePaths.push(outcome.candidatePath);
    }

    if (kind === 'vault') summary.vault++;
    else if (kind === 'local') summary.local++;
    else if (kind === 'kicad-exact') summary.kicadExact++;
    else if (kind === 'kicad-alias') { summary.kicadAlias++; if (/close equivalent/i.test(outcome?.detail ?? '')) summary.kicadClose++; }
    else if (kind === 'kicad-proxy') summary.kicadProxy++;
    else if (kind === 'procedural') summary.procedural++;
    else if (kind === 'generic') summary.generic++;
    else if (kind === 'no-model') summary.noModel++;
    else if (kind === 'failed') summary.failed++;
    else summary.placeholder++;
  }

  const sorted = [...groups.values()].sort((a, b) =>
    b.componentCount - a.componentCount || a.packageName.localeCompare(b.packageName));
  for (const group of sorted) {
    const chosenSource = group.details[0] ?? Object.keys(group.outcomes)[0] ?? 'unresolved';
    group.waiver = options.waivers ? findPackageWaiver(options.waivers, group.key) : undefined;
    group.verification = applyPackageWaiver(verifyPackage({
      packageName: group.packageName,
      partNumber: group.partNumbers[0] ?? '',
      refDes: group.refDes[0] ?? '',
      pinCount: group.spec.pinCount,
      spec: group.spec,
      chosenSource,
      candidate: group.candidatePaths?.length
        ? { path: group.candidatePaths[0], detail: chosenSource }
        : undefined,
    }), group.waiver);
    const v = group.verification;
    summary.verificationConflicts += v.conflicts.length * group.componentCount;
    summary.activeVerificationConflicts = (summary.activeVerificationConflicts ?? 0)
      + v.activeConflicts.length * group.componentCount;
    summary.waivedVerificationConflicts = (summary.waivedVerificationConflicts ?? 0)
      + v.waivedConflicts.length * group.componentCount;
    if (v.conflicts.length) summary.groupsWithConflicts = (summary.groupsWithConflicts ?? 0) + 1;
    if (v.activeConflicts.length) {
      summary.groupsWithActiveConflicts = (summary.groupsWithActiveConflicts ?? 0) + 1;
    }
    if (v.maxSeverity === 'error') summary.verificationErrorGroups = (summary.verificationErrorGroups ?? 0) + 1;
    else if (v.maxSeverity === 'warning') summary.verificationWarningGroups = (summary.verificationWarningGroups ?? 0) + 1;
    else if (v.maxSeverity === 'info') summary.verificationInfoGroups = (summary.verificationInfoGroups ?? 0) + 1;
  }
  summary.uniquePackages = sorted.length;
  summary.kicadUtility = summary.kicadExact + summary.kicadAlias + summary.kicadProxy;
  return { groups: sorted, summary };
}

export function formatModelDiagnosticsText(
  groups: readonly PackageDiagnosticGroup[],
  summary: ModelDiagnosticSummary,
): string {
  const lines = [
    'PCB 3D model-source diagnostics',
    `Components: ${summary.components}; unique package specs: ${summary.uniquePackages}`,
    `Vault: ${summary.vault}; Local: ${summary.local}; KiCad exact: ${summary.kicadExact}; KiCad equivalent: ${summary.kicadAlias - summary.kicadClose}; KiCad close equivalent: ${summary.kicadClose}; KiCad proxy: ${summary.kicadProxy}; procedural: ${summary.procedural}; generic: ${summary.generic}; placeholder/unresolved: ${summary.placeholder}; no-model/layout-pad-only: ${summary.noModel}; failed: ${summary.failed}`,
    `Verifier conflicts: ${summary.verificationConflicts} (active ${summary.activeVerificationConflicts ?? summary.verificationConflicts}, waived ${summary.waivedVerificationConflicts ?? 0}); groups with active conflicts: ${summary.groupsWithActiveConflicts ?? '-'}; error groups: ${summary.verificationErrorGroups ?? '-'}; warning groups: ${summary.verificationWarningGroups ?? '-'}; info groups: ${summary.verificationInfoGroups ?? '-'}`,
    '',
  ];
  for (const group of groups) {
    const outcomes = Object.entries(group.outcomes)
      .map(([kind, count]) => `${kind}=${count}`)
      .join(', ');
    lines.push(
      `${group.packageName} ×${group.componentCount} [${group.refDes.join(', ')}]`,
      `  Canonical: ${summarizePackageSpec(group.spec)}; family=${group.spec.family}; subtype=${group.spec.subtype ?? '-'}; passive=${group.spec.passiveKind ?? '-'}; construction=${group.spec.construction ?? '-'}; material=${group.spec.material}; leadForm=${group.spec.leadForm}; confidence=${group.spec.confidenceLabel} (${group.spec.confidence.toFixed(2)}); source=${group.spec.source}; dimensionSource=${group.spec.dimensionSource ?? '-'}`,
      `  Outcomes: ${outcomes}`,
    );
    if (group.spec.packageDecode) lines.push(`  ${group.spec.packageDecode}`);
    if (group.spec.partNumberDecode) lines.push(`  ${group.spec.partNumberDecode}`);
    for (const detail of group.details) lines.push(`  Chosen source: ${detail}`);
    lines.push(`  Part numbers: ${group.partNumbers.join(', ') || '-'}`);
    if (group.candidatePaths?.length) lines.push(`  Candidate paths: ${group.candidatePaths.join(', ')}`);
    if (group.waiver) {
      lines.push(`  Waiver: acknowledged ${group.waiver.acknowledgedAt}${group.waiver.conflictCodes?.length ? ` codes=${group.waiver.conflictCodes.join(',')}` : ' (all conflicts)'}${group.waiver.note ? ` note=${group.waiver.note}` : ''}`);
    }
    for (const line of formatPackageVerificationText(group.verification).split('\n')) lines.push(`  ${line}`);
    for (const evidence of group.spec.evidence) lines.push(`  Evidence: ${evidence}`);
  }
  return lines.join('\n');
}

/** Conflicts-only view for the UI toggle; waived-only groups hidden by default. */
export function filterDiagnosticsConflictsOnly(
  groups: readonly PackageDiagnosticGroup[],
  options: ConflictsOnlyOptions = {},
): PackageDiagnosticGroup[] {
  return filterConflictsOnly(groups, options);
}

function diagnosticExportRows(
  groups: readonly PackageDiagnosticGroup[],
): PackageVerificationExportRow[] {
  return groups.map((group) => ({
    packageName: group.packageName,
    groupKey: group.key,
    partNumbers: group.partNumbers,
    componentCount: group.componentCount,
    refDes: group.refDes,
    verification: group.verification,
  }));
}

export function exportModelDiagnosticsCsv(
  groups: readonly PackageDiagnosticGroup[],
): string {
  return exportPackageVerificationsCsv(diagnosticExportRows(groups));
}

export function exportModelDiagnosticsJson(
  groups: readonly PackageDiagnosticGroup[],
  summary?: ModelDiagnosticSummary,
): string {
  const parsed = JSON.parse(exportPackageVerificationsJson(diagnosticExportRows(groups))) as
    Record<string, unknown>;
  if (summary) parsed.summary = summary;
  return JSON.stringify(parsed, null, 2);
}

export function exportModelDiagnosticsMarkdown(
  groups: readonly PackageDiagnosticGroup[],
  summary?: ModelDiagnosticSummary,
): string {
  const body = exportPackageVerificationsMarkdown(diagnosticExportRows(groups));
  if (!summary) return body;
  return [
    body.split('\n')[0],
    '',
    `Components: ${summary.components}; unique package specs: ${summary.uniquePackages}; `
      + `verifier conflicts: ${summary.verificationConflicts} `
      + `(active ${summary.activeVerificationConflicts ?? summary.verificationConflicts}, `
      + `waived ${summary.waivedVerificationConflicts ?? 0})`,
    ...body.split('\n').slice(1),
  ].join('\n');
}

export interface WrappedModelSourceOptions {
  kind: ModelOutcomeKind;
  onOutcome: (outcome: ComponentModelOutcome) => void;
  detail?: string;
}

/**
 * Records resolve/load outcomes without changing source priority. A resolved
 * model that later fails to load is reported as failed; a lower-priority
 * fallback can then overwrite that outcome when it resolves.
 */
export function wrapModelSource(
  source: ModelSource,
  options: WrappedModelSourceOptions,
): ModelSource {
  return {
    name: source.name,
    attribution: source.attribution,
    async resolve(component, board, signal) {
      const ref = await source.resolve(component, board, signal);
      if (!ref) return null;
      options.onOutcome({
        componentId: component.id,
        refDes: component.refDes,
        packageName: component.package,
        kind: options.kind,
        detail: options.detail ?? source.name,
        candidatePath: ref.key,
      });
      return wrapModelRef(ref, component, options);
    },
  };
}

export function wrapModelRef(
  ref: ModelRef,
  component: ModelComponent,
  options: WrappedModelSourceOptions,
): ModelRef {
  if (!ref.load) return ref;
  const originalLoad = ref.load;
  return {
    ...ref,
    load: async (signal) => {
      try {
        const data = await originalLoad(signal);
        if (!data) {
          options.onOutcome({
            componentId: component.id,
            refDes: component.refDes,
            packageName: component.package,
            kind: 'failed',
            detail: `${options.detail ?? options.kind} model was not found`,
            candidatePath: ref.key,
          });
        }
        return data;
      } catch (error) {
        options.onOutcome({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'failed',
          detail: `${options.detail ?? options.kind} load failed: ${error instanceof Error ? error.message : String(error)}`,
          candidatePath: ref.key,
        });
        throw error;
      }
    },
  };
}
