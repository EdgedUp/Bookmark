import { describe, expect, it } from 'vitest';
import { componentMeshTriangles } from '../plugins/models/componentMesh';
import { resolvePackageSpec, classifyDimensionSource } from '../plugins/models/packageSpec';
import { applyPackageOverrideToSpec } from '../plugins/models/packageOverrides';

const box = { min: [10, 20, 1.6] as [number, number, number], max: [20, 30, 3.0] as [number, number, number], center: [15, 25, 2.3] as [number, number, number] };

describe('componentMeshTriangles', () => {
  it('anchors body mesh to measured component box', () => {
    const spec = resolvePackageSpec({ packageName: 'QFP-64', pinCount: 64 });
    const tris = componentMeshTriangles(spec, box, { rotationDeg: 0, side: 'TOP' });
    expect(tris.length).toBeGreaterThan(10);
    const xs = tris.flatMap((t) => [t.a[0], t.b[0], t.c[0]]);
    const zs = tris.flatMap((t) => [t.a[2], t.b[2], t.c[2]]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(15, 1);
    expect(Math.min(...zs)).toBeCloseTo(1.6, 2);
  });
  it('bottom side hangs from box top', () => {
    const spec = resolvePackageSpec({ packageName: 'QFP-64', pinCount: 64 });
    const tris = componentMeshTriangles(spec, box, { rotationDeg: 90, side: 'BOTTOM' });
    const zs = tris.flatMap((t) => [t.a[2], t.b[2], t.c[2]]);
    expect(Math.max(...zs)).toBeCloseTo(3.0, 2);
  });
});

describe('typed provenance + override to viewer spec', () => {
  it('classifies dimension sources once, typed', () => {
    expect(classifyDimensionSource('IPC geometry (assembly outline)')).toBe('ipc');
    expect(classifyDimensionSource('parsed-name')).toBe('parsed');
    expect(classifyDimensionSource('standard-table (EIA chip outline)')).toBe('standard');
    expect(classifyDimensionSource('extrapolated prior')).toBe('inferred');
    expect(classifyDimensionSource(undefined)).toBe('inferred');
    const spec = resolvePackageSpec({ packageName: 'HDR-2X5', pinCount: 10 });
    expect(spec.dimensionProvenance).toBeDefined();
    expect(typeof spec.explicitHeaderPitch).toBe('boolean');
  });
  it('material/height override applies to viewer spec with provenance', () => {
    const spec = resolvePackageSpec({ packageName: 'QFP-64', pinCount: 64 });
    const out = applyPackageOverrideToSpec(spec, { material: 'ceramic', bodyZmm: 2.5 });
    expect(out.material).toBe('ceramic');
    expect(out.bodyZmm).toBe(2.5);
    expect(out.fieldProvenance?.material).toBe('override');
    expect(out.fieldProvenance?.height).toBe('override');
    expect(applyPackageOverrideToSpec(spec, { chamferMm: 0.2 })).toBe(spec);
    expect(applyPackageOverrideToSpec(spec, undefined)).toBe(spec);
  });
});
