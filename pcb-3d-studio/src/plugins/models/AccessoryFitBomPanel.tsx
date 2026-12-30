import { nextAvailableRefDes, type UserAccessory } from './userAccessories';
import type {
  AccessoryFitReport,
  AccessoryMeasureResult,
  AccessoryToAccessoryReport,
} from './accessoryFit';

export interface AccessoryFitBomPanelProps {
  selected: UserAccessory;
  selectedFit?: AccessoryFitReport | null;
  accessoryPairFit?: AccessoryToAccessoryReport | null;
  boardBomRows: ReadonlyArray<{ id: string; refDes: string }>;
  measureRefDes: string;
  onChangeMeasureRefDes: (refDes: string) => void;
  measureResult?: AccessoryMeasureResult | null;
  takenRefs: Set<string>;
  onUpdateOne: (id: string, patch: Partial<UserAccessory>) => void;
  onFocusComponent?: (componentId: string) => void;
  btnCls: string;
  inputCls: string;
}

export function AccessoryFitBomPanel({
  selected,
  selectedFit,
  accessoryPairFit,
  boardBomRows,
  measureRefDes,
  onChangeMeasureRefDes,
  measureResult,
  takenRefs,
  onUpdateOne,
  onFocusComponent,
  btnCls,
  inputCls,
}: AccessoryFitBomPanelProps) {
  return (
    <>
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
          onChange={(e) => onChangeMeasureRefDes(e.target.value)}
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
          onChange={(e) => onUpdateOne(selected.id, {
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
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, refDes: e.target.value } })}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="pcb-text-muted">Part Number / MPN</span>
            <input
              className={inputCls}
              data-testid="accessory-bom-mpn"
              value={selected.bom.partNumber}
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, partNumber: e.target.value } })}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="pcb-text-muted">Description</span>
            <input
              className={inputCls}
              value={selected.bom.description ?? ''}
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, description: e.target.value } })}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="pcb-text-muted">Manufacturer</span>
            <input
              className={inputCls}
              value={selected.bom.manufacturer ?? ''}
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, manufacturer: e.target.value } })}
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="pcb-text-muted">Populate</span>
            <select
              className={inputCls}
              value={selected.bom.populate}
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, populate: e.target.value === 'NO' ? 'NO' : 'YES' } })}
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
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, qty: Math.max(1, Math.round(Number(e.target.value) || 1)) } })}
            />
          </label>
          <label className="col-span-2 flex flex-col gap-0.5">
            <span className="pcb-text-muted">Notes</span>
            <input
              className={inputCls}
              value={selected.bom.notes ?? ''}
              onChange={(e) => onUpdateOne(selected.id, { bom: { ...selected.bom!, notes: e.target.value } })}
            />
          </label>
        </div>
      )}
    </>
  );
}
