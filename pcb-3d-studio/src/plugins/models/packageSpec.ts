import type { IpcPackageDefinition } from '../../core/ipcGeometryParser';
import type {
  LeadForm,
  PackageFamily,
  PackageMaterial,
  PackagePinPosition,
  PackageResolveInput,
  PackageSpec,
  PassiveKind,
} from './packageSpecTypes';
import { CDR_CASES, DISCRETE_OUTLINES } from './milOutlines';

export type {
  LeadForm,
  PackageFamily,
  PackageMaterial,
  PackagePinPosition,
  PackageResolveInput,
  PackageSpec,
  PassiveKind,
};

type PartialSpec = Partial<PackageSpec> & { evidence: string[] };

/** Single place mapping the human dimensionSource label to typed
 *  provenance; all other control flow uses the typed value. */
export function classifyDimensionSource(
  source: string | undefined,
): PackageSpec['dimensionProvenance'] {
  if (!source) return 'inferred';
  if (source.startsWith('IPC placeholder')) return 'placeholder';
  if (source.startsWith('IPC')) return 'ipc';
  if (source.startsWith('parsed-name')) return 'parsed';
  if (source.startsWith('JEDEC/MIL reference') || source.startsWith('standard-table')) return 'standard';
  return 'inferred';
}

const CHIP_DIMS_MM: Readonly<Record<string, [number, number, number]>> = {
  '01005': [0.4, 0.2, 0.2],
  '0201': [0.6, 0.3, 0.3],
  '0402': [1.0, 0.5, 0.45],
  '0603': [1.6, 0.8, 0.8],
  '0805': [2.0, 1.25, 0.9],
  '1206': [3.2, 1.6, 1.0],
  '1210': [3.2, 2.5, 1.1],
  '1806': [4.5, 1.6, 1.1],
  '1812': [4.5, 3.2, 1.2],
  '1825': [4.5, 6.4, 1.2],
  '2010': [5.0, 2.5, 1.1],
  '2220': [5.6, 5.0, 1.2],
  '2512': [6.3, 3.2, 1.2],
};

const METRIC_TO_EIA: Readonly<Record<string, string>> = {
  '0402': '01005',
  '0603': '0201',
  '1005': '0402',
  '1608': '0603',
  '2012': '0805',
  '3216': '1206',
  '3225': '1210',
  '4516': '1806',
  '4532': '1812',
  '5025': '2010',
  '5650': '2220',
  '6332': '2512',
};


const RESISTOR_HEIGHT_MM: Readonly<Record<string, number>> = {
  '01005': 0.2, '0201': 0.3, '0402': 0.38, '0603': 0.46, '0805': 0.56,
  '1206': 0.56, '1210': 0.56, '1806': 0.56, '1812': 0.64, '2010': 0.64,
  '2220': 0.64, '2512': 0.64,
};
const MLCC_HEIGHT_MM: Readonly<Record<string, number>> = {
  '0402': 0.5, '0603': 0.8, '0805': 1.25, '1206': 1.6, '1210': 1.8,
  '1812': 2.5, '2220': 2.5,
};
// CWR11 is the metric/EIA-case style. CWR06/09/19/29 use the narrower
// MIL-PRF-55365 molded-case outlines below; do not conflate the two.
const TANTALUM_CASES: Readonly<Record<string, [number, number, number, number]>> = {
  A: [3.2, 1.6, 1.6, 0.8],
  B: [3.5, 2.8, 1.9, 0.8],
  C: [6.0, 3.2, 2.5, 1.3],
  D: [7.3, 4.3, 2.8, 1.3],
  H: [7.24, 3.81, 2.79, 1.27],
};
const CWR_MIL_CASES: Readonly<Record<string, [number, number, number, number]>> = {
  A: [2.54, 1.27, 1.27, 0.76],
  B: [3.81, 1.27, 1.27, 0.76],
  C: [5.08, 1.27, 1.27, 0.76],
  D: [3.81, 2.54, 1.27, 0.76],
  E: [5.08, 2.54, 1.27, 0.76],
  F: [5.59, 3.43, 1.78, 0.76],
  G: [6.73, 2.79, 2.79, 1.27],
  H: [7.24, 3.81, 2.79, 1.27],
  X: [6.93, 5.41, 2.74, 1.19],
};

