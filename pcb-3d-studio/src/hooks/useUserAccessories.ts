/**
 * Cohesive App hook managing per-board user-added .stp/3D accessory models,
 * persistent boardStorage saving, optional BOM merging, Accessories Pack
 * export/import (.zip), and Reusable Board Snapshot export/re-open (.zip).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestConfirm } from '../utils/dialogService';
import type { BoardViewerElement } from '@boardui/viewer';
import type { BomRow } from '../core/pluginTypes';
import {
  loadPersistedConformanceReport,
  loadPersistedConnectivityGraph,
  savePersistedConformanceReport,
  savePersistedConnectivityGraph,
} from '../core/analysisIdbCache';
import { buildGeometryIndexFromGlb } from '../core/geometryIndex';
import { applyViewerCameraPose } from '../core/cameraNavigation';
import { useViewerStore } from '../state/viewerStore';
import { downloadBlobFile } from '../utils/exportPipeline';
import {
  importVaultFiles,
  loadVaultModelBytes,
} from '../plugins/models/modelVault';
import type { VaultModelMeta, VaultSnapshot } from '../plugins/models/modelVaultTypes';
import type {
  AccessoryFitReport,
  AccessoryLocalBoundsMm,
  AccessoryToAccessoryReport,
  BoxMm,
  FitComponent,
  HeightEnvelopeReport,
  TriangleMm,
} from '../plugins/models/accessoryFit';
import {
  createPendingAccessoryAnchor,
  loadEnclosureMaxZMm,
  loadUserAccessories,
  pendingAnchorForBoard,
  type PendingAccessoryAnchor,
  mergeBomWithAccessories,
  saveEnclosureMaxZMm,
  saveUserAccessories,
  type AccessorySide,
  type AnchorLookup,
  type UserAccessory,
} from '../plugins/models/userAccessories';
import type { BuiltBundleModel, SnapshotWorkspacePayload } from '../plugins/models/boardSnapshotBundle';
import type { ReworkMod } from '../plugins/rework/reworkData';
import type { PackageSpec } from '../plugins/models/packageSpec';
import { saveReworkMods } from '../plugins/rework/reworkData';

export interface WorkspaceSnapshotExportOptions {
  externalBom: boolean;
  annotations: boolean;
  reworkMods: boolean;
  measurements: boolean;
}

export const DEFAULT_WORKSPACE_EXPORT_OPTS: WorkspaceSnapshotExportOptions = {
  externalBom: false,
  annotations: false,
  reworkMods: false,
  measurements: false,
};

export interface UseUserAccessoriesOptions {
  viewerRef: React.RefObject<BoardViewerElement | null>;
  removedComponentIds?: ReadonlySet<string>;
  showToast: (msg: string) => void;
  /** App's vault snapshot is the single source of truth for vault models;
   *  this hook never keeps a second copy. Uploads/imports report the new
   *  snapshot back through onVaultSnapshotChange. */
  vaultModels: readonly VaultModelMeta[];
  onVaultSnapshotChange: (snap: VaultSnapshot) => void;
  reworkMods?: readonly ReworkMod[];
  /** Resolved package specs for exact component body-mesh fit. */
  packageSpecById?: ReadonlyMap<string, PackageSpec>;
  onRestoreReworkMods?: (mods: ReworkMod[]) => void;
}

