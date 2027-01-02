/**
 * Board-view capture + SVG rasterization for the presentation generator.
 *
 * Captures come from the live `<board-viewer>` canvas: pose the camera from
 * the board bounds, wait a frame, then draw the canvas into an offscreen
 * canvas synchronously (the drawing buffer may not be preserved, so the
 * grab must happen in the same task as the frame that rendered it). A
 * blank-frame check guards the preserveDrawingBuffer=false case; when the
 * raw canvas is blank we fall back to the viewer's own synchronous
 * `capturePng()` render, converted to JPEG. Any failure degrades to
 * "no image for that view" — capture never throws into the panel.
 *
 * Camera, explode factor, and layer visibility are snapshotted before the
 * first shot and restored afterwards, even on failure.
 *
 * Pure helpers (poseForView, svgDataUrl, normalizeSvgForRaster,
 * collectSvgElements, looksBlankJpeg) are unit-tested in
 * src/__tests__/presentationCapture.test.ts.
 */
import { applyViewerCameraPose, readViewerCameraPose, type CameraPose, type Vec3, type ViewerCameraLike } from '../../core/cameraNavigation';
import type { Deck, SlideElement } from './types';

export type CaptureViewId = 'hero' | 'iso-top' | 'iso-bottom' | 'profile' | 'exploded';

export interface CaptureViewDef {
  id: CaptureViewId;
  label: string;
  /** Camera azimuth around +Y, degrees (0 = looking along -Z at the board edge). */
  azimuthDeg: number;
  /** Camera elevation above the board plane, degrees (negative = underneath). */
  elevationDeg: number;
  /** Camera distance as a multiple of the board diagonal. */
  distanceFactor: number;
  /** Layer explode factor applied for this shot. */
  explode: number;
}

export const CAPTURE_VIEWS: readonly CaptureViewDef[] = [
  { id: 'hero', label: 'Hero (3/4 top)', azimuthDeg: 35, elevationDeg: 38, distanceFactor: 0.78, explode: 0 },
  { id: 'iso-top', label: 'Isometric top', azimuthDeg: 45, elevationDeg: 52, distanceFactor: 0.84, explode: 0 },
  { id: 'iso-bottom', label: 'Isometric bottom', azimuthDeg: 135, elevationDeg: -52, distanceFactor: 0.84, explode: 0 },
  { id: 'profile', label: 'Edge profile', azimuthDeg: 0, elevationDeg: 7, distanceFactor: 0.85, explode: 0 },
  { id: 'exploded', label: 'Exploded stackup', azimuthDeg: -35, elevationDeg: 32, distanceFactor: 0.96, explode: 0.85 },
];

export interface CaptureBounds {
  min: Vec3;
  max: Vec3;
}

const FALLBACK_BOUNDS: CaptureBounds = { min: [-0.05, 0, -0.04], max: [0.05, 0.004, 0.04] };

