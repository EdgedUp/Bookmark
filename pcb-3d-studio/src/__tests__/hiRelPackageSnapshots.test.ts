import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { resolvePackageSpec, type PackageResolveInput } from '../plugins/models/packageSpec';
import {
  buildProceduralPackageGeometry,
  sampleArrayPoints,
} from '../plugins/models/proceduralPackages';

interface GoldenCase {
  label: string;
  input: PackageResolveInput;
  expected: {
    family: string;
    leadForm: string;
    passiveKind?: string;
    subtype?: string;
    minParts: number;
    bodyXRange: [number, number];
    bodyYRange: [number, number];
    bodyZRange: [number, number];
  };
}

const GOLDEN_PACKAGES: GoldenCase[] = [
  {
    label: 'LGA728CP127_27x27 CCGA',
    input: { packageName: 'LGA728CP127_27x27_3500x3500x218l84n', partName: '58039037-006', refDes: 'U16', pinCount: 728 },
    expected: { family: 'cga', leadForm: 'column', subtype: 'LGA-CCGA', minParts: 3, bodyXRange: [33, 36], bodyYRange: [33, 36], bodyZRange: [3.5, 6.0] },
  },
  {
    label: 'LGA255-127P16X16_21 CCGA',
    input: { packageName: 'LGA255-127P16X16_21', partName: '5962F07A0101VUC', refDes: 'U17', pinCount: 255 },
    expected: { family: 'cga', leadForm: 'column', subtype: 'LGA-CCGA', minParts: 3, bodyXRange: [20, 22], bodyYRange: [20, 22], bodyZRange: [3.5, 4.2] },
  },
  {
    label: 'DIOMELF4620M + JANTXV1N6324US',
    input: { packageName: 'DIOMELF4620M', partName: 'JANTXV1N6324US', refDes: 'D12', pinCount: 2 },
    expected: { family: 'chip', passiveKind: 'melf', subtype: 'square-melf', leadForm: 'chip-termination', minParts: 3, bodyXRange: [4.5, 4.7], bodyYRange: [1.9, 2.1], bodyZRange: [1.9, 2.1] },
  },
  {
    label: 'DO-213AA square-MELF',
    input: { packageName: 'DO-213AA', partName: '1N4148', refDes: 'D1', pinCount: 2 },
    expected: { family: 'chip', passiveKind: 'melf', subtype: 'square-melf', leadForm: 'chip-termination', minParts: 3, bodyXRange: [3.4, 3.6], bodyYRange: [1.5, 1.7], bodyZRange: [1.5, 1.7] },
  },
  {
    label: 'DO-213AB square-MELF',
    input: { packageName: 'DO-213AB', partName: '1N5819', refDes: 'D2', pinCount: 2 },
    expected: { family: 'chip', passiveKind: 'melf', subtype: 'square-melf', leadForm: 'chip-termination', minParts: 3, bodyXRange: [4.85, 5.05], bodyYRange: [2.44, 2.64], bodyZRange: [2.44, 2.64] },
  },
  {
    label: 'CQFP64P50 ceramic quad flatpack',
    input: { packageName: 'CQFP64P50_1200X1200X320L160X30', partName: 'ASIC', refDes: 'U9', pinCount: 64 },
    expected: { family: 'ceramic-qfp', leadForm: 'formed-flat', minParts: 3, bodyXRange: [8.5, 9.2], bodyYRange: [8.5, 9.2], bodyZRange: [2.5, 4.0] },
  },
  {
    label: 'CQFP65 detected as quad flatpack (64-pin)',
    input: { packageName: 'CQFP65', partName: 'ASIC', refDes: 'U10', pinCount: 64 },
    expected: { family: 'ceramic-qfp', leadForm: 'formed-flat', minParts: 3, bodyXRange: [8, 20], bodyYRange: [8, 20], bodyZRange: [1.5, 5.0] },
  },
  {
    label: 'CWR09 tantalum Case A',
    input: { packageName: 'CWR09-A', partName: 'CWR09KC105KA', refDes: 'C1', pinCount: 2 },
    expected: { family: 'polarized-chip', passiveKind: 'tantalum', leadForm: 'chip-termination', minParts: 3, bodyXRange: [2.0, 4.0], bodyYRange: [1.0, 2.0], bodyZRange: [0.8, 2.0] },
  },
  {
    label: 'CWR11 tantalum Case B',
    input: { packageName: 'CWR11-B', partName: 'CWR11KC475KB', refDes: 'C2', pinCount: 2 },
    expected: { family: 'polarized-chip', passiveKind: 'tantalum', leadForm: 'chip-termination', minParts: 3, bodyXRange: [3.2, 3.8], bodyYRange: [2.5, 3.1], bodyZRange: [1.7, 2.3] },
  },
  {
    label: 'CWR19 tantalum Case H',
    input: { packageName: 'CWR19H', partName: 'CWR19KC106KH', refDes: 'C3', pinCount: 2 },
    expected: { family: 'polarized-chip', passiveKind: 'tantalum', leadForm: 'chip-termination', minParts: 3, bodyXRange: [6.0, 8.0], bodyYRange: [3.0, 5.0], bodyZRange: [1.8, 4.0] },
  },
  {
    label: 'UB hermetic ceramic discrete',
    input: { packageName: 'UB', partName: 'JANTX2N2222AUB', refDes: 'Q1', pinCount: 4 },
    expected: { family: 'ceramic-discrete', leadForm: 'no-lead', minParts: 3, bodyXRange: [2.8, 3.4], bodyYRange: [2.2, 2.7], bodyZRange: [1.0, 1.8] },
  },
  {
    label: 'UBC hermetic ceramic-lid discrete',
    input: { packageName: 'UBC', partName: 'JANSR2N2222AUBC', refDes: 'Q2', pinCount: 4 },
    expected: { family: 'ceramic-discrete', leadForm: 'no-lead', minParts: 3, bodyXRange: [2.8, 3.4], bodyYRange: [2.2, 2.7], bodyZRange: [1.3, 1.9] },
  },
  {
    label: 'U8 SMD-0.2 metal-lid discrete',
    input: { packageName: 'U8', partName: 'JAN2N7503U8', refDes: 'Q3', pinCount: 3 },
    expected: { family: 'ceramic-discrete', leadForm: 'no-lead', minParts: 3, bodyXRange: [7.5, 8.5], bodyYRange: [5.0, 5.8], bodyZRange: [2.2, 2.8] },
  },
  {
    label: 'U8C SMD-0.2 ceramic-lid discrete',
    input: { packageName: 'TRXDFN3', partName: 'JANSR2N7503U8C', refDes: 'Q4', pinCount: 3 },
    expected: { family: 'ceramic-discrete', leadForm: 'no-lead', minParts: 3, bodyXRange: [7.5, 8.5], bodyYRange: [5.0, 5.8], bodyZRange: [2.4, 3.0] },
  },
  {
    label: 'U3 SMD-0.5 ceramic discrete',
    input: { packageName: 'TRXDFN3', partName: 'JANS2N6193U3', refDes: 'Q5', pinCount: 3 },
    expected: { family: 'ceramic-discrete', leadForm: 'no-lead', minParts: 3, bodyXRange: [9.5, 10.8], bodyYRange: [7.0, 8.2], bodyZRange: [2.7, 3.4] },
  },
  {
    label: 'Keystone 5015 test-point loop',
    input: { packageName: 'KEYSTONE_5015', partName: '5015', refDes: 'TP1', pinCount: 2 },
    expected: { family: 'testpoint-loop', leadForm: 'unknown', minParts: 1, bodyXRange: [2.0, 4.5], bodyYRange: [0.8, 2.2], bodyZRange: [1.0, 2.5] },
  },
];

