import type {
  IpcComponentPlacement,
  IpcPackageDefinition,
  IpcPadFeature,
} from '../../core/ipcGeometryParser';

export type PackageFamily =
  | 'chip'
  | 'polarized-chip'
  | 'soic'
  | 'qfp'
  | 'ceramic-qfp'
  | 'qfn'
  | 'bga'
  | 'sot'
  | 'electrolytic'
  | 'dip'
  | 'ceramic-dip'
  | 'plcc'
  | 'lcc'
  | 'header'
  | 'generic';

export type PackageMaterial =
  | 'plastic'
  | 'ceramic'
  | 'metal-lid'
  | 'tantalum'
  | 'electrolytic'
  | 'unknown';

export type LeadForm =
  | 'chip-termination'
  | 'gull-wing'
  | 'flat'
  | 'j-lead'
  | 'castellated'
  | 'no-lead'
  | 'ball'
  | 'through-hole'
  | 'unknown';

export interface PackagePinPosition {
  number: string;
  xMm: number;
  yMm: number;
  widthMm?: number;
  heightMm?: number;
}

export interface PackageSpec {
  family: PackageFamily;
  code: string;
  subtype?: string;
  material: PackageMaterial;
  leadForm: LeadForm;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm: number;
  pinCount: number;
  pitchMm: number;
  leadSpanXmm?: number;
  leadSpanYmm?: number;
  leadLengthMm?: number;
  leadWidthMm?: number;
  exposedPadXmm?: number;
  exposedPadYmm?: number;
  polarized?: boolean;
  pinPositions?: PackagePinPosition[];
  /** Left, right, bottom, top counts in package-local coordinates. */
  pinSides?: [number, number, number, number];
  pinOne?: { x: number; y: number };
  rows?: number;
  cols?: number;
  confidence: number;
  confidenceLabel: 'high' | 'medium' | 'low';
  evidence: string[];
  source: 'parsed-name' | 'ipc-geometry' | 'standard-table' | 'generic-fallback';
}

export interface PackageResolveInput {
  packageName: string;
  partName?: string;
  refDes?: string;
  pinCount?: number;
  mount?: string;
  attributes?: Readonly<Record<string, string>>;
  packageDefinition?: IpcPackageDefinition | null;
  componentHeightMm?: number | null;
  placement?: IpcComponentPlacement | null;
  pads?: readonly IpcPadFeature[];
  placeholderMm?: { x: number; y: number; z?: number; rotationDeg?: number } | null;
}

type PartialSpec = Partial<PackageSpec> & { evidence: string[] };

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
  const match = /(?:^|[^0-9])(\d+(?:\.\d+)?)\s*X\s*(\d+(?:\.\d+)?)\s*MM(?=$|[^A-Z0-9])/.exec(text);
  if (!match) return undefined;
  const x = Number(match[1]);
  const y = Number(match[2]);
  return x > 0 && y > 0 ? { x, y } : undefined;
}

function explicitPitch(text: string): number | undefined {
  const match = /(?:^|[_-])P(?:ITCH)?(\d+(?:\.\d+)?)\s*MM(?=$|[^A-Z0-9])/.exec(text);
  if (!match) return undefined;
  const pitch = Number(match[1]);
  return pitch >= 0.2 && pitch <= 5.08 ? pitch : undefined;
}

function pinCountFromName(text: string, familyPattern: string): number | undefined {
  const match = new RegExp(`${familyPattern}[-_ ]?(\\d{1,4})(?=$|[^0-9])`).exec(text);
  if (!match) return undefined;
  const count = Number(match[1]);
  return count >= 2 && count <= 2500 ? count : undefined;
}

