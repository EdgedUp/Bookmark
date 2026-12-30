import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { createDrcContext } from './rules/context';
import { DRC_RULES } from './rules';
import {
  DrcCancelledError,
  isDummyNetName,
  nowMs,
  pointInPolygon,
  pointToPolygonEdgeDist,
  pointToSegmentDist,
  segmentToSegmentDist,
  type DrcCheckOptions,
  type DrcContext,
  type DrcPresetId,
  type DrcProgressEvent,
  type DrcReport,
  type DrcRuleConfig,
  type DrcRuleId,
  type DrcRuleModule,
  type DrcSpatialIndexId,
  type DrcViolation,
  type DrcViolationInput,
} from './rules/types';

export {
  createDrcContext,
  DRC_RULES,
  DrcCancelledError,
  isDummyNetName,
  pointInPolygon,
  pointToPolygonEdgeDist,
  pointToSegmentDist,
  segmentToSegmentDist,
};
export type {
  DrcCheckOptions,
  DrcContext,
  DrcPresetId,
  DrcProgressEvent,
  DrcReport,
  DrcRuleConfig,
  DrcRuleId,
  DrcRuleModule,
  DrcSpatialIndexId,
  DrcViolation,
  DrcViolationInput,
};

export const ALL_DRC_RULES: ReadonlyArray<{ id: DrcRuleId; label: string }> = [
  { id: 'annular-ring', label: 'Annular Ring' },
  { id: 'trace-clearance', label: 'Trace Clearance' },
  { id: 'drill-clearance', label: 'Drill Clearance' },
  { id: 'hole-clearance', label: 'Hole-to-Hole Wall' },
  { id: 'thermal-relief', label: 'Thermal Relief' },
  { id: 'edge-clearance', label: 'Board Edge' },
  { id: 'trace-width', label: 'Trace Width' },
  { id: 'component-overlap', label: 'Component Overlap' },
  { id: 'floating-copper', label: 'Floating Copper' },
  { id: 'single-pin-net', label: 'Single-Pin Net' },
  { id: 'unrouted-net', label: 'Unrouted Net' },
];

