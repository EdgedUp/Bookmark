import { recordRender } from '../../utils/renderPerf';
import { useEffect, useMemo, useState } from 'react';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardPlus, Download,
  Eye, EyeOff, Layers, MapPin, Network, Play, RotateCcw, ShieldCheck, ShieldOff, SlidersHorizontal,
} from 'lucide-react';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  ALL_DRC_RULES,
  DRC_PRESETS,
  serializeDrcReportCsv,
  type DrcPresetId,
  type DrcProgressEvent,
  type DrcReport,
  type DrcRuleConfig,
  type DrcRuleId,
  type DrcViolation,
} from './drcEngine';
import {
  drcViolationKey,
  loadDrcWaivers,
  saveDrcWaivers,
  type DrcWaiverEntry,
} from './drcWaivers';

export interface DrcPanelProps {
  boardName: string;
  boardKey?: string;
  hasGeometry: boolean;
  running: boolean;
  progress?: DrcProgressEvent | null;
  report: DrcReport | null;
  activeViolationId: string | null;
  onRunChecks: (config: DrcRuleConfig) => void;
  onCancelChecks?: () => void;
  onSelectViolation: (v: DrcViolation) => void;
  onCreateFinding?: (v: DrcViolation) => void;
  onFixWithRework?: (v: DrcViolation) => void;
  onCreateBatchFindings?: (violations: DrcViolation[]) => void;
  onPinAnnotation?: (v: DrcViolation) => void;
  onIsolateLayer?: (layerName: string) => void;
  onInspectNet?: (netName: string) => void;
  onRestoreLayers?: () => void;
  onSliceAtActive?: () => void;
  autoIsolateLayer?: boolean;
  onToggleAutoIsolateLayer?: (on: boolean) => void;
  drcPinsVisible?: boolean;
  onToggleDrcPins?: (visible: boolean) => void;
  onToast: (msg: string) => void;
}

