import React, { useEffect, useRef, useState } from 'react';
import { TopToolbar } from './components/TopToolbar';
import { BomTable } from './components/BomTable';
import { DrawingViewer } from './components/DrawingViewer';
import { AuditReportModal } from './components/AuditReportModal';
import { ColumnMappingDrawer } from './components/ColumnMappingDrawer';
import { DnpVerifierModal } from './components/DnpVerifierModal';
import { BomCompareModal } from './components/BomCompareModal';
import { useCrossProbeStore } from './store/useCrossProbeStore';
import { loadActiveProjectBom } from './utils/activeBomHandoff';
import {
  CROSS_PROBE_TTL_MS,
  boardHashesForNames,
  consumeCrossProbeHandoff,
  createCrossProbeAttemptGate,
  crossProbeIdentityKey,
  evaluateCrossProbeInbound,
  readCrossProbeInbound,
} from './utils/crossProbeHandoff';
import { applyEcadTheme } from './utils/themeSync';
import {
  deriveEcadForbiddenTokens,
  fnv1a32BytesHex,
  fnv1a32Hex,
  registerActiveExportContextProvider,
} from './utils/exportGateway';

const pdfHashCache = new WeakMap<Uint8Array, string>();
function cachedBytesHash(bytes: Uint8Array | null): string {
  if (!bytes || bytes.length === 0) return '';
  let cached = pdfHashCache.get(bytes);
  if (!cached) {
    cached = fnv1a32BytesHex(bytes);
    pdfHashCache.set(bytes, cached);
  }
  return cached;
}

