// @boardui/viewer patch section 11 of 11 — extracted verbatim from
// scripts/patch-boardui-viewer.mjs; applied in PATCH_SECTIONS order.
import fs from 'node:fs';
import { replaceExact } from './patchUtils.mjs';

export function applySection11(ctx) {
  const {
    rendererPath, materialsPath, elementPath, indexPath,
    bodiesPath, boardModelPath, runtimeModelsPath,
  } = ctx;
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
}
