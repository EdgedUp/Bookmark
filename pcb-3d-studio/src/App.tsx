import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { BoardViewer } from '@boardui/react';
import { recordRender } from './utils/renderPerf';
import { ConnectedGlobalOverlays, ConnectedTopToolbar, LoadingProgressOverlay, ModelProgressOverlay, StoreShallowSlice, StoreSlice } from './components/AppStoreSlices';
import {
  OPTIONAL_ROLES,
  type BoardAppearanceOptions,
  type BoardLightingOptions,
  type BoardViewerElement,
  type ClippingPlaneConfig,
  type ElementInfo,
  type ModelStatus,
  type WorldBounds,
} from '@boardui/viewer';
import { useAnalysisWorkers } from './hooks/useAnalysisWorkers';
import { useBoardLoader } from './hooks/useBoardLoader';
import { useBoardLighting } from './hooks/useBoardLighting';
import { useBareBoardView } from './hooks/useBareBoardView';
import { useBoardKeyboardShortcuts } from './hooks/useBoardKeyboardShortcuts';
import { useCinematicTour } from './hooks/useCinematicTour';
import { useExportActions } from './hooks/useExportActions';
import { useGpuRecovery } from './hooks/useGpuRecovery';
import { useHighlightControls } from './hooks/useHighlightControls';
import { useLayerControls } from './hooks/useLayerControls';
import { useModelPipeline } from './hooks/useModelPipeline';
import { useModelVault } from './hooks/useModelVault';
import { useOverlaySlot } from './hooks/useOverlaySlot';
import { usePlanePeek } from './hooks/usePlanePeek';
import type { EmcAuditResult, EmcFinding } from './plugins/emc/emcStitching';
import {
  classifyEmcNet, EMC_DEFAULT_SETTINGS, normalizeEmcSettingsRecord,
  type EmcPanelSettings,
} from './plugins/emc/emcSettings';
import type { PdnAuditResult, PdnFinding } from './plugins/pdn/pdnDecoupling';
import {
  PDN_DEFAULT_SETTINGS, normalizePdnSettingsRecord, pdnRunSignature as computePdnSignature,
  type PdnPanelSettings,
} from './plugins/pdn/pdnSettings';
import type { TestcovAuditResult, TestcovFinding } from './plugins/testcov/testCoverage';
import {
  TESTCOV_DEFAULT_SETTINGS, normalizeTestcovSettingsRecord,
  testcovRunSignature as computeTestcovSignature,
  type TestcovPanelSettings,
} from './plugins/testcov/testcovSettings';
import { useVirtualDepop } from './hooks/useVirtualDepop';
import { shouldHandleVirtualDepopUndo } from './plugins/bom/virtualDepop';
import type { DepopGhost } from './plugins/bom/VirtualDepopGhostOverlay';
import {
  planePeekClearPlan, planePeekVisualCount,
} from './plugins/signals/planePeek';
import { useShareStateRestore } from './hooks/useShareStateRestore';
import { useSuperCommandDispatcher } from './hooks/useSuperCommandDispatcher';
import {
  loadPolarityOverrides,
  savePolarityOverrides,
  togglePolarityOverride,
  type PolarityOverridesMap,
} from './plugins/models/polarityOverrides';
import {
  Upload,
  X,
} from 'lucide-react';
import type { PendingFindingDraft } from './plugins/review/ReviewPanel';
import type {
  CopperPathOverlayPick, CopperPathOverlayPickRequest,
} from './plugins/signals/CopperPathOverlay';
import type { RouteSnapshotViewer } from './plugins/connectivity/routeSnapshotCanvas';
import type {
  RouteSnapshotCaptureResult,
  RouteSnapshotModel,
} from './plugins/connectivity/routeSnapshotExport';
import type { WhatIfDiffExportModel } from './plugins/connectivity/whatIfDiffExport';
import type { VerificationItineraryExportModel } from './plugins/connectivity/verificationItineraryExport';
import {
  appendItineraryStops,
  createItineraryStop,
  emptyVerificationItinerary,
  nextItineraryStopId,
  type VerificationItinerary,
} from './plugins/rework/verificationItinerary';
import { workflowBoardLabel } from './utils/workflowHome';
import type { PlaneSplitCrossing } from './plugins/signals/signalAnalyzer';
import { BoardMiniMapHud } from './components/BoardMiniMapHud';
import { BoardEmptyStateOverlay, ImportErrorBanner } from './components/BoardLandingOverlays';
import { BoardSnapshotSection } from './components/BoardSnapshotSection';
import { BUNDLED_SAMPLES } from './core/samples';
import type { TutorialActionHandlers } from './plugins/tutorials/TutorialsModal';
import {
  SharedOverlayHost,
  type SharedOverlayHostApi,
} from './components/SharedOverlayHost';
import {
  HoverSelectionCard,
  MeasurePanelWithHover,
  MeasurePinBanner,
  OverlayLoadingFallback,
  PanelFallback,
} from './components/HoverIsolatedViews';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FileProtocolNotice } from './components/FileProtocolNotice';
import { ViewportDock } from './components/ViewportDock';
import { ViewportOverlays } from './components/ViewportOverlays';
import {
  buildReworkRoute,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  isExactPadOrViaTarget,
  loadReworkMods,
  saveReworkMods,
  type ReworkMod,
} from './plugins/rework/reworkData';
import {
  autoCaptureReworkMods,
  captureRework3DView,
} from './plugins/rework/reworkSnapshotCapture';
import {
  emptyReworkDnpSync, findActiveRemoveComponentMod, isReworkDnpSyncOn,
  isReworkSyncOnlyRemoved, promoteToReworkDnp, reworkDnpComponentIds,
  reworkDnpSyncForBoard,
} from './plugins/rework/reworkDnpSync';
import {
  emptyReworkJumperSync, isReworkJumperSyncOn, resolveVirtualJumpers,
  reworkJumperSyncForBoard, type LiftedLeadPin, type VirtualJumper,
} from './plugins/rework/reworkJumperSync';
import { useUserAccessories } from './hooks/useUserAccessories';
import { isUserAccessoryBomId, userAccessoryIdFromBomId } from './plugins/models/userAccessories';

const loadVirtualDepopGhostOverlay = () =>
  import('./plugins/bom/VirtualDepopGhostOverlay').then((m) => ({ default: m.VirtualDepopGhostOverlay }));
const VirtualDepopGhostOverlay = lazy(loadVirtualDepopGhostOverlay);
const loadRework3DOverlay = () =>
  import('./plugins/rework/Rework3DOverlay').then((m) => ({ default: m.Rework3DOverlay }));
const Rework3DOverlay = lazy(loadRework3DOverlay);

let lazyOverlayPreloadStarted = false;
/**
 * Warm the small ghost/rework overlay chunks during idle time after a
 * board loads, so first use (first depop removal / first Rework visit)
 * does not pay a visible chunk-fetch delay. Entry bundle stays lean;
 * failures are ignored here — the Suspense fallback covers a retry.
 */
function preloadLazyOverlays(): void {
  if (lazyOverlayPreloadStarted) return;
  lazyOverlayPreloadStarted = true;
  void loadVirtualDepopGhostOverlay().catch(() => { /* fallback covers */ });
  void loadRework3DOverlay().catch(() => { /* fallback covers */ });
}
const UserAccessoriesOverlay = lazy(() =>
  import('./plugins/models/UserAccessoriesOverlay').then((m) => ({ default: m.UserAccessoriesOverlay })),
);
const UserAccessoriesSection = lazy(() =>
  import('./plugins/models/UserAccessoriesSection').then((m) => ({ default: m.UserAccessoriesSection })),
);

/** Stable empty jumper list: identity must not churn per render or
 *  ConnectivityPanel would re-derive path/tree every frame. */
const EMPTY_VIRTUAL_JUMPERS: readonly VirtualJumper[] = [];
const EMPTY_LIFTED_LEADS: readonly LiftedLeadPin[] = [];
const EMPTY_ID_SET: ReadonlySet<string> = new Set<string>();
import {
  addBondPointSeededWithVerdict,
  bondPointFromProjection,
  reprojectBondPoints,
} from './plugins/rework/reworkBondPoints';
import type { ReworkObstacle } from './plugins/rework/reworkRouting';
import { WorkspaceInspector } from './components/WorkspaceInspector';
import {
  appendToastHistory, dismissToast, enqueueToast, makeToast,
  markToastHistoryRead,
  type ShowToast, type ToastHistoryEntry, type ToastItem,
} from './utils/toastQueue';
import { pickTracePowerTarget } from './utils/tracePowerTarget';
import {
  buildModeChips, resolveWorkspaceTab, workspaceForDigit,
  type ModeChipId,
} from './utils/toolNavigation';
import { buildWhatIfCommandEntries } from './hooks/whatIfCommandEntries';
import { buildAccessoryCommandEntries } from './hooks/accessoryCommandEntries';
import { isPopulatedValue } from './plugins/bom/bomUtils';
import { WORKSPACES, type ToolEntry } from './config/workspaces';
import { recordToolEntryUse } from './utils/toolPrefs';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
} from './core/conversionDiagnostics';
import { buildImportReport } from './core/importReport';
import type { GeometryBox } from './core/geometryIndex';
import { CAMERA_NAV_HELP, poseForBoardBboxMm, VIEWER_CAMERA_FOV_DEG } from './core/cameraNavigation';
import { onBoardStorageError } from './utils/boardStorage';
import {
  deriveBoardForbiddenTokens,
  getActiveExportContext,
  registerActiveExportContextProvider,
  sanitizeExportStem,
} from './utils/exportGateway';
import {
  attemptScenarioExport, buildWhatIfScenario, parseWhatIfScenario,
  resolveScenarioComponents, resolveScenarioImportGate,
  scenarioLoadedSummary, serializeWhatIfScenario,
  WHATIF_SCENARIO_MAX_BYTES,
} from './plugins/bom/whatIfScenario';
import { useViewportNavigation, type ContextMenuPayload } from './hooks/useViewportNavigation';
import {
  saveAnnotationsToStorage,
  validateAnnotationsList,
  type ReviewAnnotation,
} from './plugins/annotations/annotationSchema';
import {
  buildAssemblyGroups,
  saveAssemblyState,
  type AssemblyGroup,
  type AssemblyPlacedMap,
} from './plugins/assembly/assemblyStorage';
// BomCrossProbePanel is lazy-loaded below with the other inspector tabs.
import {
  buildSnapIndex,
  computeMeasurement,
  type MeasurementResult,
  type SnapFeature,
} from './plugins/measure/measureMath';
import {
  createLocalFileModelSource,
  localEntriesFromFileList,
} from './plugins/models/localModelSource';
import {
  acknowledgePackageGroup,
  clearPackageGroupWaiver,
  exportModelDiagnosticsCsv,
  exportModelDiagnosticsJson,
  exportModelDiagnosticsMarkdown,
  formatModelDiagnosticsText,
  loadPackageVerifierWaivers,
  type ComponentModelOutcome,
  type PackageVerifierWaiver,
} from './plugins/models/modelDiagnostics';
import type { PackageSpec } from './plugins/models/packageSpec';
import type { ModelQualityPreset, ResolvedModelQuality } from './plugins/models/proceduralPackages';
import {
  DEFAULT_VAULT_TRANSFORM,
  bulkDeleteVaultMappings,
  bulkDeleteVaultModels,
  cleanupVaultStorage,
  cloneVaultMapping,
  deleteVaultMapping,
  deleteVaultModel,
  estimateVaultBundleSize,
  exportVaultBundle,
  findComponentsAffectedByMappingChange,
  importVaultBundleDetailed,
  importVaultFiles,
  saveVaultMapping,
  serializeSelectedVaultBundle,
  serializeVaultBundle,
  updateVaultMappingEnabled,
  updateVaultModel,
} from './plugins/models/modelVault';
import { loadPersistedQualityPreset } from './plugins/performance/performance';
import type { ContextComponent } from './plugins/models/ComponentContextMenu';
import { DEFAULT_APPEARANCE, useViewerStore } from './state/viewerStore';
import {
  copyResultToast,
  copyToClipboard,
  downloadBlobFile,
  downloadTextFile,
  safeFileStem,
  type FormattedElementCoords,
} from './utils/exportPipeline';
import {
  APP_STORAGE_KEYS,
  loadModelSourcePrefs,
  readAppStorage,
  saveModelSourcePref,
  writeAppStorage,
} from './utils/appStorage';
import { applyPcbTheme, subscribeToThemeSync, togglePcbTheme, type PcbThemeMode } from './utils/themeSync';
import { isDialogOpen, requestConfirm } from './utils/dialogService';
import { decodeViewStateHash, replaceNavHash, type ShareableViewState } from './utils/urlState';
import { formatSubTabLabel } from './components/ui/navKeys';
import {
  CROSS_PROBE_TTL_MS,
  boardHashesForNames,
  buildCrossProbeNavigation,
  createCrossProbeAttemptGate,
  crossProbeIdentityKey,
  preferredCrossProbeBoardName,
  consumeCrossProbeHandoff,
  evaluateCrossProbeInbound,
  readCrossProbeInbound,
} from './utils/crossProbeHandoff';
import { resolveCrossProbeTarget } from './utils/crossProbeOutbound';
import { pickAppRootState } from './state/storeSlices';

// Lazy-loaded secondary tabs, popovers, and modals to keep initial bundle lean.
const BomCrossProbePanel = lazy(() =>
  import('./plugins/bom/BomCrossProbePanel').then((m) => ({ default: m.BomCrossProbePanel })),
);
const StackupCrossSection = lazy(() =>
  import('./plugins/stackup/StackupCrossSection').then((m) => ({ default: m.StackupCrossSection })),
);
const MultiNetPanel = lazy(() =>
  import('./plugins/search/MultiNetPanel').then((m) => ({ default: m.MultiNetPanel })),
);
const LayerVisibilityPanel = lazy(() =>
  import('./components/LayerVisibilityPanel').then((m) => ({ default: m.LayerVisibilityPanel })),
);
const SignalPathPanel = lazy(() =>
  import('./plugins/signals/SignalPathPanel').then((m) => ({ default: m.SignalPathPanel })),
);
const AssemblyGuidePanel = lazy(() =>
  import('./plugins/assembly/AssemblyGuidePanel').then((m) => ({ default: m.AssemblyGuidePanel })),
);
const AnnotationsPanel = lazy(() =>
  import('./plugins/annotations/AnnotationsPanel').then((m) => ({ default: m.AnnotationsPanel })),
);
const RuntimeModelsPanel = lazy(() =>
  import('./plugins/models/RuntimeModelsPanel').then((m) => ({ default: m.RuntimeModelsPanel })),
);
const DrcPanel = lazy(() =>
  import('./plugins/drc/DrcPanel').then((m) => ({ default: m.DrcPanel })),
);
const EmcPanel = lazy(() =>
  import('./plugins/emc/EmcPanel').then((m) => ({ default: m.EmcPanel })),
);
const PdnPanel = lazy(() =>
  import('./plugins/pdn/PdnPanel').then((m) => ({ default: m.PdnPanel })),
);
const TestcovPanel = lazy(() =>
  import('./plugins/testcov/TestcovPanel').then((m) => ({ default: m.TestcovPanel })),
);
const BoardDiffPanel = lazy(() =>
  import('./plugins/diff/BoardDiffPanel').then((m) => ({ default: m.BoardDiffPanel })),
);
const ConformancePanel = lazy(() =>
  import('./components/ConformancePanel').then((m) => ({ default: m.ConformancePanel })),
);
const PerformancePanel = lazy(() =>
  import('./plugins/performance/PerformancePanel').then((m) => ({ default: m.PerformancePanel })),
);
const ConnectivityPanel = lazy(() =>
  import('./plugins/connectivity/ConnectivityPanel').then((m) => ({ default: m.ConnectivityPanel })),
);
const CopperIslandOverlay = lazy(() =>
  import('./plugins/connectivity/CopperIslandOverlay').then((m) => ({ default: m.CopperIslandOverlay })),
);
const CopperPathOverlay = lazy(() =>
  import('./plugins/signals/CopperPathOverlay').then((m) => ({ default: m.CopperPathOverlay })),
);
const ReviewTabView = lazy(() => import('./plugins/review/ReviewTabView'));
const ReworkPanel = lazy(() =>
  import('./plugins/rework/ReworkPanel').then((m) => ({ default: m.ReworkPanel })),
);
const PresentationTabView = lazy(() => import('./plugins/presentation/PresentationTabView'));
const BoardStatsPanel = lazy(() =>
  import('./components/BoardStatsPanel').then((m) => ({ default: m.BoardStatsPanel })),
);
const AppearancePanel = lazy(() =>
  import('./components/AppearancePanel').then((m) => ({ default: m.AppearancePanel })),
);
const SectionPanel = lazy(() =>
  import('./components/SectionPanel').then((m) => ({ default: m.SectionPanel })),
);
const FeaturesPanel = lazy(() =>
  import('./components/FeaturesPanel').then((m) => ({ default: m.FeaturesPanel })),
);
const ComponentContextMenu = lazy(() =>
  import('./plugins/models/ComponentContextMenu').then((m) => ({ default: m.ComponentContextMenu })),
);
const SplitCompareOverlay = lazy(() =>
  import('./components/SplitCompareOverlay').then((m) => ({ default: m.SplitCompareOverlay })),
);

