import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { objLoader } from '@boardui/models';
import { registerModelLoader, type BoardViewerElement } from '@boardui/viewer';
import {
  acquireSharedFastStepLoader,
  type FastStepLoader,
  type StepLoadProgressEvent,
} from '../plugins/models/fastStepLoader';
import type { ComponentModelOutcome } from '../plugins/models/modelDiagnostics';
import {
  findComponentsAffectedByMappingChange,
  findComponentsMatchingMapping,
  importVaultFiles,
  loadVaultSnapshot,
  replaceVaultMappings,
  vaultTransformToModelTransform,
  type VaultMapping,
  type VaultSnapshot,
} from '../plugins/models/modelVault';
import type { PackageSpec } from '../plugins/models/packageSpec';
import { registerProceduralModelLoader } from '../plugins/models/proceduralPackages';
import {
  loadStepDetailPreset,
  saveStepDetailPreset,
  type StepDetailPreset,
} from '../plugins/models/stepMesh';
import type { PluginTabId } from '../core/pluginTypes';
import { useViewerStore } from '../state/viewerStore';

export interface SwapStatusState {
  title: string;
  detail: string;
  ok: boolean | null;
}

export interface VaultExportConfirmState {
  snapshot: VaultSnapshot;
  warning: string;
}

export interface UseModelVaultOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  packageSpecByIdRef: RefObject<Map<string, PackageSpec>>;
  modelOutcomesRef: RefObject<Map<string, ComponentModelOutcome>>;
  modelSourcePrefsRef: RefObject<Record<string, string>>;
  setModelSourcePrefs: Dispatch<SetStateAction<Record<string, string>>>;
  bumpModelDiagnosticsVersion: () => void;
  activeTab: PluginTabId;
  contextMenuOpen: boolean;
  showToast: (msg: string) => void;
}

/**
 * Manages the Local STEP Model Vault snapshot, OpenCascade/OBJ/procedural loader
 * registration, live component model swaps, debounced transform persistence, and
 * STEP tessellation detail preset switching.
 */
