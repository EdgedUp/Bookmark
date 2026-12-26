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

  it('produces outward-pointing face normals on tapered IC bodies', () => {
    const spec = classifyPackage('QFP-32', 'MCU', 'U2', 32);
    const geo = buildProceduralPackageGeometry(spec);
    const body = geo.parts[0].geometry;
    body.computeBoundingBox();
    const box = body.boundingBox!;
    const cx = (box.min.x + box.max.x) / 2;
    const cy = (box.min.y + box.max.y) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const pos = body.getAttribute('position');
    const norm = body.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - cx;
      const dy = pos.getY(i) - cy;
      const dz = pos.getZ(i) - cz;
      const dot = dx * norm.getX(i) + dy * norm.getY(i) + dz * norm.getZ(i);
      expect(dot).toBeGreaterThan(0);
    }
    for (const part of geo.parts) {
      part.geometry.dispose();
      part.material.dispose();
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

  it('renders all 728 columns on LGA728 CCGA across high, balanced, and performance presets', () => {
    const spec = classifyPackage('LGA728CP127_27x27_3500x3500x218l84n', '58039037-006', 'U16', 728);
    expect(spec.family).toBe('cga');
    expect(spec.leadForm).toBe('column');
    expect(spec.pinCount).toBe(728);
    // Each column + solder fillet pair uses indexed CylinderGeometry(r, r, h, segs),
    // giving 2 * 12 * segs triangle indices per pin while sharing vertices.
    const cases: Array<['high' | 'balanced' | 'performance', number]> = [
      ['high', 7],
      ['balanced', 6],
      ['performance', 5],
    ];
    for (const [quality, segments] of cases) {
      const model = buildProceduralPackageGeometry(spec, quality);
      // Parts order: [body, lid, metal (columns + fillets), accent].
      const metalGeo = model.parts[2].geometry as import('three').BufferGeometry;
      const idx = metalGeo.getIndex();
      expect(idx).not.toBeNull();
      expect(idx!.count).toBe(728 * 2 * 12 * segments);
      expect(metalGeo.getAttribute('position').count).toBeLessThan(idx!.count);
      for (const part of model.parts) {
        (part.geometry as import('three').BufferGeometry).dispose();
        (part.material as { dispose?: () => void }).dispose?.();
      }
    }
  });

  it('renders square-MELF with flat sides by default', () => {
    const spec = classifyPackage('DO-213AA', '1N4148', 'D1', 2);
    expect(spec.subtype).toBe('square-melf');
    const stats = geometryStats(spec);
    expect((stats.max.x - stats.min.x) * 1000).toBeCloseTo(3.5, 1);
    expect((stats.max.z - stats.min.z) * 1000).toBeCloseTo(1.6, 1);
    expect(stats.max.y * 1000).toBeCloseTo(1.6, 1);
    expect(stats.parts).toBeGreaterThanOrEqual(3);

    const us = classifyPackage('DIOMELF4620M', 'JANTXV1N6324US', 'D12', 2);
    expect(us.family).toBe('chip');
    expect(us.passiveKind).toBe('melf');
    expect(us.subtype).toBe('square-melf');
    const model = buildProceduralPackageGeometry(us);
    expect(model.parts).toHaveLength(3); // [barrel, metal flanges, bands]
    const barrelGeo = model.parts[0].geometry as import('three').BufferGeometry;
    const flangeGeo = model.parts[1].geometry as import('three').BufferGeometry;
    barrelGeo.computeBoundingBox();
    flangeGeo.computeBoundingBox();
    const barrelBox = barrelGeo.boundingBox!;
    const flangeBox = flangeGeo.boundingBox!;
    // Flanges span full 4.6 x 2.0 x 2.0 mm resting on y=0.
    expect((flangeBox.max.x - flangeBox.min.x) * 1000).toBeCloseTo(4.6, 1);
    expect((flangeBox.max.y - flangeBox.min.y) * 1000).toBeCloseTo(2.0, 1);
    expect((flangeBox.max.z - flangeBox.min.z) * 1000).toBeCloseTo(2.0, 1);
    expect(flangeBox.min.y * 1000).toBeCloseTo(0, 2);
    // Cylindrical barrel sits clearly recessed inside the square flanges.
    expect((barrelBox.max.y - barrelBox.min.y) * 1000).toBeLessThan(1.7);
    for (const part of model.parts) {
      (part.geometry as import('three').BufferGeometry).dispose();
      (part.material as { dispose?: () => void }).dispose?.();
    }
  });

  it('keeps chip terminations as thin wraps rather than solid end blocks', () => {
    const spec = classifyPackage('CAPC185X100X137L40M', '1uF', 'C42', 2);
    const geo = buildProceduralPackageGeometry(spec);
    const metal = geo.parts[1];
    metal.geometry.computeBoundingBox();
    const metalBox = metal.geometry.boundingBox!;
    // Two solid end caps reaching the body ends (no hollow shells), indexed.
    expect((metalBox.max.x - metalBox.min.x) * 1000).toBeCloseTo(1.85, 1);
    expect(metal.geometry.getIndex()?.count ?? metal.geometry.getAttribute('position').count).toBe(72);
    for (const part of geo.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
  });
});

describe('MIL discrete and CWR geometry', () => {
  it('builds U8C ceramic-lid and UBC hermetic bodies with bottom pads', () => {
    const u8c = classifyPackage('TRXDFN3_795x541x269l200x206am', 'JANSR2N7503U8C', 'Q1', 3);
    expect(u8c.family).toBe('ceramic-discrete');
    const u8cStats = geometryStats(u8c);
    expect((u8cStats.max.x - u8cStats.min.x) * 1000).toBeCloseTo(7.95, 0);
    expect(u8cStats.max.y * 1000).toBeGreaterThan(2.6);
    expect(u8cStats.parts).toBeGreaterThanOrEqual(4);

    const ubc = classifyPackage('VENDOR_PKG', 'JANSR2N2222AUBC', 'Q2', 4);
    const ubcStats = geometryStats(ubc);
    expect((ubcStats.max.x - ubcStats.min.x) * 1000).toBeCloseTo(3.08, 0);
    expect(ubcStats.max.y * 1000).toBeGreaterThan(1.5);
  });

  it('builds narrow CWR19 tantalum with compliant terminations', () => {
    const spec = classifyPackage('CWR19_CASE_B', 'CWR19KH105KCCB', 'C9', 2);
    expect(spec.subtype).toBe('CWR19B');
    const stats = geometryStats(spec);
    expect((stats.max.x - stats.min.x) * 1000).toBeGreaterThan(3.7);
    expect((stats.max.z - stats.min.z) * 1000).toBeCloseTo(1.27, 0);
    expect(stats.parts).toBeGreaterThanOrEqual(3);
  });
});

describe('geometry sanity', () => {
  it('chip/tantalum/MELF/U8C geometry is finite, bounded, non-degenerate', () => {
    const cases: Array<[string, string, string, number]> = [
      ['RESC1106X84N', 'RM0402', 'R1', 2],
      ['CAPC185X100X137L40M', 'CDR01', 'C1', 2],
      ['CWR19_CASE_B', 'CWR19KH105KCCB', 'C9', 2],
      ['DO-213AA', '1N6642UB', 'D1', 2],
      ['TRXDFN3_795x541x269l200x206am', 'JANSR2N7503U8C', 'Q1', 3],
    ];
    for (const [pkg, part, ref, pins] of cases) {
      const spec = classifyPackage(pkg, part, ref, pins);
      const geo = buildProceduralPackageGeometry(spec);
      for (const partGeo of geo.parts) {
        const pos = partGeo.geometry.getAttribute('position');
        const norm = partGeo.geometry.getAttribute('normal');
        const idx = partGeo.geometry.getIndex();
        const triVertCount = idx ? idx.count : pos.count;
        expect(triVertCount % 3).toBe(0);
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getX(i))).toBe(true);
          const n = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
          expect(n).toBeGreaterThan(0.9);
          expect(n).toBeLessThan(1.1);
        }
        // No triangle spans more than the package diagonal.
        const diag = Math.hypot(spec.bodyXmm, spec.bodyYmm, spec.bodyZmm) * 0.001 * 1.6;
        for (let t = 0; t < triVertCount; t += 3) {
          const i0 = idx ? idx.getX(t) : t;
          const i1 = idx ? idx.getX(t + 1) : t + 1;
          const dx = pos.getX(i0) - pos.getX(i1);
          const dy = pos.getY(i0) - pos.getY(i1);
          const dz = pos.getZ(i0) - pos.getZ(i1);
          expect(Math.hypot(dx, dy, dz)).toBeLessThanOrEqual(diag);
        }
        partGeo.geometry.dispose();
        partGeo.material.dispose();
      }
    }
  });
});

