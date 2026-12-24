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
      .toContain('QFN-32-1EP_5x5mm_P0.5mm.step');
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
});
