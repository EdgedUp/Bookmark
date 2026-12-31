import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPlus, Download, Eye, ListPlus, MapPin, Play, Radar,
} from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import {
  EMC_DEFAULT_THRESHOLDS, runEmcStitchingAudit,
  type EmcAuditResult, type EmcCategory, type EmcFinding, type EmcSeverity,
  type EmcThresholds,
} from './emcStitching';
import { exportEmcAudit } from './emcExport';

export interface EmcPanelSettings {
  thresholds: EmcThresholds;
  highSpeedTags: string;
  groundTags: string;
  powerTags: string;
}
export const EMC_DEFAULT_SETTINGS: EmcPanelSettings = {
  thresholds: EMC_DEFAULT_THRESHOLDS,
  highSpeedTags: '', groundTags: '', powerTags: '',
};

export interface EmcPanelProps {
  /** Controlled settings: live in App (persisted per board) so tab
   *  switches do not reset thresholds/tags and stale the result. */
  settings: EmcPanelSettings;
  onSettingsChange: (s: EmcPanelSettings) => void;
  geometry: IpcBoardGeometry | null;
  stackup: IpcStackupData | null;
  boardName: string;
  boardSha256: string | null;
  redactionEnabled: boolean;
  removedRefDes: ReadonlySet<string>;
  /** What-if ground jumpers (endpoint where ground is tied in). */
  jumpers?: ReadonlyArray<{ xMm: number; yMm: number; netName: string }>;
  /** Controlled result: lives in App so tab switches don't orphan
   *  the 3D pins from the panel (or vice versa). */
  result: EmcAuditResult | null;
  runSignature: string;
  activeFindingId: string | null;
  onSelectFinding: (f: EmcFinding | null) => void;
  onResultChange: (r: EmcAuditResult | null, signature: string) => void;
  onFocusFinding: (f: EmcFinding) => void;
  onPeekFinding: (f: EmcFinding) => void;
  onCreateFinding: (f: EmcFinding) => void;
  onAddItinerary: (f: EmcFinding) => void;
  onToast: (msg: string) => void;
}

const CATEGORIES: Array<EmcCategory | 'all'> = [
  'all', 'via-stitch', 'reference-transition', 'plane-split',
  'ground-island', 'edge-stitch', 'connector-return',
];
const SEV_CLS: Record<EmcSeverity, string> = {
  severe: 'border-rose-400/80 bg-rose-950/60 text-rose-100',
  warning: 'border-amber-400/80 bg-amber-950/60 text-amber-100',
  info: 'border-sky-400/80 bg-sky-950/60 text-sky-100',
};

