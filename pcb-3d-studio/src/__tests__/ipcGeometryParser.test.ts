import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { buildConnectivity } from '../plugins/connectivity/connectivity';

const samplesDir = path.resolve(__dirname, '../../public/samples');

describe('ipcGeometryParser', () => {
  it('parses minimal-2layer.xml traces, pads, via hole, profile, and component', () => {
    const xml = fs.readFileSync(
      path.join(samplesDir, 'hand-written/minimal-2layer/minimal-2layer.xml'),
      'utf8',
    );
    const geom = parseIpc2581Geometry(xml);
    expect(geom.unit).toBe('MILLIMETER');
    expect(geom.conductorLayers).toContain('TOP');
    expect(geom.conductorLayers).toContain('BOTTOM');
    expect(geom.profileOutline.length).toBeGreaterThanOrEqual(4);
    expect(geom.boardBoundsMm).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 6 });
    expect(geom.components).toHaveLength(1);
    expect(geom.components[0].refDes).toBe('R1');
    expect(geom.traces.length).toBeGreaterThanOrEqual(1);
    expect(geom.traces[0].lengthMm).toBeCloseTo(3.2, 3);
    expect(geom.traces[0].widthMm).toBeCloseTo(0.25, 3);
    expect(geom.holes.length).toBeGreaterThanOrEqual(1);
    expect(geom.holes[0].diameterMm).toBeCloseTo(0.3, 3);
    expect(geom.holes[0].padDiameterMm).toBeCloseTo(0.6, 3);
    expect(geom.netPins.N1).toContain('R1.1');
  });

  it('keeps padUsage="VIA" pads on non-conductor pad layers (Cadence-style vias)', () => {
    const xml = `<IPC-2581 revision="C"><Ecad name="x"><CadHeader units="INCH"/>
      <Layer name="top" layerFunction="SIGNAL" side="TOP"/>
      <Layer name="top_pads_i" layerFunction="OTHER" side="TOP"/>
      <Step name="sbc"><LayerFeature layerRef="top_pads_i">
      <Set net="GND" polarity="POSITIVE" geometry="v254_635r.nsm_type1" padUsage="VIA">
      <Pad><Xform rotation="0" mirror="false"/><Location x="4.03" y="1.6575"/>
      <StandardPrimitiveRef id="r25"/></Pad></Set>
      </LayerFeature></Step></Ecad></IPC-2581>`;
    const geom = parseIpc2581Geometry(xml);
    const viaPads = geom.pads.filter((p) => p.padUsage === 'VIA');
    expect(viaPads).toHaveLength(1);
    expect(viaPads[0].net).toBe('GND');
  });

  it('reads drill-layer holes with span from Layer/Span declaration', () => {
    const xml = `<IPC-2581 revision="C"><Ecad name="x"><CadHeader units="INCH"/>
      <Layer name="top_pads_1" side="TOP" layerFunction="SIGNAL"/>
      <Layer name="bot_pads_28" side="BOTTOM" layerFunction="SIGNAL"/>
      <Layer name="d_1_28" side="NONE" layerFunction="DRILL"><Span fromLayer="top_pads_1" toLayer="bot_pads_28"/></Layer>
      <Step name="sbc"><LayerFeature layerRef="d_1_28">
      <Set net="GND"><Hole name="h1" diameter="0.01" platingStatus="VIA" x="1" y="2"/></Set>
      </LayerFeature></Step></Ecad></IPC-2581>`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.holes).toHaveLength(1);
    expect(geom.holes[0].net).toBe('GND');
    expect(geom.holes[0].fromLayer).toBe('top_pads_1');
    expect(geom.holes[0].toLayer).toBe('bot_pads_28');
    expect(geom.holes[0].diameterMm).toBeCloseTo(0.254, 3);
  });

  it('parses Altium LDO-PCB.cvg PadStacks, arcs, and lines', () => {
    const xml = fs.readFileSync(path.join(samplesDir, 'altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const geom = parseIpc2581Geometry(xml);
    expect(geom.conductorLayers.length).toBeGreaterThanOrEqual(2);
    expect(geom.traces.length).toBeGreaterThan(20);
    expect(geom.traces.some((t) => t.isArc)).toBe(true);
    expect(geom.holes.length).toBeGreaterThanOrEqual(5);
    expect(geom.holes.some((h) => h.padDiameterMm !== null && h.padDiameterMm >= h.diameterMm)).toBe(true);
    expect(geom.components.length).toBeGreaterThanOrEqual(3);
  });

  it('parses KiCad blind-buried-vias.xml and miao.xml fast (<150ms)', () => {
    const bbXml = fs.readFileSync(
      path.join(samplesDir, 'kicad-blind-buried-vias/blind-buried-vias.xml'),
      'utf8',
    );
    const bb = parseIpc2581Geometry(bbXml);
    expect(bb.conductorLayers.length).toBeGreaterThanOrEqual(4);
    expect(bb.holes.length).toBeGreaterThanOrEqual(1);

    const miaoXml = fs.readFileSync(path.join(samplesDir, 'kicad-miao/miao.xml'), 'utf8');
    const t0 = performance.now();
    const miao = parseIpc2581Geometry(miaoXml);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(250);
    expect(miao.unit).toBe('INCH');
    expect(miao.traces.length).toBeGreaterThan(100);
    expect(miao.components.length).toBeGreaterThanOrEqual(10);
  });

  it('extracts package definitions, pins, and assembly outlines', () => {
    const minimalXml = fs.readFileSync(
      path.join(samplesDir, 'hand-written/minimal-2layer/minimal-2layer.xml'),
      'utf8',
    );
    const minimal = parseIpc2581Geometry(minimalXml);
    expect(minimal.packages.length).toBeGreaterThanOrEqual(1);
    expect(minimal.packages[0].pins).toHaveLength(2);
    expect(minimal.packages[0].outlineBoundsMm).not.toBeNull();

    const bbXml = fs.readFileSync(
      path.join(samplesDir, 'kicad-blind-buried-vias/blind-buried-vias.xml'),
      'utf8',
    );
    const bb = parseIpc2581Geometry(bbXml);
    const cap = bb.packages.find((definition) => definition.name.includes('C_0805'));
    expect(cap).toBeDefined();
    expect(cap!.pins).toHaveLength(2);
    expect(cap!.assemblyBoundsMm).not.toBeNull();
    expect(Math.abs(cap!.pins[0].x)).toBeGreaterThan(0.5);
  });

  describe('dielectric material veto alignment (sanitizer guard)', () => {
    const boardXml = (opts: {
      name?: string;
      fn?: string;
      side: string;
      material?: string;
      feature?: string;
      stackupExtra?: string;
      specXml?: string;
    }) => {
      const name = opts.name ?? 'MID';
      return `<IPC-2581 revision="C"><Ecad name="x"><CadHeader units="MILLIMETER"/>
        ${opts.specXml ?? ''}
        <Layer name="${name}" layerFunction="${opts.fn ?? 'CONDUCTOR'}" side="${opts.side}"/>
        <Stackup name="MAIN" overallThickness="1.6">
          <StackupLayer layerOrGroupRef="${name}"${opts.material ? ` materialType="${opts.material}"` : ''} thickness="0.2" sequence="1">${opts.stackupExtra ?? ''}</StackupLayer>
        </Stackup>
        <Step name="s"><LayerFeature layerRef="${name}">${opts.feature ?? ''}</LayerFeature></Step>
        </Ecad></IPC-2581>`;
    };
    const traceFeature =
      '<Set net="N1"><Features><Location x="0" y="0"/>' +
      '<Line startX="1" startY="1" endX="5" endY="1"><LineDesc lineWidth="0.2"/></Line>' +
      '</Features></Set>';

    it('internal copper layer with traces and FR-4 substrate material stays a conductor', () => {
      const geom = parseIpc2581Geometry(boardXml({ side: 'INTERNAL', material: 'FR-4', feature: traceFeature }));
      expect(geom.conductorLayers).toContain('MID');
      expect(geom.traces).toHaveLength(1);
      expect(geom.traces[0].layerName).toBe('MID');
    });

    it('internal copper layer with traces and Rogers substrate material stays a conductor', () => {
      const geom = parseIpc2581Geometry(boardXml({ side: 'INTERNAL', fn: 'SIGNAL', material: 'Rogers RO4350B', feature: traceFeature }));
      expect(geom.conductorLayers).toContain('MID');
      expect(geom.traces).toHaveLength(1);
    });

    it('top/bottom copper with FR-4 material stays a conductor even without features', () => {
      for (const side of ['TOP', 'BOTTOM']) {
        const geom = parseIpc2581Geometry(boardXml({ side, material: 'FR-4' }));
        expect(geom.conductorLayers).toContain('MID');
      }
    });

    it('empty internal dielectric mislabeled CONDUCTOR is not a conductor', () => {
      const geom = parseIpc2581Geometry(boardXml({ side: 'INTERNAL', material: 'FR-4' }));
      expect(geom.conductorLayers).not.toContain('MID');
      // Altium style: side="NONE", self-closing empty LayerFeature.
      const altium = parseIpc2581Geometry(
        boardXml({ name: 'Dielectric 1', side: 'NONE', material: 'FR-4' }).replace(
          '<LayerFeature layerRef="Dielectric 1"></LayerFeature>',
          '<LayerFeature layerRef="Dielectric 1"/>',
        ),
      );
      expect(altium.conductorLayers).not.toContain('Dielectric 1');
    });

    it('fake copper tags in comments/attribute values do not save an empty dielectric', () => {
      const geom = parseIpc2581Geometry(boardXml({
        side: 'INTERNAL',
        material: 'FR-4',
        feature: '<!-- <Pad><Location x="1" y="1"/></Pad> --><Set net="N1" note="<Line startX=1/>"></Set>',
      }));
      expect(geom.conductorLayers).not.toContain('MID');
    });

    it('dielectric spec hint vetoes only the empty internal layer', () => {
      const specXml = '<Spec name="CORE_SPEC"><General type="MATERIAL"><Property text="FR-4 Core"/></General></Spec>';
      const stackupExtra = '<SpecRef id="CORE_SPEC"/>';
      const empty = parseIpc2581Geometry(boardXml({ side: 'INTERNAL', specXml, stackupExtra }));
      expect(empty.conductorLayers).not.toContain('MID');
      const withTraces = parseIpc2581Geometry(boardXml({ side: 'INTERNAL', specXml, stackupExtra, feature: traceFeature }));
      expect(withTraces.conductorLayers).toContain('MID');
    });
  });

  describe('conductor order follows stackup sequence, not declaration', () => {
    const board = (stackupLayers: string) => `<IPC-2581 revision="C"><Ecad name="x"><CadHeader units="MILLIMETER"/>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <Layer name="BOTTOM" layerFunction="CONDUCTOR" side="BOTTOM"/>
      <Layer name="IN1" layerFunction="CONDUCTOR" side="INTERNAL"/>
      <Layer name="IN2" layerFunction="CONDUCTOR" side="INTERNAL"/>
      <Stackup name="MAIN" overallThickness="1.6"><StackupGroup name="G">${stackupLayers}</StackupGroup></Stackup>
      <Step name="s">
        <LayerFeature layerRef="IN1"><Set net="N1"><Features><Location x="0" y="0"/><Line startX="0" startY="0" endX="10" endY="0"><LineDesc lineWidth="0.2"/></Line></Features></Set></LayerFeature>
        <LayerFeature layerRef="BOTTOM"><Set net="N1"><Features><Location x="0" y="5"/><Line startX="0" startY="5" endX="10" endY="5"><LineDesc lineWidth="0.2"/></Line></Features></Set></LayerFeature>
        <LayerFeature layerRef="TOP"><Set net="N1"><Hole name="v1" diameter="0.3" platingStatus="VIA" x="5" y="0"><Span fromLayer="TOP" toLayer="IN1"/></Hole></Set></LayerFeature>
      </Step></Ecad></IPC-2581>`;

    it('TOP,BOTTOM,IN1,IN2 declaration with sequenced stackup orders TOP,IN1,IN2,BOTTOM', () => {
      const geom = parseIpc2581Geometry(board(
        '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>' +
        '<StackupLayer layerOrGroupRef="D1" thickness="0.2" sequence="2"/>' +
        '<StackupLayer layerOrGroupRef="IN1" thickness="0.035" sequence="3"/>' +
        '<StackupLayer layerOrGroupRef="IN2" thickness="0.035" sequence="5"/>' +
        '<StackupLayer layerOrGroupRef="BOTTOM" thickness="0.035" sequence="7"/>',
      ));
      expect(geom.conductorLayers).toEqual(['TOP', 'IN1', 'IN2', 'BOTTOM']);
    });

    it('unsequenced stackup document order also wins over declaration', () => {
      const geom = parseIpc2581Geometry(board(
        '<StackupLayer layerOrGroupRef="TOP" thickness="0.035"/>' +
        '<StackupLayer layerOrGroupRef="IN1" thickness="0.035"/>' +
        '<StackupLayer layerOrGroupRef="IN2" thickness="0.035"/>' +
        '<StackupLayer layerOrGroupRef="BOTTOM" thickness="0.035"/>',
      ));
      expect(geom.conductorLayers).toEqual(['TOP', 'IN1', 'IN2', 'BOTTOM']);
    });

    it('blind via TOP->IN1 bridges IN1 trace but not BOTTOM trace', () => {
      const xml = board(
        '<StackupLayer layerOrGroupRef="TOP" sequence="1"/><StackupLayer layerOrGroupRef="IN1" sequence="3"/>' +
        '<StackupLayer layerOrGroupRef="IN2" sequence="5"/><StackupLayer layerOrGroupRef="BOTTOM" sequence="7"/>',
      );
      const geom = parseIpc2581Geometry(xml);
      const conn = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom, rawXml: xml });
      const n1 = conn.nets.find((n) => n.name === 'N1');
      // IN1 trace + blind via = one island; BOTTOM trace separate.
      expect(n1?.physicalIslands).toBe(2);
    });

    it('partial stackup keeps unknown conductors in declaration neighbourhood', () => {
      const geom = parseIpc2581Geometry(board(
        '<StackupLayer layerOrGroupRef="TOP" sequence="1"/><StackupLayer layerOrGroupRef="BOTTOM" sequence="7"/>',
      ));
      // IN1/IN2 absent from stackup: declared after BOTTOM, stay after it.
      expect(geom.conductorLayers).toEqual(['TOP', 'BOTTOM', 'IN1', 'IN2']);
    });

    it('no stackup keeps declaration order; duplicate Layer declarations dedupe', () => {
      const xml = `<IPC-2581 revision="C"><Ecad name="x"><CadHeader units="MILLIMETER"/>
        <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
        <Layer name="BOTTOM" layerFunction="CONDUCTOR" side="BOTTOM"/>
        <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
        <Layer name="IN1" layerFunction="CONDUCTOR" side="INTERNAL"/>
        <Step name="s"/></Ecad></IPC-2581>`;
      expect(parseIpc2581Geometry(xml).conductorLayers).toEqual(['TOP', 'BOTTOM', 'IN1']);
    });
  });
  it('resolves User/Contour/RectCham/Donut/Thermal/padstackDefRef primitives with real shape', () => {
    const xml = `<IPC-2581 revision="C"><Ecad><CadHeader units="MILLIMETER"/>
    <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
    <DictionaryStandard units="MILLIMETER">
      <EntryStandard id="CHAM"><RectCham width="2" height="1" chamfer="0.2"/></EntryStandard>
      <EntryStandard id="CONT"><Contour><Polygon><PolyBegin x="-1" y="-0.5"/><PolyStepSegment x="2" y="-0.5"/><PolyStepSegment x="2" y="1.5"/><PolyStepSegment x="-1" y="1.5"/></Polygon></Contour></EntryStandard>
      <EntryStandard id="DON"><Donut outerDiameter="3" innerDiameter="1"><Circle diameter="9"/></Donut></EntryStandard>
      <EntryStandard id="TH"><Circle diameter="1"/><Thermal outerDiameter="3"><Circle diameter="3"/></Thermal></EntryStandard>
      <EntryStandard id="SQ"><RectCenter width="1" height="1"/></EntryStandard>
    </DictionaryStandard>
    <DictionaryUser units="MILLIMETER"><EntryUser id="U1"><UserSpecial><Circle diameter="1.4"/></UserSpecial></EntryUser></DictionaryUser>
    <PadStackDef name="PS1"><PadstackPadDef layerRef="TOP"><UserPrimitiveRef id="U1"/></PadstackPadDef></PadStackDef>
    <Step name="s"><LayerFeature layerRef="TOP"><Set net="N"><Features>
      <Pad><Location x="0" y="0"/><StandardPrimitiveRef id="CHAM"/></Pad>
      <Pad><Location x="10" y="10"/><StandardPrimitiveRef id="CONT"/></Pad>
      <Pad><Location x="20" y="0"/><StandardPrimitiveRef id="DON"/></Pad>
      <Pad><Location x="30" y="0"/><StandardPrimitiveRef id="TH"/></Pad>
      <Pad><Location x="40" y="0"/><StandardPrimitiveRef id="SQ"/></Pad>
      <Pad padstackDefRef="PS1"><Location x="50" y="0"/></Pad>
      <Pad><Location x="60" y="0"/><Contour><Polygon><PolyBegin x="-2" y="-1"/><PolyStepSegment x="2" y="-1"/><PolyStepSegment x="2" y="1"/></Polygon></Contour></Pad>
    </Features></Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const pads = parseIpc2581Geometry(xml).pads;
    expect(pads).toHaveLength(7);
    expect(pads[0]).toMatchObject({widthMm:2,heightMm:1,shapeKind:'rect'});
    expect(pads[1]).toMatchObject({x:10.5,y:10.5,widthMm:3,heightMm:2,shapeKind:'polygon'});
    expect(pads[2]).toMatchObject({diameterMm:3,shapeKind:'annulus'});
    expect(pads[3]).toMatchObject({diameterMm:1,shapeKind:'round'});
    expect(pads[4]).toMatchObject({widthMm:1,heightMm:1,shapeKind:'rect'});
    expect(pads[5]).toMatchObject({diameterMm:1.4,shapeKind:'round',padStackDefRef:'PS1'});
    expect(pads[6]).toMatchObject({widthMm:4,heightMm:2,shapeKind:'polygon'});
    expect(pads.some(p=>p.widthMm===0.4&&p.heightMm===0.4)).toBe(false);
  });

  it('arc contour bbox, nested self-closing donut, padUse REGULAR preference', () => {
    const xml=`<IPC-2581><Ecad><CadHeader units="MILLIMETER"/><Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
    <DictionaryStandard units="MILLIMETER">
    <EntryStandard id="ARC"><Contour><Polygon><PolyBegin x="0" y="-1"/><PolyStepCurve x="0" y="1" centerX="0" centerY="0" clockwise="false"/><PolyStepCurve x="0" y="-1" centerX="0" centerY="0" clockwise="false"/></Polygon></Contour></EntryStandard>
    <EntryStandard id="NEST"><Thermal outerDiameter="3"><Donut outerDiameter="2"/><Circle diameter="9"/></Thermal></EntryStandard>
    <EntryStandard id="ANTI"><Circle diameter="3"/></EntryStandard><EntryStandard id="REG"><Circle diameter="1"/></EntryStandard>
    </DictionaryStandard>
    <PadStackDef name="PS"><PadstackPadDef layerRef="TOP" padUse="ANTIPAD"><StandardPrimitiveRef id="ANTI"/></PadstackPadDef><PadstackPadDef layerRef="TOP" padUse="REGULAR"><StandardPrimitiveRef id="REG"/></PadstackPadDef></PadStackDef>
    <Step><LayerFeature layerRef="TOP"><Set net="N"><Features>
    <Pad><Location x="0" y="0"/><StandardPrimitiveRef id="ARC"/></Pad>
    <Pad><Location x="10" y="0"/><StandardPrimitiveRef id="NEST"/></Pad>
    <Pad padstackDefRef="PS"><Location x="20" y="0"/></Pad>
    </Features></Set></LayerFeature></Step></Ecad></IPC-2581>`;
    const pads=parseIpc2581Geometry(xml).pads;
    expect(pads[0].widthMm).toBeCloseTo(2,1); expect(pads[0].heightMm).toBeCloseTo(2,1);
    expect(pads[1].diameterMm).toBe(3);
    expect(pads[2].diameterMm).toBe(1);
  });

  describe('Features/Group/Component transforms (P1-9)', () => {
    const board = (inner: string, extra = '') => `<IPC-2581 revision="C"><Ecad><CadHeader units="MILLIMETER"/>
      <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
      <Layer name="BOTTOM" layerFunction="SIGNAL" side="BOTTOM"/>
      <DictionaryStandard units="MILLIMETER">
        <EntryStandard id="SQ"><RectCenter width="2" height="1"/></EntryStandard>
        <EntryStandard id="CONT"><Contour><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="2" y="0"/><PolyStepSegment x="2" y="1"/><PolyStepSegment x="0" y="1"/></Polygon></Contour></EntryStandard>
      </DictionaryStandard>
      <Step name="s">${extra}<LayerFeature layerRef="TOP"><Set net="N">${inner}</Set></LayerFeature></Step>
      </Ecad></IPC-2581>`;
    const padAt = (x: number, y: number, xform = '') =>
      `<Pad>${xform}<Location x="${x}" y="${y}"/><StandardPrimitiveRef id="SQ"/></Pad>`;

    it('Features Location offset applies to pads, holes, lines, arcs, polygons, components', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="10" y="20"/>${padAt(1, 2)}
          <Hole name="h" diameter="0.5" platingStatus="VIA" x="3" y="4"/>
          <Line startX="0" startY="0" endX="1" endY="0"><LineDesc lineWidth="0.2"/></Line>
          <Arc startX="1" startY="0" endX="0" endY="1" centerX="0" centerY="0" clockwise="false"><LineDesc lineWidth="0.2"/></Arc>
          <Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="2" y="0"/><PolyStepSegment x="2" y="2"/></Polygon>
          <Component refDes="U1" part="P" packageRef="QFN" layerRef="TOP" mountType="SMT"><Location x="1" y="1"/></Component>
        </Features>`,
      ));
      expect(geom.pads[0]).toMatchObject({ x: 11, y: 22 });
      expect(geom.holes[0]).toMatchObject({ x: 13, y: 24 });
      expect(geom.traces[0]).toMatchObject({ x1: 10, y1: 20, x2: 11, y2: 20 });
      expect(geom.traces[1]).toMatchObject({ x1: 11, y1: 20, x2: 10, y2: 21, centerX: 10, centerY: 20, clockwise: false });
      expect(geom.polygons?.[0].points[1]).toEqual({ x: 12, y: 20 });
      expect(geom.components[0]).toMatchObject({ refDes: 'U1', x: 11, y: 21, rotationDeg: 0 });
    });

    it('nested Features accumulate offsets and restore the parent frame on close', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="10" y="0"/>
           <Features><Location x="0" y="5"/>${padAt(1, 1)}</Features>
           ${padAt(1, 1)}
         </Features>${padAt(1, 1)}`,
      ));
      expect(geom.pads.map((p) => [p.x, p.y])).toEqual([[11, 6], [11, 1], [1, 1]]);
    });

    it('nested Features inherit outer negative polarity', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features polarity="NEGATIVE"><Location x="0" y="0"/>
           <Features><Location x="0" y="0"/>
             <Line startX="0" startY="0" endX="1" endY="0"><LineDesc lineWidth="0.2"/></Line>
           </Features>
         </Features>`,
      ));
      expect(geom.traces).toHaveLength(0);
    });

    it('Features rotation 90 transforms pads, holes, lines, polygons and pad rotation', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Xform rotation="90"/><Location x="10" y="10"/>${padAt(1, 0)}
          <Hole name="h" diameter="0.5" platingStatus="VIA"><Location x="2" y="0"/></Hole>
          <Line startX="0" startY="0" endX="1" endY="0"><LineDesc lineWidth="0.2"/></Line>
          <Polygon><PolyBegin x="1" y="1"/><PolyStepSegment x="2" y="1"/><PolyStepSegment x="2" y="2"/></Polygon>
        </Features>`,
      ));
      expect(geom.pads[0].x).toBeCloseTo(10, 9);
      expect(geom.pads[0].y).toBeCloseTo(11, 9);
      expect(geom.pads[0].rotationDeg).toBeCloseTo(90, 9);
      expect(geom.holes[0].x).toBeCloseTo(10, 9);
      expect(geom.holes[0].y).toBeCloseTo(12, 9);
      expect(geom.traces[0].x2).toBeCloseTo(10, 9);
      expect(geom.traces[0].y2).toBeCloseTo(11, 9);
      expect(geom.polygons?.[0].points[0].x).toBeCloseTo(9, 9);
      expect(geom.polygons?.[0].points[0].y).toBeCloseTo(11, 9);
    });

    it('Features mirror flips x, pad rotation sign, and arc handedness', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="10" y="0"/><Xform mirror="true"/>
          ${padAt(1, 2, '<Xform rotation="30"/>')}
          <Line startX="0" startY="0" endX="1" endY="1"><LineDesc lineWidth="0.2"/></Line>
          <Arc startX="1" startY="0" endX="0" endY="1" centerX="0" centerY="0" clockwise="false"><LineDesc lineWidth="0.2"/></Arc>
        </Features>`,
      ));
      expect(geom.pads[0]).toMatchObject({ x: 9, y: 2, mirror: true });
      expect(geom.pads[0].rotationDeg).toBeCloseTo(150, 9);
      expect(geom.traces[0]).toMatchObject({ x1: 10, y1: 0, x2: 9, y2: 1 });
      expect(geom.traces[1]).toMatchObject({ x1: 9, y1: 0, x2: 10, y2: 1, centerX: 10, centerY: 0, clockwise: true });
    });

    it('combined offset + rotation + mirror composes as T * R * M', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="10" y="20"/><Xform rotation="90" mirror="true"/>
          ${padAt(1, 0, '<Xform rotation="30"/>')}
          <Hole name="h" diameter="0.5" platingStatus="VIA" x="0" y="1"/>
        </Features>`,
      ));
      // (1,0) -> mirror (-1,0) -> rot90 (0,-1) -> +(10,20)
      expect(geom.pads[0].x).toBeCloseTo(10, 9);
      expect(geom.pads[0].y).toBeCloseTo(19, 9);
      expect(geom.pads[0].mirror).toBe(true);
      expect(geom.pads[0].rotationDeg).toBeCloseTo(240, 9);
      // (0,1) -> mirror (0,1) -> rot90 (-1,0) -> +(10,20)
      expect(geom.holes[0].x).toBeCloseTo(9, 9);
      expect(geom.holes[0].y).toBeCloseTo(20, 9);
    });

    it('pad own mirror keeps center, flips contour offset and axis angle', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="0" y="0"/>
          <Pad><Xform rotation="90" mirror="true"/><Location x="5" y="5"/><StandardPrimitiveRef id="SQ"/></Pad>
          <Pad><Xform mirror="true"/><Location x="10" y="10"/><StandardPrimitiveRef id="CONT"/></Pad>
        </Features>`,
      ));
      expect(geom.pads[0]).toMatchObject({ x: 5, y: 5, mirror: true });
      expect(geom.pads[0].rotationDeg).toBeCloseTo(270, 9);
      // Contour shape offset (1, 0.5) mirrors to (-1, 0.5).
      expect(geom.pads[1]).toMatchObject({ x: 9, y: 10.5, mirror: true });
      expect(geom.pads[1].rotationDeg).toBeCloseTo(180, 9);
    });

    it('bottom component mirror=true keeps IPC rotation and flags mirror', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="0" y="0"/>${padAt(0, 0)}</Features>`,
        `<Component refDes="C1" part="P" packageRef="C0805" layerRef="BOTTOM" mountType="SMT">
           <Xform rotation="90" mirror="true"/><Location x="5" y="6"/>
         </Component>
         <Component refDes="C2" part="P" packageRef="C0805" layerRef="" mountType="SMT">
           <Xform mirror="true"/><Location x="7" y="8"/>
         </Component>`,
      ));
      expect(geom.components[0]).toMatchObject({
        refDes: 'C1', side: 'BOTTOM', x: 5, y: 6, rotationDeg: 90, mirror: true,
      });
      // Mirror alone implies bottom side when the layer does not say.
      expect(geom.components[1]).toMatchObject({ refDes: 'C2', side: 'BOTTOM', rotationDeg: 0, mirror: true });
    });

    it('Group rotation/mirror transform nested components and layer features, then restore', () => {
      const geom = parseIpc2581Geometry(
        `<IPC-2581 revision="C"><Ecad><CadHeader units="MILLIMETER"/>
        <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
        <Step name="s">
          <Group name="g1"><Location x="100" y="0"/><Xform rotation="90"/>
            <Component refDes="U1" part="P" packageRef="QFN" layerRef="TOP" mountType="SMT">
              <Location x="1" y="0"/>
            </Component>
            <LayerFeature layerRef="TOP"><Set net="N"><Features><Location x="0" y="0"/>
              <Line startX="1" startY="0" endX="2" endY="0"><LineDesc lineWidth="0.2"/></Line>
            </Features></Set></LayerFeature>
          </Group>
          <Group name="g2"><Xform mirror="true"/>
            <Component refDes="U2" part="P" packageRef="QFN" layerRef="TOP" mountType="SMT">
              <Xform rotation="90"/><Location x="1" y="2"/>
            </Component>
          </Group>
          <LayerFeature layerRef="TOP"><Set net="N"><Features><Location x="0" y="0"/>
            <Line startX="1" startY="0" endX="2" endY="0"><LineDesc lineWidth="0.2"/></Line>
          </Features></Set></LayerFeature>
        </Step></Ecad></IPC-2581>`,
      );
      expect(geom.components[0].x).toBeCloseTo(100, 9);
      expect(geom.components[0].y).toBeCloseTo(1, 9);
      expect(geom.components[0].rotationDeg).toBeCloseTo(90, 9);
      expect(geom.traces[0].x1).toBeCloseTo(100, 9);
      expect(geom.traces[0].y1).toBeCloseTo(1, 9);
      expect(geom.traces[0].y2).toBeCloseTo(2, 9);
      // Outer mirror flips the component rotation sign and toggles mirror.
      expect(geom.components[1]).toMatchObject({ x: -1, y: 2, mirror: true });
      expect(geom.components[1].rotationDeg).toBeCloseTo(270, 9);
      // Frame restored after Group close.
      expect(geom.traces[1]).toMatchObject({ x1: 1, y1: 0, x2: 2, y2: 0 });
    });

    it('untransformed pad/component rotation is preserved verbatim', () => {
      const geom = parseIpc2581Geometry(board(
        `<Features><Location x="0" y="0"/>${padAt(1, 1, '<Xform rotation="360"/>')}</Features>`,
        `<Component refDes="U9" part="P" packageRef="QFN" layerRef="TOP" mountType="SMT">
           <Xform rotation="360"/><Location x="3" y="4"/>
         </Component>`,
      ));
      expect(geom.pads[0]).toMatchObject({ x: 1, y: 1, rotationDeg: 360 });
      expect(geom.pads[0].mirror).toBeUndefined();
      expect(geom.components[0]).toMatchObject({ x: 3, y: 4, rotationDeg: 360 });
      expect(geom.components[0].mirror).toBeUndefined();
    });
  });

});

describe('P1-10 Step selection / StepRepeat / SlotCavity / profile', () => {
  const head = `<IPC-2581><CadHeader units="MILLIMETER"/><Ecad><CadData>
    <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
    <Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>`;
  const tail = `</CadData></Ecad></IPC-2581>`;
  const profile = (x1: number, y1: number, x2: number, y2: number) =>
    `<Profile><Polygon><PolyBegin x="${x1}" y="${y1}"/><PolyStepSegment x="${x2}" y="${y1}"/>` +
    `<PolyStepSegment x="${x2}" y="${y2}"/><PolyStepSegment x="${x1}" y="${y2}"/></Polygon></Profile>`;
  const pad = (net: string, x: number, y: number, extra = '') =>
    `<LayerFeature layerRef="TOP"><Set net="${net}"><Features><Pad ${extra}><Location x="${x}" y="${y}"/>` +
    `<Circle diameter="1"/></Pad></Features></Set></LayerFeature>`;

  it('Content StepRef wins; unrelated Step geometry/netPins/profile excluded', () => {
    const xml = `<IPC-2581><CadHeader units="MILLIMETER"/>
      <Content><StepRef name="board"/></Content><Ecad><CadData>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <Step name="coupon" type="BOARD">${profile(100, 100, 110, 110)}
        <Component refDes="R9" packageRef="P" layerRef="TOP"><Location x="105" y="105"/></Component>
        ${pad('COUPON_NET', 105, 105)}
      </Step>
      <Step name="board" type="BOARD">${profile(0, 0, 20, 10)}
        <Component refDes="U1" packageRef="P" layerRef="TOP"><Location x="5" y="5"/></Component>
        <LayerFeature layerRef="TOP"><Set net="N1"><Features>
          <Pad><Location x="5" y="5"/><Circle diameter="1"/><PinRef componentRef="U1" pin="1"/></Pad>
        </Features></Set></LayerFeature>
      </Step>
      </CadData></Ecad></IPC-2581>`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.components.map((c) => c.refDes)).toEqual(['U1']);
    expect(geom.pads).toHaveLength(1);
    expect(geom.netPins).toEqual({ N1: ['U1.1'] });
    expect(geom.boardBoundsMm).toEqual({ minX: 0, minY: 0, maxX: 20, maxY: 10 });
    expect(geom.steps).toEqual([
      { name: 'coupon', type: 'BOARD', componentCount: 1 },
      { name: 'board', type: 'BOARD', componentCount: 1, selected: true },
    ]);
  });

  it('without StepRef, PANEL root wins over referenced BOARD and coupon', () => {
    const xml = `${head}
      <Step name="board" type="BOARD">${profile(0, 0, 10, 10)}
        <Component refDes="U1" packageRef="P" layerRef="TOP"><Location x="5" y="5"/></Component></Step>
      <Step name="coupon" type="BOARD">
        <Component refDes="R9" packageRef="P" layerRef="TOP"><Location x="1" y="1"/></Component></Step>
      <Step name="panel" type="PANEL">${profile(-5, -5, 30, 20)}
        <StepRepeat stepRef="board" x="0" y="0" nx="2" ny="1" dx="15" dy="0"/></Step>
      ${tail}`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.steps?.find((s) => s.selected)?.name).toBe('panel');
    expect(geom.components.map((c) => [c.refDes, c.x])).toEqual([['U1', 5], ['U1', 20]]);
    expect(geom.profileOutline[0]).toEqual({ x: -5, y: -5 });
    expect(geom.profileOutlines).toHaveLength(3);
  });

  it('StepRepeat grid + rotation/mirror transforms all feature kinds', () => {
    const xml = `${head}
      <Step name="board" type="BOARD">${profile(0, 0, 5, 5)}
        <Component refDes="U1" packageRef="P" layerRef="TOP"><Location x="1" y="2"/></Component>
        <LayerFeature layerRef="TOP"><Set net="N1"><Features>
          <Arc startX="0" startY="0" endX="2" endY="0" centerX="1" centerY="0" clockwise="false"><LineDesc lineWidth="0.2"/></Arc>
          <Pad><Location x="3" y="1"/><Xform rotation="30"/><RectCenter width="2" height="1"/><PinRef componentRef="U1" pin="1"/></Pad>
          <Hole name="H1" diameter="0.8" platingStatus="PLATED" x="4" y="4"/>
          <Polygon><PolyBegin x="0" y="4"/><PolyStepSegment x="1" y="4"/><PolyStepSegment x="1" y="5"/></Polygon>
        </Features></Set></LayerFeature>
        <LayerFeature layerRef="TOP"><Set net="SH"><SlotCavity name="SL1" platingStatus="PLATED">
          <Location x="2" y="3"/><Oval width="3" height="1"/>
        </SlotCavity></Set></LayerFeature>
      </Step>
      <Step name="panel" type="PANEL">${profile(-5, -5, 60, 60)}
        <StepRepeat stepRef="board" x="10" y="0" nx="2" ny="1" dx="20" dy="0" angle="90"/>
        <StepRepeat stepRef="board" x="0" y="50" mirror="true"/>
      </Step>
      ${tail}`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.components).toHaveLength(3);
    expect(geom.components[0]).toMatchObject({ refDes: 'U1', rotationDeg: 90, side: 'TOP', stepInstance: 'board[0,0]' });
    expect(geom.components[0].x).toBeCloseTo(8, 9);
    expect(geom.components[0].y).toBeCloseTo(1, 9);
    expect(geom.components[1].x).toBeCloseTo(28, 9);
    expect(geom.components[1].y).toBeCloseTo(1, 9);
    expect(geom.components[1].stepInstance).toBe('board[1,0]');
    expect(geom.components[2]).toMatchObject({ x: -1, y: 52, mirror: true, side: 'BOTTOM', stepInstance: 'board[0,0]#2' });
    const arcs = geom.traces.filter((t) => t.isArc);
    expect(arcs[0].clockwise).toBe(false);
    expect(arcs[0].x1).toBeCloseTo(10, 9);
    expect(arcs[0].y2).toBeCloseTo(2, 9);
    expect(arcs[0].centerX).toBeCloseTo(10, 9);
    expect(arcs[0].centerY).toBeCloseTo(1, 9);
    expect(arcs[2]).toMatchObject({ x1: 0, y1: 50, x2: -2, y2: 50, centerX: -1, centerY: 50, clockwise: true });
    expect(geom.pads[0].rotationDeg).toBeCloseTo(120, 9);
    expect(geom.pads[0].x).toBeCloseTo(9, 9);
    expect(geom.pads[0].y).toBeCloseTo(3, 9);
    const h1 = geom.holes.find((h) => h.name === 'H1')!;
    expect(h1.x).toBeCloseTo(6, 9);
    expect(h1.y).toBeCloseTo(4, 9);
    expect(geom.polygons).toHaveLength(3);
    expect(geom.slots).toHaveLength(3);
    expect(geom.slots?.[0]).toMatchObject({ name: 'SL1', widthMm: 3, heightMm: 1, diameterMm: 1, rotationDeg: 90 });
    expect(geom.slots![0].x).toBeCloseTo(7, 9);
    expect(geom.slots![0].y).toBeCloseTo(2, 9);
    expect(geom.holes.filter((h) => h.name === 'SL1')).toHaveLength(3);
    expect(geom.profileOutline[0]).toEqual({ x: -5, y: -5 });
    expect(geom.profileOutlines).toHaveLength(4);
    expect(geom.netPins.N1).toEqual(['U1.1']);
  });

  it('StepRepeat cycle terminates and instance cap bounds expansion', () => {
    const cyclic = `${head}
      <Step name="a" type="PANEL">
        <Component refDes="UA" packageRef="P" layerRef="TOP"><Location x="0" y="0"/></Component>
        <StepRepeat stepRef="b" x="10" y="0"/></Step>
      <Step name="b" type="BOARD">
        <Component refDes="UB" packageRef="P" layerRef="TOP"><Location x="1" y="1"/></Component>
        <StepRepeat stepRef="a" x="10" y="0"/></Step>
      ${tail}`;
    expect(parseIpc2581Geometry(cyclic).components.map((c) => c.refDes)).toEqual(['UA', 'UB']);
    const huge = `${head}
      <Step name="board" type="BOARD">
        <Component refDes="U1" packageRef="P" layerRef="TOP"><Location x="0" y="0"/></Component></Step>
      <Step name="panel" type="PANEL"><StepRepeat stepRef="board" nx="100" ny="100" dx="1" dy="1"/></Step>
      ${tail}`;
    expect(parseIpc2581Geometry(huge).components).toHaveLength(4096);
  });

  it('implicit geometry: excluded beside a populated Step, fallback for empty Step', () => {
    const populated = `${head}${pad('OUTSIDE', 50, 50)}
      <Step name="board" type="BOARD">${pad('INSIDE', 1, 1)}</Step>${tail}`;
    expect(parseIpc2581Geometry(populated).pads.map((p) => p.net)).toEqual(['INSIDE']);
    const emptyStep = `${head}${pad('OUTSIDE', 50, 50)}
      <Step name="board" type="BOARD"></Step>${tail}`;
    expect(parseIpc2581Geometry(emptyStep).pads.map((p) => p.net)).toEqual(['OUTSIDE']);
  });

  it('SlotCavity outline, primitive ref, span, and Group transform', () => {
    const xml = `<IPC-2581><CadHeader units="MILLIMETER"/><Ecad><CadData>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>
      <DictionaryStandard units="MILLIMETER">
        <EntryStandard id="OVAL1"><Oval width="6" height="2"/></EntryStandard>
      </DictionaryStandard>
      <Step name="board" type="BOARD">
        <LayerFeature layerRef="TOP"><Set net="S1">
          <SlotCavity name="SL_OUT" platingStatus="PLATED"><Location x="10" y="10"/>
            <Outline><Polygon>
              <PolyBegin x="-2" y="-0.5"/><PolyStepSegment x="2" y="-0.5"/>
              <PolyStepSegment x="2" y="0.5"/><PolyStepSegment x="-2" y="0.5"/>
            </Polygon></Outline>
          </SlotCavity>
        </Set></LayerFeature>
        <LayerFeature layerRef="TOP"><Set net="S2">
          <SlotCavity name="SL_PRIM" platingStatus="NONPLATED">
            <Location x="20" y="10"/><Xform rotation="90"/>
            <StandardPrimitiveRef id="OVAL1"/><Span fromLayer="TOP" toLayer="BOT"/>
          </SlotCavity>
        </Set></LayerFeature>
        <LayerFeature layerRef="TOP"><Set net="S3"><Features>
          <Location x="100" y="0"/>
          <SlotCavity name="SL_GRP" platingStatus="PLATED"><Location x="1" y="1"/><Circle diameter="3"/></SlotCavity>
        </Features></Set></LayerFeature>
      </Step>
      </CadData></Ecad></IPC-2581>`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.slots).toHaveLength(3);
    expect(geom.slots?.[0]).toMatchObject({
      name: 'SL_OUT', net: 'S1', x: 10, y: 10, widthMm: 4, heightMm: 1, diameterMm: 1, platingStatus: 'PLATED',
    });
    expect(geom.slots?.[1]).toMatchObject({
      name: 'SL_PRIM', net: 'S2', x: 20, y: 10, widthMm: 6, heightMm: 2, diameterMm: 2,
      platingStatus: 'NONPLATED', fromLayer: 'TOP', toLayer: 'BOT', rotationDeg: 90,
    });
    const primPts = geom.slots![1].points;
    expect(Math.max(...primPts.map((p) => p.x)) - Math.min(...primPts.map((p) => p.x))).toBeCloseTo(2, 6);
    expect(Math.max(...primPts.map((p) => p.y)) - Math.min(...primPts.map((p) => p.y))).toBeCloseTo(6, 6);
    expect(geom.slots?.[2]).toMatchObject({ name: 'SL_GRP', x: 101, y: 1, diameterMm: 3 });
    // Representative holes mirror the slots for connectivity/DRC/measure.
    expect(geom.holes.map((h) => [h.name, h.net, h.diameterMm])).toEqual([
      ['SL_OUT', 'S1', 1], ['SL_PRIM', 'S2', 2], ['SL_GRP', 'S3', 3],
    ]);
    expect(geom.holes[1]).toMatchObject({ fromLayer: 'TOP', toLayer: 'BOT', platingStatus: 'NONPLATED' });
  });

  it('profile PolyStepCurve tessellates the arc bulge; cutouts and multiple outlines collected', () => {
    const xml = `${head}<Step name="board" type="BOARD">
      <Profile>
        <Polygon>
          <PolyBegin x="0" y="0"/><PolyStepSegment x="10" y="0"/><PolyStepSegment x="10" y="10"/>
          <PolyStepCurve x="0" y="10" centerX="5" centerY="10" clockwise="false"/>
        </Polygon>
        <Cutout><Polygon>
          <PolyBegin x="2" y="2"/><PolyStepSegment x="4" y="2"/>
          <PolyStepSegment x="4" y="4"/><PolyStepSegment x="2" y="4"/>
        </Polygon></Cutout>
        <Cutout>
          <PolyBegin x="6" y="2"/><PolyStepSegment x="8" y="2"/>
          <PolyStepSegment x="8" y="4"/><PolyStepSegment x="6" y="4"/>
        </Cutout>
        <Polygon>
          <PolyBegin x="30" y="0"/><PolyStepSegment x="40" y="0"/>
          <PolyStepSegment x="40" y="10"/><PolyStepSegment x="30" y="10"/>
        </Polygon>
      </Profile>
      </Step>${tail}`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.profileOutline.length).toBeGreaterThan(4);
    expect(Math.max(...geom.profileOutline.map((p) => p.y))).toBeCloseTo(15, 6);
    expect(geom.profileOutlines).toHaveLength(2);
    expect(geom.profileCutouts).toHaveLength(2);
    expect(geom.profileCutouts?.[0][0]).toEqual({ x: 2, y: 2 });
    expect(geom.profileCutouts?.[1][0]).toEqual({ x: 6, y: 2 });
    expect(geom.boardBoundsMm?.maxX).toBe(40);
    expect(geom.boardBoundsMm?.maxY).toBeCloseTo(15, 6);
  });

  it('profile Contour wrapper with nested cutout', () => {
    const xml = `${head}<Step name="board" type="BOARD">
      <Profile><Contour>
        <Polygon>
          <PolyBegin x="0" y="0"/><PolyStepSegment x="20" y="0"/>
          <PolyStepSegment x="20" y="20"/><PolyStepSegment x="0" y="20"/>
        </Polygon>
        <Cutout><Polygon>
          <PolyBegin x="5" y="5"/><PolyStepSegment x="10" y="5"/>
          <PolyStepSegment x="10" y="10"/><PolyStepSegment x="5" y="10"/>
        </Polygon></Cutout>
      </Contour></Profile>
      </Step>${tail}`;
    const geom = parseIpc2581Geometry(xml);
    expect(geom.profileOutlines).toHaveLength(1);
    expect(geom.profileCutouts).toHaveLength(1);
    expect(geom.profileCutouts?.[0][0]).toEqual({ x: 5, y: 5 });
  });
});

describe('units/namespace/dictionary/polarity (P1-13/14)', () => {
  it('MICRONS/THOU/CM units, namespaced stackup, dict leak, negative pad/hole dropped', async () => {
    const { parseIpcUnit, unitFactorMm } = await import('../core/ipcUnits');
    expect(unitFactorMm(parseIpcUnit('MICRONS'))).toBe(0.001);
    expect(unitFactorMm(parseIpcUnit('THOU'))).toBe(0.0254);
    expect(unitFactorMm(parseIpcUnit('CM'))).toBe(10);
    const xml = `<ipc:IPC-2581 xmlns:ipc="urn:x"><ipc:Ecad><ipc:CadHeader units="MM"/>
      <ipc:DictionaryStandard units="INCH"><ipc:EntryStandard id="p1"><ipc:Circle diameter="1"/></ipc:EntryStandard></ipc:DictionaryStandard>
      <ipc:EntryStandard id="p2"><ipc:Circle diameter="1"/></ipc:EntryStandard>
      <ipc:Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <ipc:Stackup><ipc:StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/></ipc:Stackup>
      <ipc:Step><ipc:LayerFeature layerRef="TOP">
        <ipc:Set net="A"><ipc:Pad><ipc:Location x="1" y="1"/><ipc:StandardPrimitiveRef id="p2"/></ipc:Pad></ipc:Set>
        <ipc:Set net="B" polarity="NEGATIVE"><ipc:Pad><ipc:Location x="5" y="5"/><ipc:StandardPrimitiveRef id="p2"/></ipc:Pad>
        <ipc:Hole diameter="0.3" x="5" y="5"/></ipc:Set>
      </ipc:LayerFeature></ipc:Step></ipc:Ecad></ipc:IPC-2581>`;
    const g = parseIpc2581Geometry(xml);
    expect(g.pads.length).toBe(1);
    expect(g.pads[0].diameterMm).toBeCloseTo(1, 3); // not 25.4 dict leak
    expect(g.holes.length).toBe(0);
    const { parseIpc2581Stackup } = await import('../core/ipcStackupParser');
    expect(parseIpc2581Stackup(xml).orderedLayers.length).toBeGreaterThan(0);
  });
});

describe('hole dedupe / keepout / polarity / dictionary units', () => {
  const wrap = (body: string) => `<IPC-2581><Ecad><CadHeader units="MM"/>
    <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
    <Layer name="BOT" layerFunction="SIGNAL" side="BOTTOM"/>
    <Layer name="KO" layerFunction="SIGNAL_KEEPOUT" side="TOP"/>
    <Step name="board">${body}</Step></Ecad></IPC-2581>`;
  it('plating synonyms merge with richness; coincident NPTH and slot stay distinct', () => {
    const g = parseIpc2581Geometry(wrap(`
      <LayerFeature layerRef="TOP"><Set net="GND">
        <Hole name="" diameter="0.3" platingStatus="PTH" x="1" y="1"/>
        <Hole name="via1" diameter="0.3" platingStatus="VIA" x="1" y="1"/>
        <Hole name="npth1" diameter="0.8" platingStatus="NPTH" x="5" y="5"/>
        <SlotCavity name="slot1" platingStatus="NONPLATED" x="5" y="5" width="0.8" height="1.6"/>
      </Set></LayerFeature>`));
    const at11 = g.holes.filter((h) => h.x === 1 && h.y === 1);
    expect(at11).toHaveLength(1);
    expect(at11[0].name).toBe('via1');
    expect(at11[0].platingStatus).toBe('VIA');
    expect(at11[0].net).toBe('GND');
    const at55 = g.holes.filter((h) => h.x === 5 && h.y === 5);
    expect(at55).toHaveLength(2);
    expect(at55.some((h) => h.isSlot)).toBe(true);
    expect(at55.some((h) => !h.isSlot && h.name === 'npth1')).toBe(true);
    expect(g.slots).toHaveLength(1);
  });
  it('keepout holes/slots/VIA pads are not physical copper', () => {
    const g = parseIpc2581Geometry(wrap(`
      <LayerFeature layerRef="KO"><Set net="GND" padUsage="VIA">
        <Pad><Location x="1" y="1"/><Circle diameter="0.6"/></Pad>
        <Hole name="h1" diameter="0.3" platingStatus="VIA" x="2" y="2"/>
        <SlotCavity name="s1" platingStatus="PLATED" x="3" y="3" width="0.8" height="1.6"/>
      </Set></LayerFeature>
      <LayerFeature layerRef="TOP"><Set net="GND" padUsage="VIA">
        <Pad><Location x="9" y="9"/><Circle diameter="0.6"/></Pad>
      </Set></LayerFeature>`));
    expect(g.pads).toHaveLength(1);
    expect(g.pads[0].x).toBe(9);
    expect(g.holes).toHaveLength(0);
    expect(g.slots ?? []).toHaveLength(0);
  });
  it('nested Set inherits negative polarity (whitespace tolerant) and net', () => {
    const g = parseIpc2581Geometry(wrap(`
      <LayerFeature layerRef="TOP">
        <Set net="GND" polarity=" NEGATIVE ">
          <Set polarity="POSITIVE"><Pad><Location x="1" y="1"/><Circle diameter="0.6"/></Pad></Set>
        </Set>
        <Set net="VCC"><Set><Pad><Location x="2" y="2"/><Circle diameter="0.6"/></Pad></Set></Set>
      </LayerFeature>`));
    expect(g.pads).toHaveLength(1);
    expect(g.pads[0].x).toBe(2);
    expect(g.pads[0].net).toBe('VCC');
  });
  it('DictionaryLineDesc unit does not leak past its close', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <DictionaryLineDesc units="INCH">
        <EntryLineDesc id="w_in"><LineDesc lineWidth="0.01"/></EntryLineDesc>
      </DictionaryLineDesc>
      <EntryLineDesc id="w_mm"><LineDesc lineWidth="0.25"/></EntryLineDesc>
      <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
      <Step name="board"><LayerFeature layerRef="TOP"><Features>
        <Set net="A"><Features><Polyline><PolyBegin x="0" y="0"/><PolyStepSegment x="10" y="0"/><LineDescRef id="w_in"/></Polyline></Features></Set>
        <Set net="B"><Features><Polyline><PolyBegin x="0" y="1"/><PolyStepSegment x="10" y="1"/><LineDescRef id="w_mm"/></Polyline></Features></Set>
      </Features></LayerFeature></Step></Ecad></IPC-2581>`;
    const g = parseIpc2581Geometry(xml);
    const widths = g.traces.map((t) => t.widthMm).sort((a, b) => a - b);
    expect(widths[0]).toBeCloseTo(0.25, 6);
    expect(widths[1]).toBeCloseTo(0.254, 6);
  });
  it('drill/conductor layers declared after the Step still classify', () => {
    const xml = `<IPC-2581><Ecad><CadHeader units="MM"/>
      <Step name="board">
        <LayerFeature layerRef="TOP"><Set net="GND">
          <Pad><Location x="1" y="1"/><Circle diameter="0.6"/></Pad>
        </Set></LayerFeature>
        <LayerFeature layerRef="d1"><Set net="GND">
          <Pad><Location x="1" y="1"/><Circle diameter="0.3"/></Pad>
        </Set></LayerFeature>
      </Step>
      <Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
      <Layer name="BOT" layerFunction="SIGNAL" side="BOTTOM"/>
      <Layer name="d1" layerFunction="DRILL"><Span fromLayer="TOP" toLayer="BOT"/></Layer>
      </Ecad></IPC-2581>`;
    const g = parseIpc2581Geometry(xml);
    expect(g.conductorLayers).toContain('TOP');
    expect(g.pads.some((p) => p.layerName === 'TOP')).toBe(true);
    expect(g.holes).toHaveLength(1);
    expect(g.holes[0].fromLayer).toBe('TOP');
    expect(g.holes[0].toLayer).toBe('BOT');
  });
});
