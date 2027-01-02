import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cable, ClipboardCheck, Cpu, GitCompare, GraduationCap, Home, LayoutGrid,
  Network, Pin, PinOff, Presentation, Search, ShieldCheck, Table2, X,
} from 'lucide-react';
import type { PluginTabId } from '../core/pluginTypes';
import {
  ALL_TOOL_ENTRIES, WORKSPACES, getToolEntry,
  type ToolEntry, type ToolEntryId,
} from '../config/workspaces';
import { filterWorkspaceTools } from '../utils/toolPrefs';
import {
  findNextTutorialStep,
  loadTutorialProgress,
  computeOverallStats,
} from '../plugins/tutorials/tutorialsEngine';
import { useViewerStore } from '../state/viewerStore';
import type { ToolPrefs } from '../utils/toolPrefs';
import {
  WORKFLOW_TASKS,
  filterWorkflowTasks,
  type WorkflowStatus,
  type WorkflowTask,
} from '../utils/workflowHome';

const TASK_ICONS: Record<string, typeof Home> = {
  'verify-rework': Cable,
  'trace-power': Network,
  'drc-review': ShieldCheck,
  'fit-accessory': Cpu,
  'explore-parts': Table2,
  'compare-boards': GitCompare,
  'review-findings': ClipboardCheck,
  'export-packet': Presentation,
};

const TONE_CLASSES: Record<WorkflowTask['tone'], string> = {
  cyan: 'border-cyan-600/50 bg-cyan-950/40 text-cyan-200',
  amber: 'border-amber-600/50 bg-amber-950/40 text-amber-200',
  rose: 'border-rose-600/50 bg-rose-950/40 text-rose-200',
  emerald: 'border-emerald-600/50 bg-emerald-950/40 text-emerald-200',
  slate: 'border-slate-600/60 bg-slate-800/60 text-slate-200',
};

export interface WorkflowHomeProps {
  status: WorkflowStatus;
  toolPrefs: ToolPrefs;
  activeTab: PluginTabId;
  onNavigate: (tab: PluginTabId, subTab?: string) => void;
  onNavigateEntry: (entry: ToolEntry) => void;
  onTogglePin: (id: ToolEntryId) => void;
  onClose: () => void;
}

/**
 * Workflow Home: task launcher shown in the inspector drawer on board
 * load (and via the rail Home button / Ctrl+K). The active tool panel
 * stays mounted beneath it, so opening Home never loses panel state.
 */
