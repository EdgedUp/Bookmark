/**
 * SharedOverlayHost — single WebGLRenderer + canvas for all 3D viewport overlays.
 *
 * Previously each overlay (VirtualDepopGhostOverlay, CopperIslandOverlay,
 * CopperPathOverlay fallback, Rework3DOverlay, UserAccessoriesOverlay) spun up
 * its own WebGLRenderer with preserveDrawingBuffer: true (6 simultaneous WebGL
 * contexts alongside BoardViewer, near Safari/mobile limits).
 *
 * This host mounts one lazily-created WebGLRenderer and composites every
 * registered overlay Scene in deterministic order (clearDepth between layers so
 * overlays stack cleanly like CSS canvases without cross-layer Z-fighting).
 * Capture events render strictly the requested layer IDs at target pixels so
 * Review/Presentation/PNG and Rework traveler exports never bleed across layers.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PerspectiveCamera, WebGLRenderer, type Scene } from 'three';
import { VIEWER_CAMERA_FOV_DEG } from '../core/cameraNavigation';
import { getDevicePixelRatio } from '../utils/devicePixelRatio';
import {
  attachWebglContextListeners,
  getWebglLoseContextExt,
  restoreWebglContextAndWait,
  type GpuMemoryInfo,
  type WebglLoseContextExt,
} from '../utils/gpuRecovery';

export const SHARED_OVERLAY_CAPTURE_EVENT = 'pcb3d:shared-overlay-capture';
export const ACCESSORIES_CAPTURE_EVENT = 'pcb3d:accessories-capture';

export const OVERLAY_ORDER = {
  depopGhosts: 10,
  copperIsland: 20,
  copperPath: 30,
  rework: 40,
  accessories: 50,
} as const;

export interface OverlayCameraPose {
  position: [number, number, number];
  target: [number, number, number];
  up?: [number, number, number];
}

export interface SharedOverlayLayer {
  id: string;
  order: number;
  scene: Scene;
  getCameraPose: () => OverlayCameraPose | null;
  /** When false, layer stays registered (preserving caches) but is skipped during render/capture. */
  enabled?: () => boolean;
  /** Optional hook executed before rendering this layer (e.g. DOM label projection, top/bot rebuild). */
  onBeforeRender?: (camera: PerspectiveCamera, width: number, height: number, pose: OverlayCameraPose) => void;
  /** Return a stable key when idle-skip is desired; omit to render every frame while enabled. */
  getRenderKey?: () => string;
  /** When false, excluded from capture snapshots even if enabled (e.g. hidden accessories). */
  capturable?: () => boolean;
  /** Optional hook invoked after a WebGL context loss/restore so layers can rebuild custom GPU resources. */
  onContextRestored?: () => void;
}

export interface SharedOverlayCaptureRequest {
  layerIds: readonly string[];
  targetWidth: number;
  targetHeight: number;
  result: HTMLCanvasElement | null;
}

export interface SharedOverlayHostApi {
  registerLayer: (layer: SharedOverlayLayer) => () => void;
  notifyDirty: () => void;
  renderNow: () => void;
  captureLayers: (layerIds: readonly string[], targetWidth: number, targetHeight: number) => HTMLCanvasElement | null;
  getCanvas: () => HTMLCanvasElement | null;
  getCamera: () => PerspectiveCamera | null;
  getRendererInfo: () => GpuMemoryInfo | null;
  isContextLost: () => boolean;
  loseContext: () => boolean;
  /** Resolves true only after webglcontextrestored actually fired
   *  (or the context was never lost); false = still lost, retryable. */
  restoreContext: () => Promise<boolean>;
  /** Repaint/rebuild layers; refuses (false) while the live GL
   *  context is still lost instead of clearing the lost flag. */
  forceRestore: () => boolean;
}

const SharedOverlayContext = createContext<SharedOverlayHostApi | null>(null);

export function useSharedOverlayHost(): SharedOverlayHostApi | null {
  return useContext(SharedOverlayContext);
}

