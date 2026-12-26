import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { kicadSource, registerLoaders } from '@boardui/models';
import { BoardViewer } from '@boardui/react';
import {
  OPTIONAL_ROLES,
  type BoardAppearanceOptions,
  type BoardViewerElement,
  type ClippingPlaneConfig,
  type ElementInfo,
  type LoadProgress,
  type ModelSource,
  type ModelStatus,
  type WorldBounds,
} from '@boardui/viewer';
import {
  Activity,
  BarChart3,
  Box,
  Cpu,
  GitCompare,
  Highlighter,
  Layers,
  MapPin,
  Ruler,
  ShieldCheck,
  Table2,
  Gauge,
  FileCheck2,
  Network,
  ClipboardCheck,
  Presentation,
  Home,
  Upload,
  Wrench,
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { AppearancePanel } from './components/AppearancePanel';
import { BoardStatsPanel } from './components/BoardStatsPanel';
import { ConformancePanel } from './components/ConformancePanel';
import { analyzeIpc2581Conformance } from './core/conformance';
import { ConnectivityPanel } from './plugins/connectivity/ConnectivityPanel';
import { buildConnectivityMemo } from './plugins/connectivity/connectivity';
import { ReviewPanel, type PendingFindingDraft } from './plugins/review/ReviewPanel';
import { buildAutoFindings, buildEcoChanges } from './plugins/review/reviewIntegration';
import { checklistProgress, computeReadiness, evaluateGate, loadReviewSession } from './plugins/review/review';
import { PresentationPanel } from './plugins/presentation/PresentationPanel';
import type { PresentationInput } from './plugins/presentation/data';
import { ElementDetailsCard } from './components/ElementDetailsCard';
import { FileProtocolNotice } from './components/FileProtocolNotice';
import { LayerVisibilityPanel } from './components/LayerVisibilityPanel';
import { SectionPanel } from './components/SectionPanel';
import { TopToolbar } from './components/TopToolbar';
import { WarningsDebugPanel } from './components/WarningsDebugPanel';
import { extractBoardData } from './core/boardData';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
  type GlbLayerZRange,
} from './core/conversionDiagnostics';
import { buildGeometryIndexFromGlb, type GeometryBox } from './core/geometryIndex';
import {
  attachCameraNavigation,
  CAMERA_NAV_HELP,
  SYNTHETIC_PICK_EVENT,
  type CameraPose,
} from './core/cameraNavigation';
import { normalizeIpc2581Compatibility } from './core/ipc2581Compatibility';
import { parseIpc2581Geometry } from './core/ipcGeometryParser';
import { parseIpc2581Stackup } from './core/ipcStackupParser';
import {
  sanitizeIpc2581Stackup,
  summarizeStackupSanitization,
  type StackupSanitizationSummary,
} from './core/ipcStackupSanitizer';
import type { CommandEntry, PluginTabId } from './core/pluginTypes';
import { BUNDLED_SAMPLES, type BundledSample } from './core/samples';
import {
  loadAnnotationsFromStorage,
  saveAnnotationsToStorage,
  validateAnnotationsList,
  type ReviewAnnotation,
} from './plugins/annotations/annotationSchema';
import { AnnotationsPanel } from './plugins/annotations/AnnotationsPanel';
import { AnnotationWidgets } from './plugins/annotations/AnnotationWidgets';
import { AssemblyGuidePanel } from './plugins/assembly/AssemblyGuidePanel';
import {
  buildAssemblyGroups,
  loadAssemblyState,
  saveAssemblyState,
  type AssemblyGroup,
  type AssemblyPlacedMap,
} from './plugins/assembly/assemblyStorage';
import { BomCrossProbePanel } from './plugins/bom/BomCrossProbePanel';
import { exportBomCsv, exportBomExcel } from './plugins/bom/bomExport';
import { BoardDiffPanel } from './plugins/diff/BoardDiffPanel';
import { computeBoardDiff, createSyntheticRevBXml, type BoardDiffReport } from './plugins/diff/boardDiffEngine';
import type { DiffWorkerRequest, DiffWorkerResponse } from './plugins/diff/diff.worker';
import { DrcPanel } from './plugins/drc/DrcPanel';
import { DRC_PRESETS, runDrcChecks, type DrcRuleConfig, type DrcViolation } from './plugins/drc/drcEngine';
import type { DrcWorkerRequest, DrcWorkerResponse } from './plugins/drc/drc.worker';
import {
  buildSnapIndex,
  computeMeasurement,
  type MeasurementResult,
  type SnapFeature,
} from './plugins/measure/measureMath';
import { MeasurePanel } from './plugins/measure/MeasurePanel';
import { MeasureWidgets } from './plugins/measure/MeasureWidgets';
import {
  createLocalFileModelSource,
  createLocalSourceFromUrls,
  localEntriesFromFileList,
} from './plugins/models/localModelSource';
import { createKicadAliasSource } from './plugins/models/kicadAliasSource';
import {
  acknowledgePackageGroup,
  buildPackageDiagnostics,
  clearPackageGroupWaiver,
  exportModelDiagnosticsCsv,
  exportModelDiagnosticsJson,
  exportModelDiagnosticsMarkdown,
  formatModelDiagnosticsText,
  loadPackageVerifierWaivers,
  wrapModelSource,
  type ComponentModelOutcome,
  type PackageVerifierWaiver,
} from './plugins/models/modelDiagnostics';
import { packageSpecKey, summarizePackageSpec, type PackageResolveInput, type PackageSpec } from './plugins/models/packageSpec';
import {
  loadStoredFootprintSignatures,
  resolvePackageSpecsTwoPass,
  saveStoredFootprintSignatures,
  type FootprintSignature,
} from './plugins/models/footprintSignature';
import {
  createProceduralModelSource,
  registerProceduralModelLoader,
  resolveModelQuality,
  type ModelQualityPreset,
  type ProceduralMetaHint,
  type ResolvedModelQuality,
} from './plugins/models/proceduralPackages';
import {
  bulkDeleteVaultMappings,
  bulkDeleteVaultModels,
  cleanupVaultStorage,
  cloneVaultMapping,
  createVaultModelSource,
  deleteVaultMapping,
  deleteVaultModel,
  estimateVaultBundleSize,
  exportVaultBundle,
  importVaultBundleDetailed,
  importVaultFiles,
  loadVaultSnapshot,
  saveVaultMapping,
  serializeSelectedVaultBundle,
  serializeVaultBundle,
  updateVaultMappingEnabled,
  updateVaultModel,
  type VaultMapping,
  type VaultSnapshot,
} from './plugins/models/modelVault';
import { PerformancePanel } from './plugins/performance/PerformancePanel';
import { loadPersistedQualityPreset, type LoadTimings } from './plugins/performance/performance';
import { RuntimeModelsPanel } from './plugins/models/RuntimeModelsPanel';
import { ComponentContextMenu, type ContextComponent } from './plugins/models/ComponentContextMenu';
import { FeaturesPanel } from './components/FeaturesPanel';
import { DEFAULT_VAULT_TRANSFORM } from './plugins/models/modelVault';
import { buildUnifiedCommandIndex, nextHighlightColor } from './plugins/search/commandIndex';
import { CommandPalette } from './plugins/search/CommandPalette';
import type { ExportKind, ParsedSuperCommand } from './plugins/search/commandParser';
import { MultiNetPanel } from './plugins/search/MultiNetPanel';
import { SignalPathPanel } from './plugins/signals/SignalPathPanel';
import { StackupCrossSection } from './plugins/stackup/StackupCrossSection';
import { DEFAULT_APPEARANCE, useViewerStore } from './state/viewerStore';
import {
  buildEcadCoordsCsv,
  buildNetlistCsv,
  buildNetlistJson,
  copyToClipboard,
  downloadDataUrl,
  downloadTextFile,
  formatElementCoordsMm,
  safeFileStem,
  type FormattedElementCoords,
} from './utils/exportPipeline';
import { applyPcbTheme, subscribeToThemeSync, togglePcbTheme, type PcbThemeMode } from './utils/themeSync';
import { buildShareableUrl, decodeViewStateHash, type ShareableViewState } from './utils/urlState';

const TABS: Array<{ id: PluginTabId; label: string; icon: typeof Table2 }> = [
  { id: 'bom', label: 'BOM', icon: Table2 },
  { id: 'stackup', label: 'Stackup', icon: Layers },
  { id: 'nets', label: 'Nets', icon: Highlighter },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'signals', label: 'Signals', icon: Activity },
  { id: 'assembly', label: 'Assembly', icon: Wrench },
  { id: 'measure', label: 'Measure', icon: Ruler },
  { id: 'annotations', label: 'Pins', icon: MapPin },
  { id: 'models', label: 'Models', icon: Cpu },
  { id: 'drc', label: 'DFM/ERC', icon: ShieldCheck },
  { id: 'diff', label: 'Diff', icon: GitCompare },
  { id: 'conformance', label: 'Repair', icon: FileCheck2 },
  { id: 'performance', label: 'Perf', icon: Gauge },
  { id: 'connectivity', label: 'Graph', icon: Network },
  { id: 'review', label: 'Review', icon: ClipboardCheck },
  { id: 'present', label: 'Present', icon: Presentation },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
];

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

