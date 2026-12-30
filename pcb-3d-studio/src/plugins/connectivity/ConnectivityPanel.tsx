import { recordRender } from '../../utils/renderPerf';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Crosshair, Download, Highlighter, Loader2, Network, Plus, Trash2, X, Zap,
} from 'lucide-react';
import {
  getCachedConnectivityMemo,
  getPendingConnectivityMemo,
  peekCachedConnectivityMemo,
  setCachedConnectivityMemo,
} from '../../core/analysisCache';
import { loadPersistedConnectivityGraph } from '../../core/analysisIdbCache';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { useViewerStore } from '../../state/viewerStore';
import {
  buildRouteOverlayData, buildRouteOverlayPlaceholderData,
  COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
  type CopperPathOverlayData, type CopperPathOverlayDepthMode,
  type CopperPathOverlayPickRequest,
} from '../signals/CopperPathOverlay';
import { sharedSignalsWorkerClient } from '../signals/signalsWorkerClient';
import { stampsEqual } from '../signals/signalsWorkerCore';
import {
  buildRouteOverlayAsync, nextRouteStepIndex, routeStepIndexForPathStep,
  shouldHandleRouteEscape,
  type RouteOverlayOutcome, type RouteOverlaySelection, type RouteOverlayStep,
} from './routeOverlayOrchestration';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import type { ConnectivityWorkerResponse } from './connectivity.worker';
import {
  createManagedWorker,
  type ManagedWorkerClient,
} from '../../utils/managedWorker';
import { yieldToMain } from '../../utils/asyncTask';
import {
  copyResultToast, copyToClipboard, downloadBlobFile, downloadTextFile, safeFileStem,
} from '../../utils/exportPipeline';
import { getActiveExportContext } from '../../utils/exportGateway';
import {
  buildRouteSnapshotModel, deriveRouteSnapshotTitle, exportRouteSnapshot,
  type RouteSnapshotCaptureResult, type RouteSnapshotModel,
  type RouteSnapshotSelectionKind,
} from './routeSnapshotExport';
import { isValidBoardKey, readBoardStorageJson, writeBoardStorageJson } from '../../utils/boardStorage';
import { nextHighlightColor } from '../search/commandIndex';
import {
  allLayers, buildAllPowerTrees, buildCopperIslandOverlay, buildPowerTreeFromRail,
  filterNets, findAlternatePaths,
  findPowerRailPaths, findPrimaryPowerInputRail,
  resolveEndpoint,
  serializeConnectivityJson, serializeConnectivityMarkdown, serializeGraphJson,
  serializeNetlistCsv, serializePinNetCsv,
  type ConnNet, type ConnectivityGraph, type CopperIsland, type CopperIslandOverlayData,
  type NetClass, type PathResult,
  type PowerTreeResult,
} from './connectivity';
import { PathTab, type RouteOverlayUiState } from './ConnectivityPathTab';
import type { PlanePeekControls } from '../signals/planePeek';
import { planeHopKey } from '../signals/planeFill';
import { GraphTab, NetsTab, type SortKey } from './ConnectivitySubTabs';
import { PowerTreeModal } from './PowerTreeModal';
import { hasActivePowerTree, virtualDepopImpactSummary } from '../bom/virtualDepop';
import type {
  JumperDiagnostic, LiftedLeadPin, VirtualJumper,
} from '../rework/reworkJumperSync';
import { useWhatIfDiffState } from './useWhatIfDiffState';
import type { WhatIfDiffExportModel } from './whatIfDiffExport';
import { WhatIfDiffTab } from './WhatIfDiffTab';
import { useVerificationItineraryState } from './useVerificationItineraryState';
import type { VerificationItineraryExportModel } from './verificationItineraryExport';
import { VerificationItineraryTab } from './VerificationItineraryTab';
import type { ReworkMod } from '../rework/reworkData';
import {
  emptyVerificationItinerary, type VerificationItinerary,
} from '../rework/verificationItinerary';
import { Tabs } from '../../components/ui/Tabs';
import {
  consumeSubTabEcho, createSubTabEchoGuard, recordSubTabEmission,
  resetSubTabEchoGuard, sanitizeSubTab,
} from '../../components/ui/navKeys';
import {
  planRailSnapshotExport, railRouteSelectionKey, waitForRailRouteReady,
} from './powerTreeRailActions';

export interface ConnectivityFindingDraft {
  title: string;
  description: string;
  severity: 'error' | 'warning' | 'info';
  category: string;
  evidence: Array<{ kind: string; label: string; id?: string }>;
}

export interface ConnectivityPanelProps {
  boardName: string;
  boardKey?: string;
  nets: NetSummary[];
  pins: PinSummary[];
  bomRows: BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup?: IpcStackupData | null;
  rawXml?: string | null;
  highlightedNets?: Array<{ netId: string; color: string }>;
  selectionId?: string | null;
  xrayActive?: boolean;
  onShowPlanes?: () => void;
  onHighlightNet: (netId: string, netName: string, color?: string) => void;
  onRemoveHighlight?: (netId: string) => void;
  onClearHighlights?: () => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onIsolateLayerNames?: (layerNames: string[]) => void;
  onZoomToCopperIsland?: (net: ConnNet, island: CopperIsland) => void;
  /** Island color overlay for the selected net; null disposes it. */
  onCopperIslandOverlayChange?: (
    payload: { netId: string; netName: string; data: CopperIslandOverlayData } | null,
  ) => void;
  /** Sequential 3D route overlay (logical / power tree); null disposes.
   *  App owns the single overlay slot: publishing this replaces any
   *  copper-island / copper-path overlay and vice versa. */
  onRouteOverlayChange?: (data: CopperPathOverlayData | null) => void;
  /** Camera-focus one route step from its TOP/BOTTOM side. */
  onRouteStepFocus?: (step: RouteOverlayStep) => void;
  /** Reverse 3D pick of a route leg (App token); activates its step. */
  overlayPick?: CopperPathOverlayPickRequest | null;
  /** Capture the live 3D view for a route snapshot export (App-owned viewer). */
  onExportRouteSnapshot?: (model: RouteSnapshotModel) => Promise<RouteSnapshotCaptureResult | null>;
  onCreateFinding?: (draft: ConnectivityFindingDraft) => void;
  onToast?: (msg: string) => void;
  focusNetName?: string | null;
  focusRequestToken?: number;
  /** 'power' = Trace Power: open Path tab in power mode rooted at
   *  focusNetName (net or refDes) and run the tree once graph is ready. */
  focusMode?: 'net' | 'power' | 'changes';
  /** Opt-in plane Peek controls (App-owned), forwarded to PathTab. */
  planePeek?: PlanePeekControls | null;
  /** Virtually removed (what-if) component ids; banned on query. */
  removedComponentIds?: ReadonlySet<string>;
  removedRefDes?: readonly string[];
  /** Resolved white-wire what-if jumpers (Stage 3B toggle ON in App);
   *  empty/absent = as-built queries. Identity change re-derives
   *  the active path/tree on the main thread like depop does. */
  virtualJumpers?: readonly VirtualJumper[];
  /** Lifted leads modeled while jumper sync is ON (empty = none). */
  liftedLeads?: readonly LiftedLeadPin[];
  jumperDiagnostics?: readonly JumperDiagnostic[];
  manualRemovedIds?: ReadonlySet<string>;
  reworkRemovedIds?: ReadonlySet<string>;
  /** Capture live 3D view with diff legend footer (App-owned). */
  onCaptureDiffView?: (
    model: WhatIfDiffExportModel,
  ) => Promise<RouteSnapshotCaptureResult | null>;
  /** App-owned verification itinerary (scenario embed); panel-local
   *  fallback when absent. */
  itinerary?: VerificationItinerary;
  onItineraryChange?: (next: VerificationItinerary) => void;
  /** All rework mods (coverage + endpoint import). */
  reworkMods?: readonly ReworkMod[];
  onCaptureItineraryView?: (
    model: VerificationItineraryExportModel,
  ) => Promise<RouteSnapshotCaptureResult | null>;
  /** Active what-if scenario name for snapshot/serializer banners. */
  scenarioName?: string | null;
  /** Batch 1A inline What-If bar: shown when removals, DNP mods or
   *  jumpers exist. Toggles are App-owned sync switches. */
  whatIf?: {
    removedCount: number;
    dnpModCount: number;
    jumperModCount: number;
    dnpSyncOn: boolean;
    jumperSyncOn: boolean;
    onToggleDnpSync: (on: boolean) => void;
    onToggleJumperSync: (on: boolean) => void;
    onOpenRework: () => void;
  } | null;
  /** Register the route-snapshot exporter for Ctrl+K (App-owned);
   *  called with null on unmount / no active route. */
  onRegisterRouteSnapshotExporter?: (
    fn: (() => void) | null,
    hasRoute: boolean,
  ) => void;
  /** Optional initial inner sub-tab restored from URL hash (#tab=connectivity&sub=...). */
  initialSubTab?: string | null;
  /** Notifies App when inner sub-tab changes (breadcrumbs + URL hash). */
  onSubTabChange?: (sub: string) => void;
}

type TabId = 'nets' | 'graph' | 'path' | 'changes' | 'verify' | 'checks' | 'saved';


interface SavedSet { name: string; netIds: string[]; createdAt: number }
interface Persisted { bookmarks: string[]; sets: SavedSet[] }


function loadPersisted(boardKey: string): Persisted {
  if (!isValidBoardKey(boardKey)) return { bookmarks: [], sets: [] };
  const parsed = readBoardStorageJson<Partial<Persisted>>('connectivity', boardKey, {
    legacyKey: `connectivity:${boardKey}`,
  });
  if (!parsed) return { bookmarks: [], sets: [] };
  return {
    bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.filter((x) => typeof x === 'string') : [],
    sets: Array.isArray(parsed.sets) ? parsed.sets.filter((s) => s && typeof s.name === 'string' && Array.isArray(s.netIds)) : [],
  };
}

