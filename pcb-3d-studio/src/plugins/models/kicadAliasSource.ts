import { KICAD_ATTRIBUTION, kicadTag } from '@boardui/models';
import type { ModelBoard, ModelComponent, ModelSource } from '@boardui/viewer';
import {
  wrapModelRef,
  type ComponentModelOutcome,
} from './modelDiagnostics';
import type { PackageFamily, PackageMaterial, PackageSpec } from './packageSpec';
import { idbGetKicadModel, idbPutKicadModel } from './kicadIdbCache';

export interface KicadAliasCandidate {
  path: string;
  family: PackageFamily;
  subtype?: string;
  material: PackageMaterial;
  pinCount: number;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm?: number;
  pitchMm?: number;
  leadSpanXmm?: number;
  leadSpanYmm?: number;
  exposedPadXmm?: number;
  exposedPadYmm?: number;
  rows?: number;
  cols?: number;
  chipKind?: 'capacitor' | 'resistor' | 'inductor' | 'diode' | 'tantalum';
  leadForm?: PackageSpec['leadForm'];
}

export type KicadMatchLevel = 'equivalent' | 'close-equivalent' | 'proxy';

export interface KicadAliasMatch {
  candidate: KicadAliasCandidate | null;
  score: number;
  proxy: boolean;
  level?: KicadMatchLevel;
  rotated: boolean;
  reason: string;
  nearest?: KicadAliasCandidate;
}

const CHIP_CANDIDATES: Array<[string, string, number, number, number]> = [
  ['01005', '0402', 0.4, 0.2, 0.2],
  ['0201', '0603', 0.6, 0.3, 0.3],
  ['0402', '1005', 1.0, 0.5, 0.45],
  ['0603', '1608', 1.6, 0.8, 0.8],
  ['0805', '2012', 2.0, 1.25, 0.9],
  ['1206', '3216', 3.2, 1.6, 1.0],
  ['1210', '3225', 3.2, 2.5, 1.1],
  ['1806', '4516', 4.5, 1.6, 1.1],
  ['1812', '4532', 4.5, 3.2, 1.2],
  ['1825', '4564', 4.5, 6.4, 1.2],
  ['2010', '5025', 5.0, 2.5, 1.1],
  ['2220', '5650', 5.6, 5.0, 1.2],
  ['2512', '6332', 6.3, 3.2, 1.2],
  ['2816', '7142', 7.1, 4.2, 1.2],
  ['3640', '9110', 9.1, 10.0, 1.2],
];

const QFP_MODELS = [
  'HTQFP-64-1EP_10x10mm_P0.5mm_EP8x8mm',
  'LQFP-32_5x5mm_P0.5mm',
  'LQFP-32_7x7mm_P0.8mm',
  'LQFP-36_7x7mm_P0.65mm',
  'LQFP-44_10x10mm_P0.8mm',
  'LQFP-48_7x7mm_P0.5mm',
  'LQFP-48-1EP_7x7mm_P0.5mm_EP3.6x3.6mm',
  'LQFP-52_10x10mm_P0.65mm',
  'LQFP-52_14x14mm_P1mm',
  'LQFP-64_7x7mm_P0.4mm',
  'LQFP-64_10x10mm_P0.5mm',
  'LQFP-64_14x14mm_P0.8mm',
  'LQFP-64-1EP_10x10mm_P0.5mm_EP6.5x6.5mm',
  'LQFP-80_10x10mm_P0.4mm',
  'LQFP-80_12x12mm_P0.5mm',
  'LQFP-80_14x14mm_P0.65mm',
  'LQFP-100_14x14mm_P0.5mm',
  'LQFP-128_14x14mm_P0.4mm',
  'LQFP-128_14x20mm_P0.5mm',
  'LQFP-144_20x20mm_P0.5mm',
  'LQFP-160_24x24mm_P0.5mm',
  'LQFP-176_20x20mm_P0.4mm',
  'LQFP-176_24x24mm_P0.5mm',
  'LQFP-208_28x28mm_P0.5mm',
  'LQFP-216_24x24mm_P0.4mm',
  'PQFP-44_10x10mm_P0.8mm',
  'PQFP-80_14x20mm_P0.8mm',
  'PQFP-100_14x20mm_P0.65mm',
  'PQFP-112_20x20mm_P0.65mm',
  'PQFP-132_24x24mm_P0.635mm',
  'PQFP-144_28x28mm_P0.65mm',
  'PQFP-160_28x28mm_P0.65mm',
  'PQFP-208_28x28mm_P0.5mm',
  'PQFP-240_32.1x32.1mm_P0.5mm',
  'PQFP-256_28x28mm_P0.4mm',
  'TQFP-32_7x7mm_P0.8mm',
  'TQFP-44_10x10mm_P0.8mm',
  'TQFP-44-1EP_10x10mm_P0.8mm_EP4.5x4.5mm',
  'TQFP-48_7x7mm_P0.5mm',
  'TQFP-48-1EP_7x7mm_P0.5mm_EP3.5x3.5mm',
  'TQFP-52-1EP_10x10mm_P0.65mm_EP6.5x6.5mm',
  'TQFP-64_7x7mm_P0.4mm',
  'TQFP-64_10x10mm_P0.5mm',
  'TQFP-64_14x14mm_P0.8mm',
  'TQFP-64-1EP_10x10mm_P0.5mm_EP8x8mm',
  'TQFP-80_12x12mm_P0.5mm',
  'TQFP-80_14x14mm_P0.65mm',
  'TQFP-80-1EP_14x14mm_P0.65mm_EP9.5x9.5mm',
  'TQFP-100_12x12mm_P0.4mm',
  'TQFP-100_14x14mm_P0.5mm',
  'TQFP-100-1EP_14x14mm_P0.5mm_EP5x5mm',
  'TQFP-120_14x14mm_P0.4mm',
  'TQFP-128_14x14mm_P0.4mm',
  'TQFP-144_16x16mm_P0.4mm',
  'TQFP-144_20x20mm_P0.5mm',
  'TQFP-176_24x24mm_P0.5mm',
];

