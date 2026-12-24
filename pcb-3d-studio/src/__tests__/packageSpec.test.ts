import { describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import type { IpcPackageDefinition } from '../core/ipcGeometryParser';

function qfpPins(perSide = 16, pitch = 0.5, span = 12) {
  const pins = [];
  let number = 1;
  for (let i = 0; i < perSide; i++) {
    pins.push({ number: String(number++), x: -span / 2, y: (i - (perSide - 1) / 2) * pitch, widthMm: 0.3, heightMm: 1.2 });
  }
  for (let i = 0; i < perSide; i++) {
    pins.push({ number: String(number++), x: (i - (perSide - 1) / 2) * pitch, y: -span / 2, widthMm: 1.2, heightMm: 0.3 });
  }
  for (let i = 0; i < perSide; i++) {
    pins.push({ number: String(number++), x: span / 2, y: ((perSide - 1) / 2 - i) * pitch, widthMm: 0.3, heightMm: 1.2 });
  }
  for (let i = 0; i < perSide; i++) {
    pins.push({ number: String(number++), x: ((perSide - 1) / 2 - i) * pitch, y: span / 2, widthMm: 1.2, heightMm: 0.3 });
  }
  return pins;
}

describe('packageSpec resolver', () => {
  it('decodes IPC/Library Expert chip dimensions instead of using a generic box', () => {
    const spec = resolvePackageSpec({
      packageName: 'CAPC185X100X137L40M',
      partName: 'CAP-1UF',
      refDes: 'C42',
      pinCount: 2,
    });
    expect(spec.family).toBe('chip');
    expect(spec.bodyXmm).toBeCloseTo(1.85);
    expect(spec.bodyYmm).toBeCloseTo(1.0);
    expect(spec.bodyZmm).toBeCloseTo(1.37);
    expect(spec.leadLengthMm).toBeCloseTo(0.4);
    expect(spec.confidenceLabel).toBe('high');
  });

  it('decodes the older combined chip body grammar', () => {
    const spec = resolvePackageSpec({
      packageName: 'RESC1608X55N',
      refDes: 'R7',
      pinCount: 2,
    });
    expect(spec.family).toBe('chip');
    expect(spec.bodyXmm).toBeCloseTo(1.6);
    expect(spec.bodyYmm).toBeCloseTo(0.8);
    expect(spec.bodyZmm).toBeCloseTo(0.55);
  });

  it('disambiguates CQFP65 as pitch when IPC pin count is not 65', () => {
    const spec = resolvePackageSpec({
      packageName: 'CQFP65P1200X1200X320-100L160X30',
      refDes: 'U9',
      pinCount: 100,
    });
    expect(spec.family).toBe('ceramic-qfp');
    expect(spec.material).toBe('ceramic');
    expect(spec.leadForm).toBe('flat');
    expect(spec.pinCount).toBe(100);
    expect(spec.pitchMm).toBeCloseTo(0.65);
    expect(spec.bodyXmm).toBeCloseTo(8.8);
    expect(spec.bodyZmm).toBeCloseTo(3.2);
    expect(spec.leadLengthMm).toBeCloseTo(1.6);
  });

  it('decodes newer pin-quantity plus pitch quad grammar', () => {
    const spec = resolvePackageSpec({
      packageName: 'CQFP64P50_1200X1200X320L160X30',
      refDes: 'U10',
      pinCount: 64,
    });
    expect(spec.family).toBe('ceramic-qfp');
    expect(spec.pinCount).toBe(64);
    expect(spec.pitchMm).toBeCloseTo(0.5);
    expect(spec.bodyXmm).toBeCloseTo(8.8);
    expect(spec.bodyZmm).toBeCloseTo(3.2);
  });

  it('uses IPC package pins, sides, pitch, pin 1, and ignores placeholder height', () => {
    const definition: IpcPackageDefinition = {
      name: 'VendorQFP64',
      heightMm: 0.254,
      pinOne: '1',
      outlineBoundsMm: { minX: -6.4, minY: -6.4, maxX: 6.4, maxY: 6.4 },
      assemblyBoundsMm: { minX: -5, minY: -5, maxX: 5, maxY: 5 },
      pins: qfpPins(),
    };
    const spec = resolvePackageSpec({
      packageName: 'VendorQFP64',
      refDes: 'U1',
      pinCount: 64,
      packageDefinition: definition,
      componentHeightMm: 0.254,
    });
    expect(spec.family).toBe('qfp');
    expect(spec.pitchMm).toBeCloseTo(0.5);
    expect(spec.pinSides).toEqual([16, 16, 16, 16]);
    expect(spec.pinPositions).toHaveLength(64);
    expect(spec.pinOne?.x).toBeLessThan(0);
    expect(spec.bodyXmm).toBeCloseTo(10);
    expect(spec.bodyZmm).toBeGreaterThan(1);
    expect(spec.evidence.join(' ')).toMatch(/IPC geometry/);
  });

  it('transforms rotated component pads into package-local geometry', () => {
    const pads = qfpPins(4, 0.5, 6).map((pin, index) => ({
      layerName: 'TOP',
      net: `N${index}`,
      // Placement at (20,30), rotated 90°: world = center + (-localY, localX).
      x: 20 - pin.y,
      y: 30 + pin.x,
      widthMm: pin.heightMm ?? 0.3,
      heightMm: pin.widthMm ?? 0.3,
      diameterMm: 0.3,
      componentRef: 'U2',
      pin: pin.number,
    }));
    const spec = resolvePackageSpec({
      packageName: 'UnknownQuad',
      refDes: 'U2',
      pinCount: 16,
      placement: {
        refDes: 'U2',
        part: '',
        packageRef: 'UnknownQuad',
        layerRef: 'TOP',
        side: 'TOP',
        mountType: 'SMT',
        heightMm: null,
        x: 20,
        y: 30,
        rotationDeg: 90,
      },
      pads,
    });
    expect(spec.family).toBe('qfp');
    expect(spec.pitchMm).toBeCloseTo(0.5);
    expect(spec.pinSides).toEqual([4, 4, 4, 4]);
    expect(spec.leadSpanXmm).toBeCloseTo(6.3, 1);
  });
});
