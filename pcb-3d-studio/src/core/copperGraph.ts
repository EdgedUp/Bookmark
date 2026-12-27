/**
 * Copper Segment Graph with spatial-indexed T/X junction splitting,
 * optional multi-layer via span edges, island counting, and shortest-path
 * length / minimum-resistance routing (Dijkstra).
 */
import { pointToSegmentDistance, segmentIntersection, type Segment2D } from './geometry/predicates';

export interface CopperSegmentInput extends Segment2D {
  layerName: string;
  net: string;
  widthMm: number;
}

export interface CopperViaInput {
  x: number;
  y: number;
  net: string;
  layers: readonly string[];
}

export interface CopperGraphEdge {
  from: number;
  to: number;
  lengthMm: number;
  widthMm: number;
  layerName: string;
  isVia?: boolean;
}

export interface CopperGraph {
  net: string;
  nodeCoords: Array<{ x: number; y: number; layerName: string }>;
  edges: CopperGraphEdge[];
  adjacency: Map<number, Array<{ to: number; edgeIndex: number }>>;
  totalCopperLengthMm: number;
}

const QUANT = 1000; // 1 um quantization for endpoint merging
const T_TOL_MM = 0.02;
const SPATIAL_CELL_MM = 2.0;

function nodeKey(layer: string, x: number, y: number): string {
  return `${layer}::${Math.round(x * QUANT)}:${Math.round(y * QUANT)}`;
}

export function buildCopperGraph(
  net: string,
  segments: readonly CopperSegmentInput[],
  copperThicknessMm = 0.035,
  vias: readonly CopperViaInput[] = [],
): CopperGraph {
  const byLayer = new Map<string, CopperSegmentInput[]>();
  for (const s of segments) {
    if (s.net !== net) continue;
    const list = byLayer.get(s.layerName) ?? [];
    list.push(s);
    byLayer.set(s.layerName, list);
  }

  const nodeIndex = new Map<string, number>();
  const nodeCoords: CopperGraph['nodeCoords'] = [];
  const getOrAddNode = (layerName: string, x: number, y: number): number => {
    const key = nodeKey(layerName, x, y);
    const existing = nodeIndex.get(key);
    if (existing !== undefined) return existing;
    const idx = nodeCoords.length;
    nodeIndex.set(key, idx);
    nodeCoords.push({ x, y, layerName });
    return idx;
  };

  const edges: CopperGraphEdge[] = [];
  const adjacency = new Map<number, Array<{ to: number; edgeIndex: number }>>();
  let totalCopperLengthMm = 0;

  const addEdge = (u: number, v: number, edge: CopperGraphEdge) => {
    if (u === v) return;
    const edgeIndex = edges.length;
    edges.push(edge);
    (adjacency.get(u) ?? adjacency.set(u, []).get(u)!).push({ to: v, edgeIndex });
    (adjacency.get(v) ?? adjacency.set(v, []).get(v)!).push({ to: u, edgeIndex });
  };

  for (const [layerName, layerSegs] of byLayer.entries()) {
    const splits: number[][] = layerSegs.map(() => [0, 1]);
    // Spatial hash grid eliminates O(n²) scans on dense GND/power layers.
    const grid = new Map<string, number[]>();
    const tested = new Set<string>();
    for (let i = 0; i < layerSegs.length; i++) {
      const a = layerSegs[i];
      const cx0 = Math.floor((Math.min(a.x1, a.x2) - T_TOL_MM) / SPATIAL_CELL_MM);
      const cx1 = Math.floor((Math.max(a.x1, a.x2) + T_TOL_MM) / SPATIAL_CELL_MM);
      const cy0 = Math.floor((Math.min(a.y1, a.y2) - T_TOL_MM) / SPATIAL_CELL_MM);
      const cy1 = Math.floor((Math.max(a.y1, a.y2) + T_TOL_MM) / SPATIAL_CELL_MM);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const gk = `${cx}:${cy}`;
          const bucket = grid.get(gk);
          if (!bucket) {
            grid.set(gk, [i]);
            continue;
          }
          for (const j of bucket) {
            const pk = j < i ? `${j}:${i}` : `${i}:${j}`;
            if (tested.has(pk)) continue;
            tested.add(pk);
            const b = layerSegs[j];
            const inter = segmentIntersection(a, b);
            if (inter) {
              splits[i].push(inter.t);
              splits[j].push(inter.u);
              continue;
            }
            const checkEndpoint = (px: number, py: number, targetIdx: number, seg: Segment2D) => {
              if (pointToSegmentDistance(px, py, seg.x1, seg.y1, seg.x2, seg.y2) <= T_TOL_MM) {
                const dx = seg.x2 - seg.x1;
                const dy = seg.y2 - seg.y1;
                const lenSq = dx * dx + dy * dy;
                if (lenSq > 1e-12) {
                  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq));
                  splits[targetIdx].push(t);
                }
              }
            };
            checkEndpoint(a.x1, a.y1, j, b);
            checkEndpoint(a.x2, a.y2, j, b);
            checkEndpoint(b.x1, b.y1, i, a);
            checkEndpoint(b.x2, b.y2, i, a);
          }
          bucket.push(i);
        }
      }
    }

    for (let i = 0; i < layerSegs.length; i++) {
      const seg = layerSegs[i];
      const ts = splits[i].sort((u, v) => u - v);
      const dedup: number[] = [];
      for (const t of ts) {
        if (dedup.length === 0 || t - dedup[dedup.length - 1] > 1e-6) dedup.push(t);
      }
      const dx = seg.x2 - seg.x1;
      const dy = seg.y2 - seg.y1;
      for (let k = 0; k + 1 < dedup.length; k++) {
        const t0 = dedup[k];
        const t1 = dedup[k + 1];
        const ax = seg.x1 + t0 * dx;
        const ay = seg.y1 + t0 * dy;
        const bx = seg.x1 + t1 * dx;
        const by = seg.y1 + t1 * dy;
        const len = Math.hypot(bx - ax, by - ay);
        if (len <= 1e-6) continue;
        const u = getOrAddNode(layerName, ax, ay);
        const v = getOrAddNode(layerName, bx, by);
        addEdge(u, v, {
          from: u,
          to: v,
          lengthMm: len,
          widthMm: Math.max(0.01, seg.widthMm),
          layerName,
        });
        totalCopperLengthMm += len;
      }
    }
  }

  // Bridge spanned layers via plated vias matching this net.
  for (const via of vias) {
    if (via.net !== net || via.layers.length < 2) continue;
    const anchor = getOrAddNode(via.layers[0], via.x, via.y);
    for (let i = 1; i < via.layers.length; i++) {
      const other = getOrAddNode(via.layers[i], via.x, via.y);
      addEdge(anchor, other, {
        from: anchor,
        to: other,
        lengthMm: 0.2,
        widthMm: 0.3,
        layerName: `${via.layers[0]}→${via.layers[i]}`,
        isVia: true,
      });
    }
  }

  void copperThicknessMm;
  return { net, nodeCoords, edges, adjacency, totalCopperLengthMm };
}

