import React from 'react';
import { AlertTriangle, Ban, CheckCircle2, Download, Sparkles, X } from 'lucide-react';
import { selectDnpAudit, useCrossProbeStore } from '../store/useCrossProbeStore';
import type { DnpMatchStatus } from '../types/ecad';
import {
  downloadTextFile,
  exportResultMessage,
  getActiveExportContext,
} from '../utils/exportGateway';

const STATUS_BADGE: Record<DnpMatchStatus, { label: string; cls: string }> = {
  'matched-dnp': {
    label: 'Matched DNP',
    cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  'bom-stuff-conflict': {
    label: 'BOM Stuff Conflict!',
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  'bom-only-dnp': {
    label: 'BOM-Only DNP',
    cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  'not-in-bom': {
    label: 'Not in BOM',
    cls: 'bg-slate-800 text-slate-300 border-slate-600',
  },
};

export const DnpVerifierModal: React.FC = () => {
  const open = useCrossProbeStore((s) => s.dnpModalOpen);
  const setOpen = useCrossProbeStore((s) => s.setDnpModalOpen);
  const schematicDnpInput = useCrossProbeStore((s) => s.schematicDnpInput);
  const setSchematicDnpInput = useCrossProbeStore((s) => s.setSchematicDnpInput);
  const showDnpOverlay = useCrossProbeStore((s) => s.showDnpOverlay);
  const setShowDnpOverlay = useCrossProbeStore((s) => s.setShowDnpOverlay);
  const audit = useCrossProbeStore(selectDnpAudit);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const focusOrphan = useCrossProbeStore((s) => s.focusOrphan);
  const schematicIndex = useCrossProbeStore((s) => s.schematicIndex);
  const pbaIndex = useCrossProbeStore((s) => s.pbaIndex);

  if (!open) return null;

  const jumpToDnpItem = (it: (typeof audit.items)[number]) => {
    const inSchIndexed = Boolean(schematicIndex?.byParentRefDes[it.refDes]?.length);
    const inPbaIndexed = Boolean(pbaIndex?.byParentRefDes[it.refDes]?.length);
    if (it.bomRowId || inSchIndexed || inPbaIndexed) {
      selectRefDes(it.refDes, { bomRowId: it.bomRowId });
      setOpen(false);
      return;
    }
    const up = it.refDes.toUpperCase();
    const schOrphan = (schematicIndex?.orphanTokens || []).find(
      (o) => o.token.toUpperCase() === up || o.token.toUpperCase().startsWith(up)
    );
    if (schOrphan) {
      focusOrphan({ docType: 'schematic', token: schOrphan.token, page: schOrphan.page, box: schOrphan.box });
      setOpen(false);
      return;
    }
    const pbaOrphan = (pbaIndex?.orphanTokens || []).find(
      (o) => o.token.toUpperCase() === up || o.token.toUpperCase().startsWith(up)
    );
    if (pbaOrphan) {
      focusOrphan({ docType: 'pba', token: pbaOrphan.token, page: pbaOrphan.page, box: pbaOrphan.box });
      setOpen(false);
      return;
    }
    selectRefDes(it.refDes, { bomRowId: it.bomRowId });
    setOpen(false);
  };

  const exportCsv = () => {
    const lines = ['RefDes,Status,InSchematicDnpList,InBomAsDnp,InBomAsPopulated,SchematicPages,PbaPages,PartNumber'];
    audit.items.forEach((it) => {
      lines.push(
        `${it.refDes},${it.status},${it.inSchematicDnpInput},${it.inBomAsDnp},${it.inBomAsPopulated},"${it.onSchematicPages.join(' ')}","${it.onPbaPages.join(' ')}","${it.partNumber}"`
      );
    });
    const res = downloadTextFile(
      lines.join('\n'),
      'ecad-dnp-3way-verification.csv',
      'text/csv;charset=utf-8',
      { sourceFingerprint: getActiveExportContext().projectIdentity.sourceFingerprint },
    );
    useCrossProbeStore.getState().setExportNotice({
      tone: res.ok ? 'info' : 'error',
      message: exportResultMessage(res, `Exported ${res.ok ? res.fileName : 'DNP verification CSV'}`),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ban className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                3-Way DNP / DNI Verification (Schematic ↔ PBA Drawing ↔ BOM)
              </h2>
              <p className="text-[11px] text-slate-400">
                Enter the Do Not Populate list from the PBA Drawing DNP Table or Schematic notes — DNP parts should appear on both drawings and be omitted (or marked DNP) on the BOM.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="loadSampleDnpBtn"
              onClick={() => setSchematicDnpInput('R107, C15, TP9')}
              className="px-2 py-1 rounded text-[11px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" />
              Sample DNP List
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!audit.items.length}
              className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded hover:bg-slate-800 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-auto flex-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="dnpInputTextarea" className="text-xs font-medium text-slate-300">
                PBA Drawing DNP Table / Schematic DNP List (comma, space, or range expressions like <span className="font-mono text-cyan-300">C14-C15</span>)
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDnpOverlay}
                  onChange={(e) => setShowDnpOverlay(e.target.checked)}
                  className="accent-amber-400"
                />
                Show Hatched DNP Overlay on Drawings
              </label>
            </div>
            <textarea
              id="dnpInputTextarea"
              rows={2}
              value={schematicDnpInput}
              onChange={(e) => setSchematicDnpInput(e.target.value)}
              placeholder="e.g. R107, C14-C15, TP9"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* 3-Way Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="bg-slate-950 border border-emerald-500/30 rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Matched DNP</div>
              <div className="text-lg font-mono font-bold text-emerald-400">{audit.matchedCount}</div>
            </div>
            <div className="bg-slate-950 border border-rose-500/40 rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">BOM Stuff Conflicts</div>
              <div className="text-lg font-mono font-bold text-rose-400">{audit.conflictCount}</div>
            </div>
            <div className="bg-slate-950 border border-amber-500/30 rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">BOM-Only DNP</div>
              <div className="text-lg font-mono font-bold text-amber-300">{audit.bomOnlyCount}</div>
            </div>
            <div className="bg-slate-950 border border-slate-700 rounded-lg p-2.5">
              <div className="text-[10px] text-slate-400 uppercase">Not in BOM</div>
              <div className="text-lg font-mono font-bold text-slate-300">{audit.notInBomCount}</div>
            </div>
          </div>

          {/* Verification Table */}
          {audit.items.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-lg">
              No DNP items entered or detected in the BOM yet. Paste a Schematic DNP list above or click &ldquo;Sample DNP List&rdquo;.
            </div>
          ) : (
            <div className="border border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2">RefDes</th>
                    <th className="px-3 py-2">Schematic DNP</th>
                    <th className="px-3 py-2">BOM Status</th>
                    <th className="px-3 py-2">Schematic PDF</th>
                    <th className="px-3 py-2">PBA Drawing</th>
                    <th className="px-3 py-2">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {audit.items.map((it) => {
                    let badge = STATUS_BADGE[it.status];
                    if (it.status === 'not-in-bom') {
                      if (it.onSchematicPages.length > 0 && it.onPbaPages.length > 0) {
                        badge = {
                          label: 'Omitted from BOM ✓',
                          cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                        };
                      } else if (it.onSchematicPages.length > 0 || it.onPbaPages.length > 0) {
                        badge = {
                          label: 'Omitted (1 Dwg)',
                          cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
                        };
                      } else {
                        badge = {
                          label: 'Not in BOM / Dwgs',
                          cls: 'bg-slate-800 text-slate-300 border-slate-600',
                        };
                      }
                    }
                    return (
                      <tr
                        key={it.refDes}
                        onClick={() => jumpToDnpItem(it)}
                        className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                      >
                        <td className="px-3 py-2 font-mono font-bold text-cyan-300">{it.refDes}</td>
                        <td className="px-3 py-2">
                          {it.inSchematicDnpInput ? (
                            <span className="text-amber-300 font-mono">Listed</span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {it.inBomAsDnp ? (
                            <span className="text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" /> Marked DNP
                            </span>
                          ) : it.inBomAsPopulated ? (
                            <span className="text-rose-400 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> Populated ({it.partNumber})
                            </span>
                          ) : (
                            <span className="text-slate-500">Absent</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                          {it.onSchematicPages.length ? `p.${it.onSchematicPages.join(', ')}` : 'Not found'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                          {it.onPbaPages.length ? `p.${it.onPbaPages.join(', ')}` : 'Not placed'}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
