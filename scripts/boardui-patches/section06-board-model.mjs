// @boardui/viewer patch section 6 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection06(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 6. board-model.ts — componentRow lookup
replaceExact(
  boardModelPath,
  `  /** A component's BOM attributes by name (spec §8.2, profile 0.8); \`{}\` if it has none. */
  componentAttributes(row: number): Record<string, string> {
    return this.#attributes(row) ?? {};
  }`,
  `  /** Component table row index for a component ID, or \`undefined\` if unknown. */
  componentRow(id: string): number | undefined {
    return this.#rows.component.get(id);
  }

  /** A component's BOM attributes by name (spec §8.2, profile 0.8); \`{}\` if it has none. */
  componentAttributes(row: number): Record<string, string> {
    return this.#attributes(row) ?? {};
  }`,
  'board-model componentRow helper',
  'componentRow(id: string)',
);
}
