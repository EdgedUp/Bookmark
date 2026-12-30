/**
 * GPU device/context-loss resilience helpers.
 *
 * The PCB 3D viewer renders onto two distinct GPU surfaces:
 *   1. Main viewer (`<board-viewer>`): Three.js `WebGPURenderer` (WebGPU when
 *      available, or WebGL2 fallback via `?backend=webgl`).
 *   2. Overlay host (`SharedOverlayHost`): Three.js `WebGLRenderer`.
 *
 * Note on `@boardui/viewer`: its internal `#renderer` is a private ES class
 * field and exposes no `onDeviceLost` / `GPUDevice` accessor. WebGL2 context
 * loss is observed directly on the viewer's open-shadow `<canvas>` via
 * `webglcontextlost` / `webglcontextrestored`. WebGPU device loss is observed
 * via an idempotent `GPUAdapter.prototype.requestDevice` tracker installed
 * before `<BoardViewer>` mounts. (Three.js's `WebGPUBackend` also ignores
 * `info.reason === 'destroyed'`, so our tracker distinguishes intentional
 * teardown destroys from unexpected/debug-simulated loss.)
 */
import type {
  BoardAppearanceOptions,
  BoardLightingOptions,
  BoardViewerElement,
  CameraState,
  ClippingPlaneConfig,
} from '@boardui/viewer';

export type GpuRecoveryState = 'active' | 'lost' | 'restoring';
export type GpuSurfaceId = 'main' | 'overlay';
export type GpuApiKind = 'WebGL' | 'WebGPU';

export interface GpuLossInfo {
  surface: GpuSurfaceId;
  api: GpuApiKind;
  message: string;
  reason?: string | null;
  simulated?: boolean;
  timestamp: number;
}

export interface GpuMemoryInfo {
  geometries: number;
  textures: number;
  programs?: number;
}

export interface GpuRecoverySnapshot {
  state: GpuRecoveryState;
  lostSurfaces: GpuSurfaceId[];
  lossCount: number;
  restoreCount: number;
  lastLoss: GpuLossInfo | null;
  lastError: string | null;
}

export interface GpuRecoveryCallbacks {
  onPauseLoops?: (info: GpuLossInfo) => void;
  onNotifyLost?: (info: GpuLossInfo, snapshot: GpuRecoverySnapshot) => void;
  onRebuild: (surfaces: GpuSurfaceId[]) => Promise<void> | void;
  onRestored?: (surfaces: GpuSurfaceId[], snapshot: GpuRecoverySnapshot) => void;
  onRebuildFailed?: (error: Error, surfaces: GpuSurfaceId[], snapshot: GpuRecoverySnapshot) => void;
  onStateChange?: (snapshot: GpuRecoverySnapshot) => void;
}

export interface GpuRecoveryController {
  handleLost: (info: Omit<GpuLossInfo, 'timestamp'> & { timestamp?: number }) => boolean;
  handleSurfaceRestored: (surface: GpuSurfaceId) => Promise<boolean>;
  requestRestore: (surfacesOverride?: GpuSurfaceId[]) => Promise<boolean>;
  getSnapshot: () => GpuRecoverySnapshot;
  dispose: () => void;
}

/**
 * Pure state machine coordinating `active → lost → restoring → active`
 * across both the main viewer and overlay host surfaces.
 */