/** Pure helper: deterministic ascending paint order (ties broken by id). */
export function sortOverlayLayers<T extends { id: string; order: number }>(layers: Iterable<T>): T[] {
  return [...layers].sort((a, b) => (a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id)));
}

/** Pure helper: filter registered layers for a targeted capture snapshot. */
export function filterCaptureLayers<T extends { id: string; order: number; enabled?: () => boolean; capturable?: () => boolean }>(
  layers: Iterable<T>,
  layerIds: readonly string[],
): T[] {
  const wanted = new Set(layerIds);
  return sortOverlayLayers(
    [...layers].filter((l) => wanted.has(l.id) && (l.enabled ? l.enabled() : true) && (l.capturable ? l.capturable() : true)),
  );
}

/**
 * Pure helper: returns null when any enabled layer omits getRenderKey (forcing
 * live per-frame redraw), else composes a stable key across pose/size/layers.
 */
export function composeSharedRenderKey(
  pose: OverlayCameraPose,
  width: number,
  height: number,
  pixelRatio: number,
  layers: ReadonlyArray<{ id: string; getRenderKey?: () => string }>,
): string | null {
  const parts: string[] = [
    `${width}x${height}@${pixelRatio}`,
    ...pose.position.map((n) => n.toFixed(6)),
    ...pose.target.map((n) => n.toFixed(6)),
    ...(pose.up ?? [0, 1, 0]).map((n) => n.toFixed(6)),
  ];
  for (const layer of layers) {
    if (!layer.getRenderKey) return null;
    parts.push(`${layer.id}:${layer.getRenderKey()}`);
  }
  return parts.join('|');
}

export interface SharedOverlayHostProps {
  children: ReactNode;
  onContextLost?: (info: { api: 'WebGL'; message: string }) => void;
  onContextRestored?: () => void;
  onHostReady?: (api: SharedOverlayHostApi | null) => void;
}