function isFiniteVec3(v: unknown): v is Vec3 {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function normalizeBounds(bounds: CaptureBounds | null | undefined): CaptureBounds {
  if (!bounds || !isFiniteVec3(bounds.min) || !isFiniteVec3(bounds.max)) return FALLBACK_BOUNDS;
  const min: Vec3 = [
    Math.min(bounds.min[0], bounds.max[0]),
    Math.min(bounds.min[1], bounds.max[1]),
    Math.min(bounds.min[2], bounds.max[2]),
  ];
  const max: Vec3 = [
    Math.max(bounds.min[0], bounds.max[0]),
    Math.max(bounds.min[1], bounds.max[1]),
    Math.max(bounds.min[2], bounds.max[2]),
  ];
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return diag > 1e-6 ? { min, max } : FALLBACK_BOUNDS;
}

export function boundsCenter(bounds: CaptureBounds | null | undefined): Vec3 {
  const b = normalizeBounds(bounds);
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
}

export function boundsDiagonal(bounds: CaptureBounds | null | undefined): number {
  const b = normalizeBounds(bounds);
  return Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
}

/**
 * Camera pose (world metres, Y up, board in the XZ plane) framing the
 * board for one capture view. Target is the board centre; distance scales
 * with the board diagonal so any board size fills the frame similarly.
 */
export function poseForView(
  bounds: CaptureBounds | null | undefined,
  view: CaptureViewId | CaptureViewDef,
): CameraPose {
  const def = typeof view === 'string'
    ? CAPTURE_VIEWS.find((v) => v.id === view) ?? CAPTURE_VIEWS[0]
    : view;
  const center = boundsCenter(bounds);
  const distance = Math.max(boundsDiagonal(bounds) * def.distanceFactor, 0.02);
  const az = (def.azimuthDeg * Math.PI) / 180;
  const el = (def.elevationDeg * Math.PI) / 180;
  const dir: Vec3 = [
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  ];
  return {
    position: [
      center[0] + dir[0] * distance,
      center[1] + dir[1] * distance,
      center[2] + dir[2] * distance,
    ],
    target: center,
    up: [
      -Math.sin(el) * Math.sin(az),
      Math.cos(el),
      -Math.sin(el) * Math.cos(az),
    ],
  };
}

/** Encode an SVG string as a data URL safe for `<img src>` (no innerHTML). */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Make an SVG string rasterizable standalone: guarantee the xmlns and an
 * explicit pixel size on the root element (browsers otherwise fall back to
 * a 300×150 intrinsic size, or refuse to load the image at all).
 */
export function normalizeSvgForRaster(svg: string, width: number, height: number): string {
  const trimmed = String(svg ?? '').trim();
  if (!/^<svg[\s>]/i.test(trimmed)) return trimmed;
  return trimmed.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
    let next = attrs;
    if (!/\bxmlns\s*=/.test(next)) next += ' xmlns="http://www.w3.org/2000/svg"';
    if (!/\bwidth\s*=/.test(next)) next += ` width="${Math.round(width)}"`;
    if (!/\bheight\s*=/.test(next)) next += ` height="${Math.round(height)}"`;
    return `<svg${next}>`;
  });
}

/**
 * Heuristic blank-frame check for a JPEG data URL: a uniform (cleared)
 * frame compresses to a tiny file relative to its pixel count, while a
 * rendered board — even a sparse one — is far denser.
 */
export function looksBlankJpeg(dataUrl: string | null | undefined, width: number, height: number): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return true;
  const comma = dataUrl.indexOf(',');
  const base64Len = comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length;
  const approxBytes = Math.floor((base64Len * 3) / 4);
  const pixels = Math.max(1, width * height);
  // Cleared-canvas JPEGs land well under 0.01 bytes/px; real frames are
  // typically >0.05 bytes/px even for a mostly-empty dark scene.
  return approxBytes < Math.max(1500, pixels * 0.012);
}

export interface SvgElementRef {
  /** deck.images key the rasterized JPEG is stored under. */
  key: string;
  slideId: string;
  /** Index of the element within slide.elements (dotted path when nested in columns). */
  indexPath: string;
  svg: string;
  caption?: string;
}

/**
 * Every SVG element in the deck, keyed `svg:<slideId>:<elementIndex>` —
 * the convention exporters use to look rasterized images up in
 * deck.images. SVGs nested inside `columns` get a dotted index path
 * (`svg:<slideId>:2.L.0`, matching the exporters' path convention) so they still rasterize without colliding.
 */
export function collectSvgElements(deck: Pick<Deck, 'slides'>): SvgElementRef[] {
  const out: SvgElementRef[] = [];
  const walk = (slideId: string, elements: SlideElement[], prefix: string) => {
    elements.forEach((el, i) => {
      const indexPath = prefix ? `${prefix}.${i}` : String(i);
      if (el.kind === 'svg' && el.svg) {
        out.push({ key: `svg:${slideId}:${indexPath}`, slideId, indexPath, svg: el.svg, caption: el.caption });
      } else if (el.kind === 'columns') {
        walk(slideId, el.left, `${indexPath}.L`);
        walk(slideId, el.right, `${indexPath}.R`);
      }
    });
  };
  for (const slide of deck.slides) walk(slide.id, slide.elements, '');
  return out;
}

/* ------------------------------------------------------------------ */
/* DOM capture (browser only; every entry point degrades gracefully)  */
/* ------------------------------------------------------------------ */

