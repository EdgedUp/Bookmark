import { describe, expect, it } from 'vitest';
import {
  analyzeIpc2581Conformance,
  applyConformanceRepairs,
  presetRepairSelection,
} from '../core/conformance';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { mmToUnit, parseIpcNumber, parseIpcUnit, unitToMm } from '../core/ipcUnits';
import {
  computeIgnoredRanges,
  decodeXmlEntities,
  escapeXmlAttribute,
  extractTagBlocks,
  findFirstTag,
  findTagEnd,
  forEachXmlTag,
  isOffsetIgnored,
  parseXmlAttrs,
  stripXmlPrefix,
} from '../core/ipcXmlScanner';

describe('ipcUnits', () => {
  it('parses canonical names and vendor aliases', () => {
    expect(parseIpcUnit('MM')).toBe('MILLIMETER');
    expect(parseIpcUnit('millimetre')).toBe('MILLIMETER');
    expect(parseIpcUnit('IN')).toBe('INCH');
    expect(parseIpcUnit('inches')).toBe('INCH');
    expect(parseIpcUnit('UM')).toBe('MICRON');
    expect(parseIpcUnit('µm')).toBe('MICRON');
    expect(parseIpcUnit('mils')).toBe('MIL');
    expect(parseIpcUnit('unknown', 'INCH')).toBe('INCH');
  });

  it('round-trips unit conversions and validates numbers', () => {
    for (const unit of ['MILLIMETER', 'INCH', 'MICRON', 'MIL'] as const) {
      expect(mmToUnit(unitToMm(1.6, unit), unit)).toBeCloseTo(1.6, 8);
    }
    expect(unitToMm(1, 'INCH')).toBeCloseTo(25.4, 8);
    expect(unitToMm(10, 'MIL')).toBeCloseTo(0.254, 8);
    expect(unitToMm(35, 'MICRON')).toBeCloseTo(0.035, 8);
    expect(parseIpcNumber(' 1.25 ')).toBe(1.25);
    expect(parseIpcNumber('NaN')).toBeNull();
    expect(parseIpcNumber('')).toBeNull();
    expect(parseIpcNumber(undefined)).toBeNull();
  });
});

describe('ipcXmlScanner', () => {
  it('decodes named, decimal, and hex entities and escapes attributes safely', () => {
    expect(decodeXmlEntities('A &amp; B &lt; C &gt; &quot;D&quot; &apos;E&apos;')).toBe('A & B < C > "D" \'E\'');
    expect(decodeXmlEntities('&#65;&#x42;&#x2022;')).toBe('AB•');
    expect(escapeXmlAttribute('a"b&c<d', '"')).toBe('a&quot;b&amp;c&lt;d');
    expect(escapeXmlAttribute("a'b&c", "'")).toBe('a&apos;b&amp;c');
    expect(stripXmlPrefix('ipc:Layer')).toBe('Layer');
    expect(stripXmlPrefix('Layer')).toBe('Layer');
  });

  it('skips comments, CDATA, and PIs, respects quotes with >, and handles namespaces', () => {
    const xml =
      '<?xml version="1.0"?>' +
      '<!-- <Layer name="FAKE_COMMENT"/> -->' +
      '<![CDATA[<Layer name="FAKE_CDATA"/>]]>' +
      '<ipc:IPC-2581>' +
      "<ipc:Layer name='TOP' note='a > b' layerFunction=\"CONDUCTOR\"/>" +
      '<ipc:Spec name="S1"><ipc:Spec name="INNER"/></ipc:Spec>' +
      '</ipc:IPC-2581>';

    const ignored = computeIgnoredRanges(xml);
    expect(ignored.length).toBe(3);
    expect(isOffsetIgnored(xml.indexOf('FAKE_COMMENT'), ignored)).toBe(true);
    expect(isOffsetIgnored(xml.indexOf('FAKE_CDATA'), ignored)).toBe(true);
    expect(isOffsetIgnored(xml.indexOf('TOP'), ignored)).toBe(false);

    const layers: string[] = [];
    forEachXmlTag(xml, (tok) => {
      if (!tok.isClose && tok.localName === 'Layer') {
        const attrs = parseXmlAttrs(tok.rawAttrs);
        layers.push(`${attrs.name}|${attrs.note}`);
      }
    });
    expect(layers).toEqual(['TOP|a > b']);

    const specs = extractTagBlocks(xml, 'Spec');
    expect(specs).toHaveLength(1);
    expect(specs[0]).toContain('INNER');

    const first = findFirstTag(xml, 'Layer');
    expect(first?.localName).toBe('Layer');
    expect(findTagEnd('<Tag a="1 > 2">', 0)).toBe(14);
    expect(findTagEnd('<Tag a="unterminated', 0)).toBe(-1);
  });
});

