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
  ];
  for (const layer of layers) {
    if (!layer.getRenderKey) return null;
    parts.push(`${layer.id}:${layer.getRenderKey()}`);
  }
  return parts.join('|');
}

export interface SharedOverlayHostProps {
  children: ReactNode;
}

export function SharedOverlayHost({ children }: SharedOverlayHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const layersRef = useRef<Map<string, SharedOverlayLayer>>(new Map());
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const lastSizeKeyRef = useRef('');
  const lastRenderKeyRef = useRef('');
  const dirtyRef = useRef(true);
  const [layerSig, setLayerSig] = useState('');
  const [hasLayers, setHasLayers] = useState(false);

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
    }
    setLayerSig((prev) => (prev === sig ? prev : sig));
    setHasLayers(all.length > 0);
  }, []);

  const disposeRenderer = useCallback(() => {
    const renderer = rendererRef.current;
    rendererRef.current = null;
    cameraRef.current = null;
    lastSizeKeyRef.current = '';
    lastRenderKeyRef.current = '';
    if (renderer) {
      try {
        renderer.dispose();
      } catch {
        // ignore disposal errors on torn-down contexts
      }
    }
  }, []);

  const ensureRenderer = useCallback((): { renderer: WebGLRenderer; camera: PerspectiveCamera; canvas: HTMLCanvasElement } | null => {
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

  // Single rAF loop shared by all active overlays.
  useEffect(() => {
    if (!hasLayers) return;
    let rafId = 0;
    const tick = () => {
      const enabled = sortOverlayLayers(layersRef.current.values()).filter((l) => (l.enabled ? l.enabled() : true));
      syncDomAttrs();
      renderLayerList(enabled, false);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [hasLayers, renderLayerList, syncDomAttrs]);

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
    disposeRenderer();
  }, [disposeRenderer]);

  const api = useMemo<SharedOverlayHostApi>(() => ({
    registerLayer,
    notifyDirty,
    renderNow,
    captureLayers,
    getCanvas: () => canvasRef.current,
    getCamera: () => cameraRef.current,
  }), [captureLayers, notifyDirty, registerLayer, renderNow]);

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