export function useUserAccessories({
  viewerRef,
  removedComponentIds,
  showToast,
  vaultModels,
  onVaultSnapshotChange,
  reworkMods = [],
  onRestoreReworkMods,
  packageSpecById,
}: UseUserAccessoriesOptions) {
  const boardSha256 = useViewerStore((s) => s.boardSha256);
  const boardName = useViewerStore((s) => s.boardName);
  const boardThicknessMm = useViewerStore((s) => s.boardThicknessMm);
  const bomRows = useViewerStore((s) => s.bomRows);
  const geometryIndex = useViewerStore((s) => s.geometryIndex);
  const ipcGeometry = useViewerStore((s) => s.ipcGeometry);

  const [accessories, setAccessories] = useState<UserAccessory[]>([]);
  const [selectedAccessoryId, setSelectedAccessoryId] = useState<string | null>(null);
  const [isolatedAccessoryId, setIsolatedAccessoryId] = useState<string | null>(null);
  const [enclosureMaxZMm, setEnclosureMaxZMmState] = useState<number | null>(null);
  const [placementMode, setPlacementMode] = useState<{ active: boolean; side: AccessorySide } | null>(null);
  const [includeRawXmlInSnapshot, setIncludeRawXmlInSnapshot] = useState(false);
  const [workspaceExportOpts, setWorkspaceExportOpts] = useState<WorkspaceSnapshotExportOptions>(DEFAULT_WORKSPACE_EXPORT_OPTS);
  /** One-shot anchor intent from "Add Accessory anchored to J1…" (board-scoped). */
  const [pendingAnchor, setPendingAnchor] = useState<PendingAccessoryAnchor | null>(null);
  /** Model-local bounds (mm) reported by the overlay once geometry loads. */
  const [modelBoundsMm, setModelBoundsMm] = useState<ReadonlyMap<string, AccessoryLocalBoundsMm>>(new Map());
  /** Model-local mesh triangles (mm) for exact BVH fit clearance. */
  const [modelTrianglesMm, setModelTrianglesMm] = useState<ReadonlyMap<string, TriangleMm[]>>(new Map());
  const undoStackRef = useRef<UserAccessory[][]>([]);
  const dragStartRef = useRef<UserAccessory[] | null>(null);
  const accessoriesRef = useRef(accessories);
  accessoriesRef.current = accessories;
  const [undoDepth, setUndoDepth] = useState(0);
  const vaultModelsRef = useRef(vaultModels);
  vaultModelsRef.current = vaultModels;
  const reworkModsRef = useRef(reworkMods);
  reworkModsRef.current = reworkMods;

  // Load saved accessories & enclosure height limit for active board
  useEffect(() => {
    setSelectedAccessoryId(null);
    setIsolatedAccessoryId(null);
    setPlacementMode(null);
    setPendingAnchor(null);
    dragStartRef.current = null;
    undoStackRef.current = [];
    setUndoDepth(0);
    if (!boardSha256) {
      setAccessories([]);
      setEnclosureMaxZMmState(null);
      return;
    }
    setAccessories(loadUserAccessories(boardSha256));
    setEnclosureMaxZMmState(loadEnclosureMaxZMm(boardSha256));
  }, [boardSha256]);

  const setEnclosureMaxZMm = useCallback((val: number | null) => {
    const clean = val !== null && Number.isFinite(val) && val > 0 ? val : null;
    setEnclosureMaxZMmState(clean);
    if (boardSha256) saveEnclosureMaxZMm(boardSha256, clean);
  }, [boardSha256]);

  const setPendingAccessoryAnchor = useCallback((refDes: string, side: AccessorySide) => {
    setPendingAnchor(createPendingAccessoryAnchor(refDes, side, boardSha256 ?? ''));
  }, [boardSha256]);
  const clearPendingAccessoryAnchor = useCallback(() => setPendingAnchor(null), []);
  /** Board-checked pending anchor (null after a board swap even before the reset effect runs). */
  const activePendingAnchor = pendingAnchorForBoard(pendingAnchor, boardSha256);

  const handleChangeAccessories = useCallback((next: UserAccessory[], opts?: { recordUndo?: boolean }) => {
    if (opts?.recordUndo) {
      undoStackRef.current = [...undoStackRef.current.slice(-49), accessoriesRef.current];
      setUndoDepth(undoStackRef.current.length);
    }
    accessoriesRef.current = next;
    setAccessories(next);
    if (boardSha256) saveUserAccessories(boardSha256, next);
  }, [boardSha256]);

  /** Undo the last recorded accessory change (snap / array / delete / reset / seat / drag). */
  const handleUndoAccessories = useCallback(() => {
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    if (!prev) return;
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    setUndoDepth(undoStackRef.current.length);
    accessoriesRef.current = prev;
    setAccessories(prev);
    if (boardSha256) saveUserAccessories(boardSha256, prev);
    showToast('Undid last accessory change.');
  }, [boardSha256, showToast]);

  const handleModelBounds = useCallback((modelId: string, bounds: AccessoryLocalBoundsMm) => {
    setModelBoundsMm((prev) => {
      const cur = prev.get(modelId);
      if (cur && cur.min.every((v, i) => Math.abs(v - bounds.min[i]) < 1e-6)
        && cur.max.every((v, i) => Math.abs(v - bounds.max[i]) < 1e-6)) return prev;
      const next = new Map(prev);
      next.set(modelId, bounds);
      return next;
    });
  }, []);

  const handleModelMesh = useCallback((modelId: string, triangles: TriangleMm[]) => {
    setModelTrianglesMm((prev) => {
      if (prev.get(modelId)?.length === triangles.length) return prev;
      const next = new Map(prev);
      next.set(modelId, triangles);
      return next;
    });
  }, []);

  const handleUploadAccessoryModels = useCallback(async (files: FileList | File[]): Promise<VaultModelMeta[]> => {
    const fileArray = Array.from(files);
    const res = await importVaultFiles(fileArray);
    onVaultSnapshotChange(res.snapshot);
    const byId = new Map(res.snapshot.models.map((m) => [m.id, m]));
    const imported: VaultModelMeta[] = [];
    let firstErr: string | null = null;
    for (const r of res.results) {
      if (r.modelId) {
        const meta = byId.get(r.modelId);
        if (meta && !imported.some((m) => m.id === meta.id)) imported.push(meta);
      }
      if (!firstErr && r.errors.length > 0) firstErr = r.errors[0].message;
    }
    if (firstErr) {
      showToast(`Model import warning: ${firstErr}`);
    }
    return imported;
  }, [onVaultSnapshotChange, showToast]);

  const anchorLookup = useMemo<AnchorLookup>(() => ({
    getComponentBox: (compId: string) => geometryIndex?.getBox(compId) ?? null,
    findComponent: (refDes: string) => {
      const target = refDes.trim().toLowerCase();
      if (!target) return null;
      const row = bomRows.find((r) => r.refDes.trim().toLowerCase() === target);
      if (!row) return null;
      const ipcComp = ipcGeometry?.components.find(
        (c) => c.refDes.trim().toLowerCase() === target,
      );
      return {
        id: row.id,
        refDes: row.refDes,
        side: row.side,
        rotationDeg: ipcComp?.rotationDeg ?? 0,
      };
    },
    removedComponentIds,
    boardThicknessMm,
  }), [bomRows, boardThicknessMm, geometryIndex, ipcGeometry, removedComponentIds]);

  type FitModule = typeof import('../plugins/models/accessoryFit');
  const [fitMod, setFitMod] = useState<FitModule | null>(null);
  type MeshModule = typeof import('../plugins/models/componentMesh');
  const [meshMod, setMeshMod] = useState<MeshModule | null>(null);
  useEffect(() => {
    if (fitMod || (accessories.length === 0 && enclosureMaxZMm === null)) return;
    let active = true;
    void import('../plugins/models/accessoryFit').then((mod) => {
      if (active) setFitMod(mod);
    });
    void import('../plugins/models/componentMesh').then((mod) => {
      if (active) setMeshMod(mod);
    });
    return () => { active = false; };
  }, [accessories.length, enclosureMaxZMm, fitMod]);

  /** Component boxes + R-tree built once per board geometry, shared by
   *  every accessory fit evaluation (nudges must not rebuild it). */
  const fitComponents = useMemo(() => {
    if (!fitMod) return { components: [] as FitComponent[], index: null };
    const components: FitComponent[] = [];
    const placementByRef = new Map(
      (ipcGeometry?.components ?? []).map((c) => [c.refDes, c]));
    for (const row of bomRows) {
      const box = geometryIndex?.getBox(row.id);
      if (!box) continue;
      const boxMm = fitMod.geometryBoxToBoardMm(box);
      const spec = packageSpecById?.get(row.id);
      const placement = placementByRef.get(row.refDes);
      // Exact body mesh (assembly solids anchored to measured box);
      // falls back to AABB-only when no spec/mesh module yet.
      const trianglesMm = spec && meshMod
        ? meshMod.componentMeshTriangles(spec, boxMm, {
            rotationDeg: placement?.rotationDeg ?? 0,
            side: placement?.side ?? row.side,
          })
        : [];
      components.push({
        id: row.id, refDes: row.refDes, box: boxMm,
        ...(trianglesMm.length ? {
          trianglesMm,
          meshKey: `${row.id}:${spec!.family}:${spec!.code}:${placement?.rotationDeg ?? 0}:${placement?.side ?? row.side}`,
        } : {}),
      });
    }
    return { components, index: fitMod.buildFitComponentIndex(components) };
  }, [bomRows, fitMod, geometryIndex, ipcGeometry, meshMod, packageSpecById]);

  /** Fit/clearance per accessory (estimated AABB; see accessoryFit caveat). */
  const fitByAccessoryId = useMemo<ReadonlyMap<string, AccessoryFitReport>>(() => {
    const out = new Map<string, AccessoryFitReport>();
    if (!fitMod || accessories.length === 0 || !fitComponents.index) return out;
    const outlines = ipcGeometry
      ? (ipcGeometry.profileOutlines?.length ? ipcGeometry.profileOutlines : [ipcGeometry.profileOutline])
      : [];
    for (const acc of accessories) {
      out.set(acc.id, fitMod.evaluateAccessoryFit({
        accessory: acc,
        lookup: anchorLookup,
        localBounds: modelBoundsMm.get(acc.modelId) ?? null,
        localTriangles: modelTrianglesMm.get(acc.modelId) ?? null,
        components: fitComponents.components,
        componentIndex: fitComponents.index,
        outlines,
        cutouts: ipcGeometry?.profileCutouts ?? [],
      }));
    }
    return out;
  }, [accessories, anchorLookup, fitComponents, fitMod, ipcGeometry, modelBoundsMm, modelTrianglesMm]);

  const accessoryPairFit = useMemo<AccessoryToAccessoryReport>(
    () => (fitMod
      ? fitMod.evaluateAccessoryToAccessoryFit({ accessories, lookup: anchorLookup, modelBoundsMm })
      : { pairs: [], collisionCount: 0, collidingIds: new Set(), skippedHiddenCount: 0, truncated: false, caveat: '' }),
    [accessories, anchorLookup, fitMod, modelBoundsMm],
  );

  const heightEnvelope = useMemo<HeightEnvelopeReport>(
    () => (fitMod
      ? fitMod.evaluateHeightEnvelope({
        accessories,
        lookup: anchorLookup,
        modelBoundsMm,
        components: fitComponents.components,
        maxHeightMm: enclosureMaxZMm,
      })
      : { maxHeightMm: enclosureMaxZMm, topMaxMm: 0, bottomMaxMm: 0, totalStackMm: boardThicknessMm ?? 1.6, exceedingItems: [], tallestTop: null, tallestBottom: null, estimated: false }),
    [accessories, anchorLookup, boardThicknessMm, enclosureMaxZMm, fitComponents.components, fitMod, modelBoundsMm],
  );

  /** Depth-occluder AABBs for the overlay: board slab + component boxes. */
  const occluderBoxes = useMemo<readonly BoxMm[]>(() => {
    const boxes: BoxMm[] = fitComponents.components.map((c) => c.box);
    const outline = ipcGeometry?.profileOutline;
    if (outline?.length) {
      const xs = outline.map((pt) => pt.x);
      const ys = outline.map((pt) => pt.y);
      const half = Math.max(0.1, (boardThicknessMm ?? 1.6) / 2);
      const min: [number, number, number] = [Math.min(...xs), Math.min(...ys), -half];
      const max: [number, number, number] = [Math.max(...xs), Math.max(...ys), half];
      boxes.unshift({ min, max, center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, 0] });
    }
    return boxes;
  }, [boardThicknessMm, fitComponents.components, ipcGeometry]);

  const collidingAccessoryIds = useMemo<ReadonlySet<string>>(() => {
    const out = new Set<string>(accessoryPairFit.collidingIds);
    for (const [id, fit] of fitByAccessoryId) {
      if (fit.collisionCount > 0 || fit.overhangsBoard) out.add(id);
    }
    for (const item of heightEnvelope.exceedingItems) {
      if (item.kind === 'accessory') out.add(item.id);
    }
    return out;
  }, [accessoryPairFit.collidingIds, fitByAccessoryId, heightEnvelope.exceedingItems]);

  const focusAccessory = useCallback((id: string) => {
    const acc = accessoriesRef.current.find((a) => a.id === id);
    const viewer = viewerRef.current;
    if (!acc || !viewer?.loaded) return;
    setSelectedAccessoryId(id);
    void import('../plugins/models/accessoryFit').then((mod) => {
      const pose = mod.cameraPoseForAccessory(acc, anchorLookup, modelBoundsMm.get(acc.modelId) ?? null);
      applyViewerCameraPose(viewer, pose, true);
    });
  }, [anchorLookup, modelBoundsMm, viewerRef]);

  const startPlacement = useCallback((side: AccessorySide) => {
    if (!selectedAccessoryId) {
      showToast('Select an accessory first before placing it on the board.');
      return;
    }
    setPlacementMode({ active: true, side });
    showToast(`Click board ${side} plane to place accessory (Esc to cancel).`);
  }, [selectedAccessoryId, showToast]);

  const cancelPlacement = useCallback(() => {
    setPlacementMode(null);
  }, []);

  const handlePlaceAtBoardXy = useCallback((xMm: number, yMm: number) => {
    const curId = selectedAccessoryId;
    const mode = placementMode;
    setPlacementMode(null);
    if (!curId || !mode) return;
    const next = accessoriesRef.current.map((a) => {
      if (a.id !== curId || a.locked) return a;
      if (a.anchor.kind === 'board') {
        return {
          ...a,
          side: mode.side,
          anchor: { ...a.anchor, xMm, yMm },
          updatedAt: Date.now(),
        };
      }
      const comp = anchorLookup.findComponent(a.anchor.refDes);
      const box = comp ? anchorLookup.getComponentBox(comp.id) : null;
      if (!comp || !box) {
        return {
          ...a,
          side: mode.side,
          anchor: { kind: 'board' as const, xMm, yMm, zOffsetMm: 0, rotationDeg: a.anchor.rotationDeg },
          updatedAt: Date.now(),
        };
      }
      return {
        ...a,
        side: mode.side,
        anchor: { kind: 'board' as const, xMm, yMm, zOffsetMm: a.anchor.dzMm, rotationDeg: a.anchor.rotationDeg },
        updatedAt: Date.now(),
      };
    });
    handleChangeAccessories(next, { recordUndo: true });
    showToast(`Placed accessory at (${xMm.toFixed(2)}, ${yMm.toFixed(2)}) mm on ${mode.side} (undo available).`);
  }, [anchorLookup, handleChangeAccessories, placementMode, selectedAccessoryId, showToast]);

  const handleDragAccessory = useCallback((id: string, delta: { dxMm: number; dyMm: number; dzMm: number }) => {
    if (!dragStartRef.current) {
      dragStartRef.current = accessoriesRef.current;
    }
    const next = accessoriesRef.current.map((a) => {
      if (a.id !== id || a.locked) return a;
      if (a.anchor.kind === 'component') {
        return {
          ...a,
          anchor: {
            ...a.anchor,
            dxMm: Number((a.anchor.dxMm + delta.dxMm).toFixed(3)),
            dyMm: Number((a.anchor.dyMm + delta.dyMm).toFixed(3)),
            dzMm: Number((a.anchor.dzMm + delta.dzMm).toFixed(3)),
          },
          updatedAt: Date.now(),
        };
      }
      return {
        ...a,
        anchor: {
          ...a.anchor,
          xMm: Number((a.anchor.xMm + delta.dxMm).toFixed(3)),
          yMm: Number((a.anchor.yMm + delta.dyMm).toFixed(3)),
          zOffsetMm: Number((a.anchor.zOffsetMm + delta.dzMm).toFixed(3)),
        },
        updatedAt: Date.now(),
      };
    });
    accessoriesRef.current = next;
    setAccessories(next);
  }, []);

  const handleDragEnd = useCallback(() => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start) return;
    undoStackRef.current = [...undoStackRef.current.slice(-49), start];
    setUndoDepth(undoStackRef.current.length);
    if (boardSha256) saveUserAccessories(boardSha256, accessoriesRef.current);
  }, [boardSha256]);

  /** Derived BOM rows with opt-in accessories appended (raw store bomRows stays immutable). */
  const effectiveBomRows = useMemo<BomRow[]>(
    () => mergeBomWithAccessories(bomRows, accessories),
    [bomRows, accessories],
  );

  const collectReferencedModels = useCallback(async (items: readonly UserAccessory[]): Promise<BuiltBundleModel[]> => {
    const metaById = new Map(vaultModelsRef.current.map((m) => [m.id, m]));
    const seen = new Set<string>();
    const models: BuiltBundleModel[] = [];
    for (const acc of items) {
      if (seen.has(acc.modelId)) continue;
      seen.add(acc.modelId);
      const meta = metaById.get(acc.modelId);
      if (!meta) continue;
      const buf = await loadVaultModelBytes(acc.modelId);
      if (!buf) continue;
      models.push({ meta, bytes: new Uint8Array(buf) });
    }
    return models;
  }, []);

  const handleExportAccessoriesPack = useCallback(async () => {
    if (!boardSha256 || accessories.length === 0) return;
    try {
      const [{ buildAccessoriesPackZip, gateBundleExport }, models] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        collectReferencedModels(accessories),
      ]);
      const zip = buildAccessoriesPackZip({
        boardSha256,
        boardName,
        exportedAtIso: new Date().toISOString(),
        accessories,
        models,
      });
      const gate = gateBundleExport('accessories-pack', zip, boardName, boardSha256);
      if (!gate.ok) { showToast(gate.reason); return; }
      downloadBlobFile(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        gate.fileName,
        { format: 'zip', rawBytes: zip, sourceSha256: boardSha256, boardName },
      );
      showToast(`Exported ${gate.fileName} (${accessories.length} accessory item(s), ${models.length} model file(s)).`);
    } catch (err) {
      showToast(`Accessories pack export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [accessories, boardName, boardSha256, collectReferencedModels, showToast]);

  const handleImportAccessoriesPack = useCallback(async (file: File) => {
    const boardShaAtStart = boardSha256;
    const boardChanged = () => useViewerStore.getState().boardSha256 !== boardShaAtStart;
    try {
      const [{ parseAccessoriesPackZipAsync }, rawBuf] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        file.arrayBuffer(),
      ]);
      const bytes = new Uint8Array(rawBuf);
      const parsed = await parseAccessoriesPackZipAsync(bytes);
      if (parsed.manifest.boardSha256 && boardSha256 && parsed.manifest.boardSha256 !== boardSha256) {
        const proceed = await requestConfirm({
          title: 'Board mismatch',
          message: `This Accessories Pack was saved for board "${parsed.manifest.boardName}", which differs from the currently loaded board "${boardName}". Import anyway?`,
          confirmLabel: 'Import anyway',
          tone: 'danger',
        });
        if (!proceed) return;
        if (boardChanged()) { showToast('Board changed while confirming — accessories import cancelled.'); return; }
      }
      // Restore missing model binaries into local modelVault
      const filesToImport: File[] = [];
      for (const { meta, bytes: data } of parsed.modelBytesById.values()) {
        filesToImport.push(new File([data.slice().buffer as ArrayBuffer], meta.name));
      }
      if (filesToImport.length > 0) {
        const imported = await importVaultFiles(filesToImport);
        onVaultSnapshotChange(imported.snapshot);
      }
      for (const w of parsed.compatibilityWarnings) showToast(`Accessories pack: ${w}`);
      if (boardChanged()) { showToast('Board changed during accessories import — cancelled.'); return; }
      const normalized = parsed.accessories.map((a) => ({
        ...a,
        boardSha256: boardSha256 || a.boardSha256,
      }));
      handleChangeAccessories(normalized);
      showToast(`Imported ${normalized.length} accessory item(s) from ${file.name}.`);
    } catch (err) {
      showToast(`Accessories pack import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [boardName, boardSha256, handleChangeAccessories, onVaultSnapshotChange, showToast]);

  const handleExportBoardSnapshot = useCallback(async (includeRawXml = includeRawXmlInSnapshot) => {
    const s = useViewerStore.getState();
    if (!s.boardSha256) {
      showToast('Load a board first before exporting a snapshot bundle.');
      return;
    }
    try {
      const [{ buildBoardSnapshotZip, gateBundleExport, WORKSPACE_SCHEMA_VERSION }, models, connectivityGraph, conformanceReport] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        collectReferencedModels(accessories),
        loadPersistedConnectivityGraph(s.boardSha256).catch(() => null),
        loadPersistedConformanceReport(s.boardSha256).catch(() => null),
      ]);
      const workspaceSections: string[] = [];
      const workspace: SnapshotWorkspacePayload = { schemaVersion: WORKSPACE_SCHEMA_VERSION };
      if (workspaceExportOpts.externalBom && s.externalBomColumns.length > 0) {
        const extrasByRowId: Record<string, Record<string, string>> = {};
        for (const r of s.bomRows) {
          if (Object.keys(r.extras).length > 0) extrasByRowId[r.id] = { ...r.extras };
        }
        workspace.externalBom = {
          fileName: s.externalBomFileName,
          columns: [...s.externalBomColumns],
          extrasByRowId,
        };
        workspaceSections.push('externalBom');
      }
      if (workspaceExportOpts.annotations && s.annotations.length > 0) {
        workspace.annotations = [...s.annotations];
        workspaceSections.push('annotations');
      }
      if (workspaceExportOpts.reworkMods && reworkModsRef.current.length > 0) {
        workspace.reworkMods = [...reworkModsRef.current];
        workspaceSections.push('reworkMods');
      }
      if (workspaceExportOpts.measurements && s.savedMeasurements.length > 0) {
        workspace.savedMeasurements = [...s.savedMeasurements];
        workspaceSections.push('savedMeasurements');
      }
      // Enclosure max-Z is manifest metadata, not opt-in workspace state:
      // it only rides inside workspace.json when an opt-in section already
      // forces the file; alone it must not write workspace.json (restore
      // reads manifest.enclosureMaxZMm as the fallback).
      if (enclosureMaxZMm !== null && workspaceSections.length > 0) {
        workspace.enclosureMaxZMm = enclosureMaxZMm;
        workspaceSections.push('enclosureMaxZMm');
      }
      const zip = buildBoardSnapshotZip({
        board: {
          schemaVersion: 1,
          boardSha256: s.boardSha256,
          boardName: s.boardName,
          boardThicknessMm: s.boardThicknessMm,
          exportedBy: s.exportedBy,
          functionMode: s.functionMode,
          ipcGeometry: s.ipcGeometry,
          ipcStackup: s.ipcStackup,
          bomRows: s.bomRows,
          pins: s.pins,
          nets: s.nets,
          connectivityGraph,
          conformanceReport,
        },
        sourceFileName: s.rawXmlName,
        glbBytes: s.glbBytes ? new Uint8Array(s.glbBytes) : null,
        accessories,
        models,
        rawXmlText: includeRawXml ? s.rawOriginalXmlText ?? s.rawXmlText : null,
        workspace: workspaceSections.length > 0 ? workspace : null,
        enclosureMaxZMm,
        exportedAtIso: new Date().toISOString(),
      });
      const gate = gateBundleExport('board-snapshot', zip, s.boardName, s.boardSha256, {
        workspaceSections,
      });
      if (!gate.ok) { showToast(gate.reason); return; }
      downloadBlobFile(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        gate.fileName,
        { format: 'zip', rawBytes: zip, sourceSha256: s.boardSha256, boardName: s.boardName },
      );
      const wsNote = workspaceSections.length > 0 ? `, workspace: ${workspaceSections.join('/')}` : '';
      showToast(
        `Exported reusable snapshot ${gate.fileName} (${models.length} model(s), raw XML ${includeRawXml ? 'included' : 'omitted'}${wsNote}).`,
      );
    } catch (err) {
      showToast(`Board snapshot export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [accessories, collectReferencedModels, enclosureMaxZMm, includeRawXmlInSnapshot, showToast, workspaceExportOpts]);

  const handleOpenBoardSnapshotZip = useCallback(async (file: File) => {
    let sessionToken: number | null = null;
    try {
      const [{ parseBoardSnapshotZipAsync }, rawBuf] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        file.arrayBuffer(),
      ]);
      const bytes = new Uint8Array(rawBuf);
      const parsed = await parseBoardSnapshotZipAsync(bytes);
      const { board, glbBytes, rawXmlText, workspace, accessories: snapAccs, modelBytesById } = parsed;
      // Restore optional external BOM extras into board rows before committing (non-destructive)
      const externalBom = workspace?.externalBom
        && Array.isArray(workspace.externalBom.columns)
        && workspace.externalBom.extrasByRowId
        && typeof workspace.externalBom.extrasByRowId === 'object'
        ? workspace.externalBom
        : null;
      const restoredAnnotations = Array.isArray(workspace?.annotations) ? workspace.annotations : [];
      const restoredReworkMods = Array.isArray(workspace?.reworkMods) ? workspace.reworkMods : null;
      const restoredMeasurements = Array.isArray(workspace?.savedMeasurements)
        ? workspace.savedMeasurements
        : null;
      const hydratedBomRows = externalBom
        ? board.bomRows.map((row) => {
          const extra = externalBom.extrasByRowId[row.id];
          return extra && typeof extra === 'object' ? { ...row, extras: { ...row.extras, ...extra } } : row;
        })
        : board.bomRows;
      // Load FIRST, persist only after the board commits
      const store = useViewerStore.getState();
      const glbBuffer = glbBytes ? (glbBytes.slice().buffer as ArrayBuffer) : null;
      sessionToken = store.beginSession('glb', board.boardName);
      store.setBoardLoading(true, 'Opening reusable snapshot...', 0.25);
      let layers = store.layers;
      if (glbBuffer && viewerRef.current) {
        await viewerRef.current.load(glbBuffer.slice(0));
        if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
        layers = viewerRef.current.layers;
      }
      const geometryIndex = glbBuffer ? buildGeometryIndexFromGlb(glbBuffer.slice(0)) : null;
      if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
      const committed = useViewerStore.getState().commitBoardLoaded(sessionToken, {
        boardName: board.boardName,
        boardSha256: board.boardSha256,
        boardThicknessMm: board.boardThicknessMm,
        exportedBy: board.exportedBy,
        functionMode: board.functionMode,
        sampleId: null,
        conversion: null,
        glbBytes: glbBuffer,
        rawXmlName: parsed.manifest.sourceFileName,
        rawXmlText,
        rawOriginalXmlText: rawXmlText,
        stackupSanitization: null,
        conversionDiagnostics: null,
        lastException: null,
        geometryIndex,
        ipcStackup: board.ipcStackup,
        ipcGeometry: board.ipcGeometry,
        layers,
        bomRows: hydratedBomRows,
        nets: board.nets,
        pins: board.pins,
        annotations: [...restoredAnnotations],
        assemblyPlaced: {},
      });
      if (!committed) return;
      if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
      const modelFiles: File[] = [];
      for (const { meta, bytes: data } of modelBytesById.values()) {
        modelFiles.push(new File([data.slice().buffer as ArrayBuffer], meta.name));
      }
      if (modelFiles.length > 0) {
        const res = await importVaultFiles(modelFiles);
        onVaultSnapshotChange(res.snapshot);
      }
      if (!useViewerStore.getState().isSessionCurrent(sessionToken)) return;
      if (board.boardSha256) {
        if (board.connectivityGraph) {
          void savePersistedConnectivityGraph(board.boardSha256, board.connectivityGraph).catch(() => {});
        }
        if (board.conformanceReport) {
          void savePersistedConformanceReport(board.boardSha256, board.conformanceReport).catch(() => {});
        }
        saveUserAccessories(board.boardSha256, snapAccs);
        const rawMaxZ = workspace?.enclosureMaxZMm ?? parsed.manifest.enclosureMaxZMm ?? null;
        const restoredMaxZ = typeof rawMaxZ === 'number' && Number.isFinite(rawMaxZ) && rawMaxZ > 0
          ? rawMaxZ
          : null;
        if (restoredMaxZ !== null) {
          saveEnclosureMaxZMm(board.boardSha256, restoredMaxZ);
          setEnclosureMaxZMmState(restoredMaxZ);
        }
        if (restoredReworkMods) {
          saveReworkMods(board.boardSha256, restoredReworkMods);
          onRestoreReworkMods?.(restoredReworkMods);
        }
      }
      useViewerStore.setState({
        ...(externalBom ? {
          externalBomColumns: [...externalBom.columns],
          externalBomFileName: externalBom.fileName,
        } : {}),
        ...(restoredMeasurements ? {
          savedMeasurements: [...restoredMeasurements],
        } : {}),
        snapshotSource: {
          fileName: file.name,
          includesRawXml: Boolean(rawXmlText),
          exportedAtIso: parsed.manifest.exportedAtIso ?? null,
          manifestSchemaVersion: parsed.manifest.schemaVersion,
        },
      });
      for (const w of parsed.compatibilityWarnings) showToast(`Snapshot compatibility: ${w}`);
      accessoriesRef.current = snapAccs;
      setAccessories(snapAccs);
      const wsParts = parsed.manifest.workspaceSections?.length
        ? `, workspace: ${parsed.manifest.workspaceSections.join('/')}`
        : '';
      showToast(
        `Opened snapshot "${board.boardName}" (${board.bomRows.length} BOM rows, ${snapAccs.length} accessory item(s)${rawXmlText ? '' : '; no source XML'}${wsParts}).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (sessionToken !== null) {
        useViewerStore.getState().failBoardLoad(sessionToken, {
          errorText: `Failed to open board snapshot: ${msg}`,
          rawXmlName: null, rawXmlText: null, rawOriginalXmlText: null,
          stackupSanitization: null, conversionDiagnostics: null, lastException: null,
        });
      }
      showToast(`Failed to open board snapshot: ${msg}`);
    }
  }, [onRestoreReworkMods, onVaultSnapshotChange, showToast, viewerRef]);

  return {
    accessories,
    selectedAccessoryId,
    setSelectedAccessoryId,
    isolatedAccessoryId,
    setIsolatedAccessoryId,
    enclosureMaxZMm,
    setEnclosureMaxZMm,
    heightEnvelope,
    accessoryPairFit,
    placementMode,
    startPlacement,
    cancelPlacement,
    handlePlaceAtBoardXy,
    handleDragAccessory,
    handleDragEnd,
    focusAccessory,
    modelBoundsMm,
    handleModelBounds,
    handleModelMesh,
    occluderBoxes,
    undoDepth,
    handleUndoAccessories,
    vaultModels,
    anchorLookup,
    fitByAccessoryId,
    collidingAccessoryIds,
    effectiveBomRows,
    includeRawXmlInSnapshot,
    setIncludeRawXmlInSnapshot,
    workspaceExportOpts,
    setWorkspaceExportOpts,
    pendingAnchor: activePendingAnchor,
    setPendingAccessoryAnchor,
    clearPendingAccessoryAnchor,
    handleChangeAccessories,
    handleUploadAccessoryModels,
    handleExportAccessoriesPack,
    handleImportAccessoriesPack,
    handleExportBoardSnapshot,
    handleOpenBoardSnapshotZip,
  };
}
