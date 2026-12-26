import { useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  Compass,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Info,
  Maximize2,
  Moon,
  MoreVertical,
  Palette,
  Scissors,
  Search,
  Share2,
  Sun,
  TriangleAlert,
  X,
} from 'lucide-react';
import { BUNDLED_SAMPLES, type BundledSample } from '../core/samples';
import type { ExportKind } from '../plugins/search/commandParser';
import { formatCompactCount } from '../core/conversionDiagnostics';
import type { PcbThemeMode } from '../utils/themeSync';

export interface TopToolbarProps {
  boardName: string;
  sampleId: string | null;
  loading: boolean;
  xray: boolean;
  bareBoard?: boolean;
  hasBoard: boolean;
  themeMode: PcbThemeMode;
  measureMode: boolean;
  pinMode: boolean;
  appearanceOpen: boolean;
  sectionOpen: boolean;
  onPickFile: (file: File) => void;
  onSelectSample: (sample: BundledSample) => void;
  onSetView: (view: 'top' | 'bottom' | 'iso') => void;
  onFrame: () => void;
  onToggleXray: () => void;
  onToggleBareBoard?: () => void;
  onExport: (kind: ExportKind) => void;
  onShareView: () => void;
  onToggleAppearance: () => void;
  onToggleSection: () => void;
  onOpenCommandPalette: () => void;
  onToggleMeasureMode: () => void;
  onTogglePinMode: () => void;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
  warningUniqueCount: number;
  warningTotalOccurrences: number;
  exceptionCount: number;
  onOpenWarnings: () => void;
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
  xray,
  bareBoard = false,
  hasBoard,
  themeMode,
  measureMode,
  pinMode,
  appearanceOpen,
  sectionOpen,
  onPickFile,
  onSelectSample,
  onSetView,
  onFrame,
  onToggleXray,
  onToggleBareBoard,
  onExport,
  onShareView,
  onToggleAppearance,
  onToggleSection,
  onOpenCommandPalette,
  onToggleMeasureMode,
  onTogglePinMode,
  onToggleTheme,
  onOpenAbout,
  onToggleSidebar,
  sidebarOpen,
  warningUniqueCount,
  warningTotalOccurrences,
  exceptionCount,
  onOpenWarnings,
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
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [exportOpen, overflowOpen]);

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-900/95 px-3 text-xs text-slate-200">
      <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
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
        <div className="flex items-center gap-1.5 font-semibold tracking-tight text-slate-100">
          <Box className="h-4 w-4 text-cyan-400" />
          <span className="hidden md:inline">3D IPC-2581 PCB Viewer</span>
          <span className="md:hidden">PCB 3D</span>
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
        className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-2.5 py-1 font-medium text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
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
        className="max-w-[165px] rounded border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
      >
        <option value="" disabled>
          Sample boards...
        </option>
        {BUNDLED_SAMPLES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.format})
          </option>
        ))}
      </select>

      <div className="hidden lg:flex items-center gap-1 border-l border-slate-800 pl-2">
        <button
          id="viewTopBtn"
          type="button"
          disabled={!hasBoard}
          onClick={() => onSetView('top')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"
          title="Top view (T)"
        >
          Top
        </button>
        <button
          id="viewBottomBtn"
          type="button"
          disabled={!hasBoard}
          onClick={() => onSetView('bottom')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"
          title="Bottom view (B)"
        >
          Bot
        </button>
        <button
          id="viewIsoBtn"
          type="button"
          disabled={!hasBoard}
          onClick={() => onSetView('iso')}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"
          title="Isometric view (I)"
        >
          Iso
        </button>
        <button
          id="viewFitBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onFrame}
          className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700 disabled:opacity-40"
          title="Fit visible board to view"
          aria-label="Fit board"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
        <button
          id="xrayToggleBtn"
          type="button"
          disabled={!hasBoard}
          aria-pressed={xray}
          onClick={onToggleXray}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
            xray
              ? 'border-cyan-500 bg-cyan-950/60 text-cyan-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
          title="Toggle X-Ray translucency mode (X)"
        >
          <Eye className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">X-Ray</span>
        </button>
        {onToggleBareBoard && (
          <button
            id="bareBoardToggleBtn"
            type="button"
            disabled={!hasBoard}
            aria-pressed={bareBoard}
            onClick={onToggleBareBoard}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
              bareBoard
                ? 'border-amber-500 bg-amber-950/60 text-amber-200'
                : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
            }`}
            title="Hide all components to inspect the bare PCB (Shift+B)"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Bare</span>
          </button>
        )}
        <button
          id="finishPanelBtn"
          type="button"
          disabled={!hasBoard}
          aria-pressed={appearanceOpen}
          onClick={onToggleAppearance}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
            appearanceOpen
              ? 'border-cyan-500 bg-cyan-950/60 text-cyan-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
          title="Solder mask, ENIG/HASL pad finish, fiberglass weave & layer explode"
        >
          <Palette className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Finish</span>
        </button>
        <button
          id="sectionPanelBtn"
          type="button"
          disabled={!hasBoard}
          aria-pressed={sectionOpen}
          onClick={onToggleSection}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
            sectionOpen
              ? 'border-cyan-500 bg-cyan-950/60 text-cyan-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
          title="Layer explode & cross-section clipping plane"
        >
          <Scissors className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Section</span>
        </button>
        <button
          id="toolbarMeasureBtn"
          type="button"
          disabled={!hasBoard}
          aria-pressed={measureMode}
          onClick={onToggleMeasureMode}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
            measureMode
              ? 'border-amber-500 bg-amber-950/50 text-amber-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
          title="Toggle point-to-point measurement mode (M)"
        >
          <Compass className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Measure</span>
        </button>
        <button
          id="toolbarPinBtn"
          type="button"
          disabled={!hasBoard}
          aria-pressed={pinMode}
          onClick={onTogglePinMode}
          className={`rounded border px-2 py-1 transition-colors disabled:opacity-40 ${
            pinMode
              ? 'border-emerald-500 bg-emerald-950/50 text-emerald-300'
              : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
          title="Click-to-pin review note on any component/pin/net"
        >
          Pin
        </button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {boardName && (
          <span
            className="hidden 2xl:inline max-w-[150px] truncate rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300"
            title={boardName}
          >
            {boardName}
          </span>
        )}
        {(warningUniqueCount > 0 || exceptionCount > 0) && (
          <button
            id="warningsMenuBtn"
            type="button"
            onClick={onOpenWarnings}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 transition-colors ${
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
        <button
          id="openCommandPaletteBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
          title="Unified Jump & > Super-Commands (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden md:inline font-mono text-[10px] text-slate-400">Ctrl+K</span>
        </button>
        <button
          id="shareViewBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onShareView}
          className="hidden sm:inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"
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
            onClick={() => setExportOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40"
            title="Export PNG screenshots, GLB, BOM, Netlist, and ECAD coordinates"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {exportOpen && (
            <div
              id="exportMenuDropdown"
              role="menu"
              className="absolute right-0 top-full z-40 mt-1 w-60 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 py-1 text-xs shadow-2xl"
            >
              {EXPORT_ITEMS.map((item, i) => {
                const showHeader = i === 0 || EXPORT_ITEMS[i - 1].group !== item.group;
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
          className="hidden sm:inline-flex rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
          title={`Switch to ${themeMode === 'dark' ? 'light' : 'dark'} theme`}
          aria-label="Toggle color theme"
        >
          {themeMode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
        <button
          id="pcbAboutBtn"
          type="button"
          onClick={onOpenAbout}
          className="hidden sm:inline-flex rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
          title="About & open-source licenses"
          aria-label="About and licenses"
        >
          <Info className="h-3.5 w-3.5" />
        </button>

        {/* Narrow-viewport overflow menu */}
        <div ref={overflowRef} className="relative sm:hidden">
          <button
            id="toolbarOverflowBtn"
            type="button"
            aria-haspopup="menu"
            aria-expanded={overflowOpen}
            aria-label="More toolbar actions"
            onClick={() => setOverflowOpen((v) => !v)}
            className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
          {overflowOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 py-1 text-xs shadow-2xl"
            >
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard}
                onClick={() => { setOverflowOpen(false); onShareView(); }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Copy Share Link</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setOverflowOpen(false); onToggleTheme(); }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
              >
                {themeMode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{themeMode === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setOverflowOpen(false); onOpenAbout(); }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800"
              >
                <Info className="h-3.5 w-3.5" />
                <span>About &amp; Licenses</span>
              </button>
            </div>
          )}
        </div>

        <button
          id="toggleSidebarBtn"
          type="button"
          onClick={onToggleSidebar}
          className="rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700"
          title={sidebarOpen ? 'Collapse inspector panel' : 'Expand inspector panel'}
        >
          {sidebarOpen ? <X className="h-3.5 w-3.5" /> : 'Panel'}
        </button>
      </div>
    </header>
  );
}
