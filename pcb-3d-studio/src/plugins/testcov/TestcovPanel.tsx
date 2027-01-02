import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPlus, Crosshair, Download, ListPlus, MapPin, Pin, Play, ShieldCheck, ShieldOff, X,
} from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { downloadBlobFile, downloadTextFile } from '../../utils/exportPipeline';
import {
  auditFindingKey, loadAuditWaivers, saveAuditWaivers, type AuditWaiverEntry,
} from '../drc/auditWaivers';
import {
  TESTCOV_CATEGORIES,
  type TestcovAuditResult, type TestcovCategory, type TestcovFinding, type TestcovSeverity,
  type TestcovThresholds,
} from './testCoverage';
import { exportTestcovAudit } from './testcovExport';
import { createTestcovWorkerClient, type TestcovWorkerClient } from './testcovWorkerClient';

export type { TestcovPanelSettings } from './testcovSettings';
export {
  TESTCOV_DEFAULT_SETTINGS, normalizeTestcovSettings, normalizeTestcovSettingsRecord,
} from './testcovSettings';
import {
  normalizeTestcovSettings, testcovRunSignature, type TestcovPanelSettings,
} from './testcovSettings';

export interface TestcovPanelProps {
  settings: TestcovPanelSettings;
  onSettingsChange: (s: TestcovPanelSettings) => void;
  geometry: IpcBoardGeometry | null;
  boardName: string;
  boardSha256: string | null;
  redactionEnabled: boolean;
  removedRefDes: ReadonlySet<string>;
  result: TestcovAuditResult | null;
  runSignature: string;
  activeFindingId: string | null;
  onSelectFinding: (f: TestcovFinding | null) => void;
  onResultChange: (r: TestcovAuditResult | null, signature: string) => void;
  onFocusFinding: (f: TestcovFinding) => void;
  onCreateFinding: (f: TestcovFinding) => void;
  onPinAnnotation?: (f: TestcovFinding) => void;
  onAddItinerary: (f: TestcovFinding) => void;
  onWaiversChange?: (waivedCount: number) => void;
  onToast: (msg: string) => void;
  /** Reports staleness so App can hide 3D pins for stale findings. */
  onStaleChange?: (stale: boolean) => void;
  /** Board identity; uncommitted threshold text must not commit
   *  to a different board after a swap. */
  boardKey?: string;
}

const CATEGORIES: Array<TestcovCategory | 'all'> = ['all', ...TESTCOV_CATEGORIES];
const SEV_CLS: Record<TestcovSeverity, string> = {
  severe: 'border-rose-400/80 bg-rose-950/60 text-rose-100',
  warning: 'border-amber-400/80 bg-amber-950/60 text-amber-100',
  info: 'border-sky-400/80 bg-sky-950/60 text-sky-100',
};

export interface TestcovHeatmapTransform {
  px: (x: number) => number;
  py: (y: number) => number;
  invert: (pxX: number, pxY: number) => { x: number; y: number } | null;
}

export function drawTestcovHeatmap(
  canvas: HTMLCanvasElement,
  geometry: IpcBoardGeometry | null,
  result: TestcovAuditResult | null,
  opts: { redacted?: boolean; activeFindingId?: string | null; stale?: boolean } = {},
): TestcovHeatmapTransform | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const W = canvas.width; const H = canvas.height;
  ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#eef4ff'; ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`${opts.stale ? 'STALE — re-run · ' : ''}Test coverage heatmap — score ${result?.score == null ? 'n/a' : `${result.score}/100`}${result?.stats.whatIf ? ' · WHAT-IF' : ''}${result?.stats.listTruncated ? ` · capped ${result.stats.shownFindings ?? ''}/${result.stats.totalFindings ?? ''}` : ''}`, 24, 34);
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

