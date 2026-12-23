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
});
