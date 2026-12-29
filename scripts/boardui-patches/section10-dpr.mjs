// @boardui/viewer patch section 10 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import { replaceExact } from './patchUtils.mjs';

export function applySection10(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 10. renderer.ts — DPR cap 1.5 idle, dynamic 1.0 while orbiting/flying/auto-rotating
replaceExact(
  rendererPath,
  `const FLIGHT_MS = 400;`,
  `const FLIGHT_MS = 400;
/** Idle pixel-ratio cap: DPR 2-3 displays otherwise cost 4-9x fragments. */
const MAX_PIXEL_RATIO = 1.5;
/** Pixel ratio while orbiting/flying/auto-rotating; restored on settle. */
const INTERACTION_PIXEL_RATIO = 1;
const cappedPixelRatio = (interacting: boolean): number =>
  Math.min(globalThis.devicePixelRatio ?? 1, interacting ? INTERACTION_PIXEL_RATIO : MAX_PIXEL_RATIO);`,
  'renderer DPR cap constants',
  'const MAX_PIXEL_RATIO = 1.5;',
);
replaceExact(
  rendererPath,
  `  #flight: Flight | null = null;`,
  `  #flight: Flight | null = null;
  #interacting = false;
  #pixelRatioRestore: ReturnType<typeof setTimeout> | undefined;`,
  'renderer interaction state',
  '#pixelRatioRestore: ReturnType<typeof setTimeout>',
);
replaceExact(
  rendererPath,
  `    this.controls.addEventListener('change', () => this.requestRender());`,
  `    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => this.#setInteracting(true));
    this.controls.addEventListener('end', () => this.#setInteracting(false));`,
  'renderer orbit start/end listeners',
  'this.#setInteracting(true)',
);
replaceExact(
  rendererPath,
  `    renderer.setPixelRatio(globalThis.devicePixelRatio ?? 1);`,
  `    renderer.setPixelRatio(cappedPixelRatio(false));`,
  'renderer capped initial pixel ratio',
  'renderer.setPixelRatio(cappedPixelRatio(false));',
);
replaceExact(
  rendererPath,
  `  /** Matches the drawing buffer to the canvas's CSS size. */`,
  `  #applyPixelRatio(): void {
    const ratio = cappedPixelRatio(this.#interacting || !!this.#flight || this.controls.autoRotate);
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      const w = this.#canvas.clientWidth;
      const h = this.#canvas.clientHeight;
      if (w && h) this.renderer.setSize(w, h, false);
    }
  }

  #setInteracting(on: boolean): void {
    clearTimeout(this.#pixelRatioRestore);
    if (on) {
      this.#interacting = true;
      this.#applyPixelRatio();
    } else {
      this.#pixelRatioRestore = setTimeout(() => {
        this.#interacting = false;
        this.#applyPixelRatio();
        this.requestRender();
      }, 180);
    }
    this.requestRender();
  }

  /** Matches the drawing buffer to the canvas's CSS size. */`,
  'renderer dynamic pixel ratio methods',
  '#setInteracting(on: boolean): void {',
);
replaceExact(
  rendererPath,
  `    again = this.controls.update() || this.controls.autoRotate || again;`,
  `    again = this.controls.update() || this.controls.autoRotate || again;
    this.#applyPixelRatio();`,
  'renderer per-frame pixel ratio',
  'again = this.controls.update() || this.controls.autoRotate || again;\n    this.#applyPixelRatio();',
);
replaceExact(
  rendererPath,
  `    cancelAnimationFrame(this.#frame);`,
  `    clearTimeout(this.#pixelRatioRestore);
    cancelAnimationFrame(this.#frame);`,
  'renderer clear pixel ratio timer in dispose',
  'clearTimeout(this.#pixelRatioRestore);',
);
}