export const DRC_PRESETS: Readonly<Record<DrcPresetId, { label: string; config: DrcRuleConfig }>> = {
  standard: {
    label: 'Standard (6/6 mil)',
    config: {
      minAnnularRingMm: 0.125,
      minTraceClearanceMm: 0.15,
      minEdgeClearanceMm: 0.3,
      minTraceWidthMm: 0.15,
      minComponentClearanceMm: 0.1,
      minHoleToHoleMm: 0.25,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
  advanced: {
    label: 'HDI / Fine (4/4 mil)',
    config: {
      minAnnularRingMm: 0.08,
      minTraceClearanceMm: 0.1,
      minEdgeClearanceMm: 0.2,
      minTraceWidthMm: 0.1,
      minComponentClearanceMm: 0.05,
      minHoleToHoleMm: 0.2,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
  aerospace: {
    label: 'IPC Class 3 (Aero)',
    config: {
      minAnnularRingMm: 0.15,
      minTraceClearanceMm: 0.2,
      minEdgeClearanceMm: 0.5,
      minTraceWidthMm: 0.18,
      minComponentClearanceMm: 0.25,
      minHoleToHoleMm: 0.35,
      maxViolations: 500,
      maxPerRule: 60,
    },
  },
};

export function selectActiveDrcRules(
  config: Pick<DrcRuleConfig, 'disabledRules' | 'enabledRules'>,
  rules: readonly DrcRuleModule[] = DRC_RULES,
): DrcRuleModule[] {
  const disabledSet = new Set<DrcRuleId>(config.disabledRules ?? []);
  const enabledSet = config.enabledRules ? new Set<DrcRuleId>(config.enabledRules) : null;
  return rules.filter((rule) => (enabledSet ? enabledSet.has(rule.id) : true) && !disabledSet.has(rule.id));
}

function createViolationAccumulator(config: DrcRuleConfig) {
  const errorViolations: DrcViolation[] = [];
  const warningViolations: DrcViolation[] = [];
  const perRuleStored = new Map<DrcRuleId, number>();
  const maxPerRule = config.maxPerRule ?? 60;
  let truncated = false;
  let errorCount = 0;
  let warningCount = 0;
  let nextId = 1;

  const push = (v: DrcViolationInput) => {
    const id = `drc-${nextId++}`;
    const storedForRule = perRuleStored.get(v.rule) ?? 0;
    if (v.severity === 'error') {
      errorCount++;
      if (storedForRule < maxPerRule && errorViolations.length < config.maxViolations) {
        errorViolations.push({ ...v, id });
        perRuleStored.set(v.rule, storedForRule + 1);
      } else {
        truncated = true;
      }
    } else {
      warningCount++;
      if (storedForRule < maxPerRule && warningViolations.length < config.maxViolations) {
        warningViolations.push({ ...v, id });
        perRuleStored.set(v.rule, storedForRule + 1);
      } else {
        truncated = true;
      }
    }
  };

  const finalize = (
    geometry: IpcBoardGeometry,
    nets: readonly NetSummary[],
    elapsedMs: number,
    ruleTimingsMs: Partial<Record<DrcRuleId, number>>,
    indexTimingsMs: Partial<Record<DrcSpatialIndexId, number>>,
  ): DrcReport => {
    const violations = [
      ...errorViolations,
      ...warningViolations.slice(0, Math.max(0, config.maxViolations - errorViolations.length)),
    ];
    return {
      checkedTraces: geometry.traces.length,
      checkedHoles: geometry.holes.length,
      checkedComponents: geometry.components.length,
      checkedNets: nets.length,
      errorCount,
      warningCount,
      truncated: truncated || errorViolations.length + warningViolations.length > config.maxViolations,
      elapsedMs: Number(elapsedMs.toFixed(2)),
      ruleTimingsMs,
      indexTimingsMs,
      violations,
    };
  };

  return { push, finalize };
}

export function runDrcChecks(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions = {},
): DrcReport {
  const t0 = nowMs();
  const activeRules = selectActiveDrcRules(config);
  const ctx = createDrcContext(geometry, bomRows, nets, pins, config, options);
  const acc = createViolationAccumulator(config);
  const ruleTimingsMs: Partial<Record<DrcRuleId, number>> = {};

  for (let i = 0; i < activeRules.length; i++) {
    if (options.isCancelled?.()) throw new DrcCancelledError();
    const rule = activeRules[i];
    const r0 = nowMs();
    const findings = rule.run(ctx);
    for (let j = 0; j < findings.length; j++) {
      acc.push(findings[j]);
    }
    const elapsedRule = Number((nowMs() - r0).toFixed(2));
    ruleTimingsMs[rule.id] = elapsedRule;
    options.onProgress?.({
      completedRules: i + 1,
      totalRules: activeRules.length,
      currentRule: rule.id,
      label: rule.label,
      elapsedMs: Number((nowMs() - t0).toFixed(2)),
    });
  }

  const { indexTimingsMs } = ctx.getIndexBuildStats();
  return acc.finalize(geometry, nets, nowMs() - t0, ruleTimingsMs, indexTimingsMs);
}

/**
 * Yields to the macrotask queue between rules so worker cancellation messages
 * can interrupt long DRC runs cleanly while posting per-rule progress updates.
 */
export async function runDrcChecksAsync(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions = {},
): Promise<DrcReport> {
  const t0 = nowMs();
  const activeRules = selectActiveDrcRules(config);
  const ctx = createDrcContext(geometry, bomRows, nets, pins, config, options);
  const acc = createViolationAccumulator(config);
  const ruleTimingsMs: Partial<Record<DrcRuleId, number>> = {};

  for (let i = 0; i < activeRules.length; i++) {
    if (options.isCancelled?.()) throw new DrcCancelledError();
    const rule = activeRules[i];
    const r0 = nowMs();
    const findings = rule.run(ctx);
    for (let j = 0; j < findings.length; j++) {
      acc.push(findings[j]);
    }
    ruleTimingsMs[rule.id] = Number((nowMs() - r0).toFixed(2));
    options.onProgress?.({
      completedRules: i + 1,
      totalRules: activeRules.length,
      currentRule: rule.id,
      label: rule.label,
      elapsedMs: Number((nowMs() - t0).toFixed(2)),
    });
    if (i + 1 < activeRules.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  const { indexTimingsMs } = ctx.getIndexBuildStats();
  return acc.finalize(geometry, nets, nowMs() - t0, ruleTimingsMs, indexTimingsMs);
}

export function serializeDrcReportCsv(report: DrcReport): string {
  const headers = [
    'ID',
    'Rule',
    'Severity',
    'Message',
    'Measured (mm)',
    'Limit (mm)',
    'Layer',
    'Net',
    'X (mm)',
    'Y (mm)',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const v of report.violations) {
    lines.push(
      [
        v.id,
        v.rule,
        v.severity.toUpperCase(),
        v.message,
        v.measuredMm !== undefined ? v.measuredMm.toFixed(4) : '',
        v.limitMm !== undefined ? v.limitMm.toFixed(4) : '',
        v.layerName ?? '',
        v.netName ?? '',
        v.xMm !== undefined ? v.xMm.toFixed(3) : '',
        v.yMm !== undefined ? v.yMm.toFixed(3) : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
