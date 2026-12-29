/**
 * Plane-hop metadata (pure, DOM/Three-free).
 *
 * A pour hop inside a plane-sized pour is distributed copper: there is
 * no single physical path between the entry and exit points, so the
 * overlay draws only entry/exit rings (no chord, no chevrons) and the
 * panels offer an opt-in Peek that reuses the native viewer's own net
 * highlight to show the plane. This module owns the plane-sized
 * thresholds, the lightweight metadata carried on a plane hop, and
 * the shared legend text. It deliberately carries NO polygon
 * coordinates: triangulating a complex plane (thousands of antipad
 * cutouts) in the overlay exploded on real boards, and the native
 * viewer already renders the true pour geometry.
 */

export interface PlaneFillPoint { x: number; y: number }

/** Legend text shared by route/signal/snapshot surfaces. */
export const PLANE_HOP_LEGEND_LABEL =
  'plane hop — distributed copper, no single path (rings only)';

/** Plane-sized threshold: net copper area at least this many mm² … */
export const PLANE_HOP_MIN_AREA_MM2 = 100;
/** … AND the smaller bbox dimension at least this many mm, so a long
 *  narrow pour (large area, ribbon-like) keeps its dashed ribbon. */
export const PLANE_HOP_MIN_BBOX_DIM_MM = 5;

export interface PlaneHopBboxMm {
  minX: number; minY: number; maxX: number; maxY: number;
}

/**
 * Lightweight plane-hop metadata carried on a pour hop / route
 * segment in a plane-sized pour. No coordinates beyond the bbox:
 * safe to structured-clone through the worker postMessage for every
 * hop. Shared by reference across hops in the same pour.
 *
 * `areaMm2`/`bboxMm` describe the whole pour ring (area net of the
 * scoped cutout ring areas), NOT the connected component containing
 * the hop: when a boundary-crossing cutout splits the ring, the
 * component the hop actually traverses can be smaller. That case —
 * any scoped cutout intersecting the pour — sets `estimated: true`;
 * with no intersecting cutouts the figures are exact for the ring.
 * Visual/metadata only: never feeds widthMm/resistance.
 */
export interface PlaneHopMetadata {
  layerName: string;
  netName: string;
  stepInstance?: string;
  areaMm2: number;
  bboxMm: PlaneHopBboxMm;
  /** Whole-pour approximation (see above) rather than exact ring. */
  estimated: boolean;
}

export function ringAreaMm2(ring: readonly PlaneFillPoint[]): number {
  let shoelace = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    shoelace += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
  }
  return Math.abs(shoelace) / 2;
}

export function ringBbox(ring: readonly PlaneFillPoint[]): PlaneHopBboxMm {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pt of ring) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { minX, minY, maxX, maxY };
}

/** Plane-sized = area AND min bbox dimension both clear thresholds. */
export function isPlaneSizedPour(
  areaMm2: number,
  bboxMm: PlaneHopBboxMm,
): boolean {
  const minDim = Math.min(bboxMm.maxX - bboxMm.minX, bboxMm.maxY - bboxMm.minY);
  return areaMm2 >= PLANE_HOP_MIN_AREA_MM2
    && minDim >= PLANE_HOP_MIN_BBOX_DIM_MM;
}

/** True when metadata is present and still clears both thresholds
 *  (defense in depth over producers; narrow pours keep the ribbon). */
export function isPlaneHop(
  meta: PlaneHopMetadata | null | undefined,
): meta is PlaneHopMetadata {
  return Boolean(meta) && isPlaneSizedPour(meta!.areaMm2, meta!.bboxMm);
}

/** Stable identity key for one plane hop (Peek toggle / dedupe of
 *  chips). Two distinct pours with identical layer/net/step/bbox/area
 *  would collide; overlay ring dedupe uses object identity instead. */
export function planeHopKey(meta: PlaneHopMetadata): string {
  const b = meta.bboxMm;
  return [
    meta.layerName, meta.netName, meta.stepInstance ?? '',
    b.minX, b.minY, b.maxX, b.maxY, meta.areaMm2,
  ].join('|');
}

/** Distinct plane hops from a hop/segment list, first-seen order. */
export function distinctPlaneHops(
  items: readonly { planeHop?: PlaneHopMetadata | null }[],
): PlaneHopMetadata[] {
  const seen = new Set<string>();
  const out: PlaneHopMetadata[] = [];
  for (const item of items) {
    const meta = item.planeHop;
    if (!isPlaneHop(meta)) continue;
    const key = planeHopKey(meta);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(meta);
  }
  return out;
}
