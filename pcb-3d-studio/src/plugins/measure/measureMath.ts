import { type GeometryBox, gltfToBoardMm, mmToMils } from '../../core/geometryIndex';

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
}

export type MeasureUnit = 'mm' | 'mils';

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
