import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, Hash, Layers, MapPin, X } from 'lucide-react';
import { useCrossProbeStore } from '../store/useCrossProbeStore';
import type { PbaBalloonStatus } from '../types/ecad';

type AuditTab = 'coverage' | 'reconciliation';

const BALLOON_STATUS_BADGE: Record<PbaBalloonStatus, { label: string; cls: string }> = {
  'missing-balloons': {
    label: '0 BALLOONS',
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  'under-count': {
    label: 'UNDER-COUNT',
    cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  'over-count': {
    label: 'OVER-COUNT',
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  'multi-view': {
    label: 'MULTI-VIEW',
    cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
};

export const AuditReportModal: React.FC = () => {
  const open = useCrossProbeStore((s) => s.auditModalOpen);
  const setOpen = useCrossProbeStore((s) => s.setAuditModalOpen);
  const computeAuditReport = useCrossProbeStore((s) => s.computeAuditReport);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const selectBomRow = useCrossProbeStore((s) => s.selectBomRow);
  const setPbaProbeMode = useCrossProbeStore((s) => s.setPbaProbeMode);
  const focusOrphan = useCrossProbeStore((s) => s.focusOrphan);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<AuditTab>('coverage');

  if (!open) return null;

  const report = computeAuditReport();
  const rec = report.reconciliation;

  const jump = (rd: string, rowId: string | null) => {
    selectRefDes(rd, { bomRowId: rowId });
    setOpen(false);
  };

  const jumpRow = (rowId: string, useFindProbe = false) => {
    if (useFindProbe) setPbaProbeMode('findNumber');
    selectBomRow(rowId);
    setOpen(false);
  };

  const jumpOrphan = (
    docType: 'schematic' | 'pba',
    o: { token: string; page: number; box: { x: number; y: number; w: number; h: number; rotationDeg: number } }
  ) => {
    focusOrphan({ docType, token: o.token, page: o.page, box: o.box });
    setOpen(false);
  };

  const exportCsv = () => {
    const lines = ['Category,Token,PartNumber,Page,Details'];
    report.missingInSchematic.forEach((m) =>
      lines.push(`Missing in Schematic,${m.refDes},"${m.partNumber}",,`)
    );
    report.missingInPba.forEach((m) =>
      lines.push(`Missing in PBA,${m.refDes},"${m.partNumber}",,`)
    );
    report.orphanInSchematic.forEach((o) =>
      lines.push(`Orphan in Schematic,${o.token},,${o.page},`)
    );
    report.orphanInPba.forEach((o) =>
      lines.push(`Orphan in PBA,${o.token},,${o.page},`)
    );
    rec.qtyMismatches.forEach((q) =>
      lines.push(
        `BOM Qty Mismatch,#${q.findNumber || q.rowIndex},"${q.partNumber}",,"Stated Qty=${q.statedQty}; RefDes Count=${q.refDesCount}; Delta=${q.delta}"`
      )
    );
    rec.duplicateRefDes.forEach((d) =>
      lines.push(
        `Duplicate RefDes,${d.refDes},"${d.occurrences.map((o) => o.partNumber).join(' / ')}",,"Rows: ${d.occurrences.map((o) => `#${o.findNumber || o.rowIndex}`).join(', ')}"`
      )
    );
    rec.pbaBalloonMismatches.forEach((b) =>
      lines.push(
        `PBA Balloon (${b.status}),#${b.findNumber},"${b.partNumber}","${b.pages.join(' ')}","Expected=${b.expectedQty}; PBA Balloons=${b.pbaBalloonCount}; PBA Refs=${b.pbaRefMatchCount}"`
      )
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ecad-qa-audit-discrepancies.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyMd = () => {
    const md = [
      `### ECAD Cross-Probe QA Coverage & BOM Reconciliation Audit`,
      `- **Matched in Both**: ${report.matchedInBothCount} / ${report.totalDiscreteRefDes}`,
      `- **Missing in Schematic (${report.missingInSchematic.length})**: ${report.missingInSchematic.map((m) => m.refDes).join(', ') || 'None'}`,
      `- **Missing in PBA (${report.missingInPba.length})**: ${report.missingInPba.map((m) => m.refDes).join(', ') || 'None'}`,
      `- **Orphan in Schematic (${report.orphanInSchematic.length})**: ${report.orphanInSchematic.map((o) => `${o.token} (p.${o.page})`).join(', ') || 'None'}`,
      `- **Orphan in PBA (${report.orphanInPba.length})**: ${report.orphanInPba.map((o) => `${o.token} (p.${o.page})`).join(', ') || 'None'}`,
      `- **BOM Qty vs RefDes Mismatches (${rec.qtyMismatches.length})**: ${rec.qtyMismatches.map((q) => `#${q.findNumber || q.rowIndex} ${q.partNumber} (Qty ${q.statedQty} vs ${q.refDesCount} refs)`).join('; ') || 'None'}`,
      `- **Duplicate RefDes (${rec.duplicateRefDes.length})**: ${rec.duplicateRefDes.map((d) => d.refDes).join(', ') || 'None'}`,
      `- **PBA Balloon Mismatches (${rec.pbaBalloonMismatches.length})**: ${rec.pbaBalloonMismatches.map((b) => `#${b.findNumber} [${b.status}: ${b.pbaBalloonCount}/${b.expectedQty}]`).join('; ') || 'None'}`,
    ].join('\n');
    void navigator.clipboard?.writeText(md);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              DFM / QA Cross-Index &amp; BOM Reconciliation Audit
            </h2>
            <p className="text-[11px] text-slate-400">
              {report.matchedInBothCount} of {report.totalDiscreteRefDes} BOM RefDes matched in both Schematic &amp; PBA ·{' '}
              <span className={rec.totalIssues > 0 ? 'text-rose-300 font-medium' : 'text-emerald-400'}>
                {rec.totalIssues} Qty/Dup/Balloon issue{rec.totalIssues === 1 ? '' : 's'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="exportAuditCsvBtn"
              onClick={exportCsv}
              className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={copyMd}
              className="px-2 py-1 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              {copied ? 'Copied!' : 'Copy MD'}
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

        {/* Modal Tabs */}
        <div className="px-4 pt-2.5 border-b border-slate-800 flex items-center gap-1.5 bg-slate-950/40">
          <button
            type="button"
            onClick={() => setTab('coverage')}
            className={`px-3 py-1.5 rounded-t text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'coverage'
                ? 'border-cyan-400 text-cyan-200 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Drawing Coverage
          </button>
          <button
            type="button"
            id="auditReconciliationTabBtn"
            onClick={() => setTab('reconciliation')}
            className={`px-3 py-1.5 rounded-t text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'reconciliation'
                ? 'border-cyan-400 text-cyan-200 bg-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            Qty, Duplicate RefDes &amp; PBA Balloons
            {rec.totalIssues > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-rose-500/25 text-rose-300 border border-rose-500/40">
                {rec.totalIssues}
              </span>
            )}
          </button>
        </div>

        {tab === 'coverage' ? (
          <div className="flex-1 overflow-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                BOM Items Missing in Schematic ({report.missingInSchematic.length})
              </h3>
              {report.missingInSchematic.length === 0 ? (
                <p className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> 100% covered in Schematic
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {report.missingInSchematic.map((m) => (
                    <button
                      key={m.refDes}
                      type="button"
                      onClick={() => jump(m.refDes, m.rowId)}
                      className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30 font-mono hover:bg-amber-500/25"
                    >
                      {m.refDes}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                BOM Items Missing in PBA ({report.missingInPba.length})
              </h3>
              {report.missingInPba.length === 0 ? (
                <p className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> 100% covered in PBA
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {report.missingInPba.map((m) => (
                    <button
                      key={m.refDes}
                      type="button"
                      onClick={() => jump(m.refDes, m.rowId)}
                      className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30 font-mono hover:bg-amber-500/25"
                    >
                      {m.refDes}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-rose-300">
                Orphan RefDes in Schematic ({report.orphanInSchematic.length}) — Click to Locate
              </h3>
              {report.orphanInSchematic.length === 0 ? (
                <p className="text-slate-400">No orphan RefDes detected.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {report.orphanInSchematic.map((o, idx) => (
                    <button
                      key={`${o.token}-${idx}`}
                      type="button"
                      data-orphan-token={o.token}
                      onClick={() => jumpOrphan('schematic', o)}
                      className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-200 border border-rose-500/30 font-mono hover:bg-rose-500/30 flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      {o.token} (p.{o.page})
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-rose-300">
                Orphan RefDes in PBA ({report.orphanInPba.length}) — Click to Locate
              </h3>
              {report.orphanInPba.length === 0 ? (
                <p className="text-slate-400">No orphan RefDes detected.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {report.orphanInPba.map((o, idx) => (
                    <button
                      key={`${o.token}-${idx}`}
                      type="button"
                      data-orphan-token={o.token}
                      onClick={() => jumpOrphan('pba', o)}
                      className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-200 border border-rose-500/30 font-mono hover:bg-rose-500/30 flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      {o.token} (p.{o.page})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-auto p-4 space-y-4 text-xs">
            {/* 1. BOM Qty vs RefDes Count Mismatches */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                BOM Qty vs. RefDes Count Mismatches ({rec.qtyMismatches.length})
              </h3>
              {rec.qtyMismatches.length === 0 ? (
                <p className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Every BOM row Qty matches its expanded RefDes count.
                </p>
              ) : (
                <div className="border border-slate-800 rounded overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-2.5 py-1.5">Find #</th>
                        <th className="px-2.5 py-1.5">Part Number</th>
                        <th className="px-2.5 py-1.5 text-right">Stated Qty</th>
                        <th className="px-2.5 py-1.5 text-right">RefDes Count</th>
                        <th className="px-2.5 py-1.5 text-right">Δ</th>
                        <th className="px-2.5 py-1.5">RefDes List</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {rec.qtyMismatches.map((q) => (
                        <tr key={q.rowId} className="hover:bg-slate-900/60">
                          <td className="px-2.5 py-1.5 font-mono text-slate-300">
                            #{q.findNumber || q.rowIndex}
                          </td>
                          <td className="px-2.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => jumpRow(q.rowId)}
                              className="font-mono font-semibold text-cyan-300 hover:underline"
                            >
                              {q.partNumber || '—'}
                            </button>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-slate-200">{q.statedQty}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-amber-300">{q.refDesCount}</td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-rose-300">
                            {q.delta > 0 ? `+${q.delta}` : q.delta}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-400">
                            {q.refDesRaw}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 2. Duplicate RefDes Across BOM Rows */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Duplicate RefDes Across Multiple BOM Rows ({rec.duplicateRefDes.length})
              </h3>
              {rec.duplicateRefDes.length === 0 ? (
                <p className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> No duplicate circuit references found across BOM line items.
                </p>
              ) : (
                <div className="space-y-2">
                  {rec.duplicateRefDes.map((d) => (
                    <div
                      key={d.refDes}
                      className="p-2.5 rounded bg-slate-900/90 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono font-bold text-rose-300 text-xs">{d.refDes}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {d.occurrences.map((occ) => (
                          <button
                            key={occ.rowId}
                            type="button"
                            onClick={() => jump(d.refDes, occ.rowId)}
                            className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-cyan-300"
                            title={occ.description}
                          >
                            #{occ.findNumber || occ.rowIndex}: {occ.partNumber || '—'}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. PBA Find-Number Balloon Reconciliation */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
              <h3 className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <Hash className="w-3.5 h-3.5" />
                PBA Find-Number Balloon Count Reconciliation ({rec.pbaBalloonMismatches.length})
              </h3>
              {rec.pbaBalloonMismatches.length === 0 ? (
                <p className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> PBA Find-Number balloons match BOM quantities (or no PBA loaded).
                </p>
              ) : (
                <div className="border border-slate-800 rounded overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-900 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="px-2.5 py-1.5">Find #</th>
                        <th className="px-2.5 py-1.5">Part Number</th>
                        <th className="px-2.5 py-1.5">Status</th>
                        <th className="px-2.5 py-1.5 text-right">BOM Refs</th>
                        <th className="px-2.5 py-1.5 text-right">PBA Balloons</th>
                        <th className="px-2.5 py-1.5 text-right">PBA Refs</th>
                        <th className="px-2.5 py-1.5">Pages</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {rec.pbaBalloonMismatches.map((b) => {
                        const badge = BALLOON_STATUS_BADGE[b.status];
                        return (
                          <tr key={b.rowId} className="hover:bg-slate-900/60">
                            <td className="px-2.5 py-1.5 font-mono text-slate-200">#{b.findNumber}</td>
                            <td className="px-2.5 py-1.5">
                              <button
                                type="button"
                                onClick={() => jumpRow(b.rowId, true)}
                                className="font-mono font-semibold text-cyan-300 hover:underline"
                                title="Probe Find # balloons on PBA"
                              >
                                {b.partNumber || '—'}
                              </button>
                            </td>
                            <td className="px-2.5 py-1.5">
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-mono border ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-slate-200">{b.expectedQty}</td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-amber-300">
                              {b.pbaBalloonCount}
                            </td>
                            <td className="px-2.5 py-1.5 text-right font-mono text-slate-400">
                              {b.pbaRefMatchCount}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-400">
                              {b.pages.length ? b.pages.map((p) => `p.${p}`).join(', ') : '—'}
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
        )}
      </div>
    </div>
  );
};
