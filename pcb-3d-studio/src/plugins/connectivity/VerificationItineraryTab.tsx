/**
 * Verify — Rework Verification Itinerary builder + results (Stage 2/3).
 * Ordered probe stops, expected connected/severed per leg, solver
 * pass/fail/unknown, mod coverage, checklist notes/sign-off, step
 * player, and MD+PDF+PNG export. Semantic pcb-* tokens like the
 * Changes tab (dark/light AA, no hardcoded dark tints).
 */
import { useMemo, useState } from 'react';
import {
  ChevronDown, ChevronUp, Copy, Download, Pause, Play, Plus,
  SkipBack, SkipForward, Trash2, X,
} from 'lucide-react';
import type { ConnectivityGraph } from './connectivity';
import {
  searchItineraryStops, type ItineraryLegResult,
  type VerificationItineraryResult,
} from './verificationItineraryEngine';
import type { ItineraryViewMode } from './verificationItineraryOverlay';
import type { ReworkMod } from '../rework/reworkData';
import {
  duplicateItineraryStop, moveItineraryStop, removeItineraryStop,
  sanitizeItineraryText, updateItineraryStop,
  ITINERARY_NAME_MAX, ITINERARY_NOTE_MAX, ITINERARY_SIGNOFF_MAX,
  type ItineraryExpectation, type ItineraryStop,
  type VerificationItinerary,
} from '../rework/verificationItinerary';

const btn = 'pcb-control inline-flex min-h-[28px] items-center gap-1 rounded '
  + 'px-2 py-1 text-[11px] focus:outline-none '
  + 'focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40';
const chip = (active: boolean) =>
  (active ? 'pcb-chip-active' : 'pcb-chip')
  + ' inline-flex min-h-[28px] items-center rounded-full px-2.5 py-1 '
  + 'text-[11px] font-medium focus:outline-none focus-visible:ring-2 '
  + 'focus-visible:ring-cyan-400';
const inputCls = 'pcb-control min-h-[28px] rounded px-2 py-1 text-[11px] '
  + 'focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

const STATUS_BADGE: Record<ItineraryLegResult['status'], string> = {
  pass: 'pcb-badge-ok',
  fail: 'pcb-badge-danger',
  unknown: 'pcb-badge-warn',
};

export interface VerificationItineraryTabProps {
  graph: ConnectivityGraph;
  itinerary: VerificationItinerary;
  onItineraryChange: (next: VerificationItinerary) => void;
  result: VerificationItineraryResult;
  viewMode: ItineraryViewMode;
  onViewMode: (mode: ItineraryViewMode) => void;
  selectedLegIndex: number | null;
  onSelectLeg: (leg: ItineraryLegResult | null) => void;
  overlayOn: boolean;
  onToggleOverlay: (on: boolean) => void;
  showingLabel: string | null;
  playing: boolean;
  onTogglePlaying: (playing: boolean) => void;
  onStepLeg: (delta: -1 | 1) => void;
  exporting: boolean;
  onExport: () => void;
  onAddStop: (stop: ItineraryStop) => void;
  onAddSelection: () => void;
  hasSelection: boolean;
  onImportRoute: () => void;
  hasRoute: boolean;
  onImportChanges: () => void;
  changesCount: number;
  onImportMods: () => void;
  onAddModEndpoints: (mod: ReworkMod) => void;
  reworkMods: readonly ReworkMod[];
  onClear: () => void;
  onOpenRework: () => void;
}