function passiveKindFromText(text: string, refDes: string): PassiveKind | undefined {
  if (/MELF|DO[-_]?213/.test(text)) return 'melf';
  if (/CWR|CAPCWR|CAPMP|CAPPM|CAPP|TANT/.test(text)) return 'tantalum';
  if (/RESC|RESISTOR|(?:^|[_-])RM\d{4}/.test(text) || /^R\d/i.test(refDes)) return 'chip-resistor';
  if (/INDC|INDUCTOR/.test(text) || /^L\d/i.test(refDes)) return 'inductor';
  if (/DIODE|DIODFN/.test(text) || /^D\d/i.test(refDes)) return 'diode';
  if (/CAPC|CDR\d|MLCC/.test(text) || /^C\d/i.test(refDes)) return 'mlcc';
  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finitePositive(value: number | undefined | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function median(values: number[]): number | undefined {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function normalizeName(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[µμ]/g, 'U')
    .replace(/\s+/g, '_');
}

function pitchFromCode(code: string): number {
  const value = Number(code);
  if (code === '63') return 0.635;
  if (code === '127') return 1.27;
  return value / 100;
}

function dimensionFromCode(code: string): number {
  return Number(code) / 100;
}

function explicitDimensions(text: string): { x: number; y: number } | undefined {
  const match = /(?:^|[^0-9])(\d+(?:\.\d+)?)\s*X\s*(\d+(?:\.\d+)?)(\s*MM)?(?=$|[^A-Z0-9])/.exec(text);
  if (!match) return undefined;
  const x = Number(match[1]);
  const y = Number(match[2]);
  // Bare NxN only when plausibly mm (QFN32_5X5); encoded 1015X751 needs MM.
  if (!match[3] && (x > 30 || y > 30 || !/(?:QFN|DFN|SON|WSON|LFCSP)/.test(text.slice(0, match.index)))) return undefined;
  return x > 0 && y > 0 ? { x, y } : undefined;
}

function explicitPitch(text: string, allowLargeMilPitch = false): number | undefined {
  const mil = /(\d+(?:\.\d+)?)\s*MIL(?=$|[^A-Z0-9])/.exec(text);
  if (mil) {
    const milValue = Number(mil[1]);
    const p = milValue * 0.0254;
    // A bare large mil token on an IC package is body width, not pitch
    // (SOP8_150MIL = 3.81 mm wide, 1.27 mm pitch). Only small mil values,
    // an explicit P/PITCH prefix, or a caller that knows mil means pitch
    // (headers: 100MIL = 2.54 mm) decode as pitch.
    const pitchPrefixed = /(?:^|[_-])P(?:ITCH)?[-_ ]?\d+(?:\.\d+)?\s*MIL(?=$|[^A-Z0-9])/.test(text);
    if ((allowLargeMilPitch || pitchPrefixed || milValue <= 80) && p >= 0.2 && p <= 5.08) return p;
  }
  const match = /(?:^|[_-])P(?:ITCH)?(\d+(?:\.\d+)?)\s*MM(?=$|[^A-Z0-9])/.exec(text);
  if (!match) return undefined;
  const pitch = Number(match[1]);
  return pitch >= 0.2 && pitch <= 5.08 ? pitch : undefined;
}

function pinCountFromName(text: string, familyPattern: string): number | undefined {
  // A number immediately followed by X is a dimension/grid axis
  // (BGA_25X25_1MM = 25×25 mm body, 1 mm pitch), not a pin count.
  const match = new RegExp(`${familyPattern}[-_ ]?(\\d{1,4})(?=$|[^0-9X])`).exec(text);
  if (!match) return undefined;
  const count = Number(match[1]);
  return count >= 2 && count <= 2500 ? count : undefined;
}

function parseChipName(text: string, refDes: string, context = ''): PartialSpec | null {
  const ipc = /^(CAPCAV|CAPCAF|CAPCWR|CAPPM|CAPPC|CAPCP|CAPMP|CAPM|CAPC|RESC|INDC)(\d{3,4})X(\d{2,4})(?:X(\d{2,4}))?(?:L(\d{2,3})(?:X(\d{2,3}))?)?([LMN])?(?=$|[_-])/.exec(text);
  if (ipc) {
    const prefix = ipc[1];
    let bodyX: number;
    let bodyY: number;
    let bodyZ: number;
    if (ipc[4]) {
      bodyX = dimensionFromCode(ipc[2]);
      bodyY = dimensionFromCode(ipc[3]);
      bodyZ = dimensionFromCode(ipc[4]);
    } else if (ipc[2].length === 4) {
      bodyX = Number(ipc[2].slice(0, 2)) / 10;
      bodyY = Number(ipc[2].slice(2)) / 10;
      bodyZ = dimensionFromCode(ipc[3]);
    } else {
      return null;
    }
    const passiveKind = passiveKindFromText(`${text} ${context}`, refDes) ??
      (prefix.startsWith('CAPM') || prefix === 'CAPCWR' ? 'tantalum' :
        prefix === 'RESC' ? 'chip-resistor' : prefix === 'INDC' ? 'inductor' : 'mlcc');
    const polarized = passiveKind === 'tantalum' || prefix.startsWith('CAPP') || prefix === 'CAPMP';
    return {
      family: polarized ? 'polarized-chip' : 'chip',
      code: text.split(/[_-]/)[0],
      subtype: prefix,
      passiveKind,
      canonicalDesignation: `${passiveKind} ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm`,
      material: passiveKind === 'tantalum' ? 'tantalum' : 'ceramic',
      leadForm: 'chip-termination',
      bodyXmm: bodyX,
      bodyYmm: bodyY,
      bodyZmm: bodyZ,
      pinCount: 2,
      pitchMm: bodyX * 0.72,
      leadLengthMm: ipc[5] ? dimensionFromCode(ipc[5]) : undefined,
      leadWidthMm: ipc[6] ? dimensionFromCode(ipc[6]) : bodyY,
      polarized,
      confidence: 0.96,
      source: 'parsed-name',
      evidence: [
        `Decoded ${prefix} body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm` +
          (ipc[5] ? `, termination ${dimensionFromCode(ipc[5]).toFixed(2)} mm` : ''),
      ],
    };
  }

  const osc = /(?:OSC|XO|TCXO|VCXO)[-_ ]?(\d{4})/.exec(text);
  if (osc) {
    const bx = Number(osc[1].slice(0,2))/10, by = Number(osc[1].slice(2,4))/10;
    if (bx>0 && by>0) return { family:'chip', code:`OSC-${osc[1]}`, subtype:'oscillator',
      canonicalDesignation:'crystal oscillator', material:'ceramic', leadForm:'no-lead',
      bodyXmm:bx, bodyYmm:by, bodyZmm:1.0, pinCount:4, pitchMm:bx*0.6,
      confidence:0.88, source:'parsed-name', dimensionSource:'parsed-name',
      evidence:[`Oscillator footprint ${bx.toFixed(1)}x${by.toFixed(1)} mm`] };
  }
  const melf = /(?:DO[-_]?213(AA|AB)?|DIOMELF|MELF)(?:[-_]?(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)|(\d{4})(?:[MNL](?=$|[^A-Z0-9])|$|[^0-9]))?/.exec(text);
  if (melf) {
    const isDo213Ab = melf[1] === 'AB';
    const hasExplicitDims = Boolean(melf[2] && melf[3]);
    const hasMetricCode = Boolean(melf[4]);
    const MELF_CODES: Record<string, [number, number]> = {
      '0102': [2.2, 1.1], '0204': [3.6, 1.4], '0207': [3.6, 2.2], '0201': [2.2, 1.1],
    };
    const coded = hasMetricCode ? MELF_CODES[melf[4]] : undefined;
    const bodyX = hasExplicitDims ? Number(melf[2]) : coded ? coded[0]
      : hasMetricCode ? Number(melf[4].slice(0, 2)) / 10 : isDo213Ab ? 4.95 : 3.5;
    const crossSection = hasExplicitDims ? Number(melf[3]) : coded ? coded[1]
      : hasMetricCode ? Number(melf[4].slice(2, 4)) / 10 : isDo213Ab ? 2.54 : 1.6;
    const round = /CYLINDRICAL|ROUND[-_ ]?MELF|MELF[-_ ]?ROUND|DO[-_]?213[^A-Z0-9]*ROUND/.test(`${text} ${context}`);
    const leadLen = clamp(bodyX * 0.14, 0.42, 0.72);
    return {
      family: 'chip', code: round ? (isDo213Ab ? 'DO213AB' : 'DO213AA') : 'SQ-MELF',
      subtype: round ? 'round-melf' : 'square-melf', passiveKind: 'melf',
      canonicalDesignation: round ? 'round MELF diode' : 'square-MELF diode', material: 'ceramic',
      leadForm: 'chip-termination', bodyXmm: bodyX, bodyYmm: crossSection, bodyZmm: crossSection,
      pinCount: 2, pitchMm: bodyX * 0.72, leadLengthMm: leadLen, leadWidthMm: crossSection,
      polarized: true, confidence: 0.9, source: hasExplicitDims || hasMetricCode ? 'parsed-name' : 'standard-table',
      dimensionSource: hasExplicitDims || hasMetricCode ? 'parsed-name' : 'extrapolated prior',
      evidence: [round
        ? `Explicit cylindrical/round MELF designation (${bodyX.toFixed(2)}×${crossSection.toFixed(2)} mm); round body retained`
        : `Hi-rel default: square-MELF (${bodyX.toFixed(2)}×${crossSection.toFixed(2)} mm) with square end caps, hermetic cylindrical body, and cathode band`],
    };
  }
  const cwr = /CWR(06|09|11|19|29)?[-_ ]?(?:CASE[-_ ]?)?([A-HX])(?=$|[^A-Z0-9])/.exec(text);
  if (cwr) {
    const style = cwr[1] ?? '11';
    const table = style === '11' ? TANTALUM_CASES : CWR_MIL_CASES;
    const dims = table[cwr[2]];
    if (dims) {
      const [bodyX, bodyY, bodyZ, term] = dims;
      return {
        family: 'polarized-chip', code: `CWR${style}-CASE-${cwr[2]}`, subtype: `CWR${style}${cwr[2]}`,
        passiveKind: 'tantalum', canonicalDesignation: `CWR${style} tantalum Case ${cwr[2]}`,
        construction: style === '11' ? 'molded metric tantalum' : 'molded MIL tantalum, compliant terminations',
        material: 'tantalum', leadForm: 'chip-termination',
        bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: 2,
        pitchMm: bodyX * 0.72, leadLengthMm: term, leadWidthMm: bodyY,
        polarized: true, confidence: 0.94, source: 'standard-table',
        dimensionSource: style === '11' ? 'JEDEC/MIL reference (CWR11 metric case)' : 'JEDEC/MIL reference (MIL-PRF-55365 CWR case)',
        evidence: [`Matched CWR${style} Case ${cwr[2]} tantalum outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm`],
      };
    }
  }

  const metric = /(?:^|[_-])(0402|0603|1005|1608|2012|3216|3225|4516|4532|5025|5650|6332)METRIC(?=$|[^A-Z0-9])/.exec(text);
  const eia = metric
    ? METRIC_TO_EIA[metric[1]]
    : /(?:^|[^0-9])(01005|0201|0402|0603|0805|1206|1210|1806|1812|1825|2010|2220|2512)(?=$|[^0-9])/.exec(text)?.[1];
  if (eia && CHIP_DIMS_MM[eia]) {
    const [bodyX, bodyY, genericZ] = CHIP_DIMS_MM[eia];
    const passiveKind = passiveKindFromText(`${text} ${context}`, refDes) ?? 'mlcc';
    const bodyZ = passiveKind === 'chip-resistor'
      ? (RESISTOR_HEIGHT_MM[eia] ?? genericZ)
      : passiveKind === 'mlcc'
        ? (MLCC_HEIGHT_MM[eia] ?? genericZ)
        : genericZ;
    const polarized = passiveKind === 'tantalum' || /POLAR|CAPMP|CAPPC/.test(text);
    return {
      family: polarized ? 'polarized-chip' : 'chip',
      code: eia,
      subtype: eia,
      passiveKind,
      canonicalDesignation: `${passiveKind} EIA ${eia}`,
      material: passiveKind === 'tantalum' ? 'tantalum' : 'ceramic',
      leadForm: 'chip-termination',
      bodyXmm: bodyX,
      bodyYmm: bodyY,
      bodyZmm: bodyZ,
      pinCount: 2,
      pitchMm: bodyX * 0.72,
      leadLengthMm: bodyX * 0.22,
      leadWidthMm: bodyY,
      polarized,
      dimensionSource: 'standard-table (EIA chip outline)',
      confidence: metric ? 0.9 : 0.82,
      source: 'standard-table',
      evidence: [`Matched ${metric ? 'metric' : 'EIA'} ${passiveKind} size ${metric?.[1] ?? eia}; Reference & Guides height prior ${bodyZ.toFixed(2)} mm`],
    };
  }
  return null;
}




/**
 * Second verifier: decode standardized MIL part numbers independently of
 * the (often vendor-encoded) package name. Returns a partial spec when the
 * PIN determines the outline, or evidence-only when it identifies the
 * family but the case/outline is not encoded in the PIN itself.
 */
export function parseMilPartNumber(partName: string): PartialSpec | null {
  const text = normalizeName(partName).replace(/[-_]/g, '');
  if (!text) return null;

  const cwr = /^CWR(06|09|11|19|29)([A-Z])([A-Z])(\d{3})([JKM])([A-Z])(?:([A-Z])([A-HX])([A-Z]?)|([A-HX])?)$/.exec(text);
  if (cwr) {
    const style = cwr[1];
    // CWR19/29 PINs carry an explicit case code; CWR06/09 case is set by
    // the capacitance/voltage rating table, not the PIN, so only use a
    // case letter when the format unambiguously provides one.
    const caseCode = (style === '19' || style === '29' || style === '11') ? (cwr[8] || cwr[10] || undefined) : undefined;
    const table = style === '11' ? TANTALUM_CASES : CWR_MIL_CASES;
    const dims = caseCode ? table[caseCode] : undefined;
    const decode = `MIL part number: CWR${style} tantalum${caseCode ? ` Case ${caseCode}` : ' (case set by rating table, not PIN)'}, voltage code ${cwr[2]}, termination finish ${cwr[3]}`;
    if (!dims) {
      return {
        passiveKind: 'tantalum', family: 'polarized-chip', material: 'tantalum',
        leadForm: 'chip-termination', polarized: true, confidence: 0.8,
        source: 'standard-table', evidence: [decode],
        partNumberDecode: decode,
      };
    }
    const [bodyX, bodyY, bodyZ, term] = dims;
    return {
      family: 'polarized-chip', code: `CWR${style}-CASE-${caseCode}`, subtype: `CWR${style}${caseCode}`,
      passiveKind: 'tantalum', canonicalDesignation: `CWR${style} tantalum Case ${caseCode}`,
      construction: style === '11' ? 'molded metric tantalum' : 'molded MIL tantalum, compliant terminations',
      material: 'tantalum', leadForm: 'chip-termination',
      bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: 2,
      pitchMm: bodyX * 0.72, leadLengthMm: term, leadWidthMm: bodyY,
      polarized: true, confidence: 0.95, source: 'standard-table',
      dimensionSource: style === '11' ? 'JEDEC/MIL reference (CWR11 metric case)' : 'JEDEC/MIL reference (MIL-PRF-55365 CWR case)',
      evidence: [decode, `CWR${style} Case ${caseCode} outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm`],
      partNumberDecode: decode,
    };
  }

  const cdr = /^CDR(\d{2})/.exec(text);
  if (cdr && CDR_CASES[cdr[1]]) {
    const [eia, bodyX, bodyY, bodyZ] = CDR_CASES[cdr[1]];
    const decode = `MIL part number: CDR${cdr[1]} ceramic MLCC, EIA ${eia} case`;
    return {
      family: 'chip', code: `CDR${cdr[1]}`, subtype: `CDR${cdr[1]}`, passiveKind: 'mlcc',
      canonicalDesignation: `CDR${cdr[1]} MLCC (EIA ${eia})`,
      material: 'ceramic', leadForm: 'chip-termination',
      bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: 2,
      pitchMm: bodyX * 0.72, leadLengthMm: bodyX * 0.22, leadWidthMm: bodyY,
      confidence: 0.9, source: 'standard-table',
      dimensionSource: 'JEDEC/MIL reference (CDR case)',
      evidence: [decode], partNumberDecode: decode,
    };
  }

  const rm = /^RM(01005|0201|0402|0603|0805|1206|1210|1806|1812|2010|2220|2512)/.exec(text);
  if (rm && CHIP_DIMS_MM[rm[1]]) {
    const [bodyX, bodyY] = CHIP_DIMS_MM[rm[1]];
    const bodyZ = RESISTOR_HEIGHT_MM[rm[1]] ?? CHIP_DIMS_MM[rm[1]][2];
    const decode = `MIL part number: RM${rm[1]} chip resistor, EIA ${rm[1]} case`;
    return {
      family: 'chip', code: `RM${rm[1]}`, subtype: `RM${rm[1]}`, passiveKind: 'chip-resistor',
      canonicalDesignation: `RM${rm[1]} chip resistor`,
      material: 'ceramic', leadForm: 'chip-termination',
      bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: 2,
      pitchMm: bodyX * 0.72, leadLengthMm: bodyX * 0.22, leadWidthMm: bodyY,
      confidence: 0.9, source: 'standard-table',
      dimensionSource: 'JEDEC/MIL reference (RM case)',
      evidence: [decode], partNumberDecode: decode,
    };
  }

  // JAN-family discretes: JAN/JANTX/JANTXV/JANS/JANSR (+RHA letter) 1N/2N
  // device, then package suffix (UA/UB/UBC/US/UD/UMC/U8/U8C...), then an
  // optional lead-finish letter.
  const jan = /^JAN[A-Z]*?(1N|2N)(\d{3,5})([A-Z0-9]*)$/.exec(text);
  if (jan) {
    const rest = jan[3];
    const suffix = /(UBCN|UBC|UBN|UB|U8C|U8|U3C|U3|UMC|UA|US|UD)([A-Z])?$/.exec(rest);
    if (suffix) {
      const outline = DISCRETE_OUTLINES[suffix[1]];
      const decode = `MIL part number: JAN ${jan[1]}${jan[2]} discrete, package suffix ${suffix[1]}${outline ? ` = ${outline.designation}` : ' (recognized; outline from package name/IPC geometry)'}`;
      if (!outline) {
        return {
          family: 'ceramic-discrete', subtype: suffix[1].startsWith('U3') ? 'SMD-0.5' : suffix[1], material: 'ceramic',
          leadForm: 'no-lead', confidence: 0.78, source: 'standard-table',
          evidence: [decode], partNumberDecode: decode,
        };
      }
      const [bodyX, bodyY, bodyZ] = outline.body;
      if (suffix[1] === 'US') {
        return {
          family: 'chip', code: 'SQ-MELF', subtype: 'square-melf',
          passiveKind: 'melf', canonicalDesignation: outline.designation,
          construction: outline.construction, material: outline.material,
          leadForm: 'chip-termination',
          bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: outline.pins,
          pitchMm: bodyX * 0.72, leadLengthMm: clamp(bodyX * 0.14, 0.42, 0.72), leadWidthMm: bodyY,
          polarized: true, confidence: 0.95, source: 'standard-table',
          dimensionSource: 'JEDEC/MIL reference (MIL-PRF-19500 US square-MELF outline)',
          evidence: [decode, `${suffix[1]} outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm, ${outline.pins} pads`],
          partNumberDecode: decode,
        };
      }
      return {
        family: 'ceramic-discrete', code: suffix[1].startsWith('U3') ? 'SMD-0.5' : suffix[1], subtype: suffix[1].startsWith('U3') ? 'SMD-0.5' : suffix[1],
        canonicalDesignation: outline.designation, construction: outline.construction,
        material: outline.material, leadForm: 'no-lead',
        bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: bodyZ, pinCount: outline.pins,
        pitchMm: suffix[1].startsWith('U8') || suffix[1].startsWith('U3') ? 2.54 : 1.27,
        leadLengthMm: 0.5, leadWidthMm: 0.5,
        confidence: 0.95, source: 'standard-table',
        dimensionSource: 'JEDEC/MIL reference (MIL-PRF-19500 discrete outline)',
        evidence: [decode, `${suffix[1]} outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm, ${outline.pins} pads`],
        partNumberDecode: decode,
      };
    }
  }

  if (/^5962[A-Z]/.test(text)) {
    const caseLetter = /^5962[A-Z][0-9A-Z]{5}\d{2}[A-Z]([A-Z])[A-Z]$/.exec(text)?.[1];
    const decode = `MIL part number: 5962 microcircuit PIN recognized${caseLetter ? `, case-letter candidate ${caseLetter}` : ''}; case outline taken from package name/IPC geometry/footprint signature (slash-sheet case not inferred from the letter alone)`;
    return { confidence: 0.6, source: 'standard-table', evidence: [decode], partNumberDecode: decode };
  }
  return null;
}

function parseElectrolyticName(text: string): PartialSpec | null {
  const match = /(?:CAPAE|CP_ELEC|C_ELEC|ELEC(?:TROLYTIC)?|RADIAL)[_-]?(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)/.exec(text);
  if (!match) return null;
  const diameter = Number(match[1]);
  const height = Number(match[2]);
  if (!(diameter >= 2 && diameter <= 35 && height >= 2 && height <= 60)) return null;
  return {
    family: 'electrolytic',
    code: `ECAP_${diameter}X${height}`,
    material: 'electrolytic',
    leadForm: 'through-hole',
    bodyXmm: diameter,
    bodyYmm: diameter,
    bodyZmm: height,
    pinCount: 2,
    pitchMm: diameter * 0.45,
    polarized: true,
    confidence: 0.92,
    source: 'parsed-name',
    evidence: [`Decoded electrolytic can Ø${diameter}×${height} mm`],
  };
}

/**
 * Radial-leaded epoxy-coated teardrop/bead NTC/PTC thermistors (e.g. 311P18
 * series, MIL-PRF-23648, `STHMS2_*` packages, refDes `RT*`).
 */
function parseThermistorName(
  text: string,
  refDes: string,
  context: string,
  actualPinCount: number,
): PartialSpec | null {
  if (actualPinCount > 2) return null;
  const combined = `${text} ${context}`;
  const is311P = /(?:^|[^A-Z0-9])311P\d{2}/.test(combined);
  const isSthms = /(?:^|[^A-Z0-9])STHMS\d*/.test(combined);
  const isMil23648 = /(?:^|[^A-Z0-9])(?:M|MIL[-_ ]?(?:PRF[-_ ]?)?)23648/.test(combined);
  const isExplicitTherm = /THERMISTOR|NTC[-_ ]?BEAD|PTC[-_ ]?BEAD|BEAD[-_ ]?THERM|THM[-_ ]?RADIAL/.test(combined);
  const isRtRef = /^RT\d/i.test(refDes);
  // Avoid hijacking SMT chip thermistors (e.g. 0402/0603/0805) that only have an RT refDes.
  const looksSmtChip = /(?:^|[^0-9])(0201|0402|0603|0805|1206|1210|2010|2512)(?:$|[^0-9])/.test(combined);
  if (!is311P && !isSthms && !isMil23648 && !isExplicitTherm) {
    if (!isRtRef || looksSmtChip) return null;
  }
  const code = is311P ? '311P18-BEAD' : isSthms ? 'STHMS-BEAD' : isMil23648 ? 'M23648-BEAD' : 'THERMISTOR-BEAD';
  const evidence = [
    is311P
      ? 'Matched 311P-series radial epoxy-coated bead thermistor'
      : isSthms
        ? 'Matched STHMS radial epoxy-coated bead thermistor package'
        : isMil23648
          ? 'Matched MIL-PRF-23648 thermistor'
          : isExplicitTherm
            ? 'Matched explicit bead/radial thermistor token'
            : 'Matched RT reference designator (2-pin thermistor)',
  ];
  return {
    family: 'thermistor',
    code,
    subtype: 'radial-bead',
    passiveKind: 'thermistor',
    canonicalDesignation: is311P
      ? 'radial epoxy-bead thermistor (311P18)'
      : 'radial epoxy-bead thermistor',
    construction: 'epoxy-coated teardrop NTC bead with two parallel radial leads',
    material: 'plastic',
    leadForm: 'through-hole',
    bodyXmm: 2.3,
    bodyYmm: 2.3,
    bodyZmm: 2.3,
    pinCount: 2,
    pitchMm: 2.54,
    leadLengthMm: 2.0,
    leadWidthMm: 0.35,
    leadThicknessMm: 0.35,
    dimensionSource: is311P
      ? 'standard-table (311P18 radial epoxy bead)'
      : 'standard-table (radial epoxy-bead thermistor)',
    confidence: is311P || isSthms || isMil23648 ? 0.93 : isExplicitTherm ? 0.88 : 0.72,
    source: 'standard-table',
    evidence,
  };
}

function parseQuadName(
  text: string,
  actualPinCount: number,
  geometryPitch?: number,
): PartialSpec | null {
  const familyMatch = /(CQFP|HTQFP|TQFP|LQFP|PQFP|SQFP|VQFP|QFP)/.exec(text);
  if (!familyMatch) return null;
  const familyToken = familyMatch[1];
  const ceramic = familyToken === 'CQFP';
  const rest = text.slice((familyMatch.index ?? 0) + familyToken.length);
  const dims = explicitDimensions(text);
  const pitchExplicit = explicitPitch(text);
  let pinCount: number | undefined;
  let pitch: number | undefined = pitchExplicit;
  let leadSpanX: number | undefined;
  let leadSpanY: number | undefined;
  let bodyZ: number | undefined;
  let leadLength: number | undefined;
  let leadWidth: number | undefined;
  const evidence: string[] = [];

  const libraryExpert = /^[-_]?(\d{2,4})P(\d{2,3})[_-](\d{2,4})X(\d{2,4})(?:X(\d{2,4}))?(?:L(\d{2,3})(?:X(\d{2,3}))?)?/.exec(rest);
  const ipc = libraryExpert ? null : /^[-_]?(\d{2,4})P(?:_|-)?(\d{2,4})X(\d{2,4})(?:X(\d{2,4}))?(?:-(\d{1,4}))?(?:L(\d{2,3})(?:X(\d{2,3}))?)?/.exec(rest);
  if (libraryExpert) {
    pinCount = Number(libraryExpert[1]);
    pitch = pitchFromCode(libraryExpert[2]);
    leadSpanX = dimensionFromCode(libraryExpert[3]);
    leadSpanY = dimensionFromCode(libraryExpert[4]);
    bodyZ = libraryExpert[5] ? dimensionFromCode(libraryExpert[5]) : undefined;
    if (libraryExpert[6]) leadLength = dimensionFromCode(libraryExpert[6]);
    if (libraryExpert[7]) leadWidth = dimensionFromCode(libraryExpert[7]);
    evidence.push(
      `Decoded ${familyToken} pin quantity ${pinCount}, pitch ${pitch.toFixed(3)} mm, and lead spans`,
    );
  } else if (ipc) {
    const first = Number(ipc[1]);
    const firstAsPitch = pitchFromCode(ipc[1]);
    const trailingPins = ipc[5] ? Number(ipc[5]) : undefined;
    const newGrammar =
      first >= 16 &&
      first <= 1024 &&
      (actualPinCount === first || trailingPins === first || (first % 4 === 0 && firstAsPitch > 1.27));
    if (newGrammar) {
      pinCount = first;
      leadSpanX = dimensionFromCode(ipc[2]);
      leadSpanY = dimensionFromCode(ipc[3]);
      bodyZ = ipc[4] ? dimensionFromCode(ipc[4]) : undefined;
      evidence.push(`Decoded ${familyToken} pin quantity ${first} and lead spans`);
    } else {
      pitch = firstAsPitch;
      leadSpanX = dimensionFromCode(ipc[2]);
      leadSpanY = dimensionFromCode(ipc[3]);
      bodyZ = ipc[4] ? dimensionFromCode(ipc[4]) : undefined;
      pinCount = trailingPins;
      evidence.push(`Decoded ${familyToken} pitch ${pitch.toFixed(3)} mm and lead spans`);
    }
    if (ipc[6]) leadLength = dimensionFromCode(ipc[6]);
    if (ipc[7]) leadWidth = dimensionFromCode(ipc[7]);
  } else {
    const leading = /^[-_]?(\d{1,4})(?=$|[^0-9])/.exec(rest);
    if (leading) {
      const value = Number(leading[1]);
      const asPitch = pitchFromCode(leading[1]);
      const pitchLike = [0.4, 0.5, 0.635, 0.65, 0.8, 1, 1.27].some(
        (candidate) => Math.abs(candidate - asPitch) < 0.001,
      );
      if (actualPinCount > 0 && value === actualPinCount) {
        pinCount = value;
        evidence.push(`Matched ${familyToken} pin quantity ${value} to IPC pin count`);
      } else if (pitchLike && actualPinCount !== value) {
        pitch = asPitch;
        evidence.push(`Interpreted ${familyToken}${leading[1]} as ${pitch.toFixed(3)} mm pitch`);
      } else if (value >= 16) {
        // Vendor/military names such as cqfp77_mil use the number as a
        // package/pin designation even when it is not divisible by four.
        // Actual IPC pin count still overrides this in resolvePackageSpec.
        pinCount = value;
        evidence.push(`Decoded ${familyToken}${value} package/pin designation; IPC pin count overrides if different`);
      }
    }
  }

  if (!pinCount && actualPinCount > 0) pinCount = actualPinCount;
  if (!pitch && geometryPitch) pitch = geometryPitch;
  if (!pitch) pitch = ceramic ? 0.65 : 0.5;
  if (!pinCount) pinCount = 64;

  const perSide = Math.max(4, Math.round(pinCount / 4));
  if (!leadLength) leadLength = ceramic ? 2.0 : pitch >= 0.8 ? 1.2 : 1.0;
  if (!leadWidth) leadWidth = ceramic ? clamp(pitch * 0.37, 0.18, 0.56) : clamp(pitch * 0.45, 0.14, 0.45);
  let bodyX = dims?.x;
  let bodyY = dims?.y;
  if ((!bodyX || !bodyY) && leadSpanX && leadSpanY) {
    bodyX = Math.max(2, leadSpanX - leadLength * 2);
    bodyY = Math.max(2, leadSpanY - leadLength * 2);
  }
  let dimensionSource = dims ? 'parsed-name' : leadSpanX && leadSpanY ? 'parsed-name lead span' : undefined;
  if (!bodyX || !bodyY) {
    const arraySpan = (perSide - 1) * pitch;
    if (ceramic) {
      // CQFP-44 Reference prior: 14x14 body, 20x20 footprint, P0.80.
      // Scale end margin by topology; CQFP77/P0.65 -> about 16 mm body.
      const endMargin = clamp(3.0 * Math.sqrt(44 / Math.max(pinCount, 44)), 1.6, 3.0);
      bodyX = Math.max(3.5, arraySpan + endMargin * 2);
      dimensionSource = 'extrapolated prior (CQFP-44 Reference prior scaled by topology)';
      evidence.push(`Dimension source: ${dimensionSource}; body ${bodyX.toFixed(2)} mm from ${perSide}/side at P${pitch.toFixed(3)}`);
    } else {
      bodyX = Math.max(3.5, arraySpan + pitch * 2.2);
      dimensionSource = 'extrapolated prior';
      evidence.push('Estimated quad body from pin count and pitch');
    }
    bodyY = bodyX;
  }
  if (!leadSpanX) leadSpanX = bodyX + leadLength * 2;
  if (!leadSpanY) leadSpanY = bodyY + leadLength * 2;
  if (!bodyZ) bodyZ = ceramic ? 3.0 : familyToken.includes('TQFP') || familyToken.includes('LQFP') ? 1.4 : 2.0;

  return {
    family: ceramic ? 'ceramic-qfp' : 'qfp',
    code: `${familyToken}${pinCount}`,
    subtype: familyToken,
    canonicalDesignation: `${ceramic ? 'ceramic quad flatpack' : 'quad flatpack'} ${pinCount}`,
    construction: ceramic ? 'ceramic hermetic' : 'plastic molded',
    material: ceramic ? 'ceramic' : 'plastic',
    leadForm: ceramic ? 'formed-flat' : 'gull-wing',
    bodyXmm: bodyX,
    bodyYmm: bodyY,
    bodyZmm: bodyZ,
    pinCount,
    pitchMm: pitch,
    leadSpanXmm: leadSpanX,
    leadSpanYmm: leadSpanY,
    leadLengthMm: ceramic ? clamp(leadLength, 1.5, 2.5) : leadLength,
    unformedLeadLengthMm: ceramic ? Math.max(leadLength, 3.2) : undefined,
    leadWidthMm: leadWidth,
    leadThicknessMm: ceramic ? clamp(pitch * 0.13, 0.08, 0.2) : clamp(pitch * 0.12, 0.06, 0.16),
    dimensionSource,
    confidence: libraryExpert || ipc || dims ? 0.92 : 0.72,
    source: libraryExpert || ipc || dims ? 'parsed-name' : 'standard-table',
    evidence: evidence.length ? evidence : [`Matched ${familyToken} family`],
  };
}


/**
 * Keystone 5015 is a physical SMT formed-wire test-point loop, unlike a
 * generic layout test pad. Detect it before the no-model testpoint rule.
 */
function parseKeystone5015Name(text: string, context: string): PartialSpec | null {
  const combined = `${text} ${context}`;
  const hit = /(?:^|[^A-Z0-9])(?:STP\d*[_-]?KEY|KEYSTONE|KEY)[-_ ]?5015(?=$|[^0-9])/.test(combined) ||
    /(?:^|[^A-Z0-9])5015(?=$|[^0-9])/.test(text) && /KEY|TEST|STP|TP/.test(combined);
  if (!hit) return null;
  return {
    family: 'testpoint-loop', code: 'KEYSTONE-5015', subtype: '5015',
    canonicalDesignation: 'Keystone 5015 SMT test-point loop',
    construction: 'formed phosphor-bronze flat-wire loop, silver finish, two solder feet',
    material: 'metal-lid', leadForm: 'flat',
    bodyXmm: 2.67, bodyYmm: 1.02, bodyZmm: 1.52, pinCount: 2, pitchMm: 2.67,
    leadSpanXmm: 2.67, leadSpanYmm: 1.02, leadLengthMm: 0.65, leadWidthMm: 0.76,
    leadThicknessMm: 0.25, dimensionSource: 'standard-table (Keystone 5015)',
    confidence: 0.96, source: 'standard-table',
    evidence: ['Keystone 5015 physical test-point loop: 2.67×1.02 mm footprint, 1.52 mm high, 0.25 mm stock; modeled as formed metal loop, not a layout pad'],
  };
}

function parseTestPointName(text: string, refDes: string, actualPinCount: number): PartialSpec | null {
  const isFiducial = /FIDUCIAL/.test(text) || /^FD\d/i.test(refDes);
  const isTestPoint = isFiducial || /^TP\d/i.test(refDes) ||
    /(?:^|[_-])TP\d*(?:[_-]|$)|TEST[-_]?POINT|TESTPOINT/.test(text);
  if (!isTestPoint || actualPinCount > (isFiducial ? 4 : 2)) return null;
  return {
    family: 'testpoint',
    code: isFiducial ? 'FIDUCIAL' : 'TESTPOINT',
    subtype: isFiducial ? 'FD' : 'TP',
    canonicalDesignation: isFiducial ? 'fiducial mark (bare board, no component body)' : 'test point (no component body)',
    construction: 'board pad',
    material: 'unknown',
    leadForm: 'none',
    bodyXmm: 0.9,
    bodyYmm: 0.9,
    bodyZmm: 0.04,
    pinCount: 1,
    pitchMm: 1.27,
    leadLengthMm: 0,
    leadWidthMm: 0,
    confidence: 0.94,
    source: 'parsed-name',
    evidence: ['Test point — layout pad only, no model; procedural/KiCad body suppressed'],
  };
}

interface FlatpackPrior {
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm: number;
  pitchMm: number;
  unformedLeadMm: number;
  source: string;
}

// MIL-STD-1835 CDFP representative outlines. Body X is across the leads,
// body Y is along the lead rows. F14/F24 also match Reference & Guides.
const CDFP_PRIORS: Readonly<Record<number, FlatpackPrior>> = {
  10: { bodyXmm: 6.35, bodyYmm: 7.37, bodyZmm: 2.29, pitchMm: 1.27, unformedLeadMm: 7.88, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP3-F10)' },
  14: { bodyXmm: 6.60, bodyYmm: 9.91, bodyZmm: 2.29, pitchMm: 1.27, unformedLeadMm: 8.13, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP3-F14; Reference & Guides CDFP-14)' },
  16: { bodyXmm: 6.73, bodyYmm: 11.18, bodyZmm: 2.42, pitchMm: 1.27, unformedLeadMm: 7.88, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP4-F16)' },
  20: { bodyXmm: 6.92, bodyYmm: 13.72, bodyZmm: 2.54, pitchMm: 1.27, unformedLeadMm: 7.88, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP4-F20)' },
  24: { bodyXmm: 9.65, bodyYmm: 15.75, bodyZmm: 2.54, pitchMm: 1.27, unformedLeadMm: 6.60, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP-F24; Reference & Guides CDFP-24)' },
  28: { bodyXmm: 12.45, bodyYmm: 18.80, bodyZmm: 2.54, pitchMm: 1.27, unformedLeadMm: 7.88, source: 'JEDEC/MIL reference (MIL-STD-1835 CDFP3-F28)' },
};

function flatpackPrior(pinCount: number, pitch: number): FlatpackPrior {
  const known = CDFP_PRIORS[pinCount];
  if (known && Math.abs(known.pitchMm - pitch) < 0.01) return known;
  const perSide = Math.ceil(pinCount / 2);
  const bodyYmm = Math.max(5, (perSide - 1) * pitch + 2.54);
  // Large ceramic hybrids are wider than small CDFPs, but the old 20.32 mm
  // pin-count table made FP86 look like a slab. 15.24 mm (0.600 in) is a
  // defensible extrapolated hybrid width absent IPC outline geometry.
  const bodyXmm = pinCount > 64 ? 15.24 : pinCount > 48 ? 12.70 : pinCount > 32 ? 10.16 : 7.62;
  return {
    bodyXmm,
    bodyYmm,
    bodyZmm: pinCount > 48 ? 3.05 : 2.54,
    pitchMm: pitch,
    unformedLeadMm: Math.max(3.2, pitch * 4),
    source: 'extrapolated prior (no exact JEDEC/MIL outline for this pin count/pitch)',
  };
}

function parseFlatpackName(
  text: string,
  actualPinCount: number,
  context: string,
  geometryPitch?: number,
): PartialSpec | null {
  const combined = `${text} ${context}`;
  const cdfp = /(?:^|[^A-Z])(CDFP|CERFP|CFP)(?:[-_ ]?(\d{1,3}))?(?=$|[^0-9])/.exec(text);
  const fp = /(?:^|[_-])FP[-_]?(\d{1,3})(?=$|[^0-9])/.exec(text);
  const named = /FLAT[-_ ]?PACK(?:[-_ ]?(\d{1,3}))?/.exec(text);
  if (!cdfp && !fp && !named) return null;

  const tokenPins = Number(cdfp?.[2] ?? fp?.[1] ?? named?.[1] ?? 0) || undefined;
  const pinCount = actualPinCount || tokenPins || 14;
  const ceramic = Boolean(cdfp) ||
    /CDFP|CERAMIC|MIL|SPACE|1835|HYW|5962/.test(combined);
  const pitch = geometryPitch ?? explicitPitch(text) ??
    (pinCount > 64 ? 0.635 : pinCount > 48 ? 0.8 : 1.27);
  const prior = flatpackPrior(pinCount, pitch);
  const bodyX = prior.bodyXmm;
  const bodyY = prior.bodyYmm;
  const bodyZ = ceramic ? prior.bodyZmm : 1.6;
  const installedLead = ceramic ? 2.0 : 1.6;
  const unformedLead = prior.unformedLeadMm;
  const designation = ceramic ? `CDFP-${pinCount}` : `FP-${pinCount}`;
  const leadWidth = clamp(pitch * 0.37, 0.18, 0.56);
  const leadThickness = clamp(pitch * 0.13, 0.08, 0.2);
  return {
    family: ceramic ? 'ceramic-flatpack' : 'flatpack',
    code: designation.replace('-', ''),
    subtype: cdfp?.[1] ?? 'FP',
    canonicalDesignation: `${ceramic ? 'ceramic dual flatpack' : 'dual flatpack'} ${pinCount}`,
    construction: ceramic ? 'ceramic hermetic' : 'plastic molded',
    material: ceramic ? 'ceramic' : 'plastic',
    leadForm: 'formed-flat',
    bodyXmm: bodyX,
    bodyYmm: bodyY,
    bodyZmm: bodyZ,
    pinCount,
    pitchMm: pitch,
    leadSpanXmm: bodyX + installedLead * 2,
    leadSpanYmm: bodyY,
    leadLengthMm: installedLead,
    unformedLeadLengthMm: unformedLead,
    leadWidthMm: leadWidth,
    leadThicknessMm: leadThickness,
    dimensionSource: prior.source,
    confidence: cdfp || fp ? 0.9 : 0.78,
    source: 'parsed-name',
    evidence: [
      `Decoded JEDEC FP flatpack token as ${designation}; ${ceramic ? 'ceramic construction from CDFP/military context' : 'plastic construction'}`,
      `Dimension source: ${prior.source}; body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm`,
      `Installed formed lead ${installedLead.toFixed(2)} mm, width ${leadWidth.toFixed(2)} mm, thickness ${leadThickness.toFixed(2)} mm; unformed datasheet lead ~${unformedLead.toFixed(2)} mm is not drawn at full length`,
    ],
  };
}

function parseDualName(text: string, actualPinCount: number): PartialSpec | null {
  const ceramicDip = /(CDIP|CERDIP)/.test(text);
  // (?=$|[^A-Z0-9]) rather than \b: DIP8_100MIL / DIP-8_W7.62MM have no
  // word boundary between the pin count and the underscore suffix.
  const dip = ceramicDip || /(?:^|[^A-Z])DIP(?:[-_ ]?\d+)?(?=$|[^A-Z0-9])/.test(text);
  const soicMatch = /(?:^|[^A-Z0-9])(HTSSOP|TSSOP|SSOP|MSOP|HSOP|SOIC|SOP|SO)(?:[-_ ]?(\d{1,3})(?=$|[^0-9])|(?=$|[^A-Z0-9]))/.exec(text);
  const cfp = /(?:^|[^A-Z])CFP/.test(text);
  if (!dip && !soicMatch && !cfp) return null;

  const dims = explicitDimensions(text);
  const explicit = explicitPitch(text);
  // DIP-only exception: an exact 100MIL token is the standard DIP lead
  // pitch (2.54 mm), never body width — DIP8_100MIL is a 7.62 mm-wide
  // body on 2.54 mm pitch. Narrowly scoped to DIP + exactly 100 so
  // SOP8_150MIL stays body width and a DIP 300MIL token stays row
  // spacing (body width), not pitch.
  const dipPitch100Mil = dip && explicit === undefined &&
    /(?:^|[^0-9])100(?:\.0+)?\s*MIL(?=$|[^A-Z0-9])/.test(text);
  const pitch = dipPitch100Mil ? 2.54 : explicit;
  let pinCount = actualPinCount || undefined;
  if (soicMatch?.[2]) pinCount = Number(soicMatch[2]);
  if (dip) pinCount = pinCountFromName(text, '(?:CDIP|CERDIP|DIP)') ?? pinCount;
  if (cfp) {
    const ipc = /CFP(\d{2,3})P(?:_|-)?(\d{2,4})(?:X(\d{2,4}))?(?:-(\d{1,3}))?/.exec(text);
    if (ipc) {
      const leadSpan = dimensionFromCode(ipc[2]);
      const height = ipc[3] ? dimensionFromCode(ipc[3]) : 3.2;
      const pins = ipc[4] ? Number(ipc[4]) : pinCount || 16;
      return {
        family: 'ceramic-flatpack',
        code: `CFP${pins}`,
        subtype: 'CFP',
        material: 'ceramic',
        leadForm: 'formed-flat',
        bodyXmm: Math.max(3, leadSpan - 4.0),
        bodyYmm: Math.max(5, (pins / 2 - 1) * pitchFromCode(ipc[1]) + 2),
        bodyZmm: height,
        pinCount: pins,
        pitchMm: pitchFromCode(ipc[1]),
        leadSpanXmm: leadSpan,
        leadLengthMm: 2.0,
        leadWidthMm: clamp(pitchFromCode(ipc[1]) * 0.37, 0.18, 0.56),
        leadThicknessMm: clamp(pitchFromCode(ipc[1]) * 0.13, 0.08, 0.2),
        dimensionSource: 'parsed-name lead span',
        confidence: 0.9,
        source: 'parsed-name',
        evidence: ['Decoded ceramic flat package pitch, span, and height'],
      };
    }
  }
  if (!pinCount) pinCount = dip ? 14 : 8;
  if (pinCount % 2) pinCount++;
  const perSide = pinCount / 2;
  const fine = Boolean(soicMatch && /TSSOP|SSOP|MSOP/.test(soicMatch[1]));
  const resolvedPitch = pitch ?? (dip ? 2.54 : fine ? 0.65 : 1.27);
  // Bare mil token >= ~90 mil on a dual package is body width
  // (150MIL narrow SOIC, 300MIL wide SOIC/DIP row spacing,
  // TSSOP 173MIL = 4.4 mm), never pitch — except the DIP 100MIL pitch
  // token above, which is skipped so a following/preceding 300MIL row
  // spacing token still supplies the body width.
  const milWidth = (() => {
    if (explicit !== undefined) return undefined;
    for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*MIL(?=$|[^A-Z0-9])/g)) {
      const v = Number(m[1]);
      if (dip && v === 100) continue;
      if (v >= 90 && v <= 1000) return v * 0.0254;
    }
    return undefined;
  })();
  const bodyX = dims?.x ?? milWidth ?? (dip ? (pinCount > 24 ? 15.24 : 7.62) : fine ? 4.4 : 3.9);
  const bodyY = dims?.y ?? Math.max(3, (perSide - 1) * resolvedPitch + (dip ? 2.54 : 1.4));
  return {
    family: dip ? (ceramicDip ? 'ceramic-dip' : 'dip') : 'soic',
    code: `${ceramicDip ? 'CDIP' : dip ? 'DIP' : soicMatch?.[1] ?? 'SOIC'}${pinCount}`,
    subtype: ceramicDip ? 'CDIP' : dip ? 'DIP' : soicMatch?.[1],
    material: ceramicDip ? 'ceramic' : 'plastic',
    leadForm: dip ? 'through-hole' : 'gull-wing',
    bodyXmm: bodyX,
    bodyYmm: bodyY,
    bodyZmm: dip ? 3.8 : fine ? 1.1 : 1.75,
    pinCount,
    pitchMm: resolvedPitch,
    leadSpanXmm: bodyX + (dip ? 0 : 2.2),
    leadLengthMm: dip ? 3.0 : 1.1,
    leadWidthMm: dip ? 0.45 : clamp(resolvedPitch * 0.42, 0.18, 0.45),
    confidence: dims || pitch || milWidth ? 0.9 : 0.74,
    source: dims || pitch || milWidth ? 'parsed-name' : 'standard-table',
    evidence: [`Matched ${ceramicDip ? 'ceramic DIP' : dip ? 'DIP' : soicMatch?.[1]} family${milWidth ? `; mil token is body width ${milWidth.toFixed(2)} mm, standard pitch ${resolvedPitch} mm` : ''}`],
  };
}

