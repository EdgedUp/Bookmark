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
 * Single normalized lookup for every recognized unit spelling, keyed by
 * the trimmed, upper-cased spelling. Both {@link parseIpcUnit} and
 * {@link isRecognizedIpcUnit} derive from this map, so the recognized
 * set can never drift from what the parser actually accepts.
 *
 * The micron key is U+039C GREEK CAPITAL LETTER MU + "M": upper-casing
 * folds every micro spelling onto it — "µm" (U+00B5 + m), "µM"
 * (U+00B5 + M), "ΜM" (U+039C + M), and "μm" (U+03BC + m) all normalize
 * to the same key.
 */
const NORMALIZED_UNIT_LOOKUP: ReadonlyMap<string, IpcUnit> = new Map<string, IpcUnit>([
  ...(['INCH', 'INCHES', 'IN'] as const).map((alias) => [alias, 'INCH'] as const),
  ...([
    'MICRON', 'MICRONS',
    'MICROMETER', 'MICROMETERS',
    'MICROMETRE', 'MICROMETRES',
    'UM', '\u039CM',
  ] as const).map((alias) => [alias, 'MICRON'] as const),
  ...(['MIL', 'MILS', 'THOU', 'THOUS'] as const).map((alias) => [alias, 'MIL'] as const),
  ...([
    'CM', 'CENTIMETER', 'CENTIMETERS', 'CENTIMETRE', 'CENTIMETRES',
  ] as const).map((alias) => [alias, 'CENTIMETER'] as const),
  ...(['M', 'METER', 'METERS', 'METRE', 'METRES'] as const).map((alias) => [alias, 'METER'] as const),
  ...([
    'MM', 'MILLIMETER', 'MILLIMETERS', 'MILLIMETRE', 'MILLIMETRES',
  ] as const).map((alias) => [alias, 'MILLIMETER'] as const),
]);

function normalizedUnitKey(raw: string | undefined | null): string {
  return (raw ?? '').trim().toUpperCase();
}

/**
 * Parses an IPC-2581 unit attribute into a canonical `IpcUnit`.
 * Recognises common vendor aliases (`MM`, `IN`, `UM`, `µM`, `MILS`, `MICROMETER`).
 * Unrecognized spellings return `fallback`, which stays distinct from a
 * recognized spelling that happens to equal the fallback unit.
 */
export function parseIpcUnit(raw: string | undefined | null, fallback: IpcUnit = 'MILLIMETER'): IpcUnit {
  return NORMALIZED_UNIT_LOOKUP.get(normalizedUnitKey(raw)) ?? fallback;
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

/** True when `raw` is a unit spelling parseIpcUnit actually recognizes. */
export function isRecognizedIpcUnit(raw: string | undefined | null): boolean {
  return NORMALIZED_UNIT_LOOKUP.has(normalizedUnitKey(raw));
}
