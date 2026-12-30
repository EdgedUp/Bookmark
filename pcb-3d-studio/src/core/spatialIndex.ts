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

function makeNode<T>(
  children: Array<RTreeNode<T> | SpatialEntry<T>>,
  leaf: boolean,
): RTreeNode<T> {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < children.length; i++) {
    const b = children[i];
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY, leaf, children };
}

function visitBox<T>(
  node: RTreeNode<T>,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  visitor: (entry: SpatialEntry<T>) => void,
): void {
  if (node.minX > maxX || node.maxX < minX || node.minY > maxY || node.maxY < minY) return;
  const children = node.children;
  if (node.leaf) {
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as SpatialEntry<T>;
      if (child.minX <= maxX && child.maxX >= minX && child.minY <= maxY && child.maxY >= minY) {
        visitor(child);
      }
    }
  } else {
    // Traverse internal children in reverse to preserve the original LIFO
    // stack order of search() (keeps exact golden DRC violation ordering).
    for (let i = children.length - 1; i >= 0; i--) {
      visitBox(children[i] as RTreeNode<T>, minX, minY, maxX, maxY, visitor);
    }
  }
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
        return makeNode(nodes, leaf);
      }
      const sliceCount = Math.ceil(Math.sqrt(Math.ceil(nodes.length / nodeCap)));
      const sliceSize = Math.ceil(nodes.length / sliceCount);
      nodes.sort((a, b) => (a.minX + a.maxX) - (b.minX + b.maxX));

      const parents: RTreeNode<T>[] = [];
      for (let i = 0; i < nodes.length; i += sliceSize) {
        const end = Math.min(i + sliceSize, nodes.length);
        const slice = nodes.slice(i, end);
        slice.sort((a, b) => (a.minY + a.maxY) - (b.minY + b.maxY));
        for (let j = 0; j < slice.length; j += nodeCap) {
          parents.push(makeNode(slice.slice(j, Math.min(j + nodeCap, slice.length)), leaf));
        }
      }
      return buildLevel(parents, false);
    };

    const root = buildLevel(copy, true);
    return new SpatialIndex<T>(root, entries.length);
  }

  /**
   * Zero-allocation bounding-box query: invokes `visitor` for every entry
   * intersecting `[minX, minY, maxX, maxY]` without allocating a query box,
   * traversal stack, or output array.
   */
  forEachInBox(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    visitor: (entry: SpatialEntry<T>) => void,
  ): void {
    const root = this.#root;
    if (!root) return;
    visitBox(root, minX, minY, maxX, maxY, visitor);
  }

  search(bbox: SpatialBBox): SpatialEntry<T>[] {
    const out: SpatialEntry<T>[] = [];
    this.forEachInBox(bbox.minX, bbox.minY, bbox.maxX, bbox.maxY, (entry) => {
      out.push(entry);
    });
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
