import { useMemo, useState } from 'react';
import { AEROSPACE_WIRES, IPC_REWORK_GUIDELINES } from './reworkData';

const inputCls = 'w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

export function ReworkReferenceTab() {
  const [wireSearch, setWireSearch] = useState('');
  const filteredWires = useMemo(() => {
    const q = wireSearch.trim().toLowerCase();
    if (!q) return AEROSPACE_WIRES;
    return AEROSPACE_WIRES.filter(
      (w) =>
        w.label.toLowerCase().includes(q) ||
        w.spec.toLowerCase().includes(q) ||
        w.insulation.toLowerCase().includes(q),
    );
  }, [wireSearch]);

  return (
    <div className="space-y-3" data-testid="rework-reference-tab">
      <div className="space-y-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
          Aerospace Wire Gauge Database
        </div>
        <input
          className={inputCls}
          placeholder="Filter AWG, M22759, PTFE, ETFE..."
          value={wireSearch}
          onChange={(e) => setWireSearch(e.target.value)}
        />
        <div className="space-y-1.5">
          {filteredWires.map((w) => (
            <div key={w.id} className="rounded border border-slate-800 bg-slate-900/70 p-2 text-[10px] space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-100">{w.label}</span>
                <span className="font-mono text-amber-300">{w.ampacityA} A · {w.voltageRatingV} V</span>
              </div>
              <div className="font-mono text-slate-400">
                OD {w.insulationOdMm.toFixed(2)} mm · {w.resistanceOhmPerM.toFixed(3)} Ω/m · Min R {(w.insulationOdMm * w.minBendRadiusFactor).toFixed(1)} mm · {w.tempRatingC}°C
              </div>
              <div className="text-slate-500">{w.notes}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
          IPC &amp; NASA Workmanship Rules
        </div>
        {IPC_REWORK_GUIDELINES.map((g) => (
          <div key={`${g.standard}-${g.topic}`} className="rounded border border-slate-800 bg-slate-900/70 p-2 text-[10px]">
            <div className="font-semibold text-slate-100">
              {g.topic} <span className="font-mono font-normal text-cyan-300">({g.standard})</span>
            </div>
            <p className="mt-0.5 text-slate-400">{g.requirement}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
