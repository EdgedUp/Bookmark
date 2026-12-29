/**
 * UI Section inside Explore -> 3D Models (RuntimeModelsPanel) for uploading
 * standalone .stp/.step/.glb/.gltf/.obj accessory models, positioning them
 * (board-absolute or anchored to an existing component like J1), opting into
 * BOM reflection, and exporting/importing portable bundles.
 * Uses semantic .pcb-* design tokens for dark/light WCAG AA parity.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Link2,
  Lock,
  LockOpen,
  Magnet,
  MapPin,
  Plus,
  RotateCcw,
  ScanEye,
  Trash2,
  Undo2,
  Unlink2,
  Upload,
} from 'lucide-react';
import type { BomRow } from '../../core/pluginTypes';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import {
  accessoryBoardXyMm,
  buildSnapTargets,
  geometryBoxToBoardMm,
  measureAccessoryToBox,
  seatAccessoryOnSurface,
  snapAccessoryToTarget,
  type AccessoryFitReport,
  type AccessoryLocalBoundsMm,
  type AccessoryToAccessoryReport,
  type HeightEnvelopeReport,
  type SnapTargetKind,
} from './accessoryFit';
import type { VaultModelMeta } from './modelVaultTypes';
import {
  ACCESSORY_MATERIAL_PRESETS,
  ACCESSORY_NUDGE_STEPS_MM,
  applyGroupLock,
  applyGroupVisibility,
  arrayAccessory,
  createAccessoryId,
  createLinkedMirrorPair,
  deleteAccessoryGroup,
  duplicateAccessory,
  flipAccessoryZ,
  moveAccessoryGroup,
  nextAvailableRefDes,
  nudgeAccessory,
  resetAccessoryTransform,
  resolveAccessoryTransform,
  syncLinkedMirror,
  ungroupAccessory,
  validateUserAccessory,
  type AccessoryMaterialPreset,
  type AccessorySide,
  type AnchorLookup,
  type UserAccessory,
} from './userAccessories';

export interface UserAccessoriesSectionProps {
  boardSha256: string;
  accessories: readonly UserAccessory[];
  selectedAccessoryId: string | null;
  vaultModels: readonly VaultModelMeta[];
  boardBomRows: readonly BomRow[];
  anchorLookup: AnchorLookup;
  /** Explicit pending anchor from "Add Accessory anchored to J1…": the next
   *  uploaded/selected model lands anchored to this component, then the
   *  pending anchor is consumed. Null = next model lands at board origin. */
  pendingAnchorRefDes?: string | null;
  pendingAnchorSide?: AccessorySide;
  onConsumePendingAnchor?: () => void;
  onCancelPendingAnchor?: () => void;
  onChangeAccessories: (next: UserAccessory[], opts?: { recordUndo?: boolean }) => void;
  fitByAccessoryId?: ReadonlyMap<string, AccessoryFitReport>;
  accessoryPairFit?: AccessoryToAccessoryReport;
  enclosureMaxZMm?: number | null;
  onChangeEnclosureMaxZMm?: (val: number | null) => void;
  heightEnvelope?: HeightEnvelopeReport;
  placementMode?: { active: boolean; side: AccessorySide } | null;
  onStartPlacement?: (side: AccessorySide) => void;
  onCancelPlacement?: () => void;
  onFocusAccessory?: (id: string) => void;
  ipcGeometry?: IpcBoardGeometry | null;
  geometryIndex?: GeometryIndex | null;
  modelBoundsMm?: ReadonlyMap<string, AccessoryLocalBoundsMm>;
  isolatedAccessoryId?: string | null;
  onIsolateAccessory?: (id: string | null) => void;
  undoDepth?: number;
  onUndoAccessories?: () => void;
  onFocusComponent?: (componentId: string) => void;
  onSelectAccessory: (id: string | null) => void;
  onUploadModelFiles: (files: FileList | File[]) => Promise<VaultModelMeta[]>;
  onExportAccessoriesPack?: () => void;
  onImportAccessoriesPack?: (file: File) => void;
  onToast?: (msg: string) => void;
}

const inputCls = 'pcb-control min-h-[28px] rounded px-1.5 py-0.5 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';
const btnCls = 'pcb-control inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40';

/**
 * Build one accessory per model in a batch, allocating distinct BOM
 * RefDes as it goes. Pure so multi-file upload can accumulate the whole
 * batch and commit with a single onChange (per-file onChange against the
 * stale `accessories` prop dropped all but the last file).
 */
export function buildAccessoriesFromModels(
  models: readonly VaultModelMeta[],
  args: {
    boardSha256: string;
    anchorRefDes?: string | null;
    anchorSide?: AccessorySide;
    takenRefDes: ReadonlySet<string>;
    now?: number;
  },
): UserAccessory[] {
  const anchorRef = args.anchorRefDes?.trim() || '';
  const taken = new Set(args.takenRefDes);
  const now = args.now ?? Date.now();
  return models.map((model) => {
    const refDes = nextAvailableRefDes('SP1', taken);
    taken.add(refDes);
    return {
      id: createAccessoryId(),
      boardSha256: args.boardSha256,
      label: model.displayName || model.stem || model.name,
      modelId: model.id,
      side: (anchorRef ? (args.anchorSide ?? 'TOP') : 'TOP') as AccessorySide,
      anchor: anchorRef
        ? { kind: 'component' as const, refDes: anchorRef, dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] as [number, number, number] }
        : { kind: 'board' as const, xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: [0, 0, 0] as [number, number, number] },
      scale: 1,
      visible: true,
      includeInBom: false,
      bom: {
        refDes,
        partNumber: model.stem || model.name,
        description: model.displayName || model.name,
        populate: 'YES' as const,
        qty: 1,
      },
      createdAt: now,
      updatedAt: now,
    };
  });
}