export default function App() {
  const viewerRef = useRef<BoardViewerElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; component: ContextComponent } | null>(null);
  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const firePick = (clientX: number, clientY: number, pointerId: number, pointerType: string) => {
      const canvas = viewerRef.current?.shadowRoot?.querySelector('canvas');
      if (!canvas) return;
      const fire = (type: string, buttons: number) => {
        const event = new PointerEvent(type, {
          bubbles: true, composed: true, cancelable: true,
          pointerId, pointerType, button: 0, buttons, clientX, clientY, isPrimary: true,
        });
        (event as unknown as Record<string, unknown>)[SYNTHETIC_PICK_EVENT] = true;
        canvas.dispatchEvent(event);
      };
      const originalCapture = canvas.setPointerCapture;
      const originalRelease = canvas.releasePointerCapture;
      canvas.setPointerCapture = () => {};
      canvas.releasePointerCapture = () => {};
      try { fire('pointerdown', 1); fire('pointerup', 0); }
      finally {
        canvas.setPointerCapture = originalCapture;
        canvas.releasePointerCapture = originalRelease;
      }
    };
    return attachCameraNavigation(element, {
      getPose: () => viewerRef.current?.getCameraState() as CameraPose | null,
      setPose: (pose) => viewerRef.current?.setCameraState(pose, false),
      getBounds: () => viewerRef.current?.getBoardBounds() ?? null,
      resetView: () => {
        const selection = useViewerStore.getState().selection;
        if (selection) viewerRef.current?.focus(selection.id);
        else viewerRef.current?.frame();
      },
      isLoaded: () => Boolean(viewerRef.current?.loaded),
      pickAt: firePick,
      onContextPick: (clientX, clientY, pointerId, pointerType) => {
        firePick(clientX, clientY, pointerId, pointerType);
        const store = useViewerStore.getState();
        const info = store.selection;
        const compId = info?.kind === 'component' ? info.id
          : typeof info?.properties?.component === 'string' ? info.properties.component : null;
        const row = store.bomRows.find((r) => r.id === compId || r.refDes === compId || r.refDes === info?.id);
        if (!row && !compId) { setContextMenu(null); return; }
        setContextMenu({
          x: clientX, y: clientY,
          component: {
            id: row?.id ?? compId ?? '',
            refDes: row?.refDes ?? compId ?? '',
            partNumber: row?.partNumber ?? String(info?.properties?.part ?? ''),
            packageName: row?.packageName ?? String(info?.properties?.package ?? ''),
          },
        });
      },
    });
  }, []);
  const netHighlightDisposersRef = useRef<Map<string, () => void>>(new Map());
  const diffHighlightDisposersRef = useRef<Array<() => void>>([]);
  const drcWorkerRef = useRef<Worker | null>(null);
  const diffWorkerRef = useRef<Worker | null>(null);
  const drcReqIdRef = useRef(0);
  const diffReqIdRef = useRef(0);
  const pendingXmlRef = useRef<string | null>(null);
  const pendingMetaRef = useRef<{
    boardName: string;
    sampleId: string | null;
    rawXmlName: string | null;
    conversion: ReturnType<typeof useViewerStore.getState>['conversion'];
    glbBytes: ArrayBuffer | null;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const swapPollRef = useRef<number | null>(null);
  const swapTimeoutRef = useRef<number | null>(null);
  const cinematicTimersRef = useRef<number[]>([]);
  const cinematicCancelRef = useRef<(() => void) | null>(null);
  const handledMeasureSelectRef = useRef(false);
  const localModelIsSampleRef = useRef(false);
  const pendingShareStateRef = useRef<ShareableViewState | null>(
    typeof window !== 'undefined' ? decodeViewStateHash(window.location.hash) : null,
  );
  const [themeMode, setThemeMode] = useState<PcbThemeMode>(() => applyPcbTheme());
  const [dragActive, setDragActive] = useState(false);
  const modelOutcomesRef = useRef(new Map<string, ComponentModelOutcome>());
  const modelDiagnosticsTimerRef = useRef<number | null>(null);
  const [modelDiagnosticsVersion, setModelDiagnosticsVersion] = useState(0);
  const [pendingFindingDraft, setPendingFindingDraft] = useState<PendingFindingDraft | null>(null);
  const [qualityPreset, setQualityPreset] = useState<ModelQualityPreset>(() => loadPersistedQualityPreset());
  const [adaptiveQuality, setAdaptiveQuality] = useState<ResolvedModelQuality | null>(null);
  const [verifierWaivers, setVerifierWaivers] = useState<PackageVerifierWaiver[]>(() => loadPackageVerifierWaivers());
  const [loadTimings, setLoadTimings] = useState<LoadTimings>({ parseMs: null, conversionMs: null, modelResolutionMs: null, totalMs: null });
  const [drillPadsRewritten, setDrillPadsRewritten] = useState(0);
  const [drillNonPlated, setDrillNonPlated] = useState(0);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [modelSourcePrefs, setModelSourcePrefs] = useState<Record<string, string>>(() => {
    const prefs: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith('pcb3d-model-source:')) prefs[k.slice('pcb3d-model-source:'.length)] = localStorage.getItem(k) ?? '';
      }
    } catch { /* ignore */ }
    return prefs;
  });
  const [vaultSnapshot, setVaultSnapshot] = useState<VaultSnapshot>({ models: [], mappings: [], storageAvailable: false, status: 'Vault loading…' });
  useEffect(() => { void loadVaultSnapshot().then(setVaultSnapshot); }, []);

  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const forceWebgl = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('backend') === 'webgl';
  }, []);

  const state = useViewerStore();
  const hasBoard = Boolean(state.boardName);

  const clearSwapTimers = useCallback(() => {
    if (swapPollRef.current !== null) {
      window.clearInterval(swapPollRef.current);
      swapPollRef.current = null;
    }
    if (swapTimeoutRef.current !== null) {
      window.clearTimeout(swapTimeoutRef.current);
      swapTimeoutRef.current = null;
    }
  }, []);

  const clearCinematicTimers = useCallback(() => {
    for (const id of cinematicTimersRef.current) window.clearTimeout(id);
    cinematicTimersRef.current = [];
    if (cinematicCancelRef.current) {
      cinematicCancelRef.current();
      cinematicCancelRef.current = null;
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    useViewerStore.getState().setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      useViewerStore.getState().setToast(null);
    }, 3600);
  }, []);

  const handleViewerError = useCallback((event: ErrorEvent) => {
    const error = new Error(event.message || 'Viewer error');
    const current = useViewerStore.getState();
    const exception = createConversionExceptionRecord(
      error,
      current.rawXmlText,
      current.progressText || 'Viewer error',
    );
    const bundle = current.conversionDiagnostics
      ? {
          ...current.conversionDiagnostics,
          exception,
          exceptionCount: 1,
        }
      : buildConversionDiagnosticBundle({
          rawXmlText: current.rawXmlText,
          warnings: current.conversion?.warnings ?? [],
          exception,
          fileName: current.rawXmlName,
          boardName: current.boardName || null,
          glbBytes: current.glbBytes,
        });
    current.setConversionFailure({
      errorText: error.message || 'Viewer error',
      rawXmlName: current.rawXmlName,
      rawXmlText: current.rawXmlText,
      rawOriginalXmlText: current.rawOriginalXmlText,
      stackupSanitization: current.stackupSanitization,
      conversionDiagnostics: bundle,
      lastException: exception,
    });
  }, []);

  // Register STEP/OBJ + procedural 3D loaders once on mount & dispose workers/timers on unmount
  useEffect(() => {
    const step = registerLoaders();
    registerProceduralModelLoader();
    return () => {
      step.dispose();
      drcWorkerRef.current?.terminate();
      drcWorkerRef.current = null;
      diffWorkerRef.current?.terminate();
      diffWorkerRef.current = null;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (modelDiagnosticsTimerRef.current !== null) window.clearTimeout(modelDiagnosticsTimerRef.current);
      clearSwapTimers();
      clearCinematicTimers();
    };
  }, [clearCinematicTimers, clearSwapTimers]);

  // Sync theme with dla-milspec-theme-v1 across apps/tabs
  useEffect(() => {
    return subscribeToThemeSync((mode) => setThemeMode(mode));
  }, []);

  // Clear all active net highlights helper
  const clearAllHighlights = useCallback(() => {
    for (const dispose of netHighlightDisposersRef.current.values()) {
      try {
        dispose();
      } catch {
        // board may have been unloaded already
      }
    }
    netHighlightDisposersRef.current.clear();
    useViewerStore.getState().setHighlightedNets([]);
  }, []);

  const clearDiffHighlights = useCallback(() => {
    for (const dispose of diffHighlightDisposersRef.current) {
      try {
        dispose();
      } catch {
        // ignore stale disposer
      }
    }
    diffHighlightDisposersRef.current = [];
  }, []);

  const recordModelOutcome = useCallback((outcome: ComponentModelOutcome) => {
    const previous = modelOutcomesRef.current.get(outcome.componentId);
    let next = outcome;
    if (
      previous?.detail?.startsWith('KiCad') &&
      (outcome.kind === 'procedural' || outcome.kind === 'generic') &&
      !outcome.detail?.includes(previous.detail)
    ) {
      next = {
        ...outcome,
        detail: `${previous.detail}; fallback: ${outcome.detail ?? outcome.kind}`,
        candidatePath: previous.candidatePath,
        score: previous.score,
      };
    }
    if (
      previous?.kind === next.kind &&
      previous.detail === next.detail &&
      previous.candidatePath === next.candidatePath
    ) {
      return;
    }
    modelOutcomesRef.current.set(outcome.componentId, next);
    if (modelDiagnosticsTimerRef.current === null) {
      modelDiagnosticsTimerRef.current = window.setTimeout(() => {
        modelDiagnosticsTimerRef.current = null;
        setModelDiagnosticsVersion((version) => version + 1);
      }, 75);
    }
  }, []);

  // Resolve every package once from its name, IPC package/pin geometry,
  // placement, attributes, and placeholder bounds. KiCad alias matching and
  // procedural synthesis share this canonical spec.
  const modelResolutionMsRef = useRef<number | null>(null);
  const learnedSignaturesRef = useRef<FootprintSignature[]>([]);
  const packageSpecById = useMemo(() => {
    const resolveStarted = performance.now();
    const packagesByName = new Map(
      (state.ipcGeometry?.packages ?? []).map((definition) => [definition.name, definition]),
    );
    const placementsByRef = new Map(
      (state.ipcGeometry?.components ?? []).map((placement) => [placement.refDes, placement]),
    );
    const padsByRef = new Map<string, NonNullable<typeof state.ipcGeometry>['pads']>();
    for (const pad of state.ipcGeometry?.pads ?? []) {
      if (!pad.componentRef) continue;
      const pads = padsByRef.get(pad.componentRef) ?? [];
      pads.push(pad);
      padsByRef.set(pad.componentRef, pads);
    }
    const inputs: PackageResolveInput[] = state.bomRows.map((row) => {
      const placement = placementsByRef.get(row.refDes) ?? null;
      const box = state.geometryIndex?.getBox(row.id) ?? null;
      return {
        packageName: row.packageName,
        partName: row.partNumber,
        refDes: row.refDes,
        pinCount: row.pinCount,
        mount: row.mount,
        attributes: row.attributes,
        packageDefinition:
          packagesByName.get(row.packageName) ??
          (placement ? packagesByName.get(placement.packageRef) : undefined) ??
          null,
        componentHeightMm: placement?.heightMm,
        placement,
        pads: padsByRef.get(row.refDes) ?? [],
        placeholderMm: box
          ? {
              x: Math.abs(box.max[0] - box.min[0]) * 1000,
              y: Math.abs(box.max[2] - box.min[2]) * 1000,
              z: Math.abs(box.max[1] - box.min[1]) * 1000,
              rotationDeg: placement?.rotationDeg,
            }
          : null,
      };
    });
    // Vault/manual mappings confirm an identification, so those rows teach
    // footprint signatures that later unknown rows can reuse.
    const vaultConfirmedIndexes = new Set<number>();
    state.bomRows.forEach((row, index) => {
      const confirmed = vaultSnapshot.mappings.some((mapping) => mapping.enabled !== false && (
        (mapping.scope === 'component' && mapping.match === row.refDes) ||
        (mapping.scope === 'part' && mapping.match === row.partNumber) ||
        (mapping.scope === 'package' && mapping.match === row.packageName) ||
        (mapping.scope === 'manual' && (mapping.match === row.packageName || mapping.match === row.partNumber))
      ));
      if (confirmed) vaultConfirmedIndexes.add(index);
    });
    const { specs: resolved, signatures } = resolvePackageSpecsTwoPass(inputs, {
      storedSignatures: loadStoredFootprintSignatures(),
      vaultConfirmedIndexes,
    });
    learnedSignaturesRef.current = signatures;
    const specs = new Map<string, PackageSpec>();
    state.bomRows.forEach((row, index) => specs.set(row.id, resolved[index]));
    modelResolutionMsRef.current = performance.now() - resolveStarted;
    return specs;
  }, [state.bomRows, state.geometryIndex, state.ipcGeometry, vaultSnapshot.mappings]);
  useEffect(() => {
    if (learnedSignaturesRef.current.length) {
      saveStoredFootprintSignatures(learnedSignaturesRef.current);
    }
  }, [packageSpecById]);

  // Fiducials/test points: hide the converter's original component box so
  // bare board shows (no-model outcome alone leaves the imported box).
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded || state.bomRows.length === 0) return;
    const ids = state.bomRows.filter((r) => packageSpecById.get(r.id)?.family === 'testpoint').map((r) => r.id);
    if (ids.length === 0) return;
    const restore = viewer.hide({ ids });
    return restore;
  }, [state.bomRows, packageSpecById, state.boardSha256]);

  const modelDiagnostics = useMemo(() => {
    void modelDiagnosticsVersion;
    const currentOutcomes = new Map<string, ComponentModelOutcome>();
    for (const [componentId, outcome] of modelOutcomesRef.current) {
      if (outcome.kind === 'vault' && vaultSnapshot.mappings.length === 0) continue;
      if (outcome.kind === 'local' && !state.localModelSource) continue;
      if (outcome.kind.startsWith('kicad-') && !state.kicadOnlineEnabled) continue;
      if (
        (outcome.kind === 'procedural' || outcome.kind === 'generic' || outcome.kind === 'no-model') &&
        !state.proceduralModelsEnabled
      ) continue;
      currentOutcomes.set(componentId, outcome);
    }
    return buildPackageDiagnostics(state.bomRows, packageSpecById, currentOutcomes, { waivers: verifierWaivers });
  }, [
    modelDiagnosticsVersion,
    packageSpecById,
    state.bomRows,
    state.kicadOnlineEnabled,
    state.localModelSource,
    state.proceduralModelsEnabled,
    vaultSnapshot.mappings.length,
    verifierWaivers,
  ]);

  const needsAnalysisMemo = Boolean(state.boardName) && (state.activeTab === 'review' || state.activeTab === 'present');
  const sharedConnectivity = useMemo(() => {
    if (!needsAnalysisMemo || !state.nets.length) return null;
    return buildConnectivityMemo({
      nets: state.nets,
      pins: state.pins,
      bomRows: state.bomRows,
      ipcGeometry: state.ipcGeometry,
      rawXml: state.rawOriginalXmlText,
    });
  }, [needsAnalysisMemo, state.nets, state.pins, state.bomRows, state.ipcGeometry, state.rawOriginalXmlText]);

  const sharedConformance = useMemo(() => {
    if (!needsAnalysisMemo || !state.rawOriginalXmlText) return null;
    return analyzeIpc2581Conformance(state.rawOriginalXmlText);
  }, [needsAnalysisMemo, state.rawOriginalXmlText]);

  const reviewAutoFindings = useMemo(() => {
    if (!state.boardName || state.activeTab !== 'review') return [];
    return buildAutoFindings({
      conformance: sharedConformance,
      drc: state.drcReport,
      modelGroups: modelDiagnostics.groups,
      connectivityChecks: sharedConnectivity?.checks ?? [],
      stackup: state.stackupSanitization,
      bomRows: state.bomRows,
    });
  }, [state.boardName, state.activeTab, sharedConformance, sharedConnectivity, state.drcReport, state.stackupSanitization, state.bomRows, modelDiagnostics.groups]);
  const reviewEcoChanges = useMemo(() => buildEcoChanges(state.diffReport), [state.diffReport]);

  // Presentation generator input: assembled only while the Present tab is
  // open so connectivity/conformance/review derivations stay off the hot
  // path for the other tabs. Recomputed on tab entry, so review findings
  // recorded since the last visit are reflected.
  const presentationInput = useMemo<PresentationInput | null>(() => {
    if (!state.boardName || state.activeTab !== 'present') return null;
    const boardKey = state.boardSha256 || state.boardName;
    let reviewSummary: PresentationInput['reviewSummary'] = null;
    try {
      const { session } = loadReviewSession(window.localStorage, boardKey);
      if (session) {
        const openBySeverity = (['critical', 'major', 'minor', 'info'] as const).map((severity) => ({
          severity,
          count: session.findings.filter(
            (f) => f.severity === severity && (f.status === 'open' || f.status === 'action'),
          ).length,
        }));
        reviewSummary = {
          readiness: computeReadiness(session).score,
          openBySeverity,
          checklistPct: checklistProgress(session).percent,
          gate: evaluateGate(session).ready ? 'READY' : 'BLOCKED',
        };
      }
    } catch {
      reviewSummary = null;
    }
    return {
      boardName: state.boardName,
      boardSha256: state.boardSha256,
      exportedBy: state.exportedBy,
      functionMode: state.functionMode,
      boardThicknessMm: state.boardThicknessMm,
      bomRows: state.bomRows,
      nets: state.nets,
      pins: state.pins,
      layers: state.layers,
      geometryIndex: state.geometryIndex,
      ipcGeometry: state.ipcGeometry,
      ipcStackup: state.ipcStackup,
      stackupSanitization: state.stackupSanitization,
      packageSpecById,
      modelDiagnostics,
      connectivity: sharedConnectivity,
      conformance: sharedConformance,
      drcReport: state.drcReport,
      reviewSummary,
      rawXmlText: state.rawOriginalXmlText ?? state.rawXmlText,
    };
  }, [
    state.activeTab, state.boardName, state.boardSha256, state.exportedBy, state.functionMode,
    state.boardThicknessMm, state.bomRows, state.nets, state.pins, state.layers,
    state.geometryIndex, state.ipcGeometry, state.ipcStackup, state.stackupSanitization,
    state.rawOriginalXmlText, state.rawXmlText, state.drcReport,
    packageSpecById, modelDiagnostics, sharedConnectivity, sharedConformance,
  ]);

  const uniqueSpecCount = useMemo(
    () => new Set([...packageSpecById.values()].map(packageSpecKey)).size,
    [packageSpecById],
  );
  const resolvedQuality = qualityPreset === 'auto' && adaptiveQuality
    ? adaptiveQuality
    : resolveModelQuality(qualityPreset, state.bomRows.length, uniqueSpecCount);
  const proceduralModelSource = useMemo<ModelSource | null>(() => {
    if (!state.proceduralModelsEnabled || state.bomRows.length === 0) return null;
    const metaById = new Map<string, ProceduralMetaHint>();
    for (const row of state.bomRows) {
      metaById.set(row.id, { pinCount: row.pinCount, spec: packageSpecById.get(row.id) });
    }
    return createProceduralModelSource(metaById, {
      quality: resolvedQuality,
      onResolve: (component, spec) => recordModelOutcome({
        componentId: component.id,
        refDes: component.refDes,
        packageName: component.package,
        kind: spec.family === 'testpoint' ? 'no-model' : spec.family === 'generic' ? 'generic' : 'procedural',
        detail: spec.family === 'testpoint'
          ? 'Test point — layout pad only, no model'
          : `Generated JEDEC/reference model: ${summarizePackageSpec(spec)}${spec.leadForm === 'formed-flat' ? '; installed formed leads terminate on IPC pads (unformed length not drawn)' : ''}${spec.leadForm === 'column' ? '; hi-rel column attach/CCGA assumed' : ''}`,
      }),
    });
  }, [packageSpecById, recordModelOutcome, resolvedQuality, state.bomRows, state.proceduralModelsEnabled]);

  const vaultModelSource = useMemo<ModelSource | null>(() => {
    if (vaultSnapshot.mappings.length === 0 || vaultSnapshot.models.length === 0) return null;
    return wrapModelSource(createVaultModelSource({ snapshot: vaultSnapshot, specById: packageSpecById, boardSha256: state.boardSha256 }), {
      kind: 'vault', detail: 'Local model vault mapping', onOutcome: recordModelOutcome,
    });
  }, [packageSpecById, recordModelOutcome, state.boardSha256, vaultSnapshot]);

  const localModelSource = useMemo<ModelSource | null>(() => {
    if (!state.localModelSource) return null;
    return wrapModelSource(state.localModelSource, {
      kind: 'local',
      detail: 'Local model',
      onOutcome: recordModelOutcome,
    });
  }, [recordModelOutcome, state.localModelSource]);

  const kicadModelSource = useMemo<ModelSource | null>(() => {
    if (!state.kicadOnlineEnabled) return null;
    return createKicadAliasSource({
      specById: packageSpecById,
      allowProxy: state.kicadProxyEnabled,
      exactSource: kicadSource(),
      onOutcome: recordModelOutcome,
    });
  }, [packageSpecById, recordModelOutcome, state.kicadOnlineEnabled, state.kicadProxyEnabled]);

  // Local first, KiCad exact/strict equivalent second, generated JEDEC/reference third; proxy only if opted in.
  const effectiveModelSources = useMemo<ModelSource[]>(() => {
    const tagged: Array<[string, ModelSource | null]> = [
      ['vault', vaultModelSource], ['local', localModelSource],
      ['kicad', kicadModelSource], ['procedural', proceduralModelSource],
    ];
    // Per-package source preference (right-click menu) applies dynamically:
    // changing prefs rebuilds sources and the viewer re-resolves in place.
    return tagged.filter(([, src]) => src).map(([kind, src]) => ({
      ...src!,
      resolve: async (component: never, board: never, signal: AbortSignal) => {
        const pref = modelSourcePrefs[(component as { package?: string }).package ?? ''];
        if (pref === 'original') return null;
        if (pref === 'procedural' && kind !== 'procedural') return null;
        if (pref === 'generic' && kind !== 'procedural') return null;
        if (pref === 'kicad' && kind !== 'kicad' && kind !== 'vault') return null;
        return src!.resolve(component, board, signal);
      },
    })) as ModelSource[];
  }, [kicadModelSource, localModelSource, proceduralModelSource, vaultModelSource, modelSourcePrefs]);

  const highlightNet = useCallback((netId: string, netName: string, color?: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
    }
    const resolvedColor =
      color ??
      nextHighlightColor(
        useViewerStore
          .getState()
          .highlightedNets.filter((h) => h.netId !== netId)
          .map((h) => h.color),
      );
    try {
      const dispose = viewer.highlight({ net: netId }, { color: resolvedColor });
      netHighlightDisposersRef.current.set(netId, dispose);
      const curr = useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId);
      useViewerStore.getState().setHighlightedNets([...curr, { netId, netName, color: resolvedColor }]);
    } catch (err) {
      showToast(`Could not highlight net: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [showToast]);

  const removeNetHighlight = useCallback((netId: string) => {
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
      netHighlightDisposersRef.current.delete(netId);
    }
    useViewerStore
      .getState()
      .setHighlightedNets(useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId));
  }, []);

  const focusElement = useCallback((id: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.focus(id);
    } catch {
      // unknown element id
    }
  }, []);

  const selectAndFocus = useCallback(
    (id: string | null, shouldFocus = false) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded) return;
      try {
        viewer.select(id);
        const info = id ? viewer.info(id) : null;
        const resolvedComp =
          info?.kind === 'component'
            ? info.id
            : typeof info?.properties?.component === 'string'
              ? info.properties.component
              : null;
        useViewerStore.getState().setSelection(info, resolvedComp);
        if (id && shouldFocus) viewer.focus(id);
      } catch {
        // ignore unknown element
      }
    },
    [],
  );

  const toggleLayer = useCallback((id: string, visible: boolean) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.setLayerVisible(id, visible);
      useViewerStore.getState().setLayers(viewer.layers);
    } catch {
      // ignore
    }
  }, []);

  const isolateLayer = useCallback((id: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    for (const l of viewer.layers) {
      viewer.setLayerVisible(l.id, l.id === id);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, []);

  const applyLayerPreset = useCallback((preset: 'all-board' | 'copper' | 'top' | 'bottom' | 'all' | 'signals' | 'no-planes' | 'planes') => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    const isPlaneName = (name: string) =>
      /(?:^|[_\-.\s])(gnd|pgnd|agnd|dgnd|pwr|power|vcc|vdd|plane|ground)(?:$|[_\-.\s\d])/i.test(name);
    for (const l of viewer.layers) {
      let show = true;
      const isOptional = Boolean(l.role && OPTIONAL_ROLES.has(l.role));
      if (preset === 'all-board') show = !isOptional;
      else if (preset === 'copper') show = l.kind === 'layer' && l.role === 'COPPER';
      else if (preset === 'top') show = l.kind === 'drill' || (!isOptional && l.side === 'TOP');
      else if (preset === 'bottom') show = l.kind === 'drill' || (!isOptional && l.side === 'BOTTOM');
      else if (preset === 'signals') show = l.kind === 'drill' || ((/signal/i.test(l.name) || l.role === 'COPPER') && !isPlaneName(l.name)) || l.role === 'SOLDERMASK' || l.role === 'SILKSCREEN';
      else if (preset === 'no-planes') show = !isOptional && !isPlaneName(l.name);
      else if (preset === 'planes') show = l.kind === 'drill' || isPlaneName(l.name);
      else show = true;
      viewer.setLayerVisible(l.id, show);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, []);

  // X-ray with every layer visible is the main lag source on big boards:
  // auto-hide planes/dielectric when entering x-ray with many layers on.
  const xrayOptimizedRef = useRef(false);
  const xrayPrevVisibilityRef = useRef<Map<string, boolean> | null>(null);
  useEffect(() => {
    if (!state.xray) {
      xrayOptimizedRef.current = false;
      const prev = xrayPrevVisibilityRef.current;
      if (prev && viewerRef.current?.loaded) {
        for (const l of viewerRef.current.layers) viewerRef.current.setLayerVisible(l.id, prev.get(l.id) ?? l.visible);
        useViewerStore.getState().setLayers(viewerRef.current.layers);
      }
      xrayPrevVisibilityRef.current = null;
      return;
    }
    if (xrayOptimizedRef.current) return;
    const visible = state.layers.filter((l) => l.visible).length;
    if (visible > 24) {
      xrayOptimizedRef.current = true;
      xrayPrevVisibilityRef.current = new Map(state.layers.map((l) => [l.id, l.visible]));
      applyLayerPreset('no-planes');
      showToast('X-Ray performance: hid GND/power planes (use Layers presets to change).');
    }
  }, [state.xray, state.layers, applyLayerPreset, showToast]);

  const resolveLiveBox = useCallback((id: string): GeometryBox | null => {
    const viewer = viewerRef.current;
    if (viewer?.loaded) {
      try {
        const b = viewer.getElementBounds(id);
        if (b) {
          return {
            min: b.min,
            max: b.max,
            center: [
              (b.min[0] + b.max[0]) / 2,
              (b.min[1] + b.max[1]) / 2,
              (b.min[2] + b.max[2]) / 2,
            ],
          };
        }
      } catch {
        // fallback to GLB static box
      }
    }
    const store = useViewerStore.getState();
    const glbBox = store.geometryIndex?.getBox(id) ?? null;
    if (glbBox) return glbBox;
    if (id.startsWith('hole/') || id.startsWith('via/')) {
      const holes = store.ipcGeometry?.holes ?? [];
      const key = id.slice(id.indexOf('/') + 1);
      const indexedMatch = /^(\d+):(.*)$/.exec(key);
      const hole = indexedMatch
        ? holes[Number(indexedMatch[1])]
        : holes.find((h) => (h.name || `${h.x.toFixed(2)},${h.y.toFixed(2)}`) === key);
      if (hole) {
        const r = Math.max(hole.diameterMm / 2000, 0.00005);
        const halfT = (store.boardThicknessMm ?? 1.6) / 2000;
        return {
          min: [hole.x / 1000 - r, -halfT, -hole.y / 1000 - r],
          max: [hole.x / 1000 + r, halfT, -hole.y / 1000 + r],
          center: [hole.x / 1000, 0, -hole.y / 1000],
        };
      }
    }
    return null;
  }, []);

  const snapIndex = useMemo(() => {
    if (!state.geometryIndex && !state.ipcGeometry) return null;
    const halfT = (state.boardThicknessMm ?? 1.6) / 2;
    return buildSnapIndex(
      state.bomRows,
      state.pins,
      state.geometryIndex,
      state.ipcGeometry,
      resolveLiveBox,
      [-halfT, halfT],
    );
  }, [resolveLiveBox, state.boardThicknessMm, state.bomRows, state.geometryIndex, state.ipcGeometry, state.pins]);

  const applyShareStateIfPending = useCallback(
    (viewer: BoardViewerElement) => {
      const share = pendingShareStateRef.current;
      const store = useViewerStore.getState();
      if (!share) {
        viewer.setAppearance(store.appearance);
        if (store.explodeFactor > 0.001) viewer.setExplode(store.explodeFactor, false);
        viewer.setSilkscreenLabelsVisible(store.silkscreenLabelsVisible);
        return;
      }
      pendingShareStateRef.current = null;
      if (share.appearance) {
        const merged = { ...DEFAULT_APPEARANCE, ...share.appearance };
        store.setAppearance(merged);
        viewer.setAppearance(merged);
      }
      if (typeof share.explodeFactor === 'number') {
        store.setExplodeFactor(share.explodeFactor);
        viewer.setExplode(share.explodeFactor, false);
      }
      if (share.clippingPlane) {
        store.setClippingPlane(share.clippingPlane);
        viewer.setClippingPlane(share.clippingPlane);
      }
      if (typeof share.silkscreenLabelsVisible === 'boolean') {
        store.setSilkscreenLabelsVisible(share.silkscreenLabelsVisible);
        viewer.setSilkscreenLabelsVisible(share.silkscreenLabelsVisible);
      }
      if (typeof share.xray === 'boolean') {
        store.setXray(share.xray);
        viewer.setXray(share.xray);
      }
      if (share.visibleLayerIds?.length || share.hiddenLayerIds?.length) {
        const layerIds = new Set(viewer.layers.map((l) => l.id));
        for (const id of share.visibleLayerIds ?? []) {
          if (layerIds.has(id)) viewer.setLayerVisible(id, true);
        }
        for (const id of share.hiddenLayerIds ?? []) {
          if (layerIds.has(id)) viewer.setLayerVisible(id, false);
        }
        store.setLayers(viewer.layers);
      }
      if (share.highlightedNets?.length) {
        const nets = useViewerStore.getState().nets;
        for (const item of share.highlightedNets) {
          const net = nets.find((n) => n.id === item.netId);
          highlightNet(item.netId, net?.name ?? item.netId.replace(/^net\//, ''), item.color);
        }
      }
      if (share.selectionId) {
        selectAndFocus(share.selectionId, false);
      }
      if (share.activeTab) {
        useViewerStore.getState().setActiveTab(share.activeTab);
      }
      if (share.camera) {
        viewer.setCameraState(share.camera, false);
      }
    },
    [highlightNet, selectAndFocus],
  );

  const loadInProgressRef = useRef(false);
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
      if (isFileProtocol) {
        loadInProgressRef.current = false;
        showToast('Serve over HTTP (npm run serve) to run WASM conversion workers.');
        return;
      }

      const store = useViewerStore.getState();
      const baseName = file.name.replace(/\.(xml|cvg|glb)$/i, '');
      const lower = file.name.toLowerCase();
      let xmlTextForDiagnostics: string | null = null;
      let stackupSanitization: StackupSanitizationSummary | null = null;
      let conversionStage = lower.endsWith('.glb') ? 'Loading GLB...' : 'Starting WASM converter...';
      // Invalidate in-flight worker jobs, swap polls, cinematic tour, and prior model outcomes.
      drcReqIdRef.current++;
      diffReqIdRef.current++;
      clearSwapTimers();
      clearCinematicTimers();
      modelOutcomesRef.current.clear();
      setModelDiagnosticsVersion((v) => v + 1);
      setSwapStatus(null);
      clickPointRef.current = null;
      setMeasureOverlay(null);
      store.setConversionDiagnostics(null);
      store.setLastException(null);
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
          localModelIsSampleRef.current = true;
          store.setLocalModelSource(sampleSrc, sampleModels.fileUrls.length, 'Sample r0603.gltf');
        } else if (localModelIsSampleRef.current) {
          localModelIsSampleRef.current = false;
          store.setLocalModelSource(null, 0, null);
        }

        if (lower.endsWith('.glb')) {
          const buf = await file.arrayBuffer();
          pendingXmlRef.current = null;
          pendingMetaRef.current = {
            boardName: baseName,
            sampleId,
            rawXmlName: null,
            conversion: null,
            glbBytes: buf,
          };
          await viewer.load(buf.slice(0));
        } else {
          const loadStarted = performance.now();
          const xmlText = await file.text();
          xmlTextForDiagnostics = xmlText;
          // Accept exporter variations the WASM reader rejects (PinRef
          // casing, package pins addressed by name with ordinal numbers).
          // Diagnostics keep the original text; normalization preserves
          // line numbers and, where possible, byte offsets.
          const compat = normalizeIpc2581Compatibility(xmlText);
          setDrillPadsRewritten(compat.drillPadsRewritten);
          setDrillNonPlated(compat.drillNonPlated);
          const compatibleXmlText = compat.xml;
          const sanitization = sanitizeIpc2581Stackup(compatibleXmlText);
          stackupSanitization = summarizeStackupSanitization(sanitization);
          const effectiveXmlText =
            useViewerStore.getState().autoRepairStackup && sanitization.repaired
              ? sanitization.xml
              : compatibleXmlText;
          pendingXmlRef.current = effectiveXmlText;
          const parseMs = performance.now() - loadStarted;
          const conversionStarted = performance.now();
          const result = await viewer.loadIpc2581(
            new Blob([effectiveXmlText], { type: 'application/xml' }),
            {
              onProgress: (p: LoadProgress) => {
                conversionStage = `${p.step || 'Converting'}...`;
                useViewerStore
                  .getState()
                  .setBoardLoading(true, conversionStage, p.fraction ?? 0);
              },
            },
          );
          // Ensure board metadata is updated in case bui-load fired before promise returned
          const meta = {
            boardName: baseName,
            sampleId,
            rawXmlName: file.name,
            conversion: result,
            glbBytes: result.glb,
          };
          pendingMetaRef.current = meta;
          const conversionMs = performance.now() - conversionStarted;
          const geometryIndex = buildGeometryIndexFromGlb(result.glb);
          const ipcStackup = parseIpc2581Stackup(effectiveXmlText);
          const ipcGeometry = parseIpc2581Geometry(effectiveXmlText);
          const data = extractBoardData(viewer);
          const annotations = loadAnnotationsFromStorage(data.boardSha256);
          const assemblyPlaced = loadAssemblyState(data.boardSha256);
          const conversionDiagnostics = buildConversionDiagnosticBundle({
            rawXmlText: xmlText,
            warnings: result.warnings,
            fileName: file.name,
            boardName: baseName,
            glbBytes: result.glb,
            glbLayers: viewerLayerZRanges(viewer),
          });
          useViewerStore.getState().setBoardLoadedData({
            boardName: baseName,
            boardSha256: data.boardSha256,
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
          });
          setLoadTimings({
            parseMs,
            conversionMs,
            modelResolutionMs: modelResolutionMsRef.current,
            totalMs: performance.now() - loadStarted,
          });
          applyShareStateIfPending(viewer);
          showToast(`Loaded ${baseName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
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
        useViewerStore.getState().setConversionFailure({
          errorText: message,
          rawXmlName: lower.endsWith('.glb') ? null : file.name,
          rawXmlText: xmlTextForDiagnostics,
          rawOriginalXmlText: xmlTextForDiagnostics,
          stackupSanitization,
          conversionDiagnostics,
          lastException: exception,
        });
        showToast(/borrowed|ownership of Rust/i.test(message)
          ? 'Converter was still busy from the previous load — reload the page, then load the file once and let it finish.'
          : `Load error: ${message}`);
      } finally {
        loadInProgressRef.current = false;
      }
    },
    [applyShareStateIfPending, clearCinematicTimers, clearSwapTimers, isFileProtocol, showToast],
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
      useViewerStore.getState().setBoardLoading(true, `Fetching ${sample.name}...`, 0.05);
      try {
        const resp = await fetch(sample.xmlUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${sample.xmlUrl}`);
        const blob = await resp.blob();
        const filename = sample.xmlUrl.split('/').pop() || `${sample.id}${sample.format}`;
        const file = new File([blob], filename, { type: 'application/xml' });
        await loadIpcFile(file, sample.id, sample.models);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const exception = createConversionExceptionRecord(err, null, `Fetching ${sample.name}...`);
        useViewerStore.getState().setConversionFailure({
          errorText: message,
          rawXmlName: null,
          rawXmlText: null,
          rawOriginalXmlText: null,
          stackupSanitization: null,
          conversionDiagnostics: buildConversionDiagnosticBundle({
            rawXmlText: null,
            warnings: [],
            exception,
            boardName: sample.name,
          }),
          lastException: exception,
        });
        showToast(`Sample load failed: ${message}`);
      }
    },
    [isFileProtocol, loadIpcFile, showToast],
  );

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

  // Support optional ?sample=<id> query param or shareable URL hash #sample=<id> on initial load
  useEffect(() => {
    if (isFileProtocol) return;
    const sampleId =
      new URLSearchParams(window.location.search).get('sample') ??
      pendingShareStateRef.current?.sampleId;
    if (!sampleId) return;
    const found = BUNDLED_SAMPLES.find((s) => s.id === sampleId);
    if (found) void loadSampleBoard(found);
  }, [isFileProtocol, loadSampleBoard]);

  const handleBoardLoad = useCallback(() => {
    const viewer = viewerRef.current;
    const meta = pendingMetaRef.current;
    if (!viewer || !meta || meta.conversion) return;
    // GLB direct load path (loadIpc2581 updates store with conversion result after promise settles)
    const data = extractBoardData(viewer);
    const geometryIndex = meta.glbBytes ? buildGeometryIndexFromGlb(meta.glbBytes) : null;
    const ipcStackup = pendingXmlRef.current ? parseIpc2581Stackup(pendingXmlRef.current) : null;
    const ipcGeometry = pendingXmlRef.current ? parseIpc2581Geometry(pendingXmlRef.current) : null;
    const annotations = loadAnnotationsFromStorage(data.boardSha256);
    const assemblyPlaced = loadAssemblyState(data.boardSha256);
    useViewerStore.getState().setBoardLoadedData({
      boardName: meta.boardName,
      boardSha256: data.boardSha256,
      boardThicknessMm: data.boardThicknessMm,
      exportedBy: data.exportedBy,
      functionMode: data.functionMode,
      sampleId: meta.sampleId,
      conversion: null,
      glbBytes: meta.glbBytes,
      rawXmlName: meta.rawXmlName,
      rawXmlText: pendingXmlRef.current,
      rawOriginalXmlText: null,
      stackupSanitization: null,
      conversionDiagnostics: null,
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
    });
    applyShareStateIfPending(viewer);
    showToast(`Loaded ${meta.boardName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
  }, [applyShareStateIfPending, showToast]);

  const handleBoardUnload = useCallback(() => {
    netHighlightDisposersRef.current.clear();
    diffHighlightDisposersRef.current = [];
    modelOutcomesRef.current.clear();
    setModelDiagnosticsVersion((v) => v + 1);
    clearSwapTimers();
    clearCinematicTimers();
  }, [clearCinematicTimers, clearSwapTimers]);

  const measurePairWithIds = useCallback(
    (fromId: string, toId: string, overrideToBox?: GeometryBox) => {
      const startBox = resolveLiveBox(fromId);
      const endBox = overrideToBox ?? resolveLiveBox(toId);
      if (!startBox || !endBox) {
        showToast(`No 3D bounds found for ${!startBox ? fromId : toId}.`);
        return;
      }
      const meas = computeMeasurement(fromId, toId, startBox, endBox);
      const s = useViewerStore.getState();
      s.setMeasurePoints(fromId, toId, meas);
      s.addSavedMeasurement(meas);
      s.setActiveTab('measure');
    },
    [resolveLiveBox, showToast],
  );

  const handleSelectEvent = useCallback(
    (e: CustomEvent<ElementInfo | null>) => {
      const info = e.detail;
      const store = useViewerStore.getState();
      const resolvedComp =
        info?.kind === 'component'
          ? info.id
          : typeof info?.properties?.component === 'string'
            ? info.properties.component
            : null;
      store.setSelection(info, resolvedComp);

      if (!info) return;

      // Measurement mode: capture A then B using live 3D bounds (reflects loaded STEP/glTF/procedural models)
      if (store.measureMode) {
        handledMeasureSelectRef.current = true;
        const directBox = resolveLiveBox(info.id);
        const fallbackBox = resolvedComp ? resolveLiveBox(resolvedComp) : null;
        const box = directBox ?? fallbackBox;
        if (!box) {
          showToast(`No 3D bounds found for ${info.id}. Try clicking a pin, pad, via, or component.`);
          return;
        }
        let targetId = directBox ? info.id : (resolvedComp ?? info.id);
        let measureBox = box;
        // Snap to nearest drill hole (incl. non-plated, not pickable) near click.
        const holes = store.ipcGeometry?.holes ?? [];
        if (holes.length) {
          const cx = box.center[0] * 1000; const cy = -box.center[2] * 1000;
          let bestIdx = -1; let bestD = 3;
          for (let i = 0; i < holes.length; i++) {
            const h = holes[i];
            const d = Math.hypot(h.x - cx, h.y - cy);
            if (d < bestD) { bestD = d; bestIdx = i; }
          }
          if (bestIdx >= 0 && bestD < Math.max(1, holes[bestIdx].diameterMm)) {
            const best = holes[bestIdx];
            const r = Math.max(best.diameterMm / 2000, 0.00005);
            const halfT = (store.boardThicknessMm ?? 1.6) / 2000;
            targetId = `hole/${bestIdx}:${best.name || `${best.x.toFixed(2)},${best.y.toFixed(2)}`}`;
            measureBox = { min: [best.x / 1000 - r, -halfT, -best.y / 1000 - r], max: [best.x / 1000 + r, halfT, -best.y / 1000 + r], center: [best.x / 1000, 0, -best.y / 1000] };
          }
        }
        if (!store.measureStartId || (store.measureStartId && store.measureEndId)) {
          store.setMeasurePoints(targetId, null, null);
          store.setActiveTab('measure');
        } else {
          measurePairWithIds(store.measureStartId, targetId, measureBox);
        }
        return;
      }

      // Click-to-Pin review note mode
      if (store.pinMode) {
        store.setActiveTab('annotations');
        showToast(`Selected ${info.id} — enter note title and click Add.`);
      }
    },
    [measurePairWithIds, resolveLiveBox, showToast],
  );

  // Click-anywhere point measure: raycast click to board plane (y=0).
  const clickPointRef = useRef<{ x: number; y: number } | null>(null);
  const [swapStatus, setSwapStatus] = useState<{ title: string; detail: string; ok: boolean | null } | null>(null);
  const [measureOverlay, setMeasureOverlay] = useState<{ ax: number; ay: number; bx?: number; by?: number; label?: string } | null>(null);
  const clickDownRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!state.measureMode) {
      clickPointRef.current = null;
      setMeasureOverlay(null);
    }
  }, [state.measureMode]);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      handledMeasureSelectRef.current = false;
      clickDownRef.current = { x: e.clientX, y: e.clientY };
    };
    const onWheel = () => { setMeasureOverlay(null); };
    const onUp = (e: PointerEvent) => {
      if (handledMeasureSelectRef.current) {
        handledMeasureSelectRef.current = false;
        return;
      }
      const down = clickDownRef.current;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
        setMeasureOverlay(null);
        return;
      }
      const store = useViewerStore.getState();
      if (!store.measureMode || e.button !== 0) return;
      const viewer = viewerRef.current;
      if (!viewer?.loaded) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('button, input, select, textarea, a, aside, header, [data-camera-nav-ignore]')) return;
      const rect = (viewer as unknown as HTMLElement).getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      const pose = viewer.getCameraState();
      if (!pose) return;
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      const fov = 35 * Math.PI / 180;
      const aspect = rect.width / rect.height;
      const fwd = [pose.target[0]-pose.position[0], pose.target[1]-pose.position[1], pose.target[2]-pose.position[2]];
      const fl = Math.hypot(...fwd) || 1; const f = fwd.map((v) => v / fl);
      const up0: [number, number, number] = Math.abs(f[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
      const right = [f[1]*up0[2]-f[2]*up0[1], f[2]*up0[0]-f[0]*up0[2], f[0]*up0[1]-f[1]*up0[0]];
      const rl = Math.hypot(...right) || 1; const r = right.map((v) => v / rl);
      const up = [r[1]*f[2]-r[2]*f[1], r[2]*f[0]-r[0]*f[2], r[0]*f[1]-r[1]*f[0]];
      const t = Math.tan(fov / 2);
      const dir = [0,1,2].map((i) => f[i] + r[i] * ndcX * t * aspect + up[i] * ndcY * t);
      if (Math.abs(dir[1]) < 1e-6) return;
      const s2 = -pose.position[1] / dir[1];
      if (s2 <= 0) return;
      const px = (pose.position[0] + dir[0] * s2) * 1000;
      const py = -(pose.position[2] + dir[2] * s2) * 1000;
      const prev = clickPointRef.current;
      if (!prev) {
        clickPointRef.current = { x: px, y: py };
        setMeasureOverlay({ ax: e.clientX, ay: e.clientY });
        showToast(`Point A (${px.toFixed(2)}, ${py.toFixed(2)}) mm — click second point.`);
      } else {
        const dist = Math.hypot(px - prev.x, py - prev.y);
        clickPointRef.current = null;
        setMeasureOverlay((prevOv) => prevOv ? { ...prevOv, bx: e.clientX, by: e.clientY, label: `${dist.toFixed(3)} mm (${(dist / 0.0254).toFixed(1)} mil)` } : null);
        store.addSavedMeasurement({
          id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label: `Point (${prev.x.toFixed(1)},${prev.y.toFixed(1)}) → (${px.toFixed(1)},${py.toFixed(1)}) = ${dist.toFixed(3)} mm`,
          fromId: 'point/A', toId: 'point/B',
          fromCenterMm: [prev.x, prev.y, 0], toCenterMm: [px, py, 0],
          dxMm: px - prev.x, dyMm: py - prev.y, dzMm: 0,
          euclideanMm: dist, xyDistanceMm: dist, clearance3dMm: 0, clearanceXyMm: 0, clearanceZMm: 0,
        });
        showToast(`Distance ${dist.toFixed(3)} mm (${(dist / 0.0254).toFixed(1)} mil) · ΔX ${(px-prev.x).toFixed(2)} ΔY ${(py-prev.y).toFixed(2)} mm`);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('wheel', onWheel);
    };
  }, [showToast]);

  const handleHoverEvent = useCallback((e: CustomEvent<ElementInfo | null>) => {
    useViewerStore.getState().setHovered(e.detail);
  }, []);

  const handleModelStatusEvent = useCallback((e: CustomEvent<ModelStatus>) => {
    useViewerStore.getState().setModelStatus(e.detail);
  }, []);

  const handleChangeAppearance = useCallback((patch: Partial<BoardAppearanceOptions>) => {
    const store = useViewerStore.getState();
    const next = { ...store.appearance, ...patch };
    store.setAppearance(next);
    viewerRef.current?.setAppearance(next);
  }, []);

  const handleChangeExplode = useCallback((factor: number, animate = false) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(factor) ? factor : 0));
    useViewerStore.getState().setExplodeFactor(clamped);
    viewerRef.current?.setExplode(clamped, animate);
  }, []);

  const handleChangeClipping = useCallback((plane: ClippingPlaneConfig | null) => {
    useViewerStore.getState().setClippingPlane(plane);
    viewerRef.current?.setClippingPlane(plane);
  }, []);

  const handleToggleSilkscreenLabels = useCallback((on: boolean) => {
    useViewerStore.getState().setSilkscreenLabelsVisible(on);
    viewerRef.current?.setSilkscreenLabelsVisible(on);
  }, []);

  const handleResetAppearance = useCallback(() => {
    useViewerStore.getState().resetAppearance();
    viewerRef.current?.setAppearance({ ...DEFAULT_APPEARANCE });
    viewerRef.current?.setExplode(0, false);
    showToast('Reset material finish & layer explode.');
  }, [showToast]);

  const handleUpdateAssemblyPlaced = useCallback((next: AssemblyPlacedMap) => {
    const sha = useViewerStore.getState().boardSha256;
    useViewerStore.getState().setAssemblyPlaced(next);
    if (sha) saveAssemblyState(sha, next);
  }, []);

  // Assembly Guide pulsing highlight effect
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    if (!state.assemblyMode || !state.assemblyActiveGroupKey) {
      viewer.setPulseHighlight(null);
      return;
    }
    const groups = buildAssemblyGroups(state.bomRows, state.pins);
    const active = groups.find((g) => g.key === state.assemblyActiveGroupKey);
    if (!active) {
      viewer.setPulseHighlight(null);
      return;
    }
    viewer.setPulseHighlight([...active.componentIds, ...active.pinIds], '#f59e0b');
    return () => {
      try {
        viewer.setPulseHighlight(null);
      } catch {
        // board may have unloaded
      }
    };
  }, [state.assemblyActiveGroupKey, state.assemblyMode, state.bomRows, state.pins]);

  // Run DFM/ERC checks in dedicated Web Worker (with error recovery & main-thread fallback)
  const handleRunDrc = useCallback(
    (config: DrcRuleConfig) => {
      const s = useViewerStore.getState();
      if (!s.ipcGeometry) {
        showToast('Load an IPC-2581 XML/CVG board to run DFM/ERC checks.');
        return;
      }
      const reqId = ++drcReqIdRef.current;
      s.setDrcRunning(true);
      s.setDrcActiveViolation(null);
      const runSyncFallback = (reason?: string) => {
        window.setTimeout(() => {
          if (reqId !== drcReqIdRef.current) return;
          const st = useViewerStore.getState();
          try {
            const report = runDrcChecks(s.ipcGeometry!, s.bomRows, s.nets, s.pins, config);
            st.setDrcRunning(false);
            st.setDrcReport(report);
            showToast(`DFM/ERC done in ${report.elapsedMs} ms (${report.errorCount} err, ${report.warningCount} warn)${reason ? ' [main thread]' : ''}`);
          } catch (err) {
            st.setDrcRunning(false);
            showToast(`DRC error: ${err instanceof Error ? err.message : String(err)}`);
          }
        }, 0);
      };
      if (!drcWorkerRef.current) {
        try {
          const w = new Worker(new URL('./plugins/drc/drc.worker.ts', import.meta.url), {
            type: 'module',
          });
          w.addEventListener('message', (ev: MessageEvent<DrcWorkerResponse>) => {
            if (ev.data.id !== drcReqIdRef.current) return;
            const st = useViewerStore.getState();
            st.setDrcRunning(false);
            if (ev.data.error) {
              showToast(`DRC worker error: ${ev.data.error}`);
              return;
            }
            if (ev.data.report) {
              st.setDrcReport(ev.data.report);
              showToast(
                `DFM/ERC done in ${ev.data.report.elapsedMs} ms (${ev.data.report.errorCount} err, ${ev.data.report.warningCount} warn)`,
              );
            }
          });
          const onWorkerFail = (msg: string) => {
            drcWorkerRef.current?.terminate();
            drcWorkerRef.current = null;
            useViewerStore.getState().setDrcRunning(false);
            showToast(`DRC worker failed: ${msg}`);
          };
          w.addEventListener('error', (ev) => onWorkerFail(ev.message || 'worker error'));
          w.addEventListener('messageerror', () => onWorkerFail('message serialization error'));
          drcWorkerRef.current = w;
        } catch (err) {
          runSyncFallback(err instanceof Error ? err.message : String(err));
          return;
        }
      }
      const req: DrcWorkerRequest = {
        id: reqId,
        geometry: s.ipcGeometry,
        bomRows: s.bomRows,
        nets: s.nets,
        pins: s.pins,
        config,
      };
      try {
        drcWorkerRef.current.postMessage(req);
      } catch (err) {
        drcWorkerRef.current?.terminate();
        drcWorkerRef.current = null;
        runSyncFallback(err instanceof Error ? err.message : String(err));
      }
    },
    [showToast],
  );

  const handleSelectDrcViolation = useCallback(
    (v: DrcViolation) => {
      useViewerStore.getState().setDrcActiveViolation(v);
      const target = v.targetIds[0];
      if (target) {
        if (target.startsWith('net/')) {
          const s = useViewerStore.getState();
          const net = s.nets.find((n) => n.id === target || n.name === v.netName);
          if (net) {
            highlightNet(net.id, net.name, v.severity === 'error' ? '#ef4444' : '#f59e0b');
            focusElement(net.id);
          }
        } else {
          selectAndFocus(target, true);
        }
      }
      showToast(`${v.rule}: ${v.message}`);
    },
    [focusElement, highlightNet, selectAndFocus, showToast],
  );

  // Dual-Board Diff Web Worker (with error recovery & main-thread fallback)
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
          if (reqId !== diffReqIdRef.current) return;
          const st = useViewerStore.getState();
          try {
            const revBGeom = parseIpc2581Geometry(revBXml);
            const revBStackup = parseIpc2581Stackup(revBXml);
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
          } catch (err) {
            st.setDiffRunning(false);
            showToast(`Diff error: ${err instanceof Error ? err.message : String(err)}`);
          }
        }, 0);
      };
      if (!diffWorkerRef.current) {
        try {
          const w = new Worker(new URL('./plugins/diff/diff.worker.ts', import.meta.url), {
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
    handleRunDiff(`${useViewerStore.getState().boardName}-RevB-Demo`, createSyntheticRevBXml(xml));
  }, [handleRunDiff, showToast]);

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
    [clearDiffHighlights],
  );

  const handleToggleDiffHighlight3d = useCallback(
    (on: boolean) => {
      useViewerStore.getState().setDiffHighlight3d(on);
      applyDiffHighlightsToViewer(on, useViewerStore.getState().diffReport);
    },
    [applyDiffHighlightsToViewer],
  );

  const handleExport = useCallback(
    (kind: ExportKind) => {
      const s = useViewerStore.getState();
      const stem = safeFileStem(s.boardName);
      if (kind === 'png-transparent') {
        const dataUrl = viewerRef.current?.capturePng({ transparent: true, scale: 2 });
        if (!dataUrl) {
          showToast('Screenshot failed — viewer is not ready.');
          return;
        }
        downloadDataUrl(dataUrl, `${stem}-transparent.png`);
        showToast(`Exported ${stem}-transparent.png`);
        return;
      }
      if (kind === 'png') {
        const dataUrl = viewerRef.current?.capturePng({
          scale: 2,
          background: themeMode === 'dark' ? '#0f172a' : '#f1f5f9',
        });
        if (!dataUrl) {
          showToast('Screenshot failed — viewer is not ready.');
          return;
        }
        downloadDataUrl(dataUrl, `${stem}.png`);
        showToast(`Exported ${stem}.png`);
        return;
      }
      if (kind === 'glb') {
        if (!s.glbBytes) return;
        const url = URL.createObjectURL(new Blob([s.glbBytes], { type: 'model/gltf-binary' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${stem}.glb`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        showToast(`Exported ${stem}.glb`);
        return;
      }
      if (kind === 'bom-csv') {
        exportBomCsv(s.bomRows, s.externalBomColumns, s.boardName);
        showToast(`Exported ${stem}-bom.csv (${s.bomRows.length} rows)`);
        return;
      }
      if (kind === 'bom-xls') {
        exportBomExcel(s.bomRows, s.externalBomColumns, s.boardName);
        showToast(`Exported ${stem}-bom.xls (${s.bomRows.length} rows)`);
        return;
      }
      if (kind === 'netlist-json') {
        downloadTextFile(
          buildNetlistJson(s.boardName, s.nets, s.pins),
          `${stem}-netlist.json`,
          'application/json;charset=utf-8',
        );
        showToast(`Exported ${stem}-netlist.json (${s.nets.length} nets)`);
        return;
      }
      if (kind === 'netlist-csv') {
        downloadTextFile(
          buildNetlistCsv(s.nets, s.pins),
          `${stem}-netlist.csv`,
          'text/csv;charset=utf-8',
        );
        showToast(`Exported ${stem}-netlist.csv`);
        return;
      }
      if (kind === 'coords-csv') {
        downloadTextFile(
          buildEcadCoordsCsv(s.bomRows, s.geometryIndex),
          `${stem}-centroids.csv`,
          'text/csv;charset=utf-8',
        );
        showToast(`Exported ${stem}-centroids.csv (${s.bomRows.length} rows)`);
      }
    },
    [showToast, themeMode],
  );

  const handleShareView = useCallback(async () => {
    const s = useViewerStore.getState();
    const viewer = viewerRef.current;
    const hiddenLayerIds: string[] = [];
    const visibleLayerIds: string[] = [];
    for (const l of s.layers) {
      const isOptional = Boolean(l.role && OPTIONAL_ROLES.has(l.role));
      if (!isOptional && !l.visible) hiddenLayerIds.push(l.id);
      if (isOptional && l.visible) visibleLayerIds.push(l.id);
    }
    const url = buildShareableUrl(window.location.href, {
      sampleId: s.sampleId,
      camera: viewer?.getCameraState() ?? null,
      highlightedNets: s.highlightedNets,
      hiddenLayerIds,
      visibleLayerIds,
      xray: s.xray,
      explodeFactor: s.explodeFactor,
      clippingPlane: s.clippingPlane,
      silkscreenLabelsVisible: s.silkscreenLabelsVisible,
      appearance: s.appearance,
      selectionId: s.selection?.id ?? null,
      activeTab: s.activeTab,
    });
    window.history.replaceState(null, '', url);
    const copied = await copyToClipboard(url);
    showToast(copied ? 'Shareable URL copied to clipboard.' : 'Updated URL hash with current view.');
  }, [showToast]);

  const handleCopyCoords = useCallback(
    (coords: FormattedElementCoords, id: string) => {
      void copyToClipboard(coords.xyText).then((ok) => {
        showToast(ok ? `Copied ${id}: ${coords.xyText} mm` : `Coords ${id}: ${coords.xyText} mm`);
      });
    },
    [showToast],
  );

  const dispatchSuperCommand = useCallback(
    (cmd: ParsedSuperCommand): boolean => {
      const s = useViewerStore.getState();
      const viewer = viewerRef.current;
      const resolveElementId = (raw: string): string | null => {
        const needle = raw.trim().toLowerCase();
        if (!needle) return null;
        const comp = s.bomRows.find(
          (r) => r.id.toLowerCase() === needle || r.refDes.toLowerCase() === needle,
        );
        if (comp) return comp.id;
        const net = s.nets.find(
          (n) => n.id.toLowerCase() === needle || n.name.toLowerCase() === needle,
        );
        if (net) return net.id;
        const pin = s.pins.find(
          (p) =>
            p.id.toLowerCase() === needle ||
            `${p.refDes}.${p.number}`.toLowerCase() === needle ||
            `${p.refDes}-${p.number}`.toLowerCase() === needle,
        );
        if (pin) return pin.id;
        if (viewer?.loaded && viewer.info(raw.trim())) return raw.trim();
        return null;
      };
      const matchLayers = (query: string) => {
        const needle = query.trim().toLowerCase();
        const exact = s.layers.filter(
          (l) => l.id.toLowerCase() === needle || l.name.toLowerCase() === needle,
        );
        if (exact.length > 0) return exact;
        return s.layers.filter((l) =>
          `${l.id} ${l.name} ${l.role ?? ''} ${l.side ?? ''}`.toLowerCase().includes(needle),
        );
      };

      switch (cmd.type) {
        case 'focus': {
          const targetId = resolveElementId(cmd.target);
          if (!targetId) {
            showToast(`Could not find "${cmd.target}".`);
            return false;
          }
          selectAndFocus(targetId, true);
          return true;
        }
        case 'net': {
          const needle = cmd.name.trim().toLowerCase();
          const net =
            s.nets.find((n) => n.name.toLowerCase() === needle || n.id.toLowerCase() === needle) ??
            s.nets.find((n) => n.name.toLowerCase().includes(needle));
          if (!net) {
            showToast(`Net "${cmd.name}" not found.`);
            return false;
          }
          highlightNet(net.id, net.name, cmd.color);
          focusElement(net.id);
          s.setActiveTab('nets');
          return true;
        }
        case 'clear-nets':
          clearAllHighlights();
          showToast('Cleared all net highlights.');
          return true;
        case 'explode':
          handleChangeExplode(cmd.percent / 100, s.explodeAnimated);
          showToast(`Layer explode set to ${Math.round(cmd.percent)}%.`);
          return true;
        case 'slice': {
          if (cmd.axis === 'off') {
            handleChangeClipping(null);
            showToast('Cross-section clipping plane disabled.');
            return true;
          }
          const bounds = viewer?.getBoardBounds() ?? null;
          const idx = cmd.axis === 'x' ? 0 : cmd.axis === 'y' ? 1 : 2;
          const lo = bounds ? bounds.min[idx] : -0.05;
          const hi = bounds ? bounds.max[idx] : 0.05;
          const span = Math.max(hi - lo, 0.001);
          const pct = Math.max(0, Math.min(100, cmd.percent ?? 50));
          const position = (lo - span * 0.02) + (pct / 100) * (span * 1.04);
          handleChangeClipping({ axis: cmd.axis, position, flip: Boolean(cmd.flip) });
          showToast(`Clip ${cmd.axis.toUpperCase()} @ ${Math.round(pct)}%${cmd.flip ? ' (flipped)' : ''}`);
          return true;
        }
        case 'labels': {
          const next = cmd.mode === 'toggle' ? !s.silkscreenLabelsVisible : cmd.mode === 'on';
          handleToggleSilkscreenLabels(next);
          showToast(`3D silkscreen RefDes labels ${next ? 'shown' : 'hidden'}.`);
          return true;
        }
        case 'procedural': {
          const next = cmd.mode === 'toggle' ? !s.proceduralModelsEnabled : cmd.mode === 'on';
          s.setProceduralModelsEnabled(next);
          showToast(`Procedural 3D packages ${next ? 'enabled' : 'disabled'}.`);
          return true;
        }
        case 'drc':
          s.setActiveTab('drc');
          if (s.ipcGeometry) handleRunDrc(DRC_PRESETS.standard.config);
          return true;
        case 'assembly':
          s.setActiveTab('assembly');
          s.setAssemblyMode(true);
          return true;
        case 'view':
          if (!viewer?.loaded) return false;
          if (cmd.preset === 'fit') viewer.frame();
          else viewer.setView(cmd.preset);
          return true;
        case 'xray': {
          const next = cmd.mode === 'toggle' ? !s.xray : cmd.mode === 'on';
          s.setXray(next);
          viewer?.setXray(next);
          showToast(`X-Ray mode ${next ? 'enabled' : 'disabled'}.`);
          return true;
        }
        case 'hide-layer':
        case 'show-layer': {
          if (!viewer?.loaded) return false;
          const matches = matchLayers(cmd.query);
          if (matches.length === 0) {
            showToast(`No layer matches "${cmd.query}".`);
            return false;
          }
          const visible = cmd.type === 'show-layer';
          for (const l of matches) viewer.setLayerVisible(l.id, visible);
          s.setLayers(viewer.layers);
          showToast(`${visible ? 'Shown' : 'Hidden'} ${matches.length} layer(s).`);
          return true;
        }
        case 'isolate-layer': {
          if (!viewer?.loaded) return false;
          const matches = matchLayers(cmd.query);
          if (matches.length === 0) {
            showToast(`No layer matches "${cmd.query}".`);
            return false;
          }
          const keep = new Set(matches.map((l) => l.id));
          for (const l of viewer.layers) viewer.setLayerVisible(l.id, keep.has(l.id));
          s.setLayers(viewer.layers);
          showToast(`Isolated ${matches.length} layer(s).`);
          return true;
        }
        case 'layers-reset':
          applyLayerPreset('all-board');
          showToast('Restored default board layers.');
          return true;
        case 'finish':
          handleChangeAppearance({ padFinish: cmd.preset });
          showToast(`Pad finish set to ${cmd.preset.toUpperCase()}.`);
          return true;
        case 'mask':
          handleChangeAppearance({
            solderMaskPreset: cmd.preset,
            solderMaskColor: undefined,
            ...(cmd.finish ? { solderMaskFinish: cmd.finish } : {}),
          });
          showToast(`Solder mask set to ${cmd.preset}${cmd.finish ? ` (${cmd.finish})` : ''}.`);
          return true;
        case 'silk':
          handleChangeAppearance({ silkscreenColor: cmd.preset });
          showToast(`Silkscreen ink set to ${cmd.preset}.`);
          return true;
        case 'export':
          handleExport(cmd.kind);
          return true;
        case 'copy-link':
          void handleShareView();
          return true;
        case 'copy-xy': {
          const id = cmd.target ? resolveElementId(cmd.target) : (s.selection?.id ?? null);
          if (!id || !s.geometryIndex) {
            showToast(cmd.target ? `No bounds found for "${cmd.target}".` : 'Select an element first.');
            return false;
          }
          const box = s.geometryIndex.getBox(id);
          if (!box) {
            showToast(`No 3D bounds found for ${id}.`);
            return false;
          }
          handleCopyCoords(formatElementCoordsMm(box), id);
          return true;
        }
      }
    },
    [
      applyLayerPreset,
      clearAllHighlights,
      focusElement,
      handleChangeAppearance,
      handleChangeClipping,
      handleChangeExplode,
      handleCopyCoords,
      handleExport,
      handleRunDrc,
      handleShareView,
      handleToggleSilkscreenLabels,
      highlightNet,
      selectAndFocus,
      showToast,
    ],
  );

  const handleLocalModelFiles = useCallback(
    async (files: FileList) => {
      const { entries, mappingFile } = localEntriesFromFileList(files);
      if (!entries.length) {
        showToast('No supported .step, .stp, .obj, .glb, or .gltf model files found.');
        return;
      }
      let mapping = null;
      if (mappingFile) {
        try {
          mapping = JSON.parse(await mappingFile.text());
        } catch {
          showToast('Invalid models.json — falling back to filename matching.');
        }
      }
      const source = createLocalFileModelSource({ entries, mapping });
      useViewerStore.getState().setLocalModelSource(source, entries.length, mappingFile ? 'Local + models.json' : 'Local filename match');
      showToast(`Loaded ${entries.length} local 3D model file(s) offline.`);
    },
    [showToast],
  );

  const handleImportVaultFiles = useCallback(async (files: File[]) => {
    const result = await importVaultFiles(files);
    setVaultSnapshot(result.snapshot);
    const rejected = result.results.filter((r) => r.status === 'error' || r.status === 'skipped');
    showToast(`Vault import: ${result.added} added, ${result.deduped} duplicate(s) deduped${rejected.length ? `; rejected ${rejected.map((r) => `${r.name} (${r.errors[0]?.message ?? 'invalid'})`).join(', ')}` : ''}.`);
  }, [showToast]);
  const handleSaveVaultMapping = useCallback(async (mapping: VaultMapping) => {
    const rows0 = useViewerStore.getState().bomRows;
    const comp0 = rows0.find((r) => r.packageName === mapping.match || r.partNumber === mapping.match || r.refDes === mapping.match);
    const matchKeys = new Set([mapping.match, comp0?.packageName, comp0?.partNumber, comp0?.refDes].filter(Boolean));
    for (const m of vaultSnapshot.mappings) {
      if (m.id !== mapping.id && matchKeys.has(m.match)) {
        await deleteVaultMapping(m.id);
      }
    }
    if (comp0?.packageName) {
      try { localStorage.removeItem(`pcb3d-model-source:${comp0.packageName}`); } catch { /* ignore */ }
      setModelSourcePrefs((prev) => { const next = { ...prev }; delete next[comp0.packageName]; return next; });
    }
    setVaultSnapshot(await saveVaultMapping(mapping));
    const rows = useViewerStore.getState().bomRows;
    const ids = rows.filter((r) => r.packageName === mapping.match || r.partNumber === mapping.match || r.refDes === mapping.match).map((r) => r.id);
    showToast(`Saved vault mapping ${mapping.scope}: ${mapping.match}. Model updating in place — no refresh needed.`);
    clearSwapTimers();
    for (const id of ids) modelOutcomesRef.current.delete(id);
    const startedAt = Date.now();
    setSwapStatus({ title: `Swapping model: ${mapping.match}`, detail: `Phase 1/3 resolving mapping ${mapping.scope} → ${mapping.modelId}…`, ok: null });
    const checkIds = ids;
    let phase = 1;
    swapPollRef.current = window.setInterval(() => {
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      const outcomes = checkIds.map((id) => modelOutcomesRef.current.get(id)).filter(Boolean);
      const vaultHit = outcomes.find((o) => o?.kind === 'vault');
      const failed = outcomes.find((o) => o?.kind === 'failed');
      if (failed) {
        clearSwapTimers();
        setSwapStatus({ title: `Model swap FAILED: ${mapping.match}`, detail: `Phase ${phase}/3 failed after ${elapsed}s. ${failed.detail ?? 'Model load failed.'}`, ok: false });
        return;
      }
      if (vaultHit && phase === 1) {
        phase = 2;
        setSwapStatus({ title: `Loading STEP: ${mapping.match}`, detail: `Phase 2/3 tessellating/rendering… ${elapsed}s elapsed. Model may not appear yet.`, ok: null });
        if (swapPollRef.current !== null) {
          window.clearInterval(swapPollRef.current);
          swapPollRef.current = null;
        }
        swapTimeoutRef.current = window.setTimeout(() => {
          swapTimeoutRef.current = null;
          setSwapStatus({ title: `Model swapped: ${mapping.match}`, detail: `Phase 3/3 displayed. ${vaultHit.detail ?? 'Vault STEP active.'} (${Math.round((Date.now() - startedAt) / 1000)}s total)`, ok: true });
        }, 4000);
        return;
      }
      if (elapsed > 90) {
        clearSwapTimers();
        const fallback = outcomes[0];
        setSwapStatus({
          title: `Model swap FAILED: ${mapping.match}`,
          detail: fallback
            ? `Timed out after 90s, fell back to ${fallback.kind}. Vault mapping ${mapping.scope}:${mapping.match} → ${mapping.modelId} did not win. Detail: ${fallback.detail ?? 'none'}`
            : 'Timed out after 90s with no model outcome — viewer did not re-resolve.',
          ok: false,
        });
        return;
      }
      if (phase === 2) {
        setSwapStatus({ title: `Loading STEP: ${mapping.match}`, detail: `Phase 2/3 tessellating/rendering… ${elapsed}s elapsed.`, ok: null });
      } else if (elapsed > 5) {
        setSwapStatus({ title: `Swapping model: ${mapping.match}`, detail: `Phase 1/3 resolving… ${elapsed}s elapsed.`, ok: null });
      }
    }, 2000);
  }, [clearSwapTimers, showToast, vaultSnapshot.mappings]);

  const vaultAction = useCallback(async (action: Promise<VaultSnapshot>, message: string) => {
    try { setVaultSnapshot(await action); showToast(message); }
    catch (err) { showToast(`Vault action failed: ${err instanceof Error ? err.message : String(err)}`); }
  }, [showToast]);

  const handleUpdateAnnotations = useCallback((next: ReviewAnnotation[]) => {
    const sha = useViewerStore.getState().boardSha256;
    useViewerStore.getState().setAnnotations(next);
    if (sha) saveAnnotationsToStorage(sha, next);
  }, []);

  // Unified Ctrl+K commands index
  const commandEntries = useMemo<CommandEntry[]>(() => {
    const extraActions: CommandEntry[] = [
      { id: 'act:top', kind: 'action', title: 'Camera: Top View', subtitle: 'Shortcut: T', badge: 'VIEW', searchText: 'camera top view', execute: () => viewerRef.current?.setView('top') },
      { id: 'act:bottom', kind: 'action', title: 'Camera: Bottom View', subtitle: 'Shortcut: B', badge: 'VIEW', searchText: 'camera bottom view', execute: () => viewerRef.current?.setView('bottom') },
      { id: 'act:iso', kind: 'action', title: 'Camera: Isometric View', subtitle: 'Shortcut: I', badge: 'VIEW', searchText: 'camera iso isometric', execute: () => viewerRef.current?.setView('iso') },
      { id: 'act:xray', kind: 'action', title: 'Toggle X-Ray Mode', subtitle: 'Shortcut: X', badge: 'MODE', searchText: 'xray translucent', execute: () => useViewerStore.getState().setXray(!useViewerStore.getState().xray) },
      { id: 'act:measure', kind: 'action', title: 'Toggle Measurement Mode', subtitle: 'Shortcut: M', badge: 'TOOL', searchText: 'measure distance clearance', execute: () => { const s = useViewerStore.getState(); s.setMeasureMode(!s.measureMode); s.setActiveTab('measure'); } },
      { id: 'act:clear-hl', kind: 'action', title: 'Clear All Net Highlights', subtitle: 'Remove color overlays', badge: 'NET', searchText: 'clear net highlight', execute: clearAllHighlights },
      { id: 'act:share-url', kind: 'action', title: 'Copy Shareable View URL', subtitle: 'Serializes camera, nets, layers & finish', badge: 'SHARE', searchText: 'copy share link url hash', execute: () => { void handleShareView(); } },
      { id: 'act:finish-panel', kind: 'action', title: 'Open Finish & Realism Panel', subtitle: 'Solder mask, ENIG/HASL pads, silkscreen & explode', badge: 'PBR', searchText: 'finish realism solder mask enig hasl explode', execute: () => useViewerStore.getState().setAppearanceOpen(true) },
      { id: 'act:section-panel', kind: 'action', title: 'Open Section & Explode Panel', subtitle: 'Layer explode & cross-section clipping plane', badge: 'VIEW', searchText: 'section explode slice clipping plane', execute: () => useViewerStore.getState().setSectionOpen(true) },
      { id: 'act:drc', kind: 'action', title: 'Run DFM/ERC Checks (Worker)', subtitle: 'Annular ring, trace clearance, edge, single-pin', badge: 'DFM', searchText: 'drc dfm erc checks worker', execute: () => { const s = useViewerStore.getState(); s.setActiveTab('drc'); if (s.ipcGeometry) handleRunDrc(DRC_PRESETS.standard.config); } },
      { id: 'act:connectivity', kind: 'action', title: 'Open Connectivity Graph & Net Cross-Probe', subtitle: 'Nets, paths, integrity checks', badge: 'NET', searchText: 'connectivity graph nets path cross probe', execute: () => useViewerStore.getState().setActiveTab('connectivity') },
      { id: 'act:review', kind: 'action', title: 'Open Design Review & ECO Package', subtitle: 'Checklists, findings, approvals, ECO', badge: 'REV', searchText: 'design review eco findings checklist approvals rid', execute: () => useViewerStore.getState().setActiveTab('review') },
      { id: 'act:present', kind: 'action', title: 'Open Presentation Generator', subtitle: 'Engineering deck: PPTX, PDF, HTML, Markdown', badge: 'DECK', searchText: 'presentation deck slides pptx pdf export present', execute: () => useViewerStore.getState().setActiveTab('present') },
      { id: 'act:assembly', kind: 'action', title: 'Open Assembly & Soldering Guide', subtitle: 'Step-by-step pulsing placement checklist', badge: 'ASM', searchText: 'assembly soldering guide pulse', execute: () => { const s = useViewerStore.getState(); s.setActiveTab('assembly'); s.setAssemblyMode(true); } },
    ];
    return buildUnifiedCommandIndex({
      bomRows: state.bomRows,
      nets: state.nets,
      pins: state.pins,
      layers: state.layers,
      extraActions,
      onSelectComponent: (id) => {
        selectAndFocus(id, true);
        useViewerStore.getState().setActiveTab('bom');
      },
      onJumpNet: (netId) => {
        const net = useViewerStore.getState().nets.find((n) => n.id === netId);
        if (net) {
          const used = useViewerStore.getState().highlightedNets.map((h) => h.color);
          highlightNet(netId, net.name, nextHighlightColor(used));
        }
        focusElement(netId);
        useViewerStore.getState().setActiveTab('nets');
      },
      onJumpPin: (pinId) => selectAndFocus(pinId, true),
      onToggleLayer: (layerId) => {
        const layer = useViewerStore.getState().layers.find((l) => l.id === layerId);
        if (layer) toggleLayer(layerId, !layer.visible);
      },
    });
  }, [state.bomRows, state.nets, state.pins, state.layers, clearAllHighlights, focusElement, handleRunDrc, handleShareView, highlightNet, selectAndFocus, toggleLayer]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (useViewerStore.getState().boardName) {
          useViewerStore.getState().setCommandPaletteOpen(!useViewerStore.getState().commandPaletteOpen);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const inField =
        typeof target?.closest === 'function' && Boolean(target.closest('input, select, textarea'));
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const s = useViewerStore.getState();
      if (e.key === 'Escape') {
        if (contextMenu) setContextMenu(null);
        else if (s.warningsPanelOpen) s.setWarningsPanelOpen(false);
        else if (featuresOpen) setFeaturesOpen(false);
        else if (s.commandPaletteOpen) s.setCommandPaletteOpen(false);
        else if (s.sectionOpen) s.setSectionOpen(false);
        else if (s.appearanceOpen) s.setAppearanceOpen(false);
        else if (s.aboutOpen) s.setAboutOpen(false);
        else if (s.measureMode) s.setMeasureMode(false);
        else if (s.pinMode) s.setPinMode(false);
        else if (!inField) selectAndFocus(null);
        return;
      }
      if (inField) return;
      if (!viewerRef.current?.loaded) return;
      const k = e.key.toLowerCase();
      if (k === 't') viewerRef.current.setView('top');
      else if (k === 'b') viewerRef.current.setView('bottom');
      else if (k === 'i') viewerRef.current.setView('iso');
      else if (k === 'x') s.setXray(!s.xray);
      else if (k === 'f' && s.selection) viewerRef.current.focus(s.selection.id);
      else if (k === 'm') {
        s.setMeasureMode(!s.measureMode);
        if (!s.measureMode) s.setActiveTab('measure');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectAndFocus, contextMenu, featuresOpen]);

  const cardInfo = state.selection ?? state.hovered;
  const cardCoords = useMemo<FormattedElementCoords | null>(() => {
    if (!cardInfo || !state.geometryIndex) return null;
    const compId =
      typeof cardInfo.properties?.component === 'string' ? cardInfo.properties.component : null;
    const box =
      state.geometryIndex.getBox(cardInfo.id) ??
      (compId ? state.geometryIndex.getBox(compId) : null);
    return box ? formatElementCoordsMm(box) : null;
  }, [cardInfo, state.geometryIndex]);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) void loadIpcFile(file);
      }}
    >
      <TopToolbar
        boardName={state.boardName}
        sampleId={state.sampleId}
        loading={state.loading}
        xray={state.xray}
        hasBoard={hasBoard}
        themeMode={themeMode}
        measureMode={state.measureMode}
        pinMode={state.pinMode}
        appearanceOpen={state.appearanceOpen}
        sectionOpen={state.sectionOpen}
        onPickFile={(f) => void loadIpcFile(f)}
        onSelectSample={(s) => void loadSampleBoard(s)}
        onSetView={(v) => viewerRef.current?.setView(v)}
        onFrame={() => viewerRef.current?.frame()}
        onToggleXray={() => state.setXray(!state.xray)}
        onExport={handleExport}
        onShareView={() => void handleShareView()}
        onToggleAppearance={() => state.setAppearanceOpen(!state.appearanceOpen)}
        onToggleSection={() => state.setSectionOpen(!state.sectionOpen)}
        onOpenCommandPalette={() => state.setCommandPaletteOpen(true)}
        onToggleMeasureMode={() => {
          state.setMeasureMode(!state.measureMode);
          if (!state.measureMode) state.setActiveTab('measure');
        }}
        onTogglePinMode={() => {
          state.setPinMode(!state.pinMode);
          if (!state.pinMode) state.setActiveTab('annotations');
        }}
        onToggleTheme={() => setThemeMode(togglePcbTheme())}
        onOpenAbout={() => state.setAboutOpen(true)}
        onToggleSidebar={() => state.setSidebarOpen(!state.sidebarOpen)}
        sidebarOpen={state.sidebarOpen}
        warningUniqueCount={state.conversionDiagnostics?.uniqueWarningCount ?? state.conversion?.warnings.length ?? 0}
        warningTotalOccurrences={
          state.conversionDiagnostics?.totalOccurrences ??
          state.conversion?.warnings.reduce((sum, warning) => sum + warning.occurrences, 0) ??
          0
        }
        exceptionCount={state.conversionDiagnostics?.exceptionCount ?? (state.lastException ? 1 : 0)}
        onOpenWarnings={() => state.setWarningsPanelOpen(true)}
      />

      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 3D Viewport */}
        <section
          ref={viewportRef}
          tabIndex={0}
          aria-label={`3D board viewport. ${CAMERA_NAV_HELP}`}
          className="relative min-w-0 flex-1 bg-slate-950 outline-none"
        >
          {isFileProtocol ? (
            <div className="flex h-full items-center justify-center">
              <FileProtocolNotice />
            </div>
          ) : (
            <BoardViewer
              ref={viewerRef}
              backend={forceWebgl ? 'webgl' : undefined}
              xray={state.xray}
              modelsShown={state.modelsShown}
              modelSources={effectiveModelSources}
              onLoad={handleBoardLoad}
              onUnload={handleBoardUnload}
              onSelect={handleSelectEvent}
              onHover={handleHoverEvent}
              onModelProgress={handleModelStatusEvent}
              onModelDone={handleModelStatusEvent}
              onError={handleViewerError}
              style={{ width: '100%', height: '100%' }}
            >
              <AnnotationWidgets
                annotations={state.annotations}
                visible={state.showAnnotationWidgets}
                onFocus={(id) => selectAndFocus(id, true)}
                onToggleStatus={(id) =>
                  handleUpdateAnnotations(
                    state.annotations.map((a) =>
                      a.id === id ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved' } : a,
                    ),
                  )
                }
                onDelete={(id) => handleUpdateAnnotations(state.annotations.filter((a) => a.id !== id))}
              />
              <MeasureWidgets
                startId={state.measureStartId}
                endId={state.measureEndId}
                activeMeasurement={state.activeMeasurement}
                unit={state.measureUnit}
              />
            </BoardViewer>
          )}

          {hasBoard && (
            <div className="absolute right-3 top-3 z-20 flex items-center gap-2" data-camera-nav-ignore>
              <span
                className="hidden max-w-md rounded-md border border-slate-700/70 bg-slate-900/85 px-2 py-1 text-[10px] leading-tight text-slate-300 backdrop-blur lg:block"
                title={CAMERA_NAV_HELP}
              >
                Left-drag rotate · Right-drag pan · Wheel zoom · Click select
              </span>
              <button
                type="button"
                id="cameraResetBtn"
                title={`Reset camera view. ${CAMERA_NAV_HELP}`}
                aria-label="Reset camera view"
                className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900/90 px-2 py-1 text-xs text-slate-100 shadow backdrop-blur hover:bg-slate-800"
                onClick={() => {
                  const selection = useViewerStore.getState().selection;
                  if (selection) viewerRef.current?.focus(selection.id);
                  else viewerRef.current?.frame();
                }}
              >
                <Home className="h-3.5 w-3.5" /> Reset view
              </button>
              <button type="button" className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900/90 px-2 py-1 text-xs text-slate-100 shadow backdrop-blur hover:bg-slate-800"
                onClick={() => setFeaturesOpen((v) => !v)}>✨ Features</button>
              <button type="button" title="Cinematic tour: dimensions, exploded view, orbit — original colors unchanged"
                className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900/90 px-2 py-1 text-xs text-slate-100 shadow backdrop-blur hover:bg-slate-800"
                onClick={() => {
                  const viewer = viewerRef.current;
                  if (!viewer?.loaded) return;
                  clearCinematicTimers();
                  const b = viewer.getBoardBounds();
                  const dims = b ? `${((b.max[0]-b.min[0])*1000).toFixed(1)} × ${((b.max[2]-b.min[2])*1000).toFixed(1)} mm, thickness ${((b.max[1]-b.min[1])*1000).toFixed(2)} mm` : 'dimensions unavailable';
                  const steps: Array<[number, () => void, string]> = [
                    [0, () => viewer.setView('iso'), `Board ${dims}`],
                    [2500, () => viewer.setView('top'), 'Top side'],
                    [5000, () => { viewer.setExplode(0.6, true); viewer.setView('iso'); }, 'Exploded stackup'],
                    [8000, () => { viewer.setExplode(0, true); viewer.setView('bottom'); }, 'Bottom side'],
                    [10500, () => viewer.setView('iso'), 'Cinematic tour complete — original appearance unchanged'],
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
                }}>🎬 Cinematic</button>
              <button type="button" title="Export offline board GLB + user edits JSON"
                className="flex items-center gap-1 rounded-md border border-slate-600 bg-slate-900/90 px-2 py-1 text-xs text-slate-100 shadow backdrop-blur hover:bg-slate-800"
                onClick={() => {
                  const glb = state.glbBytes;
                  if (!glb) { showToast('Load a board first.'); return; }
                  const stem = safeFileStem(state.boardName);
                  const edits = {
                    kind: 'pcb3d-user-edits',
                    version: 1,
                    boardName: state.boardName,
                    boardSha256: state.boardSha256,
                    vaultBundle: JSON.parse(serializeVaultBundle(vaultSnapshot)),
                    annotations: state.annotations,
                  };
                  downloadTextFile(JSON.stringify(edits, null, 2), `${stem}-pcb3d-user-edits.json`, 'application/json');
                  const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${stem}.glb`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
                  showToast('Exported offline GLB + user-edits JSON (zero external CDN dependencies).');
                }}>⤓ Standalone</button>
            </div>
          )}

          {featuresOpen && hasBoard && (
            <FeaturesPanel
              getViewer={() => viewerRef.current}
              bomRows={state.bomRows}
              onSignalsPreset={() => { state.setXray(true); applyLayerPreset('signals'); }}
              onOpacity={(v) => handleChangeAppearance({ solderMaskOpacity: v })}
              onExportStandalone={() => showToast('Use ⤓ Standalone (top right) — exports embedded-GLB HTML or GLB + edits for large boards.')}
              onToast={showToast}
            />
          )}

          {contextMenu && (
            <ComponentContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              component={contextMenu.component}
              vaultModels={vaultSnapshot.models}
              mappings={vaultSnapshot.mappings.filter((m) =>
                (m.scope === 'component' && m.match === contextMenu.component.refDes) ||
                (m.scope === 'part' && m.match === contextMenu.component.partNumber) ||
                (m.scope === 'package' && m.match === contextMenu.component.packageName))}
              onClose={() => setContextMenu(null)}
              onFocus={() => viewerRef.current?.focus(contextMenu.component.id)}
              onAssignFile={(file, scope) => {
                void (async () => {
                  const result = await importVaultFiles([file]);
                  setVaultSnapshot(result.snapshot);
                  const added = result.results.find((r) => r.modelId)?.modelId
                    ?? result.snapshot.models.find((m) => m.name === file.name)?.id;
                  if (!added) { showToast(`Model import failed for ${file.name}.`); return; }
                  const match = scope === 'component' ? contextMenu.component.refDes
                    : scope === 'part' ? contextMenu.component.partNumber : contextMenu.component.packageName;
                  if (!match) { showToast('Imported to vault; no match key for that scope.'); return; }
                  await handleSaveVaultMapping({
                    id: `ctx-${Date.now()}`, modelId: added, scope, match,
                    boardSha256: scope === 'component' ? (state.boardSha256 ?? undefined) : undefined,
                    transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: (() => { const o = packageSpecById.get(contextMenu.component.id)?.originOffsetMm; return o ? [o.x, 0, -o.y] as [number, number, number] : [0, 0, 0] as [number, number, number]; })() }, enabled: true, priority: 100,
                    origin: 'manual', createdAt: Date.now(), updatedAt: Date.now(),
                  });
                  showToast('STEP assigned with footprint-center offset pre-applied. Use Auto-center + fit if scale/rotation look off.');
                })();
              }}
              onChooseModel={(modelId, scope) => {
                const match = scope === 'component' ? contextMenu.component.refDes
                  : scope === 'part' ? contextMenu.component.partNumber : contextMenu.component.packageName;
                if (!match) { showToast('No match key for that scope.'); return; }
                const o = packageSpecById.get(contextMenu.component.id)?.originOffsetMm;
                void handleSaveVaultMapping({
                  id: `ctx-${Date.now()}`, modelId, scope, match,
                  boardSha256: scope === 'component' ? (state.boardSha256 ?? undefined) : undefined,
                  transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: o ? [o.x, 0, -o.y] : [0, 0, 0] }, enabled: true, priority: 100,
                  origin: 'manual', createdAt: Date.now(), updatedAt: Date.now(),
                });
              }}
              onRemoveMapping={(id) => void vaultAction(deleteVaultMapping(id), 'Vault mapping removed.')}
              onAdjustMapping={(mapping) => void handleSaveVaultMapping(mapping)}
              onAutoFit={() => {
                const comp = contextMenu.component;
                const scopeRank: Record<string, number> = { component: 3, part: 2, package: 1 };
                const candidates = vaultSnapshot.mappings.filter((m) =>
                  m.enabled !== false && (
                    (m.scope === 'component' && m.match === comp.refDes && (!m.boardSha256 || m.boardSha256 === state.boardSha256)) ||
                    (m.scope === 'part' && m.match === comp.partNumber) ||
                    (m.scope === 'package' && m.match === comp.packageName)
                  ));
                candidates.sort((a, b) => ((scopeRank[b.scope] ?? 0) - (scopeRank[a.scope] ?? 0)) || ((b.priority ?? 0) - (a.priority ?? 0)));
                const mapping = candidates[0];
                const spec = packageSpecById.get(comp.id);
                const bounds = viewerRef.current?.getElementBounds(comp.id);
                if (!mapping || !spec) { showToast('Auto-center needs a mapped model.'); return; }
                const off = spec.originOffsetMm ?? { x: 0, y: 0 };
                let scale = mapping.transform.scale;
                if (bounds) {
                  const modelX = (bounds.max[0] - bounds.min[0]) * 1000;
                  const modelZ = (bounds.max[2] - bounds.min[2]) * 1000;
                  const modelMajor = Math.max(modelX, modelZ);
                  const specMajor = Math.max(spec.bodyXmm, spec.bodyYmm);
                  if (modelMajor > 0.01 && specMajor > 0.01) {
                    scale = Math.min(50, Math.max(0.02, mapping.transform.scale * (specMajor / modelMajor)));
                  }
                }
                void handleSaveVaultMapping({ ...mapping, transform: { ...mapping.transform, offsetMm: [off.x, 0, -off.y], scale }, updatedAt: Date.now() });
                const faults: string[] = [];
                if (bounds) {
                  const modelX = (bounds.max[0] - bounds.min[0]) * 1000;
                  const modelZ = (bounds.max[2] - bounds.min[2]) * 1000;
                  const modelMajor = Math.max(modelX, modelZ);
                  const specMajor = Math.max(spec.bodyXmm, spec.bodyYmm);
                  const ratio = specMajor / Math.max(modelMajor, 0.01);
                  if (Math.abs(ratio - 25.4) < 2 || Math.abs(ratio - 1 / 25.4) < 0.01) faults.push('inch/mm unit mismatch detected and corrected');
                  if (modelZ > modelX * 1.5 && spec.bodyXmm > spec.bodyYmm * 1.5) faults.push('model appears rotated 90° vs footprint — use Rotate Y 90 if pins misalign');
                  if (Math.abs(off.x) > spec.bodyXmm || Math.abs(off.y) > spec.bodyYmm) faults.push('large origin offset — STEP origin likely at corner/pin-1');
                }
                showToast(`Auto-centered ${comp.refDes}: offset [${off.x.toFixed(2)}, 0.00, ${(-off.y).toFixed(2)}] mm, scale ${scale.toFixed(3)}.${faults.length ? ' Faults: ' + faults.join('; ') + '.' : ' No placement faults detected.'}`);
              }}
              onCopy={(text, label) => {
                void navigator.clipboard?.writeText(text).then(
                  () => showToast(`${label} copied: ${text}`),
                  () => showToast(text),
                );
              }}
              onChooseSource={(source) => {
                const key = `pcb3d-model-source:${contextMenu.component.packageName || contextMenu.component.partNumber}`;
                try { localStorage.setItem(key, source); } catch { /* ignore */ }
                if (source === 'original') {
                  for (const m of vaultSnapshot.mappings.filter((m) => m.match === contextMenu.component.packageName || m.match === contextMenu.component.partNumber)) {
                    void vaultAction(deleteVaultMapping(m.id), 'Reverted to original low-poly import.');
                  }
                }
                setModelSourcePrefs((prev) => ({ ...prev, [contextMenu.component.packageName]: source }));
                showToast(`Model source for ${contextMenu.component.packageName}: ${source} — applying now, no reload needed.`);
              }}
              onOpenModels={() => state.setActiveTab('models')}
              onExportEdits={() => {
                const payload = {
                  kind: 'pcb3d-user-edits', version: 1, exportedAt: new Date().toISOString(),
                  boardName: state.boardName, boardSha256: state.boardSha256,
                  vaultBundle: JSON.parse(serializeVaultBundle(vaultSnapshot)),
                  annotations: state.annotations,
                };
                downloadTextFile(JSON.stringify(payload, null, 2), 'pcb3d-user-edits.json', 'application/json');
                showToast('User edits exported (model mappings + annotations). Share the file for others to load.');
              }}
              onImportEdits={(file) => {
                void file.text().then(async (text) => {
                  const data = JSON.parse(text);
                  if (data?.kind !== 'pcb3d-user-edits') throw new Error('not a pcb3d user-edits file');
                  const result = await importVaultBundleDetailed(JSON.stringify(data.vaultBundle));
                  setVaultSnapshot(result.snapshot);
                  let annNote = '0 annotation(s)';
                  if (Array.isArray(data.annotations)) {
                    const validated = validateAnnotationsList(data.annotations);
                    handleUpdateAnnotations(validated.annotations);
                    annNote = `${validated.annotations.length} annotation(s)${validated.rejected ? ` (${validated.rejected} rejected)` : ''}`;
                  }
                  showToast(`User edits loaded: ${result.snapshot.mappings.length} mapping(s), ${annNote}.`);
                }).catch((err) => showToast(`Load user edits failed: ${err instanceof Error ? err.message : String(err)}`));
              }}
            />
          )}

          {/* Landing overlay before a board is loaded */}
          {!isFileProtocol && !hasBoard && !state.loading && (
            <div
              id="pcbEmptyState"
              className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
            >
              <div className="pointer-events-auto w-full max-w-lg rounded-xl border border-slate-700/80 bg-slate-900/90 p-6 text-center shadow-2xl backdrop-blur">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-950/70 text-cyan-400">
                  <Box className="h-7 w-7" />
                </div>
                <h1 className="text-lg font-semibold text-slate-100">
                  3D IPC-2581 PCB Inspection Studio
                </h1>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  Drop an IPC-2581 <code>.xml</code> or <code>.cvg</code> file here (or pick a sample
                  below). Parsing and GLB conversion run 100% client-side in WebAssembly.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {BUNDLED_SAMPLES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      data-sample-btn={sample.id}
                      onClick={() => void loadSampleBoard(sample)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-cyan-500 hover:bg-slate-700 transition-colors"
                      title={sample.description}
                    >
                      {sample.name}{' '}
                      <span className="font-mono text-[10px] text-cyan-400">{sample.format}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Progress overlay */}
          {state.loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
              <div className="w-72 rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs shadow-2xl">
                <div className="mb-2 flex items-center justify-between font-medium text-slate-100">
                  <span>{state.progressText || 'Converting IPC-2581...'}</span>
                  <span className="font-mono text-cyan-400">
                    {Math.round(Math.min(1, Math.max(0, state.progressFraction)) * 100)}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-cyan-500 transition-all duration-150"
                    style={{ width: `${Math.max(5, Math.min(100, state.progressFraction * 100))}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Model loading progress */}
          {!state.loading && state.modelsShown && effectiveModelSources.length > 0 && state.modelStatus && !state.modelStatus.complete && state.modelStatus.total > 0 && (
            <div className="absolute bottom-3 left-1/2 z-20 w-80 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 p-3 text-xs shadow-2xl">
              <div className="mb-1.5 flex items-center justify-between text-slate-100">
                <span>Loading component models…</span>
                <span className="font-mono text-cyan-400">
                  {state.modelStatus.done} / {state.modelStatus.total} ({Math.round((state.modelStatus.done / state.modelStatus.total) * 100)}%)
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full bg-cyan-500 transition-all duration-300"
                  style={{ width: `${Math.max(2, Math.min(100, (state.modelStatus.done / state.modelStatus.total) * 100))}%` }} />
              </div>
              <div className="mt-1 text-[10px] text-slate-400">Board is usable while models stream in; bar disappears at 100%.</div>
            </div>
          )}

          {measureOverlay && (
            <svg className="pointer-events-none fixed inset-0 z-30 h-full w-full">
              {measureOverlay.bx !== undefined && (
                <line x1={measureOverlay.ax} y1={measureOverlay.ay} x2={measureOverlay.bx} y2={measureOverlay.by} stroke="#f59e0b" strokeWidth="2" strokeDasharray="6 3" />
              )}
              <circle cx={measureOverlay.ax} cy={measureOverlay.ay} r="6" fill="none" stroke="#f59e0b" strokeWidth="2" />
              <circle cx={measureOverlay.ax} cy={measureOverlay.ay} r="2" fill="#f59e0b" />
              <text x={measureOverlay.ax + 10} y={measureOverlay.ay - 8} fill="#fbbf24" fontSize="12" fontWeight="bold">A</text>
              {measureOverlay.bx !== undefined && (
                <>
                  <circle cx={measureOverlay.bx} cy={measureOverlay.by} r="6" fill="none" stroke="#22d3ee" strokeWidth="2" />
                  <circle cx={measureOverlay.bx} cy={measureOverlay.by} r="2" fill="#22d3ee" />
                  <text x={measureOverlay.bx + 10} y={(measureOverlay.by ?? 0) - 8} fill="#22d3ee" fontSize="12" fontWeight="bold">B</text>
                  <text x={(measureOverlay.ax + measureOverlay.bx) / 2} y={(measureOverlay.ay + (measureOverlay.by ?? 0)) / 2 - 10}
                    fill="#fde68a" fontSize="13" fontWeight="bold" textAnchor="middle"
                    style={{ paintOrder: 'stroke', stroke: '#0f172a', strokeWidth: 4 }}>{measureOverlay.label}</text>
                </>
              )}
            </svg>
          )}

          {swapStatus && (
            <div className={`absolute top-14 right-3 z-30 w-80 rounded-lg border p-3 text-xs shadow-2xl ${swapStatus.ok === true ? 'border-emerald-500/60 bg-emerald-950/95 text-emerald-100' : swapStatus.ok === false ? 'border-rose-500/60 bg-rose-950/95 text-rose-100' : 'border-cyan-500/60 bg-slate-900/95 text-slate-100'}`}>
              <div className="mb-1 flex items-center justify-between font-semibold">
                <span>{swapStatus.ok === null ? '⏳ ' : swapStatus.ok ? '✓ ' : '✗ '}{swapStatus.title}</span>
                <button type="button" className="text-slate-400 hover:text-white" onClick={() => setSwapStatus(null)}>✕</button>
              </div>
              <div className="text-[11px] opacity-90">{swapStatus.detail}</div>
            </div>
          )}

          {/* Error banner */}
          {state.errorText && (
            <div
              role="alert"
              className="absolute left-3 top-3 z-20 max-w-md rounded border border-rose-500/50 bg-rose-950/90 px-3 py-2 text-xs text-rose-100 shadow-lg"
            >
              <div>{state.errorText}</div>
              {(state.conversionDiagnostics || state.lastException) && (
                <button
                  id="inspectDebugInfoBtn"
                  type="button"
                  onClick={() => state.setWarningsPanelOpen(true)}
                  className="mt-2 rounded border border-rose-300/40 bg-rose-900/70 px-2 py-1 font-medium text-rose-50 hover:bg-rose-800"
                >
                  Inspect / Export Debug Info
                </button>
              )}
            </div>
          )}

          {/* Mode indicator pill */}
          {(state.measureMode || state.pinMode) && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-amber-400/70 bg-slate-950/90 px-3 py-1 text-[11px] font-medium text-amber-200 shadow-lg">
              {state.measureMode
                ? state.measureStartId && !state.measureEndId
                  ? 'Measurement Mode: click second pin, pad, or component (Point B)'
                  : 'Measurement Mode: click first pin, pad, or component (Point A)'
                : 'Click-to-Pin Mode: click any component, pin, or pad to target a review note'}
            </div>
          )}

          {/* Live Hover / Selection Details Card */}
          {cardInfo && hasBoard && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10">
              <ElementDetailsCard
                info={cardInfo}
                isHovered={!state.selection && Boolean(state.hovered)}
                coords={cardCoords}
                onClose={() => selectAndFocus(null)}
                onFocus={focusElement}
                onHighlightNet={(netId) => {
                  const net = state.nets.find((n) => n.id === netId);
                  const used = state.highlightedNets.map((h) => h.color);
                  highlightNet(netId, net?.name ?? netId.replace(/^net\//, ''), nextHighlightColor(used));
                  state.setActiveTab('nets');
                }}
                onStartPin={() => state.setActiveTab('annotations')}
                onMeasureFrom={(id) => {
                  state.setMeasureMode(true);
                  state.setMeasurePoints(id, null, null);
                  state.setActiveTab('measure');
                }}
                onCopyCoords={handleCopyCoords}
              />
            </div>
          )}

          {/* Finish & Realism popover */}
          <AppearancePanel
            open={state.appearanceOpen}
            appearance={state.appearance}
            explodeFactor={state.explodeFactor}
            silkscreenLabelsVisible={state.silkscreenLabelsVisible}
            onChangeAppearance={handleChangeAppearance}
            onChangeExplode={(f) => handleChangeExplode(f, false)}
            onToggleSilkscreenLabels={handleToggleSilkscreenLabels}
            onReset={handleResetAppearance}
            onClose={() => state.setAppearanceOpen(false)}
          />

          {/* Section & Explode popover */}
          <SectionPanel
            open={state.sectionOpen}
            explodeFactor={state.explodeFactor}
            explodeAnimated={state.explodeAnimated}
            explodeOffsets={viewerRef.current?.loaded ? viewerRef.current.getExplodeOffsets() : []}
            clippingPlane={state.clippingPlane}
            boardBounds={
              viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
            }
            onChangeExplode={handleChangeExplode}
            onToggleExplodeAnimated={(on) => state.setExplodeAnimated(on)}
            onChangeClipping={handleChangeClipping}
            onReset={() => {
              handleChangeExplode(0, false);
              handleChangeClipping(null);
              showToast('Reset explode & cross-section clipping plane.');
            }}
            onClose={() => state.setSectionOpen(false)}
          />

          {/* Drag-and-drop overlay */}
          {dragActive && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-cyan-400 bg-cyan-950/40 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-2 rounded-xl bg-slate-900/95 px-6 py-4 text-sm font-semibold text-cyan-200 shadow-2xl">
                <Upload className="h-7 w-7" />
                <span>Drop IPC-2581 (.xml / .cvg) or .glb file</span>
              </div>
            </div>
          )}
        </section>

        {/* Right Inspector & Enhancement Plugins Drawer */}
        {state.sidebarOpen && (
          <aside className="flex w-[390px] max-w-[46vw] shrink-0 flex-col border-l border-slate-800 bg-slate-950">
            <nav
              aria-label="PCB viewer tool tabs"
              className="grid grid-cols-4 border-b border-slate-800 bg-slate-900/95 text-[11px]"
            >
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = state.activeTab === id;
                return (
                  <button
                    key={id}
                    id={`pcbTab-${id}`}
                    type="button"
                    onClick={() => state.setActiveTab(id)}
                    className={`flex items-center justify-center gap-1 border-b-2 px-1 py-2 font-medium transition-colors ${
                      active
                        ? 'border-cyan-400 bg-slate-950 text-cyan-300'
                        : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="min-h-0 flex-1 overflow-hidden">
              {state.activeTab === 'bom' && (
                <BomCrossProbePanel
                  boardName={state.boardName}
                  bomRows={state.bomRows}
                  externalColumns={state.externalBomColumns}
                  externalFileName={state.externalBomFileName}
                  selectedComponentId={state.selectedComponentId}
                  onSelectComponent={(id) => selectAndFocus(id, true)}
                  onMergeResult={(rows, cols, fileName) => state.setBomMergeResult(rows, cols, fileName)}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'stackup' && (
                <StackupCrossSection
                  viewer={viewerRef.current}
                  layers={state.layers}
                  ipcStackup={state.ipcStackup}
                  stackupSanitization={state.stackupSanitization}
                  autoRepairStackup={state.autoRepairStackup}
                  onToggleAutoRepairStackup={(on) => void reloadWithStackupMode(on)}
                  onToggleLayer={toggleLayer}
                  onIsolateLayer={isolateLayer}
                  onRestoreDefaults={() => applyLayerPreset('all-board')}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'nets' && (
                <MultiNetPanel
                  nets={state.nets}
                  highlightedNets={state.highlightedNets}
                  onHighlightNet={highlightNet}
                  onRemoveHighlight={removeNetHighlight}
                  onClearAllHighlights={clearAllHighlights}
                  onFocusNet={focusElement}
                />
              )}

              {state.activeTab === 'layers' && (
                <LayerVisibilityPanel
                  layers={state.layers}
                  onToggleLayer={toggleLayer}
                  onIsolateLayer={isolateLayer}
                  onApplyPreset={applyLayerPreset}
                />
              )}

              {state.activeTab === 'signals' && (
                <SignalPathPanel
                  boardName={state.boardName}
                  ipcGeometry={state.ipcGeometry}
                  ipcStackup={state.ipcStackup}
                  nets={state.nets}
                  pins={state.pins}
                  geometryIndex={state.geometryIndex}
                  onHighlightAndFocusNet={(netId, netName) => {
                    highlightNet(netId, netName);
                    focusElement(netId);
                  }}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'assembly' && (
                <AssemblyGuidePanel
                  boardName={state.boardName}
                  bomRows={state.bomRows}
                  pins={state.pins}
                  assemblyMode={state.assemblyMode}
                  dimNonActive={state.assemblyDimNonActive}
                  activeGroupKey={state.assemblyActiveGroupKey}
                  placedMap={state.assemblyPlaced}
                  onToggleAssemblyMode={(on) => {
                    state.setAssemblyMode(on);
                    if (!on && state.assemblyDimNonActive) {
                      viewerRef.current?.setXray(state.xray);
                    } else if (on && state.assemblyDimNonActive) {
                      viewerRef.current?.setXray(true);
                    }
                  }}
                  onToggleDimNonActive={(on) => {
                    state.setAssemblyDimNonActive(on);
                    if (state.assemblyMode) {
                      viewerRef.current?.setXray(on ? true : state.xray);
                    }
                  }}
                  onSelectGroup={(grp: AssemblyGroup | null) => {
                    state.setAssemblyActiveGroupKey(grp?.key ?? null);
                    if (grp?.componentIds[0]) focusElement(grp.componentIds[0]);
                  }}
                  onUpdatePlaced={handleUpdateAssemblyPlaced}
                  onFocusComponent={(id) => selectAndFocus(id, true)}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'annotations' && (
                <AnnotationsPanel
                  boardName={state.boardName}
                  boardSha256={state.boardSha256}
                  selection={state.selection}
                  annotations={state.annotations}
                  pinMode={state.pinMode}
                  showWidgets={state.showAnnotationWidgets}
                  onTogglePinMode={() => state.setPinMode(!state.pinMode)}
                  onToggleShowWidgets={() => state.setShowAnnotationWidgets(!state.showAnnotationWidgets)}
                  onAddAnnotation={(ann) => handleUpdateAnnotations([ann, ...state.annotations])}
                  onUpdateAnnotations={handleUpdateAnnotations}
                  onFocusTarget={(id) => selectAndFocus(id, true)}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'measure' && (
                <MeasurePanel
                  boardName={state.boardName}
                  measureMode={state.measureMode}
                  unit={state.measureUnit}
                  snapFilter={state.measureSnapFilter}
                  snapIndex={snapIndex}
                  startId={state.measureStartId}
                  endId={state.measureEndId}
                  hoveredId={state.hovered?.id ?? null}
                  selectedId={state.selection?.id ?? null}
                  activeMeasurement={state.activeMeasurement}
                  savedMeasurements={state.savedMeasurements}
                  resolveBox={resolveLiveBox}
                  onToggleMode={() => state.setMeasureMode(!state.measureMode)}
                  onChangeUnit={(u) => state.setMeasureUnit(u)}
                  onChangeSnapFilter={(f) => state.setMeasureSnapFilter(f)}
                  onSetPointA={(id) => state.setMeasurePoints(id, null, null)}
                  onSetPointB={(id) => {
                    const start = state.measureStartId;
                    if (start) measurePairWithIds(start, id);
                    else state.setMeasurePoints(id, null, null);
                  }}
                  onMeasureToFeature={(fromId, feat: SnapFeature) => {
                    measurePairWithIds(fromId, feat.id, feat.rawBox);
                  }}
                  onResetCurrent={() => state.setMeasurePoints(null, null, null)}
                  onFocusPair={(m: MeasurementResult) => {
                    state.setMeasurePoints(m.fromId, m.toId, m);
                    focusElement(m.toId);
                  }}
                  onDeleteSaved={(id) => state.removeSavedMeasurement(id)}
                  onClearAll={() => state.clearSavedMeasurements()}
                />
              )}

              {state.activeTab === 'models' && (
                <RuntimeModelsPanel
                  modelsShown={state.modelsShown}
                  proceduralModelsEnabled={state.proceduralModelsEnabled}
                  silkscreenLabelsVisible={state.silkscreenLabelsVisible}
                  kicadOnlineEnabled={state.kicadOnlineEnabled}
                  kicadProxyEnabled={state.kicadProxyEnabled}
                  diagnostics={modelDiagnostics}
                  localModelCount={state.localModelCount}
                  localModelLabel={state.localModelLabel}
                  modelStatus={state.modelStatus}
                  onToggleModelsShown={(on) => state.setModelsShown(on)}
                  onToggleProceduralModels={(on) => {
                    state.setProceduralModelsEnabled(on);
                    showToast(
                      on
                        ? 'Enabled offline procedural 3D IC & passive packages.'
                        : 'Disabled procedural 3D packages (showing placeholder boxes).',
                    );
                  }}
                  onToggleSilkscreenLabels={handleToggleSilkscreenLabels}
                  onToggleKicadOnline={(on) => {
                    state.setKicadOnlineEnabled(on);
                    showToast(
                      on
                        ? 'Enabled KiCad exact + strict equivalent libraries (gitlab.com).'
                        : 'Disabled KiCad online libraries (air-gapped offline mode).',
                    );
                  }}
                  onToggleKicadProxy={(on) => {
                    state.setKicadProxyEnabled(on);
                    showToast(
                      on
                        ? 'KiCad visual proxies enabled; substitutions will be labeled in diagnostics.'
                        : 'KiCad visual proxies disabled; strict dimensional matching only.',
                    );
                  }}
                  onCopyDiagnostics={() => {
                    void copyToClipboard(
                      formatModelDiagnosticsText(modelDiagnostics.groups, modelDiagnostics.summary),
                    ).then((ok) => showToast(ok ? 'Copied model-source diagnostics.' : 'Could not copy diagnostics.'));
                  }}
                  onPickLocalFiles={(files) => void handleLocalModelFiles(files)}
                  onClearLocalModels={() => state.setLocalModelSource(null, 0, null)}
                  vault={vaultSnapshot}
                  onImportVaultFiles={(files) => void handleImportVaultFiles(files)}
                  onSaveVaultMapping={(mapping) => void handleSaveVaultMapping(mapping)}
                  onDeleteVaultModel={(modelId) => void deleteVaultModel(modelId).then((snapshot) => { setVaultSnapshot(snapshot); showToast('Deleted vault model and mappings.'); })}
                  onImportVaultBundle={(file) => void file.text().then((text) => importVaultBundleDetailed(text)).then((result) => { setVaultSnapshot(result.snapshot); showToast(`Vault bundle imported: ${result.restoredModelIds.length} model binar${result.restoredModelIds.length === 1 ? 'y' : 'ies'} restored, ${result.missingModelIds.length} missing, ${result.skippedBinaries.length} skipped.`); }).catch((err) => showToast(`Vault bundle import failed: ${err instanceof Error ? err.message : String(err)}`))}
                  onExportVaultBundle={() => { downloadTextFile(serializeVaultBundle(vaultSnapshot), 'pcb3d-model-vault.json', 'application/json'); showToast('Exported vault mapping bundle (metadata/mappings; binaries stay local).'); }}
                  onExportVaultBundleWithBinaries={() => {
                    const estimate = estimateVaultBundleSize(vaultSnapshot, { includeBinaries: true });
                    if (estimate.requiresConfirmation && !window.confirm(estimate.warning ?? 'Embedded bundle is large. Continue?')) return;
                    void exportVaultBundle(vaultSnapshot, { includeBinaries: true }).then((result) => {
                      downloadTextFile(result.text, 'pcb3d-model-vault-embedded.json', 'application/json');
                      showToast(`Exported vault bundle with embedded model binaries (${(result.estimate.estimatedTotalBytes / 1048576).toFixed(1)} MB). Keep it private.`);
                    }).catch((err) => showToast(`Embedded bundle export failed: ${err instanceof Error ? err.message : String(err)}`));
                  }}
                  onExportSelectedVaultBundle={(modelIds) => { downloadTextFile(serializeSelectedVaultBundle(vaultSnapshot, { modelIds }), 'pcb3d-model-vault-selected.json', 'application/json'); showToast(`Exported ${modelIds.length} selected vault model(s) metadata/mappings.`); }}
                  onBulkDeleteVaultModels={(ids) => void vaultAction(bulkDeleteVaultModels(ids), `Deleted ${ids.length} vault model(s).`)}
                  onUpdateVaultModel={(id, patch) => void vaultAction(updateVaultModel(id, patch), 'Updated vault model metadata.')}
                  onToggleVaultMapping={(id, enabled) => void vaultAction(updateVaultMappingEnabled(id, enabled), enabled ? 'Vault mapping enabled.' : 'Vault mapping disabled.')}
                  onCloneVaultMapping={(mapping) => void vaultAction(saveVaultMapping(cloneVaultMapping(mapping)), 'Cloned vault mapping.')}
                  onDeleteVaultMapping={(id) => void vaultAction(deleteVaultMapping(id), 'Deleted vault mapping.')}
                  onBulkDeleteVaultMappings={(ids) => void vaultAction(bulkDeleteVaultMappings(ids), `Deleted ${ids.length} vault mapping(s).`)}
                  onCleanupVault={() => void cleanupVaultStorage({ deleteOrphanBlobs: true }).then((result) => { setVaultSnapshot(result.snapshot); showToast(`Vault cleanup: removed ${result.removedMappingIds.length} mapping(s), disabled ${result.disabledMappingIds.length}, ${result.orphanBlobIds.length} orphan blob(s).`); }).catch((err) => showToast(`Vault cleanup failed: ${err instanceof Error ? err.message : String(err)}`))}
                  onAcknowledgeVerifierGroup={(groupKey, packageName) => { setVerifierWaivers(acknowledgePackageGroup(groupKey, { packageName })); showToast(`Acknowledged verifier conflicts for ${packageName}.`); }}
                  onClearVerifierWaiver={(groupKey) => { setVerifierWaivers(clearPackageGroupWaiver(groupKey)); showToast('Verifier waiver cleared.'); }}
                  onExportVerifier={(format) => {
                    const stamp = new Date().toISOString().slice(0, 10);
                    if (format === 'csv') downloadTextFile(exportModelDiagnosticsCsv(modelDiagnostics.groups), `package-verifier-${stamp}.csv`, 'text/csv');
                    else if (format === 'json') downloadTextFile(exportModelDiagnosticsJson(modelDiagnostics.groups, modelDiagnostics.summary), `package-verifier-${stamp}.json`, 'application/json');
                    else downloadTextFile(exportModelDiagnosticsMarkdown(modelDiagnostics.groups, modelDiagnostics.summary), `package-verifier-${stamp}.md`, 'text/markdown');
                    showToast(`Exported package verifier ${format.toUpperCase()}.`);
                  }}
                />
              )}

              {state.activeTab === 'drc' && (
                <DrcPanel
                  boardName={state.boardName}
                  hasGeometry={Boolean(state.ipcGeometry)}
                  running={state.drcRunning}
                  report={state.drcReport}
                  activeViolationId={state.drcActiveViolation?.id ?? null}
                  onRunChecks={handleRunDrc}
                  onSelectViolation={handleSelectDrcViolation}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'diff' && (
                <BoardDiffPanel
                  revAName={state.boardName}
                  hasRevA={Boolean(state.ipcGeometry)}
                  running={state.diffRunning}
                  report={state.diffReport}
                  highlight3d={state.diffHighlight3d}
                  onRunDiffWithXml={handleRunDiff}
                  onRunDiffWithSample={(s) => void handleRunDiffSample(s)}
                  onSimulateRevB={handleSimulateRevB}
                  onToggleHighlight3d={handleToggleDiffHighlight3d}
                  onFocusRefDes={(refDes) => {
                    const row = state.bomRows.find(
                      (r) => r.refDes.toUpperCase() === refDes.toUpperCase(),
                    );
                    if (row) selectAndFocus(row.id, true);
                    else showToast(`${refDes} is only present in Rev B.`);
                  }}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'conformance' && (
                <ConformancePanel
                  boardName={state.boardName}
                  rawXmlName={state.rawXmlName}
                  rawOriginalXmlText={state.rawOriginalXmlText}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'performance' && (
                <PerformancePanel
                  componentCount={state.bomRows.length}
                  specs={[...packageSpecById.values()]}
                  qualityPreset={qualityPreset}
                  timings={{ ...loadTimings, modelResolutionMs: modelResolutionMsRef.current }}
                  onQualityPreset={(preset) => { setQualityPreset(preset); if (preset !== 'auto') setAdaptiveQuality(null); showToast(`Model quality preset: ${preset}.`); }}
                  onAdaptiveQuality={(quality, reason) => { setAdaptiveQuality(quality); showToast(`Adaptive quality: ${quality} (${reason}).`); }}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'connectivity' && (
                <ConnectivityPanel
                  boardName={state.boardName}
                  boardKey={state.boardSha256 || state.boardName}
                  nets={state.nets}
                  pins={state.pins}
                  bomRows={state.bomRows}
                  ipcGeometry={state.ipcGeometry}
                  rawXml={state.rawOriginalXmlText}
                  highlightedNets={state.highlightedNets}
                  selectionId={state.selection?.id ?? null}
                  onHighlightNet={highlightNet}
                  onRemoveHighlight={removeNetHighlight}
                  onClearHighlights={clearAllHighlights}
                  onFocusElement={focusElement}
                  onSelectElement={(id) => selectAndFocus(id, false)}
                  onCreateFinding={(draft) => {
                    setPendingFindingDraft({
                      ...draft,
                      evidence: draft.evidence.map((e) => ({
                        kind: (['net', 'component', 'pin', 'layer', 'finding', 'board', 'document'].includes(e.kind) ? e.kind : 'other') as 'net' | 'component' | 'pin' | 'layer' | 'finding' | 'board' | 'document' | 'other',
                        id: e.id ?? e.label,
                        label: e.label,
                      })),
                    });
                    useViewerStore.getState().setActiveTab('review');
                    showToast('Finding draft sent to Review tab.');
                  }}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'review' && (
                <ReviewPanel
                  boardName={state.boardName}
                  boardKey={state.boardSha256 || state.boardName || 'no-board'}
                  selection={state.selection ? { id: state.selection.id, label: String(state.selection.properties?.name ?? state.selection.properties?.refDes ?? state.selection.id), kind: state.selection.kind } : null}
                  autoFindings={reviewAutoFindings}
                  ecoChanges={reviewEcoChanges}
                  ecoBaselineLabel={state.diffReport ? `${state.diffReport.revAName} vs ${state.diffReport.revBName}` : undefined}
                  pendingFindingDraft={pendingFindingDraft}
                  onConsumePendingDraft={() => setPendingFindingDraft(null)}
                  onFocusElement={focusElement}
                  onHighlightNet={(netId, netName) => highlightNet(netId, netName)}
                  onOpenNet={(netId, netName) => {
                    highlightNet(netId, netName);
                    focusElement(netId);
                    useViewerStore.getState().setActiveTab('connectivity');
                  }}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'present' && (
                <PresentationPanel
                  boardName={state.boardName}
                  boardKey={state.boardSha256 || state.boardName || 'no-board'}
                  input={presentationInput}
                  getViewer={() => viewerRef.current}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'stats' && (
                <BoardStatsPanel
                  viewer={viewerRef.current}
                  boardName={state.boardName}
                  boardSha256={state.boardSha256}
                  boardThicknessMm={state.boardThicknessMm}
                  exportedBy={state.exportedBy}
                  functionMode={state.functionMode}
                  componentCount={state.bomRows.length}
                  netCount={state.nets.length}
                  pinCount={state.pins.length}
                  layerCount={state.layers.length}
                  drillHoleCount={state.ipcGeometry?.holes.length ?? 0}
                  drillPadsRewritten={drillPadsRewritten}
                  drillNonPlated={drillNonPlated}
                  conversion={state.conversion}
                  glbBytes={state.glbBytes}
                  geometryIndex={state.geometryIndex}
                  conversionDiagnostics={state.conversionDiagnostics}
                  rawXmlText={state.rawXmlText}
                  onToast={showToast}
                />
              )}
            </div>
          </aside>
        )}
      </main>

      {state.warningsPanelOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/60" role="dialog" aria-modal="true" aria-label="Warning Debugger">
          <button
            type="button"
            aria-label="Close Warning Debugger backdrop"
            className="min-w-0 flex-1 cursor-default"
            onClick={() => state.setWarningsPanelOpen(false)}
          />
          <aside className="h-full w-full max-w-2xl overflow-y-auto border-l border-slate-700 bg-slate-950 p-3 shadow-2xl">
            <WarningsDebugPanel
              bundle={state.conversionDiagnostics}
              rawXmlText={state.rawXmlText}
              variant="drawer"
              onClose={() => state.setWarningsPanelOpen(false)}
              onToast={showToast}
            />
          </aside>
        </div>
      )}

      <CommandPalette
        open={state.commandPaletteOpen}
        entries={commandEntries}
        onDispatchSuperCommand={dispatchSuperCommand}
        onClose={() => state.setCommandPaletteOpen(false)}
      />

      <AboutModal open={state.aboutOpen} onClose={() => state.setAboutOpen(false)} />

      {state.toastMessage && (
        <div
          id="pcbToast"
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-lg border border-cyan-500/40 bg-slate-900/95 px-3.5 py-2 text-xs text-slate-100 shadow-2xl"
        >
          {state.toastMessage}
        </div>
      )}
    </div>
  );
}