export function ConnectivityPanel(props: ConnectivityPanelProps) {
  recordRender('ConnectivityPanel');
  const {
    boardName, boardKey, nets, pins, bomRows, ipcGeometry, ipcStackup = null, rawXml,
    highlightedNets = [], selectionId, onHighlightNet, onRemoveHighlight,
    onClearHighlights, onFocusElement, onSelectElement, onCreateFinding, onToast,
    focusNetName, focusRequestToken, focusMode = 'net',
  } = props;

  const effectiveBoardKey = boardKey ?? '';
  const emptyGraph = useMemo(
    () =>
      ({
        components: [],
        pins: [],
        nets: [],
        netById: new Map(),
        pinById: new Map(),
        componentById: new Map(),
        adjacency: new Map(),
        checks: [],
        analytics: {
          componentCount: 0,
          pinCount: 0,
          netCount: 0,
          connectedNetCount: 0,
          singlePinNetCount: 0,
          stubNetCount: 0,
          noConnectPinCount: 0,
          classCounts: {},
          layerUsage: {},
          topFanoutNets: [],
          longestNets: [],
          diffPairCount: 0,
          orphanPinCount: 0,
          estimatedCopperLengthMm: 0,
        },
        sources: {
          pinRecords: false,
          geometry: false,
          rawXml: false,
        },
      }) as unknown as ConnectivityGraph,
    [],
  );
  const [graph, setGraph] = useState<ConnectivityGraph>(emptyGraph);
  const [isBuilding, setIsBuilding] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [progressStage, setProgressStage] = useState('Starting connectivity worker…');
  const [cancelled, setCancelled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const connClientRef = useRef<
    ManagedWorkerClient<
      {
        nets: NetSummary[];
        pins: PinSummary[];
        bomRows: BomRow[];
        ipcGeometry: IpcBoardGeometry | null;
        rawXml: string | null;
      },
      ConnectivityWorkerResponse
    > | null
  >(null);
  const connReqIdRef = useRef(0);

  const cancelBuild = useCallback(() => {
    connReqIdRef.current += 1;
    connClientRef.current?.cancelAll('Connectivity build cancelled');
    setIsBuilding(false);
    setCancelled(true);
    setProgressStage('Cancelled');
  }, []);

  const retryBuild = useCallback(() => {
    setCancelled(false);
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!isBuilding) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isBuilding]);

  useEffect(() => {
    if (!nets.length) {
      connReqIdRef.current += 1;
      setGraph(emptyGraph);
      setIsBuilding(false);
      setCancelled(false);
      return;
    }
    const cacheKey = {
      boardKey: effectiveBoardKey,
      nets,
      pins,
      bomRows,
      ipcGeometry,
      rawXml: rawXml ?? null,
    };
    const cached = peekCachedConnectivityMemo(cacheKey);
    if (cached) {
      connReqIdRef.current += 1;
      setGraph(cached);
      setIsBuilding(false);
      setCancelled(false);
      return;
    }
    const reqId = ++connReqIdRef.current;
    setIsBuilding(true);
    setCancelled(false);
    setElapsedSec(0);
    let cancelledByEffect = false;
    const cleanupEffect = () => {
      cancelledByEffect = true;
      // Actually cancel the stale board's queued worker build instead of
      // only ignoring its response: cancelBoard terminates/recreates the
      // worker so the old graph cannot compute ahead of the new board.
      connClientRef.current?.cancelBoard(
        effectiveBoardKey,
        'Connectivity build superseded',
      );
    };

    const runSyncFallback = () => {
      if (cancelledByEffect || connReqIdRef.current !== reqId) return;
      // Worker unavailable: yield once so the progress UI paints and a
      // superseding board switch can cancel before the synchronous
      // graph build (which itself cannot be chunked and may block).
      setProgressStage('Building graph on main thread…');
      void yieldToMain().then(() => {
        if (cancelledByEffect || connReqIdRef.current !== reqId) return;
        setGraph(getCachedConnectivityMemo(cacheKey) ?? emptyGraph);
        setIsBuilding(false);
      });
    };

    const startWorker = () => {
      if (cancelledByEffect || connReqIdRef.current !== reqId) return;
      setProgressStage('Building graph in background worker…');
      if (!connClientRef.current) {
        connClientRef.current = createManagedWorker({
          createWorker: () =>
            new Worker(new URL('./connectivity.worker.ts', import.meta.url), {
              type: 'module',
            }),
          isProgress: (msg) => Boolean(msg.stage),
        });
      }
      void connClientRef.current
        .send(
          {
            nets,
            pins,
            bomRows,
            ipcGeometry,
            rawXml: rawXml ?? null,
          },
          [],
          (msg) => {
            if (!cancelledByEffect && connReqIdRef.current === reqId && msg.stage) {
              setProgressStage(msg.stage);
            }
          },
          { boardId: effectiveBoardKey },
        )
        .then((res) => {
          if (cancelledByEffect || connReqIdRef.current !== reqId) return;
          if (res.graph) {
            setCachedConnectivityMemo({ ...cacheKey, value: res.graph });
            setGraph(res.graph);
            setIsBuilding(false);
          } else {
            runSyncFallback();
          }
        })
        .catch(() => {
          if (cancelledByEffect || connReqIdRef.current !== reqId) return;
          runSyncFallback();
        });
    };

    const pending = getPendingConnectivityMemo(cacheKey);
    if (pending) {
      setProgressStage('Waiting for background board prewarm…');
      void pending.then((prewarmed) => {
        if (cancelledByEffect || connReqIdRef.current !== reqId) return;
        if (prewarmed) {
          setGraph(prewarmed);
          setIsBuilding(false);
          return;
        }
        startWorker();
      });
      return cleanupEffect;
    }

    setProgressStage('Checking saved browser cache…');
    void loadPersistedConnectivityGraph(effectiveBoardKey)
      .then((persisted) => {
        if (cancelledByEffect || connReqIdRef.current !== reqId) return;
        if (persisted) {
          setCachedConnectivityMemo({ ...cacheKey, value: persisted });
          setGraph(persisted);
          setIsBuilding(false);
          return;
        }
        startWorker();
      })
      .catch(() => {
        startWorker();
      });

    return cleanupEffect;
  }, [effectiveBoardKey, nets, pins, bomRows, ipcGeometry, rawXml, emptyGraph, retryNonce]);

  useEffect(() => {
    return () => {
      connClientRef.current?.dispose();
      connClientRef.current = null;
    };
  }, []);
  const layers = useMemo(() => allLayers(graph), [graph]);
  const storageKey = isValidBoardKey(boardKey) ? boardKey : '';

  const initialSub = sanitizeSubTab('connectivity', props.initialSubTab);
  const [tab, setTab] = useState<TabId>(() => (
    initialSub === 'power' ? 'path'
      : initialSub === 'graph' || initialSub === 'path' || initialSub === 'changes'
        || initialSub === 'verify'
        || initialSub === 'checks' || initialSub === 'saved' || initialSub === 'nets'
        ? initialSub
        : 'nets'
  ));
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState<NetClass | 'all'>('all');
  const [layerFilter, setLayerFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('fanout');
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [selectedNetId, setSelectedNetId] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [persistedState, setPersistedState] = useState<{ key: string; data: Persisted }>(() => ({
    key: storageKey,
    data: loadPersisted(storageKey),
  }));
  const persisted = persistedState.key === storageKey ? persistedState.data : loadPersisted(storageKey);
  const setPersisted = useCallback((updater: Persisted | ((prev: Persisted) => Persisted)) => {
    setPersistedState((prev) => {
      const base = prev.key === storageKey ? prev.data : loadPersisted(storageKey);
      const next = typeof updater === 'function' ? updater(base) : updater;
      return { key: storageKey, data: next };
    });
  }, [storageKey]);
  const [setName, setSetName] = useState('');
  const [redact, setRedact] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [pathFrom, setPathFrom] = useState('');
  const [pathTo, setPathTo] = useState('');
  const [pathMode, setPathMode] = useState<'logical' | 'power'>(
    () => (initialSub === 'power' ? 'power' : 'logical'),
  );
  const activeSubKey = tab === 'path' && pathMode === 'power' ? 'power' : tab;
  const onSubTabChange = props.onSubTabChange;
  // One-shot echo guard: a delayed parent echo (e.g. mount emitted
  // 'nets' right before focusRequestToken switched to 'changes') is
  // consumed once and never clobbers the tab, while a later genuine
  // external revisit of 'nets' is adopted.
  const subTabEchoRef = useRef(createSubTabEchoGuard());
  useEffect(() => {
    if (recordSubTabEmission(subTabEchoRef.current, activeSubKey)) {
      onSubTabChange?.(activeSubKey);
    }
  }, [activeSubKey, onSubTabChange]);
  // Adopt external sub-tab resets (board swap clears App state to
  // null) while mounted, ignoring stale echoes of our own reports.
  const prevInitialSubTabRef = useRef(props.initialSubTab);
  useEffect(() => {
    if (prevInitialSubTabRef.current === props.initialSubTab) return;
    prevInitialSubTabRef.current = props.initialSubTab;
    const next = sanitizeSubTab('connectivity', props.initialSubTab);
    if (next === null) {
      resetSubTabEchoGuard(subTabEchoRef.current);
      setTab('nets');
      setPathMode('logical');
      if (recordSubTabEmission(subTabEchoRef.current, 'nets')) {
        onSubTabChange?.('nets');
      }
    } else if (next !== activeSubKey && !consumeSubTabEcho(subTabEchoRef.current, next)) {
      if (next === 'power') {
        setTab('path');
        setPathMode('power');
      } else {
        setTab(next as TabId);
        if (next === 'path') setPathMode('logical');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.initialSubTab]);
  const [avoidRails, setAvoidRails] = useState(true);
  const [pathResults, setPathResults] = useState<PathResult[]>([]);
  const [treeDepth, setTreeDepth] = useState(4);
  const [voltageRailsOnly, setVoltageRailsOnly] = useState(true);
  const [powerTree, setPowerTree] = useState<PowerTreeResult | null>(null);
  const [powerTreeModalOpen, setPowerTreeModalOpen] = useState(false);
  const [graphDepth, setGraphDepth] = useState(2);
  const [collapseRails, setCollapseRails] = useState(true);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const searchRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useEffect(() => {
    setPersistedState((prev) => (prev.key === storageKey ? prev : { key: storageKey, data: loadPersisted(storageKey) }));
  }, [storageKey]);
  useEffect(() => {
    if (!storageKey || persistedState.key !== storageKey) return;
    const res = writeBoardStorageJson('connectivity', storageKey, persistedState.data);
    if (!res.ok && res.quotaExceeded) {
      onToast?.('Browser storage quota reached — connectivity bookmarks could not be saved.');
    }
  }, [onToast, persistedState, storageKey]);

  const selectedNet: ConnNet | null = selectedNetId ? graph.netById.get(selectedNetId) ?? null : null;

  // Copper-island color overlay: opt-in per selected net. Turning it on
  // recomputes membership from parsed geometry for that net only
  // (bounded payload, never persisted). Net/board change turns it off
  // so the previous overlay geometry is disposed, not carried over.
  const [copperIslandOverlayOn, setCopperIslandOverlayOn] = useState(false);
  useEffect(() => {
    setCopperIslandOverlayOn(false);
  }, [selectedNetId, effectiveBoardKey]);
  const copperIslandOverlayData = useMemo<CopperIslandOverlayData | null>(() => {
    if (!copperIslandOverlayOn || !selectedNet || !ipcGeometry) return null;
    if (selectedNet.physicalIslands === null || selectedNet.physicalIslands <= 1) return null;
    return buildCopperIslandOverlay(ipcGeometry, selectedNet.name);
  }, [copperIslandOverlayOn, selectedNet, ipcGeometry]);
  const onCopperIslandOverlayChange = props.onCopperIslandOverlayChange;
  useEffect(() => {
    if (!onCopperIslandOverlayChange) return;
    if (copperIslandOverlayOn && selectedNet && copperIslandOverlayData) {
      onCopperIslandOverlayChange({
        netId: selectedNet.id, netName: selectedNet.name, data: copperIslandOverlayData,
      });
    } else {
      onCopperIslandOverlayChange(null);
    }
    return () => onCopperIslandOverlayChange(null);
  }, [onCopperIslandOverlayChange, copperIslandOverlayOn, selectedNet, copperIslandOverlayData]);

  /* ------------------------------------------------ 3D route overlay (M3) */
  // Selection key: 'logical:<i>' | 'power-tree' | 'power-edge:<edgeIndex>'.
  const [routeSelectionKey, setRouteSelectionKey] = useState<string | null>(null);
  const [routeOutcome, setRouteOutcome] = useState<RouteOverlayOutcome | null>(null);
  const [routeStatus, setRouteStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeActiveStep, setRouteActiveStep] = useState(0);
  const [routeHoverStep, setRouteHoverStep] = useState<number | null>(null);
  const [routeDepthMode, setRouteDepthMode] =
    useState<CopperPathOverlayDepthMode>(COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE);
  const routeGenerationRef = useRef(0);
  const [routeSnapshotExporting, setRouteSnapshotExporting] = useState(false);
  const routeSnapshotExportingRef = useRef(false);
  // Live identity for an in-flight snapshot export: refreshed every render
  // so exportRouteSnapshot can detect a board/selection change mid-export.
  const routeSelectionKeyRef = useRef<string | null>(routeSelectionKey);
  routeSelectionKeyRef.current = routeSelectionKey;
  const routeOutcomeRef = useRef<RouteOverlayOutcome | null>(routeOutcome);
  routeOutcomeRef.current = routeOutcome;
  const routeStatusRef = useRef(routeStatus);
  routeStatusRef.current = routeStatus;
  const routeErrorRef = useRef<string | null>(routeError);
  routeErrorRef.current = routeError;
  // Which selection the current outcome was built for; a same-key
  // re-root must not let a stale outcome pass as the target rail's.
  const routeOutcomeKeyRef = useRef<string | null>(null);
  const powerTreeRef = useRef<PowerTreeResult | null>(powerTree);
  powerTreeRef.current = powerTree;
  const boardKeyRef = useRef<string | undefined>(boardKey);
  boardKeyRef.current = boardKey;
  const routeSessionId = useViewerStore((st) => st.session.id);
  const routeSessionIdRef = useRef<string | number | null>(routeSessionId);
  routeSessionIdRef.current = routeSessionId;
  const routeContentHash = useViewerStore((st) => st.session.contentHash);
  const routeStamp = useMemo(
    () => sharedSignalsWorkerClient().stampFor(routeSessionId, routeContentHash, ipcGeometry),
    [routeSessionId, routeContentHash, ipcGeometry],
  );
  const routeStampRef = useRef(routeStamp);
  routeStampRef.current = routeStamp;

  // Latest Peek controls for callbacks/effects without re-binding.
  const planePeekRef = useRef(props.planePeek ?? null);
  planePeekRef.current = props.planePeek ?? null;
  // Panel unmount (tab switch) ends Peek with layer restore.
  useEffect(() => () => {
    planePeekRef.current?.onClear();
  }, []);

  const clearRouteOverlay = useCallback(() => {
    // Route close / new route / board change ends Peek (restore;
    // App hook drops the snapshot instead when the board changed).
    planePeekRef.current?.onClear();
    routeGenerationRef.current += 1;
    setRouteSelectionKey(null);
    setRouteOutcome(null);
    routeOutcomeKeyRef.current = null;
    setRouteHoverStep(null);
    setRouteActiveStep(0);
  }, []);

  // Board change disposes the route (App slot also clears; this keeps
  // the panel toggle/player from pointing at the previous board).
  useEffect(() => { clearRouteOverlay(); }, [effectiveBoardKey, clearRouteOverlay]);

  const routeSelection = useMemo<RouteOverlaySelection | null>(() => {
    if (!routeSelectionKey) return null;
    if (routeSelectionKey === 'power-tree') {
      return powerTree?.found ? { kind: 'power-tree', tree: powerTree } : null;
    }
    if (routeSelectionKey.startsWith('logical:')) {
      const path = pathResults[Number(routeSelectionKey.slice('logical:'.length))];
      return path?.found ? { kind: 'logical', path } : null;
    }
    if (routeSelectionKey.startsWith('power-edge:') && powerTree?.found) {
      const edgeIndex = Number(routeSelectionKey.slice('power-edge:'.length));
      const edge = powerTree.edges[edgeIndex];
      if (!edge) return null;
      const depth = powerTree.nodes.find((n) => n.netId === edge.toNetId)?.depth ?? null;
      const parallelIndex = powerTree.edges
        .slice(0, edgeIndex)
        .filter((e) => e.fromNetId === edge.fromNetId && e.toNetId === edge.toNetId)
        .length;
      return { kind: 'power-edge', edge, depth, parallelIndex };
    }
    return null;
  }, [routeSelectionKey, pathResults, powerTree]);

  // Async orchestration: sequential queryPinPath through the shared
  // signals worker (topology cache reused), stamp + generation guard
  // drops stale completions. First query carries geometry to retain
  // the board context; later queries omit it and hit the cache.
  useEffect(() => {
    if (!routeSelection) return;
    const generation = ++routeGenerationRef.current;
    const stamp = routeStamp;
    const isCurrent = () => routeGenerationRef.current === generation
      && stampsEqual(routeStampRef.current, stamp);
    setRouteStatus('loading');
    setRouteError(null);
    setRouteOutcome(null);
    routeOutcomeKeyRef.current = null;
    setRouteActiveStep(0);
    setRouteHoverStep(null);
    let firstQuery = true;
    const pinRefFor = (pinKey: string) => {
      const pin = graph.pins.find((candidate) => candidate.key === pinKey);
      if (pin) return { componentRef: pin.refDes, pin: pin.number };
      const dot = pinKey.lastIndexOf('.');
      return dot > 0
        ? { componentRef: pinKey.slice(0, dot), pin: pinKey.slice(dot + 1) }
        : pinKey;
    };
    void buildRouteOverlayAsync({
      graph,
      selection: routeSelection,
      stamp,
      isCurrent,
      layerSides: ipcGeometry?.layerSides ?? {},
      queryPinPath: async (netName, fromPinKey, toPinKey) => {
        const includeGeometry = firstQuery;
        firstQuery = false;
        let workerError: string | null = null;
        const queryResult = await sharedSignalsWorkerClient().queryPinPath({
          stamp,
          netName,
          fromPin: pinRefFor(fromPinKey),
          toPin: pinRefFor(toPinKey),
          options: { stackup: ipcStackup },
          ...(includeGeometry ? { ipcGeometry, ipcStackup } : {}),
        }, {
          fallbackGeometry: ipcGeometry,
          fallbackStackup: ipcStackup,
          accept: (response) => isCurrent() && stampsEqual(response.stamp, stamp),
          onError: (message) => { workerError = message; },
        });
        if (workerError && isCurrent()) throw new Error(workerError);
        return queryResult?.path ?? null;
      },
    }).then((outcome) => {
      if (!outcome || !isCurrent()) return;
      routeOutcomeKeyRef.current = routeSelectionKey;
      setRouteOutcome(outcome);
      setRouteStatus(outcome.errors.length > 0 && outcome.resolvedCount === 0
        && outcome.queriedCount > 0 ? 'error' : 'ready');
      setRouteError(outcome.errors[0] ?? null);
    }).catch((err: unknown) => {
      if (!isCurrent()) return;
      setRouteStatus('error');
      setRouteError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      if (routeGenerationRef.current === generation) routeGenerationRef.current += 1;
    };
  }, [routeSelection, graph, routeStamp, ipcGeometry, ipcStackup]);

  // ---- What-If Change Diff (Changes tab) ----
  const {
    diffViewMode,
    setDiffViewMode,
    diffSelectedRowId,
    diffOverlayOn,
    setDiffOverlayOn,
    diffExporting,
    diffHasMods,
    whatIfDiff,
    diffOverlay,
    handleExportDiff,
    handleSelectDiffRow,
  } = useWhatIfDiffState({
    graph,
    boardName,
    boardKey,
    effectiveBoardKey,
    scenarioName: props.scenarioName,
    redact,
    removedComponentIds: props.removedComponentIds,
    manualRemovedIds: props.manualRemovedIds,
    reworkRemovedIds: props.reworkRemovedIds,
    dnpSyncOn: props.whatIf?.dnpSyncOn ?? false,
    jumperSyncOn: props.whatIf?.jumperSyncOn ?? false,
    virtualJumpers: props.virtualJumpers,
    liftedLeads: props.liftedLeads,
    jumperDiagnostics: props.jumperDiagnostics,
    pathFrom,
    pathTo,
    pathMode,
    powerTree,
    avoidRails,
    treeDepth,
    voltageRailsOnly,
    onCaptureDiffView: props.onCaptureDiffView,
    onClearHighlights,
    onHighlightNet,
    onFocusElement,
    onSelectElement,
    onSelectNetId: setSelectedNetId,
    onToast,
  });

  // ---- Rework Verification Itinerary (Verify tab) ----
  const [localItinerary, setLocalItinerary] = useState<VerificationItinerary>(
    () => emptyVerificationItinerary(),
  );
  const itinerary = props.itinerary ?? localItinerary;
  const onItineraryChange = props.onItineraryChange ?? setLocalItinerary;
  const itineraryState = useVerificationItineraryState({
    graph,
    boardName,
    boardKey,
    effectiveBoardKey,
    scenarioName: props.scenarioName,
    redact,
    itinerary,
    onItineraryChange,
    removedComponentIds: props.removedComponentIds,
    dnpSyncOn: props.whatIf?.dnpSyncOn ?? false,
    jumperSyncOn: props.whatIf?.jumperSyncOn ?? false,
    virtualJumpers: props.virtualJumpers,
    liftedLeads: props.liftedLeads,
    jumperDiagnostics: props.jumperDiagnostics,
    reworkMods: props.reworkMods,
    avoidRails,
    selectionId,
    pathFrom,
    pathTo,
    diffRows: whatIfDiff.rows,
    onCaptureItineraryView: props.onCaptureItineraryView,
    onClearHighlights,
    onHighlightNet,
    onFocusElement,
    onSelectElement,
    onSelectNetId: setSelectedNetId,
    onToast,
  });

  // Publish to App's single overlay slot. Hover/active changes publish
  // a new wrapper around the same routeLegs reference, so the overlay
  // recolors in place (color-only) without rebuilding geometry.
  const onRouteOverlayChange = props.onRouteOverlayChange;
  const routeHoverLegId = routeOutcome
    ? routeOutcome.steps[routeHoverStep ?? routeActiveStep]?.legId ?? null
    : null;
  useEffect(() => {
    if (!onRouteOverlayChange) return;
    if (tab === 'verify') {
      // Itinerary overlay owns the slot on the Verify tab; off,
      // tab leave, unmount, and board swap dispose via null.
      // Depop ghosts are a separate App overlay and remain.
      if (!itineraryState.overlayOn
        || itineraryState.overlay.result.legs.length === 0) {
        onRouteOverlayChange(null);
      } else {
        // No hover publish: selected-leg priority/dimming is baked
        // into the itinerary legs, and hover recolor would dim the
        // numbered badges.
        onRouteOverlayChange(buildRouteOverlayData(
          itineraryState.overlay.result, null, routeDepthMode,
        ));
      }
      return;
    }
    if (tab === 'changes') {
      // Diff overlay owns the slot on the Changes tab; Clear/off,
      // tab leave, unmount, and board swap all dispose via null.
      // Depop ghosts are a separate App overlay and remain.
      if (!diffOverlayOn || diffOverlay.result.legs.length === 0) {
        onRouteOverlayChange(null);
      } else {
        onRouteOverlayChange(buildRouteOverlayData(
          diffOverlay.result, null, routeDepthMode,
        ));
      }
      return;
    }
    if (!routeSelectionKey) {
      onRouteOverlayChange(null);
      return;
    }
    if (!routeOutcome || routeOutcome.result.legs.length === 0) {
      // Claim the slot immediately (disposes island/copper-path) while
      // copper resolves; empty route data renders nothing.
      onRouteOverlayChange(buildRouteOverlayPlaceholderData(routeDepthMode));
      return;
    }
    // Helper keeps legs === EMPTY_LEGS and routeLegs === result.legs,
    // so hover/step/depth publishes recolor/re-depth in place and
    // never rebuild geometry (see copperPathOverlayGeometryLegs).
    onRouteOverlayChange(buildRouteOverlayData(
      routeOutcome.result,
      routeHoverLegId ? { legId: routeHoverLegId, hopIndex: null } : null,
      routeDepthMode,
    ));
  }, [onRouteOverlayChange, routeSelectionKey, routeOutcome, routeHoverLegId, routeDepthMode, tab, diffOverlayOn, diffOverlay, itineraryState.overlayOn, itineraryState.overlay, itineraryState.selectedLegIndex]);
  const routeOverlayCallbackRef = useRef(onRouteOverlayChange);
  routeOverlayCallbackRef.current = onRouteOverlayChange;
  useEffect(() => () => routeOverlayCallbackRef.current?.(null), []);

  const toggleRouteOverlay = useCallback((key: string) => {
    if (routeSelectionKey === key) {
      clearRouteOverlay();
    } else {
      // Single-slot mutual exclusion within the panel: route replaces
      // the copper-island overlay (App enforces it across panels).
      setCopperIslandOverlayOn(false);
      setRouteSelectionKey(key);
    }
  }, [routeSelectionKey, clearRouteOverlay]);

  const focusRouteStep = useCallback((stepIndex: number) => {
    const step = routeOutcome?.steps[stepIndex];
    if (!step) return;
    setRouteActiveStep(stepIndex);
    props.onRouteStepFocus?.(step);
  }, [routeOutcome, props]);

  // Core snapshot export for an explicit selection/outcome pair.
  // Identity (sourceSha256, selectionKey, legIds, routeSessionId) is
  // captured BEFORE any await; the live-identity callback lets the
  // exporter abort if board/selection changes during capture. Busy
  // state is managed by callers so rail export can stay busy while
  // its route builds. Policy is live/monotonic inside
  // exportRouteSnapshot (local redact can only enable; classification
  // comes from the live ExportGateway context, never hardcoded).
  const exportRouteSnapshotFor = useCallback(async (
    selectionKey: string,
    outcome: RouteOverlayOutcome,
  ) => {
    const identity = {
      sourceSha256: boardKey || getActiveExportContext().boardIdentity.sourceSha256 || null,
      selectionKey,
      legIds: outcome.result.legs.map((leg) => leg.legId),
      routeSessionId,
    };
    const selectionKind: RouteSnapshotSelectionKind = selectionKey.startsWith('power-tree')
      ? 'power-tree'
      : selectionKey.startsWith('power-edge')
        ? 'power-edge'
        : 'logical';
    const title = deriveRouteSnapshotTitle(selectionKind, outcome);
    const exportedAtIso = new Date().toISOString();
    try {
      const model = buildRouteSnapshotModel({
        outcome,
        selectionKind,
        title,
        boardName,
        depthMode: routeDepthMode,
        exportedAtIso,
        removedRefDes: props.removedRefDes ?? [],
        jumperCount: props.virtualJumpers?.length ?? 0,
        scenarioName: props.scenarioName,
      });
      await exportRouteSnapshot({
        model,
        identity,
        getLiveIdentity: () => ({
          sourceSha256: boardKeyRef.current
            || getActiveExportContext().boardIdentity.sourceSha256
            || null,
          selectionKey: routeSelectionKeyRef.current,
          legIds: routeOutcomeRef.current?.result.legs.map((leg) => leg.legId) ?? [],
          routeSessionId: routeSessionIdRef.current,
        }),
        localRedact: redact,
        boardName,
        captureView: async () => {
          if (!props.onExportRouteSnapshot) {
            throw new Error('3D view capture is unavailable.');
          }
          return props.onExportRouteSnapshot(model);
        },
        downloadText: (content, filename, opts) =>
          downloadTextFile(content, filename, 'text/markdown;charset=utf-8', opts),
        downloadBundle: (bytes, filename, opts) =>
          downloadBlobFile(
            new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
            filename,
            opts,
          ),
        toast: (msg) => onToast?.(msg),
      });
    } catch (err) {
      // exportRouteSnapshot toasts its own failures; this covers model
      // construction before it runs.
      onToast?.(err instanceof Error ? err.message : String(err));
    }
  }, [boardKey, boardName, onToast, props, redact, routeSessionId, routeDepthMode]);

  const handleExportRouteSnapshot = useCallback(async () => {
    if (routeSnapshotExportingRef.current) return;
    if (!routeSelectionKey || !routeOutcome || routeOutcome.steps.length === 0) return;
    routeSnapshotExportingRef.current = true;
    setRouteSnapshotExporting(true);
    try {
      await exportRouteSnapshotFor(routeSelectionKey, routeOutcome);
    } finally {
      routeSnapshotExportingRef.current = false;
      setRouteSnapshotExporting(false);
    }
  }, [exportRouteSnapshotFor, routeOutcome, routeSelectionKey]);

  const registerExporter = props.onRegisterRouteSnapshotExporter;
  const hasActiveRoute = Boolean(
    routeSelectionKey && routeOutcome && routeOutcome.steps.length > 0,
  );
  useEffect(() => {
    if (!registerExporter) return;
    registerExporter(
      hasActiveRoute ? () => { void handleExportRouteSnapshot(); } : null,
      hasActiveRoute,
    );
    return () => registerExporter(null, false);
  }, [registerExporter, hasActiveRoute, handleExportRouteSnapshot]);

  // Esc exits the route unless typing or a modal owns the key.
  useEffect(() => {
    if (!routeSelectionKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const modalOpen = powerTreeModalOpen
        || Boolean(document.querySelector('[data-testid="power-tree-modal"], [role="dialog"]'));
      if (!shouldHandleRouteEscape({
        key: e.key,
        targetTagName: target?.tagName ?? null,
        targetIsContentEditable: Boolean(target?.isContentEditable),
        modalOpen,
      })) return;
      e.preventDefault();
      clearRouteOverlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [routeSelectionKey, powerTreeModalOpen, clearRouteOverlay]);

  const routeUiState: RouteOverlayUiState | null = routeSelectionKey ? {
    selectionKey: routeSelectionKey,
    status: routeStatus,
    error: routeError,
    steps: routeOutcome?.steps ?? [],
    activeStepIndex: routeActiveStep,
    queriedCount: routeOutcome?.queriedCount ?? 0,
    resolvedCount: routeOutcome?.resolvedCount ?? 0,
    denseNetNames: routeOutcome?.denseNetNames ?? [],
    queryTruncatedCount: routeOutcome?.queryTruncatedCount ?? 0,
    truncated: routeOutcome?.result.truncated ?? false,
    totalHops: routeOutcome?.result.totalHops ?? 0,
    renderedHops: routeOutcome?.result.renderedHops ?? 0,
    warningCount: routeOutcome?.result.legs
      .filter((leg) => leg.tintOverride === 'warning').length ?? 0,
    depthMode: routeDepthMode,
    snapshotExporting: routeSnapshotExporting,
  } : null;

  // Peek whose plane hop left the active route is stale: clear it.
  const planePeekActiveKey = props.planePeek?.activeKey ?? null;
  useEffect(() => {
    if (!planePeekActiveKey || !routeOutcome) return;
    const keys = routeOutcome.steps.flatMap(
      (step) => step.planeHops.map(planeHopKey),
    );
    if (!keys.includes(planePeekActiveKey)) {
      planePeekRef.current?.onClear();
    }
  }, [planePeekActiveKey, routeOutcome]);

  const highlightedById = useMemo(
    () => new Map(highlightedNets.map((h) => [h.netId, h.color])),
    [highlightedNets],
  );

  const selectNet = useCallback((netId: string | null, pushHistory = true) => {
    setSelectedNetId(netId);
    if (netId && pushHistory) {
      setHistory((prev) => {
        const base = prev.slice(0, historyIdx + 1);
        if (base[base.length - 1] === netId) return prev;
        const next = [...base, netId].slice(-50);
        setHistoryIdx(next.length - 1);
        return next;
      });
    }
  }, [historyIdx]);

  // PowerTreeModal quick actions. Show Route activates the selected
  // rail's route (power-edge hop feeding it, power-tree for root).
  const activateRailRoute = useCallback((netId: string): string | null => {
    const selectionKey = railRouteSelectionKey(powerTree, netId);
    if (!selectionKey) return null;
    setCopperIslandOverlayOn(false);
    if (routeSelectionKeyRef.current !== selectionKey) {
      setRouteSelectionKey(selectionKey);
    }
    return selectionKey;
  }, [powerTree]);

  const handleRouteRail = useCallback((netId: string, netName: string) => {
    const selectionKey = activateRailRoute(netId);
    if (!selectionKey) {
      onToast?.(`Route unavailable — ${netName} is not in the power tree.`);
      return;
    }
    selectNet(netId, false);
  }, [activateRailRoute, onToast, selectNet]);

  // Export Snapshot for a rail: never export an unrelated active
  // route. Activate/build the target rail's route, await readiness
  // (busy/disabled in the modal meanwhile), capture identity, and
  // refuse on any board/selection/leg mismatch. Errors toast.
  const handleExportRailSnapshot = useCallback(async (netId: string, netName: string) => {
    if (routeSnapshotExportingRef.current) return;
    const plan = planRailSnapshotExport({
      tree: powerTree,
      netId,
      activeSelectionKey: routeSelectionKeyRef.current,
      activeOutcomeReady: Boolean(routeOutcomeRef.current?.steps.length)
        && routeOutcomeKeyRef.current === routeSelectionKeyRef.current,
    });
    if (plan.action === 'refuse') {
      onToast?.(plan.reason);
      return;
    }
    const selectionKey = activateRailRoute(netId);
    if (!selectionKey || selectionKey !== plan.selectionKey) {
      onToast?.('Route snapshot canceled — board or active route changed.');
      return;
    }
    selectNet(netId, false);
    const boardKeyAtStart = boardKeyRef.current || null;
    const sessionAtStart = routeSessionIdRef.current;
    routeSnapshotExportingRef.current = true;
    setRouteSnapshotExporting(true);
    try {
      const wait = await waitForRailRouteReady({
        targetSelectionKey: selectionKey,
        boardKey: boardKeyAtStart,
        identityToken: powerTree,
        getState: () => ({
          selectionKey: routeSelectionKeyRef.current,
          boardKey: boardKeyRef.current || null,
          identityToken: powerTreeRef.current,
          outcomeReady: Boolean(routeOutcomeRef.current?.steps.length)
            && routeOutcomeKeyRef.current === selectionKey
            && routeStatusRef.current !== 'loading',
          error: routeStatusRef.current === 'error' ? routeErrorRef.current : null,
        }),
      });
      if (wait.status !== 'ready') {
        onToast?.(wait.reason);
        return;
      }
      // Capture identity from live refs and re-verify before export:
      // a change during the build wait refuses instead of exporting
      // whatever route replaced the target.
      const outcome = routeOutcomeRef.current;
      if (
        !outcome || outcome.steps.length === 0
        || routeSelectionKeyRef.current !== selectionKey
        || routeOutcomeKeyRef.current !== selectionKey
        || powerTreeRef.current !== powerTree
        || (boardKeyRef.current || null) !== boardKeyAtStart
        || routeSessionIdRef.current !== sessionAtStart
      ) {
        onToast?.('Route snapshot canceled — board or active route changed.');
        return;
      }
      await exportRouteSnapshotFor(selectionKey, outcome);
    } catch (err) {
      onToast?.(
        `Route snapshot for ${netName} failed: `
        + (err instanceof Error ? err.message : String(err)),
      );
    } finally {
      routeSnapshotExportingRef.current = false;
      setRouteSnapshotExporting(false);
    }
  }, [activateRailRoute, exportRouteSnapshotFor, onToast, powerTree, selectNet]);

  // Cross-probe in: external selection (pin/component/net) selects its net.
  const lastSelectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectionId || selectionId === lastSelectionRef.current) return;
    lastSelectionRef.current = selectionId;
    const resolved = resolveEndpoint(graph, selectionId);
    if (!resolved) return;
    if (resolved.kind === 'net') selectNet(resolved.id, false);
    else if (resolved.kind === 'pin') {
      const netId = graph.pinById.get(resolved.id)?.netId;
      if (netId) selectNet(netId, false);
    }
  }, [selectionId, graph, selectNet]);

  const goHistory = (delta: number) => {
    const idx = historyIdx + delta;
    if (idx < 0 || idx >= history.length) return;
    setHistoryIdx(idx);
    setSelectedNetId(history[idx]);
  };

  const filtered = useMemo(() => {
    const list = filterNets(graph, {
      query,
      classes: classFilter === 'all' ? undefined : [classFilter],
      layer: layerFilter || undefined,
      onlyWarnings,
    });
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name': return a.name.localeCompare(b.name);
        case 'length': return b.traceLengthMm - a.traceLengthMm;
        case 'vias': return b.viaCount - a.viaCount;
        case 'warnings': return b.warnings.length - a.warnings.length || b.fanout - a.fanout;
        case 'fanout':
        default: return b.fanout - a.fanout || a.name.localeCompare(b.name);
      }
    });
  }, [graph, query, classFilter, layerFilter, onlyWarnings, sortKey]);

  const highlight = useCallback((net: ConnNet) => {
    const color = highlightedById.get(net.id)
      ?? nextHighlightColor([...highlightedById.values()]);
    onHighlightNet(net.id, net.name, color);
  }, [highlightedById, onHighlightNet]);

  const crossProbeNet = useCallback((net: ConnNet) => {
    selectNet(net.id);
    highlight(net);
    onFocusElement(net.id);
    onSelectElement?.(net.id);
  }, [selectNet, highlight, onFocusElement, onSelectElement]);

  // Reverse 3D pick: a stationary click on a route leg activates the
  // owning step (no camera move — the user is already looking at it),
  // clears hover so the active-step highlight shows, scrolls the step
  // chip into view, and cross-probes the leg's net/pin/component.
  const overlayPick = props.overlayPick;
  const handledPickTokenRef = useRef(0);
  useEffect(() => {
    if (!overlayPick || overlayPick.kind !== 'route') return;
    if (overlayPick.token === handledPickTokenRef.current) return;
    if (!routeOutcome) return; // legs still resolving; retry on arrival
    const stepIndex = routeOutcome.steps.findIndex(
      (s) => s.legId === overlayPick.legId,
    );
    handledPickTokenRef.current = overlayPick.token;
    if (stepIndex < 0) return; // stale leg from a replaced route
    const step = routeOutcome.steps[stepIndex];
    const leg = routeOutcome.result.legs[stepIndex];
    setTab('path');
    setPathMode(routeSelectionKey?.startsWith('power') ? 'power' : 'logical');
    setRouteHoverStep(null);
    setRouteActiveStep(stepIndex);
    if (leg?.kind === 'component-hop') {
      const compId = leg.componentId ?? leg.refDes;
      if (compId) onSelectElement?.(compId);
    } else if (leg) {
      const net = (leg.netId ? graph.netById.get(leg.netId) : undefined)
        ?? (leg.netName
          ? graph.nets.find((n) => n.name === leg.netName) : undefined);
      if (net) {
        selectNet(net.id, false);
        highlight(net);
      }
      const seg = overlayPick.hopIndex !== null
        ? leg.segments[overlayPick.hopIndex] : undefined;
      const pinKey = seg?.fromPin ?? leg.fromPin;
      const pin = pinKey
        ? graph.pins.find((p) => p.key === pinKey) : undefined;
      if (pin) onSelectElement?.(pin.id);
      else if (net) onSelectElement?.(net.id);
    }
    onToast?.(`Route step ${stepIndex + 1}/${routeOutcome.steps.length}: ${step.label}`);
    // Scroll after the Path tab + chip row render.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.querySelector(
        `[data-testid="route-step-chip"][data-step-index="${stepIndex}"]`,
      )?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }));
  }, [
    overlayPick, routeOutcome, routeSelectionKey, graph,
    selectNet, highlight, onSelectElement, onToast,
  ]);

  const isolateNet = (net: ConnNet) => {
    onClearHighlights?.();
    onHighlightNet(net.id, net.name, nextHighlightColor([]));
    onFocusElement(net.id);
    selectNet(net.id);
  };

  const toggleBookmark = (netId: string) => {
    setPersisted((p) => ({
      ...p,
      bookmarks: p.bookmarks.includes(netId)
        ? p.bookmarks.filter((id) => id !== netId)
        : [...p.bookmarks, netId],
    }));
  };

  const exportFile = (kind: 'json' | 'graph' | 'netlist' | 'pinnet' | 'md') => {
    const stem = safeFileStem(boardName);
    const opts = { boardName, redact };
    const files = {
      json: [`${stem}-connectivity.json`, serializeConnectivityJson(graph, opts), 'application/json'],
      graph: [`${stem}-connectivity-graph.json`, serializeGraphJson(graph, opts), 'application/json'],
      netlist: [`${stem}-netlist.csv`, serializeNetlistCsv(graph, opts), 'text/csv;charset=utf-8'],
      pinnet: [`${stem}-pin-net.csv`, serializePinNetCsv(graph, opts), 'text/csv;charset=utf-8'],
      md: [`${stem}-connectivity.md`, serializeConnectivityMarkdown(graph, opts), 'text/markdown;charset=utf-8'],
    } as const;
    const [name, content, mime] = files[kind];
    downloadTextFile(content, name, mime, { policy: { redacted: redact, classification: '' } });
    onToast?.(`Exported ${name}${redact ? ' (redacted)' : ''}`);
  };

  const runPath = () => {
    if (!pathFrom.trim() || !pathTo.trim()) return;
    clearRouteOverlay();
    if (pathMode === 'power') {
      setPathResults(findPowerRailPaths(graph, pathFrom, pathTo, 3, { removedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads }));
    } else {
      setPathResults(findAlternatePaths(graph, pathFrom, pathTo, 3, { avoidPowerGround: avoidRails, removedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads }));
    }
  };

  const runPowerTree = (rootOverride?: string) => {
    const root = (rootOverride ?? pathFrom).trim();
    if (!root) return;
    clearRouteOverlay();
    if (rootOverride) setPathFrom(rootOverride);
    setPowerTree(buildPowerTreeFromRail(graph, root, treeDepth, { voltageRailsOnly, excludedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads }));
  };

  const runAutoInputRail = () => {
    clearRouteOverlay();
    const rail = findPrimaryPowerInputRail(graph);
    if (!rail) {
      onToast?.('No primary voltage supply rail detected on this board.');
      return;
    }
    setPathFrom(rail.name);
    setPowerTree(buildPowerTreeFromRail(graph, rail.name, treeDepth, { voltageRailsOnly, excludedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads }));
    onToast?.(`Auto-selected primary input rail: ${rail.name}`);
  };

  const runAllPowerTrees = () => {
    clearRouteOverlay();
    const overview = buildAllPowerTrees(graph, treeDepth, { voltageRailsOnly, excludedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads });
    setPowerTree(overview);
    if (overview.found) {
      setPowerTreeModalOpen(true);
    } else {
      onToast?.(overview.note);
    }
  };

  // What-if depop change: re-derive active path/tree on the main
  // thread (no worker rebuild). Sequence token drops stale runs;
  // route overlay re-derives from the new results via its own
  // generation guard. Bounded impact toast only when a route/tree
  // is active.
  const depopSeqRef = useRef(0);
  const prevRemovedRef = useRef<ReadonlySet<string> | undefined>(props.removedComponentIds);
  const prevJumpersRef = useRef<readonly VirtualJumper[] | undefined>(props.virtualJumpers);
  const prevLiftedRef = useRef<readonly LiftedLeadPin[] | undefined>(props.liftedLeads);
  const pathStateRef = useRef({ pathResults, powerTree, pathFrom, pathTo, pathMode, avoidRails, treeDepth, voltageRailsOnly });
  pathStateRef.current = { pathResults, powerTree, pathFrom, pathTo, pathMode, avoidRails, treeDepth, voltageRailsOnly };
  useEffect(() => {
    const prev = prevRemovedRef.current;
    const next = props.removedComponentIds;
    prevRemovedRef.current = next;
    const prevJumpers = prevJumpersRef.current;
    const nextJumpers = props.virtualJumpers;
    prevJumpersRef.current = nextJumpers;
    const prevLifted = prevLiftedRef.current;
    const nextLifted = props.liftedLeads;
    prevLiftedRef.current = nextLifted;
    if (prev === next && prevJumpers === nextJumpers
      && prevLifted === nextLifted) return;
    const seq = ++depopSeqRef.current;
    const st = pathStateRef.current;
    const hasPath = st.pathResults.length > 0 && st.pathFrom.trim() && st.pathTo.trim();
    const hasTree = hasActivePowerTree(st.powerTree);
    if (!hasPath && !hasTree) return;
    const added = [...(next ?? [])].filter((id) => !prev?.has(id));
    const addedRef = added
      .map((id) => graph.componentById.get(id)?.refDes ?? id)
      .join(', ');
    const restoredRef = [...(prev ?? [])]
      .filter((id) => !next?.has(id))
      .map((id) => graph.componentById.get(id)?.refDes ?? id)
      .join(', ');
    // Refresh + toast on jumper/lifted/restore edits too, not only
    // newly added removals.
    const changeLabel = addedRef
      || (restoredRef ? `restored ${restoredRef}` : '')
      || (prevJumpers !== nextJumpers || prevLifted !== nextLifted
        ? `jumpers/lifted leads (${nextJumpers?.length ?? 0} jumper(s), `
          + `${nextLifted?.length ?? 0} lifted)`
        : '');
    let pathAfter: boolean | null = null;
    let railsAfter: number | null = null;
    if (hasPath) {
      const results = st.pathMode === 'power'
        ? findPowerRailPaths(graph, st.pathFrom, st.pathTo, 3, { removedComponentIds: next, virtualJumpers: nextJumpers, liftedPins: nextLifted })
        : findAlternatePaths(graph, st.pathFrom, st.pathTo, 3, {
          avoidPowerGround: st.avoidRails, removedComponentIds: next,
          virtualJumpers: nextJumpers, liftedPins: nextLifted,
        });
      if (depopSeqRef.current !== seq) return;
      pathAfter = results[0]?.found ?? false;
      setPathResults(results);
    }
    if (hasTree && st.powerTree) {
      const tree = st.powerTree.rootLabel === 'All Supply Domains'
        || st.powerTree.rootLabel.startsWith('All Supply')
        ? buildAllPowerTrees(graph, st.treeDepth, {
          voltageRailsOnly: st.voltageRailsOnly, excludedComponentIds: next,
          virtualJumpers: nextJumpers, liftedPins: nextLifted,
        })
        : buildPowerTreeFromRail(graph, st.powerTree.rootLabel, st.treeDepth, {
          voltageRailsOnly: st.voltageRailsOnly, excludedComponentIds: next,
          virtualJumpers: nextJumpers, liftedPins: nextLifted,
        });
      if (depopSeqRef.current !== seq) return;
      railsAfter = tree.nodes.length;
      setPowerTree(tree);
    }
    if (changeLabel) {
      onToast?.(virtualDepopImpactSummary({
        refDes: changeLabel,
        pathBefore: hasPath ? (st.pathResults[0]?.found ?? false) : null,
        pathAfter,
        pathLabel: hasPath ? `${st.pathFrom} → ${st.pathTo}` : null,
        railsBefore: hasTree ? (st.powerTree?.nodes.length ?? null) : null,
        railsAfter,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.removedComponentIds, props.virtualJumpers, props.liftedLeads, graph]);

  const highlightPathNets = (netIds: readonly string[], focusCompId?: string) => {
    if (netIds.length === 0) return;
    onClearHighlights?.();
    const used: string[] = [];
    for (const nid of netIds.slice(0, 12)) {
      const n = graph.netById.get(nid);
      if (!n) continue;
      const color = nextHighlightColor(used);
      used.push(color);
      onHighlightNet(n.id, n.name, color);
    }
    if (focusCompId) onFocusElement(focusCompId);
    else if (netIds[0]) onFocusElement(netIds[0]);
    onToast?.(`Highlighted ${Math.min(netIds.length, 12)} rail/signal net(s) in 3D.`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
    if (e.key === 'Escape' && typing) { (target as HTMLInputElement).blur(); return; }
    if (typing) return;
    if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
    else if (e.key === 'j' || e.key === 'k') {
      const idx = filtered.findIndex((n) => n.id === selectedNetId);
      const next = filtered[Math.max(0, Math.min(filtered.length - 1, idx + (e.key === 'j' ? 1 : -1)))];
      if (next) selectNet(next.id);
    } else if (e.key === 'h' && selectedNet) highlight(selectedNet);
    else if (e.key === 'b' && selectedNet) toggleBookmark(selectedNet.id);
    else if (e.altKey && e.key === 'ArrowLeft') goHistory(-1);
    else if (e.altKey && e.key === 'ArrowRight') goHistory(1);
  };

  const consumedFocusTokenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!focusRequestToken) return;
    if (focusMode === 'changes') {
      // Rework -> Changes deep link (no net needed).
      if (consumedFocusTokenRef.current === focusRequestToken) return;
      consumedFocusTokenRef.current = focusRequestToken;
      setTab('changes');
      return;
    }
    if (!focusNetName || graph.nets.length === 0) return;
    if (focusMode === 'power') {
      // Trace Power: run once per token, but only after the graph
      // is built (an early empty-graph pass must not consume it).
      if (consumedFocusTokenRef.current === focusRequestToken) return;
      consumedFocusTokenRef.current = focusRequestToken;
      setTab('path');
      setPathMode('power');
      setPathFrom(focusNetName);
      setPowerTree(buildPowerTreeFromRail(graph, focusNetName, treeDepth, {
        voltageRailsOnly,
        excludedComponentIds: props.removedComponentIds,
        virtualJumpers: props.virtualJumpers,
        liftedPins: props.liftedLeads,
      }));
      return;
    }
    const norm = focusNetName.trim().toLowerCase();
    const match = graph.nets.find((n) => n.name.toLowerCase() === norm || n.id.toLowerCase() === norm);
    setTab('nets');
    setClassFilter('all');
    setLayerFilter('');
    if (match) {
      setQuery(match.name);
      selectNet(match.id);
    } else {
      setQuery(focusNetName);
    }
  }, [focusNetName, focusRequestToken, focusMode, graph, selectNet, treeDepth, voltageRailsOnly, props.removedComponentIds, props.virtualJumpers, props.liftedLeads]);

  if (isBuilding) {
    return (
      <div
        id="connectivity-panel"
        data-testid="connectivity-panel"
        role="status"
        aria-live="polite"
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-300"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/10">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-cyan-300">Building connectivity &amp; power graph…</div>
          <div className="text-[11px] text-cyan-200/80">{progressStage}</div>
          <div className="text-[11px] text-slate-400">
            {nets.length.toLocaleString()} nets · {pins.length.toLocaleString()} pins ·{' '}
            <span className="tabular-nums text-slate-200">{elapsedSec}s elapsed</span>
          </div>
          <div className="max-w-xs text-[10px] text-slate-500">
            Results are cached in your browser for instant reloads.
          </div>
        </div>
        <button
          type="button"
          onClick={cancelBuild}
          className="mt-1 inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
        >
          <X className="h-3 w-3" /> Cancel
        </button>
      </div>
    );
  }

  if (cancelled) {
    return (
      <div
        id="connectivity-panel"
        data-testid="connectivity-panel"
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-400"
      >
        <div className="font-medium text-slate-200">Connectivity graph build cancelled.</div>
        <button
          type="button"
          onClick={retryBuild}
          className="inline-flex items-center gap-1 rounded border border-cyan-600/60 bg-cyan-950/60 px-3 py-1 text-[11px] text-cyan-200 hover:bg-cyan-900/60"
        >
          Retry Build
        </button>
      </div>
    );
  }

  if (graph.nets.length === 0 && graph.components.length === 0) {
    return (
      <div id="connectivity-panel" data-testid="connectivity-panel" className="p-4 text-xs text-slate-400">
        Load a board to explore connectivity: net graph, cross-probe, pathfinding and integrity checks
        appear here once nets, pins or IPC-2581 geometry are available.
      </div>
    );
  }

  const a = graph.analytics;
  const btn = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40';
  const inputCls = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

  return (
    <div
      id="connectivity-panel"
      data-testid="connectivity-panel"
      className="flex h-full flex-col overflow-hidden text-xs text-slate-200"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Connectivity graph and net cross-probe. Press slash to search, J and K to move, H to highlight, B to bookmark."
    >
      {/* header / summary */}
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <Network className="h-3.5 w-3.5" /> Connectivity &amp; Cross-Probe
          </span>
          <span className="inline-flex gap-1">
            <button type="button" className={btn} disabled={historyIdx <= 0} onClick={() => goHistory(-1)} aria-label="Back in net history"><ArrowLeft className="h-3 w-3" /></button>
            <button type="button" className={btn} disabled={historyIdx >= history.length - 1} onClick={() => goHistory(1)} aria-label="Forward in net history"><ArrowRight className="h-3 w-3" /></button>
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
          {([
            ['Nets', String(a.netCount), undefined],
            ['Components', String(a.componentCount), undefined],
            ['Net groups', String(a.islands.length),
              'Logical netlist groups: connected subgraphs of components and nets. Not physical copper — see Copper islands in a net detail for disconnected copper within one net.'],
            ['TP cover', `${Math.round(a.testpointCoverage.ratio * 100)}%`, undefined],
          ] as Array<[string, string, string | undefined]>).map(([label, value, title]) => (
            <div key={label} className="rounded bg-slate-900/80 px-1 py-1" title={title}>
              <div className="text-[9px] uppercase tracking-wide text-slate-400">{label}</div>
              <div className="text-slate-100">{value}</div>
            </div>
          ))}
        </div>
        {props.whatIf && (props.whatIf.removedCount > 0
          || props.whatIf.dnpModCount > 0
          || props.whatIf.jumperModCount > 0) && (
          <div
            data-testid="connectivity-whatif-bar"
            className="flex flex-wrap items-center gap-1.5 rounded border border-rose-800/70 bg-rose-950/40 px-2 py-1 text-[11px]"
          >
            <span className="font-semibold text-rose-200">
              What-If: {props.whatIf.removedCount} removed
            </span>
            <button
              type="button"
              aria-pressed={props.whatIf.dnpSyncOn}
              data-testid="connectivity-dnp-sync-toggle"
              onClick={() => props.whatIf?.onToggleDnpSync(!props.whatIf.dnpSyncOn)}
              className={`rounded-full border px-2 py-0.5 font-medium ${
                props.whatIf.dnpSyncOn
                  ? 'border-amber-600 bg-amber-950/80 text-amber-100'
                  : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
              title="Apply Rework remove-component (DNP) mods to connectivity"
            >
              DNP sync {props.whatIf.dnpSyncOn ? 'on' : 'off'}
              {props.whatIf.dnpModCount > 0 ? ` (${props.whatIf.dnpModCount})` : ''}
            </button>
            <button
              type="button"
              aria-pressed={props.whatIf.jumperSyncOn}
              data-testid="connectivity-jumper-sync-toggle"
              onClick={() => props.whatIf?.onToggleJumperSync(!props.whatIf.jumperSyncOn)}
              className={`rounded-full border px-2 py-0.5 font-medium ${
                props.whatIf.jumperSyncOn
                  ? 'border-amber-600 bg-amber-950/80 text-amber-100'
                  : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
              title="Apply white-wire jumper mods incl. lifted-lead modeling to connectivity (trace cuts NOT severed)"
            >
              Jumpers {props.whatIf.jumperSyncOn ? 'on' : 'off'}
              {props.whatIf.jumperModCount > 0 ? ` (${props.whatIf.jumperModCount})` : ''}
            </button>
            <button
              type="button"
              data-testid="connectivity-open-rework"
              onClick={() => props.whatIf?.onOpenRework()}
              className="ml-auto font-medium text-cyan-300 underline hover:text-cyan-200"
            >
              Open Rework
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          <Tabs
            ariaLabel="Connectivity views"
            activeId={activeSubKey}
            className="flex flex-wrap items-center gap-1"
            onSelect={(id) => {
              if (id === 'power') {
                setPathMode('power');
                setTab('path');
                return;
              }
              if (id === 'path') setPathMode('logical');
              if (id === 'changes' || id === 'verify') {
                clearRouteOverlay();
                setCopperIslandOverlayOn(false);
              }
              setTab(id as TabId);
            }}
            items={[
              { id: 'nets', testId: 'connectivity-tab-nets', label: 'Nets' },
              { id: 'graph', testId: 'connectivity-tab-graph', label: 'Graph' },
              { id: 'path', testId: 'connectivity-tab-path', label: 'Path' },
              { id: 'changes', testId: 'connectivity-tab-changes', label: `Changes (${whatIfDiff.rows.length})` },
              { id: 'verify', testId: 'connectivity-tab-verify', label: `Verify (${itineraryState.result.legs.length})` },
              { id: 'checks', testId: 'connectivity-tab-checks', label: `Checks (${graph.checks.length})` },
              { id: 'saved', testId: 'connectivity-tab-saved', label: 'Saved' },
              {
                id: 'power',
                testId: 'connectivity-tab-power',
                label: (
                  <>
                    <Zap className="h-3 w-3" /> Power Tree
                  </>
                ),
              },
            ]}
          />
          {highlightedNets.length > 0 && onClearHighlights && (
            <button type="button" className={`${btn} ml-auto text-rose-300`} onClick={onClearHighlights}>
              <Trash2 className="h-3 w-3" /> Clear highlights ({highlightedNets.length})
            </button>
          )}
        </div>
        <details id="connectivityExportDetails" className="rounded border border-slate-800/80 bg-slate-900/50 px-2 py-1">
          <summary className="cursor-pointer text-[10px] font-medium text-slate-300">
            Export Connectivity Data
          </summary>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {([['json', 'JSON'], ['graph', 'Graph JSON'], ['netlist', 'Netlist CSV'], ['pinnet', 'Pin-Net CSV'], ['md', 'Report MD']] as const).map(([kind, label]) => (
              <button key={kind} type="button" className={btn} onClick={() => exportFile(kind)}>
                <Download className="h-3 w-3" /> {label}
              </button>
            ))}
            <label className="ml-auto inline-flex items-center gap-1 text-[10px] text-slate-400">
              <input type="checkbox" checked={redact} onChange={(e) => setRedact(e.target.checked)} aria-label="Redact exports" />
              Redact exports
            </label>
          </div>
        </details>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'nets' && (
          <NetsTab
            graph={graph} filtered={filtered} query={query} setQuery={setQuery}
            searchRef={searchRef} classFilter={classFilter} setClassFilter={setClassFilter}
            layerFilter={layerFilter} setLayerFilter={setLayerFilter} layers={layers}
            sortKey={sortKey} setSortKey={setSortKey}
            onlyWarnings={onlyWarnings} setOnlyWarnings={setOnlyWarnings}
            selectedNet={selectedNet} highlightedById={highlightedById}
            bookmarks={persisted.bookmarks} scrollTop={scrollTop} setScrollTop={setScrollTop}
            onSelect={selectNet} onCrossProbe={crossProbeNet} onIsolate={isolateNet}
            onHighlight={highlight} onRemoveHighlight={onRemoveHighlight}
            onFocusElement={onFocusElement} onSelectElement={onSelectElement}
            onIsolateLayerNames={props.onIsolateLayerNames}
            onZoomToCopperIsland={props.onZoomToCopperIsland}
            copperIslandOverlayOn={copperIslandOverlayOn}
            onToggleCopperIslandOverlay={(on) => {
              if (on) clearRouteOverlay();
              setCopperIslandOverlayOn(on);
            }}
            copperIslandOverlayData={copperIslandOverlayData}
            onToggleBookmark={toggleBookmark}
            onPathEndpoint={(spec, which) => { if (which === 'from') setPathFrom(spec); else setPathTo(spec); setTab('path'); }}
          />
        )}
        {tab === 'graph' && (
          <GraphTab
            graph={graph} centerNet={selectedNet ?? filtered[0] ?? graph.nets[0] ?? null}
            depth={graphDepth} setDepth={setGraphDepth}
            collapseRails={collapseRails} setCollapseRails={setCollapseRails}
            view={view} setView={setView} svgRef={svgRef} dragRef={dragRef}
            onSelectNet={(id) => selectNet(id)}
            onCrossProbe={crossProbeNet}
            onFocusElement={onFocusElement}
            boardName={boardName} onToast={onToast}
          />
        )}
        {tab === 'path' && (
          <PathTab
            graph={graph} pathFrom={pathFrom} setPathFrom={setPathFrom}
            pathTo={pathTo} setPathTo={setPathTo}
            pathMode={pathMode} setPathMode={setPathMode}
            avoidRails={avoidRails} setAvoidRails={setAvoidRails}
            results={pathResults} onRun={runPath}
            treeDepth={treeDepth} setTreeDepth={setTreeDepth}
            voltageRailsOnly={voltageRailsOnly} setVoltageRailsOnly={(v) => {
              setVoltageRailsOnly(v);
              clearRouteOverlay();
              if (pathFrom.trim() && powerTree) {
                setPowerTree(buildPowerTreeFromRail(graph, pathFrom.trim(), treeDepth, { voltageRailsOnly: v, excludedComponentIds: props.removedComponentIds, virtualJumpers: props.virtualJumpers, liftedPins: props.liftedLeads }));
              }
            }}
            powerTree={powerTree} redact={redact} onRunTree={runPowerTree}
            removedRefDes={props.removedRefDes ?? []}
            jumperCount={props.virtualJumpers?.length ?? 0}
            scenarioName={props.scenarioName}
            onAutoInput={runAutoInputRail}
            onRunAllTrees={runAllPowerTrees}
            onExpandModal={() => setPowerTreeModalOpen(true)}
            onHighlightNets={highlightPathNets}
            xrayActive={props.xrayActive}
            onShowPlanes={props.onShowPlanes}
            onStep={(kind, id, label) => {
              if (kind === 'net') { const n = graph.netById.get(id); if (n) crossProbeNet(n); }
              else { onFocusElement(id); onSelectElement?.(id); onToast?.(label); }
            }}
            onCopy={async (text) => { onToast?.(copyResultToast(await copyToClipboard(text, { policy: { redacted: redact, classification: '' } }), 'Report copied')); }}
            route={routeUiState}
            planePeek={props.planePeek ?? null}
            onToggleLogicalRoute={(i) => toggleRouteOverlay(`logical:${i}`)}
            onTogglePowerTreeRoute={() => toggleRouteOverlay('power-tree')}
            onTogglePowerEdgeRoute={(edgeIndex) => toggleRouteOverlay(`power-edge:${edgeIndex}`)}
            onCloseRoute={clearRouteOverlay}
            onRouteDepthModeChange={setRouteDepthMode}
            onExportRouteSnapshot={handleExportRouteSnapshot}
            onRouteStepHover={setRouteHoverStep}
            onRouteStepSelect={focusRouteStep}
            onRoutePrevStep={() => {
              if (routeOutcome) {
                focusRouteStep(nextRouteStepIndex(routeActiveStep, -1, routeOutcome.steps.length));
              }
            }}
            onRouteNextStep={() => {
              if (routeOutcome) {
                focusRouteStep(nextRouteStepIndex(routeActiveStep, 1, routeOutcome.steps.length));
              }
            }}
            onPathStepHover={(resultIndex, pathStepIndex) => {
              if (routeSelectionKey !== `logical:${resultIndex}` || !routeOutcome) return;
              setRouteHoverStep(pathStepIndex === null
                ? null
                : routeStepIndexForPathStep(routeOutcome.steps, pathStepIndex));
            }}
            onPathStepClick={(resultIndex, pathStepIndex) => {
              if (routeSelectionKey !== `logical:${resultIndex}` || !routeOutcome) return;
              const stepIndex = routeStepIndexForPathStep(routeOutcome.steps, pathStepIndex);
              if (stepIndex >= 0) focusRouteStep(stepIndex);
            }}
          />
        )}
        {powerTreeModalOpen && powerTree?.found && (
          <PowerTreeModal
            tree={powerTree}
            graph={graph}
            redact={redact}
            onClose={() => setPowerTreeModalOpen(false)}
            onReroot={(netName) => runPowerTree(netName)}
            onHighlightNets={highlightPathNets}
            onStep={(kind, id, label) => {
              if (kind === 'net') { const n = graph.netById.get(id); if (n) crossProbeNet(n); }
              else { onFocusElement(id); onSelectElement?.(id); onToast?.(label); }
            }}
            onCopy={async (text) => { onToast?.(copyResultToast(await copyToClipboard(text, { policy: { redacted: redact, classification: '' } }), 'Report copied')); }}
            onRouteRail={handleRouteRail}
            onExportRailSnapshot={(netId, netName) => { void handleExportRailSnapshot(netId, netName); }}
            snapshotExporting={routeSnapshotExporting}
            removedRefDes={props.removedRefDes ?? []}
            jumperCount={props.virtualJumpers?.length ?? 0}
            scenarioName={props.scenarioName}
          />
        )}
        {tab === 'changes' && (
          <WhatIfDiffTab
            diff={whatIfDiff}
            hasMods={diffHasMods}
            viewMode={diffViewMode}
            onViewMode={setDiffViewMode}
            selectedRowId={diffSelectedRowId}
            onSelectRow={handleSelectDiffRow}
            overlayOn={diffOverlayOn}
            onToggleOverlay={setDiffOverlayOn}
            showingLabel={diffOverlay.showingLabel}
            exporting={diffExporting}
            onExport={() => { void handleExportDiff(); }}
            onOpenRework={() => props.whatIf?.onOpenRework()}
          />
        )}
        {tab === 'verify' && (
          <VerificationItineraryTab
            graph={graph}
            itinerary={itinerary}
            onItineraryChange={onItineraryChange}
            result={itineraryState.result}
            viewMode={itineraryState.viewMode}
            onViewMode={itineraryState.setViewMode}
            selectedLegIndex={itineraryState.selectedLegIndex}
            onSelectLeg={(leg) => itineraryState.selectLeg(leg)}
            overlayOn={itineraryState.overlayOn}
            onToggleOverlay={itineraryState.setOverlayOn}
            showingLabel={itineraryState.overlay.showingLabel}
            playing={itineraryState.playing}
            onTogglePlaying={itineraryState.setPlaying}
            onStepLeg={itineraryState.stepLeg}
            exporting={itineraryState.exporting}
            onExport={() => { void itineraryState.handleExport(); }}
            onAddStop={itineraryState.addStop}
            onAddSelection={itineraryState.addSelection}
            hasSelection={Boolean(selectionId)}
            onImportRoute={itineraryState.importRoute}
            hasRoute={Boolean(pathFrom.trim() && pathTo.trim())}
            onImportChanges={itineraryState.importChanges}
            changesCount={whatIfDiff.rows.length}
            onImportMods={itineraryState.importMods}
            onAddModEndpoints={itineraryState.addModEndpoints}
            reworkMods={props.reworkMods ?? []}
            onClear={itineraryState.clearItinerary}
            onOpenRework={() => props.whatIf?.onOpenRework()}
          />
        )}
        {tab === 'checks' && (
          <div className="space-y-1.5 p-2.5" data-testid="connectivity-checks">
            {graph.checks.length === 0 && (
              <p className="text-slate-400">No integrity findings. Logical connectivity looks consistent with the available geometry.</p>
            )}
            {graph.checks.slice(0, 200).map((check) => (
              <div key={check.id} className="rounded border border-slate-800 bg-slate-900/80 p-2">
                <div className="flex items-start justify-between gap-2">
                  <span className={`font-semibold ${check.severity === 'error' ? 'text-rose-300' : check.severity === 'warning' ? 'text-amber-300' : 'text-slate-300'}`}>
                    {check.title}
                  </span>
                  <span className="shrink-0 rounded border border-slate-700 px-1 text-[9px] uppercase text-slate-400">
                    {check.severity} · {check.confidence}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{check.detail}</p>
                <div className="mt-1 flex gap-1">
                  {check.netId && graph.netById.get(check.netId) && (
                    <button type="button" className={btn} onClick={() => crossProbeNet(graph.netById.get(check.netId!)!)}>
                      <Crosshair className="h-3 w-3" /> Cross-probe net
                    </button>
                  )}
                  {onCreateFinding && (
                    <button
                      type="button" className={btn}
                      onClick={() => {
                        onCreateFinding({
                          title: check.title, description: check.detail,
                          severity: check.severity, category: 'connectivity',
                          evidence: check.evidence.map((e) => ({ kind: e.kind, label: e.label, id: check.netId })),
                        });
                        onToast?.('Finding created from connectivity check');
                      }}
                    >
                      <Plus className="h-3 w-3" /> Create finding
                    </button>
                  )}
                </div>
              </div>
            ))}
            {graph.checks.length > 200 && <p className="text-slate-500">Showing first 200 of {graph.checks.length} checks; export the report for the full list.</p>}
          </div>
        )}
        {tab === 'saved' && (
          <div className="space-y-3 p-2.5" data-testid="connectivity-saved">
            <section>
              <h3 className="mb-1 font-semibold text-slate-300">Bookmarked nets</h3>
              {persisted.bookmarks.length === 0 && <p className="text-slate-500">No bookmarks yet — select a net and press B or the bookmark button.</p>}
              <div className="flex flex-wrap gap-1">
                {persisted.bookmarks.map((id) => {
                  const net = graph.netById.get(id);
                  if (!net) return null;
                  return (
                    <span key={id} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5">
                      <button type="button" className="font-mono text-[11px] hover:text-cyan-300" onClick={() => crossProbeNet(net)}>{net.name}</button>
                      <button type="button" aria-label={`Remove bookmark ${net.name}`} onClick={() => toggleBookmark(id)}><X className="h-3 w-3 text-slate-400" /></button>
                    </span>
                  );
                })}
              </div>
            </section>
            <section>
              <h3 className="mb-1 font-semibold text-slate-300">Saved net sets</h3>
              <div className="flex gap-1">
                <input
                  className={`${inputCls} min-w-0 flex-1`} value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                  placeholder="Set name (saves current highlights, else bookmarks)"
                  aria-label="Net set name"
                />
                <button
                  type="button" className={btn}
                  onClick={() => {
                    const netIds = highlightedNets.length > 0 ? highlightedNets.map((h) => h.netId) : persisted.bookmarks;
                    if (netIds.length === 0) { onToast?.('Highlight or bookmark nets first'); return; }
                    const name = setName.trim() || `Set ${persisted.sets.length + 1}`;
                    setPersisted((p) => ({ ...p, sets: [...p.sets, { name, netIds, createdAt: Date.now() }] }));
                    setSetName('');
                    onToast?.(`Saved net set "${name}" (${netIds.length} nets)`);
                  }}
                >
                  <Plus className="h-3 w-3" /> Save set
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {persisted.sets.map((set, i) => (
                  <div key={`${set.name}-${set.createdAt}`} className="flex items-center gap-2 rounded border border-slate-800 bg-slate-900/80 px-2 py-1">
                    <span className="min-w-0 flex-1 truncate">{set.name} <span className="text-slate-500">({set.netIds.length} nets)</span></span>
                    <button
                      type="button" className={btn}
                      onClick={() => {
                        const used: string[] = [];
                        for (const id of set.netIds) {
                          const net = graph.netById.get(id);
                          if (!net) continue;
                          const color = nextHighlightColor(used);
                          used.push(color);
                          onHighlightNet(net.id, net.name, color);
                        }
                        onToast?.(`Applied net set "${set.name}"`);
                      }}
                    >
                      <Highlighter className="h-3 w-3" /> Apply
                    </button>
                    <button
                      type="button" className={btn} aria-label={`Delete set ${set.name}`}
                      onClick={() => setPersisted((p) => ({ ...p, sets: p.sets.filter((_, j) => j !== i) }))}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {persisted.sets.length === 0 && <p className="text-slate-500">No saved sets for this board yet.</p>}
              </div>
            </section>
            <p className="text-[10px] text-slate-500">Bookmarks and sets persist per board in local storage. Shortcuts: / search · J/K move · H highlight · B bookmark · Alt+←/→ history.</p>
          </div>
        )}
      </div>
    </div>
  );
}

