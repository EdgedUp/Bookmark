#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const buildDir = process.argv[2] ? path.resolve(process.argv[2]) : '/tmp/boardui-build';
const viewerSrc = path.join(buildDir, 'packages', 'viewer', 'src');

if (!fs.existsSync(viewerSrc)) {
  throw new Error(`Viewer source directory not found: ${viewerSrc}`);
}

function replaceExact(filePath, target, replacement, label, alreadyMarker) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (alreadyMarker ? raw.includes(alreadyMarker) : raw.includes(replacement)) {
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
  'type ClippingPlaneConfig,',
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
  'type CapturePngOptions,',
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
  '#silkscreenLabelsVisible = false;',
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
  'export interface ExplodeLayerOffset {',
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
  'materials.setAppearance(this.#appearance);',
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
  'this.#applyExplode(loaded);\n    this.#applyClipping(loaded);',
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
  'setClippingPlane(plane: ClippingPlaneConfig | null): void {',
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
  'this.#explodeAnim = null;\n    this.#disposeSilkscreenLabels();',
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
  'if (this.#silkscreenLabelsVisible) {\n      this.#rebuildSilkscreenLabels(loaded);',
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
  'materials.setPulseBoost(boost);',
);

// 4. index.ts — export new types
const indexPath = path.join(viewerSrc, 'index.ts');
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

// 5. bodies.ts — in-place transform updates and incremental per-row attach/detach
const bodiesPath = path.join(viewerSrc, 'bodies.ts');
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

// 6. board-model.ts — componentRow lookup
const boardModelPath = path.join(viewerSrc, 'board-model.ts');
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

// 7. runtime-models.ts — targeted row runs, skipRows, onFlush, onUnmatched, prune control
const runtimeModelsPath = path.join(viewerSrc, 'runtime-models.ts');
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

