/**
 * Browser-only Canvas2D compositing for route snapshots: capture the live
 * 3D view (route overlay included), cap it to a maximum long edge, and
 * append the legend footer planned by routeSnapshotExport below the image.
 *
 * The footer layout (font/padding/swatch metrics, which step lines are
 * visible, summary text, legend items) comes entirely from
 * planRouteSnapshotLegend; this module only rasterizes that plan, wrapping
 * legend items within the planned footer height and truncating any line
 * that would overflow the image width.
 */
import { withCapturedOverlayVisibility } from '../presentation/capture';
import {
  planRouteSnapshotLegend,
  type RouteSnapshotCaptureResult,
  type RouteSnapshotLegendPlan,
  type RouteSnapshotModel,
} from './routeSnapshotExport';

/** Structural subset of the board viewer used for route snapshot capture. */
export interface RouteSnapshotViewer {
  loaded?: boolean;
  clientWidth?: number;
  clientHeight?: number;
  capturePng?(opts: {
    scale?: number;
    background?: string;
    includeOverlays?: boolean;
    transparent?: boolean;
  }): string | null;
  setOverlaysVisible?(v: boolean): void;
  getOverlaysVisible?(): boolean;
}

const CAPTURE_FAILED = '3D view capture failed — viewer not ready or blank frame.';
const ENCODE_FAILED = 'Route snapshot image encoding failed.';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
    img.onerror = () => { clear(); reject(new Error(CAPTURE_FAILED)); };
    // A data URL that never decodes must not hang the export.
    timer = setTimeout(() => { timer = null; reject(new Error(CAPTURE_FAILED)); }, 10_000);
    img.src = src;
  });
}

/** Relative luminance (0..1) of a #rgb/#rrggbb colour, or null if unparsable. */
function hexLuminance(color: string): number | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex = match[1].length === 3
    ? match[1].split('').map((c) => c + c).join('')
    : match[1];
  const channel = (offset: number) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  if (ctx.measureText(ellipsis).width > maxWidth) return '';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

function decodePngDataUrl(dataUrl: string): Uint8Array {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) throw new Error(ENCODE_FAILED);
  let binary: string;
  try {
    binary = atob(match[1]);
  } catch {
    throw new Error(ENCODE_FAILED);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (bytes.length === 0) throw new Error(ENCODE_FAILED);
  return bytes;
}

async function canvasPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (blob && blob.size > 0) {
      return new Uint8Array(await blob.arrayBuffer());
    }
    // Fall through to the data-URL encoding below.
  }
  let dataUrl: string;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    throw new Error(ENCODE_FAILED);
  }
  return decodePngDataUrl(dataUrl);
}

/**
 * Capture the current 3D view with the route overlay forced visible and
 * composite it over an opaque background with the snapshot legend footer
 * appended below. Throws when the viewer yields no frame or when either
 * encoding (PNG bytes / JPEG data URL) fails.
 */
export async function captureRouteSnapshotView(
  viewer: RouteSnapshotViewer,
  model: RouteSnapshotModel,
  opts: { background: string; maxLongEdge?: number },
): Promise<RouteSnapshotCaptureResult> {
  return captureWithLegendPlan(
    viewer, (w) => planRouteSnapshotLegend(model, w), opts,
  );
}

/**
 * Capture the live 3D view (overlay forced visible) composited over
 * an opaque background with a capped legend footer appended.
 * Shared by route snapshots and the what-if change diff export.
 */
