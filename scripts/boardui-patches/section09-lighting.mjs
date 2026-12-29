// @boardui/viewer patch section 9 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import fs from 'node:fs';
import { replaceExact } from './patchUtils.mjs';

export function applySection09(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 9. renderer.ts, element.ts, index.ts — scene lighting & glare control APIs
{
  const rendererSrc = fs.readFileSync(rendererPath, 'utf8');
  if (!rendererSrc.includes('LIGHTING_PRESETS')) {
    replaceExact(
      rendererPath,
      `  DirectionalLight,
  NeutralToneMapping,`,
      `  DirectionalLight,
  HemisphereLight,
  NeutralToneMapping,`,
      'renderer HemisphereLight import',
      '\n  HemisphereLight,\n',
    );
    replaceExact(
      rendererPath,
      `/** Serialized camera pose for shareable URLs and bookmarks. */
export interface CameraState {`,
      `/** Named lighting preset for the board viewer scene. */
export type LightingPreset = 'studio-soft' | 'matte-inspection' | 'classic' | 'dramatic';

/** Scene lighting and glare-control options. */
export interface BoardLightingOptions {
  preset?: LightingPreset;
  keyIntensity?: number;
  underIntensity?: number;
  ambientIntensity?: number;
  environmentIntensity?: number;
  exposure?: number;
}

/** Serialized camera pose for shareable URLs and bookmarks. */
export interface CameraState {`,
      'renderer LightingPreset/BoardLightingOptions types',
      'export type LightingPreset =',
    );
    replaceExact(
      rendererPath,
      `const FLIGHT_MS = 400;`,
      `const FLIGHT_MS = 400;

const LIGHTING_PRESETS: Record<LightingPreset, Required<Omit<BoardLightingOptions, 'preset'>>> = {
  'studio-soft': {
    keyIntensity: 0.72,
    underIntensity: 0.52,
    ambientIntensity: 0.95,
    environmentIntensity: 0.42,
    exposure: 1.02,
  },
  'matte-inspection': {
    keyIntensity: 0.4,
    underIntensity: 0.4,
    ambientIntensity: 1.35,
    environmentIntensity: 0.22,
    exposure: 1.0,
  },
  classic: {
    keyIntensity: 1.2,
    underIntensity: 0.9,
    ambientIntensity: 0.0,
    environmentIntensity: 1.0,
    exposure: 1.0,
  },
  dramatic: {
    keyIntensity: 1.15,
    underIntensity: 0.35,
    ambientIntensity: 0.45,
    environmentIntensity: 0.65,
    exposure: 1.05,
  },
};

const clampRange = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};`,
      'renderer LIGHTING_PRESETS and clampRange',
      'const LIGHTING_PRESETS',
    );
    replaceExact(
      rendererPath,
      `  #radius = 1;`,
      `  #radius = 1;
  #keyLight: DirectionalLight;
  #underLight: DirectionalLight;
  #ambientLight: HemisphereLight;
  #lighting: Required<BoardLightingOptions> = {
    preset: 'studio-soft',
    ...LIGHTING_PRESETS['studio-soft'],
  };`,
      'renderer lighting fields',
      '#ambientLight: HemisphereLight;',
    );
    replaceExact(
      rendererPath,
      `    this.scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new DirectionalLight(0xffffff, 1.2);
    key.position.set(0.5, 1, 0.8);
    const under = new DirectionalLight(0xffffff, 0.9);
    under.position.set(-0.5, -1, -0.6);
    this.scene.add(key, under);`,
      `    // Higher PMREM blur (0.14 vs 0.04) softens overhead RoomEnvironment
    // softboxes so they don't produce harsh white glare patches on glossy masks.
    this.scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.14).texture;
    this.#keyLight = new DirectionalLight(0xffffff, this.#lighting.keyIntensity);
    this.#keyLight.position.set(0.5, 1, 0.8);
    this.#underLight = new DirectionalLight(0xffffff, this.#lighting.underIntensity);
    this.#underLight.position.set(-0.5, -1, -0.6);
    this.#ambientLight = new HemisphereLight(0xf8fafc, 0xcbd5e1, this.#lighting.ambientIntensity);
    this.scene.add(this.#keyLight, this.#underLight, this.#ambientLight);
    this.setLighting(this.#lighting);`,
      'renderer constructor lighting setup',
      'this.#ambientLight = new HemisphereLight(',
    );
    replaceExact(
      rendererPath,
      `  /** Current camera position and orbit target (world metres, Y up). */`,
      `  /** Current lighting configuration (preset + resolved intensities). */
  getLighting(): Required<BoardLightingOptions> {
    return { ...this.#lighting };
  }

  /** Updates lighting preset, ambient/key/under/IBL intensities, and exposure. */
  setLighting(options: BoardLightingOptions = {}): void {
    const presetName =
      options.preset && Object.prototype.hasOwnProperty.call(LIGHTING_PRESETS, options.preset)
        ? options.preset
        : this.#lighting.preset;
    const base =
      options.preset && Object.prototype.hasOwnProperty.call(LIGHTING_PRESETS, options.preset)
        ? LIGHTING_PRESETS[options.preset]
        : this.#lighting;
    this.#lighting = {
      preset: presetName,
      keyIntensity: clampRange(options.keyIntensity, 0, 2.5, base.keyIntensity),
      underIntensity: clampRange(options.underIntensity, 0, 2.5, base.underIntensity),
      ambientIntensity: clampRange(options.ambientIntensity, 0, 2.5, base.ambientIntensity),
      environmentIntensity: clampRange(options.environmentIntensity, 0, 1.5, base.environmentIntensity),
      exposure: clampRange(options.exposure, 0.5, 1.8, base.exposure),
    };
    this.#keyLight.intensity = this.#lighting.keyIntensity;
    this.#underLight.intensity = this.#lighting.underIntensity;
    this.#ambientLight.intensity = this.#lighting.ambientIntensity;
    if ('environmentIntensity' in this.scene) {
      (this.scene as unknown as { environmentIntensity: number }).environmentIntensity =
        this.#lighting.environmentIntensity;
    }
    this.renderer.toneMappingExposure = this.#lighting.exposure;
    this.requestRender();
  }

  /** Current camera position and orbit target (world metres, Y up). */`,
      'renderer getLighting/setLighting methods',
      'getLighting(): Required<BoardLightingOptions> {',
    );
  } else {
    console.log('Already patched (renderer lighting) in renderer.ts');
  }

  const elementSrc = fs.readFileSync(elementPath, 'utf8');
  if (!elementSrc.includes('setLighting(')) {
    replaceExact(
      elementPath,
      `import {
  BoardRenderer,
  type CameraState,`,
      `import {
  type BoardLightingOptions,
  BoardRenderer,
  type CameraState,`,
      'element BoardLightingOptions import',
      'type BoardLightingOptions,',
    );
    replaceExact(
      elementPath,
      `  #appearance: BoardAppearanceOptions = {};`,
      `  #appearance: BoardAppearanceOptions = {};
  #lighting: BoardLightingOptions = {};`,
      'element #lighting field',
      '#lighting: BoardLightingOptions = {};',
    );
    replaceExact(
      elementPath,
      `        renderer.autoRotate = this.#autoRotate;`,
      `        renderer.autoRotate = this.#autoRotate;
        if (Object.keys(this.#lighting).length) renderer.setLighting(this.#lighting);`,
      'element connectedCallback lighting restore',
      'renderer.setLighting(this.#lighting);',
    );
    replaceExact(
      elementPath,
      `  /** Layer explode factor in 0..1. */`,
      `  /** Current scene lighting options (preset, ambient/key/under/IBL intensity, exposure). */
  get lighting(): BoardLightingOptions {
    return this.#renderer ? this.#renderer.getLighting() : { ...this.#lighting };
  }

  /** Applies scene lighting and glare-control overrides immediately. */
  setLighting(options: BoardLightingOptions): void {
    this.#lighting = { ...this.#lighting, ...options };
    this.#renderer?.setLighting(options);
  }

  /** Layer explode factor in 0..1. */`,
      'element lighting getter and setLighting()',
      'setLighting(options: BoardLightingOptions): void {',
    );
  } else {
    console.log('Already patched (element lighting) in element.ts');
  }

  const indexSrc = fs.readFileSync(indexPath, 'utf8');
  if (!indexSrc.includes('BoardLightingOptions')) {
    replaceExact(
      indexPath,
      `export type { CameraState, CapturePngOptions, RenderStats } from './renderer.js';`,
      `export type {
  BoardLightingOptions,
  CameraState,
  CapturePngOptions,
  LightingPreset,
  RenderStats,
} from './renderer.js';`,
      'index lighting type re-exports',
      'LightingPreset,',
    );
  } else {
    console.log('Already patched (index lighting exports) in index.ts');
  }
}
}
