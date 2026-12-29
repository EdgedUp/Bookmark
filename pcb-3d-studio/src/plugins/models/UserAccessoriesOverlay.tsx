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
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';
import { getDevicePixelRatio } from '../../utils/devicePixelRatio';
import { createFastStepLoader } from './fastStepLoader';
import { loadVaultModelBytes, loadVaultSnapshot } from './modelVault';
import {
  ACCESSORY_MATERIAL_PRESETS,
  rayIntersectsAabb,
  resolveAccessoryTransform,
  type AccessoryMaterialOverride,
  type AccessorySide,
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
  /** Click-to-place mode on board TOP/BOTTOM plane (Esc cancels). */
  placementMode?: { active: boolean; side: AccessorySide } | null;
  onPlaceAtBoardXy?: (xMm: number, yMm: number) => void;
  onCancelPlacement?: () => void;
  /** Alt+drag (XY) or Shift+drag (Z) live nudge on selected unlocked accessory. */
  onDragAccessory?: (id: string, delta: { dxMm: number; dyMm: number; dzMm: number }) => void;
  onDragEnd?: () => void;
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

/** A proto parse finished after its renderer generation was torn down. */
export class StaleAccessoryProtoError extends Error {
  constructor(modelId: string) {
    super(`Accessory proto load for ${modelId} finished after overlay teardown`);
    this.name = 'StaleAccessoryProtoError';
  }
}

/**
 * Shared, effect-independent proto load.
 *
 * A sync-effect rerun (selection/accessories/isolate change) must NOT abort
 * or reject a parse another effect run is awaiting: the promise lives in
 * `loading` until it settles and populates `cache` for whoever asks next.
 * Only a renderer teardown (generation bump) invalidates it — then the
 * parsed group is disposed and callers may retry in the new generation
 * (see loadSharedAccessoryProtoWithRetry) instead of staying blank.
 */
export function loadSharedAccessoryProto(args: {
  modelId: string;
  cache: Map<string, Group>;
  loading: Map<string, Promise<Group>>;
  generation: { current: number };
  parse: () => Promise<Group>;
  dispose: (group: Group) => void;
}): Promise<Group> {
  const cached = args.cache.get(args.modelId);
  if (cached) return Promise.resolve(cached);
  const pending = args.loading.get(args.modelId);
  if (pending) return pending;
  const startGeneration = args.generation.current;
  const p: Promise<Group> = args.parse()
    .then((group) => {
      if (args.generation.current !== startGeneration) {
        args.dispose(group);
        throw new StaleAccessoryProtoError(args.modelId);
      }
      args.cache.set(args.modelId, group);
      return group;
    })
    .catch((err: unknown) => {
      // A parse that fails because teardown disposed its loader is stale,
      // not a user-facing load error.
      if (args.generation.current !== startGeneration && !(err instanceof StaleAccessoryProtoError)) {
        throw new StaleAccessoryProtoError(args.modelId);
      }
      throw err;
    })
    .finally(() => {
      // Only clear our own entry: a newer generation may already have
      // started a replacement parse for the same model.
      if (args.loading.get(args.modelId) === p) args.loading.delete(args.modelId);
    });
  args.loading.set(args.modelId, p);
  return p;
}

/** Retry a stale (teardown-invalidated) proto load in the live generation. */
export async function loadSharedAccessoryProtoWithRetry(
  load: () => Promise<Group>,
  shouldRetry: () => boolean,
  maxAttempts = 3,
): Promise<Group> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await load();
    } catch (err) {
      lastErr = err;
      if (!(err instanceof StaleAccessoryProtoError) || !shouldRetry()) throw err;
    }
  }
  throw lastErr;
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

export function resolveAccessoryMaterialOverride(override?: AccessoryMaterialOverride): {
  colorHex: string; metalness: number; roughness: number;
} | null {
  if (!override || override.preset === 'original') return null;
  if (override.preset === 'custom') {
    return {
      colorHex: override.customColorHex || '#64748b',
      metalness: 0.35,
      roughness: 0.5,
    };
  }
  const preset = ACCESSORY_MATERIAL_PRESETS[override.preset];
  return { colorHex: preset.colorHex, metalness: preset.metalness, roughness: preset.roughness };
}

export function accessoryMaterialState(args: {
  selected: boolean;
  colliding: boolean;
  xray: boolean;
  opacity?: number;
  material?: AccessoryMaterialOverride;
}): {
  emissiveHex: number;
  emissiveIntensity: number;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  override: { colorHex: string; metalness: number; roughness: number } | null;
} {
  const base = Math.min(1, Math.max(0.05, args.opacity ?? 1));
  const xrayFactor = args.xray ? (args.selected ? 0.8 : 0.4) : 1;
  const opacity = base * xrayFactor;
  return {
    emissiveHex: args.colliding ? 0xef4444 : args.selected ? 0x06b6d4 : 0x000000,
    emissiveIntensity: args.colliding ? 0.45 : args.selected ? 0.35 : 0,
    transparent: opacity < 0.999,
    opacity,
    depthWrite: opacity >= 0.999,
    override: resolveAccessoryMaterialOverride(args.material),
  };
}

