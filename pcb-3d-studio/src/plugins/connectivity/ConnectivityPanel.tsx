import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, Copy, Crosshair, Download, Focus,
  GitBranch, Highlighter, Layers, Loader2, Maximize2, Network, Plus, Route, Search, ShieldAlert,
  Trash2, X, Zap, ZoomIn, ZoomOut,
} from 'lucide-react';
import {
  getCachedConnectivityMemo,
  getPendingConnectivityMemo,
  peekCachedConnectivityMemo,
  setCachedConnectivityMemo,
} from '../../core/analysisCache';
import { loadPersistedConnectivityGraph } from '../../core/analysisIdbCache';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import type { ConnectivityWorkerResponse } from './connectivity.worker';
import { copyToClipboard, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { safeStorageSet } from '../../utils/safeStorage';
import { nextHighlightColor } from '../search/commandIndex';
import {
  allLayers, buildPowerTreeFromRail, extractNominalVoltage, filterNets, findAlternatePaths,
  findPowerRailPaths, formatPathReport, formatPowerTreeReport,
  layoutNeighborhood, listVoltageSupplyRails, neighborhood, resolveEndpoint,
  serializeConnectivityJson, serializeConnectivityMarkdown, serializeGraphJson,
  serializeNetlistCsv, serializePinNetCsv,
  type ConnNet, type ConnectivityGraph, type NetClass, type PathResult,
  type PowerTreeResult,
} from './connectivity';
import { PowerTreeModal } from './PowerTreeModal';

export interface ConnectivityFindingDraft {
  title: string;
  description: string;
  severity: 'error' | 'warning' | 'info';
  category: string;
  evidence: Array<{ kind: string; label: string; id?: string }>;
}

export interface ConnectivityPanelProps {
  boardName: string;
  boardKey?: string;
  nets: NetSummary[];
  pins: PinSummary[];
  bomRows: BomRow[];
  ipcGeometry: IpcBoardGeometry | null;
  rawXml?: string | null;
  highlightedNets?: Array<{ netId: string; color: string }>;
  selectionId?: string | null;
  xrayActive?: boolean;
  onShowPlanes?: () => void;
  onHighlightNet: (netId: string, netName: string, color?: string) => void;
  onRemoveHighlight?: (netId: string) => void;
  onClearHighlights?: () => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onIsolateLayerNames?: (layerNames: string[]) => void;
  onCreateFinding?: (draft: ConnectivityFindingDraft) => void;
  onToast?: (msg: string) => void;
  focusNetName?: string | null;
  focusRequestToken?: number;
}

type TabId = 'nets' | 'graph' | 'path' | 'checks' | 'saved';
type SortKey = 'fanout' | 'name' | 'length' | 'vias' | 'warnings';

const CLASS_COLORS: Record<NetClass, string> = {
  power: '#f87171', ground: '#94a3b8', clock: '#facc15', reset: '#fb923c',
  control: '#38bdf8', 'diff-pair': '#e879f9', bus: '#818cf8', test: '#4ade80',
  connector: '#2dd4bf', 'no-connect': '#64748b', signal: '#22d3ee', unknown: '#a3a3a3',
};
const CLASS_BADGE: Record<NetClass, string> = {
  power: 'bg-red-950 text-red-300 border-red-800',
  ground: 'bg-slate-800 text-slate-300 border-slate-600',
  clock: 'bg-yellow-950 text-yellow-300 border-yellow-800',
  reset: 'bg-orange-950 text-orange-300 border-orange-800',
  control: 'bg-sky-950 text-sky-300 border-sky-800',
  'diff-pair': 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-800',
  bus: 'bg-indigo-950 text-indigo-300 border-indigo-800',
  test: 'bg-green-950 text-green-300 border-green-800',
  connector: 'bg-teal-950 text-teal-300 border-teal-800',
  'no-connect': 'bg-slate-900 text-slate-500 border-slate-700',
  signal: 'bg-cyan-950 text-cyan-300 border-cyan-800',
  unknown: 'bg-neutral-900 text-neutral-400 border-neutral-700',
};

interface SavedSet { name: string; netIds: string[]; createdAt: number }
interface Persisted { bookmarks: string[]; sets: SavedSet[] }

const ROW_H = 38;
const LIST_H = 304;

function loadPersisted(key: string): Persisted {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Persisted>;
      return {
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.filter((x) => typeof x === 'string') : [],
        sets: Array.isArray(parsed.sets) ? parsed.sets.filter((s) => s && typeof s.name === 'string' && Array.isArray(s.netIds)) : [],
      };
    }
  } catch { /* file:// or privacy mode: persistence is best-effort */ }
  return { bookmarks: [], sets: [] };
}

