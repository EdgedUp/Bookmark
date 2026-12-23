import { Download, Ruler, Trash2 } from 'lucide-react';
import { serializeMeasurementsCsv } from '../bom/bomExport';
import { formatDistance, type MeasureUnit, type MeasurementResult } from './measureMath';

export interface MeasurePanelProps {
  measureMode: boolean;
  unit: MeasureUnit;
  startId: string | null;
  endId: string | null;
  activeMeasurement: MeasurementResult | null;
  savedMeasurements: MeasurementResult[];
  onToggleMode: () => void;
  onChangeUnit: (unit: MeasureUnit) => void;
  onResetCurrent: () => void;
  onFocusPair: (m: MeasurementResult) => void;
  onDeleteSaved: (id: string) => void;
  onClearAll: () => void;
  boardName: string;
}

export function MeasurePanel({
  measureMode,
  unit,
  startId,
  endId,
  activeMeasurement,
  savedMeasurements,
  onToggleMode,
  onChangeUnit,
  onResetCurrent,
  onFocusPair,
  onDeleteSaved,
  onClearAll,
  boardName,
}: MeasurePanelProps) {
  const handleExport = () => {
    const csv = serializeMeasurementsCsv(savedMeasurements);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(boardName || 'pcb').replace(/[^A-Za-z0-9._-]+/g, '_')}-measurements.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">3D Box Clearance</div>
              <div className="text-emerald-300">{formatDistance(activeMeasurement.clearance3dMm, unit)}</div>
            </div>
            <div className="rounded bg-slate-900/80 px-2 py-1">
              <div className="text-[9px] text-slate-400">XY Box Clearance</div>
              <div className="text-emerald-300">{formatDistance(activeMeasurement.clearanceXyMm, unit)}</div>
            </div>
          </div>
        </div>
      )}

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            History ({savedMeasurements.length})
          </span>
          {savedMeasurements.length > 0 && (
            <div className="flex items-center gap-1">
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
        <div className="space-y-1">
          {savedMeasurements.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/80 px-2 py-1.5 hover:bg-slate-800/60"
            >
              <button
                type="button"
                onClick={() => onFocusPair(m)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="truncate font-mono text-[11px] font-semibold text-slate-100">
                  {formatDistance(m.euclideanMm, unit)}
                </div>
                <div className="truncate font-mono text-[10px] text-slate-400">{m.label}</div>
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
          ))}
        </div>
      </div>
    </div>
  );
}
