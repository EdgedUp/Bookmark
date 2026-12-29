/**
 * 3D Overlay rendering user-added standalone CAD models (.stp/.step/.glb/.gltf/.obj)
 * loaded from modelVault IDB. Caches parsed geometry per modelId so nudging
 * dx/dy/dz/rotation/scale updates transforms in O(1) without re-tessellating.
 * Camera-locked transparent WebGL canvas matching VirtualDepopGhostOverlay.
 *
 * LIMITATION (overlay depth): accessories render on a separate transparent
 * canvas composited above the board viewer, so there is no shared depth
 * buffer — an accessory behind the board/components still draws on top
 * (mitigated only by opacity/X-ray). True occlusion would require injecting
 * meshes into the board viewer's scene, which its API does not expose.
 */
import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  Box3,
  BufferGeometry,
  DirectionalLight,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';
import { getDevicePixelRatio } from '../../utils/devicePixelRatio';
import { createFastStepLoader } from './fastStepLoader';
import { loadVaultModelBytes, loadVaultSnapshot } from './modelVault';
import {
  resolveAccessoryTransform,
  type AnchorLookup,
  type UserAccessory,
} from './userAccessories';
import type { AccessoryLocalBoundsMm } from './accessoryFit';

export interface UserAccessoriesOverlayProps {
  visible: boolean;
  accessories: readonly UserAccessory[];
  selectedAccessoryId: string | null;
  xrayActive?: boolean;
  /** When set, only this accessory renders (isolate). */
  isolatedAccessoryId?: string | null;
  /** Accessories with estimated collision/overhang get a red emissive tint. */
  collidingAccessoryIds?: ReadonlySet<string>;
  lookup: AnchorLookup;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
  } | null;
  onSelectAccessory?: (id: string) => void;
  onError?: (msg: string) => void;
  /** Reports model-local bounds in mm once geometry is parsed (fit checks). */
  onModelBounds?: (modelId: string, bounds: AccessoryLocalBoundsMm) => void;
}

async function parseModelToGroup(
  modelId: string,
  stepLoader: ReturnType<typeof createFastStepLoader>,
  signal: AbortSignal,
): Promise<Group> {
  const snapshot = await loadVaultSnapshot();
  const meta = snapshot.models.find((m) => m.id === modelId);
  if (!meta) throw new Error(`Model ${modelId} not found in local vault.`);
  const bytes = await loadVaultModelBytes(modelId);
  if (!bytes) throw new Error(`Binary data missing for model "${meta.displayName || meta.name}".`);

  const group = new Group();
  group.name = `accessory-proto-${modelId}`;
  if (meta.format === 'step') {
    const geom = await stepLoader.load(bytes.slice(0), {
      ref: { key: `vault:${modelId}`, format: 'step', source: 'vault' } as unknown as Parameters<typeof stepLoader.load>[1]['ref'],
      signal,
    });
    for (const part of geom.parts) {
      const mesh = new Mesh(part.geometry, part.material);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
    return group;
  }
  if (meta.format === 'glb' || meta.format === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(bytes.slice(0), '');
    group.add(gltf.scene);
    return group;
  }
  if (meta.format === 'obj') {
    const loader = new OBJLoader();
    const text = new TextDecoder().decode(bytes);
    group.add(loader.parse(text));
    return group;
  }
  throw new Error(`Unsupported accessory model format: ${meta.format}`);
}

function disposeGroup(group: Group): void {
  const seenGeo = new Set<BufferGeometry>();
  const seenMat = new Set<Material>();
  group.traverse((obj) => {
    const m = obj as Mesh;
    if (m.geometry && !seenGeo.has(m.geometry)) {
      seenGeo.add(m.geometry);
      m.geometry.dispose();
    }
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (!seenMat.has(mat)) {
        seenMat.add(mat);
        mat.dispose();
      }
    }
  });
}

export function accessoryMaterialState(args: {
  selected: boolean;
  colliding: boolean;
  xray: boolean;
  opacity?: number;
}): { emissiveHex: number; emissiveIntensity: number; transparent: boolean; opacity: number; depthWrite: boolean } {
  const base = Math.min(1, Math.max(0.05, args.opacity ?? 1));
  const xrayFactor = args.xray ? (args.selected ? 0.8 : 0.4) : 1;
  const opacity = base * xrayFactor;
  return {
    emissiveHex: args.colliding ? 0xef4444 : args.selected ? 0x06b6d4 : 0x000000,
    emissiveIntensity: args.colliding ? 0.45 : args.selected ? 0.35 : 0,
    transparent: opacity < 0.999,
    opacity,
    depthWrite: opacity >= 0.999,
  };
}

function applyMaterialState(group: Group, state: ReturnType<typeof accessoryMaterialState>): void {
  group.traverse((obj) => {
    const m = obj as Mesh;
    if (!m.isMesh || !m.material) return;
    const mat = m.material as MeshStandardMaterial;
    if ('emissive' in mat) {
      mat.emissive.setHex(state.emissiveHex);
      mat.emissiveIntensity = state.emissiveIntensity;
    }
    mat.transparent = state.transparent;
    mat.opacity = state.opacity;
    mat.depthWrite = state.depthWrite;
  });
}

