import type { ModelComponent, ModelRef, ModelSource } from '@boardui/viewer';
import type { BomRow } from '../../core/pluginTypes';
import { packageSpecKey, summarizePackageSpec, type PackageSpec } from './packageSpec';

export type ModelOutcomeKind =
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
}

export interface ModelDiagnosticSummary {
  components: number;
  uniquePackages: number;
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
}

export function buildPackageDiagnostics(
  rows: readonly BomRow[],
  specById: ReadonlyMap<string, PackageSpec>,
  outcomeById: ReadonlyMap<string, ComponentModelOutcome>,
): { groups: PackageDiagnosticGroup[]; summary: ModelDiagnosticSummary } {
  const groups = new Map<string, PackageDiagnosticGroup>();
  const summary: ModelDiagnosticSummary = {
    components: rows.length,
    uniquePackages: 0,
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
      };
      groups.set(key, group);
    }
    group.componentCount++;
    if (group.refDes.length < 6) group.refDes.push(row.refDes);

    const outcome = outcomeById.get(row.id);
    const kind: ModelOutcomeKind = spec.family === 'testpoint' ? 'no-model' : outcome?.kind ??
      (spec.family === 'generic' ? 'generic' : 'placeholder');
    group.outcomes[kind] = (group.outcomes[kind] ?? 0) + 1;
    const detail = spec.family === 'testpoint'
      ? 'Test point — layout pad only, no model'
      : outcome?.candidatePath
      ? `${outcome.detail ?? kind}: ${outcome.candidatePath}`
      : outcome?.detail;
    if (detail && !group.details.includes(detail) && group.details.length < 4) {
      group.details.push(detail);
    }

    if (kind === 'local') summary.local++;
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
    `Local: ${summary.local}; KiCad exact: ${summary.kicadExact}; KiCad equivalent: ${summary.kicadAlias - summary.kicadClose}; KiCad close equivalent: ${summary.kicadClose}; KiCad proxy: ${summary.kicadProxy}; procedural: ${summary.procedural}; generic: ${summary.generic}; placeholder/unresolved: ${summary.placeholder}; no-model/layout-pad-only: ${summary.noModel}; failed: ${summary.failed}`,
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
    for (const verification of group.spec.verificationEvidence ?? []) lines.push(`  Verification: ${verification}`);
    for (const evidence of group.spec.evidence) lines.push(`  Evidence: ${evidence}`);
  }
  return lines.join('\n');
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
