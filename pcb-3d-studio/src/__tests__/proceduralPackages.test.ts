import { describe, expect, it } from 'vitest';
import {
  buildProceduralPackageGeometry,
  classifyPackage,
} from '../plugins/models/proceduralPackages';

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
});
