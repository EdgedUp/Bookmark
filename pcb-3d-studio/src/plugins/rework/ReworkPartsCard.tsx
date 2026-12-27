import { Plus, Trash2 } from 'lucide-react';
import {
  COMMON_PASSIVE_VALUES,
  REWORK_PACKAGES,
  type ReworkComponent,
  type ReworkMountMethod,
  type ReworkPassiveCategory,
} from './reworkData';

const inputCls = 'w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export interface ReworkPartsCardProps {
  components: ReworkComponent[];
  newCompCat: ReworkPassiveCategory;
  newCompVal: string;
  newCompPkg: string;
  newCompMount: ReworkMountMethod;
  newCompRef: string;
  newCompMpn: string;
  onChangeCat: (cat: ReworkPassiveCategory) => void;
  onChangeVal: (val: string) => void;
  onChangePkg: (pkg: string) => void;
  onChangeMount: (mount: ReworkMountMethod) => void;
  onChangeRef: (ref: string) => void;
  onChangeMpn: (mpn: string) => void;
  onAddComponent: () => void;
  onRemoveComponent: (id: string) => void;
}

export function ReworkPartsCard({
  components,
  newCompCat,
  newCompVal,
  newCompPkg,
  newCompMount,
  newCompRef,
  newCompMpn,
  onChangeCat,
  onChangeVal,
  onChangePkg,
  onChangeMount,
  onChangeRef,
  onChangeMpn,
  onAddComponent,
  onRemoveComponent,
}: ReworkPartsCardProps) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
        Series / Deadbug Parts ({components.length})
      </div>
      {components.map((c) => (
        <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]">
          <div className="min-w-0">
            <div className="font-mono font-semibold text-amber-200">{c.refDes} · {c.value} ({c.pkg})</div>
            <div className="text-slate-400">
              {c.mountMethod}{c.sleeved ? ' · sleeved' : ''} · MPN: <span className="text-slate-200">{c.partNumber || 'TBD'}</span>
            </div>
          </div>
          <button type="button" onClick={() => onRemoveComponent(c.id)} className="text-slate-500 hover:text-rose-300">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-1.5">
        <select
          className={inputCls}
          value={newCompCat}
          onChange={(e) => {
            const cat = e.target.value as ReworkPassiveCategory;
            onChangeCat(cat);
            onChangeVal(COMMON_PASSIVE_VALUES[cat][0]);
          }}
        >
          <option value="resistor">Resistor</option>
          <option value="capacitor">Capacitor</option>
          <option value="inductor">Inductor</option>
          <option value="ferrite">Ferrite Bead</option>
          <option value="diode">Diode</option>
          <option value="fuse">Fuse</option>
          <option value="ic">IC / Active</option>
        </select>
        <select className={inputCls} value={newCompVal} onChange={(e) => onChangeVal(e.target.value)}>
          {COMMON_PASSIVE_VALUES[newCompCat].map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        <select className={inputCls} value={newCompPkg} onChange={(e) => onChangePkg(e.target.value)}>
          {REWORK_PACKAGES.map((pkg) => (
            <option key={pkg} value={pkg}>{pkg}</option>
          ))}
        </select>
        <select className={inputCls} value={newCompMount} onChange={(e) => onChangeMount(e.target.value as ReworkMountMethod)}>
          <option value="inline-sleeve">Inline + heat-shrink</option>
          <option value="deadbug">Deadbug (inverted)</option>
          <option value="manhattan">Manhattan</option>
          <option value="piggyback">Piggyback</option>
        </select>
        <input className={inputCls} placeholder="RefDes (e.g. R_MOD1)" value={newCompRef} onChange={(e) => onChangeRef(e.target.value)} />
        <input className={inputCls} placeholder="Exact MPN (optional)" value={newCompMpn} onChange={(e) => onChangeMpn(e.target.value)} />
      </div>
      <button type="button" onClick={onAddComponent} className={btnCls}>
        <Plus className="h-3 w-3" /> Add Series / Deadbug Part
      </button>
    </div>
  );
}