export function ConnectivityPanel(props: ConnectivityPanelProps) {
  const {
    boardName, boardKey, nets, pins, bomRows, ipcGeometry, rawXml,
    highlightedNets = [], selectionId, onHighlightNet, onRemoveHighlight,
    onClearHighlights, onFocusElement, onSelectElement, onCreateFinding, onToast,
    focusNetName, focusRequestToken,
  } = props;

  const effectiveBoardKey = boardKey || boardName || 'no-board';
  const emptyGraph = useMemo(
    () =>
      ({
        components: [],
        pins: [],
        nets: [],
        netById: new Map(),
        pinById: new Map(),
        componentById: new Map(),
        adjacency: new Map(),
        checks: [],
        analytics: {
          componentCount: 0,
          pinCount: 0,
          netCount: 0,
          connectedNetCount: 0,
          singlePinNetCount: 0,
          stubNetCount: 0,
          noConnectPinCount: 0,
          classCounts: {},
          layerUsage: {},
          topFanoutNets: [],
          longestNets: [],
          diffPairCount: 0,
          orphanPinCount: 0,
          estimatedCopperLengthMm: 0,
        },
        sources: {
          pinRecords: false,
          geometry: false,
          rawXml: false,
        },
      }) as unknown as ConnectivityGraph,
    [],
  );
  const [graph, setGraph] = useState<ConnectivityGraph>(emptyGraph);
  const [isBuilding, setIsBuilding] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [progressStage, setProgressStage] = useState('Starting connectivity worker…');
  const [cancelled, setCancelled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const connWorkerRef = useRef<Worker | null>(null);
  const connReqIdRef = useRef(0);

  const cancelBuild = useCallback(() => {
    connReqIdRef.current += 1;
    connWorkerRef.current?.terminate();
    connWorkerRef.current = null;
    setIsBuilding(false);
    setCancelled(true);
    setProgressStage('Cancelled');
  }, []);

  const retryBuild = useCallback(() => {
    setCancelled(false);
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!isBuilding) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isBuilding]);

  useEffect(() => {
    if (!nets.length) {
      connReqIdRef.current += 1;
      setGraph(emptyGraph);
      setIsBuilding(false);
      setCancelled(false);
      return;
    }
    const cacheKey = {
      boardKey: effectiveBoardKey,
      nets,
      pins,
      bomRows,
      ipcGeometry,
      rawXml: rawXml ?? null,
    };
    const cached = peekCachedConnectivityMemo(cacheKey);
    if (cached) {
      connReqIdRef.current += 1;
      setGraph(cached);
      setIsBuilding(false);
      setCancelled(false);
      return;
    }
    const reqId = ++connReqIdRef.current;
    setIsBuilding(true);
    setCancelled(false);
    setElapsedSec(0);
    let activeCleanup: (() => void) | undefined;

    const runSyncFallback = () => {
      if (connReqIdRef.current !== reqId) return;
      setGraph(getCachedConnectivityMemo(cacheKey) ?? emptyGraph);
      setIsBuilding(false);
    };

    const startWorker = () => {
      if (connReqIdRef.current !== reqId) return;
      setProgressStage('Building graph in background worker…');
      try {
        if (!connWorkerRef.current) {
          connWorkerRef.current = new Worker(new URL('./connectivity.worker.ts', import.meta.url), {
            type: 'module',
          });
        }
        const w = connWorkerRef.current;
        const onMessage = (ev: MessageEvent<ConnectivityWorkerResponse>) => {
          if (ev.data.id !== reqId) return;
          if (ev.data.stage) {
            setProgressStage(ev.data.stage);
            return;
          }
          w.removeEventListener('message', onMessage);
          w.removeEventListener('error', onError);
          if (ev.data.graph) {
            setCachedConnectivityMemo({ ...cacheKey, value: ev.data.graph });
            setGraph(ev.data.graph);
            setIsBuilding(false);
          } else {
            runSyncFallback();
          }
        };
        const onError = () => {
          w.removeEventListener('message', onMessage);
          w.removeEventListener('error', onError);
          runSyncFallback();
        };
        w.addEventListener('message', onMessage);
        w.addEventListener('error', onError);
        w.postMessage({
          id: reqId,
          nets,
          pins,
          bomRows,
          ipcGeometry,
          rawXml: rawXml ?? null,
        });
        activeCleanup = () => {
          w.removeEventListener('message', onMessage);
          w.removeEventListener('error', onError);
        };
      } catch {
        runSyncFallback();
      }
    };

    const pending = getPendingConnectivityMemo(cacheKey);
    if (pending) {
      setProgressStage('Waiting for background board prewarm…');
      void pending.then((prewarmed) => {
        if (connReqIdRef.current !== reqId) return;
        if (prewarmed) {
          setGraph(prewarmed);
          setIsBuilding(false);
          return;
        }
        startWorker();
      });
      return () => {
        activeCleanup?.();
      };
    }

    setProgressStage('Checking saved browser cache…');
    void loadPersistedConnectivityGraph(effectiveBoardKey)
      .then((persisted) => {
        if (connReqIdRef.current !== reqId) return;
        if (persisted) {
          setCachedConnectivityMemo({ ...cacheKey, value: persisted });
          setGraph(persisted);
          setIsBuilding(false);
          return;
        }
        startWorker();
      })
      .catch(() => {
        startWorker();
      });

    return () => {
      activeCleanup?.();
    };
  }, [effectiveBoardKey, nets, pins, bomRows, ipcGeometry, rawXml, emptyGraph, retryNonce]);

  useEffect(() => {
    return () => {
      connWorkerRef.current?.terminate();
      connWorkerRef.current = null;
    };
  }, []);
  const layers = useMemo(() => allLayers(graph), [graph]);
  const storageKey = `connectivity:${boardKey || boardName || 'board'}`;

  const [tab, setTab] = useState<TabId>('nets');
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState<NetClass | 'all'>('all');
  const [layerFilter, setLayerFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('fanout');
  const [onlyWarnings, setOnlyWarnings] = useState(false);
  const [selectedNetId, setSelectedNetId] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [persistedState, setPersistedState] = useState<{ key: string; data: Persisted }>(() => ({
    key: storageKey,
    data: loadPersisted(storageKey),
  }));
  const persisted = persistedState.key === storageKey ? persistedState.data : loadPersisted(storageKey);
  const setPersisted = useCallback((updater: Persisted | ((prev: Persisted) => Persisted)) => {
    setPersistedState((prev) => {
      const base = prev.key === storageKey ? prev.data : loadPersisted(storageKey);
      const next = typeof updater === 'function' ? updater(base) : updater;
      return { key: storageKey, data: next };
    });
  }, [storageKey]);
  const [setName, setSetName] = useState('');
  const [redact, setRedact] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [pathFrom, setPathFrom] = useState('');
  const [pathTo, setPathTo] = useState('');
  const [pathMode, setPathMode] = useState<'logical' | 'power'>('logical');
  const [avoidRails, setAvoidRails] = useState(true);
  const [pathResults, setPathResults] = useState<PathResult[]>([]);
  const [treeDepth, setTreeDepth] = useState(4);
  const [voltageRailsOnly, setVoltageRailsOnly] = useState(true);
  const [powerTree, setPowerTree] = useState<PowerTreeResult | null>(null);
  const [powerTreeModalOpen, setPowerTreeModalOpen] = useState(false);
  const [graphDepth, setGraphDepth] = useState(2);
  const [collapseRails, setCollapseRails] = useState(true);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const searchRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useEffect(() => {
    setPersistedState((prev) => (prev.key === storageKey ? prev : { key: storageKey, data: loadPersisted(storageKey) }));
  }, [storageKey]);
  useEffect(() => {
    if (persistedState.key !== storageKey) return;
    const res = safeStorageSet(storageKey, JSON.stringify(persistedState.data));
    if (!res.ok && res.quotaExceeded) {
      onToast?.('Browser storage quota reached — connectivity bookmarks could not be saved.');
    }
  }, [onToast, persistedState, storageKey]);

  const selectedNet: ConnNet | null = selectedNetId ? graph.netById.get(selectedNetId) ?? null : null;
  const highlightedById = useMemo(
    () => new Map(highlightedNets.map((h) => [h.netId, h.color])),
    [highlightedNets],
  );

  const selectNet = useCallback((netId: string | null, pushHistory = true) => {
    setSelectedNetId(netId);
    if (netId && pushHistory) {
      setHistory((prev) => {
        const base = prev.slice(0, historyIdx + 1);
        if (base[base.length - 1] === netId) return prev;
        const next = [...base, netId].slice(-50);
        setHistoryIdx(next.length - 1);
        return next;
      });
    }
  }, [historyIdx]);

  // Cross-probe in: external selection (pin/component/net) selects its net.
  const lastSelectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectionId || selectionId === lastSelectionRef.current) return;
    lastSelectionRef.current = selectionId;
    const resolved = resolveEndpoint(graph, selectionId);
    if (!resolved) return;
    if (resolved.kind === 'net') selectNet(resolved.id, false);
    else if (resolved.kind === 'pin') {
      const netId = graph.pinById.get(resolved.id)?.netId;
      if (netId) selectNet(netId, false);
    }
  }, [selectionId, graph, selectNet]);

  const goHistory = (delta: number) => {
    const idx = historyIdx + delta;
    if (idx < 0 || idx >= history.length) return;
    setHistoryIdx(idx);
    setSelectedNetId(history[idx]);
  };

  const filtered = useMemo(() => {
    const list = filterNets(graph, {
      query,
      classes: classFilter === 'all' ? undefined : [classFilter],
      layer: layerFilter || undefined,
      onlyWarnings,
    });
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name': return a.name.localeCompare(b.name);
        case 'length': return b.traceLengthMm - a.traceLengthMm;
        case 'vias': return b.viaCount - a.viaCount;
        case 'warnings': return b.warnings.length - a.warnings.length || b.fanout - a.fanout;
        case 'fanout':
        default: return b.fanout - a.fanout || a.name.localeCompare(b.name);
      }
    });
  }, [graph, query, classFilter, layerFilter, onlyWarnings, sortKey]);

  const highlight = useCallback((net: ConnNet) => {
    const color = highlightedById.get(net.id)
      ?? nextHighlightColor([...highlightedById.values()]);
    onHighlightNet(net.id, net.name, color);
  }, [highlightedById, onHighlightNet]);

  const crossProbeNet = useCallback((net: ConnNet) => {
    selectNet(net.id);
    highlight(net);
    onFocusElement(net.id);
    onSelectElement?.(net.id);
  }, [selectNet, highlight, onFocusElement, onSelectElement]);

  const isolateNet = (net: ConnNet) => {
    onClearHighlights?.();
    onHighlightNet(net.id, net.name, nextHighlightColor([]));
    onFocusElement(net.id);
    selectNet(net.id);
  };

  const toggleBookmark = (netId: string) => {
    setPersisted((p) => ({
      ...p,
      bookmarks: p.bookmarks.includes(netId)
        ? p.bookmarks.filter((id) => id !== netId)
        : [...p.bookmarks, netId],
    }));
  };

  const exportFile = (kind: 'json' | 'graph' | 'netlist' | 'pinnet' | 'md') => {
    const stem = safeFileStem(boardName);
    const opts = { boardName, redact };
    const files = {
      json: [`${stem}-connectivity.json`, serializeConnectivityJson(graph, opts), 'application/json'],
      graph: [`${stem}-connectivity-graph.json`, serializeGraphJson(graph, opts), 'application/json'],
      netlist: [`${stem}-netlist.csv`, serializeNetlistCsv(graph, opts), 'text/csv;charset=utf-8'],
      pinnet: [`${stem}-pin-net.csv`, serializePinNetCsv(graph, opts), 'text/csv;charset=utf-8'],
      md: [`${stem}-connectivity.md`, serializeConnectivityMarkdown(graph, opts), 'text/markdown;charset=utf-8'],
    } as const;
    const [name, content, mime] = files[kind];
    downloadTextFile(content, name, mime);
    onToast?.(`Exported ${name}${redact ? ' (redacted)' : ''}`);
  };

  const runPath = () => {
    if (!pathFrom.trim() || !pathTo.trim()) return;
    if (pathMode === 'power') {
      setPathResults(findPowerRailPaths(graph, pathFrom, pathTo, 3));
    } else {
      setPathResults(findAlternatePaths(graph, pathFrom, pathTo, 3, { avoidPowerGround: avoidRails }));
    }
  };

  const runPowerTree = (rootOverride?: string) => {
    const root = (rootOverride ?? pathFrom).trim();
    if (!root) return;
    if (rootOverride) setPathFrom(rootOverride);
    setPowerTree(buildPowerTreeFromRail(graph, root, treeDepth, { voltageRailsOnly }));
  };

  const highlightPathNets = (netIds: readonly string[], focusCompId?: string) => {
    if (netIds.length === 0) return;
    onClearHighlights?.();
    const used: string[] = [];
    for (const nid of netIds.slice(0, 12)) {
      const n = graph.netById.get(nid);
      if (!n) continue;
      const color = nextHighlightColor(used);
      used.push(color);
      onHighlightNet(n.id, n.name, color);
    }
    if (focusCompId) onFocusElement(focusCompId);
    else if (netIds[0]) onFocusElement(netIds[0]);
    onToast?.(`Highlighted ${Math.min(netIds.length, 12)} rail/signal net(s) in 3D.`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
    if (e.key === 'Escape' && typing) { (target as HTMLInputElement).blur(); return; }
    if (typing) return;
    if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
    else if (e.key === 'j' || e.key === 'k') {
      const idx = filtered.findIndex((n) => n.id === selectedNetId);
      const next = filtered[Math.max(0, Math.min(filtered.length - 1, idx + (e.key === 'j' ? 1 : -1)))];
      if (next) selectNet(next.id);
    } else if (e.key === 'h' && selectedNet) highlight(selectedNet);
    else if (e.key === 'b' && selectedNet) toggleBookmark(selectedNet.id);
    else if (e.altKey && e.key === 'ArrowLeft') goHistory(-1);
    else if (e.altKey && e.key === 'ArrowRight') goHistory(1);
  };

  useEffect(() => {
    if (!focusNetName || !focusRequestToken || graph.nets.length === 0) return;
    const norm = focusNetName.trim().toLowerCase();
    const match = graph.nets.find((n) => n.name.toLowerCase() === norm || n.id.toLowerCase() === norm);
    setTab('nets');
    setClassFilter('all');
    setLayerFilter('');
    if (match) {
      setQuery(match.name);
      selectNet(match.id);
    } else {
      setQuery(focusNetName);
    }
  }, [focusNetName, focusRequestToken, graph.nets, selectNet]);

  if (isBuilding) {
    return (
      <div
        id="connectivity-panel"
        data-testid="connectivity-panel"
        role="status"
        aria-live="polite"
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-300"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-500/30 bg-cyan-500/10">
          <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-cyan-300">Building connectivity &amp; power graph…</div>
          <div className="text-[11px] text-cyan-200/80">{progressStage}</div>
          <div className="text-[11px] text-slate-400">
            {nets.length.toLocaleString()} nets · {pins.length.toLocaleString()} pins ·{' '}
            <span className="tabular-nums text-slate-200">{elapsedSec}s elapsed</span>
          </div>
          <div className="max-w-xs text-[10px] text-slate-500">
            Results are cached in your browser for instant reloads.
          </div>
        </div>
        <button
          type="button"
          onClick={cancelBuild}
          className="mt-1 inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
        >
          <X className="h-3 w-3" /> Cancel
        </button>
      </div>
    );
  }

  if (cancelled) {
    return (
      <div
        id="connectivity-panel"
        data-testid="connectivity-panel"
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-400"
      >
        <div className="font-medium text-slate-200">Connectivity graph build cancelled.</div>
        <button
          type="button"
          onClick={retryBuild}
          className="inline-flex items-center gap-1 rounded border border-cyan-600/60 bg-cyan-950/60 px-3 py-1 text-[11px] text-cyan-200 hover:bg-cyan-900/60"
        >
          Retry Build
        </button>
      </div>
    );
  }

  if (graph.nets.length === 0 && graph.components.length === 0) {
    return (
      <div id="connectivity-panel" data-testid="connectivity-panel" className="p-4 text-xs text-slate-400">
        Load a board to explore connectivity: net graph, cross-probe, pathfinding and integrity checks
        appear here once nets, pins or IPC-2581 geometry are available.
      </div>
    );
  }

  const a = graph.analytics;
  const btn = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40';
  const inputCls = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

  return (
    <div
      id="connectivity-panel"
      data-testid="connectivity-panel"
      className="flex h-full flex-col overflow-hidden text-xs text-slate-200"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Connectivity graph and net cross-probe. Press slash to search, J and K to move, H to highlight, B to bookmark."
    >
      {/* header / summary */}
      <div className="space-y-2 border-b border-slate-800 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <Network className="h-3.5 w-3.5" /> Connectivity &amp; Cross-Probe
          </span>
          <span className="inline-flex gap-1">
            <button type="button" className={btn} disabled={historyIdx <= 0} onClick={() => goHistory(-1)} aria-label="Back in net history"><ArrowLeft className="h-3 w-3" /></button>
            <button type="button" className={btn} disabled={historyIdx >= history.length - 1} onClick={() => goHistory(1)} aria-label="Forward in net history"><ArrowRight className="h-3 w-3" /></button>
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
          {[
            ['Nets', String(a.netCount)],
            ['Components', String(a.componentCount)],
            ['Islands', String(a.islands.length)],
            ['TP cover', `${Math.round(a.testpointCoverage.ratio * 100)}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded bg-slate-900/80 px-1 py-1">
              <div className="text-[9px] uppercase tracking-wide text-slate-400">{label}</div>
              <div className="text-slate-100">{value}</div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Connectivity views">
          {([['nets', 'Nets'], ['graph', 'Graph'], ['path', 'Path'], ['checks', `Checks (${graph.checks.length})`], ['saved', 'Saved']] as Array<[TabId, string]>).map(([id, label]) => (
            <button
              key={id} type="button" role="tab" aria-selected={id === 'path' ? tab === 'path' && pathMode === 'logical' : tab === id}
              data-testid={`connectivity-tab-${id}`}
              onClick={() => {
                if (id === 'path') setPathMode('logical');
                setTab(id);
              }}
              className={`rounded px-2 py-0.5 text-[11px] ${(id === 'path' ? tab === 'path' && pathMode === 'logical' : tab === id) ? 'bg-cyan-800 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
            >
              {label}
            </button>
          ))}
          <button
            type="button" role="tab" aria-selected={tab === 'path' && pathMode === 'power'}
            data-testid="connectivity-tab-power"
            onClick={() => {
              setPathMode('power');
              setTab('path');
            }}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${tab === 'path' && pathMode === 'power' ? 'bg-amber-700 text-white' : 'bg-slate-800 text-amber-300 hover:bg-slate-700'}`}
          >
            <Zap className="h-3 w-3" /> Power Tree
          </button>
          {highlightedNets.length > 0 && onClearHighlights && (
            <button type="button" className={`${btn} ml-auto text-rose-300`} onClick={onClearHighlights}>
              <Trash2 className="h-3 w-3" /> Clear highlights ({highlightedNets.length})
            </button>
          )}
        </div>
        <details id="connectivityExportDetails" className="rounded border border-slate-800/80 bg-slate-900/50 px-2 py-1">
          <summary className="cursor-pointer text-[10px] font-medium text-slate-300">
            Export Connectivity Data
          </summary>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {([['json', 'JSON'], ['graph', 'Graph JSON'], ['netlist', 'Netlist CSV'], ['pinnet', 'Pin-Net CSV'], ['md', 'Report MD']] as const).map(([kind, label]) => (
              <button key={kind} type="button" className={btn} onClick={() => exportFile(kind)}>
                <Download className="h-3 w-3" /> {label}
              </button>
            ))}
            <label className="ml-auto inline-flex items-center gap-1 text-[10px] text-slate-400">
              <input type="checkbox" checked={redact} onChange={(e) => setRedact(e.target.checked)} aria-label="Redact exports" />
              Redact exports
            </label>
          </div>
        </details>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'nets' && (
          <NetsTab
            graph={graph} filtered={filtered} query={query} setQuery={setQuery}
            searchRef={searchRef} classFilter={classFilter} setClassFilter={setClassFilter}
            layerFilter={layerFilter} setLayerFilter={setLayerFilter} layers={layers}
            sortKey={sortKey} setSortKey={setSortKey}
            onlyWarnings={onlyWarnings} setOnlyWarnings={setOnlyWarnings}
            selectedNet={selectedNet} highlightedById={highlightedById}
            bookmarks={persisted.bookmarks} scrollTop={scrollTop} setScrollTop={setScrollTop}
            onSelect={selectNet} onCrossProbe={crossProbeNet} onIsolate={isolateNet}
            onHighlight={highlight} onRemoveHighlight={onRemoveHighlight}
            onFocusElement={onFocusElement} onSelectElement={onSelectElement}
            onIsolateLayerNames={props.onIsolateLayerNames}
            onToggleBookmark={toggleBookmark}
            onPathEndpoint={(spec, which) => { if (which === 'from') setPathFrom(spec); else setPathTo(spec); setTab('path'); }}
          />
        )}
        {tab === 'graph' && (
          <GraphTab
            graph={graph} centerNet={selectedNet ?? filtered[0] ?? graph.nets[0] ?? null}
            depth={graphDepth} setDepth={setGraphDepth}
            collapseRails={collapseRails} setCollapseRails={setCollapseRails}
            view={view} setView={setView} svgRef={svgRef} dragRef={dragRef}
            onSelectNet={(id) => selectNet(id)}
            onCrossProbe={crossProbeNet}
            onFocusElement={onFocusElement}
            boardName={boardName} onToast={onToast}
          />
        )}
        {tab === 'path' && (
          <PathTab
            graph={graph} pathFrom={pathFrom} setPathFrom={setPathFrom}
            pathTo={pathTo} setPathTo={setPathTo}
            pathMode={pathMode} setPathMode={setPathMode}
            avoidRails={avoidRails} setAvoidRails={setAvoidRails}
            results={pathResults} onRun={runPath}
            treeDepth={treeDepth} setTreeDepth={setTreeDepth}
            voltageRailsOnly={voltageRailsOnly} setVoltageRailsOnly={(v) => {
              setVoltageRailsOnly(v);
              if (pathFrom.trim() && powerTree) {
                setPowerTree(buildPowerTreeFromRail(graph, pathFrom.trim(), treeDepth, { voltageRailsOnly: v }));
              }
            }}
            powerTree={powerTree} onRunTree={runPowerTree}
            onExpandModal={() => setPowerTreeModalOpen(true)}
            onHighlightNets={highlightPathNets}
            xrayActive={props.xrayActive}
            onShowPlanes={props.onShowPlanes}
            onStep={(kind, id, label) => {
              if (kind === 'net') { const n = graph.netById.get(id); if (n) crossProbeNet(n); }
              else { onFocusElement(id); onSelectElement?.(id); onToast?.(label); }
            }}
            onCopy={async (text) => { onToast?.(await copyToClipboard(text) ? 'Report copied' : 'Copy failed'); }}
          />
        )}
        {powerTreeModalOpen && powerTree?.found && (
          <PowerTreeModal
            tree={powerTree}
            onClose={() => setPowerTreeModalOpen(false)}
            onReroot={(netName) => runPowerTree(netName)}
            onHighlightNets={highlightPathNets}
            onStep={(kind, id, label) => {
              if (kind === 'net') { const n = graph.netById.get(id); if (n) crossProbeNet(n); }
              else { onFocusElement(id); onSelectElement?.(id); onToast?.(label); }
            }}
            onCopy={async (text) => { onToast?.(await copyToClipboard(text) ? 'Report copied' : 'Copy failed'); }}
          />
        )}
        {tab === 'checks' && (
          <div className="space-y-1.5 p-2.5" data-testid="connectivity-checks">
            {graph.checks.length === 0 && (
              <p className="text-slate-400">No integrity findings. Logical connectivity looks consistent with the available geometry.</p>
            )}
            {graph.checks.slice(0, 200).map((check) => (
              <div key={check.id} className="rounded border border-slate-800 bg-slate-900/80 p-2">
                <div className="flex items-start justify-between gap-2">
                  <span className={`font-semibold ${check.severity === 'error' ? 'text-rose-300' : check.severity === 'warning' ? 'text-amber-300' : 'text-slate-300'}`}>
                    {check.title}
                  </span>
                  <span className="shrink-0 rounded border border-slate-700 px-1 text-[9px] uppercase text-slate-400">
                    {check.severity} · {check.confidence}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{check.detail}</p>
                <div className="mt-1 flex gap-1">
                  {check.netId && graph.netById.get(check.netId) && (
                    <button type="button" className={btn} onClick={() => crossProbeNet(graph.netById.get(check.netId!)!)}>
                      <Crosshair className="h-3 w-3" /> Cross-probe net
                    </button>
                  )}
                  {onCreateFinding && (
                    <button
                      type="button" className={btn}
                      onClick={() => {
                        onCreateFinding({
                          title: check.title, description: check.detail,
                          severity: check.severity, category: 'connectivity',
                          evidence: check.evidence.map((e) => ({ kind: e.kind, label: e.label, id: check.netId })),
                        });
                        onToast?.('Finding created from connectivity check');
                      }}
                    >
                      <Plus className="h-3 w-3" /> Create finding
                    </button>
                  )}
                </div>
              </div>
            ))}
            {graph.checks.length > 200 && <p className="text-slate-500">Showing first 200 of {graph.checks.length} checks; export the report for the full list.</p>}
          </div>
        )}
        {tab === 'saved' && (
          <div className="space-y-3 p-2.5" data-testid="connectivity-saved">
            <section>
              <h3 className="mb-1 font-semibold text-slate-300">Bookmarked nets</h3>
              {persisted.bookmarks.length === 0 && <p className="text-slate-500">No bookmarks yet — select a net and press B or the bookmark button.</p>}
              <div className="flex flex-wrap gap-1">
                {persisted.bookmarks.map((id) => {
                  const net = graph.netById.get(id);
                  if (!net) return null;
                  return (
                    <span key={id} className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5">
                      <button type="button" className="font-mono text-[11px] hover:text-cyan-300" onClick={() => crossProbeNet(net)}>{net.name}</button>
                      <button type="button" aria-label={`Remove bookmark ${net.name}`} onClick={() => toggleBookmark(id)}><X className="h-3 w-3 text-slate-400" /></button>
                    </span>
                  );
                })}
              </div>
            </section>
            <section>
              <h3 className="mb-1 font-semibold text-slate-300">Saved net sets</h3>
              <div className="flex gap-1">
                <input
                  className={`${inputCls} min-w-0 flex-1`} value={setName}
                  onChange={(e) => setSetName(e.target.value)}
                  placeholder="Set name (saves current highlights, else bookmarks)"
                  aria-label="Net set name"
                />
                <button
                  type="button" className={btn}
                  onClick={() => {
                    const netIds = highlightedNets.length > 0 ? highlightedNets.map((h) => h.netId) : persisted.bookmarks;
                    if (netIds.length === 0) { onToast?.('Highlight or bookmark nets first'); return; }
                    const name = setName.trim() || `Set ${persisted.sets.length + 1}`;
                    setPersisted((p) => ({ ...p, sets: [...p.sets, { name, netIds, createdAt: Date.now() }] }));
                    setSetName('');
                    onToast?.(`Saved net set "${name}" (${netIds.length} nets)`);
                  }}
                >
                  <Plus className="h-3 w-3" /> Save set
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {persisted.sets.map((set, i) => (
                  <div key={`${set.name}-${set.createdAt}`} className="flex items-center gap-2 rounded border border-slate-800 bg-slate-900/80 px-2 py-1">
                    <span className="min-w-0 flex-1 truncate">{set.name} <span className="text-slate-500">({set.netIds.length} nets)</span></span>
                    <button
                      type="button" className={btn}
                      onClick={() => {
                        const used: string[] = [];
                        for (const id of set.netIds) {
                          const net = graph.netById.get(id);
                          if (!net) continue;
                          const color = nextHighlightColor(used);
                          used.push(color);
                          onHighlightNet(net.id, net.name, color);
                        }
                        onToast?.(`Applied net set "${set.name}"`);
                      }}
                    >
                      <Highlighter className="h-3 w-3" /> Apply
                    </button>
                    <button
                      type="button" className={btn} aria-label={`Delete set ${set.name}`}
                      onClick={() => setPersisted((p) => ({ ...p, sets: p.sets.filter((_, j) => j !== i) }))}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {persisted.sets.length === 0 && <p className="text-slate-500">No saved sets for this board yet.</p>}
              </div>
            </section>
            <p className="text-[10px] text-slate-500">Bookmarks and sets persist per board in local storage. Shortcuts: / search · J/K move · H highlight · B bookmark · Alt+←/→ history.</p>
          </div>
        )}
      </div>
    </div>
  );
}

type Graph = ConnectivityGraph;
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const inputCls = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

function ClassBadge({ netClass }: { netClass: NetClass }) {
  return (
    <span className={`shrink-0 rounded border px-1 text-[9px] font-semibold uppercase ${CLASS_BADGE[netClass]}`}>
      {netClass}
    </span>
  );
}

interface NetsTabProps {
  graph: Graph;
  filtered: ConnNet[];
  query: string; setQuery: (v: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  classFilter: NetClass | 'all'; setClassFilter: (v: NetClass | 'all') => void;
  layerFilter: string; setLayerFilter: (v: string) => void; layers: string[];
  sortKey: SortKey; setSortKey: (v: SortKey) => void;
  onlyWarnings: boolean; setOnlyWarnings: (v: boolean) => void;
  selectedNet: ConnNet | null;
  highlightedById: Map<string, string>;
  bookmarks: string[];
  scrollTop: number; setScrollTop: (v: number) => void;
  onSelect: (id: string) => void;
  onCrossProbe: (net: ConnNet) => void;
  onIsolate: (net: ConnNet) => void;
  onHighlight: (net: ConnNet) => void;
  onRemoveHighlight?: (netId: string) => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onIsolateLayerNames?: (layerNames: string[]) => void;
  onToggleBookmark: (netId: string) => void;
  onPathEndpoint: (spec: string, which: 'from' | 'to') => void;
}

function NetsTab(p: NetsTabProps) {
  const { graph, filtered, selectedNet } = p;
  const listRef = useRef<HTMLDivElement>(null);
  const start = Math.max(0, Math.floor(p.scrollTop / ROW_H) - 4);
  const visible = filtered.slice(start, start + Math.ceil(LIST_H / ROW_H) + 8);
  const classes = Object.keys(graph.analytics.classCounts) as NetClass[];

  useEffect(() => {
    p.setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [p.query, p.classFilter, p.layerFilter, p.sortKey, p.onlyWarnings]);

  const pinsByComponent = useMemo(() => {
    const map = new Map<string, Array<{ pinId: string; key: string; number: string; name: string; padLayers: string[] }>>();
    if (!selectedNet) return map;
    for (const pid of selectedNet.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const list = map.get(pin.componentId) ?? [];
      list.push({ pinId: pin.id, key: pin.key, number: pin.number, name: pin.name, padLayers: pin.padLayers });
      map.set(pin.componentId, list);
    }
    return map;
  }, [graph, selectedNet]);

  const diffPartner = selectedNet
    ? graph.analytics.diffPairs.find((d) => d.positiveNetId === selectedNet.id || d.negativeNetId === selectedNet.id)
    : undefined;
  const partnerNet = diffPartner
    ? graph.netById.get(diffPartner.positiveNetId === selectedNet?.id ? diffPartner.negativeNetId : diffPartner.positiveNetId)
    : undefined;
  const bus = selectedNet ? graph.analytics.buses.find((b) => b.netIds.includes(selectedNet.id)) : undefined;
  const hood = useMemo(
    () => (selectedNet ? neighborhood(graph, selectedNet.id, 2) : null),
    [graph, selectedNet],
  );

  return (
    <div className="p-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
        <input
          ref={p.searchRef}
          id="connectivity-net-search"
          data-testid="connectivity-net-search"
          type="text" value={p.query} onChange={(e) => { p.setQuery(e.target.value); p.setScrollTop(0); }}
          placeholder="Search nets…  ( / )"
          aria-label="Search nets"
          className={`${inputCls} w-full py-1.5 pl-7 pr-2`}
        />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <select aria-label="Filter by net class" className={inputCls} value={p.classFilter}
          onChange={(e) => p.setClassFilter(e.target.value as NetClass | 'all')}>
          <option value="all">All classes</option>
          {classes.map((c) => <option key={c} value={c}>{c} ({graph.analytics.classCounts[c]})</option>)}
        </select>
        {p.layers.length > 0 && (
          <select aria-label="Filter by layer" className={inputCls} value={p.layerFilter}
            onChange={(e) => p.setLayerFilter(e.target.value)}>
            <option value="">All layers</option>
            {p.layers.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        )}
        <select aria-label="Sort nets" className={inputCls} value={p.sortKey}
          onChange={(e) => p.setSortKey(e.target.value as SortKey)}>
          <option value="fanout">Fanout</option>
          <option value="name">Name</option>
          <option value="length">Copper length</option>
          <option value="vias">Vias</option>
          <option value="warnings">Warnings</option>
        </select>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={p.onlyWarnings} onChange={(e) => p.setOnlyWarnings(e.target.checked)} />
          Warnings only
        </label>
        <span className="ml-auto text-[10px] text-slate-500">{filtered.length} nets</span>
      </div>

      {/* virtualized net list */}
      <div
        ref={listRef}
        className="mt-1.5 overflow-y-auto rounded border border-slate-800"
        style={{ height: LIST_H }}
        onScroll={(e) => p.setScrollTop((e.target as HTMLDivElement).scrollTop)}
        role="listbox" aria-label="Nets"
      >
        {filtered.length === 0 && <p className="p-3 text-slate-500">No nets match the current filters.</p>}
        <div style={{ height: filtered.length * ROW_H, position: 'relative' }}>
          {visible.map((net, i) => {
            const color = p.highlightedById.get(net.id);
            const selected = selectedNet?.id === net.id;
            return (
              <div
                key={net.id}
                data-testid="connectivity-net-row"
                data-net-id={net.id}
                role="option" aria-selected={selected}
                className={`absolute left-0 right-0 flex cursor-pointer items-center gap-1.5 px-2 ${selected ? 'bg-cyan-950/70' : 'hover:bg-slate-900'}`}
                style={{ top: (start + i) * ROW_H, height: ROW_H }}
                onClick={() => p.onSelect(net.id)}
                onDoubleClick={() => p.onCrossProbe(net)}
                title={`${net.name} — double-click to cross-probe`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-600"
                  style={{ background: color ?? CLASS_COLORS[net.netClass] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-semibold text-slate-100">{net.name}</span>
                <ClassBadge netClass={net.netClass} />
                <span className="shrink-0 font-mono text-[10px] text-slate-400" title="Pins / components">
                  {net.fanout}p·{net.degree}c
                </span>
                {net.layers.length > 0 && <span className="hidden shrink-0 text-[9px] text-slate-500 sm:inline">{net.layers.length}L</span>}
                {net.hasTestpoint && <span className="shrink-0 text-[9px] font-bold text-green-400" title={`Testpoint ${net.testpointRefDes.join(', ')}`}>TP</span>}
                {net.warnings.length > 0 && (
                  <span className="inline-flex shrink-0 items-center text-amber-400" title={net.warnings.join('; ')}>
                    <ShieldAlert className="h-3 w-3" />
                  </span>
                )}
                <button type="button" aria-label={`Highlight net ${net.name}`} className="shrink-0 rounded p-0.5 text-slate-400 hover:text-cyan-300"
                  onClick={(e) => { e.stopPropagation(); p.onHighlight(net); }}>
                  <Highlighter className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* net detail */}
      {selectedNet ? (
        <div className="mt-2 space-y-2 rounded border border-slate-800 bg-slate-900/80 p-2" data-testid="connectivity-net-detail">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-bold text-slate-50">{selectedNet.name}</span>
            <ClassBadge netClass={selectedNet.netClass} />
            <span className="text-[10px] text-slate-500">
              {selectedNet.confidence} · sources: {selectedNet.sources.join(', ')}
            </span>
            <span className="ml-auto inline-flex gap-1">
              <button type="button" className={btnCls} onClick={() => p.onCrossProbe(selectedNet)}><Crosshair className="h-3 w-3" /> Cross-probe</button>
              <button type="button" className={btnCls} onClick={() => p.onIsolate(selectedNet)}><Focus className="h-3 w-3" /> Isolate</button>
              <button type="button" className={btnCls} aria-label="Toggle bookmark" onClick={() => p.onToggleBookmark(selectedNet.id)}>
                <Bookmark className={`h-3 w-3 ${p.bookmarks.includes(selectedNet.id) ? 'fill-amber-300 text-amber-300' : ''}`} />
              </button>
              {p.highlightedById.has(selectedNet.id) && p.onRemoveHighlight && (
                <button type="button" className={btnCls} onClick={() => p.onRemoveHighlight!(selectedNet.id)}>
                  <X className="h-3 w-3" /> Unhighlight
                </button>
              )}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
            {[
              ['Pins', String(selectedNet.fanout)],
              ['Components', String(selectedNet.degree)],
              ['Copper', `${selectedNet.traceLengthMm.toFixed(1)}mm`],
              ['Vias/Pads', `${selectedNet.viaCount}/${selectedNet.padCount}`],
              ['Layers', selectedNet.layers.join(', ') || '—'],
              ['Sides', selectedNet.sides.join(', ') || '—'],
              ['Islands', selectedNet.physicalIslands === null ? 'unknown' : String(selectedNet.physicalIslands)],
              ['Testpoint', selectedNet.hasTestpoint ? selectedNet.testpointRefDes.join(', ') : 'none'],
            ].map(([label, value]) => (
              <div key={label} className="rounded bg-slate-950/70 px-1 py-1">
                <div className="text-[9px] uppercase text-slate-500">{label}</div>
                <div className="truncate text-slate-100" title={value}>{value}</div>
              </div>
            ))}
          </div>
          {selectedNet.warnings.length > 0 && (
            <p className="text-[11px] text-amber-300">⚠ {selectedNet.warnings.join(' · ')}</p>
          )}
          {selectedNet.evidence.length > 0 && (
            <p className="text-[10px] text-slate-500">
              Evidence: {selectedNet.evidence.map((e) => `${e.label} (${e.confidence})`).join('; ')}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btnCls} onClick={() => p.onPathEndpoint(selectedNet.name, 'from')}><Route className="h-3 w-3" /> Path from here</button>
            <button type="button" className={btnCls} onClick={() => p.onPathEndpoint(selectedNet.name, 'to')}><Route className="h-3 w-3" /> Path to here</button>
            {p.onIsolateLayerNames && selectedNet.layers.length > 0 && (
              <button
                type="button"
                className={btnCls}
                onClick={() => p.onIsolateLayerNames!(selectedNet.layers)}
                title={`Isolate layers: ${selectedNet.layers.join(', ')}`}
              >
                <Layers className="h-3 w-3" /> Isolate Layers
              </button>
            )}
            {partnerNet && (
              <button type="button" className={btnCls} onClick={() => p.onCrossProbe(partnerNet)}>
                <GitBranch className="h-3 w-3" /> Diff partner {partnerNet.name} (Δ{Math.abs(diffPartner!.deltaLengthMm).toFixed(2)}mm)
              </button>
            )}
            {hood && <span className="self-center text-[10px] text-slate-500">2-hop: {hood.componentIds.length} components, {hood.netIds.length} nets</span>}
          </div>
          {bus && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-slate-400">Bus {bus.name}:</span>
              {bus.netIds.map((id) => {
                const member = graph.netById.get(id);
                if (!member) return null;
                return (
                  <button key={id} type="button" onClick={() => p.onSelect(id)}
                    className={`rounded border px-1 font-mono text-[10px] ${id === selectedNet.id ? 'border-cyan-500 text-cyan-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    {member.name}
                  </button>
                );
              })}
              {bus.missingIndices.length > 0 && <span className="text-[10px] text-amber-400">missing {bus.missingIndices.join(', ')}</span>}
            </div>
          )}
          <div className="space-y-1">
            {[...pinsByComponent.entries()].map(([compId, compPins]) => {
              const comp = graph.componentById.get(compId);
              return (
                <div key={compId} className="flex flex-wrap items-center gap-1">
                  <button type="button" className="font-mono text-[11px] font-semibold text-slate-100 hover:text-cyan-300"
                    title={`${comp?.partNumber ?? ''} ${comp?.packageName ?? ''} (${comp?.kind ?? ''})`}
                    onClick={() => { p.onFocusElement(compId); p.onSelectElement?.(compId); }}>
                    {comp?.refDes ?? compId}
                  </button>
                  <span className="text-[9px] uppercase text-slate-500">{comp?.kind}</span>
                  {compPins.map((pin) => (
                    <button key={pin.pinId} type="button"
                      className="rounded border border-slate-700 bg-slate-800 px-1 font-mono text-[10px] hover:border-cyan-500"
                      title={`${pin.key}${pin.name ? ` (${pin.name})` : ''}${pin.padLayers.length ? ` · pads ${pin.padLayers.join(', ')}` : ''}`}
                      onClick={() => { p.onFocusElement(pin.pinId); p.onSelectElement?.(pin.pinId); }}>
                      .{pin.number}{pin.name ? ` ${pin.name}` : ''}
                    </button>
                  ))}
                </div>
              );
            })}
            {pinsByComponent.size === 0 && <p className="text-slate-500">No pins recorded for this net (declared net only).</p>}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-slate-500">Select a net to see its pins grouped by component, physical stats and evidence. Double-click cross-probes in 3D.</p>
      )}
    </div>
  );
}

