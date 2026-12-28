/**
 * Single source of truth for IPC-2581 `layerFunction` classification.
 *
 * The stackup sanitizer and the geometry parser must agree on which
 * layers are copper and which are dielectric; when they disagreed,
 * POWER layers counted as conductors in geometry but not in the
 * sanitizer, GROUND layers were dropped by both, and unrecognized
 * rigid-flex dielectric functions (DIELCOVERLAY / DIELBASE /
 * DIELADHESIVE) made the sanitizer synthesize fake FR-4 layers over
 * real flex dielectric.
 *
 * Classification is exact after normalization (case / separators),
 * never substring: SIGNAL_KEEPOUT is not a conductor just because it
 * contains "SIGNAL".
 */

export type LayerFunctionClass = 'copper' | 'dielectric' | 'other';

/** Canonical copper functions boardui / the converter understand. */
const CANONICAL_COPPER = new Set(['CONDUCTOR', 'SIGNAL', 'PLANE', 'MIXED']);
/** Vendor copper functions that mean a copper plane. */
const VENDOR_COPPER = new Set(['POWER', 'GROUND', 'POWERPLANE', 'GROUNDPLANE', 'GND']);
/** Canonical dielectric functions boardui / the converter understand. */
const CANONICAL_DIELECTRIC = new Set(['DIELPREG', 'DIELCORE']);
/**
 * Vendor dielectric functions beyond the DIEL* family (any function
 * starting with DIEL is dielectric: DIELCOVERLAY, DIELBASE,
 * DIELADHESIVE, DIELBONDPLY, and future rigid-flex variants).
 */
const VENDOR_DIELECTRIC = new Set([
  'DIELECTRIC',
  'PREPREG',
  'CORE',
  'SUBSTRATE',
  'LAMINATE',
  'COVERLAY',
  'ADHESIVE',
  'BONDPLY',
]);
/**
 * Known non-dielectric, non-copper functions. A stackup entry with one
 * of these (mask / silk / paste / mechanical) never blocks omitted-
 * dielectric synthesis; an entry with an unknown function might be
 * dielectric the exporter named differently, so synthesis must not
 * fabricate layers over it.
 */
const KNOWN_NON_DIELECTRIC = new Set([
  'SOLDERMASK',
  'SILKSCREEN',
  'SOLDERPASTE',
  'PASTEMASK',
  'GLUE',
  'COURTYARD',
  'ASSEMBLY',
  'DOCUMENT',
  'BOARDOUTLINE',
  'DRILL',
  'ROUT',
  'SCORE',
  'COMPONENT',
  'GRAPHIC',
  'LANDPATTERN',
  'PROBE',
  'REWORK',
  'THIEVING',
  'TOOLING',
  'STIFFENER',
]);

/** Uppercase and strip separators: "power_plane" / "DIEL-COVERLAY" match. */
export function normalizeLayerFunction(fn: string | null | undefined): string {
  return (fn ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function classifyLayerFunction(fn: string | null | undefined): LayerFunctionClass {
  const normalized = normalizeLayerFunction(fn);
  if (CANONICAL_COPPER.has(normalized) || VENDOR_COPPER.has(normalized)) return 'copper';
  if (
    CANONICAL_DIELECTRIC.has(normalized) ||
    VENDOR_DIELECTRIC.has(normalized) ||
    normalized.startsWith('DIEL')
  ) {
    return 'dielectric';
  }
  return 'other';
}

export function isCopperLayerFunction(fn: string | null | undefined): boolean {
  return classifyLayerFunction(fn) === 'copper';
}

export function isDielectricLayerFunction(fn: string | null | undefined): boolean {
  return classifyLayerFunction(fn) === 'dielectric';
}

/** Dielectric function the converter does not recognize as-is. */
export function isVendorDielectricLayerFunction(fn: string | null | undefined): boolean {
  const normalized = normalizeLayerFunction(fn);
  return classifyLayerFunction(normalized) === 'dielectric' && !CANONICAL_DIELECTRIC.has(normalized);
}

/** Copper function the converter does not recognize as-is (POWER/GROUND/...). */
export function isVendorCopperLayerFunction(fn: string | null | undefined): boolean {
  const normalized = normalizeLayerFunction(fn);
  return classifyLayerFunction(normalized) === 'copper' && !CANONICAL_COPPER.has(normalized);
}

export function isKnownNonDielectricLayerFunction(fn: string | null | undefined): boolean {
  return KNOWN_NON_DIELECTRIC.has(normalizeLayerFunction(fn));
}

/**
 * Canonical dielectric function for a vendor dielectric layer.
 * Adhesive / coverlay / bondply / prepreg behave as prepreg; base film
 * and core-like layers behave as core. A prepreg material hint wins.
 */
export function canonicalDielectricFunction(
  fn: string | null | undefined,
  materialHint = '',
): 'DIELPREG' | 'DIELCORE' {
  const normalized = normalizeLayerFunction(fn);
  if (CANONICAL_DIELECTRIC.has(normalized)) return normalized as 'DIELPREG' | 'DIELCORE';
  if (/prepreg|bond\s*ply|bondply/i.test(materialHint)) return 'DIELPREG';
  if (
    normalized === 'DIELBONDPLY' ||
    normalized === 'DIELCOVERLAY' ||
    normalized === 'DIELADHESIVE' ||
    normalized === 'PREPREG' ||
    normalized === 'COVERLAY' ||
    normalized === 'ADHESIVE' ||
    normalized === 'BONDPLY'
  ) {
    return 'DIELPREG';
  }
  return 'DIELCORE';
}

/** Canonical copper function for a vendor copper layer (a plane). */
export function canonicalCopperFunction(fn: string | null | undefined): string {
  const normalized = normalizeLayerFunction(fn);
  return CANONICAL_COPPER.has(normalized) ? normalized : 'PLANE';
}
