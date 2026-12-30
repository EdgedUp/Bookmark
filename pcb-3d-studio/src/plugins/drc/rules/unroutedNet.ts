import { isDummyNetName, type DrcRuleModule, type DrcViolationInput } from './types';

export const unroutedNetRule: DrcRuleModule = {
  id: 'unrouted-net',
  label: 'Unrouted Net',
  requiredIndexes: [],
  run(ctx): DrcViolationInput[] {
    if (ctx.geometry.traces.length === 0) return [];
    const out: DrcViolationInput[] = [];
    for (let i = 0; i < ctx.nets.length; i++) {
      ctx.checkCancelled(i);
      const n = ctx.nets[i];
      if (isDummyNetName(n.name)) continue;
      const pinCount = Math.max(n.pinCount, ctx.pinsByNet.get(n.name) ?? 0);
      if (pinCount < 2) continue;
      const hasCopper =
        (ctx.netTraceCounts.get(n.name) ?? 0) > 0 ||
        (ctx.netPolygonCounts.get(n.name) ?? 0) > 0 ||
        (ctx.netPadCounts.get(n.name) ?? 0) > 1;
      if (!hasCopper) {
        out.push({
          rule: 'unrouted-net',
          severity: 'error',
          message: `Multi-pin net "${n.name}" (${pinCount} pins) has no copper trace, pour, or multi-pad geometry`,
          netName: n.name,
          targetIds: [n.id],
        });
      }
    }
    return out;
  },
};
