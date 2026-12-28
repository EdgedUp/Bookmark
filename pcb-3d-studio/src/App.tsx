import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { useShallow } from 'zustand/shallow';
import { BoardViewer } from '@boardui/react';
import {
  OPTIONAL_ROLES,
  type BoardAppearanceOptions,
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
import { useCommandPaletteEntries } from './hooks/useCommandPaletteEntries';
import { useExportActions } from './hooks/useExportActions';
import { useModelPipeline } from './hooks/useModelPipeline';
import { useModelVault } from './hooks/useModelVault';
import { useShareStateRestore } from './hooks/useShareStateRestore';
import {
  loadPolarityOverrides,
  savePolarityOverrides,
  togglePolarityOverride,
  type PolarityOverridesMap,
} from './plugins/models/polarityOverrides';
import {
  Box,
  FolderOpen,
  Upload,
} from 'lucide-react';
import type { PendingFindingDraft } from './plugins/review/ReviewPanel';
import type { CopperIslandOverlayData } from './plugins/connectivity/connectivity';
import type { RouteOverlayStep } from './plugins/connectivity/routeOverlayOrchestration';
import type { CopperPathOverlayData } from './plugins/signals/CopperPathOverlay';
import type { PlaneSplitCrossing } from './plugins/signals/signalAnalyzer';
import { AppGlobalOverlays } from './components/AppGlobalOverlays';
import { BoardMiniMapHud } from './components/BoardMiniMapHud';
import { ElementDetailsCard } from './components/ElementDetailsCard';
import { FileProtocolNotice } from './components/FileProtocolNotice';
import { TopToolbar } from './components/TopToolbar';
import { ViewportDock } from './components/ViewportDock';
import { ViewportOverlays } from './components/ViewportOverlays';
import {
  buildReworkRoute,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  isExactPadOrViaTarget,
  isModPlaced,
  loadReworkMods,
  saveReworkMods,
  type ReworkMod,
} from './plugins/rework/reworkData';
import { Rework3DOverlay } from './plugins/rework/Rework3DOverlay';
import {
  addBondPointSeededWithVerdict,
  bondPointFromProjection,
  reprojectBondPoints,
} from './plugins/rework/reworkBondPoints';
import type { ReworkObstacle, ReworkTravelerSnapshot } from './plugins/rework/reworkRouting';
import { WorkspaceInspector } from './components/WorkspaceInspector';
import { WORKSPACES } from './config/workspaces';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
} from './core/conversionDiagnostics';
import type { GeometryBox } from './core/geometryIndex';
import { CAMERA_NAV_HELP, poseForBoardBboxMm, VIEWER_CAMERA_FOV_DEG } from './core/cameraNavigation';
import { onBoardStorageError } from './utils/boardStorage';
import {
  deriveBoardForbiddenTokens,
  registerActiveExportContextProvider,
} from './utils/exportGateway';
import { useViewportNavigation, type ContextMenuPayload } from './hooks/useViewportNavigation';
import { BUNDLED_SAMPLES } from './core/samples';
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
import { BomCrossProbePanel } from './plugins/bom/BomCrossProbePanel';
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
import { nextHighlightColor } from './plugins/search/commandIndex';
import type { ParsedSuperCommand } from './plugins/search/commandParser';
import { DEFAULT_APPEARANCE, useViewerStore } from './state/viewerStore';
import {
  copyResultToast,
  copyToClipboard,
  downloadBlobFile,
  downloadTextFile,
  formatElementCoordsMm,
  safeFileStem,
  type FormattedElementCoords,
} from './utils/exportPipeline';
import { applyPcbTheme, subscribeToThemeSync, togglePcbTheme, type PcbThemeMode } from './utils/themeSync';
import { decodeViewStateHash, type ShareableViewState } from './utils/urlState';

