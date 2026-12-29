/**
 * Route overlay orchestration (Milestone 3): thin async layer between
 * the pure Milestone-1 builder and the signals worker.
 *
 * Flow: build once with no resolved copper to enumerate the net legs,
 * resolve each distinct pin-to-pin net segment through the injected
 * `queryPinPath` (the shared signals-worker client in the panel, so
 * its per-net topology cache is reused), then rebuild with the
 * resolved map. Segments that cannot be queried — open-ended rail
 * bridges, dense/plane nets, query cap, worker errors, disconnected
 * copper — keep the builder's dashed fallback chord; the route never
 * disappears because one leg failed.
 *
 * Stamp guard: the caller supplies the board stamp
 * `{ sessionId, contentHash, geometryVersion }` plus an `isCurrent`
 * probe; the run aborts (resolves null) as soon as the probe goes
 * false, so a board switch / toggle-off / newer selection can never
 * publish a stale overlay. Queries run sequentially: bounded worker
 * load, deterministic order, cache-friendly.
 */
import type { ConnectivityGraph } from './connectivity';
import type { PathResult } from './connectivityPaths';
import type { PowerTreeEdge, PowerTreeResult } from './powerTree';
import {
  buildLogicalRouteOverlay,
  buildPowerEdgeRouteOverlay,
  buildPowerTreeRouteOverlay,
  routeOverlayNetEdgeKey,
  type ResolvedCopperHops,
  type RouteOverlayLeg,
  type RouteOverlayOptions,
  type RouteOverlayResult,
  type RouteOverlayStamp,
} from './routeOverlayBuilder';
import type {
  PinToPinMetrics, PlaneHopMetadata,
} from '../signals/copperPathGraph';
import { distinctPlaneHops } from '../signals/planeFill';

export type RouteOverlaySelection =
  | { kind: 'logical'; path: PathResult }
  | { kind: 'power-tree'; tree: PowerTreeResult }
  | { kind: 'power-edge'; edge: PowerTreeEdge; depth?: number | null; parallelIndex?: number };

/** Net segment count above which copper is dense/plane-class and the
 *  route keeps an estimated chord instead of forcing a topology
 *  split (mirrors the signals worker dense perf tier). */
export const ROUTE_OVERLAY_DENSE_SEGMENT_THRESHOLD = 5000;
/** Distinct pin-to-pin queries per route build (whole-tree bound). */
export const ROUTE_OVERLAY_MAX_QUERIES = 48;
/** Whole-tree edge cap (BFS order): dense regulator meshes can yield
 *  thousands of parallel edges; the route renders the first edges and
 *  flags truncation instead of building hundreds of thousands of hops. */
export const ROUTE_OVERLAY_MAX_POWER_EDGES = 64;

export type RouteCopperQuery = (
  netName: string,
  fromPinKey: string,
  toPinKey: string,
) => Promise<PinToPinMetrics | null>;

export interface RouteOverlayOutcome {
  result: RouteOverlayResult;
  steps: RouteOverlayStep[];
  /** Distinct segments sent to the worker. */
  queriedCount: number;
  /** Queried segments that returned usable (found) copper. */
  resolvedCount: number;
  /** Dense/plane nets kept as estimated chords, in leg order. */
  denseNetNames: string[];
  /** Segments skipped because the query cap was reached. */
  queryTruncatedCount: number;
  /** Per-segment worker errors (leg still renders as a chord). */
  errors: string[];
}

export interface BuildRouteOverlayArgs {
  graph: ConnectivityGraph;
  selection: RouteOverlaySelection;
  stamp: RouteOverlayStamp;
  queryPinPath: RouteCopperQuery;
  /** False once superseded (board/selection changed): abort with null. */
  isCurrent?: () => boolean;
  /** Layer name -> side (`TOP`/`BOTTOM`/…) for step camera focus. */
  layerSides?: Record<string, string>;
  options?: Omit<RouteOverlayOptions, 'stamp' | 'denseNetNames'>;
  maxQueries?: number;
  denseSegmentThreshold?: number;
}

function buildWith(
  graph: ConnectivityGraph,
  selection: RouteOverlaySelection,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions,
): RouteOverlayResult {
  switch (selection.kind) {
    case 'logical':
      return buildLogicalRouteOverlay(graph, selection.path, resolved, options);
    case 'power-tree':
      return buildPowerTreeRouteOverlay(graph, selection.tree, resolved, options);
    case 'power-edge':
      return buildPowerEdgeRouteOverlay(graph, selection.edge, resolved, {
        ...options, depth: selection.depth, parallelIndex: selection.parallelIndex,
      });
  }
}

