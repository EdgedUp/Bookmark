import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { kicadSource } from '@boardui/models';
import type { BoardViewerElement, ModelSource } from '@boardui/viewer';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { BomRow } from '../core/pluginTypes';
import type { GeometryIndex } from '../core/geometryIndex';
import {
  loadStoredFootprintSignatures,
  resolvePackageSpecsTwoPass,
  saveStoredFootprintSignatures,
  type FootprintSignature,
} from '../plugins/models/footprintSignature';
import { createKicadAliasSource } from '../plugins/models/kicadAliasSource';
import {
  buildPackageDiagnostics,
  wrapModelSource,
  type ComponentModelOutcome,
  type PackageVerifierWaiver,
} from '../plugins/models/modelDiagnostics';
import type { VaultSnapshot } from '../plugins/models/modelVault';
import {
  packageSpecKey,
  summarizePackageSpec,
  type PackageResolveInput,
  type PackageSpec,
} from '../plugins/models/packageSpec';
import type { PolarityOverridesMap } from '../plugins/models/polarityOverrides';
import {
  createProceduralModelSource,
  resolveModelQuality,
  type ModelQualityPreset,
  type ProceduralMetaHint,
  type ResolvedModelQuality,
} from '../plugins/models/proceduralPackages';
import { createVaultModelSource, vaultTeachingConfirmedIndexes } from '../plugins/models/modelVault';
import type { StepDetailPreset } from '../plugins/models/stepMesh';
import {
  PACKAGE_OVERRIDES_CHANGED_EVENT, applyPackageOverrideToSpec,
  loadPackageOverrides, overrideForSpec,
} from '../plugins/models/packageOverrides';

export interface UseModelPipelineOptions {
  viewerRef: RefObject<BoardViewerElement | null>;
  bomRows: BomRow[];
  geometryIndex: GeometryIndex | null;
  ipcGeometry: IpcBoardGeometry | null;
  boardSha256: string | null;
  localModelSourceInput: ModelSource | null;
  kicadOnlineEnabled: boolean;
  kicadProxyEnabled: boolean;
  proceduralModelsEnabled: boolean;
  qualityPreset: ModelQualityPreset;
  adaptiveQuality: ResolvedModelQuality | null;
  vaultSnapshot: VaultSnapshot;
  vaultSnapshotRef: RefObject<VaultSnapshot>;
  verifierWaivers: PackageVerifierWaiver[];
  modelOutcomesRef: RefObject<Map<string, ComponentModelOutcome>>;
  modelDiagnosticsVersion: number;
  recordModelOutcome: (outcome: ComponentModelOutcome) => void;
  polarityOverridesRef: RefObject<PolarityOverridesMap>;
  modelSourcePrefsRef: RefObject<Record<string, string>>;
  stepDetailPresetRef: RefObject<StepDetailPreset>;
  packageSpecByIdRef: RefObject<Map<string, PackageSpec>>;
  modelResolutionMsRef: RefObject<number | null>;
  /** GPU-recovery remount generation (fiducial/testpoint hide reapply). */
  viewerGeneration?: number;
  /** Bumped when the remounted viewer's GLB reload completes. */
  viewerReadyGeneration?: number;
}

/**
 * Resolves canonical JEDEC/IPC package specs, aggregates model-source diagnostics,
 * hides test-point placeholder boxes, and composes the prioritized runtime ModelSource
 * chain (Vault → Local → KiCad → Procedural).
 */
