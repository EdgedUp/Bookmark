import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  HelpCircle,
  MapPin,
  Maximize2,
  Palette,
  RotateCcw,
  Scissors,
  X,
} from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Menu } from './ui/Menu';
import { WhatIfScenarioControls } from '../plugins/bom/WhatIfScenarioControls';
import { DOCK_SHORTCUT_ROWS } from '../config/shortcuts';
import { useViewerStore } from '../state/viewerStore';
import {
  capModeChips,
  type ModeChip,
  type ModeChipId,
} from '../utils/toolNavigation';

export interface ViewportDockProps {
  xray: boolean;
  bareBoard: boolean;
  appearanceOpen: boolean;
  sectionOpen: boolean;
  measureMode: boolean;
  pinMode: boolean;
  activeVisualCount?: number;
  onClearVisuals?: () => void;
  onSetView: (view: 'top' | 'bottom' | 'iso') => void;
  onResetView: () => void;
  onToggleXray: () => void;
  onToggleBareBoard: () => void;
  onToggleAppearance: () => void;
  onToggleSection: () => void;
  onToggleMeasureMode: () => void;
  onTogglePinMode: () => void;
  /** Virtual depopulate (what-if): badge/popover, separate from
   *  activeVisualCount — Clear never restores removed parts. */
  depopItems?: ReadonlyArray<{
    id: string;
    refDes: string;
    /** Manually removed (Restore/promote act on these). */
    manual?: boolean;
    /** Covered by an active remove-component rework mod. */
    inRework?: boolean;
  }>;
  depopCanUndo?: boolean;
  onDepopFocus?: (id: string) => void;
  onDepopRestore?: (id: string) => void;
  onDepopRestoreAll?: () => void;
  onDepopUndo?: () => void;
  /** Promote a manually removed part to a Rework DNP mod. */
  onDepopPromoteToRework?: (id: string) => void;
  /** Stage 4 scenario: active name + Save/Load in the popover.
   *  Badge/popover also show with zero removals while a scenario
   *  is active, so its name stays visible and loadable. */
  depopScenarioName?: string | null;
  depopScenarioNote?: string | null;
  onDepopSaveScenario?: (name: string, note: string) => void;
  onDepopLoadScenarioFile?: (file: File) => void;
  /** Open App's single shared scenario file input. */
  onDepopRequestLoadScenario?: () => void;
  /** Active-mode chips strip above the dock (Batch 1A). What-If
   *  chip click opens the depop popover and has no ✕; DNP/Jumper
   *  ✕ toggles that sync off; Clear never restores removals. */
  modeChips?: ModeChip[];
  onModeChipDismiss?: (id: ModeChipId) => void;
}

const MOUSE_CONTROLS: Array<[string, string]> = [
  ['Left-drag', 'Rotate camera'],
  ['Right-drag', 'Pan board'],
  ['Wheel', 'Zoom in / out'],
  ['Click', 'Select part, pin, or net'],
  ['Right-click', 'Part model & polarity menu'],
  ['Right-click ghost', 'Restore a virtually removed part'],
  ['Right-click part', 'Rework actions (wire, DNP, deadbug)'],
];

