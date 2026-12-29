import { useMemo } from 'react';
import {
  Copy, Download, Highlighter, Layers, Maximize2, Network, Route, Sparkles, Zap,
} from 'lucide-react';
import { downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  extractNominalVoltage, formatPathReport,
  listVoltageSupplyRails,
  serializePowerTreeCsv, serializePowerTreeJson, serializePowerTreeReport,
  type ConnectivityGraph, type PathResult, type PowerTreeResult,
} from './connectivity';
import { PowerTreeChainButtons, powerTreePillSegments } from './PowerTreeChain';
import type { RouteOverlayStep } from './routeOverlayOrchestration';
import type { CopperPathOverlayDepthMode } from '../signals/CopperPathOverlay';
import {
  distinctPlaneHops, planeHopKey, PLANE_HOP_LEGEND_LABEL,
} from '../signals/planeFill';
import type { PlanePeekControls } from '../signals/planePeek';
import { PlanePeekChip } from '../signals/PlanePeekChip';

export interface RouteOverlayUiState {
  /** 'logical:<resultIndex>' | 'power-tree' | 'power-edge:<edgeIndex>' */
  selectionKey: string;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  steps: RouteOverlayStep[];
  activeStepIndex: number;
  queriedCount: number;
  resolvedCount: number;
  denseNetNames: string[];
  queryTruncatedCount: number;
  truncated: boolean;
  totalHops: number;
  renderedHops: number;
  warningCount: number;
  depthMode: CopperPathOverlayDepthMode;
  /** True while a route snapshot export is in flight. */
  snapshotExporting?: boolean;
}

const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const inputCls = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

export interface PathTabProps {
  graph: ConnectivityGraph;
  pathFrom: string; setPathFrom: (v: string) => void;
  pathTo: string; setPathTo: (v: string) => void;
  pathMode: 'logical' | 'power'; setPathMode: (v: 'logical' | 'power') => void;
  avoidRails: boolean; setAvoidRails: (v: boolean) => void;
  results: PathResult[];
  onRun: () => void;
  treeDepth: number; setTreeDepth: (v: number) => void;
  voltageRailsOnly: boolean; setVoltageRailsOnly: (v: boolean) => void;
  powerTree: PowerTreeResult | null;
  redact?: boolean;
  removedRefDes?: readonly string[];
  jumperCount?: number;
  scenarioName?: string | null;
  onRunTree: (rootOverride?: string) => void;
  onAutoInput: () => void;
  onRunAllTrees: () => void;
  onExpandModal: () => void;
  onHighlightNets: (netIds: readonly string[], focusCompId?: string) => void;
  xrayActive?: boolean;
  onShowPlanes?: () => void;
  onStep: (kind: string, id: string, label: string) => void;
  onCopy: (text: string) => void;
  /** 3D route overlay (Milestone 3); null when off. */
  route?: RouteOverlayUiState | null;
  onToggleLogicalRoute?: (resultIndex: number) => void;
  onTogglePowerTreeRoute?: () => void;
  onTogglePowerEdgeRoute?: (edgeIndex: number) => void;
  onRouteStepHover?: (stepIndex: number | null) => void;
  onRouteStepSelect?: (stepIndex: number) => void;
  onRoutePrevStep?: () => void;
  onCloseRoute?: () => void;
  onRouteDepthModeChange?: (mode: CopperPathOverlayDepthMode) => void;
  onRouteNextStep?: () => void;
  /** Export the active route as a snapshot bundle (image + report). */
  onExportRouteSnapshot?: () => void | Promise<void>;
  /** Opt-in plane Peek controls (App-owned); chips render per
   *  distinct plane hop in the active route. */
  planePeek?: PlanePeekControls | null;
  /** Hover/click sync for logical path step chips while its route is on. */
  onPathStepHover?: (resultIndex: number, pathStepIndex: number | null) => void;
  onPathStepClick?: (resultIndex: number, pathStepIndex: number) => void;
}

const routeToggleCls = (active: boolean) =>
  `inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
    active
      ? 'border-cyan-500 bg-cyan-950/80 text-cyan-200'
      : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
  }`;

