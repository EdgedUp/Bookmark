import fs from 'node:fs';
import path from 'node:path';
import { parseIpc2581Geometry, type IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { DRC_PRESETS, runDrcChecks } from '../plugins/drc/drcEngine';

export interface GoldenFixtureSpec {
  id: string;
  relPath: string;
}

export const DRC_GOLDEN_FIXTURES: GoldenFixtureSpec[] = [
  { id: 'minimal-2layer', relPath: 'public/samples/hand-written/minimal-2layer/minimal-2layer.xml' },
  { id: 'user-models', relPath: 'public/samples/hand-written/user-models/user-models.xml' },
  { id: 'ldo-pcb', relPath: 'public/samples/altium-ldo-pcb/LDO-PCB.cvg' },
  { id: 'blind-buried-vias', relPath: 'public/samples/kicad-blind-buried-vias/blind-buried-vias.xml' },
  { id: 'miao', relPath: 'public/samples/kicad-miao/miao.xml' },
  { id: 'testcase10', relPath: 'public/samples/testcase10-RevC-Full.xml' },
];

export function deriveInputsFromGeometry(geom: ReturnType<typeof parseIpc2581Geometry>) {
  const bomRows: BomRow[] = geom.components.map((c) => ({
    id: `cmp/${c.refDes}`,
    refDes: c.refDes,
    partNumber: c.part || '',
    packageName: c.packageRef || '',
    side: c.side,
    mount: c.mountType || 'SMT',
    populate: 'YES',
    pinCount: 0,
    nets: [],
    attributes: {},
    extras: {},
    matchedExternal: false,
  }));
  const netNames = new Set<string>();
  for (const t of geom.traces) if (t.net) netNames.add(t.net);
  for (const p of geom.pads) if (p.net) netNames.add(p.net);
  for (const h of geom.holes) if (h.net) netNames.add(h.net);
  for (const k of Object.keys(geom.netPins ?? {})) netNames.add(k);
  const nets: NetSummary[] = [...netNames].sort().map((name) => ({
    id: `net/${name}`,
    name,
    pinCount: (geom.netPins?.[name] ?? []).length,
  }));
  const pins: PinSummary[] = [];
  for (const [netName, refList] of Object.entries(geom.netPins ?? {})) {
    for (const entry of refList) {
      pins.push({
        id: `pin/${entry.componentRef}/${entry.pin}`,
        refDes: entry.componentRef,
        number: entry.pin,
        name: entry.pin,
        netId: `net/${netName}`,
        netName,
        componentId: `cmp/${entry.componentRef}`,
      });
    }
  }
  return { bomRows, nets, pins };
}

/**
 * Synthetic production-shaped fixture that triggers every DRC rule at least
 * once in stored violations, so golden coverage is not limited to whichever
 * rules the sample boards happen to trip. Geometry/BOM/nets/pins are explicit
 * (the XML fixtures below derive BOM/nets/pins from parsed geometry, an
 * approximation of the viewer's extractBoardData, which needs a live viewer).
 */
export function buildSyntheticAllRulesFixture(): {
  geom: IpcBoardGeometry;
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
} {
  const geom: IpcBoardGeometry = {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'GND'],
    layerSides: { TOP: 'TOP', GND: 'INTERNAL' },
    profileOutline: [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 40 },
      { x: 0, y: 40 },
    ],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 60, maxY: 40 },
    traces: [
      // trace-clearance pair (gap 0.05 mm)
      { layerName: 'TOP', net: 'A', x1: 5, y1: 5, x2: 15, y2: 5, widthMm: 0.2, lengthMm: 10, isArc: false },
      { layerName: 'TOP', net: 'B', x1: 5, y1: 5.25, x2: 15, y2: 5.25, widthMm: 0.2, lengthMm: 10, isArc: false },
      // edge-clearance + trace-width
      { layerName: 'TOP', net: 'EDGE', x1: 0.1, y1: 12, x2: 0.1, y2: 20, widthMm: 0.1, lengthMm: 8, isArc: false },
      // floating copper (unassigned, inside profile)
      { layerName: 'TOP', net: '', x1: 8, y1: 32, x2: 9, y2: 32, widthMm: 0.2, lengthMm: 1, isArc: false },
      // drill-clearance target trace
      { layerName: 'TOP', net: 'SIG1', x1: 25, y1: 5, x2: 40, y2: 5, widthMm: 0.2, lengthMm: 15, isArc: false },
    ],
    pads: [
      // thermal-relief: GND pad on GND plane choked by foreign drills
      { layerName: 'GND', net: 'GND', componentRef: 'C1', x: 50, y: 30, diameterMm: 0.8 },
    ],
    holes: [
      // annular-ring (ring 0.05 mm)
      { name: 'V1', net: 'A', x: 5, y: 5, diameterMm: 0.4, padDiameterMm: 0.5, platingStatus: 'VIA' },
      // drill-clearance NPTH near SIG1
      { name: 'NPTH1', net: '', x: 30, y: 5.4, diameterMm: 0.5, padDiameterMm: 0, platingStatus: 'NONPLATED' },
      // hole-clearance pair (wall gap 0.15 mm)
      { name: 'H1', net: 'A', x: 25, y: 20, diameterMm: 0.5, padDiameterMm: 0.8, platingStatus: 'VIA' },
      { name: 'H2', net: 'B', x: 25.65, y: 20, diameterMm: 0.5, padDiameterMm: 0.8, platingStatus: 'VIA' },
      // foreign drills choking C1 thermal relief
      { name: 'VF1', net: 'SIG1', x: 50.8, y: 30, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
      { name: 'VF2', net: 'SIG2', x: 49.2, y: 30, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
      { name: 'VF3', net: 'SIG3', x: 50, y: 30.8, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
    ],
    polygons: [
      {
        layerName: 'GND',
        net: 'GND',
        isHole: false,
        points: [
          { x: 42, y: 22 },
          { x: 58, y: 22 },
          { x: 58, y: 38 },
          { x: 42, y: 38 },
        ],
      },
    ],
    components: [
      // component-overlap pair
      { refDes: 'U1', part: 'A', packageRef: 'P', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10, y: 25, rotationDeg: 0 },
      { refDes: 'U2', part: 'B', packageRef: 'P', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 10.3, y: 25.2, rotationDeg: 0 },
      { refDes: 'C1', part: 'C', packageRef: 'P', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 1, x: 50, y: 30, rotationDeg: 0 },
    ],
    netPins: {},
  };
  const bomRows: BomRow[] = ['U1', 'U2', 'C1'].map((refDes) => ({
    id: `cmp/${refDes}`,
    refDes,
    partNumber: refDes,
    packageName: 'P',
    side: 'TOP',
    mount: 'SMT',
    populate: 'YES',
    pinCount: 2,
    nets: [],
    attributes: {},
    extras: {},
    matchedExternal: false,
  }));
  const nets: NetSummary[] = [
    { id: 'net/A', name: 'A', pinCount: 2 },
    { id: 'net/B', name: 'B', pinCount: 2 },
    { id: 'net/EDGE', name: 'EDGE', pinCount: 2 },
    { id: 'net/SIG1', name: 'SIG1', pinCount: 2 },
    { id: 'net/GND', name: 'GND', pinCount: 2 },
    // single-pin-net + unrouted-net
    { id: 'net/FLOAT', name: 'FLOAT', pinCount: 1 },
    { id: 'net/OPEN', name: 'OPEN', pinCount: 2 },
  ];
  const pins: PinSummary[] = [
    { id: 'pin/U1/1', refDes: 'U1', number: '1', name: '1', netId: 'net/FLOAT', netName: 'FLOAT', componentId: 'cmp/U1' },
    { id: 'pin/U1/2', refDes: 'U1', number: '2', name: '2', netId: 'net/OPEN', netName: 'OPEN', componentId: 'cmp/U1' },
    { id: 'pin/U2/1', refDes: 'U2', number: '1', name: '1', netId: 'net/OPEN', netName: 'OPEN', componentId: 'cmp/U2' },
  ];
  return { geom, bomRows, nets, pins };
}

export interface DrcGoldenEntry {
  errorCount: number;
  warningCount: number;
  truncated: boolean;
  /** Exact JSON.stringify(report.violations): stored order and IDs pinned. */
  violationsJson: string;
}

export interface DrcGoldenFile {
  schemaVersion: 2;
  generatedBy: string;
  fixtures: Record<string, DrcGoldenEntry>;
}

/**
 * Capture exact stored violations (order + IDs, no canonical sorting) for the
 * XML corpus plus the synthetic all-rules fixture. Regenerate with
 * `node scripts/capture-drc-golden.mjs` and review the diff before committing.
 */
export function captureDrcGolden(studioRoot: string): DrcGoldenFile {
  const fixtures: Record<string, DrcGoldenEntry> = {};
  const record = (id: string, report: ReturnType<typeof runDrcChecks>) => {
    fixtures[id] = {
      errorCount: report.errorCount,
      warningCount: report.warningCount,
      truncated: report.truncated,
      violationsJson: JSON.stringify(report.violations),
    };
  };
  for (const fx of DRC_GOLDEN_FIXTURES) {
    const xml = fs.readFileSync(path.join(studioRoot, fx.relPath), 'utf8');
    const geom = parseIpc2581Geometry(xml);
    const { bomRows, nets, pins } = deriveInputsFromGeometry(geom);
    record(fx.id, runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config));
  }
  const synth = buildSyntheticAllRulesFixture();
  record(
    'synthetic-all-rules',
    runDrcChecks(synth.geom, synth.bomRows, synth.nets, synth.pins, DRC_PRESETS.standard.config),
  );
  return { schemaVersion: 2, generatedBy: 'node scripts/capture-drc-golden.mjs', fixtures };
}

export function writeDrcGolden(studioRoot: string, outPath: string): DrcGoldenFile {
  const golden = captureDrcGolden(studioRoot);
  fs.writeFileSync(outPath, JSON.stringify(golden, null, 2) + '\n', 'utf8');
  for (const [id, data] of Object.entries(golden.fixtures)) {
    const rules = new Set(
      (JSON.parse(data.violationsJson) as Array<{ rule: string }>).map((v) => v.rule),
    );
    console.log(id, 'err=', data.errorCount, 'warn=', data.warningCount, 'truncated=', data.truncated, 'rules=', [...rules].sort().join(','));
  }
  return golden;
}

export function runCapture() {
  const studioRoot = path.resolve(__dirname, '../..');
  writeDrcGolden(studioRoot, path.join(__dirname, 'fixtures/drc-golden-snapshots.json'));
}
