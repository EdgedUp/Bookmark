import { useEffect, useMemo, useRef, useState } from 'react';
import { requestConfirm } from '../../utils/dialogService';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Download,
  EyeOff,
  FileSpreadsheet,
  RotateCcw,
  Search,
  Send,
  Upload,
} from 'lucide-react';
import { naturalCompare } from '../../core/boardData';
import type { BomRow } from '../../core/pluginTypes';
import { loadActiveProjectBom, saveActiveProjectBom } from '../../utils/activeBomHandoff';
import { compareTeamcenterBom, type TeamcenterCompare } from './teamcenterBom';
import { useViewerStore } from '../../state/viewerStore';
import {
  formatBomDisplayPackage,
  formatBomDisplayPart,
  isPopulatedValue,
} from './bomUtils';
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

function cloneBomRows(rows: readonly BomRow[]): BomRow[] {
  return rows.map((r) => ({
    ...r,
    nets: [...r.nets],
    attributes: { ...r.attributes },
    extras: { ...r.extras },
  }));
}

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
  const [toolbarMenu, setToolbarMenu] = useState<'import' | 'export' | null>(null);
  const toolbarMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolbarMenu) return;
    const onDown = (e: MouseEvent) => {
      if (toolbarMenuRef.current && !toolbarMenuRef.current.contains(e.target as Node)) {
        setToolbarMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setToolbarMenu(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [toolbarMenu]);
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
    const boardShaAtStart = useViewerStore.getState().boardSha256;
    const boardChanged = () => useViewerStore.getState().boardSha256 !== boardShaAtStart;
    try {
      const { mergeExternalBomTable, parseExternalBomFile } = await import('./bomExtractor');
      const table = await parseExternalBomFile(file);
      const boardOnlyRows = bomRows.filter((r) => r.extras._source !== 'user-accessory');
      const result = mergeExternalBomTable(boardOnlyRows, table);
      if (result.matchedCount === 0) {
        onToast(`BOM import rejected: ${file.name} matched 0 of ${boardOnlyRows.length} components.`);
        return;
      }
      const ok = await requestConfirm({
        title: 'Apply external BOM merge',
        message: `External BOM preview (${file.name}):\n• Matched: ${result.matchedCount}/${boardOnlyRows.length}\n• New columns: ${result.extraColumns.length}\n\nApply merge?`,
        confirmLabel: 'Apply merge',
      });
      if (!ok) {
        onToast('BOM import cancelled.');
        return;
      }
      if (boardChanged()) { onToast('Board changed while confirming — BOM import cancelled.'); return; }
      const deepRows = cloneBomRows(boardOnlyRows);
      setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
      onMergeResult(result.rows, result.extraColumns, file.name);
      onToast(
        `Merged ${result.matchedCount}/${boardOnlyRows.length} components from ${file.name} (${result.extraColumns.length} columns).`,
      );
    } catch (err) {
      onToast(`Failed to parse BOM: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleTeamcenterFile = async (file: File) => {
    const boardShaAtStart = useViewerStore.getState().boardSha256;
    const boardChanged = () => useViewerStore.getState().boardSha256 !== boardShaAtStart;
    try {
      const { parseExternalBomFile } = await import('./bomExtractor');
      const table = await parseExternalBomFile(file);
      const boardOnlyRows = bomRows.filter((r) => r.extras._source !== 'user-accessory');
      const result = compareTeamcenterBom(boardOnlyRows, table);
      if (result.matched === 0 && result.pnChanged === 0) {
        onToast(`Teamcenter import rejected: ${file.name} matched 0 of ${boardOnlyRows.length} board components (existing BOM unchanged).`);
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
      if (!(await requestConfirm({ title: 'Apply Teamcenter BOM', message: previewMsg, confirmLabel: 'Apply comparison' }))) {
        onToast('Teamcenter import cancelled.');
        return;
      }
      if (boardChanged()) { onToast('Board changed while confirming — Teamcenter import cancelled.'); return; }
      const tcColumns = new Set<string>(['Schematic PN', 'Official PN (Teamcenter)']);
      for (const row of result.rows) {
        for (const key of Object.keys(row.extras)) {
          if (key.startsWith('TC ')) tcColumns.add(key);
        }
      }
      for (const col of externalColumns) tcColumns.add(col);
      const deepRows = cloneBomRows(boardOnlyRows);
      setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
      setTcResult(result);
      onMergeResult(result.rows, [...tcColumns], `Teamcenter: ${file.name}`);
      onToast(`Teamcenter BOM applied: ${result.matched} matched, ${result.pnChanged} PN changed, ${result.missing} missing, ${result.extra} extra, ${result.qtyMismatch} qty mismatch.`);
    } catch (err) {
      onToast(`Teamcenter BOM import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handlePullActiveBom = async () => {
    const boardShaAtStart = useViewerStore.getState().boardSha256;
    const boardChanged = () => useViewerStore.getState().boardSha256 !== boardShaAtStart;
    const active = loadActiveProjectBom();
    if (!active) {
      onToast('No Active Project BOM found in browser storage (send one from DLA Finder or ECAD Studio first).');
      return;
    }
    const { mergeExternalBomTable, parseDelimitedText } = await import('./bomExtractor');
    const table = parseDelimitedText(active.text);
    const boardOnlyRows = bomRows.filter((r) => r.extras._source !== 'user-accessory');
    const result = mergeExternalBomTable(boardOnlyRows, table);
    if (result.matchedCount === 0) {
      onToast(`Active BOM pull rejected: ${active.fileName} matched 0 of ${boardOnlyRows.length} components.`);
      return;
    }
    const ok = await requestConfirm({
      title: 'Pull Active Project BOM',
      message: `Active BOM preview (${active.fileName}):\n• Matched: ${result.matchedCount}/${boardOnlyRows.length}\n• Columns: ${result.extraColumns.length}\n\nApply merge?`,
      confirmLabel: 'Apply merge',
    });
    if (!ok) {
      onToast('Active BOM pull cancelled.');
      return;
    }
    if (boardChanged()) { onToast('Board changed while confirming — Active BOM pull cancelled.'); return; }
    const deepRows = cloneBomRows(boardOnlyRows);
    setLastBomUndo({ rows: deepRows, extraColumns: [...externalColumns], fileName: externalFileName });
    onMergeResult(result.rows, result.extraColumns, `${active.fileName} (${active.source})`);
    onToast(`Pulled Active BOM: matched ${result.matchedCount}/${boardOnlyRows.length} components.`);
  };

  const handlePushActiveBom = () => {
    const ok = saveActiveProjectBom(bomRows, externalColumns, `${boardName || 'pcb-board'}-bom.csv`);
    onToast(ok ? `Saved ${bomRows.length} components to Active Project BOM.` : 'Failed to save Active Project BOM.');
  };

  if (!bomRows.length) {
    return (
      <div className="p-4 text-[12px] text-slate-400">
        No components found on this board (or load an IPC-2581 file to cross-probe the BOM).
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 p-2.5 text-[12px]">
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
          <input
            id="bomSearchInput"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter RefDes, part, pkg, MPN..."
            className="min-h-[28px] w-full rounded border border-slate-700 bg-slate-800 py-1 pl-7 pr-2 text-[13px] text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          />
        </div>
        <select
          aria-label="Filter by board side"
          value={sideFilter}
          onChange={(e) => setSideFilter(e.target.value as 'ALL' | 'TOP' | 'BOTTOM')}
          className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[12px] text-slate-100 focus:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <option value="ALL">All</option>
          <option value="TOP">Top</option>
          <option value="BOTTOM">Bot</option>
        </select>
        {lastBomUndo && (
          <button
            type="button"
            className="min-h-[28px] rounded border border-amber-600/60 bg-amber-950/60 px-2 py-1 text-[12px] font-medium text-amber-200 hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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

      <div ref={toolbarMenuRef} className="relative flex flex-wrap items-center gap-1">
        <input ref={tcRef} type="file" accept=".csv,.tsv,.txt,.xlsx" className="hidden"
          aria-label="Import Teamcenter BOM file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleTeamcenterFile(f); e.target.value = ''; }} />
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={toolbarMenu === 'import'}
          data-testid="bom-import-sync-menu-btn"
          onClick={() => setToolbarMenu((m) => (m === 'import' ? null : 'import'))}
          className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[12px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          title="Import or sync BOM data from a file or the shared Active Project BOM"
        >
          <Upload className="h-3.5 w-3.5" /> Import / Sync
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </button>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={toolbarMenu === 'export'}
          data-testid="bom-export-menu-btn"
          onClick={() => setToolbarMenu((m) => (m === 'export' ? null : 'export'))}
          className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[12px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          title="Export the filtered BOM (raw part/package values; What-If banner when removals or jumpers are active)"
        >
          <Download className="h-3.5 w-3.5" /> Export
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        </button>
        {toolbarMenu === 'import' && (
          <div role="menu" aria-label="Import and sync BOM"
            className="absolute left-0 top-full z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 shadow-2xl">
            <button
              id="bomMergeUploadBtn"
              type="button"
              role="menuitem"
              onClick={() => { setToolbarMenu(null); uploadRef.current?.click(); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Upload external CSV/TSV/XLSX BOM to merge MPN, manufacturer, cost, lifecycle columns"
            >
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-100">
                <Upload className="h-3.5 w-3.5" /> Merge CSV/XLSX
              </span>
              <span className="pl-5 text-[11px] text-slate-400">Merge MPN / cost / lifecycle columns by RefDes</span>
            </button>
            <button type="button" role="menuitem"
              onClick={() => { setToolbarMenu(null); tcRef.current?.click(); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Import official Teamcenter BOM (CSV/TSV/XLSX): official PNs replace schematic placeholders, deltas shown">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-300">
                <Upload className="h-3.5 w-3.5" /> Teamcenter BOM
              </span>
              <span className="pl-5 text-[11px] text-slate-400">Official PNs + delta analysis vs schematic</span>
            </button>
            <button
              id="bomPullActiveBtn"
              type="button"
              role="menuitem"
              onClick={() => { setToolbarMenu(null); void handlePullActiveBom(); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Merge from shared Active Project BOM (dla-milspec-active-bom-v1)"
            >
              <span className="text-[12px] font-medium text-slate-100">Pull Active</span>
              <span className="text-[11px] text-slate-400">Merge the shared Active Project BOM</span>
            </button>
            <button
              id="bomSendToFinderBtn"
              type="button"
              role="menuitem"
              onClick={() => { setToolbarMenu(null); handlePushActiveBom(); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Save this board's BOM to Active Project BOM for DLA Finder & ECAD Studio"
            >
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-cyan-300">
                <Send className="h-3.5 w-3.5" /> Send BOM
              </span>
              <span className="pl-5 text-[11px] text-slate-400">Publish to Active Project BOM for Finder / ECAD</span>
            </button>
          </div>
        )}
        {toolbarMenu === 'export' && (
          <div role="menu" aria-label="Export BOM"
            className="absolute left-0 top-full z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 shadow-2xl">
            <button
              id="bomExportCsvBtn"
              type="button"
              role="menuitem"
              onClick={() => { setToolbarMenu(null); const sha = useViewerStore.getState().boardSha256 || null; void import('./bomExport').then(({ exportBomCsv }) => exportBomCsv(filteredRows, externalColumns, boardName, sha, depop?.effectiveRemovedIds ?? depop?.removedIds, depop?.jumperCount ?? 0, depop?.scenarioName)); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Export filtered BOM as CSV with raw part/package values"
            >
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-100">
                <Download className="h-3.5 w-3.5" /> CSV
              </span>
              <span className="pl-5 text-[11px] text-slate-400">Filtered rows, raw values, What-If banner if active</span>
            </button>
            <button
              id="bomExportExcelBtn"
              type="button"
              role="menuitem"
              onClick={() => { setToolbarMenu(null); const sha = useViewerStore.getState().boardSha256 || null; void import('./bomExport').then(({ exportBomExcel }) => exportBomExcel(filteredRows, externalColumns, boardName, sha, depop?.effectiveRemovedIds ?? depop?.removedIds, depop?.jumperCount ?? 0, depop?.scenarioName)); }}
              className="flex min-h-[28px] w-full flex-col items-start px-3 py-1.5 text-left hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              title="Export filtered BOM as Excel (.xls) with raw part/package values"
            >
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-100">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </span>
              <span className="pl-5 text-[11px] text-slate-400">Filtered rows, raw values, What-If banner if active</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-[12px] text-slate-400">
        <span data-testid="bom-count-summary">
          {(() => {
            const accCount = bomRows.filter((r) => r.extras._source === 'user-accessory').length;
            if (accCount === 0) return `Showing ${filteredRows.length} of ${bomRows.length} parts`;
            return `Showing ${filteredRows.length} of ${bomRows.length} (${bomRows.length - accCount} PCB + ${accCount} accessory)`;
          })()}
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
            className={`min-h-[28px] rounded-full border px-2 py-0.5 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${removedOnly ? 'border-rose-500 bg-rose-950/70 text-rose-200' : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'}`}
            title="Show only virtually removed (what-if) parts"
          >
            Removed ({depop.effectiveRemovedCount ?? depop.removedCount})
          </button>
          <button
            type="button"
            disabled={!depop.canUndo}
            data-testid="bom-whatif-undo-btn"
            aria-label="Undo virtual removal change"
            title="Undo the last virtual removal change (Ctrl+Z)"
            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[12px] hover:bg-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            onClick={() => depop.undo()}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Undo
          </button>
          {(() => {
            const dnp = bomRows.filter((r) => r.extras._source !== 'user-accessory' && !isPopulatedValue(r.populate) && !(depop.effectiveRemovedIds ?? depop.removedIds).has(r.id));
            return dnp.length > 0 ? (
              <button
                type="button"
                className="min-h-[28px] rounded border border-rose-700/60 bg-rose-950/40 px-2 py-0.5 text-[12px] text-rose-200 hover:bg-rose-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title="DNP = Do Not Populate. Virtually remove every DNP/unpopulated part (what-if; copper stays)"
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
            disabled={depop.removedCount === 0}
            className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[12px] hover:bg-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
          <details
            className="w-full rounded border border-slate-800 bg-slate-900/60 px-2 py-1"
            data-testid="whatif-scenarios-accordion"
          >
            <summary className="min-h-[28px] cursor-pointer py-1 text-[12px] font-medium text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
              What-If Scenarios
              {depop.scenarioName ? (
                <span className="ml-1.5 font-normal text-rose-200">
                  · {depop.scenarioName}
                </span>
              ) : null}
            </summary>
            <WhatIfScenarioControls
              activeName={depop.scenarioName}
              activeNote={depop.scenarioNote}
              onSave={depop.onSaveScenario}
              onLoadFile={depop.onLoadScenarioFile}
              onRequestLoad={depop.onRequestLoadScenario}
            />
          </details>
        </div>
      )}

      {tcResult && (
        <details open className="rounded border border-emerald-700/40 bg-emerald-950/20 p-2 text-[12px]">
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
        <table id="bomCrossProbeTable" className="w-full border-collapse text-left text-[12px]">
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
                    {row.extras._source === 'user-accessory' && (
                      <span
                        data-testid="bom-accessory-badge"
                        className="pcb-badge-info ml-1.5 rounded-full px-1.5 py-px align-middle font-sans text-[11px] font-semibold no-underline"
                        title="User-added 3D accessory model (non-electrical; source XML untouched)"
                      >
                        Accessory
                      </span>
                    )}
                    {!isPopulatedValue(row.populate) && (
                      <span
                        data-testid="bom-dnp-badge"
                        className="ml-1.5 rounded-full border border-amber-600/70 bg-amber-950/60 px-1.5 py-px align-middle font-sans text-[11px] font-semibold text-amber-200 no-underline"
                        title={`DNP = Do Not Populate (populate: ${row.populate || 'DNP'})`}
                      >
                        DNP
                      </span>
                    )}
                    {row.matchedExternal && (
                      <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" title="Matched external BOM" />
                    )}
                  </td>
                  {/* Display-only shortening; raw values stay in
                      row.partNumber/packageName for search, sort,
                      export and Teamcenter, and in the tooltip. */}
                  <td className="max-w-[140px] truncate px-2 py-1 font-mono" title={row.partNumber}>
                    {formatBomDisplayPart(row.partNumber) || '—'}
                  </td>
                  <td className="max-w-[140px] truncate px-2 py-1" title={row.packageName}>
                    {formatBomDisplayPackage(row.packageName) || '—'}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-slate-400">{row.side || '—'}</td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-slate-300">
                    {row.pinCount}
                  </td>
                  {depop && (
                    <td className="whitespace-nowrap px-2 py-1 no-underline">
                      {row.extras._source === 'user-accessory' ? (
                        <span className="text-[11px] pcb-text-muted" title="Manage visibility or remove in Explore → 3D Models">—</span>
                      ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          data-testid="bom-whatif-toggle"
                          aria-pressed={manualRemoved}
                          aria-label={manualRemoved
                            ? `Restore ${row.refDes}`
                            : `Virtually remove ${row.refDes} (what-if)`}
                          title={manualRemoved
                            ? `Restore ${row.refDes} (manual what-if${depop.reworkDnpSyncOn && inRework ? '; stays removed via Rework DNP sync' : ''})`
                            : `Virtually remove ${row.refDes} (what-if; pads/copper stay)`}
                          className={`inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded border p-1 no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${manualRemoved ? 'border-rose-500 bg-rose-950/70 text-rose-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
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
                          {manualRemoved
                            ? <RotateCcw className="h-3.5 w-3.5" />
                            : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        {manualRemoved && depop.onPromoteToRework && (
                          <button
                            type="button"
                            data-testid="bom-promote-rework-btn"
                            title={`Promote ${row.refDes} to a Rework DNP (remove-component) mod; manual removal is kept`}
                            className="min-h-[28px] rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[11px] font-medium text-amber-200 no-underline hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
                            className="rounded-full border border-amber-600/60 bg-amber-950/60 px-1.5 py-px text-[11px] font-medium text-amber-200 no-underline"
                            title="An active remove-component mod in Rework covers this part"
                          >
                            also in Rework
                          </span>
                        )}
                      </span>
                      )}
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
