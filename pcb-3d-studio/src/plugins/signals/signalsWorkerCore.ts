/**
 * Signals worker core (Milestone 2): request protocol, per-net copper
 * topology LRU, stale-result guard and differential-pair endpoint
 * pairing. Pure TypeScript (no DOM / Worker globals) so the protocol is
 * unit-testable; `signals.worker.ts` is a thin postMessage shell.
 *
 * Board identity is stamped on every request/response as
 * `{ sessionId, contentHash, geometryVersion }`. Topology (the expensive
 * junction split) is cached per net under that stamp in an LRU bounded
 * by net count and total edge count; electrical options (temperature,
 * Er, copper oz, stackup) only re-weight the cached topology at query
 * time and never trigger a re-split. A stamp change invalidates the
 * retained board context and every cached topology.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  buildCopperPathGraph, queryPinToPin,
  type CopperPathGraph, type CopperPathMetric, type CopperPathQueryOptions,
  type CopperPinRef, type PinToPinMetrics,
} from './copperPathGraph';
import {
  analyzeSignals,
  type DiffPairSkew, type SignalAnalysisOptions, type SignalAnalysisResult,
} from './signalAnalyzer';
import {
  analyzeReturnPath, buildReferencePourIndex, type ReferencePourIndex,
} from './returnPath';

/* ------------------------------------------------------------------ types */

export interface SignalsBoardStamp {
  sessionId: number;
  contentHash: string | null;
  geometryVersion: number;
}

export function stampsEqual(a: SignalsBoardStamp, b: SignalsBoardStamp): boolean {
  return a.sessionId === b.sessionId
    && a.contentHash === b.contentHash
    && a.geometryVersion === b.geometryVersion;
}

export type SignalsRequestKind = 'analyzeAll' | 'queryPinPath' | 'analyzeDiffPair';

interface SignalsRequestBase {
  kind: SignalsRequestKind;
  /** Monotonically increasing per client; echoed for stale-result drops. */
  requestId: number;
  stamp: SignalsBoardStamp;
}

export interface AnalyzeAllRequest extends SignalsRequestBase {
  kind: 'analyzeAll';
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  options: SignalAnalysisOptions;
}

export interface QueryPinPathRequest extends SignalsRequestBase {
  kind: 'queryPinPath';
  netName: string;
  fromPin: CopperPinRef | string;
  toPin: CopperPinRef | string;
  metric?: CopperPathMetric;
  options?: CopperPathQueryOptions;
  /** Optional: omit to reuse the board retained from analyzeAll. */
  ipcGeometry?: IpcBoardGeometry | null;
  ipcStackup?: IpcStackupData | null;
}

export interface DiffPairEndpoints {
  positiveFrom: CopperPinRef | string;
  positiveTo: CopperPinRef | string;
  negativeFrom: CopperPinRef | string;
  negativeTo: CopperPinRef | string;
}

export interface AnalyzeDiffPairRequest extends SignalsRequestBase {
  kind: 'analyzeDiffPair';
  pair: DiffPairSkew;
  /** Explicit endpoints; bypasses the unambiguous auto-pairing rule. */
  overrides?: DiffPairEndpoints;
  metric?: CopperPathMetric;
  options?: CopperPathQueryOptions;
  ipcGeometry?: IpcBoardGeometry | null;
  ipcStackup?: IpcStackupData | null;
}

export type SignalsWorkerRequest = AnalyzeAllRequest | QueryPinPathRequest | AnalyzeDiffPairRequest;

/** Pre-Milestone-2 analyzeAll shape (no kind/stamp), still accepted. */
export interface LegacySignalsWorkerRequest {
  id: number;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  options: SignalAnalysisOptions;
}

export type PerfTier = 'small' | 'medium' | 'dense';

export interface QueryTiming {
  tier: PerfTier;
  segmentCount: number;
  /** Null for dense nets: explicit on-demand query, no budget promised. */
  budgetMs: number | null;
  buildMs: number;
  queryMs: number;
  cacheHit: boolean;
}

export interface PinPathQueryResult {
  path: PinToPinMetrics;
  timing: QueryTiming;
}

