import {
  parseMilPartNumber,
  parsePackageName,
  summarizePackageSpec,
  type LeadForm,
  type PackageMaterial,
  type PackageSpec,
} from './packageSpec';

/**
 * MIL/JEDEC package verifier (iteration 2).
 *
 * Design rule: decode only what is defensible. A designation whose outline
 * is defined by a slash sheet / rating table (5962 case letter, CWR06/09
 * case, UD/UMC discrete suffix, unknown CDR style) is reported as
 * `recognized-only` with `knownOutline: false` instead of inventing an
 * outline. Dimensions that are claimed come from the same standard tables
 * `packageSpec` resolves against, the parsed package name, or IPC geometry,
 * and every claim carries a provenance label so the UI can show *why* the
 * verifier believes it.
 */

export type ConflictSeverity = 'error' | 'warning' | 'info';
export type MaxSeverity = ConflictSeverity | 'none';

export type ProvenanceLabel =
  | 'standard-table'
  | 'parsed-name'
  | 'ipc-geometry'
  | 'extrapolated-prior'
  | 'recognized-only'
  | 'vendor-name'
  | 'chosen-model'
  | 'unknown';

export type RecommendedAction =
  | 'accept'
  | 'acknowledge'
  | 'review'
  | 'verify-outline'
  | 'verify-polarity'
  | 'verify-pin1'
  | 'fix-model-source'
  | 'map-manually';

export interface PackageVerificationConflict {
  code: string;
  severity: ConflictSeverity;
  message: string;
  /** 0–100, banded by severity (error ≥80, warning 40–79, info 10–39). */
  severityScore: number;
  recommendedAction: RecommendedAction;
  provenance?: ProvenanceLabel;
  /** Set by applyPackageWaiver(); the conflict stays listed, just waived. */
  waived?: boolean;
}

export interface PackageEvidenceItem {
  label: string;
  detail: string;
  provenance: ProvenanceLabel;
  /** Relative weight of this evidence in the confidence calculation, 0–1. */
  weight: number;
}

export type PackageDecodeKind =
  | 'jan-quality'
  | 'mil-prf-19500'
  | '5962'
  | 'cdfp'
  | 'clcc'
  | 'ccga-lga'
  | 'cqfp'
  | 'cwr'
  | 'cdr'
  | 'rm'
  | 'package-name'
  | 'ipc-geometry';

export interface PackageDecode {
  kind: PackageDecodeKind;
  designation: string;
  standard: string;
  provenance: ProvenanceLabel;
  /** True only when this decode by itself determines a known outline. */
  knownOutline: boolean;
  confidence: number;
  detail: string;
  fields: Record<string, string | number | boolean | undefined>;
}

export interface ConfidenceFactor {
  factor: string;
  weight: number;
  /** 0–1 score for this factor (penalty factor uses score 0). */
  score: number;
  /** Signed contribution to the final confidence. */
  contribution: number;
  detail: string;
}

export interface PackageCandidateInfo {
  path?: string;
  detail?: string;
  material?: PackageMaterial;
  leadForm?: LeadForm;
  family?: string;
}

export interface PackageVerification {
  standard: string;
  designation: string;
  confidence: number;
  dimensionSource: string;
  chosenSource: string;
  evidence: string[];
  conflicts: PackageVerificationConflict[];
  // --- iteration 2 extensions (additive; existing fields unchanged) ---
  decoders: PackageDecode[];
  evidenceItems: PackageEvidenceItem[];
  confidenceBreakdown: ConfidenceFactor[];
  confidenceLabel: 'high' | 'medium' | 'low';
  dimensionProvenance: ProvenanceLabel;
  provenance: ProvenanceLabel[];
  maxSeverity: MaxSeverity;
  /** Sum of active conflict severity scores, capped at 100. */
  severityScore: number;
  recommendedAction: RecommendedAction;
  recommendedActionText: string;
  activeConflicts: PackageVerificationConflict[];
  waivedConflicts: PackageVerificationConflict[];
}

export interface PackageVerificationInput {
  packageName: string;
  partNumber?: string;
  refDes?: string;
  pinCount?: number;
  spec: PackageSpec;
  chosenSource?: string;
  /** Chosen-model candidate (e.g. KiCad STEP path) for material/lead checks. */
  candidate?: PackageCandidateInfo;
}

export interface PackageDecodeInput {
  packageName: string;
  partNumber?: string;
  refDes?: string;
  pinCount?: number;
  spec?: PackageSpec;
}

// ---------------------------------------------------------------------------
// Known-outline tables. These mirror the outlines packageSpec resolves
// against; the verifier keeps its own copy so a resolver change that drops
// an outline shows up here as a mismatch instead of silently agreeing.
// ---------------------------------------------------------------------------

