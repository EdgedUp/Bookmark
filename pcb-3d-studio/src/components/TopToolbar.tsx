import { useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  Download,
  Film,
  FolderOpen,
  Info,
  Moon,
  MoreHorizontal,
  Search,
  Share2,
  SlidersHorizontal,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import { BUNDLED_SAMPLES, type BundledSample } from '../core/samples';
import type { ExportKind } from '../plugins/search/commandParser';
import { formatCompactCount } from '../core/conversionDiagnostics';
import type { PcbThemeMode } from '../utils/themeSync';
import { redactionPillLabel } from '../utils/toolNavigation';

export interface TopToolbarProps {
  boardName: string;
  sampleId: string | null;
  loading: boolean;
  hasBoard: boolean;
  themeMode: PcbThemeMode;
  featuresOpen?: boolean;
  onPickFile: (file: File) => void;
  onSelectSample: (sample: BundledSample) => void;
  onExport: (kind: ExportKind) => void;
  onExportStandalone?: () => void;
  onShareView: () => void;
  onOpenCommandPalette: () => void;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  onOpenBoardSummary?: () => void;
  onStartCinematicTour?: () => void;
  onToggleFeatures?: () => void;
  warningUniqueCount: number;
  warningTotalOccurrences: number;
  exceptionCount: number;
  onOpenWarnings: () => void;
  redactionEnabled?: boolean;
  redactionClassification?: string;
  onSetRedactionPolicy?: (enabled: boolean, classification?: string) => void;
  /** Non-null when a refdes/net/route is selected; '' hides the target
   *  name (redaction) while keeping the button. */
  crossProbeLabel?: string | null;
  onOpenCrossProbe?: () => void;
  /** Load a What-If scenario via App's shared file input;
   *  reachable on a fresh board with zero removals. */
  onLoadWhatIfScenario?: () => void;
}

const EXPORT_ITEMS: Array<{ kind: ExportKind; label: string; group: string }> = [
  { kind: 'png-transparent', label: 'Screenshot PNG (Transparent 2×)', group: 'Visual' },
  { kind: 'png', label: 'Screenshot PNG (Opaque 2×)', group: 'Visual' },
  { kind: 'png-pair', label: 'Screenshot Pair (Bare + Populated 2×)', group: 'Visual' },
  { kind: 'glb', label: '3D Model (.glb)', group: 'Visual' },
  { kind: 'bom-csv', label: 'BOM Table (.csv)', group: 'Data' },
  { kind: 'bom-xls', label: 'BOM Excel (.xls)', group: 'Data' },
  { kind: 'netlist-json', label: 'Netlist (.json)', group: 'Data' },
  { kind: 'netlist-csv', label: 'Netlist (.csv)', group: 'Data' },
  { kind: 'coords-csv', label: 'ECAD Centroids / PnP (.csv)', group: 'Data' },
];

export function TopToolbar({
  boardName,
  sampleId,
  loading,
  hasBoard,
  themeMode,
  featuresOpen = false,
  onPickFile,
  onSelectSample,
  onExport,
  onExportStandalone,
  onShareView,
  onOpenCommandPalette,
  onToggleTheme,
  onOpenAbout,
  onOpenBoardSummary,
  onStartCinematicTour,
  onToggleFeatures,
  warningUniqueCount,
  warningTotalOccurrences,
  exceptionCount,
  onOpenWarnings,
  redactionEnabled = false,
  redactionClassification = 'Internal',
  onSetRedactionPolicy,
  crossProbeLabel = null,
  onOpenCrossProbe,
  onLoadWhatIfScenario,
}: TopToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);

  useEffect(() => {
    if (!exportOpen && !overflowOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportOpen && exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (overflowOpen && overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setExportOpen(false);
        setOverflowOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [exportOpen, overflowOpen]);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/95 px-3 text-xs text-slate-200">
      {/* Left Zone: Navigation, File & Active Board */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-800 pr-2">
          <a
            href="../DLA%20MilSpec%20Finder.html"
            className="rounded px-1.5 py-1 text-[11px] font-medium text-cyan-400 hover:bg-slate-800 transition-colors"
            title="Back to DLA Mil-Spec Finder"
          >
            ← Finder
          </a>
          <a
            href="../ecad-cross-probe/index.html"
            className="hidden sm:inline-block rounded px-1.5 py-1 text-[11px] font-medium text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors"
            title="Open ECAD Cross-Probe Studio"
          >
            ECAD
          </a>
          {crossProbeLabel !== null && onOpenCrossProbe && (
            <button
              id="pcbOpenInEcadCrossProbeBtn"
              type="button"
              onClick={onOpenCrossProbe}
              className="hidden sm:inline-block rounded px-1.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-slate-800 transition-colors"
              title={crossProbeLabel
                ? `Open in ECAD Cross-Probe: ${crossProbeLabel}`
                : 'Open in ECAD Cross-Probe'}
            >
              Open in ECAD Cross-Probe
            </button>
          )}
          <div className="flex items-center gap-1.5 pl-1 font-semibold tracking-tight text-slate-100">
            <Box className="h-4 w-4 text-cyan-400" />
            <span>PCB 3D</span>
          </div>
        </div>

        <input
          ref={fileInputRef}
          id="pcbFileInput"
          type="file"
          accept=".xml,.cvg,.glb"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPickFile(file);
            e.target.value = '';
          }}
        />

        <button
          id="openPcbFileBtn"
          type="button"
          disabled={loading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-cyan-600 px-2.5 py-1 font-medium text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
          title="Open local IPC-2581 (.xml, .cvg) or .glb file (100% client-side)"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>Open</span>
        </button>

        <select
          id="sampleBoardSelect"
          aria-label="Load sample IPC-2581 board"
          disabled={loading}
          value={sampleId ?? ''}
          onChange={(e) => {
            const hit = BUNDLED_SAMPLES.find((s) => s.id === e.target.value);
            if (hit) onSelectSample(hit);
          }}
          className="max-w-[155px] shrink-0 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
        >
          <option value="" disabled>
            Sample boards…
          </option>
          {BUNDLED_SAMPLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.format})
            </option>
          ))}
        </select>

        {boardName && (
          <button
            type="button"
            onClick={onOpenBoardSummary}
            className="hidden xl:inline-flex max-w-[180px] items-center truncate rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1 font-mono text-[11px] text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors"
            title={`${boardName} — click to open Board Summary`}
          >
            <span className="truncate">{boardName}</span>
          </button>
        )}

        {(warningUniqueCount > 0 || exceptionCount > 0) && (
          <button
            id="warningsMenuBtn"
            type="button"
            onClick={onOpenWarnings}
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 transition-colors ${
              exceptionCount > 0
                ? 'border-rose-500/60 bg-rose-950/60 text-rose-200 hover:bg-rose-950'
                : 'border-amber-500/50 bg-amber-950/50 text-amber-200 hover:bg-amber-950/80'
            }`}
            title="Open Warning Debugger with XML source lines and debug exports"
            aria-label={`Open Warning Debugger: ${warningUniqueCount} unique warnings, ${warningTotalOccurrences} total occurrences${exceptionCount ? `, ${exceptionCount} exception` : ''}`}
          >
            <TriangleAlert className="h-3.5 w-3.5" />
            <span className="font-mono text-[11px]">
              {exceptionCount > 0
                ? `! ${exceptionCount}${warningUniqueCount ? ` · ${formatCompactCount(warningUniqueCount)} / ${formatCompactCount(warningTotalOccurrences)}` : ''}`
                : `${formatCompactCount(warningUniqueCount)} / ${formatCompactCount(warningTotalOccurrences)}`}
            </span>
          </button>
        )}
      </div>

      {/* Center Zone: Unified Search Trigger */}
      <div className="flex min-w-[140px] max-w-md flex-1 justify-center">
        <button
          id="openCommandPaletteBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onOpenCommandPalette}
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-left text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200 disabled:opacity-45 transition-colors"
          title="Search parts, nets, pins, layers, tools, or > commands (Ctrl+K)"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate">
              {hasBoard ? 'Search parts, nets, pins, or tools…' : 'Load a board to search…'}
            </span>
          </span>
          <kbd className="hidden md:inline shrink-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right Zone: Share, Export, Theme & More */}
      <div className="flex shrink-0 items-center gap-1.5">
        {redactionPillLabel(redactionEnabled, redactionClassification) && (
          <button
            id="redactionPillBtn"
            type="button"
            data-testid="redaction-pill"
            onClick={() => {
              setOverflowOpen(false);
              setExportOpen(true);
              // Focus the stable-id redaction toggle once rendered.
              window.setTimeout(() => {
                document.getElementById('globalRedactionToggle')?.focus();
              }, 0);
            }}
            className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-amber-600 bg-amber-950/90 px-2 py-0.5 text-[10px] font-bold tracking-wide text-amber-100 hover:bg-amber-900/90 transition-colors"
            title="Redaction / classification marking is active — click to open Export redaction settings"
            aria-label={`Redaction marking: ${redactionPillLabel(redactionEnabled, redactionClassification)}. Open export redaction settings`}
          >
            {redactionPillLabel(redactionEnabled, redactionClassification)}
          </button>
        )}
        <button
          id="shareViewBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onShareView}
          className="hidden sm:inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40 transition-colors"
          title="Copy shareable link with camera pose, nets, layers & finish"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Share</span>
        </button>

        {/* Export dropdown */}
        <div ref={exportRef} className="relative">
          <button
            id="exportMenuBtn"
            type="button"
            disabled={!hasBoard}
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            onClick={() => {
              setOverflowOpen(false);
              setExportOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40 transition-colors"
            title="Export PNG screenshots, GLB, Offline Bundle, BOM, Netlist, and ECAD coordinates"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {exportOpen && (
            <div
              id="exportMenuDropdown"
              role="menu"
              className="absolute right-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-xs shadow-2xl"
            >
              {onSetRedactionPolicy && (
                <div className="mx-2 mb-1.5 rounded-lg border border-slate-700/80 bg-slate-800/60 px-2.5 py-2">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium text-slate-200">
                    <span>Global Redaction</span>
                    <input
                      id="globalRedactionToggle"
                      type="checkbox"
                      checked={redactionEnabled}
                      onChange={(e) => onSetRedactionPolicy(e.target.checked, redactionClassification)}
                      className="h-3.5 w-3.5 accent-amber-400"
                    />
                  </label>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400">Marking</span>
                    <select
                      id="globalRedactionClassification"
                      aria-label="Global export classification"
                      value={redactionClassification}
                      onChange={(e) => onSetRedactionPolicy(redactionEnabled, e.target.value)}
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
                    >
                      <option value="Internal">Internal</option>
                      <option value="CUI">CUI</option>
                      <option value="RESTRICTED">RESTRICTED</option>
                      <option value="ITAR">ITAR</option>
                    </select>
                  </div>
                </div>
              )}
              {EXPORT_ITEMS.map((item, i) => {
                const showHeader = i === 0 || EXPORT_ITEMS[i - 1].group !== item.group;
                const isLastVisual = item.group === 'Visual' && EXPORT_ITEMS[i + 1]?.group !== 'Visual';
                return (
                  <div key={item.kind}>
                    {showHeader && (
                      <div className="px-3 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {item.group}
                      </div>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-export-kind={item.kind}
                      onClick={() => {
                        setExportOpen(false);
                        onExport(item.kind);
                      }}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 hover:text-cyan-200"
                    >
                      <span>{item.label}</span>
                    </button>
                    {isLastVisual && onExportStandalone && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setExportOpen(false);
                          onExportStandalone();
                        }}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 hover:text-cyan-200"
                      >
                        <span>Offline Bundle (GLB + Edits)</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <button
          id="pcbThemeToggleBtn"
          type="button"
          onClick={onToggleTheme}
          className="inline-flex rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 transition-colors"
          title={`Switch to ${themeMode === 'dark' ? 'light' : 'dark'} theme`}
          aria-label="Toggle color theme"
        >
          {themeMode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        {/* More actions menu (all viewports) */}
        <div ref={overflowRef} className="relative">
          <button
            id="toolbarOverflowBtn"
            type="button"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            aria-label="More actions"
            onClick={() => {
              setExportOpen(false);
              setOverflowOpen((v) => !v);
            }}
            className="inline-flex rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 transition-colors"
            title="Tour, quick utilities & about"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {overflowOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-40 mt-1.5 w-56 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-xs shadow-2xl"
            >
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard}
                onClick={() => {
                  setOverflowOpen(false);
                  onShareView();
                }}
                className="flex sm:hidden w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Share2 className="h-3.5 w-3.5 text-slate-400" />
                <span>Copy Share Link</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard || !onStartCinematicTour}
                onClick={() => {
                  setOverflowOpen(false);
                  onStartCinematicTour?.();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Film className="h-3.5 w-3.5 text-slate-400" />
                <span>Cinematic Board Tour</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard || !onToggleFeatures}
                onClick={() => {
                  setOverflowOpen(false);
                  onToggleFeatures?.();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
                <span>{featuresOpen ? 'Hide Quick Utilities' : 'Quick Utilities (Scratchpad)'}</span>
              </button>
              {onLoadWhatIfScenario && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="toolbar-load-whatif-scenario"
                  disabled={!hasBoard}
                  onClick={() => {
                    setOverflowOpen(false);
                    onLoadWhatIfScenario();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                  title="Load a What-If scenario JSON (works with zero removals)"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                  <span>Load What-If Scenario…</span>
                </button>
              )}
              <div className="my-1 border-t border-slate-800" />
              <button
                id="pcbAboutBtn"
                type="button"
                role="menuitem"
                onClick={() => {
                  setOverflowOpen(false);
                  onOpenAbout();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
              >
                <Info className="h-3.5 w-3.5 text-slate-400" />
                <span>About &amp; Open-Source Licenses</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
