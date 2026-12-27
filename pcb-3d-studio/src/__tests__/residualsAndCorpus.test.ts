import { describe, expect, it } from 'vitest';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import { analyzeIpc2581Conformance } from '../core/conformance';
import { computeBoardDiff } from '../plugins/diff/boardDiffEngine';
import { buildDeck } from '../plugins/presentation/deck';
import { buildPresentationData } from '../plugins/presentation/data';
import { buildReworkRoute, createDefaultReworkMod } from '../plugins/rework/reworkData';
import { autoRouteWithStatus } from '../plugins/rework/reworkRouting';
import { isValidBoardKey } from '../utils/boardStorage';
import { prepareTextExport } from '../utils/exportGateway';

describe('remaining residuals verification', () => {
  it('enforces strict 64-hex SHA-256 board keys', () => {
    expect(isValidBoardKey('a'.repeat(64))).toBe(true);
    expect(isValidBoardKey('board-abc')).toBe(false);
    expect(isValidBoardKey('no-board')).toBe(false);
    expect(isValidBoardKey('unknown')).toBe(false);
    expect(isValidBoardKey('')).toBe(false);
  });

  it('centrally redacts deck table cells, metadata, and SHA-256 when redaction is active', () => {
    const sha = 'f'.repeat(64);
    const data = buildPresentationData({
      boardName: 'SECRET_AVIONICS_BOARD',
      boardSha256: sha,
      boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 80 },
      stackup: null,
      ipcGeometry: null,
      conformance: null,
      nets: [{ id: 'n1', name: 'SECRET_CLK_100M', pinCount: 2 }],
      pins: [
        { id: 'U1.1', refDes: 'U99', number: '1', name: 'CLK', netId: 'n1', netName: 'SECRET_CLK_100M', elementId: 'e1' },
        { id: 'U2.1', refDes: 'U98', number: '1', name: 'IN', netId: 'n1', netName: 'SECRET_CLK_100M', elementId: 'e2' },
      ],
      bomRows: [
        { id: 'e1', refDes: 'U99', partNumber: 'MIL-PN-998877', packageName: 'BGA256', side: 'TOP', mount: 'SMT', pinCount: 256 },
        { id: 'e2', refDes: 'U98', partNumber: 'MIL-PN-112233', packageName: 'QFP64', side: 'TOP', mount: 'SMT', pinCount: 64 },
      ],
    });
    const deck = buildDeck(data, {
      title: 'SECRET_AVIONICS_BOARD Review',
      subtitle: 'Confidential',
      author: 'Jane Engineer',
      classification: 'RESTRICTED',
      revision: 'REV-X9',
      audience: 'executive',
      theme: 'dark-engineering',
      redaction: { boardName: true, netNames: true, partNumbers: true, refDes: true },
      includedSections: null,
      dateIso: '2026-12-27T00:00:00Z',
    });
    const serialized = JSON.stringify(deck);
    expect(serialized).not.toContain('SECRET_AVIONICS_BOARD');
    expect(serialized).not.toContain('SECRET_CLK_100M');
    expect(serialized).not.toContain('MIL-PN-998877');
    expect(serialized).not.toContain('U99');
    expect(serialized).not.toContain('Jane Engineer');
    expect(serialized).not.toContain('REV-X9');
    expect(serialized).not.toContain(sha.slice(0, 16));
  });

  it('blocks redacted exports containing forbidden tokens via exportGateway', () => {
    const res = prepareTextExport(
      {
        format: 'csv',
        label: 'bom',
        policy: { redacted: true, classification: 'RESTRICTED', forbiddenTokens: ['U1', 'SECRET_NET'] },
        boardIdentity: { boardName: 'BOARD_X', sourceSha256: 'e'.repeat(64) },
      },
      'RefDes,Net\nU1,SECRET_NET\n',
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.hits).toContain('U1');
      expect(res.hits).toContain('SECRET_NET');
    }
  });

  it('splits through-board rework route at transitionViaPt with accurate segmentSides', () => {
    const base = createDefaultReworkMod('TOP', 1);
    const mod = {
      ...base,
      side: 'TOP' as const,
      toSide: 'BOT' as const,
      fromPt: { xMm: 0, yMm: 0 },
      toPt: { xMm: 40, yMm: 0 },
      waypoints: [{ xMm: 10, yMm: 0 }, { xMm: 30, yMm: 0 }],
      transitionViaPt: { xMm: 20, yMm: 0 },
    };
    const route = buildReworkRoute(mod);
    // Points: [0,0], [10,0], [20,0] (via), [30,0], [40,0]
    expect(route.viaIndex).toBe(2);
    expect(route.points[2]).toEqual({ xMm: 20, yMm: 0 });
    expect(route.segmentSides).toEqual(['TOP', 'TOP', 'BOT', 'BOT']);
  });

  it('reports blocked status when auto-route target is completely enclosed', () => {
    const base = createDefaultReworkMod('TOP', 1);
    const mod = {
      ...base,
      side: 'TOP' as const,
      fromPt: { xMm: 0, yMm: 0 },
      toPt: { xMm: 20, yMm: 0 },
      waypoints: [],
    };
    const obstacles = [
      { id: 'w1', label: 'N', kind: 'component' as const, side: 'TOP' as const, minXMm: 16, minYMm: 2, maxXMm: 24, maxYMm: 6, heightMm: 5 },
      { id: 'w2', label: 'S', kind: 'component' as const, side: 'TOP' as const, minXMm: 16, minYMm: -6, maxXMm: 24, maxYMm: -2, heightMm: 5 },
      { id: 'w3', label: 'E', kind: 'component' as const, side: 'TOP' as const, minXMm: 22, minYMm: -6, maxXMm: 26, maxYMm: 6, heightMm: 5 },
      { id: 'w4', label: 'W', kind: 'component' as const, side: 'TOP' as const, minXMm: 14, minYMm: -6, maxXMm: 18, maxYMm: 6, heightMm: 5 },
    ];
    const result = autoRouteWithStatus(mod, obstacles);
    expect(result.status).toBe('blocked');
    expect(result.remainingHits).toBeGreaterThan(0);
  });

  it('uses Procrustes alignment in computeBoardDiff so outline growth causes zero phantom moves', () => {
    const mkGeom = (maxX: number, maxY: number): IpcBoardGeometry => ({
      unit: 'MILLIMETER',
      conductorLayers: ['L1'],
      layerSides: { L1: 'TOP' },
      profileOutline: [{ x: 0, y: 0 }, { x: maxX, y: 0 }, { x: maxX, y: maxY }, { x: 0, y: maxY }],
      boardBoundsMm: { minX: 0, minY: 0, maxX, maxY },
      traces: [],
      pads: [],
      holes: [],
      components: [
        { refDes: 'U1', part: 'P1', packageRef: 'QFN', layerRef: 'L1', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10, y: 10, rotationDeg: 0 },
        { refDes: 'U2', part: 'P2', packageRef: 'QFN', layerRef: 'L1', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 50, y: 10, rotationDeg: 0 },
        { refDes: 'U3', part: 'P3', packageRef: 'QFN', layerRef: 'L1', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 50, y: 40, rotationDeg: 0 },
        { refDes: 'U4', part: 'P4', packageRef: 'QFN', layerRef: 'L1', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10, y: 40, rotationDeg: 0 },
      ],
      packages: [],
      netPins: {},
    });
    const diff = computeBoardDiff('RevA', mkGeom(100, 80), null, 'RevB', mkGeom(140, 120), null, 64);
    expect(diff.alignment?.mode).toBe('procrustes');
    expect(diff.alignment?.rmsResidualMm).toBe(0);
    expect(diff.bomDeltas).toHaveLength(0);
  });

  it('runs 28-copper-layer / 32-NPTH synthetic Xpedition fixture through compat → sanitize → parse → conformance', () => {
    const layersXml: string[] = [];
    const stackupXml: string[] = [];
    const featureLayersXml: string[] = [];
    for (let i = 1; i <= 28; i++) {
      const name = `L${i}`;
      const side = i === 1 ? 'TOP' : i === 28 ? 'BOTTOM' : 'INTERNAL';
      layersXml.push(`<Layer name="${name}" layerFunction="CONDUCTOR" side="${side}" polarity="POSITIVE"/>`);
      stackupXml.push(`<StackupLayer layerOrGroupRef="${name}" thickness="0.0014" sequence="${i * 2 - 1}"/>`);
      if (i < 28) {
        const dName = `DIEL_${i}`;
        layersXml.push(`<Layer name="${dName}" layerFunction="DIELECTRIC" side="INTERNAL" polarity="POSITIVE"/>`);
        stackupXml.push(`<StackupLayer layerOrGroupRef="${dName}" thickness="0.006" sequence="${i * 2}"/>`);
      }
      if (i === 1) {
        featureLayersXml.push(
          `<LayerFeature layerRef="${name}"><Set net="SIG_A"><Features><Location x="0.5" y="0.5"/><Polyline><PolyBegin x="0.5" y="0.5"/><PolyStepSegment x="2.5" y="0.5"/><LineDesc lineEnd="ROUND" lineWidth="0.006"/></Polyline></Features></Set></LayerFeature>`,
        );
      }
    }
    const npthPadsXml: string[] = [];
    for (let h = 1; h <= 32; h++) {
      const hx = (0.25 + (h % 8) * 0.4).toFixed(3);
      const hy = (0.25 + Math.floor((h - 1) / 8) * 0.4).toFixed(3);
      npthPadsXml.push(
        `<Set net="NPTH_${h}"><Hole name="MTG_${h}" type="ROUND" diameter="0.125" x="${hx}" y="${hy}" platingStatus="NONPLATED"/></Set>`,
      );
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="B">
  <Content roleRef="Owner"><FunctionMode mode="FULL" level="3"/></Content>
  <Ecad name="XpeditionTest">
    <CadHeader units="INCH"/>
    <CadData>
      ${layersXml.join('\n      ')}
      <Layer name="DRILL_NPTH" layerFunction="DRILL" side="ALL" polarity="POSITIVE"/>
      <Stackup name="MAIN" overallThickness="0.2012">
        <StackupGroup name="G1" thickness="0.2012">
          ${stackupXml.join('\n          ')}
        </StackupGroup>
      </Stackup>
      <Step name="PCB">
        <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="4" y="0"/><PolyStepSegment x="4" y="3"/><PolyStepSegment x="0" y="3"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
        <Package name="QFN16" type="QFN"><Outline><Polygon><PolyBegin x="-0.1" y="-0.1"/><PolyStepSegment x="0.1" y="-0.1"/><PolyStepSegment x="0.1" y="0.1"/><PolyStepSegment x="-0.1" y="0.1"/><PolyStepSegment x="-0.1" y="-0.1"/></Polygon></Outline></Package>
        <Component refDes="U1" part="PART1" packageRef="QFN16" layerRef="L1" mountType="SMT"><Location x="1" y="1"/><Xform rotation="0"/></Component>
        <LogicalNet name="SIG_A"><PinRef componentRef="U1" pin="1"/></LogicalNet>
        ${featureLayersXml.join('\n        ')}
        <LayerFeature layerRef="DRILL_NPTH">
          ${npthPadsXml.join('\n          ')}
        </LayerFeature>
      </Step>
    </CadData>
  </Ecad>
</IPC-2581>`;

    const compat = normalizeIpc2581Compatibility(xml);
    const san = sanitizeIpc2581Stackup(compat.xml, true);
    const stackup = parseIpc2581Stackup(san.xml);
    const geom = parseIpc2581Geometry(san.xml);
    const conf = analyzeIpc2581Conformance(san.xml);

    expect(stackup).not.toBeNull();
    expect(geom.conductorLayers.length).toBe(28);
    expect(geom.holes.length).toBe(32);
    expect(geom.holes.every((h) => h.platingStatus === 'NONPLATED')).toBe(true);
    expect(geom.components.length).toBe(1);
    expect(geom.traces.length).toBeGreaterThanOrEqual(1);
    expect(conf.layerCount).toBe(56);
    expect(conf.componentCount).toBe(1);
    expect(conf.netCount).toBe(1);
    expect(conf.units).toBe('INCH');
  });
});
