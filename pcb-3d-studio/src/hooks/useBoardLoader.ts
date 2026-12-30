import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { BoardViewerElement, LoadProgress } from '@boardui/viewer';
import {
  registerPendingConnectivityMemo,
  setCachedConformanceReport,
  setPreparedConformanceInputs,
  setCachedConnectivityMemo,
} from '../core/analysisCache';
import {
  loadPersistedConformanceReport,
  loadPersistedConnectivityGraph,
} from '../core/analysisIdbCache';
import { extractBoardData } from '../core/boardData';
import type {
  BoardParseStage,
  BoardParseWorkerRequest,
  BoardParseWorkerResponse,
} from '../core/boardParse.worker';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
  type GlbLayerZRange,
} from '../core/conversionDiagnostics';
import {
  buildGeometryIndexFromGlb,
  createGeometryIndexFromData,
} from '../core/geometryIndex';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import type { StackupSanitizationSummary } from '../core/ipcStackupSanitizerTypes';
import { BUNDLED_SAMPLES, type BundledSample } from '../core/samples';
import { loadAnnotationsFromStorage } from '../plugins/annotations/annotationSchema';
import { loadAssemblyState } from '../plugins/assembly/assemblyStorage';
import { createLocalSourceFromUrls } from '../plugins/models/localModelSource';
import type { LoadTimings } from '../plugins/performance/performance';
import { computeSha256Hex, useViewerStore } from '../state/viewerStore';
import { isAbortError } from '../utils/asyncTask';
import {
  estimateFeatureCount,
  resolveConversionToleranceDetails,
  type ConversionToleranceDetails,
} from '../utils/conversionTolerance';
import {
  classifyImportError,
  isOutOfMemoryError,
  isWorkerCrashError,
  preflightValidateIpc2581,
  readPreflightSlices,
} from '../utils/importErrors';
import { resolveBoardImportFailure, restorePreviousBoardScene } from '../utils/importTransaction';
import { captureViewerSnapshot, type SavedNetHighlight } from '../utils/gpuRecovery';
import type { ShareableViewState } from '../utils/urlState';

function viewerLayerZRanges(viewer: BoardViewerElement): GlbLayerZRange[] {
  return viewer.layers.map((layer) => {
    const info = viewer.info(layer.id)?.properties ?? {};
    const zMin = typeof info.zMin === 'number' && Number.isFinite(info.zMin) ? info.zMin : null;
    const zMax = typeof info.zMax === 'number' && Number.isFinite(info.zMax) ? info.zMax : null;
    return {
      id: layer.id,
      name: layer.name,
      kind: layer.kind === 'drill' ? 'drill' : 'layer',
      zMin,
      zMax,
      zMinMm: zMin === null ? null : zMin * 1000,
      zMaxMm: zMax === null ? null : zMax * 1000,
      thicknessMm: zMin === null || zMax === null ? null : Math.max(0, (zMax - zMin) * 1000),
    };
  });
}

export interface WarmBoardAnalysesDeps<Report, Graph> {
  loadCachedReport: () => Promise<Report | null>;
  loadCachedGraph: () => Promise<Graph | null>;
  hasNets: boolean;
  isCurrentGeneration: () => boolean;
  cacheReport: (report: Report) => void;
  cacheGraph: (graph: Graph) => void;
  runWarm: (args: {
    includeConformance: boolean;
    includeConnectivity: boolean;
  }) => Promise<{ report?: Report | null; graph?: Graph | null } | null>;
}

/**
 * Warm conformance + connectivity caches after a board load, resolving
 * with the connectivity graph for the pending-connectivity memo.
 *
 * When the graph is already in IDB but the conformance report is not,
 * the pending connectivity promise resolves immediately after the cached
 * graph is memoized; conformance warming continues detached in the
 * background instead of holding connectivity hostage. The warm job is
 * awaited only when connectivity itself still needs building.
 * Generation guards run in both branches, in particular before caching
 * a report/graph produced by a superseded load.
 */
export async function warmBoardAnalyses<Report, Graph>(
  deps: WarmBoardAnalysesDeps<Report, Graph>,
): Promise<Graph | null> {
  const [cachedReport, cachedGraph] = await Promise.all([
    deps.loadCachedReport().catch(() => null),
    deps.loadCachedGraph().catch(() => null),
  ]);
  if (!deps.isCurrentGeneration()) return null;
  if (cachedReport) deps.cacheReport(cachedReport);
  if (cachedGraph) deps.cacheGraph(cachedGraph);
  const needConformance = !cachedReport;
  const needConnectivity = deps.hasNets && !cachedGraph;
  if (!needConformance && !needConnectivity) return cachedGraph;
  if (!needConnectivity) {
    // Only conformance is missing: warm it detached and resolve the
    // pending connectivity promise now (cachedGraph may be null when
    // the board has no nets, in which case nobody is waiting on it).
    void (async () => {
      const res = await deps.runWarm({
        includeConformance: needConformance,
        includeConnectivity: false,
      });
      if (!deps.isCurrentGeneration() || !res) return;
      if (res.report) deps.cacheReport(res.report);
      if (res.graph) deps.cacheGraph(res.graph);
    })().catch(() => {});
    return cachedGraph;
  }
  const res = await deps.runWarm({
    includeConformance: needConformance,
    includeConnectivity: true,
  });
  if (!deps.isCurrentGeneration() || !res) return null;
  if (res.report) deps.cacheReport(res.report);
  if (res.graph) {
    deps.cacheGraph(res.graph);
    return res.graph;
  }
  return cachedGraph;
}

