import { useMemo, useState } from 'react';
import type { BoardViewerElement, LayerState } from '@boardui/viewer';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { StackupSanitizationSummary } from '../../core/ipcStackupSanitizer';
import { copyResultToast, copyToClipboard } from '../../utils/exportPipeline';
import { buildStackupModel } from './stackupModel';

export interface StackupCrossSectionProps {
  viewer: BoardViewerElement | null;
  layers: LayerState[];
  ipcStackup: IpcStackupData | null;
  stackupSanitization?: StackupSanitizationSummary | null;
  autoRepairStackup?: boolean;
  onToggleAutoRepairStackup?: (on: boolean) => void;
  onToggleLayer: (id: string, visible: boolean) => void;
  onIsolateLayer: (id: string) => void;
  onRestoreDefaults: () => void;
  onToast?: (message: string) => void;
}

export function StackupCrossSection({
  viewer,
  layers,
  ipcStackup,
  stackupSanitization = null,
  autoRepairStackup = true,
  onToggleAutoRepairStackup,
  onToggleLayer,
  onIsolateLayer,
  onRestoreDefaults,
  onToast,
}: StackupCrossSectionProps) {
  const [unit, setUnit] = useState<'um' | 'mil'>('um');
  const [hoverId, setHoverId] = useState<string | null>(null);

  const model = useMemo(
    () => buildStackupModel(viewer, layers, ipcStackup),
    [viewer, layers, ipcStackup],
  );

  const copperRows = model.layers.filter((layer) => layer.role === 'COPPER');
  const internalCopperRows = copperRows.filter((layer) => layer.side.toUpperCase() === 'INTERNAL');
  const innerCopperRows =
    internalCopperRows.length > 0 ? internalCopperRows : copperRows.slice(1, -1);
  const innerCopperVisibleCount = innerCopperRows.filter((layer) => layer.visible).length;
  const innerCopperState =
    innerCopperRows.length === 0
      ? 'none'
      : innerCopperVisibleCount === innerCopperRows.length
        ? 'on'
        : innerCopperVisibleCount === 0
          ? 'off'
          : 'mixed';
  const toggleInnerCopper = () => {
    const nextVisible = innerCopperState !== 'on';
    for (const layer of innerCopperRows) onToggleLayer(layer.id, nextVisible);
  };
  const copyStackupDiagnostics = async () => {
    if (!stackupSanitization) return;
    const res = await copyToClipboard(stackupSanitization.diagnosticsText);
    onToast?.(copyResultToast(res, 'Copied non-proprietary stackup diagnostics.', 'Clipboard unavailable; stackup diagnostics were not copied.'));
  };

  if (!model.layers.length) {
    return (
      <div className="p-4 text-xs text-slate-400">
        Load a board to view its interactive 2D layer stackup cross-section.
      </div>
    );
  }

  // Compute proportional pixel heights with readable minimums/maximums
  const layerHeights = model.layers.map((l) => {
    const tMm = l.thicknessMm ?? 0.035;
    if (l.role === 'DIELECTRIC') {
      return Math.max(22, Math.min(54, Math.sqrt(tMm * 1000) * 3.1));
    }
    if (l.role === 'COPPER') {
      return Math.max(16, Math.min(28, 12 + tMm * 200));
    }
    if (l.role === 'SOLDERMASK') return 14;
    return 12;
  });

  const gapY = 2;
  const topPad = 14;
  const drillBandW = model.drills.length > 0 ? Math.max(48, model.drills.length * 15 + 24) : 0;
  const barX = 12 + drillBandW;
  const barW = 146;
  const labelX = barX + barW + 10;
  const svgWidth = labelX + 148;

  const yStarts: number[] = [];
  let yCursor = topPad;
  for (const h of layerHeights) {
    yStarts.push(yCursor);
    yCursor += h + gapY;
  }
  const svgHeight = yCursor + 12;

  const fmtThick = (um: number | null, mils: number | null) => {
    if (um === null || mils === null) return '—';
    return unit === 'um' ? `${um.toFixed(um < 10 ? 1 : 0)} µm` : `${mils.toFixed(2)} mil`;
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-y-auto p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-slate-100">2D Stackup Cross-Section</div>
          <div className="text-[11px] text-slate-400">
            Total:{' '}
            <span className="font-mono text-slate-200">
              {model.totalThicknessMm.toFixed(3)} mm ({(model.totalThicknessMm / 0.0254).toFixed(1)} mil)
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {innerCopperRows.length > 0 && (
            <button
              id="innerCopperToggleBtn"
              type="button"
              aria-pressed={innerCopperState === 'on'}
              onClick={toggleInnerCopper}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700"
              title="Show or hide all internal copper layers"
            >
              Inner Cu: {innerCopperState === 'mixed' ? 'Mixed' : innerCopperState === 'on' ? 'On' : 'Off'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setUnit(unit === 'um' ? 'mil' : 'um')}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] hover:bg-slate-700"
            title="Switch thickness unit between µm and mils"
          >
            {unit === 'um' ? 'µm' : 'mil'}
          </button>
          <button
            type="button"
            onClick={onRestoreDefaults}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700"
          >
            Reset
          </button>
        </div>
      </div>

      <p className="text-[10px] text-slate-400">
        Click any layer to toggle visibility in 3D. Shift-click (or use Isolate) to isolate a single layer.
      </p>

      {stackupSanitization && (stackupSanitization.repaired || stackupSanitization.issues.length > 0) && (
        <div
          id="stackupDiagnosticsBanner"
          className="rounded border border-amber-700/70 bg-amber-950/40 p-2 text-[11px] text-amber-100"
        >
          <div className="font-semibold">Stackup anomalies detected</div>
          <div className="mt-1 font-mono text-[10px] text-amber-200">
            Raw total:{' '}
            {stackupSanitization.rawTotalThicknessMm === null
              ? 'unknown'
              : `${stackupSanitization.rawTotalThicknessMm.toFixed(4)} mm`}
            {' · '}Auto-repaired:{' '}
            {stackupSanitization.repairedTotalThicknessMm === null
              ? 'unknown'
              : `${stackupSanitization.repairedTotalThicknessMm.toFixed(4)} mm`}
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-100/90">
            {stackupSanitization.issues.map((issue, index) => (
              <li key={`${issue.code}-${index}`}>{issue.message}</li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <button
              id="stackupViewRawBtn"
              type="button"
              aria-pressed={!autoRepairStackup}
              onClick={() => onToggleAutoRepairStackup?.(false)}
              className={`rounded border px-2 py-0.5 text-[10px] ${
                !autoRepairStackup
                  ? 'border-amber-400 bg-amber-900/70 text-amber-50'
                  : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
              }`}
            >
              View Raw
            </button>
            <button
              id="stackupAutoRepairBtn"
              type="button"
              aria-pressed={autoRepairStackup}
              onClick={() => onToggleAutoRepairStackup?.(true)}
              className={`rounded border px-2 py-0.5 text-[10px] ${
                autoRepairStackup
                  ? 'border-amber-400 bg-amber-900/70 text-amber-50'
                  : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
              }`}
            >
              Auto-Repair
            </button>
            <button
              id="stackupCopyDiagnosticsBtn"
              type="button"
              onClick={() => void copyStackupDiagnostics()}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700"
            >
              Copy Diagnostics
            </button>
          </div>
          <div className="mt-2 font-mono text-[10px] text-amber-200">
            Entries: {stackupSanitization.stackupEntryCount} ({stackupSanitization.uniqueStackupLayerCount} unique,{' '}
            {stackupSanitization.duplicateStackupEntryCount} duplicates) · Raw/overall:{' '}
            {stackupSanitization.rawToOverallRatio === null
              ? 'unknown'
              : stackupSanitization.rawToOverallRatio.toFixed(3)}
            {' · '}Median Cu raw:{' '}
            {stackupSanitization.medianCopperRawThickness === null
              ? 'unknown'
              : `${stackupSanitization.medianCopperRawThickness} ${stackupSanitization.unit}`}
            {' · '}Applied scale:{' '}
            {stackupSanitization.appliedScale === null
              ? 'none'
              : `x${stackupSanitization.appliedScale}`}
          </div>
          <details className="mt-2">
            <summary className="cursor-pointer text-[10px] font-semibold text-amber-100">
              Stackup entry debugger
            </summary>
            <div className="mt-1 max-h-64 overflow-auto rounded border border-amber-900/70 bg-slate-950/70">
              <table className="w-full border-collapse text-left font-mono text-[9px] text-slate-200">
                <thead className="sticky top-0 bg-slate-900 text-slate-400">
                  <tr>
                    <th className="px-1 py-1">#</th>
                    <th className="px-1 py-1">Layer</th>
                    <th className="px-1 py-1">Function</th>
                    <th className="px-1 py-1">Side</th>
                    <th className="px-1 py-1">Raw</th>
                    <th className="px-1 py-1">Raw mm</th>
                    <th className="px-1 py-1">Fixed mm</th>
                    <th className="px-1 py-1">Material</th>
                    <th className="px-1 py-1">Feat</th>
                    <th className="px-1 py-1">Dup</th>
                    <th className="px-1 py-1">Grp</th>
                  </tr>
                </thead>
                <tbody>
                  {stackupSanitization.diagnosticLayers.map((layer) => (
                    <tr key={`${layer.index}-${layer.layerName}`} className="border-t border-slate-800/70">
                      <td className="px-1 py-0.5">{layer.index}</td>
                      <td className="max-w-[90px] truncate px-1 py-0.5" title={layer.layerName}>{layer.layerName}</td>
                      <td className="px-1 py-0.5">{layer.layerFunction || '—'}{layer.finalFunction !== layer.layerFunction ? `→${layer.finalFunction}` : ''}</td>
                      <td className="px-1 py-0.5">{layer.side || '—'}</td>
                      <td className="px-1 py-0.5">{layer.rawThickness ?? '—'}</td>
                      <td className="px-1 py-0.5">{layer.rawThicknessMm?.toFixed(4) ?? '—'}</td>
                      <td className="px-1 py-0.5">{layer.repairedThicknessMm?.toFixed(4) ?? '—'}</td>
                      <td className="px-1 py-0.5">{layer.materialCategory}</td>
                      <td className="px-1 py-0.5">{layer.featureCount ?? '—'}</td>
                      <td className="px-1 py-0.5">{layer.duplicateCount}</td>
                      <td className="px-1 py-0.5">{layer.groupDepth}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-1 font-mono text-[9px] text-amber-200/90">
              {stackupSanitization.scaleCandidates.map((candidate) => (
                <div key={candidate.label}>
                  {candidate.label}: total {candidate.totalThicknessMm?.toFixed(4) ?? 'unknown'} mm, median Cu{' '}
                  {candidate.medianCopperMm?.toFixed(4) ?? 'unknown'} mm, plausible {candidate.plausible ? 'yes' : 'no'}
                </div>
              ))}
            </div>
          </details>
        </div>
      )}

      <div className="shrink-0 overflow-x-auto rounded border border-slate-800 bg-slate-950/60 p-1">
        <svg
          id="stackupCrossSectionSvg"
          width="100%"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block min-w-[330px]"
          role="img"
          aria-label="Interactive PCB layer stackup cross-section"
        >
          {/* Drill/via span vertical barrels */}
          {model.drills.map((d, di) => {
            const x = 18 + di * 15;
            const y1 = yStarts[d.fromIndex];
            const y2 = yStarts[d.toIndex] + layerHeights[d.toIndex];
            return (
              <g
                key={d.id}
                className="cursor-pointer"
                onClick={(e) => {
                  if (e.shiftKey) onIsolateLayer(d.id);
                  else onToggleLayer(d.id, !d.visible);
                }}
              >
                <title>{`${d.name} (click to ${d.visible ? 'hide' : 'show'})`}</title>
                <line
                  x1={x}
                  y1={y1}
                  x2={x}
                  y2={y2}
                  stroke={d.visible ? '#38bdf8' : '#475569'}
                  strokeWidth={6}
                  strokeLinecap="round"
                  opacity={d.visible ? 0.9 : 0.35}
                />
                <line
                  x1={x}
                  y1={y1 + 2}
                  x2={x}
                  y2={y2 - 2}
                  stroke="#0f172a"
                  strokeWidth={2.5}
                />
              </g>
            );
          })}

          {/* Physical layers */}
          {model.layers.map((layer, idx) => {
            const y = yStarts[idx];
            const h = layerHeights[idx];
            const hovered = hoverId === layer.id;
            const isLightFill = layer.role === 'SILKSCREEN';
            return (
              <g
                key={layer.id}
                data-layer-id={layer.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoverId(layer.id)}
                onMouseLeave={() => setHoverId(null)}
                onClick={(e) => {
                  if (e.shiftKey || e.altKey) onIsolateLayer(layer.id);
                  else onToggleLayer(layer.id, !layer.visible);
                }}
              >
                <title>
                  {`${layer.name} (${layer.role}) · ${fmtThick(layer.thicknessUm, layer.thicknessMils)}${
                    layer.copperWeightOz !== null
                      ? ` · ${layer.copperWeightDerived ? '~' : ''}${layer.copperWeightOz} oz`
                      : ''
                  }${layer.material ? ` · ${layer.material}` : ''}`}
                </title>
                <rect
                  x={barX}
                  y={y}
                  width={barW}
                  height={h}
                  rx={2}
                  fill={layer.color}
                  fillOpacity={layer.visible ? (layer.role === 'DIELECTRIC' ? 0.72 : 0.95) : 0.2}
                  stroke={hovered ? '#22d3ee' : layer.visible ? '#475569' : '#334155'}
                  strokeWidth={hovered ? 2 : 1}
                  strokeDasharray={layer.visible ? undefined : '4 2'}
                />
                <text
                  x={barX + barW / 2}
                  y={y + h / 2 + 3.5}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight={600}
                  fill={isLightFill ? '#0f172a' : '#f8fafc'}
                  opacity={layer.visible ? 0.95 : 0.45}
                >
                  {layer.name.length > 20 ? `${layer.name.slice(0, 19)}…` : layer.name}
                </text>
                <text
                  x={labelX}
                  y={y + h / 2 + 3}
                  fontSize="9"
                  fontFamily="ui-monospace, monospace"
                  fill={hovered ? '#38bdf8' : layer.visible ? '#cbd5e1' : '#64748b'}
                >
                  {fmtThick(layer.thicknessUm, layer.thicknessMils)}
                  {layer.copperWeightOz !== null
                    ? ` · ${layer.copperWeightDerived ? '~' : ''}${layer.copperWeightOz}oz`
                    : layer.dielectricEr !== null
                      ? ` · Dk ${layer.dielectricEr}`
                      : ''}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Detailed stackup table */}
      <div className="shrink-0 divide-y divide-slate-800/70 rounded border border-slate-800 bg-slate-900/80 text-[11px]">
        {model.layers.map((layer) => (
          <div
            key={layer.id}
            className="flex items-center justify-between gap-2 px-2 py-1.5 hover:bg-slate-800/50"
          >
            <button
              type="button"
              onClick={() => onToggleLayer(layer.id, !layer.visible)}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-600"
                style={{ backgroundColor: layer.color, opacity: layer.visible ? 1 : 0.3 }}
              />
              <div className="min-w-0">
                <div className={`truncate font-medium ${layer.visible ? 'text-slate-100' : 'text-slate-500'}`}>
                  {layer.name}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {layer.role}
                  {layer.material ? ` · ${layer.material}` : ''}
                  {layer.synthesized ? ' · synth' : ''}
                  {layer.thicknessSource === 'DEFAULT' ? ' · default' : ''}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onIsolateLayer(layer.id)}
              className="shrink-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-700 hover:text-cyan-300"
            >
              Isolate
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
