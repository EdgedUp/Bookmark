/**
 * Exact annular-ring and polygon-with-holes clearance checks backed by
 * `core/geometry/predicates.ts`.
 */
import type { IpcHoleFeature } from '../../core/ipcGeometryParser';
import {
  computeAnnularRingMm,
  pointInPolygonWithHoles,
  pointToPolygonBoundaryDistance,
  type PolygonWithHoles,
} from '../../core/geometry/predicates';

export interface AnnularRingFinding {
  holeName: string;
  net: string;
  xMm: number;
  yMm: number;
  padDiameterMm: number;
  drillDiameterMm: number;
  annularRingMm: number;
}

export function* iterateAnnularRings(
  holes: readonly IpcHoleFeature[],
  minAnnularRingMm = 0.125,
): Iterable<AnnularRingFinding> {
  for (const h of holes) {
    if (/non[-_ ]?plated|npth/i.test(h.platingStatus ?? '')) continue;
    if (h.padDiameterMm === null || h.padDiameterMm <= 0 || h.diameterMm <= 0) continue;
    const ring = computeAnnularRingMm(h.padDiameterMm, h.diameterMm);
    if (ring < minAnnularRingMm) {
      yield {
        holeName: h.name || 'Unnamed',
        net: h.net || '',
        xMm: h.x,
        yMm: h.y,
        padDiameterMm: h.padDiameterMm,
        drillDiameterMm: h.diameterMm,
        annularRingMm: Number(ring.toFixed(4)),
      };
    }
  }
}

export function checkAnnularRings(
  holes: readonly IpcHoleFeature[],
  minAnnularRingMm = 0.125,
): AnnularRingFinding[] {
  return [...iterateAnnularRings(holes, minAnnularRingMm)];
}

/**
 * Returns signed clearance of a point/via radius to a copper pour with holes:
 * positive if inside copper safely, negative if violating hole/edge clearance.
 */
export function evaluatePointPourClearance(
  xMm: number,
  yMm: number,
  radiusMm: number,
  pour: PolygonWithHoles,
): { insideCopper: boolean; zone: 'inside-copper' | 'outside-or-hole'; boundaryDistMm: number; clearanceMm: number } {
  const insideCopper = pointInPolygonWithHoles(xMm, yMm, pour);
  const boundaryDistMm = pointToPolygonBoundaryDistance(xMm, yMm, pour);
  return {
    insideCopper,
    zone: insideCopper ? 'inside-copper' : 'outside-or-hole',
    boundaryDistMm,
    // Positive when separated from edge/hole boundary; negative when overlapping copper/edge.
    clearanceMm: boundaryDistMm - radiusMm,
  };
}