function applyMaterialState(group: Group, state: ReturnType<typeof accessoryMaterialState>): void {
  group.traverse((obj) => {
    const m = obj as Mesh;
    if (!m.isMesh || !m.material) return;
    const mat = m.material as MeshStandardMaterial;
    if (!m.userData.__origMat && 'color' in mat && mat.color) {
      m.userData.__origMat = {
        colorHex: `#${mat.color.getHexString()}`,
        metalness: typeof mat.metalness === 'number' ? mat.metalness : 0.2,
        roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.55,
      };
    }
    const orig = m.userData.__origMat as { colorHex: string; metalness: number; roughness: number } | undefined;
    if ('color' in mat && mat.color) {
      const target = state.override ?? orig;
      if (target) {
        mat.color.set(target.colorHex);
        if (typeof mat.metalness === 'number') mat.metalness = target.metalness;
        if (typeof mat.roughness === 'number') mat.roughness = target.roughness;
      }
    }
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
  proto: Group,
  selected: boolean,
  xray: boolean,
  colliding: boolean,
  opacity?: number,
  material?: AccessoryMaterialOverride,
): Group {
  const clone = proto.clone(true);
  clone.traverse((obj) => {
    const m = obj as Mesh;
    if (!m.isMesh || !m.material) return;
    const orig = (Array.isArray(m.material) ? m.material[0] : m.material) as MeshStandardMaterial;
    m.material = orig.clone();
  });
  applyMaterialState(clone, accessoryMaterialState({ selected, colliding, xray, opacity, material }));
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
  placementMode = null,
  onPlaceAtBoardXy,
  onCancelPlacement,
  onDragAccessory,
  onDragEnd,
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
  // Bumped on renderer teardown so in-flight proto parses from the dead
  // scene are disposed/retried instead of resurrecting into the new one.
  const protoGenerationRef = useRef(0);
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
  const placementRef = useRef(placementMode);
  placementRef.current = placementMode;
  const onPlaceRef = useRef(onPlaceAtBoardXy);
  onPlaceRef.current = onPlaceAtBoardXy;
  const onCancelPlacementRef = useRef(onCancelPlacement);
  onCancelPlacementRef.current = onCancelPlacement;
  const onDragRef = useRef(onDragAccessory);
  onDragRef.current = onDragAccessory;
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  // App passes an inline getCameraPose closure (new identity every render).
  // It must live in a ref, never in effect deps: depending on it tore down
  // the whole scene/proto cache on every App render (e.g. clicking off a
  // part), and the instance-sync effect did not re-run to repopulate it —
  // the accessory vanished until hide/unhide forced a resync.
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;

  // Sync WebGL renderer + animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    // preserveDrawingBuffer ensures capture.ts / Export PNG read the live frame synchronously.
    const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(getDevicePixelRatio());
    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 0.9));
    const key = new DirectionalLight(0xffffff, 1.1);
    key.position.set(0.05, 0.12, 0.08);
    scene.add(key);
    const fill = new DirectionalLight(0xcbd5e1, 0.6);
    fill.position.set(-0.08, -0.05, -0.06);
    scene.add(fill);
    const previewRing = new Mesh(
      new RingGeometry(0.0014, 0.0022, 32),
      new MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false }),
    );
    previewRing.rotation.x = -Math.PI / 2;
    previewRing.visible = false;
    scene.add(previewRing);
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

    const renderOnce = () => {
      const pose = getCameraPoseRef.current();
      if (!pose) {
        renderer.clear();
        return false;
      }
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
      return true;
    };
    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      resize();
      renderOnce();
    };
    rafId = requestAnimationFrame(renderFrame);

    // Capture compositing (presentation/capture.ts) asks for a synchronous
    // re-render at the board capture's pixel size so scale-2 PNG/deck shots
    // don't stretch this live DPR canvas. Event name must match
    // ACCESSORIES_CAPTURE_EVENT in capture.ts (string literal here to avoid
    // pulling the presentation chunk into the overlay chunk).
    const onCaptureRequest = (e: Event) => {
      const detail = (e as CustomEvent<{
        targetWidth: number;
        targetHeight: number;
        result: HTMLCanvasElement | null;
      }>).detail;
      if (!detail || detail.result) return;
      const parent = canvas.parentElement;
      if (!parent) return;
      const cssW = Math.max(1, parent.clientWidth);
      const cssH = Math.max(1, parent.clientHeight);
      const prevPixelRatio = renderer.getPixelRatio();
      const prevAspect = camera.aspect;
      try {
        // Render at exact target pixels: CSS size = target, pixelRatio 1.
        renderer.setPixelRatio(1);
        renderer.setSize(detail.targetWidth, detail.targetHeight, false);
        camera.aspect = detail.targetWidth / detail.targetHeight;
        camera.updateProjectionMatrix();
        if (!renderOnce()) return;
        const snap = document.createElement('canvas');
        snap.width = detail.targetWidth;
        snap.height = detail.targetHeight;
        const ctx = snap.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(canvas, 0, 0, snap.width, snap.height);
        detail.result = snap;
      } catch {
        detail.result = null;
      } finally {
        renderer.setPixelRatio(prevPixelRatio);
        renderer.setSize(cssW, cssH, false);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderOnce();
      }
    };
    window.addEventListener('pcb3d:accessories-capture', onCaptureRequest);

    const projectBoardPlane = (e: PointerEvent, side: AccessorySide): Vector3 | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      const ray = new Raycaster();
      ray.setFromCamera(ndc, camera);
      const halfThickM = Math.max(0.0001, (lookupRef.current.boardThicknessMm ?? 1.6) / 2000);
      const planeY = side === 'BOTTOM' ? -halfThickM : halfThickM;
      const plane = new Plane(new Vector3(0, 1, 0), -planeY);
      const hit = new Vector3();
      return ray.ray.intersectPlane(plane, hit) ? hit : null;
    };

    // Click-to-select, click-to-place, and Alt(XY)/Shift(Z) live drag
    let downX = 0;
    let downY = 0;
    let dragState: { id: string; mode: 'xy' | 'z'; startX: number; startY: number; lastWorld: Vector3 | null } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      downX = e.clientX;
      downY = e.clientY;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('aside, header, nav, [role="dialog"], [role="menu"], [data-camera-nav-ignore]')) return;
      if (!placementRef.current?.active && (e.altKey || e.shiftKey) && selectedRef.current && onDragRef.current) {
        const sel = accessoriesRef.current.find((a) => a.id === selectedRef.current);
        // Only hijack Alt/Shift+click when it actually lands on the selected
        // accessory (ray vs its padded world AABB, inside the canvas).
        // Modifier clicks elsewhere must reach selection/camera gestures.
        const rect = canvas.getBoundingClientRect();
        const insideCanvas = e.clientX >= rect.left && e.clientX <= rect.right
          && e.clientY >= rect.top && e.clientY <= rect.bottom
          && rect.width > 0 && rect.height > 0;
        const inst = sel ? instancesRef.current.get(sel.id) : undefined;
        let hitsSelected = false;
        if (insideCanvas && inst) {
          const pose = getCameraPoseRef.current();
          if (pose) {
            camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
            camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
            camera.updateMatrixWorld();
          }
          const ndc = new Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          );
          const ray = new Raycaster();
          ray.setFromCamera(ndc, camera);
          const box = new Box3().setFromObject(inst.group);
          if (!box.isEmpty() && Number.isFinite(box.min.x)) {
            box.expandByScalar(0.0005); // 0.5 mm grab padding
            hitsSelected = rayIntersectsAabb(
              [ray.ray.origin.x, ray.ray.origin.y, ray.ray.origin.z],
              [ray.ray.direction.x, ray.ray.direction.y, ray.ray.direction.z],
              [box.min.x, box.min.y, box.min.z],
              [box.max.x, box.max.y, box.max.z],
            );
          }
        }
        if (sel && !sel.locked && hitsSelected) {
          e.preventDefault();
          e.stopPropagation();
          dragState = {
            id: sel.id,
            mode: e.shiftKey ? 'z' : 'xy',
            startX: e.clientX,
            startY: e.clientY,
            lastWorld: projectBoardPlane(e, sel.side),
          };
        }
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragState && onDragRef.current) {
        const sel = accessoriesRef.current.find((a) => a.id === dragState!.id);
        if (!sel || sel.locked) { dragState = null; return; }
        if (dragState.mode === 'z') {
          const dyPx = dragState.startY - e.clientY;
          dragState.startY = e.clientY;
          if (Math.abs(dyPx) > 0) {
            onDragRef.current(dragState.id, { dxMm: 0, dyMm: 0, dzMm: Number((dyPx * 0.05).toFixed(3)) });
          }
        } else {
          const cur = projectBoardPlane(e, sel.side);
          if (cur && dragState.lastWorld) {
            const dxMm = (cur.x - dragState.lastWorld.x) * 1000;
            const dyMm = -(cur.z - dragState.lastWorld.z) * 1000;
            dragState.lastWorld = cur;
            if (Math.hypot(dxMm, dyMm) > 1e-4) {
              onDragRef.current(dragState.id, { dxMm, dyMm, dzMm: 0 });
            }
          }
        }
        return;
      }
      if (placementRef.current?.active) {
        const hit = projectBoardPlane(e, placementRef.current.side);
        if (hit) {
          previewRing.position.set(hit.x, hit.y + (placementRef.current.side === 'BOTTOM' ? -0.0001 : 0.0001), hit.z);
          previewRing.visible = true;
        } else {
          previewRing.visible = false;
        }
      } else if (previewRing.visible) {
        previewRing.visible = false;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragState) {
        dragState = null;
        onDragEndRef.current?.();
        return;
      }
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('aside, header, nav, [role="dialog"], [role="menu"], [data-camera-nav-ignore]')) return;
      const rect = canvas.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      if (placementRef.current?.active && onPlaceRef.current) {
        const hit = projectBoardPlane(e, placementRef.current.side);
        if (hit) {
          previewRing.visible = false;
          e.preventDefault();
          e.stopPropagation();
          onPlaceRef.current(Number((hit.x * 1000).toFixed(3)), Number((-hit.z * 1000).toFixed(3)));
          return;
        }
      }
      if (!onSelectRef.current) return;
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && placementRef.current?.active) {
        previewRing.visible = false;
        e.preventDefault();
        e.stopPropagation();
        onCancelPlacementRef.current?.();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      protoGenerationRef.current += 1;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pcb3d:accessories-capture', onCaptureRequest);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('keydown', onKeyDown, true);
      scene.remove(previewRing);
      previewRing.geometry.dispose();
      (previewRing.material as Material).dispose();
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
  }, [visible]);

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

    const ensureStepLoader = () => {
      if (!stepLoaderRef.current) {
        stepLoaderRef.current = createFastStepLoader({ preset: 'balanced' });
      }
      return stepLoaderRef.current;
    };

    // Shared across sync-effect runs: rerunning this effect (click off,
    // isolate, nudge) must not abort/reject a parse the next run awaits.
    // The never-aborted signal keeps STEP tessellation alive; only a
    // renderer teardown (generation bump) invalidates it, and then the
    // retry below re-parses in the live generation instead of leaving
    // the accessory blank until hide/unhide.
    const loadProto = (modelId: string): Promise<Group> =>
      loadSharedAccessoryProtoWithRetry(
        () => loadSharedAccessoryProto({
          modelId,
          cache: protoCacheRef.current,
          loading: loadingRef.current,
          generation: protoGenerationRef,
          parse: () => parseModelToGroup(modelId, ensureStepLoader(), new AbortController().signal),
          dispose: disposeGroup,
        }),
        () => !cancelled && Boolean(sceneRef.current),
      );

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
        // Update highlight/xray/opacity/material state cheaply without re-parsing
        applyMaterialState(existing.group, accessoryMaterialState({
          selected: acc.id === selectedAccessoryId,
          colliding: Boolean(collidingAccessoryIds?.has(acc.id)),
          xray: xrayActive,
          opacity: acc.opacity,
          material: acc.material,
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
            proto,
            acc.id === selectedRef.current,
            xrayRef.current,
            Boolean(collidingRef.current?.has(acc.id)),
            latest.opacity,
            latest.material,
          );
          const tf = resolveAccessoryTransform(latest, lookupRef.current);
          instGroup.position.set(tf.positionM[0], tf.positionM[1], tf.positionM[2]);
          instGroup.rotation.set(tf.rotationRad[0], tf.rotationRad[1], tf.rotationRad[2], 'XYZ');
          instGroup.scale.setScalar(tf.scale);
          sceneRef.current.add(instGroup);
          instancesRef.current.set(acc.id, { modelId: acc.modelId, group: instGroup });
        })
        .catch((err) => {
          if (!cancelled && err instanceof Error && !(err instanceof StaleAccessoryProtoError)) {
            onErrorRef.current?.(`Accessory "${acc.label}": ${err.message}`);
          }
        });
    }
    return () => {
      // Only this run's instance insertion is cancelled; the shared proto
      // parse keeps going and caches for the next run.
      cancelled = true;
    };
  }, [visible, accessories, selectedAccessoryId, xrayActive, isolatedAccessoryId, collidingAccessoryIds, lookup]);

  const anyShown = accessories.some((a) => a.visible && (!isolatedAccessoryId || a.id === isolatedAccessoryId));
  if (!visible || (accessories.length === 0 && !placementMode?.active)) return null;
  return (
    <canvas
      ref={canvasRef}
      data-testid="user-accessories-canvas"
      data-accessories-hidden={anyShown ? '0' : '1'}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
