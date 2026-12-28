import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleBoardParseRequest, type BoardParseWorkerResponse } from '../core/boardParseHandler';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import {
  computeIgnoredRanges,
  createXmlTokenStream,
  extractTagBlocks,
  findFirstTag,
  forEachXmlTag,
  forEachXmlToken,
  isXmlTokenStream,
  tokenStreamTagBlocks,
  type XmlTagToken,
} from '../core/ipcXmlScanner';

/**
 * Step 7a/7b equivalence gate: the shared token stream must reproduce the
 * pre-existing scanner behavior exactly, and each migrated parser
 * (stackup in 7a, geometry in 7b) must return identical output from a
 * raw string, from a pre-tokenized shared stream, and against
 * pre-migration snapshots.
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

const GEOMETRY_FIXTURES: Array<{ name: string; xml: string }> = [
  ...ADVERSARIAL,
  {
    // Dielectric-veto path: empty internal CONDUCTOR + FR-4 stackup entry.
    name: 'dielectric veto (empty internal FR-4)',
    xml:
      '<IPC-2581><CadHeader units="MILLIMETER"/><Ecad><CadData>' +
      '<Layer name="MID" layerFunction="CONDUCTOR" side="INTERNAL"/>' +
      '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<Stackup overallThickness="1.6"><StackupLayer layerOrGroupRef="MID" materialType="FR-4" thickness="0.2" sequence="1"/></Stackup>' +
      '<Step name="s"><LayerFeature layerRef="MID"></LayerFeature>' +
      '<LayerFeature layerRef="TOP"><Set net="N1"><Pad><Location x="1" y="2"/></Pad></Set></LayerFeature></Step>' +
      '</CadData></Ecad></IPC-2581>',
  },
  {
    // 'stackuplayer' substring only inside a comment: string path scans,
    // stream path early-outs on tokens; veto outcome must be identical.
    name: 'stackuplayer substring only in comment/CDATA/attribute',
    xml:
      '<!-- <StackupLayer layerOrGroupRef="MID" materialType="FR-4"/> -->' +
      '<IPC-2581><CadHeader units="INCH"/><Ecad><CadData>' +
      '<Layer name="MID" layerFunction="CONDUCTOR" side="INTERNAL" note="StackupLayer"/>' +
      '<Step name="s"><LayerFeature layerRef="MID"></LayerFeature></Step>' +
      '</CadData></Ecad></IPC-2581><![CDATA[<StackupLayer/>]]>',
  },
  {
    name: 'namespaced geometry with quoted >',
    xml:
      '<ipc:IPC-2581><ipc:CadHeader units="MM" note="a > b"/><ipc:Ecad><ipc:CadData>' +
      '<ipc:Layer name="F.Cu" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<ipc:Step name="s"><ipc:LayerFeature layerRef="F.Cu"><ipc:Set net="GND">' +
      '<ipc:Pad><ipc:Location x="3" y="4"/></ipc:Pad></ipc:Set></ipc:LayerFeature></ipc:Step>' +
      '</ipc:CadData></ipc:Ecad></ipc:IPC-2581>',
  },
];

describe('forEachXmlToken / findFirstTag stream equivalence (step 7b)', () => {
  it('iterates identical tokens from string and stream, honoring early stop', () => {
    for (const { name, xml } of GEOMETRY_FIXTURES) {
      const stream = createXmlTokenStream(xml);
      const fromString: XmlTagToken[] = [];
      const fromStream: XmlTagToken[] = [];
      forEachXmlToken(xml, (t) => { fromString.push(t); });
      forEachXmlToken(stream, (t) => { fromStream.push(t); });
      expect(fromStream, name).toEqual(fromString);

      const stopString: string[] = [];
      const stopStream: string[] = [];
      forEachXmlToken(xml, (t) => { stopString.push(t.localName); return stopString.length < 3; });
      forEachXmlToken(stream, (t) => { stopStream.push(t.localName); return stopStream.length < 3; });
      expect(stopStream, name).toEqual(stopString);

      for (const tag of ['CadHeader', 'Layer', 'StackupLayer', 'NoSuchTag']) {
        expect(findFirstTag(stream, tag), `${name} <${tag}>`).toEqual(findFirstTag(xml, tag));
      }
    }
  });
});

describe('parseIpc2581Geometry token-stream migration equivalence (step 7b)', () => {
  it('string input and shared-stream input return identical output on corpus fixtures', () => {
    for (const { name, xml } of GEOMETRY_FIXTURES) {
      expect(parseIpc2581Geometry(createXmlTokenStream(xml)), name).toEqual(parseIpc2581Geometry(xml));
    }
    // The veto fixture really exercises the veto in both paths.
    const veto = GEOMETRY_FIXTURES.find((f) => f.name.startsWith('dielectric veto'))!;
    expect(parseIpc2581Geometry(veto.xml).conductorLayers).not.toContain('MID');
    expect(parseIpc2581Geometry(createXmlTokenStream(veto.xml)).conductorLayers).not.toContain('MID');
    const commentOnly = GEOMETRY_FIXTURES.find((f) => f.name.startsWith('stackuplayer substring'))!;
    expect(parseIpc2581Geometry(createXmlTokenStream(commentOnly.xml)).conductorLayers).toContain('MID');
  });

  it('one shared stream feeds stackup + geometry identically to separate string parses (samples)', () => {
    const samplesDir = path.resolve(__dirname, '../../public/samples');
    for (const file of [
      'hand-written/minimal-2layer/minimal-2layer.xml',
      'altium-ldo-pcb/LDO-PCB.cvg',
      'kicad-blind-buried-vias/blind-buried-vias.xml',
      'kicad-miao/miao.xml',
    ]) {
      const xml = fs.readFileSync(path.join(samplesDir, file), 'utf8');
      const stream = createXmlTokenStream(xml);
      expect(parseIpc2581Stackup(stream), file).toEqual(parseIpc2581Stackup(xml));
      expect(JSON.stringify(parseIpc2581Geometry(stream)), file)
        .toBe(JSON.stringify(parseIpc2581Geometry(xml)));
    }
  }, 60_000);

  it('testcase10-RevC-Full.xml: geometry identical via string and shared stream', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    const stream = createXmlTokenStream(xml);
    const fromString = parseIpc2581Geometry(xml);
    const fromStream = parseIpc2581Geometry(stream);
    expect(JSON.stringify(fromStream)).toBe(JSON.stringify(fromString));
    // Pre-migration snapshot counts (string path, captured before step 7b).
    expect(fromString.unit).toBe('INCH');
    expect(fromString.traces).toHaveLength(27147);
    expect(fromString.pads).toHaveLength(38406);
    expect(fromString.holes).toHaveLength(1859);
    expect(fromString.components).toHaveLength(56);
    expect(parseIpc2581Stackup(stream)).toEqual(parseIpc2581Stackup(xml));
  }, 60_000);

  it('wired parseIpc handler output equals direct string-path parses', () => {
    for (const { name, xml } of GEOMETRY_FIXTURES) {
      const out: BoardParseWorkerResponse[] = [];
      handleBoardParseRequest({ id: 7, type: 'parseIpc', effectiveXmlText: xml }, (m) => out.push(m));
      const res = out[out.length - 1];
      expect(res.type, name).toBe('parseIpc');
      if (res.type === 'parseIpc') {
        expect(res.ipcStackup, name).toEqual(parseIpc2581Stackup(xml));
        expect(JSON.stringify(res.ipcGeometry), name).toBe(JSON.stringify(parseIpc2581Geometry(xml)));
      }
    }
  });
});

describe('computeIgnoredRanges without includes() pre-scans (prepare scan)', () => {
  // Verbatim pre-change implementation, kept as the equivalence oracle:
  // the production loop is unchanged, only the three full-document
  // includes() pre-scans were removed.
  function legacyIgnoredRanges(xml: string): Array<[number, number]> {
    if (!xml.includes('<!--') && !xml.includes('<![CDATA[') && !xml.includes('<?')) {
      return [];
    }
    const ranges: Array<[number, number]> = [];
    const len = xml.length;
    let i = 0;
    while (i < len) {
      const next = xml.indexOf('<', i);
      if (next < 0) break;
      const c1 = xml.charCodeAt(next + 1);
      if (c1 === 33) {
        if (xml.startsWith('<!--', next)) {
          const end = xml.indexOf('-->', next + 4);
          const stop = end < 0 ? len : end + 3;
          ranges.push([next, stop]);
          i = stop;
          continue;
        }
        if (xml.startsWith('<![CDATA[', next)) {
          const end = xml.indexOf(']]>', next + 9);
          const stop = end < 0 ? len : end + 3;
          ranges.push([next, stop]);
          i = stop;
          continue;
        }
      } else if (c1 === 63) {
        const end = xml.indexOf('?>', next + 2);
        const stop = end < 0 ? len : end + 2;
        ranges.push([next, stop]);
        i = stop;
        continue;
      }
      i = next + 1;
    }
    return ranges;
  }

  const ADVERSARIAL_IGNORED = [
    '',
    'no markup at all',
    '<IPC-2581><CadHeader units="MM"/></IPC-2581>',
    '<?xml version="1.0"?><IPC-2581/>',
    '<!-- unclosed comment <Layer/>',
    '<![CDATA[unclosed <Layer/>',
    '<?pi unclosed <Layer/>',
    '<!-- <?pi?> <![CDATA[x]]> --><Layer/><!--tail-->',
    '<![CDATA[<!-- fake --> <?pi?>]]><Layer/>',
    '<?pi <!-- fake --> ?><Layer/>',
    '<!DOCTYPE IPC-2581 [ <!ENTITY x "<!--"> ]><IPC-2581/>',
    '<Layer note="<!-- not a comment -->"/><Layer note="<?pi?>"/>',
    '<!----><!-----><!-->-->',
    '<<<>>><!--x--><![CDATA[y]]><?z?><',
    '<!--a--><!--b--><![CDATA[c]]><![CDATA[d]]><?e?><?f?>',
    '<![cdata[lowercase is not a marker]]><!--real-->',
    '< ? not a pi ?><!--real-->',
  ];

  it('matches the legacy implementation on adversarial inputs', () => {
    for (const xml of ADVERSARIAL_IGNORED) {
      expect(computeIgnoredRanges(xml), xml).toEqual(legacyIgnoredRanges(xml));
    }
    for (const { name, xml } of ADVERSARIAL) {
      expect(computeIgnoredRanges(xml), name).toEqual(legacyIgnoredRanges(xml));
    }
  });

  it('matches the legacy implementation on seeded fragment fuzz', () => {
    const fragments = [
      '<', '>', '<!--', '-->', '<![CDATA[', ']]>', '<?', '?>', '<Layer ',
      'name="x"', '--', '<!', '<![', 'a', '"', "'", '<!-->', '<!---->',
      '</Layer>', '<![CDATA', ']]', '?', '!', '-',
    ];
    let seed = 0x2581;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let trial = 0; trial < 2000; trial++) {
      let xml = '';
      const parts = 1 + Math.floor(rand() * 40);
      for (let p = 0; p < parts; p++) {
        xml += fragments[Math.floor(rand() * fragments.length)];
      }
      expect(computeIgnoredRanges(xml), xml).toEqual(legacyIgnoredRanges(xml));
    }
  });

  it('matches the legacy implementation on corpus samples and the 21 MB sample', () => {
    const samplesDir = path.resolve(__dirname, '../../public/samples');
    for (const file of [
      'hand-written/minimal-2layer/minimal-2layer.xml',
      'hand-written/user-models/user-models.xml',
      'altium-ldo-pcb/LDO-PCB.cvg',
      'kicad-blind-buried-vias/blind-buried-vias.xml',
      'kicad-miao/miao.xml',
      'testcase10-RevC-Full.xml',
    ]) {
      const xml = fs.readFileSync(path.join(samplesDir, file), 'utf8');
      expect(computeIgnoredRanges(xml), file).toEqual(legacyIgnoredRanges(xml));
    }
  }, 60_000);
});
