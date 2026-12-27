import { useMemo, useState } from 'react';
import {
  AlertTriangle, BookOpen, Cable, CheckCircle2, ClipboardCheck, Copy, CopyPlus,
  Crosshair, Download, Eye, EyeOff, FileCode, Plus, Route, ShieldAlert,
  Sparkles, Trash2, Upload, XCircle,
} from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { PinSummary } from '../../core/pluginTypes';
import { copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  ADHESIVE_SPECS,
  AEROSPACE_WIRES,
  COMMON_PASSIVE_VALUES,
  IPC_REWORK_GUIDELINES,
  REWORK_PACKAGES,
  WIRE_COLORS,
  buildReworkRoute,
  createDefaultReworkMod,
  evaluateReworkCompliance,
  exportReworkCsv,
  exportReworkMarkdown,
  type ReworkComponent,
  type ReworkKind,
  type ReworkMod,
  type ReworkMountMethod,
  type ReworkPassiveCategory,
  type ReworkPoint2D,
  type ReworkRouteStyle,
  type ReworkSide,
} from './reworkData';
import {
  REWORK_STATUSES,
  autoRouteAvoidingObstacles,
  checkNetBridgeWarning,
  checkRouteObstacles,
  duplicateReworkMod,
  exportReworkHtml,
  generateTechnicianSteps,
  recommendWireSpec,
  summarizeReworkCutList,
  type ReworkObstacle,
  type ReworkStatus,
} from './reworkRouting';
import { ReworkRoutePreview } from './ReworkRoutePreview';

