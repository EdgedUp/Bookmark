import { describe, expect, it } from 'vitest';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';

function board(packagePins: string, pinRefs: string): string {
  return [
    '<IPC-2581><Ecad><CadData><Step name="board">',
    `<Package name="RESC1106X84N" type="OTHER" pinOneOrientation="OTHER">${packagePins}</Package>`,
    '<Component refDes="R269" packageRef="RESC1106X84N" layerRef="TOP"/>',
    `<LayerFeature layerRef="TOP"><Set net="N1"><Pad>${pinRefs}</Pad></Set></LayerFeature>`,
    '</Step></CadData></Ecad></IPC-2581>',
  ].join('\n');
}

describe('normalizeIpc2581Compatibility', () => {
  it('returns canonical documents unchanged', () => {
    const xml = board(
      '<Pin number="1" name="1"/><Pin number="2" name="2"/>',
      '<PinRef pin="1" componentRef="R269"/><PinRef pin="2" componentRef="R269"/>',
    );
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.changed).toBe(false);
    expect(result.xml).toBe(xml);
  });

  it('normalizes PinRef element and attribute casing at the same length', () => {
    const xml = board(
      '<Pin number="1"/><Pin number="2"/>',
      '<pinref Pin="1" ComponentRef="R269"/><PINREF PIN="2" COMPONENTREF="R269"/>',
    );
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.pinRefCaseNormalizations).toBe(2);
    expect(result.xml).toContain('<PinRef pin="1" componentRef="R269"/>');
    expect(result.xml).toContain('<PinRef pin="2" componentRef="R269"/>');
    expect(result.xml.length).toBe(xml.length);
  });

  it('rewrites ordinal package pin numbers to the referenced names', () => {
    const xml = board(
      '<Pin number="0" name="1" type="SURFACE"/><Pin number="1" name="2" type="SURFACE"/>',
      '<PinRef pin="1" componentRef="R269"/><PinRef pin="2" componentRef="R269"/>',
    );
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.ordinalPinPackages).toBe(1);
    expect(result.ordinalPinsNormalized).toBe(2);
    expect(result.xml).toContain('<Pin number="1" name="1" type="SURFACE"/>');
    expect(result.xml).toContain('<Pin number="2" name="2" type="SURFACE"/>');
    expect(result.xml.length).toBe(xml.length);
  });

  it('handles decimal ordinals while preserving length', () => {
    const xml = board(
      '<Pin number="0.0" name="1"/><Pin number="1.0" name="2"/>',
      '<PinRef pin="1" componentRef="R269"/><PinRef pin="2" componentRef="R269"/>',
    );
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.xml).toContain('number="1"');
    expect(result.xml).toContain('number="2"');
    expect(result.xml).not.toContain('number="0.0"');
    expect(result.xml.length).toBe(xml.length);
  });

  it('keeps packages genuinely numbered from zero when referenced by number', () => {
    const xml = board(
      '<Pin number="0" name="1"/><Pin number="1" name="2"/>',
      '<PinRef pin="0" componentRef="R269"/><PinRef pin="1" componentRef="R269"/>',
    );
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.changed).toBe(false);
    expect(result.xml).toBe(xml);
  });

  it('does not rewrite unreferenced packages', () => {
    const xml = board('<Pin number="0" name="1"/><Pin number="1" name="2"/>', '');
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.changed).toBe(false);
    expect(result.xml).toBe(xml);
  });

  it('rewrites name-addressed pins beyond two terminals', () => {
    const pins = Array.from(
      { length: 12 },
      (_, i) => `<Pin number="${i}" name="${i + 1}"/>`,
    ).join('');
    const refs = Array.from(
      { length: 12 },
      (_, i) => `<PinRef pin="${i + 1}" componentRef="R269"/>`,
    ).join('');
    const xml = board(pins, refs);
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.ordinalPinsNormalized).toBe(12);
    expect(result.xml).toContain('<Pin number="10" name="10"/>');
    expect(result.xml).toContain('<Pin number="12" name="12"/>');
    // Pins 10-12 grow by one character each; no removable whitespace
    // exists in these compact tags, so length can grow slightly.
    expect(result.xml.length).toBeLessThanOrEqual(xml.length + 3);
  });

  it('rewrites drill-layer Pads to Hole for the converter', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="INCH"/>
      <DictionaryStandard units="INCH"><EntryStandard id="r20"><Circle diameter="0.02"/></EntryStandard></DictionaryStandard>
      <Layer name="d_1_28" layerFunction="DRILL"><Span fromLayer="top" toLayer="bot"/></Layer>
      <Step><LayerFeature layerRef="d_1_28"><Set net="GND" padUsage="VIA">
      <Pad>
      <Location x="1.5" y="1.75"/>
      <StandardPrimitiveRef id ="r20"/>
      </Pad>
      </Set><Set polarity="POSITIVE" geometry="mh_3581">
      <NonstandardAttribute name=".tooling_hole" type="BOOLEAN" value="true"/>
      <NonstandardAttribute name=".drill" type="STRING" value="non_plated"/>
      <Pad>
      <Location x="-0.075" y="3.135"/>
      <StandardPrimitiveRef id ="r20"/>
      </Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.xml).toContain('<Hole name="drill1" diameter="0.02" platingStatus="VIA" plusTol="0" minusTol="0" x="1.5" y="1.75"/>');
    expect(result.xml).toContain('platingStatus="NONPLATED"');
    expect(result.drillPlated).toBe(1);
    expect(result.drillNonPlated).toBe(1);
    expect(result.xml.split('\n')).toHaveLength(xml.split('\n').length);
  });

  it('ignores PinRef-looking text inside comments', () => {
    const xml = `<!-- <pinref Pin="1" ComponentRef="R269"/> -->${board(
      '<Pin number="1"/>',
      '<PinRef pin="1" componentRef="R269"/>',
    )}`;
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.changed).toBe(false);
    expect(result.xml).toBe(xml);
  });

  it('uses only the immediate first direct Circle child inside EntryStandard', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM">
        <EntryStandard id="via1"><Circle diameter="0.3"/><Thermal><Circle diameter="12.0"/></Thermal></EntryStandard>
        <EntryStandard id="donut1"><Donut outerDiameter="10.0" innerDiameter="0.3"><Circle diameter="10.0"/></Donut></EntryStandard>
      </DictionaryStandard>
      <Layer name="d_drill" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d_drill"><Set net="GND">
        <Pad><Location x="1" y="2"/><StandardPrimitiveRef id="via1"/></Pad>
        <Pad><Location x="3" y="4"/><StandardPrimitiveRef id="donut1"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const result = normalizeIpc2581Compatibility(xml);
    // Donut drill pad rewrites at innerDiameter (the drilled hole), never outer.
    expect(result.drillPadsRewritten).toBe(2);
    expect(result.xml).toContain('<Hole name="drill1" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="1" y="2"/>');
    expect(result.xml).toContain('<Hole name="drill2" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="3" y="4"/>');
    expect(result.xml).not.toContain('diameter="12"');
    expect(result.xml).not.toContain('diameter="10"');
  });

  it('resolves DictionaryStandard units per block and regardless of CadHeader order', () => {
    const xml = `<IPC-2581><Ecad>
      <DictionaryStandard units="INCH"><EntryStandard id="p_in"><Circle diameter="0.02"/></EntryStandard></DictionaryStandard>
      <DictionaryStandard units="MM"><EntryStandard id="p_mm"><Circle diameter="0.5"/></EntryStandard></DictionaryStandard>
      <DictionaryStandard><EntryStandard id="p_def"><Circle diameter="0.01"/></EntryStandard></DictionaryStandard>
      <CadHeader units="INCH"/>
      <Layer name='d_drill' layerFunction='DRILL'/>
      <!-- <Layer name="fake_drill" layerFunction="DRILL"/> -->
      <Step><LayerFeature layerRef='d_drill'><Set net="GND">
        <Pad><Location x='1' y='1'/><StandardPrimitiveRef id='p_in'/></Pad>
        <Pad><Location x='2' y='2'/><StandardPrimitiveRef id='p_mm'/></Pad>
        <Pad><Location x='3' y='3'/><StandardPrimitiveRef id='p_def'/></Pad>
      </Set></LayerFeature>
      <LayerFeature layerRef='fake_drill'><Set net="GND">
        <Pad><Location x='9' y='9'/><StandardPrimitiveRef id='p_in'/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.drillPadsRewritten).toBe(3);
    expect(result.xml).toContain('name="drill1" diameter="0.02"');
    expect(result.xml).toContain(`name="drill2" diameter="${0.5 / 25.4}"`);
    expect(result.xml).toContain('name="drill3" diameter="0.01"');
    expect(result.xml).not.toContain('name="drill4"');
  });
});

describe('drill scan length-gated tag dispatch (prepare scan)', () => {
  it('preserves case-variant, namespace, quoted->, and EntryStandard depth behavior', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM">
        <EntryStandard id="nested"><LongIrrelevantTagName><Circle diameter="9"/></LongIrrelevantTagName></EntryStandard>
        <EntryStandard id="direct"><CIRCLE diameter="0.3"/></EntryStandard>
      </DictionaryStandard>
      <LAYER name="d_drill" layerFunction="DRILL" note="a > b"/>
      <ipc:Layer name="ns_drill" layerFunction="DRILL"/>
      <Step>
      <layerfeature layerRef="d_drill"><Set net="GND">
        <Pad><Location x="1" y="2"/><StandardPrimitiveRef id="direct"/></Pad>
        <Pad><Location x="3" y="4"/><StandardPrimitiveRef id="nested"/></Pad>
      </Set></layerfeature>
      <ipc:LayerFeature layerRef="ns_drill"><Set net="GND">
        <Pad><Location x="5" y="6"/><StandardPrimitiveRef id="direct"/></Pad>
      </Set></ipc:LayerFeature>
      </Step></Ecad></IPC-2581>`;
    const result = normalizeIpc2581Compatibility(xml);
    // Direct CIRCLE primitive resolves; the nested one does not (first
    // child of its EntryStandard is the long irrelevant tag, whose
    // length is outside the dispatch gate but must still count depth).
    expect(result.drillPadsRewritten).toBe(2);
    expect(result.xml).toContain('<Hole name="drill1" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="1" y="2"/>');
    expect(result.xml).toContain('<Hole name="drill2" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="5" y="6"/>');
    expect(result.xml).not.toContain('name="drill3"');
    expect(result.xml).not.toMatch(/<Hole[^>]*diameter="9"/);
    expect(result.xml).toContain('<StandardPrimitiveRef id="nested"/>');
  });

  it('does not dispatch Unicode look-alike tag names as drill layers', () => {
    // No non-ASCII character lowercases to a letter in the dispatched
    // names, so look-alikes never registered a drill layer before the
    // length gate and must not now; the real Layer still does.
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM"><EntryStandard id="p"><Circle diameter="0.3"/></EntryStandard></DictionaryStandard>
      <Lay\u212Er name="u_drill" layerFunction="DRILL"/>
      <Layer name="d_drill" layerFunction="DRILL"/>
      <Step>
      <LayerFeature layerRef="u_drill"><Set net="GND">
        <Pad><Location x="9" y="9"/><StandardPrimitiveRef id="p"/></Pad>
      </Set></LayerFeature>
      <LayerFeature layerRef="d_drill"><Set net="GND">
        <Pad><Location x="1" y="2"/><StandardPrimitiveRef id="p"/></Pad>
      </Set></LayerFeature>
      </Step></Ecad></IPC-2581>`;
    const result = normalizeIpc2581Compatibility(xml);
    expect(result.drillPadsRewritten).toBe(1);
    expect(result.xml).toContain('<Hole name="drill1" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="1" y="2"/>');
  });
});

describe('drill-pad rewrite coverage + NPTH robustness (P1-12)', () => {
  it('oval/rect/user/inline/lowercase/namespaced pads rewrite; NPTH variants robust', () => {
    const xml = `<IPC-2581 xmlns:ipc="urn:x"><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM">
        <EntryStandard id="ov"><Oval width="1.2" height="0.6"/></EntryStandard>
        <EntryStandard id="rc"><RectCenter width="0.9" height="0.5"/></EntryStandard>
      </DictionaryStandard>
      <DictionaryUser units="MM"><EntryUser id="usr"><Circle diameter="0.4"/></EntryUser></DictionaryUser>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d">
        <Set net="GND"><Pad><Location x="1" y="1"/><StandardPrimitiveRef id="ov"/></Pad></Set>
        <Set net="GND"><NonstandardAttribute value="non-plated" name=".drill"/>
          <Pad><Location x="2" y="2"/><StandardPrimitiveRef id="rc"/></Pad></Set>
        <Set><NonstandardAttribute name=".drill" value="NPTH"/><Set net="X">
          <pad><location x="3" y="3"/><userprimitiveref id="usr"/></pad></Set></Set>
        <Set net="GND"><!-- <NonstandardAttribute name=".drill" value="non_plated"/> -->
          <ipc:Pad x="4" y="4"><ipc:Circle diameter="0.35"/></ipc:Pad></Set>
        <Set net="GND"><NonstandardAttribute name=".tooling_hole" value="1"/>
          <Pad x="5" y="5"><Oval width="2" height="0.8"/></Pad></Set>
      </LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(5);
    expect(r.drillNonPlated).toBe(3);
    expect(r.drillPlated).toBe(2);
    expect(r.xml).toContain('diameter="0.6" platingStatus="VIA"');
    expect(r.xml).toContain('diameter="0.5" platingStatus="NONPLATED"');
    expect(r.xml).toContain('diameter="0.4" platingStatus="NONPLATED"');
    expect(r.xml).toContain('diameter="0.35" platingStatus="VIA"');
    expect(r.xml).toContain('diameter="0.8" platingStatus="NONPLATED"');
  });
});

