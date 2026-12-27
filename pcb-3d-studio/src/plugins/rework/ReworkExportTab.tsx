import { useState } from 'react';
import { Camera, Copy, Download, FileCode, Trash2, Upload } from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  exportReworkCsv,
  exportReworkMarkdown,
  type ReworkMod,
} from './reworkData';
import {
  exportReworkHtml,
  exportReworkMarkdownWithSteps,
  type ReworkTravelerSnapshot,
} from './reworkRouting';

const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export interface ReworkExportTabProps {
  boardName: string;
  mods: ReworkMod[];
  ipcGeometry: IpcBoardGeometry | null;
  onChangeMods: (next: ReworkMod[]) => void;
  onSelectActiveMod: (id: string | null) => void;
  /** Optional callback capturing composited BoardViewer + Rework 3D overlay PNG data URL. */
  onCapture3DView?: () => Promise<string | null>;
  onToast?: (msg: string) => void;
}

export function ReworkExportTab({
  boardName,
  mods,
  ipcGeometry,
  onChangeMods,
  onSelectActiveMod,
  onCapture3DView,
  onToast,
}: ReworkExportTabProps) {
  const [snapshots, setSnapshots] = useState<ReworkTravelerSnapshot[]>([]);
  const [capturing, setCapturing] = useState(false);

  const fullMarkdown = exportReworkMarkdownWithSteps(
    boardName,
    mods,
    exportReworkMarkdown(boardName, mods),
  );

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

  return (
    <div className="space-y-2.5" data-testid="rework-export-tab">
      <p className="text-[11px] text-slate-400">
        Export your rework plan using operator-ready RefDes.Pin labels, wire cut-list, numbered IPC-7711/7721 steps, and captured 3D views.
      </p>

      {onCapture3DView && (
        <div className="rounded border border-slate-800 bg-slate-900/70 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
              3D Reference Views ({snapshots.length})
            </span>
            <button type="button" onClick={() => void handleCapture()} disabled={capturing} className={`${btnCls} border-cyan-700/60 bg-cyan-950/60 text-cyan-200`}>
              <Camera className="h-3 w-3" /> {capturing ? 'Capturing…' : 'Capture 3D View'}
            </button>
          </div>
          {snapshots.length === 0 ? (
            <p className="text-[10px] text-slate-500">Orbit to your desired angle(s) and click Capture 3D View to embed them in the HTML traveler.</p>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              {snapshots.map((s, idx) => (
                <div key={`${s.label}-${idx}`} className="relative overflow-hidden rounded border border-slate-700 bg-slate-950">
                  <img src={s.dataUrl} alt={s.label} className="block h-20 w-full object-cover" />
                  <div className="flex items-center justify-between px-1.5 py-0.5 text-[9px] text-slate-300">
                    <span className="truncate font-mono">{s.label}</span>
                    <button type="button" onClick={() => setSnapshots((prev) => prev.filter((_, j) => j !== idx))} className="text-slate-500 hover:text-rose-300" title="Remove view">
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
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
          data-testid="rework-export-html-btn"
          className={`${btnCls} border-cyan-600/70 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900/70`}
          onClick={() => {
            downloadTextFile(
              exportReworkHtml(boardName, mods, ipcGeometry?.profileOutline ?? [], snapshots),
              `${safeFileStem(boardName)}-rework-traveler.html`,
              'text/html;charset=utf-8',
            );
            onToast?.(`Downloaded HTML rework traveler (${snapshots.length} 3D view(s))`);
          }}
        >
          <FileCode className="h-3 w-3" /> HTML Traveler (SVG + 3D)
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={async () => {
            onToast?.((await copyToClipboard(fullMarkdown)) ? 'Rework traveler + steps copied to clipboard' : 'Copy failed');
          }}
        >
          <Copy className="h-3 w-3" /> Copy MD + Steps
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            downloadTextFile(
              fullMarkdown,
              `${safeFileStem(boardName)}-rework-traveler.md`,
              'text/markdown;charset=utf-8',
            );
            onToast?.('Downloaded rework traveler & steps Markdown');
          }}
        >
          <Download className="h-3 w-3" /> Traveler MD + Steps
        </button>
        <button
          type="button"
          className={btnCls}
          onClick={() => {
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
              void file.text().then((txt) => {
                const parsed = JSON.parse(txt);
                if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
                onChangeMods(parsed as ReworkMod[]);
                onSelectActiveMod(parsed[0]?.id ?? null);
                onToast?.(`Imported ${parsed.length} rework modification(s)`);
              }).catch(() => onToast?.('Invalid rework JSON file'));
              e.target.value = '';
            }}
          />
        </label>
      </div>
      <pre className="max-h-72 overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
        {fullMarkdown}
      </pre>
    </div>
  );
}
