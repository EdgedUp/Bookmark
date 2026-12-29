import { escapeCsvCell } from '../../utils/activeBomHandoff';
import type { ConnectivityGraph, PowerTreeEdge, PowerTreeResult } from './connectivity';
import { formatPowerTreeReport } from './powerTree';
import { whatIfBanner } from '../bom/virtualDepop';

export interface ExportOptions {
  boardName?: string;
  redact?: boolean;
  /** Virtually removed refDes for the WHAT-IF banner (scrubbed to
   *  counts only when redacted: the banner is rebuilt from counts). */
  removedRefDes?: readonly string[];
  /** Resolved white-wire what-if jumpers assumed (toggle ON). */
  jumperCount?: number;
  /** Active what-if scenario name; dropped wholesale when redacted. */
  scenarioName?: string | null;
}

/**
 * WHAT-IF banner for power-tree exports. Redacted: refDes list is
 * dropped wholesale (fail closed — counts preserved, identities
 * scrubbed); unredacted: full banner like BOM/snapshot exports.
 */
function powerTreeBanner(opts: ExportOptions): string | null {
  const removed = opts.removedRefDes ?? [];
  const jumpers = opts.jumperCount ?? 0;
  if (opts.redact) {
    const parts: string[] = [];
    if (removed.length > 0) {
      parts.push(`${removed.length} component(s) virtually removed`);
    }
    if (jumpers > 0) {
      parts.push(`${jumpers} white-wire jumper(s) assumed (estimated)`);
    }
    return parts.length
      ? `WHAT-IF: ${parts.join(', ')} — not the as-built board`
      : null;
  }
  return whatIfBanner(removed, jumpers, opts.scenarioName);
}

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

/* ------------------------------------------------------------- power tree */

