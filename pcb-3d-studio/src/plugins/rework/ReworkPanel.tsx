import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeftRight, BookOpen, Cable, CheckCircle2, ClipboardCheck,
  Crosshair, Download, Layers, Plus, Redo2, Route, ShieldAlert,
  Sparkles, Trash2, Undo2, XCircle,
} from 'lucide-react';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, PinSummary } from '../../core/pluginTypes';
import {
  ADHESIVE_SPECS,
  AEROSPACE_WIRES,
  COMMON_PASSIVE_VALUES,
  TERMINATION_MODES,
  WIRE_COLORS,
  autoFixModBendRadius,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  isModPlaced,
  type ReworkBondKind,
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
  autoRouteAvoidingObstacles,
  checkNetBridgeWarning,
  checkRouteObstacles,
  computeAutoClearLiftMm,
  computeWireStackOffsets,
  duplicateReworkMod,
  generateTechnicianSteps,
  recommendWireSpec,
  summarizeReworkCutList,
  type ReworkObstacle,
  type ReworkStatus,
  type ReworkTravelerSnapshot,
} from './reworkRouting';
import { ReworkExportTab } from './ReworkExportTab';
import { ReworkModList } from './ReworkModList';
import { ReworkPartsCard } from './ReworkPartsCard';
import { ReworkReferenceTab } from './ReworkReferenceTab';
import { ReworkRoutePreview } from './ReworkRoutePreview';

export interface ReworkPanelProps {
  boardName: string;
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
  onCapture3DView?: () => Promise<string | null>;
  onAutoCaptureAllMods?: () => Promise<ReworkTravelerSnapshot[]>;
  onFocusElement?: (id: string) => void;
  onPushToReview?: (mod: ReworkMod) => void;
  onToast?: (msg: string) => void;
}

type SubTab = 'editor' | 'reference' | 'export';

