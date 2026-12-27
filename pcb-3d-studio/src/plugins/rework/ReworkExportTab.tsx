import { Copy, Download, FileCode, Upload } from 'lucide-react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import { copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  exportReworkCsv,
  exportReworkMarkdown,
  type ReworkMod,
} from './reworkData';
import { exportReworkHtml, exportReworkMarkdownWithSteps } from './reworkRouting';

const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40';

export interface ReworkExportTabProps {
  boardName: string;
  mods: ReworkMod[];
  ipcGeometry: IpcBoardGeometry | null;
  onChangeMods: (next: ReworkMod[]) => void;
  onSelectActiveMod: (id: string | null) => void;
  onToast?: (msg: string) => void;
}

export function ReworkExportTab({
  boardName,
  mods,
  ipcGeometry,
  onChangeMods,
  onSelectActiveMod,
  onToast,
}: ReworkExportTabProps) {
  const fullMarkdown = exportReworkMarkdownWithSteps(
    boardName,
    mods,
    exportReworkMarkdown(boardName, mods),
  );
  return (
    <div className="space-y-2.5" data-testid="rework-export-tab">
      <p className="text-[11px] text-slate-400">
        Export your rework plan, wire cut-list, and numbered IPC-7711/7721 technician steps as HTML (SVG), Markdown, CSV, or JSON.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="rework-export-html-btn"
          className={`${btnCls} border-cyan-600/70 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900/70`}
          onClick={() => {
            downloadTextFile(
              exportReworkHtml(boardName, mods, ipcGeometry?.profileOutline ?? []),
              `${safeFileStem(boardName)}-rework-traveler.html`,
              'text/html;charset=utf-8',
            );
            onToast?.('Downloaded printable HTML rework traveler with SVG diagram & steps');
          }}
        >
          <FileCode className="h-3 w-3" /> HTML Traveler (SVG)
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