export function useModelPipeline({
  viewerRef,
  bomRows,
  geometryIndex,
  ipcGeometry,
  boardSha256,
  localModelSourceInput,
  kicadOnlineEnabled,
  kicadProxyEnabled,
  proceduralModelsEnabled,
  qualityPreset,
  adaptiveQuality,
  vaultSnapshot,
  vaultSnapshotRef,
  verifierWaivers,
  modelOutcomesRef,
  modelDiagnosticsVersion,
  recordModelOutcome,
  polarityOverridesRef,
  modelSourcePrefsRef,
  stepDetailPresetRef,
  packageSpecByIdRef,
  modelResolutionMsRef,
  viewerGeneration = 0,
  viewerReadyGeneration = 0,
}: UseModelPipelineOptions) {
  const learnedSignaturesRef = useRef<FootprintSignature[]>([]);

  // Only recompute package specs when enabled vault mapping keys change (not on transform nudges).
  const vaultConfirmationSignature = useMemo(() => {
    const keys = new Set<string>();
    for (const m of vaultSnapshot.mappings) {
      if (m.enabled !== false) keys.add(`${m.scope}:${m.match}`);
    }
    return [...keys].sort().join('|');
  }, [vaultSnapshot.mappings]);

  const [packageOverridesVersion, setPackageOverridesVersion] = useState(0);
  useEffect(() => {
    const onChange = () => setPackageOverridesVersion((v) => v + 1);
    window.addEventListener(PACKAGE_OVERRIDES_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(PACKAGE_OVERRIDES_CHANGED_EVENT, onChange);
  }, []);
  const packageSpecById = useMemo(() => {
    void vaultConfirmationSignature;
    void packageOverridesVersion;
    const resolveStarted = performance.now();
    const packagesByName = new Map(
      (ipcGeometry?.packages ?? []).map((definition) => [definition.name, definition]),
    );
    const placementsByRef = new Map(
      (ipcGeometry?.components ?? []).map((placement) => [placement.refDes, placement]),
    );
    const padsByRef = new Map<string, NonNullable<typeof ipcGeometry>['pads']>();
    for (const pad of ipcGeometry?.pads ?? []) {
      if (!pad.componentRef) continue;
      const pads = padsByRef.get(pad.componentRef) ?? [];
      pads.push(pad);
      padsByRef.set(pad.componentRef, pads);
    }
    const inputs: PackageResolveInput[] = bomRows.map((row) => {
      const placement = placementsByRef.get(row.refDes) ?? null;
      const box = geometryIndex?.getBox(row.id) ?? null;
      return {
        packageName: row.packageName,
        partName: row.partNumber,
        refDes: row.refDes,
        pinCount: row.pinCount,
        mount: row.mount,
        attributes: row.attributes,
        packageDefinition:
          packagesByName.get(row.packageName) ??
          (placement ? packagesByName.get(placement.packageRef) : undefined) ??
          null,
        componentHeightMm: placement?.heightMm,
        placement,
        pads: padsByRef.get(row.refDes) ?? [],
        placeholderMm: box
          ? {
              x: Math.abs(box.max[0] - box.min[0]) * 1000,
              y: Math.abs(box.max[2] - box.min[2]) * 1000,
              z: Math.abs(box.max[1] - box.min[1]) * 1000,
              rotationDeg: placement?.rotationDeg,
            }
          : null,
      };
    });
    const activeMappings = vaultSnapshotRef.current.mappings;
    const vaultConfirmedIndexes = vaultTeachingConfirmedIndexes(
      bomRows, activeMappings, boardSha256,
    );
    const { specs: resolved, signatures } = resolvePackageSpecsTwoPass(inputs, {
      storedSignatures: loadStoredFootprintSignatures(),
      vaultConfirmedIndexes,
    });
    learnedSignaturesRef.current = signatures;
    const specs = new Map<string, PackageSpec>();
    const overrides = loadPackageOverrides();
    bomRows.forEach((row, index) => specs.set(row.id,
      applyPackageOverrideToSpec(resolved[index], overrideForSpec(overrides, resolved[index]))));
    modelResolutionMsRef.current = performance.now() - resolveStarted;
    return specs;
  }, [bomRows, boardSha256, geometryIndex, ipcGeometry, modelResolutionMsRef, packageOverridesVersion, vaultConfirmationSignature, vaultSnapshotRef]);

  packageSpecByIdRef.current = packageSpecById;

  useEffect(() => {
    if (learnedSignaturesRef.current.length) {
      saveStoredFootprintSignatures(learnedSignaturesRef.current);
    }
  }, [packageSpecById]);

  // Fiducials/test points: hide the converter's original component box so bare board shows.
  // Keyed on GPU-recovery generation + ready generation too: the hide
  // disposer dies with the old viewer on remount, and the ready bump
  // reapplies it once the reloaded GLB is actually loaded.
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer?.loaded || bomRows.length === 0) return;
    const ids = bomRows
      .filter((r) => packageSpecById.get(r.id)?.family === 'testpoint')
      .map((r) => r.id);
    if (ids.length === 0) return;
    const restore = viewer.hide({ ids });
    return restore;
  }, [bomRows, packageSpecById, boardSha256, viewerRef, viewerGeneration, viewerReadyGeneration]);

  const modelDiagnostics = useMemo(() => {
    void modelDiagnosticsVersion;
    const currentOutcomes = new Map<string, ComponentModelOutcome>();
    for (const [componentId, outcome] of modelOutcomesRef.current) {
      if (outcome.kind === 'vault' && vaultSnapshot.mappings.length === 0) continue;
      if (outcome.kind === 'local' && !localModelSourceInput) continue;
      if (outcome.kind.startsWith('kicad-') && !kicadOnlineEnabled) continue;
      if (
        (outcome.kind === 'procedural' || outcome.kind === 'generic' || outcome.kind === 'no-model') &&
        !proceduralModelsEnabled
      )
        continue;
      currentOutcomes.set(componentId, outcome);
    }
    return buildPackageDiagnostics(bomRows, packageSpecById, currentOutcomes, {
      waivers: verifierWaivers,
    });
  }, [
    bomRows,
    kicadOnlineEnabled,
    localModelSourceInput,
    modelDiagnosticsVersion,
    modelOutcomesRef,
    packageSpecById,
    proceduralModelsEnabled,
    vaultSnapshot.mappings.length,
    verifierWaivers,
  ]);

  const uniqueSpecCount = useMemo(
    () => new Set([...packageSpecById.values()].map(packageSpecKey)).size,
    [packageSpecById],
  );
  const resolvedQuality =
    qualityPreset === 'auto' && adaptiveQuality
      ? adaptiveQuality
      : resolveModelQuality(qualityPreset, bomRows.length, uniqueSpecCount);

  const proceduralModelSource = useMemo<ModelSource | null>(() => {
    if (!proceduralModelsEnabled || bomRows.length === 0) return null;
    const metaById = new Map<string, ProceduralMetaHint>();
    for (const row of bomRows) {
      metaById.set(row.id, { pinCount: row.pinCount, spec: packageSpecById.get(row.id) });
    }
    return createProceduralModelSource(metaById, {
      quality: resolvedQuality,
      isPolarityFlipped: (component) => {
        const overrides = polarityOverridesRef.current;
        return Boolean(overrides[`cmp:${component.refDes}`] || overrides[`pkg:${component.package}`]);
      },
      onResolve: (component, spec) =>
        recordModelOutcome({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind:
            spec.family === 'testpoint'
              ? 'no-model'
              : spec.family === 'generic'
                ? 'generic'
                : 'procedural',
          detail:
            spec.family === 'testpoint'
              ? 'Test point — layout pad only, no model'
              : `Generated JEDEC/reference model: ${summarizePackageSpec(spec)}${
                  spec.leadForm === 'formed-flat'
                    ? '; installed formed leads terminate on IPC pads (unformed length not drawn)'
                    : ''
                }${spec.leadForm === 'column' ? '; hi-rel column attach/CCGA assumed' : ''}${
                  spec.polarityFlipped ? ' (polarity flipped)' : ''
                }`,
        }),
    });
  }, [bomRows, packageSpecById, polarityOverridesRef, proceduralModelsEnabled, recordModelOutcome, resolvedQuality]);

  const vaultModelSource = useMemo<ModelSource>(() => {
    return wrapModelSource(
      createVaultModelSource({
        snapshot: vaultSnapshotRef.current,
        getSnapshot: () => vaultSnapshotRef.current,
        specById: packageSpecById,
        boardSha256: boardSha256 ?? undefined,
      }),
      {
        kind: 'vault',
        detail: 'Local model vault mapping',
        onOutcome: recordModelOutcome,
      },
    );
  }, [boardSha256, packageSpecById, recordModelOutcome, vaultSnapshotRef]);

  const localModelSource = useMemo<ModelSource | null>(() => {
    if (!localModelSourceInput) return null;
    return wrapModelSource(localModelSourceInput, {
      kind: 'local',
      detail: 'Local model',
      onOutcome: recordModelOutcome,
    });
  }, [localModelSourceInput, recordModelOutcome]);

  const kicadModelSource = useMemo<ModelSource | null>(() => {
    if (!kicadOnlineEnabled) return null;
    return createKicadAliasSource({
      specById: packageSpecById,
      allowProxy: kicadProxyEnabled,
      exactSource: kicadSource(),
      onOutcome: recordModelOutcome,
    });
  }, [kicadOnlineEnabled, kicadProxyEnabled, packageSpecById, recordModelOutcome]);

  const effectiveModelSources = useMemo<ModelSource[]>(() => {
    const tagged: Array<[string, ModelSource | null]> = [
      ['vault', vaultModelSource],
      ['local', localModelSource],
      ['kicad', kicadModelSource],
      ['procedural', proceduralModelSource],
    ];
    return tagged
      .filter(([, src]) => src)
      .map(([kind, src]) => ({
        ...src!,
        resolve: async (component: never, board: never, signal: AbortSignal) => {
          const pref = modelSourcePrefsRef.current[(component as { package?: string }).package ?? ''];
          if (pref === 'original') return null;
          if (pref === 'procedural' && kind !== 'procedural') return null;
          if (pref === 'generic' && kind !== 'procedural') return null;
          if (pref === 'kicad' && kind !== 'kicad' && kind !== 'vault') return null;
          const ref = await src!.resolve(component, board, signal);
          if (ref && ref.format === 'step') {
            return { ...ref, key: `${ref.key}@${stepDetailPresetRef.current}` };
          }
          return ref;
        },
      })) as ModelSource[];
  }, [kicadModelSource, localModelSource, modelSourcePrefsRef, proceduralModelSource, stepDetailPresetRef, vaultModelSource]);

  return {
    packageSpecById,
    modelDiagnostics,
    uniqueSpecCount,
    resolvedQuality,
    effectiveModelSources,
  };
}
