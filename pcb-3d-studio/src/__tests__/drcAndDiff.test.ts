import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  computeBoardDiff,
  createSyntheticRevBXml,
} from '../plugins/diff/boardDiffEngine';
import { DRC_PRESETS, runDrcChecks } from '../plugins/drc/drcEngine';

describe('DRC engine & Dual-Board Diff engine', () => {
  it('flags annular ring, trace clearance, edge clearance, trace width, overlap, floating copper, and ERC issues', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP'],
      layerSides: { TOP: 'TOP' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: 0, y: 20 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 20, maxY: 20 },
      traces: [
        { layerName: 'TOP', net: 'A', x1: 5, y1: 5, x2: 15, y2: 5, widthMm: 0.2, lengthMm: 10, isArc: false },
        { layerName: 'TOP', net: 'B', x1: 5, y1: 5.25, x2: 15, y2: 5.25, widthMm: 0.2, lengthMm: 10, isArc: false },
        { layerName: 'TOP', net: 'EDGE', x1: 0.1, y1: 2, x2: 0.1, y2: 10, widthMm: 0.1, lengthMm: 8, isArc: false },
        { layerName: 'TOP', net: '', x1: 8, y1: 12, x2: 9, y2: 12, widthMm: 0.2, lengthMm: 1, isArc: false },
      ],
      pads: [],
      holes: [
        { name: 'V1', net: 'A', x: 5, y: 5, diameterMm: 0.4, padDiameterMm: 0.5, platingStatus: 'VIA' },
      ],
      components: [
        { refDes: 'U1', part: 'A', packageRef: 'P', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10, y: 10, rotationDeg: 0 },
        { refDes: 'U2', part: 'B', packageRef: 'P', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10.3, y: 10.2, rotationDeg: 0 },
      ],
      netPins: {},
    };
    const bomRows: BomRow[] = [
      { id: 'cmp/U1', refDes: 'U1', partNumber: 'A', packageName: 'P', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'cmp/U2', refDes: 'U2', partNumber: 'B', packageName: 'P', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
    ];
    const nets: NetSummary[] = [
      { id: 'net/FLOAT', name: 'FLOAT', pinCount: 1 },
      { id: 'net/OPEN', name: 'OPEN', pinCount: 2 },
    ];
    const pins: PinSummary[] = [];

    const report = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
    const rules = new Set(report.violations.map((v) => v.rule));
    expect(rules.has('annular-ring')).toBe(true);
    expect(rules.has('trace-clearance')).toBe(true);
    expect(rules.has('edge-clearance')).toBe(true);
    expect(rules.has('trace-width')).toBe(true);
    expect(rules.has('component-overlap')).toBe(true);
    expect(rules.has('floating-copper')).toBe(true);
    expect(rules.has('single-pin-net')).toBe(true);
    expect(rules.has('unrouted-net')).toBe(true);
  });

  it('computes structural BOM deltas and visual green/red copper raster diff', () => {
    const revAXml = `
      <IPC-2581>
        <Ecad><CadHeader units="MILLIMETER"/><CadData>
          <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
          <Step name="b">
            <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="10" y="0"/><PolyStepSegment x="10" y="10"/><PolyStepSegment x="0" y="10"/></Polygon></Profile>
            <Component refDes="R1" packageRef="R0603" layerRef="TOP" part="10K" mountType="SMT"><Location x="2" y="2"/></Component>
            <LayerFeature layerRef="TOP">
              <Set net="N1"><Features><Location x="0" y="0"/><Line startX="2" startY="2" endX="8" endY="2"><LineDesc lineWidth="0.4"/></Line></Features></Set>
            </LayerFeature>
          </Step>
        </CadData></Ecad>
      </IPC-2581>`;
    const revBXml = createSyntheticRevBXml(revAXml);
    const gA = parseIpc2581Geometry(revAXml);
    const gB = parseIpc2581Geometry(revBXml);
    const diff = computeBoardDiff('RevA', gA, null, 'RevB', gB, null, 128);

    expect(diff.summary.bomAdded).toBe(1);
    expect(diff.summary.bomModified).toBe(1);
    expect(diff.highlightAddedRefDes).toContain('TP_REVB');
    expect(diff.highlightModifiedRefDes).toContain('R1');
    expect(diff.layerRasters).toHaveLength(1);
    expect(diff.layerRasters[0].addedPixels).toBeGreaterThan(0);
    expect(diff.layerRasters[0].removedPixels).toBeGreaterThan(0);
  });

  it('produces non-zero added and removed copper pixels on layerRasters[0] for LDO-PCB.cvg synthetic Rev B', () => {
    const ldoPath = path.resolve(__dirname, '../../public/samples/altium-ldo-pcb/LDO-PCB.cvg');
    const revAXml = fs.readFileSync(ldoPath, 'utf8');
    const revBXml = createSyntheticRevBXml(revAXml);
    const gA = parseIpc2581Geometry(revAXml);
    const gB = parseIpc2581Geometry(revBXml);
    const diff = computeBoardDiff('LDO-PCB', gA, null, 'LDO-PCB-RevB', gB, null, 256);

    expect(diff.highlightAddedRefDes).toContain('TP_REVB');
    expect(diff.layerRasters[0].addedPixels).toBeGreaterThan(0);
    expect(diff.layerRasters[0].removedPixels).toBeGreaterThan(0);
  });

  it('respects anti-pad cutout holes (isHole) on power and ground planes across layers', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['gnd_2', 'pwr_9'],
      layerSides: { gnd_2: 'INTERNAL', pwr_9: 'INTERNAL' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 40 },
        { x: 0, y: 40 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 40 },
      traces: [],
      pads: [
        // Inside valid 2x2mm cutout on gnd_2 (pad radius 0.4mm => clearance 0.6mm >= 0.2mm) -> PASS
        { layerName: 'gnd_2', net: '3.3V_SRAM', x: 10, y: 10, diameterMm: 0.8 },
        // Inside valid 2x2mm cutout on pwr_9 -> PASS
        { layerName: 'pwr_9', net: 'GND', x: 20, y: 20, diameterMm: 0.8 },
        // Inside undersized 1x1mm cutout on pwr_9 (pad radius 0.4mm => clearance 0.1mm < 0.2mm) -> WARN
        { layerName: 'pwr_9', net: 'SIG_CROWD', x: 30, y: 30, diameterMm: 0.8 },
      ],
      holes: [],
      polygons: [
        {
          layerName: 'gnd_2',
          net: 'GND',
          isHole: false,
          points: [{ x: 1, y: 1 }, { x: 39, y: 1 }, { x: 39, y: 39 }, { x: 1, y: 39 }],
        },
        {
          layerName: 'gnd_2',
          net: 'GND',
          isHole: true,
          points: [{ x: 9, y: 9 }, { x: 11, y: 9 }, { x: 11, y: 11 }, { x: 9, y: 11 }],
        },
        {
          layerName: 'pwr_9',
          net: '1.8V_SRAM',
          isHole: false,
          points: [{ x: 1, y: 1 }, { x: 39, y: 1 }, { x: 39, y: 39 }, { x: 1, y: 39 }],
        },
        {
          layerName: 'pwr_9',
          net: '1.8V_SRAM',
          isHole: true,
          points: [{ x: 19, y: 19 }, { x: 21, y: 19 }, { x: 21, y: 21 }, { x: 19, y: 21 }],
        },
        {
          layerName: 'pwr_9',
          net: '1.8V_SRAM',
          isHole: true,
          points: [{ x: 29.5, y: 29.5 }, { x: 30.5, y: 29.5 }, { x: 30.5, y: 30.5 }, { x: 29.5, y: 30.5 }],
        },
      ],
      components: [],
      netPins: {},
    };

    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const clearanceViolations = report.violations.filter((v) => v.rule === 'trace-clearance');
    expect(clearanceViolations).toHaveLength(1);
    expect(clearanceViolations[0].netName).toBe('SIG_CROWD');
    expect(clearanceViolations[0].layerName).toBe('pwr_9');
  });

  it('parses IPC-2581 <Cutout> anti-pads (both direct and nested <Polygon>) and avoids false DRC clearance errors', () => {
    const xml = `
      <IPC-2581>
        <Ecad><CadHeader units="MILLIMETER"/><CadData>
          <Layer name="top_pads_1" layerFunction="CONDUCTOR" side="TOP"/>
          <Step name="b">
            <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="30" y="0"/><PolyStepSegment x="30" y="30"/><PolyStepSegment x="0" y="30"/></Polygon></Profile>
            <LayerFeature layerRef="top_pads_1">
              <Set net="GND">
                <Features>
                  <Contour>
                    <Polygon>
                      <PolyBegin x="1" y="1"/><PolyStepSegment x="29" y="1"/><PolyStepSegment x="29" y="29"/><PolyStepSegment x="1" y="29"/>
                    </Polygon>
                    <Cutout>
                      <PolyBegin x="9" y="10"/>
                      <PolyStepCurve x="11" y="10" centerX="10" centerY="10" clockwise="false"/>
                      <PolyStepCurve x="9" y="10" centerX="10" centerY="10" clockwise="false"/>
                    </Cutout>
                    <Cutout>
                      <Polygon>
                        <PolyBegin x="19" y="19"/><PolyStepSegment x="21" y="19"/><PolyStepSegment x="21" y="21"/><PolyStepSegment x="19" y="21"/>
                      </Polygon>
                    </Cutout>
                  </Contour>
                </Features>
              </Set>
              <Set net="SIG_A">
                <Pad><Location x="10" y="10"/><StandardPrimitiveRef id="P08"/></Pad>
              </Set>
              <Set net="SIG_B">
                <Pad><Location x="20" y="20"/><StandardPrimitiveRef id="P08"/></Pad>
              </Set>
            </LayerFeature>
          </Step>
        </CadData></Ecad>
      </IPC-2581>`;
    const geom = parseIpc2581Geometry(xml);
    // Manually attach 0.8mm pad diameter if StandardPrimitiveRef wasn't declared in DictionaryStandard
    for (const pad of geom.pads) {
      if (pad.diameterMm === 0) pad.diameterMm = 0.8;
    }
    expect(geom.polygons?.filter((p) => p.isHole)).toHaveLength(2);
    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const clearanceViolations = report.violations.filter((v) => v.rule === 'trace-clearance');
    expect(clearanceViolations).toHaveLength(0);
  });

  it('flags drill-clearance for NPTH and different-net PTH while ignoring same-net PTH', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP'],
      layerSides: { TOP: 'TOP' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 30 },
        { x: 0, y: 30 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 30 },
      traces: [
        { layerName: 'TOP', net: 'SIG1', x1: 5, y1: 5, x2: 25, y2: 5, widthMm: 0.2, lengthMm: 20, isArc: false },
      ],
      pads: [],
      holes: [
        // NPTH close to SIG1 trace (center dist 0.4, hole r=0.25, trace half=0.1 -> gap=0.05 < min) -> FLAGGED
        { name: 'NPTH1', net: '', x: 8, y: 5.4, diameterMm: 0.5, padDiameterMm: 0, platingStatus: 'NONPLATED' },
        // Different-net PTH close to SIG1 trace -> FLAGGED
        { name: 'PTH_DIFF', net: 'GND', x: 14, y: 5.4, diameterMm: 0.5, padDiameterMm: 0.9, platingStatus: 'PLATED' },
        // Same-net PTH touching SIG1 trace -> IGNORED
        { name: 'PTH_SAME', net: 'SIG1', x: 20, y: 5.0, diameterMm: 0.5, padDiameterMm: 0.9, platingStatus: 'VIA' },
      ],
      components: [],
      netPins: {},
    };

    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const drillViolations = report.violations.filter((v) => v.rule === 'drill-clearance');
    expect(drillViolations).toHaveLength(2);
    expect(drillViolations.some((v) => v.message.includes('NPTH drill'))).toBe(true);
    expect(drillViolations.some((v) => v.message.includes('Via/Hole (GND)'))).toBe(true);
    expect(drillViolations.some((v) => v.message.includes('Via/Hole (SIG1)'))).toBe(false);
  });

  it('flags hole-clearance wall spacing and thermal-relief choke heuristics', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['GND'],
      layerSides: { GND: 'INTERNAL' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 40 },
        { x: 0, y: 40 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 40, maxY: 40 },
      traces: [],
      pads: [
        // GND pad on GND plane surrounded by 3 foreign-net drills within 1.5mm -> thermal-relief warning
        { layerName: 'GND', net: 'GND', componentRef: 'C1', x: 20, y: 20, diameterMm: 0.8 },
      ],
      holes: [
        // Too-close pair of holes (center dist 0.65, radii 0.25 + 0.25 = 0.5 -> wall gap 0.15 < 0.25)
        { name: 'V1', net: 'A', x: 5, y: 5, diameterMm: 0.5, padDiameterMm: 0.8, platingStatus: 'VIA' },
        { name: 'V2', net: 'B', x: 5.65, y: 5, diameterMm: 0.5, padDiameterMm: 0.8, platingStatus: 'VIA' },
        // 3 foreign-net holes choking C1 GND pad
        { name: 'VF1', net: 'SIG1', x: 20.8, y: 20, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
        { name: 'VF2', net: 'SIG2', x: 19.2, y: 20, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
        { name: 'VF3', net: 'SIG3', x: 20, y: 20.8, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
      ],
      polygons: [
        {
          layerName: 'GND',
          net: 'GND',
          isHole: false,
          points: [{ x: 1, y: 1 }, { x: 39, y: 1 }, { x: 39, y: 39 }, { x: 1, y: 39 }],
        },
      ],
      components: [],
      netPins: {},
    };

    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    expect(report.violations.some((v) => v.rule === 'hole-clearance')).toBe(true);
    expect(report.violations.some((v) => v.rule === 'thermal-relief' && v.message.includes('C1'))).toBe(true);
  });

  it('filters drill-clearance and hole-clearance by blind/buried via layer span and ignores negative-polarity lines', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['top_pads_1', 'l2', 'l3', 'l4'],
      layerSides: { top_pads_1: 'TOP', l2: 'INTERNAL', l3: 'INTERNAL', l4: 'BOTTOM' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 30 },
        { x: 0, y: 30 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 30 },
      traces: [
        // Trace directly over buried via (l2-l4) on top_pads_1 -> MUST NOT flag drill-clearance on top_pads_1
        { layerName: 'top_pads_1', net: 'MCA_ADDR0', x1: 5, y1: 10, x2: 20, y2: 10, widthMm: 0.2, lengthMm: 15, isArc: false },
        // Trace directly hitting the buried via on l3 -> MUST flag drill-clearance on l3
        { layerName: 'l3', net: 'SIG_L3', x1: 5, y1: 10, x2: 20, y2: 10, widthMm: 0.2, lengthMm: 15, isArc: false },
      ],
      pads: [],
      holes: [
        { name: 'BV1', net: 'GND', x: 10, y: 10, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'l2', toLayer: 'l4' },
        // Stacked blind vias with disjoint spans at identical (x, y) -> MUST NOT flag hole-clearance
        { name: 'BV_TOP', net: 'A', x: 22, y: 20, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'top_pads_1', toLayer: 'l2' },
        { name: 'BV_BOT', net: 'B', x: 22, y: 20, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'l3', toLayer: 'l4' },
      ],
      components: [],
      netPins: {},
    };

    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const drillHits = report.violations.filter((v) => v.rule === 'drill-clearance');
    expect(drillHits).toHaveLength(1);
    expect(drillHits[0].layerName).toBe('l3');
    expect(drillHits[0].message).toContain('[l2–l4]');
    expect(drillHits[0].message).toContain('overlap');
    expect(report.violations.filter((v) => v.rule === 'hole-clearance')).toHaveLength(0);

    const negXml = `
      <IPC-2581>
        <Ecad><CadHeader units="MILLIMETER"/><CadData>
          <Layer name="top_pads_1" layerFunction="CONDUCTOR" side="TOP"/>
          <Step name="b">
            <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="20" y="0"/><PolyStepSegment x="20" y="20"/><PolyStepSegment x="0" y="20"/></Polygon></Profile>
            <LayerFeature layerRef="top_pads_1">
              <Set net="NEG_CLEAR" polarity="NEGATIVE">
                <Features><Location x="0" y="0"/><Line startX="2" startY="5" endX="12" endY="5"><LineDesc lineWidth="0.3"/></Line></Features>
              </Set>
            </LayerFeature>
          </Step>
        </CadData></Ecad>
      </IPC-2581>`;
    const parsedNeg = parseIpc2581Geometry(negXml);
    expect(parsedNeg.traces).toHaveLength(0);
  });

  it('ignores floating-copper warnings for unassigned copper text outside the board outline', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['top_pads_1'],
      layerSides: { top_pads_1: 'TOP' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 30 },
        { x: 0, y: 30 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 30 },
      traces: [
        // Outside board outline (legend/fab text) -> IGNORED
        { layerName: 'top_pads_1', net: '', x1: -10, y1: -8, x2: 15, y2: -8, widthMm: 0.15, lengthMm: 25, isArc: false },
        // Inside board outline -> FLAGGED
        { layerName: 'top_pads_1', net: '', x1: 5, y1: 5, x2: 10, y2: 5, widthMm: 0.15, lengthMm: 5, isArc: false },
      ],
      pads: [],
      holes: [],
      components: [],
      netPins: {},
    };
    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const floating = report.violations.filter((v) => v.rule === 'floating-copper');
    expect(floating).toHaveLength(1);
    expect(floating[0].xMm).toBeCloseTo(7.5);
    expect(floating[0].yMm).toBeCloseTo(5);
  });

  it('uses composite cross-shaped footprints so corner passives next to quad flatpacks are not flagged', () => {
    const qfpPins = [
      // North bank (x = -4..4, y = 10)
      { number: '1', x: -4, y: 10, widthMm: 0.4, heightMm: 2.0 },
      { number: '2', x: 0, y: 10, widthMm: 0.4, heightMm: 2.0 },
      { number: '3', x: 4, y: 10, widthMm: 0.4, heightMm: 2.0 },
      // South bank (x = -4..4, y = -10)
      { number: '4', x: -4, y: -10, widthMm: 0.4, heightMm: 2.0 },
      { number: '5', x: 0, y: -10, widthMm: 0.4, heightMm: 2.0 },
      { number: '6', x: 4, y: -10, widthMm: 0.4, heightMm: 2.0 },
      // West bank (x = -10, y = -4..4)
      { number: '7', x: -10, y: -4, widthMm: 2.0, heightMm: 0.4 },
      { number: '8', x: -10, y: 0, widthMm: 2.0, heightMm: 0.4 },
      { number: '9', x: -10, y: 4, widthMm: 2.0, heightMm: 0.4 },
      // East bank (x = 10, y = -4..4)
      { number: '10', x: 10, y: -4, widthMm: 2.0, heightMm: 0.4 },
      { number: '11', x: 10, y: 0, widthMm: 2.0, heightMm: 0.4 },
      { number: '12', x: 10, y: 4, widthMm: 2.0, heightMm: 0.4 },
    ];
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP'],
      layerSides: { TOP: 'TOP' },
      profileOutline: [
        { x: -20, y: -20 },
        { x: 20, y: -20 },
        { x: 20, y: 20 },
        { x: -20, y: 20 },
      ],
      boardBoundsMm: { minX: -20, minY: -20, maxX: 20, maxY: 20 },
      traces: [],
      pads: [],
      holes: [],
      packages: [
        {
          name: 'CQFP_TEST',
          heightMm: 2.0,
          assemblyBoundsMm: { minX: -12, minY: -12, maxX: 12, maxY: 12 },
          outlineBoundsMm: { minX: -12, minY: -12, maxX: 12, maxY: 12 },
          pins: qfpPins,
        },
        {
          name: 'R0603',
          heightMm: 0.5,
          assemblyBoundsMm: { minX: -0.9, minY: -0.45, maxX: 0.9, maxY: 0.45 },
          outlineBoundsMm: { minX: -0.8, minY: -0.4, maxX: 0.8, maxY: 0.4 },
          pins: [],
        },
      ],
      components: [
        { refDes: 'U28', part: 'ASIC', packageRef: 'CQFP_TEST', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 2.0, x: 0, y: 0, rotationDeg: 0 },
        // Corner pocket (-10.5, -10.5) is inside giant square [-12,12] but clear of cross-shaped body [-9,9] & leads
        { refDes: 'R807', part: 'RES', packageRef: 'R0603', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 0.5, x: -10.5, y: -10.5, rotationDeg: 0 },
        // Directly overlapping center body -> MUST still be flagged
        { refDes: 'R999', part: 'RES', packageRef: 'R0603', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 0.5, x: 0, y: 0, rotationDeg: 0 },
      ],
      netPins: {},
    };
    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    const overlaps = report.violations.filter((v) => v.rule === 'component-overlap');
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0].message).toContain('R999');
    expect(overlaps[0].message).not.toContain('R807');
  });

  it('skips dummy/no-connect nets in ERC and enforces per-rule caps and disabledRules', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP'],
      layerSides: { TOP: 'TOP' },
      profileOutline: [
        { x: 0, y: 0 },
        { x: 30, y: 0 },
        { x: 30, y: 30 },
        { x: 0, y: 30 },
      ],
      boardBoundsMm: { minX: 0, minY: 0, maxX: 30, maxY: 30 },
      traces: [
        // 5 narrow traces triggering trace-width
        { layerName: 'TOP', net: 'SIG_A', x1: 2, y1: 2, x2: 8, y2: 2, widthMm: 0.05, lengthMm: 6, isArc: false },
        { layerName: 'TOP', net: 'SIG_A', x1: 2, y1: 4, x2: 8, y2: 4, widthMm: 0.05, lengthMm: 6, isArc: false },
        { layerName: 'TOP', net: 'SIG_A', x1: 2, y1: 6, x2: 8, y2: 6, widthMm: 0.05, lengthMm: 6, isArc: false },
        { layerName: 'TOP', net: 'SIG_A', x1: 2, y1: 8, x2: 8, y2: 8, widthMm: 0.05, lengthMm: 6, isArc: false },
        { layerName: 'TOP', net: 'SIG_A', x1: 2, y1: 10, x2: 8, y2: 10, widthMm: 0.05, lengthMm: 6, isArc: false },
      ],
      pads: [],
      holes: [],
      components: [],
      netPins: {},
    };
    const nets = [
      { id: 'n1', name: '$NONE$', pinCount: 141 },
      { id: 'n2', name: 'NC_U1_5', pinCount: 2 },
      { id: 'n3', name: 'UNCONNECTED-1', pinCount: 1 },
      { id: 'n4', name: 'REAL_UNROUTED', pinCount: 3 },
    ];
    const report = runDrcChecks(geom, [], nets, [], {
      ...DRC_PRESETS.standard.config,
      maxPerRule: 2,
      maxViolations: 50,
    });
    expect(report.violations.filter((v) => v.rule === 'trace-width')).toHaveLength(2);
    expect(report.violations.filter((v) => v.rule === 'unrouted-net').map((v) => v.netName)).toEqual(['REAL_UNROUTED']);
    expect(report.violations.filter((v) => v.rule === 'single-pin-net')).toHaveLength(0);

    const disabledReport = runDrcChecks(geom, [], nets, [], {
      ...DRC_PRESETS.standard.config,
      disabledRules: ['trace-width', 'unrouted-net'],
    });
    expect(disabledReport.violations.filter((v) => v.rule === 'trace-width')).toHaveLength(0);
    expect(disabledReport.violations.filter((v) => v.rule === 'unrouted-net')).toHaveLength(0);
  });
});
