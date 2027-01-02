import { recordRender } from '../../utils/renderPerf';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowLeftRight, ChevronDown, ChevronRight,
  ClipboardPlus, Copy, Download, MapPin, Route, Search,
} from 'lucide-react';
import type { GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  copyResultToast, copyToClipboard, downloadTextFile, safeFileStem,
} from '../../utils/exportPipeline';
import type { CopperPathMetric, PinToPinMetrics } from './copperPathGraph';
import {
  analyzeSignals,
  compareNetPair,
  formatResistance,
  serializePlaneCrossingsCsv,
  type DiffPairSkew,
  type PlaneSplitCrossing,
  type SignalAnalysisResult,
} from './signalAnalyzer';
import {
  confidenceLabel,
  electricalLabel,
  pathLayers,
  pathViaCount,
  pinRefLabel,
  serializeDiffPairSummary,
  serializePinPathSummary,
  serializeSignalReportCsvExtended,
  serializeSignalReportJson,
} from './signalExport';
import { formatReferenceSides } from './returnPath';
import {
  distinctPlaneHops, planeHopKey, PLANE_HOP_LEGEND_LABEL,
} from './planeFill';
import type { PlanePeekControls } from './planePeek';
import { PlanePeekChip } from './PlanePeekChip';
import { useViewerStore } from '../../state/viewerStore';
import {
  buildCopperPathOverlayData, copperPathLayerColor,
  COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
  type CopperPathOverlayData, type CopperPathOverlayDepthMode,
  type CopperPathOverlayHover, type CopperPathOverlayPickRequest,
} from './CopperPathOverlay';
import { sharedSignalsWorkerClient } from './signalsWorkerClient';
import {
  SignalsRequestTracker,
  type DiffPairEndpoints,
  type DiffPairPathResult,
  type PinPathQueryResult,
  type QueryTiming,
  type SignalsBoardStamp,
  type SignalsRequestKind,
  type SignalsWorkerRequest,
  type SignalsWorkerResponse,
} from './signalsWorkerCore';

export interface SignalPathPanelProps {
  boardName: string;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: NetSummary[];
  pins: PinSummary[];
  geometryIndex: GeometryIndex | null;
  onHighlightAndFocusNet: (netId: string, netName: string) => void;
  onFocusCrossing?: (netId: string, netName: string, xMm: number, yMm: number, refPlaneLayer: string) => void;
  onCrossingsChange?: (crossings: PlaneSplitCrossing[]) => void;
  showCrossingPins?: boolean;
  onToggleCrossingPins?: (on: boolean) => void;
  onCreateCrossingFinding?: (crossing: PlaneSplitCrossing) => void;
  onIsolateLayer?: (layerName: string) => void;
  onSliceAtCrossing?: (crossing: PlaneSplitCrossing) => void;
  onToast: (msg: string) => void;
  onCopperPathOverlayChange?: (data: CopperPathOverlayData | null) => void;
  /** Reverse 3D pick of a copper-path leg/hop (App token). */
  overlayPick?: CopperPathOverlayPickRequest | null;
  /** Highlight a net without moving the camera (reverse-pick cross-probe). */
  onHighlightNet?: (netId: string, netName: string) => void;
  /** Select a pin/component without moving the camera. */
  onSelectElement?: (id: string) => void;
  /** App overlay slot occupant at mount: when another overlay (route /
   *  copper island) owns the slot, the pin overlay starts off instead
   *  of silently replacing it; toggling it on takes the slot. */
  activeOverlayKind?: 'copper-island' | 'copper-path' | 'route' | null;
  /** Opt-in plane Peek controls (App-owned). */
  planePeek?: PlanePeekControls | null;
}

type SortKey = 'length' | 'resistance' | 'delay' | 'vias' | 'name';

const EMPTY_RESULT: SignalAnalysisResult = {
  nets: [],
  diffPairs: [],
  planeCrossings: [],
  totalTraceLengthMm: 0,
  totalVias: 0,
  isEstimated: false,
};

/** Diff pairs analyzed per board/options change (shown pairs only). */
const MAX_DIFF_PAIRS_ANALYZED = 6;
/** Options rendered per searchable select (search narrows the rest). */
const MAX_SELECT_OPTIONS = 100;
const MAX_HOPS_SHOWN = 200;
const EMPTY_ENDPOINTS: ReadonlyMap<string, DiffPairEndpoints> = new Map();

interface PinOption {
  /** `${componentRef}\0${pin}` — unambiguous even if refs contain dots. */
  key: string;
  componentRef: string;
  pin: string;
  label: string;
  layers: string[];
  x: number;
  y: number;
}

function pinKey(componentRef: string, pin: string): string {
  return `${componentRef}\u0000${pin}`;
}

function pinOptionFromKey(key: string): { componentRef: string; pin: string } {
  const idx = key.indexOf('\u0000');
  return idx < 0
    ? { componentRef: key, pin: '' }
    : { componentRef: key.slice(0, idx), pin: key.slice(idx + 1) };
}

const naturalCompare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Distinct component pins per net (lowercase net name -> sorted pins). */
function buildPinsByNet(geometry: IpcBoardGeometry | null): Map<string, PinOption[]> {
  const byNet = new Map<string, Map<string, PinOption>>();
  if (!geometry) return new Map();
  for (const pad of geometry.pads) {
    if (!pad.componentRef || !pad.pin || !pad.net) continue;
    const netKey = pad.net.toLowerCase();
    let pins = byNet.get(netKey);
    if (!pins) byNet.set(netKey, pins = new Map());
    const key = pinKey(pad.componentRef, pad.pin);
    const existing = pins.get(key);
    if (existing) {
      if (!existing.layers.includes(pad.layerName)) existing.layers.push(pad.layerName);
    } else {
      pins.set(key, {
        key,
        componentRef: pad.componentRef,
        pin: pad.pin,
        label: `${pad.componentRef}.${pad.pin}`,
        layers: [pad.layerName],
        x: pad.x,
        y: pad.y,
      });
    }
  }
  return new Map(
    [...byNet].map(([net, pins]) => [
      net,
      [...pins.values()].sort((a, b) => naturalCompare(a.label, b.label)),
    ]),
  );
}

function filterOptions<T extends { label: string }>(
  options: readonly T[],
  search: string,
  selectedLabel: string | undefined,
): { shown: T[]; total: number } {
  const q = search.trim().toLowerCase();
  const matched = q
    ? options.filter((o) => o.label.toLowerCase().includes(q))
    : [...options];
  const shown = matched.slice(0, MAX_SELECT_OPTIONS);
  // Keep the current selection selectable even when filtered/capped out.
  if (selectedLabel && !shown.some((o) => o.label === selectedLabel)) {
    const sel = options.find((o) => o.label === selectedLabel);
    if (sel) shown.unshift(sel);
  }
  return { shown, total: matched.length };
}

function timingText(t: QueryTiming): string {
  return `${t.tier} tier · ${t.segmentCount} seg · build ${t.buildMs.toFixed(2)} ms`
    + ` · query ${t.queryMs.toFixed(2)} ms`
    + (t.cacheHit ? ' · topology cache hit' : '')
    + (t.budgetMs !== null ? ` · budget ${t.budgetMs} ms` : ' · on-demand (no budget)');
}

function ConfidenceBadge({ path }: { path: PinToPinMetrics }) {
  const cls = path.confidence === 'exact'
    ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
    : path.confidence === 'pour'
      ? 'border-amber-500/50 bg-amber-950/50 text-amber-200'
      : 'border-red-500/50 bg-red-950/50 text-red-200';
  return (
    <span
      data-testid="signal-pin-confidence"
      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${cls}`}
      title="Length confidence is about copper topology only; electrical estimation is badged separately."
    >
      {confidenceLabel(path.confidence)}
    </span>
  );
}

function ReturnPathBadge({ path }: { path: PinToPinMetrics }) {
  const rp = path.returnPath;
  if (!rp) return null;
  const sev = rp.summary.worstSeverity;
  const cls = sev === 'severe'
    ? 'border-red-500/50 bg-red-950/50 text-red-200'
    : sev === 'warning'
      ? 'border-amber-500/50 bg-amber-950/50 text-amber-200'
      : sev === 'info'
        ? 'border-slate-600 bg-slate-900 text-slate-300'
        : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200';
  const cov = rp.summary.minCoveragePct;
  const worstHop = rp.hops.find((h) => h.hopIndex === rp.summary.worstHopIndex);
  const sidesLabel = (worstHop?.referenceSides?.filter(
    (side) => side.coveragePct !== null,
  ).length ?? 0) > 1
    ? ` (${formatReferenceSides(worstHop!.referenceSides)})` : '';
  const label = cov !== null
    ? `Return: ${cov.toFixed(0)}% ref coverage${sidesLabel}`
      + (rp.summary.worstGapMm > 0
        ? ` · gap ${rp.summary.worstGapMm.toFixed(2)} mm` : '')
      + (rp.summary.referenceTransitionCount > 0
        ? ` · ${rp.summary.referenceTransitionCount} ref transition(s)` : '')
    : `Return: ${sev === 'na' ? 'n/a' : 'no adjacent reference'}`;
  return (
    <span
      data-testid="signal-pin-return-path"
      data-severity={sev}
      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${cls}`}
      title={rp.diagnostics.join('; ')
        || 'Reference-plane coverage sampled along each hop centreline.'}
    >
      {label}{rp.summary.estimated ? ' (est.)' : ''}
    </span>
  );
}

