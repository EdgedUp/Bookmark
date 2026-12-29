import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Columns,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GitCompare,
  Layers,
  LayoutGrid,
  Maximize2,
  Moon,
  Route,
  Save,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { selectAuditReport, selectDnpAudit, useCrossProbeStore } from '../store/useCrossProbeStore';
import type { LayoutPreset } from '../types/ecad';
import { applyEcadTheme, subscribeToThemeSync, toggleEcadTheme, type EcadThemeMode } from '../utils/themeSync';
import { buildCrossProbeNavigation } from '../utils/crossProbeHandoff';
import {
  CLASSIFICATION_OPTIONS,
  downloadTextFile,
  exportResultMessage,
  getActiveExportContext,
} from '../utils/exportGateway';

const SIBLING_APPS = [
  { label: 'Lessons Learned', href: '../lessons-learned.html', sub: 'Search .pptx/.pdf/.docx lessons' },
  { label: 'CE Quiz Arena', href: '../ce-quiz.html', sub: '120 EEE questions & leaderboard' },
  { label: '3D Pre-Cap Lab', href: '../precap-3d-sim.html', sub: '4 commodities · 22 defects' },
  { label: '3D Wire-Bond Lab', href: '../wirebond-3d-lab.html', sub: 'TM 2011 pull vectors & shear' },
  { label: '3D X-Ray Lab', href: '../xray-3d-lab.html', sub: 'TM 2012 / IPC-7095 radiography' },
  { label: '3D C-SAM Lab', href: '../csam-3d-lab.html', sub: 'J-STD-035 acoustic & dye' },
];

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
  const setMappingDrawerOpen = useCrossProbeStore((s) => s.setMappingDrawerOpen);
  const exportWorkspaceJson = useCrossProbeStore((s) => s.exportWorkspaceJson);
  const importWorkspaceJson = useCrossProbeStore((s) => s.importWorkspaceJson);
  const savedSessions = useCrossProbeStore((s) => s.savedSessions);
  const activeSessionName = useCrossProbeStore((s) => s.activeSessionName);
  const saveCurrentAsNamedSession = useCrossProbeStore((s) => s.saveCurrentAsNamedSession);
  const loadNamedProjectSession = useCrossProbeStore((s) => s.loadNamedProjectSession);
  const deleteNamedProjectSession = useCrossProbeStore((s) => s.deleteNamedProjectSession);
  const redactionEnabled = useCrossProbeStore((s) => s.redactionEnabled);
  const redactionClassification = useCrossProbeStore((s) => s.redactionClassification);
  const setRedactionPolicy = useCrossProbeStore((s) => s.setRedactionPolicy);
  const setExportNotice = useCrossProbeStore((s) => s.setExportNotice);
  const activeRefDes = useCrossProbeStore((s) => s.activeRefDes);
  const activeNet = useCrossProbeStore((s) => s.activeNet);

  const [projectsMenuOpen, setProjectsMenuOpen] = useState(false);
  const [appsMenuOpen, setAppsMenuOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<EcadThemeMode>(() => applyEcadTheme());
  const [sessionNameDraft, setSessionNameDraft] = useState('');

  const appsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setThemeMode(applyEcadTheme());
    return subscribeToThemeSync(setThemeMode);
  }, []);

  useEffect(() => {
    if (!appsMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (appsMenuRef.current && !appsMenuRef.current.contains(e.target as Node)) {
        setAppsMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAppsMenuOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [appsMenuOpen]);

  const audit = useCrossProbeStore(selectAuditReport);
  const dnpAudit = useCrossProbeStore(selectDnpAudit);

  const bomInputRef = useRef<HTMLInputElement>(null);
  const schInputRef = useRef<HTMLInputElement>(null);
  const pbaInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const discrepancyCount =
    audit.missingInSchematic.length +
    audit.missingInPba.length +
    audit.orphanInSchematic.length +
    audit.orphanInPba.length +
    audit.reconciliation.totalIssues;

  const handleExportJson = () => {
    const raw = exportWorkspaceJson();
    const res = downloadTextFile(
      raw,
      'ecad-cross-probe-workspace.json',
      'application/json;charset=utf-8',
      {
        format: 'json',
        blockWhenRedacted: true,
        blockReason:
          'Redacted JSON workspace export is blocked in fail-closed mode because embedded PDFs and unmapped rawBomMatrix columns cannot be proven free of drawing/supplier markings.',
        sourceFingerprint: getActiveExportContext().projectIdentity.sourceFingerprint,
      },
    );
    setExportNotice({
      tone: res.ok ? 'info' : 'error',
      message: exportResultMessage(res, `Exported ${res.ok ? res.fileName : 'workspace JSON'}`),
    });
  };

  // Cross-probe outbound: active net wins over refdes (selectRefDes
  // clears activeNet, so a set activeNet is the later selection).
  // Synchronous policy check + storage write + same-tab navigation in
  // the click handler; redaction refuses with a toast, no navigation.
  const crossProbeTarget = activeNet
    ? { kind: 'net' as const, netName: activeNet }
    : activeRefDes
      ? { kind: 'refdes' as const, refDes: activeRefDes }
      : null;
  const handleOpenIn3dViewer = () => {
    if (!crossProbeTarget) return;
    const st = useCrossProbeStore.getState();
    const res = buildCrossProbeNavigation({
      baseHref: '../pcb-3d-viewer/index.html',
      input: {
        source: 'ecad',
        ...crossProbeTarget,
        boardName: st.activeSessionName || st.schematicFileName || st.bomFileName || st.pbaFileName,
      },
      redacted: st.redactionEnabled,
    });
    if (res.ok) {
      if (res.note) setExportNotice({ tone: 'warning', message: res.note });
      window.location.href = res.url;
    } else {
      setExportNotice({ tone: 'error', message: res.toast });
    }
  };

  const layouts: Array<{ id: LayoutPreset; label: string; icon: React.ReactNode }> = [
    { id: 'tri-view', label: 'Tri-View', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'side-by-side', label: 'Side-by-Side', icon: <Columns className="w-3.5 h-3.5" /> },
    { id: 'focus-schematic', label: 'Focus Sch', icon: <Maximize2 className="w-3.5 h-3.5" /> },
    { id: 'focus-pba', label: 'Focus PBA', icon: <Layers className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="bg-slate-900/95 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 select-none">
      <div className="flex items-center gap-2">
        <a
          href="../DLA%20MilSpec%20Finder.html"
          className="text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors flex items-center gap-1 px-2 py-1 rounded bg-slate-800/70 border border-slate-700/70"
          title="Return to DLA Mil-Spec Finder"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          DLA Finder
        </a>
        <div className="relative" ref={appsMenuRef}>
          <button
            id="ecadAppsMenuBtn"
            type="button"
            aria-haspopup="menu"
            aria-expanded={appsMenuOpen}
            aria-controls="ecadAppsMenuDropdown"
            onClick={() => setAppsMenuOpen((o) => !o)}
            className="text-xs font-medium text-slate-300 hover:text-cyan-300 transition-colors flex items-center gap-1 px-2 py-1 rounded bg-slate-800/70 border border-slate-700/70"
            title="Switch to another app or 3D inspection lab"
          >
            Apps ▾
          </button>
          {appsMenuOpen && (
            <div
              id="ecadAppsMenuDropdown"
              role="menu"
              className="absolute left-0 top-full mt-1.5 w-64 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 z-50 space-y-0.5 text-xs"
            >
              {SIBLING_APPS.map((app) => (
                <a
                  key={app.href}
                  role="menuitem"
                  href={app.href}
                  onClick={() => setAppsMenuOpen(false)}
                  className="block px-2.5 py-2 rounded-lg hover:bg-slate-800/70 text-slate-200 transition-colors"
                >
                  <div className="font-semibold flex items-center justify-between">
                    <span>{app.label}</span>
                    <span className="text-[10px] text-slate-400" aria-hidden="true">↗</span>
                  </div>
                  <div className="text-[10.5px] text-slate-400">{app.sub}</div>
                </a>
              ))}
            </div>
          )}
        </div>
        <button
          id="ecadThemeToggleBtn"
          type="button"
          onClick={() => setThemeMode(toggleEcadTheme())}
          className="p-1.5 rounded bg-slate-800/70 hover:bg-slate-700 text-slate-300 border border-slate-700/70"
          aria-label={themeMode === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={themeMode === 'dark' ? 'Switch to Aerospace Slate light theme' : 'Switch to Midnight dark theme'}
        >
          {themeMode === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        {crossProbeTarget && (
          <button
            id="ecadOpenIn3dViewerBtn"
            type="button"
            onClick={handleOpenIn3dViewer}
            className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors flex items-center gap-1 px-2 py-1 rounded bg-cyan-950/60 border border-cyan-700/60"
            title={redactionEnabled
              ? 'Open in 3D PCB Viewer'
              : `Open in 3D PCB Viewer: ${activeNet ?? activeRefDes}`}
          >
            Open in 3D PCB Viewer
          </button>
        )}
        <div className="flex items-center gap-2 ml-1">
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
              {statusMessage || 'Ingest BOM (.csv/.tsv/.xlsx), Schematic PDF & PBA Drawing PDF — zero server uploads.'}
            </p>
          </div>
        </div>
      </div>

      {/* Ingestion & Sample Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          ref={bomInputRef}
          type="file"
          accept=".csv,.tsv,.xlsx"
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
          title={bomFileName || 'Load BOM (.csv, .tsv, .xlsx)'}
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

        {/* Named Multi-Project Sessions */}
        <div className="relative">
          <button
            id="projectsMenuBtn"
            type="button"
            onClick={() => setProjectsMenuOpen((o) => !o)}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            title="Save or switch named multi-project IndexedDB sessions"
          >
            <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
            <span>{activeSessionName ? `Project: ${activeSessionName}` : 'Projects'} ▾</span>
          </button>
          {projectsMenuOpen && (
            <div
              id="projectsMenuDropdown"
              className="absolute right-0 top-full mt-1.5 w-80 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 z-50 space-y-2.5 text-xs"
            >
              <div className="font-semibold text-slate-200 flex items-center justify-between">
                <span>Saved Project Sessions</span>
                <span className="text-[10px] text-slate-400">{savedSessions.length} saved</span>
              </div>
              <div className="flex gap-1.5">
                <input
                  id="saveNamedSessionInput"
                  type="text"
                  value={sessionNameDraft}
                  onChange={(e) => setSessionNameDraft(e.target.value)}
                  placeholder="Project name (e.g. Flight PSU Rev C)"
                  className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  id="saveNamedSessionBtn"
                  type="button"
                  onClick={() => {
                    const name = sessionNameDraft.trim() || `Project ${savedSessions.length + 1}`;
                    void saveCurrentAsNamedSession(name);
                    setSessionNameDraft('');
                  }}
                  className="px-2 py-1 rounded bg-cyan-700 hover:bg-cyan-600 text-white font-medium flex items-center gap-1 shrink-0"
                >
                  <Save className="w-3 h-3" />
                  Save
                </button>
              </div>
              <div className="max-h-52 overflow-auto divide-y divide-slate-800">
                {savedSessions.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-2">
                    No named sessions saved yet. Save the current BOM + drawings above.
                  </p>
                ) : (
                  savedSessions.map((sess) => (
                    <div key={sess.id} className="py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 truncate">{sess.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {[sess.bomFileName, sess.schematicFileName, sess.pbaFileName].filter(Boolean).join(' · ') || 'Empty session'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void loadNamedProjectSession(sess.id);
                            setProjectsMenuOpen(false);
                          }}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px]"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteNamedProjectSession(sess.id)}
                          aria-label={`Delete ${sess.name}`}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Export Redaction Policy */}
        <div className="flex items-center gap-1" title="Fail-closed ExportGateway redaction policy">
          <button
            id="ecadRedactionToggleBtn"
            data-testid="ecad-redaction-toggle"
            type="button"
            aria-pressed={redactionEnabled}
            onClick={() => setRedactionPolicy(!redactionEnabled)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs border transition-colors ${
              redactionEnabled
                ? 'bg-amber-950/80 border-amber-500/60 text-amber-200 hover:bg-amber-900/70'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
            title={
              redactionEnabled
                ? 'Redaction ON: text exports are scrubbed & leak-scanned; PDF-bearing workspace/binary exports are blocked'
                : 'Enable fail-closed redaction policy for all exports and clipboard copies'
            }
          >
            <Shield className="w-3.5 h-3.5" />
            <span>{redactionEnabled ? 'Redact ON' : 'Redact'}</span>
          </button>
          <select
            id="ecadClassificationSelect"
            data-testid="ecad-classification-select"
            aria-label="Export classification"
            value={redactionClassification}
            onChange={(e) => setRedactionPolicy(redactionEnabled, e.target.value)}
            className="px-1.5 py-1 rounded text-[11px] bg-slate-900 border border-slate-700 text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            {CLASSIFICATION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* Export / Import Workspace */}
        <button
          id="ecadExportWorkspaceBtn"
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