export function App() {
  const layoutPreset = useCrossProbeStore((s) => s.layoutPreset);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const stepMatch = useCrossProbeStore((s) => s.stepMatch);
  const goBack = useCrossProbeStore((s) => s.goBack);
  const goForward = useCrossProbeStore((s) => s.goForward);
  const loadBomFile = useCrossProbeStore((s) => s.loadBomFile);
  const loadPdfFile = useCrossProbeStore((s) => s.loadPdfFile);
  const restoreFromIndexedDb = useCrossProbeStore((s) => s.restoreFromIndexedDb);
  const setStatusMessage = useCrossProbeStore((s) => s.setStatusMessage);
  const traceMode = useCrossProbeStore((s) => s.traceMode);
  const tracePath = useCrossProbeStore((s) => s.tracePath);
  const popTraceStep = useCrossProbeStore((s) => s.popTraceStep);
  const clearTracePath = useCrossProbeStore((s) => s.clearTracePath);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [bomWidthPct, setBomWidthPct] = useState(32);
  const [schHeightPct, setSchHeightPct] = useState(50);
  const [dragAxis, setDragAxis] = useState<'x' | 'y' | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const storageWarning = useCrossProbeStore((s) => s.storageWarning);
  const dismissStorageWarning = useCrossProbeStore((s) => s.dismissStorageWarning);
  const exportNotice = useCrossProbeStore((s) => s.exportNotice);
  const setExportNotice = useCrossProbeStore((s) => s.setExportNotice);

  // Sync theme on initial boot, register live ExportGateway context provider, and register parent SW
  useEffect(() => {
    registerActiveExportContextProvider(() => {
      const s = useCrossProbeStore.getState();
      const fingerprintSource = JSON.stringify([
        s.activeSessionId ?? '',
        s.activeSessionName ?? '',
        s.bomFileName ?? '',
        s.rawBomMatrix.length > 0 ? fnv1a32Hex(JSON.stringify(s.rawBomMatrix)) : '',
        s.schematicFileName ?? '',
        cachedBytesHash(s.schematicPdfBytes),
        s.pbaFileName ?? '',
        cachedBytesHash(s.pbaPdfBytes),
        s.baselineBomFileName ?? '',
        s.baselineBomRows.length > 0 ? fnv1a32Hex(JSON.stringify(s.baselineBomRows)) : '',
        s.compareRevisedBomFileName ?? '',
        s.compareRevisedBomRows.length > 0 ? fnv1a32Hex(JSON.stringify(s.compareRevisedBomRows)) : '',
      ]);
      const sourceFingerprint =
        s.bomFileName || s.schematicFileName || s.pbaFileName || s.activeSessionId
          ? fnv1a32Hex(fingerprintSource)
          : null;
      const projectName =
        s.activeSessionName ||
        (s.bomFileName ? s.bomFileName.replace(/\.[^.]+$/, '') : '') ||
        (s.schematicFileName ? s.schematicFileName.replace(/\.[^.]+$/, '') : '') ||
        'ecad-cross-probe';
      return {
        policy: {
          redacted: s.redactionEnabled,
          classification: s.redactionClassification,
          forbiddenTokens: deriveEcadForbiddenTokens({
            activeSessionName: s.activeSessionName,
            bomFileName: s.bomFileName,
            schematicFileName: s.schematicFileName,
            pbaFileName: s.pbaFileName,
            baselineBomFileName: s.baselineBomFileName,
            compareRevisedBomFileName: s.compareRevisedBomFileName,
            compareFileNames: [s.compareFileName.schematic, s.compareFileName.pba],
            sourceFingerprint,
            bomRows: s.bomRows,
            baselineBomRows: s.baselineBomRows,
            compareRevisedBomRows: s.compareRevisedBomRows,
            ecoDiff: s.ecoDiff,
            orphanTokens: [
              ...(s.schematicIndex?.orphanTokens ?? []),
              ...(s.pbaIndex?.orphanTokens ?? []),
            ],
          }),
        },
        projectIdentity: {
          projectName,
          sourceFingerprint,
        },
      };
    });
    return () => registerActiveExportContextProvider(null);
  }, []);

  useEffect(() => {
    if (!exportNotice || exportNotice.tone !== 'info') return;
    const t = window.setTimeout(() => setExportNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [exportNotice, setExportNotice]);

  useEffect(() => {
    applyEcadTheme();
    if (
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      'serviceWorker' in navigator
    ) {
      navigator.serviceWorker.register('../sw.js').catch(() => {});
    }
  }, []);

  // Restore last air-gapped session on launch, then import handed-off Active BOM if #importBom=1
  useEffect(() => {
    void restoreFromIndexedDb().then(() => {
      const cleanHash = window.location.hash.replace(/^#/, '');
      if (!cleanHash) return;
      const params = new URLSearchParams(cleanHash);
      if (params.get('importBom') !== '1') return;
      const rec = loadActiveProjectBom();
      if (rec) {
        void useCrossProbeStore.getState().loadBomFromText(rec.text, rec.fileName);
      }
      params.delete('importBom');
      const nextHash = params.toString() ? `#${params.toString()}` : '';
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
    });
  }, [restoreFromIndexedDb]);

  // Cross-probe deep-link inbound (from 3D PCB viewer): pending until a
  // project is loaded, then consumed exactly once. Redaction, expiry,
  // and malformed links clear/strip immediately; a different-board
  // handoff never highlights a same-named net/refdes. Attempt runs on
  // mount and on every store change (restore, file loads, redaction
  // toggle), reading fresh state each time.
  const crossProbeTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const attempt = () => {
      const st = useCrossProbeStore.getState();
      const read = readCrossProbeInbound({
        ownSource: 'ecad',
        hash: window.location.hash,
        redacted: st.redactionEnabled,
      });
      if (read.status === 'none' || read.status === 'own') return;
      if (read.status !== 'pending') {
        consumeCrossProbeHandoff();
        st.setExportNotice({ tone: 'warning', message: read.toast });
        return;
      }
      const record = read.record;
      const ready = record.kind === 'refdes'
        ? st.bomRows.length > 0 || st.schematicIndex !== null || st.pbaIndex !== null
        : st.schematicIndex !== null;
      const decision = evaluateCrossProbeInbound({
        record,
        ownSource: 'ecad',
        redacted: st.redactionEnabled,
        ready,
        loadedBoardHashes: boardHashesForNames([
          st.activeSessionName, st.bomFileName, st.schematicFileName, st.pbaFileName,
        ]),
        refDesExists: (refDes) => {
          const up = refDes.toUpperCase();
          return Boolean(
            st.refDesToRowId[up]
            || st.schematicIndex?.byParentRefDes[up]?.length
            || st.pbaIndex?.byParentRefDes[up]?.length
            || st.bomRows.some((row) => row.refDesList.some((rd) => rd.toUpperCase() === up)),
          );
        },
        netExists: (netName) =>
          Boolean(st.schematicIndex?.nets[netName.toUpperCase()]?.length),
      });
      if (!decision.consume) {
        // Pending: keep hash + storage (reload inside TTL keeps it);
        // re-attempt at expiry so a stale handoff is cleared + toasted.
        if (crossProbeTimerRef.current !== null) {
          window.clearTimeout(crossProbeTimerRef.current);
        }
        const remaining = record.updatedAtMs + CROSS_PROBE_TTL_MS - Date.now();
        crossProbeTimerRef.current = window.setTimeout(attempt, Math.max(0, remaining) + 50);
        return;
      }
      consumeCrossProbeHandoff();
      if (decision.action === 'select-refdes') {
        st.selectRefDes(decision.refDes, { pushHistory: true });
      } else if (decision.action === 'highlight-net') {
        // Only reached when the net exists in schematicIndex.nets;
        // absent nets leave activeNet untouched.
        st.setActiveNet(decision.netName.toUpperCase());
      }
      st.setExportNotice({
        tone: decision.action === 'select-refdes' || decision.action === 'highlight-net'
          ? 'info'
          : 'warning',
        message: decision.toast,
      });
    };
    const gate = createCrossProbeAttemptGate();
    const sliceKey = () => {
      const st = useCrossProbeStore.getState();
      return [
        st.redactionEnabled, st.activeSessionName, st.bomFileName,
        st.schematicFileName, st.pbaFileName,
        crossProbeIdentityKey(st.bomRows), st.bomRows.length,
        crossProbeIdentityKey(st.schematicIndex),
        crossProbeIdentityKey(st.pbaIndex),
        crossProbeIdentityKey(st.refDesToRowId),
      ].join('|');
    };
    const gatedAttempt = () => { if (gate.shouldRun(sliceKey())) attempt(); };
    attempt();
    gate.shouldRun(sliceKey(), true);
    const unsubscribe = useCrossProbeStore.subscribe(gatedAttempt);
    window.addEventListener('hashchange', attempt);
    return () => {
      unsubscribe();
      window.removeEventListener('hashchange', attempt);
      if (crossProbeTimerRef.current !== null) {
        window.clearTimeout(crossProbeTimerRef.current);
        crossProbeTimerRef.current = null;
      }
    };
  }, []);

  // Global keyboard shortcuts: Ctrl+F (only when BomTable visible), Esc, [ / ], Alt+Left / Alt+Right
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (useCrossProbeStore.getState().layoutPreset === 'tri-view') {
          e.preventDefault();
          searchInputRef.current?.focus();
        }
      } else if (e.key === 'Escape') {
        dragDepthRef.current = 0;
        setDropActive(false);
        selectRefDes(null, { pushHistory: false });
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      } else if (
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '') &&
        e.key === '['
      ) {
        stepMatch('schematic', -1);
        stepMatch('pba', -1);
      } else if (
        !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName || '') &&
        e.key === ']'
      ) {
        stepMatch('schematic', 1);
        stepMatch('pba', 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectRefDes, goBack, goForward, stepMatch]);

  // Split-pane drag handlers
  useEffect(() => {
    if (!dragAxis) return;
    const onMove = (e: MouseEvent) => {
      if (dragAxis === 'x') {
        const pct = Math.max(18, Math.min(55, (e.clientX / window.innerWidth) * 100));
        setBomWidthPct(pct);
      } else {
        const headerH = 56;
        const pct = Math.max(22, Math.min(78, ((e.clientY - headerH) / (window.innerHeight - headerH)) * 100));
        setSchHeightPct(pct);
      }
    };
    const onUp = () => setDragAxis(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragAxis]);

  const handleGlobalDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDropActive(false);
    const files = Array.from(e.dataTransfer.files);
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.xlsx')) {
        await loadBomFile(f);
      } else if (lower.endsWith('.xls')) {
        setStatusMessage('Legacy binary .xls files are not supported. Please re-save as .xlsx or .csv.');
      } else if (lower.endsWith('.pdf')) {
        if (lower.includes('pba') || lower.includes('assy') || lower.includes('assembly') || lower.includes('board')) {
          await loadPdfFile('pba', f);
        } else {
          await loadPdfFile('schematic', f);
        }
      } else {
        setStatusMessage(`Unsupported file format: ${f.name}`);
      }
    }
  };

  const handleExplicitZoneDrop = async (
    e: React.DragEvent<HTMLDivElement>,
    target: 'bom' | 'schematic' | 'pba'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDropActive(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    const f = files[0];
    if (target === 'bom') {
      await loadBomFile(f);
    } else if (target === 'schematic') {
      await loadPdfFile('schematic', f);
    } else {
      await loadPdfFile('pba', f);
    }
  };

  return (
    <div
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDropActive(true);
      }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types || []).includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDropActive(false);
      }}
      onDrop={(e) => void handleGlobalDrop(e)}
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      <a
        href="#ecadMain"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-3 focus:py-1.5 focus:rounded focus:bg-cyan-600 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      <TopToolbar />

      {storageWarning && (
        <div
          id="storageWarningBanner"
          role="alert"
          className="bg-amber-950/90 border-b border-amber-500/40 px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-amber-200"
        >
          <span>{storageWarning}</span>
          <button
            type="button"
            onClick={dismissStorageWarning}
            className="px-2 py-0.5 rounded bg-amber-900/70 hover:bg-amber-800 text-amber-100 border border-amber-600/40 text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {(traceMode || tracePath.length > 0) && (
        <div
          id="traceBreadcrumbBar"
          className="bg-slate-900/90 border-b border-cyan-500/30 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-cyan-400 mr-1">
              Signal Trace:
            </span>
            {tracePath.length === 0 ? (
              <span className="text-slate-400 text-[11px]">
                Click components in the BOM, Schematic, or PBA to build a numbered signal chain.
              </span>
            ) : (
              tracePath.map((rd, idx) => (
                <React.Fragment key={`${rd}-${idx}`}>
                  {idx > 0 && <span className="text-slate-600">→</span>}
                  <button
                    type="button"
                    onClick={() => selectRefDes(rd, { pushHistory: false })}
                    className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/40 font-mono text-[11px] hover:bg-cyan-500/25"
                  >
                    {idx + 1}. {rd}
                  </button>
                </React.Fragment>
              ))
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={popTraceStep}
              disabled={tracePath.length === 0}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] text-slate-300 border border-slate-700"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={clearTracePath}
              disabled={tracePath.length === 0}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] text-slate-300 border border-slate-700"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <main id="ecadMain" tabIndex={-1} className="flex-1 flex min-h-0 relative">
        {/* Left BOM Pane (hidden in Side-by-Side or Focus modes unless Tri-View) */}
        {layoutPreset === 'tri-view' && (
          <>
            <div style={{ width: `${bomWidthPct}%` }} className="h-full min-w-[260px] shrink-0">
              <BomTable searchInputRef={searchInputRef} />
            </div>
            <div
              onMouseDown={() => setDragAxis('x')}
              className="w-1.5 bg-slate-900 hover:bg-cyan-500/50 cursor-col-resize transition-colors shrink-0"
              title="Drag to resize BOM pane"
            />
          </>
        )}

        {/* Right Drawings Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 p-1.5 gap-1.5">
          {layoutPreset === 'tri-view' && (
            <>
              <div style={{ height: `${schHeightPct}%` }} className="min-h-0">
                <DrawingViewer docType="schematic" title="Schematic PDF" />
              </div>
              <div
                onMouseDown={() => setDragAxis('y')}
                className="h-1.5 bg-slate-900 hover:bg-cyan-500/50 cursor-row-resize rounded transition-colors shrink-0"
                title="Drag to resize Schematic / PBA split"
              />
              <div className="flex-1 min-h-0">
                <DrawingViewer docType="pba" title="PBA Assembly PDF" />
              </div>
            </>
          )}

          {layoutPreset === 'side-by-side' && (
            <div className="flex-1 grid grid-cols-2 gap-2 min-h-0">
              <DrawingViewer docType="schematic" title="Schematic PDF" />
              <DrawingViewer docType="pba" title="PBA Assembly PDF" />
            </div>
          )}

          {layoutPreset === 'focus-schematic' && (
            <div className="flex-1 min-h-0">
              <DrawingViewer docType="schematic" title="Schematic PDF (Focus)" />
            </div>
          )}

          {layoutPreset === 'focus-pba' && (
            <div className="flex-1 min-h-0">
              <DrawingViewer docType="pba" title="PBA Assembly PDF (Focus)" />
            </div>
          )}
        </div>

        {dropActive && (
          <div className="absolute inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-auto">
            <div className="bg-slate-900 border border-cyan-500/40 rounded-2xl p-5 max-w-2xl w-full shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-cyan-200">
                  Drop File into Explicit Target Slot
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    dragDepthRef.current = 0;
                    setDropActive(false);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div
                  id="dropZoneBom"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => void handleExplicitZoneDrop(e, 'bom')}
                  className="rounded-xl border-2 border-dashed border-emerald-500/60 bg-emerald-950/25 p-5 text-center space-y-1 hover:bg-emerald-900/35"
                >
                  <div className="text-xs font-semibold text-emerald-300">BOM Drop Zone</div>
                  <div className="text-[11px] text-slate-400">.xlsx / .csv / .tsv</div>
                </div>
                <div
                  id="dropZoneSchematic"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => void handleExplicitZoneDrop(e, 'schematic')}
                  className="rounded-xl border-2 border-dashed border-cyan-500/60 bg-cyan-950/25 p-5 text-center space-y-1 hover:bg-cyan-900/35"
                >
                  <div className="text-xs font-semibold text-cyan-300">Schematic PDF</div>
                  <div className="text-[11px] text-slate-400">Always load as Schematic</div>
                </div>
                <div
                  id="dropZonePba"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => void handleExplicitZoneDrop(e, 'pba')}
                  className="rounded-xl border-2 border-dashed border-amber-500/60 bg-amber-950/25 p-5 text-center space-y-1 hover:bg-amber-900/35"
                >
                  <div className="text-xs font-semibold text-amber-300">PBA / Assembly PDF</div>
                  <div className="text-[11px] text-slate-400">Always load as PBA Drawing</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <AuditReportModal />
      <ColumnMappingDrawer />
      <DnpVerifierModal />
      <BomCompareModal />

      {exportNotice && (
        <div
          id="ecadExportNotice"
          role="alert"
          className={`fixed bottom-3 right-3 z-[60] max-w-md rounded-lg border px-3 py-2 text-xs shadow-2xl flex items-start gap-2 ${
            exportNotice.tone === 'error'
              ? 'bg-rose-950/95 border-rose-500/60 text-rose-100'
              : exportNotice.tone === 'warning'
                ? 'bg-amber-950/95 border-amber-500/60 text-amber-100'
                : 'bg-slate-900/95 border-cyan-500/50 text-cyan-100'
          }`}
        >
          <span className="flex-1 break-words">{exportNotice.message}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            aria-label="Dismiss export notice"
            className="text-[11px] px-1.5 py-0.5 rounded bg-black/25 hover:bg-black/40 shrink-0"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