describe('ipcGeometryParser enhancements (arcs, polygons, multi-step)', () => {
  it('preserves arc center/clockwise, extracts copper polygons, and summarizes multiple steps', () => {
    const xml =
      '<IPC-2581>' +
      '<CadHeader units="MILLIMETER"/>' +
      '<Ecad><CadData>' +
      '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<Step name="panel">' +
      '<Component refDes="U1" packageRef="P1" layerRef="TOP"><Location x="1" y="2"/></Component>' +
      '<LayerFeature layerRef="TOP"><Set net="RF1"><Features>' +
      '<Arc startX="10" startY="0" endX="0" endY="10" centerX="0" centerY="0" clockwise="false"/>' +
      '<Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="5" y="0"/><PolyStepSegment x="5" y="5"/><PolyStepSegment x="0" y="5"/></Polygon>' +
      '</Features></Set></LayerFeature>' +
      '</Step>' +
      '<Step name="coupon">' +
      '<Component refDes="R1" packageRef="P2" layerRef="TOP"><Location x="20" y="20"/></Component>' +
      '<Component refDes="R2" packageRef="P2" layerRef="TOP"><Location x="22" y="20"/></Component>' +
      '</Step>' +
      '</CadData></Ecad></IPC-2581>';

    const geom = parseIpc2581Geometry(xml);
    expect(geom.traces).toHaveLength(1);
    expect(geom.traces[0].isArc).toBe(true);
    expect(geom.traces[0].centerX).toBe(0);
    expect(geom.traces[0].centerY).toBe(0);
    expect(geom.traces[0].clockwise).toBe(false);
    // Quarter circle of radius 10 mm -> ~15.708 mm
    expect(geom.traces[0].lengthMm).toBeCloseTo(Math.PI * 5, 3);

    expect(geom.polygons).toHaveLength(1);
    expect(geom.polygons?.[0].net).toBe('RF1');
    expect(geom.polygons?.[0].points).toHaveLength(4);

    // No Content StepRef: 'panel' is the richer root Step, so it is
    // selected and the coupon's components are excluded (P1-10).
    expect(geom.steps).toEqual([
      { name: 'panel', componentCount: 1, selected: true },
      { name: 'coupon', componentCount: 2 },
    ]);
    expect(geom.components.map((c) => c.refDes)).toEqual(['U1']);
  });
});

describe('2-layer stackup missing dielectric repair', () => {
  it('fills missing CORE dielectric thickness on a 2-layer board with plausible overallThickness', () => {
    const xml =
      '<IPC-2581><CadHeader units="MILLIMETER"/>' +
      '<Ecad><CadData>' +
      '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>' +
      '<Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>' +
      '<Stackup overallThickness="1.6"><StackupGroup name="G">' +
      '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>' +
      '<StackupLayer layerOrGroupRef="CORE" sequence="2"/>' +
      '<StackupLayer layerOrGroupRef="BOT" thickness="0.035" sequence="3"/>' +
      '</StackupGroup></Stackup>' +
      '<Step name="board">' +
      '<LayerFeature layerRef="TOP"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '<LayerFeature layerRef="BOT"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '</Step>' +
      '</CadData></Ecad></IPC-2581>';

    const res = sanitizeIpc2581Stackup(xml);
    expect(res.repaired).toBe(true);
    expect(res.repairedTotalThicknessMm).toBeCloseTo(1.6, 5);
    expect(parseIpc2581Stackup(res.xml).layersByName.CORE.thicknessMm).toBeCloseTo(1.53, 5);
  });
});

