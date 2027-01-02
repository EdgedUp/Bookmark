import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPlus, Download, Eye, ListPlus, MapPin, Pin, Play, Radar, ShieldCheck, ShieldOff, X,
} from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import {
  auditFindingKey, loadAuditWaivers, saveAuditWaivers, type AuditWaiverEntry,
} from '../drc/auditWaivers';
import {
  EMC_CATEGORIES,
  type EmcAuditResult, type EmcCategory, type EmcFinding, type EmcSeverity,
  type EmcThresholds,
} from './emcStitching';
import { exportEmcAudit } from './emcExport';
import { createEmcWorkerClient, type EmcWorkerClient } from './emcWorkerClient';

export type { EmcPanelSettings } from './emcSettings';
export {
  EMC_DEFAULT_SETTINGS, normalizeEmcSettings, normalizeEmcSettingsRecord,
} from './emcSettings';
import {
  normalizeEmcSettings, type EmcPanelSettings,
} from './emcSettings';

export interface EmcPanelProps {
  settings: EmcPanelSettings;
  onSettingsChange: (s: EmcPanelSettings) => void;
  geometry: IpcBoardGeometry | null;
  stackup: IpcStackupData | null;
  boardName: string;
  boardSha256: string | null;
  redactionEnabled: boolean;
  removedRefDes: ReadonlySet<string>;
  jumpers?: ReadonlyArray<{ xMm: number; yMm: number; netName: string }>;
  result: EmcAuditResult | null;
  runSignature: string;
  activeFindingId: string | null;
  onSelectFinding: (f: EmcFinding | null) => void;
  onResultChange: (r: EmcAuditResult | null, signature: string) => void;
  onFocusFinding: (f: EmcFinding) => void;
  onPeekFinding: (f: EmcFinding) => void;
  onCreateFinding: (f: EmcFinding) => void;
  onPinAnnotation?: (f: EmcFinding) => void;
  onAddItinerary: (f: EmcFinding) => void;
  onWaiversChange?: (waivedCount: number) => void;
  onToast: (msg: string) => void;
}

const CATEGORIES: Array<EmcCategory | 'all'> = ['all', ...EMC_CATEGORIES];
let geoSeq = 0;
const geoIds = new WeakMap<object, number>();
function stableGeoId(obj: object | null): number {
  if (!obj) return 0;
  let id = geoIds.get(obj);
  if (!id) { geoSeq += 1; id = geoSeq; geoIds.set(obj, id); }
  return id;
}
const SEV_CLS: Record<EmcSeverity, string> = {
  severe: 'border-rose-400/80 bg-rose-950/60 text-rose-100',
  warning: 'border-amber-400/80 bg-amber-950/60 text-amber-100',
  info: 'border-sky-400/80 bg-sky-950/60 text-sky-100',
};

export interface EmcHeatmapTransform {
  px: (x: number) => number;
  py: (y: number) => number;
  invert: (pxX: number, pxY: number) => { x: number; y: number } | null;
}

