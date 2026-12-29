/**
 * Connectivity graph query helpers and radial SVG layout (extracted from
 * connectivity.ts). Pure TypeScript, zero DOM/Three/worker dependencies.
 */
import type { ComponentKind } from './componentKind';
import type { ConnNet, ConnectivityGraph, NetClass } from './connectivity';
import { resolveEndpoint, toNode, type NodeId } from './connectivityPaths';

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export interface NetFilter {
  query?: string;
  classes?: readonly NetClass[];
  minFanout?: number;
  maxFanout?: number;
  layer?: string;
  side?: string;
  componentKind?: ComponentKind;
  onlyWarnings?: boolean;
  onlyUntested?: boolean;
}

export function filterNets(graph: ConnectivityGraph, filter: NetFilter): ConnNet[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  return graph.nets.filter((net) => {
    if (q && !net.name.toLowerCase().includes(q) && !net.id.toLowerCase().includes(q)) return false;
    if (filter.classes && filter.classes.length > 0 && !filter.classes.some((c) => net.classes.includes(c))) return false;
    if (filter.minFanout !== undefined && net.fanout < filter.minFanout) return false;
    if (filter.maxFanout !== undefined && net.fanout > filter.maxFanout) return false;
    if (filter.layer && !net.layers.includes(filter.layer)) return false;
    if (filter.side && !net.sides.some((s) => s.toLowerCase().includes(filter.side!.toLowerCase()))) return false;
    if (filter.componentKind && !net.componentIds.some((id) => graph.componentById.get(id)?.kind === filter.componentKind)) return false;
    if (filter.onlyWarnings && net.warnings.length === 0) return false;
    if (filter.onlyUntested && net.hasTestpoint) return false;
    return true;
  });
}

export interface Neighborhood {
  componentIds: string[];
  netIds: string[];
  /** BFS distance (bipartite hops) per node id `comp:<id>`/`net:<id>`. */
  distance: Map<string, number>;
}

export function neighborhood(
  graph: ConnectivityGraph,
  spec: string,
  hops: number,
  options: { skipPowerGround?: boolean } = {},
): Neighborhood {
  const resolved = resolveEndpoint(graph, spec);
  const distance = new Map<string, number>();
  if (!resolved) return { componentIds: [], netIds: [], distance };
  let start: NodeId;
  if (resolved.kind === 'pin') {
    const pin = graph.pinById.get(resolved.id);
    start = pin?.netId ? `net:${pin.netId}` : `comp:${pin?.componentId ?? ''}`;
  } else {
    start = toNode(resolved.kind, resolved.id);
  }
  distance.set(start, 0);
  let frontier = [start];
  for (let d = 1; d <= hops; d++) {
    const next: NodeId[] = [];
    for (const node of frontier) {
      for (const nb of graph.adjacency.get(node) ?? []) {
        if (distance.has(nb)) continue;
        if (options.skipPowerGround && nb.startsWith('net:')) {
          const net = graph.netById.get(nb.slice(4));
          if (net && (net.netClass === 'power' || net.netClass === 'ground')) continue;
        }
        distance.set(nb, d);
        next.push(nb);
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }
  const componentIds: string[] = [];
  const netIds: string[] = [];
  for (const node of distance.keys()) {
    if (node.startsWith('comp:')) componentIds.push(node.slice(5));
    else netIds.push(node.slice(4));
  }
  return { componentIds, netIds, distance };
}

export function commonNets(graph: ConnectivityGraph, compSpecA: string, compSpecB: string): ConnNet[] {
  const a = resolveEndpoint(graph, compSpecA);
  const b = resolveEndpoint(graph, compSpecB);
  if (!a || !b) return [];
  const compA = a.kind === 'component' ? graph.componentById.get(a.id) : null;
  const compB = b.kind === 'component' ? graph.componentById.get(b.id) : null;
  if (!compA || !compB) return [];
  const setB = new Set(compB.netIds);
  return compA.netIds.filter((id) => setB.has(id))
    .map((id) => graph.netById.get(id)).filter((n): n is ConnNet => Boolean(n));
}

export function netsOnLayer(graph: ConnectivityGraph, layer: string): ConnNet[] {
  return graph.nets.filter((n) => n.layers.includes(layer));
}

export function allLayers(graph: ConnectivityGraph): string[] {
  const s = new Set<string>();
  for (const n of graph.nets) n.layers.forEach((l) => s.add(l));
  return [...s].sort(naturalCompare);
}

/** Deterministic radial layout for the SVG graph view. */
export function layoutNeighborhood(
  graph: ConnectivityGraph, centerSpec: string, hops: number,
  opts: { collapsePowerGround?: boolean; maxNodes?: number } = {},
): {
  nodes: Array<{ nodeId: string; kind: 'component' | 'net'; id: string; label: string; x: number; y: number; ring: number; netClass?: NetClass; degree: number }>;
  edges: Array<{ from: string; to: string }>;
  truncated: boolean;
} {
  const hood = neighborhood(graph, centerSpec, hops, { skipPowerGround: Boolean(opts.collapsePowerGround) });
  const maxNodes = opts.maxNodes ?? 140;
  const entries = [...hood.distance.entries()]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const truncated = entries.length > maxNodes;
  const kept = entries.slice(0, maxNodes);
  const keptSet = new Set(kept.map(([n]) => n));
  const byRing = new Map<number, string[]>();
  for (const [node, d] of kept) {
    const list = byRing.get(d) ?? [];
    list.push(node);
    byRing.set(d, list);
  }
  const nodes = kept.map(([node, ring]) => {
    const ringNodes = byRing.get(ring)!;
    const idx = ringNodes.indexOf(node);
    const angle = ring === 0 ? 0 : (idx / Math.max(1, ringNodes.length)) * Math.PI * 2 + ring * 0.35;
    const radius = ring * 130;
    const id = node.slice(node.indexOf(':') + 1);
    const isNet = node.startsWith('net:');
    const net = isNet ? graph.netById.get(id) : undefined;
    const comp = !isNet ? graph.componentById.get(id) : undefined;
    return {
      nodeId: node, kind: isNet ? 'net' as const : 'component' as const, id,
      label: isNet ? net?.name ?? id : comp?.refDes ?? id,
      x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, ring,
      netClass: net?.netClass,
      degree: isNet ? net?.degree ?? 0 : comp?.degree ?? 0,
    };
  });
  const edges: Array<{ from: string; to: string }> = [];
  const edgeSeen = new Set<string>();
  for (const [node] of kept) {
    for (const nb of graph.adjacency.get(node) ?? []) {
      if (!keptSet.has(nb)) continue;
      const key = [node, nb].sort().join('|');
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      edges.push({ from: node, to: nb });
    }
  }
  return { nodes, edges, truncated };
}
