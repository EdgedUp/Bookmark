import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import type { BundledSample } from '../core/samples';
import type { BoardDiffReport } from '../plugins/diff/boardDiffEngine';
import type { DiffWorkerRequest, DiffWorkerResponse } from '../plugins/diff/diff.worker';
import type { DrcWorkerRequest, DrcWorkerResponse } from '../plugins/drc/drc.worker';
import type { DrcRuleConfig, DrcViolation } from '../plugins/drc/drcEngine';
import { useViewerStore } from '../state/viewerStore';
import { drcIndexCacheRegistry } from '../plugins/drc/rules/indexCacheRegistry';

/** Terminate the DRC worker after this long without a run, releasing the
 * retained board geometry clone + spatial indexes it holds for repeat runs. */
export const DRC_WORKER_IDLE_RELEASE_MS = 60_000;

export interface UseAnalysisWorkersOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  pendingXmlRef: RefObject<string | null>;
  autoIsolateLayerRef: RefObject<boolean>;
  focusElement: (id: string) => void;
  highlightNet: (netId: string, netName: string, color: string) => void;
  selectAndFocus: (id: string | null, focus?: boolean) => void;
  isolateLayerByName: (layerName: string) => void;
  showToast: (msg: string) => void;
}

/**
 * Encapsulates DRC and Dual-Board Diff Web Worker lifecycles, error recovery,
 * 3D violation spotlighting, and diff highlight disposers.
 */
