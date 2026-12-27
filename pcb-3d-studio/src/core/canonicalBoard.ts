/**
 * Canonical Board Model builder with explicit provenance on every fabricated
 * default, stackup-sequence-ordered layers, typed via plating/span, and
 * polygon-with-holes regions.
 */
import type { IpcBoardGeometry, IpcHoleFeature } from './ipcGeometryParser';
import type { IpcStackupData } from './ipcStackupParser';
import type { PolygonWithHoles } from './geometry/predicates';

export type ValueProvenance = 'measured' | 'derived' | 'default';

export interface CanonicalLayer {
  id: string;
  name: string;
  sequence: number;
  layerFunction: string;
  side: string;
  thicknessMm: number;
  zMm: number;
  provenance: ValueProvenance;
}

export interface CanonicalVia {
  id: string;
  name: string;
  net: string;
  xMm: number;
  yMm: number;
  diameterMm: number;
  padDiameterMm: number | null;
  plating: 'NPTH' | 'PTH' | 'unknown';
  fromLayer: string | null;
  toLayer: string | null;
  spanKind: 'through' | 'partial' | 'unknown';
}

export interface CanonicalPour {
  id: string;
  layerName: string;
  net: string;
  shape: PolygonWithHoles;
}

export interface CanonicalBoardModel {
  layers: CanonicalLayer[];
  vias: CanonicalVia[];
  pours: CanonicalPour[];
  totalThicknessMm: number;
  thicknessProvenance: ValueProvenance;
}

function classifyPlating(platingStatus: string): 'NPTH' | 'PTH' | 'unknown' {
  const s = (platingStatus ?? '').trim().toUpperCase();
  if (!s) return 'unknown';
  if (/NON[-_ ]?PLATED|NPTH/.test(s)) return 'NPTH';
  if (s === 'VIA' || s === 'PTH' || s === 'PLATED' || s.includes('PLATED')) return 'PTH';
  return 'unknown';
}

function classifySpan(
  h: IpcHoleFeature,
  topName: string | null,
  botName: string | null,
): 'through' | 'partial' | 'unknown' {
  if (!h.fromLayer || !h.toLayer) return 'unknown';
  if (topName && botName) {
    const f = h.fromLayer.toLowerCase();
    const t = h.toLayer.toLowerCase();
    const top = topName.toLowerCase();
    const bot = botName.toLowerCase();
    return (f === top && t === bot) || (f === bot && t === top) ? 'through' : 'partial';
  }
  return 'unknown';
}

export function buildCanonicalBoardModel(
  geometry: IpcBoardGeometry,
  stackup: IpcStackupData | null,
): CanonicalBoardModel {
  const rawLayers = (stackup?.orderedLayers ?? []).slice();
  const sortedLayers = rawLayers.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));

  let zCursor = 0;
  const layers: CanonicalLayer[] = sortedLayers.map((l, idx) => {
    const hasThickness = typeof l.thicknessMm === 'number' && Number.isFinite(l.thicknessMm) && l.thicknessMm > 0;
    const thicknessMm = hasThickness ? l.thicknessMm! : 0;
    const zMm = zCursor;
    zCursor += thicknessMm;
    return {
      id: `layer:${l.layerName}`,
      name: l.layerName,
      sequence: l.sequence ?? idx + 1,
      layerFunction: l.materialType ?? '',
      side: '',
      thicknessMm,
      zMm,
      provenance: hasThickness ? 'measured' : 'default',
    };
  });

  const copperLayers = layers.filter((l) => /copper|conductor|plane|mixed|signal/i.test(l.layerFunction));
  const topName = copperLayers[0]?.name ?? layers[0]?.name ?? null;
  const botName = copperLayers[copperLayers.length - 1]?.name ?? layers[layers.length - 1]?.name ?? null;

  const vias: CanonicalVia[] = geometry.holes.map((h, i) => ({
    id: `via:${h.name || i}:${h.x.toFixed(3)}:${h.y.toFixed(3)}`,
    name: h.name || `Hole ${i + 1}`,
    net: (h.net ?? '').trim(),
    xMm: h.x,
    yMm: h.y,
    diameterMm: h.diameterMm,
    padDiameterMm: h.padDiameterMm,
    plating: classifyPlating(h.platingStatus),
    fromLayer: h.fromLayer ?? null,
    toLayer: h.toLayer ?? null,
    spanKind: classifySpan(h, topName, botName),
  }));

  const pours: CanonicalPour[] = [];
  const holesByLayerNet = new Map<string, Array<Array<{ x: number; y: number }>>>();
  for (const poly of geometry.polygons ?? []) {
    if (!poly.isHole) continue;
    const key = `${poly.layerName}::${poly.net}`;
    const list = holesByLayerNet.get(key) ?? [];
    list.push(poly.points);
    holesByLayerNet.set(key, list);
  }
  let pourIdx = 0;
  for (const poly of geometry.polygons ?? []) {
    if (poly.isHole) continue;
    const key = `${poly.layerName}::${poly.net}`;
    const holes = holesByLayerNet.get(key);
    pours.push({
      id: `pour:${poly.layerName}:${poly.net || 'unnamed'}:${pourIdx++}`,
      layerName: poly.layerName,
      net: poly.net,
      shape: holes && holes.length > 0 ? { outer: poly.points, holes } : { outer: poly.points },
    });
  }

  const measuredTotal = stackup?.overallThicknessMm ?? 0;
  const totalThicknessMm = measuredTotal > 0 ? measuredTotal : zCursor > 0 ? zCursor : 1.6;
  const thicknessProvenance: ValueProvenance = measuredTotal > 0 ? 'measured' : zCursor > 0 ? 'derived' : 'default';

  return {
    layers,
    vias,
    pours,
    totalThicknessMm,
    thicknessProvenance,
  };
}