function encodedDimension(value: string): number {
  const numeric = Number(value);
  if (value.includes('.')) return numeric;
  if (numeric >= 100) return numeric / 1000;
  if (numeric >= 10) return numeric / 10;
  return numeric;
}

function parseNoLeadOrArrayName(
  text: string,
  actualPinCount: number,
  context = '',
): PartialSpec | null {
  const dims = explicitDimensions(text);
  const pitch = explicitPitch(text);
  const ep = /EP(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)MM/.exec(text);
  const qfn = /(TRXDFN|TRDFN|DIODFN|VQFN|WQFN|QFN|DFN|WSON|(?:^|[^A-Z])SON(?=$|[^A-Z])|LFCSP)/.exec(text);
  if (qfn) {
    const qfnToken = qfn[1].replace(/^[^A-Z]+/, '');
    const pinCount = pinCountFromName(text, qfnToken) ?? (actualPinCount > 0 ? actualPinCount : 32);
    const encoded = new RegExp(`${qfnToken}[-_]?${pinCount}(?:[_-]|P\\d+[_-])?(\\d{3,4})X(\\d{3,4})(?:X(\\d{1,4}))?(?:L(\\d{2,3})X(\\d{2,3}))?`).exec(text);
    // TRXDFN power packages encode hundredths (795 = 7.95 mm). DIODFN is
    // ambiguous: small diode DFNs encode thousandths (1015 = 1.015 mm),
    // but the 3-terminal SMD-0.5 footprint encodes hundredths
    // (DIODFN3_1015X751X3 = 10.15×7.51×~3 mm). A >=700 code on a
    // 3-terminal DIODFN/TRXDFN is the large hermetic footprint, not a
    // sub-millimetre diode.
    const largeThreeTerminal = pinCount === 3 && encoded != null &&
      (Number(encoded[1]) >= 700 || Number(encoded[2]) >= 700);
    const hundredths = qfnToken.startsWith('TR') || largeThreeTerminal;
    const decodeDim = (value: string) => hundredths ? Number(value) / 100 : encodedDimension(value);
    const bodyX = dims?.x ?? (encoded ? decodeDim(encoded[1]) : undefined) ??
      Math.max(2, Math.ceil(Math.sqrt(pinCount)) * (pitch ?? 0.5) + 1);
    const bodyY = dims?.y ?? (encoded ? decodeDim(encoded[2]) : undefined) ?? bodyX;
    const bodyZ = encoded?.[3]
      ? (hundredths
          ? (encoded[3].length === 1 ? Number(encoded[3]) : Number(encoded[3]) / 100)
          : clamp(encoded[3].length === 1 ? Number(encoded[3]) / 10 : encodedDimension(encoded[3]), 0.25, 1.2))
      : 0.85;
    // SMD-0.5 / CBCC1-N3: 10.16×7.62×~3.05 mm ceramic bottom-terminal
    // carrier masquerading under vendor DFN names. Require the footprint
    // dimensions to corroborate; token alone is not enough.
    const smd05 = pinCount === 3 && (qfnToken === 'DIODFN' || qfnToken.startsWith('TR')) &&
      Math.abs(Math.max(bodyX, bodyY) - 10.16) <= 1.6 &&
      Math.abs(Math.min(bodyX, bodyY) - 7.62) <= 1.3;
    if (smd05) {
      return {
        family: 'ceramic-discrete', code: 'SMD-0.5', subtype: 'SMD-0.5',
        canonicalDesignation: 'SMD-0.5 ceramic metal-sealed (CBCC1-N3)',
        construction: 'ceramic metal-sealed bottom-terminal chip carrier, 3 bottom pads, case connected to collector terminal',
        material: 'ceramic', leadForm: 'no-lead',
        bodyXmm: bodyX, bodyYmm: bodyY, bodyZmm: clamp(bodyZ, 2.4, 3.6),
        pinCount: 3, pitchMm: 2.54, leadLengthMm: 0.5, leadWidthMm: 0.5,
        dimensionSource: 'parsed-name (SMD-0.5 footprint corroborated)',
        confidence: 0.93, source: 'parsed-name',
        evidence: [`${qfnToken}3 encoded footprint ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm corroborates SMD-0.5/CBCC1-N3 ceramic carrier, not a plastic DFN`],
      };
    }
    const subtype = qfnToken === 'DIODFN' ? 'DFN' : qfnToken;
    return {
      family: 'qfn',
      code: `${subtype}${pinCount}`,
      subtype,
      passiveKind: qfnToken === 'DIODFN' ? 'diode' : undefined,
      canonicalDesignation: `${qfnToken === 'DIODFN' ? 'diode ' : ''}${subtype} ${pinCount}`,
      construction: 'plastic molded',
      material: 'plastic',
      leadForm: 'no-lead',
      bodyXmm: bodyX,
      bodyYmm: bodyY,
      bodyZmm: bodyZ,
      pinCount,
      pitchMm: pitch ?? (pinCount <= 3 ? 0.65 : 0.5),
      leadLengthMm: encoded?.[4] ? Number(encoded[4]) / 100 : 0.4,
      leadWidthMm: encoded?.[5] ? Number(encoded[5]) / 100 : 0.25,
      exposedPadXmm: ep ? Number(ep[1]) : undefined,
      exposedPadYmm: ep ? Number(ep[2]) : undefined,
      confidence: dims || encoded ? 0.92 : 0.72,
      source: dims || encoded ? 'parsed-name' : 'standard-table',
      evidence: [
        `Matched ${subtype} family${encoded ? ` with encoded body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)}×${bodyZ.toFixed(2)} mm` : dims ? ' with explicit body dimensions' : ''}`,
      ],
    };
  }

  const array = /(CCGA|CGA|TFBGA|LFBGA|FBGA|BGA|WLCSP|CSP|LGA)/.exec(text);
  if (array) {
    const token = array[1];
    let family: PackageFamily = token.includes('CGA') ? 'cga' : token === 'LGA' ? 'lga' : 'bga';
    const pinCount = pinCountFromName(text, token) ?? (actualPinCount > 0 ? actualPinCount : 100);
    const rest = text.slice((array.index ?? 0) + token.length);
    const pitchCode = /(\d{2,3})P(?=\d|X|[_-]|$)/.exec(rest) ?? /(?:CP|P)(\d{2,3})(?=$|[^0-9])/.exec(rest);
    // KiCad-style suffix pitch: BGA_25X25_1MM / BGA-576_25x25mm_1mm.
    const pitchSuffix = /(?:^|[_-])(\d+(?:\.\d+)?)MM$/.exec(rest);
    const suffixPitch = pitchSuffix ? Number(pitchSuffix[1]) : undefined;
    const resolvedPitch = pitch ??
      (suffixPitch && suffixPitch >= 0.2 && suffixPitch <= 5.08 ? suffixPitch : undefined) ??
      (pitchCode ? pitchFromCode(pitchCode[1]) : 0.8);
    const sequences = [...rest.matchAll(/(?:^|[^0-9])(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)(?=$|[_-])/g)]
      .map((match) => [Number(match[1]), Number(match[2])] as [number, number]);
    let rows: number | undefined;
    let cols: number | undefined;
    let bodyX = dims?.x;
    let bodyY = dims?.y;
    for (const [x, y] of sequences) {
      const product = x * y;
      const arrayExtent = Math.max(x, y) * resolvedPitch;
      // With an explicit pitch suffix, a large square NxN sequence is the
      // body outline in KiCad-style names (25X25_1MM), even when its
      // product is close to a depopulated pin count (576). Rows/cols then
      // derive from the actual pin count / IPC geometry.
      const looksLikeBodyWithPitch = Boolean(suffixPitch) && x >= 8 && y >= 8 &&
        (product !== pinCount || x === y);
      const looksLikeGrid = !looksLikeBodyWithPitch &&
        Number.isInteger(x) && Number.isInteger(y) &&
        product >= pinCount && product <= pinCount * 1.6 &&
        arrayExtent <= Math.max(8, Math.sqrt(pinCount) * resolvedPitch * 1.8);
      if (looksLikeGrid && !cols) {
        cols = x;
        rows = y;
      } else if (!bodyX && x >= 3 && y >= 3 && x <= 80 && y <= 80) {
        bodyX = x;
        bodyY = y;
      }
    }
    const trailing = /[_-](\d+(?:\.\d+)?)$/.exec(rest);
    let bodyZ = family === 'cga' ? 3.1 : family === 'lga' ? 1.6 : 1.1;
    // IPC-style hundredths-of-mm LxWxH codes (e.g. _3500x3500x218L84N).
    const ipcTriple = /[_-](\d{3,4})X(\d{3,4})X(\d{2,4})(?:[A-Z]|$)/i.exec(rest);
    if (ipcTriple) {
      const tx = Number(ipcTriple[1]) / 100;
      const ty = Number(ipcTriple[2]) / 100;
      const tz = Number(ipcTriple[3]) / 100;
      if (!bodyX && tx >= 3 && tx <= 80 && ty >= 3 && ty <= 80) {
        bodyX = tx;
        bodyY = ty;
      }
      if (tz >= 0.4 && tz <= 10) {
        bodyZ = tz;
      }
    } else if (trailing) {
      const value = Number(trailing[1]);
      if (!bodyX && cols && value >= 8 && value <= 80) {
        bodyX = value;
        bodyY = value;
      } else if ((bodyX || cols) && value >= 0.4 && value <= 8) {
        bodyZ = value;
      }
    }
    if (!cols || !rows) {
      cols = Math.ceil(Math.sqrt(pinCount));
      rows = Math.ceil(pinCount / cols);
    }
    const arraySpanX = (cols - 1) * resolvedPitch;
    const arraySpanY = (rows - 1) * resolvedPitch;
    if (!bodyX || !bodyY) {
      bodyX = Math.max(3, arraySpanX + resolvedPitch * 1.6);
      bodyY = Math.max(3, arraySpanY + resolvedPitch * 1.6);
    }
    bodyX = Math.max(bodyX, arraySpanX + resolvedPitch * 0.8);
    bodyY = Math.max(bodyY, arraySpanY + resolvedPitch * 0.8);
    const militaryContext = /CERAMIC|MIL|5962|SPACE|HI[-_ ]?REL|CCGA/.test(`${text} ${context}`);
    const hiRelLga = token === 'LGA' && pinCount < 1000 && (
      pinCount >= 100 || militaryContext || (resolvedPitch >= 1.0 && Math.max(bodyX, bodyY) >= 10)
    );
    if (hiRelLga) family = 'cga';
    const ceramic = family === 'cga' || militaryContext;
    const columnHeight = family === 'cga' ? 2.2 : undefined;
    const columnDiameter = family === 'cga'
      ? (resolvedPitch >= 1.0 ? 0.51 : clamp(resolvedPitch * 0.45, 0.25, 0.51))
      : undefined;
    // bodyZ is total seated height. For an LGA name, the parsed/default
    // height is the ceramic substrate/package thickness before column
    // attach, so add the column once. Explicit CGA/CCGA heights are treated
    // as total seated height to avoid double-counting.
    const substrateZ = token === 'LGA' ? bodyZ : family === 'cga' ? Math.max(0.7, bodyZ - (columnHeight ?? 0)) : bodyZ;
    const totalZ = family === 'cga' ? substrateZ + (columnHeight ?? 0) : bodyZ;
    const leadForm: LeadForm = family === 'lga' ? 'land' : family === 'cga' ? 'column' : 'ball';
    return {
      family,
      code: hiRelLga ? `LGA${pinCount}-CCGA` : `${token}${pinCount}`,
      subtype: hiRelLga ? 'LGA-CCGA' : token,
      canonicalDesignation: hiRelLga
        ? `LGA ${pinCount} with column attach (CCGA assumed for hi-rel)`
        : `${family === 'lga' ? 'land grid array' : family === 'cga' ? 'column grid array' : 'ball grid array'} ${pinCount}`,
      construction: ceramic ? 'ceramic substrate' : 'organic/plastic substrate',
      material: ceramic ? 'ceramic' : 'plastic',
      leadForm,
      bodyXmm: bodyX,
      bodyYmm: bodyY,
      bodyZmm: totalZ,
      pinCount,
      pitchMm: resolvedPitch,
      leadSpanXmm: arraySpanX,
      leadSpanYmm: arraySpanY,
      leadLengthMm: family === 'cga' ? columnHeight : family === 'bga' ? 0.45 : 0.08,
      leadWidthMm: columnDiameter ?? clamp(resolvedPitch * 0.45, 0.15, 0.6),
      columnHeightMm: columnHeight,
      columnDiameterMm: columnDiameter,
      dimensionSource: pitchCode || sequences.length ? 'parsed-name' : 'extrapolated prior',
      rows,
      cols,
      confidence: pitchCode || sequences.length ? 0.92 : 0.72,
      source: pitchCode || sequences.length ? 'parsed-name' : 'standard-table',
      evidence: [
        `Decoded ${token}${pinCount}: ${cols}×${rows} grid, pitch ${resolvedPitch.toFixed(3)} mm, body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm, substrate ${substrateZ.toFixed(2)} mm, total seated height ${totalZ.toFixed(2)} mm`,
        hiRelLga
          ? `Hi-rel default: LGA lands assumed column-attached as CCGA; columns ${(columnHeight ?? 0).toFixed(2)} mm tall × ${(columnDiameter ?? 0).toFixed(2)} mm diameter`
          : family === 'lga' ? 'Small commercial LGA lands only; no columns assumed' : family === 'cga' ? 'CGA columns, not BGA balls' : 'BGA balls',
      ],
    };
  }

  const plcc = /(PLCC|CLCC|LCC)(?:[-_ ]?(\d{1,3}))?/.exec(text);
  if (plcc) {
    const pinCount = plcc[2] ? Number(plcc[2]) : actualPinCount || 32;
    const ceramic = plcc[1] !== 'PLCC';
    const body = dims?.x ?? (pinCount <= 20 ? 8.89 : pinCount <= 32 ? 11.5 : pinCount <= 44 ? 16.6 : 25.3);
    return {
      family: ceramic ? 'lcc' : 'plcc',
      code: `${plcc[1]}${pinCount}`,
      subtype: plcc[1],
      canonicalDesignation: `${ceramic ? 'ceramic leadless chip carrier' : 'plastic leaded chip carrier'} ${pinCount}`,
      construction: ceramic ? 'ceramic hermetic' : 'plastic molded',
      material: ceramic ? 'ceramic' : 'plastic',
      leadForm: ceramic ? 'castellated' : 'j-lead',
      bodyXmm: body,
      bodyYmm: dims?.y ?? body,
      bodyZmm: ceramic ? 2.03 : 4.2,
      pinCount,
      pitchMm: pitch ?? 1.27,
      leadLengthMm: 1.0,
      leadWidthMm: 0.45,
      confidence: 0.82,
      source: 'standard-table',
      evidence: [`Matched ${plcc[1]} family; Reference & Guides CLCC prior where applicable`],
    };
  }
  return null;
}