// 11. renderer.ts + element.ts — caller-owned #overlays group in main scene,
// capturePng({ includeOverlays }), clipping-aware candidate-ray opaque occlusion
// query (per-face material-array + opacity>0 + bounding-sphere pre-check + child
// descent), and element pass-throughs with inline import('three') types.
//
// Upgrade trap guard: a clone patched by an older §11 (overlays without the
// clipping-aware occlusion API) must never be re-patched in place — coarse
// markers would skip the new renderer code while #applyClipping forwards to
// the missing setOcclusionClippingPlane, producing an inconsistent API.
// pack-boardui.mjs resets reused clones to pristine before patching; if this
// script is run directly on a stale-patched tree, fail loudly instead.
{
  const rendererNow = fs.readFileSync(rendererPath, 'utf8');
  const hasOverlays = rendererNow.includes('#overlays = new Group();');
  const hasClippingOcclusion = rendererNow.includes('setOcclusionClippingPlane(normal: Vector3 | null');
  if (hasOverlays && !hasClippingOcclusion) {
    throw new Error(
      'Stale @boardui/viewer §11 patch detected (overlays without clipping-aware occlusion). '
      + 'Reset the clone to pristine (git reset --hard && git clean -fd packages/viewer/src) '
      + 'and re-run; pack-boardui.mjs does this automatically for reused clones.',
    );
  }
}
replaceExact(
  rendererPath,
  `import {
  type Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  NeutralToneMapping,`,
  `import {
  type Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  NeutralToneMapping,`,
  'renderer Group import for overlays',
  '\n  Group,\n',
);
replaceExact(
  rendererPath,
  `  #content: Object3D[] = [];`,
  `  #content: Object3D[] = [];
  /** Caller-owned overlay objects (never cleared by setContent or disposed by renderer). */
  #overlays = new Group();
  #overlayMap = new Map<string, Object3D>();
  #occlusionRaycaster = new Raycaster();
  #clipNormal = new Vector3(0, 1, 0);
  #clipConstant = 0;
  #clipEnabled = false;`,
  'renderer #overlays and clipping fields',
  '#clipEnabled = false;',
);
replaceExact(
  rendererPath,
  `    this.scene.add(this.#keyLight, this.#underLight, this.#ambientLight);`,
  `    this.scene.add(this.#keyLight, this.#underLight, this.#ambientLight, this.#overlays);`,
  'renderer add #overlays to scene',
  'this.#ambientLight, this.#overlays',
);
replaceExact(
  rendererPath,
  `  /** Replaces what is shown (lights and environment stay). */`,
  `  /**
   * Mounts or replaces a caller-owned overlay object inside the main scene.
   * Ownership stays with the caller: replacing or clearing only detaches
   * the previous object (never calls .dispose()).
   */
  setOverlay(id: string, object: Object3D | null): void {
    const prev = this.#overlayMap.get(id);
    if (prev) {
      this.#overlays.remove(prev);
      this.#overlayMap.delete(id);
    }
    if (object) {
      this.#overlayMap.set(id, object);
      this.#overlays.add(object);
    }
    this.requestRender();
  }

  /** Detaches one overlay object without disposing it; when expectedObject
   *  is provided, only detaches if it is still the mounted object for id. */
  clearOverlay(id: string, expectedObject?: Object3D): void {
    if (expectedObject !== undefined && this.#overlayMap.get(id) !== expectedObject) return;
    this.setOverlay(id, null);
  }

  /** Detaches all overlay objects without disposing them. */
  clearOverlays(): void {
    this.#overlays.clear();
    this.#overlayMap.clear();
    this.requestRender();
  }

  /** Shows or hides the overlay group without mutating children. */
  setOverlaysVisible(visible: boolean): void {
    const next = Boolean(visible);
    if (this.#overlays.visible !== next) {
      this.#overlays.visible = next;
      this.requestRender();
    }
  }

  /** Returns the live PerspectiveCamera for CPU-side overlay picking. */
  getOverlayCamera(): PerspectiveCamera {
    return this.camera;
  }

  /** Mirrors the active section clipping plane so clipped-away bodies stop occluding overlay picks. */
  setOcclusionClippingPlane(normal: Vector3 | null, constant: number, enabled: boolean): void {
    if (enabled && normal) {
      this.#clipNormal.copy(normal);
      this.#clipConstant = constant;
      this.#clipEnabled = true;
    } else {
      this.#clipNormal.set(0, 1, 0);
      this.#clipConstant = 0;
      this.#clipEnabled = false;
    }
  }

  /**
   * Checks whether any opaque depth-writing board/component mesh blocks the
   * line of sight from the camera to world point (x, y, z) within maxDistance.
   * Pre-filters by bounding sphere (including InstancedMesh boundingSphere)
   * and checks per-face material opacity on material arrays.
   */
  getOcclusionDistanceAtPoint(x: number, y: number, z: number, maxDistance = Infinity): number | null {
    if (this.#content.length === 0) return null;
    this.camera.updateMatrixWorld(true);
    const dir = new Vector3(x, y, z).sub(this.camera.position);
    const distToPt = dir.length();
    if (distToPt <= 0) return null;
    dir.divideScalar(distToPt);
    this.#occlusionRaycaster.set(this.camera.position, dir);
    const limit = Number.isFinite(maxDistance) ? Math.min(maxDistance, distToPt) : distToPt;
    return this.#raycastOpaqueContent(limit);
  }

  /**
   * Returns the distance to the closest opaque depth-writing board/component
   * hit along the ray through (clientX, clientY), or null if none is closer
   * than maxDistance. Intended for stationary occluded clicks only.
   */
  getOcclusionDistance(clientX: number, clientY: number, maxDistance = Infinity): number | null {
    if (this.#content.length === 0) return null;
    this.camera.updateMatrixWorld(true);
    this.rayAt(clientX, clientY, this.#occlusionRaycaster.ray);
    return this.#raycastOpaqueContent(Number.isFinite(maxDistance) ? maxDistance : this.camera.far);
  }

  #raycastOpaqueContent(maxDistance: number): number | null {
    const ray = this.#occlusionRaycaster.ray;
    this.#occlusionRaycaster.near = this.camera.near;
    this.#occlusionRaycaster.far = maxDistance;
    let closest = maxDistance;
    let hitAny = false;
    const hits: import('three').Intersection[] = [];
    const tmpSphere = new Sphere();
    const isMatOpaque = (m: import('three').Material | undefined) =>
      Boolean(m && m.visible !== false && !m.transparent && m.depthWrite !== false && m.opacity > 0);
    type OcclusionNode = Object3D & import('three').Mesh & import('three').InstancedMesh;
    const testObj = (obj: OcclusionNode) => {
      if (!obj.visible) return;
      if (obj.isMesh || obj.isInstancedMesh) {
        const mat = obj.material;
        const isArray = Array.isArray(mat);
        const canOcclude = isArray ? mat.some(isMatOpaque) : isMatOpaque(mat);
        if (canOcclude) {
          let cull = false;
          if (obj.isInstancedMesh) {
            if (!obj.boundingSphere && typeof obj.computeBoundingSphere === 'function') {
              obj.computeBoundingSphere();
            }
            if (obj.boundingSphere && !ray.intersectsSphere(
              tmpSphere.copy(obj.boundingSphere).applyMatrix4(obj.matrixWorld),
            )) cull = true;
          } else if (obj.geometry) {
            if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
            if (obj.geometry.boundingSphere && !ray.intersectsSphere(
              tmpSphere.copy(obj.geometry.boundingSphere).applyMatrix4(obj.matrixWorld),
            )) cull = true;
          }
          if (!cull) {
            hits.length = 0;
            obj.raycast(this.#occlusionRaycaster, hits);
            for (let i = 0; i < hits.length; i++) {
              const hit = hits[i];
              if (isArray) {
                const fm = mat[hit.face?.materialIndex ?? 0];
                if (!isMatOpaque(fm)) continue;
              }
              if (this.#clipEnabled && hit.point && (hit.point.dot(this.#clipNormal) + this.#clipConstant < 0)) {
                continue;
              }
              const d = hit.distance;
              if (d < closest) {
                closest = d;
                hitAny = true;
                this.#occlusionRaycaster.far = d;
              }
            }
          }
        }
      }
      const children = obj.children;
      for (let i = 0; i < children.length; i++) testObj(children[i] as OcclusionNode);
    };
    for (let i = 0; i < this.#content.length; i++) testObj(this.#content[i] as OcclusionNode);
    return hitAny ? closest : null;
  }

  /** Replaces what is shown (lights and environment stay). */`,
  'renderer overlay API methods',
  'setOcclusionClippingPlane(normal: Vector3 | null',
);
replaceExact(
  rendererPath,
  `    const prevBackground = this.scene.background;`,
  `    const prevBackground = this.scene.background;
    const prevOverlaysVisible = this.#overlays.visible;`,
  'renderer capturePng save overlays visible',
  'const prevOverlaysVisible = this.#overlays.visible;',
);
replaceExact(
  rendererPath,
  `      this.scene.background = options.transparent`,
  `      this.#overlays.visible = Boolean(options.includeOverlays);
      this.scene.background = options.transparent`,
  'renderer capturePng set overlays visible',
  'this.#overlays.visible = Boolean(options.includeOverlays);',
);
replaceExact(
  rendererPath,
  `      this.scene.background = prevBackground;`,
  `      this.scene.background = prevBackground;
      this.#overlays.visible = prevOverlaysVisible;`,
  'renderer capturePng restore overlays visible',
  'this.#overlays.visible = prevOverlaysVisible;',
);
replaceExact(
  rendererPath,
  `    this.controls.dispose();`,
  `    this.#overlays.clear();
    this.#overlayMap.clear();
    this.controls.dispose();`,
  'renderer dispose detach overlays without disposing',
  'this.#overlayMap.clear();\n    this.controls.dispose();',
);
replaceExact(
  elementPath,
  `  capturePng(options: CapturePngOptions = {}): string | null {
    return this.#renderer?.capturePng(options) ?? null;
  }`,
  `  capturePng(options: CapturePngOptions = {}): string | null {
    return this.#renderer?.capturePng(options) ?? null;
  }

  /** Mounts or replaces a caller-owned overlay in the main scene (never disposed by viewer). */
  setOverlay(id: string, object: import('three').Object3D | null): void {
    this.#renderer?.setOverlay(id, object);
  }

  /** Detaches one caller-owned overlay without disposing it. */
  clearOverlay(id: string, expectedObject?: import('three').Object3D): void {
    this.#renderer?.clearOverlay(id, expectedObject);
  }

  /** Detaches all caller-owned overlays without disposing them. */
  clearOverlays(): void {
    this.#renderer?.clearOverlays();
  }

  /** Shows or hides caller-owned overlays. */
  setOverlaysVisible(visible: boolean): void {
    this.#renderer?.setOverlaysVisible(visible);
  }

  /** Schedules a render of the main scene. */
  requestRender(): void {
    this.#renderer?.requestRender();
  }

  /** Live PerspectiveCamera for CPU-side overlay picking, or null if not ready. */
  getOverlayCamera(): import('three').PerspectiveCamera | null {
    return this.#renderer?.getOverlayCamera() ?? null;
  }

  getOcclusionDistanceAtPoint(x: number, y: number, z: number, maxDistance?: number): number | null {
    return this.#renderer?.getOcclusionDistanceAtPoint(x, y, z, maxDistance) ?? null;
  }

  getOcclusionDistance(clientX: number, clientY: number, maxDistance?: number): number | null {
    return this.#renderer?.getOcclusionDistance(clientX, clientY, maxDistance) ?? null;
  }`,
  'element overlay pass-through methods',
  'clearOverlay(id: string, expectedObject?: import',
);
replaceExact(
  elementPath,
  `  #applyClipping(loaded: Loaded): void {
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
  }`,
  `  #applyClipping(loaded: Loaded): void {
    if (!this.#clipping) {
      loaded.materials.setClippingPlane(new Vector3(0, 1, 0), 0, false);
      this.#renderer?.setOcclusionClippingPlane(null, 0, false);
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
    this.#renderer?.setOcclusionClippingPlane(normal, constant, true);
  }`,
  'element #applyClipping forward to renderer occlusion filter',
  'this.#renderer?.setOcclusionClippingPlane(',
);

console.log('Successfully patched @boardui/viewer source.');
