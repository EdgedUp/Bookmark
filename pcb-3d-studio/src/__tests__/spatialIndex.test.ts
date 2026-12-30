import { describe, expect, it } from 'vitest';
import { SpatialIndex, type SpatialEntry } from '../core/spatialIndex';

describe('SpatialIndex', () => {
  it('handles bbox search, radius search, and kNearest queries accurately', () => {
    const entries: SpatialEntry<string>[] = [
      { minX: 0, minY: 0, maxX: 1, maxY: 1, item: 'A' },
      { minX: 2, minY: 0, maxX: 3, maxY: 1, item: 'B' },
      { minX: 10, minY: 10, maxX: 11, maxY: 11, item: 'C' },
      { minX: 0, minY: 5, maxX: 1, maxY: 6, item: 'D' },
    ];
    for (let i = 0; i < 40; i++) {
      entries.push({
        minX: 20 + i,
        minY: 20 + (i % 5),
        maxX: 20.5 + i,
        maxY: 20.5 + (i % 5),
        item: `far-${i}`,
      });
    }

    const idx = SpatialIndex.bulkLoad(entries);
    expect(idx.size).toBe(44);

    const hits = idx.search({ minX: -0.5, minY: -0.5, maxX: 2.5, maxY: 1.5 }).map((h) => h.item).sort();
    expect(hits).toEqual(['A', 'B']);

    const rad = idx.searchRadius(0.5, 0.5, 2.0).map((r) => r.entry.item);
    expect(rad[0]).toBe('A');
    expect(rad).toContain('B');
    expect(rad).not.toContain('C');

    const nearest = idx.kNearest(0.5, 0.5, 3).map((r) => r.entry.item);
    expect(nearest).toEqual(['A', 'B', 'D']);

    const filtered = idx.kNearest(0.5, 0.5, 2, (e) => e.item !== 'A').map((r) => r.entry.item);
    expect(filtered).toEqual(['B', 'D']);
  });

  it('handles empty indexes gracefully', () => {
    const empty = SpatialIndex.bulkLoad<string>([]);
    expect(empty.size).toBe(0);
    expect(empty.search({ minX: 0, minY: 0, maxX: 10, maxY: 10 })).toEqual([]);
    expect(empty.kNearest(0, 0, 5)).toEqual([]);
    const visited: string[] = [];
    empty.forEachInBox(0, 0, 10, 10, (e) => visited.push(e.item));
    expect(visited).toEqual([]);
  });

  it('forEachInBox matches search() exactly in items and traversal order', () => {
    const entries: SpatialEntry<number>[] = [];
    for (let i = 0; i < 400; i++) {
      const x = (i * 17) % 100;
      const y = (i * 31) % 100;
      entries.push({ minX: x, minY: y, maxX: x + 3, maxY: y + 2, item: i });
    }
    const idx = SpatialIndex.bulkLoad(entries);
    const boxes = [
      { minX: 0, minY: 0, maxX: 25, maxY: 25 },
      { minX: 20, minY: 20, maxX: 20, maxY: 20 }, // point / boundary-touching
      { minX: 99, minY: 99, maxX: 105, maxY: 105 },
      { minX: 200, minY: 200, maxX: 210, maxY: 210 }, // miss
    ];
    for (const box of boxes) {
      const expected = idx.search(box).map((e) => e.item);
      const actual: number[] = [];
      idx.forEachInBox(box.minX, box.minY, box.maxX, box.maxY, (e) => actual.push(e.item));
      expect(actual).toEqual(expected);
    }
  });
});
