// @boardui/viewer patch section 2 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import fs from 'node:fs';

export function applySection02(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 2. materials.ts — MeshPhysicalNodeMaterial finish/mask/silkscreen presets, fiberglass weave bump, TSL clipping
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
}
