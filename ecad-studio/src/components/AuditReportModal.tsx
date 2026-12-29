import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, Hash, HelpCircle, Layers, MapPin, Search, X } from 'lucide-react';
import { selectAuditReport, useCrossProbeStore } from '../store/useCrossProbeStore';
import type { PbaBalloonStatus } from '../types/ecad';
import { diagnoseMissingRefDes, type MissingRefDesDiagnostic } from '../utils/matchDiagnostics';
import { DEFAULT_EXCLUSION_ZONES } from '../utils/pdfIndexer';
import {
  copyToClipboard,
  downloadTextFile,
  exportResultMessage,
  getActiveExportContext,
} from '../utils/exportGateway';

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
  const report = useCrossProbeStore(selectAuditReport);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const selectBomRow = useCrossProbeStore((s) => s.selectBomRow);
  const setPbaProbeMode = useCrossProbeStore((s) => s.setPbaProbeMode);
  const focusOrphan = useCrossProbeStore((s) => s.focusOrphan);
  const schematicIndex = useCrossProbeStore((s) => s.schematicIndex);
  const pbaIndex = useCrossProbeStore((s) => s.pbaIndex);
  const excludeTitleBlock = useCrossProbeStore((s) => s.excludeTitleBlock);
  const customExclusionZones = useCrossProbeStore((s) => s.customExclusionZones);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<AuditTab>('coverage');
  const [diagnostic, setDiagnostic] = useState<MissingRefDesDiagnostic | null>(null);
  const [customDiagRef, setCustomDiagRef] = useState('');
  const [customDiagDoc, setCustomDiagDoc] = useState<'schematic' | 'pba'>('schematic');

  if (!open) return null;

  const rec = report.reconciliation;

  const runDiagnostic = (rd: string, docType: 'schematic' | 'pba') => {
    const clean = rd.trim().toUpperCase();
    if (!clean) return;
    const baseZones = excludeTitleBlock ? DEFAULT_EXCLUSION_ZONES : [];
    const idx = docType === 'schematic' ? schematicIndex : pbaIndex;
    const zones = [...baseZones, ...(customExclusionZones[docType] || [])];
    setDiagnostic(diagnoseMissingRefDes(clean, docType, idx, zones));
  };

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
    const res = downloadTextFile(
      lines.join('\n'),
      'ecad-qa-audit-discrepancies.csv',
      'text/csv;charset=utf-8',
      { sourceFingerprint: getActiveExportContext().projectIdentity.sourceFingerprint },
    );
    useCrossProbeStore.getState().setExportNotice({
      tone: res.ok ? 'info' : 'error',
      message: exportResultMessage(res, `Exported ${res.ok ? res.fileName : 'audit CSV'}`),
    });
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
    const sourceFingerprint = getActiveExportContext().projectIdentity.sourceFingerprint;
    void copyToClipboard(md, { format: 'md', sourceFingerprint }).then((res) => {
      useCrossProbeStore.getState().setExportNotice({
        tone: res.ok ? 'info' : 'error',
        message: exportResultMessage(res, 'Audit Markdown copied to clipboard'),
      });
      if (res.ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      }
    });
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
          <div className="flex-1 overflow-auto p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                    <div key={m.refDes} className="inline-flex items-center rounded border border-amber-500/30 bg-amber-500/15 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => jump(m.refDes, m.rowId)}
                        className="px-2 py-0.5 text-amber-200 font-mono hover:bg-amber-500/25"
                      >
                        {m.refDes}
                      </button>
                      <button
                        type="button"
                        onClick={() => runDiagnostic(m.refDes, 'schematic')}
                        className="px-1.5 py-0.5 text-cyan-300 hover:bg-cyan-500/20 border-l border-amber-500/30 font-bold"
                        title={`Why didn't ${m.refDes} match in Schematic?`}
                      >
                        ?
                      </button>
                    </div>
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
                    <div key={m.refDes} className="inline-flex items-center rounded border border-amber-500/30 bg-amber-500/15 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => jump(m.refDes, m.rowId)}
                        className="px-2 py-0.5 text-amber-200 font-mono hover:bg-amber-500/25"
                      >
                        {m.refDes}
                      </button>
                      <button
                        type="button"
                        onClick={() => runDiagnostic(m.refDes, 'pba')}
                        className="px-1.5 py-0.5 text-cyan-300 hover:bg-cyan-500/20 border-l border-amber-500/30 font-bold"
                        title={`Why didn't ${m.refDes} match in PBA?`}
                      >
                        ?
                      </button>
                    </div>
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

          {/* "Why Didn't It Match?" Drawing Diagnostics Panel */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
                <h3 className="font-semibold text-cyan-300">
                  &ldquo;Why Didn&apos;t It Match?&rdquo; Drawing Diagnostics
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  id="diagRefInput"
                  value={customDiagRef}
                  onChange={(e) => setCustomDiagRef(e.target.value)}
                  placeholder="RefDes (e.g. R107)"
                  className="w-32 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
                />
                <select
                  value={customDiagDoc}
                  onChange={(e) => setCustomDiagDoc(e.target.value as 'schematic' | 'pba')}
                  className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option value="schematic">Schematic</option>
                  <option value="pba">PBA</option>
                </select>
                <button
                  type="button"
                  id="runDiagBtn"
                  onClick={() => runDiagnostic(customDiagRef, customDiagDoc)}
                  className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-500/40 text-[11px] font-medium flex items-center gap-1"
                >
                  <Search className="w-3 h-3" />
                  Diagnose
                </button>
              </div>
            </div>

            {!diagnostic ? (
              <p className="text-[11px] text-slate-400">
                Click <span className="font-mono text-cyan-300">?</span> next to any missing RefDes above (or enter one manually) to inspect raw PDF text runs, split spans, and exclusion zones.
              </p>
            ) : (
              <div className="p-2.5 rounded bg-slate-900/90 border border-slate-700 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-cyan-300">{diagnostic.refDes}</span>
                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {diagnostic.docType}
                    </span>
                    <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      {diagnostic.reason}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDiagnostic(null)}
                    className="text-[11px] text-slate-400 hover:text-slate-200"
                  >
                    Clear
                  </button>
                </div>
                <p className="text-xs text-slate-200">{diagnostic.summary}</p>
                {diagnostic.hints.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-400">
                    {diagnostic.hints.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
                {diagnostic.matches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {diagnostic.matches.map((m, idx) => (
                      <button
                        key={`${m.page}-${idx}`}
                        type="button"
                        onClick={() => {
                          focusOrphan({ docType: diagnostic.docType, token: m.text, page: m.page, box: m.box });
                          setOpen(false);
                        }}
                        className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 font-mono text-[11px]"
                      >
                        p.{m.page}: &ldquo;{m.text}&rdquo; ({m.tag})
                      </button>
                    ))}
                  </div>
                )}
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
