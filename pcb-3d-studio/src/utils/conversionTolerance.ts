/**
 * Tessellation tolerance scaling (step 6).
 *
 * The converter's default chord deviation is 5 µm. On feature-dense boards
 * (tens of thousands of via/pad fragments replicated across layers) that
 * tessellates every arc/barrel far finer than visible, inflating triangle
 * count, GLB size, conversion time, and GPU load. Measured on a 21 MB /
 * 41k-feature sample: 5 µm -> 25 µm cut triangles 7.05M -> 4.17M (-41%),
 * GLB 73 -> 42 MB, conversion 6.6 s -> 2.8 s.
 *
 * Small boards keep the converter default exactly (5 µm, unchanged).
 * Larger/denser boards step up through 10 / 15 / 25 µm. Tier is the max of
 * the byte-size tier and the feature-count tier, so a compact but dense
 * export still scales, and a large but sparse one does too.
 */

/** Converter default chord deviation, metres. Small boards keep this. */
export const DEFAULT_TOLERANCE_M = 5e-6;

const TIERS: ReadonlyArray<{ maxBytes: number; maxFeatures: number; toleranceM: number }> = [
  { maxBytes: 2 * 1024 * 1024, maxFeatures: 5_000, toleranceM: 5e-6 },
  { maxBytes: 8 * 1024 * 1024, maxFeatures: 20_000, toleranceM: 10e-6 },
  { maxBytes: 20 * 1024 * 1024, maxFeatures: 40_000, toleranceM: 15e-6 },
  { maxBytes: Infinity, maxFeatures: Infinity, toleranceM: 25e-6 },
];

function tierIndex(value: number, pick: (t: (typeof TIERS)[number]) => number): number {
  const i = TIERS.findIndex((t) => value <= pick(t));
  return i === -1 ? TIERS.length - 1 : i;
}

export interface ConversionToleranceDetails {
  tierIndex: number;
  tierLabel: string;
  toleranceM: number;
  toleranceUm: number;
  maxBytes: number;
  maxFeatures: number;
  xmlBytes: number;
  estimatedFeatures: number;
}

/**
 * Chord-deviation tolerance details (metres, µm, and tier index/label) for a
 * board of `xmlBytes` bytes and roughly `featureCount` tessellated features.
 */
export function resolveConversionToleranceDetails(
  xmlBytes: number,
  featureCount = 0,
): ConversionToleranceDetails {
  const safeBytes = Math.max(0, xmlBytes || 0);
  const safeFeatures = Math.max(0, featureCount || 0);
  const i = Math.max(
    tierIndex(safeBytes, (t) => t.maxBytes),
    tierIndex(safeFeatures, (t) => t.maxFeatures),
  );
  const tier = TIERS[i];
  const toleranceUm = Math.round(tier.toleranceM * 1e6);
  return {
    tierIndex: i,
    tierLabel: `Tier ${i} (${toleranceUm} µm)`,
    toleranceM: tier.toleranceM,
    toleranceUm,
    maxBytes: tier.maxBytes,
    maxFeatures: tier.maxFeatures,
    xmlBytes: safeBytes,
    estimatedFeatures: safeFeatures,
  };
}

/**
 * Chord-deviation tolerance (metres) for a board of `xmlBytes` bytes and
 * roughly `featureCount` tessellated features (pads/holes/arcs/polygons).
 * Either signal may be omitted/zero; the other still applies.
 */
export function resolveConversionTolerance(xmlBytes: number, featureCount = 0): number {
  return resolveConversionToleranceDetails(xmlBytes, featureCount).toleranceM;
}

/**
 * Opening tags that tessellate. The lookahead requires a tag-name
 * boundary (whitespace, `/`, or `>`) so lookalike definition tags —
 * PadStack/PadstackDef/PadUsage, HoleDef, ArcSegment, PolygonDef,
 * PolylineDef — never inflate the count. An optional namespace prefix
 * (`<ipc:Pad ...>`) counts, matching the parsers' namespace handling.
 * Case-sensitive: IPC-2581 element names are exact-case.
 */
const FEATURE_TAG_RE = /<(?:[\w.-]+:)?(?:Pad|Hole|Arc|Polygon|Polyline)(?=[\s/>])/g;
/** Stop counting once past the top tier threshold; exact count is unneeded. */
const FEATURE_COUNT_CAP = 40_001;

/**
 * Cheap feature estimate from raw XML: counts opening tags that tessellate
 * into arcs/solids. Early-exits past the top tier so huge files cost one
 * partial scan, not a full parse.
 */
export function estimateFeatureCount(xmlText: string): number {
  let count = 0;
  FEATURE_TAG_RE.lastIndex = 0;
  while (FEATURE_TAG_RE.exec(xmlText) !== null) {
    count += 1;
    if (count >= FEATURE_COUNT_CAP) return count;
  }
  return count;
}
