import type { PackageMaterial } from './packageSpecTypes';

export interface DiscreteOutlineEntry {
  designation: string;
  body: [number, number, number];
  pins: number;
  material: PackageMaterial;
  construction: string;
}

/**
 * Single canonical MIL-PRF-19500 discrete surface-mount outline table shared
 * between `packageSpec.ts` (3D model resolver) and `packageVerifier.ts` (UI
 * verifier readout) so the two can never drift apart.
 */
export const DISCRETE_OUTLINES: Readonly<Record<string, DiscreteOutlineEntry>> = {
  U8: { designation: 'SMD-0.2 metal-lid (U8)', body: [7.95, 5.41, 2.46], pins: 3, material: 'metal-lid', construction: 'ceramic base, metal lid, bottom pads' },
  U8C: { designation: 'SMD-0.2 ceramic-lid (U8C)', body: [7.95, 5.41, 2.69], pins: 3, material: 'ceramic', construction: 'ceramic base and lid, bottom pads' },
  UB: { designation: 'UB hermetic surface-mount', body: [3.08, 2.45, 1.30], pins: 4, material: 'ceramic', construction: 'hermetic ceramic, metal lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBC: { designation: 'UBC hermetic ceramic-lid surface-mount', body: [3.08, 2.45, 1.57], pins: 4, material: 'ceramic', construction: 'hermetic ceramic body and lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBN: { designation: 'UBN hermetic surface-mount', body: [3.08, 2.45, 1.30], pins: 4, material: 'ceramic', construction: 'hermetic ceramic, metal lid, 4 bottom pads (pad 4 = lid/shield)' },
  UBCN: { designation: 'UBCN hermetic ceramic-lid surface-mount', body: [3.08, 2.45, 1.57], pins: 4, material: 'ceramic', construction: 'hermetic ceramic body and lid, 4 bottom pads (pad 4 = lid/shield)' },
  U3: { designation: 'SMD-0.5 ceramic metal-sealed (U3)', body: [10.16, 7.62, 3.05], pins: 3, material: 'ceramic', construction: 'ceramic metal-sealed bottom-terminal chip carrier (CBCC1-N3 / SMD-0.5), 3 bottom pads, case connected to collector terminal' },
  UA: { designation: 'UA hermetic surface-mount', body: [3.05, 2.41, 1.14], pins: 3, material: 'ceramic', construction: 'hermetic ceramic surface-mount, bottom pads' },
  US: { designation: 'US square-endcap hermetic glass MELF', body: [4.57, 2.0, 2.0], pins: 2, material: 'ceramic', construction: 'hermetic glass MELF diode with square metal end caps' },
};

/** CDR ceramic capacitor styles with a known EIA case (`[eia, x, y, z]`). */
export const CDR_CASES: Readonly<Record<string, [string, number, number, number]>> = {
  '01': ['0805', 2.03, 1.27, 1.25],
  '32': ['1206', 3.20, 1.60, 1.60],
  '33': ['1210', 3.20, 2.50, 1.80],
  '34': ['1812', 4.50, 3.20, 2.50],
  '35': ['2220', 5.70, 5.00, 2.50],
};

/** Known CDR style → EIA code map derived from `CDR_CASES`. */
export const CDR_KNOWN_EIA: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(CDR_CASES).map(([style, [eia]]) => [style, eia]),
);

/** CWR tantalum case letters with a known outline, by style family. */
export const CWR_MIL_CASE_LETTERS: ReadonlySet<string> = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X']);
export const CWR11_CASE_LETTERS: ReadonlySet<string> = new Set(['A', 'B', 'C', 'D', 'H']);
