/**
 * Bounded LRU cache used for procedural geometry templates and geometry
 * statistics. Pure and dependency-free so both the model builder
 * (`proceduralPackages`) and the performance panel can share it without an
 * import cycle.
 *
 * Eviction is by entry count and, optionally, by estimated bytes. A single
 * entry larger than the byte budget is never stored (counted as `bypassed`)
 * so one huge array package cannot flush the whole cache.
 */

export interface LruCacheStats {
  size: number;
  maxEntries: number;
  estimatedBytes: number;
  maxBytes: number | null;
  hits: number;
  misses: number;
  /** hits / (hits + misses); 0 before any lookup. */
  hitRate: number;
  evictions: number;
  bypassed: number;
}

export interface LruCacheOptions<V> {
  maxEntries: number;
  maxBytes?: number | null;
  /** Estimated resident bytes for a value; defaults to 0 (count-only cap). */
  sizeOf?: (value: V) => number;
  /** Called for every evicted/replaced/cleared value, e.g. to dispose GPU geometry. */
  onEvict?: (value: V, key: string) => void;
}

export class LruCache<V> {
  private readonly entries = new Map<string, { value: V; bytes: number }>();
  private estimatedBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private bypassed = 0;
  private maxEntries: number;
  private maxBytes: number | null;
  private readonly sizeOf: (value: V) => number;
  private readonly onEvict?: (value: V, key: string) => void;

  constructor(options: LruCacheOptions<V>) {
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries));
    this.maxBytes = options.maxBytes == null ? null : Math.max(1, Math.floor(options.maxBytes));
    this.sizeOf = options.sizeOf ?? (() => 0);
    this.onEvict = options.onEvict;
  }

  /** Lookup that records hit/miss and promotes the entry to most-recently-used. */
  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    this.hits++;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  /** Lookup with no stats and no promotion (for inspection/tests). */
  peek(key: string): V | undefined {
    return this.entries.get(key)?.value;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  /**
   * Insert or replace. Returns false when the entry alone exceeds the byte
   * budget and was bypassed (the caller still owns/uses the value).
   */
  set(key: string, value: V): boolean {
    const bytes = Math.max(0, Math.floor(this.sizeOf(value) || 0));
    if (this.maxBytes != null && bytes > this.maxBytes) {
      this.bypassed++;
      return false;
    }
    const existing = this.entries.get(key);
    if (existing) {
      this.entries.delete(key);
      this.estimatedBytes -= existing.bytes;
      if (existing.value !== value) this.onEvict?.(existing.value, key);
    }
    this.entries.set(key, { value, bytes });
    this.estimatedBytes += bytes;
    this.trim(key);
    return true;
  }

  delete(key: string): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.entries.delete(key);
    this.estimatedBytes -= entry.bytes;
    this.onEvict?.(entry.value, key);
    return true;
  }

  /** Remove all entries (onEvict fires for each). Stats are kept unless reset. */
  clear(resetStats = false): void {
    for (const [key, entry] of this.entries) this.onEvict?.(entry.value, key);
    this.entries.clear();
    this.estimatedBytes = 0;
    if (resetStats) this.resetStats();
  }

  resetStats(): void {
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
    this.bypassed = 0;
  }

  /** Adjust caps at runtime; trims immediately if the cache is now over budget. */
  setLimits(limits: { maxEntries?: number; maxBytes?: number | null }): void {
    if (limits.maxEntries != null) this.maxEntries = Math.max(1, Math.floor(limits.maxEntries));
    if (limits.maxBytes !== undefined) {
      this.maxBytes = limits.maxBytes == null ? null : Math.max(1, Math.floor(limits.maxBytes));
    }
    this.trim();
  }

  /** Keys from least- to most-recently-used. */
  keys(): string[] {
    return [...this.entries.keys()];
  }

  stats(): LruCacheStats {
    const lookups = this.hits + this.misses;
    return {
      size: this.entries.size,
      maxEntries: this.maxEntries,
      estimatedBytes: this.estimatedBytes,
      maxBytes: this.maxBytes,
      hits: this.hits,
      misses: this.misses,
      hitRate: lookups ? this.hits / lookups : 0,
      evictions: this.evictions,
      bypassed: this.bypassed,
    };
  }

  private trim(protectKey?: string): void {
    while (
      this.entries.size > this.maxEntries ||
      (this.maxBytes != null && this.estimatedBytes > this.maxBytes)
    ) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined || (oldest === protectKey && this.entries.size === 1)) break;
      const entry = this.entries.get(oldest)!;
      this.entries.delete(oldest);
      this.estimatedBytes -= entry.bytes;
      this.evictions++;
      this.onEvict?.(entry.value, oldest);
    }
  }
}

/** Duck-typed subset of three.js BufferGeometry needed for byte estimates. */
export interface GeometryLike {
  attributes?: Record<string, { array?: { byteLength?: number }; count?: number; itemSize?: number } | undefined>;
  index?: { array?: { byteLength?: number }; count?: number } | null;
  getAttribute?: (name: string) => { count: number } | undefined;
}

/**
 * Estimated GPU-resident bytes for one geometry: sum of attribute array
 * bytes plus the index array. Falls back to position count × 32 bytes
 * (position+normal+uv as float32) when raw arrays are not exposed.
 */
export function estimateGeometryBytes(geometry: GeometryLike): number {
  let bytes = 0;
  let sawAttribute = false;
  for (const attribute of Object.values(geometry.attributes ?? {})) {
    if (!attribute) continue;
    sawAttribute = true;
    bytes += attribute.array?.byteLength ?? (attribute.count ?? 0) * (attribute.itemSize ?? 3) * 4;
  }
  if (geometry.index) {
    bytes += geometry.index.array?.byteLength ?? (geometry.index.count ?? 0) * 4;
  }
  if (!sawAttribute) {
    const positions = geometry.getAttribute?.('position')?.count ?? 0;
    bytes += positions * GPU_BYTES_PER_VERTEX;
  }
  return bytes;
}

/** position(3) + normal(3) + uv(2), float32 — the merged procedural layout. */
export const GPU_BYTES_PER_VERTEX = 32;
/** Rough per-part driver/program overhead allowance for estimates. */
export const GPU_BYTES_PER_PART = 1024;

export function estimateGpuMemoryBytes(input: { vertices: number; parts?: number }): number {
  return Math.max(0, input.vertices) * GPU_BYTES_PER_VERTEX + Math.max(0, input.parts ?? 0) * GPU_BYTES_PER_PART;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
