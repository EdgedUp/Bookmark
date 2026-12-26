import type { ConvertResult } from '@boardui/converter';
import type { BoardViewerElement } from '@boardui/viewer';
import type { ConversionDiagnosticBundle } from '../core/conversionDiagnostics';
import type { GeometryIndex } from '../core/geometryIndex';
import { WarningsDebugPanel } from './WarningsDebugPanel';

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
  drillHoleCount?: number;
  drillPadsRewritten?: number;
  drillNonPlated?: number;
  arcCount?: number;
  polygonCount?: number;
  stepCount?: number;
  steps?: ReadonlyArray<{ name: string; componentCount: number }>;
  conversion: ConvertResult | null;
  glbBytes: ArrayBuffer | null;
  geometryIndex: GeometryIndex | null;
  conversionDiagnostics: ConversionDiagnosticBundle | null;
  rawXmlText: string | null;
  onToast?: (message: string) => void;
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
  drillHoleCount,
  drillPadsRewritten,
  drillNonPlated,
  arcCount,
  polygonCount,
  stepCount,
  steps,
  conversion,
  glbBytes,
  geometryIndex,
  conversionDiagnostics,
  rawXmlText,
  onToast,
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
  if (drillHoleCount !== undefined) rows.push(['Drill Holes (parsed)', drillHoleCount.toLocaleString()]);
  if (drillPadsRewritten !== undefined) rows.push(['Drill Holes (rewritten)', drillPadsRewritten.toLocaleString()]);
  if (drillNonPlated !== undefined) rows.push(['Drill Non-Plated', drillNonPlated.toLocaleString()]);
  if (arcCount !== undefined && arcCount > 0) rows.push(['Arc Segments', arcCount.toLocaleString()]);
  if (polygonCount !== undefined && polygonCount > 0) rows.push(['Copper Polygons', polygonCount.toLocaleString()]);
  if (stepCount !== undefined && stepCount > 1) rows.push(['IPC Steps', String(stepCount)]);
  if (conversion) rows.push(['Drill Layers (converter)', String(conversion.stats.drills)]);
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

      {steps && steps.length > 1 && (
        <details className="rounded border border-slate-800 bg-slate-900/80 p-2.5" open>
          <summary className="cursor-pointer font-semibold text-slate-300">
            IPC Steps ({steps.length})
          </summary>
          <div className="mt-2 space-y-1">
            {steps.map((step) => (
              <div key={step.name} className="flex items-center justify-between text-[11px]">
                <span className="truncate text-slate-400" title={step.name}>{step.name}</span>
                <span className="font-mono text-slate-200">{step.componentCount.toLocaleString()} comp</span>
              </div>
            ))}
          </div>
        </details>
      )}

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

      {(conversionDiagnostics || (conversion && conversion.warnings.length > 0)) && (
        <WarningsDebugPanel
          bundle={conversionDiagnostics}
          rawXmlText={rawXmlText}
          variant="embedded"
          onToast={onToast}
        />
      )}
    </div>
  );
}
