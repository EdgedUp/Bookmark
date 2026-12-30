/**
 * Tiny registry for geometry-keyed DRC spatial-index caches.
 *
 * Kept dependency-free so host code (useAnalysisWorkers) can evict a
 * board's cached indexes on board swap without statically importing the
 * DRC engine/context into the entry bundle. rules/context.ts owns the
 * slot shape; this module only owns identity-keyed storage + eviction.
 */
class DrcIndexCacheRegistry {
  private map = new WeakMap<object, unknown>();

  get(key: object): unknown {
    return this.map.get(key);
  }

  set(key: object, value: unknown): void {
    this.map.set(key, value);
  }

  delete(key: object): boolean {
    return this.map.delete(key);
  }

  clear(geometry?: object): void {
    if (geometry) {
      this.map.delete(geometry);
    } else {
      this.map = new WeakMap<object, unknown>();
    }
  }
}

export const drcIndexCacheRegistry = new DrcIndexCacheRegistry();
