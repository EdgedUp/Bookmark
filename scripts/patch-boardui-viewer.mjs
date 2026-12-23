#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const buildDir = process.argv[2] ? path.resolve(process.argv[2]) : '/tmp/boardui-build';
const viewerSrc = path.join(buildDir, 'packages', 'viewer', 'src');

if (!fs.existsSync(viewerSrc)) {
  throw new Error(`Viewer source directory not found: ${viewerSrc}`);
}

function replaceExact(filePath, target, replacement, label) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (raw.includes(replacement)) {
    console.log(`Already patched (${label}) in ${path.basename(filePath)}`);
    return;
  }
  if (!raw.includes(target)) {
    throw new Error(`Patch target not found (${label}) in ${filePath}`);
  }
  fs.writeFileSync(filePath, raw.replace(target, replacement), 'utf8');
  console.log(`Patched (${label}) in ${path.basename(filePath)}`);
}

// 1. renderer.ts — CameraState get/set, renderSync(), capturePng()
const rendererPath = path.join(viewerSrc, 'renderer.ts');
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
}

/** Rendering statistics of the last frame. */
export interface RenderStats {`,
  'renderer CameraState/CapturePngOptions types',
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
);

// 2. materials.ts — MeshPhysicalNodeMaterial finish/mask/silkscreen presets, fiberglass weave bump, TSL clipping
const materialsPath = path.join(viewerSrc, 'materials.ts');
const newMaterialsTs = `/**
 * Board materials: the asset's materials as node materials, plus a TSL graph that reads the
 * element state texture (see \`state.ts\`), optional PBR realism overrides (soldermask clearcoat,
 * ENIG/HASL/Silver/OSP pad finishes, silkscreen ink, fiberglass weave bump), and a shared TSL
 * cross-section clipping plane. The same graph runs on WebGPU and on WebGL2.
 */
import {
  CanvasTexture,
  Color,
  DataTexture,
  type Material,
  type Mesh,
  NearestFilter,
  RepeatWrapping,
  Vector3,
} from 'three';
import {
  attribute,
  bumpMap,
  dot,
  float,
  int,
  ivec2,
  materialColor,
  materialEmissive,
  materialMetalness,
  mix,
  positionLocal,
  positionWorld,
  texture as tslTexture,
  textureLoad,
  uniform,
  varying,
  vec4,
} from 'three/tsl';
import {
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  type Node,
  type NodeMaterial,
  StandardNodeLibrary,
} from 'three/webgpu';
import { type ElementState, HIDDEN_ALPHA, STATE_ATTRIBUTE } from './state.js';

/** Opacity of board materials in x-ray mode. Tinted elements stay more opaque. */
export const XRAY_OPACITY = 0.15;
/** Opacity of copper in x-ray mode: x-ray is for seeing the copper of both sides. */
export const XRAY_COPPER_OPACITY = 0.6;
/** Share of the tint colour added as emission, so tints show on metal and in shadow. */
const TINT_GLOW = 0.35;

export type SolderMaskPreset =
  | 'original'
  | 'green'
  | 'matte-black'
  | 'blue'
  | 'red'
  | 'white'
  | 'purple'
  | 'yellow';

export type SolderMaskFinish = 'glossy' | 'satin' | 'matte';

export type PadFinishPreset = 'original' | 'enig' | 'hasl' | 'silver' | 'osp';

export type SilkscreenPreset = 'original' | 'white' | 'black' | 'yellow';

export interface BoardAppearanceOptions {
  solderMaskPreset?: SolderMaskPreset;
  solderMaskColor?: string;
  solderMaskFinish?: SolderMaskFinish;
  solderMaskOpacity?: number;
  padFinish?: PadFinishPreset;
  silkscreenColor?: SilkscreenPreset;
  fiberglassWeave?: boolean;
}

export interface ClippingPlaneConfig {
  axis: 'x' | 'y' | 'z';
  position: number;
  flip?: boolean;
}

const SOLDER_MASK_COLORS: Readonly<Record<Exclude<SolderMaskPreset, 'original'>, string>> = {
  green: '#186A3B',
  'matte-black': '#16191F',
  blue: '#144482',
  red: '#8F1D24',
  white: '#E8ECEF',
  purple: '#4A236A',
  yellow: '#B78C14',
};

const PAD_FINISH_PRESETS: Readonly<
  Record<
    Exclude<PadFinishPreset, 'original'>,
    { color: string; metalness: number; roughness: number; clearcoat: number }
  >
> = {
  enig: { color: '#D4AF37', metalness: 0.94, roughness: 0.18, clearcoat: 0.15 },
  hasl: { color: '#C0C0C0', metalness: 0.86, roughness: 0.35, clearcoat: 0.1 },
  silver: { color: '#E2E8F0', metalness: 0.95, roughness: 0.15, clearcoat: 0.15 },
  osp: { color: '#C87544', metalness: 0.88, roughness: 0.26, clearcoat: 0.12 },
};

const SILKSCREEN_COLORS: Readonly<Record<Exclude<SilkscreenPreset, 'original'>, string>> = {
  white: '#F8FAFC',
  black: '#111827',
  yellow: '#FACC15',
};

const MASK_FINISH_PARAMS: Readonly<
  Record<SolderMaskFinish, { clearcoat: number; clearcoatRoughness: number; roughness: number }>
> = {
  glossy: { clearcoat: 0.92, clearcoatRoughness: 0.08, roughness: 0.22 },
  satin: { clearcoat: 0.45, clearcoatRoughness: 0.35, roughness: 0.45 },
  matte: { clearcoat: 0.06, clearcoatRoughness: 0.8, roughness: 0.84 },
};

const DEFAULT_APPEARANCE: Required<Omit<BoardAppearanceOptions, 'solderMaskColor'>> = {
  solderMaskPreset: 'original',
  solderMaskFinish: 'glossy',
  solderMaskOpacity: 0.82,
  padFinish: 'original',
  silkscreenColor: 'original',
  fiberglassWeave: true,
};

function createFiberglassWeaveTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(256, 256);
  const d = img.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      // Basket-weave FR-4 glass fiber height pattern
      const u = (x / 256) * Math.PI * 16;
      const v = (y / 256) * Math.PI * 16;
      const warp = Math.sin(u) * 0.5 + 0.5;
      const weft = Math.sin(v) * 0.5 + 0.5;
      const cell = ((Math.floor(x / 16) + Math.floor(y / 16)) & 1) === 0;
      const h = cell ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
      const val = Math.max(0, Math.min(255, Math.round(90 + h * 155)));
      const i = (y * 256 + x) * 4;
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** The two variants of a shared material. */
export interface MaterialVariants {
  readonly normal: NodeMaterial;
  /** Translucent, without depth writes; the same object as {@link normal} for an overlay. */
  readonly xray: NodeMaterial;
}

/** How a mesh uses a shared material. */
interface Use {
  readonly overlay: boolean;
  /** Opacity of untinted elements in x-ray mode. */
  readonly xrayOpacity: number;
  /** Constant depth bias (\`polygonOffsetUnits\`); 0 for none. */
  readonly depthBias: number;
  /** Layer role (COPPER, SOLDERMASK, DIELECTRIC, SILKSCREEN, DRILL, COMPONENT, ...). */
  readonly role: string;
}

interface AssignedMesh {
  source: Material;
  use: Use;
  shared: Shared;
}

interface Shared {
  readonly key: string;
  readonly variants: MaterialVariants;
  /** Meshes using the variants. */
  users: number;
}

function hasAppearanceOverride(a: BoardAppearanceOptions): boolean {
  return (
    (a.solderMaskPreset !== undefined && a.solderMaskPreset !== 'original') ||
    Boolean(a.solderMaskColor) ||
    (a.solderMaskFinish !== undefined && a.solderMaskFinish !== 'glossy') ||
    (a.solderMaskOpacity !== undefined && Math.abs(a.solderMaskOpacity - 0.82) > 0.01) ||
    (a.padFinish !== undefined && a.padFinish !== 'original') ||
    (a.silkscreenColor !== undefined && a.silkscreenColor !== 'original') ||
    a.fiberglassWeave === true
  );
}

function appearanceKey(a: BoardAppearanceOptions): string {
  return [
    a.solderMaskPreset ?? 'original',
    a.solderMaskColor ?? '',
    a.solderMaskFinish ?? 'glossy',
    (a.solderMaskOpacity ?? 0.82).toFixed(2),
    a.padFinish ?? 'original',
    a.silkscreenColor ?? 'original',
    a.fiberglassWeave ? '1' : '0',
  ].join(':');
}

/** Creates and owns the materials of one loaded board, shared between its meshes. */
export class BoardMaterials {
  /** The GPU copy of {@link ElementState.data}. */
  readonly texture: DataTexture;
  readonly #state: ElementState;
  readonly #library = new StandardNodeLibrary();
  readonly #shared = new Map<string, Shared>();
  readonly #meshes = new Map<Mesh, AssignedMesh>();
  readonly #weaveTexture: CanvasTexture | null;
  readonly #clipNormal = uniform(new Vector3(0, 1, 0));
  readonly #clipConstant = uniform(0);
  readonly #clipEnabled = uniform(0);
  readonly #pulseBoost = uniform(0);
  #appearance: BoardAppearanceOptions = { ...DEFAULT_APPEARANCE };
  #xray = false;
  #uploaded = -1;

