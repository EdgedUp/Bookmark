import { describe, expect, it } from 'vitest';
import {
  assemblyToStep,
  buildPackageAssembly,
  chamferPolygon,
  validatePackageAssembly,
} from '../plugins/models/packageAssembly';
import { validateStepText } from '../plugins/models/stepValidation';
import {
  VISUAL_REGRESSION_VIEWS,
  buildAlignmentPreview,
  buildModelCorpusFixtures,
  compareRgbaFrames,
  explainResolverConfidence,
  loadPackageOverrides,
  overrideForSpec,
  planModelInstancing,
  sanitizePackageOverrides,
  savePackageOverrides,
  withPackageOverride,
} from '../plugins/models/modelImprovement';
import {
  TriangleBvh,
  TriangleBvhCache,
  triangleTriangleDistanceMm,
  type TriangleMm,
} from '../plugins/models/meshBvh';
import { evaluateAccessoryFit } from '../plugins/models/accessoryFit';
import type { UserAccessory } from '../plugins/models/userAccessories';

const tri = (z: number): TriangleMm => ({ a: [0, 0, z], b: [2, 0, z], c: [0, 2, z] });

describe('model corpus fixtures', () => {
  it('covers vendor variants with expected templates and valid assemblies', () => {
    const fixtures = buildModelCorpusFixtures();
    expect(new Set(fixtures.map((f) => f.vendor))).toEqual(
      new Set(['xpedition', 'kicad', 'altium', 'generic']),
    );
    for (const fixture of fixtures) {
      const assembly = buildPackageAssembly(fixture.spec);
      expect(assembly.normalized.templateId, fixture.id).toBe(fixture.expectTemplate);
      expect(assembly.normalized.pins, fixture.id).toHaveLength(fixture.expectPinCount);
      expect(validatePackageAssembly(assembly), fixture.id).toEqual([]);
    }
  });

  it('STEP exports validate structurally for every corpus fixture', () => {
    for (const fixture of buildModelCorpusFixtures()) {
      const assembly = buildPackageAssembly(fixture.spec);
      for (const schema of ['AP214', 'AP242'] as const) {
        const report = validateStepText(assemblyToStep(assembly, schema));
        expect(report.problems, `${fixture.id} ${schema}`).toEqual([]);
        expect(report.solidNames, fixture.id).toHaveLength(assembly.solids.length);
        expect(report.styledItemCount, fixture.id).toBeGreaterThan(0);
      }
    }
  });

  it('courtyard outline is rejected while package outline is trusted', () => {
    const fixtures = buildModelCorpusFixtures();
    const courtyard = fixtures.find((f) => f.id === 'altium-qfp64-courtyard')!;
    const trusted = fixtures.find((f) => f.id === 'xpedition-cga-depop-thermal')!;
    expect(buildPackageAssembly(courtyard.spec).normalized.outlineUsedForBody).toBe(false);
    expect(buildPackageAssembly(trusted.spec).normalized.outlineUsedForBody).toBe(true);
  });
});

describe('assembly fidelity', () => {
  it('chamfers body corners, steps the lid, and marks pin-1', () => {
    const fixture = buildModelCorpusFixtures().find((f) => f.id === 'xpedition-ceramic-flatpack')!;
    const assembly = buildPackageAssembly(fixture.spec);
    const body = assembly.solids.find((s) => s.role === 'body')!;
    expect(body.footprintMm.length).toBeGreaterThan(4);
    expect(assembly.solids.some((s) => s.role === 'lid-step')).toBe(true);
    expect(assembly.solids.some((s) => s.role === 'marking')).toBe(true);
    expect(assembly.normalized.fidelity.lidProfile).toBe('stepped');
    expect(assembly.manifest.fidelity).toMatchObject({ pinOneMarking: true });
  });

  it('chamferPolygon bounds cuts by edge length', () => {
    const square = [
      { x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 },
    ];
    expect(chamferPolygon(square, 0)).toHaveLength(4);
    expect(chamferPolygon(square, 0.25)).toHaveLength(8);
    expect(chamferPolygon(square, 10)).toHaveLength(8);
  });

  it('override changes template, material, height, and marking', () => {
    const fixture = buildModelCorpusFixtures().find((f) => f.id === 'kicad-bga256')!;
    const assembly = buildPackageAssembly(fixture.spec, {
      templateId: 'lga-lands', material: 'ceramic', bodyZmm: 2.5, chamferMm: 0, pinOneMarking: false,
    });
    expect(assembly.normalized.templateId).toBe('lga-lands');
    expect(assembly.normalized.terminalKind).toBe('land');
    expect(assembly.normalized.bodyMm.z).toBe(2.5);
    expect(assembly.solids.some((s) => s.role === 'marking')).toBe(false);
    expect(assembly.solids.find((s) => s.role === 'body')!.material.name).toBe('ceramic-body');
  });

  it('fidelity solids stay inside declared height and template override drives geometry', () => {
    for (const fixture of buildModelCorpusFixtures()) {
      const assembly = buildPackageAssembly(fixture.spec);
      expect(assembly.bboxMm.maxZ, fixture.id).toBeLessThanOrEqual(fixture.spec.bodyZmm + 0.12 + 1e-9);
    }
    const bga = buildModelCorpusFixtures().find((f) => f.id === 'kicad-bga256')!;
    const asFlatpack = buildPackageAssembly(bga.spec, { templateId: 'ceramic-flatpack' });
    expect(asFlatpack.solids.some((s) => s.role === 'seal-ring')).toBe(true);
    expect(asFlatpack.solids.some((s) => s.role === 'lid-step')).toBe(true);
    expect(asFlatpack.normalized.fidelity.lidProfile).toBe('stepped');
    expect(asFlatpack.bboxMm.maxZ).toBeLessThanOrEqual(bga.spec.bodyZmm + 0.12 + 1e-9);
    const cga = buildModelCorpusFixtures()[0];
    const asBga = buildPackageAssembly(cga.spec, { templateId: 'bga-balls' });
    // No 2.2 mm column lift under a ball template.
    expect(asBga.solids.find((s) => s.role === 'body')!.zBottomMm).toBeLessThan(0.5);
    expect(asBga.bboxMm.maxZ).toBeLessThanOrEqual(cga.spec.bodyZmm + 1e-9);
  });

  it('chamferPolygon preserves concave notches', () => {
    const ell = [
      { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 },
      { x: 2, y: 2 }, { x: 2, y: 4 }, { x: 0, y: 4 },
    ];
    const chamfered = chamferPolygon(ell, 0.4);
    expect(chamfered).toContainEqual({ x: 2, y: 2 });
    expect(chamfered.length).toBe(11);
  });
});