function parseSotName(text: string, actualPinCount: number): PartialSpec | null {
  if (/(SOT[-_]?223|TO[-_]?252|DPAK)/.test(text)) {
    return {
      family: 'sot', code: 'SOT223', subtype: 'SOT-223', material: 'plastic', leadForm: 'gull-wing',
      bodyXmm: 6.5, bodyYmm: 3.5, bodyZmm: 1.6, pinCount: 4, pitchMm: 2.3,
      leadLengthMm: 0.8, leadWidthMm: 0.7, exposedPadXmm: 3.6, exposedPadYmm: 1.2,
      confidence: 0.9, source: 'standard-table', evidence: ['Matched SOT-223/DPAK standard body'],
    };
  }
  const sot = /(SOT[-_]?23|SOT[-_]?323|SOT[-_]?363|SC[-_]?70|SC[-_]?88)/.exec(text);
  if (!sot) return null;
  const small = /323|363|70|88/.test(sot[1]);
  return {
    family: 'sot',
    code: sot[1].replace(/[-_]/g, ''),
    subtype: sot[1],
    material: 'plastic',
    leadForm: 'gull-wing',
    bodyXmm: small ? 2.0 : 2.9,
    bodyYmm: small ? 1.25 : 1.4,
    bodyZmm: small ? 0.95 : 1.1,
    pinCount: clamp(actualPinCount || 3, 3, 6),
    pitchMm: small ? 0.65 : 0.95,
    leadLengthMm: 0.55,
    leadWidthMm: 0.35,
    confidence: 0.88,
    source: 'standard-table',
    evidence: [`Matched ${sot[1]} standard body`],
  };
}

