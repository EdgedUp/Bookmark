import React, { useEffect, useRef, useState } from 'react';
import { TopToolbar } from './components/TopToolbar';
import { BomTable } from './components/BomTable';
import { DrawingViewer } from './components/DrawingViewer';
import { AuditReportModal } from './components/AuditReportModal';
import { ColumnMappingDrawer } from './components/ColumnMappingDrawer';
import { DnpVerifierModal } from './components/DnpVerifierModal';
import { BomCompareModal } from './components/BomCompareModal';
import { useCrossProbeStore } from './store/useCrossProbeStore';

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
  const [bomWidthPct, setBomWidthPct] = useState(32);
  const [schHeightPct, setSchHeightPct] = useState(50);
  const [dragAxis, setDragAxis] = useState<'x' | 'y' | null>(null);
  const [dropActive, setDropActive] = useState(false);

  // Restore last air-gapped session on launch
  useEffect(() => {
    void restoreFromIndexedDb();
  }, [restoreFromIndexedDb]);

  // Global keyboard shortcuts: Ctrl+F, Esc, [ / ], Alt+Left / Alt+Right
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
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
    setDropActive(false);
    const files = Array.from(e.dataTransfer.files);
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        await loadBomFile(f);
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

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(e) => void handleGlobalDrop(e)}
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
    >
      <TopToolbar />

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

      <main className="flex-1 flex min-h-0 relative">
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
          <div className="absolute inset-0 z-50 bg-cyan-950/70 border-2 border-dashed border-cyan-400 flex items-center justify-center pointer-events-none">
            <div className="bg-slate-900 px-6 py-4 rounded-xl border border-cyan-500/50 text-sm font-semibold text-cyan-200 shadow-2xl">
              Drop BOM (.csv/.xlsx), Schematic PDF, or PBA Drawing PDF
            </div>
          </div>
        )}
      </main>

      <AuditReportModal />
      <ColumnMappingDrawer />
      <DnpVerifierModal />
      <BomCompareModal />
    </div>
  );
}

export default App;