// Lazy-loaded secondary tabs, popovers, and modals to keep initial bundle lean.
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
const MeasurePanel = lazy(() =>
  import('./plugins/measure/MeasurePanel').then((m) => ({ default: m.MeasurePanel })),
);
const RuntimeModelsPanel = lazy(() =>
  import('./plugins/models/RuntimeModelsPanel').then((m) => ({ default: m.RuntimeModelsPanel })),
);
const DrcPanel = lazy(() =>
  import('./plugins/drc/DrcPanel').then((m) => ({ default: m.DrcPanel })),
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

function PanelFallback({ label = 'Loading panel…' }: { label?: string }) {
  return (
    <div className="flex h-full items-center justify-center p-4 text-xs text-slate-400">
      {label}
    </div>
  );
}

/**
 * Hover isolation (step 5): the only App-tree consumers of `hovered` live in
 * these small components, each subscribing to `hovered` (and only the other
 * fields it needs) directly. App itself subscribes via useShallow excluding
 * `hovered`, so a hover commit re-renders just the card / banner / measure
 * panel instead of the whole App tree. Combined with the settle-coalesced
 * commits in viewerStore (hoverCoalesce.ts), sweeping the pointer across the
 * board no longer re-renders App per element crossed.
 */

function MeasurePinBanner({ resolveLiveBox }: { resolveLiveBox: (id: string) => GeometryBox | null }) {
  const measureMode = useViewerStore((s) => s.measureMode);
  const pinMode = useViewerStore((s) => s.pinMode);
  const measureStartId = useViewerStore((s) => s.measureStartId);
  const measureEndId = useViewerStore((s) => s.measureEndId);
  const measureUnit = useViewerStore((s) => s.measureUnit);
  const hovered = useViewerStore((s) => s.hovered);

  const hoverSnapPreview = useMemo(() => {
    if (!measureMode || !measureStartId || measureEndId || !hovered) return null;
    if (hovered.id === measureStartId) return null;
    const hoveredComp =
      typeof hovered.properties?.component === 'string' ? hovered.properties.component : null;
    const startBox = resolveLiveBox(measureStartId);
    const endBox = resolveLiveBox(hovered.id) ?? (hoveredComp ? resolveLiveBox(hoveredComp) : null);
    if (!startBox || !endBox) return null;
    const m = computeMeasurement(measureStartId, hovered.id, startBox, endBox);
    const factor = measureUnit === 'mils' ? 1 / 0.0254 : 1;
    const u = measureUnit === 'mils' ? 'mil' : 'mm';
    const d = measureUnit === 'mils' ? 1 : 2;
    return `Preview → ${hovered.id}: XY ${(m.xyDistanceMm * factor).toFixed(d)} ${u} · 3D ${(m.euclideanMm * factor).toFixed(d)} ${u} · Clear ${(m.clearance3dMm * factor).toFixed(d)} ${u}`;
  }, [resolveLiveBox, hovered, measureEndId, measureMode, measureStartId, measureUnit]);

  if (!measureMode && !pinMode) return null;
  return (
    <div
      data-testid={measureMode && hoverSnapPreview ? 'measure-hover-preview' : undefined}
      className={`pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border bg-slate-950/90 px-3 py-1 text-[11px] font-medium shadow-lg ${
        measureMode && hoverSnapPreview
          ? 'border-cyan-400/80 text-cyan-200'
          : 'border-amber-400/70 text-amber-200'
      }`}
    >
      {measureMode
        ? hoverSnapPreview
          ? hoverSnapPreview
          : measureStartId && !measureEndId
            ? 'Measurement Mode: click second pin, pad, or component (Point B)'
            : 'Measurement Mode: click first pin, pad, or component (Point A)'
        : 'Click-to-Pin Mode: click any component, pin, or pad to target a review note'}
    </div>
  );
}

function HoverSelectionCard({
  hasBoard,
  onClose,
  onFocus,
  highlightNet,
  onCopyCoords,
}: {
  hasBoard: boolean;
  onClose: () => void;
  onFocus: (id: string) => void;
  highlightNet: (netId: string, netName: string, color?: string) => void;
  onCopyCoords: (coords: FormattedElementCoords, id: string) => void;
}) {
  const selection = useViewerStore((s) => s.selection);
  const hovered = useViewerStore((s) => s.hovered);
  const geometryIndex = useViewerStore((s) => s.geometryIndex);
  const nets = useViewerStore((s) => s.nets);
  const highlightedNets = useViewerStore((s) => s.highlightedNets);

  const cardInfo = selection ?? hovered;
  const cardCoords = useMemo<FormattedElementCoords | null>(() => {
    if (!cardInfo || !geometryIndex) return null;
    const compId =
      typeof cardInfo.properties?.component === 'string' ? cardInfo.properties.component : null;
    const box = geometryIndex.getBox(cardInfo.id) ?? (compId ? geometryIndex.getBox(compId) : null);
    return box ? formatElementCoordsMm(box) : null;
  }, [cardInfo, geometryIndex]);

  if (!cardInfo || !hasBoard) return null;
  return (
    <div className="pointer-events-none absolute bottom-16 left-3 z-10">
      <ElementDetailsCard
        info={cardInfo}
        isHovered={!selection && Boolean(hovered)}
        coords={cardCoords}
        onClose={onClose}
        onFocus={onFocus}
        onHighlightNet={(netId) => {
          const net = nets.find((n) => n.id === netId);
          const used = highlightedNets.map((h) => h.color);
          highlightNet(netId, net?.name ?? netId.replace(/^net\//, ''), nextHighlightColor(used));
          useViewerStore.getState().setActiveTab('nets');
        }}
        onStartPin={() => useViewerStore.getState().setActiveTab('annotations')}
        onMeasureFrom={(id) => {
          const store = useViewerStore.getState();
          store.setMeasureMode(true);
          store.setMeasurePoints(id, null, null);
          store.setActiveTab('measure');
        }}
        onCopyCoords={onCopyCoords}
      />
    </div>
  );
}

/** MeasurePanel with `hoveredId` subscribed here so App never reads hover. */
function MeasurePanelWithHover(props: Omit<ComponentProps<typeof MeasurePanel>, 'hoveredId'>) {
  const hoveredId = useViewerStore((s) => s.hovered?.id ?? null);
  return <MeasurePanel {...props} hoveredId={hoveredId} />;
}

export default function App() {
  const viewerRef = useRef<BoardViewerElement>(null);
  const viewportRef = useRef<HTMLElement>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuPayload | null>(null);
  useViewportNavigation({ viewportRef, viewerRef, onContextMenu: setContextMenu });
  const netHighlightDisposersRef = useRef<Map<string, () => void>>(new Map());
  const pendingXmlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const cinematicTimersRef = useRef<number[]>([]);
  const cinematicCancelRef = useRef<(() => void) | null>(null);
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
  const [themeMode, setThemeMode] = useState<PcbThemeMode>(() => applyPcbTheme());
  const [dragActive, setDragActive] = useState(false);
  const modelOutcomesRef = useRef(new Map<string, ComponentModelOutcome>());
  const modelDiagnosticsTimerRef = useRef<number | null>(null);
  const [modelDiagnosticsVersion, setModelDiagnosticsVersion] = useState(0);
  const bumpModelDiagnosticsVersion = useCallback(() => {
    setModelDiagnosticsVersion((v) => v + 1);
  }, []);
  const [pendingFindingDraft, setPendingFindingDraft] = useState<PendingFindingDraft | null>(null);
  const [connectivityFocus, setConnectivityFocus] = useState<{ netName: string; token: number } | null>(null);
  // Single overlay slot (route overlay M3): copper-island, copper-path
  // and route overlays are mutually exclusive. Publishing one unmounts
  // (disposes) the previous; a null clear only applies to its own kind
  // so a panel unmount cleanup cannot clobber a successor overlay.
  type OverlaySlot =
    | { kind: 'copper-island'; netId: string; netName: string; data: CopperIslandOverlayData }
    | { kind: 'copper-path'; data: CopperPathOverlayData }
    | { kind: 'route'; data: CopperPathOverlayData };
  const [overlaySlot, setOverlaySlot] = useState<OverlaySlot | null>(null);
  const copperIslandOverlay = overlaySlot?.kind === 'copper-island' ? overlaySlot : null;
  const copperPathOverlay = overlaySlot?.kind === 'copper-path' ? overlaySlot.data : null;
  const routeOverlay = overlaySlot?.kind === 'route' ? overlaySlot.data : null;
  const handleCopperPathOverlayChange = useCallback((data: CopperPathOverlayData | null) => {
    setOverlaySlot((prev) => {
      if (!data) return prev?.kind === 'copper-path' ? null : prev;
      return prev?.kind === 'copper-path' && prev.data === data
        ? prev : { kind: 'copper-path', data };
    });
  }, []);
  const handleRouteOverlayChange = useCallback((data: CopperPathOverlayData | null) => {
    setOverlaySlot((prev) => {
      if (!data) return prev?.kind === 'route' ? null : prev;
      return prev?.kind === 'route' && prev.data === data
        ? prev : { kind: 'route', data };
    });
  }, []);
  const handleCopperIslandOverlayChange = useCallback((
    payload: { netId: string; netName: string; data: CopperIslandOverlayData } | null,
  ) => {
    setOverlaySlot((prev) => {
      if (!payload) return prev?.kind === 'copper-island' ? null : prev;
      return prev?.kind === 'copper-island' && prev.data === payload.data
        && prev.netId === payload.netId
        ? prev : { kind: 'copper-island', ...payload };
    });
  }, []);
  const [drcPinsHidden, setDrcPinsHidden] = useState(false);
  const [qualityPreset, setQualityPreset] = useState<ModelQualityPreset>(() => loadPersistedQualityPreset());
  const [adaptiveQuality, setAdaptiveQuality] = useState<ResolvedModelQuality | null>(null);
  const [verifierWaivers, setVerifierWaivers] = useState<PackageVerifierWaiver[]>(() => loadPackageVerifierWaivers());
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

  // Everything except `hovered` (see hover-isolation components above);
  // the Omit type makes any future `state.hovered` read in App a compile
  // error, keeping hover commits from re-rendering the whole tree.
  const state = useViewerStore(
    useShallow((s) => {
      const { hovered, ...rest } = s;
      void hovered;
      return rest;
    }),
  );
  const hasBoard = Boolean(state.boardName);
  // Board/session change disposes any copper-island overlay (the panel
  // also turns its toggle off; this covers panel-unmounted board loads).
  useEffect(() => {
    setOverlaySlot(null);
  }, [state.boardSha256, state.session.id]);
  const [reworkMods, setReworkMods] = useState<ReworkMod[]>([]);
  const reworkRenderNowRef = useRef<(() => void) | null>(null);
  const [activeReworkModId, setActiveReworkModId] = useState<string | null>(null);
  const reworkBoardKey = state.boardSha256;
  useEffect(() => {
    const loaded = loadReworkMods(reworkBoardKey);
    setReworkMods(loaded);
    setActiveReworkModId(loaded[0]?.id ?? null);
  }, [reworkBoardKey]);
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
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (modelDiagnosticsTimerRef.current !== null) window.clearTimeout(modelDiagnosticsTimerRef.current);
      clearCinematicTimers();
    };
  }, [clearCinematicTimers]);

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
  const [polarityOverrides, setPolarityOverrides] = useState<PolarityOverridesMap>(() => loadPolarityOverrides());
  const polarityOverridesRef = useRef<PolarityOverridesMap>(polarityOverrides);
  polarityOverridesRef.current = polarityOverrides;
  const [planeCrossings, setPlaneCrossings] = useState<PlaneSplitCrossing[]>([]);
  const [showCrossingPins, setShowCrossingPins] = useState(true);
  const [activeCrossingKey, setActiveCrossingKey] = useState<string | null>(null);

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
  });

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

  /** Route step player focus: frame the leg bbox approaching from its
   *  TOP/BOTTOM side; element focus fallback when geometry is unknown. */
  const handleRouteStepFocus = useCallback((step: RouteOverlayStep) => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded) return;
    if (step.bboxMm) {
      const bounds = viewer.getBoardBounds();
      const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
      const pose = poseForBoardBboxMm(
        step.bboxMm, yCenter, step.side === 'BOTTOM' ? -1 : 1,
      );
      if (pose) {
        viewer.setCameraState(pose, true);
        return;
      }
    }
    if (step.elementId) focusElement(step.elementId);
  }, [focusElement]);

  const [splitCompareUrl, setSplitCompareUrl] = useState<string | null>(null);
  const bareBoardRef = useRef(false);
  const disableBareBoardRef = useRef<() => void>(() => {});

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
        if (shouldFocus && resolvedComp && bareBoardRef.current) {
          disableBareBoardRef.current();
          showToast('Exited Bare Board view to reveal selected component.');
        }
        useViewerStore.getState().setSelection(info, resolvedComp);
        if (id && shouldFocus) viewer.focus(id);
      } catch {
        // ignore unknown element
      }
    },
    [showToast],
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

  const [autoIsolateLayer, setAutoIsolateLayer] = useState(false);
  const autoIsolateLayerRef = useRef(autoIsolateLayer);
  autoIsolateLayerRef.current = autoIsolateLayer;

  const isolateLayerByName = useCallback(
    (layerName: string) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded || !layerName) return;
      const needle = layerName.trim().toLowerCase();
      const match =
        viewer.layers.find((l) => l.name.trim().toLowerCase() === needle) ??
        viewer.layers.find((l) => l.id.trim().toLowerCase() === needle || l.id.toLowerCase().endsWith(`/${needle}`));
      if (!match) return;
      for (const l of viewer.layers) {
        viewer.setLayerVisible(l.id, l.id === match.id || l.kind === 'drill');
      }
      useViewerStore.getState().setLayers(viewer.layers);
    },
    [],
  );

  const isolateLayerNames = useCallback(
    (layerNames: string[]) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded || layerNames.length === 0) return;
      const keys = new Set(layerNames.map((n) => n.trim().toLowerCase()));
      for (const l of viewer.layers) {
        const hit =
          l.kind === 'drill' ||
          keys.has(l.name.trim().toLowerCase()) ||
          keys.has(l.id.trim().toLowerCase());
        viewer.setLayerVisible(l.id, hit);
      }
      useViewerStore.getState().setLayers(viewer.layers);
    },
    [],
  );

  const {
    cancelPendingWorkers,
    resetDiffHighlightsRef,
    handleRunDrc,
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
    if (state.activeTab !== 'measure' && !state.measureMode) return null;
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
  }, [resolveLiveBox, state.activeTab, state.boardThicknessMm, state.bomRows, state.geometryIndex, state.ipcGeometry, state.measureMode, state.pins]);

  const { lighting, handleChangeLighting, resetLighting } = useBoardLighting(viewerRef);
  const {
    bareBoard,
    reapplyBareBoard,
    enableBareBoard,
    disableBareBoard,
    handleToggleBareBoard,
  } = useBareBoardView(viewerRef, state.boardSha256, state.modelsShown, showToast);
  bareBoardRef.current = bareBoard;
  disableBareBoardRef.current = disableBareBoard;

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
    reloadWithStackupMode,
    handleBoardLoad,
  } = useBoardLoader({
    viewerRef,
    pendingXmlRef,
    pendingShareStateRef,
    modelResolutionMsRef,
    isFileProtocol,
    onBeforeBoardLoad: handleBeforeBoardLoad,
    applyShareStateIfPending,
    showToast,
  });

  const handleBoardUnload = useCallback(() => {
    netHighlightDisposersRef.current.clear();
    resetDiffHighlightsRef();
    modelOutcomesRef.current.clear();
    setModelDiagnosticsVersion((v) => v + 1);
    clearSwapTimers();
    clearCinematicTimers();
  }, [clearCinematicTimers, clearSwapTimers, resetDiffHighlightsRef]);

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
    if (!state.measureMode) {
      clickPointRef.current = null;
      setMeasureOverlay(null);
    }
  }, [state.measureMode]);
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
      });
    }
    const targetLabel = usePackageScope ? comp.packageName : comp.refDes;
    showToast(
      next[key]
        ? `Flipped polarity / pin 1 for ${targetLabel} (${affectedIds.length} component${affectedIds.length === 1 ? '' : 's'}).`
        : `Restored polarity / pin 1 for ${targetLabel}.`,
    );
  }, [bareBoard, reapplyBareBoard, showToast]);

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

  const { handleExport, handleShareView } = useExportActions({
    viewerRef,
    themeMode,
    bareBoard,
    lightingPreset: lighting.preset,
    polarityOverridesRef,
    enableBareBoard,
    disableBareBoard,
    showToast,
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
          if (s.ipcGeometry) {
            void import('./plugins/drc/drcEngine').then(({ DRC_PRESETS }) => {
              handleRunDrc(DRC_PRESETS.standard.config);
            });
          }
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

  // Unified Ctrl+K commands index (built lazily only while palette is open).
  const commandEntries = useCommandPaletteEntries({
    open: state.commandPaletteOpen,
    viewerRef,
    bomRows: state.bomRows,
    nets: state.nets,
    pins: state.pins,
    layers: state.layers,
    packageSpecById,
    polarityOverridesRef,
    clearAllHighlights,
    focusElement,
    handleChangeLighting,
    handleRunDrc,
    handleShareView,
    handleToggleBareBoard,
    highlightNet,
    selectAndFocus,
    toggleLayer,
    showToast,
  });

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
    const ws = WORKSPACES[index];
    if (!ws) return;
    useViewerStore.getState().setActiveTab(ws.defaultTab);
  }, []);

  const handleStartCinematicTour = useCallback(() => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded) return;
    clearCinematicTimers();
    const b = viewer.getBoardBounds();
    const dims = b ? `${((b.max[0] - b.min[0]) * 1000).toFixed(1)} × ${((b.max[2] - b.min[2]) * 1000).toFixed(1)} mm, thickness ${((b.max[1] - b.min[1]) * 1000).toFixed(2)} mm` : 'dimensions unavailable';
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
  }, [clearCinematicTimers, showToast]);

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

  const selectedSectionTarget = useMemo(() => {
    if (!state.selection || !state.geometryIndex) return null;
    const compId =
      typeof state.selection.properties?.component === 'string'
        ? state.selection.properties.component
        : null;
    const box =
      state.geometryIndex.getBox(state.selection.id) ??
      (compId ? state.geometryIndex.getBox(compId) : null);
    if (!box) return null;
    return {
      label: state.selection.id,
      worldCenter: box.center as [number, number, number],
    };
  }, [state.geometryIndex, state.selection]);

  // Note: Rework wire Start/End/Waypoint placement is intentionally restricted to the
  // right-click context menu (or explicit "Use Sel" / pin picker controls) so normal
  // left-clicking on the 3D board never accidentally overwrites wire anchors.

  const activeDrcSectionTarget = useMemo(() => {
    const v = state.drcActiveViolation;
    if (!v || v.xMm === undefined || v.yMm === undefined) return null;
    const bounds = viewerRef.current?.loaded ? viewerRef.current.getBoardBounds() : null;
    const yCenter = bounds ? (bounds.min[1] + bounds.max[1]) / 2 : 0;
    return {
      label: `DRC ${v.rule} (${v.xMm.toFixed(1)}, ${v.yMm.toFixed(1)} mm)`,
      worldCenter: [v.xMm / 1000, yCenter, -v.yMm / 1000] as [number, number, number],
    };
  }, [state.drcActiveViolation]);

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
        hasBoard={hasBoard}
        themeMode={themeMode}
        featuresOpen={featuresOpen}
        onPickFile={(f) => void loadIpcFile(f)}
        onSelectSample={(s) => void loadSampleBoard(s)}
        onExport={handleExport}
        onExportStandalone={handleExportStandalone}
        onShareView={() => void handleShareView()}
        onOpenCommandPalette={() => state.setCommandPaletteOpen(true)}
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
        redactionEnabled={state.redactionEnabled}
        redactionClassification={state.redactionClassification}
        onSetRedactionPolicy={state.setRedactionPolicy}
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
              <ViewportOverlays
                annotations={state.annotations}
                showAnnotationWidgets={state.showAnnotationWidgets}
                onFocusAnnotation={(id) => selectAndFocus(id, true)}
                onToggleAnnotationStatus={(id) =>
                  handleUpdateAnnotations(
                    state.annotations.map((a) =>
                      a.id === id ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved' } : a,
                    ),
                  )
                }
                onDeleteAnnotation={(id) => handleUpdateAnnotations(state.annotations.filter((a) => a.id !== id))}
                measureStartId={state.measureStartId}
                measureEndId={state.measureEndId}
                activeMeasurement={state.activeMeasurement}
                measureUnit={state.measureUnit}
                drcViolations={state.drcReport?.violations ?? []}
                showDrcPins={!drcPinsHidden && Boolean(state.drcReport && state.drcReport.violations.length > 0) && (state.activeTab === 'drc' || state.drcActiveViolation !== null)}
                activeDrcViolationId={state.drcActiveViolation?.id ?? null}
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
                reworkMods={reworkMods}
                showReworkPins={state.activeTab === 'rework'}
                activeReworkModId={activeReworkModId}
                onSelectReworkMod={(id) => {
                  setActiveReworkModId(id);
                  state.setActiveTab('rework');
                }}
              />
            </BoardViewer>
          )}

          {featuresOpen && hasBoard && (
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
                onFocus={() => viewerRef.current?.focus(contextMenu.component.id)}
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
                  const key = `pcb3d-model-source:${pkg}`;
                  try { localStorage.setItem(key, source); } catch { /* ignore */ }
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
                      annotations: state.annotations,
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

          {/* Landing overlay before a board is loaded */}
          {!isFileProtocol && !hasBoard && !state.loading && (
            <div
              id="pcbEmptyState"
              className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
            >
              <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-slate-700/80 bg-slate-900/95 p-6 text-center shadow-2xl backdrop-blur">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-950/70 text-cyan-400">
                  <Box className="h-7 w-7" />
                </div>
                <h1 className="text-lg font-semibold tracking-tight text-slate-100">
                  3D IPC-2581 PCB Inspection Studio
                </h1>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                  Open an IPC-2581 <code>.xml</code>, <code>.cvg</code>, or <code>.glb</code> board
                  or drop it anywhere here. Parsing and 3D conversion run 100% locally in WebAssembly.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => document.getElementById('pcbFileInput')?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500 transition-colors"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Open Local File</span>
                  </button>
                  {BUNDLED_SAMPLES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      data-sample-btn={sample.id}
                      onClick={() => void loadSampleBoard(sample)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:border-cyan-500 hover:bg-slate-700 transition-colors"
                      title={sample.description}
                    >
                      {sample.name}{' '}
                      <span className="font-mono text-[10px] text-cyan-400">{sample.format}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-4 text-left sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-950/60 p-2">
                    <div className="text-[11px] font-semibold text-cyan-300">Explore</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      Parts, layers, stackup &amp; 3D models
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 p-2">
                    <div className="text-[11px] font-semibold text-cyan-300">Signals</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      Power trees, net paths &amp; impedance
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 p-2">
                    <div className="text-[11px] font-semibold text-cyan-300">Verify</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      DFM/ERC rules, measure &amp; rev diff
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/60 p-2">
                    <div className="text-[11px] font-semibold text-cyan-300">Review</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                      Sign-off, 3D pins &amp; slide decks
                    </div>
                  </div>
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
            <div className={`absolute left-1/2 z-20 w-80 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 p-3 text-xs shadow-2xl ${state.measureMode || state.pinMode ? 'top-12' : 'top-3'}`}>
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
          <HoverSelectionCard
            hasBoard={hasBoard}
            onClose={() => selectAndFocus(null)}
            onFocus={focusElement}
            highlightNet={highlightNet}
            onCopyCoords={handleCopyCoords}
          />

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
                      const bareShot = viewer.capturePng({ scale: 1 });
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
              <ViewportDock
                xray={state.xray}
                bareBoard={bareBoard}
                appearanceOpen={state.appearanceOpen}
                sectionOpen={state.sectionOpen}
                measureMode={state.measureMode}
                pinMode={state.pinMode}
                activeVisualCount={
                  state.highlightedNets.length +
                  (state.selection ? 1 : 0) +
                  (state.drcActiveViolation || (!drcPinsHidden && state.drcReport && state.activeTab === 'drc') ? 1 : 0) +
                  (activeCrossingKey ? 1 : 0) +
                  (state.diffHighlight3d ? 1 : 0) +
                  (state.xray ? 1 : 0) +
                  (bareBoard ? 1 : 0) +
                  (state.explodeFactor > 0.001 ? 1 : 0) +
                  (state.clippingPlane ? 1 : 0) +
                  (state.measureMode || state.measureStartId || state.measureEndId || measureOverlay ? 1 : 0) +
                  (state.pinMode ? 1 : 0) +
                  (state.layers.some((l) => !(l.role && OPTIONAL_ROLES.has(l.role)) && !l.visible) ? 1 : 0)
                }
                onClearVisuals={() => {
                  const s = useViewerStore.getState();
                  const cleared: string[] = [];
                  if (s.highlightedNets.length > 0) {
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
                  const next = !state.measureMode;
                  state.setMeasureMode(next);
                  if (next) state.setActiveTab('measure');
                }}
                onTogglePinMode={() => {
                  const next = !state.pinMode;
                  state.setPinMode(next);
                  if (next) state.setActiveTab('annotations');
                }}
              />
            </div>
          )}

          {/* Finish & Realism popover */}
          {state.appearanceOpen && (
            <Suspense fallback={null}>
              <AppearancePanel
                open={state.appearanceOpen}
                appearance={state.appearance}
                lighting={lighting}
                explodeFactor={state.explodeFactor}
                silkscreenLabelsVisible={state.silkscreenLabelsVisible}
                onChangeAppearance={handleChangeAppearance}
                onChangeLighting={handleChangeLighting}
                onChangeExplode={(f) => handleChangeExplode(f, false)}
                onToggleSilkscreenLabels={handleToggleSilkscreenLabels}
                onReset={handleResetAppearance}
                onClose={() => state.setAppearanceOpen(false)}
              />
            </Suspense>
          )}

          {/* Section & Explode popover */}
          {state.sectionOpen && (
            <Suspense fallback={null}>
              <SectionPanel
                open={state.sectionOpen}
                explodeFactor={state.explodeFactor}
                explodeAnimated={state.explodeAnimated}
                explodeOffsets={viewerRef.current?.loaded ? viewerRef.current.getExplodeOffsets() : []}
                clippingPlane={state.clippingPlane}
                boardBounds={
                  viewerRef.current?.loaded ? (viewerRef.current.getBoardBounds() as WorldBounds | null) : null
                }
                selectedTarget={selectedSectionTarget}
                activeDrcTarget={activeDrcSectionTarget}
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
            </Suspense>
          )}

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

          {copperIslandOverlay && (
            <Suspense fallback={null}>
              <CopperIslandOverlay
                key={`${state.session.id}:${copperIslandOverlay.netId}`}
                visible={hasBoard}
                data={copperIslandOverlay.data}
                boardThicknessMm={state.boardThicknessMm}
                conductorLayers={state.ipcGeometry?.conductorLayers ?? []}
                layerSides={state.ipcGeometry?.layerSides ?? {}}
                viewerLayers={state.layers}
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
            </Suspense>
          )}

          {(copperPathOverlay || routeOverlay) && (
            <Suspense fallback={null}>
              <CopperPathOverlay
                key={`${state.session.id}:${overlaySlot?.kind ?? ''}`}
                visible={hasBoard}
                data={(copperPathOverlay ?? routeOverlay)!}
                boardThicknessMm={state.boardThicknessMm}
                conductorLayers={state.ipcGeometry?.conductorLayers ?? []}
                layerSides={state.ipcGeometry?.layerSides ?? {}}
                viewerLayers={state.layers}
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
            </Suspense>
          )}

          <BoardMiniMapHud
            visible={hasBoard}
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
              state.drcActiveViolation?.xMm !== undefined && state.drcActiveViolation?.yMm !== undefined
                ? {
                    xMm: state.drcActiveViolation.xMm,
                    yMm: state.drcActiveViolation.yMm,
                    label: state.drcActiveViolation.rule,
                    color: state.drcActiveViolation.severity === 'error' ? '#f43f5e' : '#f59e0b',
                  }
                : null
            }
            selectedMarkerMm={
              selectedSectionTarget
                ? {
                    xMm: selectedSectionTarget.worldCenter[0] * 1000,
                    yMm: -selectedSectionTarget.worldCenter[2] * 1000,
                    label: selectedSectionTarget.label,
                  }
                : null
            }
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

        {/* Right 5-Workspace Activity Rail & Contextual Inspector Drawer */}
        <WorkspaceInspector
          key={state.session.id}
          activeTab={state.activeTab}
          sidebarOpen={state.sidebarOpen}
          onSelectTab={(tab) => state.setActiveTab(tab)}
          onToggleSidebar={(open) => state.setSidebarOpen(open ?? !state.sidebarOpen)}
          badges={{
            drcErrors: state.drcReport?.errorCount ?? 0,
            drcWarnings: state.drcReport?.warningCount ?? 0,
            highlightedNets: state.highlightedNets.length,
            openPins: state.annotations.filter((a) => a.status === 'open').length,
          }}
        >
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

              <Suspense fallback={<PanelFallback />}>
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
                  <MeasurePanelWithHover
                    boardName={state.boardName}
                    measureMode={state.measureMode}
                    unit={state.measureUnit}
                    snapFilter={state.measureSnapFilter}
                    snapIndex={snapIndex}
                    geometryIndex={state.geometryIndex}
                    pins={state.pins}
                    nets={state.nets}
                    startId={state.measureStartId}
                    endId={state.measureEndId}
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
                    onFocusClosestPair={(fromId, toId) => {
                      measurePairWithIds(fromId, toId);
                      focusElement(toId);
                    }}
                    onDeleteSaved={(id) => state.removeSavedMeasurement(id)}
                    onClearAll={() => state.clearSavedMeasurements()}
                    onToast={showToast}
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
                  />
                )}

                {state.activeTab === 'drc' && (
                  <DrcPanel
                    boardName={state.boardName}
                    boardKey={state.boardSha256}
                    hasGeometry={Boolean(state.ipcGeometry)}
                    running={state.drcRunning}
                    report={state.drcReport}
                    activeViolationId={state.drcActiveViolation?.id ?? null}
                    onRunChecks={(cfg) => {
                      setDrcPinsHidden(false);
                      handleRunDrc(cfg);
                    }}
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
                      handleUpdateAnnotations([ann, ...state.annotations]);
                      if (!state.showAnnotationWidgets) state.setShowAnnotationWidgets(true);
                      selectAndFocus(targetId, true);
                      showToast(`Pinned 3D annotation for DRC ${v.rule}.`);
                    }}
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
                    boardKey={state.boardSha256}
                    nets={state.nets}
                    pins={state.pins}
                    bomRows={state.bomRows}
                    ipcGeometry={state.ipcGeometry}
                    ipcStackup={state.ipcStackup}
                    rawXml={state.rawOriginalXmlText}
                    highlightedNets={state.highlightedNets}
                    selectionId={state.selection?.id ?? null}
                    focusNetName={connectivityFocus?.netName ?? null}
                    focusRequestToken={connectivityFocus?.token}
                    xrayActive={state.xray}
                    onShowPlanes={() => {
                      applyLayerPreset('planes');
                      showToast('Plane layers enabled for X-Ray inspection.');
                    }}
                    onHighlightNet={highlightNet}
                    onRemoveHighlight={removeNetHighlight}
                    onClearHighlights={clearAllHighlights}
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
                    drcReport={state.drcReport}
                    diffReport={state.diffReport}
                    modelGroups={modelDiagnostics.groups}
                    selection={state.selection ? { id: state.selection.id, label: String(state.selection.properties?.name ?? state.selection.properties?.refDes ?? state.selection.id), kind: state.selection.kind } : null}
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

                {state.activeTab === 'rework' && (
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
                    onCapture3DView={async () => {
                      const viewer = viewerRef.current;
                      if (!viewer?.loaded) return null;
                      const boardDataUrl = await viewer.capturePng();
                      if (!boardDataUrl) return null;
                      try {
                        const img = new Image();
                        await new Promise<void>((resolve, reject) => {
                          img.onload = () => resolve();
                          img.onerror = () => reject(new Error('load failed'));
                          img.src = boardDataUrl;
                        });
                        const out = document.createElement('canvas');
                        out.width = img.naturalWidth;
                        out.height = img.naturalHeight;
                        const ctx = out.getContext('2d');
                        if (!ctx) return null;
                        ctx.drawImage(img, 0, 0, out.width, out.height);
                        const rwCanvas = document.querySelector<HTMLCanvasElement>('[data-testid="rework-3d-canvas"]');
                        if (rwCanvas && rwCanvas.width > 0 && rwCanvas.height > 0) {
                          ctx.drawImage(rwCanvas, 0, 0, out.width, out.height);
                        }
                        return out.toDataURL('image/png');
                      } catch {
                        return null;
                      }
                    }}
                    onAutoCaptureAllMods={async () => {
                      const viewer = viewerRef.current;
                      if (!viewer?.loaded) return [];
                      const savedPose = viewer.getCameraState();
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
                            viewer.setCameraState(
                              {
                                target: [cx, yMid, cz],
                                position: [cx + dist * 0.2, yMid + sideSign * dist * 0.95, cz + dist * 0.62],
                              },
                              false,
                            );
                            await waitFrames();
                            reworkRenderNowRef.current?.();
                            const boardDataUrl = await viewer.capturePng();
                            if (!boardDataUrl) continue;
                            try {
                              const img = new Image();
                              await new Promise<void>((resolve, reject) => {
                                img.onload = () => resolve();
                                img.onerror = () => reject(new Error('load failed'));
                                img.src = boardDataUrl;
                              });
                              const out = document.createElement('canvas');
                              out.width = img.naturalWidth;
                              out.height = img.naturalHeight;
                              const ctx = out.getContext('2d');
                              if (!ctx) continue;
                              ctx.drawImage(img, 0, 0, out.width, out.height);
                              reworkRenderNowRef.current?.();
                              const rwCanvas = document.querySelector<HTMLCanvasElement>('[data-testid="rework-3d-canvas"]');
                              if (rwCanvas && rwCanvas.width > 0 && rwCanvas.height > 0) {
                                ctx.drawImage(rwCanvas, 0, 0, out.width, out.height);
                              }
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
                          viewer.setCameraState(savedPose, false);
                          await waitFrames();
                          reworkRenderNowRef.current?.();
                        }
                      }
                      return results;
                    }}
                    selectedTargetId={state.selection?.id ?? null}
                    selectedTargetPtMm={
                      selectedSectionTarget
                        ? {
                            xMm: Number((selectedSectionTarget.worldCenter[0] * 1000).toFixed(2)),
                            yMm: Number((-selectedSectionTarget.worldCenter[2] * 1000).toFixed(2)),
                          }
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
                )}

                {state.activeTab === 'present' && (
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
                    layers={state.layers}
                    geometryIndex={state.geometryIndex}
                    ipcGeometry={state.ipcGeometry}
                    ipcStackup={state.ipcStackup}
                    stackupSanitization={state.stackupSanitization}
                    packageSpecById={packageSpecById}
                    modelDiagnostics={modelDiagnostics}
                    drcReport={state.drcReport}
                    rawOriginalXmlText={state.rawOriginalXmlText}
                    rawXmlText={state.rawXmlText}
                    reworkMods={reworkMods}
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
              </Suspense>
        </WorkspaceInspector>
      </main>

      <AppGlobalOverlays
        warningsPanelOpen={state.warningsPanelOpen}
        onCloseWarningsPanel={() => state.setWarningsPanelOpen(false)}
        conversionDiagnostics={state.conversionDiagnostics}
        rawXmlText={state.rawXmlText}
        commandPaletteOpen={state.commandPaletteOpen}
        commandEntries={commandEntries}
        onDispatchSuperCommand={dispatchSuperCommand}
        onCloseCommandPalette={() => state.setCommandPaletteOpen(false)}
        aboutOpen={state.aboutOpen}
        onCloseAbout={() => state.setAboutOpen(false)}
        vaultExportConfirm={vaultExportConfirm}
        onClearVaultExportConfirm={() => setVaultExportConfirm(null)}
        toastMessage={state.toastMessage}
        onToast={showToast}
      />
    </div>
  );
}
