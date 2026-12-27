import { Sparkles } from 'lucide-react';
import { AEROSPACE_WIRES, type ReworkComplianceResult, type ReworkMod } from './reworkData';

const inputCls = 'w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export interface ReworkWireSectionProps {
  activeMod: ReworkMod;
  compliance: ReworkComplianceResult;
  deratingMode: 'air' | 'vacuum';
  maxDropMv: number;
  onChangeDeratingMode: (mode: 'air' | 'vacuum') => void;
  onChangeMaxDropMv: (mv: number) => void;
  onAutoSizeWire: () => void;
  onUpdateActive: (patch: Partial<ReworkMod>) => void;
}

export function ReworkWireSection({
  activeMod,
  compliance,
  deratingMode,
  maxDropMv,
  onChangeDeratingMode,
  onChangeMaxDropMv,
  onAutoSizeWire,
  onUpdateActive,
}: ReworkWireSectionProps) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">Aerospace Wire Gauge</span>
        <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
          <input
            type="checkbox"
            checked={activeMod.wire.useCustom}
            onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, useCustom: e.target.checked } })}
          />
          Manual entry
        </label>
      </div>
      {!activeMod.wire.useCustom ? (
        <select
          data-testid="rework-wire-select"
          className={inputCls}
          value={activeMod.wire.specId}
          onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, specId: e.target.value } })}
        >
          {AEROSPACE_WIRES.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label} · {w.ampacityA}A · {w.voltageRatingV}V
            </option>
          ))}
        </select>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <input className={inputCls} placeholder="AWG / Spec" value={activeMod.wire.customAwg} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customAwg: e.target.value } })} />
          <input className={inputCls} placeholder="Insulation" value={activeMod.wire.customInsulation} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customInsulation: e.target.value } })} />
          <label className="space-y-0.5"><span className="text-[9px] text-slate-400">OD (mm)</span><input type="number" step="0.05" min="0.1" className={inputCls} value={activeMod.wire.customOdMm} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customOdMm: Number(e.target.value) || 0.5 } })} /></label>
          <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Ampacity (A)</span><input type="number" step="0.1" min="0.1" className={inputCls} value={activeMod.wire.customAmpacityA} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customAmpacityA: Number(e.target.value) || 1 } })} /></label>
          <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Voltage (V)</span><input type="number" step="10" min="1" className={inputCls} value={activeMod.wire.customVoltageV} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customVoltageV: Number(e.target.value) || 300 } })} /></label>
          <label className="space-y-0.5"><span className="text-[9px] text-slate-400">R (Ω/m)</span><input type="number" step="0.01" min="0" className={inputCls} value={activeMod.wire.customResistanceOhmPerM} onChange={(e) => onUpdateActive({ wire: { ...activeMod.wire, customResistanceOhmPerM: Number(e.target.value) || 0 } })} /></label>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Expected Current (A)</span><input type="number" step="0.1" min="0" className={inputCls} value={activeMod.expectedCurrentA} onChange={(e) => onUpdateActive({ expectedCurrentA: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label className="space-y-0.5"><span className="text-[9px] text-slate-400">Working Voltage (V)</span><input type="number" step="0.5" min="0" className={inputCls} value={activeMod.expectedVoltageV} onChange={(e) => onUpdateActive({ expectedVoltageV: Math.max(0, Number(e.target.value) || 0) })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <select className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200" value={deratingMode} onChange={(e) => onChangeDeratingMode(e.target.value as 'air' | 'vacuum')}>
          <option value="air">Air (80%)</option>
          <option value="vacuum">Vacuum (60%)</option>
        </select>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          Max ΔV
          <input type="number" min={10} max={2000} step={25} value={maxDropMv} onChange={(e) => onChangeMaxDropMv(Math.max(10, Number(e.target.value) || 250))} className="w-12 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-200" />
          mV
        </label>
        <button type="button" onClick={onAutoSizeWire} className={`${btnCls} ml-auto border-amber-700/60 bg-amber-950/60 text-amber-200`}>
          <Sparkles className="h-3 w-3" /> Auto-Size
        </button>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-slate-950/80 px-2 py-1 font-mono text-[10px] text-slate-300">
        <span>Cut: <strong>{compliance.route.totalWithSlackMm.toFixed(1)}mm</strong></span>
        <span>Min R: <strong>{compliance.wire.minBendRadiusMm.toFixed(1)}mm</strong></span>
        <span>R: <strong>{(compliance.wireResistanceOhm * 1000).toFixed(1)}mΩ</strong></span>
        <span>ΔV: <strong>{compliance.voltageDropMv.toFixed(1)}mV</strong></span>
        <span>L: <strong>{compliance.parasitics.inductanceNh.toFixed(1)}nH</strong></span>
        <span>C: <strong>{compliance.parasitics.capacitancePf.toFixed(1)}pF</strong></span>
        <span>t<sub>d</sub>: <strong>{compliance.parasitics.propDelayPs.toFixed(0)}ps</strong></span>
        <span>f<sub>max</sub>: <strong>{compliance.parasitics.maxSafeFreqMhz.toFixed(0)}MHz</strong></span>
      </div>
    </div>
  );
}
