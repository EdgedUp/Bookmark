import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { clearDrcIndexCache, createDrcContext } from './rules/context';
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
  type DrcSharedComputationId,
  type DrcSpatialIndexId,
  type DrcViolation,
  type DrcViolationInput,
} from './rules/types';

export {
  clearDrcIndexCache,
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
  DrcSharedComputationId,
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
    sharedTimingsMs: Partial<Record<DrcSharedComputationId, number>>,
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
      sharedTimingsMs,
      violations,
    };
  };

  return { push, finalize };
}

interface DrcRunState {
  ctx: DrcContext;
  acc: ReturnType<typeof createViolationAccumulator>;
  activeRules: DrcRuleModule[];
  ruleTimingsMs: Partial<Record<DrcRuleId, number>>;
  t0: number;
}

function createRunState(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions,
): DrcRunState {
  return {
    ctx: createDrcContext(geometry, bomRows, nets, pins, config, options),
    acc: createViolationAccumulator(config),
    activeRules: selectActiveDrcRules(config),
    ruleTimingsMs: {},
    t0: nowMs(),
  };
}

function emitProgress(
  state: DrcRunState,
  options: DrcCheckOptions,
  phase: DrcProgressEvent['phase'],
  ruleIndex: number,
): void {
  const rule = state.activeRules[ruleIndex];
  options.onProgress?.({
    phase,
    completedRules: phase === 'completed' ? ruleIndex + 1 : ruleIndex,
    totalRules: state.activeRules.length,
    currentRule: rule.id,
    label: rule.label,
    elapsedMs: Number((nowMs() - state.t0).toFixed(2)),
  });
}

function runOneRule(state: DrcRunState, options: DrcCheckOptions, ruleIndex: number): void {
  if (options.isCancelled?.()) throw new DrcCancelledError();
  const rule = state.activeRules[ruleIndex];
  emitProgress(state, options, 'starting', ruleIndex);
  // Index builds and shared computations are timed separately (indexTimingsMs /
  // sharedTimingsMs) so a rule's own timing is not inflated by whichever rule
  // happened to trigger a lazy build or the shared clearance pair scan.
  state.ctx.ensureIndexes(rule.requiredIndexes);
  const sharedBefore = state.ctx.getSharedComputationTimingsMs();
  const r0 = nowMs();
  for (const finding of rule.run(state.ctx)) {
    state.acc.push(finding);
  }
  const sharedAfter = state.ctx.getSharedComputationTimingsMs();
  let sharedDelta = 0;
  for (const [id, ms] of Object.entries(sharedAfter)) {
    sharedDelta += (ms ?? 0) - (sharedBefore[id as DrcSharedComputationId] ?? 0);
  }
  state.ruleTimingsMs[rule.id] = Number(Math.max(0, nowMs() - r0 - sharedDelta).toFixed(2));
  emitProgress(state, options, 'completed', ruleIndex);
}

function finalizeRun(
  state: DrcRunState,
  geometry: IpcBoardGeometry,
  nets: readonly NetSummary[],
): DrcReport {
  const { indexTimingsMs } = state.ctx.getIndexBuildStats();
  return state.acc.finalize(
    geometry,
    nets,
    nowMs() - state.t0,
    state.ruleTimingsMs,
    indexTimingsMs,
    state.ctx.getSharedComputationTimingsMs(),
  );
}

export function runDrcChecks(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions = {},
): DrcReport {
  const state = createRunState(geometry, bomRows, nets, pins, config, options);
  for (let i = 0; i < state.activeRules.length; i++) {
    runOneRule(state, options, i);
  }
  return finalizeRun(state, geometry, nets);
}

/**
 * Yields to the macrotask queue before every rule so progress can paint,
 * worker cancellation messages can land between rules, and a main-thread
 * fallback stays cancellable between rules. A single long rule still runs
 * to completion once started; the worker path is terminated on cancel.
 */
export async function runDrcChecksAsync(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions = {},
): Promise<DrcReport> {
  const state = createRunState(geometry, bomRows, nets, pins, config, options);
  for (let i = 0; i < state.activeRules.length; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    runOneRule(state, options, i);
  }
  return finalizeRun(state, geometry, nets);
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
