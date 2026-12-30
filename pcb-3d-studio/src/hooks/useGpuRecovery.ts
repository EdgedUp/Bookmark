import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { BoardLightingOptions, BoardViewerElement } from '@boardui/viewer';
import type { SharedOverlayHostApi } from '../components/SharedOverlayHost';
import { useViewerStore } from '../state/viewerStore';
import {
  attachWebglContextListeners,
  captureViewerSnapshot,
  createGpuRecoveryStateMachine,
  getActiveWebGpuDevices,
  getWebglLoseContextExt,
  GPU_DEBUG_ENABLED,
  markIntentionalWebGpuTeardown,
  restoreViewerSnapshot,
  simulateWebGpuDeviceLoss,
  subscribeWebGpuDeviceLoss,
  waitForRemountedViewer,
  waitForRendererReady,
  type DebugLoseResult,
  type GpuApiKind,
  type GpuLossInfo,
  type GpuRecoverySnapshot,
  type GpuSurfaceId,
  type SavedNetHighlight,
  type ViewerViewSnapshot,
  type WebglLoseContextExt,
} from '../utils/gpuRecovery';
import type { ShowToast } from '../utils/toastQueue';

export interface UseGpuRecoveryOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  overlayHostRef: RefObject<SharedOverlayHostApi | null>;
  forceWebgl: boolean;
  isFileProtocol: boolean;
  lightingRef: RefObject<BoardLightingOptions>;
  clearHighlightDisposers: () => void;
  reapplyHighlights: (highlights: SavedNetHighlight[]) => void;
  showToast: ShowToast;
}

function resolveViewerCanvas(viewer: BoardViewerElement | null): HTMLCanvasElement | null {
  if (!viewer) return null;
  return viewer.shadowRoot?.querySelector('canvas') ?? null;
}

/**
 * Coordinates GPU device/context-loss detection, user notification, and
 * full view-state restoration across both `<board-viewer>` (WebGPU / WebGL2)
 * and `SharedOverlayHost` (WebGL).
 */
