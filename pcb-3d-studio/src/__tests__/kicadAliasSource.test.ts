import { describe, expect, it, vi } from 'vitest';
import type { ModelBoard, ModelComponent, ModelSource } from '@boardui/viewer';
import {
  createKicadAliasSource,
  matchKicadAlias,
} from '../plugins/models/kicadAliasSource';
import { resolvePackageSpec } from '../plugins/models/packageSpec';

const board: ModelBoard = {
  profileVersion: 1,
  source: { format: 'ipc2581', sha256: 'abc' },
};

function component(packageName: string, refDes = 'U1'): ModelComponent {
  return {
    id: `${refDes}-id`,
    refDes,
    part: 'PART',
    package: packageName,
    side: 'top',
    mount: 'smt',
    attributes: {},
  };
}

describe('KiCad alias matching', () => {
  it('strictly matches a standard chip but rejects the nearest model for exact CAPC dimensions', () => {
    const standard = resolvePackageSpec({ packageName: 'C0603', refDes: 'C1', pinCount: 2 });
    expect(matchKicadAlias(standard, component('C0603', 'C1')).candidate?.path)
      .toContain('C_0603_1608Metric.step');

    const exactCap = resolvePackageSpec({
      packageName: 'CAPC185X100X137L40M',
      refDes: 'C2',
      pinCount: 2,
    });
    const rejected = matchKicadAlias(exactCap, component('CAPC185X100X137L40M', 'C2'));
    expect(rejected.candidate).toBeNull();
    expect(rejected.reason).toMatch(/rejected/);
    expect(rejected.nearest?.path).toMatch(/C_0(603|805)_/);
  });

  it('does not substitute plastic LQFP for ceramic CQFP unless proxy mode is enabled', () => {
    const spec = resolvePackageSpec({
      packageName: 'CQFP64P50_1200X1200X320L160X30',
      refDes: 'U1',
      pinCount: 64,
    });
    // Make the ceramic body coincide with a common plastic LQFP body so the
    // material rule, not dimensions, is what blocks strict matching.
    spec.bodyXmm = 10;
    spec.bodyYmm = 10;
    spec.bodyZmm = 1.4;
    const strict = matchKicadAlias(spec, component('CQFP64'));
    expect(strict.candidate).toBeNull();

    const proxy = matchKicadAlias(spec, component('CQFP64'), { allowProxy: true });
    expect(proxy.candidate?.path).toContain('LQFP-64_10x10mm_P0.5mm.step');
    expect(proxy.proxy).toBe(true);
  });

  it('strictly matches QFP and QFN dimensional aliases', () => {
    const qfp = resolvePackageSpec({
      packageName: 'LQFP-64_10x10mm_P0.5mm',
      refDes: 'U2',
      pinCount: 64,
    });
    expect(matchKicadAlias(qfp, component('VendorQFP64', 'U2')).candidate?.path)
      .toContain('LQFP-64_10x10mm_P0.5mm.step');

    const qfn = resolvePackageSpec({
      packageName: 'QFN-32-1EP_5x5mm_P0.5mm',
      refDes: 'U3',
      pinCount: 32,
    });
    expect(matchKicadAlias(qfn, component('VendorQFN32', 'U3')).candidate?.path)
      .toContain('QFN-32-1EP_5x5mm_P0.5mm_EP3.3x3.3mm.step');
  });

  it('fetches once, caches the STEP bytes, and reports alias outcome', async () => {
    const spec = resolvePackageSpec({
      packageName: 'LQFP-64_10x10mm_P0.5mm',
      refDes: 'U2',
      pinCount: 64,
    });
    const comp = component('VendorQFP64', 'U2');
    const fetchFn = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    const outcomes: string[] = [];
    const exactSource: ModelSource = {
      name: 'exact',
      resolve: async () => null,
    };
    const source = createKicadAliasSource({
      specById: new Map([[comp.id, spec]]),
      exactSource,
      fetchFn: fetchFn as typeof fetch,
      cache: null,
      onOutcome: (outcome) => outcomes.push(outcome.kind),
    });
    const signal = new AbortController().signal;
    const first = await source.resolve(comp, board, signal);
    const second = await source.resolve(comp, board, signal);
    expect(first?.format).toBe('step');
    expect(await first?.load?.(signal)).toBeInstanceOf(ArrayBuffer);
    expect(await second?.load?.(signal)).toBeInstanceOf(ArrayBuffer);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(source.stats.requests).toBe(1);
    expect(source.stats.cached).toBeGreaterThanOrEqual(1);
    expect(outcomes).toContain('kicad-alias');
  });

  it('offsets centered KiCad models when the package origin is at pin 1 (testcase10 SMC0402)', async () => {
    // testcase10 SMC0402: pin 1 at the package origin (0,0), pin 2 at
    // y -0.889 mm, so the pin centroid is y -0.4445 mm. The centered
    // KiCad model must shift by that centroid or it sits on pin 1 and
    // leaves the pin-2 pad exposed.
    const spec = resolvePackageSpec({
      packageName: 'SMC0402',
      partName: 'CAPACITORS_MASTER-10NF',
      refDes: 'C33',
      pinCount: 2,
      packageDefinition: {
        name: 'SMC0402',
        heightMm: 0.6096,
        pinOne: '1',
        outlineBoundsMm: { minX: -0.508, minY: -1.397, maxX: 0.508, maxY: 0.508 },
        assemblyBoundsMm: null,
        pins: [
          { number: '1', x: 0, y: 0, widthMm: 0.508, heightMm: 0.508 },
          { number: '2', x: 0, y: -0.889, widthMm: 0.508, heightMm: 0.508 },
        ],
      },
    });
    expect(spec.originOffsetMm?.x).toBeCloseTo(0, 6);
    expect(spec.originOffsetMm?.y).toBeCloseTo(-0.4445, 6);
    const comp = component('SMC0402', 'C33');
    const source = createKicadAliasSource({
      specById: new Map([[comp.id, spec]]),
      cache: null,
    });
    const ref = await source.resolve(comp, board, new AbortController().signal);
    expect(ref?.key).toContain('C_0402_1005Metric.step');
    // Package-frame translation (x, up, -y): centroid y -0.4445 -> z +0.4445.
    expect(ref?.transform?.offsetMm?.[0]).toBeCloseTo(0, 6);
    expect(ref?.transform?.offsetMm?.[1]).toBe(0);
    expect(ref?.transform?.offsetMm?.[2]).toBeCloseTo(0.4445, 6);
  });

  it('stops alias requests after HTTP 429', async () => {
    const spec = resolvePackageSpec({
      packageName: 'LQFP-64_10x10mm_P0.5mm',
      refDes: 'U2',
      pinCount: 64,
    });
    const comp = component('VendorQFP64', 'U2');
    const fetchFn = vi.fn(async () => new Response('slow down', {
      status: 429,
      headers: { 'retry-after': '60' },
    }));
    const source = createKicadAliasSource({
      specById: new Map([[comp.id, spec]]),
      fetchFn: fetchFn as typeof fetch,
      cache: null,
    });
    const signal = new AbortController().signal;
    const first = await source.resolve(comp, board, signal);
    expect(await first?.load?.(signal)).toBeNull();
    expect(await source.resolve(comp, board, signal)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(source.stats.rateLimited).toBeGreaterThanOrEqual(1);
  });

  it('matches tantalum EIA equivalents and rejects large LGA / ceramic flatpack substitutes', () => {
    const tantalum = resolvePackageSpec({
      packageName: 'CWR11_CASE_B',
      refDes: 'C9',
      pinCount: 2,
    });
    // Reference prior height is 1.9 mm; KiCad B case is 2.1 mm, within the
    // polarized-chip height tolerance and exact in body footprint.
    const tantalumMatch = matchKicadAlias(tantalum, component('CWR11_CASE_B', 'C9'));
    expect(tantalumMatch.candidate?.path).toContain('Capacitor_Tantalum_SMD.3dshapes/CP_EIA-3528-21_Kemet-B.step');
    expect(tantalumMatch.proxy).toBe(false);

    const lga = resolvePackageSpec({
      packageName: 'LGA255-127P16X16_21',
      partName: '5962F07A0101VUC',
      refDes: 'U17',
      pinCount: 255,
    });
    const lgaMatch = matchKicadAlias(lga, component('LGA255-127P16X16_21', 'U17'));
    expect(lgaMatch.candidate).toBeNull();
    expect(lga.family).toBe('cga');
    expect(lgaMatch.reason).toMatch(/no indexed cga candidate|rejected/);

    const flatpack = resolvePackageSpec({
      packageName: 'fp14_hyw__space_c',
      partName: '5962F07A0701VXC',
      refDes: 'U1',
      pinCount: 14,
    });
expect(matchKicadAlias(flatpack, component('fp14_hyw__space_c', 'U1')).candidate).toBeNull();

    const squareMelf = resolvePackageSpec({ packageName: 'DO-213AA', refDes: 'D1', pinCount: 2 });
    expect(squareMelf.subtype).toBe('square-melf');
    expect(matchKicadAlias(squareMelf, component('DO-213AA', 'D1')).candidate?.path).toContain('D_MiniMELF.step');
  });

  it('matches small LGA and DFN equivalents without substituting BGA balls', () => {
    const lga = resolvePackageSpec({
      packageName: 'LGA-16_3x3mm_P0.5mm',
      refDes: 'U4',
      pinCount: 16,
    });
    expect(lga.family).toBe('lga');
    expect(matchKicadAlias(lga, component('VendorLGA16', 'U4')).candidate?.path)
      .toContain('Package_LGA.3dshapes/LGA-16_3x3mm_P0.5mm.step');

    const dfn = resolvePackageSpec({
      packageName: 'DFN-8_2x2mm_P0.5mm',
      refDes: 'U5',
      pinCount: 8,
    });
    expect(dfn.subtype).toBe('DFN');
    expect(matchKicadAlias(dfn, component('VendorDFN8', 'U5')).candidate?.path)
      .toContain('DFN-8_2x2mm_P0.5mm.step');
  });
});

describe('KiCad chip utilization (801-part board examples)', () => {
  const chipSpec = (packageName: string, refDes: string, pitchMm: number) => {
    const spec = resolvePackageSpec({ packageName, refDes, pinCount: 2 });
    spec.pitchMm = pitchMm; // IPC pad-center spacing; must not gate chips
    return spec;
  };

  it('matches RESC1106 as close equivalent R_0402, not nearest 0603', () => {
    const match = matchKicadAlias(
      chipSpec('RESC1106X84N', 'R1', 1.0),
      component('RESC1106X84N', 'R1'),
    );
    expect(match.candidate?.path).toContain('R_0402_1005Metric.step');
    expect(match.level).toBe('close-equivalent');
    expect(match.reason).toMatch(/close equivalent/);
  });

  it('matches CAPC1005 and RESC2013 as equivalents despite pad spacing', () => {
    const cap = matchKicadAlias(
      chipSpec('CAPC1005X60N', 'C6', 1.0),
      component('CAPC1005X60N', 'C6'),
    );
    expect(cap.candidate?.path).toContain('C_0402_1005Metric.step');
    expect(cap.level).toBe('equivalent');

    const res = matchKicadAlias(
      chipSpec('RESC2013X84N', 'R92', 2.2),
      component('RESC2013X84N', 'R92'),
    );
    expect(res.candidate?.path).toContain('R_0805_2012Metric.step');
    expect(res.level).toBe('equivalent');
  });

  it('keeps CAPC185 generated exact; proxy only when enabled', () => {
    const spec = chipSpec('CAPC185X100X137L40M', 'C2', 1.8);
    const rejected = matchKicadAlias(spec, component('CAPC185X100X137L40M', 'C2'));
    expect(rejected.candidate).toBeNull();
    expect(rejected.reason).toMatch(/generated model used/);
    const proxy = matchKicadAlias(spec, component('CAPC185X100X137L40M', 'C2'), { allowProxy: true });
    if (proxy.candidate) expect(proxy.level).toBe('proxy');
  });

  it('uses nearest KiCad EIA tantalum for narrow CWR19 cases as close equivalent', () => {
    const spec = resolvePackageSpec({ packageName: 'CWR19_CASE_B', refDes: 'C9', pinCount: 2 });
    const match = matchKicadAlias(spec, component('CWR19_CASE_B', 'C9'));
    expect(match.candidate?.path).toContain('CP_EIA-3216-12_Kemet-S');
    expect(match.level).toBe('close-equivalent');
  });
});

describe('KiCad tantalum and MELF nearest-case matching', () => {
  it('maps CWR cases to nearest Capacitor_Tantalum_SMD models as close equivalents', () => {
    const cases: Array<[string, string, string]> = [
      ['CWR19_CASE_A', 'CWR19KH105KCCB', 'CP_EIA-2012-12_Kemet-R'],
      ['CWR19_CASE_B', 'CWR19KH105KCCB', 'CP_EIA-3216-12_Kemet-S'],
      ['CWR19_CASE_D', 'CWR19KH105KCCB', 'CP_EIA-3528-12_Kemet-T'],
      ['CWR29_CASE_H', 'CWR29KH105KCCB', 'CP_EIA-7343-30_AVX-N'],
      ['CAPPM724X381X317L133X349M', 'CWR29KH105KCCB', 'CP_EIA-7343-31_Kemet-D'],
    ];
    for (const [pkg, part, expected] of cases) {
      const spec = resolvePackageSpec({ packageName: pkg, partName: part, refDes: 'C1', pinCount: 2 });
      const match = matchKicadAlias(spec, { refDes: 'C1', package: pkg, part });
      expect(match.candidate?.path).toContain(expected);
      expect(match.level).toBe('close-equivalent');
      expect(match.reason).toMatch(/close equivalent/);
    }
  });

  it('uses KiCad MELF models by size for square-MELF specs', () => {
    const spec = resolvePackageSpec({ packageName: 'DO-213AA', partName: '1N6642', refDes: 'D1', pinCount: 2 });
    expect(spec.subtype).toBe('square-melf');
    const match = matchKicadAlias(spec, { refDes: 'D1', package: 'DO-213AA', part: '1N6642' });
    expect(match.candidate?.path).toContain('D_MiniMELF.step');
    expect(match.level).toBe('close-equivalent');
  });
});