describe('resolver confidence and overrides', () => {
  it('explains reasons, warnings, and fallback', () => {
    const [cga, , , , , generic] = buildModelCorpusFixtures();
    const good = explainResolverConfidence(cga.spec);
    expect(good.label).toBe('high');
    expect(good.reasons.join(' ')).toMatch(/IPC pin coordinates/);
    const weak = explainResolverConfidence(generic.spec);
    expect(weak.warnings.join(' ')).toMatch(/Generic fallback/);
    expect(weak.fallback).toMatch(/vault\/KiCad/);
  });

  it('sanitizes and persists per-package overrides', () => {
    expect(sanitizePackageOverrides({
      good: { templateId: 'qfp', bodyZmm: 2, evil: '<script>' },
      bad: { templateId: 'nope', bodyZmm: -1 },
      nope: 'x',
    })).toEqual({ good: { templateId: 'qfp', bodyZmm: 2 } });

    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    const spec = buildModelCorpusFixtures()[0].spec;
    const saved = withPackageOverride({}, spec, { material: 'plastic', chamferMm: 0.1 });
    expect(savePackageOverrides(saved, storage)).toBe(true);
    expect(overrideForSpec(loadPackageOverrides(storage), spec)).toEqual({
      material: 'plastic', chamferMm: 0.1,
    });
    expect(withPackageOverride(saved, spec, null)).toEqual({});
  });
});

describe('alignment preview', () => {
  it('rotates and mirrors pin-1 exactly', () => {
    const spec = buildModelCorpusFixtures().find((f) => f.id === 'kicad-lga16-mirrored')!.spec;
    const plain = buildAlignmentPreview(spec);
    expect(plain.pinOneMm).toEqual({ x: 1.5, y: 1.5 });
    const rotated = buildAlignmentPreview(spec, { rotationDeg: 90 });
    expect(rotated.pinOneMm!.x).toBeCloseTo(-1.5);
    expect(rotated.pinOneMm!.y).toBeCloseTo(1.5);
    const mirrored = buildAlignmentPreview(spec, { mirrored: true });
    expect(mirrored.pinOneMm).toEqual({ x: -1.5, y: 1.5 });
    expect(mirrored.pinsMm).toHaveLength(16);
  });
});