export function useGpuRecovery({
  viewerRef,
  overlayHostRef,
  forceWebgl,
  isFileProtocol,
  lightingRef,
  clearHighlightDisposers,
  reapplyHighlights,
  showToast,
}: UseGpuRecoveryOptions) {
  const [viewerGeneration, setViewerGeneration] = useState(0);
  // Bumped after a recovery remount's GLB reload + snapshot restore
  // completes. Viewer-bound hide disposers (bare board, virtual
  // depop, fiducial/testpoint) key their reapply effects on
  // viewerGeneration + this, so they re-hide on the new viewer once
  // it is actually loaded instead of resurrecting hidden parts.
  const [viewerReadyGeneration, setViewerReadyGeneration] = useState(0);
  const [gpuState, setGpuState] = useState<GpuRecoverySnapshot>({
    state: 'active',
    lostSurfaces: [],
    queuedSurfaces: [],
    lossCount: 0,
    restoreCount: 0,
    lastLoss: null,
    lastError: null,
  });

  const isRecoveringGpuRef = useRef(false);
  const savedSnapshotRef = useRef<ViewerViewSnapshot | null>(null);
  const mainLoseExtRef = useRef<WebglLoseContextExt | null>(null);
  const detachMainCanvasRef = useRef<(() => void) | null>(null);
  const controllerRef = useRef<ReturnType<typeof createGpuRecoveryStateMachine> | null>(null);
  const showToastRef = useRef(showToast);
  const clearHighlightDisposersRef = useRef(clearHighlightDisposers);
  const reapplyHighlightsRef = useRef(reapplyHighlights);
  showToastRef.current = showToast;
  clearHighlightDisposersRef.current = clearHighlightDisposers;
  reapplyHighlightsRef.current = reapplyHighlights;

  const ensureController = useCallback(() => {
    if (controllerRef.current) return controllerRef.current;
    const ctrl = createGpuRecoveryStateMachine({
      onPauseLoops: (info: GpuLossInfo) => {
        if (info.surface === 'main' && !savedSnapshotRef.current) {
          savedSnapshotRef.current = captureViewerSnapshot(
            viewerRef.current,
            useViewerStore.getState(),
            lightingRef.current,
          );
        }
      },
      onNotifyLost: (info: GpuLossInfo) => {
        const label =
          info.surface === 'overlay'
            ? 'Overlay graphics context was lost.'
            : `${info.api} graphics context was lost. Rendering paused.`;
        showToastRef.current(label, {
          kind: 'warn',
          durationMs: 30_000,
          action: {
            label: 'Restore view',
            onClick: () => {
              void ctrl.requestRestore();
            },
          },
        });
      },
      onRebuild: async (surfaces: GpuSurfaceId[]) => {
        const wantsMain = surfaces.includes('main');
        const wantsOverlay = surfaces.includes('overlay');

        if (wantsMain) {
          const store = useViewerStore.getState();
          const snapshot =
            savedSnapshotRef.current ??
            captureViewerSnapshot(viewerRef.current, store, lightingRef.current);
          savedSnapshotRef.current = snapshot;
          isRecoveringGpuRef.current = true;
          try {
            const prevViewer = viewerRef.current;
            const prevCanvas = resolveViewerCanvas(prevViewer);
            mainLoseExtRef.current = null;
            markIntentionalWebGpuTeardown();
            clearHighlightDisposersRef.current();
            // Detach listeners from the retiring canvas before forcing remount.
            detachMainCanvasRef.current?.();
            detachMainCanvasRef.current = null;
            setViewerGeneration((g) => g + 1);

            // Release the retiring WebGL context slot so rapid loss/restore cycles
            // do not exhaust the browser context pool before GC collects the old canvas.
            if (prevCanvas) {
              try {
                const oldGl = prevCanvas.getContext('webgl2') ?? prevCanvas.getContext('webgl');
                if (oldGl && !oldGl.isContextLost()) {
                  getWebglLoseContextExt(oldGl)?.loseContext();
                }
              } catch {
                // ignore if canvas already lost or using WebGPU
              }
            }

            const nextViewer = await waitForRemountedViewer(
              () => viewerRef.current,
              prevViewer,
            );
            if (!nextViewer) {
              // Timeout must not resolve the old (lost) viewer.
              throw new Error('Could not remount 3D viewer element');
            }
            const glb = useViewerStore.getState().glbBytes;
            if (glb && glb.byteLength > 0) {
              await nextViewer.load(glb.slice(0));
              const ready = await waitForRendererReady(() => {
                try {
                  return nextViewer.stats() !== null;
                } catch {
                  return false;
                }
              });
              if (!ready) {
                throw new Error('3D viewer renderer did not become ready after remount');
              }
              restoreViewerSnapshot(nextViewer, snapshot, (highlights) => {
                reapplyHighlightsRef.current(highlights);
              });
              useViewerStore.getState().setLayers(nextViewer.layers);
            } else {
              const ready = await waitForRendererReady(() => {
                try {
                  return nextViewer.stats() !== null;
                } catch {
                  return false;
                }
              });
              if (!ready) {
                throw new Error('3D viewer renderer did not become ready after remount');
              }
              if (snapshot.lighting) {
                try {
                  nextViewer.setLighting(snapshot.lighting);
                } catch {
                  // ignore if renderer not ready yet
                }
              }
            }
            // Main rebuild succeeded: snapshot consumed, and hide
            // disposers may now reapply against the loaded viewer.
            savedSnapshotRef.current = null;
            setViewerReadyGeneration((g) => g + 1);
          } finally {
            isRecoveringGpuRef.current = false;
            // On failure savedSnapshotRef is deliberately preserved
            // so a retry restores the original camera/layers/
            // selection instead of recapturing from a dead viewer.
          }
        }

        if (wantsOverlay) {
          const host = overlayHostRef.current;
          if (host) {
            if (host.isContextLost()) {
              // Await webglcontextrestored; a timeout / missing
              // extension is a rebuild failure (state stays lost,
              // retry offered), never a declared restore.
              const restored = await host.restoreContext();
              if (!restored || host.isContextLost()) {
                throw new Error('Overlay graphics context could not be restored');
              }
            } else if (!host.forceRestore()) {
              throw new Error('Overlay graphics context is still lost');
            }
          }
        } else {
          // Ensure overlay host repaints against the rebuilt main viewer.
          overlayHostRef.current?.notifyDirty();
          overlayHostRef.current?.renderNow();
        }
      },
      onRestored: () => {
        showToastRef.current('3D view restored.', { kind: 'info' });
      },
      onRebuildFailed: (err) => {
        showToastRef.current(`Failed to restore 3D view: ${err.message}`, {
          kind: 'error',
          durationMs: 15_000,
          action: {
            label: 'Restore view',
            onClick: () => {
              void ctrl.requestRestore();
            },
          },
        });
      },
      onStateChange: (snapshot) => {
        setGpuState(snapshot);
      },
    });
    controllerRef.current = ctrl;
    return ctrl;
  }, [lightingRef, overlayHostRef, viewerRef]);

  // Dispose state machine on unmount only.
  useEffect(() => {
    const ctrl = ensureController();
    return () => {
      markIntentionalWebGpuTeardown();
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [ensureController]);

  // Attach WebGL context listeners on the main <board-viewer> shadow canvas.
  useEffect(() => {
    if (isFileProtocol) return;
    const ctrl = ensureController();
    let detach: (() => void) | null = null;
    let rafId = 0;

    const attachIfReady = () => {
      const canvas = resolveViewerCanvas(viewerRef.current);
      if (!canvas) {
        rafId = window.requestAnimationFrame(attachIfReady);
        return;
      }
      detach = attachWebglContextListeners(canvas, {
        onLost: (event) => {
          const message =
            typeof event.statusMessage === 'string' && event.statusMessage.trim()
              ? event.statusMessage
              : 'WebGL context was lost';
          ctrl.handleLost({ surface: 'main', api: 'WebGL', message });
        },
        onRestored: () => {
          void ctrl.handleSurfaceRestored('main');
        },
      });
      detachMainCanvasRef.current = detach;
    };
    attachIfReady();

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (detachMainCanvasRef.current === detach) detachMainCanvasRef.current = null;
      detach?.();
    };
  }, [ensureController, isFileProtocol, viewerGeneration, viewerRef]);

  // Subscribe to WebGPU GPUDevice.lost notifications.
  useEffect(() => {
    if (isFileProtocol) return;
    const ctrl = ensureController();
    return subscribeWebGpuDeviceLoss(({ reason, message, simulated }) => {
      ctrl.handleLost({
        surface: 'main',
        api: 'WebGPU',
        reason,
        message,
        simulated,
      });
    });
  }, [ensureController, isFileProtocol]);

  const handleOverlayContextLost = useCallback(
    (info: { api: 'WebGL'; message: string }) => {
      ensureController().handleLost({
        surface: 'overlay',
        api: info.api,
        message: info.message,
      });
    },
    [ensureController],
  );

  const handleOverlayContextRestored = useCallback(() => {
    void ensureController().handleSurfaceRestored('overlay');
  }, [ensureController]);

  // Dev / E2E-build-only hook (see GPU_DEBUG_ENABLED); ?debug in a
  // shipped production build does not expose it.
  useEffect(() => {
    if (!GPU_DEBUG_ENABLED || typeof window === 'undefined') return;
    const ctrl = ensureController();

    const loseMain = (): DebugLoseResult => {
      if (!forceWebgl && getActiveWebGpuDevices().length > 0) {
        const res = simulateWebGpuDeviceLoss();
        return {
          ok: res.ok,
          api: 'WebGPU',
          surface: 'main',
          devicesDestroyed: res.devicesDestroyed,
          message: res.ok ? 'Destroyed active WebGPU device(s).' : 'No active WebGPU device.',
        };
      }
      const canvas = resolveViewerCanvas(viewerRef.current);
      if (!canvas) {
        return { ok: false, api: 'none', surface: 'main', message: 'Main viewer canvas not found.' };
      }
      let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
      try {
        gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      } catch {
        gl = null;
      }
      const ext = getWebglLoseContextExt(gl);
      if (!ext) {
        return { ok: false, api: 'none', surface: 'main', message: 'WEBGL_lose_context unavailable.' };
      }
      mainLoseExtRef.current = ext;
      ext.loseContext();
      return { ok: true, api: 'WebGL', surface: 'main' };
    };

    const loseOverlay = (): DebugLoseResult => {
      const ok = overlayHostRef.current?.loseContext() ?? false;
      return {
        ok,
        api: ok ? 'WebGL' : 'none',
        surface: 'overlay',
        message: ok ? undefined : 'Overlay WebGL context not active or WEBGL_lose_context unavailable.',
      };
    };

    window.__pcb3dDebug = {
      loseContext: (target: GpuSurfaceId | 'all' = 'main') => {
        if (target === 'overlay') return loseOverlay();
        if (target === 'all') {
          const mainRes = loseMain();
          const ovRes = loseOverlay();
          return {
            ok: mainRes.ok || ovRes.ok,
            api: mainRes.api !== 'none' ? mainRes.api : ovRes.api,
            surface: 'all',
            devicesDestroyed: mainRes.devicesDestroyed,
            message: `main:${mainRes.ok} overlay:${ovRes.ok}`,
          };
        }
        return loseMain();
      },
      restoreContext: async () => {
        // Single path through the state machine: overlay restore
        // awaits webglcontextrestored inside onRebuild.
        const rebuildOk = await ctrl.requestRestore();
        const overlayLost = overlayHostRef.current?.isContextLost() ?? false;
        return {
          ok: rebuildOk && !overlayLost,
          restoredMain: rebuildOk,
          restoredOverlay: !overlayLost,
        };
      },
      getGpuState: () => {
        const snap = ctrl.getSnapshot();
        const stats = (() => {
          try {
            return viewerRef.current?.stats() ?? null;
          } catch {
            return null;
          }
        })();
        const backend: GpuApiKind | 'unknown' =
          stats?.backend === 'WebGPU'
            ? 'WebGPU'
            : stats?.backend === 'WebGL2'
              ? 'WebGL'
              : forceWebgl
                ? 'WebGL'
                : getActiveWebGpuDevices().length > 0
                  ? 'WebGPU'
                  : 'unknown';
        return {
          ...snap,
          backend,
          activeWebGpuDevices: getActiveWebGpuDevices().length,
          overlayLost: overlayHostRef.current?.isContextLost() ?? false,
          overlayInfo: overlayHostRef.current?.getRendererInfo() ?? null,
          mainStats: stats,
        };
      },
      getMemoryBaseline: () => {
        const stats = (() => {
          try {
            return viewerRef.current?.stats() ?? null;
          } catch {
            return null;
          }
        })();
        return {
          overlay: overlayHostRef.current?.getRendererInfo() ?? null,
          mainBackend: stats?.backend ?? null,
          mainStats: stats,
        };
      },
    };

    return () => {
      delete window.__pcb3dDebug;
    };
  }, [ensureController, forceWebgl, overlayHostRef, viewerRef]);

  return {
    viewerGeneration,
    viewerReadyGeneration,
    gpuState,
    isRecoveringGpuRef,
    handleOverlayContextLost,
    handleOverlayContextRestored,
    requestRestore: useCallback(() => ensureController().requestRestore(), [ensureController]),
    // Import rollback reloads the previous GLB into the same viewer;
    // bump ready generation so hide disposers reapply on restored scene.
    notifyViewerSceneRestored: useCallback(() => {
      setViewerReadyGeneration((g) => g + 1);
      overlayHostRef.current?.notifyDirty();
    }, [overlayHostRef]),
  };
}
