import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Box,
  Copy,
  ChevronDown,
  Download,
  Film,
  FolderOpen,
  Info,
  LayoutGrid,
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
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useViewerStore } from '../state/viewerStore';
import {
  filterToastHistory,
  unreadToastHistoryCount,
  type ToastHistoryEntry,
  type ToastHistoryFilter,
} from '../utils/toastQueue';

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
  /** Save reusable Board Snapshot (.zip) — same action as Explore > 3D Models. */
  onSaveSnapshot?: () => void;
  /** Non-null when current board was opened from a snapshot bundle. */
  snapshotSource?: { fileName: string; includesRawXml: boolean } | null;
  onShareView: () => void;
  onOpenCommandPalette: () => void;
  onOpenAllTools?: () => void;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  onOpenBoardSummary?: () => void;
  onStartCinematicTour?: () => void;
  onToggleFeatures?: () => void;
  warningUniqueCount: number;
  warningTotalOccurrences: number;
  exceptionCount: number;
  onOpenWarnings: () => void;
  importQualityChip?: { label: string; confidence: 'High' | 'Medium' | 'Low' | 'Unknown' } | null;
  onOpenImportReport?: () => void;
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
  /** Session notification history (warn/error/actionable only). */
  toastHistory?: readonly ToastHistoryEntry[];
  onToastHistoryOpen?: () => void;
  onClearToastHistory?: () => void;
  onCopyToastHistory?: (msg: string) => void;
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
  onSaveSnapshot,
  snapshotSource,
  onShareView,
  onOpenCommandPalette,
  onOpenAllTools,
  onToggleTheme,
  onOpenAbout,
  onOpenBoardSummary,
  onStartCinematicTour,
  onToggleFeatures,
  warningUniqueCount,
  warningTotalOccurrences,
  exceptionCount,
  onOpenWarnings,
  importQualityChip = null,
  onOpenImportReport,
  redactionEnabled = false,
  redactionClassification = 'Internal',
  onSetRedactionPolicy,
  crossProbeLabel = null,
  onOpenCrossProbe,
  onLoadWhatIfScenario,
  toastHistory = [],
  onToastHistoryOpen,
  onClearToastHistory,
  onCopyToastHistory,
}: TopToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const overflowRef = useRef<HTMLDivElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<ToastHistoryFilter>('all');
  const historyRef = useRef<HTMLDivElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);
  const unreadHistory = unreadToastHistoryCount(toastHistory);
  const visibleHistory = filterToastHistory(toastHistory, historyFilter);
  useFocusTrap(historyRef, historyOpen);
  // Entries arriving while the popover is open are already visible,
  // so they must not stay unread behind the open panel.
  useEffect(() => {
    if (historyOpen && unreadHistory > 0) onToastHistoryOpen?.();
  }, [historyOpen, unreadHistory, onToastHistoryOpen]);
  const closeHistory = (returnFocus = true) => {
    setHistoryOpen(false);
    if (returnFocus) historyBtnRef.current?.focus();
  };

  useEffect(() => {
    if (!exportOpen && !overflowOpen && !historyOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportOpen && exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (overflowOpen && overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
      if (
        historyOpen && historyRef.current
        && !historyRef.current.contains(e.target as Node)
        && (!historyBtnRef.current || !historyBtnRef.current.contains(e.target as Node))
      ) {
        setHistoryOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setExportOpen(false);
        setOverflowOpen(false);
        if (historyOpen) closeHistory();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [exportOpen, overflowOpen, historyOpen]);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-2 text-[12px] text-slate-200 sm:gap-3 sm:px-3">
      {/* Left Zone: Navigation, File & Active Board */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-800 pr-2">
          <a
            href="../DLA%20MilSpec%20Finder.html"
            className="inline-flex min-h-[28px] items-center rounded px-1.5 py-1 text-[11px] font-medium text-cyan-400 hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            title="Back to DLA Mil-Spec Finder — parts search, PIN decoder & BOM tools"
          >
            ← Finder
          </a>
          {crossProbeLabel !== null && onOpenCrossProbe ? (
            <button
              id="pcbOpenInEcadCrossProbeBtn"
              type="button"
              onClick={onOpenCrossProbe}
              className="hidden min-h-[28px] max-w-[180px] items-center truncate rounded border border-cyan-500/70 bg-cyan-950/60 px-1.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:inline-flex"
              aria-label={crossProbeLabel
                ? `Open in ECAD Cross-Probe: ${crossProbeLabel}`
                : 'Open in ECAD Cross-Probe'}
              title={crossProbeLabel
                ? `Cross-probe ${crossProbeLabel} in ECAD Studio — same board, schematic side`
                : 'Cross-probe the current selection in ECAD Studio — same board, schematic side'}
            >
              <span className="truncate">
                {crossProbeLabel ? `ECAD · ${crossProbeLabel}` : 'ECAD ↗'}
              </span>
            </button>
          ) : (
            <a
              href="../ecad-cross-probe/index.html"
              className="hidden min-h-[28px] items-center rounded px-1.5 py-1 text-[11px] font-medium text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:inline-flex"
              title="Open ECAD Cross-Probe Studio (schematic side; select a part or net here to cross-probe it directly)"
              aria-label="Open ECAD Cross-Probe Studio"
            >
              ECAD ↗
            </a>
          )}
          <div className="hidden items-center gap-1.5 pl-1 font-semibold tracking-tight text-slate-100 md:flex">
            <Box className="h-4 w-4 text-cyan-400" />
            <span>PCB 3D</span>
          </div>
        </div>

        <input
          ref={fileInputRef}
          id="pcbFileInput"
          type="file"
          accept=".xml,.cvg,.glb,.zip"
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
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1.5 rounded-md bg-cyan-600 px-2.5 py-1 font-medium text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          title="Open local IPC-2581 (.xml, .cvg), .glb, or Board Snapshot (.zip) file (100% client-side)"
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
          className="hidden min-h-[28px] max-w-[155px] shrink-0 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[12px] text-slate-100 focus:border-cyan-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-50 sm:block"
        >
          <option value="" disabled>
            Sample boards…
          </option>
          {BUNDLED_SAMPLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.format}{s.sizeLabel ? `, ${s.sizeLabel}` : ''})
            </option>
          ))}
        </select>

        {boardName && (
          <button
            type="button"
            onClick={onOpenBoardSummary}
            className="hidden min-h-[28px] max-w-[110px] items-center truncate rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1 font-mono text-[11px] text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 md:inline-flex lg:max-w-[180px]"
            title={`${boardName} — click to open Board Summary`}
          >
            <span className="truncate">{boardName}</span>
          </button>
        )}

        {snapshotSource && (
          <span
            data-testid="snapshot-source-indicator"
            className="pcb-badge-special hidden max-w-[190px] shrink-0 items-center truncate rounded-md px-2 py-1 text-[11px] font-medium md:inline-flex"
            title={redactionEnabled
              ? `Opened from snapshot bundle (file name hidden while redaction is active)${snapshotSource.includesRawXml ? ' (includes source.xml)' : ' (no source.xml — parsed data only)'}`
              : `Opened from snapshot bundle ${snapshotSource.fileName}${snapshotSource.includesRawXml ? ' (includes source.xml)' : ' (no source.xml — parsed data only)'}`}
          >
            Snapshot{snapshotSource.includesRawXml ? '' : ' · no source.xml'}
          </span>
        )}

        {(warningUniqueCount > 0 || exceptionCount > 0) && (
          <button
            id="warningsMenuBtn"
            type="button"
            onClick={onOpenWarnings}
            className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border px-2 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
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
        {hasBoard && importQualityChip && onOpenImportReport && (
          <button
            id="importQualityChip"
            data-testid="import-quality-chip"
            data-confidence={importQualityChip.confidence}
            type="button"
            onClick={onOpenImportReport}
            className={`hidden min-h-[28px] max-w-[210px] shrink-0 items-center truncate rounded-md border px-2 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 lg:inline-flex ${
              importQualityChip.confidence === 'High'
                ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-950/70'
                : importQualityChip.confidence === 'Medium'
                  ? 'border-amber-500/40 bg-amber-950/40 text-amber-200 hover:bg-amber-950/70'
                  : 'border-rose-500/50 bg-rose-950/50 text-rose-200 hover:bg-rose-950/80'
            }`}
            title={`${importQualityChip.label} (${importQualityChip.confidence} confidence) — click to open Import Quality Report`}
          >
            <span className="truncate">{importQualityChip.label}</span>
          </button>
        )}
      </div>

      {onOpenAllTools && (
        <button
          id="openAllToolsBtn"
          type="button"
          data-testid="top-all-tools-btn"
          disabled={!hasBoard}
          onClick={onOpenAllTools}
          className="inline-flex min-h-[28px] shrink-0 items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          title="Browse every tool and audit, grouped by workflow"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">All Tools</span>
        </button>
      )}

      {/* Center Zone: Unified Search Trigger */}
      <div className="flex min-w-0 max-w-md flex-1 justify-center">
        <button
          id="openCommandPaletteBtn"
          type="button"
          disabled={!hasBoard}
          onClick={onOpenCommandPalette}
          className="flex min-h-[28px] w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5 text-left text-[12px] text-slate-400 hover:border-slate-600 hover:text-slate-200 disabled:opacity-45 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:px-3"
          title="Search parts, nets, pins, layers, tools, or > commands (Ctrl+K)"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate">
              <span className="sm:hidden">{hasBoard ? 'Search…' : 'Load board…'}</span>
              <span className="hidden sm:inline">
                {hasBoard ? 'Search parts, nets, pins, or tools…' : 'Load a board to search…'}
              </span>
            </span>
          </span>
          <kbd className="hidden md:inline shrink-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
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
              setHistoryOpen(false);
              setExportOpen(true);
              // Focus the stable-id redaction toggle once rendered.
              window.setTimeout(() => {
                document.getElementById('globalRedactionToggle')?.focus();
              }, 0);
            }}
            className="inline-flex min-h-[28px] shrink-0 items-center whitespace-nowrap rounded-full border border-amber-600 bg-amber-950/90 px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-100 hover:bg-amber-900/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
          className="hidden min-h-[28px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:inline-flex"
          title="Copy shareable link: hash carries camera, highlighted net names, layer ids, selection & finish (identifiers omitted when redaction is on); the board file itself is never embedded"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Share</span>
        </button>


        {/* Notification history (warn/error/actionable, session-only) */}
        <div className="relative">
          <button
            ref={historyBtnRef}
            id="toastHistoryBtn"
            type="button"
            data-testid="toast-history-btn"
            aria-haspopup="dialog"
            aria-expanded={historyOpen}
            aria-label={unreadHistory > 0
              ? `Notification history, ${unreadHistory} unread warning${unreadHistory === 1 ? '' : 's'}`
              : 'Notification history'}
            title="Notification history (warnings, errors & actionable notices)"
            onClick={() => {
              setExportOpen(false);
              setOverflowOpen(false);
              setHistoryOpen((v) => {
                if (!v) onToastHistoryOpen?.();
                return !v;
              });
            }}
            className={`relative inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              historyOpen
                ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200'
                : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            {unreadHistory > 0 && (
              <span
                data-testid="toast-history-unread"
                className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-rose-600 px-1 text-center font-mono text-[11px] font-bold leading-4 text-white"
              >
                {unreadHistory > 99 ? '99+' : unreadHistory}
              </span>
            )}
          </button>
          {historyOpen && (
            <div
              ref={historyRef}
              role="dialog"
              aria-label="Notification history"
              data-testid="toast-history-popover"
              className="absolute right-0 top-full z-40 mt-1.5 w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-[12px] shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Notifications
                </span>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-pressed={historyFilter === 'all'}
                    onClick={() => setHistoryFilter('all')}
                    className={`min-h-[28px] rounded border px-1.5 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${historyFilter === 'all' ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    aria-pressed={historyFilter === 'warn-error'}
                    onClick={() => setHistoryFilter('warn-error')}
                    className={`min-h-[28px] rounded border px-1.5 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${historyFilter === 'warn-error' ? 'border-cyan-500 bg-cyan-950/60 text-cyan-200' : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                  >
                    Warn+Error
                  </button>
                  <button
                    type="button"
                    disabled={toastHistory.length === 0}
                    onClick={() => onClearToastHistory?.()}
                    className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    Clear
                  </button>
                </span>
              </div>
              {visibleHistory.length === 0 ? (
                <p className="px-1 py-2 text-[11px] text-slate-400">
                  No {historyFilter === 'all' ? '' : 'warning/error '}notifications this session.
                </p>
              ) : (
                <div className="max-h-72 space-y-1 overflow-y-auto">
                  {visibleHistory.map((entry) => (
                    <div
                      key={`${entry.id}-${entry.timestamp}`}
                      data-history-kind={entry.kind}
                      className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 ${
                        entry.kind === 'error'
                          ? 'border-rose-700/60 bg-rose-950/50'
                          : entry.kind === 'warn'
                            ? 'border-amber-700/60 bg-amber-950/50'
                            : 'border-slate-700 bg-slate-800/60'
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] leading-snug text-slate-100">{entry.msg}</span>
                        <span className="mt-0.5 block text-[11px] text-slate-400">
                          {entry.kind}{entry.actionable ? ' · actionable' : ''} · {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                      </span>
                      {onCopyToastHistory && (
                        <button
                          type="button"
                          aria-label="Copy notification message"
                          title="Copy message (redaction policy applies)"
                          onClick={() => onCopyToastHistory(entry.msg)}
                          className="inline-flex min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-700 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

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
              setHistoryOpen(false);
              setExportOpen((v) => !v);
            }}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
              className="absolute right-0 top-full z-40 mt-1.5 w-64 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-[12px] shadow-2xl"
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
                    <span className="text-[11px] text-slate-400">Marking</span>
                    <select
                      id="globalRedactionClassification"
                      aria-label="Global export classification"
                      value={redactionClassification}
                      onChange={(e) => onSetRedactionPolicy(redactionEnabled, e.target.value)}
                      className="min-h-[28px] rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
                      <div className="px-3 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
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
                      className="flex min-h-[28px] w-full items-center justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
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
                        className="flex min-h-[28px] w-full items-center justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                      >
                        <span>Offline Bundle (GLB + Edits)</span>
                      </button>
                    )}
                  </div>
                );
              })}
              {onSaveSnapshot && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="toolbar-save-snapshot-btn"
                  disabled={!hasBoard}
                  onClick={() => {
                    setExportOpen(false);
                    onSaveSnapshot();
                  }}
                  className="flex min-h-[28px] w-full items-center justify-between px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 hover:text-cyan-200 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                  title="Save parsed board + GLB + accessories as a reusable snapshot bundle (.zip)"
                >
                  <span>Save Snapshot (.zip)</span>
                </button>
              )}
            </div>
          )}
        </div>

        <button
          id="pcbTutorialsBtn"
          data-testid="toolbar-tutorials-btn"
          type="button"
          onClick={() => useViewerStore.getState().setTutorialsOpen(true)}
          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:border-cyan-500/60 hover:bg-slate-700 hover:text-cyan-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          title="Interactive Tutorials, Real-World Examples & Command Cookbook (?)"
          aria-label="Open Interactive Tutorials and Field Guide"
        >
          <BookOpen className="h-3.5 w-3.5" />
        </button>

        <button
          id="pcbThemeToggleBtn"
          type="button"
          onClick={onToggleTheme}
          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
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
              setHistoryOpen(false);
              setOverflowOpen((v) => !v);
            }}
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-md border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            title="Tour, quick utilities & about"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {overflowOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-40 mt-1.5 w-56 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-slate-700 bg-slate-900 py-1.5 text-[12px] shadow-2xl"
            >
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard}
                onClick={() => {
                  setOverflowOpen(false);
                  onShareView();
                }}
                className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 sm:hidden"
              >
                <Share2 className="h-3.5 w-3.5 text-slate-400" />
                <span>Copy Share Link</span>
              </button>
              {crossProbeLabel !== null && onOpenCrossProbe && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="toolbar-overflow-cross-probe"
                  onClick={() => {
                    setOverflowOpen(false);
                    onOpenCrossProbe();
                  }}
                  className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-cyan-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400 sm:hidden"
                  title="Cross-probe the current selection in ECAD Studio — same board, schematic side"
                >
                  <span>{crossProbeLabel ? `ECAD · ${crossProbeLabel}` : 'Open in ECAD Cross-Probe'}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={!hasBoard || !onStartCinematicTour}
                onClick={() => {
                  setOverflowOpen(false);
                  onStartCinematicTour?.();
                }}
                className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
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
                className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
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
                  className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
                  title="Load a What-If scenario JSON (works with zero removals)"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                  <span>Load What-If Scenario…</span>
                </button>
              )}
              <div className="my-1 border-t border-slate-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOverflowOpen(false);
                  useViewerStore.getState().setTutorialsOpen(true);
                }}
                className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-cyan-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
              >
                <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                <span>Interactive Tutorials (?)</span>
              </button>
              <button
                id="pcbAboutBtn"
                type="button"
                role="menuitem"
                onClick={() => {
                  setOverflowOpen(false);
                  onOpenAbout();
                }}
                className="flex min-h-[28px] w-full items-center gap-2 px-3 py-1.5 text-left text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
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
