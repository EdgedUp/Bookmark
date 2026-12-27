import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { VaultMapping, VaultMappingScope, VaultModelMeta } from './modelVault';
import { vaultModelDisplayName } from './modelVault';
import { isExactPadOrViaTarget } from '../rework/reworkData';

export interface ContextComponent {
  id: string;
  refDes: string;
  partNumber: string;
  packageName: string;
}

export interface ContextPickedTarget {
  id: string;
  kind: string;
  pinNumber?: string;
  netName?: string;
  label: string;
}

export interface ContextPinOption {
  id: string;
  refDes: string;
  number: string;
  netName: string | null;
}

interface Props {
  x: number;
  y: number;
  component: ContextComponent;
  pickedTarget?: ContextPickedTarget | null;
  componentPins?: readonly ContextPinOption[];
  vaultModels: VaultModelMeta[];
  mappings: VaultMapping[];
  onClose: () => void;
  onFocus: () => void;
  onAssignFile: (file: File, scope: VaultMappingScope) => void;
  onChooseModel: (modelId: string, scope: VaultMappingScope) => void;
  onRemoveMapping: (mappingId: string) => void;
  onCopy: (text: string, label: string) => void;
  onOpenModels: () => void;
  onExportEdits: () => void;
  onImportEdits: (file: File) => void;
  onChooseSource: (source: 'original' | 'procedural' | 'kicad' | 'generic') => void;
  onAdjustMapping: (mapping: VaultMapping) => void;
  onAutoFit: () => void;
  componentPolarityFlipped?: boolean;
  packagePolarityFlipped?: boolean;
  onFlipPolarity?: (scope: 'component' | 'package') => void;
  hasActiveWireMod?: boolean;
  onReworkAction?: (action: 'start-wire' | 'end-wire' | 'remove-part' | 'deadbug', targetIdOverride?: string) => void;
}

const SCOPES: Array<{ id: VaultMappingScope; label: string }> = [
  { id: 'component', label: 'This component only' },
  { id: 'part', label: 'All with this part number' },
  { id: 'package', label: 'All with this package' },
];