export function createGpuRecoveryStateMachine(
  callbacks: GpuRecoveryCallbacks,
): GpuRecoveryController {
  let disposed = false;
  let state: GpuRecoveryState = 'active';
  const lostSurfaces = new Set<GpuSurfaceId>();
  const pendingRestoreSurfaces = new Set<GpuSurfaceId>();
  let lossCount = 0;
  let restoreCount = 0;
  let lastLoss: GpuLossInfo | null = null;
  let lastError: string | null = null;
  let activeRebuild: Promise<boolean> | null = null;

  const snapshot = (): GpuRecoverySnapshot => ({
    state,
    lostSurfaces: [...lostSurfaces],
    lossCount,
    restoreCount,
    lastLoss,
    lastError,
  });

  const emitState = () => {
    if (!disposed) callbacks.onStateChange?.(snapshot());
  };

  const handleLost: GpuRecoveryController['handleLost'] = (rawInfo) => {
    if (disposed) return false;
    const isNewSurface = !lostSurfaces.has(rawInfo.surface);
    if (!isNewSurface && state === 'lost') return false;

    const info: GpuLossInfo = {
      ...rawInfo,
      timestamp: rawInfo.timestamp ?? Date.now(),
    };
    lostSurfaces.add(info.surface);
    pendingRestoreSurfaces.add(info.surface);
    lastLoss = info;
    lastError = null;
    if (isNewSurface) lossCount += 1;
    state = 'lost';

    callbacks.onPauseLoops?.(info);
    const snap = snapshot();
    callbacks.onNotifyLost?.(info, snap);
    emitState();
    return true;
  };

  const requestRestore: GpuRecoveryController['requestRestore'] = async (surfacesOverride) => {
    if (disposed) return false;
    if (activeRebuild) return activeRebuild;

    const targets = surfacesOverride && surfacesOverride.length > 0
      ? [...new Set(surfacesOverride)]
      : [...new Set([...pendingRestoreSurfaces, ...lostSurfaces])];
    if (targets.length === 0) return false;

    state = 'restoring';
    lastError = null;
    emitState();

    activeRebuild = (async () => {
      try {
        await callbacks.onRebuild(targets);
        if (disposed) return false;
        for (const s of targets) {
          lostSurfaces.delete(s);
          pendingRestoreSurfaces.delete(s);
        }
        if (lostSurfaces.size === 0) {
          state = 'active';
        } else {
          state = 'lost';
        }
        restoreCount += 1;
        const snap = snapshot();
        callbacks.onRestored?.(targets, snap);
        emitState();
        return true;
      } catch (err) {
        if (disposed) return false;
        const error = err instanceof Error ? err : new Error(String(err));
        lastError = error.message;
        for (const s of targets) {
          lostSurfaces.add(s);
          pendingRestoreSurfaces.add(s);
        }
        state = 'lost';
        const snap = snapshot();
        callbacks.onRebuildFailed?.(error, targets, snap);
        emitState();
        return false;
      } finally {
        activeRebuild = null;
      }
    })();

    return activeRebuild;
  };

  const handleSurfaceRestored: GpuRecoveryController['handleSurfaceRestored'] = async (surface) => {
    if (disposed) return false;
    if (!lostSurfaces.has(surface) && !pendingRestoreSurfaces.has(surface)) {
      return false;
    }
    lostSurfaces.delete(surface);
    pendingRestoreSurfaces.add(surface);
    if (lostSurfaces.size === 0) {
      return requestRestore([...pendingRestoreSurfaces]);
    }
    emitState();
    return false;
  };

  const dispose = () => {
    disposed = true;
    lostSurfaces.clear();
    pendingRestoreSurfaces.clear();
  };

  return {
    handleLost,
    handleSurfaceRestored,
    requestRestore,
    getSnapshot: snapshot,
    dispose,
  };
}

export interface WebglContextListenerHandlers {
  onLost: (event: Event & { statusMessage?: string }) => void;
  onRestored: (event: Event) => void;
}

/**
 * Attaches `webglcontextlost` (always calling `preventDefault()` so the
 * browser permits restoration) and `webglcontextrestored` listeners.
 */
export function attachWebglContextListeners(
  canvas: Pick<HTMLCanvasElement, 'addEventListener' | 'removeEventListener'>,
  handlers: WebglContextListenerHandlers,
): () => void {
  const onLost = (ev: Event) => {
    ev.preventDefault();
    handlers.onLost(ev as Event & { statusMessage?: string });
  };
  const onRestored = (ev: Event) => {
    handlers.onRestored(ev);
  };
  canvas.addEventListener('webglcontextlost', onLost, false);
  canvas.addEventListener('webglcontextrestored', onRestored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', onLost, false);
    canvas.removeEventListener('webglcontextrestored', onRestored, false);
  };
}

