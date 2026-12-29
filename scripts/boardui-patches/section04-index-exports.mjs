// @boardui/viewer patch section 4 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection04(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 4. index.ts — export new types
replaceExact(
  indexPath,
  `export type { RenderStats } from './renderer.js';`,
  `export type { ExplodeLayerOffset, RefreshModelsResult, WorldBounds } from './element.js';
export type {
  BoardAppearanceOptions,
  ClippingPlaneConfig,
  PadFinishPreset,
  SilkscreenPreset,
  SolderMaskFinish,
  SolderMaskPreset,
} from './materials.js';
export type { CameraState, CapturePngOptions, RenderStats } from './renderer.js';`,
  'index type re-exports',
  'CapturePngOptions',
);
}