export interface DiffPairPathResult {
  pairKey: string;
  skewSource: 'pin-to-pin' | 'total-copper-upper-bound';
  /** True when auto-pairing was ambiguous and no overrides were given. */
  ambiguous: boolean;
  /** Candidate component pairs considered, e.g. "J1<->U1". */
  candidates: string[];
  endpoints: DiffPairEndpoints | null;
  positivePath: PinToPinMetrics | null;
  negativePath: PinToPinMetrics | null;
  deltaLengthMm: number | null;
  deltaDelayPs: number | null;
  deltaViaCount: number | null;
  /** Total copper minus pin-to-pin length (stub/branch copper). */
  positiveStubMm: number | null;
  negativeStubMm: number | null;
  timing: QueryTiming[];
  diagnostics: string[];
}

export interface SignalsCacheStats {
  nets: number;
  edges: number;
  hits: number;
  misses: number;
  evictions: number;
}

export type SignalsWorkerResponse =
  | {
      kind: 'analyzeAll'; requestId: number; stamp: SignalsBoardStamp;
      result?: SignalAnalysisResult; error?: string;
    }
  | {
      kind: 'queryPinPath'; requestId: number; stamp: SignalsBoardStamp;
      result?: PinPathQueryResult; error?: string; cache?: SignalsCacheStats;
    }
  | {
      kind: 'analyzeDiffPair'; requestId: number; stamp: SignalsBoardStamp;
      result?: DiffPairPathResult; error?: string; cache?: SignalsCacheStats;
    };

/* ------------------------------------------------------------- perf tiers */

/** Tiered budgets: small ≤1k segments <5 ms, medium ≤5k <50 ms,
 * dense/plane nets strictly on-demand with no promised budget. */
export function perfTierForSegmentCount(segmentCount: number): { tier: PerfTier; budgetMs: number | null } {
  if (segmentCount <= 1000) return { tier: 'small', budgetMs: 5 };
  if (segmentCount <= 5000) return { tier: 'medium', budgetMs: 50 };
  return { tier: 'dense', budgetMs: null };
}

/* --------------------------------------------------------- stale guard */

/**
 * Client-side stale-result guard: issue monotonically increasing
 * request ids per kind and accept a response only when it is the
 * latest issued for its kind and its board stamp still matches.
 */
export class SignalsRequestTracker {
  private seq = 0;
  private latest = new Map<SignalsRequestKind, number>();

  next(kind: SignalsRequestKind): number {
    const id = ++this.seq;
    this.latest.set(kind, id);
    return id;
  }

  accept(response: SignalsWorkerResponse, currentStamp: SignalsBoardStamp): boolean {
    return this.latest.get(response.kind) === response.requestId
      && stampsEqual(response.stamp, currentStamp);
  }
}

/* ------------------------------------------------------------ worker core */

export const TOPOLOGY_CACHE_MAX_NETS = 8;
export const TOPOLOGY_CACHE_MAX_EDGES = 100_000;

interface BoardContext {
  stamp: SignalsBoardStamp;
  ipcGeometry: IpcBoardGeometry | null;
  ipcStackup: IpcStackupData | null;
  options: SignalAnalysisOptions | null;
  /** Reference-pour index cache, owned by this board context and
   *  cleared whenever the board (stamp/geometry/stackup) swaps. */
  referenceIndex: ReferencePourIndex | null;
}

const DEFAULT_OPTIONS: SignalAnalysisOptions = { defaultCopperOz: 1, defaultEr: 4.2, temperatureC: 25 };

export class SignalsWorkerCore {
  private context: BoardContext | null = null;
  /** Insertion-ordered LRU: net key -> topology. */
  private topology = new Map<string, CopperPathGraph>();
  private topologyEdges = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  cacheStats(): SignalsCacheStats {
    return {
      nets: this.topology.size, edges: this.topologyEdges,
      hits: this.hits, misses: this.misses, evictions: this.evictions,
    };
  }

