import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AlertCircle, CheckCircle2, ExternalLink, Search, Shield, X } from 'lucide-react';
import { selectDnpAudit, useCrossProbeStore } from '../store/useCrossProbeStore';
import type { BomStatusFilter } from '../types/ecad';
import { decodeMilSpecPartNumber } from '../utils/milSpecDecoder';
import { computeBomReconciliation } from '../utils/bomReconciler';
import { loadActiveProjectBom, saveActiveProjectBomFromRows } from '../utils/activeBomHandoff';

interface BomTableProps {
  searchInputRef?: React.RefObject<HTMLInputElement>;
}

export const BomTable: React.FC<BomTableProps> = ({ searchInputRef }) => {
  const bomFileName = useCrossProbeStore((s) => s.bomFileName);
  const bomRows = useCrossProbeStore((s) => s.bomRows);
  const schematicIndex = useCrossProbeStore((s) => s.schematicIndex);
  const pbaIndex = useCrossProbeStore((s) => s.pbaIndex);
  const selectedBomRowId = useCrossProbeStore((s) => s.selectedBomRowId);
  const activeRefDes = useCrossProbeStore((s) => s.activeRefDes);
  const activeSubUnit = useCrossProbeStore((s) => s.activeSubUnit);
  const hoveredRefDes = useCrossProbeStore((s) => s.hoveredRefDes);
  const ecoDiff = useCrossProbeStore((s) => s.ecoDiff);
  const ecoOverlayEnabled = useCrossProbeStore((s) => s.ecoOverlayEnabled);
  const dnpAudit = useCrossProbeStore(selectDnpAudit);
  const selectRefDes = useCrossProbeStore((s) => s.selectRefDes);
  const selectBomRow = useCrossProbeStore((s) => s.selectBomRow);
  const selectSubUnit = useCrossProbeStore((s) => s.selectSubUnit);
  const setHoveredRefDes = useCrossProbeStore((s) => s.setHoveredRefDes);
  const loadBomFromText = useCrossProbeStore((s) => s.loadBomFromText);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<BomStatusFilter>('all');
  const [handoffNote, setHandoffNote] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleSendBomTo = (targetHash: string, label: string) => {
    if (!bomRows.length) {
      setHandoffNote('Load a BOM first before sending.');
      return;
    }
    const ok = saveActiveProjectBomFromRows(bomRows, bomFileName);
    if (!ok) {
      setHandoffNote('Could not save Active Project BOM to localStorage.');
      return;
    }
    setHandoffNote(`Sent ${bomRows.length} rows → ${label}`);
    window.open(`../DLA%20MilSpec%20Finder.html${targetHash}`, '_blank', 'noopener,noreferrer');
  };

  const handleLoadActiveBom = () => {
    const rec = loadActiveProjectBom();
    if (!rec) {
      setHandoffNote('No Active Project BOM stored yet.');
      return;
    }
    void loadBomFromText(rec.text, rec.fileName).then(() => {
      setHandoffNote(`Loaded active BOM (${rec.source})`);
    });
  };

  const rowStatusMap = useMemo(() => {
    const map = new Map<string, { inSch: boolean; inPba: boolean }>();
    for (const row of bomRows) {
      const inSch =
        !schematicIndex || row.refDesList.some((rd) => Boolean(schematicIndex.byParentRefDes[rd]?.length));
      const inPba =
        !pbaIndex ||
        row.refDesList.some((rd) => Boolean(pbaIndex.byParentRefDes[rd]?.length)) ||
        Boolean(row.findNumber && pbaIndex.byFindNumber[row.findNumber.toUpperCase()]?.length);
      map.set(row.id, { inSch, inPba });
    }
    return map;
  }, [bomRows, schematicIndex, pbaIndex]);

  const reconciliation = useMemo(
    () => computeBomReconciliation(bomRows, pbaIndex),
    [bomRows, pbaIndex]
  );
  const qtyIssueRowCount = Object.keys(reconciliation.rowIssueBadges).length;

  const filteredRows = useMemo(() => {
    let regex: RegExp | null = null;
    const trimmed = query.trim();
    if (trimmed.startsWith('/') && trimmed.endsWith('/') && trimmed.length > 2) {
      try {
        regex = new RegExp(trimmed.slice(1, -1), 'i');
      } catch {
        regex = null;
      }
    }
    const qLower = trimmed.toLowerCase();

    return bomRows.filter((row) => {
      const st = rowStatusMap.get(row.id);
      if (statusFilter === 'matched-both' && (!st?.inSch || !st?.inPba)) return false;
      if (statusFilter === 'missing-schematic' && st?.inSch) return false;
      if (statusFilter === 'missing-pba' && st?.inPba) return false;
      if (statusFilter === 'dnp' && !row.refDesList.some((rd) => dnpAudit.allDnpRefDesSet.has(rd))) return false;
      if (statusFilter === 'eco-changed' && !row.refDesList.some((rd) => Boolean(ecoDiff?.changesByRefDes[rd])))
        return false;
      if (statusFilter === 'qty-issues' && !reconciliation.rowIssueBadges[row.id]?.length) return false;

      if (!qLower) return true;
      const hay = `${row.findNumber} ${row.partNumber} ${row.description} ${row.manufacturer} ${row.refDesRaw} ${row.refDesList.join(' ')}`;
      if (regex) return regex.test(hay);
      return hay.toLowerCase().includes(qLower);
    });
  }, [bomRows, query, statusFilter, rowStatusMap, dnpAudit, ecoDiff, reconciliation]);

  const virtualizer = useVirtualizer({
    count: filteredRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 68,
    overscan: 12,
  });

  // Keyboard stepping across filtered BOM rows (J/K or ArrowDown/ArrowUp)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const key = e.key.toLowerCase();
      if (key !== 'j' && key !== 'k' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (!filteredRows.length) return;
      e.preventDefault();
      const curIdx = selectedBomRowId ? filteredRows.findIndex((r) => r.id === selectedBomRowId) : -1;
      const isNext = key === 'j' || e.key === 'ArrowDown';
      const nextIdx =
        curIdx === -1
          ? isNext
            ? 0
            : filteredRows.length - 1
          : isNext
            ? Math.min(filteredRows.length - 1, curIdx + 1)
            : Math.max(0, curIdx - 1);
      const nextRow = filteredRows[nextIdx];
      if (!nextRow) return;
      selectBomRow(nextRow.id);
      virtualizer.scrollToIndex(nextIdx, { align: 'auto' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredRows, selectedBomRowId, selectBomRow, virtualizer]);

  // Sub-unit pills for active multi-gate IC (e.g., U1 -> U1A, U1B, U1C, U1D)
  const activeSubUnits = useMemo(() => {
    if (!activeRefDes || !schematicIndex) return [];
    const matches = schematicIndex.byParentRefDes[activeRefDes] || [];
    const subs = Array.from(new Set(matches.map((m) => m.subUnit).filter((s): s is string => Boolean(s))));
    return subs.sort();
  }, [activeRefDes, schematicIndex]);

  const chips: Array<{ id: BomStatusFilter; label: string }> = [
    { id: 'all', label: `All (${bomRows.length})` },
    { id: 'matched-both', label: 'Matched Both' },
    { id: 'missing-schematic', label: 'Missing Sch' },
    { id: 'missing-pba', label: 'Missing PBA' },
    { id: 'dnp', label: `DNP (${dnpAudit.items.length})` },
    ...(ecoDiff ? [{ id: 'eco-changed' as BomStatusFilter, label: `ECO Δ (${ecoDiff.changes.length})` }] : []),
    ...(reconciliation.totalIssues > 0
      ? [{ id: 'qty-issues' as BomStatusFilter, label: `Qty/Dup (${qtyIssueRowCount})` }]
      : []),
  ];

  return (
    <section className="flex flex-col h-full bg-slate-900 border-r border-slate-800 min-w-0">
      <div className="p-2.5 border-b border-slate-800 space-y-2 bg-slate-900/80">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Parts List / BOM
          </span>
          <span className="text-[11px] font-mono text-slate-400" title="Keyboard: J / K or ↑ / ↓ to step rows">
            {filteredRows.length} / {bomRows.length} rows
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
          <span className="text-slate-400 font-medium">Send BOM →</span>
          <button
            id="ecadSendToPedigreeBtn"
            type="button"
            onClick={() => handleSendBomTo('#tab=tools&importBom=1', 'Pedigree Audit')}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
          >
            Pedigree
          </button>
          <button
            id="ecadSendToValidatorBtn"
            type="button"
            onClick={() => handleSendBomTo('#tab=bomval&importBom=1', 'BOM Validator')}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
          >
            Validator
          </button>
          <button
            id="ecadSendToCapBomBtn"
            type="button"
            onClick={() => handleSendBomTo('#tab=capmatrix&sub=bom&importBom=1', 'Cap BOM')}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700"
          >
            Cap BOM
          </button>
          <button
            id="ecadLoadActiveBomBtn"
            type="button"
            onClick={handleLoadActiveBom}
            className="ml-auto px-1.5 py-0.5 rounded bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-700/60"
            title="Import BOM stored from DLA Finder tools"
          >
            Load Active BOM
          </button>
          {handoffNote && (
            <span className="w-full text-[10px] text-emerald-300/90 truncate">{handoffNote}</span>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
          <input
            ref={searchInputRef}
            id="bomSearchInput"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search RefDes, P/N, Desc, or /regex/ (Ctrl+F)"
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded bg-slate-950 border border-slate-700/80 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-2 text-slate-500 hover:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setStatusFilter(c.id)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                statusFilter === c.id
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {activeSubUnits.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-800/80">
            <span className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold mr-1">
              {activeRefDes} Gates:
            </span>
            {activeSubUnits.map((su) => (
              <button
                key={su}
                type="button"
                onClick={() => selectSubUnit(su)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono border ${
                  activeSubUnit === su
                    ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/60'
                }`}
              >
                {su}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Virtualized BOM Rows */}
      <div ref={scrollRef} className="flex-1 overflow-auto relative">
        {filteredRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {bomRows.length === 0
              ? 'Drop a .csv / .xlsx BOM or click "Load Sample Package" above.'
              : 'No BOM line items match your filter.'}
          </div>
        ) : (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative', width: '100%' }}>
            {virtualizer.getVirtualItems().map((vRow) => {
              const row = filteredRows[vRow.index];
              const isSelected = row.id === selectedBomRowId;
              const st = rowStatusMap.get(row.id);
              const bothOk = Boolean(st?.inSch && st?.inPba);

              return (
                <div
                  key={row.id}
                  data-index={vRow.index}
                  ref={virtualizer.measureElement}
                  onClick={() => selectBomRow(row.id)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className={`px-2.5 py-2 border-b border-slate-800/80 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-cyan-950/50 border-l-2 border-l-cyan-400'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {row.findNumber && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] border border-slate-700">
                          #{row.findNumber}
                        </span>
                      )}
                      <span className="font-mono text-xs font-semibold text-cyan-300 truncate">
                        {row.partNumber || '—'}
                      </span>
                      {row.partNumber && (
                        <a
                          href={`../DLA%20MilSpec%20Finder.html#tab=tools&decode=${encodeURIComponent(row.partNumber)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Decode PIN in DLA Finder"
                          onClick={(e) => e.stopPropagation()}
                          className="shrink-0 text-[10px] font-mono text-cyan-400/80 hover:text-cyan-200 hover:underline px-1 rounded bg-slate-800/80"
                        >
                          PIN
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'added') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          +ADD
                        </span>
                      )}
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'pn-changed') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          Δ P/N
                        </span>
                      )}
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'dnp-changed') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40">
                          Δ DNP
                        </span>
                      )}
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'mfr-changed') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40">
                          Δ MFR
                        </span>
                      )}
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'find-changed') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                          Δ FIND
                        </span>
                      )}
                      {ecoOverlayEnabled && ecoDiff && row.refDesList.some((rd) => ecoDiff.changesByRefDes[rd]?.status === 'desc-changed') && (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                          Δ DESC
                        </span>
                      )}
                      {(reconciliation.rowIssueBadges[row.id] || []).map((badge) => (
                        <span
                          key={badge}
                          className="px-1 py-0.2 rounded text-[9px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        >
                          {badge}
                        </span>
                      ))}
                      {row.refDesList.some((rd) =>
                        dnpAudit.items.some((d) => d.refDes === rd && d.status === 'bom-stuff-conflict')
                      ) ? (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-rose-500/20 text-rose-300 border border-rose-500/40">
                          DNP CONFLICT
                        </span>
                      ) : row.refDesList.some((rd) => dnpAudit.allDnpRefDesSet.has(rd)) ? (
                        <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-slate-800 text-amber-300 border border-amber-500/30">
                          DNP
                        </span>
                      ) : null}
                      <span className="text-[10px] font-mono text-slate-400">Qty {row.quantity}</span>
                      {bothOk ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300 truncate mt-0.5">
                    {row.description || row.manufacturer || 'No description'}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {row.refDesList.slice(0, 14).map((rd) => {
                      const isActiveRd = activeRefDes === rd;
                      const isHoveredRd = hoveredRefDes === rd;
                      return (
                        <button
                          key={rd}
                          type="button"
                          onMouseEnter={() => setHoveredRefDes(rd)}
                          onMouseLeave={() => setHoveredRefDes(null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectRefDes(rd, { bomRowId: row.id });
                          }}
                          className={`px-1.5 py-0.2 rounded font-mono text-[10px] border transition-colors ${
                            isActiveRd
                              ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-300'
                              : isHoveredRd
                                ? 'bg-amber-500/25 text-amber-200 border-amber-400'
                                : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-500/70'
                          }`}
                        >
                          {rd}
                        </button>
                      );
                    })}
                    {row.refDesList.length > 14 && (
                      <span className="text-[10px] text-slate-500 font-mono">
                        +{row.refDesList.length - 14}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Component MIL-SPEC Quick Decoder Footer */}
      {(() => {
        const selRow = selectedBomRowId ? bomRows.find((r) => r.id === selectedBomRowId) : null;
        if (!selRow) return null;
        const decoded = decodeMilSpecPartNumber(selRow.partNumber);
        return (
          <div id="milSpecInspectorCard" className="p-2.5 border-t border-slate-800 bg-slate-950/90 text-[11px] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-cyan-300 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                {decoded ? decoded.spec : 'Component Inspector'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {selRow.partNumber && (
                  <a
                    id="inspectorDecodePinLink"
                    href={`../DLA%20MilSpec%20Finder.html#tab=tools&decode=${encodeURIComponent(selRow.partNumber)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-mono text-emerald-400 hover:underline flex items-center gap-0.5"
                  >
                    Decode in Finder <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
                <a
                  href={`../DLA%20MilSpec%20Finder.html#q=${encodeURIComponent(decoded ? decoded.spec : selRow.partNumber)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-mono text-cyan-400 hover:underline flex items-center gap-0.5"
                >
                  DLA Finder <ExternalLink className="w-2.5 h-2.5" />
                </a>
                <a
                  id="inspectorRelatedLessonsLink"
                  href={`../lessons-learned.html?q=${encodeURIComponent(decoded ? decoded.spec : selRow.partNumber)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Search team Lessons Learned for this spec or part"
                  className="text-[10px] font-mono text-amber-400 hover:underline flex items-center gap-0.5"
                >
                  Lessons <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
            <div className="font-mono text-slate-200 truncate">
              {selRow.partNumber} {selRow.manufacturer ? `· ${selRow.manufacturer}` : ''}
            </div>
            {decoded ? (
              <div className="text-slate-400 leading-snug">
                {decoded.family} · <span className="text-emerald-400">{decoded.screening}</span>
              </div>
            ) : (
              <div className="text-slate-400 truncate">{selRow.description}</div>
            )}
          </div>
        );
      })()}
    </section>
  );
};
