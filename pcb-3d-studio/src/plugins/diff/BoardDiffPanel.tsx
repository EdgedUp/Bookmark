import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardPlus, Download, GitCompare, Sparkles, Upload } from 'lucide-react';
import { BUNDLED_SAMPLES, type BundledSample } from '../../core/samples';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { serializeDiffReportCsv, type BoardDiffReport } from './boardDiffEngine';

export interface BoardDiffPanelProps {
  revAName: string;
  hasRevA: boolean;
  running: boolean;
  report: BoardDiffReport | null;
  highlight3d: boolean;
  onRunDiffWithXml: (revBName: string, revBXml: string) => void;
  onRunDiffWithSample: (sample: BundledSample) => void;
  onSimulateRevB: () => void;
  onToggleHighlight3d: (on: boolean) => void;
  onFocusRefDes: (refDes: string) => void;
  onCreateEcoFinding?: (report: BoardDiffReport) => void;
  onToast: (msg: string) => void;
}

export function BoardDiffPanel({
  revAName,
  hasRevA,
  running,
  report,
  highlight3d,
  onRunDiffWithXml,
  onRunDiffWithSample,
  onSimulateRevB,
  onToggleHighlight3d,
  onFocusRefDes,
  onCreateEcoFinding,
  onToast,
}: BoardDiffPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [diffIdx, setDiffIdx] = useState(0);
  const [selectedLayerIdx, setSelectedLayerIdx] = useState(0);
  const [rasterOpacity, setRasterOpacity] = useState(1);
  const [blinkActive, setBlinkActive] = useState(false);
  const [blinkPhase, setBlinkPhase] = useState(true);

  useEffect(() => {
    setSelectedLayerIdx(0);
  }, [report]);

  useEffect(() => {
    if (!blinkActive) {
      setBlinkPhase(true);
      return;
    }
    const id = window.setInterval(() => setBlinkPhase((p) => !p), 550);
    return () => window.clearInterval(id);
  }, [blinkActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const raster = report?.layerRasters[selectedLayerIdx];
    if (!canvas || !raster) return;
    canvas.width = raster.width;
    canvas.height = raster.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const copy = new Uint8ClampedArray(raster.rgba);
    ctx.putImageData(new ImageData(copy, raster.width, raster.height), 0, 0);
  }, [report, selectedLayerIdx]);

  const activeRaster = report?.layerRasters[selectedLayerIdx] ?? null;

  const handleFile = async (file: File) => {
    try {
      const xml = await file.text();
      onRunDiffWithXml(file.name.replace(/\.(xml|cvg)$/i, ''), xml);
    } catch (err) {
      onToast(`Failed to read Rev B file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const stem = safeFileStem(revAName);
    downloadTextFile(serializeDiffReportCsv(report), `${stem}-eco-diff.csv`, 'text/csv;charset=utf-8');
    onToast(`Exported ${stem}-eco-diff.csv`);
  };

  const handleExportJson = () => {
    if (!report) return;
    const stem = safeFileStem(revAName);
    const lite = {
      ...report,
      layerRasters: report.layerRasters.map(({ rgba: _rgba, ...meta }) => meta),
    };
    downloadTextFile(JSON.stringify(lite, null, 2), `${stem}-eco-diff.json`, 'application/json;charset=utf-8');
    onToast(`Exported ${stem}-eco-diff.json`);
  };

  return (
    <div id="boardDiffPanel" className="flex h-full flex-col overflow-hidden text-xs">
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <GitCompare className="h-3.5 w-3.5" />
            <span>Dual-Board Visual Diff</span>
          </div>
          {report && (
            <div className="flex gap-1">
              {onCreateEcoFinding && (
                <button
                  id="diffSendToReviewBtn"
                  type="button"
                  onClick={() => onCreateEcoFinding(report)}
                  className="inline-flex items-center gap-0.5 rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-900/70"
                  title="Send changed parts and nets to Design Review"
                >
                  <ClipboardPlus className="h-2.5 w-2.5" /> Review
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> JSON
              </button>
            </div>
          )}
        </div>

        <div className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1 text-[10px]">
          <span className="text-slate-400">Rev A (Loaded): </span>
          <span className="font-mono text-slate-100">{revAName || 'Load an IPC-2581 board'}</span>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xml,.cvg"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={!hasRevA || running}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700 disabled:opacity-40"
          >
            <Upload className="h-3 w-3" /> Compare Rev B File
          </button>
          <button
            id="diffSimulateRevBBtn"
            type="button"
            disabled={!hasRevA || running}
            onClick={onSimulateRevB}
            className="inline-flex items-center gap-1 rounded border border-emerald-600/60 bg-emerald-950/40 px-2 py-1 text-[10px] font-medium text-emerald-200 hover:bg-emerald-900/50 disabled:opacity-40"
          >
            <Sparkles className="h-3 w-3" />
            {running ? 'Diffing...' : 'Simulate Rev B Demo'}
          </button>
        </div>

        <select
          aria-label="Compare against bundled sample"
          disabled={!hasRevA || running}
          defaultValue=""
          onChange={(e) => {
            const found = BUNDLED_SAMPLES.find((s) => s.id === e.target.value);
            if (found) onRunDiffWithSample(found);
            e.target.value = '';
          }}
          className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-40"
        >
          <option value="">Or compare vs bundled sample...</option>
          {BUNDLED_SAMPLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.format}{s.sizeLabel ? `, ${s.sizeLabel}` : ''})
            </option>
          ))}
        </select>

        {!hasRevA && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">
            Load an IPC-2581 XML/CVG file as Rev A to run visual &amp; structural diffs.
          </div>
        )}
      </div>

      {/* Results */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2.5">
        {report && (
          <>
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded border border-emerald-700/40 bg-emerald-950/20 p-1">
                <div className="text-[9px] text-emerald-300">BOM +/−/Δ</div>
                <div className="text-slate-100">
                  +{report.summary.bomAdded}/−{report.summary.bomRemoved}/Δ{report.summary.bomModified}
                </div>
              </div>
              <div className="rounded border border-cyan-700/40 bg-cyan-950/20 p-1">
                <div className="text-[9px] text-cyan-300">Nets +/−/Δ</div>
                <div className="text-slate-100">
                  +{report.summary.netsAdded}/−{report.summary.netsRemoved}/Δ{report.summary.netsModified}
                </div>
              </div>
              <div className="rounded border border-slate-700 bg-slate-900 p-1">
                <div className="text-[9px] text-slate-400">Elapsed</div>
                <div className="text-slate-100">{report.elapsedMs} ms</div>
              </div>
            </div>

            {report.layerRasters.length > 0 && (
              <div className="space-y-1.5 rounded border border-slate-800 bg-slate-900/70 p-2">
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label="Diff copper layer"
                    value={selectedLayerIdx}
                    onChange={(e) => setSelectedLayerIdx(Number(e.target.value))}
                    className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-100"
                  >
                    {report.layerRasters.map((r, i) => (
                      <option key={r.layerName} value={i}>
                        {r.layerName} (+{r.addedPixels} / −{r.removedPixels} px)
                      </option>
                    ))}
                  </select>
                  <button
                    id="diffHighlight3dBtn"
                    type="button"
                    aria-pressed={highlight3d}
                    onClick={() => onToggleHighlight3d(!highlight3d)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                      highlight3d
                        ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                        : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {highlight3d ? '3D Deltas: ON' : 'Highlight Deltas in 3D'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <label className="flex flex-1 items-center gap-1.5 text-slate-400">
                    <span>Opacity</span>
                    <input
                      id="diffRasterOpacity"
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={rasterOpacity}
                      onChange={(e) => setRasterOpacity(Number(e.target.value))}
                      className="flex-1 accent-cyan-500"
                    />
                    <span className="w-8 text-right font-mono text-slate-300">
                      {Math.round(rasterOpacity * 100)}%
                    </span>
                  </label>
                  <button
                    id="diffBlinkBtn"
                    type="button"
                    aria-pressed={blinkActive}
                    onClick={() => setBlinkActive((b) => !b)}
                    className={`rounded border px-1.5 py-0.5 text-[9px] font-medium ${
                      blinkActive
                        ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {blinkActive ? 'Blink: ON' : 'Blink'}
                  </button>
                </div>

                <canvas
                  id="boardDiffCanvas"
                  ref={canvasRef}
                  data-added-pixels={activeRaster?.addedPixels ?? 0}
                  data-removed-pixels={activeRaster?.removedPixels ?? 0}
                  style={{ opacity: blinkPhase ? rasterOpacity : 0.12 }}
                  className="aspect-square w-full rounded border border-slate-700 bg-slate-950 transition-opacity duration-150"
                />

                <div className="flex items-center justify-between text-[9px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> Added (Rev B)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" /> Removed (Rev A)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-500" /> Unchanged
                  </span>
                </div>
              </div>
            )}

            {report.bomDeltas.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    BOM Deltas ({report.bomDeltas.length})
                  </span>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        const next = (diffIdx - 1 + report.bomDeltas.length) % report.bomDeltas.length;
                        setDiffIdx(next);
                        onFocusRefDes(report.bomDeltas[next].refDes);
                      }}
                      className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:bg-slate-700"
                      title="Previous diff component"
                      aria-label="Previous diff component"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <span className="font-mono text-slate-400">
                      {Math.min(diffIdx + 1, report.bomDeltas.length)}/{report.bomDeltas.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = (diffIdx + 1) % report.bomDeltas.length;
                        setDiffIdx(next);
                        onFocusRefDes(report.bomDeltas[next].refDes);
                      }}
                      className="rounded border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:bg-slate-700"
                      title="Next diff component"
                      aria-label="Next diff component"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                {report.bomDeltas.map((d, i) => (
                  <button
                    key={`${d.status}:${d.refDes}`}
                    type="button"
                    onClick={() => { setDiffIdx(i); onFocusRefDes(d.refDes); }}
                    className={`flex w-full items-start justify-between gap-2 rounded border px-2 py-1 text-left text-[10px] ${
                      i === diffIdx ? 'ring-1 ring-cyan-400 ' : ''
                    }${
                      d.status === 'added'
                        ? 'border-emerald-700/50 bg-emerald-950/20 text-emerald-200'
                        : d.status === 'removed'
                          ? 'border-rose-700/50 bg-rose-950/20 text-rose-200'
                          : 'border-amber-700/50 bg-amber-950/20 text-amber-200'
                    }`}
                  >
                    <span className="font-mono font-semibold">{d.refDes}</span>
                    <span className="truncate text-slate-200">{d.detail}</span>
                  </button>
                ))}
              </div>
            )}

            {report.netDeltas.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Netlist Deltas ({report.netDeltas.length})
                </div>
                {report.netDeltas.map((n) => (
                  <div
                    key={`${n.status}:${n.netName}`}
                    className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1 font-mono text-[10px]"
                  >
                    <span className="font-semibold text-slate-100">{n.netName}</span>{' '}
                    <span className="text-slate-400">({n.status})</span>
                    {n.addedPins.length > 0 && (
                      <div className="text-emerald-300">+ {n.addedPins.join(', ')}</div>
                    )}
                    {n.removedPins.length > 0 && (
                      <div className="text-rose-300">− {n.removedPins.join(', ')}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {report.stackupDeltas.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Stackup Deltas ({report.stackupDeltas.length})
                </div>
                {report.stackupDeltas.map((s) => (
                  <div
                    key={`${s.status}:${s.layerName}`}
                    className={`flex items-start justify-between gap-2 rounded border px-2 py-1 text-[10px] ${
                      s.status === 'added'
                        ? 'border-emerald-700/50 bg-emerald-950/20 text-emerald-200'
                        : s.status === 'removed'
                          ? 'border-rose-700/50 bg-rose-950/20 text-rose-200'
                          : 'border-amber-700/50 bg-amber-950/20 text-amber-200'
                    }`}
                  >
                    <span className="font-mono font-semibold">{s.layerName}</span>
                    <span className="truncate text-slate-200">{s.detail}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
