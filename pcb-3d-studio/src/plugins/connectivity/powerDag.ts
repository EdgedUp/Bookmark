/**
 * Directed Power DAG with parallel-source support, ground-checked decoupling
 * capacitors, and per-edge IR drop estimation.
 */
import type { ConnectivityGraph } from './connectivity';
import { classifyPowerComponentRole, type PowerComponentRole } from './powerTree';

export interface PowerDagEdge {
  fromNetId: string;
  toNetId: string;
  componentRef: string;
  role: PowerComponentRole;
  estimatedDropOhm: number;
  irDropVolts: number | null;
  directionEvidence: 'bfs-depth' | 'root-source';
}

export interface PowerDagNode {
  netId: string;
  netName: string;
  /** Number of distinct upstream parent rails (supports parallel/OR-ed sources). */
  inDegree: number;
  /** Count of capacitors connected BOTH to this rail AND to a ground net. */
  groundCheckedDecapCount: number;
  /** Count of capacitors touching this rail that do NOT connect to ground. */
  ungroundedCapCount: number;
}

export interface PowerDag {
  nodes: PowerDagNode[];
  edges: PowerDagEdge[];
}

export function buildPowerDag(
  graph: ConnectivityGraph,
  rootNetIds: readonly string[],
  loadCurrentByNetA: Readonly<Record<string, number>> = {},
): PowerDag {
  const groundNetIds = new Set(
    graph.nets.filter((n) => n.netClass === 'ground').map((n) => n.id),
  );
  const netById = new Map(graph.nets.map((n) => [n.id, n]));
  const compById = new Map(graph.components.map((c) => [c.id, c]));

  const netDepth = new Map<string, number>();
  const queue: string[] = [];
  for (const r of rootNetIds) {
    if (netById.has(r) && !netDepth.has(r)) {
      netDepth.set(r, 0);
      queue.push(r);
    }
  }

  const edges: PowerDagEdge[] = [];
  const edgeSeen = new Set<string>();
  const pinsByComp = new Map<string, typeof graph.pins>();
  for (const p of graph.pins) {
    const list = pinsByComp.get(p.componentId) ?? [];
    list.push(p);
    pinsByComp.set(p.componentId, list);
  }

  const defaultDropOhm = (role: PowerComponentRole): number => {
    if (role === 'fuse/protection') return 0.05;
    if (role === 'inductor/choke') return 0.08;
    if (role === 'series-resistor') return 0.1;
    if (role === 'transistor/switch') return 0.04;
    return 0.02;
  };

  while (queue.length > 0) {
    const curNetId = queue.shift()!;
    const curDepth = netDepth.get(curNetId)!;
    const net = netById.get(curNetId);
    if (!net) continue;
    for (const compId of net.componentIds) {
      const comp = compById.get(compId);
      if (!comp) continue;
      const role = classifyPowerComponentRole(comp);
      if (role === 'other') continue;
      const pins = pinsByComp.get(comp.id) ?? [];
      for (const p of pins) {
        if (!p.netId || p.netId === curNetId || groundNetIds.has(p.netId)) continue;
        const targetNet = netById.get(p.netId);
        if (!targetNet || targetNet.netClass === 'no-connect') continue;
        const targetDepth = netDepth.get(p.netId);
        // Strict depth ordering guarantees an acyclic DAG (no same-depth 2-cycles).
        if (targetDepth !== undefined && targetDepth <= curDepth) continue;
        const eKey = `${curNetId}->${p.netId}::${comp.refDes}`;
        if (edgeSeen.has(eKey)) continue;
        edgeSeen.add(eKey);
        const dropOhm = defaultDropOhm(role);
        const loadI = loadCurrentByNetA[targetNet.name];
        edges.push({
          fromNetId: curNetId,
          toNetId: p.netId,
          componentRef: comp.refDes,
          role,
          estimatedDropOhm: dropOhm,
          irDropVolts: typeof loadI === 'number' && Number.isFinite(loadI) ? Number((loadI * dropOhm).toFixed(4)) : null,
          directionEvidence: curDepth === 0 ? 'root-source' : 'bfs-depth',
        });
        if (!netDepth.has(p.netId)) {
          netDepth.set(p.netId, curDepth + 1);
          queue.push(p.netId);
        }
      }
    }
  }

  const inDegree = new Map<string, number>();
  for (const e of edges) {
    inDegree.set(e.toNetId, (inDegree.get(e.toNetId) ?? 0) + 1);
  }

  const nodes: PowerDagNode[] = [];
  for (const netId of netDepth.keys()) {
    const net = netById.get(netId)!;
    let groundCheckedDecapCount = 0;
    let ungroundedCapCount = 0;
    for (const compId of net.componentIds) {
      const comp = compById.get(compId);
      if (!comp) continue;
      if (!/^C\d/i.test(comp.refDes.trim())) continue;
      const pins = pinsByComp.get(comp.id) ?? [];
      const touchesGround = pins.some((p) => p.netId !== null && groundNetIds.has(p.netId));
      if (touchesGround) groundCheckedDecapCount += 1;
      else ungroundedCapCount += 1;
    }
    nodes.push({
      netId,
      netName: net.name,
      inDegree: inDegree.get(netId) ?? 0,
      groundCheckedDecapCount,
      ungroundedCapCount,
    });
  }

  return { nodes, edges };
}