export interface UseBoardLoaderOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  pendingXmlRef: RefObject<string | null>;
  pendingShareStateRef: RefObject<ShareableViewState | null>;
  modelResolutionMsRef: RefObject<number | null>;
  isFileProtocol: boolean;
  onBeforeBoardLoad: () => void;
  /** Reapply net highlights + hide disposers after rollback scene reload. */
  onSceneRestored?: (highlights: SavedNetHighlight[]) => void;
  applyShareStateIfPending: (viewer: BoardViewerElement) => void;
  showToast: (msg: string) => void;
}

/**
 * Encapsulates board file/sample loading, off-thread boardParse.worker tasks,
 * stackup auto-repair reloads, GLB direct loads, and startup ?sample=/#sample= loading.
 */
export function useBoardLoader({
  viewerRef,
  pendingXmlRef,
  pendingShareStateRef,
  modelResolutionMsRef,
  isFileProtocol,
  onBeforeBoardLoad,
  onSceneRestored,
  applyShareStateIfPending,
  showToast,
}: UseBoardLoaderOptions) {
  const boardParseWorkerRef = useRef<Worker | null>(null);
  const boardParseReqIdRef = useRef(0);
  const boardParseGenerationRef = useRef(0);
  const boardParsePendingRef = useRef<
    Map<
      number,
      {
        resolve: (msg: BoardParseWorkerResponse) => void;
        reject: (err: Error) => void;
        onStage?: (stage: BoardParseStage) => void;
      }
    >
  >(new Map());
  const pendingMetaRef = useRef<{
    sessionToken: number;
    boardName: string;
    sampleId: string | null;
    rawXmlName: string | null;
    conversion: ReturnType<typeof useViewerStore.getState>['conversion'];
    glbBytes: ArrayBuffer | null;
    sourceSha256: string | null;
  } | null>(null);
  const sampleAbortRef = useRef<AbortController | null>(null);
  const loadInProgressRef = useRef(false);
  const localModelIsSampleRef = useRef(false);
  const lastFailedFileRef = useRef<{
    file: File;
    sampleId: string | null;
    sampleModels?: BundledSample['models'];
  } | null>(null);
  const [loadTimings, setLoadTimings] = useState<LoadTimings>({
    parseMs: null,
    conversionMs: null,
    modelResolutionMs: null,
    totalMs: null,
  });
  const drillPadsRewritten = useViewerStore((s) => s.importDrillPadsRewritten);
  const drillNonPlated = useViewerStore((s) => s.importDrillNonPlated);

  const cancelPendingBoardParse = useCallback((reason = 'Board load superseded') => {
    boardParseGenerationRef.current++;
    if (sampleAbortRef.current) {
      sampleAbortRef.current.abort();
      sampleAbortRef.current = null;
    }
    if (boardParseWorkerRef.current) {
      boardParseWorkerRef.current.terminate();
      boardParseWorkerRef.current = null;
    }
    if (boardParsePendingRef.current.size > 0) {
      const err = new Error(reason);
      err.name = 'AbortError';
      for (const entry of boardParsePendingRef.current.values()) {
        entry.reject(err);
      }
      boardParsePendingRef.current.clear();
    }
  }, []);

  useEffect(() => {
    return () => {
      boardParseWorkerRef.current?.terminate();
      boardParseWorkerRef.current = null;
      for (const entry of boardParsePendingRef.current.values()) {
        entry.reject(new Error('App unmounted'));
      }
      boardParsePendingRef.current.clear();
    };
  }, []);

  const runBoardParseTask = useCallback(
    (
      request:
        | { type: 'prepare'; xmlText: string; autoRepairStackup: boolean }
        | { type: 'prepareBytes'; xmlBytes: ArrayBuffer; autoRepairStackup: boolean }
        | { type: 'parseIpc'; effectiveXmlText: string }
        | { type: 'parseGlb'; glbBytes: ArrayBuffer }
        | { type: 'analyzeConformance'; xmlText: string; prepared?: import('../core/conformance').PreparedConformanceInputs }
        | {
            type: 'buildConnectivity';
            nets: ReturnType<typeof useViewerStore.getState>['nets'];
            pins: ReturnType<typeof useViewerStore.getState>['pins'];
            bomRows: ReturnType<typeof useViewerStore.getState>['bomRows'];
            ipcGeometry: IpcBoardGeometry | null;
            rawXml: string | null;
          }
        | {
            type: 'warmAnalyses';
            xmlText: string;
            prepared?: import('../core/conformance').PreparedConformanceInputs;
            includeConformance: boolean;
            connectivity: {
              nets: ReturnType<typeof useViewerStore.getState>['nets'];
              pins: ReturnType<typeof useViewerStore.getState>['pins'];
              bomRows: ReturnType<typeof useViewerStore.getState>['bomRows'];
              ipcGeometry: IpcBoardGeometry | null;
            } | null;
          }
        | {
            type: 'buildDiagnostics';
            rawXmlText: string | null;
            warnings: Parameters<typeof buildConversionDiagnosticBundle>[0]['warnings'];
            fileName: string | null;
            boardName: string | null;
            glbBytes: ArrayBuffer | null;
            glbLayers?: GlbLayerZRange[];
          },
      transfer: Transferable[] = [],
      onStage?: (stage: BoardParseStage) => void,
    ): Promise<BoardParseWorkerResponse> => {
      return new Promise((resolve, reject) => {
        try {
          if (!boardParseWorkerRef.current) {
            const w = new Worker(new URL('../core/boardParse.worker.ts', import.meta.url), {
              type: 'module',
            });
            w.addEventListener('message', (ev: MessageEvent<BoardParseWorkerResponse>) => {
              const entry = boardParsePendingRef.current.get(ev.data.id);
              if (!entry) return;
              if (ev.data.type === 'stage') {
                entry.onStage?.(ev.data.stage);
                return;
              }
              boardParsePendingRef.current.delete(ev.data.id);
              if (ev.data.type === 'error') entry.reject(new Error(ev.data.error));
              else entry.resolve(ev.data);
            });
            const failAll = (msg: string) => {
              boardParseWorkerRef.current?.terminate();
              boardParseWorkerRef.current = null;
              for (const entry of boardParsePendingRef.current.values()) {
                entry.reject(new Error(msg));
              }
              boardParsePendingRef.current.clear();
            };
            w.addEventListener('error', (ev) => failAll(ev.message || 'Board parse worker error'));
            w.addEventListener('messageerror', () => failAll('Board parse worker serialization error'));
            boardParseWorkerRef.current = w;
          }
          const id = ++boardParseReqIdRef.current;
          boardParsePendingRef.current.set(id, { resolve, reject, onStage });
          boardParseWorkerRef.current.postMessage({ ...request, id } as BoardParseWorkerRequest, transfer);
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    [],
  );

  const loadIpcFile = useCallback(
    async (file: File, sampleId: string | null = null, sampleModels?: BundledSample['models']) => {
      const viewer = viewerRef.current;
      if (!viewer) return;
      // The WASM converter is not re-entrant: a second load while one is
      // running throws wasm-bindgen "attempted to take ownership of Rust
      // value while it was borrowed" and can poison the instance.
      if (loadInProgressRef.current) {
        showToast('A board conversion is still running — wait for it to finish before loading another file.');
        return;
      }
      loadInProgressRef.current = true;
      lastFailedFileRef.current = null;
      if (isFileProtocol) {
        loadInProgressRef.current = false;
        showToast('Serve over HTTP (npm run serve) to run WASM conversion workers.');
        return;
      }

      const store = useViewerStore.getState();
      const baseName = file.name.replace(/\.(xml|cvg|glb)$/i, '');
      const lower = file.name.toLowerCase();
      const sourceKind = lower.endsWith('.glb') ? 'glb' : sampleId ? 'sample' : 'ipc2581';
      const previousSnapshot = store.captureBoardSnapshot();
      const previousViewSnapshot = previousSnapshot
        ? captureViewerSnapshot(viewer, store)
        : null;
      let viewerMutated = false;
      let xmlTextForDiagnostics: string | null = null;
      let stackupSanitization: StackupSanitizationSummary | null = null;
      let toleranceDetails: ConversionToleranceDetails | null = null;
      let conversionStage = lower.endsWith('.glb') ? 'Loading GLB...' : 'Starting WASM converter...';

      // Preflight validation runs BEFORE beginSession/onBeforeBoardLoad so
      // oversize, non-IPC-2581, unsupported-revision, or truncated replacement
      // imports never disturb a loaded board.
      if (!lower.endsWith('.glb')) {
        try {
          const sizeOnly = preflightValidateIpc2581({ name: file.name, size: file.size });
          if (!sizeOnly.ok) {
            const err = sizeOnly.error;
            const exception = createConversionExceptionRecord(new Error(err.message), null, 'Preflight validation');
            const diag = buildConversionDiagnosticBundle({
              rawXmlText: null,
              warnings: [],
              exception,
              fileName: file.name,
              boardName: baseName,
            });
            resolveBoardImportFailure({
              previousSnapshot,
              onPreservePrevious: () => {
                useViewerStore.getState().setLastImportError(err, file.name, diag);
              },
              onClearToNoBoard: () => {
                const failToken = useViewerStore.getState().beginSession(sourceKind, baseName);
                useViewerStore.getState().failBoardLoad(failToken, {
                  errorText: err.message,
                  rawXmlName: file.name,
                  rawXmlText: null,
                  rawOriginalXmlText: null,
                  stackupSanitization: null,
                  conversionDiagnostics: diag,
                  lastException: exception,
                });
                useViewerStore.getState().setLastImportError(err, file.name, diag);
              },
            });
            showToast(previousSnapshot ? `${err.title} — previous board kept.` : err.message);
            loadInProgressRef.current = false;
            return;
          }
          if (sizeOnly.warnLargeFile && !sampleId && typeof window !== 'undefined' && typeof window.confirm === 'function') {
            const proceed = window.confirm(
              `"${file.name}" is ${(file.size / 1048576).toFixed(1)} MB (above 50 MB). Large IPC-2581 files use substantial memory and may take a while to convert. Continue?`,
            );
            if (!proceed) {
              loadInProgressRef.current = false;
              showToast('Import cancelled — previous board unchanged.');
              return;
            }
          }
          const slices = await readPreflightSlices(file);
          xmlTextForDiagnostics = slices.head;
          const framing = preflightValidateIpc2581({ name: file.name, size: file.size }, slices.head, slices.tail);
          if (!framing.ok) {
            const err = framing.error;
            const exception = createConversionExceptionRecord(new Error(err.message), slices.head, 'Preflight validation');
            const diag = buildConversionDiagnosticBundle({
              rawXmlText: slices.head,
              warnings: [],
              exception,
              fileName: file.name,
              boardName: baseName,
            });
            resolveBoardImportFailure({
              previousSnapshot,
              onPreservePrevious: () => {
                useViewerStore.getState().setLastImportError(err, file.name, diag);
              },
              onClearToNoBoard: () => {
                const failToken = useViewerStore.getState().beginSession(sourceKind, baseName);
                useViewerStore.getState().failBoardLoad(failToken, {
                  errorText: err.message,
                  rawXmlName: file.name,
                  rawXmlText: slices.head,
                  rawOriginalXmlText: slices.head,
                  stackupSanitization: null,
                  conversionDiagnostics: diag,
                  lastException: exception,
                });
                useViewerStore.getState().setLastImportError(err, file.name, diag);
              },
            });
            showToast(previousSnapshot ? `${err.title} — previous board kept.` : err.message);
            loadInProgressRef.current = false;
            return;
          }
        } catch (preflightErr) {
          const classified = classifyImportError(preflightErr, { fileName: file.name, fileSize: file.size, stage: 'Preflight validation' });
          lastFailedFileRef.current = classified.retryable ? { file, sampleId, sampleModels } : null;
          const exception = createConversionExceptionRecord(preflightErr, xmlTextForDiagnostics, 'Preflight validation');
          const diag = buildConversionDiagnosticBundle({
            rawXmlText: xmlTextForDiagnostics,
            warnings: [],
            exception,
            fileName: file.name,
            boardName: baseName,
          });
          resolveBoardImportFailure({
            previousSnapshot,
            onPreservePrevious: () => {
              useViewerStore.getState().setLastImportError(classified, file.name, diag);
            },
            onClearToNoBoard: () => {
              const failToken = useViewerStore.getState().beginSession(sourceKind, baseName);
              useViewerStore.getState().failBoardLoad(failToken, {
                errorText: classified.message,
                rawXmlName: file.name,
                rawXmlText: xmlTextForDiagnostics,
                rawOriginalXmlText: xmlTextForDiagnostics,
                stackupSanitization: null,
                conversionDiagnostics: diag,
                lastException: exception,
              });
              useViewerStore.getState().setLastImportError(classified, file.name, diag);
            },
          });
          showToast(previousSnapshot ? `${classified.title} — previous board kept.` : classified.message);
          loadInProgressRef.current = false;
          return;
        }
      }

      // Invalidate in-flight worker jobs, sample fetches, swap polls, cinematic tour, and prior model outcomes.
      cancelPendingBoardParse('New board load started');
      const sessionToken = store.beginSession(sourceKind, baseName);
      onBeforeBoardLoad();
      store.setConversionDiagnostics(null);
      store.setLastException(null);
      store.setLastImportError(null);
      store.setWarningsPanelOpen(false);
      store.setBoardLoading(true, conversionStage, 0.02);

      try {
        // Pre-configure sample runtime models if bundled sample defines them;
        // clear a prior sample's local model source when loading another board.
        if (sampleModels) {
          const sampleSrc = await createLocalSourceFromUrls(
            sampleModels.mappingUrl,
            sampleModels.fileUrls,
            'Sample glTF Models',
          );
          if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
          localModelIsSampleRef.current = true;
          store.setLocalModelSource(sampleSrc, sampleModels.fileUrls.length, 'Sample r0603.gltf');
        } else if (localModelIsSampleRef.current) {
          localModelIsSampleRef.current = false;
          store.setLocalModelSource(null, 0, null);
        }

        if (lower.endsWith('.glb')) {
          const buf = await file.arrayBuffer();
          const sourceSha256 = await computeSha256Hex(buf).catch(() => null);
          if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
          pendingXmlRef.current = null;
          pendingMetaRef.current = {
            sessionToken,
            boardName: baseName,
            sampleId,
            rawXmlName: null,
            conversion: null,
            glbBytes: buf,
            sourceSha256,
          };
          viewerMutated = true;
          await viewer.load(buf.slice(0));
        } else {
          const loadStarted = performance.now();
          cancelPendingBoardParse('New board load started');
          const loadGen = boardParseGenerationRef.current;
          const stageLabel: Record<BoardParseStage, string> = {
            'decoding-xml': 'Decoding XML...',
            normalizing: 'Normalizing exporter syntax...',
            'sanitizing-stackup': 'Sanitizing stackup...',
            'parsing-geometry': 'Parsing IPC geometry...',
            'indexing-glb': 'Indexing 3D geometry...',
            'analyzing-conformance': 'Analyzing conformance...',
            'building-connectivity': 'Building connectivity graph...',
            'building-diagnostics': 'Building diagnostics bundle...',
          };
          const LARGE_XML_WARN_BYTES = 50 * 1024 * 1024;
          const isLargeXml = file.size > LARGE_XML_WARN_BYTES;
          if (isLargeXml) {
            showToast(
              `Large IPC-2581 file (${(file.size / 1048576).toFixed(1)} MB) — skipping speculative background prewarm to save memory.`,
            );
          }
          const onWorkerStage = (stage: BoardParseStage) => {
            if (boardParseGenerationRef.current !== loadGen) return;
            conversionStage = stageLabel[stage];
            useViewerStore.getState().setBoardLoading(true, conversionStage, 0.08);
          };
          // Accept exporter variations off-thread via transferable ArrayBuffer (single UTF-8 decode).
          const autoRepairStackup = useViewerStore.getState().autoRepairStackup;
          let xmlText = '';
          let effectiveXmlText: string;
          let padsRewritten = 0;
          let compatCounts: import('../core/conformance').PreparedConformanceInputs['compatibility'] | null = null;
          let nonPlated = 0;
          let parseMs = 0;
          let sourceSha256: string | null = null;
          try {
            const xmlBytes = await file.arrayBuffer();
            sourceSha256 = await computeSha256Hex(xmlBytes).catch(() => null);
            if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
            const prep = await runBoardParseTask(
              { type: 'prepareBytes', xmlBytes, autoRepairStackup },
              [xmlBytes],
              onWorkerStage,
            );
            if (prep.type !== 'prepare') throw new Error('Unexpected worker response');
            xmlText = prep.xmlText ?? prep.effectiveXmlText;
            xmlTextForDiagnostics = xmlText;
            effectiveXmlText = prep.effectiveXmlText;
            padsRewritten = prep.drillPadsRewritten;
            nonPlated = prep.drillNonPlated;
            stackupSanitization = prep.stackupSanitization;
            compatCounts = prep.compatibility;
            parseMs = prep.parseMs;
          } catch (workerErr) {
            if (
              isAbortError(workerErr) ||
              isOutOfMemoryError(workerErr) ||
              isWorkerCrashError(workerErr) ||
              !useViewerStore.getState().isSessionCurrent(sessionToken)
            ) {
              throw workerErr;
            }
            xmlText = await file.text();
            xmlTextForDiagnostics = xmlText;
            const compat = normalizeIpc2581Compatibility(xmlText);
            compatCounts = {
              pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
              ordinalPinPackages: compat.ordinalPinPackages,
              ordinalPinsNormalized: compat.ordinalPinsNormalized,
              drillPrimitiveRefsUnresolved: compat.drillPrimitiveRefsUnresolved,
            };
            padsRewritten = compat.drillPadsRewritten;
            nonPlated = compat.drillNonPlated;
            const { sanitizeIpc2581Stackup, summarizeStackupSanitization } = await import(
              '../core/ipcStackupSanitizer'
            );
            const sanitization = sanitizeIpc2581Stackup(compat.xml);
            stackupSanitization = summarizeStackupSanitization(sanitization);
            effectiveXmlText = autoRepairStackup && sanitization.repaired ? sanitization.xml : compat.xml;
            parseMs = performance.now() - loadStarted;
          }
          if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
          pendingXmlRef.current = effectiveXmlText;
          const conversionStarted = performance.now();
          // Overlap IPC stackup/geometry XML parsing with WASM conversion in parallel.
          const ipcParsePromise = runBoardParseTask(
            { type: 'parseIpc', effectiveXmlText },
            [],
            onWorkerStage,
          )
            .then((res) => {
              if (res.type !== 'parseIpc') throw new Error('Unexpected worker response');
              return { ipcStackup: res.ipcStackup, ipcGeometry: res.ipcGeometry };
            })
            .catch(async (ipcErr): Promise<{ ipcStackup: IpcStackupData; ipcGeometry: IpcBoardGeometry }> => {
              if (
                isAbortError(ipcErr) ||
                isOutOfMemoryError(ipcErr) ||
                isWorkerCrashError(ipcErr) ||
                !useViewerStore.getState().isSessionCurrent(sessionToken)
              ) {
                throw ipcErr;
              }
              // Main-thread fallback: one shared stream bound to the
              // exact effective string, as in the worker parseIpc path.
              const [{ createXmlTokenStream }, { parseIpc2581Stackup }, { parseIpc2581Geometry }] = await Promise.all([
                import('../core/ipcXmlScanner'),
                import('../core/ipcStackupParser'),
                import('../core/ipcGeometryParser'),
              ]);
              const tokenStream = createXmlTokenStream(effectiveXmlText);
              return {
                ipcStackup: parseIpc2581Stackup(tokenStream),
                ipcGeometry: parseIpc2581Geometry(tokenStream),
              };
            });
          toleranceDetails = resolveConversionToleranceDetails(
            effectiveXmlText.length,
            estimateFeatureCount(effectiveXmlText),
          );
          viewerMutated = true;
          const [result, parsedIpc] = await Promise.all([
            viewer.loadIpc2581(
              new Blob([effectiveXmlText], { type: 'application/xml' }),
              {
                // Step 6: scale chord deviation with board size/density;
                // small boards keep the 5 µm converter default exactly.
                tolerance: toleranceDetails.toleranceM,
                onProgress: (p: LoadProgress) => {
                  conversionStage = `${p.step || 'Converting'}...`;
                  useViewerStore
                    .getState()
                    .setBoardLoading(true, conversionStage, p.fraction ?? 0);
                },
              },
            ),
            ipcParsePromise,
          ]);
          // Ensure board metadata is updated in case bui-load fired before promise returned
          const meta = {
            sessionToken,
            boardName: baseName,
            sampleId,
            rawXmlName: file.name,
            conversion: result,
            glbBytes: result.glb,
            sourceSha256,
          };
          pendingMetaRef.current = meta;
          const conversionMs = performance.now() - conversionStarted;
          let geometryIndex;
          if (result.glb.byteLength >= 1_000_000) {
            try {
              const glbCopy = result.glb.slice(0);
              const idxRes = await runBoardParseTask(
                { type: 'parseGlb', glbBytes: glbCopy },
                [glbCopy],
                onWorkerStage,
              );
              if (idxRes.type !== 'parseGlb') throw new Error('Unexpected worker response');
              geometryIndex = createGeometryIndexFromData(
                idxRes.geometryData.boxes,
                idxRes.geometryData.boardBounds,
              );
            } catch (glbErr) {
              if (isAbortError(glbErr) || !useViewerStore.getState().isSessionCurrent(sessionToken)) {
                throw glbErr;
              }
              geometryIndex = buildGeometryIndexFromGlb(result.glb);
            }
          } else {
            geometryIndex = buildGeometryIndexFromGlb(result.glb);
          }
          if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
          const { ipcStackup, ipcGeometry } = parsedIpc;
          const data = extractBoardData(viewer);
          const canonicalSha = sourceSha256 || data.boardSha256;
          if (!sourceSha256) {
            showToast('SHA-256 unavailable (crypto.subtle disabled in this context) — per-board persistence is off for this session.');
          }
          const annotations = loadAnnotationsFromStorage(canonicalSha);
          const assemblyPlaced = loadAssemblyState(canonicalSha);
          const glbLayers = viewerLayerZRanges(viewer);
          let conversionDiagnostics;
          if (xmlText.length > 500_000) {
            try {
              const glbCopy = result.glb.slice(0);
              const diagRes = await runBoardParseTask(
                {
                  type: 'buildDiagnostics',
                  rawXmlText: xmlText,
                  warnings: result.warnings,
                  fileName: file.name,
                  boardName: baseName,
                  glbBytes: glbCopy,
                  glbLayers,
                },
                [glbCopy],
                onWorkerStage,
              );
              if (diagRes.type !== 'buildDiagnostics') throw new Error('Unexpected worker response');
              conversionDiagnostics = diagRes.bundle;
            } catch (diagErr) {
              if (isAbortError(diagErr) || !useViewerStore.getState().isSessionCurrent(sessionToken)) {
                throw diagErr;
              }
              conversionDiagnostics = buildConversionDiagnosticBundle({
                rawXmlText: xmlText,
                warnings: result.warnings,
                fileName: file.name,
                boardName: baseName,
                glbBytes: result.glb,
                glbLayers,
              });
            }
          } else {
            conversionDiagnostics = buildConversionDiagnosticBundle({
              rawXmlText: xmlText,
              warnings: result.warnings,
              fileName: file.name,
              boardName: baseName,
              glbBytes: result.glb,
              glbLayers,
            });
          }
          const committed = useViewerStore.getState().commitBoardLoaded(sessionToken, {
            boardName: baseName,
            boardSha256: canonicalSha,
            boardThicknessMm: data.boardThicknessMm,
            exportedBy: data.exportedBy,
            functionMode: data.functionMode,
            sampleId,
            conversion: result,
            glbBytes: result.glb,
            rawXmlName: file.name,
            rawXmlText: xmlText,
            rawOriginalXmlText: xmlText,
            stackupSanitization,
            conversionDiagnostics,
            lastException: null,
            geometryIndex,
            ipcStackup,
            ipcGeometry,
            layers: viewer.layers,
            bomRows: data.bomRows,
            nets: data.nets,
            pins: data.pins,
            annotations,
            assemblyPlaced,
            importTolerance: toleranceDetails,
            importCompatibility: compatCounts,
            importDrillPadsRewritten: padsRewritten,
            importDrillNonPlated: nonPlated,
          });
          if (!committed) return;
          lastFailedFileRef.current = null;
          pendingMetaRef.current = null;
          setLoadTimings({
            parseMs,
            conversionMs,
            modelResolutionMs: modelResolutionMsRef.current,
            totalMs: performance.now() - loadStarted,
          });
          applyShareStateIfPending(viewer);
          showToast(`Loaded ${baseName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
          if (compatCounts && stackupSanitization && /^[0-9a-f]{64}$/i.test(canonicalSha)) {
            setPreparedConformanceInputs(canonicalSha, xmlText, {
              compatibility: compatCounts,
              stackup: stackupSanitization,
            });
          }
          // Warm conformance & connectivity caches off-thread for instant
          // tab switches (skipped for huge XML). One combined worker job:
          // when both analyses are missing, the worker tokenizes the raw
          // XML once and shares that raw-bound stream between them
          // (activating the 7d/7e token walks on large boards); when only
          // one is missing, that parser's measured size cap decides. A
          // cached connectivity graph resolves the pending memo at once
          // even while conformance warming continues in the background
          // (see warmBoardAnalyses).
          if (!isLargeXml && /^[0-9a-f]{64}$/i.test(canonicalSha)) {
            const boardKey = canonicalSha;
            const warmPromise = warmBoardAnalyses({
              loadCachedReport: () => loadPersistedConformanceReport(boardKey),
              loadCachedGraph: () => data.nets.length > 0
                ? loadPersistedConnectivityGraph(boardKey)
                : Promise.resolve(null),
              hasNets: data.nets.length > 0,
              isCurrentGeneration: () => boardParseGenerationRef.current === loadGen,
              cacheReport: (report) => {
                setCachedConformanceReport(boardKey, xmlText, report);
                if (useViewerStore.getState().isSessionCurrent(sessionToken)) {
                  useViewerStore.getState().setImportConformanceReport(report);
                }
              },
              cacheGraph: (graph) => setCachedConnectivityMemo({
                boardKey,
                nets: data.nets,
                pins: data.pins,
                bomRows: data.bomRows,
                ipcGeometry,
                rawXml: xmlText,
                value: graph,
              }),
              runWarm: async ({ includeConformance, includeConnectivity }) => {
                const res = await runBoardParseTask({
                  type: 'warmAnalyses',
                  xmlText,
                  prepared: compatCounts && stackupSanitization
                    ? { compatibility: compatCounts, stackup: stackupSanitization }
                    : undefined,
                  includeConformance,
                  connectivity: includeConnectivity
                    ? {
                        nets: data.nets,
                        pins: data.pins,
                        bomRows: data.bomRows,
                        ipcGeometry,
                      }
                    : null,
                });
                return res.type === 'warmAnalyses'
                  ? { report: res.report, graph: res.graph }
                  : null;
              },
            }).catch(() => null);
            if (data.nets.length > 0) {
              registerPendingConnectivityMemo({
                boardKey,
                nets: data.nets,
                pins: data.pins,
                bomRows: data.bomRows,
                ipcGeometry,
                rawXml: xmlText,
                promise: warmPromise,
              });
            }
          }
        }
      } catch (err) {
        if (isAbortError(err) || !useViewerStore.getState().isSessionCurrent(sessionToken)) {
          return;
        }
        pendingMetaRef.current = null;
        const classified = classifyImportError(err, {
          fileName: file.name,
          fileSize: file.size,
          stage: conversionStage,
          xmlText: xmlTextForDiagnostics,
        });
        lastFailedFileRef.current = classified.retryable
          ? { file, sampleId, sampleModels }
          : null;
        const exception = createConversionExceptionRecord(
          err,
          xmlTextForDiagnostics,
          conversionStage,
        );
        const conversionDiagnostics = buildConversionDiagnosticBundle({
          rawXmlText: xmlTextForDiagnostics,
          warnings: [],
          exception,
          fileName: lower.endsWith('.glb') ? null : file.name,
          boardName: baseName,
        });
        // Scene rollback: conversion/GLB load may already have replaced
        // or cleared the viewer scene. Reload previous GLB + view state
        // before claiming preservation; store-only restore is not enough.
        let sceneRestored = !viewerMutated;
        if (previousSnapshot && viewerMutated) {
          try {
            sceneRestored = await restorePreviousBoardScene({
              viewer,
              glbBytes: previousSnapshot.glbBytes ?? null,
              viewSnapshot: previousViewSnapshot,
              reapplyHighlights: onSceneRestored,
            });
          } catch {
            sceneRestored = false;
          }
        }
        if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
        const preserved = Boolean(previousSnapshot && sceneRestored);
        resolveBoardImportFailure({
          previousSnapshot: preserved ? previousSnapshot : null,
          onPreservePrevious: (snap) => {
            useViewerStore.getState().restoreBoardSnapshotAfterFailure(
              sessionToken,
              snap,
              classified,
              lower.endsWith('.glb') ? null : file.name,
              conversionDiagnostics,
            );
            if (viewerMutated) useViewerStore.getState().setLayers(viewer.layers);
          },
          onClearToNoBoard: () => {
            useViewerStore.getState().failBoardLoad(sessionToken, {
              errorText: classified.message,
              rawXmlName: lower.endsWith('.glb') ? null : file.name,
              rawXmlText: xmlTextForDiagnostics,
              rawOriginalXmlText: xmlTextForDiagnostics,
              stackupSanitization,
              conversionDiagnostics,
              lastException: exception,
            });
            useViewerStore.getState().setLastImportError(
              classified,
              lower.endsWith('.glb') ? null : file.name,
              conversionDiagnostics,
            );
          },
        });
        showToast(
          preserved
            ? `${classified.title} — previous board kept.`
            : previousSnapshot
              ? `${classified.title} — previous board could not be restored.`
              : `${classified.title}: ${classified.message}`,
        );
      } finally {
        loadInProgressRef.current = false;
      }
    },
    [
      applyShareStateIfPending,
      cancelPendingBoardParse,
      isFileProtocol,
      modelResolutionMsRef,
      onBeforeBoardLoad,
      onSceneRestored,
      pendingXmlRef,
      runBoardParseTask,
      showToast,
      viewerRef,
    ],
  );

  const loadSampleBoard = useCallback(
    async (sample: BundledSample) => {
      if (isFileProtocol) {
        showToast('Serve over HTTP (npm run serve) to load sample boards.');
        return;
      }
      if (loadInProgressRef.current) {
        showToast('A board conversion is still running — wait for it to finish before loading another sample.');
        return;
      }
      cancelPendingBoardParse('New sample load started');
      const previousSnapshot = useViewerStore.getState().captureBoardSnapshot();
      const controller = new AbortController();
      sampleAbortRef.current = controller;
      useViewerStore.getState().setBoardLoading(true, `Fetching ${sample.name}...`, 0.05);
      try {
        const resp = await fetch(sample.xmlUrl, { signal: controller.signal });
        if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${sample.xmlUrl}`);
        const blob = await resp.blob();
        if (controller.signal.aborted) {
          return;
        }
        const filename = sample.xmlUrl.split('/').pop() || `${sample.id}${sample.format}`;
        const file = new File([blob], filename, { type: 'application/xml' });
        await loadIpcFile(file, sample.id, sample.models);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) {
          return;
        }
        lastFailedFileRef.current = null;
        const classified = classifyImportError(err, {
          fileName: sample.name,
          stage: `Fetching ${sample.name}`,
        });
        const exception = createConversionExceptionRecord(err, null, `Fetching ${sample.name}...`);
        const diag = buildConversionDiagnosticBundle({
          rawXmlText: null,
          warnings: [],
          exception,
          boardName: sample.name,
        });
        resolveBoardImportFailure({
          previousSnapshot,
          onPreservePrevious: () => {
            useViewerStore.getState().setBoardLoading(false, '', 0);
            useViewerStore.getState().setLastImportError(classified, sample.name, diag);
          },
          onClearToNoBoard: () => {
            const failToken = useViewerStore.getState().beginSession('sample', sample.name);
            useViewerStore.getState().failBoardLoad(failToken, {
              errorText: classified.message,
              rawXmlName: null,
              rawXmlText: null,
              rawOriginalXmlText: null,
              stackupSanitization: null,
              conversionDiagnostics: diag,
              lastException: exception,
            });
            useViewerStore.getState().setLastImportError(classified, sample.name, diag);
          },
        });
        showToast(
          previousSnapshot
            ? `Sample load failed — previous board kept.`
            : `Sample load failed: ${classified.message}`,
        );
      } finally {
        if (sampleAbortRef.current === controller) sampleAbortRef.current = null;
      }
    },
    [cancelPendingBoardParse, isFileProtocol, loadIpcFile, showToast],
  );

  const retryLastImport = useCallback(async () => {
    const failed = lastFailedFileRef.current;
    if (!failed) return;
    lastFailedFileRef.current = null;
    useViewerStore.getState().setLastImportError(null);
    await loadIpcFile(failed.file, failed.sampleId, failed.sampleModels);
  }, [loadIpcFile]);

  const dismissImportError = useCallback(() => {
    lastFailedFileRef.current = null;
    useViewerStore.getState().setLastImportError(null);
  }, []);

  const reloadWithStackupMode = useCallback(
    async (autoRepair: boolean) => {
      const store = useViewerStore.getState();
      store.setAutoRepairStackup(autoRepair);
      const rawOriginalXmlText = store.rawOriginalXmlText;
      const rawXmlName = store.rawXmlName;
      if (!rawOriginalXmlText || !rawXmlName) {
        showToast(
          autoRepair
            ? 'Stackup auto-repair will apply to the next IPC-2581 load.'
            : 'Raw stackup mode will apply to the next IPC-2581 load.',
        );
        return;
      }
      const sample = store.sampleId
        ? BUNDLED_SAMPLES.find((candidate) => candidate.id === store.sampleId)
        : undefined;
      const file = new File([rawOriginalXmlText], rawXmlName, { type: 'application/xml' });
      await loadIpcFile(file, store.sampleId, sample?.models);
      showToast(autoRepair ? 'Reloaded with stackup auto-repair.' : 'Reloaded raw stackup.');
    },
    [loadIpcFile, showToast],
  );

  // Support optional ?sample=<id> query param or shareable URL hash #sample=<id> on initial load.
  useEffect(() => {
    if (isFileProtocol) return;
    const sampleId =
      new URLSearchParams(window.location.search).get('sample') ??
      pendingShareStateRef.current?.sampleId;
    if (!sampleId) return;
    const found = BUNDLED_SAMPLES.find((s) => s.id === sampleId);
    if (found) void loadSampleBoard(found);
  }, [isFileProtocol, loadSampleBoard, pendingShareStateRef]);

  const handleBoardLoad = useCallback(() => {
    const viewer = viewerRef.current;
    const meta = pendingMetaRef.current;
    if (!viewer || !meta || meta.conversion) return;
    // Consume and clear immediately so stale bui-load events never replay prior meta.
    pendingMetaRef.current = null;
    if (!useViewerStore.getState().isSessionCurrent(meta.sessionToken)) return;
    // GLB direct load path (loadIpc2581 updates store with conversion result after promise settles)
    const data = extractBoardData(viewer);
    const canonicalSha = meta.sourceSha256 || data.boardSha256;
    const geometryIndex = meta.glbBytes ? buildGeometryIndexFromGlb(meta.glbBytes) : null;
    const pendingXml = pendingXmlRef.current;
    const annotations = loadAnnotationsFromStorage(canonicalSha);
    const assemblyPlaced = loadAssemblyState(canonicalSha);
    const committed = useViewerStore.getState().commitBoardLoaded(meta.sessionToken, {
      boardName: meta.boardName,
      boardSha256: canonicalSha,
      boardThicknessMm: data.boardThicknessMm,
      exportedBy: data.exportedBy,
      functionMode: data.functionMode,
      sampleId: meta.sampleId,
      conversion: null,
      glbBytes: meta.glbBytes,
      rawXmlName: meta.rawXmlName,
      rawXmlText: pendingXml,
      rawOriginalXmlText: null,
      stackupSanitization: null,
      conversionDiagnostics: null,
      lastException: null,
      geometryIndex,
      ipcStackup: null,
      ipcGeometry: null,
      layers: viewer.layers,
      bomRows: data.bomRows,
      nets: data.nets,
      pins: data.pins,
      annotations,
      assemblyPlaced,
    });
    if (committed && pendingXml) {
      void Promise.all([
        import('../core/ipcXmlScanner'),
        import('../core/ipcStackupParser'),
        import('../core/ipcGeometryParser'),
      ]).then(([{ createXmlTokenStream }, { parseIpc2581Stackup }, { parseIpc2581Geometry }]) => {
        if (!useViewerStore.getState().isSessionCurrent(meta.sessionToken)) return;
        const tokenStream = createXmlTokenStream(pendingXml);
        useViewerStore.setState({
          ipcStackup: parseIpc2581Stackup(tokenStream),
          ipcGeometry: parseIpc2581Geometry(tokenStream),
        });
      });
    }
    if (!committed) return;
    lastFailedFileRef.current = null;
    applyShareStateIfPending(viewer);
    showToast(`Loaded ${meta.boardName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
  }, [applyShareStateIfPending, pendingXmlRef, showToast, viewerRef]);

  return {
    loadTimings,
    drillPadsRewritten,
    drillNonPlated,
    cancelPendingBoardParse,
    loadIpcFile,
    loadSampleBoard,
    retryLastImport,
    dismissImportError,
    reloadWithStackupMode,
    handleBoardLoad,
  };
}