/** Structural subset of BoardViewerElement used for capture. */
export interface CaptureViewer {
  loaded?: boolean;
  explode?: number;
  layers?: ReadonlyArray<{ id: string; visible: boolean }>;
  shadowRoot?: { querySelector(selector: string): unknown } | null;
  querySelector?(selector: string): unknown;
  getCameraState(): CameraPose | null;
  setCameraState(state: CameraPose, animate?: boolean): void;
  getOverlayCamera?: ViewerCameraLike['getOverlayCamera'];
  setExplode(factor: number, animate?: boolean): void;
  setLayerVisible?(id: string, visible: boolean): void;
  getBoardBounds?(): CaptureBounds | null;
  capturePng?(options?: { transparent?: boolean; scale?: number; includeOverlays?: boolean }): string | null;
  setOverlaysVisible?(visible: boolean): void;
  getOverlaysVisible?(): boolean;
}

export interface CaptureOptions {
  views?: CaptureViewId[];
  /** JPEG quality 0..1 (default 0.87). */
  quality?: number;
  /** Longest edge of the captured JPEG in px (default 1600). */
  maxWidth?: number;
  /** Backdrop painted behind transparent pixels (default dark engineering bg). */
  background?: string;
  /** Extra settle time per view after posing, ms (default 60). */
  settleMs?: number;
  /** Include caller-mounted scene overlays (copper-path/route) in captures.
   *  Default true: a review snapshot is WYSIWYG. Clean-board deck views
   *  pass false explicitly (see PresentationPanel). */
  includeOverlays?: boolean;
  /** Include user accessory models (physical hardware on their own overlay
   *  canvas, distinct from scene route/copper overlays). Defaults to
   *  includeOverlays; clean-board deck views pass includeOverlays:false with
   *  includeAccessories:true so accessories still appear in decks. */
  includeAccessories?: boolean;
  /** Optional abort signal to stop capture and skip restoring state on board switch. */
  signal?: AbortSignal;
  onProgress?: (view: CaptureViewId, done: number, total: number) => void;
}

function nextFrame(): Promise<void> {
  // Race rAF against a timer: headless/background tabs can throttle rAF
  // indefinitely, which must never hang deck generation.
  return new Promise((resolve) => {
    let done = false;
    let raf1 = 0;
    let raf2 = 0;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(hardTimer);
      if (fallbackTimer !== null) clearTimeout(fallbackTimer);
      if (typeof cancelAnimationFrame === 'function') {
        if (raf1) cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      }
      resolve();
    };
    const hardTimer = setTimeout(finish, 300);
    if (typeof requestAnimationFrame === 'function') {
      raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(finish); });
    } else {
      fallbackTimer = setTimeout(finish, 16);
    }
  });
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export function findViewerCanvas(viewer: CaptureViewer | null | undefined): HTMLCanvasElement | null {
  if (!viewer) return null;
  try {
    const fromShadow = viewer.shadowRoot?.querySelector('canvas');
    if (fromShadow) return fromShadow as HTMLCanvasElement;
  } catch {
    // closed shadow root or detached element — fall through to light DOM
  }
  try {
    const fromLight = viewer.querySelector?.('canvas');
    if (fromLight) return fromLight as HTMLCanvasElement;
  } catch {
    // ignore
  }
  return null;
}

/** Sparse pixel-variance check: true when the canvas looks like a cleared frame. */
function canvasLooksBlank(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || canvas.width === 0 || canvas.height === 0) return true;
    const w = canvas.width;
    const h = canvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    const stepX = Math.max(1, Math.floor(w / 48));
    const stepY = Math.max(1, Math.floor(h / 27));
    let min = 255;
    let max = 0;
    let samples = 0;
    for (let y = stepY; y < h; y += stepY) {
      const rowOffset = y * w * 4;
      for (let x = stepX; x < w; x += stepX) {
        const idx = rowOffset + x * 4;
        const lum = 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
        if (lum < min) min = lum;
        if (lum > max) max = lum;
        samples += 1;
      }
    }
    return samples === 0 || max - min < 6;
  } catch {
    return false; // tainted/unreadable canvas: trust the JPEG size check instead
  }
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Finds the tight bounding box of non-background pixels in an RGBA buffer
 * and expands it by a balanced margin (default 7% of content extent).
 * Returns null if the frame is uniform or already fills >= 94% of both axes.
 */