function redactPowerTree(graph: ConnectivityGraph, tree: PowerTreeResult, redact: boolean): PowerTreeResult {
  if (!redact) return tree;
  const r = redactor(graph, true);
  // Fail closed: names absent from the graph maps (stale/mismatched tree)
  // must not pass through raw.
  const knownNets = new Set(graph.nets.map((n) => n.name));
  const knownRefs = new Set(graph.components.map((c) => c.refDes));
  const safeNet = (name: string): string => (knownNets.has(name) ? r.net(name) : 'REDACTED');
  const safeRef = (refDes: string): string => (knownRefs.has(refDes) ? r.ref(refDes) : 'REDACTED');
  const netName = (id: string, fallback: string): string =>
    safeNet(graph.netById.get(id)?.name ?? fallback);
  return {
    ...tree,
    rootLabel: tree.rootNetId ? netName(tree.rootNetId, tree.rootLabel) : 'REDACTED',
    nodes: tree.nodes.map((n) => ({
      ...n,
      netName: safeNet(n.netName),
      // Jumper labels embed mod identity; replace wholesale. The
      // estimated flag and banner jumper count survive redaction.
      viaJumperLabel: n.viaJumperLabel ? 'what-if jumper' : n.viaJumperLabel,
      viaComponentId: n.viaComponentRef ? safeRef(n.viaComponentRef) : null,
      viaComponentRef: n.viaComponentRef ? safeRef(n.viaComponentRef) : null,
      viaComponentPart: n.viaComponentPart ? 'REDACTED' : n.viaComponentPart,
      loadComponents: n.loadComponents.map((l) => ({
        ...l, id: safeRef(l.refDes), refDes: safeRef(l.refDes), partNumber: 'REDACTED',
        ...(l.viaJumperLabel ? { viaJumperLabel: 'what-if jumper' } : {}),
        ...(l.liftedPinKey ? { liftedPinKey: 'REDACTED' } : {}),
      })),
      liftedTerminators: (n.liftedTerminators ?? []).map((t) => ({
        ...t,
        componentId: safeRef(t.refDes),
        refDes: safeRef(t.refDes),
        partNumber: t.partNumber ? 'REDACTED' : t.partNumber,
        pinKey: 'REDACTED',
        labels: t.labels.map(() => 'what-if jumper'),
        fromNetId: safeNet(graph.netById.get(t.fromNetId)?.name ?? t.fromNetName),
        fromNetName: safeNet(t.fromNetName),
        downstreamNetNames: t.downstreamNetNames.map((name) => safeNet(name)),
      })),
      removedLoadComponents: (n.removedLoadComponents ?? []).map((l) => ({
        ...l, id: safeRef(l.refDes), refDes: safeRef(l.refDes), partNumber: 'REDACTED',
      })),
      removedTerminators: (n.removedTerminators ?? []).map((t) => ({
        ...t,
        componentId: safeRef(t.refDes),
        refDes: safeRef(t.refDes),
        partNumber: t.partNumber ? 'REDACTED' : t.partNumber,
        // Raw net id embeds the net name (net/1.8V): scrub it too.
        fromNetId: safeNet(graph.netById.get(t.fromNetId)?.name ?? t.fromNetName),
        fromNetName: safeNet(t.fromNetName),
        downstreamNetNames: t.downstreamNetNames.map((name) => safeNet(name)),
      })),
    })),
    removedTerminators: (tree.removedTerminators ?? []).map((t) => ({
      ...t,
      componentId: safeRef(t.refDes),
      refDes: safeRef(t.refDes),
      partNumber: t.partNumber ? 'REDACTED' : t.partNumber,
      // Raw net id embeds the net name (net/1.8V): scrub it too.
      fromNetId: safeNet(graph.netById.get(t.fromNetId)?.name ?? t.fromNetName),
      fromNetName: safeNet(t.fromNetName),
      downstreamNetNames: t.downstreamNetNames.map((name) => safeNet(name)),
    })),
    liftedTerminators: (tree.liftedTerminators ?? []).map((t) => ({
      ...t,
      componentId: safeRef(t.refDes),
      refDes: safeRef(t.refDes),
      partNumber: t.partNumber ? 'REDACTED' : t.partNumber,
      pinKey: 'REDACTED',
      labels: t.labels.map(() => 'what-if jumper'),
      fromNetId: safeNet(graph.netById.get(t.fromNetId)?.name ?? t.fromNetName),
      fromNetName: safeNet(t.fromNetName),
      downstreamNetNames: t.downstreamNetNames.map((name) => safeNet(name)),
    })),
    edges: tree.edges.map((e) => ({
      ...e,
      // Pure jumper hop: refDes carries the jumper label, which is
      // not a component refDes — scrub it like the label itself.
      componentId: e.viaJumperLabel && e.viaComponents.length === 0
        ? 'REDACTED' : safeRef(e.refDes),
      refDes: e.viaJumperLabel && e.viaComponents.length === 0
        ? 'what-if jumper' : safeRef(e.refDes),
      viaJumperLabel: e.viaJumperLabel ? 'what-if jumper' : e.viaJumperLabel,
      viaJumperLabels: (e.viaJumperLabels ?? []).map(() => 'what-if jumper'),
      viaJumpers: (e.viaJumpers ?? []).map(() => ({
        label: 'what-if jumper', fromPinKey: 'REDACTED', toPinKey: 'REDACTED',
      })),
      viaJumperFromPinKey: e.viaJumperFromPinKey ? 'REDACTED' : e.viaJumperFromPinKey,
      viaJumperToPinKey: e.viaJumperToPinKey ? 'REDACTED' : e.viaJumperToPinKey,
      partNumber: e.partNumber ? 'REDACTED' : e.partNumber,
      viaComponents: e.viaComponents.map((c) => ({
        ...c,
        componentId: safeRef(c.refDes),
        refDes: safeRef(c.refDes),
        partNumber: c.partNumber ? 'REDACTED' : c.partNumber,
      })),
      collapsedNetNames: e.collapsedNetNames.map((name) => safeNet(name)),
    })),
    // The note embeds the root rail name; replace it wholesale when redacted.
    note: `Expanded ${tree.nodes.length} rail(s) and ${tree.edges.length} hop(s) (redacted).`,
  };
}

/** Copy/report text for a power tree, with the full series chain per hop. */
export function serializePowerTreeReport(
  graph: ConnectivityGraph,
  tree: PowerTreeResult,
  opts: ExportOptions = {},
): string {
  const banner = powerTreeBanner(opts);
  const report = formatPowerTreeReport(redactPowerTree(graph, tree, Boolean(opts.redact)));
  return banner ? `${banner}\n${report}` : report;
}

/**
 * Rail CSV: legacy columns retained, plus the full via chain (`F1>D2`),
 * collapsed intermediate nets, and the truncation flag. Nodes reached by
 * parallel edges get one row per incoming edge so no path is dropped.
 */
