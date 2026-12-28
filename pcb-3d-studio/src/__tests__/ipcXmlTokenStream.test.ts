import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import {
  createXmlTokenStream,
  extractTagBlocks,
  forEachXmlTag,
  isXmlTokenStream,
  tokenStreamTagBlocks,
  type XmlTagToken,
} from '../core/ipcXmlScanner';

/**
 * Step 7a equivalence gate: the shared token stream must reproduce the
 * pre-existing scanner behavior exactly, and the one migrated parser
 * (stackup) must return identical output from a raw string, from a
 * pre-tokenized shared stream, and against pre-migration snapshots.
 */

const ADVERSARIAL: Array<{ name: string; xml: string }> = [
  { name: 'empty', xml: '' },
  { name: 'garbage', xml: '<<<>>><Stackup><StackupLayer/></Stackup>' },
  {
    name: 'comment/CDATA/PI fake tags',
    xml:
      '<?xml version="1.0"?><!-- <Stackup overallThickness="9"/> -->' +
      '<![CDATA[<CadHeader units="MIL"/>]]><?pi <Spec name="fake"/>?>' +
      '<IPC-2581><CadHeader units="INCH"/><Stackup overallThickness="0.062"/></IPC-2581>',
  },
  {
    name: 'nested same-name + self-closing inner',
    xml: '<Spec name="outer"><Spec name="inner"/><Spec name="inner2"></Spec></Spec><Spec name="second"/>',
  },
  {
    name: 'unclosed + stray close + crossing',
    xml: '</Stackup><CadHeader units="INCH"><Spec name="X"></CadHeader></Spec><Stackup><StackupLayer/></Stackup',
  },
  {
    name: 'namespace prefixes + case variants',
    xml:
      '<ipc:IPC-2581><ipc:CadHeader units="MM"><ipc:Spec name="S1"/></ipc:CadHeader>' +
      '<STACKUP><stackuplayer layerOrGroupRef="TOP"/></STACKUP></ipc:IPC-2581>',
  },
  {
    name: 'quoted > and single quotes',
    xml: `<CadHeader units='INCH' note="a > b"><Spec name='S > 1'/></CadHeader><Stackup whereMeasured='METAL > MASK'/>`,
  },
  {
    name: 'truncated final tag',
    xml: '<IPC-2581><CadHeader units="MILLIMETER"/><Stackup overallThickness="1.6"><StackupLayer layerOrGroupRef="TOP"',
  },
  {
    name: 'doctype + entities',
    xml: '<!DOCTYPE IPC-2581><IPC-2581><CadHeader units="MILLIMETER"><Spec name="A&amp;B"/></CadHeader></IPC-2581>',
  },
];

const STACKUP_FIXTURES: Array<{ name: string; xml: string }> = [
  ...ADVERSARIAL,
  {
    name: 'synthetic INCH stackup with specs',
    xml:
      '<IPC-2581><CadHeader units="INCH">' +
      '<Spec name="CU1OZ"><General type="MATERIAL"><Property text="1 oz Copper" value="1" unit="OZ"/></General></Spec>' +
      '<Spec name="FR4_SPEC"><General type="MATERIAL"><Property text="FR-4 High Tg"/><Property text="Dielectric Constant Er" value="4.2"/></General></Spec>' +
      '</CadHeader><Ecad><CadData><Stackup overallThickness="0.062" whereMeasured="METAL"><StackupGroup name="G1">' +
      '<StackupLayer layerOrGroupRef="TOP" thickness="0.0014" sequence="1"><SpecRef id="CU1OZ"/></StackupLayer>' +
      '<StackupLayer layerOrGroupRef="CORE" thickness="0.0592" sequence="2"><SpecRef id="FR4_SPEC"/></StackupLayer>' +
      '</StackupGroup></Stackup></CadData></Ecad></IPC-2581>',
  },
  {
    name: 'micron header, dielectric spec, comment/CDATA fakes',
    xml:
      '<?xml version="1.0"?><!-- <Stackup overallThickness="9"><StackupLayer layerOrGroupRef="FAKE" thickness="9"/></Stackup> -->' +
      '<![CDATA[<CadHeader units="MIL"/>]]>' +
      '<IPC-2581><CadHeader units=\'MICRON\'><Spec name="S1"><Dielectric type="DIELECTRIC_CONSTANT"><Property value="3.9"/></Dielectric><Property text="color: green"/></Spec></CadHeader>' +
      '<Ecad><CadData><Stackup overallThickness="1600"><StackupGroup name="G"><StackupLayer layerOrGroupRef="TOP" thickness="35" sequence="1"><SpecRef id="S1"/></StackupLayer></StackupGroup></Stackup></CadData></Ecad></IPC-2581>',
  },
  {
    name: 'KiCad-style single quotes',
    xml: "<?xml version='1.0'?><!-- Exported by KiCad 8.0 --><IPC-2581 revision='B'><CadHeader units='MM'/><Ecad><CadData><Layer name='F.Cu' layerFunction='CONDUCTOR' side='TOP'/><Step name='s'/></CadData></Ecad></IPC-2581>",
  },
  {
    name: 'unclosed header',
    xml: '<IPC-2581><CadHeader units="INCH"><Spec name="X">',
  },
];

