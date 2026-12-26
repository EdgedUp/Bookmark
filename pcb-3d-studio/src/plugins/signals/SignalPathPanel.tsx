import { useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  analyzeSignals,
  compareNetPair,
  formatResistance,
  serializeSignalReportCsv,
} from './signalAnalyzer';

export interface SignalPathPanelProps {
  boardName: string;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: NetSummary[];
  pins: PinSummary[];
  geometryIndex: GeometryIndex | null;
  onHighlightAndFocusNet: (netId: string, netName: string) => void;
  onToast: (msg: string) => void;
}

type SortKey = 'length' | 'resistance' | 'delay' | 'vias' | 'name';

export function SignalPathPanel({
  boardName,
  ipcGeometry,
  ipcStackup,
  nets,
  pins,
  geometryIndex,
  onHighlightAndFocusNet,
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

  const result = useMemo(
    () =>
      analyzeSignals(ipcGeometry, ipcStackup, nets, pins, geometryIndex, {
        defaultCopperOz,
        defaultEr,
        temperatureC,
      }),
    [defaultCopperOz, defaultEr, geometryIndex, ipcGeometry, ipcStackup, nets, pins, temperatureC],
  );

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

  return (
    <div id="signalPathPanel" className="flex h-full flex-col overflow-hidden text-xs">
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

        <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
          <div className="rounded bg-slate-900/80 px-1.5 py-1">
            <div className="text-[9px] text-slate-400">Total Length</div>
            <div className="text-slate-100">{result.totalTraceLengthMm.toFixed(1)} mm</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1.5 py-1">
            <div className="text-[9px] text-slate-400">Vias</div>
            <div className="text-slate-100">{result.totalVias}</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1.5 py-1">
            <div className="text-[9px] text-slate-400">Diff Pairs</div>
            <div className="text-cyan-300">{result.diffPairs.length}</div>
          </div>
        </div>

        {result.isEstimated && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">
            GLB-only mode: showing MST pin-span estimates. Load an IPC-2581 XML/CVG file for exact trace lengths and vias.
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
                    {n.netName} ({n.totalLengthMm.toFixed(1)} mm)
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
                    {n.netName} ({n.totalLengthMm.toFixed(1)} mm)
                  </option>
                ))}
              </select>
            </div>
            {manualComparison && (
              <div className="font-mono text-[10px] text-cyan-200">
                ΔL = {Math.abs(manualComparison.deltaLengthMm).toFixed(3)} mm · Δt ={' '}
                {Math.abs(manualComparison.deltaDelayPs).toFixed(2)} ps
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
                      <span className="shrink-0 font-mono text-[10px] text-cyan-300">
                        {m.totalLengthMm.toFixed(2)} mm
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                      <span>
                        {formatResistance(m.dcResistanceOhm)} · {m.propDelayPs.toFixed(1)} ps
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
