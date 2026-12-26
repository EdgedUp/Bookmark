import { type GeometryBox, type GeometryIndex, gltfToBoardMm, mmToMils } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, PinSummary } from '../../core/pluginTypes';
import {
  boxToBoxDist3d,
  boxToBoxDistXy,
  SpatialIndex,
  type SpatialEntry,
} from '../../core/spatialIndex';

export interface MeasurementResult {
  id: string;
  label: string;
  fromId: string;
  toId: string;
  fromCenterMm: [number, number, number];
  toCenterMm: [number, number, number];
  dxMm: number;
  dyMm: number;
  dzMm: number;
  euclideanMm: number;
  xyDistanceMm: number;
  clearance3dMm: number;
  clearanceXyMm: number;
  clearanceZMm: number;
}

export type MeasureUnit = 'mm' | 'mils';
export type SnapKind = 'all' | 'component' | 'pin' | 'via';

export interface SnapFeature {
  id: string;
  kind: Exclude<SnapKind, 'all'>;
  label: string;
  boxMm: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  rawBox: GeometryBox;
}

export interface NearestClearanceEntry {
  feature: SnapFeature;
  clearanceXyMm: number;
  clearance3dMm: number;
  clearanceZMm: number;
  centerDistMm: number;
  belowThreshold: boolean;
}

function boxToBoardMmBounds(box: GeometryBox): {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
} {
  const a = gltfToBoardMm(box.min);
  const b = gltfToBoardMm(box.max);
  const min: [number, number, number] = [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.min(a[2], b[2]),
  ];
  const max: [number, number, number] = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.max(a[2], b[2]),
  ];
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  };
}

function axisGap(minA: number, maxA: number, minB: number, maxB: number): number {
  if (maxA < minB) return minB - maxA;
  if (maxB < minA) return minA - maxB;
  return 0;
}

export function computeMeasurement(
  fromId: string,
  toId: string,
  fromBox: GeometryBox,
  toBox: GeometryBox,
  id = `m-${Date.now()}`,
  label?: string,
): MeasurementResult {
  const a = boxToBoardMmBounds(fromBox);
  const b = boxToBoardMmBounds(toBox);
  const dxMm = b.center[0] - a.center[0];
  const dyMm = b.center[1] - a.center[1];
  const dzMm = b.center[2] - a.center[2];
  const euclideanMm = Math.hypot(dxMm, dyMm, dzMm);
  const xyDistanceMm = Math.hypot(dxMm, dyMm);

  const gx = axisGap(a.min[0], a.max[0], b.min[0], b.max[0]);
  const gy = axisGap(a.min[1], a.max[1], b.min[1], b.max[1]);
  const gz = axisGap(a.min[2], a.max[2], b.min[2], b.max[2]);
  const clearance3dMm = Math.hypot(gx, gy, gz);
  const clearanceXyMm = Math.hypot(gx, gy);

  return {
    id,
    label: label || `${fromId.replace(/^(cmp|pin|feat)\//, '')} → ${toId.replace(/^(cmp|pin|feat)\//, '')}`,
    fromId,
    toId,
    fromCenterMm: a.center,
    toCenterMm: b.center,
    dxMm,
    dyMm,
    dzMm,
    euclideanMm,
    xyDistanceMm,
    clearance3dMm,
    clearanceXyMm,
    clearanceZMm: gz,
  };
}

export function formatDistance(mm: number, unit: MeasureUnit, decimals?: number): string {
  if (unit === 'mils') {
    const d = decimals ?? 2;
    return `${mmToMils(mm).toFixed(d)} mil`;
  }
  const d = decimals ?? 3;
  return `${mm.toFixed(d)} mm`;
}

