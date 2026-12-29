import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileSpreadsheet,
  Search,
  Send,
  Upload,
} from 'lucide-react';
import { naturalCompare } from '../../core/boardData';
import type { BomRow } from '../../core/pluginTypes';
import { loadActiveProjectBom, saveActiveProjectBom } from '../../utils/activeBomHandoff';
import { compareTeamcenterBom, type TeamcenterCompare } from './teamcenterBom';
import { useViewerStore } from '../../state/viewerStore';
import { isPopulatedValue } from './bomUtils';
import type { VirtualDepopControls } from '../../hooks/useVirtualDepop';
import type { ShowToast } from '../../utils/toastQueue';
import { WhatIfScenarioControls } from './WhatIfScenarioControls';

export interface BomCrossProbePanelProps {
  boardName: string;
  bomRows: BomRow[];
  externalColumns: string[];
  externalFileName: string | null;
  selectedComponentId: string | null;
  onSelectComponent: (id: string) => void;
  onMergeResult: (rows: BomRow[], extraCols: string[], fileName: string | null) => void;
  onToast: ShowToast;
  /** Virtual depopulate (what-if) controls; absent = feature off. */
  depop?: VirtualDepopControls | null;
}

type SortKey = 'refDes' | 'partNumber' | 'packageName' | 'side' | 'pinCount' | string;

