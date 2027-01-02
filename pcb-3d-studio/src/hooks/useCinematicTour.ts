import { useCallback, useRef, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import { resetViewerCameraUp } from '../core/cameraNavigation';

export interface UseCinematicTourOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  showToast: (msg: string) => void;
}

/**
 * Manages the timed cinematic orbit/explode tour and its pointer-down
 * cancellation/timer cleanup lifecycle (extracted from App.tsx).
 */
export function useCinematicTour({ viewerRef, showToast }: UseCinematicTourOptions) {
  const cinematicTimersRef = useRef<number[]>([]);
  const cinematicCancelRef = useRef<(() => void) | null>(null);

  const clearCinematicTimers = useCallback(() => {
    for (const id of cinematicTimersRef.current) window.clearTimeout(id);
    cinematicTimersRef.current = [];
    if (cinematicCancelRef.current) {
      cinematicCancelRef.current();
      cinematicCancelRef.current = null;
    }
  }, []);

  const handleStartCinematicTour = useCallback(() => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded) return;
    clearCinematicTimers();
    const b = viewer.getBoardBounds();
    const dims = b
      ? `${((b.max[0] - b.min[0]) * 1000).toFixed(1)} × ${((b.max[2] - b.min[2]) * 1000).toFixed(1)} mm, thickness ${((b.max[1] - b.min[1]) * 1000).toFixed(2)} mm`
      : 'dimensions unavailable';
    const steps: Array<[number, () => void, string]> = [
      [0, () => { resetViewerCameraUp(viewer); viewer.setView('iso'); }, `Board ${dims}`],
      [2500, () => { resetViewerCameraUp(viewer); viewer.setView('top'); }, 'Top side'],
      [5000, () => { viewer.setExplode(0.6, true); { resetViewerCameraUp(viewer); viewer.setView('iso'); }; }, 'Exploded stackup'],
      [8000, () => { viewer.setExplode(0, true); { resetViewerCameraUp(viewer); viewer.setView('bottom'); }; }, 'Bottom side'],
      [10500, () => { resetViewerCameraUp(viewer); viewer.setView('iso'); }, 'Cinematic tour complete — original appearance unchanged'],
    ];
    let cancelled = false;
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      window.removeEventListener('pointerdown', cancel, true);
      for (const id of cinematicTimersRef.current) window.clearTimeout(id);
      cinematicTimersRef.current = [];
      cinematicCancelRef.current = null;
      viewer.setExplode(0, true);
    };
    cinematicCancelRef.current = cancel;
    window.addEventListener('pointerdown', cancel, true);
    for (const [delay, fn, label] of steps) {
      const id = window.setTimeout(() => { if (!cancelled) { fn(); showToast(label); } }, delay);
      cinematicTimersRef.current.push(id);
    }
    const cleanupId = window.setTimeout(() => {
      window.removeEventListener('pointerdown', cancel, true);
      if (cinematicCancelRef.current === cancel) cinematicCancelRef.current = null;
    }, 11000);
    cinematicTimersRef.current.push(cleanupId);
  }, [clearCinematicTimers, showToast, viewerRef]);

  return {
    clearCinematicTimers,
    handleStartCinematicTour,
  };
}