  handle(request: SignalsWorkerRequest | LegacySignalsWorkerRequest): SignalsWorkerResponse {
    const req = normalizeRequest(request);
    try {
      switch (req.kind) {
        case 'analyzeAll': {
          this.setContext(req.stamp, req.ipcGeometry, req.ipcStackup, req.options);
          const result = analyzeSignals(req.ipcGeometry, req.ipcStackup, req.nets, req.pins, null, req.options);
          return { kind: req.kind, requestId: req.requestId, stamp: req.stamp, result };
        }
        case 'queryPinPath': {
          const result = this.queryPinPath(req);
          return { kind: req.kind, requestId: req.requestId, stamp: req.stamp, result, cache: this.cacheStats() };
        }
        case 'analyzeDiffPair': {
          const result = this.analyzeDiffPair(req);
          return { kind: req.kind, requestId: req.requestId, stamp: req.stamp, result, cache: this.cacheStats() };
        }
      }
    } catch (err) {
      return {
        kind: req.kind, requestId: req.requestId, stamp: req.stamp,
        error: err instanceof Error ? err.message : String(err),
      } as SignalsWorkerResponse;
    }
  }

  private setContext(
    stamp: SignalsBoardStamp,
    ipcGeometry: IpcBoardGeometry | null,
    ipcStackup: IpcStackupData | null,
    options: SignalAnalysisOptions | null,
  ): void {
    if (!this.context || !stampsEqual(this.context.stamp, stamp)) {
      this.topology.clear();
      this.topologyEdges = 0;
    }
    const keepIndex = this.context
      && stampsEqual(this.context.stamp, stamp)
      && this.context.ipcGeometry === ipcGeometry
      && this.context.ipcStackup === ipcStackup
      ? this.context.referenceIndex
      : null;
    this.context = { stamp, ipcGeometry, ipcStackup, options, referenceIndex: keepIndex };
  }

  /** Resolve geometry/stackup for a query, enforcing the board stamp. */
  private resolveBoard(
    stamp: SignalsBoardStamp,
    ipcGeometry: IpcBoardGeometry | null | undefined,
    ipcStackup: IpcStackupData | null | undefined,
  ): BoardContext {
    if (ipcGeometry !== undefined) {
      this.setContext(stamp, ipcGeometry, ipcStackup ?? null, this.context?.options ?? null);
    } else if (!this.context || !stampsEqual(this.context.stamp, stamp)) {
      throw new Error('stale board stamp: no retained geometry for this session/contentHash/geometryVersion');
    } else if (ipcStackup !== undefined && ipcStackup !== this.context.ipcStackup) {
      this.context = { ...this.context, ipcStackup, referenceIndex: null };
    }
    if (!this.context?.ipcGeometry) throw new Error('no IPC geometry available for copper path query');
    return this.context;
  }

  private graphFor(geometry: IpcBoardGeometry, netName: string): { graph: CopperPathGraph; cacheHit: boolean; buildMs: number } {
    const key = netName.toLowerCase();
    const cached = this.topology.get(key);
    if (cached) {
      this.hits++;
      // Refresh LRU position.
      this.topology.delete(key);
      this.topology.set(key, cached);
      return { graph: cached, cacheHit: true, buildMs: 0 };
    }
    this.misses++;
    const t0 = performance.now();
    const graph = buildCopperPathGraph(geometry, netName);
    const buildMs = performance.now() - t0;
    // A single topology larger than the whole edge budget is used for
    // this query but never retained.
    if (graph.edges.length <= TOPOLOGY_CACHE_MAX_EDGES) {
      this.topology.set(key, graph);
      this.topologyEdges += graph.edges.length;
      while (this.topology.size > TOPOLOGY_CACHE_MAX_NETS
        || this.topologyEdges > TOPOLOGY_CACHE_MAX_EDGES) {
        const oldest = this.topology.keys().next().value as string;
        if (oldest === key && this.topology.size === 1) break;
        const evicted = this.topology.get(oldest)!;
        this.topology.delete(oldest);
        this.topologyEdges -= evicted.edges.length;
        this.evictions++;
      }
    }
    return { graph, cacheHit: false, buildMs };
  }

