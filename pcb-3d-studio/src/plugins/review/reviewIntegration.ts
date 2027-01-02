/**
 * Coordinator integration: map existing analyser outputs into the review
 * engine's AutoFindingInput / EcoChangeInput shapes. Pure + tested; App.tsx
 * feeds live state through here so dedupe fingerprints stay stable.
 */
import type { ConformanceReport } from '../../core/conformance';
import type { StackupSanitizationSummary } from '../../core/ipcStackupSanitizer';
import type { BomRow } from '../../core/pluginTypes';
import type { IntegrityCheck } from '../connectivity/connectivity';
import type { BoardDiffReport } from '../diff/boardDiffEngine';
import type { DrcReport } from '../drc/drcEngine';
import type { EmcAuditResult } from '../emc/emcStitching';
import type { PdnAuditResult } from '../pdn/pdnDecoupling';
import type { TestcovAuditResult } from '../testcov/testCoverage';
import type { PackageDiagnosticGroup } from '../models/modelDiagnostics';
import type { AutoFindingInput, EcoChangeInput } from './review';

export interface AutoFindingSources {
  conformance?: ConformanceReport | null;
  drc?: DrcReport | null;
  emc?: EmcAuditResult | null;
  pdn?: PdnAuditResult | null;
  pdnStale?: boolean;
  testcov?: TestcovAuditResult | null;
  testcovStale?: boolean;
  modelGroups?: readonly PackageDiagnosticGroup[];
  connectivityChecks?: readonly IntegrityCheck[];
  stackup?: StackupSanitizationSummary | null;
  bomRows?: readonly BomRow[];
}

const MAX_PER_SOURCE = 200;

