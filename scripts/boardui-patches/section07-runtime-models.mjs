// @boardui/viewer patch section 7 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection07(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 7. runtime-models.ts — targeted row runs, skipRows, onFlush, onUnmatched, prune control
replaceExact(
  runtimeModelsPath,
  `export interface RuntimeModelsOptions {
  model: BoardModel;
  sources: readonly ModelSource[];
  cache: ModelCache;
  memory: ModelMemory;
  /** Puts models into the scene: called with the new batches of a key. */
  apply: (key: string, geometry: ModelGeometry, rows: Uint32Array, matrices: Matrix4[]) => void;
  /** After a batch of scene updates, and when done. */
  report: (status: ModelStatus) => void;
}`,
  `export interface RuntimeModelsOptions {
  model: BoardModel;
  sources: readonly ModelSource[];
  cache: ModelCache;
  memory: ModelMemory;
  /** Optional subset of replaceable component rows to run. */
  rows?: readonly number[];
  /** Whether to prune unused keys from memory on completion (default true). */
  prune?: boolean;
  /** Puts models into the scene: called with the new batches of a key. */
  apply: (key: string, geometry: ModelGeometry, rows: Uint32Array, matrices: Matrix4[]) => void;
  /** Called once per flush after applying dirty keys (and unmatched rows). */
  onFlush?: () => void;
  /** Called on flush with rows that matched no source in this run. */
  onUnmatched?: (rows: readonly number[]) => void;
  /** After a batch of scene updates, and when done. */
  report: (status: ModelStatus) => void;
}`,
  'runtime-models options extensions',
  'onUnmatched?: (rows: readonly number[]) => void;',
);

replaceExact(
  runtimeModelsPath,
  `  /** Loads in flight in this run. */
  readonly #loads = new Map<string, Promise<ModelGeometry | null>>();
  #flushTimer: ReturnType<typeof setTimeout> | null = null;
  #lastFlush = 0;

  constructor(options: RuntimeModelsOptions) {
    this.#options = options;
    const { model, sources } = options;
    const source = model.board.source as ModelBoard['source'];
    this.#board = { profileVersion: model.board.profileVersion, source };
    let total = 0;
    for (let row = 0; row < model.components.count; row++) {
      if (model.bodies.replaceable(row)) total++;
    }`,
  `  /** Loads in flight in this run. */
  readonly #loads = new Map<string, Promise<ModelGeometry | null>>();
  readonly #skipped = new Set<number>();
  readonly #unmatched: number[] = [];
  #flushTimer: ReturnType<typeof setTimeout> | null = null;
  #lastFlush = 0;

  constructor(options: RuntimeModelsOptions) {
    this.#options = options;
    const { model, sources } = options;
    const source = model.board.source as ModelBoard['source'];
    this.#board = { profileVersion: model.board.profileVersion, source };
    let total = 0;
    if (options.rows) {
      for (const row of options.rows) {
        if (model.bodies.replaceable(row)) total++;
      }
    } else {
      for (let row = 0; row < model.components.count; row++) {
        if (model.bodies.replaceable(row)) total++;
      }
    }`,
  'runtime-models targeted rows constructor',
  'readonly #unmatched: number[] = [];',
);

replaceExact(
  runtimeModelsPath,
  `  async run(): Promise<void> {
    const { model, sources } = this.#options;
    const rows: number[] = [];
    if (sources.length) {
      for (let row = 0; row < model.components.count; row++) {
        if (model.bodies.replaceable(row)) rows.push(row);
      }
    }
    let next = 0;
    const worker = async () => {
      while (next < rows.length && !this.signal.aborted) {
        const row = rows[next++] as number;
        await this.#component(row);
        this.status.done++;
        this.#scheduleFlush();
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
    if (this.signal.aborted) return;
    this.#flush(true);
  }

  abort(): void {
    this.#controller.abort();
    if (this.#flushTimer !== null) clearTimeout(this.#flushTimer);
    this.#flushTimer = null;
  }`,
  `  skipRows(rows: Iterable<number>): void {
    for (const row of rows) this.#skipped.add(row);
  }

  async run(): Promise<void> {
    const { model, sources, rows: explicitRows } = this.#options;
    const rows: number[] = [];
    if (sources.length) {
      if (explicitRows) {
        for (const row of explicitRows) {
          if (model.bodies.replaceable(row)) rows.push(row);
        }
      } else {
        for (let row = 0; row < model.components.count; row++) {
          if (model.bodies.replaceable(row)) rows.push(row);
        }
      }
    }
    let next = 0;
    const worker = async () => {
      while (next < rows.length && !this.signal.aborted) {
        const row = rows[next++] as number;
        if (!this.#skipped.has(row)) await this.#component(row);
        this.status.done++;
        this.#scheduleFlush();
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, worker));
    if (this.signal.aborted) return;
    this.#flush(true);
  }

  abort(): void {
    this.#controller.abort();
    if (this.#flushTimer !== null) clearTimeout(this.#flushTimer);
    this.#flushTimer = null;
  }`,
  'runtime-models skipRows and explicit rows run()',
  'skipRows(rows: Iterable<number>): void {',
);