export interface WebglLoseContextExt {
  loseContext: () => void;
  restoreContext: () => void;
}

export function getWebglLoseContextExt(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined,
): WebglLoseContextExt | null {
  if (!gl || typeof gl.getExtension !== 'function') return null;
  try {
    const ext = gl.getExtension('WEBGL_lose_context') as WebglLoseContextExt | null;
    if (!ext || typeof ext.loseContext !== 'function' || typeof ext.restoreContext !== 'function') {
      return null;
    }
    return ext;
  } catch {
    return null;
  }
}

/* ------------------------------------------- WebGPU device-loss tracker */

export interface TrackedGpuDevice {
  readonly lost: Promise<{ reason?: string; message?: string }>;
  destroy: () => void;
}

export type WebGpuLossListener = (info: {
  reason: string | null;
  message: string;
  simulated: boolean;
}) => void;

interface WebGpuTrackerState {
  installed: boolean;
  originalRequestDevice: ((...args: unknown[]) => Promise<TrackedGpuDevice>) | null;
  targetProto: { requestDevice: (...args: unknown[]) => Promise<TrackedGpuDevice> } | null;
  devices: Set<TrackedGpuDevice>;
  intentionalDestroy: WeakSet<TrackedGpuDevice>;
  simulatedLoss: WeakSet<TrackedGpuDevice>;
  listeners: Set<WebGpuLossListener>;
}

const gpuTracker: WebGpuTrackerState = {
  installed: false,
  originalRequestDevice: null,
  targetProto: null,
  devices: new Set(),
  intentionalDestroy: new WeakSet(),
  simulatedLoss: new WeakSet(),
  listeners: new Set(),
};

function notifyWebGpuLoss(reason: string | null, message: string, simulated: boolean) {
  for (const listener of [...gpuTracker.listeners]) {
    try {
      listener({ reason, message, simulated });
    } catch {
      // keep notifying remaining subscribers
    }
  }
}

function trackGpuDevice(device: TrackedGpuDevice) {
  gpuTracker.devices.add(device);
  const lostPromise = device?.lost;
  if (lostPromise && typeof lostPromise.then === 'function') {
    void lostPromise.then(
      (info) => {
        gpuTracker.devices.delete(device);
        const simulated = gpuTracker.simulatedLoss.has(device);
        const intentional = gpuTracker.intentionalDestroy.has(device);
        const reason = info?.reason ?? null;
        if (reason === 'destroyed' && intentional && !simulated) {
          return;
        }
        const message =
          (info?.message && info.message.trim()) ||
          (simulated ? 'Simulated WebGPU device loss' : 'WebGPU device was lost');
        notifyWebGpuLoss(reason, message, simulated);
      },
      () => {
        gpuTracker.devices.delete(device);
      },
    );
  }
}

/**
 * Installs an idempotent hook around `GPUAdapter.prototype.requestDevice` so
 * unexpected WebGPU device losses (and debug-simulated `device.destroy()`)
 * are surfaced to the recovery controller even though `@boardui/viewer` keeps
 * its internal `WebGPURenderer` private.
 */
export function installWebGpuDeviceTracker(
  protoOverride?: { requestDevice: (...args: unknown[]) => Promise<TrackedGpuDevice> } | null,
): boolean {
  if (gpuTracker.installed) return true;
  const proto = protoOverride !== undefined
    ? protoOverride
    : (typeof globalThis !== 'undefined' &&
        typeof (globalThis as { GPUAdapter?: { prototype?: { requestDevice?: (...args: unknown[]) => Promise<TrackedGpuDevice> } } }).GPUAdapter?.prototype?.requestDevice === 'function'
      ? (globalThis as unknown as { GPUAdapter: { prototype: { requestDevice: (...args: unknown[]) => Promise<TrackedGpuDevice> } } }).GPUAdapter.prototype
      : null);
  if (!proto || typeof proto.requestDevice !== 'function') return false;

  const original = proto.requestDevice;
  gpuTracker.originalRequestDevice = original;
  gpuTracker.targetProto = proto;
  gpuTracker.installed = true;

  proto.requestDevice = async function wrappedRequestDevice(this: unknown, ...args: unknown[]) {
    const device = await original.apply(this, args);
    if (device) trackGpuDevice(device);
    return device;
  };
  return true;
}

