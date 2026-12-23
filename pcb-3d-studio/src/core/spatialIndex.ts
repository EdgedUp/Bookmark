export interface SpatialBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SpatialEntry<T> extends SpatialBBox {
  item: T;
}

interface RTreeNode<T> extends SpatialBBox {
  leaf: boolean;
  children: Array<RTreeNode<T> | SpatialEntry<T>>;
}

function emptyBox(): SpatialBBox {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

function intersects(a: SpatialBBox, b: SpatialBBox): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function boxToPointDistXy(box: SpatialBBox, x: number, y: number): number {
  const dx = x < box.minX ? box.minX - x : x > box.maxX ? x - box.maxX : 0;
  const dy = y < box.minY ? box.minY - y : y > box.maxY ? y - box.maxY : 0;
  return Math.hypot(dx, dy);
}

export function boxToBoxDistXy(a: SpatialBBox, b: SpatialBBox): number {
  const dx = a.maxX < b.minX ? b.minX - a.maxX : b.maxX < a.minX ? a.minX - b.maxX : 0;
  const dy = a.maxY < b.minY ? b.minY - a.maxY : b.maxY < a.minY ? a.minY - b.maxY : 0;
  return Math.hypot(dx, dy);
}

export function boxToBoxDist3d(
  a: SpatialBBox & { minZ: number; maxZ: number },
  b: SpatialBBox & { minZ: number; maxZ: number },
): number {
  const dx = a.maxX < b.minX ? b.minX - a.maxX : b.maxX < a.minX ? a.minX - b.maxX : 0;
  const dy = a.maxY < b.minY ? b.minY - a.maxY : b.maxY < a.minY ? a.minY - b.maxY : 0;
  const dz = a.maxZ < b.minZ ? b.minZ - a.maxZ : b.maxZ < a.minZ ? a.minZ - b.maxZ : 0;
  return Math.hypot(dx, dy, dz);
}

function computeBounds(items: ReadonlyArray<SpatialBBox>): SpatialBBox {
  const out = emptyBox();
  for (const b of items) {
    if (b.minX < out.minX) out.minX = b.minX;
    if (b.minY < out.minY) out.minY = b.minY;
    if (b.maxX > out.maxX) out.maxX = b.maxX;
    if (b.maxY > out.maxY) out.maxY = b.maxY;
  }
  return out;
}

const DEFAULT_MAX_ENTRIES = 16;

/**
 * Zero-dependency bulk-loaded STR (Sort-Tile-Recursive) 2D R-Tree.
 */
export class SpatialIndex<T> {
  readonly size: number;
  readonly #root: RTreeNode<T> | null;

  private constructor(root: RTreeNode<T> | null, size: number) {
    this.#root = root;
    this.size = size;
  }

  static bulkLoad<T>(entries: ReadonlyArray<SpatialEntry<T>>, maxEntries = DEFAULT_MAX_ENTRIES): SpatialIndex<T> {
    if (entries.length === 0) return new SpatialIndex<T>(null, 0);
    const nodeCap = Math.max(4, maxEntries);
    const copy = entries.slice();

    const buildLevel = (nodes: Array<RTreeNode<T> | SpatialEntry<T>>, leaf: boolean): RTreeNode<T> => {
      if (nodes.length <= nodeCap) {
        const b = computeBounds(nodes);
        return { ...b, leaf, children: nodes };
      }
      const sliceCount = Math.ceil(Math.sqrt(Math.ceil(nodes.length / nodeCap)));
      const sliceSize = Math.ceil(nodes.length / sliceCount);
      nodes.sort((a, b) => (a.minX + a.maxX) - (b.minX + b.maxX));

      const parents: RTreeNode<T>[] = [];
      for (let i = 0; i < nodes.length; i += sliceSize) {
        const slice = nodes.slice(i, i + sliceSize);
        slice.sort((a, b) => (a.minY + a.maxY) - (b.minY + b.maxY));
        for (let j = 0; j < slice.length; j += nodeCap) {
          const chunk = slice.slice(j, j + nodeCap);
          const b = computeBounds(chunk);
          parents.push({ ...b, leaf, children: chunk });
        }
      }
      return buildLevel(parents, false);
    };

    const root = buildLevel(copy, true);
    return new SpatialIndex<T>(root, entries.length);
  }

  search(bbox: SpatialBBox): SpatialEntry<T>[] {
    const out: SpatialEntry<T>[] = [];
    if (!this.#root) return out;
    const stack: RTreeNode<T>[] = [this.#root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (!intersects(node, bbox)) continue;
      if (node.leaf) {
        for (const child of node.children as SpatialEntry<T>[]) {
          if (intersects(child, bbox)) out.push(child);
        }
      } else {
        for (const child of node.children as RTreeNode<T>[]) {
          if (intersects(child, bbox)) stack.push(child);
        }
      }
    }
    return out;
  }

  searchRadius(x: number, y: number, r: number): Array<{ entry: SpatialEntry<T>; dist: number }> {
    const rad = Math.max(0, r);
    const hits = this.search({ minX: x - rad, minY: y - rad, maxX: x + rad, maxY: y + rad });
    const out: Array<{ entry: SpatialEntry<T>; dist: number }> = [];
    for (const entry of hits) {
      const dist = boxToPointDistXy(entry, x, y);
      if (dist <= rad) out.push({ entry, dist });
    }
    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  kNearest(
    x: number,
    y: number,
    k: number,
    filter?: (entry: SpatialEntry<T>) => boolean,
  ): Array<{ entry: SpatialEntry<T>; dist: number }> {
    if (!this.#root || k <= 0) return [];
    const results: Array<{ entry: SpatialEntry<T>; dist: number }> = [];
    let worstDist = Infinity;

    const visit = (node: RTreeNode<T>) => {
      if (boxToPointDistXy(node, x, y) > worstDist) return;
      if (node.leaf) {
        for (const entry of node.children as SpatialEntry<T>[]) {
          if (filter && !filter(entry)) continue;
          const dist = boxToPointDistXy(entry, x, y);
          if (results.length < k || dist < worstDist) {
            results.push({ entry, dist });
            results.sort((a, b) => a.dist - b.dist);
            if (results.length > k) results.pop();
            if (results.length === k) worstDist = results[results.length - 1].dist;
          }
        }
      } else {
        const ordered = (node.children as RTreeNode<T>[])
          .map((child) => ({ child, dist: boxToPointDistXy(child, x, y) }))
          .sort((a, b) => a.dist - b.dist);
        for (const { child, dist } of ordered) {
          if (dist > worstDist) break;
          visit(child);
        }
      }
    };

    visit(this.#root);
    return results;
  }
}