function parseChipName(text: string, refDes: string): PartialSpec | null {
  const ipc = /^(CAPCAV|CAPCAF|CAPCWR|CAPPC|CAPCP|CAPMP|CAPM|CAPC|RESC|INDC)(\d{3,4})X(\d{2,4})(?:X(\d{2,4}))?(?:L(\d{2,3})(?:X(\d{2,3}))?)?([LMN])?(?=$|[_-])/.exec(text);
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
    const polarized = prefix.includes('P') && prefix !== 'CAPC';
    return {
      family: polarized ? 'polarized-chip' : 'chip',
      code: text.split(/[_-]/)[0],
      subtype: prefix,
      material: prefix.startsWith('CAPM') ? 'tantalum' : 'ceramic',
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

  const metric = /(?:^|[_-])(0402|0603|1005|1608|2012|3216|3225|4516|4532|5025|5650|6332)METRIC(?=$|[^A-Z0-9])/.exec(text);
  const eia = metric
    ? METRIC_TO_EIA[metric[1]]
    : /(?:^|[^0-9])(01005|0201|0402|0603|0805|1206|1210|1806|1812|1825|2010|2220|2512)(?=$|[^0-9])/.exec(text)?.[1];
  if (eia && CHIP_DIMS_MM[eia]) {
    const [bodyX, bodyY, bodyZ] = CHIP_DIMS_MM[eia];
    const polarized = /TANT|POLAR|CAPMP|CAPPC/.test(text);
    return {
      family: polarized ? 'polarized-chip' : 'chip',
      code: eia,
      material: polarized ? 'tantalum' : /^R\d/i.test(refDes) ? 'ceramic' : 'ceramic',
      leadForm: 'chip-termination',
      bodyXmm: bodyX,
      bodyYmm: bodyY,
      bodyZmm: bodyZ,
      pinCount: 2,
      pitchMm: bodyX * 0.72,
      leadLengthMm: bodyX * 0.22,
      leadWidthMm: bodyY,
      polarized,
      confidence: metric ? 0.9 : 0.82,
      source: 'standard-table',
      evidence: [`Matched ${metric ? 'metric' : 'EIA'} chip size ${metric?.[1] ?? eia}`],
    };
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
      } else if (value >= 16 && value % 4 === 0) {
        pinCount = value;
        evidence.push(`Decoded ${familyToken} pin quantity ${value}`);
      }
    }
  }

  if (!pinCount && actualPinCount > 0) pinCount = actualPinCount;
  if (!pitch && geometryPitch) pitch = geometryPitch;
  if (!pitch) pitch = ceramic ? 0.65 : 0.5;
  if (!pinCount) pinCount = 64;

  const perSide = Math.max(4, Math.round(pinCount / 4));
  if (!leadLength) leadLength = ceramic ? 1.6 : pitch >= 0.8 ? 1.2 : 1.0;
  if (!leadWidth) leadWidth = clamp(pitch * 0.45, 0.14, 0.45);
  let bodyX = dims?.x;
  let bodyY = dims?.y;
  if ((!bodyX || !bodyY) && leadSpanX && leadSpanY) {
    bodyX = Math.max(2, leadSpanX - leadLength * 2);
    bodyY = Math.max(2, leadSpanY - leadLength * 2);
  }
  if (!bodyX || !bodyY) {
    const arraySpan = (perSide - 1) * pitch;
    bodyX = Math.max(3.5, arraySpan + pitch * 2.2);
    bodyY = bodyX;
    evidence.push('Estimated quad body from pin count and pitch');
  }
  if (!leadSpanX) leadSpanX = bodyX + leadLength * 2;
  if (!leadSpanY) leadSpanY = bodyY + leadLength * 2;
  if (!bodyZ) bodyZ = ceramic ? 3.2 : familyToken.includes('TQFP') || familyToken.includes('LQFP') ? 1.4 : 2.0;

  return {
    family: ceramic ? 'ceramic-qfp' : 'qfp',
    code: `${familyToken}${pinCount}`,
    subtype: familyToken,
    material: ceramic ? 'ceramic' : 'plastic',
    leadForm: ceramic ? 'flat' : 'gull-wing',
    bodyXmm: bodyX,
    bodyYmm: bodyY,
    bodyZmm: bodyZ,
    pinCount,
    pitchMm: pitch,
    leadSpanXmm: leadSpanX,
    leadSpanYmm: leadSpanY,
    leadLengthMm: leadLength,
    leadWidthMm: leadWidth,
    confidence: libraryExpert || ipc || dims ? 0.92 : 0.72,
    source: libraryExpert || ipc || dims ? 'parsed-name' : 'standard-table',
    evidence: evidence.length ? evidence : [`Matched ${familyToken} family`],
  };
}

