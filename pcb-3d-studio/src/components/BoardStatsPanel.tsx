import type { ConvertResult } from '@boardui/converter';
import type { BoardViewerElement } from '@boardui/viewer';
import type { GeometryIndex } from '../core/geometryIndex';

export interface BoardStatsPanelProps {
  viewer: BoardViewerElement | null;
  boardName: string;
  boardSha256: string;
  boardThicknessMm: number | null;
  exportedBy: string | null;
  functionMode: string | null;
  componentCount: number;
  netCount: number;
  pinCount: number;
  layerCount: number;
  conversion: ConvertResult | null;
  glbBytes: ArrayBuffer | null;
  geometryIndex: GeometryIndex | null;
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1e6) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1e6).toFixed(2)} MB`;
}

export function BoardStatsPanel({
  viewer,
  boardName,
  boardSha256,
  boardThicknessMm,
  exportedBy,
  functionMode,
  componentCount,
  netCount,
  pinCount,
  layerCount,
  conversion,
  glbBytes,
  geometryIndex,
}: BoardStatsPanelProps) {
  const renderStats = viewer?.stats() ?? null;
  const bounds = geometryIndex?.getBoardBounds() ?? null;
  const sizeXMm = bounds ? (bounds.max[0] - bounds.min[0]) * 1000 : null;
  const sizeYMm = bounds ? (bounds.max[2] - bounds.min[2]) * 1000 : null;

  const rows: Array<[string, string]> = [
    ['Board', boardName || '—'],
    ['Components', componentCount.toLocaleString()],
    ['Pins', pinCount.toLocaleString()],
    ['Nets', netCount.toLocaleString()],
    ['Layers + Drills', String(layerCount)],
  ];
  if (sizeXMm !== null && sizeYMm !== null) {
    rows.push(['Footprint (X × Y)', `${sizeXMm.toFixed(2)} × ${sizeYMm.toFixed(2)} mm`]);
  }
  if (boardThicknessMm !== null) {
    rows.push(['Thickness', `${boardThicknessMm.toFixed(3)} mm (${(boardThicknessMm / 0.0254).toFixed(1)} mil)`]);
  }
  if (functionMode) rows.push(['Function Mode', functionMode]);
  if (exportedBy) rows.push(['Exported By', exportedBy]);
  if (conversion) {
    rows.push(['Features', conversion.stats.features.toLocaleString()]);
    rows.push(['Triangles', conversion.stats.triangles.toLocaleString()]);
    rows.push(['Vertices', conversion.stats.vertices.toLocaleString()]);
    rows.push(['Converted In', `${conversion.seconds.toFixed(2)} s`]);
    rows.push(['Peak WASM Mem', fmtBytes(conversion.wasmMemory)]);
  }
  if (glbBytes) rows.push(['GLB Size', fmtBytes(glbBytes.byteLength)]);
  if (geometryIndex) rows.push(['Indexed Boxes', geometryIndex.count.toLocaleString()]);
  if (renderStats) {
    rows.push(['Render Backend', renderStats.backend]);
    rows.push(['Draw Calls / Tris', `${renderStats.drawCalls} / ${renderStats.triangles.toLocaleString()}`]);
  }
  if (boardSha256 && boardSha256 !== 'unknown') {
    rows.push(['SHA-256', `${boardSha256.slice(0, 14)}…`]);
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="rounded border border-slate-800 bg-slate-900/80 divide-y divide-slate-800/70">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="text-slate-400">{k}</span>
            <span className="font-mono text-slate-100 text-right truncate max-w-[60%]" title={v}>
              {v}
            </span>
          </div>
        ))}
      </div>

      {conversion && conversion.timings.length > 0 && (
        <details className="rounded border border-slate-800 bg-slate-900/80 p-2.5" open>
          <summary className="cursor-pointer font-semibold text-slate-300">
            Pipeline Timings ({conversion.timings.length} steps)
          </summary>
          <div className="mt-2 space-y-1">
            {conversion.timings.map((t) => (
              <div key={t.step} className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400">{t.step}</span>
                <span className="font-mono text-slate-200">{(t.seconds * 1000).toFixed(1)} ms</span>
              </div>
            ))}
          </div>
        </details>
      )}

      {conversion && conversion.warnings.length > 0 && (
        <details className="rounded border border-amber-500/30 bg-amber-950/20 p-2.5">
          <summary className="cursor-pointer font-semibold text-amber-300">
            Converter Warnings ({conversion.warnings.length})
          </summary>
          <ul className="mt-2 space-y-1.5 text-[11px] text-amber-200/90">
            {conversion.warnings.slice(0, 50).map((w, i) => (
              <li key={i} className="border-b border-amber-500/20 pb-1 last:border-0">
                <span className="font-mono text-amber-400">[{w.occurrences}×]</span> {w.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
