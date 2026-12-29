import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  FileSpreadsheet,
  GitCompare,
  Layers,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCrossProbeStore } from '../store/useCrossProbeStore';
import type { BomPartRollupStatus, EcoChange, EcoStatus } from '../types/ecad';
import { buildBomDiffCsv, buildBomDiffMarkdown } from '../utils/bomDiff';
import {
  downloadTextFile,
  exportResultMessage,
  getActiveExportContext,
} from '../utils/exportGateway';

type CompareTab = 'refdes' | 'partNumber' | 'category';
type RefFilter = 'all-deltas' | 'added' | 'removed' | 'pn-changed' | 'other' | 'unchanged';

const ECO_STATUS_BADGE: Record<EcoStatus, { label: string; cls: string }> = {
  added: { label: '+ADDED', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  removed: { label: '-REMOVED', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  'pn-changed': { label: 'Δ P/N', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  'dnp-changed': { label: 'Δ DNP', cls: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40' },
  'mfr-changed': { label: 'Δ MFR', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  'find-changed': { label: 'Δ FIND', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  'desc-changed': { label: 'Δ DESC', cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' },
  unchanged: { label: 'UNCHANGED', cls: 'bg-slate-800 text-slate-400 border-slate-700' },
};

const ROLLUP_BADGE: Record<BomPartRollupStatus, { label: string; cls: string }> = {
  added: { label: 'NEW P/N', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  removed: { label: 'REMOVED P/N', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
  'qty-increased': { label: 'QTY +', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  'qty-decreased': { label: 'QTY -', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  'refs-moved': { label: 'REFS MOVED', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
  unchanged: { label: 'UNCHANGED', cls: 'bg-slate-800 text-slate-400 border-slate-700' },
};

export const BomCompareModal: React.FC = () => {
  const open = useCrossProbeStore((s) => s.bomCompareModalOpen);
  const setOpen = useCrossProbeStore((s) => s.setBomCompareModalOpen);

  const bomFileName = useCrossProbeStore((s) => s.bomFileName);
  const bomRows = useCrossProbeStore((s) => s.bomRows);
  const baselineBomFileName = useCrossProbeStore((s) => s.baselineBomFileName);
  const baselineBomRows = useCrossProbeStore((s) => s.baselineBomRows);
  const compareRevisedBomFileName = useCrossProbeStore((s) => s.compareRevisedBomFileName);
  const compareRevisedBomRows = useCrossProbeStore((s) => s.compareRevisedBomRows);
  const ecoDiff = useCrossProbeStore((s) => s.ecoDiff);
  const ecoOverlayEnabled = useCrossProbeStore((s) => s.ecoOverlayEnabled);

  const schematicIndex = useCrossProbeStore((s) => s.schematicIndex);
  const pbaIndex = useCrossProbeStore((s) => s.pbaIndex);

  const loadBaselineBomFile = useCrossProbeStore((s) => s.loadBaselineBomFile);
  const loadRevisedBomFile = useCrossProbeStore((s) => s.loadRevisedBomFile);
  const useActiveBomAsRevised = useCrossProbeStore((s) => s.useActiveBomAsRevised);
  const swapCompareBoms = useCrossProbeStore((s) => s.swapCompareBoms);
  const loadDemoEcoDiff = useCrossProbeStore((s) => s.loadDemoEcoDiff);
  const clearEcoDiff = useCrossProbeStore((s) => s.clearEcoDiff);
  const setEcoOverlayEnabled = useCrossProbeStore((s) => s.setEcoOverlayEnabled);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);

  const [tab, setTab] = useState<CompareTab>('refdes');
  const [refFilter, setRefFilter] = useState<RefFilter>('all-deltas');
  const [searchQuery, setSearchQuery] = useState('');
  const [hideUnchangedRollups, setHideUnchangedRollups] = useState(true);

  const revAInputRef = useRef<HTMLInputElement>(null);
  const revBInputRef = useRef<HTMLInputElement>(null);

  const effectiveRevisedName = compareRevisedBomFileName ?? bomFileName ?? 'No Revised BOM';
  const effectiveRevisedRows = compareRevisedBomFileName ? compareRevisedBomRows : bomRows;
  const baselineRefCount = useMemo(
    () => baselineBomRows.reduce((acc, r) => acc + r.refDesList.length, 0),
    [baselineBomRows]
  );
  const revisedRefCount = useMemo(
    () => effectiveRevisedRows.reduce((acc, r) => acc + r.refDesList.length, 0),
    [effectiveRevisedRows]
  );

  const otherChangesCount = ecoDiff
    ? ecoDiff.mfrChangedCount + ecoDiff.descChangedCount + ecoDiff.findChangedCount + ecoDiff.dnpChangedCount
    : 0;

  const filteredRefChanges = useMemo(() => {
    if (!ecoDiff) return [];
    let list: EcoChange[];
    if (refFilter === 'unchanged') {
      list = ecoDiff.unchangedItems;
    } else if (refFilter === 'all-deltas') {
      list = ecoDiff.changes;
    } else if (refFilter === 'other') {
      list = ecoDiff.changes.filter((c) =>
        ['mfr-changed', 'desc-changed', 'find-changed', 'dnp-changed'].includes(c.status)
      );
    } else {
      list = ecoDiff.changes.filter((c) => c.status === refFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const hay = `${c.refDes} ${c.status} ${c.oldPn || ''} ${c.newPn || ''} ${c.oldMfr || ''} ${c.newMfr || ''} ${c.oldDesc || ''} ${c.newDesc || ''} ${c.oldFind || ''} ${c.newFind || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [ecoDiff, refFilter, searchQuery]);

  const visibleRollups = useMemo(() => {
    if (!ecoDiff) return [];
    const base = hideUnchangedRollups
      ? ecoDiff.partRollups.filter((r) => r.status !== 'unchanged')
      : ecoDiff.partRollups;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) =>
      `${r.partNumber} ${r.description} ${r.manufacturer} ${r.addedRefs.join(' ')} ${r.removedRefs.join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [ecoDiff, hideUnchangedRollups, searchQuery]);

  if (!open) return null;

  const jumpToRefDes = (rd: string) => {
    selectRefDes(rd);
    setOpen(false);
  };

  const downloadText = (filename: string, mime: string, content: string) => {
    const res = downloadTextFile(content, filename, mime, {
      sourceFingerprint: getActiveExportContext().projectIdentity.sourceFingerprint,
    });
    useCrossProbeStore.getState().setExportNotice({
      tone: res.ok ? 'info' : 'error',
      message: exportResultMessage(res, `Exported ${res.ok ? res.fileName : filename}`),
    });
  };

  const getPages = (rd: string) => {
    const sch = Array.from(new Set((schematicIndex?.byParentRefDes[rd] || []).map((m) => m.page))).sort(
      (a, b) => a - b
    );
    const pba = Array.from(new Set((pbaIndex?.byParentRefDes[rd] || []).map((m) => m.page))).sort(
      (a, b) => a - b
    );
    return { sch, pba };
  };

  const categoryGroups: Array<{ title: string; items: EcoChange[]; cls: string }> = ecoDiff
    ? [
        {
          title: `Added Circuit References (+${ecoDiff.addedCount})`,
          items: ecoDiff.changes.filter((c) => c.status === 'added'),
          cls: 'border-emerald-500/30 bg-emerald-500/5',
        },
        {
          title: `Removed Circuit References (-${ecoDiff.removedCount})`,
          items: ecoDiff.changes.filter((c) => c.status === 'removed'),
          cls: 'border-rose-500/30 bg-rose-500/5',
        },
        {
          title: `Part Number Changes (Δ ${ecoDiff.pnChangedCount})`,
          items: ecoDiff.changes.filter((c) => c.status === 'pn-changed'),
          cls: 'border-amber-500/30 bg-amber-500/5',
        },
        {
          title: `DNP / Populate Status Changes (${ecoDiff.dnpChangedCount})`,
          items: ecoDiff.changes.filter((c) => c.status === 'dnp-changed'),
          cls: 'border-fuchsia-500/30 bg-fuchsia-500/5',
        },
        {
          title: `Mfr / Find # / Description Changes (${
            ecoDiff.mfrChangedCount + ecoDiff.findChangedCount + ecoDiff.descChangedCount
          })`,
          items: ecoDiff.changes.filter((c) =>
            ['mfr-changed', 'find-changed', 'desc-changed'].includes(c.status)
          ),
          cls: 'border-sky-500/30 bg-sky-500/5',
        },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-6xl max-h-[90vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col">
        {/* Hidden File Inputs */}
        <input
          ref={revAInputRef}
          type="file"
          accept=".csv,.tsv,.xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadBaselineBomFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={revBInputRef}
          type="file"
          accept=".csv,.tsv,.xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadRevisedBomFile(f);
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                BOM Revision Compare (ECO Delta Engine)
              </h2>
              <p className="text-[11px] text-slate-400">
                Compare two BOM revisions (.csv/.tsv/.xlsx) per discrete circuit reference, part number qty rollup &amp; drawing cross-probe.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              id="loadDemoBomCompareBtn"
              onClick={() => void loadDemoEcoDiff()}
              className="px-2 py-1 rounded text-[11px] bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Demo Rev B vs C
            </button>

            <label className="flex items-center gap-1.5 px-2 py-1 rounded text-[11px] bg-slate-950 border border-slate-800 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={ecoOverlayEnabled}
                onChange={(e) => setEcoOverlayEnabled(e.target.checked)}
                className="accent-cyan-500"
              />
              Drawing ECO Badges
            </label>

            <button
              type="button"
              disabled={!ecoDiff}
              onClick={() => {
                if (!ecoDiff) return;
                downloadText(
                  'ecad-bom-compare-delta.csv',
                  'text/csv;charset=utf-8',
                  buildBomDiffCsv(ecoDiff, baselineBomFileName || 'Baseline', effectiveRevisedName)
                );
              }}
              className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              CSV
            </button>

            <button
              type="button"
              disabled={!ecoDiff}
              onClick={() => {
                if (!ecoDiff) return;
                downloadText(
                  'ecad-bom-compare-report.md',
                  'text/markdown;charset=utf-8',
                  buildBomDiffMarkdown(ecoDiff, baselineBomFileName || 'Baseline', effectiveRevisedName)
                );
              }}
              className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              Markdown
            </button>

            {ecoDiff && (
              <button
                type="button"
                onClick={clearEcoDiff}
                className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-rose-950/60 text-rose-300 border border-slate-700 flex items-center gap-1"
                title="Clear BOM comparison"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            )}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded hover:bg-slate-800 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-auto flex-1">
          {/* Two-Revision Input Bar */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2 items-stretch">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-rose-300">
                  Baseline BOM (Rev A / Old)
                </div>
                <div className="text-xs font-mono text-slate-200 truncate mt-0.5">
                  {baselineBomFileName || 'No baseline BOM loaded'}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {baselineBomRows.length} line items · {baselineRefCount} discrete refs
                </div>
              </div>
              <button
                type="button"
                id="uploadBaselineBomBtn"
                onClick={() => revAInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 flex items-center gap-1.5 shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-rose-300" />
                Load Rev A
              </button>
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={swapCompareBoms}
                disabled={!baselineBomRows.length || !effectiveRevisedRows.length}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700"
                title="Swap Rev A ↔ Rev B"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-300">
                    Revised BOM (Rev B / New)
                  </span>
                  {!compareRevisedBomFileName && bomFileName && (
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      Workspace Active
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono text-slate-200 truncate mt-0.5">
                  {effectiveRevisedName}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {effectiveRevisedRows.length} line items · {revisedRefCount} discrete refs
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {compareRevisedBomFileName && bomRows.length > 0 && (
                  <button
                    type="button"
                    onClick={useActiveBomAsRevised}
                    className="px-2 py-1.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
                    title="Reset Revised BOM to the active workspace BOM"
                  >
                    Use Active
                  </button>
                )}
                <button
                  type="button"
                  id="uploadRevisedBomBtn"
                  onClick={() => revBInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
                  Load Rev B
                </button>
              </div>
            </div>
          </div>

          {!ecoDiff ? (
            <div className="p-8 rounded-lg bg-slate-950 border border-dashed border-slate-800 text-center space-y-2">
              <GitCompare className="w-7 h-7 text-cyan-400 mx-auto opacity-80" />
              <div className="text-xs font-medium text-slate-200">
                Load a Baseline BOM (Rev A) and a Revised BOM (Rev B) to compute per-circuit-reference deltas.
              </div>
              <p className="text-[11px] text-slate-400 max-w-xl mx-auto">
                Lumped designators like <code className="text-cyan-300">C1-C3, C5-C6</code> and individual lists like{' '}
                <code className="text-cyan-300">C1, C2, C3</code> are automatically normalized before diffing so moving a single capacitor between line items is tracked accurately.
              </p>
            </div>
          ) : (
            <>
              {/* KPI Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400">Net Ref Count</div>
                  <div className="text-base font-bold text-slate-100 mt-0.5 font-mono">
                    {ecoDiff.baselineTotalRefs} → {ecoDiff.revisedTotalRefs}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div className="text-[10px] uppercase text-emerald-300">Added Refs</div>
                  <div className="text-lg font-bold text-emerald-200 mt-0.5 font-mono">+{ecoDiff.addedCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
                  <div className="text-[10px] uppercase text-rose-300">Removed Refs</div>
                  <div className="text-lg font-bold text-rose-200 mt-0.5 font-mono">-{ecoDiff.removedCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30">
                  <div className="text-[10px] uppercase text-amber-300">P/N Changed</div>
                  <div className="text-lg font-bold text-amber-200 mt-0.5 font-mono">{ecoDiff.pnChangedCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/30">
                  <div className="text-[10px] uppercase text-sky-300">Mfr / Find / Desc / DNP</div>
                  <div className="text-lg font-bold text-sky-200 mt-0.5 font-mono">{otherChangesCount}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-400">Unchanged Refs</div>
                  <div className="text-lg font-bold text-slate-300 mt-0.5 font-mono">{ecoDiff.unchangedCount}</div>
                </div>
              </div>

              {/* View Mode Tabs & Search */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setTab('refdes')}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      tab === 'refdes'
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Per Circuit Reference ({ecoDiff.changes.length} Δ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('partNumber')}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      tab === 'partNumber'
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    By Part Number Qty Rollup ({ecoDiff.partRollups.filter((r) => r.status !== 'unchanged').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('category')}
                    className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1 transition-colors ${
                      tab === 'category'
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    By Change Category
                  </button>
                </div>

                {tab !== 'category' && (
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter RefDes, P/N, Mfr, Desc..."
                      className="w-full pl-8 pr-7 py-1 text-xs rounded bg-slate-950 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1.5 text-slate-500 hover:text-slate-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* TAB 1: Per Circuit Reference */}
              {tab === 'refdes' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { id: 'all-deltas', label: `All Deltas (${ecoDiff.changes.length})` },
                        { id: 'added', label: `Added (+${ecoDiff.addedCount})` },
                        { id: 'removed', label: `Removed (-${ecoDiff.removedCount})` },
                        { id: 'pn-changed', label: `P/N Changed (${ecoDiff.pnChangedCount})` },
                        { id: 'other', label: `Mfr/Find/Desc/DNP (${otherChangesCount})` },
                        { id: 'unchanged', label: `Unchanged (${ecoDiff.unchangedCount})` },
                      ] as Array<{ id: RefFilter; label: string }>
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRefFilter(f.id)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                          refFilter === f.id
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="px-3 py-2">RefDes</th>
                          <th className="px-3 py-2">Status &amp; Fields</th>
                          <th className="px-3 py-2">Rev A (Baseline)</th>
                          <th className="px-3 py-2">Rev B (Revised)</th>
                          <th className="px-3 py-2">Sch / PBA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredRefChanges.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                              No circuit references match this filter.
                            </td>
                          </tr>
                        ) : (
                          filteredRefChanges.map((ch) => {
                            const badge = ECO_STATUS_BADGE[ch.status];
                            const pages = getPages(ch.refDes);
                            return (
                              <tr key={`${ch.status}-${ch.refDes}`} className="hover:bg-slate-900/60 align-top">
                                <td className="px-3 py-2">
                                  <button
                                    type="button"
                                    onClick={() => jumpToRefDes(ch.refDes)}
                                    className="font-mono font-semibold text-cyan-300 hover:underline"
                                    title="Jump to RefDes on Schematic & PBA"
                                  >
                                    {ch.refDes}
                                  </button>
                                </td>
                                <td className="px-3 py-2 space-y-1">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${badge.cls}`}
                                  >
                                    {badge.label}
                                  </span>
                                  {ch.changedFields && ch.changedFields.length > 1 && (
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      [{ch.changedFields.join(', ')}]
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-[11px] text-slate-300">
                                  {ch.status === 'added' ? (
                                    <span className="text-slate-600">— not present —</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <div className="font-mono text-slate-200">
                                        {ch.oldPn || '—'}
                                        {ch.oldFind && (
                                          <span className="ml-1.5 text-[10px] text-slate-400">#{ch.oldFind}</span>
                                        )}
                                        {ch.oldDnp && (
                                          <span className="ml-1.5 px-1 rounded text-[9px] bg-amber-500/20 text-amber-300">
                                            DNP
                                          </span>
                                        )}
                                      </div>
                                      {ch.oldMfr && <div className="text-[10px] text-slate-400">{ch.oldMfr}</div>}
                                      {ch.oldDesc && (
                                        <div className="text-[10px] text-slate-500 line-clamp-2">{ch.oldDesc}</div>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-[11px] text-slate-300">
                                  {ch.status === 'removed' ? (
                                    <span className="text-slate-600">— removed —</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <div className="font-mono text-slate-100">
                                        {ch.newPn || '—'}
                                        {ch.newFind && (
                                          <span className="ml-1.5 text-[10px] text-slate-400">#{ch.newFind}</span>
                                        )}
                                        {ch.newDnp && (
                                          <span className="ml-1.5 px-1 rounded text-[9px] bg-amber-500/20 text-amber-300">
                                            DNP
                                          </span>
                                        )}
                                      </div>
                                      {ch.newMfr && <div className="text-[10px] text-slate-400">{ch.newMfr}</div>}
                                      {ch.newDesc && (
                                        <div className="text-[10px] text-slate-400 line-clamp-2">{ch.newDesc}</div>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                                  <div>Sch: {pages.sch.length ? pages.sch.map((p) => `p.${p}`).join(',') : '—'}</div>
                                  <div>PBA: {pages.pba.length ? pages.pba.map((p) => `p.${p}`).join(',') : '—'}</div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: By Part Number (Qty Rollup) */}
              {tab === 'partNumber' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">
                      Aggregates discrete RefDes counts per Part Number across Rev A and Rev B for procurement &amp; kit delta review.
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hideUnchangedRollups}
                        onChange={(e) => setHideUnchangedRollups(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      Hide unchanged P/Ns
                    </label>
                  </div>

                  <div className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="px-3 py-2">Part Number</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Rev A</th>
                          <th className="px-3 py-2 text-right">Rev B</th>
                          <th className="px-3 py-2 text-right">Net Δ</th>
                          <th className="px-3 py-2">Added / Removed Circuit Refs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {visibleRollups.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                              No part numbers match the current filter.
                            </td>
                          </tr>
                        ) : (
                          visibleRollups.map((r) => {
                            const rb = ROLLUP_BADGE[r.status];
                            return (
                              <tr key={r.partNumber} className="hover:bg-slate-900/60 align-top">
                                <td className="px-3 py-2">
                                  <div className="font-mono font-semibold text-cyan-300">{r.partNumber}</div>
                                  {(r.manufacturer || r.description) && (
                                    <div className="text-[10px] text-slate-400 mt-0.5 max-w-xs truncate">
                                      {r.manufacturer ? `${r.manufacturer} — ` : ''}
                                      {r.description}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-2">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${rb.cls}`}
                                  >
                                    {rb.label}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-mono text-slate-300">{r.oldQty}</td>
                                <td className="px-3 py-2 text-right font-mono text-slate-100">{r.newQty}</td>
                                <td
                                  className={`px-3 py-2 text-right font-mono font-semibold ${
                                    r.qtyDelta > 0
                                      ? 'text-emerald-300'
                                      : r.qtyDelta < 0
                                        ? 'text-rose-300'
                                        : 'text-slate-400'
                                  }`}
                                >
                                  {r.qtyDelta > 0 ? `+${r.qtyDelta}` : r.qtyDelta}
                                </td>
                                <td className="px-3 py-2">
                                  <div className="flex flex-wrap gap-1">
                                    {r.addedRefs.map((rd) => (
                                      <button
                                        key={`add-${rd}`}
                                        type="button"
                                        onClick={() => jumpToRefDes(rd)}
                                        className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                                      >
                                        +{rd}
                                      </button>
                                    ))}
                                    {r.removedRefs.map((rd) => (
                                      <button
                                        key={`rem-${rd}`}
                                        type="button"
                                        onClick={() => jumpToRefDes(rd)}
                                        className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25"
                                      >
                                        -{rd}
                                      </button>
                                    ))}
                                    {r.addedRefs.length === 0 && r.removedRefs.length === 0 && (
                                      <span className="text-[11px] text-slate-500">
                                        {r.retainedRefs.length} unchanged
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: By Change Category */}
              {tab === 'category' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {categoryGroups.map((grp) => (
                    <div key={grp.title} className={`p-3 rounded-lg border ${grp.cls} space-y-2`}>
                      <div className="text-xs font-semibold text-slate-200">{grp.title}</div>
                      {grp.items.length === 0 ? (
                        <div className="text-[11px] text-slate-500">None in this revision compare.</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {grp.items.map((ch) => (
                            <button
                              key={`${grp.title}-${ch.refDes}`}
                              type="button"
                              onClick={() => jumpToRefDes(ch.refDes)}
                              className="px-2 py-1 rounded text-[11px] font-mono bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-slate-700 text-left"
                            >
                              <span className="font-semibold">{ch.refDes}</span>
                              {ch.status === 'pn-changed' && (
                                <span className="text-[10px] text-amber-300 ml-1.5">
                                  {ch.oldPn} → {ch.newPn}
                                </span>
                              )}
                              {ch.status === 'added' && ch.newPn && (
                                <span className="text-[10px] text-emerald-300 ml-1.5">{ch.newPn}</span>
                              )}
                              {ch.status === 'removed' && ch.oldPn && (
                                <span className="text-[10px] text-rose-300 ml-1.5">{ch.oldPn}</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