function cloneWithMaterial(
  proto: Group, selected: boolean, xray: boolean, colliding: boolean, opacity?: number,
): Group {
  const clone = proto.clone(true);
  clone.traverse((obj) => {
    const m = obj as Mesh;
    if (!m.isMesh || !m.material) return;
    const orig = (Array.isArray(m.material) ? m.material[0] : m.material) as MeshStandardMaterial;
    m.material = orig.clone();
  });
  applyMaterialState(clone, accessoryMaterialState({ selected, colliding, xray, opacity }));
  return clone;
}

/** Model-local AABB in mm from parsed geometry (world units are metres). */
export function localBoundsMmFromGroup(group: Group): AccessoryLocalBoundsMm | null {
  const box = new Box3().setFromObject(group);
  if (!Number.isFinite(box.min.x) || box.isEmpty()) return null;
  return {
    min: [box.min.x * 1000, box.min.y * 1000, box.min.z * 1000],
    max: [box.max.x * 1000, box.max.y * 1000, box.max.z * 1000],
  };
}

/**
 * Whether an async-loaded accessory instance may be added to the scene.
 * Checked against the LATEST props (refs) when loadProto resolves, so an
 * accessory isolated-out / hidden / re-modelled while its geometry was
 * loading does not pop in afterwards.
 */
export function shouldShowAccessoryInstance(args: {
  accessoryId: string;
  modelId: string;
  latest: Pick<UserAccessory, 'visible' | 'modelId'> | null | undefined;
  isolatedAccessoryId: string | null | undefined;
}): boolean {
  if (!args.latest || !args.latest.visible) return false;
  if (args.latest.modelId !== args.modelId) return false;
  if (args.isolatedAccessoryId && args.isolatedAccessoryId !== args.accessoryId) return false;
  return true;
}