describe('exact mesh-to-mesh BVH', () => {
  it('measures triangle distance and intersection', () => {
    expect(triangleTriangleDistanceMm(tri(0), tri(3))).toBeCloseTo(3);
    expect(triangleTriangleDistanceMm(tri(0), tri(0))).toBe(0);
    const crossing: TriangleMm = { a: [0.5, 0.5, -1], b: [0.5, 0.5, 1], c: [1.5, 0.5, 0] };
    expect(triangleTriangleDistanceMm(tri(0), crossing)).toBe(0);
  });

  it('BVH-to-BVH prunes and cache is bounded LRU', () => {
    const a = new TriangleBvh([tri(0)]);
    const b = new TriangleBvh([tri(2.5), tri(9)]);
    expect(a.distanceToBvhMm(b)).toBeCloseTo(2.5);
    expect(a.bounds).toMatchObject({ min: [0, 0, 0], max: [2, 2, 0] });

    const cache = new TriangleBvhCache(2, 1024 * 1024);
    const first = cache.getOrBuild('a', [tri(0)]);
    // Same key + same content (new array) hits; same key + different
    // geometry must rebuild, never resurrect another board's BVH.
    expect(cache.getOrBuild('a', [tri(0)])).toBe(first);
    const rebuilt = cache.getOrBuild('a', [tri(5)]);
    expect(rebuilt).not.toBe(first);
    expect(rebuilt.bounds?.min[2]).toBe(5);
    cache.getOrBuild('b', [tri(1)]);
    cache.getOrBuild('c', [tri(2)]);
    expect(cache.stats()).toMatchObject({ entries: 2, hits: 1, misses: 4 });
  });

  it('accessory fit uses exact component mesh when supplied', () => {
    const accessory: UserAccessory = {
      id: 'acc-1', boardSha256: 'a'.repeat(64), label: 'shield', modelId: 'm1', side: 'TOP',
      anchor: { kind: 'board', xMm: 50, yMm: 50, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
      scale: 1, visible: true, includeInBom: true,
      bom: { refDes: 'SP1', partNumber: 'SP-1', populate: 'YES', qty: 1 },
      createdAt: 1, updatedAt: 1,
    };
    const lookup = {
      boardThicknessMm: 1.6,
      findComponent: () => null,
      getComponentBox: () => null,
    };
    // Accessory mesh is 4.8 mm above the component mesh in board frame
    // (local y is up, board surface z=0.8). AABB overlap would flag a
    // collision; exact mesh distance must clear it.
    const report = evaluateAccessoryFit({
      accessory,
      lookup,
      localBounds: { min: [-1, 0, -1], max: [1, 5, 1] },
      localTriangles: [{ a: [0, 5, 0], b: [1, 5, 0], c: [0, 5, -1] }],
      components: [{
        id: 'u1', refDes: 'U1',
        box: { min: [49, 49, 0.8], max: [51, 51, 6], center: [50, 50, 3.4] },
        trianglesMm: [{ a: [50, 50, 1], b: [51, 50, 1], c: [50, 51, 1] }],
        meshKey: 'u1-test',
      }],
      outlines: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]],
    });
    expect(report.entries[0].exactMeshBoth).toBe(true);
    expect(report.entries[0].collision).toBe(false);
    expect(report.entries[0].clearance3dMm).toBeGreaterThan(3);
    expect(report.caveat).toMatch(/BVH-BVH/);
  });
});

describe('instancing / LOD / visual regression', () => {
  it('instances repeated packages and drops distant quality', () => {
    const fixtures = buildModelCorpusFixtures();
    const plan = planModelInstancing([
      { key: 'a', spec: fixtures[1].spec, count: 300 },
      { key: 'b', spec: fixtures[4].spec, count: 1 },
    ], { cameraDistanceMm: 2000, cacheBudgetBytes: 1024 });
    expect(plan.totalInstances).toBe(301);
    expect(plan.entries[0].instanced).toBe(true);
    expect(plan.entries[0].quality).toBe('performance');
    expect(plan.entries[1].quality).toBe('far');
    expect(plan.overBudget).toBe(true);
  });

  it('deterministic views and tolerance frame compare', () => {
    expect(VISUAL_REGRESSION_VIEWS.map((v) => v.id)).toEqual(['top', 'bottom', 'xray', 'accessory']);
    expect(new Set(VISUAL_REGRESSION_VIEWS.map((v) => v.seed)).size).toBe(4);
    const base = new Uint8ClampedArray(400).fill(100);
    const same = new Uint8ClampedArray(base);
    expect(compareRgbaFrames(base, same).pass).toBe(true);
    const noisy = new Uint8ClampedArray(base);
    noisy[0] = 130;
    expect(compareRgbaFrames(base, noisy, { maxChangedRatio: 0.02 }).pass).toBe(true);
    const changed = new Uint8ClampedArray(base).fill(200);
    const result = compareRgbaFrames(base, changed);
    expect(result.pass).toBe(false);
    expect(result.changedPixelRatio).toBe(1);
    expect(compareRgbaFrames(base, new Uint8ClampedArray(8)).pass).toBe(false);
    const transparent = new Uint8ClampedArray(base);
    for (let i = 3; i < transparent.length; i += 4) transparent[i] = 0;
    expect(compareRgbaFrames(base, transparent).pass).toBe(false);
    expect(planModelInstancing([
      { key: 'zero', spec: buildModelCorpusFixtures()[0].spec, count: 0 },
      { key: 'nan', spec: buildModelCorpusFixtures()[0].spec, count: Number.NaN },
    ]).totalInstances).toBe(0);
  });
});