function parseHeaderName(text: string, refDes: string, actualPinCount: number): PartialSpec | null {
  if (!/(HEADER|PINHEADER|CONN|TCON|PIHCONN|INLINE|JST|MOLEX|USB|SM\d{2}B|BM\d{2}B)/.test(text) && !/^J\d/i.test(refDes)) return null;
  const pinCount = clamp(actualPinCount || 2, 2, 256);
  const grid = /(?:^|[_-])(\d{1,2})X(\d{1,3})(?=$|[_-])/.exec(text);
  const rows = grid ? clamp(Number(grid[1]), 1, 8) : 1;
  const cols = grid ? clamp(Number(grid[2]), 1, 128) : pinCount;
  const explicitHeaderPitch = explicitPitch(text, true);
  const pitch = explicitHeaderPitch ??
    (/GHS|SM\d{2}B-GH|PICOBLADE/.test(text) ? 1.25 :
      /JST.*SH|SM\d{2}B-SH/.test(text) ? 1.0 :
      /JST.*ZH|SM\d{2}B-ZH/.test(text) ? 1.5 :
      /JST.*PH|SM\d{2}B-PH/.test(text) ? 2.0 : 2.54);
  const dims = explicitDimensions(text);
  return {
    family: 'header',
    code: `HDR${pinCount}`,
    material: 'plastic',
    leadForm: 'through-hole',
    bodyXmm: dims?.x ?? Math.max(2.54, cols * pitch),
    bodyYmm: dims?.y ?? Math.max(1.6, rows * pitch),
    bodyZmm: pitch <= 1.27 ? 2.2 : 2.6,
    pinCount,
    pitchMm: pitch,
    rows,
    cols,
    confidence: dims ? 0.78 : 0.62,
    source: 'standard-table',
    explicitHeaderPitch: Boolean(explicitHeaderPitch),
    estimatedBody: !dims,
    evidence: [dims ? 'Matched connector/header family with explicit body dimensions' : 'Estimated connector/header body from pin count and pitch', ...(explicitHeaderPitch ? [`Explicit header pitch ${explicitHeaderPitch.toFixed(3)} mm`] : [])],
  };
}

export function parsePackageName(
  packageName: string,
  partName = '',
  refDes = '',
  actualPinCount = 0,
  geometryPitch?: number,
  attributes: Readonly<Record<string, string>> = {},
): PartialSpec | null {
  const packageText = normalizeName(packageName);
  const partText = normalizeName(partName);
  const attributeText = normalizeName(
    Object.entries(attributes).map(([key, value]) => `${key}=${value}`).join(' '),
  );
  const context = `${packageText} ${partText} ${attributeText}`;
  const candidates = [packageText, partText].filter(Boolean);
  for (const text of candidates) {
    const parsed =
      parseKeystone5015Name(text, context) ??
      parseKeystone5015Name(partText, `${context} ${normalizeName(refDes)}`) ??
      parseTestPointName(text, refDes, actualPinCount) ??
      // Quad before dual flatpack: CQFP65 must never be captured by an
      // FP/CFP token elsewhere in a vendor name.
      parseQuadName(text, actualPinCount, geometryPitch) ??
      parseFlatpackName(text, actualPinCount, context, geometryPitch) ??
      parseElectrolyticName(text) ??
      parseThermistorName(text, refDes, context, actualPinCount) ??
      ((actualPinCount <= 2 || /(?:OSC|XO|TCXO|VCXO)[-_ ]?\d{4}/.test(text)) ? parseChipName(text, refDes, context) : null) ??
      parseNoLeadOrArrayName(text, actualPinCount, context) ??
      parseDualName(text, actualPinCount) ??
      parseSotName(text, actualPinCount) ??
      parseHeaderName(text, refDes, actualPinCount);
    if (parsed) return parsed;
  }
  return parseKeystone5015Name(partText, `${context} ${normalizeName(refDes)}`) ?? parseTestPointName(packageText, refDes, actualPinCount);
}

interface GeometryInference {
  points: PackagePinPosition[];
  thermalPads: PackagePinPosition[];
  pitchMm?: number;
  leadSpanXmm?: number;
  leadSpanYmm?: number;
  pinSides?: [number, number, number, number];
  rows?: number;
  cols?: number;
  exposedPadXmm?: number;
  exposedPadYmm?: number;
  pinOne?: { x: number; y: number };
  evidence: string[];
}

