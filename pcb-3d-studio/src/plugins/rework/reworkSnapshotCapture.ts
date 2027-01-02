import type { BoardViewerElement } from '@boardui/viewer';
import {
  SHARED_OVERLAY_CAPTURE_EVENT,
  type SharedOverlayCaptureRequest,
} from '../../components/SharedOverlayHost';
import { isModPlaced, type ReworkMod } from './reworkData';
import type { ReworkTravelerSnapshot } from './reworkRouting';
import { applyViewerCameraPose, readViewerCameraPose } from '../../core/cameraNavigation';

async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('load failed'));
    img.src = dataUrl;
  });
  return img;
}

function compositeReworkOverlay(img: HTMLImageElement): HTMLCanvasElement | null {
  const out = document.createElement('canvas');
  out.width = img.naturalWidth;
  out.height = img.naturalHeight;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, out.width, out.height);
  const rwDetail: SharedOverlayCaptureRequest = {
    layerIds: ['rework'],
    targetWidth: out.width,
    targetHeight: out.height,
    result: null,
  };
  window.dispatchEvent(
    new CustomEvent<SharedOverlayCaptureRequest>(SHARED_OVERLAY_CAPTURE_EVENT, { detail: rwDetail }),
  );
  const rwCanvas = rwDetail.result;
  if (rwCanvas && rwCanvas.width > 0 && rwCanvas.height > 0) {
    ctx.drawImage(rwCanvas, 0, 0, out.width, out.height);
  }
  return out;
}

/** Capture the current 3D view with the rework overlay composited on top. */
export async function captureRework3DView(
  viewer: BoardViewerElement | null,
): Promise<string | null> {
  if (!viewer?.loaded) return null;
  // Rework snapshot composites its own canvas below; copper/route overlays excluded.
  const boardDataUrl = await viewer.capturePng({ includeOverlays: false });
  if (!boardDataUrl) return null;
  try {
    const img = await loadImage(boardDataUrl);
    return compositeReworkOverlay(img)?.toDataURL('image/png') ?? null;
  } catch {
    return null;
  }
}

/** Auto-frame and capture traveler PNG snapshots for every visible placed rework mod. */
export async function autoCaptureReworkMods(
  viewer: BoardViewerElement | null,
  reworkMods: readonly ReworkMod[],
  renderReworkNow: (() => void) | null,
): Promise<ReworkTravelerSnapshot[]> {
  if (!viewer?.loaded) return [];
  const savedPose = readViewerCameraPose(viewer);
  const bounds = viewer.getBoardBounds();
  const yMid = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
  const targets = reworkMods.filter((m) => m.visible && isModPlaced(m));
  const results: ReworkTravelerSnapshot[] = [];
  const waitFrames = () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  try {
    for (const m of targets) {
      const pts = [m.fromPt, ...m.waypoints, ...(m.kind === 'remove-component' ? [] : [m.toPt])];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        if (p.xMm < minX) minX = p.xMm;
        if (p.xMm > maxX) maxX = p.xMm;
        if (p.yMm < minY) minY = p.yMm;
        if (p.yMm > maxY) maxY = p.yMm;
      }
      const cx = (minX + maxX) / 2000;
      const cz = -(minY + maxY) / 2000;
      const spanM = Math.max(0.012, Math.hypot(maxX - minX, maxY - minY) / 1000);
      const sidesToCapture: Array<'TOP' | 'BOT'> =
        m.toSide && m.toSide !== m.side ? [m.side, m.toSide] : [m.side];
      for (const capSide of sidesToCapture) {
        const sideSign = capSide === 'BOT' ? -1 : 1;
        const dist = spanM * 1.55;
        applyViewerCameraPose(viewer, {
          target: [cx, yMid, cz],
          position: [cx + dist * 0.2, yMid + sideSign * dist * 0.95, cz + dist * 0.62],
          up: [0, 1, 0],
        }, false);
        await waitFrames();
        renderReworkNow?.();
        // Rework traveler snapshot composites its own canvas; overlays excluded.
        const boardDataUrl = await viewer.capturePng({ includeOverlays: false });
        if (!boardDataUrl) continue;
        try {
          const img = await loadImage(boardDataUrl);
          const out = compositeReworkOverlay(img);
          if (!out) continue;
          const fromLbl = m.fromDisplayLabel || m.fromTarget || `${m.fromPt.xMm.toFixed(1)},${m.fromPt.yMm.toFixed(1)}mm`;
          const toLbl = m.toDisplayLabel || m.toTarget || `${m.toPt.xMm.toFixed(1)},${m.toPt.yMm.toFixed(1)}mm`;
          results.push({
            label: sidesToCapture.length > 1 ? `${m.label} (${capSide})` : m.label,
            caption: m.kind === 'remove-component'
              ? `Remove/DNP ${fromLbl} (${capSide})`
              : `${fromLbl} → ${toLbl} (${capSide}${sidesToCapture.length > 1 ? ' of TOP↔BOT' : ''})`,
            dataUrl: out.toDataURL('image/png'),
          });
        } catch {
          // skip failed capture
        }
      }
    }
  } finally {
    if (savedPose) {
      applyViewerCameraPose(viewer, savedPose, false);
      await waitFrames();
      renderReworkNow?.();
    }
  }
  return results;
}
