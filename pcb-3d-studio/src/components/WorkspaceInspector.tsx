import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Cable,
  ClipboardCheck,
  Compass,
  Cpu,
  FileCheck2,
  Gauge,
  GitCompare,
  Highlighter,
  Layers,
  LayoutGrid,
  MapPin,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Presentation,
  Ruler,
  ShieldCheck,
  Table2,
  Wrench,
  X,
} from 'lucide-react';
import type { PluginTabId } from '../core/pluginTypes';
import {
  WORKSPACES,
  getToolMeta,
  getWorkspaceForTab,
  type WorkspaceId,
} from '../config/workspaces';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface WorkspaceBadges {
  drcErrors?: number;
  drcWarnings?: number;
  highlightedNets?: number;
  openPins?: number;
}

export interface WorkspaceInspectorProps {
  activeTab: PluginTabId;
  sidebarOpen: boolean;
  onSelectTab: (tab: PluginTabId) => void;
  onToggleSidebar: (open?: boolean) => void;
  badges?: WorkspaceBadges;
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

const DRAWER_WIDTH_KEY = 'dla-pcb3d-drawer-width-v1';
const DEFAULT_DRAWER_WIDTH = 392;
const MIN_DRAWER_WIDTH = 320;
const MAX_DRAWER_WIDTH = 640;

function clampDrawerWidth(w: number): number {
  return Math.max(MIN_DRAWER_WIDTH, Math.min(MAX_DRAWER_WIDTH, Math.round(w)));
}

function loadDrawerWidth(): number {
  try {
    const raw = window.localStorage.getItem(DRAWER_WIDTH_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return clampDrawerWidth(parsed);
    }
  } catch { /* file:// or private browsing */ }
  return DEFAULT_DRAWER_WIDTH;
}

function saveDrawerWidth(w: number): void {
  try {
    window.localStorage.setItem(DRAWER_WIDTH_KEY, String(clampDrawerWidth(w)));
  } catch { /* file:// or private browsing */ }
}

function formatBadgeCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

export function WorkspaceInspector({
  activeTab,
  sidebarOpen,
  onSelectTab,
  onToggleSidebar,
  badges,
  children,
}: WorkspaceInspectorProps) {
  const [allToolsOpen, setAllToolsOpen] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState<number>(loadDrawerWidth);
  const drawerWidthRef = useRef<number>(drawerWidth);
  drawerWidthRef.current = drawerWidth;
  const popoverRef = useRef<HTMLDivElement>(null);
  const allToolsBtnRef = useRef<HTMLButtonElement>(null);
  const lastTabByWorkspaceRef = useRef<Partial<Record<WorkspaceId, PluginTabId>>>({});

  const activeWorkspace = getWorkspaceForTab(activeTab);
  const activeTool = getToolMeta(activeTab);

  useEffect(() => {
    lastTabByWorkspaceRef.current[activeWorkspace.id] = activeTab;
  }, [activeTab, activeWorkspace.id]);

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
        setAllToolsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [allToolsOpen]);

  const handleWorkspaceClick = (wsId: WorkspaceId, defaultTab: PluginTabId) => {
    if (sidebarOpen && activeWorkspace.id === wsId) {
      onToggleSidebar(false);
      return;
    }
    const target = lastTabByWorkspaceRef.current[wsId] ?? defaultTab;
    onSelectTab(target);
  };

