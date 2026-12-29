/**
 * UI Section inside Explore -> 3D Models (RuntimeModelsPanel) for uploading
 * standalone .stp/.step/.glb/.gltf/.obj accessory models, positioning them
 * (board-absolute or anchored to an existing component like J1), opting into
 * BOM reflection, and exporting/importing portable bundles.
 * Uses semantic .pcb-* design tokens for dark/light WCAG AA parity.
 */
import { useRef, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BomRow } from '../../core/pluginTypes';
import type { VaultModelMeta } from './modelVaultTypes';
import {
  createAccessoryId,
  duplicateAccessory,
  nextAvailableRefDes,
  resolveAccessoryTransform,
  validateUserAccessory,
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
  /** Optional pre-selected anchor RefDes (e.g., user picked J1 in 3D). */
  suggestedAnchorRefDes?: string | null;
  onChangeAccessories: (next: UserAccessory[]) => void;
  onSelectAccessory: (id: string | null) => void;
  onUploadModelFiles: (files: FileList | File[]) => Promise<VaultModelMeta[]>;
  onExportAccessoriesPack?: () => void;
  onImportAccessoriesPack?: (file: File) => void;
  onToast?: (msg: string) => void;
}

const inputCls = 'pcb-control min-h-[28px] rounded px-1.5 py-0.5 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';
const btnCls = 'pcb-control inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40';

export function UserAccessoriesSection({
  boardSha256,
  accessories,
  selectedAccessoryId,
  vaultModels,
  boardBomRows,
  anchorLookup,
  suggestedAnchorRefDes,
  onChangeAccessories,
  onSelectAccessory,
  onUploadModelFiles,
  onExportAccessoriesPack,
  onImportAccessoriesPack,
  onToast,
}: UserAccessoriesSectionProps) {
  const uploadRef = useRef<HTMLInputElement>(null);
  const importPackRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const selected = accessories.find((a) => a.id === selectedAccessoryId) ?? null;
  const takenRefs = new Set([
    ...boardBomRows.map((r) => r.refDes),
    ...accessories.filter((a) => a.id !== selected?.id && a.includeInBom).map((a) => a.bom?.refDes ?? ''),
  ]);

  const updateOne = (id: string, patch: Partial<UserAccessory>) => {
    const next = accessories.map((a) => (
      a.id === id ? { ...a, ...patch, updatedAt: Date.now() } : a
    ));
    onChangeAccessories(next);
  };

  const addFromModel = (model: VaultModelMeta) => {
    const anchorRef = suggestedAnchorRefDes?.trim() || '';
    const now = Date.now();
    const acc: UserAccessory = {
      id: createAccessoryId(),
      boardSha256,
      label: model.displayName || model.stem || model.name,
      modelId: model.id,
      side: 'TOP',
      anchor: anchorRef
        ? { kind: 'component', refDes: anchorRef, dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] }
        : { kind: 'board', xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
      scale: 1,
      visible: true,
      includeInBom: false,
      bom: {
        refDes: nextAvailableRefDes('SP1', takenRefs),
        partNumber: model.stem || model.name,
        description: model.displayName || model.name,
        populate: 'YES',
        qty: 1,
      },
      createdAt: now,
      updatedAt: now,
    };
    onChangeAccessories([...accessories, acc]);
    onSelectAccessory(acc.id);
    onToast?.(anchorRef
      ? `Added accessory "${acc.label}" anchored to ${anchorRef}. Adjust position below.`
      : `Added accessory "${acc.label}" at board origin. Adjust position below.`);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const imported = await onUploadModelFiles(files);
      for (const m of imported) addFromModel(m);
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
                {acc.includeInBom && (
                  <span className="pcb-badge-info rounded px-1.5 py-0.5 font-mono text-[11px]">
                    BOM: {acc.bom?.refDes || 'unset'}
                  </span>
                )}
                <span className="pcb-text-muted text-[11px]">
                  {acc.anchor.kind === 'component' ? `@${acc.anchor.refDes}` : 'board'} · {acc.side}
                </span>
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
                  aria-label={`Mirror ${acc.label} across X`}
                  title="Duplicate & mirror X (for left/right spacers)"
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
                  aria-label={`Delete ${acc.label}`}
                  onClick={() => {
                    onChangeAccessories(accessories.filter((x) => x.id !== acc.id));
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
                value={selected.anchor.kind}
                onChange={(e) => {
                  const kind = e.target.value === 'component' ? 'component' : 'board';
                  const rot = selected.anchor.rotationDeg;
                  updateOne(selected.id, {
                    anchor: kind === 'component'
                      ? { kind: 'component', refDes: suggestedAnchorRefDes || boardBomRows[0]?.refDes || '', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: rot }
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
                step={0.01}
                min={0.01}
                className={`${inputCls} font-mono`}
                value={selected.scale}
                onChange={(e) => updateOne(selected.id, { scale: Math.max(0.001, Number(e.target.value) || 1) })}
              />
            </label>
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