export function drawEmcHeatmap(
  canvas: HTMLCanvasElement,
  geometry: IpcBoardGeometry | null,
  result: EmcAuditResult | null,
  opts: { redacted?: boolean; activeFindingId?: string | null } = {},
): EmcHeatmapTransform | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const W = canvas.width; const H = canvas.height;
  ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#eef4ff'; ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`EMC stitching heatmap — score ${result?.score ?? '—'}/100`, 24, 34);
  if (opts.redacted) {
    // Geometry is board data: under redaction show counts only.
    ctx.fillStyle = '#9db2d0'; ctx.font = '24px sans-serif';
    ctx.fillText('Board geometry withheld (redaction on).', 24, 80);
    if (result) {
      ctx.fillText(
        `${result.counts.severe} severe · ${result.counts.warning} warning · ${result.counts.info} info`,
        24, 118);
    }
    return null;
  }
  const b = geometry?.boardBoundsMm;
  if (!b || b.maxX <= b.minX || b.maxY <= b.minY) {
    ctx.fillStyle = '#9db2d0'; ctx.font = '24px sans-serif';
    ctx.fillText('No board bounds', 24, 80);
    return null;
  }
  const pad = 32; const top = 56;
  const sx = (W - pad * 2) / (b.maxX - b.minX);
  const sy = (H - top - pad) / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = pad + ((W - pad * 2) - (b.maxX - b.minX) * s) / 2;
  const oy = top + ((H - top - pad) - (b.maxY - b.minY) * s) / 2;
  const px = (x: number) => ox + (x - b.minX) * s;
  const py = (y: number) => oy + (b.maxY - y) * s;
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
  const outline = geometry?.profileOutline ?? [];
  ctx.beginPath();
  if (outline.length >= 3) {
    outline.forEach((p, i) => (i ? ctx.lineTo(px(p.x), py(p.y)) : ctx.moveTo(px(p.x), py(p.y))));
    ctx.closePath();
  } else {
    ctx.rect(px(b.minX), py(b.maxY), (b.maxX - b.minX) * s, (b.maxY - b.minY) * s);
  }
  ctx.stroke();
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2;
  for (const cut of geometry?.profileCutouts ?? []) {
    if (cut.length < 3) continue;
    ctx.beginPath();
    cut.forEach((p, i) => (i ? ctx.lineTo(px(p.x), py(p.y)) : ctx.moveTo(px(p.x), py(p.y))));
    ctx.closePath(); ctx.stroke();
  }
  const drawOrder = [...(result?.findings ?? [])].sort((a, b) =>
    ({ info: 0, warning: 1, severe: 2 }[a.severity])
    - ({ info: 0, warning: 1, severe: 2 }[b.severity]));
  for (const f of drawOrder) {
    const color = f.severity === 'severe' ? '#f43f5e'
      : f.severity === 'warning' ? '#f59e0b' : '#38bdf8';
    const r = 8 + f.risk / 6;
    const grad = ctx.createRadialGradient(px(f.xMm), py(f.yMm), 0, px(f.xMm), py(f.yMm), r * 2.2);
    grad.addColorStop(0, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(px(f.xMm), py(f.yMm), r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(f.xMm), py(f.yMm), 5, 0, Math.PI * 2); ctx.fill();
    if (f.suggestedStitch) {
      const sxp = px(f.suggestedStitch.xMm); const syp = py(f.suggestedStitch.yMm);
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sxp - 7, syp - 7); ctx.lineTo(sxp + 7, syp + 7);
      ctx.moveTo(sxp + 7, syp - 7); ctx.lineTo(sxp - 7, syp + 7);
      ctx.stroke();
    }
  }
  const activeFinding = (result?.findings ?? [])
    .find((f) => f.id === opts.activeFindingId);
  if (activeFinding) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px(activeFinding.xMm), py(activeFinding.yMm), 16, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Legend
  ctx.font = '20px sans-serif';
  const legend: Array<[string, string]> = [
    ['#f43f5e', 'severe'], ['#f59e0b', 'warning'], ['#38bdf8', 'info'],
  ];
  let lx = pad;
  for (const [color, label] of legend) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(lx + 8, H - 18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(label, lx + 22, H - 11);
    lx += 150;
  }
  ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(lx, H - 25); ctx.lineTo(lx + 14, H - 11);
  ctx.moveTo(lx + 14, H - 25); ctx.lineTo(lx, H - 11);
  ctx.stroke();
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('suggested stitch', lx + 22, H - 11);
  return {
    px, py,
    invert: (pxX, pxY) => ({
      x: b.minX + (pxX - ox) / s,
      y: b.maxY - (pxY - oy) / s,
    }),
  };
}

/** Local string state so clearing / typing 0.5 does not snap back
 *  to the default on every keystroke; commits on blur/Enter. */
function ThresholdInput({ label, value, onCommit }: {
  label: string; value: number; onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const v = Number(text);
    if (Number.isFinite(v) && v > 0) onCommit(v);
    else setText(String(value));
  };
  return (
    <input
      type="number" step="0.01" min="0" value={text}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className="w-20 rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-100"
    />
  );
}

