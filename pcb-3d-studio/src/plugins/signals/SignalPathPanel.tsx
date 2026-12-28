import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, ChevronRight, ClipboardPlus, Download, MapPin, Search } from 'lucide-react';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  analyzeSignals,
  compareNetPair,
  formatResistance,
  serializePlaneCrossingsCsv,
  serializeSignalReportCsv,
  type PlaneSplitCrossing,
  type SignalAnalysisResult,
} from './signalAnalyzer';
import { useViewerStore } from '../../state/viewerStore';
import {
  SignalsRequestTracker,
  type SignalsBoardStamp, type SignalsWorkerResponse,
} from './signalsWorkerCore';

export interface SignalPathPanelProps {
  boardName: string;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: NetSummary[];
  pins: PinSummary[];
  geometryIndex: GeometryIndex | null;
  onHighlightAndFocusNet: (netId: string, netName: string) => void;
  onFocusCrossing?: (netId: string, netName: string, xMm: number, yMm: number, refPlaneLayer: string) => void;
  onCrossingsChange?: (crossings: PlaneSplitCrossing[]) => void;
  showCrossingPins?: boolean;
  onToggleCrossingPins?: (on: boolean) => void;
  onCreateCrossingFinding?: (crossing: PlaneSplitCrossing) => void;
  onIsolateLayer?: (layerName: string) => void;
  onSliceAtCrossing?: (crossing: PlaneSplitCrossing) => void;
  onToast: (msg: string) => void;
}

type SortKey = 'length' | 'resistance' | 'delay' | 'vias' | 'name';

const EMPTY_RESULT: SignalAnalysisResult = {
  nets: [],
  diffPairs: [],
  planeCrossings: [],
  totalTraceLengthMm: 0,
  totalVias: 0,
  isEstimated: false,
};

