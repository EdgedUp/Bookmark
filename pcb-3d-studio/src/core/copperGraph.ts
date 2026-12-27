/**
 * Copper Segment Graph with exact T/X junction splitting.
 *
 * Splits crossing/touching segments on the same layer at exact intersection
 * parameters (`t` in [0, 1]), connects matching endpoints, and exposes:
 *   - connected-component island counting
 *   - exact pin-to-pin shortest-path length & DC resistance (Dijkstra)
 *   - upper-bound total copper length (explicitly labeled separately)
 */
import { pointToSegmentDistance, segmentIntersection, type Segment2D } from './geometry/predicates';

export interface CopperSegmentInput extends Segment2D {
  layerName: string;
  net: string;
  widthMm: number;
}

export interface CopperGraphEdge {
  from: number;
  to: number;
  lengthMm: number;
  widthMm: number;
  layerName: string;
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

function nodeKey(layer: string, x: number, y: number): string {
  return `${layer}::${Math.round(x * QUANT)}:${Math.round(y * QUANT)}`;
}

export function buildCopperGraph(
  net: string,
  segments: readonly CopperSegmentInput[],
  copperThicknessMm = 0.035,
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

  for (const [layerName, layerSegs] of byLayer.entries()) {
    // Collect split parameters t ∈ [0, 1] per segment for both X and T junctions.
    const splits: number[][] = layerSegs.map(() => [0, 1]);
    for (let i = 0; i < layerSegs.length; i++) {
      const a = layerSegs[i];
      for (let j = i + 1; j < layerSegs.length; j++) {
        const b = layerSegs[j];
        const inter = segmentIntersection(a, b);
        if (inter) {
          splits[i].push(inter.t);
          splits[j].push(inter.u);
          continue;
        }
        // T-junction: endpoint of one segment lying on interior of the other
        const checkEndpoint = (px: number, py: number, targetIdx: number, seg: Segment2D) => {
          const d = pointToSegmentDistance(px, py, seg.x1, seg.y1, seg.x2, seg.y2);
          if (d <= T_TOL_MM) {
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
        if (u === v) continue;
        const edgeIndex = edges.length;
        edges.push({
          from: u,
          to: v,
          lengthMm: len,
          widthMm: Math.max(0.01, seg.widthMm),
          layerName,
        });
        totalCopperLengthMm += len;
        (adjacency.get(u) ?? adjacency.set(u, []).get(u)!).push({ to: v, edgeIndex });
        (adjacency.get(v) ?? adjacency.set(v, []).get(v)!).push({ to: u, edgeIndex });
      }
    }
  }

  // Note: copperThicknessMm kept in signature for parity with resistance helper below.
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

/** Shortest-path pin-to-pin length and DC resistance (1.72e-8 ohm·m copper resistivity). */
export function shortestCopperPath(
  graph: CopperGraph,
  startNode: number,
  endNode: number,
  copperThicknessMm = 0.035,
): { connected: boolean; lengthMm: number; resistanceOhm: number } {
  const n = graph.nodeCoords.length;
  if (startNode < 0 || startNode >= n || endNode < 0 || endNode >= n) {
    return { connected: false, lengthMm: Infinity, resistanceOhm: Infinity };
  }
  if (startNode === endNode) return { connected: true, lengthMm: 0, resistanceOhm: 0 };

  const dist = new Float64Array(n).fill(Infinity);
  const res = new Float64Array(n).fill(Infinity);
  const done = new Uint8Array(n);
  dist[startNode] = 0;
  res[startNode] = 0;

  const rhoMm = 1.72e-5; // ohm·mm (copper at 20C)
  for (let iter = 0; iter < n; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!done[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === endNode) break;
    done[u] = 1;
    for (const adj of graph.adjacency.get(u) ?? []) {
      const e = graph.edges[adj.edgeIndex];
      const candLen = dist[u] + e.lengthMm;
      if (candLen < dist[adj.to]) {
        dist[adj.to] = candLen;
        const areaMm2 = Math.max(1e-6, e.widthMm * copperThicknessMm);
        res[adj.to] = res[u] + (rhoMm * e.lengthMm) / areaMm2;
      }
    }
  }

  return Number.isFinite(dist[endNode])
    ? { connected: true, lengthMm: dist[endNode], resistanceOhm: res[endNode] }
    : { connected: false, lengthMm: Infinity, resistanceOhm: Infinity };
}