function candidate(
  path: string,
  family: PackageFamily,
  pinCount: number,
  bodyXmm: number,
  bodyYmm: number,
  pitchMm?: number,
  extra: Partial<KicadAliasCandidate> = {},
): KicadAliasCandidate {
  return {
    path,
    family,
    pinCount,
    bodyXmm,
    bodyYmm,
    pitchMm,
    material: 'plastic',
    leadSpanXmm: pitchMm && (family === 'qfp' || family === 'soic' || family === 'flatpack')
      ? bodyXmm + (family === 'qfp' ? 2.0 : 2.2)
      : undefined,
    leadSpanYmm: family === 'qfp' ? bodyYmm + 2.0 : undefined,
    ...extra,
  };
}

function buildIndex(): KicadAliasCandidate[] {
  const index: KicadAliasCandidate[] = [];

  for (const [eia, metric, x, y, z] of CHIP_CANDIDATES) {
    const kinds = [
      ['capacitor', 'Capacitor_SMD', 'C'],
      ['resistor', 'Resistor_SMD', 'R'],
      ['inductor', 'Inductor_SMD', 'L'],
      ['diode', 'Diode_SMD', 'D'],
    ] as const;
    for (const [chipKind, library, prefix] of kinds) {
      // Verified against KiCad packages3D tag 10.0.7; do not index paths
      // that are known to 404 at the pinned tag.
      const unavailable =
        (chipKind === 'resistor' && ['1825', '2220', '3640'].includes(eia)) ||
        (chipKind === 'inductor' && ['1825', '2220', '3640'].includes(eia)) ||
        (chipKind === 'diode' && !['0603', '0805', '1206', '2010'].includes(eia));
      if (unavailable) continue;
      const metricCode = chipKind === 'capacitor' && eia === '2220' ? '5750' : metric;
      index.push(candidate(
        `${library}.3dshapes/${prefix}_${eia}_${metricCode}Metric.step`,
        'chip',
        2,
        x,
        y,
        x * 0.72,
        { bodyZmm: z, chipKind, material: 'ceramic' },
      ));
    }
  }

  // KiCad Diode_SMD MELF models (verified at tag 10.0.7). Dimensions are
  // the standard outlines: MELF DO-213AB, MiniMELF SOD-80/DO-213AA,
  // MicroMELF. KiCad models are round; a square-MELF spec matches as a
  // labeled close equivalent, generated square-MELF stays offline fallback.
  for (const [model, x, y] of [
    ['D_MELF', 4.95, 2.54],
    ['D_MiniMELF', 3.5, 1.5],
    ['D_MicroMELF', 1.9, 1.15],
  ] as const) {
    index.push(candidate(
      `Diode_SMD.3dshapes/${model}.step`,
      'chip',
      2,
      x,
      y,
      x * 0.72,
      { bodyZmm: y, chipKind: 'diode', material: 'ceramic', subtype: 'round-melf' },
    ));
  }

  const tantalum: Array<[string, number, number, number]> = [
    ['CP_EIA-1608-08_AVX-J', 1.6, 0.8, 0.8],
    ['CP_EIA-1608-10_AVX-L', 1.6, 0.8, 1.0],
    ['CP_EIA-2012-12_Kemet-R', 2.0, 1.2, 1.2],
    ['CP_EIA-2012-15_AVX-P', 2.0, 1.2, 1.5],
    ['CP_EIA-3216-10_Kemet-I', 3.2, 1.6, 1.0],
    ['CP_EIA-3216-12_Kemet-S', 3.2, 1.6, 1.2],
    ['CP_EIA-3216-18_Kemet-A', 3.2, 1.6, 1.8],
    ['CP_EIA-3528-12_Kemet-T', 3.5, 2.8, 1.2],
    ['CP_EIA-3528-15_AVX-H', 3.5, 2.8, 1.5],
    ['CP_EIA-3528-21_Kemet-B', 3.5, 2.8, 2.1],
    ['CP_EIA-6032-15_Kemet-U', 6.0, 3.2, 1.5],
    ['CP_EIA-6032-20_AVX-F', 6.0, 3.2, 2.0],
    ['CP_EIA-6032-28_Kemet-C', 6.0, 3.2, 2.8],
    ['CP_EIA-7343-15_Kemet-W', 7.3, 4.3, 1.5],
    ['CP_EIA-7343-20_Kemet-V', 7.3, 4.3, 2.0],
    ['CP_EIA-7343-30_AVX-N', 7.3, 4.3, 3.0],
    ['CP_EIA-7343-31_Kemet-D', 7.3, 4.3, 3.1],
    ['CP_EIA-7343-40_Kemet-Y', 7.3, 4.3, 4.0],
    ['CP_EIA-7343-43_Kemet-X', 7.3, 4.3, 4.3],
    ['CP_EIA-7360-38_Kemet-E', 7.3, 6.0, 3.8],
    ['CP_EIA-7361-38_AVX-V', 7.3, 6.1, 3.8],
    ['CP_EIA-7361-438_AVX-U', 7.3, 6.1, 4.38],
  ];
  for (const [model, x, y, z] of tantalum) {
    index.push(candidate(
      `Capacitor_Tantalum_SMD.3dshapes/${model}.step`,
      'polarized-chip',
      2,
      x,
      y,
      x * 0.72,
      { bodyZmm: z, chipKind: 'tantalum', material: 'tantalum', subtype: model },
    ));
  }

  for (const [diameter, height] of [
    [3, 5.4], [4, 5.4], [5, 5.4], [6.3, 5.4], [6.3, 7.7],
    [8, 6.2], [8, 10.5], [10, 10.5],
  ] as const) {
    index.push(candidate(
      `Capacitor_SMD.3dshapes/CP_Elec_${diameter}x${height}.step`,
      'electrolytic',
      2,
      diameter,
      diameter,
      diameter * 0.45,
      { bodyZmm: height, material: 'electrolytic' },
    ));
  }

  for (const model of QFP_MODELS) {
    const match = /^([A-Z]+)-(\d+)(?:-1EP)?_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm_P(\d+(?:\.\d+)?)mm(?:_EP(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm)?$/.exec(model);
    if (!match) continue;
    index.push(candidate(
      `Package_QFP.3dshapes/${model}.step`,
      'qfp',
      Number(match[2]),
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      {
        subtype: match[1],
        bodyZmm: match[1] === 'PQFP' ? 2.0 : 1.4,
        exposedPadXmm: match[6] ? Number(match[6]) : undefined,
        exposedPadYmm: match[7] ? Number(match[7]) : undefined,
      },
    ));
  }

  const soic: Array<[string, number, number, number]> = [
    ['SOIC-8_3.9x4.9mm_P1.27mm', 8, 3.9, 4.9],
    ['SOIC-14_3.9x8.7mm_P1.27mm', 14, 3.9, 8.7],
    ['SOIC-16_3.9x9.9mm_P1.27mm', 16, 3.9, 9.9],
    ['SOIC-16W_7.5x10.3mm_P1.27mm', 16, 7.5, 10.3],
    ['SOIC-18W_7.5x11.6mm_P1.27mm', 18, 7.5, 11.6],
    ['SOIC-20W_7.5x12.8mm_P1.27mm', 20, 7.5, 12.8],
    ['SOIC-24W_7.5x15.4mm_P1.27mm', 24, 7.5, 15.4],
    ['SOIC-28W_7.5x17.9mm_P1.27mm', 28, 7.5, 17.9],
  ];
  for (const [model, pins, x, y] of soic) {
    index.push(candidate(
      `Package_SO.3dshapes/${model}.step`,
      'soic',
      pins,
      x,
      y,
      1.27,
      { subtype: 'SOIC', bodyZmm: 1.75 },
    ));
  }

  const qfn: Array<[string, number, number, number, number, number]> = [
    ['QFN-12-1EP_3x3mm_P0.5mm_EP1.65x1.65mm', 12, 3, 0.5, 1.65, 1.65],
    ['QFN-16-1EP_3x3mm_P0.5mm_EP1.7x1.7mm', 16, 3, 0.5, 1.7, 1.7],
    ['QFN-16-1EP_4x4mm_P0.65mm_EP2.5x2.5mm', 16, 4, 0.65, 2.5, 2.5],
    ['QFN-20-1EP_4x4mm_P0.5mm_EP2.5x2.5mm', 20, 4, 0.5, 2.5, 2.5],
    ['QFN-20-1EP_5x5mm_P0.65mm_EP3.35x3.35mm', 20, 5, 0.65, 3.35, 3.35],
    ['QFN-24-1EP_4x4mm_P0.5mm_EP2.6x2.6mm', 24, 4, 0.5, 2.6, 2.6],
    ['QFN-24-1EP_5x5mm_P0.65mm_EP3.6x3.6mm', 24, 5, 0.65, 3.6, 3.6],
    ['QFN-28-1EP_5x5mm_P0.5mm_EP3.35x3.35mm', 28, 5, 0.5, 3.35, 3.35],
    ['QFN-28-1EP_6x6mm_P0.65mm_EP4.8x4.8mm', 28, 6, 0.65, 4.8, 4.8],
    ['QFN-32-1EP_5x5mm_P0.5mm_EP3.3x3.3mm', 32, 5, 0.5, 3.3, 3.3],
    ['QFN-32-1EP_5x5mm_P0.5mm_EP3.7x3.7mm', 32, 5, 0.5, 3.7, 3.7],
    ['QFN-40-1EP_6x6mm_P0.5mm_EP4.6x4.6mm', 40, 6, 0.5, 4.6, 4.6],
    ['QFN-48-1EP_7x7mm_P0.5mm_EP5.15x5.15mm', 48, 7, 0.5, 5.15, 5.15],
    ['QFN-56-1EP_8x8mm_P0.5mm_EP4.5x5.2mm', 56, 8, 0.5, 4.5, 5.2],
    ['QFN-64-1EP_9x9mm_P0.5mm_EP6x6mm', 64, 9, 0.5, 6, 6],
    ['QFN-68-1EP_8x8mm_P0.4mm_EP5.2x5.2mm', 68, 8, 0.4, 5.2, 5.2],
  ];
  for (const [model, pins, body, pitch, epX, epY] of qfn) {
    index.push(candidate(
      `Package_DFN_QFN.3dshapes/${model}.step`,
      'qfn',
      pins,
      body,
      body,
      pitch,
      {
        subtype: 'QFN',
        bodyZmm: 0.85,
        exposedPadXmm: epX,
        exposedPadYmm: epY,
      },
    ));
  }

  const dfn: Array<[string, number, number, number, number, number, number]> = [
    ['DFN-6-1EP_1.2x1.2mm_P0.4mm_EP0.3x0.94mm', 6, 1.2, 1.2, 0.4, 0.3, 0.94],
    ['DFN-6-1EP_2x2mm_P0.5mm_EP0.61x1.42mm', 6, 2, 2, 0.5, 0.61, 1.42],
    ['DFN-6-1EP_2x2mm_P0.65mm_EP1x1.6mm', 6, 2, 2, 0.65, 1, 1.6],
    ['DFN-8_2x2mm_P0.5mm', 8, 2, 2, 0.5, 0, 0],
    ['DFN-8-1EP_2x2mm_P0.5mm_EP0.6x1.2mm', 8, 2, 2, 0.5, 0.6, 1.2],
    ['DFN-8-1EP_3x2mm_P0.5mm_EP1.7x1.6mm', 8, 3, 2, 0.5, 1.7, 1.6],
    ['DFN-8-1EP_3x3mm_P0.5mm_EP1.66x2.38mm', 8, 3, 3, 0.5, 1.66, 2.38],
    ['DFN-10-1EP_2x3mm_P0.5mm_EP0.64x2.4mm', 10, 2, 3, 0.5, 0.64, 2.4],
    ['DFN-10-1EP_3x3mm_P0.5mm_EP1.65x2.38mm', 10, 3, 3, 0.5, 1.65, 2.38],
    ['DFN-12-1EP_3x4mm_P0.5mm_EP1.7x3.3mm', 12, 3, 4, 0.5, 1.7, 3.3],
    ['DFN-14-1EP_3x4mm_P0.5mm_EP1.7x3.3mm', 14, 3, 4, 0.5, 1.7, 3.3],
    ['DFN-16-1EP_4x5mm_P0.5mm_EP2.44x4.34mm', 16, 4, 5, 0.5, 2.44, 4.34],
    ['DFN-20-1EP_5x6mm_P0.5mm_EP3.24x4.24mm', 20, 5, 6, 0.5, 3.24, 4.24],
    ['DFN-24-1EP_4x7mm_P0.5mm_EP2.64x6.44mm', 24, 4, 7, 0.5, 2.64, 6.44],
  ];
  for (const [model, pins, x, y, pitch, epX, epY] of dfn) {
    index.push(candidate(
      `Package_DFN_QFN.3dshapes/${model}.step`,
      'qfn',
      pins,
      x,
      y,
      pitch,
      {
        subtype: 'DFN',
        bodyZmm: 0.85,
        exposedPadXmm: epX || undefined,
        exposedPadYmm: epY || undefined,
      },
    ));
  }
  const sot: Array<[string, number, number, number, number, number]> = [
    ['SOT-23', 3, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-5', 5, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-6', 6, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-8', 8, 2.9, 1.4, 0.65, 1.1],
    ['SOT-223', 4, 6.5, 3.5, 2.3, 1.6],
    ['SOT-323_SC-70', 3, 2.0, 1.25, 0.65, 0.95],
    ['SOT-363_SC-70-6', 6, 2.0, 1.25, 0.65, 0.95],
  ];
  for (const [model, pins, x, y, pitch, z] of sot) {
    index.push(candidate(
      `Package_TO_SOT_SMD.3dshapes/${model}.step`,
      'sot',
      pins,
      x,
      y,
      pitch,
      { subtype: model, bodyZmm: z },
    ));
  }

  const dipWidths: Array<[number, number[]]> = [
    [8, [7.62, 10.16]],
    [14, [7.62, 10.16]],
    [16, [7.62, 10.16]],
    [18, [7.62]],
    [20, [7.62]],
    [24, [7.62, 10.16, 15.24]],
    [28, [7.62, 15.24]],
    [40, [15.24]],
  ];
  for (const [pins, widths] of dipWidths) {
    for (const width of widths) {
      const length = (pins / 2 - 1) * 2.54 + 2.54;
      index.push(candidate(
        `Package_DIP.3dshapes/DIP-${pins}_W${width}mm.step`,
        'dip',
        pins,
        width,
        length,
        2.54,
        { subtype: 'DIP', bodyZmm: 3.8, leadSpanXmm: width },
      ));
    }
  }

  const bga: Array<[string, number, number, number, number, number]> = [
    ['BGA-64_9.0x9.0mm_Layout10x10_P0.8mm', 64, 9, 9, 0.8, 10],
    ['BGA-100_9.0x9.0mm_Layout10x10_P0.8mm', 100, 9, 9, 0.8, 10],
    ['BGA-144_13.0x13.0mm_Layout12x12_P1.0mm', 144, 13, 13, 1.0, 12],
    ['BGA-256_11.0x11.0mm_Layout20x20_P0.5mm_Ball0.3mm_Pad0.25mm_NSMD', 256, 11, 11, 0.5, 20],
    ['BGA-256_14.0x14.0mm_Layout16x16_P0.8mm_Ball0.45mm_Pad0.32mm_NSMD', 256, 14, 14, 0.8, 16],
    ['BGA-256_17.0x17.0mm_Layout16x16_P1.0mm_Ball0.5mm_Pad0.4mm_NSMD', 256, 17, 17, 1.0, 16],
  ];
  for (const [model, pins, x, y, pitch, grid] of bga) {
    index.push(candidate(
      `Package_BGA.3dshapes/${model}.step`,
      'bga',
      pins,
      x,
      y,
      pitch,
      { subtype: 'BGA', bodyZmm: 1.1, rows: grid, cols: grid },
    ));
  }

  const extraBga: Array<[string, number, number, number, number, number, number]> = [
    ['BGA-25_6.35x6.35mm_Layout5x5_P1.27mm', 25, 6.35, 6.35, 1.27, 5, 5],
    ['Analog_BGA-49_6.25x6.25mm_Layout7x7_P0.8mm', 49, 6.25, 6.25, 0.8, 7, 7],
    ['BGA-100_11.0x11.0mm_Layout10x10_P1.0mm_Ball0.5mm_Pad0.4mm_NSMD', 100, 11, 11, 1.0, 10, 10],
    ['BGA-121_9.0x9.0mm_Layout11x11_P0.8mm', 121, 9, 9, 0.8, 11, 11],
    ['BGA-169_11.0x11.0mm_Layout13x13_P0.8mm_Ball0.5mm_Pad0.4mm_NSMD', 169, 11, 11, 0.8, 13, 13],
    ['BGA-324_15.0x15.0mm_Layout18x18_P0.8mm_Ball0.5mm_Pad0.4mm_NSMD', 324, 15, 15, 0.8, 18, 18],
    ['BGA-400_21.0x21.0mm_Layout20x20_P1.0mm', 400, 21, 21, 1.0, 20, 20],
    ['BGA-484_23.0x23.0mm_Layout22x22_P1.0mm', 484, 23, 23, 1.0, 22, 22],
    ['BGA-625_21.0x21.0mm_Layout25x25_P0.8mm', 625, 21, 21, 0.8, 25, 25],
  ];
  for (const [model, pins, x, y, pitch, rows, cols] of extraBga) {
    index.push(candidate(
      `Package_BGA.3dshapes/${model}.step`,
      'bga',
      pins,
      x,
      y,
      pitch,
      { subtype: 'BGA', bodyZmm: 1.2, rows, cols, leadForm: 'ball' },
    ));
  }

  const lga: Array<[string, number, number, number, number, number?, number?]> = [
    ['LGA-12_2x2mm_P0.5mm', 12, 2, 2, 0.5],
    ['LGA-14_2x2mm_P0.35mm_LayoutBorder3x4y', 14, 2, 2, 0.35, 4, 3],
    ['LGA-14_3x2.5mm_P0.5mm_LayoutBorder3x4y', 14, 3, 2.5, 0.5, 4, 3],
    ['LGA-14_3x5mm_P0.8mm_LayoutBorder1x6y', 14, 3, 5, 0.8, 6, 1],
    ['LGA-16_3x3mm_P0.5mm', 16, 3, 3, 0.5, 4, 4],
    ['LGA-16_3x3mm_P0.5mm_LayoutBorder3x5y', 16, 3, 3, 0.5, 5, 3],
    ['LGA-16_4x4mm_P0.65mm_LayoutBorder4x4y', 16, 4, 4, 0.65, 4, 4],
    ['LGA-24L_3x3.5mm_P0.43mm', 24, 3, 3.5, 0.43],
    ['LGA-28_5.2x3.8mm_P0.5mm', 28, 5.2, 3.8, 0.5],
    ['LGA-8_3x5mm_P1.25mm', 8, 3, 5, 1.25],
    ['Linear_LGA-133_15.0x15.0_Layout12x12_P1.27mm', 133, 15, 15, 1.27, 12, 12],
  ];
  for (const [model, pins, x, y, pitch, rows, cols] of lga) {
    index.push(candidate(
      `Package_LGA.3dshapes/${model}.step`,
      'lga',
      pins,
      x,
      y,
      pitch,
      { subtype: 'LGA', bodyZmm: 1.0, rows, cols, leadForm: 'land' },
    ));
  }

  index.push(candidate(
    'Package_LCC.3dshapes/Analog_LCC-8_5x5mm_P1.27mm.step',
    'lcc',
    8,
    5,
    5,
    1.27,
    { subtype: 'LCC', bodyZmm: 1.1, material: 'ceramic', leadForm: 'castellated' },
  ));

  return index;
}

export const KICAD_ALIAS_INDEX: readonly KicadAliasCandidate[] = buildIndex();

function chipKindFor(component: Pick<ModelComponent, 'refDes' | 'package' | 'part'>, spec: PackageSpec) {
  const text = `${component.package} ${component.part} ${spec.subtype ?? ''}`.toUpperCase();
  if (spec.passiveKind === 'tantalum' || /CWR|TANT/.test(text)) return 'tantalum';
  if (spec.passiveKind === 'chip-resistor' || /RESC|RESISTOR/.test(text) || /^R\d/i.test(component.refDes)) return 'resistor';
  if (spec.passiveKind === 'inductor') return 'inductor';
  if (spec.passiveKind === 'diode' || spec.passiveKind === 'melf') return 'diode';
  if (/INDC|INDUCTOR/.test(text) || /^L\d/i.test(component.refDes)) return 'inductor';
  if (/DIODE/.test(text) || /^D\d/i.test(component.refDes)) return 'diode';
  return 'capacitor';
}

function familyCompatible(spec: PackageSpec, candidate: KicadAliasCandidate, proxy: boolean): boolean {
  if (spec.family === candidate.family) return true;
  if (proxy && spec.family === 'ceramic-qfp' && candidate.family === 'qfp') return true;
  if (proxy && spec.family === 'ceramic-flatpack' && (candidate.family === 'flatpack' || candidate.family === 'soic')) return true;
  if (proxy && spec.family === 'ceramic-dip' && candidate.family === 'dip') return true;
  if (proxy && spec.family === 'polarized-chip' && candidate.family === 'chip') return true;
  if (proxy && spec.family === 'lga' && candidate.family === 'bga') return true;
  if (proxy && spec.family === 'cga' && candidate.family === 'bga') return true;
  return false;
}

function scoreCandidate(
  spec: PackageSpec,
  candidate: KicadAliasCandidate,
  rotated: boolean,
): { score: number; failures: string[]; closeFailures: string[] } {
  const candidateX = rotated ? candidate.bodyYmm : candidate.bodyXmm;
  const candidateY = rotated ? candidate.bodyXmm : candidate.bodyYmm;
  const failures: string[] = [];
  const closeFailures: string[] = [];
  let score = 0;
  const isChip = spec.family === 'chip' || spec.family === 'polarized-chip';
  if (
    spec.material !== 'unknown' &&
    candidate.material !== 'unknown' &&
    spec.material !== candidate.material &&
    !(spec.family === 'chip' && candidate.material === 'ceramic')
  ) {
    failures.push(`material ${candidate.material} differs from ${spec.material}`);
    closeFailures.push(failures[failures.length - 1]);
    score += 1.5;
  }
  if (candidate.leadForm && spec.leadForm !== 'unknown' && candidate.leadForm !== spec.leadForm) {
    failures.push(`lead form ${candidate.leadForm} differs from ${spec.leadForm}`);
    closeFailures.push(failures[failures.length - 1]);
    score += 1.5;
  }
  if (spec.passiveKind === 'melf' && candidate.subtype && candidate.subtype !== spec.subtype) {
    // KiCad MELF models are round; square-MELF specs use them as labeled
    // close equivalents when KiCad is enabled.
    failures.push(`candidate subtype ${candidate.subtype} differs from ${spec.subtype} (round KiCad MELF vs square-MELF)`);
    score += 0.4;
  }
  if (spec.subtype === 'DFN' && candidate.subtype && candidate.subtype !== 'DFN') {
    failures.push(`candidate subtype ${candidate.subtype} is not DFN`);
    closeFailures.push(failures[failures.length - 1]);
  }
  if (spec.family === 'qfn' && spec.subtype !== 'DFN' && candidate.subtype === 'DFN') {
    failures.push('candidate subtype DFN is not QFN');
    closeFailures.push(failures[failures.length - 1]);
  }
  const dx = Math.abs(spec.bodyXmm - candidateX);
  const dy = Math.abs(spec.bodyYmm - candidateY);
  score += dx + dy;
  if (isChip) {
    // Two-terminal chips have no package pitch: IPC pad-center spacing is a
    // footprint choice. Match on body, height, termination, and whether the
    // candidate body fits the IPC pad span instead.
    if (dx > 0.12 || dy > 0.12) {
      failures.push(`body ${candidateX}×${candidateY} mm differs from ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm`);
    }
    const isTantalum = spec.passiveKind === 'tantalum' && candidate.chipKind === 'tantalum';
    const closeBody = spec.family === 'polarized-chip' ? 0.12 : 0.2;
    // CWR09/19/29 MIL cases have no exact KiCad EIA equivalent; the nearest
    // Capacitor_Tantalum_SMD case is used as a labeled close equivalent.
    const closeDx = isTantalum ? Math.max(1.0, spec.bodyXmm * 0.42) : Math.max(closeBody, spec.bodyXmm * 0.16);
    const closeDy = isTantalum ? Math.max(0.65, spec.bodyYmm * 0.42) : Math.max(closeBody, spec.bodyYmm * 0.22);
    if (dx > closeDx || dy > closeDy) {
      closeFailures.push(`body ${candidateX}×${candidateY} mm differs from ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm`);
    }
    if (candidate.bodyZmm && spec.confidence >= 0.75) {
      const dz = Math.abs(spec.bodyZmm - candidate.bodyZmm);
      score += dz * 0.35;
      if (dz > 0.35) failures.push(`height ${candidate.bodyZmm} mm differs from ${spec.bodyZmm.toFixed(2)} mm`);
      const closeHeight = spec.passiveKind === 'tantalum' ? 1.25 : spec.family === 'polarized-chip' ? 0.35 : 0.55;
      if (dz > closeHeight) closeFailures.push(`height ${candidate.bodyZmm} mm differs from ${spec.bodyZmm.toFixed(2)} mm`);
    }
    // Termination compatibility: candidate termination is ~22% of body
    // length for standard chips; large disagreement is a soft penalty.
    if (spec.leadLengthMm) {
      const candidateTerm = candidateX * 0.22;
      const dt = Math.abs(spec.leadLengthMm - candidateTerm);
      score += dt * 0.2;
      if (dt > Math.max(0.45, spec.bodyXmm * 0.3)) {
        const msg = `termination ${candidateTerm.toFixed(2)} mm differs from ${spec.leadLengthMm.toFixed(2)} mm`;
        failures.push(msg);
        closeFailures.push(msg);
      }
    }
    // Pad-span compatibility: candidate body must sit on the IPC pads.
    if (spec.leadSpanXmm && spec.pinPositions?.length) {
      const span = Math.max(spec.leadSpanXmm, spec.leadSpanYmm ?? 0);
      if (candidateX > span + 0.3) {
        const msg = `body length ${candidateX} mm exceeds IPC pad span ${span.toFixed(2)} mm`;
        failures.push(msg);
        closeFailures.push(msg);
      }
      score += Math.max(0, span - candidateX) * 0.05;
    }
  } else {
    if (dx > 0.35 || dy > 0.35) {
      failures.push(`body ${candidateX}×${candidateY} mm differs from ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm`);
    }
    closeFailures.push(...failures.filter((f) => f.startsWith('body ')));
    if (candidate.pitchMm) {
      const dp = Math.abs(spec.pitchMm - candidate.pitchMm);
      score += dp * 8;
      if (dp > Math.max(0.025, spec.pitchMm * 0.04)) {
        const msg = `pitch ${candidate.pitchMm} mm differs from ${spec.pitchMm.toFixed(3)} mm`;
        failures.push(msg);
        closeFailures.push(msg);
      }
    }
    if (candidate.bodyZmm && spec.confidence >= 0.75) {
      const dz = Math.abs(spec.bodyZmm - candidate.bodyZmm);
      score += dz * 0.35;
      const tolerance = Math.max(0.55, spec.bodyZmm * 0.38);
      if (dz > tolerance) {
        const msg = `height ${candidate.bodyZmm} mm differs from ${spec.bodyZmm.toFixed(2)} mm`;
        failures.push(msg);
        closeFailures.push(msg);
      }
    }
  }
  if (
    !spec.exposedPadXmm &&
    candidate.exposedPadXmm &&
    (candidate.family === 'qfp' || candidate.family === 'soic')
  ) {
    score += 0.75;
    failures.push('candidate is an exposed-pad variant not indicated by the package');
    closeFailures.push(failures[failures.length - 1]);
  }
  if (spec.exposedPadXmm && spec.exposedPadYmm) {
    if (!candidate.exposedPadXmm || !candidate.exposedPadYmm) {
      failures.push('candidate has no exposed pad');
      closeFailures.push('candidate has no exposed pad');
    } else {
      const dep = Math.abs(spec.exposedPadXmm - candidate.exposedPadXmm) +
        Math.abs(spec.exposedPadYmm - candidate.exposedPadYmm);
      score += dep * 0.5;
      if (dep > 0.9) {
        failures.push('exposed-pad size differs');
        closeFailures.push('exposed-pad size differs');
      }
    }
  }
  if (spec.rows && spec.cols && candidate.rows && candidate.cols) {
    if (spec.rows !== candidate.rows || spec.cols !== candidate.cols) {
      const msg = `grid ${candidate.cols}×${candidate.rows} differs from ${spec.cols}×${spec.rows}`;
      failures.push(msg);
      closeFailures.push(msg);
    }
  }
  return { score, failures, closeFailures };
}

export function matchKicadAlias(
  spec: PackageSpec,
  component: Pick<ModelComponent, 'refDes' | 'package' | 'part'>,
  options: { allowProxy?: boolean; index?: readonly KicadAliasCandidate[] } = {},
): KicadAliasMatch {
  const index = options.index ?? KICAD_ALIAS_INDEX;
  const chipKind = chipKindFor(component, spec);
  const relevant = index.filter((entry) => {
    if (entry.pinCount !== spec.pinCount) return false;
    if (entry.chipKind && entry.chipKind !== chipKind) return false;
    return familyCompatible(spec, entry, false) ||
      (options.allowProxy ? familyCompatible(spec, entry, true) : false);
  });
  if (!relevant.length) {
    return {
      candidate: null,
      score: Infinity,
      proxy: false,
      rotated: false,
      reason: `KiCad alias rejected: no indexed ${spec.family} candidate with ${spec.pinCount} pins; generated model used`,
    };
  }

  const evaluated = relevant.flatMap((entry) => {
    const proxy = !familyCompatible(spec, entry, false);
    const orientations = [false];
    const symmetric = ['chip', 'polarized-chip', 'qfp', 'ceramic-qfp', 'flatpack', 'ceramic-flatpack', 'qfn', 'bga', 'lga', 'cga', 'lcc', 'plcc'].includes(spec.family);
    if (symmetric && Math.abs(entry.bodyXmm - entry.bodyYmm) > 0.01) orientations.push(true);
    return orientations.map((rotated) => ({
      candidate: entry,
      proxy,
      rotated,
      ...scoreCandidate(spec, entry, rotated),
    }));
  }).sort((a, b) => Number(a.proxy) - Number(b.proxy) || a.score - b.score);

  const strict = evaluated.find((entry) => !entry.proxy && entry.failures.length === 0);
  if (strict) {
    return {
      candidate: strict.candidate,
      score: strict.score,
      proxy: false,
      level: 'equivalent',
      rotated: strict.rotated,
      reason: `KiCad equivalent matched ${strict.candidate.path} (score ${strict.score.toFixed(3)})`,
    };
  }
  const close = evaluated.find((entry) => !entry.proxy && entry.closeFailures.length === 0);
  if (close) {
    return {
      candidate: close.candidate,
      score: close.score,
      proxy: false,
      level: 'close-equivalent',
      rotated: close.rotated,
      reason: `KiCad close equivalent matched ${close.candidate.path} (${close.failures.join('; ') || 'near dimensions'}; score ${close.score.toFixed(3)})`,
    };
  }
  if (options.allowProxy) {
    const proxy = evaluated.find((entry) =>
      entry.score <= (spec.family === 'chip' ? 0.85 : 2.4) &&
      !entry.failures.some((failure) => /^(pitch|grid)/.test(failure)));
    if (proxy) {
      return {
        candidate: proxy.candidate,
        score: proxy.score,
        proxy: true,
        level: 'proxy',
        rotated: proxy.rotated,
        reason: `KiCad visual proxy matched ${proxy.candidate.path}` +
          (proxy.failures.length ? ` (${proxy.failures.join('; ')})` : ''),
      };
    }
  }
  const nearest = evaluated[0];
  return {
    candidate: null,
    score: nearest.score,
    proxy: false,
    rotated: nearest.rotated,
    nearest: nearest.candidate,
    reason: `KiCad alias rejected: nearest ${nearest.candidate.path} — ${nearest.closeFailures.join('; ') || nearest.failures.join('; ') || 'outside tolerance'}; generated model used`,
  };
}

export interface KicadAliasStats {
  exactResolved: number;
  aliasResolved: number;
  closeResolved: number;
  proxyResolved: number;
  rejected: number;
  requests: number;
  cached: number;
  notFound: number;
  rateLimited: number;
}

interface CacheStorageLike {
  open(name: string): Promise<{
    match(request: string): Promise<Response | undefined>;
    put(request: string, response: Response): Promise<void>;
  }>;
}

export interface KicadAliasSourceOptions {
  specById: ReadonlyMap<string, PackageSpec>;
  allowProxy?: boolean;
  exactSource?: ModelSource | null;
  onOutcome?: (outcome: ComponentModelOutcome) => void;
  fetchFn?: typeof fetch;
  cache?: CacheStorageLike | null;
  baseUrl?: string;
  modelsProject?: string;
  ref?: string;
  concurrency?: number;
}

export interface KicadAliasSource extends ModelSource {
  readonly stats: KicadAliasStats;
}

class FetchLimiter {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly concurrency: number) {}

  private wakeNext() {
    const next = this.queue.shift();
    if (next) {
      this.active++;
      next();
    }
  }

  async run<T>(signal: AbortSignal | undefined, task: () => Promise<T>): Promise<T> {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve, reject) => {
        const wake = () => {
          signal?.removeEventListener('abort', abort);
          resolve();
        };
        const abort = () => {
          const idx = this.queue.indexOf(wake);
          if (idx >= 0) this.queue.splice(idx, 1);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', abort, { once: true });
        this.queue.push(wake);
      });
    } else {
      this.active++;
    }
    try {
      return await task();
    } finally {
      this.active--;
      this.wakeNext();
    }
  }
}

function raceWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export function createKicadAliasSource(options: KicadAliasSourceOptions): KicadAliasSource {
  const stats: KicadAliasStats = {
    exactResolved: 0,
    aliasResolved: 0,
    closeResolved: 0,
    proxyResolved: 0,
    rejected: 0,
    requests: 0,
    cached: 0,
    notFound: 0,
    rateLimited: 0,
  };
  const fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  const cacheStorage = options.cache === undefined
    ? (globalThis as unknown as { caches?: CacheStorageLike }).caches ?? null
    : options.cache;
  const base = (options.baseUrl ?? 'https://gitlab.com/api/v4').replace(/\/$/, '');
  const project = options.modelsProject ?? 'kicad/libraries/kicad-packages3D';
  const limiter = new FetchLimiter(Math.max(1, options.concurrency ?? 4));
  const memoryCache = new Map<string, Promise<ArrayBuffer | null>>();
  let blockedUntil = 0;

  const fileUrl = (path: string, tag: string) =>
    `${base}/projects/${encodeURIComponent(project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(tag)}`;

  const fetchBytes = (url: string, signal: AbortSignal): Promise<ArrayBuffer | null> => {
    if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
    let promise = memoryCache.get(url);
    if (promise) {
      stats.cached++;
    } else {
      let transientNull = false;
      promise = limiter.run(undefined, async () => {
        if (Date.now() < blockedUntil) {
          stats.rateLimited++;
          transientNull = true;
          return null;
        }
        if (cacheStorage) {
          try {
            const cache = await cacheStorage.open('pcb3d-kicad-alias-v1');
            const cached = await cache.match(url);
            if (cached) {
              stats.cached++;
              return cached.arrayBuffer();
            }
          } catch {
            // Cache Storage is an optimization; network fetch remains available.
          }
        }
        const idbHit = await idbGetKicadModel(url);
        if (idbHit.hit) {
          stats.cached++;
          if (idbHit.bytes === null) stats.notFound++;
          return idbHit.bytes;
        }
        stats.requests++;
        const response = await fetchFn(url, {});
        if (response.status === 404) {
          stats.notFound++;
          void idbPutKicadModel(url, null);
          return null;
        }
        if (response.status === 429) {
          stats.rateLimited++;
          transientNull = true;
          const retryAfter = Number(response.headers.get('retry-after'));
          blockedUntil = Date.now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 60_000);
          return null;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status} fetching KiCad model`);
        const data = await response.arrayBuffer();
        if (cacheStorage) {
          try {
            const cache = await cacheStorage.open('pcb3d-kicad-alias-v1');
            await cache.put(url, new Response(data.slice(0)));
          } catch {
            // Ignore quota/private-mode cache failures.
          }
        }
        void idbPutKicadModel(url, data);
        return data;
      });
      memoryCache.set(url, promise);
      promise.then(
        () => {
          if (transientNull && memoryCache.get(url) === promise) memoryCache.delete(url);
        },
        () => {
          if (memoryCache.get(url) === promise) memoryCache.delete(url);
        },
      );
    }
    return raceWithSignal(promise, signal).then((data) => (data ? data.slice(0) : null));
  };

  const report = (outcome: ComponentModelOutcome) => options.onOutcome?.(outcome);

  return {
    name: 'KiCad Online (exact + equivalent/close-equivalent)',
    attribution: KICAD_ATTRIBUTION,
    stats,
    async resolve(component: ModelComponent, board: ModelBoard, signal: AbortSignal) {
      const earlySpec = options.specById.get(component.id);
      if (earlySpec?.family === 'testpoint') {
        report({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'no-model',
          detail: 'Test point — layout pad only, no model',
        });
        return null;
      }
      if (options.exactSource) {
        try {
          const exact = await options.exactSource.resolve(component, board, signal);
          if (exact) {
            stats.exactResolved++;
            report({
              componentId: component.id,
              refDes: component.refDes,
              packageName: component.package,
              kind: 'kicad-exact',
              detail: 'KiCad exact footprint model',
              candidatePath: exact.key,
            });
            return wrapModelRef(exact, component, {
              kind: 'kicad-exact',
              detail: 'KiCad exact',
              onOutcome: report,
            });
          }
        } catch (error) {
          if (signal.aborted) throw error;
          report({
            componentId: component.id,
            refDes: component.refDes,
            packageName: component.package,
            kind: 'failed',
            detail: `KiCad exact lookup failed: ${error instanceof Error ? error.message : String(error)}`,
          });
          if (/429|rate/i.test(error instanceof Error ? error.message : String(error))) {
            blockedUntil = Date.now() + 60_000;
            return null;
          }
        }
      }

      const spec = options.specById.get(component.id);
      if (!spec) return null;
      const match = matchKicadAlias(spec, component, { allowProxy: options.allowProxy });
      if (!match.candidate) {
        stats.rejected++;
        report({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'placeholder',
          detail: match.reason,
          candidatePath: match.nearest?.path,
          score: Number.isFinite(match.score) ? match.score : undefined,
        });
        return null;
      }
      if (Date.now() < blockedUntil) {
        stats.rateLimited++;
        report({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'placeholder',
          detail: 'KiCad alias paused after HTTP 429',
          candidatePath: match.candidate.path,
          score: match.score,
        });
        return null;
      }

      const tag = options.ref ?? kicadTag(board.source.software);
      const kind = match.proxy ? 'kicad-proxy' : 'kicad-alias';
      if (match.proxy) stats.proxyResolved++;
      else { stats.aliasResolved++; if (match.level === 'close-equivalent') stats.closeResolved++; }
      report({
        componentId: component.id,
        refDes: component.refDes,
        packageName: component.package,
        kind,
        detail: match.reason,
        candidatePath: match.candidate.path,
        score: match.score,
      });
      // KiCad library models are centered on the footprint centroid, but the
      // IPC component Location is the package origin, which is not always
      // the centroid (testcase10 SMC0402: origin at pin 1, pins at
      // y 0 / -0.889 mm). Without this offset the centered model sits on
      // pin 1 and leaves the far pad exposed. originOffsetMm is the pin
      // centroid in package coordinates; transform translation is applied
      // after rotation, in the package frame (x, up, -y).
      const origin = spec.originOffsetMm;
      const offsetMm = origin && (Math.abs(origin.x) > 0.01 || Math.abs(origin.y) > 0.01)
        ? [origin.x, 0, -origin.y] as const
        : undefined;
      const ref = {
        key: `kicad-alias/${tag}/${match.candidate.path}`,
        format: 'step',
        load: (loadSignal: AbortSignal) => fetchBytes(fileUrl(match.candidate!.path, tag), loadSignal),
        transform: match.rotated || offsetMm
          ? {
              ...(match.rotated ? { rotationDeg: [0, 90, 0] as const } : {}),
              ...(offsetMm ? { offsetMm } : {}),
            }
          : undefined,
        immutable: true,
        attribution: KICAD_ATTRIBUTION,
      };
      return wrapModelRef(ref, component, {
        kind,
        detail: match.proxy ? 'KiCad proxy' : 'KiCad alias',
        onOutcome: report,
      });
    },
  };
}
