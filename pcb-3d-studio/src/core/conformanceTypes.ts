import type { StackupSanitizationSummary } from './ipcStackupSanitizerTypes';

export type ConformanceSeverity = 'error' | 'warning' | 'info';
export type ConformanceCategory =
  | 'structure' | 'units' | 'compatibility' | 'stackup' | 'references'
  | 'packages' | 'dimensions' | 'vendor' | 'bom' | 'encoding';
export type RepairTransformId = 'pinref-case' | 'ordinal-pins' | 'stackup-repair';
export type RepairSafety = 'safe' | 'review';
export type RepairPreset = 'safe' | 'all' | 'none';
export type VendorId = 'kicad' | 'altium' | 'cadence' | 'mentor' | 'generic';

export interface RepairTransformInfo {
  id: RepairTransformId;
  label: string;
  description: string;
  safety: RepairSafety;
  /** Canonical execution order; lower runs first. */
  order: number;
  /** Transforms that should also be selected for this one to be fully effective. */
  dependsOn: RepairTransformId[];
}

export const REPAIR_TRANSFORMS: Record<RepairTransformId, RepairTransformInfo> = {
  'pinref-case': {
    id: 'pinref-case', label: 'PinRef casing', order: 1, safety: 'safe', dependsOn: [],
    description: 'Normalize PinRef element / pin / componentRef attribute casing to the canonical spellings the reader requires.',
  },
  'ordinal-pins': {
    id: 'ordinal-pins', label: 'Ordinal package pins', order: 2, safety: 'safe', dependsOn: ['pinref-case'],
    description: 'Rewrite package Pin number to Pin name where PinRefs address pins by name and number is only a zero-based ordinal.',
  },
  'stackup-repair': {
    id: 'stackup-repair', label: 'Stackup repair', order: 3, safety: 'review', dependsOn: [],
    description: 'Stackup sanitizer: dielectric function normalization, thickness rescaling, and dielectric synthesis/fill. Review synthesized geometry before fabrication use.',
  },
};

export interface ConformanceFinding {
  id: string;
  /** Stable machine-readable code, e.g. 'duplicate-refdes'. */
  code: string;
  severity: ConformanceSeverity;
  category: ConformanceCategory;
  title: string;
  detail: string;
  confidence: number;
  repairId: RepairTransformId | null;
  repairSafety: RepairSafety | null;
  proposedRepair: string | null;
  line: number | null;
  byteOffset: number | null;
  snippet: string | null;
  count: number;
}

export interface VendorProfile {
  vendor: VendorId;
  label: string;
  confidence: number;
  /** Where the identification came from (software strings, layer naming, …). */
  evidence: string[];
  /** Exporter-specific guidance for fixing findings at the source. */
  guidance: string[];
}

export interface XmlLineStats {
  bytes: number;
  lines: number;
  longestLineChars: number;
  longLineCount: number;
  minifiedLikely: boolean;
}

export interface ConformanceReport {
  findings: ConformanceFinding[];
  counts: Record<ConformanceSeverity, number>;
  byCategory: Partial<Record<ConformanceCategory, number>>;
  units: string | null;
  functionMode: string | null;
  functionLevel: string | null;
  revision: string | null;
  vendor: VendorProfile;
  xmlVersion: string | null;
  encoding: string | null;
  lineStats: XmlLineStats;
  layerCount: number;
  packageCount: number;
  componentCount: number;
  bomItemCount: number;
  bomRefDesCount: number;
  netCount: number;
  pinRefCount: number;
  repairableTransforms: RepairTransformId[];
  stackup: StackupSanitizationSummary;
  compatibility: {
    pinRefCaseNormalizations: number;
    ordinalPinPackages: number;
    ordinalPinsNormalized: number;
    drillPrimitiveRefsUnresolved: number;
  };
  generatedAt: string;
}

export interface RepairConflict {
  code: string;
  severity: 'warning' | 'info';
  message: string;
  transforms: RepairTransformId[];
}

export interface RepairPlan {
  /** Selected transforms in canonical dependency order. */
  order: RepairTransformId[];
  conflicts: RepairConflict[];
}

export interface RepairDiff {
  byteDelta: number;
  lineDelta: number;
  addedLines: number;
  removedLines: number;
  findingsBefore: Record<ConformanceSeverity, number>;
  findingsAfter: Record<ConformanceSeverity, number>;
  resolvedCodes: string[];
  newCodes: string[];
  persistentFindings: number;
}

export interface RepairIdempotence {
  checked: boolean;
  /** True when re-applying the same selection to the repaired XML changes nothing. */
  idempotent: boolean;
  secondPassApplied: RepairTransformId[];
  /** Repairable findings for the selected transforms still present after repair. */
  remainingRepairable: number;
}

export interface RepairPreview {
  xml: string;
  selected: RepairTransformId[];
  order: RepairTransformId[];
  conflicts: RepairConflict[];
  applied: RepairTransformId[];
  changed: boolean;
  rawBytes: number;
  repairedBytes: number;
  rawLines: number;
  repairedLines: number;
  diff: RepairDiff;
  idempotence: RepairIdempotence;
  hashes: { algorithm: 'fnv1a-32'; raw: string; repaired: string };
  stackup: StackupSanitizationSummary;
}

export interface ConformanceFilter {
  severities?: ReadonlySet<ConformanceSeverity>;
  categories?: ReadonlySet<ConformanceCategory>;
  query?: string;
  onlyRepairable?: boolean;
}

/** Synchronous FNV-1a 32-bit hash (hex). Change detection only — not cryptographic. */
export function hashConformanceText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= text.charCodeAt(i) >> 8;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function redactSnippet(snippet: string | null): string | null {
  if (!snippet) return null;
  return snippet.replace(
    /\b(name|refDes|packageRef|componentRef|net|title|partNumber|id|layerRef|layerOrGroupRef)="[^"]*"/gi,
    '$1="[redacted]"',
  );
}

export function redactDetail(detail: string): string {
  return detail
    .replace(/Examples:.*$/, 'Examples: [redacted]')
    .replace(/“[^”]*”/g, '“[redacted]”');
}