export function UserAccessoriesSection({
  boardSha256,
  accessories,
  selectedAccessoryId,
  vaultModels,
  boardBomRows,
  anchorLookup,
  pendingAnchorRefDes,
  pendingAnchorSide,
  onConsumePendingAnchor,
  onCancelPendingAnchor,
  onChangeAccessories,
  fitByAccessoryId,
  accessoryPairFit,
  enclosureMaxZMm,
  onChangeEnclosureMaxZMm,
  heightEnvelope,
  placementMode,
  onStartPlacement,
  onCancelPlacement,
  onFocusAccessory,
  ipcGeometry,
  geometryIndex,
  modelBoundsMm,
  isolatedAccessoryId,
  onIsolateAccessory,
  undoDepth = 0,
  onUndoAccessories,
  onFocusComponent,
  onSelectAccessory,
  onUploadModelFiles,
  onExportAccessoriesPack,
  onImportAccessoriesPack,
  onToast,
}: UserAccessoriesSectionProps) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const importPackRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [nudgeStep, setNudgeStep] = useState<number>(0.1);
  const [snapAlignRotation, setSnapAlignRotation] = useState(true);
  const [snapChoice, setSnapChoice] = useState('');
  const [snapKindFilter, setSnapKindFilter] = useState<'all' | SnapTargetKind>('all');
  const [snapSearch, setSnapSearch] = useState('');
  const [arrayRows, setArrayRows] = useState(2);
  const [arrayCols, setArrayCols] = useState(2);
  const [arrayPitchX, setArrayPitchX] = useState(10);
  const [arrayPitchY, setArrayPitchY] = useState(10);
  const [measureRefDes, setMeasureRefDes] = useState('');

  // Reset dropdown index when switching accessories so B never snaps to A's index.
  useEffect(() => {
    setSnapChoice('');
  }, [selectedAccessoryId]);

  const selected = accessories.find((a) => a.id === selectedAccessoryId) ?? null;
  const takenRefs = new Set([
    ...boardBomRows.map((r) => r.refDes),
    ...accessories.filter((a) => a.id !== selected?.id && a.includeInBom).map((a) => a.bom?.refDes ?? ''),
  ]);

  const updateOne = (id: string, patch: Partial<UserAccessory>, opts?: { recordUndo?: boolean }) => {
    const next = syncLinkedMirror(accessories, id, patch);
    onChangeAccessories(next, opts);
  };

  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; members: UserAccessory[] }>();
    for (const a of accessories) {
      if (!a.groupId) continue;
      const existing = map.get(a.groupId);
      if (existing) existing.members.push(a);
      else map.set(a.groupId, { id: a.groupId, name: a.groupName || 'Group', members: [a] });
    }
    return [...map.values()];
  }, [accessories]);

  const selectedFit = selected ? fitByAccessoryId?.get(selected.id) : undefined;
  const snapTargets = useMemo(() => {
    if (!selected) return [];
    const xy = accessoryBoardXyMm(selected, anchorLookup);
    return buildSnapTargets(ipcGeometry ?? null, {
      nearXMm: xy.xMm, nearYMm: xy.yMm, radiusMm: 40, limit: 120,
      kinds: snapKindFilter === 'all' ? undefined : [snapKindFilter],
      query: snapSearch,
    });
  }, [anchorLookup, ipcGeometry, selected, snapKindFilter, snapSearch]);
  const measureResult = useMemo(() => {
    if (!selected || !measureRefDes) return null;
    const row = boardBomRows.find((r) => r.refDes === measureRefDes);
    const box = row ? geometryIndex?.getBox(row.id) : null;
    if (!row || !box) return null;
    return measureAccessoryToBox(
      selected, anchorLookup, modelBoundsMm?.get(selected.modelId) ?? null,
      row.refDes, geometryBoxToBoardMm(box),
    );
  }, [anchorLookup, boardBomRows, geometryIndex, measureRefDes, modelBoundsMm, selected]);

  const addModelsBatch = (models: readonly VaultModelMeta[]) => {
    if (models.length === 0) return;
    const anchorRef = pendingAnchorRefDes?.trim() || '';
    const added = buildAccessoriesFromModels(models, {
      boardSha256, anchorRefDes: anchorRef, anchorSide: pendingAnchorSide, takenRefDes: takenRefs,
    });
    // Single commit for the whole batch (see buildAccessoriesFromModels).
    onChangeAccessories([...accessories, ...added]);
    // Pending anchor is one-shot: consumed by this batch (kept if the
    // upload produced no models, so the user can retry).
    if (anchorRef) onConsumePendingAnchor?.();
    onSelectAccessory(added[added.length - 1].id);
    onToast?.(added.length === 1
      ? (anchorRef
        ? `Added accessory "${added[0].label}" anchored to ${anchorRef}. Adjust position below.`
        : `Added accessory "${added[0].label}" at board origin. Adjust position below.`)
      : `Added ${added.length} accessories${anchorRef ? ` anchored to ${anchorRef}` : ' at board origin'}. Adjust positions below.`);
  };
  const addFromModel = (model: VaultModelMeta) => addModelsBatch([model]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const imported = await onUploadModelFiles(files);
      addModelsBatch(imported);
    } finally {
      setBusy(false);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  };

  const validation = selected
    ? validateUserAccessory(selected, boardBomRows, accessories)
    : null;
  const anchorWarning = selected
    ? resolveAccessoryTransform(selected, anchorLookup).warning
    : null;

  return (
    <section
      data-testid="user-accessories-section"
      className="pcb-card space-y-2 rounded-lg p-2.5 text-[11px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div>
          <h3 className="pcb-text-primary font-semibold">
            Added Accessory Models (.stp / .glb)
          </h3>
          <p className="pcb-text-muted">
            Standalone 3D hardware (spacers, standoffs). Source XML is never modified.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={uploadRef}
            type="file"
            accept=".step,.stp,.glb,.gltf,.obj"
            multiple
            className="hidden"
            data-testid="accessory-upload-input"
            onChange={(e) => { void handleUpload(e.target.files); }}
          />
          <button
            type="button"
            disabled={busy || !boardSha256}
            data-testid="accessory-upload-btn"
            className="pcb-chip-active inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium disabled:opacity-40"
            onClick={() => uploadRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            {busy ? 'Importing…' : 'Add .stp / Model'}
          </button>
          {onUndoAccessories && (
            <button
              type="button"
              disabled={undoDepth === 0}
              data-testid="accessory-undo-btn"
              className={btnCls}
              title="Undo last snap/array/delete/reset. Nudge and raw field edits are not undoable."
              onClick={onUndoAccessories}
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
          )}
          {onExportAccessoriesPack && (
            <button
              type="button"
              disabled={accessories.length === 0}
              data-testid="accessory-export-pack-btn"
              className={btnCls}
              title="Export positioned accessories + referenced model binaries (.zip)"
              onClick={onExportAccessoriesPack}
            >
              <Download className="h-3.5 w-3.5" /> Export Pack
            </button>
          )}
          {onImportAccessoriesPack && (
            <>
              <input
                ref={importPackRef}
                type="file"
                accept=".zip,.json"
                className="hidden"
                data-testid="accessory-import-pack-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportAccessoriesPack(file);
                  if (importPackRef.current) importPackRef.current.value = '';
                }}
              />
              <button
                type="button"
                className={btnCls}
                data-testid="accessory-import-pack-btn"
                title="Import a saved Accessories Pack (.zip)"
                onClick={() => importPackRef.current?.click()}
              >
                <Plus className="h-3.5 w-3.5" /> Import Pack
              </button>
            </>
          )}
        </div>
      </div>

      {pendingAnchorRefDes && (
        <div
          className="flex flex-wrap items-center gap-1.5 rounded border border-cyan-700/60 px-2 py-1"
          data-testid="accessory-pending-anchor"
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>
            Next accessory will anchor to <strong>{pendingAnchorRefDes}</strong>
            {pendingAnchorSide ? ` (${pendingAnchorSide})` : ''} — upload a model or reuse a vault model below.
          </span>
          <button
            type="button"
            className={btnCls}
            data-testid="accessory-pending-anchor-cancel"
            onClick={() => onCancelPendingAnchor?.()}
          >
            Cancel anchor
          </button>
        </div>
      )}

      {vaultModels.length > 0 && boardSha256 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="pcb-text-muted">Or reuse vault model:</span>
          <select
            aria-label="Add existing vault model as accessory"
            className={inputCls}
            defaultValue=""
            onChange={(e) => {
              const m = vaultModels.find((x) => x.id === e.target.value);
              if (m) addFromModel(m);
              e.target.value = '';
            }}
          >
            <option value="">Select model…</option>
            {vaultModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName || m.name} ({m.format.toUpperCase()})
              </option>
            ))}
          </select>
        </div>
      )}

      {onChangeEnclosureMaxZMm && (
        <div className="flex flex-wrap items-center gap-1.5 rounded border border-[var(--pcb-border)] px-2 py-1" data-testid="accessory-height-envelope-bar">
          <label className="flex items-center gap-1">
            <span className="pcb-text-muted">Max Z (mm)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              data-testid="accessory-max-z-input"
              className={`${inputCls} w-20 font-mono`}
              placeholder="No limit"
              value={enclosureMaxZMm ?? ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                onChangeEnclosureMaxZMm(v === '' ? null : Number(v));
              }}
            />
          </label>
          {heightEnvelope && (
            <span className={`font-mono text-[11px] ${heightEnvelope.exceedingItems.length > 0 ? 'pcb-badge-danger rounded px-1.5 py-0.5' : 'pcb-text-muted'}`} data-testid="accessory-stack-height">
              Stack {heightEnvelope.totalStackMm.toFixed(2)} mm (TOP {heightEnvelope.topMaxMm.toFixed(2)} / BOT {heightEnvelope.bottomMaxMm.toFixed(2)})
              {heightEnvelope.exceedingItems.length > 0
                ? ` · ⚠ ${heightEnvelope.exceedingItems.length} over limit (+${heightEnvelope.exceedingItems[0].protrusionMm.toFixed(2)} mm)`
                : ''}
              {heightEnvelope.estimated ? ' · est.' : ''}
            </span>
          )}
        </div>
      )}

      {groups.length > 0 && (
        <div className="space-y-1 rounded border border-[var(--pcb-border)] p-1.5" data-testid="accessory-groups-bar">
          <div className="pcb-text-muted font-medium">Groups &amp; Linked Pairs</div>
          {groups.map((grp) => {
            const allVisible = grp.members.every((m) => m.visible);
            const allLocked = grp.members.every((m) => m.locked);
            return (
              <div key={grp.id} className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="accessory-group-row">
                <Link2 className="h-3.5 w-3.5 pcb-text-muted" />
                <span className="pcb-text-primary font-medium">{grp.name} ({grp.members.length})</span>
                {(['X', 'Y', 'Z'] as const).map((axisLabel, axis) => (
                  <span key={axisLabel} className="inline-flex items-center gap-0.5">
                    <button
                      type="button" className={btnCls}
                      title={`Nudge group ${axisLabel}- by ${nudgeStep} mm`}
                      aria-label={`Nudge group ${grp.name} ${axisLabel} by -${nudgeStep} mm`}
                      data-testid={`accessory-group-nudge-${axisLabel.toLowerCase()}-minus`}
                      onClick={() => onChangeAccessories(moveAccessoryGroup(accessories, grp.id, axis as 0 | 1 | 2, -nudgeStep))}
                    >{axisLabel}−</button>
                    <button
                      type="button" className={btnCls}
                      title={`Nudge group ${axisLabel}+ by ${nudgeStep} mm`}
                      aria-label={`Nudge group ${grp.name} ${axisLabel} by +${nudgeStep} mm`}
                      data-testid={`accessory-group-nudge-${axisLabel.toLowerCase()}-plus`}
                      onClick={() => onChangeAccessories(moveAccessoryGroup(accessories, grp.id, axis as 0 | 1 | 2, nudgeStep))}
                    >{axisLabel}+</button>
                  </span>
                ))}
                <button
                  type="button" className={btnCls}
                  aria-label={allVisible ? `Hide group ${grp.name}` : `Show group ${grp.name}`}
                  onClick={() => onChangeAccessories(applyGroupVisibility(accessories, grp.id, !allVisible))}
                >{allVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
                <button
                  type="button" className={btnCls}
                  aria-label={allLocked ? `Unlock group ${grp.name}` : `Lock group ${grp.name}`}
                  onClick={() => onChangeAccessories(applyGroupLock(accessories, grp.id, !allLocked))}
                >{allLocked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}</button>
                <button
                  type="button" className={btnCls}
                  aria-label={`Delete group ${grp.name}`}
                  title="Delete entire group (undoable)"
                  onClick={() => onChangeAccessories(deleteAccessoryGroup(accessories, grp.id), { recordUndo: true })}
                ><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            );
          })}
        </div>
      )}

      {accessories.length === 0 ? (
        <p className="pcb-text-muted" data-testid="user-accessories-empty">
          No accessory models attached to this board yet.
        </p>
      ) : (
        <ul className="space-y-1" aria-label="Added accessories">
          {accessories.map((acc) => {
            const isSel = acc.id === selectedAccessoryId;
            return (
              <li
                key={acc.id}
                data-testid="user-accessory-row"
                className={`${isSel ? 'pcb-card-selected' : 'pcb-card'} flex flex-wrap items-center gap-1.5 rounded px-2 py-1`}
              >
                <button
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => onSelectAccessory(isSel ? null : acc.id)}
                  className="pcb-text-primary min-h-[28px] min-w-0 flex-1 truncate text-left font-medium"
                >
                  {acc.label}
                </button>
                {acc.linkedMirrorOf && (
                  <span className="pcb-badge-special rounded px-1.5 py-0.5 text-[11px]" title="Linked mirror pair (syncs model, dz, scale, material, side)">
                    linked
                  </span>
                )}
                {acc.includeInBom && (
                  <span className="pcb-badge-info rounded px-1.5 py-0.5 font-mono text-[11px]">
                    BOM: {acc.bom?.refDes || 'unset'}
                  </span>
                )}
                <span className="pcb-text-muted text-[11px]">
                  {acc.anchor.kind === 'component' ? `@${acc.anchor.refDes}` : 'board'} · {acc.side}
                </span>
                {(() => {
                  const fit = fitByAccessoryId?.get(acc.id);
                  const pairHits = accessoryPairFit?.collidingIds.has(acc.id) ?? false;
                  if (pairHits || (fit && (fit.collisionCount > 0 || fit.overhangsBoard))) {
                    const count = (fit?.collisionCount ?? 0) + (pairHits ? 1 : 0);
                    return (
                      <span data-testid="accessory-fit-badge" className="pcb-badge-danger rounded px-1.5 py-0.5 text-[11px]">
                        {count > 0 ? `⚠ ${count} collision${count > 1 ? 's' : ''}` : '⚠ overhang'}
                      </span>
                    );
                  }
                  return fit && fit.minClearanceMm !== null ? (
                    <span data-testid="accessory-fit-badge" className="pcb-badge-info rounded px-1.5 py-0.5 text-[11px]">
                      clr {fit.minClearanceMm.toFixed(2)}mm
                    </span>
                  ) : null;
                })()}
                {onFocusAccessory && (
                  <button
                    type="button"
                    className={btnCls}
                    data-testid="accessory-focus-btn"
                    aria-label={`Focus camera on ${acc.label}`}
                    title="Focus camera on this accessory"
                    onClick={() => onFocusAccessory(acc.id)}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  className={btnCls}
                  aria-pressed={Boolean(acc.locked)}
                  aria-label={acc.locked ? `Unlock ${acc.label}` : `Lock ${acc.label}`}
                  title={acc.locked ? 'Unlock (allow transform edits)' : 'Lock transform'}
                  onClick={() => updateOne(acc.id, { locked: !acc.locked })}
                >
                  {acc.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                </button>
                {onIsolateAccessory && (
                  <button
                    type="button"
                    className={btnCls}
                    aria-pressed={isolatedAccessoryId === acc.id}
                    aria-label={isolatedAccessoryId === acc.id ? `Show all accessories` : `Isolate ${acc.label}`}
                    title="Isolate (show only this accessory)"
                    onClick={() => onIsolateAccessory(isolatedAccessoryId === acc.id ? null : acc.id)}
                  >
                    <ScanEye className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  className={btnCls}
                  aria-label={acc.visible ? `Hide ${acc.label}` : `Show ${acc.label}`}
                  onClick={() => updateOne(acc.id, { visible: !acc.visible })}
                >
                  {acc.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  className={btnCls}
                  aria-label={`Duplicate ${acc.label}`}
                  title="Duplicate"
                  onClick={() => {
                    const copy = duplicateAccessory(acc, { existingRefDes: takenRefs });
                    onChangeAccessories([...accessories, copy]);
                    onSelectAccessory(copy.id);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className={btnCls}
                  data-testid="accessory-mirror-pair-btn"
                  aria-label={`Create linked mirror pair for ${acc.label}`}
                  title="Create linked mirror pair across X (syncs model, dz, scale, material, side)"
                  onClick={() => {
                    const pair = createLinkedMirrorPair(acc, takenRefs);
                    onChangeAccessories(
                      [...accessories.map((x) => (x.id === acc.id ? pair.updatedSource : x)), pair.mirror],
                      { recordUndo: true },
                    );
                    onSelectAccessory(pair.mirror.id);
                    onToast?.(`Created linked mirror pair "${pair.groupName}" (undo available).`);
                  }}
                >
                  <Link2 className="h-3.5 w-3.5" />
                </button>
                {acc.groupId && (
                  <button
                    type="button"
                    className={btnCls}
                    aria-label={`Ungroup ${acc.label}`}
                    title="Ungroup / unlink this accessory"
                    onClick={() => onChangeAccessories(ungroupAccessory(accessories, acc.id))}
                  >
                    <Unlink2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  className={btnCls}
                  aria-label={`Mirror ${acc.label} across X`}
                  title="Duplicate & mirror X (unlinked)"
                  onClick={() => {
                    const copy = duplicateAccessory(acc, { mirrorX: true, existingRefDes: takenRefs });
                    onChangeAccessories([...accessories, copy]);
                    onSelectAccessory(copy.id);
                  }}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className={btnCls}
                  title={acc.locked
                    ? 'Delete (undoable; lock only prevents transform edits, not deletion)'
                    : 'Delete (undoable)'}
                  aria-label={`Delete ${acc.label}`}
                  onClick={() => {
                    onChangeAccessories(accessories.filter((x) => x.id !== acc.id), { recordUndo: true });
                    if (isSel) onSelectAccessory(null);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <datalist id="accessory-anchor-refdes-list">
        {boardBomRows.map((r) => (
          <option key={r.id} value={r.refDes}>{r.partNumber}</option>
        ))}
      </datalist>

      {selected && (
        <div className="space-y-2 border-t border-[var(--pcb-border)] pt-2" data-testid="user-accessory-editor">
          {anchorWarning && (
            <div className="pcb-badge-warn rounded px-2 py-1">{anchorWarning}</div>
          )}
          {validation && !validation.ok && (
            <div className="pcb-badge-danger space-y-0.5 rounded px-2 py-1">
              {validation.errors.map((err) => <div key={err}>{err}</div>)}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="pcb-text-muted">Label</span>
              <input
                className={inputCls}
                value={selected.label}
                onChange={(e) => updateOne(selected.id, { label: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="pcb-text-muted">Side</span>
              <select
                className={inputCls}
                value={selected.side}
                onChange={(e) => updateOne(selected.id, { side: e.target.value === 'BOTTOM' ? 'BOTTOM' : 'TOP' })}
              >
                <option value="TOP">TOP</option>
                <option value="BOTTOM">BOTTOM</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="pcb-text-muted">Placement mode</span>
              <select
                className={inputCls}
                disabled={selected.locked}
                value={selected.anchor.kind}
                onChange={(e) => {
                  const kind = e.target.value === 'component' ? 'component' : 'board';
                  const rot = selected.anchor.rotationDeg;
                  updateOne(selected.id, {
                    anchor: kind === 'component'
                      ? { kind: 'component', refDes: pendingAnchorRefDes || boardBomRows[0]?.refDes || '', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: rot }
                      : { kind: 'board', xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: rot },
                  });
                }}
              >
                <option value="component">Anchored to component</option>
                <option value="board">Board coordinates (mm)</option>
              </select>
            </label>
            {selected.anchor.kind === 'component' && (
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Anchor RefDes</span>
                <input
                  className={`${inputCls} font-mono`}
                  placeholder="e.g. J1"
                  list="accessory-anchor-refdes-list"
                  data-testid="accessory-anchor-refdes"
                  disabled={selected.locked}
                  value={selected.anchor.refDes}
                  onChange={(e) => selected.anchor.kind === 'component' && updateOne(selected.id, {
                    anchor: { ...selected.anchor, refDes: e.target.value },
                  })}
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {([0, 1, 2] as const).map((idx) => {
              const isComp = selected.anchor.kind === 'component';
              const lbl = isComp ? ['dX mm', 'dY mm', 'dZ mm'][idx] : ['X mm', 'Y mm', 'Z mm'][idx];
              const val = selected.anchor.kind === 'component'
                ? [selected.anchor.dxMm, selected.anchor.dyMm, selected.anchor.dzMm][idx]
                : [selected.anchor.xMm, selected.anchor.yMm, selected.anchor.zOffsetMm][idx];
              const setVal = (n: number) => {
                if (selected.anchor.kind === 'component') {
                  const next = { ...selected.anchor };
                  if (idx === 0) next.dxMm = n;
                  else if (idx === 1) next.dyMm = n;
                  else next.dzMm = n;
                  updateOne(selected.id, { anchor: next });
                } else {
                  const next = { ...selected.anchor };
                  if (idx === 0) next.xMm = n;
                  else if (idx === 1) next.yMm = n;
                  else next.zOffsetMm = n;
                  updateOne(selected.id, { anchor: next });
                }
              };
              return (
                <label key={lbl} className="flex flex-col gap-0.5">
                  <span className="pcb-text-muted">{lbl}</span>
                  <input
                    type="number"
                    disabled={selected.locked}
                    step={0.1}
                    className={`${inputCls} font-mono`}
                    value={val}
                    onChange={(e) => setVal(Number(e.target.value) || 0)}
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {(['RX°', 'RY°', 'RZ°'] as const).map((lbl, idx) => (
              <label key={lbl} className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">{lbl}</span>
                <input
                  type="number"
                  disabled={selected.locked}
                  step={5}
                  className={`${inputCls} font-mono`}
                  value={selected.anchor.rotationDeg[idx]}
                  onChange={(e) => {
                    const rot: [number, number, number] = [...selected.anchor.rotationDeg] as [number, number, number];
                    rot[idx] = Number(e.target.value) || 0;
                    updateOne(selected.id, { anchor: { ...selected.anchor, rotationDeg: rot } });
                  }}
                />
              </label>
            ))}
            <label className="flex flex-col gap-0.5">
              <span className="pcb-text-muted">Scale</span>
              <input
                type="number"
                disabled={selected.locked}
                step={0.01}
                min={0.01}
                className={`${inputCls} font-mono`}
                value={selected.scale}
                onChange={(e) => updateOne(selected.id, { scale: Math.max(0.001, Number(e.target.value) || 1) })}
              />
            </label>
          </div>


          <div className="space-y-1.5 rounded border border-[var(--pcb-border)] p-2" data-testid="accessory-transform-tools">
            <div className="flex flex-wrap items-center gap-1">
              <span className="pcb-text-muted">Nudge</span>
              <select
                aria-label="Nudge step (mm)"
                data-testid="accessory-nudge-step"
                className={inputCls}
                value={nudgeStep}
                onChange={(e) => setNudgeStep(Number(e.target.value))}
              >
                {ACCESSORY_NUDGE_STEPS_MM.map((v) => (
                  <option key={v} value={v}>{v} mm</option>
                ))}
              </select>
              {(['X', 'Y', 'Z'] as const).map((axisLabel, axis) => (
                <span key={axisLabel} className="inline-flex items-center gap-0.5">
                  <button
                    type="button" className={btnCls} disabled={selected.locked}
                    data-testid={`accessory-nudge-${axisLabel.toLowerCase()}-minus`}
                    aria-label={`Nudge ${axisLabel} by -${nudgeStep} mm`}
                    onClick={() => onChangeAccessories(accessories.map((a) => (a.id === selected.id ? nudgeAccessory(a, axis as 0 | 1 | 2, -nudgeStep) : a)))}
                  >{axisLabel}−</button>
                  <button
                    type="button" className={btnCls} disabled={selected.locked}
                    data-testid={`accessory-nudge-${axisLabel.toLowerCase()}-plus`}
                    aria-label={`Nudge ${axisLabel} by +${nudgeStep} mm`}
                    onClick={() => onChangeAccessories(accessories.map((a) => (a.id === selected.id ? nudgeAccessory(a, axis as 0 | 1 | 2, nudgeStep) : a)))}
                  >{axisLabel}+</button>
                </span>
              ))}
              <button
                type="button" className={btnCls} disabled={selected.locked}
                data-testid="accessory-reset-transform-btn"
                title="Reset offsets, rotation and scale (undoable)"
                onClick={() => onChangeAccessories(
                  accessories.map((a) => (a.id === selected.id ? resetAccessoryTransform(a) : a)),
                  { recordUndo: true },
                )}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset transform
              </button>
              <button
                type="button" className={btnCls} disabled={selected.locked}
                data-testid="accessory-seat-surface-btn"
                title={modelBoundsMm?.get(selected.modelId)
                  ? 'Seat lowest face flush on board / anchor top (undoable)'
                  : 'Seat using estimated bounds (model not loaded yet)'}
                onClick={() => {
                  const res = seatAccessoryOnSurface(
                    selected, anchorLookup, modelBoundsMm?.get(selected.modelId) ?? null,
                  );
                  if (res.skippedLocked) return;
                  updateOne(selected.id, { anchor: res.accessory.anchor }, { recordUndo: true });
                  onToast?.(
                    `Seated "${selected.label}" (ΔZ ${res.deltaMm >= 0 ? '+' : ''}${res.deltaMm.toFixed(3)} mm${res.estimated ? ', estimated bounds' : ''}; undo available).`,
                  );
                }}
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Seat on surface
              </button>
              <button
                type="button" className={btnCls} disabled={selected.locked}
                data-testid="accessory-flip-z-btn"
                title="Flip 180° around X axis (undoable)"
                onClick={() => updateOne(selected.id, { anchor: flipAccessoryZ(selected).anchor }, { recordUndo: true })}
              >
                <FlipVertical2 className="h-3.5 w-3.5" /> Flip Z
              </button>
              {onStartPlacement && (
                placementMode?.active ? (
                  <button
                    type="button" className="pcb-chip-active inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium"
                    data-testid="accessory-cancel-place-btn"
                    onClick={() => onCancelPlacement?.()}
                  >
                    <MapPin className="h-3.5 w-3.5" /> Cancel place (Esc)
                  </button>
                ) : (
                  <button
                    type="button" className={btnCls} disabled={selected.locked}
                    data-testid="accessory-place-board-btn"
                    title={`Click ${selected.side} board plane to place (Esc cancels)`}
                    onClick={() => onStartPlacement(selected.side)}
                  >
                    <MapPin className="h-3.5 w-3.5" /> Place on board
                  </button>
                )
              )}
            </div>
            <div className="pcb-text-muted text-[11px]">
              Tip: hold <kbd className="font-mono">Alt</kbd>+drag in 3D for XY, <kbd className="font-mono">Shift</kbd>+drag for Z (one undo step).
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                <span className="pcb-text-muted">Finish</span>
                <select
                  aria-label="Material finish preset"
                  data-testid="accessory-material-preset"
                  className={inputCls}
                  value={selected.material?.preset ?? 'original'}
                  onChange={(e) => {
                    const preset = e.target.value as AccessoryMaterialPreset;
                    updateOne(selected.id, {
                      material: preset === 'custom'
                        ? { preset: 'custom', customColorHex: selected.material?.customColorHex ?? '#3b82f6' }
                        : { preset },
                    });
                  }}
                >
                  <option value="original">Original CAD</option>
                  {Object.entries(ACCESSORY_MATERIAL_PRESETS).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                  <option value="custom">Custom tint…</option>
                </select>
              </label>
              {selected.material?.preset === 'custom' && (
                <input
                  type="color"
                  aria-label="Custom accessory tint color"
                  data-testid="accessory-material-color"
                  className="h-7 w-9 cursor-pointer rounded border border-[var(--pcb-border)] bg-transparent p-0.5"
                  value={selected.material.customColorHex ?? '#3b82f6'}
                  onChange={(e) => updateOne(selected.id, {
                    material: { preset: 'custom', customColorHex: e.target.value },
                  })}
                />
              )}
              {vaultModels.length > 1 && (
                <label className="flex items-center gap-1">
                  <span className="pcb-text-muted">Model</span>
                  <select
                    aria-label="Swap accessory 3D model"
                    data-testid="accessory-model-swap"
                    className={`${inputCls} max-w-[160px]`}
                    value={selected.modelId}
                    onChange={(e) => updateOne(selected.id, { modelId: e.target.value }, { recordUndo: true })}
                  >
                    {vaultModels.map((m) => (
                      <option key={m.id} value={m.id}>{m.displayName || m.name}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <label className="flex items-center gap-2">
              <span className="pcb-text-muted">Opacity</span>
              <input
                type="range" min={0.05} max={1} step={0.05}
                data-testid="accessory-opacity"
                aria-label="Accessory opacity"
                value={selected.opacity ?? 1}
                onChange={(e) => updateOne(selected.id, { opacity: Number(e.target.value) })}
              />
              <span className="pcb-text-muted font-mono">{Math.round((selected.opacity ?? 1) * 100)}%</span>
              <span className="pcb-text-muted">(multiplies X-ray)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1">
              <Magnet className="h-3.5 w-3.5" />
              <select
                aria-label="Snap target kind filter"
                data-testid="accessory-snap-kind-filter"
                className={inputCls}
                value={snapKindFilter}
                onChange={(e) => {
                  setSnapKindFilter(e.target.value as 'all' | SnapTargetKind);
                  setSnapChoice('');
                }}
              >
                <option value="all">All kinds</option>
                <option value="pin">Pins</option>
                <option value="pad">Pads</option>
                <option value="component">Components</option>
                <option value="board-edge">Board edge</option>
              </select>
              <input
                type="search"
                aria-label="Search snap targets"
                data-testid="accessory-snap-search"
                className={`${inputCls} w-28`}
                placeholder="Search RefDes…"
                value={snapSearch}
                onChange={(e) => { setSnapSearch(e.target.value); setSnapChoice(''); }}
              />
              <select
                aria-label="Snap target (pin / pad / board edge)"
                data-testid="accessory-snap-target"
                className={`${inputCls} max-w-[220px]`}
                value={snapChoice}
                onChange={(e) => setSnapChoice(e.target.value)}
              >
                <option value="">Snap to pin/pad/edge… ({snapTargets.length} within 40 mm)</option>
                {snapTargets.map((t, i) => (
                  <option key={`${t.kind}-${t.label}-${i}`} value={i}>
                    {t.kind}: {t.label} ({t.xMm.toFixed(2)}, {t.yMm.toFixed(2)})
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1">
                <input
                  type="checkbox" checked={snapAlignRotation}
                  onChange={(e) => setSnapAlignRotation(e.target.checked)}
                />
                <span className="pcb-text-muted">align rotation</span>
              </label>
              <button
                type="button" className={btnCls}
                data-testid="accessory-snap-apply-btn"
                disabled={selected.locked || snapChoice === '' || !snapTargets[Number(snapChoice)]}
                onClick={() => {
                  const target = snapTargets[Number(snapChoice)];
                  if (!target) return;
                  onChangeAccessories(
                    accessories.map((a) => (a.id === selected.id
                      ? snapAccessoryToTarget(a, target, anchorLookup, { alignRotation: snapAlignRotation })
                      : a)),
                    { recordUndo: true },
                  );
                  onToast?.(`Snapped "${selected.label}" to ${target.kind} ${target.label} (undo available).`);
                }}
              >Snap</button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Grid2x2 className="h-3.5 w-3.5" />
              <span className="pcb-text-muted">Array</span>
              {([
                ['Rows', arrayRows, setArrayRows, 'accessory-array-rows'],
                ['Cols', arrayCols, setArrayCols, 'accessory-array-cols'],
                ['Pitch X mm', arrayPitchX, setArrayPitchX, 'accessory-array-pitch-x'],
                ['Pitch Y mm', arrayPitchY, setArrayPitchY, 'accessory-array-pitch-y'],
              ] as const).map(([lbl, val, setter, testId]) => (
                <label key={testId} className="flex items-center gap-0.5">
                  <span className="pcb-text-muted">{lbl}</span>
                  <input
                    type="number" className={`${inputCls} w-16 font-mono`}
                    data-testid={testId} value={val}
                    onChange={(e) => setter(Number(e.target.value) || 0)}
                  />
                </label>
              ))}
              <button
                type="button" className={btnCls}
                data-testid="accessory-array-apply-btn"
                onClick={() => {
                  const copies = arrayAccessory(selected, {
                    rows: arrayRows, cols: arrayCols,
                    pitchXMm: arrayPitchX, pitchYMm: arrayPitchY,
                    existingRefDes: takenRefs,
                  });
                  if (copies.length === 0) { onToast?.('Array needs rows×cols > 1.'); return; }
                  onChangeAccessories([...accessories, ...copies], { recordUndo: true });
                  onToast?.(`Created ${copies.length} array copie(s) of "${selected.label}" (undo available).`);
                }}
              >Create array</button>
            </div>
          </div>

          {selectedFit && (
            <div className="space-y-1 rounded border border-[var(--pcb-border)] p-2" data-testid="accessory-fit-panel">
              <div className="pcb-text-primary font-medium">
                Fit / clearance{selectedFit.estimated ? ' (estimated bounds — model not loaded yet)' : ''}
              </div>
              <div className="pcb-text-muted">
                {selectedFit.collisionCount > 0
                  ? `⚠ ${selectedFit.collisionCount} estimated collision(s). `
                  : 'No estimated collisions. '}
                {selectedFit.minClearanceMm !== null
                  ? `Min clearance ${selectedFit.minClearanceMm.toFixed(3)} mm${selectedFit.nearestRefDes ? ` to ${selectedFit.nearestRefDes}` : ''}. `
                  : 'No components within search radius. '}
                {selectedFit.boardEdgeClearanceMm !== null
                  ? selectedFit.overhangsBoard
                    ? `⚠ Overhangs board edge by ${Math.abs(selectedFit.boardEdgeClearanceMm).toFixed(3)} mm.`
                    : `Board-edge clearance ${selectedFit.boardEdgeClearanceMm.toFixed(3)} mm.`
                  : 'Board outline unavailable.'}
              </div>
              {selectedFit.entries.length > 0 && (
                <ul className="space-y-0.5" aria-label="Nearest components">
                  {selectedFit.entries.map((e) => (
                    <li key={e.componentId}>
                      <button
                        type="button"
                        className={`${btnCls} w-full justify-between ${e.collision && !e.isAnchor ? 'pcb-badge-danger' : ''}`}
                        data-testid="accessory-fit-entry"
                        title="Highlight this component in 3D"
                        onClick={() => onFocusComponent?.(e.componentId)}
                      >
                        <span className="font-mono">{e.refDes}{e.isAnchor ? ' (anchor)' : ''}</span>
                        <span className="font-mono">
                          {e.collision
                            ? `overlap ${e.overlapDepthMm.toFixed(3)} mm`
                            : `clr ${e.clearance3dMm.toFixed(3)} mm (XY ${e.clearanceXyMm.toFixed(3)})`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {selectedFit.truncated && (
                <div className="pcb-text-muted">List capped; more components within search radius.</div>
              )}
              {accessoryPairFit && (accessoryPairFit.pairs.length > 0 || accessoryPairFit.skippedHiddenCount > 0) && (
                <div className="space-y-0.5 border-t border-[var(--pcb-border)] pt-1" data-testid="accessory-pair-fit-panel">
                  <div className="pcb-text-primary font-medium">
                    Accessory-to-accessory ({accessoryPairFit.collisionCount} collision{accessoryPairFit.collisionCount === 1 ? '' : 's'})
                    {accessoryPairFit.skippedHiddenCount > 0
                      ? ` · ${accessoryPairFit.skippedHiddenCount} hidden excluded`
                      : ''}
                  </div>
                  {accessoryPairFit.pairs.map((p) => (
                    <div
                      key={`${p.idA}|${p.idB}`}
                      data-testid="accessory-pair-fit-entry"
                      className={`flex justify-between rounded px-1.5 py-0.5 font-mono text-[11px] ${p.collision ? 'pcb-badge-danger' : 'pcb-text-muted'}`}
                    >
                      <span className="truncate">{p.labelA} ↔ {p.labelB}{p.lockedPair ? ' (locked)' : ''}</span>
                      <span className="shrink-0 pl-1">
                        {p.collision ? `overlap ${p.overlapDepthMm.toFixed(3)} mm` : `clr ${p.clearance3dMm.toFixed(3)} mm`}
                      </span>
                    </div>
                  ))}
                  {accessoryPairFit.truncated && (
                    <div className="pcb-text-muted">Pair list capped.</div>
                  )}
                </div>
              )}
              <div className="pcb-text-muted">{selectedFit.caveat}</div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1" data-testid="accessory-measure-panel">
            <span className="pcb-text-muted">Measure to part</span>
            <select
              aria-label="Measure accessory to component"
              data-testid="accessory-measure-target"
              className={inputCls}
              value={measureRefDes}
              onChange={(e) => setMeasureRefDes(e.target.value)}
            >
              <option value="">Select RefDes…</option>
              {boardBomRows.map((r) => (
                <option key={r.id} value={r.refDes}>{r.refDes}</option>
              ))}
            </select>
            {measureResult && (
              <span className="pcb-text-primary font-mono" data-testid="accessory-measure-result">
                {measureResult.label}: centre {measureResult.centerDistanceMm.toFixed(3)} mm,
                XY {measureResult.xyDistanceMm.toFixed(3)} mm,
                clearance {measureResult.clearance3dMm.toFixed(3)} mm
                {measureResult.estimated ? ' (estimated)' : ''}
              </span>
            )}
          </div>

          <label className="flex min-h-[28px] cursor-pointer items-center gap-2 pt-1">
            <input
              type="checkbox"
              data-testid="accessory-include-bom-toggle"
              checked={selected.includeInBom}
              onChange={(e) => updateOne(selected.id, {
                includeInBom: e.target.checked,
                bom: selected.bom ?? {
                  refDes: nextAvailableRefDes('SP1', takenRefs),
                  partNumber: selected.label,
                  populate: 'YES',
                  qty: 1,
                },
              })}
            />
            <span className="pcb-text-primary font-medium">Include in BOM (optional)</span>
          </label>

          {selected.includeInBom && selected.bom && (
            <div className="grid grid-cols-2 gap-1.5 rounded border border-[var(--pcb-border)] p-2" data-testid="accessory-bom-fields">
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">RefDes</span>
                <input
                  className={`${inputCls} font-mono`}
                  data-testid="accessory-bom-refdes"
                  value={selected.bom.refDes}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, refDes: e.target.value } })}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Part Number / MPN</span>
                <input
                  className={inputCls}
                  data-testid="accessory-bom-mpn"
                  value={selected.bom.partNumber}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, partNumber: e.target.value } })}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Description</span>
                <input
                  className={inputCls}
                  value={selected.bom.description ?? ''}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, description: e.target.value } })}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Manufacturer</span>
                <input
                  className={inputCls}
                  value={selected.bom.manufacturer ?? ''}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, manufacturer: e.target.value } })}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Populate</span>
                <select
                  className={inputCls}
                  value={selected.bom.populate}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, populate: e.target.value === 'NO' ? 'NO' : 'YES' } })}
                >
                  <option value="YES">YES</option>
                  <option value="NO">NO (DNP)</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="pcb-text-muted">Qty</span>
                <input
                  type="number"
                  min={1}
                  className={`${inputCls} font-mono`}
                  value={selected.bom.qty}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, qty: Math.max(1, Math.round(Number(e.target.value) || 1)) } })}
                />
              </label>
              <label className="col-span-2 flex flex-col gap-0.5">
                <span className="pcb-text-muted">Notes</span>
                <input
                  className={inputCls}
                  value={selected.bom.notes ?? ''}
                  onChange={(e) => updateOne(selected.id, { bom: { ...selected.bom!, notes: e.target.value } })}
                />
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