export function EmcPanel(props: EmcPanelProps) {
  const settings = normalizeEmcSettings(props.settings);
  const { thresholds, highSpeedTags: hsTags, groundTags, powerTags, signalTags } = settings;
  const setThresholds = (fn: (t: EmcThresholds) => EmcThresholds) =>
    props.onSettingsChange({ ...settings, thresholds: fn(thresholds) });
  const result = props.result;
  const [category, setCategory] = useState<EmcCategory | 'all'>('all');
  const [severity, setSeverity] = useState<EmcSeverity | 'all'>('all');
  const [waivers, setWaivers] = useState<Record<string, AuditWaiverEntry>>(
    () => loadAuditWaivers('emc', props.boardSha256),
  );
  const [showWaived, setShowWaived] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  useEffect(() => {
    setWaivers(loadAuditWaivers('emc', props.boardSha256));
  }, [props.boardSha256]);
  const toggleWaiver = (f: EmcFinding) => {
    if (props.redactionEnabled) {
      props.onToast('Waiving withheld while redaction is on (waiver stores net/layer key).');
      return;
    }
    const key = auditFindingKey('emc', f);
    setWaivers((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
        props.onToast(`Unwaived EMC ${f.category}`);
      } else {
        next[key] = {
          key, kind: 'emc', category: f.category,
          reason: 'Reviewed / accepted', waivedAt: Date.now(),
        };
        props.onToast(`Waived EMC ${f.category} (saved for this board)`);
      }
      saveAuditWaivers('emc', props.boardSha256, next);
      return next;
    });
  };
  const updateWaiverReason = (key: string, reason: string) => {
    setWaivers((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      const next = { ...prev, [key]: { ...existing, reason } };
      saveAuditWaivers('emc', props.boardSha256, next);
      return next;
    });
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const transformRef = useRef<EmcHeatmapTransform | null>(null);
  const workerRef = useRef<EmcWorkerClient | null>(null);
  const runSeqRef = useRef(0);
  const sigRef = useRef('');
  const geoRef = useRef(props.geometry);
  geoRef.current = props.geometry;
  const exportingRef = useRef(false);
  // Geometry-object identity: boardSha256 can be null or a weak
  // fallback hash, so signature must distinguish board loads.
  const geoId = stableGeoId(props.geometry);
  const stackupId = stableGeoId(props.stackup);
  const runSignature = props.runSignature;

  const signature = useMemo(
    () => JSON.stringify({
      board: props.boardSha256, geoId, stackupId,
      thresholds, hsTags, groundTags, powerTags, signalTags,
      removed: [...props.removedRefDes].sort(),
      jumpers: (props.jumpers ?? []).map((j) => `${j.netName}@${j.xMm},${j.yMm}`).sort(),
    }),
    [props.boardSha256, geoId, stackupId, thresholds, hsTags, groundTags,
      powerTags, signalTags, props.removedRefDes, props.jumpers],
  );
  const stale = Boolean(result) && runSignature !== signature;
  sigRef.current = signature;

  useEffect(() => {
    if (canvasRef.current) {
      transformRef.current = drawEmcHeatmap(
        canvasRef.current, props.geometry, result,
        { redacted: props.redactionEnabled, activeFindingId: props.activeFindingId });
    }
  }, [props.geometry, result, props.redactionEnabled, props.activeFindingId]);

  useEffect(() => () => {
    runSeqRef.current++;
    workerRef.current?.dispose();
    workerRef.current = null;
  }, []);

  const splitTags = (v: string) => v.split(/[,\s]+/).filter(Boolean);
  const run = async () => {
    const seq = ++runSeqRef.current;
    const runGeometry = props.geometry;
    if (!workerRef.current) workerRef.current = createEmcWorkerClient();
    setRunning('running');
    try {
      const r = await workerRef.current.run(props.geometry, props.stackup, {
        thresholds,
        highSpeedNets: splitTags(hsTags),
        groundNets: splitTags(groundTags),
        powerNets: splitTags(powerTags),
        signalNets: splitTags(signalTags),
        removedRefDes: props.removedRefDes,
        jumpers: props.jumpers,
      }, (stage) => { if (runSeqRef.current === seq) setRunning(stage); });
      if (runSeqRef.current !== seq) return; // superseded/canceled
      if (geoRef.current !== runGeometry) {
        props.onToast('EMC audit discarded — board changed during run.');
        return;
      }
      props.onSelectFinding(null);
      props.onResultChange(r, signature);
      props.onToast(
        `EMC stitching audit: score ${r.score}/100, ${r.counts.severe} severe, ${r.counts.warning} warning.`);
    } catch (err) {
      if (runSeqRef.current !== seq) return;
      const msg = err instanceof Error ? err.message : String(err);
      props.onToast(/cancel/i.test(msg) ? 'EMC audit canceled.' : `EMC audit failed: ${msg}`);
    } finally {
      if (runSeqRef.current === seq) setRunning(null);
    }
  };
  const cancelRun = () => {
    runSeqRef.current++;
    workerRef.current?.cancel();
    setRunning(null);
  };

  const waivedCount = useMemo(
    () => (result?.findings ?? []).filter((f) => Boolean(waivers[auditFindingKey('emc', f)])).length,
    [result, waivers],
  );
  useEffect(() => {
    props.onWaiversChange?.(waivedCount);
  }, [waivedCount, props.onWaiversChange]);
  const shown = (result?.findings ?? []).filter(
    (f) => (category === 'all' || f.category === category)
      && (severity === 'all' || f.severity === severity)
      && (showWaived || !waivers[auditFindingKey('emc', f)]));
  const active = result?.findings.find((f) => f.id === props.activeFindingId) ?? null;
  // Group per-via duplicates by category+net with counts.
  const groups = useMemo(() => {
    const map = new Map<string, EmcFinding[]>();
    for (const f of shown) {
      const key = `${f.category}|${props.redactionEnabled ? 'NET' : f.netName}`;
      const arr = map.get(key) ?? [];
      arr.push(f);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [shown, props.redactionEnabled]);

  const onHeatmapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (props.redactionEnabled || !result?.findings.length) return;
    const canvas = canvasRef.current;
    const transform = transformRef.current;
    if (!canvas || !transform) return;
    const rect = canvas.getBoundingClientRect();
    const pxX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const pxY = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const pt = transform.invert(pxX, pxY);
    if (!pt) return;
    let best: EmcFinding | null = null; let bestD = Infinity;
    for (const f of result.findings) {
      const d = Math.hypot(f.xMm - pt.x, f.yMm - pt.y);
      if (d < bestD) { bestD = d; best = f; }
    }
    const b = props.geometry?.boardBoundsMm;
    const maxDist = b
      ? Math.max(2, Math.hypot(b.maxX - b.minX, b.maxY - b.minY) * 0.03) : 2;
    if (best && bestD <= maxDist) {
      props.onSelectFinding(best);
      if (!stale) props.onFocusFinding(best);
    }
  };

  const doExport = async () => {
    if (exportingRef.current) return;
    if (!result || !canvasRef.current) { props.onToast('Run the EMC audit first.'); return; }
    exportingRef.current = true;
    try {
    const canvas = canvasRef.current;
    // Export capture without the active-selection ring.
    drawEmcHeatmap(canvas, props.geometry, result,
      { redacted: props.redactionEnabled, activeFindingId: null });
    const jpeg = canvas.toDataURL('image/jpeg', 0.9);
    const pngBytes = await new Promise<Uint8Array>((resolve) => {
      canvas.toBlob(async (blob) => {
        resolve(blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array(0));
      }, 'image/png');
    });
    transformRef.current = drawEmcHeatmap(canvas, props.geometry, result,
      { redacted: props.redactionEnabled, activeFindingId: props.activeFindingId });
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
      heatmapJpegDataUrl: jpeg,
      downloadText: (content, filename, opts) =>
        downloadTextFile(content, filename, 'text/markdown;charset=utf-8', opts),
      downloadBundle: (bytes, filename, opts) =>
        downloadBlobFile(new Blob([bytes as BlobPart], { type: 'application/zip' }), filename, opts),
      toast: props.onToast,
    });
    } finally {
      exportingRef.current = false;
    }
  };

  const num = (label: string, key: keyof EmcThresholds) => (
    <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
      {label}
      <ThresholdInput
        key={`${key}:${thresholds[key]}`}
        label={label} value={thresholds[key]}
        onCommit={(v) => setThresholds((t) => ({ ...t, [key]: v }))}
      />
    </label>
  );
  const tagInput = (
    label: string, value: string, key: keyof EmcPanelSettings, placeholder: string,
  ) => (
    <label className="block text-[11px] text-slate-300">
      {label}
      <input value={props.redactionEnabled ? '' : value} aria-label={label}
        type={props.redactionEnabled ? 'password' : 'text'}
        readOnly={props.redactionEnabled}
        placeholder={props.redactionEnabled ? 'withheld (redaction on)' : placeholder}
        onChange={(e) => props.onSettingsChange({ ...settings, [key]: e.target.value })}
        className="mt-0.5 w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-100" />
    </label>
  );
  const findingButton = (f: EmcFinding) => (
    <button type="button" data-emc-finding={f.id}
      onClick={() => {
        props.onSelectFinding(f);
        if (!stale) props.onFocusFinding(f);
      }}
      className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] ${SEV_CLS[f.severity]} ${f.id === props.activeFindingId ? 'ring-2 ring-cyan-400' : ''}`}>
      <span className="font-semibold">{f.severity.toUpperCase()} {f.category}</span>
      {' '}{props.redactionEnabled ? 'NET' : f.netName}
      {!props.redactionEnabled && f.measuredMm !== null && ` · ${f.measuredMm.toFixed(2)} mm`}
      {` · risk ${f.risk}`}
      <span className="block opacity-80">
        {props.redactionEnabled ? 'Finding detail withheld (redaction on).' : f.evidence}
      </span>
    </button>
  );

  return (
    <section id="design-check-emc" aria-label="EMC stitching audit" className="mt-4 rounded-xl border border-slate-700 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Radar className="h-4 w-4 text-cyan-300" />
        <h3 className="text-sm font-semibold text-slate-100">EMC Stitching Audit</h3>
        {result && (
          <span className="rounded-full border border-cyan-400/60 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">
            Score {result.score}/100 · {result.counts.severe} severe · {result.counts.warning} warning
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          {running ? (
            <button type="button" onClick={cancelRun} data-testid="emc-cancel"
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400 px-2.5 py-1 text-[11px] font-semibold text-rose-100">
              <X className="h-3 w-3" /> Cancel ({running})
            </button>
          ) : (
            <button type="button" onClick={() => void run()} disabled={!props.geometry} data-testid="emc-run"
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40">
              <Play className="h-3 w-3" /> Run audit
            </button>
          )}
          <button type="button" onClick={() => void doExport()} disabled={!result}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-500 px-2.5 py-1 text-[11px] font-semibold text-slate-100 disabled:opacity-40">
            <Download className="h-3 w-3" /> Export ZIP
          </button>
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        Return-current discontinuities: stitch distance in the correct return domain,
        reference transitions, plane splits/perforation, ground islands/density,
        edge/cutout/connector/chassis returns, diff-pair asymmetry. Heuristic — not EMC compliance.
        {props.removedRefDes.size > 0 && ' WHAT-IF removals applied.'}
        {stale && ' Inputs changed since run — re-run before exporting.'}
      </p>
      <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {num('Stitch warn mm', 'stitchWarnMm')}
        {num('Stitch severe mm', 'stitchSevereMm')}
        {num('High-speed warn mm', 'highSpeedWarnMm')}
        {num('High-speed severe mm', 'highSpeedSevereMm')}
        {num('Edge gap warn mm', 'edgeGapWarnMm')}
        {num('Edge gap severe mm', 'edgeGapSevereMm')}
        {num('Connector warn mm', 'connectorWarnMm')}
        {num('Connector severe mm', 'connectorSevereMm')}
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {tagInput('High-speed net tags', hsTags, 'highSpeedTags', 'e.g. CLK_100M, USB_*')}
        {tagInput('Ground net overrides', groundTags, 'groundTags', 'e.g. MYREF, SHIELD_*')}
        {tagInput('Power net overrides', powerTags, 'powerTags', 'e.g. VSYS, CORE_RAIL')}
        {tagInput('Force-signal overrides', signalTags, 'signalTags', 'e.g. GND_SENSE')}
      </div>
      <canvas ref={canvasRef} width={1280} height={840} data-testid="emc-heatmap"
        role="img" aria-label="EMC finding heatmap (use findings list for keyboard access)"
        onClick={onHeatmapClick}
        title={props.redactionEnabled ? undefined : 'Click a hotspot to focus the nearest finding'}
        className="mt-2 w-full cursor-pointer rounded-lg border border-slate-700" />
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
            {waivedCount > 0 && (
              <button type="button" onClick={() => setShowWaived((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-semibold ${showWaived ? 'border-cyan-400 text-cyan-200' : 'border-slate-600 text-slate-300'}`}>
                {showWaived ? <ShieldCheck className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                {showWaived ? 'Hide' : 'Show'} waived ({waivedCount})
              </button>
            )}
            <span className="text-[11px] text-slate-400">
              {shown.length} shown · {result.stats.signalVias} signal vias · {result.stats.groundVias} ground vias/pins
              {result.stats.truncated
                ? ` · capped (${result.stats.shownFindings ?? shown.length} of ${result.stats.totalFindings ?? '?'})`
                : ''}
            </span>
          </div>
          <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
            {groups.map(([key, items]) => (
              items.length === 1 ? (
                <div key={key}>{findingButton(items[0])}</div>
              ) : (
                <details key={key} open={items.some((f) => f.id === props.activeFindingId)}>
                  <summary className="cursor-pointer rounded-lg border border-slate-600 px-2 py-1.5 text-[11px] font-semibold text-slate-200">
                    {items[0].category} — {props.redactionEnabled ? 'NET' : items[0].netName} × {items.length}
                    {' '}({items.filter((f) => f.severity === 'severe').length} severe)
                  </summary>
                  <div className="mt-1 space-y-1 pl-2">
                    {items.map((f) => <div key={f.id}>{findingButton(f)}</div>)}
                  </div>
                </details>
              )
            ))}
            {!shown.length && <div className="text-[11px] text-slate-400">No findings at current thresholds/filters.</div>}
          </div>
          {active && (() => {
            const waiverKey = auditFindingKey('emc', active);
            const activeWaiver = waivers[waiverKey];
            return (
            <div className="mt-2 rounded-lg border border-slate-600 p-2 text-[11px] text-slate-200">
              <div className="flex items-center gap-2 font-semibold">
                <span>{active.category} — {props.redactionEnabled ? 'NET' : active.netName}</span>
                {activeWaiver && <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[9px] uppercase text-slate-300">Waived</span>}
              </div>
              <div>{props.redactionEnabled ? 'Finding detail withheld (redaction on).' : active.evidence}</div>
              {!props.redactionEnabled && (
                <>
                  <div className="text-slate-400">{active.suggestion}</div>
                  <div className="text-slate-400">
                    Detour est. {active.detourMm.toFixed(2)} mm · confidence {active.confidence}
                    {active.referenceLayerName && ` · reference ${active.referenceNetName ?? ''} on ${active.referenceLayerName}`}
                    {active.suggestedStitch && ` · suggested stitch (${active.suggestedStitch.xMm.toFixed(1)}, ${active.suggestedStitch.yMm.toFixed(1)}) mm`}
                  </div>
                </>
              )}
              {activeWaiver && !props.redactionEnabled && (
                <input
                  type="text"
                  aria-label="EMC waiver reason"
                  value={activeWaiver.reason}
                  onChange={(e) => updateWaiverReason(waiverKey, e.target.value)}
                  placeholder="Waiver rationale..."
                  className="mt-1.5 w-full rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                />
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" disabled={stale} onClick={() => props.onFocusFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <MapPin className="h-3 w-3" /> Focus
                </button>
                <button type="button" disabled={stale} onClick={() => props.onPeekFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <Eye className="h-3 w-3" /> Peek plane
                </button>
                <button type="button" disabled={stale} onClick={() => props.onCreateFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <ClipboardPlus className="h-3 w-3" /> Review finding
                </button>
                {props.onPinAnnotation && (
                  <button type="button" disabled={stale || props.redactionEnabled}
                    title={props.redactionEnabled ? 'Withheld while redaction is on' : undefined}
                    onClick={() => props.onPinAnnotation?.(active)}
                    className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                    <Pin className="h-3 w-3" /> Pin 3D
                  </button>
                )}
                <button type="button" disabled={stale} onClick={() => props.onAddItinerary(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <ListPlus className="h-3 w-3" /> Itinerary stop
                </button>
                <button type="button" disabled={stale || props.redactionEnabled}
                  title={props.redactionEnabled ? 'Withheld while redaction is on' : undefined}
                  onClick={() => toggleWaiver(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  {activeWaiver ? <ShieldCheck className="h-3 w-3" /> : <ShieldOff className="h-3 w-3" />}
                  {activeWaiver ? 'Unwaive' : 'Waive'}
                </button>
              </div>
            </div>
            );
          })()}
          <ul className="mt-2 list-disc pl-4 text-[10px] text-slate-500">
            {result.caveats.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
