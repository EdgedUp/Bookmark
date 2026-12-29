// @boardui/viewer patch section 8 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection08(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 8. element.ts — RefreshModelsResult, updateComponentModelTransform, refreshComponentModels, deferred filter
replaceExact(
  elementPath,
  `import type { ModelSource } from './model-sources.js';`,
  `import { type ModelSource, type ModelTransform, transformMatrix } from './model-sources.js';`,
  'element ModelTransform/transformMatrix imports',
  'type ModelTransform, transformMatrix',
);

replaceExact(
  elementPath,
  `import type { LayerRole, Side } from './board-extension.js';`,
  `import type { ComponentBatch } from './bodies.js';
import type { LayerRole, Side } from './board-extension.js';`,
  'element ComponentBatch import',
  'import type { ComponentBatch } from \'./bodies.js\';',
);

replaceExact(
  elementPath,
  `/** Layer vertical offset (mm) during exploded stackup inspection. */
export interface ExplodeLayerOffset {
  id: string;
  name: string;
  role?: string | undefined;
  offsetMm: number;
}`,
  `/** Layer vertical offset (mm) during exploded stackup inspection. */
export interface ExplodeLayerOffset {
  id: string;
  name: string;
  role?: string | undefined;
  offsetMm: number;
}

/** Result of {@link BoardViewerElement.refreshComponentModels}. */
export interface RefreshModelsResult {
  updated: number;
  loaded: number;
  cleared: number;
  failed: number;
  ms: number;
  errors: Array<{ component: string; source: string; message: string }>;
}`,
  'element RefreshModelsResult type',
  'export interface RefreshModelsResult {',
);

replaceExact(
  elementPath,
  `  #modelRun: RuntimeModels | null = null;
  #modelCache: ModelCache | null = null;`,
  `  #modelRun: RuntimeModels | null = null;
  readonly #refreshRuns = new Set<{ rows: Set<number>; run: RuntimeModels }>();
  #modelCache: ModelCache | null = null;`,
  'element #refreshRuns set',
  'readonly #refreshRuns = new Set',
);

replaceExact(
  elementPath,
  `    this.#modelRun?.abort();
    this.#modelRun = null;
    this.#pulseDispose = null;`,
  `    this.#modelRun?.abort();
    this.#modelRun = null;
    for (const entry of this.#refreshRuns) entry.run.abort();
    this.#refreshRuns.clear();
    this.#pulseDispose = null;`,
  'element unload abort refreshRuns',
  'for (const entry of this.#refreshRuns) entry.run.abort();',
);

