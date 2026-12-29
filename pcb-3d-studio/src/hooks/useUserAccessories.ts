/**
 * Cohesive App hook managing per-board user-added .stp/3D accessory models,
 * persistent boardStorage saving, optional BOM merging, Accessories Pack
 * export/import (.zip), and Reusable Board Snapshot export/re-open (.zip).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BoardViewerElement } from '@boardui/viewer';
import type { BomRow } from '../core/pluginTypes';
import {
  loadPersistedConformanceReport,
  loadPersistedConnectivityGraph,
  savePersistedConformanceReport,
  savePersistedConnectivityGraph,
} from '../core/analysisIdbCache';
import { buildGeometryIndexFromGlb } from '../core/geometryIndex';
import { useViewerStore } from '../state/viewerStore';
import { downloadBlobFile } from '../utils/exportPipeline';
import {
  importVaultFiles,
  loadVaultModelBytes,
} from '../plugins/models/modelVault';
import type { VaultModelMeta, VaultSnapshot } from '../plugins/models/modelVaultTypes';
import {
  buildFitComponentIndex,
  evaluateAccessoryFit,
  geometryBoxToBoardMm,
  type AccessoryFitReport,
  type AccessoryLocalBoundsMm,
  type FitComponent,
} from '../plugins/models/accessoryFit';
import {
  loadUserAccessories,
  mergeBomWithAccessories,
  saveUserAccessories,
  type AnchorLookup,
  type UserAccessory,
} from '../plugins/models/userAccessories';
import type { BuiltBundleModel } from '../plugins/models/boardSnapshotBundle';

export interface UseUserAccessoriesOptions {
  viewerRef: React.RefObject<BoardViewerElement | null>;
  removedComponentIds?: ReadonlySet<string>;
  showToast: (msg: string) => void;
  /** App's vault snapshot is the single source of truth for vault models;
   *  this hook never keeps a second copy. Uploads/imports report the new
   *  snapshot back through onVaultSnapshotChange. */
  vaultModels: readonly VaultModelMeta[];
  onVaultSnapshotChange: (snap: VaultSnapshot) => void;
}