function clusterCount(values: number[], tolerance: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  let count = 0;
  let last = -Infinity;
  for (const value of sorted) {
    if (Math.abs(value - last) > tolerance) {
      count++;
      last = value;
    }
  }
  return count;
}

function inferPitch(points: PackagePinPosition[]): number | undefined {
  if (points.length < 2) return undefined;
  const nearest: number[] = [];
  for (let i = 0; i < points.length; i++) {
    let best = Infinity;
    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const distance = Math.hypot(points[i].xMm - points[j].xMm, points[i].yMm - points[j].yMm);
      if (distance > 0.05 && distance < best) best = distance;
    }
    if (best >= 0.2 && best <= 5.08) nearest.push(best);
  }
  const nearestPitch = median(nearest);
  // Staggered connectors (PCIe: two rows at 2 mm, offset by 1 mm) have a
  // nearest-neighbour distance twice the contact pitch. Axis-cluster
  // spacing recovers the true pitch; use it only when materially smaller.
  const axisPitch = (values: number[]): number | undefined => {
    const sorted = [...values].sort((a, b) => a - b);
    const centers: number[] = [];
    for (const value of sorted) {
      if (!centers.length || Math.abs(value - centers[centers.length - 1]) > 0.05) centers.push(value);
    }
    if (centers.length < 3) return undefined;
    const diffs = centers.slice(1).map((value, i) => value - centers[i])
      .filter((diff) => diff >= 0.2 && diff <= 5.08);
    if (!diffs.length) return undefined;
    // Require repeated support: a lone small diff from an offset/thermal
    // pin must not become the pitch. Candidate = smallest diff with at
    // least two occurrences within tolerance (staggered rows repeat it).
    const supported = diffs.filter((diff) =>
      diffs.filter((other) => Math.abs(other - diff) <= Math.max(0.03, diff * 0.05)).length >= 2);
    return supported.length ? Math.min(...supported) : undefined;
  };
  const axisCandidates = [
    axisPitch(points.map((p) => p.xMm)),
    axisPitch(points.map((p) => p.yMm)),
  ].filter((value): value is number => value !== undefined);
  const staggeredPitch = axisCandidates.length ? Math.min(...axisCandidates) : undefined;
  const pitch = staggeredPitch && (!nearestPitch || staggeredPitch < nearestPitch * 0.75)
    ? staggeredPitch
    : nearestPitch;
  if (!pitch) return undefined;
  const common = [0.3, 0.35, 0.4, 0.45, 0.5, 0.635, 0.65, 0.8, 1, 1.27, 2, 2.54];
  const snapped = common.find((candidate) => Math.abs(candidate - pitch) <= Math.max(0.015, pitch * 0.025));
  return snapped ?? pitch;
}

