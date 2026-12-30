import type { DrcRuleModule, DrcViolationInput } from './types';

export const floatingCopperRule: DrcRuleModule = {
  id: 'floating-copper',
  label: 'Floating Copper',
  requiredIndexes: ['profile'],
  run(ctx): DrcViolationInput[] {
    const out: DrcViolationInput[] = [];
    const { hasProfile, isPointInsideBoard } = ctx.getProfile();
    const traces = ctx.geometry.traces;
    for (let i = 0; i < traces.length; i++) {
      ctx.checkCancelled(i);
      const seg = traces[i];
      if (seg.net) continue;
      const midX = (seg.x1 + seg.x2) / 2;
      const midY = (seg.y1 + seg.y2) / 2;
      if (
        !hasProfile ||
        isPointInsideBoard(seg.x1, seg.y1) ||
        isPointInsideBoard(seg.x2, seg.y2) ||
        isPointInsideBoard(midX, midY)
      ) {
        out.push({
          rule: 'floating-copper',
          severity: 'warning',
          message: `Unassigned copper segment on ${seg.layerName} (${seg.lengthMm.toFixed(2)} mm)`,
          layerName: seg.layerName,
          xMm: midX,
          yMm: midY,
          targetIds: [],
        });
      }
    }
    return out;
  },
};
