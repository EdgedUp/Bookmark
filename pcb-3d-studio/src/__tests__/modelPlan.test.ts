import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import {
  assemblyToStep,
  buildPackageAssembly,
  validatePackageAssembly,
} from '../plugins/models/packageAssembly';
import { validateStepText } from '../plugins/models/stepValidation';
import { TriangleBvh, triangleBoxDistanceMm, type TriangleMm } from '../plugins/models/meshBvh';
import { evaluateAccessoryFit } from '../plugins/models/accessoryFit';
import type { AnchorLookup, UserAccessory } from '../plugins/models/userAccessories';

function specFor(packageName: string, pinCount: number, partName = '5962-TEST') {
  return resolvePackageSpec({ packageName, partName, refDes: 'U1', pinCount });
}

describe('P0/P1 STEP validation corpus (in-repo Part 21 parser)', () => {
  it.each([
    ['CCGA729', 729, 'cga-columns'],
    ['BGA256', 256, 'bga-balls'],
    ['CQFP100', 100, 'ceramic-qfp'],
    ['QFP64', 64, 'qfp'],
  ] as const)('%s exports structurally valid STEP with solids/colors/metadata', (name, pins, template) => {
    const assembly = buildPackageAssembly(specFor(name, pins));
    expect(validatePackageAssembly(assembly)).toEqual([]);
    for (const schema of ['AP214', 'AP242'] as const) {
      const report = validateStepText(assemblyToStep(assembly, schema));
      expect(report.problems).toEqual([]);
      expect(report.danglingRefs).toEqual([]);
      expect(report.solidNames).toHaveLength(assembly.solids.length);
      expect(report.solidNames).toContain('body');
      expect(report.colorNames.length).toBeGreaterThanOrEqual(2);
      expect(report.styledItemCount).toBe(assembly.solids.length);
      expect(report.metadata.templateId).toBe(template);
      expect(report.metadata.specHash).toBe(assembly.normalized.specHash);
      expect(report.metadata.outlineVerdict).toBeDefined();
      expect(report.metadata.pinOneMm).toBeDefined();
      // Point bbox covers the assembly bbox (placement origins may extend it).
      expect(report.pointBboxMm!.minX).toBeLessThanOrEqual(assembly.bboxMm.minX + 1e-6);
      expect(report.pointBboxMm!.maxX).toBeGreaterThanOrEqual(assembly.bboxMm.maxX - 1e-6);
      expect(report.pointBboxMm!.maxZ).toBeGreaterThanOrEqual(assembly.bboxMm.maxZ - 1e-6);
    }
  });

  it('columns are analytic cylinders, balls analytic spheres (not faceted)', () => {
    const cga = buildPackageAssembly(specFor('CCGA729', 729));
    const cgaReport = validateStepText(assemblyToStep(cga));
    // One cylinder per column plus the pin-1 marking cylinder.
    expect(cgaReport.cylindricalSurfaces).toBe(cga.normalized.pins.length + 1);
    expect(cgaReport.sphericalSurfaces).toBe(0);
    const bga = buildPackageAssembly(specFor('BGA256', 256));
    const bgaReport = validateStepText(assemblyToStep(bga));
    expect(bgaReport.sphericalSurfaces).toBe(bga.normalized.pins.length);
    expect(bga.solids.filter((s) => s.shape === 'sphere')).toHaveLength(bga.normalized.pins.length);
  });

  it('perimeter leads are formed foot/riser/shoulder solids', () => {
    const assembly = buildPackageAssembly(specFor('QFP64', 64));
    const segments = new Set(assembly.solids.map((s) => s.segment).filter(Boolean));
    expect(segments).toEqual(new Set(['foot', 'riser', 'shoulder']));
    expect(assembly.manifest.terminalPins).toBe(assembly.normalized.pins.length);
    expect(Number(assembly.manifest.formedLeadSegments)).toBeGreaterThan(0);
    const report = validateStepText(assemblyToStep(assembly));
    expect(report.problems).toEqual([]);
    expect(report.solidNames.some((n) => n.endsWith('-riser'))).toBe(true);
  });

  it('validator catches dangling refs and uncolored solids', () => {
    const step = assemblyToStep(buildPackageAssembly(specFor('QFP64', 64)));
    const broken = step.replace(/MANIFOLD_SOLID_BREP\('body',#\d+\)/, "MANIFOLD_SOLID_BREP('body',#999999)");
    const report = validateStepText(broken);
    expect(report.danglingRefs).toContain(999999);
    expect(report.problems.join(' ')).toMatch(/dangling/);
  });
});

describe('outline provenance, confidence, pin-1', () => {
  it('absent outline is reported honestly with rectangular body', () => {
    const normalized = buildPackageAssembly(specFor('QFP64', 64)).normalized;
    expect(normalized.outlineProvenance.verdict).toBe('absent');
    expect(normalized.outlineProvenance.confidence).toBe(0);
    expect(normalized.evidence.pins).toBe('generated');
  });

  it('courtyard-sized outline is rejected with provenance detail', () => {
    const spec = specFor('QFP64', 64);
    const half = Math.max(spec.bodyXmm, spec.bodyYmm);
    const withCourtyard = {
      ...spec,
      outlinePolygonMm: [
        { x: -half, y: -half }, { x: half, y: -half },
        { x: half, y: half }, { x: -half, y: half },
      ],
      outlineSource: 'package-outline' as const,
    };
    const normalized = buildPackageAssembly(withCourtyard).normalized;
    expect(normalized.outlineUsedForBody).toBe(false);
    expect(normalized.outlineProvenance.verdict).toBe('rejected-courtyard-or-mismatch');
    expect(normalized.outlineProvenance.confidence).toBeLessThan(0.5);
  });

  it('pin-1 is carried into normalized spec and STEP metadata', () => {
    // spec.pinOne is normalized (-1..1); pinOneMm must be the exact
    // generated pin-1 coordinate, not the normalized pair read as mm.
    const spec = { ...specFor('QFP64', 64), pinOne: { x: -1, y: 1 } };
    const assembly = buildPackageAssembly(spec);
    const pin1 = assembly.normalized.pins.find((p) => p.number === '1')!;
    expect(assembly.normalized.pinOneMm).toMatchObject({ x: pin1.xMm, y: pin1.yMm, number: '1' });
    expect(Math.abs(assembly.normalized.pinOneMm!.x)).toBeGreaterThan(1);
    const report = validateStepText(assemblyToStep(assembly));
    expect(report.metadata.pinOneMm).toContain(`${pin1.xMm.toFixed(4)},${pin1.yMm.toFixed(4)}`);
  });
});

describe('BVH exact mesh clearance', () => {
  const tri: TriangleMm = { a: [0, 0, 0], b: [10, 0, 0], c: [0, 10, 0] };

  it('triangle-box distance is exact for separated and intersecting cases', () => {
    expect(triangleBoxDistanceMm(tri, { min: [20, 0, -1], max: [22, 2, 1] })).toBeCloseTo(10, 6);
    expect(triangleBoxDistanceMm(tri, { min: [1, 1, -1], max: [2, 2, 1] })).toBe(0);
    expect(triangleBoxDistanceMm(tri, { min: [1, 1, 3], max: [2, 2, 4] })).toBeCloseTo(3, 6);
  });

  it('BVH prunes and agrees with brute force', () => {
    const tris: TriangleMm[] = [];
    for (let i = 0; i < 200; i++) {
      const x = (i % 20) * 5;
      const y = Math.floor(i / 20) * 5;
      tris.push({ a: [x, y, 0], b: [x + 2, y, 0], c: [x, y + 2, 0] });
    }
    const box = { min: [52, 22, 4] as [number, number, number], max: [54, 24, 6] as [number, number, number] };
    const brute = Math.min(...tris.map((t) => triangleBoxDistanceMm(t, box)));
    expect(new TriangleBvh(tris).distanceToBoxMm(box)).toBeCloseTo(brute, 9);
  });

  it('exact mesh fit clears an AABB false-positive collision', () => {
    const lookup: AnchorLookup = {
      boardThicknessMm: 1.6,
      findComponent: () => null,
      getComponentBox: () => null,
    };
    const accessory = {
      id: 'acc1', modelId: 'm1', label: 'Bracket', visible: true, locked: false,
      side: 'TOP', scale: 1, opacity: 1,
      anchor: { kind: 'board', xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
    } as unknown as UserAccessory;
    // L-shaped mesh: two thin legs; AABB spans 20x20 but centre is empty.
    const leg = (x0: number, y0: number): TriangleMm[] => [
      { a: [x0, 0, y0], b: [x0 + 2, 0, y0], c: [x0, 0, y0 + 20] },
      { a: [x0 + 2, 0, y0], b: [x0 + 2, 0, y0 + 20], c: [x0, 0, y0 + 20] },
    ];
    // Local frame: x=boardX, y=up, z=-boardY. Legs at board x -10..-8 and 8..10.
    const localTriangles = [...leg(-10, -10), ...leg(8, -10)];
    const component = {
      id: 'c1', refDes: 'U9',
      box: { min: [-2, -2, 0] as [number, number, number], max: [2, 2, 3] as [number, number, number], center: [0, 0, 1.5] as [number, number, number] },
    };
    const bounds = { min: [-10, 0, -10] as [number, number, number], max: [10, 2, 10] as [number, number, number] };
    const aabbOnly = evaluateAccessoryFit({
      accessory, lookup, localBounds: bounds, components: [component],
    });
    expect(aabbOnly.collisionCount).toBe(1);
    const exact = evaluateAccessoryFit({
      accessory, lookup, localBounds: bounds, localTriangles, components: [component],
    });
    expect(exact.exactMesh).toBe(true);
    expect(exact.collisionCount).toBe(0);
    expect(exact.minClearanceMm!).toBeGreaterThan(4);
    expect(exact.caveat).toMatch(/Exact accessory-mesh/);
  });
});

describe('depth occluders + diagnostics compare wiring', () => {
  const overlay = readFileSync(new URL('../plugins/models/UserAccessoriesOverlay.tsx', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../plugins/models/RuntimeModelsPanel.tsx', import.meta.url), 'utf8');

  it('overlay renders instanced depth-only occluders, off in xray', () => {
    expect(overlay).toContain('InstancedMesh');
    expect(overlay).toContain('colorWrite: false');
    expect(overlay).toContain('occluderBoxes');
    expect(overlay).toContain('xrayActive');
    expect(overlay).toContain('MAX_ACCESSORY_FIT_TRIANGLES');
  });

  it('diagnostics show model compare, outline verdict, and pin-1', () => {
    expect(panel).toContain('Model compare:');
    expect(panel).toContain('rejected (courtyard/mismatch)');
    expect(panel).toContain('pin-1');
  });
});
