import React, { useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Columns,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Layers,
  LayoutGrid,
  Maximize2,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useCrossProbeStore } from '../store/useCrossProbeStore';
import type { LayoutPreset } from '../types/ecad';

export const TopToolbar: React.FC = () => {
  const bomFileName = useCrossProbeStore((s) => s.bomFileName);
  const schematicFileName = useCrossProbeStore((s) => s.schematicFileName);
  const pbaFileName = useCrossProbeStore((s) => s.pbaFileName);
  const schematicProgress = useCrossProbeStore((s) => s.schematicProgress);
  const pbaProgress = useCrossProbeStore((s) => s.pbaProgress);
  const layoutPreset = useCrossProbeStore((s) => s.layoutPreset);
  const historyCursor = useCrossProbeStore((s) => s.historyCursor);
  const historyStack = useCrossProbeStore((s) => s.historyStack);
  const statusMessage = useCrossProbeStore((s) => s.statusMessage);

  const loadBomFile = useCrossProbeStore((s) => s.loadBomFile);
  const setBomCompareModalOpen = useCrossProbeStore((s) => s.setBomCompareModalOpen);
  const ecoDiff = useCrossProbeStore((s) => s.ecoDiff);
  const loadPdfFile = useCrossProbeStore((s) => s.loadPdfFile);
  const loadDemoPackage = useCrossProbeStore((s) => s.loadDemoPackage);
  const setLayoutPreset = useCrossProbeStore((s) => s.setLayoutPreset);
  const goBack = useCrossProbeStore((s) => s.goBack);
  const goForward = useCrossProbeStore((s) => s.goForward);
  const setAuditModalOpen = useCrossProbeStore((s) => s.setAuditModalOpen);
  const setDnpModalOpen = useCrossProbeStore((s) => s.setDnpModalOpen);
  const traceMode = useCrossProbeStore((s) => s.traceMode);
  const tracePath = useCrossProbeStore((s) => s.tracePath);
  const setTraceMode = useCrossProbeStore((s) => s.setTraceMode);
  const computeDnpAudit = useCrossProbeStore((s) => s.computeDnpAudit);
  const setMappingDrawerOpen = useCrossProbeStore((s) => s.setMappingDrawerOpen);
  const exportWorkspaceJson = useCrossProbeStore((s) => s.exportWorkspaceJson);
  const importWorkspaceJson = useCrossProbeStore((s) => s.importWorkspaceJson);
  const computeAuditReport = useCrossProbeStore((s) => s.computeAuditReport);

  const bomInputRef = useRef<HTMLInputElement>(null);
  const schInputRef = useRef<HTMLInputElement>(null);
  const pbaInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const audit = computeAuditReport();
  const dnpAudit = computeDnpAudit();
  const discrepancyCount =
    audit.missingInSchematic.length +
    audit.missingInPba.length +
    audit.orphanInSchematic.length +
    audit.orphanInPba.length +
    audit.reconciliation.totalIssues;

  const handleExportJson = () => {
    const raw = exportWorkspaceJson();
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ecad-cross-probe-workspace.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const layouts: Array<{ id: LayoutPreset; label: string; icon: React.ReactNode }> = [
    { id: 'tri-view', label: 'Tri-View', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'side-by-side', label: 'Side-by-Side', icon: <Columns className="w-3.5 h-3.5" /> },
    { id: 'focus-schematic', label: 'Focus Sch', icon: <Maximize2 className="w-3.5 h-3.5" /> },
    { id: 'focus-pba', label: 'Focus PBA', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="bg-slate-900/95 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 select-none">
      <div className="flex items-center gap-3">
        <a
          href="../DLA%20MilSpec%20Finder.html"
          className="text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors flex items-center gap-1 px-2 py-1 rounded bg-slate-800/70 border border-slate-700/70"
          title="Return to DLA Mil-Spec Finder"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          DLA Finder
        </a>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Cpu className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-slate-100">ECAD Cross-Probe Studio</h1>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                100% Air-Gapped
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate max-w-[420px]">
              {statusMessage || 'Ingest BOM (.csv/.xlsx), Schematic PDF & PBA Drawing PDF — zero server uploads.'}
            </p>
          </div>
        </div>
      </div>

      {/* Ingestion & Sample Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          ref={bomInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadBomFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={schInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadPdfFile('schematic', f);
            e.target.value = '';
          }}
        />
        <input
          ref={pbaInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void loadPdfFile('pba', f);
            e.target.value = '';
          }}
        />
        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) await importWorkspaceJson(await f.text());
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => bomInputRef.current?.click()}
          className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          title={bomFileName || 'Load BOM (.csv, .xlsx, .xls)'}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
          <span>{bomFileName ? 'BOM ✓' : 'Load BOM'}</span>
        </button>

        <button
          type="button"
          onClick={() => schInputRef.current?.click()}
          className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          title={schematicFileName || 'Load Schematic PDF'}
        >
          <FileText className="w-3.5 h-3.5 text-cyan-400" />
          <span>
            {schematicProgress !== null
              ? `Sch ${schematicProgress}%`
              : schematicFileName
                ? 'Schematic ✓'
                : 'Load Schematic'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => pbaInputRef.current?.click()}
          className="px-2.5 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          title={pbaFileName || 'Load PBA Drawing PDF'}
        >
          <Layers className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {pbaProgress !== null ? `PBA ${pbaProgress}%` : pbaFileName ? 'PBA ✓' : 'Load PBA'}
          </span>
        </button>

        <button
          type="button"
          id="loadDemoPackageBtn"
          onClick={() => void loadDemoPackage()}
          className="px-2.5 py-1.5 rounded text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-slate-950 flex items-center gap-1.5 shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Load Sample Package
        </button>

        <div className="h-5 w-px bg-slate-800 mx-0.5" />

        {/* Back / Forward History */}
        <button
          type="button"
          onClick={goBack}
          disabled={historyCursor <= 0}
          className="p-1.5 rounded bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700"
          title="Back (Alt+Left)"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={goForward}
          disabled={historyCursor >= historyStack.length - 1}
          className="p-1.5 rounded bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 border border-slate-700"
          title="Forward (Alt+Right)"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>

        {/* Layout Presets */}
        <div className="flex items-center rounded bg-slate-950 p-0.5 border border-slate-800">
          {layouts.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLayoutPreset(l.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors ${
                layoutPreset === l.id
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {l.icon}
              <span className="hidden xl:inline">{l.label}</span>
            </button>
          ))}
        </div>

        {/* Mapping & Audit */}
        <button
          type="button"
          onClick={() => setMappingDrawerOpen(true)}
          disabled={!bomFileName}
          className="px-2 py-1.5 rounded text-xs bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 flex items-center gap-1"
          title="BOM Column Mapping"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Map BOM</span>
        </button>

        <button
          type="button"
          id="openAuditModalBtn"
          onClick={() => setAuditModalOpen(true)}
          className="px-2 py-1.5 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          title="DFM / QA Coverage Audit"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
          <span>QA Audit</span>
          {discrepancyCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">
              {discrepancyCount}
            </span>
          )}
        </button>

        {/* BOM Revision Compare / ECO Diff */}
        <button
          type="button"
          id="ecoDiffBtn"
          onClick={() => setBomCompareModalOpen(true)}
          className={`px-2 py-1.5 rounded text-xs border flex items-center gap-1.5 ${
            ecoDiff
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
          title="Compare two BOM revisions per circuit reference & part number"
        >
          <GitCompare className="w-3.5 h-3.5" />
          <span>
            {ecoDiff
              ? `BOM Δ: +${ecoDiff.addedCount}/-${ecoDiff.removedCount}/Δ${ecoDiff.pnChangedCount}`
              : 'BOM Compare'}
          </span>
        </button>

        {/* Signal-Path Trace Mode */}
        <button
          type="button"
          id="traceModeBtn"
          onClick={() => setTraceMode(!traceMode)}
          className={`px-2 py-1.5 rounded text-xs border flex items-center gap-1.5 ${
            traceMode
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
          title="Signal-Path Trace Mode: log numbered component chain on PBA"
        >
          <Route className="w-3.5 h-3.5" />
          <span>Trace{tracePath.length > 0 ? ` (${tracePath.length})` : ''}</span>
        </button>

        {/* 3-Way DNP Verification */}
        <button
          type="button"
          id="openDnpModalBtn"
          onClick={() => setDnpModalOpen(true)}
          className="px-2 py-1.5 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5"
          title="Verify Schematic DNP List vs. BOM & PBA Drawing"
        >
          <Ban className="w-3.5 h-3.5 text-amber-400" />
          <span>DNP Verify</span>
          {dnpAudit.conflictCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-rose-500/25 text-rose-300 border border-rose-500/40">
              {dnpAudit.conflictCount}
            </span>
          ) : dnpAudit.items.length > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">
              {dnpAudit.items.length}
            </span>
          ) : null}
        </button>

        {/* Export / Import Workspace */}
        <button
          type="button"
          onClick={handleExportJson}
          disabled={!bomFileName && !schematicPdfBytesPresent()}
          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 border border-slate-700"
          title="Export portable .json workspace package"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => jsonInputRef.current?.click()}
          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
          title="Import .json workspace package"
        >
          <Upload className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );

  function schematicBytesPresent() {
    return Boolean(schematicFileName || pbaFileName);
  }
  function schematicPdfBytesPresent() {
    return schematicBytesPresent();
  }
};
