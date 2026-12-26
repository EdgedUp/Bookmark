import { useEffect, useRef, useState } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import type { BomRow } from '../core/pluginTypes';
import { downloadTextFile } from '../utils/exportPipeline';

interface Props {
  getViewer: () => BoardViewerElement | null;
  bomRows: BomRow[];
  onSignalsPreset: () => void;
  onOpacity: (v: number) => void;
  onExportStandalone: () => void;
  onToast: (msg: string) => void;
}

export function FeaturesPanel(p: Props) {
  const [net, setNet] = useState('GND');
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>('x');
  const [slice, setSlice] = useState(0);
  const [clearance, setClearance] = useState('0.2');
  const [diffResult, setDiffResult] = useState('');
  const clearHighlight = useRef<(() => void) | null>(null);
  const assemblyTimerRef = useRef<number | null>(null);
  const assemblyRestoreRef = useRef<(() => void) | null>(null);
  const diffRef = useRef<HTMLInputElement>(null);
  const btn = 'rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700';
  const input = 'w-full rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[11px]';

  const stopAssembly = () => {
    if (assemblyTimerRef.current !== null) {
      window.clearTimeout(assemblyTimerRef.current);
      assemblyTimerRef.current = null;
    }
    if (assemblyRestoreRef.current) {
      assemblyRestoreRef.current();
      assemblyRestoreRef.current = null;
    }
  };

  useEffect(() => () => {
    stopAssembly();
  }, []);

  const netHighlight = () => {
    const v = p.getViewer(); if (!v?.loaded || !net.trim()) return;
    clearHighlight.current?.();
    clearHighlight.current = v.highlight({ net: net.trim() }, { color: '#f59e0b' });
    const parts = p.bomRows.filter((r) => r.nets.includes(net.trim())).length;
    p.onToast(`Net ${net}: highlighted copper, ${parts} connected component(s).`);
  };
  const assembly = () => {
    const v = p.getViewer(); if (!v?.loaded) return;
    stopAssembly();
    const ids = p.bomRows.map((r) => r.id);
    if (ids.length === 0) return;
    let restore = v.hide({ ids });
    assemblyRestoreRef.current = restore;
    let i = 0;
    const step = () => {
      i += Math.max(1, Math.ceil(ids.length / 40));
      restore();
      if (i >= ids.length) {
        assemblyRestoreRef.current = null;
        assemblyTimerRef.current = null;
        p.onToast('Assembly sequence complete.');
        return;
      }
      restore = v.hide({ ids: ids.slice(i) });
      assemblyRestoreRef.current = restore;
      assemblyTimerRef.current = window.setTimeout(step, 120);
    };
    assemblyTimerRef.current = window.setTimeout(step, 120);
  };
  const thermal = () => {
    const v = p.getViewer(); if (!v?.loaded) return;
    const hot = [...p.bomRows].sort((a, b) => b.pinCount - a.pinCount).slice(0, 25).map((r) => r.id);
    v.setPulseHighlight(hot, '#ef4444');
    p.onToast('Thermal proxy: pulsing 25 highest-pin-count parts (estimate only, no dissipation data in IPC-2581).');
  };
  const diff = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const other: string[] = data.refdes ?? data.annotations?.map((a: { refDes?: string }) => a.refDes).filter(Boolean) ?? [];
      const mine = new Set(p.bomRows.map((r) => r.refDes));
      const theirs = new Set(other);
      const added = [...mine].filter((r) => !theirs.has(r));
      const removed = [...theirs].filter((r) => !mine.has(r));
      setDiffResult(`Added here: ${added.length} (${added.slice(0, 12).join(', ')}) · Removed: ${removed.length} (${removed.slice(0, 12).join(', ')})`);
    } catch { setDiffResult('Diff import failed: expected JSON with refdes array or user-edits file.'); }
  };

  return (
    <div className="absolute left-3 top-14 z-30 w-72 space-y-3 rounded-md border border-slate-600 bg-slate-900/95 p-3 text-xs shadow-2xl backdrop-blur" data-camera-nav-ignore>
      <div className="font-semibold">Features</div>
      <div className="space-y-1">
        <div className="text-slate-400">Net highlight in 3D</div>
        <div className="flex gap-1"><input className={input} value={net} onChange={(e) => setNet(e.target.value)} />
          <button type="button" className={btn} onClick={netHighlight}>Highlight</button>
          <button type="button" className={btn} onClick={() => { clearHighlight.current?.(); p.getViewer()?.setPulseHighlight(null); }}>Clear</button></div>
      </div>
      <div className="space-y-1">
        <div className="text-slate-400">Cross-section slice</div>
        <div className="flex items-center gap-1">
          <select className={input} value={axis} onChange={(e) => setAxis(e.target.value as 'x' | 'y' | 'z')}>
            <option value="x">X</option><option value="y">Y</option><option value="z">Z</option>
          </select>
          <input type="range" min={-0.2} max={0.2} step={0.001} value={slice} className="w-full"
            onChange={(e) => { const val = parseFloat(e.target.value); setSlice(val); p.getViewer()?.setClippingPlane({ axis, position: val }); }} />
          <button type="button" className={btn} onClick={() => p.getViewer()?.setClippingPlane(null)}>Off</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={assembly}>▶ Assembly sequence</button>
        <button type="button" className={btn} onClick={thermal}>Thermal proxy</button>
        <button type="button" className={btn} onClick={p.onSignalsPreset}>X-Ray: signals only</button>
        <button type="button" className={btn} onClick={p.onExportStandalone}>Standalone export help</button>
      </div>
      <label className="block text-slate-400">Solder mask opacity
        <input type="range" min={0.1} max={1} step={0.05} defaultValue={0.82} className="w-full"
          aria-label="Solder mask opacity"
          onChange={(e) => p.onOpacity(parseFloat(e.target.value))} />
      </label>
      <div className="space-y-1">
        <div className="text-slate-400">Clearance rule (mm) — set same value in Measure tab nearest-clearance threshold</div>
        <input className={input} value={clearance} onChange={(e) => setClearance(e.target.value)} />
      </div>
      <div className="space-y-1">
        <button type="button" className={btn} onClick={() => diffRef.current?.click()}>Diff vs revision file…</button>
        <button type="button" className={btn} onClick={() => {
          downloadTextFile(JSON.stringify({ refdes: p.bomRows.map((r) => r.refDes) }, null, 2), 'board-refdes.json', 'application/json');
        }}>Export refdes for diff</button>
        <input ref={diffRef} type="file" accept=".json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void diff(f); }} />
        {diffResult && <div className="text-[11px] text-slate-300">{diffResult}</div>}
      </div>
      <div className="text-[10px] leading-tight text-slate-500">
        Camera: polar clamp prevents pole flip (viewer API has no up-vector). Measure: typed XY + snap clicks.
      </div>
    </div>
  );
}