interface GraphTabProps {
  graph: Graph;
  centerNet: ConnNet | null;
  depth: number; setDepth: (v: number) => void;
  collapseRails: boolean; setCollapseRails: (v: boolean) => void;
  view: { x: number; y: number; k: number }; setView: (v: { x: number; y: number; k: number }) => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
  dragRef: React.RefObject<{ x: number; y: number; vx: number; vy: number } | null>;
  onSelectNet: (id: string) => void;
  onCrossProbe: (net: ConnNet) => void;
  onFocusElement: (id: string) => void;
  boardName: string;
  onToast?: (msg: string) => void;
}

function GraphTab(p: GraphTabProps) {
  const layout = useMemo(
    () => (p.centerNet
      ? layoutNeighborhood(p.graph, p.centerNet.id, p.depth, { collapsePowerGround: p.collapseRails })
      : { nodes: [], edges: [], truncated: false }),
    [p.graph, p.centerNet, p.depth, p.collapseRails],
  );
  const posByNode = useMemo(() => new Map(layout.nodes.map((n) => [n.nodeId, n])), [layout]);

  const exportSvg = () => {
    if (!p.svgRef.current) return;
    const text = new XMLSerializer().serializeToString(p.svgRef.current);
    downloadTextFile(text, `${safeFileStem(p.boardName)}-connectivity.svg`, 'image/svg+xml;charset=utf-8');
    p.onToast?.('Exported connectivity SVG');
  };
  const exportPng = () => {
    if (!p.svgRef.current) return;
    const text = new XMLSerializer().serializeToString(p.svgRef.current);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200; canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `${safeFileStem(p.boardName)}-connectivity.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
          p.onToast?.('Exported connectivity PNG');
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  if (!p.centerNet) return <p className="p-3 text-slate-500">Select a net first to centre the graph.</p>;
  return (
    <div className="p-2.5" data-testid="connectivity-graph-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-slate-400">Centre <span className="font-mono font-semibold text-slate-100">{p.centerNet.name}</span></span>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          Hops
          <input type="range" min={1} max={4} step={1} value={p.depth} aria-label="Graph hop depth"
            onChange={(e) => p.setDepth(Number(e.target.value))} />
          {p.depth}
        </label>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={p.collapseRails} onChange={(e) => p.setCollapseRails(e.target.checked)} />
          Collapse power/ground
        </label>
        <span className="ml-auto inline-flex gap-1">
          <button type="button" className={btnCls} aria-label="Zoom in" onClick={() => p.setView({ ...p.view, k: Math.min(4, p.view.k * 1.25) })}><ZoomIn className="h-3 w-3" /></button>
          <button type="button" className={btnCls} aria-label="Zoom out" onClick={() => p.setView({ ...p.view, k: Math.max(0.2, p.view.k / 1.25) })}><ZoomOut className="h-3 w-3" /></button>
          <button type="button" className={btnCls} onClick={() => p.setView({ x: 0, y: 0, k: 1 })}>Reset</button>
          <button type="button" className={btnCls} onClick={exportSvg}><Download className="h-3 w-3" /> SVG</button>
          <button type="button" className={btnCls} onClick={exportPng}><Download className="h-3 w-3" /> PNG</button>
        </span>
      </div>
      {layout.truncated && <p className="mt-1 text-[10px] text-amber-400">Graph sampled to {layout.nodes.length} nodes (nearest hops first) for responsiveness.</p>}
      <svg
        ref={p.svgRef}
        id="connectivity-graph"
        data-testid="connectivity-graph"
        viewBox="-340 -260 680 520"
        className="mt-1.5 h-[380px] w-full cursor-grab rounded border border-slate-800 bg-slate-950 active:cursor-grabbing"
        role="img"
        aria-label={`Connectivity graph centred on ${p.centerNet.name}, ${layout.nodes.length} nodes. Drag to pan, scroll to zoom, click a node to cross-probe.`}
        onPointerDown={(e) => { p.dragRef.current = { x: e.clientX, y: e.clientY, vx: p.view.x, vy: p.view.y }; }}
        onPointerMove={(e) => {
          const drag = p.dragRef.current;
          if (!drag) return;
          p.setView({ ...p.view, x: drag.vx + (e.clientX - drag.x), y: drag.vy + (e.clientY - drag.y) });
        }}
        onPointerUp={() => { p.dragRef.current = null; }}
        onPointerLeave={() => { p.dragRef.current = null; }}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          p.setView({ ...p.view, k: Math.max(0.2, Math.min(4, p.view.k * factor)) });
        }}
      >
        <g transform={`translate(${p.view.x} ${p.view.y}) scale(${p.view.k})`}>
          {layout.edges.map((edge) => {
            const from = posByNode.get(edge.from);
            const to = posByNode.get(edge.to);
            if (!from || !to) return null;
            return <line key={`${edge.from}|${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#334155" strokeWidth={1} />;
          })}
          {layout.nodes.map((node) => {
            const isCenter = node.ring === 0;
            const fill = node.kind === 'net'
              ? CLASS_COLORS[node.netClass ?? 'signal']
              : '#1e293b';
            const r = isCenter ? 16 : node.kind === 'net' ? 9 : 11;
            return (
              <g key={node.nodeId}
                transform={`translate(${node.x} ${node.y})`}
                className="cursor-pointer"
                onClick={() => {
                  if (node.kind === 'net') {
                    const net = p.graph.netById.get(node.id);
                    if (net) { p.onSelectNet(net.id); p.onCrossProbe(net); }
                  } else {
                    p.onFocusElement(node.id);
                  }
                }}
              >
                <title>{`${node.kind}: ${node.label} (degree ${node.degree})`}</title>
                {node.kind === 'net'
                  ? <circle r={r} fill={fill} fillOpacity={isCenter ? 1 : 0.75} stroke={isCenter ? '#fff' : '#0f172a'} strokeWidth={isCenter ? 2 : 1} />
                  : <rect x={-r} y={-r * 0.7} width={r * 2} height={r * 1.4} rx={3} fill={fill} stroke="#64748b" />}
                <text y={r + 11} textAnchor="middle" fontSize={10} fill="#cbd5e1" fontFamily="monospace">
                  {node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400" aria-label="Graph legend">
        <span>● net (colour = class)</span>
        <span>▭ component</span>
        {(Object.keys(CLASS_COLORS) as NetClass[]).slice(0, 8).map((c) => (
          <span key={c} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: CLASS_COLORS[c] }} /> {c}
          </span>
        ))}
      </div>
    </div>
  );
}

interface PathTabProps {
  graph: Graph;
  pathFrom: string; setPathFrom: (v: string) => void;
  pathTo: string; setPathTo: (v: string) => void;
  pathMode: 'logical' | 'power'; setPathMode: (v: 'logical' | 'power') => void;
  avoidRails: boolean; setAvoidRails: (v: boolean) => void;
  results: PathResult[];
  onRun: () => void;
  treeDepth: number; setTreeDepth: (v: number) => void;
  voltageRailsOnly: boolean; setVoltageRailsOnly: (v: boolean) => void;
  powerTree: PowerTreeResult | null;
  onRunTree: (rootOverride?: string) => void;
  onExpandModal: () => void;
  onHighlightNets: (netIds: readonly string[], focusCompId?: string) => void;
  xrayActive?: boolean;
  onShowPlanes?: () => void;
  onStep: (kind: string, id: string, label: string) => void;
  onCopy: (text: string) => void;
}

function PathTab(p: PathTabProps) {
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
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
            <input type="checkbox" checked={p.avoidRails} onChange={(e) => p.setAvoidRails(e.target.checked)} />
            Avoid power/ground shortcuts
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
        <div className="ml-auto flex items-center gap-1.5">
          {p.pathMode === 'power' && (
            <button type="button" data-testid="connectivity-power-tree-expand" className={btnCls}
              disabled={!p.pathFrom.trim()} onClick={() => p.onRunTree()}>
              <Network className="h-3 w-3" /> Expand Tree
            </button>
          )}
          <button type="button" data-testid="connectivity-path-find" className={btnCls}
            disabled={!p.pathFrom.trim() || !p.pathTo.trim()} onClick={p.onRun}>
            <Route className="h-3 w-3" /> Find path
          </button>
        </div>
      </div>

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
                  className={btnCls}
                  onClick={() => p.onHighlightNets(p.powerTree!.nodes.map((n) => n.netId))}
                >
                  <Highlighter className="h-3 w-3" /> 3D
                </button>
                <button
                  type="button"
                  className={btnCls}
                  onClick={() => p.onCopy(formatPowerTreeReport(p.powerTree!))}
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
                <button
                  type="button"
                  className={btnCls}
                  onClick={() => {
                    const rows = [
                      ['Depth', 'Rail Net', 'Via Component', 'Role', 'Pins', 'Vias', 'Layers', 'Top Loads'].join(','),
                      ...p.powerTree!.nodes.map((n) => [
                        n.depth,
                        `"${n.netName.replace(/"/g, '""')}"`,
                        `"${(n.viaComponentRef ?? '').replace(/"/g, '""')}"`,
                        `"${(n.viaComponentRole ?? '').replace(/"/g, '""')}"`,
                        n.pinCount,
                        n.viaCount,
                        `"${n.layers.join('/')}"`,
                        `"${n.loadComponents.slice(0, 6).map((c) => c.refDes).join(' ')}"`,
                      ].join(',')),
                    ];
                    downloadTextFile(rows.join('\n'), `${safeFileStem(p.powerTree!.rootLabel || 'power-tree')}-rails.csv`, 'text/csv;charset=utf-8');
                  }}
                >
                  <Download className="h-3 w-3" /> CSV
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
                              stroke="#f59e0b"
                              strokeOpacity={0.65}
                              strokeWidth={1.6}
                            />
                            <text
                              x={mx}
                              y={(y1 + y2) / 2 - 4}
                              textAnchor="middle"
                              fill="#fcd34d"
                              fontSize="9"
                              fontFamily="monospace"
                              className="cursor-pointer"
                              onClick={() => p.onStep('component', e.componentId, e.refDes)}
                            >
                              {e.refDes}
                            </text>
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
                    <div className="flex flex-wrap items-center gap-1">
                      {node.viaComponentRef && (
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
                  <div className="ml-auto flex items-center gap-1">
                    {result.netIds.length > 0 && (
                      <button type="button" className={btnCls}
                        onClick={() => p.onHighlightNets(result.netIds, result.componentIds[0])}>
                        <Highlighter className="h-3 w-3" /> 3D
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
                        title={`${step.kind} · arrived via ${step.via} (${step.confidence}) — click to cross-probe`}
                        onClick={() => p.onStep(step.kind, step.id, step.label)}>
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
