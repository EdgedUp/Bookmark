import { escapeCsvCell } from '../../utils/activeBomHandoff';
import type { ConnectivityGraph } from './connectivity';

export interface ExportOptions { boardName?: string; redact?: boolean }

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function redactor(graph: ConnectivityGraph, redact: boolean) {
  const netMap = new Map<string, string>();
  const compMap = new Map<string, string>();
  if (redact) {
    [...graph.nets].sort((a, b) => a.name.localeCompare(b.name))
      .forEach((n, i) => netMap.set(n.name, `NET_${String(i + 1).padStart(4, '0')}`));
    [...graph.components].sort((a, b) => a.refDes.localeCompare(b.refDes))
      .forEach((c, i) => compMap.set(c.refDes, `COMP_${String(i + 1).padStart(4, '0')}`));
  }
  return {
    net: (name: string) => netMap.get(name) ?? name,
    ref: (refDes: string) => compMap.get(refDes) ?? refDes,
    part: (part: string) => (redact && part ? 'REDACTED' : part),
    board: (name: string) => (redact ? 'redacted-board' : name || 'pcb-board'),
  };
}

export function serializeConnectivityJson(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const payload = {
    version: 1,
    kind: 'connectivity',
    board: r.board(opts.boardName ?? ''),
    exportedAt: new Date().toISOString(),
    redacted: Boolean(opts.redact),
    sources: graph.sources,
    summary: {
      components: graph.analytics.componentCount,
      nets: graph.analytics.netCount,
      pins: graph.analytics.pinCount,
      islands: graph.analytics.islands.length,
      classCounts: graph.analytics.classCounts,
      testpointCoverageRatio: graph.analytics.testpointCoverage.ratio,
    },
    nets: graph.nets.map((n) => ({
      name: r.net(n.name), class: n.netClass, classes: n.classes, confidence: n.confidence,
      fanout: n.fanout, degree: n.degree, layers: n.layers, traceLengthMm: n.traceLengthMm,
      vias: n.viaCount, pads: n.padCount, physicalIslands: n.physicalIslands,
      ...(n.copperIslands
        ? {
          copperIslandsExported: n.copperIslands.length,
          copperIslandsTotal: n.copperIslandsTotal ?? n.physicalIslands,
          copperIslandsTruncated: n.copperIslandsTruncated ?? 0,
        }
        : {}),
      hasTestpoint: n.hasTestpoint, warnings: n.warnings,
      pins: n.pinIds.map((pid) => {
        const p = graph.pinById.get(pid);
        return p ? `${r.ref(p.refDes)}.${p.number}` : pid;
      }),
    })),
    components: graph.components.map((c) => ({
      refDes: r.ref(c.refDes), partNumber: r.part(c.partNumber),
      package: opts.redact ? 'REDACTED' : c.packageName, kind: c.kind,
      side: c.side, degree: c.degree, pinCount: c.pinIds.length,
    })),
    diffPairs: graph.analytics.diffPairs.map((p) => ({
      label: opts.redact ? 'REDACTED' : p.label,
      positive: r.net(graph.netById.get(p.positiveNetId)?.name ?? p.positiveNetId),
      negative: r.net(graph.netById.get(p.negativeNetId)?.name ?? p.negativeNetId),
      deltaLengthMm: p.deltaLengthMm, confidence: p.confidence,
    })),
    buses: graph.analytics.buses.map((b) => ({
      name: opts.redact ? 'REDACTED' : b.name, members: b.netIds.length, missingIndices: b.missingIndices,
    })),
    checks: graph.checks.map((c) => ({
      code: c.code, severity: c.severity, confidence: c.confidence,
      title: opts.redact ? c.code : c.title,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function serializeGraphJson(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const nodes = [
    ...graph.components.map((c) => ({ id: `comp:${opts.redact ? r.ref(c.refDes) : c.id}`, kind: 'component', label: r.ref(c.refDes), componentKind: c.kind, degree: c.degree })),
    ...graph.nets.map((n) => ({ id: `net:${opts.redact ? r.net(n.name) : n.id}`, kind: 'net', label: r.net(n.name), netClass: n.netClass, fanout: n.fanout })),
  ];
  const edges: Array<{ source: string; target: string; pin: string }> = [];
  for (const pin of graph.pins) {
    if (!pin.netId) continue;
    const comp = graph.componentById.get(pin.componentId);
    const net = graph.netById.get(pin.netId);
    if (!comp || !net) continue;
    edges.push({
      source: `comp:${opts.redact ? r.ref(comp.refDes) : comp.id}`,
      target: `net:${opts.redact ? r.net(net.name) : net.id}`,
      pin: pin.number,
    });
  }
  return JSON.stringify({ version: 1, board: r.board(opts.boardName ?? ''), redacted: Boolean(opts.redact), nodes, edges }, null, 2);
}

export function serializeNetlistCsv(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const lines = [['Net', 'Class', 'Fanout', 'Components', 'Layers', 'Trace Length (mm)', 'Vias', 'Testpoint', 'Pins'].map(escapeCsvCell).join(',')];
  for (const n of [...graph.nets].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push([
      r.net(n.name), n.netClass, n.fanout, n.degree, n.layers.join(' '),
      n.traceLengthMm.toFixed(3), n.viaCount, n.hasTestpoint ? 'YES' : 'NO',
      n.pinIds.map((pid) => { const p = graph.pinById.get(pid); return p ? `${r.ref(p.refDes)}.${p.number}` : pid; }).join(' '),
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function serializePinNetCsv(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const lines = [['RefDes', 'Pin', 'Pin Name', 'Net', 'Net Class', 'Component Kind', 'Part Number', 'Pad Layers'].map(escapeCsvCell).join(',')];
  const sorted = [...graph.pins].sort((a, b) => naturalCompare(a.key, b.key));
  for (const p of sorted) {
    const comp = graph.componentById.get(p.componentId);
    const net = p.netId ? graph.netById.get(p.netId) : null;
    lines.push([
      r.ref(p.refDes), p.number, opts.redact ? '' : p.name,
      p.netName ? r.net(p.netName) : '', net?.netClass ?? '',
      comp?.kind ?? '', r.part(comp?.partNumber ?? ''), p.padLayers.join(' '),
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function serializeConnectivityMarkdown(graph: ConnectivityGraph, opts: ExportOptions = {}): string {
  const r = redactor(graph, Boolean(opts.redact));
  const a = graph.analytics;
  const lines: string[] = [
    `# Connectivity report — ${r.board(opts.boardName ?? '')}`,
    '',
    `- Components: ${a.componentCount} · Nets: ${a.netCount} · Pins: ${a.pinCount} (${a.connectedPinCount} connected)`,
    `- Logical islands: ${a.islands.length} (main: ${a.islands[0]?.componentIds.length ?? 0} components)`,
    `- Testpoint coverage: ${(a.testpointCoverage.ratio * 100).toFixed(1)}% of signal nets`,
    `- Sources: ${Object.entries(graph.sources).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}`,
    '',
    '## Net classes',
    '',
    ...Object.entries(a.classCounts).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
      .map(([cls, count]) => `- ${cls}: ${count}`),
    '',
    '## Highest fanout nets',
    '',
    ...a.fanoutRanking.slice(0, 15).map(({ netId, fanout }) => {
      const n = graph.netById.get(netId)!;
      return `- ${r.net(n.name)} (${n.netClass}) — ${fanout} pins, ${n.degree} components, ${n.viaCount} vias, ${n.traceLengthMm.toFixed(1)} mm`;
    }),
    '',
    '## Differential pairs',
    '',
    ...(a.diffPairs.length
      ? a.diffPairs.map((p) => `- ${opts.redact ? 'REDACTED' : p.label}: Δ ${p.deltaLengthMm.toFixed(2)} mm (${p.confidence})`)
      : ['- none detected']),
    '',
    '## Buses',
    '',
    ...(a.buses.length
      ? a.buses.map((b) => `- ${opts.redact ? 'REDACTED' : b.name}: ${b.netIds.length} members${b.missingIndices.length ? `, missing ${b.missingIndices.join(', ')}` : ''}`)
      : ['- none detected']),
    '',
    `## Integrity checks (${graph.checks.length})`,
    '',
    ...(graph.checks.length
      ? graph.checks.slice(0, 100).map((c) => `- [${c.severity}/${c.confidence}] ${opts.redact ? c.code : c.title}`)
      : ['- no findings']),
    '',
    '_Heuristic findings are labelled as such and need CAD verification; logical connectivity does not prove copper continuity._',
  ];
  return lines.join('\n');
}