export function computeContentCropRect(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  padFraction = 0.07,
): CropRect | null {
  if (width < 16 || height < 16 || rgba.length < width * height * 4) return null;
  // Sample corner pixel as background reference.
  const bgR = rgba[0];
  const bgG = rgba[1];
  const bgB = rgba[2];
  const step = Math.max(1, Math.floor(Math.min(width, height) / 220));
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += step) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += step) {
      const i = row + x * 4;
      const diff = Math.abs(rgba[i] - bgR) + Math.abs(rgba[i + 1] - bgG) + Math.abs(rgba[i + 2] - bgB);
      if (diff > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return null;
  const cw = maxX - minX + step;
  const ch = maxY - minY + step;
  if (cw < width * 0.03 && ch < height * 0.03) return null;
  const padX = Math.max(8, Math.round(cw * padFraction));
  const padY = Math.max(8, Math.round(ch * padFraction));
  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padY);
  const ex = Math.min(width, maxX + step + padX);
  const ey = Math.min(height, maxY + step + padY);
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw >= width * 0.94 && sh >= height * 0.94) return null;
  return { sx, sy, sw, sh };
}

/** Locate the live user-accessories overlay canvas (shared host or standalone). */
export function findAccessoriesCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const shared = document.querySelector<HTMLCanvasElement>('canvas[data-testid="shared-overlay-canvas"]');
  if (shared) {
    const layers = (shared.dataset?.overlayLayers ?? '').split(',').filter(Boolean);
    if (layers.includes('accessories')) {
      return shouldCompositeAccessoryCanvas(shared) ? shared : null;
    }
    return null;
  }
  const el = document.querySelector<HTMLCanvasElement>('canvas[data-testid="user-accessories-canvas"]');
  return shouldCompositeAccessoryCanvas(el) ? el : null;
}

/** True when an accessory canvas has pixels and is not CSS-hidden. */
export function shouldCompositeAccessoryCanvas(
  canvas: Pick<HTMLCanvasElement, 'width' | 'height'> & { style?: { display?: string; visibility?: string; opacity?: string }; dataset?: Record<string, string | undefined> } | null | undefined,
): boolean {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) return false;
  if (canvas.style?.display === 'none' || canvas.style?.visibility === 'hidden') return false;
  if (canvas.style?.opacity === '0') return false;
  if (canvas.dataset?.accessoriesHidden === '1') return false;
  return true;
}

/** Accessories default to following includeOverlays unless explicitly set. */
export function resolveIncludeAccessories(opts: {
  includeOverlays?: boolean;
  includeAccessories?: boolean;
}): boolean {
  return opts.includeAccessories ?? opts.includeOverlays ?? true;
}

/** Event the accessories overlay listens for to re-render at capture size. */
export const ACCESSORIES_CAPTURE_EVENT = 'pcb3d:accessories-capture';

export interface AccessoriesCaptureRequest {
  targetWidth: number;
  targetHeight: number;
  /** Filled synchronously by the overlay with a same-aspect snapshot canvas. */
  result: HTMLCanvasElement | null;
}

/**
 * Capture pixel size for the accessory layer, capped so a scale-2 board
 * capture re-renders accessories crisply at board resolution instead of
 * stretching the 1x/DPR live canvas, without unbounded GPU allocations.
 */
