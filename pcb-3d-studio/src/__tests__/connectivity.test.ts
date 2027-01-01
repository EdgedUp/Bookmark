import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createXmlTokenStream } from '../core/ipcXmlScanner';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  allLayers, articulationPoints, buildAllPowerTrees, buildConnectivity, buildConnectivityMemo,
  buildCopperIslandOverlay, buildPowerTreeFromRail, classifyNetName, commonNets,
  copperIslandColor, extractNominalVoltage, filterNets,
  findAlternatePaths, findPath, findPowerRailPaths, findPrimaryPowerInputRail, findShortCandidates,
  formatPathReport, formatPowerTreeReport, inferComponentKind, isCapacitorComponent, isVoltageSupplyRailName,
  CONNECTIVITY_RAW_STREAM_MAX_CHARS, COPPER_ISLAND_CAP, COPPER_ISLAND_FEATURE_CAP,
  layoutNeighborhood, listVoltageSupplyRails, neighborhood, netsOnLayer, parseIpcConnectivityXml, resolveEndpoint,
  resolveSpanLayers,
  serializeConnectivityJson, serializeConnectivityMarkdown, serializeGraphJson,
  serializeNetlistCsv, serializePinNetCsv,
  serializePowerTreeCsv, serializePowerTreeJson, serializePowerTreeReport,
  type ConnectivityInput,
} from '../plugins/connectivity/connectivity';
import { poseForBoardBboxMm } from '../core/cameraNavigation';
import { prepareTextExport } from '../utils/exportGateway';
import {
  buildOverlayMesh, copperIslandOverlayRenderKey,
} from '../plugins/connectivity/CopperIslandOverlay';

function bom(refDes: string, partNumber = 'PART-1', packageName = 'QFN-32'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber, packageName, side: 'TOP', mount: 'SMT',
    populate: 'YES', pinCount: 0, nets: [], attributes: {}, extras: {}, matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string | null, name = ''): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name, componentId: `comp/${refDes}`, refDes,
    netId: netName ? `net/${netName}` : null, netName,
  };
}
function net(name: string, pinCount = 0): NetSummary {
  return { id: `net/${name}`, name, pinCount };
}

function sampleInput(): ConnectivityInput {
  const pins: PinSummary[] = [
    pin('U1', '1', 'GND'), pin('U1', '2', '3V3'), pin('U1', '3', 'USB_P'), pin('U1', '4', 'USB_N'),
    pin('U1', '5', 'CLK_25M'), pin('U1', '6', 'NRST'), pin('U1', '7', 'DATA0'), pin('U1', '8', 'DATA1'),
    pin('U1', '9', 'DATA2'), pin('U1', '10', 'DATA3'), pin('U1', '11', null), pin('U1', '12', 'NC'),
    pin('U2', '1', 'GND'), pin('U2', '2', '3V3'), pin('U2', '3', 'DATA0'), pin('U2', '4', 'DATA1'),
    pin('U2', '5', 'DATA2'), pin('U2', '6', 'DATA3'), pin('U2', '7', 'SIG_A'),
    pin('J1', '1', 'USB_P'), pin('J1', '2', 'USB_N'), pin('J1', '3', 'GND'), pin('J1', '4', 'VBUS'),
    pin('TP1', '1', 'SIG_A'),
    pin('R1', '1', 'SIG_A'), pin('R1', '2', 'SIG_B'),
    pin('U3', '1', 'SIG_B'), pin('U3', '2', 'STUB_NET'),
    pin('U9', '1', 'ISO_A'), pin('R9', '1', 'ISO_A'),
  ];
  const netNames = [...new Set(pins.map((p) => p.netName).filter(Boolean))] as string[];
  return {
    nets: netNames.map((n) => net(n)),
    pins,
    bomRows: [bom('U1'), bom('U2'), bom('U3'), bom('U9'), bom('J1', 'USB-C', 'CONN'), bom('TP1', 'TESTPOINT', 'TP'), bom('R1', '10K', '0402'), bom('R9', '10K', '0402')],
    ipcGeometry: null,
    rawXml: null,
  };
}

function sampleGeometry(): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'BOTTOM'],
    layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: null,
    traces: [
      { layerName: 'TOP', net: 'USB_P', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10, isArc: false },
      { layerName: 'BOTTOM', net: 'USB_P', x1: 10, y1: 0, x2: 15, y2: 0, widthMm: 0.2, lengthMm: 5, isArc: false },
      { layerName: 'TOP', net: 'USB_N', x1: 0, y1: 1, x2: 14, y2: 1, widthMm: 0.2, lengthMm: 14, isArc: false },
      { layerName: 'TOP', net: 'GND', x1: 0, y1: 2, x2: 15, y2: 2, widthMm: 0.5, lengthMm: 15, isArc: false },
      // SIG_A: two disconnected copper islands
      { layerName: 'TOP', net: 'SIG_A', x1: 0, y1: 10, x2: 5, y2: 10, widthMm: 0.2, lengthMm: 5, isArc: false },
      { layerName: 'TOP', net: 'SIG_A', x1: 20, y1: 10, x2: 25, y2: 10, widthMm: 0.2, lengthMm: 5, isArc: false },
      // SHORT_X crosses SHORT_Y on TOP
      { layerName: 'TOP', net: 'SHORT_X', x1: 0, y1: 20, x2: 10, y2: 20, widthMm: 0.3, lengthMm: 10, isArc: false },
      { layerName: 'TOP', net: 'SHORT_Y', x1: 5, y1: 15, x2: 5, y2: 25, widthMm: 0.3, lengthMm: 10, isArc: false },
      { layerName: 'BOTTOM', net: 'SHORT_Y', x1: 5, y1: 15, x2: 5, y2: 25, widthMm: 0.3, lengthMm: 10, isArc: false },
    ],
    pads: [
      { layerName: 'TOP', net: 'USB_P', x: 0, y: 0, widthMm: 0.4, heightMm: 0.4, diameterMm: 0.4, componentRef: 'U1', pin: '3' },
      { layerName: 'BOTTOM', net: 'USB_P', x: 15, y: 0, widthMm: 0.4, heightMm: 0.4, diameterMm: 0.4, componentRef: 'J1', pin: '1' },
      { layerName: 'TOP', net: 'GND', x: 0, y: 2, widthMm: 0.4, heightMm: 0.4, diameterMm: 0.4, componentRef: 'U1', pin: '1' },
    ],
    holes: [
      { name: 'V1', net: 'USB_P', x: 10, y: 0, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
    ],
    components: [],
    packages: [],
    netPins: { SIG_B: ['R1.2', 'U3.1'], EXTRA_NET: ['U7.1', 'U7.2'] },
  };
}

describe('classification', () => {
  it('classifies rails, clock, reset, control, test, NC with evidence', () => {
    expect(classifyNetName('GND').classes).toContain('ground');
    expect(classifyNetName('AGND').classes).toContain('ground');
    expect(classifyNetName('3V3').classes).toContain('power');
    expect(classifyNetName('+12V').classes).toContain('power');
    expect(classifyNetName('VBUS').classes).toContain('power');
    expect(classifyNetName('CLK_25M').classes).toContain('clock');
    expect(classifyNetName('NRST').classes).toContain('reset');
    expect(classifyNetName('SPI_MOSI').classes).toContain('control');
    expect(classifyNetName('JTAG_TCK').classes).toContain('test');
    expect(classifyNetName('NC').classes).toContain('no-connect');
    expect(classifyNetName('FOO_BAR').classes).toEqual(['signal']);
    expect(classifyNetName('GND').evidence.length).toBeGreaterThan(0);
  });
  it('classifies Altium-style spaced no-net / no-connect names as no-connect', () => {
    for (const name of [
      'No Net', 'NO NET', 'no net', 'No  Net', 'No\t\tNet', 'NoNet', 'NO_NET', 'no-net', 'No\tNet',
      'No Connect', 'NO CONNECT', 'No  Connect', 'NoConnect', 'NO_CONNECT', 'no-connect',
      'Not Connected', 'NOT CONNECTED', 'Not  Connected', 'NotConnected',
      'NOT_CONNECTED', 'not-connected',
      'NONE', 'Unused', 'N/C', 'NC1', 'Unconnected',
    ]) {
      expect(classifyNetName(name).classes, name).toContain('no-connect');
    }
  });
  it('does not classify nets merely containing no-net/no-connect substrings', () => {
    for (const name of [
      'NO_NET_1', 'ANONET', 'NONET_X', 'NET_NO_NET', 'NO_CONNECTIVITY',
      'CONNECT_NO_NET', 'NO_NET_SENSE', 'XNO_CONNECT', 'RELAY_NC',
      'NOT_CONNECTED_1', 'NOT_CONNECTED_SENSE', 'XNOT_CONNECTED',
    ]) {
      expect(classifyNetName(name).classes, name).not.toContain('no-connect');
    }
  });
  it('infers component kinds from refdes/part', () => {
    expect(inferComponentKind('J1')).toBe('connector');
    expect(inferComponentKind('TP3')).toBe('testpoint');
    expect(inferComponentKind('R12')).toBe('passive');
    expect(inferComponentKind('U4')).toBe('ic');
    expect(inferComponentKind('Q2')).toBe('discrete');
    expect(inferComponentKind('MH1')).toBe('mechanical');
    expect(inferComponentKind('C1')).toBe('passive');
  });
  it('capacitor check is narrower than passive kind (shared classification)', () => {
    expect(isCapacitorComponent('C1')).toBe(true);
    expect(isCapacitorComponent('C12', '100nF', '0402')).toBe(true);
    // Other passives must not be flagged as capacitors.
    for (const ref of ['R1', 'L1', 'FB1', 'F1', 'RV1', 'CN1', 'U1', 'J1']) {
      expect(isCapacitorComponent(ref), ref).toBe(false);
    }
    // Description-driven detection for non-C refDes.
    expect(isCapacitorComponent('X1', 'MLCC 10uF', '0805')).toBe(true);
    expect(isCapacitorComponent('X1', 'Tantalum capacitor', '')).toBe(true);
    expect(isCapacitorComponent('X1', 'ceramic cap', '')).toBe(true);
    expect(isCapacitorComponent('R1', '10k resistor', '0402')).toBe(false);
    // PDN review: IC refDes wins over interface keywords; cap and
    // regulator prefix variants.
    expect(inferComponentKind('U1', 'USB-C PD controller', 'QFN')).toBe('ic');
    expect(inferComponentKind('U2', 'RJ45 PHY', 'QFN')).toBe('ic');
    expect(inferComponentKind('VR1', 'LDO', 'SOT23')).toBe('ic');
    expect(inferComponentKind('RN1', 'resistor network', '1206')).toBe('passive');
    expect(isCapacitorComponent('CAP1')).toBe(true);
    expect(isCapacitorComponent('CP1')).toBe(true);
    expect(isCapacitorComponent('BC1')).toBe(true);
  });
});

describe('graph build + analytics', () => {
  it('builds bipartite graph with fanout, hubs, islands, stubs', () => {
    const g = buildConnectivity(sampleInput());
    const gnd = g.nets.find((n) => n.name === 'GND')!;
    expect(gnd.netClass).toBe('ground');
    expect(gnd.fanout).toBe(3);
    expect(gnd.degree).toBe(3);
    expect(g.analytics.maxFanout).toBe(3);
    expect(g.analytics.hubs[0].refDes).toBe('U1');
    expect(g.analytics.singlePinNetIds).toContain('net/STUB_NET');
    expect(g.analytics.stubNetIds).toContain('net/STUB_NET');
    expect(g.analytics.unconnectedPinIds).toContain('pin/U1.11');
    expect(g.analytics.noConnectPinIds).toContain('pin/U1.12');
    // U9/R9 form an isolated subcircuit
    expect(g.analytics.islands.length).toBeGreaterThanOrEqual(2);
    expect(g.analytics.isolatedSubcircuits.some((i) =>
      i.componentIds.some((id) => g.componentById.get(id)?.refDes === 'U9'))).toBe(true);
    expect(g.analytics.islands[0].isMain).toBe(true);
  });

  it('detects diff pairs, buses, testpoint coverage, connector maps', () => {
    const g = buildConnectivity(sampleInput());
    expect(g.analytics.diffPairs).toHaveLength(1);
    expect(g.analytics.diffPairs[0].label).toContain('USB');
    const usbP = g.nets.find((n) => n.name === 'USB_P')!;
    expect(usbP.classes).toContain('diff-pair');
    expect(usbP.hasConnector).toBe(true);
    const bus = g.analytics.buses.find((b) => b.name === 'DATA');
    expect(bus?.netIds).toHaveLength(4);
    expect(bus?.missingIndices).toEqual([]);
    const sigA = g.nets.find((n) => n.name === 'SIG_A')!;
    expect(sigA.hasTestpoint).toBe(true);
    expect(sigA.testpointRefDes).toEqual(['TP1']);
    expect(g.analytics.testpointCoverage.coveredNetIds).toContain(sigA.id);
    expect(g.analytics.testpointCoverage.ratio).toBeGreaterThan(0);
    expect(g.analytics.testpointCoverage.ratio).toBeLessThan(1);
    const j1 = g.analytics.connectorMaps.find((m) => m.refDes === 'J1')!;
    expect(j1.pins.map((p) => p.netName)).toEqual(['USB_P', 'USB_N', 'GND', 'VBUS']);
    expect(j1.pins[3].netClass).toBe('power');
  });

  it('flags critical nets / articulation components in a chain', () => {
    // U1 -NET_A- R1 -NET_B- U2 : R1 and both nets are articulation points
    const g = buildConnectivity({
      nets: [net('NET_A'), net('NET_B')],
      pins: [pin('U1', '1', 'NET_A'), pin('R1', '1', 'NET_A'), pin('R1', '2', 'NET_B'), pin('U2', '1', 'NET_B')],
      bomRows: [bom('U1'), bom('R1'), bom('U2')],
      ipcGeometry: null,
    });
    expect(g.analytics.articulationComponentIds).toContain('comp/R1');
    expect(g.analytics.criticalNetIds).toContain('net/NET_A');
    expect(g.analytics.criticalNetIds).toContain('net/NET_B');
  });

  it('articulationPoints handles a ring (none) and a star (center)', () => {
    const ring = new Map([['a', ['b', 'd']], ['b', ['a', 'c']], ['c', ['b', 'd']], ['d', ['c', 'a']]]);
    expect(articulationPoints(ring).size).toBe(0);
    const star = new Map([['c', ['a', 'b', 'd']], ['a', ['c']], ['b', ['c']], ['d', ['c']]]);
    expect([...articulationPoints(star)]).toEqual(['c']);
  });

  it('detects duplicate pin refs and pins on multiple nets', () => {
    const g = buildConnectivity({
      nets: [net('A'), net('B')],
      pins: [pin('U1', '1', 'A'), pin('U1', '1', 'B'), pin('U1', '2', 'A'), pin('U1', '2', 'A')],
      bomRows: [bom('U1')],
      ipcGeometry: null,
    });
    expect(g.analytics.pinsOnMultipleNets).toEqual([{ key: 'U1.1', netNames: ['A', 'B'] }]);
    expect(g.analytics.duplicatePinRefs.map((d) => d.key)).toContain('U1.2');
    expect(g.checks.some((c) => c.code === 'pin-multiple-nets' && c.confidence === 'proven')).toBe(true);
  });

  it('memoizes by input identity', () => {
    const input = sampleInput();
    expect(buildConnectivityMemo(input)).toBe(buildConnectivityMemo(input));
  });

  it('handles empty input', () => {
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: null });
    expect(g.nets).toHaveLength(0);
    expect(g.analytics.islands).toHaveLength(0);
    expect(g.checks).toHaveLength(0);
  });
});