export function UserAccessoriesOverlay({
  visible,
  accessories,
  selectedAccessoryId,
  xrayActive = false,
  isolatedAccessoryId = null,
  collidingAccessoryIds,
  lookup,
  getCameraPose,
  onSelectAccessory,
  onError,
  onModelBounds,
}: UserAccessoriesOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const instancesRef = useRef<Map<string, { modelId: string; group: Group }>>(new Map());
  const protoCacheRef = useRef<Map<string, Group>>(new Map());
  const loadingRef = useRef<Map<string, Promise<Group>>>(new Map());
  const stepLoaderRef = useRef<ReturnType<typeof createFastStepLoader> | null>(null);
  const accessoriesRef = useRef(accessories);
  accessoriesRef.current = accessories;
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;
  const selectedRef = useRef(selectedAccessoryId);
  selectedRef.current = selectedAccessoryId;
  const xrayRef = useRef(xrayActive);
  xrayRef.current = xrayActive;
  const onSelectRef = useRef(onSelectAccessory);
  onSelectRef.current = onSelectAccessory;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onModelBoundsRef = useRef(onModelBounds);
  onModelBoundsRef.current = onModelBounds;
  const collidingRef = useRef(collidingAccessoryIds);
  collidingRef.current = collidingAccessoryIds;
  const isolatedRef = useRef(isolatedAccessoryId);
  isolatedRef.current = isolatedAccessoryId;
  const cameraRef = useRef<PerspectiveCamera | null>(null);

  // Sync WebGL renderer + animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(getDevicePixelRatio());
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 0.9));
    const key = new DirectionalLight(0xffffff, 1.1);
    key.position.set(0.05, 0.12, 0.08);
    scene.add(key);
    const fill = new DirectionalLight(0xcbd5e1, 0.6);
    fill.position.set(-0.08, -0.05, -0.06);
    scene.add(fill);
    sceneRef.current = scene;

    const camera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 0.0001, 10);
    cameraRef.current = camera;

    let rafId = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const w = Math.max(1, parent.clientWidth);
      const h = Math.max(1, parent.clientHeight);
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio())
        || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    };

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      resize();
      const pose = getCameraPose();
      if (!pose) {
        renderer.clear();
        return;
      }
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(renderFrame);

    // Click-to-select via window capture with 4px drag slop
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0 || !onSelectRef.current) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('aside, header, nav, [role="dialog"], [role="menu"], [data-camera-nav-ignore]')) return;
      const rect = canvas.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      const ndc = new Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new Raycaster();
      ray.setFromCamera(ndc, camera);
      const entries = [...instancesRef.current.entries()];
      const roots = entries.map(([, v]) => v.group);
      const hits = ray.intersectObjects(roots, true);
      if (hits.length === 0) return;
      let cur = hits[0].object;
      while (cur.parent && !roots.includes(cur as Group)) cur = cur.parent;
      const found = entries.find(([, v]) => v.group === cur);
      if (found) onSelectRef.current(found[0]);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointerup', onPointerUp, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      for (const inst of instancesRef.current.values()) {
        scene.remove(inst.group);
        disposeGroup(inst.group);
      }
      instancesRef.current.clear();
      for (const proto of protoCacheRef.current.values()) {
        disposeGroup(proto);
      }
      protoCacheRef.current.clear();
      loadingRef.current.clear();
      stepLoaderRef.current?.dispose();
      stepLoaderRef.current = null;
      renderer.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, [visible, getCameraPose]);

  // Synchronize accessory instances & O(1) transforms
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !visible) return;
    let cancelled = false;

    const isShown = (a: UserAccessory) => a.visible && (!isolatedAccessoryId || a.id === isolatedAccessoryId);
    const activeIds = new Set(accessories.filter(isShown).map((a) => a.id));
    for (const [id, inst] of instancesRef.current) {
      if (!activeIds.has(id)) {
        scene.remove(inst.group);
        disposeGroup(inst.group);
        instancesRef.current.delete(id);
      }
    }

    const abortCtrl = new AbortController();
    const ensureStepLoader = () => {
      if (!stepLoaderRef.current) {
        stepLoaderRef.current = createFastStepLoader({ preset: 'balanced' });
      }
      return stepLoaderRef.current;
    };

    const loadProto = (modelId: string): Promise<Group> => {
      const cached = protoCacheRef.current.get(modelId);
      if (cached) return Promise.resolve(cached);
      const pending = loadingRef.current.get(modelId);
      if (pending) return pending;
      const p = parseModelToGroup(modelId, ensureStepLoader(), abortCtrl.signal)
        .then((group) => {
          loadingRef.current.delete(modelId);
          if (cancelled) {
            disposeGroup(group);
            throw new Error('cancelled');
          }
          protoCacheRef.current.set(modelId, group);
          return group;
        })
        .catch((err) => {
          loadingRef.current.delete(modelId);
          throw err;
        });
      loadingRef.current.set(modelId, p);
      return p;
    };

    for (const acc of accessories) {
      if (!isShown(acc)) continue;
      const applyTransform = (group: Group) => {
        const tf = resolveAccessoryTransform(acc, lookupRef.current);
        group.position.set(tf.positionM[0], tf.positionM[1], tf.positionM[2]);
        group.rotation.set(tf.rotationRad[0], tf.rotationRad[1], tf.rotationRad[2], 'XYZ');
        group.scale.setScalar(tf.scale);
      };
      const existing = instancesRef.current.get(acc.id);
      if (existing && existing.modelId === acc.modelId) {
        applyTransform(existing.group);
        // Update highlight/xray/opacity state cheaply without re-parsing
        applyMaterialState(existing.group, accessoryMaterialState({
          selected: acc.id === selectedAccessoryId,
          colliding: Boolean(collidingAccessoryIds?.has(acc.id)),
          xray: xrayActive,
          opacity: acc.opacity,
        }));
        continue;
      }
      if (existing) {
        scene.remove(existing.group);
        disposeGroup(existing.group);
        instancesRef.current.delete(acc.id);
      }
      loadProto(acc.modelId)
        .then((proto) => {
          if (cancelled || !sceneRef.current) return;
          const latest = accessoriesRef.current.find((a) => a.id === acc.id);
          if (!shouldShowAccessoryInstance({
            accessoryId: acc.id, modelId: acc.modelId, latest,
            isolatedAccessoryId: isolatedRef.current,
          }) || !latest) return;
          const bounds = localBoundsMmFromGroup(proto);
          if (bounds) onModelBoundsRef.current?.(acc.modelId, bounds);
          const instGroup = cloneWithMaterial(
            proto, acc.id === selectedRef.current, xrayRef.current,
            Boolean(collidingRef.current?.has(acc.id)), latest.opacity,
          );
          const tf = resolveAccessoryTransform(latest, lookupRef.current);
          instGroup.position.set(tf.positionM[0], tf.positionM[1], tf.positionM[2]);
          instGroup.rotation.set(tf.rotationRad[0], tf.rotationRad[1], tf.rotationRad[2], 'XYZ');
          instGroup.scale.setScalar(tf.scale);
          sceneRef.current.add(instGroup);
          instancesRef.current.set(acc.id, { modelId: acc.modelId, group: instGroup });
        })
        .catch((err) => {
          if (!cancelled && err instanceof Error && err.message !== 'cancelled') {
            onErrorRef.current?.(`Accessory "${acc.label}": ${err.message}`);
          }
        });
    }
    return () => {
      cancelled = true;
      abortCtrl.abort();
    };
  }, [visible, accessories, selectedAccessoryId, xrayActive, isolatedAccessoryId, collidingAccessoryIds, lookup]);

  if (!visible || accessories.length === 0) return null;
  return (
    <canvas
      ref={canvasRef}
      data-testid="user-accessories-canvas"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