  constructor(state: ElementState) {
    this.#state = state;
    this.texture = new DataTexture(state.data, state.width, state.height);
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.#weaveTexture = createFiberglassWeaveTexture();
  }

  /** Whether the meshes have their x-ray variants. */
  get xray(): boolean {
    return this.#xray;
  }

  /** Active appearance overrides. */
  get appearance(): BoardAppearanceOptions {
    return { ...this.#appearance };
  }

  /** Number of shared materials in use (each has two variants, an overlay one). */
  get size(): number {
    return this.#shared.size;
  }

  /**
   * Gives a merged layer mesh the shared material for \`source\`.
   */
  layer(
    mesh: Mesh,
    source: Material,
    xrayOpacity = XRAY_OPACITY,
    depthBias = 0,
    role = 'OTHER',
  ): void {
    this.#assign(mesh, source, { overlay: false, xrayOpacity, depthBias, role });
  }

  /**
   * Gives a mesh the material that draws only the tinted elements of a layer mesh, in a second
   * pass after the translucent soldermask, so that tints under the mask stay visible.
   */
  overlay(mesh: Mesh, source: Material): void {
    this.#assign(mesh, source, { overlay: true, xrayOpacity: 1, depthBias: 0, role: 'OVERLAY' });
  }

  /** Gives a component batch the shared material for \`source\`. */
  component(mesh: Mesh, source: Material): void {
    this.#assign(mesh, source, {
      overlay: false,
      xrayOpacity: XRAY_OPACITY,
      depthBias: 0,
      role: 'COMPONENT',
    });
  }

