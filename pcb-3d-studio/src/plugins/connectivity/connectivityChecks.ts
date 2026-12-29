/**
 * Physical/logical connectivity integrity checks (extracted from connectivity.ts).
 * Pure TypeScript, zero DOM/Three/worker dependencies.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type {
  CheckSeverity,
  ConnectivityGraph,
  ConnectivityInput,
  IntegrityCheck,
} from './connectivity';
import type { XmlConnectivity } from './connectivityXml';

function segSegDistance(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): number {
  const ptSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
    const vx = x2 - x1; const vy = y2 - y1;
    const len2 = vx * vx + vy * vy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
    return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
  };
  // Crossing test
  const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const o1 = orient(ax, ay, bx, by, cx, cy); const o2 = orient(ax, ay, bx, by, dx, dy);
  const o3 = orient(cx, cy, dx, dy, ax, ay); const o4 = orient(cx, cy, dx, dy, bx, by);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o3 !== 0) return 0;
  return Math.min(
    ptSeg(ax, ay, cx, cy, dx, dy), ptSeg(bx, by, cx, cy, dx, dy),
    ptSeg(cx, cy, ax, ay, bx, by), ptSeg(dx, dy, ax, ay, bx, by),
  );
}

/** Same-layer copper of different nets closer than the sum of half-widths. */
export function findShortCandidates(
  geom: IpcBoardGeometry, limit = 100,
): Array<{ netA: string; netB: string; layer: string; gapMm: number; x: number; y: number }> {
  const cell = 2; // mm
  const buckets = new Map<string, number[]>();
  const traces = geom.traces.filter((t) => t.net);
  traces.forEach((t, i) => {
    const halfW = Math.max(0, t.widthMm / 2);
    const minX = Math.floor((Math.min(t.x1, t.x2) - halfW) / cell);
    const maxX = Math.floor((Math.max(t.x1, t.x2) + halfW) / cell);
    const minY = Math.floor((Math.min(t.y1, t.y2) - halfW) / cell);
    const maxY = Math.floor((Math.max(t.y1, t.y2) + halfW) / cell);
    if ((maxX - minX + 1) * (maxY - minY + 1) > 400) return; // pathological long segment: skip bucketing
    for (let gx = minX; gx <= maxX; gx++) for (let gy = minY; gy <= maxY; gy++) {
      const k = `${t.layerName}|${gx}:${gy}`;
      const list = buckets.get(k) ?? [];
      list.push(i);
      buckets.set(k, list);
    }
  });
  const seen = new Set<string>();
  const out: Array<{ netA: string; netB: string; layer: string; gapMm: number; x: number; y: number }> = [];
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length && out.length < limit; i++) {
      for (let j = i + 1; j < list.length && out.length < limit; j++) {
        const a = traces[list[i]]; const b = traces[list[j]];
        if (a.net === b.net) continue;
        const pairKey = list[i] < list[j] ? `${list[i]}:${list[j]}` : `${list[j]}:${list[i]}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        const d = segSegDistance(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2);
        const clearance = (a.widthMm + b.widthMm) / 2;
        if (d < clearance) {
          const [netA, netB] = [a.net, b.net].sort();
          out.push({
            netA, netB, layer: a.layerName, gapMm: d - clearance,
            x: (a.x1 + a.x2) / 2, y: (a.y1 + a.y2) / 2,
          });
        }
      }
    }
    if (out.length >= limit) break;
  }
  // Dedupe by net pair + layer, keep worst (most negative) gap.
  const byPair = new Map<string, (typeof out)[number]>();
  for (const c of out) {
    const k = `${c.netA}|${c.netB}|${c.layer}`;
    const prev = byPair.get(k);
    if (!prev || c.gapMm < prev.gapMm) byPair.set(k, c);
  }
  return [...byPair.values()].sort((a, b) => a.gapMm - b.gapMm);
}

/** Min distance from each signal net's copper to any ground copper (grid). */
export function groundReturnDistances(
  graph: ConnectivityGraph, geom: IpcBoardGeometry,
): Map<string, number> {
  const groundNames = new Set(
    graph.nets.filter((n) => n.netClass === 'ground').map((n) => n.name.toLowerCase()),
  );
  const cell = 5;
  const grid = new Map<string, Array<{ x: number; y: number }>>();
  const addPt = (x: number, y: number) => {
    const k = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
    const list = grid.get(k) ?? [];
    list.push({ x, y });
    grid.set(k, list);
  };
  for (const t of geom.traces) if (groundNames.has(t.net.toLowerCase())) { addPt(t.x1, t.y1); addPt(t.x2, t.y2); }
  for (const p of geom.pads) if (groundNames.has(p.net.toLowerCase())) addPt(p.x, p.y);
  const result = new Map<string, number>();
  if (grid.size === 0) return result;
  const nearest = (x: number, y: number): number => {
    let best = Infinity;
    const bx = Math.floor(x / cell); const by = Math.floor(y / cell);
    for (let ring = 0; ring <= 3 && best === Infinity; ring++) {
      for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        for (const pt of grid.get(`${bx + dx}:${by + dy}`) ?? []) {
          best = Math.min(best, Math.hypot(pt.x - x, pt.y - y));
        }
      }
    }
    return best;
  };
  const samples = new Map<string, Array<{ x: number; y: number }>>();
  for (const t of geom.traces) {
    if (!t.net || groundNames.has(t.net.toLowerCase())) continue;
    const list = samples.get(t.net) ?? [];
    if (list.length < 24) list.push({ x: (t.x1 + t.x2) / 2, y: (t.y1 + t.y2) / 2 });
    samples.set(t.net, list);
  }
  for (const [net, pts] of samples) {
    let worst = 0;
    for (const pt of pts) {
      const d = nearest(pt.x, pt.y);
      if (Number.isFinite(d)) worst = Math.max(worst, d);
    }
    if (worst > 0) result.set(net, worst);
  }
  return result;
}

export function computeIntegrityChecks(
  graph: ConnectivityGraph, input: ConnectivityInput, xml: XmlConnectivity | null,
): IntegrityCheck[] {
  const checks: IntegrityCheck[] = [];
  let seq = 0;
  const add = (c: Omit<IntegrityCheck, 'id'>) => checks.push({ ...c, id: `check/${++seq}` });
  const a = graph.analytics;

  for (const dup of a.pinsOnMultipleNets) {
    add({
      code: 'pin-multiple-nets', severity: 'error', confidence: 'proven',
      title: `Pin ${dup.key} appears on ${dup.netNames.length} nets`,
      detail: `Nets: ${dup.netNames.join(', ')}. A physical pin can only join one net; one of these records is wrong or a short exists.`,
      evidence: [{ kind: 'netlist', label: `${dup.key} -> ${dup.netNames.join(' / ')}`, confidence: 'proven' }],
    });
  }
  for (const dup of a.duplicatePinRefs) {
    if (dup.netNames.length > 1) continue;
    add({
      code: 'duplicate-pin-ref', severity: 'warning', confidence: 'proven',
      title: `Duplicate pin reference ${dup.key} (×${dup.count})`,
      detail: 'The same refdes.pin is declared more than once; fanout counts may be inflated.',
      evidence: [{ kind: 'netlist', label: `${dup.count} records for ${dup.key}`, confidence: 'proven' }],
    });
  }
  for (const netId of a.singlePinNetIds) {
    const net = graph.netById.get(netId)!;
    if (net.netClass === 'no-connect' || net.hasTestpoint) continue;
    add({
      code: 'single-pin-net', severity: 'warning', confidence: 'proven', netId, netName: net.name,
      title: `Single-pin net ${net.name}`,
      detail: `Only ${graph.pinById.get(net.pinIds[0])?.key ?? 'one pin'} is on this net — stub, missing PinRef, or intentional NC.`,
      evidence: [{ kind: 'netlist', label: 'fanout = 1', confidence: 'proven' }],
    });
  }
  if (a.unconnectedPinIds.length > 0) {
    const sample = a.unconnectedPinIds.slice(0, 8).map((id) => graph.pinById.get(id)?.key ?? id);
    add({
      code: 'unconnected-pins', severity: 'info', confidence: 'proven',
      title: `${a.unconnectedPinIds.length} pins with no net`,
      detail: `Examples: ${sample.join(', ')}${a.unconnectedPinIds.length > sample.length ? ', …' : ''}. Verify against datasheet NC pins.`,
      evidence: [{ kind: 'netlist', label: `${a.unconnectedPinIds.length} pins lack a net assignment`, confidence: 'proven' }],
    });
  }
  const anyViasParsed = graph.nets.some((n) => n.viaCount > 0);
  if (!anyViasParsed && graph.sources.geometry && graph.nets.some((n) => n.fanout >= 10)) {
    add({
      code: 'via-data-unparsed', severity: 'info', confidence: 'heuristic',
      title: 'No via-to-net assignments were parsed from this export',
      detail: 'Zero vias were attributed to any net, which almost certainly means this exporter\'s via/padstack structure was not recognized — not that the board has no vias. Per-rail via warnings are suppressed until via data parses.',
      evidence: [{ kind: 'geometry', label: 'viaCount = 0 for every net', confidence: 'heuristic' }],
    });
  }
  for (const net of graph.nets) {
    if (net.netClass !== 'no-connect' && net.fanout >= 2 && net.physicalIslands !== null && net.physicalIslands > 1) {
      add({
        code: 'open-candidate', severity: 'warning', confidence: 'likely', netId: net.id, netName: net.name,
        title: `Net ${net.name}: ${net.physicalIslands} physical copper islands`,
        detail: `Logically one net (${net.fanout} pins) but copper geometry forms ${net.physicalIslands} disconnected islands — possible open, or plane/pour copper missing from the export.`,
        evidence: [{ kind: 'geometry', label: `${net.segmentCount} segments, ${net.padCount} pads, ${net.viaCount} vias`, confidence: 'likely' }],
      });
    }
    if (anyViasParsed && (net.netClass === 'power' || net.netClass === 'ground') && net.fanout >= 10 && net.viaCount === 0 && graph.sources.geometry) {
      add({
        code: 'power-via-count', severity: 'warning', confidence: 'heuristic', netId: net.id, netName: net.name,
        title: `${net.name}: ${net.fanout} pins but no vias found`,
        detail: 'A rail this large normally stitches layers with vias; check the export includes padstacks or that the rail is single-layer by design.',
        evidence: [{ kind: 'geometry', label: `fanout ${net.fanout}, vias 0, pads ${net.padCount}`, confidence: 'heuristic' }],
      });
    }
    if (net.fanout >= 2 && graph.sources.geometry && net.segmentCount === 0 && net.padCount === 0
      && !['power', 'ground', 'no-connect'].includes(net.netClass)) {
      add({
        code: 'no-copper', severity: 'warning', confidence: 'likely', netId: net.id, netName: net.name,
        title: `Net ${net.name} has no routed copper`,
        detail: `${net.fanout} pins logically connected but no traces or pads in geometry — unrouted, or geometry export is incomplete.`,
        evidence: [{ kind: 'geometry', label: '0 segments, 0 pads', confidence: 'likely' }],
      });
    }
  }
  if (input.ipcGeometry) {
    for (const s of findShortCandidates(input.ipcGeometry)) {
      add({
        code: 'short-candidate', severity: 'error', confidence: 'heuristic',
        title: `Possible short: ${s.netA} ↔ ${s.netB} on ${s.layer}`,
        detail: `Copper edges overlap by ${Math.abs(s.gapMm).toFixed(3)} mm near (${s.x.toFixed(2)}, ${s.y.toFixed(2)}) mm. Heuristic: pours/planes and arc approximation can false-positive; verify in CAD.`,
        evidence: [{ kind: 'geometry', label: `edge gap ${s.gapMm.toFixed(3)} mm on ${s.layer}`, confidence: 'heuristic' }],
      });
    }
    const distances = groundReturnDistances(graph, input.ipcGeometry);
    for (const [netName, worst] of distances) {
      if (worst <= 10) continue;
      const net = graph.nets.find((n) => n.name === netName);
      if (!net || net.netClass === 'power') continue;
      add({
        code: 'ground-return', severity: 'info', confidence: 'heuristic', netId: net.id, netName,
        title: `${netName}: ground return up to ${worst.toFixed(1)} mm away`,
        detail: 'Sampled trace midpoints are far from any ground copper; check return path / reference plane continuity.',
        evidence: [{ kind: 'geometry', label: `worst sampled distance ${worst.toFixed(1)} mm`, confidence: 'heuristic' }],
      });
    }
  }
  if (xml) {
    const knownRefs = new Set(graph.components.map((c) => c.refDes));
    const bomRefs = new Set(input.bomRows.map((r) => r.refDes));
    const missing = new Map<string, number>();
    for (const ref of xml.allPinRefs) {
      if (!bomRefs.has(ref.componentRef) && input.bomRows.length > 0) {
        missing.set(ref.componentRef, (missing.get(ref.componentRef) ?? 0) + 1);
      }
    }
    for (const [refDes, count] of missing) {
      add({
        code: 'missing-pinref-component', severity: 'warning', confidence: 'proven',
        title: `PinRefs reference ${refDes}, absent from BOM`,
        detail: `${count} PinRef(s) point at a component with no BOM row — variant/DNP part or stale netlist.`,
        evidence: [{ kind: 'xml', label: `${count} PinRefs for ${refDes}`, confidence: 'proven' }],
      });
    }
    void knownRefs;
    // Pin numbers not present in the component's package definition.
    const pkgByName = new Map(xml.packages.map((p) => [p.name, p]));
    const compPkg = new Map(xml.components.map((c) => [c.refDes, c.packageRef]));
    const badPins = new Map<string, string[]>();
    for (const ref of xml.allPinRefs) {
      const pkg = pkgByName.get(compPkg.get(ref.componentRef) ?? '');
      if (!pkg || pkg.pins.length === 0 || !ref.pin) continue;
      const known = pkg.pins.some((p) => p.number === ref.pin || p.name === ref.pin);
      if (!known) {
        const list = badPins.get(ref.componentRef) ?? [];
        if (!list.includes(ref.pin)) list.push(ref.pin);
        badPins.set(ref.componentRef, list);
      }
    }
    for (const [refDes, bad] of badPins) {
      add({
        code: 'pinref-unknown-pin', severity: 'warning', confidence: 'likely',
        title: `${refDes}: PinRef pin(s) ${bad.join(', ')} not in package`,
        detail: `Package ${compPkg.get(refDes)} defines no such pin number/name — ordinal-vs-name addressing or wrong package.`,
        evidence: [{ kind: 'xml', label: `unknown pins ${bad.join(', ')}`, confidence: 'likely' }],
      });
    }
  }
  for (const bus of a.buses) {
    if (bus.missingIndices.length > 0) {
      add({
        code: 'bus-gap', severity: 'info', confidence: 'heuristic',
        title: `Bus ${bus.name} missing index ${bus.missingIndices.join(', ')}`,
        detail: `Members ${bus.indices.join(', ')} present; gaps may be intentional or a renamed net.`,
        evidence: [{ kind: 'naming', label: `${bus.netIds.length} bus members`, confidence: 'heuristic' }],
      });
    }
  }
  const sevRank: Record<CheckSeverity, number> = { error: 0, warning: 1, info: 2 };
  return checks.sort((x, y) => sevRank[x.severity] - sevRank[y.severity] || x.title.localeCompare(y.title));
}