export function useModelVault({
  viewerRef,
  packageSpecByIdRef,
  modelOutcomesRef,
  modelSourcePrefsRef,
  setModelSourcePrefs,
  bumpModelDiagnosticsVersion,
  activeTab,
  contextMenuOpen,
  showToast,
}: UseModelVaultOptions) {
  const swapPollRef = useRef<number | null>(null);
  const swapTimeoutRef = useRef<number | null>(null);
  const swapActiveRef = useRef<{ match: string; startedAt: number; modelKeyPrefix?: string } | null>(null);
  const [swapStatus, setSwapStatus] = useState<SwapStatusState | null>(null);
  const [vaultExportConfirm, setVaultExportConfirm] = useState<VaultExportConfirmState | null>(null);

  const stepLoaderRef = useRef<FastStepLoader | null>(null);
  const [stepDetailPreset, setStepDetailPreset] = useState<StepDetailPreset>(() => loadStepDetailPreset());
  const stepDetailPresetRef = useRef<StepDetailPreset>(stepDetailPreset);
  stepDetailPresetRef.current = stepDetailPreset;

  const pendingTransformSavesRef = useRef<Map<string, VaultMapping>>(new Map());
  const transformSaveTimerRef = useRef<number | null>(null);

  const [vaultSnapshot, setVaultSnapshot] = useState<VaultSnapshot>({
    models: [],
    mappings: [],
    storageAvailable: false,
    status: 'Vault loading…',
  });
  const vaultSnapshotRef = useRef<VaultSnapshot>(vaultSnapshot);
  vaultSnapshotRef.current = vaultSnapshot;

  const clearSwapTimers = useCallback(() => {
    if (swapPollRef.current !== null) {
      window.clearInterval(swapPollRef.current);
      swapPollRef.current = null;
    }
    if (swapTimeoutRef.current !== null) {
      window.clearTimeout(swapTimeoutRef.current);
      swapTimeoutRef.current = null;
    }
  }, []);

  const resetVaultSwapOnBoardChange = useCallback(() => {
    clearSwapTimers();
    swapActiveRef.current = null;
    setSwapStatus(null);
  }, [clearSwapTimers]);

  const flushPendingTransformSaves = useCallback(async () => {
    if (transformSaveTimerRef.current !== null) {
      window.clearTimeout(transformSaveTimerRef.current);
      transformSaveTimerRef.current = null;
    }
    if (pendingTransformSavesRef.current.size === 0) return;
    const batch = [...pendingTransformSavesRef.current.values()];
    pendingTransformSavesRef.current.clear();
    try {
      await replaceVaultMappings(batch);
    } catch {
      // ignore background IDB write errors
    }
  }, []);

  const schedulePendingTransformSave = useCallback(
    (mapping: VaultMapping) => {
      pendingTransformSavesRef.current.set(mapping.id, mapping);
      if (transformSaveTimerRef.current !== null) window.clearTimeout(transformSaveTimerRef.current);
      transformSaveTimerRef.current = window.setTimeout(() => {
        void flushPendingTransformSaves();
      }, 250);
    },
    [flushPendingTransformSaves],
  );

  // Load persisted vault snapshot from IndexedDB once on mount.
  useEffect(() => {
    void loadVaultSnapshot().then((snap) => {
      vaultSnapshotRef.current = snap;
      setVaultSnapshot(snap);
      const viewer = viewerRef.current;
      const store = useViewerStore.getState();
      if (
        viewer?.loaded &&
        snap.mappings.length > 0 &&
        snap.models.length > 0 &&
        store.bomRows.length > 0
      ) {
        const ids = new Set<string>();
        for (const mapping of snap.mappings) {
          if (mapping.enabled === false) continue;
          for (const id of findComponentsMatchingMapping(
            store.bomRows,
            mapping,
            packageSpecByIdRef.current,
            store.boardSha256,
          )) {
            ids.add(id);
          }
        }
        if (ids.size > 0) {
          void viewer.refreshComponentModels([...ids]);
        }
      }
    });
  }, [packageSpecByIdRef, viewerRef]);

  // Register optimized STEP/OBJ + procedural 3D loaders once on mount & dispose on unmount.
  useEffect(() => {
    const sharedStep = acquireSharedFastStepLoader({ preset: stepDetailPresetRef.current });
    const step = sharedStep.loader;
    stepLoaderRef.current = step;
    registerModelLoader('step', step);
    registerModelLoader('obj', objLoader());
    registerProceduralModelLoader();
    const unsubscribeProgress = step.subscribeProgress((ev: StepLoadProgressEvent) => {
      const active = swapActiveRef.current;
      if (!active) return;
      if (active.modelKeyPrefix && !ev.key.startsWith(active.modelKeyPrefix)) return;
      const elapsed = ((Date.now() - active.startedAt) / 1000).toFixed(1);
      if (ev.stage === 'init-wasm') {
        setSwapStatus({
          title: `Loading STEP: ${active.match}`,
          detail: `Initializing OpenCascade WASM… (${elapsed}s)`,
          ok: null,
        });
      } else if (ev.stage === 'tessellating') {
        setSwapStatus({
          title: `Loading STEP: ${active.match}`,
          detail: `Tessellating STEP (${ev.preset})… (${elapsed}s)`,
          ok: null,
        });
      } else if (ev.stage === 'cache-hit') {
        setSwapStatus({
          title: `Loading STEP: ${active.match}`,
          detail: `Loaded cached mesh instantly (${ev.preset})`,
          ok: null,
        });
      }
    });
    const onBeforeUnload = () => {
      void flushPendingTransformSaves();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      unsubscribeProgress();
      void flushPendingTransformSaves();
      sharedStep.release();
      stepLoaderRef.current = null;
      if (transformSaveTimerRef.current !== null) window.clearTimeout(transformSaveTimerRef.current);
      clearSwapTimers();
    };
  }, [clearSwapTimers, flushPendingTransformSaves]);

  // Prewarm OpenCascade WASM when opening the Models tab or component context menu.
  useEffect(() => {
    if (activeTab === 'models' || contextMenuOpen) {
      stepLoaderRef.current?.prewarm();
    }
  }, [activeTab, contextMenuOpen]);

  const handleImportVaultFiles = useCallback(
    async (files: File[]) => {
      if (files.some((f) => /\.(step|stp)$/i.test(f.name))) {
        stepLoaderRef.current?.prewarm();
      }
      const result = await importVaultFiles(files);
      vaultSnapshotRef.current = result.snapshot;
      setVaultSnapshot(result.snapshot);
      const rejected = result.results.filter((r) => r.status === 'error' || r.status === 'skipped');
      showToast(
        `Vault import: ${result.added} added, ${result.deduped} duplicate(s) deduped${
          rejected.length
            ? `; rejected ${rejected.map((r) => `${r.name} (${r.errors[0]?.message ?? 'invalid'})`).join(', ')}`
            : ''
        }.`,
      );
    },
    [showToast],
  );

  const refreshVaultComponents = useCallback(
    async (ids: string[], label: string, modelId?: string) => {
      const uniqueIds = [...new Set(ids)];
      clearSwapTimers();
      if (uniqueIds.length === 0) {
        swapActiveRef.current = null;
        setSwapStatus({
          title: `Mapping saved: ${label}`,
          detail: 'No matching components found on the currently loaded board.',
          ok: true,
        });
        swapTimeoutRef.current = window.setTimeout(() => {
          swapTimeoutRef.current = null;
          setSwapStatus(null);
        }, 3500);
        return;
      }
      const viewer = viewerRef.current;
      if (!viewer?.loaded) {
        swapActiveRef.current = null;
        setSwapStatus(null);
        return;
      }
      for (const id of uniqueIds) modelOutcomesRef.current.delete(id);
      const startedAt = Date.now();
      swapActiveRef.current = {
        match: label,
        startedAt,
        modelKeyPrefix: modelId ? `vault:${modelId}:` : undefined,
      };
      setSwapStatus({
        title: `Swapping model: ${label}`,
        detail: `Updating ${uniqueIds.length} component(s) in place…`,
        ok: null,
      });
      try {
        const res = await viewer.refreshComponentModels(uniqueIds);
        if (swapActiveRef.current?.startedAt !== startedAt) return;
        swapActiveRef.current = null;
        const elapsedSec = (res.ms / 1000).toFixed(2);
        if (res.failed > 0 && res.loaded === 0) {
          setSwapStatus({
            title: `Model swap FAILED: ${label}`,
            detail: `${res.errors[0]?.message ?? 'Model load failed.'} (${elapsedSec}s)`,
            ok: false,
          });
        } else {
          setSwapStatus({
            title: `Model swapped: ${label}`,
            detail: `Updated ${res.loaded || res.cleared} of ${res.updated} component(s) in ${elapsedSec}s.`,
            ok: true,
          });
          swapTimeoutRef.current = window.setTimeout(() => {
            swapTimeoutRef.current = null;
            setSwapStatus(null);
          }, 3500);
        }
        bumpModelDiagnosticsVersion();
      } catch (err) {
        if (swapActiveRef.current?.startedAt !== startedAt) return;
        swapActiveRef.current = null;
        setSwapStatus({
          title: `Model swap FAILED: ${label}`,
          detail: err instanceof Error ? err.message : String(err),
          ok: false,
        });
      }
    },
    [bumpModelDiagnosticsVersion, clearSwapTimers, modelOutcomesRef, viewerRef],
  );

  const handleSaveVaultMapping = useCallback(
    async (mapping: VaultMapping) => {
      await flushPendingTransformSaves();
      const store = useViewerStore.getState();
      const rows = store.bomRows;
      const prevSnapshot = vaultSnapshotRef.current;
      const specs = packageSpecByIdRef.current;
      const comp0 = rows.find(
        (r) =>
          r.packageName === mapping.match ||
          r.partNumber === mapping.match ||
          r.refDes === mapping.match,
      );
      const matchKeys = new Set(
        [mapping.match, comp0?.packageName, comp0?.partNumber, comp0?.refDes].filter(Boolean),
      );
      const conflictingIds = prevSnapshot.mappings
        .filter((m) => m.id !== mapping.id && m.scope === mapping.scope && matchKeys.has(m.match) &&
          (mapping.scope !== 'component' || m.boardSha256 === mapping.boardSha256))
        .map((m) => m.id);
      if (comp0?.packageName && comp0.packageName in modelSourcePrefsRef.current) {
        try {
          localStorage.removeItem(`pcb3d-model-source:${comp0.packageName}`);
        } catch {
          /* ignore */
        }
        const nextPrefs = { ...modelSourcePrefsRef.current };
        delete nextPrefs[comp0.packageName];
        modelSourcePrefsRef.current = nextPrefs;
        setModelSourcePrefs(nextPrefs);
      }
      const nextSnapshot = await replaceVaultMappings([mapping], conflictingIds);
      vaultSnapshotRef.current = nextSnapshot;
      setVaultSnapshot(nextSnapshot);
      const affectedSet = new Set<string>([
        ...findComponentsAffectedByMappingChange(
          rows,
          prevSnapshot.mappings,
          nextSnapshot.mappings,
          specs,
          store.boardSha256,
        ),
        ...findComponentsMatchingMapping(rows, mapping, specs, store.boardSha256),
      ]);
      showToast(`Saved vault mapping ${mapping.scope}: ${mapping.match}.`);
      await refreshVaultComponents([...affectedSet], mapping.match, mapping.modelId);
    },
    [
      flushPendingTransformSaves,
      modelSourcePrefsRef,
      packageSpecByIdRef,
      refreshVaultComponents,
      setModelSourcePrefs,
      showToast,
    ],
  );

  const handleAdjustVaultMappingTransform = useCallback(
    (mapping: VaultMapping) => {
      const store = useViewerStore.getState();
      const prev = vaultSnapshotRef.current;
      const nextMappings = prev.mappings.some((m) => m.id === mapping.id)
        ? prev.mappings.map((m) => (m.id === mapping.id ? mapping : m))
        : [...prev.mappings, mapping];
      const optimistic: VaultSnapshot = { ...prev, mappings: nextMappings };
      vaultSnapshotRef.current = optimistic;
      setVaultSnapshot(optimistic);

      const affectedIds = findComponentsMatchingMapping(
        store.bomRows,
        mapping,
        packageSpecByIdRef.current,
        store.boardSha256,
      );
      const viewer = viewerRef.current;
      if (viewer?.loaded && affectedIds.length > 0) {
        const applied = viewer.updateComponentModelTransform(
          affectedIds,
          vaultTransformToModelTransform(mapping.transform),
        );
        if (applied) {
          schedulePendingTransformSave(mapping);
          return;
        }
      }
      // Fallback when model is not mounted yet (e.g. still loading or placeholder).
      void replaceVaultMappings([mapping]).then((snap) => {
        vaultSnapshotRef.current = snap;
        setVaultSnapshot(snap);
        void refreshVaultComponents(affectedIds, mapping.match, mapping.modelId);
      });
    },
    [packageSpecByIdRef, refreshVaultComponents, schedulePendingTransformSave, viewerRef],
  );

  const handleChangeStepDetailPreset = useCallback(
    (preset: StepDetailPreset) => {
      saveStepDetailPreset(preset);
      stepDetailPresetRef.current = preset;
      setStepDetailPreset(preset);
      stepLoaderRef.current?.setPreset(preset);
      showToast(`STEP tessellation detail set to ${preset}.`);
      const viewer = viewerRef.current;
      if (!viewer?.loaded) return;
      const snap = vaultSnapshotRef.current;
      const store = useViewerStore.getState();
      const specs = packageSpecByIdRef.current;
      const stepModelIds = new Set(snap.models.filter((m) => m.format === 'step').map((m) => m.id));
      const affected = new Set<string>();
      for (const mapping of snap.mappings) {
        if (mapping.enabled === false || !stepModelIds.has(mapping.modelId)) continue;
        for (const id of findComponentsMatchingMapping(
          store.bomRows,
          mapping,
          specs,
          store.boardSha256,
        )) {
          affected.add(id);
        }
      }
      for (const [id, outcome] of modelOutcomesRef.current) {
        if (outcome.kind === 'local' || outcome.kind.startsWith('kicad-')) {
          affected.add(id);
        }
      }
      if (affected.size > 0) {
        void refreshVaultComponents([...affected], `STEP (${preset})`);
      }
    },
    [modelOutcomesRef, packageSpecByIdRef, refreshVaultComponents, showToast, viewerRef],
  );

  const vaultAction = useCallback(
    async (action: Promise<VaultSnapshot>, message: string) => {
      try {
        await flushPendingTransformSaves();
        const prevMappings = vaultSnapshotRef.current.mappings;
        const nextSnap = await action;
        vaultSnapshotRef.current = nextSnap;
        setVaultSnapshot(nextSnap);
        showToast(message);
        const store = useViewerStore.getState();
        const viewer = viewerRef.current;
        if (viewer?.loaded && store.bomRows.length > 0) {
          const affected = findComponentsAffectedByMappingChange(
            store.bomRows,
            prevMappings,
            nextSnap.mappings,
            packageSpecByIdRef.current,
            store.boardSha256,
          );
          if (affected.length > 0) {
            void viewer.refreshComponentModels(affected);
          }
        }
      } catch (err) {
        showToast(`Vault action failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [flushPendingTransformSaves, packageSpecByIdRef, showToast, viewerRef],
  );

  return {
    vaultSnapshot,
    vaultSnapshotRef,
    setVaultSnapshot,
    swapStatus,
    setSwapStatus,
    vaultExportConfirm,
    setVaultExportConfirm,
    stepLoaderRef,
    stepDetailPreset,
    stepDetailPresetRef,
    clearSwapTimers,
    resetVaultSwapOnBoardChange,
    flushPendingTransformSaves,
    handleImportVaultFiles,
    refreshVaultComponents,
    handleSaveVaultMapping,
    handleAdjustVaultMappingTransform,
    handleChangeStepDetailPreset,
    vaultAction,
  };
}
