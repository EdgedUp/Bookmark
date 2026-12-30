import type { DrcRuleModule, DrcViolationInput } from './types';

export const traceClearanceRule: DrcRuleModule = {
  id: 'trace-clearance',
  label: 'Trace Clearance',
  requiredIndexes: ['copperByLayer'],
  *run(ctx): Iterable<DrcViolationInput> {
    yield* ctx.iterateClearanceViolations('trace-clearance');
  },
};

export const drillClearanceRule: DrcRuleModule = {
  id: 'drill-clearance',
  label: 'Drill Clearance',
  requiredIndexes: ['copperByLayer'],
  *run(ctx): Iterable<DrcViolationInput> {
    yield* ctx.iterateClearanceViolations('drill-clearance');
  },
};
