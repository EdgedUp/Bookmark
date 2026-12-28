import { useMemo, useState } from 'react';
import { copyResultToast, copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { Copy, Download, Magnet, Pin, Ruler, ShieldCheck, Trash2 } from 'lucide-react';
import type { GeometryBox, GeometryIndex } from '../../core/geometryIndex';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import type { SpatialIndex } from '../../core/spatialIndex';
import { serializeMeasurementsCsv } from '../bom/bomExport';
import {
  computeMinNetClearanceMm,
  findNearestClearances,
  formatDistance,
  type MeasureUnit,
  type MeasurementResult,
  type NetClearanceResult,
  type SnapFeature,
  type SnapKind,
} from './measureMath';

export interface MeasurePanelProps {
  measureMode: boolean;
  unit: MeasureUnit;
  startId: string | null;
  endId: string | null;
  hoveredId: string | null;
  selectedId: string | null;
  activeMeasurement: MeasurementResult | null;
  savedMeasurements: MeasurementResult[];
  snapFilter: SnapKind;
  snapIndex: SpatialIndex<SnapFeature> | null;
  geometryIndex?: GeometryIndex | null;
  pins?: readonly PinSummary[];
  nets?: readonly NetSummary[];
  resolveBox: (id: string) => GeometryBox | null;
  onToggleMode: () => void;
  onChangeUnit: (unit: MeasureUnit) => void;
  onChangeSnapFilter: (filter: SnapKind) => void;
  onSetPointA: (id: string, box?: GeometryBox) => void;
  onSetPointB: (id: string, box?: GeometryBox) => void;
  onMeasureToFeature: (fromId: string, toFeature: SnapFeature) => void;
  onResetCurrent: () => void;
  onFocusPair: (m: MeasurementResult) => void;
  onFocusClosestPair?: (fromId: string, toId: string) => void;
  onDeleteSaved: (id: string) => void;
  onClearAll: () => void;
  boardName: string;
  onToast?: (message: string) => void;
}

const SNAP_FILTERS: Array<{ id: SnapKind; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'component', label: 'Parts' },
  { id: 'pin', label: 'Pins' },
  { id: 'via', label: 'Vias' },
];