const inputCls = 'w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export function ReworkPanel({
  boardName,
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
  onCapture3DView,
  onAutoCaptureAllMods,
  onFocusElement,
  onPushToReview,
  onToast,
}: ReworkPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('editor');
  const [statusFilter, setStatusFilter] = useState<ReworkStatus | 'all'>('all');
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

  // Undo / Redo stacks (capped at 30 snapshots)
  const pastRef = useRef<ReworkMod[][]>([]);
  const futureRef = useRef<ReworkMod[][]>([]);
  const [, setHistoryTick] = useState(0);

  const commitMods = (next: ReworkMod[]) => {
    pastRef.current.push(mods);
    if (pastRef.current.length > 30) pastRef.current.shift();
    futureRef.current = [];
    setHistoryTick((t) => t + 1);
    onChangeMods(next);
  };

  const handleUndo = () => {
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(mods);
    setHistoryTick((t) => t + 1);
    onChangeMods(prev);
  };

  const handleRedo = () => {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(mods);
    setHistoryTick((t) => t + 1);
    onChangeMods(next);
  };

  const undoRef = useRef(handleUndo);
  const redoRef = useRef(handleRedo);
  undoRef.current = handleUndo;
  redoRef.current = handleRedo;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      e.preventDefault();
      if (e.shiftKey) redoRef.current();
      else undoRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const compliance = useMemo(
    () => (activeMod ? evaluateReworkCompliance(activeMod, targetPackages) : null),
    [activeMod, targetPackages],
  );
  const cutListSummary = useMemo(() => summarizeReworkCutList(mods), [mods]);
  const techSteps = useMemo(() => (activeMod ? generateTechnicianSteps(activeMod) : []), [activeMod]);
  const obstacleHits = useMemo(() => {
    if (!activeMod || !compliance || activeMod.kind === 'deadbug' || activeMod.kind === 'remove-component' || obstacles.length === 0) return [];
    const centerline = buildReworkFilletedCenterline(
      buildReworkRoute(activeMod).points,
      Math.max(0.8, compliance.wire.minBendRadiusMm),
      8,
    );
    return checkRouteObstacles(centerline, obstacles, activeMod.side);
  }, [activeMod, compliance, obstacles]);
  const wireStackAnalysis = useMemo(() => computeWireStackOffsets(mods), [mods]);

  const pinNetById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pins) if (p.netName) map.set(p.id.toLowerCase(), p.netName);
    return map;
  }, [pins]);

  const pinsForTarget = (target: string): readonly PinSummary[] => {
    if (!target) return [];
    const norm = target.toLowerCase();
    const direct = pins.filter((p) => p.componentId.toLowerCase() === norm || p.refDes.toLowerCase() === norm);
    if (direct.length > 0) return direct.slice(0, 120);
    const owned = pins.find((p) => p.id.toLowerCase() === norm);
    if (!owned) return [];
    return pins.filter((p) => p.componentId === owned.componentId).slice(0, 120);
  };

  const fromNetName = activeMod?.fromTarget ? (pinNetById.get(activeMod.fromTarget.toLowerCase()) ?? null) : null;
  const toNetName = activeMod?.toTarget ? (pinNetById.get(activeMod.toTarget.toLowerCase()) ?? null) : null;
  const netBridgeWarning = useMemo(
    () => (activeMod && activeMod.kind !== 'remove-component' ? checkNetBridgeWarning(fromNetName, toNetName, activeMod.cutTraceRequired) : null),
    [activeMod, fromNetName, toNetName],
  );

  const pinOptions = useMemo(() => pins.slice(0, 600).map((p) => p.id), [pins]);

  const updateActive = (patch: Partial<ReworkMod>) => {
    if (!activeMod) return;
    commitMods(mods.map((m) => (m.id === activeMod.id ? { ...m, ...patch } : m)));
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
    const remaining = mods.filter((m) => m.id !== id);
    commitMods(remaining);
    if (activeModId === id) onSelectActiveMod(remaining[0]?.id ?? null);
  };

  const handleSelectPinForEnd = (which: 'from' | 'to', rawInput: string) => {
    const pinId = rawInput.trim();
    if (!pinId) {
      if (which === 'from') updateActive({ fromTarget: '' });
      else updateActive({ toTarget: '' });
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
    if (which === 'from') {
      updateActive({
        fromTarget: resolvedId,
        ...(pt ? { fromPt: pt } : {}),
        ...(detectedSide ? { side: detectedSide } : {}),
      });
    } else {
      updateActive({ toTarget: resolvedId, ...(pt ? { toPt: pt } : {}) });
    }
  };

  const handleSwapEnds = () => {
    if (!activeMod || activeMod.kind === 'remove-component') return;
    updateActive({
      fromTarget: activeMod.toTarget,
      fromPt: activeMod.toPt,
      fromDisplayLabel: activeMod.toDisplayLabel,
      fromExitDir: activeMod.toExitDir,
      fromTerminationMode: activeMod.toTerminationMode,
      fromHeatshrink: activeMod.toHeatshrink,
      toTarget: activeMod.fromTarget,
      toPt: activeMod.fromPt,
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
    const count = Math.min(froms.length, tos.length, 16);
    if (count === 0) {
      onToast?.('Enter matching From and To pin/pad lists separated by commas or newlines.');
      return;
    }
    const created: ReworkMod[] = [];
    for (let i = 0; i < count; i++) {
      const m = createDefaultReworkMod(mods.length + i + 1, 'white-wire');
      const fBox = geometryIndex?.getBox(froms[i]);
      const tBox = geometryIndex?.getBox(tos[i]);
      m.fromTarget = froms[i];
      m.toTarget = tos[i];
      m.fromPt = fBox ? { xMm: Number((fBox.center[0] * 1000).toFixed(2)), yMm: Number((-fBox.center[2] * 1000).toFixed(2)) } : { xMm: 0, yMm: i * 2 };
      m.toPt = tBox ? { xMm: Number((tBox.center[0] * 1000).toFixed(2)), yMm: Number((-tBox.center[2] * 1000).toFixed(2)) } : { xMm: 20, yMm: i * 2 };
      m.liftHeightMm = 1.8 + (i % 3) * 0.4; // slight stagger
      created.push(m);
    }
    commitMods([...mods, ...created]);
    onSelectActiveMod(created[0].id);
    setBusFromRaw('');
    setBusToRaw('');
    onToast?.(`Generated ${created.length} staggered bus rework wire(s).`);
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
    const wps = autoRouteAvoidingObstacles(activeMod, obstacles);
    updateActive({ waypoints: wps });
    onToast?.(
      wps.length > 0
        ? `Auto-routed ${activeMod.label} with ${wps.length} obstacle-avoiding waypoint(s).`
        : `${activeMod.label} has a clear direct path.`,
    );
  };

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

  const statusBadge = (status: 'pass' | 'warn' | 'fail') =>
    status === 'pass'
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : status === 'warn'
        ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
        : 'border-rose-700/70 bg-rose-950/70 text-rose-300';

  const hasWire = Boolean(activeMod && activeMod.kind !== 'deadbug' && activeMod.kind !== 'remove-component');

  return (
    <div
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
                  <button type="button" onClick={handleUndo} disabled={pastRef.current.length === 0} title="Undo (Ctrl+Z)" className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-white disabled:opacity-30">
                    <Undo2 className="h-3 w-3" />
                  </button>
                  <button type="button" onClick={handleRedo} disabled={futureRef.current.length === 0} title="Redo (Ctrl+Shift+Z)" className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-white disabled:opacity-30">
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

              <ReworkModList
                mods={mods}
                activeModId={activeMod?.id ?? null}
                statusFilter={statusFilter}
                onChangeStatusFilter={setStatusFilter}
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
              mods={mods}
              activeModId={activeMod?.id ?? null}
              ipcGeometry={ipcGeometry}
              obstacles={obstacles}
              onSelectMod={onSelectActiveMod}
              onAddWaypoint={hasWire ? (pt) => updateActive({ waypoints: [...activeMod!.waypoints, pt] }) : undefined}
              onMoveWaypoint={activeMod ? (idx, pt) => updateActive({ waypoints: activeMod.waypoints.map((wp, i) => (i === idx ? pt : wp)) }) : undefined}
              onDeleteWaypoint={activeMod ? (idx) => updateActive({ waypoints: activeMod.waypoints.filter((_, i) => i !== idx) }) : undefined}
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
                      return (
                        <div key={which} className="rounded border border-slate-800/80 bg-slate-950/60 p-1.5 space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`text-[10px] font-semibold ${which === 'from' ? 'text-amber-300' : 'text-cyan-300'}`}>
                              {label} {netName && <span className="font-mono font-normal text-slate-400">({netName})</span>}
                            </span>
                            <div className="flex items-center gap-1">
                              {selectedTargetId && (
                                <button type="button" onClick={() => {
                                  const nextPt = selectedTargetPtMm ?? pt;
                                  if (which === 'from') updateActive({ fromTarget: selectedTargetId, fromPt: nextPt });
                                  else updateActive({ toTarget: selectedTargetId, toPt: nextPt });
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
                            className="w-full rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 text-[10px] text-cyan-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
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
                                  <div className="px-2 py-1 text-[9px] text-slate-500">No pins or nets match &ldquo;{searchQuery[which]}&rdquo;</div>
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
                                  value={activeMod.transitionViaPt?.yMm ?? Number(((activeMod.fromPt.xMm + activeMod.toPt.xMm) / 2).toFixed(2))}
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
                        {activeMod.toSide && activeMod.toSide !== activeMod.side && (ipcGeometry?.holes.length ?? 0) > 0 && (
                          <select
                            className={`${inputCls} font-mono text-[10px]`}
                            defaultValue=""
                            onChange={(e) => {
                              const idx = Number(e.target.value);
                              const h = ipcGeometry?.holes[idx];
                              if (!h) return;
                              updateActive({ transitionViaPt: { xMm: Number(h.x.toFixed(2)), yMm: Number(h.y.toFixed(2)) } });
                              onToast?.(`Snapped feedthrough to ${h.name || `Via #${idx + 1}`}`);
                              e.target.value = '';
                            }}
                          >
                            <option value="">Snap to existing PTH / via…</option>
                            {(ipcGeometry?.holes ?? []).slice(0, 120).map((h, hi) => (
                              <option key={`${h.name}-${hi}`} value={hi}>
                                {h.name || `Hole ${hi + 1}`} — ({h.x.toFixed(1)}, {h.y.toFixed(1)} mm) Ø{(h.diameterMm ?? 0).toFixed(2)}mm
                              </option>
                            ))}
                          </select>
                        )}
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
                            <button type="button" onClick={() => updateActive({ waypoints: activeMod.waypoints.filter((_, j) => j !== wi) })} className="p-0.5 text-slate-500 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>

                {/* Wire Gauge Database / Auto-Size / Manual Entry */}
                {hasWire && (
                  <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">Aerospace Wire Gauge</span>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                        <input type="checkbox" checked={activeMod.wire.useCustom} onChange={(e) => updateActive({ wire: { ...activeMod.wire, useCustom: e.target.checked } })} />
                        Manual entry
                      </label>
                    </div>
                    {!activeMod.wire.useCustom ? (
                      <select data-testid="rework-wire-select" className={inputCls} value={activeMod.wire.specId}
                        onChange={(e) => updateActive({ wire: { ...activeMod.wire, specId: e.target.value } })}>
                        {AEROSPACE_WIRES.map((w) => <option key={w.id} value={w.id}>{w.label} · {w.ampacityA}A · {w.voltageRatingV}V</option>)}
                      </select>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <input className={inputCls} placeholder="AWG / Spec" value={activeMod.wire.customAwg} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customAwg: e.target.value } })} />
                        <input className={inputCls} placeholder="Insulation" value={activeMod.wire.customInsulation} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customInsulation: e.target.value } })} />
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">OD (mm)</span><input type="number" step="0.05" min="0.1" className={inputCls} value={activeMod.wire.customOdMm} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customOdMm: Number(e.target.value) || 0.5 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Ampacity (A)</span><input type="number" step="0.1" min="0.1" className={inputCls} value={activeMod.wire.customAmpacityA} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customAmpacityA: Number(e.target.value) || 1 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Voltage (V)</span><input type="number" step="10" min="1" className={inputCls} value={activeMod.wire.customVoltageV} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customVoltageV: Number(e.target.value) || 300 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">R (Ω/m)</span><input type="number" step="0.01" min="0" className={inputCls} value={activeMod.wire.customResistanceOhmPerM} onChange={(e) => updateActive({ wire: { ...activeMod.wire, customResistanceOhmPerM: Number(e.target.value) || 0 } })} /></label>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Expected Current (A)</span><input type="number" step="0.1" min="0" className={inputCls} value={activeMod.expectedCurrentA} onChange={(e) => updateActive({ expectedCurrentA: Math.max(0, Number(e.target.value) || 0) })} /></label>
                      <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Working Voltage (V)</span><input type="number" step="0.5" min="0" className={inputCls} value={activeMod.expectedVoltageV} onChange={(e) => updateActive({ expectedVoltageV: Math.max(0, Number(e.target.value) || 0) })} /></label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200" value={deratingMode} onChange={(e) => setDeratingMode(e.target.value as 'air' | 'vacuum')}>
                        <option value="air">Air (80%)</option><option value="vacuum">Vacuum (60%)</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">Max ΔV<input type="number" min={10} max={2000} step={25} value={maxDropMv} onChange={(e) => setMaxDropMv(Math.max(10, Number(e.target.value) || 250))} className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-200" />mV</label>
                      <button type="button" onClick={handleAutoSizeWire} className={`${btnCls} ml-auto border-amber-700/60 bg-amber-950/60 text-amber-200`}><Sparkles className="h-3 w-3" /> Auto-Size</button>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-slate-950/80 px-2 py-1 font-mono text-[10px] text-slate-300">
                      <span>Cut: <strong>{compliance.route.totalWithSlackMm.toFixed(1)}mm</strong></span>
                      <span>Min R: <strong>{compliance.wire.minBendRadiusMm.toFixed(1)}mm</strong></span>
                      <span>R: <strong>{(compliance.wireResistanceOhm * 1000).toFixed(1)}mΩ</strong></span>
                      <span>ΔV: <strong>{compliance.voltageDropMv.toFixed(1)}mV</strong></span>
                      <span>L: <strong>{compliance.parasitics.inductanceNh.toFixed(1)}nH</strong></span>
                      <span>C: <strong>{compliance.parasitics.capacitancePf.toFixed(1)}pF</strong></span>
                      <span>t<sub>d</sub>: <strong>{compliance.parasitics.propDelayPs.toFixed(0)}ps</strong></span>
                      <span>f<sub>max</sub>: <strong>{compliance.parasitics.maxSafeFreqMhz.toFixed(0)}MHz</strong></span>
                    </div>
                  </div>
                )}

                {/* Series / Deadbug Components */}
                {activeMod.kind !== 'remove-component' && (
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
                )}

                {/* Adhesive, Cut Trace, Custom Bond Points, Notes & Push to Review */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  {activeMod.kind !== 'remove-component' && (
                    <>
                      <label className="block space-y-0.5"><span className="text-[9px] uppercase text-slate-400">Bonding / Staking Adhesive</span>
                        <select className={inputCls} value={activeMod.adhesiveId} onChange={(e) => updateActive({ adhesiveId: e.target.value })}>
                          {ADHESIVE_SPECS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                        </select></label>

                      {/* Custom Bond / Staking Points Editor */}
                      <details className="rounded border border-slate-800/80 bg-slate-950/60 p-1.5 text-[10px]">
                        <summary className="flex cursor-pointer items-center justify-between text-emerald-300">
                          <span>Bond / Staking Points ({activeMod.customBondPoints?.length ? `${activeMod.customBondPoints.length} custom` : `${compliance.route.bondPoints.length} auto`})</span>
                          {activeMod.customBondPoints && activeMod.customBondPoints.length > 0 && (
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
                          {(activeMod.customBondPoints ?? []).map((bp, bi) => (
                            <div key={bi} className="grid grid-cols-[1fr_1fr_92px_auto] items-center gap-1">
                              <input
                                type="number"
                                step="0.5"
                                className={`${inputCls} py-0.5 font-mono text-[10px]`}
                                value={bp.xMm}
                                onChange={(e) => updateActive({
                                  customBondPoints: (activeMod.customBondPoints ?? []).map((x, j) => (j === bi ? { ...x, xMm: Number(e.target.value) || 0 } : x)),
                                })}
                              />
                              <input
                                type="number"
                                step="0.5"
                                className={`${inputCls} py-0.5 font-mono text-[10px]`}
                                value={bp.yMm}
                                onChange={(e) => updateActive({
                                  customBondPoints: (activeMod.customBondPoints ?? []).map((x, j) => (j === bi ? { ...x, yMm: Number(e.target.value) || 0 } : x)),
                                })}
                              />
                              <select
                                className={`${inputCls} py-0.5 text-[9px]`}
                                value={bp.kind}
                                onChange={(e) => updateActive({
                                  customBondPoints: (activeMod.customBondPoints ?? []).map((x, j) => (j === bi ? { ...x, kind: e.target.value as ReworkBondKind } : x)),
                                })}
                              >
                                <option value="staking">Staking</option>
                                <option value="strain-relief">Strain relief</option>
                                <option value="tie-down">Tie-down</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (activeMod.customBondPoints ?? []).filter((_, j) => j !== bi);
                                  updateActive({ customBondPoints: next.length ? next : undefined });
                                }}
                                className="p-0.5 text-slate-500 hover:text-rose-300"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              className={btnCls}
                              onClick={() => {
                                const mid = compliance.route.midpoint;
                                const existing = activeMod.customBondPoints ?? compliance.route.bondPoints.map((p) => ({ ...p, kind: 'staking' as ReworkBondKind }));
                                updateActive({ customBondPoints: [...existing, { xMm: Number(mid.xMm.toFixed(2)), yMm: Number(mid.yMm.toFixed(2)), kind: 'staking' }] });
                              }}
                            >
                              <Plus className="h-3 w-3" /> Add Bond Point
                            </button>
                          </div>
                        </div>
                      </details>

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

                {/* Live IPC Compliance Checks */}
                <div data-testid="rework-compliance-list" className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">IPC-7711/7721 &amp; Class 3 Checks</span>
                    <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge(compliance.status)}`}>{compliance.status}</span>
                  </div>
                  {compliance.checks.map((chk) => (
                    <div key={chk.id} className="flex items-start gap-1.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]">
                      {chk.severity === 'pass' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        : chk.severity === 'warn' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                          : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100">{chk.title} <span className="font-normal text-slate-500">({chk.standard})</span></div>
                        <div className="text-slate-400">{chk.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Technician Checklist */}
                <details className="rounded border border-slate-800 bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                    Technician Checklist ({techSteps.length} IPC steps)
                  </summary>
                  <ol className="mt-2 space-y-1.5 text-[10px] text-slate-300">
                    {techSteps.map((s) => (
                      <li key={s.num} className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                        <div className="font-semibold text-slate-100">{s.num}. {s.phase} <span className="font-mono font-normal text-slate-500">({s.standard})</span></div>
                        <div className="text-slate-400">{s.instruction}</div>
                      </li>
                    ))}
                  </ol>
                </details>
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
            mods={mods}
            ipcGeometry={ipcGeometry}
            onChangeMods={commitMods}
            onSelectActiveMod={onSelectActiveMod}
            onCapture3DView={onCapture3DView}
            onAutoCaptureAllMods={onAutoCaptureAllMods}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
}