export function serializePowerTreeCsv(
  graph: ConnectivityGraph,
  tree: PowerTreeResult,
  opts: ExportOptions = {},
): string {
  const t = redactPowerTree(graph, tree, Boolean(opts.redact));
  const incoming = new Map<string, PowerTreeEdge[]>();
  for (const e of t.edges) {
    const arr = incoming.get(e.toNetId) ?? [];
    arr.push(e);
    incoming.set(e.toNetId, arr);
  }
  const header = [
    'Depth', 'Rail Net', 'Via Component', 'Role', 'Via Chain', 'Collapsed Nets',
    'Chain Truncated', 'Pins', 'Vias', 'Decaps', 'Decaps Total', 'Copper (mm)', 'Layers', 'Top Loads',
    'What-If Removed Terminators', 'Via Jumper', 'Estimated',
  ];
  const banner = powerTreeBanner(opts);
  const lines = [
    ...(banner ? [`# ${banner}`] : []),
    header.map(escapeCsvCell).join(','),
  ];
  for (const n of t.nodes) {
    const edgesIn = incoming.get(n.netId) ?? [];
    const rows: Array<PowerTreeEdge | null> = edgesIn.length ? edgesIn : [null];
    for (const e of rows) {
      lines.push([
        n.depth,
        n.netName,
        e ? e.refDes : (n.viaComponentRef ?? ''),
        e ? e.role : (n.viaComponentRole ?? ''),
        e ? e.viaComponents.map((c) => c.refDes).join('>') : (n.viaComponentRef ?? ''),
        e ? e.collapsedNetNames.join('>') : '',
        e?.chainTruncated ? 'YES' : 'NO',
        n.pinCount,
        n.viaCount,
        n.decapCount ?? 0,
        n.decapTotal ?? n.decapCount ?? 0,
        n.copperLengthMm.toFixed(2),
        n.layers.join('/'),
        n.loadComponents.slice(0, 8).map((c) => c.refDes).join(' '),
        (n.removedTerminators ?? []).map((t) => t.refDes).join(' '),
        e?.viaJumperLabels?.length ? e.viaJumperLabels.join('>') : e?.viaJumperLabel ?? n.viaJumperLabel ?? '',
        (e?.estimated ?? n.estimated) ? 'YES' : 'NO',
      ].map(escapeCsvCell).join(','));
    }
  }
  return lines.join('\n');
}

/** Power-tree JSON: legacy scalar fields preserved alongside viaComponents/collapsedNetNames. */
export function serializePowerTreeJson(
  graph: ConnectivityGraph,
  tree: PowerTreeResult,
  opts: ExportOptions = {},
): string {
  const redact = Boolean(opts.redact);
  const r = redactor(graph, redact);
  const t = redactPowerTree(graph, tree, redact);
  const netLabel = (id: string): string => {
    const name = graph.netById.get(id)?.name;
    return redact ? (name ? r.net(name) : 'REDACTED') : id;
  };
  const payload = {
    version: 1,
    kind: 'power-tree',
    board: r.board(opts.boardName ?? ''),
    exportedAt: new Date().toISOString(),
    redacted: redact,
    whatIfBanner: powerTreeBanner(opts),
    rootLabel: t.rootLabel,
    rootNetId: t.rootNetId ? netLabel(t.rootNetId) : null,
    maxDepth: t.maxDepth,
    note: t.note,
    nodes: t.nodes.map((n) => ({
      netId: netLabel(n.netId),
      netName: n.netName,
      netClass: n.netClass,
      depth: n.depth,
      parentNetId: n.parentNetId ? netLabel(n.parentNetId) : null,
      viaComponentId: n.viaComponentId,
      viaComponentRef: n.viaComponentRef,
      viaComponentPart: n.viaComponentPart,
      viaComponentRole: n.viaComponentRole,
      pinCount: n.pinCount,
      decapCount: n.decapCount ?? 0,
      decapTotal: n.decapTotal ?? n.decapCount ?? 0,
      layers: n.layers,
      viaCount: n.viaCount,
      copperLengthMm: n.copperLengthMm,
      childrenNetIds: n.childrenNetIds.map(netLabel),
      loadComponents: n.loadComponents,
      removedLoadComponents: n.removedLoadComponents ?? [],
      removedTerminators: n.removedTerminators ?? [],
      liftedTerminators: n.liftedTerminators ?? [],
      estimatedDecapCount: n.estimatedDecapCount ?? 0,
      estimated: Boolean(n.estimated),
      viaJumperLabel: n.viaJumperLabel ?? null,
      islandUnknown: Boolean(n.islandUnknown),
    })),
    removedTerminators: t.removedTerminators ?? [],
    liftedTerminators: t.liftedTerminators ?? [],
    edges: t.edges.map((e) => ({
      fromNetId: netLabel(e.fromNetId),
      toNetId: netLabel(e.toNetId),
      componentId: e.componentId,
      refDes: e.refDes,
      partNumber: e.partNumber,
      role: e.role,
      viaComponents: e.viaComponents,
      collapsedNetNames: e.collapsedNetNames,
      chainTruncated: e.chainTruncated,
      viaJumperLabel: e.viaJumperLabel ?? null,
      viaJumperLabels: e.viaJumperLabels ?? (e.viaJumperLabel ? [e.viaJumperLabel] : []),
      viaJumpers: e.viaJumpers ?? [],
      viaJumperFromPinKey: e.viaJumperFromPinKey ?? null,
      viaJumperToPinKey: e.viaJumperToPinKey ?? null,
      estimated: Boolean(e.estimated),
    })),
  };
  return JSON.stringify(payload, null, 2);
}