export function DrcPanel({
  boardName,
  boardKey,
  hasGeometry,
  running,
  progress = null,
  report,
  activeViolationId,
  onRunChecks,
  onCancelChecks,
  onSelectViolation,
  onCreateFinding,
  onFixWithRework,
  onCreateBatchFindings,
  onPinAnnotation,
  onIsolateLayer,
  onInspectNet,
  onRestoreLayers,
  onSliceAtActive,
  autoIsolateLayer = false,
  onToggleAutoIsolateLayer,
  drcPinsVisible = true,
  onToggleDrcPins,
  onToast,
}: DrcPanelProps) {
  recordRender('DrcPanel');
  const effectiveBoardKey = boardKey ?? '';
  const [preset, setPreset] = useState<DrcPresetId>('standard');
  const [config, setConfig] = useState<DrcRuleConfig>({ ...DRC_PRESETS.standard.config });
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [ruleFilter, setRuleFilter] = useState<DrcRuleId | 'all'>('all');
  const [showRules, setShowRules] = useState(false);
  const [waivers, setWaivers] = useState<Record<string, DrcWaiverEntry>>(() => loadDrcWaivers(effectiveBoardKey));
  const [showWaived, setShowWaived] = useState(false);

  useEffect(() => {
    setWaivers(loadDrcWaivers(effectiveBoardKey));
  }, [effectiveBoardKey]);

  const toggleWaiver = (v: DrcViolation) => {
    const key = drcViolationKey(v);
    setWaivers((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
        onToast(`Unwaived ${v.rule}`);
      } else {
        next[key] = { key, rule: v.rule, reason: 'Intentional / reviewed', waivedAt: Date.now() };
        onToast(`Waived ${v.rule} (saved for this board)`);
      }
      saveDrcWaivers(effectiveBoardKey, next);
      return next;
    });
  };

  const updateWaiverReason = (key: string, reason: string) => {
    setWaivers((prev) => {
      const existing = prev[key];
      if (!existing) return prev;
      const next = { ...prev, [key]: { ...existing, reason } };
      saveDrcWaivers(effectiveBoardKey, next);
      return next;
    });
  };

  const disabledRules = useMemo(() => new Set<DrcRuleId>(config.disabledRules ?? []), [config.disabledRules]);
  const toggleRule = (id: DrcRuleId) => {
    setConfig((prev) => {
      const next = new Set<DrcRuleId>(prev.disabledRules ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, disabledRules: [...next] };
    });
  };

  const applyPreset = (p: DrcPresetId) => {
    setPreset(p);
    setConfig((prev) => ({ ...DRC_PRESETS[p].config, disabledRules: prev.disabledRules }));
  };

  const waivedInReportCount = useMemo(() => {
    if (!report) return 0;
    return report.violations.reduce((acc, v) => acc + (waivers[drcViolationKey(v)] ? 1 : 0), 0);
  }, [report, waivers]);

  const filtered = useMemo(() => {
    if (!report) return [];
    return report.violations.filter((v) => {
      if (!showWaived && waivers[drcViolationKey(v)]) return false;
      if (severityFilter !== 'all' && v.severity !== severityFilter) return false;
      if (ruleFilter !== 'all' && v.rule !== ruleFilter) return false;
      return true;
    });
  }, [report, ruleFilter, severityFilter, showWaived, waivers]);

  const activeIdx = useMemo(
    () => filtered.findIndex((v) => v.id === activeViolationId),
    [filtered, activeViolationId],
  );

  const stepViolation = (dir: 1 | -1) => {
    if (filtered.length === 0) return;
    const next =
      activeIdx < 0
        ? dir === 1 ? 0 : filtered.length - 1
        : (activeIdx + dir + filtered.length) % filtered.length;
    onSelectViolation(filtered[next]);
  };

  const ruleCounts = useMemo(() => {
    const counts = new Map<DrcRuleId, number>();
    if (!report) return counts;
    for (const v of report.violations) {
      if (!showWaived && waivers[drcViolationKey(v)]) continue;
      counts.set(v.rule, (counts.get(v.rule) ?? 0) + 1);
    }
    return counts;
  }, [report, showWaived, waivers]);

  const handleExportCsv = () => {
    if (!report) return;
    const stem = safeFileStem(boardName);
    const baseLines = serializeDrcReportCsv(report).split('\n');
    const outLines = baseLines.map((line, i) => {
      if (i === 0) return `${line},Waived,Waiver Reason`;
      const v = report.violations[i - 1];
      const w = v ? waivers[drcViolationKey(v)] : undefined;
      return `${line},${w ? 'YES' : 'NO'},${escapeCsvCell(w?.reason ?? '')}`;
    });
    downloadTextFile(outLines.join('\n'), `${stem}-drc-report.csv`, 'text/csv;charset=utf-8');
    onToast(`Exported ${stem}-drc-report.csv`);
  };

  const handleExportJson = () => {
    if (!report) return;
    const stem = safeFileStem(boardName);
    const payload = {
      ...report,
      waivers: Object.values(waivers),
    };
    downloadTextFile(JSON.stringify(payload, null, 2), `${stem}-drc-report.json`, 'application/json;charset=utf-8');
    onToast(`Exported ${stem}-drc-report.json`);
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
    if (filtered.length === 0) return;
    const key = e.key.toLowerCase();
    if (key === 'j' || key === 'k' || e.key === ']' || e.key === '[') {
      e.preventDefault();
      stepViolation(key === 'j' || e.key === ']' ? 1 : -1);
    } else if (key === 'l' && onIsolateLayer) {
      const active = filtered.find((v) => v.id === activeViolationId);
      if (active?.layerName) {
        e.preventDefault();
        onIsolateLayer(active.layerName);
      }
    } else if (key === 's' && onSliceAtActive) {
      e.preventDefault();
      onSliceAtActive();
    }
  };

  return (
    <div
      id="drcPanel"
      tabIndex={0}
      onKeyDown={handlePanelKeyDown}
      aria-label="Design Checks (DFM/ERC engine). Press J or K to step violations, L to isolate layer, S to slice."
      className="flex h-full flex-col overflow-hidden text-xs focus:outline-none"
    >
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span title="Design Checks run the DFM/ERC lite engine in a worker: clearance, annular ring, trace width, edge, overlap & single-pin nets">Design Checks</span>
          </div>
          <button
            id="runDrcBtn"
            type="button"
            disabled={!hasGeometry || running}
            onClick={() => onRunChecks(config)}
            className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
          >
            <Play className="h-3 w-3" />
            {running ? 'Running...' : 'Run Checks'}
          </button>
          {running && onCancelChecks && (
            <button
              id="drcCancelBtn"
              data-testid="drc-cancel-btn"
              type="button"
              onClick={onCancelChecks}
              className="rounded border border-rose-500/50 bg-rose-950/60 px-2 py-1 text-[10px] font-medium text-rose-200 hover:bg-rose-900/70"
            >
              Cancel
            </button>
          )}
        </div>
        {running && progress && (
          <div
            data-testid="drc-progress"
            className="rounded border border-cyan-500/30 bg-cyan-950/30 px-2 py-1 font-mono text-[10px] text-cyan-200"
          >
            {progress.phase === 'completed' ? 'Completed' : 'Checking'} {progress.label} ({progress.completedRules}/{progress.totalRules}) · {progress.elapsedMs.toFixed(0)} ms
          </div>
        )}

        <div className="grid grid-cols-3 gap-1">
          {(Object.keys(DRC_PRESETS) as DrcPresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              data-drc-preset={id}
              onClick={() => applyPreset(id)}
              className={`rounded border px-1.5 py-1 text-[10px] ${
                preset === id
                  ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {DRC_PRESETS[id].label.split(' ')[0]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <label className="flex items-center justify-between gap-1 rounded bg-slate-900/70 px-1.5 py-1">
            <span className="text-slate-400">Annular (mm)</span>
            <input
              type="number"
              min={0.02}
              max={1}
              step={0.025}
              value={config.minAnnularRingMm}
              onChange={(e) => setConfig((c) => ({ ...c, minAnnularRingMm: Number(e.target.value) || 0.1 }))}
              className="w-12 rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100"
            />
          </label>
          <label className="flex items-center justify-between gap-1 rounded bg-slate-900/70 px-1.5 py-1">
            <span className="text-slate-400">Clearance</span>
            <input
              type="number"
              min={0.02}
              max={2}
              step={0.025}
              value={config.minTraceClearanceMm}
              onChange={(e) => setConfig((c) => ({ ...c, minTraceClearanceMm: Number(e.target.value) || 0.1 }))}
              className="w-12 rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100"
            />
          </label>
          <label className="flex items-center justify-between gap-1 rounded bg-slate-900/70 px-1.5 py-1">
            <span className="text-slate-400">Edge (mm)</span>
            <input
              type="number"
              min={0.05}
              max={3}
              step={0.05}
              value={config.minEdgeClearanceMm}
              onChange={(e) => setConfig((c) => ({ ...c, minEdgeClearanceMm: Number(e.target.value) || 0.25 }))}
              className="w-12 rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100"
            />
          </label>
          <label className="flex items-center justify-between gap-1 rounded bg-slate-900/70 px-1.5 py-1">
            <span className="text-slate-400">Width (mm)</span>
            <input
              type="number"
              min={0.02}
              max={2}
              step={0.025}
              value={config.minTraceWidthMm}
              onChange={(e) => setConfig((c) => ({ ...c, minTraceWidthMm: Number(e.target.value) || 0.1 }))}
              className="w-12 rounded border border-slate-700 bg-slate-950 px-1 font-mono text-slate-100"
            />
          </label>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="inline-flex w-full items-center justify-between rounded border border-slate-800 bg-slate-900/60 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800/80"
          >
            <span className="inline-flex items-center gap-1">
              <SlidersHorizontal className="h-3 w-3 text-cyan-400" />
              Rules ({ALL_DRC_RULES.length - disabledRules.size}/{ALL_DRC_RULES.length} enabled)
            </span>
            <span className="text-[9px] text-slate-400">{showRules ? 'Hide' : 'Configure'}</span>
          </button>
          {showRules && (
            <div className="grid grid-cols-2 gap-1 rounded border border-slate-800 bg-slate-900/50 p-1.5 text-[10px]">
              {ALL_DRC_RULES.map((rule) => {
                const timingMs = report?.ruleTimingsMs?.[rule.id];
                return (
                  <label key={rule.id} className="flex cursor-pointer items-center justify-between gap-1 text-slate-300">
                    <span className="flex min-w-0 items-center gap-1">
                      <input
                        type="checkbox"
                        checked={!disabledRules.has(rule.id)}
                        onChange={() => toggleRule(rule.id)}
                        className="h-3 w-3 shrink-0 accent-cyan-500"
                      />
                      <span className="truncate">{rule.label}</span>
                    </span>
                    {timingMs !== undefined && (
                      <span
                        data-testid={`drc-rule-timing-${rule.id}`}
                        className="shrink-0 font-mono text-[9px] text-slate-400"
                      >
                        {timingMs.toFixed(timingMs >= 10 ? 0 : 1)}ms
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {!hasGeometry && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">
            Load an IPC-2581 XML/CVG file to run Design Checks (geometric DFM/ERC).
          </div>
        )}
      </div>

      {/* Results */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
        {report && (
          <>
            <div id="drcSummary" className="rounded border border-slate-800 bg-slate-900/80 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="text-rose-300 font-semibold">{report.errorCount} ERR</span>
                  <span className="text-amber-300 font-semibold">{report.warningCount} WARN</span>
                  <span className="text-slate-400">{report.elapsedMs} ms</span>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] hover:bg-slate-700"
                  >
                    <Download className="h-2.5 w-2.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] hover:bg-slate-700"
                  >
                    <Download className="h-2.5 w-2.5" /> JSON
                  </button>
                </div>
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                Checked {report.checkedTraces} traces · {report.checkedHoles} holes · {report.checkedComponents} parts · {report.checkedNets} nets
              </div>
              {report.ruleTimingsMs && Object.keys(report.ruleTimingsMs).length > 0 && (
                <div
                  data-testid="drc-rule-timings"
                  className="flex flex-wrap gap-1 pt-0.5"
                >
                  {Object.entries(report.ruleTimingsMs)
                    .filter(([, ms]) => typeof ms === 'number')
                    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                    .map(([ruleId, ms]) => (
                      <span
                        key={ruleId}
                        className="rounded border border-slate-800 bg-slate-950/70 px-1 py-0.5 font-mono text-[9px] text-slate-400"
                        title={`Rule ${ruleId} took ${(ms ?? 0).toFixed(2)} ms`}
                      >
                        {ruleId} {(ms ?? 0).toFixed((ms ?? 0) >= 10 ? 0 : 1)}ms
                      </span>
                    ))}
                </div>
              )}
              {((report.indexTimingsMs && Object.keys(report.indexTimingsMs).length > 0) ||
                (report.sharedTimingsMs && Object.keys(report.sharedTimingsMs).length > 0)) && (
                <div data-testid="drc-index-timings" className="flex flex-wrap gap-1 pt-0.5">
                  {Object.entries(report.indexTimingsMs ?? {}).map(([indexId, ms]) => (
                    <span
                      key={`index-${indexId}`}
                      className="rounded border border-slate-800 bg-slate-950/70 px-1 py-0.5 font-mono text-[9px] text-slate-500"
                      title={`Spatial index ${indexId} build took ${(ms ?? 0).toFixed(2)} ms (excluded from rule timings)`}
                    >
                      index:{indexId} {(ms ?? 0).toFixed((ms ?? 0) >= 10 ? 0 : 1)}ms
                    </span>
                  ))}
                  {Object.entries(report.sharedTimingsMs ?? {}).map(([sharedId, ms]) => (
                    <span
                      key={`shared-${sharedId}`}
                      className="rounded border border-slate-800 bg-slate-950/70 px-1 py-0.5 font-mono text-[9px] text-slate-500"
                      title={`Shared ${sharedId} computation took ${(ms ?? 0).toFixed(2)} ms (excluded from rule timings)`}
                    >
                      shared:{sharedId} {(ms ?? 0).toFixed((ms ?? 0) >= 10 ? 0 : 1)}ms
                    </span>
                  ))}
                </div>
              )}
              {report.truncated && (
                <div className="text-[9px] text-amber-300">
                  Violation list capped at {report.violations.length}.
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Filter DRC severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as 'all' | 'error' | 'warning')}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="all">All Severities</option>
                <option value="error">Errors</option>
                <option value="warning">Warnings</option>
              </select>
              <select
                aria-label="Filter DRC rule"
                value={ruleFilter}
                onChange={(e) => setRuleFilter(e.target.value as DrcRuleId | 'all')}
                className="flex-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="all">All Rules ({report?.violations.length ?? 0})</option>
                <option value="annular-ring">Annular Ring ({ruleCounts.get('annular-ring') ?? 0})</option>
                <option value="trace-clearance">Trace Clearance ({ruleCounts.get('trace-clearance') ?? 0})</option>
                <option value="drill-clearance">Drill Clearance ({ruleCounts.get('drill-clearance') ?? 0})</option>
                <option value="hole-clearance">Hole-to-Hole Wall ({ruleCounts.get('hole-clearance') ?? 0})</option>
                <option value="thermal-relief">Thermal Relief ({ruleCounts.get('thermal-relief') ?? 0})</option>
                <option value="edge-clearance">Board Edge ({ruleCounts.get('edge-clearance') ?? 0})</option>
                <option value="trace-width">Trace Width ({ruleCounts.get('trace-width') ?? 0})</option>
                <option value="component-overlap">Component Overlap ({ruleCounts.get('component-overlap') ?? 0})</option>
                <option value="floating-copper">Floating Copper ({ruleCounts.get('floating-copper') ?? 0})</option>
                <option value="single-pin-net">Single-Pin Net ({ruleCounts.get('single-pin-net') ?? 0})</option>
                <option value="unrouted-net">Unrouted Net ({ruleCounts.get('unrouted-net') ?? 0})</option>
              </select>
              {onCreateBatchFindings && filtered.length > 0 && (
                <button
                  type="button"
                  onClick={() => onCreateBatchFindings(filtered)}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-900/70"
                  title="Draft a Review finding summarizing all filtered violations"
                >
                  <ClipboardPlus className="h-2.5 w-2.5" /> Log ({filtered.length})
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-1.5 rounded border border-slate-800 bg-slate-900/60 px-2 py-1 text-[10px]">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={() => stepViolation(-1)}
                  className="inline-flex items-center rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  title="Previous violation ([ or K)"
                  aria-label="Previous violation"
                >
                  <ChevronLeft className="h-3 w-3" />
                </button>
                <span className="min-w-[44px] text-center font-mono text-[9px] text-slate-300 tabular-nums">
                  {filtered.length === 0 ? '0 / 0' : `${activeIdx >= 0 ? activeIdx + 1 : 0} / ${filtered.length}`}
                </span>
                <button
                  type="button"
                  disabled={filtered.length === 0}
                  onClick={() => stepViolation(1)}
                  className="inline-flex items-center rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  title="Next violation (] or J)"
                  aria-label="Next violation"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
              {onToggleDrcPins && (
                <button
                  type="button"
                  onClick={() => onToggleDrcPins(!drcPinsVisible)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] ${
                    drcPinsVisible
                      ? 'border-cyan-700/60 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-900/60'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                  title="Show or hide DRC warning pins on the 3D board"
                >
                  {drcPinsVisible ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                  {drcPinsVisible ? 'Hide Pins' : 'Show Pins'}
                </button>
              )}
            </div>

            {(onToggleAutoIsolateLayer || onRestoreLayers) && (
              <div className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/60 px-2 py-1 text-[10px]">
                {onToggleAutoIsolateLayer ? (
                  <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      id="drcAutoIsolateToggle"
                      type="checkbox"
                      checked={autoIsolateLayer}
                      onChange={(e) => onToggleAutoIsolateLayer(e.target.checked)}
                      className="h-3 w-3 accent-cyan-500"
                    />
                    <span>Auto-isolate layer on click</span>
                  </label>
                ) : (
                  <span />
                )}
                {onRestoreLayers && (
                  <button
                    type="button"
                    onClick={onRestoreLayers}
                    className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
                    title="Restore all PCB layers"
                  >
                    Show All Layers
                  </button>
                )}
              </div>
            )}

            {waivedInReportCount > 0 && (
              <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-900/50 px-2 py-1 text-[10px]">
                <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={showWaived}
                    onChange={(e) => setShowWaived(e.target.checked)}
                    className="h-3 w-3 accent-slate-400"
                  />
                  <span>Show waived ({waivedInReportCount})</span>
                </label>
                <span className="text-[9px] text-slate-500">Saved per board</span>
              </div>
            )}

            {filtered.length === 0 ? (
              <div className="flex items-center gap-2 rounded border border-emerald-700/50 bg-emerald-950/20 p-2.5 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>No violations match the active filters.</span>
              </div>
            ) : (
              <div className="space-y-1">
                {filtered.map((v) => {
                  const active = activeViolationId === v.id;
                  const vKey = drcViolationKey(v);
                  const waiver = waivers[vKey];
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectViolation(v)}
                      className={`w-full rounded border px-2 py-1.5 text-left transition-colors ${
                        waiver
                          ? 'border-slate-700 bg-slate-900/50 opacity-75'
                          : active
                            ? 'border-cyan-400 bg-cyan-950/40'
                            : v.severity === 'error'
                              ? 'border-rose-700/50 bg-rose-950/20 hover:bg-rose-950/35'
                              : 'border-amber-700/40 bg-amber-950/15 hover:bg-amber-950/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold uppercase">
                          <AlertTriangle
                            className={`h-3 w-3 ${waiver ? 'text-slate-500' : v.severity === 'error' ? 'text-rose-400' : 'text-amber-400'}`}
                          />
                          {v.rule}
                          {waiver && (
                            <span className="rounded border border-slate-600 bg-slate-800 px-1 py-0 text-[8px] text-slate-300">
                              WAIVED
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {v.layerName && <span className="font-mono text-slate-400">{v.layerName}</span>}
                          {onIsolateLayer && v.layerName && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onIsolateLayer(v.layerName!);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onIsolateLayer(v.layerName!);
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
                              title={`Isolate layer ${v.layerName} in 3D`}
                            >
                              <Layers className="h-2.5 w-2.5" /> Layer
                            </span>
                          )}
                          {onInspectNet && v.netName && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspectNet(v.netName!);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onInspectNet(v.netName!);
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-emerald-700/60 bg-emerald-950/60 px-1.5 py-0.5 text-[9px] text-emerald-200 hover:bg-emerald-900/70"
                              title={`Open ${v.netName} in Power & Graph`}
                            >
                              <Network className="h-2.5 w-2.5" /> Graph
                            </span>
                          )}
                          {onPinAnnotation && v.targetIds.length > 0 && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPinAnnotation(v);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onPinAnnotation(v);
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-amber-700/60 bg-amber-950/60 px-1.5 py-0.5 text-[9px] text-amber-200 hover:bg-amber-900/70"
                              title="Pin as 3D Annotation"
                            >
                              <MapPin className="h-2.5 w-2.5" /> Pin
                            </span>
                          )}
                          {onFixWithRework && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onFixWithRework(v);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onFixWithRework(v);
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-fuchsia-700/60 bg-fuchsia-950/60 px-1.5 py-0.5 text-[9px] text-fuchsia-200 hover:bg-fuchsia-900/70"
                              title="Create a Board Mod / White-Wire fix for this violation"
                            >
                              Mod
                            </span>
                          )}
                          {onCreateFinding && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onCreateFinding(v);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onCreateFinding(v);
                                }
                              }}
                              className="inline-flex items-center gap-0.5 rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-900/70"
                              title="Log as Design Review finding"
                            >
                              <ClipboardPlus className="h-2.5 w-2.5" /> Log
                            </span>
                          )}
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWaiver(v);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                toggleWaiver(v);
                              }
                            }}
                            className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] ${
                              waiver
                                ? 'border-slate-500 bg-slate-700 text-slate-100 hover:bg-slate-600'
                                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                            }`}
                            title={waiver ? 'Restore this violation' : 'Waive this violation for this board'}
                          >
                            {waiver ? <RotateCcw className="h-2.5 w-2.5" /> : <ShieldOff className="h-2.5 w-2.5" />}
                            {waiver ? 'Restore' : 'Waive'}
                          </span>
                        </div>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-200">{v.message}</div>
                      {waiver && (
                        <input
                          type="text"
                          value={waiver.reason}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateWaiverReason(vKey, e.target.value)}
                          placeholder="Waiver reason…"
                          aria-label="Waiver reason"
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-950/90 px-1.5 py-0.5 text-[9px] text-slate-300 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