export function subscribeWebGpuDeviceLoss(listener: WebGpuLossListener): () => void {
  gpuTracker.listeners.add(listener);
  return () => {
    gpuTracker.listeners.delete(listener);
  };
}

export function getActiveWebGpuDevices(): TrackedGpuDevice[] {
  return [...gpuTracker.devices];
}

/**
 * Marks all currently tracked WebGPU devices as intentionally destroyed so
 * normal unmounts or recovery remounts do not trigger spurious loss toasts.
 */
export function markIntentionalWebGpuTeardown(): void {
  for (const device of gpuTracker.devices) {
    gpuTracker.intentionalDestroy.add(device);
  }
}

/**
 * Simulates an unexpected WebGPU device loss by destroying active device(s).
 * Returns `ok: false` when no WebGPU devices are active (e.g. WebGL2 backend).
 */
export function simulateWebGpuDeviceLoss(): { ok: boolean; devicesDestroyed: number } {
  const active = [...gpuTracker.devices];
  if (active.length === 0) return { ok: false, devicesDestroyed: 0 };
  let destroyed = 0;
  for (const device of active) {
    gpuTracker.simulatedLoss.add(device);
    try {
      device.destroy();
      destroyed += 1;
    } catch {
      gpuTracker.devices.delete(device);
    }
  }
  return { ok: destroyed > 0, devicesDestroyed: destroyed };
}

/** Test-only helper to restore `GPUAdapter.prototype.requestDevice`. */
export function resetWebGpuDeviceTrackerForTests(): void {
  if (gpuTracker.targetProto && gpuTracker.originalRequestDevice) {
    gpuTracker.targetProto.requestDevice = gpuTracker.originalRequestDevice;
  }
  gpuTracker.installed = false;
  gpuTracker.originalRequestDevice = null;
  gpuTracker.targetProto = null;
  gpuTracker.devices.clear();
  gpuTracker.intentionalDestroy = new WeakSet();
  gpuTracker.simulatedLoss = new WeakSet();
  gpuTracker.listeners.clear();
}

/* ------------------------------------------- Viewer snapshot & restore */

export interface SavedLayerVisibility {
  id: string;
  visible: boolean;
}

export interface SavedNetHighlight {
  netId: string;
  netName: string;
  color: string;
}

export interface ViewerViewSnapshot {
  camera: CameraState | null;
  layers: SavedLayerVisibility[];
  selectionId: string | null;
  appearance: BoardAppearanceOptions;
  lighting: BoardLightingOptions | null;
  explodeFactor: number;
  clippingPlane: ClippingPlaneConfig | null;
  silkscreenLabelsVisible: boolean;
  highlightedNets: SavedNetHighlight[];
}

export type RestorableViewer = Pick<
  BoardViewerElement,
  | 'layers'
  | 'selection'
  | 'getCameraState'
  | 'setCameraState'
  | 'setLayerVisible'
  | 'select'
  | 'setAppearance'
  | 'setLighting'
  | 'setExplode'
  | 'setClippingPlane'
  | 'setSilkscreenLabelsVisible'
> & {
  loaded?: boolean;
  lighting?: BoardLightingOptions;
};

export interface ViewerSnapshotStoreSlice {
  selection: { id: string } | null;
  appearance: BoardAppearanceOptions;
  explodeFactor: number;
  clippingPlane: ClippingPlaneConfig | null;
  silkscreenLabelsVisible: boolean;
  highlightedNets: SavedNetHighlight[];
}

