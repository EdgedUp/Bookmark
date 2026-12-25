import { useRef } from 'react';
import type { ModelStatus } from '@boardui/viewer';
import { Copy, FolderUp, Globe, Trash2 } from 'lucide-react';
import type { ModelDiagnosticSummary, PackageDiagnosticGroup } from './modelDiagnostics';
import { summarizePackageSpec } from './packageSpec';

export interface RuntimeModelsPanelProps {
  modelsShown: boolean;
  proceduralModelsEnabled: boolean;
  silkscreenLabelsVisible: boolean;
  kicadOnlineEnabled: boolean;
  kicadProxyEnabled: boolean;
  diagnostics: { groups: PackageDiagnosticGroup[]; summary: ModelDiagnosticSummary };
  localModelCount: number;
  localModelLabel: string | null;
  modelStatus: ModelStatus | null;
  onToggleModelsShown: (on: boolean) => void;
  onToggleProceduralModels: (on: boolean) => void;
  onToggleSilkscreenLabels: (on: boolean) => void;
  onToggleKicadOnline: (on: boolean) => void;
  onToggleKicadProxy: (on: boolean) => void;
  onCopyDiagnostics: () => void;
  onPickLocalFiles: (files: FileList) => void;
  onClearLocalModels: () => void;
}

export function RuntimeModelsPanel({
  modelsShown,
  proceduralModelsEnabled,
  silkscreenLabelsVisible,
  kicadOnlineEnabled,
  kicadProxyEnabled,
  diagnostics,
  localModelCount,
  localModelLabel,
  modelStatus,
  onToggleModelsShown,
  onToggleProceduralModels,
  onToggleSilkscreenLabels,
  onToggleKicadOnline,
  onToggleKicadProxy,
  onCopyDiagnostics,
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
              Decodes JEDEC/vendor/military package names and IPC topology, then generates ceramic flatpacks/CQFP with installed formed leads, large LGA as column-attached CCGA, square-MELF, MLCC/resistor/tantalum and other packages offline when KiCad has no genuine equivalent. Test points use layout pads only, with no model body.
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
              Disabled by default to preserve air-gapped operation. Enabling first tries exact KiCad footprint names, then strict KiCad equivalents decoded from JEDEC/vendor/IPC packages (never scaled; wrong material/lead form/pitch/grid rejected), from <code>gitlab.com/kicad/libraries</code> (CC-BY-SA 4.0).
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
        <label className="flex items-start justify-between gap-2 cursor-pointer border-t border-amber-500/20 pt-2">
          <div>
            <div className="font-medium text-amber-100">Allow KiCad visual proxies</div>
            <p className="mt-0.5 text-[10px] text-amber-200/80">
              Off by default. When on, a close KiCad model may substitute for a ceramic or dimensionally different package and is labeled as a proxy below.
            </p>
          </div>
          <input
            id="kicadProxyToggle"
            type="checkbox"
            checked={kicadProxyEnabled}
            disabled={!kicadOnlineEnabled}
            onChange={(e) => onToggleKicadProxy(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500 disabled:opacity-40"
          />
        </label>
      </div>

      <div id="modelSourceDiagnostics" className="rounded border border-slate-800 bg-slate-900/80 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="font-semibold text-slate-200">Model-Source Diagnostics</div>
          <button
            type="button"
            id="copyModelDiagnosticsBtn"
            onClick={onCopyDiagnostics}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700"
          >
            <Copy className="h-3 w-3" /> Copy
          </button>
        </div>
        <div id="modelSourceSummary" className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300">
          <span>Components: {diagnostics.summary.components}</span>
          <span>Unique specs: {diagnostics.summary.uniquePackages}</span>
          <span>Local: {diagnostics.summary.local}</span>
          <span>KiCad utility: {diagnostics.summary.kicadUtility}</span>
          <span>KiCad exact: {diagnostics.summary.kicadExact}</span>
          <span>KiCad equivalent: {diagnostics.summary.kicadAlias - diagnostics.summary.kicadClose}</span>
          <span>KiCad close equivalent: {diagnostics.summary.kicadClose}</span>
          <span>KiCad proxy: {diagnostics.summary.kicadProxy}</span>
          <span>Procedural: {diagnostics.summary.procedural}</span>
          <span>Generic: {diagnostics.summary.generic}</span>
          <span>Placeholder: {diagnostics.summary.placeholder}</span>
          <span>No model (layout pad only): {diagnostics.summary.noModel}</span>
          <span>Failed: {diagnostics.summary.failed}</span>
        </div>
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {diagnostics.groups.slice(0, 80).map((group) => (
            <details
              key={group.key}
              data-model-diagnostic-package={group.packageName}
              className="rounded border border-slate-800 bg-slate-950/50 px-2 py-1.5"
            >
              <summary className="cursor-pointer text-[11px] text-slate-200">
                <span className="font-mono">{group.packageName}</span> ×{group.componentCount}
                <span className="ml-1 text-slate-400">
                  {Object.entries(group.outcomes).map(([kind, count]) => `${kind}=${count}`).join(', ')}
                </span>
              </summary>
              <div className="mt-1 space-y-1 text-[10px] leading-relaxed text-slate-400">
                <div>Canonical: {summarizePackageSpec(group.spec)} · {group.spec.family} · {group.spec.construction ?? group.spec.material} · {group.spec.confidenceLabel} confidence</div>
                <div>Refs: {group.refDes.join(', ')}</div>
                {group.details.map((detail) => <div key={detail}>{detail}</div>)}
                {group.spec.evidence.map((evidence) => <div key={evidence}>Evidence: {evidence}</div>)}
              </div>
            </details>
          ))}
          {diagnostics.groups.length > 80 && (
            <div className="text-[10px] text-slate-500">
              Showing 80 of {diagnostics.groups.length} package specs; Copy includes all.
            </div>
          )}
          {diagnostics.groups.length === 0 && (
            <div className="text-[11px] text-slate-500">Load a board to see package resolution.</div>
          )}
        </div>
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
