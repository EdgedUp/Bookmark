import { useRef } from 'react';
import type { ModelStatus } from '@boardui/viewer';
import { FolderUp, Globe, Trash2 } from 'lucide-react';

export interface RuntimeModelsPanelProps {
  modelsShown: boolean;
  proceduralModelsEnabled: boolean;
  silkscreenLabelsVisible: boolean;
  kicadOnlineEnabled: boolean;
  localModelCount: number;
  localModelLabel: string | null;
  modelStatus: ModelStatus | null;
  onToggleModelsShown: (on: boolean) => void;
  onToggleProceduralModels: (on: boolean) => void;
  onToggleSilkscreenLabels: (on: boolean) => void;
  onToggleKicadOnline: (on: boolean) => void;
  onPickLocalFiles: (files: FileList) => void;
  onClearLocalModels: () => void;
}

export function RuntimeModelsPanel({
  modelsShown,
  proceduralModelsEnabled,
  silkscreenLabelsVisible,
  kicadOnlineEnabled,
  localModelCount,
  localModelLabel,
  modelStatus,
  onToggleModelsShown,
  onToggleProceduralModels,
  onToggleSilkscreenLabels,
  onToggleKicadOnline,
  onPickLocalFiles,
  onClearLocalModels,
}: RuntimeModelsPanelProps) {
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="font-semibold text-slate-100">Show 3D Component Models</span>
          <input
            id="modelsShownToggle"
            type="checkbox"
            checked={modelsShown}
            onChange={(e) => onToggleModelsShown(e.target.checked)}
            className="h-4 w-4 accent-cyan-500"
          />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer border-t border-slate-800 pt-2">
          <div>
            <div className="font-medium text-slate-200">Procedural 3D IC &amp; Passive Packages</div>
            <div className="text-[10px] text-slate-400">
              Auto-synthesizes 0402–2512, SOIC, QFP, QFN, BGA, SOT, DIP &amp; electrolytic cans offline (instanced).
            </div>
          </div>
          <input
            id="proceduralModelsToggle"
            type="checkbox"
            checked={proceduralModelsEnabled}
            onChange={(e) => onToggleProceduralModels(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-cyan-500"
          />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer border-t border-slate-800 pt-2">
          <div>
            <div className="font-medium text-slate-200">3D Silkscreen RefDes Projection</div>
            <div className="text-[10px] text-slate-400">
              Renders crisp RefDes decal badges above/below component bodies.
            </div>
          </div>
          <input
            id="silkscreenLabelsToggle"
            type="checkbox"
            checked={silkscreenLabelsVisible}
            onChange={(e) => onToggleSilkscreenLabels(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-cyan-500"
          />
        </label>
        <p className="text-[11px] text-slate-400">
          Replaces placeholder boxes with STEP (AP203/214/242 via OpenCascade WASM), OBJ, glTF/GLB, or procedural bodies.
        </p>
      </div>

      <input
        ref={folderRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onPickLocalFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={filesRef}
        id="localModelFilesInput"
        type="file"
        multiple
        accept=".step,.stp,.obj,.glb,.gltf,.json"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onPickLocalFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="font-semibold text-slate-200">Offline Local Models (Air-Gapped)</div>
        <p className="text-[11px] text-slate-400">
          Pick STEP/OBJ/glTF files (plus an optional <code>models.json</code> mapping). Files stay 100% local in your browser.
        </p>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => filesRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/40 px-2 py-1 text-[11px] text-cyan-200 hover:bg-cyan-900/50"
          >
            <FolderUp className="h-3.5 w-3.5" /> Pick Files
          </button>
          <button
            type="button"
            onClick={() => folderRef.current?.click()}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700"
          >
            <FolderUp className="h-3.5 w-3.5" /> Pick Folder
          </button>
          {localModelCount > 0 && (
            <button
              type="button"
              onClick={onClearLocalModels}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/60"
            >
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          )}
        </div>
        {localModelLabel && (
          <div className="text-[11px] text-emerald-400">
            Active local source: {localModelLabel} ({localModelCount} model file{localModelCount === 1 ? '' : 's'})
          </div>
        )}
      </div>

      <div className="rounded border border-amber-500/30 bg-amber-950/15 p-2.5 space-y-2">
        <label className="flex items-start justify-between gap-2 cursor-pointer">
          <div>
            <div className="inline-flex items-center gap-1 font-semibold text-amber-200">
              <Globe className="h-3.5 w-3.5" /> Fetch KiCad Online Libraries (Opt-in)
            </div>
            <p className="mt-0.5 text-[10px] text-amber-200/80">
              Disabled by default to preserve air-gapped operation. Enabling fetches STEP models by footprint name from <code>gitlab.com/kicad/libraries</code> (CC-BY-SA 4.0).
            </p>
          </div>
          <input
            id="kicadOnlineToggle"
            type="checkbox"
            checked={kicadOnlineEnabled}
            onChange={(e) => onToggleKicadOnline(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
          />
        </label>
      </div>

      {modelStatus && (
        <div
          id="runtimeModelsStatus"
          className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-1 text-[11px]"
        >
          <div className="font-semibold text-slate-200">
            Model Loading Status {modelStatus.complete ? '(Complete)' : '(In Progress...)'}
          </div>
          <div className="font-mono text-slate-300">
            Loaded: {modelStatus.loaded} / {modelStatus.total} (processed {modelStatus.done})
          </div>
          {modelStatus.failureCount > 0 && (
            <div className="text-amber-300">
              Failed: {modelStatus.failureCount}
              {modelStatus.failures[0] ? ` (${modelStatus.failures[0].component}: ${modelStatus.failures[0].message})` : ''}
            </div>
          )}
        </div>
      )}

      <div className="text-[10px] text-slate-500 leading-relaxed">
        STEP tessellation uses OpenCascade via <code>occt-import-js</code> (LGPL-2.1), loaded lazily in a dedicated Web Worker only when a STEP file is requested.
      </div>
    </div>
  );
}