describe('IPC-2581 vendor-quirk corpus and fuzz resilience', () => {
  const corpus: Array<{ name: string; xml: string }> = [
    {
      name: 'KiCad Rev B single quotes + comment',
      xml: "<?xml version='1.0'?><!-- Exported by KiCad 8.0 --><IPC-2581 revision='B'><CadHeader units='MM'/><Ecad><CadData><Layer name='F.Cu' layerFunction='CONDUCTOR' side='TOP'/><Step name='s'/></CadData></Ecad></IPC-2581>",
    },
    {
      name: 'Altium Rev C PinRef casing quirk',
      xml: '<IPC-2581 revision="C"><!-- Altium Designer --><CadHeader units="MIL"/><Ecad><CadData><Layer name="Top" layerFunction="SIGNAL" side="TOP"/><Step name="s"><LogicalNet name="GND"><pinref Pin="1" ComponentRef="R1"/></LogicalNet></Step></CadData></Ecad></IPC-2581>',
    },
    {
      name: 'Cadence Allegro micron stackup + drill layer',
      xml: '<IPC-2581 revision="A"><!-- Cadence Allegro --><CadHeader units="MICRON"/><Ecad><CadData><Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/><Layer name="DRILL" layerFunction="DRILL" side="ALL"/><Stackup overallThickness="1600"><StackupGroup name="G"><StackupLayer layerOrGroupRef="TOP" thickness="35"/></StackupGroup></Stackup><Step name="s"/></CadData></Ecad></IPC-2581>',
    },
    {
      name: 'Mentor Xpedition escaped entities & CDATA',
      xml: '<IPC-2581><!-- Siemens EDA Xpedition --><CadHeader units="INCH"/><Ecad><CadData><![CDATA[<Layer name="GHOST"/>]]><Layer name="L1&amp;TOP" layerFunction="CONDUCTOR" side="TOP"/><Step name="s"/></CadData></Ecad></IPC-2581>',
    },
  ];

  for (const sample of corpus) {
    it(`handles ${sample.name} without throwing and preserves valid conformance preview`, () => {
      const compat = normalizeIpc2581Compatibility(sample.xml);
      const stackup = sanitizeIpc2581Stackup(compat.xml);
      expect(() => parseIpc2581Stackup(stackup.xml)).not.toThrow();
      expect(() => parseIpc2581Geometry(stackup.xml)).not.toThrow();
      const report = analyzeIpc2581Conformance(sample.xml);
      const selected = presetRepairSelection(report, 'safe');
      const preview = applyConformanceRepairs(sample.xml, selected, report);
      expect(typeof preview.xml).toBe('string');
      expect(preview.hashes.algorithm).toBe('fnv1a-32');
    });
  }

  it('never throws on malformed, truncated, or adversarial fuzz strings', () => {
    const fuzzInputs = [
      '',
      '<<<>>>',
      '<?xml',
      '<!-- unclosed comment <Layer name="X"/>',
      '<![CDATA[unclosed',
      '<IPC-2581><CadHeader units="MILLIMETER"><Spec name="a"><Property value="1',
      '<IPC-2581><Ecad><CadData><Stackup><StackupLayer/></Stackup><Layer name="L" layerFunction="DRILL"/></CadData></Ecad>',
      '<Tag a="1 > 2 > 3" b=\'x &amp; &#x41; &#99999999;\'>',
      'random garbage \u0000\uffff <Layer name="BAD" thickness="NaN" />',
      '<'.repeat(500) + '>'.repeat(500),
    ];

    for (const bad of fuzzInputs) {
      expect(() => normalizeIpc2581Compatibility(bad)).not.toThrow();
      expect(() => sanitizeIpc2581Stackup(bad)).not.toThrow();
      expect(() => parseIpc2581Stackup(bad)).not.toThrow();
      expect(() => parseIpc2581Geometry(bad)).not.toThrow();
      expect(() => analyzeIpc2581Conformance(bad)).not.toThrow();
    }
  });

  it('matches reference semantics for transformDrillPadsToHoles across tricky XML layouts', () => {
    // 1. Out-of-order CadHeader after DictionaryStandard with single quotes & comments.
    const outOfOrder = [
      '<IPC-2581><Ecad>',
      '<!-- <DictionaryStandard units="MICRON"><EntryStandard id="v1"><Circle diameter="999"/></EntryStandard></DictionaryStandard> -->',
      "<DictionaryStandard units='INCH'><EntryStandard id='v1'><Circle diameter='0.015'/><Thermal><Circle diameter='0.99'/></Thermal></EntryStandard></DictionaryStandard>",
      "<DictionaryStandard units='MM'><EntryStandard id='v2'><Circle diameter='0.508'/></EntryStandard></DictionaryStandard>",
      "<DictionaryStandard><EntryStandard id='v3'><Donut outerDiameter='5'><Circle diameter='5'/></Donut></EntryStandard></DictionaryStandard>",
      "<CadHeader units='INCH'/>",
      "<Layer name='D1' layerFunction='DRILL'/>",
      '<Step><LayerFeature layerRef="D1"><Set net="GND">',
      "<Pad><Location x='0.1' y='0.2'/><StandardPrimitiveRef id='v1'/></Pad>",
      "<Pad><Location x='0.3' y='0.4'/><StandardPrimitiveRef id='v2'/></Pad>",
      "<Pad><Location x='0.5' y='0.6'/><StandardPrimitiveRef id='v3'/></Pad>",
      '</Set></LayerFeature></Step></Ecad></IPC-2581>',
    ].join('\n');
    const res = normalizeIpc2581Compatibility(outOfOrder);
    expect(res.drillPadsRewritten).toBe(2);
    expect(res.xml).toContain('name="drill1" diameter="0.015"');
    expect(res.xml).toContain('name="drill2" diameter="0.02"');
    expect(res.xml).not.toContain('diameter="0.99"');
    expect(res.xml).not.toContain('diameter="5"');
    expect(res.xml).toContain("<StandardPrimitiveRef id='v3'/>");
    expect(res.xml.split('\n')).toHaveLength(outOfOrder.split('\n').length);

    // 2. Deterministic differential sweep across unit pairs & tag ordering.
    const unitPairs: Array<[string, number, string, number]> = [
      ['MM', 1, 'MM', 1],
      ['INCH', 25.4, 'MM', 1],
      ['MM', 1, 'MIL', 0.0254],
      ['MICRON', 0.001, 'MM', 1],
    ];
    for (const [hdrName, hdrMm, dictName, dictMm] of unitPairs) {
      for (const headerFirst of [true, false]) {
        const hdr = `<CadHeader units="${hdrName}"/>`;
        const dict = `<DictionaryStandard units="${dictName}"><EntryStandard id="p1"><Circle diameter="0.4"/><Contour><Circle diameter="40"/></Contour></EntryStandard></DictionaryStandard>`;
        const xml = `<IPC-2581><Ecad>${headerFirst ? hdr + dict : dict + hdr}<Layer name="DR" layerFunction="DRILL"/><Step><LayerFeature layerRef="DR"><Set net="N"><Pad><Location x="1" y="2"/><StandardPrimitiveRef id="p1"/></Pad></Set></LayerFeature></Step></Ecad></IPC-2581>`;
        const out = normalizeIpc2581Compatibility(xml);
        const expectedDia = (0.4 * dictMm) / hdrMm;
        const m = /<Hole\b[^>]*diameter="([^"]+)"/.exec(out.xml);
        expect(m, `${hdrName}/${dictName} headerFirst=${headerFirst}`).not.toBeNull();
        expect(Number(m![1])).toBeCloseTo(expectedDia, 9);
      }
    }
  });
});

