import { OPTIONAL_ROLES, type LayerState } from '@boardui/viewer';
import { Crosshair, Eye, EyeOff } from 'lucide-react';

export interface LayerVisibilityPanelProps {
  layers: LayerState[];
  onToggleLayer: (id: string, visible: boolean) => void;
  onIsolateLayer: (id: string) => void;
  onApplyPreset: (preset: 'all-board' | 'copper' | 'top' | 'bottom' | 'all' | 'signals' | 'no-planes' | 'planes') => void;
}

const ROLE_COLORS: Record<string, string> = {
  COPPER: '#c9a15a',
  SOLDERMASK: '#2e8b46',
  SILKSCREEN: '#e2e8f0',
  DIELECTRIC: '#7a8a68',
  PASTE: '#94a3b8',
  COURTYARD: '#c07aae',
  ASSEMBLY: '#7db2c4',
  DOCUMENTATION: '#9fbf73',
  DRILL: '#9aa3ad',
};

export function LayerVisibilityPanel({
  layers,
  onToggleLayer,
  onIsolateLayer,
  onApplyPreset,
}: LayerVisibilityPanelProps) {
  const isOptional = (l: LayerState) => Boolean(l.role && OPTIONAL_ROLES.has(l.role));
  const boardLayers = layers.filter((l) => !isOptional(l));
  const extraLayers = layers.filter(isOptional);

  const renderRow = (layer: LayerState) => {
    const color =
      layer.color ||
      ROLE_COLORS[layer.kind === 'drill' ? 'DRILL' : (layer.role ?? '')] ||
      '#64748b';
    const roleText = layer.kind === 'drill' ? 'drill' : (layer.role ?? '').toLowerCase();
    return (
      <div
        key={layer.id}
        className="group flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-slate-800/60"
      >
        <button
          type="button"
          onClick={() => onToggleLayer(layer.id, !layer.visible)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          title={`Toggle ${layer.name}`}
        >
          {layer.visible ? (
            <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          ) : (
            <EyeOff className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          )}
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-600"
            style={{ backgroundColor: color, opacity: layer.visible ? 1 : 0.35 }}
          />
          <span className={`truncate text-xs ${layer.visible ? 'text-slate-100' : 'text-slate-500'}`}>
            {layer.name}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-[10px] uppercase text-slate-500">{roleText}</span>
          <button
            type="button"
            onClick={() => onIsolateLayer(layer.id)}
            className="rounded p-0.5 text-slate-500 opacity-60 hover:bg-slate-700 hover:text-cyan-300 group-hover:opacity-100"
            title={`Isolate ${layer.name}`}
            aria-label={`Isolate ${layer.name}`}
          >
            <Crosshair className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  };

  if (!layers.length) {
    return (
      <div className="p-4 text-xs text-slate-400">
        Load an IPC-2581 board to inspect and toggle layers.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => onApplyPreset('all-board')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          Board Defaults
        </button>
        <button
          type="button"
          onClick={() => onApplyPreset('copper')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          Copper Only
        </button>
        <button
          type="button"
          onClick={() => onApplyPreset('top')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          Top Side
        </button>
        <button
          type="button"
          onClick={() => onApplyPreset('bottom')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          Bottom Side
        </button>
        {([['signals','Signals Only'],['no-planes','Hide GND/Power'],['planes','Planes Only']] as const).map(([id,label]) => (
          <button key={id} type="button" onClick={() => onApplyPreset(id)}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700">{label}</button>
        ))}
        <button
          type="button"
          onClick={() => onApplyPreset('all')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700"
        >
          Show All
        </button>
      </div>

      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Physical Layers &amp; Drills ({boardLayers.length})
        </div>
        <div className="divide-y divide-slate-800/60 rounded border border-slate-800 bg-slate-900/80">
          {boardLayers.map(renderRow)}
        </div>
      </div>

      {extraLayers.length > 0 && (
        <details className="rounded border border-slate-800 bg-slate-900/80 p-2">
          <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Paste &amp; Drawings ({extraLayers.length})
          </summary>
          <div className="mt-1 divide-y divide-slate-800/60">{extraLayers.map(renderRow)}</div>
        </details>
      )}
    </div>
  );
}
