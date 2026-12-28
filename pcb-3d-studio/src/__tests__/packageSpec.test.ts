import { describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import { buildProceduralPackageGeometry } from '../plugins/models/proceduralPackages';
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
    expect(spec.leadForm).toBe('formed-flat');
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

  it('decodes screenshot military flatpack, CQFP, LGA, DFN, and test-point names', () => {
    const fp14 = resolvePackageSpec({
      packageName: 'fp14_hyw__space_c', partName: '5962F07A0701VXC', refDes: 'U1', pinCount: 14,
    });
    expect(fp14.family).toBe('ceramic-flatpack');
    expect(fp14.canonicalDesignation).toMatch(/ceramic dual flatpack 14/);
    expect(fp14.leadForm).toBe('formed-flat');
    expect(fp14.bodyXmm).toBeCloseTo(6.6);
    expect(fp14.bodyYmm).toBeCloseTo(9.91);
    expect(fp14.bodyZmm).toBeCloseTo(2.29);
    expect(fp14.leadLengthMm).toBeCloseTo(2.0);
    expect(fp14.leadWidthMm).toBeCloseTo(0.47, 2);
    expect(fp14.leadThicknessMm).toBeCloseTo(0.17, 2);
    expect(fp14.dimensionSource).toMatch(/MIL-STD-1835 CDFP3-F14/);
    expect(fp14.unformedLeadLengthMm).toBeGreaterThan(fp14.leadLengthMm ?? 0);

    const fp86 = resolvePackageSpec({
      packageName: 'fp86_hyw_hxsr06432dv', partName: '5962H1023201VXC', refDes: 'U3', pinCount: 86,
    });
    expect(fp86.family).toBe('ceramic-flatpack');
    expect(fp86.pinCount).toBe(86);
    expect(fp86.pitchMm).toBeCloseTo(0.635);
    expect(fp86.bodyXmm).toBeCloseTo(15.24);
    expect(fp86.bodyYmm).toBeCloseTo(29.21, 2);
    expect(fp86.leadLengthMm).toBeCloseTo(2.0);
    expect(fp86.dimensionSource).toMatch(/extrapolated prior/);

    const cdfp = resolvePackageSpec({
      packageName: 'fp16_09128_cdfp4', partName: '5962F9568902VXC', refDes: 'U25', pinCount: 16,
    });
    expect(cdfp.family).toBe('ceramic-flatpack');
    expect(cdfp.material).toBe('ceramic');

    const mil1835 = resolvePackageSpec({
      packageName: 'fp16_mil_std_1835d_cdf', partName: '5962F9666302VXC', refDes: 'U26', pinCount: 16,
    });
    expect(mil1835.family).toBe('ceramic-flatpack');

    const cqfp77 = resolvePackageSpec({
      packageName: 'cqfp77_mil_5962h1321201vxc', partName: '5962H1321201VXC', refDes: 'U2', pinCount: 0,
    });
    expect(cqfp77.family).toBe('ceramic-qfp');
    expect(cqfp77.pinCount).toBe(77);
    expect(cqfp77.code).toBe('CQFP77');
    expect(cqfp77.bodyXmm).toBeGreaterThan(15.5);
    expect(cqfp77.bodyXmm).toBeLessThan(16.5);
    expect(cqfp77.leadLengthMm).toBeCloseTo(2.0);
    expect(cqfp77.dimensionSource).toMatch(/CQFP-44/);

    const lga255 = resolvePackageSpec({
      packageName: 'LGA255-127P16X16_21', partName: '5962F07A0101VUC', refDes: 'U17', pinCount: 255,
    });
    expect(lga255.family).toBe('cga');
    expect(lga255.subtype).toBe('LGA-CCGA');
    expect(lga255.leadForm).toBe('column');
    expect(lga255.columnHeightMm).toBeCloseTo(2.2);
    expect(lga255.columnDiameterMm).toBeCloseTo(0.51);
    expect(lga255.bodyZmm).toBeCloseTo(3.8);
    expect(lga255.canonicalDesignation).toMatch(/column attach \(CCGA assumed/);
    expect(lga255.pitchMm).toBeCloseTo(1.27);
    expect(lga255.rows).toBe(16);
    expect(lga255.cols).toBe(16);
    expect(lga255.bodyXmm).toBeCloseTo(21);
    expect(lga255.bodyYmm).toBeCloseTo(21);

    const lga728 = resolvePackageSpec({
      packageName: 'LGA728CP127_27X27_3', partName: '58039037-006', refDes: 'U16', pinCount: 728,
    });
    expect(lga728.family).toBe('cga');
    expect(lga728.leadForm).toBe('column');
    expect(lga728.columnHeightMm).toBeCloseTo(2.2);
    expect(lga728.pitchMm).toBeCloseTo(1.27);
    expect(lga728.rows).toBe(27);
    expect(lga728.cols).toBe(27);
    expect(lga728.bodyXmm).toBeGreaterThan(34);
    expect(lga728.bodyYmm).toBeGreaterThan(34);
    expect(lga728.bodyZmm).toBeCloseTo(5.2);

    const dfn = resolvePackageSpec({
      packageName: 'DIODFN3_1015X751X3', partName: '5962F0052302VYC', refDes: 'U18', pinCount: 3,
    });
    // 1015x751 is hundredths: the SMD-0.5 ceramic carrier, not a 1 mm diode DFN.
    expect(dfn.family).toBe('ceramic-discrete');
    expect(dfn.subtype).toBe('SMD-0.5');
    expect(dfn.material).toBe('ceramic');
    expect(dfn.bodyXmm).toBeCloseTo(10.15);
    expect(dfn.bodyYmm).toBeCloseTo(7.51);
    expect(dfn.bodyZmm).toBeCloseTo(3.0);

    const tp = resolvePackageSpec({
      packageName: 'tp1_0bfa5_tp_rnd_028', partName: 'TP-RND-028', refDes: 'TP1144', pinCount: 1,
    });
    expect(tp.family).toBe('testpoint');
    expect(tp.leadForm).toBe('none');
    expect(tp.bodyZmm).toBeLessThan(0.1);
    expect(tp.evidence.join(' ')).toMatch(/layout pad only, no model/);
  });

  it('decodes passive subtypes and Reference & Guides priors', () => {
    expect(resolvePackageSpec({ packageName: 'C0805', refDes: 'C1', pinCount: 2 }).passiveKind).toBe('mlcc');
    expect(resolvePackageSpec({ packageName: 'R0805', refDes: 'R1', pinCount: 2 }).bodyZmm).toBeCloseTo(0.56);
    const tantalum = resolvePackageSpec({ packageName: 'CWR11_CASE_B', refDes: 'C2', pinCount: 2 });
    expect(tantalum.family).toBe('polarized-chip');
    expect(tantalum.passiveKind).toBe('tantalum');
    expect(tantalum.bodyXmm).toBeCloseTo(3.5);
    expect(tantalum.bodyYmm).toBeCloseTo(2.8);
    const squareMelf = resolvePackageSpec({ packageName: 'DO-213AA', refDes: 'D1', pinCount: 2 });
    expect(squareMelf.passiveKind).toBe('melf');
    expect(squareMelf.subtype).toBe('square-melf');
    expect(resolvePackageSpec({ packageName: 'MELF_ROUND', refDes: 'D2', pinCount: 2 }).subtype).toBe('round-melf');
    const diomelf = resolvePackageSpec({
      packageName: 'DIOMELF4620M', partName: 'JANTXV1N6324US', refDes: 'D12', pinCount: 2,
    });
    expect(diomelf.family).toBe('chip');
    expect(diomelf.passiveKind).toBe('melf');
    expect(diomelf.subtype).toBe('square-melf');
    expect(diomelf.bodyXmm).toBeCloseTo(4.6);
    expect(diomelf.bodyYmm).toBeCloseTo(2.0);
    expect(diomelf.bodyZmm).toBeCloseTo(2.0);
    expect(resolvePackageSpec({ packageName: 'DO-213AB', refDes: 'D3', pinCount: 2 }).bodyXmm).toBeCloseTo(4.95);
    expect(resolvePackageSpec({ packageName: 'INDC3216X110N', refDes: 'L1', pinCount: 2 }).passiveKind).toBe('inductor');
  });

  it('uses IPC flatpack pad span for installed lead length, not unformed length', () => {
    const pins = [];
    let number = 1;
    for (const x of [-5.08, 5.08]) {
      for (let i = 0; i < 7; i++) {
        pins.push({
          number: String(number++), x, y: (i - 3) * 1.27, widthMm: 1.6, heightMm: 0.5,
        });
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
    expect(spec.family).toBe('ceramic-flatpack');
    expect(spec.bodyXmm).toBeCloseTo(6.6);
    expect(spec.leadSpanXmm).toBeCloseTo(11.76);
    expect(spec.leadLengthMm).toBeCloseTo(2.58);
    expect(spec.leadLengthMm).toBeLessThan(spec.unformedLeadLengthMm ?? Infinity);
    expect(spec.evidence.join(' ')).toMatch(/Installed formed lead/);
  });
});

describe('MIL part-number verifier', () => {
  it('decodes CWR09/19/29 style-specific cases separately from CWR11 metric', () => {
    const b = resolvePackageSpec({ packageName: 'CWR19_CASE_B', refDes: 'C1', pinCount: 2 });
    expect(b.bodyXmm).toBeCloseTo(3.81);
    expect(b.bodyYmm).toBeCloseTo(1.27);
    expect(b.bodyZmm).toBeCloseTo(1.27);
    const h = resolvePackageSpec({ packageName: 'CWR29_CASE_H', refDes: 'C2', pinCount: 2 });
    expect(h.bodyXmm).toBeCloseTo(7.24);
    expect(h.bodyYmm).toBeCloseTo(3.81);
    const metricB = resolvePackageSpec({ packageName: 'CWR11_CASE_B', refDes: 'C3', pinCount: 2 });
    expect(metricB.bodyXmm).toBeCloseTo(3.5);
    expect(metricB.bodyYmm).toBeCloseTo(2.8);
    const a = resolvePackageSpec({ packageName: 'VENDOR_TANT', partName: 'CWR19KH105KCCA', refDes: 'C4', pinCount: 2 });
    expect(a.passiveKind).toBe('tantalum');
    expect(a.bodyXmm).toBeCloseTo(2.54);
    expect(a.partNumberDecode).toMatch(/CWR19 tantalum Case A/);
  });

  it('decodes CAPPM tantalum dimension names instead of generic', () => {
    const spec = resolvePackageSpec({
      packageName: 'CAPPM724X381X317L133X349M', refDes: 'C120', pinCount: 2,
    });
    expect(spec.family).toBe('polarized-chip');
    expect(spec.passiveKind).toBe('tantalum');
    expect(spec.bodyXmm).toBeCloseTo(7.24);
    expect(spec.bodyYmm).toBeCloseTo(3.81);
    expect(spec.bodyZmm).toBeCloseTo(3.17);
  });

  it('identifies U8C SMD-0.2 ceramic lid from part number + TRXDFN package', () => {
    const spec = resolvePackageSpec({
      packageName: 'TRXDFN3_795x541x269l200x206am',
      partName: 'JANSR2N7503U8C',
      refDes: 'Q1',
      pinCount: 3,
    });
    expect(spec.family).toBe('ceramic-discrete');
    expect(spec.subtype).toBe('U8C');
    expect(spec.canonicalDesignation).toMatch(/SMD-0\.2 ceramic-lid/);
    expect(spec.bodyXmm).toBeCloseTo(7.95);
    expect(spec.bodyYmm).toBeCloseTo(5.41);
    expect(spec.bodyZmm).toBeCloseTo(2.69);
    expect(spec.pinCount).toBe(3);
    expect(spec.partNumberDecode).toMatch(/U8C/);
    expect(spec.verificationEvidence?.join(' ')).toMatch(/Conflict|agree/);
  });

  it('identifies UB/UBC hermetic ceramic from JAN part number', () => {
    const spec = resolvePackageSpec({
      packageName: 'VENDOR_PKG', partName: 'JANSR2N2222AUBC', refDes: 'Q2', pinCount: 4,
    });
    expect(spec.family).toBe('ceramic-discrete');
    expect(spec.subtype).toBe('UBC');
    expect(spec.bodyXmm).toBeCloseTo(3.08);
    expect(spec.bodyYmm).toBeCloseTo(2.45);
    expect(spec.bodyZmm).toBeCloseTo(1.57);
    expect(spec.pinCount).toBe(4);
    expect(spec.construction).toMatch(/pad 4/);
  });

  it('decodes CDR and RM cases and recognizes 5962 without inventing outline', () => {
    const cdr = resolvePackageSpec({ packageName: 'VENDOR', partName: 'CDR32BX105K', refDes: 'C5', pinCount: 2 });
    expect(cdr.passiveKind).toBe('mlcc');
    expect(cdr.bodyXmm).toBeCloseTo(3.2);
    const rm = resolvePackageSpec({ packageName: 'VENDOR', partName: 'RM0805FR', refDes: 'R5', pinCount: 2 });
    expect(rm.passiveKind).toBe('chip-resistor');
    expect(rm.bodyXmm).toBeCloseTo(2.0);
    const mil = resolvePackageSpec({
      packageName: 'fp14_hyw__space_c', partName: '5962F07A0701VXC', refDes: 'U1', pinCount: 14,
    });
    expect(mil.family).toBe('ceramic-flatpack');
    expect(mil.partNumberDecode).toMatch(/5962 microcircuit/);
  });

  it('reports part-number/package conflicts in verification evidence', () => {
    const spec = resolvePackageSpec({
      packageName: 'RESC2013X84N', partName: 'CWR19KH105KCCA', refDes: 'C6', pinCount: 2,
    });
    expect(spec.verificationEvidence?.join(' ')).toMatch(/Conflict/);
  });
});

describe('five-observation fixes: CQFP65 / U3 / SMD.5 / Keystone 5015', () => {
  it('detects CQFP65 as ceramic quad flatpack for pin counts 64/65/68', () => {
    for (const pins of [64, 65, 68]) {
      const spec = resolvePackageSpec({ packageName: 'CQFP65', partName: '5962X', refDes: 'U2', pinCount: pins });
      expect(spec.family).toBe('ceramic-qfp');
      expect(spec.material).toBe('ceramic');
      expect(spec.leadForm).toBe('formed-flat');
      expect(spec.pinCount).toBe(pins);
      expect(spec.pinSides).toHaveLength(4);
      expect(spec.pinSides!.every((c) => c > 0)).toBe(true);
      expect(spec.pinSides!.reduce((a, b) => a + b, 0)).toBe(pins);
    }
    const vendor = resolvePackageSpec({
      packageName: 'fp_cqfp65_mil', partName: '5962X', refDes: 'U2', pinCount: 64,
    });
    expect(vendor.family).toBe('ceramic-qfp');
  });

  it('forces four-sided pinSides when IPC pads cover only two sides', () => {
    const pads = Array.from({ length: 32 }, (_, i) => ({
      componentRef: 'U2', pin: String(i + 1),
      xMm: i < 16 ? -8 : 8, yMm: -6 + (i % 16) * 0.8,
      widthMm: 0.3, heightMm: 0.8,
    }));
    const spec = resolvePackageSpec({
      packageName: 'CQFP65', partName: '5962X', refDes: 'U2', pinCount: 64,
      placement: { refDes: 'U2', packageRef: 'CQFP65', xMm: 0, yMm: 0, rotationDeg: 0, side: 'TOP' },
      pads,
    } as never);
    expect(spec.family).toBe('ceramic-qfp');
    expect(spec.pinSides!.every((c) => c > 0)).toBe(true);
  });

  it('decodes JANS2N6193U3 + TRXDFN3 as SMD-0.5 ceramic, all JAN prefixes', () => {
    for (const part of ['JANS2N6193U3', 'JAN2N6193U3', 'JANTX2N6193U3', 'JANSR2N6193U3']) {
      const spec = resolvePackageSpec({
        packageName: 'TRXDFN3_1015X751X305', partName: part, refDes: 'Q1', pinCount: 3,
      });
      expect(spec.family).toBe('ceramic-discrete');
      expect(spec.subtype).toBe('SMD-0.5');
      expect(spec.material).toBe('ceramic');
      expect(spec.bodyXmm).toBeCloseTo(10.15);
      expect(spec.bodyYmm).toBeCloseTo(7.51);
      expect(spec.partNumberDecode).toMatch(/SMD-0\.5/);
    }
    const bare = resolvePackageSpec({
      packageName: 'TRXDFN3', partName: 'JANS2N6193U3', refDes: 'Q1', pinCount: 3,
    });
    expect(bare.bodyXmm).toBeCloseTo(10.16);
    expect(bare.bodyYmm).toBeCloseTo(7.62);
    expect(bare.bodyZmm).toBeCloseTo(3.05);
  });

  it('detects Keystone 5015 variants; generic test points stay no-model', () => {
    for (const name of ['stp1_key_5015', 'key_5015', 'KEYSTONE_5015']) {
      const spec = resolvePackageSpec({ packageName: name, partName: 'TP', refDes: 'TP1', pinCount: 2 });
      expect(spec.family).toBe('testpoint-loop');
      expect(spec.bodyXmm).toBeCloseTo(2.67);
      expect(spec.bodyZmm).toBeCloseTo(1.52);
    }
    const byPart = resolvePackageSpec({ packageName: 'VENDOR', partName: '5015', refDes: 'TP1', pinCount: 2 });
    expect(byPart.family).toBe('testpoint-loop');
    const generic = resolvePackageSpec({ packageName: 'tp1_0bfa5_tp_rnd_028', partName: 'TP-RND-028', refDes: 'TP1144', pinCount: 1 });
    expect(generic.family).toBe('testpoint');
  });

  it('fiducials are no-model bare-board marks', () => {
    const spec = resolvePackageSpec({ packageName: 'fiducial_40', partName: 'FIDUCIAL_TIED', refDes: 'FD1', pinCount: 3 });
    expect(spec.family).toBe('testpoint');
    expect(spec.code).toBe('FIDUCIAL');
  });

  it('detects 311P18 / STHMS2 radial epoxy-bead thermistors and builds bead + tip + dual leads', () => {
    const spec = resolvePackageSpec({
      packageName: 'sthms2_09128_311p18_07s7r6',
      partName: '311P18-05S7RL',
      refDes: 'RT1',
      pinCount: 2,
    });
    expect(spec.family).toBe('thermistor');
    expect(spec.passiveKind).toBe('thermistor');
    expect(spec.leadForm).toBe('through-hole');
    expect(spec.code).toBe('311P18-BEAD');
    expect(spec.confidence).toBeGreaterThanOrEqual(0.9);

    const model = buildProceduralPackageGeometry(spec, 'high');
    expect(model.parts.length).toBe(3); // black epoxy bead body + dual horizontal leads + yellow tip cap
    // Verify the bead lays flat horizontally (max Y ~ bead diameter, horizontal extent > height)
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const part of model.parts) {
      const geo = part.geometry as { computeBoundingBox: () => void; boundingBox: { min: { y: number; z: number }; max: { y: number; z: number } } | null };
      geo.computeBoundingBox();
      if (geo.boundingBox) {
        minY = Math.min(minY, geo.boundingBox.min.y);
        maxY = Math.max(maxY, geo.boundingBox.max.y);
        minZ = Math.min(minZ, geo.boundingBox.min.z);
        maxZ = Math.max(maxZ, geo.boundingBox.max.z);
      }
    }
    expect(minY).toBeGreaterThanOrEqual(-0.001);
    expect(maxZ - minZ).toBeGreaterThan(maxY - minY);

    // Bare RT refDes on 2-pin part also resolves to thermistor
    const byRef = resolvePackageSpec({ packageName: 'CUSTOM_2PIN', partName: 'NTC', refDes: 'RT2', pinCount: 2 });
    expect(byRef.family).toBe('thermistor');

    // SMT chip thermistor (0603) must stay a chip package, not a radial bead
    const smt = resolvePackageSpec({ packageName: 'R0603', partName: 'NTC_0603_10K', refDes: 'RT3', pinCount: 2 });
    expect(smt.family).toBe('chip');
  });
});

describe('grammar gaps (P1-18)', () => {
  it('SOIC8_W, SOP8_150MIL, QFN32_5X5, MELF0207, OSC_7050, LGA1700', () => {
    expect(resolvePackageSpec({ packageName: 'SOIC8_W', pinCount: 8 }).pinCount).toBe(8);
    const sop150 = resolvePackageSpec({ packageName: 'SOP8_150MIL', pinCount: 8 });
    expect(sop150.bodyXmm).toBeCloseTo(3.81, 2); // 150 mil body width
    expect(sop150.pitchMm).toBeCloseTo(1.27, 2); // standard SOP pitch
    const tssop = resolvePackageSpec({ packageName: 'TSSOP20_173MIL', pinCount: 20 });
    expect(tssop.bodyXmm).toBeCloseTo(4.39, 2);
    expect(tssop.pitchMm).toBeCloseTo(0.65, 2);
    const soic300 = resolvePackageSpec({ packageName: 'SOIC16_300MIL', pinCount: 16 });
    expect(soic300.bodyXmm).toBeCloseTo(7.62, 2);
    expect(soic300.pitchMm).toBeCloseTo(1.27, 2);
    const qfn = resolvePackageSpec({ packageName: 'QFN32_5X5', pinCount: 32 });
    expect(qfn.bodyXmm).toBeCloseTo(5, 1);
    const melf = resolvePackageSpec({ packageName: 'MELF0207', pinCount: 2 });
    expect(melf.bodyXmm).toBeCloseTo(3.6, 1); expect(melf.bodyYmm).toBeCloseTo(2.2, 1);
    const osc = resolvePackageSpec({ packageName: 'OSC_7050', pinCount: 4 });
    expect(osc.bodyXmm).toBeCloseTo(7, 1); expect(osc.bodyYmm).toBeCloseTo(5, 1);
    expect(resolvePackageSpec({ packageName: 'LGA1700', pinCount: 1700 }).family).not.toBe('cga');
  });
});

describe('DIP mil tokens', () => {
  it('DIP8_100MIL is pitch 2.54 with 7.62 body; 300MIL is row spacing', () => {
    const dip100 = resolvePackageSpec({ packageName: 'DIP8_100MIL', pinCount: 8 });
    expect(dip100.family).toBe('dip');
    expect(dip100.pitchMm).toBeCloseTo(2.54, 2);
    expect(dip100.bodyXmm).toBeCloseTo(7.62, 2);

    const dip300 = resolvePackageSpec({ packageName: 'DIP8_300MIL', pinCount: 8 });
    expect(dip300.pitchMm).toBeCloseTo(2.54, 2); // standard DIP pitch, not 300 mil
    expect(dip300.bodyXmm).toBeCloseTo(7.62, 2); // 300 mil row spacing = body width

    // Both tokens together, either order: 100 = pitch, 300 = row spacing.
    for (const name of ['DIP8_100MIL_300MIL', 'DIP8_300MIL_100MIL']) {
      const spec = resolvePackageSpec({ packageName: name, pinCount: 8 });
      expect(spec.pitchMm, name).toBeCloseTo(2.54, 2);
      expect(spec.bodyXmm, name).toBeCloseTo(7.62, 2);
    }

    const cdip100 = resolvePackageSpec({ packageName: 'CDIP8_100MIL', pinCount: 8 });
    expect(cdip100.family).toBe('ceramic-dip');
    expect(cdip100.pitchMm).toBeCloseTo(2.54, 2);
    expect(cdip100.bodyXmm).toBeCloseTo(7.62, 2);
  });

  it('the 100MIL pitch exception is DIP-only and exact-100 only', () => {
    // SOP8_150MIL unchanged: 150 mil is body width, pitch stays 1.27.
    const sop150 = resolvePackageSpec({ packageName: 'SOP8_150MIL', pinCount: 8 });
    expect(sop150.bodyXmm).toBeCloseTo(3.81, 2);
    expect(sop150.pitchMm).toBeCloseTo(1.27, 2);
    // Non-DIP 100MIL is still body width.
    const sop100 = resolvePackageSpec({ packageName: 'SOP8_100MIL', pinCount: 8 });
    expect(sop100.bodyXmm).toBeCloseTo(2.54, 2);
    expect(sop100.pitchMm).toBeCloseTo(1.27, 2);
    // DIP non-100 mil tokens are still body width, never pitch.
    const dip150 = resolvePackageSpec({ packageName: 'DIP16_150MIL', pinCount: 16 });
    expect(dip150.bodyXmm).toBeCloseTo(3.81, 2);
    expect(dip150.pitchMm).toBeCloseTo(2.54, 2);
  });
});

describe('SO token boundary', () => {
  it('SOT-23/SolderJumper/SON are not SOIC; SO/SOP/SOIC still are', () => {
    expect(resolvePackageSpec({ packageName: 'SOT-23', pinCount: 3 }).family).toBe('sot');
    expect(resolvePackageSpec({ packageName: 'SOT-23-5', pinCount: 5 }).family).toBe('sot');
    expect(resolvePackageSpec({ packageName: 'SOT-223-3', pinCount: 4 }).family).toBe('sot');
    expect(resolvePackageSpec({ packageName: 'SolderJumper_2', pinCount: 2 }).family).not.toBe('soic');
    expect(resolvePackageSpec({ packageName: 'SON_8', pinCount: 8 }).family).not.toBe('soic');
    expect(resolvePackageSpec({ packageName: 'SON8', pinCount: 8 }).family).not.toBe('soic');
    expect(resolvePackageSpec({ packageName: 'SO-8', pinCount: 8 }).family).toBe('soic');
    expect(resolvePackageSpec({ packageName: 'SOP8', pinCount: 8 }).family).toBe('soic');
    expect(resolvePackageSpec({ packageName: 'SOIC-8', pinCount: 8 }).family).toBe('soic');
  });
});
