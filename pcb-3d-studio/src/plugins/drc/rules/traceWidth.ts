import type { DrcRuleModule, DrcViolationInput } from './types';

export const traceWidthRule: DrcRuleModule = {
  id: 'trace-width',
  label: 'Trace Width',
  requiredIndexes: [],
  run(ctx): DrcViolationInput[] {
    const out: DrcViolationInput[] = [];
    const traces = ctx.geometry.traces;
    const limit = ctx.config.minTraceWidthMm;
    for (let i = 0; i < traces.length; i++) {
      ctx.checkCancelled(i);
      const seg = traces[i];
      if (seg.widthMm < limit - 1e-5) {
        out.push({
          rule: 'trace-width',
          severity: 'warning',
          message: `Trace width ${seg.widthMm.toFixed(3)} mm on ${seg.layerName} < ${limit.toFixed(3)} mm`,
          measuredMm: seg.widthMm,
          limitMm: limit,
          layerName: seg.layerName,
          netName: seg.net || undefined,
          xMm: (seg.x1 + seg.x2) / 2,
          yMm: (seg.y1 + seg.y2) / 2,
          targetIds: seg.net ? [`net/${seg.net}`] : [],
        });
      }
    }
    return out;
  },
};