  const renderBadge = (wsId: WorkspaceId) => {
    if (!badges) return null;
    if (wsId === 'verify') {
      if (badges.drcErrors && badges.drcErrors > 0) {
        return (
          <span
            className="absolute right-1 top-1 min-w-[16px] rounded-full bg-rose-600 px-1 text-center font-mono text-[9px] font-semibold leading-4 text-white"
            title={`${badges.drcErrors} DRC error${badges.drcErrors === 1 ? '' : 's'}`}
          >
            {formatBadgeCount(badges.drcErrors)}
          </span>
        );
      }
      if (badges.drcWarnings && badges.drcWarnings > 0) {
        return (
          <span
            className="absolute right-1 top-1 min-w-[16px] rounded-full bg-amber-600 px-1 text-center font-mono text-[9px] font-semibold leading-4 text-white"
            title={`${badges.drcWarnings} DRC warning${badges.drcWarnings === 1 ? '' : 's'}`}
          >
            {formatBadgeCount(badges.drcWarnings)}
          </span>
        );
      }
    }
    if (wsId === 'signals' && badges.highlightedNets && badges.highlightedNets > 0) {
      return (
        <span
          className="absolute right-1 top-1 min-w-[16px] rounded-full bg-cyan-600 px-1 text-center font-mono text-[9px] font-semibold leading-4 text-white"
          title={`${badges.highlightedNets} highlighted net${badges.highlightedNets === 1 ? '' : 's'}`}
        >
          {formatBadgeCount(badges.highlightedNets)}
        </span>
      );
    }
    if (wsId === 'review' && badges.openPins && badges.openPins > 0) {
      return (
        <span
          className="absolute right-1 top-1 min-w-[16px] rounded-full bg-emerald-600 px-1 text-center font-mono text-[9px] font-semibold leading-4 text-white"
          title={`${badges.openPins} open 3D pin${badges.openPins === 1 ? '' : 's'}`}
        >
          {formatBadgeCount(badges.openPins)}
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
      {/* Contextual Inspector Drawer */}
      {sidebarOpen && (
        <aside
          aria-label={`${activeWorkspace.label} inspector panel`}
          style={{ width: `${drawerWidth}px` }}
          className="relative flex max-w-[calc(100vw-60px)] shrink-0 flex-col border-l border-slate-800 bg-slate-950 sm:max-w-[58vw]"
        >
          <div
            id="inspectorResizeHandle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector drawer"
            aria-valuemin={MIN_DRAWER_WIDTH}
            aria-valuemax={MAX_DRAWER_WIDTH}
            aria-valuenow={drawerWidth}
            tabIndex={0}
            onPointerDown={handleResizePointerDown}
            onDoubleClick={() => {
              setDrawerWidth(DEFAULT_DRAWER_WIDTH);
              saveDrawerWidth(DEFAULT_DRAWER_WIDTH);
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
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold tracking-tight text-slate-100">
                  {activeWorkspace.label}
                </span>
                <span className="text-[10px] font-medium text-slate-500">·</span>
                <span className="truncate text-[11px] font-medium text-cyan-300">
                  {activeTool.label}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-400" title={activeTool.description}>
                {activeTool.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                ref={allToolsBtnRef}
                id="allToolsMenuBtn"
                type="button"
                aria-haspopup="menu"
                aria-expanded={allToolsOpen}
                onClick={() => setAllToolsOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                  allToolsOpen
                    ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-slate-100'
                }`}
                title="Browse all 17 tools grouped by workflow"
              >
                <LayoutGrid className="h-3 w-3" />
                <span>All Tools</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleSidebar(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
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
              role="menu"
              aria-label="All PCB viewer tools"
              className="absolute right-2 top-12 z-40 max-h-[75vh] w-[360px] max-w-[calc(100%-1rem)] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 p-2.5 shadow-2xl backdrop-blur"
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  All Tools
                </span>
                <span className="text-[10px] text-slate-400">Keys 1–5 switch workspaces</span>
              </div>
              <div className="space-y-2.5">
                {WORKSPACES.map((ws) => (
                  <div key={ws.id}>
                    <div className="mb-1 flex items-center justify-between px-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        {ws.label}
                      </span>
                      <span className="text-[10px] text-slate-400">{ws.subtitle}</span>
                    </div>
                    <div className="space-y-0.5">
                      {ws.tools.map((tool) => {
                        const Icon = TOOL_ICONS[tool.id];
                        const isActive = activeTab === tool.id;
                        return (
                          <button
                            key={tool.id}
                            type="button"
                            role="menuitem"
                            data-all-tools-item={tool.id}
                            onClick={() => {
                              setAllToolsOpen(false);
                              onSelectTab(tool.id);
                            }}
                            className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                              isActive
                                ? 'bg-cyan-950/60 text-cyan-200'
                                : 'text-slate-200 hover:bg-slate-800'
                            }`}
                          >
                            <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium leading-tight">{tool.label}</div>
                              <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                                {tool.description}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Contextual Sub-Tabs (2–4 per workspace) */}
          <div
            role="tablist"
            aria-label={`${activeWorkspace.label} tools`}
            className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900/80 px-2 py-1.5"
          >
            {activeWorkspace.tools.map((tool) => {
              const Icon = TOOL_ICONS[tool.id];
              const active = activeTab === tool.id;
              return (
                <button
                  key={tool.id}
                  id={`pcbTab-${tool.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab(tool.id)}
                  title={tool.description}
                  className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-slate-700 bg-slate-800 text-cyan-300 shadow-sm'
                      : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="whitespace-nowrap">{tool.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Active Tool Body */}
          <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
        </aside>
      )}

      {/* Permanent Far-Right Vertical Activity Rail */}
      <nav
        aria-label="PCB viewer workspaces"
        className="flex w-[60px] shrink-0 flex-col items-center gap-1 border-l border-slate-800 bg-slate-900/95 py-2"
      >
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
              onClick={() => handleWorkspaceClick(ws.id, ws.defaultTab)}
              title={`${ws.label}: ${ws.subtitle} (${ws.shortcutDigit})`}
              className={`relative flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium transition-colors ${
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
                onClick={() => handleWorkspaceClick(ws.id, ws.defaultTab)}
                title={`${ws.label}: ${ws.subtitle} (${ws.shortcutDigit})`}
                className={`relative flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium transition-colors ${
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
            className="flex w-full flex-col items-center gap-1 px-1 py-2 text-[10px] font-medium text-slate-400 hover:bg-slate-800/50 hover:text-slate-100 transition-colors"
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