export function BomCrossProbePanel({
  boardName,
  bomRows,
  externalColumns,
  externalFileName,
  selectedComponentId,
  onSelectComponent,
  onMergeResult,
  onToast,
  depop,
}: BomCrossProbePanelProps) {
  const [query, setQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'TOP' | 'BOTTOM'>('ALL');
  const [removedOnly, setRemovedOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('refDes');
  const [sortAsc, setSortAsc] = useState(true);
  const uploadRef = useRef<HTMLInputElement>(null);
  const tcRef = useRef<HTMLInputElement>(null);
  const [tcResult, setTcResult] = useState<TeamcenterCompare | null>(null);
  const currentSessionId = useViewerStore((s) => s.session.id);
  const rawBomUndo = useViewerStore((s) => s.bomUndoSnapshot);
  const setStoreBomUndo = useViewerStore((s) => s.setBomUndoSnapshot);
  const lastBomUndo = rawBomUndo && rawBomUndo.sessionId === currentSessionId ? rawBomUndo : null;
  const setLastBomUndo = (snap: { rows: BomRow[]; extraColumns: string[]; fileName: string | null } | null) => {
    setStoreBomUndo(snap ? { ...snap, sessionId: useViewerStore.getState().session.id } : null);
  };
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  // Scroll matching row into view when selected from 3D board
  useEffect(() => {
    if (!selectedComponentId) return;
    const node = rowRefs.current[selectedComponentId];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedComponentId]);

  useEffect(() => {
    setTcResult(null);
  }, [boardName]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = bomRows.filter((row) => {
      if (removedOnly && !(depop?.effectiveRemovedIds ?? depop?.removedIds)?.has(row.id)) return false;
      if (sideFilter !== 'ALL' && row.side.toUpperCase() !== sideFilter) return false;
      if (!q) return true;
      const haystack = [
        row.refDes,
        row.partNumber,
        row.packageName,
        row.side,
        row.mount,
        ...Object.values(row.attributes),
        ...Object.values(row.extras),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'pinCount') {
        cmp = a.pinCount - b.pinCount;
      } else if (sortKey === 'refDes' || sortKey === 'partNumber' || sortKey === 'packageName' || sortKey === 'side') {
        cmp = naturalCompare(a[sortKey], b[sortKey]);
      } else {
        cmp = naturalCompare(a.extras[sortKey] ?? '', b.extras[sortKey] ?? '');
      }
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [bomRows, query, sideFilter, sortKey, sortAsc, removedOnly, depop]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortAsc ? (
      <ArrowUp className="inline h-3 w-3 ml-0.5" />
    ) : (
      <ArrowDown className="inline h-3 w-3 ml-0.5" />
    );
  };

  const handleExternalFile = async (file: File) => {
    try {
      const { mergeExternalBomTable, parseExternalBomFile } = await import('./bomExtractor');
      const table = await parseExternalBomFile(file);
      const result = mergeExternalBomTable(bomRows, table);
      if (result.matchedCount === 0) {
        onToast(`BOM import rejected: ${file.name} matched 0 of ${bomRows.length} components.`);
        return;
      }
      if (typeof window !== 'undefined' && !window.confirm(
        `External BOM preview (${file.name}):\n• Matched: ${result.matchedCount}/${bomRows.length}\n• New columns: ${result.extraColumns.length}\n\nApply merge?`,
      )) {
        onToast('BOM import cancelled.');
        return;
      }
      const deepRows = JSON.parse(JSON.stringify(bomRows)) as BomRow[];
      setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
      onMergeResult(result.rows, result.extraColumns, file.name);
      onToast(
        `Merged ${result.matchedCount}/${bomRows.length} components from ${file.name} (${result.extraColumns.length} columns).`,
      );
    } catch (err) {
      onToast(`Failed to parse BOM: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleTeamcenterFile = async (file: File) => {
    try {
      const { parseExternalBomFile } = await import('./bomExtractor');
      const table = await parseExternalBomFile(file);
      const result = compareTeamcenterBom(bomRows, table);
      if (result.matched === 0 && result.pnChanged === 0) {
        onToast(`Teamcenter import rejected: ${file.name} matched 0 of ${bomRows.length} board components (existing BOM unchanged).`);
        return;
      }
      const previewMsg =
        `Teamcenter BOM preview (${file.name}):\n` +
        `• Matched: ${result.matched}\n` +
        `• PN changed: ${result.pnChanged}\n` +
        `• Missing: ${result.missing}\n` +
        `• Extra: ${result.extra}\n` +
        `• Qty mismatch: ${result.qtyMismatch}\n\n` +
        `Apply Teamcenter comparison?`;
      if (typeof window !== 'undefined' && !window.confirm(previewMsg)) {
        onToast('Teamcenter import cancelled.');
        return;
      }
      const tcColumns = new Set<string>(['Schematic PN', 'Official PN (Teamcenter)']);
      for (const row of result.rows) {
        for (const key of Object.keys(row.extras)) {
          if (key.startsWith('TC ')) tcColumns.add(key);
        }
      }
      for (const col of externalColumns) tcColumns.add(col);
      const deepRows = JSON.parse(JSON.stringify(bomRows)) as BomRow[];
      setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
      setTcResult(result);
      onMergeResult(result.rows, [...tcColumns], `Teamcenter: ${file.name}`);
      onToast(`Teamcenter BOM applied: ${result.matched} matched, ${result.pnChanged} PN changed, ${result.missing} missing, ${result.extra} extra, ${result.qtyMismatch} qty mismatch.`);
    } catch (err) {
      onToast(`Teamcenter BOM import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handlePullActiveBom = async () => {
    const active = loadActiveProjectBom();
    if (!active) {
      onToast('No Active Project BOM found in localStorage (send one from DLA Finder or ECAD Studio first).');
      return;
    }
    const { mergeExternalBomTable, parseDelimitedText } = await import('./bomExtractor');
    const table = parseDelimitedText(active.text);
    const result = mergeExternalBomTable(bomRows, table);
    if (result.matchedCount === 0) {
      onToast(`Active BOM pull rejected: ${active.fileName} matched 0 of ${bomRows.length} components.`);
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm(
      `Active BOM preview (${active.fileName}):\n• Matched: ${result.matchedCount}/${bomRows.length}\n• Columns: ${result.extraColumns.length}\n\nApply merge?`,
    )) {
      onToast('Active BOM pull cancelled.');
      return;
    }
    const deepRows = JSON.parse(JSON.stringify(bomRows)) as BomRow[];
    setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
    onMergeResult(result.rows, result.extraColumns, `${active.fileName} (${active.source})`);
    onToast(`Pulled Active BOM: matched ${result.matchedCount}/${bomRows.length} components.`);
  };

  const handlePushActiveBom = () => {
    const ok = saveActiveProjectBom(bomRows, externalColumns, `${boardName || 'pcb-board'}-bom.csv`);
    onToast(ok ? `Saved ${bomRows.length} components to Active Project BOM.` : 'Failed to save Active Project BOM.');
  };

  if (!bomRows.length) {
    return (
      <div className="p-4 text-xs text-slate-400">
        No components found on this board (or load an IPC-2581 file to cross-probe the BOM).
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 p-2.5 text-xs">
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
          <input
            id="bomSearchInput"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter RefDes, part, pkg, MPN..."
            className="w-full rounded border border-slate-700 bg-slate-800 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by board side"
          value={sideFilter}
          onChange={(e) => setSideFilter(e.target.value as 'ALL' | 'TOP' | 'BOTTOM')}
          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
        >
          <option value="ALL">All</option>
          <option value="TOP">Top</option>
          <option value="BOTTOM">Bot</option>
        </select>
        {lastBomUndo && (
          <button
            type="button"
            className="rounded border border-amber-600/60 bg-amber-950/60 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-900/60"
            onClick={() => {
              onMergeResult(lastBomUndo.rows, lastBomUndo.extraColumns, lastBomUndo.fileName);
              setTcResult(null);
              setLastBomUndo(null);
              onToast('Undid last BOM import.');
            }}
          >
            Undo Import
          </button>
        )}
      </div>

      <input
        ref={uploadRef}
        id="bomMergeFileInput"
        type="file"
        accept=".csv,.tsv,.txt,.xlsx"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleExternalFile(file);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center gap-1">
        <button
          id="bomMergeUploadBtn"
          type="button"
          onClick={() => uploadRef.current?.click()}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
          title="Upload external CSV/TSV/XLSX BOM to merge MPN, manufacturer, cost, lifecycle columns"
        >
          <Upload className="h-3 w-3" /> Merge CSV/XLSX
        </button>
        <button type="button" onClick={() => tcRef.current?.click()}
          className="inline-flex items-center gap-1 rounded border border-emerald-600/50 bg-emerald-950/40 px-2 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-900/50"
          title="Import official Teamcenter BOM (CSV/TSV/XLSX): official PNs replace schematic placeholders, deltas shown">
          <Upload className="h-3 w-3" /> Teamcenter BOM
        </button>
        <input ref={tcRef} type="file" accept=".csv,.tsv,.txt,.xlsx" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleTeamcenterFile(f); e.target.value = ''; }} />
        <button
          id="bomPullActiveBtn"
          type="button"
          onClick={handlePullActiveBom}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
          title="Merge from shared Active Project BOM (dla-milspec-active-bom-v1)"
        >
          Pull Active
        </button>
        <button
          id="bomSendToFinderBtn"
          type="button"
          onClick={handlePushActiveBom}
          className="inline-flex items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/40 px-2 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-900/50"
          title="Save this board's BOM to Active Project BOM for DLA Finder & ECAD Studio"
        >
          <Send className="h-3 w-3" /> Send BOM
        </button>
        <button
          id="bomExportCsvBtn"
          type="button"
          onClick={() => { const sha = useViewerStore.getState().boardSha256 || null; void import('./bomExport').then(({ exportBomCsv }) => exportBomCsv(filteredRows, externalColumns, boardName, sha, depop?.effectiveRemovedIds ?? depop?.removedIds, depop?.jumperCount ?? 0, depop?.scenarioName)); }}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          <Download className="h-3 w-3" /> CSV
        </button>
        <button
          id="bomExportExcelBtn"
          type="button"
          onClick={() => { const sha = useViewerStore.getState().boardSha256 || null; void import('./bomExport').then(({ exportBomExcel }) => exportBomExcel(filteredRows, externalColumns, boardName, sha, depop?.effectiveRemovedIds ?? depop?.removedIds, depop?.jumperCount ?? 0, depop?.scenarioName)); }}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          <FileSpreadsheet className="h-3 w-3" /> Excel
        </button>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>
          Showing {filteredRows.length} of {bomRows.length} parts
        </span>
        {externalFileName && (
          <span className="truncate max-w-[160px] text-emerald-400" title={externalFileName}>
            Merged: {externalFileName}
          </span>
        )}
      </div>

      {depop && (
        <div className="flex flex-wrap items-center gap-1" data-testid="virtual-depop-bar">
          <button
            type="button"
            aria-pressed={removedOnly}
            onClick={() => setRemovedOnly((v) => !v)}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${removedOnly ? 'border-rose-500 bg-rose-950/70 text-rose-200' : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'}`}
            title="Show only virtually removed (what-if) parts"
          >
            Removed ({depop.effectiveRemovedCount ?? depop.removedCount})
          </button>
          {(() => {
            const dnp = bomRows.filter((r) => !isPopulatedValue(r.populate) && !(depop.effectiveRemovedIds ?? depop.removedIds).has(r.id));
            return dnp.length > 0 ? (
              <button
                type="button"
                className="rounded border border-rose-700/60 bg-rose-950/40 px-2 py-0.5 text-[11px] text-rose-200 hover:bg-rose-900/50"
                title="Virtually remove every DNP/unpopulated part (what-if; copper stays)"
                onClick={() => {
                  depop.removeMany(dnp.map((r) => r.id));
                  onToast(
                    `WHAT-IF: virtually removed ${dnp.length} DNP part(s); bare pads remain.`,
                    { action: { label: 'Undo', onClick: () => depop.undo() } },
                  );
                }}
              >
                Hide all DNP ({dnp.length})
              </button>
            ) : null;
          })()}
          <button
            type="button"
            disabled={!depop.canUndo}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700 disabled:opacity-40"
            onClick={() => depop.undo()}
          >
            Undo
          </button>
          <button
            type="button"
            disabled={depop.removedCount === 0}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700 disabled:opacity-40"
            onClick={() => { depop.restoreAll(); onToast(depop.reworkDnpSyncOn ? 'Restored all manual removals — Rework DNP parts stay removed while sync is on.' : 'Restored all virtually removed parts.'); }}
          >
            Restore all
          </button>
          {(depop.effectiveRemovedCount ?? depop.removedCount) > 0 && (
            <span className="font-medium text-rose-300">
              WHAT-IF: {depop.effectiveRemovedCount ?? depop.removedCount} removed
              {depop.reworkDnpSyncOn ? ' (incl. Rework DNP sync)' : ''}
            </span>
          )}
          <WhatIfScenarioControls
            activeName={depop.scenarioName}
            activeNote={depop.scenarioNote}
            onSave={depop.onSaveScenario}
            onLoadFile={depop.onLoadScenarioFile}
            onRequestLoad={depop.onRequestLoadScenario}
          />
        </div>
      )}

      {tcResult && (
        <details open className="rounded border border-emerald-700/40 bg-emerald-950/20 p-2 text-[11px]">
          <summary className="cursor-pointer font-semibold text-emerald-300">
            Teamcenter delta analysis: {tcResult.matched} matched · {tcResult.pnChanged} PN changed · {tcResult.missing} missing in TC · {tcResult.extra} extra in TC · {tcResult.qtyMismatch} qty mismatch
          </summary>
          <div className="mt-1 max-h-40 overflow-y-auto font-mono">
            {tcResult.deltas.slice(0, 200).map((d, i) => (
              <div key={i}>{d.refDes}: {d.kind} {d.schematicPn && `${d.schematicPn} → `}{d.officialPn} — {d.detail}</div>
            ))}
            {tcResult.deltas.length > 200 && <div>…and {tcResult.deltas.length - 200} more</div>}
            {tcResult.deltas.length === 0 && <div>No deltas — schematic and Teamcenter agree.</div>}
          </div>
        </details>
      )}
      <div className="min-h-0 flex-1 overflow-auto rounded border border-slate-800 bg-slate-900/80">
        <table id="bomCrossProbeTable" className="w-full border-collapse text-left text-[11px]">
          <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 shadow-sm">
            <tr>
              <th className="cursor-pointer whitespace-nowrap px-2 py-1.5 hover:text-slate-100" onClick={() => handleSort('refDes')}>
                RefDes{renderSortIcon('refDes')}
              </th>
              <th className="cursor-pointer whitespace-nowrap px-2 py-1.5 hover:text-slate-100" onClick={() => handleSort('partNumber')}>
                Part{renderSortIcon('partNumber')}
              </th>
              <th className="cursor-pointer whitespace-nowrap px-2 py-1.5 hover:text-slate-100" onClick={() => handleSort('packageName')}>
                Package{renderSortIcon('packageName')}
              </th>
              <th className="cursor-pointer whitespace-nowrap px-2 py-1.5 hover:text-slate-100" onClick={() => handleSort('side')}>
                Side{renderSortIcon('side')}
              </th>
              <th className="cursor-pointer whitespace-nowrap px-2 py-1.5 text-right hover:text-slate-100" onClick={() => handleSort('pinCount')}>
                Pins{renderSortIcon('pinCount')}
              </th>
              {depop && <th className="whitespace-nowrap px-2 py-1.5">What-If</th>}
              {externalColumns.slice(0, 8).map((col) => (
                <th
                  key={col}
                  className="cursor-pointer whitespace-nowrap px-2 py-1.5 hover:text-slate-100"
                  onClick={() => handleSort(col)}
                >
                  {col}
                  {renderSortIcon(col)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredRows.map((row) => {
              const active = selectedComponentId === row.id;
              // Effective (manual ∪ synced rework DNP) drives the
              // strike-through; the toggle acts on manual only.
              const removed = Boolean(
                (depop?.effectiveRemovedIds ?? depop?.removedIds)?.has(row.id),
              );
              const manualRemoved = Boolean(depop?.removedIds.has(row.id));
              const inRework = Boolean(depop?.reworkDnpIds?.has(row.id));
              return (
                <tr
                  key={row.id}
                  ref={(el) => {
                    rowRefs.current[row.id] = el;
                  }}
                  data-component-id={row.id}
                  onClick={() => onSelectComponent(row.id)}
                  className={`cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-950/60 text-cyan-200'
                      : 'text-slate-200 hover:bg-slate-800/60'
                  } ${removed ? 'opacity-60 line-through decoration-rose-400' : ''}`}
                >
                  <td className="whitespace-nowrap px-2 py-1 font-mono font-semibold">
                    {row.refDes}
                    {row.matchedExternal && (
                      <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" title="Matched external BOM" />
                    )}
                  </td>
                  <td className="max-w-[140px] truncate px-2 py-1 font-mono" title={row.partNumber}>
                    {row.partNumber || '—'}
                  </td>
                  <td className="max-w-[140px] truncate px-2 py-1" title={row.packageName}>
                    {row.packageName || '—'}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-slate-400">{row.side || '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-slate-300">
                    {row.pinCount}
                  </td>
                  {depop && (
                    <td className="whitespace-nowrap px-2 py-1 no-underline">
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-pressed={manualRemoved}
                          title={manualRemoved
                            ? `Restore ${row.refDes} (manual what-if${depop.reworkDnpSyncOn && inRework ? '; stays removed via Rework DNP sync' : ''})`
                            : `Virtually remove ${row.refDes} (what-if; pads/copper stay)`}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium no-underline ${manualRemoved ? 'border-rose-500 bg-rose-950/70 text-rose-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            depop.toggle(row.id);
                            if (manualRemoved) {
                              onToast(depop.reworkDnpSyncOn && inRework
                                ? `${row.refDes} manual removal restored — still removed via Rework DNP sync.`
                                : `${row.refDes} restored.`);
                            } else if (depop.onRemovalToast) {
                              depop.onRemovalToast(
                                `${row.refDes} virtually removed (what-if); bare pads remain visible.`,
                                row.id,
                              );
                            } else {
                              onToast(`${row.refDes} virtually removed (what-if); bare pads remain visible.`);
                            }
                          }}
                        >
                          {manualRemoved ? 'Restore' : 'Remove'}
                        </button>
                        {manualRemoved && depop.onPromoteToRework && (
                          <button
                            type="button"
                            data-testid="bom-promote-rework-btn"
                            title={`Promote ${row.refDes} to a Rework DNP (remove-component) mod; manual removal is kept`}
                            className="rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 no-underline hover:bg-amber-900/60"
                            onClick={(e) => {
                              e.stopPropagation();
                              depop.onPromoteToRework?.(row.id);
                            }}
                          >
                            Rework DNP
                          </button>
                        )}
                        {inRework && (
                          <span
                            data-testid="bom-in-rework-badge"
                            className="rounded-full border border-amber-600/60 bg-amber-950/60 px-1 py-px text-[9px] font-medium text-amber-200 no-underline"
                            title="An active remove-component mod in Rework covers this part"
                          >
                            also in Rework
                          </span>
                        )}
                      </span>
                    </td>
                  )}
                  {externalColumns.slice(0, 8).map((col) => (
                    <td key={col} className="max-w-[120px] truncate px-2 py-1 text-emerald-300/90" title={row.extras[col] ?? ''}>
                      {row.extras[col] || '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