export async function buildRouteOverlayAsync(
  args: BuildRouteOverlayArgs,
): Promise<RouteOverlayOutcome | null> {
  const { graph, selection, stamp, queryPinPath } = args;
  const isCurrent = args.isCurrent ?? (() => true);
  const maxQueries = Math.max(0, args.maxQueries ?? ROUTE_OVERLAY_MAX_QUERIES);
  const denseThreshold = args.denseSegmentThreshold
    ?? ROUTE_OVERLAY_DENSE_SEGMENT_THRESHOLD;
  const baseOptions: RouteOverlayOptions = {
    ...args.options,
    stamp,
    ...(selection.kind === 'power-tree' && args.options?.maxEdges === undefined
      ? { maxEdges: ROUTE_OVERLAY_MAX_POWER_EDGES }
      : {}),
  };

  // First pass enumerates legs (all net legs are fallback chords here).
  const skeleton = buildWith(graph, selection, new Map(), baseOptions);
  if (!isCurrent()) return null;

  const denseNetNames: string[] = [];
  const denseSeen = new Set<string>();
  // Canonical (pin-order-insensitive) dedupe: parallel/repeated legs
  // over the same segment share one worker query.
  const jobs = new Map<string, { netName: string; fromPin: string; toPin: string; keys: string[] }>();
  let queryTruncatedCount = 0;
  for (const leg of skeleton.legs) {
    if (leg.kind !== 'net' || !leg.netName || !leg.fromPin || !leg.toPin) continue;
    if (leg.fromPin === leg.toPin) continue;
    const net = leg.netId ? graph.netById.get(leg.netId) : undefined;
    if (net && net.segmentCount > denseThreshold) {
      if (!denseSeen.has(leg.netName)) {
        denseSeen.add(leg.netName);
        denseNetNames.push(leg.netName);
      }
      continue;
    }
    const [a, b] = leg.fromPin < leg.toPin
      ? [leg.fromPin, leg.toPin] : [leg.toPin, leg.fromPin];
    const canonical = routeOverlayNetEdgeKey(leg.netName, a, b);
    const exactKey = routeOverlayNetEdgeKey(leg.netName, leg.fromPin, leg.toPin);
    const existing = jobs.get(canonical);
    if (existing) {
      if (!existing.keys.includes(exactKey)) existing.keys.push(exactKey);
    } else if (jobs.size < maxQueries) {
      jobs.set(canonical, {
        netName: leg.netName, fromPin: leg.fromPin, toPin: leg.toPin, keys: [exactKey],
      });
    } else {
      queryTruncatedCount += 1;
    }
  }

  const resolved = new Map<string, PinToPinMetrics | null>();
  const errors: string[] = [];
  let resolvedCount = 0;
  for (const job of jobs.values()) {
    if (!isCurrent()) return null;
    let metrics: PinToPinMetrics | null = null;
    try {
      metrics = await queryPinPath(job.netName, job.fromPin, job.toPin);
    } catch (err) {
      errors.push(
        `${job.netName} ${job.fromPin}→${job.toPin}: `
        + (err instanceof Error ? err.message : String(err)),
      );
    }
    if (!isCurrent()) return null;
    if (metrics?.found) resolvedCount += 1;
    for (const key of job.keys) resolved.set(key, metrics);
  }

  const result = buildWith(graph, selection, resolved, {
    ...baseOptions,
    denseNetNames: denseSeen,
  });
  if (!isCurrent()) return null;
  return {
    result,
    steps: deriveRouteSteps(result, args.layerSides ?? {}),
    queriedCount: jobs.size,
    resolvedCount,
    denseNetNames,
    queryTruncatedCount,
    errors,
  };
}

/* ------------------------------------------------------------ step player */

export interface RouteOverlayStep {
  index: number;
  legId: string;
  kind: RouteOverlayLeg['kind'];
  /** PathResult step index (logical) / chain index (power). */
  stepIndex: number;
  label: string;
  netName: string | null;
  refDes: string | null;
  /** Viewer element id for focus fallback when no geometry bbox. */
  elementId: string | null;
  /** Approach side for camera focus. */
  side: 'TOP' | 'BOTTOM';
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  estimated: boolean;
  warning: boolean;
  /** Distinct plane hops in this leg (Peek chips); usually 0 or 1. */
  planeHops: PlaneHopMetadata[];
}

const BOTTOM_LAYER_RE = /\b(bot|bottom|b\.cu|back|solder)\b/i;