export async function captureWithLegendPlan(
  viewer: RouteSnapshotViewer,
  planForWidth: (imageWidth: number) => RouteSnapshotLegendPlan,
  opts: { background: string; maxLongEdge?: number },
): Promise<RouteSnapshotCaptureResult> {
  const maxLongEdge = typeof opts.maxLongEdge === 'number'
    && Number.isFinite(opts.maxLongEdge) && opts.maxLongEdge > 0
    ? Math.floor(opts.maxLongEdge)
    : 1920;
  const clientWidth = viewer.clientWidth;
  const clientHeight = viewer.clientHeight;
  const scale = typeof clientWidth === 'number' && Number.isFinite(clientWidth) && clientWidth > 0
    && typeof clientHeight === 'number' && Number.isFinite(clientHeight) && clientHeight > 0
    ? clamp(maxLongEdge / Math.max(clientWidth, clientHeight), 0.25, 2)
    : 1;

  const pngDataUrl = await withCapturedOverlayVisibility(viewer, true, async () =>
    viewer.capturePng?.({
      scale,
      background: opts.background,
      includeOverlays: true,
      transparent: false,
    }) ?? null);
  if (!pngDataUrl) throw new Error(CAPTURE_FAILED);

  const img = await loadImage(pngDataUrl);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!(srcWidth > 0) || !(srcHeight > 0)) throw new Error(CAPTURE_FAILED);

  const downscale = Math.min(1, maxLongEdge / Math.max(srcWidth, srcHeight));
  const imageWidth = Math.max(1, Math.round(srcWidth * downscale));
  const imageHeight = Math.max(1, Math.round(srcHeight * downscale));

  const plan = planForWidth(imageWidth);
  const footerHeight = Math.max(0, Math.round(plan.footerHeightPx));
  const fontPx = Math.max(1, plan.fontPx);
  const paddingPx = Math.max(0, plan.paddingPx);
  const lineHeightPx = Math.max(1, plan.lineHeightPx);

  const canvas = document.createElement('canvas');
  canvas.width = imageWidth;
  canvas.height = imageHeight + footerHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(ENCODE_FAILED);

  ctx.fillStyle = opts.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, imageWidth, imageHeight);
  ctx.fillStyle = opts.background;
  ctx.fillRect(0, imageHeight, imageWidth, footerHeight);

  const luminance = hexLuminance(opts.background);
  const textColor = luminance !== null && luminance > 0.35 ? '#0f172a' : '#e2e8f0';

  if (footerHeight > 0) {
    // Subtle divider between the 3D image and the legend footer.
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = textColor;
    ctx.fillRect(0, imageHeight, imageWidth, 1);
    ctx.restore();
  }

  const left = paddingPx;
  const right = Math.max(left, imageWidth - paddingPx);
  const maxTextWidth = right - left;
  const footerBottom = imageHeight + footerHeight - paddingPx;
  let cursorY = imageHeight + paddingPx;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = textColor;

  const drawLine = (text: string, bold = false) => {
    if (!text) return;
    ctx.font = `${bold ? '600 ' : ''}${fontPx}px sans-serif`;
    ctx.fillStyle = textColor;
    const line = truncateToWidth(ctx, text, maxTextWidth);
    if (line) ctx.fillText(line, left, cursorY + lineHeightPx / 2);
    cursorY += lineHeightPx;
  };

  drawLine(plan.summaryText, true);

  // Legend swatches + labels, wrapping within the footer. Rows are capped
  // so the step lines and moreText below always keep their planned space.
  if (plan.legendItems.length > 0) {
    const linesAfterLegend = plan.visibleSteps.length + (plan.moreText ? 1 : 0);
    const maxLegendRows = Math.max(
      0,
      Math.floor((footerBottom - cursorY) / lineHeightPx) - linesAfterLegend,
    );
    const swatchWidth = Math.max(0, plan.swatchWPx);
    const swatchHeight = Math.max(0, plan.swatchHPx);
    const swatchGap = Math.max(2, Math.round(fontPx * 0.35));
    const itemGap = Math.max(6, Math.round(fontPx * 0.9));
    ctx.font = `${fontPx}px sans-serif`;
    let x = left;
    let row = 0;
    let lastItemEndX = left;
    let truncatedLegend = false;
    for (const item of plan.legendItems) {
      if (maxLegendRows === 0) {
        truncatedLegend = true;
        break;
      }
      const maxLabelWidth = Math.max(0, maxTextWidth - swatchWidth - swatchGap);
      const label = truncateToWidth(ctx, item.label, maxLabelWidth);
      const itemWidth = swatchWidth + swatchGap + ctx.measureText(label).width;
      if (x > left && x + itemWidth > right) {
        row += 1;
        x = left;
        if (row >= maxLegendRows) {
          truncatedLegend = true;
          break;
        }
      }
      const rowCenterY = cursorY + row * lineHeightPx + lineHeightPx / 2;
      if (item.swatch === 'ring') {
        // Plane hop: entry/exit rings only — two stroked circles,
        // never a filled bar (no fill/chord is drawn for a plane).
        ctx.strokeStyle = item.color;
        ctx.lineWidth = Math.max(1.5, fontPx * 0.12);
        const r = Math.max(2, Math.min(swatchWidth / 4, fontPx * 0.32));
        for (const cx of [x + r, x + swatchWidth - r]) {
          ctx.beginPath();
          ctx.arc(cx, rowCenterY, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (item.swatch === 'dashed') {
        // What-if jumper: dashed fuchsia chord, matching the 3D overlay.
        ctx.fillStyle = item.color;
        const dashW = Math.max(3, swatchWidth / 5);
        for (let dx = 0; dx < swatchWidth; dx += dashW * 1.7) {
          ctx.fillRect(
            x + dx, rowCenterY - swatchHeight / 2,
            Math.min(dashW, swatchWidth - dx), swatchHeight,
          );
        }
      } else {
        ctx.fillStyle = item.color;
        ctx.fillRect(x, rowCenterY - swatchHeight / 2, swatchWidth, swatchHeight);
      }
      ctx.fillStyle = textColor;
      if (label) ctx.fillText(label, x + swatchWidth + swatchGap, rowCenterY);
      lastItemEndX = x + itemWidth;
      x += itemWidth + itemGap;
    }
    if (truncatedLegend && maxLegendRows > 0 && lastItemEndX > left) {
      // Mark dropped legend items after the last drawn one, if it fits.
      ctx.fillStyle = textColor;
      const ellipsisX = lastItemEndX + swatchGap;
      if (ellipsisX + ctx.measureText('…').width <= right) {
        const lastRow = Math.min(row, maxLegendRows - 1);
        ctx.fillText(
          '…',
          ellipsisX,
          cursorY + lastRow * lineHeightPx + lineHeightPx / 2,
        );
      }
    }
    // When maxLegendRows is 0 no legend row was planned; the step lines
    // below keep their space and the cursor does not advance.
    cursorY += Math.min(row + 1, Math.max(maxLegendRows, 0)) * lineHeightPx;
  }

  for (const step of plan.visibleSteps) drawLine(step);
  if (plan.moreText) drawLine(plan.moreText);

  const pngBytes = await canvasPngBytes(canvas);
  let jpegDataUrl: string;
  try {
    jpegDataUrl = canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    throw new Error(ENCODE_FAILED);
  }
  if (!jpegDataUrl.startsWith('data:image/jpeg')) throw new Error(ENCODE_FAILED);

  return { pngBytes, jpegDataUrl };
}