export default function App() {
  recordRender('App');
  const viewerRef = useRef<BoardViewerElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const overlayHostRef = useRef<SharedOverlayHostApi | null>(null);
  const lightingRef = useRef<BoardLightingOptions>({});
  const handleOverlayHostReady = useCallback((api: SharedOverlayHostApi | null) => {
    overlayHostRef.current = api;
  }, []);
  const [contextMenu, setContextMenu] = useState<ContextMenuPayload | null>(null);
  // Reverse 3D picking: the overlay registers its stationary-click
  // attempt here; viewport navigation offers it each stationary
  // primary click before the viewer's own pick. The shared pick
  // request (kind + leg/hop + token) is handed to the owning panel.
  const overlayPickAttemptRef = useRef<
    ((clientX: number, clientY: number) => boolean) | null
  >(null);
  const interceptOverlayPick = useCallback(
    (clientX: number, clientY: number) =>
      overlayPickAttemptRef.current?.(clientX, clientY) ?? false,
    [],
  );
  const registerOverlayPickAttempt = useCallback(
    (attempt: ((clientX: number, clientY: number) => boolean) | null) => {
      overlayPickAttemptRef.current = attempt;
    },
    [],
  );
  const [overlayPick, setOverlayPick] =
    useState<CopperPathOverlayPickRequest | null>(null);
  const overlayPickTokenRef = useRef(0);
  useViewportNavigation({
    viewportRef, viewerRef, onContextMenu: setContextMenu,
    interceptPick: interceptOverlayPick,
  });
  const pendingXmlRef = useRef<string | null>(null);
  const toastTimersRef = useRef(new Map<number, number>());
  const toastSeqRef = useRef(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastsRef = useRef<ToastItem[]>([]);
  // Session-only warn/error/actionable history (Batch 3A).
  const [toastHistory, setToastHistory] = useState<ToastHistoryEntry[]>([]);
  const scenarioFileInputRef = useRef<HTMLInputElement>(null);
  const handledMeasureSelectRef = useRef(false);
  const clickPointRef = useRef<{ x: number; y: number } | null>(null);
  const [measureOverlay, setMeasureOverlay] = useState<{
    ax: number;
    ay: number;
    bx?: number;
    by?: number;
    label?: string;
    preview?: boolean;
  } | null>(null);
  const pendingShareStateRef = useRef<ShareableViewState | null>(
    typeof window !== 'undefined' ? decodeViewStateHash(window.location.hash) : null,
  );
  const [connectivitySubTab, setConnectivitySubTab] = useState<string | null>(
    () => (pendingShareStateRef.current?.activeTab === 'connectivity'
      ? (pendingShareStateRef.current?.activeSubTab ?? null)
      : null),
  );
  const [reworkSubTab, setReworkSubTab] = useState<string | null>(
    () => (pendingShareStateRef.current?.activeTab === 'rework'
      ? (pendingShareStateRef.current?.activeSubTab ?? null)
      : null),
  );
  const [themeMode, setThemeMode] = useState<PcbThemeMode>(() => applyPcbTheme());
  const [dragActive, setDragActive] = useState(false);
  // Batch 2B first-run hint (dismissible, persisted).
  const [firstRunHintDismissed, setFirstRunHintDismissed] = useState<boolean>(() =>
    readAppStorage(APP_STORAGE_KEYS.firstRunHint, {
      version: 1,
      defaultValue: false,
      validate: (raw: unknown): raw is boolean => typeof raw === 'boolean',
      parseLegacy: (raw: string): boolean | null => (raw === 'dismissed' ? true : null),
    }),
  );
  const dismissFirstRunHint = useCallback(() => {
    setFirstRunHintDismissed(true);
    writeAppStorage(APP_STORAGE_KEYS.firstRunHint, true, 1);
  }, []);
  const modelOutcomesRef = useRef(new Map<string, ComponentModelOutcome>());
  const modelDiagnosticsTimerRef = useRef<number | null>(null);
  const [modelDiagnosticsVersion, setModelDiagnosticsVersion] = useState(0);
  const bumpModelDiagnosticsVersion = useCallback(() => {
    setModelDiagnosticsVersion((v) => v + 1);
  }, []);
  const [pendingFindingDraft, setPendingFindingDraft] = useState<PendingFindingDraft | null>(null);
  const [connectivityFocus, setConnectivityFocus] = useState<{ netName: string; token: number; mode?: 'net' | 'power' | 'changes' } | null>(null);
  const {
    overlaySlot,
    copperIslandOverlay,
    copperPathOverlay,
    routeOverlay,
    handleCopperPathOverlayChange,
    handleRouteOverlayChange,
    handleCopperIslandOverlayChange,
  } = useOverlaySlot();
  const overlaySlotKindRef = useRef(overlaySlot?.kind ?? null);
  overlaySlotKindRef.current = overlaySlot?.kind ?? null;
  /** Overlay reverse pick: publish the shared token and switch to the
   *  owning panel (setActiveTab also opens the inspector drawer). */
  const handleOverlayPick = useCallback((pick: CopperPathOverlayPick) => {
    const kind = overlaySlotKindRef.current;
    if (kind !== 'route' && kind !== 'copper-path') return;
    overlayPickTokenRef.current += 1;
    setOverlayPick({ kind, ...pick, token: overlayPickTokenRef.current });
    useViewerStore.getState().setActiveTab(
      kind === 'route' ? 'connectivity' : 'signals',
    );
  }, []);
  // A cleared or kind-swapped overlay invalidates the last pick, so
  // a panel remounting later cannot re-fire a stale token on a new
  // route/path. Same-kind slot updates (hover, new legs) keep it.
  const overlaySlotKind = overlaySlot?.kind ?? null;
  useEffect(() => {
    setOverlayPick(null);
  }, [overlaySlotKind]);
  const [drcPinsHidden, setDrcPinsHidden] = useState(false);
  const [emcResult, setEmcResult] = useState<EmcAuditResult | null>(null);
  const [emcRunSignature, setEmcRunSignature] = useState('');
  const [emcActiveFinding, setEmcActiveFinding] = useState<EmcFinding | null>(null);
  // EMC settings live in App (not the lazy panel) and persist per
  // board SHA, so tab switches / panel remounts keep thresholds and
  // net tags instead of resetting and staling the result.
  const emcDefaultSettings: EmcPanelSettings = EMC_DEFAULT_SETTINGS;
  const [emcSettingsByBoard, setEmcSettingsByBoard] = useState<
    Record<string, EmcPanelSettings>>(() => normalizeEmcSettingsRecord(
      readAppStorage(APP_STORAGE_KEYS.emcSettings, {
        version: 1, defaultValue: {},
        validate: (raw): raw is Record<string, unknown> =>
          typeof raw === 'object' && raw !== null && !Array.isArray(raw),
      }),
    ));
  // Board-scoped at render time (not cleared in an effect), so a
  // board swap never flashes the previous board's PDN findings.
  const [pdnResultState, setPdnResultState] = useState<{
    result: PdnAuditResult; signature: string;
    geo: unknown; sha: string;
  } | null>(null);
  const [pdnActiveFinding, setPdnActiveFinding] = useState<PdnFinding | null>(null);
  const [pdnSettingsByBoard, setPdnSettingsByBoard] = useState<
    Record<string, PdnPanelSettings>>(() => normalizePdnSettingsRecord(
      readAppStorage(APP_STORAGE_KEYS.pdnSettings, {
        version: 1, defaultValue: {},
        validate: (raw): raw is Record<string, unknown> =>
          typeof raw === 'object' && raw !== null && !Array.isArray(raw),
      }),
    ));
  const [testcovResultState, setTestcovResultState] = useState<{
    result: TestcovAuditResult; signature: string;
    geo: unknown; sha: string;
  } | null>(null);
  const [testcovActiveFinding, setTestcovActiveFinding] =
    useState<TestcovFinding | null>(null);
  const [testcovSettingsByBoard, setTestcovSettingsByBoard] = useState<
    Record<string, TestcovPanelSettings>>(() => normalizeTestcovSettingsRecord(
      readAppStorage(APP_STORAGE_KEYS.testcovSettings, {
        version: 1, defaultValue: {},
        validate: (raw): raw is Record<string, unknown> =>
          typeof raw === 'object' && raw !== null && !Array.isArray(raw),
      }),
    ));
  const [qualityPreset, setQualityPreset] = useState<ModelQualityPreset>(() => loadPersistedQualityPreset());
  const [adaptiveQuality, setAdaptiveQuality] = useState<ResolvedModelQuality | null>(null);
  const [verifierWaivers, setVerifierWaivers] = useState<PackageVerifierWaiver[]>(() => loadPackageVerifierWaivers());
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [modelSourcePrefs, setModelSourcePrefs] = useState<Record<string, string>>(() => loadModelSourcePrefs());
  const modelSourcePrefsRef = useRef<Record<string, string>>(modelSourcePrefs);
  modelSourcePrefsRef.current = modelSourcePrefs;
  const packageSpecByIdRef = useRef<Map<string, PackageSpec>>(new Map());
  const modelResolutionMsRef = useRef<number | null>(null);
  const cancelPendingWorkersRef = useRef<() => void>(() => {});

  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const forceWebgl = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('backend') === 'webgl';
  }, []);

  // Narrow App subscription: `hovered` remains excluded at compile time via Omit
  // (only HoverIsolatedViews reads it). High-frequency & domain-specific slices
  // (DRC progress/report, load/model progress, toast, diff, layers, selection,
  // appearance/explode/clipping sliders, highlights, annotations, measure
  // points, assembly placement) are pushed into StoreSlice / connected
  // wrappers so they never re-render App. Toggle-frequency booleans
  // (measure/pin/assembly mode) use narrow selectors below.
  const state = useViewerStore(useShallow(pickAppRootState));
  const measureMode = useViewerStore((st) => st.measureMode);
  const assemblySlice = useViewerStore(useShallow((st) => ({
    assemblyMode: st.assemblyMode,
    assemblyActiveGroupKey: st.assemblyActiveGroupKey,
  })));
  const hasBoard = Boolean(state.boardName);
  useEffect(() => {
    if (!hasBoard) return;
    const idle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (idle.requestIdleCallback) {
      const id = idle.requestIdleCallback(preloadLazyOverlays, { timeout: 4000 });
      return () => idle.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadLazyOverlays, 1500);
    return () => window.clearTimeout(timer);
  }, [hasBoard]);
  const [reworkMods, setReworkMods] = useState<ReworkMod[]>([]);
  const reworkRenderNowRef = useRef<(() => void) | null>(null);
  const [activeReworkModId, setActiveReworkModId] = useState<string | null>(null);
  const reworkBoardKey = state.boardSha256;
  useEffect(() => {
    const loaded = loadReworkMods(reworkBoardKey);
    setReworkMods(loaded);
    setActiveReworkModId(loaded[0]?.id ?? null);
  }, [reworkBoardKey]);
  // Verification itinerary: App-owned so scenario JSON can embed it
  // and it survives ConnectivityPanel unmount; board swap resets it.
  const [verificationItinerary, setVerificationItinerary] =
    useState<VerificationItinerary>(() => emptyVerificationItinerary());
  const itineraryBoardKeyRef = useRef(reworkBoardKey);
  useEffect(() => {
    if (itineraryBoardKeyRef.current === reworkBoardKey) return;
    itineraryBoardKeyRef.current = reworkBoardKey;
    setVerificationItinerary(emptyVerificationItinerary());
  }, [reworkBoardKey]);
  const activeSubTab = state.activeTab === 'connectivity'
    ? connectivitySubTab
    : state.activeTab === 'rework'
      ? reworkSubTab
      : null;
  // Sub-tabs are per-board navigation: reset on board swap (but not on
  // the first board load, which may restore a shared #sub= deep link).
  const prevBoardShaRef = useRef<string | null>(null);
  useEffect(() => {
    const sha = state.boardSha256 || null;
    if (!sha) return;
    if (prevBoardShaRef.current === null) {
      prevBoardShaRef.current = sha;
      return;
    }
    if (prevBoardShaRef.current !== sha) {
      prevBoardShaRef.current = sha;
      setConnectivitySubTab(null);
      setReworkSubTab(null);
    }
  }, [state.boardSha256]);
  // Persist tool & sub-tab in URL hash without disturbing unrelated share params.
  useEffect(() => {
    if (typeof window === 'undefined' || !state.boardSha256) return;
    try {
      const nextHash = replaceNavHash(window.location.hash, state.activeTab, activeSubTab);
      if (nextHash !== window.location.hash) {
        const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    } catch { /* file:// or sandboxed history */ }
  }, [state.activeTab, activeSubTab, state.boardSha256]);
  const handleChangeReworkMods = useCallback((next: ReworkMod[]) => {
    setReworkMods(next);
    saveReworkMods(reworkBoardKey, next);
  }, [reworkBoardKey]);
  const [reworkPickTarget, setReworkPickTarget] = useState<'from' | 'to' | null>(null);
  const [keepReworkOverlayVisible, setKeepReworkOverlayVisible] = useState(false);
  const reworkObstacles = useMemo<ReworkObstacle[]>(() => {
    const out: ReworkObstacle[] = [];
    const holes = state.ipcGeometry?.holes ?? [];
    for (let i = 0; i < holes.length && out.length < 80; i++) {
      const h = holes[i];
      const r = Math.max(0.25, (h.diameterMm ?? 0.5) / 2);
      if (r < 0.8) continue; // focus on mounting/large holes
      out.push({
        id: `hole-${i}`,
        label: h.name || `Hole ${i + 1}`,
        kind: 'hole',
        minXMm: h.x - r,
        minYMm: h.y - r,
        maxXMm: h.x + r,
        maxYMm: h.y + r,
      });
    }
    const gIdx = state.geometryIndex;
    if (gIdx) {
      for (const row of state.bomRows) {
        if (out.length >= 1200) break;
        const box = gIdx.getBox(row.id);
        if (!box) continue;
        const hx = Math.max(0.35, (box.max[0] - box.min[0]) * 500);
        const hy = Math.max(0.35, (box.max[2] - box.min[2]) * 500);
        const cx = box.center[0] * 1000;
        const cy = -box.center[2] * 1000;
        const hMm = Math.max(0, (box.max[1] - box.min[1]) * 1000);
        if (hx < 0.7 && hy < 0.7 && hMm < 1.2) continue;
        out.push({
          id: row.id,
          label: row.refDes,
          kind: 'component',
          side: row.side?.toUpperCase().includes('BOT') ? 'BOT' : 'TOP',
          minXMm: cx - hx,
          minYMm: cy - hy,
          maxXMm: cx + hx,
          maxYMm: cy + hy,
          heightMm: hMm,
        });
      }
    }
    return out;
  }, [state.bomRows, state.geometryIndex, state.ipcGeometry]);

  const dismissToastById = useCallback((id: number) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    const next = dismissToast(toastsRef.current, id);
    toastsRef.current = next;
    setToasts(next);
    if (next.length === 0) useViewerStore.getState().setToast(null);
  }, []);
  // Backwards compatible: showToast(msg) everywhere; optional
  // {kind, action, durationMs} for warn/error + inline Undo.
  const showToast = useCallback<ShowToast>((msg, opts) => {
    toastSeqRef.current += 1;
    const item = makeToast(toastSeqRef.current, msg, opts);
    const { queue, removedIds } = enqueueToast(toastsRef.current, item);
    toastsRef.current = queue;
    setToasts(queue);
    setToastHistory((prev) => appendToastHistory(prev, item, Date.now()));
    for (const id of removedIds) {
      const timer = toastTimersRef.current.get(id);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        toastTimersRef.current.delete(id);
      }
    }
    const timer = window.setTimeout(
      () => dismissToastById(item.id),
      item.durationMs,
    );
    toastTimersRef.current.set(item.id, timer);
    // Keep the legacy single-message store field in sync.
    useViewerStore.getState().setToast(msg);
  }, [dismissToastById]);
  useEffect(() => () => {
    for (const timer of toastTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    toastTimersRef.current.clear();
  }, []);

  const { clearCinematicTimers, handleStartCinematicTour } = useCinematicTour({
    viewerRef,
    showToast,
  });

  // Route snapshot capture: App owns the viewer, so the connectivity panel
  // hands its snapshot model here and gets back the composited image.
  const captureRouteSnapshot = useCallback(
    async (model: RouteSnapshotModel): Promise<RouteSnapshotCaptureResult | null> => {
      const viewer = viewerRef.current;
      if (!viewer?.loaded) {
        throw new Error('3D viewer is not ready for route snapshot capture.');
      }
      const { captureRouteSnapshotView } = await import(
        './plugins/connectivity/routeSnapshotCanvas'
      );
      return captureRouteSnapshotView(viewer as unknown as RouteSnapshotViewer, model, {
        background: themeMode === 'light' ? '#f1f5f9' : '#0f172a',
        maxLongEdge: 1920,
      });
    },
    [themeMode],
  );
  // What-if diff capture: same viewer, diff legend footer plan.
  const captureDiffView = useCallback(
    async (model: WhatIfDiffExportModel): Promise<RouteSnapshotCaptureResult | null> => {
      const viewer = viewerRef.current;
      if (!viewer?.loaded) {
        throw new Error('3D viewer is not ready for diff capture.');
      }
      const [{ captureWithLegendPlan }, { planWhatIfDiffLegend }] =
        await Promise.all([
          import('./plugins/connectivity/routeSnapshotCanvas'),
          import('./plugins/connectivity/whatIfDiffExport'),
        ]);
      return captureWithLegendPlan(
        viewer as unknown as RouteSnapshotViewer,
        (w) => planWhatIfDiffLegend(model, w),
        {
          background: themeMode === 'light' ? '#f1f5f9' : '#0f172a',
          maxLongEdge: 1920,
        },
      );
    },
    [themeMode],
  );

  // Verification itinerary capture: same viewer, itinerary legend.
  const captureItineraryView = useCallback(
    async (
      model: VerificationItineraryExportModel,
    ): Promise<RouteSnapshotCaptureResult | null> => {
      const viewer = viewerRef.current;
      if (!viewer?.loaded) {
        throw new Error('3D viewer is not ready for itinerary capture.');
      }
      const [{ captureWithLegendPlan }, { planVerificationItineraryLegend }] =
        await Promise.all([
          import('./plugins/connectivity/routeSnapshotCanvas'),
          import('./plugins/connectivity/verificationItineraryExport'),
        ]);
      return captureWithLegendPlan(
        viewer as unknown as RouteSnapshotViewer,
        (w) => planVerificationItineraryLegend(model, w),
        {
          background: themeMode === 'light' ? '#f1f5f9' : '#0f172a',
          maxLongEdge: 1920,
        },
      );
    },
    [themeMode],
  );

  useEffect(() => {
    registerActiveExportContextProvider(() => {
      const s = useViewerStore.getState();
      return {
        policy: {
          redacted: s.redactionEnabled,
          classification: s.redactionClassification,
          forbiddenTokens: deriveBoardForbiddenTokens({
            boardName: s.boardName,
            rawXmlName: s.rawXmlName,
            sourceSha256: s.boardSha256,
            nets: s.nets,
            layers: s.layers,
            bomRows: s.bomRows,
          }),
        },
        boardIdentity: {
          boardName: s.boardName,
          sourceSha256: s.boardSha256 || null,
          rawXmlName: s.rawXmlName || null,
        },
      };
    });
    const unsubStorage = onBoardStorageError((res, namespace) => {
      if (res.quotaExceeded) {
        showToast(`Browser storage quota reached — ${namespace} changes could not be saved.`);
      } else if (res.error) {
        showToast(`Could not save ${namespace}: ${res.error}`);
      }
    });
    return () => {
      registerActiveExportContextProvider(null);
      unsubStorage();
    };
  }, [showToast]);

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

  const {
    vaultSnapshot,
    vaultSnapshotRef,
    setVaultSnapshot,
    swapStatus,
    setSwapStatus,
    vaultExportConfirm,
    setVaultExportConfirm,
    stepLoaderRef,
    stepDetailPreset,
    stepDetailPresetRef,
    clearSwapTimers,
    resetVaultSwapOnBoardChange,
    flushPendingTransformSaves,
    handleImportVaultFiles,
    handleSaveVaultMapping,
    handleAdjustVaultMappingTransform,
    handleChangeStepDetailPreset,
    vaultAction,
  } = useModelVault({
    viewerRef,
    packageSpecByIdRef,
    modelOutcomesRef,
    modelSourcePrefsRef,
    setModelSourcePrefs,
    bumpModelDiagnosticsVersion,
    activeTab: state.activeTab,
    contextMenuOpen: Boolean(contextMenu),
    showToast,
  });

  useEffect(() => {
    return () => {
      if (modelDiagnosticsTimerRef.current !== null) window.clearTimeout(modelDiagnosticsTimerRef.current);
      clearCinematicTimers();
    };
  }, [clearCinematicTimers]);

  // Sync theme with dla-milspec-theme-v1 across apps/tabs
  useEffect(() => {
    return subscribeToThemeSync((mode) => setThemeMode(mode));
  }, []);

  const bareBoardRef = useRef(false);
  const disableBareBoardRef = useRef<() => void>(() => {});
  const {
    clearHighlightDisposers,
    clearAllHighlights,
    highlightNet,
    removeNetHighlight,
    focusElement,
    handleRouteStepFocus,
    selectAndFocus,
  } = useHighlightControls({
    viewerRef,
    bareBoardRef,
    disableBareBoardRef,
    showToast,
  });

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

  // Cross-probe deep-link inbound (from ECAD Cross-Probe): pending
  // until board + nets/BOM are ready, then consumed exactly once.
  // Redaction, expiry, and malformed links clear/strip immediately; a
  // different-board handoff never highlights a same-named net/refdes.
  const crossProbeTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const attempt = () => {
      const st = useViewerStore.getState();
      const read = readCrossProbeInbound({
        ownSource: 'pcb-3d',
        hash: window.location.hash,
        redacted: st.redactionEnabled,
      });
      if (read.status === 'none' || read.status === 'own') return;
      if (read.status !== 'pending') {
        consumeCrossProbeHandoff();
        showToast(read.toast);
        return;
      }
      const record = read.record;
      const viewerReady = Boolean(viewerRef.current?.loaded);
      const ready = Boolean(st.boardName) && viewerReady && (record.kind === 'refdes'
        ? st.bomRows.length > 0 || st.pins.length > 0
        : st.nets.length > 0);
      const decision = evaluateCrossProbeInbound({
        record,
        ownSource: 'pcb-3d',
        redacted: st.redactionEnabled,
        ready,
        loadedBoardHashes: boardHashesForNames([st.boardName, st.rawXmlName, st.sampleId]),
        refDesExists: (refDes) => {
          const up = refDes.toUpperCase();
          return st.bomRows.some((row) => row.refDes.toUpperCase() === up)
            || st.pins.some((pin) => pin.refDes.toUpperCase() === up);
        },
        netExists: (netName) =>
          st.nets.some((net) => net.name.toUpperCase() === netName.toUpperCase()),
      });
      if (!decision.consume) {
        // Pending: keep hash + storage (reload inside TTL keeps it);
        // re-attempt at expiry so a stale handoff is cleared + toasted.
        if (crossProbeTimerRef.current !== null) {
          window.clearTimeout(crossProbeTimerRef.current);
        }
        const remaining = record.updatedAtMs + CROSS_PROBE_TTL_MS - Date.now();
        crossProbeTimerRef.current = window.setTimeout(attempt, Math.max(0, remaining) + 50);
        return;
      }
      consumeCrossProbeHandoff();
      if (decision.action === 'select-refdes') {
        const up = decision.refDes.toUpperCase();
        const row = st.bomRows.find((r) => r.refDes.toUpperCase() === up);
        const pin = row ? null : st.pins.find((pn) => pn.refDes.toUpperCase() === up);
        const targetId = row?.id ?? pin?.componentId ?? null;
        if (targetId) selectAndFocus(targetId, true);
      } else if (decision.action === 'highlight-net') {
        const net = st.nets.find(
          (n) => n.name.toUpperCase() === decision.netName.toUpperCase(),
        );
        if (net) highlightNet(net.id, net.name);
      }
      showToast(decision.toast);
    };
    const gate = createCrossProbeAttemptGate();
    const sliceKey = () => {
      const st = useViewerStore.getState();
      return [
        st.redactionEnabled, st.boardName, st.rawXmlName, st.sampleId,
        crossProbeIdentityKey(st.bomRows), st.bomRows.length,
        crossProbeIdentityKey(st.pins), st.pins.length,
        crossProbeIdentityKey(st.nets), st.nets.length,
        Boolean(viewerRef.current?.loaded),
      ].join('|');
    };
    const gatedAttempt = () => { if (gate.shouldRun(sliceKey())) attempt(); };
    attempt();
    gate.shouldRun(sliceKey(), true);
    const unsubscribe = useViewerStore.subscribe(gatedAttempt);
    window.addEventListener('hashchange', attempt);
    return () => {
      unsubscribe();
      window.removeEventListener('hashchange', attempt);
      if (crossProbeTimerRef.current !== null) {
        window.clearTimeout(crossProbeTimerRef.current);
        crossProbeTimerRef.current = null;
      }
    };
  }, [highlightNet, selectAndFocus, showToast]);

  // Cross-probe outbound target: active route chain wins, then
  // highlighted nets (multiple = route-chain), then selected refdes.
  // The toolbar resolves its label in ConnectedTopToolbar's narrow
  // slice; this callback resolves from fresh store state for the
  // hover card and click handler, so neither subscribes App.
  const crossProbeRouteNetNames = useMemo(
    () => [...new Set(
      (routeOverlay?.routeLegs ?? [])
        .map((leg) => leg.netName)
        .filter((name): name is string => Boolean(name)),
    )],
    [routeOverlay],
  );
  const resolveCrossProbeOutbound = useCallback((selId: string | null, sel: ElementInfo | null) => {
    const st = useViewerStore.getState();
    return resolveCrossProbeTarget({
      routeNetNames: crossProbeRouteNetNames,
      highlightedNetNames: st.highlightedNets.map((h) => h.netName),
      selectedComponentId: selId,
      selectionRefDes:
        typeof sel?.properties?.refDes === 'string' ? sel.properties.refDes : null,
      bomRows: st.bomRows,
    });
  }, [crossProbeRouteNetNames]);

  // Synchronous policy check + storage write + same-tab navigation in
  // the click handler; redaction refuses with a toast, no navigation.
  const handleOpenInEcadCrossProbe = useCallback(() => {
    const st = useViewerStore.getState();
    const target = resolveCrossProbeOutbound(st.selectedComponentId, st.selection);
    if (!target) return;
    const res = buildCrossProbeNavigation({
      baseHref: '../ecad-cross-probe/index.html',
      input: {
        source: 'pcb-3d',
        ...target.input,
        boardName: preferredCrossProbeBoardName(st),
      },
      redacted: st.redactionEnabled,
    });
    if (res.ok) {
      if (res.note) showToast(res.note);
      window.location.href = res.url;
    } else {
      showToast(res.toast);
    }
  }, [resolveCrossProbeOutbound, showToast]);

  // Resolve every package once from its name, IPC package/pin geometry,
  // placement, attributes, and placeholder bounds. KiCad alias matching and
  // procedural synthesis share this canonical spec.
  const [polarityOverrides, setPolarityOverrides] = useState<PolarityOverridesMap>(() => loadPolarityOverrides());
  const polarityOverridesRef = useRef<PolarityOverridesMap>(polarityOverrides);
  polarityOverridesRef.current = polarityOverrides;
  const [planeCrossings, setPlaneCrossings] = useState<PlaneSplitCrossing[]>([]);
  const [showCrossingPins, setShowCrossingPins] = useState(true);
  const [activeCrossingKey, setActiveCrossingKey] = useState<string | null>(null);

  const { lighting, handleChangeLighting, resetLighting } = useBoardLighting(viewerRef);
  lightingRef.current = lighting;
  const reapplyHighlightsForGpuRestore = useCallback(
    (highlights: Array<{ netId: string; netName: string; color: string }>) => {
      for (const h of highlights) {
        highlightNet(h.netId, h.netName, h.color);
      }
    },
    [highlightNet],
  );
  const {
    viewerGeneration,
    viewerReadyGeneration,
    isRecoveringGpuRef,
    handleOverlayContextLost,
    handleOverlayContextRestored,
    notifyViewerSceneRestored,
  } = useGpuRecovery({
    viewerRef,
    overlayHostRef,
    forceWebgl,
    isFileProtocol,
    lightingRef,
    clearHighlightDisposers,
    reapplyHighlights: reapplyHighlightsForGpuRestore,
    showToast,
  });
  const {
    packageSpecById,
    modelDiagnostics,
    effectiveModelSources,
  } = useModelPipeline({
    viewerRef,
    bomRows: state.bomRows,
    geometryIndex: state.geometryIndex,
    ipcGeometry: state.ipcGeometry,
    boardSha256: state.boardSha256,
    localModelSourceInput: state.localModelSource,
    kicadOnlineEnabled: state.kicadOnlineEnabled,
    kicadProxyEnabled: state.kicadProxyEnabled,
    proceduralModelsEnabled: state.proceduralModelsEnabled,
    qualityPreset,
    adaptiveQuality,
    vaultSnapshot,
    vaultSnapshotRef,
    verifierWaivers,
    modelOutcomesRef,
    modelDiagnosticsVersion,
    recordModelOutcome,
    polarityOverridesRef,
    modelSourcePrefsRef,
    stepDetailPresetRef,
    packageSpecByIdRef,
    modelResolutionMsRef,
    viewerGeneration,
    viewerReadyGeneration,
  });

  const [splitCompareUrl, setSplitCompareUrl] = useState<string | null>(null);

  const planePeekClearRef = useRef<(() => void) | null>(null);
  const clearPlanePeekBeforeLayerChange = useCallback(() => {
    planePeekClearRef.current?.();
  }, []);
  const {
    autoIsolateLayer,
    setAutoIsolateLayer,
    autoIsolateLayerRef,
    toggleLayer,
    isolateLayer,
    applyLayerPreset,
    isolateLayerByName,
    isolateLayerNames,
  } = useLayerControls({
    viewerRef,
    // Any layer mutation (incl. isolateLayerNames) ends plane Peek
    // first: snapshot restore, then the user's change applies.
    onBeforeVisibilityChange: clearPlanePeekBeforeLayerChange,
  });

  const {
    cancelPendingWorkers,
    resetDiffHighlightsRef,
    handleRunDrc,
    handleCancelDrc,
    handleSelectDrcViolation,
    handleRunDiff,
    handleRunDiffSample,
    handleSimulateRevB,
    handleToggleDiffHighlight3d,
  } = useAnalysisWorkers({
    viewerRef,
    pendingXmlRef,
    autoIsolateLayerRef,
    focusElement,
    highlightNet,
    selectAndFocus,
    isolateLayerByName,
    showToast,
  });
  cancelPendingWorkersRef.current = cancelPendingWorkers;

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
    const maybeOptimize = (layers: ReturnType<typeof useViewerStore.getState>['layers']) => {
      if (xrayOptimizedRef.current) return;
      const visible = layers.filter((l) => l.visible).length;
      if (visible > 24) {
        xrayOptimizedRef.current = true;
        xrayPrevVisibilityRef.current = new Map(layers.map((l) => [l.id, l.visible]));
        applyLayerPreset('no-planes');
        showToast('X-Ray performance: hid GND/power planes (use Layers presets to change).');
      }
    };
    maybeOptimize(useViewerStore.getState().layers);
    let prevLayers = useViewerStore.getState().layers;
    return useViewerStore.subscribe((next) => {
      if (next.layers !== prevLayers) {
        prevLayers = next.layers;
        maybeOptimize(next.layers);
      }
    });
  }, [state.xray, applyLayerPreset, showToast]);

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
    if (state.activeTab !== 'measure' && !measureMode) return null;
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
  }, [resolveLiveBox, state.activeTab, state.boardThicknessMm, state.bomRows, state.geometryIndex, state.ipcGeometry, measureMode, state.pins]);

  const {
    bareBoard,
    reapplyBareBoard,
    enableBareBoard,
    disableBareBoard,
    handleToggleBareBoard,
  } = useBareBoardView(viewerRef, state.boardSha256, state.modelsShown, showToast, viewerGeneration, viewerReadyGeneration);
  bareBoardRef.current = bareBoard;
  disableBareBoardRef.current = disableBareBoard;

  // Opt-in plane Peek (native viewer highlight; see planePeek.ts).
  const planePeek = usePlanePeek({
    viewerRef,
    boardSha256: state.boardSha256,
    bareBoard,
    showToast,
  });
  planePeekClearRef.current = planePeek.clear;
  const clearPlanePeek = planePeek.clear;
  // Clear highlights also ends Peek (restore layer visibility).
  const clearAllHighlightsAndPeek = useCallback(() => {
    clearPlanePeek();
    clearAllHighlights();
  }, [clearPlanePeek, clearAllHighlights]);

  // Stage 3A Rework DNP sync: session-only toggle, default OFF,
  // board-scoped (swap resets OFF; the boardKey guard also blocks
  // stale ids in the render before the reset effect lands).
  const [reworkDnpSync, setReworkDnpSync] = useState(
    () => emptyReworkDnpSync(state.boardSha256),
  );
  useEffect(() => {
    setReworkDnpSync((s) => reworkDnpSyncForBoard(s, state.boardSha256));
  }, [state.boardSha256]);
  const reworkDnpSyncOn = isReworkDnpSyncOn(reworkDnpSync, state.boardSha256);
  const reworkDnpIds = useMemo(
    () => reworkDnpComponentIds(reworkMods, state.bomRows),
    [reworkMods, state.bomRows],
  );
  const reworkDnpExtraIds = useMemo(
    () => (reworkDnpSyncOn ? reworkDnpIds : new Set<string>()),
    [reworkDnpSyncOn, reworkDnpIds],
  );

  // Stage 3B white-wire what-if jumpers: second independent
  // session-only toggle, default OFF, board-scoped like DNP sync.
  // Resolution runs here against state.pins (always available;
  // ConnectivityPanel owns the async graph and is tab-exclusive
  // with ReworkPanel, so counts/diagnostics could not lift from
  // there). Record pin ids are identical in the graph; a mod whose
  // pin exists only as a derived graph pin fails closed as skipped.
  const [reworkJumperSync, setReworkJumperSync] = useState(
    () => emptyReworkJumperSync(state.boardSha256),
  );
  useEffect(() => {
    setReworkJumperSync((s) => reworkJumperSyncForBoard(s, state.boardSha256));
  }, [state.boardSha256]);
  const reworkJumperSyncOn = isReworkJumperSyncOn(
    reworkJumperSync, state.boardSha256,
  );
  // Virtual depopulate (what-if): session-only, Clear never restores.
  // Manual state/undo stay manual-only; the hook hides the effective
  // union (manual + rework DNP while sync is ON).
  const virtualDepop = useVirtualDepop(
    viewerRef, state.boardSha256, state.modelsShown, reworkDnpExtraIds,
    viewerGeneration, viewerReadyGeneration,
  );
  const depopRemovedIds = virtualDepop.removedIds;
  const depopRemovedRef = useRef(depopRemovedIds);
  depopRemovedRef.current = depopRemovedIds;
  const effectiveRemovedIds = virtualDepop.effectiveRemovedIds;
  // User-added standalone CAD accessory models (.stp/.step/.glb/.gltf/.obj),
  // persistent per boardSha256, opt-in BOM rows, and reusable board snapshots.
  const userAccessories = useUserAccessories({
    viewerRef,
    removedComponentIds: effectiveRemovedIds,
    showToast,
    vaultModels: vaultSnapshot.models,
    onVaultSnapshotChange: (snap) => {
      vaultSnapshotRef.current = snap;
      setVaultSnapshot(snap);
    },
    reworkMods,
    packageSpecById,
    onRestoreReworkMods: (mods) => setReworkMods(mods),
  });
  const snapshotFileInputRef = useRef<HTMLInputElement>(null);
  // Resolution is removed-aware: lifted-lead ends on virtually
  // removed parts skip; pad-lead-lifted bare pads stay allowed.
  const jumperResolution = useMemo(
    () => resolveVirtualJumpers(reworkMods, { pins: state.pins }, {
      removedComponentIds: effectiveRemovedIds,
    }),
    [reworkMods, state.pins, effectiveRemovedIds],
  );
  const virtualJumpers = reworkJumperSyncOn
    ? jumperResolution.jumpers : EMPTY_VIRTUAL_JUMPERS;
  const liftedLeads = reworkJumperSyncOn
    ? jumperResolution.liftedLeads : EMPTY_LIFTED_LEADS;
  const handleToggleReworkJumperSync = useCallback((on: boolean) => {
    setReworkJumperSync({ boardKey: state.boardSha256, on });
    showToast(on
      ? `WHAT-IF: ${jumperResolution.jumpers.length} white-wire jumper(s) `
        + `+ ${jumperResolution.liftedLeads.length} lifted lead(s) modeled `
        + 'in connectivity (estimated; trace cuts NOT severed).'
      : 'White-wire jumpers off — connectivity is as-built again.');
  }, [jumperResolution.jumpers.length, jumperResolution.liftedLeads.length,
    state.boardSha256, showToast]);
  const depopItems = useMemo(() => state.bomRows
    .filter((r) => effectiveRemovedIds.has(r.id))
    .map((r) => ({
      id: r.id,
      refDes: r.refDes,
      manual: depopRemovedIds.has(r.id),
      inRework: reworkDnpIds.has(r.id),
    })),
  [state.bomRows, effectiveRemovedIds, depopRemovedIds, reworkDnpIds]);
  const depopRemovedRefDes = useMemo(
    () => depopItems.map((i) => i.refDes), [depopItems],
  );
  const emcRemovedRefDes = useMemo(
    () => new Set(depopRemovedRefDes), [depopRemovedRefDes],
  );
  // Prefixed key: integer-like board names would reorder in JS
  // objects and break LRU pruning order.
  const emcBoardSettingsKey = `b:${state.boardSha256 || state.boardName || 'unsaved'}`;
  const emcBoardLoaded = Boolean(state.boardSha256 || state.boardName);
  const emcSettings = emcSettingsByBoard[emcBoardSettingsKey]
    ?? emcSettingsByBoard[state.boardSha256 || state.boardName || 'unsaved']
    ?? (emcBoardLoaded ? undefined : emcSettingsByBoard['b:unsaved'])
    ?? emcDefaultSettings;
  // Migrate pre-load ('unsaved') settings to the first loaded board
  // once, then delete the unsaved entry so it cannot leak to later
  // boards.
  useEffect(() => {
    if (!emcBoardLoaded) return;
    setEmcSettingsByBoard((prev) => {
      const migrated = prev['b:unsaved'] ?? prev.unsaved;
      if (!migrated) return prev;
      // Consume pre-load settings on first board load regardless of
      // whether that board already has settings — never leak them
      // to a later board.
      const { 'b:unsaved': _u, unsaved: _legacy, ...rest } = prev;
      const merged = normalizeEmcSettingsRecord(prev[emcBoardSettingsKey]
        ? rest
        : { ...rest, [emcBoardSettingsKey]: migrated });
      writeAppStorage(APP_STORAGE_KEYS.emcSettings, merged, 1);
      return merged;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emcBoardSettingsKey, emcBoardLoaded]);
  const setEmcSettings = (next: EmcPanelSettings) => {
    setEmcSettingsByBoard((prev) => {
      // Re-insert current board last so pruning keeps it (LRU).
      const legacyKey = state.boardSha256 || state.boardName || 'unsaved';
      const { [emcBoardSettingsKey]: _drop, [legacyKey]: _legacy, ...rest } = prev;
      const merged = normalizeEmcSettingsRecord(
        { ...rest, [emcBoardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.emcSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => showToast(
          'EMC settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  };
  const pdnResult = pdnResultState
    && pdnResultState.geo === state.ipcGeometry
    && pdnResultState.sha === state.boardSha256
    ? pdnResultState.result : null;
  const pdnRunSignature = pdnResult ? pdnResultState!.signature : '';
  // PDN settings: keyed by board SHA only (board names collide and
  // leak into storage); pre-load/name-keyed entries migrate once.
  // Weak fallback IDs (fnv- title+refDes hash) collide across
  // board revisions; key settings on a geometry fingerprint then.
  const pdnGeoFingerprint = useMemo(() => {
    const g = state.ipcGeometry;
    if (!g) return '';
    let h = 2166136261;
    const mix = (n: number) => { h ^= n | 0; h = Math.imul(h, 16777619); };
    mix(g.pads.length); mix(g.components.length); mix(g.holes.length);
    mix(g.traces.length); mix(g.polygons?.length ?? 0);
    const mixStr = (v: string) => {
      for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
    };
    for (const pad of g.pads) {
      mix(Math.round(pad.x * 100)); mix(Math.round(pad.y * 100));
      mix(Math.round((pad.widthMm || 0) * 1000));
      mix(Math.round((pad.heightMm || 0) * 1000));
      mixStr(pad.net ?? ''); mixStr(pad.layerName ?? '');
      mixStr(pad.componentRef ?? ''); mixStr(pad.pin ?? '');
    }
    for (const h of g.holes) {
      mix(Math.round(h.x * 100)); mix(Math.round(h.y * 100));
      mix(Math.round(h.diameterMm * 1000));
      mixStr(h.net ?? ''); mixStr(h.fromLayer ?? ''); mixStr(h.toLayer ?? '');
    }
    for (const c of g.components) {
      mixStr(c.refDes); mixStr(c.part ?? ''); mixStr(c.side ?? '');
      mix(Math.round(c.x * 100)); mix(Math.round(c.y * 100));
    }
    for (const t of g.traces) {
      mix(Math.round(t.x1 * 100)); mix(Math.round(t.y1 * 100));
      mix(Math.round(t.x2 * 100)); mix(Math.round(t.y2 * 100));
      mixStr(t.net ?? ''); mixStr(t.layerName ?? '');
    }
    mix(g.slots?.length ?? 0); mix(g.maskOpenings?.length ?? 0);
    return (h >>> 0).toString(16);
  }, [state.ipcGeometry]);
  const pdnLegacyGeoFingerprint = useMemo(() => {
    const g = state.ipcGeometry;
    if (!g) return '';
    let h = 2166136261;
    const mix = (n: number) => { h ^= n | 0; h = Math.imul(h, 16777619); };
    mix(g.pads.length); mix(g.components.length); mix(g.holes.length);
    for (const pad of g.pads) {
      mix(Math.round(pad.x * 100)); mix(Math.round(pad.y * 100));
      const net = pad.net ?? '';
      for (let i = 0; i < net.length; i++) mix(net.charCodeAt(i));
    }
    return (h >>> 0).toString(16);
  }, [state.ipcGeometry]);
  const pdnBoardSettingsKey = state.boardSha256
    && !state.boardSha256.startsWith('fnv-')
    ? `b:${state.boardSha256}`
    : state.ipcGeometry ? `g:${pdnGeoFingerprint}` : 'b:unsaved';
  const pdnSettings = pdnSettingsByBoard[pdnBoardSettingsKey]
    ?? PDN_DEFAULT_SETTINGS;
  // Staleness derived in App (not via panel effect) so 3D pins
  // never flash stale when returning to the Design Checks tab.
  const pdnCurrentSignature = computePdnSignature({
    boardSha256: state.boardSha256 || null,
    geometry: state.ipcGeometry,
    settings: pdnSettings,
    removedRefDes: emcRemovedRefDes,
  });
  const pdnStale = Boolean(pdnResult)
    && pdnRunSignature !== pdnCurrentSignature;
  useEffect(() => {
    if (!state.boardSha256) return;
    setPdnSettingsByBoard((prev) => {
      const legacyNameKey = state.boardName ? `b:${state.boardName}` : '';
      const legacyGeoKey = pdnLegacyGeoFingerprint
        ? `g:${pdnLegacyGeoFingerprint}` : '';
      const geoKey = pdnGeoFingerprint ? `g:${pdnGeoFingerprint}` : '';
      const sourceKeys = [geoKey, legacyGeoKey, legacyNameKey, 'b:unsaved']
        .filter((k) => k && k !== pdnBoardSettingsKey && prev[k]);
      if (!sourceKeys.length) return prev;
      const sourceKey = sourceKeys[0];
      const rest = { ...prev };
      const migrated = rest[sourceKey];
      for (const k of sourceKeys) delete rest[k];
      delete rest['b:unsaved'];
      delete rest.unsaved;
      const merged = normalizePdnSettingsRecord(prev[pdnBoardSettingsKey]
        ? rest
        : { ...rest, [pdnBoardSettingsKey]: migrated });
      writeAppStorage(APP_STORAGE_KEYS.pdnSettings, merged, 1);
      return merged;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdnBoardSettingsKey, state.boardSha256, state.boardName]);
  const setPdnSettings = (next: PdnPanelSettings) => {
    setPdnSettingsByBoard((prev) => {
      const { [pdnBoardSettingsKey]: _drop, ...rest } = prev;
      const merged = normalizePdnSettingsRecord(
        { ...rest, [pdnBoardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.pdnSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => showToast(
          'PDN settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  };
  const testcovResult = testcovResultState
    && testcovResultState.geo === state.ipcGeometry
    && testcovResultState.sha === state.boardSha256
    ? testcovResultState.result : null;
  const testcovRunSignature = testcovResult
    ? testcovResultState!.signature : '';
  const testcovBoardSettingsKey = pdnBoardSettingsKey;
  const testcovSettings = testcovSettingsByBoard[testcovBoardSettingsKey]
    ?? TESTCOV_DEFAULT_SETTINGS;
  const testcovCurrentSignature = computeTestcovSignature({
    boardSha256: state.boardSha256 || null,
    geometry: state.ipcGeometry,
    settings: testcovSettings,
    removedRefDes: emcRemovedRefDes,
  });
  const testcovStale = Boolean(testcovResult)
    && testcovRunSignature !== testcovCurrentSignature;
  const setTestcovSettings = (next: TestcovPanelSettings) => {
    setTestcovSettingsByBoard((prev) => {
      const { [testcovBoardSettingsKey]: _drop, ...rest } = prev;
      const merged = normalizeTestcovSettingsRecord(
        { ...rest, [testcovBoardSettingsKey]: next });
      const written = writeAppStorage(APP_STORAGE_KEYS.testcovSettings, merged, 1);
      if (!written.ok) {
        queueMicrotask(() => showToast(
          'Test coverage settings could not be saved (storage full/unavailable).'));
      }
      return merged;
    });
  };
  // Migrate pre-load / weak-identity testcov settings to the board
  // key once (mirrors EMC/PDN), consuming the unsaved entry.
  useEffect(() => {
    if (!state.ipcGeometry) return;
    setTestcovSettingsByBoard((prev) => {
      const legacyGeoKey = pdnLegacyGeoFingerprint
        ? `g:${pdnLegacyGeoFingerprint}` : '';
      if (testcovBoardSettingsKey === 'b:unsaved') return prev;
      const geoKey = pdnGeoFingerprint ? `g:${pdnGeoFingerprint}` : '';
      const sourceKeys = [geoKey, legacyGeoKey, 'b:unsaved', 'unsaved']
        .filter((k) => k && k !== testcovBoardSettingsKey && prev[k]);
      if (!sourceKeys.length) return prev;
      const sourceKey = sourceKeys[0];
      const rest = { ...prev };
      const migrated = rest[sourceKey];
      for (const k of sourceKeys) delete rest[k];
      delete rest['b:unsaved'];
      delete rest.unsaved;
      const merged = normalizeTestcovSettingsRecord(
        prev[testcovBoardSettingsKey]
          ? rest
          : { ...rest, [testcovBoardSettingsKey]: migrated });
      writeAppStorage(APP_STORAGE_KEYS.testcovSettings, merged, 1);
      return merged;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testcovBoardSettingsKey, state.ipcGeometry]);
  // EMC result is board-scoped: a swap must not leave pins/panel
  // showing the previous board's findings (sha can be null for
  // samples, so key on geometry identity too).
  const emcBoardKeyRef = useRef<{ sha: string; geo: unknown } | null>(null);
  useEffect(() => {
    const key = { sha: state.boardSha256, geo: state.ipcGeometry };
    const prev = emcBoardKeyRef.current;
    emcBoardKeyRef.current = key;
    if (prev && (prev.sha !== key.sha || prev.geo !== key.geo)) {
      setEmcResult(null);
      setEmcRunSignature('');
      setEmcActiveFinding(null);
      setPdnResultState(null);
      setPdnActiveFinding(null);
      setTestcovResultState(null);
      setTestcovActiveFinding(null);
    }
  }, [state.boardSha256, state.ipcGeometry]);
  // What-if jumpers for EMC: a wire tying a pad to a ground net
  // brings ground to that pad — emit the non-ground endpoint with
  // the ground net name (engine counts it as an estimated stitch).
  const emcJumpers = useMemo(() => {
    if (!virtualJumpers.length || !state.ipcGeometry) return [];
    const pinById = new Map(state.pins.map((pin) => [pin.id, pin]));
    const padByKey = new Map<string, { x: number; y: number }>();
    for (const pad of state.ipcGeometry.pads) {
      if (pad.componentRef && pad.pin) {
        const k = `${pad.componentRef}.${pad.pin}`;
        if (!padByKey.has(k)) padByKey.set(k, { x: pad.x, y: pad.y });
      }
    }
    const out: Array<{ xMm: number; yMm: number; netName: string }> = [];
    for (const j of virtualJumpers) {
      const ends = [j.fromPinId, j.toPinId].map((id) => {
        const pin = pinById.get(id);
        if (!pin?.netName) return null;
        const pad = padByKey.get(`${pin.refDes}.${pin.number}`);
        return pad ? { ...pad, netName: pin.netName } : null;
      });
      const [a, b] = ends;
      if (!a || !b) continue;
      const splitTags = (v: string) => new Set(
        v.split(/[,\s]+/).filter(Boolean).map((n) => n.toLowerCase()));
      const emcTags = {
        ground: splitTags(emcSettings.groundTags),
        power: splitTags(emcSettings.powerTags),
        signal: splitTags(emcSettings.signalTags),
        highSpeed: splitTags(emcSettings.highSpeedTags),
      };
      const aGnd = classifyEmcNet(a.netName, emcTags) === 'ground';
      const bGnd = classifyEmcNet(b.netName, emcTags) === 'ground';
      if (aGnd && !bGnd) out.push({ xMm: b.x, yMm: b.y, netName: a.netName });
      else if (bGnd && !aGnd) out.push({ xMm: a.x, yMm: a.y, netName: b.netName });
    }
    return out;
  }, [virtualJumpers, state.pins, state.ipcGeometry, emcSettings]);
  // Ghost boxes captured BEFORE hiding (bounds of a hidden element
  // are unverified); refreshed whenever a part is newly removed.
  const [depopGhosts, setDepopGhosts] = useState<DepopGhost[]>([]);
  useEffect(() => { setDepopGhosts([]); }, [state.boardSha256]);
  useEffect(() => {
    useViewerStore.getState().clearToolHistory();
  }, [state.boardSha256]);
  const captureDepopGhosts = useCallback((ids: readonly string[]) => {
    setDepopGhosts((prev) => {
      const byId = new Map(prev.map((g) => [g.componentId, g]));
      for (const id of ids) {
        if (byId.has(id)) continue;
        const row = useViewerStore.getState().bomRows.find((r) => r.id === id);
        // Geometry-index fallback: a mod added while sync is ON may
        // already be hidden before its live box resolves.
        const box = resolveLiveBox(id)
          ?? useViewerStore.getState().geometryIndex?.getBox(id) ?? null;
        if (row && box) {
          byId.set(id, {
            componentId: id,
            refDes: row.refDes,
            side: row.side.toUpperCase().includes('BOT') ? 'BOTTOM' : 'TOP',
            box,
          });
        }
      }
      return [...byId.values()];
    });
  }, [resolveLiveBox]);
  // Promote a manually removed part to a remove-component rework mod.
  // Manual removal + undo are untouched; duplicates focus the
  // existing mod instead of creating a second one.
  const promoteDepopToRework = useCallback((componentId: string) => {
    const row = state.bomRows.find((r) => r.id === componentId);
    if (!row) return;
    const box = resolveLiveBox(row.id)
      ?? state.geometryIndex?.getBox(row.id) ?? null;
    const ptMm = box
      ? {
          xMm: Number((box.center[0] * 1000).toFixed(2)),
          yMm: Number((-box.center[2] * 1000).toFixed(2)),
        }
      : { xMm: 0, yMm: 0 };
    const result = promoteToReworkDnp(reworkMods, {
      component: row,
      side: row.side?.toUpperCase().includes('BOT') ? 'BOT' : 'TOP',
      ptMm,
      resolved: Boolean(box),
      bomRows: state.bomRows,
    });
    setActiveReworkModId(result.mod.id);
    setReworkPickTarget(null);
    if (result.created) {
      handleChangeReworkMods(result.mods);
      showToast(
        `Promoted ${row.refDes} to Rework DNP mod ${result.mod.label}; `
        + 'manual what-if removal kept.',
      );
    } else {
      state.setActiveTab('rework');
      viewerRef.current?.focus(row.id);
      showToast(
        `${row.refDes} is already in Rework as ${result.mod.label} — focused it, no duplicate created.`,
      );
    }
  }, [reworkMods, state, resolveLiveBox, handleChangeReworkMods, showToast]);
  const handleToggleReworkDnpSync = useCallback((on: boolean) => {
    if (on) captureDepopGhosts([...reworkDnpIds]);
    setReworkDnpSync({ boardKey: state.boardSha256, on });
    showToast(on
      ? `WHAT-IF: applying ${reworkDnpIds.size} Rework DNP mod(s) visually & to connectivity.`
      : 'Rework DNP sync off — rework-only parts restored; manual removals kept.');
  }, [captureDepopGhosts, reworkDnpIds, state.boardSha256, showToast]);
  // Mods added/edited while sync is ON depopulate immediately; make
  // sure their ghosts exist (geometry-index box backs hidden bodies).
  useEffect(() => {
    if (effectiveRemovedIds.size > 0) {
      captureDepopGhosts([...effectiveRemovedIds]);
    }
  }, [effectiveRemovedIds, captureDepopGhosts]);
  // Stage 4 What-If scenario: session-only active name. Clears on
  // board swap, restore-all, and any manual removal change (the
  // manualKey snapshot no longer matching covers toggle/removeMany/
  // undo from every call site; restore-all also clears explicitly
  // so it clears even when the manual set was already empty).
  const [activeScenario, setActiveScenario] = useState<{
    name: string; note: string; boardKey: string; manualKey: string;
    applyReworkDnp: boolean; applyReworkJumpers: boolean;
  } | null>(null);
  const manualKey = useMemo(
    () => [...depopRemovedIds].sort().join('\n'), [depopRemovedIds],
  );
  useEffect(() => {
    if (!activeScenario) return;
    if (activeScenario.boardKey !== state.boardSha256
      || activeScenario.manualKey !== manualKey
      || activeScenario.applyReworkDnp !== reworkDnpSyncOn
      || activeScenario.applyReworkJumpers !== reworkJumperSyncOn) {
      setActiveScenario(null);
    }
  }, [activeScenario, state.boardSha256, manualKey,
    reworkDnpSyncOn, reworkJumperSyncOn]);
  const activeScenarioLive = activeScenario
    && activeScenario.boardKey === state.boardSha256
    && activeScenario.manualKey === manualKey
    && activeScenario.applyReworkDnp === reworkDnpSyncOn
    && activeScenario.applyReworkJumpers === reworkJumperSyncOn
    ? activeScenario : null;
  const activeScenarioName = activeScenarioLive?.name ?? null;
  const activeScenarioNote = activeScenarioLive?.note ?? null;

  const handleSaveScenario = useCallback((name: string, note: string) => {
    // Redaction gate runs BEFORE building/downloading (fail-closed:
    // no file is emitted while redaction is active).
    const result = attemptScenarioExport({
      redacted: getActiveExportContext().policy.redacted,
      build: () => {
        const refDesById = new Map(state.bomRows.map((r) => [r.id, r.refDes]));
        const scenario = buildWhatIfScenario({
          boardSha256: state.boardSha256,
          // MANUAL removals only — never effective/rework-sync ids.
          removedRefDes: virtualDepop.state.removedIds
            .map((id) => refDesById.get(id))
            .filter((r): r is string => Boolean(r)),
          applyReworkDnp: reworkDnpSyncOn,
          applyReworkJumpers: reworkJumperSyncOn,
          itinerary: verificationItinerary,
          name,
          note,
        });
        return {
          content: serializeWhatIfScenario(scenario),
          filename: `${sanitizeExportStem(state.boardName || 'pcb-board')}-whatif-scenario.json`,
        };
      },
      download: (content, filename) => downloadTextFile(
        content, filename, 'application/json;charset=utf-8',
        { sourceSha256: state.boardSha256 || null },
      ),
    });
    showToast(
      result.ok
        ? `Saved What-If scenario ${result.filename} (manual removals + sync toggles`
          + `${verificationItinerary.stops.length > 0
            ? ` + verification itinerary (${verificationItinerary.stops.length} stops)`
            : ''}; Rework mods not embedded).`
        : result.error,
      result.ok ? undefined : { kind: 'error' },
    );
  }, [state.bomRows, state.boardName, state.boardSha256,
    virtualDepop.state.removedIds, reworkDnpSyncOn, reworkJumperSyncOn,
    verificationItinerary, showToast]);

  const handleLoadScenarioFile = useCallback((file: File) => {
    const boardKeyAtStart = state.boardSha256;
    void (async () => {
      if (file.size > WHATIF_SCENARIO_MAX_BYTES) {
        showToast('Scenario load rejected: file exceeds 256 KiB limit — nothing changed.', { kind: 'error' });
        return;
      }
      let rawText: string;
      try {
        rawText = await file.text();
      } catch {
        showToast('Scenario load failed: file could not be read — nothing changed.', { kind: 'error' });
        return;
      }
      // Board swapped while reading: never apply to the new board.
      if (useViewerStore.getState().boardSha256 !== boardKeyAtStart) {
        showToast('Scenario load cancelled: board changed — nothing changed.');
        return;
      }
      const parsed = parseWhatIfScenario(rawText);
      if (!parsed.ok) {
        showToast(`Scenario load rejected: ${parsed.error} Nothing changed.`, { kind: 'error' });
        return;
      }
      const { scenario } = parsed;
      let confirmMessage: string | null = null;
      const gate = resolveScenarioImportGate({
        redacted: getActiveExportContext().policy.redacted,
        scenario,
        currentBoardSha256: boardKeyAtStart,
        confirm: (message) => {
          confirmMessage = message;
          return false;
        },
      });
      if (confirmMessage !== null) {
        const proceed = await requestConfirm({
          title: 'Confirm scenario import',
          message: confirmMessage,
          confirmLabel: 'Load scenario',
          tone: 'danger',
        });
        if (useViewerStore.getState().boardSha256 !== boardKeyAtStart) {
          showToast('Board changed while confirming scenario load — cancelled.', { kind: 'info' });
          return;
        }
        if (!proceed) {
          showToast('Scenario load cancelled — nothing changed.', { kind: 'info' });
          return;
        }
      } else if (!gate.ok) {
        showToast(gate.error, { kind: 'error' });
        return;
      }
      const resolution = resolveScenarioComponents(scenario, state.bomRows);
      // Ghosts pre-captured (geometry-index fallback) BEFORE replace
      // hides bodies; toggles + replace apply atomically in one batch.
      // Undo restores removals only — toggles are not in the undo stack.
      captureDepopGhosts(resolution.matchedIds);
      if (scenario.applyReworkDnp) captureDepopGhosts([...reworkDnpIds]);
      virtualDepop.controls.replace(resolution.matchedIds);
      setVerificationItinerary(
        scenario.itinerary ?? emptyVerificationItinerary(),
      );
      setReworkDnpSync({ boardKey: boardKeyAtStart, on: scenario.applyReworkDnp });
      setReworkJumperSync({
        boardKey: boardKeyAtStart, on: scenario.applyReworkJumpers,
      });
      setActiveScenario({
        name: scenario.name ?? '(unnamed scenario)',
        note: scenario.note ?? '',
        boardKey: boardKeyAtStart,
        manualKey: [...resolution.matchedIds].sort().join('\n'),
        applyReworkDnp: scenario.applyReworkDnp,
        applyReworkJumpers: scenario.applyReworkJumpers,
      });
      let summary = scenarioLoadedSummary({ scenario, resolution });
      if (scenario.applyReworkDnp && reworkDnpIds.size === 0) {
        summary += ' No Rework DNP mods exist on this board yet — '
          + 'DNP sync has no effect until they do.';
      }
      if (scenario.applyReworkJumpers && jumperResolution.jumpers.length === 0) {
        summary += ' No white-wire jumper mods resolve on this board yet — '
          + 'jumper sync (incl. lifted-lead modeling) has no effect until they do.';
      }
      showToast(summary);
    })();
  }, [state.boardSha256, state.bomRows, captureDepopGhosts, reworkDnpIds,
    jumperResolution.jumpers.length, virtualDepop.controls, showToast]);

  const depopControls = useMemo(() => ({
    ...virtualDepop.controls,
    effectiveRemovedIds,
    effectiveRemovedCount: effectiveRemovedIds.size,
    reworkDnpIds,
    reworkDnpSyncOn,
    onPromoteToRework: promoteDepopToRework,
    scenarioName: activeScenarioName,
    scenarioNote: activeScenarioNote,
    jumperCount: virtualJumpers.length,
    onSaveScenario: handleSaveScenario,
    onLoadScenarioFile: handleLoadScenarioFile,
    onRequestLoadScenario: () => scenarioFileInputRef.current?.click(),
    onRemovalToast: (msg: string, componentId: string) => {
      const boardShaAtRemoval = useViewerStore.getState().boardSha256;
      showToast(msg, {
        action: {
          label: 'Undo',
          onClick: () => {
            if (useViewerStore.getState().boardSha256 !== boardShaAtRemoval) return;
            if (!depopRemovedRef.current.has(componentId)) return;
            virtualDepop.controls.toggle(componentId);
          },
        },
      });
    },
    toggle: (id: string) => {
      if (!depopRemovedIds.has(id)) captureDepopGhosts([id]);
      virtualDepop.controls.toggle(id);
    },
    removeMany: (ids: readonly string[]) => {
      captureDepopGhosts(ids);
      virtualDepop.controls.removeMany(ids);
    },
    replace: (ids: readonly string[]) => {
      captureDepopGhosts(ids);
      virtualDepop.controls.replace(ids);
    },
    restoreAll: () => {
      setActiveScenario(null);
      virtualDepop.controls.restoreAll();
    },
  }), [virtualDepop.controls, depopRemovedIds, captureDepopGhosts,
    effectiveRemovedIds, reworkDnpIds, reworkDnpSyncOn,
    promoteDepopToRework, activeScenarioName, activeScenarioNote,
    virtualJumpers.length, handleSaveScenario, handleLoadScenarioFile,
    showToast]);
  // Single shared hidden scenario file input: Ctrl+K, toolbar
  // overflow, BOM bar and dock popover all trigger this one input
  // (load reachable on a fresh board with zero removals).
  const requestLoadScenario = useCallback(() => {
    scenarioFileInputRef.current?.click();
  }, []);
  // Manual-removal toast with inline Undo: captures removal id +
  // board SHA; stale board or already-restored part = no-op.
  const showRemovalToast = useCallback((msg: string, componentId: string) => {
    const boardShaAtRemoval = useViewerStore.getState().boardSha256;
    showToast(msg, {
      action: {
        label: 'Undo',
        onClick: () => {
          if (useViewerStore.getState().boardSha256 !== boardShaAtRemoval) return;
          if (!depopRemovedRef.current.has(componentId)) return;
          depopControls.toggle(componentId);
        },
      },
    });
  }, [depopControls, showToast]);
  const routeSnapshotExporterRef = useRef<(() => void) | null>(null);
  const [hasRouteSnapshotExporter, setHasRouteSnapshotExporter] = useState(false);
  const registerRouteSnapshotExporter = useCallback(
    (fn: (() => void) | null) => {
      routeSnapshotExporterRef.current = fn;
      setHasRouteSnapshotExporter(Boolean(fn));
    },
    [],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isDialogOpen()) return;
      if (!shouldHandleVirtualDepopUndo(e, e.target as HTMLElement | null)) return;
      if (!virtualDepop.controls.canUndo) return;
      e.preventDefault();
      virtualDepop.controls.undo();
      showToast('Undid virtual depopulate change.');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [virtualDepop.controls, showToast]);
  const visibleDepopGhosts = useMemo(
    () => depopGhosts.filter((g) => effectiveRemovedIds.has(g.componentId)),
    [depopGhosts, effectiveRemovedIds],
  );

  const applyShareStateIfPending = useShareStateRestore({
    pendingShareStateRef,
    polarityOverridesRef,
    setPolarityOverrides,
    handleChangeLighting,
    enableBareBoard,
    highlightNet,
    selectAndFocus,
  });

  const handleBeforeBoardLoad = useCallback(() => {
    cancelPendingWorkersRef.current();
    resetVaultSwapOnBoardChange();
    clearCinematicTimers();
    modelOutcomesRef.current.clear();
    bumpModelDiagnosticsVersion();
    clickPointRef.current = null;
    setMeasureOverlay(null);
  }, [bumpModelDiagnosticsVersion, clearCinematicTimers, resetVaultSwapOnBoardChange]);

  const {
    loadTimings,
    drillPadsRewritten,
    drillNonPlated,
    loadIpcFile,
    loadSampleBoard,
    retryLastImport,
    dismissImportError,
    reloadWithStackupMode,
    handleBoardLoad,
  } = useBoardLoader({
    viewerRef,
    pendingXmlRef,
    pendingShareStateRef,
    modelResolutionMsRef,
    isFileProtocol,
    onBeforeBoardLoad: handleBeforeBoardLoad,
    onSceneRestored: (highlights) => {
      clearHighlightDisposers();
      reapplyHighlightsForGpuRestore(highlights);
      notifyViewerSceneRestored();
    },
    applyShareStateIfPending,
    showToast,
  });

  const importReport = useMemo(() => {
    if (!hasBoard) return null;
    return buildImportReport({
      boardName: state.boardName || null,
      fileName: state.rawXmlName,
      conversionDiagnostics: state.conversionDiagnostics,
      stackupSanitization: state.stackupSanitization,
      tolerance: state.importTolerance,
      conformanceReport: state.importConformanceReport,
      compatibility: state.importCompatibility,
      drillPadsRewritten: state.importDrillPadsRewritten,
      drillNonPlated: state.importDrillNonPlated,
      diagnosticsUnavailable: !state.rawXmlText && !state.conversionDiagnostics,
    });
  }, [
    hasBoard,
    state.boardName,
    state.rawXmlName,
    state.conversionDiagnostics,
    state.stackupSanitization,
    state.importTolerance,
    state.importConformanceReport,
    state.importCompatibility,
    state.importDrillPadsRewritten,
    state.importDrillNonPlated,
    state.rawXmlText,
    state.conversionDiagnostics,
  ]);

  const scrubImportBannerText = useCallback(
    (text: string): string => {
      if (!state.redactionEnabled) return text;
      let out = text;
      for (const raw of [state.lastImportFileName, state.boardName, state.rawXmlName]) {
        if (raw && raw.length >= 2) out = out.split(raw).join('REDACTED');
      }
      // Quoted tokens in classified messages are usually file/board names.
      out = out.replace(/"[^"]{2,}"/g, '"REDACTED"');
      return out;
    },
    [state.redactionEnabled, state.lastImportFileName, state.boardName, state.rawXmlName],
  );

  const handleOpenOrDropFile = useCallback(async (file: File) => {
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const [{ isBoardSnapshotZip }, rawBuf] = await Promise.all([
          import('./plugins/models/boardSnapshotBundle'),
          file.arrayBuffer(),
        ]);
        const bytes = new Uint8Array(rawBuf);
        if (isBoardSnapshotZip(bytes)) {
          await userAccessories.handleOpenBoardSnapshotZip(file);
          return;
        }
      } catch {
        // Fall through to standard error toast below
      }
      showToast(`"${file.name}" is not a recognized Board Snapshot (.zip) bundle.`);
      return;
    }
    await loadIpcFile(file);
  }, [loadIpcFile, showToast, userAccessories]);

  const handleBoardUnload = useCallback(() => {
    clearHighlightDisposers();
    if (isRecoveringGpuRef.current) return;
    resetDiffHighlightsRef();
    modelOutcomesRef.current.clear();
    setModelDiagnosticsVersion((v) => v + 1);
    clearSwapTimers();
    clearCinematicTimers();
  }, [clearCinematicTimers, clearHighlightDisposers, clearSwapTimers, isRecoveringGpuRef, resetDiffHighlightsRef]);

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
        clickPointRef.current = null;
        setMeasureOverlay(null);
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
  const clickDownRef = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!measureMode) {
      clickPointRef.current = null;
      setMeasureOverlay(null);
    }
  }, [measureMode]);
  useEffect(() => {
    const raycastBoardPlaneMm = (clientX: number, clientY: number): [number, number] | null => {
      const viewer = viewerRef.current;
      if (!viewer?.loaded) return null;
      const rect = (viewer as unknown as HTMLElement).getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      const pose = viewer.getCameraState();
      if (!pose) return null;
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      const fov = VIEWER_CAMERA_FOV_DEG * Math.PI / 180;
      const aspect = rect.width / rect.height;
      const fwd = [pose.target[0] - pose.position[0], pose.target[1] - pose.position[1], pose.target[2] - pose.position[2]];
      const fl = Math.hypot(...fwd) || 1;
      const f = fwd.map((v) => v / fl);
      const up0: [number, number, number] = Math.abs(f[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0];
      const right = [f[1] * up0[2] - f[2] * up0[1], f[2] * up0[0] - f[0] * up0[2], f[0] * up0[1] - f[1] * up0[0]];
      const rl = Math.hypot(...right) || 1;
      const r = right.map((v) => v / rl);
      const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const t = Math.tan(fov / 2);
      const dir = [0, 1, 2].map((i) => f[i] + r[i] * ndcX * t * aspect + up[i] * ndcY * t);
      if (Math.abs(dir[1]) < 1e-6) return null;
      const s2 = -pose.position[1] / dir[1];
      if (s2 <= 0) return null;
      return [(pose.position[0] + dir[0] * s2) * 1000, -(pose.position[2] + dir[2] * s2) * 1000];
    };
    const onDown = (e: PointerEvent) => {
      handledMeasureSelectRef.current = false;
      clickDownRef.current = { x: e.clientX, y: e.clientY };
    };
    const onWheel = () => { setMeasureOverlay(null); };
    const onMove = (e: PointerEvent) => {
      const store = useViewerStore.getState();
      if (!store.measureMode) return;
      const prev = clickPointRef.current;
      if (!prev) return;
      const pt = raycastBoardPlaneMm(e.clientX, e.clientY);
      if (!pt) return;
      const dist = Math.hypot(pt[0] - prev.x, pt[1] - prev.y);
      setMeasureOverlay((prevOv) =>
        prevOv
          ? {
              ...prevOv,
              bx: e.clientX,
              by: e.clientY,
              preview: true,
              label: `${dist.toFixed(3)} mm (${(dist / 0.0254).toFixed(1)} mil)`,
            }
          : null,
      );
    };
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
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('button, input, select, textarea, a, aside, header, [data-camera-nav-ignore]')) return;
      const pt = raycastBoardPlaneMm(e.clientX, e.clientY);
      if (!pt) return;
      const [px, py] = pt;
      const prev = clickPointRef.current;
      if (!prev) {
        clickPointRef.current = { x: px, y: py };
        setMeasureOverlay({ ax: e.clientX, ay: e.clientY, preview: true });
        showToast(`Point A (${px.toFixed(2)}, ${py.toFixed(2)}) mm — click second point.`);
      } else {
        const dist = Math.hypot(px - prev.x, py - prev.y);
        clickPointRef.current = null;
        setMeasureOverlay((prevOv) => prevOv ? { ...prevOv, bx: e.clientX, by: e.clientY, preview: false, label: `${dist.toFixed(3)} mm (${(dist / 0.0254).toFixed(1)} mil)` } : null);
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
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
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

  const handleFlipPolarity = useCallback((comp: ContextComponent, scope: 'component' | 'package' = 'package') => {
    const usePackageScope = scope === 'package' && Boolean(comp.packageName);
    const key = usePackageScope ? `pkg:${comp.packageName}` : `cmp:${comp.refDes}`;
    const next = togglePolarityOverride(polarityOverridesRef.current, key);
    polarityOverridesRef.current = next;
    setPolarityOverrides(next);
    savePolarityOverrides(next);
    const affectedIds = usePackageScope
      ? useViewerStore.getState().bomRows
          .filter((r) => r.packageName === comp.packageName)
          .map((r) => r.id)
      : [comp.id];
    const viewer = viewerRef.current;
    if (viewer?.loaded && affectedIds.length > 0) {
      void viewer.refreshComponentModels(affectedIds).then(() => {
        if (bareBoard && viewer.loaded) {
          reapplyBareBoard(viewer);
        }
        // Model refresh must not resurrect virtually removed bodies.
        virtualDepop.reapply();
      });
    }
    const targetLabel = usePackageScope ? comp.packageName : comp.refDes;
    showToast(
      next[key]
        ? `Flipped polarity / pin 1 for ${targetLabel} (${affectedIds.length} component${affectedIds.length === 1 ? '' : 's'}).`
        : `Restored polarity / pin 1 for ${targetLabel}.`,
    );
  }, [bareBoard, reapplyBareBoard, showToast, virtualDepop]);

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
    resetLighting();
    viewerRef.current?.setExplode(0, false);
    showToast('Reset material finish, lighting & layer explode.');
  }, [resetLighting, showToast]);

  const handleUpdateAssemblyPlaced = useCallback((next: AssemblyPlacedMap) => {
    const sha = useViewerStore.getState().boardSha256;
    useViewerStore.getState().setAssemblyPlaced(next);
    if (sha && !saveAssemblyState(sha, next)) {
      showToast('Could not save assembly progress — browser storage quota may be full.');
    }
  }, [showToast]);

  // Assembly Guide pulsing highlight effect
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    if (!assemblySlice.assemblyMode || !assemblySlice.assemblyActiveGroupKey) {
      viewer.setPulseHighlight(null);
      return;
    }
    const groups = buildAssemblyGroups(state.bomRows, state.pins);
    const active = groups.find((g) => g.key === assemblySlice.assemblyActiveGroupKey);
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
  }, [assemblySlice.assemblyActiveGroupKey, assemblySlice.assemblyMode, state.bomRows, state.pins]);

  const { handleExport, handleShareView } = useExportActions({
    viewerRef,
    themeMode,
    bareBoard,
    lightingPreset: lighting.preset,
    polarityOverridesRef,
    enableBareBoard,
    disableBareBoard,
    showToast,
    removedComponentIds: effectiveRemovedIds,
    effectiveBomRows: userAccessories.effectiveBomRows,
    jumperCount: virtualJumpers.length,
    scenarioName: activeScenarioName,
  });

  const handleCopyCoords = useCallback(
    (coords: FormattedElementCoords, id: string) => {
      void copyToClipboard(coords.xyText).then((res) => {
        // Policy blocks surface their (token-free) reason and must not echo
        // the element id/coords; clipboard failure keeps the coords fallback.
        showToast(
          res.ok
            ? `Copied ${id}: ${coords.xyText} mm`
            : res.reason === 'policy'
              ? copyResultToast(res, '')
              : `Coords ${id}: ${coords.xyText} mm`,
        );
      });
    },
    [showToast],
  );

  const dispatchSuperCommand = useSuperCommandDispatcher({
    viewerRef,
    applyLayerPreset,
    clearAllHighlights: clearAllHighlightsAndPeek,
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
  });

  const handleLocalModelFiles = useCallback(
    async (files: FileList) => {
      if (Array.from(files).some((f) => /\.(step|stp)$/i.test(f.name))) {
        stepLoaderRef.current?.prewarm();
      }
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

  const handleUpdateAnnotations = useCallback((next: ReviewAnnotation[]) => {
    const sha = useViewerStore.getState().boardSha256;
    useViewerStore.getState().setAnnotations(next);
    if (sha && !saveAnnotationsToStorage(sha, next)) {
      showToast('Could not save annotations — browser storage quota may be full. Export to back up.');
    }
  }, [showToast]);

  // Mode chips above the dock. Clear visuals (below) clears these
  // viewport modes/highlights/selection only — NEVER manual
  // virtual removals; the What-If chip has no ✕ for that reason.
  const modeChips = useMemo(() => buildModeChips({
    xray: state.xray,
    bareBoard,
    measureMode: measureMode,
    peekLayer: planePeek.activeKey
      ? planePeek.activeKey.split('|')[0] || 'plane'
      : null,
    removedCount: effectiveRemovedIds.size,
    dnpSyncOn: reworkDnpSyncOn,
    dnpCount: reworkDnpIds.size,
    jumperSyncOn: reworkJumperSyncOn,
    jumperCount: virtualJumpers.length,
  }), [state.xray, bareBoard, measureMode, planePeek.activeKey,
    effectiveRemovedIds.size, reworkDnpSyncOn, reworkDnpIds.size,
    reworkJumperSyncOn, virtualJumpers.length]);
  const handleModeChipDismiss = useCallback((id: ModeChipId) => {
    const st = useViewerStore.getState();
    if (id === 'xray') st.setXray(false);
    else if (id === 'bare') handleToggleBareBoard();
    else if (id === 'measure') st.setMeasureMode(false);
    else if (id === 'peek') clearPlanePeek();
    else if (id === 'dnp-sync') handleToggleReworkDnpSync(false);
    else if (id === 'jumper-sync') handleToggleReworkJumperSync(false);
    // 'whatif' is not dismissible by design.
  }, [handleToggleBareBoard, clearPlanePeek,
    handleToggleReworkDnpSync, handleToggleReworkJumperSync]);

  const dnpCandidates = useMemo(
    () => state.bomRows.filter(
      (r) => !isPopulatedValue(r.populate) && !effectiveRemovedIds.has(r.id),
    ),
    [state.bomRows, effectiveRemovedIds],
  );
  const whatIfEntries = useMemo(() => buildWhatIfCommandEntries(
    {
      canUndoRemoval: virtualDepop.controls.canUndo,
      manualRemovedCount: depopRemovedIds.size,
      dnpCandidateCount: dnpCandidates.length,
      dnpSyncOn: reworkDnpSyncOn,
      jumperSyncOn: reworkJumperSyncOn,
      peekActive: planePeek.activeKey !== null,
      hasRoute: Boolean(routeOverlay),
    },
    {
      undoRemoval: () => {
        virtualDepop.controls.undo();
        showToast('Undid virtual depopulate change.');
      },
      restoreAllRemoved: () => {
        depopControls.restoreAll();
        showToast(reworkDnpSyncOn && reworkDnpIds.size > 0
          ? 'Restored all manual removals — Rework DNP parts stay removed while sync is on.'
          : 'Restored all virtually removed parts.');
      },
      hideAllDnp: () => {
        const boardShaAtHide = useViewerStore.getState().boardSha256;
        depopControls.removeMany(dnpCandidates.map((r) => r.id));
        showToast(
          `WHAT-IF: virtually removed ${dnpCandidates.length} DNP part(s); bare pads remain.`,
          {
            action: {
              label: 'Undo',
              onClick: () => {
                if (useViewerStore.getState().boardSha256 !== boardShaAtHide) return;
                virtualDepop.controls.undo();
              },
            },
          },
        );
      },
      // Fail-closed redaction gate lives in handleSaveScenario.
      saveScenario: () => handleSaveScenario(
        activeScenarioName ?? '', activeScenarioNote ?? '',
      ),
      loadScenario: requestLoadScenario,
      toggleDnpSync: () => handleToggleReworkDnpSync(!reworkDnpSyncOn),
      toggleJumperSync: () => handleToggleReworkJumperSync(!reworkJumperSyncOn),
      clearPlanePeek,
      exportRouteSnapshot: () => {
        if (routeSnapshotExporterRef.current) {
          routeSnapshotExporterRef.current();
        } else {
          showToast(
            'No active route to snapshot — open Connectivity and run a route first.',
            { kind: 'warn' },
          );
        }
      },
      toast: showToast,
    },
  ), [virtualDepop.controls, depopRemovedIds.size, dnpCandidates,
    reworkDnpSyncOn, reworkJumperSyncOn, planePeek.activeKey,
    routeOverlay, depopControls, reworkDnpIds.size, handleSaveScenario,
    activeScenarioName, activeScenarioNote, requestLoadScenario,
    handleToggleReworkDnpSync, handleToggleReworkJumperSync,
    clearPlanePeek, showToast]);

  const accessoryCommandEntries = useMemo(() => buildAccessoryCommandEntries({
    accessories: userAccessories.accessories,
    undoDepth: userAccessories.undoDepth,
    onExportSnapshot: () => { void userAccessories.handleExportBoardSnapshot(); },
    onOpenSnapshot: () => snapshotFileInputRef.current?.click(),
    onUndoAccessories: () => userAccessories.handleUndoAccessories(),
    onJumpToAccessory: (id) => {
      state.setActiveTab('models');
      userAccessories.focusAccessory(id);
    },
  }), [state, userAccessories]);

  const combinedPaletteEntries = useMemo(
    () => [
      {
        id: 'action-workflow-home',
        kind: 'action' as const,
        title: 'Workflow Home',
        subtitle: 'Task launcher: verify, trace, checks, fit, export',
        badge: 'Home',
        searchText: 'workflow home tasks launcher recent favorites continue',
        execute: () => useViewerStore.getState().setWorkflowHomeOpen(true),
      },
      ...whatIfEntries,
      ...accessoryCommandEntries,
    ],
    [whatIfEntries, accessoryCommandEntries],
  );


  /** One navigation path for every registry entry (All Tools, Home
   *  grid, Ctrl+K): parent tab + sub-tab + section scroll, with
   *  recent-use recording. Section panels are lazy, so scroll
   *  retries briefly until the anchor mounts. */
  const navigateToolEntry = useCallback((entry: ToolEntry) => {
    recordToolEntryUse(entry.id);
    if (entry.parentTab === 'connectivity' && entry.subTab) {
      setConnectivitySubTab(entry.subTab);
    }
    if (entry.parentTab === 'rework' && entry.subTab) {
      setReworkSubTab(entry.subTab);
    }
    useViewerStore.getState().setActiveTab(entry.parentTab);
    if (entry.id === 'polarity-audit') {
      const viewer = viewerRef.current;
      const rows = useViewerStore.getState().bomRows;
      const polarizedIds = rows
        .filter((row) => {
          const spec = packageSpecById.get(row.id);
          return Boolean(spec && (spec.polarized || spec.pinOne || spec.polarityFlipped));
        })
        .map((row) => row.id);
      const overrideCount = Object.keys(polarityOverridesRef.current)
        .filter((k) => polarityOverridesRef.current[k]).length;
      if (viewer?.loaded && polarizedIds.length > 0) {
        viewer.highlight({ ids: polarizedIds }, { color: '#f59e0b' });
        viewer.setPulseHighlight(polarizedIds.slice(0, 64), '#f59e0b');
      }
      showToast(
        `Polarity audit: ${polarizedIds.length} marked component${polarizedIds.length === 1 ? '' : 's'}, ${overrideCount} user override${overrideCount === 1 ? '' : 's'}.`,
      );
    }
    if (entry.sectionId && typeof document !== 'undefined') {
      const sectionId = entry.sectionId;
      let attempts = 0;
      const scroll = () => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ block: 'start', behavior: 'smooth' });
          return;
        }
        attempts += 1;
        if (attempts < 20) window.setTimeout(scroll, 100);
      };
      window.setTimeout(scroll, 50);
    }
  }, [packageSpecById, showToast]);

  // Unified Ctrl+K commands index: built inside ConnectedGlobalOverlays
  // (lazily while open, layers subscribed there so labels stay live).
  const paletteOptions = {
    viewerRef,
    bomRows: state.bomRows,
    nets: state.nets,
    pins: state.pins,
    packageSpecById,
    polarityOverridesRef,
    clearAllHighlights: clearAllHighlightsAndPeek,
    focusElement,
    handleChangeLighting,
    handleRunDrc,
    handleShareView,
    handleToggleBareBoard,
    highlightNet,
    selectAndFocus,
    toggleLayer,
    showToast,
    whatIfEntries: combinedPaletteEntries,
    onNavigateToolEntry: navigateToolEntry,
  };

  const handleToggleAppearance = useCallback(() => {
    const s = useViewerStore.getState();
    const next = !s.appearanceOpen;
    if (next) s.setSectionOpen(false);
    s.setAppearanceOpen(next);
  }, []);

  const handleToggleSection = useCallback(() => {
    const s = useViewerStore.getState();
    const next = !s.sectionOpen;
    if (next) s.setAppearanceOpen(false);
    s.setSectionOpen(next);
  }, []);

  const handleSelectWorkspace = useCallback((index: number) => {
    const ws = workspaceForDigit(index + 1) ?? WORKSPACES[index];
    if (!ws) return;
    const st = useViewerStore.getState();
    st.setActiveTab(resolveWorkspaceTab(st.lastTabByWorkspace, ws));
  }, []);

  const handleExportStandalone = useCallback(() => {
    const s = useViewerStore.getState();
    const glb = s.glbBytes;
    if (!glb) { showToast('Load a board first.'); return; }
    const stem = safeFileStem(s.boardName);
    const edits = {
      kind: 'pcb3d-user-edits',
      version: 1,
      boardName: s.boardName,
      boardSha256: s.boardSha256,
      vaultBundle: JSON.parse(serializeVaultBundle(vaultSnapshotRef.current)),
      annotations: s.annotations,
    };
    downloadTextFile(JSON.stringify(edits, null, 2), `${stem}-pcb3d-user-edits.json`, 'application/json');
    const glbBytes = new Uint8Array(glb);
    downloadBlobFile(new Blob([glb], { type: 'model/gltf-binary' }), `${stem}.glb`, { format: 'glb', rawBytes: glbBytes });
    showToast('Exported offline GLB + user-edits JSON (zero external CDN dependencies).');
  }, [showToast]);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const closeFeatures = useCallback(() => setFeaturesOpen(false), []);
  const clearSelection = useCallback(() => selectAndFocus(null), [selectAndFocus]);

  useBoardKeyboardShortcuts({
    viewerRef,
    contextMenuOpen: Boolean(contextMenu),
    featuresOpen,
    onCloseContextMenu: closeContextMenu,
    onCloseFeatures: closeFeatures,
    onClearSelection: clearSelection,
    onToggleBareBoard: handleToggleBareBoard,
    onSelectWorkspace: handleSelectWorkspace,
  });

  const computeSelectedSectionTarget = useCallback((sel: ElementInfo | null) => {
    if (!sel || !state.geometryIndex) return null;
    const compId = typeof sel.properties?.component === 'string' ? sel.properties.component : null;
    const box = state.geometryIndex.getBox(sel.id) ?? (compId ? state.geometryIndex.getBox(compId) : null);
    if (!box) return null;
    return {
      label: sel.id,
      worldCenter: box.center as [number, number, number],
    };
  }, [state.geometryIndex]);

  // Note: Rework wire Start/End/Waypoint placement is intentionally restricted to the
  // right-click context menu (or explicit "Use Sel" / pin picker controls) so normal
  // left-clicking on the 3D board never accidentally overwrites wire anchors.

  const computeActiveDrcSectionTarget = useCallback((v: ReturnType<typeof useViewerStore.getState>['drcActiveViolation']) => {
    if (!v || v.xMm === undefined || v.yMm === undefined) return null;
    const bounds = viewerRef.current?.loaded ? viewerRef.current.getBoardBounds() : null;
    const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
    return {
      label: `DRC ${v.rule} (${v.xMm.toFixed(1)}, ${v.yMm.toFixed(1)} mm)`,
      worldCenter: [v.xMm / 1000, yCenter, -v.yMm / 1000] as [number, number, number],
    };
  }, []);

  const computeSelectedTracePower = useCallback((selId: string | null) => {
    if (!selId) return null;
    const row = state.bomRows.find((r) => r.id === selId);
    if (!row) return null;
    const pins = state.pins.filter((pin) => pin.componentId === row.id || pin.refDes === row.refDes);
    return pickTracePowerTarget(row.refDes, pins);
  }, [state.bomRows, state.pins]);

  const tutorialActions = useMemo<TutorialActionHandlers>(() => ({
    hasBoard,
    onLoadSample: (sampleId) => {
      const sample = BUNDLED_SAMPLES.find((s) => s.id === sampleId);
      if (sample) void loadSampleBoard(sample);
    },
    onOpenTab: (tab) => {
      const store = useViewerStore.getState();
      store.setActiveTab(tab);
      store.setSidebarOpen(true);
    },
    onSetView: (preset) => {
      if (viewerRef.current?.loaded) viewerRef.current.setView(preset);
    },
    onToggleXray: (on) => {
      const store = useViewerStore.getState();
      store.setXray(on ?? !store.xray);
    },
    onToggleBareBoard: handleToggleBareBoard,
    onOpenAppearance: () => {
      const store = useViewerStore.getState();
      store.setSectionOpen(false);
      store.setAppearanceOpen(true);
    },
    onOpenSection: () => {
      const store = useViewerStore.getState();
      store.setAppearanceOpen(false);
      store.setSectionOpen(true);
    },
    onOpenCommandPalette: () => useViewerStore.getState().setCommandPaletteOpen(true),
    onOpenWarnings: () => useViewerStore.getState().setWarningsPanelOpen(true),
    onOpenAbout: () => useViewerStore.getState().setAboutOpen(true),
    onStartTour: handleStartCinematicTour,
    onRunCommand: (command) => {
      void import('./plugins/search/commandParser').then(({ parseSuperCommand }) => {
        const parsed = parseSuperCommand(command);
        if (!parsed) {
          showToast(`Command not recognized: ${command}`);
          return;
        }
        dispatchSuperCommand(parsed);
      });
    },
    onToast: showToast,
  }), [dispatchSuperCommand, handleStartCinematicTour, handleToggleBareBoard, hasBoard, loadSampleBoard, showToast]);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDialogOpen()) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (isDialogOpen()) return; // modal dialog: drop must not load a board behind it
        const file = e.dataTransfer?.files?.[0];
        if (file) void handleOpenOrDropFile(file);
      }}
    >
      <ConnectedTopToolbar
        boardName={state.boardName}
        sampleId={state.sampleId}
        loading={state.loading}
        hasBoard={hasBoard}
        themeMode={themeMode}
        featuresOpen={featuresOpen}
        onPickFile={(f) => void handleOpenOrDropFile(f)}
        onSelectSample={(s) => void loadSampleBoard(s)}
        onExport={handleExport}
        onExportStandalone={handleExportStandalone}
        onSaveSnapshot={() => void userAccessories.handleExportBoardSnapshot()}
        snapshotSource={state.snapshotSource}
        onShareView={() => void handleShareView()}
        onOpenCommandPalette={() => state.setCommandPaletteOpen(true)}
        onOpenAllTools={() => state.setAllToolsOpen(true)}
        onToggleTheme={() => setThemeMode(togglePcbTheme())}
        onOpenAbout={() => state.setAboutOpen(true)}
        onOpenBoardSummary={() => state.setActiveTab('stats')}
        onStartCinematicTour={handleStartCinematicTour}
        onToggleFeatures={() => setFeaturesOpen((v) => !v)}
        warningUniqueCount={state.conversionDiagnostics?.uniqueWarningCount ?? state.conversion?.warnings.length ?? 0}
        warningTotalOccurrences={
          state.conversionDiagnostics?.totalOccurrences ??
          state.conversion?.warnings.reduce((sum, warning) => sum + warning.occurrences, 0) ??
          0
        }
        exceptionCount={state.conversionDiagnostics?.exceptionCount ?? (state.lastException ? 1 : 0)}
        onOpenWarnings={() => state.setWarningsPanelOpen(true)}
        importQualityChip={importReport ? { label: importReport.summaryChipText, confidence: importReport.confidence } : null}
        onOpenImportReport={() => useViewerStore.getState().setActiveTab('conformance')}
        redactionEnabled={state.redactionEnabled}
        redactionClassification={state.redactionClassification}
        onSetRedactionPolicy={state.setRedactionPolicy}
        routeNetNames={crossProbeRouteNetNames}
        bomRows={state.bomRows}
        onOpenCrossProbe={handleOpenInEcadCrossProbe}
        onLoadWhatIfScenario={requestLoadScenario}
        toastHistory={toastHistory}
        onToastHistoryOpen={() => setToastHistory((prev) => markToastHistoryRead(prev))}
        onClearToastHistory={() => setToastHistory([])}
        onCopyToastHistory={(msg) => {
          void copyToClipboard(msg).then((res) => {
            showToast(copyResultToast(res, 'Notification copied.'));
          });
        }}
      />
      {/* Single shared What-If scenario file input (Ctrl+K, toolbar
          overflow, BOM bar, dock popover). Value reset after load
          so re-selecting the same file fires again. */}
      <input
        ref={scenarioFileInputRef}
        id="whatIfScenarioFileInput"
        type="file"
        accept=".json,application/json"
        aria-label="Load What-If scenario JSON file"
        data-testid="whatif-scenario-file-input"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) handleLoadScenarioFile(file);
        }}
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
              key={viewerGeneration}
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
              <StoreShallowSlice selector={(s) => ({
                  drcReport: s.drcReport,
                  drcActiveViolation: s.drcActiveViolation,
                  annotations: s.annotations,
                  showAnnotationWidgets: s.showAnnotationWidgets,
                  measureStartId: s.measureStartId,
                  measureEndId: s.measureEndId,
                  activeMeasurement: s.activeMeasurement,
                  measureUnit: s.measureUnit,
                })}>
                {({ drcReport, drcActiveViolation, annotations, showAnnotationWidgets, measureStartId, measureEndId, activeMeasurement, measureUnit }) => (
              <ViewportOverlays
                annotations={annotations}
                showAnnotationWidgets={showAnnotationWidgets}
                onFocusAnnotation={(id) => selectAndFocus(id, true)}
                onToggleAnnotationStatus={(id) =>
                  handleUpdateAnnotations(
                    annotations.map((a) =>
                      a.id === id ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved' } : a,
                    ),
                  )
                }
                onDeleteAnnotation={(id) => handleUpdateAnnotations(annotations.filter((a) => a.id !== id))}
                measureStartId={measureStartId}
                measureEndId={measureEndId}
                activeMeasurement={activeMeasurement}
                measureUnit={measureUnit}
                drcViolations={drcReport?.violations ?? []}
                showDrcPins={!drcPinsHidden && Boolean(drcReport && drcReport.violations.length > 0) && (state.activeTab === 'drc' || drcActiveViolation !== null)}
                activeDrcViolationId={drcActiveViolation?.id ?? null}
                onSelectDrcViolation={handleSelectDrcViolation}
                planeCrossings={planeCrossings}
                showCrossingPins={showCrossingPins && state.activeTab === 'signals'}
                activeCrossingKey={activeCrossingKey}
                onSelectCrossing={(c, key) => {
                  setActiveCrossingKey(key);
                  highlightNet(c.netId, c.netName, '#f59e0b');
                  const viewer = viewerRef.current;
                  if (viewer?.loaded) {
                    const bounds = viewer.getBoardBounds();
                    const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                    const tx = c.xMm / 1000;
                    const tz = -c.yMm / 1000;
                    viewer.setCameraState(
                      { target: [tx, yCenter, tz], position: [tx, yCenter + 0.02, tz + 0.014] },
                      true,
                    );
                  }
                  showToast(`Focused ${c.netName} crossing void on ${c.refPlaneLayer} (${c.xMm.toFixed(2)}, ${c.yMm.toFixed(2)} mm)`);
                }}
                emcFindings={emcResult?.findings ?? []}
                showEmcPins={state.activeTab === 'drc' && Boolean(emcResult)}
                activeEmcFindingId={emcActiveFinding?.id ?? null}
                emcRedactionEnabled={state.redactionEnabled}
                onSelectEmcFinding={(f) => setEmcActiveFinding(f)}
                pdnFindings={pdnResult?.findings ?? []}
                showPdnPins={state.activeTab === 'drc' && Boolean(pdnResult) && !pdnStale}
                activePdnFindingId={pdnActiveFinding?.id ?? null}
                onSelectPdnFinding={(f) => setPdnActiveFinding(f)}
                pdnResetKey={pdnRunSignature}
                testcovFindings={testcovResult?.findings ?? []}
                showTestcovPins={state.activeTab === 'drc' && Boolean(testcovResult) && !testcovStale}
                activeTestcovFindingId={testcovActiveFinding?.id ?? null}
                onSelectTestcovFinding={(f) => setTestcovActiveFinding(f)}
                testcovResetKey={testcovRunSignature}
                redactionEnabled={state.redactionEnabled}
                reworkMods={reworkMods}
                showReworkPins={state.activeTab === 'rework'}
                activeReworkModId={activeReworkModId}
                onSelectReworkMod={(id) => {
                  setActiveReworkModId(id);
                  state.setActiveTab('rework');
                }}
              />
                )}
              </StoreShallowSlice>
            </BoardViewer>
          )}

          {featuresOpen && hasBoard && (
            <ErrorBoundary label="Features panel" variant="panel" resetKey={`${featuresOpen}-${state.session.id}`}>
              <Suspense fallback={<PanelFallback label="Loading features…" />}>
                <FeaturesPanel
                  getViewer={() => viewerRef.current}
                  bomRows={state.bomRows}
                  onSignalsPreset={() => { state.setXray(true); applyLayerPreset('signals'); }}
                  onOpacity={(v) => handleChangeAppearance({ solderMaskOpacity: v })}
                  onExportStandalone={() => showToast('Use ⤓ Standalone (top right) — exports embedded-GLB HTML or GLB + edits for large boards.')}
                  onToast={showToast}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {contextMenu && (
            <Suspense fallback={null}>
              <ComponentContextMenu
                key={state.session.id}
                x={contextMenu.x}
                y={contextMenu.y}
                component={contextMenu.component}
                vaultModels={vaultSnapshot.models}
                mappings={vaultSnapshot.mappings.filter((m) =>
                  (m.scope === 'component' && m.match === contextMenu.component.refDes) ||
                  (m.scope === 'part' && m.match === contextMenu.component.partNumber) ||
                  (m.scope === 'package' && m.match === contextMenu.component.packageName))}
                onClose={() => setContextMenu(null)}
                isVirtuallyRemoved={depopRemovedIds.has(contextMenu.component.id)}
                reworkSyncOnly={isReworkSyncOnlyRemoved(
                  contextMenu.component.id, depopRemovedIds, effectiveRemovedIds,
                )}
                onToggleVirtualDepop={() => {
                  const comp = contextMenu.component;
                  const wasRemoved = depopRemovedIds.has(comp.id);
                  depopControls.toggle(comp.id);
                  if (wasRemoved) {
                    showToast(`${comp.refDes} restored.`);
                  } else {
                    showRemovalToast(
                      `${comp.refDes} virtually removed (what-if); bare pads remain visible.`,
                      comp.id,
                    );
                  }
                }}
                onFocus={() => viewerRef.current?.focus(contextMenu.component.id)}
                onAddAccessory={() => {
                  const comp = contextMenu.component;
                  const row = state.bomRows.find((r) => r.id === comp.id);
                  const side = row?.side?.toUpperCase().includes('BOT') ? 'BOTTOM' : 'TOP';
                  // Pre-fill a one-shot pending anchor: the next uploaded or
                  // vault-selected model lands anchored to this component
                  // (consumed after use, cancellable in Models, cleared on
                  // board swap).
                  userAccessories.setPendingAccessoryAnchor(comp.refDes, side);
                  selectAndFocus(comp.id, false);
                  state.setActiveTab('models');
                  showToast(`Next accessory will anchor to ${comp.refDes} (${side}) — upload or select a 3D model in Models, or cancel the anchor there.`);
                }}
                componentPolarityFlipped={Boolean(polarityOverrides[`cmp:${contextMenu.component.refDes}`])}
                packagePolarityFlipped={Boolean(
                  contextMenu.component.packageName &&
                  polarityOverrides[`pkg:${contextMenu.component.packageName}`],
                )}
                onFlipPolarity={(scope) => handleFlipPolarity(contextMenu.component, scope)}
                pickedTarget={contextMenu.pickedTarget}
                componentPins={state.pins.filter(
                  (pin) =>
                    pin.componentId === contextMenu.component.id ||
                    pin.refDes === contextMenu.component.refDes,
                )}
                hasActiveWireMod={reworkMods.some(
                  (m) => m.id === activeReworkModId && (m.kind === 'white-wire' || m.kind === 'wire-and-deadbug'),
                )}
                defaultOpenRework={state.activeTab === 'rework'}
                onReworkAction={(action, targetIdOverride) => {
                  const comp = contextMenu.component;
                  const picked = contextMenu.pickedTarget;
                  const resolvedTargetId =
                    action === 'remove-part'
                      ? comp.id
                      : targetIdOverride ||
                        (isExactPadOrViaTarget(picked) && picked
                          ? picked.id
                          : comp.id);
                  const box = resolveLiveBox(resolvedTargetId) ?? state.geometryIndex?.getBox(resolvedTargetId);
                  const ptMm = box
                    ? {
                        xMm: Number((box.center[0] * 1000).toFixed(2)),
                        yMm: Number((-box.center[2] * 1000).toFixed(2)),
                      }
                    : { xMm: 0, yMm: 0 };
                  const exactPin = state.pins.find((p) => p.id === resolvedTargetId);
                  let targetLabel = comp.refDes;
                  if (action !== 'remove-part') {
                    if (exactPin) {
                      targetLabel = `${exactPin.refDes}.${exactPin.number}`;
                    } else if (box) {
                      // Spatial nearest-pin lookup so raw pad IDs (feat/top_pads_1/...) resolve to RefDes.Pin!
                      const px = box.center[0] * 1000;
                      const py = -box.center[2] * 1000;
                      let bestPin: { label: string; dist: number } | null = null;
                      for (const p of state.pins) {
                        if (p.componentId !== comp.id && p.refDes !== comp.refDes) continue;
                        const pBox = state.geometryIndex?.getBox(p.id);
                        if (!pBox) continue;
                        const d = Math.hypot(pBox.center[0] * 1000 - px, -pBox.center[2] * 1000 - py);
                        if (d < 2.0 && (!bestPin || d < bestPin.dist)) {
                          bestPin = { label: `${p.refDes}.${p.number}`, dist: d };
                        }
                      }
                      targetLabel = bestPin ? bestPin.label : comp.refDes;
                    }
                  }
                  const side =
                    state.bomRows.find((r) => r.id === comp.id)?.side?.toUpperCase().includes('BOT')
                      ? 'BOT'
                      : 'TOP';

                  if (action === 'start-wire') {
                    const mod = createDefaultReworkMod(reworkMods.length + 1, 'white-wire');
                    mod.side = side;
                    mod.fromTarget = resolvedTargetId;
                    mod.fromDisplayLabel = targetLabel;
                    mod.fromPt = ptMm;
                    mod.fromTargetResolved = Boolean(box);
                    mod.fromNetName = exactPin?.netName ?? null;
                    handleChangeReworkMods([...reworkMods, mod]);
                    setActiveReworkModId(mod.id);
                    setReworkPickTarget(null);
                    state.setActiveTab('rework');
                    showToast(`${mod.label}: Start (A) set to ${targetLabel}. Right-click End (B) next.`);
                  } else if (action === 'end-wire') {
                    const active = reworkMods.find((m) => m.id === activeReworkModId);
                    if (!active) return;
                    handleChangeReworkMods(
                      reworkMods.map((m) => {
                        if (m.id !== active.id) return m;
                        const next = { ...m, toTarget: resolvedTargetId, toDisplayLabel: targetLabel, toPt: ptMm, toTargetResolved: Boolean(box), toNetName: exactPin?.netName ?? null };
                        return m.customBondPoints?.length
                          ? { ...next, customBondPoints: reprojectBondPoints(buildReworkRoute(next).points, m.customBondPoints) }
                          : next;
                      }),
                    );
                    setReworkPickTarget(null);
                    state.setActiveTab('rework');
                    showToast(`${active.label}: End (B) set to ${targetLabel}. Wire routed!`);
                  } else if (action === 'add-waypoint') {
                    const active = reworkMods.find((m) => m.id === activeReworkModId);
                    if (!active) return;
                    handleChangeReworkMods(
                      reworkMods.map((m) => {
                        if (m.id !== active.id) return m;
                        const next = { ...m, waypoints: [...m.waypoints, ptMm] };
                        return m.customBondPoints?.length
                          ? { ...next, customBondPoints: reprojectBondPoints(buildReworkRoute(next).points, m.customBondPoints) }
                          : next;
                      }),
                    );
                    state.setActiveTab('rework');
                    showToast(`${active.label}: Added waypoint at ${targetLabel} (${ptMm.xMm}, ${ptMm.yMm} mm).`);
                  } else if (action === 'place-cut') {
                    const active = reworkMods.find((m) => m.id === activeReworkModId);
                    if (!active) return;
                    handleChangeReworkMods(
                      reworkMods.map((m) =>
                        m.id === active.id ? { ...m, cutTraceRequired: true, cutPt: ptMm } : m,
                      ),
                    );
                    state.setActiveTab('rework');
                    showToast(`${active.label}: Placed cut-trace marker at (${ptMm.xMm}, ${ptMm.yMm} mm).`);
                  } else if (action === 'add-bond') {
                    const active = reworkMods.find((m) => m.id === activeReworkModId);
                    if (!active) return;
                    const activeRoute = buildReworkRoute(active);
                    const snappedBond = bondPointFromProjection(activeRoute.points, ptMm, 'staking');
                    const verdict = snappedBond
                      ? addBondPointSeededWithVerdict(activeRoute.points, active.customBondPoints, activeRoute.bondPoints, snappedBond)
                      : null;
                    if (verdict && (verdict.added || !active.customBondPoints?.length)) {
                      handleChangeReworkMods(
                        reworkMods.map((m) =>
                          m.id === active.id ? { ...m, customBondPoints: verdict.points } : m,
                        ),
                      );
                    }
                    state.setActiveTab('rework');
                    showToast(
                      !verdict
                        ? `${active.label}: Could not place staking bond dot — no route to snap to.`
                        : !verdict.added && verdict.hint
                          ? `${active.label}: ${verdict.hint}`
                          : `${active.label}: Added staking bond dot at (${ptMm.xMm}, ${ptMm.yMm} mm).`,
                    );
                  } else if (action === 'set-via') {
                    const active = reworkMods.find((m) => m.id === activeReworkModId);
                    if (!active) return;
                    const nextToSide = active.toSide && active.toSide !== active.side
                      ? active.toSide
                      : (active.side === 'TOP' ? 'BOT' : 'TOP');
                    handleChangeReworkMods(
                      reworkMods.map((m) => {
                        if (m.id !== active.id) return m;
                        const next = { ...m, toSide: nextToSide, transitionViaPt: ptMm };
                        return m.customBondPoints?.length
                          ? { ...next, customBondPoints: reprojectBondPoints(buildReworkRoute(next).points, m.customBondPoints) }
                          : next;
                      }),
                    );
                    state.setActiveTab('rework');
                    showToast(`${active.label}: Set ${active.side}→${nextToSide} feedthrough via at (${ptMm.xMm}, ${ptMm.yMm} mm).`);
                  } else if (action === 'remove-part') {
                    const existing = findActiveRemoveComponentMod(
                      reworkMods, comp, state.bomRows,
                    );
                    if (existing) {
                      setActiveReworkModId(existing.id);
                      setReworkPickTarget(null);
                      state.setActiveTab('rework');
                      viewerRef.current?.focus(comp.id);
                      showToast(
                        `${comp.refDes} is already in Rework as ${existing.label} — focused it, no duplicate created.`,
                      );
                      return;
                    }
                    const mod = createDefaultReworkMod(reworkMods.length + 1, 'remove-component');
                    mod.side = side;
                    mod.fromTarget = comp.id;
                    mod.fromDisplayLabel = comp.refDes;
                    mod.fromPt = ptMm;
                    mod.fromTargetResolved = Boolean(box);
                    mod.toTarget = comp.id;
                    mod.toDisplayLabel = comp.refDes;
                    mod.toPt = ptMm;
                    mod.toTargetResolved = Boolean(box);
                    mod.notes = `Remove / depopulate ${comp.refDes}${comp.partNumber ? ` (${comp.partNumber})` : ''}. Dress pads flat per IPC-7711/7721 2.3.1.`;
                    handleChangeReworkMods([...reworkMods, mod]);
                    setActiveReworkModId(mod.id);
                    setReworkPickTarget(null);
                    state.setActiveTab('rework');
                    showToast(`Added removal mod ${mod.label} for ${comp.refDes}`);
                  } else if (action === 'deadbug') {
                    const mod = createDefaultReworkMod(reworkMods.length + 1, 'deadbug');
                    mod.side = side;
                    mod.fromTarget = resolvedTargetId;
                    mod.fromDisplayLabel = targetLabel;
                    mod.fromPt = ptMm;
                    mod.fromTargetResolved = Boolean(box);
                    mod.fromNetName = exactPin?.netName ?? null;
                    mod.toTarget = resolvedTargetId;
                    mod.toDisplayLabel = targetLabel;
                    mod.toPt = ptMm;
                    handleChangeReworkMods([...reworkMods, mod]);
                    setActiveReworkModId(mod.id);
                    setReworkPickTarget(null);
                    state.setActiveTab('rework');
                    showToast(`Added deadbug mod ${mod.label} at ${targetLabel}`);
                  }
                }}
                onAssignFile={(file, scope) => {
                  const comp = contextMenu.component;
                  if (/\.(step|stp)$/i.test(file.name)) {
                    stepLoaderRef.current?.prewarm();
                  }
                  void (async () => {
                    const result = await importVaultFiles([file]);
                    vaultSnapshotRef.current = result.snapshot;
                    const added = result.results.find((r) => r.modelId)?.modelId
                      ?? result.snapshot.models.find((m) => m.name === file.name)?.id;
                    if (!added) {
                      setVaultSnapshot(result.snapshot);
                      showToast(`Model import failed for ${file.name}.`);
                      return;
                    }
                    const match = scope === 'component' ? comp.refDes
                      : scope === 'part' ? comp.partNumber : comp.packageName;
                    if (!match) {
                      setVaultSnapshot(result.snapshot);
                      showToast('Imported to vault; no match key for that scope.');
                      return;
                    }
                    await handleSaveVaultMapping({
                      id: `ctx-${Date.now()}`, modelId: added, scope, match,
                      boardSha256: scope === 'component' ? (state.boardSha256 ?? undefined) : undefined,
                      transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: (() => { const o = packageSpecById.get(comp.id)?.originOffsetMm; return o ? [o.x, 0, -o.y] as [number, number, number] : [0, 0, 0] as [number, number, number]; })() }, enabled: true, priority: 100,
                      origin: 'manual', createdAt: Date.now(), updatedAt: Date.now(),
                    });
                    showToast('STEP assigned with footprint-center offset pre-applied. Use Auto-center + fit if scale/rotation look off.');
                  })();
                }}
                onChooseModel={(modelId, scope) => {
                  const comp = contextMenu.component;
                  const match = scope === 'component' ? comp.refDes
                    : scope === 'part' ? comp.partNumber : comp.packageName;
                  if (!match) { showToast('No match key for that scope.'); return; }
                  const o = packageSpecById.get(comp.id)?.originOffsetMm;
                  void handleSaveVaultMapping({
                    id: `ctx-${Date.now()}`, modelId, scope, match,
                    boardSha256: scope === 'component' ? (state.boardSha256 ?? undefined) : undefined,
                    transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: o ? [o.x, 0, -o.y] : [0, 0, 0] }, enabled: true, priority: 100,
                    origin: 'manual', createdAt: Date.now(), updatedAt: Date.now(),
                  });
                }}
                onRemoveMapping={(id) => void vaultAction(deleteVaultMapping(id), 'Vault mapping removed.')}
                onAdjustMapping={(mapping) => handleAdjustVaultMappingTransform(mapping)}
                onAutoFit={() => {
                  const comp = contextMenu.component;
                  const scopeRank: Record<string, number> = { component: 3, part: 2, package: 1 };
                  const candidates = vaultSnapshotRef.current.mappings.filter((m) =>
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
                  handleAdjustVaultMappingTransform({ ...mapping, transform: { ...mapping.transform, offsetMm: [off.x, 0, -off.y], scale }, updatedAt: Date.now() });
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
                  void copyToClipboard(text).then(
                    (res) => showToast(res.ok ? `${label} copied` : (res.reason === 'policy' ? (res.message ?? 'Copy blocked by redaction policy') : 'Clipboard unavailable')),
                    (err: unknown) => showToast(err instanceof Error ? err.message : 'Copy blocked by redaction policy'),
                  );
                }}
                onChooseSource={(source) => {
                  const comp = contextMenu.component;
                  const pkg = comp.packageName || comp.partNumber;
                  const saved = saveModelSourcePref(pkg, source);
                  if (!saved.ok && saved.quotaExceeded) {
                    showToast('Storage quota reached: model source preference could not be saved.');
                  }
                  const nextPrefs = { ...modelSourcePrefsRef.current, [comp.packageName]: source };
                  modelSourcePrefsRef.current = nextPrefs;
                  setModelSourcePrefs(nextPrefs);
                  const affectedIds = useViewerStore.getState().bomRows
                    .filter((r) => r.packageName === comp.packageName || (comp.partNumber && r.partNumber === comp.partNumber))
                    .map((r) => r.id);
                  if (source === 'original') {
                    const toDelete = vaultSnapshotRef.current.mappings
                      .filter((m) => m.match === comp.packageName || m.match === comp.partNumber)
                      .map((m) => m.id);
                    if (toDelete.length > 0) {
                      void vaultAction(bulkDeleteVaultMappings(toDelete), 'Reverted to original low-poly import.');
                    } else if (affectedIds.length > 0) {
                      void viewerRef.current?.refreshComponentModels(affectedIds);
                    }
                  } else if (affectedIds.length > 0) {
                    void viewerRef.current?.refreshComponentModels(affectedIds);
                  }
                  showToast(`Model source for ${comp.packageName}: ${source} — updating in place.`);
                }}
                onOpenModels={() => state.setActiveTab('models')}
                onExportEdits={() => {
                  void flushPendingTransformSaves().then(() => {
                    const payload = {
                      kind: 'pcb3d-user-edits', version: 1, exportedAt: new Date().toISOString(),
                      boardName: state.boardName, boardSha256: state.boardSha256,
                      vaultBundle: JSON.parse(serializeVaultBundle(vaultSnapshotRef.current)),
                      annotations: useViewerStore.getState().annotations,
                    };
                    downloadTextFile(JSON.stringify(payload, null, 2), 'pcb3d-user-edits.json', 'application/json');
                    showToast('User edits exported (model mappings + annotations). Share the file for others to load.');
                  });
                }}
                onImportEdits={(file) => {
                  void file.text().then(async (text) => {
                    await flushPendingTransformSaves();
                    const prevMappings = vaultSnapshotRef.current.mappings;
                    const data = JSON.parse(text);
                    if (data?.kind !== 'pcb3d-user-edits') throw new Error('not a pcb3d user-edits file');
                    const result = await importVaultBundleDetailed(JSON.stringify(data.vaultBundle));
                    vaultSnapshotRef.current = result.snapshot;
                    setVaultSnapshot(result.snapshot);
                    let annNote = '0 annotation(s)';
                    if (Array.isArray(data.annotations)) {
                      const validated = validateAnnotationsList(data.annotations);
                      handleUpdateAnnotations(validated.annotations);
                      annNote = `${validated.annotations.length} annotation(s)${validated.rejected ? ` (${validated.rejected} rejected)` : ''}`;
                    }
                    const store = useViewerStore.getState();
                    const affected = findComponentsAffectedByMappingChange(
                      store.bomRows, prevMappings, result.snapshot.mappings, packageSpecById, store.boardSha256,
                    );
                    if (affected.length > 0 && viewerRef.current?.loaded) {
                      void viewerRef.current.refreshComponentModels(affected);
                    }
                    showToast(`User edits loaded: ${result.snapshot.mappings.length} mapping(s), ${annNote}.`);
                  }).catch((err) => showToast(`Load user edits failed: ${err instanceof Error ? err.message : String(err)}`));
                }}
              />
            </Suspense>
          )}

          {/* Specific import failure banner (never blocks a preserved board) */}
          {!state.loading && state.lastImportError && (
            <ImportErrorBanner
              error={state.lastImportError}
              lastImportFileName={state.lastImportFileName}
              redactionEnabled={state.redactionEnabled}
              hasBoard={hasBoard}
              boardName={state.boardName}
              hasDiagnostics={Boolean(state.lastImportErrorDiagnostics || state.conversionDiagnostics)}
              scrubText={scrubImportBannerText}
              onDismiss={dismissImportError}
              onRetry={() => void retryLastImport()}
              onOpenDiagnostics={() => state.setWarningsPanelOpen(true)}
            />
          )}

          {/* Landing overlay before a board is loaded */}
          {!isFileProtocol && !hasBoard && !state.loading && (
            <BoardEmptyStateOverlay
              onLoadSample={(sample) => void loadSampleBoard(sample)}
              onOpenTutorials={() => useViewerStore.getState().setTutorialsOpen(true)}
            />
          )}

          {/* Progress overlays isolated so ticks never re-render App */}
          <LoadingProgressOverlay />
          <ModelProgressOverlay hasSources={effectiveModelSources.length > 0} />

          {measureOverlay && (
            <svg className="pointer-events-none fixed inset-0 z-30 h-full w-full">
              {measureOverlay.bx !== undefined && (
                <line
                  x1={measureOverlay.ax}
                  y1={measureOverlay.ay}
                  x2={measureOverlay.bx}
                  y2={measureOverlay.by}
                  stroke={measureOverlay.preview ? '#22d3ee' : '#f59e0b'}
                  strokeWidth="2"
                  strokeDasharray={measureOverlay.preview ? '4 4' : '6 3'}
                  opacity={measureOverlay.preview ? 0.85 : 1}
                />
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
                    fill={measureOverlay.preview ? '#a5f3fc' : '#fde68a'} fontSize="13" fontWeight="bold" textAnchor="middle"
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
          <MeasurePinBanner resolveLiveBox={resolveLiveBox} />

          {/* Live Hover / Selection Details Card */}
          <StoreShallowSlice selector={(s) => ({ selectedComponentId: s.selectedComponentId, selection: s.selection })}>
            {({ selectedComponentId, selection }) => {
              const cp = resolveCrossProbeOutbound(selectedComponentId, selection);
              const tp = computeSelectedTracePower(selectedComponentId);
              return (
          <HoverSelectionCard
            hasBoard={hasBoard}
            onClose={() => selectAndFocus(null)}
            onFocus={focusElement}
            highlightNet={highlightNet}
            onCopyCoords={handleCopyCoords}
            selectedRefDes={selectedComponentId
              ? (state.bomRows.find((r) => r.id === selectedComponentId)?.refDes ?? null)
              : null}
            selectedManuallyRemoved={Boolean(selectedComponentId && depopRemovedIds.has(selectedComponentId))}
            selectedInRework={Boolean(selectedComponentId && reworkDnpIds.has(selectedComponentId))}
            onToggleSelectedRemove={selectedComponentId ? () => {
              const id = selectedComponentId;
              const row = state.bomRows.find((r) => r.id === id);
              const wasRemoved = depopRemovedIds.has(id);
              depopControls.toggle(id);
              if (wasRemoved) {
                showToast(reworkDnpSyncOn && reworkDnpIds.has(id)
                  ? `${row?.refDes ?? id} manual removal restored — still removed via Rework DNP sync.`
                  : `${row?.refDes ?? id} restored.`);
              } else if (depopControls.onRemovalToast) {
                depopControls.onRemovalToast(
                  `${row?.refDes ?? id} virtually removed (what-if); bare pads remain visible.`,
                  id,
                );
              } else {
                showToast(`${row?.refDes ?? id} virtually removed (what-if); bare pads remain visible.`);
              }
            } : undefined}
            onPromoteSelectedToRework={selectedComponentId
              ? () => promoteDepopToRework(selectedComponentId)
              : undefined}
            crossProbeLabel={cp ? (state.redactionEnabled ? '' : cp.label) : null}
            onOpenCrossProbe={cp ? handleOpenInEcadCrossProbe : undefined}
            tracePowerLabel={tp?.target ?? null}
            onTracePower={tp ? () => {
              setConnectivityFocus({
                netName: tp.target,
                token: Date.now(),
                mode: 'power',
              });
              state.setActiveTab('connectivity');
            } : undefined}
            accessory={(() => {
              const acc = userAccessories.accessories.find(
                (a) => a.id === userAccessories.selectedAccessoryId,
              );
              return acc ? {
                id: acc.id,
                label: acc.label,
                side: acc.side,
                anchorLabel: acc.anchor.kind === 'component'
                  ? `@${acc.anchor.refDes}` : 'board anchored',
                locked: acc.locked,
                visible: acc.visible,
              } : null;
            })()}
            onClearAccessory={() => userAccessories.setSelectedAccessoryId(null)}
            onFocusAccessory={(id) => userAccessories.focusAccessory(id)}
            onAddItineraryStop={(info) => {
              // Only component/pin/net stops resolve; other kinds
              // (via/feature/layer) would create a dead stop.
              if (info.kind !== 'component' && info.kind !== 'pin' && info.kind !== 'net') {
                showToast('Itinerary stops need a component, pin, or net selection.');
                return;
              }
              const kind = info.kind;
              const row = state.bomRows.find((r) => r.id === info.id);
              const spec = kind === 'component' ? (row?.refDes ?? info.id)
                : kind === 'net' ? info.id.replace(/^net\//, '') : info.id;
              let added = 0;
              setVerificationItinerary((prev) => {
                const result = appendItineraryStops(prev, [
                  createItineraryStop({
                    id: nextItineraryStopId(prev),
                    kind,
                    spec,
                    label: spec,
                  }),
                ]);
                added = result.added;
                return result.itinerary;
              });
              if (!added) {
                showToast('Itinerary is full — remove a stop before adding another.');
                return;
              }
              setConnectivitySubTab('verify');
              state.setActiveTab('connectivity');
              showToast(state.redactionEnabled
                ? 'Added itinerary stop.'
                : `Added itinerary stop ${spec}.`);
            }}
            onAddAccessoryAnchored={(refDes) => {
              const row = state.bomRows.find((r) => r.refDes === refDes);
              const side = row?.side?.toUpperCase().includes('BOT') ? 'BOTTOM' : 'TOP';
              userAccessories.setPendingAccessoryAnchor(refDes, side);
              state.setActiveTab('models');
              showToast(state.redactionEnabled
                ? `Next accessory will anchor to the selected component (${side}).`
                : `Next accessory will anchor to ${refDes} (${side}).`);
            }}
            onSelectRelated={(id, kind) => {
              if (kind === 'net') {
                const net = state.nets.find((n) => n.id === id);
                highlightNet(id, net?.name ?? id.replace(/^net\//, ''));
                return;
              }
              if (kind === 'layer') {
                state.setActiveTab('layers');
                return;
              }
              selectAndFocus(id, true);
            }}
            hasRouteSnapshot={hasRouteSnapshotExporter}
            onRouteSnapshot={() => {
              if (routeSnapshotExporterRef.current) {
                routeSnapshotExporterRef.current();
              } else {
                showToast('No active route to snapshot — open Connectivity and run a route first.');
              }
            }}
          />
              );
            }}
          </StoreShallowSlice>

          {/* Live Split-Curtain Compare (Bare vs. Assembled) */}
          {splitCompareUrl && hasBoard && (
            <Suspense fallback={null}>
              <SplitCompareOverlay
                leftLabel="Bare Board"
                rightLabel="Assembled"
                overlayDataUrl={splitCompareUrl}
                onClose={() => setSplitCompareUrl(null)}
              />
            </Suspense>
          )}

          {/* Bottom-center Viewport Dock & Bare Board preset bar */}
          {hasBoard && (
            <div
              className="pointer-events-none absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-col items-center gap-1.5"
              data-camera-nav-ignore
            >
            {/* Batch 2B: dismissible first-run hint */}
            {hasBoard && !firstRunHintDismissed && (
              <div
                data-testid="first-run-hint"
                data-camera-nav-ignore
                role="note"
                className="pointer-events-auto flex max-w-[calc(100vw-1.5rem)] items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/95 px-3 py-1 text-[11px] text-slate-200 shadow-2xl backdrop-blur"
              >
                <span className="whitespace-nowrap">
                  Drag orbit · Right-drag pan · Click inspect · Ctrl+K
                </span>
                <button
                  type="button"
                  aria-label="Dismiss first-run hint"
                  title="Dismiss hint"
                  onClick={dismissFirstRunHint}
                  className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

              {bareBoard && (
                <div
                  id="bareBoardPresetBar"
                  role="toolbar"
                  aria-label="Bare board inspection presets"
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-full border border-amber-500/60 bg-slate-900/95 px-2 py-1 text-[11px] text-slate-200 shadow-2xl backdrop-blur"
                >
                  <span className="px-1.5 font-semibold text-amber-300">Bare Board</span>
                  <button
                    type="button"
                    data-bare-preset="split"
                    onClick={() => {
                      const viewer = viewerRef.current;
                      if (!viewer?.loaded) return;
                      // Bare-board split compare: clean board, overlays excluded.
                      const bareShot = viewer.capturePng({ scale: 1, includeOverlays: false });
                      disableBareBoard();
                      setSplitCompareUrl(bareShot);
                    }}
                    className="rounded-full border border-cyan-600/60 bg-cyan-950/60 px-2 py-0.5 text-cyan-200 hover:bg-cyan-900/70"
                    title="Compare Bare Board vs. Assembled with a draggable split curtain"
                  >
                    Split Compare
                  </button>
                  <button
                    type="button"
                    data-bare-preset="assembly"
                    onClick={() => {
                      state.setXray(false);
                      applyLayerPreset('all-board');
                    }}
                    className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                    title="Mask, silkscreen, pads & copper"
                  >
                    Assembly Ready
                  </button>
                  <button
                    type="button"
                    data-bare-preset="top"
                    onClick={() => {
                      state.setXray(false);
                      applyLayerPreset('top');
                      viewerRef.current?.setView('top');
                    }}
                    className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                    title="Top-side copper, mask, silkscreen & drills"
                  >
                    Top Side
                  </button>
                  <button
                    type="button"
                    data-bare-preset="bottom"
                    onClick={() => {
                      state.setXray(false);
                      applyLayerPreset('bottom');
                      viewerRef.current?.setView('bottom');
                    }}
                    className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                    title="Bottom-side copper, mask, silkscreen & drills"
                  >
                    Bottom Side
                  </button>
                  <button
                    type="button"
                    data-bare-preset="copper"
                    onClick={() => {
                      state.setXray(false);
                      applyLayerPreset('copper');
                    }}
                    className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                    title="Hide mask/silkscreen to inspect copper traces & pads"
                  >
                    Copper Only
                  </button>
                  <button
                    type="button"
                    data-bare-preset="vias"
                    onClick={() => {
                      state.setXray(true);
                      applyLayerPreset('signals');
                    }}
                    className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                    title="Translucent signals & drill barrels"
                  >
                    Drills &amp; Vias
                  </button>
                  <button
                    type="button"
                    data-bare-preset="exit"
                    onClick={handleToggleBareBoard}
                    className="rounded-full border border-amber-600/70 bg-amber-950/60 px-2 py-0.5 font-medium text-amber-200 hover:bg-amber-900/70"
                    title="Show all components (Shift+B)"
                  >
                    Show Components
                  </button>
                </div>
              )}
              <StoreShallowSlice selector={(s) => ({
                hasSelection: Boolean(s.selection),
                hasDrcVisual: Boolean(s.drcActiveViolation || (!drcPinsHidden && s.drcReport && s.activeTab === 'drc')),
                diffHighlight3d: s.diffHighlight3d,
                hasHiddenLayer: s.layers.some((l) => !(l.role && OPTIONAL_ROLES.has(l.role)) && !l.visible),
                pinMode: s.pinMode,
                highlightedCount: s.highlightedNets.length,
                explodeActive: s.explodeFactor > 0.001,
                hasClipping: Boolean(s.clippingPlane),
                hasMeasurePoints: Boolean(s.measureStartId || s.measureEndId),
              })}>
                {({ hasSelection, hasDrcVisual, diffHighlight3d, hasHiddenLayer, pinMode, highlightedCount, explodeActive, hasClipping, hasMeasurePoints }) => (
              <ViewportDock
                xray={state.xray}
                bareBoard={bareBoard}
                appearanceOpen={state.appearanceOpen}
                sectionOpen={state.sectionOpen}
                measureMode={measureMode}
                pinMode={pinMode}
                activeVisualCount={
                  highlightedCount +
                  planePeekVisualCount(planePeek.activeKey) +
                  (hasSelection ? 1 : 0) +
                  (hasDrcVisual ? 1 : 0) +
                  (activeCrossingKey ? 1 : 0) +
                  (diffHighlight3d ? 1 : 0) +
                  (state.xray ? 1 : 0) +
                  (bareBoard ? 1 : 0) +
                  (explodeActive ? 1 : 0) +
                  (hasClipping ? 1 : 0) +
                  (measureMode || hasMeasurePoints || measureOverlay ? 1 : 0) +
                  (pinMode ? 1 : 0) +
                  (hasHiddenLayer ? 1 : 0)
                }
                onClearVisuals={() => {
                  const s = useViewerStore.getState();
                  const cleared: string[] = [];
                  const peekPlan = planePeekClearPlan(
                    s.highlightedNets.length, planePeek.activeKey,
                  );
                  if (peekPlan.clearPeek) {
                    clearPlanePeek();
                    cleared.push('plane peek');
                  }
                  if (peekPlan.clearHighlights) {
                    clearAllHighlights();
                    cleared.push('highlights');
                  }
                  if (s.selection) {
                    selectAndFocus(null);
                    cleared.push('selection');
                  }
                  if (s.drcActiveViolation || (!drcPinsHidden && s.drcReport && s.activeTab === 'drc')) {
                    s.setDrcActiveViolation(null);
                    setDrcPinsHidden(true);
                    cleared.push('DRC highlights');
                  }
                  if (activeCrossingKey) {
                    setActiveCrossingKey(null);
                    cleared.push('crossing pin');
                  }
                  if (s.diffHighlight3d) {
                    handleToggleDiffHighlight3d(false);
                    cleared.push('diff 3D');
                  }
                  if (s.measureMode || s.measureStartId || s.measureEndId || measureOverlay) {
                    clickPointRef.current = null;
                    setMeasureOverlay(null);
                    s.setMeasurePoints(null, null, null);
                    s.setMeasureMode(false);
                    cleared.push('measure');
                  }
                  if (s.pinMode) {
                    s.setPinMode(false);
                    cleared.push('pin mode');
                  }
                  if (s.xray) {
                    s.setXray(false);
                    cleared.push('X-ray');
                  }
                  if (bareBoard) {
                    handleToggleBareBoard();
                    cleared.push('bare board');
                  }
                  if (s.explodeFactor > 0.001) {
                    handleChangeExplode(0, false);
                    cleared.push('explode');
                  }
                  if (s.clippingPlane) {
                    handleChangeClipping(null);
                    cleared.push('slice');
                  }
                  if (s.layers.some((l) => !(l.role && OPTIONAL_ROLES.has(l.role)) && !l.visible)) {
                    applyLayerPreset('all-board');
                    cleared.push('layers');
                  }
                  showToast(
                    cleared.length > 0
                      ? `Cleared: ${cleared.join(', ')}.`
                      : 'No active visuals to clear.',
                  );
                }}
                onSetView={(v) => viewerRef.current?.setView(v)}
                onResetView={() => {
                  const selection = useViewerStore.getState().selection;
                  if (selection) viewerRef.current?.focus(selection.id);
                  else viewerRef.current?.frame();
                }}
                onToggleXray={() => state.setXray(!state.xray)}
                onToggleBareBoard={handleToggleBareBoard}
                onToggleAppearance={handleToggleAppearance}
                onToggleSection={handleToggleSection}
                onToggleMeasureMode={() => {
                  const next = !measureMode;
                  state.setMeasureMode(next);
                  if (next) state.setActiveTab('measure');
                }}
                depopItems={depopItems}
                depopCanUndo={virtualDepop.controls.canUndo}
                onDepopFocus={(id) => viewerRef.current?.focus(id)}
                onDepopRestore={(id) => {
                  depopControls.toggle(id);
                  const row = state.bomRows.find((r) => r.id === id);
                  showToast(reworkDnpSyncOn && reworkDnpIds.has(id)
                    ? `${row?.refDes ?? id} manual removal restored — still removed via Rework DNP sync.`
                    : `${row?.refDes ?? id} restored.`);
                }}
                onDepopPromoteToRework={promoteDepopToRework}
                depopScenarioName={activeScenarioName}
                depopScenarioNote={activeScenarioNote}
                onDepopSaveScenario={handleSaveScenario}
                onDepopLoadScenarioFile={handleLoadScenarioFile}
                onDepopRequestLoadScenario={requestLoadScenario}
                modeChips={modeChips}
                onModeChipDismiss={handleModeChipDismiss}
                onDepopRestoreAll={() => {
                  depopControls.restoreAll();
                  showToast(reworkDnpSyncOn && reworkDnpIds.size > 0
                    ? 'Restored all manual removals — Rework DNP parts stay removed while sync is on.'
                    : 'Restored all virtually removed parts.');
                }}
                onDepopUndo={() => virtualDepop.controls.undo()}
                onTogglePinMode={() => {
                  const next = !useViewerStore.getState().pinMode;
                  state.setPinMode(next);
                  if (next) state.setActiveTab('annotations');
                }}
              />
                )}
              </StoreShallowSlice>
            </div>
          )}

          {/* Finish & Realism popover */}
          {state.appearanceOpen && (
            <Suspense fallback={null}>
              <StoreShallowSlice selector={(s) => ({ appearance: s.appearance, explodeFactor: s.explodeFactor })}>
                {({ appearance, explodeFactor }) => (
              <AppearancePanel
                open={state.appearanceOpen}
                appearance={appearance}
                lighting={lighting}
                explodeFactor={explodeFactor}
                silkscreenLabelsVisible={state.silkscreenLabelsVisible}
                onChangeAppearance={handleChangeAppearance}
                onChangeLighting={handleChangeLighting}
                onChangeExplode={(f) => handleChangeExplode(f, false)}
                onToggleSilkscreenLabels={handleToggleSilkscreenLabels}
                onReset={handleResetAppearance}
                onClose={() => state.setAppearanceOpen(false)}
              />
                )}
              </StoreShallowSlice>
            </Suspense>
          )}

          {/* Section & Explode popover */}
          {state.sectionOpen && (
            <Suspense fallback={null}>
              <StoreShallowSlice selector={(s) => ({
                  selection: s.selection,
                  drcActiveViolation: s.drcActiveViolation,
                  explodeFactor: s.explodeFactor,
                  explodeAnimated: s.explodeAnimated,
                  clippingPlane: s.clippingPlane,
                })}>
                {({ selection, drcActiveViolation, explodeFactor, explodeAnimated, clippingPlane }) => (
              <SectionPanel
                open={state.sectionOpen}
                explodeFactor={explodeFactor}
                explodeAnimated={explodeAnimated}
                explodeOffsets={viewerRef.current?.loaded ? viewerRef.current.getExplodeOffsets() : []}
                clippingPlane={clippingPlane}
                boardBounds={
                  viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
                }
                selectedTarget={computeSelectedSectionTarget(selection)}
                activeDrcTarget={computeActiveDrcSectionTarget(drcActiveViolation)}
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
                )}
              </StoreShallowSlice>
            </Suspense>
          )}

          <SharedOverlayHost
            onContextLost={handleOverlayContextLost}
            onContextRestored={handleOverlayContextRestored}
            onHostReady={handleOverlayHostReady}
          >
          <ErrorBoundary label="Removed-part outlines" variant="overlay" noticeClassName="bottom-3" resetKey={`${state.session.id}-${state.activeTab}`}>
          {hasBoard && visibleDepopGhosts.length > 0 && (
            <Suspense fallback={<OverlayLoadingFallback label="Loading removed-part outlines…" />}>
              <VirtualDepopGhostOverlay
                key={`depop-${state.session.id}`}
                visible={hasBoard}
                ghosts={visibleDepopGhosts}
                xrayActive={state.xray}
                getCameraPose={() => {
                  const v = viewerRef.current;
                  if (!v?.loaded) return null;
                  const pose = v.getCameraState();
                  return pose ? { position: pose.position, target: pose.target } : null;
                }}
                onGhostContextMenu={(componentId, x, y) => {
                  const row = state.bomRows.find((r) => r.id === componentId);
                  if (!row) return;
                  setContextMenu({
                    x, y,
                    pickedTarget: null,
                    component: {
                      id: row.id, refDes: row.refDes,
                      partNumber: row.partNumber, packageName: row.packageName,
                    },
                  });
                }}
              />
            </Suspense>
          )}
          </ErrorBoundary>

          <ErrorBoundary label="Accessories overlay" variant="overlay" noticeClassName="bottom-14" resetKey={`${state.session.id}-${state.activeTab}`}>
          {hasBoard && (userAccessories.accessories.length > 0 || Boolean(userAccessories.placementMode?.active)) && (
            <Suspense fallback={null}>
              <UserAccessoriesOverlay
                key={`accessories-${state.session.id}`}
                visible={hasBoard}
                accessories={userAccessories.accessories}
                selectedAccessoryId={userAccessories.selectedAccessoryId}
                xrayActive={state.xray}
                isolatedAccessoryId={userAccessories.isolatedAccessoryId}
                collidingAccessoryIds={userAccessories.collidingAccessoryIds}
                onModelBounds={userAccessories.handleModelBounds}
                onModelMesh={userAccessories.handleModelMesh}
                occluderBoxes={userAccessories.occluderBoxes}
                lookup={userAccessories.anchorLookup}
                placementMode={userAccessories.placementMode}
                onPlaceAtBoardXy={userAccessories.handlePlaceAtBoardXy}
                onCancelPlacement={userAccessories.cancelPlacement}
                onDragAccessory={userAccessories.handleDragAccessory}
                onDragEnd={userAccessories.handleDragEnd}
                getCameraPose={() => {
                  const v = viewerRef.current;
                  if (!v?.loaded) return null;
                  const pose = v.getCameraState();
                  return pose ? { position: pose.position, target: pose.target } : null;
                }}
                onSelectAccessory={(id) => {
                  userAccessories.setSelectedAccessoryId(id);
                  state.setActiveTab('models');
                }}
                onError={(msg) => showToast(msg)}
              />
            </Suspense>
          )}
          </ErrorBoundary>

          <ErrorBoundary label="Rework overlay" variant="overlay" noticeClassName="bottom-24" resetKey={`${state.session.id}-${state.activeTab}`}>
          {hasBoard && (state.activeTab === 'rework' || keepReworkOverlayVisible) && (
            <Suspense fallback={<OverlayLoadingFallback label="Loading rework overlay…" />}>
              <Rework3DOverlay
                key={state.session.id}
                visible={hasBoard && (state.activeTab === 'rework' || keepReworkOverlayVisible)}
                xrayActive={state.xray}
                mods={reworkMods}
                activeModId={activeReworkModId}
                boardThicknessMm={state.boardThicknessMm}
                getLeadDirection={(targetId, padPt) => {
                  const gIdx = state.geometryIndex;
                  if (!gIdx) return null;
                  const pin = state.pins.find((p) => p.id === targetId);
                  let compBox = pin?.componentId ? gIdx.getBox(pin.componentId) : null;
                  if (!compBox) {
                    // Spatial fallback for raw GLB pad meshes (e.g. feat/top_pads_1/4392)
                    let bestDist = Infinity;
                    for (const row of state.bomRows) {
                      const b = gIdx.getBox(row.id);
                      if (!b) continue;
                      const minX = b.min[0] * 1000 - 1.2;
                      const maxX = b.max[0] * 1000 + 1.2;
                      const minY = -b.max[2] * 1000 - 1.2;
                      const maxY = -b.min[2] * 1000 + 1.2;
                      if (padPt.xMm >= minX && padPt.xMm <= maxX && padPt.yMm >= minY && padPt.yMm <= maxY) {
                        const cx = b.center[0] * 1000;
                        const cy = -b.center[2] * 1000;
                        const d = Math.hypot(padPt.xMm - cx, padPt.yMm - cy);
                        if (d < bestDist) {
                          bestDist = d;
                          compBox = b;
                        }
                      }
                    }
                  }
                  if (!compBox) return null;
                  const cxMm = compBox.center[0] * 1000;
                  const cyMm = -compBox.center[2] * 1000;
                  return { x: padPt.xMm - cxMm, y: padPt.yMm - cyMm };
                }}
                boardBounds={
                  viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
                }
                renderNowRef={reworkRenderNowRef}
                onMoveWaypoint={(modId, index, pt) => {
                  handleChangeReworkMods(
                    reworkMods.map((m) => {
                      if (m.id !== modId) return m;
                      const next = { ...m, waypoints: m.waypoints.map((wp, i) => (i === index ? pt : wp)) };
                      return m.customBondPoints?.length
                        ? { ...next, customBondPoints: reprojectBondPoints(buildReworkRoute(next).points, m.customBondPoints) }
                        : next;
                    }),
                  );
                }}
                getCameraPose={() => {
                  const v = viewerRef.current;
                  if (!v?.loaded) return null;
                  const pose = v.getCameraState();
                  return pose ? { position: pose.position, target: pose.target } : null;
                }}
              />
            </Suspense>
          )}
          </ErrorBoundary>

          <ErrorBoundary label="Copper island overlay" variant="overlay" noticeClassName="bottom-36" resetKey={`${state.session.id}-${state.activeTab}`}>
          {copperIslandOverlay && (
            <Suspense fallback={null}>
              <StoreSlice selector={(s) => s.layers}>
                {(layers) => (
              <CopperIslandOverlay
                key={`${state.session.id}:${copperIslandOverlay.netId}`}
                visible={hasBoard}
                data={copperIslandOverlay.data}
                boardThicknessMm={state.boardThicknessMm}
                conductorLayers={state.ipcGeometry?.conductorLayers ?? []}
                layerSides={state.ipcGeometry?.layerSides ?? {}}
                viewerLayers={layers}
                boardBounds={
                  viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
                }
                getCameraPose={() => {
                  const v = viewerRef.current;
                  if (!v?.loaded) return null;
                  const pose = v.getCameraState();
                  return pose ? { position: pose.position, target: pose.target } : null;
                }}
              />
                )}
              </StoreSlice>
            </Suspense>
          )}
          </ErrorBoundary>

          <ErrorBoundary label="Copper path overlay" variant="overlay" noticeClassName="bottom-48" resetKey={`${state.session.id}-${state.activeTab}`}>
          {(copperPathOverlay || routeOverlay) && (
            <Suspense fallback={null}>
              <StoreShallowSlice selector={(s) => ({
                layers: s.layers,
                pickDisabled: s.measureMode || s.pinMode,
                explodeActive: s.explodeFactor > 0.001,
              })}>
                {({ layers, pickDisabled, explodeActive }) => (
              <CopperPathOverlay
                key={`${state.session.id}:${overlaySlot?.kind ?? ''}`}
                visible={hasBoard}
                data={(copperPathOverlay ?? routeOverlay)!}
                boardThicknessMm={state.boardThicknessMm}
                conductorLayers={state.ipcGeometry?.conductorLayers ?? []}
                layerSides={state.ipcGeometry?.layerSides ?? {}}
                viewerLayers={layers}
                boardBounds={
                  viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
                }
                getCameraPose={() => {
                  const v = viewerRef.current;
                  if (!v?.loaded) return null;
                  const pose = v.getCameraState();
                  return pose ? { position: pose.position, target: pose.target } : null;
                }}
                getViewerHost={() => (viewerRef.current?.loaded ? viewerRef.current : null)}
                onPick={handleOverlayPick}
                pickDisabled={pickDisabled}
                explodeActive={explodeActive}
                onRegisterPickAttempt={registerOverlayPickAttempt}
              />
                )}
              </StoreShallowSlice>
            </Suspense>
          )}
          </ErrorBoundary>
          </SharedOverlayHost>

          <StoreShallowSlice selector={(s) => ({ drcActiveViolation: s.drcActiveViolation, selection: s.selection })}>
            {({ drcActiveViolation, selection }) => {
              const selTgt = computeSelectedSectionTarget(selection);
              return (
          <BoardMiniMapHud
            visible={hasBoard}
            themeMode={themeMode}
            boardBounds={
              viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
            }
            ipcGeometry={state.ipcGeometry}
            getCameraPose={() => {
              const v = viewerRef.current;
              if (!v?.loaded) return null;
              const pose = v.getCameraState();
              return pose ? { position: pose.position, target: pose.target } : null;
            }}
            onPanToWorldXZ={(wx, wz) => {
              const v = viewerRef.current;
              if (!v?.loaded) return;
              const pose = v.getCameraState();
              if (!pose) return;
              const dx = pose.position[0] - pose.target[0];
              const dy = pose.position[1] - pose.target[1];
              const dz = pose.position[2] - pose.target[2];
              v.setCameraState(
                { target: [wx, pose.target[1], wz], position: [wx + dx, pose.target[1] + dy, wz + dz] },
                true,
              );
            }}
            activeMarkerMm={
              drcActiveViolation?.xMm !== undefined && drcActiveViolation?.yMm !== undefined
                ? {
                    xMm: drcActiveViolation.xMm,
                    yMm: drcActiveViolation.yMm,
                    label: drcActiveViolation.rule,
                    color: drcActiveViolation.severity === 'error' ? '#f43f5e' : '#f59e0b',
                  }
                : null
            }
            selectedMarkerMm={
              selTgt
                ? { xMm: selTgt.worldCenter[0] * 1000, yMm: -selTgt.worldCenter[2] * 1000, label: selTgt.label }
                : null
            }
            silkscreenLabelsVisible={state.silkscreenLabelsVisible}
            onToggleSilkscreenLabels={handleToggleSilkscreenLabels}
          />
              );
            }}
          </StoreShallowSlice>

          {/* Drag-and-drop overlay */}
          {dragActive && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-cyan-400 bg-cyan-950/40 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-2 rounded-xl bg-slate-900/95 px-6 py-4 text-sm font-semibold text-cyan-200 shadow-2xl">
                <Upload className="h-7 w-7" />
                <span>Drop IPC-2581 (.xml / .cvg), .glb, or Board Snapshot (.zip)</span>
              </div>
            </div>
          )}
        </section>

        {/* Right 5-Workspace Activity Rail & Contextual Inspector Drawer */}
        <WorkspaceInspector
          key={state.session.id}
          activeTab={state.activeTab}
          subTabLabel={formatSubTabLabel(state.activeTab, activeSubTab)}
          sidebarOpen={state.sidebarOpen}
          onSelectTab={(tab) => state.setActiveTab(tab)}
          workflowStatus={{
            hasBoard,
            boardLabel: workflowBoardLabel(state.boardName, state.redactionEnabled),
            partCount: state.bomRows.length,
            netCount: state.nets.length,
            layerCount: 0, // live count subscribed in WorkspaceInspector
            reworkMods: reworkMods.length,
            removals: effectiveRemovedIds.size,
            accessories: userAccessories.accessories.length,
            itineraryStops: verificationItinerary.stops.length,
            drcErrors: 0,
            drcWarnings: 0,
            drcRun: false,
            highlightedNets: 0,
            openPins: 0,
            diffChanges: null, // live count subscribed in WorkspaceInspector
            snapshot: Boolean(state.snapshotSource),
            redacted: state.redactionEnabled,
            auditStatus: {
              'emc-stitching': emcResult
                ? `Score ${emcResult.score}/100 · ${emcResult.counts.severe} severe · ${emcResult.counts.warning} warning`
                : 'Not run yet on this board',
              'pdn-decoupling': pdnResult
                ? `${pdnStale ? 'Stale · ' : ''}Score ${pdnResult.score ?? 'n/a'}/100 · ${pdnResult.counts.severe} severe · ${pdnResult.counts.warning} warning`
                : 'Not run yet on this board',
              'test-coverage': testcovResult
                ? `${testcovStale ? 'Stale · ' : ''}Score ${testcovResult.score ?? 'n/a'}/100 · ${testcovResult.counts.severe} severe · ${testcovResult.counts.warning} warning`
                : 'Not run yet on this board',
            },
          }}
          onWorkflowNavigate={(tab, subTab) => {
            if (tab === 'connectivity' && subTab) setConnectivitySubTab(subTab);
            if (tab === 'rework' && subTab) setReworkSubTab(subTab);
            state.setActiveTab(tab);
          }}
          onNavigateEntry={navigateToolEntry}
          onToggleSidebar={(open) => state.setSidebarOpen(open ?? !state.sidebarOpen)}
          badges={{
            exploreRemovals: effectiveRemovedIds.size,
            reworkMods: reworkMods.length,
            reworkDnpSyncOn,
            reworkJumperSyncOn,
            toolDots: {
              connectivity: [
                ...(routeOverlay ? ['route'] : []),
                ...(planePeek.activeKey ? ['peek'] : []),
              ],
              bom: effectiveRemovedIds.size > 0 ? ['removals'] : [],
              models: userAccessories.accessories.length > 0 ? ['accessories'] : [],
              rework: reworkMods.length > 0 ? ['rework'] : [],
            },
          }}
        >
              <ErrorBoundary
                label="Inspector panel"
                variant="panel"
                resetKey={`${state.activeTab}-${state.session.id}`}
              >
              <Suspense fallback={<PanelFallback />}>
              {state.activeTab === 'bom' && (
                <StoreSlice selector={(s) => s.selectedComponentId}>
                  {(selectedComponentId) => (
                <BomCrossProbePanel
                  boardName={state.boardName}
                  bomRows={userAccessories.effectiveBomRows}
                  externalColumns={state.externalBomColumns}
                  externalFileName={state.externalBomFileName}
                  selectedComponentId={
                    userAccessories.selectedAccessoryId
                      ? `acc/${userAccessories.selectedAccessoryId}`
                      : selectedComponentId
                  }
                  onSelectComponent={(id) => {
                    if (isUserAccessoryBomId(id)) {
                      const accId = userAccessoryIdFromBomId(id);
                      userAccessories.setSelectedAccessoryId(accId);
                      state.setActiveTab('models');
                      return;
                    }
                    userAccessories.setSelectedAccessoryId(null);
                    selectAndFocus(id, true);
                  }}
                  onMergeResult={(rows, cols, fileName) => state.setBomMergeResult(
                    rows.filter((r) => r.extras._source !== 'user-accessory'),
                    cols,
                    fileName,
                  )}
                  onToast={showToast}
                  depop={depopControls}
                />
                  )}
                </StoreSlice>
              )}

                {state.activeTab === 'stackup' && (
                  <StoreSlice selector={(s) => s.layers}>
                    {(layers) => (
                  <StackupCrossSection
                    viewer={viewerRef.current}
                    layers={layers}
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
                  </StoreSlice>
                )}

                {state.activeTab === 'nets' && (
                  <StoreSlice selector={(s) => s.highlightedNets}>
                    {(highlightedNets) => (
                  <MultiNetPanel
                    nets={state.nets}
                    highlightedNets={highlightedNets}
                    onHighlightNet={highlightNet}
                    onRemoveHighlight={removeNetHighlight}
                    onClearAllHighlights={clearAllHighlightsAndPeek}
                    onFocusNet={focusElement}
                  />
                    )}
                  </StoreSlice>
                )}

                {state.activeTab === 'layers' && (
                  <StoreSlice selector={(s) => s.layers}>
                    {(layers) => (
                      <LayerVisibilityPanel
                        layers={layers}
                        onToggleLayer={toggleLayer}
                        onIsolateLayer={isolateLayer}
                        onApplyPreset={applyLayerPreset}
                      />
                    )}
                  </StoreSlice>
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
                    onFocusCrossing={(netId, netName, xMm, yMm, refPlaneLayer) => {
                      highlightNet(netId, netName, '#f59e0b');
                      const viewer = viewerRef.current;
                      if (viewer?.loaded) {
                        const bounds = viewer.getBoardBounds();
                        const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                        const tx = xMm / 1000;
                        const tz = -yMm / 1000;
                        viewer.setCameraState(
                          { target: [tx, yCenter, tz], position: [tx, yCenter + 0.02, tz + 0.014] },
                          true,
                        );
                      }
                      showToast(`Focused ${netName} crossing void on ${refPlaneLayer} (${xMm.toFixed(2)}, ${yMm.toFixed(2)} mm)`);
                    }}
                    onCrossingsChange={setPlaneCrossings}
                    showCrossingPins={showCrossingPins}
                    onToggleCrossingPins={setShowCrossingPins}
                    onIsolateLayer={isolateLayerByName}
                    onSliceAtCrossing={(c) => {
                      handleChangeClipping({ axis: 'x', position: c.xMm / 1000, flip: false });
                      state.setAppearanceOpen(false);
                      state.setSectionOpen(true);
                      showToast(`Sliced X at ${c.netName} crossing (${c.xMm.toFixed(2)} mm).`);
                    }}
                    onCreateCrossingFinding={(c) => {
                      setPendingFindingDraft({
                        title: `SI: ${c.netName} crosses ${c.reason === 'cutout-void' ? 'cutout void' : 'plane split'} on ${c.refPlaneLayer}`,
                        description: `Trace on ${c.signalLayer} for net ${c.netName} crosses a reference-plane ${c.reason === 'cutout-void' ? 'cutout void' : 'split'} on ${c.refPlaneLayer} near (${c.xMm.toFixed(2)}, ${c.yMm.toFixed(2)} mm).${c.isDiffPair ? ' (Part of an auto-detected differential pair.)' : ''}`,
                        severity: c.isDiffPair ? 'error' : 'warning',
                        category: 'si',
                        evidence: [{ kind: 'net', label: c.netName, id: c.netId }],
                      });
                      useViewerStore.getState().setActiveTab('review');
                      showToast(`Drafted Review finding for ${c.netName} crossing.`);
                    }}
                    onToast={showToast}
                    onCopperPathOverlayChange={handleCopperPathOverlayChange}
                    activeOverlayKind={overlaySlot?.kind ?? null}
                    overlayPick={overlayPick}
                    onHighlightNet={highlightNet}
                    onSelectElement={(id) => selectAndFocus(id, false)}
                    planePeek={planePeek.controls}
                  />
                )}

                {state.activeTab === 'assembly' && (
                  <StoreShallowSlice selector={(s) => ({
                    assemblyMode: s.assemblyMode,
                    assemblyDimNonActive: s.assemblyDimNonActive,
                    assemblyActiveGroupKey: s.assemblyActiveGroupKey,
                    assemblyPlaced: s.assemblyPlaced,
                  })}>
                    {({ assemblyMode, assemblyDimNonActive, assemblyActiveGroupKey, assemblyPlaced }) => (
                  <AssemblyGuidePanel
                    boardName={state.boardName}
                    bomRows={state.bomRows}
                    pins={state.pins}
                    assemblyMode={assemblyMode}
                    dimNonActive={assemblyDimNonActive}
                    activeGroupKey={assemblyActiveGroupKey}
                    placedMap={assemblyPlaced}
                    onToggleAssemblyMode={(on) => {
                      state.setAssemblyMode(on);
                      if (!on && useViewerStore.getState().assemblyDimNonActive) {
                        viewerRef.current?.setXray(state.xray);
                      } else if (on && useViewerStore.getState().assemblyDimNonActive) {
                        viewerRef.current?.setXray(true);
                      }
                    }}
                    onToggleDimNonActive={(on) => {
                      state.setAssemblyDimNonActive(on);
                      if (useViewerStore.getState().assemblyMode) {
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
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'annotations' && (
                  <StoreShallowSlice selector={(s) => ({
                    selection: s.selection,
                    annotations: s.annotations,
                    pinMode: s.pinMode,
                    showAnnotationWidgets: s.showAnnotationWidgets,
                  })}>
                    {({ selection, annotations, pinMode, showAnnotationWidgets }) => (
                  <AnnotationsPanel
                    boardName={state.boardName}
                    boardSha256={state.boardSha256}
                    selection={selection}
                    annotations={annotations}
                    pinMode={pinMode}
                    showWidgets={showAnnotationWidgets}
                    onTogglePinMode={() => state.setPinMode(!useViewerStore.getState().pinMode)}
                    onToggleShowWidgets={() => state.setShowAnnotationWidgets(!useViewerStore.getState().showAnnotationWidgets)}
                    onAddAnnotation={(ann) => handleUpdateAnnotations([ann, ...useViewerStore.getState().annotations])}
                    onUpdateAnnotations={handleUpdateAnnotations}
                    onFocusTarget={(id) => selectAndFocus(id, true)}
                    onToast={showToast}
                  />
                    )}
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'measure' && (
                  <StoreShallowSlice selector={(s) => ({
                    selectedId: s.selection?.id ?? null,
                    measureUnit: s.measureUnit,
                    measureSnapFilter: s.measureSnapFilter,
                    measureStartId: s.measureStartId,
                    measureEndId: s.measureEndId,
                    activeMeasurement: s.activeMeasurement,
                    savedMeasurements: s.savedMeasurements,
                  })}>
                    {({ selectedId, measureUnit, measureSnapFilter, measureStartId, measureEndId, activeMeasurement, savedMeasurements }) => (
                  <MeasurePanelWithHover
                    boardName={state.boardName}
                    measureMode={measureMode}
                    unit={measureUnit}
                    snapFilter={measureSnapFilter}
                    snapIndex={snapIndex}
                    geometryIndex={state.geometryIndex}
                    pins={state.pins}
                    nets={state.nets}
                    startId={measureStartId}
                    endId={measureEndId}
                    selectedId={selectedId}
                    activeMeasurement={activeMeasurement}
                    savedMeasurements={savedMeasurements}
                    resolveBox={resolveLiveBox}
                    onToggleMode={() => state.setMeasureMode(!measureMode)}
                    onChangeUnit={(u) => state.setMeasureUnit(u)}
                    onChangeSnapFilter={(f) => state.setMeasureSnapFilter(f)}
                    onSetPointA={(id) => state.setMeasurePoints(id, null, null)}
                    onSetPointB={(id) => {
                      const start = useViewerStore.getState().measureStartId;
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
                    onFocusClosestPair={(fromId, toId) => {
                      measurePairWithIds(fromId, toId);
                      focusElement(toId);
                    }}
                    onDeleteSaved={(id) => state.removeSavedMeasurement(id)}
                    onClearAll={() => state.clearSavedMeasurements()}
                    onToast={showToast}
                  />
                    )}
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'models' && (
                  <StoreSlice selector={(s) => s.modelStatus}>
                    {(modelStatus) => (
                  <RuntimeModelsPanel
                    modelsShown={state.modelsShown}
                    proceduralModelsEnabled={state.proceduralModelsEnabled}
                    silkscreenLabelsVisible={state.silkscreenLabelsVisible}
                    kicadOnlineEnabled={state.kicadOnlineEnabled}
                    kicadProxyEnabled={state.kicadProxyEnabled}
                    diagnostics={modelDiagnostics}
                    localModelCount={state.localModelCount}
                    localModelLabel={state.localModelLabel}
                    modelStatus={modelStatus}
                    stepDetailPreset={stepDetailPreset}
                    onChangeStepDetailPreset={handleChangeStepDetailPreset}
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
                      ).then((res) => showToast(res.ok ? 'Copied model-source diagnostics.' : (res.reason === 'policy' ? (res.message ?? 'Copy blocked by redaction policy.') : 'Could not copy diagnostics.')));
                    }}
                    onPickLocalFiles={(files) => void handleLocalModelFiles(files)}
                    onClearLocalModels={() => state.setLocalModelSource(null, 0, null)}
                    vault={vaultSnapshot}
                    onImportVaultFiles={(files) => void handleImportVaultFiles(files)}
                    onSaveVaultMapping={(mapping) => void handleSaveVaultMapping(mapping)}
                    onDeleteVaultModel={(modelId) => void vaultAction(deleteVaultModel(modelId), 'Deleted vault model and mappings.')}
                    onImportVaultBundle={(file) => void file.text().then(async (text) => {
                      await flushPendingTransformSaves();
                      const prevMappings = vaultSnapshotRef.current.mappings;
                      const result = await importVaultBundleDetailed(text);
                      vaultSnapshotRef.current = result.snapshot;
                      setVaultSnapshot(result.snapshot);
                      const store = useViewerStore.getState();
                      const affected = findComponentsAffectedByMappingChange(store.bomRows, prevMappings, result.snapshot.mappings, packageSpecById, store.boardSha256);
                      if (affected.length > 0 && viewerRef.current?.loaded) {
                        void viewerRef.current.refreshComponentModels(affected);
                      }
                      showToast(`Vault bundle imported: ${result.restoredModelIds.length} model binar${result.restoredModelIds.length === 1 ? 'y' : 'ies'} restored, ${result.missingModelIds.length} missing, ${result.skippedBinaries.length} skipped.`);
                    }).catch((err) => showToast(`Vault bundle import failed: ${err instanceof Error ? err.message : String(err)}`))}
                    onExportVaultBundle={() => { void flushPendingTransformSaves().then(() => { downloadTextFile(serializeVaultBundle(vaultSnapshotRef.current), 'pcb3d-model-vault.json', 'application/json'); showToast('Exported vault mapping bundle (metadata/mappings; binaries stay local).'); }); }}
                    onExportVaultBundleWithBinaries={() => {
                      void flushPendingTransformSaves().then(() => {
                        const snap = vaultSnapshotRef.current;
                        const estimate = estimateVaultBundleSize(snap, { includeBinaries: true });
                        if (estimate.requiresConfirmation) {
                          setVaultExportConfirm({
                            snapshot: snap,
                            warning: estimate.warning ?? 'Embedded bundle is large. Continue exporting?',
                          });
                          return;
                        }
                        void exportVaultBundle(snap, { includeBinaries: true }).then((result) => {
                          downloadTextFile(result.text, 'pcb3d-model-vault-embedded.json', 'application/json');
                          showToast(`Exported vault bundle with embedded model binaries (${(result.estimate.estimatedTotalBytes / 1048576).toFixed(1)} MB). Keep it private.`);
                        }).catch((err) => showToast(`Embedded bundle export failed: ${err instanceof Error ? err.message : String(err)}`));
                      });
                    }}
                    onExportSelectedVaultBundle={(modelIds) => { void flushPendingTransformSaves().then(() => { downloadTextFile(serializeSelectedVaultBundle(vaultSnapshotRef.current, { modelIds }), 'pcb3d-model-vault-selected.json', 'application/json'); showToast(`Exported ${modelIds.length} selected vault model(s) metadata/mappings.`); }); }}
                    onBulkDeleteVaultModels={(ids) => void vaultAction(bulkDeleteVaultModels(ids), `Deleted ${ids.length} vault model(s).`)}
                    onUpdateVaultModel={(id, patch) => void vaultAction(updateVaultModel(id, patch), 'Updated vault model metadata.')}
                    onToggleVaultMapping={(id, enabled) => void vaultAction(updateVaultMappingEnabled(id, enabled), enabled ? 'Vault mapping enabled.' : 'Vault mapping disabled.')}
                    onCloneVaultMapping={(mapping) => void vaultAction(saveVaultMapping(cloneVaultMapping(mapping)), 'Cloned vault mapping.')}
                    onDeleteVaultMapping={(id) => void vaultAction(deleteVaultMapping(id), 'Deleted vault mapping.')}
                    onBulkDeleteVaultMappings={(ids) => void vaultAction(bulkDeleteVaultMappings(ids), `Deleted ${ids.length} vault mapping(s).`)}
                    onCleanupVault={() => void flushPendingTransformSaves().then(() => cleanupVaultStorage({ deleteOrphanBlobs: true })).then((result) => {
                      const prevMappings = vaultSnapshotRef.current.mappings;
                      vaultSnapshotRef.current = result.snapshot;
                      setVaultSnapshot(result.snapshot);
                      const store = useViewerStore.getState();
                      const affected = findComponentsAffectedByMappingChange(store.bomRows, prevMappings, result.snapshot.mappings, packageSpecById, store.boardSha256);
                      if (affected.length > 0 && viewerRef.current?.loaded) {
                        void viewerRef.current.refreshComponentModels(affected);
                      }
                      showToast(`Vault cleanup: removed ${result.removedMappingIds.length} mapping(s), disabled ${result.disabledMappingIds.length}, ${result.orphanBlobIds.length} orphan blob(s).`);
                    }).catch((err) => showToast(`Vault cleanup failed: ${err instanceof Error ? err.message : String(err)}`))}
                    onAcknowledgeVerifierGroup={(groupKey, packageName) => { setVerifierWaivers(acknowledgePackageGroup(groupKey, { packageName })); showToast(`Acknowledged verifier conflicts for ${packageName}.`); }}
                    onClearVerifierWaiver={(groupKey) => { setVerifierWaivers(clearPackageGroupWaiver(groupKey)); showToast('Verifier waiver cleared.'); }}
                    onExportVerifier={(format) => {
                      const stamp = new Date().toISOString().slice(0, 10);
                      if (format === 'csv') downloadTextFile(exportModelDiagnosticsCsv(modelDiagnostics.groups), `package-verifier-${stamp}.csv`, 'text/csv');
                      else if (format === 'json') downloadTextFile(exportModelDiagnosticsJson(modelDiagnostics.groups, modelDiagnostics.summary), `package-verifier-${stamp}.json`, 'application/json');
                      else downloadTextFile(exportModelDiagnosticsMarkdown(modelDiagnostics.groups, modelDiagnostics.summary), `package-verifier-${stamp}.md`, 'text/markdown');
                      showToast(`Exported package verifier ${format.toUpperCase()}.`);
                    }}
                    accessoriesSlot={(
                      <UserAccessoriesSection
                        boardSha256={state.boardSha256}
                        accessories={userAccessories.accessories}
                        selectedAccessoryId={userAccessories.selectedAccessoryId}
                        vaultModels={vaultSnapshot.models}
                        fitByAccessoryId={userAccessories.fitByAccessoryId}
                        accessoryPairFit={userAccessories.accessoryPairFit}
                        enclosureMaxZMm={userAccessories.enclosureMaxZMm}
                        onChangeEnclosureMaxZMm={userAccessories.setEnclosureMaxZMm}
                        heightEnvelope={userAccessories.heightEnvelope}
                        placementMode={userAccessories.placementMode}
                        onStartPlacement={userAccessories.startPlacement}
                        onCancelPlacement={userAccessories.cancelPlacement}
                        onFocusAccessory={userAccessories.focusAccessory}
                        ipcGeometry={state.ipcGeometry}
                        geometryIndex={state.geometryIndex}
                        modelBoundsMm={userAccessories.modelBoundsMm}
                        isolatedAccessoryId={userAccessories.isolatedAccessoryId}
                        onIsolateAccessory={userAccessories.setIsolatedAccessoryId}
                        undoDepth={userAccessories.undoDepth}
                        onUndoAccessories={userAccessories.handleUndoAccessories}
                        onFocusComponent={(id) => selectAndFocus(id, true)}
                        boardBomRows={state.bomRows}
                        anchorLookup={userAccessories.anchorLookup}
                        pendingAnchorRefDes={userAccessories.pendingAnchor?.refDes ?? null}
                        pendingAnchorSide={userAccessories.pendingAnchor?.side}
                        onConsumePendingAnchor={userAccessories.clearPendingAccessoryAnchor}
                        onCancelPendingAnchor={userAccessories.clearPendingAccessoryAnchor}
                        onChangeAccessories={userAccessories.handleChangeAccessories}
                        onSelectAccessory={userAccessories.setSelectedAccessoryId}
                        onUploadModelFiles={userAccessories.handleUploadAccessoryModels}
                        onExportAccessoriesPack={() => void userAccessories.handleExportAccessoriesPack()}
                        onImportAccessoriesPack={(file) => void userAccessories.handleImportAccessoriesPack(file)}
                        onToast={showToast}
                      />
                    )}
                    snapshotSlot={(
                      <BoardSnapshotSection
                        hasBoard={hasBoard}
                        boardSha256={state.boardSha256}
                        redactionEnabled={state.redactionEnabled}
                        snapshotSource={state.snapshotSource}
                        includeRawXmlInSnapshot={userAccessories.includeRawXmlInSnapshot}
                        onChangeIncludeRawXml={userAccessories.setIncludeRawXmlInSnapshot}
                        workspaceExportOpts={userAccessories.workspaceExportOpts}
                        onChangeWorkspaceExportOpts={userAccessories.setWorkspaceExportOpts}
                        snapshotFileInputRef={snapshotFileInputRef}
                        onExportSnapshot={() => void userAccessories.handleExportBoardSnapshot()}
                        onOpenSnapshotFile={(file) => void userAccessories.handleOpenBoardSnapshotZip(file)}
                      />
                    )}
                  />
                    )}
                  </StoreSlice>
                )}

                {state.activeTab === 'drc' && (
                  <div className="h-full overflow-y-auto" data-testid="design-checks-scroll">
                {state.activeTab === 'drc' && (
                  <StoreShallowSlice selector={(s) => ({
                    drcRunning: s.drcRunning,
                    drcProgress: s.drcProgress,
                    drcReport: s.drcReport,
                    drcActiveViolation: s.drcActiveViolation,
                  })}>
                    {({ drcRunning, drcProgress, drcReport, drcActiveViolation }) => (
                  <DrcPanel
                    boardName={state.boardName}
                    boardKey={state.boardSha256}
                    hasGeometry={Boolean(state.ipcGeometry)}
                    running={drcRunning}
                    progress={drcProgress}
                    report={drcReport}
                    activeViolationId={drcActiveViolation?.id ?? null}
                    onRunChecks={(cfg) => {
                      setDrcPinsHidden(false);
                      handleRunDrc(cfg);
                    }}
                    onCancelChecks={handleCancelDrc}
                    onSelectViolation={(v) => {
                      setDrcPinsHidden(false);
                      handleSelectDrcViolation(v);
                    }}
                    onFixWithRework={(v) => {
                      const mod = createDefaultReworkMod(reworkMods.length + 1, 'white-wire');
                      if (v.targetIds[0]) mod.fromTarget = v.targetIds[0];
                      if (v.targetIds[1]) mod.toTarget = v.targetIds[1];
                      if (v.xMm !== undefined && v.yMm !== undefined) {
                        mod.fromPt = { xMm: Number(v.xMm.toFixed(2)), yMm: Number(v.yMm.toFixed(2)) };
                      }
                      mod.notes = `DRC ${v.rule}: ${v.message}`;
                      handleChangeReworkMods([...reworkMods, mod]);
                      setActiveReworkModId(mod.id);
                      setReworkPickTarget(mod.fromTarget ? 'to' : 'from');
                      state.setActiveTab('rework');
                      showToast(`Created rework mod ${mod.label} from DRC ${v.rule}`);
                    }}
                    onIsolateLayer={isolateLayerByName}
                    onInspectNet={(netName) => {
                      setConnectivityFocus({ netName, token: Date.now() });
                      useViewerStore.getState().setActiveTab('connectivity');
                      showToast(`Opened ${netName} in Power & Graph.`);
                    }}
                    onRestoreLayers={() => applyLayerPreset('all-board')}
                    autoIsolateLayer={autoIsolateLayer}
                    onToggleAutoIsolateLayer={setAutoIsolateLayer}
                    drcPinsVisible={!drcPinsHidden}
                    onToggleDrcPins={(visible) => setDrcPinsHidden(!visible)}
                    onCreateFinding={(v) => {
                      setPendingFindingDraft({
                        title: `DRC ${v.rule}: ${v.message.slice(0, 80)}`,
                        description: `${v.message}${v.layerName ? ` (Layer: ${v.layerName})` : ''}${v.netName ? ` (Net: ${v.netName})` : ''}`,
                        severity: v.severity,
                        category: 'drc',
                        evidence: v.targetIds.slice(0, 3).map((id) => ({
                          kind: 'other',
                          label: id,
                          id,
                        })),
                      });
                      useViewerStore.getState().setActiveTab('review');
                      showToast('Drafted Review finding from DRC violation.');
                    }}
                    onCreateBatchFindings={(violations) => {
                      const uniqueIds = Array.from(new Set(violations.flatMap((v) => v.targetIds))).slice(0, 10);
                      const lines = violations.slice(0, 12).map((v, i) => `${i + 1}. [${v.severity.toUpperCase()}] ${v.rule}: ${v.message}`);
                      if (violations.length > 12) lines.push(`...and ${violations.length - 12} more.`);
                      setPendingFindingDraft({
                        title: `DRC Batch Audit (${violations.length} violation${violations.length === 1 ? '' : 's'})`,
                        description: lines.join('\n'),
                        severity: violations.some((v) => v.severity === 'error') ? 'error' : 'warning',
                        category: 'drc',
                        evidence: uniqueIds.map((id) => ({
                          kind: 'other',
                          label: id,
                          id,
                        })),
                      });
                      useViewerStore.getState().setActiveTab('review');
                      showToast(`Drafted Review finding for ${violations.length} DRC violation${violations.length === 1 ? '' : 's'}.`);
                    }}
                    onPinAnnotation={(v) => {
                      const targetId = v.targetIds[0];
                      if (!targetId) return;
                      const ann = {
                        id: `drc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        targetId,
                        targetLabel: v.netName || v.layerName || targetId,
                        title: `DRC ${v.rule}`,
                        note: v.message,
                        category: 'DFM' as const,
                        severity: (v.severity === 'error' ? 'critical' : 'warning') as 'critical' | 'warning',
                        status: 'open' as const,
                        anchor: 'top' as const,
                        createdAt: new Date().toISOString(),
                      };
                      handleUpdateAnnotations([ann, ...useViewerStore.getState().annotations]);
                      if (!useViewerStore.getState().showAnnotationWidgets) state.setShowAnnotationWidgets(true);
                      selectAndFocus(targetId, true);
                      showToast(`Pinned 3D annotation for DRC ${v.rule}.`);
                    }}
                    onToast={showToast}
                  />
                    )}
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'drc' && (
                  <Suspense fallback={null}>
                    <EmcPanel
                      settings={emcSettings}
                      onSettingsChange={setEmcSettings}
                      geometry={state.ipcGeometry}
                      stackup={state.ipcStackup}
                      boardName={state.boardName}
                      boardSha256={state.boardSha256 || null}
                      redactionEnabled={state.redactionEnabled}
                      removedRefDes={emcRemovedRefDes}
                      jumpers={emcJumpers}
                      result={emcResult}
                      runSignature={emcRunSignature}
                      activeFindingId={emcActiveFinding?.id ?? null}
                      onSelectFinding={setEmcActiveFinding}
                      onResultChange={(r, sig) => { setEmcResult(r); setEmcRunSignature(sig); }}
                      onFocusFinding={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Focus withheld while redaction is on (location is board geometry).');
                          return;
                        }
                        highlightNet(`net/${f.netName}`, f.netName, '#f59e0b');
                        const viewer = viewerRef.current;
                        if (viewer?.loaded) {
                          const bounds = viewer.getBoardBounds();
                          const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                          const diag = bounds
                            ? Math.hypot(bounds.max[0] - bounds.min[0],
                              bounds.max[2] - bounds.min[2]) : 0.2;
                          const lift = Math.min(0.12, Math.max(0.012, diag * 0.09));
                          const tx = f.xMm / 1000;
                          const tz = -f.yMm / 1000;
                          const layers = state.ipcGeometry?.conductorLayers ?? [];
                          const declaredSide = f.layerName != null
                            ? (state.ipcGeometry?.layerSides?.[f.layerName] ?? '')
                              .toUpperCase() : '';
                          const bottomSide = f.layerName != null
                            && declaredSide !== 'TOP'
                            && !(declaredSide === 'INTERNAL'
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName) > 0
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName)
                                < (state.ipcGeometry?.conductorLayers.length ?? 1) - 1)
                            && (declaredSide === 'BOTTOM'
                              || (layers.length > 1
                                && f.layerName === layers[layers.length - 1])
                              || /(^|[_\-.\s])bot(tom)?([_\-.\s]|$)|^b\./i
                                .test(f.layerName));
                          viewer.setCameraState(
                            { target: [tx, yCenter, tz],
                              position: [tx,
                                yCenter + (bottomSide ? -lift : lift),
                                tz + lift * 0.7] },
                            true,
                          );
                        }
                      }}
                      onPeekFinding={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Peek withheld while redaction is on (plane/net identity).');
                          return;
                        }
                        const layerName = f.referenceLayerName ?? f.layerName;
                        const netName = f.referenceNetName ?? f.netName;
                        if (!layerName) { showToast('No plane layer for this EMC finding.'); return; }
                        // Real pour extent when the reference pour is
                        // in the parsed geometry; estimated box else.
                        let areaMm2 = 0;
                        let bboxMm = { minX: f.xMm - 10, minY: f.yMm - 10,
                          maxX: f.xMm + 10, maxY: f.yMm + 10 };
                        let estimated = true;
                        for (const poly of state.ipcGeometry?.polygons ?? []) {
                          if (poly.isHole || poly.layerName !== layerName
                            || poly.net !== netName || poly.points.length < 3) continue;
                          let a = 0;
                          const bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
                          poly.points.forEach((pt, i) => {
                            const q = poly.points[(i + 1) % poly.points.length];
                            a += pt.x * q.y - q.x * pt.y;
                            bb.minX = Math.min(bb.minX, pt.x); bb.maxX = Math.max(bb.maxX, pt.x);
                            bb.minY = Math.min(bb.minY, pt.y); bb.maxY = Math.max(bb.maxY, pt.y);
                          });
                          if (Math.abs(a) / 2 > areaMm2) {
                            areaMm2 = Math.abs(a) / 2; bboxMm = bb; estimated = false;
                          }
                        }
                        planePeek.toggle({
                          layerName, netName,
                          areaMm2: areaMm2 || 10000, estimated, bboxMm,
                        });
                      }}
                      onCreateFinding={(f) => {
                        setPendingFindingDraft(state.redactionEnabled ? {
                          title: `EMC ${f.category}`,
                          description: 'EMC finding detail withheld (redaction on). Re-run unredacted for evidence.',
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'emc',
                          evidence: [],
                        } : {
                          title: `EMC ${f.category}: ${f.netName}`,
                          description: `${f.evidence} ${f.suggestion}`,
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'emc',
                          evidence: [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
                        });
                        useViewerStore.getState().setActiveTab('review');
                        showToast('Drafted Review finding from EMC audit.');
                      }}
                      onAddItinerary={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Itinerary stop withheld while redaction is on (stop stores the net name).');
                          return;
                        }
                        let added = 0;
                        setVerificationItinerary((prev) => {
                          const result = appendItineraryStops(prev, [
                            createItineraryStop({
                              id: nextItineraryStopId(prev),
                              kind: 'net', spec: f.netName, label: f.netName,
                            }),
                          ]);
                          added = result.added;
                          return result.itinerary;
                        });
                        if (!added) { showToast('Itinerary is full.'); return; }
                        setConnectivitySubTab('verify');
                        state.setActiveTab('connectivity');
                        showToast(`Added itinerary stop ${f.netName}.`);
                      }}
                      onToast={showToast}
                    />
                  </Suspense>
                )}

                {state.activeTab === 'drc' && (
                  <Suspense fallback={null}>
                    <PdnPanel
                      settings={pdnSettings}
                      onSettingsChange={setPdnSettings}
                      geometry={state.ipcGeometry}
                      boardName={state.boardName}
                      boardSha256={state.boardSha256 || null}
                      redactionEnabled={state.redactionEnabled}
                      removedRefDes={emcRemovedRefDes}
                      result={pdnResult}
                      runSignature={pdnRunSignature}
                      activeFindingId={pdnActiveFinding?.id ?? null}
                      onSelectFinding={setPdnActiveFinding}
                      onResultChange={(r, sig) => setPdnResultState(r ? {
                        result: r, signature: sig,
                        geo: state.ipcGeometry, sha: state.boardSha256,
                      } : null)}
                      boardKey={pdnBoardSettingsKey}
                      onFocusFinding={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Focus withheld while redaction is on (location is board geometry).');
                          return;
                        }
                        highlightNet(`net/${f.netName}`, f.netName, '#f59e0b');
                        const viewer = viewerRef.current;
                        if (viewer?.loaded) {
                          const bounds = viewer.getBoardBounds();
                          const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                          const diag = bounds
                            ? Math.hypot(bounds.max[0] - bounds.min[0],
                              bounds.max[2] - bounds.min[2]) : 0.2;
                          const lift = Math.min(0.12, Math.max(0.012, diag * 0.09));
                          const tx = f.xMm / 1000;
                          const tz = -f.yMm / 1000;
                          const layers = state.ipcGeometry?.conductorLayers ?? [];
                          const declaredSide = f.layerName != null
                            ? (state.ipcGeometry?.layerSides?.[f.layerName] ?? '')
                              .toUpperCase() : '';
                          const bottomSide = f.layerName != null
                            && declaredSide !== 'TOP'
                            && !(declaredSide === 'INTERNAL'
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName) > 0
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName)
                                < (state.ipcGeometry?.conductorLayers.length ?? 1) - 1)
                            && (declaredSide === 'BOTTOM'
                              || (layers.length > 1
                                && f.layerName === layers[layers.length - 1])
                              || /(^|[_\-.\s])bot(tom)?([_\-.\s]|$)|^b\./i
                                .test(f.layerName));
                          viewer.setCameraState(
                            { target: [tx, yCenter, tz],
                              position: [tx,
                                yCenter + (bottomSide ? -lift : lift),
                                tz + lift * 0.7] },
                            true,
                          );
                        }
                      }}
                      onPeekFinding={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Peek withheld while redaction is on (plane/net identity).');
                          return;
                        }
                        if (!f.layerName) { showToast('No plane layer for this PDN finding.'); return; }
                        let areaMm2 = 0;
                        let bboxMm = { minX: f.xMm - 10, minY: f.yMm - 10,
                          maxX: f.xMm + 10, maxY: f.yMm + 10 };
                        let estimated = true;
                        // Prefer the pour containing the finding;
                        // fall back to the nearest pour (estimated),
                        // never an unrelated largest pour.
                        let bestScore = Infinity;
                        for (const poly of state.ipcGeometry?.polygons ?? []) {
                          if (poly.isHole || poly.layerName !== f.layerName
                            || poly.net !== f.netName || poly.points.length < 3) continue;
                          let a = 0;
                          const bb = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
                          poly.points.forEach((pt, i) => {
                            const q = poly.points[(i + 1) % poly.points.length];
                            a += pt.x * q.y - q.x * pt.y;
                            bb.minX = Math.min(bb.minX, pt.x); bb.maxX = Math.max(bb.maxX, pt.x);
                            bb.minY = Math.min(bb.minY, pt.y); bb.maxY = Math.max(bb.maxY, pt.y);
                          });
                          const contains = f.xMm >= bb.minX && f.xMm <= bb.maxX
                            && f.yMm >= bb.minY && f.yMm <= bb.maxY
                            && (() => {
                              // Ray-cast containment (inline: importing
                              // the predicates module bloats entry JS).
                              let inside = false;
                              const pts = poly.points;
                              for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                                const xi = pts[i].x; const yi = pts[i].y;
                                const xj = pts[j].x; const yj = pts[j].y;
                                if ((yi > f.yMm) !== (yj > f.yMm)
                                  && f.xMm < ((xj - xi) * (f.yMm - yi)) / (yj - yi) + xi) {
                                  inside = !inside;
                                }
                              }
                              return inside;
                            })();
                          const centerDist = Math.hypot(
                            (bb.minX + bb.maxX) / 2 - f.xMm,
                            (bb.minY + bb.maxY) / 2 - f.yMm);
                          const score = contains ? centerDist : 1e6 + centerDist;
                          if (score < bestScore) {
                            bestScore = score;
                            areaMm2 = Math.abs(a) / 2; bboxMm = bb;
                            estimated = !contains;
                          }
                        }
                        planePeek.toggle({
                          layerName: f.layerName, netName: f.netName,
                          areaMm2: areaMm2 || 10000, estimated, bboxMm,
                        });
                      }}
                      onCreateFinding={(f) => {
                        setPendingFindingDraft(state.redactionEnabled ? {
                          title: `PDN ${f.category}`,
                          description: 'PDN finding detail withheld (redaction on). Re-run unredacted for evidence.',
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'electrical',
                          evidence: [],
                        } : {
                          title: `PDN ${f.category}: ${f.netName}`,
                          description: `${f.evidence} ${f.suggestion}`,
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'electrical',
                          evidence: [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
                        });
                        useViewerStore.getState().setActiveTab('review');
                        showToast('Drafted Review finding from PDN audit.');
                      }}
                      onAddItinerary={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Itinerary stop withheld while redaction is on (stop stores the net name).');
                          return;
                        }
                        let added = 0;
                        setVerificationItinerary((prev) => {
                          const result = appendItineraryStops(prev, [
                            createItineraryStop({
                              id: nextItineraryStopId(prev),
                              kind: 'net', spec: f.netName, label: f.netName,
                            }),
                          ]);
                          added = result.added;
                          return result.itinerary;
                        });
                        if (!added) { showToast('Itinerary is full.'); return; }
                        setConnectivitySubTab('verify');
                        state.setActiveTab('connectivity');
                        showToast(`Added itinerary stop ${f.netName}.`);
                      }}
                      onToast={showToast}
                    />
                  </Suspense>
                )}

                {state.activeTab === 'drc' && (
                  <Suspense fallback={null}>
                    <TestcovPanel
                      settings={testcovSettings}
                      onSettingsChange={setTestcovSettings}
                      geometry={state.ipcGeometry}
                      boardName={state.boardName}
                      boardSha256={state.boardSha256 || null}
                      redactionEnabled={state.redactionEnabled}
                      removedRefDes={emcRemovedRefDes}
                      result={testcovResult}
                      runSignature={testcovRunSignature}
                      activeFindingId={testcovActiveFinding?.id ?? null}
                      onSelectFinding={setTestcovActiveFinding}
                      onResultChange={(r, sig) => setTestcovResultState(r ? {
                        result: r, signature: sig,
                        geo: state.ipcGeometry, sha: state.boardSha256,
                      } : null)}
                      boardKey={testcovBoardSettingsKey}
                      onFocusFinding={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Focus withheld while redaction is on (location is board geometry).');
                          return;
                        }
                        if (f.netName !== '(board)') {
                          highlightNet(`net/${f.netName}`, f.netName, '#38bdf8');
                        }
                        const viewer = viewerRef.current;
                        if (viewer?.loaded) {
                          const bounds = viewer.getBoardBounds();
                          const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                          const diag = bounds
                            ? Math.hypot(bounds.max[0] - bounds.min[0],
                              bounds.max[2] - bounds.min[2]) : 0.2;
                          const lift = Math.min(0.12, Math.max(0.012, diag * 0.09));
                          const tx = f.xMm / 1000;
                          const tz = -f.yMm / 1000;
                          const layers = state.ipcGeometry?.conductorLayers ?? [];
                          const declaredSide = f.layerName != null
                            ? (state.ipcGeometry?.layerSides?.[f.layerName] ?? '')
                              .toUpperCase() : '';
                          const bottomSide = f.layerName != null
                            && declaredSide !== 'TOP'
                            && !(declaredSide === 'INTERNAL'
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName) > 0
                              && (state.ipcGeometry?.conductorLayers ?? [])
                                .indexOf(f.layerName)
                                < (state.ipcGeometry?.conductorLayers.length ?? 1) - 1)
                            && (declaredSide === 'BOTTOM'
                              || (layers.length > 1
                                && f.layerName === layers[layers.length - 1])
                              || /(^|[_\-.\s])bot(tom)?([_\-.\s]|$)|^b\./i
                                .test(f.layerName));
                          viewer.setCameraState(
                            { target: [tx, yCenter, tz],
                              position: [tx,
                                yCenter + (bottomSide ? -lift : lift),
                                tz + lift * 0.7] },
                            true,
                          );
                        }
                      }}
                      onCreateFinding={(f) => {
                        setPendingFindingDraft(state.redactionEnabled ? {
                          title: `Test coverage ${f.category}`,
                          description: 'Test coverage finding detail withheld (redaction on). Re-run unredacted for evidence.',
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'electrical',
                          evidence: [],
                        } : {
                          title: `Test coverage ${f.category}: ${f.netName}`,
                          description: `${f.evidence} ${f.suggestion}`,
                          severity: f.severity === 'severe' ? 'major' : f.severity === 'warning' ? 'minor' : 'info',
                          category: 'electrical',
                          evidence: f.netName === '(board)' ? []
                            : [{ kind: 'other', label: f.netName, id: `net/${f.netName}` }],
                        });
                        useViewerStore.getState().setActiveTab('review');
                        showToast('Drafted Review finding from test coverage audit.');
                      }}
                      onAddItinerary={(f) => {
                        if (state.redactionEnabled) {
                          showToast('Itinerary stop withheld while redaction is on (stop stores the net name).');
                          return;
                        }
                        if (f.netName === '(board)') {
                          showToast('Board-level finding has no net for an itinerary stop.');
                          return;
                        }
                        let added = 0;
                        setVerificationItinerary((prev) => {
                          const result = appendItineraryStops(prev, [
                            createItineraryStop({
                              id: nextItineraryStopId(prev),
                              kind: 'net', spec: f.netName, label: f.netName,
                            }),
                          ]);
                          added = result.added;
                          return result.itinerary;
                        });
                        if (!added) { showToast('Itinerary is full.'); return; }
                        setConnectivitySubTab('verify');
                        state.setActiveTab('connectivity');
                        showToast(`Added itinerary stop ${f.netName}.`);
                      }}
                      onToast={showToast}
                    />
                  </Suspense>
                )}
                  </div>
                )}

                {state.activeTab === 'diff' && (
                  <StoreShallowSlice selector={(s) => ({
                    diffRunning: s.diffRunning,
                    diffReport: s.diffReport,
                    diffHighlight3d: s.diffHighlight3d,
                  })}>
                    {({ diffRunning, diffReport, diffHighlight3d }) => (
                  <BoardDiffPanel
                    revAName={state.boardName}
                    hasRevA={Boolean(state.ipcGeometry)}
                    running={diffRunning}
                    report={diffReport}
                    highlight3d={diffHighlight3d}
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
                    onCreateEcoFinding={(report) => {
                      const bomSummary = `BOM: +${report.summary.bomAdded} / −${report.summary.bomRemoved} / Δ${report.summary.bomModified}`;
                      const netSummary = `Nets: +${report.summary.netsAdded} / −${report.summary.netsRemoved} / Δ${report.summary.netsModified}`;
                      const sampleParts = report.bomDeltas.slice(0, 12).map((d) => `- [${d.status.toUpperCase()}] ${d.refDes}: ${d.detail}`);
                      setPendingFindingDraft({
                        title: `ECO Diff: ${state.boardName} (${bomSummary})`,
                        description: [bomSummary, netSummary, '', ...sampleParts].join('\n'),
                        severity: report.summary.bomRemoved > 0 || report.summary.netsRemoved > 0 ? 'major' : 'info',
                        category: 'eco',
                        evidence: report.bomDeltas.slice(0, 8).map((d) => ({
                          kind: 'component' as const,
                          label: d.refDes,
                          id: `cmp/${d.refDes}`,
                        })),
                      });
                      useViewerStore.getState().setActiveTab('review');
                      showToast('Drafted ECO Review finding from board diff.');
                    }}
                    onToast={showToast}
                  />
                    )}
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'conformance' && (
                  <ConformancePanel
                    boardName={state.boardName}
                    rawXmlName={state.rawXmlName}
                    rawOriginalXmlText={state.rawOriginalXmlText}
                    importReport={importReport}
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
                  <StoreShallowSlice selector={(s) => ({
                    selectionId: s.selection?.id ?? null,
                    highlightedNets: s.highlightedNets,
                  })}>
                    {({ selectionId, highlightedNets }) => (
                  <ConnectivityPanel
                    boardName={state.boardName}
                    boardKey={state.boardSha256}
                    nets={state.nets}
                    pins={state.pins}
                    bomRows={state.bomRows}
                    ipcGeometry={state.ipcGeometry}
                    ipcStackup={state.ipcStackup}
                    rawXml={state.rawOriginalXmlText}
                    highlightedNets={highlightedNets}
                    selectionId={selectionId}
                    focusNetName={connectivityFocus?.netName ?? null}
                    focusRequestToken={connectivityFocus?.token}
                    focusMode={connectivityFocus?.mode ?? 'net'}
                    xrayActive={state.xray}
                    planePeek={planePeek.controls}
                    removedComponentIds={effectiveRemovedIds}
                    removedRefDes={depopRemovedRefDes}
                    virtualJumpers={virtualJumpers}
                    liftedLeads={liftedLeads}
                    jumperDiagnostics={jumperResolution.diagnostics}
                    manualRemovedIds={depopRemovedIds}
                    reworkRemovedIds={reworkDnpSyncOn ? reworkDnpIds : EMPTY_ID_SET}
                    scenarioName={activeScenarioName}
                    whatIf={{
                      removedCount: effectiveRemovedIds.size,
                      dnpModCount: reworkDnpIds.size,
                      jumperModCount: jumperResolution.jumpers.length,
                      dnpSyncOn: reworkDnpSyncOn,
                      jumperSyncOn: reworkJumperSyncOn,
                      onToggleDnpSync: handleToggleReworkDnpSync,
                      onToggleJumperSync: handleToggleReworkJumperSync,
                      onOpenRework: () => state.setActiveTab('rework'),
                    }}
                    onRegisterRouteSnapshotExporter={registerRouteSnapshotExporter}
                    onShowPlanes={() => {
                      applyLayerPreset('planes');
                      showToast('Plane layers enabled for X-Ray inspection.');
                    }}
                    onHighlightNet={highlightNet}
                    onRemoveHighlight={removeNetHighlight}
                    onClearHighlights={clearAllHighlightsAndPeek}
                    onFocusElement={focusElement}
                    onSelectElement={(id) => selectAndFocus(id, false)}
                    onIsolateLayerNames={(layerNames) => {
                      isolateLayerNames(layerNames);
                      showToast(`Isolated ${layerNames.length} layer${layerNames.length === 1 ? '' : 's'} for net.`);
                    }}
                    onZoomToCopperIsland={(net, island) => {
                      highlightNet(net.id, net.name);
                      const viewer = viewerRef.current;
                      if (!viewer?.loaded) return;
                      const bounds = viewer.getBoardBounds();
                      const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
                      const layerSides = state.ipcGeometry?.layerSides ?? {};
                      const sideOf = (layer: string) =>
                        layerSides[layer]?.toUpperCase()
                        ?? (/\b(bot|bottom|b\.cu|back|solder)\b/i.test(layer) ? 'BOTTOM' : undefined);
                      const approachSign: 1 | -1 =
                        island.layers.length > 0
                        && island.layers.every((l) => sideOf(l) === 'BOTTOM')
                          ? -1
                          : 1;
                      const pose = poseForBoardBboxMm(island.bboxMm, yCenter, approachSign);
                      if (!pose) return;
                      viewer.setCameraState(pose, true);
                      showToast(
                        `Zoomed to copper island ${island.index} of ${net.name}`
                        + ` (${island.layers.join(', ') || 'layer unknown'})`,
                      );
                    }}
                    onCopperIslandOverlayChange={handleCopperIslandOverlayChange}
                    onRouteOverlayChange={handleRouteOverlayChange}
                    onRouteStepFocus={handleRouteStepFocus}
                    overlayPick={overlayPick}
                    onExportRouteSnapshot={captureRouteSnapshot}
                    onCaptureDiffView={captureDiffView}
                    itinerary={verificationItinerary}
                    onItineraryChange={setVerificationItinerary}
                    reworkMods={reworkMods}
                    onCaptureItineraryView={captureItineraryView}
                    initialSubTab={connectivitySubTab}
                    onSubTabChange={setConnectivitySubTab}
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
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'review' && (
                  <StoreShallowSlice selector={(s) => ({
                    drcReport: s.drcReport,
                    diffReport: s.diffReport,
                    selection: s.selection,
                  })}>
                    {({ drcReport, diffReport, selection }) => (
                  <ReviewTabView
                    key={state.session.id}
                    boardName={state.boardName}
                    boardSha256={state.boardSha256}
                    bomRows={state.bomRows}
                    nets={state.nets}
                    pins={state.pins}
                    ipcGeometry={state.ipcGeometry}
                    rawOriginalXmlText={state.rawOriginalXmlText}
                    stackupSanitization={state.stackupSanitization}
                    drcReport={drcReport}
                    diffReport={diffReport}
                    modelGroups={modelDiagnostics.groups}
                    selection={selection ? { id: selection.id, label: String(selection.properties?.name ?? selection.properties?.refDes ?? selection.id), kind: selection.kind } : null}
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
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'rework' && (
                  <StoreSlice selector={(s) => s.selection}>
                    {(selection) => {
                      const selTgt = computeSelectedSectionTarget(selection);
                      return (
                  <ReworkPanel
                    key={state.session.id}
                    boardName={state.boardName}
                    boardSha256={state.boardSha256}
                    mods={reworkMods}
                    activeModId={activeReworkModId}
                    onChangeMods={handleChangeReworkMods}
                    onSelectActiveMod={setActiveReworkModId}
                    pins={state.pins}
                    bomRows={state.bomRows}
                    geometryIndex={state.geometryIndex}
                    ipcGeometry={state.ipcGeometry}
                    obstacles={reworkObstacles}
                    keepOverlayVisible={keepReworkOverlayVisible}
                    onToggleKeepOverlayVisible={setKeepReworkOverlayVisible}
                    dnpSyncOn={reworkDnpSyncOn}
                    onToggleDnpSync={handleToggleReworkDnpSync}
                    dnpSyncCount={reworkDnpIds.size}
                    jumperSyncOn={reworkJumperSyncOn}
                    onToggleJumperSync={handleToggleReworkJumperSync}
                    jumperDiagnostics={jumperResolution.diagnostics}
                    jumperResolvedCount={jumperResolution.jumpers.length}
                    whatIfActive={effectiveRemovedIds.size > 0
                      || virtualJumpers.length > 0
                      || liftedLeads.length > 0}
                    initialSubTab={reworkSubTab}
                    onSubTabChange={setReworkSubTab}
                    onOpenChanges={() => {
                      setConnectivityFocus((prev) => ({
                        netName: '',
                        token: (prev?.token ?? 0) + 1,
                        mode: 'changes',
                      }));
                      state.setActiveTab('connectivity');
                    }}
                    onCapture3DView={() => captureRework3DView(viewerRef.current)}
                    onAutoCaptureAllMods={() => autoCaptureReworkMods(
                      viewerRef.current,
                      reworkMods,
                      reworkRenderNowRef.current,
                    )}
                    selectedTargetId={selection?.id ?? null}
                    selectedTargetPtMm={
                      selTgt
                        ? { xMm: Number((selTgt.worldCenter[0] * 1000).toFixed(2)), yMm: Number((-selTgt.worldCenter[2] * 1000).toFixed(2)) }
                        : null
                    }
                    pickingTarget={reworkPickTarget}
                    onSetPickingTarget={setReworkPickTarget}
                    onFocusElement={focusElement}
                    onPushToReview={(mod) => {
                      const res = evaluateReworkCompliance(mod);
                      const compTxt = mod.components.length
                        ? ` Added parts: ${mod.components.map((c) => `${c.refDes} ${c.value} (${c.partNumber || 'MPN TBD'})`).join(', ')}.`
                        : '';
                      setPendingFindingDraft({
                        title: `Board Mod / Rework: ${mod.label} (${mod.kind})`,
                        description: `From ${mod.fromTarget || `${mod.fromPt.xMm},${mod.fromPt.yMm}mm`} to ${mod.toTarget || `${mod.toPt.xMm},${mod.toPt.yMm}mm`} on ${mod.side}. Wire: ${res.wire.spec} (${res.route.totalWithSlackMm.toFixed(1)} mm cut length, min R ≥ ${res.wire.minBendRadiusMm.toFixed(1)} mm, ${res.route.bondPoints.length} bond point(s)). IPC status: ${res.status.toUpperCase()}.${compTxt}`,
                        severity: res.status === 'fail' ? 'error' : res.status === 'warn' ? 'warning' : 'info',
                        category: 'dfm',
                        evidence: [
                          ...(mod.fromTarget ? [{ kind: 'pin' as const, label: mod.fromTarget, id: mod.fromTarget }] : []),
                          ...(mod.toTarget ? [{ kind: 'pin' as const, label: mod.toTarget, id: mod.toTarget }] : []),
                        ],
                      });
                      state.setActiveTab('review');
                      showToast(`Sent ${mod.label} to Design Review / ECO`);
                    }}
                    onToast={showToast}
                  />
                      );
                    }}
                  </StoreSlice>
                )}

                {state.activeTab === 'present' && (
                  <StoreShallowSlice selector={(s) => ({ layers: s.layers, drcReport: s.drcReport })}>
                    {({ layers, drcReport }) => (
                  <PresentationTabView
                    key={state.session.id}
                    boardName={state.boardName}
                    boardSha256={state.boardSha256}
                    exportedBy={state.exportedBy}
                    functionMode={state.functionMode}
                    boardThicknessMm={state.boardThicknessMm}
                    bomRows={state.bomRows}
                    nets={state.nets}
                    pins={state.pins}
                    layers={layers}
                    geometryIndex={state.geometryIndex}
                    ipcGeometry={state.ipcGeometry}
                    ipcStackup={state.ipcStackup}
                    stackupSanitization={state.stackupSanitization}
                    packageSpecById={packageSpecById}
                    modelDiagnostics={modelDiagnostics}
                    drcReport={drcReport}
                    rawOriginalXmlText={state.rawOriginalXmlText}
                    rawXmlText={state.rawXmlText}
                    reworkMods={reworkMods}
                    getViewer={() => viewerRef.current}
                    onToast={showToast}
                  />
                    )}
                  </StoreShallowSlice>
                )}

                {state.activeTab === 'stats' && (
                  <StoreSlice selector={(s) => s.layers.length}>
                    {(layerCount) => (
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
                    layerCount={layerCount}
                    drillHoleCount={state.ipcGeometry?.holes.length ?? 0}
                    drillPadsRewritten={drillPadsRewritten}
                    drillNonPlated={drillNonPlated}
                    arcCount={state.ipcGeometry ? state.ipcGeometry.traces.reduce((n, t) => n + (t.isArc ? 1 : 0), 0) : 0}
                    polygonCount={state.ipcGeometry?.polygons?.length ?? 0}
                    stepCount={state.ipcGeometry?.steps?.length ?? 0}
                    steps={state.ipcGeometry?.steps}
                    conversion={state.conversion}
                    glbBytes={state.glbBytes}
                    geometryIndex={state.geometryIndex}
                    conversionDiagnostics={state.conversionDiagnostics}
                    rawXmlText={state.rawXmlText}
                    onToast={showToast}
                  />
                    )}
                  </StoreSlice>
                )}
              </Suspense>
              </ErrorBoundary>
        </WorkspaceInspector>
      </main>

      <ConnectedGlobalOverlays
        paletteOptions={paletteOptions}
        warningsPanelOpen={state.warningsPanelOpen}
        onCloseWarningsPanel={() => state.setWarningsPanelOpen(false)}
        conversionDiagnostics={state.conversionDiagnostics}
        rawXmlText={state.rawXmlText}
        commandPaletteOpen={state.commandPaletteOpen}
        onDispatchSuperCommand={dispatchSuperCommand}
        onCloseCommandPalette={() => state.setCommandPaletteOpen(false)}
        aboutOpen={state.aboutOpen}
        onCloseAbout={() => state.setAboutOpen(false)}
        tutorialActions={tutorialActions}
        vaultExportConfirm={vaultExportConfirm}
        onClearVaultExportConfirm={() => setVaultExportConfirm(null)}
        toasts={toasts}
        onDismissToast={dismissToastById}
        onToast={showToast}
      />
    </div>
  );
}
