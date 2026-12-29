// @boardui/viewer patch section 1 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection01(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 1. renderer.ts — CameraState get/set, renderSync(), capturePng()
replaceExact(
  rendererPath,
  `import {
  type Box3,
  DirectionalLight,
  NeutralToneMapping,`,
  `import {
  type Box3,
  Color,
  DirectionalLight,
  NeutralToneMapping,`,
  'renderer Color import',
  'type Box3,\n  Color,',
);

replaceExact(
  rendererPath,
  `/** Rendering statistics of the last frame. */
export interface RenderStats {`,
  `/** Serialized camera pose for shareable URLs and bookmarks. */
export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
}

/** Options for synchronous high-resolution PNG screenshots. */
export interface CapturePngOptions {
  transparent?: boolean;
  scale?: number;
  background?: string;
  /** Include caller-mounted scene overlays (default false for clean captures). */
  includeOverlays?: boolean;
}

/** Rendering statistics of the last frame. */
export interface RenderStats {`,
  'renderer CameraState/CapturePngOptions types',
  'export interface CapturePngOptions {',
);

replaceExact(
  rendererPath,
  `  /** Statistics of the last rendered frame. */
  stats(): RenderStats {`,
  `  /** Current camera position and orbit target (world metres, Y up). */
  getCameraState(): CameraState {
    const p = this.camera.position;
    const t = this.controls.target;
    return {
      position: [p.x, p.y, p.z],
      target: [t.x, t.y, t.z],
    };
  }

  /** Moves the camera directly to a saved pose. */
  setCameraState(state: CameraState, animate = false): void {
    const toPosition = new Vector3(state.position[0], state.position[1], state.position[2]);
    const toTarget = new Vector3(state.target[0], state.target[1], state.target[2]);
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduced) {
      this.#flight = {
        start: performance.now(),
        fromTarget: this.controls.target.clone(),
        fromPosition: this.camera.position.clone(),
        toTarget,
        toPosition,
      };
    } else {
      this.#flight = null;
      this.controls.target.copy(toTarget);
      this.camera.position.copy(toPosition);
    }
    this.controls.update();
    this.requestRender();
  }

  /** Renders a frame synchronously without waiting for requestAnimationFrame. */
  renderSync(): void {
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.camera.near = Math.max(distance / 100, 1e-6);
    this.camera.far = distance + 4 * this.#radius;
    this.camera.updateProjectionMatrix();
    this.#beforeRender(performance.now());
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    this.#frames++;
  }

  /** Captures the current view as a PNG data URL with optional transparency and scale (1..3). */
  capturePng(options: CapturePngOptions = {}): string {
    const scale = Math.max(1, Math.min(3, Number(options.scale ?? 1) || 1));
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevBackground = this.scene.background;
    const width = this.#canvas.clientWidth;
    const height = this.#canvas.clientHeight;
    try {
      this.scene.background = options.transparent
        ? null
        : options.background
          ? new Color(options.background)
          : prevBackground;
      if (width > 0 && height > 0 && scale !== 1) {
        this.renderer.setPixelRatio(Math.min(4, prevPixelRatio * scale));
        this.renderer.setSize(width, height, false);
      }
      this.renderSync();
      return this.#canvas.toDataURL('image/png');
    } finally {
      this.scene.background = prevBackground;
      if (width > 0 && height > 0 && scale !== 1) {
        this.renderer.setPixelRatio(prevPixelRatio);
        this.renderer.setSize(width, height, false);
      }
      this.requestRender();
    }
  }

  /** Statistics of the last rendered frame. */
  stats(): RenderStats {`,
  'renderer camera/capture methods',
  'getCameraState(): CameraState {',
);
}