export function ComponentContextMenu(p: Props) {
  const [scope, setScope] = useState<VaultMappingScope>('package');
  const [showModels, setShowModels] = useState(false);
  const [stepMm, setStepMm] = useState(0.5);
  const [reworkPinId, setReworkPinId] = useState<string>(() =>
    isExactPadOrViaTarget(p.pickedTarget) ? (p.pickedTarget?.id ?? '') : '',
  );
  useEffect(() => {
    setReworkPinId(isExactPadOrViaTarget(p.pickedTarget) ? (p.pickedTarget?.id ?? '') : '');
  }, [p.pickedTarget?.id, p.pickedTarget?.kind, p.component.id]);
  const fileRef = useRef<HTMLInputElement>(null);
  const editsRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const onCloseRef = useRef(p.onClose);
  onCloseRef.current = p.onClose;
  useFocusTrap(rootRef, true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  const tokens = `${p.component.packageName} ${p.component.partNumber}`.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  const recommended = p.vaultModels.map((m) => {
    const name = vaultModelDisplayName(m).toLowerCase();
    const score = tokens.reduce((acc, t) => acc + (name.includes(t) ? t.length : 0), 0);
    return { m, score };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
  const activeMapping = p.mappings.find((m) => m.enabled !== false) ?? p.mappings[0];
  const preferredId = activeMapping?.modelId;
  const item = 'block w-full px-3 py-1.5 text-left text-xs text-slate-100 hover:bg-slate-700 disabled:opacity-40';
  const left = Math.max(8, Math.min(p.x, window.innerWidth - 296));
  const top = Math.max(8, Math.min(p.y, window.innerHeight - 580));
  return (
    <div
      ref={rootRef}
      data-camera-nav-ignore
      role="menu"
      aria-label={`Component ${p.component.refDes} actions`}
      className="fixed z-50 max-h-[calc(100vh-16px)] w-72 overflow-y-auto rounded-md border border-slate-600 bg-slate-900/95 py-1 shadow-2xl backdrop-blur"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="border-b border-slate-700 px-3 py-2">
        <div className="text-sm font-semibold text-slate-50">{p.component.refDes}</div>
        <div className="truncate text-[11px] text-slate-400">
          {p.component.partNumber || 'part not in file'} · {p.component.packageName || 'package not in file'}
        </div>
      </div>
      <button type="button" className={item} onClick={() => { p.onFocus(); p.onClose(); }}>Focus / frame component</button>
      <div className="px-3 py-1.5">
        <label className="text-[11px] text-slate-400" htmlFor="ctx-scope">Model mapping scope</label>
        <select
          id="ctx-scope"
          className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-1 py-1 text-xs text-slate-100"
          value={scope}
          onChange={(e) => setScope(e.target.value as VaultMappingScope)}
        >
          {SCOPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <button type="button" className={item} onClick={() => fileRef.current?.click()}>
        Assign STEP/GLB/OBJ model file…
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".step,.stp,.glb,.gltf,.obj"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) p.onAssignFile(file, scope);
          p.onClose();
        }}
      />
      <button
        type="button"
        className={item}
        disabled={p.vaultModels.length === 0}
        onClick={() => setShowModels((v) => !v)}
      >
        Choose existing vault model{p.vaultModels.length ? ` (${p.vaultModels.length})` : ' (vault empty)'} {showModels ? '▾' : '▸'}
      </button>
      {showModels && (
        <div className="max-h-36 overflow-y-auto border-y border-slate-700">
          {p.vaultModels.map((m) => (
            <button
              key={m.id}
              type="button"
              className={item}
              onClick={() => { p.onChooseModel(m.id, scope); p.onClose(); }}
            >
              {vaultModelDisplayName(m)}
            </button>
          ))}
        </div>
      )}
      {p.mappings.map((m) => (
        <button
          key={m.id}
          type="button"
          className={item}
          onClick={() => { p.onRemoveMapping(m.id); p.onClose(); }}
        >
          Remove mapping ({m.scope}: {m.match})
        </button>
      ))}
      <button type="button" className={item} onClick={() => { p.onCopy(p.component.refDes, 'Refdes'); p.onClose(); }}>Copy refdes</button>
      <button type="button" className={item} disabled={!p.component.partNumber} onClick={() => { p.onCopy(p.component.partNumber, 'Part number'); p.onClose(); }}>Copy part number</button>
      <button type="button" className={item} disabled={!p.component.packageName} onClick={() => { p.onCopy(p.component.packageName, 'Package'); p.onClose(); }}>Copy package name</button>
      <div className="border-t border-slate-700 py-1">
        <div className="px-3 py-1 text-[11px] uppercase tracking-wide text-slate-400">Reposition custom model</div>
        {activeMapping ? (
          <div className="px-3 py-1 text-[11px]">
            <div className="mb-1 rounded bg-slate-800 px-2 py-1 font-mono text-[10px] text-slate-300">
              <svg width="72" height="54" viewBox="0 0 72 54" className="mb-1">
                <defs>
                  <marker id="ax-x" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#fb7185" />
                  </marker>
                  <marker id="ax-y" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#34d399" />
                  </marker>
                  <marker id="ax-z" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                    <path d="M0,0 L6,3 L0,6 Z" fill="#38bdf8" />
                  </marker>
                </defs>
                <line x1="14" y1="36" x2="56" y2="36" stroke="#fb7185" strokeWidth="2.5" markerEnd="url(#ax-x)"/>
                <line x1="14" y1="36" x2="14" y2="8" stroke="#34d399" strokeWidth="2.5" markerEnd="url(#ax-y)"/>
                <line x1="14" y1="36" x2="34" y2="49" stroke="#38bdf8" strokeWidth="2.5" markerEnd="url(#ax-z)"/>
                <text x="60" y="40" fill="#fb7185" fontSize="11" fontWeight="bold">X</text>
                <text x="6" y="10" fill="#34d399" fontSize="11" fontWeight="bold">Y</text>
                <text x="37" y="52" fill="#38bdf8" fontSize="11" fontWeight="bold">Z</text>
                <text x="34" y="14" fill="#94a3b8" fontSize="8">Three.js Y-up</text>
              </svg>
              <div><span className="text-rose-400">X</span> east · <span className="text-emerald-400">Y</span> up from board · <span className="text-sky-400">Z</span> south (−Z north)</div>
            </div>
            <div className="mb-1 text-slate-400">Offset [{activeMapping.transform.offsetMm.map((v) => v.toFixed(2)).join(', ')}] mm · rot [{activeMapping.transform.rotationDeg.join(', ')}]° · scale {activeMapping.transform.scale.toFixed(3)}</div>
            <div className="mb-1 flex items-center gap-1">
              <span className="text-slate-400">Step mm:</span>
              {[0.1, 0.5, 1, 5, 10].map((v) => (
                <button key={v} type="button" className={`rounded border px-1.5 py-0.5 ${stepMm === v ? 'border-cyan-400 text-cyan-300' : 'border-slate-600'}`} onClick={() => setStepMm(v)}>{v}</button>
              ))}
              <input type="number" step="0.1" value={stepMm} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0.01) setStepMm(n); }}
                className="w-16 rounded border border-slate-600 bg-slate-800 px-1 py-0.5" aria-label="Step size mm" />
            </div>
            <div className="mb-1 flex items-center gap-1">
              <span className="text-slate-400">Set offset:</span>
              {([0,1,2] as const).map((axis) => (
                <input key={`${activeMapping.id}-${axis}-${activeMapping.transform.offsetMm[axis].toFixed(2)}`} type="number" step="0.1" defaultValue={activeMapping.transform.offsetMm[axis].toFixed(2)}
                  className="w-16 rounded border border-slate-600 bg-slate-800 px-1 py-0.5" aria-label={`Offset ${'XYZ'[axis]} mm`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={(e) => {
                    const nextVal = Number(e.target.value);
                    if (!Number.isFinite(nextVal) || Math.abs(nextVal - activeMapping.transform.offsetMm[axis]) < 1e-6) return;
                    const off = [...activeMapping.transform.offsetMm] as [number,number,number];
                    off[axis] = nextVal;
                    p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, offsetMm: off }, updatedAt: Date.now() });
                  }} />
              ))}
            </div>
            <div className="flex flex-wrap gap-1">
              {([['X-',0,-stepMm],['X+',0,stepMm],['Y-',1,-stepMm],['Y+',1,stepMm],['Z-',2,-stepMm],['Z+',2,stepMm]] as const).map(([label, axis, delta]) => (
                <button key={label} type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                  onClick={() => { const off = [...activeMapping.transform.offsetMm] as [number,number,number]; off[axis] += delta; p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, offsetMm: off }, updatedAt: Date.now() }); }}>{label}</button>
              ))}
              {([['Rot X 90',0,90],['Rot Y 90',1,90],['Rot Z 90',2,90],['Rot Y 180',1,180],['Flip X 180',0,180],['Flip Z 180',2,180]] as const).map(([label, axis, deg]) => (
                <button key={label} type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                  onClick={() => { const rot = [...activeMapping.transform.rotationDeg] as [number,number,number]; rot[axis] = (rot[axis] + deg) % 360; p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, rotationDeg: rot }, updatedAt: Date.now() }); }}>{label}</button>
              ))}
              <button type="button" className="rounded border border-emerald-600 px-1.5 py-0.5 text-emerald-300 hover:bg-slate-700" onClick={() => p.onAutoFit()}>Auto-center + fit</button>
              <button type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                onClick={() => { p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, offsetMm: [0,0,0], rotationDeg: [0,0,0], scale: 1 }, updatedAt: Date.now() }); }}>Reset</button>
            </div>
          </div>
        ) : <div className="px-3 py-1 text-[11px] text-slate-400">Assign a STEP first, then reposition here.</div>}
      </div>
      <div className="border-t border-slate-700 py-1">
        <div className="px-3 py-1 text-[11px] uppercase tracking-wide text-slate-400">Model source suggestions</div>
        {([['original','Keep original low-poly import'],['procedural','Generated procedural model'],['kicad','KiCad equivalent (online)'],['generic','Generic box']] as const).map(([id,label]) => (
          <button key={id} type="button" className={item} onClick={() => { p.onChooseSource(id); p.onClose(); }}>{label}</button>
        ))}
      </div>
      {recommended.length > 0 && (
        <div className="border-t border-slate-700 py-1">
          <div className="px-3 py-1 text-[11px] uppercase tracking-wide text-slate-400">Recommended models — pick preferred</div>
          {recommended.map(({ m, score }) => (
            <button key={m.id} type="button" className={item} onClick={() => { p.onChooseModel(m.id, scope); p.onClose(); }}>
              {m.id === preferredId ? '★ ' : ''}{vaultModelDisplayName(m)}{score > 0 ? ` · match ${score}` : ''}
            </button>
          ))}
        </div>
      )}
      <div className="border-t border-slate-700 py-1">
        <button type="button" className={item} onClick={() => { p.onExportEdits(); p.onClose(); }}>Save user edits (export file)…</button>
        <button type="button" className={item} onClick={() => editsRef.current?.click()}>Load user edits (import file)…</button>
        <input ref={editsRef} type="file" accept=".json,application/json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImportEdits(f); p.onClose(); }} />
      </div>
      {p.onFlipPolarity && (
        <div className="border-t border-slate-700 py-1">
          <button
            type="button"
            className={item}
            onClick={() => { p.onFlipPolarity?.('component'); p.onClose(); }}
          >
            {p.componentPolarityFlipped
              ? `Restore Polarity (${p.component.refDes} only)`
              : `Flip Polarity / Pin 1 (${p.component.refDes} only)`}
          </button>
          {p.component.packageName && (
            <button
              type="button"
              className={item}
              onClick={() => { p.onFlipPolarity?.('package'); p.onClose(); }}
            >
              {p.packagePolarityFlipped
                ? `Restore Polarity (All ${p.component.packageName})`
                : `Flip Polarity / Pin 1 (All ${p.component.packageName})`}
            </button>
          )}
        </div>
      )}
      {p.onReworkAction && (
        <div className="border-t border-slate-700 py-1" data-testid="ctx-rework-section">
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
            Board Mod / Rework
          </div>
          {isExactPadOrViaTarget(p.pickedTarget) && p.pickedTarget && (
            <div className="px-3 pb-1 text-[10px] font-mono text-cyan-300 truncate" title={p.pickedTarget.label}>
              Target: {p.pickedTarget.label}
            </div>
          )}
          {p.componentPins && p.componentPins.length > 0 && (
            <div className="px-3 pb-1">
              <select
                className="w-full rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200"
                value={reworkPinId}
                onChange={(e) => setReworkPinId(e.target.value)}
                aria-label="Select exact pad or signal for rework wire"
              >
                <option value="">Component center (pick exact pad…)</option>
                {p.componentPins.map((pin) => (
                  <option key={pin.id} value={pin.id}>
                    {pin.refDes}.{pin.number}{pin.netName ? ` (${pin.netName})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className={item}
            onClick={() => { p.onReworkAction?.('start-wire', reworkPinId || undefined); p.onClose(); }}
          >
            Start white wire {reworkPinId ? 'at pad' : 'here'} (A)
          </button>
          <button
            type="button"
            className={item}
            disabled={!p.hasActiveWireMod}
            onClick={() => { p.onReworkAction?.('end-wire', reworkPinId || undefined); p.onClose(); }}
          >
            End white wire {reworkPinId ? 'at pad' : 'here'} (B){!p.hasActiveWireMod ? ' (start A first)' : ''}
          </button>
          <button
            type="button"
            className={item}
            onClick={() => { p.onReworkAction?.('remove-part', p.component.id); p.onClose(); }}
          >
            Remove / lift {p.component.refDes} (DNP)
          </button>
          <button
            type="button"
            className={item}
            onClick={() => { p.onReworkAction?.('deadbug', reworkPinId || undefined); p.onClose(); }}
          >
            Add deadbug / part mod here
          </button>
        </div>
      )}
      <button type="button" className={item} onClick={() => { p.onOpenModels(); p.onClose(); }}>Open Models tab</button>
    </div>
  );
}
