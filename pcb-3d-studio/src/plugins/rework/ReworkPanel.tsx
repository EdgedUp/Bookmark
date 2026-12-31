import { recordRender } from '../../utils/renderPerf';
import { requestConfirm } from '../../utils/dialogService';
import { useViewerStore } from '../../state/viewerStore';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight, BookOpen, Cable, ClipboardCheck,
  Crosshair, Download, Layers, Plus, Redo2, Route, ShieldAlert,
  Sparkles, Trash2, Undo2,
} from 'lucide-react';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, PinSummary } from '../../core/pluginTypes';
import {
  ADHESIVE_SPECS,
  COMMON_PASSIVE_VALUES,
  TERMINATION_MODES,
  WIRE_COLORS,
  autoFixModBendRadius,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  isModPlaced,
  validateBusReworkPairs,
  type ReworkBondKind,
  type ReworkBondPoint,
  type ReworkComponent,
  type ReworkExitDir,
  type ReworkKind,
  type ReworkMod,
  type ReworkMountMethod,
  type ReworkPassiveCategory,
  type ReworkPoint2D,
  type ReworkRouteStyle,
  type ReworkSide,
  type ReworkTerminationMode,
} from './reworkData';
import {
  REWORK_STATUSES,
  analyzeAffectedNets,
  autoRouteWithStatus,
  checkNetBridgeWarning,
  checkRouteObstacles,
  computeAutoClearLiftMm,
  computeWireStackOffsets,
  duplicateReworkMod,
  findNearestClearVia,
  generateTechnicianSteps,
  recommendWireSpec,
  summarizeReworkCutList,
  type ReworkObstacle,
  type ReworkStatus,
  type ReworkTravelerSnapshot,
} from './reworkRouting';
import {
  addBondPointSeededWithVerdict,
  analyzeBondSpacing,
  autoStakePoints,
  bondPointFromProjection,
  mirrorBondPoints,
  reprojectBondPoints,
  seedBondPointsFromAuto,
} from './reworkBondPoints';
import {
  createReworkHistory,
  historyCommit,
  historyRedo,
  historyUndo,
  resetReworkHistory,
} from './reworkHistory';
import { undoRedoActionForKey } from './reworkRouterClarity';
import type { JumperDiagnostic } from './reworkJumperSync';
import {
  consumeSubTabEcho, createSubTabEchoGuard, recordSubTabEmission,
  resetSubTabEchoGuard, sanitizeSubTab,
} from '../../components/ui/navKeys';
import { ReworkComplianceCard } from './ReworkComplianceCard';
import { ReworkExportTab } from './ReworkExportTab';
import { ReworkModList } from './ReworkModList';
import { ReworkPartsCard } from './ReworkPartsCard';
import { ReworkReferenceTab } from './ReworkReferenceTab';
import { ReworkRoutePreview } from './ReworkRoutePreview';
import { ReworkWireSection } from './ReworkWireSection';

export interface ReworkPanelProps {
  boardName: string;
  boardSha256?: string;
  mods: ReworkMod[];
  activeModId: string | null;
  onChangeMods: (next: ReworkMod[]) => void;
  onSelectActiveMod: (id: string | null) => void;
  pins: readonly PinSummary[];
  bomRows?: readonly BomRow[];
  geometryIndex?: GeometryIndex | null;
  ipcGeometry: IpcBoardGeometry | null;
  obstacles?: readonly ReworkObstacle[];
  selectedTargetId?: string | null;
  selectedTargetPtMm?: ReworkPoint2D | null;
  pickingTarget?: 'from' | 'to' | null;
  onSetPickingTarget?: (which: 'from' | 'to' | null) => void;
  keepOverlayVisible?: boolean;
  onToggleKeepOverlayVisible?: (keep: boolean) => void;
  /** Stage 3A: apply active remove-component mods to the what-if
   *  depopulate set (session-only, default OFF, owned by App). */
  dnpSyncOn?: boolean;
  onToggleDnpSync?: (on: boolean) => void;
  /** Active remove-component mods resolved to board components. */
  dnpSyncCount?: number;
  /** Stage 3B: include white-wire mods as what-if jumpers in
   *  connectivity queries (session-only, default OFF, owned by App).
   *  Independent of the DNP sync toggle above. */
  jumperSyncOn?: boolean;
  onToggleJumperSync?: (on: boolean) => void;
  /** Resolution diagnostics for eligible visible wire mods. */
  jumperDiagnostics?: readonly JumperDiagnostic[];
  jumperResolvedCount?: number;
  /** Open Connectivity -> Changes (what-if diff). Shown when any
   *  what-if state is active (sync on / removals / jumpers). */
  onOpenChanges?: () => void;
  whatIfActive?: boolean;
  /** Initial inner sub-tab restored from URL hash (#tab=rework&sub=...). */
  initialSubTab?: string | null;
  /** Notifies App when inner sub-tab changes (breadcrumb + URL hash). */
  onSubTabChange?: (sub: string) => void;
  onCapture3DView?: () => Promise<string | null>;
  onAutoCaptureAllMods?: () => Promise<ReworkTravelerSnapshot[]>;
  onFocusElement?: (id: string) => void;
  onPushToReview?: (mod: ReworkMod) => void;
  onToast?: (msg: string) => void;
}

type SubTab = 'editor' | 'reference' | 'export';

