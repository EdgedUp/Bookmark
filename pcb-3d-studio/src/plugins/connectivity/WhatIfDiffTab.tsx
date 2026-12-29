/**
 * Changes (N) — What-If From-To Change Diff view.
 * Reference consumer of semantic design tokens (.pcb-*): guaranteed dark/light
 * WCAG AA contrast with zero hardcoded dark-tint utility overrides.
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
  severed: 'pcb-badge-danger',
  bridged: 'pcb-badge-ok',
  rerouted: 'pcb-badge-warn',
  'rail-lost': 'pcb-badge-danger',
  'rail-gained': 'pcb-badge-ok',
  reparented: 'pcb-badge-warn',
};

export function filterDiffRows(
  rows: WhatIfDiffRow[], filter: WhatIfDiffFilter,
): WhatIfDiffRow[] {
  if (filter === 'all') return rows;
  if (filter === 'rails') return rows.filter((r) => r.kind === 'rail');
  return rows.filter((r) => r.status === filter);
}

const btn = 'pcb-control inline-flex min-h-[28px] items-center gap-1 rounded '
  + 'px-2 py-1 text-[11px] focus:outline-none '
  + 'focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40';
const chip = (active: boolean) =>
  (active ? 'pcb-chip-active' : 'pcb-chip')
  + ' inline-flex min-h-[28px] items-center rounded-full px-2.5 py-1 '
  + 'text-[11px] font-medium focus:outline-none focus-visible:ring-2 '
  + 'focus-visible:ring-cyan-400';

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
      <div className="pcb-text-secondary space-y-2 p-3 text-[11px]"
        data-testid="whatif-diff-zero">
        <p className="pcb-text-primary font-semibold">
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
    <div className="pcb-text-secondary space-y-2 p-2.5 text-[11px]"
      data-testid="whatif-diff-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="pcb-text-critical font-semibold">
          WHAT-IF: {diff.rows.length} change{diff.rows.length === 1 ? '' : 's'}
        </span>
        <span className="pcb-text-muted">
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
          <span className="pcb-text-muted" data-testid="whatif-diff-showing">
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

      <details className="pcb-card rounded px-2 py-1"
        data-testid="whatif-diff-ledger">
        <summary className="pcb-text-primary min-h-[28px] cursor-pointer py-1 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          Mod ledger
        </summary>
        <ul className="pcb-text-secondary space-y-0.5 pb-1">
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
            <li key={m} className="pcb-text-warn">Skipped: {m}</li>
          ))}
          <li className="pcb-text-muted">{diff.ledger.cutTraceNote}</li>
        </ul>
      </details>

      {rows.length === 0 ? (
        <p className="pcb-text-muted" data-testid="whatif-diff-empty">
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
                  className={
                    (selected ? 'pcb-card-selected' : 'pcb-card')
                    + ' block min-h-[28px] w-full rounded px-2 py-1.5 '
                    + 'text-left text-[11px] focus:outline-none '
                    + 'focus-visible:ring-2 focus-visible:ring-cyan-400'
                  }
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded px-1.5 py-0.5 font-semibold ${STATUS_STYLE[row.status]}`}>
                      {row.status}
                    </span>
                    <span className="pcb-text-primary font-mono">
                      {row.fromLabel} → {row.toLabel}
                    </span>
                    {row.lengthDeltaMm !== null && (
                      <span className="pcb-text-muted">
                        Δ {row.lengthDeltaMm >= 0 ? '+' : ''}
                        {row.lengthDeltaMm.toFixed(2)} mm
                      </span>
                    )}
                    {row.causesEstimated && (
                      <span className="pcb-badge-warn rounded px-1.5 py-0.5">
                        attribution estimated
                      </span>
                    )}
                  </span>
                  {(props.viewMode !== 'what-if') && (
                    <span className="pcb-text-danger mt-0.5 block font-mono">
                      as-built: {row.baselineChain.join(' → ') || '(no path)'}
                    </span>
                  )}
                  {(props.viewMode !== 'as-built') && (
                    <span className="pcb-text-ok mt-0.5 block font-mono">
                      what-if: {row.effectiveChain.join(' → ') || '(no path)'}
                    </span>
                  )}
                  <span className="pcb-text-muted mt-0.5 block">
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
