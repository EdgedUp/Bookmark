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

export type ReworkContextAction =
  | 'start-wire'
  | 'end-wire'
  | 'add-waypoint'
  | 'place-cut'
  | 'add-bond'
  | 'set-via'
  | 'remove-part'
  | 'deadbug';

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
  defaultOpenRework?: boolean;
  onReworkAction?: (action: ReworkContextAction, targetIdOverride?: string) => void;
  /** Virtual depopulate (what-if) state for this component. */
  isVirtuallyRemoved?: boolean;
  /** Hidden solely via Rework DNP sync; no manual toggle offered. */
  reworkSyncOnly?: boolean;
  onToggleVirtualDepop?: () => void;
  /** Open Explore → 3D Models with this component pre-filled as accessory anchor. */
  onAddAccessory?: () => void;
}

type SubMenuId = 'rework' | 'models' | 'position' | 'copy' | null;

const SCOPES: Array<{ id: VaultMappingScope; label: string }> = [
  { id: 'component', label: 'This component only' },
  { id: 'part', label: 'All with this part number' },
  { id: 'package', label: 'All with this package' },
];

export function ComponentContextMenu(p: Props) {
  const [scope, setScope] = useState<VaultMappingScope>('package');
  const [openMenu, setOpenMenu] = useState<SubMenuId>(p.defaultOpenRework ? 'rework' : null);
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
  const groupBtn = 'flex w-full items-center justify-between px-3 py-1.5 text-left text-xs font-medium text-slate-100 hover:bg-slate-800';
  const toggle = (id: SubMenuId) => setOpenMenu((cur) => (cur === id ? null : id));

  // Keep menu comfortably inside the viewport even near bottom/right edges
  const left = Math.max(8, Math.min(p.x, window.innerWidth - 296));
  const estHeight = openMenu === 'position' ? 420 : openMenu === 'models' ? 380 : openMenu === 'rework' ? 310 : 250;
  const top = Math.max(8, Math.min(p.y, window.innerHeight - estHeight - 16));

  return (
    <div
      ref={rootRef}
      data-camera-nav-ignore
      role="menu"
      aria-label={`Component ${p.component.refDes} actions`}
      className="fixed z-50 max-h-[calc(100vh-20px)] w-72 overflow-y-auto rounded-md border border-slate-600 bg-slate-900/95 py-1 shadow-2xl backdrop-blur"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="border-b border-slate-700 px-3 py-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-slate-50">{p.component.refDes}</span>
          {isExactPadOrViaTarget(p.pickedTarget) && p.pickedTarget && (
            <span className="shrink-0 rounded border border-cyan-700/70 bg-cyan-950/70 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
              {p.pickedTarget.pinNumber ? `Pin ${p.pickedTarget.pinNumber}` : p.pickedTarget.kind}
            </span>
          )}
        </div>
        <div className="truncate text-[10px] text-slate-400">
          {p.component.partNumber || 'part not in file'} · {p.component.packageName || 'package not in file'}
        </div>
      </div>

      <button type="button" className={item} onClick={() => { p.onFocus(); p.onClose(); }}>
        Focus / frame component
      </button>
      {p.onAddAccessory && (
        <button
          type="button"
          className={`${item} text-cyan-300`}
          data-testid="ctx-add-accessory"
          onClick={() => { p.onAddAccessory?.(); p.onClose(); }}
        >
          Add Accessory anchored to {p.component.refDes}…
        </button>
      )}
      {p.reworkSyncOnly ? (
        <div
          className="px-3 py-1.5 text-xs text-amber-300"
          data-testid="ctx-rework-sync-only"
        >
          Removed via Rework DNP sync (turn off in Rework)
        </div>
      ) : p.onToggleVirtualDepop && (
        <button
          type="button"
          className={`${item} ${p.isVirtuallyRemoved ? 'text-emerald-300' : 'text-rose-300'}`}
          data-testid="ctx-virtual-depop"
          onClick={() => { p.onToggleVirtualDepop?.(); p.onClose(); }}
        >
          {p.isVirtuallyRemoved
            ? `Restore ${p.component.refDes} (what-if)`
            : `Virtually remove ${p.component.refDes} (what-if)`}
        </button>
      )}

      {/* Consolidated sub-menu 1: Board Mod / Rework */}
      {p.onReworkAction && (
        <div className="border-t border-slate-700/80" data-testid="ctx-rework-section">
          <button
            type="button"
            className={`${groupBtn} text-amber-300`}
            onClick={() => toggle('rework')}
            aria-expanded={openMenu === 'rework'}
          >
            <span>Board Mod / Rework</span>
            <span className="text-[10px] text-slate-400">{openMenu === 'rework' ? '▾' : '▸'}</span>
          </button>
          {openMenu === 'rework' && (
            <div className="bg-slate-950/50 pb-1">
              {isExactPadOrViaTarget(p.pickedTarget) && p.pickedTarget && (
                <div className="truncate px-3 py-1 font-mono text-[10px] text-cyan-300" title={p.pickedTarget.label}>
                  Pad: {p.pickedTarget.label}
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
                disabled={!p.hasActiveWireMod}
                onClick={() => { p.onReworkAction?.('add-waypoint', reworkPinId || undefined); p.onClose(); }}
              >
                Add route waypoint here{!p.hasActiveWireMod ? ' (no active wire)' : ''}
              </button>
              <button
                type="button"
                className={item}
                disabled={!p.hasActiveWireMod}
                onClick={() => { p.onReworkAction?.('place-cut', reworkPinId || undefined); p.onClose(); }}
              >
                Place cut-trace marker here
              </button>
              <button
                type="button"
                className={item}
                disabled={!p.hasActiveWireMod}
                onClick={() => { p.onReworkAction?.('add-bond', reworkPinId || undefined); p.onClose(); }}
              >
                Add staking bond dot here
              </button>
              <button
                type="button"
                className={item}
                disabled={!p.hasActiveWireMod}
                onClick={() => { p.onReworkAction?.('set-via', reworkPinId || undefined); p.onClose(); }}
              >
                Set through-board via here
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
        </div>
      )}

      {/* Consolidated sub-menu 2: 3D Model & Vault */}
      <div className="border-t border-slate-700/80">
        <button type="button" className={groupBtn} onClick={() => toggle('models')} aria-expanded={openMenu === 'models'}>
          <span>3D Model &amp; Vault</span>
          <span className="text-[10px] text-slate-400">{openMenu === 'models' ? '▾' : '▸'}</span>
        </button>
        {openMenu === 'models' && (
          <div className="bg-slate-950/50 pb-1">
            <div className="px-3 py-1">
              <label className="text-[10px] text-slate-400" htmlFor="ctx-scope">Mapping scope</label>
              <select
                id="ctx-scope"
                className="mt-0.5 w-full rounded border border-slate-600 bg-slate-800 px-1 py-0.5 text-[11px] text-slate-100"
                value={scope}
                onChange={(e) => setScope(e.target.value as VaultMappingScope)}
              >
                {SCOPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <button type="button" className={item} onClick={() => fileRef.current?.click()}>
              Assign STEP/GLB/OBJ file…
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
            {p.vaultModels.length > 0 && (
              <div className="max-h-28 overflow-y-auto border-y border-slate-800">
                <div className="px-3 pt-1 text-[9px] uppercase text-slate-500">Vault models ({p.vaultModels.length})</div>
                {p.vaultModels.map((m) => (
                  <button key={m.id} type="button" className={item} onClick={() => { p.onChooseModel(m.id, scope); p.onClose(); }}>
                    {m.id === preferredId ? '★ ' : ''}{vaultModelDisplayName(m)}
                  </button>
                ))}
              </div>
            )}
            {recommended.length > 0 && (
              <div className="border-t border-slate-800 py-0.5">
                <div className="px-3 pt-1 text-[9px] uppercase text-slate-500">Recommended</div>
                {recommended.map(({ m, score }) => (
                  <button key={`rec-${m.id}`} type="button" className={item} onClick={() => { p.onChooseModel(m.id, scope); p.onClose(); }}>
                    {m.id === preferredId ? '★ ' : ''}{vaultModelDisplayName(m)}{score > 0 ? ` · ${score}` : ''}
                  </button>
                ))}
              </div>
            )}
            {p.mappings.map((m) => (
              <button key={m.id} type="button" className={`${item} text-rose-300`} onClick={() => { p.onRemoveMapping(m.id); p.onClose(); }}>
                Remove mapping ({m.scope}: {m.match})
              </button>
            ))}
            <div className="border-t border-slate-800 pt-0.5">
              <div className="px-3 py-0.5 text-[9px] uppercase text-slate-500">Model source</div>
              {([['original','Original low-poly'],['procedural','Procedural model'],['kicad','KiCad equivalent'],['generic','Generic box']] as const).map(([id,label]) => (
                <button key={id} type="button" className={item} onClick={() => { p.onChooseSource(id); p.onClose(); }}>{label}</button>
              ))}
            </div>
            <button type="button" className={item} onClick={() => { p.onOpenModels(); p.onClose(); }}>Open Models tab…</button>
          </div>
        )}
      </div>

      {/* Consolidated sub-menu 3: Reposition & Polarity */}
      <div className="border-t border-slate-700/80">
        <button type="button" className={groupBtn} onClick={() => toggle('position')} aria-expanded={openMenu === 'position'}>
          <span>Reposition &amp; Polarity</span>
          <span className="text-[10px] text-slate-400">{openMenu === 'position' ? '▾' : '▸'}</span>
        </button>
        {openMenu === 'position' && (
          <div className="bg-slate-950/50 pb-1">
            {activeMapping ? (
              <div className="px-3 py-1 text-[11px]">
                <div className="mb-1 text-slate-400">
                  Off [{activeMapping.transform.offsetMm.map((v) => v.toFixed(1)).join(', ')}] mm · rot [{activeMapping.transform.rotationDeg.join(', ')}]°
                </div>
                <div className="mb-1 flex items-center gap-1">
                  <span className="text-slate-400">Step:</span>
                  {[0.1, 0.5, 1, 5].map((v) => (
                    <button key={v} type="button" className={`rounded border px-1 py-0.5 text-[10px] ${stepMm === v ? 'border-cyan-400 text-cyan-300' : 'border-slate-600'}`} onClick={() => setStepMm(v)}>{v}</button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {([['X-',0,-stepMm],['X+',0,stepMm],['Y-',1,-stepMm],['Y+',1,stepMm],['Z-',2,-stepMm],['Z+',2,stepMm]] as const).map(([label, axis, delta]) => (
                    <button key={label} type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                      onClick={() => { const off = [...activeMapping.transform.offsetMm] as [number,number,number]; off[axis] += delta; p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, offsetMm: off }, updatedAt: Date.now() }); }}>{label}</button>
                  ))}
                  {([['RX 90',0,90],['RY 90',1,90],['RZ 90',2,90],['Flip X',0,180]] as const).map(([label, axis, deg]) => (
                    <button key={label} type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                      onClick={() => { const rot = [...activeMapping.transform.rotationDeg] as [number,number,number]; rot[axis] = (rot[axis] + deg) % 360; p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, rotationDeg: rot }, updatedAt: Date.now() }); }}>{label}</button>
                  ))}
                  <button type="button" className="rounded border border-emerald-600 px-1.5 py-0.5 text-emerald-300 hover:bg-slate-700" onClick={() => p.onAutoFit()}>Auto-fit</button>
                  <button type="button" className="rounded border border-slate-600 px-1.5 py-0.5 hover:bg-slate-700"
                    onClick={() => { p.onAdjustMapping({ ...activeMapping, transform: { ...activeMapping.transform, offsetMm: [0,0,0], rotationDeg: [0,0,0], scale: 1 }, updatedAt: Date.now() }); }}>Reset</button>
                </div>
              </div>
            ) : <div className="px-3 py-1 text-[10px] text-slate-400">Assign a STEP/GLB model first to reposition.</div>}
            {p.onFlipPolarity && (
              <div className="border-t border-slate-800 pt-0.5">
                <button type="button" className={item} onClick={() => { p.onFlipPolarity?.('component'); p.onClose(); }}>
                  {p.componentPolarityFlipped ? `Restore Polarity (${p.component.refDes})` : `Flip Polarity (${p.component.refDes})`}
                </button>
                {p.component.packageName && (
                  <button type="button" className={item} onClick={() => { p.onFlipPolarity?.('package'); p.onClose(); }}>
                    {p.packagePolarityFlipped ? `Restore Polarity (All ${p.component.packageName})` : `Flip Polarity (All ${p.component.packageName})`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Consolidated sub-menu 4: Copy & User Edits */}
      <div className="border-t border-slate-700/80">
        <button type="button" className={groupBtn} onClick={() => toggle('copy')} aria-expanded={openMenu === 'copy'}>
          <span>Copy &amp; Edits</span>
          <span className="text-[10px] text-slate-400">{openMenu === 'copy' ? '▾' : '▸'}</span>
        </button>
        {openMenu === 'copy' && (
          <div className="bg-slate-950/50 pb-1">
            <button type="button" className={item} onClick={() => { p.onCopy(p.component.refDes, 'Refdes'); p.onClose(); }}>Copy refdes</button>
            <button type="button" className={item} disabled={!p.component.partNumber} onClick={() => { p.onCopy(p.component.partNumber, 'Part number'); p.onClose(); }}>Copy part number</button>
            <button type="button" className={item} disabled={!p.component.packageName} onClick={() => { p.onCopy(p.component.packageName, 'Package'); p.onClose(); }}>Copy package name</button>
            <div className="border-t border-slate-800 pt-0.5">
              <button type="button" className={item} onClick={() => { p.onExportEdits(); p.onClose(); }}>Export user edits…</button>
              <button type="button" className={item} onClick={() => editsRef.current?.click()}>Import user edits…</button>
              <input ref={editsRef} type="file" accept=".json,application/json" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImportEdits(f); p.onClose(); }} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