function legSide(
  leg: RouteOverlayLeg,
  layerSides: Record<string, string>,
): 'TOP' | 'BOTTOM' {
  if (leg.kind === 'component-hop' && leg.side) {
    return /bot/i.test(leg.side) ? 'BOTTOM' : 'TOP';
  }
  for (const seg of leg.segments) {
    for (const layer of [seg.layerName, seg.toLayerName]) {
      if (!layer) continue;
      const side = (layerSides[layer] ?? '').toUpperCase();
      if (side === 'BOTTOM' || side === 'BOT') return 'BOTTOM';
      if (side === 'TOP') return 'TOP';
      if (BOTTOM_LAYER_RE.test(layer)) return 'BOTTOM';
    }
  }
  return 'TOP';
}

/** One player step per overlay leg, in traversal order. */
export function deriveRouteSteps(
  result: RouteOverlayResult,
  layerSides: Record<string, string> = {},
): RouteOverlayStep[] {
  return result.legs.map((leg, index) => {
    let bbox: RouteOverlayStep['bboxMm'] = null;
    for (const seg of leg.segments) {
      for (const pt of seg.points) {
        if (!bbox) bbox = { minX: pt.x, minY: pt.y, maxX: pt.x, maxY: pt.y };
        else {
          bbox.minX = Math.min(bbox.minX, pt.x);
          bbox.minY = Math.min(bbox.minY, pt.y);
          bbox.maxX = Math.max(bbox.maxX, pt.x);
          bbox.maxY = Math.max(bbox.maxY, pt.y);
        }
      }
    }
    if (bbox) {
      // Pad to a minimum frame so single-pin steps still focus sanely.
      const padX = Math.max(0, (2 - (bbox.maxX - bbox.minX)) / 2);
      const padY = Math.max(0, (2 - (bbox.maxY - bbox.minY)) / 2);
      bbox = {
        minX: bbox.minX - padX, maxX: bbox.maxX + padX,
        minY: bbox.minY - padY, maxY: bbox.maxY + padY,
      };
    }
    const pins = leg.fromPin && leg.toPin
      ? `${leg.fromPin} → ${leg.toPin}`
      : leg.fromPin ?? leg.toPin ?? '';
    const label = leg.kind === 'virtual-jumper'
      ? `${leg.jumperLabel ?? 'jumper'} what-if jumper${pins ? ` (${pins})` : ''}`
      : leg.kind === 'component-hop'
        ? `${leg.refDes ?? 'component'}${pins ? ` (${pins})` : ''}`
        : `${leg.netName ?? 'net'}${pins ? ` (${pins})` : ''}`;
    return {
      index,
      legId: leg.legId,
      kind: leg.kind,
      stepIndex: leg.stepIndex,
      label,
      netName: leg.netName,
      refDes: leg.refDes,
      elementId: leg.componentId ?? leg.netId,
      side: legSide(leg, layerSides),
      bboxMm: bbox,
      estimated: leg.estimated,
      warning: leg.tintOverride === 'warning',
      planeHops: distinctPlaneHops(leg.segments),
    };
  });
}

/**
 * Map a logical PathResult step index to a player step: the leg built
 * from that step, else (pin steps) the next leg, else the previous.
 */
export function routeStepIndexForPathStep(
  steps: readonly RouteOverlayStep[],
  pathStepIndex: number,
): number {
  if (steps.length === 0) return -1;
  const exact = steps.findIndex((s) => s.stepIndex === pathStepIndex);
  if (exact >= 0) return exact;
  const next = steps.findIndex((s) => s.stepIndex > pathStepIndex);
  return next >= 0 ? next : steps.length - 1;
}

/** Clamped Prev/Next movement (no wrap: ends disable in the UI). */
export function nextRouteStepIndex(
  current: number,
  delta: number,
  count: number,
): number {
  if (count <= 0) return -1;
  return Math.max(0, Math.min(count - 1, current + delta));
}

/**
 * Esc exits the route overlay only when it is not already spoken for:
 * typing in an input/textarea/select/contentEditable, or a modal
 * (e.g. Power Tree enlarge) is open and owns Esc.
 */
export function shouldHandleRouteEscape(args: {
  key: string;
  targetTagName?: string | null;
  targetIsContentEditable?: boolean;
  modalOpen?: boolean;
}): boolean {
  if (args.key !== 'Escape' || args.modalOpen) return false;
  if (args.targetIsContentEditable) return false;
  const tag = (args.targetTagName ?? '').toUpperCase();
  return tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT';
}