  /** Updates PBR appearance overrides and rebuilds shared board materials cleanly. */
  setAppearance(options: BoardAppearanceOptions): void {
    this.#appearance = { ...this.#appearance, ...options };
    const entries = [...this.#meshes.entries()].map(([mesh, assigned]) => ({
      mesh,
      source: assigned.source,
      use: assigned.use,
    }));
    for (const { mesh } of entries) {
      this.release(mesh);
    }
    for (const { mesh, source, use } of entries) {
      this.#assign(mesh, source, use);
    }
  }

  /** Updates the shared TSL cross-section clipping plane (enabled=false disables clipping). */
  setClippingPlane(normal: Vector3, constant: number, enabled: boolean): void {
    this.#clipNormal.value.copy(normal);
    this.#clipConstant.value = constant;
    this.#clipEnabled.value = enabled ? 1 : 0;
  }

  /** Sets emissive pulse boost (0..1.2) applied to tinted elements for assembly guide mode. */
  setPulseBoost(boost: number): void {
    this.#pulseBoost.value = Math.max(0, Math.min(1.2, boost));
  }

  /** The variants a mesh uses, or \`undefined\` if it has none from this object. */
  variants(mesh: Mesh): MaterialVariants | undefined {
    return this.#meshes.get(mesh)?.shared.variants;
  }

  /**
   * Forgets a mesh, e.g. of a removed runtime model, and disposes its materials when no other
   * mesh uses them.
   */
  release(mesh: Mesh): void {
    const assigned = this.#meshes.get(mesh);
    if (!assigned) return;
    this.#meshes.delete(mesh);
    if (--assigned.shared.users > 0) return;
    this.#shared.delete(assigned.shared.key);
    assigned.shared.variants.normal.dispose();
    assigned.shared.variants.xray.dispose();
  }

  /** Makes every board material translucent, or restores it. */
  setXray(on: boolean): void {
    this.#xray = on;
    for (const [mesh, { shared }] of this.#meshes) {
      mesh.material = on ? shared.variants.xray : shared.variants.normal;
    }
  }

  /** Marks the state texture for upload if the state changed since the last call. */
  sync(): void {
    if (this.#uploaded !== this.#state.version) {
      this.#uploaded = this.#state.version;
      this.texture.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { variants } of this.#shared.values()) {
      variants.normal.dispose();
      variants.xray.dispose();
    }
    this.#shared.clear();
    this.#meshes.clear();
    this.texture.dispose();
    this.#weaveTexture?.dispose();
  }

  #assign(mesh: Mesh, source: Material, use: Use): void {
    this.release(mesh);
    const appSig = use.overlay || use.role === 'COMPONENT' ? 'base' : appearanceKey(this.#appearance);
    const key = \`\${use.overlay ? 'overlay' : \`\${use.role}|\${use.xrayOpacity}|\${use.depthBias}|\${appSig}\`}|\${materialKey(source)}\`;
    let shared = this.#shared.get(key);
    if (!shared) {
      const normal = this.#create(source, use, false);
      const xray = use.overlay ? normal : this.#create(source, use, true);
      shared = { key, variants: { normal, xray }, users: 0 };
      this.#shared.set(key, shared);
    }
    shared.users++;
    this.#meshes.set(mesh, { source, use, shared });
    mesh.material = this.#xray ? shared.variants.xray : shared.variants.normal;
  }

  #createBaseMaterial(source: Material, use: Use): NodeMaterial {
    const canUpgrade =
      !use.overlay &&
      (use.role === 'SOLDERMASK' ||
        use.role === 'COPPER' ||
        use.role === 'DRILL' ||
        use.role === 'DIELECTRIC' ||
        use.role === 'SILKSCREEN');

    if (!canUpgrade || !hasAppearanceOverride(this.#appearance)) {
      return this.#library.fromMaterial(source.clone()) as NodeMaterial;
    }

    const src = source as Material & {
      color?: Color;
      metalness?: number;
      roughness?: number;
      opacity?: number;
      transparent?: boolean;
      depthWrite?: boolean;
      side?: Material['side'];
      map?: unknown;
    };

    const mat = new MeshPhysicalNodeMaterial();
    mat.color = src.color ? src.color.clone() : new Color('#888888');
    mat.metalness = typeof src.metalness === 'number' ? src.metalness : 0;
    mat.roughness = typeof src.roughness === 'number' ? src.roughness : 0.6;
    mat.opacity = typeof src.opacity === 'number' ? src.opacity : 1;
    mat.transparent = Boolean(src.transparent);
    mat.depthWrite = src.depthWrite !== false;
    if (src.side !== undefined) mat.side = src.side;
    if (src.map) (mat as unknown as { map?: unknown }).map = src.map;

    const app = this.#appearance;
    if (use.role === 'SOLDERMASK') {
      const maskHex =
        app.solderMaskColor ||
        (app.solderMaskPreset && app.solderMaskPreset !== 'original'
          ? SOLDER_MASK_COLORS[app.solderMaskPreset]
          : undefined);
      if (maskHex) {
        mat.color = new Color(maskHex);
      }
      const finish = MASK_FINISH_PARAMS[app.solderMaskFinish ?? 'glossy'];
      mat.metalness = 0.02;
      mat.roughness = finish.roughness;
      mat.clearcoat = finish.clearcoat;
      mat.clearcoatRoughness = finish.clearcoatRoughness;
      const opacity = Math.max(0.4, Math.min(0.99, app.solderMaskOpacity ?? 0.82));
      mat.opacity = opacity;
      mat.transparent = opacity < 0.99;
      mat.depthWrite = false;
      if (app.fiberglassWeave !== false && this.#weaveTexture) {
        const uv = positionLocal.xz.mul(2200);
        mat.normalNode = bumpMap(tslTexture(this.#weaveTexture, uv).r, float(0.06));
      }
    } else if (use.role === 'COPPER' || use.role === 'DRILL') {
      if (app.padFinish && app.padFinish !== 'original') {
        const preset = PAD_FINISH_PRESETS[app.padFinish];
        mat.color = new Color(preset.color);
        mat.metalness = preset.metalness;
        mat.roughness = preset.roughness;
        mat.clearcoat = preset.clearcoat;
        mat.clearcoatRoughness = 0.25;
      }
    } else if (use.role === 'DIELECTRIC') {
      mat.roughness = 0.82;
      mat.metalness = 0;
      if (app.fiberglassWeave !== false && this.#weaveTexture) {
        const uv = positionLocal.xz.mul(2200);
        mat.normalNode = bumpMap(tslTexture(this.#weaveTexture, uv).r, float(0.2));
      }
    } else if (use.role === 'SILKSCREEN') {
      if (app.silkscreenColor && app.silkscreenColor !== 'original') {
        mat.color = new Color(SILKSCREEN_COLORS[app.silkscreenColor]);
      }
      mat.roughness = 0.65;
      mat.metalness = 0;
    }

    return mat;
  }

  #create(source: Material, use: Use, xray: boolean): NodeMaterial {
    const material = this.#createBaseMaterial(source, use);
    const index = int(attribute<'float'>(STATE_ATTRIBUTE, 'float'));
    const width = int(this.#state.width);
    const state = varying(textureLoad(this.texture, ivec2(index.mod(width), index.div(width))));
    state.setInterpolation('flat');
    const strength = state.a.mul(255 / (HIDDEN_ALPHA - 1)).min(1);
    const base = vec4(materialColor as unknown as Node<'vec4'>);
    material.colorNode = vec4(mix(base.rgb, state.rgb, strength), base.a);
    if (material instanceof MeshStandardNodeMaterial) {
      material.emissiveNode = materialEmissive.add(
        state.rgb.mul(strength.mul(float(TINT_GLOW).add(this.#pulseBoost))),
      );
      material.metalnessNode = materialMetalness.mul(strength.oneMinus());
    }
    const elementVisible = state.a.lessThan((HIDDEN_ALPHA - 0.5) / 255);
    const clipKeep = this.#clipEnabled
      .lessThan(0.5)
      .or(dot(positionWorld, this.#clipNormal).add(this.#clipConstant).greaterThanEqual(0));
    const visible = elementVisible.and(clipKeep);

    if (use.overlay) {
      material.transparent = true;
      material.depthWrite = false;
      material.opacityNode = strength;
      material.maskNode = visible.and(strength.greaterThan(0));
    } else if (xray) {
      material.transparent = true;
      material.depthWrite = false;
      material.opacityNode = mix(use.xrayOpacity, 1, strength);
      material.maskNode = visible;
    } else {
      if (use.role === 'SOLDERMASK' && material.transparent) {
        material.opacityNode = mix(float(material.opacity), float(1), strength);
      }
      material.maskNode = visible;
    }
    if (use.depthBias) {
      material.polygonOffset = true;
      material.polygonOffsetFactor = 0;
      material.polygonOffsetUnits = use.depthBias;
    }
    return material;
  }
}

/** Material properties that don't change how it renders. */
const IGNORED = new Set(['uuid', 'id', 'name', 'version', 'userData', '_listeners']);

/**
 * A key that is equal for materials that render alike, so that they share node materials.
 */
export function materialKey(material: Material): string {
  const parts = [material.type];
  for (const [name, value] of Object.entries(material)) {
    if (IGNORED.has(name) || typeof value === 'function') continue;
    parts.push(\`\${name}:\${valueKey(value) ?? material.uuid}\`);
  }
  return parts.join(';');
}

function valueKey(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object') return String(value);
  const v = value as {
    isColor?: boolean;
    isTexture?: boolean;
    uuid?: string;
    r?: number;
    g?: number;
    b?: number;
    toArray?: () => unknown[];
  };
  if (v.isColor) return \`\${v.r},\${v.g},\${v.b}\`;
  if (v.isTexture) return v.uuid;
  if (Array.isArray(value)) {
    const keys = value.map(valueKey);
    return keys.includes(undefined) ? undefined : \`[\${keys.join(',')}]\`;
  }
  if (typeof v.toArray === 'function') return valueKey(v.toArray());
  if (Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value).map(([k, x]) => [k, valueKey(x)]);
    return entries.some(([, x]) => x === undefined)
      ? undefined
      : \`{\${entries.map(([k, x]) => \`\${k}=\${x}\`).join(',')}}\`;
  }
  return undefined;
}
`;
fs.writeFileSync(materialsPath, newMaterialsTs, 'utf8');
console.log('Patched materials.ts with PBR finishes, weave bump, and TSL clipping');

// 3. element.ts — pass layer role, add camera/capture/appearance/explode/clipping APIs
const elementPath = path.join(viewerSrc, 'element.ts');
replaceExact(
  elementPath,
  `import { BoardMaterials, XRAY_COPPER_OPACITY, XRAY_OPACITY } from './materials.js';`,
  `import {
  type BoardAppearanceOptions,
  BoardMaterials,
  type ClippingPlaneConfig,
  XRAY_COPPER_OPACITY,
  XRAY_OPACITY,
} from './materials.js';`,
  'element materials imports',
);
replaceExact(
  elementPath,
  `import { BoardRenderer, type RenderStats } from './renderer.js';`,
  `import {
  BoardRenderer,
  type CameraState,
  type CapturePngOptions,
  type RenderStats,
} from './renderer.js';`,
  'element renderer imports',
);
replaceExact(
  elementPath,
  `  #xray = false;
  #autoRotate = false;`,
  `  #xray = false;
  #autoRotate = false;
  #appearance: BoardAppearanceOptions = {};
  #explode = 0;
  #explodeTarget = 0;
  #explodeAnim: { start: number; from: number; to: number } | null = null;
  #clipping: ClippingPlaneConfig | null = null;
  #pulseDispose: (() => void) | null = null;
  #pulsing = false;
  #silkscreenLabelsVisible = false;
  #labelGroup: Group | null = null;`,
  'element appearance/explode/clipping/pulse/labels fields',
);

// Add Three.js imports needed for 3D silkscreen RefDes label decals cleanly regardless of formatting
{
  const rawEl = fs.readFileSync(elementPath, 'utf8');
  const m = rawEl.match(/import\s*\{([\s\S]*?)\}\s*from\s*'three';/);
  if (!m) {
    throw new Error(`Could not find three import in ${elementPath}`);
  }
  const existing = m[1];
  const needed = ['CanvasTexture', 'Group', 'MeshBasicMaterial', 'PlaneGeometry'].filter(
    (sym) => !new RegExp(`\\b${sym}\\b`).test(existing),
  );
  if (needed.length > 0) {
    const trimmed = existing.trim().replace(/,\s*$/, '');
    const nextImport = `import { ${trimmed}, ${needed.join(', ')} } from 'three';`;
    fs.writeFileSync(elementPath, rawEl.replace(m[0], nextImport), 'utf8');
    console.log(`Patched (element three imports: ${needed.join(', ')}) in element.ts`);
  } else {
    console.log('Already patched (element three imports) in element.ts');
  }
}

replaceExact(
  elementPath,
  `const ElementBase: typeof HTMLElement =`,
  `/** Axis-aligned bounding box in Three.js world metres (Y up). */
export interface WorldBounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** Layer vertical offset (mm) during exploded stackup inspection. */
export interface ExplodeLayerOffset {
  id: string;
  name: string;
  role?: string | undefined;
  offsetMm: number;
}

const ElementBase: typeof HTMLElement =`,
  'element WorldBounds/ExplodeLayerOffset types',
);

replaceExact(
  elementPath,
  `    const materials = new BoardMaterials(state);
    materials.setXray(this.#xray);
    const overlays: Loaded['overlays'] = [];
    for (const layer of model.layers) {
      const copper = !('role' in layer.info) || layer.info.role === 'COPPER';
      // The mask's bottom face lies on the dielectric and the copper (spec §6.5, ADR 0006): push
      // it back a little so that the copper wins where they meet (seen from below with the
      // dielectric hidden). A constant bias only: a slope-scaled one pushes the whole mask
      // behind the copper (20 µm below its top) in oblique views.
      const mask = 'role' in layer.info && layer.info.role === 'SOLDERMASK';
      for (const mesh of layer.meshes) {
        const source = mesh.material as Material;
        const xray = copper ? XRAY_COPPER_OPACITY : XRAY_OPACITY;
        materials.layer(mesh, source, xray, mask ? MASK_DEPTH_BIAS : 0);`,
  `    const materials = new BoardMaterials(state);
    materials.setXray(this.#xray);
    materials.setAppearance(this.#appearance);
    const overlays: Loaded['overlays'] = [];
    for (const layer of model.layers) {
      const role = 'role' in layer.info ? layer.info.role : 'DRILL';
      const copper = role === 'COPPER' || role === 'DRILL';
      // The mask's bottom face lies on the dielectric and the copper (spec §6.5, ADR 0006): push
      // it back a little so that the copper wins where they meet (seen from below with the
      // dielectric hidden). A constant bias only: a slope-scaled one pushes the whole mask
      // behind the copper (20 µm below its top) in oblique views.
      const mask = role === 'SOLDERMASK';
      for (const mesh of layer.meshes) {
        const source = mesh.material as Material;
        const xray = copper ? XRAY_COPPER_OPACITY : XRAY_OPACITY;
        materials.layer(mesh, source, xray, mask ? MASK_DEPTH_BIAS : 0, role);`,
  'element load() role and appearance',
);
replaceExact(
  elementPath,
  `    this.#unload();
    this.#loaded = loaded;
    this.#showLoaded();`,
  `    this.#unload();
    this.#loaded = loaded;
    this.#applyExplode(loaded);
    this.#applyClipping(loaded);
    this.#rebuildSilkscreenLabels(loaded);
    this.#showLoaded();`,
  'element load() apply explode/clipping/labels',
);
replaceExact(
  elementPath,
  `  /** Statistics of the last rendered frame, or \`null\` before the first one. */
  stats(): RenderStats | null {`,
  `  /** Current PBR appearance options (soldermask, pad finish, silkscreen, weave). */
  get appearance(): BoardAppearanceOptions {
    return { ...this.#appearance };
  }

  /** Applies PBR material appearance overrides to the loaded board. */
  setAppearance(options: BoardAppearanceOptions): void {
    this.#appearance = { ...this.#appearance, ...options };
    const loaded = this.#loaded;
    if (!loaded) return;
    loaded.materials.setAppearance(this.#appearance);
    this.#requestRender();
    this.#prepare(loaded);
  }

  /** Layer explode factor in 0..1. */
  get explode(): number {
    return this.#explodeTarget;
  }

  /** Separates physical board layers vertically along +Y/-Y by factor 0..1. */
  setExplode(factor: number, animate = false): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(factor) ? factor : 0));
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.#explodeTarget = clamped;
    if (animate && !reduced && this.#loaded && Math.abs(clamped - this.#explode) > 0.001) {
      this.#explodeAnim = {
        start: performance.now(),
        from: this.#explode,
        to: clamped,
      };
      this.#requestRender();
      return;
    }
    this.#explodeAnim = null;
    this.#explode = clamped;
    if (this.#loaded) {
      this.#applyExplode(this.#loaded);
      this.#widgetBoxes.clear();
      this.#requestRender();
    }
  }

  /** Vertical offset (mm) of each physical layer under the current explode factor. */
  getExplodeOffsets(): ExplodeLayerOffset[] {
    const loaded = this.#loaded;
    if (!loaded) return [];
    return loaded.model.layers
      .filter((l) => l.kind === 'layer')
      .map((l) => ({
        id: l.id,
        name: l.info.name,
        role: 'role' in l.info ? l.info.role : undefined,
        offsetMm: Number((l.group.position.y * 1000).toFixed(3)),
      }));
  }

  /** Active cross-section clipping plane configuration, or null when disabled. */
  get clippingPlane(): ClippingPlaneConfig | null {
    return this.#clipping ? { ...this.#clipping } : null;
  }

  /** Configures a cross-section clipping plane, or null to disable clipping. */
  setClippingPlane(plane: ClippingPlaneConfig | null): void {
    this.#clipping = plane ? { ...plane } : null;
    if (this.#loaded) {
      this.#applyClipping(this.#loaded);
      this.#requestRender();
    }
  }

  /** Whole-board bounding box in Three.js world metres (Y up), or null if unloaded. */
  getBoardBounds(): WorldBounds | null {
    const box = this.#loaded?.model.bounds;
    if (!box || box.isEmpty()) return null;
    return {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    };
  }

  /** Live element bounding box in Three.js world metres (reflects loaded 3D models). */
  getElementBounds(id: string): WorldBounds | null {
    const box = this.#loaded?.model.resolve(id)?.box;
    if (!box || box.isEmpty()) return null;
    return {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    };
  }

  /** Pulses a highlight on specific elements (e.g., active assembly BOM line item). */
  setPulseHighlight(ids: readonly string[] | null, color = '#f59e0b'): void {
    if (this.#pulseDispose) {
      try {
        this.#pulseDispose();
      } catch {
        // board may have changed
      }
      this.#pulseDispose = null;
    }
    if (!ids || ids.length === 0 || !this.#loaded) {
      this.#pulsing = false;
      this.#loaded?.materials.setPulseBoost(0);
      this.#requestRender();
      return;
    }
    this.#pulseDispose = this.highlight({ ids }, { color });
    this.#pulsing = true;
    this.#requestRender();
  }

  /** Whether projected 3D silkscreen RefDes label decals are visible. */
  get silkscreenLabelsVisible(): boolean {
    return this.#silkscreenLabelsVisible;
  }

  /** Shows or hides projected 3D silkscreen RefDes labels above/below component bodies. */
  setSilkscreenLabelsVisible(on: boolean): void {
    this.#silkscreenLabelsVisible = Boolean(on);
    if (this.#loaded) {
      this.#rebuildSilkscreenLabels(this.#loaded);
      this.#requestRender();
    }
  }

  /** Current camera pose (world metres, Y up), or null if renderer isn't ready. */
  getCameraState(): CameraState | null {
    return this.#renderer?.getCameraState() ?? null;
  }

  /** Restores a camera pose (world metres, Y up). */
  setCameraState(state: CameraState, animate = false): void {
    this.#renderer?.setCameraState(state, animate);
  }

  /** Synchronously renders and captures the canvas as a PNG data URL. */
  capturePng(options: CapturePngOptions = {}): string | null {
    return this.#renderer?.capturePng(options) ?? null;
  }

  #applyExplode(loaded: Loaded): void {
    const stackLayers = loaded.model.layers.filter((l) => l.kind === 'layer');
    const mid = (stackLayers.length - 1) / 2;
    const thickness = Number(loaded.model.board.thickness) || 0.0016;
    const step = Math.max(thickness * 1.4, 0.0018);
    stackLayers.forEach((layer, idx) => {
      layer.group.position.y = (mid - idx) * this.#explode * step;
    });
    if (this.#silkscreenLabelsVisible) {
      this.#rebuildSilkscreenLabels(loaded);
    }
  }

  #applyClipping(loaded: Loaded): void {
    if (!this.#clipping) {
      loaded.materials.setClippingPlane(new Vector3(0, 1, 0), 0, false);
      return;
    }
    const sign = this.#clipping.flip ? 1 : -1;
    const normal = new Vector3(
      this.#clipping.axis === 'x' ? sign : 0,
      this.#clipping.axis === 'y' ? sign : 0,
      this.#clipping.axis === 'z' ? sign : 0,
    );
    const constant = -sign * this.#clipping.position;
    loaded.materials.setClippingPlane(normal, constant, true);
  }

  #disposeSilkscreenLabels(): void {
    const group = this.#labelGroup;
    if (!group) return;
    group.removeFromParent();
    for (const child of group.children) {
      const mesh = child as Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as MeshBasicMaterial | undefined;
      mat?.map?.dispose();
      mat?.dispose();
    }
    group.clear();
    this.#labelGroup = null;
  }

  #rebuildSilkscreenLabels(loaded: Loaded): void {
    this.#disposeSilkscreenLabels();
    if (!this.#silkscreenLabelsVisible || typeof document === 'undefined') return;
    const group = new Group();
    group.name = '__bui_silkscreen_labels__';
    const components = loaded.model.components;
    const size = new Vector3();
    const center = new Vector3();
    for (let row = 0; row < components.count; row++) {
      const id = String(components.get('id', row) ?? '');
      const refDes = String(components.get('refDes', row) ?? '');
      if (!id || !refDes) continue;
      const side = String(components.get('side', row) ?? 'TOP').toUpperCase();
      const box = loaded.model.resolve(id)?.box;
      if (!box || box.isEmpty()) continue;
      box.getSize(size);
      box.getCenter(center);

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) continue;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(6, 10, 244, 76, 14);
      } else {
        ctx.rect(6, 10, 244, 76);
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 42px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(refDes.slice(0, 10), 128, 49);

      const tex = new CanvasTexture(canvas);
      tex.needsUpdate = true;
      const w = Math.max(0.0008, Math.min(0.006, Math.max(size.x, 0.0012) * 0.8));
      const h = w * 0.375;
      const geom = new PlaneGeometry(w, h);
      const mat = new MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new Mesh(geom, mat);
      const isBottom = side === 'BOTTOM';
      mesh.position.set(center.x, isBottom ? box.min.y - 0.00006 : box.max.y + 0.00006, center.z);
      mesh.rotation.x = isBottom ? Math.PI / 2 : -Math.PI / 2;
      mesh.renderOrder = 3;
      group.add(mesh);
    }
    loaded.model.root.add(group);
    this.#labelGroup = group;
  }

  /** Statistics of the last rendered frame, or \`null\` before the first one. */
  stats(): RenderStats | null {`,
  'element public methods',
);

replaceExact(
  elementPath,
  `    this.#loaded.bvhs?.dispose();
    this.#widgetBoxes.clear();`,
  `    this.#pulseDispose = null;
    this.#pulsing = false;
    this.#explodeAnim = null;
    this.#disposeSilkscreenLabels();
    this.#loaded.bvhs?.dispose();
    this.#widgetBoxes.clear();`,
  'element unload cleanup',
);

replaceExact(
  elementPath,
  `    model.updateBounds();
    this.#renderer?.setBounds(model.bounds);
    this.#widgetBoxes.clear();`,
  `    model.updateBounds();
    this.#renderer?.setBounds(model.bounds);
    this.#widgetBoxes.clear();
    if (this.#silkscreenLabelsVisible) {
      this.#rebuildSilkscreenLabels(loaded);
    }`,
  'element modelsChanged rebuild silkscreen labels',
);

replaceExact(
  elementPath,
  `    const { materials, overlays, state } = this.#loaded;
    materials.sync();
    for (const overlay of overlays) {
      overlay.mesh.visible = state.tintedIn(overlay.start, overlay.end);
    }
    if (this.#widgets.size) {
      this.#widgets.update(renderer.camera, this.clientWidth, this.clientHeight, now);
    }
    return this.#widgets.size > 0 && now < this.#settleUntil;`,
  `    if (this.#explodeAnim) {
      const t = Math.min(1, (now - this.#explodeAnim.start) / 260);
      const eased = 1 - Math.pow(1 - t, 3);
      this.#explode = this.#explodeAnim.from + (this.#explodeAnim.to - this.#explodeAnim.from) * eased;
      this.#applyExplode(this.#loaded);
      this.#widgetBoxes.clear();
      if (t >= 1) this.#explodeAnim = null;
    }
    const { materials, overlays, state } = this.#loaded;
    if (this.#pulsing) {
      const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const boost = reduced ? 0.25 : 0.1 + 0.45 * (0.5 + 0.5 * Math.sin(now * 0.006));
      materials.setPulseBoost(boost);
    } else {
      materials.setPulseBoost(0);
    }
    materials.sync();
    for (const overlay of overlays) {
      overlay.mesh.visible = state.tintedIn(overlay.start, overlay.end);
    }
    if (this.#widgets.size) {
      this.#widgets.update(renderer.camera, this.clientWidth, this.clientHeight, now);
    }
    return Boolean(this.#explodeAnim) || this.#pulsing || (this.#widgets.size > 0 && now < this.#settleUntil);`,
  'element beforeRender explode lerp and pulse animation',
);

// 4. index.ts — export new types
const indexPath = path.join(viewerSrc, 'index.ts');
replaceExact(
  indexPath,
  `export type { RenderStats } from './renderer.js';`,
  `export type { ExplodeLayerOffset, WorldBounds } from './element.js';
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
);

console.log('Successfully patched @boardui/viewer source.');