export function TestcovPanel(props: TestcovPanelProps) {
  const settings = useMemo(
    () => normalizeTestcovSettings(props.settings), [props.settings]);
  const { thresholds, groundTags, powerTags, signalTags, criticalTags } = settings;
  const setThresholds = (fn: (t: TestcovThresholds) => TestcovThresholds) =>
    props.onSettingsChange({ ...settings, thresholds: fn(thresholds) });
  const result = props.result;
  const [category, setCategory] = useState<TestcovCategory | 'all'>('all');
  const [severity, setSeverity] = useState<TestcovSeverity | 'all'>('all');
  const [waivers, setWaivers] = useState<Record<string, AuditWaiverEntry>>(
    () => loadAuditWaivers('testcov', props.boardSha256),
  );
  const [showWaived, setShowWaived] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  useEffect(() => {
    setWaivers(loadAuditWaivers('testcov', props.boardSha256));
  }, [props.boardSha256]);
  const toggleWaiver = (f: TestcovFinding) => {
    if (props.redactionEnabled) {
      props.onToast('Waiving withheld while redaction is on (waiver stores net/layer key).');
      return;
    }
    const key = auditFindingKey('testcov', f);
    setWaivers((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
        props.onToast(`Unwaived test coverage ${f.category}`);
      } else {
        next[key] = {
          key, kind: 'testcov', category: f.category,
          reason: 'Reviewed / accepted', waivedAt: Date.now(),
        };
        props.onToast(`Waived test coverage ${f.category} (saved for this board)`);
      }
      saveAuditWaivers('testcov', props.boardSha256, next);
      return next;
    });
  };
  const updateWaiverReason = (key: string, reason: string) => {
    setWaivers((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      const next = { ...prev, [key]: { ...existing, reason } };
      saveAuditWaivers('testcov', props.boardSha256, next);
      return next;
    });
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const transformRef = useRef<TestcovHeatmapTransform | null>(null);
  const workerRef = useRef<TestcovWorkerClient | null>(null);
  const runSeqRef = useRef(0);
  const sigRef = useRef('');
  const geoRef = useRef(props.geometry);
  geoRef.current = props.geometry;
  const propsRef = useRef(props);
  propsRef.current = props;
  const exportingRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [showAllFindings, setShowAllFindings] = useState(false);
  const redactionRef = useRef(props.redactionEnabled);
  redactionRef.current = props.redactionEnabled;
  const runningRef = useRef<string | null>(null);
  // Geometry-object identity: boardSha256 can be null or a weak
  // fallback hash, so signature must distinguish board loads.
  const runSignature = props.runSignature;
  const signature = useMemo(
    () => testcovRunSignature({
      boardSha256: props.boardSha256, geometry: props.geometry,
      settings, removedRefDes: props.removedRefDes,
    }),
    [props.boardSha256, props.geometry, settings, props.removedRefDes],
  );
  const stale = Boolean(result) && runSignature !== signature;
  sigRef.current = signature;
  const onStaleChange = props.onStaleChange;
  useEffect(() => { onStaleChange?.(stale); }, [stale, onStaleChange]);

  useEffect(() => {
    setCategory('all'); setSeverity('all'); setShowAllFindings(false);
  }, [props.boardKey]);
  useEffect(() => { setShowAllFindings(false); }, [result]);
  useEffect(() => {
    if (canvasRef.current) {
      transformRef.current = drawTestcovHeatmap(
        canvasRef.current, props.geometry, result,
        { redacted: props.redactionEnabled, activeFindingId: props.activeFindingId, stale });
    }
  }, [props.geometry, result, props.redactionEnabled, props.activeFindingId, stale]);

  useEffect(() => () => {
    runSeqRef.current++;
    if (runningRef.current) {
      // Tab switch unmounts the panel; do not silently kill a run.
      queueMicrotask(() => propsRef.current.onToast(
        'Test coverage audit canceled (panel closed).'));
    }
    workerRef.current?.dispose();
    workerRef.current = null;
  }, []);

  const splitTags = (v: string) => v.split(/[,\s]+/).filter(Boolean);
  const run = async () => {
    const seq = ++runSeqRef.current;
    const runGeometry = props.geometry;
    if (!workerRef.current) workerRef.current = createTestcovWorkerClient();
    runningRef.current = 'running';
    setRunning('running');
    try {
      const r = await workerRef.current.run(props.geometry, {
        thresholds,
        groundNets: splitTags(groundTags),
        powerNets: splitTags(powerTags),
        signalNets: splitTags(signalTags),
        criticalNets: splitTags(criticalTags),
        removedRefDes: props.removedRefDes,
      }, (stage) => {
        if (runSeqRef.current === seq) { runningRef.current = stage; setRunning(stage); }
      });
      if (runSeqRef.current !== seq) return; // superseded/canceled
      if (geoRef.current !== runGeometry) {
        props.onToast('Test coverage audit discarded — board changed during run.');
        return;
      }
      props.onSelectFinding(null);
      props.onResultChange(r, signature);
      props.onToast(
        `Test coverage audit: score ${r.score === null ? 'n/a (no nets)' : `${r.score}/100`}, ${r.counts.severe} severe, ${r.counts.warning} warning.`);
    } catch (err) {
      if (runSeqRef.current !== seq) return;
      const msg = err instanceof Error ? err.message : String(err);
      props.onToast(err instanceof Error && err.name === 'TestcovCanceledError'
        ? 'Test coverage audit canceled.' : `Test coverage audit failed: ${msg}`);
    } finally {
      if (runSeqRef.current === seq) { runningRef.current = null; setRunning(null); }
    }
  };
  const cancelRun = () => {
    runSeqRef.current++;
    workerRef.current?.cancel();
    runningRef.current = null;
    setRunning(null);
  };

  const waivedCount = useMemo(
    () => (result?.findings ?? []).filter((f) => Boolean(waivers[auditFindingKey('testcov', f)])).length,
    [result, waivers],
  );
  useEffect(() => {
    props.onWaiversChange?.(waivedCount);
  }, [waivedCount, props.onWaiversChange]);
  const shown = useMemo(() => (result?.findings ?? []).filter(
    (f) => (category === 'all' || f.category === category)
      && (severity === 'all' || f.severity === severity)
      && (showWaived || !waivers[auditFindingKey('testcov', f)])),
  [result, category, severity, showWaived, waivers]);
  const active = result?.findings.find((f) => f.id === props.activeFindingId) ?? null;
  // Group per-via duplicates by category+net with counts.
  const groups = useMemo(() => {
    const map = new Map<string, TestcovFinding[]>();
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
    let best: TestcovFinding | null = null; let bestD = Infinity;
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
    if (!result || !canvasRef.current) { props.onToast('Run the test coverage audit first.'); return; }
    if (stale) { props.onToast('Inputs changed since run — re-run before exporting.'); return; }
    exportingRef.current = true;
    setExporting(true);
    const canvas = canvasRef.current;
    const startRedact = redactionRef.current;
    try {
      // Capture with live redaction state; if redaction flips on
      // during capture, abort and never redraw unredacted geometry.
      drawTestcovHeatmap(canvas, props.geometry, result,
        { redacted: redactionRef.current, activeFindingId: null });
      const jpeg = startRedact ? '' : canvas.toDataURL('image/jpeg', 0.9);
      const pngBytes = startRedact ? new Uint8Array(0)
        : await new Promise<Uint8Array>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Test coverage heatmap capture timed out.')), 5000);
        canvas.toBlob((blob) => {
          clearTimeout(timer);
          if (!blob) { resolve(new Uint8Array(0)); return; }
          blob.arrayBuffer()
            .then((buf) => resolve(new Uint8Array(buf)))
            .catch(reject);
        }, 'image/png');
      });
      if (redactionRef.current !== startRedact) {
        props.onToast('Test coverage export canceled — redaction changed during capture.');
        return;
      }
      await exportTestcovAudit({
        model: {
          boardName: props.boardName || 'board',
          exportedAtIso: new Date().toISOString(), result,
        },
        signature: runSignature, getLiveSignature: () => sigRef.current,
        localRedact: startRedact,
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
    } catch (err) {
      props.onToast(`Test coverage export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      // Restore with LIVE redaction/active state, never the stale
      // closure captured at export start.
      transformRef.current = drawTestcovHeatmap(canvas, propsRef.current.geometry,
        propsRef.current.result,
        { redacted: redactionRef.current,
          activeFindingId: propsRef.current.activeFindingId,
          stale: Boolean(propsRef.current.result)
            && propsRef.current.runSignature !== sigRef.current });
      exportingRef.current = false;
      setExporting(false);
    }
  };

  const num = (label: string, key: keyof TestcovThresholds) => (
    <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
      {label}
      <ThresholdInput
        key={`${props.boardKey ?? ''}:${key}:${thresholds[key]}`}
        label={label} value={thresholds[key]}
        onCommit={(v) => setThresholds((t) => ({ ...t, [key]: v }))}
      />
    </label>
  );
  const tagInput = (
    label: string, value: string, key: keyof TestcovPanelSettings, placeholder: string,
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
  const findingButton = (f: TestcovFinding) => (
    <button type="button" data-testcov-finding={f.id}
      aria-current={f.id === props.activeFindingId || undefined}
      onClick={() => {
        props.onSelectFinding(f);
        if (!stale && !props.redactionEnabled) props.onFocusFinding(f);
      }}
      className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] ${SEV_CLS[f.severity]} ${f.id === props.activeFindingId ? 'ring-2 ring-cyan-400' : ''}`}>
      <span className="font-semibold">{f.severity.toUpperCase()} {f.category}</span>
      {' '}{props.redactionEnabled ? 'NET' : f.netName}
      {!props.redactionEnabled && f.measuredMm !== null && ` · ${f.measuredMm.toFixed(2)} ${f.measuredUnit ?? 'mm'}`}
      {` · risk ${f.risk}`}
      <span className="block opacity-80">
        {props.redactionEnabled ? 'Finding detail withheld (redaction on).' : f.evidence}
      </span>
    </button>
  );

  return (
    <section id="design-check-testcov" aria-label="Test coverage audit" className="mt-4 rounded-xl border border-slate-700 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Crosshair className="h-4 w-4 text-cyan-300" />
        <h3 className="text-sm font-semibold text-slate-100">Test Coverage / Probe Access Audit</h3>
        {result && (
          <span className="rounded-full border border-cyan-400/60 px-2 py-0.5 text-[11px] font-semibold text-cyan-100">
            Score {result.score === null ? 'n/a' : `${result.score}/100`} · {result.counts.severe} severe · {result.counts.warning} warning
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          {running ? (
            <button type="button" onClick={cancelRun} data-testid="testcov-cancel"
              disabled={running.includes('main thread')}
              title={running.includes('main thread') ? 'Main-thread run cannot be canceled until it finishes' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400 px-2.5 py-1 text-[11px] font-semibold text-rose-100">
              <X className="h-3 w-3" /> Cancel ({running})
            </button>
          ) : (
            <button type="button" onClick={() => void run()} disabled={!props.geometry} data-testid="testcov-run"
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40">
              <Play className="h-3 w-3" /> Run audit
            </button>
          )}
          <button type="button" onClick={() => void doExport()}
            disabled={!result || stale || exporting} aria-busy={exporting}
            title={stale ? 'Re-run before exporting' : undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-500 px-2.5 py-1 text-[11px] font-semibold text-slate-100 disabled:opacity-40">
            <Download className="h-3 w-3" /> {props.redactionEnabled ? 'Export MD (redacted)' : 'Export ZIP'}
          </button>
        </span>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">
        Probe access per net: dedicated test point / via / pad-only / untestable tiers, target size, clearance, probe spacing, edge distance, obstruction, coverage and fixture force. Heuristic — not a fixture design.
        {result?.stats.whatIf && ' WHAT-IF removals applied in this result.'}
        {!result?.stats.whatIf && props.removedRefDes.size > 0 && ' What-if removals pending — re-run to apply.'}
        {stale && ' Inputs changed since run — re-run before exporting.'}
      </p>
      <div className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {num('Target warn below mm', 'targetWarnMm')}
        {num('Target severe below mm', 'targetSevereMm')}
        {num('Clearance warn below mm', 'clearanceWarnMm')}
        {num('Clearance severe below mm', 'clearanceSevereMm')}
        {num('Spacing warn below mm', 'spacingWarnMm')}
        {num('Spacing severe below mm', 'spacingSevereMm')}
        {num('Edge warn below mm', 'edgeWarnMm')}
        {num('Edge severe below mm', 'edgeSevereMm')}
        {num('Coverage warn below %', 'coverageWarnPct')}
        {num('Coverage severe below %', 'coverageSeverePct')}
        {num('Fixture force warn N', 'forceWarnN')}
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {tagInput('Testcov ground net overrides', groundTags, 'groundTags', 'e.g. MYREF, SHIELD_*')}
        {tagInput('Testcov power net overrides', powerTags, 'powerTags', 'e.g. VSYS, CORE_RAIL')}
        {tagInput('Testcov force-signal overrides', signalTags, 'signalTags', 'e.g. GND_SENSE')}
        {tagInput('Testcov critical net overrides', criticalTags, 'criticalTags', 'e.g. MCU_*, DEBUG_*')}
      </div>
      <canvas ref={canvasRef} width={1280} height={840} data-testid="testcov-heatmap"
        role="img"
        aria-label={result
          ? `Test coverage finding heatmap, score ${result.score === null ? 'not available' : `${result.score} of 100`}, ${result.counts.severe} severe, ${result.counts.warning} warning, ${result.counts.info} info (use findings list for keyboard access)`
          : 'Test coverage finding heatmap (use findings list for keyboard access)'}
        onClick={onHeatmapClick}
        title={props.redactionEnabled ? undefined : 'Click a hotspot to focus the nearest finding'}
        className="mt-2 w-full cursor-pointer rounded-lg border border-slate-700" />
      {result && (
        <>
          {result.classes.length > 0 && (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-[11px] text-slate-300" aria-label="Test coverage class summary">
                <thead><tr className="text-slate-400">
                  <th className="pr-2">Class</th><th className="pr-2">Nets</th>
                  <th className="pr-2">Testable</th><th className="pr-2">Dedicated</th>
                  <th className="pr-2">Pad-only</th><th className="pr-2">Untestable</th>
                  <th>Coverage</th>
                </tr></thead>
                <tbody>
                  {result.classes.map((c) => (
                    <tr key={c.netClass}>
                      <td className="pr-2 font-mono">{c.netClass === 'critical' ? 'critical (subset)' : c.netClass}</td>
                      <td className="pr-2">{c.nets}</td>
                      <td className="pr-2">{c.testable}</td>
                      <td className="pr-2">{c.dedicated}</td>
                      <td className="pr-2">{c.padOnly}</td>
                      <td className="pr-2">{c.untestable}</td>
                      <td>{c.coveragePct === null ? '—' : `${c.coveragePct.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <select value={category} aria-label="Test coverage category filter"
              onChange={(e) => setCategory(e.target.value as TestcovCategory | 'all')}
              className="rounded border border-slate-600 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={severity} aria-label="Test coverage severity filter"
              onChange={(e) => setSeverity(e.target.value as TestcovSeverity | 'all')}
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
              {shown.length} shown · {result.stats.testableNets}/{result.stats.nets} nets testable · {result.stats.probes} probes · {result.stats.estimatedForceN.toFixed(0)} N est.
              {result.stats.listTruncated
                ? ` · capped (${result.stats.shownFindings ?? shown.length} of ${result.stats.totalFindings ?? '?'})`
                : ''}
            </span>
          </div>
          <div className="mt-2 max-h-72 space-y-1 overflow-y-auto">
            {(showAllFindings ? groups : groups.slice(0, 40)).map(([key, items]) => (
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
            {!showAllFindings && groups.length > 40 && (
              <button type="button" onClick={() => setShowAllFindings(true)}
                className="w-full rounded-lg border border-slate-600 px-2 py-1.5 text-[11px] font-semibold text-slate-200">
                Show all {groups.length} finding groups ({shown.length} findings)
              </button>
            )}
          </div>
          {active && (() => {
            const waiverKey = auditFindingKey('testcov', active);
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
                    confidence {active.confidence}
                    {active.otherNetName && ` · partner ${active.otherNetName}`}
                    {active.refDes && ` · ${active.refDes}`}
                  </div>
                </>
              )}
              {activeWaiver && !props.redactionEnabled && (
                <input
                  type="text"
                  aria-label="Test coverage waiver reason"
                  value={activeWaiver.reason}
                  onChange={(e) => updateWaiverReason(waiverKey, e.target.value)}
                  placeholder="Waiver rationale..."
                  className="mt-1.5 w-full rounded border border-slate-600 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                />
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" disabled={stale || props.redactionEnabled}
                  title={props.redactionEnabled ? 'Withheld while redaction is on' : undefined}
                  onClick={() => props.onFocusFinding(active)}
                  className="inline-flex items-center gap-1 rounded border border-slate-500 px-2 py-0.5 font-semibold">
                  <MapPin className="h-3 w-3" /> Focus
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
                <button type="button" disabled={stale || props.redactionEnabled}
                  title={props.redactionEnabled ? 'Withheld while redaction is on' : undefined}
                  onClick={() => props.onAddItinerary(active)}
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
          <ul className="mt-2 list-disc pl-4 text-[10px] text-slate-400">
            {result.caveats.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