function localPadPoints(input: PackageResolveInput): PackagePinPosition[] {
  if (input.packageDefinition?.pins.length) {
    const seen = new Set<string>();
    const points: PackagePinPosition[] = [];
    for (const pin of input.packageDefinition.pins) {
      if (!Number.isFinite(pin.x) || !Number.isFinite(pin.y)) continue;
      const key = `${pin.number}:${Math.round(pin.x * 10000)},${Math.round(pin.y * 10000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      points.push({
        number: pin.number,
        xMm: pin.x,
        yMm: pin.y,
        widthMm: pin.widthMm,
        heightMm: pin.heightMm,
      });
    }
    return points;
  }
  if (!input.placement || !input.pads?.length) return [];
  const rotation = (input.placement.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const byPin = new Map<string, PackagePinPosition>();
  for (const pad of input.pads) {
    if (pad.componentRef !== input.placement.refDes) continue;
    const dx = pad.x - input.placement.x;
    const dy = pad.y - input.placement.y;
    let x = dx * cos - dy * sin;
    const y = dx * sin + dy * cos;
    if (input.placement.side === 'BOTTOM') x = -x;
    const key = pad.pin
      ? `pin:${pad.pin}`
      : `xy:${Math.round(x * 100)}:${Math.round(y * 100)}`;
    if (!byPin.has(key)) {
      const quarterTurn = Math.abs(Math.abs(Math.sin(rotation)) - 1) < 0.01;
      byPin.set(key, {
        number: pad.pin ?? '',
        xMm: x,
        yMm: y,
        widthMm: quarterTurn ? pad.heightMm : pad.widthMm,
        heightMm: quarterTurn ? pad.widthMm : pad.heightMm,
      });
    }
  }
  return [...byPin.values()];
}

function inferGeometry(input: PackageResolveInput): GeometryInference {
  const rawPoints = localPadPoints(input);
  const evidence: string[] = [];
  if (!rawPoints.length) return { points: [], thermalPads: [], evidence };

  const rawMinX = Math.min(...rawPoints.map((p) => p.xMm));
  const rawMaxX = Math.max(...rawPoints.map((p) => p.xMm));
  const rawMinY = Math.min(...rawPoints.map((p) => p.yMm));
  const rawMaxY = Math.max(...rawPoints.map((p) => p.yMm));
  const originX = (rawMinX + rawMaxX) / 2;
  const originY = (rawMinY + rawMaxY) / 2;

  const areas = rawPoints.map((p) => (p.widthMm ?? 0.3) * (p.heightMm ?? 0.3));
  const medianArea = median(areas) ?? 0.09;
  const exposed = rawPoints.filter((p, index) => {
    const centered = Math.hypot(p.xMm - originX, p.yMm - originY) < 0.75;
    return centered && (areas[index] > medianArea * 5 || /EP|THERM|GND|PAD/i.test(p.number));
  });
  const points = rawPoints.filter((p) => !exposed.includes(p));
  const usable = points.length ? points : rawPoints;
  const minX = Math.min(...usable.map((p) => p.xMm - (p.widthMm ?? 0) / 2));
  const maxX = Math.max(...usable.map((p) => p.xMm + (p.widthMm ?? 0) / 2));
  const minY = Math.min(...usable.map((p) => p.yMm - (p.heightMm ?? 0) / 2));
  const maxY = Math.max(...usable.map((p) => p.yMm + (p.heightMm ?? 0) / 2));
  const pitchMm = inferPitch(usable);
  const tolerance = Math.max(0.3, (pitchMm ?? 0.5) * 0.75);
  const centerMinX = Math.min(...usable.map((p) => p.xMm));
  const centerMaxX = Math.max(...usable.map((p) => p.xMm));
  const centerMinY = Math.min(...usable.map((p) => p.yMm));
  const centerMaxY = Math.max(...usable.map((p) => p.yMm));
  const pinCenterX = (centerMinX + centerMaxX) / 2;
  const pinCenterY = (centerMinY + centerMaxY) / 2;
  const pinSides: [number, number, number, number] = [
    usable.filter((p) => Math.abs(p.xMm - centerMinX) <= tolerance).length,
    usable.filter((p) => Math.abs(p.xMm - centerMaxX) <= tolerance).length,
    usable.filter((p) => Math.abs(p.yMm - centerMinY) <= tolerance).length,
    usable.filter((p) => Math.abs(p.yMm - centerMaxY) <= tolerance).length,
  ];
  const pinOnePoint = usable.find(
    (p) => p.number === '1' || p.number === 'A1' || p.number === input.packageDefinition?.pinOne,
  );
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  evidence.push(
    `IPC geometry: ${usable.length} pins, span ${spanX.toFixed(2)}×${spanY.toFixed(2)} mm` +
      (pitchMm ? `, pitch ${pitchMm.toFixed(3)} mm` : ''),
  );
  return {
    points: usable,
    thermalPads: exposed,
    pitchMm,
    leadSpanXmm: spanX,
    leadSpanYmm: spanY,
    pinSides,
    rows: clusterCount(usable.map((p) => p.yMm), Math.max(0.08, (pitchMm ?? 0.5) * 0.35)),
    cols: clusterCount(usable.map((p) => p.xMm), Math.max(0.08, (pitchMm ?? 0.5) * 0.35)),
    exposedPadXmm: exposed[0]?.widthMm,
    exposedPadYmm: exposed[0]?.heightMm,
    pinOne: pinOnePoint
      ? {
          x: spanX > 0 ? clamp(((pinOnePoint.xMm - pinCenterX) / (spanX / 2)), -1, 1) : -1,
          y: spanY > 0 ? clamp(((pinOnePoint.yMm - pinCenterY) / (spanY / 2)), -1, 1) : -1,
        }
      : undefined,
    evidence,
  };
}

function boundsSize(
  bounds: IpcPackageDefinition['outlineBoundsMm'],
): { x: number; y: number } | undefined {
  if (!bounds) return undefined;
  const x = bounds.maxX - bounds.minX;
  const y = bounds.maxY - bounds.minY;
  return x > 0.1 && y > 0.1 && x < 200 && y < 200 ? { x, y } : undefined;
}

function plausibleHeight(
  value: number | null | undefined,
  family: PackageFamily,
): number | undefined {
  if (!finitePositive(value)) return undefined;
  if (value > 80) return undefined;
  // Several exporters write a nominal 0.254 mm placeholder height for every
  // package. Do not let that flatten ICs and chip passives.
  if (value <= 0.3 && family !== 'generic' && family !== 'header') return undefined;
  return value;
}

function familyFromGeometry(
  input: PackageResolveInput,
  geometry: GeometryInference,
): PartialSpec | null {
  const pins = input.pinCount || geometry.points.length;
  const sides = geometry.pinSides;
  const ref = input.refDes ?? '';
  if ((pins <= 1 && /^TP\d/i.test(ref)) || (pins === 1 && !input.packageName)) {
    return {
      family: 'testpoint', code: 'TESTPOINT', subtype: 'TP',
      canonicalDesignation: 'test point (no component body)', construction: 'board pad',
      material: 'unknown', leadForm: 'none', bodyXmm: 0.9, bodyYmm: 0.9, bodyZmm: 0.04,
      pinCount: 1, confidence: 0.9, source: 'ipc-geometry',
      evidence: ['Test point — layout pad only, no model; single-terminal topology inferred from IPC geometry'],
    };
  }
  if (pins === 2 && /^[CRLD]\d/i.test(ref)) {
    return {
      family: 'chip', code: 'CHIP-GEOMETRY', material: 'ceramic', leadForm: 'chip-termination',
      pinCount: 2, confidence: 0.58, source: 'ipc-geometry',
      evidence: ['Two-terminal passive inferred from refdes and IPC pins'],
    };
  }
  if (sides && sides.every((count) => count >= 3) && pins >= 12) {
    const ceramic = /CQFP|CERAMIC/i.test(`${input.packageName} ${input.partName ?? ''}`);
    return {
      family: ceramic ? 'ceramic-qfp' : 'qfp',
      code: `${ceramic ? 'CQFP' : 'QFP'}${pins}`,
      material: ceramic ? 'ceramic' : 'plastic',
      leadForm: ceramic ? 'formed-flat' : 'gull-wing',
      pinCount: pins,
      confidence: 0.66,
      source: 'ipc-geometry',
      evidence: ['Four-sided lead arrangement inferred from IPC pin geometry'],
    };
  }
  if (sides && sides[0] >= 2 && sides[1] >= 2 && sides[2] <= 2 && sides[3] <= 2 && pins >= 4) {
    const ceramic = /CDFP|CFP|CERAMIC|MIL|SPACE|1835|5962/i.test(`${input.packageName} ${input.partName ?? ''}`);
    const flatpack = ceramic || /(?:^|[_-])FP\d/i.test(input.packageName);
    return {
      family: flatpack ? (ceramic ? 'ceramic-flatpack' : 'flatpack') : 'soic',
      code: flatpack ? `${ceramic ? 'CDFP' : 'FP'}${pins}` : `SOIC${pins}`,
      canonicalDesignation: flatpack ? `${ceramic ? 'ceramic dual flatpack' : 'dual flatpack'} ${pins}` : `SOIC ${pins}`,
      construction: ceramic ? 'ceramic hermetic' : 'plastic molded',
      material: ceramic ? 'ceramic' : 'plastic',
      leadForm: flatpack ? 'formed-flat' : 'gull-wing',
      pinCount: pins, confidence: 0.68, source: 'ipc-geometry',
      evidence: ['Two-sided lead arrangement inferred from IPC pin geometry'],
    };
  }
  if ((geometry.rows ?? 0) >= 3 && (geometry.cols ?? 0) >= 3 && pins >= 9) {
    const token = /(CCGA|CGA|LGA|BGA)/i.exec(`${input.packageName} ${input.partName ?? ''}`)?.[1]?.toUpperCase();
    const hiRelLga = token === 'LGA' && pins >= 100 && pins < 1000;
    const family: PackageFamily = token?.includes('CGA') || hiRelLga ? 'cga' : token === 'LGA' ? 'lga' : 'bga';
    return {
      family, code: hiRelLga ? `LGA${pins}-CCGA` : `${token ?? 'BGA'}${pins}`,
      subtype: hiRelLga ? 'LGA-CCGA' : token,
      canonicalDesignation: hiRelLga
        ? `LGA ${pins} with column attach (CCGA assumed for hi-rel)`
        : `${family === 'lga' ? 'land grid array' : family === 'cga' ? 'column grid array' : 'ball grid array'} ${pins}`,
      material: family === 'cga' ? 'ceramic' : 'plastic',
      leadForm: family === 'lga' ? 'land' : family === 'cga' ? 'column' : 'ball',
      columnHeightMm: family === 'cga' ? 2.2 : undefined,
      columnDiameterMm: family === 'cga' ? 0.51 : undefined,
      pinCount: pins, confidence: 0.66, source: 'ipc-geometry',
      dimensionSource: 'IPC geometry',
      evidence: [
        'Grid terminal arrangement inferred from IPC pin geometry',
        ...(hiRelLga ? ['Hi-rel default: LGA lands assumed column-attached as CCGA; columns 2.20 mm tall × 0.51 mm diameter'] : []),
      ],
    };
  }
  return null;
}

function largestOutlineRing(
  definition: IpcPackageDefinition | null | undefined,
): { ring: Array<{ x: number; y: number }>; source: 'package-outline' | 'assembly-outline' } | undefined {
  const candidates: Array<{ ring: Array<{ x: number; y: number }>; source: 'package-outline' | 'assembly-outline' }> = [
    ...(definition?.outlinePolygonsMm ?? []).map((ring) => ({ ring, source: 'package-outline' as const })),
    ...(definition?.assemblyPolygonsMm ?? []).map((ring) => ({ ring, source: 'assembly-outline' as const })),
  ];
  let best: (typeof candidates)[number] | undefined;
  let bestArea = 0;
  for (const candidate of candidates) {
    const pts = candidate.ring.filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));
    if (pts.length < 3) continue;
    let twiceArea = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      twiceArea += a.x * b.y - b.x * a.y;
    }
    const area = Math.abs(twiceArea) / 2;
    // Prefer the package outline over the assembly drawing at equal area.
    const score = area * (candidate.source === 'package-outline' ? 1.001 : 1);
    if (score > bestArea) {
      bestArea = score;
      best = { ring: pts, source: candidate.source };
    }
  }
  return best;
}

export function resolvePackageSpec(input: PackageResolveInput): PackageSpec {
  const geometry = inferGeometry(input);
  const actualPins = input.pinCount || geometry.points.length || 0;
  const packageParsed = parsePackageName(
    input.packageName,
    input.partName ?? '',
    input.refDes ?? '',
    actualPins,
    geometry.pitchMm,
    input.attributes ?? {},
  );
  const milParsed = input.partName ? parseMilPartNumber(input.partName) : null;
  const keystoneByPart = input.partName && /^TP\d/i.test(input.refDes ?? '')
    ? parseKeystone5015Name(normalizeName(input.partName), normalizeName(input.refDes ?? ''))
    : null;
  const verificationEvidence: string[] = [];
  let parsed: PartialSpec | null = keystoneByPart ?? packageParsed;
  if (milParsed) {
    const milHasBody = finitePositive(milParsed.bodyXmm) && finitePositive(milParsed.bodyYmm);
    const packageWeak = !packageParsed || packageParsed.family === 'generic' ||
      (milParsed.family === 'ceramic-discrete' && packageParsed.family === 'qfn') ||
      (milParsed.passiveKind && packageParsed.code === 'CHIP-GEOMETRY');
    if (milHasBody && packageWeak) {
      parsed = milParsed;
      verificationEvidence.push(
        `Part-number verifier supplied the outline${packageParsed ? ` (package name alone decoded as ${packageParsed.family})` : ''}` +
        (packageParsed?.bodyXmm && milParsed.bodyXmm
          ? `; package-name body ${packageParsed.bodyXmm.toFixed(2)}×${(packageParsed.bodyYmm ?? 0).toFixed(2)} mm ${Math.abs(packageParsed.bodyXmm - milParsed.bodyXmm) <= 0.4 ? 'agrees with' : 'conflicts with'} part-number outline`
          : ''),
      );
    } else if (packageParsed) {
      // Keep package-name dimensions (they encode the as-placed body), but
      // let a specific MIL decode correct family/material/construction.
      const merged: PartialSpec = { ...packageParsed, evidence: [...packageParsed.evidence] };
      const blockMilFamilyOverride =
        (milParsed.family === 'ceramic-discrete' && packageParsed.passiveKind === 'melf') ||
        (packageParsed.dimensionSource === 'parsed-name' &&
          packageParsed.family !== 'generic' &&
          packageParsed.family !== 'chip' &&
          packageParsed.family !== 'polarized-chip' &&
          !(milParsed.family === 'ceramic-discrete' && packageParsed.family === 'qfn'));
      if (milParsed.family && milParsed.family !== packageParsed.family &&
          (milParsed.family === 'ceramic-discrete' || milParsed.passiveKind) &&
          !blockMilFamilyOverride) {
        verificationEvidence.push(
          `Conflict: package name decoded as ${packageParsed.family}, part number as ${milParsed.family}; using part-number family with package-name dimensions`,
        );
        merged.family = milParsed.family;
        merged.code = milParsed.code ?? merged.code;
        merged.subtype = milParsed.subtype ?? merged.subtype;
        merged.canonicalDesignation = milParsed.canonicalDesignation ?? merged.canonicalDesignation;
        merged.construction = milParsed.construction ?? merged.construction;
        merged.material = milParsed.material ?? merged.material;
        merged.leadForm = milParsed.leadForm ?? merged.leadForm;
        merged.passiveKind = milParsed.passiveKind ?? merged.passiveKind;
        merged.polarized = milParsed.polarized ?? merged.polarized;
      } else if (milParsed.family && milParsed.family !== packageParsed.family && blockMilFamilyOverride) {
        verificationEvidence.push(
          `Conflict: part number decoded as ${milParsed.family}, retaining parsed package-name family ${packageParsed.family}`,
        );
      } else if (milHasBody && packageParsed.bodyXmm && packageParsed.bodyYmm) {
        const dx = Math.abs((milParsed.bodyXmm ?? 0) - packageParsed.bodyXmm);
        const dy = Math.abs((milParsed.bodyYmm ?? 0) - packageParsed.bodyYmm);
        verificationEvidence.push(dx <= 0.4 && dy <= 0.4
          ? `Part-number and package-name outlines agree (${(milParsed.bodyXmm ?? 0).toFixed(2)}×${(milParsed.bodyYmm ?? 0).toFixed(2)} vs ${packageParsed.bodyXmm.toFixed(2)}×${packageParsed.bodyYmm.toFixed(2)} mm)`
          : `Conflict: part-number outline ${(milParsed.bodyXmm ?? 0).toFixed(2)}×${(milParsed.bodyYmm ?? 0).toFixed(2)} mm differs from package-name outline ${packageParsed.bodyXmm.toFixed(2)}×${packageParsed.bodyYmm.toFixed(2)} mm; using package-name dimensions, IPC geometry authoritative for pads`);
        if (milParsed.subtype && !merged.subtype?.startsWith('CWR')) merged.subtype = milParsed.subtype;
        if (milParsed.construction && !merged.construction) merged.construction = milParsed.construction;
      }
      merged.partNumberDecode = milParsed.partNumberDecode;
      merged.evidence.push(...milParsed.evidence);
      parsed = merged;
    } else {
      parsed = milParsed;
    }
  }
  parsed = parsed ?? familyFromGeometry(input, geometry);

  const evidence = [...(parsed?.evidence ?? []), ...verificationEvidence, ...geometry.evidence];
  const family = parsed?.family ?? 'generic';
  const pinCount = Math.max(1, actualPins || parsed?.pinCount || 2);
  const pinCountRatio = parsed?.pinCount && actualPins
    ? Math.max(parsed.pinCount, actualPins) / Math.min(parsed.pinCount, actualPins)
    : 1;
  const severePinCountMismatch = Boolean(parsed?.pinCount && actualPins &&
    Math.abs(parsed.pinCount - actualPins) > 4 && pinCountRatio > 1.5);
  if (parsed?.pinCount && actualPins && parsed.pinCount !== actualPins) {
    evidence.push(`${severePinCountMismatch ? 'Conflict: ' : ''}Name pin count ${parsed.pinCount} differs from IPC pin count ${actualPins}; using IPC`);
  }

  const assemblySize = boundsSize(input.packageDefinition?.assemblyBoundsMm ?? null);
  const outlineSize = boundsSize(input.packageDefinition?.outlineBoundsMm ?? null);
  const placeholder = input.placeholderMm;
  const placeholderLocal = placeholder
    ? (() => {
        const rotation = Math.abs(((placeholder.rotationDeg ?? 0) % 180 + 180) % 180);
        const swapped = rotation > 45 && rotation < 135;
        return swapped ? { x: placeholder.y, y: placeholder.x, z: placeholder.z } : placeholder;
      })()
    : undefined;

  let bodyX = parsed?.bodyXmm;
  let bodyY = parsed?.bodyYmm;
  let dimensionSource = parsed?.dimensionSource;
  const parsedProvenance = classifyDimensionSource(dimensionSource);
  const estimatedBody = parsed?.estimatedBody
    ?? (parsedProvenance === 'inferred'
      && parsed?.evidence.some((entry) => entry.startsWith('Estimated ')));
  const explicitBody = parsedProvenance === 'parsed' || parsedProvenance === 'standard';
  // AssemblyDrawing bounds are often courtyard/footprint extents, not the
  // physical body (testcase10 SMC0805: 4.32×2.29 mm assembly vs 2.0×1.25 mm
  // EIA body). Only let them replace a non-explicit parsed body when the
  // sorted-axis ratios are plausible; estimated bodies may still use them.
  const assemblyPlausible = (() => {
    if (!assemblySize || !bodyX || !bodyY) return true;
    // Orientation-aware: a rotated courtyard must not pass by axis sorting.
    const ratios = [assemblySize.x / bodyX, assemblySize.y / bodyY];
    if (Math.max(...ratios) <= 1.45 && Math.min(...ratios) >= 0.55) return true;
    // Estimated bodies are unreliable; assembly bounds within the IPC lead
    // span are still plausible body evidence (not a courtyard beyond pads).
    if (estimatedBody && geometry.leadSpanXmm && geometry.leadSpanYmm) {
      return assemblySize.x <= geometry.leadSpanXmm * 1.15 &&
        assemblySize.y <= geometry.leadSpanYmm * 1.15 &&
        assemblySize.x >= bodyX * 0.55 && assemblySize.y >= bodyY * 0.55;
    }
    return false;
  })();
  if (assemblySize && !explicitBody && !assemblyPlausible && bodyX && bodyY) {
    evidence.push(`Conflict: assembly outline ${assemblySize.x.toFixed(2)}×${assemblySize.y.toFixed(2)} mm is implausible vs resolved body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm (likely courtyard); keeping resolved body`);
  }
  if (assemblySize && !explicitBody && assemblyPlausible && family !== 'testpoint') {
    bodyX = assemblySize.x;
    bodyY = assemblySize.y;
    dimensionSource = 'IPC geometry (assembly outline)';
    evidence.push(`Dimension source: IPC geometry assembly outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm`);
  } else if (estimatedBody && geometry.leadSpanXmm && geometry.leadSpanYmm &&
      (family.includes('flatpack') || family.includes('qfp'))) {
    const allowance = 2.0;
    bodyX = Math.max(0.3, geometry.leadSpanXmm - allowance * 2);
    bodyY = family.includes('flatpack')
      ? Math.max(0.3, geometry.leadSpanYmm + 2.0)
      : Math.max(0.3, geometry.leadSpanYmm - allowance * 2);
    dimensionSource = 'IPC geometry (pad span minus formed-lead allowance)';
    evidence.push(`Dimension source: IPC geometry; body ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm derived from pad span minus ${allowance.toFixed(2)} mm formed-lead allowance`);
  } else if (estimatedBody && (outlineSize || placeholderLocal)) {
    bodyX = undefined;
    bodyY = undefined;
  }
  if ((!bodyX || !bodyY) && assemblySize) {
    bodyX = assemblySize.x;
    bodyY = assemblySize.y;
    dimensionSource = 'IPC geometry (assembly outline)';
    evidence.push(`Assembly outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm`);
  }
  if ((!bodyX || !bodyY) && geometry.leadSpanXmm && geometry.leadSpanYmm) {
    const insetX = family === 'chip' || family === 'polarized-chip' ? 0.25 :
      family.includes('flatpack') ? 2.0 :
      family.includes('qfp') ? 2.0 :
      family === 'lga' || family === 'cga' || family === 'bga' ? -0.5 :
      family === 'header' ? 0.7 : 0.8;
    const insetY = family === 'chip' || family === 'polarized-chip' ? 0.45 :
      family.includes('flatpack') ? -1.0 :
      family.includes('qfp') ? 2.0 :
      family === 'lga' || family === 'cga' || family === 'bga' ? -0.5 :
      family === 'header' ? 0.7 : 0.35;
    bodyX = Math.max(0.3, geometry.leadSpanXmm - insetX * 2);
    bodyY = Math.max(0.3, geometry.leadSpanYmm - insetY * 2);
    dimensionSource = 'IPC geometry (pad span minus formed-lead allowance)';
    evidence.push('Body estimated inset from IPC lead span');
  }
  if ((!bodyX || !bodyY) && outlineSize) {
    bodyX = Math.max(0.3, outlineSize.x - 0.5);
    bodyY = Math.max(0.3, outlineSize.y - 0.5);
    dimensionSource = 'IPC geometry (package outline)';
    evidence.push(`Dimension source: IPC geometry package outline ${outlineSize.x.toFixed(2)}×${outlineSize.y.toFixed(2)} mm`);
  }
  if (family === 'header' && placeholderLocal) {
    bodyX = placeholderLocal.x;
    bodyY = placeholderLocal.y;
    dimensionSource = 'IPC placeholder (original low-poly box)';
    evidence.push(`Dimension source: original low-poly box ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm`);
  } else if ((!bodyX || !bodyY) && placeholderLocal) {
    bodyX = placeholderLocal.x;
    bodyY = placeholderLocal.y;
    evidence.push('Placeholder bounds used as body-size fallback');
  }
  bodyX = clamp(bodyX ?? 2.4, 0.2, 120);
  bodyY = clamp(bodyY ?? 1.6, 0.2, 120);
  if ((family === 'lga' || family === 'cga' || family === 'bga') && geometry.leadSpanXmm && geometry.leadSpanYmm) {
    const coveredX = geometry.leadSpanXmm + 0.6;
    const coveredY = geometry.leadSpanYmm + 0.6;
    if (bodyX < coveredX || bodyY < coveredY) {
      evidence.push('Array body expanded to cover IPC land/ball/column extent');
      bodyX = Math.max(bodyX, coveredX);
      bodyY = Math.max(bodyY, coveredY);
    }
  }
  if (family === 'testpoint') {
    bodyX = Math.min(bodyX, 1.2);
    bodyY = Math.min(bodyY, 1.2);
  }

  // Align a two-terminal body with its actual pin axis.
  if ((family === 'chip' || family === 'polarized-chip') && geometry.points.length >= 2) {
    const xs = geometry.points.map((p) => p.xMm);
    const ys = geometry.points.map((p) => p.yMm);
    const xSpan = Math.max(...xs) - Math.min(...xs);
    const ySpan = Math.max(...ys) - Math.min(...ys);
    if (ySpan > xSpan && bodyX > bodyY) {
      [bodyX, bodyY] = [bodyY, bodyX];
      evidence.push('Chip body rotated to IPC pin axis');
    }
  }

  const componentHeight = plausibleHeight(input.componentHeightMm, family);
  const packageHeight = plausibleHeight(input.packageDefinition?.heightMm, family);
  const placeholderHeight = plausibleHeight(placeholderLocal?.z, family);
  const bodyZ = family === 'testpoint'
    ? 0.04
    : clamp(
        (family === 'header' ? placeholderHeight ?? componentHeight ?? parsed?.bodyZmm : parsed?.bodyZmm ?? componentHeight ?? packageHeight ?? placeholderHeight) ??
          (pinCount >= 8 ? 1.4 : 0.75),
        0.15,
        80,
      );
  if (!parsed?.bodyZmm && (componentHeight || packageHeight)) {
    evidence.push(`Height ${bodyZ.toFixed(2)} mm from IPC component/package data`);
  }

  let pitch = parsed?.pitchMm;
  const explicitHeaderPitch = parsed?.explicitHeaderPitch ?? false;
  // Two-terminal pad-centre spacing is not a package pitch; keep the
  // standard-table pitch for lead width / KiCad matching.
  const twoTerminal = family === 'chip' || family === 'polarized-chip' || pinCount <= 2;
  const geometryPitchUsable = geometry.pitchMm && !twoTerminal &&
    (family !== 'header' || !explicitHeaderPitch || !pitch ||
      Math.abs(geometry.pitchMm - pitch) / pitch <= 0.25);
  if (geometryPitchUsable && geometry.pitchMm && (!pitch || Math.abs(geometry.pitchMm - pitch) / pitch > 0.08)) {
    if (pitch) evidence.push(`Geometry pitch ${geometry.pitchMm.toFixed(3)} mm overrides name pitch ${pitch.toFixed(3)} mm`);
    pitch = geometry.pitchMm;
  }
  pitch = clamp(pitch ?? 1.27, 0.2, 5.08);

  let leadLength = parsed?.leadLengthMm ??
    (family.includes('qfp') || family.includes('flatpack') ? 2.0 : family === 'soic' ? 1.1 : family === 'chip' ? bodyX * 0.22 : 0.6);
  if ((family.includes('flatpack') || family.includes('qfp')) && geometry.leadSpanXmm) {
    const installed = Math.max(0.35, (geometry.leadSpanXmm - bodyX) / 2);
    if (Math.abs(installed - leadLength) > 0.05) {
      evidence.push(`Installed formed lead length ${installed.toFixed(2)} mm derived from IPC pad span; unformed length not drawn`);
    }
    leadLength = installed;
  }
  const leadSpanX = geometry.leadSpanXmm ?? parsed?.leadSpanXmm ?? bodyX + leadLength * 2;
  const leadSpanY = geometry.leadSpanYmm ?? parsed?.leadSpanYmm ?? bodyY + leadLength * 2;
  const conflictCount = evidence.filter((entry) => entry.startsWith('Conflict:')).length;
  const confidence = Math.min(
    clamp(
      (parsed?.confidence ?? 0.35) + (geometry.points.length && !conflictCount ? 0.05 : 0) -
        (severePinCountMismatch ? 0.25 : 0) - Math.min(0.2, conflictCount * 0.08),
      0.05,
      0.99,
    ),
    severePinCountMismatch ? 0.59 : conflictCount ? 0.74 : 0.99,
  );
  // Quad topology override: a QFP/CQFP/PLCC/LCC has leads on all four
  // sides by definition. IPC pad capture sometimes only surfaces two
  // sides (other sides on another layer/feature type); trusting that
  // pinSides rendered CQFPs with leads on 2 of 4 sides.
  const isQuad = family.includes('qfp') || family === 'plcc' || family === 'lcc';
  let pinSides = geometry.pinSides;
  if (isQuad && pinCount >= 8) {
    const covered = pinSides ? pinSides.filter((c) => c > 0).length : 0;
    if (!pinSides || covered < 4) {
      const base = Math.floor(pinCount / 4);
      const remainder = pinCount % 4;
      pinSides = [base + (remainder > 0 ? 1 : 0), base + (remainder > 1 ? 1 : 0), base, base + (remainder > 2 ? 1 : 0)];
      evidence.push(`Quad topology: leads distributed on all 4 sides (${pinSides.join('/')}); IPC pad capture covered ${covered} side(s)`);
    }
  }
  if (family === 'ceramic-discrete' && parsed?.subtype === 'SMD-0.5' && milParsed?.partNumberDecode?.includes('5962')) {
    verificationEvidence.push('5962 case-letter candidate corroborated by SMD-0.5/CBCC1-N3 footprint signature; letter alone was not generalized');
  }

  // Centered package-local frame shared by pins, thermal pads, and the
  // IPC outline ring: pin-bbox center when pins exist (originOffsetMm
  // restores the as-placed origin in the viewer), else outline center.
  const outline = largestOutlineRing(input.packageDefinition);
  const frameCenter = geometry.points.length
    ? {
        x: (Math.min(...geometry.points.map((pt) => pt.xMm)) + Math.max(...geometry.points.map((pt) => pt.xMm))) / 2,
        y: (Math.min(...geometry.points.map((pt) => pt.yMm)) + Math.max(...geometry.points.map((pt) => pt.yMm))) / 2,
      }
    : outline
      ? {
          x: (Math.min(...outline.ring.map((pt) => pt.x)) + Math.max(...outline.ring.map((pt) => pt.x))) / 2,
          y: (Math.min(...outline.ring.map((pt) => pt.y)) + Math.max(...outline.ring.map((pt) => pt.y))) / 2,
        }
      : undefined;
  const centeredPins = geometry.points.length && frameCenter
    ? geometry.points.map((pt) => ({ ...pt, xMm: pt.xMm - frameCenter.x, yMm: pt.yMm - frameCenter.y }))
    : undefined;
  const centeredThermal = frameCenter
    ? geometry.thermalPads.map((pt) => ({ ...pt, xMm: pt.xMm - frameCenter.x, yMm: pt.yMm - frameCenter.y }))
    : [];
  // Pad-sourced pins are x-flipped for bottom placements (localPadPoints);
  // mirror the outline the same way so body and pins stay aligned. When
  // pins come from the package definition, the viewer mirror handles both.
  const outlineMirrorX = !input.packageDefinition?.pins.length && input.placement?.side === 'BOTTOM' ? -1 : 1;
  const centeredOutline = outline && frameCenter
    ? outline.ring.map((pt) => ({ x: outlineMirrorX * pt.x - frameCenter.x, y: pt.y - frameCenter.y }))
    : undefined;
  if (centeredOutline) {
    evidence.push(`IPC ${outline?.source === 'assembly-outline' ? 'assembly' : 'package'} outline polygon captured (${centeredOutline.length} points)`);
  }
  if (centeredThermal.length) {
    evidence.push(`${centeredThermal.length} exposed/thermal pad(s) retained separately from signal pins`);
  }

  const pinOneCentered = centeredPins?.find((p) => p.number === '1' || p.number === 'A1');
  const fieldProvenance: PackageSpec['fieldProvenance'] = {
    body: evidence.some((e) => e.startsWith('Conflict: assembly outline')) ? 'conflict'
      : classifyDimensionSource(dimensionSource) === 'ipc' ? 'parsed'
      : ['parsed', 'standard'].includes(classifyDimensionSource(dimensionSource) ?? '') ? 'standard' : 'inferred',
    height: componentHeight || packageHeight ? 'parsed' : parsed?.bodyZmm ? 'standard' : 'inferred',
    material: evidence.some((e) => e.startsWith('Conflict: package name decoded') || e.startsWith('Conflict: part number decoded')) ? 'conflict'
      : parsed?.material && parsed.material !== 'unknown' ? 'standard' : 'inferred',
    pitch: geometryPitchUsable && geometry.pitchMm ? 'parsed' : parsed?.pitchMm ? 'standard' : 'inferred',
    pinOne: pinOneCentered ? 'parsed' : 'inferred',
  };
  return {
    family,
    code: parsed?.code ?? `GEN_${Math.round(bodyX * 10)}X${Math.round(bodyY * 10)}_${pinCount}`,
    subtype: parsed?.subtype,
    passiveKind: parsed?.passiveKind,
    canonicalDesignation: parsed?.canonicalDesignation,
    construction: parsed?.construction,
    material: parsed?.material ?? 'unknown',
    leadForm: parsed?.leadForm ?? 'unknown',
    bodyXmm: bodyX,
    bodyYmm: bodyY,
    bodyZmm: bodyZ,
    pinCount,
    pitchMm: pitch,
    leadSpanXmm: leadSpanX,
    leadSpanYmm: leadSpanY,
    leadLengthMm: leadLength,
    unformedLeadLengthMm: parsed?.unformedLeadLengthMm,
    leadWidthMm: parsed?.leadWidthMm ?? clamp(pitch * 0.37, 0.12, 0.6),
    leadThicknessMm: parsed?.leadThicknessMm ?? clamp(pitch * 0.13, 0.06, 0.2),
    columnHeightMm: parsed?.columnHeightMm,
    columnDiameterMm: parsed?.columnDiameterMm,
    dimensionSource,
    dimensionProvenance: classifyDimensionSource(dimensionSource),
    estimatedBody,
    explicitHeaderPitch,
    exposedPadXmm: geometry.exposedPadXmm ?? parsed?.exposedPadXmm,
    exposedPadYmm: geometry.exposedPadYmm ?? parsed?.exposedPadYmm,
    polarized: parsed?.polarized,
    pinPositions: centeredPins,
    thermalPads: centeredThermal.length ? centeredThermal : undefined,
    outlinePolygonMm: centeredOutline,
    outlineSource: outline?.source,
    originOffsetMm: frameCenter,
    pinSides,
    pinOne: geometry.pinOne,
    pinOneMm: pinOneCentered ? { x: pinOneCentered.xMm, y: pinOneCentered.yMm, number: pinOneCentered.number } : undefined,
    pitchConfidence: geometry.pitchMm ? 0.9 : parsed?.pitchMm ? 0.75 : 0.4,
    fieldProvenance,
    rows: geometry.rows ?? parsed?.rows,
    cols: geometry.cols ?? parsed?.cols,
    confidence,
    confidenceLabel: confidence >= 0.85 ? 'high' : confidence >= 0.6 ? 'medium' : 'low',
    evidence,
    packageDecode: packageParsed
      ? `Package name: ${packageParsed.canonicalDesignation ?? packageParsed.code} (${packageParsed.family})`
      : `Package name: no family decode for ${input.packageName || '(unnamed)'}`,
    partNumberDecode: parsed?.partNumberDecode ?? milParsed?.partNumberDecode,
    verificationEvidence,
    source: parsed?.source ?? 'generic-fallback',
  };
}

function pinLayoutHash(spec: PackageSpec): string {
  if (!spec.pinPositions?.length) return '';
  let hash = 0x811c9dc5;
  const text = [...spec.pinPositions]
    .sort((a, b) => a.number.localeCompare(b.number) || a.xMm - b.xMm || a.yMm - b.yMm)
    .map((pin) => `${pin.number}:${Math.round(pin.xMm * 1000)},${Math.round(pin.yMm * 1000)}`)
    .join(';');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * The IPC outline is the body only when its bbox plausibly matches the
 * resolved body dims. A materially larger ring is a courtyard/keepout
 * and must not become the body; a sliver ring is a marking, not a body.
 */
export function usableOutlinePolygon(spec: PackageSpec): Array<{ x: number; y: number }> | undefined {
  if (!spec.outlinePolygonMm?.length) return undefined;
  const ring: Array<{ x: number; y: number }> = [];
  for (const pt of spec.outlinePolygonMm) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const last = ring[ring.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1e-6) continue;
    ring.push({ x: pt.x, y: pt.y });
  }
  while (ring.length > 1 && Math.hypot(ring[0].x - ring[ring.length - 1].x, ring[0].y - ring[ring.length - 1].y) < 1e-6) {
    ring.pop();
  }
  if (ring.length < 3) return undefined;
  const xs = ring.map((pt) => pt.x);
  const ys = ring.map((pt) => pt.y);
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  if (w < 0.1 || h < 0.1) return undefined;
  const tolX = Math.max(0.3, spec.bodyXmm * 0.15);
  const tolY = Math.max(0.3, spec.bodyYmm * 0.15);
  if (Math.abs(w - spec.bodyXmm) > tolX || Math.abs(h - spec.bodyYmm) > tolY) return undefined;
  let twiceArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    twiceArea += a.x * b.y - b.x * a.y;
  }
  if (Math.abs(twiceArea) / 2 < w * h * 0.25) return undefined;
  return ring;
}

function outlineLayoutHash(spec: PackageSpec): string {
  const parts: string[] = [];
  if (spec.outlinePolygonMm?.length) {
    parts.push(spec.outlinePolygonMm.map((pt) => `${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)}`).join(';'));
  }
  if (spec.thermalPads?.length) {
    parts.push([...spec.thermalPads]
      .sort((a, b) => a.number.localeCompare(b.number) || a.xMm - b.xMm || a.yMm - b.yMm)
      .map((pin) => `${pin.number}:${Math.round(pin.xMm * 1000)},${Math.round(pin.yMm * 1000)},${Math.round((pin.widthMm ?? 0) * 1000)}x${Math.round((pin.heightMm ?? 0) * 1000)}`)
      .join(';'));
  }
  if (!parts.length) return '';
  let hash = 0x811c9dc5;
  const text = parts.join('|');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function packageSpecKey(spec: PackageSpec): string {
  const rounded = (value: number | undefined) => Math.round((value ?? 0) * 1000);
  return [
    'proc5',
    spec.family,
    spec.code,
    spec.subtype ?? '',
    spec.passiveKind ?? '',
    spec.material,
    spec.leadForm,
    rounded(spec.bodyXmm),
    rounded(spec.bodyYmm),
    rounded(spec.bodyZmm),
    spec.pinCount,
    rounded(spec.pitchMm),
    rounded(spec.leadSpanXmm),
    rounded(spec.leadSpanYmm),
    rounded(spec.leadLengthMm),
    rounded(spec.leadWidthMm),
    rounded(spec.leadThicknessMm),
    rounded(spec.columnHeightMm),
    rounded(spec.columnDiameterMm),
    rounded(spec.exposedPadXmm),
    rounded(spec.exposedPadYmm),
    rounded(spec.originOffsetMm?.x),
    rounded(spec.originOffsetMm?.y),
    spec.polarized ? 'pol' : '',
    spec.pinSides?.join('-') ?? '',
    spec.rows ?? '',
    spec.cols ?? '',
    spec.pinPositions?.length ?? 0,
    pinLayoutHash(spec),
    spec.thermalPads?.length ?? 0,
    outlineLayoutHash(spec),
    spec.pinOneMm ? `${Math.round(spec.pinOneMm.x*1000)},${Math.round(spec.pinOneMm.y*1000)}` : '',
    spec.fieldProvenance ? Object.values(spec.fieldProvenance).join('-') : '',
  ].join(':');
}

export function summarizePackageSpec(spec: PackageSpec): string {
  const designation = spec.canonicalDesignation ?? spec.code;
  return `${designation} · ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)}×${spec.bodyZmm.toFixed(2)} mm · ${spec.pinCount} pins · P${spec.pitchMm.toFixed(3)} · ${spec.leadForm}`;
}