describe('seeded deterministic mutation-based IPC-2581 fuzzing', () => {
  function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const BASE_BOARD =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<IPC-2581 revision="B">' +
    '<CadHeader units="MILLIMETER"/>' +
    '<Ecad><CadData>' +
    '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
    '<Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>' +
    '<Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>' +
    '<Stackup overallThickness="1.6"><StackupGroup name="G">' +
    '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>' +
    '<StackupLayer layerOrGroupRef="CORE" thickness="1.53" sequence="2"/>' +
    '<StackupLayer layerOrGroupRef="BOT" thickness="0.035" sequence="3"/>' +
    '</StackupGroup></Stackup>' +
    '<DictionaryStandard units="MILLIMETER"><EntryStandard id="p1"><Circle diameter="0.5"/></EntryStandard></DictionaryStandard>' +
    '<Step name="board">' +
    '<Package name="P1" type="OTHER"><Pin number="1" type="THROUGH"><Location x="0" y="0"/></Pin></Package>' +
    '<Component refDes="U1" packageRef="P1" layerRef="TOP"><Location x="1" y="2"/></Component>' +
    '<LogicalNet name="VCC"><PinRef pin="1" componentRef="U1"/></LogicalNet>' +
    '<LayerFeature layerRef="TOP"><Set net="VCC"><Pad><Location x="1" y="2"/><StandardPrimitiveRef id="p1"/></Pad></Set></LayerFeature>' +
    '</Step></CadData></Ecad></IPC-2581>';

  it('survives 80 seeded mutations (truncate, swap units, duplicate IDs, drop required refs) and always emits a diagnostic', async () => {
    const { preflightValidateIpc2581 } = await import('../utils/importErrors');
    const { buildImportReport } = await import('../core/importReport');
    const rng = mulberry32(0x2581c0de);
    const units = ['MILLIMETER', 'INCH', 'MICRON', 'MIL', 'FURLONG'];
    const refAttrs = ['layerRef="TOP"', 'packageRef="P1"', 'componentRef="U1"', 'layerOrGroupRef="CORE"'];
    const mutations = ['truncate', 'swap-units', 'duplicate-ids', 'drop-ref'] as const;

    for (let i = 0; i < 80; i += 1) {
      const kind = mutations[i % mutations.length];
      let mutated = BASE_BOARD;
      if (kind === 'truncate') {
        const cut = Math.max(1, Math.floor(rng() * (BASE_BOARD.length - 2)));
        mutated = BASE_BOARD.slice(0, cut);
      } else if (kind === 'swap-units') {
        const unit = units[Math.floor(rng() * units.length)];
        mutated = BASE_BOARD.replace(/units="[^"]+"/g, `units="${unit}"`);
        if (unit === 'MILLIMETER') {
          // Ensure a unit-mismatch diagnostic triggers against millimeter thickness.
          mutated = mutated.replace('overallThickness="1.6"', 'overallThickness="1600"');
        }
      } else if (kind === 'duplicate-ids') {
        mutated = BASE_BOARD
          .replace('id="p1"', 'id="p1" />' + '<EntryStandard id="p1"><Circle diameter="0.5"/></EntryStandard><X x="')
          .replace('<Component refDes="U1" packageRef="P1" layerRef="TOP"><Location x="1" y="2"/></Component>', '<Component refDes="U1" packageRef="P1" layerRef="TOP"><Location x="1" y="2"/></Component><Component refDes="U1" packageRef="P1" layerRef="TOP"><Location x="3" y="4"/></Component>');
        // Clean accidental stray tag quote for strict XML balance variants on even indices
        if (i % 8 === 2) {
          mutated = BASE_BOARD.replace(
            '<EntryStandard id="p1"><Circle diameter="0.5"/></EntryStandard>',
            '<EntryStandard id="p1"><Circle diameter="0.5"/></EntryStandard><EntryStandard id="p1"><Circle diameter="0.8"/></EntryStandard>',
          ).replace(
            '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>',
            '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/><StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>',
          );
        }
      } else {
        const attr = refAttrs[Math.floor(rng() * refAttrs.length)];
        mutated = BASE_BOARD.replace(attr, '');
      }

      const preflight = preflightValidateIpc2581(
        { name: `fuzz-${i}.xml`, size: mutated.length },
        mutated,
        mutated,
      );
      const compat = normalizeIpc2581Compatibility(mutated);
      const stackup = sanitizeIpc2581Stackup(compat.xml);
      expect(() => parseIpc2581Stackup(stackup.xml), `stackup seed=${i} kind=${kind}`).not.toThrow();
      expect(() => parseIpc2581Geometry(stackup.xml), `geometry seed=${i} kind=${kind}`).not.toThrow();
      const conf = analyzeIpc2581Conformance(mutated);
      const report = buildImportReport({
        boardName: `fuzz-${i}`,
        fileName: `fuzz-${i}.xml`,
        conversionDiagnostics: null,
        stackupSanitization: stackup,
        conformanceReport: conf,
        compatibility: {
          pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
          ordinalPinPackages: compat.ordinalPinPackages,
          ordinalPinsNormalized: compat.ordinalPinsNormalized,
          drillPrimitiveRefsUnresolved: compat.drillPrimitiveRefsUnresolved,
        },
      });

      const emittedDiagnostic =
        !preflight.ok ||
        conf.findings.length > 0 ||
        stackup.issues.length > 0 ||
        compat.drillPadsRewritten > 0 ||
        compat.drillPrimitiveRefsUnresolved > 0 ||
        compat.pinRefCaseNormalizations > 0 ||
        compat.ordinalPinsNormalized > 0 ||
        report.confidence !== 'High';
      expect(emittedDiagnostic, `expected diagnostic for mutation seed=${i} kind=${kind}`).toBe(true);
    }
  });
});

