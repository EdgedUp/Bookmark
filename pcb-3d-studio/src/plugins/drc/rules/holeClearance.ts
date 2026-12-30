import type { DrcRuleModule, DrcViolationInput } from './types';

export const holeClearanceRule: DrcRuleModule = {
  id: 'hole-clearance',
  label: 'Hole-to-Hole Wall',
  requiredIndexes: ['holes'],
  run(ctx): DrcViolationInput[] {
    const minHoleToHoleMm = ctx.config.minHoleToHoleMm ?? 0.25;
    if (ctx.geometry.holes.length <= 1 || minHoleToHoleMm <= 0) return [];
    const { entries, tree } = ctx.getHoleIndex();
    if (!tree) return [];
    const out: DrcViolationInput[] = [];
    for (let i = 0; i < entries.length; i++) {
      ctx.checkCancelled(i);
      const a = entries[i];
      const candidates = tree.search({
        minX: a.minX - minHoleToHoleMm,
        minY: a.minY - minHoleToHoleMm,
        maxX: a.maxX + minHoleToHoleMm,
        maxY: a.maxY + minHoleToHoleMm,
      });
      for (const b of candidates) {
        if (b.item.idx <= a.item.idx) continue;
        if (!ctx.spansOverlap(a.item.h, b.item.h)) continue;
        const centerDist = Math.hypot(b.item.h.x - a.item.h.x, b.item.h.y - a.item.h.y);
        const wallGap = centerDist - a.item.r - b.item.r;
        if (wallGap < minHoleToHoleMm - 1e-5) {
          const detail =
            wallGap < 0
              ? `overlap ${Math.abs(wallGap).toFixed(3)} mm`
              : `wall spacing ${wallGap.toFixed(3)} mm`;
          out.push({
            rule: 'hole-clearance',
            severity: wallGap < minHoleToHoleMm * 0.5 ? 'error' : 'warning',
            message: `Hole-to-hole ${detail} between ${a.item.h.name || a.item.h.net || 'drill'} and ${b.item.h.name || b.item.h.net || 'drill'} < ${minHoleToHoleMm.toFixed(3)} mm`,
            measuredMm: Math.max(0, wallGap),
            limitMm: minHoleToHoleMm,
            netName: a.item.h.net || b.item.h.net || undefined,
            xMm: (a.item.h.x + b.item.h.x) / 2,
            yMm: (a.item.h.y + b.item.h.y) / 2,
            targetIds: [
              a.item.h.net ? `net/${a.item.h.net}` : '',
              b.item.h.net ? `net/${b.item.h.net}` : '',
            ].filter(Boolean),
          });
        }
      }
    }
    return out;
  },
};