describe('geometry / physical connectivity', () => {
  it('aggregates layers, length, vias, pads and pin positions', () => {
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    const usbP = g.nets.find((n) => n.name === 'USB_P')!;
    expect(usbP.traceLengthMm).toBeCloseTo(15);
    expect(usbP.layers).toEqual(expect.arrayContaining(['TOP', 'BOTTOM']));
    expect(usbP.viaCount).toBe(1);
    expect(usbP.padCount).toBe(2);
    expect(usbP.physicalIslands).toBe(1);
    const u1p3 = g.pinById.get('pin/U1.3')!;
    expect(u1p3.positionMm).toEqual({ x: 0, y: 0 });
    expect(u1p3.padLayers).toContain('TOP');
    expect(allLayers(g)).toContain('BOTTOM');
    expect(netsOnLayer(g, 'BOTTOM').map((n) => n.name)).toContain('USB_P');
  });

  it('flags physical islands as open candidates (likely, not proven)', () => {
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    const sigA = g.nets.find((n) => n.name === 'SIG_A')!;
    expect(sigA.physicalIslands).toBe(2);
    const check = g.checks.find((c) => c.code === 'open-candidate' && c.netName === 'SIG_A');
    expect(check?.confidence).toBe('likely');
  });

  it('unions pads/vias on copper pours, mid-segment traces, and outer pad layers, and suppresses $NONE$ island warnings', () => {
    const geom = sampleGeometry();
    geom.conductorLayers.push('L2_PWR', 'top_pads_1');
    geom.layerSides['top_pads_1'] = 'TOP';
    geom.polygons = [
      {
        layerName: 'L2_PWR',
        net: '+1.1V',
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 30 },
          { x: 0, y: 30 },
        ],
      },
    ];
    geom.holes.push(
      { name: 'V1', net: '+1.1V', x: 5, y: 5, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA' },
      { name: 'V2', net: '+1.1V', x: 35, y: 25, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA' },
    );
    geom.pads.push(
      { net: '+1.1V', layerName: 'top_pads_1', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, componentRef: 'U1', pin: '1' },
      { net: '+1.1V', layerName: 'top_pads_1', x: 35, y: 25, widthMm: 0.6, heightMm: 0.6, componentRef: 'C1', pin: '1' },
      { net: '$NONE$', layerName: 'TOP', x: 2, y: 2, widthMm: 0.5, heightMm: 0.5, componentRef: 'R9', pin: '1' },
      { net: '$NONE$', layerName: 'TOP', x: 22, y: 18, widthMm: 0.5, heightMm: 0.5, componentRef: 'R10', pin: '1' },
    );
    geom.traces.push(
      // Mid-segment T-junction on TOP: long trace + pad at midpoint (20, 10)
      { net: 'T_MID', layerName: 'TOP', x1: 10, y1: 10, x2: 30, y2: 10, lengthMm: 20, widthMm: 0.2, isArc: false },
    );
    geom.pads.push(
      { net: 'T_MID', layerName: 'top_pads_1', x: 20, y: 10, widthMm: 0.5, heightMm: 0.5, componentRef: 'R11', pin: '1' },
    );
    geom.netPins['+1.1V'] = ['U1.1', 'C1.1'];
    geom.netPins['$NONE$'] = ['R9.1', 'R10.1'];
    geom.netPins['T_MID'] = ['R11.1'];

    const input = sampleInput();
    input.ipcGeometry = geom;
    const g = buildConnectivity(input);

    const rail1v1 = g.nets.find((n) => n.name === '+1.1V')!;
    expect(rail1v1.physicalIslands).toBe(1);
    expect(g.checks.some((c) => c.code === 'open-candidate' && c.netName === '+1.1V')).toBe(false);

    const tMid = g.nets.find((n) => n.name === 'T_MID')!;
    expect(tMid.physicalIslands).toBe(1);

    const noneNet = g.nets.find((n) => n.name === '$NONE$')!;
    expect(noneNet.netClass).toBe('no-connect');
    expect(g.checks.some((c) => c.code === 'open-candidate' && c.netName === '$NONE$')).toBe(false);
  });

  it('finds same-layer short candidates but not cross-layer crossings', () => {
    const shorts = findShortCandidates(sampleGeometry());
    const pair = shorts.find((s) => s.netA === 'SHORT_X' && s.netB === 'SHORT_Y');
    expect(pair?.layer).toBe('TOP');
    expect(pair!.gapMm).toBeLessThan(0);
    expect(shorts.some((s) => s.layer === 'BOTTOM')).toBe(false);
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    const check = g.checks.find((c) => c.code === 'short-candidate');
    expect(check?.confidence).toBe('heuristic');
  });

  it('short candidates: deterministic order and limit selection across layers', () => {
    // Z-layer crossing is seen first in trace order; traversal must
    // still visit layers in name order, so limit=1 picks the A-layer
    // candidate and equal gaps sort by layer/net, not discovery order.
    const geom = sampleGeometry();
    geom.conductorLayers = ['Z', 'A'];
    geom.traces = [
      { layerName: 'Z', net: 'ZX', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.3, lengthMm: 10, isArc: false },
      { layerName: 'Z', net: 'ZY', x1: 5, y1: -5, x2: 5, y2: 5, widthMm: 0.3, lengthMm: 10, isArc: false },
      { layerName: 'A', net: 'AX', x1: 0, y1: 20, x2: 10, y2: 20, widthMm: 0.3, lengthMm: 10, isArc: false },
      { layerName: 'A', net: 'AY', x1: 5, y1: 15, x2: 5, y2: 25, widthMm: 0.3, lengthMm: 10, isArc: false },
    ];
    geom.pads = [];
    geom.holes = [];
    expect(findShortCandidates(geom).map((s) => s.layer)).toEqual(['A', 'Z']);
    expect(findShortCandidates(geom, 1).map((s) => [s.layer, s.netA, s.netB]))
      .toEqual([['A', 'AX', 'AY']]);
    // Reversing trace order must not change the result.
    geom.traces.reverse();
    expect(findShortCandidates(geom).map((s) => s.layer)).toEqual(['A', 'Z']);
    expect(findShortCandidates(geom, 1).map((s) => s.layer)).toEqual(['A']);
  });

  it('derives pins from geometry netPins without inventing others', () => {
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    const extra = g.nets.find((n) => n.name === 'EXTRA_NET')!;
    expect(extra.fanout).toBe(2);
    expect(extra.sources).toContain('geometry');
  });
});

describe('IPC-2581 XML parsing', () => {
  const xml = `<?xml version="1.0"?>
<IPC-2581>
  <!-- <Net name="COMMENTED"><PinRef componentRef="U99" pin="1"/></Net> -->
  <CadData>
    <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
    <Layer name="BOTTOM" layerFunction="CONDUCTOR" side="BOTTOM"/>
    <Package name="QFN-32"><Pin number="1" name="GND"/><Pin number="2" name="VDD"/></Package>
    <Component refDes="U1" part="MCU" packageRef="QFN-32" layerRef="TOP"/>
    <Component refDes="U2" part="SENSOR" packageRef="QFN-32" layerRef="TOP"/>
    <Net name="GND"><PinRef componentRef="U1" pin="1"/><PinRef componentRef="U2" pin="1"/></Net>
    <Net name="3V3"><PinRef componentRef="U1" pin="2"/><PinRef componentRef="U2" pin="9"/><PinRef componentRef="U404" pin="1"/></Net>
    <LayerFeature layerRef="TOP"><Set net="GND"/></LayerFeature>
    <PadStack net="GND"><Hole name="V1" platingStatus="VIA"/></PadStack>
    <![CDATA[<Net name="CDATA_NET"><PinRef componentRef="U1" pin="1"/></Net>]]>
  </CadData>
</IPC-2581>`;

  it('parses nets/pinrefs/components/packages/layers/vias, skipping comments+CDATA', () => {
    const parsed = parseIpcConnectivityXml(xml);
    expect([...parsed.netPinRefs.keys()].sort()).toEqual(['3V3', 'GND']);
    expect(parsed.netPinRefs.get('GND')).toHaveLength(2);
    expect(parsed.components.map((c) => c.refDes)).toEqual(['U1', 'U2']);
    expect(parsed.packages[0].pins).toHaveLength(2);
    expect(parsed.layers.map((l) => l.name)).toEqual(['TOP', 'BOTTOM']);
    expect(parsed.viaCountByNet.get('GND')).toBe(1);
    expect(parsed.layersByNet.get('GND')).toContain('TOP');
  });

  it('decodes XML entities in attribute values (no phantom nets)', () => {
    // Same net spelled with named, decimal and hex entities across Net/Set/
    // PadStack must be ONE net, matching the geometry parser's decoded name.
    const entXml = `<IPC-2581><CadData>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <Component refDes="U&amp;1" part="A&quot;B" packageRef="P&apos;1" layerRef="TOP"/>
      <Net name="BUS&lt;1&gt;"><PinRef componentRef="U&amp;1" pin="1"/></Net>
      <Net name="BUS&#60;2&#62;"><PinRef componentRef="U&amp;1" pin="2"/></Net>
      <LayerFeature layerRef="TOP"><Set net="BUS&#x3C;1&#X3E;"/></LayerFeature>
      <PadStack net="BUS&lt;1&gt;"><Hole name="V1" platingStatus="VIA"/></PadStack>
    </CadData></IPC-2581>`;
    const parsed = parseIpcConnectivityXml(entXml);
    expect([...parsed.netPinRefs.keys()].sort()).toEqual(['BUS<1>', 'BUS<2>']);
    expect(parsed.layersByNet.get('BUS<1>')).toContain('TOP');
    expect(parsed.viaCountByNet.get('BUS<1>')).toBe(1);
    expect(parsed.components[0]).toMatchObject({ refDes: 'U&1', part: 'A"B', packageRef: "P'1" });
    expect(parsed.allPinRefs[0].componentRef).toBe('U&1');
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: null, rawXml: entXml });
    expect(g.nets.map((n) => n.name).sort()).toEqual(['BUS<1>', 'BUS<2>']);
    expect(g.checks.some((c) => c.code === 'pin-multiple-nets')).toBe(false);
  });

  it('builds graph from XML alone and flags missing/unknown PinRefs', () => {
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [bom('U1'), bom('U2')], ipcGeometry: null, rawXml: xml });
    const gnd = g.nets.find((n) => n.name === 'GND')!;
    expect(gnd.fanout).toBe(2);
    expect(gnd.viaCount).toBe(1);
    expect(g.nets.some((n) => n.name === 'COMMENTED' || n.name === 'CDATA_NET')).toBe(false);
    expect(g.checks.some((c) => c.code === 'missing-pinref-component' && c.title.includes('U404'))).toBe(true);
    expect(g.checks.some((c) => c.code === 'pinref-unknown-pin' && c.title.includes('U2'))).toBe(true);
  });
});



describe('net.layers conductor-only (Phase 1 copper islands)', () => {
  const layerXml = (defs: string, features: string) => `<IPC-2581><CadData>
    ${defs}
    <Component refDes="U1" part="MCU" packageRef="QFN" layerRef="TOP"/>
    <Component refDes="U2" part="MCU" packageRef="QFN" layerRef="TOP"/>
    <Net name="N1"><PinRef componentRef="U1" pin="1"/><PinRef componentRef="U2" pin="1"/></Net>
    ${features}
  </CadData></IPC-2581>`;
  const feature = (layer: string) =>
    `<LayerFeature layerRef="${layer}"><Set net="N1"/></LayerFeature>`;

  it('XML-only: DRILL/ROUT and other non-conductors excluded, vendor copper kept', () => {
    const xml = layerXml(
      `<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
       <Layer name="PWR" layerFunction="POWER" side="INTERNAL"/>
       <Layer name="GNDL" layerFunction="GROUND_PLANE" side="INTERNAL"/>
       <Layer name="BOT" layerFunction="SIGNAL" side="BOTTOM"/>
       <Layer name="DRILL" layerFunction="DRILL" side="ALL"/>
       <Layer name="ROUT" layerFunction="ROUT" side="ALL"/>
       <Layer name="MASK" layerFunction="SOLDERMASK" side="TOP"/>
       <Layer name="SILK" layerFunction="SILKSCREEN" side="TOP"/>
       <Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>
       <Layer name="MYSTERY_FN" layerFunction="WIDGET" side="TOP"/>`,
      ['BOT', 'DRILL', 'ROUT', 'MASK', 'SILK', 'CORE', 'MYSTERY_FN', 'UNDECLARED', 'GNDL', 'PWR', 'TOP']
        .map(feature).join(''),
    );
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: null, rawXml: xml });
    // Definition (stackup) order; unknown name/function dropped because
    // layer definitions exist.
    expect(g.nets.find((n) => n.name === 'N1')?.layers).toEqual(['TOP', 'PWR', 'GNDL', 'BOT']);
    expect(allLayers(g)).toEqual(['BOT', 'GNDL', 'PWR', 'TOP']);
    expect(netsOnLayer(g, 'DRILL')).toEqual([]);
  });

  it('XML-only with no layer definitions: unknown layers preserved', () => {
    const xml = layerXml('', ['DRILL', 'TOP', 'WHATEVER'].map(feature).join(''));
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: null, rawXml: xml });
    expect(g.nets.find((n) => n.name === 'N1')?.layers).toEqual(['DRILL', 'TOP', 'WHATEVER']);
  });

  it('geometry conductorLayers is authoritative over XML layer functions', () => {
    const geom = sampleGeometry();
    geom.conductorLayers = ['TOP', 'BOTTOM'];
    geom.traces = [
      { layerName: 'BOTTOM', net: 'N1', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.2, lengthMm: 5, isArc: false },
      { layerName: 'DRILL', net: 'N1', x1: 0, y1: 1, x2: 9, y2: 1, widthMm: 0.2, lengthMm: 9, isArc: false },
    ];
    geom.pads = [];
    geom.holes = [];
    geom.netPins = {};
    // XML claims DRILL and EXTRA are conductors; geometry disagrees.
    const xml = layerXml(
      `<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
       <Layer name="BOTTOM" layerFunction="CONDUCTOR" side="BOTTOM"/>
       <Layer name="DRILL" layerFunction="CONDUCTOR" side="ALL"/>
       <Layer name="EXTRA" layerFunction="CONDUCTOR" side="TOP"/>`,
      ['DRILL', 'EXTRA', 'TOP'].map(feature).join(''),
    );
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom, rawXml: xml });
    const n1 = g.nets.find((n) => n.name === 'N1')!;
    expect(n1.layers).toEqual(['TOP', 'BOTTOM']);
    expect(Object.keys(n1.layerLengthsMm)).toEqual(['BOTTOM']);
    expect(n1.traceLengthMm).toBe(5);
  });
});