export function buildAutoFindings(src: AutoFindingSources): AutoFindingInput[] {
  const out: AutoFindingInput[] = [];

  for (const f of (src.conformance?.findings ?? []).slice(0, MAX_PER_SOURCE)) {
    out.push({
      id: `conformance:${f.id}`,
      source: 'conformance',
      severity: f.severity,
      category: f.category,
      title: f.title,
      description: `${f.detail}${f.count > 1 ? ` (${f.count} occurrences)` : ''}${f.proposedRepair ? ` Proposed repair: ${f.proposedRepair}` : ''}`,
      evidence: [{ kind: 'document', id: f.code, label: f.code }],
    });
  }

  for (const v of (src.drc?.violations ?? []).slice(0, MAX_PER_SOURCE)) {
    out.push({
      id: `drc:${v.id}`,
      source: 'drc',
      severity: v.severity,
      category: 'fabrication',
      title: v.message,
      description: [
        v.measuredMm !== undefined ? `Measured ${v.measuredMm.toFixed(3)} mm` : '',
        v.limitMm !== undefined ? `limit ${v.limitMm.toFixed(3)} mm` : '',
        v.layerName ? `layer ${v.layerName}` : '',
      ].filter(Boolean).join(', '),
      evidence: [
        ...(v.netName ? [{ kind: 'net' as const, id: `net/${v.netName}`, label: v.netName }] : []),
        ...v.targetIds.slice(0, 4).map((id) => ({ kind: 'component' as const, id, label: id })),
      ],
    });
  }

  for (const f of (src.emc?.findings ?? []).filter((x) => x.severity !== 'info').slice(0, MAX_PER_SOURCE)) {
    out.push({
      id: `emc:${f.category}:${f.netName}:${f.xMm.toFixed(1)},${f.yMm.toFixed(1)}`,
      source: 'emc',
      severity: f.severity === 'severe' ? 'major' : 'minor',
      category: 'emc',
      title: `EMC ${f.category}: ${f.netName}`,
      description: `${f.evidence}${f.suggestion ? ` ${f.suggestion}` : ''}`,
      evidence: [
        { kind: 'net', id: `net/${f.netName}`, label: f.netName },
        ...(f.layerName ? [{ kind: 'layer' as const, id: f.layerName, label: f.layerName }] : []),
      ],
    });
  }

  if (src.pdn && !src.pdnStale) {
    for (const f of src.pdn.findings.filter((x) => x.severity !== 'info').slice(0, MAX_PER_SOURCE)) {
      out.push({
        id: `pdn:${f.category}:${f.netName}:${f.refDes ?? ''}:${f.xMm.toFixed(1)},${f.yMm.toFixed(1)}`,
        source: 'pdn',
        severity: f.severity === 'severe' ? 'major' : 'minor',
        category: 'electrical',
        title: `PDN ${f.category}: ${f.netName}`,
        description: `${f.evidence}${f.suggestion ? ` ${f.suggestion}` : ''}`,
        evidence: [
          { kind: 'net', id: `net/${f.netName}`, label: f.netName },
          ...(f.refDes ? [{ kind: 'component' as const, id: `cmp/${f.refDes}`, label: f.refDes }] : []),
        ],
      });
    }
  }

  if (src.testcov && !src.testcovStale) {
    for (const f of src.testcov.findings.filter((x) => x.severity !== 'info').slice(0, MAX_PER_SOURCE)) {
      out.push({
        id: `testcov:${f.category}:${f.netName}:${f.refDes ?? ''}:${f.xMm.toFixed(1)},${f.yMm.toFixed(1)}`,
        source: 'testcov',
        severity: f.severity === 'severe' ? 'major' : 'minor',
        category: 'electrical',
        title: `Test coverage ${f.category}: ${f.netName}`,
        description: `${f.evidence}${f.suggestion ? ` ${f.suggestion}` : ''}`,
        evidence: [
          ...(f.netName !== '(board)' ? [{ kind: 'net' as const, id: `net/${f.netName}`, label: f.netName }] : []),
          ...(f.refDes ? [{ kind: 'component' as const, id: `cmp/${f.refDes}`, label: f.refDes }] : []),
        ],
      });
    }
  }

  for (const group of src.modelGroups ?? []) {
    for (const conflict of group.verification.activeConflicts ?? []) {
      out.push({
        id: `verifier:${group.key}:${conflict.code}`,
        source: 'package-verifier',
        severity: conflict.severity,
        category: 'models',
        title: `${group.packageName}: ${conflict.message}`,
        description: `Affects ${group.componentCount} component(s) (${group.refDes.slice(0, 6).join(', ')}). Recommended action: ${conflict.recommendedAction}.`,
        evidence: group.refDes.slice(0, 4).map((ref) => ({ kind: 'component' as const, id: `cmp/${ref}`, label: ref })),
      });
    }
    const unresolved = (group.outcomes.generic ?? 0) + (group.outcomes.placeholder ?? 0) + (group.outcomes.failed ?? 0);
    if (unresolved > 0) {
      out.push({
        id: `models:${group.key}:unresolved`,
        source: 'models',
        severity: (group.outcomes.failed ?? 0) > 0 ? 'major' : 'minor',
        category: 'models',
        title: `${group.packageName}: ${unresolved} component(s) without a resolved 3D model`,
        description: group.details.slice(0, 3).join(' '),
        evidence: group.refDes.slice(0, 4).map((ref) => ({ kind: 'component' as const, id: `cmp/${ref}`, label: ref })),
      });
    }
  }

  for (const check of (src.connectivityChecks ?? []).slice(0, MAX_PER_SOURCE)) {
    out.push({
      id: `connectivity:${check.code}:${check.netId ?? check.componentId ?? check.pinId ?? check.title}`,
      source: 'connectivity',
      severity: check.severity,
      category: 'electrical',
      title: check.title,
      description: `${check.detail} (confidence: ${check.confidence})`,
      evidence: [
        ...(check.netId ? [{ kind: 'net' as const, id: check.netId, label: check.netName ?? check.netId }] : []),
        ...(check.componentId ? [{ kind: 'component' as const, id: check.componentId, label: check.componentId }] : []),
        ...(check.pinId ? [{ kind: 'pin' as const, id: check.pinId, label: check.pinId }] : []),
      ],
    });
  }

  for (const issue of src.stackup?.issues ?? []) {
    out.push({
      id: `stackup:${issue.code}:${issue.layerName ?? ''}`,
      source: 'stackup',
      severity: 'major',
      category: 'fabrication',
      title: `Stackup: ${issue.message}`,
      description: 'Auto-repair was applied on import; verify against the fabrication drawing before release.',
      evidence: issue.layerName ? [{ kind: 'layer', id: issue.layerName, label: issue.layerName }] : [],
    });
  }

  const bom = src.bomRows ?? [];
  const noPart = bom.filter((r) => !r.partNumber.trim());
  if (noPart.length) {
    out.push({
      id: 'bom:missing-part-number',
      source: 'bom',
      severity: 'major',
      category: 'documentation',
      title: `${noPart.length} BOM row(s) missing a part number`,
      description: noPart.slice(0, 12).map((r) => r.refDes).join(', '),
      evidence: noPart.slice(0, 4).map((r) => ({ kind: 'component' as const, id: r.id, label: r.refDes })),
    });
  }
  const dupRef = new Map<string, number>();
  for (const r of bom) dupRef.set(r.refDes, (dupRef.get(r.refDes) ?? 0) + 1);
  const dups = [...dupRef.entries()].filter(([, n]) => n > 1).map(([ref]) => ref);
  if (dups.length) {
    out.push({
      id: 'bom:duplicate-refdes',
      source: 'bom',
      severity: 'critical',
      category: 'documentation',
      title: `Duplicate RefDes in BOM: ${dups.slice(0, 12).join(', ')}`,
      evidence: dups.slice(0, 4).map((ref) => ({ kind: 'component' as const, id: `cmp/${ref}`, label: ref })),
    });
  }

  return out;
}

