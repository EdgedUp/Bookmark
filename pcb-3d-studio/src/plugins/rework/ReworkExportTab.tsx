import { useState } from 'react';
import { requestConfirm } from '../../utils/dialogService';
import { useViewerStore } from '../../state/viewerStore';
import {
  ArrowDown, ArrowUp, Camera, Copy, Download, FileCode, RefreshCw,
  Sparkles, Trash2, Upload,
} from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { copyResultToast, copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { prepareImportTransaction } from '../../utils/importTransaction';
import {
  exportReworkCsv,
  exportReworkMarkdown,
  reworkTravelerBlockers,
  validateReworkModsArray,
  type ReworkMod,
} from './reworkData';
import {
  exportReworkEcoSummary,
  exportReworkHtml,
  exportReworkMarkdownWithSteps,
  type ReworkTravelerSnapshot,
} from './reworkRouting';

const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export interface ReworkExportTabProps {
  boardName: string;
  boardSha256?: string;
  mods: ReworkMod[];
  ipcGeometry: IpcBoardGeometry | null;
  onChangeMods: (next: ReworkMod[]) => void;
  onSelectActiveMod: (id: string | null) => void;
  /** Optional callback capturing composited BoardViewer + Rework 3D overlay PNG data URL. */
  onCapture3DView?: () => Promise<string | null>;
  /** Optional callback automatically framing and capturing close-up views for each visible placed mod. */
  onAutoCaptureAllMods?: () => Promise<ReworkTravelerSnapshot[]>;
  onClearAllMods?: () => void;
  onToast?: (msg: string) => void;
}

export function ReworkExportTab({
  boardName,
  boardSha256,
  mods,
  ipcGeometry,
  onChangeMods,
  onSelectActiveMod,
  onCapture3DView,
  onAutoCaptureAllMods,
  onClearAllMods,
  onToast,
}: ReworkExportTabProps) {
  const [snapshots, setSnapshots] = useState<ReworkTravelerSnapshot[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const travelerBlockers = reworkTravelerBlockers(mods);
  const travelerBlocked = travelerBlockers.length > 0;
  const blockedToast = () => onToast?.(`⛔ Traveler blocked — unresolved target(s): ${travelerBlockers.join('; ')}. Resolve on the board first.`);
  const fullMarkdown = exportReworkMarkdownWithSteps(
    boardName,
    mods,
    exportReworkMarkdown(boardName, mods),
  );

  const importJsonText = async (txt: string) => {
    const boardShaAtStart = boardSha256 ?? '';
    const boardChanged = () => (useViewerStore.getState().boardSha256 ?? '') !== boardShaAtStart;
    try {
      const parsed = JSON.parse(txt);
      const payloadBoardSha =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof (parsed as { boardSha256?: unknown }).boardSha256 === 'string'
          ? (parsed as { boardSha256: string }).boardSha256
          : null;
      const expectedBoardSha = boardSha256 || null;
      const tx = prepareImportTransaction<ReworkMod>({
        existing: mods,
        incoming: parsed,
        getId: (m) => m.id,
        expectedBoardSha,
        payloadBoardSha,
        validate: (raw) => {
          const res = validateReworkModsArray(raw);
          return { ok: res.mods.length > 0, items: res.mods, rejected: res.rejected, errors: res.errors };
        },
      });
      const { added, updated, unchanged, rejected, errors, boardShaMismatch } = tx.preview;
      if (added.length + updated.length + unchanged === 0) {
        onToast?.(errors[0] ? `Import rejected: ${errors[0]}` : 'Invalid rework JSON file (no valid modifications)');
        return;
      }
      if (boardShaMismatch) {
        const proceedMismatch = await requestConfirm({
          title: 'Board mismatch',
          message: 'This rework bundle was exported for a DIFFERENT board SHA-256. Proceed anyway?',
          confirmLabel: 'Proceed anyway',
          tone: 'danger',
        });
        if (!proceedMismatch) {
          onToast?.('Import cancelled (board SHA mismatch).');
          return;
        }
        if (boardChanged()) { onToast?.('Board changed while confirming — import cancelled.'); return; }
      }
      const msg =
        `Import preview:\n` +
        `• Added: ${added.length}\n` +
        `• Updated: ${updated.length}\n` +
        `• Unchanged: ${unchanged}\n` +
        (rejected > 0 ? `• Rejected invalid: ${rejected}\n` : '') +
        `\nApply import? (Undoable with Ctrl+Z)`;
      if (!(await requestConfirm({ title: 'Import rework JSON', message: msg, confirmLabel: 'Apply import' }))) {
        onToast?.('Import cancelled.');
        return;
      }
      if (boardChanged()) { onToast?.('Board changed while confirming — import cancelled.'); return; }
      const next = tx.apply(boardShaMismatch ? { allowMismatch: true } : undefined);
      onChangeMods(next);
      onSelectActiveMod(added[0]?.id ?? updated[0]?.id ?? next[0]?.id ?? null);
      onToast?.(`Imported rework JSON: +${added.length} added, ${updated.length} updated${rejected > 0 ? `, ${rejected} rejected` : ''}.`);
    } catch (err) {
      onToast?.(`Invalid rework JSON file: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCapture = async () => {
    if (!onCapture3DView || capturing) return;
    setCapturing(true);
    try {
      const dataUrl = await onCapture3DView();
      if (!dataUrl) {
        onToast?.('Could not capture 3D view — ensure a board is loaded.');
        return;
      }
      const label = `View ${snapshots.length + 1}`;
      setSnapshots((prev) => [...prev, { label, caption: `${mods.length} mod(s)`, dataUrl }]);
      onToast?.(`Captured 3D reference ${label} for traveler export.`);
    } finally {
      setCapturing(false);
    }
  };

  const handleRetake = async (idx: number) => {
    if (!onCapture3DView || capturing) return;
    setCapturing(true);
    try {
      const dataUrl = await onCapture3DView();
      if (!dataUrl) {
        onToast?.('Could not retake 3D view — ensure a board is loaded.');
        return;
      }
      setSnapshots((prev) => prev.map((s, j) => (j === idx ? { ...s, dataUrl } : s)));
      onToast?.(`Replaced ${snapshots[idx]?.label ?? 'view'} with current 3D angle.`);
    } finally {
      setCapturing(false);
    }
  };

  const handleMoveSnapshot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= snapshots.length) return;
    setSnapshots((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleAutoCaptureAll = async () => {
    if (!onAutoCaptureAllMods || capturing) return;
    setCapturing(true);
    try {
      const captured = await onAutoCaptureAllMods();
      if (captured.length === 0) {
        onToast?.('No visible placed mods to auto-capture.');
        return;
      }
      setSnapshots((prev) => [...prev, ...captured]);
      onToast?.(`Auto-captured ${captured.length} per-mod 3D close-up view(s).`);
    } finally {
      setCapturing(false);
    }
  };

  const handleGenerateCompleteTraveler = async () => {
    if (travelerBlocked) { blockedToast(); return; }
    if (capturing) return;
    let exportShots = snapshots;
    if (onAutoCaptureAllMods && mods.length > 0) {
      setCapturing(true);
      try {
        const captured = await onAutoCaptureAllMods();
        if (captured.length > 0) {
          exportShots = captured;
          setSnapshots(captured);
        }
      } finally {
        setCapturing(false);
      }
    }
    downloadTextFile(
      exportReworkHtml(boardName, mods, ipcGeometry?.profileOutline ?? [], exportShots),
      `${safeFileStem(boardName)}-rework-traveler.html`,
      'text/html;charset=utf-8',
    );
    onToast?.(`Generated complete HTML rework traveler (${exportShots.length} 3D view(s))`);
  };

  return (
    <div
      className={`space-y-2.5 rounded transition-colors ${dragOver ? 'ring-2 ring-cyan-400/70 bg-cyan-950/20 p-1 -m-1' : ''}`}
      data-testid="rework-export-tab"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (!file) return;
        void file.text().then(importJsonText);
      }}
    >
      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
        <span>Drop a <code>*-rework.json</code> file anywhere here to import.</span>
        <span className="shrink-0 rounded border border-emerald-800/60 bg-emerald-950/40 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
          Saved locally · {mods.length} mod(s)
        </span>
      </div>

      {travelerBlocked && (
        <div className="rounded border border-rose-700/70 bg-rose-950/50 px-2 py-1.5 text-[10px] font-semibold text-rose-200">
          ⛔ Traveler blocked — unresolved target(s): {travelerBlockers.join('; ')}. Coordinates are unverified; resolve every target on the board before exporting instructions.
        </div>
      )}
      {/* Primary One-Click Complete Traveler Action */}
      <button
        type="button"
        data-testid="rework-generate-complete-btn"
        onClick={() => void handleGenerateCompleteTraveler()}
        disabled={capturing || mods.length === 0 || travelerBlocked}
        className="flex w-full items-center justify-center gap-1.5 rounded border border-cyan-500/80 bg-cyan-950/80 px-3 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-900/80 disabled:opacity-40"
      >
        <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
        {capturing ? 'Auto-capturing & building traveler…' : 'Generate Complete Traveler (Auto-Capture + HTML)'}
      </button>

      {(onCapture3DView || onAutoCaptureAllMods) && (
        <div className="rounded border border-slate-800 bg-slate-900/70 p-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
              3D Reference Views ({snapshots.length})
            </span>
            <div className="flex items-center gap-1">
              {onAutoCaptureAllMods && (
                <button
                  type="button"
                  data-testid="rework-auto-capture-btn"
                  onClick={() => void handleAutoCaptureAll()}
                  disabled={capturing || mods.length === 0}
                  className={`${btnCls} border-emerald-700/60 bg-emerald-950/60 text-emerald-200`}
                  title="Frame each visible placed mod, capture close-up 3D shot, and restore camera"
                >
                  <Sparkles className="h-3 w-3" /> {capturing ? 'Capturing…' : 'Auto-Capture All Mods'}
                </button>
              )}
              {onCapture3DView && (
                <button type="button" onClick={() => void handleCapture()} disabled={capturing} className={`${btnCls} border-cyan-700/60 bg-cyan-950/60 text-cyan-200`}>
                  <Camera className="h-3 w-3" /> {capturing ? 'Capturing…' : 'Capture View'}
                </button>
              )}
            </div>
          </div>
          {snapshots.length === 0 ? (
            <p className="text-[10px] text-slate-500">Orbit to your desired angle(s) and click Capture View, or use Auto-Capture All Mods for close-ups.</p>
          ) : (
            <div className="grid grid-cols-1 gap-1.5">
              {snapshots.map((s, idx) => (
                <div key={`snap-${idx}`} className="flex items-start gap-1.5 overflow-hidden rounded border border-slate-700 bg-slate-950 p-1">
                  <img src={s.dataUrl} alt={s.label} className="block h-16 w-24 shrink-0 rounded object-cover" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      type="text"
                      className="w-full rounded border border-slate-800 bg-slate-900 px-1 py-0.5 font-mono text-[10px] font-semibold text-slate-100"
                      value={s.label}
                      onChange={(e) => setSnapshots((prev) => prev.map((x, j) => (j === idx ? { ...x, label: e.target.value } : x)))}
                      aria-label={`Snapshot ${idx + 1} label`}
                    />
                    <input
                      type="text"
                      className="w-full rounded border border-slate-800 bg-slate-900 px-1 py-0.5 text-[9px] text-slate-300"
                      placeholder="Caption…"
                      value={s.caption ?? ''}
                      onChange={(e) => setSnapshots((prev) => prev.map((x, j) => (j === idx ? { ...x, caption: e.target.value } : x)))}
                      aria-label={`Snapshot ${idx + 1} caption`}
                    />
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => handleMoveSnapshot(idx, -1)} disabled={idx === 0} className="text-slate-400 hover:text-cyan-200 disabled:opacity-25" title="Move up"><ArrowUp className="h-3 w-3" /></button>
                      <button type="button" onClick={() => handleMoveSnapshot(idx, 1)} disabled={idx === snapshots.length - 1} className="text-slate-400 hover:text-cyan-200 disabled:opacity-25" title="Move down"><ArrowDown className="h-3 w-3" /></button>
                      {onCapture3DView && (
                        <button type="button" onClick={() => void handleRetake(idx)} disabled={capturing} className="inline-flex items-center gap-0.5 rounded border border-slate-700 px-1 py-0 text-[9px] text-cyan-300 hover:bg-slate-800" title="Retake from current 3D camera angle">
                          <RefreshCw className="h-2.5 w-2.5" /> Retake
                        </button>
                      )}
                      <button type="button" onClick={() => setSnapshots((prev) => prev.filter((_, j) => j !== idx))} className="ml-auto text-slate-500 hover:text-rose-300" title="Remove view">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="rework-export-html-btn" disabled={travelerBlocked}
          className={`${btnCls} border-cyan-600/70 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900/70`}
          onClick={() => {
            if (travelerBlocked) { blockedToast(); return; }
            downloadTextFile(
              exportReworkHtml(boardName, mods, ipcGeometry?.profileOutline ?? [], snapshots),
              `${safeFileStem(boardName)}-rework-traveler.html`,
              'text/html;charset=utf-8',
            );
            onToast?.(`Downloaded HTML rework traveler (${snapshots.length} 3D view(s))`);
          }}
        >
          <FileCode className="h-3 w-3" /> HTML Traveler
        </button>
        <button
          type="button"
          data-testid="rework-copy-eco-btn" disabled={travelerBlocked}
          className={btnCls}
          onClick={async () => {
            if (travelerBlocked) { blockedToast(); return; }
            onToast?.(copyResultToast(await copyToClipboard(exportReworkEcoSummary(boardName, mods)), 'ECO summary copied to clipboard'));
          }}
        >
          <Copy className="h-3 w-3" /> Copy ECO Summary
        </button>
        <button
          type="button"
          className={btnCls}
          disabled={travelerBlocked} onClick={async () => {
            if (travelerBlocked) { blockedToast(); return; }
            onToast?.(copyResultToast(await copyToClipboard(fullMarkdown), 'Rework traveler + steps copied to clipboard'));
          }}
        >
          <Copy className="h-3 w-3" /> Copy MD + Steps
        </button>
        <button
          type="button"
          className={btnCls}
          disabled={travelerBlocked}
          onClick={() => {
            if (travelerBlocked) { blockedToast(); return; }
            downloadTextFile(
              fullMarkdown,
              `${safeFileStem(boardName)}-rework-traveler.md`,
              'text/markdown;charset=utf-8',
            );
            onToast?.('Downloaded rework traveler & steps Markdown');
          }}
        >
          <Download className="h-3 w-3" /> Traveler MD
        </button>
        <button
          type="button"
          className={btnCls}
          disabled={travelerBlocked}
          onClick={() => {
            if (travelerBlocked) { blockedToast(); return; }
            downloadTextFile(
              exportReworkCsv(mods),
              `${safeFileStem(boardName)}-rework-bom.csv`,
              'text/csv;charset=utf-8',
            );
            onToast?.('Downloaded rework cut-list CSV');
          }}
        >
          <Download className="h-3 w-3" /> Cut-List CSV
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            downloadTextFile(
              JSON.stringify(mods, null, 2),
              `${safeFileStem(boardName)}-rework.json`,
              'application/json',
            );
            onToast?.('Downloaded rework JSON');
          }}
        >
          <Download className="h-3 w-3" /> Save JSON
        </button>
        <label className={`${btnCls} cursor-pointer`}>
          <Upload className="h-3 w-3" /> Import JSON
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void file.text().then(importJsonText);
              e.target.value = '';
            }}
          />
        </label>
        {onClearAllMods && mods.length > 0 && (
          <button
            type="button"
            className={`${btnCls} border-rose-800/70 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60`}
            onClick={onClearAllMods}
            title="Clear all rework modifications for this board (undoable)"
          >
            <Trash2 className="h-3 w-3" /> Clear Board Mods
          </button>
        )}
      </div>
      <pre className="max-h-72 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
        {fullMarkdown}
      </pre>
    </div>
  );
}