describe('drill rewrite linear scan + traps', () => {
  const head = `<IPC-2581><Ecad><CadHeader units="MM"/>
    <DictionaryStandard units="MM"><EntryStandard id="p"><Circle diameter="0.3"/></EntryStandard></DictionaryStandard>`;
  it('many drill pads: exact output, no quadratic prefix rescan', () => {
    const n = 12000;
    const pads = Array.from({ length: n }, (_, i) =>
      `<Pad><Location x="${i}" y="${i + 1}"/><StandardPrimitiveRef id="p"/></Pad>`).join('');
    const xml = `${head}<Layer name="d" layerFunction="DRILL"/><Step><LayerFeature layerRef="d"><Set net="GND">${pads}</Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const t0 = performance.now();
    const r = normalizeIpc2581Compatibility(xml);
    const elapsed = performance.now() - t0;
    expect(r.drillPadsRewritten).toBe(n);
    expect(r.drillPlated).toBe(n);
    expect(r.xml).toContain('<Hole name="drill1" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="0" y="1"/>');
    expect(r.xml).toContain(`<Hole name="drill${n}" diameter="0.3" platingStatus="VIA" plusTol="0" minusTol="0" x="${n - 1}" y="${n}"/>`);
    expect(r.xml).not.toContain('<Pad>');
    // Generous bound: the old per-pad prefix rescan is quadratic in
    // section size and takes orders of magnitude longer at this n.
    expect(elapsed).toBeLessThan(4000);
  });
  it('comment/CDATA Pad traps, invalid coords, NPTH positions, late drill layer', () => {
    const xml = `${head}<Step><LayerFeature layerRef="d">
      <Set net="GND"><!-- <Pad><Location x="9" y="9"/><StandardPrimitiveRef id="p"/></Pad> -->
        <![CDATA[<Pad><Location x="8" y="8"/><StandardPrimitiveRef id="p"/></Pad>]]>
        <Pad><Location x="abc" y="1"/><StandardPrimitiveRef id="p"/></Pad>
        <Pad><Location x="1" y=""/><StandardPrimitiveRef id="p"/></Pad>
        <Pad><!-- <Location x="7" y="7"/> --><Location x="2" y="2"/><StandardPrimitiveRef id="p"/></Pad>
      </Set>
      <Set><Pad><Location x="3" y="3"/><StandardPrimitiveRef id="p"/></Pad>
        <NonstandardAttribute name=".drill" value="non_plated"/></Set>
      <Set><Pad .drill="NPTH"><Location x="4" y="4"/><StandardPrimitiveRef id="p"/></Pad></Set>
      <Set><Pad><NonstandardAttribute name=".tooling_hole" value="true"/><Location x="5" y="5"/><StandardPrimitiveRef id="p"/></Pad></Set>
      </LayerFeature></Step>
      <Layer name="d" layerFunction="DRILL"/></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(4);
    expect(r.drillNonPlated).toBe(3);
    expect(r.drillPlated).toBe(1);
    expect(r.xml).toContain('x="2" y="2"');
    expect(r.xml).not.toContain('x="7"');
    expect(r.xml).toContain('x="abc"'); // invalid coord pad left untouched
    expect(r.xml).toContain('<!-- <Pad>'); // comment preserved verbatim
  });
});

