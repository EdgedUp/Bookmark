import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import { resolvePackageSpecsTwoPass } from '../plugins/models/footprintSignature';
import {
  buildPackageAssembly,
  validatePackageAssembly,
  type PackageAssembly,
} from '../plugins/models/packageAssembly';
import { assemblyToStep } from '../plugins/models/packageStep';
import { validateStepText } from '../plugins/models/stepValidation';
import { buildProceduralPackageGeometry } from '../plugins/models/proceduralPackages';
import {
  buildAlignmentPreview,
  explainResolverConfidence,
  VISUAL_REGRESSION_VIEWS,
} from '../plugins/models/modelImprovement';
import { matchKicadAlias } from '../plugins/models/kicadAliasSource';
import type { PackageSpec } from '../plugins/models/packageSpec';

/**
 * Real-board 3D validation against the bundled testcase10-RevC-Full.xml
 * (INCH units, 56 placements, 5 package definitions). This is the closest
 * available stand-in for Timothy's board: production parser -> two-pass
 * spec resolution -> procedural geometry + assembly/STEP, checked for
 * pin-1/body/leads/colors agreement. It does NOT prove external CAD
 * kernel acceptance or KiCad/vault model display.
 */

interface Group {
  packageName: string;
  partName: string;
  refDes: string[];
  sides: string[];
  rotations: number[];
  spec: PackageSpec;
  assembly: PackageAssembly;
}

let geometry: IpcBoardGeometry;
let groups: Group[];
const byPackage = (name: string) => groups.find((g) => g.packageName === name)!;

function proceduralStats(spec: PackageSpec) {
  const geo = buildProceduralPackageGeometry(spec, 'high');
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const colors: string[] = [];
  for (const part of geo.parts) {
    part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox!;
    min.x = Math.min(min.x, box.min.x); max.x = Math.max(max.x, box.max.x);
    min.y = Math.min(min.y, box.min.y); max.y = Math.max(max.y, box.max.y);
    min.z = Math.min(min.z, box.min.z); max.z = Math.max(max.z, box.max.z);
    const material = part.material as { color?: { getHexString(): string }; dispose(): void };
    if (material.color) colors.push(`#${material.color.getHexString()}`);
    part.geometry.dispose();
    material.dispose();
  }
  return {
    parts: geo.parts.length,
    sizeMm: {
      x: (max.x - min.x) * 1000,
      y: (max.z - min.z) * 1000,
      z: (max.y - min.y) * 1000,
    },
    colors,
    topMm: max.y * 1000,
    bottomMm: min.y * 1000,
  };
}

beforeAll(() => {
  const xml = readFileSync(
    path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
    'utf8',
  );
  geometry = parseIpc2581Geometry(xml);
  const packagesByName = new Map(geometry.packages.map((p) => [p.name, p]));
  const padsByRef = new Map<string, typeof geometry.pads>();
  for (const pad of geometry.pads) {
    if (!pad.componentRef) continue;
    padsByRef.set(pad.componentRef, [...(padsByRef.get(pad.componentRef) ?? []), pad]);
  }
  const inputs = geometry.components.map((component) => ({
    packageName: component.packageRef,
    partName: component.part,
    refDes: component.refDes,
    pinCount: packagesByName.get(component.packageRef)?.pins.length ||
      padsByRef.get(component.refDes)?.length || 0,
    packageDefinition: packagesByName.get(component.packageRef) ?? null,
    componentHeightMm: component.heightMm,
    placement: component,
    pads: padsByRef.get(component.refDes) ?? [],
  }));
  const { specs } = resolvePackageSpecsTwoPass(inputs);
  const grouped = new Map<string, Group>();
  geometry.components.forEach((component, i) => {
    const spec = specs[i];
    let group = grouped.get(component.packageRef);
    if (!group) {
      group = {
        packageName: component.packageRef,
        partName: component.part,
        refDes: [],
        sides: [],
        rotations: [],
        spec,
        assembly: buildPackageAssembly(spec),
      };
      grouped.set(component.packageRef, group);
    }
    group.refDes.push(component.refDes);
    group.sides.push(component.side);
    group.rotations.push(component.rotationDeg);
  });
  groups = [...grouped.values()];
}, 120000);

