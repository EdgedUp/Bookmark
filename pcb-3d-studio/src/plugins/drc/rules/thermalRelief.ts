import { pointInPolygon, type DrcRuleModule, type DrcViolationInput } from './types';

export const thermalReliefRule: DrcRuleModule = {
  id: 'thermal-relief',
  label: 'Thermal Relief',
  requiredIndexes: ['holes', 'planeSolids'],
  run(ctx): DrcViolationInput[] {
    if (!ctx.geometry.polygons?.length || ctx.geometry.pads.length === 0 || ctx.geometry.holes.length < 3) {
      return [];
    }
    const planeSolidsByLayer = ctx.getPlaneSolidsByLayer();
    if (planeSolidsByLayer.size === 0) return [];
    const { tree: foreignHoleIndex } = ctx.getHoleIndex();
    if (!foreignHoleIndex) return [];

    const out: DrcViolationInput[] = [];
    for (let i = 0; i < ctx.geometry.pads.length; i++) {
      ctx.checkCancelled(i);
      const pad = ctx.geometry.pads[i];
      if (!pad.net || !pad.componentRef) continue;
      const planes = planeSolidsByLayer.get(pad.layerName);
      if (!planes?.length) continue;
      const matchPlane = planes.find(
        (pl) =>
          pl.net === pad.net &&
          pad.x >= pl.minX &&
          pad.x <= pl.maxX &&
          pad.y >= pl.minY &&
          pad.y <= pl.maxY &&
          pointInPolygon(pad.x, pad.y, pl.points),
      );
      if (!matchPlane) continue;
      const radius = Math.max(1.0, pad.diameterMm * 1.5);
      const nearby = foreignHoleIndex.search({
        minX: pad.x - radius,
        minY: pad.y - radius,
        maxX: pad.x + radius,
        maxY: pad.y + radius,
      });
      let foreignCount = 0;
      for (const n of nearby) {
        if (n.item.h.net === pad.net) continue;
        if (!ctx.holeIntersectsLayer(n.item.h, pad.layerName)) continue;
        if (Math.hypot(n.item.h.x - pad.x, n.item.h.y - pad.y) <= radius) foreignCount++;
      }
      if (foreignCount >= 3) {
        out.push({
          rule: 'thermal-relief',
          severity: 'warning',
          message: `Potential starved thermal relief on ${pad.componentRef} (${pad.net}) on ${pad.layerName}: ${foreignCount} foreign drills within ${radius.toFixed(2)} mm`,
          measuredMm: radius,
          layerName: pad.layerName,
          netName: pad.net,
          xMm: pad.x,
          yMm: pad.y,
          targetIds: [`net/${pad.net}`, `cmp/${pad.componentRef}`],
        });
      }
    }
    return out;
  },
};