replaceExact(
  elementPath,
  `  #startModels(loaded: Loaded): void {
    this.#modelRun?.abort();
    this.#modelRun = null;
    const { model, materials } = loaded;
    const removed = model.bodies.clearModels();
    for (const batch of removed) materials.release(batch.mesh);
    if (removed.length) this.#modelsChanged(loaded);
    if (!this.#modelSources.length) return;
    this.#modelCache ??= new ModelCache();
    const run: RuntimeModels = new RuntimeModels({
      model,
      sources: this.#modelSources,
      cache: this.#modelCache,
      memory: this.#modelMemory,
      apply: (key, geometry, rows, matrices) => {
        if (this.#modelRun !== run) return;
        const removed = model.bodies.removeModel(key);
        for (const batch of model.bodies.setModel(key, geometry.parts, rows, matrices)) {
          materials.component(batch.mesh, batch.mesh.material as Material);
        }
        // Released after the new batches took their materials, which may be the same.
        for (const batch of removed) materials.release(batch.mesh);
      },
      report: (status) => {
        if (this.#modelRun !== run) return;
        this.#modelsChanged(loaded);
        const type = status.complete ? 'bui-model-done' : 'bui-model-progress';
        this.#dispatch(type, structuredClone(status));
      },
    });
    this.#modelRun = run;
    void run.run();
  }`,
  `  #startModels(loaded: Loaded): void {
    this.#modelRun?.abort();
    this.#modelRun = null;
    for (const entry of this.#refreshRuns) entry.run.abort();
    this.#refreshRuns.clear();
    const { model, materials } = loaded;
    const removed = model.bodies.clearModels();
    for (const batch of removed) materials.release(batch.mesh);
    if (removed.length) this.#modelsChanged(loaded);
    if (!this.#modelSources.length) return;
    this.#modelCache ??= new ModelCache();
    const pendingRelease: ComponentBatch[] = [];
    const run: RuntimeModels = new RuntimeModels({
      model,
      sources: this.#modelSources,
      cache: this.#modelCache,
      memory: this.#modelMemory,
      apply: (key, geometry, rows, matrices) => {
        if (this.#modelRun !== run) return;
        const removedBatches = model.bodies.removeModel(key, true);
        for (const batch of model.bodies.setModel(key, geometry.parts, rows, matrices, true)) {
          materials.component(batch.mesh, batch.mesh.material as Material);
        }
        pendingRelease.push(...removedBatches);
      },
      onFlush: () => {
        if (this.#modelRun !== run) return;
        // Released after all new batches in this flush took their materials.
        if (pendingRelease.length) {
          for (const batch of pendingRelease.splice(0)) materials.release(batch.mesh);
        }
        model.bodies.syncPlaceholders();
      },
      report: (status) => {
        if (this.#modelRun !== run) return;
        this.#modelsChanged(loaded);
        const type = status.complete ? 'bui-model-done' : 'bui-model-progress';
        this.#dispatch(type, structuredClone(status));
      },
    });
    this.#modelRun = run;
    void run.run();
  }

  /**
   * Updates the transform of already-mounted runtime models in-place without clearing or
   * re-resolving the board. Returns false if any component lacks a mounted runtime model.
   */
  updateComponentModelTransform(
    componentIds: readonly string[],
    transform?: ModelTransform,
  ): boolean {
    const loaded = this.#loaded;
    if (!loaded || componentIds.length === 0) return false;
    const { model } = loaded;
    const matricesByRow = new Map<number, Matrix4>();
    const localMatrix = transformMatrix(transform);
    for (const id of componentIds) {
      const row = model.componentRow(id);
      if (row === undefined) return false;
      const node = model.bodies.nodeMatrix(row);
      if (!node) return false;
      matricesByRow.set(row, node.clone().multiply(localMatrix));
    }
    if (matricesByRow.size === 0) return false;
    if (!model.bodies.updateComponentTransforms(matricesByRow)) return false;
    model.updateBounds();
    this.#renderer?.setBounds(model.bounds);
    this.#widgetBoxes.clear();
    if (this.#silkscreenLabelsVisible) {
      this.#rebuildSilkscreenLabels(loaded);
    }
    this.#visibility++;
    this.#requestRender();
    return true;
  }

  /**
   * Re-resolves and replaces runtime models for only the specified component IDs without
   * clearing or re-resolving unrelated components on the board.
   */
  async refreshComponentModels(componentIds: readonly string[]): Promise<RefreshModelsResult> {
    const started = performance.now();
    const loaded = this.#loaded;
    if (!loaded || componentIds.length === 0) {
      return { updated: 0, loaded: 0, cleared: 0, failed: 0, ms: 0, errors: [] };
    }
    const { model, materials } = loaded;
    const rowSet = new Set<number>();
    for (const id of componentIds) {
      const row = model.componentRow(id);
      if (row !== undefined && model.bodies.replaceable(row)) rowSet.add(row);
    }
    if (rowSet.size === 0) {
      return { updated: 0, loaded: 0, cleared: 0, failed: 0, ms: performance.now() - started, errors: [] };
    }
    const rows = [...rowSet];
    this.#modelRun?.skipRows(rows);
    for (const entry of [...this.#refreshRuns]) {
      const overlap: number[] = [];
      for (const row of rows) {
        if (entry.rows.delete(row)) overlap.push(row);
      }
      if (overlap.length) {
        entry.run.skipRows(overlap);
        if (entry.rows.size === 0) {
          entry.run.abort();
          this.#refreshRuns.delete(entry);
        }
      }
    }
    if (!this.#modelSources.length) {
      const { added, removed } = model.bodies.detachRows(rowSet, false);
      for (const batch of added) materials.component(batch.mesh, batch.mesh.material as Material);
      for (const batch of removed) materials.release(batch.mesh);
      this.#modelsChanged(loaded);
      return {
        updated: rows.length,
        loaded: 0,
        cleared: rows.length,
        failed: 0,
        ms: performance.now() - started,
        errors: [],
      };
    }
    this.#modelCache ??= new ModelCache();
    let cleared = 0;
    const pendingRelease: ComponentBatch[] = [];
    const entry = { rows: new Set<number>(rows), run: null as unknown as RuntimeModels };
    const run = new RuntimeModels({
      model,
      sources: this.#modelSources,
      cache: this.#modelCache,
      memory: this.#modelMemory,
      rows,
      prune: false,
      apply: (key, geometry, batchRows, matrices) => {
        if (this.#loaded !== loaded || run.signal.aborted) return;
        const { added, removed } = model.bodies.attachRows(key, geometry.parts, batchRows, matrices, true);
        for (const batch of added) materials.component(batch.mesh, batch.mesh.material as Material);
        pendingRelease.push(...removed);
      },
      onUnmatched: (unmatchedRows) => {
        if (this.#loaded !== loaded || run.signal.aborted) return;
        const toDetach = new Set<number>(unmatchedRows);
        cleared += toDetach.size;
        const { added, removed } = model.bodies.detachRows(toDetach, true);
        for (const batch of added) materials.component(batch.mesh, batch.mesh.material as Material);
        pendingRelease.push(...removed);
      },
      onFlush: () => {
        if (this.#loaded !== loaded || run.signal.aborted) return;
        if (pendingRelease.length) {
          for (const batch of pendingRelease.splice(0)) materials.release(batch.mesh);
        }
        model.bodies.syncPlaceholders();
      },
      report: () => {
        if (this.#loaded !== loaded || run.signal.aborted) return;
        this.#modelsChanged(loaded);
      },
    });
    entry.run = run;
    this.#refreshRuns.add(entry);
    try {
      await run.run();
    } finally {
      this.#refreshRuns.delete(entry);
      if (pendingRelease.length) {
        for (const batch of pendingRelease.splice(0)) materials.release(batch.mesh);
      }
    }
    return {
      updated: rows.length,
      loaded: run.status.loaded,
      cleared,
      failed: run.status.failureCount,
      ms: performance.now() - started,
      errors: run.status.failures.map((f) => ({
        component: f.component,
        source: f.source,
        message: f.message,
      })),
    };
  }`,
  'element #startModels deferred filter, updateComponentModelTransform, and refreshComponentModels',
  'updateComponentModelTransform(',
);
}