  private queryOptions(
    context: BoardContext,
    reqOptions: CopperPathQueryOptions | undefined,
    metric: CopperPathMetric | undefined,
  ): CopperPathQueryOptions {
    const base = context.options ?? DEFAULT_OPTIONS;
    return {
      metric: metric ?? reqOptions?.metric ?? 'length',
      stackup: reqOptions?.stackup ?? context.ipcStackup,
      temperatureC: reqOptions?.temperatureC ?? base.temperatureC,
      defaultCopperOz: reqOptions?.defaultCopperOz ?? base.defaultCopperOz,
      defaultEr: reqOptions?.defaultEr ?? base.defaultEr,
      copperOzOverride: reqOptions?.copperOzOverride,
      erOverride: reqOptions?.erOverride,
    };
  }

  private referenceIndexFor(context: BoardContext): ReferencePourIndex {
    if (!context.referenceIndex) {
      context.referenceIndex = buildReferencePourIndex(
        context.ipcGeometry, context.ipcStackup,
      );
    }
    return context.referenceIndex;
  }

  private runQuery(
    context: BoardContext,
    netName: string,
    fromPin: CopperPinRef | string,
    toPin: CopperPinRef | string,
    options: CopperPathQueryOptions,
  ): PinPathQueryResult {
    const { graph, cacheHit, buildMs } = this.graphFor(context.ipcGeometry!, netName);
    const t0 = performance.now();
    const path = queryPinToPin(graph, fromPin, toPin, options);
    if (path.found && path.hops.length > 0) {
      // Return-path results ride on PinToPinMetrics; they are computed
      // per query and never persisted, so no IDB schema change.
      path.returnPath = analyzeReturnPath(
        path.hops, path.netName, this.referenceIndexFor(context),
      );
    }
    const queryMs = performance.now() - t0;
    const segmentCount = graph.stats.traceSegments;
    return {
      path,
      timing: { ...perfTierForSegmentCount(segmentCount), segmentCount, buildMs, queryMs, cacheHit },
    };
  }

  private queryPinPath(req: QueryPinPathRequest): PinPathQueryResult {
    const context = this.resolveBoard(req.stamp, req.ipcGeometry, req.ipcStackup);
    return this.runQuery(context, req.netName, req.fromPin, req.toPin,
      this.queryOptions(context, req.options, req.metric));
  }

  private analyzeDiffPair(req: AnalyzeDiffPairRequest): DiffPairPathResult {
    const context = this.resolveBoard(req.stamp, req.ipcGeometry, req.ipcStackup);
    const geometry = context.ipcGeometry!;
    const { pair } = req;
    const diagnostics: string[] = [];
    const pairing = req.overrides
      ? { endpoints: req.overrides, candidates: [] as string[], ambiguous: false }
      : autoPairEndpoints(geometry, pair.positiveNetName, pair.negativeNetName);

    if (!pairing.endpoints) {
      diagnostics.push(pairing.ambiguous
        ? 'ambiguous diff-pair endpoints: pick explicit P/N pins; reporting total-copper upper bound'
        : 'no shared component pair for diff-pair endpoints; reporting total-copper upper bound');
      return {
        pairKey: pair.pairKey,
        skewSource: 'total-copper-upper-bound',
        ambiguous: pairing.ambiguous,
        candidates: pairing.candidates,
        endpoints: null,
        positivePath: null,
        negativePath: null,
        deltaLengthMm: pair.deltaLengthMm,
        deltaDelayPs: pair.deltaDelayPs,
        deltaViaCount: null,
        positiveStubMm: null,
        negativeStubMm: null,
        timing: [],
        diagnostics,
      };
    }

    const options = this.queryOptions(context, req.options, req.metric);
    const pos = this.runQuery(context, pair.positiveNetName,
      pairing.endpoints.positiveFrom, pairing.endpoints.positiveTo, options);
    const neg = this.runQuery(context, pair.negativeNetName,
      pairing.endpoints.negativeFrom, pairing.endpoints.negativeTo, options);
    const bothFound = pos.path.found && neg.path.found;
    if (!bothFound) {
      diagnostics.push('pin-to-pin path disconnected on at least one leg; skew not computed from copper paths');
    }
    const viaCount = (p: PinToPinMetrics) => p.hops.filter((h) => h.kind === 'via').length;
    return {
      pairKey: pair.pairKey,
      skewSource: 'pin-to-pin',
      ambiguous: false,
      candidates: pairing.candidates,
      endpoints: pairing.endpoints,
      positivePath: pos.path,
      negativePath: neg.path,
      deltaLengthMm: bothFound ? pos.path.lengthMm - neg.path.lengthMm : null,
      deltaDelayPs: bothFound ? pos.path.delayPs - neg.path.delayPs : null,
      deltaViaCount: bothFound ? viaCount(pos.path) - viaCount(neg.path) : null,
      positiveStubMm: pos.path.found ? Math.max(0, pair.positiveLengthMm - pos.path.lengthMm) : null,
      negativeStubMm: neg.path.found ? Math.max(0, pair.negativeLengthMm - neg.path.lengthMm) : null,
      timing: [pos.timing, neg.timing],
      diagnostics,
    };
  }
}