const inputCls = 'w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none';
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export function ReworkPanel({
  boardName,
  boardSha256,
  mods,
  activeModId,
  onChangeMods,
  onSelectActiveMod,
  pins,
  bomRows = [],
  geometryIndex = null,
  ipcGeometry,
  obstacles = [],
  selectedTargetId,
  selectedTargetPtMm,
  pickingTarget = null,
  onSetPickingTarget,
  keepOverlayVisible = false,
  onToggleKeepOverlayVisible,
  dnpSyncOn = false,
  onToggleDnpSync,
  dnpSyncCount = 0,
  jumperSyncOn = false,
  onToggleJumperSync,
  jumperDiagnostics = [],
  jumperResolvedCount = 0,
  onOpenChanges,
  whatIfActive = false,
  initialSubTab,
  onSubTabChange,
  onCapture3DView,
  onAutoCaptureAllMods,
  onFocusElement,
  onPushToReview,
  onToast,
}: ReworkPanelProps) {
  recordRender('ReworkPanel');
  const [subTab, setSubTab] = useState<SubTab>(() => {
    const initial = sanitizeSubTab('rework', initialSubTab);
    return initial === 'reference' || initial === 'export' ? initial : 'editor';
  });
  // Report sub-tab for breadcrumb/hash; adopt external resets (board
  // swap clears App state to null) without fighting local clicks: the
  // prop only changes externally or echoes our own report back.
  const prevInitialSubTabRef = useRef(initialSubTab);
  // One-shot echo guard (see navKeys): stale echoes are consumed once;
  // a later external revisit of a previously visited sub-tab adopts.
  const subTabEchoRef = useRef(createSubTabEchoGuard());
  useEffect(() => {
    if (recordSubTabEmission(subTabEchoRef.current, subTab)) {
      onSubTabChange?.(subTab);
    }
  }, [subTab, onSubTabChange]);
  useEffect(() => {
    if (prevInitialSubTabRef.current === initialSubTab) return;
    prevInitialSubTabRef.current = initialSubTab;
    const next = sanitizeSubTab('rework', initialSubTab);
    if (next === null) {
      resetSubTabEchoGuard(subTabEchoRef.current);
      setSubTab('editor');
      if (recordSubTabEmission(subTabEchoRef.current, 'editor')) {
        onSubTabChange?.('editor');
      }
    } else if (next !== subTab && !consumeSubTabEcho(subTabEchoRef.current, next)) {
      setSubTab(next as SubTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSubTab]);
  const [statusFilter, setStatusFilter] = useState<ReworkStatus | 'all'>('all');
  const [sideFilter, setSideFilter] = useState<'all' | 'TOP' | 'BOT'>('all');
  const [undoBanner, setUndoBanner] = useState<string | null>(null);
  const [deratingMode, setDeratingMode] = useState<'air' | 'vacuum'>('air');
  const [maxDropMv, setMaxDropMv] = useState(250);
  const [newCompCat, setNewCompCat] = useState<ReworkPassiveCategory>('resistor');
  const [newCompVal, setNewCompVal] = useState<string>(COMMON_PASSIVE_VALUES.resistor[5]);
  const [newCompPkg, setNewCompPkg] = useState<string>('0603');
  const [newCompMount, setNewCompMount] = useState<ReworkMountMethod>('inline-sleeve');
  const [newCompRef, setNewCompRef] = useState('R_MOD1');
  const [newCompMpn, setNewCompMpn] = useState('');

  // Parallel Bus / Multi-wire wizard
  const [busFromRaw, setBusFromRaw] = useState('');
  const [busToRaw, setBusToRaw] = useState('');
  const [searchQuery, setSearchQuery] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [viaFilter, setViaFilter] = useState('');
  const [autoStakeSpacing, setAutoStakeSpacing] = useState<string | null>(null);
  const [stakeHint, setStakeHint] = useState<string | null>(null);

  // Undo / Redo snapshot history (capped, typing-coalesced). Every edit
  // path funnels through commitMods/updateActive; edits arriving from
  // outside the panel (3D picking in App) are adopted by the sync effect
  // below so they are undoable too. Drags commit once on pointer release
  // (the router never calls back per pointermove).
  const historyRef = useRef(createReworkHistory<ReworkMod[]>());
  // canUndo/canRedo derive from state counts (not the ref) so the buttons
  // always reflect the stack; sync after EVERY history mutation below:
  // commitMods (incl. updateActive), undo, redo, external-edit adoption,
  // and the board-switch reset.
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const syncHistoryCounts = () => setHistoryCounts({
    past: historyRef.current.past.length,
    future: historyRef.current.future.length,
  });
  const panelRef = useRef<HTMLDivElement | null>(null);
  // The mods array we last handed to the parent (or adopted). A different
  // array arriving via props is an external edit; null = adopt next array
  // as the baseline (board switch).
  const expectedModsRef = useRef<ReworkMod[] | null>(mods);
  const lastKnownModsRef = useRef<ReworkMod[]>(mods);

  const commitMods = (next: ReworkMod[], undoMsg?: string, coalesceKey?: string | null) => {
    historyCommit(historyRef.current, mods, { coalesceKey: coalesceKey ?? null });
    expectedModsRef.current = next;
    lastKnownModsRef.current = next;
    syncHistoryCounts();
    if (undoMsg) setUndoBanner(undoMsg);
    onChangeMods(next);
  };

  const handleUndo = () => {
    const prev = historyUndo(historyRef.current, mods);
    if (!prev) return;
    expectedModsRef.current = prev;
    lastKnownModsRef.current = prev;
    syncHistoryCounts();
    setUndoBanner(null);
    onChangeMods(prev);
  };

  const handleRedo = () => {
    const next = historyRedo(historyRef.current, mods);
    if (!next) return;
    expectedModsRef.current = next;
    lastKnownModsRef.current = next;
    syncHistoryCounts();
    setUndoBanner(null);
    onChangeMods(next);
  };

  // External edits (3D endpoint picking, App-level add/remove) bypass
  // commitMods; snapshot the pre-edit state so Ctrl+Z undoes them too.
  useEffect(() => {
    if (expectedModsRef.current === null) {
      expectedModsRef.current = mods;
      lastKnownModsRef.current = mods;
      return;
    }
    if (mods === expectedModsRef.current) {
      lastKnownModsRef.current = mods;
      return;
    }
    historyCommit(historyRef.current, lastKnownModsRef.current);
    expectedModsRef.current = mods;
    lastKnownModsRef.current = mods;
    syncHistoryCounts();
  }, [mods]);

  const undoRef = useRef(handleUndo);
  const redoRef = useRef(handleRedo);
  undoRef.current = handleUndo;
  redoRef.current = handleRedo;

  // Board-generation reset (#2): never let Board A's undo stack survive a switch to Board B
  const boardResetFirstRunRef = useRef(true);
  useEffect(() => {
    if (boardResetFirstRunRef.current) {
      // Mount: expected/lastKnown already initialise from props.
      boardResetFirstRunRef.current = false;
    } else {
      resetReworkHistory(historyRef.current);
      // If the new board's mods already arrived with the name change,
      // adopt them now; if they lag, adopt the next array as baseline.
      if (mods !== lastKnownModsRef.current) {
        expectedModsRef.current = mods;
        lastKnownModsRef.current = mods;
      } else {
        expectedModsRef.current = null;
      }
    }
    setUndoBanner(null);
    setSearchQuery({ from: '', to: '' });
    setViaFilter('');
    syncHistoryCounts();
  }, [boardName]);

  const modsRef = useRef(mods);
  const activeIdRef = useRef(activeModId);
  const focusRef = useRef(onFocusElement);
  const pickRef = useRef(onSetPickingTarget);
  modsRef.current = mods;
  activeIdRef.current = activeModId;
  focusRef.current = onFocusElement;
  pickRef.current = onSetPickingTarget;
  const autoRouteRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? '';
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
      if (e.key === 'Escape') {
        pickRef.current?.(null);
        return;
      }
      if (isInput) return;
      const undoRedo = undoRedoActionForKey(e);
      if (undoRedo) {
        // Panel-scoped: only when focus is inside the rework panel, so
        // Ctrl+Z elsewhere in the app is never hijacked.
        const panel = panelRef.current;
        const targetInPanel = Boolean(
          panel && (panel.contains(e.target as Node) || panel.contains(document.activeElement)),
        );
        if (!targetInPanel) return;
        e.preventDefault();
        if (undoRedo === 'redo') redoRef.current();
        else undoRef.current();
        return;
      }
      if (e.key === '[' || e.key === ']') {
        const list = modsRef.current;
        if (list.length < 2) return;
        const idx = list.findIndex((m) => m.id === activeIdRef.current);
        const nextIdx = e.key === ']'
          ? (idx + 1) % list.length
          : (idx - 1 + list.length) % list.length;
        onSelectActiveMod(list[nextIdx].id);
        return;
      }
      if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = modsRef.current.find((m) => m.id === activeIdRef.current);
        if (active?.fromTarget) focusRef.current?.(active.fromTarget);
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        autoRouteRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectActiveMod]);

  const handleMoveMod = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= mods.length) return;
    const next = [...mods];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    commitMods(next);
  };

  const activeMod = useMemo(
    () => mods.find((m) => m.id === activeModId) ?? mods[0] ?? null,
    [mods, activeModId],
  );

  // Lookup target package names for heavy-wire pull-strength checks
  const targetPackages = useMemo(() => {
    if (!activeMod || bomRows.length === 0) return [];
    const pkgs: string[] = [];
    const matchTarget = (t: string) => {
      if (!t) return;
      const found = bomRows.find((r) => r.id === t || r.refDes.toLowerCase() === t.toLowerCase());
      if (found?.packageName) pkgs.push(found.packageName);
      else {
        const pinMatch = pins.find((p) => p.id === t);
        if (pinMatch) {
          const owner = bomRows.find((r) => r.id === pinMatch.componentId);
          if (owner?.packageName) pkgs.push(owner.packageName);
        }
      }
    };
    matchTarget(activeMod.fromTarget);
    matchTarget(activeMod.toTarget);
    return pkgs;
  }, [activeMod, bomRows, pins]);

  const pinNetById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pins) if (p.netName) map.set(p.id.toLowerCase(), p.netName);
    return map;
  }, [pins]);
  const liveFromNet = activeMod?.fromTarget ? (pinNetById.get(activeMod.fromTarget.toLowerCase()) ?? activeMod.fromNetName ?? null) : null;
  const liveToNet = activeMod?.toTarget ? (pinNetById.get(activeMod.toTarget.toLowerCase()) ?? activeMod.toNetName ?? null) : null;
  const compliance = useMemo(
    () => (activeMod ? evaluateReworkCompliance(activeMod, targetPackages, { fromNetName: liveFromNet, toNetName: liveToNet }) : null),
    [activeMod, targetPackages, liveFromNet, liveToNet],
  );
  const cutListSummary = useMemo(() => summarizeReworkCutList(mods), [mods]);
  const techSteps = useMemo(() => (activeMod ? generateTechnicianSteps(activeMod) : []), [activeMod]);
  const obstacleHits = useMemo(() => {
    if (!activeMod || !compliance || activeMod.kind === 'deadbug' || activeMod.kind === 'remove-component' || obstacles.length === 0) return [];
    const route = buildReworkRoute(activeMod);
    const radius = Math.max(0.8, compliance.wire.minBendRadiusMm);
    if (route.viaIndex !== null && activeMod.toSide && activeMod.toSide !== activeMod.side) {
      const leg1 = buildReworkFilletedCenterline(route.points.slice(0, route.viaIndex + 1), radius, 8);
      const leg2 = buildReworkFilletedCenterline(route.points.slice(route.viaIndex), radius, 8);
      return [
        ...checkRouteObstacles(leg1, obstacles, activeMod.side),
        ...checkRouteObstacles(leg2, obstacles, activeMod.toSide),
      ];
    }
    const centerline = buildReworkFilletedCenterline(route.points, radius, 8);
    return checkRouteObstacles(centerline, obstacles, activeMod.side);
  }, [activeMod, compliance, obstacles]);
  const wireStackAnalysis = useMemo(() => computeWireStackOffsets(mods), [mods]);

  const pinsForTarget = (target: string): readonly PinSummary[] => {
    if (!target) return [];
    const norm = target.toLowerCase();
    const direct = pins.filter((p) => p.componentId.toLowerCase() === norm || p.refDes.toLowerCase() === norm);
    if (direct.length > 0) return direct.slice(0, 120);
    const owned = pins.find((p) => p.id.toLowerCase() === norm);
    if (!owned) return [];
    return pins.filter((p) => p.componentId === owned.componentId).slice(0, 120);
  };

  const fromNetName = liveFromNet;
  const toNetName = liveToNet;
  const netBridgeWarning = useMemo(
    () => (activeMod && activeMod.kind !== 'remove-component' ? checkNetBridgeWarning(fromNetName, toNetName, activeMod.cutTraceRequired) : null),
    [activeMod, fromNetName, toNetName],
  );

  const affectedNets = useMemo(
    () => (activeMod && activeMod.kind !== 'remove-component' ? analyzeAffectedNets(activeMod, pins) : null),
    [activeMod, pins],
  );

  const pinOptions = useMemo(() => pins.slice(0, 600).map((p) => p.id), [pins]);

  const updateActive = (patch: Partial<ReworkMod>) => {
    if (!activeMod) return;
    let nextPatch = patch;
    // Stakes ride the wire: any route-geometry change (bend add/move/delete/
    // clear, endpoint move, via move, route style, auto-route, bend relax,
    // XY edits) reprojects custom stakes at their arc length tMm; legacy
    // x/y-only stakes snap to the nearest segment and gain a tMm. Patches
    // that set customBondPoints themselves (stake edits, swap) opt out.
    const routeKeys: Array<keyof ReworkMod> = ['waypoints', 'fromPt', 'toPt', 'transitionViaPt', 'routeStyle', 'toSide'];
    if (
      activeMod.customBondPoints?.length &&
      !('customBondPoints' in patch) &&
      routeKeys.some((k) => k in patch)
    ) {
      const nextMod = { ...activeMod, ...patch };
      nextPatch = {
        ...patch,
        customBondPoints: reprojectBondPoints(buildReworkRoute(nextMod).points, activeMod.customBondPoints),
      };
    }
    const patchKeys = Object.keys(patch);
    const coalesceKey =
      patchKeys.length > 0 && patchKeys.every((k) => k === 'label' || k === 'notes')
        ? `field:${activeMod.id}:${patchKeys.sort().join(',')}`
        : null;
    commitMods(
      mods.map((m) => (m.id === activeMod.id ? { ...m, ...nextPatch } : m)),
      undefined,
      coalesceKey,
    );
  };

  /** Effective stakes for display/editing: custom, or auto seeded with tMm. */
  const effectiveBondPoints = (mod: ReworkMod): { points: ReworkBondPoint[]; isCustom: boolean } => {
    if (mod.customBondPoints?.length) return { points: mod.customBondPoints, isCustom: true };
    const route = buildReworkRoute(mod);
    return { points: seedBondPointsFromAuto(route.points, route.bondPoints), isCustom: false };
  };
  const commitBondPoints = (next: ReworkBondPoint[]) =>
    updateActive({ customBondPoints: next.length ? next : undefined });

  useEffect(() => { setStakeHint(null); }, [activeModId]);

  /**
   * Add a stake through the 1 mm duplicate guard. A rejection surfaces the
   * hint in the stake UI (and a toast) instead of silently doing nothing;
   * with existing custom stakes it also skips the commit so no spurious
   * undo entry is created. Against auto stakes the seeded set still
   * commits (existing behaviour: first interaction keeps the auto stakes).
   */
  const addStakeWithHint = (
    routePoints: readonly ReworkPoint2D[],
    autoPoints: readonly ReworkPoint2D[],
    bp: ReworkBondPoint,
  ) => {
    if (!activeMod) return;
    const verdict = addBondPointSeededWithVerdict(routePoints, activeMod.customBondPoints, autoPoints, bp);
    if (!verdict.added) {
      setStakeHint(verdict.hint);
      if (verdict.hint) onToast?.(verdict.hint);
      if (!activeMod.customBondPoints?.length) commitBondPoints(verdict.points);
      return;
    }
    setStakeHint(null);
    commitBondPoints(verdict.points);
  };

  const handleCreateMod = (kind: ReworkKind, pick: 'from' | 'to' | null = 'from') => {
    const next = createDefaultReworkMod(mods.length + 1, kind);
    commitMods([...mods, next]);
    onSelectActiveMod(next.id);
    onSetPickingTarget?.(pick);
    setSubTab('editor');
    onToast?.(
      kind === 'remove-component'
        ? `Started ${next.label} — click or right-click component to remove (DNP).`
        : kind === 'deadbug'
          ? `Started ${next.label} — click or right-click mounting location in 3D.`
          : `Started ${next.label} — click or right-click Start Pad (A) in 3D.`,
    );
  };

  const handleDuplicateMod = (src: ReworkMod) => {
    const copy = duplicateReworkMod(src, mods.length + 1);
    commitMods([...mods, copy]);
    onSelectActiveMod(copy.id);
    onToast?.(`Duplicated ${src.label} → ${copy.label}`);
  };

  const handleDeleteMod = (id: string) => {
    const doomed = mods.find((m) => m.id === id);
    const remaining = mods.filter((m) => m.id !== id);
    commitMods(remaining, doomed ? `Deleted ${doomed.label}` : 'Deleted modification');
    if (activeModId === id) onSelectActiveMod(remaining[0]?.id ?? null);
  };

  const handleSelectPinForEnd = (which: 'from' | 'to', rawInput: string) => {
    const pinId = rawInput.trim();
    if (!pinId) {
      if (which === 'from') updateActive({ fromTarget: '', fromTargetResolved: false, fromNetName: null });
      else updateActive({ toTarget: '', toTargetResolved: false, toNetName: null });
      return;
    }
    const lower = pinId.toLowerCase();
    const matchedPin = pins.find(
      (p) =>
        p.id.toLowerCase() === lower ||
        `${p.refDes}.${p.number}`.toLowerCase() === lower,
    );
    const resolvedId = matchedPin?.id ?? pinId;
    const box = geometryIndex?.getBox(resolvedId);
    const pt = box
      ? { xMm: Number((box.center[0] * 1000).toFixed(2)), yMm: Number((-box.center[2] * 1000).toFixed(2)) }
      : undefined;
    const ownerCompId = matchedPin?.componentId ?? resolvedId;
    const ownerRow = bomRows.find((r) => r.id === ownerCompId || r.refDes.toLowerCase() === ownerCompId.toLowerCase());
    const detectedSide: ReworkSide | undefined =
      which === 'from' && ownerRow?.side
        ? ownerRow.side.toUpperCase().includes('BOT') ? 'BOT' : 'TOP'
        : undefined;
    const resolved = Boolean(pt);
    if (which === 'from') {
      updateActive({
        fromTarget: resolvedId,
        fromTargetResolved: resolved,
        fromNetName: matchedPin?.netName ?? null,
        ...(pt ? { fromPt: pt } : {}),
        ...(detectedSide ? { side: detectedSide } : {}),
      });
    } else {
      updateActive({ toTarget: resolvedId, toTargetResolved: resolved, toNetName: matchedPin?.netName ?? null, ...(pt ? { toPt: pt } : {}) });
    }
  };

  const handleSwapEnds = () => {
    if (!activeMod || activeMod.kind === 'remove-component') return;
    const routePts = buildReworkRoute(activeMod).points;
    updateActive({
      waypoints: [...activeMod.waypoints].reverse(),
      ...(activeMod.customBondPoints?.length
        ? { customBondPoints: mirrorBondPoints(routePts, activeMod.customBondPoints) }
        : {}),
      side: activeMod.toSide ?? activeMod.side,
      toSide: activeMod.toSide ? activeMod.side : undefined,
      fromTarget: activeMod.toTarget,
      fromPt: activeMod.toPt,
      fromTargetResolved: activeMod.toTargetResolved,
      fromNetName: activeMod.toNetName,
      fromDisplayLabel: activeMod.toDisplayLabel,
      fromExitDir: activeMod.toExitDir,
      fromTerminationMode: activeMod.toTerminationMode,
      fromHeatshrink: activeMod.toHeatshrink,
      toTarget: activeMod.fromTarget,
      toPt: activeMod.fromPt,
      toTargetResolved: activeMod.fromTargetResolved,
      toNetName: activeMod.fromNetName,
      toDisplayLabel: activeMod.fromDisplayLabel,
      toExitDir: activeMod.fromExitDir,
      toTerminationMode: activeMod.fromTerminationMode,
      toHeatshrink: activeMod.fromHeatshrink,
    });
    onToast?.(`Swapped Start (A) ↔ End (B) on ${activeMod.label}`);
  };

  const handleGenerateBusMods = () => {
    const froms = busFromRaw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    const tos = busToRaw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    if (froms.length === 0 || tos.length === 0) {
      onToast?.('Enter matching From and To pin/pad lists separated by commas or newlines.');
      return;
    }
    if (froms.length !== tos.length) {
      onToast?.(`⛔ Bus wizard rejected: ${froms.length} From vs ${tos.length} To target(s) — lists must match exactly. Nothing generated.`);
      return;
    }
    if (froms.length > 16) {
      onToast?.('⛔ Bus wizard rejected: maximum 16 pairs per batch. Nothing generated.');
      return;
    }
    const resolveEnd = (raw: string) => {
      const lower = raw.toLowerCase();
      const pin = pins.find((p) => p.id.toLowerCase() === lower || `${p.refDes}.${p.number}`.toLowerCase() === lower);
      const targetId = pin?.id ?? raw;
      const box = geometryIndex?.getBox(targetId);
      return {
        targetId,
        pt: box ? { xMm: Number((box.center[0] * 1000).toFixed(2)), yMm: Number((-box.center[2] * 1000).toFixed(2)) } : null,
        netName: pin?.netName ?? null,
      };
    };
    const pairs = froms.map((from, i) => {
      const f = resolveEnd(from);
      const t = resolveEnd(tos[i]);
      return { fromTarget: f.targetId, toTarget: t.targetId, fromPt: f.pt, toPt: t.pt, fromNetName: f.netName, toNetName: t.netName };
    });
    const errors = validateBusReworkPairs(pairs);
    if (errors.length > 0) {
      onToast?.(`⛔ Bus wizard rejected — unresolved target(s): ${errors.join('; ')}. No wires generated and no coordinates invented; fix the target IDs and retry.`);
      return;
    }
    const created: ReworkMod[] = pairs.map((pair, i) => {
      const m = createDefaultReworkMod(mods.length + i + 1, 'white-wire');
      m.fromTarget = pair.fromTarget;
      m.toTarget = pair.toTarget;
      m.fromPt = pair.fromPt!;
      m.toPt = pair.toPt!;
      m.fromTargetResolved = true;
      m.toTargetResolved = true;
      m.fromNetName = pair.fromNetName;
      m.toNetName = pair.toNetName;
      m.liftHeightMm = 1.8 + (i % 3) * 0.4;
      return m;
    });
    commitMods([...mods, ...created]);
    onSelectActiveMod(created[0].id);
    setBusFromRaw('');
    setBusToRaw('');
    const netWarnings = created
      .map((m) => checkNetBridgeWarning(m.fromNetName, m.toNetName, m.cutTraceRequired))
      .filter((w) => w && w.severity !== 'ok');
    onToast?.(`Generated ${created.length} staggered bus rework wire(s).${netWarnings.length ? ` ⚠ ${netWarnings.length} net-bridge warning(s) — see compliance before releasing traveler.` : ''}`);
  };

  const handleAddComponent = () => {
    if (!activeMod) return;
    const comp: ReworkComponent = {
      id: `rc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      refDes: newCompRef.trim() || `${newCompCat.toUpperCase().slice(0, 1)}_MOD${activeMod.components.length + 1}`,
      category: newCompCat,
      value: newCompVal,
      partNumber: newCompMpn.trim(),
      pkg: newCompPkg,
      mountMethod: newCompMount,
      sleeved: newCompMount === 'inline-sleeve',
      notes: '',
    };
    updateActive({
      kind: activeMod.kind === 'white-wire' ? 'wire-and-deadbug' : activeMod.kind,
      components: [...activeMod.components, comp],
    });
    setNewCompMpn('');
    setNewCompRef(`${newCompCat.toUpperCase().slice(0, 1)}_MOD${activeMod.components.length + 2}`);
  };

  const handleAutoSizeWire = () => {
    if (!activeMod || !compliance) return;
    const rec = recommendWireSpec({
      expectedCurrentA: activeMod.expectedCurrentA,
      expectedVoltageV: activeMod.expectedVoltageV,
      lengthMm: compliance.route.totalWithSlackMm,
      maxVoltageDropMv: maxDropMv,
      deratingMode,
    });
    if (!rec.wire) return;
    updateActive({ wire: { ...activeMod.wire, useCustom: false, specId: rec.wire.id } });
    onToast?.(rec.note);
  };

  const handleAutoRoute = () => {
    if (!activeMod) return;
    const result = autoRouteWithStatus(activeMod, obstacles);
    if (result.status === 'blocked') {
      onToast?.(`Auto-route BLOCKED for ${activeMod.label} (${result.remainingHits} obstacle hit(s) remain — route manually).`);
      return;
    }
    updateActive({ waypoints: result.waypoints });
    if (result.status === 'detour') {
      onToast?.(`Auto-routed ${activeMod.label} (detour, ${result.waypoints.length} waypoint(s), ${result.remainingHits} hit(s)).`);
    } else {
      onToast?.(
        result.waypoints.length > 0
          ? `Auto-routed ${activeMod.label} with ${result.waypoints.length} obstacle-avoiding waypoint(s).`
          : `${activeMod.label} has a clear direct path.`,
      );
    }
  };
  autoRouteRef.current = handleAutoRoute;

  const handleAutoFixBends = () => {
    if (!activeMod) return;
    const fixed = autoFixModBendRadius(activeMod);
    updateActive({ waypoints: fixed });
    onToast?.(
      fixed.length !== activeMod.waypoints.length
        ? `Relaxed bends on ${activeMod.label} (${fixed.length} waypoint(s)) to meet IPC min bend radius.`
        : `${activeMod.label} already satisfies minimum bend radius.`,
    );
  };

  const handleAutoClearHeight = () => {
    if (!activeMod) return;
    const route = buildReworkRoute(activeMod);
    const res = computeAutoClearLiftMm(route.points, obstacles, activeMod.side, compliance?.wire.odMm ?? 0.56);
    updateActive({ liftHeightMm: res.liftHeightMm });
    onToast?.(
      res.maxObstacleHeightMm > 0
        ? `Set arch height to ${res.liftHeightMm.toFixed(1)} mm to clear ${res.clearedCount} part(s) (tallest ${res.maxObstacleHeightMm.toFixed(1)} mm).`
        : 'Route clears all parts at 0 mm (flush on PCB).',
    );
  };

  const hasWire = Boolean(activeMod && activeMod.kind !== 'deadbug' && activeMod.kind !== 'remove-component');

  return (
    <div
      ref={panelRef}
      data-testid="rework-panel"
      className="flex h-full flex-col overflow-hidden text-xs text-slate-200 outline-none"
    >
      {/* Sub-navigation */}
      <div className="flex items-center gap-1 border-b border-slate-800 p-2">
        {([
          ['editor', 'Mods & Router', Cable],
          ['reference', 'IPC & Wire DB', BookOpen],
          ['export', 'Traveler', Download],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            data-testid={`rework-tab-${id}`}
            onClick={() => setSubTab(id)}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              subTab === id
                ? 'border border-cyan-600/70 bg-cyan-950/80 text-cyan-200'
                : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3 w-3" /> {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-3">
        {subTab === 'editor' && (
          <>
            {/* Active Mod List + Undo/Redo + Keep 3D */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Mods ({mods.length})
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={handleUndo} disabled={historyCounts.past === 0} title="Undo (Ctrl+Z)" className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-white disabled:opacity-30">
                    <Undo2 className="h-3 w-3" />
                  </button>
                  <button type="button" onClick={handleRedo} disabled={historyCounts.future === 0} title="Redo (Ctrl+Shift+Z / Ctrl+Y)" className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-white disabled:opacity-30">
                    <Redo2 className="h-3 w-3" />
                  </button>
                  <button type="button" data-testid="rework-add-mod-btn" onClick={() => handleCreateMod('white-wire')}
                    className="inline-flex items-center gap-0.5 rounded border border-cyan-600/70 bg-cyan-950/80 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/70">
                    <Plus className="h-3 w-3" /> Wire
                  </button>
                  <button type="button" data-testid="rework-add-remove-btn" onClick={() => handleCreateMod('remove-component')}
                    className="inline-flex items-center gap-0.5 rounded border border-rose-700/70 bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-900/70">
                    <Plus className="h-3 w-3" /> Remove
                  </button>
                  <button type="button" onClick={() => handleCreateMod('deadbug')}
                    className="inline-flex items-center gap-0.5 rounded border border-amber-700/70 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-900/70">
                    <Plus className="h-3 w-3" /> Deadbug
                  </button>
                </div>
              </div>

              {onToggleKeepOverlayVisible && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={keepOverlayVisible}
                    onChange={(e) => onToggleKeepOverlayVisible(e.target.checked)}
                    className="h-3 w-3 accent-cyan-500"
                  />
                  <Layers className="h-3 w-3 text-cyan-400" />
                  Keep 3D rework overlay visible on all tabs
                </label>
              )}

              {onToggleDnpSync && (
                <label
                  className={`flex cursor-pointer items-start gap-1.5 rounded border px-2 py-1.5 text-[10px] ${dnpSyncOn ? 'border-rose-600/70 bg-rose-950/50 text-rose-200' : 'border-slate-800 bg-slate-950/60 text-slate-400'}`}
                  title="Session-only what-if: hide bodies and ban component-through paths for active (visible) remove-component mods, unioned with manual virtual removals. Manual undo is untouched; turning this off restores rework-only parts."
                >
                  <input
                    type="checkbox"
                    data-testid="rework-dnp-sync-toggle"
                    checked={dnpSyncOn}
                    onChange={(e) => onToggleDnpSync(e.target.checked)}
                    className="mt-px h-3 w-3 accent-rose-500"
                  />
                  <span>
                    Apply DNP mods visually &amp; to connectivity (what-if)
                    <span className="block text-[9px] opacity-80">
                      {dnpSyncCount} active remove-component mod{dnpSyncCount === 1 ? '' : 's'} resolved
                      {dnpSyncOn
                        ? ' — WHAT-IF active; not the as-built board.'
                        : ' — off by default; mods are markers only.'}
                    </span>
                  </span>
                </label>
              )}

              {onToggleJumperSync && (
                <div
                  className={`rounded border px-2 py-1.5 text-[10px] ${jumperSyncOn ? 'border-fuchsia-600/70 bg-fuchsia-950/50 text-fuchsia-200' : 'border-slate-800 bg-slate-950/60 text-slate-400'}`}
                >
                  <label
                    className="flex cursor-pointer items-start gap-1.5"
                    title="Session-only what-if: visible white-wire / wire-and-deadbug mods (wire leg only) become estimated jumpers for pathfinding and the power tree, with lifted-lead terminations modeled (lead severed from pad/component). Exact pads only; component-only targets are skipped. Trace cuts are NOT severed. Independent of DNP sync."
                  >
                    <input
                      type="checkbox"
                      data-testid="rework-jumper-sync-toggle"
                      checked={jumperSyncOn}
                      onChange={(e) => onToggleJumperSync(e.target.checked)}
                      className="mt-px h-3 w-3 accent-fuchsia-500"
                    />
                    <span>
                      Include white-wire mods as what-if jumpers
                      <span className="block text-[9px] opacity-80">
                        {jumperResolvedCount} jumper{jumperResolvedCount === 1 ? '' : 's'} resolved
                        {' · '}
                        {jumperDiagnostics.filter((d) => d.status === 'skipped').length} skipped
                        {jumperSyncOn
                          ? ' — WHAT-IF active; estimated, not as-built copper.'
                          : ' — off by default; mods are markers only.'}
                      </span>
                    </span>
                  </label>
                  {jumperDiagnostics.length > 0 && (
                    <ul data-testid="rework-jumper-diagnostics" className="mt-1 space-y-0.5 text-[9px] opacity-90">
                      {jumperDiagnostics.slice(0, 5).map((d) => (
                        <li key={d.modId} className="font-mono">
                          {d.status === 'resolved' ? '⤳' : '⊘'} {d.message}
                        </li>
                      ))}
                      {jumperDiagnostics.length > 5 && (
                        <li>+{jumperDiagnostics.length - 5} more</li>
                      )}
                    </ul>
                  )}
                </div>
              )}

              {onOpenChanges && (whatIfActive || dnpSyncOn || jumperSyncOn) && (
                <button
                  type="button"
                  data-testid="rework-open-changes-btn"
                  onClick={onOpenChanges}
                  title="Open the What-If From-To Change Diff (severed / bridged / rerouted paths and rails)"
                  className="inline-flex min-h-[28px] items-center gap-1 self-start rounded border border-cyan-600/70 bg-cyan-950/60 px-2 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  View what-if Changes →
                </button>
              )}

              {undoBanner && (
                <div className="flex items-center justify-between gap-2 rounded border border-amber-600/60 bg-amber-950/40 px-2 py-1 text-[10px] text-amber-200">
                  <span>{undoBanner}</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={handleUndo} className="rounded border border-amber-500/70 bg-amber-900/60 px-1.5 py-0.5 font-semibold text-amber-100 hover:bg-amber-800/70">Undo</button>
                    <button type="button" onClick={() => setUndoBanner(null)} className="text-amber-300/70 hover:text-amber-100">Dismiss</button>
                  </div>
                </div>
              )}

              <ReworkModList
                mods={mods}
                activeModId={activeMod?.id ?? null}
                statusFilter={statusFilter}
                onChangeStatusFilter={setStatusFilter}
                sideFilter={sideFilter}
                onChangeSideFilter={setSideFilter}
                pins={pins}
                onSelectActiveMod={onSelectActiveMod}
                onMoveMod={handleMoveMod}
                onDuplicateMod={handleDuplicateMod}
                onToggleVisible={(id) => commitMods(mods.map((x) => (x.id === id ? { ...x, visible: !x.visible } : x)))}
                onDeleteMod={handleDeleteMod}
                onFocusElement={onFocusElement}
              />

              {cutListSummary.wireGroups.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 font-mono text-[9px] text-slate-300">
                  <span className="font-sans font-semibold text-slate-400">Cut-List:</span>
                  {cutListSummary.wireGroups.map((g, i) => (
                    <span key={`${g.spec}-${g.colorHex}-${i}`} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full border border-slate-600" style={{ background: g.colorHex }} />
                      {g.spec}: <strong>{g.totalMm.toFixed(0)}mm</strong> ({g.count}×)
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive 2D Route Preview */}
            <ReworkRoutePreview
              mods={sideFilter === 'all' ? mods : mods.filter((m) => m.side === sideFilter || m.toSide === sideFilter)}
              activeModId={activeMod?.id ?? null}
              ipcGeometry={ipcGeometry}
              obstacles={obstacles}
              onSelectMod={onSelectActiveMod}
              boardKey={boardName}
              onSetWaypoints={hasWire ? (pts) => updateActive({ waypoints: pts }) : undefined}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canUndo={historyCounts.past > 0}
              canRedo={historyCounts.future > 0}
              onMoveWaypoint={activeMod ? (idx, pt) => updateActive({ waypoints: activeMod.waypoints.map((wp, i) => (i === idx ? pt : wp)) }) : undefined}
              onDeleteWaypoint={activeMod ? (idx) => updateActive({ waypoints: activeMod.waypoints.filter((_, i) => i !== idx) }) : undefined}
              onMoveCutPt={activeMod ? (pt) => updateActive({ cutPt: pt }) : undefined}
              onMoveBondPoint={activeMod ? (idx, pt) => {
                const { points } = effectiveBondPoints(activeMod);
                commitBondPoints(points.map((bp, i) => (i === idx ? { ...bp, xMm: pt.xMm, yMm: pt.yMm, tMm: pt.tMm } : bp)));
              } : undefined}
              onAddBondPoint={activeMod ? (bp) => {
                const route = buildReworkRoute(activeMod);
                addStakeWithHint(route.points, route.bondPoints, bp);
              } : undefined}
              onDeleteBondPoint={activeMod ? (idx) => {
                const { points } = effectiveBondPoints(activeMod);
                commitBondPoints(points.filter((_, i) => i !== idx));
              } : undefined}
              onPlaceCut={activeMod ? (pt) => updateActive({ cutTraceRequired: true, cutPt: pt }) : undefined}
              onPlaceVia={activeMod ? (pt) => updateActive({
                toSide: activeMod.toSide && activeMod.toSide !== activeMod.side
                  ? activeMod.toSide
                  : (activeMod.side === 'TOP' ? 'BOT' : 'TOP'),
                transitionViaPt: pt,
              }) : undefined}
              onMoveViaPt={activeMod ? (pt) => updateActive({ transitionViaPt: pt }) : undefined}
            />

            {pickingTarget && (
              <div className="flex items-center justify-between rounded border border-amber-500/70 bg-amber-950/50 px-2.5 py-1.5 text-[10px] text-amber-200">
                <span>Click any pad/part in 3D to set <strong>{pickingTarget === 'from' ? 'Start Pad (A)' : 'End Pad (B)'}</strong>…</span>
                <button type="button" onClick={() => onSetPickingTarget?.(null)} className="rounded border border-amber-500/60 px-1.5 py-0.5 text-[9px] hover:bg-amber-900/60">Cancel</button>
              </div>
            )}

            {activeMod && compliance && (
              <>
                {!isModPlaced(activeMod) && (
                  <div className="rounded border border-cyan-700/60 bg-cyan-950/30 px-2.5 py-1.5 text-[10px] text-cyan-200">
                    {activeMod.kind === 'remove-component'
                      ? 'Pick or right-click the component to remove (DNP) on the 3D board.'
                      : activeMod.kind === 'deadbug'
                        ? 'Pick or right-click the mounting location on the 3D board.'
                        : !activeMod.fromTarget
                          ? 'Right-click a pad/part in 3D → Start white wire (A), or click Pick 3D below.'
                          : 'Now right-click or click Pick 3D on the second pad (B) to plot the wire in 3D.'}
                  </div>
                )}

                {/* Basics, Status & Lift Height */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Label</span>
                      <input className={inputCls} value={activeMod.label} onChange={(e) => updateActive({ label: e.target.value })} /></label>
                    <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Type</span>
                      <select className={inputCls} value={activeMod.kind} onChange={(e) => updateActive({ kind: e.target.value as ReworkKind })}>
                        <option value="white-wire">White Wire</option>
                        <option value="deadbug">Deadbug</option>
                        <option value="wire-and-deadbug">Wire + DB</option>
                        <option value="remove-component">Remove (DNP)</option>
                      </select></label>
                    <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Side</span>
                      <select className={inputCls} value={activeMod.side} onChange={(e) => updateActive({ side: e.target.value as ReworkSide })}>
                        <option value="TOP">TOP</option><option value="BOT">BOT</option>
                      </select></label>
                    <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Status</span>
                      <select className={inputCls} value={activeMod.status ?? 'proposed'} onChange={(e) => updateActive({ status: e.target.value as ReworkStatus })}>
                        {REWORK_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select></label>
                  </div>

                  {/* Start / End Pads with Exact Pin Picker */}
                  <datalist id="rework-pin-options">{pinOptions.map((id) => <option key={id} value={id} />)}</datalist>
                  <div className="space-y-1.5">
                    {activeMod.kind !== 'remove-component' && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleSwapEnds}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-700 hover:text-cyan-200"
                          title="Swap Start (A) and End (B) targets, coordinates, and termination modes"
                        >
                          <ArrowLeftRight className="h-2.5 w-2.5" /> Swap A ↔ B
                        </button>
                      </div>
                    )}
                    {([
                      ['from', activeMod.kind === 'remove-component' ? 'Target Part (DNP)' : 'Start Pad (A)', activeMod.fromTarget, activeMod.fromPt, fromNetName],
                      ...(activeMod.kind === 'remove-component' ? [] : [['to', 'End Pad (B)', activeMod.toTarget, activeMod.toPt, toNetName] as const]),
                    ] as const).map(([which, label, target, pt, netName]) => {
                      const compPins = pinsForTarget(target);
                      const needsFirstPick = !isModPlaced(activeMod) && which === 'from';
                      return (
                        <div
                          key={which}
                          className={`rounded border p-1.5 space-y-1 ${needsFirstPick ? 'border-amber-500/80 bg-amber-950/20 ring-1 ring-amber-500/30' : 'border-slate-800/80 bg-slate-950/60'}`}
                        >
                          {needsFirstPick && (
                            <div className="text-[9px] font-medium text-amber-200">
                              Step 1: Search a net/RefDes below, or right-click a pad in 3D.
                            </div>
                          )}
                          {target && (which === 'from' ? activeMod.fromTargetResolved : activeMod.toTargetResolved) === false && (
                            <div className="text-[9px] font-semibold text-rose-300">⛔ Unresolved target — not on this board. Coordinates unverified; traveler blocked.</div>
                          )}
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-[10px] font-semibold ${which === 'from' ? 'text-amber-300' : 'text-cyan-300'}`}>
                              {label} {netName && <span className="font-mono font-normal text-slate-400">({netName})</span>}
                            </span>
                            <div className="flex items-center gap-1">
                              {selectedTargetId && (
                                <button type="button" onClick={() => {
                                  const selPin = pins.find((p) => p.id.toLowerCase() === selectedTargetId.toLowerCase());
                                  if (which === 'from') updateActive({ fromTarget: selectedTargetId, fromTargetResolved: Boolean(selectedTargetPtMm), fromNetName: selPin?.netName ?? null, ...(selectedTargetPtMm ? { fromPt: selectedTargetPtMm } : {}) });
                                  else updateActive({ toTarget: selectedTargetId, toTargetResolved: Boolean(selectedTargetPtMm), toNetName: selPin?.netName ?? null, ...(selectedTargetPtMm ? { toPt: selectedTargetPtMm } : {}) });
                                }} className="rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200">Use Sel</button>
                              )}
                              {target && onFocusElement && (
                                <button type="button" onClick={() => onFocusElement(target)} className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300" title="Focus in 3D">
                                  <Crosshair className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <input className={inputCls} list="rework-pin-options" placeholder="e.g. pin/U1.3 or U1.3" value={target}
                            onChange={(e) => handleSelectPinForEnd(which, e.target.value)} />
                          <input
                            type="search"
                            className="w-full rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-cyan-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
                            placeholder="Search by net name, RefDes, or pin…"
                            value={searchQuery[which]}
                            onChange={(e) => setSearchQuery((prev) => ({ ...prev, [which]: e.target.value }))}
                            aria-label={`Search net name or pin for ${label}`}
                          />
                          {searchQuery[which].trim().length > 0 && (() => {
                            const q = searchQuery[which].trim().toLowerCase();
                            const matches = pins
                              .filter((p) =>
                                (p.netName && p.netName.toLowerCase().includes(q)) ||
                                p.refDes.toLowerCase().includes(q) ||
                                `${p.refDes}.${p.number}`.toLowerCase().includes(q) ||
                                (p.name && p.name.toLowerCase().includes(q)) ||
                                p.id.toLowerCase().includes(q),
                              )
                              .slice(0, 8);
                            return (
                              <div className="max-h-28 overflow-y-auto rounded border border-cyan-800/60 bg-slate-950/95 divide-y divide-slate-800/70">
                                {matches.length === 0 ? (
                                  <div className="px-2 py-1 text-[9px] text-slate-400">No pins or nets match &ldquo;{searchQuery[which]}&rdquo;</div>
                                ) : (
                                  matches.map((mp) => (
                                    <button
                                      key={mp.id}
                                      type="button"
                                      onClick={() => {
                                        handleSelectPinForEnd(which, mp.id);
                                        setSearchQuery((prev) => ({ ...prev, [which]: '' }));
                                      }}
                                      className="flex w-full items-center justify-between gap-1.5 px-2 py-1 text-left text-[10px] hover:bg-cyan-950/60"
                                    >
                                      <span className="font-mono font-semibold text-slate-100">{mp.refDes}.{mp.number}</span>
                                      <span className="truncate font-mono text-cyan-300">{mp.netName || mp.name || '—'}</span>
                                    </button>
                                  ))
                                )}
                              </div>
                            );
                          })()}
                          {compPins.length > 0 && activeMod.kind !== 'remove-component' && (
                            <select
                              className="w-full rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-cyan-200"
                              value={compPins.some((cp) => cp.id === target) ? target : ''}
                              onChange={(e) => handleSelectPinForEnd(which, e.target.value)}
                              aria-label={`Select exact pin for ${label}`}
                            >
                              <option value="">Snap to exact pin ({compPins.length})…</option>
                              {compPins.map((cp) => (
                                <option key={cp.id} value={cp.id}>
                                  {cp.refDes}.{cp.number}{cp.netName ? ` (${cp.netName})` : ''}
                                </option>
                              ))}
                            </select>
                          )}
                          <div className="grid grid-cols-2 gap-1">
                            <input type="number" step="0.5" className={`${inputCls} font-mono text-[10px]`} value={pt.xMm}
                              onChange={(e) => { const xMm = Number(e.target.value) || 0; which === 'from' ? updateActive({ fromPt: { ...pt, xMm } }) : updateActive({ toPt: { ...pt, xMm } }); }} />
                            <input type="number" step="0.5" className={`${inputCls} font-mono text-[10px]`} value={pt.yMm}
                              onChange={(e) => { const yMm = Number(e.target.value) || 0; which === 'from' ? updateActive({ fromPt: { ...pt, yMm } }) : updateActive({ toPt: { ...pt, yMm } }); }} />
                          </div>
                          {activeMod.kind !== 'remove-component' && (() => {
                            const termMode: ReworkTerminationMode = (which === 'from' ? activeMod.fromTerminationMode : activeMod.toTerminationMode) ?? 'pad-with-lead';
                            const heatshrink = Boolean(which === 'from' ? activeMod.fromHeatshrink : activeMod.toHeatshrink);
                            const isCompCenter = compPins.length > 0 && !compPins.some((cp) => cp.id === target);
                            return (
                              <div className="space-y-1 pt-0.5 border-t border-slate-800/70">
                                {isCompCenter && (
                                  <div className="text-[9px] text-amber-300/90">
                                    ⚠ Currently anchored at package center — select an exact pin above for true pad/signal placement.
                                  </div>
                                )}
                                <div className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className={`text-[9px] uppercase ${termMode !== 'pad-with-lead' ? 'font-semibold text-amber-300' : 'text-slate-400'}`}>
                                      Termination {termMode !== 'pad-with-lead' ? '· LIFTED' : '/ Lift Lead'}
                                    </span>
                                    {termMode !== 'pad-with-lead' && (
                                      <button
                                        type="button"
                                        onClick={() => which === 'from'
                                          ? updateActive({ fromTerminationMode: 'pad-with-lead', fromHeatshrink: false })
                                          : updateActive({ toTerminationMode: 'pad-with-lead', toHeatshrink: false })}
                                        className="rounded border border-slate-700 bg-slate-800 px-1 py-0 text-[9px] text-slate-200 hover:border-cyan-500 hover:text-cyan-200"
                                        title="Reset this end to a normal flush pad solder joint"
                                      >
                                        Reset to Pad
                                      </button>
                                    )}
                                  </div>
                                  <select
                                    className="w-full rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[10px] text-slate-100"
                                    value={termMode}
                                    onChange={(e) => {
                                      const next = e.target.value as ReworkTerminationMode;
                                      const autoHs = next === 'lifted-lead' || next === 'lifted-lead-and-pad';
                                      if (which === 'from') {
                                        updateActive({
                                          fromTerminationMode: next,
                                          ...(autoHs && activeMod.fromHeatshrink === undefined ? { fromHeatshrink: true } : {}),
                                        });
                                      } else {
                                        updateActive({
                                          toTerminationMode: next,
                                          ...(autoHs && activeMod.toHeatshrink === undefined ? { toHeatshrink: true } : {}),
                                        });
                                      }
                                    }}
                                    aria-label={`Termination mode for ${label}`}
                                  >
                                    {TERMINATION_MODES.map((tm) => (
                                      <option key={tm.id} value={tm.id} title={tm.description}>{tm.label}</option>
                                    ))}
                                  </select>
                                </div>
                                {(termMode === 'lifted-lead' || termMode === 'lifted-lead-and-pad') && (
                                  <label className="flex items-center gap-1.5 text-[10px] text-amber-200 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      className="accent-amber-500"
                                      checked={heatshrink}
                                      onChange={(e) => which === 'from'
                                        ? updateActive({ fromHeatshrink: e.target.checked })
                                        : updateActive({ toHeatshrink: e.target.checked })}
                                    />
                                    <span>Heat-shrink / PTFE sleeve on lifted lead joint</span>
                                  </label>
                                )}
                                <label className="flex items-center justify-between gap-2 text-[9px] uppercase text-slate-400">
                                  <span>Lead Exit Dir</span>
                                  <select
                                    className="w-24 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-200"
                                    value={(which === 'from' ? activeMod.fromExitDir : activeMod.toExitDir) ?? 'auto'}
                                    onChange={(e) => {
                                      const val = e.target.value as ReworkExitDir;
                                      if (which === 'from') updateActive({ fromExitDir: val });
                                      else updateActive({ toExitDir: val });
                                    }}
                                    aria-label={`Lead exit direction for ${label}`}
                                  >
                                    <option value="auto">Auto (lead)</option>
                                    <option value="+X">+X (East)</option>
                                    <option value="-X">-X (West)</option>
                                    <option value="+Y">+Y (North)</option>
                                    <option value="-Y">-Y (South)</option>
                                  </select>
                                </label>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>

                  {netBridgeWarning && (
                    <div className={`flex items-start gap-1.5 rounded border px-2 py-1 text-[10px] ${netBridgeWarning.severity === 'fail' ? 'border-rose-600/70 bg-rose-950/60 text-rose-200' : netBridgeWarning.severity === 'warn' ? 'border-amber-600/60 bg-amber-950/40 text-amber-200' : 'border-emerald-700/60 bg-emerald-950/40 text-emerald-200'}`}>
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{netBridgeWarning.message}</span>
                    </div>
                  )}

                  {affectedNets && (
                    <div className="rounded border border-slate-700/80 bg-slate-950/70 px-2 py-1 text-[10px] text-slate-300" data-testid="rework-affected-nets">
                      {affectedNets.summary}
                    </div>
                  )}

                  {(() => {
                    const activeOverlaps = wireStackAnalysis.overlaps.filter((o) => o.modIds.includes(activeMod.id));
                    if (activeOverlaps.length === 0) return null;
                    return (
                      <div className="flex items-start gap-1.5 rounded border border-cyan-800/60 bg-cyan-950/30 px-2 py-1 text-[10px] text-cyan-200">
                        <Layers className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>
                          Auto-stacked in 3D (tier {wireStackAnalysis.stackTiers.get(activeMod.id) ?? 0}):{' '}
                          {activeOverlaps.map((o) => `${o.aLabel}↔${o.bLabel} (${o.kind === 'shared-pin' ? 'shared pin' : 'crossing'})`).join(', ')}
                        </span>
                      </div>
                    );
                  })()}

                  {hasWire && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-[10px]">
                      <span className={obstacleHits.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                        {obstacles.length === 0
                          ? `Min R: ${compliance.minEffectiveBendRadiusMm !== null ? `${compliance.minEffectiveBendRadiusMm.toFixed(1)}mm` : '—'}`
                          : obstacleHits.length > 0 ? `⚠ Crosses ${obstacleHits.length} obstacle(s)` : '✓ Clears indexed holes & parts'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {activeMod.waypoints.length > 0 && (
                          <button type="button" onClick={() => updateActive({ waypoints: [] })} className={btnCls} title="Clear intermediate waypoints for a smooth natural bend">
                            Smooth
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="rework-autofix-bends-btn"
                          onClick={handleAutoFixBends}
                          disabled={!isModPlaced(activeMod)}
                          className={`${btnCls} border-amber-700/60 bg-amber-950/50 text-amber-200`}
                          title="Relax tight corners to satisfy IPC minimum bend radius"
                        >
                          <Sparkles className="h-3 w-3" /> Auto-Fix Bends
                        </button>
                        {obstacles.length > 0 && (
                          <>
                            <button
                              type="button"
                              data-testid="rework-autoclear-height-btn"
                              onClick={handleAutoClearHeight}
                              disabled={!isModPlaced(activeMod)}
                              className={`${btnCls} border-emerald-700/60 bg-emerald-950/50 text-emerald-200`}
                              title="Raise arch height (liftHeightMm) to clear the tallest crossed component"
                            >
                              Auto-Clear Height
                            </button>
                            <button type="button" onClick={handleAutoRoute} disabled={!isModPlaced(activeMod)} className={btnCls}><Route className="h-3 w-3" /> Auto-Route</button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {hasWire && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Routing</span>
                          <select className={inputCls} value={activeMod.routeStyle} onChange={(e) => updateActive({ routeStyle: e.target.value as ReworkRouteStyle })}>
                            <option value="orthogonal">Orthogonal</option><option value="manhattan">Manhattan</option><option value="direct">Direct</option>
                          </select></label>
                        <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Color</span>
                          <select className={inputCls} value={activeMod.wireColorHex} onChange={(e) => updateActive({ wireColorHex: e.target.value })}>
                            {WIRE_COLORS.map((c) => <option key={c.id} value={c.hex}>{c.label}</option>)}
                          </select></label>
                        <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Slack %</span>
                          <input type="number" min={0} max={40} className={inputCls} value={activeMod.slackPct}
                            onChange={(e) => updateActive({ slackPct: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Arch mm</span>
                          <input type="number" min={0} max={8} step={0.2} className={inputCls} value={activeMod.liftHeightMm ?? 0}
                            title="0 mm = flush on PCB laminate; increase to arch wire over nearby parts"
                            onChange={(e) => updateActive({ liftHeightMm: Math.max(0, Math.min(8, Number(e.target.value) || 0)) })} /></label>
                      </div>
                      {/* Through-Board TOP ↔ BOT Jumper Controls */}
                      <div className="space-y-1.5 rounded border border-violet-900/50 bg-violet-950/20 px-2 py-1.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[9px] uppercase text-violet-300">End Side</span>
                            <select
                              className={inputCls}
                              value={activeMod.toSide ?? activeMod.side}
                              onChange={(e) => {
                                const nextSide = e.target.value as ReworkSide;
                                if (nextSide === activeMod.side) {
                                  updateActive({ toSide: undefined, transitionViaPt: undefined });
                                } else {
                                  const mid = activeMod.transitionViaPt ?? {
                                    xMm: Number(((activeMod.fromPt.xMm + activeMod.toPt.xMm) / 2).toFixed(2)),
                                    yMm: Number(((activeMod.fromPt.yMm + activeMod.toPt.yMm) / 2).toFixed(2)),
                                  };
                                  updateActive({ toSide: nextSide, transitionViaPt: mid });
                                }
                              }}
                            >
                              <option value={activeMod.side}>{activeMod.side} (same)</option>
                              <option value={activeMod.side === 'TOP' ? 'BOT' : 'TOP'}>
                                {activeMod.side === 'TOP' ? 'BOT (through-board)' : 'TOP (through-board)'}
                              </option>
                            </select>
                          </label>
                          {activeMod.toSide && activeMod.toSide !== activeMod.side && (
                            <>
                              <label className="space-y-0.5">
                                <span className="text-[9px] uppercase text-violet-300">Via X (mm)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  className={`${inputCls} font-mono`}
                                  value={activeMod.transitionViaPt?.xMm ?? Number(((activeMod.fromPt.xMm + activeMod.toPt.xMm) / 2).toFixed(2))}
                                  onChange={(e) => updateActive({
                                    transitionViaPt: {
                                      xMm: Number(e.target.value) || 0,
                                      yMm: activeMod.transitionViaPt?.yMm ?? Number(((activeMod.fromPt.yMm + activeMod.toPt.yMm) / 2).toFixed(2)),
                                    },
                                  })}
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[9px] uppercase text-violet-300">Via Y (mm)</span>
                                <input
                                  type="number"
                                  step="0.5"
                                  className={`${inputCls} font-mono`}
                                  value={activeMod.transitionViaPt?.yMm ?? Number(((activeMod.fromPt.yMm + activeMod.toPt.yMm) / 2).toFixed(2))}
                                  onChange={(e) => updateActive({
                                    transitionViaPt: {
                                      xMm: activeMod.transitionViaPt?.xMm ?? Number(((activeMod.fromPt.xMm + activeMod.toPt.xMm) / 2).toFixed(2)),
                                      yMm: Number(e.target.value) || 0,
                                    },
                                  })}
                                />
                              </label>
                            </>
                          )}
                        </div>
                        {activeMod.toSide && activeMod.toSide !== activeMod.side && (ipcGeometry?.holes.length ?? 0) > 0 && (() => {
                          const q = viaFilter.trim().toLowerCase();
                          const allHoles = ipcGeometry?.holes ?? [];
                          const conductorLayers = ipcGeometry?.conductorLayers ?? [];
                          const spanCtx = conductorLayers.length >= 2
                            ? { topLayerName: conductorLayers[0], botLayerName: conductorLayers[conductorLayers.length - 1] }
                            : undefined;
                          const rankOrder = { safe: 0, verify: 1, unsafe: 2 } as const;
                          const evaluateHole = (h: typeof allHoles[number], hi: number) =>
                            findNearestClearVia(
                              compliance.route.midpoint,
                              [h],
                              compliance.wire.odMm,
                              0.15,
                              fromNetName,
                              spanCtx,
                            ) ?? {
                              index: hi,
                              name: h.name || `Hole ${hi + 1}`,
                              xMm: h.x,
                              yMm: h.y,
                              diameterMm: h.diameterMm ?? 0,
                              distanceMm: Math.hypot(h.x - compliance.route.midpoint.xMm, h.y - compliance.route.midpoint.yMm),
                              net: h.net ?? '',
                              plating: 'unknown' as const,
                              spanKind: 'unknown' as const,
                              spanLabel: 'span?',
                              clearsWire: false,
                              safetyStatus: 'verify' as const,
                            };
                          const filteredHoles = allHoles
                            .map((h, hi) => {
                              const ev = evaluateHole(h, hi);
                              const badge = ev.safetyStatus === 'safe' ? '✓' : ev.safetyStatus === 'unsafe' ? '⚠' : '?';
                              const padLabel = h.padDiameterMm != null && h.padDiameterMm > 0 ? ` pad Ø${h.padDiameterMm.toFixed(2)}mm` : '';
                              const text = `${badge} ${ev.name} | ${ev.net || 'no-net'} | ${ev.plating} | ${ev.spanLabel} | drill Ø${ev.diameterMm.toFixed(2)}mm${padLabel} (${ev.distanceMm.toFixed(1)}mm)`;
                              return { h, hi, ev, text };
                            })
                            .filter((row) => !q || row.text.toLowerCase().includes(q) || `${row.h.x.toFixed(1)},${row.h.y.toFixed(1)}`.includes(q))
                            .sort((a, b) => rankOrder[a.ev.safetyStatus] - rankOrder[b.ev.safetyStatus] || a.ev.distanceMm - b.ev.distanceMm);
                          const applyHoleSafely = async (best: ReturnType<typeof evaluateHole>) => {
                            const boardShaAtStart = boardSha256 ?? '';
                            const summary = `${best.name} | ${best.net || 'no-net'} | ${best.plating} | ${best.spanLabel} | drill Ø${best.diameterMm.toFixed(2)}mm (${best.distanceMm.toFixed(1)}mm away)`;
                            if (best.safetyStatus === 'unsafe') {
                              onToast?.(`⚠ BLOCKED unsafe hole: ${summary} — ${best.warning ?? 'unsafe'}. Select a verified NPTH/through hole manually.`);
                              return false;
                            }
                            if (best.safetyStatus === 'verify') {
                              const ok = await requestConfirm({
                                title: 'Verify feedthrough hole',
                                message: `${summary}\n\n${best.warning ?? ''}\n\nApply this position?`,
                                confirmLabel: 'Apply position',
                                tone: 'danger',
                              });
                              if (!ok) {
                                onToast?.(`Cancelled — did not apply unverified hole ${best.name}.`);
                                return false;
                              }
                              if ((useViewerStore.getState().boardSha256 ?? '') !== boardShaAtStart) {
                                onToast?.('Board changed while confirming — hole not applied.');
                                return false;
                              }
                            }
                            updateActive({ transitionViaPt: { xMm: Number(best.xMm.toFixed(2)), yMm: Number(best.yMm.toFixed(2)) } });
                            const prefix = best.safetyStatus === 'safe' ? '✓' : '?';
                            onToast?.(`${prefix} ${summary}${best.warning ? ` — ${best.warning}` : ''}`);
                            return true;
                          };
                          return (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  className={`${inputCls} py-0.5 text-[10px]`}
                                  placeholder="Filter vias by name, net, plating, span, x,y…"
                                  value={viaFilter}
                                  onChange={(e) => setViaFilter(e.target.value)}
                                />
                                <button
                                  type="button"
                                  data-testid="rework-nearest-via-btn"
                                  className={`${btnCls} shrink-0 border-violet-700/60 bg-violet-950/60 text-violet-200`}
                                  onClick={() => {
                                    const best = findNearestClearVia(
                                      compliance.route.midpoint,
                                      allHoles,
                                      compliance.wire.odMm,
                                      0.15,
                                      fromNetName,
                                      spanCtx,
                                    );
                                    if (best) applyHoleSafely(best);
                                  }}
                                >
                                  Nearest Clear Via
                                </button>
                              </div>
                              <select
                                className={`${inputCls} font-mono text-[10px]`}
                                defaultValue=""
                                onChange={(e) => {
                                  const idx = Number(e.target.value);
                                  const h = allHoles[idx];
                                  if (!h) return;
                                  applyHoleSafely(evaluateHole(h, idx));
                                  e.target.value = '';
                                }}
                              >
                                <option value="">Snap to existing hole / via ({filteredHoles.length})…</option>
                                {filteredHoles.map(({ hi, text }) => (
                                  <option key={`hole-${hi}`} value={hi}>
                                    {text}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}

                  {/* Editable Waypoint Coordinates */}
                  {activeMod.waypoints.length > 0 && (
                    <details className="rounded border border-slate-800/80 bg-slate-950/60 p-1.5 text-[10px]">
                      <summary className="flex cursor-pointer items-center justify-between text-slate-300">
                        <span>{activeMod.waypoints.length} custom waypoint(s)</span>
                        <button type="button" onClick={(e) => { e.preventDefault(); updateActive({ waypoints: [] }); }} className="text-rose-300 hover:underline">Clear all</button>
                      </summary>
                      <div className="mt-1.5 space-y-1">
                        {activeMod.waypoints.map((wp, wi) => (
                          <div key={wi} className="grid grid-cols-[20px_1fr_1fr_auto] items-center gap-1">
                            <span className="font-mono text-fuchsia-300">#{wi + 1}</span>
                            <input type="number" step="0.5" className={`${inputCls} py-0.5 font-mono text-[10px]`} value={wp.xMm}
                              onChange={(e) => updateActive({ waypoints: activeMod.waypoints.map((x, j) => (j === wi ? { ...x, xMm: Number(e.target.value) || 0 } : x)) })} />
                            <input type="number" step="0.5" className={`${inputCls} py-0.5 font-mono text-[10px]`} value={wp.yMm}
                              onChange={(e) => updateActive({ waypoints: activeMod.waypoints.map((x, j) => (j === wi ? { ...x, yMm: Number(e.target.value) || 0 } : x)) })} />
                            <button type="button" onClick={() => updateActive({ waypoints: activeMod.waypoints.filter((_, j) => j !== wi) })} className="p-0.5 text-slate-400 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>

                {/* Wire Gauge Database / Auto-Size / Manual Entry (Collapsible Accordion) */}
                {hasWire && (
                  <details className="rounded border border-slate-800 bg-slate-900/50">
                    <summary className="flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      <span>Wire Gauge &amp; SI</span>
                      <span className="font-mono text-[9px] font-normal text-cyan-300">
                        {compliance.wire.label} · {compliance.route.totalWithSlackMm.toFixed(1)}mm · {compliance.status.toUpperCase()}
                      </span>
                    </summary>
                    <div className="border-t border-slate-800/80 p-1.5">
                      <ReworkWireSection
                        activeMod={activeMod}
                        compliance={compliance}
                        deratingMode={deratingMode}
                        maxDropMv={maxDropMv}
                        onChangeDeratingMode={setDeratingMode}
                        onChangeMaxDropMv={setMaxDropMv}
                        onAutoSizeWire={handleAutoSizeWire}
                        onUpdateActive={updateActive}
                      />
                    </div>
                  </details>
                )}

                {/* Series / Deadbug Components (Collapsible Accordion) */}
                {activeMod.kind !== 'remove-component' && (
                  <details className="rounded border border-slate-800 bg-slate-900/50" open={activeMod.components.length > 0}>
                    <summary className="flex cursor-pointer items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      <span>Series / Deadbug Parts</span>
                      <span className="font-mono text-[9px] font-normal text-amber-300">
                        {activeMod.components.length} part(s)
                      </span>
                    </summary>
                    <div className="border-t border-slate-800/80 p-1.5">
                      <ReworkPartsCard
                        components={activeMod.components}
                        newCompCat={newCompCat}
                        newCompVal={newCompVal}
                        newCompPkg={newCompPkg}
                        newCompMount={newCompMount}
                        newCompRef={newCompRef}
                        newCompMpn={newCompMpn}
                        onChangeCat={setNewCompCat}
                        onChangeVal={setNewCompVal}
                        onChangePkg={setNewCompPkg}
                        onChangeMount={setNewCompMount}
                        onChangeRef={setNewCompRef}
                        onChangeMpn={setNewCompMpn}
                        onAddComponent={handleAddComponent}
                        onRemoveComponent={(id) => updateActive({ components: activeMod.components.filter((x) => x.id !== id) })}
                      />
                    </div>
                  </details>
                )}

                {/* Adhesive, Cut Trace, Custom Bond Points, Notes & Push to Review */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  {activeMod.kind !== 'remove-component' && (
                    <>
                      <label className="block space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Bonding / Staking Adhesive</span>
                        <select className={inputCls} value={activeMod.adhesiveId} onChange={(e) => updateActive({ adhesiveId: e.target.value })}>
                          {ADHESIVE_SPECS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                        </select></label>

                      {/* Bond / Staking Points: sorted by arc length, spacing-checked */}
                      {(() => {
                        const { points: effPoints, isCustom } = effectiveBondPoints(activeMod);
                        const analysis = analyzeBondSpacing(
                          compliance.route.points, effPoints,
                          compliance.wire.maxBondSpacingMm,
                          compliance.route.segmentSides, activeMod.side,
                        );
                        const spacingVal = autoStakeSpacing ?? String(compliance.wire.maxBondSpacingMm);
                        const spacingNum = Number(spacingVal);
                        const editPoint = (idx: number, next: ReworkBondPoint) =>
                          commitBondPoints(effPoints.map((x, j) => (j === idx ? next : x)));
                        // Stake XY edits buffer locally (uncontrolled input,
                        // like commitBendXY in the router) and project/snap
                        // onto the wire only on blur/Enter, so multi-digit
                        // typing (12.5) is never fought and empty/invalid
                        // text resets instead of coercing to 0.
                        const commitStakeXY = (idx: number, bp: ReworkBondPoint, axis: 'xMm' | 'yMm', input: HTMLInputElement) => {
                          const value = input.value.trim() === '' ? NaN : Number(input.value);
                          if (!Number.isFinite(value)) { input.value = String(bp[axis]); return; }
                          const edited = { ...bp, [axis]: value };
                          const snapped = bondPointFromProjection(compliance.route.points, edited, bp.kind ?? 'staking');
                          const next = snapped ?? { ...edited, kind: bp.kind ?? 'staking' };
                          if (next.xMm === bp.xMm && next.yMm === bp.yMm && next.tMm === bp.tMm) {
                            input.value = String(bp[axis]);
                            return;
                          }
                          input.value = String(next[axis]);
                          editPoint(idx, next);
                        };
                        return (
                      <details className="rounded border border-slate-800/80 bg-slate-950/60 p-1.5 text-[10px]" open={isCustom}>
                        <summary className="flex cursor-pointer items-center justify-between text-emerald-300">
                          <span data-testid="rework-stake-summary">
                            Bond / Staking Points ({isCustom ? `${effPoints.length} custom` : `${effPoints.length} auto`})
                            {analysis.hasViolation && <span className="text-rose-300"> · ⚠ gap &gt; {analysis.maxSpacingMm}mm</span>}
                          </span>
                          {isCustom && (
                            <button
                              type="button"
                              onClick={(e) => { e.preventDefault(); updateActive({ customBondPoints: undefined }); }}
                              className="text-slate-400 hover:text-cyan-200 hover:underline"
                            >
                              Reset auto
                            </button>
                          )}
                        </summary>
                        <div className="mt-1.5 space-y-1">
                          {!isCustom && (
                            <div className="text-[9px] text-slate-400">
                              Auto-spaced stakes. Adding, dragging, editing or deleting one keeps the rest as custom stakes.
                            </div>
                          )}
                          <div className="text-[9px] text-slate-400">
                            New stakes within 1 mm of an existing stake are rejected as duplicates.
                          </div>
                          {stakeHint && (
                            <div data-testid="rework-stake-duplicate-hint" role="status"
                              className="rounded border border-amber-600/60 bg-amber-950/40 px-1.5 py-1 text-[9px] text-amber-200">
                              {stakeHint}
                            </div>
                          )}
                          <div data-testid="rework-stake-list" className="space-y-1">
                          {analysis.entries.map((entry, si) => (
                            <div key={entry.index} data-testid="rework-stake-row"
                              className={`rounded border px-1 py-0.5 ${entry.gapExceeds ? 'border-rose-700/70 bg-rose-950/30' : 'border-slate-800'}`}>
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span className="font-mono font-semibold text-emerald-300">S{si + 1}</span>
                                <span className="font-mono text-slate-300" title="Distance along wire from A">
                                  {entry.tMm.toFixed(1)}mm
                                </span>
                                <span className="rounded bg-slate-800 px-1 font-mono text-[8px] text-slate-300" title="Board side at this stake">
                                  {entry.side}
                                </span>
                                <span className={`font-mono text-[9px] ${entry.gapExceeds ? 'font-semibold text-rose-300' : 'text-slate-400'}`}
                                  title={`Gap from previous stake/A (max ${analysis.maxSpacingMm} mm)`}>
                                  gap {entry.gapFromPrevMm.toFixed(1)}mm{entry.gapExceeds ? ' ⚠' : ''}
                                </span>
                                <span className="flex-1" />
                                <select
                                  aria-label={`Stake S${si + 1} kind`}
                                  className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[9px] text-slate-200"
                                  value={entry.bp.kind ?? 'staking'}
                                  onChange={(e) => editPoint(entry.index, { ...entry.bp, kind: e.target.value as ReworkBondKind })}
                                >
                                  <option value="staking">Staking</option>
                                  <option value="strain-relief">Strain relief</option>
                                  <option value="tie-down">Tie-down</option>
                                </select>
                                <button
                                  type="button" aria-label={`Delete stake S${si + 1}`}
                                  title="Delete stake"
                                  onClick={() => commitBondPoints(effPoints.filter((_, j) => j !== entry.index))}
                                  className="p-0.5 text-slate-400 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="mt-0.5 grid grid-cols-2 items-center gap-1">
                                {(['xMm', 'yMm'] as const).map((axis) => (
                                  <label key={axis} className="flex items-center gap-1 text-[9px] text-slate-400">
                                    {axis === 'xMm' ? 'X' : 'Y'}
                                    <input
                                      type="number" step="0.5" aria-label={`Stake S${si + 1} ${axis === 'xMm' ? 'X' : 'Y'} mm`}
                                      className={`${inputCls} py-0.5 font-mono text-[10px]`}
                                      key={`${activeMod.id}-${entry.index}-${axis}-${entry.bp[axis]}`}
                                      defaultValue={entry.bp[axis]}
                                      onBlur={(e) => commitStakeXY(entry.index, entry.bp, axis, e.target)}
                                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                                    />
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                          </div>
                          <div data-testid="rework-stake-gaps" className="flex flex-wrap gap-1 text-[9px]">
                            {analysis.gaps.map((g, gi) => (
                              <span key={gi} data-exceeds={g.exceeds ? 'true' : 'false'}
                                title={`${g.fromLabel} → ${g.toLabel}: ${g.gapMm.toFixed(1)} mm (max ${analysis.maxSpacingMm} mm)`}
                                className={`rounded px-1 py-0.5 font-mono ${g.exceeds ? 'bg-rose-950/70 font-semibold text-rose-200 ring-1 ring-rose-600/70' : 'bg-slate-900 text-slate-400'}`}>
                                {g.fromLabel}→{g.toLabel} {g.gapMm.toFixed(1)}mm{g.exceeds ? ' ⚠' : ''}
                              </span>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              data-testid="rework-add-stake-btn"
                              className={btnCls}
                              title="Add a stake at the wire midpoint (keeps existing auto stakes as custom)"
                              onClick={() => {
                                const mid = bondPointFromProjection(compliance.route.points, compliance.route.midpoint, 'staking');
                                if (mid) addStakeWithHint(compliance.route.points, compliance.route.bondPoints, mid);
                              }}
                            >
                              <Plus className="h-3 w-3" /> Add Stake
                            </button>
                            <label className="inline-flex items-center gap-1 text-[9px] text-slate-400">
                              Auto-stake every
                              <input
                                type="number" min="1" step="1" aria-label="Auto-stake spacing mm"
                                data-testid="rework-autostake-spacing"
                                className="w-14 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-100"
                                value={spacingVal}
                                onChange={(e) => setAutoStakeSpacing(e.target.value)}
                              />
                              mm
                            </label>
                            <button
                              type="button"
                              data-testid="rework-autostake-btn"
                              className={btnCls}
                              disabled={!Number.isFinite(spacingNum) || spacingNum <= 0 || analysis.totalMm <= 0}
                              title="Replace custom stakes with evenly spaced interior stakes (all gaps incl. endpoints ≤ spacing; undoable)"
                              onClick={() => commitBondPoints(autoStakePoints(compliance.route.points, spacingNum))}
                            >
                              Auto-Stake
                            </button>
                          </div>
                        </div>
                      </details>
                        );
                      })()}

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-300">
                        <input
                          type="checkbox"
                          checked={activeMod.cutTraceRequired}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateActive({
                              cutTraceRequired: checked,
                              ...(checked && !activeMod.cutPt ? { cutPt: { xMm: Number(compliance.route.midpoint.xMm.toFixed(2)), yMm: Number(compliance.route.midpoint.yMm.toFixed(2)) } } : {}),
                            });
                          }}
                        />
                        Requires cut trace (≥0.5 mm gap &amp; isolation check)
                      </label>
                      {activeMod.cutTraceRequired && (
                        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-1.5 rounded border border-rose-900/50 bg-rose-950/20 px-2 py-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[9px] uppercase text-rose-300">Cut X (mm)</span>
                            <input
                              type="number"
                              step="0.5"
                              className={`${inputCls} font-mono text-[10px]`}
                              value={activeMod.cutPt?.xMm ?? Number(compliance.route.midpoint.xMm.toFixed(2))}
                              onChange={(e) => updateActive({
                                cutPt: {
                                  xMm: Number(e.target.value) || 0,
                                  yMm: activeMod.cutPt?.yMm ?? Number(compliance.route.midpoint.yMm.toFixed(2)),
                                },
                              })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9px] uppercase text-rose-300">Cut Y (mm)</span>
                            <input
                              type="number"
                              step="0.5"
                              className={`${inputCls} font-mono text-[10px]`}
                              value={activeMod.cutPt?.yMm ?? Number(compliance.route.midpoint.yMm.toFixed(2))}
                              onChange={(e) => updateActive({
                                cutPt: {
                                  xMm: activeMod.cutPt?.xMm ?? Number(compliance.route.midpoint.xMm.toFixed(2)),
                                  yMm: Number(e.target.value) || 0,
                                },
                              })}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => updateActive({ cutPt: undefined })}
                            className={btnCls}
                            title="Clear cut-trace marker"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <textarea rows={2} className={inputCls} placeholder="Rework instructions, conformal coat touch-up notes..." value={activeMod.notes} onChange={(e) => updateActive({ notes: e.target.value })} />
                  {onPushToReview && (
                    <button type="button" data-testid="rework-push-review-btn" onClick={() => onPushToReview(activeMod)} className={`${btnCls} border-emerald-700/60 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70`}>
                      <ClipboardCheck className="h-3 w-3" /> Push to Design Review / ECO
                    </button>
                  )}
                </div>

                <ReworkComplianceCard compliance={compliance} techSteps={techSteps} />
              </>
            )}

            {/* Multi-Wire Parallel Bus Wizard */}
            <details className="rounded border border-slate-800 bg-slate-900/70 p-2.5">
              <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                Parallel Bus / Multi-Wire Wizard
              </summary>
              <div className="mt-2 space-y-1.5">
                <p className="text-[10px] text-slate-400">Paste comma- or newline-separated Start and End pin/part IDs to batch-generate staggered white-wire mods.</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <textarea rows={2} className={inputCls} placeholder="From: pin/U1.1, pin/U1.2" value={busFromRaw} onChange={(e) => setBusFromRaw(e.target.value)} />
                  <textarea rows={2} className={inputCls} placeholder="To: pin/U2.1, pin/U2.2" value={busToRaw} onChange={(e) => setBusToRaw(e.target.value)} />
                </div>
                <button type="button" onClick={handleGenerateBusMods} className={btnCls}><Plus className="h-3 w-3" /> Generate Bus Wires</button>
              </div>
            </details>
          </>
        )}

        {subTab === 'reference' && <ReworkReferenceTab />}
        {subTab === 'export' && (
          <ReworkExportTab
            boardName={boardName}
            boardSha256={boardSha256}
            mods={mods}
            ipcGeometry={ipcGeometry}
            onChangeMods={commitMods}
            onSelectActiveMod={onSelectActiveMod}
            onCapture3DView={onCapture3DView}
            onAutoCaptureAllMods={onAutoCaptureAllMods}
            onClearAllMods={() => {
              commitMods([], `Cleared ${mods.length} board mod(s)`);
              onSelectActiveMod(null);
              setSubTab('editor');
            }}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
}