function parseDualName(text: string, actualPinCount: number): PartialSpec | null {
  const ceramicDip = /(CDIP|CERDIP)/.test(text);
  const dip = ceramicDip || /(?:^|[^A-Z])DIP(?:[-_ ]?\d+)?\b/.test(text);
  const soicMatch = /(HTSSOP|TSSOP|SSOP|MSOP|HSOP|SOIC|SOP|SO)(?:[-_ ]?(\d{1,3}))?\b/.exec(text);
  const cfp = /(?:^|[^A-Z])CFP/.test(text);
  if (!dip && !soicMatch && !cfp) return null;

  const dims = explicitDimensions(text);
  const pitch = explicitPitch(text);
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
        family: 'ceramic-dip',
        code: `CFP${pins}`,
        subtype: 'CFP',
        material: 'ceramic',
        leadForm: 'flat',
        bodyXmm: Math.max(3, leadSpan - 2.4),
        bodyYmm: Math.max(5, (pins / 2 - 1) * pitchFromCode(ipc[1]) + 2),
        bodyZmm: height,
        pinCount: pins,
        pitchMm: pitchFromCode(ipc[1]),
        leadSpanXmm: leadSpan,
        leadLengthMm: 1.2,
        confidence: 0.9,
        source: 'parsed-name',
        evidence: ['Decoded ceramic flat package pitch, span, and height'],
      };
    }
  }
  if (!pinCount) pinCount = dip ? 14 : 8;
  if (pinCount % 2) pinCount++;
  const perSide = pinCount / 2;
  const fine = Boolean(soicMatch && /SSOP|MSOP/.test(soicMatch[1]));
  const resolvedPitch = pitch ?? (dip ? 2.54 : fine ? 0.65 : 1.27);
  const bodyX = dims?.x ?? (dip ? (pinCount > 24 ? 15.24 : 7.62) : fine ? 4.4 : 3.9);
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
    confidence: dims || pitch ? 0.9 : 0.74,
    source: dims || pitch ? 'parsed-name' : 'standard-table',
    evidence: [`Matched ${ceramicDip ? 'ceramic DIP' : dip ? 'DIP' : soicMatch?.[1]} family`],
  };
}

