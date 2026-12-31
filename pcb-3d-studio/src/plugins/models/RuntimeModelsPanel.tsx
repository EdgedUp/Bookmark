import { useEffect, useMemo, useRef, useState } from 'react';
import type { ModelStatus } from '@boardui/viewer';
import { Copy, FolderUp, Globe, Trash2 } from 'lucide-react';
import { filterDiagnosticsConflictsOnly, type ModelDiagnosticSummary, type PackageDiagnosticGroup } from './modelDiagnostics';
import { idbClearKicadModelCache, idbGetKicadCacheStats, type KicadCacheStats } from './kicadIdbCache';
import { summarizePackageSpec, usableOutlinePolygon } from './packageSpec';
import type { PackageAssemblyOverride, PackageTemplateId, StepSchema } from './packageAssembly';
import {
  buildAlignmentPreview,
  explainResolverConfidence,
  loadPackageOverrides,
  overrideForSpec,
  planModelInstancing,
  savePackageOverrides,
  withPackageOverride,
  type PackageOverridesMap,
} from './modelImprovement';
import { downloadTextFile } from '../../utils/exportPipeline';
import { STEP_DETAIL_PRESETS, type StepDetailPreset } from './stepMesh';
import {
  DEFAULT_VAULT_TRANSFORM,
  checkVaultHealth,
  detectVaultMappingConflicts,
  estimateVaultStorage,
  filterVaultMappings,
  filterVaultModels,
  formatVaultBytes,
  getVaultStorageEstimate,
  groupUnresolvedQueue,
  loadVaultQueueDecisions,
  normalizeVaultKey,
  recordVaultQueueDecision,
  searchVaultMappings,
  searchVaultModels,
  sortVaultMappings,
  sortVaultModels,
  suggestVaultTransform,
  vaultModelDisplayName,
  type VaultMapping,
  type VaultMappingScope,
  type VaultModelMeta,
  type VaultSnapshot,
  type VaultStorageEstimate,
} from './modelVault';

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
  stepDetailPreset?: StepDetailPreset;
  onChangeStepDetailPreset?: (preset: StepDetailPreset) => void;
  onToggleModelsShown: (on: boolean) => void;
  onToggleProceduralModels: (on: boolean) => void;
  onToggleSilkscreenLabels: (on: boolean) => void;
  onToggleKicadOnline: (on: boolean) => void;
  onToggleKicadProxy: (on: boolean) => void;
  onCopyDiagnostics: () => void;
  onPickLocalFiles: (files: FileList) => void;
  onClearLocalModels: () => void;
  vault?: VaultSnapshot;
  onImportVaultFiles?: (files: File[]) => void;
  onSaveVaultMapping?: (mapping: VaultMapping) => void;
  onDeleteVaultModel?: (modelId: string) => void;
  onImportVaultBundle?: (file: File) => void;
  onExportVaultBundle?: () => void;
  onExportVaultBundleWithBinaries?: () => void;
  onExportSelectedVaultBundle?: (modelIds: string[]) => void;
  onBulkDeleteVaultModels?: (ids: string[]) => void;
  onUpdateVaultModel?: (id: string, patch: Partial<Pick<VaultModelMeta, 'displayName' | 'tags' | 'notes'>>) => void;
  onToggleVaultMapping?: (id: string, enabled: boolean) => void;
  onCloneVaultMapping?: (mapping: VaultMapping) => void;
  onDeleteVaultMapping?: (id: string) => void;
  onBulkDeleteVaultMappings?: (ids: string[]) => void;
  onCleanupVault?: () => void;
  onAcknowledgeVerifierGroup?: (groupKey: string, packageName: string) => void;
  onClearVerifierWaiver?: (groupKey: string) => void;
  onExportVerifier?: (format: 'csv' | 'json' | 'markdown') => void;
  accessoriesSlot?: React.ReactNode;
  snapshotSlot?: React.ReactNode;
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
  stepDetailPreset = 'balanced',
  onChangeStepDetailPreset,
  onToggleModelsShown,
  onToggleProceduralModels,
  onToggleSilkscreenLabels,
  onToggleKicadOnline,
  onToggleKicadProxy,
  onCopyDiagnostics,
  onPickLocalFiles,
  onClearLocalModels,
  vault,
  onImportVaultFiles,
  onSaveVaultMapping,
  onDeleteVaultModel,
  onImportVaultBundle,
  onExportVaultBundle,
  onExportVaultBundleWithBinaries,
  onExportSelectedVaultBundle,
  onBulkDeleteVaultModels,
  onUpdateVaultModel,
  onToggleVaultMapping,
  onCloneVaultMapping,
  onDeleteVaultMapping,
  onBulkDeleteVaultMappings,
  onCleanupVault,
  onAcknowledgeVerifierGroup,
  onClearVerifierWaiver,
  onExportVerifier,
  accessoriesSlot,
  snapshotSlot,
}: RuntimeModelsPanelProps) {
  const vaultFilesRef = useRef<HTMLInputElement>(null);
  const [assemblyExportError, setAssemblyExportError] = useState<string | null>(null);
  const [packageOverrides, setPackageOverrides] = useState<PackageOverridesMap>(() => loadPackageOverrides());
  const [previewRotation, setPreviewRotation] = useState(0);
  const [previewMirrored, setPreviewMirrored] = useState(false);
  const [overrideDrafts, setOverrideDrafts] = useState<Record<string, PackageAssemblyOverride>>({});
  const [openDiagnosticGroups, setOpenDiagnosticGroups] = useState<ReadonlySet<string>>(new Set());
  const lodPlan = useMemo(() => planModelInstancing(
    diagnostics.groups.map((g) => ({ key: g.key, spec: g.spec, count: g.componentCount })),
  ), [diagnostics.groups]);
  const exportPackageAssembly = async (spec: import('./packageSpec').PackageSpec, kind: StepSchema | 'cadquery' | 'manifest') => {
    try {
      // Lazy: STEP writer stays out of the entry bundle until export.
      const { assemblyToStep, cadqueryScriptForAssembly, getOrBuildPackageAssembly, validatePackageAssembly } =
        await import('./packageAssembly');
      const assembly = getOrBuildPackageAssembly(spec, overrideForSpec(packageOverrides, spec));
      const problems = validatePackageAssembly(assembly);
      if (problems.length) throw new Error(`Assembly validation failed: ${problems.join('; ')}`);
      const stem = `${spec.code || 'package'}-${assembly.normalized.templateId}`.replace(/[^A-Za-z0-9_.-]+/g, '_');
      if (kind === 'cadquery') {
        downloadTextFile(cadqueryScriptForAssembly(assembly), `${stem}.py`, 'text/x-python;charset=utf-8');
      } else if (kind === 'manifest') {
        downloadTextFile(JSON.stringify(assembly.manifest, null, 2), `${stem}-manifest.json`, 'application/json');
      } else {
        downloadTextFile(assemblyToStep(assembly, kind), `${stem}-${kind.toLowerCase()}.step`, 'application/step;charset=utf-8');
      }
      setAssemblyExportError(null);
    } catch (error) {
      setAssemblyExportError(error instanceof Error ? error.message : String(error));
    }
  };
  const vaultBundleRef = useRef<HTMLInputElement>(null);
  const [vaultModelId, setVaultModelId] = useState('');
  const [vaultScope, setVaultScope] = useState<VaultMappingScope>('package');
  const [vaultMatch, setVaultMatch] = useState('');
  const [vaultOffset, setVaultOffset] = useState('0,0,0');
  const [vaultRotation, setVaultRotation] = useState('0,0,0');
  const [vaultScale, setVaultScale] = useState('1');
  const [vaultPinOne, setVaultPinOne] = useState<VaultMapping['transform']['pinOneCorner']>('nw');
  const [bulkPackages, setBulkPackages] = useState<Set<string>>(new Set());
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultSort, setVaultSort] = useState<'name' | 'size' | 'updated' | 'format'>('name');
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set());
  const [selectedMappings, setSelectedMappings] = useState<Set<string>>(new Set());
  const [queueQuery, setQueueQuery] = useState('');
  const [queueDecisions, setQueueDecisions] = useState(() => loadVaultQueueDecisions());
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<VaultStorageEstimate | null>(null);
  const [kicadCacheStats, setKicadCacheStats] = useState<KicadCacheStats | null>(null);
  const [kicadCacheBusy, setKicadCacheBusy] = useState(false);
  const refreshKicadCacheStats = () => {
    void idbGetKicadCacheStats().then(setKicadCacheStats).catch(() => setKicadCacheStats(null));
  };
  useEffect(() => { void getVaultStorageEstimate(vault).then(setStorageEstimate).catch(() => setStorageEstimate(vault ? estimateVaultStorage(vault) : null)); }, [vault]);
  useEffect(() => { refreshKicadCacheStats(); }, [kicadOnlineEnabled]);
  const vaultHealth = useMemo(() => (vault ? checkVaultHealth(vault) : null), [vault]);
  const mappingConflicts = useMemo(() => detectVaultMappingConflicts(vault?.mappings ?? []), [vault]);
  const visibleModels = useMemo(() => sortVaultModels(searchVaultModels(filterVaultModels(vault?.models ?? [], {}), vaultQuery), vaultSort), [vault, vaultQuery, vaultSort]);
  const visibleMappings = useMemo(() => sortVaultMappings(searchVaultMappings(filterVaultMappings(vault?.mappings ?? [], {}), vaultQuery), 'match'), [vault, vaultQuery]);
  const unresolvedQueueKey = (g: PackageDiagnosticGroup): string => {
    const family = g.spec.family || 'generic';
    const specKey = [family, g.spec.code ?? '', g.spec.subtype ?? '', g.spec.canonicalDesignation ?? '']
      .map((part) => normalizeVaultKey(part)).join('|');
    return `${normalizeVaultKey(g.packageName.trim() || '(unnamed package)')}|${specKey}`;
  };
  const unresolvedGroups = useMemo(() => groupUnresolvedQueue(diagnostics.groups, { decisions: queueDecisions }), [diagnostics.groups, queueDecisions]);
  const unresolvedQueue = diagnostics.groups.filter((g) =>
    !queueDecisions[unresolvedQueueKey(g)] &&
    !queueDecisions[g.key] &&
    g.packageName.toLowerCase().includes(queueQuery.trim().toLowerCase()) &&
    ((g.outcomes.procedural ?? 0) + (g.outcomes.generic ?? 0) + (g.outcomes.placeholder ?? 0) + (g.outcomes.failed ?? 0)) > 0);
  const visibleDiagnosticGroups = conflictsOnly ? filterDiagnosticsConflictsOnly(diagnostics.groups) : diagnostics.groups;
  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string, on: boolean) =>
    setter((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });
  const parseTriple = (text: string): [number, number, number] => {
    const parts = text.split(',').map((v) => Number(v.trim()));
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const saveMapping = (match: string, scope: VaultMappingScope) => {
    const modelId = vaultModelId || vault?.models[0]?.id;
    if (!modelId || !vault?.models.some((m) => m.id === modelId) || !match.trim() || !onSaveVaultMapping) return;
    const now = Date.now();
    onSaveVaultMapping({
      id: `map-${scope}-${match.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')}-${modelId.slice(0, 8)}`,
      modelId, scope, match: match.trim(), enabled: true, priority: 0,
      origin: 'manual', createdAt: now, updatedAt: now,
      transform: {
        ...DEFAULT_VAULT_TRANSFORM,
        offsetMm: parseTriple(vaultOffset),
        rotationDeg: parseTriple(vaultRotation),
        scale: Number(vaultScale) || 1,
        pinOneCorner: vaultPinOne,
      },
    });
  };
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

      {accessoriesSlot}
      {snapshotSlot}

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


      <div
        id="modelVaultPanel"
        className="rounded border border-emerald-800/60 bg-emerald-950/15 p-2.5 space-y-2"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) onImportVaultFiles?.([...e.dataTransfer.files]); }}
      >
        <div className="font-semibold text-emerald-100">Local STEP Model Vault &amp; Mapping Manager</div>
        <p className="text-[11px] text-slate-400">
          Import STEP/STP/GLB/OBJ by picker or drag-and-drop. Models are hashed, deduplicated, and stored locally in IndexedDB when available; nothing is uploaded. Vault mappings win before KiCad/procedural.
        </p>
        <div id="vaultStatus" className="text-[11px] text-emerald-300">
          {vault ? `${vault.models.length} model(s), ${vault.mappings.length} mapping(s). ${vault.status}` : 'Vault loading…'}
        </div>
        <input ref={vaultFilesRef} id="vaultModelFilesInput" type="file" multiple accept=".step,.stp,.obj,.glb,.gltf" className="hidden"
          onChange={(e) => { if (e.target.files?.length) onImportVaultFiles?.([...e.target.files]); e.target.value = ''; }} />
        <input ref={vaultBundleRef} id="vaultBundleInput" type="file" accept=".json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportVaultBundle?.(f); e.target.value = ''; }} />
        <div className="flex flex-wrap gap-1.5">
          <button type="button" id="vaultImportBtn" onClick={() => vaultFilesRef.current?.click()} className="rounded border border-emerald-600/50 bg-emerald-950/50 px-2 py-1 text-[11px] text-emerald-100">Import models</button>
          <button type="button" id="vaultExportBundleBtn" onClick={onExportVaultBundle} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Export mapping bundle</button>
          <button type="button" id="vaultImportBundleBtn" onClick={() => vaultBundleRef.current?.click()} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Import bundle</button>
          <button type="button" id="vaultExportEmbeddedBtn" onClick={onExportVaultBundleWithBinaries} className="rounded border border-amber-700/60 bg-amber-950/40 px-2 py-1 text-[11px] text-amber-100">Export bundle + binaries…</button>
          <button type="button" id="vaultCleanupBtn" onClick={onCleanupVault} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Clean up vault</button>
        </div>
        <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300" htmlFor="stepDetailPreset">
          <span>STEP tessellation detail</span>
          <select
            id="stepDetailPreset"
            value={stepDetailPreset}
            onChange={(e) => onChangeStepDetailPreset?.(e.target.value as StepDetailPreset)}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-100"
            title="Adaptive bounding-box ratio presets load complex mechanical STEP files much faster than Ultra (0.02 mm)."
          >
            {STEP_DETAIL_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id} title={preset.description}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        <div id="vaultHealth" className="text-[11px] text-slate-400" aria-live="polite">
          {storageEstimate && <>Storage ≈ {formatVaultBytes(storageEstimate.estimatedBytes)}{storageEstimate.quotaBytes ? ` of ${formatVaultBytes(storageEstimate.quotaBytes)} quota` : ''}{storageEstimate.warning ? ` — ${storageEstimate.warning}` : ''}. </>}
          {vaultHealth && (vaultHealth.ok
            ? 'Vault health: OK.'
            : `Vault health: ${vaultHealth.issues.length} issue(s) — ${vaultHealth.issues.slice(0, 3).map((i) => i.message).join('; ')}`)}
          {mappingConflicts.length > 0 && <span className="text-amber-300"> {mappingConflicts.length} mapping conflict(s): {mappingConflicts.slice(0, 2).map((c) => `${c.scope}:${c.match}`).join(', ')}.</span>}
        </div>
        <div className="flex gap-1.5">
          <label className="sr-only" htmlFor="vaultSearch">Search vault models and mappings</label>
          <input id="vaultSearch" value={vaultQuery} onChange={(e) => setVaultQuery(e.target.value)} placeholder="Search models, tags, mappings…" className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px]" />
          <label className="sr-only" htmlFor="vaultSort">Sort vault models</label>
          <select id="vaultSort" value={vaultSort} onChange={(e) => setVaultSort(e.target.value as typeof vaultSort)} className="rounded border border-slate-700 bg-slate-900 px-1 py-1 text-[11px]">
            <option value="name">Name</option><option value="size">Size</option><option value="updated">Updated</option><option value="format">Format</option>
          </select>
        </div>
        {selectedModels.size > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]" onClick={() => onExportSelectedVaultBundle?.([...selectedModels])}>Export selected ({selectedModels.size})</button>
            <button type="button" className="rounded border border-rose-800 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-200" onClick={() => { onBulkDeleteVaultModels?.([...selectedModels]); setSelectedModels(new Set()); }}>Delete selected</button>
          </div>
        )}
        {(vault?.models.length ?? 0) > 0 && (
          <div className="max-h-52 space-y-1 overflow-y-auto">
            {visibleModels.map((model) => (
              <div key={model.id} data-vault-model={model.name} className="rounded bg-slate-950/50 px-2 py-1 text-[11px]">
                <div className="flex items-center gap-2">
                  <input type="checkbox" aria-label={`Select ${model.name}`} checked={selectedModels.has(model.id)} onChange={(e) => toggleSet(setSelectedModels, model.id, e.target.checked)} className="accent-emerald-500" />
                  <span className="min-w-0 flex-1 truncate font-mono text-slate-200">{vaultModelDisplayName(model)} · {model.format} · {formatVaultBytes(model.sizeBytes)}{model.tags?.length ? ` · #${model.tags.join(' #')}` : ''}{model.aliases.length ? ` · aliases ${model.aliases.join(', ')}` : ''}</span>
                  <button type="button" className="shrink-0 text-rose-300" onClick={() => onDeleteVaultModel?.(model.id)}>Delete</button>
                </div>
                <details className="mt-1">
                  <summary className="cursor-pointer text-slate-400">Rename / tags / notes</summary>
                  <div className="mt-1 grid grid-cols-1 gap-1">
                    <input aria-label="Display name" defaultValue={model.displayName ?? ''} placeholder={model.name} className="rounded border border-slate-700 bg-slate-900 px-2 py-1"
                      onBlur={(e) => { if (e.target.value !== (model.displayName ?? '')) onUpdateVaultModel?.(model.id, { displayName: e.target.value }); }} />
                    <input aria-label="Tags comma separated" defaultValue={(model.tags ?? []).join(', ')} placeholder="tags, comma separated" className="rounded border border-slate-700 bg-slate-900 px-2 py-1"
                      onBlur={(e) => onUpdateVaultModel?.(model.id, { tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} />
                    <input aria-label="Notes" defaultValue={model.notes ?? ''} placeholder="notes" className="rounded border border-slate-700 bg-slate-900 px-2 py-1"
                      onBlur={(e) => { if (e.target.value !== (model.notes ?? '')) onUpdateVaultModel?.(model.id, { notes: e.target.value }); }} />
                  </div>
                </details>
              </div>
            ))}
            {visibleModels.length === 0 && <div className="text-[11px] text-slate-500">No vault models match “{vaultQuery}”.</div>}
          </div>
        )}
        {(vault?.mappings.length ?? 0) > 0 && (
          <div id="vaultMappingList" className="max-h-44 space-y-1 overflow-y-auto">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Mappings ({visibleMappings.length})</span>
              {selectedMappings.size > 0 && <button type="button" className="text-rose-300" onClick={() => { onBulkDeleteVaultMappings?.([...selectedMappings]); setSelectedMappings(new Set()); }}>Delete selected ({selectedMappings.size})</button>}
            </div>
            {visibleMappings.map((mapping) => {
              const conflict = mappingConflicts.some((c) => c.mappingIds.includes(mapping.id));
              const model = vault?.models.find((m) => m.id === mapping.modelId);
              return (
                <div key={mapping.id} data-vault-mapping={mapping.match} className={`flex items-center gap-2 rounded px-2 py-1 text-[11px] ${mapping.enabled === false ? 'bg-slate-950/30 text-slate-500' : 'bg-slate-950/50 text-slate-200'}`}>
                  <input type="checkbox" aria-label={`Select mapping ${mapping.match}`} checked={selectedMappings.has(mapping.id)} onChange={(e) => toggleSet(setSelectedMappings, mapping.id, e.target.checked)} className="accent-emerald-500" />
                  <span className="min-w-0 flex-1 truncate font-mono">{mapping.scope}:{mapping.match} → {model ? vaultModelDisplayName(model) : mapping.modelId.slice(0, 8)}{conflict ? ' ⚠ conflict' : ''}{mapping.enabled === false ? ' (disabled)' : ''}</span>
                  <button type="button" className="shrink-0 text-cyan-300" onClick={() => onToggleVaultMapping?.(mapping.id, mapping.enabled === false)}>{mapping.enabled === false ? 'Enable' : 'Disable'}</button>
                  <button type="button" className="shrink-0 text-slate-300" onClick={() => onCloneVaultMapping?.(mapping)}>Clone</button>
                  <button type="button" className="shrink-0 text-rose-300" onClick={() => onDeleteVaultMapping?.(mapping.id)}>Delete</button>
                </div>
              );
            })}
            {visibleMappings.length === 0 && <div className="text-[11px] text-slate-500">No mappings match “{vaultQuery}”.</div>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <label className="col-span-2">Model
            <select id="vaultMappingModel" value={vaultModelId} onChange={(e) => setVaultModelId(e.target.value)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1">
              <option value="">First vault model</option>
              {(vault?.models ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label>Scope
            <select id="vaultMappingScope" value={vaultScope} onChange={(e) => setVaultScope(e.target.value as VaultMappingScope)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1">
              <option value="component">Component / RefDes</option>
              <option value="part">Part number</option>
              <option value="package">Exact package</option>
              <option value="family">Normalized family/code</option>
              <option value="manual">Manual package/part</option>
            </select>
          </label>
          <label>Match
            <input id="vaultMappingMatch" value={vaultMatch} onChange={(e) => setVaultMatch(e.target.value)} placeholder="RESC1106X84N" className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono" />
          </label>
          <label>Offset mm x,y,z<input value={vaultOffset} onChange={(e) => setVaultOffset(e.target.value)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono" /></label>
          <label>Rotation deg x,y,z<input value={vaultRotation} onChange={(e) => setVaultRotation(e.target.value)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono" /></label>
          <label>Scale<input value={vaultScale} onChange={(e) => setVaultScale(e.target.value)} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono" /></label>
          <label>Pin-1 corner
            <select value={vaultPinOne} onChange={(e) => setVaultPinOne(e.target.value as VaultMapping['transform']['pinOneCorner'])} className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1">
              <option value="nw">NW</option><option value="ne">NE</option><option value="se">SE</option><option value="sw">SW</option><option value="center">Center</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" id="vaultSaveMappingBtn" onClick={() => saveMapping(vaultMatch, vaultScope)} className="rounded border border-emerald-600/50 bg-emerald-950/50 px-2 py-1 text-[11px] text-emerald-100">Save mapping</button>
          <button type="button" id="vaultBulkAssignBtn" disabled={bulkPackages.size === 0}
            onClick={() => { for (const pkg of bulkPackages) saveMapping(pkg, 'package'); setBulkPackages(new Set()); }}
            className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] disabled:opacity-40">
            Bulk assign selected ({bulkPackages.size})
          </button>
        </div>
        <div id="vaultUnresolvedQueue" className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="font-medium text-slate-200">Unresolved / generated queue ({unresolvedGroups.filter((g) => g.status === 'pending').length} pending, by component count)</div>
            <input id="vaultQueueSearch" aria-label="Search unresolved queue" value={queueQuery} onChange={(e) => setQueueQuery(e.target.value)} placeholder="Search queue…" className="w-28 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px]" />
          </div>
          {unresolvedQueue.slice(0, 20).map((group) => (
            <div key={group.key} data-unresolved-package={group.packageName} className="rounded bg-slate-950/50 px-2 py-1.5 text-[11px] text-slate-300">
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={bulkPackages.has(group.packageName)} className="mt-0.5 accent-emerald-500"
                  onChange={(e) => setBulkPackages((prev) => { const next = new Set(prev); if (e.target.checked) next.add(group.packageName); else next.delete(group.packageName); return next; })} />
                <span><span className="font-mono">{group.packageName}</span> ×{group.componentCount} · generated confidence {group.spec.confidenceLabel} ({group.spec.confidence.toFixed(2)})<br />
                <span className="text-slate-500">{group.details[0] ?? 'No KiCad suggestion yet; enable KiCad or assign a vault model.'}</span></span>
              </label>
              <div className="mt-1 flex gap-1.5 pl-6">
                <button type="button" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => {
                  const suggestion = suggestVaultTransform(group.spec);
                  setVaultScope('package'); setVaultMatch(group.packageName);
                  setVaultPinOne(suggestion.transform.pinOneCorner); setVaultScale(String(suggestion.transform.scale));
                  setVaultRotation(suggestion.transform.rotationDeg.join(','));
                }}>Use for mapping</button>
                <button type="button" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => setQueueDecisions(recordVaultQueueDecision({ key: unresolvedQueueKey(group), packageName: group.packageName, status: 'accepted', decidedAt: Date.now() }))}>Accept suggestion</button>
                <button type="button" className="rounded border border-slate-700 px-1.5 py-0.5 text-rose-300" onClick={() => { setQueueDecisions(recordVaultQueueDecision({ key: unresolvedQueueKey(group), packageName: group.packageName, status: 'rejected', decidedAt: Date.now() })); setVaultScope('package'); setVaultMatch(group.packageName); }}>Reject / replace</button>
              </div>
            </div>
          ))}
          {unresolvedQueue.length === 0 && <div className="text-[11px] text-slate-500">No unresolved/generated packages in queue.</div>}
        </div>
      </div>

      <details
        id="kicadOnlineDetails"
        className="rounded border border-amber-500/30 bg-amber-950/15 p-2.5"
      >
        <summary className="cursor-pointer list-none font-semibold text-amber-200 flex items-center gap-1.5">
          <Globe className="h-3.5 w-3.5 shrink-0" />
          <span>Online KiCad Libraries (On by default · {kicadOnlineEnabled ? 'On' : 'Air-Gapped Off'})</span>
        </summary>
        <div className="mt-2 space-y-2 border-t border-amber-500/20 pt-2">
          <label className="flex items-start justify-between gap-2 cursor-pointer">
            <div>
              <div className="inline-flex items-center gap-1 font-semibold text-amber-200">
                Fetch KiCad Online Libraries (Opt-in)
              </div>
              <p className="mt-0.5 text-[10px] text-amber-200/80">
                On by default: lookup sends package/model names (never board files) to <code>gitlab.com/kicad/libraries</code> (CC-BY-SA 4.0), first exact KiCad footprint names, then strict KiCad equivalents decoded from JEDEC/vendor/IPC packages (never scaled; wrong material/lead form/pitch/grid rejected). Disable for air-gapped operation.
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20 pt-2 text-[10px] text-amber-100/90" data-testid="kicad-idb-cache-bar">
            <div>
              <span className="font-medium">Offline Cache:</span>{' '}
              {kicadCacheStats ? (
                <span className="font-mono">
                  {kicadCacheStats.modelCount} model(s) ({formatVaultBytes(kicadCacheStats.totalBytes)}) · {kicadCacheStats.negativeCount} miss(es)
                </span>
              ) : (
                <span className="text-amber-200/60">unavailable</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={refreshKicadCacheStats}
                disabled={kicadCacheBusy}
                className="rounded border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 text-[10px] text-amber-100 hover:bg-amber-900/60 disabled:opacity-40"
              >
                Refresh
              </button>
              <button
                type="button"
                id="clearKicadCacheBtn"
                disabled={kicadCacheBusy || !kicadCacheStats || kicadCacheStats.entryCount === 0}
                onClick={() => {
                  setKicadCacheBusy(true);
                  void idbClearKicadModelCache()
                    .then(() => refreshKicadCacheStats())
                    .finally(() => setKicadCacheBusy(false));
                }}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-950/50 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900/60 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" /> Clear Cache
              </button>
            </div>
          </div>
        </div>
      </details>

      <details id="modelSourceDiagnostics" open className="rounded border border-slate-800 bg-slate-900/80 p-2.5">
        <summary className="cursor-pointer font-semibold text-slate-200">
          Model-Source Diagnostics &amp; Verifier
        </summary>
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-slate-200">Model-Source Diagnostics</div>
            <label className="flex items-center gap-1 text-[11px] text-slate-300">
              <input id="verifierConflictsOnly" type="checkbox" checked={conflictsOnly} onChange={(e) => setConflictsOnly(e.target.checked)} className="accent-amber-500" />
              Conflicts only
            </label>
            <button
              type="button"
              id="copyModelDiagnosticsBtn"
              onClick={onCopyDiagnostics}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700"
            >
              <Copy className="h-3 w-3" /> Copy
            </button>
          </div>
        {assemblyExportError && (
          <div role="alert" className="rounded border border-rose-700/60 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-200">
            Package assembly export failed: {assemblyExportError}
          </div>
        )}
        <div id="modelSourceSummary" className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300">
          <span>Components: {diagnostics.summary.components}</span>
          <span>Unique specs: {diagnostics.summary.uniquePackages}</span>
          <span>Vault: {diagnostics.summary.vault}</span>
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
          <span>Verifier conflicts: {diagnostics.summary.verificationConflicts}</span>
          <span>Active conflicts: {diagnostics.summary.activeVerificationConflicts ?? diagnostics.summary.verificationConflicts}</span>
          <span>Waived: {diagnostics.summary.waivedVerificationConflicts ?? 0}</span>
          <span>Groups w/ conflicts: {diagnostics.summary.groupsWithActiveConflicts ?? 0}</span>
          <span>LOD plan (diagnostics estimate, viewer instancing not live): {lodPlan.entries.filter((e) => e.instanced).length} instanced groups · ~{(lodPlan.totalEstimatedTriangles / 1000).toFixed(0)}k tris · {(lodPlan.totalEstimatedBytes / 1048576).toFixed(1)} MiB templates{lodPlan.overBudget ? ' · OVER BUDGET' : ''}</span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Export package verifier">
          <button type="button" id="verifierExportCsvBtn" onClick={() => onExportVerifier?.('csv')} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Verifier CSV</button>
          <button type="button" id="verifierExportJsonBtn" onClick={() => onExportVerifier?.('json')} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Verifier JSON</button>
          <button type="button" id="verifierExportMdBtn" onClick={() => onExportVerifier?.('markdown')} className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">Verifier Markdown</button>
        </div>
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {visibleDiagnosticGroups.slice(0, 80).map((group) => (
            <details
              key={group.key}
              data-model-diagnostic-package={group.packageName}
              className="rounded border border-slate-800 bg-slate-950/50 px-2 py-1.5"
              onToggle={(e) => {
                const open = (e.currentTarget as HTMLDetailsElement).open;
                setOpenDiagnosticGroups((prev) => {
                  if (prev.has(group.key) === open) return prev;
                  const next = new Set(prev);
                  if (open) next.add(group.key); else next.delete(group.key);
                  return next;
                });
              }}
            >
              <summary className="cursor-pointer text-[11px] text-slate-200">
                <span className="font-mono">{group.packageName}</span> ×{group.componentCount}
                <span className="ml-1 text-slate-400">
                  {Object.entries(group.outcomes).map(([kind, count]) => `${kind}=${count}`).join(', ')}
                </span>
                {(() => {
                  const activeConflicts = group.verification.conflicts.filter((c) => !c.waived).length;
                  const specConflicts = (group.spec.verificationEvidence ?? []).filter((e) => e.startsWith('Conflict:')).length;
                  const total = activeConflicts + specConflicts;
                  if (total === 0) return null;
                  return (
                    <span className="ml-1.5 rounded border border-amber-600/70 bg-amber-950/60 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                      {total} conflict{total === 1 ? '' : 's'}
                    </span>
                  );
                })()}
              </summary>
              <div className="mt-1 space-y-1 text-[10px] leading-relaxed text-slate-400">
                <div>Canonical: {summarizePackageSpec(group.spec)} · {group.spec.family} · {group.spec.construction ?? group.spec.material} · {group.spec.confidenceLabel} confidence</div>
                <div>
                  Model compare: chosen {Object.entries(group.outcomes).map(([kind, count]) => `${kind}×${count}`).join(', ') || 'none'}
                  {' · '}procedural fallback {group.spec.pinPositions?.length ? `exact ${group.spec.pinPositions.length} IPC pins` : 'generated pin grid'}
                  {' · '}outline {group.spec.outlinePolygonMm?.length
                    ? usableOutlinePolygon(group.spec)
                      ? `${group.spec.outlineSource ?? 'package-outline'} trusted as body`
                      : `${group.spec.outlineSource ?? 'package-outline'} rejected (courtyard/mismatch)`
                    : 'absent (rectangular body)'}
                  {' · '}pin-1 {group.spec.pinOne
                    ? `normalized ${group.spec.pinOne.x.toFixed(2)},${group.spec.pinOne.y.toFixed(2)}`
                    : 'not marked'}
                  {' · '}dims {group.spec.dimensionSource ?? 'inferred'}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5" role="group" aria-label={`Export generated assembly for ${group.packageName}`}>
                  <button type="button" data-package-assembly-export="AP242" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => void exportPackageAssembly(group.spec, 'AP242')}>STEP AP242</button>
                  <button type="button" data-package-assembly-export="AP214" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => void exportPackageAssembly(group.spec, 'AP214')}>STEP AP214</button>
                  <button type="button" data-package-assembly-export="cadquery" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => void exportPackageAssembly(group.spec, 'cadquery')}>CadQuery .py</button>
                  <button type="button" data-package-assembly-export="manifest" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => void exportPackageAssembly(group.spec, 'manifest')}>Manifest</button>
                  <span className="self-center text-slate-500">
                    {group.spec.pinPositions?.length ? `${group.spec.pinPositions.length} IPC pins` : 'generated pins'}
                    {group.spec.outlinePolygonMm?.length ? ' · IPC outline' : ''}
                    {group.spec.thermalPads?.length ? ` · ${group.spec.thermalPads.length} thermal` : ''}
                  </span>
                </div>
                {openDiagnosticGroups.has(group.key) && (() => {
                  const override = overrideForSpec(packageOverrides, group.spec);
                  const draft = overrideDrafts[group.key] ?? override ?? {};
                  const explanation = explainResolverConfidence(group.spec, override);
                  const preview = buildAlignmentPreview(group.spec, {
                    rotationDeg: previewRotation, mirrored: previewMirrored, override,
                  });
                  const spanX = Math.max(preview.bboxMm.maxX - preview.bboxMm.minX, 0.1);
                  const spanY = Math.max(preview.bboxMm.maxY - preview.bboxMm.minY, 0.1);
                  const sx = (x: number) => 4 + ((x - preview.bboxMm.minX) / spanX) * 112;
                  const sy = (y: number) => 76 - ((y - preview.bboxMm.minY) / spanY) * 72;
                  const setDraft = (patch: PackageAssemblyOverride) =>
                    setOverrideDrafts((prev) => ({ ...prev, [group.key]: { ...draft, ...patch } }));
                  return (
                    <div className="space-y-1 rounded border border-slate-800 bg-slate-900/60 p-1.5" data-model-improvement={group.packageName}>
                      <div>
                        Resolver {explanation.label} {(explanation.score * 100).toFixed(0)}% · template {explanation.templateId}
                        {override ? ' · override active (material/height in viewer; template/fidelity in export)' : ''}
                      </div>
                      <div>{explanation.reasons.join('; ')}</div>
                      {explanation.warnings.length > 0 && <div className="text-amber-300">{explanation.warnings.join('; ')}</div>}
                      <div>Fallback: {explanation.fallback}</div>
                      <div className="flex flex-wrap items-start gap-2">
                        <svg width="120" height="80" role="img" aria-label={`Alignment preview ${group.packageName}`} className="rounded bg-slate-950">
                          <polygon
                            points={preview.bodyPolygonMm.map((pt) => `${sx(pt.x)},${sy(pt.y)}`).join(' ')}
                            fill="none" stroke="#38bdf8" strokeWidth="1"
                          />
                          {preview.pinsMm.slice(0, 400).map((pin, i) => (
                            <circle key={`${pin.number}-${i}`} cx={sx(pin.x)} cy={sy(pin.y)} r="1.4" fill="#fbbf24" />
                          ))}
                          {preview.pinOneMm && (
                            <circle cx={sx(preview.pinOneMm.x)} cy={sy(preview.pinOneMm.y)} r="3.2" fill="none" stroke="#f472b6" strokeWidth="1.6" />
                          )}
                        </svg>
                        <div className="space-y-1">
                          <label className="flex items-center gap-1">Rotation
                            <select aria-label="Preview rotation" value={previewRotation} onChange={(e) => setPreviewRotation(Number(e.target.value))} className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5">
                              {[0, 90, 180, 270].map((deg) => <option key={deg} value={deg}>{deg}°</option>)}
                            </select>
                          </label>
                          <label className="flex items-center gap-1">
                            <input type="checkbox" checked={previewMirrored} onChange={(e) => setPreviewMirrored(e.target.checked)} />
                            Bottom-side mirror
                          </label>
                          <div>Pin-1 {preview.pinOneMm ? `@ ${preview.pinOneMm.x.toFixed(2)},${preview.pinOneMm.y.toFixed(2)} mm` : 'unmarked'} · {preview.pinsMm.length} terminals</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Package override ${group.packageName}`}>
                        <select
                          aria-label="Override template"
                          value={draft.templateId ?? ''}
                          onChange={(e) => setDraft({ templateId: (e.target.value || undefined) as PackageTemplateId | undefined })}
                          className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5"
                        >
                          <option value="">Template: auto</option>
                          {['cga-columns','lga-lands','bga-balls','ceramic-flatpack','ceramic-qfp','qfp','flatpack','ceramic-dip','perimeter-leads','chip-terminations','generic'].map((id) => (
                            <option key={id} value={id}>{id}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Override material"
                          value={draft.material ?? ''}
                          onChange={(e) => setDraft({ material: (e.target.value || undefined) as PackageAssemblyOverride['material'] })}
                          className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5"
                        >
                          <option value="">Material: auto</option>
                          {['ceramic','plastic','metal-lid','unknown'].map((id) => <option key={id} value={id}>{id}</option>)}
                        </select>
                        <label>Height mm
                          <input
                            aria-label="Override height mm" type="number" min="0.1" step="0.1"
                            value={draft.bodyZmm ?? ''}
                            onChange={(e) => setDraft({ bodyZmm: e.target.value ? Number(e.target.value) : undefined })}
                            className="ml-1 w-16 rounded border border-slate-700 bg-slate-900 px-1 py-0.5"
                          />
                        </label>
                        <label>Chamfer mm
                          <input
                            aria-label="Override chamfer mm" type="number" min="0" max="2" step="0.05"
                            value={draft.chamferMm ?? ''}
                            onChange={(e) => setDraft({ chamferMm: e.target.value ? Number(e.target.value) : undefined })}
                            className="ml-1 w-16 rounded border border-slate-700 bg-slate-900 px-1 py-0.5"
                          />
                        </label>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox" checked={draft.pinOneMarking ?? true}
                            onChange={(e) => setDraft({ pinOneMarking: e.target.checked })}
                          /> Pin-1 marking
                        </label>
                        <button
                          type="button" className="rounded border border-cyan-700 px-1.5 py-0.5 text-cyan-200"
                          onClick={() => {
                            const next = withPackageOverride(packageOverrides, group.spec, draft);
                            setPackageOverrides(next);
                            savePackageOverrides(next);
                          }}
                        >Save override</button>
                        {override && (
                          <button
                            type="button" className="rounded border border-slate-700 px-1.5 py-0.5"
                            onClick={() => {
                              const next = withPackageOverride(packageOverrides, group.spec, null);
                              setPackageOverrides(next);
                              savePackageOverrides(next);
                              setOverrideDrafts((prev) => { const copy = { ...prev }; delete copy[group.key]; return copy; });
                            }}
                          >Clear override</button>
                        )}
                      </div>
                    </div>
                  );
                })()}
                <div>Refs: {group.refDes.join(', ')}</div>
                {group.details.map((detail) => <div key={detail}>{detail}</div>)}
                {group.partNumbers.length > 0 && <div>Part numbers: {group.partNumbers.join(', ')}</div>}
                <div>MIL/JEDEC verifier: {group.verification.standard} · confidence {group.verification.confidence.toFixed(2)}{group.verification.confidenceLabel ? ` (${group.verification.confidenceLabel})` : ''} · dimensions {group.verification.dimensionSource}{group.verification.maxSeverity ? ` · max severity ${group.verification.maxSeverity} (${group.verification.severityScore ?? 0})` : ''}</div>
                {group.verification.recommendedActionText && <div>Recommended action: {group.verification.recommendedActionText}</div>}
                {(group.verification.decoders ?? []).map((d) => <div key={`${d.kind}-${d.designation}`}>Decoder: {d.designation} · {d.standard} · {d.provenance}{d.knownOutline ? '' : ' · outline not known'}</div>)}
                {group.verification.evidence.map((evidence) => <div key={evidence}>Evidence: {evidence}</div>)}
                {group.verification.conflicts.map((c) => <div key={c.code} className={c.waived ? 'text-slate-500 line-through' : c.severity === 'error' ? 'text-rose-300' : c.severity === 'warning' ? 'text-amber-300' : 'text-cyan-300'}>Conflict [{c.severity}{c.severityScore != null ? ` ${c.severityScore}` : ''}]: {c.message}{c.recommendedAction ? ` → ${c.recommendedAction}` : ''}{c.waived ? ' (waived)' : ''}</div>)}
                {group.verification.conflicts.length > 0 && (
                  <div className="flex gap-1.5 pt-1">
                    {group.waiver
                      ? <button type="button" className="rounded border border-slate-700 px-1.5 py-0.5" onClick={() => onClearVerifierWaiver?.(group.key)}>Clear waiver</button>
                      : <button type="button" className="rounded border border-amber-700/60 px-1.5 py-0.5 text-amber-200" onClick={() => onAcknowledgeVerifierGroup?.(group.key, group.packageName)}>Acknowledge conflicts</button>}
                  </div>
                )}
              </div>
            </details>
          ))}
          {visibleDiagnosticGroups.length > 80 && (
            <div className="text-[10px] text-slate-500">
              Showing 80 of {visibleDiagnosticGroups.length} package specs; Copy includes all.
            </div>
          )}
          {visibleDiagnosticGroups.length === 0 && diagnostics.groups.length > 0 && (
            <div className="text-[11px] text-slate-500">No package groups with active verifier conflicts.</div>
          )}
          {diagnostics.groups.length === 0 && (
            <div className="text-[11px] text-slate-500">Load a board to see package resolution.</div>
          )}
        </div>
        </div>
      </details>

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