describe('copper island membership diagnostics (Phase 2)', () => {
  const mkGeom = (overrides: Partial<IpcBoardGeometry>): IpcBoardGeometry => ({
    unit: 'MILLIMETER',
    conductorLayers: ['L1', 'L2', 'L3', 'L4'],
    layerSides: { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    traces: [], pads: [], holes: [], polygons: [],
    components: [], packages: [], netPins: {},
    ...overrides,
  });
  const build = (geom: IpcBoardGeometry) =>
    buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom });

  it('synthetic 2-island net: exact membership, layers, counts, bbox', () => {
    const g = build(mkGeom({
      traces: [
        // Island A: L1 trace + U1.1 pad, via hole to L2 trace.
        { layerName: 'L1', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
        { layerName: 'L2', net: 'SIG', x1: 10, y1: 0, x2: 10, y2: 5, widthMm: 0.25, lengthMm: 5, isArc: false },
        // Island B: L4 pour + U2.2 pad + trace leaving the pour.
        { layerName: 'L4', net: 'SIG', x1: 25, y1: 23, x2: 35, y2: 23, widthMm: 0.5, lengthMm: 10, isArc: false },
        // Single-island net: no membership payload.
        { layerName: 'L1', net: 'ONE', x1: 0, y1: 50, x2: 5, y2: 50, widthMm: 0.25, lengthMm: 5, isArc: false },
      ],
      pads: [
        { layerName: 'L1', net: 'SIG', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U1', pin: '1' },
        { layerName: 'L4', net: 'SIG', x: 25, y: 23, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U2', pin: '2' },
        { layerName: 'L1', net: 'ONE', x: 0, y: 50, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U3', pin: '1' },
      ],
      holes: [
        { name: 'V1', net: 'SIG', x: 10, y: 0, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
      ],
      polygons: [
        {
          layerName: 'L4', net: 'SIG',
          points: [{ x: 20, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 26 }, { x: 20, y: 26 }],
        },
      ],
    }));
    const sig = g.nets.find((n) => n.name === 'SIG')!;
    expect(sig.physicalIslands).toBe(2);
    expect(sig.copperIslands).toEqual([
      {
        index: 1,
        featureCount: 4,
        layers: ['L1', 'L2'],
        bboxMm: { minX: -0.25, minY: -0.25, maxX: 10.25, maxY: 5.125 },
        featureCounts: { trace: 2, pad: 1, hole: 1, polygon: 0 },
        features: [
          { type: 'pad', index: 0, layers: ['L1'], x: 0, y: 0, refDes: 'U1', pin: '1' },
          { type: 'hole', index: 0, layers: ['L1', 'L2'], x: 10, y: 0, name: 'V1' },
          { type: 'trace', index: 0, layers: ['L1'], x: 5, y: 0 },
          { type: 'trace', index: 1, layers: ['L2'], x: 10, y: 2.5 },
        ],
      },
      {
        index: 2,
        featureCount: 3,
        layers: ['L4'],
        bboxMm: { minX: 20, minY: 20, maxX: 35.25, maxY: 26 },
        featureCounts: { trace: 1, pad: 1, hole: 0, polygon: 1 },
        features: [
          { type: 'pad', index: 1, layers: ['L4'], x: 25, y: 23, refDes: 'U2', pin: '2' },
          { type: 'trace', index: 2, layers: ['L4'], x: 30, y: 23 },
          { type: 'polygon', index: 0, layers: ['L4'], x: 25, y: 23 },
        ],
      },
    ]);
    expect(sig.copperIslandsTotal).toBe(2);
    expect(sig.copperIslandsTruncated).toBe(0);
    const one = g.nets.find((n) => n.name === 'ONE')!;
    expect(one.physicalIslands).toBe(1);
    expect(one.copperIslands).toBeUndefined();
    expect('copperIslands' in one).toBe(false);
    expect(one.copperIslandsTotal).toBeUndefined();
    expect(one.copperIslandsTruncated).toBeUndefined();
  });

  it('representative features are capped; counts and bbox cover all features', () => {
    const traces: IpcBoardGeometry['traces'] = [];
    for (let i = 0; i < 15; i++) {
      traces.push({
        layerName: 'L1', net: 'MANY', x1: i * 10, y1: 0, x2: i * 10 + 10, y2: 0,
        widthMm: 0.25, lengthMm: 10, isArc: false,
      });
    }
    traces.push({
      layerName: 'L1', net: 'MANY', x1: 0, y1: 50, x2: 5, y2: 50,
      widthMm: 0.25, lengthMm: 5, isArc: false,
    });
    const many = build(mkGeom({ traces })).nets.find((n) => n.name === 'MANY')!;
    expect(many.physicalIslands).toBe(2);
    expect(many.copperIslands).toHaveLength(2);
    expect(many.copperIslands![0].featureCount).toBe(15);
    expect(many.copperIslands![0].featureCounts).toEqual({ trace: 15, pad: 0, hole: 0, polygon: 0 });
    expect(many.copperIslands![0].features).toHaveLength(COPPER_ISLAND_FEATURE_CAP);
    expect(many.copperIslands![0].bboxMm.maxX).toBe(150.125);
    expect(many.copperIslands![1].featureCount).toBe(1);
  });

  it('VIA fragment pads and unknown-span holes record membership honestly', () => {
    const g = build(mkGeom({
      traces: [
        { layerName: 'L1', net: 'FRAG', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.25, lengthMm: 5, isArc: false },
        { layerName: 'L2', net: 'FRAG', x1: 0, y1: 0, x2: -5, y2: 0, widthMm: 0.25, lengthMm: 5, isArc: false },
        { layerName: 'L1', net: 'FRAG', x1: 20, y1: 20, x2: 25, y2: 20, widthMm: 0.25, lengthMm: 5, isArc: false },
        { layerName: 'L1', net: 'UNK', x1: 0, y1: 40, x2: 5, y2: 40, widthMm: 0.25, lengthMm: 5, isArc: false },
      ],
      pads: [
        // One physical via replicated as a VIA pad per layer (fragments).
        { layerName: 'L1', net: 'FRAG', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, padUsage: 'VIA' },
        { layerName: 'L2', net: 'FRAG', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, padUsage: 'VIA' },
      ],
      holes: [
        // Declared span outside the stackup: unknown, never bridged/guessed.
        { name: 'VX', net: 'UNK', x: 20, y: 40, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA', fromLayer: 'L9', toLayer: 'L10' },
      ],
    }));
    const frag = g.nets.find((n) => n.name === 'FRAG')!;
    expect(frag.physicalIslands).toBe(2);
    expect(frag.copperIslands![0].featureCount).toBe(4);
    expect(frag.copperIslands![0].featureCounts).toEqual({ trace: 2, pad: 2, hole: 0, polygon: 0 });
    expect(frag.copperIslands![0].layers).toEqual(['L1', 'L2']);
    expect(frag.copperIslands![0].features.filter((f) => f.type === 'pad'))
      .toEqual([
        { type: 'pad', index: 0, layers: ['L1'], x: 0, y: 0 },
        { type: 'pad', index: 1, layers: ['L2'], x: 0, y: 0 },
      ]);
    const unk = g.nets.find((n) => n.name === 'UNK')!;
    expect(unk.physicalIslands).toBe(2);
    const holeIsland = unk.copperIslands!.find((i) => i.featureCounts.hole === 1)!;
    expect(holeIsland.layers).toEqual([]);
    expect(holeIsland.features).toEqual([
      { type: 'hole', index: 0, layers: [], x: 20, y: 40, name: 'VX' },
    ]);
  });

  it('no-layer pad always counts as its own island, in any feature order', () => {
    // Regression pin: a non-VIA pad with no layer/span used to be
    // excluded from island count and membership when processed before
    // every other feature of its net. Both orders must agree.
    const noLayerPad = {
      net: 'NL', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5,
      componentRef: 'U1', pin: '1',
    };
    const layeredPad = {
      layerName: 'L1', net: 'NL', x: 50, y: 50,
      widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5,
      componentRef: 'U2', pin: '1',
    };
    for (const pads of [[noLayerPad, layeredPad], [layeredPad, noLayerPad]]) {
      const net = build(mkGeom({ pads })).nets.find((n) => n.name === 'NL')!;
      expect(net.physicalIslands).toBe(2);
      expect(net.copperIslandsTotal).toBe(2);
      expect(net.copperIslands!.map((i) => i.featureCount)).toEqual([1, 1]);
      const noLayerIsland = net.copperIslands!.find((i) => i.layers.length === 0)!;
      expect(noLayerIsland.featureCounts).toEqual({ trace: 0, pad: 1, hole: 0, polygon: 0 });
      expect(noLayerIsland.features[0]).toMatchObject({ type: 'pad', refDes: 'U1', pin: '1' });
    }
    // A lone no-layer pad is one island, not unknown (null).
    const lone = build(mkGeom({ pads: [noLayerPad] })).nets.find((n) => n.name === 'NL')!;
    expect(lone.physicalIslands).toBe(1);
    expect(lone.copperIslands).toBeUndefined();
  });

  it('empty geometry conductorLayers falls back to XML copper layers', () => {
    const geom = mkGeom({
      conductorLayers: [],
      layerSides: {},
      traces: [
        { layerName: 'F.Cu', net: 'N1', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.25, lengthMm: 5, isArc: false },
        { layerName: 'B.Cu', net: 'N1', x1: 0, y1: 1, x2: 3, y2: 1, widthMm: 0.25, lengthMm: 3, isArc: false },
        { layerName: 'DRILL', net: 'N1', x1: 0, y1: 2, x2: 9, y2: 2, widthMm: 0.25, lengthMm: 9, isArc: false },
      ],
    });
    const xml = `<IPC-2581><CadData>
      <Layer name="F.Cu" layerFunction="CONDUCTOR" side="TOP"/>
      <Layer name="B.Cu" layerFunction="CONDUCTOR" side="BOTTOM"/>
      <Layer name="DRILL" layerFunction="DRILL" side="ALL"/>
      <Net name="N1"/>
      <LayerFeature layerRef="DRILL"><Set net="N1"/></LayerFeature>
      <LayerFeature layerRef="ROUT"><Set net="N1"/></LayerFeature>
    </CadData></IPC-2581>`;
    const withXml = buildConnectivity({
      nets: [], pins: [], bomRows: [], ipcGeometry: geom, rawXml: xml,
    }).nets.find((n) => n.name === 'N1')!;
    // Not wiped: XML copper definitions govern, DRILL/ROUT excluded.
    expect(withXml.layers).toEqual(['F.Cu', 'B.Cu']);
    expect(withXml.layerLengthsMm).toEqual({ 'F.Cu': 5, 'B.Cu': 3 });
    expect(withXml.traceLengthMm).toBe(8);
    // No XML either: nothing declares layers, so nothing is filtered.
    const bare = build(geom).nets.find((n) => n.name === 'N1')!;
    expect(bare.layers).toEqual(expect.arrayContaining(['F.Cu', 'B.Cu', 'DRILL']));
    expect(bare.traceLengthMm).toBe(17);
  });

  it('persisted islands cap at largest 64; total/truncated preserve true count', () => {
    const traces: IpcBoardGeometry['traces'] = [
      // Largest island: 3 connected traces.
      { layerName: 'L1', net: 'FRAG70', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
      { layerName: 'L1', net: 'FRAG70', x1: 10, y1: 0, x2: 20, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
      { layerName: 'L1', net: 'FRAG70', x1: 20, y1: 0, x2: 30, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
    ];
    for (let i = 0; i < 69; i++) {
      traces.push({
        layerName: 'L1', net: 'FRAG70',
        x1: i * 10, y1: 50 + i * 10, x2: i * 10 + 5, y2: 50 + i * 10,
        widthMm: 0.25, lengthMm: 5, isArc: false,
      });
    }
    const geom = mkGeom({ traces });
    const net = build(geom).nets.find((n) => n.name === 'FRAG70')!;
    expect(net.physicalIslands).toBe(70);
    expect(net.copperIslandsTotal).toBe(70);
    expect(net.copperIslands).toHaveLength(COPPER_ISLAND_CAP);
    expect(net.copperIslandsTruncated).toBe(6);
    expect(net.copperIslands![0].featureCount).toBe(3);
    expect(net.copperIslands!.map((i) => i.index))
      .toEqual(Array.from({ length: COPPER_ISLAND_CAP }, (_, i) => i + 1));
    // Overlay recompute sees the same totals and caps rendered islands.
    const overlay = buildCopperIslandOverlay(geom, 'FRAG70')!;
    expect(overlay.totalIslands).toBe(70);
    expect(overlay.renderedIslands).toBe(COPPER_ISLAND_CAP);
    expect(overlay.truncatedIslands).toBe(6);
    expect(overlay.totalFeatures).toBe(72);
    expect(overlay.renderedFeatures).toBe(66);
    expect(overlay.truncatedFeatures).toBe(6);
    expect(overlay.primitives.every((p) => p.color === copperIslandColor(p.islandIndex))).toBe(true);
  });

  it('representative feature layers are conductor-only in stackup order', () => {
    const g = build(mkGeom({
      traces: [
        { layerName: 'L1', net: 'NORM', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
        { layerName: 'L2', net: 'NORM', x1: 10, y1: 0, x2: 10, y2: 5, widthMm: 0.25, lengthMm: 5, isArc: false },
        // Non-conductor layer names must not leak into feature layers.
        { layerName: 'MASK', net: 'NORM', x1: 40, y1: 40, x2: 45, y2: 40, widthMm: 0.25, lengthMm: 5, isArc: false },
      ],
      pads: [
        { layerName: 'DRILL', net: 'NORM', x: 60, y: 60, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U9', pin: '1' },
      ],
      holes: [
        // Reversed span declaration: feature layers sort to stackup order.
        { name: 'V1', net: 'NORM', x: 10, y: 0, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA', fromLayer: 'L2', toLayer: 'L1' },
      ],
    }));
    const net = g.nets.find((n) => n.name === 'NORM')!;
    expect(net.physicalIslands).toBe(3);
    const main = net.copperIslands!.find((i) => i.featureCounts.hole === 1)!;
    expect(main.layers).toEqual(['L1', 'L2']);
    expect(main.features.find((f) => f.type === 'hole')!.layers).toEqual(['L1', 'L2']);
    for (const island of net.copperIslands!) {
      for (const f of island.features) {
        for (const l of f.layers) expect(island.layers).toContain(l);
      }
    }
    const drillPad = net.copperIslands!.flatMap((i) => i.features)
      .find((f) => f.type === 'pad')!;
    expect(drillPad.layers).toEqual([]);
    const maskTrace = net.copperIslands!.flatMap((i) => i.features)
      .find((f) => f.type === 'trace' && f.index === 2)!;
    expect(maskTrace.layers).toEqual([]);
  });

  it('arc island bbox contains the bulge; zoom pose frames it', () => {
    const g = build(mkGeom({
      traces: [
        // Semicircle bulging to y=+5 (centre (5,0), r=5, clockwise).
        {
          layerName: 'L1', net: 'ARCB', x1: 0, y1: 0, x2: 10, y2: 0,
          widthMm: 0.2, lengthMm: 15.71, isArc: true,
          centerX: 5, centerY: 0, clockwise: true,
        },
        // Direction unknown: sagitta-padded bbox must cover either bulge.
        {
          layerName: 'L1', net: 'ARCB', x1: 0, y1: 20, x2: 10, y2: 20,
          widthMm: 0.2, lengthMm: 15.71, isArc: true,
          centerX: 5, centerY: 20,
        },
        { layerName: 'L1', net: 'ARCB', x1: 40, y1: 40, x2: 45, y2: 40, widthMm: 0.2, lengthMm: 5, isArc: false },
      ],
    }));
    const net = g.nets.find((n) => n.name === 'ARCB')!;
    expect(net.physicalIslands).toBe(3);
    const arcIsland = net.copperIslands!.find(
      (i) => i.features.some((f) => f.type === 'trace' && f.index === 0),
    )!;
    expect(arcIsland.bboxMm).toEqual({ minX: -0.1, minY: -0.1, maxX: 10.1, maxY: 5.1 });
    const arcFeature = arcIsland.features.find((f) => f.index === 0)!;
    expect(arcFeature.x).toBeCloseTo(5, 1);
    expect(arcFeature.y).toBeGreaterThan(4.5);
    const unknownIsland = net.copperIslands!.find(
      (i) => i.features.some((f) => f.type === 'trace' && f.index === 1),
    )!;
    expect(unknownIsland.bboxMm.minY).toBeLessThanOrEqual(15);
    expect(unknownIsland.bboxMm.maxY).toBeGreaterThanOrEqual(25);
    // Zoom pose targets the bulge-inclusive bbox centre and fits its span.
    const pose = poseForBoardBboxMm(arcIsland.bboxMm, 0, 1)!;
    expect(pose.target[0]).toBeCloseTo(0.005, 6);
    expect(pose.target[2]).toBeCloseTo(-0.0025, 6);
    const spanM = Math.hypot(10.2, 5.2) / 1000;
    expect(pose.position[1]).toBeCloseTo(
      Math.max(0.018, (spanM / 2 / Math.tan((35 * Math.PI) / 360)) * 1.15), 9,
    );
  });

  it('overlay recompute: exact membership, colors, caps; single-island is null', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.25, lengthMm: 10, isArc: false },
        { layerName: 'L2', net: 'SIG', x1: 10, y1: 0, x2: 10, y2: 5, widthMm: 0.25, lengthMm: 5, isArc: false },
        { layerName: 'L4', net: 'SIG', x1: 25, y1: 23, x2: 35, y2: 23, widthMm: 0.5, lengthMm: 10, isArc: false },
        { layerName: 'L1', net: 'ONE', x1: 0, y1: 50, x2: 5, y2: 50, widthMm: 0.25, lengthMm: 5, isArc: false },
        // Other-net copper must not leak into the subset recompute.
        { layerName: 'L1', net: 'OTHER', x1: 0, y1: 0, x2: 35, y2: 23, widthMm: 0.25, lengthMm: 42, isArc: false },
      ],
      pads: [
        { layerName: 'L1', net: 'SIG', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U1', pin: '1' },
        { layerName: 'L4', net: 'SIG', x: 25, y: 23, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U2', pin: '2' },
      ],
      holes: [
        { name: 'V1', net: 'SIG', x: 10, y: 0, diameterMm: 0.25, padDiameterMm: 0.5, platingStatus: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
      ],
      polygons: [
        {
          layerName: 'L4', net: 'SIG',
          points: [{ x: 20, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 26 }, { x: 20, y: 26 }],
        },
        // Anti-pad fully inside the pour on its layer: overlay hole.
        {
          layerName: 'L4', net: '', isHole: true,
          points: [{ x: 27, y: 24 }, { x: 29, y: 24 }, { x: 29, y: 25 }, { x: 27, y: 25 }],
        },
        // Crossing the pour edge: omitted (cannot earcut without clipping).
        {
          layerName: 'L4', net: '', isHole: true,
          points: [{ x: 19, y: 24 }, { x: 21, y: 24 }, { x: 21, y: 25 }, { x: 19, y: 25 }],
        },
        // Inside the bbox but on another layer: not this pour's cutout.
        {
          layerName: 'L1', net: '', isHole: true,
          points: [{ x: 22, y: 20.5 }, { x: 24, y: 20.5 }, { x: 24, y: 21.5 }, { x: 22, y: 21.5 }],
        },
      ],
    });
    const overlay = buildCopperIslandOverlay(geom, 'SIG')!;
    expect(overlay.totalIslands).toBe(2);
    expect(overlay.renderedIslands).toBe(2);
    expect(overlay.truncatedIslands).toBe(0);
    expect(overlay.totalFeatures).toBe(7);
    expect(overlay.renderedFeatures).toBe(7);
    expect(overlay.truncatedFeatures).toBe(0);
    const membersOf = (idx: number) => overlay.primitives
      .filter((p) => p.islandIndex === idx)
      .map((p) => `${p.type}:${p.featureIndex}`)
      .sort();
    expect(membersOf(1)).toEqual(['hole:0', 'pad:0', 'trace:0', 'trace:1']);
    expect(membersOf(2)).toEqual(['pad:1', 'polygon:0', 'trace:2']);
    expect(overlay.islands[0].color).not.toBe(overlay.islands[1].color);
    for (const p of overlay.primitives) {
      expect(p.color).toBe(copperIslandColor(p.islandIndex));
      for (const l of p.layers) expect(geom.conductorLayers).toContain(l);
    }
    const tracePrim = overlay.primitives.find((p) => p.type === 'trace' && p.featureIndex === 0)!;
    expect(tracePrim.points).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
    expect(tracePrim.widthMm).toBe(0.25);
    const polyPrim = overlay.primitives.find((p) => p.type === 'polygon')!;
    expect(polyPrim.points).toHaveLength(4);
    // Only the fully-interior same-layer anti-pad rides along as a hole.
    expect(polyPrim.cutouts).toEqual([
      [{ x: 27, y: 24 }, { x: 29, y: 24 }, { x: 29, y: 25 }, { x: 27, y: 25 }],
    ]);
    const holePrim = overlay.primitives.find((p) => p.type === 'hole')!;
    expect(holePrim.layers).toEqual(['L1', 'L2']);
    // Single-island and unknown nets carry no overlay payload.
    expect(buildCopperIslandOverlay(geom, 'ONE')).toBeNull();
    expect(buildCopperIslandOverlay(geom, 'NOPE')).toBeNull();
    expect(buildCopperIslandOverlay(null, 'SIG')).toBeNull();

    // Feature cap: fair quota per island, leftover to the largest.
    const manyTraces: IpcBoardGeometry['traces'] = [];
    for (let i = 0; i < 15; i++) {
      manyTraces.push({
        layerName: 'L1', net: 'MANY', x1: i * 10, y1: 0, x2: i * 10 + 10, y2: 0,
        widthMm: 0.25, lengthMm: 10, isArc: false,
      });
    }
    manyTraces.push({
      layerName: 'L1', net: 'MANY', x1: 0, y1: 50, x2: 5, y2: 50,
      widthMm: 0.25, lengthMm: 5, isArc: false,
    });
    const capped = buildCopperIslandOverlay(mkGeom({ traces: manyTraces }), 'MANY', {
      featureCap: 4,
    })!;
    expect(capped.totalFeatures).toBe(16);
    expect(capped.renderedFeatures).toBe(4);
    expect(capped.truncatedFeatures).toBe(12);
    expect(capped.islands.map((i) => i.renderedFeatureCount)).toEqual([3, 1]);
    const islandCapped = buildCopperIslandOverlay(geom, 'SIG', { islandCap: 1 })!;
    expect(islandCapped.renderedIslands).toBe(1);
    expect(islandCapped.truncatedIslands).toBe(1);
    expect(islandCapped.primitives.every((p) => p.islandIndex === 1)).toBe(true);
  });

  it('overlay mesh: pour cutout stays unfilled, draw order bottom-first, render key dirty check', () => {
    const data = {
      netName: 'SIG', totalIslands: 2, renderedIslands: 2, truncatedIslands: 0,
      totalFeatures: 3, renderedFeatures: 3, truncatedFeatures: 0,
      islands: [],
      primitives: [
        {
          islandIndex: 1, color: '#ff0000', type: 'pad' as const, featureIndex: 0,
          layers: ['L1'], x: 5, y: 5, widthMm: 1, heightMm: 1, diameterMm: 1,
        },
        {
          islandIndex: 2, color: '#00ff00', type: 'polygon' as const, featureIndex: 1,
          layers: ['L4'],
          points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
          cutouts: [[{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }]],
        },
      ],
    };
    const mesh = buildOverlayMesh(data, {
      boardThicknessMm: 1.6, conductorLayers: ['L1', 'L2', 'L3', 'L4'],
      layerSides: {}, viewerLayers: [],
    })!;
    const pos = mesh.geometry.getAttribute('position');
    const idx = mesh.geometry.getIndex()!;
    // Bottom-layer (L4) pour is emitted before the top-layer pad.
    expect(pos.getY(0)).toBeLessThan(0);
    // Pour triangles cover 10x10 minus the 4x4 cutout = 84 mm^2
    // (positions are metres, board plane is XZ). Pad disc adds a
    // little area at positive Y, excluded by the Y filter.
    let pourAreaMm2 = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      if (pos.getY(a) > 0) continue;
      const areaM2 = Math.abs(
        (pos.getX(b) - pos.getX(a)) * (pos.getZ(c) - pos.getZ(a))
        - (pos.getX(c) - pos.getX(a)) * (pos.getZ(b) - pos.getZ(a)),
      ) / 2;
      pourAreaMm2 += areaM2 * 1e6;
    }
    expect(pourAreaMm2).toBeCloseTo(84, 3);
    mesh.geometry.dispose();

    const pose = { position: [0, 0.2, 0.01], target: [0, 0, 0] };
    const key = copperIslandOverlayRenderKey(pose, 800, 600, 2, 3);
    expect(copperIslandOverlayRenderKey(pose, 800, 600, 2, 3)).toBe(key);
    expect(copperIslandOverlayRenderKey(
      { ...pose, position: [0.001, 0.2, 0.01] }, 800, 600, 2, 3,
    )).not.toBe(key);
    expect(copperIslandOverlayRenderKey(pose, 801, 600, 2, 3)).not.toBe(key);
    expect(copperIslandOverlayRenderKey(pose, 800, 600, 1.5, 3)).not.toBe(key);
    expect(copperIslandOverlayRenderKey(pose, 800, 600, 2, 4)).not.toBe(key);
  });

  it('testcase10: island count invariant and membership payload bounded', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    const geom = parseIpc2581Geometry(xml);
    const g = build(geom);
    let totalIslands = 0;
    let multiIslandNets = 0;
    let exportedIslands = 0;
    let payloadBytes = 0;
    for (const n of g.nets) {
      totalIslands += n.physicalIslands ?? 0;
      // Membership present iff multi-island; absent otherwise.
      expect(Boolean(n.copperIslands), n.name).toBe((n.physicalIslands ?? 0) > 1);
      if (!n.copperIslands) continue;
      multiIslandNets += 1;
      exportedIslands += n.copperIslands.length;
      payloadBytes += JSON.stringify(n.copperIslands).length;
      // Persisted islands capped at largest COPPER_ISLAND_CAP; total /
      // truncated counts preserve the true physicalIslands total.
      expect(n.copperIslands.length, n.name)
        .toBe(Math.min(n.physicalIslands!, COPPER_ISLAND_CAP));
      expect(n.copperIslandsTotal, n.name).toBe(n.physicalIslands);
      expect(n.copperIslandsTruncated, n.name)
        .toBe(n.physicalIslands! - n.copperIslands.length);
      n.copperIslands.forEach((island, i) => {
        expect(island.index).toBe(i + 1);
        expect(island.features.length).toBeLessThanOrEqual(COPPER_ISLAND_FEATURE_CAP);
        const counted = island.featureCounts.trace + island.featureCounts.pad
          + island.featureCounts.hole + island.featureCounts.polygon;
        expect(counted, n.name).toBe(island.featureCount);
        expect(island.featureCount).toBeGreaterThanOrEqual(island.features.length);
        for (const l of island.layers) expect(geom.conductorLayers).toContain(l);
        for (const f of island.features) {
          // Representative feature layers: conductor-only, stackup
          // order, subset of the island's layers (tooltip consistency).
          for (const l of f.layers) {
            expect(geom.conductorLayers).toContain(l);
            expect(island.layers).toContain(l);
          }
          const order = f.layers.map((l) => geom.conductorLayers.indexOf(l));
          expect(order).toEqual([...order].sort((a, b) => a - b));
        }
        const b = island.bboxMm;
        expect([b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite), n.name).toBe(true);
        expect(b.minX).toBeLessThanOrEqual(b.maxX);
        expect(b.minY).toBeLessThanOrEqual(b.maxY);
      });
    }
    expect(multiIslandNets).toBeGreaterThan(0);
    expect(exportedIslands).toBeGreaterThan(multiIslandNets);
    // Exact island total for this sample (invariant across Phase 2:
    // membership recording must not change physical connectivity).
    expect(totalIslands).toBe(4805);
    // Bounded payload: capped representatives, multi-island nets only,
    // µm-rounded coordinates, largest 64 islands per net. Measured
    // ~1.35 MB JSON-equivalent across 459 multi-island nets / 3156
    // exported islands (of 4805 total; VSS alone has 1019) here.
    expect(payloadBytes).toBeLessThan(1_500_000);
  }, 120_000);
});

describe('connectivity XML token-stream hybrid (step 7e)', () => {
  const plain = (r: ReturnType<typeof parseIpcConnectivityXml>) => ({
    netPinRefs: [...r.netPinRefs.entries()],
    allPinRefs: r.allPinRefs,
    components: r.components,
    packages: r.packages,
    layers: r.layers,
    viaCountByNet: [...r.viaCountByNet.entries()],
    layersByNet: [...r.layersByNet.entries()].map(([k, v]) => [k, [...v]]),
  });
  const padPastCap = (xml: string) => {
    const need = CONNECTIVITY_RAW_STREAM_MAX_CHARS + 10 - xml.length;
    return xml.replace('\n', `\n<!--${'x'.repeat(Math.max(0, need))}-->\n`);
  };
  const fixture = `<IPC-2581>\n<CadData>
    <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
    <Package name="QFN"><Pin number="1" name="GND"/></Package>
    <Component refDes="U1" part="MCU" packageRef="QFN" layerRef="TOP"/>
    <Net name="GND"><PinRef componentRef="U1" pin="1"/></Net>
    <LayerFeature layerRef="TOP"><Set net="GND"><Hole platingStatus="VIA"/></Set></LayerFeature>
    <PadStack net="GND"><Hole platingStatus="VIA"/></PadStack>
  </CadData></IPC-2581>`;

  it('legacy (padded past cap) deep-equals supplied-stream walk', () => {
    const padded = padPastCap(fixture);
    expect(padded.length).toBeGreaterThan(CONNECTIVITY_RAW_STREAM_MAX_CHARS);
    const legacy = parseIpcConnectivityXml(padded);
    const stream = parseIpcConnectivityXml(padded, createXmlTokenStream(padded));
    expect(plain(stream)).toEqual(plain(legacy));
    expect(plain(parseIpcConnectivityXml(fixture))).toEqual(plain(legacy));
  });

  it('ignores a stream bound to a different string', () => {
    const other = createXmlTokenStream('<IPC-2581><Net name="WRONG"/></IPC-2581>');
    const parsed = parseIpcConnectivityXml(fixture, other);
    expect([...parsed.netPinRefs.keys()]).toEqual(['GND']);
  });

  it('stream path: quoted > and spaced self-close do not corrupt nets', () => {
    const xml = `<IPC-2581><Component refDes="U1" part="A>B" packageRef="Q" layerRef="TOP" />`
      + `<Net name="N1"><PinRef componentRef="U1" pin="1"/></Net></IPC-2581>`;
    const parsed = parseIpcConnectivityXml(xml, createXmlTokenStream(xml));
    expect(parsed.components[0].part).toBe('A>B');
    expect([...parsed.netPinRefs.keys()]).toEqual(['N1']);
  });

  it('testcase10 sample: supplied stream deep-equals legacy, nets/islands invariant', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    expect(xml.length).toBeGreaterThan(CONNECTIVITY_RAW_STREAM_MAX_CHARS);
    const legacy = parseIpcConnectivityXml(xml);
    const stream = parseIpcConnectivityXml(xml, createXmlTokenStream(xml));
    expect(plain(stream)).toEqual(plain(legacy));
    expect(legacy.netPinRefs.size).toBe(514);
    expect(legacy.allPinRefs.length).toBe(8428);
    const gLegacy = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: null, rawXml: xml });
    const gStream = buildConnectivity({
      nets: [], pins: [], bomRows: [], ipcGeometry: null, rawXml: xml,
      rawTokenStream: createXmlTokenStream(xml),
    });
    expect(gStream.nets.map((n) => [n.name, n.fanout, n.physicalIslands]))
      .toEqual(gLegacy.nets.map((n) => [n.name, n.fanout, n.physicalIslands]));
    expect(gLegacy.nets.length).toBe(514);
  }, 60_000);
});

describe('pathfinding', () => {
  it('pin-to-pin on same net is proven membership only', () => {
    const g = buildConnectivity(sampleInput());
    const path = findPath(g, 'U1.3', 'J1.1');
    expect(path.found).toBe(true);
    expect(path.steps.map((s) => s.label)).toEqual(['U1.3', 'USB_P', 'J1.1']);
    expect(path.note).toContain('proven');
  });

  it('component-to-component traverses nets and labels internal hops', () => {
    const g = buildConnectivity(sampleInput());
    const path = findPath(g, 'U2', 'U3');
    expect(path.found).toBe(true);
    expect(path.netIds.length).toBeGreaterThanOrEqual(2);
    expect(path.steps.some((s) => s.via === 'component-internal' && s.confidence === 'heuristic')).toBe(true);
    expect(path.note).toContain('logical assumption');
  });

  it('reports no path across islands and unresolvable endpoints', () => {
    const g = buildConnectivity(sampleInput());
    expect(findPath(g, 'U1', 'U9').found).toBe(false);
    const bad = findPath(g, 'NOPE', 'U1');
    expect(bad.found).toBe(false);
    expect(bad.note).toContain('NOPE');
  });

  it('avoidPowerGround prefers signal routes; alternates differ', () => {
    const g = buildConnectivity(sampleInput());
    const direct = findPath(g, 'U1', 'U2');
    expect(direct.found).toBe(true);
    const alts = findAlternatePaths(g, 'U1', 'U2', 3);
    expect(alts.length).toBeGreaterThanOrEqual(2);
    const sigs = new Set(alts.map((p) => p.steps.map((s) => s.label).join('>')));
    expect(sigs.size).toBe(alts.length);
    // Caller bans must survive into alternate searches (union, not replace).
    const bannedAlts = findAlternatePaths(g, 'U1', 'U2', 3, { bannedNodeIds: new Set(['net:net/GND']) });
    expect(bannedAlts.length).toBeGreaterThanOrEqual(1);
    for (const alt of bannedAlts) {
      expect(alt.steps.map((s) => s.label)).not.toContain('GND');
    }
    const avoiding = findPath(g, 'U1', 'U2', { avoidPowerGround: true });
    const avoidingNets = avoiding.netIds.map((id) => g.netById.get(id)?.name);
    expect(avoidingNets).not.toContain('GND');
    expect(formatPathReport(direct, 'U1', 'U2')).toContain('U1');
  });

  it('tiers power/ground/capacitor penalties and flags shortcuts, endpoints excluded', () => {
    const pins = [
      pin('J1', '1', 'IN'), pin('U1', '1', 'IN'), pin('U1', '2', '3V3'),
      pin('U1', '3', 'GND'), pin('J2', '1', '3V3'), pin('J2', '2', 'GND'),
      pin('C1', '1', 'IN'), pin('C1', '2', 'OUT'), pin('J3', '1', 'OUT'),
      pin('R1', '1', 'IN'), pin('R1', '2', 'OUT'),
    ];
    const g = buildConnectivity({
      nets: ['IN', '3V3', 'GND', 'OUT'].map((n) => net(n)), pins,
      bomRows: [bom('J1'), bom('U1'), bom('J2'), bom('C1', '100nF capacitor', '0402'), bom('J3'), bom('R1', '0R', '0402')],
      ipcGeometry: null, rawXml: null,
    });
    const alts = findAlternatePaths(g, 'IN', 'J2', 3, { avoidPowerGround: true });
    expect(alts[0].steps.map((x) => x.label)).toContain('3V3');
    expect(alts[0].shortcutNets).toEqual(['3V3']);
    const gnd = alts.find((a) => a.shortcutNets.includes('GND'));
    expect(gnd).toBeDefined();
    expect(gnd!.cost).toBeGreaterThan(alts[0].cost + 100);
    // Endpoint rail is not a shortcut and carries no penalty.
    const endpoint = findPath(g, '3V3', 'J2.1', { avoidPowerGround: true });
    expect(endpoint.shortcutNets).toEqual([]);
    expect(endpoint.cost).toBeLessThan(2);
    // Resistor route beats capacitor; capacitor-only route flagged worst.
    const out = findPath(g, 'IN', 'J3', { avoidPowerGround: true });
    expect(out.capacitorComponents).toEqual([]);
    const capOnly = findPath(g, 'IN', 'J3', {
      avoidPowerGround: true, bannedNodeIds: new Set(['comp:comp/R1']),
    });
    expect(capOnly.capacitorComponents).toEqual(['C1']);
    expect(capOnly.cost).toBeGreaterThan(400);
    expect(capOnly.note).toContain('not a DC connection');
    expect(formatPathReport(capOnly, 'IN', 'J3')).toContain('Capacitor hop (not DC): C1');
  });

  it('physical summary includes layers/vias/copper/manhattan', () => {
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    const path = findPath(g, 'U1.3', 'J1.1');
    expect(path.physical.layers).toEqual(expect.arrayContaining(['TOP', 'BOTTOM']));
    expect(path.physical.viaCount).toBe(1);
    expect(path.physical.copperLengthMm).toBeCloseTo(15);
    expect(path.physical.manhattanMm).toBeCloseTo(15);
    expect(path.physical.layerTransitions).toBeGreaterThanOrEqual(1);
  });
});

describe('queries', () => {
  it('filters by class/fanout/layer/kind/warnings', () => {
    const input = sampleInput();
    input.ipcGeometry = sampleGeometry();
    const g = buildConnectivity(input);
    expect(filterNets(g, { classes: ['power'] }).map((n) => n.name).sort()).toEqual(['3V3', 'VBUS']);
    expect(filterNets(g, { minFanout: 3 }).every((n) => n.fanout >= 3)).toBe(true);
    expect(filterNets(g, { layer: 'BOTTOM' }).map((n) => n.name)).toContain('USB_P');
    expect(filterNets(g, { componentKind: 'connector' }).map((n) => n.name)).toContain('VBUS');
    expect(filterNets(g, { query: 'usb' }).map((n) => n.name).sort()).toEqual(['USB_N', 'USB_P']);
    expect(filterNets(g, { onlyWarnings: true }).length).toBeGreaterThan(0);
  });

  it('neighborhood, common nets, layout are deterministic', () => {
    const g = buildConnectivity(sampleInput());
    const hood1 = neighborhood(g, 'U1', 1);
    expect(hood1.netIds).toContain('net/GND');
    expect(hood1.componentIds).toEqual(['comp/U1']);
    const hood2 = neighborhood(g, 'USB_P', 2);
    expect(hood2.componentIds).toEqual(expect.arrayContaining(['comp/U1', 'comp/J1']));
    expect(commonNets(g, 'U1', 'U2').map((n) => n.name).sort())
      .toEqual(['3V3', 'DATA0', 'DATA1', 'DATA2', 'DATA3', 'GND']);
    const layoutA = layoutNeighborhood(g, 'U1', 2, { collapsePowerGround: true });
    const layoutB = layoutNeighborhood(g, 'U1', 2, { collapsePowerGround: true });
    expect(layoutA.nodes).toEqual(layoutB.nodes);
    expect(layoutA.nodes.some((n) => n.label === 'GND')).toBe(false);
    expect(layoutA.edges.length).toBeGreaterThan(0);
    expect(resolveEndpoint(g, 'u1.3')?.kind).toBe('pin');
    expect(resolveEndpoint(g, 'gnd')?.kind).toBe('net');
  });
});

describe('exports + redaction', () => {
  it('serializes JSON/graph/netlist/pin-net/markdown', () => {
    const g = buildConnectivity(sampleInput());
    const json = JSON.parse(serializeConnectivityJson(g, { boardName: 'demo' }));
    expect(json.board).toBe('demo');
    expect(json.summary.nets).toBe(g.nets.length);
    const graph = JSON.parse(serializeGraphJson(g));
    expect(graph.nodes.length).toBe(g.nets.length + g.components.length);
    expect(graph.edges.length).toBeGreaterThan(0);
    const netlist = serializeNetlistCsv(g);
    expect(netlist.split('\n')[0]).toContain('Net,Class,Fanout');
    expect(netlist).toContain('USB_P');
    const pinNet = serializePinNetCsv(g);
    expect(pinNet).toContain('U1,3,,USB_P');
    const md = serializeConnectivityMarkdown(g, { boardName: 'demo' });
    expect(md).toContain('# Connectivity report — demo');
    expect(md).toContain('Testpoint coverage');
  });

  it('redaction removes net names, refdes, parts and board name consistently', () => {
    const g = buildConnectivity(sampleInput());
    for (const text of [
      serializeConnectivityJson(g, { boardName: 'secret-board', redact: true }),
      serializeGraphJson(g, { boardName: 'secret-board', redact: true }),
      serializeNetlistCsv(g, { redact: true }),
      serializePinNetCsv(g, { redact: true }),
      serializeConnectivityMarkdown(g, { boardName: 'secret-board', redact: true }),
    ]) {
      expect(text).not.toContain('USB_P');
      expect(text).not.toContain('secret-board');
      expect(text).not.toContain('PART-1');
      expect(text).toMatch(/NET_\d{4}|redacted/);
    }
  });
});

describe('benchmark: synthetic 5000-part / 2000-net board', () => {
  it('builds + analyses + paths within a generous bound', () => {
    const PARTS = 5000;
    const NETS = 2000;
    const bomRows: BomRow[] = [];
    const pins: PinSummary[] = [];
    for (let i = 0; i < PARTS; i++) {
      const ref = i % 10 === 0 ? `J${i}` : `U${i}`;
      bomRows.push(bom(ref));
      for (let p = 0; p < 4; p++) {
        const netIdx = (i * 4 + p) % NETS;
        const name = p === 0 ? 'GND' : p === 1 ? '3V3' : `NET_${netIdx}`;
        pins.push(pin(ref, String(p + 1), name));
      }
    }
    const nets = [net('GND'), net('3V3'), ...Array.from({ length: NETS }, (_, i) => net(`NET_${i}`))];
    const start = performance.now();
    const g = buildConnectivity({ nets, pins, bomRows, ipcGeometry: null });
    const path = findPath(g, 'U1', 'U4999');
    const elapsed = performance.now() - start;
    expect(g.analytics.componentCount).toBe(PARTS);
    expect(g.analytics.pinCount).toBe(PARTS * 4);
    expect(g.analytics.netCount).toBe(NETS + 2);
    expect(g.nets.find((n) => n.name === 'GND')?.fanout).toBe(PARTS);
    expect(path.found).toBe(true);
    expect(elapsed).toBeLessThan(15000);
  });
});

describe('power-tree and rail path mode', () => {
  it('traces power rails through LDO/pass-transistor/fuse while blocking GND, capacitors, and large digital ICs', () => {
    const bomRows: BomRow[] = [
      bom('F1', 'FUSE-2A', '1206'),
      bom('U10', 'LDO-3V3', 'SOT-223'),
      bom('Q1', 'PASS-NPN', 'SOT-23'),
      bom('C1', '10uF', '0805'),
      bom('U_BIG', 'FPGA-24P', 'QFN-24'),
    ];
    const nets = [net('VIN_5V'), net('5V_PROT'), net('3V3'), net('+1.1V'), net('GND')];
    const pins: PinSummary[] = [
      pin('F1', '1', 'VIN_5V'),
      pin('F1', '2', '5V_PROT'),
      pin('U10', '1', '5V_PROT'),
      pin('U10', '2', 'GND'),
      pin('U10', '3', '3V3'),
      pin('Q1', '1', '3V3'),
      pin('Q1', '2', '+1.1V'),
      // Decoupling / coupling cap bridging 5V_PROT and +1.1V (must be ignored by DC power tree)
      pin('C1', '1', '5V_PROT'),
      pin('C1', '2', '+1.1V'),
      // 24-pin FPGA connected to 5V_PROT, 3V3, +1.1V, and GND (must NOT be used as pass-through)
      pin('U_BIG', '1', '5V_PROT'),
      pin('U_BIG', '2', '3V3'),
      pin('U_BIG', '3', '+1.1V'),
      ...Array.from({ length: 21 }, (_, i) => pin('U_BIG', String(i + 4), 'GND')),
    ];

    const g = buildConnectivity({ nets, pins, bomRows, ipcGeometry: null });
    const railPaths = findPowerRailPaths(g, 'VIN_5V', '+1.1V', 3);
    expect(railPaths[0].found).toBe(true);
    const labels = railPaths[0].steps.map((s) => s.label);
    expect(labels).toContain('F1');
    expect(labels).toContain('U10');
    expect(labels).toContain('Q1');
    expect(labels).not.toContain('U_BIG');
    expect(labels).not.toContain('C1');
    expect(labels).not.toContain('GND');
    // Alternates must retain the power-mode bans, not just the primary path:
    // banning an intermediate must never let a shortcut through GND, the
    // decoupling cap, or the large digital IC appear as an "alternate".
    for (const alt of railPaths) {
      const altLabels = alt.steps.map((s) => s.label);
      expect(altLabels).not.toContain('U_BIG');
      expect(altLabels).not.toContain('C1');
      expect(altLabels).not.toContain('GND');
    }

    const tree = buildPowerTreeFromRail(g, 'VIN_5V', 4);
    expect(tree.found).toBe(true);
    expect(tree.nodes.map((n) => n.netName)).toEqual(['VIN_5V', '5V_PROT', '3V3', '+1.1V']);
    const node1v1 = tree.nodes.find((n) => n.netName === '+1.1V')!;
    expect(node1v1.viaComponentRef).toBe('Q1');
    expect(node1v1.viaComponentRole).toBe('transistor/switch');
    expect(node1v1.loadComponents.some((l) => l.refDes === 'U_BIG')).toBe(true);
    expect(formatPowerTreeReport(tree)).toContain('via Q1 (transistor/switch) -> +1.1V');
  });

  it('filters realistic supply voltage rails (V) and collapses non-V switching nodes', () => {
    expect(isVoltageSupplyRailName('1.1V')).toBe(true);
    expect(isVoltageSupplyRailName('1V1')).toBe(true);
    expect(isVoltageSupplyRailName('5V')).toBe(true);
    expect(isVoltageSupplyRailName('3.3V_ENET')).toBe(true);
    expect(isVoltageSupplyRailName('P3V3')).toBe(true);
    expect(isVoltageSupplyRailName('VBUS')).toBe(true);
    expect(isVoltageSupplyRailName('LVDS_CLK_P')).toBe(false);
    expect(isVoltageSupplyRailName('VSYNC')).toBe(false);
    expect(isVoltageSupplyRailName('SW_NODE')).toBe(false);
    expect(isVoltageSupplyRailName('SIG_A')).toBe(false);

    expect(extractNominalVoltage('1.1V')).toBeCloseTo(1.1);
    expect(extractNominalVoltage('1V1')).toBeCloseTo(1.1);
    expect(extractNominalVoltage('3.3V_ENET')).toBeCloseTo(3.3);
    expect(extractNominalVoltage('P3V3')).toBeCloseTo(3.3);
    expect(extractNominalVoltage('-5V')).toBeCloseTo(-5);
    expect(extractNominalVoltage('5V')).toBeCloseTo(5);

    const bomRows = [
      bom('U1', 'BUCK_REG', 'QFN-10'),
      bom('L1', 'IND_2UH', 'IND'),
    ];
    const nets: NetSummary[] = [
      { id: 'n/5V', name: '5V', pinCount: 1 },
      { id: 'n/SW', name: 'SW_NODE', pinCount: 2 },
      { id: 'n/1V1', name: '1.1V', pinCount: 1 },
      { id: 'n/LVDS', name: 'LVDS_TX', pinCount: 2 },
      { id: 'n/3V3', name: '3.3V_ENET', pinCount: 1 },
    ];
    const pins: PinSummary[] = [
      pin('U1', '1', '5V'),
      pin('U1', '2', 'SW_NODE'),
      pin('L1', '1', 'SW_NODE'),
      pin('L1', '2', '1.1V'),
    ];
    const g = buildConnectivity({ nets, pins, bomRows, ipcGeometry: null });

    const rails = listVoltageSupplyRails(g).map((n) => n.name);
    expect(rails).toEqual(['5V', '3.3V_ENET', '1.1V']);

    // Unfiltered includes SW_NODE
    const fullTree = buildPowerTreeFromRail(g, '5V', 4, { voltageRailsOnly: false });
    expect(fullTree.nodes.map((n) => n.netName)).toEqual(['5V', 'SW_NODE', '1.1V']);

    // Filtered collapses SW_NODE yet still discovers 1.1V!
    const vTree = buildPowerTreeFromRail(g, '5V', 4, { voltageRailsOnly: true });
    expect(vTree.nodes.map((n) => n.netName)).toEqual(['5V', '1.1V']);
    expect(vTree.note).toContain('collapsed');
  });

  it('auto-detects the primary power input rail and merges disconnected supply domains', () => {
    const bomRows = [
      bom('J1', 'HDR_PWR', 'CONN-2'),
      bom('U1', 'BUCK_A', 'QFN-10'),
      bom('U2', 'LDO_B', 'SOT23-5'),
    ];
    const nets: NetSummary[] = [
      { id: 'n/12V', name: '12V_IN', pinCount: 2 },
      { id: 'n/5V', name: '5V', pinCount: 2 },
      { id: 'n/3V3', name: '3.3V_AUX', pinCount: 1 },
      { id: 'n/1V8', name: '1.8V_AUX', pinCount: 1 },
    ];
    const pins: PinSummary[] = [
      pin('J1', '1', '12V_IN'),
      pin('U1', '1', '12V_IN'),
      pin('U1', '2', '5V'),
      // Disconnected second domain
      pin('U2', '1', '3.3V_AUX'),
      pin('U2', '2', '1.8V_AUX'),
    ];
    const g = buildConnectivity({ nets, pins, bomRows, ipcGeometry: null });

    const primary = findPrimaryPowerInputRail(g);
    expect(primary?.name).toBe('12V_IN');

    const overview = buildAllPowerTrees(g, 4, { voltageRailsOnly: true });
    expect(overview.found).toBe(true);
    expect(overview.rootLabel).toBe('All Supply Domains (2)');
    const names = overview.nodes.map((n) => n.netName);
    expect(names).toContain('12V_IN');
    expect(names).toContain('5V');
    expect(names).toContain('3.3V_AUX');
    expect(names).toContain('1.8V_AUX');
    expect(new Set(overview.nodes.map((n) => n.netId)).size).toBe(overview.nodes.length);
  });
});


describe('power tree series chains (collapsed non-V intermediates)', () => {
  const graphFromPins = (pins: PinSummary[], parts: Record<string, string> = {}) => {
    const refs = [...new Set(pins.map((p) => p.refDes))];
    const netNames = [...new Set(pins.map((p) => p.netName).filter(Boolean))] as string[];
    return buildConnectivity({
      nets: netNames.map((n) => net(n)),
      pins,
      bomRows: refs.map((r) => bom(r, parts[r] ?? `PART-${r}`)),
      ipcGeometry: null,
    });
  };
  const series = (spec: Array<[string, string, string]>): PinSummary[] =>
    spec.flatMap(([ref, a, b]) => [pin(ref, '1', a), pin(ref, '2', b)]);

  it('Miao: VBUS -> F1 -> Net-(D2-A) -> D2 -> VCC keeps the full chain', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/kicad-miao/miao.xml'), 'utf8');
    const geom = parseIpc2581Geometry(xml);
    const pins: PinSummary[] = [];
    const refs = new Set<string>();
    for (const [netName, keys] of Object.entries(geom.netPins)) {
      for (const k of keys) {
        const i = k.lastIndexOf('.');
        const ref = k.slice(0, i);
        refs.add(ref);
        pins.push(pin(ref, k.slice(i + 1), netName));
      }
    }
    const g = buildConnectivity({
      nets: Object.keys(geom.netPins).map((n) => net(n)),
      pins,
      bomRows: [...refs].map((r) => bom(r)),
      ipcGeometry: geom,
      rawXml: xml,
    });
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.found).toBe(true);
    const nameOf = (id: string) => g.netById.get(id)?.name;
    const vbusVcc = tree.edges.find((e) => nameOf(e.fromNetId) === 'VBUS' && nameOf(e.toNetId) === 'VCC')!;
    expect(vbusVcc).toBeDefined();
    expect(vbusVcc.viaComponents.map((c) => c.refDes)).toEqual(['F1', 'D2']);
    expect(vbusVcc.viaComponents.map((c) => c.role)).toEqual(['fuse/protection', 'diode/rectifier']);
    expect(vbusVcc.collapsedNetNames).toEqual(['Net-(D2-A)']);
    expect(vbusVcc.chainTruncated).toBe(false);
    expect(vbusVcc.refDes).toBe('F1'); // legacy scalar = first chain element
    // Downstream rail still reached through U1.
    expect(tree.nodes.map((n) => n.netName)).toContain('+3.3V');
    const vcc33 = tree.edges.find((e) => nameOf(e.fromNetId) === 'VCC' && nameOf(e.toNetId) === '+3.3V')!;
    expect(vcc33.viaComponents.map((c) => c.refDes)).toContain('U1');
  });

  it('preserves order of a 3-element fuse -> diode -> bead chain', () => {
    const g = graphFromPins(series([
      ['F1', 'VBUS', 'MID_A'], ['D2', 'MID_A', 'MID_B'], ['FB1', 'MID_B', 'VCC'],
    ]));
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['VBUS', 'VCC']);
    expect(tree.edges).toHaveLength(1);
    expect(tree.edges[0].viaComponents.map((c) => c.refDes)).toEqual(['F1', 'D2', 'FB1']);
    expect(tree.edges[0].viaComponents.map((c) => c.role))
      .toEqual(['fuse/protection', 'diode/rectifier', 'inductor/choke']);
    expect(tree.edges[0].viaComponents.map((c) => [c.fromPin, c.toPin]))
      .toEqual([['1', '2'], ['1', '2'], ['1', '2']]);
    expect(tree.edges[0].collapsedNetNames).toEqual(['MID_A', 'MID_B']);
  });

  it('parallel paths emit separate edges, never a merged chain', () => {
    const direct = graphFromPins(series([
      ['F1', 'VBUS', 'VCC'], ['F2', 'VBUS', 'VCC'],
    ]));
    const t1 = buildPowerTreeFromRail(direct, 'VBUS', 4, { voltageRailsOnly: true });
    expect(t1.nodes.map((n) => n.netName)).toEqual(['VBUS', 'VCC']);
    expect(t1.edges.map((e) => e.viaComponents.map((c) => c.refDes)))
      .toEqual(expect.arrayContaining([['F1'], ['F2']]));
    expect(t1.edges).toHaveLength(2);
    expect(t1.nodes[0].childrenNetIds).toHaveLength(1);

    const collapsed = graphFromPins(series([
      ['F1', 'VBUS', 'MID_X'], ['D1', 'MID_X', 'VCC'],
      ['F2', 'VBUS', 'MID_Y'], ['D2', 'MID_Y', 'VCC'],
      // Shared collapsed net fed by two fuses, drained by one diode.
      ['F3', 'VBUS', 'MID_Z'], ['F4', 'VBUS', 'MID_Z'], ['D3', 'MID_Z', 'VCC'],
    ]));
    const t2 = buildPowerTreeFromRail(collapsed, 'VBUS', 4, { voltageRailsOnly: true });
    const chains = t2.edges.map((e) => e.viaComponents.map((c) => c.refDes).join('>')).sort();
    expect(chains).toEqual(['F1>D1', 'F2>D2', 'F3>D3', 'F4>D3']);
    expect(t2.nodes.filter((n) => n.netName === 'VCC')).toHaveLength(1);
    expect(t2.nodes[0].childrenNetIds).toHaveLength(1);
  });

  it('collapsed cycle terminates and still reaches the downstream rail', () => {
    const g = graphFromPins(series([
      ['F1', 'VBUS', 'LOOP_A'], ['D1', 'LOOP_A', 'LOOP_B'],
      ['R1', 'LOOP_B', 'LOOP_A'], ['R2', 'LOOP_B', 'VBUS'],
      ['D2', 'LOOP_B', 'VCC'],
    ]));
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['VBUS', 'VCC']);
    const edge = tree.edges.find((e) => e.viaComponents.length === 3)!;
    expect(edge.viaComponents.map((c) => c.refDes)).toEqual(['F1', 'D1', 'D2']);
    expect(edge.collapsedNetNames).toEqual(['LOOP_A', 'LOOP_B']);
  });

  it('long collapsed chain at a deep anchor is bounded by chain cap, not maxDepth', () => {
    const pins = series([
      ['U1', '12V', '5V'], ['U2', '5V', '3V3'], ['U3', '3V3', '2V5'],
    ]);
    const refs = ['F1', 'D1', 'FB1', 'R1', 'D2', 'FB2', 'R2', 'D3', 'FB3', 'R3'];
    let prev = '2V5';
    refs.forEach((ref, i) => {
      const next = i === refs.length - 1 ? '1V1' : `DEEP_${i}`;
      pins.push(pin(ref, '1', prev), pin(ref, '2', next));
      prev = next;
    });
    const g = graphFromPins(pins);
    const tree = buildPowerTreeFromRail(g, '12V', 4, { voltageRailsOnly: true });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['12V', '5V', '3V3', '2V5', '1V1']);
    const deep = tree.edges[tree.edges.length - 1];
    expect(deep.viaComponents.map((c) => c.refDes)).toEqual(refs);
    expect(deep.collapsedNetNames).toHaveLength(9);
    expect(deep.chainTruncated).toBe(false);
  });

  it('caps the retained chain at 16 with the truncation flag', () => {
    const prefixes = ['F', 'D', 'FB', 'R'];
    const pins: PinSummary[] = [];
    let prev = 'VBUS';
    for (let i = 0; i < 18; i++) {
      const ref = `${prefixes[i % 4]}${Math.floor(i / 4) + 1}`;
      const next = i === 17 ? 'VCC' : `CAP_${i}`;
      pins.push(pin(ref, '1', prev), pin(ref, '2', next));
      prev = next;
    }
    const g = graphFromPins(pins);
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });
    expect(tree.nodes.map((n) => n.netName)).toEqual(['VBUS', 'VCC']);
    expect(tree.edges).toHaveLength(1);
    expect(tree.edges[0].viaComponents).toHaveLength(16);
    expect(tree.edges[0].chainTruncated).toBe(true);
    expect(tree.edges[0].collapsedNetNames).toEqual(
      Array.from({ length: 16 }, (_, i) => `CAP_${i}`),
    );
  });

  it('non-collapsed mode is unchanged: single-component edges, no collapsed nets', () => {
    const g = graphFromPins(series([
      ['U1', '5V', 'SW_NODE'], ['L1', 'SW_NODE', '1.1V'],
    ]));
    const full = buildPowerTreeFromRail(g, '5V', 4, { voltageRailsOnly: false });
    expect(full.nodes.map((n) => n.netName)).toEqual(['5V', 'SW_NODE', '1.1V']);
    for (const e of full.edges) {
      expect(e.viaComponents).toHaveLength(1);
      expect(e.viaComponents[0].refDes).toBe(e.refDes);
      expect(e.collapsedNetNames).toEqual([]);
      expect(e.chainTruncated).toBe(false);
    }
    const vOnly = buildPowerTreeFromRail(g, '5V', 4, { voltageRailsOnly: true });
    expect(vOnly.edges[0].viaComponents.map((c) => c.refDes)).toEqual(['U1', 'L1']);
    expect(vOnly.edges[0].collapsedNetNames).toEqual(['SW_NODE']);
  });

  it('exports carry the chain; redacted exports leak nothing through the gateway', () => {
    const g = graphFromPins(
      series([['F1', 'VBUS', 'Net-(D2-A)'], ['D2', 'Net-(D2-A)', 'VCC'], ['U1', 'VCC', '+3.3V']]),
      { F1: 'FUSE-SECRET-1', D2: 'DIODE-SECRET-2' },
    );
    const tree = buildPowerTreeFromRail(g, 'VBUS', 4, { voltageRailsOnly: true });

    const report = serializePowerTreeReport(g, tree);
    expect(report).toContain('VBUS -[F1 → D2]-> VCC (via Net-(D2-A))');
    expect(formatPowerTreeReport(tree)).toContain('F1 (fuse/protection) → D2 (diode/rectifier)');

    const csv = serializePowerTreeCsv(g, tree);
    expect(csv.split('\n')[0]).toContain('Via Component');
    expect(csv.split('\n')[0]).toContain('Via Chain');
    expect(csv.split('\n')[0]).toContain('Collapsed Nets');
    expect(csv).toContain('F1>D2');
    expect(csv).toContain('Net-(D2-A)');

    const json = JSON.parse(serializePowerTreeJson(g, tree));
    expect(json.edges[0].refDes).toBe('F1');
    expect(json.edges[0].viaComponents.map((c: { refDes: string }) => c.refDes)).toEqual(['F1', 'D2']);
    expect(json.edges[0].collapsedNetNames).toEqual(['Net-(D2-A)']);
    expect(json.edges[0].chainTruncated).toBe(false);

    const secrets = ['VBUS', 'VCC', 'Net-(D2-A)', 'F1', 'D2', 'U1', 'FUSE-SECRET-1', 'DIODE-SECRET-2'];
    const redacted = [
      serializePowerTreeReport(g, tree, { redact: true }),
      serializePowerTreeCsv(g, tree, { redact: true }),
      serializePowerTreeJson(g, tree, { redact: true, boardName: 'secret-board' }),
    ];
    for (const text of redacted) {
      for (const secret of secrets) expect(text).not.toContain(secret);
      expect(text).toMatch(/COMP_\d{4}/);
      expect(text).toMatch(/NET_\d{4}/);
      const gate = prepareTextExport(
        {
          format: 'txt',
          label: 'power-tree',
          policy: { redacted: true, classification: 'Internal', forbiddenTokens: secrets },
          boardIdentity: { boardName: 'secret-board', sourceSha256: null },
        },
        text,
      );
      expect(gate.ok).toBe(true);
      if (gate.ok) for (const secret of secrets) expect(gate.content).not.toContain(secret);
    }
  });
});

