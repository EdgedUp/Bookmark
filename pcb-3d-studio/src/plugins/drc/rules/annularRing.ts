import { iterateAnnularRings } from '../pourDrc';
import type { DrcRuleModule, DrcViolationInput } from './types';

export const annularRingRule: DrcRuleModule = {
  id: 'annular-ring',
  label: 'Annular Ring',
  requiredIndexes: [],
  *run(ctx): Iterable<DrcViolationInput> {
    let i = 0;
    for (const finding of iterateAnnularRings(ctx.geometry.holes, ctx.config.minAnnularRingMm - 1e-5)) {
      ctx.checkCancelled(i++);
      yield {
        rule: 'annular-ring',
        severity: finding.annularRingMm <= 0 ? 'error' : 'warning',
        message: `Hole ${finding.holeName} annular ring ${finding.annularRingMm.toFixed(3)} mm < ${ctx.config.minAnnularRingMm.toFixed(3)} mm`,
        measuredMm: finding.annularRingMm,
        limitMm: ctx.config.minAnnularRingMm,
        netName: finding.net || undefined,
        xMm: finding.xMm,
        yMm: finding.yMm,
        targetIds: finding.net ? [`net/${finding.net}`] : [],
      };
    }
  },
};