export function ViewportDock({
  xray,
  bareBoard,
  appearanceOpen,
  sectionOpen,
  measureMode,
  pinMode,
  activeVisualCount = 0,
  onClearVisuals,
  onSetView,
  onResetView,
  onToggleXray,
  onToggleBareBoard,
  onToggleAppearance,
  onToggleSection,
  onToggleMeasureMode,
  onTogglePinMode,
  depopItems = [],
  depopCanUndo = false,
  onDepopFocus,
  onDepopRestore,
  onDepopRestoreAll,
  onDepopUndo,
  onDepopPromoteToRework,
  depopScenarioName = null,
  depopScenarioNote = null,
  onDepopSaveScenario,
  onDepopLoadScenarioFile,
  onDepopRequestLoadScenario,
  modeChips = [],
  onModeChipDismiss,
}: ViewportDockProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [depopOpen, setDepopOpen] = useState(false);
  // Mobile (<=640px) grouped menus; desktop pill bar unchanged.
  const [mobileMenu, setMobileMenu] = useState<'view' | 'display' | 'tools' | null>(null);
  const helpRef = useRef<HTMLDivElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const depopRef = useRef<HTMLDivElement>(null);
  const depopBtnRef = useRef<HTMLButtonElement>(null);
  const mobileMenuBtnRefs = useRef<Partial<Record<'view' | 'display' | 'tools', HTMLButtonElement | null>>>({});

  // Help and What-If popovers are mutually exclusive; both trap
  // focus, close on click-outside, and own Escape in capture phase
  // (stopPropagation) so Esc closes the popover, not the selection.
  useFocusTrap(helpRef, helpOpen);
  useFocusTrap(depopRef, depopOpen);

  const closeHelp = (returnFocus = true) => {
    setHelpOpen(false);
    if (returnFocus) helpBtnRef.current?.focus();
  };
  const closeDepop = (returnFocus = true) => {
    setDepopOpen(false);
    if (returnFocus) depopBtnRef.current?.focus();
  };
  const closeMobileMenu = (returnFocus = true) => {
    const open = mobileMenu;
    setMobileMenu(null);
    if (returnFocus && open) mobileMenuBtnRefs.current[open]?.focus();
  };

  const mobileMenuAnchorRef = useMemo(
    () => ({
      current: mobileMenu ? (mobileMenuBtnRefs.current[mobileMenu] ?? null) : null,
    }),
    [mobileMenu],
  );

  // The mobile menu is sm:hidden: crossing to >=640px hides it, so
  // close the state too — an invisible open menu must not keep
  // intercepting keyboard input on desktop.
  useEffect(() => {
    if (!mobileMenu || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 640px)');
    if (mq.matches) {
      setMobileMenu(null);
      return;
    }
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileMenu(null);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mobileMenu]);

  useEffect(() => {
    if (!helpOpen && !depopOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        helpOpen &&
        helpRef.current &&
        !helpRef.current.contains(target) &&
        (!helpBtnRef.current || !helpBtnRef.current.contains(target))
      ) {
        setHelpOpen(false);
      }
      if (
        depopOpen &&
        depopRef.current &&
        !depopRef.current.contains(target) &&
        (!depopBtnRef.current || !depopBtnRef.current.contains(target))
      ) {
        setDepopOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (helpOpen) closeHelp();
        if (depopOpen) closeDepop();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [helpOpen, depopOpen]);

  const toggleHelp = () => {
    setDepopOpen(false);
    setMobileMenu(null);
    setHelpOpen((v) => !v);
  };
  const toggleDepop = () => {
    setHelpOpen(false);
    setMobileMenu(null);
    setDepopOpen((v) => !v);
  };
  const openDepop = () => {
    setHelpOpen(false);
    setMobileMenu(null);
    setDepopOpen(true);
  };
  const toggleMobileMenu = (menu: 'view' | 'display' | 'tools') => {
    setHelpOpen(false);
    setDepopOpen(false);
    setMobileMenu((v) => (v === menu ? null : menu));
  };
  const runMobileAction = (fn: () => void) => {
    setMobileMenu(null);
    fn();
  };
  const { visible: visibleChips, overflow: overflowChips } =
    capModeChips(modeChips);

  const baseBtn =
    'inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full px-1.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:px-2';
  const inactiveBtn = 'text-slate-200 hover:bg-slate-800 hover:text-white';
  // Desktop grouped controls collapse into mobile menus <=640px;
  // Clear + What-If stay visible on the bar at every width.
  const desktopBtn = `${baseBtn} hidden sm:inline-flex`;
  const menuItemBtn =
    'flex min-h-[28px] w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400';

  return (
    <div className="flex flex-col items-center gap-1">
      {modeChips.length > 0 && (
        <div
          id="viewportModeChips"
          role="group"
          aria-label="Active viewport modes"
          className="dock-scroll pointer-events-auto flex max-w-[96vw] flex-nowrap items-center justify-start gap-1 overflow-x-auto sm:justify-center"
        >
          {visibleChips.map((chip) => (
            <span
              key={chip.id}
              data-mode-chip={chip.id}
              title={chip.title}
              className={`inline-flex items-center gap-1 min-h-[28px] shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium shadow ${
                chip.id === 'whatif'
                  ? 'border-rose-600 bg-rose-950/90 text-rose-100'
                  : chip.id === 'dnp-sync' || chip.id === 'jumper-sync'
                    ? 'border-amber-600 bg-amber-950/90 text-amber-100'
                    : 'border-cyan-600 bg-slate-900/95 text-cyan-100'
              }`}
            >
              {chip.id === 'whatif' ? (
                <button
                  type="button"
                  className="min-h-[28px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  title={chip.title}
                  onClick={openDepop}
                >
                  {chip.label}
                </button>
              ) : (
                <span>{chip.label}</span>
              )}
              {chip.dismissible && onModeChipDismiss && (
                <button
                  type="button"
                  aria-label={`Turn off ${chip.label}`}
                  title={chip.title}
                  className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-full px-0.5 leading-none hover:bg-slate-700/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  onClick={() => onModeChipDismiss(chip.id)}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
          {overflowChips.length > 0 && (
            <span
              data-mode-chip="overflow"
              title={overflowChips.map((c) => c.label).join(', ')}
              className="inline-flex min-h-[28px] shrink-0 items-center rounded-full border border-slate-600 bg-slate-900/95 px-2 py-0.5 text-[11px] font-medium text-slate-100 shadow"
            >
              +{overflowChips.length} more
            </span>
          )}
        </div>
      )}
    <div className="relative flex max-w-[96vw] justify-center">
    <div
      id="viewportDock"
      role="toolbar"
      aria-label="3D viewport controls"
      data-camera-nav-ignore
      className="dock-scroll pointer-events-auto relative flex max-w-[96vw] flex-nowrap items-center justify-start gap-0.5 overflow-x-auto rounded-full border border-slate-700/80 bg-slate-900/90 px-1.5 py-1 text-[11px] text-slate-200 shadow-2xl backdrop-blur sm:justify-center sm:px-2"
    >

      {/* Mobile grouped menus (<=640px); Clear + What-If stay visible */}
      {(['view', 'display', 'tools'] as const).map((menu) => (
        <button
          key={menu}
          ref={(el) => { mobileMenuBtnRefs.current[menu] = el; }}
          type="button"
          data-testid={`dock-mobile-${menu}-btn`}
          aria-haspopup="menu"
          aria-expanded={mobileMenu === menu}
          onClick={() => toggleMobileMenu(menu)}
          className={`${baseBtn} ${inactiveBtn} capitalize sm:hidden ${mobileMenu === menu ? 'bg-slate-800 text-cyan-300' : ''}`}
        >
          {menu === 'view' ? 'View' : menu === 'display' ? 'Display' : 'Tools'}
          <ChevronDown className="h-3 w-3 opacity-70" />
        </button>
      ))}

      {/* Group 1: Camera (desktop) */}
      <button
        id="viewTopBtn"
        type="button"
        onClick={() => onSetView('top')}
        className={`${desktopBtn} ${inactiveBtn}`}
        title="Top view (T)"
      >
        Top
      </button>
      <button
        id="viewBottomBtn"
        type="button"
        onClick={() => onSetView('bottom')}
        className={`${desktopBtn} ${inactiveBtn}`}
        title="Bottom view (B)"
      >
        Bot
      </button>
      <button
        id="viewIsoBtn"
        type="button"
        onClick={() => onSetView('iso')}
        className={`${desktopBtn} ${inactiveBtn}`}
        title="Isometric view (I)"
      >
        Iso
      </button>
      <button
        id="cameraResetBtn"
        type="button"
        onClick={onResetView}
        className={`${desktopBtn} ${inactiveBtn}`}
        title="Fit board or focus selection (F)"
        aria-label="Reset camera view"
      >
        <Maximize2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Fit</span>
      </button>

      <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-slate-700/80 sm:block" />

      {/* Group 2: Display / Inspection */}
      <button
        id="xrayToggleBtn"
        type="button"
        aria-pressed={xray}
        onClick={onToggleXray}
        className={`${desktopBtn} ${
          xray ? 'bg-cyan-950/70 text-cyan-300 ring-1 ring-inset ring-cyan-500/60' : inactiveBtn
        }`}
        title="Toggle X-Ray translucency mode (X)"
      >
        <Eye className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">X-Ray</span>
      </button>
      <button
        id="bareBoardToggleBtn"
        type="button"
        aria-pressed={bareBoard}
        onClick={onToggleBareBoard}
        className={`${desktopBtn} ${
          bareBoard ? 'bg-amber-950/70 text-amber-200 ring-1 ring-inset ring-amber-500/60' : inactiveBtn
        }`}
        title="Hide all components to inspect the bare PCB (Shift+B)"
      >
        <EyeOff className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Bare</span>
      </button>
      <button
        id="finishPanelBtn"
        type="button"
        aria-pressed={appearanceOpen}
        onClick={onToggleAppearance}
        className={`${desktopBtn} ${
          appearanceOpen ? 'bg-cyan-950/70 text-cyan-300 ring-1 ring-inset ring-cyan-500/60' : inactiveBtn
        }`}
        title="Solder mask, pad finish, lighting & inspection presets"
      >
        <Palette className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Finish</span>
      </button>
      <button
        id="sectionPanelBtn"
        type="button"
        aria-pressed={sectionOpen}
        onClick={onToggleSection}
        className={`${desktopBtn} ${
          sectionOpen ? 'bg-cyan-950/70 text-cyan-300 ring-1 ring-inset ring-cyan-500/60' : inactiveBtn
        }`}
        title="Layer explode & cross-section clipping plane"
      >
        <Scissors className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Section</span>
      </button>

      <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-slate-700/80 sm:block" />

      {/* Group 3: Canvas Interaction Tools + Help */}
      <button
        id="toolbarMeasureBtn"
        type="button"
        aria-pressed={measureMode}
        onClick={onToggleMeasureMode}
        className={`${desktopBtn} ${
          measureMode ? 'bg-amber-950/70 text-amber-200 ring-1 ring-inset ring-amber-500/60' : inactiveBtn
        }`}
        title="Toggle point-to-point 3D measurement mode (M)"
      >
        <Compass className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Measure</span>
      </button>
      <button
        id="toolbarPinBtn"
        type="button"
        aria-pressed={pinMode}
        onClick={onTogglePinMode}
        className={`${desktopBtn} ${
          pinMode ? 'bg-emerald-950/70 text-emerald-200 ring-1 ring-inset ring-emerald-500/60' : inactiveBtn
        }`}
        title="Click-to-pin 3D callout note on any part, pin, or net"
      >
        <MapPin className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Pin</span>
      </button>
      {(depopItems.length > 0 || depopScenarioName) && (
        <>
          <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-slate-700/80 sm:block" />
          <button
            ref={depopBtnRef}
            id="virtualDepopBadgeBtn"
            type="button"
            aria-expanded={depopOpen}
            aria-haspopup="dialog"
            onClick={toggleDepop}
            className={`${baseBtn} bg-rose-950/75 font-semibold text-rose-200 ring-1 ring-inset ring-rose-500/70 hover:bg-rose-900/80`}
            title="What-if: virtually removed parts (Clear does not restore these)"
          >
            <span className="sm:hidden">
              {depopItems.length > 0 ? `What-If ${depopItems.length}` : 'What-If'}
            </span>
            <span className="hidden sm:inline">
              {depopItems.length > 0
                ? `What-If: ${depopItems.length} removed`
                : `What-If: ${depopScenarioName}`}
            </span>
          </button>
        </>
      )}
      {onClearVisuals && (
        <>
          <span aria-hidden="true" className="mx-0.5 hidden h-4 w-px bg-slate-700/80 sm:block" />
          <button
            id="clearVisualsBtn"
            type="button"
            disabled={activeVisualCount === 0}
            data-clear-count={activeVisualCount}
            onClick={onClearVisuals}
            className={`${baseBtn} ${
              activeVisualCount > 0
                ? 'bg-rose-950/75 text-rose-200 ring-1 ring-inset ring-rose-500/60 hover:bg-rose-900/80'
                : 'text-slate-500 opacity-55 cursor-default'
            }`}
            title={
              activeVisualCount > 0
                ? `Clear ${activeVisualCount} active visual state${activeVisualCount === 1 ? '' : 's'} (highlights, selection, hidden layers, slice, explode, measure, overlays)`
                : 'No active visuals to clear'
            }
            aria-label={
              activeVisualCount > 0
                ? `Clear all visuals (${activeVisualCount} active)`
                : 'Clear all visuals'
            }
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear</span>
            {activeVisualCount > 0 && (
              <span className="ml-0.5 rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-4 text-white">
                {activeVisualCount}
              </span>
            )}
          </button>
        </>
      )}
      <button
        ref={helpBtnRef}
        id="viewportHelpBtn"
        type="button"
        aria-expanded={helpOpen}
        aria-haspopup="dialog"
        aria-label="Controls and shortcuts"
        onClick={toggleHelp}
        className={`${desktopBtn} ml-auto ${
          helpOpen ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
        }`}
        title="Mouse controls & keyboard shortcuts"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

    </div>
      {depopOpen && (depopItems.length > 0 || depopScenarioName) && (
        <div
          ref={depopRef}
          id="virtualDepopPopover"
          role="dialog"
          aria-label="Virtually removed components (what-if)"
          className="pointer-events-auto absolute bottom-full left-1/2 mb-2 w-72 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl border border-rose-800/70 bg-slate-900/95 p-3 text-left text-xs text-slate-200 shadow-2xl backdrop-blur"
        >
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
              What-If: {depopItems.length} removed
            </span>
            <button type="button" aria-label="Close what-if popover"
              className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              onClick={() => closeDepop()}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 text-[11px] text-slate-400">
            Bodies hidden; pads/copper intact. Clear does not restore these.
          </p>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {depopItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1">
                  <span className="font-mono font-semibold line-through decoration-rose-400">{item.refDes}</span>
                  {item.inRework && (
                    <span
                      data-testid="depop-in-rework-badge"
                      className="rounded-full border border-amber-600/60 bg-amber-950/60 px-1 py-px text-[11px] font-medium text-amber-200 no-underline"
                      title="An active remove-component mod in Rework covers this part"
                    >
                      also in Rework
                    </span>
                  )}
                </span>
                <span className="flex gap-1">
                  <button type="button" className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    onClick={() => onDepopFocus?.(item.id)}>Focus</button>
                  {item.manual !== false && onDepopPromoteToRework && (
                    <button type="button" data-testid="depop-promote-rework-btn"
                      className="min-h-[28px] rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[11px] text-amber-200 hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      title={`Promote ${item.refDes} to a Rework DNP (Do Not Populate / remove-component) mod; manual removal is kept`}
                      onClick={() => onDepopPromoteToRework(item.id)}>Rework DNP</button>
                  )}
                  {item.manual !== false ? (
                    <button type="button" className="min-h-[28px] rounded border border-emerald-700/60 bg-emerald-950/50 px-1.5 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                      onClick={() => onDepopRestore?.(item.id)}>Restore</button>
                  ) : (
                    <span className="px-1 py-0.5 text-[11px] text-slate-400"
                      title="Removed by Rework DNP (Do Not Populate) sync — turn sync off in the Rework panel to restore">
                      via Rework sync
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-1 border-t border-slate-800 pt-2">
            <button type="button" disabled={!depopCanUndo}
              className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              onClick={() => onDepopUndo?.()}>Undo</button>
            <button type="button"
              className="min-h-[28px] rounded border border-emerald-700/60 bg-emerald-950/50 px-2 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Restore manual removals (Rework DNP sync removals stay until sync is turned off)"
              onClick={() => onDepopRestoreAll?.()}>
              Restore all
            </button>
          </div>
          <div className="mt-2">
            <WhatIfScenarioControls
              activeName={depopScenarioName}
              activeNote={depopScenarioNote}
              onSave={onDepopSaveScenario}
              onLoadFile={onDepopLoadScenarioFile}
              onRequestLoad={onDepopRequestLoadScenario}
            />
          </div>
        </div>
      )}
      {helpOpen && (
        <div
          ref={helpRef}
          id="viewportHelpPopover"
          role="dialog"
          aria-label="Viewport controls and keyboard shortcuts"
          className="pointer-events-auto absolute bottom-full right-0 mb-2 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-left text-xs text-slate-200 shadow-2xl backdrop-blur"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
              Controls &amp; Shortcuts
            </span>
            <button
              type="button"
              onClick={() => closeHelp()}
              className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              aria-label="Close controls help"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Mouse
              </div>
              <div className="space-y-1">
                {MOUSE_CONTROLS.map(([input, desc]) => (
                  <div key={input} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-medium text-slate-200">{input}</span>
                    <span className="text-slate-400">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-slate-800 pt-2">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Keyboard
              </div>
              <div className="space-y-1">
                {DOCK_SHORTCUT_ROWS.map(([key, desc]) => (
                  <div key={key} className="flex items-center justify-between gap-2 text-[11px]">
                    <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                      {key}
                    </kbd>
                    <span className="text-slate-400">{desc}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="border-t border-slate-800 pt-2">
              <button
                type="button"
                data-testid="dock-open-tutorials-btn"
                onClick={() => {
                  closeHelp(false);
                  useViewerStore.getState().setTutorialsOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-950/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" />
                  Open Interactive Tutorials &amp; Examples
                </span>
                <kbd className="rounded border border-cyan-500/40 bg-slate-900/70 px-1 font-mono text-[11px]">?</kbd>
              </button>
            </div>
          </div>
        </div>
      )}

      {mobileMenu && (
        <Menu
          open
          onClose={(returnFocus) => closeMobileMenu(returnFocus)}
          anchorRef={mobileMenuAnchorRef}
          ariaLabel={`Viewport ${mobileMenu} menu`}
          testId={`dock-mobile-${mobileMenu}-menu`}
          className={`pointer-events-auto absolute bottom-full z-30 mb-2 w-52 max-w-[calc(100vw-1rem)] text-left backdrop-blur sm:hidden ${
            mobileMenu === 'view' ? 'left-0' : mobileMenu === 'display' ? 'left-1/2 -translate-x-1/2' : 'right-0'
          }`}
        >
          {mobileMenu === 'view' && (
            <>
              <button type="button" role="menuitem" className={menuItemBtn} onClick={() => runMobileAction(() => onSetView('top'))}>Top view</button>
              <button type="button" role="menuitem" className={menuItemBtn} onClick={() => runMobileAction(() => onSetView('bottom'))}>Bottom view</button>
              <button type="button" role="menuitem" className={menuItemBtn} onClick={() => runMobileAction(() => onSetView('iso'))}>Isometric view</button>
              <button type="button" role="menuitem" className={menuItemBtn} onClick={() => runMobileAction(onResetView)}>
                <Maximize2 className="h-3.5 w-3.5" /> Fit / focus
              </button>
            </>
          )}
          {mobileMenu === 'display' && (
            <>
              <button type="button" role="menuitemcheckbox" aria-checked={xray} className={menuItemBtn} onClick={() => runMobileAction(onToggleXray)}>
                <Eye className="h-3.5 w-3.5" /> X-Ray {xray ? '· on' : ''}
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={bareBoard} className={menuItemBtn} onClick={() => runMobileAction(onToggleBareBoard)}>
                <EyeOff className="h-3.5 w-3.5" /> Bare Board {bareBoard ? '· on' : ''}
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={appearanceOpen} className={menuItemBtn} onClick={() => runMobileAction(onToggleAppearance)}>
                <Palette className="h-3.5 w-3.5" /> Finish
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={sectionOpen} className={menuItemBtn} onClick={() => runMobileAction(onToggleSection)}>
                <Scissors className="h-3.5 w-3.5" /> Section
              </button>
            </>
          )}
          {mobileMenu === 'tools' && (
            <>
              <button type="button" role="menuitemcheckbox" aria-checked={measureMode} className={menuItemBtn} onClick={() => runMobileAction(onToggleMeasureMode)}>
                <Compass className="h-3.5 w-3.5" /> Measure {measureMode ? '· on' : ''}
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={pinMode} className={menuItemBtn} onClick={() => runMobileAction(onTogglePinMode)}>
                <MapPin className="h-3.5 w-3.5" /> Pin Note {pinMode ? '· on' : ''}
              </button>
              <button type="button" role="menuitem" className={menuItemBtn} onClick={() => { setMobileMenu(null); toggleHelp(); }}>
                <HelpCircle className="h-3.5 w-3.5" /> Controls &amp; Shortcuts
              </button>
            </>
          )}
        </Menu>
      )}
    </div>
    </div>
  );
}
