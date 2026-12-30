import { isDummyNetName, type DrcRuleModule, type DrcViolationInput } from './types';

export const singlePinNetRule: DrcRuleModule = {
  id: 'single-pin-net',
  label: 'Single-Pin Net',
  requiredIndexes: [],
  run(ctx): DrcViolationInput[] {
    const out: DrcViolationInput[] = [];
    for (let i = 0; i < ctx.nets.length; i++) {
      ctx.checkCancelled(i);
      const n = ctx.nets[i];
      if (isDummyNetName(n.name)) continue;
      const pinCount = Math.max(n.pinCount, ctx.pinsByNet.get(n.name) ?? 0);
      if (pinCount === 1) {
        out.push({
          rule: 'single-pin-net',
          severity: 'warning',
          message: `Single-pin net "${n.name}" (possible unconnected / floating pin)`,
          netName: n.name,
          targetIds: [n.id],
        });
      }
    }
    return out;
  },
};