describe('live physical connectivity correctness (T/X, cutouts, blind vias, width-aware, diagonals)', () => {
  const mkGeom = (overrides: Partial<IpcBoardGeometry>): IpcBoardGeometry => ({
    unit: 'MILLIMETER',
    conductorLayers: ['L1', 'L2', 'L3', 'L4'],
    layerSides: { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM' },
    profileOutline: [],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
    traces: [],
    pads: [],
    holes: [],
    polygons: [],
    components: [],
    packages: [],
    netPins: {},
    ...overrides,
  });

  const islandsOf = (geom: IpcBoardGeometry, netName: string) => {
    const g = buildConnectivity({
      nets: [net(netName)],
      pins: [],
      bomRows: [],
      ipcGeometry: geom,
    });
    return g.nets.find((n) => n.name === netName)?.physicalIslands ?? null;
  };

  it('T-junction connects into 1 island', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L1', net: 'SIG', x1: 5, y1: 0, x2: 5, y2: 5, widthMm: 0.2, lengthMm: 5 },
      ],
    });
    expect(islandsOf(geom, 'SIG')).toBe(1);
  });

  it('X-junction connects into 1 island', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'SIG', x1: 0, y1: 5, x2: 10, y2: 5, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L1', net: 'SIG', x1: 5, y1: 0, x2: 5, y2: 10, widthMm: 0.2, lengthMm: 10 },
      ],
    });
    expect(islandsOf(geom, 'SIG')).toBe(1);
  });

  it('oversized widthMm=80 trace + many narrow same-net traces: exact islands, edge connection', () => {
    // One oversized trace must not change narrow-trace island accounting:
    // a narrow trace exactly at its copper edge (centerline distance =
    // 40 + 0.1) joins it, one just beyond stays separate, and every
    // far-away narrow trace is its own island. No wall-clock assertion;
    // exact island count is the contract.
    const many = 2000;
    const traces: IpcBoardGeometry['traces'] = [
      { layerName: 'L1', net: 'WIDE_NET', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 80, lengthMm: 10 },
      // Edge connection: touches the oversized capsule exactly.
      { layerName: 'L1', net: 'WIDE_NET', x1: 2, y1: 40.1, x2: 8, y2: 40.1, widthMm: 0.2, lengthMm: 6 },
      // Just beyond the edge (and clear of the edge trace): isolated.
      { layerName: 'L1', net: 'WIDE_NET', x1: 2, y1: 41, x2: 8, y2: 41, widthMm: 0.2, lengthMm: 6 },
    ];
    for (let i = 0; i < many; i++) {
      const x = 200 + (i % 50) * 10;
      const y = -500 + Math.floor(i / 50) * 10;
      traces.push({
        layerName: 'L1', net: 'WIDE_NET',
        x1: x, y1: y, x2: x + 2, y2: y, widthMm: 0.2, lengthMm: 2,
      });
    }
    const geom = mkGeom({ traces });
    // many isolated + (oversized + edge) as one + just-beyond as one.
    expect(islandsOf(geom, 'WIDE_NET')).toBe(many + 2);
  });

  it('pad inside anti-pad cutout (isHole: true) stays isolated from surrounding plane (2 islands)', () => {
    const geom = mkGeom({
      polygons: [
        {
          layerName: 'L2',
          net: 'GND',
          isHole: false,
          points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }],
        },
        {
          layerName: 'L2',
          net: 'GND',
          isHole: true,
          points: [{ x: 8, y: 8 }, { x: 12, y: 8 }, { x: 12, y: 12 }, { x: 8, y: 12 }],
        },
      ],
      pads: [
        { layerName: 'L2', net: 'GND', x: 10, y: 10, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 },
      ],
    });
    expect(islandsOf(geom, 'GND')).toBe(2);
  });

  it('blind via from L1 to L2 does NOT bridge L3/L4 (2 islands)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'NET_B', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.2, lengthMm: 5 },
        { layerName: 'L2', net: 'NET_B', x1: 5, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 5 },
        { layerName: 'L4', net: 'NET_B', x1: 5, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 5 },
      ],
      holes: [
        { name: 'BV1', net: 'NET_B', x: 5, y: 0, diameterMm: 0.2, padDiameterMm: 0.4, platingStatus: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
      ],
    });
    expect(islandsOf(geom, 'NET_B')).toBe(2);
  });

  it('touching parallel traces connect via width-aware capsule distance (1 island)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'PAR', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L1', net: 'PAR', x1: 0, y1: 0.2, x2: 10, y2: 0.2, widthMm: 0.2, lengthMm: 10 },
      ],
    });
    expect(islandsOf(geom, 'PAR')).toBe(1);
  });

  it('near-miss traces within old 0.35mm flat tolerance but NOT touching stay separate (2 islands)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'NM', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.1, lengthMm: 10 },
        // Centerline gap = 0.28 mm, copper edge gap = 0.18 mm (> 0.015 eps)
        { layerName: 'L1', net: 'NM', x1: 0, y1: 0.28, x2: 10, y2: 0.28, widthMm: 0.1, lengthMm: 10 },
      ],
    });
    expect(islandsOf(geom, 'NM')).toBe(2);
  });

  it('stub ends inside one old 0.1mm anchor cell but not touching stay separate (2 islands)', () => {
    // Regression: anchors were keyed by layer + 0.1mm quantized XY, so
    // sharing a cell unioned features without any contact test. Ends at
    // x=4.96 and x=5.04 round to the same old cell (50) yet the copper
    // gap is 0.08mm, far beyond half-widths (0.01+0.01) + 0.015 eps.
    const gap = mkGeom({
      traces: [
        { layerName: 'L1', net: 'STUB', x1: 0, y1: 0, x2: 4.96, y2: 0, widthMm: 0.02, lengthMm: 4.96 },
        { layerName: 'L1', net: 'STUB', x1: 5.04, y1: 0, x2: 10, y2: 0, widthMm: 0.02, lengthMm: 4.96 },
      ],
    });
    expect(islandsOf(gap, 'STUB')).toBe(2);
    // Same geometry with ends within exact contact distance joins.
    const touching = mkGeom({
      traces: [
        { layerName: 'L1', net: 'STUB', x1: 0, y1: 0, x2: 4.99, y2: 0, widthMm: 0.02, lengthMm: 4.99 },
        { layerName: 'L1', net: 'STUB', x1: 5.01, y1: 0, x2: 10, y2: 0, widthMm: 0.02, lengthMm: 4.99 },
      ],
    });
    expect(islandsOf(touching, 'STUB')).toBe(1);
    // Coincident chain endpoints still join exactly.
    const chain = mkGeom({
      traces: [
        { layerName: 'L1', net: 'STUB', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.02, lengthMm: 5 },
        { layerName: 'L1', net: 'STUB', x1: 5, y1: 0, x2: 5, y2: 5, widthMm: 0.02, lengthMm: 5 },
      ],
    });
    expect(islandsOf(chain, 'STUB')).toBe(1);
  });

  it('pads inside one old 0.1mm anchor cell but not touching stay separate (2 islands)', () => {
    const gap = mkGeom({
      pads: [
        { layerName: 'L1', net: 'PADQ', x: 4.96, y: 0, widthMm: 0.02, heightMm: 0.02, diameterMm: 0.02 },
        { layerName: 'L1', net: 'PADQ', x: 5.04, y: 0, widthMm: 0.02, heightMm: 0.02, diameterMm: 0.02 },
      ],
    });
    expect(islandsOf(gap, 'PADQ')).toBe(2);
    const touching = mkGeom({
      pads: [
        { layerName: 'L1', net: 'PADQ', x: 4.99, y: 0, widthMm: 0.02, heightMm: 0.02, diameterMm: 0.02 },
        { layerName: 'L1', net: 'PADQ', x: 5.01, y: 0, widthMm: 0.02, heightMm: 0.02, diameterMm: 0.02 },
      ],
    });
    expect(islandsOf(touching, 'PADQ')).toBe(1);
  });

  it('long diagonal segment (60x60mm) is DDA-walked and connects end-to-end (1 island)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'DIAG', x1: 0, y1: 0, x2: 60, y2: 60, widthMm: 0.2, lengthMm: Math.hypot(60, 60) },
        { layerName: 'L1', net: 'DIAG', x1: 30, y1: 20, x2: 30, y2: 40, widthMm: 0.2, lengthMm: 20 },
      ],
    });
    expect(islandsOf(geom, 'DIAG')).toBe(1);
  });

  it('resolveSpanLayers supports 3 vendor drill-layer naming styles without bridging outside span', () => {
    const stack = Array.from({ length: 8 }, (_, i) => `SIG_${i + 1}`);
    // Style 1: top_pads_1 / bot_pads_8 (Cadence/Xpedition style)
    const full = resolveSpanLayers('top_pads_1', 'bot_pads_8', stack);
    expect(full.status).toBe('inferred-vendor');
    expect(full.layers).toEqual(stack);
    // Style 2: d_1_4 (combined drill layer range)
    const blind = resolveSpanLayers('d_1_4', 'd_1_4', stack);
    expect(blind.status).toBe('inferred-vendor');
    expect(blind.layers).toEqual(['SIG_1', 'SIG_2', 'SIG_3', 'SIG_4']);
    // Style 3: drill_2-5 / L2_L5 (hyphenated / L-prefixed buried via)
    const buried = resolveSpanLayers('drill_2-5', undefined, stack);
    expect(buried.status).toBe('inferred-vendor');
    expect(buried.layers).toEqual(['SIG_2', 'SIG_3', 'SIG_4', 'SIG_5']);
    // Unknown span: conservative non-bridging
    const unk = resolveSpanLayers('MYSTERY_DRILL', 'OTHER_THING', stack);
    expect(unk.status).toBe('unknown');
    expect(unk.layers).toEqual([]);
  });

  it('emits unknown-via-span diagnostic and conservatively refuses to bridge layers', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'U', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'U', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      holes: [
        { name: 'MYSTERY_HOLE', net: 'U', x: 5, y: 0, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'UNK_A', toLayer: 'UNK_B' },
      ],
    });
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom });
    expect(g.nets.find((n) => n.name === 'U')?.physicalIslands).toBe(3); // L1 trace, L4 trace, unbridged unknown-span via
    expect(g.checks.some((c) => c.id === 'check/unknown-via-span')).toBe(true);
  });

  it('wide traces touching across a 1.0mm cell boundary connect (1 island)', () => {
    const geom = mkGeom({
      traces: [
        // Cell boundary at y = 1.0; width 0.8 => halfW = 0.4 each, center gap = 0.78 <= 0.815
        { layerName: 'L1', net: 'WIDE', x1: 0, y1: 0.61, x2: 5, y2: 0.61, widthMm: 0.8, lengthMm: 5 },
        { layerName: 'L1', net: 'WIDE', x1: 0, y1: 1.39, x2: 5, y2: 1.39, widthMm: 0.8, lengthMm: 5 },
      ],
    });
    expect(islandsOf(geom, 'WIDE')).toBe(1);
  });

  it('large pad overlapping a pour edge across a 4.0mm cell boundary connects (1 island)', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'PWR', points: [{ x: 4.2, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 8 }, { x: 4.2, y: 8 }] },
      ],
      pads: [
        // Center at x=3.6 (cell 0), radius=1.0 reaches x=4.6 (cell 1, inside pour)
        { layerName: 'L1', net: 'PWR', x: 3.6, y: 4, widthMm: 2.0, heightMm: 2.0, diameterMm: 2.0 },
      ],
    });
    expect(islandsOf(geom, 'PWR')).toBe(1);
  });

  it('other-net and empty-net anti-pad cutouts isolate pad inside cutout (2 islands)', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'GND', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }] },
        // Empty-net cutout (anti-pad) punched out of GND plane
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 8, y: 8 }, { x: 12, y: 8 }, { x: 12, y: 12 }, { x: 8, y: 12 }] },
      ],
      pads: [
        { layerName: 'L1', net: 'GND', x: 10, y: 10, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
      ],
    });
    expect(islandsOf(geom, 'GND')).toBe(2);
  });

  it('large pad overlapping cutout edge into solid copper connects (1 island)', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'GND', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }] },
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 9.5, y: 9.5 }, { x: 10.5, y: 9.5 }, { x: 10.5, y: 10.5 }, { x: 9.5, y: 10.5 }] },
      ],
      pads: [
        // Radius 1.0 reaches outside the 0.5mm-half-width cutout into solid GND copper
        { layerName: 'L1', net: 'GND', x: 10, y: 10, widthMm: 2.0, heightMm: 2.0, diameterMm: 2.0 },
      ],
    });
    expect(islandsOf(geom, 'GND')).toBe(1);
  });

  it('large rect pad near cutout: wholly-in-cutout stays isolated, edge-overlap connects', () => {
    // 4x4 rect pad (diameter != width => oriented rect, search radius is
    // circumradius ~2.83) centered in a 6x6 anti-pad: every rect sample is
    // inside the cutout, so relevantHoles reuse must still exclude it.
    const isolated = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'GND', points: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 0, y: 30 }] },
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 12, y: 12 }, { x: 18, y: 12 }, { x: 18, y: 18 }, { x: 12, y: 18 }] },
      ],
      pads: [
        { layerName: 'L1', net: 'GND', x: 15, y: 15, widthMm: 4.0, heightMm: 4.0, diameterMm: 5.0 },
      ],
    });
    expect(islandsOf(isolated, 'GND')).toBe(2);
    // Same pad shifted so its rect edge crosses into solid copper: connects.
    const touching = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'GND', points: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }, { x: 0, y: 30 }] },
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 12, y: 12 }, { x: 18, y: 12 }, { x: 18, y: 18 }, { x: 12, y: 18 }] },
      ],
      pads: [
        { layerName: 'L1', net: 'GND', x: 19, y: 15, widthMm: 4.0, heightMm: 4.0, diameterMm: 5.0 },
      ],
    });
    expect(islandsOf(touching, 'GND')).toBe(1);
  });

  it('crossing polygons with no vertices inside each other union into 1 island', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'CROSS', points: [{ x: 4, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 10 }, { x: 4, y: 10 }] },
        { layerName: 'L1', net: 'CROSS', points: [{ x: 0, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 6 }, { x: 0, y: 6 }] },
      ],
    });
    expect(islandsOf(geom, 'CROSS')).toBe(1);
  });

  it('long rotated rectangular pad does not falsely connect sideways (2 islands)', () => {
    const geom = mkGeom({
      pads: [
        // 4.0 x 0.4 mm horizontal pad centered at (5, 5): extends x=[3..7], y=[4.8..5.2]
        { layerName: 'L1', net: 'RECT', x: 5, y: 5, widthMm: 4.0, heightMm: 0.4, diameterMm: 4.0, rotationDeg: 0 },
        // Small pad at (5, 6.2): gap is 0.8 mm sideways (would FALSELY connect under max-dim circle radius 2.0)
        { layerName: 'L1', net: 'RECT', x: 5, y: 6.2, widthMm: 0.4, heightMm: 0.4, diameterMm: 0.4 },
      ],
    });
    expect(islandsOf(geom, 'RECT')).toBe(2);
  });

  it('arc trace with center uses sagitta-bounded polyline, no approximation diagnostic (1 island)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'ARC', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 12, isArc: true, centerX: 5, centerY: -2, clockwise: true },
      ],
      pads: [
        { layerName: 'L1', net: 'ARC', x: 0, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 },
        { layerName: 'L1', net: 'ARC', x: 10, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 },
      ],
    });
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom });
    expect(g.nets.find((n) => n.name === 'ARC')?.physicalIslands).toBe(1);
    expect(g.checks.some((c) => c.id === 'check/arc-chord-approximation')).toBe(false);
  });

  it('span encoded index beats top/bot shortcut; invalid/ambiguous spans are unknown', () => {
    const stack = Array.from({ length: 28 }, (_, i) => `CU_${i + 1}`);
    expect(resolveSpanLayers('top_pads_2', 'bot_pads_27', stack).layers).toEqual(stack.slice(1, 27));
    expect(resolveSpanLayers('d_1_28', 'd_1_28', stack).layers).toEqual(stack);
    expect(resolveSpanLayers('drill_2-5', undefined, stack).layers).toEqual(stack.slice(1, 5));
    expect(resolveSpanLayers('L2_L5', undefined, stack).layers).toEqual(stack.slice(1, 5));
    expect(resolveSpanLayers('In1.Cu', 'In2.Cu', ['F.Cu', 'In1.Cu', 'In2.Cu', 'B.Cu']).layers)
      .toEqual(['In1.Cu', 'In2.Cu']);
    expect(resolveSpanLayers('F.Cu', 'B.Cu', ['F.Cu', 'In1.Cu', 'B.Cu']).layers)
      .toEqual(['F.Cu', 'In1.Cu', 'B.Cu']);
    const oob = resolveSpanLayers('d_1_99', 'd_1_99', stack);
    expect(oob.status).toBe('unknown');
    expect(oob.reason).toContain('outside stackup');
    expect(resolveSpanLayers('drill_2024-1', undefined, stack).status).toBe('unknown');
    expect(resolveSpanLayers('rev2024_2', 'rev2024_3', stack).status).toBe('unknown');
    const undeclared = resolveSpanLayers(undefined, undefined, stack);
    expect(undeclared.status).toBe('assumed-through');
    expect(undeclared.layers).toEqual(stack);
  });

  it('blind via encoded top_pads_2..bot_pads_3 bridges only L2-L3 in production path', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'BV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const geom = mkGeom({
      traces,
      holes: [{ name: 'BV1', net: 'BV', x: 5, y: 0, diameterMm: 0.2, padDiameterMm: 0.4, platingStatus: 'VIA', fromLayer: 'top_pads_2', toLayer: 'bot_pads_3' }],
    });
    expect(islandsOf(geom, 'BV')).toBe(3); // L1, L2+L3, L4
  });

  it('undeclared span bridges with assumed-through diagnostic, not explicit', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'TH', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'TH', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      holes: [{ name: 'TH1', net: 'TH', x: 5, y: 0, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' }],
    });
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom });
    expect(g.nets.find((n) => n.name === 'TH')?.physicalIslands).toBe(1);
    expect(g.checks.some((c) => c.id === 'check/assumed-through-via-span')).toBe(true);
  });

  it('lone VIA pad bridges its pad layer only; duplicate VIA pads at same XY union layers', () => {
    const lone = mkGeom({
      traces: [
        { layerName: 'L2', net: 'VP', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'VP', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      pads: [{ layerName: 'L2', net: 'VP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' }],
    });
    expect(islandsOf(lone, 'VP')).toBe(2);
    const dup = mkGeom({
      traces: [
        { layerName: 'L1', net: 'VP', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'VP', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      pads: [
        { layerName: 'L1', net: 'VP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
        { layerName: 'L4', net: 'VP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
      ],
    });
    expect(islandsOf(dup, 'VP')).toBe(1);
  });

  it('stacked blind VIA pads at same XY with disjoint spans stay separate', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'SB', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const stacked = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'SB', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
        { layerName: '', net: 'SB', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L3', toLayer: 'L4' },
      ],
    });
    expect(islandsOf(stacked, 'SB')).toBe(2); // L1+L2, L3+L4
    const overlapping = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'SB', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L3' },
        { layerName: '', net: 'SB', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L3', toLayer: 'L4' },
      ],
    });
    expect(islandsOf(overlapping, 'SB')).toBe(1);
  });

  it('unknown-span VIA pad at same XY never unions with known via', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'UV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const geom = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'UV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
        { layerName: '', net: 'UV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'MYSTERY_DRILL', toLayer: 'OTHER_THING' },
        { layerName: '', net: 'UV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'MYSTERY_DRILL', toLayer: 'OTHER_THING' },
      ],
    });
    // L1+L2 island, L3, L4, and two isolated unknown anchors.
    expect(islandsOf(geom, 'UV')).toBe(5);
  });

  it('non-VIA pad with empty layerName does not bridge layers', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'NV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'NV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      pads: [
        { layerName: '', net: 'NV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
        { layerName: '', net: 'NV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
      ],
    });
    expect(islandsOf(geom, 'NV')).toBe(4); // L1, L4, two isolated pads
  });

  it('segments sharing a quantized start anchor are both checked (dedupe by identity)', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'SH', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L1', net: 'SH', x1: 0.04, y1: 0, x2: 0.04, y2: 10, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L1', net: 'SH', x1: -5, y1: 5, x2: 5, y2: 5, widthMm: 0.2, lengthMm: 10 },
      ],
    });
    expect(islandsOf(geom, 'SH')).toBe(1);
  });

  it('oversized traces wider than grid cap still connect exactly', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'HUGE', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 40, lengthMm: 10 },
        { layerName: 'L1', net: 'HUGE', x1: 0, y1: 39, x2: 10, y2: 39, widthMm: 40, lengthMm: 10 },
      ],
    });
    expect(islandsOf(geom, 'HUGE')).toBe(1);
  });

  it('rect-rect oriented distance: parallel long pads separate, end-touching connect', () => {
    const separate = mkGeom({
      pads: [
        { layerName: 'L1', net: 'RR', x: 5, y: 5, widthMm: 10, heightMm: 0.4, diameterMm: 10, rotationDeg: 0 },
        { layerName: 'L1', net: 'RR', x: 5, y: 7, widthMm: 10, heightMm: 0.4, diameterMm: 10, rotationDeg: 0 },
      ],
    });
    expect(islandsOf(separate, 'RR')).toBe(2);
    const touching = mkGeom({
      pads: [
        { layerName: 'L1', net: 'RR', x: 5, y: 5, widthMm: 10, heightMm: 0.4, diameterMm: 10, rotationDeg: 0 },
        { layerName: 'L1', net: 'RR', x: 10.2, y: 5, widthMm: 10, heightMm: 0.4, diameterMm: 10, rotationDeg: 90 },
      ],
    });
    expect(islandsOf(touching, 'RR')).toBe(1);
  });

  it('polygons crossing only inside an anti-pad cutout do not union', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'PX', points: [{ x: 4, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 10 }, { x: 4, y: 10 }] },
        { layerName: 'L1', net: 'PX', points: [{ x: 0, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 6 }, { x: 0, y: 6 }] },
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 3.5, y: 3.5 }, { x: 6.5, y: 3.5 }, { x: 6.5, y: 6.5 }, { x: 3.5, y: 6.5 }] },
      ],
    });
    expect(islandsOf(geom, 'PX')).toBe(2);
  });

  it('arc geometry: pad on arc bulge connects, pad on chord center does not', () => {
    const arcTrace = { layerName: 'L1', net: 'ARCX', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 15.7, isArc: true, centerX: 5, centerY: 0, clockwise: true };
    const onArc = mkGeom({
      traces: [arcTrace],
      pads: [{ layerName: 'L1', net: 'ARCX', x: 5, y: 5, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 }],
    });
    expect(islandsOf(onArc, 'ARCX')).toBe(1);
    const onChord = mkGeom({
      traces: [arcTrace],
      pads: [{ layerName: 'L1', net: 'ARCX', x: 5, y: 0, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 }],
    });
    expect(islandsOf(onChord, 'ARCX')).toBe(2);
  });

  it('dense geometry perf: 2000 traces + 200 polygons within budget', () => {
    const traces = Array.from({ length: 2000 }, (_, i) => ({
      layerName: 'L1', net: 'DENSE', x1: 0, y1: i * 0.5, x2: 100, y2: i * 0.5, widthMm: 0.2, lengthMm: 100,
    }));
    const polygons = Array.from({ length: 200 }, (_, i) => ({
      layerName: 'L1', net: 'DENSE',
      points: [
        { x: i * 2, y: -10 }, { x: i * 2 + 1, y: -10 },
        { x: i * 2 + 1, y: -9 }, { x: i * 2, y: -9 },
      ],
    }));
    const t0 = Date.now();
    const islands = islandsOf(mkGeom({ traces, polygons }), 'DENSE');
    const elapsed = Date.now() - t0;
    expect(islands).toBe(2200);
    expect(elapsed).toBeLessThan(5000);
  });


  it('trace crossing same-net pour mid-segment unions (interior attach)', () => {
    const geom = mkGeom({
      polygons: [{ layerName: 'L1', net: 'POUR', points: [{x:4,y:4},{x:6,y:4},{x:6,y:6},{x:4,y:6}] }],
      traces: [{ layerName: 'L1', net: 'POUR', x1: 0, y1: 5, x2: 10, y2: 5, widthMm: 0.2, lengthMm: 10 }],
    });
    expect(islandsOf(geom, 'POUR')).toBe(1);
  });

  it('blind via then pad on far span layer connects regardless of order', () => {
    const via = { layerName: 'top_pads_2', net: 'BV', x: 5, y: 5, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, padUsage: 'VIA', fromLayer: 'L2', toLayer: 'L3' };
    const pad = { layerName: 'L3', net: 'BV', x: 5, y: 5, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5 };
    expect(islandsOf(mkGeom({ pads: [via, pad] }), 'BV')).toBe(1);
    expect(islandsOf(mkGeom({ pads: [pad, via] }), 'BV')).toBe(1);
  });

  it('pad wholly inside union of two adjacent anti-pads stays isolated', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'AP', points: [{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:0,y:20}] },
        { layerName: 'L1', net: '', isHole: true, points: [{x:8,y:8},{x:10,y:8},{x:10,y:12},{x:8,y:12}] },
        { layerName: 'L1', net: '', isHole: true, points: [{x:10,y:8},{x:12,y:8},{x:12,y:12},{x:10,y:12}] },
      ],
      pads: [{ layerName: 'L1', net: 'AP', x: 10, y: 10, widthMm: 1, heightMm: 1, diameterMm: 1 }],
    });
    expect(islandsOf(geom, 'AP')).toBe(2);
  });

  it('In1.Cu is second copper layer; single-ended span attaches known layer', () => {
    expect(resolveSpanLayers('In1.Cu', 'In2.Cu', ['TOP', 'L2', 'L3', 'BOT']).layers).toEqual(['L2', 'L3']);
    expect(resolveSpanLayers('L2', undefined, ['L1', 'L2', 'L3', 'L4']).layers).toEqual(['L2']);
    expect(resolveSpanLayers('L1', 'MYSTERY', ['L1', 'L2', 'L3', 'L4']).layers).toEqual(['L1']);
    expect(resolveSpanLayers('d_1_4', 'L2', ['L1', 'L2', 'L3', 'L4', 'L5']).layers).toEqual(['L1', 'L2', 'L3', 'L4']);
  });

  it('span kind distinguishes exporter fragments from declared partial spans', () => {
    const stack = ['L1', 'L2', 'L3', 'L4'];
    const fragment = resolveSpanLayers(undefined, undefined, stack, 'L2');
    expect(fragment).toMatchObject({ status: 'pad-layer', kind: 'fragment', layers: ['L2'] });
    expect(resolveSpanLayers('L1', 'MYSTERY', stack)).toMatchObject({ status: 'partial-span', kind: 'partial', layers: ['L1'] });
    expect(resolveSpanLayers('MYSTERY', 'L4', stack)).toMatchObject({ status: 'partial-span', kind: 'partial', layers: ['L4'] });
    expect(resolveSpanLayers('L1', undefined, stack)).toMatchObject({ status: 'partial-span', kind: 'partial', layers: ['L1'] });
    expect(resolveSpanLayers(undefined, 'L4', stack)).toMatchObject({ status: 'partial-span', kind: 'partial', layers: ['L4'] });
    // Declared but unresolvable endpoint + known pad layer is still partial.
    expect(resolveSpanLayers('MYSTERY', undefined, stack, 'L2')).toMatchObject({ status: 'partial-span', kind: 'partial', layers: ['L2'] });
    expect(resolveSpanLayers('L1', 'L2', stack)).toMatchObject({ status: 'explicit', kind: 'full' });
    expect(resolveSpanLayers(undefined, undefined, stack)).toMatchObject({ status: 'assumed-through', kind: 'assumed' });
    expect(resolveSpanLayers('MYSTERY', 'OTHER', stack)).toMatchObject({ status: 'unknown', kind: 'unknown' });
    expect(resolveSpanLayers('L1', 'MYSTERY', stack).reason).toContain('partial span');
  });

  it('stacked partial vias L1->? and ?->L4 at same XY do not union', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'PS', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const geom = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'PS', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'MYSTERY' },
        { layerName: '', net: 'PS', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'MYSTERY', toLayer: 'L4' },
      ],
    });
    expect(islandsOf(geom, 'PS')).toBe(4); // L1+via, L2, L3, L4+via
    const g = buildConnectivity({ nets: [], pins: [], bomRows: [], ipcGeometry: geom });
    expect(g.checks.some((c) => c.id === 'check/partial-via-span')).toBe(true);
  });

  it('explicit L1-L2 via plus partial L4 via at same XY do not union; overlapping partial does', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'EP', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const disjoint = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'EP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
        { layerName: '', net: 'EP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', toLayer: 'L4' },
      ],
    });
    expect(islandsOf(disjoint, 'EP')).toBe(3); // L1+L2, L3, L4+partial
    const overlapping = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'EP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L2' },
        { layerName: '', net: 'EP', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L2', toLayer: 'MYSTERY' },
      ],
    });
    expect(islandsOf(overlapping, 'EP')).toBe(3); // L1+L2+partial, L3, L4
  });

  it('single-ended partial vias at same XY do not union; fragment pads still do', () => {
    const traces = ['L1', 'L4'].map((layerName) => ({
      layerName, net: 'SE', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    const partials = mkGeom({
      traces,
      pads: [
        { layerName: '', net: 'SE', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1' },
        { layerName: '', net: 'SE', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', toLayer: 'L4' },
      ],
    });
    expect(islandsOf(partials, 'SE')).toBe(2);
    const fragments = mkGeom({
      traces,
      pads: [
        { layerName: 'L1', net: 'SE', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
        { layerName: 'L4', net: 'SE', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
      ],
    });
    expect(islandsOf(fragments, 'SE')).toBe(1);
  });

  it('VIA fragment group bridges exactly its fragment layers, not assumed-through', () => {
    const traces = ['L1', 'L2', 'L3', 'L4'].map((layerName) => ({
      layerName, net: 'FG', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10,
    }));
    // Fragments only on L1+L2 (identical shape, deduped into one bridge):
    // L3/L4 traces must stay separate -- grouping must not widen the span.
    const partial = mkGeom({
      traces,
      pads: [
        { layerName: 'L1', net: 'FG', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
        { layerName: 'L2', net: 'FG', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
      ],
    });
    expect(islandsOf(partial, 'FG')).toBe(3); // L1+L2, L3, L4
    // Fragments on all layers (one differing shape => separate group, still
    // fragment-unioned) bridge everything into one island.
    const full = mkGeom({
      traces,
      pads: [
        { layerName: 'L1', net: 'FG', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
        { layerName: 'L2', net: 'FG', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
        { layerName: 'L3', net: 'FG', x: 5, y: 0, widthMm: 0.8, heightMm: 0.8, diameterMm: 0.8, padUsage: 'VIA' },
        { layerName: 'L4', net: 'FG', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA' },
      ],
    });
    expect(islandsOf(full, 'FG')).toBe(1);
  });

  it('per-pad radius tiers: oversized pad and wide trace remain reachable, small pads stay local', () => {
    // Oversized pad (r=6, above top tier) endpoint must be found by a small
    // pad 5.5mm away; a small pad 7mm away must not connect.
    const big = mkGeom({
      pads: [
        { layerName: 'L1', net: 'RP', x: 0, y: 0, widthMm: 12, heightMm: 12, diameterMm: 12 },
        { layerName: 'L1', net: 'RP', x: 5.5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
        { layerName: 'L1', net: 'RP', x: -7, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
      ],
    });
    expect(islandsOf(big, 'RP')).toBe(2);
    // Wide trace (halfW=3) mid-segment must be found by a small pad near its
    // edge, even though other traces on the net are narrow.
    const wide = mkGeom({
      traces: [
        { layerName: 'L1', net: 'RP', x1: 0, y1: 0, x2: 20, y2: 0, widthMm: 6, lengthMm: 20 },
        { layerName: 'L1', net: 'RP', x1: 0, y1: 30, x2: 20, y2: 30, widthMm: 0.2, lengthMm: 20 },
      ],
      pads: [
        { layerName: 'L1', net: 'RP', x: 10, y: 3.2, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
        { layerName: 'L1', net: 'RP', x: 10, y: 10, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
      ],
    });
    expect(islandsOf(wide, 'RP')).toBe(3); // wide trace+pad, narrow trace, lone pad
  });

  it('partial via endpoint is not reachable from a conductor layer outside its known span', () => {
    const geom = mkGeom({
      traces: [
        { layerName: 'L1', net: 'PV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
        { layerName: 'L4', net: 'PV', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10 },
      ],
      pads: [
        // Pad sits on L4 but declared span only resolves to L1.
        { layerName: 'L4', net: 'PV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'MYSTERY' },
        { layerName: 'L4', net: 'PV', x: 5, y: 0, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 },
      ],
    });
    expect(islandsOf(geom, 'PV')).toBe(2); // L1+via, L4 trace+pad
  });

  it('partial via with opposite-side pad alias does not leak to L4, either order', () => {
    const layerSides = { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM', bot_pads: 'BOTTOM', top_pads: 'TOP' };
    const via = { layerName: 'bot_pads', net: 'PA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'MYSTERY' };
    const padL1 = { layerName: 'L1', net: 'PA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    const padL4 = { layerName: 'L4', net: 'PA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    // Via known span is L1 only: L1 pad joins it, L4 pad stays separate
    // regardless of whether the via (and its bot_pads alias) comes first.
    expect(islandsOf(mkGeom({ layerSides, pads: [via, padL1, padL4] }), 'PA')).toBe(2);
    expect(islandsOf(mkGeom({ layerSides, pads: [padL4, padL1, via] }), 'PA')).toBe(2);
    expect(islandsOf(mkGeom({ layerSides, pads: [padL4, via, padL1] }), 'PA')).toBe(2);
  });

  it('explicit blind via with opposite-side pad alias does not leak, either order', () => {
    const layerSides = { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM', bot_pads: 'BOTTOM' };
    const via = { layerName: 'bot_pads', net: 'BL', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L1', toLayer: 'L2' };
    const padL2 = { layerName: 'L2', net: 'BL', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    const padL4 = { layerName: 'L4', net: 'BL', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    expect(islandsOf(mkGeom({ layerSides, pads: [via, padL2, padL4] }), 'BL')).toBe(2);
    expect(islandsOf(mkGeom({ layerSides, pads: [padL4, padL2, via] }), 'BL')).toBe(2);
  });

  it('indexed pad alias matches by index, not side (top_pads_2 / bot_pads_3)', () => {
    const layerSides = { L1: 'TOP', L2: 'INTERNAL', L3: 'INTERNAL', L4: 'BOTTOM', top_pads_2: 'TOP', bot_pads_3: 'BOTTOM' };
    // top_pads_2 is L2: blind L2-L3 via joins L3 pad, never the L1 (TOP) pad.
    const viaTop = { layerName: 'top_pads_2', net: 'IA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L2', toLayer: 'L3' };
    const padL1 = { layerName: 'L1', net: 'IA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    const padL3 = { layerName: 'L3', net: 'IA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    expect(islandsOf(mkGeom({ layerSides, pads: [viaTop, padL1, padL3] }), 'IA')).toBe(2);
    expect(islandsOf(mkGeom({ layerSides, pads: [padL1, padL3, viaTop] }), 'IA')).toBe(2);
    // A pad on the alias layer itself still connects to the via, either order.
    const padAlias = { layerName: 'top_pads_2', net: 'IA', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    expect(islandsOf(mkGeom({ layerSides, pads: [viaTop, padAlias] }), 'IA')).toBe(1);
    expect(islandsOf(mkGeom({ layerSides, pads: [padAlias, viaTop] }), 'IA')).toBe(1);
    // bot_pads_3 is L3 (inside span, alias registered): L4 (BOTTOM) pad must
    // not match it by side, either order.
    const viaBot = { layerName: 'bot_pads_3', net: 'IB', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6, padUsage: 'VIA', fromLayer: 'L2', toLayer: 'L3' };
    const padL3b = { layerName: 'L3', net: 'IB', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    const padL4 = { layerName: 'L4', net: 'IB', x: 5, y: 5, widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6 };
    expect(islandsOf(mkGeom({ layerSides, pads: [viaBot, padL3b, padL4] }), 'IB')).toBe(2);
    expect(islandsOf(mkGeom({ layerSides, pads: [padL4, padL3b, viaBot] }), 'IB')).toBe(2);
  });

  it('square pad inside anti-pad does not escape via circumradius (2 islands)', () => {
    const geom = mkGeom({
      polygons: [
        { layerName: 'L1', net: 'SQ', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }] },
        // Cutout half-width 1.2: square half-width 1.0 is wholly inside,
        // circumradius 1.414 would falsely escape into solid copper.
        { layerName: 'L1', net: '', isHole: true, points: [{ x: 8.8, y: 8.8 }, { x: 11.2, y: 8.8 }, { x: 11.2, y: 11.2 }, { x: 8.8, y: 11.2 }] },
      ],
      // diameterMm 0 with w == h encodes a square (not round) pad.
      pads: [{ layerName: 'L1', net: 'SQ', x: 10, y: 10, widthMm: 2, heightMm: 2, diameterMm: 0 }],
    });
    expect(islandsOf(geom, 'SQ')).toBe(2);
  });

  it('square pad near trace does not falsely connect via circumradius; corner contact does', () => {
    const nearMiss = mkGeom({
      traces: [{ layerName: 'L1', net: 'SQ', x1: 6.25, y1: 4, x2: 6.25, y2: 6, widthMm: 0.1, lengthMm: 2 }],
      pads: [{ layerName: 'L1', net: 'SQ', x: 5, y: 5, widthMm: 2, heightMm: 2, diameterMm: 0 }],
    });
    // Rect edge at x=6, trace edge at x=6.2: 0.2 gap. Center-to-trace 1.25
    // is inside circumradius 1.414, which used to false-connect.
    expect(islandsOf(nearMiss, 'SQ')).toBe(2);
    const cornerTouch = mkGeom({
      traces: [{ layerName: 'L1', net: 'SQ', x1: 6.04, y1: 6.04, x2: 7, y2: 7, widthMm: 0.1, lengthMm: 1.36 }],
      pads: [{ layerName: 'L1', net: 'SQ', x: 5, y: 5, widthMm: 2, heightMm: 2, diameterMm: 0 }],
    });
    // Trace endpoint is ~0.057 from rect corner (6,6): true rect contact,
    // beyond scalar contact radius 1.0 from center.
    expect(islandsOf(cornerTouch, 'SQ')).toBe(1);
  });

  it('rotated round pad stays round (no rect corner false contact)', () => {
    const nearMiss = mkGeom({
      traces: [{ layerName: 'L1', net: 'RD', x1: 6.25, y1: 4, x2: 6.25, y2: 6, widthMm: 0.1, lengthMm: 2 }],
      // diameter == width == height: round; rotation must not make it a
      // rotated square whose corner would reach x=6.414 and touch the trace.
      pads: [{ layerName: 'L1', net: 'RD', x: 5, y: 5, widthMm: 2, heightMm: 2, diameterMm: 2, rotationDeg: 45 }],
    });
    expect(islandsOf(nearMiss, 'RD')).toBe(2);
    const touching = mkGeom({
      traces: [{ layerName: 'L1', net: 'RD', x1: 6.04, y1: 4, x2: 6.04, y2: 6, widthMm: 0.1, lengthMm: 2 }],
      pads: [{ layerName: 'L1', net: 'RD', x: 5, y: 5, widthMm: 2, heightMm: 2, diameterMm: 2, rotationDeg: 45 }],
    });
    expect(islandsOf(touching, 'RD')).toBe(1);
  });

  it('rect pad corner true contact via oriented rect (trace and polygon)', () => {
    const traceTouch = mkGeom({
      traces: [{ layerName: 'L1', net: 'RC', x1: 7.04, y1: 4, x2: 7.04, y2: 6, widthMm: 0.1, lengthMm: 2 }],
      // Rect x=[3..7], y=[4.8..5.2]; scalar contact min(w,h)/2 = 0.2 from
      // center would miss, rect distance 0.04 connects.
      pads: [{ layerName: 'L1', net: 'RC', x: 5, y: 5, widthMm: 4, heightMm: 0.4, diameterMm: 4, rotationDeg: 0 }],
    });
    expect(islandsOf(traceTouch, 'RC')).toBe(1);
    const polyTouch = mkGeom({
      // Polygon edge 0.01 from rect edge x=7 (within contact eps), but
      // 2.01 from pad center: only search-radius bbox + rect distance find it.
      polygons: [{ layerName: 'L1', net: 'RC', points: [{ x: 7.01, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 6 }, { x: 7.01, y: 6 }] }],
      pads: [{ layerName: 'L1', net: 'RC', x: 5, y: 5, widthMm: 4, heightMm: 0.4, diameterMm: 4, rotationDeg: 0 }],
    });
    expect(islandsOf(polyTouch, 'RC')).toBe(1);
    const polyNearMiss = mkGeom({
      polygons: [{ layerName: 'L1', net: 'RC', points: [{ x: 7.25, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 6 }, { x: 7.25, y: 6 }] }],
      pads: [{ layerName: 'L1', net: 'RC', x: 5, y: 5, widthMm: 4, heightMm: 0.4, diameterMm: 4, rotationDeg: 0 }],
    });
    expect(islandsOf(polyNearMiss, 'RC')).toBe(2);
  });
});

describe('P1-10 connectivity Step filtering (token + legacy paths)', () => {
  const xml = `<IPC-2581>
  <Content><StepRef name="panel"/></Content>
  <CadData>
    <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
    <Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>
    <Package name="QFN"><Pin number="1" name="GND"/></Package>
    <Step name="board" type="BOARD">
      <Component refDes="U1" part="MCU" packageRef="QFN" layerRef="TOP"/>
      <LogicalNet name="N1"><PinRef componentRef="U1" pin="1"/></LogicalNet>
      <LayerFeature layerRef="TOP"><Set net="N1"/></LayerFeature>
      <PadStack net="N1"><Hole name="V1" platingStatus="VIA"/></PadStack>
    </Step>
    <Step name="coupon" type="BOARD">
      <Component refDes="R9" part="R" packageRef="QFN" layerRef="TOP"/>
      <LogicalNet name="COUPON_NET"><PinRef componentRef="R9" pin="1"/></LogicalNet>
      <LayerFeature layerRef="BOT"><Set net="COUPON_NET"/></LayerFeature>
      <PadStack net="COUPON_NET"><Hole name="V9" platingStatus="VIA"/></PadStack>
    </Step>
    <Step name="panel" type="PANEL">
      <Component refDes="U9" part="FID" packageRef="QFN" layerRef="TOP"/>
      <LogicalNet name="NP"><PinRef componentRef="U9" pin="1"/></LogicalNet>
      <StepRepeat stepRef="board" x="0" y="0" nx="2" ny="1" dx="20" dy="0"/>
    </Step>
  </CadData>
</IPC-2581>`;

  const check = (parsed: ReturnType<typeof parseIpcConnectivityXml>) => {
    expect([...parsed.netPinRefs.keys()].sort()).toEqual(['N1', 'NP']);
    expect(parsed.allPinRefs.map((r) => r.componentRef).sort()).toEqual(['U1', 'U9']);
    expect(parsed.components.map((c) => c.refDes)).toEqual(['U1', 'U9']);
    expect(parsed.viaCountByNet.get('N1')).toBe(1);
    expect(parsed.viaCountByNet.has('COUPON_NET')).toBe(false);
    expect(parsed.layersByNet.get('N1')).toContain('TOP');
    expect(parsed.layersByNet.has('COUPON_NET')).toBe(false);
    // Packages and layers are global, not Step-scoped.
    expect(parsed.packages.map((p) => p.name)).toEqual(['QFN']);
    expect(parsed.layers.map((l) => l.name)).toEqual(['TOP', 'BOT']);
  };

  it('token-stream path keeps selected + StepRepeat-referenced Steps only', () => {
    check(parseIpcConnectivityXml(xml));
    check(parseIpcConnectivityXml(xml, createXmlTokenStream(xml)));
  });

  it('legacy regex path (padded past stream cap) filters identically', () => {
    const need = CONNECTIVITY_RAW_STREAM_MAX_CHARS + 10 - xml.length;
    const padded = xml.replace('\n', `\n<!--${'x'.repeat(Math.max(0, need))}-->\n`);
    expect(padded.length).toBeGreaterThan(CONNECTIVITY_RAW_STREAM_MAX_CHARS);
    check(parseIpcConnectivityXml(padded));
  });
});