/** Counts disconnected copper islands in a graph. */
export function countCopperIslands(graph: CopperGraph): number {
  const n = graph.nodeCoords.length;
  if (n === 0) return 0;
  const visited = new Uint8Array(n);
  let islands = 0;
  for (let start = 0; start < n; start++) {
    if (visited[start]) continue;
    islands += 1;
    const queue = [start];
    visited[start] = 1;
    while (queue.length > 0) {
      const cur = queue.pop()!;
      for (const next of graph.adjacency.get(cur) ?? []) {
        if (!visited[next.to]) {
          visited[next.to] = 1;
          queue.push(next.to);
        }
      }
    }
  }
  return islands;
}

/** Shortest-path pin-to-pin length or minimum DC resistance (1.72e-5 ohm·mm copper). */
export function shortestCopperPath(
  graph: CopperGraph,
  startNode: number,
  endNode: number,
  copperThicknessMm = 0.035,
  optimizeBy: 'length' | 'resistance' = 'length',
): { connected: boolean; lengthMm: number; resistanceOhm: number } {
  const n = graph.nodeCoords.length;
  if (startNode < 0 || startNode >= n || endNode < 0 || endNode >= n) {
    return { connected: false, lengthMm: Infinity, resistanceOhm: Infinity };
  }
  if (startNode === endNode) return { connected: true, lengthMm: 0, resistanceOhm: 0 };

  const cost = new Float64Array(n).fill(Infinity);
  const dist = new Float64Array(n).fill(Infinity);
  const res = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  cost[startNode] = 0;
  dist[startNode] = 0;
  res[startNode] = 0;

  const rhoMm = 1.72e-5;
  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!done[i] && cost[i] < best) {
        best = cost[i];
        u = i;
      }
    }
    if (u === -1 || u === endNode) break;
    done[u] = 1;
    for (const adj of graph.adjacency.get(u) ?? []) {
      const e = graph.edges[adj.edgeIndex];
      const areaMm2 = Math.max(1e-6, e.widthMm * copperThicknessMm);
      const edgeRes = (rhoMm * e.lengthMm) / areaMm2;
      const candCost = cost[u] + (optimizeBy === 'resistance' ? edgeRes : e.lengthMm);
      if (candCost < cost[adj.to]) {
        cost[adj.to] = candCost;
        dist[adj.to] = dist[u] + e.lengthMm;
        res[adj.to] = res[u] + edgeRes;
      }
    }
  }

  return Number.isFinite(cost[endNode])
    ? { connected: true, lengthMm: dist[endNode], resistanceOhm: res[endNode] }
    : { connected: false, lengthMm: Infinity, resistanceOhm: Infinity };
}
