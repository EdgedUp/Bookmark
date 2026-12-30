import { pointToPolygonEdgeDist, segmentToSegmentDist, type DrcRuleModule, type DrcViolationInput } from './types';

export const edgeClearanceRule: DrcRuleModule = {
  id: 'edge-clearance',
  label: 'Board Edge',
  requiredIndexes: ['profile'],
  run(ctx): DrcViolationInput[] {
    const { hasProfile, edgeRings } = ctx.getProfile();
    if (!hasProfile) return [];
    const out: DrcViolationInput[] = [];
    const limit = ctx.config.minEdgeClearanceMm;

    const segmentToPolygonEdgeDist = (x1: number, y1: number, x2: number, y2: number): number => {
      let minD = Infinity;
      for (const poly of edgeRings) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const d = segmentToSegmentDist(x1, y1, x2, y2, a.x, a.y, b.x, b.y);
          if (d < minD) minD = d;
          if (minD === 0) return 0;
        }
      }
      return minD;
    };
    const pointToEdgeDist = (x: number, y: number): number => {
      let minD = Infinity;
      for (const poly of edgeRings) {
        const d = pointToPolygonEdgeDist(x, y, poly);
        if (d < minD) minD = d;
      }
      return minD;
    };

    for (let i = 0; i < ctx.geometry.traces.length; i++) {
      ctx.checkCancelled(i);
      const seg = ctx.geometry.traces[i];
      const midX = (seg.x1 + seg.x2) / 2;
      const midY = (seg.y1 + seg.y2) / 2;
      const edgeDist = segmentToPolygonEdgeDist(seg.x1, seg.y1, seg.x2, seg.y2) - seg.widthMm / 2;
      if (edgeDist < limit - 1e-5) {
        out.push({
          rule: 'edge-clearance',
          severity: edgeDist < 0.05 ? 'error' : 'warning',
          message: `Trace edge clearance ${Math.max(0, edgeDist).toFixed(3)} mm on ${seg.layerName} < ${limit.toFixed(3)} mm`,
          measuredMm: Math.max(0, edgeDist),
          limitMm: limit,
          layerName: seg.layerName,
          netName: seg.net || undefined,
          xMm: midX,
          yMm: midY,
          targetIds: seg.net ? [`net/${seg.net}`] : [],
        });
      }
    }
    for (let i = 0; i < ctx.geometry.holes.length; i++) {
      ctx.checkCancelled(i);
      const h = ctx.geometry.holes[i];
      const holeRadius = Math.max(h.diameterMm, h.padDiameterMm ?? 0) / 2;
      const edgeDist = pointToEdgeDist(h.x, h.y) - holeRadius;
      if (edgeDist < limit - 1e-5) {
        out.push({
          rule: 'edge-clearance',
          severity: edgeDist < 0.05 ? 'error' : 'warning',
          message: `Hole ${h.name || 'via'} edge clearance ${Math.max(0, edgeDist).toFixed(3)} mm < ${limit.toFixed(3)} mm`,
          measuredMm: Math.max(0, edgeDist),
          limitMm: limit,
          netName: h.net || undefined,
          xMm: h.x,
          yMm: h.y,
          targetIds: h.net ? [`net/${h.net}`] : [],
        });
      }
    }
    return out;
  },
};
