import { Widget } from '@boardui/react';
import { formatDistance, type MeasureUnit, type MeasurementResult } from './measureMath';

export interface MeasureWidgetsProps {
  startId: string | null;
  endId: string | null;
  activeMeasurement: MeasurementResult | null;
  unit: MeasureUnit;
}

export function MeasureWidgets({
  startId,
  endId,
  activeMeasurement,
  unit,
}: MeasureWidgetsProps) {
  return (
    <>
      {startId && (
        <Widget target={startId} anchor="top" offset={[0, -6]} occlusion="none" className="pcb-widget-pin">
          <span className="rounded-full border border-amber-300 bg-amber-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 shadow-lg">
            A
          </span>
        </Widget>
      )}
      {endId && (
        <Widget target={endId} anchor="top" offset={[0, -6]} occlusion="none" className="pcb-widget-pin">
          <div className="flex flex-col items-center gap-0.5">
            {activeMeasurement && (
              <span className="rounded border border-amber-400/80 bg-slate-950/95 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200 shadow-xl">
                {activeMeasurement.fromId === activeMeasurement.toId ? `⌀ ${formatDistance(activeMeasurement.euclideanMm, unit)}` : `${formatDistance(activeMeasurement.euclideanMm, unit)} · ΔX ${activeMeasurement.dxMm.toFixed(2)} ΔY ${activeMeasurement.dyMm.toFixed(2)} mm`}
              </span>
            )}
            <span className="rounded-full border border-cyan-300 bg-cyan-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950 shadow-lg">
              B
            </span>
          </div>
        </Widget>
      )}
    </>
  );
}