/** Inline legend + Prev/Next step player for the active 3D route. */
function RouteOverlayControls(p: PathTabProps) {
  const route = p.route;
  if (!route) return null;
  const active = route.steps[route.activeStepIndex] ?? null;
  const legend: Array<[string, string, string]> = [
    ['solid', 'bg-gradient-to-r from-cyan-400 to-orange-400', 'copper (start → end)'],
    ['pour', 'bg-[repeating-linear-gradient(90deg,#22d3ee_0_4px,transparent_4px_7px)]', 'pour hop'],
    ['plane', 'ring', PLANE_HOP_LEGEND_LABEL],
    ['fallback', 'bg-[repeating-linear-gradient(90deg,#94a3b8_0_5px,transparent_5px_11px)]', 'estimated chord'],
    ['arch', 'bg-violet-400', 'component hop (assumed)'],
    ['jumper', 'bg-[repeating-linear-gradient(90deg,#e879f9_0_5px,transparent_5px_9px)]', 'what-if jumper (estimated)'],
    ['warning', 'bg-yellow-400', 'shortcut / capacitor warning'],
    ['ghost', 'bg-slate-500/60', 'ghosted = hidden layer'],
  ];
  return (
    <div
      data-testid="route-overlay-controls"
      className="space-y-1.5 rounded border border-cyan-800/60 bg-slate-900/90 p-2"
    >
      <div data-testid="route-overlay-legend" className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-300">
        <span className="font-semibold text-cyan-300">3D Route</span>
        {legend.map(([key, swatch, label]) => (
          <span key={key} className="inline-flex items-center gap-1">
            {swatch === 'ring' ? (
              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-cyan-400" />
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-cyan-400" />
              </span>
            ) : (
              <span className={`inline-block h-1.5 w-5 rounded ${swatch}`} aria-hidden="true" />
            )}
            {label}
          </span>
        ))}
        <span
          role="group"
          aria-label="3D route depth mode"
          className="inline-flex items-center gap-0.5 text-[9px] text-slate-400"
        >
          <span>Depth</span>
          {(['xray', 'occluded'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              data-testid={`route-overlay-depth-${mode}`}
              aria-pressed={route.depthMode === mode}
              title={mode === 'xray'
                ? 'Draw the route through the board'
                : 'Hide route segments behind the board'}
              onClick={() => p.onRouteDepthModeChange?.(mode)}
              className={`rounded border px-1.5 py-0.5 font-semibold ${
                route.depthMode === mode
                  ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              {mode === 'xray' ? 'X-ray' : 'Occluded'}
            </button>
          ))}
        </span>
        <span className="text-slate-500">Esc exits</span>
        <button
          type="button" data-testid="route-overlay-close" className={`${btnCls} ml-auto`}
          onClick={() => p.onCloseRoute?.()} aria-label="Close 3D route overlay"
        >
          ✕
        </button>
      </div>
      {route.status === 'loading' && (
        <p data-testid="route-overlay-status" className="text-[10px] text-cyan-200">
          Resolving copper hops in worker…
        </p>
      )}
      {route.status === 'error' && (
        <p data-testid="route-overlay-status" className="text-[10px] text-amber-300">
          Route overlay failed{route.error ? `: ${route.error}` : ''} — estimated chords shown where possible.
        </p>
      )}
      {route.status === 'ready' && (
        <p data-testid="route-overlay-status" className="text-[10px] text-slate-400">
          {route.renderedHops}/{route.totalHops} hops · copper resolved {route.resolvedCount}/{route.queriedCount} segments
          {route.denseNetNames.length > 0 && ` · dense nets as chords: ${route.denseNetNames.join(', ')}`}
          {route.queryTruncatedCount > 0 && ` · ${route.queryTruncatedCount} segment(s) past query cap`}
          {route.truncated && ' · truncated at hop cap'}
          {route.warningCount > 0 && ` · ${route.warningCount} warning leg(s)`}
        </p>
      )}
      {p.planePeek && distinctPlaneHops(
        route.steps.flatMap((step) => step.planeHops.map(
          (planeHop) => ({ planeHop }),
        )),
      ).map((meta) => (
        <PlanePeekChip
          key={planeHopKey(meta)}
          meta={meta}
          controls={p.planePeek!}
          testId="route-plane-peek"
        />
      ))}
      <div className="flex justify-end">
        <button
          type="button"
          data-testid="route-snapshot-export"
          className={btnCls}
          disabled={route.status === 'loading' || route.steps.length === 0 || route.snapshotExporting}
          onClick={() => void p.onExportRouteSnapshot?.()}
          title="Export this route as a snapshot bundle (3D image + report)"
        >
          <Download className="h-3 w-3" />
          {route.snapshotExporting ? 'Exporting…' : 'Export Route Snapshot'}
        </button>
      </div>
      {route.steps.length > 0 && (
        <div data-testid="route-overlay-player" className="space-y-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button" data-testid="route-step-prev" className={btnCls}
              disabled={route.activeStepIndex <= 0}
              onClick={() => p.onRoutePrevStep?.()}
            >
              ← Prev
            </button>
            <span data-testid="route-step-label" className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-200">
              Step {route.activeStepIndex + 1}/{route.steps.length}
              {active ? ` · ${active.label} · ${active.side}${active.estimated ? ' · est.' : ''}${active.warning ? ' · ⚠' : ''}` : ''}
            </span>
            <button
              type="button" data-testid="route-step-next" className={btnCls}
              disabled={route.activeStepIndex >= route.steps.length - 1}
              onClick={() => p.onRouteNextStep?.()}
            >
              Next →
            </button>
          </div>
          <div className="flex max-h-16 flex-wrap gap-1 overflow-y-auto pr-0.5">
            {route.steps.map((step) => (
              <button
                key={step.legId}
                type="button"
                data-testid="route-step-chip"
                data-step-index={step.index}
                data-side={step.side}
                aria-current={step.index === route.activeStepIndex ? 'step' : undefined}
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                  step.index === route.activeStepIndex
                    ? 'border-cyan-400 bg-cyan-950 text-cyan-100'
                    : step.warning
                      ? 'border-yellow-700/70 bg-yellow-950/50 text-yellow-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-700'
                }`}
                title={`${step.kind} · ${step.side} side — hover to highlight, click to focus camera`}
                onMouseEnter={() => p.onRouteStepHover?.(step.index)}
                onMouseLeave={() => p.onRouteStepHover?.(null)}
                onFocus={() => p.onRouteStepHover?.(step.index)}
                onBlur={() => p.onRouteStepHover?.(null)}
                onClick={() => p.onRouteStepSelect?.(step.index)}
              >
                {step.index + 1}. {step.netName ?? step.refDes ?? step.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function PathTab(p: PathTabProps) {
  const supplyRails = useMemo(() => listVoltageSupplyRails(p.graph), [p.graph]);
  const options = useMemo(() => {
    if (p.pathMode === 'power' && p.voltageRailsOnly) {
      return supplyRails.slice(0, 400).map((n) => n.name);
    }
    const comps = p.graph.components.slice(0, 600).map((c) => c.refDes);
    const pinKeys = p.graph.pins.slice(0, 600).map((pin) => pin.key);
    const netNames = p.graph.nets.slice(0, 600).map((n) => n.name);
    return [...new Set([...comps, ...pinKeys, ...netNames])];
  }, [p.graph, p.pathMode, p.voltageRailsOnly, supplyRails]);

  return (
    <div className="space-y-2 p-2.5" data-testid="connectivity-path">
      <div className="flex items-center gap-1 rounded border border-slate-800 bg-slate-900/70 p-1">
        <button
          type="button"
          data-testid="connectivity-mode-logical"
          onClick={() => p.setPathMode('logical')}
          className={`flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
            p.pathMode === 'logical'
              ? 'bg-cyan-950/80 text-cyan-200 border border-cyan-700/60'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Logical Path
        </button>
        <button
          type="button"
          data-testid="connectivity-mode-power"
          onClick={() => p.setPathMode('power')}
          className={`flex-1 inline-flex items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
            p.pathMode === 'power'
              ? 'bg-amber-950/80 text-amber-200 border border-amber-700/60'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="h-3 w-3" /> Power Tree / Rail Path
        </button>
      </div>

      {p.pathMode === 'power' ? (
        <div className="space-y-1.5">
          <p className="text-slate-400">
            Traces DC power rails across inductors (<span className="font-mono">L/FB</span>), fuses (<span className="font-mono">F</span>), diodes (<span className="font-mono">D</span>), pass transistors (<span className="font-mono">Q</span>), series resistors (<span className="font-mono">R</span>), and regulators (<span className="font-mono">U≤20p</span>) — blocking <span className="font-mono">GND</span>, capacitors, and large digital ICs.
          </p>
          {supplyRails.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-slate-500">
                Detected supply rails ({supplyRails.length}) — click to expand:
              </div>
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pr-0.5">
                {supplyRails.slice(0, 18).map((rail) => {
                  const v = extractNominalVoltage(rail.name);
                  const active = p.pathFrom.trim().toLowerCase() === rail.name.toLowerCase();
                  return (
                    <button
                      key={rail.id}
                      type="button"
                      onClick={() => p.onRunTree(rail.name)}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                        active
                          ? 'border-amber-500 bg-amber-950/80 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-cyan-200 hover:border-amber-600 hover:bg-slate-800'
                      }`}
                      title={`${rail.name}${v !== null ? ` (${v}V)` : ''} · ${rail.fanout} pins · ${rail.viaCount} vias`}
                    >
                      {rail.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-slate-400">
          Find a logical route between pins (<span className="font-mono">U1.3</span>), components
          (<span className="font-mono">U1</span>) or nets. Hops through a component are assumptions, not proven copper.
        </p>
      )}

      {p.xrayActive && p.onShowPlanes && (
        <div className="flex items-center justify-between gap-2 rounded border border-amber-700/50 bg-amber-950/30 px-2.5 py-1.5 text-[10px] text-amber-200">
          <span>X-Ray hides GND/power planes on &gt;24-layer boards.</span>
          <button
            type="button"
            data-testid="connectivity-show-planes"
            onClick={p.onShowPlanes}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-600/70 bg-amber-900/60 px-2 py-0.5 font-medium text-amber-100 hover:bg-amber-800/70"
          >
            <Layers className="h-3 w-3" /> Show Planes
          </button>
        </div>
      )}

      <datalist id="connectivity-path-options">
        {options.map((o) => <option key={o} value={o} />)}
      </datalist>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
        <input data-testid="connectivity-path-from" className={inputCls} value={p.pathFrom}
          onChange={(e) => p.setPathFrom(e.target.value)}
          placeholder={p.pathMode === 'power' ? 'Source rail (e.g. 5V, +3.3V)' : 'From (U1.3)'}
          aria-label="Path start" list="connectivity-path-options" />
        <span className="text-slate-500">→</span>
        <input data-testid="connectivity-path-to" className={inputCls} value={p.pathTo}
          onChange={(e) => p.setPathTo(e.target.value)}
          placeholder={p.pathMode === 'power' ? 'Target rail (e.g. +1.1V)' : 'To (J1.1)'}
          aria-label="Path end" list="connectivity-path-options" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {p.pathMode === 'logical' ? (
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-400"
            title="Deprioritizes intermediate power (+50) and ground (+200) nets; does not exclude them when no cleaner route exists. Endpoint rails are not penalized.">
            <input type="checkbox" checked={p.avoidRails} onChange={(e) => p.setAvoidRails(e.target.checked)} />
            Deprioritize power/ground shortcuts
          </label>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
            <label className="inline-flex items-center gap-1">
              Depth
              <select
                value={p.treeDepth}
                onChange={(e) => p.setTreeDepth(Number(e.target.value))}
                aria-label="Power tree depth"
                className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[10px] text-slate-200"
              >
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
                <option value={5}>5</option>
              </select>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1" title="Show only realistic supply voltage rails containing V (e.g. 1.1V, 1V1, 5V, 3.3V_ENET). Traverses through SW/LX nodes automatically.">
              <input
                type="checkbox"
                checked={p.voltageRailsOnly}
                onChange={(e) => p.setVoltageRailsOnly(e.target.checked)}
                className="h-3 w-3 accent-amber-500"
              />
              Voltage rails only (V)
            </label>
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {p.pathMode === 'power' && (
            <>
              <button
                type="button"
                data-testid="connectivity-power-auto-input"
                className={`${btnCls} border-amber-700/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/70`}
                onClick={p.onAutoInput}
                title="Auto-detect the primary board input rail (connector-attached, highest voltage)"
              >
                <Sparkles className="h-3 w-3" /> Auto Input
              </button>
              <button
                type="button"
                data-testid="connectivity-power-all-domains"
                className={btnCls}
                onClick={p.onRunAllTrees}
                title="Combine all independent voltage supply domains into a full-board overview"
              >
                <Layers className="h-3 w-3" /> All Domains
              </button>
              <button type="button" data-testid="connectivity-power-tree-expand" className={btnCls}
                disabled={!p.pathFrom.trim()} onClick={() => p.onRunTree()}>
                <Network className="h-3 w-3" /> Expand Tree
              </button>
            </>
          )}
          <button type="button" data-testid="connectivity-path-find" className={btnCls}
            disabled={!p.pathFrom.trim() || !p.pathTo.trim()} onClick={p.onRun}>
            <Route className="h-3 w-3" /> Find path
          </button>
        </div>
      </div>

      <RouteOverlayControls {...p} />

      {p.pathMode === 'power' && p.powerTree && (
        <div data-testid="connectivity-power-tree-result" className="rounded border border-amber-800/50 bg-slate-900/90 p-2 space-y-1.5">
          {!p.powerTree.found ? (
            <p className="text-amber-300">{p.powerTree.note}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                <span className="font-semibold text-amber-300">Power Tree: {p.powerTree.rootLabel}</span>
                <span className="text-slate-400">({p.powerTree.nodes.length} rails, {p.powerTree.edges.length} hops)</span>
                <button
                  type="button"
                  data-testid="connectivity-power-tree-enlarge"
                  className={`${btnCls} ml-auto border-amber-700/60 bg-amber-950/60 text-amber-200 hover:bg-amber-900/70`}
                  onClick={p.onExpandModal}
                  title="Open enlarged interactive Power Tree view"
                >
                  <Maximize2 className="h-3 w-3" /> Enlarge
                </button>
                <button
                  type="button"
                  data-testid="connectivity-power-tree-route-toggle"
                  aria-pressed={p.route?.selectionKey === 'power-tree'}
                  className={routeToggleCls(p.route?.selectionKey === 'power-tree')}
                  onClick={() => p.onTogglePowerTreeRoute?.()}
                  title="Sequential 3D route overlay for the whole power tree (worker-resolved copper hops)"
                >
                  <Route className="h-3 w-3" /> 3D Route
                </button>
                <button
                  type="button"
                  data-testid="connectivity-power-tree-highlight-nets"
                  className={btnCls}
                  onClick={() => p.onHighlightNets(p.powerTree!.nodes.map((n) => n.netId))}
                  title="Highlight every rail net in 3D (no sequential route)"
                >
                  <Highlighter className="h-3 w-3" /> Highlight nets
                </button>
                <button
                  type="button"
                  className={btnCls}
                  onClick={() => p.onCopy(serializePowerTreeReport(p.graph, p.powerTree!, { redact: p.redact, removedRefDes: p.removedRefDes, jumperCount: p.jumperCount, scenarioName: p.scenarioName }))}
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
                <button
                  type="button"
                  className={btnCls}
                  onClick={() => {
                    const stem = p.redact ? 'power-tree' : safeFileStem(p.powerTree!.rootLabel || 'power-tree');
                    downloadTextFile(
                      serializePowerTreeCsv(p.graph, p.powerTree!, { redact: p.redact, removedRefDes: p.removedRefDes, jumperCount: p.jumperCount, scenarioName: p.scenarioName }),
                      `${stem}-rails.csv`,
                      'text/csv;charset=utf-8',
                      { policy: { redacted: Boolean(p.redact), classification: 'Internal' } },
                    );
                  }}
                >
                  <Download className="h-3 w-3" /> CSV
                </button>
                <button
                  type="button"
                  className={btnCls}
                  onClick={() => {
                    const stem = p.redact ? 'power-tree' : safeFileStem(p.powerTree!.rootLabel || 'power-tree');
                    downloadTextFile(
                      serializePowerTreeJson(p.graph, p.powerTree!, { redact: p.redact, removedRefDes: p.removedRefDes, jumperCount: p.jumperCount, scenarioName: p.scenarioName }),
                      `${stem}-tree.json`,
                      'application/json',
                      { policy: { redacted: Boolean(p.redact), classification: 'Internal' } },
                    );
                  }}
                >
                  <Download className="h-3 w-3" /> JSON
                </button>
              </div>
              {p.powerTree.nodes.length > 1 && (() => {
                const nodes = p.powerTree!.nodes;
                const edges = p.powerTree!.edges;
                const byDepth = new Map<number, typeof nodes>();
                for (const n of nodes) {
                  const arr = byDepth.get(n.depth) ?? [];
                  arr.push(n);
                  byDepth.set(n.depth, arr);
                }
                const maxRows = Math.max(1, ...Array.from(byDepth.values()).map((a) => a.length));
                const colW = 148;
                const rowH = 44;
                const nodeW = 104;
                const nodeH = 28;
                const svgW = Math.max(280, (p.powerTree!.maxDepth + 1) * colW + 24);
                const svgH = Math.max(76, maxRows * rowH + 16);
                const pos = new Map<string, { x: number; y: number }>();
                for (const [d, list] of byDepth.entries()) {
                  const startY = (svgH - list.length * rowH) / 2 + (rowH - nodeH) / 2;
                  list.forEach((n, idx) => {
                    pos.set(n.netId, { x: 12 + d * colW, y: startY + idx * rowH });
                  });
                }
                return (
                  <div className="overflow-x-auto rounded border border-slate-800 bg-slate-950/90 p-1">
                    <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="block text-[10px]">
                      {edges.map((e, idx) => {
                        const a = pos.get(e.fromNetId);
                        const b = pos.get(e.toNetId);
                        if (!a || !b) return null;
                        const x1 = a.x + nodeW;
                        const y1 = a.y + nodeH / 2;
                        const x2 = b.x;
                        const y2 = b.y + nodeH / 2;
                        const mx = (x1 + x2) / 2;
                        return (
                          <g key={`${e.fromNetId}-${e.toNetId}-${idx}`}>
                            <path
                              d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                              fill="none"
                              stroke={e.viaJumperLabel ? '#e879f9' : '#f59e0b'}
                              strokeDasharray={e.viaJumperLabel ? '5 3' : undefined}
                              strokeOpacity={0.65}
                              strokeWidth={1.6}
                            />
                            {(() => {
                              const pill = powerTreePillSegments(e, 22);
                              const truncated = pill.label !== [...e.viaComponents.map((c) => c.refDes), ...(e.viaJumperLabels?.length ? e.viaJumperLabels : e.viaJumperLabel ? [e.viaJumperLabel] : []).map((label) => `${label} (jumper)`)].join(' → ');
                              return (
                                <text
                                  x={mx}
                                  y={(y1 + y2) / 2 - 4}
                                  textAnchor="middle"
                                  fill="#fcd34d"
                                  fontSize="9"
                                  fontFamily="monospace"
                                >
                                  <title>{pill.title}</title>
                                  {truncated ? (
                                    <tspan
                                      className="cursor-pointer"
                                      onClick={() => e.componentId && p.onStep('component', e.componentId, e.refDes)}
                                    >
                                      {pill.label}
                                    </tspan>
                                  ) : e.viaComponents.map((c, ci) => (
                                    <tspan key={`${c.componentId}-${ci}`}>
                                      {ci > 0 ? ' → ' : ''}
                                      <tspan
                                        className="cursor-pointer"
                                        onClick={() => p.onStep('component', c.componentId, c.refDes)}
                                      >
                                        {c.refDes}
                                      </tspan>
                                    </tspan>
                                  ))}
                                  {!truncated && e.viaJumperLabel && (
                                    <tspan fill="#f0abfc">{e.viaComponents.length > 0 ? ' → ' : ''}{(e.viaJumperLabels?.length ? e.viaJumperLabels : [e.viaJumperLabel]).map((label) => `${label} (jumper)`).join(' → ')}</tspan>
                                  )}
                                  </text>
                              );
                            })()}
                          </g>
                        );
                      })}
                      {nodes.map((n) => {
                        const pt = pos.get(n.netId);
                        if (!pt) return null;
                        return (
                          <g
                            key={n.netId}
                            className="cursor-pointer"
                            onClick={() => p.onStep('net', n.netId, n.netName)}
                          >
                            <rect
                              x={pt.x}
                              y={pt.y}
                              width={nodeW}
                              height={nodeH}
                              rx={5}
                              fill={n.depth === 0 ? '#451a03' : '#083344'}
                              stroke={n.depth === 0 ? '#f59e0b' : '#22d3ee'}
                              strokeWidth={1.2}
                            />
                            <text
                              x={pt.x + nodeW / 2}
                              y={pt.y + 12}
                              textAnchor="middle"
                              fill="#f8fafc"
                              fontSize="9.5"
                              fontWeight="600"
                              fontFamily="monospace"
                            >
                              {n.netName.length > 13 ? `${n.netName.slice(0, 12)}…` : n.netName}
                            </text>
                            <text
                              x={pt.x + nodeW / 2}
                              y={pt.y + 23}
                              textAnchor="middle"
                              fill="#94a3b8"
                              fontSize="8"
                            >
                              {n.pinCount}p · {n.viaCount}v
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}
              <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                {p.powerTree.nodes.map((node) => (
                  <div
                    key={node.netId}
                    style={{ marginLeft: `${node.depth * 12}px` }}
                    className="rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[11px]"
                  >
                    {(() => {
                      const incoming = p.powerTree!.edges
                        .map((e, edgeIndex) => ({ e, edgeIndex }))
                        .filter(({ e }) => e.toNetId === node.netId);
                      if (incoming.length === 0) return null;
                      return (
                        <div className="space-y-0.5">
                          {incoming.slice(0, 24).map(({ e, edgeIndex }) => (
                            <div key={`${e.fromNetId}-${edgeIndex}`} className="flex flex-wrap items-center gap-1">
                              <span className="font-mono text-[10px] text-slate-400">
                                {p.powerTree!.nodes.find((n) => n.netId === e.fromNetId)?.netName ?? ''} -[
                              </span>
                              <PowerTreeChainButtons edge={e} onStep={p.onStep} trailingArrow={false} />
                              <span className="font-mono text-[10px] text-slate-400">]-&gt; {node.netName}</span>
                              <button
                                type="button"
                                data-testid="connectivity-power-edge-route-toggle"
                                data-edge-index={edgeIndex}
                                data-edge-chain={e.viaComponents.map((c) => c.refDes).join('->')}
                                aria-pressed={p.route?.selectionKey === `power-edge:${edgeIndex}`}
                                className={routeToggleCls(p.route?.selectionKey === `power-edge:${edgeIndex}`)}
                                onClick={() => p.onTogglePowerEdgeRoute?.(edgeIndex)}
                                title="Sequential 3D route overlay for this power-tree edge only"
                              >
                                <Route className="h-3 w-3" /> 3D Route
                              </button>
                            </div>
                          ))}
                          {incoming.length > 24 && (
                            <div className="text-[10px] text-slate-500">
                              +{incoming.length - 24} more parallel edge(s) not listed
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <div className="flex flex-wrap items-center gap-1">
                      {node.viaComponentRef && !p.powerTree!.edges.some((e) => e.toNetId === node.netId) && (
                        <>
                          <button
                            type="button"
                            onClick={() => node.viaComponentId && p.onStep('component', node.viaComponentId, node.viaComponentRef!)}
                            className="rounded border border-amber-700/60 bg-amber-950/60 px-1 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amber-900/70"
                            title={`${node.viaComponentRole ?? 'power element'}${node.viaComponentPart ? ` · ${node.viaComponentPart}` : ''}`}
                          >
                            {node.viaComponentRef}
                          </button>
                          <span className="text-[10px] text-slate-500">({node.viaComponentRole}) →</span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => p.onStep('net', node.netId, node.netName)}
                        className="rounded border border-cyan-800 bg-cyan-950 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 hover:bg-cyan-900/70"
                      >
                        {node.netName}
                      </button>
                      <span className="text-[10px] text-slate-400">
                        {node.pinCount}p · {node.viaCount}v{node.layers.length ? ` · ${node.layers.slice(0, 3).join('/')}` : ''}
                      </span>
                      {node.estimated && (
                        <span data-testid="power-tree-estimated-badge"
                          className="rounded border border-fuchsia-600/70 bg-fuchsia-950/60 px-1 py-px font-mono text-[9px] text-fuchsia-200"
                          title={`Estimated energization${node.viaJumperLabel ? ` via white-wire jumper ${node.viaJumperLabel}` : ''}${node.islandUnknown ? '; copper-island membership unknown' : ''} — not as-built`}>
                          estimated{node.viaJumperLabel ? ` via ${node.viaJumperLabel}` : ''}{node.islandUnknown ? ' · island unknown' : ''}
                        </span>
                      )}
                    </div>
                    {node.loadComponents.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                        <span>Loads:</span>
                        {node.loadComponents.slice(0, 6).map((load) => (
                          <button
                            key={load.id}
                            type="button"
                            onClick={() => p.onStep('component', load.id, load.refDes)}
                            className="rounded border border-slate-700 bg-slate-800/80 px-1 font-mono text-[10px] text-slate-300 hover:border-cyan-600"
                            title={`${load.partNumber} (${load.pinCount} pins)`}
                          >
                            {load.refDes}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">{p.powerTree.note}</p>
            </>
          )}
        </div>
      )}

      <div data-testid="connectivity-path-result" className="space-y-2">
        {p.results.length === 0 && <p className="text-slate-500">No path computed yet.</p>}
        {p.results.map((result, i) => (
          <div key={i} className="rounded border border-slate-800 bg-slate-900/80 p-2">
            {!result.found ? (
              <p className="text-amber-300">{result.note}</p>
            ) : (
              <>
                <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-200">{i === 0 ? 'Best path' : `Alternate ${i}`}</span>
                  <span>{result.hops} hops · cost {result.cost.toFixed(1)}</span>
                  <span>{result.physical.layers.join(', ') || 'layers unknown'} · {result.physical.viaCount} vias · {result.physical.copperLengthMm.toFixed(1)}mm copper{result.physical.estimated ? ' (est.)' : ''}</span>
                  {result.physical.manhattanMm !== null && <span>Manhattan {result.physical.manhattanMm.toFixed(1)}mm</span>}
                  {result.shortcutNets.map((n) => (
                    <span key={n} data-testid="path-shortcut-badge"
                      className="rounded border border-amber-600/70 bg-amber-950/70 px-1.5 py-0.5 font-medium text-amber-200"
                      title="Intermediate power/ground net crossed (endpoint rails excluded)">
                      ⚠ Uses {n} shortcut
                    </span>
                  ))}
                  {(result.multiPinIcComponents ?? []).map((c) => (
                    <span key={c} data-testid="path-multipin-ic-badge"
                      className="rounded border border-amber-600/70 bg-amber-950/70 px-1.5 py-0.5 font-medium text-amber-200"
                      title="Path crosses this multi-pin IC internally between rails; that internal connection is assumed, not proven copper">
                      ⚠ Dual-rail IC hop: {c} — verify internally connected
                    </span>
                  ))}
                  {(result.virtualJumperLabels ?? []).map((label) => (
                    <span key={label} data-testid="path-jumper-badge"
                      className="rounded border border-fuchsia-600/70 bg-fuchsia-950/60 px-1 py-px font-mono text-[9px] text-fuchsia-200"
                      title="White-wire what-if jumper hop — estimated, not as-built copper">
                      ⤳ {label} what-if jumper (estimated)
                    </span>
                  ))}
                  {result.capacitorComponents.map((c) => (
                    <span key={c} data-testid="path-capacitor-badge"
                      className="rounded border border-amber-600/70 bg-amber-950/70 px-1.5 py-0.5 font-medium text-amber-200"
                      title="Capacitor blocks DC; this is not a DC connection">
                      ⚠ Crosses capacitor {c} — not DC
                    </span>
                  ))}
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="connectivity-logical-route-toggle"
                      data-route-index={i}
                      aria-pressed={p.route?.selectionKey === `logical:${i}`}
                      className={routeToggleCls(p.route?.selectionKey === `logical:${i}`)}
                      onClick={() => p.onToggleLogicalRoute?.(i)}
                      title="Sequential 3D route overlay for this path (worker-resolved copper hops)"
                    >
                      <Route className="h-3 w-3" /> 3D Route
                    </button>
                    {result.netIds.length > 0 && (
                      <button type="button" className={btnCls}
                        data-testid="connectivity-path-highlight-nets"
                        onClick={() => p.onHighlightNets(result.netIds, result.componentIds[0])}
                        title="Highlight every net on this path in 3D (no sequential route)">
                        <Highlighter className="h-3 w-3" /> Highlight nets
                      </button>
                    )}
                    <button type="button" className={btnCls}
                      onClick={() => p.onCopy(formatPathReport(result, p.pathFrom, p.pathTo))}>
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {result.steps.map((step, j) => (
                    <span key={`${step.kind}-${step.id}-${j}`} className="inline-flex items-center gap-1">
                      {j > 0 && <span className={step.confidence === 'heuristic' ? 'text-amber-400' : 'text-slate-600'} title={step.via}>→</span>}
                      <button type="button"
                        className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                          step.kind === 'net'
                            ? 'border-cyan-800 bg-cyan-950 text-cyan-200'
                            : step.kind === 'component'
                              ? 'border-slate-600 bg-slate-800 text-slate-100'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                        data-testid="connectivity-path-step"
                        data-step-index={j}
                        title={`${step.kind} · arrived via ${step.via} (${step.confidence}) — ${p.route?.selectionKey === `logical:${i}` ? 'hover highlights the 3D route leg, click focuses the camera' : 'click to cross-probe'}`}
                        onMouseEnter={() => p.onPathStepHover?.(i, j)}
                        onMouseLeave={() => p.onPathStepHover?.(i, null)}
                        onClick={() => {
                          if (p.route?.selectionKey === `logical:${i}` && p.onPathStepClick) {
                            p.onPathStepClick(i, j);
                          } else {
                            p.onStep(step.kind, step.id, step.label);
                          }
                        }}>
                        {step.label}
                      </button>
                    </span>
                  ))}
                </div>
                <p className="mt-1 text-[10px] text-slate-500">{result.note}</p>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