export function useAnalysisWorkers({
  viewerRef,
  pendingXmlRef,
  autoIsolateLayerRef,
  focusElement,
  highlightNet,
  selectAndFocus,
  isolateLayerByName,
  showToast,
}: UseAnalysisWorkersOptions) {
  const diffHighlightDisposersRef = useRef<Array<() => void>>([]);
  const drcWorkerRef = useRef<Worker | null>(null);
  const diffWorkerRef = useRef<Worker | null>(null);
  const drcReqIdRef = useRef(0);
  const diffReqIdRef = useRef(0);
  const drcBoardKeyRef = useRef<{ geom: object | null; key: number }>({ geom: null, key: 0 });
  const drcWorkerBoardKeyRef = useRef<number | null>(null);
  const drcIdleTimerRef = useRef<number | null>(null);
  // Last dispatched run, kept so a worker/host boardKey desync
  // ('missing-geometry') can resend geometry once instead of failing
  // every repeat run until cancel/board change.
  const drcPendingRunRef = useRef<{
    reqId: number;
    boardKey: number;
    geometry: NonNullable<ReturnType<typeof useViewerStore.getState>['ipcGeometry']>;
    bomRows: ReturnType<typeof useViewerStore.getState>['bomRows'];
    nets: ReturnType<typeof useViewerStore.getState>['nets'];
    pins: ReturnType<typeof useViewerStore.getState>['pins'];
    config: DrcRuleConfig;
    retriedMissingGeometry: boolean;
  } | null>(null);

  const clearDiffHighlights = useCallback(() => {
    for (const dispose of diffHighlightDisposersRef.current) {
      try {
        dispose();
      } catch {
        /* ignore stale disposer */
      }
    }
    diffHighlightDisposersRef.current = [];
  }, []);

  // Terminate rather than post a cooperative cancel: a worker inside one long
  // rule cannot receive messages until it yields, so termination is the only
  // immediate cancel. The next run recreates the worker.
  const terminateDrcWorker = useCallback(() => {
    if (drcIdleTimerRef.current !== null) {
      window.clearTimeout(drcIdleTimerRef.current);
      drcIdleTimerRef.current = null;
    }
    try {
      drcWorkerRef.current?.terminate();
    } catch {
      // ignore
    }
    drcWorkerRef.current = null;
    drcWorkerBoardKeyRef.current = null;
    drcPendingRunRef.current = null;
  }, []);

  const scheduleDrcWorkerIdleRelease = useCallback(() => {
    if (drcIdleTimerRef.current !== null) window.clearTimeout(drcIdleTimerRef.current);
    drcIdleTimerRef.current = window.setTimeout(() => {
      drcIdleTimerRef.current = null;
      terminateDrcWorker();
    }, DRC_WORKER_IDLE_RELEASE_MS);
  }, [terminateDrcWorker]);

  const cancelPendingWorkers = useCallback(() => {
    // Called before a board load: evict the outgoing board's main-thread
    // DRC index cache (worker side dies with terminateDrcWorker).
    const outgoing = useViewerStore.getState().ipcGeometry;
    if (outgoing) drcIndexCacheRegistry.clear(outgoing);
    terminateDrcWorker();
    drcReqIdRef.current++;
    diffReqIdRef.current++;
    const st = useViewerStore.getState();
    if (st.drcRunning) st.setDrcRunning(false);
    if (st.drcProgress) st.setDrcProgress(null);
  }, [terminateDrcWorker]);

  const handleCancelDrc = useCallback(() => {
    terminateDrcWorker();
    drcReqIdRef.current++;
    const st = useViewerStore.getState();
    st.setDrcRunning(false);
    st.setDrcProgress(null);
    showToast('Design Checks cancelled.');
  }, [showToast, terminateDrcWorker]);

  const resetDiffHighlightsRef = useCallback(() => {
    diffHighlightDisposersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      if (drcIdleTimerRef.current !== null) window.clearTimeout(drcIdleTimerRef.current);
      drcWorkerRef.current?.terminate();
      drcWorkerRef.current = null;
      drcWorkerBoardKeyRef.current = null;
      diffWorkerRef.current?.terminate();
      diffWorkerRef.current = null;
    };
  }, []);

  // Board swap on any path (not just handleBeforeBoardLoad): release the
  // worker's retained geometry/indexes and the outgoing board's
  // main-thread index cache instead of holding the old board indefinitely.
  useEffect(() => {
    return useViewerStore.subscribe((next, prev) => {
      if (next.ipcGeometry === prev.ipcGeometry) return;
      if (prev.ipcGeometry) drcIndexCacheRegistry.clear(prev.ipcGeometry);
      if (drcWorkerRef.current) {
        drcReqIdRef.current++;
        terminateDrcWorker();
        const st = useViewerStore.getState();
        if (st.drcRunning) st.setDrcRunning(false);
        if (st.drcProgress) st.setDrcProgress(null);
      }
    });
  }, [terminateDrcWorker]);

  const handleRunDrc = useCallback(
    (config: DrcRuleConfig) => {
      const s = useViewerStore.getState();
      if (!s.ipcGeometry) {
        showToast('Load an IPC-2581 XML/CVG board to run Design Checks.');
        return;
      }
      if (drcWorkerRef.current && s.drcRunning) {
        terminateDrcWorker();
      }
      const reqId = ++drcReqIdRef.current;
      s.setDrcRunning(true);
      s.setDrcProgress(null);
      // Never leave a previous run's report on screen during/after a new run:
      // it describes a different config (or board) than the one being checked.
      s.setDrcReport(null);
      s.setDrcActiveViolation(null);
      const runSyncFallback = (reason?: string) => {
        window.setTimeout(() => {
          void import('../plugins/drc/drcEngine')
            .then(async ({ runDrcChecksAsync }) => {
              if (reqId !== drcReqIdRef.current) return;
              const st = useViewerStore.getState();
              // Async variant yields between rules so progress paints and
              // Cancel (reqId bump) lands between rules on the main thread.
              const report = await runDrcChecksAsync(s.ipcGeometry!, s.bomRows, s.nets, s.pins, config, {
                isCancelled: () => reqId !== drcReqIdRef.current,
                onProgress: (progress) => {
                  if (reqId === drcReqIdRef.current) {
                    useViewerStore.getState().setDrcProgress(progress);
                  }
                },
              });
              if (reqId !== drcReqIdRef.current) return;
              st.setDrcRunning(false);
              st.setDrcProgress(null);
              st.setDrcReport(report);
              showToast(
                `Design Checks done in ${report.elapsedMs} ms (${report.errorCount} err, ${report.warningCount} warn)${reason ? ' [main thread]' : ''}`,
              );
            })
            .catch((err) => {
              if (reqId !== drcReqIdRef.current) return;
              const st = useViewerStore.getState();
              st.setDrcRunning(false);
              st.setDrcProgress(null);
              if (err instanceof Error && err.name === 'DrcCancelledError') return;
              showToast(`DRC error: ${err instanceof Error ? err.message : String(err)}`);
            });
        }, 0);
      };
      if (!drcWorkerRef.current) {
        try {
          const w = new Worker(new URL('../plugins/drc/drc.worker.ts', import.meta.url), {
            type: 'module',
          });
          w.addEventListener('message', (ev: MessageEvent<DrcWorkerResponse>) => {
            if (ev.data.id !== drcReqIdRef.current) return;
            const st = useViewerStore.getState();
            if (ev.data.type === 'progress' && ev.data.progress) {
              st.setDrcProgress(ev.data.progress);
              return;
            }
            // Host/worker boardKey desync: reset the cached key and resend
            // geometry once for this run instead of failing every repeat.
            if (ev.data.code === 'missing-geometry') {
              const pending = drcPendingRunRef.current;
              drcWorkerBoardKeyRef.current = null;
              if (pending && pending.reqId === ev.data.id && !pending.retriedMissingGeometry) {
                pending.retriedMissingGeometry = true;
                try {
                  w.postMessage({
                    type: 'run',
                    id: pending.reqId,
                    boardKey: pending.boardKey,
                    geometry: pending.geometry,
                    bomRows: pending.bomRows,
                    nets: pending.nets,
                    pins: pending.pins,
                    config: pending.config,
                  } satisfies DrcWorkerRequest);
                  drcWorkerBoardKeyRef.current = pending.boardKey;
                  return;
                } catch {
                  // fall through to error handling below
                }
              }
            }
            if (ev.data.type === 'cancelled' || ev.data.cancelled) {
              st.setDrcRunning(false);
              st.setDrcProgress(null);
              scheduleDrcWorkerIdleRelease();
              return;
            }
            st.setDrcRunning(false);
            st.setDrcProgress(null);
            scheduleDrcWorkerIdleRelease();
            if (ev.data.error) {
              showToast(`DRC worker error: ${ev.data.error}`);
              return;
            }
            if (ev.data.report) {
              st.setDrcReport(ev.data.report);
              showToast(
                `Design Checks done in ${ev.data.report.elapsedMs} ms (${ev.data.report.errorCount} err, ${ev.data.report.warningCount} warn)`,
              );
            }
          });
          const onWorkerFail = (msg: string) => {
            if (drcIdleTimerRef.current !== null) {
              window.clearTimeout(drcIdleTimerRef.current);
              drcIdleTimerRef.current = null;
            }
            drcWorkerRef.current?.terminate();
            drcWorkerRef.current = null;
            drcWorkerBoardKeyRef.current = null;
            const st = useViewerStore.getState();
            st.setDrcRunning(false);
            st.setDrcProgress(null);
            showToast(`DRC worker failed: ${msg}`);
          };
          w.addEventListener('error', (ev) => onWorkerFail(ev.message || 'worker error'));
          w.addEventListener('messageerror', () => onWorkerFail('message serialization error'));
          drcWorkerRef.current = w;
          drcWorkerBoardKeyRef.current = null;
        } catch (err) {
          runSyncFallback(err instanceof Error ? err.message : String(err));
          return;
        }
      }
      if (drcIdleTimerRef.current !== null) {
        window.clearTimeout(drcIdleTimerRef.current);
        drcIdleTimerRef.current = null;
      }
      if (drcBoardKeyRef.current.geom !== s.ipcGeometry) {
        drcBoardKeyRef.current = { geom: s.ipcGeometry, key: drcBoardKeyRef.current.key + 1 };
      }
      const boardKey = drcBoardKeyRef.current.key;
      const workerNeedsGeometry = drcWorkerBoardKeyRef.current !== boardKey;
      const req: DrcWorkerRequest = {
        type: 'run',
        id: reqId,
        boardKey,
        ...(workerNeedsGeometry ? { geometry: s.ipcGeometry } : {}),
        bomRows: s.bomRows,
        nets: s.nets,
        pins: s.pins,
        config,
      };
      drcPendingRunRef.current = {
        reqId,
        boardKey,
        geometry: s.ipcGeometry,
        bomRows: s.bomRows,
        nets: s.nets,
        pins: s.pins,
        config,
        retriedMissingGeometry: false,
      };
      try {
        drcWorkerRef.current.postMessage(req);
        drcWorkerBoardKeyRef.current = boardKey;
      } catch (err) {
        drcWorkerRef.current?.terminate();
        drcWorkerRef.current = null;
        drcWorkerBoardKeyRef.current = null;
        runSyncFallback(err instanceof Error ? err.message : String(err));
      }
    },
    [showToast, terminateDrcWorker, scheduleDrcWorkerIdleRelease],
  );

  const handleSelectDrcViolation = useCallback(
    (v: DrcViolation) => {
      useViewerStore.getState().setDrcActiveViolation(v);
      const s = useViewerStore.getState();
      let focused = false;

      if (autoIsolateLayerRef.current && v.layerName) {
        isolateLayerByName(v.layerName);
      }

      // Highlight up to 2 colliding nets (primary in red/amber, secondary in sky-blue)
      v.targetIds.slice(0, 2).forEach((target, idx) => {
        if (target.startsWith('net/')) {
          const net = s.nets.find((n) => n.id === target || (idx === 0 && n.name === v.netName));
          if (net) {
            const color = idx === 0 ? (v.severity === 'error' ? '#ef4444' : '#f59e0b') : '#38bdf8';
            highlightNet(net.id, net.name, color);
          }
        } else if (idx === 0) {
          selectAndFocus(target, true);
          focused = true;
        }
      });

      // Zoom directly onto the exact (xMm, yMm) violation spot from the correct top/bottom side
      const viewer = viewerRef.current;
      if (viewer?.loaded && v.xMm !== undefined && v.yMm !== undefined) {
        const bounds = viewer.getBoardBounds();
        const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
        const rawSide = v.layerName ? s.ipcGeometry?.layerSides[v.layerName]?.toUpperCase() : undefined;
        let approachSign: 1 | -1;
        if (rawSide === 'BOTTOM' || (v.layerName && /\b(bot|bottom|b\.cu|back|solder)\b/i.test(v.layerName))) {
          approachSign = -1;
        } else if (rawSide === 'TOP' || (v.layerName && /\b(top|f\.cu|front|comp(?:onent)?)\b/i.test(v.layerName))) {
          approachSign = 1;
        } else {
          const cam = viewer.getCameraState?.();
          approachSign = cam && cam.position[1] < yCenter ? -1 : 1;
        }
        const tx = v.xMm / 1000;
        const tz = -v.yMm / 1000;
        viewer.setCameraState(
          {
            target: [tx, yCenter, tz],
            position: [tx, yCenter + approachSign * 0.022, tz + approachSign * 0.004],
          },
          true,
        );
        focused = true;
      }

      if (!focused && v.targetIds[0]) {
        focusElement(v.targetIds[0]);
      }
      showToast(`${v.rule}: ${v.message}`);
    },
    [autoIsolateLayerRef, focusElement, highlightNet, isolateLayerByName, selectAndFocus, showToast, viewerRef],
  );

  const handleRunDiff = useCallback(
    (revBName: string, revBXml: string) => {
      const s = useViewerStore.getState();
      if (!s.ipcGeometry) {
        showToast('Load an IPC-2581 Rev A board first.');
        return;
      }
      clearDiffHighlights();
      const reqId = ++diffReqIdRef.current;
      s.setDiffRunning(true);
      s.setDiffHighlight3d(false);
      const runSyncFallback = (reason?: string) => {
        window.setTimeout(() => {
          void Promise.all([
            import('../plugins/diff/boardDiffEngine'),
            import('../core/ipcStackupSanitizer'),
            import('../core/ipcXmlScanner'),
            import('../core/ipcGeometryParser'),
            import('../core/ipcStackupParser'),
          ])
            .then(([{ computeBoardDiff }, { sanitizeIpc2581Stackup }, { createXmlTokenStream }, { parseIpc2581Geometry }, { parseIpc2581Stackup }]) => {
              if (reqId !== diffReqIdRef.current) return;
              const st = useViewerStore.getState();
              const cleanRevBXml = sanitizeIpc2581Stackup(normalizeIpc2581Compatibility(revBXml).xml).xml;
              // Shared stream bound to the rewritten (compat + sanitized) string.
              const tokenStream = createXmlTokenStream(cleanRevBXml);
              const revBGeom = parseIpc2581Geometry(tokenStream);
              const revBStackup = parseIpc2581Stackup(tokenStream);
              const report = computeBoardDiff(
                s.boardName || 'Rev A',
                s.ipcGeometry!,
                s.ipcStackup,
                revBName,
                revBGeom,
                revBStackup,
                512,
              );
              st.setDiffRunning(false);
              st.setDiffReport(report);
              showToast(
                `Diff complete in ${report.elapsedMs} ms (BOM +${report.summary.bomAdded}/−${report.summary.bomRemoved}/Δ${report.summary.bomModified})${reason ? ' [main thread]' : ''}`,
              );
            })
            .catch((err) => {
              if (reqId !== diffReqIdRef.current) return;
              useViewerStore.getState().setDiffRunning(false);
              showToast(`Diff error: ${err instanceof Error ? err.message : String(err)}`);
            });
        }, 0);
      };
      if (!diffWorkerRef.current) {
        try {
          const w = new Worker(new URL('../plugins/diff/diff.worker.ts', import.meta.url), {
            type: 'module',
          });
          w.addEventListener('message', (ev: MessageEvent<DiffWorkerResponse>) => {
            if (ev.data.id !== diffReqIdRef.current) return;
            const st = useViewerStore.getState();
            st.setDiffRunning(false);
            if (ev.data.error) {
              showToast(`Diff worker error: ${ev.data.error}`);
              return;
            }
            if (ev.data.report) {
              st.setDiffReport(ev.data.report);
              showToast(
                `Diff complete in ${ev.data.report.elapsedMs} ms (BOM +${ev.data.report.summary.bomAdded}/−${ev.data.report.summary.bomRemoved}/Δ${ev.data.report.summary.bomModified})`,
              );
            }
          });
          const onWorkerFail = (msg: string) => {
            diffWorkerRef.current?.terminate();
            diffWorkerRef.current = null;
            useViewerStore.getState().setDiffRunning(false);
            showToast(`Diff worker failed: ${msg}`);
          };
          w.addEventListener('error', (ev) => onWorkerFail(ev.message || 'worker error'));
          w.addEventListener('messageerror', () => onWorkerFail('message serialization error'));
          diffWorkerRef.current = w;
        } catch (err) {
          runSyncFallback(err instanceof Error ? err.message : String(err));
          return;
        }
      }
      const req: DiffWorkerRequest = {
        id: reqId,
        revAName: s.boardName || 'Rev A',
        revAGeom: s.ipcGeometry,
        revAStackup: s.ipcStackup,
        revBName,
        revBXml,
        rasterSize: 512,
      };
      try {
        diffWorkerRef.current.postMessage(req);
      } catch (err) {
        diffWorkerRef.current?.terminate();
        diffWorkerRef.current = null;
        runSyncFallback(err instanceof Error ? err.message : String(err));
      }
    },
    [clearDiffHighlights, showToast],
  );

  const handleRunDiffSample = useCallback(
    async (sample: BundledSample) => {
      try {
        const resp = await fetch(sample.xmlUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const xml = await resp.text();
        handleRunDiff(sample.name, xml);
      } catch (err) {
        showToast(`Failed loading Rev B sample: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [handleRunDiff, showToast],
  );

  const handleSimulateRevB = useCallback(() => {
    const xml = pendingXmlRef.current ?? useViewerStore.getState().rawXmlText;
    if (!xml) {
      showToast('Load an IPC-2581 XML/CVG file to simulate Rev B.');
      return;
    }
    void import('../plugins/diff/boardDiffEngine').then(({ createSyntheticRevBXml }) => {
      handleRunDiff(`${useViewerStore.getState().boardName}-RevB-Demo`, createSyntheticRevBXml(xml));
    });
  }, [handleRunDiff, pendingXmlRef, showToast]);

  const applyDiffHighlightsToViewer = useCallback(
    (on: boolean, report: BoardDiffReport | null) => {
      clearDiffHighlights();
      const viewer = viewerRef.current;
      if (!on || !report || !viewer?.loaded) return;
      const bomByRef = new Map(
        useViewerStore.getState().bomRows.map((r) => [r.refDes.toUpperCase(), r.id]),
      );
      const mapIds = (refs: string[]) =>
        refs.map((r) => bomByRef.get(r.toUpperCase())).filter((id): id is string => Boolean(id));
      const added = mapIds(report.highlightAddedRefDes);
      const modified = mapIds(report.highlightModifiedRefDes);
      const removed = mapIds(report.highlightRemovedRefDes);
      if (added.length) diffHighlightDisposersRef.current.push(viewer.highlight({ ids: added }, { color: '#22c55e' }));
      if (modified.length) diffHighlightDisposersRef.current.push(viewer.highlight({ ids: modified }, { color: '#f59e0b' }));
      if (removed.length) diffHighlightDisposersRef.current.push(viewer.highlight({ ids: removed }, { color: '#ef4444' }));
    },
    [clearDiffHighlights, viewerRef],
  );

  const handleToggleDiffHighlight3d = useCallback(
    (on: boolean) => {
      useViewerStore.getState().setDiffHighlight3d(on);
      applyDiffHighlightsToViewer(on, useViewerStore.getState().diffReport);
    },
    [applyDiffHighlightsToViewer],
  );

  return {
    cancelPendingWorkers,
    clearDiffHighlights,
    resetDiffHighlightsRef,
    handleRunDrc,
    handleCancelDrc,
    handleSelectDrcViolation,
    handleRunDiff,
    handleRunDiffSample,
    handleSimulateRevB,
    applyDiffHighlightsToViewer,
    handleToggleDiffHighlight3d,
  };
}
