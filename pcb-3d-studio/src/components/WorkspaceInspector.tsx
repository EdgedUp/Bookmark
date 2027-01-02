import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Cable,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Cpu,
  FileCheck2,
  Gauge,
  GitCompare,
  HelpCircle,
  Home,
  Highlighter,
  Layers,
  LayoutGrid,
  MapPin,
  Network,
  ArrowLeft,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  PinOff,
  Search,
  ChevronsLeftRight,
  ChevronsRightLeft,
  Presentation,
  Ruler,
  ShieldCheck,
  Table2,
  Wrench,
  X,
} from 'lucide-react';
import type { PluginTabId } from '../core/pluginTypes';
import { TOOL_SHORTCUT_BADGES, TUTORIAL_TARGET_BY_TAB } from '../config/shortcuts';
import {
  ALL_TOOL_ENTRIES,
  WORKSPACES,
  getToolEntry,
  getToolMeta,
  getWorkspaceForTab,
  toolEntriesForWorkspace,
  type ToolEntry,
  type ToolEntryId,
  type WorkspaceId,
} from '../config/workspaces';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useViewerStore } from '../state/viewerStore';
import {
  resolveWorkspaceTab,
  shouldHandleToolBack,
} from '../utils/toolNavigation';
import {
  TOOL_PREFS_EVENT,
  filterWorkspaceTools,
  loadToolPrefs,
  recordRecentTool,
  saveToolPrefs,
  togglePinnedTool,
  type ToolPrefs,
} from '../utils/toolPrefs';
import { TabPanel, Tabs } from './ui/Tabs';
import type { WorkflowStatus } from '../utils/workflowHome';

const WorkflowHome = lazy(() =>
  import('./WorkflowHome').then((m) => ({ default: m.WorkflowHome })),
);
import {
  DRAWER_COMPACT_WIDTH,
  DRAWER_MAX_WIDTH,
  DRAWER_MIN_WIDTH,
  clampDrawerWidth,
  isDrawerExpanded,
  loadDrawerWidth,
  saveDrawerWidth,
  toggledDrawerWidth,
} from '../utils/drawerWidth';

export interface WorkspaceBadges {
  drcErrors?: number;
  drcWarnings?: number;
  highlightedNets?: number;
  openPins?: number;
  /** Effective virtually-removed count (Explore rail, rose). */
  exploreRemovals?: number;
  /** Active Rework mod count (Rework rail, amber). */
  reworkMods?: number;
  reworkDnpSyncOn?: boolean;
  reworkJumperSyncOn?: boolean;
  /** All Tools active-state dots per tool: short labels, e.g.
   *  connectivity: ['route','peek'], bom: ['removals']. */
  toolDots?: Partial<Record<PluginTabId, string[]>>;
}

export interface WorkspaceInspectorProps {
  activeTab: PluginTabId;
  sidebarOpen: boolean;
  onSelectTab: (tab: PluginTabId) => void;
  onToggleSidebar: (open?: boolean) => void;
  badges?: WorkspaceBadges;
  /** Optional active inner sub-tab label shown in drawer breadcrumb. */
  subTabLabel?: string | null;
  workflowStatus?: WorkflowStatus;
  onWorkflowNavigate?: (tab: PluginTabId, subTab?: string) => void;
  onNavigateEntry?: (entry: ToolEntry) => void;
  children: ReactNode;
}

const WORKSPACE_ICONS: Record<WorkspaceId, typeof Compass> = {
  explore: Compass,
  signals: Network,
  verify: ShieldCheck,
  review: ClipboardCheck,
  rework: Cable,
  info: BarChart3,
};

const TOOL_ICONS: Record<PluginTabId, typeof Table2> = {
  bom: Table2,
  layers: Layers,
  stackup: Layers,
  models: Cpu,
  connectivity: Network,
  nets: Highlighter,
  signals: Activity,
  drc: ShieldCheck,
  measure: Ruler,
  diff: GitCompare,
  conformance: FileCheck2,
  review: ClipboardCheck,
  annotations: MapPin,
  assembly: Wrench,
  rework: Cable,
  present: Presentation,
  stats: BarChart3,
  performance: Gauge,
};

function formatBadgeCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