export function drawEmcHeatmap(
  canvas: HTMLCanvasElement,
  geometry: IpcBoardGeometry | null,
  result: EmcAuditResult | null,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width; const H = canvas.height;
  ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, W, H);
  const b = geometry?.boardBoundsMm;
  if (!b || b.maxX <= b.minX || b.maxY <= b.minY) {
    ctx.fillStyle = '#9db2d0'; ctx.font = '13px sans-serif';
    ctx.fillText('No board bounds', 12, 24);
    return;
  }
  const pad = 16;
  const sx = (W - pad * 2) / (b.maxX - b.minX);
  const sy = (H - pad * 2) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const px = (x: number) => pad + (x - b.minX) * s;
  const py = (y: number) => H - pad - (y - b.minY) * s;
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
  const outline = geometry?.profileOutline ?? [];
  ctx.beginPath();
  if (outline.length >= 3) {
    outline.forEach((p, i) => (i ? ctx.lineTo(px(p.x), py(p.y)) : ctx.moveTo(px(p.x), py(p.y))));
    ctx.closePath();
  } else {
    ctx.rect(px(b.minX), py(b.maxY), (b.maxX - b.minX) * s, (b.maxY - b.minY) * s);
  }
  ctx.stroke();
  for (const f of result?.findings ?? []) {
    const color = f.severity === 'severe' ? '#f43f5e'
      : f.severity === 'warning' ? '#f59e0b' : '#38bdf8';
    const r = 4 + f.risk / 12;
    const grad = ctx.createRadialGradient(px(f.xMm), py(f.yMm), 0, px(f.xMm), py(f.yMm), r * 2.2);
    grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(px(f.xMm), py(f.yMm), r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(f.xMm), py(f.yMm), 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#eef4ff'; ctx.font = 'bold 13px sans-serif';
  ctx.fillText(`EMC stitching heatmap — score ${result?.score ?? '—'}/100`, pad, 14);
}

export function EmcPanel(props: EmcPanelProps) {
  const { thresholds, highSpeedTags: hsTags, groundTags, powerTags } = props.settings;
  const setThresholds = (fn: (t: EmcThresholds) => EmcThresholds) =>
    props.onSettingsChange({ ...props.settings, thresholds: fn(thresholds) });
  const setHsTags = (v: string) =>
    props.onSettingsChange({ ...props.settings, highSpeedTags: v });
  const result = props.result;
  const [category, setCategory] = useState<EmcCategory | 'all'>('all');
  const [severity, setSeverity] = useState<EmcSeverity | 'all'>('all');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigRef = useRef('');
  const runSignature = props.runSignature;

  const signature = useMemo(
    () => JSON.stringify({
      board: props.boardSha256, thresholds, hsTags, groundTags, powerTags,
      removed: [...props.removedRefDes].sort(),
      jumpers: (props.jumpers ?? []).map((j) => `${j.netName}@${j.xMm},${j.yMm}`).sort(),
    }),
    [props.boardSha256, thresholds, hsTags, groundTags, powerTags, props.removedRefDes, props.jumpers],
  );
  const stale = Boolean(result) && runSignature !== signature;
  sigRef.current = signature;

  // Board-change clearing is owned by App (result is controlled).
  useEffect(() => {
    if (canvasRef.current) drawEmcHeatmap(canvasRef.current, props.geometry, result);
  }, [props.geometry, result]);

  const run = () => {
    const r = runEmcStitchingAudit(props.geometry, props.stackup, {
      thresholds,
      highSpeedNets: hsTags.split(/[,\s]+/).filter(Boolean),
      groundNets: groundTags.split(/[,\s]+/).filter(Boolean),
      powerNets: powerTags.split(/[,\s]+/).filter(Boolean),
      removedRefDes: props.removedRefDes,
      jumpers: props.jumpers,
    });
    // Finding ids are positional: a stale active id would point at a
    // different finding in the new result.
    props.onSelectFinding(null);
    props.onResultChange(r, signature);
    props.onToast(
      `EMC stitching audit: score ${r.score}/100, ${r.counts.severe} severe, ${r.counts.warning} warning.`);
  };

  const shown = (result?.findings ?? []).filter(
    (f) => (category === 'all' || f.category === category)
      && (severity === 'all' || f.severity === severity));
  const active = result?.findings.find((f) => f.id === props.activeFindingId) ?? null;

  const doExport = async () => {
    if (!result || !canvasRef.current) { props.onToast('Run the EMC audit first.'); return; }
    const canvas = canvasRef.current;
    const pngBytes = await new Promise<Uint8Array>((resolve) => {
      canvas.toBlob(async (blob) => {
        resolve(blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array(0));
      }, 'image/png');
    });
    await exportEmcAudit({
      model: {
        boardName: props.boardName || 'board',
        exportedAtIso: new Date().toISOString(), result,
      },
      signature: runSignature, getLiveSignature: () => sigRef.current,
      localRedact: props.redactionEnabled,
      boardName: props.boardName || 'board',
      sourceSha256: props.boardSha256,
      heatmapPngBytes: pngBytes,
      heatmapJpegDataUrl: canvas.toDataURL('image/jpeg', 0.9),
      downloadText: (content, filename, opts) =>
        downloadTextFile(content, filename, 'text/markdown;charset=utf-8', opts),
      downloadBundle: (bytes, filename, opts) =>
        downloadBlobFile(new Blob([bytes as BlobPart], { type: 'application/zip' }), filename, opts),
      toast: props.onToast,
    });
  };

  const num = (label: string, key: keyof EmcThresholds) => (
    <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
      {label}
      <input
        type="number" step="0.01" min="0" value={thresholds[key]}
        aria-label={label}
        onChange={(e) => setThresholds((t) => ({ ...t, [key]: Number(e.target.value) || 0 }))}
        className="w-20 rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-100"
      />
    </label>
  );

  return (
    <section aria-label="EMC stitching audit" className="mt-4 rounded-xl border border-slate-700 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Radar className="h-4 w-4 text-cyan-300" />
        <h3 className="text-sm font-semibold text-slate-100">EMC Stitching Audit</h3>
        {result && (
          <span className="rounded-full border border-cyan-400/60 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">
            Score {result.score}/100 · {result.counts.severe} severe · {result.counts.warning} warning
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          <button type="button" onClick={run} disabled={!props.geometry} data-testid="emc-run"
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40">
            <Play className="h-3 w-3" /> Run audit
          </button>
          <button type="button" onClick={() => void doExport()} disabled={!result}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-500 px-2.5 py-1 text-[11px] font-semibold text-slate-100 disabled:opacity-40">
            <Download className="h-3 w-3" /> Export ZIP
          </button>
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        Return-current discontinuities: stitch-via distance, reference transitions,
        plane splits, ground islands, edge/connector returns. Heuristic — not EMC compliance.
        {props.removedRefDes.size > 0 && ' WHAT-IF removals applied.'}
        {stale && ' Inputs changed since run — re-run before exporting.'}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        {num('Stitch warn mm', 'stitchWarnMm')}
        {num('Stitch severe mm', 'stitchSevereMm')}
        {num('High-speed warn mm', 'highSpeedWarnMm')}
        {num('High-speed severe mm', 'highSpeedSevereMm')}
        {num('Edge gap warn mm', 'edgeGapWarnMm')}
        {num('Edge gap severe mm', 'edgeGapSevereMm')}
        {num('Connector warn mm', 'connectorWarnMm')}
        {num('Connector severe mm', 'connectorSevereMm')}
      </div>
      <label className="mt-2 block text-[11px] text-slate-300">
        High-speed net tags (comma separated)
        <input value={hsTags} onChange={(e) => setHsTags(e.target.value)}
          placeholder="e.g. CLK_100M, USB_DP"
          className="mt-0.5 w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-100" />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block text-[11px] text-slate-300">
          Ground net overrides
          <input value={groundTags} aria-label="Ground net overrides"
            onChange={(e) => props.onSettingsChange({ ...props.settings, groundTags: e.target.value })}
            placeholder="e.g. MYREF, SHIELD_GND"
            className="mt-0.5 w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-100" />
        </label>
        <label className="block text-[11px] text-slate-300">
          Power net overrides
          <input value={powerTags} aria-label="Power net overrides"
            onChange={(e) => props.onSettingsChange({ ...props.settings, powerTags: e.target.value })}
            placeholder="e.g. VSYS, CORE_RAIL"
            className="mt-0.5 w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-100" />
        </label>
      </div>
      <canvas ref={canvasRef} width={640} height={420} data-testid="emc-heatmap"
        className="mt-2 w-full rounded-lg border border-slate-700" />
      {result && (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <select value={category} aria-label="EMC category filter"
              onChange={(e) => setCategory(e.target.value as EmcCategory | 'all')}
              className="rounded border border-slate-600 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={severity} aria-label="EMC severity filter"
              onChange={(e) => setSeverity(e.target.value as EmcSeverity | 'all')}
              className="rounded border border-slate-600 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100">
              {(['all', 'severe', 'warning', 'info'] as const).map((s) => (
                <option key={s} value={s}>{s}</option>))}
            </select>
            <span className="text-[11px] text-slate-400">
              {shown.length} shown{shown.length > 100 ? ' (first 100 listed)' : ''} · {result.stats.signalVias} signal vias · {result.stats.groundVias} ground vias
              {result.stats.truncated ? ' · truncated' : ''}
            </span>
          </div>
          <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto">
            {shown.slice(0, 100).map((f) => (
              <li key={f.id}>
                <button type="button" data-emc-finding={f.id}
                  onClick={() => { props.onSelectFinding(f); props.onFocusFinding(f); }}
                  className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] ${SEV_CLS[f.severity]} ${f.id === props.activeFindingId ? 'ring-2 ring-cyan-400' : ''}`}>
                  <span className="font-semibold">{f.severity.toUpperCase()} {f.category}</span>
                  {' '}{props.redactionEnabled ? 'NET' : f.netName}
                  {!props.redactionEnabled && f.measuredMm !== null && ` · ${f.measuredMm.toFixed(2)} mm`}
                  {` · risk ${f.risk}`}
                  <span className="block opacity-80">
                    {props.redactionEnabled ? 'Finding detail withheld (redaction on).' : f.evidence}
                  </span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="text-[11px] text-slate-400">No findings at current thresholds/filters.</li>}
          </ul>
          {active && (
            <div className="mt-2 rounded-lg border border-slate-600 p-2 text-[11px] text-slate-200">
              <div className="font-semibold">{active.category} — {props.redactionEnabled ? 'NET' : active.netName}</div>
              <div>{props.redactionEnabled ? 'Finding detail withheld (redaction on).' : active.evidence}</div>
              {!props.redactionEnabled && (
                <>
                  <div className="text-slate-400">{active.suggestion}</div>
                  <div className="text-slate-400">
                    Detour est. {active.detourMm.toFixed(2)} mm · confidence {active.confidence}
                    {active.suggestedStitch && ` · suggested stitch (${active.suggestedStitch.xMm.toFixed(1)}, ${active.suggestedStitch.yMm.toFixed(1)}) mm`}
                  </div>
                </>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => props.onFocusFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <MapPin className="h-3 w-3" /> Focus
                </button>
                <button type="button" onClick={() => props.onPeekFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <Eye className="h-3 w-3" /> Peek plane
                </button>
                <button type="button" onClick={() => props.onCreateFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <ClipboardPlus className="h-3 w-3" /> Review finding
                </button>
                <button type="button" onClick={() => props.onAddItinerary(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <ListPlus className="h-3 w-3" /> Itinerary stop
                </button>
              </div>
            </div>
          )}
          <ul className="mt-2 list-disc pl-4 text-[10px] text-slate-500">
            {result.caveats.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
