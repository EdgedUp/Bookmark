import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import { analyzeIpc2581Conformance } from '../core/conformance';
import {
  buildConnectivity, buildCopperIslandOverlay, findAlternatePaths, findPath,
} from '../plugins/connectivity/connectivity';
import { computeBoardDiff } from '../plugins/diff/boardDiffEngine';
import { buildDeck } from '../plugins/presentation/deck';
import { buildPresentationData } from '../plugins/presentation/data';
import { buildReworkRoute, createDefaultReworkMod } from '../plugins/rework/reworkData';
import { autoRouteWithStatus } from '../plugins/rework/reworkRouting';
import { useViewerStore } from '../state/viewerStore';
import { isValidBoardKey } from '../utils/boardStorage';
import {
  deriveBoardForbiddenTokens,
  prepareBinaryExport,
  prepareTextExport,
} from '../utils/exportGateway';

describe('remaining residuals verification', () => {
  it('enforces strict 64-hex SHA-256 board keys', () => {
    expect(isValidBoardKey('a'.repeat(64))).toBe(true);
    expect(isValidBoardKey('board-abc')).toBe(false);
    expect(isValidBoardKey('no-board')).toBe(false);
    expect(isValidBoardKey('unknown')).toBe(false);
    expect(isValidBoardKey('')).toBe(false);
  });

  it('clears all board-scoped XML and diagnostic fields on beginSession', () => {
    const store = useViewerStore.getState();
    store.setConversionFailure({
      errorText: 'prior error',
      rawXmlName: 'prior-board.xml',
      rawXmlText: '<IPC-2581/>',
      rawOriginalXmlText: '<IPC-2581/>',
      stackupSanitization: { changed: true } as never,
      conversionDiagnostics: { warnings: [] } as never,
      lastException: null,
    });
    store.beginSession('file');
    const next = useViewerStore.getState();
    expect(next.rawXmlName).toBeNull();
    expect(next.rawXmlText).toBeNull();
    expect(next.rawOriginalXmlText).toBeNull();
    expect(next.conversionDiagnostics).toBeNull();
    expect(next.stackupSanitization).toBeNull();
    expect(next.errorText).toBeNull();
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

  it('activates exportGateway: derives tokens from board, scrubs redacted filenames, embeds manifest, blocks redacted binary', () => {
    const tokens = deriveBoardForbiddenTokens({
      boardName: 'AVIONICS_X1',
      rawXmlName: 'AVIONICS_X1_REV3.xml',
      sourceSha256: 'e'.repeat(64),
      nets: [{ name: 'CLK_100M' }],
      bomRows: [{ refDes: 'U1', partNumber: 'MIL-123' }],
    });
    expect(tokens).toContain('AVIONICS_X1_REV3');
    expect(tokens).toContain('CLK_100M');
    expect(tokens).toContain('U1');

    const scrubbed = prepareTextExport(
      {
        format: 'csv',
        label: 'AVIONICS_X1-bom',
        policy: { redacted: true, classification: 'RESTRICTED', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_X1', sourceSha256: 'e'.repeat(64) },
      },
      'RefDes,Net\nU1,CLK_100M\n',
    );
    expect(scrubbed.ok).toBe(true);
    if (scrubbed.ok) {
      expect(scrubbed.content).not.toContain('U1');
      expect(scrubbed.content).not.toContain('CLK_100M');
      expect(scrubbed.content).toContain('TOK-');
    }

    const clean = prepareTextExport(
      {
        format: 'json',
        label: 'AVIONICS_X1-report',
        policy: { redacted: true, classification: 'RESTRICTED', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_X1', sourceSha256: 'e'.repeat(64) },
      },
      JSON.stringify({ status: 'ok', count: 4 }),
    );
    expect(clean.ok).toBe(true);
    if (clean.ok) {
      expect(clean.fileName).not.toContain('AVIONICS_X1');
      expect(clean.content).toContain('_exportManifest');
    }

    const binBlocked = prepareBinaryExport(
      {
        format: 'png',
        label: 'AVIONICS_X1-capture',
        policy: { redacted: true, classification: 'RESTRICTED', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_X1', sourceSha256: 'e'.repeat(64) },
      },
      new Uint8Array([137, 80, 78, 71]),
    );
    expect(binBlocked.ok).toBe(false);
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

  it('runs real-shape 28-layer / 32-NPTH Xpedition fixture (INCH + mil copper, Pad-only drills, id ="r20", pours, BOM) through compat → sanitize → parse → conformance', () => {
    const layersXml: string[] = [];
    const stackupXml: string[] = [];
    const featureLayersXml: string[] = [];
    const componentsXml: string[] = [];
    const bomItemsXml: string[] = [];
    // 28 copper layers at 0.0014 in (1.4 mil) + 27 featureless dielectrics at 0.0055 in => 0.1877 in (4.7676 mm)
    for (let i = 1; i <= 28; i++) {
      const name = `L${i}`;
      const side = i === 1 ? 'TOP' : i === 28 ? 'BOTTOM' : 'INTERNAL';
      layersXml.push(`<Layer name="${name}" layerFunction="CONDUCTOR" side="${side}" polarity="POSITIVE"/>`);
      stackupXml.push(`<StackupLayer layerOrGroupRef="${name}" thickness="0.0014" sequence="${i * 2 - 1}"/>`);
      if (i < 28) {
        const dName = `DIEL_${i}`;
        layersXml.push(`<Layer name="${dName}" layerFunction="DIELECTRIC" side="INTERNAL" polarity="POSITIVE"/>`);
        stackupXml.push(`<StackupLayer layerOrGroupRef="${dName}" thickness="0.0055" sequence="${i * 2}"/>`);
      }
      if (i === 1) {
        const traces: string[] = [];
        for (let t = 0; t < 20; t++) {
          const y = (0.3 + t * 0.1).toFixed(3);
          traces.push(`<Polyline><PolyBegin x="0.5" y="${y}"/><PolyStepSegment x="3.5" y="${y}"/><LineDesc lineEnd="ROUND" lineWidth="0.006"/></Polyline>`);
        }
        featureLayersXml.push(
          `<LayerFeature layerRef="${name}"><Set net="SIG_A"><Features><Location x="0.5" y="0.3"/>${traces.join('')}</Features></Set>` +
          `<Set net="GND"><Features><Location x="0" y="0"/><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="4" y="0"/><PolyStepSegment x="4" y="3"/><PolyStepSegment x="0" y="3"/><PolyStepSegment x="0" y="0"/></Polygon></Features></Set></LayerFeature>`,
        );
      }
    }
    for (let c = 1; c <= 12; c++) {
      const cx = (0.5 + (c % 4) * 0.8).toFixed(3);
      const cy = (0.5 + Math.floor((c - 1) / 4) * 0.8).toFixed(3);
      componentsXml.push(`<Component refDes="U${c}" part="PART_${c}" packageRef="QFN16" layerRef="L1" mountType="SMT"><Location x="${cx}" y="${cy}"/><Xform rotation="0"/></Component>`);
      bomItemsXml.push(`<BomItem OEMDesignNumberRef="PART_${c}" quantity="1"><RefDes name="U${c}" packageRef="QFN16"/></BomItem>`);
    }
    // Pad-only drills with Xpedition spacing (id ="r20"): 32 NPTH + 8 plated vias
    const npthPadsXml: string[] = [];
    for (let h = 1; h <= 32; h++) {
      const hx = (0.25 + (h % 8) * 0.4).toFixed(3);
      const hy = (0.25 + Math.floor((h - 1) / 8) * 0.4).toFixed(3);
      npthPadsXml.push(
        `<Set net="NPTH_${h}"><NonstandardAttribute name=".drill" value="non_plated"/><Features><Pad padstackDefRef="NPTH_PAD"><StandardPrimitiveRef id ="r20"/><Location x="${hx}" y="${hy}"/></Pad></Features></Set>`,
      );
    }
    for (let v = 1; v <= 8; v++) {
      const vx = (0.3 + v * 0.35).toFixed(3);
      npthPadsXml.push(
        `<Set net="GND"><NonstandardAttribute name=".drill" value="via"/><Features><Pad padstackDefRef="VIA_PAD"><StandardPrimitiveRef id ="r20"/><Location x="${vx}" y="2.2"/></Pad></Features></Set>`,
      );
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="B">
  <Content roleRef="Owner">
    <FunctionMode mode="FULL" level="3"/>
    <DictionaryStandard units="INCH"><EntryStandard id ="r20"><Circle diameter="0.125"/></EntryStandard></DictionaryStandard>
  </Content>
  <Ecad name="XpeditionRealShape">
    <CadHeader units="INCH"/>
    <CadData>
      ${layersXml.join('\n      ')}
      <Layer name="DRILL_NPTH" layerFunction="DRILL" side="ALL" polarity="POSITIVE"/>
      <Stackup name="MAIN" overallThickness="0.1877">
        <StackupGroup name="G1" thickness="0.1877">
          ${stackupXml.join('\n          ')}
        </StackupGroup>
      </Stackup>
      <Step name="PCB">
        <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="4" y="0"/><PolyStepSegment x="4" y="3"/><PolyStepSegment x="0" y="3"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
        <Package name="QFN16" type="QFN"><Outline><Polygon><PolyBegin x="-0.1" y="-0.1"/><PolyStepSegment x="0.1" y="-0.1"/><PolyStepSegment x="0.1" y="0.1"/><PolyStepSegment x="-0.1" y="0.1"/><PolyStepSegment x="-0.1" y="-0.1"/></Polygon></Outline></Package>
        ${componentsXml.join('\n        ')}
        <LogicalNet name="SIG_A"><PinRef componentRef="U1" pin="1"/></LogicalNet>
        <LogicalNet name="GND"><PinRef componentRef="U1" pin="2"/></LogicalNet>
        ${featureLayersXml.join('\n        ')}
        <LayerFeature layerRef="DRILL_NPTH">
          ${npthPadsXml.join('\n          ')}
        </LayerFeature>
      </Step>
      <Bom>${bomItemsXml.join('')}</Bom>
    </CadData>
  </Ecad>
</IPC-2581>`;

    const compat = normalizeIpc2581Compatibility(xml);
    expect(compat.drillPadsRewritten).toBe(40);
    expect(compat.drillNonPlated).toBe(32);
    expect(compat.drillPlated).toBe(8);

    const san = sanitizeIpc2581Stackup(compat.xml);
    const stackup = parseIpc2581Stackup(san.xml);
    const geom = parseIpc2581Geometry(san.xml);
    const conf = analyzeIpc2581Conformance(san.xml);

    expect(stackup).not.toBeNull();
    expect(geom.conductorLayers.length).toBe(28);
    expect(geom.components.length).toBe(12);
    expect(geom.traces.length).toBe(20);
    expect((geom.polygons ?? []).length).toBeGreaterThanOrEqual(1);
    expect(geom.holes.length).toBe(40);
    expect(geom.holes.filter((h) => /NONPLATED/i.test(h.platingStatus)).length).toBe(32);
    expect(geom.holes.filter((h) => /VIA|PLATED/i.test(h.platingStatus) && !/NONPLATED/i.test(h.platingStatus)).length).toBe(8);
    expect(conf.layerCount).toBe(56);
    expect(conf.componentCount).toBe(12);
    expect(conf.netCount).toBe(2);
    expect(conf.units).toBe('INCH');
    // 0.1877 in * 25.4 mm/in = 4.76758 mm (exact overall thickness preserved)
    expect(stackup?.overallThicknessMm ?? 0).toBeCloseTo(4.7676, 3);
  });
});

function runFullPipeline(xml: string) {
  const compat = normalizeIpc2581Compatibility(xml);
  // sanitizeIpc2581Stackup always repairs mixed units (no repairUnits flag).
  const san = sanitizeIpc2581Stackup(compat.xml);
  const stackup = parseIpc2581Stackup(san.xml);
  const geom = parseIpc2581Geometry(san.xml);
  const conf = analyzeIpc2581Conformance(san.xml);
  const conn = buildConnectivity({
    nets: [],
    pins: [],
    bomRows: [],
    ipcGeometry: geom,
    rawXml: san.xml,
  });
  const holesByStatus = {
    npth: geom.holes.filter((h) => /NONPLATED|NPTH/i.test(h.platingStatus)).length,
    plated: geom.holes.filter((h) => /VIA|PLATED/i.test(h.platingStatus) && !/NONPLATED|NPTH/i.test(h.platingStatus)).length,
    tooling: geom.holes.filter((h) => /TOOL/i.test(h.platingStatus)).length,
  };
  const layerCountsByFn: Record<string, number> = {};
  for (const l of stackup.orderedLayers) {
    const fn = l.materialType || 'UNKNOWN';
    layerCountsByFn[fn] = (layerCountsByFn[fn] ?? 0) + 1;
  }
  const totalPhysicalIslands = conn.nets.reduce((sum, n) => sum + (n.physicalIslands ?? 0), 0);
  const bomCount = (san.xml.match(/<BomItem\b/gi) ?? []).length;
  return { compat, san, stackup, geom, conf, conn, holesByStatus, layerCountsByFn, totalPhysicalIslands, bomCount };
}

describe('Item 2 — Multi-vendor IPC-2581 corpus gate (compat → sanitize → parse → conformance → geometry → connectivity)', () => {
  const SAMPLES_DIR = resolve(__dirname, '../../../pcb-3d-viewer/samples');

  it('(a) KiCad sample (miao.xml) exact snapshot', () => {
    const raw = readFileSync(resolve(SAMPLES_DIR, 'kicad-miao/miao.xml'), 'utf8');
    const r = runFullPipeline(raw);
    expect(r.conf.units).toBe('INCH');
    expect(r.conf.layerCount).toBe(32);
    expect(r.conf.componentCount).toBe(18);
    expect(r.geom.components.length).toBe(18);
    expect(r.bomCount).toBe(16);
    // 81 drilled holes + 4 plated SlotCavity slots (SLOT1-4), each
    // contributing a representative hole (P1-10).
    expect(r.geom.holes.length).toBe(85);
    expect(r.geom.slots).toHaveLength(4);
    expect(r.geom.slots?.map((slot) => slot.name)).toEqual(['SLOT1', 'SLOT2', 'SLOT3', 'SLOT4']);
    expect(r.geom.slots?.every((slot) => slot.net === 'Net-(J1-SHIELD)' && slot.platingStatus === 'PLATED')).toBe(true);
    expect(r.holesByStatus).toEqual({ npth: 2, plated: 83, tooling: 0 });
    expect(r.geom.conductorLayers).toEqual(['F.Cu', 'B.Cu']);
    expect(r.geom.traces.length).toBe(380);
    expect(r.geom.pads.length).toBe(240);
    expect(r.stackup.overallThicknessMm).toBeCloseTo(1.6002, 4);
    expect(r.conn.nets.length).toBe(33);
    // Was 37 before P1-10: the 4 plated shield slots now contribute
    // representative holes that bridge Net-(J1-SHIELD) copper islands.
    expect(r.totalPhysicalIslands).toBe(33);
    // Phase 1 copper islands: +3.3V copper is one island on the two
    // conductor layers; DRILL/ROUT LayerFeature membership must not
    // leak into net.layers (or inflate the layer count / warnings).
    const rail = r.conn.nets.find((n) => n.name === '+3.3V')!;
    expect(rail.fanout).toBe(5);
    expect(rail.physicalIslands).toBe(1);
    expect(rail.layers).toEqual(['F.Cu', 'B.Cu']);
    expect(rail.warnings).toEqual([]);
    // Phase 2: single-island nets carry no membership payload; every
    // miao net is single-island, so no net exports copperIslands.
    expect(rail.copperIslands).toBeUndefined();
    for (const n of r.conn.nets) expect(n.copperIslands).toBeUndefined();
    // Phase 3: +3.3V is 1 island, so no total/truncated fields and no
    // overlay payload is built for it.
    expect(rail.copperIslandsTotal).toBeUndefined();
    expect(rail.copperIslandsTruncated).toBeUndefined();
    expect(buildCopperIslandOverlay(r.geom, '+3.3V')).toBeNull();
    for (const n of r.conn.nets) {
      for (const l of n.layers) expect(r.geom.conductorLayers).toContain(l);
    }
  });

  it('(b) Altium sample (LDO-PCB.cvg) exact snapshot', () => {
    const raw = readFileSync(resolve(SAMPLES_DIR, 'altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const r = runFullPipeline(raw);
    expect(r.geom.components.length).toBe(5);
    expect(r.bomCount).toBe(3);
    // Altium labels "Dielectric 1" layerFunction=CONDUCTOR but material FR-4;
    // dielectric material wins, so it is not a conductor layer.
    expect(r.geom.conductorLayers).toEqual(['Top Layer', 'Bottom Layer']);
    expect(r.stackup.overallThicknessMm).toBeCloseTo(0.41148, 5);
    expect(r.conf.layerCount).toBe(22);
    expect(r.conf.componentCount).toBe(5);
    // Was 10: Altium emits LayerHole (PadStack, net+span) AND bare Hole
    // (drill layer) per via; deduped to the 5 physical vias (P1-11).
    expect(r.geom.holes.length).toBe(5);
    expect(r.holesByStatus).toEqual({ npth: 0, plated: 5, tooling: 0 });
    expect(r.geom.traces.length).toBe(23);
    expect(r.conn.nets.length).toBe(4);
    expect(r.totalPhysicalIslands).toBe(8);

    // Altium's literal "No Net" labels unconnected/mechanical pins.
    // It remains a geometry row, but must classify no-connect so the
    // logical pathfinder cannot teleport J1/U1/J2 unconnected pins
    // together instead of following the regulator path.
    const noNet = r.conn.nets.find((n) => n.name === 'No Net')!;
    expect(noNet.netClass).toBe('no-connect');
    expect(noNet.physicalIslands).toBe(5);
    expect(noNet.warnings).not.toContain('5 physical copper islands');

    const path = findPath(r.conn, '+5V', 'J2', { avoidPowerGround: true });
    expect(path.found).toBe(true);
    expect(path.steps.map((s) => s.label)).toEqual([
      '+5V', 'U1.3', 'U1', 'U1.5', '+3V3', 'J2.1', 'J2',
    ]);
    const alternates = findAlternatePaths(r.conn, '+5V', 'J2', 3, {
      avoidPowerGround: true,
    });
    expect(path.shortcutNets).toEqual(['+3V3']);
    for (const alternate of alternates) {
      expect(alternate.steps.map((s) => s.label)).not.toContain('No Net');
    }
    // U1 is a 5-pin IC whose part/package string carries no regulator
    // keyword (SOT23-5 package ref only), so the strict multi-pin IC
    // penalty applies to the primary path and is flagged, narrowing
    // the old GND-alternate cost gap (ground 200 vs power 50 + 120).
    expect(path.multiPinIcComponents).toEqual(['U1']);
    const gndAlt = alternates.find((a) => a.shortcutNets.includes('GND'));
    if (gndAlt) expect(gndAlt.cost).toBeGreaterThan(path.cost);
  });

  it('(c) Xpedition-style mixed units (INCH geometry + mil copper), Pad-only drills, 32 NPTH, featureless dielectrics, 28 Cu layers', () => {
    const layersXml: string[] = [];
    const stackupXml: string[] = [];
    // 28 copper layers entered in mil-scale (1.4 instead of 0.0014 in) + 27 featureless dielectrics at 5.5 mil (0.0055 in)
    // True INCH thickness would be 28*0.0014 + 27*0.0055 = 0.1877 in = 4.7676 mm
    for (let i = 1; i <= 28; i++) {
      const name = `CU_${i}`;
      const side = i === 1 ? 'TOP' : i === 28 ? 'BOTTOM' : 'INTERNAL';
      layersXml.push(`<Layer name="${name}" layerFunction="CONDUCTOR" side="${side}" polarity="POSITIVE"/>`);
      stackupXml.push(`<StackupLayer layerOrGroupRef="${name}" thickness="1.4" sequence="${i * 2 - 1}"/>`);
      if (i < 28) {
        layersXml.push(`<Layer name="DIEL_${i}" layerFunction="DIELCORE" side="INTERNAL" polarity="POSITIVE"/>`);
        stackupXml.push(`<StackupLayer layerOrGroupRef="DIEL_${i}" thickness="0.0055" sequence="${i * 2}"/>`);
      }
    }
    const padsXml: string[] = [];
    for (let h = 1; h <= 32; h++) {
      const hx = (0.25 + (h % 8) * 0.4).toFixed(3);
      const hy = (0.25 + Math.floor((h - 1) / 8) * 0.4).toFixed(3);
      padsXml.push(
        `<Set net="NPTH_${h}"><NonstandardAttribute name=".drill" value="non_plated"/><Features><Pad padstackDefRef="NPTH"><StandardPrimitiveRef id ="r20"/><Location x="${hx}" y="${hy}"/></Pad></Features></Set>`,
      );
    }
    for (let v = 1; v <= 8; v++) {
      const vx = (0.3 + v * 0.35).toFixed(3);
      padsXml.push(
        `<Set net="GND"><NonstandardAttribute name=".drill" value="via"/><Features><Pad padstackDefRef="VIA"><StandardPrimitiveRef id ="r20"/><Location x="${vx}" y="2.2"/></Pad></Features></Set>`,
      );
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="B">
  <Content roleRef="Owner">
    <FunctionMode mode="FULL" level="3"/>
    <DictionaryStandard units="INCH"><EntryStandard id ="r20"><Circle diameter="0.125"/></EntryStandard></DictionaryStandard>
  </Content>
  <Ecad name="XpeditionMixed">
    <CadHeader units="INCH"/>
    <CadData>
      ${layersXml.join('\n      ')}
      <Layer name="DRILL_THRU" layerFunction="DRILL" side="ALL" polarity="POSITIVE"/>
      <Stackup name="MAIN" overallThickness="0.1877">
        <StackupGroup name="G1" thickness="0.1877">
          ${stackupXml.join('\n          ')}
        </StackupGroup>
      </Stackup>
      <Step name="PCB">
        <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="4" y="0"/><PolyStepSegment x="4" y="3"/><PolyStepSegment x="0" y="3"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
        <Package name="QFN16" type="QFN"><Outline><Polygon><PolyBegin x="-0.1" y="-0.1"/><PolyStepSegment x="0.1" y="-0.1"/><PolyStepSegment x="0.1" y="0.1"/><PolyStepSegment x="-0.1" y="0.1"/><PolyStepSegment x="-0.1" y="-0.1"/></Polygon></Outline></Package>
        <Component refDes="U1" part="PN_U1" packageRef="QFN16" layerRef="CU_1" mountType="SMT"><Location x="1" y="1"/><Xform rotation="0"/></Component>
        <Component refDes="U2" part="PN_U2" packageRef="QFN16" layerRef="CU_1" mountType="SMT"><Location x="2" y="1"/><Xform rotation="0"/></Component>
        <LogicalNet name="GND"><PinRef componentRef="U1" pin="1"/><PinRef componentRef="U2" pin="1"/></LogicalNet>
        <LayerFeature layerRef="CU_1">
          <Set net="GND"><Features><Location x="1" y="1"/><Line startX="1" startY="1" endX="2" endY="1"><LineDesc lineEnd="ROUND" lineWidth="0.01"/></Line></Features></Set>
        </LayerFeature>
        <LayerFeature layerRef="DRILL_THRU">${padsXml.join('\n          ')}</LayerFeature>
      </Step>
      <Bom>
        <BomItem OEMDesignNumberRef="PN_U1" quantity="1"><RefDes name="U1" packageRef="QFN16"/></BomItem>
        <BomItem OEMDesignNumberRef="PN_U2" quantity="1"><RefDes name="U2" packageRef="QFN16"/></BomItem>
      </Bom>
    </CadData>
  </Ecad>
</IPC-2581>`;
    const r = runFullPipeline(xml);
    expect(r.compat.drillPadsRewritten).toBe(40);
    expect(r.compat.drillNonPlated).toBe(32);
    expect(r.compat.drillPlated).toBe(8);
    expect(r.san.repaired).toBe(true);
    expect(r.san.issues.some((i) => /rescaled/i.test(i.code))).toBe(true);
    expect(r.geom.conductorLayers.length).toBe(28);
    expect(r.geom.components.length).toBe(2);
    expect(r.bomCount).toBe(2);
    expect(r.geom.holes.length).toBe(40);
    expect(r.holesByStatus.npth).toBe(32);
    expect(r.holesByStatus.plated).toBe(8);
    expect(r.conf.units).toBe('INCH');
    expect(r.conf.layerCount).toBe(56);
    expect(r.stackup.overallThicknessMm ?? 0).toBeCloseTo(4.7676, 3);
    expect(r.san.repairedTotalThicknessMm ?? 0).toBeCloseTo(4.7676, 1);
    const gnd = r.conn.nets.find((n) => n.name === 'GND');
    expect(gnd).toBeDefined();
    // 1 trace on CU_1 + 8 isolated plated GND vias at y=2.2 (no connecting pour in this fixture) = 9 islands
    expect(gnd!.physicalIslands).toBe(9);
  });

  it('(d) thick >25mm self-consistent board preserves exact 30.0mm overall and laminate thickness', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="B">
  <Content roleRef="Owner"><FunctionMode mode="FULL" level="3"/></Content>
  <Ecad name="ThickBackplane">
    <CadHeader units="MILLIMETER"/>
    <CadData>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP" polarity="POSITIVE"/>
      <Layer name="CORE_THICK" layerFunction="DIELCORE" side="INTERNAL" polarity="POSITIVE"/>
      <Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM" polarity="POSITIVE"/>
      <Stackup name="MAIN" overallThickness="30.0">
        <StackupGroup name="G1" thickness="30.0">
          <StackupLayer layerOrGroupRef="TOP" thickness="0.2" sequence="1"/>
          <StackupLayer layerOrGroupRef="CORE_THICK" thickness="29.6" sequence="2"/>
          <StackupLayer layerOrGroupRef="BOT" thickness="0.2" sequence="3"/>
        </StackupGroup>
      </Stackup>
      <Step name="PCB">
        <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="100" y="0"/><PolyStepSegment x="100" y="80"/><PolyStepSegment x="0" y="80"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
        <Package name="CONN" type="TH"><Outline><Polygon><PolyBegin x="-2" y="-2"/><PolyStepSegment x="2" y="-2"/><PolyStepSegment x="2" y="2"/><PolyStepSegment x="-2" y="2"/><PolyStepSegment x="-2" y="-2"/></Polygon></Outline></Package>
        <Component refDes="J1" part="BP_CONN" packageRef="CONN" layerRef="TOP" mountType="THMT"><Location x="50" y="40"/><Xform rotation="0"/></Component>
        <LogicalNet name="PWR"><PinRef componentRef="J1" pin="1"/></LogicalNet>
        <LayerFeature layerRef="TOP"><Set net="PWR"><Features><Location x="50" y="40"/><Line startX="40" startY="40" endX="60" endY="40"><LineDesc lineEnd="ROUND" lineWidth="1.0"/></Line></Features></Set></LayerFeature>
      </Step>
      <Bom><BomItem OEMDesignNumberRef="BP_CONN" quantity="1"><RefDes name="J1" packageRef="CONN"/></BomItem></Bom>
    </CadData>
  </Ecad>
</IPC-2581>`;
    const r = runFullPipeline(xml);
    expect(r.stackup.overallThicknessMm ?? 0).toBeCloseTo(30.0, 4);
    const layerSumMm = r.stackup.orderedLayers.reduce((s, l) => s + (l.thicknessMm ?? 0), 0);
    expect(layerSumMm).toBeCloseTo(30.0, 4);
    expect(r.geom.conductorLayers.length).toBe(2);
    expect(r.geom.components.length).toBe(1);
    expect(r.bomCount).toBe(1);
    expect(r.conn.nets.find((n) => n.name === 'PWR')?.physicalIslands).toBe(1);
  });

  it('(e) KiCad blind/buried vias sample exact snapshot', () => {
    const raw = readFileSync(resolve(SAMPLES_DIR, 'kicad-blind-buried-vias/blind-buried-vias.xml'), 'utf8');
    const r = runFullPipeline(raw);
    expect(r.geom.conductorLayers.length).toBe(24);
    expect(r.geom.conductorLayers[0]).toBe('F.Cu');
    expect(r.geom.conductorLayers[23]).toBe('B.Cu');
    expect(r.geom.components.length).toBe(2);
    expect(r.bomCount).toBe(1);
    expect(r.geom.holes.length).toBe(7);
    expect(r.holesByStatus).toEqual({ npth: 0, plated: 7, tooling: 0 });
    expect(r.stackup.overallThicknessMm).toBeCloseTo(2.439979, 5);
    expect(r.conf.layerCount).toBe(78);
    expect(r.conn.nets.length).toBe(1);
    expect(r.totalPhysicalIslands).toBe(1);
    const spans = r.geom.holes.map((h) => `${h.fromLayer}>${h.toLayer}`).sort();
    expect(spans).toEqual([
      'F.Cu>B.Cu', 'F.Cu>In1.Cu', 'F.Cu>In1.Cu',
      'In1.Cu>In22.Cu', 'In1.Cu>In22.Cu', 'In22.Cu>B.Cu', 'In22.Cu>B.Cu',
    ]);
  });

  it('(f) malformed/truncated input fails cleanly without corrupting prior loaded board in viewerStore', () => {
    const store = useViewerStore.getState();
    const shaGood = 'd'.repeat(64);
    const tGood = store.beginSession('ipc2581', 'GoodBoard');
    expect(store.commitBoardLoaded(tGood, {
      boardName: 'GoodBoard',
      boardSha256: shaGood,
      boardThicknessMm: 1.6,
      exportedBy: 'KiCad',
      functionMode: 'ASSEMBLY',
      sampleId: null,
      conversion: null,
      glbBytes: null,
      rawXmlName: 'GoodBoard.xml',
      rawXmlText: '<IPC-2581/>',
      rawOriginalXmlText: '<IPC-2581/>',
      stackupSanitization: null,
      conversionDiagnostics: null,
      lastException: null,
      geometryIndex: null,
      ipcStackup: null,
      ipcGeometry: null,
      layers: [],
      bomRows: [{
        id: 'c/1',
        refDes: 'U1',
        partNumber: 'PN1',
        packageName: 'QFN',
        side: 'TOP',
        mount: 'SMD',
        populate: 'POPULATE',
        pinCount: 1,
        xMm: 0,
        yMm: 0,
        rotationDeg: 0,
        extras: {},
      }],
      nets: [{ id: 'n/1', name: 'VCC', pinCount: 1, componentCount: 1 }],
      pins: [],
      annotations: [],
      assemblyPlaced: {},
    })).toBe(true);

    // Truncated XML input must fail cleanly through sanitizer/parser or throw without mutating prior state until failBoardLoad
    const truncated = '<?xml version="1.0"?><IPC-2581 revision="B"><Ecad><CadData><Step name="PCB"><Profile>';
    expect(() => parseIpc2581Geometry(truncated)).not.toThrow(); // parser degrades safely on empty
    const tBad = store.beginSession('ipc2581', 'TruncatedBoard');
    expect(store.failBoardLoad(tBad, {
      errorText: 'Truncated XML: missing closing tags',
      rawXmlName: 'truncated.xml',
      rawXmlText: truncated,
      rawOriginalXmlText: truncated,
      stackupSanitization: null,
      conversionDiagnostics: null,
      lastException: null,
    })).toBe(true);

    const after = useViewerStore.getState();
    expect(after.session.status).toBe('error');
    expect(after.session.contentHash).toBeNull();
    expect(after.boardName).toBe('');
    expect(after.bomRows).toHaveLength(0);
    expect(after.nets).toHaveLength(0);
    expect(after.errorText).toContain('Truncated');
  });
});