describe('XmlTokenStream (step 7a shared tokenization)', () => {
  it('emits exactly the forEachXmlTag token sequence, with offsets into stream.xml', () => {
    for (const { name, xml } of ADVERSARIAL) {
      const stream = createXmlTokenStream(xml);
      const expected: XmlTagToken[] = [];
      forEachXmlTag(xml, (token) => {
        expected.push(token);
      });
      expect(stream.xml, name).toBe(xml);
      expect(stream.tokens, name).toEqual(expected);
      for (const token of stream.tokens) {
        expect(xml.slice(token.start, token.end), name).toBe(token.tagText);
      }
      expect(isXmlTokenStream(stream), name).toBe(true);
      expect(isXmlTokenStream(xml), name).toBe(false);
    }
  });

  it('tokenStreamTagBlocks is identical to legacy extractTagBlocks on adversarial corpus', () => {
    for (const { name, xml } of ADVERSARIAL) {
      const stream = createXmlTokenStream(xml);
      for (const tag of ['CadHeader', 'Stackup', 'Spec', 'StackupLayer', 'Layer', 'IPC-2581']) {
        expect(tokenStreamTagBlocks(stream, tag), `${name} <${tag}>`).toEqual(extractTagBlocks(xml, tag));
      }
    }
  });
});

