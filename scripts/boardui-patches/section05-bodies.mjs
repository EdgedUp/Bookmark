// @boardui/viewer patch section 5 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection05(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 5. bodies.ts — in-place transform updates and incremental per-row attach/detach
replaceExact(
  bodiesPath,
  `  get rows(): Uint32Array {
    return this.#rows.subarray(0, this.mesh.count);
  }`,
  `  get rows(): Uint32Array {
    return this.#rows.subarray(0, this.mesh.count);
  }

  get allRows(): Uint32Array {
    return this.#allRows;
  }

  get allMatrices(): Float32Array {
    return this.#allMatrices;
  }

  updateRowMatrices(matricesByRow: ReadonlyMap<number, Matrix4>): boolean {
    let updated = false;
    const instanceArray = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.#allRows.length; i++) {
      const row = this.#allRows[i] as number;
      const next = matricesByRow.get(row);
      if (!next) continue;
      next.toArray(this.#allMatrices, i * 16);
      updated = true;
    }
    let drawnUpdated = false;
    for (let d = 0; d < this.mesh.count; d++) {
      const row = this.#rows[d] as number;
      const next = matricesByRow.get(row);
      if (!next) continue;
      next.toArray(instanceArray, d * 16);
      drawnUpdated = true;
    }
    if (drawnUpdated) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.#update();
    }
    return updated;
  }

  updateBoundsForRows(bounds: Box3[], matricesByRow: ReadonlyMap<number, Matrix4>): void {
    const geometry = this.mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = new Box3();
    for (let i = 0; i < this.#allRows.length; i++) {
      const row = this.#allRows[i] as number;
      const next = matricesByRow.get(row);
      if (!next) continue;
      box.copy(geometry.boundingBox as Box3).applyMatrix4(next);
      bounds[row]?.union(box);
    }
  }`,
  'bodies InstancedBatch in-place matrix helpers',
  'updateRowMatrices(matricesByRow',
);

replaceExact(
  bodiesPath,
  `  addBounds(bounds: Box3[]): void {
    const { mesh } = this;
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();`,
  `  addBounds(bounds: Box3[]): void {
    const { mesh } = this;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();`,
  'bodies InstancedBatch guard boundingBox recompute',
  'const geometry = mesh.geometry;\n    if (!geometry.boundingBox) geometry.computeBoundingBox();',
);

replaceExact(
  bodiesPath,
  `  readonly #modelBatches = new Map<string, InstancedBatch[]>();`,
  `  readonly #modelBatches = new Map<string, InstancedBatch[]>();
  readonly #modelParts = new Map<string, readonly { geometry: BufferGeometry; material: Material }[]>();`,
  'bodies ComponentBodies #modelParts map',
  'readonly #modelParts = new Map',
);