export function VerificationItineraryTab(
  props: VerificationItineraryTabProps,
) {
  const { itinerary, result } = props;
  const [query, setQuery] = useState('');
  const suggestions = useMemo(
    () => searchItineraryStops(props.graph, query),
    [props.graph, query],
  );
  const activeMods = props.reworkMods.filter((m) => m.visible);

  const patchStop = (index: number, patch: Partial<ItineraryStop>) =>
    props.onItineraryChange(updateItineraryStop(itinerary, index, patch));

  return (
    <div className="pcb-text-secondary space-y-2 p-2.5 text-[11px]"
      data-testid="verification-itinerary-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="pcb-text-primary font-semibold">
          Rework Verification Itinerary
        </span>
        <span
          data-testid="itinerary-verdict"
          data-verdict={result.verdict}
          className={`rounded px-1.5 py-0.5 font-semibold ${STATUS_BADGE[result.verdict]}`}
        >
          {result.verdict.toUpperCase()}
        </span>
        <span className="pcb-text-muted">
          {result.counts.pass} pass · {result.counts.fail} fail ·{' '}
          {result.counts.unknown} unknown · coverage{' '}
          {result.coverageCounts.mapped}/{result.coverage.length} mods
          {result.truncated ? ' · truncated at caps' : ''}
        </span>
        <span className="ml-auto inline-flex gap-1" role="group"
          aria-label="Itinerary view mode">
          {([['diff', 'Diff'], ['as-built', 'As-Built'], ['what-if', 'What-If']] as Array<[ItineraryViewMode, string]>)
            .map(([mode, label]) => (
              <button key={mode} type="button"
                className={chip(props.viewMode === mode)}
                aria-pressed={props.viewMode === mode}
                data-testid={`itinerary-view-${mode}`}
                onClick={() => props.onViewMode(mode)}>
                {label}
              </button>
            ))}
        </span>
      </div>
      {result.verdictReasons.length > 0 && (
        <p className="pcb-text-muted">{result.verdictReasons.join(' ')}</p>
      )}
      <p className="pcb-text-muted">
        Probe stops in order; each leg is solved as-built vs what-if
        (removals + white-wire jumpers + lifted leads). Trace cuts are
        not modeled. Duplicate stops revisit explicitly.
      </p>

      {/* builder */}
      <div className="pcb-card space-y-1.5 rounded p-2"
        data-testid="itinerary-builder">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            aria-label="Itinerary name"
            data-testid="itinerary-name"
            className={`${inputCls} min-w-[160px] flex-1`}
            value={itinerary.name}
            maxLength={ITINERARY_NAME_MAX}
            onChange={(e) => props.onItineraryChange({
              ...itinerary,
              name: sanitizeItineraryText(e.target.value, ITINERARY_NAME_MAX),
            })}
          />
          <button type="button" className={btn}
            data-testid="itinerary-add-selection"
            disabled={!props.hasSelection}
            onClick={props.onAddSelection}>
            <Plus className="h-3.5 w-3.5" /> Add selection
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-import-route"
            disabled={!props.hasRoute}
            onClick={props.onImportRoute}>
            Import route
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-import-changes"
            disabled={props.changesCount === 0}
            onClick={props.onImportChanges}>
            Import Changes ({props.changesCount})
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-import-mods"
            disabled={activeMods.length === 0}
            onClick={props.onImportMods}>
            Import mods ({activeMods.length})
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-clear"
            disabled={itinerary.stops.length === 0}
            onClick={props.onClear}>
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </button>
          <button type="button" className={btn} onClick={props.onOpenRework}>
            Rework
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            aria-label="Search pin, component, or net to add as stop"
            data-testid="itinerary-search"
            className={`${inputCls} min-w-[180px] flex-1`}
            placeholder="Search pin / component / net (e.g. Q8.3, L1, 1.8V)…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {suggestions.map((stop) => (
            <button key={`${stop.kind}:${stop.spec}`} type="button"
              className={btn}
              data-testid="itinerary-search-result"
              onClick={() => { props.onAddStop(stop); setQuery(''); }}>
              <Plus className="h-3 w-3" />
              {stop.spec}
              <span className="pcb-text-muted">{stop.kind}</span>
            </button>
          ))}
          {query.trim() && suggestions.length === 0 && (
            <span className="pcb-text-muted">No matches.</span>
          )}
        </div>

        {itinerary.stops.length === 0 ? (
          <p className="pcb-text-muted" data-testid="itinerary-empty">
            No stops yet — add from selection/search, or import the
            active route, Changes rows, or rework mod endpoints.
          </p>
        ) : (
          <ol className="space-y-1" aria-label="Itinerary stops">
            {result.stops.map((resolved) => {
              const stop = resolved.stop;
              const i = resolved.index;
              const isLegStart = i === 0 || stop.breakBefore;
              return (
                <li key={stop.id}
                  data-testid="itinerary-stop"
                  className="pcb-card flex flex-wrap items-center gap-1.5 rounded px-2 py-1">
                  <span
                    aria-hidden
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${resolved.removedComponent ? 'pcb-badge-warn' : 'pcb-badge-ok'}`}
                    title={resolved.removedComponent
                      ? 'Ghost DNP: virtually removed component'
                      : undefined}
                  >
                    {i + 1}
                  </span>
                  <span className="pcb-text-primary font-mono font-semibold">
                    {stop.label ?? stop.spec}
                  </span>
                  <span className="pcb-text-muted">{stop.kind}</span>
                  {resolved.revisitOf !== null && (
                    <span className="pcb-badge-warn rounded px-1">
                      revisits {resolved.revisitOf + 1}
                    </span>
                  )}
                  {resolved.removedComponent && (
                    <span className="pcb-badge-warn rounded px-1">ghost DNP</span>
                  )}
                  {resolved.lifted && (
                    <span className="pcb-badge-warn rounded px-1">lifted</span>
                  )}
                  {resolved.diagnostic && (
                    <span className="pcb-text-warn">{resolved.diagnostic}</span>
                  )}
                  {!isLegStart && (
                    <label className="inline-flex items-center gap-1">
                      expected
                      <select
                        aria-label={`Expected outcome arriving at stop ${i + 1}`}
                        data-testid="itinerary-stop-expected"
                        className={inputCls}
                        value={stop.expectedFromPrev}
                        onChange={(e) => patchStop(i, {
                          expectedFromPrev:
                            e.target.value as ItineraryExpectation,
                        })}
                      >
                        <option value="connected">connected</option>
                        <option value="severed">severed</option>
                      </select>
                    </label>
                  )}
                  {i > 0 && (
                    <label className="inline-flex items-center gap-1"
                      title="Start a new segment (no leg from previous stop)">
                      <input type="checkbox"
                        aria-label={`Segment break before stop ${i + 1}`}
                        checked={Boolean(stop.breakBefore)}
                        onChange={(e) => patchStop(i, {
                          breakBefore: e.target.checked || undefined,
                        })} />
                      segment
                    </label>
                  )}
                  <span className="ml-auto inline-flex gap-0.5">
                    <button type="button" className={btn}
                      aria-label={`Move stop ${i + 1} up`}
                      disabled={i === 0}
                      onClick={() => props.onItineraryChange(
                        moveItineraryStop(itinerary, i, -1),
                      )}>
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className={btn}
                      aria-label={`Move stop ${i + 1} down`}
                      disabled={i === itinerary.stops.length - 1}
                      onClick={() => props.onItineraryChange(
                        moveItineraryStop(itinerary, i, 1),
                      )}>
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className={btn}
                      aria-label={`Duplicate stop ${i + 1} (revisit)`}
                      data-testid="itinerary-stop-duplicate"
                      onClick={() => props.onItineraryChange(
                        duplicateItineraryStop(itinerary, i),
                      )}>
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className={btn}
                      aria-label={`Delete stop ${i + 1}`}
                      onClick={() => props.onItineraryChange(
                        removeItineraryStop(itinerary, i),
                      )}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* player + overlay + export */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex gap-1" role="group"
          aria-label="Itinerary step player">
          <button type="button" className={btn}
            data-testid="itinerary-step-prev"
            disabled={result.legs.length === 0}
            onClick={() => props.onStepLeg(-1)}>
            <SkipBack className="h-3.5 w-3.5" /> Prev
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-play"
            aria-pressed={props.playing}
            disabled={result.legs.length === 0}
            onClick={() => props.onTogglePlaying(!props.playing)}>
            {props.playing
              ? <><Pause className="h-3.5 w-3.5" /> Pause</>
              : <><Play className="h-3.5 w-3.5" /> Play</>}
          </button>
          <button type="button" className={btn}
            data-testid="itinerary-step-next"
            disabled={result.legs.length === 0}
            onClick={() => props.onStepLeg(1)}>
            Next <SkipForward className="h-3.5 w-3.5" />
          </button>
        </span>
        <span className="pcb-text-muted" data-testid="itinerary-player-label">
          {props.selectedLegIndex === null
            ? `${result.legs.length} leg(s)`
            : `Leg ${props.selectedLegIndex + 1} of ${result.legs.length}`}
        </span>
        <button type="button" className={btn}
          aria-pressed={props.overlayOn}
          data-testid="itinerary-overlay-toggle"
          onClick={() => props.onToggleOverlay(!props.overlayOn)}>
          3D overlay {props.overlayOn ? 'on' : 'off'}
        </button>
        {props.overlayOn && props.showingLabel && (
          <span className="pcb-text-muted" data-testid="itinerary-showing">
            {props.showingLabel}
          </span>
        )}
        <button type="button" className={`${btn} ml-auto`}
          disabled={props.exporting || result.legs.length === 0}
          data-testid="itinerary-export"
          onClick={props.onExport}>
          <Download className="h-3.5 w-3.5" />
          {props.exporting ? 'Exporting…' : 'Export MD+PDF+PNG'}
        </button>
      </div>

      {/* results table */}
      {result.legs.length > 0 && (
        <div className="overflow-x-auto rounded border"
          data-testid="itinerary-results">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="pcb-text-muted">
                <th className="px-2 py-1 font-medium">Leg</th>
                <th className="px-2 py-1 font-medium">From → To</th>
                <th className="px-2 py-1 font-medium">Expected</th>
                <th className="px-2 py-1 font-medium">Result</th>
                <th className="px-2 py-1 font-medium">Change / chain</th>
                <th className="px-2 py-1 font-medium">Causes</th>
                <th className="px-2 py-1 font-medium">Checklist</th>
              </tr>
            </thead>
            <tbody>
              {result.legs.map((leg) => {
                const selected = props.selectedLegIndex === leg.index;
                return (
                  <tr key={leg.id}
                    data-testid="itinerary-leg-row"
                    data-status={leg.status}
                    aria-selected={selected}
                    className={selected ? 'pcb-card-selected' : ''}
                    onClick={() => props.onSelectLeg(selected ? null : leg)}>
                    <td className="px-2 py-1 font-mono">
                      {leg.fromStopIndex + 1}→{leg.toStopIndex + 1}
                    </td>
                    <td className="pcb-text-primary px-2 py-1 font-mono">
                      {leg.fromLabel} → {leg.toLabel}
                      {leg.cycle && (
                        <span className="pcb-badge-warn ml-1 rounded px-1">cycle</span>
                      )}
                    </td>
                    <td className="px-2 py-1">{leg.expected}</td>
                    <td className="px-2 py-1">
                      <span className={`rounded px-1.5 py-0.5 font-semibold ${STATUS_BADGE[leg.status]}`}>
                        {leg.status}
                      </span>
                    </td>
                    <td className="px-2 py-1 font-mono">
                      {leg.change}
                      {props.viewMode !== 'what-if' && (
                        <span className="pcb-text-danger block">
                          as-built: {leg.baselineChain.join(' → ') || '(no path)'}
                        </span>
                      )}
                      {props.viewMode !== 'as-built' && (
                        <span className="pcb-text-ok block">
                          what-if: {leg.effectiveChain.join(' → ') || '(no path)'}
                        </span>
                      )}
                      {leg.warnings.map((w) => (
                        <span key={w} className="pcb-text-warn block">{w}</span>
                      ))}
                    </td>
                    <td className="px-2 py-1">
                      {leg.causes.join(', ') || '—'}
                      {leg.causesEstimated && (
                        <span className="pcb-badge-warn ml-1 rounded px-1">
                          attribution estimated
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1"
                      onClick={(e) => e.stopPropagation()}>
                      <label className="inline-flex items-center gap-1">
                        <input type="checkbox"
                          aria-label={`Leg ${leg.index + 1} checklist done`}
                          data-testid="itinerary-leg-check"
                          checked={leg.check.done}
                          onChange={(e) => patchStop(leg.toStopIndex, {
                            check: { ...leg.check, done: e.target.checked },
                          })} />
                        done
                      </label>
                      <input
                        aria-label={`Leg ${leg.index + 1} checklist note`}
                        data-testid="itinerary-leg-note"
                        className={`${inputCls} mt-0.5 w-full min-w-[120px]`}
                        placeholder="Note (optional)"
                        maxLength={ITINERARY_NOTE_MAX}
                        value={leg.check.note}
                        onChange={(e) => patchStop(leg.toStopIndex, {
                          check: {
                            ...leg.check,
                            note: sanitizeItineraryText(
                              e.target.value, ITINERARY_NOTE_MAX,
                            ),
                          },
                        })}
                      />
                      <input
                        aria-label={`Leg ${leg.index + 1} sign-off`}
                        className={`${inputCls} mt-0.5 w-full min-w-[120px]`}
                        placeholder="Sign-off (optional)"
                        maxLength={ITINERARY_SIGNOFF_MAX}
                        value={leg.check.signoff}
                        onChange={(e) => patchStop(leg.toStopIndex, {
                          check: {
                            ...leg.check,
                            signoff: sanitizeItineraryText(
                              e.target.value, ITINERARY_SIGNOFF_MAX,
                            ),
                          },
                        })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* coverage */}
      <details className="pcb-card rounded px-2 py-1" open
        data-testid="itinerary-coverage">
        <summary className="pcb-text-primary min-h-[28px] cursor-pointer py-1 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          Mod coverage ({result.coverageCounts.mapped} mapped,{' '}
          {result.coverageCounts.unverified} unverified
          {result.hiddenModCount
            ? `, ${result.hiddenModCount} hidden excluded` : ''})
        </summary>
        {result.coverage.length === 0 ? (
          <p className="pcb-text-muted pb-1">No active rework mods.</p>
        ) : (
          <ul className="space-y-1 pb-1">
            {result.coverage.map((entry) => {
              const mod = activeMods.find((m) => m.id === entry.modId);
              return (
                <li key={entry.modId}
                  data-testid="itinerary-coverage-row"
                  data-status={entry.status}
                  className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded px-1.5 py-0.5 font-semibold ${entry.status === 'mapped' ? 'pcb-badge-ok' : 'pcb-badge-warn'}`}>
                    {entry.status}
                  </span>
                  <span className="pcb-text-primary font-mono">
                    {entry.label}
                  </span>
                  <span className="pcb-text-muted">{entry.kind}</span>
                  {entry.legIndices.length > 0 && (
                    <span>
                      leg(s) {entry.legIndices.map((i) => i + 1).join(', ')}
                    </span>
                  )}
                  {entry.partial && (
                    <span className="pcb-badge-warn rounded px-1">partial</span>
                  )}
                  {entry.reason && (
                    <span className="pcb-text-warn">{entry.reason}</span>
                  )}
                  {entry.warnings.map((w) => (
                    <span key={w} className="pcb-text-muted">{w}</span>
                  ))}
                  {mod && (
                    <button type="button" className={`${btn} ml-auto`}
                      data-testid="itinerary-add-mod-endpoints"
                      onClick={() => props.onAddModEndpoints(mod)}>
                      <Plus className="h-3 w-3" /> Add endpoints
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </details>

      {result.diagnostics.length > 0 && (
        <details className="pcb-card rounded px-2 py-1"
          data-testid="itinerary-diagnostics">
          <summary className="pcb-text-primary min-h-[28px] cursor-pointer py-1 font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
            Diagnostics ({result.diagnostics.length})
          </summary>
          <ul className="space-y-0.5 pb-1">
            {result.diagnostics.map((d, i) => (
              <li key={`${d.kind}-${i}`}>
                <span className="pcb-badge-warn mr-1 rounded px-1">
                  {d.kind}
                </span>
                {d.message}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* sign-off */}
      <div className="pcb-card space-y-1.5 rounded p-2"
        data-testid="itinerary-signoff">
        <span className="pcb-text-primary font-medium">
          Sign-off (optional)
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            aria-label="Sign-off name"
            data-testid="itinerary-signoff-by"
            className={`${inputCls} min-w-[140px]`}
            placeholder="Name / initials"
            maxLength={ITINERARY_SIGNOFF_MAX}
            value={itinerary.signoff.by}
            onChange={(e) => props.onItineraryChange({
              ...itinerary,
              signoff: {
                ...itinerary.signoff,
                by: sanitizeItineraryText(
                  e.target.value, ITINERARY_SIGNOFF_MAX,
                ),
              },
            })}
          />
          <input
            aria-label="Sign-off note"
            className={`${inputCls} min-w-[180px] flex-1`}
            placeholder="Note (optional)"
            maxLength={ITINERARY_NOTE_MAX}
            value={itinerary.signoff.note}
            onChange={(e) => props.onItineraryChange({
              ...itinerary,
              signoff: {
                ...itinerary.signoff,
                note: sanitizeItineraryText(
                  e.target.value, ITINERARY_NOTE_MAX,
                ),
              },
            })}
          />
          <button type="button" className={btn}
            data-testid="itinerary-sign-now"
            onClick={() => props.onItineraryChange({
              ...itinerary,
              signoff: {
                ...itinerary.signoff, at: new Date().toISOString(),
              },
            })}>
            Sign now
          </button>
          {(itinerary.signoff.by || itinerary.signoff.at) && (
            <span className="pcb-text-muted">
              Signed {itinerary.signoff.by || '(unnamed)'}
              {itinerary.signoff.at
                ? ` · ${itinerary.signoff.at.slice(0, 19).replace('T', ' ')}`
                : ''}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