describe('parseIpc2581Stackup token-stream migration equivalence', () => {
  it('string input and shared-stream input return identical output on corpus fixtures', () => {
    for (const { name, xml } of STACKUP_FIXTURES) {
      expect(parseIpc2581Stackup(createXmlTokenStream(xml)), name).toEqual(parseIpc2581Stackup(xml));
    }
  });

  it('matches the pre-migration snapshot for the synthetic INCH fixture', () => {
    const { xml } = STACKUP_FIXTURES.find((f) => f.name === 'synthetic INCH stackup with specs')!;
    // Snapshot captured from the pre-step-7a parser (extractTagBlocks path).
    expect(parseIpc2581Stackup(xml)).toEqual({
      unit: 'INCH',
      overallThicknessMm: 1.5748,
      whereMeasured: 'METAL',
      layersByName: {
        TOP: {
          layerName: 'TOP', thicknessMm: 0.035559999999999994, tolPlusMm: null, tolMinusMm: null,
          sequence: 1, materialType: null, specRefs: ['CU1OZ'], material: '1 oz Copper',
          copperWeightOz: 1, dielectricEr: null, color: null,
        },
        CORE: {
          layerName: 'CORE', thicknessMm: 1.50368, tolPlusMm: null, tolMinusMm: null,
          sequence: 2, materialType: null, specRefs: ['FR4_SPEC'], material: 'FR-4 High Tg',
          copperWeightOz: null, dielectricEr: 4.2, color: null,
        },
      },
      orderedLayers: [
        {
          layerName: 'TOP', thicknessMm: 0.035559999999999994, tolPlusMm: null, tolMinusMm: null,
          sequence: 1, materialType: null, specRefs: ['CU1OZ'], material: '1 oz Copper',
          copperWeightOz: 1, dielectricEr: null, color: null,
        },
        {
          layerName: 'CORE', thicknessMm: 1.50368, tolPlusMm: null, tolMinusMm: null,
          sequence: 2, materialType: null, specRefs: ['FR4_SPEC'], material: 'FR-4 High Tg',
          copperWeightOz: null, dielectricEr: 4.2, color: null,
        },
      ],
      specsByName: {
        CU1OZ: { name: 'CU1OZ', material: '1 oz Copper', copperWeightOz: 1 },
        FR4_SPEC: { name: 'FR4_SPEC', material: 'FR-4 High Tg', dielectricEr: 4.2 },
      },
    });
  });

  it('matches pre-migration snapshots on the bundled sample boards', () => {
    const samplesDir = path.resolve(__dirname, '../../public/samples');
    const cases = [
      { file: 'hand-written/minimal-2layer/minimal-2layer.xml', unit: 'MILLIMETER', overall: null, layers: 0, specs: 0 },
      { file: 'altium-ldo-pcb/LDO-PCB.cvg', unit: 'MILLIMETER', overall: 0.41148, layers: 21, specs: 0 },
      { file: 'kicad-blind-buried-vias/blind-buried-vias.xml', unit: 'MILLIMETER', overall: 2.439979, layers: 53, specs: 53 },
      { file: 'kicad-miao/miao.xml', unit: 'INCH', overall: 1.6001999999999998, layers: 9, specs: 9 },
    ] as const;
    for (const c of cases) {
      const xml = fs.readFileSync(path.join(samplesDir, c.file), 'utf8');
      const fromString = parseIpc2581Stackup(xml);
      expect(parseIpc2581Stackup(createXmlTokenStream(xml)), c.file).toEqual(fromString);
      expect(fromString.unit, c.file).toBe(c.unit);
      expect(fromString.overallThicknessMm, c.file).toBe(c.overall);
      expect(fromString.orderedLayers, c.file).toHaveLength(c.layers);
      expect(Object.keys(fromString.specsByName), c.file).toHaveLength(c.specs);
    }
  });

  it('testcase10-RevC-Full.xml: identical output via string and shared stream, matching pre-migration snapshot', () => {
    // Same bytes as pcb-3d-viewer/samples/testcase10-RevC-Full.xml (build copy).
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    const stream = createXmlTokenStream(xml);
    // Legacy block extraction vs token-stream block extraction, full document.
    for (const tag of ['CadHeader', 'Stackup']) {
      expect(tokenStreamTagBlocks(stream, tag), tag).toEqual(extractTagBlocks(xml, tag));
    }
    const fromString = parseIpc2581Stackup(xml);
    expect(parseIpc2581Stackup(stream)).toEqual(fromString);
    // Pre-migration snapshot (extractTagBlocks path, captured before step 7a).
    expect(fromString.unit).toBe('INCH');
    expect(fromString.overallThicknessMm).toBe(1.9430999999999998);
    expect(fromString.whereMeasured).toBe('METAL');
    expect(fromString.orderedLayers).toHaveLength(37);
    expect(Object.keys(fromString.specsByName)).toHaveLength(38);
    expect(fromString.orderedLayers[0]).toEqual({
      layerName: 'DIELECTRIC_INDEX_1', thicknessMm: 0.02032, tolPlusMm: 0, tolMinusMm: 0,
      sequence: 1, materialType: null, specRefs: ['SPEC_LAYER_DIELECTRIC_INDEX_1'],
      material: 'CONFORMAL_COAT', copperWeightOz: null, dielectricEr: 3, color: null,
    });
    expect(fromString.orderedLayers[36]).toEqual({
      layerName: 'DIELECTRIC_INDEX_37', thicknessMm: 0.02032, tolPlusMm: 0, tolMinusMm: 0,
      sequence: 37, materialType: null, specRefs: ['SPEC_LAYER_DIELECTRIC_INDEX_37'],
      material: 'CONFORMAL_COAT', copperWeightOz: null, dielectricEr: 3, color: null,
    });
    expect(fromString.layersByName.TOP.thicknessMm).toBe(0.0508);
    expect(fromString.layersByName.TOP.material).toBe('COPPER');
  }, 60_000);
});