export interface ReworkPanelProps {
  boardName: string;
  mods: ReworkMod[];
  activeModId: string | null;
  onChangeMods: (next: ReworkMod[]) => void;
  onSelectActiveMod: (id: string | null) => void;
  pins: readonly PinSummary[];
  ipcGeometry: IpcBoardGeometry | null;
  obstacles?: readonly ReworkObstacle[];
  selectedTargetId?: string | null;
  selectedTargetPtMm?: ReworkPoint2D | null;
  pickingTarget?: 'from' | 'to' | null;
  onSetPickingTarget?: (which: 'from' | 'to' | null) => void;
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
  ipcGeometry,
  obstacles = [],
  selectedTargetId,
  selectedTargetPtMm,
  pickingTarget = null,
  onSetPickingTarget,
  onFocusElement,
  onPushToReview,
  onToast,
}: ReworkPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('editor');
  const [wireSearch, setWireSearch] = useState('');
  const [deratingMode, setDeratingMode] = useState<'air' | 'vacuum'>('air');
  const [maxDropMv, setMaxDropMv] = useState(250);
  const [newCompCat, setNewCompCat] = useState<ReworkPassiveCategory>('resistor');
  const [newCompVal, setNewCompVal] = useState<string>(COMMON_PASSIVE_VALUES.resistor[5]);
  const [newCompPkg, setNewCompPkg] = useState<string>('0603');
  const [newCompMount, setNewCompMount] = useState<ReworkMountMethod>('inline-sleeve');
  const [newCompRef, setNewCompRef] = useState('R_MOD1');
  const [newCompMpn, setNewCompMpn] = useState('');

  const activeMod = useMemo(
    () => mods.find((m) => m.id === activeModId) ?? mods[0] ?? null,
    [mods, activeModId],
  );
  const compliance = useMemo(
    () => (activeMod ? evaluateReworkCompliance(activeMod) : null),
    [activeMod],
  );
  const cutListSummary = useMemo(() => summarizeReworkCutList(mods), [mods]);
  const techSteps = useMemo(() => (activeMod ? generateTechnicianSteps(activeMod) : []), [activeMod]);
  const obstacleHits = useMemo(() => {
    if (!activeMod || activeMod.kind === 'deadbug' || obstacles.length === 0) return [];
    return checkRouteObstacles(buildReworkRoute(activeMod).points, obstacles);
  }, [activeMod, obstacles]);

  const pinNetById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pins) {
      if (p.netName) map.set(p.id.toLowerCase(), p.netName);
    }
    return map;
  }, [pins]);

  const fromNetName = activeMod?.fromTarget ? (pinNetById.get(activeMod.fromTarget.toLowerCase()) ?? null) : null;
  const toNetName = activeMod?.toTarget ? (pinNetById.get(activeMod.toTarget.toLowerCase()) ?? null) : null;
  const netBridgeWarning = useMemo(
    () => (activeMod ? checkNetBridgeWarning(fromNetName, toNetName, activeMod.cutTraceRequired) : null),
    [activeMod, fromNetName, toNetName],
  );

  const pinOptions = useMemo(() => pins.slice(0, 600).map((p) => p.id), [pins]);

  const updateActive = (patch: Partial<ReworkMod>) => {
    if (!activeMod) return;
    onChangeMods(mods.map((m) => (m.id === activeMod.id ? { ...m, ...patch } : m)));
  };

  const handleAddMod = () => {
    const next = createDefaultReworkMod(mods.length + 1);
    next.status = 'proposed';
    onChangeMods([...mods, next]);
    onSelectActiveMod(next.id);
    setSubTab('editor');
    onToast?.(`Created rework mod ${next.label}`);
  };

  const handleDuplicateMod = (src: ReworkMod) => {
    const copy = duplicateReworkMod(src, mods.length + 1);
    onChangeMods([...mods, copy]);
    onSelectActiveMod(copy.id);
    onToast?.(`Duplicated ${src.label} → ${copy.label}`);
  };

  const handleDeleteMod = (id: string) => {
    const remaining = mods.filter((m) => m.id !== id);
    onChangeMods(remaining);
    if (activeModId === id) onSelectActiveMod(remaining[0]?.id ?? null);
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

  const filteredWires = useMemo(() => {
    const q = wireSearch.trim().toLowerCase();
    if (!q) return AEROSPACE_WIRES;
    return AEROSPACE_WIRES.filter(
      (w) =>
        w.label.toLowerCase().includes(q) ||
        w.spec.toLowerCase().includes(q) ||
        w.insulation.toLowerCase().includes(q),
    );
  }, [wireSearch]);

  const statusBadge = (status: 'pass' | 'warn' | 'fail') =>
    status === 'pass'
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : status === 'warn'
        ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
        : 'border-rose-700/70 bg-rose-950/70 text-rose-300';

  return (
    <div data-testid="rework-panel" className="flex h-full flex-col overflow-hidden text-xs text-slate-200">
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
            {/* Active Mod List + Cut-List Summary */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Modifications ({mods.length})
                </span>
                <button
                  type="button"
                  data-testid="rework-add-mod-btn"
                  onClick={handleAddMod}
                  className="inline-flex items-center gap-1 rounded border border-cyan-600/70 bg-cyan-950/80 px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/70"
                >
                  <Plus className="h-3 w-3" /> New Mod
                </button>
              </div>
              {mods.length === 0 ? (
                <div className="rounded border border-dashed border-slate-700 bg-slate-900/40 p-3 text-center text-[11px] text-slate-400">
                  No board modifications yet. Click <strong>New Mod</strong> to plan a white-wire jumper or deadbug fix with IPC-7711/7721 checks.
                </div>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                  {mods.map((m) => {
                    const res = evaluateReworkCompliance(m);
                    const isActive = activeMod?.id === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                          isActive
                            ? 'border-cyan-500/70 bg-cyan-950/40'
                            : 'border-slate-800 bg-slate-900/70 hover:bg-slate-800/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectActiveMod(m.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-600" style={{ background: m.wireColorHex }} />
                            <span className="font-mono font-semibold text-slate-100">{m.label}</span>
                            <span className={`rounded border px-1 text-[9px] uppercase ${statusBadge(res.status)}`}>{res.status}</span>
                            <span className="ml-auto font-mono text-[9px] text-slate-400">
                              {res.route.totalWithSlackMm.toFixed(1)}mm
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateMod(m)}
                          title="Duplicate mod"
                          className="p-0.5 text-slate-400 hover:text-cyan-200"
                        >
                          <CopyPlus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeMods(mods.map((x) => (x.id === m.id ? { ...x, visible: !x.visible } : x)))}
                          title={m.visible ? 'Hide in preview/3D' : 'Show in preview/3D'}
                          className="p-0.5 text-slate-400 hover:text-slate-200"
                        >
                          {m.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMod(m.id)}
                          title="Delete mod"
                          className="p-0.5 text-slate-500 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {cutListSummary.wireGroups.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 font-mono text-[9px] text-slate-300">
                  <span className="font-sans font-semibold text-slate-400">Total Cut-List:</span>
                  {cutListSummary.wireGroups.map((g, i) => (
                    <span key={`${g.spec}-${g.colorHex}-${i}`} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full border border-slate-600" style={{ background: g.colorHex }} />
                      {g.spec}: <strong>{g.totalMm.toFixed(0)}mm</strong> ({g.count}×)
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive 2D Route, Fillets & Obstacles Preview */}
            <ReworkRoutePreview
              mods={mods}
              activeModId={activeMod?.id ?? null}
              ipcGeometry={ipcGeometry}
              obstacles={obstacles}
              onSelectMod={onSelectActiveMod}
              onAddWaypoint={
                activeMod && activeMod.kind !== 'deadbug'
                  ? (pt) => updateActive({ waypoints: [...activeMod.waypoints, pt] })
                  : undefined
              }
              onMoveWaypoint={
                activeMod
                  ? (idx, pt) =>
                      updateActive({
                        waypoints: activeMod.waypoints.map((wp, i) => (i === idx ? pt : wp)),
                      })
                  : undefined
              }
              onDeleteWaypoint={
                activeMod
                  ? (idx) =>
                      updateActive({
                        waypoints: activeMod.waypoints.filter((_, i) => i !== idx),
                      })
                  : undefined
              }
            />

            {pickingTarget && (
              <div className="flex items-center justify-between rounded border border-amber-500/70 bg-amber-950/50 px-2.5 py-1.5 text-[10px] text-amber-200">
                <span>Click any pad/part in the 3D viewport to set <strong>{pickingTarget === 'from' ? 'Start Pad (A)' : 'End Pad (B)'}</strong>…</span>
                <button
                  type="button"
                  onClick={() => onSetPickingTarget?.(null)}
                  className="rounded border border-amber-500/60 px-1.5 py-0.5 text-[9px] hover:bg-amber-900/60"
                >
                  Cancel
                </button>
              </div>
            )}

            {activeMod && compliance && (
              <>
                {/* Basics & Lifecycle Status */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  <div className="grid grid-cols-4 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[9px] uppercase text-slate-400">Label</span>
                      <input
                        className={inputCls}
                        value={activeMod.label}
                        onChange={(e) => updateActive({ label: e.target.value })}
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9px] uppercase text-slate-400">Type</span>
                      <select
                        className={inputCls}
                        value={activeMod.kind}
                        onChange={(e) => updateActive({ kind: e.target.value as ReworkKind })}
                      >
                        <option value="white-wire">White Wire</option>
                        <option value="deadbug">Deadbug</option>
                        <option value="wire-and-deadbug">Wire + DB</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9px] uppercase text-slate-400">Side</span>
                      <select
                        className={inputCls}
                        value={activeMod.side}
                        onChange={(e) => updateActive({ side: e.target.value as ReworkSide })}
                      >
                        <option value="TOP">TOP</option>
                        <option value="BOT">BOT</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9px] uppercase text-slate-400">Status</span>
                      <select
                        className={inputCls}
                        value={activeMod.status ?? 'proposed'}
                        onChange={(e) => updateActive({ status: e.target.value as ReworkStatus })}
                      >
                        {REWORK_STATUSES.map((s) => (
                          <option key={s.id} value={s.id}>{s.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Start / End Pads */}
                  <datalist id="rework-pin-options">
                    {pinOptions.map((id) => <option key={id} value={id} />)}
                  </datalist>
                  <div className="space-y-1.5">
                    {([
                      ['from', 'Start Pad (A)', activeMod.fromTarget, activeMod.fromPt, fromNetName],
                      ['to', 'End Pad (B)', activeMod.toTarget, activeMod.toPt, toNetName],
                    ] as const).map(([which, label, target, pt, netName]) => (
                      <div key={which} className="rounded border border-slate-800/80 bg-slate-950/60 p-1.5 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[10px] font-semibold ${which === 'from' ? 'text-amber-300' : 'text-cyan-300'}`}>
                            {label} {netName && <span className="font-mono font-normal text-slate-400">({netName})</span>}
                          </span>
                          <div className="flex items-center gap-1">
                            {onSetPickingTarget && (
                              <button
                                type="button"
                                onClick={() => onSetPickingTarget(pickingTarget === which ? null : which)}
                                className={`rounded border px-1.5 py-0.5 text-[9px] ${
                                  pickingTarget === which
                                    ? 'border-amber-400 bg-amber-600 text-slate-950 font-bold'
                                    : 'border-amber-700/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/70'
                                }`}
                              >
                                {pickingTarget === which ? 'Picking…' : 'Pick 3D'}
                              </button>
                            )}
                            {selectedTargetId && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextPt = selectedTargetPtMm ?? pt;
                                  if (which === 'from') updateActive({ fromTarget: selectedTargetId, fromPt: nextPt });
                                  else updateActive({ toTarget: selectedTargetId, toPt: nextPt });
                                  onToast?.(`Set ${label} to ${selectedTargetId}`);
                                }}
                                className="rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-900/70"
                              >
                                Use Sel
                              </button>
                            )}
                            {target && onFocusElement && (
                              <button
                                type="button"
                                onClick={() => onFocusElement(target)}
                                className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-white"
                                title="Focus pad in 3D"
                              >
                                <Crosshair className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          className={inputCls}
                          list="rework-pin-options"
                          placeholder="e.g. pin/U1.3 or comp/R5"
                          value={target}
                          onChange={(e) => which === 'from' ? updateActive({ fromTarget: e.target.value }) : updateActive({ toTarget: e.target.value })}
                        />
                        <div className="grid grid-cols-2 gap-1">
                          <input
                            type="number" step="0.5" className={`${inputCls} font-mono text-[10px]`}
                            value={pt.xMm}
                            onChange={(e) => {
                              const xMm = Number(e.target.value) || 0;
                              if (which === 'from') updateActive({ fromPt: { ...pt, xMm } });
                              else updateActive({ toPt: { ...pt, xMm } });
                            }}
                            aria-label={`${label} X mm`}
                          />
                          <input
                            type="number" step="0.5" className={`${inputCls} font-mono text-[10px]`}
                            value={pt.yMm}
                            onChange={(e) => {
                              const yMm = Number(e.target.value) || 0;
                              if (which === 'from') updateActive({ fromPt: { ...pt, yMm } });
                              else updateActive({ toPt: { ...pt, yMm } });
                            }}
                            aria-label={`${label} Y mm`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Net conflict warning */}
                  {netBridgeWarning && (
                    <div
                      className={`flex items-start gap-1.5 rounded border px-2 py-1 text-[10px] ${
                        netBridgeWarning.severity === 'fail'
                          ? 'border-rose-600/70 bg-rose-950/60 text-rose-200'
                          : netBridgeWarning.severity === 'warn'
                            ? 'border-amber-600/60 bg-amber-950/40 text-amber-200'
                            : 'border-emerald-700/60 bg-emerald-950/40 text-emerald-200'
                      }`}
                    >
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{netBridgeWarning.message}</span>
                    </div>
                  )}

                  {/* Obstacle crossing & auto-route */}
                  {activeMod.kind !== 'deadbug' && obstacles.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-[10px]">
                      <span className={obstacleHits.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                        {obstacleHits.length > 0
                          ? `⚠ Crosses ${obstacleHits.length} obstacle(s): ${obstacleHits.slice(0, 3).map((h) => h.obstacle.label).join(', ')}`
                          : '✓ Route clears indexed holes & parts'}
                      </span>
                      <button type="button" onClick={handleAutoRoute} className={btnCls}>
                        <Route className="h-3 w-3" /> Auto-Route
                      </button>
                    </div>
                  )}

                  {/* Routing style, Color, Slack */}
                  {activeMod.kind !== 'deadbug' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-400">Routing</span>
                        <select
                          className={inputCls}
                          value={activeMod.routeStyle}
                          onChange={(e) => updateActive({ routeStyle: e.target.value as ReworkRouteStyle })}
                        >
                          <option value="orthogonal">Orthogonal</option>
                          <option value="manhattan">Manhattan (L)</option>
                          <option value="direct">Direct</option>
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-400">Color</span>
                        <select
                          className={inputCls}
                          value={activeMod.wireColorHex}
                          onChange={(e) => updateActive({ wireColorHex: e.target.value })}
                        >
                          {WIRE_COLORS.map((c) => (
                            <option key={c.id} value={c.hex}>{c.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] uppercase text-slate-400">Slack %</span>
                        <input
                          type="number" min={0} max={40} className={inputCls}
                          value={activeMod.slackPct}
                          onChange={(e) => updateActive({ slackPct: Math.max(0, Math.min(40, Number(e.target.value) || 0)) })}
                        />
                      </label>
                    </div>
                  )}

                  {activeMod.waypoints.length > 0 && (
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{activeMod.waypoints.length} custom waypoint(s)</span>
                      <button type="button" onClick={() => updateActive({ waypoints: [] })} className="text-rose-300 hover:underline">
                        Clear waypoints
                      </button>
                    </div>
                  )}
                </div>

                {/* Wire Gauge Database / Auto-Size / Manual Entry */}
                {activeMod.kind !== 'deadbug' && (
                  <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                        Aerospace Wire Gauge
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                        <input
                          type="checkbox"
                          checked={activeMod.wire.useCustom}
                          onChange={(e) => updateActive({ wire: { ...activeMod.wire, useCustom: e.target.checked } })}
                        />
                        Manual entry
                      </label>
                    </div>

                    {!activeMod.wire.useCustom ? (
                      <select
                        data-testid="rework-wire-select"
                        className={inputCls}
                        value={activeMod.wire.specId}
                        onChange={(e) => updateActive({ wire: { ...activeMod.wire, specId: e.target.value } })}
                      >
                        {AEROSPACE_WIRES.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label} · {w.ampacityA}A · {w.voltageRatingV}V
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <input className={inputCls} placeholder="AWG / Spec" value={activeMod.wire.customAwg}
                          onChange={(e) => updateActive({ wire: { ...activeMod.wire, customAwg: e.target.value } })} />
                        <input className={inputCls} placeholder="Insulation" value={activeMod.wire.customInsulation}
                          onChange={(e) => updateActive({ wire: { ...activeMod.wire, customInsulation: e.target.value } })} />
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">OD (mm)</span>
                          <input type="number" step="0.05" min="0.1" className={inputCls} value={activeMod.wire.customOdMm}
                            onChange={(e) => updateActive({ wire: { ...activeMod.wire, customOdMm: Number(e.target.value) || 0.5 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Ampacity (A)</span>
                          <input type="number" step="0.1" min="0.1" className={inputCls} value={activeMod.wire.customAmpacityA}
                            onChange={(e) => updateActive({ wire: { ...activeMod.wire, customAmpacityA: Number(e.target.value) || 1 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Voltage (V)</span>
                          <input type="number" step="10" min="1" className={inputCls} value={activeMod.wire.customVoltageV}
                            onChange={(e) => updateActive({ wire: { ...activeMod.wire, customVoltageV: Number(e.target.value) || 300 } })} /></label>
                        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">R (Ω/m)</span>
                          <input type="number" step="0.01" min="0" className={inputCls} value={activeMod.wire.customResistanceOhmPerM}
                            onChange={(e) => updateActive({ wire: { ...activeMod.wire, customResistanceOhmPerM: Number(e.target.value) || 0 } })} /></label>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Expected Current (A)</span>
                        <input type="number" step="0.1" min="0" className={inputCls} value={activeMod.expectedCurrentA}
                          onChange={(e) => updateActive({ expectedCurrentA: Math.max(0, Number(e.target.value) || 0) })} /></label>
                      <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Working Voltage (V)</span>
                        <input type="number" step="0.5" min="0" className={inputCls} value={activeMod.expectedVoltageV}
                          onChange={(e) => updateActive({ expectedVoltageV: Math.max(0, Number(e.target.value) || 0) })} /></label>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                        value={deratingMode}
                        onChange={(e) => setDeratingMode(e.target.value as 'air' | 'vacuum')}
                        aria-label="Ampacity derating environment"
                      >
                        <option value="air">Air (80%)</option>
                        <option value="vacuum">Vacuum (60%)</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                        Max ΔV
                        <input
                          type="number" min={10} max={2000} step={25} value={maxDropMv}
                          onChange={(e) => setMaxDropMv(Math.max(10, Number(e.target.value) || 250))}
                          className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-200"
                        />
                        mV
                      </label>
                      <button type="button" onClick={handleAutoSizeWire} className={`${btnCls} ml-auto border-amber-700/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/70`}>
                        <Sparkles className="h-3 w-3" /> Auto-Size Gauge
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-slate-950/80 px-2 py-1 font-mono text-[10px] text-slate-300">
                      <span>Cut: <strong>{compliance.route.totalWithSlackMm.toFixed(1)}mm</strong></span>
                      <span>Min R: <strong>{compliance.wire.minBendRadiusMm.toFixed(1)}mm</strong></span>
                      <span>R: <strong>{(compliance.wireResistanceOhm * 1000).toFixed(1)}mΩ</strong></span>
                      <span>ΔV: <strong>{compliance.voltageDropMv.toFixed(1)}mV</strong></span>
                    </div>
                  </div>
                )}

                {/* Series / Deadbug Components */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                    Series / Deadbug Components ({activeMod.components.length})
                  </div>
                  {activeMod.components.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-amber-200">{c.refDes} · {c.value} ({c.pkg})</div>
                        <div className="text-slate-400">{c.mountMethod}{c.sleeved ? ' · sleeved' : ''} · MPN: <span className="text-slate-200">{c.partNumber || 'TBD'}</span></div>
                      </div>
                      <button type="button" onClick={() => updateActive({ components: activeMod.components.filter((x) => x.id !== c.id) })} className="text-slate-500 hover:text-rose-300">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-1.5">
                    <select className={inputCls} value={newCompCat} onChange={(e) => {
                      const cat = e.target.value as ReworkPassiveCategory;
                      setNewCompCat(cat);
                      setNewCompVal(COMMON_PASSIVE_VALUES[cat][0]);
                    }}>
                      <option value="resistor">Resistor</option>
                      <option value="capacitor">Capacitor</option>
                      <option value="inductor">Inductor</option>
                      <option value="ferrite">Ferrite Bead</option>
                      <option value="diode">Diode</option>
                      <option value="fuse">Fuse</option>
                      <option value="ic">IC / Active</option>
                    </select>
                    <select className={inputCls} value={newCompVal} onChange={(e) => setNewCompVal(e.target.value)}>
                      {COMMON_PASSIVE_VALUES[newCompCat].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                    <select className={inputCls} value={newCompPkg} onChange={(e) => setNewCompPkg(e.target.value)}>
                      {REWORK_PACKAGES.map((pkg) => <option key={pkg} value={pkg}>{pkg}</option>)}
                    </select>
                    <select className={inputCls} value={newCompMount} onChange={(e) => setNewCompMount(e.target.value as ReworkMountMethod)}>
                      <option value="inline-sleeve">Inline + heat-shrink</option>
                      <option value="deadbug">Deadbug (inverted)</option>
                      <option value="manhattan">Manhattan</option>
                      <option value="piggyback">Piggyback</option>
                    </select>
                    <input className={inputCls} placeholder="RefDes (e.g. R_MOD1)" value={newCompRef} onChange={(e) => setNewCompRef(e.target.value)} />
                    <input className={inputCls} placeholder="Exact MPN (optional)" value={newCompMpn} onChange={(e) => setNewCompMpn(e.target.value)} />
                  </div>
                  <button type="button" onClick={handleAddComponent} className={btnCls}>
                    <Plus className="h-3 w-3" /> Add Series / Deadbug Part
                  </button>
                </div>

                {/* Adhesive, Cut Trace, Push to Review */}
                <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                  <label className="block space-y-0.5">
                    <span className="text-[9px] uppercase text-slate-400">Bonding / Staking Adhesive</span>
                    <select className={inputCls} value={activeMod.adhesiveId} onChange={(e) => updateActive({ adhesiveId: e.target.value })}>
                      {ADHESIVE_SPECS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-300">
                    <input type="checkbox" checked={activeMod.cutTraceRequired} onChange={(e) => updateActive({ cutTraceRequired: e.target.checked })} />
                    Requires cut trace (document ≥0.5 mm gap &amp; isolation check)
                  </label>
                  <textarea rows={2} className={inputCls} placeholder="Rework instructions, conformal coat touch-up notes..."
                    value={activeMod.notes} onChange={(e) => updateActive({ notes: e.target.value })} />
                  {onPushToReview && (
                    <button
                      type="button"
                      data-testid="rework-push-review-btn"
                      onClick={() => onPushToReview(activeMod)}
                      className={`${btnCls} border-emerald-700/60 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70`}
                    >
                      <ClipboardCheck className="h-3 w-3" /> Push to Design Review / ECO
                    </button>
                  )}
                </div>

                {/* Live IPC Compliance Checks */}
                <div data-testid="rework-compliance-list" className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      IPC-7711/7721 &amp; Class 3 Checks
                    </span>
                    <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge(compliance.status)}`}>
                      {compliance.status}
                    </span>
                  </div>
                  {compliance.checks.map((chk) => (
                    <div key={chk.id} className="flex items-start gap-1.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]">
                      {chk.severity === 'pass' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : chk.severity === 'warn' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100">{chk.title} <span className="font-normal text-slate-500">({chk.standard})</span></div>
                        <div className="text-slate-400">{chk.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Expandable Technician Checklist */}
                <details className="rounded border border-slate-800 bg-slate-900/70 p-2.5">
                  <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                    Technician Checklist ({techSteps.length} IPC steps)
                  </summary>
                  <ol className="mt-2 space-y-1.5 text-[10px] text-slate-300">
                    {techSteps.map((s) => (
                      <li key={s.num} className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
                        <div className="font-semibold text-slate-100">
                          {s.num}. {s.phase} <span className="font-mono font-normal text-slate-500">({s.standard})</span>
                        </div>
                        <div className="text-slate-400">{s.instruction}</div>
                      </li>
                    ))}
                  </ol>
                </details>
              </>
            )}
          </>
        )}

        {subTab === 'reference' && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                Aerospace Wire Gauge Database
              </div>
              <input className={inputCls} placeholder="Filter AWG, M22759, PTFE, ETFE..." value={wireSearch} onChange={(e) => setWireSearch(e.target.value)} />
              <div className="space-y-1.5">
                {filteredWires.map((w) => (
                  <div key={w.id} className="rounded border border-slate-800 bg-slate-900/70 p-2 text-[10px] space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-100">{w.label}</span>
                      <span className="font-mono text-amber-300">{w.ampacityA} A · {w.voltageRatingV} V</span>
                    </div>
                    <div className="font-mono text-slate-400">
                      OD {w.insulationOdMm.toFixed(2)} mm · {w.resistanceOhmPerM.toFixed(3)} Ω/m · Min R {(w.insulationOdMm * w.minBendRadiusFactor).toFixed(1)} mm · {w.tempRatingC}°C
                    </div>
                    <div className="text-slate-500">{w.notes}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                IPC &amp; NASA Workmanship Rules
              </div>
              {IPC_REWORK_GUIDELINES.map((g) => (
                <div key={`${g.standard}-${g.topic}`} className="rounded border border-slate-800 bg-slate-900/70 p-2 text-[10px]">
                  <div className="font-semibold text-slate-100">
                    {g.topic} <span className="font-mono font-normal text-cyan-300">({g.standard})</span>
                  </div>
                  <p className="mt-0.5 text-slate-400">{g.requirement}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {subTab === 'export' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-400">
              Export your rework plan as a printable HTML traveler (with embedded SVG diagram), Markdown, Cut-List CSV, or JSON.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="rework-export-html-btn"
                className={`${btnCls} border-cyan-600/70 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900/70`}
                onClick={() => {
                  downloadTextFile(
                    exportReworkHtml(boardName, mods, ipcGeometry?.profileOutline ?? []),
                    `${safeFileStem(boardName)}-rework-traveler.html`,
                    'text/html;charset=utf-8',
                  );
                  onToast?.('Downloaded printable HTML rework traveler with SVG diagram');
                }}
              >
                <FileCode className="h-3 w-3" /> HTML Traveler (SVG)
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={async () => {
                  const md = exportReworkMarkdown(boardName, mods);
                  onToast?.((await copyToClipboard(md)) ? 'Rework traveler copied to clipboard' : 'Copy failed');
                }}
              >
                <Copy className="h-3 w-3" /> Copy MD
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  downloadTextFile(
                    exportReworkMarkdown(boardName, mods),
                    `${safeFileStem(boardName)}-rework-traveler.md`,
                    'text/markdown;charset=utf-8',
                  );
                  onToast?.('Downloaded rework traveler Markdown');
                }}
              >
                <Download className="h-3 w-3" /> Traveler MD
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  downloadTextFile(
                    exportReworkCsv(mods),
                    `${safeFileStem(boardName)}-rework-bom.csv`,
                    'text/csv;charset=utf-8',
                  );
                  onToast?.('Downloaded rework cut-list CSV');
                }}
              >
                <Download className="h-3 w-3" /> Cut-List CSV
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => {
                  downloadTextFile(
                    JSON.stringify(mods, null, 2),
                    `${safeFileStem(boardName)}-rework.json`,
                    'application/json',
                  );
                  onToast?.('Downloaded rework JSON');
                }}
              >
                <Download className="h-3 w-3" /> Save JSON
              </button>
              <label className={`${btnCls} cursor-pointer`}>
                <Upload className="h-3 w-3" /> Import JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    void file.text().then((txt) => {
                      const parsed = JSON.parse(txt);
                      if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
                      onChangeMods(parsed as ReworkMod[]);
                      onSelectActiveMod(parsed[0]?.id ?? null);
                      onToast?.(`Imported ${parsed.length} rework modification(s)`);
                    }).catch(() => onToast?.('Invalid rework JSON file'));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <pre className="max-h-72 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
              {exportReworkMarkdown(boardName, mods)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
