import type { DrcRuleModule, DrcViolationInput, LocalBox } from './types';

function boxGap(a: LocalBox, b: LocalBox): number {
  const gx = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
  const gy = Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY));
  return Math.hypot(gx, gy);
}

export const componentOverlapRule: DrcRuleModule = {
  id: 'component-overlap',
  label: 'Component Overlap',
  requiredIndexes: ['components'],
  run(ctx): DrcViolationInput[] {
    const { entries, tree } = ctx.getComponentIndex();
    if (!tree) return [];
    const limit = ctx.config.minComponentClearanceMm;
    const out: DrcViolationInput[] = [];
    for (let i = 0; i < entries.length; i++) {
      ctx.checkCancelled(i);
      const a = entries[i];
      const hits = tree.search({
        minX: a.minX - limit,
        minY: a.minY - limit,
        maxX: a.maxX + limit,
        maxY: a.maxY + limit,
      });
      for (const b of hits) {
        if (b.item.refDes <= a.item.refDes) continue;
        if (a.item.side !== b.item.side) continue;
        let gap = Infinity;
        let bestMidX = (a.minX + a.maxX + b.minX + b.maxX) / 4;
        let bestMidY = (a.minY + a.maxY + b.minY + b.maxY) / 4;
        for (const ba of a.item.boxes) {
          for (const bb of b.item.boxes) {
            const g = boxGap(ba, bb);
            if (g < gap) {
              gap = g;
              bestMidX = (Math.max(ba.minX, bb.minX) + Math.min(ba.maxX, bb.maxX)) / 2;
              bestMidY = (Math.max(ba.minY, bb.minY) + Math.min(ba.maxY, bb.maxY)) / 2;
              if (!Number.isFinite(bestMidX)) bestMidX = (ba.minX + ba.maxX + bb.minX + bb.maxX) / 4;
              if (!Number.isFinite(bestMidY)) bestMidY = (ba.minY + ba.maxY + bb.minY + bb.maxY) / 4;
            }
            if (gap === 0) break;
          }
          if (gap === 0) break;
        }
        if (gap < limit - 1e-5) {
          const dist = Math.hypot((a.minX + a.maxX - b.minX - b.maxX) / 2, (a.minY + a.maxY - b.minY - b.maxY) / 2);
          const modeTag = a.item.isCross || b.item.isCross ? 'cross' : 'box';
          out.push({
            rule: 'component-overlap',
            severity: gap === 0 ? 'error' : 'warning',
            message: `Close component courtyards: ${a.item.refDes} ↔ ${b.item.refDes} (gap ${gap.toFixed(2)} mm, centers ${dist.toFixed(2)} mm on ${a.item.side}) [${modeTag}]`,
            measuredMm: gap,
            limitMm: limit,
            xMm: bestMidX,
            yMm: bestMidY,
            targetIds: [a.item.id, b.item.id],
          });
        }
      }
    }
    return out;
  },
};
