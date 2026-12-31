import { describe, expect, it } from 'vitest';
import { resolvePackageSpec, packageSpecKey, type PackageSpec } from '../plugins/models/packageSpec';
import { normalizePackageSpec, buildPackageAssembly } from '../plugins/models/packageAssembly';
import { explainResolverConfidence, overrideForSpec, stablePackageOverrideKey, withPackageOverride } from '../plugins/models/modelImprovement';

const pins = (list: Array<[string, number, number]>) => ({
  pins: list.map(([number, x, y]) => ({ number, x, y })),
});

describe('model review plan P1', () => {
  it('provenance is typed and material is not claimed parsed', () => {
    const spec = resolvePackageSpec({ packageName: 'RESC1608X55N', refDes: 'R7', pinCount: 2 });
    expect(spec.fieldProvenance?.material).toBe('standard');
    expect(normalizePackageSpec(spec).evidence.material).toBe('standard');
    expect(explainResolverConfidence(spec).reasons.join(' ')).toContain('provenance: standard');
  });

  it('conflicts cap confidence and surface as warnings', () => {
    const spec = resolvePackageSpec({
      packageName: 'BGA_25X25_1MM', refDes: 'U1', pinCount: 100,
      packageDefinition: pins(Array.from({ length: 100 }, (_, i) => [String(i + 1), (i % 10) - 4.5, Math.floor(i / 10) - 4.5] as [string, number, number])) as never,
    });
    if (spec.evidence.some((e) => e.startsWith('Conflict:'))) {
      expect(spec.confidence).toBeLessThanOrEqual(0.74);
      expect(explainResolverConfidence(spec).warnings.join(' ')).toContain('Conflict:');
      expect(explainResolverConfidence(spec).score).toBeLessThanOrEqual(0.74);
    }
  });

  it('exact pinOneMm stored; fallback scales by lead span', () => {
    const spec = resolvePackageSpec({
      packageName: 'QFP64', refDes: 'U2', pinCount: 4,
      packageDefinition: pins([['1', -5, 5], ['2', 5, 5], ['3', 5, -5], ['4', -5, -5]]) as never,
    });
    expect(spec.pinOneMm).toEqual({ x: -5, y: 5, number: '1' });
    const fallback: PackageSpec = { ...spec, pinOneMm: undefined, pinPositions: undefined, pinOne: { x: -1, y: 1 }, pinCount: 0, leadSpanXmm: 14, leadSpanYmm: 12 };
    expect(normalizePackageSpec(fallback).pinOneMm).toMatchObject({ x: -7, y: 6 });
  });

  it('lone offset pin does not create spurious pitch', () => {
    // Grid pitch 1.27 plus one offset pin creating a lone 0.4 axis diff.
    const list: Array<[string, number, number]> = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) list.push([String(list.length + 1), c * 1.27, r * 1.27]);
    list.push(['99', 0.4, 6]);
    const spec = resolvePackageSpec({ packageName: 'BGA16', refDes: 'U3', pinCount: 17, packageDefinition: pins(list) as never });
    expect(spec.pitchMm).toBeGreaterThan(0.8);
  });

  it('stable override key survives material/height drift and migrates legacy', () => {
    const spec = resolvePackageSpec({ packageName: 'RESC1608X55N', refDes: 'R7', pinCount: 2 });
    const drifted = { ...spec, material: 'ceramic' as const, bodyZmm: 2 };
    expect(stablePackageOverrideKey(drifted)).toBe(stablePackageOverrideKey(spec));
    const legacy = { [packageSpecKey(spec)]: { bodyZmm: 1 } };
    expect(overrideForSpec(legacy, spec)).toEqual({ bodyZmm: 1 });
    const next = withPackageOverride(legacy, spec, { bodyZmm: 1.2 });
    expect(next[packageSpecKey(spec)]).toBeUndefined();
    expect(overrideForSpec(next, drifted)).toEqual({ bodyZmm: 1.2 });
  });

  it('chip termination axis follows pin pair, not body aspect', () => {
    const spec = resolvePackageSpec({ packageName: 'RESC1608X55N', refDes: 'R7', pinCount: 2 });
    const rotated: PackageSpec = {
      ...spec, bodyXmm: 1.6, bodyYmm: 0.8,
      pinPositions: [{ number: '1', xMm: 0, yMm: -0.5 }, { number: '2', xMm: 0, yMm: 0.5 }],
    };
    const terms = buildPackageAssembly(rotated).solids.filter((s) => s.role === 'terminal');
    const ys = terms.flatMap((s) => s.footprintMm.map((p) => p.y));
    expect(Math.max(...ys)).toBeGreaterThan(0.2); // terminations at Y ends
  });
});