describe('hi-rel military package golden snapshots', () => {
  for (const tc of GOLDEN_PACKAGES) {
    it(`preserves spec and resting geometry for ${tc.label}`, () => {
      const spec = resolvePackageSpec(tc.input);
      expect(spec.family).toBe(tc.expected.family);
      if (tc.expected.passiveKind) expect(spec.passiveKind).toBe(tc.expected.passiveKind);
      if (tc.expected.subtype) expect(spec.subtype).toBe(tc.expected.subtype);
      expect(spec.bodyXmm).toBeGreaterThanOrEqual(tc.expected.bodyXRange[0]);
      expect(spec.bodyXmm).toBeLessThanOrEqual(tc.expected.bodyXRange[1]);
      expect(spec.bodyYmm).toBeGreaterThanOrEqual(tc.expected.bodyYRange[0]);
      expect(spec.bodyYmm).toBeLessThanOrEqual(tc.expected.bodyYRange[1]);
      expect(spec.bodyZmm).toBeGreaterThanOrEqual(tc.expected.bodyZRange[0]);
      expect(spec.bodyZmm).toBeLessThanOrEqual(tc.expected.bodyZRange[1]);

      const model = buildProceduralPackageGeometry(spec, 'balanced');
      expect(model.parts.length).toBeGreaterThanOrEqual(tc.expected.minParts);
      let minY = Infinity;
      for (const part of model.parts) {
        const g = part.geometry as BufferGeometry;
        g.computeBoundingBox();
        const bb = g.boundingBox!;
        expect(Number.isFinite(bb.min.y)).toBe(true);
        expect(Number.isFinite(bb.max.y)).toBe(true);
        if (bb.min.y < minY) minY = bb.min.y;
        g.dispose();
        (part.material as { dispose?: () => void }).dispose?.();
      }
      expect(minY * 1000).toBeGreaterThanOrEqual(-0.08);
      expect(minY * 1000).toBeLessThanOrEqual(0.15);
    });
  }

  it('prevents a conflicting ceramic-discrete MIL suffix from hijacking an explicit MELF package', () => {
    const spec = resolvePackageSpec({
      packageName: 'DIOMELF4620M',
      partName: 'JANTXV1N4148UA',
      refDes: 'D99',
      pinCount: 2,
    });
    expect(spec.family).toBe('chip');
    expect(spec.passiveKind).toBe('melf');
    expect(spec.subtype).toBe('square-melf');
    expect(spec.evidence.some((e) => e.includes('retaining parsed package-name family'))).toBe(true);
  });

  it('orients MELF cathode band to IPC cathode pad label and pinOne direction', () => {
    const base = resolvePackageSpec({ packageName: 'DIOMELF4620M', refDes: 'D12', pinCount: 2 });
    const negCathode = {
      ...base,
      pinPositions: [
        { number: 'K', xMm: -2.0, yMm: 0 },
        { number: 'A', xMm: 2.0, yMm: 0 },
      ],
    };
    const posCathode = {
      ...base,
      pinPositions: [
        { number: 'A', xMm: -2.0, yMm: 0 },
        { number: 'K', xMm: 2.0, yMm: 0 },
      ],
    };
    const bandCenterX = (model: ReturnType<typeof buildProceduralPackageGeometry>) => {
      const bandGeo = model.parts[2].geometry as BufferGeometry;
      bandGeo.computeBoundingBox();
      const cx = (bandGeo.boundingBox!.min.x + bandGeo.boundingBox!.max.x) / 2;
      for (const p of model.parts) {
        (p.geometry as BufferGeometry).dispose();
        (p.material as { dispose?: () => void }).dispose?.();
      }
      return cx;
    };
    expect(bandCenterX(buildProceduralPackageGeometry(negCathode))).toBeLessThan(0);
    expect(bandCenterX(buildProceduralPackageGeometry(posCathode))).toBeGreaterThan(0);
  });

  it('preserves full perimeter rows/columns when decimating extreme arrays', () => {
    const gridSize = 40; // 1600 pins > performance cap (1024)
    const pitch = 1.0;
    const points = [];
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        points.push({ number: `${r}_${c}`, xMm: c * pitch, yMm: r * pitch });
      }
    }
    const sampled = sampleArrayPoints(points, 'performance', 2048, 1024, pitch);
    expect(sampled.length).toBe(1024);
    const ids = new Set(sampled.map((p) => p.number));
    // Every outer-edge pin must survive decimation.
    for (let i = 0; i < gridSize; i++) {
      expect(ids.has(`0_${i}`)).toBe(true);
      expect(ids.has(`${gridSize - 1}_${i}`)).toBe(true);
      expect(ids.has(`${i}_0`)).toBe(true);
      expect(ids.has(`${i}_${gridSize - 1}`)).toBe(true);
    }
  });
});