export function captureViewerSnapshot(
  viewer: Partial<RestorableViewer> | null | undefined,
  storeState: ViewerSnapshotStoreSlice,
  fallbackLighting?: BoardLightingOptions | null,
): ViewerViewSnapshot {
  let camera: CameraState | null = null;
  let layers: SavedLayerVisibility[] = [];
  let selectionId: string | null = storeState.selection?.id ?? null;
  let lighting: BoardLightingOptions | null = fallbackLighting ? { ...fallbackLighting } : null;

  if (viewer) {
    try {
      const pose = viewer.getCameraState?.();
      if (pose) {
        camera = {
          position: [pose.position[0], pose.position[1], pose.position[2]],
          target: [pose.target[0], pose.target[1], pose.target[2]],
        };
      }
    } catch {
      // ignore if viewer camera is unavailable during loss
    }
    try {
      if (Array.isArray(viewer.layers)) {
        layers = viewer.layers.map((l) => ({ id: l.id, visible: Boolean(l.visible) }));
      }
    } catch {
      // ignore
    }
    try {
      if (viewer.selection !== undefined && viewer.selection !== null) {
        selectionId = viewer.selection;
      }
    } catch {
      // ignore
    }
    try {
      const liveLighting = viewer.lighting;
      if (liveLighting) lighting = { ...liveLighting };
    } catch {
      // ignore
    }
  }

  return {
    camera,
    layers,
    selectionId,
    appearance: { ...storeState.appearance },
    lighting,
    explodeFactor: storeState.explodeFactor,
    clippingPlane: storeState.clippingPlane ? { ...storeState.clippingPlane } : null,
    silkscreenLabelsVisible: storeState.silkscreenLabelsVisible,
    highlightedNets: storeState.highlightedNets.map((h) => ({ ...h })),
  };
}

export function restoreViewerSnapshot(
  viewer: RestorableViewer,
  snapshot: ViewerViewSnapshot,
  reapplyHighlights?: (highlights: SavedNetHighlight[]) => void,
): void {
  for (const layer of snapshot.layers) {
    try {
      viewer.setLayerVisible(layer.id, layer.visible);
    } catch {
      // ignore layer ids absent in reloaded board
    }
  }
  try {
    viewer.setAppearance(snapshot.appearance);
  } catch {
    // ignore
  }
  if (snapshot.lighting) {
    try {
      viewer.setLighting(snapshot.lighting);
    } catch {
      // ignore
    }
  }
  try {
    viewer.setExplode(snapshot.explodeFactor, false);
  } catch {
    // ignore
  }
  try {
    viewer.setClippingPlane(snapshot.clippingPlane);
  } catch {
    // ignore
  }
  try {
    viewer.setSilkscreenLabelsVisible(snapshot.silkscreenLabelsVisible);
  } catch {
    // ignore
  }
  if (reapplyHighlights && snapshot.highlightedNets.length > 0) {
    try {
      reapplyHighlights(snapshot.highlightedNets);
    } catch {
      // ignore
    }
  }
  if (snapshot.selectionId) {
    try {
      viewer.select(snapshot.selectionId);
    } catch {
      // ignore
    }
  }
  if (snapshot.camera) {
    try {
      viewer.setCameraState(snapshot.camera, false);
    } catch {
      // ignore
    }
  }
}

/* ------------------------------------------- Debug hook helpers */

export interface DebugLoseResult {
  ok: boolean;
  api: GpuApiKind | 'none';
  surface: GpuSurfaceId | 'all';
  devicesDestroyed?: number;
  message?: string;
}

export interface Pcb3dDebugApi {
  loseContext: (target?: GpuSurfaceId | 'all') => DebugLoseResult;
  restoreContext: () => Promise<{ ok: boolean; restoredMain: boolean; restoredOverlay: boolean }>;
  getGpuState: () => GpuRecoverySnapshot & {
    backend: GpuApiKind | 'unknown';
    activeWebGpuDevices: number;
    overlayLost: boolean;
    overlayInfo: GpuMemoryInfo | null;
    mainStats: { backend: string; drawCalls: number; triangles: number; frames: number } | null;
  };
  getMemoryBaseline: () => {
    overlay: GpuMemoryInfo | null;
    mainBackend: string | null;
  };
}

declare global {
  interface Window {
    __pcb3dDebug?: Pcb3dDebugApi;
  }
}

export function isGpuDebugEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).has('debug');
  } catch {
    return false;
  }
}
