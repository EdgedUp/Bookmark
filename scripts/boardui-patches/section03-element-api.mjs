// @boardui/viewer patch section 3 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import fs from 'node:fs';
import { replaceExact } from './patchUtils.mjs';

export function applySection03(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
// 3. element.ts — pass layer role, add camera/capture/appearance/explode/clipping APIs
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
}