export function SignalPathPanel({
  boardName,
  ipcGeometry,
  ipcStackup,
  nets,
  pins,
  geometryIndex,
  onHighlightAndFocusNet,
  onFocusCrossing,
  onCrossingsChange,
  showCrossingPins = false,
  onToggleCrossingPins,
  onCreateCrossingFinding,
  onIsolateLayer,
  onSliceAtCrossing,
  onToast,
}: SignalPathPanelProps) {
  const [defaultCopperOz, setDefaultCopperOz] = useState(1);
  const [defaultEr, setDefaultEr] = useState(4.2);
  const [temperatureC, setTemperatureC] = useState(25);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('length');
  const [expandedNetId, setExpandedNetId] = useState<string | null>(null);
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');
  const [activeCrossingIdx, setActiveCrossingIdx] = useState<number>(-1);
  const [result, setResult] = useState<SignalAnalysisResult>(EMPTY_RESULT);
  const workerRef = useRef<Worker | null>(null);
  const trackerRef = useRef(new SignalsRequestTracker());
  const geometryRef = useRef<IpcBoardGeometry | null>(null);
  const geometryVersionRef = useRef(0);
  const sessionId = useViewerStore((s) => s.session.id);
  const contentHash = useViewerStore((s) => s.session.contentHash);

  useEffect(() => {
    onCrossingsChange?.(result.planeCrossings);
  }, [onCrossingsChange, result.planeCrossings]);

  useEffect(() => {
    const options = { defaultCopperOz, defaultEr, temperatureC };
    const hasTraces = Boolean(ipcGeometry && ipcGeometry.traces.length > 0);
    if (!hasTraces) {
      setResult(analyzeSignals(ipcGeometry, ipcStackup, nets, pins, geometryIndex, options));
      return;
    }
    if (geometryRef.current !== ipcGeometry) {
      geometryRef.current = ipcGeometry;
      geometryVersionRef.current += 1;
    }
    const stamp: SignalsBoardStamp = {
      sessionId, contentHash, geometryVersion: geometryVersionRef.current,
    };
    const reqId = trackerRef.current.next('analyzeAll');
    const runSyncFallback = () => {
      if (!trackerRef.current.accept(
        { kind: 'analyzeAll', requestId: reqId, stamp }, stamp)) return;
      setResult(analyzeSignals(ipcGeometry, ipcStackup, nets, pins, null, options));
    };
    try {
      if (!workerRef.current) {
        workerRef.current = new Worker(new URL('./signals.worker.ts', import.meta.url), {
          type: 'module',
        });
      }
      const w = workerRef.current;
      const onMessage = (ev: MessageEvent<SignalsWorkerResponse>) => {
        if (!trackerRef.current.accept(ev.data, stamp)) return;
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
        if (ev.data.kind === 'analyzeAll' && ev.data.result) setResult(ev.data.result);
        else runSyncFallback();
      };
      const onError = () => {
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
        runSyncFallback();
      };
      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      w.postMessage({
        kind: 'analyzeAll', requestId: reqId, stamp,
        ipcGeometry, ipcStackup, nets, pins, options,
      });
      return () => {
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
      };
    } catch {
      runSyncFallback();
    }
  }, [contentHash, defaultCopperOz, defaultEr, geometryIndex, ipcGeometry, ipcStackup, nets, pins, sessionId, temperatureC]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const filteredNets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = result.nets.filter(
      (n) => !q || n.netName.toLowerCase().includes(q) || n.netId.toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.netName.localeCompare(b.netName);
        case 'resistance':
          return b.dcResistanceOhm - a.dcResistanceOhm;
        case 'delay':
          return b.propDelayPs - a.propDelayPs;
        case 'vias':
          return b.viaCount - a.viaCount;
        case 'length':
        default:
          return b.totalLengthMm - a.totalLengthMm;
      }
    });
  }, [query, result.nets, sortKey]);

  const manualComparison = useMemo(() => {
    if (!pairA || !pairB || pairA === pairB) return null;
    const a = result.nets.find((n) => n.netId === pairA);
    const b = result.nets.find((n) => n.netId === pairB);
    if (!a || !b) return null;
    return compareNetPair(`${a.netName} vs ${b.netName}`, a, b);
  }, [pairA, pairB, result.nets]);

  const handleExport = () => {
    const stem = safeFileStem(boardName);
    downloadTextFile(serializeSignalReportCsv(result), `${stem}-signals.csv`, 'text/csv;charset=utf-8');
    onToast(`Exported ${stem}-signals.csv (${result.nets.length} nets)`);
  };

  const handleExportCrossingsCsv = () => {
    const stem = safeFileStem(boardName);
    downloadTextFile(serializePlaneCrossingsCsv(result.planeCrossings), `${stem}-plane-crossings.csv`, 'text/csv;charset=utf-8');
    onToast(`Exported ${stem}-plane-crossings.csv (${result.planeCrossings.length} crossings)`);
  };

  const handleExportCrossingsJson = () => {
    const stem = safeFileStem(boardName);
    downloadTextFile(JSON.stringify(result.planeCrossings, null, 2), `${stem}-plane-crossings.json`, 'application/json;charset=utf-8');
    onToast(`Exported ${stem}-plane-crossings.json`);
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
    const list = result.planeCrossings;
    if (list.length === 0) return;
    const key = e.key.toLowerCase();
    if (key === 'j' || key === 'k') {
      e.preventDefault();
      const next =
        activeCrossingIdx < 0
          ? 0
          : (activeCrossingIdx + (key === 'j' ? 1 : -1) + list.length) % list.length;
      setActiveCrossingIdx(next);
      const c = list[next];
      onFocusCrossing?.(c.netId, c.netName, c.xMm, c.yMm, c.refPlaneLayer);
    } else if (key === 'l' && onIsolateLayer && activeCrossingIdx >= 0 && list[activeCrossingIdx]) {
      e.preventDefault();
      onIsolateLayer(list[activeCrossingIdx].refPlaneLayer);
    } else if (key === 's' && onSliceAtCrossing && activeCrossingIdx >= 0 && list[activeCrossingIdx]) {
      e.preventDefault();
      onSliceAtCrossing(list[activeCrossingIdx]);
    }
  };

  return (
    <div
      id="signalPathPanel"
      tabIndex={0}
      onKeyDown={handlePanelKeyDown}
      aria-label="Signal path and trace length. Press J or K to step crossings, L to isolate ref plane, S to slice."
      className="flex h-full flex-col overflow-hidden text-xs focus:outline-none"
    >
      {/* Header & physics controls */}
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <Activity className="h-3.5 w-3.5" />
            <span>Signal-Path &amp; Trace Length</span>
          </div>
          <button
            id="signalExportCsvBtn"
            type="button"
            disabled={result.nets.length === 0}
            onClick={handleExport}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-40"
          >
            <Download className="h-3 w-3" /> CSV
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>Cu Default (oz)</span>
            <input
              type="number"
              min={0.5}
              max={6}
              step={0.5}
              value={defaultCopperOz}
              onChange={(e) => setDefaultCopperOz(Math.max(0.25, Number(e.target.value) || 1))}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>FR-4 εr</span>
            <input
              type="number"
              min={2}
              max={10}
              step={0.1}
              value={defaultEr}
              onChange={(e) => setDefaultEr(Math.max(1.5, Number(e.target.value) || 4.2))}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>Temp (°C)</span>
            <input
              type="number"
              min={-55}
              max={150}
              step={5}
              value={temperatureC}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') return;
                const v = Number(raw);
                if (Number.isFinite(v)) setTemperatureC(Math.max(-55, Math.min(150, v)));
              }}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Total Copper (upper bound)</div>
            <div className="text-slate-100">{result.totalTraceLengthMm.toFixed(1)} mm</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Vias</div>
            <div className="text-slate-100">{result.totalVias}</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Diff Pairs</div>
            <div className="text-cyan-300">{result.diffPairs.length}</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Plane Splits</div>
            <div className={result.planeCrossings.length > 0 ? 'text-amber-300' : 'text-emerald-300'}>
              {result.planeCrossings.length}
            </div>
          </div>
        </div>

        {result.isEstimated && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">
            {result.source === 'ipc-total-copper'
              ? 'IPC-2581 total copper: length, DC resistance, and propagation delay are series-sum upper bounds across all net segments (not pin-to-pin path).'
              : 'GLB-only mode: showing MST pin-span estimates. Load an IPC-2581 XML/CVG file for copper segment data.'}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter nets..."
              className="w-full rounded border border-slate-700 bg-slate-900 py-1 pl-6 pr-2 text-[11px] text-slate-100"
            />
          </div>
          <select
            aria-label="Sort nets by"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] text-slate-200"
          >
            <option value="length">Length</option>
            <option value="resistance">R (DC)</option>
            <option value="delay">Delay</option>
            <option value="vias">Vias</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {/* Scrollable net list & diff pair tools */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
        {result.diffPairs.length > 0 && (
          <div className="rounded border border-cyan-500/30 bg-cyan-950/15 p-2 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              Auto-Detected Differential Pairs
            </div>
            {result.diffPairs.slice(0, 6).map((p) => (
              <div key={p.pairKey} className="flex items-center justify-between gap-2 font-mono text-[10px]">
                <span className="truncate text-slate-200">{p.pairKey}</span>
                <span className={Math.abs(p.deltaLengthMm) > 0.5 ? 'text-amber-300' : 'text-emerald-300'}>
                  ΔL {Math.abs(p.deltaLengthMm).toFixed(3)} mm · Δt {Math.abs(p.deltaDelayPs).toFixed(1)} ps
                </span>
              </div>
            ))}
          </div>
        )}

        {result.planeCrossings.length > 0 && (
          <details className="rounded border border-amber-600/40 bg-amber-950/15 p-2" open>
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> Ref-Plane Split / Void Crossings ({result.planeCrossings.length})
              </span>
            </summary>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {onToggleCrossingPins && (
                <button
                  id="signalCrossingPinsToggleBtn"
                  type="button"
                  aria-pressed={showCrossingPins}
                  onClick={() => onToggleCrossingPins(!showCrossingPins)}
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-medium ${
                    showCrossingPins
                      ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <MapPin className="h-2.5 w-2.5" /> {showCrossingPins ? 'Pins: ON' : '3D Pins'}
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCrossingsCsv}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> CSV
              </button>
              <button
                type="button"
                onClick={handleExportCrossingsJson}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> JSON
              </button>
              <span className="ml-auto font-mono text-[9px] text-slate-500">J/K · L · S</span>
            </div>
            <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
              {result.planeCrossings.slice(0, 40).map((c, idx) => (
                <div
                  key={`${c.netId}-${c.signalLayer}-${c.refPlaneLayer}-${idx}`}
                  className={`flex items-center gap-1 rounded border bg-slate-950/60 px-2 py-1 text-[10px] ${
                    idx === activeCrossingIdx ? 'border-cyan-400 ring-1 ring-cyan-400/50' : 'border-amber-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCrossingIdx(idx);
                      onFocusCrossing?.(c.netId, c.netName, c.xMm, c.yMm, c.refPlaneLayer);
                    }}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 text-left hover:text-amber-200"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        {c.isDiffPair && (
                          <span className="rounded bg-cyan-900/70 px-1 text-[9px] font-semibold text-cyan-200">
                            DIFF
                          </span>
                        )}
                        <span className="truncate font-mono font-semibold text-slate-100">{c.netName}</span>
                      </div>
                      <div className="font-mono text-[9px] text-slate-400">
                        {c.signalLayer} → {c.refPlaneLayer} ({c.xMm.toFixed(1)}, {c.yMm.toFixed(1)} mm)
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-amber-900/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-200">
                      {c.reason === 'cutout-void' ? 'Void' : 'Split'}
                    </span>
                  </button>
                  {onCreateCrossingFinding && (
                    <button
                      type="button"
                      onClick={() => onCreateCrossingFinding(c)}
                      title="Draft Design Review finding"
                      className="shrink-0 rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-900/70"
                    >
                      <ClipboardPlus className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}

        {/* Manual comparator */}
        {result.nets.length >= 2 && (
          <div className="rounded border border-slate-800 bg-slate-900/60 p-2 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Manual Skew Comparator
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="Compare Net A"
                value={pairA}
                onChange={(e) => setPairA(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="">Net A...</option>
                {result.nets.map((n) => (
                  <option key={n.netId} value={n.netId}>
                    {n.netName} (≤ {n.totalLengthMm.toFixed(1)} mm)
                  </option>
                ))}
              </select>
              <select
                aria-label="Compare Net B"
                value={pairB}
                onChange={(e) => setPairB(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="">Net B...</option>
                {result.nets.map((n) => (
                  <option key={n.netId} value={n.netId}>
                    {n.netName} (≤ {n.totalLengthMm.toFixed(1)} mm)
                  </option>
                ))}
              </select>
            </div>
            {manualComparison && (
              <div className="font-mono text-[10px] text-cyan-200" title="Total-copper series-sum upper-bound difference (not pin-to-pin skew)">
                ΔL ≈ {Math.abs(manualComparison.deltaLengthMm).toFixed(3)} mm · Δt ≈{' '}
                {Math.abs(manualComparison.deltaDelayPs).toFixed(2)} ps (total copper)
              </div>
            )}
          </div>
        )}

        {/* Per-net metrics */}
        <div className="space-y-1">
          {filteredNets.map((m) => {
            const expanded = expandedNetId === m.netId;
            return (
              <div
                key={m.netId}
                data-signal-net={m.netName}
                className="rounded border border-slate-800 bg-slate-900/75"
              >
                <div className="flex items-center gap-1 px-2 py-1.5">
                  <button
                    type="button"
                    aria-label={expanded ? 'Collapse layers' : 'Expand layers'}
                    onClick={() => setExpandedNetId(expanded ? null : m.netId)}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                  >
                    {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onHighlightAndFocusNet(m.netId, m.netName)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
                        {m.netName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-cyan-300" title="Total copper upper bound (not pin-to-pin path)">
                        ≤ {m.totalLengthMm.toFixed(2)} mm
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                      <span title="Upper-bound series-sum estimate">
                        ≤ {formatResistance(m.dcResistanceOhm)} · ≤ {m.propDelayPs.toFixed(1)} ps
                      </span>
                      <span>
                        {m.viaCount} via{m.viaCount === 1 ? '' : 's'} · {m.segmentCount} seg
                      </span>
                    </div>
                  </button>
                </div>
                {expanded && m.perLayer.length > 0 && (
                  <div className="border-t border-slate-800 bg-slate-950/60 px-2.5 py-1.5 space-y-1">
                    {m.perLayer.map((l) => {
                      const pct = m.totalLengthMm > 0 ? (l.lengthMm / m.totalLengthMm) * 100 : 0;
                      return (
                        <div key={l.layerName} className="space-y-0.5 text-[10px]">
                          <div className="flex justify-between font-mono">
                            <span className="truncate text-slate-300">
                              {l.layerName} ({l.copperOz.toFixed(1)} oz)
                            </span>
                            <span className="text-slate-200">
                              {l.lengthMm.toFixed(2)} mm · {formatResistance(l.resistanceOhm)}
                            </span>
                          </div>
                          <div className="h-1 overflow-hidden rounded bg-slate-800">
                            <div className="h-full bg-cyan-500" style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
