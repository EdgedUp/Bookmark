import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Copy, Download, FileJson, FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import {
  createLineIndex,
  filterDiagnosticWarnings,
  redactDiagnosticBundle,
  scanAdditionalOccurrences,
  serializeDiagnosticBundleJson,
  serializeDiagnosticReportMarkdown,
  serializeDiagnosticWarningsCsv,
  type AdditionalOccurrence,
  type AdditionalOccurrenceLimit,
  type ConversionDiagnosticBundle,
  type ConversionExceptionRecord,
  type DiagnosticFilterSource,
  type DiagnosticSort,
  type DiagnosticWarning,
  type LineIndex,
  type XmlSnippet,
} from '../core/conversionDiagnostics';
import { copyResultToast, copyToClipboard, downloadTextFile, safeFileStem } from '../utils/exportPipeline';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface WarningsDebugPanelProps {
  bundle: ConversionDiagnosticBundle | null;
  rawXmlText: string | null;
  variant?: 'drawer' | 'embedded';
  onClose?: () => void;
  onToast?: (message: string) => void;
}

type PanelRow =
  | { kind: 'warning'; id: string; warning: DiagnosticWarning }
  | { kind: 'exception'; id: string; exception: ConversionExceptionRecord };

const ROW_BASE_HEIGHT = 64;
const OVERSCAN_PX = 320;

function snippetHeight(snippet: XmlSnippet | null, additionalCount: number): number {
  return 92 + (snippet?.lines.length ?? 1) * 18 + Math.min(additionalCount, 8) * 18;
}

function SnippetView({ snippet }: { snippet: XmlSnippet | null }) {
  if (!snippet) {
    return <div className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1.5 text-[11px] text-slate-400">No XML source line resolved.</div>;
  }
  return (
    <div data-warning-snippet className="overflow-x-auto rounded border border-slate-800 bg-slate-950/80 py-1 font-mono text-[11px] leading-[18px]">
      {snippet.lines.map((line) => (
        <div
          key={line.line}
          className={`flex min-w-max px-2 ${line.isTarget ? 'bg-amber-500/15 text-amber-100' : 'text-slate-400'}`}
        >
          <span className="w-14 shrink-0 select-none pr-2 text-right text-slate-500">
            {line.isTarget ? '>' : ' '} {line.line}
          </span>
          <span className="whitespace-pre">{line.text || ' '}</span>
        </div>
      ))}
      {snippet.lineTruncated && (
        <div className="px-2 pt-1 text-[10px] text-amber-300">Target line windowed to ±200 chars around the offset.</div>
      )}
    </div>
  );
}

