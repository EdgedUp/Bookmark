/**
 * Changes (N) — What-If From-To Change Diff view.
 * Zero state, status filters, collapsible mod ledger, row
 * click-to-focus, Diff | As-Built | What-If view modes, export.
 * Text >= 11px, targets >= 28px, aria-pressed/selected + visible
 * focus rings; slate palette works on light and dark shells.
 */
import { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import type {
  WhatIfChangeDiff, WhatIfDiffRow, WhatIfDiffStatus,
} from './whatIfChangeDiff';
import type { WhatIfDiffViewMode } from './whatIfDiffOverlay';

export type WhatIfDiffFilter = 'all' | 'severed' | 'bridged' | 'rerouted' | 'rails';

const FILTERS: Array<[WhatIfDiffFilter, string]> = [
  ['all', 'All'],
  ['severed', 'Severed'],
  ['bridged', 'Bridged'],
  ['rerouted', 'Rerouted'],
  ['rails', 'Rails'],
];

const STATUS_STYLE: Record<WhatIfDiffStatus, string> = {
  severed: 'border-red-700 bg-red-950/70 text-red-200',
  bridged: 'border-emerald-700 bg-emerald-950/70 text-emerald-200',
  rerouted: 'border-amber-700 bg-amber-950/70 text-amber-200',
  'rail-lost': 'border-red-700 bg-red-950/70 text-red-200',
  'rail-gained': 'border-emerald-700 bg-emerald-950/70 text-emerald-200',
  reparented: 'border-amber-700 bg-amber-950/70 text-amber-200',
};

export function filterDiffRows(
  rows: WhatIfDiffRow[], filter: WhatIfDiffFilter,
): WhatIfDiffRow[] {
  if (filter === 'all') return rows;
  if (filter === 'rails') return rows.filter((r) => r.kind === 'rail');
  return rows.filter((r) => r.status === filter);
}

const btn = 'inline-flex min-h-[28px] items-center gap-1 rounded border '
  + 'border-slate-600 bg-slate-800 px-2 py-1 text-[11px] text-slate-100 '
  + 'hover:bg-slate-700 focus:outline-none focus-visible:ring-2 '
  + 'focus-visible:ring-cyan-400 disabled:opacity-40';
const chip = (active: boolean) => 'inline-flex min-h-[28px] items-center '
  + 'rounded-full border px-2.5 py-1 text-[11px] font-medium '
  + 'focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 '
  + (active
    ? 'border-cyan-500 bg-cyan-900/80 text-cyan-50'
    : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700');

export interface WhatIfDiffTabProps {
  diff: WhatIfChangeDiff;
  hasMods: boolean;
  viewMode: WhatIfDiffViewMode;
  onViewMode: (mode: WhatIfDiffViewMode) => void;
  selectedRowId: string | null;
  onSelectRow: (row: WhatIfDiffRow | null) => void;
  overlayOn: boolean;
  onToggleOverlay: (on: boolean) => void;
  showingLabel: string | null;
  exporting: boolean;
  onExport: () => void;
  onOpenRework: () => void;
}

export function WhatIfDiffTab(props: WhatIfDiffTabProps) {
  const { diff } = props;
  const [filter, setFilter] = useState<WhatIfDiffFilter>('all');
  const rows = useMemo(
    () => filterDiffRows(diff.rows, filter), [diff.rows, filter],
  );

  if (!props.hasMods) {
    return (
      <div className="space-y-2 p-3 text-[11px] text-slate-300"
        data-testid="whatif-diff-zero">
        <p className="font-semibold text-slate-100">
          No what-if mods active.
        </p>
        <p>
          Virtually remove a component, or enable Rework DNP / jumper
          sync (white-wire mods with lifted-lead modeling), and the
          from-to changes versus the as-built board appear here.
          Trace cuts are not modeled.
        </p>
        <button type="button" className={btn} onClick={props.onOpenRework}>
          Open Rework
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-2.5 text-[11px] text-slate-200"
      data-testid="whatif-diff-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-rose-200">
          WHAT-IF: {diff.rows.length} change{diff.rows.length === 1 ? '' : 's'}
        </span>
        <span className="text-slate-400">
          {diff.unchangedCount} unchanged omitted
          {diff.truncated ? ' · truncated at caps' : ''}
        </span>
        <span className="ml-auto inline-flex gap-1" role="group"
          aria-label="Diff view mode">
          {([['diff', 'Diff'], ['as-built', 'As-Built'], ['what-if', 'What-If']] as Array<[WhatIfDiffViewMode, string]>)
            .map(([mode, label]) => (
              <button key={mode} type="button" className={chip(props.viewMode === mode)}
                aria-pressed={props.viewMode === mode}
                data-testid={`whatif-diff-view-${mode}`}
                onClick={() => props.onViewMode(mode)}>
                {label}
              </button>
            ))}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group"
        aria-label="Filter changes by status">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" className={chip(filter === id)}
            aria-pressed={filter === id}
            data-testid={`whatif-diff-filter-${id}`}
            onClick={() => setFilter(id)}>
            {label}
            {id !== 'all'
              ? ` (${filterDiffRows(diff.rows, id).length})` : ''}
          </button>
        ))}
        <button type="button" className={btn}
          aria-pressed={props.overlayOn}
          data-testid="whatif-diff-overlay-toggle"
          onClick={() => props.onToggleOverlay(!props.overlayOn)}>
          3D overlay {props.overlayOn ? 'on' : 'off'}
        </button>
        {props.overlayOn && props.showingLabel && (
          <span className="text-slate-400" data-testid="whatif-diff-showing">
            {props.showingLabel}
          </span>
        )}
        <button type="button" className={`${btn} ml-auto`}
          disabled={props.exporting}
          data-testid="whatif-diff-export"
          onClick={props.onExport}>
          <Download className="h-3.5 w-3.5" />
          {props.exporting ? 'Exporting…' : 'Export MD+PDF+PNG'}
        </button>
        <button type="button" className={btn} onClick={props.onOpenRework}>
          Rework
        </button>
      </div>

      <details className="rounded border border-slate-700 bg-slate-900/70 px-2 py-1"
        data-testid="whatif-diff-ledger">
        <summary className="min-h-[28px] cursor-pointer py-1 font-medium text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          Mod ledger
        </summary>
        <ul className="space-y-0.5 pb-1 text-slate-300">
          <li>Manual removals: {diff.ledger.manualRemoved.join(', ') || 'none'}</li>
          <li>Rework DNP removals: {diff.ledger.reworkRemoved.join(', ') || 'none'}</li>
          {diff.ledger.jumpers.map((j) => (
            <li key={`${j.label}-${j.fromLabel}-${j.toLabel}`}>
              Jumper {j.label}: {j.fromLabel} ({j.fromSide}) → {j.toLabel} ({j.toSide})
              {j.parallelCount > 1 ? ` ×${j.parallelCount} parallel` : ''}
              {j.cutTraceRequired ? ' — trace cut required (NOT modeled)' : ''}
            </li>
          ))}
          {diff.ledger.lifted.map((l) => (
            <li key={l.pinKey}>
              Lifted {l.pinKey}: {l.mode} ({l.labels.join(', ')}) — modeled severed
            </li>
          ))}
          {diff.ledger.skipped.map((m) => (
            <li key={m} className="text-amber-300">Skipped: {m}</li>
          ))}
          <li className="text-slate-400">{diff.ledger.cutTraceNote}</li>
        </ul>
      </details>

      {rows.length === 0 ? (
        <p className="text-slate-400" data-testid="whatif-diff-empty">
          No {filter === 'all' ? '' : `${filter} `}changes — every
          evaluated from-to pair is unchanged under these mods.
        </p>
      ) : (
        <ul className="space-y-1.5" aria-label="What-if changes">
          {rows.map((row) => {
            const selected = props.selectedRowId === row.id;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  data-testid="whatif-diff-row"
                  data-status={row.status}
                  onClick={() => props.onSelectRow(selected ? null : row)}
                  className={'block min-h-[28px] w-full rounded border px-2 py-1.5 '
                    + 'text-left text-[11px] focus:outline-none '
                    + 'focus-visible:ring-2 focus-visible:ring-cyan-400 '
                    + (selected
                      ? 'border-cyan-400 bg-cyan-950/60'
                      : 'border-slate-700 bg-slate-900/80 hover:bg-slate-800')}
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded border px-1.5 py-0.5 font-semibold ${STATUS_STYLE[row.status]}`}>
                      {row.status}
                    </span>
                    <span className="font-mono text-slate-100">
                      {row.fromLabel} → {row.toLabel}
                    </span>
                    {row.lengthDeltaMm !== null && (
                      <span className="text-slate-400">
                        Δ {row.lengthDeltaMm >= 0 ? '+' : ''}
                        {row.lengthDeltaMm.toFixed(2)} mm
                      </span>
                    )}
                    {row.causesEstimated && (
                      <span className="rounded border border-amber-700 px-1.5 py-0.5 text-amber-200">
                        attribution estimated
                      </span>
                    )}
                  </span>
                  {(props.viewMode !== 'what-if') && (
                    <span className="mt-0.5 block font-mono text-red-300/90">
                      as-built: {row.baselineChain.join(' → ') || '(no path)'}
                    </span>
                  )}
                  {(props.viewMode !== 'as-built') && (
                    <span className="mt-0.5 block font-mono text-emerald-300/90">
                      what-if: {row.effectiveChain.join(' → ') || '(no path)'}
                    </span>
                  )}
                  <span className="mt-0.5 block text-slate-400">
                    Causes: {row.causes.join(', ') || '—'}
                    {row.estimatedNote ? ` · ${row.estimatedNote}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {props.selectedRowId && (
        <button type="button" className={btn}
          onClick={() => props.onSelectRow(null)}>
          <X className="h-3.5 w-3.5" /> Clear selection
        </button>
      )}
    </div>
  );
}
