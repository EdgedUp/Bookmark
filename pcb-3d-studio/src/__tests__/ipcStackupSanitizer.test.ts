import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';

const samplesDir = path.resolve(__dirname, '../../public/samples');

interface SyntheticLayer {
  name: string;
  fn: string;
  side: string;
  thickness?: number | null;
  materialType?: string;
  spec?: string;
  features?: boolean;
}

function syntheticBoard(
  layers: SyntheticLayer[],
  options: { units?: string; overall?: number | null } = {},
): string {
  const specs = layers
    .filter((layer) => layer.spec)
    .map(
      (layer, index) =>
        `<Spec name="SPEC_${index}"><General type="MATERIAL"><Property text="${layer.spec}"/></General></Spec>`,
    )
    .join('');
  const layerDecls = layers
    .map(
      (layer) =>
        `<Layer name="${layer.name}" layerFunction="${layer.fn}" side="${layer.side}"/>`,
    )
    .join('');
  const stackupLayers = layers
    .map((layer, index) => {
      const thickness =
        layer.thickness === null || layer.thickness === undefined
          ? ''
          : ` thickness="${layer.thickness}"`;
      const material = layer.materialType ? ` materialType="${layer.materialType}"` : '';
      const specRef = layer.spec ? `<SpecRef id="SPEC_${layers.filter((l) => l.spec).indexOf(layer)}"/>` : '';
      return `<StackupLayer layerOrGroupRef="${layer.name}"${material}${thickness} sequence="${index}">${specRef}</StackupLayer>`;
    })
    .join('');
  const features = layers
    .map((layer) =>
      layer.features
        ? `<LayerFeature layerRef="${layer.name}"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>`
        : `<LayerFeature layerRef="${layer.name}"/>`,
    )
    .join('');
  const overall =
    options.overall === null || options.overall === undefined
      ? ''
      : ` overallThickness="${options.overall}"`;
  return `<IPC-2581><CadHeader units="${options.units ?? 'MILLIMETER'}">${specs}</CadHeader><Ecad><CadData>${layerDecls}<Stackup${overall}><StackupGroup name="G">${stackupLayers}</StackupGroup></Stackup><Step name="board">${features}</Step></CadData></Ecad></IPC-2581>`;
}

function fourLayerBoard(
  dielectricThickness: number | null,
  options: { units?: string; overall?: number | null; copperThickness?: number } = {},
): string {
  const copper = options.copperThickness ?? 0.035;
  return syntheticBoard(
    [
      { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: copper, features: true },
      { name: 'D1', fn: 'DIELPREG', side: 'INTERNAL', thickness: dielectricThickness },
      { name: 'IN1', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: copper, features: true },
      { name: 'D2', fn: 'DIELCORE', side: 'INTERNAL', thickness: dielectricThickness },
      { name: 'IN2', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: copper, features: true },
      { name: 'D3', fn: 'DIELPREG', side: 'INTERNAL', thickness: dielectricThickness },
      { name: 'BOTTOM', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: copper, features: true },
    ],
    options,
  );
}