export function useUserAccessories({
  viewerRef,
  removedComponentIds,
  showToast,
  vaultModels,
  onVaultSnapshotChange,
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
  const [includeRawXmlInSnapshot, setIncludeRawXmlInSnapshot] = useState(false);
  /** Model-local bounds (mm) reported by the overlay once geometry loads. */
  const [modelBoundsMm, setModelBoundsMm] = useState<ReadonlyMap<string, AccessoryLocalBoundsMm>>(new Map());
  const undoStackRef = useRef<UserAccessory[][]>([]);
  const [undoDepth, setUndoDepth] = useState(0);
  const vaultModelsRef = useRef(vaultModels);
  vaultModelsRef.current = vaultModels;

  // Load saved accessories for active board
  useEffect(() => {
    setSelectedAccessoryId(null);
    setIsolatedAccessoryId(null);
    undoStackRef.current = [];
    setUndoDepth(0);
    if (!boardSha256) {
      setAccessories([]);
      return;
    }
    setAccessories(loadUserAccessories(boardSha256));
  }, [boardSha256]);

  const handleChangeAccessories = useCallback((next: UserAccessory[], opts?: { recordUndo?: boolean }) => {
    if (opts?.recordUndo) {
      undoStackRef.current = [...undoStackRef.current.slice(-49), accessories];
      setUndoDepth(undoStackRef.current.length);
    }
    setAccessories(next);
    if (boardSha256) saveUserAccessories(boardSha256, next);
  }, [accessories, boardSha256]);

  /** Undo the last recorded accessory change (snap / array / delete / reset). */
  const handleUndoAccessories = useCallback(() => {
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    if (!prev) return;
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    setUndoDepth(undoStackRef.current.length);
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

  /** Component boxes + R-tree built once per board geometry, shared by
   *  every accessory fit evaluation (nudges must not rebuild it). */
  const fitComponents = useMemo(() => {
    const components: FitComponent[] = [];
    for (const row of bomRows) {
      const box = geometryIndex?.getBox(row.id);
      if (box) components.push({ id: row.id, refDes: row.refDes, box: geometryBoxToBoardMm(box) });
    }
    return { components, index: buildFitComponentIndex(components) };
  }, [bomRows, geometryIndex]);

  /** Fit/clearance per accessory (estimated AABB; see accessoryFit caveat). */
  const fitByAccessoryId = useMemo<ReadonlyMap<string, AccessoryFitReport>>(() => {
    const out = new Map<string, AccessoryFitReport>();
    if (accessories.length === 0) return out;
    const outlines = ipcGeometry
      ? (ipcGeometry.profileOutlines?.length ? ipcGeometry.profileOutlines : [ipcGeometry.profileOutline])
      : [];
    for (const acc of accessories) {
      out.set(acc.id, evaluateAccessoryFit({
        accessory: acc,
        lookup: anchorLookup,
        localBounds: modelBoundsMm.get(acc.modelId) ?? null,
        components: fitComponents.components,
        componentIndex: fitComponents.index,
        outlines,
        cutouts: ipcGeometry?.profileCutouts ?? [],
      }));
    }
    return out;
  }, [accessories, anchorLookup, fitComponents, ipcGeometry, modelBoundsMm]);

  const collidingAccessoryIds = useMemo<ReadonlySet<string>>(() => {
    const out = new Set<string>();
    for (const [id, fit] of fitByAccessoryId) {
      if (fit.collisionCount > 0 || fit.overhangsBoard) out.add(id);
    }
    return out;
  }, [fitByAccessoryId]);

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
    try {
      const [{ parseAccessoriesPackZip }, rawBuf] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        file.arrayBuffer(),
      ]);
      const bytes = new Uint8Array(rawBuf);
      const parsed = parseAccessoriesPackZip(bytes);
      if (parsed.manifest.boardSha256 && boardSha256 && parsed.manifest.boardSha256 !== boardSha256) {
        const proceed = window.confirm(
          `This Accessories Pack was saved for board "${parsed.manifest.boardName}", which differs from the currently loaded board "${boardName}". Import anyway?`,
        );
        if (!proceed) return;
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
      const [{ buildBoardSnapshotZip, gateBundleExport }, models, connectivityGraph, conformanceReport] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        collectReferencedModels(accessories),
        loadPersistedConnectivityGraph(s.boardSha256).catch(() => null),
        loadPersistedConformanceReport(s.boardSha256).catch(() => null),
      ]);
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
        exportedAtIso: new Date().toISOString(),
      });
      const gate = gateBundleExport('board-snapshot', zip, s.boardName, s.boardSha256);
      if (!gate.ok) { showToast(gate.reason); return; }
      downloadBlobFile(
        new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }),
        gate.fileName,
        { format: 'zip', rawBytes: zip, sourceSha256: s.boardSha256, boardName: s.boardName },
      );
      showToast(
        `Exported reusable snapshot ${gate.fileName} (${models.length} model(s), raw XML ${includeRawXml ? 'included' : 'omitted'}).`,
      );
    } catch (err) {
      showToast(`Board snapshot export failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [accessories, collectReferencedModels, includeRawXmlInSnapshot, showToast]);

  const handleOpenBoardSnapshotZip = useCallback(async (file: File) => {
    let sessionToken: number | null = null;
    try {
      const [{ parseBoardSnapshotZip }, rawBuf] = await Promise.all([
        import('../plugins/models/boardSnapshotBundle'),
        file.arrayBuffer(),
      ]);
      const bytes = new Uint8Array(rawBuf);
      const parsed = parseBoardSnapshotZip(bytes);
      const { board, glbBytes, rawXmlText, accessories: snapAccs, modelBytesById } = parsed;
      // Load FIRST, persist only after the board commits: a GLB failure or
      // a superseded session must not leave vault/IDB/storage writes from
      // a snapshot that never opened.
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
      // Single commit path: sets session ready + contentHash, clears error,
      // selection, measure, DRC/diff and other board-scoped state.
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
        bomRows: board.bomRows,
        nets: board.nets,
        pins: board.pins,
        annotations: [],
        assemblyPlaced: {},
      });
      if (!committed) return;
      // Board is live; now stage the persisted side-effects, re-checking
      // the session token before each write batch so a newer board load
      // superseding us mid-import does not inherit this snapshot's state.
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
      }
      useViewerStore.setState({
        snapshotSource: {
          fileName: file.name,
          includesRawXml: Boolean(rawXmlText),
          exportedAtIso: parsed.manifest.exportedAtIso ?? null,
          manifestSchemaVersion: parsed.manifest.schemaVersion,
        },
      });
      for (const w of parsed.compatibilityWarnings) showToast(`Snapshot compatibility: ${w}`);
      setAccessories(snapAccs);
      showToast(
        `Opened snapshot "${board.boardName}" (${board.bomRows.length} BOM rows, ${snapAccs.length} accessory item(s)${rawXmlText ? '' : '; no source XML'}).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (sessionToken !== null) {
        // Reset session to error (contentHash cleared) instead of leaving
        // the viewer stuck in loading with the previous board's identity.
        useViewerStore.getState().failBoardLoad(sessionToken, {
          errorText: `Failed to open board snapshot: ${msg}`,
          rawXmlName: null, rawXmlText: null, rawOriginalXmlText: null,
          stackupSanitization: null, conversionDiagnostics: null, lastException: null,
        });
      }
      showToast(`Failed to open board snapshot: ${msg}`);
    }
  }, [onVaultSnapshotChange, showToast, viewerRef]);

  return {
    accessories,
    selectedAccessoryId,
    setSelectedAccessoryId,
    isolatedAccessoryId,
    setIsolatedAccessoryId,
    modelBoundsMm,
    handleModelBounds,
    undoDepth,
    handleUndoAccessories,
    vaultModels,
    anchorLookup,
    fitByAccessoryId,
    collidingAccessoryIds,
    effectiveBomRows,
    includeRawXmlInSnapshot,
    setIncludeRawXmlInSnapshot,
    handleChangeAccessories,
    handleUploadAccessoryModels,
    handleExportAccessoriesPack,
    handleImportAccessoriesPack,
    handleExportBoardSnapshot,
    handleOpenBoardSnapshotZip,
  };
}
