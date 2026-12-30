import type { DrcRuleModule } from './types';

export const traceClearanceRule: DrcRuleModule = {
  id: 'trace-clearance',
  label: 'Trace Clearance',
  requiredIndexes: ['copperByLayer'],
  run(ctx) {
    return ctx.getClearanceViolations().filter((v) => v.rule === 'trace-clearance');
  },
};

export const drillClearanceRule: DrcRuleModule = {
  id: 'drill-clearance',
  label: 'Drill Clearance',
  requiredIndexes: ['copperByLayer'],
  run(ctx) {
    return ctx.getClearanceViolations().filter((v) => v.rule === 'drill-clearance');
  },
};