export function SharedOverlayHost({
  children,
  onContextLost,
  onContextRestored,
  onHostReady,
}: SharedOverlayHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layersRef = useRef<Map<string, SharedOverlayLayer>>(new Map());
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const loseExtRef = useRef<WebglLoseContextExt | null>(null);
  const contextLostRef = useRef(false);
  const [contextLost, setContextLost] = useState(false);
  const lastSizeKeyRef = useRef('');
  const lastRenderKeyRef = useRef('');
  const dirtyRef = useRef(true);
  const [layerSig, setLayerSig] = useState('');
  const [hasLayers, setHasLayers] = useState(false);
  const onContextLostRef = useRef(onContextLost);
  const onContextRestoredRef = useRef(onContextRestored);
  onContextLostRef.current = onContextLost;
  onContextRestoredRef.current = onContextRestored;

  const syncDomAttrs = useCallback(() => {
    const canvas = canvasRef.current;
    const all = sortOverlayLayers(layersRef.current.values());
    const enabled = all.filter((l) => (l.enabled ? l.enabled() : true));
    const sig = enabled.map((l) => l.id).join(',');
    const accLayer = layersRef.current.get('accessories');
    const accVisible = Boolean(accLayer && (accLayer.capturable ? accLayer.capturable() : (accLayer.enabled ? accLayer.enabled() : true)));
    if (canvas) {
      canvas.dataset.overlayLayers = sig;
      canvas.dataset.accessoriesHidden = accVisible ? '0' : '1';
      canvas.dataset.contextLost = contextLostRef.current ? '1' : '0';
    }
    setLayerSig((prev) => (prev === sig ? prev : sig));
    setHasLayers(all.length > 0);
  }, []);

  const disposeRenderer = useCallback((clearLoseExt = true) => {
    const renderer = rendererRef.current;
    rendererRef.current = null;
    cameraRef.current = null;
    lastSizeKeyRef.current = '';
    lastRenderKeyRef.current = '';
    if (clearLoseExt) loseExtRef.current = null;
    if (renderer) {
      try {
        renderer.dispose();
      } catch {
        // ignore disposal errors on torn-down contexts
      }
    }
  }, []);

  const ensureRenderer = useCallback((): { renderer: WebGLRenderer; camera: PerspectiveCamera; canvas: HTMLCanvasElement } | null => {
    if (contextLostRef.current) return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    if (rendererRef.current && cameraRef.current) {
      return { renderer: rendererRef.current, camera: cameraRef.current, canvas };
    }
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      return null;
    }
    try {
      const ext = getWebglLoseContextExt(renderer.getContext());
      if (ext) loseExtRef.current = ext;
    } catch {
      // ignore if extension probe fails
    }
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(getDevicePixelRatio(), 2));
    const camera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    rendererRef.current = renderer;
    cameraRef.current = camera;
    lastSizeKeyRef.current = '';
    lastRenderKeyRef.current = '';
    return { renderer, camera, canvas };
  }, []);

  const renderLayerList = useCallback((
    layers: SharedOverlayLayer[],
    force = false,
  ): boolean => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return false;
    if (layers.length === 0) {
      if (rendererRef.current) {
        rendererRef.current.clear(true, true, true);
      }
      lastRenderKeyRef.current = '';
      dirtyRef.current = false;
      return false;
    }
    const pose = layers.find((l) => l.getCameraPose())?.getCameraPose() ?? null;
    const w = Math.max(1, Math.floor(parent.clientWidth));
    const h = Math.max(1, Math.floor(parent.clientHeight));
    if (!pose || w <= 1 || h <= 1) {
      if (rendererRef.current) rendererRef.current.clear(true, true, true);
      return false;
    }
    const ctx = ensureRenderer();
    if (!ctx) return false;
    const { renderer, camera } = ctx;
    const pixelRatio = Math.min(getDevicePixelRatio(), 2);
    const key = force ? null : composeSharedRenderKey(pose, w, h, pixelRatio, layers);
    if (!force && !dirtyRef.current && key !== null && key === lastRenderKeyRef.current) {
      return false;
    }
    dirtyRef.current = false;
    lastRenderKeyRef.current = key ?? '';
    const sizeKey = `${w}x${h}@${pixelRatio}`;
    if (sizeKey !== lastSizeKeyRef.current) {
      lastSizeKeyRef.current = sizeKey;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.up.set(pose.up?.[0] ?? 0, pose.up?.[1] ?? 1, pose.up?.[2] ?? 0);
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    camera.updateMatrixWorld(true);
    renderer.clear(true, true, true);
    for (const layer of layers) {
      layer.onBeforeRender?.(camera, w, h, pose);
      renderer.clearDepth();
      renderer.render(layer.scene, camera);
    }
    return true;
  }, [ensureRenderer]);

  const renderNow = useCallback(() => {
    const enabled = sortOverlayLayers(layersRef.current.values()).filter((l) => (l.enabled ? l.enabled() : true));
    syncDomAttrs();
    renderLayerList(enabled, true);
  }, [renderLayerList, syncDomAttrs]);

  const captureLayers = useCallback((
    layerIds: readonly string[],
    targetWidth: number,
    targetHeight: number,
  ): HTMLCanvasElement | null => {
    const selected = filterCaptureLayers(layersRef.current.values(), layerIds);
    if (selected.length === 0) return null;
    const pose = selected.find((l) => l.getCameraPose())?.getCameraPose() ?? null;
    const ctx = ensureRenderer();
    const parent = canvasRef.current?.parentElement;
    if (!ctx || !pose || !parent) return null;
    const { renderer, camera, canvas } = ctx;
    const cssW = Math.max(1, parent.clientWidth);
    const cssH = Math.max(1, parent.clientHeight);
    const prevPixelRatio = renderer.getPixelRatio();
    const prevAspect = camera.aspect;
    const tw = Math.max(1, Math.round(targetWidth));
    const th = Math.max(1, Math.round(targetHeight));
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(tw, th, false);
      camera.aspect = tw / th;
      camera.updateProjectionMatrix();
      camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      camera.up.set(pose.up?.[0] ?? 0, pose.up?.[1] ?? 1, pose.up?.[2] ?? 0);
      camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      camera.updateMatrixWorld(true);
      renderer.clear(true, true, true);
      for (const layer of selected) {
        renderer.clearDepth();
        renderer.render(layer.scene, camera);
      }
      const snap = document.createElement('canvas');
      snap.width = tw;
      snap.height = th;
      const snapCtx = snap.getContext('2d');
      if (!snapCtx) return null;
      snapCtx.drawImage(canvas, 0, 0, tw, th);
      return snap;
    } catch {
      return null;
    } finally {
      renderer.setPixelRatio(prevPixelRatio);
      renderer.setSize(cssW, cssH, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      lastSizeKeyRef.current = `${cssW}x${cssH}@${prevPixelRatio}`;
      dirtyRef.current = true;
      const enabled = sortOverlayLayers(layersRef.current.values()).filter((l) => (l.enabled ? l.enabled() : true));
      renderLayerList(enabled, true);
    }
  }, [ensureRenderer, renderLayerList]);

  const registerLayer = useCallback((layer: SharedOverlayLayer) => {
    layersRef.current.set(layer.id, layer);
    dirtyRef.current = true;
    syncDomAttrs();
    return () => {
      if (layersRef.current.get(layer.id) === layer) {
        layersRef.current.delete(layer.id);
        dirtyRef.current = true;
        syncDomAttrs();
        if (layersRef.current.size === 0) {
          disposeRenderer();
        }
      }
    };
  }, [disposeRenderer, syncDomAttrs]);

  const notifyDirty = useCallback(() => {
    dirtyRef.current = true;
    syncDomAttrs();
  }, [syncDomAttrs]);

  const liveContextLost = useCallback((): boolean => {
    // Never probe a virgin canvas: getContext would create a stray
    // context before any layer/renderer exists.
    if (!rendererRef.current && !loseExtRef.current && !contextLostRef.current) {
      return false;
    }
    const canvas = canvasRef.current;
    if (!canvas) return contextLostRef.current;
    try {
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      if (gl) return gl.isContextLost();
    } catch {
      // fall through to the cached flag
    }
    return contextLostRef.current;
  }, []);

  const forceRestore = useCallback((): boolean => {
    // Never declare restored while the live context is still lost
    // (e.g. a manual restore request the browser has not honored
    // yet, or no WEBGL_lose_context extension to request one with).
    if (liveContextLost()) {
      contextLostRef.current = true;
      setContextLost(true);
      syncDomAttrs();
      return false;
    }
    contextLostRef.current = false;
    setContextLost(false);
    lastSizeKeyRef.current = '';
    lastRenderKeyRef.current = '';
    dirtyRef.current = true;
    for (const layer of layersRef.current.values()) {
      try {
        layer.onContextRestored?.();
      } catch {
        // isolate layer rebuild errors
      }
    }
    syncDomAttrs();
    renderNow();
    return true;
  }, [liveContextLost, renderNow, syncDomAttrs]);

  const getRendererInfo = useCallback((): GpuMemoryInfo | null => {
    const renderer = rendererRef.current;
    if (!renderer) return null;
    try {
      return {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length,
      };
    } catch {
      return null;
    }
  }, []);

  const loseContext = useCallback((): boolean => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    let ext = loseExtRef.current;
    if (!ext && rendererRef.current) {
      try {
        ext = getWebglLoseContextExt(rendererRef.current.getContext());
        if (ext) loseExtRef.current = ext;
      } catch {
        ext = null;
      }
    }
    if (!ext) return false;
    try {
      ext.loseContext();
      return true;
    } catch {
      return false;
    }
  }, []);

  const restoreContext = useCallback(async (): Promise<boolean> => {
    if (!contextLostRef.current && !liveContextLost()) return true;
    let ext = loseExtRef.current;
    if (!ext) {
      // No extension to request restoration with: stay lost (the
      // browser may still restore on its own, which arrives via the
      // webglcontextrestored listener). Do not fake a restore.
      try {
        const canvas = canvasRef.current;
        const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
        ext = getWebglLoseContextExt(gl);
        if (ext) loseExtRef.current = ext;
      } catch {
        ext = null;
      }
      if (!ext) return false;
    }
    const restored = await restoreWebglContextAndWait({
      canvas: canvasRef.current,
      ext,
      isContextLost: liveContextLost,
      timeoutMs: 5_000,
    });
    if (!restored) {
      // Still lost: keep the flag set so state stays honest and a
      // later retry (or browser-initiated restore) can succeed.
      contextLostRef.current = true;
      setContextLost(true);
      syncDomAttrs();
      return false;
    }
    // The host's own webglcontextrestored listener normally runs
    // forceRestore first; run it here too in case ordering differs.
    return forceRestore();
  }, [forceRestore, liveContextLost, syncDomAttrs]);

  // WebGL context-loss / restoration listeners on the shared overlay canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return attachWebglContextListeners(canvas, {
      onLost: (event) => {
        const message = (typeof event.statusMessage === 'string' && event.statusMessage.trim())
          ? event.statusMessage
          : 'Overlay WebGL context was lost';
        contextLostRef.current = true;
        setContextLost(true);
        // Keep cached WEBGL_lose_context extension so debug restoreContext() works.
        disposeRenderer(false);
        syncDomAttrs();
        onContextLostRef.current?.({ api: 'WebGL', message });
      },
      onRestored: () => {
        forceRestore();
        onContextRestoredRef.current?.();
      },
    });
  }, [disposeRenderer, forceRestore, syncDomAttrs]);

  // Single rAF loop shared by all active overlays (paused while context is lost).
  useEffect(() => {
    if (!hasLayers || contextLost) return;
    let rafId = 0;
    const tick = () => {
      if (contextLostRef.current) return;
      const enabled = sortOverlayLayers(layersRef.current.values()).filter((l) => (l.enabled ? l.enabled() : true));
      syncDomAttrs();
      renderLayerList(enabled, false);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [contextLost, hasLayers, renderLayerList, syncDomAttrs]);

  // Capture event listeners: single WebGL context renders strictly the requested layer(s).
  useEffect(() => {
    const onSharedCapture = (e: Event) => {
      const detail = (e as CustomEvent<SharedOverlayCaptureRequest>).detail;
      if (!detail || detail.result) return;
      detail.result = captureLayers(detail.layerIds, detail.targetWidth, detail.targetHeight);
    };
    const onAccessoryCapture = (e: Event) => {
      const detail = (e as CustomEvent<{ targetWidth: number; targetHeight: number; result: HTMLCanvasElement | null }>).detail;
      if (!detail || detail.result) return;
      detail.result = captureLayers(['accessories'], detail.targetWidth, detail.targetHeight);
    };
    window.addEventListener(SHARED_OVERLAY_CAPTURE_EVENT, onSharedCapture);
    window.addEventListener(ACCESSORIES_CAPTURE_EVENT, onAccessoryCapture);
    return () => {
      window.removeEventListener(SHARED_OVERLAY_CAPTURE_EVENT, onSharedCapture);
      window.removeEventListener(ACCESSORIES_CAPTURE_EVENT, onAccessoryCapture);
    };
  }, [captureLayers]);

  // Final cleanup on unmount.
  useEffect(() => () => {
    layersRef.current.clear();
    disposeRenderer(true);
  }, [disposeRenderer]);

  const api = useMemo<SharedOverlayHostApi>(() => ({
    registerLayer,
    notifyDirty,
    renderNow,
    captureLayers,
    getCanvas: () => canvasRef.current,
    getCamera: () => cameraRef.current,
    getRendererInfo,
    isContextLost: () => contextLostRef.current,
    loseContext,
    restoreContext,
    forceRestore,
  }), [captureLayers, forceRestore, getRendererInfo, loseContext, notifyDirty, registerLayer, renderNow, restoreContext]);

  useEffect(() => {
    onHostReady?.(api);
    return () => {
      onHostReady?.(null);
    };
  }, [api, onHostReady]);

  return (
    <SharedOverlayContext.Provider value={api}>
      <canvas
        ref={canvasRef}
        data-testid="shared-overlay-canvas"
        data-overlay-layers={layerSig}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 h-full w-full ${hasLayers ? 'block' : 'hidden'}`}
      />
      {children}
    </SharedOverlayContext.Provider>
  );
}
