import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCcw, Search, Wrench } from 'lucide-react';
import type { BomRow, PinSummary } from '../../core/pluginTypes';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  buildAssemblyGroups,
  serializeAssemblyChecklistCsv,
  type AssemblyGroup,
  type AssemblyPlacedMap,
} from './assemblyStorage';

export interface AssemblyGuidePanelProps {
  boardName: string;
  bomRows: BomRow[];
  pins: PinSummary[];
  assemblyMode: boolean;
  dimNonActive: boolean;
  activeGroupKey: string | null;
  placedMap: AssemblyPlacedMap;
  onToggleAssemblyMode: (on: boolean) => void;
  onToggleDimNonActive: (on: boolean) => void;
  onSelectGroup: (group: AssemblyGroup | null) => void;
  onUpdatePlaced: (next: AssemblyPlacedMap) => void;
  onFocusComponent: (id: string) => void;
  onToast: (msg: string) => void;
}

export function AssemblyGuidePanel({
  boardName,
  bomRows,
  pins,
  assemblyMode,
  dimNonActive,
  activeGroupKey,
  placedMap,
  onToggleAssemblyMode,
  onToggleDimNonActive,
  onSelectGroup,
  onUpdatePlaced,
  onFocusComponent,
  onToast,
}: AssemblyGuidePanelProps) {
  const [sideFilter, setSideFilter] = useState<'ALL' | 'TOP' | 'BOTTOM'>('ALL');
  const [query, setQuery] = useState('');

  const allGroups = useMemo(() => buildAssemblyGroups(bomRows, pins), [bomRows, pins]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allGroups.filter((g) => {
      if (sideFilter !== 'ALL' && g.side.toUpperCase() !== sideFilter) return false;
      if (!q) return true;
      return (
        g.partNumber.toLowerCase().includes(q) ||
        g.packageName.toLowerCase().includes(q) ||
        g.refDesList.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [allGroups, query, sideFilter]);

  const rawActiveIdx = activeGroupKey
    ? filteredGroups.findIndex((g) => g.key === activeGroupKey)
    : -1;
  const activeIdx = Math.max(0, rawActiveIdx);
  const activeGroup = filteredGroups[activeIdx] ?? null;

  const totalParts = allGroups.reduce((s, g) => s + g.componentIds.length, 0);
  const placedParts = allGroups.reduce(
    (s, g) => s + g.componentIds.filter((id) => Boolean(placedMap[id])).length,
    0,
  );
  const pct = totalParts > 0 ? Math.round((placedParts / totalParts) * 100) : 0;

  const toggleGroupPlaced = (g: AssemblyGroup, checked: boolean) => {
    const next = { ...placedMap };
    for (const id of g.componentIds) {
      if (checked) next[id] = true;
      else delete next[id];
    }
    onUpdatePlaced(next);
  };

  const toggleSinglePlaced = (id: string, checked: boolean) => {
    const next = { ...placedMap };
    if (checked) next[id] = true;
    else delete next[id];
    onUpdatePlaced(next);
  };

  const stepGroup = (delta: number) => {
    if (filteredGroups.length === 0) return;
    if (rawActiveIdx < 0) {
      onSelectGroup(filteredGroups[delta >= 0 ? 0 : filteredGroups.length - 1]);
      return;
    }
    const nextIdx = (rawActiveIdx + delta + filteredGroups.length) % filteredGroups.length;
    onSelectGroup(filteredGroups[nextIdx]);
  };

  const handleExport = () => {
    const stem = safeFileStem(boardName);
    downloadTextFile(
      serializeAssemblyChecklistCsv(allGroups, placedMap),
      `${stem}-assembly-checklist.csv`,
      'text/csv;charset=utf-8',
    );
    onToast(`Exported ${stem}-assembly-checklist.csv`);
  };

  return (
    <div id="assemblyGuidePanel" className="flex h-full flex-col overflow-hidden text-xs">
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
            <Wrench className="h-3.5 w-3.5" />
            <span>Assembly &amp; Soldering Guide</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={allGroups.length === 0}
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
            <button
              type="button"
              disabled={placedParts === 0}
              onClick={() => onUpdatePlaced({})}
              className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-rose-950/60 hover:text-rose-300 disabled:opacity-40"
              title="Reset assembly progress"
              aria-label="Reset assembly progress"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex flex-1 cursor-pointer items-center justify-between rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[11px]">
            <span className="font-medium text-amber-200">Pulse Guide Mode</span>
            <input
              id="assemblyModeToggle"
              type="checkbox"
              checked={assemblyMode}
              onChange={(e) => {
                const on = e.target.checked;
                onToggleAssemblyMode(on);
                if (on && !activeGroupKey && filteredGroups[0]) {
                  onSelectGroup(filteredGroups[0]);
                }
              }}
              className="h-3.5 w-3.5 accent-amber-500"
            />
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300">
            <input
              id="assemblyDimToggle"
              type="checkbox"
              checked={dimNonActive}
              onChange={(e) => onToggleDimNonActive(e.target.checked)}
              className="h-3 w-3 accent-cyan-500"
            />
            <span>Dim Rest</span>
          </label>
        </div>

        {/* Progress */}
        <div className="space-y-1">
          <div className="flex justify-between font-mono text-[10px]">
            <span className="text-slate-400">Placement Progress</span>
            <span className="text-emerald-300">
              {placedParts} / {totalParts} ({pct}%)
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Prev / Next step */}
        <div className="flex items-center gap-1.5">
          <button
            id="assemblyPrevBtn"
            type="button"
            disabled={filteredGroups.length === 0}
            onClick={() => stepGroup(-1)}
            className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" /> Prev
          </button>
          <div className="min-w-0 flex-1 truncate text-center font-mono text-[10px] text-slate-300">
            {activeGroup
              ? `Step ${activeIdx + 1}/${filteredGroups.length}: ${activeGroup.partNumber}`
              : 'No parts'}
          </div>
          <button
            id="assemblyNextBtn"
            type="button"
            disabled={filteredGroups.length === 0}
            onClick={() => stepGroup(1)}
            className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700 disabled:opacity-40"
          >
            Next <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          {(['ALL', 'TOP', 'BOTTOM'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSideFilter(s)}
              className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                sideFilter === s ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {s}
            </button>
          ))}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search part / RefDes..."
              className="w-full rounded border border-slate-700 bg-slate-900 py-0.5 pl-6 pr-2 text-[10px] text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Group list */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1.5">
        {filteredGroups.map((g) => {
          const placedCount = g.componentIds.filter((id) => Boolean(placedMap[id])).length;
          const allDone = placedCount === g.componentIds.length && g.componentIds.length > 0;
          const active = activeGroup?.key === g.key;
          return (
            <div
              key={g.key}
              data-assembly-group={g.key}
              className={`rounded border p-2 space-y-1.5 transition-colors ${
                active
                  ? 'border-amber-400 bg-amber-950/25'
                  : allDone
                    ? 'border-emerald-800/60 bg-emerald-950/15'
                    : 'border-slate-800 bg-slate-900/75'
              }`}
            >
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label={`Mark group ${g.partNumber} placed`}
                  checked={allDone}
                  onChange={(e) => toggleGroupPlaced(g, e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => onSelectGroup(g)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
                      {g.partNumber}
                    </span>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                      {g.side} · {g.mount}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono text-[10px] text-slate-400">
                    <span className="truncate">{g.packageName}</span>
                    <span>
                      {placedCount}/{g.componentIds.length}
                    </span>
                  </div>
                </button>
              </div>
              <div className="flex flex-wrap gap-1 pl-5">
                {g.componentIds.map((id, i) => {
                  const ref = g.refDesList[i] ?? id;
                  const done = Boolean(placedMap[id]);
                  return (
                    <div
                      key={id}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                        done
                          ? 'border-emerald-600/60 bg-emerald-950/40 text-emerald-300 line-through'
                          : 'border-slate-700 bg-slate-800 text-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={done}
                        aria-label={`Mark ${ref} placed`}
                        onChange={(e) => toggleSinglePlaced(id, e.target.checked)}
                        className="h-2.5 w-2.5 accent-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGroup(g);
                          onFocusComponent(id);
                        }}
                        className="hover:text-cyan-300"
                      >
                        {ref}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
