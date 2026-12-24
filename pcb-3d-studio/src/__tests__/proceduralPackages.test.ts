import { describe, expect, it } from 'vitest';
import {
  buildProceduralPackageGeometry,
  classifyPackage,
  createProceduralModelSource,
} from '../plugins/models/proceduralPackages';
import { resolvePackageSpec } from '../plugins/models/packageSpec';

function geometryStats(spec: ReturnType<typeof classifyPackage>) {
  const geo = buildProceduralPackageGeometry(spec);
  let vertices = 0;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const part of geo.parts) {
    const pos = part.geometry.getAttribute('position');
    vertices += pos.count;
    part.geometry.computeBoundingBox();
    const box = part.geometry.boundingBox!;
    min.x = Math.min(min.x, box.min.x); min.y = Math.min(min.y, box.min.y); min.z = Math.min(min.z, box.min.z);
    max.x = Math.max(max.x, box.max.x); max.y = Math.max(max.y, box.max.y); max.z = Math.max(max.z, box.max.z);
    part.geometry.dispose();
    part.material.dispose();
  }
  return { parts: geo.parts.length, vertices, min, max };
}

describe('proceduralPackages', () => {
  it('classifies common IPC-2581 package families accurately', () => {
    expect(classifyPackage('R_0402_1005Metric', '10k', 'R1', 2).family).toBe('chip');
    expect(classifyPackage('C0603', '100nF', 'C1', 2).code).toBe('0603');
    expect(classifyPackage('SOIC-8_3.9x4.9mm', 'LM358', 'U1', 8).family).toBe('soic');
    expect(classifyPackage('LQFP-64_10x10mm', 'STM32', 'U2', 64).family).toBe('qfp');
    expect(classifyPackage('QFN-32-1EP', 'MCU', 'U3', 32).family).toBe('qfn');
    expect(classifyPackage('FBGA-256', 'DDR3', 'U4', 256).family).toBe('bga');
    expect(classifyPackage('SOT-223-3', 'LM1117', 'U5', 4).family).toBe('sot');
    expect(classifyPackage('DIP-8', 'OPAMP', 'U6', 8).family).toBe('dip');
    expect(classifyPackage('CP_Elec_6.3x5.4', '47uF', 'C10', 2).family).toBe('electrolytic');
    expect(classifyPackage('PinHeader_1x04', 'CONN', 'J1', 4).family).toBe('header');
  });

  it('builds valid non-empty Three.js geometry with normals resting at y >= 0', () => {
    const families = [
      classifyPackage('R0603', '10K', 'R1', 2),
      classifyPackage('SOIC-8', 'IC', 'U1', 8),
      classifyPackage('QFP-32', 'MCU', 'U2', 32),
      classifyPackage('QFN-16', 'IC', 'U3', 16),
      classifyPackage('BGA-16', 'SOC', 'U4', 16),
      classifyPackage('SOT-223', 'LDO', 'U5', 4),
      classifyPackage('ELEC_6', '47uF', 'C1', 2),
    ];
    for (const spec of families) {
      const geo = buildProceduralPackageGeometry(spec);
      expect(geo.parts.length).toBeGreaterThanOrEqual(1);
      for (const part of geo.parts) {
        const pos = part.geometry.getAttribute('position');
        const norm = part.geometry.getAttribute('normal');
        expect(pos.count).toBeGreaterThan(0);
        expect(norm.count).toBe(pos.count);
        part.geometry.computeBoundingBox();
        expect(part.geometry.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.0005);
        part.geometry.dispose();
        part.material.dispose();
      }
    }
  });

  it('preserves exact CAPC body and termination dimensions', () => {
    const spec = classifyPackage('CAPC185X100X137L40M', '1uF', 'C42', 2);
    const stats = geometryStats(spec);
    expect(stats.parts).toBeGreaterThanOrEqual(2);
    expect((stats.max.x - stats.min.x) * 1000).toBeCloseTo(1.85, 1);
    expect((stats.max.z - stats.min.z) * 1000).toBeCloseTo(1.0, 1);
    expect(stats.max.y * 1000).toBeGreaterThan(1.3);
    expect(stats.max.y * 1000).toBeLessThan(1.5);
  });

  it('builds layered ceramic CQFP geometry at full lead span', () => {
    const spec = classifyPackage('CQFP64P50_1200X1200X320L160X30', 'ASIC', 'U9', 64);
    const stats = geometryStats(spec);
    expect(spec.family).toBe('ceramic-qfp');
    expect(stats.parts).toBeGreaterThanOrEqual(3);
    expect((stats.max.x - stats.min.x) * 1000).toBeCloseTo(12, 0);
    expect(stats.max.y * 1000).toBeCloseTo(3.2, 0);
  });

  it('does not cap QFP, BGA, or header pin geometry', () => {
    const qfp64 = geometryStats(classifyPackage('LQFP-64_10x10mm_P0.5mm', 'MCU', 'U1', 64));
    const qfp256 = geometryStats(classifyPackage('LQFP-256_28x28mm_P0.4mm', 'ASIC', 'U2', 256));
    expect(qfp256.vertices).toBeGreaterThan(qfp64.vertices * 1.8);

    const bga100 = geometryStats(classifyPackage('BGA-100_7x7mm_P0.5mm', 'SOC', 'U3', 100));
    const bga256 = geometryStats(classifyPackage('BGA-256_17x17mm_P1mm', 'SOC', 'U4', 256));
    expect(bga256.vertices).toBeGreaterThan(bga100.vertices * 1.8);

    const header8 = geometryStats(classifyPackage('PinHeader_1x08', 'CONN', 'J1', 8));
    const header40 = geometryStats(classifyPackage('PinHeader_2x20', 'CONN', 'J2', 40));
    expect(header40.vertices).toBeGreaterThan(header8.vertices * 1.5);
  });

  it('uses actual depopulated pin positions', () => {
    const full = resolvePackageSpec({ packageName: 'BGA-16_5x5mm_P1mm', refDes: 'U5', pinCount: 16 });
    const depopulated = {
      ...full,
      pinCount: 3,
      pinPositions: [
        { pin: 'A1', xMm: -1.5, yMm: 1.5 },
        { pin: 'A4', xMm: 1.5, yMm: 1.5 },
        { pin: 'D1', xMm: -1.5, yMm: -1.5 },
      ],
    };
    expect(geometryStats(depopulated).vertices).toBeLessThan(geometryStats(full).vertices);
  });

  it('renders flatpack toes at IPC pads without unformed lead overhang', () => {
    const pins = [];
    let number = 1;
    for (const x of [-5.08, 5.08]) {
      for (let i = 0; i < 7; i++) {
        pins.push({ number: String(number++), x, y: (i - 3) * 1.27, widthMm: 1.6, heightMm: 0.5 });
      }
    }
    const spec = resolvePackageSpec({
      packageName: 'fp14_hyw__space_c',
      partName: '5962F07A0701VXC',
      refDes: 'U1',
      pinCount: 14,
      packageDefinition: {
        name: 'fp14_hyw__space_c',
        assemblyBoundsMm: { minX: -3.3, minY: -4.955, maxX: 3.3, maxY: 4.955 },
        pins,
      },
    });
    const stats = geometryStats(spec);
    const spanMm = (stats.max.x - stats.min.x) * 1000;
    expect(spanMm).toBeCloseTo(11.76, 1);
    expect(spanMm).toBeLessThan(spec.bodyXmm + (spec.unformedLeadLengthMm ?? 0) * 2 - 4);
    expect(stats.parts).toBeGreaterThanOrEqual(3);
  });

  it('renders hi-rel LGA as column-attached CCGA and suppresses test-point models', async () => {
    const lga = classifyPackage('LGA255-127P16X16_21', '5962F07A0101VUC', 'U17', 255);
    const lgaStats = geometryStats(lga);
    expect(lga.family).toBe('cga');
    expect(lga.leadForm).toBe('column');
    expect((lgaStats.max.x - lgaStats.min.x) * 1000).toBeCloseTo(21, 0);
    expect((lgaStats.max.z - lgaStats.min.z) * 1000).toBeCloseTo(21, 0);
    expect(lgaStats.max.y * 1000).toBeCloseTo(3.8, 1);
    expect(lgaStats.min.y * 1000).toBeCloseTo(0, 2);

    const tp = classifyPackage('tp1_0bfa5_tp_rnd_028', 'TP-RND-028', 'TP1144', 1);
    expect(tp.family).toBe('testpoint');
    expect(buildProceduralPackageGeometry(tp).parts).toHaveLength(0);
    const outcomes: string[] = [];
    const source = createProceduralModelSource(
      new Map([['tp1', { pinCount: 1, spec: tp }]]),
      { onResolve: (_component, spec) => outcomes.push(spec.family) },
    );
    await expect(source.resolve({
      id: 'tp1', refDes: 'TP1144', part: 'TP-RND-028',
      package: 'tp1_0bfa5_tp_rnd_028', side: 'top', mount: 'smd', attributes: {},
    }, {} as never, new AbortController().signal)).resolves.toBeNull();
    expect(outcomes).toEqual(['testpoint']);
  });

  it('renders square-MELF with flat sides by default', () => {
    const spec = classifyPackage('DO-213AA', '1N4148', 'D1', 2);
    expect(spec.subtype).toBe('square-melf');
    const stats = geometryStats(spec);
    expect((stats.max.x - stats.min.x) * 1000).toBeCloseTo(3.5, 1);
    expect((stats.max.z - stats.min.z) * 1000).toBeCloseTo(1.6, 1);
    expect(stats.max.y * 1000).toBeCloseTo(1.6, 1);
    expect(stats.parts).toBeGreaterThanOrEqual(3);
  });

  it('keeps chip terminations as thin wraps rather than solid end blocks', () => {
    const spec = classifyPackage('CAPC185X100X137L40M', '1uF', 'C42', 2);
    const geo = buildProceduralPackageGeometry(spec);
    const metal = geo.parts[1];
    metal.geometry.computeBoundingBox();
    const metalBox = metal.geometry.boundingBox!;
    // Overall metal extent reaches the body ends, but the part count shows
    // shell pieces (end/top/bottom/side/fillet) instead of two solid caps.
    expect((metalBox.max.x - metalBox.min.x) * 1000).toBeGreaterThan(1.7);
    expect(metal.geometry.getAttribute('position').count).toBeGreaterThan(100);
    for (const part of geo.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
  });
});