export function accessoryCaptureSize(
  targetWidth: number,
  targetHeight: number,
  maxEdge = 8192,
  maxPixels = 33_554_432,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(targetWidth) || 1);
  const h = Math.max(1, Math.round(targetHeight) || 1);
  const scale = Math.min(1, maxEdge / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/**
 * Ask the live accessories overlay (or SharedOverlayHost) to re-render
 * strictly the accessories layer synchronously at the board capture's pixel
 * size. Returns null when no overlay answers — callers fall back to drawing
 * the live canvas only when it is already isolated.
 */
export function snapshotAccessoriesCanvasAtSize(
  canvas: HTMLCanvasElement | null | undefined,
  targetWidth: number,
  targetHeight: number,
): HTMLCanvasElement | null {
  if (!shouldCompositeAccessoryCanvas(canvas) || typeof window === 'undefined') return null;
  const activeLayers = (canvas!.dataset?.overlayLayers ?? '').split(',').filter(Boolean);
  const isSharedWithOthers = activeLayers.length > 1 || (activeLayers.length === 1 && activeLayers[0] !== 'accessories');
  if (!isSharedWithOthers && canvas!.width === targetWidth && canvas!.height === targetHeight) return canvas!;
  const size = accessoryCaptureSize(targetWidth, targetHeight);
  const detail: AccessoriesCaptureRequest = {
    targetWidth: size.width,
    targetHeight: size.height,
    result: null,
  };
  try {
    window.dispatchEvent(new CustomEvent<AccessoriesCaptureRequest>(ACCESSORIES_CAPTURE_EVENT, { detail }));
  } catch {
    return null;
  }
  return detail.result && detail.result.width > 0 && detail.result.height > 0 ? detail.result : null;
}

/**
 * Draw board image + optional accessory overlay onto an opaque canvas of the
 * same pixel dimensions, returning a PNG data URL. Exported for standalone
 * Export PNG so Review/Presentation and direct PNG exports match.
 */
export async function compositeDataUrlWithCanvas(
  boardDataUrl: string,
  overlayCanvas: HTMLCanvasElement | null | undefined,
  opts: { background: string; format?: 'image/png' | 'image/jpeg'; quality?: number },
): Promise<string> {
  if (!shouldCompositeAccessoryCanvas(overlayCanvas) || typeof document === 'undefined') {
    return boardDataUrl;
  }
  const img = await loadImage(boardDataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return boardDataUrl;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return boardDataUrl;
  ctx.fillStyle = opts.background;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  try {
    // Re-render accessories at board-capture resolution (scale-2 PNGs must
    // not stretch the 1x live canvas); only fall back to the live canvas
    // when it is not shared with unrelated overlay layers.
    const activeLayers = (overlayCanvas!.dataset?.overlayLayers ?? '').split(',').filter(Boolean);
    const isSharedWithOthers = activeLayers.length > 1 || (activeLayers.length === 1 && activeLayers[0] !== 'accessories');
    const accSnapshot = snapshotAccessoriesCanvasAtSize(overlayCanvas, w, h)
      ?? (isSharedWithOthers ? null : overlayCanvas!);
    if (!accSnapshot) return boardDataUrl;
    ctx.drawImage(accSnapshot, 0, 0, w, h);
  } catch {
    return boardDataUrl;
  }
  return opts.format === 'image/jpeg'
    ? out.toDataURL('image/jpeg', opts.quality ?? 0.9)
    : out.toDataURL('image/png');
}

export function drawToJpeg(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxWidth: number,
  quality: number,
  background: string,
  overlaySource?: CanvasImageSource | null,
): string | null {
  if (typeof document === 'undefined' || srcW <= 0 || srcH <= 0) return null;
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = srcW;
  fullCanvas.height = srcH;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
  if (!fullCtx) return null;
  fullCtx.fillStyle = background;
  fullCtx.fillRect(0, 0, srcW, srcH);
  fullCtx.drawImage(source, 0, 0, srcW, srcH);
  if (overlaySource) {
    try {
      const accSnapshot = (typeof HTMLCanvasElement !== 'undefined'
        && overlaySource instanceof HTMLCanvasElement)
        ? snapshotAccessoriesCanvasAtSize(overlaySource, srcW, srcH) ?? overlaySource
        : overlaySource;
      fullCtx.drawImage(accSnapshot, 0, 0, srcW, srcH);
    } catch {
      // ignore tainted or unready overlay canvas
    }
  }
  if (canvasLooksBlank(fullCanvas)) return null;

  let crop: CropRect | null = null;
  try {
    const imgData = fullCtx.getImageData(0, 0, srcW, srcH);
    crop = computeContentCropRect(imgData.data, srcW, srcH);
  } catch {
    crop = null;
  }

  const sx = crop ? crop.sx : 0;
  const sy = crop ? crop.sy : 0;
  const sw = crop ? crop.sw : srcW;
  const sh = crop ? crop.sh : srcH;

  const scale = Math.min(1, maxWidth / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return null;
  outCtx.fillStyle = background;
  outCtx.fillRect(0, 0, w, h);
  outCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, w, h);
  const url = outCanvas.toDataURL('image/jpeg', quality);
  return looksBlankJpeg(url, w, h) ? null : url;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    img.onload = () => { clear(); resolve(img); };
    img.onerror = () => { clear(); reject(new Error('image failed to load')); };
    timer = setTimeout(() => { timer = null; reject(new Error('image load timed out')); }, 5000);
    img.src = src;
  });
}