const DISCRETE_19500: Readonly<Record<string, {
  designation: string; body: [number, number, number]; pins: number;
  material: PackageMaterial; construction: string;
}>> = {
  U8: { designation: 'SMD-0.2 metal-lid (U8)', body: [7.95, 5.41, 2.46], pins: 3, material: 'metal-lid', construction: 'ceramic base, metal lid, bottom pads' },
  U8C: { designation: 'SMD-0.2 ceramic-lid (U8C)', body: [7.95, 5.41, 2.69], pins: 3, material: 'ceramic', construction: 'ceramic base and lid, bottom pads' },
  UB: { designation: 'UB hermetic surface-mount', body: [3.08, 2.45, 1.30], pins: 4, material: 'ceramic', construction: 'hermetic ceramic, metal lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBC: { designation: 'UBC hermetic ceramic-lid surface-mount', body: [3.08, 2.45, 1.57], pins: 4, material: 'ceramic', construction: 'hermetic ceramic body and lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBN: { designation: 'UBN hermetic surface-mount', body: [3.08, 2.45, 1.30], pins: 4, material: 'ceramic', construction: 'hermetic ceramic, metal lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBCN: { designation: 'UBCN hermetic ceramic-lid surface-mount', body: [3.08, 2.45, 1.57], pins: 4, material: 'ceramic', construction: 'hermetic ceramic body and lid, 4 bottom pads (pad 4 = lid/shield)' },
  U3: { designation: 'SMD-0.5 ceramic metal-sealed (U3)', body: [10.16, 7.62, 3.05], pins: 3, material: 'ceramic', construction: 'ceramic metal-sealed bottom-terminal chip carrier (CBCC1-N3 / SMD-0.5), 3 bottom pads, case connected to collector terminal' },
  UA: { designation: 'UA hermetic surface-mount', body: [3.05, 2.41, 1.14], pins: 3, material: 'ceramic', construction: 'hermetic ceramic surface-mount, bottom pads' },
  US: { designation: 'US square-endcap surface-mount', body: [3.05, 2.41, 1.14], pins: 2, material: 'ceramic', construction: 'ceramic square-endcap diode package' },
};
/** Recognized MIL-PRF-19500 suffixes with no outline table here: never sized. */
const DISCRETE_19500_RECOGNIZED_ONLY = new Set(['UD', 'UMC']);

const JAN_QUALITY: Readonly<Record<string, string>> = {
  JAN: 'JAN (standard military quality level)',
  JANTX: 'JANTX (JAN with TX extra screening)',
  JANTXV: 'JANTXV (JAN with TX screening plus visual/mechanical inspection)',
  JANS: 'JANS (space-level JAN family)',
  JANSR: 'JANSR (space-level JAN family, radiation-hardness-assured variant)',
};

/** MIL-STD-1835 CDFP F-series outlines with a known representative body. */
const CDFP_F_SERIES: Readonly<Record<number, { body: [number, number, number]; pitchMm: number; outline: string }>> = {
  10: { body: [6.35, 7.37, 2.29], pitchMm: 1.27, outline: 'CDFP3-F10' },
  14: { body: [6.60, 9.91, 2.29], pitchMm: 1.27, outline: 'CDFP3-F14' },
  16: { body: [6.73, 11.18, 2.42], pitchMm: 1.27, outline: 'CDFP4-F16' },
  20: { body: [6.92, 13.72, 2.54], pitchMm: 1.27, outline: 'CDFP4-F20' },
  24: { body: [9.65, 15.75, 2.54], pitchMm: 1.27, outline: 'CDFP-F24' },
  28: { body: [12.45, 18.80, 2.54], pitchMm: 1.27, outline: 'CDFP3-F28' },
};

/** CDR styles with a known EIA case; other CDRxx styles are slash-sheet set. */
const CDR_KNOWN: Readonly<Record<string, string>> = {
  '01': '0805', '32': '1206', '33': '1210', '34': '1812', '35': '2220',
};
const RM_KNOWN_EIA = new Set([
  '01005', '0201', '0402', '0603', '0805', '1206', '1210', '1806', '1812', '2010', '2220', '2512',
]);
/** CWR case letters with a known outline, by style family. */
const CWR_MIL_CASES = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X']);
const CWR11_CASES = new Set(['A', 'B', 'C', 'D', 'H']);

function compactPart(part: string): string {
  return part.trim().toUpperCase().replace(/[-_\s]/g, '');
}

function provenanceForDimensionSource(source: string | undefined, specSource: PackageSpec['source']): ProvenanceLabel {
  const s = (source ?? '').toLowerCase();
  if (/placeholder|extrapolated/.test(s)) return 'extrapolated-prior';
  if (/jedec|mil reference|standard/.test(s)) return 'standard-table';
  if (/ipc geometry/.test(s)) return 'ipc-geometry';
  if (/parsed-name/.test(s)) return 'parsed-name';
  if (specSource === 'standard-table') return 'standard-table';
  if (specSource === 'ipc-geometry') return 'ipc-geometry';
  if (specSource === 'parsed-name') return 'parsed-name';
  return 'unknown';
}

// ---------------------------------------------------------------------------
// Decoders
// ---------------------------------------------------------------------------

export function decodePackageDesignations(input: PackageDecodeInput): PackageDecode[] {
  const part = compactPart(input.partNumber ?? '');
  const pkg = (input.packageName ?? '').toUpperCase();
  const spec = input.spec;
  const decodes: PackageDecode[] = [];

  // JAN quality prefix + MIL-PRF-19500 discrete suffix.
  const jan = /^(JANSR|JANTXV|JANTX|JANS|JAN)(1N|2N)(\d{3,5})([A-Z0-9]*)$/.exec(part);
  if (jan) {
    decodes.push({
      kind: 'jan-quality',
      designation: jan[1],
      standard: 'MIL-PRF-19500',
      provenance: 'standard-table',
      knownOutline: false,
      confidence: 0.95,
      detail: `Quality prefix ${JAN_QUALITY[jan[1]]}; device ${jan[2]}${jan[3]}. Quality level does not by itself determine the outline.`,
      fields: { quality: jan[1], device: `${jan[2]}${jan[3]}` },
    });
    const suffix = /(UBCN|UBC|UBN|UB|U8C|U8|U3C|U3|UMC|UA|US|UD)([A-Z])?$/.exec(jan[4]);
    if (suffix) {
      const outline = DISCRETE_19500[suffix[1]];
      if (outline) {
        decodes.push({
          kind: 'mil-prf-19500',
          designation: outline.designation,
          standard: 'MIL-PRF-19500',
          provenance: 'standard-table',
          knownOutline: true,
          confidence: 0.95,
          detail: `Package suffix ${suffix[1]} = ${outline.designation}, ${outline.body.map((v) => v.toFixed(2)).join('×')} mm, ${outline.pins} pads; ${outline.construction}.`,
          fields: {
            suffix: suffix[1], bodyXmm: outline.body[0], bodyYmm: outline.body[1],
            bodyZmm: outline.body[2], pins: outline.pins, material: outline.material,
            leadFinishCandidate: suffix[2],
          },
        });
      } else if (DISCRETE_19500_RECOGNIZED_ONLY.has(suffix[1])) {
        decodes.push({
          kind: 'mil-prf-19500',
          designation: `${suffix[1]} hermetic discrete (outline not in table)`,
          standard: 'MIL-PRF-19500',
          provenance: 'recognized-only',
          knownOutline: false,
          confidence: 0.7,
          detail: `Package suffix ${suffix[1]} is a recognized MIL-PRF-19500 hermetic discrete suffix, but no outline dimensions are claimed for it here; body must come from the package name/IPC geometry.`,
          fields: { suffix: suffix[1], leadFinishCandidate: suffix[2] },
        });
      }
    } else if (jan[4]) {
      decodes.push({
        kind: 'mil-prf-19500',
        designation: `unrecognized discrete suffix "${jan[4]}"`,
        standard: 'MIL-PRF-19500',
        provenance: 'recognized-only',
        knownOutline: false,
        confidence: 0.45,
        detail: `Trailing "${jan[4]}" after the device number is not a known UB/UBC/U8/U8C/U3/UA/US/UD/UMC suffix; no outline inferred from it.`,
        fields: { suffix: jan[4] },
      });
    }
  }

  // 5962 microcircuit PIN. The case letter is defined by the slash sheet,
  // so it is reported as a candidate field only — never decoded to an
  // outline without that sheet. This is the "case letters only known" rule.
  if (/^5962/.test(part)) {
    const m = /^5962([A-Z])([0-9A-Z]{5})(\d{2})([A-Z])([A-Z])([A-Z])$/.exec(part);
    decodes.push({
      kind: '5962',
      designation: '5962 microcircuit',
      standard: 'MIL-PRF-38535 / 5962',
      provenance: 'recognized-only',
      knownOutline: false,
      confidence: m ? 0.75 : 0.6,
      detail: m
        ? `5962 PIN structure recognized (prefix letter ${m[1]}, slash-sheet candidate ${m[2]}, device type ${m[3]}, class candidate ${m[4]}, case-letter candidate ${m[5]}, lead-finish candidate ${m[6]}). The case letter is slash-sheet-defined and is not decoded to an outline from the letter alone${spec?.subtype === 'SMD-0.5' ? '; here the SMD-0.5/CBCC1-N3 footprint signature corroborates the case for this device' : ''}; outline comes from the package name/IPC geometry/footprint signature.`
        : '5962 microcircuit PIN recognized; structure did not match the expected prefix/slash-sheet/device/class/case/finish pattern, so no fields are decoded. Outline comes from the package name/IPC geometry.',
      fields: m
        ? {
            prefixLetter: m[1], slashSheetCandidate: m[2], deviceTypeCandidate: m[3],
            classCandidate: m[4], caseLetterCandidate: m[5], leadFinishCandidate: m[6],
          }
        : {},
    });
  }

  // CWR tantalum.
  const cwr = /^CWR(06|09|11|19|29)([A-Z])([A-Z])(\d{3})([JKM])([A-Z])(?:([A-Z])([A-HX])([A-Z]?)|([A-HX])?)$/.exec(part);
  if (cwr) {
    const style = cwr[1];
    const caseInPin = style === '11' || style === '19' || style === '29';
    const caseCode = caseInPin ? (cwr[8] || cwr[10] || undefined) : undefined;
    const knownCases = style === '11' ? CWR11_CASES : CWR_MIL_CASES;
    const known = Boolean(caseCode && knownCases.has(caseCode));
    decodes.push({
      kind: 'cwr',
      designation: `CWR${style} tantalum${caseCode ? ` Case ${caseCode}` : ''}`,
      standard: style === '11' ? 'MIL-PRF-55365/8 (CWR11 metric)' : 'MIL-PRF-55365 (CWR tantalum)',
      provenance: known ? 'standard-table' : 'recognized-only',
      knownOutline: known,
      confidence: known ? 0.95 : 0.75,
      detail: known
        ? `CWR${style} Case ${caseCode} is a known ${style === '11' ? 'metric/EIA' : 'narrow MIL molded'} tantalum case; do not conflate CWR11 metric cases with CWR06/09/19/29 MIL cases.`
        : caseInPin
          ? `CWR${style} tantalum recognized, but ${caseCode ? `Case ${caseCode} is not a known outline for this style` : 'no case code is present in the PIN'}; outline must come from the package name/IPC geometry.`
          : `CWR${style} tantalum recognized; for CWR06/09 the case is set by the capacitance/voltage rating table, not encoded in the PIN, so no case is inferred.`,
      fields: { style, caseCode, voltageCode: cwr[2], terminationFinish: cwr[3] },
    });
  }

  // CDR MLCC.
  const cdr = /^CDR(\d{2})/.exec(part);
  if (cdr) {
    const eia = CDR_KNOWN[cdr[1]];
    decodes.push({
      kind: 'cdr',
      designation: `CDR${cdr[1]} MLCC${eia ? ` (EIA ${eia})` : ''}`,
      standard: 'MIL-PRF-55681 (CDR MLCC)',
      provenance: eia ? 'standard-table' : 'recognized-only',
      knownOutline: Boolean(eia),
      confidence: eia ? 0.92 : 0.65,
      detail: eia
        ? `CDR${cdr[1]} maps to the known EIA ${eia} ceramic MLCC case.`
        : `CDR${cdr[1]} is a recognized CDR style but its case is not in the known table here; no EIA case is inferred.`,
      fields: { style: cdr[1], eiaCase: eia },
    });
  }

  // RM chip resistor.
  const rm = /^RM(\d{4,5})/.exec(part);
  if (rm) {
    const known = RM_KNOWN_EIA.has(rm[1]);
    decodes.push({
      kind: 'rm',
      designation: `RM${rm[1]} chip resistor`,
      standard: 'MIL-PRF-55342 (RM chip resistor)',
      provenance: known ? 'standard-table' : 'recognized-only',
      knownOutline: known,
      confidence: known ? 0.92 : 0.6,
      detail: known
        ? `RM${rm[1]} encodes the known EIA ${rm[1]} chip-resistor case.`
        : `RM${rm[1]} does not encode a known EIA case size here; no outline is inferred from the number.`,
      fields: { eiaCase: known ? rm[1] : undefined, rawSize: rm[1] },
    });
  }

  // CDFP F-series (package name; F-number is the lead count).
  const cdfp = /(?:CDFP|CERFP)(?:\d(?=[-_ ]?F))?[-_ ]?F?(\d{1,3})?(?=$|[^0-9])/.exec(pkg)
    ?? /(?:^|[^A-Z0-9])F(10|14|16|20|24|28)(?=$|[^0-9])/.exec(pkg);
  if (cdfp || /CDFP|CERFP/.test(pkg)) {
    const pins = Number(cdfp?.[1] ?? 0) || input.pinCount || spec?.pinCount || undefined;
    const known = pins ? CDFP_F_SERIES[pins] : undefined;
    decodes.push({
      kind: 'cdfp',
      designation: pins ? `CDFP F${pins}` : 'CDFP ceramic flatpack',
      standard: 'MIL-STD-1835 ceramic flatpack',
      provenance: known ? 'standard-table' : 'recognized-only',
      knownOutline: Boolean(known),
      confidence: known ? 0.92 : 0.7,
      detail: known
        ? `${known.outline} is a known MIL-STD-1835 F-series outline: body ${known.body.map((v) => v.toFixed(2)).join('×')} mm at ${known.pitchMm.toFixed(2)} mm pitch, ceramic, formed-flat leads (installed length, not full unformed length).`
        : `Ceramic flatpack${pins ? ` with ${pins} leads` : ''} recognized, but F${pins ?? '?'} is not a known F-series outline here; body is an extrapolated prior or IPC geometry, not a claimed standard outline.`,
      fields: {
        pins, outline: known?.outline, pitchMm: known?.pitchMm,
        bodyXmm: known?.body[0], bodyYmm: known?.body[1], bodyZmm: known?.body[2],
      },
    });
  }

  // CLCC / LCC ceramic leadless chip carrier.
  const clcc = /(CLCC|LCC)(?:[-_ ]?(\d{1,3}))?/.exec(pkg);
  if (clcc && !/PLCC/.test(pkg.slice(Math.max(0, (clcc.index ?? 0) - 1), (clcc.index ?? 0) + 4))) {
    const pins = Number(clcc[2] ?? 0) || input.pinCount || spec?.pinCount || undefined;
    const priorBody = pins ? (pins <= 20 ? 8.89 : pins <= 32 ? 11.5 : pins <= 44 ? 16.6 : 25.3) : undefined;
    decodes.push({
      kind: 'clcc',
      designation: `${clcc[1]}${pins ?? ''} ceramic leadless chip carrier`,
      standard: 'JEDEC ceramic leadless chip carrier',
      provenance: 'extrapolated-prior',
      knownOutline: false,
      confidence: 0.8,
      detail: `${clcc[1]} is ceramic with castellated terminations at 1.27 mm pitch${priorBody ? `; reference body prior ≈${priorBody.toFixed(2)} mm square for ${pins} pins (prior, not a claimed exact outline)` : ''}. A plastic PLCC/J-lead model is not equivalent.`,
      fields: { pins, pitchMm: 1.27, bodyPriorMm: priorBody, material: 'ceramic', leadForm: 'castellated' },
    });
  }

  // CCGA / LGA array.
  const array = /(CCGA|CGA|LGA)(\d{1,4})?/.exec(pkg);
  if (array) {
    const pins = Number(array[2] ?? 0) || input.pinCount || spec?.pinCount || undefined;
    const grid = /(\d{1,3})X(\d{1,3})/.exec(pkg);
    const isCcga = array[1].includes('CGA');
    decodes.push({
      kind: 'ccga-lga',
      designation: isCcga ? `CCGA ${pins ?? ''}`.trim() : `LGA ${pins ?? ''}`.trim(),
      standard: isCcga ? 'JEDEC ceramic column grid array' : 'JEDEC land grid array (hi-rel: column attach assumed)',
      provenance: 'parsed-name',
      knownOutline: false,
      confidence: 0.88,
      detail: isCcga
        ? 'Ceramic column grid array: columns, not BGA balls and not bare lands.'
        : 'Land grid array name; for large/military parts the hi-rel default is column attach (CCGA), so bare lands or BGA balls need explicit justification.',
      fields: {
        token: array[1], pins,
        cols: grid ? Number(grid[1]) : spec?.cols, rows: grid ? Number(grid[2]) : spec?.rows,
        pitchMm: spec?.pitchMm,
      },
    });
  }

  // CQFP ceramic quad flatpack.
  const cqfp = /CQFP[-_ ]?(\d{1,4})?/.exec(pkg);
  if (cqfp) {
    const pins = Number(cqfp[1] ?? 0) || input.pinCount || spec?.pinCount || undefined;
    decodes.push({
      kind: 'cqfp',
      designation: `CQFP${pins ?? ''} ceramic quad flatpack`,
      standard: 'JEDEC ceramic quad flatpack',
      provenance: 'parsed-name',
      knownOutline: false,
      confidence: 0.88,
      detail: 'Ceramic quad flatpack with formed-flat leads; a plastic LQFP/TQFP gull-wing model is a proxy, not an equivalent. Body/pitch come from the name encoding, IPC geometry, or a scaled CQFP reference prior.',
      fields: { pins, pitchMm: spec?.pitchMm, material: 'ceramic', leadForm: 'formed-flat' },
    });
  }

  if (/(?:KEY|KEYSTONE|STP\d*_KEY)[-_ ]?5015/.test(pkg) || spec?.family === 'testpoint-loop') {
    decodes.push({
      kind: 'package-name',
      designation: 'Keystone 5015 SMT test-point loop',
      standard: 'Keystone 5015 (formed phosphor-bronze loop)',
      provenance: 'standard-table',
      knownOutline: true,
      confidence: 0.96,
      detail: 'Physical SMT test-point loop (2.67×1.02 mm footprint, 1.52 mm high, 0.25 mm stock), not a layout pad; generic test points remain no-model.',
      fields: { bodyXmm: 2.67, bodyYmm: 1.02, bodyZmm: 1.52, pins: 2 },
    });
  }

  if (!decodes.length) {
    decodes.push({
      kind: 'package-name',
      designation: spec ? summarizePackageSpec(spec) : (input.packageName || '(unnamed package)'),
      standard: 'Vendor/IPC package name + IPC geometry',
      provenance: 'vendor-name',
      knownOutline: false,
      confidence: 0.5,
      detail: 'No standardized MIL/JEDEC designation decoded; resolution rests on the vendor package name and IPC geometry.',
      fields: {},
    });
  }
  return decodes;
}

function standardFor(part: string, pkg: string, spec: PackageSpec, decoders: PackageDecode[]): string {
  const primary = decoders.find((d) => d.kind !== 'jan-quality' && d.kind !== 'package-name');
  if (primary) return primary.standard;
  const p = part.toUpperCase();
  const k = pkg.toUpperCase();
  if (/^JAN/.test(p)) return 'MIL-PRF-19500 discrete';
  if (/CQFP|CFP|CLCC|CCGA/.test(k) || spec.material === 'ceramic') return 'JEDEC ceramic package family';
  if (/LGA|BGA|QFN|DFN|QFP|SOIC|SOT|DIP|PLCC|LCC/.test(k)) return 'JEDEC/IPC package family';
  return 'Vendor/IPC package name + IPC geometry';
}

// ---------------------------------------------------------------------------
// Conflict scoring / recommended actions
// ---------------------------------------------------------------------------

const ACTION_BY_CODE: Readonly<Record<string, RecommendedAction>> = {
  'ceramic-vs-plastic': 'fix-model-source',
  'ceramic-proxy': 'fix-model-source',
  'kicad-material-mismatch': 'fix-model-source',
  'kicad-lead-form-mismatch': 'fix-model-source',
  'lga-no-columns': 'verify-outline',
  'lga-balls': 'fix-model-source',
  'flatpack-lead-form': 'fix-model-source',
  'mil-body-mismatch': 'verify-outline',
  'tantalum-case': 'verify-outline',
  'pin-count': 'review',
  'mil-pin-count': 'verify-outline',
  'pitch': 'review',
  'seated-height': 'verify-outline',
  'seated-height-high': 'verify-outline',
  'seated-height-range': 'verify-outline',
  'placeholder-height': 'verify-outline',
  'dimension-extrapolated': 'acknowledge',
  'pin1-unknown': 'verify-pin1',
  'pin1-center': 'verify-pin1',
  'pin1-not-at-corner': 'verify-pin1',
  'pin1-quadrant-mismatch': 'verify-pin1',
  'polarity-unmarked': 'verify-polarity',
  'polarity-pin-mapping-unknown': 'verify-polarity',
  'polarity-label-mismatch': 'verify-polarity',
  'exposed-pad-oversize': 'verify-outline',
  'exposed-pad-unmodeled': 'verify-outline',
  'exposed-pad-unknown': 'acknowledge',
  'exposed-pad-unexpected': 'review',
  'pad-span-mismatch': 'verify-outline',
  'pad-span-too-small': 'verify-outline',
  'lead-span-mismatch': 'verify-outline',
  'unformed-lead-drawn': 'verify-outline',
  'column-height-missing': 'verify-outline',
  'low-confidence': 'map-manually',
  'recognized-only-outline': 'acknowledge',
};

const ACTION_TEXT: Readonly<Record<RecommendedAction, string>> = {
  accept: 'Accept — no active conflicts.',
  acknowledge: 'Acknowledge/waive if the prior or recognized-only outline is acceptable for this board.',
  review: 'Review the flagged disagreement; IPC geometry was preferred.',
  'verify-outline': 'Verify the outline/body dimensions against the datasheet or slash sheet before trusting the model.',
  'verify-polarity': 'Verify polarity marking and anode/cathode (or +) pin mapping.',
  'verify-pin1': 'Verify pin-1 location/orientation against the footprint.',
  'fix-model-source': 'Fix the model source — chosen model material/lead form does not match the package.',
  'map-manually': 'Map a model manually (vault/local STEP) — automatic resolution confidence is low.',
};

function severityScoreFor(severity: ConflictSeverity, code: string): number {
  const base = severity === 'error' ? 85 : severity === 'warning' ? 55 : 20;
  // Deterministic small spread so sorting by score is stable and meaningful.
  let hash = 0;
  for (const ch of code) hash = (hash * 31 + ch.charCodeAt(0)) % 11;
  return Math.min(100, base + hash);
}

export function pinOneQuadrant(pinOne: { x: number; y: number }): string {
  const { x, y } = pinOne;
  if (Math.abs(x) < 0.25 && Math.abs(y) < 0.25) return 'center';
  if (Math.abs(x) < 0.25) return y > 0 ? 'top-center' : 'bottom-center';
  if (Math.abs(y) < 0.25) return x < 0 ? 'left-center' : 'right-center';
  // Package-local coordinates, +y taken as top.
  return `${y > 0 ? 'N' : 'S'}${x < 0 ? 'W' : 'E'}`;
}

function inferCandidate(candidate: PackageCandidateInfo | undefined, chosenSource: string): {
  isKiCad: boolean; material?: PackageMaterial; leadForm?: LeadForm; label: string;
} {
  const text = `${candidate?.path ?? ''} ${candidate?.detail ?? ''} ${chosenSource}`;
  const isKiCad = /kicad/i.test(text) || Boolean(candidate?.path && /Package_|Capacitor_|Resistor_|Diode_|LED_|Inductor_/i.test(candidate.path));
  let material = candidate?.material;
  if (!material) {
    if (/Capacitor_Tantalum|tantalum/i.test(text)) material = 'tantalum';
    else if (/LQFP|TQFP|PQFP|Package_QFP|Package_DFN_QFN|QFN|DFN|SOIC|PLCC|Package_BGA|BGA|plastic|proxy/i.test(text)) material = 'plastic';
    else if (/CQFP|CLCC|CCGA|ceramic/i.test(text)) material = 'ceramic';
  }
  let leadForm = candidate?.leadForm;
  if (!leadForm) {
    if (/CCGA|CGA/i.test(text)) leadForm = 'column';
    else if (/Package_BGA|\bBGA/i.test(text)) leadForm = 'ball';
    else if (/\bLGA/i.test(text)) leadForm = 'land';
    else if (/CLCC/i.test(text)) leadForm = 'castellated';
    else if (/PLCC/i.test(text)) leadForm = 'j-lead';
    else if (/CQFP|CDFP/i.test(text)) leadForm = 'formed-flat';
    else if (/LQFP|TQFP|PQFP|Package_QFP|SOIC|SOT/i.test(text)) leadForm = 'gull-wing';
    else if (/Package_DFN_QFN|QFN|DFN/i.test(text)) leadForm = 'no-lead';
    else if (/Capacitor_Tantalum|Capacitor_SMD|Resistor_SMD|Diode_SMD|MELF/i.test(text)) leadForm = 'chip-termination';
    else if (/DIP/i.test(text)) leadForm = 'through-hole';
  }
  return { isKiCad, material, leadForm, label: candidate?.path ?? candidate?.detail ?? chosenSource };
}

const LEAD_FORM_COMPATIBLE: Readonly<Record<string, ReadonlySet<string>>> = {
  'formed-flat': new Set(['formed-flat', 'flat']),
  flat: new Set(['flat', 'formed-flat']),
  land: new Set(['land', 'no-lead']),
  'no-lead': new Set(['no-lead', 'land']),
  column: new Set(['column']),
  ball: new Set(['ball']),
  castellated: new Set(['castellated']),
  'j-lead': new Set(['j-lead']),
  'gull-wing': new Set(['gull-wing']),
  'chip-termination': new Set(['chip-termination']),
  'through-hole': new Set(['through-hole']),
};

// ---------------------------------------------------------------------------
// Main verification
// ---------------------------------------------------------------------------

export function verifyPackage(input: PackageVerificationInput): PackageVerification {
  const { spec } = input;
  const part = input.partNumber ?? '';
  const pkg = input.packageName ?? '';
  const chosenSource = input.chosenSource ?? 'not resolved yet';
  const mil = part ? parseMilPartNumber(part) : null;
  const pkgParsed = parsePackageName(pkg, part, input.refDes ?? '', input.pinCount ?? spec.pinCount);
  const decoders = decodePackageDesignations({
    packageName: pkg, partNumber: part, refDes: input.refDes,
    pinCount: input.pinCount ?? spec.pinCount, spec,
  });
  const dimensionSource = spec.dimensionSource ?? spec.source;
  const dimensionProvenance = provenanceForDimensionSource(spec.dimensionSource, spec.source);

  const evidenceItems: PackageEvidenceItem[] = [];
  const addEvidence = (label: string, detail: string, provenance: ProvenanceLabel, weight: number) =>
    evidenceItems.push({ label, detail, provenance, weight });
  const conflicts: PackageVerificationConflict[] = [];
  const conflict = (
    code: string, severity: ConflictSeverity, message: string, provenance?: ProvenanceLabel,
  ) => conflicts.push({
    code, severity, message,
    severityScore: severityScoreFor(severity, code),
    recommendedAction: ACTION_BY_CODE[code] ?? 'review',
    provenance,
  });

  addEvidence('Package decode',
    spec.packageDecode ?? pkgParsed?.evidence[0] ?? summarizePackageSpec(spec), 'parsed-name', 0.2);
  addEvidence('Part-number decode',
    spec.partNumberDecode ?? mil?.partNumberDecode ?? 'no standardized MIL decode; package name/IPC geometry used',
    mil ? 'standard-table' : 'vendor-name', 0.25);
  for (const decode of decoders) {
    addEvidence(`Decoder [${decode.kind}/${decode.provenance}]`,
      `${decode.designation} — ${decode.detail}`, decode.provenance, decode.knownOutline ? 0.25 : 0.12);
  }
  addEvidence('IPC/spec',
    `${summarizePackageSpec(spec)}; material=${spec.material}; leadForm=${spec.leadForm}; dimensionSource=${dimensionSource}`,
    dimensionProvenance, 0.2);
  for (const item of spec.verificationEvidence ?? []) {
    addEvidence('Cross-check', item, 'ipc-geometry', 0.15);
  }
  if (spec.pinPositions?.length) {
    addEvidence('IPC pin/pad positions',
      `${spec.pinPositions.length} positions${spec.pinSides ? `; sides L/R/B/T=${spec.pinSides.join('/')}` : ''}`,
      'ipc-geometry', 0.2);
  }
  if (spec.rows && spec.cols) addEvidence('Array grid', `${spec.rows}×${spec.cols}`, 'parsed-name', 0.1);
  if (spec.pinOne) {
    addEvidence('Pin-1 normalized position',
      `(${spec.pinOne.x.toFixed(2)}, ${spec.pinOne.y.toFixed(2)}), quadrant ${pinOneQuadrant(spec.pinOne)} (package-local, +y = top)`,
      'ipc-geometry', 0.15);
  }
  if (spec.polarized) {
    addEvidence('Polarity', 'polarized part; polarity marking expected on the model', 'standard-table', 0.1);
  }
  if (spec.exposedPadXmm && spec.exposedPadYmm) {
    addEvidence('Exposed pad',
      `${spec.exposedPadXmm.toFixed(2)}×${spec.exposedPadYmm.toFixed(2)} mm`, 'ipc-geometry', 0.1);
  }

  // --- material / lead-form identity -------------------------------------
  const ceramicToken = /CQFP|CDFP|CFP|CLCC|CERAMIC|MIL|5962|SPACE|1835/i.test(`${pkg} ${part}`);
  if (ceramicToken && spec.material === 'plastic') {
    conflict('ceramic-vs-plastic', 'error', 'Ceramic/military package tokens present but resolved material is plastic.', 'parsed-name');
  }
  if (/plastic|proxy/i.test(chosenSource) && ceramicToken) {
    conflict('ceramic-proxy', 'warning', 'Chosen model appears to be a plastic/visual proxy for a ceramic package; verify substitution is intentional.', 'chosen-model');
  }
  if (/\bLGA\d|[_-]LGA/i.test(pkg) && spec.leadForm !== 'column' && (spec.pinCount >= 100 || /MIL|5962|SPACE/i.test(`${pkg} ${part}`))) {
    conflict('lga-no-columns', 'warning', 'Large/military LGA resolved without column attach; hi-rel default is CCGA columns.', 'parsed-name');
  }
  if (/LGA/i.test(pkg) && spec.leadForm === 'ball') {
    conflict('lga-balls', 'error', 'LGA resolved with BGA balls instead of lands/columns.', 'parsed-name');
  }
  if ((spec.family === 'ceramic-flatpack' || spec.family === 'ceramic-qfp') && spec.leadForm === 'gull-wing') {
    conflict('flatpack-lead-form', 'error', 'Ceramic flatpack/CQFP resolved with gull-wing leads instead of formed-flat leads.', 'standard-table');
  }
  if (spec.family === 'cga' && (!spec.columnHeightMm || spec.columnHeightMm <= 0)) {
    conflict('column-height-missing', 'warning', 'Column grid array resolved without a column height; seated height may be substrate-only.', 'parsed-name');
  } else if (spec.family === 'cga' && spec.columnHeightMm && spec.bodyZmm <= spec.columnHeightMm) {
    conflict('column-height-missing', 'warning', `Seated height ${spec.bodyZmm.toFixed(2)} mm does not exceed column height ${spec.columnHeightMm.toFixed(2)} mm; substrate thickness appears missing.`, 'parsed-name');
  }
  if ((spec.family === 'ceramic-flatpack' || spec.family === 'ceramic-qfp')
    && spec.leadLengthMm && spec.leadLengthMm > 4) {
    conflict('unformed-lead-drawn', 'warning', `Installed lead length ${spec.leadLengthMm.toFixed(2)} mm looks like the full unformed datasheet length; formed leads should terminate on the pads (~2 mm allowance).`, 'standard-table');
  }

  // --- KiCad candidate material / lead-form (where data is available) ----
  const candidate = inferCandidate(input.candidate, chosenSource);
  if (
    candidate.isKiCad &&
    !/procedural|no-model|placeholder|generic/i.test(chosenSource) &&
    (candidate.material || candidate.leadForm)
  ) {
    addEvidence('KiCad candidate',
      `${candidate.label}; inferred material=${candidate.material ?? 'unknown'}, leadForm=${candidate.leadForm ?? 'unknown'}`,
      'chosen-model', 0.15);
    const proxy = /proxy/i.test(`${chosenSource} ${input.candidate?.detail ?? ''}`);
    if (candidate.material && spec.material !== 'unknown'
      && candidate.material !== spec.material
      && !(spec.material === 'metal-lid' && candidate.material === 'ceramic')
      && !(spec.material === 'ceramic' && candidate.material === 'metal-lid')) {
      conflict('kicad-material-mismatch', proxy ? 'warning' : 'error',
        `KiCad candidate material (${candidate.material}) does not match resolved package material (${spec.material})${proxy ? ' — labeled proxy' : ''}: ${candidate.label}`,
        'chosen-model');
    }
    if (candidate.leadForm && spec.leadForm !== 'unknown' && spec.leadForm !== 'none') {
      const compatible = LEAD_FORM_COMPATIBLE[spec.leadForm];
      if (compatible && !compatible.has(candidate.leadForm)) {
        const hard = (spec.leadForm === 'column' || spec.leadForm === 'formed-flat' || candidate.leadForm === 'ball');
        conflict('kicad-lead-form-mismatch', hard && !proxy ? 'error' : 'warning',
          `KiCad candidate lead form (${candidate.leadForm}) does not match resolved lead form (${spec.leadForm})${proxy ? ' — labeled proxy' : ''}: ${candidate.label}`,
          'chosen-model');
      }
    }
  }

  // --- MIL outline / pin / pitch agreement -------------------------------
  if (mil?.bodyXmm && mil?.bodyYmm) {
    const dx = Math.abs(mil.bodyXmm - spec.bodyXmm);
    const dy = Math.abs(mil.bodyYmm - spec.bodyYmm);
    const rotated = Math.abs(mil.bodyXmm - spec.bodyYmm) + Math.abs(mil.bodyYmm - spec.bodyXmm);
    if (Math.min(dx + dy, rotated) > 1.2) {
      conflict('mil-body-mismatch', 'warning', `MIL outline ${mil.bodyXmm.toFixed(2)}×${mil.bodyYmm.toFixed(2)} mm differs from resolved body ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm.`, 'standard-table');
    }
    if (mil.passiveKind === 'tantalum' && spec.passiveKind === 'tantalum' && Math.min(dx + dy, rotated) > 0.8) {
      conflict('tantalum-case', 'warning', 'Resolved tantalum body differs from MIL case outline; check CWR style/case mapping.', 'standard-table');
    }
  }
  if (pkgParsed?.pinCount && input.pinCount && pkgParsed.pinCount !== input.pinCount) {
    conflict('pin-count', 'info', `Package-name pin count ${pkgParsed.pinCount} differs from IPC pin count ${input.pinCount}; IPC count used.`, 'parsed-name');
  }
  if (mil?.pinCount && input.pinCount && mil.pinCount !== input.pinCount) {
    conflict('mil-pin-count', 'warning', `MIL outline expects ${mil.pinCount} pins/pads but IPC has ${input.pinCount}.`, 'standard-table');
  }
  if (pkgParsed?.pitchMm && spec.family !== 'chip' && spec.family !== 'polarized-chip') {
    const delta = Math.abs(pkgParsed.pitchMm - spec.pitchMm) / Math.max(pkgParsed.pitchMm, 0.01);
    if (delta > 0.08) {
      conflict('pitch', 'info', `Package-name pitch ${pkgParsed.pitchMm.toFixed(3)} mm differs from resolved/IPC pitch ${spec.pitchMm.toFixed(3)} mm.`, 'parsed-name');
    }
  }
  const recognizedOnly = decoders.filter((d) => d.provenance === 'recognized-only' && d.kind !== '5962');
  if (recognizedOnly.length && dimensionProvenance === 'extrapolated-prior') {
    conflict('recognized-only-outline', 'info',
      `${recognizedOnly.map((d) => d.designation).join('; ')} recognized without a known outline and dimensions are an extrapolated prior; acknowledge or verify against the slash sheet/datasheet.`,
      'recognized-only');
  }

  // --- pad span vs body + lead -------------------------------------------
  const leadAxes = {
    x: ['ceramic-flatpack', 'flatpack', 'ceramic-qfp', 'qfp', 'soic', 'dip', 'ceramic-dip'].includes(spec.family),
    y: ['ceramic-qfp', 'qfp'].includes(spec.family),
  };
  const leadLen = spec.leadLengthMm ?? 0;
  if (spec.leadSpanXmm && leadAxes.x && leadLen > 0) {
    const expected = spec.bodyXmm + leadLen * 2;
    if (Math.abs(spec.leadSpanXmm - expected) > Math.max(0.8, expected * 0.2)) {
      conflict('lead-span-mismatch', 'warning', `Lead span X ${spec.leadSpanXmm.toFixed(2)} mm disagrees with body + 2×installed lead (${expected.toFixed(2)} mm).`, 'parsed-name');
    }
  }
  if (spec.leadSpanYmm && leadAxes.y && leadLen > 0) {
    const expected = spec.bodyYmm + leadLen * 2;
    if (Math.abs(spec.leadSpanYmm - expected) > Math.max(0.8, expected * 0.2)) {
      conflict('lead-span-mismatch', 'warning', `Lead span Y ${spec.leadSpanYmm.toFixed(2)} mm disagrees with body + 2×installed lead (${expected.toFixed(2)} mm).`, 'parsed-name');
    }
  }
  const pads = (spec.pinPositions ?? []).filter((p) => !/^(EP|THERM|EXPOSED)/i.test(p.number));
  if (pads.length >= 2) {
    const span = (axis: 'xMm' | 'yMm', size: 'widthMm' | 'heightMm') => {
      const lo = Math.min(...pads.map((p) => p[axis] - (p[size] ?? 0) / 2));
      const hi = Math.max(...pads.map((p) => p[axis] + (p[size] ?? 0) / 2));
      return hi - lo;
    };
    const padSpanX = span('xMm', 'widthMm');
    const padSpanY = span('yMm', 'heightMm');
    addEvidence('Pad span',
      `IPC pad outer span ${padSpanX.toFixed(2)}×${padSpanY.toFixed(2)} mm vs body ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm${leadLen ? ` + installed lead ${leadLen.toFixed(2)} mm` : ''}`,
      'ipc-geometry', 0.2);
    const envelopeX = spec.bodyXmm + (leadAxes.x ? leadLen * 2 : 0);
    const envelopeY = spec.bodyYmm + (leadAxes.y ? leadLen * 2 : 0);
    const over = (pad: number, env: number) => pad - env;
    const worstOver = Math.max(over(padSpanX, envelopeX), over(padSpanY, envelopeY));
    const worstEnv = Math.max(envelopeX, envelopeY);
    if (worstOver > Math.max(2, worstEnv * 0.4)) {
      conflict('pad-span-mismatch', 'error', `IPC pad span ${padSpanX.toFixed(2)}×${padSpanY.toFixed(2)} mm far exceeds body+lead envelope ${envelopeX.toFixed(2)}×${envelopeY.toFixed(2)} mm; check units/scale or package assignment.`, 'ipc-geometry');
    } else if (worstOver > Math.max(0.7, worstEnv * 0.15)) {
      conflict('pad-span-mismatch', 'warning', `IPC pad span ${padSpanX.toFixed(2)}×${padSpanY.toFixed(2)} mm exceeds body+lead envelope ${envelopeX.toFixed(2)}×${envelopeY.toFixed(2)} mm; leads may not land on pads.`, 'ipc-geometry');
    }
    if (spec.pinCount > 4 && padSpanX < spec.bodyXmm * 0.5 && padSpanY < spec.bodyYmm * 0.5) {
      conflict('pad-span-too-small', 'warning', `IPC pad span ${padSpanX.toFixed(2)}×${padSpanY.toFixed(2)} mm is far smaller than the body ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm; check units/scale.`, 'ipc-geometry');
    }
  }

  // --- pin-1 quadrant ------------------------------------------------------
  if (spec.pinCount > 2 && spec.family !== 'testpoint' && !spec.pinOne && !spec.pinPositions?.length) {
    conflict('pin1-unknown', 'info', 'Pin-1 location not present in IPC geometry; marker uses family default.', 'ipc-geometry');
  }
  if (spec.pinOne && Math.abs(spec.pinOne.x) < 0.25 && Math.abs(spec.pinOne.y) < 0.25 && spec.pinCount > 4) {
    conflict('pin1-center', 'warning', 'Pin-1 normalized position is near body center; check pad-to-pin mapping.', 'ipc-geometry');
  } else if (spec.pinOne && spec.pinCount > 4
    && ['ceramic-flatpack', 'flatpack', 'ceramic-qfp', 'qfp', 'soic', 'plcc', 'lcc', 'dip', 'ceramic-dip'].includes(spec.family)
    && Math.max(Math.abs(spec.pinOne.x), Math.abs(spec.pinOne.y)) < 0.5) {
    conflict('pin1-not-at-corner', 'warning', `Pin-1 quadrant is ${pinOneQuadrant(spec.pinOne)} but a perimeter package pin 1 should sit near a corner/end; check pad-to-pin mapping or rotation.`, 'ipc-geometry');
  }
  const pinOnePad = pads.find((p) => p.number === '1');
  if (spec.pinOne && pinOnePad && pads.length >= 4) {
    const maxX = Math.max(...pads.map((p) => Math.abs(p.xMm)), 0.01);
    const maxY = Math.max(...pads.map((p) => Math.abs(p.yMm)), 0.01);
    const padNorm = { x: pinOnePad.xMm / maxX, y: pinOnePad.yMm / maxY };
    const signMismatch = (a: number, b: number) => Math.abs(a) > 0.25 && Math.abs(b) > 0.25 && Math.sign(a) !== Math.sign(b);
    if (signMismatch(spec.pinOne.x, padNorm.x) || signMismatch(spec.pinOne.y, padNorm.y)) {
      conflict('pin1-quadrant-mismatch', 'warning', `Pin-1 quadrant ${pinOneQuadrant(spec.pinOne)} disagrees with IPC pin-1 pad quadrant ${pinOneQuadrant(padNorm)}; check rotation/mirroring.`, 'ipc-geometry');
    }
  }

  // --- tantalum / diode polarity ------------------------------------------
  const polarizedKind = spec.passiveKind === 'tantalum' || spec.passiveKind === 'diode'
    || spec.passiveKind === 'melf' || spec.family === 'electrolytic';
  if (polarizedKind && spec.polarized !== true) {
    conflict('polarity-unmarked', 'warning', `${spec.passiveKind ?? 'electrolytic'} part resolved without polarity marking; model may omit the +/cathode band.`, 'standard-table');
  }
  if (spec.passiveKind === 'tantalum' && spec.family !== 'polarized-chip') {
    conflict('polarity-unmarked', 'warning', `Tantalum resolved as family "${spec.family}" instead of polarized-chip; polarity marking may be missing.`, 'standard-table');
  }
  const pinLabels = (spec.pinPositions ?? []).map((p) => p.number.toUpperCase());
  const hasPolarityLabel = pinLabels.some((n) => ['+', '-', 'A', 'K', 'ANODE', 'CATHODE'].includes(n));
  if (hasPolarityLabel && spec.polarized !== true && !polarizedKind) {
    conflict('polarity-label-mismatch', 'warning', 'IPC pin labels carry polarity (+/−/A/K) but the resolved package is not polarized.', 'ipc-geometry');
  } else if (polarizedKind && pinLabels.length >= 2 && !hasPolarityLabel
    && pinLabels.every((n) => /^\d+$/.test(n))) {
    conflict('polarity-pin-mapping-unknown', 'info', 'Polarized part has numeric-only IPC pin labels; anode/cathode (or +) pin mapping is not assumed from pin numbers — verify against the datasheet.', 'ipc-geometry');
  }

  // --- exposed pad ---------------------------------------------------------
  if (spec.exposedPadXmm && spec.exposedPadYmm) {
    if (spec.exposedPadXmm > spec.bodyXmm || spec.exposedPadYmm > spec.bodyYmm) {
      conflict('exposed-pad-oversize', 'error', `Exposed pad ${spec.exposedPadXmm.toFixed(2)}×${spec.exposedPadYmm.toFixed(2)} mm is larger than the body ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm.`, 'ipc-geometry');
    } else if ((spec.exposedPadXmm * spec.exposedPadYmm) / Math.max(spec.bodyXmm * spec.bodyYmm, 0.01) > 0.9) {
      conflict('exposed-pad-oversize', 'warning', 'Exposed pad covers >90% of the body footprint; check EP dimensions.', 'ipc-geometry');
    }
    if (spec.family === 'chip' || spec.family === 'polarized-chip') {
      conflict('exposed-pad-unexpected', 'info', 'Chip package carries exposed-pad dimensions; verify they are not termination dimensions misread as an EP.', 'ipc-geometry');
    }
  } else {
    const centerPads = (spec.pinPositions ?? []).filter((p) =>
      Math.abs(p.xMm) < spec.bodyXmm * 0.15 && Math.abs(p.yMm) < spec.bodyYmm * 0.15
      && (p.widthMm ?? 0) * (p.heightMm ?? 0) > spec.bodyXmm * spec.bodyYmm * 0.08);
    if (centerPads.length && spec.pinCount > 4) {
      conflict('exposed-pad-unmodeled', 'warning', 'IPC geometry has a large center pad but the spec has no exposed-pad dimensions; thermal pad may be unmodeled.', 'ipc-geometry');
    } else if (spec.family === 'qfn' && spec.pinCount >= 8) {
      conflict('exposed-pad-unknown', 'info', 'QFN/DFN resolved without exposed-pad dimensions; many such parts have a thermal EP — acknowledge if this one does not.', 'parsed-name');
    }
  }

  // --- seated / placeholder height ----------------------------------------
  const heightText = `${dimensionSource} ${spec.evidence.join(' ')}`.toLowerCase();
  const placeholderHeight = /placeholder/.test(heightText)
    || (spec.bodyZmm >= 0.2 && spec.bodyZmm <= 0.3
      && !['chip', 'polarized-chip', 'testpoint', 'qfn', 'lga', 'bga'].includes(spec.family));
  if (placeholderHeight && spec.family !== 'testpoint') {
    conflict('placeholder-height', 'warning', `Seated height ${spec.bodyZmm.toFixed(2)} mm looks like an exporter placeholder (e.g. nominal 0.254 mm), not a package height.`, dimensionProvenance);
  } else if (dimensionProvenance === 'extrapolated-prior' && spec.family !== 'testpoint') {
    conflict('dimension-extrapolated', 'info', `Dimensions come from an extrapolated prior (${dimensionSource}), not a standard outline, parsed name, or IPC geometry.`, 'extrapolated-prior');
  }
  if ((spec.family === 'ceramic-flatpack' || spec.family === 'ceramic-qfp') && spec.bodyZmm < 1.5) {
    conflict('seated-height', 'warning', `Ceramic package seated height ${spec.bodyZmm.toFixed(2)} mm looks too low; check placeholder height.`, dimensionProvenance);
  }
  if (spec.bodyZmm > 25) {
    conflict('seated-height-high', 'warning', `Seated height ${spec.bodyZmm.toFixed(2)} mm is implausible for this package family.`, dimensionProvenance);
  }
  const heightRange: Partial<Record<PackageSpec['family'], [number, number]>> = {
    qfn: [0.35, 1.8], soic: [0.8, 3.2], plcc: [3.0, 5.5], lcc: [1.2, 4.0],
    'polarized-chip': [0.6, 5.0], cga: [1.8, 7.0], lga: [0.5, 4.0], bga: [0.5, 3.5],
  };
  const range = heightRange[spec.family];
  if (range && (spec.bodyZmm < range[0] || spec.bodyZmm > range[1]) && !placeholderHeight) {
    conflict('seated-height-range', 'warning', `Seated height ${spec.bodyZmm.toFixed(2)} mm is outside the plausible ${range[0]}–${range[1]} mm range for ${spec.family}.`, dimensionProvenance);
  }
  if (spec.confidence < 0.55 && spec.family !== 'testpoint') {
    conflict('low-confidence', 'warning', `Package resolution confidence is low (${spec.confidence.toFixed(2)}); manual model mapping recommended.`, dimensionProvenance);
  }

  // --- weighted confidence --------------------------------------------------
  const decoderScore = decoders.some((d) => d.knownOutline) ? 0.95
    : decoders.some((d) => d.provenance !== 'vendor-name') ? 0.72 : 0.45;
  const dimensionScore = {
    'standard-table': 0.95, 'ipc-geometry': 0.9, 'parsed-name': 0.85,
    'extrapolated-prior': 0.45, 'recognized-only': 0.55, 'vendor-name': 0.5,
    'chosen-model': 0.6, unknown: 0.5,
  }[dimensionProvenance];
  const geometryScore = spec.family === 'testpoint' ? 0.9
    : spec.pinPositions?.length ? 0.95
    : spec.pinOne || (spec.rows && spec.cols) ? 0.82 : 0.45;
  const chosenScore = /vault|local/i.test(chosenSource) ? 0.95
    : /kicad.*exact|exact/i.test(chosenSource) ? 0.9
    : /close equivalent|equivalent|alias/i.test(chosenSource) ? 0.8
    : /proxy/i.test(chosenSource) ? 0.45
    : /generic|placeholder|unresolved|not resolved/i.test(chosenSource) ? 0.4
    : /procedural|generated|kicad/i.test(chosenSource) ? 0.75 : 0.55;
  const factors: Array<Omit<ConfidenceFactor, 'contribution'>> = [
    { factor: 'spec-resolution', weight: 0.35, score: spec.confidence, detail: `resolver confidence ${spec.confidence.toFixed(2)} (${spec.confidenceLabel})` },
    { factor: 'decoder-agreement', weight: 0.25, score: decoderScore, detail: decoders.map((d) => `${d.kind}:${d.provenance}`).join(', ') },
    { factor: 'dimension-provenance', weight: 0.2, score: dimensionScore, detail: `${dimensionSource} [${dimensionProvenance}]` },
    { factor: 'ipc-geometry', weight: 0.1, score: geometryScore, detail: spec.pinPositions?.length ? `${spec.pinPositions.length} pad positions` : 'no pad positions' },
    { factor: 'chosen-source', weight: 0.1, score: chosenScore, detail: chosenSource },
  ];
  const penalty = Math.min(0.45, conflicts.reduce((sum, c) =>
    sum + (c.severity === 'error' ? 0.18 : c.severity === 'warning' ? 0.07 : 0.02), 0));
  const confidenceBreakdown: ConfidenceFactor[] = [
    ...factors.map((f) => ({ ...f, contribution: f.weight * f.score })),
    {
      factor: 'conflict-penalty', weight: 1, score: 0, contribution: -penalty,
      detail: `${conflicts.length} conflict(s): ${conflicts.map((c) => `${c.severity}/${c.code}`).join(', ') || 'none'}`,
    },
  ];
  const confidence = Math.max(0.05, Math.min(0.99,
    confidenceBreakdown.reduce((sum, f) => sum + f.contribution, 0)));

  const sortedConflicts = [...conflicts].sort((a, b) => b.severityScore - a.severityScore);
  const maxSeverity: MaxSeverity = sortedConflicts[0]?.severity ?? 'none';
  const recommendedAction: RecommendedAction = sortedConflicts[0]?.recommendedAction ?? 'accept';
  const provenance = [...new Set<ProvenanceLabel>([
    dimensionProvenance, ...decoders.map((d) => d.provenance),
    ...(spec.pinPositions?.length ? ['ipc-geometry' as ProvenanceLabel] : []),
  ])];

  return {
    standard: standardFor(part, pkg, spec, decoders),
    designation: spec.canonicalDesignation ?? summarizePackageSpec(spec),
    confidence,
    dimensionSource,
    chosenSource,
    evidence: evidenceItems.map((e) => `${e.label}: ${e.detail}`),
    conflicts,
    decoders,
    evidenceItems,
    confidenceBreakdown,
    confidenceLabel: confidence >= 0.8 ? 'high' : confidence >= 0.55 ? 'medium' : 'low',
    dimensionProvenance,
    provenance,
    maxSeverity,
    severityScore: Math.min(100, conflicts.reduce((sum, c) => sum + c.severityScore, 0)),
    recommendedAction,
    recommendedActionText: ACTION_TEXT[recommendedAction],
    activeConflicts: conflicts,
    waivedConflicts: [],
  };
}

export function formatPackageVerificationText(v: PackageVerification): string {
  return [
    `Standard: ${v.standard}`,
    `Designation: ${v.designation}`,
    `Verifier confidence: ${v.confidence.toFixed(2)}; dimension source: ${v.dimensionSource}; chosen source: ${v.chosenSource}`,
    `Confidence label: ${v.confidenceLabel}; dimension provenance: ${v.dimensionProvenance}; provenance: ${v.provenance.join(', ')}`,
    `Max severity: ${v.maxSeverity}; severity score: ${v.severityScore}; recommended action: ${v.recommendedAction} — ${v.recommendedActionText}`,
    ...v.confidenceBreakdown.map((f) =>
      `Confidence factor: ${f.factor} weight=${f.weight.toFixed(2)} score=${f.score.toFixed(2)} contribution=${f.contribution >= 0 ? '+' : ''}${f.contribution.toFixed(3)} (${f.detail})`),
    ...v.evidence.map((e) => `Evidence: ${e}`),
    ...v.conflicts.map((c) =>
      `Conflict [${c.severity}/${c.code}] score=${c.severityScore} action=${c.recommendedAction}${c.waived ? ' WAIVED' : ''}: ${c.message}`),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Waivers / acknowledgement (per package group, persisted)
// ---------------------------------------------------------------------------

export const PACKAGE_VERIFIER_WAIVER_STORAGE_KEY = 'pcb3d-package-verifier-waivers-v1';

export interface PackageVerifierWaiver {
  /** Stable group key (modelDiagnostics group.key). */
  groupKey: string;
  packageName?: string;
  /** Conflict codes waived; empty/omitted waives every conflict in the group. */
  conflictCodes?: string[];
  note?: string;
  acknowledgedAt: string;
  acknowledgedBy?: string;
  expiresAt?: string;
}

export interface WaiverStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultWaiverStorage(): WaiverStorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadPackageVerifierWaivers(
  storage: WaiverStorageLike | null = defaultWaiverStorage(),
): PackageVerifierWaiver[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(PACKAGE_VERIFIER_WAIVER_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((w): w is PackageVerifierWaiver =>
      Boolean(w) && typeof w === 'object'
      && typeof (w as PackageVerifierWaiver).groupKey === 'string'
      && typeof (w as PackageVerifierWaiver).acknowledgedAt === 'string');
  } catch {
    return [];
  }
}

export function savePackageVerifierWaivers(
  waivers: readonly PackageVerifierWaiver[],
  storage: WaiverStorageLike | null = defaultWaiverStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PACKAGE_VERIFIER_WAIVER_STORAGE_KEY, JSON.stringify(waivers));
    return true;
  } catch {
    return false;
  }
}

/** Acknowledge/waive a package group; replaces any waiver for that group. */
export function acknowledgePackageGroup(
  groupKey: string,
  options: {
    packageName?: string;
    conflictCodes?: string[];
    note?: string;
    acknowledgedBy?: string;
    expiresAt?: string;
    now?: Date;
  } = {},
  storage: WaiverStorageLike | null = defaultWaiverStorage(),
): PackageVerifierWaiver[] {
  const waiver: PackageVerifierWaiver = {
    groupKey,
    packageName: options.packageName,
    conflictCodes: options.conflictCodes?.length ? [...options.conflictCodes] : undefined,
    note: options.note,
    acknowledgedBy: options.acknowledgedBy,
    expiresAt: options.expiresAt,
    acknowledgedAt: (options.now ?? new Date()).toISOString(),
  };
  const next = [...loadPackageVerifierWaivers(storage).filter((w) => w.groupKey !== groupKey), waiver];
  savePackageVerifierWaivers(next, storage);
  return next;
}

export function clearPackageGroupWaiver(
  groupKey: string,
  storage: WaiverStorageLike | null = defaultWaiverStorage(),
): PackageVerifierWaiver[] {
  const next = loadPackageVerifierWaivers(storage).filter((w) => w.groupKey !== groupKey);
  savePackageVerifierWaivers(next, storage);
  return next;
}

export function findPackageWaiver(
  waivers: readonly PackageVerifierWaiver[],
  groupKey: string,
  now: Date = new Date(),
): PackageVerifierWaiver | undefined {
  return waivers.find((w) => w.groupKey === groupKey
    && (!w.expiresAt || new Date(w.expiresAt).getTime() > now.getTime()));
}

export function isConflictWaived(
  conflict: PackageVerificationConflict,
  waiver: PackageVerifierWaiver | undefined,
): boolean {
  if (!waiver) return false;
  return !waiver.conflictCodes?.length || waiver.conflictCodes.includes(conflict.code);
}

/**
 * Return a copy of the verification with waived conflicts marked. Conflicts
 * stay in `conflicts` (audit trail); `activeConflicts`/`waivedConflicts`,
 * severity score, max severity, and recommended action reflect only the
 * active set. Confidence is left as computed (waiving is acknowledgement,
 * not evidence the outline is right).
 */
export function applyPackageWaiver(
  verification: PackageVerification,
  waiver: PackageVerifierWaiver | undefined,
): PackageVerification {
  if (!waiver) return verification;
  const conflicts = verification.conflicts.map((c) =>
    isConflictWaived(c, waiver) ? { ...c, waived: true } : { ...c, waived: false });
  const activeConflicts = conflicts.filter((c) => !c.waived);
  const waivedConflicts = conflicts.filter((c) => c.waived);
  const sortedActive = [...activeConflicts].sort((a, b) => b.severityScore - a.severityScore);
  const recommendedAction: RecommendedAction = sortedActive[0]?.recommendedAction ?? 'accept';
  return {
    ...verification,
    conflicts,
    activeConflicts,
    waivedConflicts,
    maxSeverity: sortedActive[0]?.severity ?? 'none',
    severityScore: Math.min(100, activeConflicts.reduce((sum, c) => sum + c.severityScore, 0)),
    recommendedAction,
    recommendedActionText: ACTION_TEXT[recommendedAction],
  };
}

// ---------------------------------------------------------------------------
// Conflicts-only filtering
// ---------------------------------------------------------------------------

export interface ConflictsOnlyOptions {
  /** Include groups whose conflicts are all waived. Default false. */
  includeWaived?: boolean;
  minSeverity?: ConflictSeverity;
}

const SEVERITY_RANK: Readonly<Record<ConflictSeverity, number>> = { info: 1, warning: 2, error: 3 };

export function hasActiveConflicts(
  verification: PackageVerification,
  options: ConflictsOnlyOptions = {},
): boolean {
  const pool = options.includeWaived ? verification.conflicts : verification.activeConflicts;
  const min = options.minSeverity ? SEVERITY_RANK[options.minSeverity] : 1;
  return pool.some((c) => SEVERITY_RANK[c.severity] >= min);
}

/** Generic conflicts-only filter for any rows carrying a verification. */
export function filterConflictsOnly<T extends { verification: PackageVerification }>(
  rows: readonly T[],
  options: ConflictsOnlyOptions = {},
): T[] {
  return rows.filter((row) => hasActiveConflicts(row.verification, options));
}

// ---------------------------------------------------------------------------
// Export (CSV / JSON / Markdown)
// ---------------------------------------------------------------------------

export interface PackageVerificationExportRow {
  packageName: string;
  partNumbers?: readonly string[];
  componentCount?: number;
  refDes?: readonly string[];
  groupKey?: string;
  verification: PackageVerification;
}

function exportRecord(row: PackageVerificationExportRow) {
  const v = row.verification;
  return {
    packageName: row.packageName,
    groupKey: row.groupKey ?? '',
    partNumbers: [...(row.partNumbers ?? [])],
    componentCount: row.componentCount ?? '',
    refDes: [...(row.refDes ?? [])],
    standard: v.standard,
    designation: v.designation,
    confidence: Number(v.confidence.toFixed(3)),
    confidenceLabel: v.confidenceLabel,
    dimensionSource: v.dimensionSource,
    dimensionProvenance: v.dimensionProvenance,
    provenance: v.provenance,
    chosenSource: v.chosenSource,
    maxSeverity: v.maxSeverity,
    severityScore: v.severityScore,
    recommendedAction: v.recommendedAction,
    recommendedActionText: v.recommendedActionText,
    decoders: v.decoders.map((d) => ({
      kind: d.kind, designation: d.designation, standard: d.standard,
      provenance: d.provenance, knownOutline: d.knownOutline,
      confidence: d.confidence, detail: d.detail, fields: d.fields,
    })),
    confidenceBreakdown: v.confidenceBreakdown,
    evidence: v.evidence,
    conflicts: v.conflicts.map((c) => ({
      code: c.code, severity: c.severity, severityScore: c.severityScore,
      recommendedAction: c.recommendedAction, provenance: c.provenance ?? '',
      waived: Boolean(c.waived), message: c.message,
    })),
    activeConflictCount: v.activeConflicts.length,
    waivedConflictCount: v.waivedConflicts.length,
  };
}

export function exportPackageVerificationsJson(
  rows: readonly PackageVerificationExportRow[],
): string {
  return JSON.stringify({
    format: 'pcb3d-package-verifier',
    version: 2,
    groups: rows.map(exportRecord),
  }, null, 2);
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function exportPackageVerificationsCsv(
  rows: readonly PackageVerificationExportRow[],
): string {
  const header = [
    'packageName', 'groupKey', 'partNumbers', 'componentCount', 'refDes',
    'standard', 'designation', 'confidence', 'confidenceLabel',
    'dimensionSource', 'dimensionProvenance', 'provenance', 'chosenSource',
    'maxSeverity', 'severityScore', 'recommendedAction',
    'activeConflicts', 'waivedConflicts', 'conflictCodes', 'conflictMessages',
    'decoders', 'evidence',
  ];
  const lines = [header.join(',')];
  for (const row of rows) {
    const r = exportRecord(row);
    lines.push([
      r.packageName, r.groupKey, r.partNumbers.join('; '), r.componentCount,
      r.refDes.join('; '), r.standard, r.designation, r.confidence,
      r.confidenceLabel, r.dimensionSource, r.dimensionProvenance,
      r.provenance.join('; '), r.chosenSource, r.maxSeverity, r.severityScore,
      r.recommendedAction, r.activeConflictCount, r.waivedConflictCount,
      r.conflicts.map((c) => `${c.severity}/${c.code}${c.waived ? ' (waived)' : ''}`).join('; '),
      r.conflicts.map((c) => c.message).join(' | '),
      r.decoders.map((d) => `${d.kind}:${d.designation} [${d.provenance}]`).join('; '),
      r.evidence.join(' | '),
    ].map(csvCell).join(','));
  }
  return lines.join('\n');
}

function mdCell(value: string | number): string {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function exportPackageVerificationsMarkdown(
  rows: readonly PackageVerificationExportRow[],
): string {
  const lines = [
    '# Package verifier report',
    '',
    '| Package | × | Standard | Designation | Confidence | Provenance | Max severity | Score | Action | Conflicts |',
    '|---|---:|---|---|---:|---|---|---:|---|---|',
  ];
  for (const row of rows) {
    const r = exportRecord(row);
    lines.push(`| ${[
      mdCell(r.packageName), r.componentCount, mdCell(r.standard),
      mdCell(r.designation), r.confidence.toFixed(2),
      mdCell(r.provenance.join(', ')), r.maxSeverity, r.severityScore,
      r.recommendedAction,
      mdCell(r.conflicts.map((c) => `${c.severity}/${c.code}${c.waived ? ' (waived)' : ''}`).join('; ') || 'none'),
    ].join(' | ')} |`);
  }
  for (const row of rows) {
    const r = exportRecord(row);
    lines.push('', `## ${r.packageName}`, '',
      `- Part numbers: ${r.partNumbers.join(', ') || '-'}`,
      `- Chosen source: ${r.chosenSource}`,
      `- Dimension source: ${r.dimensionSource} [${r.dimensionProvenance}]`,
      `- Recommended action: ${r.recommendedAction} — ${r.recommendedActionText}`,
      '- Decoders:',
      ...r.decoders.map((d) => `  - ${d.kind}: ${d.designation} [${d.provenance}${d.knownOutline ? ', known outline' : ''}] — ${d.detail}`),
      '- Evidence:',
      ...r.evidence.map((e) => `  - ${e}`),
      '- Conflicts:',
      ...(r.conflicts.length
        ? r.conflicts.map((c) => `  - [${c.severity}/${c.code}] score=${c.severityScore} action=${c.recommendedAction}${c.waived ? ' WAIVED' : ''}: ${c.message}`)
        : ['  - none']));
  }
  return lines.join('\n');
}