function normalizeRequest(
  request: SignalsWorkerRequest | LegacySignalsWorkerRequest,
): SignalsWorkerRequest {
  if ('kind' in request) return request;
  return {
    kind: 'analyzeAll',
    requestId: request.id,
    stamp: { sessionId: 0, contentHash: null, geometryVersion: 0 },
    ipcGeometry: request.ipcGeometry,
    ipcStackup: request.ipcStackup,
    nets: request.nets,
    pins: request.pins,
    options: request.options,
  };
}

/* ----------------------------------------------------- diff-pair pairing */

/** componentRef -> sorted unique pins on one net (from pad geometry). */
function pinsByComponent(geometry: IpcBoardGeometry, netName: string): Map<string, string[]> {
  const byComp = new Map<string, Set<string>>();
  for (const pad of geometry.pads) {
    if (!pad.componentRef || !pad.pin) continue;
    if (pad.net.toLowerCase() !== netName.toLowerCase()) continue;
    let set = byComp.get(pad.componentRef);
    if (!set) byComp.set(pad.componentRef, set = new Set());
    set.add(pad.pin);
  }
  return new Map([...byComp].map(([comp, pins]) => [comp, [...pins].sort()]));
}

/**
 * Auto-pair only when unambiguous: exactly one unordered component pair
 * {A, B} where both components carry exactly one pin on each leg.
 * Multi-drop (3+ shared components) or multi-pin components are
 * ambiguous and must fall back to total-copper / explicit picker.
 */
export function autoPairEndpoints(
  geometry: IpcBoardGeometry,
  positiveNetName: string,
  negativeNetName: string,
): { endpoints: DiffPairEndpoints | null; candidates: string[]; ambiguous: boolean } {
  const pos = pinsByComponent(geometry, positiveNetName);
  const neg = pinsByComponent(geometry, negativeNetName);
  const shared = [...pos.keys()].filter((comp) => neg.has(comp)).sort();
  const candidates: string[] = [];
  const exact: Array<{ a: string; b: string }> = [];
  for (let i = 0; i < shared.length; i++) {
    for (let j = i + 1; j < shared.length; j++) {
      const a = shared[i];
      const b = shared[j];
      candidates.push(`${a}<->${b}`);
      if (pos.get(a)!.length === 1 && pos.get(b)!.length === 1
        && neg.get(a)!.length === 1 && neg.get(b)!.length === 1) {
        exact.push({ a, b });
      }
    }
  }
  if (exact.length !== 1 || candidates.length !== 1) {
    return { endpoints: null, candidates, ambiguous: candidates.length > 0 };
  }
  const { a, b } = exact[0];
  return {
    endpoints: {
      positiveFrom: { componentRef: a, pin: pos.get(a)![0] },
      positiveTo: { componentRef: b, pin: pos.get(b)![0] },
      negativeFrom: { componentRef: a, pin: neg.get(a)![0] },
      negativeTo: { componentRef: b, pin: neg.get(b)![0] },
    },
    candidates,
    ambiguous: false,
  };
}