async function captureOneView(
  viewer: CaptureViewer,
  bounds: CaptureBounds,
  def: CaptureViewDef,
  opts: Required<Pick<CaptureOptions, 'quality' | 'maxWidth' | 'background' | 'settleMs' | 'includeOverlays' | 'includeAccessories'>>,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted) return null;
  // The primary canvas grab would otherwise include scene overlays while
  // the capturePng fallback honoured includeOverlays — make both paths
  // agree, then restore whatever visibility the viewer had before.
  return withCapturedOverlayVisibility(viewer, opts.includeOverlays, () =>
    captureOneViewInner(viewer, bounds, def, opts, signal));
}

/** Runs `run` with scene overlays forced to `includeOverlays`, restoring
 *  the viewer's prior overlay visibility afterwards (default visible when
 *  the viewer cannot report it). */
export async function withCapturedOverlayVisibility<T>(
  viewer: Pick<CaptureViewer, 'setOverlaysVisible' | 'getOverlaysVisible'>,
  includeOverlays: boolean,
  run: () => Promise<T>,
): Promise<T> {
  const priorVisible = viewer.getOverlaysVisible?.() ?? true;
  viewer.setOverlaysVisible?.(includeOverlays);
  try {
    return await run();
  } finally {
    viewer.setOverlaysVisible?.(priorVisible);
  }
}

async function captureOneViewInner(
  viewer: CaptureViewer,
  bounds: CaptureBounds,
  def: CaptureViewDef,
  opts: Required<Pick<CaptureOptions, 'quality' | 'maxWidth' | 'background' | 'settleMs' | 'includeOverlays' | 'includeAccessories'>>,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted) return null;
  viewer.setExplode(def.explode, false);
  applyViewerCameraPose(viewer, poseForView(bounds, def), false);
  await nextFrame();
  if (signal?.aborted) return null;
  await sleep(opts.settleMs);
  if (signal?.aborted) return null;

  const accOverlay = opts.includeAccessories ? findAccessoriesCanvas() : null;
  // Primary path: grab the viewer canvas synchronously in this task.
  const canvas = findViewerCanvas(viewer);
  if (canvas && canvas.width > 0 && canvas.height > 0) {
    try {
      const jpeg = drawToJpeg(canvas, canvas.width, canvas.height, opts.maxWidth, opts.quality, opts.background, accOverlay);
      if (jpeg) return jpeg;
    } catch {
      // fall through to capturePng
    }
    // One retry after another frame in case the pose landed mid-render.
    await nextFrame();
    if (signal?.aborted) return null;
    try {
      const jpeg = drawToJpeg(canvas, canvas.width, canvas.height, opts.maxWidth, opts.quality, opts.background, opts.includeAccessories ? findAccessoriesCanvas() : null);
      if (jpeg) return jpeg;
    } catch {
      // fall through to capturePng
    }
  }

  // Fallback: the viewer's synchronous render-and-capture, re-encoded JPEG.
  if (signal?.aborted) return null;
  try {
    const png = viewer.capturePng?.({ transparent: false, scale: 1, includeOverlays: opts.includeOverlays });
    if (png) {
      const img = await loadImage(png);
      if (signal?.aborted) return null;
      return drawToJpeg(
        img,
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        opts.maxWidth,
        opts.quality,
        opts.background,
        opts.includeAccessories ? findAccessoriesCanvas() : null,
      );
    }
  } catch {
    // capture is best-effort
  }
  return null;
}

/**
 * Capture the standard board views as JPEG data URLs keyed by view id
 * (`hero`, `iso-top`, `iso-bottom`, `profile`, `exploded`). Views that
 * fail or render blank are simply absent; a total failure returns `{}`.
 * Camera / explode / layer visibility are restored before resolving.
 */