export function WarningsDebugPanel({
  bundle,
  rawXmlText,
  variant = 'embedded',
  onClose,
  onToast,
}: WarningsDebugPanelProps) {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<DiagnosticFilterSource>('all');
  const [sort, setSort] = useState<DiagnosticSort>('occurrences-desc');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [redact, setRedact] = useState(false);
  const [scanLimit, setScanLimit] = useState<AdditionalOccurrenceLimit>(5);
  const [scanned, setScanned] = useState<Record<string, AdditionalOccurrence[]>>({});
  const [scrollTop, setScrollTop] = useState(0);
  const lineIndexRef = useRef<LineIndex | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const idPrefix = variant === 'drawer' ? 'warningsDrawer' : 'warningsEmbedded';
  const viewportHeight = variant === 'drawer' ? 460 : 360;
  const panelRef = useRef<HTMLElement>(null);
  useFocusTrap(panelRef, variant === 'drawer');

  useEffect(() => {
    lineIndexRef.current = null;
    setScanned({});
    setExpandedId(null);
    setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [bundle, rawXmlText]);

  const bundleWithScans = useMemo<ConversionDiagnosticBundle | null>(() => {
    if (!bundle) return null;
    if (Object.keys(scanned).length === 0) return bundle;
    return {
      ...bundle,
      warnings: bundle.warnings.map((warning) =>
        scanned[warning.id]
          ? {
              ...warning,
              additionalOccurrences: scanned[warning.id],
              additionalScanLimit: scanLimit,
            }
          : warning,
      ),
    };
  }, [bundle, scanned, scanLimit]);

  const displayBundle = useMemo(
    () => (bundleWithScans && redact ? redactDiagnosticBundle(bundleWithScans) : bundleWithScans),
    [bundleWithScans, redact],
  );

  const rows = useMemo<PanelRow[]>(() => {
    if (!displayBundle) return [];
    const warningRows: PanelRow[] =
      source === 'exception'
        ? []
        : filterDiagnosticWarnings(displayBundle.warnings, query, source, sort).map((warning) => ({
            kind: 'warning',
            id: warning.id,
            warning,
          }));
    const exception = displayBundle.exception;
    if (!exception || (source !== 'all' && source !== 'exception')) return warningRows;
    const needle = query.trim().toLowerCase();
    const exceptionMatches =
      !needle ||
      exception.message.toLowerCase().includes(needle) ||
      String(exception.line ?? '').includes(needle) ||
      (exception.snippet?.sourceLine.toLowerCase().includes(needle) ?? false);
    return exceptionMatches
      ? [{ kind: 'exception', id: 'exception', exception }, ...warningRows]
      : warningRows;
  }, [displayBundle, query, source, sort]);

  const rowLayout = useMemo(() => {
    const offsets: number[] = [];
    let total = 0;
    for (const row of rows) {
      offsets.push(total);
      const expanded = expandedId === row.id;
      const additionalCount = row.kind === 'warning' ? row.warning.additionalOccurrences.length : 0;
      const snippet = row.kind === 'warning' ? row.warning.snippet : row.exception.snippet;
      total += ROW_BASE_HEIGHT + (expanded ? snippetHeight(snippet, additionalCount) : 0);
    }
    return { offsets, total };
  }, [rows, expandedId]);

  const visibleRows = useMemo(() => {
    const startPx = Math.max(0, scrollTop - OVERSCAN_PX);
    const endPx = scrollTop + viewportHeight + OVERSCAN_PX;
    const visible: Array<{ row: PanelRow; top: number }> = [];
    for (let i = 0; i < rows.length; i += 1) {
      const top = rowLayout.offsets[i];
      const nextTop = i + 1 < rows.length ? rowLayout.offsets[i + 1] : rowLayout.total;
      if (nextTop >= startPx && top <= endPx) visible.push({ row: rows[i], top });
      if (top > endPx) break;
    }
    return visible;
  }, [rows, rowLayout, scrollTop, viewportHeight]);

  if (!bundle || !displayBundle) {
    return (
      <div className="rounded border border-slate-800 bg-slate-900/80 p-3 text-xs text-slate-400">
        No conversion diagnostics are available yet. Load an IPC-2581 file to inspect warnings or exceptions.
      </div>
    );
  }

  const fileStem = safeFileStem(displayBundle.boardName || displayBundle.fileName || 'pcb-board');
  const dlOpts = { policy: { redacted: redact, classification: 'Internal' } };
  const exportJson = () => {
    downloadTextFile(
      serializeDiagnosticBundleJson(bundleWithScans ?? bundle, { redact }),
      `${fileStem}-debug-bundle.json`,
      'application/json;charset=utf-8',
      dlOpts,
    );
    onToast?.('Downloaded debug bundle JSON.');
  };
  const exportMarkdown = () => {
    downloadTextFile(
      serializeDiagnosticReportMarkdown(bundleWithScans ?? bundle, { redact }),
      `${fileStem}-debug-report.md`,
      'text/markdown;charset=utf-8',
      dlOpts,
    );
    onToast?.('Downloaded debug report Markdown.');
  };
  const exportCsv = () => {
    downloadTextFile(
      serializeDiagnosticWarningsCsv(bundleWithScans ?? bundle, { redact }),
      `${fileStem}-warnings.csv`,
      'text/csv;charset=utf-8',
      dlOpts,
    );
    onToast?.('Downloaded warnings CSV.');
  };
  const copyReport = async () => {
    const res = await copyToClipboard(
      serializeDiagnosticReportMarkdown(bundleWithScans ?? bundle, { redact }),
      dlOpts,
    );
    onToast?.(copyResultToast(res, 'Copied debug report to clipboard.', 'Clipboard copy failed.'));
  };

  const scanWarning = (warning: DiagnosticWarning) => {
    if (!rawXmlText) {
      onToast?.('Raw XML is not retained for this board, so extra occurrences cannot be scanned.');
      return;
    }
    if (!lineIndexRef.current) lineIndexRef.current = createLineIndex(rawXmlText);
    const original = bundle.warnings.find((item) => item.id === warning.id) ?? warning;
    const occurrences = scanAdditionalOccurrences(original, rawXmlText, lineIndexRef.current, scanLimit);
    setScanned((current) => ({ ...current, [warning.id]: occurrences }));
    onToast?.(
      occurrences.length > 0
        ? `Found ${occurrences.length} additional sampled occurrence${occurrences.length === 1 ? '' : 's'}.`
        : 'No additional occurrence lines were found by the JS scanner.',
    );
  };

  return (
    <section
      ref={panelRef}
      id={idPrefix}
      data-warnings-debug-panel
      data-unique-warnings={displayBundle.uniqueWarningCount}
      data-total-occurrences={displayBundle.totalOccurrences}
      data-exception-count={displayBundle.exceptionCount}
      className="flex min-h-0 flex-col gap-2 rounded border border-amber-500/30 bg-slate-900/90 p-2.5 text-xs text-slate-200"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${displayBundle.exceptionCount ? 'text-rose-400' : 'text-amber-400'}`} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-100">Warning Debugger</div>
          <div id={`${idPrefix}Counts`} className="text-[11px] text-slate-400">
            {displayBundle.uniqueWarningCount.toLocaleString()} unique warnings ·{' '}
            {displayBundle.totalOccurrences.toLocaleString()} total occurrences
            {displayBundle.exceptionCount > 0 ? ` · ${displayBundle.exceptionCount} exception` : ''}
          </div>
          <div className="text-[10px] text-slate-500">
            Repeated reader hits were deduplicated by Rust; the first source line is exact and extra lines can be sampled below.
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 bg-slate-800 p-1 hover:bg-slate-700"
            aria-label="Close Warning Debugger"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <label className="relative min-w-[150px] flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            id={`${idPrefix}Search`}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setScrollTop(0);
            }}
            placeholder="Search message, line, or XML"
            className="w-full rounded border border-slate-700 bg-slate-950 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </label>
        <select
          aria-label="Filter diagnostic source"
          value={source}
          onChange={(event) => setSource(event.target.value as DiagnosticFilterSource)}
          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-xs"
        >
          <option value="all">All sources</option>
          <option value="reader">Reader</option>
          <option value="converter">Converter</option>
          <option value="exception">Exception</option>
        </select>
        <select
          aria-label="Sort diagnostics"
          value={sort}
          onChange={(event) => setSort(event.target.value as DiagnosticSort)}
          className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-xs"
        >
          <option value="occurrences-desc">Occurrences ↓</option>
          <option value="line-asc">Line # ↑</option>
          <option value="message">Message</option>
        </select>
        <label className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px]">
          <input
            type="checkbox"
            checked={redact}
            onChange={(event) => setRedact(event.target.checked)}
            className="h-3.5 w-3.5 accent-amber-500"
          />
          Redact names
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button type="button" data-diagnostic-export="json" onClick={exportJson} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700">
          <FileJson className="h-3.5 w-3.5" /> Debug Bundle (.json)
        </button>
        <button type="button" data-diagnostic-export="markdown" onClick={exportMarkdown} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700">
          <FileText className="h-3.5 w-3.5" /> Debug Report (.md)
        </button>
        <button type="button" data-diagnostic-export="csv" onClick={exportCsv} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700">
          <FileSpreadsheet className="h-3.5 w-3.5" /> Warnings Table (.csv)
        </button>
        <button type="button" data-diagnostic-export="copy" onClick={() => void copyReport()} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 hover:bg-slate-700">
          <Copy className="h-3.5 w-3.5" /> Copy Report
        </button>
        <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-slate-500">
          <Download className="h-3 w-3" /> 100% client-side, uncapped
        </span>
      </div>

      <div
        ref={listRef}
        id={`${idPrefix}List`}
        data-virtualized-warning-list
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        className="relative overflow-y-auto rounded border border-slate-800 bg-slate-950/60"
        style={{ height: viewportHeight }}
      >
        {rows.length === 0 ? (
          <div className="p-3 text-slate-400">No diagnostics match the current filter.</div>
        ) : (
          <div className="relative w-full" style={{ height: rowLayout.total }}>
            {visibleRows.map(({ row, top }) => {
              const expanded = expandedId === row.id;
              const isException = row.kind === 'exception';
              const message = isException ? row.exception.message : row.warning.message;
              const occurrences = isException ? 1 : row.warning.occurrences;
              const line = isException ? row.exception.line : row.warning.line;
              const resolution = isException ? row.exception.resolution : row.warning.resolution;
              const snippet = isException ? row.exception.snippet : row.warning.snippet;
              return (
                <div
                  key={row.id}
                  data-warning-row
                  data-diagnostic-source={isException ? 'exception' : row.warning.source}
                  className="absolute left-0 right-0 border-b border-slate-800/80 px-2 py-1.5"
                  style={{ top, minHeight: ROW_BASE_HEIGHT }}
                >
                  <button
                    type="button"
                    data-warning-expand
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : row.id)}
                    className="flex w-full items-start gap-2 text-left"
                  >
                    <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${isException ? 'bg-rose-950 text-rose-300' : 'bg-amber-950 text-amber-300'}`}>
                      {occurrences.toLocaleString()}×
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words text-[11px] leading-4 text-slate-100">{message}</span>
                      <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                        {isException ? 'exception' : row.warning.source} · {resolution} · line {line ?? 'unknown'}
                        {!isException && row.warning.matchedSymbol ? ` · <${row.warning.matchedTag}> ${row.warning.matchedSymbol}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-slate-500">{expanded ? '−' : '+'}</span>
                  </button>

                  {expanded && (
                    <div className="mt-2 space-y-2 pl-1">
                      <SnippetView snippet={snippet} />
                      {isException && row.exception.stage && (
                        <div className="text-[11px] text-rose-200">Stage: {row.exception.stage}</div>
                      )}
                      {!isException && row.warning.occurrences > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="text-[11px] text-slate-400">
                            Sample{' '}
                            <select
                              aria-label="Additional occurrence sample limit"
                              value={String(scanLimit)}
                              onChange={(event) =>
                                setScanLimit(event.target.value === 'all' ? 'all' : Number(event.target.value))
                              }
                              className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[11px]"
                            >
                              <option value="5">5</option>
                              <option value="25">25</option>
                              <option value="all">All</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            data-scan-occurrences
                            onClick={() => scanWarning(row.warning)}
                            className="rounded border border-amber-500/40 bg-amber-950/40 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-950/70"
                          >
                            Scan extra occurrences
                          </button>
                          {row.warning.additionalOccurrences.length > 0 && (
                            <span className="text-[11px] text-slate-400">
                              {row.warning.additionalOccurrences.length} sampled
                            </span>
                          )}
                        </div>
                      )}
                      {!isException && row.warning.additionalOccurrences.length > 0 && (
                        <ul className="max-h-36 space-y-1 overflow-y-auto rounded border border-slate-800 bg-slate-950/70 p-2 font-mono text-[10px] text-slate-300">
                          {row.warning.additionalOccurrences.map((occurrence) => (
                            <li key={`${occurrence.line}-${occurrence.offset}`} className="truncate" title={occurrence.sourceLine}>
                              Line {occurrence.line}: {occurrence.sourceLine}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