describe('testcase10 real-board model validation', () => {
  it('parses the INCH sample into 56 placements / 5 package definitions', () => {
    expect(geometry.unit).toBe('INCH');
    expect(geometry.components).toHaveLength(56);
    expect(geometry.packages).toHaveLength(5);
    expect(groups.map((g) => [g.packageName, g.refDes.length]).sort()).toEqual([
      ['BGA_25X25_1MM', 1],
      ['BGA_484', 2],
      ['PCIE_CONN', 1],
      ['SMC0402', 49],
      ['SMC0805', 3],
    ]);
    // Bottom-side and rotated placements are present in the fixture.
    expect(byPackage('SMC0402').sides).toContain('BOTTOM');
    expect(byPackage('SMC0402').rotations).toContain(90);
    expect(byPackage('BGA_25X25_1MM').rotations).toEqual([270]);
  });

  it('every group: exact IPC pins, sane body, valid assembly + STEP, procedural agreement', () => {
    for (const group of groups) {
      const { spec, assembly } = group;
      const definition = geometry.packages.find((p) => p.name === group.packageName)!;
      expect(spec.pinPositions, group.packageName).toHaveLength(definition.pins.length);
      expect(spec.pinCount, group.packageName).toBe(definition.pins.length);
      expect(assembly.normalized.pins, group.packageName).toHaveLength(definition.pins.length);
      expect(assembly.manifest.terminalPins, group.packageName).toBe(definition.pins.length);
      expect(spec.bodyXmm, group.packageName).toBeGreaterThan(0);
      expect(spec.bodyYmm, group.packageName).toBeGreaterThan(0);
      expect(spec.bodyZmm, group.packageName).toBeGreaterThan(0);
      expect(validatePackageAssembly(assembly), group.packageName).toEqual([]);
      // Total seated height is never inflated by fidelity solids.
      expect(assembly.bboxMm.maxZ, group.packageName).toBeLessThanOrEqual(spec.bodyZmm + 1e-9);
      // Pin-1 mm is the exact pin-1/A1 coordinate, never normalized-as-mm.
      const pin1 = spec.pinPositions!.find((p) => p.number === '1' || p.number === 'A1')!;
      expect(assembly.normalized.pinOneMm, group.packageName).toMatchObject({
        x: pin1.xMm, y: pin1.yMm, number: pin1.number,
      });
      expect(spec.pinOne, group.packageName).toBeDefined();
      expect(Math.abs(spec.pinOne!.x), group.packageName).toBeLessThanOrEqual(1);
      expect(Math.abs(spec.pinOne!.y), group.packageName).toBeLessThanOrEqual(1);
      for (const schema of ['AP214', 'AP242'] as const) {
        const report = validateStepText(assemblyToStep(assembly, schema));
        expect(report.problems, `${group.packageName} ${schema}`).toEqual([]);
        expect(report.solidNames, group.packageName).toHaveLength(assembly.solids.length);
        expect(report.styledItemCount, group.packageName).toBe(assembly.solids.length);
        expect(report.colorNames.length, group.packageName).toBeGreaterThanOrEqual(2);
        expect(report.metadata.pinOneMm, group.packageName)
          .toContain(`${pin1.xMm.toFixed(4)},${pin1.yMm.toFixed(4)}`);
      }
      const procedural = proceduralStats(spec);
      expect(procedural.parts, group.packageName).toBeGreaterThan(0);
      // Procedural and assembly extents agree within lead/ball allowances.
      expect(Math.abs(procedural.sizeMm.x - (assembly.bboxMm.maxX - assembly.bboxMm.minX)),
        group.packageName).toBeLessThan(1.6);
      expect(Math.abs(procedural.sizeMm.y - (assembly.bboxMm.maxY - assembly.bboxMm.minY)),
        group.packageName).toBeLessThan(1.6);
      // Through-hole header tails may extend below the board; the top must
      // still respect the declared seated height.
      expect(procedural.topMm, group.packageName).toBeLessThanOrEqual(spec.bodyZmm + 0.35);
      expect(procedural.colors.length, group.packageName).toBeGreaterThan(0);
    }
  });

  it('BGA_25X25_1MM decodes as 25×25 mm body / 1 mm pitch / 576 balls, not BGA25', () => {
    const { spec, assembly } = byPackage('BGA_25X25_1MM');
    expect(spec.family).toBe('bga');
    expect(spec.code).toBe('BGA576');
    expect(spec.bodyXmm).toBeCloseTo(25, 2);
    expect(spec.bodyYmm).toBeCloseTo(25, 2);
    expect(spec.pitchMm).toBeCloseTo(1, 3);
    expect(spec.rows).toBe(24);
    expect(spec.cols).toBe(24);
    expect(assembly.normalized.pinOneMm!.x).toBeCloseTo(-11.5, 2);
    expect(assembly.normalized.pinOneMm!.y).toBeCloseTo(11.5, 2);
    expect(assembly.normalized.outlineProvenance.verdict).toBe('body');
    expect(spec.evidence.join(' ')).not.toMatch(/Name pin count 25/);
  });

  it('BGA_484 uses the 23 mm assembly outline and 1 mm geometry pitch', () => {
    const { spec, assembly } = byPackage('BGA_484');
    expect(spec.code).toBe('BGA484');
    expect(spec.bodyXmm).toBeCloseTo(23, 2);
    expect(spec.pitchMm).toBeCloseTo(1, 3);
    expect(assembly.normalized.pinOneMm!.x).toBeCloseTo(-10.5, 2);
    expect(assembly.normalized.pinOneMm!.y).toBeCloseTo(10.5, 2);
  });

  it('chip bodies keep EIA dims (assembly courtyard rejected), silver terminations, MLCC tan', () => {
    const c0805 = byPackage('SMC0805');
    expect(c0805.spec.bodyXmm).toBeCloseTo(2.0, 2);
    expect(c0805.spec.bodyYmm).toBeCloseTo(1.25, 2);
    expect(c0805.assembly.normalized.outlineProvenance.verdict)
      .toBe('rejected-courtyard-or-mismatch');
    expect(c0805.assembly.solids.find((s) => s.role === 'body')!.material.name)
      .toBe('mlcc-ceramic-body');
    expect(c0805.assembly.solids.filter((s) => s.role === 'terminal')
      .every((s) => s.material.name === 'solder-terminal')).toBe(true);
    // Pad spacing (2.286 mm) must not replace the package pitch.
    expect(c0805.spec.pitchMm).toBeLessThan(2);

    const c0402 = byPackage('SMC0402');
    // Pins run along Y, so the EIA body is rotated to the pin axis.
    expect(c0402.spec.bodyXmm).toBeCloseTo(0.5, 2);
    expect(c0402.spec.bodyYmm).toBeCloseTo(1.0, 2);
    expect(c0402.assembly.normalized.pinOneMm!.y).toBeCloseTo(0.4445, 3);
    const explanation = explainResolverConfidence(c0402.spec);
    expect(explanation.warnings.join(' ')).not.toMatch(/Height inferred/);
  });

  it('PCIe connector: staggered 1 mm pitch, exact A1, height inside declared total', () => {
    const { spec, assembly } = byPackage('PCIE_CONN');
    expect(spec.family).toBe('header');
    expect(spec.bodyXmm).toBeCloseTo(55.25, 2);
    expect(spec.bodyYmm).toBeCloseTo(8, 2);
    expect(spec.pitchMm).toBeCloseTo(1, 3);
    expect(assembly.normalized.pinOneMm!.number).toBe('A1');
    expect(assembly.normalized.pinOneMm!.x).toBeCloseTo(-25.9, 1);
    expect(assembly.bboxMm.maxZ).toBeLessThanOrEqual(spec.bodyZmm + 1e-9);
  });

  it('alignment preview rotates/mirrors exact pin-1; screenshot views are deterministic', () => {
    const { spec } = byPackage('BGA_25X25_1MM');
    const plain = buildAlignmentPreview(spec);
    expect(plain.pinOneMm!.x).toBeCloseTo(-11.5, 2);
    expect(plain.pinOneMm!.y).toBeCloseTo(11.5, 2);
    const rotated = buildAlignmentPreview(spec, { rotationDeg: 270 });
    expect(rotated.pinOneMm!.x).toBeCloseTo(11.5, 2);
    expect(rotated.pinOneMm!.y).toBeCloseTo(11.5, 2);
    const mirrored = buildAlignmentPreview(spec, { mirrored: true });
    expect(mirrored.pinOneMm!.x).toBeCloseTo(11.5, 2);
    expect(mirrored.pinOneMm!.y).toBeCloseTo(11.5, 2);
    expect(VISUAL_REGRESSION_VIEWS.map((v) => v.seed)).toEqual([
      'testcase10-top', 'testcase10-bottom', 'testcase10-xray', 'accessory-fit',
    ]);
  });

  it('KiCad alias matching is honest per group (match or explicit rejection)', () => {
    for (const group of groups) {
      const match = matchKicadAlias(group.spec, {
        refDes: group.refDes[0],
        package: group.packageName,
        part: group.partName,
      });
      if (match.candidate) {
        expect(match.candidate.pinCount, group.packageName).toBe(group.spec.pinCount);
        expect(match.reason, group.packageName).toMatch(/KiCad (equivalent|close equivalent)/);
      } else {
        expect(match.reason, group.packageName).toMatch(/KiCad alias rejected/);
      }
    }
    // Standard EIA chips must find a KiCad equivalent after the body fix.
    for (const name of ['SMC0805', 'SMC0402']) {
      const group = byPackage(name);
      const match = matchKicadAlias(group.spec, {
        refDes: group.refDes[0], package: name, part: group.partName,
      });
      expect(match.candidate, `${name}: ${match.reason}`).not.toBeNull();
    }
  });
});