function ElectricalBadge({ estimated }: { estimated: boolean }) {
  return (
    <span
      data-testid="signal-pin-electrical"
      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
        estimated
          ? 'border-amber-500/50 bg-amber-950/40 text-amber-200'
          : 'border-slate-600 bg-slate-900 text-slate-300'
      }`}
      title={estimated
        ? 'R/delay used a fallback (default Er/copper, assumed via span/z, or pour hop).'
        : 'R/delay derived from stackup copper/Er for every hop.'}
    >
      {electricalLabel(estimated)}
    </span>
  );
}

interface SearchableSelectProps {
  label: string;
  testId: string;
  searchTestId: string;
  value: string;
  search: string;
  onSearch: (v: string) => void;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  disabled?: boolean;
}

function SearchableSelect({
  label, testId, searchTestId, value, search, onSearch, onChange, options, placeholder, disabled,
}: SearchableSelectProps) {
  const selected = options.find((o) => o.value === value);
  const { shown, total } = filterOptions(options, search, selected?.label);
  return (
    <label className="flex min-w-0 flex-col gap-0.5 text-[10px] text-slate-400">
      <span>{label}</span>
      <input
        type="search"
        data-testid={searchTestId}
        aria-label={`Search ${label}`}
        value={search}
        disabled={disabled}
        onChange={(e) => onSearch(e.target.value)}
        placeholder={`Search ${placeholder}…`}
        className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-100 disabled:opacity-40"
      />
      <select
        data-testid={testId}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-100 disabled:opacity-40"
      >
        <option value="">{placeholder}…</option>
        {shown.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      {total > shown.length && (
        <span className="text-[9px] text-slate-500">
          {shown.length} of {total} shown — search to narrow
        </span>
      )}
    </label>
  );
}

export function SignalPathPanel({
  boardName,
  ipcGeometry,
  ipcStackup,
  nets,
  pins,
  geometryIndex,
  onHighlightAndFocusNet,
  onFocusCrossing,
  onCrossingsChange,
  showCrossingPins = false,
  onToggleCrossingPins,
  onCreateCrossingFinding,
  onIsolateLayer,
  onSliceAtCrossing,
  onToast,
  onCopperPathOverlayChange,
  activeOverlayKind = null,
  overlayPick = null,
  onHighlightNet,
  onSelectElement,
  planePeek = null,
}: SignalPathPanelProps) {
  recordRender('SignalPathPanel');
  const [defaultCopperOz, setDefaultCopperOz] = useState(1);
  const [defaultEr, setDefaultEr] = useState(4.2);
  const [temperatureC, setTemperatureC] = useState(25);
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('length');
  const [expandedNetId, setExpandedNetId] = useState<string | null>(null);
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');
  const [activeCrossingIdx, setActiveCrossingIdx] = useState<number>(-1);
  const [result, setResult] = useState<SignalAnalysisResult>(EMPTY_RESULT);

  // Pin-to-pin card state.
  const [pinNetName, setPinNetName] = useState('');
  const [pinFromKey, setPinFromKey] = useState('');
  const [pinToKey, setPinToKey] = useState('');
  const [pinMetric, setPinMetric] = useState<CopperPathMetric>('length');
  const [netSearch, setNetSearch] = useState('');
  const [fromSearch, setFromSearch] = useState('');
  const [toSearch, setToSearch] = useState('');
  const [pinQuery, setPinQuery] = useState<{
    key: string; result: PinPathQueryResult | null; error: string | null; loading: boolean;
  }>({ key: '', result: null, error: null, loading: false });

  const [pinOverlayOn, setPinOverlayOn] = useState(
    activeOverlayKind === null || activeOverlayKind === 'copper-path',
  );
  const [overlayDepthMode, setOverlayDepthMode] =
    useState<CopperPathOverlayDepthMode>(COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE);
  const [diffOverlayPairKey, setDiffOverlayPairKey] = useState<string | null>(null);
  const [overlayHover, setOverlayHover] = useState<CopperPathOverlayHover | null>(null);

  // Diff-pair state: completed analyses, explicit endpoint overrides and
  // the ambiguous-endpoint picker drafts, all keyed by pairKey.
  const [diffPaths, setDiffPaths] = useState<ReadonlyMap<string, DiffPairPathResult>>(new Map());
  const [diffErrors, setDiffErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [diffLoading, setDiffLoading] = useState(false);
  // Overrides/drafts are scoped to a board stamp so endpoints picked on
  // one board can never leak into another board with the same pair key.
  const [diffOverridesState, setDiffOverridesState] = useState<{
    stampKey: string; entries: ReadonlyMap<string, DiffPairEndpoints>;
  }>({ stampKey: '', entries: new Map() });
  const [diffDraftsState, setDiffDraftsState] = useState<{
    stampKey: string; entries: ReadonlyMap<string, DiffPairEndpoints>;
  }>({ stampKey: '', entries: new Map() });

  const trackerRef = useRef(new SignalsRequestTracker());
  const sessionId = useViewerStore((s) => s.session.id);
  const contentHash = useViewerStore((s) => s.session.contentHash);
  // Captured board identity for every export/copy below: the export
  // pipeline aborts when it no longer matches the active board, so a
  // stale panel can never download under another board's identity.
  const boardSha256 = useViewerStore((s) => s.boardSha256);
  const sourceSha256 = boardSha256 || null;
  // Shared client mints the stamp so geometryVersion agrees with the
  // Connectivity route overlay (same worker, same topology cache).
  const stamp = useMemo<SignalsBoardStamp>(
    () => sharedSignalsWorkerClient().stampFor(sessionId, contentHash, ipcGeometry),
    [contentHash, ipcGeometry, sessionId],
  );
  const stampRef = useRef(stamp);
  stampRef.current = stamp;
  const stampKey = `${stamp.sessionId}|${stamp.contentHash ?? ''}|${stamp.geometryVersion}`;
  const diffOverrides = diffOverridesState.stampKey === stampKey
    ? diffOverridesState.entries : EMPTY_ENDPOINTS;
  const diffDrafts = diffDraftsState.stampKey === stampKey
    ? diffDraftsState.entries : EMPTY_ENDPOINTS;

  const options = useMemo(
    () => ({ defaultCopperOz, defaultEr, temperatureC }),
    [defaultCopperOz, defaultEr, temperatureC],
  );
  const hasTraces = Boolean(ipcGeometry && ipcGeometry.traces.length > 0);

  useEffect(() => {
    onCrossingsChange?.(result.planeCrossings);
  }, [onCrossingsChange, result.planeCrossings]);

  // Panel unmount (tab switch) ends Peek with layer restore; the
  // ref keeps the cleanup on the latest controls without re-running.
  const planePeekRef = useRef(planePeek);
  planePeekRef.current = planePeek;
  useEffect(() => () => {
    planePeekRef.current?.onClear();
  }, []);

  // No worker teardown on unmount: the shared client (and its
  // queryPinPath topology cache) outlives tab switches.

  /**
   * Post one request through the shared signals-worker client and
   * resolve with its response, or null when the stale guard drops it
   * (superseded request or board changed). The client falls back to a
   * shared in-process core when the Worker cannot run (e.g. some
   * file:// contexts), injecting the geometry the worker would have
   * retained.
   */
  const sendRequest = useCallback((
    kind: SignalsRequestKind,
    build: (requestId: number, stamp: SignalsBoardStamp) => SignalsWorkerRequest,
  ): Promise<SignalsWorkerResponse | null> => {
    // Tracker ids are panel-local latest-per-kind tokens; the client
    // assigns the wire requestId, so remap on the way out and back.
    const trackerId = trackerRef.current.next(kind);
    return sharedSignalsWorkerClient().send(
      (requestId) => build(requestId, stampRef.current),
      {
        fallbackGeometry: ipcGeometry,
        fallbackStackup: ipcStackup,
        accept: (response) => trackerRef.current.accept(
          { ...response, requestId: trackerId }, stampRef.current,
        ),
      },
    );
  }, [ipcGeometry, ipcStackup]);

  // Board summary (analyzeAll). Declared before the pin/diff effects so
  // its message reaches the worker first and retains the board context
  // the on-demand queries reuse.
  useEffect(() => {
    if (!hasTraces) {
      setResult(analyzeSignals(ipcGeometry, ipcStackup, nets, pins, geometryIndex, options));
      return;
    }
    let cancelled = false;
    void sendRequest('analyzeAll', (requestId, reqStamp) => ({
      kind: 'analyzeAll', requestId, stamp: reqStamp,
      ipcGeometry, ipcStackup, nets, pins, options,
    })).then((response) => {
      if (cancelled || !response) return;
      if (response.kind === 'analyzeAll' && response.result) setResult(response.result);
      else setResult(analyzeSignals(ipcGeometry, ipcStackup, nets, pins, null, options));
    });
    return () => { cancelled = true; };
  }, [geometryIndex, hasTraces, ipcGeometry, ipcStackup, nets, options, pins, sendRequest, stamp]);

  const pinsByNet = useMemo(() => buildPinsByNet(ipcGeometry), [ipcGeometry]);
  const totalByNet = useMemo(
    () => new Map(result.nets.map((n) => [n.netName.toLowerCase(), n])),
    [result.nets],
  );
  /** Nets with at least two component pins, longest total copper first. */
  const pinNets = useMemo(() => {
    const canonical = new Map<string, string>();
    for (const pad of ipcGeometry?.pads ?? []) {
      if (pad.net && !canonical.has(pad.net.toLowerCase())) {
        canonical.set(pad.net.toLowerCase(), pad.net);
      }
    }
    return [...pinsByNet.entries()]
      .filter(([, list]) => list.length >= 2)
      .map(([key, list]) => ({
        name: totalByNet.get(key)?.netName ?? canonical.get(key) ?? key,
        pinCount: list.length,
        totalLengthMm: totalByNet.get(key)?.totalLengthMm ?? 0,
      }))
      .sort((a, b) => b.totalLengthMm - a.totalLengthMm || naturalCompare(a.name, b.name));
  }, [ipcGeometry, pinsByNet, totalByNet]);

  const pinOptions = useMemo(
    () => pinsByNet.get(pinNetName.toLowerCase()) ?? [],
    [pinNetName, pinsByNet],
  );

  // Keep net/from/to selections valid for the current board, defaulting
  // to the longest net and its first two pins on different components.
  useEffect(() => {
    if (pinNets.length === 0) {
      if (pinNetName) { setPinNetName(''); setPinFromKey(''); setPinToKey(''); }
      return;
    }
    const net = pinNets.find((n) => n.name.toLowerCase() === pinNetName.toLowerCase())
      ?? pinNets[0];
    if (net.name !== pinNetName) setPinNetName(net.name);
    const list = pinsByNet.get(net.name.toLowerCase()) ?? [];
    const from = list.find((p) => p.key === pinFromKey) ?? list[0];
    const to = list.find((p) => p.key === pinToKey && p.key !== from?.key)
      ?? list.find((p) => p.key !== from?.key && p.componentRef !== from?.componentRef)
      ?? list.find((p) => p.key !== from?.key);
    if (from && from.key !== pinFromKey) setPinFromKey(from.key);
    if (to && to.key !== pinToKey) setPinToKey(to.key);
  }, [pinFromKey, pinNetName, pinNets, pinToKey, pinsByNet]);

  const pinQueryKey = pinNetName && pinFromKey && pinToKey && pinFromKey !== pinToKey
    ? [pinNetName, pinFromKey, pinToKey, pinMetric,
      options.defaultCopperOz, options.defaultEr, options.temperatureC,
      stamp.sessionId, stamp.contentHash ?? '', stamp.geometryVersion].join('|')
    : '';

  // Live pin-to-pin query (debounced; stale responses dropped by the
  // tracker + generation guard).
  useEffect(() => {
    if (!pinQueryKey || !hasTraces) {
      setPinQuery({ key: '', result: null, error: null, loading: false });
      return;
    }
    let cancelled = false;
    setPinQuery((prev) => ({ ...prev, key: pinQueryKey, error: null, loading: true }));
    const timer = setTimeout(() => {
      void sendRequest('queryPinPath', (requestId, reqStamp) => ({
        kind: 'queryPinPath', requestId, stamp: reqStamp,
        netName: pinNetName,
        fromPin: pinOptionFromKey(pinFromKey),
        toPin: pinOptionFromKey(pinToKey),
        metric: pinMetric,
        options: { ...options, stackup: ipcStackup },
      })).then((response) => {
        if (cancelled) return;
        if (!response) return; // stale: a newer query owns the card
        if (response.kind === 'queryPinPath' && response.result) {
          setPinQuery({ key: pinQueryKey, result: response.result, error: null, loading: false });
        } else {
          setPinQuery({
            key: pinQueryKey, result: null,
            error: response.error ?? 'Pin-to-pin query failed.', loading: false,
          });
        }
      });
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [hasTraces, ipcStackup, options, pinFromKey, pinMetric, pinNetName, pinQueryKey, pinToKey, sendRequest]);

  const shownPairs = useMemo(
    () => result.diffPairs.slice(0, MAX_DIFF_PAIRS_ANALYZED),
    [result.diffPairs],
  );

  // Analyze each shown diff pair through the worker, sequentially
  // (bounded: at most MAX_DIFF_PAIRS_ANALYZED, one in flight, so the
  // per-kind stale guard stays exact). Overrides re-run the same loop.
  useEffect(() => {
    if (!hasTraces || shownPairs.length === 0) {
      setDiffPaths(new Map());
      setDiffErrors(new Map());
      setDiffLoading(false);
      return;
    }
    let cancelled = false;
    setDiffPaths(new Map());
    setDiffErrors(new Map());
    setDiffLoading(true);
    void (async () => {
      for (const pair of shownPairs) {
        if (cancelled) return;
        const overrides = diffOverrides.get(pair.pairKey);
        const response = await sendRequest('analyzeDiffPair', (requestId, reqStamp) => ({
          kind: 'analyzeDiffPair', requestId, stamp: reqStamp,
          pair, overrides, metric: pinMetric,
          options: { ...options, stackup: ipcStackup },
        }));
        if (cancelled || !response) return;
        if (response.kind === 'analyzeDiffPair' && response.result) {
          const pathResult = response.result;
          setDiffPaths((prev) => new Map(prev).set(pair.pairKey, pathResult));
          setDiffErrors((prev) => {
            if (!prev.has(pair.pairKey)) return prev;
            const next = new Map(prev);
            next.delete(pair.pairKey);
            return next;
          });
        } else {
          const message = response.error ?? 'Diff-pair analysis failed.';
          setDiffErrors((prev) => new Map(prev).set(pair.pairKey, message));
        }
      }
      if (!cancelled) setDiffLoading(false);
    })();
    return () => { cancelled = true; };
  }, [diffOverrides, hasTraces, ipcStackup, options, pinMetric, sendRequest, shownPairs]);

  const filteredNets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = result.nets.filter(
      (n) => !q || n.netName.toLowerCase().includes(q) || n.netId.toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.netName.localeCompare(b.netName);
        case 'resistance':
          return b.dcResistanceOhm - a.dcResistanceOhm;
        case 'delay':
          return b.propDelayPs - a.propDelayPs;
        case 'vias':
          return b.viaCount - a.viaCount;
        case 'length':
        default:
          return b.totalLengthMm - a.totalLengthMm;
      }
    });
  }, [query, result.nets, sortKey]);

  const manualComparison = useMemo(() => {
    if (!pairA || !pairB || pairA === pairB) return null;
    const a = result.nets.find((n) => n.netId === pairA);
    const b = result.nets.find((n) => n.netId === pairB);
    if (!a || !b) return null;
    return compareNetPair(`${a.netName} vs ${b.netName}`, a, b);
  }, [pairA, pairB, result.nets]);

  const currentPinResult = pinQuery.key === pinQueryKey && pinQueryKey
    ? pinQuery.result : null;
  const exportExtras = useMemo(() => ({
    pinPath: currentPinResult,
    diffPairPaths: new Map(
      shownPairs
        .filter((p) => diffPaths.has(p.pairKey))
        .map((p) => [p.pairKey, diffPaths.get(p.pairKey)!]),
    ),
  }), [currentPinResult, diffPaths, shownPairs]);

  const download = (content: string, filename: string, mime: string, toast: string) => {
    try {
      downloadTextFile(content, filename, mime, { sourceSha256 });
      onToast(toast);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export blocked.');
    }
  };

  const handleExport = () => {
    const stem = safeFileStem(boardName);
    download(
      serializeSignalReportCsvExtended(result, exportExtras),
      `${stem}-signals.csv`, 'text/csv;charset=utf-8',
      `Exported ${stem}-signals.csv (${result.nets.length} nets)`,
    );
  };

  const handleExportJson = () => {
    const stem = safeFileStem(boardName);
    download(
      serializeSignalReportJson(result, exportExtras),
      `${stem}-signals.json`, 'application/json;charset=utf-8',
      `Exported ${stem}-signals.json (${result.nets.length} nets, ${exportExtras.diffPairPaths.size} diff pairs)`,
    );
  };

  const handleExportCrossingsCsv = () => {
    const stem = safeFileStem(boardName);
    download(
      serializePlaneCrossingsCsv(result.planeCrossings),
      `${stem}-plane-crossings.csv`, 'text/csv;charset=utf-8',
      `Exported ${stem}-plane-crossings.csv (${result.planeCrossings.length} crossings)`,
    );
  };

  const handleExportCrossingsJson = () => {
    const stem = safeFileStem(boardName);
    download(
      JSON.stringify(result.planeCrossings, null, 2),
      `${stem}-plane-crossings.json`, 'application/json;charset=utf-8',
      `Exported ${stem}-plane-crossings.json`,
    );
  };

  const copyText = (text: string, success: string) => {
    void copyToClipboard(text, { sourceSha256 })
      .then((res) => onToast(copyResultToast(res, success)));
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
    const list = result.planeCrossings;
    if (list.length === 0) return;
    const key = e.key.toLowerCase();
    if (key === 'j' || key === 'k') {
      e.preventDefault();
      const next =
        activeCrossingIdx < 0
          ? 0
          : (activeCrossingIdx + (key === 'j' ? 1 : -1) + list.length) % list.length;
      setActiveCrossingIdx(next);
      const c = list[next];
      onFocusCrossing?.(c.netId, c.netName, c.xMm, c.yMm, c.refPlaneLayer);
    } else if (key === 'l' && onIsolateLayer && activeCrossingIdx >= 0 && list[activeCrossingIdx]) {
      e.preventDefault();
      onIsolateLayer(list[activeCrossingIdx].refPlaneLayer);
    } else if (key === 's' && onSliceAtCrossing && activeCrossingIdx >= 0 && list[activeCrossingIdx]) {
      e.preventDefault();
      onSliceAtCrossing(list[activeCrossingIdx]);
    }
  };

  const pinTotal = totalByNet.get(pinNetName.toLowerCase())?.totalLengthMm ?? null;
  const pinPath = currentPinResult?.path ?? null;

  // Peek whose plane hop left the current pin path is stale: clear
  // it (restore layers) instead of leaving a chip-less highlight.
  const planePeekActiveKey = planePeek?.activeKey ?? null;
  useEffect(() => {
    if (!planePeekActiveKey) return;
    const keys = pinPath
      ? distinctPlaneHops(pinPath.hops).map(planeHopKey) : [];
    if (!keys.includes(planePeekActiveKey)) {
      planePeekRef.current?.onClear();
    }
  }, [planePeekActiveKey, pinPath]);

  // Milestone 4: publish 3D hop overlay data to App. Diff-pair overlay
  // (P/N leg colors) wins while selected; otherwise the pin path
  // (layer colors). The base data (legs) is memoized without hover /
  // depth so its legs stay referentially stable while hovering or
  // toggling X-ray/Occluded — the overlay then recolors / re-depths
  // in place instead of rebuilding geometry. Cleanup on unmount
  // disposes the overlay.
  const overlayCallbackRef = useRef(onCopperPathOverlayChange);
  overlayCallbackRef.current = onCopperPathOverlayChange;
  useEffect(() => () => overlayCallbackRef.current?.(null), []);
  const overlayDiff = diffOverlayPairKey
    ? diffPaths.get(diffOverlayPairKey) : undefined;
  const overlayBase = useMemo(() => {
    const diff = overlayDiff;
    return diff && (diff.positivePath || diff.negativePath)
      ? buildCopperPathOverlayData([
          { id: 'P', label: `P ${diff.positivePath?.netName ?? ''}`, colorMode: 'leg', color: '#22d3ee', path: diff.positivePath },
          { id: 'N', label: `N ${diff.negativePath?.netName ?? ''}`, colorMode: 'leg', color: '#f472b6', path: diff.negativePath },
        ])
      : pinOverlayOn && pinPath
        ? buildCopperPathOverlayData([
            { id: 'pin', label: pinPath.netName, colorMode: 'layer', color: '#22d3ee', path: pinPath },
          ])
        : null;
  }, [overlayDiff, pinOverlayOn, pinPath]);
  useEffect(() => {
    if (!overlayBase) {
      onCopperPathOverlayChange?.(null);
      return;
    }
    const hoverValid = overlayHover && overlayBase.legs.some(
      (l) => l.id === overlayHover.legId
        && (overlayHover.hopIndex === null || overlayHover.hopIndex < l.hops.length),
    ) ? overlayHover : null;
    onCopperPathOverlayChange?.({
      ...overlayBase, hovered: hoverValid, depthMode: overlayDepthMode,
    });
  }, [onCopperPathOverlayChange, overlayBase, overlayDepthMode, overlayHover]);

  // Reverse 3D pick: a stationary click on a leg/hop highlights it in
  // 3D (same hover machinery as the rows), scrolls its hop/leg row
  // into view, and cross-probes its net (and endpoint pin for the
  // single pin path) without moving the camera.
  const handledPickTokenRef = useRef(0);
  useEffect(() => {
    if (!overlayPick || overlayPick.kind !== 'copper-path') return;
    if (overlayPick.token === handledPickTokenRef.current) return;
    if (!overlayBase) return; // path still resolving; retry on arrival
    handledPickTokenRef.current = overlayPick.token;
    const leg = overlayBase.legs.find((l) => l.id === overlayPick.legId);
    if (!leg) return; // stale leg from a replaced overlay
    setOverlayHover({ legId: leg.id, hopIndex: overlayPick.hopIndex });
    const net = nets.find(
      (n) => n.name.toLowerCase() === leg.netName.toLowerCase(),
    );
    if (net) {
      if (onHighlightNet) onHighlightNet(net.id, net.name);
      else onHighlightAndFocusNet(net.id, net.name);
    }
    if (leg.id === 'pin' && pinPath && onSelectElement) {
      // Endpoint pins are the only pin identities a hop carries:
      // first hop -> from pin, last hop -> to pin.
      const ref = overlayPick.hopIndex === 0
        ? pinPath.from
        : overlayPick.hopIndex === pinPath.hops.length - 1
          ? pinPath.to : null;
      const pin = ref ? pins.find(
        (p) => p.refDes === ref.componentRef && p.number === ref.pin,
      ) : undefined;
      if (pin) onSelectElement(pin.id);
    }
    onToast(
      overlayPick.hopIndex !== null
        ? `Picked ${leg.netName} hop ${overlayPick.hopIndex + 1}/${leg.hops.length}`
        : `Picked ${leg.label}`,
    );
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (leg.id === 'pin' && overlayPick.hopIndex !== null) {
        const row = document.querySelector(
          `[data-testid="signal-pin-hop"][data-hop-index="${overlayPick.hopIndex}"]`,
        );
        const details = row?.closest('details');
        if (details) details.open = true;
        (row ?? document.querySelector('[data-testid="signal-pin-hops"]'))
          ?.scrollIntoView({ block: 'nearest' });
      } else if (leg.id === 'P' || leg.id === 'N') {
        document.querySelector(`[data-testid="signal-diff-leg-${leg.id}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
    }));
  }, [
    overlayPick, overlayBase, nets, pins, pinPath,
    onHighlightNet, onHighlightAndFocusNet, onSelectElement, onToast,
  ]);

  const draftFor = (pair: DiffPairSkew): DiffPairEndpoints => {
    const existing = diffDrafts.get(pair.pairKey) ?? diffOverrides.get(pair.pairKey);
    if (existing) return existing;
    const pos = pinsByNet.get(pair.positiveNetName.toLowerCase()) ?? [];
    const neg = pinsByNet.get(pair.negativeNetName.toLowerCase()) ?? [];
    const pick = (list: PinOption[], preferComponent?: string) =>
      list.find((p) => p.componentRef === preferComponent) ?? list[0];
    const posFrom = pos[0];
    const posTo = pos.find((p) => p.componentRef !== posFrom?.componentRef) ?? pos[1] ?? pos[0];
    const negFrom = pick(neg, posFrom?.componentRef);
    const negTo = neg.find(
      (p) => p.componentRef === posTo?.componentRef && p.key !== negFrom?.key,
    ) ?? neg.find((p) => p.key !== negFrom?.key) ?? neg[0];
    const toRef = (p: PinOption | undefined) =>
      p ? { componentRef: p.componentRef, pin: p.pin } : '';
    return {
      positiveFrom: toRef(posFrom), positiveTo: toRef(posTo),
      negativeFrom: toRef(negFrom), negativeTo: toRef(negTo),
    };
  };

  const setDraft = (pairKey: string, draft: DiffPairEndpoints) =>
    setDiffDraftsState({ stampKey, entries: new Map(diffDrafts).set(pairKey, draft) });

  const applyDraft = (pair: DiffPairSkew) => {
    const draft = draftFor(pair);
    const labels = [
      pinRefLabel(draft.positiveFrom), pinRefLabel(draft.positiveTo),
      pinRefLabel(draft.negativeFrom), pinRefLabel(draft.negativeTo),
    ];
    if (labels.some((l) => !l) || labels[0] === labels[1] || labels[2] === labels[3]) {
      onToast('Pick two distinct pins on each diff-pair leg.');
      return;
    }
    setDiffOverridesState({
      stampKey, entries: new Map(diffOverrides).set(pair.pairKey, draft),
    });
    onToast(`Analyzing ${pair.pairKey} between the selected pins…`);
  };

  const renderDiffPair = (pair: DiffPairSkew, idx: number) => {
    const path = diffPaths.get(pair.pairKey);
    const error = diffErrors.get(pair.pairKey);
    const override = diffOverrides.get(pair.pairKey);
    const posPins = pinsByNet.get(pair.positiveNetName.toLowerCase()) ?? [];
    const negPins = pinsByNet.get(pair.negativeNetName.toLowerCase()) ?? [];
    const draft = draftFor(pair);
    const draftValue = (ref: DiffPairEndpoints[keyof DiffPairEndpoints]) => {
      const label = pinRefLabel(ref);
      const list = [...posPins, ...negPins];
      return list.find((p) => p.label === label)?.key ?? '';
    };
    const legLine = (
      label: string, leg: PinToPinMetrics | null | undefined, stub: number | null | undefined,
    ) => leg && (
      <div
        data-testid={`signal-diff-leg-${label}`}
        data-picked={overlayHover?.legId === label
          && diffOverlayPairKey === pair.pairKey ? 'true' : undefined}
        onMouseEnter={() => setOverlayHover({ legId: label, hopIndex: null })}
        onMouseLeave={() => setOverlayHover(null)}
        className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded font-mono text-[10px] text-slate-300 hover:bg-slate-800/60 ${
          overlayHover?.legId === label && diffOverlayPairKey === pair.pairKey
            ? 'bg-cyan-900/40 outline outline-1 outline-cyan-700/60' : ''
        }`}
      >
        <span className="text-slate-500">{label}</span>
        <span>{pinRefLabel(leg.from)} → {pinRefLabel(leg.to)}</span>
        <span className="text-cyan-200">
          {leg.found ? `${leg.lengthMm.toFixed(3)} mm` : 'disconnected'}
        </span>
        {stub !== null && stub !== undefined && (
          <span className="text-slate-400">stub/branch {stub.toFixed(3)} mm</span>
        )}
        <span className="text-slate-400">
          {pathViaCount(leg)} via{pathViaCount(leg) === 1 ? '' : 's'} · {pathLayers(leg).join(' > ') || '—'}
        </span>
        <ConfidenceBadge path={leg} />
        <ElectricalBadge estimated={leg.estimated} />
        <ReturnPathBadge path={leg} />
      </div>
    );
    const pickerSelect = (
      field: keyof DiffPairEndpoints, label: string, list: PinOption[],
    ) => (
      <label className="flex min-w-0 flex-col gap-0.5 text-[9px] text-slate-400">
        <span>{label}</span>
        <select
          data-testid={`signal-diff-${idx}-${field}`}
          aria-label={`${pair.pairKey} ${label}`}
          value={draftValue(draft[field])}
          onChange={(e) => setDraft(pair.pairKey, {
            ...draft, [field]: pinOptionFromKey(e.target.value),
          })}
          className="min-w-0 rounded border border-slate-700 bg-slate-950 px-1 py-0.5 font-mono text-[10px] text-slate-100"
        >
          <option value="">Pin…</option>
          {list.slice(0, 500).map((p) => (
            <option key={p.key} value={p.key}>{p.label} ({p.layers.join('/')})</option>
          ))}
        </select>
      </label>
    );
    return (
      <div
        key={pair.pairKey}
        data-testid="signal-diff-pair"
        data-pair-key={pair.pairKey}
        className="space-y-1 rounded border border-slate-800 bg-slate-950/50 p-1.5"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate font-mono text-[10px] font-semibold text-slate-100">
            {pair.pairKey}
          </span>
          {path ? (
            <span
              data-testid="signal-diff-badge"
              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                path.skewSource === 'pin-to-pin'
                  ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                  : 'border-amber-500/50 bg-amber-950/50 text-amber-200'
              }`}
              title={path.skewSource === 'pin-to-pin'
                ? 'Skew from the actual pin-to-pin copper paths.'
                : 'Skew is a total-copper series-sum upper bound, not pin-to-pin.'}
            >
              {path.skewSource === 'pin-to-pin' ? 'Pin-to-pin' : 'Total upper bound'}
            </span>
          ) : (
            <span className="text-[9px] text-slate-500">
              {diffLoading ? 'Analyzing…' : 'Not analyzed'}
            </span>
          )}
          {path?.ambiguous && (
            <span className="rounded border border-amber-500/50 bg-amber-950/50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
              Ambiguous endpoints
            </span>
          )}
          {override && (
            <span className="rounded border border-cyan-600/60 bg-cyan-950/50 px-1.5 py-0.5 text-[9px] text-cyan-200">
              Manual endpoints
            </span>
          )}
          {path && (
            <button
              type="button"
              data-testid={`signal-diff-${idx}-copy`}
              onClick={() => copyText(
                serializeDiffPairSummary(path), `Copied ${pair.pairKey} summary.`,
              )}
              className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
            >
              <Copy className="h-2.5 w-2.5" /> Copy
            </button>
          )}
        </div>

        {path && (path.positivePath || path.negativePath) && (
          <label className="inline-flex cursor-pointer items-center gap-1 text-[9px] text-slate-300">
            <input
              type="checkbox"
              data-testid={`signal-diff-${idx}-overlay`}
              checked={diffOverlayPairKey === pair.pairKey}
              onChange={(e) => {
                setDiffOverlayPairKey(e.target.checked ? pair.pairKey : null);
                setOverlayHover(null);
              }}
              className="h-3 w-3 accent-cyan-400"
            />
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: '#22d3ee' }} /> P
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: '#f472b6' }} /> N
            Show P/N path in 3D
          </label>
        )}
        <div
          data-testid="signal-diff-metrics"
          className="font-mono text-[10px] text-slate-200"
        >
          {path ? (
            <>
              <span className={path.deltaLengthMm !== null && Math.abs(path.deltaLengthMm) > 0.5 ? 'text-amber-300' : 'text-emerald-300'}>
                ΔL {path.deltaLengthMm === null ? '—' : `${Math.abs(path.deltaLengthMm).toFixed(3)} mm`}
                {' · '}Δt {path.deltaDelayPs === null ? '—' : `${Math.abs(path.deltaDelayPs).toFixed(1)} ps`}
              </span>
              <span className="text-slate-400">
                {' · '}Δvia {path.deltaViaCount === null ? '—' : path.deltaViaCount}
                {' · '}P stub {path.positiveStubMm === null ? '—' : `${path.positiveStubMm.toFixed(3)} mm`}
                {' · '}N stub {path.negativeStubMm === null ? '—' : `${path.negativeStubMm.toFixed(3)} mm`}
              </span>
            </>
          ) : (
            <span className="text-slate-400">
              ΔL ≤ {Math.abs(pair.deltaLengthMm).toFixed(3)} mm · Δt ≤ {Math.abs(pair.deltaDelayPs).toFixed(1)} ps (total copper)
            </span>
          )}
        </div>

        {path && legLine('P', path.positivePath, path.positiveStubMm)}
        {path && legLine('N', path.negativePath, path.negativeStubMm)}
        {path && path.timing.length > 0 && (
          <div className="font-mono text-[9px] text-slate-500">
            {path.timing.map((t, i) => `${i === 0 ? 'P' : 'N'}: ${timingText(t)}`).join(' · ')}
          </div>
        )}
        {error && <div className="text-[10px] text-red-300">{error}</div>}
        {path && path.diagnostics.length > 0 && (
          <ul className="list-inside list-disc text-[9px] text-amber-200/90">
            {path.diagnostics.map((d) => <li key={d}>{d}</li>)}
            {path.candidates.length > 0 && (
              <li>Candidate component pairs: {path.candidates.join(', ')}</li>
            )}
          </ul>
        )}

        {(path?.ambiguous || override) && posPins.length >= 2 && negPins.length >= 2 && (
          <details open={Boolean(path?.ambiguous)} className="rounded border border-slate-800 bg-slate-900/60 p-1.5">
            <summary className="cursor-pointer text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              Endpoint picker
            </summary>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {pickerSelect('positiveFrom', `${pair.positiveNetName} from`, posPins)}
              {pickerSelect('positiveTo', `${pair.positiveNetName} to`, posPins)}
              {pickerSelect('negativeFrom', `${pair.negativeNetName} from`, negPins)}
              {pickerSelect('negativeTo', `${pair.negativeNetName} to`, negPins)}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                data-testid={`signal-diff-${idx}-apply`}
                onClick={() => applyDraft(pair)}
                className="rounded border border-cyan-700/60 bg-cyan-950/60 px-2 py-0.5 text-[9px] font-semibold text-cyan-200 hover:bg-cyan-900/70"
              >
                Apply endpoints
              </button>
              <button
                type="button"
                data-testid={`signal-diff-${idx}-swap`}
                onClick={() => setDraft(pair.pairKey, {
                  positiveFrom: draft.positiveTo, positiveTo: draft.positiveFrom,
                  negativeFrom: draft.negativeTo, negativeTo: draft.negativeFrom,
                })}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <ArrowLeftRight className="h-2.5 w-2.5" /> Swap ends
              </button>
              {override && (
                <button
                  type="button"
                  data-testid={`signal-diff-${idx}-clear`}
                  onClick={() => {
                    const next = new Map(diffOverrides);
                    next.delete(pair.pairKey);
                    setDiffOverridesState({ stampKey, entries: next });
                  }}
                  className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
                >
                  Clear manual endpoints
                </button>
              )}
            </div>
          </details>
        )}
      </div>
    );
  };

  return (
    <div
      id="signalPathPanel"
      tabIndex={0}
      onKeyDown={handlePanelKeyDown}
      aria-label="Signal path and trace length. Press J or K to step crossings, L to isolate ref plane, S to slice."
      className="flex h-full flex-col overflow-hidden text-xs focus:outline-none"
    >
      {/* Header & physics controls */}
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <Activity className="h-3.5 w-3.5" />
            <span>Signal-Path &amp; Trace Length</span>
          </div>
          <div className="flex gap-1">
            <button
              id="signalExportCsvBtn"
              type="button"
              disabled={result.nets.length === 0}
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
            <button
              id="signalExportJsonBtn"
              data-testid="signal-export-json"
              type="button"
              disabled={result.nets.length === 0}
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-slate-700 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>Cu Default (oz)</span>
            <input
              type="number"
              min={0.5}
              max={6}
              step={0.5}
              value={defaultCopperOz}
              onChange={(e) => setDefaultCopperOz(Math.max(0.25, Number(e.target.value) || 1))}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>FR-4 εr</span>
            <input
              type="number"
              min={2}
              max={10}
              step={0.1}
              value={defaultEr}
              onChange={(e) => setDefaultEr(Math.max(1.5, Number(e.target.value) || 4.2))}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-slate-400">
            <span>Temp (°C)</span>
            <input
              type="number"
              min={-55}
              max={150}
              step={5}
              value={temperatureC}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') return;
                const v = Number(raw);
                if (Number.isFinite(v)) setTemperatureC(Math.max(-55, Math.min(150, v)));
              }}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-slate-100"
            />
          </label>
        </div>

        <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Total Copper (upper bound)</div>
            <div className="text-slate-100">{result.totalTraceLengthMm.toFixed(1)} mm</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Vias</div>
            <div className="text-slate-100">{result.totalVias}</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Diff Pairs</div>
            <div className="text-cyan-300">{result.diffPairs.length}</div>
          </div>
          <div className="rounded bg-slate-900/80 px-1 py-1">
            <div className="text-[9px] text-slate-400">Plane Splits</div>
            <div className={result.planeCrossings.length > 0 ? 'text-amber-300' : 'text-emerald-300'}>
              {result.planeCrossings.length}
            </div>
          </div>
        </div>

        {result.isEstimated && (
          <div className="rounded border border-amber-500/40 bg-amber-950/20 px-2 py-1 text-[10px] text-amber-200">
            {result.source === 'ipc-total-copper'
              ? 'IPC-2581 total copper: length, DC resistance, and propagation delay are series-sum upper bounds across all net segments (not pin-to-pin path).'
              : 'GLB-only mode: showing MST pin-span estimates. Load an IPC-2581 XML/CVG file for copper segment data.'}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2 top-1.5 h-3 w-3 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter nets..."
              className="w-full rounded border border-slate-700 bg-slate-900 py-1 pl-6 pr-2 text-[11px] text-slate-100"
            />
          </div>
          <select
            aria-label="Sort nets by"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] text-slate-200"
          >
            <option value="length">Length</option>
            <option value="resistance">R (DC)</option>
            <option value="delay">Delay</option>
            <option value="vias">Vias</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {/* Scrollable cards, net list & diff pair tools */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
        {/* Pin-to-pin copper path */}
        <section
          id="signal-pin-card"
          data-testid="signal-pin-card"
          aria-label="Pin-to-pin copper path"
          className="space-y-1.5 rounded border border-cyan-500/30 bg-cyan-950/10 p-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              <Route className="h-3 w-3" /> Pin-to-Pin Copper Path
            </div>
            {currentPinResult && (
              <button
                type="button"
                data-testid="signal-pin-copy"
                onClick={() => copyText(
                  serializePinPathSummary(currentPinResult, pinTotal),
                  'Copied pin-to-pin summary.',
                )}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <Copy className="h-2.5 w-2.5" /> Copy
              </button>
            )}
          </div>

          {!hasTraces || pinNets.length === 0 ? (
            <div data-testid="signal-pin-empty" className="text-[10px] text-slate-400">
              {hasTraces
                ? 'No net has two or more component pins in the IPC pad geometry.'
                : 'Load an IPC-2581 board with copper traces and pads to query pin-to-pin paths.'}
            </div>
          ) : (
            <>
              <SearchableSelect
                label="Net"
                testId="signal-pin-net"
                searchTestId="signal-pin-net-search"
                value={pinNetName}
                search={netSearch}
                onSearch={setNetSearch}
                onChange={(name) => {
                  setPinNetName(name);
                  setPinFromKey('');
                  setPinToKey('');
                }}
                options={pinNets.map((n) => ({
                  value: n.name,
                  label: `${n.name} (${n.pinCount} pins, ≤ ${n.totalLengthMm.toFixed(1)} mm)`,
                }))}
                placeholder="Net"
              />
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                <SearchableSelect
                  label="From pin"
                  testId="signal-pin-from"
                  searchTestId="signal-pin-from-search"
                  value={pinFromKey}
                  search={fromSearch}
                  onSearch={setFromSearch}
                  onChange={setPinFromKey}
                  options={pinOptions.map((p) => ({
                    value: p.key,
                    label: `${p.label} (${p.layers.join('/')})`,
                  }))}
                  placeholder="From pin"
                />
                <button
                  type="button"
                  data-testid="signal-pin-swap"
                  aria-label="Swap from and to pins"
                  title="Swap from/to"
                  onClick={() => { setPinFromKey(pinToKey); setPinToKey(pinFromKey); }}
                  className="mb-0.5 rounded border border-slate-700 bg-slate-800 p-1 text-slate-200 hover:bg-slate-700"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                </button>
                <SearchableSelect
                  label="To pin"
                  testId="signal-pin-to"
                  searchTestId="signal-pin-to-search"
                  value={pinToKey}
                  search={toSearch}
                  onSearch={setToSearch}
                  onChange={setPinToKey}
                  options={pinOptions.map((p) => ({
                    value: p.key,
                    label: `${p.label} (${p.layers.join('/')})`,
                  }))}
                  placeholder="To pin"
                />
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span>Path metric</span>
                <select
                  data-testid="signal-pin-metric"
                  aria-label="Path metric"
                  value={pinMetric}
                  onChange={(e) => setPinMetric(e.target.value as CopperPathMetric)}
                  className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-100"
                >
                  <option value="length">Shortest length</option>
                  <option value="delay">Lowest delay</option>
                  <option value="resistance">Lowest resistance</option>
                </select>
                {pinQuery.loading && pinQuery.key === pinQueryKey && (
                  <span data-testid="signal-pin-loading" className="text-slate-500">Querying worker…</span>
                )}
              </label>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-300">
                  <input
                    type="checkbox"
                    data-testid="signal-pin-overlay"
                    checked={pinOverlayOn && !diffOverlayPairKey}
                    onChange={(e) => {
                      setPinOverlayOn(e.target.checked);
                      if (e.target.checked) setDiffOverlayPairKey(null);
                      else planePeek?.onClear();
                      setOverlayHover(null);
                    }}
                    className="h-3 w-3 accent-cyan-400"
                  />
                  Show path in 3D
                </label>
                <span
                  role="group"
                  aria-label="3D path depth mode"
                  className="inline-flex items-center gap-0.5 text-[9px] text-slate-400"
                >
                  <span>Depth</span>
                  {(['xray', 'occluded'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`signal-overlay-depth-${mode}`}
                      aria-pressed={overlayDepthMode === mode}
                      title={mode === 'xray'
                        ? 'Draw the path through the board'
                        : 'Hide path segments behind the board'}
                      onClick={() => setOverlayDepthMode(mode)}
                      className={`rounded border px-1.5 py-0.5 font-semibold ${
                        overlayDepthMode === mode
                          ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
                      }`}
                    >
                      {mode === 'xray' ? 'X-ray' : 'Occluded'}
                    </button>
                  ))}
                </span>
                {pinPath?.found && (
                  <span data-testid="signal-pin-overlay-legend" className="inline-flex flex-wrap items-center gap-1.5 text-[9px] text-slate-400">
                    {[...new Set(pinPath.hops.map((h) => h.layerName))].map((layer) => (
                      <span key={layer} className="inline-flex items-center gap-0.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: copperPathLayerColor(layer, ipcGeometry?.conductorLayers ?? []) }}
                        />
                        {layer}
                      </span>
                    ))}
                    {pinPath.hops.some((h) => h.planeHop) && (
                      <span className="inline-flex items-center gap-0.5">
                        <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-cyan-400" />
                          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-cyan-400" />
                        </span>
                        {PLANE_HOP_LEGEND_LABEL}
                      </span>
                    )}
                    {planePeek && distinctPlaneHops(pinPath.hops).map((meta) => (
                      <PlanePeekChip
                        key={planeHopKey(meta)}
                        meta={meta}
                        controls={planePeek}
                        testId="signal-plane-peek"
                      />
                    ))}
                    <span>hover a hop to highlight</span>
                  </span>
                )}
              </div>
              {pinFromKey && pinFromKey === pinToKey && (
                <div className="text-[10px] text-amber-300">Pick two different pins.</div>
              )}
              {pinQuery.error && pinQuery.key === pinQueryKey && (
                <div data-testid="signal-pin-error" className="text-[10px] text-red-300">
                  {pinQuery.error}
                </div>
              )}

              {pinPath && currentPinResult && (
                <div
                  data-testid="signal-pin-result"
                  aria-busy={pinQuery.loading}
                  className={`space-y-1.5 ${pinQuery.loading ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-slate-100">
                      {pinPath.netName} {pinRefLabel(pinPath.from)} → {pinRefLabel(pinPath.to)}
                    </span>
                    <ConfidenceBadge path={pinPath} />
                    <ElectricalBadge estimated={pinPath.estimated} />
                    <ReturnPathBadge path={pinPath} />
                  </div>
                  <div className="grid grid-cols-3 gap-1 text-center font-mono text-[10px]">
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">Path length</div>
                      <div className="text-cyan-200">
                        {pinPath.found ? `${pinPath.lengthMm.toFixed(3)} mm` : 'disconnected'}
                      </div>
                    </div>
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">Total copper ≤</div>
                      <div className="text-slate-100">
                        {pinTotal === null ? '—' : `${pinTotal.toFixed(3)} mm`}
                      </div>
                    </div>
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">Stub / branch</div>
                      <div className="text-slate-100">
                        {pinPath.found && pinTotal !== null
                          ? `${Math.max(0, pinTotal - pinPath.lengthMm).toFixed(3)} mm`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">DC resistance</div>
                      <div className="text-slate-100">{formatResistance(pinPath.resistanceOhm)}</div>
                    </div>
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">Delay</div>
                      <div className="text-slate-100">{pinPath.delayPs.toFixed(1)} ps</div>
                    </div>
                    <div className="rounded bg-slate-900/80 px-1 py-1">
                      <div className="text-[9px] text-slate-400">Vias · hops</div>
                      <div className="text-slate-100">
                        {pathViaCount(pinPath)} · {pinPath.hops.length}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    Layers: {pathLayers(pinPath).join(' > ') || '—'}
                    {pinPath.found && pinTotal !== null && pinTotal > 0 && (
                      <> · {(100 * pinPath.lengthMm / pinTotal).toFixed(1)}% of total copper</>
                    )}
                  </div>
                  <div data-testid="signal-pin-timing" className="font-mono text-[9px] text-slate-500">
                    {timingText(currentPinResult.timing)}
                  </div>
                  {pinPath.diagnostics.length > 0 && (
                    <ul
                      data-testid="signal-pin-diagnostics"
                      className="list-inside list-disc text-[9px] text-amber-200/90"
                    >
                      {pinPath.diagnostics.map((d) => <li key={d}>{d}</li>)}
                    </ul>
                  )}
                  {pinPath.hops.length > 0 && (
                    <details className="rounded border border-slate-800 bg-slate-950/50 p-1.5">
                      <summary className="cursor-pointer text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                        Hop list ({pinPath.hops.length})
                      </summary>
                      <div
                        data-testid="signal-pin-hops"
                        className="mt-1 max-h-48 space-y-0.5 overflow-y-auto font-mono text-[9px] text-slate-300"
                      >
                        {pinPath.hops.slice(0, MAX_HOPS_SHOWN).map((hop, i) => (
                          <div
                            key={i}
                            data-testid="signal-pin-hop"
                            data-hop-index={i}
                            data-picked={overlayHover?.legId === 'pin'
                              && overlayHover.hopIndex === i ? 'true' : undefined}
                            onMouseEnter={() => setOverlayHover({ legId: 'pin', hopIndex: i })}
                            onMouseLeave={() => setOverlayHover(null)}
                            className={`flex flex-wrap gap-x-2 rounded hover:bg-cyan-900/40 ${
                              overlayHover?.legId === 'pin' && overlayHover.hopIndex === i
                                ? 'bg-cyan-900/40 outline outline-1 outline-cyan-700/60' : ''
                            }`}
                          >
                            <span className="text-slate-500">{i + 1}.</span>
                            <span className="font-semibold text-slate-100">{hop.kind}</span>
                            <span>
                              {hop.layerName}
                              {hop.toLayerName ? ` → ${hop.toLayerName}` : ''}
                            </span>
                            <span>
                              ({hop.from.x.toFixed(2)}, {hop.from.y.toFixed(2)}) → ({hop.to.x.toFixed(2)}, {hop.to.y.toFixed(2)})
                            </span>
                            <span>{hop.lengthMm.toFixed(3)} mm</span>
                            <span>{formatResistance(hop.resistanceOhm)}</span>
                            <span>{hop.delayPs.toFixed(1)} ps</span>
                            {hop.widthMm > 0 && <span>w {hop.widthMm.toFixed(3)} mm</span>}
                            {hop.viaPour && <span className="text-amber-300">pour</span>}
                            {hop.estimated && <span className="text-amber-300">est.</span>}
                            {(() => {
                              const rh = pinPath.returnPath?.hops[i];
                              if (!rh || rh.severity === 'na') return null;
                              const cls = rh.severity === 'severe'
                                ? 'text-red-300'
                                : rh.severity === 'warning'
                                  ? 'text-amber-300'
                                  : rh.severity === 'info'
                                    ? 'text-slate-400' : 'text-emerald-300';
                              const text = rh.coveragePct !== null
                                ? (rh.referenceSides && rh.referenceSides.length > 1
                                  ? formatReferenceSides(rh.referenceSides)
                                  : `ref ${rh.coveragePct.toFixed(0)}%`)
                                  + (rh.worstGap && rh.worstGap.lengthMm > 0
                                    ? ` gap ${rh.worstGap.lengthMm.toFixed(2)}mm` : '')
                                  + (rh.crossesSplit ? ' split!' : '')
                                  + (rh.referenceTransition?.changed
                                    ? ` ${rh.referenceTransition.fromNet}→${rh.referenceTransition.toNet}`
                                    : '')
                                : rh.status === 'no-reference'
                                  ? 'no ref plane' : 'ref n/a';
                              return (
                                <span
                                  data-testid="signal-pin-hop-return"
                                  data-severity={rh.severity}
                                  className={cls}
                                  title={[
                                    rh.referenceSides && rh.referenceSides.length > 1
                                      ? `references ${formatReferenceSides(rh.referenceSides)} (worst side drives warning)`
                                      : rh.referenceNet
                                        ? `reference ${rh.referenceNet} on ${rh.referenceLayer ?? ''} (${rh.referenceClass ?? 'unknown class'})`
                                        : '',
                                    ...rh.diagnostics,
                                    ...rh.estimatedReasons,
                                  ].filter(Boolean).join('; ')}
                                >
                                  {text}
                                </span>
                              );
                            })()}
                          </div>
                        ))}
                        {pinPath.hops.length > MAX_HOPS_SHOWN && (
                          <div className="text-slate-500">
                            … {pinPath.hops.length - MAX_HOPS_SHOWN} more hops (full list in JSON export)
                          </div>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* Differential pairs */}
        <section
          data-testid="signal-diff-card"
          aria-label="Differential pairs"
          className="space-y-1.5 rounded border border-cyan-500/30 bg-cyan-950/15 p-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              Auto-Detected Differential Pairs
            </div>
            {diffLoading && (
              <span data-testid="signal-diff-loading" className="text-[9px] text-slate-500">
                Analyzing shown pairs…
              </span>
            )}
          </div>
          {shownPairs.length === 0 ? (
            <div data-testid="signal-diff-empty" className="text-[10px] text-slate-400">
              No differential pairs detected by net naming.
            </div>
          ) : (
            <>
              {shownPairs.map((pair, idx) => renderDiffPair(pair, idx))}
              {result.diffPairs.length > shownPairs.length && (
                <div className="text-[9px] text-slate-500">
                  Showing {shownPairs.length} of {result.diffPairs.length} pairs;
                  only shown pairs are analyzed pin-to-pin.
                </div>
              )}
            </>
          )}
        </section>

        {result.planeCrossings.length > 0 && (
          <details className="rounded border border-amber-600/40 bg-amber-950/15 p-2" open>
            <summary className="flex cursor-pointer items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> Ref-Plane Split / Void Crossings ({result.planeCrossings.length})
              </span>
            </summary>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {onToggleCrossingPins && (
                <button
                  id="signalCrossingPinsToggleBtn"
                  type="button"
                  aria-pressed={showCrossingPins}
                  onClick={() => onToggleCrossingPins(!showCrossingPins)}
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-medium ${
                    showCrossingPins
                      ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <MapPin className="h-2.5 w-2.5" /> {showCrossingPins ? 'Pins: ON' : '3D Pins'}
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCrossingsCsv}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> CSV
              </button>
              <button
                type="button"
                onClick={handleExportCrossingsJson}
                className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-2.5 w-2.5" /> JSON
              </button>
              <span className="ml-auto font-mono text-[9px] text-slate-500">J/K · L · S</span>
            </div>
            <div className="mt-1.5 max-h-40 space-y-1 overflow-y-auto">
              {result.planeCrossings.slice(0, 40).map((c, idx) => (
                <div
                  key={`${c.netId}-${c.signalLayer}-${c.refPlaneLayer}-${idx}`}
                  className={`flex items-center gap-1 rounded border bg-slate-950/60 px-2 py-1 text-[10px] ${
                    idx === activeCrossingIdx ? 'border-cyan-400 ring-1 ring-cyan-400/50' : 'border-amber-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCrossingIdx(idx);
                      onFocusCrossing?.(c.netId, c.netName, c.xMm, c.yMm, c.refPlaneLayer);
                    }}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 text-left hover:text-amber-200"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        {c.isDiffPair && (
                          <span className="rounded bg-cyan-900/70 px-1 text-[9px] font-semibold text-cyan-200">
                            DIFF
                          </span>
                        )}
                        <span className="truncate font-mono font-semibold text-slate-100">{c.netName}</span>
                      </div>
                      <div className="font-mono text-[9px] text-slate-400">
                        {c.signalLayer} → {c.refPlaneLayer} ({c.xMm.toFixed(1)}, {c.yMm.toFixed(1)} mm)
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-amber-900/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-200">
                      {c.reason === 'cutout-void' ? 'Void' : 'Split'}
                    </span>
                  </button>
                  {onCreateCrossingFinding && (
                    <button
                      type="button"
                      onClick={() => onCreateCrossingFinding(c)}
                      title="Draft Design Review finding"
                      className="shrink-0 rounded border border-cyan-700/60 bg-cyan-950/60 px-1.5 py-0.5 text-[9px] text-cyan-200 hover:bg-cyan-900/70"
                    >
                      <ClipboardPlus className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}

        {/* Manual comparator */}
        {result.nets.length >= 2 && (
          <div className="rounded border border-slate-800 bg-slate-900/60 p-2 space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Manual Skew Comparator
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="Compare Net A"
                value={pairA}
                onChange={(e) => setPairA(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="">Net A...</option>
                {result.nets.map((n) => (
                  <option key={n.netId} value={n.netId}>
                    {n.netName} (≤ {n.totalLengthMm.toFixed(1)} mm)
                  </option>
                ))}
              </select>
              <select
                aria-label="Compare Net B"
                value={pairB}
                onChange={(e) => setPairB(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-200"
              >
                <option value="">Net B...</option>
                {result.nets.map((n) => (
                  <option key={n.netId} value={n.netId}>
                    {n.netName} (≤ {n.totalLengthMm.toFixed(1)} mm)
                  </option>
                ))}
              </select>
            </div>
            {manualComparison && (
              <div className="font-mono text-[10px] text-cyan-200" title="Total-copper series-sum upper-bound difference (not pin-to-pin skew)">
                ΔL ≈ {Math.abs(manualComparison.deltaLengthMm).toFixed(3)} mm · Δt ≈{' '}
                {Math.abs(manualComparison.deltaDelayPs).toFixed(2)} ps (total copper)
              </div>
            )}
          </div>
        )}

        {/* Per-net metrics */}
        <div className="space-y-1">
          {filteredNets.map((m) => {
            const expanded = expandedNetId === m.netId;
            return (
              <div
                key={m.netId}
                data-signal-net={m.netName}
                className="rounded border border-slate-800 bg-slate-900/75"
              >
                <div className="flex items-center gap-1 px-2 py-1.5">
                  <button
                    type="button"
                    aria-label={expanded ? 'Collapse layers' : 'Expand layers'}
                    onClick={() => setExpandedNetId(expanded ? null : m.netId)}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                  >
                    {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onHighlightAndFocusNet(m.netId, m.netName);
                      if ((pinsByNet.get(m.netName.toLowerCase())?.length ?? 0) >= 2) {
                        setPinNetName(m.netName);
                        setPinFromKey('');
                        setPinToKey('');
                      }
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
                        {m.netName}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-cyan-300" title="Total copper upper bound (not pin-to-pin path)">
                        ≤ {m.totalLengthMm.toFixed(2)} mm
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                      <span title="Upper-bound series-sum estimate">
                        ≤ {formatResistance(m.dcResistanceOhm)} · ≤ {m.propDelayPs.toFixed(1)} ps
                      </span>
                      <span>
                        {m.viaCount} via{m.viaCount === 1 ? '' : 's'} · {m.segmentCount} seg
                      </span>
                    </div>
                  </button>
                </div>
                {expanded && m.perLayer.length > 0 && (
                  <div className="border-t border-slate-800 bg-slate-950/60 px-2.5 py-1.5 space-y-1">
                    {m.perLayer.map((l) => {
                      const pct = m.totalLengthMm > 0 ? (l.lengthMm / m.totalLengthMm) * 100 : 0;
                      return (
                        <div key={l.layerName} className="space-y-0.5 text-[10px]">
                          <div className="flex justify-between font-mono">
                            <span className="truncate text-slate-300">
                              {l.layerName} ({l.copperOz.toFixed(1)} oz)
                            </span>
                            <span className="text-slate-200">
                              {l.lengthMm.toFixed(2)} mm · {formatResistance(l.resistanceOhm)}
                            </span>
                          </div>
                          <div className="h-1 overflow-hidden rounded bg-slate-800">
                            <div className="h-full bg-cyan-500" style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
