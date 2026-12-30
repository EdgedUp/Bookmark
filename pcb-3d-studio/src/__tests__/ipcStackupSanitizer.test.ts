import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';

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
    // Complete diagnostic counts: layers with no copper features
    // report 0, not null/blank.
    const byName = new Map(result.diagnosticLayers.map((l) => [l.layerName, l.featureCount]));
    expect(byName.get('TOP')).toBe(1);
    expect(byName.get('D1')).toBe(0);
    expect(byName.get('D2')).toBe(0);
    expect(byName.get('D3')).toBe(0);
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

  // --- P0-1 fail-safe guards: self-consistent boards are never rescaled ---

  it('does not rescale heavy copper consistent with overallThickness', () => {
    for (const copper of [0.7, 1.4, 2]) {
      const total = copper * 4 + 0.4 * 3;
      const xml = fourLayerBoard(0.4, { overall: total, copperThickness: copper });
      const result = sanitizeIpc2581Stackup(xml);
      expect(result.appliedScale, `copper ${copper}`).toBeNull();
      expect(result.xml, `copper ${copper}`).toBe(xml);
      expect(result.issues, `copper ${copper}`).toEqual([]);
      expect(result.repairedTotalThicknessMm).toBeCloseTo(total, 6);
    }
  });

  it('does not rescale copper above the heavy range when the total matches overall', () => {
    const xml = fourLayerBoard(0.4, { overall: 12.4, copperThickness: 2.8 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
  });

  it('does not rescale or synthesize over heavy copper with omitted dielectric', () => {
    const xml = syntheticBoard(
      [
        { name: 'L1', fn: 'SIGNAL', side: 'TOP', thickness: 0.7, features: true },
        { name: 'L2', fn: 'PLANE', side: 'INTERNAL', thickness: 0.7, features: true },
        { name: 'L3', fn: 'PLANE', side: 'INTERNAL', thickness: 0.7, features: true },
        { name: 'L4', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.7, features: true },
      ],
      { overall: 4 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.synthesizedDielectricCount).toBe(0);
    expect(result.xml).toBe(xml);
  });

  it('still repairs mixed mil copper beside plausible dielectric when total is inconsistent', () => {
    const withOverall = sanitizeIpc2581Stackup(
      fourLayerBoard(0.4, { overall: 1.34, copperThickness: 1.4 }),
    );
    expect(withOverall.issues.map((i) => i.code)).toContain('copper-thickness-rescaled');
    const withoutOverall = sanitizeIpc2581Stackup(
      fourLayerBoard(0.4, { copperThickness: 1.4 }),
    );
    expect(withoutOverall.appliedScale).toBe(0.0254);
    expect(parseIpc2581Stackup(withoutOverall.xml).layersByName.TOP.thicknessMm).toBeCloseTo(
      0.03556,
      5,
    );
  });

  it('warns and never rescales a thick board of plausible layers, with or without overall', () => {
    const layers: SyntheticLayer[] = [];
    for (let i = 0; i < 6; i += 1) {
      layers.push({
        name: `CU${i}`,
        fn: 'CONDUCTOR',
        side: i === 0 ? 'TOP' : i === 5 ? 'BOTTOM' : 'INTERNAL',
        thickness: 0.5,
        features: true,
      });
      if (i < 5) layers.push({ name: `D${i}`, fn: 'DIELCORE', side: 'INTERNAL', thickness: 5.4 });
    }
    // 6 x 0.5 copper + 5 x 5.4 dielectric = 30 mm, every layer plausible.
    for (const overall of [null, 30, 1.6]) {
      const xml = syntheticBoard(layers, { overall });
      const result = sanitizeIpc2581Stackup(xml);
      expect(result.appliedScale, `overall ${overall}`).toBeNull();
      expect(result.xml, `overall ${overall}`).toBe(xml);
      expect(result.repairedTotalThicknessMm).toBeCloseTo(30, 6);
      expect(result.issues.map((i) => i.code)).toContain('thick-stackup-warning');
    }
  });

  it('still repairs a thick board when overall proves a known unit ratio', () => {
    const layers: SyntheticLayer[] = [];
    for (let i = 0; i < 8; i += 1) {
      layers.push({
        name: `CU${i}`,
        fn: 'CONDUCTOR',
        side: i === 0 ? 'TOP' : i === 7 ? 'BOTTOM' : 'INTERNAL',
        thickness: 0.7,
        features: true,
      });
      if (i < 7) {
        layers.push({ name: `D${i}`, fn: 'DIELCORE', side: 'INTERNAL', thickness: 5.0057142857 });
      }
    }
    // Total 40.64 mm = 25.4 x the declared 1.6 mm overall.
    const result = sanitizeIpc2581Stackup(syntheticBoard(layers, { overall: 1.6 }));
    expect(result.appliedScale).toBeCloseTo(1 / 25.4, 9);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.6, 4);
    expect(result.issues.map((i) => i.code)).not.toContain('thick-stackup-warning');
  });

  it('does not halve duplicated stackup entries whose unique total matches overall', () => {
    const xml = fourLayerBoard(0.4, { overall: 1.34 }).replace(
      /<StackupLayer[^>]*><\/StackupLayer>/g,
      '$&$&',
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.rawTotalThicknessMm).toBeCloseTo(2.68, 6);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('duplicate-stackup-entries');
  });

  it('does not rescale heavy copper when only the deduped total matches overall', () => {
    const xml = fourLayerBoard(0.4, { overall: 4, copperThickness: 0.7 }).replace(
      /<StackupLayer[^>]*><\/StackupLayer>/g,
      '$&$&',
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('duplicate-stackup-entries');
  });

  it('does not upscale partial entries with individually plausible layers', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        { name: 'D1', fn: 'DIELCORE', side: 'INTERNAL', thickness: 0.4 },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 1.6 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('partial-stackup-entries');
  });

  it('does not upscale when declared copper/dielectric layers have no stackup entry', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        { name: 'D1', fn: 'DIELCORE', side: 'INTERNAL', thickness: 0.4 },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 1.6 },
    ).replace(
      '<Stackup ',
      '<Layer name="IN1" layerFunction="CONDUCTOR" side="INTERNAL"/>' +
        '<Layer name="D2" layerFunction="DIELPREG" side="INTERNAL"/>' +
        '<Layer name="IN2" layerFunction="CONDUCTOR" side="INTERNAL"/><Stackup ',
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('partial-stackup-entries');
  });

  it('diagnoses a declared dielectric with no entry instead of upscaling copper', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 1.6 },
    ).replace(
      '<Stackup ',
      '<Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/><Stackup ',
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('partial-stackup-entries');
  });

  it('repairs inch values under a millimetre header by the clear x25.4 factor', () => {
    // Overall also in inch values: both scale together.
    const inchOverall = sanitizeIpc2581Stackup(
      fourLayerBoard(0.0157, { overall: 0.062, copperThickness: 0.00138 }),
    );
    expect(inchOverall.appliedScale).toBe(25.4);
    expect(inchOverall.repairedTotalThicknessMm).toBeCloseTo(0.05262 * 25.4, 4);
    expect(inchOverall.xml).toContain('overallThickness="1.5748"');
    expect(inchOverall.issues.map((i) => i.code)).toContain('thickness-unit-rescaled');
    // Overall already correct in mm: scaled total must agree with it.
    const mmOverall = sanitizeIpc2581Stackup(
      fourLayerBoard(0.0157, { overall: 1.34, copperThickness: 0.00138 }),
    );
    expect(mmOverall.appliedScale).toBe(25.4);
    expect(mmOverall.xml).toContain('overallThickness="1.34"');
    // No overall at all: plausible scaled total + median copper suffice.
    const noOverall = sanitizeIpc2581Stackup(
      fourLayerBoard(0.0157, { copperThickness: 0.00138 }),
    );
    expect(noOverall.appliedScale).toBe(25.4);
    expect(parseIpc2581Stackup(noOverall.xml).layersByName.TOP.thicknessMm).toBeCloseTo(
      0.035052,
      5,
    );
  });

  it('repairs millimetre values under a micrometre-scale header by x1000', () => {
    const result = sanitizeIpc2581Stackup(
      fourLayerBoard(0.0004, { overall: 0.00134, copperThickness: 0.000035 }),
    );
    expect(result.appliedScale).toBe(1000);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.34, 4);
  });

  it('warns and leaves an implausibly thin stackup unscaled when no unit factor fits', () => {
    const xml = fourLayerBoard(0.0157, { overall: 0.2, copperThickness: 0.00138 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('thin-stackup-warning');
  });

  it('leaves legit thin flex untouched', () => {
    const flex = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.012, features: true },
        { name: 'D1', fn: 'DIELPREG', side: 'INTERNAL', thickness: 0.026 },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.012, features: true },
      ],
      { overall: 0.05 },
    );
    const flexResult = sanitizeIpc2581Stackup(flex);
    expect(flexResult.xml).toBe(flex);
    expect(flexResult.issues).toEqual([]);
    const flex4 = fourLayerBoard(0.02, { overall: 0.132, copperThickness: 0.018 });
    const flex4Result = sanitizeIpc2581Stackup(flex4);
    expect(flex4Result.xml).toBe(flex4);
    expect(flex4Result.issues).toEqual([]);
    // 9 um copper flex, self-consistent overall: thin but real.
    const ultraThin = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.009, features: true },
        { name: 'D1', fn: 'DIELPREG', side: 'INTERNAL', thickness: 0.04 },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.009, features: true },
      ],
      { overall: 0.058 },
    );
    const ultraThinResult = sanitizeIpc2581Stackup(ultraThin);
    expect(ultraThinResult.xml).toBe(ultraThin);
    expect(ultraThinResult.appliedScale).toBeNull();
  });

  // --- Review must-fixes on the fail-safe guards ---

  it('does not copper-crush partial heavy entries that fall short of overall', () => {
    // 4 x 0.7 copper + 3 x 0.4 dielectric = 4.0 mm vs 10 mm overall:
    // entries are partial, not mil copper beside mm dielectric.
    const xml = fourLayerBoard(0.4, { overall: 10, copperThickness: 0.7 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.rawTotalThicknessMm).toBeCloseTo(4, 6);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues.map((i) => i.code)).toContain('partial-stackup-entries');
  });

  it('does not crush very heavy copper when the scaled total misses overall', () => {
    // 4 x 2.8 copper + 3 x 0.4 dielectric = 12.4 mm vs 6 mm overall.
    // Copper-only x0.0254 would land at ~1.48 mm and candidate-global
    // x0.1 at 1.24 mm; neither is near the plausible overall, so the
    // board is left unscaled rather than crushed to fit a unit guess.
    const xml = fourLayerBoard(0.4, { overall: 6, copperThickness: 2.8 });
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.rawTotalThicknessMm).toBeCloseTo(12.4, 6);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(12.4, 6);
  });

  it('still repairs mixed mil copper when total exceeds overall and scaled total lands on it', () => {
    // 4 x 1.4 mil copper + 3 x 0.4 mm dielectric = 6.8 vs 1.34 overall;
    // copper-only x0.0254 lands at ~1.342, matching overall.
    const result = sanitizeIpc2581Stackup(
      fourLayerBoard(0.4, { overall: 1.34, copperThickness: 1.4 }),
    );
    expect(result.appliedScale).toBe(0.0254);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(1.34224, 5);
    expect(result.issues.map((i) => i.code)).toContain('copper-thickness-rescaled');
  });

  it('repairs huge dielectric beside 9 um copper instead of vetoing on thin copper', () => {
    // Thin copper alone is not a thin board: total/dielectric are huge
    // and the raw/overall ratio proves the mil unit mismatch.
    const mil = sanitizeIpc2581Stackup(
      fourLayerBoard(15.7, { overall: 1.34, copperThickness: 0.009 }),
    );
    expect(mil.rawTotalThicknessMm).toBeCloseTo(47.136, 6);
    expect(mil.appliedScale).toBeCloseTo(0.0254, 6);
    expect(mil.repairedTotalThicknessMm).toBeCloseTo(47.136 * 0.0254, 4);
    expect(mil.issues.map((i) => i.code)).not.toContain('thin-stackup-warning');
    const micrometre = sanitizeIpc2581Stackup(
      fourLayerBoard(400, { overall: 1.34, copperThickness: 0.009 }),
    );
    expect(micrometre.appliedScale).toBe(0.001);
    expect(micrometre.repairedTotalThicknessMm).toBeCloseTo(1.200036, 6);
    expect(micrometre.issues.map((i) => i.code)).not.toContain('thin-stackup-warning');
  });

  it('synthesizes omitted dielectric at scale 1 for heavy copper short of overall', () => {
    // 4 x 0.7 copper, dielectric omitted, 6 mm overall: gaps of
    // (6 - 2.8) / 3 = 1.0667 mm are plausible, so copper stays 0.7 mm
    // instead of being mil-crushed to make room for huge gaps.
    const xml = syntheticBoard(
      [
        { name: 'L1', fn: 'SIGNAL', side: 'TOP', thickness: 0.7, features: true },
        { name: 'L2', fn: 'PLANE', side: 'INTERNAL', thickness: 0.7, features: true },
        { name: 'L3', fn: 'PLANE', side: 'INTERNAL', thickness: 0.7, features: true },
        { name: 'L4', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.7, features: true },
      ],
      { overall: 6 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.synthesizedDielectricCount).toBe(3);
    expect(result.synthesizedDielectricThicknessMm).toBeCloseTo((6 - 2.8) / 3, 6);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(6, 6);
    expect(result.xml).toContain('thickness="0.7"');
    expect(result.issues.map((i) => i.code)).toEqual(['dielectric-layers-synthesized']);
  });

  it('leaves self-consistent 5 um copper flex unscaled', () => {
    // Total equals overall at 0.035 mm; 5 um copper is real flex, so
    // x25.4 needs stronger evidence than thinness alone.
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.005, features: true },
        { name: 'D1', fn: 'DIELPREG', side: 'INTERNAL', thickness: 0.025 },
        { name: 'BOT', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.005, features: true },
      ],
      { overall: 0.035 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.appliedScale).toBeNull();
    expect(result.xml).toBe(xml);
    expect(result.issues).toEqual([]);
  });

  it('recognizes rigid-flex dielectric functions instead of synthesizing fake FR-4', () => {
    const xml = syntheticBoard(
      [
        { name: 'COVER_TOP', fn: 'DIELCOVERLAY', side: 'TOP', thickness: 0.025 },
        { name: 'TOP', fn: 'SIGNAL', side: 'TOP', thickness: 0.018, features: true },
        { name: 'ADH1', fn: 'DIELADHESIVE', side: 'INTERNAL', thickness: 0.025 },
        { name: 'PWR', fn: 'POWER', side: 'INTERNAL', thickness: 0.018, features: true },
        { name: 'BASE', fn: 'DIELBASE', side: 'INTERNAL', thickness: 0.05 },
        { name: 'GND', fn: 'GROUND', side: 'INTERNAL', thickness: 0.018, features: true },
        { name: 'ADH2', fn: 'DIELADHESIVE', side: 'INTERNAL', thickness: 0.025 },
        { name: 'BOTTOM', fn: 'SIGNAL', side: 'BOTTOM', thickness: 0.018, features: true },
        { name: 'COVER_BOT', fn: 'DIELCOVERLAY', side: 'BOTTOM', thickness: 0.025 },
      ],
      { overall: 0.222 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.synthesizedDielectricCount).toBe(0);
    expect(result.xml).not.toContain('__MUSE_DIEL');
    expect(result.copperLayerCount).toBe(4);
    expect(result.dielectricLayerCount).toBe(5);
    expect(result.xml).toContain('name="COVER_TOP" layerFunction="DIELPREG"');
    expect(result.xml).toContain('name="ADH1" layerFunction="DIELPREG"');
    expect(result.xml).toContain('name="BASE" layerFunction="DIELCORE"');
    // POWER/GROUND are copper planes in both sanitizer and geometry.
    expect(result.xml).toContain('name="PWR" layerFunction="PLANE"');
    expect(result.xml).toContain('name="GND" layerFunction="PLANE"');
    expect(result.issues.map((i) => i.code)).not.toContain('dielectric-layers-synthesized');
    expect(result.issues.map((i) => i.code)).not.toContain('no-dielectric-layers');
    const geom = parseIpc2581Geometry(xml);
    expect(geom.conductorLayers).toEqual(['TOP', 'PWR', 'GND', 'BOTTOM']);
  });

  it('does not synthesize dielectric over unknown-function stackup entries', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'CONDUCTOR', side: 'TOP', thickness: 0.035, features: true },
        { name: 'X1', fn: 'FLEXFOO', side: 'INTERNAL', thickness: 0.2 },
        { name: 'IN1', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'X2', fn: 'FLEXFOO', side: 'INTERNAL', thickness: 0.2 },
        { name: 'IN2', fn: 'CONDUCTOR', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'X3', fn: 'FLEXFOO', side: 'INTERNAL', thickness: 0.2 },
        { name: 'BOTTOM', fn: 'CONDUCTOR', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.74 },
    );
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.synthesizedDielectricCount).toBe(0);
    expect(result.xml).not.toContain('__MUSE_DIEL');
  });

  it('geometry conductor classification is exact, not substring', () => {
    const xml = syntheticBoard(
      [
        { name: 'TOP', fn: 'SIGNAL', side: 'TOP', thickness: 0.035, features: true },
        { name: 'KEEPOUT', fn: 'SIGNAL_KEEPOUT', side: 'INTERNAL', thickness: 0.035 },
        { name: 'PWR', fn: 'POWER_PLANE', side: 'INTERNAL', thickness: 0.035, features: true },
        { name: 'BOTTOM', fn: 'GROUND', side: 'BOTTOM', thickness: 0.035, features: true },
      ],
      { overall: 0.14 },
    );
    expect(parseIpc2581Geometry(xml).conductorLayers).toEqual(['TOP', 'PWR', 'BOTTOM']);
  });

  const testcase10Path = [
    path.join(samplesDir, 'testcase10-RevC-Full.xml'),
    path.resolve(__dirname, '../../../pcb-3d-viewer/samples/testcase10-RevC-Full.xml'),
  ].find((candidate) => fs.existsSync(candidate));
  it.skipIf(!testcase10Path)(
    'leaves testcase10 sample thickness (1.9431 mm) unchanged',
    () => {
      const xml = fs.readFileSync(testcase10Path!, 'utf8');
      const result = sanitizeIpc2581Stackup(xml);
      expect(result.appliedScale).toBeNull();
      expect(result.overallThicknessMm).toBeCloseTo(1.9431, 4);
      expect(result.rawTotalThicknessMm).toBeCloseTo(1.9431, 4);
      expect(result.repairedTotalThicknessMm).toBeCloseTo(1.9431, 4);
    },
    60_000,
  );
});