export function WorkflowHome({
  status,
  toolPrefs,
  activeTab,
  onNavigate,
  onNavigateEntry,
  onTogglePin,
  onClose,
}: WorkflowHomeProps) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const tasks = useMemo(() => filterWorkflowTasks(WORKFLOW_TASKS, query), [query]);
  const tutorial = useMemo(() => {
    const progress = loadTutorialProgress();
    return { next: findNextTutorialStep(progress), stats: computeOverallStats(progress) };
  }, []);
  const recent = toolPrefs.recent.filter((id) => id !== activeTab).slice(0, 4);
  const favorites = toolPrefs.pinned.slice(0, 6);
  const matchingEntries = useMemo(
    () => filterWorkspaceTools(ALL_TOOL_ENTRIES, query),
    [query],
  );
  // Continue = the tool the user was last in (recent[0], normally the
  // active panel beneath Home), not the previous-previous tool.
  const continueTool = toolPrefs.recent[0] ?? activeTab;
  // Move focus into Home on open (desktop only: autofocus on mobile
  // would pop the software keyboard over the bottom sheet).
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth > 640) {
      searchRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (query) {
        setQuery('');
        searchRef.current?.focus();
      } else {
        onClose();
      }
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[data-workflow-item]') ?? [],
    ).filter((el) => !el.hasAttribute('disabled'));
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    const next = e.key === 'ArrowDown'
      ? items[Math.min(items.length - 1, idx + 1)]
      : items[Math.max(0, idx - 1)];
    (next ?? items[0]).focus();
  };

  return (
    <div
      ref={rootRef}
      data-testid="workflow-home"
      role="region"
      aria-label="Workflow home"
      onKeyDown={onKeyDown}
      className="absolute inset-0 z-30 overflow-y-auto bg-slate-950 px-3 py-3"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <Home className="h-4 w-4 text-cyan-300" /> Workflow Home
          </h2>
          <p className="mt-0.5 truncate text-[11px] text-slate-400" title={status.boardLabel}>
            {status.boardLabel}
            {status.hasBoard
              ? ` · ${status.partCount} parts · ${status.netCount} nets · ${status.layerCount} layers`
              : ' · load a board to begin'}
          </p>
        </div>
        <button
          type="button"
          data-testid="workflow-home-close"
          onClick={onClose}
          aria-label="Close workflow home"
          title="Close (Esc)"
          className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
        <input
          ref={searchRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tasks… (Ctrl+K for everything)"
          aria-label="Search workflow tasks"
          data-testid="workflow-home-search"
          className="min-h-[32px] w-full rounded-lg border border-slate-700 bg-slate-900/80 py-1.5 pl-7 pr-7 text-[12px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear task search"
            onClick={() => { setQuery(''); searchRef.current?.focus(); }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!query && (
        <div className="mb-3 grid grid-cols-1 gap-1.5">
          {continueTool && (
            <button
              type="button"
              data-workflow-item
              data-testid="workflow-continue-tool"
              disabled={!status.hasBoard}
              onClick={() => onNavigateEntry(getToolEntry(continueTool))}
              className="rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-2 text-left hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-45"
            >
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Continue last task
              </span>
              <span className="mt-0.5 block text-[12px] font-medium text-slate-100">
                {getToolEntry(continueTool).label}
              </span>
            </button>
          )}
          <button
            type="button"
            data-workflow-item
            data-testid="workflow-continue-tutorial"
            onClick={() => {
              if (tutorial.next) {
                useViewerStore.getState().openTutorialTarget(
                  tutorial.next.track.id,
                  tutorial.next.stepIndex,
                );
              } else {
                useViewerStore.getState().setTutorialsOpen(true);
              }
            }}
            className="rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-2 text-left hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              <GraduationCap className="h-3.5 w-3.5" /> Tutorials · {tutorial.stats.percent}%
            </span>
            <span className="mt-0.5 block text-[12px] font-medium text-slate-100">
              {tutorial.next
                ? `Continue: ${tutorial.next.track.title} — step ${tutorial.next.stepIndex + 1}`
                : 'All tracks complete — open the field guide'}
            </span>
          </button>
        </div>
      )}

      {tasks.length === 0 && matchingEntries.length === 0 ? (
        <p className="px-1 py-3 text-[12px] text-slate-400" data-testid="workflow-home-empty">
          No tasks match “{query}”. Esc clears the search.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-1.5" role="list" aria-label="Workflow tasks">
          {tasks.map((task) => {
            const Icon = TASK_ICONS[task.id] ?? Home;
            const pinned = toolPrefs.pinned.includes(task.tab);
            return (
              <div
                key={task.id}
                role="listitem"
                className="flex items-stretch gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1 hover:border-slate-600"
              >
                <button
                  type="button"
                  data-workflow-item
                  data-testid={`workflow-task-${task.id}`}
                  disabled={!status.hasBoard}
                  onClick={() => onNavigate(task.tab, task.subTab)}
                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-45"
                >
                  <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${TONE_CLASSES[task.tone]}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-slate-100">{task.title}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">
                      {task.description}
                    </span>
                    <span className="mt-1 block text-[11px] font-medium text-cyan-300">
                      {task.status(status)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  data-workflow-item
                  data-testid={`workflow-pin-${task.id}`}
                  aria-pressed={pinned}
                  aria-label={pinned ? `Unfavorite ${task.title}` : `Favorite ${task.title}`}
                  title={pinned ? 'Remove from favorites' : 'Add to favorites'}
                  onClick={() => onTogglePin(task.tab)}
                  className={`inline-flex min-h-[28px] min-w-[28px] shrink-0 items-start justify-center rounded-md pt-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    pinned ? 'text-cyan-300' : 'text-slate-500 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-3" data-testid="workflow-all-tools">
        <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
          <LayoutGrid className="h-3.5 w-3.5" /> All tools ({matchingEntries.length})
        </h3>
        {WORKSPACES.map((ws) => {
          const entries = matchingEntries.filter((e) => e.workspaceId === ws.id);
          if (entries.length === 0) return null;
          return (
            <div key={ws.id} className="mb-2.5">
              <h4 className="mb-1 text-[11px] font-semibold text-slate-300">{ws.label}</h4>
              <div className="grid grid-cols-1 gap-1">
                {entries.map((entry) => {
                  const pinned = toolPrefs.pinned.includes(entry.id);
                  const audit = entry.kind === 'subtool'
                    ? status.auditStatus?.[entry.id as keyof NonNullable<WorkflowStatus['auditStatus']>]
                    : undefined;
                  return (
                    <div key={entry.id} className="flex items-stretch gap-1 rounded-lg border border-slate-800 bg-slate-900/60 p-0.5 hover:border-slate-600">
                      <button
                        type="button"
                        data-workflow-item
                        data-testid={`workflow-tool-${entry.id}`}
                        disabled={!status.hasBoard}
                        onClick={() => onNavigateEntry(entry)}
                        className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-45"
                      >
                        <span className="flex items-center gap-1.5 text-[12px] font-medium text-slate-100">
                          <span className="truncate">{entry.label}</span>
                          {entry.kind === 'subtool' && (
                            <span className="shrink-0 rounded border border-slate-700 px-1 text-[11px] text-slate-400">
                              in {getToolEntry(entry.parentTab).shortLabel}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-400" title={entry.description}>
                          {audit ?? entry.description}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-workflow-item
                        data-testid={`workflow-tool-pin-${entry.id}`}
                        aria-pressed={pinned}
                        aria-label={pinned ? `Unpin ${entry.label}` : `Pin ${entry.label}`}
                        title={pinned ? 'Unpin' : 'Pin to favorites'}
                        onClick={() => onTogglePin(entry.id)}
                        className={`inline-flex min-h-[28px] min-w-[28px] shrink-0 items-start justify-center rounded-md pt-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${pinned ? 'text-cyan-300' : 'text-slate-500 hover:bg-slate-800 hover:text-slate-200'}`}
                      >
                        {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {!query && (favorites.length > 0 || recent.length > 0) && (
        <div className="mt-3 space-y-2">
          {favorites.length > 0 && (
            <div data-testid="workflow-favorites">
              <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Favorites
              </h3>
              <div className="flex flex-wrap gap-1">
                {favorites.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-workflow-item
                    disabled={!status.hasBoard}
                    onClick={() => onNavigateEntry(getToolEntry(id))}
                    className="min-h-[28px] rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {getToolEntry(id).shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
          {recent.length > 0 && (
            <div data-testid="workflow-recent">
              <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Recent
              </h3>
              <div className="flex flex-wrap gap-1">
                {recent.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-workflow-item
                    disabled={!status.hasBoard}
                    onClick={() => onNavigateEntry(getToolEntry(id))}
                    className="min-h-[28px] rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {getToolEntry(id).shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