export function buildEcoChanges(report: BoardDiffReport | null | undefined): EcoChangeInput[] {
  if (!report) return [];
  const out: EcoChangeInput[] = [];
  for (const d of report.bomDeltas) {
    out.push({
      id: `eco:bom:${d.status}:${d.refDes}`,
      type: `component-${d.status}`,
      title: `${d.refDes} ${d.status}${d.detail ? `: ${d.detail}` : ''}`,
      refDes: d.refDes,
      before: [d.revAPart, d.revAPackage].filter(Boolean).join(' / ') || undefined,
      after: [d.revBPart, d.revBPackage].filter(Boolean).join(' / ') || undefined,
      severity: d.status === 'removed' ? 'major' : 'minor',
      evidence: [{ kind: 'component', id: `cmp/${d.refDes}`, label: d.refDes }],
    });
  }
  for (const d of report.netDeltas) {
    out.push({
      id: `eco:net:${d.status}:${d.netName}`,
      type: `net-${d.status}`,
      title: `Net ${d.netName} ${d.status} (+${d.addedPins.length}/-${d.removedPins.length} pins)`,
      netName: d.netName,
      description: [
        d.addedPins.length ? `Added pins: ${d.addedPins.slice(0, 12).join(', ')}` : '',
        d.removedPins.length ? `Removed pins: ${d.removedPins.slice(0, 12).join(', ')}` : '',
      ].filter(Boolean).join('. '),
      severity: d.status === 'removed' ? 'major' : 'minor',
      evidence: [{ kind: 'net', id: `net/${d.netName}`, label: d.netName }],
    });
  }
  for (const d of report.stackupDeltas) {
    out.push({
      id: `eco:stackup:${d.status}:${d.layerName}`,
      type: 'stackup',
      title: `Stackup ${d.layerName} ${d.status}: ${d.detail}`,
      layerName: d.layerName,
      severity: 'major',
      evidence: [{ kind: 'layer', id: d.layerName, label: d.layerName }],
    });
  }
  return out;
}