describe('ipcStackupSanitizer', () => {
  it('leaves all bundled healthy samples untouched', () => {
    const samples = [
      'hand-written/minimal-2layer/minimal-2layer.xml',
      'altium-ldo-pcb/LDO-PCB.cvg',
      'kicad-blind-buried-vias/blind-buried-vias.xml',
      'kicad-miao/miao.xml',
    ];
    for (const sample of samples) {
      const xml = fs.readFileSync(path.join(samplesDir, sample), 'utf8');
      const result = sanitizeIpc2581Stackup(xml);
      expect(result.repaired, sample).toBe(false);
      expect(result.xml, sample).toBe(xml);
      expect(result.issues, sample).toEqual([]);
    }
  });

  it('normalizes vendor dielectric layer functions', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'SIGNAL', side: 'TOP', thickness: 0.035, features: true },
        { name: 'BOND', fn: 'DIELBONDPLY', side: 'INTERNAL', thickness: 0.1 },
        { name: 'IN1', fn: 'PLANE', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'SUB', fn: 'SUBSTRATE', side: 'INTERNAL', thickness: 0.5 },
        { name: 'BOTTOM', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.705 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repaired).toBe(true);
    expect(result.xml).toContain('name="BOND" layerFunction="DIELPREG"');
    expect(result.xml).toContain('name="SUB" layerFunction="DIELCORE"');
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'dielectric-function-normalized',
      'dielectric-function-normalized',
    ]);
  });

  it('reclassifies empty internal dielectric layers mislabeled as conductor', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        {
          name: 'CORE1',
          fn: 'CONDUCTOR',
          side: 'INTERNAL',
          thickness: 0.4,
          materialType: 'FR-4',
          spec: 'FR-4 Core',
        },
        { name: 'IN1', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: 0.035, features: true },
        {
          name: 'PREPREG1',
          fn: 'SIGNAL',
          side: 'INTERNAL',
          thickness: 0.1,
          spec: 'Prepreg 1080',
        },
        { name: 'BOTTOM', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.605 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.xml).toContain('name="CORE1" layerFunction="DIELCORE"');
    expect(result.xml).toContain('name="PREPREG1" layerFunction="DIELPREG"');
    expect(result.dielectricLayerCount).toBe(2);
  });

  it('does not reclassify an internal layer that carries copper features', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        {
          name: 'CORE_PLANE',
          fn: 'PLANE',
          side: 'INTERNAL',
          thickness: 0.035,
          materialType: 'FR-4',
          features: true,
        },
        { name: 'BOTTOM', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.105 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repaired).toBe(false);
    expect(result.xml).toBe(xml);
  });

  it('rescales micrometre thicknesses in a millimetre stackup against overallThickness', () => {
    const xml = fourLayerBoard(400, { overall: 1.34, copperThickness: 35 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repaired).toBe(true);
    expect(result.rawTotalThicknessMm).toBeCloseTo(1340, 6);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.34, 6);
    expect(parseIpc2581Stackup(result.xml).layersByName.TOP.thicknessMm).toBeCloseTo(0.035, 6);
    expect(result.issues[0].code).toBe('thickness-unit-rescaled');
  });

  it('rescales mil thicknesses in a millimetre stackup without overallThickness', () => {
    const xml = fourLayerBoard(15.7, { copperThickness: 1.4 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo((15.7 * 3 + 1.4 * 4) * 0.0254, 6);
    expect(parseIpc2581Stackup(result.xml).layersByName.D1.thicknessMm).toBeCloseTo(0.39878, 5);
  });

  it('rescales mil thicknesses in an inch stackup', () => {
    const xml = fourLayerBoard(15.7, { units: 'INCH', copperThickness: 1.4 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo((15.7 * 3 + 1.4 * 4) * 0.0254, 6);
  });

  it('rescales millimetre thicknesses in an inch stackup', () => {
    const xml = fourLayerBoard(0.4, { units: 'INCH', copperThickness: 0.035 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.34, 6);
    expect(parseIpc2581Stackup(result.xml).layersByName.TOP.thicknessMm).toBeCloseTo(0.035, 6);
  });

  it('rescales only copper when dielectric thicknesses are already plausible', () => {
    const xml = fourLayerBoard(0.4, { overall: 1.34, copperThickness: 1.4 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.issues.map((issue) => issue.code)).toContain('copper-thickness-rescaled');
    const parsed = parseIpc2581Stackup(result.xml);
    expect(parsed.layersByName.TOP.thicknessMm).toBeCloseTo(0.03556, 5);
    expect(parsed.layersByName.D1.thicknessMm).toBeCloseTo(0.4, 6);
  });

  it('falls back to proportional rescaling for an implausible total', () => {
    const xml = fourLayerBoard(500, { copperThickness: 0.035 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.6, 6);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'thickness-proportionally-rescaled',
    );
  });

  it('fills missing dielectric thicknesses from overallThickness', () => {
    const xml = fourLayerBoard(0, { overall: 1.6 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repaired).toBe(true);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.6, 6);
    const parsed = parseIpc2581Stackup(result.xml);
    expect(parsed.layersByName.D1.thicknessMm).toBeCloseTo((1.6 - 0.14) / 3, 6);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'missing-dielectric-thickness-filled',
    );
  });

  it('inserts a thickness attribute when dielectric thickness is absent', () => {
    const xml = fourLayerBoard(null, { overall: 1.6 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.6, 6);
    expect(parseIpc2581Stackup(result.xml).layersByName.D2.thicknessMm).toBeCloseTo(
      (1.6 - 0.14) / 3,
      6,
    );
  });

  it('produces a non-proprietary diagnostics summary', () => {
    const xml = fourLayerBoard(400, { overall: 1.34, copperThickness: 35 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.diagnosticsText).toContain('<CadHeader units="MILLIMETER">');
    expect(result.diagnosticsText).toContain('4 copper, 3 dielectric');
    expect(result.diagnosticsText).toContain('Stackup entries: 7 (7 unique layer refs');
    expect(result.diagnosticsText).toContain('Raw/overall ratio: 1000.0000');
    expect(result.diagnosticsText).toContain('Applied scale: x0.001');
    expect(result.diagnosticsText).toContain('1 | CONDUCTOR -> CONDUCTOR | TOP | 0 | 35');
    expect(result.diagnosticsText).not.toContain('D1');
    expect(result.diagnosticLayers).toHaveLength(7);
    expect(result.scaleCandidates.some((candidate) => candidate.plausible)).toBe(true);
  });

  it('diagnoses duplicate stackup entries and zero recognized dielectrics', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        { name: 'IN1', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'IN2', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'BOTTOM', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.14 },
    ).replace(
      '</StackupGroup>',
      '<StackupLayer layerOrGroupRef="IN1" thickness="0.035" sequence="99"/></StackupGroup>',
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.stackupEntryCount).toBe(5);
    expect(result.uniqueStackupLayerCount).toBe(4);
    expect(result.duplicateStackupEntryCount).toBe(2);
    expect(result.functionCounts).toEqual({ CONDUCTOR: 4 });
    expect(result.issues.map((issue) => issue.code)).toContain('no-dielectric-layers');
    expect(result.diagnosticsText).toContain('2 duplicate entries');
    expect(result.diagnosticLayers.filter((layer) => layer.layerName === 'IN1')).toHaveLength(2);
  });

  it('repairs mil copper values in an inch stackup with dielectric layers omitted', () => {
    const xml = syntheticBoard(
      [
        { name: 'SILK', fn: 'SILKSCREEN', side: 'TOP', thickness: 0 },
        { name: 'MASK', fn: 'SOLDERMASK', side: 'TOP', thickness: 0 },
        { name: 'L1', fn: 'SIGNAL', side: 'TOP', thickness: 0.51892, features: true },
        { name: 'L2', fn: 'PLANE', side: 'INTERNAL', thickness: 2.07567, features: true },
        { name: 'L3', fn: 'SIGNAL', side: 'INTERNAL', thickness: 0.51892, features: true },
        { name: 'L4', fn: 'PLANE', side: 'INTERNAL', thickness: 1.03783, features: true },
      ],
      { units: 'INCH', overall: 0.1872 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBe(0.001);
    expect(result.appliedScaleReason).toContain('mils in an inch stackup');
    expect(result.synthesizedDielectricCount).toBe(3);
    const copperMm = (0.51892 + 2.07567 + 0.51892 + 1.03783) * 0.0254;
    expect(result.synthesizedDielectricThicknessMm).toBeCloseTo((4.75488 - copperMm) / 3, 6);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(4.75488, 6);
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'copper-thickness-rescaled',
      'dielectric-layers-synthesized',
    ]);
    expect(result.xml).toContain('thickness="0.00051892"');
    expect(result.xml).toContain('name="__MUSE_DIEL_1" layerFunction="DIELPREG"');
    expect(result.xml).toContain('layerOrGroupRef="__MUSE_DIEL_3"');
    const parsed = parseIpc2581Stackup(result.xml);
    expect(parsed?.orderedLayers.filter((layer) => layer.layerName.startsWith('__MUSE_DIEL_'))).toHaveLength(3);
    expect(parsed?.orderedLayers.reduce((sum, layer) => sum + (layer.thicknessMm ?? 0), 0)).toBeCloseTo(4.75488, 4);
    expect(result.diagnosticsText).toContain('Synthesized dielectric layers: 3');
  });

  it('synthesizes omitted dielectrics without rescaling correct inch copper', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'SIGNAL', side: 'TOP', thickness: 0.00138, features: true },
        { name: 'IN1', fn: 'PLANE', side: 'INTERNAL', thickness: 0.00138, features: true },
        { name: 'IN2', fn: 'PLANE', side: 'INTERNAL', thickness: 0.00138, features: true },
        { name: 'BOTTOM', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.00138, features: true },
      ],
      { units: 'INCH', overall: 0.062 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.synthesizedDielectricCount).toBe(3);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(0.062 * 25.4, 6);
    expect(result.xml).toContain('thickness="0.00138"');
  });
  it('is idempotent when dielectrics are omitted with too few copper layers to synthesize', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'SIGNAL', side: 'TOP', thickness: 0.00138, features: true },
        { name: 'BOT', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.00138, features: true },
        { name: 'BOT', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.00138, features: true },
      ],
      { units: 'INCH', overall: 0.062 },
    );
    const first = sanitizeIpc2581Stackup(xml);
    const second = sanitizeIpc2581Stackup(first.xml);
    expect(first.appliedScale).toBeNull();
    expect(second.xml).toBe(first.xml);
    expect(second.appliedScale).toBeNull();
  });
});