describe('drill primitive namespaces + dictionary stack + scanner shapes', () => {
  it('same id in DictionaryStandard and DictionaryUser resolves strictly by ref kind', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM"><EntryStandard id="p1"><Circle diameter="0.3"/></EntryStandard></DictionaryStandard>
      <DictionaryUser units="MM"><EntryUser id="p1"><Circle diameter="0.8"/></EntryUser></DictionaryUser>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad><Location x="1" y="1"/><StandardPrimitiveRef id="p1"/></Pad>
        <Pad><Location x="2" y="2"/><UserPrimitiveRef id="p1"/></Pad>
        <Pad x="3" y="3" standardPrimitiveRef="p1"/>
        <Pad x="4" y="4" userPrimitiveRef="p1"/>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(4);
    expect(r.drillPrimitiveRefsUnresolved).toBe(0);
    expect(r.xml).toContain('name="drill1" diameter="0.3"');
    expect(r.xml).toContain('name="drill2" diameter="0.8"');
    expect(r.xml).toContain('name="drill3" diameter="0.3"');
    expect(r.xml).toContain('name="drill4" diameter="0.8"');
  });

  it('unresolved ref never falls back across namespaces or to inline shape', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryUser units="MM"><EntryUser id="only-user"><Circle diameter="0.8"/></EntryUser></DictionaryUser>
      <DictionaryStandard units="MM"><EntryStandard id="only-std"><Circle diameter="0.3"/></EntryStandard></DictionaryStandard>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad><Location x="1" y="1"/><StandardPrimitiveRef id="only-user"/><Circle diameter="0.35"/></Pad>
        <Pad><Location x="2" y="2"/><UserPrimitiveRef id="only-std"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(0);
    expect(r.drillPrimitiveRefsUnresolved).toBe(2);
    expect(r.xml).toContain('<StandardPrimitiveRef id="only-user"/>');
    expect(r.xml).toContain('<UserPrimitiveRef id="only-std"/>');
    expect(r.xml).not.toContain('<Hole');
  });

  it('nested, mismatched, and self-closing dictionaries preserve outer unit', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="INCH">
        <DictionaryUser units="MM"></DictionaryUser>
        <EntryStandard id="nested"><Circle diameter="0.02"/></EntryStandard>
      </DictionaryStandard>
      <DictionaryStandard units="INCH">
        </DictionaryUser>
        <EntryStandard id="mismatched"><Circle diameter="0.02"/></EntryStandard>
      </DictionaryStandard>
      <DictionaryStandard units="INCH">
        <DictionaryUser units="MM"/>
        <EntryStandard id="selfclosing"><Circle diameter="0.02"/></EntryStandard>
      </DictionaryStandard>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad><Location x="1" y="1"/><StandardPrimitiveRef id="nested"/></Pad>
        <Pad><Location x="2" y="2"/><StandardPrimitiveRef id="mismatched"/></Pad>
        <Pad><Location x="3" y="3"/><StandardPrimitiveRef id="selfclosing"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(3);
    expect(r.xml).toContain('name="drill1" diameter="0.508"');
    expect(r.xml).toContain('name="drill2" diameter="0.508"');
    expect(r.xml).toContain('name="drill3" diameter="0.508"');
  });

  it('mismatched dictionary close does not splice the inner dictionary', () => {
    // DictionaryStandard > DictionaryUser, then </DictionaryStandard>
    // while DictionaryUser is innermost: the mismatched close is
    // ignored, so the following EntryUser still resolves in the user
    // dictionary's INCH units (0.02 in = 0.508 mm), not the header MM.
    // Proper closes then unwind both frames.
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM">
        <DictionaryUser units="INCH">
        </DictionaryStandard>
        <EntryUser id="u"><Circle diameter="0.02"/></EntryUser>
        </DictionaryUser>
      </DictionaryStandard>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad><Location x="1" y="1"/><UserPrimitiveRef id="u"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(1);
    expect(r.drillPrimitiveRefsUnresolved).toBe(0);
    expect(r.xml).toContain('name="drill1" diameter="0.508"');
  });

  it('mismatched entry close does not splice the inner entry', () => {
    // EntryStandard > EntryUser, then </EntryStandard> while EntryUser
    // is innermost: ignored, so the Circle that follows is still the
    // user entry's first shape child. Proper closes unwind both.
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM">
        <EntryStandard id="outer">
          <EntryUser id="inner">
          </EntryStandard>
          <Circle diameter="0.8"/>
          </EntryUser>
        </EntryStandard>
      </DictionaryStandard>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad><Location x="1" y="1"/><UserPrimitiveRef id="inner"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(1);
    expect(r.drillPrimitiveRefsUnresolved).toBe(0);
    expect(r.xml).toContain('name="drill1" diameter="0.8"');
  });

  it('quoted > in shape/ref attributes does not truncate tags; comment shapes ignored', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryStandard units="MM"><EntryStandard id="p1"><Circle diameter="0.3"/></EntryStandard></DictionaryStandard>
      <Layer name="d" layerFunction="DRILL"/>
      <Step><LayerFeature layerRef="d"><Set net="GND">
        <Pad x="1" y="1"><!-- <Circle diameter="9"/> --><Circle note="a > b" diameter="0.35"/></Pad>
        <Pad><Location x="2" y="2"/><StandardPrimitiveRef note="a > b" id="p1"/></Pad>
      </Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const r = normalizeIpc2581Compatibility(xml);
    expect(r.drillPadsRewritten).toBe(2);
    expect(r.xml).toContain('name="drill1" diameter="0.35"');
    expect(r.xml).toContain('name="drill2" diameter="0.3"');
    expect(r.xml).not.toContain('diameter="9"');
  });
});
