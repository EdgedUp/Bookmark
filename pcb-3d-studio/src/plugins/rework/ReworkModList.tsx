import { ArrowDown, ArrowUp, CopyPlus, Crosshair, Eye, EyeOff, Trash2 } from 'lucide-react';
import type { PinSummary } from '../../core/pluginTypes';
import { evaluateReworkCompliance, formatReworkTarget, type ReworkMod } from './reworkData';
import { REWORK_STATUSES, type ReworkStatus } from './reworkRouting';

export interface ReworkModListProps {
  mods: ReworkMod[];
  activeModId: string | null;
  statusFilter: ReworkStatus | 'all';
  onChangeStatusFilter: (next: ReworkStatus | 'all') => void;
  sideFilter: 'all' | 'TOP' | 'BOT';
  onChangeSideFilter: (next: 'all' | 'TOP' | 'BOT') => void;
  pins: readonly PinSummary[];
  onSelectActiveMod: (id: string | null) => void;
  onMoveMod: (idx: number, dir: -1 | 1) => void;
  onDuplicateMod: (mod: ReworkMod) => void;
  onToggleVisible: (id: string) => void;
  onDeleteMod: (id: string) => void;
  onFocusElement?: (id: string) => void;
}

const statusBadge = (status: 'pass' | 'warn' | 'fail') =>
  status === 'pass'
    ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
    : status === 'warn'
      ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
      : 'border-rose-700/70 bg-rose-950/70 text-rose-300';

export function ReworkModList({
  mods,
  activeModId,
  statusFilter,
  onChangeStatusFilter,
  sideFilter,
  onChangeSideFilter,
  pins,
  onSelectActiveMod,
  onMoveMod,
  onDuplicateMod,
  onToggleVisible,
  onDeleteMod,
  onFocusElement,
}: ReworkModListProps) {
  if (mods.length === 0) {
    return (
      <div className="rounded border border-cyan-800/60 bg-cyan-950/20 p-2.5 text-[11px] leading-relaxed text-slate-300 space-y-1">
        <div className="font-semibold text-cyan-200">Quick Start — Right-click to place</div>
        <ol className="list-decimal list-inside space-y-0.5 text-[10px] text-slate-300">
          <li><strong>Right-click</strong> any pad/part → <em>Board Mod / Rework</em> → <em>Start white wire (A)</em>, <em>Remove (DNP)</em>, or <em>Deadbug</em>.</li>
          <li><strong>Right-click</strong> a second pad → <em>End white wire (B)</em> to render a true 3D wire at exact AWG gauge OD.</li>
          <li><strong>Right-click</strong> intermediate points → <em>Add route waypoint</em>, or drag waypoints in the zoomed 2D router or 3D viewport.</li>
        </ol>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeStatusFilter('all')}
            className={`rounded border px-1.5 py-0.5 font-medium ${statusFilter === 'all' ? 'border-cyan-500/70 bg-cyan-950/70 text-cyan-200' : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'}`}
          >
            All ({mods.length})
          </button>
          {REWORK_STATUSES.map((st) => {
            const count = mods.filter((m) => (m.status ?? 'proposed') === st.id).length;
            if (count === 0 && statusFilter !== st.id) return null;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onChangeStatusFilter(statusFilter === st.id ? 'all' : st.id)}
                className={`rounded border px-1.5 py-0.5 font-medium ${statusFilter === st.id ? 'border-cyan-500/70 bg-cyan-950/70 text-cyan-200' : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'}`}
              >
                {st.label} ({count})
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-0.5 rounded border border-slate-800 bg-slate-950 p-0.5">
          {(['all', 'TOP', 'BOT'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeSideFilter(s)}
              className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${sideFilter === s ? 'bg-cyan-900/70 text-cyan-100' : 'text-slate-400 hover:text-slate-200'}`}
            >
              {s === 'all' ? 'Both' : s}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
        {mods.map((m, idx) => {
          if (statusFilter !== 'all' && (m.status ?? 'proposed') !== statusFilter) return null;
          if (sideFilter !== 'all' && m.side !== sideFilter && m.toSide !== sideFilter) return null;
          const res = evaluateReworkCompliance(m);
          const isActive = activeModId === m.id;
          const fromDisp = m.fromDisplayLabel || formatReworkTarget(m.fromTarget, pins);
          const toDisp = m.toDisplayLabel || formatReworkTarget(m.toTarget, pins);
          const summary = m.kind === 'remove-component'
            ? `DNP ${fromDisp}`
            : m.kind === 'deadbug'
              ? `@ ${fromDisp}`
              : `${fromDisp} → ${toDisp}${m.toSide && m.toSide !== m.side ? ` (${m.side}→${m.toSide})` : ''}`;
          return (
            <div key={m.id} className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${isActive ? 'border-cyan-500/70 bg-cyan-950/40' : 'border-slate-800 bg-slate-900/70 hover:bg-slate-800/70'}`}>
              <button type="button" onClick={() => onSelectActiveMod(m.id)} className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-600" style={{ background: m.kind === 'remove-component' ? '#e11d48' : m.wireColorHex }} />
                  <span className="font-mono font-semibold text-slate-100">{m.label}</span>
                  <span className={`rounded border px-1 text-[9px] uppercase ${statusBadge(res.status)}`}>{res.status}</span>
                  <span className="ml-auto font-mono text-[9px] text-slate-400">
                    {m.kind === 'remove-component' ? 'DNP' : `${res.route.totalWithSlackMm.toFixed(1)}mm`}
                  </span>
                </div>
                <div className="truncate font-mono text-[9px] text-slate-400 pl-4">{summary}</div>
              </button>
              <div className="flex flex-col">
                <button type="button" onClick={() => onMoveMod(idx, -1)} disabled={idx === 0} title="Move up (build order / 3D stack)" className="p-0 text-slate-500 hover:text-cyan-200 disabled:opacity-20"><ArrowUp className="h-2.5 w-2.5" /></button>
                <button type="button" onClick={() => onMoveMod(idx, 1)} disabled={idx === mods.length - 1} title="Move down (build order / 3D stack)" className="p-0 text-slate-500 hover:text-cyan-200 disabled:opacity-20"><ArrowDown className="h-2.5 w-2.5" /></button>
              </div>
              {onFocusElement && m.fromTarget && (
                <button type="button" onClick={() => onFocusElement(m.fromTarget)} title="Focus in 3D" className="p-0.5 text-slate-400 hover:text-cyan-200"><Crosshair className="h-3 w-3" /></button>
              )}
              <button type="button" onClick={() => onDuplicateMod(m)} title="Duplicate mod (resets lifted leads)" className="p-0.5 text-slate-400 hover:text-cyan-200"><CopyPlus className="h-3 w-3" /></button>
              <button type="button" onClick={() => onToggleVisible(m.id)} title={m.visible ? 'Hide' : 'Show'} className="p-0.5 text-slate-400 hover:text-slate-200">
                {m.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              </button>
              <button type="button" onClick={() => onDeleteMod(m.id)} title="Delete mod" className="p-0.5 text-slate-500 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
            </div>
          );
        })}
      </div>
    </>
  );
}