export function WorkspaceInspector({
  activeTab,
  sidebarOpen,
  onSelectTab,
  onToggleSidebar,
  badges,
  subTabLabel,
  workflowStatus,
  onWorkflowNavigate,
  onNavigateEntry,
  children,
}: WorkspaceInspectorProps) {
  const allToolsOpen = useViewerStore((st) => st.allToolsOpen);
  const setAllToolsOpen = useViewerStore((st) => st.setAllToolsOpen);
  const [siblingMenuOpen, setSiblingMenuOpen] = useState(false);
  const [toolFilter, setToolFilter] = useState('');
  const [toolPrefs, setToolPrefs] = useState<ToolPrefs>(loadToolPrefs);
  const lastEntryNavRef = useRef<{ parentTab: PluginTabId; at: number } | null>(null);
  useEffect(() => {
    const onPrefs = (e: Event) => {
      const id = (e as CustomEvent<{ id?: ToolEntryId }>).detail?.id;
      if (id && getToolEntry(id).parentTab !== useViewerStore.getState().activeTab) {
        lastEntryNavRef.current = {
          parentTab: getToolEntry(id).parentTab, at: Date.now(),
        };
      }
      setToolPrefs(loadToolPrefs());
    };
    window.addEventListener(TOOL_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(TOOL_PREFS_EVENT, onPrefs);
  }, []);
  const toolFilterRef = useRef<HTMLInputElement>(null);
  const siblingBtnRef = useRef<HTMLButtonElement>(null);
  const siblingMenuRef = useRef<HTMLDivElement>(null);
  // Recent tools: record every active-tab change (rail, digits,
  // Ctrl+K, All Tools) and persist best-effort.
  useEffect(() => {
    setSiblingMenuOpen(false);
    // Entry navigation already recorded the sub-tool; don't let the
    // parent-tab change overwrite it as most-recent.
    const entryNav = lastEntryNavRef.current;
    if (entryNav && entryNav.parentTab === activeTab
      && Date.now() - entryNav.at < 2000) {
      lastEntryNavRef.current = null;
      return;
    }
    setToolPrefs((prev) => {
      const next = recordRecentTool(prev, activeTab);
      if (next !== prev) saveToolPrefs(next);
      return next;
    });
  }, [activeTab]);
  useEffect(() => {
    if (!siblingMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        siblingMenuRef.current &&
        !siblingMenuRef.current.contains(target) &&
        (!siblingBtnRef.current || !siblingBtnRef.current.contains(target))
      ) {
        setSiblingMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSiblingMenuOpen(false);
        siblingBtnRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [siblingMenuOpen]);
  const togglePin = (tab: ToolEntryId) => {
    setToolPrefs((prev) => {
      const next = togglePinnedTool(prev, tab);
      saveToolPrefs(next);
      return next;
    });
  };
  // Mobile (<=640px): inspector is a dismissible bottom sheet.
  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth <= 640,
  );
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Bottom sheet: move focus in on open; Esc dismisses.
  useEffect(() => {
    if (!isMobile || !sidebarOpen) return;
    drawerRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onToggleSidebar(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isMobile, sidebarOpen, onToggleSidebar]);
  const [drawerWidth, setDrawerWidth] = useState<number>(loadDrawerWidth);
  const drawerWidthRef = useRef<number>(drawerWidth);
  drawerWidthRef.current = drawerWidth;
  const popoverRef = useRef<HTMLDivElement>(null);
  const allToolsBtnRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  // Shared with digit shortcuts via the store: rail clicks and
  // 1-6 restore the same last tool per workspace.
  // Rail badge counts subscribe here (numbers only) so DRC/highlight/
  // annotation changes re-render the rail, not the drawer children
  // element passed in from App.
  const drcErrors = useViewerStore((st) => st.drcReport?.errorCount ?? 0);
  const drcWarnings = useViewerStore((st) => st.drcReport?.warningCount ?? 0);
  const highlightedNetCount = useViewerStore((st) => st.highlightedNets.length);
  const workflowHomeOpen = useViewerStore((st) => st.workflowHomeOpen);
  const drcRun = useViewerStore((st) => st.drcReport !== null);
  // layers/diffReport are excluded from App root (render isolation),
  // so Home status subscribes to their counts here, numbers only.
  const layerCount = useViewerStore((st) => st.layers.length);
  const diffChanges = useViewerStore((st) => (st.diffReport
    ? st.diffReport.summary.bomAdded + st.diffReport.summary.bomRemoved
      + st.diffReport.summary.bomModified + st.diffReport.summary.netsAdded
      + st.diffReport.summary.netsRemoved + st.diffReport.summary.netsModified
      + st.diffReport.summary.stackupChanged
    : null));
  const openPinCount = useViewerStore(
    (st) => st.annotations.filter((a) => a.status === 'open').length,
  );
  const mergedBadges: WorkspaceBadges = {
    ...badges,
    drcErrors,
    drcWarnings,
    highlightedNets: highlightedNetCount,
    openPins: openPinCount,
  };
  const lastTabByWorkspace = useViewerStore((st) => st.lastTabByWorkspace);
  const toolHistory = useViewerStore((st) => st.toolHistory);
  const goBackTool = useViewerStore((st) => st.goBackTool);
  const prevTool = toolHistory.length > 0
    ? getToolMeta(toolHistory[toolHistory.length - 1])
    : null;

  const activeWorkspace = getWorkspaceForTab(activeTab);
  const activeTool = getToolMeta(activeTab);

  // Alt+← Back: works from the drawer, body, or 3D canvas (never while typing).
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const drawerFocus = Boolean(
        drawerRef.current?.contains(active) ||
        active === document.body ||
        active === document.documentElement ||
        active?.closest?.('board-viewer') ||
        active?.tagName === 'CANVAS',
      );
      if (!shouldHandleToolBack({
        key: e.key,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        target: e.target as HTMLElement | null,
        stackLength: useViewerStore.getState().toolHistory.length,
        drawerFocus,
      })) return;
      e.preventDefault();
      useViewerStore.getState().goBackTool();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  useFocusTrap(popoverRef, allToolsOpen);

  useEffect(() => {
    if (!allToolsOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        (!allToolsBtnRef.current || !allToolsBtnRef.current.contains(target))
      ) {
        setAllToolsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // Esc clears a non-empty filter first, then closes.
        if (toolFilter) {
          setToolFilter('');
          toolFilterRef.current?.focus();
          return;
        }
        setAllToolsOpen(false);
        allToolsBtnRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [allToolsOpen, toolFilter]);

  const handleWorkspaceClick = (wsId: WorkspaceId) => {
    if (sidebarOpen && activeWorkspace.id === wsId) {
      onToggleSidebar(false);
      return;
    }
    const ws = WORKSPACES.find((w) => w.id === wsId) ?? activeWorkspace;
    onSelectTab(resolveWorkspaceTab(lastTabByWorkspace, ws));
  };


  const renderToolRow = (tool: ToolEntry) => {
    const Icon = TOOL_ICONS[tool.parentTab];
    const isActive = tool.kind === 'tool' && activeTab === tool.id;
    const isPinned = toolPrefs.pinned.includes(tool.id);
    return (
      <div
        key={tool.id}
        className={`flex min-h-[28px] w-full items-start gap-1 rounded-lg px-1 py-1 transition-colors ${
          isActive ? 'bg-cyan-950/60 text-cyan-200' : 'text-slate-200 hover:bg-slate-800'
        }`}
      >
        <button
          type="button"
          data-all-tools-item={tool.id}
          onClick={() => {
            setAllToolsOpen(false);
            if (onNavigateEntry) onNavigateEntry(tool);
            else onSelectTab(tool.parentTab);
          }}
          className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-1 py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[11px] font-medium leading-tight">
              <span>{tool.label}</span>
              {tool.kind === 'subtool' && (
                <span className="rounded border border-slate-700 px-1 text-[11px] text-slate-400">
                  in {getToolMeta(tool.parentTab).shortLabel}
                </span>
              )}
              {tool.kind === 'tool' && TOOL_SHORTCUT_BADGES[tool.parentTab] && (
                <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-px font-mono text-[11px] text-slate-300">
                  {TOOL_SHORTCUT_BADGES[tool.parentTab]}
                </kbd>
              )}
              {(tool.kind === 'tool' ? mergedBadges.toolDots?.[tool.parentTab] ?? [] : []).map((dot) => (
                <span
                  key={dot}
                  data-tool-dot={dot}
                  title={`Active: ${dot}`}
                  aria-label={`Active: ${dot}`}
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    dot === 'removals' ? 'bg-rose-400' : dot === 'rework' ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                />
              ))}
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">
              {tool.description}
            </span>
          </span>
        </button>
        <button
          type="button"
          data-testid={`all-tools-pin-${tool.id}`}
          aria-pressed={isPinned}
          aria-label={isPinned ? `Unpin ${tool.label}` : `Pin ${tool.label}`}
          title={isPinned ? `Unpin ${tool.label}` : `Pin ${tool.label} to All Tools`}
          onClick={() => togglePin(tool.id)}
          className={`inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
            isPinned ? 'text-cyan-300' : 'text-slate-500 hover:bg-slate-700 hover:text-slate-200'
          }`}
        >
          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>
      </div>
    );
  };

  const filteredTools = filterWorkspaceTools(ALL_TOOL_ENTRIES, toolFilter);
  const filteredIds = new Set(filteredTools.map((t) => t.id));
  const pinnedTools = toolPrefs.pinned
    .map((id) => getToolEntry(id))
    .filter((t) => filteredIds.has(t.id));
  const recentTools = toolPrefs.recent
    .filter((id) => id !== activeTab)
    .map((id) => getToolEntry(id))
    .filter((t) => filteredIds.has(t.id));

  const renderBadge = (wsId: WorkspaceId) => {
    
    if (wsId === 'explore' && mergedBadges.exploreRemovals && mergedBadges.exploreRemovals > 0) {
      return (
        <span
          data-testid="rail-explore-removals-badge"
          className="absolute right-1 top-1 min-w-[16px] rounded-full bg-rose-600 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white"
          title={`${mergedBadges.exploreRemovals} virtually removed part${mergedBadges.exploreRemovals === 1 ? '' : 's'} (what-if)`}
        >
          {formatBadgeCount(mergedBadges.exploreRemovals)}
        </span>
      );
    }
    if (wsId === 'rework' && ((mergedBadges.reworkMods ?? 0) > 0
      || mergedBadges.reworkDnpSyncOn || mergedBadges.reworkJumperSyncOn)) {
      const syncNote = [
        mergedBadges.reworkDnpSyncOn ? 'DNP sync on' : null,
        mergedBadges.reworkJumperSyncOn ? 'jumper sync on' : null,
      ].filter(Boolean).join(', ');
      return (
        <span
          data-testid="rail-rework-badge"
          className={`absolute right-1 top-1 min-w-[16px] rounded-full bg-amber-700 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white ${
            syncNote ? 'ring-2 ring-amber-300/80' : ''
          }`}
          title={`${mergedBadges.reworkMods ?? 0} active Rework mod${(mergedBadges.reworkMods ?? 0) === 1 ? '' : 's'}${syncNote ? ` · ${syncNote}` : ''}`}
        >
          {formatBadgeCount(mergedBadges.reworkMods ?? 0)}
        </span>
      );
    }
    if (wsId === 'verify') {
      if (mergedBadges.drcErrors && mergedBadges.drcErrors > 0) {
        return (
          <span
            className="absolute right-1 top-1 min-w-[16px] rounded-full bg-rose-600 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white"
            title={`${mergedBadges.drcErrors} DRC error${mergedBadges.drcErrors === 1 ? '' : 's'}`}
          >
            {formatBadgeCount(mergedBadges.drcErrors)}
          </span>
        );
      }
      if (mergedBadges.drcWarnings && mergedBadges.drcWarnings > 0) {
        return (
          <span
            className="absolute right-1 top-1 min-w-[16px] rounded-full bg-amber-700 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white"
            title={`${mergedBadges.drcWarnings} DRC warning${mergedBadges.drcWarnings === 1 ? '' : 's'}`}
          >
            {formatBadgeCount(mergedBadges.drcWarnings)}
          </span>
        );
      }
    }
    if (wsId === 'signals' && mergedBadges.highlightedNets && mergedBadges.highlightedNets > 0) {
      return (
        <span
          className="absolute right-1 top-1 min-w-[16px] rounded-full bg-cyan-600 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white"
          title={`${mergedBadges.highlightedNets} highlighted net${mergedBadges.highlightedNets === 1 ? '' : 's'}`}
        >
          {formatBadgeCount(mergedBadges.highlightedNets)}
        </span>
      );
    }
    if (wsId === 'review' && mergedBadges.openPins && mergedBadges.openPins > 0) {
      return (
        <span
          className="absolute right-1 top-1 min-w-[16px] rounded-full bg-emerald-600 px-1 text-center font-mono text-[11px] font-semibold leading-4 text-white"
          title={`${mergedBadges.openPins} open 3D pin${mergedBadges.openPins === 1 ? '' : 's'}`}
        >
          {formatBadgeCount(mergedBadges.openPins)}
        </span>
      );
    }
    return null;
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = drawerWidthRef.current;
    const onMove = (ev: PointerEvent) => {
      const next = clampDrawerWidth(startWidth + (startX - ev.clientX));
      setDrawerWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveDrawerWidth(drawerWidthRef.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const topWorkspaces = WORKSPACES.filter((w) => w.position === 'top');
  const bottomWorkspaces = WORKSPACES.filter((w) => w.position === 'bottom');

  return (
    <div className="flex h-full shrink-0">
      {/* Mobile bottom-sheet backdrop */}
      {isMobile && sidebarOpen && (
        <button
          type="button"
          data-testid="inspector-sheet-backdrop"
          aria-label="Close inspector panel"
          onClick={() => onToggleSidebar(false)}
          className="fixed inset-0 z-40 bg-slate-950/60"
        />
      )}
      {/* Contextual Inspector Drawer (bottom sheet on mobile) */}
      {sidebarOpen && (
        <aside
          ref={drawerRef}
          tabIndex={isMobile ? -1 : undefined}
          role={isMobile ? 'dialog' : undefined}
          aria-modal={isMobile ? true : undefined}
          aria-label={`${activeWorkspace.label} inspector panel`}
          style={isMobile ? undefined : { width: `${drawerWidth}px` }}
          className={isMobile
            ? 'fixed inset-x-0 bottom-0 z-50 flex h-[62vh] w-full flex-col rounded-t-2xl border-t border-slate-700 bg-slate-950 shadow-2xl focus:outline-none'
            : 'relative flex max-w-[calc(100vw-60px)] shrink-0 flex-col border-l border-slate-800 bg-slate-950 sm:max-w-[58vw]'}
        >
          {!isMobile && (
          <div
            id="inspectorResizeHandle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector drawer"
            aria-valuemin={DRAWER_MIN_WIDTH}
            aria-valuemax={DRAWER_MAX_WIDTH}
            aria-valuenow={drawerWidth}
            tabIndex={0}
            onPointerDown={handleResizePointerDown}
            onDoubleClick={() => {
              setDrawerWidth(DRAWER_COMPACT_WIDTH);
              saveDrawerWidth(DRAWER_COMPACT_WIDTH);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                const next = clampDrawerWidth(drawerWidth + 24);
                setDrawerWidth(next);
                saveDrawerWidth(next);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                const next = clampDrawerWidth(drawerWidth - 24);
                setDrawerWidth(next);
                saveDrawerWidth(next);
              }
            }}
            title="Drag to resize drawer (double-click to reset)"
            className="absolute -left-1 bottom-0 top-0 z-30 w-2 cursor-col-resize hover:bg-cyan-500/40 focus:bg-cyan-500/60 focus:outline-none transition-colors"
          />
          )}
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-2">
            <div className="min-w-0 flex-1">
              <nav aria-label="Breadcrumb" className="relative flex min-w-0 items-center gap-1" data-testid="inspector-breadcrumb">
                <span className="shrink-0 text-xs font-semibold tracking-tight text-slate-100">
                  {workflowHomeOpen ? 'Home' : activeWorkspace.label}
                </span>
                <span aria-hidden="true" className="shrink-0 text-[11px] font-medium text-slate-500">›</span>
                {activeWorkspace.tools.length > 1 ? (
                  <button
                    ref={siblingBtnRef}
                    type="button"
                    data-testid="inspector-sibling-switcher"
                    aria-haspopup="dialog"
                    aria-expanded={siblingMenuOpen}
                    onClick={() => {
                      setAllToolsOpen(false);
                      setSiblingMenuOpen((v) => !v);
                    }}
                    className={`inline-flex min-w-0 items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-medium hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                      subTabLabel ? 'text-slate-300' : 'text-cyan-300'
                    }`}
                    title={`Switch tool inside ${activeWorkspace.label}`}
                  >
                    <span className="truncate">{activeTool.label}</span>
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
                  </button>
                ) : (
                  <span className={`truncate text-[11px] font-medium ${subTabLabel ? 'text-slate-300' : 'text-cyan-300'}`}>
                    {activeTool.label}
                  </span>
                )}
                {subTabLabel && (
                  <>
                    <span aria-hidden="true" className="shrink-0 text-[11px] font-medium text-slate-500">›</span>
                    <span className="truncate text-[11px] font-medium text-cyan-300" data-testid="inspector-breadcrumb-subtab">
                      {subTabLabel}
                    </span>
                  </>
                )}
                {siblingMenuOpen && activeWorkspace.tools.length > 1 && (
                  <div
                    ref={siblingMenuRef}
                    role="dialog"
                    data-testid="inspector-sibling-menu"
                    aria-label={`${activeWorkspace.label} tools`}
                    className="absolute left-0 top-full z-40 mt-1 w-56 rounded-xl border border-slate-700 bg-slate-900/95 py-1 shadow-2xl backdrop-blur"
                  >
                    {activeWorkspace.tools.map((tool) => {
                      const ToolIcon = TOOL_ICONS[tool.id];
                      const active = tool.id === activeTab;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => {
                            setSiblingMenuOpen(false);
                            onSelectTab(tool.id);
                          }}
                          className={`flex min-h-[28px] w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
                            active ? 'bg-cyan-950/60 font-semibold text-cyan-200' : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <ToolIcon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                            <span className="truncate">{tool.label}</span>
                          </span>
                          {TOOL_SHORTCUT_BADGES[tool.id] && (
                            <kbd className="rounded border border-slate-700 bg-slate-800 px-1 font-mono text-[11px] text-slate-300">
                              {TOOL_SHORTCUT_BADGES[tool.id]}
                            </kbd>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </nav>
              <p className="mt-0.5 truncate text-[11px] text-slate-400" title={activeTool.description}>
                {activeTool.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                id="toolBackBtn"
                type="button"
                disabled={!prevTool}
                onClick={goBackTool}
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 hover:bg-slate-700 hover:text-slate-100 disabled:opacity-35 transition-colors"
                title={prevTool
                  ? `Back to ${prevTool.label} (Alt+←)`
                  : 'No previous tool'}
                aria-label={prevTool ? `Back to ${prevTool.label}` : 'Back to previous tool'}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                data-testid="inspector-contextual-help-btn"
                onClick={() => {
                  const target = TUTORIAL_TARGET_BY_TAB[activeTab];
                  useViewerStore.getState().openTutorialTarget(target.trackId, target.stepIndex);
                }}
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:border-cyan-500/60 hover:bg-slate-700 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title={`Tutorial & guide for ${activeTool.label}`}
                aria-label={`Open tutorial for ${activeTool.label}`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
              <button
                ref={allToolsBtnRef}
                id="allToolsMenuBtn"
                type="button"
                aria-haspopup="dialog"
                aria-expanded={allToolsOpen}
                onClick={() => {
                  setSiblingMenuOpen(false);
                  setAllToolsOpen(!allToolsOpen);
                }}
                className={`inline-flex min-h-[28px] items-center gap-1 rounded border px-1.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  allToolsOpen
                    ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-slate-100'
                }`}
                title={`Browse all ${ALL_TOOL_ENTRIES.length} tools grouped by workflow`}
              >
                <LayoutGrid className="h-3 w-3" />
                <span>All Tools</span>
              </button>
              {!isMobile && (
              <button
                type="button"
                data-testid="drawer-expand-toggle"
                aria-pressed={isDrawerExpanded(drawerWidth)}
                onClick={() => {
                  const next = toggledDrawerWidth(drawerWidth);
                  setDrawerWidth(next);
                  saveDrawerWidth(next);
                }}
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title={isDrawerExpanded(drawerWidth)
                  ? 'Compact drawer (392px)'
                  : 'Expand drawer (540px)'}
                aria-label={isDrawerExpanded(drawerWidth)
                  ? 'Compact inspector drawer'
                  : 'Expand inspector drawer'}
              >
                {isDrawerExpanded(drawerWidth)
                  ? <ChevronsRightLeft className="h-3.5 w-3.5" />
                  : <ChevronsLeftRight className="h-3.5 w-3.5" />}
              </button>
              )}
              <button
                type="button"
                onClick={() => onToggleSidebar(false)}
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title="Collapse inspector drawer"
                aria-label="Collapse inspector drawer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* All Tools Categorized Directory Popover */}
          {allToolsOpen && (
            <div
              ref={popoverRef}
              id="allToolsPopover"
              role="dialog"
              aria-label="All PCB viewer tools"
              className="absolute right-2 top-12 z-40 max-h-[75vh] w-[360px] max-w-[calc(100%-1rem)] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 p-2.5 shadow-2xl backdrop-blur"
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  All Tools
                </span>
                <span className="text-[11px] text-slate-400">Keys 1–{WORKSPACES.length} switch workspaces</span>
              </div>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  ref={toolFilterRef}
                  type="text"
                  value={toolFilter}
                  onChange={(e) => setToolFilter(e.target.value)}
                  placeholder="Filter tools…"
                  aria-label="Filter tools"
                  data-testid="all-tools-filter"
                  className="min-h-[28px] w-full rounded-lg border border-slate-700 bg-slate-950/70 py-1 pl-7 pr-7 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                />
                {toolFilter && (
                  <button
                    type="button"
                    data-testid="all-tools-filter-clear"
                    aria-label="Clear tool filter"
                    title="Clear filter (Esc)"
                    onClick={() => {
                      setToolFilter('');
                      toolFilterRef.current?.focus();
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {pinnedTools.length > 0 && (
                <div className="mb-2.5" data-testid="all-tools-pinned">
                  <div className="mb-1 px-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    Pinned
                  </div>
                  <div className="space-y-0.5">{pinnedTools.map(renderToolRow)}</div>
                </div>
              )}
              {recentTools.length > 0 && (
                <div className="mb-2.5" data-testid="all-tools-recent">
                  <div className="mb-1 px-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                    Recent
                  </div>
                  <div className="space-y-0.5">{recentTools.map(renderToolRow)}</div>
                </div>
              )}
              {filteredTools.length === 0 ? (
                <p className="px-1.5 py-2 text-[11px] text-slate-400">
                  No tools match “{toolFilter}”. Esc clears the filter.
                </p>
              ) : (
              <div className="space-y-2.5">
                {WORKSPACES.map((ws) => {
                  const wsTools = toolEntriesForWorkspace(ws.id).filter((t) => filteredIds.has(t.id));
                  if (wsTools.length === 0) return null;
                  return (
                  <div key={ws.id}>
                    <div className="mb-1 flex items-center justify-between px-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                        {ws.label}
                      </span>
                      <span className="text-[11px] text-slate-400">{ws.subtitle}</span>
                    </div>
                    <div className="space-y-0.5">
                      {wsTools.map(renderToolRow)}
                    </div>
                  </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {/* Contextual Sub-Tabs (hidden for single-tool workspaces) */}
          {activeWorkspace.tools.length > 1 && (
            <Tabs
              ariaLabel={`${activeWorkspace.label} tools`}
              activeId={activeTab}
              onSelect={onSelectTab}
              panelId="pcbInspectorTabPanel"
              className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900/80 px-2 py-1.5"
              items={activeWorkspace.tools.map((tool) => {
                const Icon = TOOL_ICONS[tool.id];
                return {
                  id: tool.id,
                  domId: `pcbTab-${tool.id}`,
                  title: tool.description,
                  label: (
                    <>
                      <Icon className="h-3 w-3 shrink-0" />
                      <span className="whitespace-nowrap">{tool.shortLabel}</span>
                    </>
                  ),
                };
              })}
            />
          )}

          {/* Active Tool Body (stays mounted beneath Workflow Home) */}
          <div className="relative flex min-h-0 flex-1 flex-col">
          {/* inert+aria-hidden while Home overlays it: panel controls
              must not stay tabbable/readable beneath the overlay. */}
          <div
            className="flex min-h-0 flex-1 flex-col"
            {...(workflowHomeOpen
              ? { inert: true, 'aria-hidden': true } as Record<string, unknown>
              : {})}
          >
          <TabPanel
            id="pcbInspectorTabPanel"
            labelledBy={activeWorkspace.tools.length > 1 ? `pcbTab-${activeTab}` : undefined}
            className="min-h-0 flex-1 overflow-hidden"
          >
            {children}
          </TabPanel>
          </div>
          {workflowHomeOpen && workflowStatus && (
            <Suspense fallback={(
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950 text-xs text-slate-400" role="status">
                Loading workflow home…
              </div>
            )}>
              <WorkflowHome
                status={{ ...workflowStatus, drcErrors, drcWarnings, drcRun, highlightedNets: highlightedNetCount, openPins: openPinCount, layerCount, diffChanges }}
                toolPrefs={toolPrefs}
                activeTab={activeTab}
                onNavigate={(tab, subTab) => {
                  if (onWorkflowNavigate) onWorkflowNavigate(tab, subTab);
                  else onSelectTab(tab);
                }}
                onNavigateEntry={(entry) => {
                  if (onNavigateEntry) onNavigateEntry(entry);
                  else onSelectTab(entry.parentTab);
                }}
                onTogglePin={togglePin}
                onClose={() => useViewerStore.getState().setWorkflowHomeOpen(false)}
              />
            </Suspense>
          )}
          </div>
        </aside>
      )}

      {/* Permanent Far-Right Vertical Activity Rail */}
      <nav
        aria-label="PCB viewer workspaces"
        className="flex w-[60px] shrink-0 flex-col items-center gap-1 border-l border-slate-800 bg-slate-900/95 py-2"
      >
        <button
          type="button"
          id="pcbWorkspace-home"
          data-testid="rail-workflow-home-btn"
          aria-pressed={sidebarOpen && workflowHomeOpen}
          onClick={() => {
            const store = useViewerStore.getState();
            if (sidebarOpen && workflowHomeOpen) store.setWorkflowHomeOpen(false);
            else store.setWorkflowHomeOpen(true);
          }}
          title="Workflow Home: task launcher, recent & favorites"
          className={`relative flex min-h-[28px] w-full flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
            sidebarOpen && workflowHomeOpen
              ? 'bg-slate-800/80 text-cyan-300'
              : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
          }`}
        >
          {sidebarOpen && workflowHomeOpen && (
            <span aria-hidden="true" className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-cyan-400" />
          )}
          <Home className="h-4 w-4 shrink-0" />
          <span className="leading-none">Home</span>
        </button>
        {topWorkspaces.map((ws) => {
          const Icon = WORKSPACE_ICONS[ws.id];
          const isCurrent = sidebarOpen && activeWorkspace.id === ws.id;
          return (
            <button
              key={ws.id}
              id={`pcbWorkspace-${ws.id}`}
              type="button"
              data-workspace={ws.id}
              aria-pressed={isCurrent}
              onClick={() => handleWorkspaceClick(ws.id)}
              title={`${ws.label}: ${ws.subtitle} (${ws.shortcutDigit})`}
              className={`relative flex min-h-[28px] w-full flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
                isCurrent
                  ? 'bg-slate-800/80 text-cyan-300'
                  : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
              }`}
            >
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-cyan-400"
                />
              )}
              <Icon className="h-4 w-4 shrink-0" />
              <span className="leading-none">{ws.label}</span>
              {renderBadge(ws.id)}
            </button>
          );
        })}

        <div className="mt-auto flex w-full flex-col items-center gap-1 border-t border-slate-800 pt-2">
          {bottomWorkspaces.map((ws) => {
            const Icon = WORKSPACE_ICONS[ws.id];
            const isCurrent = sidebarOpen && activeWorkspace.id === ws.id;
            return (
              <button
                key={ws.id}
                id={`pcbWorkspace-${ws.id}`}
                type="button"
                data-workspace={ws.id}
                aria-pressed={isCurrent}
                onClick={() => handleWorkspaceClick(ws.id)}
                title={`${ws.label}: ${ws.subtitle} (${ws.shortcutDigit})`}
                className={`relative flex min-h-[28px] w-full flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 ${
                  isCurrent
                    ? 'bg-slate-800/80 text-cyan-300'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-r bg-cyan-400"
                  />
                )}
                <Icon className="h-4 w-4 shrink-0" />
                <span className="leading-none">{ws.label}</span>
              </button>
            );
          })}

          <button
            id="toggleSidebarBtn"
            type="button"
            onClick={() => onToggleSidebar(!sidebarOpen)}
            className="flex min-h-[28px] w-full flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium text-slate-400 hover:bg-slate-800/50 hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
            title={sidebarOpen ? 'Collapse inspector drawer' : 'Expand inspector drawer'}
            aria-label={sidebarOpen ? 'Collapse inspector drawer' : 'Expand inspector drawer'}
          >
            {sidebarOpen ? (
              <PanelRightClose className="h-4 w-4 shrink-0" />
            ) : (
              <PanelRightOpen className="h-4 w-4 shrink-0" />
            )}
          </button>
        </div>
      </nav>
    </div>
  );
}