export function buildSnapIndex(
  bomRows: readonly BomRow[],
  pins: readonly PinSummary[],
  geometryIndex: GeometryIndex | null,
  ipcGeometry: IpcBoardGeometry | null,
  liveBoundsFn?: (id: string) => GeometryBox | null,
  boardZBoundsMm: [number, number] = [-0.8, 0.8],
): SpatialIndex<SnapFeature> {
  const entries: SpatialEntry<SnapFeature>[] = [];

  const getBox = (id: string): GeometryBox | null =>
    liveBoundsFn?.(id) ?? geometryIndex?.getBox(id) ?? null;

  for (const row of bomRows) {
    const box = getBox(row.id);
    if (!box) continue;
    const b = boxToBoardMmBounds(box);
    entries.push({
      minX: b.min[0],
      minY: b.min[1],
      maxX: b.max[0],
      maxY: b.max[1],
      item: {
        id: row.id,
        kind: 'component',
        label: row.refDes,
        boxMm: { minX: b.min[0], minY: b.min[1], maxX: b.max[0], maxY: b.max[1], minZ: b.min[2], maxZ: b.max[2] },
        rawBox: box,
      },
    });
  }

  for (const pin of pins) {
    const box = getBox(pin.id);
    if (!box) continue;
    const b = boxToBoardMmBounds(box);
    entries.push({
      minX: b.min[0],
      minY: b.min[1],
      maxX: b.max[0],
      maxY: b.max[1],
      item: {
        id: pin.id,
        kind: 'pin',
        label: `${pin.refDes}.${pin.number}`,
        boxMm: { minX: b.min[0], minY: b.min[1], maxX: b.max[0], maxY: b.max[1], minZ: b.min[2], maxZ: b.max[2] },
        rawBox: box,
      },
    });
  }

  const [zMinMm, zMaxMm] = boardZBoundsMm;
  if (ipcGeometry) {
    for (let i = 0; i < ipcGeometry.holes.length; i++) {
      const h = ipcGeometry.holes[i];
      const r = (h.padDiameterMm ?? h.diameterMm) / 2;
      const cxM = h.x / 1000;
      const czM = -h.y / 1000;
      const rM = r / 1000;
      entries.push({
        minX: h.x - r,
        minY: h.y - r,
        maxX: h.x + r,
        maxY: h.y + r,
        item: {
          id: `via/${i}:${h.name || 'unnamed'}`,
          kind: 'via',
          label: h.name || `Via ${i + 1}`,
          boxMm: { minX: h.x - r, minY: h.y - r, maxX: h.x + r, maxY: h.y + r, minZ: zMinMm, maxZ: zMaxMm },
          rawBox: {
            min: [cxM - rM, zMinMm / 1000, czM - rM],
            max: [cxM + rM, zMaxMm / 1000, czM + rM],
            center: [cxM, (zMinMm + zMaxMm) / 2000, czM],
          },
        },
      });
    }
  }

  return SpatialIndex.bulkLoad(entries);
}