describe('five-observation geometry', () => {
  it('CQFP65 leads extend beyond all four body sides even with 2-sided pads', () => {
    const pads = Array.from({ length: 32 }, (_, i) => ({
      number: String(i + 1), xMm: i < 16 ? -8 : 8, yMm: -6 + (i % 16) * 0.8,
      widthMm: 0.3, heightMm: 0.8,
    }));
    const spec = {
      ...resolvePackageSpec({ packageName: 'CQFP65', partName: '5962X', refDes: 'U2', pinCount: 64 }),
      pinPositions: pads,
    };
    const stats = geometryStats(spec as never);
    expect(stats.min.x * 1000).toBeLessThan(-spec.bodyXmm / 2 - 0.8);
    expect(stats.max.x * 1000).toBeGreaterThan(spec.bodyXmm / 2 + 0.8);
    expect(stats.min.z * 1000).toBeLessThan(-spec.bodyYmm / 2 - 0.8);
    expect(stats.max.z * 1000).toBeGreaterThan(spec.bodyYmm / 2 + 0.8);
  });

  it('Keystone 5015 is a raised loop with an open eye, oriented to pads', () => {
    const spec = resolvePackageSpec({ packageName: 'stp1_key_5015', partName: 'TP', refDes: 'TP1', pinCount: 2 });
    const geo = buildProceduralPackageGeometry(spec);
    expect(geo.parts.length).toBeGreaterThan(0);
    const pos = geo.parts[0].geometry.getAttribute('position');
    let maxY = 0;
    let eyeVertices = 0;
    for (let i = 0; i < pos.count; i++) {
      maxY = Math.max(maxY, pos.getY(i));
      // Inside the eye region (centre, mid height) there must be no metal.
      if (Math.abs(pos.getX(i)) < 0.0002 && pos.getY(i) > 0.0005 && pos.getY(i) < 0.0011) eyeVertices++;
    }
    expect(maxY * 1000).toBeCloseTo(1.52, 1);
    expect(eyeVertices).toBe(0);
    geo.parts.forEach((p) => { p.geometry.dispose(); p.material.dispose(); });

    const rotated = {
      ...spec,
      pinPositions: [
        { number: '1', xMm: 0, yMm: -1.2, widthMm: 0.7, heightMm: 0.6 },
        { number: '2', xMm: 0, yMm: 1.2, widthMm: 0.7, heightMm: 0.6 },
      ],
    };
    const stats = geometryStats(rotated as never);
    expect((stats.max.z - stats.min.z) * 1000).toBeGreaterThan(2.4);
    expect((stats.max.x - stats.min.x) * 1000).toBeLessThan(1.1);
  });

  it('SMD-0.5 renders ceramic body with lid above pads', () => {
    const spec = resolvePackageSpec({
      packageName: 'DIODFN3_1015X751X3', partName: '5962F0052302VYC', refDes: 'U18', pinCount: 3,
    });
    const stats = geometryStats(spec as never);
    expect(stats.parts).toBeGreaterThanOrEqual(2);
    expect(stats.max.y * 1000).toBeGreaterThan(2.4);
    expect((stats.max.x - stats.min.x) * 1000).toBeGreaterThan(9.5);
  });

  it('keeps shared BufferAttribute data intact when one cached clone is disposed', async () => {
    const { clearProceduralCaches, getOrBuildProceduralGeometry } = await import('../plugins/models/proceduralPackages');
    clearProceduralCaches();
    const spec = classifyPackage('DIOMELF4620M', 'JANTXV1N6324US', 'D12', 2);
    const cloneA = getOrBuildProceduralGeometry(spec, 'balanced');
    const cloneB = getOrBuildProceduralGeometry(spec, 'balanced');
    const posA = (cloneA.parts[0].geometry as import('three').BufferGeometry).getAttribute('position');
    const posB = (cloneB.parts[0].geometry as import('three').BufferGeometry).getAttribute('position');
    expect(posA.array).toBe(posB.array);
    const firstX = posB.getX(0);
    for (const p of cloneA.parts) {
      (p.geometry as import('three').BufferGeometry).dispose();
      (p.material as { dispose?: () => void }).dispose?.();
    }
    expect(posB.getX(0)).toBe(firstX);
    expect(posB.count).toBeGreaterThan(0);
    for (const p of cloneB.parts) {
      (p.geometry as import('three').BufferGeometry).dispose();
      (p.material as { dispose?: () => void }).dispose?.();
    }
    clearProceduralCaches();
  });
});