replaceExact(
  bodiesPath,
  `  /** World matrix of a component's node, or \`null\` if the component has no node. */
  nodeMatrix(row: number): Matrix4 | null {
    return this.#nodeMatrices[row] ?? null;
  }

  /**
   * Shows a runtime model on components, replacing their placeholder bodies, and any batches of
   * the same key shown before.
   *
   * @param matrices Each instance's world matrix (node and model transform).
   * @returns The new batches (one per part); their meshes have the parts' materials.
   */
  setModel(
    key: string,
    parts: readonly { geometry: BufferGeometry; material: Material }[],
    rows: Uint32Array,
    matrices: readonly Matrix4[],
  ): ComponentBatch[] {
    this.removeModel(key);
    const batches = parts.map(
      ({ geometry, material }) =>
        new InstancedBatch(geometry, material, rows, matrices, this.#texelOffset),
    );
    for (const row of rows) {
      this.#modelKeys[row] = key;
      this.#modelBounds[row]?.makeEmpty();
    }
    for (const batch of batches) {
      batch.addBounds(this.#modelBounds);
      this.#models.add(batch.mesh);
    }
    this.#modelBatches.set(key, batches);
    this.#filter();
    return batches;
  }

  /**
   * Removes the runtime model of a key, showing the placeholders again.
   *
   * @returns The removed batches, disposed; the caller releases their materials. The parts'
   *   geometry is shared with other loads of the model, so it is not disposed.
   */
  removeModel(key: string): ComponentBatch[] {
    const batches = this.#modelBatches.get(key);
    if (!batches) return [];
    this.#modelBatches.delete(key);
    for (const batch of batches) {
      this.#models.remove(batch.mesh);
      batch.dispose();
      for (const row of batch.rows) {
        if (this.#modelKeys[row] === key) this.#modelKeys[row] = undefined;
      }
    }
    this.#filter();
    return batches;
  }`,
  `  /** World matrix of a component's node, or \`null\` if the component has no node. */
  nodeMatrix(row: number): Matrix4 | null {
    return this.#nodeMatrices[row] ?? null;
  }

  /** Current runtime model key mounted for a row, if any. */
  modelKey(row: number): string | undefined {
    return this.#modelKeys[row];
  }

  /** Re-filters placeholder visibility after one or more deferred model updates. */
  syncPlaceholders(): void {
    this.#filter();
  }

  /**
   * Updates instance transforms in-place for rows that already have mounted runtime models.
   * Returns false without modifying anything if any requested row lacks a mounted model.
   */
  updateComponentTransforms(matricesByRow: ReadonlyMap<number, Matrix4>): boolean {
    if (matricesByRow.size === 0) return true;
    const byKey = new Map<string, Map<number, Matrix4>>();
    for (const [row, matrix] of matricesByRow) {
      const key = this.#modelKeys[row];
      if (key === undefined || !this.#modelBatches.has(key)) return false;
      let group = byKey.get(key);
      if (!group) {
        group = new Map();
        byKey.set(key, group);
      }
      group.set(row, matrix);
    }
    for (const [key, subMap] of byKey) {
      const batches = this.#modelBatches.get(key);
      if (!batches) return false;
      for (const row of subMap.keys()) this.#modelBounds[row]?.makeEmpty();
      for (const batch of batches) {
        batch.updateRowMatrices(subMap);
        batch.updateBoundsForRows(this.#modelBounds, subMap);
      }
    }
    return true;
  }

  /**
   * Removes specific rows from whichever runtime model key currently owns them without
   * disturbing unrelated models or unrelated rows sharing the same model.
   */
  detachRows(
    rowsToDetach: ReadonlySet<number>,
    deferFilter = false,
  ): { added: ComponentBatch[]; removed: ComponentBatch[] } {
    const added: ComponentBatch[] = [];
    const removed: ComponentBatch[] = [];
    if (rowsToDetach.size === 0) return { added, removed };
    const affectedKeys = new Set<string>();
    for (const row of rowsToDetach) {
      const key = this.#modelKeys[row];
      if (key !== undefined) affectedKeys.add(key);
    }
    for (const key of affectedKeys) {
      const batches = this.#modelBatches.get(key);
      const parts = this.#modelParts.get(key);
      const first = batches?.[0];
      if (!first) continue;
      const keptRows: number[] = [];
      const keptMatrices: Matrix4[] = [];
      const allRows = first.allRows;
      const allMatrices = first.allMatrices;
      for (let i = 0; i < allRows.length; i++) {
        const row = allRows[i] as number;
        if (rowsToDetach.has(row)) continue;
        keptRows.push(row);
        keptMatrices.push(new Matrix4().fromArray(allMatrices, i * 16));
      }
      removed.push(...this.removeModel(key, true));
      if (keptRows.length > 0 && parts) {
        added.push(...this.setModel(key, parts, Uint32Array.from(keptRows), keptMatrices, true));
      }
    }
    if (!deferFilter) this.#filter();
    return { added, removed };
  }

  /**
   * Attaches or replaces runtime model instances for specific rows, preserving other rows
   * already mounted under \`key\` and detaching those rows from any previous keys.
   */
  attachRows(
    key: string,
    parts: readonly { geometry: BufferGeometry; material: Material }[],
    rows: Uint32Array,
    matrices: readonly Matrix4[],
    deferFilter = false,
  ): { added: ComponentBatch[]; removed: ComponentBatch[] } {
    const added: ComponentBatch[] = [];
    const removed: ComponentBatch[] = [];
    const rowsSet = new Set<number>(rows);
    const otherKeys = new Set<string>();
    for (const row of rowsSet) {
      const prevKey = this.#modelKeys[row];
      if (prevKey !== undefined && prevKey !== key) otherKeys.add(prevKey);
    }
    if (otherKeys.size > 0) {
      const rowsForOtherKeys = new Set<number>();
      for (const row of rowsSet) {
        const prevKey = this.#modelKeys[row];
        if (prevKey !== undefined && otherKeys.has(prevKey)) rowsForOtherKeys.add(row);
      }
      const detached = this.detachRows(rowsForOtherKeys, true);
      added.push(...detached.added);
      removed.push(...detached.removed);
    }
    const existingBatches = this.#modelBatches.get(key);
    const first = existingBatches?.[0];
    if (first) {
      const mergedRows: number[] = [];
      const mergedMatrices: Matrix4[] = [];
      const allRows = first.allRows;
      const allMatrices = first.allMatrices;
      for (let i = 0; i < allRows.length; i++) {
        const row = allRows[i] as number;
        if (rowsSet.has(row)) continue;
        mergedRows.push(row);
        mergedMatrices.push(new Matrix4().fromArray(allMatrices, i * 16));
      }
      for (let i = 0; i < rows.length; i++) {
        mergedRows.push(rows[i] as number);
        mergedMatrices.push(matrices[i] as Matrix4);
      }
      removed.push(...this.removeModel(key, true));
      added.push(...this.setModel(key, parts, Uint32Array.from(mergedRows), mergedMatrices, true));
    } else {
      added.push(...this.setModel(key, parts, rows, matrices, true));
    }
    if (!deferFilter) this.#filter();
    return { added, removed };
  }

  /**
   * Shows a runtime model on components, replacing their placeholder bodies, and any batches of
   * the same key shown before.
   *
   * @param matrices Each instance's world matrix (node and model transform).
   * @returns The new batches (one per part); their meshes have the parts' materials.
   */
  setModel(
    key: string,
    parts: readonly { geometry: BufferGeometry; material: Material }[],
    rows: Uint32Array,
    matrices: readonly Matrix4[],
    deferFilter = false,
  ): ComponentBatch[] {
    this.removeModel(key, true);
    const batches = parts.map(
      ({ geometry, material }) =>
        new InstancedBatch(geometry, material, rows, matrices, this.#texelOffset),
    );
    for (const row of rows) {
      this.#modelKeys[row] = key;
      this.#modelBounds[row]?.makeEmpty();
    }
    for (const batch of batches) {
      batch.addBounds(this.#modelBounds);
      this.#models.add(batch.mesh);
    }
    this.#modelBatches.set(key, batches);
    this.#modelParts.set(key, parts);
    if (!deferFilter) this.#filter();
    return batches;
  }

  /**
   * Removes the runtime model of a key, showing the placeholders again.
   *
   * @returns The removed batches, disposed; the caller releases their materials. The parts'
   *   geometry is shared with other loads of the model, so it is not disposed.
   */
  removeModel(key: string, deferFilter = false): ComponentBatch[] {
    const batches = this.#modelBatches.get(key);
    if (!batches) return [];
    this.#modelBatches.delete(key);
    this.#modelParts.delete(key);
    for (const batch of batches) {
      this.#models.remove(batch.mesh);
      batch.dispose();
      for (const row of batch.allRows) {
        if (this.#modelKeys[row] === key) this.#modelKeys[row] = undefined;
      }
    }
    if (!deferFilter) this.#filter();
    return batches;
  }`,
  'bodies ComponentBodies transform and partial refresh API',
  'updateComponentTransforms(matricesByRow',
);
}
