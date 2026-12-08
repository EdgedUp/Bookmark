import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useCrossProbeStore } from '../store/useCrossProbeStore';
import type { BomColumnKey, BomColumnMapping } from '../types/ecad';

const FIELD_LABELS: Array<{ key: BomColumnKey; label: string }> = [
  { key: 'findNumber', label: 'Item / Find Number' },
  { key: 'refDes', label: 'Reference Designator (RefDes)' },
  { key: 'partNumber', label: 'Part Number / MIL-SPEC' },
  { key: 'description', label: 'Description / Nomenclature' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'manufacturer', label: 'Manufacturer / CAGE' },
];

export const ColumnMappingDrawer: React.FC = () => {
  const open = useCrossProbeStore((s) => s.mappingDrawerOpen);
  const setOpen = useCrossProbeStore((s) => s.setMappingDrawerOpen);
  const rawBomMatrix = useCrossProbeStore((s) => s.rawBomMatrix);
  const bomHeaderRowIndex = useCrossProbeStore((s) => s.bomHeaderRowIndex);
  const bomMapping = useCrossProbeStore((s) => s.bomMapping);
  const bomSheetNames = useCrossProbeStore((s) => s.bomSheetNames);
  const bomActiveSheetName = useCrossProbeStore((s) => s.bomActiveSheetName);
  const selectBomSheet = useCrossProbeStore((s) => s.selectBomSheet);
  const updateBomMapping = useCrossProbeStore((s) => s.updateBomMapping);

  const [headerIdx, setHeaderIdx] = useState(bomHeaderRowIndex);
  const [draft, setDraft] = useState<BomColumnMapping>(bomMapping);

  useEffect(() => {
    setHeaderIdx(bomHeaderRowIndex);
    setDraft(bomMapping);
  }, [open, bomHeaderRowIndex, bomMapping, bomActiveSheetName]);

  if (!open) return null;

  const headerRow = rawBomMatrix[headerIdx] || [];
  const colOptions = headerRow.map((c, idx) => ({
    idx,
    label: String(c ?? '').trim() || `Column ${idx + 1}`,
  }));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full flex flex-col p-4 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">BOM Column Mapping</h2>
            <p className="text-[11px] text-slate-400">Override auto-detected worksheet, header row, or column assignments.</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto py-4 space-y-4">
          {bomSheetNames.length > 1 && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Excel Worksheet</span>
              <select
                id="bomSheetPicker"
                aria-label="Excel Worksheet"
                value={bomActiveSheetName || bomSheetNames[0]}
                onChange={(e) => void selectBomSheet(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
              >
                {bomSheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">Header Row Index (0-based)</span>
            <select
              value={headerIdx}
              onChange={(e) => setHeaderIdx(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
            >
              {rawBomMatrix.slice(0, 25).map((row, idx) => (
                <option key={idx} value={idx}>
                  Row {idx + 1}: {row.slice(0, 4).map((x) => String(x ?? '')).join(' | ')}
                </option>
              ))}
            </select>
          </label>

          {FIELD_LABELS.map((f) => (
            <label key={f.key} className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">{f.label}</span>
              <select
                value={draft[f.key] ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [f.key]: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100"
              >
                <option value="">— Unmapped —</option>
                {colOptions.map((o) => (
                  <option key={o.idx} value={o.idx}>
                    [{o.idx + 1}] {o.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-3 py-1.5 rounded text-xs bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void updateBomMapping(headerIdx, draft)}
            className="px-3 py-1.5 rounded text-xs font-semibold bg-cyan-600 text-slate-950 hover:bg-cyan-500"
          >
            Apply &amp; Re-Index
          </button>
        </div>
      </div>
    </div>
  );
};