function parseNoLeadOrArrayName(text: string, actualPinCount: number): PartialSpec | null {
  const dims = explicitDimensions(text);
  const pitch = explicitPitch(text);
  const ep = /EP(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)MM/.exec(text);
  const qfn = /(VQFN|WQFN|QFN|DFN|WSON|SON|LFCSP)/.exec(text);
  if (qfn) {
    const pinCount = pinCountFromName(text, qfn[1]) ?? actualPinCount ?? 32;
    const side = dims?.x ?? Math.max(2, Math.ceil(Math.sqrt(pinCount)) * (pitch ?? 0.5) + 1);
    return {
      family: 'qfn',
      code: `${qfn[1]}${pinCount}`,
      subtype: qfn[1],
      material: 'plastic',
      leadForm: 'no-lead',
      bodyXmm: side,
      bodyYmm: dims?.y ?? side,
      bodyZmm: 0.85,
      pinCount,
      pitchMm: pitch ?? 0.5,
      leadLengthMm: 0.4,
      leadWidthMm: 0.25,
      exposedPadXmm: ep ? Number(ep[1]) : undefined,
      exposedPadYmm: ep ? Number(ep[2]) : undefined,
      confidence: dims ? 0.9 : 0.72,
      source: dims ? 'parsed-name' : 'standard-table',
      evidence: [`Matched ${qfn[1]} family${dims ? ' with explicit body dimensions' : ''}`],
    };
  }

  const bga = /(TFBGA|LFBGA|FBGA|BGA|WLCSP|CSP|LGA)/.exec(text);
  if (bga) {
    const pinCount = pinCountFromName(text, bga[1]) ?? actualPinCount ?? 100;
    const resolvedPitch = pitch ?? 0.8;
    const grid = Math.ceil(Math.sqrt(pinCount));
    const bodyX = dims?.x ?? Math.max(3, grid * resolvedPitch + 1);
    return {
      family: 'bga',
      code: `${bga[1]}${pinCount}`,
      subtype: bga[1],
      material: 'plastic',
      leadForm: 'ball',
      bodyXmm: bodyX,
      bodyYmm: dims?.y ?? bodyX,
      bodyZmm: 1.1,
      pinCount,
      pitchMm: resolvedPitch,
      rows: grid,
      cols: grid,
      confidence: dims ? 0.9 : 0.7,
      source: dims ? 'parsed-name' : 'standard-table',
      evidence: [`Matched ${bga[1]} family`],
    };
  }

  const plcc = /(PLCC|CLCC|LCC)(?:[-_ ]?(\d{1,3}))?/.exec(text);
  if (plcc) {
    const pinCount = plcc[2] ? Number(plcc[2]) : actualPinCount || 32;
    const ceramic = plcc[1] !== 'PLCC';
    const body = dims?.x ?? (pinCount <= 20 ? 9.0 : pinCount <= 32 ? 11.5 : pinCount <= 44 ? 16.6 : 25.3);
    return {
      family: ceramic ? 'lcc' : 'plcc',
      code: `${plcc[1]}${pinCount}`,
      subtype: plcc[1],
      material: ceramic ? 'ceramic' : 'plastic',
      leadForm: ceramic ? 'castellated' : 'j-lead',
      bodyXmm: body,
      bodyYmm: dims?.y ?? body,
      bodyZmm: ceramic ? 2.2 : 4.2,
      pinCount,
      pitchMm: pitch ?? 1.27,
      leadLengthMm: 1.0,
      leadWidthMm: 0.45,
      confidence: 0.78,
      source: 'standard-table',
      evidence: [`Matched ${plcc[1]} family`],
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
  if (!/(HEADER|PINHEADER|CONN|JST|MOLEX|USB|SM\d{2}B|BM\d{2}B)/.test(text) && !/^J\d/i.test(refDes)) return null;
  const pinCount = clamp(actualPinCount || 2, 2, 256);
  const grid = /(?:^|[_-])(\d{1,2})X(\d{1,3})(?=$|[_-])/.exec(text);
  const rows = grid ? clamp(Number(grid[1]), 1, 8) : 1;
  const cols = grid ? clamp(Number(grid[2]), 1, 128) : pinCount;
  const pitch = explicitPitch(text) ??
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
    evidence: [dims ? 'Matched connector/header family with explicit body dimensions' : 'Estimated connector/header body from pin count and pitch'],
  };
}

export function parsePackageName(
  packageName: string,
  partName = '',
  refDes = '',
  actualPinCount = 0,
  geometryPitch?: number,
): PartialSpec | null {
  const packageText = normalizeName(packageName);
  const partText = normalizeName(partName);
  const candidates = [packageText, partText].filter(Boolean);
  for (const text of candidates) {
    const parsed =
      parseElectrolyticName(text) ??
      parseChipName(text, refDes) ??
      parseQuadName(text, actualPinCount, geometryPitch) ??
      parseNoLeadOrArrayName(text, actualPinCount) ??
      parseDualName(text, actualPinCount) ??
      parseSotName(text, actualPinCount) ??
      parseHeaderName(text, refDes, actualPinCount);
    if (parsed) return parsed;
  }
  return null;
}

interface GeometryInference {
  points: PackagePinPosition[];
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
  const pitch = median(nearest);
  if (!pitch) return undefined;
  const common = [0.3, 0.35, 0.4, 0.45, 0.5, 0.635, 0.65, 0.8, 1, 1.27, 2, 2.54];
  const snapped = common.find((candidate) => Math.abs(candidate - pitch) <= Math.max(0.015, pitch * 0.025));
  return snapped ?? pitch;
}

function localPadPoints(input: PackageResolveInput): PackagePinPosition[] {
  if (input.packageDefinition?.pins.length) {
    return input.packageDefinition.pins.map((pin) => ({
      number: pin.number,
      xMm: pin.x,
      yMm: pin.y,
      widthMm: pin.widthMm,
      heightMm: pin.heightMm,
    }));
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
  if (!rawPoints.length) return { points: [], evidence };

  const areas = rawPoints.map((p) => (p.widthMm ?? 0.3) * (p.heightMm ?? 0.3));
  const medianArea = median(areas) ?? 0.09;
  const exposed = rawPoints.filter((p, index) => {
    const centered = Math.hypot(p.xMm, p.yMm) < 0.75;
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
  const pinSides: [number, number, number, number] = [
    usable.filter((p) => Math.abs(p.xMm - centerMinX) <= tolerance).length,
    usable.filter((p) => Math.abs(p.xMm - centerMaxX) <= tolerance).length,
    usable.filter((p) => Math.abs(p.yMm - centerMinY) <= tolerance).length,
    usable.filter((p) => Math.abs(p.yMm - centerMaxY) <= tolerance).length,
  ];
  const pinOnePoint = usable.find((p) => p.number === '1' || p.number === input.packageDefinition?.pinOne);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  evidence.push(
    `IPC geometry: ${usable.length} pins, span ${spanX.toFixed(2)}×${spanY.toFixed(2)} mm` +
      (pitchMm ? `, pitch ${pitchMm.toFixed(3)} mm` : ''),
  );
  return {
    points: usable,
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
          x: spanX > 0 ? clamp((pinOnePoint.xMm / (spanX / 2)), -1, 1) : -1,
          y: spanY > 0 ? clamp((pinOnePoint.yMm / (spanY / 2)), -1, 1) : -1,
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
      leadForm: ceramic ? 'flat' : 'gull-wing',
      pinCount: pins,
      confidence: 0.66,
      source: 'ipc-geometry',
      evidence: ['Four-sided lead arrangement inferred from IPC pin geometry'],
    };
  }
  if (sides && sides[0] >= 2 && sides[1] >= 2 && sides[2] <= 2 && sides[3] <= 2 && pins >= 4) {
    return {
      family: 'soic', code: `SOIC${pins}`, material: 'plastic', leadForm: 'gull-wing',
      pinCount: pins, confidence: 0.62, source: 'ipc-geometry',
      evidence: ['Two-sided lead arrangement inferred from IPC pin geometry'],
    };
  }
  if ((geometry.rows ?? 0) >= 3 && (geometry.cols ?? 0) >= 3 && pins >= 9) {
    return {
      family: 'bga', code: `BGA${pins}`, material: 'plastic', leadForm: 'ball',
      pinCount: pins, confidence: 0.6, source: 'ipc-geometry',
      evidence: ['Grid pin arrangement inferred from IPC pin geometry'],
    };
  }
  return null;
}

export function resolvePackageSpec(input: PackageResolveInput): PackageSpec {
  const geometry = inferGeometry(input);
  const actualPins = input.pinCount || geometry.points.length || 0;
  const parsed =
    parsePackageName(
      input.packageName,
      input.partName ?? '',
      input.refDes ?? '',
      actualPins,
      geometry.pitchMm,
    ) ?? familyFromGeometry(input, geometry);

  const evidence = [...(parsed?.evidence ?? []), ...geometry.evidence];
  const family = parsed?.family ?? 'generic';
  const pinCount = Math.max(1, actualPins || parsed?.pinCount || 2);
  if (parsed?.pinCount && actualPins && parsed.pinCount !== actualPins) {
    evidence.push(`Name pin count ${parsed.pinCount} differs from IPC pin count ${actualPins}; using IPC`);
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
  const estimatedBody = parsed?.evidence.some((entry) => entry.startsWith('Estimated '));
  if (estimatedBody && (assemblySize || outlineSize || placeholderLocal || geometry.leadSpanXmm)) {
    bodyX = undefined;
    bodyY = undefined;
  }
  if ((!bodyX || !bodyY) && assemblySize) {
    bodyX = assemblySize.x;
    bodyY = assemblySize.y;
    evidence.push(`Assembly outline ${bodyX.toFixed(2)}×${bodyY.toFixed(2)} mm`);
  }
  if ((!bodyX || !bodyY) && geometry.leadSpanXmm && geometry.leadSpanYmm) {
    const insetX = family === 'chip' || family === 'polarized-chip' ? 0.25 : family.includes('qfp') ? 1.6 : family === 'header' ? 0.7 : 0.8;
    const insetY = family === 'chip' || family === 'polarized-chip' ? 0.45 : family.includes('qfp') ? 1.6 : family === 'header' ? 0.7 : 0.35;
    bodyX = Math.max(0.3, geometry.leadSpanXmm - insetX * 2);
    bodyY = Math.max(0.3, geometry.leadSpanYmm - insetY * 2);
    evidence.push('Body estimated inset from IPC lead span');
  }
  if ((!bodyX || !bodyY) && outlineSize) {
    bodyX = Math.max(0.3, outlineSize.x - 0.5);
    bodyY = Math.max(0.3, outlineSize.y - 0.5);
    evidence.push(`Package outline ${outlineSize.x.toFixed(2)}×${outlineSize.y.toFixed(2)} mm`);
  }
  if ((!bodyX || !bodyY) && placeholderLocal) {
    bodyX = placeholderLocal.x;
    bodyY = placeholderLocal.y;
    evidence.push('Placeholder bounds used as body-size fallback');
  }
  bodyX = clamp(bodyX ?? 2.4, 0.2, 120);
  bodyY = clamp(bodyY ?? 1.6, 0.2, 120);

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
  const bodyZ = clamp(
    parsed?.bodyZmm ?? componentHeight ?? packageHeight ?? placeholderHeight ??
      (pinCount >= 8 ? 1.4 : 0.75),
    0.15,
    80,
  );
  if (!parsed?.bodyZmm && (componentHeight || packageHeight)) {
    evidence.push(`Height ${bodyZ.toFixed(2)} mm from IPC component/package data`);
  }

  let pitch = parsed?.pitchMm;
  const geometryPitchUsable = geometry.pitchMm &&
    (family !== 'header' || !pitch || Math.abs(geometry.pitchMm - pitch) / pitch <= 0.25);
  if (geometryPitchUsable && geometry.pitchMm && (!pitch || Math.abs(geometry.pitchMm - pitch) / pitch > 0.08)) {
    if (pitch) evidence.push(`Geometry pitch ${geometry.pitchMm.toFixed(3)} mm overrides name pitch ${pitch.toFixed(3)} mm`);
    pitch = geometry.pitchMm;
  }
  pitch = clamp(pitch ?? 1.27, 0.2, 5.08);

  const leadLength = parsed?.leadLengthMm ??
    (family.includes('qfp') ? 1.2 : family === 'soic' ? 1.1 : family === 'chip' ? bodyX * 0.22 : 0.6);
  const leadSpanX = geometry.leadSpanXmm ?? parsed?.leadSpanXmm ?? bodyX + leadLength * 2;
  const leadSpanY = geometry.leadSpanYmm ?? parsed?.leadSpanYmm ?? bodyY + leadLength * 2;
  const confidence = clamp(
    (parsed?.confidence ?? 0.35) + (geometry.points.length ? 0.05 : 0),
    0.05,
    0.99,
  );

  return {
    family,
    code: parsed?.code ?? `GEN_${Math.round(bodyX * 10)}X${Math.round(bodyY * 10)}_${pinCount}`,
    subtype: parsed?.subtype,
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
    leadWidthMm: parsed?.leadWidthMm ?? clamp(pitch * 0.42, 0.12, 0.6),
    exposedPadXmm: geometry.exposedPadXmm ?? parsed?.exposedPadXmm,
    exposedPadYmm: geometry.exposedPadYmm ?? parsed?.exposedPadYmm,
    polarized: parsed?.polarized,
    pinPositions: geometry.points.length ? geometry.points : undefined,
    pinSides: geometry.pinSides,
    pinOne: geometry.pinOne,
    rows: geometry.rows ?? parsed?.rows,
    cols: geometry.cols ?? parsed?.cols,
    confidence,
    confidenceLabel: confidence >= 0.85 ? 'high' : confidence >= 0.6 ? 'medium' : 'low',
    evidence,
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

export function packageSpecKey(spec: PackageSpec): string {
  const rounded = (value: number | undefined) => Math.round((value ?? 0) * 1000);
  return [
    'proc2',
    spec.family,
    spec.code,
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
    rounded(spec.exposedPadXmm),
    rounded(spec.exposedPadYmm),
    spec.pinSides?.join('-') ?? '',
    spec.rows ?? '',
    spec.cols ?? '',
    spec.pinPositions?.length ?? 0,
    pinLayoutHash(spec),
  ].join(':');
}

export function summarizePackageSpec(spec: PackageSpec): string {
  return `${spec.code} · ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)}×${spec.bodyZmm.toFixed(2)} mm · ${spec.pinCount} pins · P${spec.pitchMm.toFixed(3)}`;
}
