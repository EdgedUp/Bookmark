import fs from 'node:fs';
import path from 'node:path';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { DRC_PRESETS, runDrcChecks, type DrcViolation } from '../plugins/drc/drcEngine';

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

export function sortViolationsCanonical(violations: readonly DrcViolation[]): DrcViolation[] {
  return [...violations]
    .map(({ id: _id, ...rest }) => rest)
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    .map((v, idx) => ({ id: `golden-${idx + 1}`, ...v }));
}

export function runCapture() {
  const studioRoot = path.resolve(__dirname, '../..');
  const out: Record<string, {
    errorCount: number;
    warningCount: number;
    truncated: boolean;
    violationsJson: string;
  }> = {};
  const timings: Record<string, number[]> = {};

  for (const fx of DRC_GOLDEN_FIXTURES) {
    const xml = fs.readFileSync(path.join(studioRoot, fx.relPath), 'utf8');
    const geom = parseIpc2581Geometry(xml);
    const { bomRows, nets, pins } = deriveInputsFromGeometry(geom);
    const runs = fx.id === 'testcase10' ? 3 : 1;
    timings[fx.id] = [];
    let report = null;
    for (let r = 0; r < runs; r++) {
      const t0 = performance.now();
      report = runDrcChecks(geom, bomRows, nets, pins, DRC_PRESETS.standard.config);
      timings[fx.id].push(Number((performance.now() - t0).toFixed(2)));
    }
    const sorted = sortViolationsCanonical(report!.violations);
    out[fx.id] = {
      errorCount: report!.errorCount,
      warningCount: report!.warningCount,
      truncated: report!.truncated,
      violationsJson: JSON.stringify(sorted),
    };
  }
  fs.writeFileSync(
    path.join(__dirname, 'fixtures/drc-golden-snapshots.json'),
    JSON.stringify(out, null, 2) + '\n',
  );
  console.log('BASELINE TIMINGS (ms):', JSON.stringify(timings));
  for (const [id, data] of Object.entries(out)) {
    console.log(id, 'err=', data.errorCount, 'warn=', data.warningCount, 'truncated=', data.truncated, 'bytes=', data.violationsJson.length);
  }
}