export function findNearestClearances(
  targetId: string,
  targetBox: GeometryBox,
  index: SpatialIndex<SnapFeature>,
  snapFilter: SnapKind = 'all',
  limit = 5,
  thresholdMm = 0.2,
): NearestClearanceEntry[] {
  const b = boxToBoardMmBounds(targetBox);
  const targetMmBox = {
    minX: b.min[0],
    minY: b.min[1],
    maxX: b.max[0],
    maxY: b.max[1],
    minZ: b.min[2],
    maxZ: b.max[2],
  };
  const cx = b.center[0];
  const cy = b.center[1];
  const candidates = index.kNearest(
    cx,
    cy,
    Math.max(limit * 4, 24),
    (entry) => {
      if (entry.item.id === targetId) return false;
      if (snapFilter !== 'all' && entry.item.kind !== snapFilter) return false;
      // Avoid matching child pins of the same component when inspecting a component
      if (targetId.startsWith('cmp/') && entry.item.kind === 'pin') {
        const ref = targetId.slice(4);
        if (entry.item.label.startsWith(`${ref}.`)) return false;
      }
      // Avoid matching parent component when inspecting one of its pins
      if (targetId.startsWith('pin/') && entry.item.kind === 'component') {
        const ref = targetId.slice(4).split('.')[0];
        if (ref && entry.item.id === `cmp/${ref}`) return false;
      }
      return true;
    },
  );

  const out: NearestClearanceEntry[] = candidates.map(({ entry }) => {
    const f = entry.item;
    const clearanceXyMm = boxToBoxDistXy(targetMmBox, f.boxMm);
    const clearance3dMm = boxToBoxDist3d(targetMmBox, f.boxMm);
    const clearanceZMm = axisGap(targetMmBox.minZ, targetMmBox.maxZ, f.boxMm.minZ, f.boxMm.maxZ);
    const fcx = (f.boxMm.minX + f.boxMm.maxX) / 2;
    const fcy = (f.boxMm.minY + f.boxMm.maxY) / 2;
    const fcz = (f.boxMm.minZ + f.boxMm.maxZ) / 2;
    const centerDistMm = Math.hypot(fcx - cx, fcy - cy, fcz - b.center[2]);
    return {
      feature: f,
      clearanceXyMm,
      clearance3dMm,
      clearanceZMm,
      centerDistMm,
      belowThreshold: clearanceXyMm < thresholdMm && clearanceZMm <= thresholdMm,
    };
  });

  out.sort((a, bItem) => a.clearanceXyMm - bItem.clearanceXyMm || a.centerDistMm - bItem.centerDistMm);
  return out.slice(0, limit);
}

export interface NetClearanceResult {
  netA: string;
  netB: string;
  minXyMm: number;
  min3dMm: number;
  fromPin: string;
  toPin: string;
  fromPinId: string;
  toPinId: string;
}

/**
 * Computes minimum XY and 3D pin-to-pin clearance between two named nets
 * using `GeometryIndex` pin/feature bounding boxes.
 */
export function computeMinNetClearanceMm(
  geometryIndex: GeometryIndex | null,
  pins: readonly PinSummary[],
  netA: string,
  netB: string,
): NetClearanceResult | null {
  if (!geometryIndex || !netA || !netB || netA === netB) return null;
  const keyA = netA.trim().toLowerCase();
  const keyB = netB.trim().toLowerCase();
  const boxesA: Array<{ id: string; label: string; box: SnapFeature['boxMm'] }> = [];
  const boxesB: Array<{ id: string; label: string; box: SnapFeature['boxMm'] }> = [];

  for (const p of pins) {
    const netLower = (p.netName ?? '').trim().toLowerCase();
    if (netLower !== keyA && netLower !== keyB) continue;
    const raw = geometryIndex.getBox(p.id);
    if (!raw) continue;
    const mm = boxToBoardMmBounds(raw);
    const box = {
      minX: mm.min[0],
      minY: mm.min[1],
      maxX: mm.max[0],
      maxY: mm.max[1],
      minZ: mm.min[2],
      maxZ: mm.max[2],
    };
    const label = `${p.refDes}.${p.number}`;
    if (netLower === keyA) boxesA.push({ id: p.id, label, box });
    else boxesB.push({ id: p.id, label, box });
  }
  if (boxesA.length === 0 || boxesB.length === 0) return null;

  let best: NetClearanceResult | null = null;
  for (const a of boxesA) {
    for (const b of boxesB) {
      const xy = boxToBoxDistXy(a.box, b.box);
      const d3 = boxToBoxDist3d(a.box, b.box);
      if (!best || xy < best.minXyMm || (xy === best.minXyMm && d3 < best.min3dMm)) {
        best = {
          netA,
          netB,
          minXyMm: xy,
          min3dMm: d3,
          fromPin: a.label,
          toPin: b.label,
          fromPinId: a.id,
          toPinId: b.id,
        };
      }
    }
  }
  return best;
}
