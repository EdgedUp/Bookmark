/**
 * Shared IPC-2581 unit parsing and millimetre conversion helpers.
 * Pure TypeScript, zero DOM dependencies (safe in workers, Node, and browser).
 */

export type IpcUnit = 'MILLIMETER' | 'INCH' | 'MICRON' | 'MIL' | 'CENTIMETER' | 'METER';

const UNIT_FACTOR_MM: Record<IpcUnit, number> = {
  MILLIMETER: 1,
  INCH: 25.4,
  MIL: 0.0254,
  MICRON: 0.001,
  CENTIMETER: 10,
  METER: 1000,
};

/**
 * Parses an IPC-2581 unit attribute into a canonical `IpcUnit`.
 * Recognises common vendor aliases (`MM`, `IN`, `UM`, `µM`, `MILS`, `MICROMETER`).
 */
export function parseIpcUnit(raw: string | undefined | null, fallback: IpcUnit = 'MILLIMETER'): IpcUnit {
  const trimmed = (raw ?? '').trim();
  const u = trimmed.toUpperCase();
  if (u === 'INCH' || u === 'IN' || u === 'INCHES') return 'INCH';
  if (
    u === 'MICRON' || u === 'MICRONS' ||
    u === 'MICROMETER' ||
    u === 'MICROMETRE' ||
    u === 'UM' ||
    u === 'µM' ||
    u === 'ΜM' ||
    trimmed.toLowerCase() === 'µm'
  ) {
    return 'MICRON';
  }
  if (u === 'MIL' || u === 'MILS' || u === 'THOU' || u === 'THOUS') return 'MIL';
  if (u === 'CM' || u === 'CENTIMETER' || u === 'CENTIMETRE') return 'CENTIMETER';
  if (u === 'M' || u === 'METER' || u === 'METRE') return 'METER';
  if (u === 'MILLIMETER' || u === 'MILLIMETRE' || u === 'MM') return 'MILLIMETER';
  return fallback;
}

/** Multiplier converting a value in `unit` into millimetres. */
export function unitFactorMm(unit: IpcUnit): number {
  return UNIT_FACTOR_MM[unit] ?? 1;
}

/** Converts a numeric value from `unit` to millimetres. */
export function unitToMm(value: number, unit: IpcUnit): number {
  return value * unitFactorMm(unit);
}

/** Converts a millimetre value into `unit`. */
export function mmToUnit(valueMm: number, unit: IpcUnit): number {
  const factor = unitFactorMm(unit);
  return factor === 0 ? valueMm : valueMm / factor;
}

/** Returns the finite numeric value of an attribute string, or `null` if invalid/missing. */
export function parseIpcNumber(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}