export async function captureBoardViews(
  viewer: CaptureViewer | null | undefined,
  bounds: CaptureBounds | null | undefined,
  opts: CaptureOptions = {},
): Promise<Record<string, string>> {
  const images: Record<string, string> = {};
  if (!viewer || typeof document === 'undefined' || opts.signal?.aborted) return images;
  const defs = CAPTURE_VIEWS.filter((d) => !opts.views || opts.views.includes(d.id));
  if (defs.length === 0) return images;
  const resolved = {
    quality: opts.quality ?? 0.87,
    maxWidth: opts.maxWidth ?? 1600,
    background: opts.background ?? '#0b1220',
    settleMs: opts.settleMs ?? 60,
    // WYSIWYG review snapshot by default; clean-board callers opt out.
    includeOverlays: opts.includeOverlays ?? true,
    includeAccessories: resolveIncludeAccessories(opts),
  };
  const effectiveBounds = normalizeBounds(bounds ?? viewer.getBoardBounds?.() ?? null);

  let savedCamera: CameraPose | null = null;
  let savedExplode = 0;
  let savedLayers: Array<{ id: string; visible: boolean }> = [];
  try {
    savedCamera = readViewerCameraPose(viewer);
    savedExplode = typeof viewer.explode === 'number' ? viewer.explode : 0;
    savedLayers = (viewer.layers ?? []).map((l) => ({ id: l.id, visible: l.visible }));
  } catch {
    // snapshot is best-effort; capture can still proceed
  }

  try {
    for (let i = 0; i < defs.length; i += 1) {
      if (opts.signal?.aborted) break;
      const def = defs[i];
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      let onAbort: (() => void) | null = null;
      try {
        // Per-view hard timeout: a wedged renderer must never hang the deck.
        const cancelPromise = new Promise<null>((resolve) => {
          timeoutId = setTimeout(() => resolve(null), 6000);
          if (opts.signal) {
            onAbort = () => resolve(null);
            opts.signal.addEventListener('abort', onAbort, { once: true });
          }
        });
        const jpeg = await Promise.race([
          captureOneView(viewer, effectiveBounds, def, resolved, opts.signal),
          cancelPromise,
        ]);
        if (jpeg && !opts.signal?.aborted) images[def.id] = jpeg;
      } catch {
        // skip this view, keep going
      } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
        if (onAbort && opts.signal) opts.signal.removeEventListener('abort', onAbort);
      }
      if (!opts.signal?.aborted) opts.onProgress?.(def.id, i + 1, defs.length);
    }
  } finally {
    if (!opts.signal?.aborted) {
      try {
        for (const layer of savedLayers) viewer.setLayerVisible?.(layer.id, layer.visible);
      } catch { /* restore best-effort */ }
      try {
        viewer.setExplode(savedExplode, false);
      } catch { /* restore best-effort */ }
      try {
        if (savedCamera) applyViewerCameraPose(viewer, savedCamera, false);
      } catch { /* restore best-effort */ }
    }
  }
  return images;
}

/**
 * Rasterize an SVG string to a JPEG data URL at the given size, contain-fit
 * over the background colour. Rejects only on a genuinely unloadable SVG;
 * callers that batch (rasterizeDeckSvgs) swallow per-image failures.
 */
export async function rasterizeSvg(
  svg: string,
  width = 1600,
  height = 900,
  background = '#0b1220',
  quality = 0.9,
): Promise<string> {
  if (typeof document === 'undefined') throw new Error('rasterizeSvg requires a browser DOM');
  const normalized = normalizeSvgForRaster(svg, width, height);
  const blob = new Blob([normalized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas context unavailable');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const srcW = img.naturalWidth || width;
    const srcH = img.naturalHeight || height;
    const scale = Math.min(canvas.width / srcW, canvas.height / srcH);
    const w = srcW * scale;
    const h = srcH * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface RasterizeDeckOptions {
  width?: number;
  height?: number;
  background?: string;
  quality?: number;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Fill `deck.images['svg:<slideId>:<index>']` with a JPEG raster of every
 * SVG element so binary exporters (PPTX/PDF) can embed them. Existing
 * entries are kept. Returns the same deck for chaining.
 */
export async function rasterizeDeckSvgs(deck: Deck, opts: RasterizeDeckOptions = {}): Promise<Deck> {
  const refs = collectSvgElements(deck).filter((ref) => !deck.images[ref.key]);
  const background = opts.background ?? deck.theme.bg;
  let done = 0;
  for (const ref of refs) {
    try {
      deck.images[ref.key] = await rasterizeSvg(
        ref.svg,
        opts.width ?? 1600,
        opts.height ?? 900,
        background,
        opts.quality ?? 0.9,
      );
    } catch {
      // leave the key absent; exporters fall back to a caption/placeholder
    }
    done += 1;
    opts.onProgress?.(done, refs.length);
  }
  return deck;
}