replaceExact(
  runtimeModelsPath,
  `  async #component(row: number): Promise<void> {
    const { sources, model } = this.#options;
    const component = this.component(row);
    for (const [i, source] of sources.entries()) {
      const stats = this.status.sources[i] as ModelSourceStatus;
      let ref: ModelRef | null = null;
      try {
        ref = await source.resolve(component, this.#board, this.signal);
        if (this.signal.aborted) return;
        if (!ref) continue;
        const geometry = await this.#load(ref);
        if (this.signal.aborted) return;
        if (!geometry) {
          stats.missing++;
          continue;
        }
        const node = model.bodies.nodeMatrix(row);
        if (!node) return;
        const matrix = node.clone().multiply(transformMatrix(ref.transform));
        let pending = this.#byKey.get(ref.key);
        if (!pending) {
          pending = { geometry, rows: [], matrices: [] };
          this.#byKey.set(ref.key, pending);
          this.status.models++;
        }
        pending.rows.push(row);
        pending.matrices.push(matrix);
        this.#dirty.add(ref.key);
        stats.loaded++;
        this.status.loaded++;
        this.status.triangles += triangles(geometry);
        return;
      } catch (error) {
        if (this.signal.aborted) return;
        stats.failed++;
        this.status.failureCount++;
        if (this.status.failures.length < MAX_FAILURES) {
          this.status.failures.push({
            source: source.name,
            component: component.id,
            ...(ref ? { key: ref.key } : {}),
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
  }`,
  `  async #component(row: number): Promise<void> {
    if (this.#skipped.has(row)) return;
    const { sources, model } = this.#options;
    const component = this.component(row);
    for (const [i, source] of sources.entries()) {
      const stats = this.status.sources[i] as ModelSourceStatus;
      let ref: ModelRef | null = null;
      try {
        ref = await source.resolve(component, this.#board, this.signal);
        if (this.signal.aborted || this.#skipped.has(row)) return;
        if (!ref) continue;
        const geometry = await this.#load(ref);
        if (this.signal.aborted || this.#skipped.has(row)) return;
        if (!geometry) {
          stats.missing++;
          continue;
        }
        const node = model.bodies.nodeMatrix(row);
        if (!node) return;
        const matrix = node.clone().multiply(transformMatrix(ref.transform));
        let pending = this.#byKey.get(ref.key);
        if (!pending) {
          pending = { geometry, rows: [], matrices: [] };
          this.#byKey.set(ref.key, pending);
          this.status.models++;
        }
        pending.rows.push(row);
        pending.matrices.push(matrix);
        this.#dirty.add(ref.key);
        stats.loaded++;
        this.status.loaded++;
        this.status.triangles += triangles(geometry);
        return;
      } catch (error) {
        if (this.signal.aborted || this.#skipped.has(row)) return;
        stats.failed++;
        this.status.failureCount++;
        if (this.status.failures.length < MAX_FAILURES) {
          this.status.failures.push({
            source: source.name,
            component: component.id,
            ...(ref ? { key: ref.key } : {}),
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
    if (!this.signal.aborted && !this.#skipped.has(row)) {
      this.#unmatched.push(row);
    }
  }`,
  'runtime-models skip guards and unmatched tracking',
  'this.#unmatched.push(row);',
);

replaceExact(
  runtimeModelsPath,
  `    for (const key of this.#dirty) {
      const pending = this.#byKey.get(key) as Pending;
      this.#options.apply(key, pending.geometry, Uint32Array.from(pending.rows), pending.matrices);
    }
    this.#dirty.clear();
    this.status.ms = performance.now() - this.#start;
    this.status.complete = complete;
    if (complete) this.#prune();
    this.#options.report(this.status);`,
  `    for (const key of this.#dirty) {
      const pending = this.#byKey.get(key) as Pending;
      this.#options.apply(key, pending.geometry, Uint32Array.from(pending.rows), pending.matrices);
    }
    this.#dirty.clear();
    if (this.#unmatched.length && this.#options.onUnmatched) {
      const batch = this.#unmatched.splice(0);
      this.#options.onUnmatched(batch);
    }
    this.#options.onFlush?.();
    this.status.ms = performance.now() - this.#start;
    this.status.complete = complete;
    if (complete && this.#options.prune !== false) this.#prune();
    this.#options.report(this.status);`,
  'runtime-models flush hooks and prune opt-out',
  'this.#options.prune !== false',
);
}