export function MeasurePanel({
  measureMode,
  unit,
  startId,
  endId,
  hoveredId,
  selectedId,
  activeMeasurement,
  savedMeasurements,
  snapFilter,
  snapIndex,
  geometryIndex = null,
  pins = [],
  nets = [],
  resolveBox,
  onToggleMode,
  onChangeUnit,
  onChangeSnapFilter,
  onSetPointA,
  onSetPointB,
  onMeasureToFeature,
  onResetCurrent,
  onFocusPair,
  onFocusClosestPair,
  onDeleteSaved,
  onClearAll,
  boardName,
  onToast,
}: MeasurePanelProps) {
  const [thresholdMm, setThresholdMm] = useState(0.2);
  const [ptA, setPtA] = useState({ x: '0', y: '0' });
  const [ptB, setPtB] = useState({ x: '10', y: '0' });
  const [netA, setNetA] = useState('');
  const [netB, setNetB] = useState('');
  const [calloutNote, setCalloutNote] = useState('');
  const [pinnedIds, setPinnedIds] = useState<Record<string, string>>({});
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [copyErrorMsg, setCopyErrorMsg] = useState<string | null>(null);
  const netClearance: NetClearanceResult | null = useMemo(() => {
    if (!netA.trim() || !netB.trim()) return null;
    return computeMinNetClearanceMm(geometryIndex, pins, netA, netB);
  }, [geometryIndex, netA, netB, pins]);
  const pdx = (parseFloat(ptB.x) || 0) - (parseFloat(ptA.x) || 0);
  const pdy = (parseFloat(ptB.y) || 0) - (parseFloat(ptA.y) || 0);
  const pDist = Math.hypot(pdx, pdy);

  const anchorId = startId ?? selectedId;
  const nearestList = useMemo(() => {
    if (!anchorId || !snapIndex) return [];
    const box = resolveBox(anchorId);
    if (!box) return [];
    return findNearestClearances(anchorId, box, snapIndex, snapFilter, 5, thresholdMm);
  }, [anchorId, resolveBox, snapFilter, snapIndex, thresholdMm]);

  const handleExport = () => {
    const csv = serializeMeasurementsCsv(savedMeasurements);
    downloadTextFile(csv, `${safeFileStem(boardName || 'pcb')}-measurements.csv`, 'text/csv;charset=utf-8');
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          id="measureModeToggleBtn"
          type="button"
          aria-pressed={measureMode}
          onClick={onToggleMode}
          className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium ${
            measureMode
              ? 'border-amber-500 bg-amber-950/60 text-amber-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
        >
          <Ruler className="h-3.5 w-3.5" />
          {measureMode ? 'Measuring (Click A & B)' : 'Start Measurement'}
        </button>

        <div className="flex overflow-hidden rounded border border-slate-700 text-[11px]">
          <button
            id="measureUnitMmBtn"
            type="button"
            onClick={() => onChangeUnit('mm')}
            className={`px-2 py-0.5 font-mono ${unit === 'mm' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            mm
          </button>
          <button
            id="measureUnitMilBtn"
            type="button"
            onClick={() => onChangeUnit('mils')}
            className={`px-2 py-0.5 font-mono ${unit === 'mils' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            mil
          </button>
        </div>
      </div>

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-1.5 text-[11px]">
        <div className="font-semibold text-slate-200">Point-to-point (board XY, mm)</div>
        {([['A', ptA, setPtA], ['B', ptB, setPtB]] as const).map(([label, pt, setPt]) => (
          <div key={label} className="flex items-center gap-1.5">
            <span className="w-4 font-semibold">{label}</span>
            {(['x', 'y'] as const).map((axis) => (
              <input key={axis} aria-label={`Point ${label} ${axis}`} value={pt[axis]}
                onChange={(e) => setPt({ ...pt, [axis]: e.target.value })}
                className="w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]" />
            ))}
          </div>
        ))}
        <div className="font-mono text-cyan-200">
          ΔX {pdx.toFixed(3)} mm · ΔY {pdy.toFixed(3)} mm · Dist {pDist.toFixed(3)} mm ({(pDist / 0.0254).toFixed(1)} mil) · Angle {(Math.atan2(pdy, pdx) * 180 / Math.PI).toFixed(1)}°
        </div>
      </div>

      {/* Snap Filter */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
          <Magnet className="h-3 w-3 text-cyan-400" /> R-Tree Snap
        </span>
        <div className="flex gap-1">
          {SNAP_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              data-snap-filter={f.id}
              onClick={() => onChangeSnapFilter(f.id)}
              className={`rounded px-1.5 py-0.5 text-[10px] ${
                snapFilter === f.id
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {hoveredId && (
        <div className="flex items-center justify-between gap-2 rounded border border-cyan-700/40 bg-cyan-950/20 px-2 py-1 text-[10px]">
          <span className="truncate font-mono text-cyan-200">Snap: {hoveredId}</span>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => onSetPointA(hoveredId)}
              className="rounded bg-amber-600/80 px-1.5 py-0.5 font-mono text-[9px] text-white"
            >
              Set A
            </button>
            <button
              type="button"
              onClick={() => onSetPointB(hoveredId)}
              className="rounded bg-cyan-600/80 px-1.5 py-0.5 font-mono text-[9px] text-white"
            >
              Set B
            </button>
          </div>
        </div>
      )}

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-amber-300 font-semibold">Point A</span>
          <span className="font-mono text-slate-200 truncate max-w-[190px]">{startId || 'Click first pin/pad/part'}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-cyan-300 font-semibold">Point B</span>
          <span className="font-mono text-slate-200 truncate max-w-[190px]">{endId || 'Click second pin/pad/part'}</span>
        </div>
        {(startId || endId) && (
          <button
            type="button"
            onClick={onResetCurrent}
            className="mt-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700"
          >
            Reset Pair
          </button>
        )}
      </div>

      {activeMeasurement && (
        <div
          id="activeMeasurementCard"
          className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 space-y-1.5"
        >
          <div className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
            3D Center-to-Center Distance
          </div>
          <div className="font-mono text-xl font-bold text-slate-100">
            {formatDistance(activeMeasurement.euclideanMm, unit)}
          </div>
          <div className="grid grid-cols-3 gap-1.5 pt-1 font-mono text-[11px]">
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">ΔX</div>
              <div>{formatDistance(activeMeasurement.dxMm, unit)}</div>
            </div>
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">ΔY</div>
              <div>{formatDistance(activeMeasurement.dyMm, unit)}</div>
            </div>
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">ΔZ</div>
              <div>{formatDistance(activeMeasurement.dzMm, unit)}</div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">3D Clearance</div>
              <div className="text-emerald-300">{formatDistance(activeMeasurement.clearance3dMm, unit)}</div>
            </div>
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">XY Clearance</div>
              <div className="text-emerald-300">{formatDistance(activeMeasurement.clearanceXyMm, unit)}</div>
            </div>
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">Z-Height Clearance</div>
              <div className="text-cyan-300">{formatDistance(activeMeasurement.clearanceZMm, unit)}</div>
            </div>
          </div>
          <div className="text-[9px] text-slate-400">
            Uses live 3D model bounding boxes when glTF/STEP/procedural models are loaded.
          </div>
          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={calloutNote}
              onChange={(e) => setCalloutNote(e.target.value)}
              placeholder="Callout note (e.g. HV creepage check)"
              aria-label="Measurement callout note"
              className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-100 placeholder-slate-500"
            />
            <button
              type="button"
              data-testid="measure-pin-callout-btn"
              onClick={() => {
                setPinnedIds((prev) => ({ ...prev, [activeMeasurement.id]: calloutNote.trim() || 'Pinned callout' }));
                setCalloutNote('');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/60 bg-amber-900/60 px-2 py-0.5 text-[10px] font-medium text-amber-100 hover:bg-amber-800/70"
            >
              <Pin className="h-3 w-3" /> {pinnedIds[activeMeasurement.id] !== undefined ? 'Update' : 'Pin'}
            </button>
          </div>
        </div>
      )}

      {/* Nearest Min Clearance Panel */}
      <div id="minClearancePanel" className="rounded border border-slate-800 bg-slate-900/70 p-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
            Nearest Clearances
          </span>
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
            <span>Min</span>
            <input
              id="minClearanceThresholdInput"
              type="number"
              min={0.01}
              max={10}
              step={0.05}
              value={thresholdMm}
              onChange={(e) => setThresholdMm(Math.max(0.01, Number(e.target.value) || 0.2))}
              className="w-12 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[10px] text-slate-100"
            />
            <span>mm</span>
          </label>
        </div>
        {!anchorId ? (
          <div className="text-[10px] text-slate-500">
            Select a component, pin, or set Point A to inspect nearest neighbors.
          </div>
        ) : nearestList.length === 0 ? (
          <div className="text-[10px] text-slate-500">No neighboring features indexed for this filter.</div>
        ) : (
          <div className="space-y-1">
            {nearestList.map((n) => (
              <button
                key={n.feature.id}
                type="button"
                onClick={() => onMeasureToFeature(anchorId, n.feature)}
                className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1 text-left font-mono text-[10px] ${
                  n.belowThreshold
                    ? 'border-rose-500/50 bg-rose-950/30 text-rose-200 hover:bg-rose-950/50'
                    : 'border-slate-800 bg-slate-950/60 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <span className="truncate">
                  {n.feature.label}{' '}
                  <span className="text-[9px] uppercase text-slate-400">({n.feature.kind})</span>
                </span>
                <span className="shrink-0">
                  XY {formatDistance(n.clearanceXyMm, unit, unit === 'mils' ? 1 : 2)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            History ({savedMeasurements.length})
          </span>
          {savedMeasurements.length > 0 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const lines = savedMeasurements.map((m) => {
                    const note = pinnedIds[m.id] ? ` [${pinnedIds[m.id]}]` : '';
                    return `- ${m.label}: ${formatDistance(m.euclideanMm, unit)} (XY clr ${formatDistance(m.clearanceXyMm, unit)})${note}`;
                  });
                  void copyToClipboard(lines.join('\n')).then(
                    (res) => {
                      if (res.ok) {
                        setCopyErrorMsg(null);
                        setCopiedMsg(true);
                        window.setTimeout(() => setCopiedMsg(false), 1600);
                        return;
                      }
                      // Surface policy blocks (token-free reason) instead of
                      // silently doing nothing; inline message is the
                      // fallback when no toast host is wired.
                      const message = copyResultToast(res, '', 'Clipboard unavailable; measurements were not copied.');
                      setCopyErrorMsg(message);
                      onToast?.(message);
                    },
                    () => {
                      const message = 'Clipboard unavailable; measurements were not copied.';
                      setCopyErrorMsg(message);
                      onToast?.(message);
                    },
                  );
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
              >
                <Copy className="h-3 w-3" /> {copiedMsg ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
              >
                <Download className="h-3 w-3" /> CSV
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-950/60"
              >
                Clear
              </button>
            </div>
          )}
        </div>
        {copyErrorMsg && (
          <p role="status" className="mb-1 rounded border border-rose-500/40 bg-rose-950/30 px-2 py-1 text-[10px] text-rose-200">
            {copyErrorMsg}
          </p>
        )}
        <div className="space-y-1">
          {savedMeasurements.map((m) => {
            const note = pinnedIds[m.id];
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 hover:bg-slate-800/60 ${
                  note !== undefined ? 'border-amber-600/50 bg-amber-950/20' : 'border-slate-800 bg-slate-900/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onFocusPair(m)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 truncate font-mono text-[11px] font-semibold text-slate-100">
                    <span>{formatDistance(m.euclideanMm, unit)}</span>
                    {note !== undefined && (
                      <span className="truncate rounded border border-amber-600/60 bg-amber-950/70 px-1 text-[9px] font-normal text-amber-200">
                        {note}
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-400">{m.label}</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPinnedIds((prev) => {
                      const next = { ...prev };
                      if (next[m.id] !== undefined) delete next[m.id];
                      else next[m.id] = 'Pinned';
                      return next;
                    });
                  }}
                  className={`rounded p-1 hover:bg-slate-700 ${note !== undefined ? 'text-amber-300' : 'text-slate-500 hover:text-amber-200'}`}
                  aria-label={note !== undefined ? 'Unpin measurement' : 'Pin measurement'}
                >
                  <Pin className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSaved(m.id)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-700 hover:text-rose-300"
                  aria-label="Delete measurement"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {nets.length > 0 && (
        <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Net-to-Net Min Clearance</span>
          </div>
          <datalist id="measure-net-options">
            {nets.slice(0, 500).map((n) => (
              <option key={n.id} value={n.name} />
            ))}
          </datalist>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={netA}
              onChange={(e) => setNetA(e.target.value)}
              placeholder="Net A (e.g. +28V)"
              list="measure-net-options"
              aria-label="Net A for clearance"
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 placeholder-slate-500"
            />
            <input
              type="text"
              value={netB}
              onChange={(e) => setNetB(e.target.value)}
              placeholder="Net B (e.g. GND)"
              list="measure-net-options"
              aria-label="Net B for clearance"
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 placeholder-slate-500"
            />
          </div>
          {netClearance ? (
            <div className="rounded border border-emerald-700/40 bg-emerald-950/20 px-2 py-1.5 text-[11px] space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-300">Min XY / 3D gap:</span>
                <span className="font-mono font-semibold text-emerald-300">
                  {formatDistance(netClearance.minXyMm, unit)} / {formatDistance(netClearance.min3dMm, unit)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Closest pins: <span className="font-mono text-slate-200">{netClearance.fromPin} ↔ {netClearance.toPin}</span></span>
                <button
                  type="button"
                  onClick={() => {
                    if (onFocusClosestPair) {
                      onFocusClosestPair(netClearance.fromPinId, netClearance.toPinId);
                    } else {
                      onSetPointA(netClearance.fromPinId);
                      onSetPointB(netClearance.toPinId);
                    }
                  }}
                  className="rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-900/70"
                >
                  Show in 3D
                </button>
              </div>
            </div>
          ) : netA.trim() && netB.trim() ? (
            <div className="text-[10px] text-slate-500">No pin bounding boxes found for that net pair.</div>
          ) : null}
        </div>
      )}
    </div>
  );
}
