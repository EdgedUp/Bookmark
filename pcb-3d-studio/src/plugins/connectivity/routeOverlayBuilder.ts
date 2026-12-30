/**
 * Route overlay builder (Milestone 1): pure, synchronous translation of a
 * logical connectivity path / power tree plus already-resolved per-net
 * copper hops into an ordered sequence of overlay legs/segments.
 *
 * Zero DOM / Three / worker / async: every import below is type-only, so
 * this module has no runtime dependencies and never resolves copper itself.
 * The caller (a later milestone) resolves pin-to-pin copper — e.g. through
 * the signals worker — and hands the results in as a
 * `Map<netEdgeKey, PinToPinMetrics>`; net segments without a usable
 * resolved result (missing, disconnected, or dense/on-demand) degrade to a
 * straight dashed `fallback-chord` segment flagged `estimated: true`
 * instead of disappearing, so the route stays readable end to end.
 *
 * Ordering is deterministic: logical legs preserve `PathResult` step order
 * (`stepIndex`), power-tree legs are emitted in BFS depth order (stable by
 * original edge order within a depth), and the hop cap truncates strictly
 * in that traversal order.
 */
import type { ConnectivityGraph } from './connectivity';
import type { PathResult } from './connectivityPaths';
import type { PowerTreeEdge, PowerTreeResult } from './powerTree';
import type {
  CopperPathHop, PinToPinMetrics, PlaneHopMetadata,
} from '../signals/copperPathGraph';

/* ------------------------------------------------------------------ types */

/** Board identity stamp, passed through untouched when the caller has one. */
export interface RouteOverlayStamp {
  sessionId?: number | string;
  contentHash?: string | null;
  geometryVersion?: number;
}

export type RouteOverlaySegmentKind =
  | 'trace' | 'via' | 'pour' | 'component-hop' | 'fallback-chord'
  | 'virtual-jumper' | 'lifted-marker' | 'itinerary-badge';

/** Verification-itinerary leg status tint (data only; mesh owns colors). */
export type RouteOverlayItineraryStatus = 'pass' | 'fail' | 'unknown';

/** What-if change-diff tint (data only; mesh owns colors). */
export type RouteOverlayDiffTint =
  | 'severed' | 'rerouted' | 'bridged' | 'lifted';

export type RouteOverlayWarningKind =
  /** Intermediate power/ground net crossed as a shortcut (PathResult.shortcutNets). */
  | 'shortcut-net'
  /** Capacitor crossed internally — not a DC connection. */
  | 'capacitor-component'
  /** Resolved copper exists but the pins are on disconnected islands. */
  | 'disconnected-copper'
  /** Net is dense/plane-class: copper only on explicit on-demand query. */
  | 'dense-net'
  /** No resolved copper was supplied for this net segment. */
  | 'missing-copper'
  /** Power-tree series chain was truncated at the chain cap upstream. */
  | 'chain-truncated'
  /** Return-path discontinuity: reference coverage/gap/transition breach. */
  | 'return-path-gap'
  /** Open-ended rail leg: copper is not queried without two pin
   *  endpoints, so the chord is expected, not a defect. Info only:
   *  no warning tint, excluded from warning counts. */
  | 'open-rail'
  /** White-wire what-if jumper hop: estimated, not as-built copper.
   *  Info only (distinct fuchsia rendering carries the signal). */
  | 'virtual-jumper';

export interface RouteOverlayWarning {
  kind: RouteOverlayWarningKind;
  /** Net name or refDes the warning is about, when applicable. */
  subject: string | null;
  message: string;
  /** Defaults to 'warning'; 'info' notes (open-rail) carry no tint
   *  and are excluded from every warning count. */
  severity?: 'info' | 'warning';
}

/** True when a warning counts toward warning totals/tints. */
export function isCountedRouteWarning(w: RouteOverlayWarning): boolean {
  return w.severity !== 'info';
}

/**
 * Most actionable copper diagnostic for a disconnected leg, in
 * priority order: groups that could not be joined, waypoint cap,
 * grid-routing outcome, then any other disconnected note. The
 * snippet may carry net/layer names from the diagnostic; redacted
 * snapshot exports scrub them via the export gateway token list
 * (nets + layers) like every other serialized field.
 */
export function disconnectedDiagnosticSnippet(
  diagnostics: readonly string[],
): string | null {
  const priorities = [
    /could not be joined/i,
    /waypoints capped/i,
    /grid routing/i,
    /disconnected/i,
  ];
  for (const pattern of priorities) {
    const hit = diagnostics.find((d) => pattern.test(d));
    if (hit) {
      const clean = hit.replace(/\s+/g, ' ').trim();
      return clean.length <= 160 ? clean : `${clean.slice(0, 157)}...`;
    }
  }
  return null;
}

export interface RouteOverlayPoint { x: number; y: number }

export interface RouteOverlaySegment {
  kind: RouteOverlaySegmentKind;
  /** Index of this segment within its leg, in traversal order. */
  segmentIndex: number;
  /** PathResult step index this segment belongs to (power tree: chain index). */
  stepIndex: number;
  netName: string | null;
  /** Entry/exit pin keys (`REFDES.number`) when known. */
  fromPin: string | null;
  toPin: string | null;
  refDes: string | null;
  from: RouteOverlayPoint | null;
  to: RouteOverlayPoint | null;
  /** Polyline points for rendering: `[from, to]` filtered of nulls. */
  points: RouteOverlayPoint[];
  layerName: string | null;
  toLayerName: string | null;
  /** True for fallback chords and electrically-estimated copper hops. */
  estimated: boolean;
  /** Fallback chords render dashed; resolved copper/component hops solid. */
  dashed: boolean;
  warnings: RouteOverlayWarning[];
  /** Warning tint wins over the leg tint when set (data only, no colors). */
  tintOverride: 'warning' | null;
  /** Z-only separation for parallel legs; never an XY offset. */
  zOffsetMm: number;
  /** Original copper hop kind (`contact`/`pad` fold into `trace`). */
  sourceHopKind: CopperPathHop['kind'] | null;
  lengthMm: number | null;
  widthMm: number | null;
  viaPour: boolean;
  /**
   * Plane-sized pour segments only: lightweight plane-hop metadata
   * (no coordinates; shared by reference across segments in the same
   * pour) for rings-only rendering + opt-in Peek. Optional/
   * backwards-compatible; absent segments keep the capped dashed
   * ribbon. Visual only.
   */
  planeHop?: PlaneHopMetadata | null;
  /** Jumper label for virtual-jumper segments; null/absent else. */
  jumperLabel?: string | null;
  /** Change-diff tint override; absent = normal route tinting. */
  diffTint?: RouteOverlayDiffTint | null;
  /** Dimmed because another diff row is selected. */
  diffDimmed?: boolean;
  /** Verification-itinerary status tint; wins over diffTint. */
  itineraryStatus?: RouteOverlayItineraryStatus | null;
  /** Itinerary leg ordinal this segment belongs to. */
  itineraryLegIndex?: number | null;
  /** Numbered stop badge (1-based) for itinerary-badge segments. */
  badgeNumber?: number | null;
  /** Stop sits on a virtually removed part: hollow ghost badge. */
  ghostDnp?: boolean;
}

/** Resolved pin-to-pin electrical metrics for one net leg. Present only
 *  when copper resolved (`found`) between two known pins; fallback
 *  chords, component hops, and open-ended (rail bridge / collapsed)
 *  legs carry `null` — no electrical delay is invented for them. */
/** Return-path summary carried into route snapshots (per-hop detail
 *  stays on PinToPinMetrics.returnPath). Reference net/layer names in
 *  diagnostics/warnings are scrubbed by the export gateway like every
 *  other serialized field. */
export interface RouteOverlayReturnPathSummary {
  worstSeverity: string;
  minCoveragePct: number | null;
  totalUncoveredMm: number;
  worstGapMm: number;
  warningCount: number;
  severeCount: number;
  /** Info hops (incl. power-rail via gaps); never in warning counts. */
  infoCount?: number;
  crossesSplitCount: number;
  referenceTransitionCount: number;
  estimated: boolean;
  diagnostics: string[];
  /** Worst hop per-side label, e.g. "L2 GND 80% / L4 +3V3 100%".
   *  Carries reference net/layer names: scrubbed by the export
   *  gateway in redacted snapshots like every other field. */
  referenceSidesLabel?: string;
}

export interface RouteOverlayLegMetrics {
  found: true;
  lengthMm: number;
  delayPs: number;
  resistanceOhm: number;
  viaCount: number;
  layers: string[];
  confidence: PinToPinMetrics['confidence'];
  estimated: boolean;
  diagnostics: string[];
  returnPath?: RouteOverlayReturnPathSummary | null;
}

export interface RouteOverlayLeg {
  legId: string;
  /** Global traversal-order index of this leg within the result. */
  legIndex: number;
  kind: 'net' | 'component-hop' | 'virtual-jumper';
  /** PathResult step index of the net/component step (power: chain index). */
  stepIndex: number;
  netName: string | null;
  netId: string | null;
  refDes: string | null;
  componentId: string | null;
  /** Entry/exit pin keys (`REFDES.number`) when known. */
  fromPin: string | null;
  toPin: string | null;
  /** Component side (`TOP`/`BOTTOM`/…) for component hops, when known. */
  side: string | null;
  /** Component body height for hop arc lift, when the caller supplies it. */
  bodyHeightMm: number | null;
  /** Power-tree depth of the edge's target net; null for logical paths. */
  depth: number | null;
  /** Index among parallel edges sharing from/to nets (0 when unique). */
  parallelIndex: number;
  /** `parallelIndex * 0.015` mm, Z only. */
  zOffsetMm: number;
  estimated: boolean;
  warnings: RouteOverlayWarning[];
  tintOverride: 'warning' | null;
  segments: RouteOverlaySegment[];
  /** Resolved pin-to-pin metrics; null/absent when unresolved. */
  metrics?: RouteOverlayLegMetrics | null;
  /** Jumper label for virtual-jumper legs; null/absent else. */
  jumperLabel?: string | null;
  diffTint?: RouteOverlayDiffTint | null;
  diffDimmed?: boolean;
  /** Change-diff row this leg belongs to. */
  diffRowId?: string | null;
  itineraryStatus?: RouteOverlayItineraryStatus | null;
  itineraryLegIndex?: number | null;
  badgeNumber?: number | null;
  ghostDnp?: boolean;
}

export interface RouteOverlayResult {
  legs: RouteOverlayLeg[];
  /** Segments present before the hop cap. */
  totalHops: number;
  /** Segments retained after the hop cap. */
  renderedHops: number;
  /** True when depth/edge/hop caps dropped anything, in traversal order. */
  truncated: boolean;
  stamp: RouteOverlayStamp | null;
}

/**
 * Already-resolved copper, keyed by {@link routeOverlayNetEdgeKey}.
 * A null/undefined value, a missing key, or a `found: false` result all
 * mean "no usable copper" and produce a fallback chord.
 */
export type ResolvedCopperHops = ReadonlyMap<string, PinToPinMetrics | null | undefined>;

export interface RouteOverlayOptions {
  stamp?: RouteOverlayStamp | null;
  /** Hop (segment) cap, traversal-order truncation. Default 6000. */
  maxHops?: number;
  /** Power-tree edge cap (whole-tree mode), applied in BFS order. */
  maxEdges?: number;
  /** Power-tree depth cap (whole-tree and chain modes), by target depth. */
  maxDepth?: number;
  /** refDes -> body height mm, for component-hop arc lift. */
  componentBodyHeightsMm?: ReadonlyMap<string, number> | Readonly<Record<string, number>>;
  /** Net names known dense/plane-class (copper on-demand only). */
  denseNetNames?: ReadonlySet<string> | readonly string[];
  /** Prefix for generated leg ids. Default `route`. */
  legIdPrefix?: string;
}

export const ROUTE_OVERLAY_DEFAULT_MAX_HOPS = 6000;
export const ROUTE_OVERLAY_PARALLEL_Z_STEP_MM = 0.015;

/**
 * Deterministic key for one net segment between two pins. Either pin may be
 * null for an endpoint segment (route starts/ends on the net itself, or a
 * power-tree bridge into/out of a rail); such keys use `*` for the open end
 * and also match a resolved entry whose known pin matches (see lookup).
 */
export function routeOverlayNetEdgeKey(
  netName: string,
  fromPinKey: string | null,
  toPinKey: string | null,
): string {
  return JSON.stringify([netName, fromPinKey ?? '*', toPinKey ?? '*']);
}

/* ---------------------------------------------------------------- helpers */

interface PinInfo {
  key: string;
  refDes: string;
  number: string;
  positionMm: RouteOverlayPoint | null;
  padLayers: string[];
}

function pinInfo(graph: ConnectivityGraph, pinId: string): PinInfo | null {
  const pin = graph.pinById.get(pinId);
  if (!pin) return null;
  return {
    key: pin.key, refDes: pin.refDes, number: pin.number,
    positionMm: pin.positionMm ? { ...pin.positionMm } : null,
    padLayers: [...pin.padLayers],
  };
}

/** Find a pin by exact `REFDES.number` key (jumper endpoints). */
function pinInfoByKey(
  graph: ConnectivityGraph, key: string | null | undefined,
): PinInfo | null {
  if (!key) return null;
  const pin = graph.pins.find((candidate) => candidate.key === key);
  return pin ? pinInfo(graph, pin.id) : null;
}

/** Find a pin by refDes + pin number (power-tree viaComponents carry both). */
function pinInfoByRef(
  graph: ConnectivityGraph, refDes: string, pinNumber: string | null,
): PinInfo | null {
  if (pinNumber === null) return null;
  const comp = graph.components.find((c) => c.refDes === refDes);
  if (!comp) return null;
  for (const pid of comp.pinIds) {
    const pin = graph.pinById.get(pid);
    if (pin && pin.number === pinNumber) return pinInfo(graph, pid);
  }
  return null;
}

function bodyHeightMm(
  options: RouteOverlayOptions, refDes: string,
): number | null {
  const src = options.componentBodyHeightsMm;
  if (!src) return null;
  const v = typeof (src as ReadonlyMap<string, number>).get === 'function'
    ? (src as ReadonlyMap<string, number>).get(refDes)
    : (src as Readonly<Record<string, number>>)[refDes];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function isDense(options: RouteOverlayOptions, netName: string): boolean {
  const dense = options.denseNetNames;
  if (!dense) return false;
  return typeof (dense as ReadonlySet<string>).has === 'function'
    ? (dense as ReadonlySet<string>).has(netName)
    : (dense as readonly string[]).includes(netName);
}

const pinRefKey = (ref: { componentRef: string; pin: string }): string =>
  `${ref.componentRef}.${ref.pin}`;

/**
 * Look up resolved copper for one net segment. Exact key first, then the
 * reversed pin order, then — for endpoint segments with one open end — any
 * entry for the same net whose known pin matches, choosing the
 * lexicographically smallest key so the result does not depend on Map
 * insertion order. A candidate whose `netName` disagrees is never used.
 */
function lookupCopper(
  resolved: ResolvedCopperHops,
  netName: string,
  fromPin: string | null,
  toPin: string | null,
): PinToPinMetrics | null {
  const usable = (m: PinToPinMetrics | null | undefined): m is PinToPinMetrics =>
    !!m && m.netName === netName;
  const exact = resolved.get(routeOverlayNetEdgeKey(netName, fromPin, toPin));
  if (usable(exact)) return exact;
  if (fromPin !== null && toPin !== null && fromPin !== toPin) {
    const reversed = resolved.get(routeOverlayNetEdgeKey(netName, toPin, fromPin));
    if (usable(reversed)) return reversed;
  }
  if (fromPin === null || toPin === null) {
    const known = fromPin ?? toPin;
    const candidates: Array<[string, PinToPinMetrics]> = [];
    for (const [key, value] of resolved) {
      if (!usable(value)) continue;
      if (known !== null
        && pinRefKey(value.from) !== known && pinRefKey(value.to) !== known) continue;
      candidates.push([key, value]);
    }
    candidates.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    if (candidates.length > 0) return candidates[0][1];
  }
  return null;
}

interface NetSegmentSpec {
  netName: string;
  netId: string | null;
  from: PinInfo | null;
  to: PinInfo | null;
  stepIndex: number;
  depth: number | null;
  parallelIndex: number;
  extraWarnings: RouteOverlayWarning[];
}

/** Return-path warnings for one resolved leg, worst hops first (capped).
 *  Exhaustive over severity: warning/severe hops (coverage, gap, or
 *  reference-transition breaches) become counted route warnings;
 *  a power-rail via ring gap (severity info, powerRailVia) becomes ONE
 *  representative info note per leg — excluded from warning counts
 *  and tint by severity. Other info/ok/na hops never surface.
 *  Messages carry reference net/layer for the unredacted reader and
 *  are scrubbed downstream in redacted exports. */
function returnPathHopWarnings(
  copper: PinToPinMetrics,
): Array<{ hopIndex: number; warning: RouteOverlayWarning }> {
  const rp = copper.returnPath;
  if (!rp) return [];
  const rank = (sev: string): number => {
    switch (sev) {
      case 'severe': return 4;
      case 'warning': return 3;
      case 'info': return 2;
      case 'ok': return 1;
      case 'na': return 0;
      default: return 0;
    }
  };
  const isPowerRailInfo = (h: (typeof rp.hops)[number]): boolean =>
    h.severity === 'info' && h.powerRailVia === true
    && h.coveragePct !== null && h.coveragePct < 90
    && !h.referenceTransition?.changed;
  const counted = rp.hops
    .filter((h) => h.severity === 'warning' || h.severity === 'severe')
    .sort((a, b) => rank(b.severity) - rank(a.severity)
      || (a.coveragePct ?? Infinity) - (b.coveragePct ?? Infinity))
    .slice(0, 3);
  const powerRailInfo = rp.hops.filter(isPowerRailInfo)
    .sort((a, b) => (a.coveragePct ?? Infinity) - (b.coveragePct ?? Infinity))
    .slice(0, 1);
  return [...counted, ...powerRailInfo]
    .map((h) => {
      const info = isPowerRailInfo(h);
      const parts: string[] = [
        info
          ? `power-rail via on ${copper.netName} hop ${h.hopIndex + 1} (${h.kind} ${h.layerName})`
          : `Return-path ${h.severity} on ${copper.netName} hop ${h.hopIndex + 1} (${h.kind} ${h.layerName})`,
      ];
      if (h.coveragePct !== null) {
        parts.push(`reference coverage ${h.coveragePct.toFixed(1)}%`);
      }
      if (h.worstGap && h.worstGap.lengthMm > 0) {
        parts.push(`worst gap ${h.worstGap.lengthMm.toFixed(2)} mm`);
      }
      if (h.crossesSplit) parts.push('crosses reference split/void');
      if (h.referenceSides && h.referenceSides.length > 1) {
        parts.push(
          `references ${h.referenceSides.map((side) =>
            `${side.referenceLayer} ${side.referenceNet ?? '?'} `
            + `${side.coveragePct !== null ? `${side.coveragePct.toFixed(0)}%` : 'n/a'}`,
          ).join(' / ')} (worst side drives warning)`,
        );
      }
      if (h.referenceTransition?.changed) {
        parts.push(
          `reference transition ${h.referenceTransition.fromNet} -> ${h.referenceTransition.toNet}`,
        );
      } else if (!(h.referenceSides && h.referenceSides.length > 1) && h.referenceNet) {
        parts.push(
          `reference ${h.referenceNet}${h.referenceLayer ? ` on ${h.referenceLayer}` : ''}`,
        );
      }
      if (info) parts.push('info only; not counted as a signal return-path warning');
      if (h.estimated) parts.push('estimated');
      return {
        hopIndex: h.hopIndex,
        warning: {
          kind: 'return-path-gap' as const,
          subject: copper.netName,
          message: `${parts.join('; ')}.`,
          ...(info ? { severity: 'info' as const } : {}),
        },
      };
    });
}

export function returnPathWarnings(copper: PinToPinMetrics): RouteOverlayWarning[] {
  return returnPathHopWarnings(copper).map((e) => e.warning);
}

function buildNetLeg(
  spec: NetSegmentSpec,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions,
  legId: string,
  legIndex: number,
): RouteOverlayLeg {
  const zOffsetMm = spec.parallelIndex * ROUTE_OVERLAY_PARALLEL_Z_STEP_MM;
  const fromPin = spec.from?.key ?? null;
  const toPin = spec.to?.key ?? null;
  const copper = lookupCopper(resolved, spec.netName, fromPin, toPin);
  const warnings: RouteOverlayWarning[] = [...spec.extraWarnings];
  const segments: RouteOverlaySegment[] = [];

  if (copper && copper.found && copper.hops.length > 0) {
    const rpHopWarnings = returnPathHopWarnings(copper);
    warnings.push(...rpHopWarnings.map((e) => e.warning));
    copper.hops.forEach((hop, i) => {
      const kind: RouteOverlaySegmentKind = hop.kind === 'via' ? 'via'
        : hop.kind === 'pour' || hop.viaPour ? 'pour' : 'trace';
      segments.push({
        kind,
        segmentIndex: i,
        stepIndex: spec.stepIndex,
        netName: spec.netName,
        fromPin, toPin,
        refDes: null,
        from: { ...hop.from },
        to: { ...hop.to },
        points: [{ ...hop.from }, { ...hop.to }],
        layerName: hop.layerName,
        toLayerName: hop.toLayerName ?? null,
        estimated: hop.estimated || copper.estimated,
        dashed: false,
        warnings: rpHopWarnings
          .filter((e) => e.hopIndex === i)
          .map((e) => e.warning),
        tintOverride: null,
        zOffsetMm,
        sourceHopKind: hop.kind,
        lengthMm: hop.lengthMm,
        widthMm: hop.widthMm,
        viaPour: hop.viaPour,
        ...(hop.planeHop ? { planeHop: hop.planeHop } : {}),
      });
    });
  } else {
    // Missing / disconnected / dense: straight dashed chord between the
    // known pin positions (either end may be open for endpoint segments).
    const snippet = copper && !copper.found
      ? disconnectedDiagnosticSnippet(copper.diagnostics) : null;
    const reason: RouteOverlayWarning = !fromPin || !toPin
      ? {
        kind: 'open-rail', subject: spec.netName, severity: 'info',
        message: `Open-ended rail leg for ${spec.netName}; copper is not `
          + `queried without two pin endpoints (showing estimated chord).`,
      }
      : copper && !copper.found
      ? {
        kind: 'disconnected-copper', subject: spec.netName,
        message: `No continuous copper on ${spec.netName} between `
          + `${fromPin} and ${toPin}; showing estimated chord.`
          + (snippet ? ` Diagnostic: ${snippet}` : ''),
      }
      : isDense(options, spec.netName)
        ? {
          kind: 'dense-net', subject: spec.netName,
          message: `${spec.netName} is a dense/plane net; copper is on-demand only, showing estimated chord.`,
        }
        : {
          kind: 'missing-copper', subject: spec.netName,
          message: `No resolved copper for ${spec.netName}; showing estimated chord.`,
        };
    warnings.push(reason);
    const from = spec.from?.positionMm ?? null;
    const to = spec.to?.positionMm ?? null;
    segments.push({
      kind: 'fallback-chord',
      segmentIndex: 0,
      stepIndex: spec.stepIndex,
      netName: spec.netName,
      fromPin, toPin,
      refDes: null,
      from, to,
      points: [from, to].filter((p): p is RouteOverlayPoint => p !== null),
      layerName: spec.from?.padLayers[0] ?? spec.to?.padLayers[0] ?? null,
      toLayerName: null,
      estimated: true,
      dashed: true,
      warnings: [reason],
      tintOverride: null,
      zOffsetMm,
      sourceHopKind: null,
      lengthMm: from && to
        ? Math.hypot(to.x - from.x, to.y - from.y) : null,
      widthMm: null,
      viaPour: false,
    });
  }

  // Info notes (open-rail, power-rail via) never tint.
  const tintOverride = warnings.some(
    (w) => isCountedRouteWarning(w)
      && (w.kind === 'shortcut-net' || w.kind === 'capacitor-component'
        || w.kind === 'return-path-gap'),
  ) ? 'warning' as const : null;
  if (tintOverride) {
    for (const seg of segments) {
      if (seg.warnings.some(isCountedRouteWarning)
        || warnings.some((w) => isCountedRouteWarning(w)
          && w.kind !== 'return-path-gap')) {
        seg.tintOverride = tintOverride;
      }
    }
  }
  // Preserve pin-to-pin metrics only when they describe this exact leg:
  // resolved copper between two known pins. Open-ended bridge/collapsed
  // legs may render endpoint-matched copper, but its pin-to-pin totals
  // belong to a different pin pair, so they stay null (n/a downstream).
  const metrics: RouteOverlayLegMetrics | null =
    copper && copper.found && copper.hops.length > 0 && fromPin && toPin
      ? {
        found: true,
        lengthMm: copper.lengthMm,
        delayPs: copper.delayPs,
        resistanceOhm: copper.resistanceOhm,
        viaCount: copper.hops.filter((h) => h.kind === 'via').length,
        layers: [...new Set(copper.hops.flatMap(
          (h) => (h.toLayerName ? [h.layerName, h.toLayerName] : [h.layerName]),
        ))],
        confidence: copper.confidence,
        estimated: copper.estimated,
        diagnostics: [...copper.diagnostics],
        returnPath: copper.returnPath
          ? {
            worstSeverity: copper.returnPath.summary.worstSeverity,
            minCoveragePct: copper.returnPath.summary.minCoveragePct,
            totalUncoveredMm: copper.returnPath.summary.totalUncoveredMm,
            worstGapMm: copper.returnPath.summary.worstGapMm,
            warningCount: copper.returnPath.summary.warningCount,
            severeCount: copper.returnPath.summary.severeCount,
            infoCount: copper.returnPath.summary.infoCount,
            crossesSplitCount: copper.returnPath.summary.crossesSplitCount,
            referenceTransitionCount:
              copper.returnPath.summary.referenceTransitionCount,
            estimated: copper.returnPath.summary.estimated,
            diagnostics: [...copper.returnPath.diagnostics],
            ...(() => {
              const worst = copper.returnPath.hops.find(
                (h) => h.hopIndex === copper.returnPath!.summary.worstHopIndex,
              );
              return worst?.referenceSides?.length
                ? {
                  referenceSidesLabel: worst.referenceSides.map((side) =>
                    `${side.referenceLayer} ${side.referenceNet ?? '?'} `
                    + `${side.coveragePct !== null ? `${side.coveragePct.toFixed(0)}%` : 'n/a'}`,
                  ).join(' / '),
                }
                : {};
            })(),
          }
          : null,
      }
      : null;
  return {
    legId,
    legIndex,
    kind: 'net',
    stepIndex: spec.stepIndex,
    netName: spec.netName,
    netId: spec.netId,
    refDes: null,
    componentId: null,
    fromPin, toPin,
    side: null,
    bodyHeightMm: null,
    depth: spec.depth,
    parallelIndex: spec.parallelIndex,
    zOffsetMm,
    estimated: segments.some((s) => s.estimated),
    warnings,
    tintOverride,
    segments,
    metrics,
  };
}

interface ComponentHopSpec {
  refDes: string;
  componentId: string | null;
  from: PinInfo | null;
  to: PinInfo | null;
  stepIndex: number;
  depth: number | null;
  parallelIndex: number;
  extraWarnings: RouteOverlayWarning[];
}

function buildComponentLeg(
  graph: ConnectivityGraph,
  spec: ComponentHopSpec,
  options: RouteOverlayOptions,
  legId: string,
  legIndex: number,
): RouteOverlayLeg {
  const zOffsetMm = spec.parallelIndex * ROUTE_OVERLAY_PARALLEL_Z_STEP_MM;
  const comp = spec.componentId
    ? graph.componentById.get(spec.componentId)
    : graph.components.find((c) => c.refDes === spec.refDes);
  const fromPin = spec.from?.key ?? null;
  const toPin = spec.to?.key ?? null;
  const from = spec.from?.positionMm ?? null;
  const to = spec.to?.positionMm ?? null;
  const tintOverride = spec.extraWarnings.some(
    (w) => w.kind === 'capacitor-component' || w.kind === 'shortcut-net',
  ) ? 'warning' as const : null;
  const segment: RouteOverlaySegment = {
    kind: 'component-hop',
    segmentIndex: 0,
    stepIndex: spec.stepIndex,
    netName: null,
    fromPin, toPin,
    refDes: spec.refDes,
    from, to,
    points: [from, to].filter((p): p is RouteOverlayPoint => p !== null),
    layerName: spec.from?.padLayers[0] ?? spec.to?.padLayers[0] ?? null,
    toLayerName: null,
    // A component-internal hop is a logical assumption, never proven copper.
    estimated: true,
    dashed: false,
    warnings: [...spec.extraWarnings],
    tintOverride,
    zOffsetMm,
    sourceHopKind: null,
    lengthMm: from && to ? Math.hypot(to.x - from.x, to.y - from.y) : null,
    widthMm: null,
    viaPour: false,
  };
  return {
    legId,
    legIndex,
    kind: 'component-hop',
    stepIndex: spec.stepIndex,
    netName: null,
    netId: null,
    refDes: spec.refDes,
    componentId: comp?.id ?? spec.componentId,
    fromPin, toPin,
    side: comp?.side || null,
    bodyHeightMm: bodyHeightMm(options, spec.refDes),
    depth: spec.depth,
    parallelIndex: spec.parallelIndex,
    zOffsetMm,
    estimated: true,
    warnings: [...spec.extraWarnings],
    tintOverride,
    segments: [segment],
    metrics: null,
  };
}

interface JumperLegSpec {
  label: string;
  from: PinInfo | null;
  to: PinInfo | null;
  stepIndex: number;
  depth: number | null;
  parallelIndex: number;
}

/**
 * White-wire what-if jumper leg: one dashed estimated segment
 * pin-to-pin with endpoint rings (renderer), never queried for
 * copper and carrying no length/delay/resistance metrics.
 */
function buildJumperLeg(
  spec: JumperLegSpec,
  legId: string,
  legIndex: number,
): RouteOverlayLeg {
  const zOffsetMm = spec.parallelIndex * ROUTE_OVERLAY_PARALLEL_Z_STEP_MM;
  const fromPin = spec.from?.key ?? null;
  const toPin = spec.to?.key ?? null;
  const from = spec.from?.positionMm ?? null;
  const to = spec.to?.positionMm ?? null;
  const warning: RouteOverlayWarning = {
    kind: 'virtual-jumper', subject: spec.label, severity: 'info',
    message: `White-wire what-if jumper ${spec.label}`
      + `${fromPin && toPin ? ` (${fromPin} → ${toPin})` : ''}`
      + ' — estimated, not as-built copper.',
  };
  const segment: RouteOverlaySegment = {
    kind: 'virtual-jumper',
    segmentIndex: 0,
    stepIndex: spec.stepIndex,
    netName: null,
    fromPin, toPin,
    refDes: null,
    from, to,
    points: [from, to].filter((pt): pt is RouteOverlayPoint => pt !== null),
    layerName: spec.from?.padLayers[0] ?? spec.to?.padLayers[0] ?? null,
    toLayerName: spec.to?.padLayers[0] ?? null,
    estimated: true,
    dashed: true,
    warnings: [warning],
    tintOverride: null,
    zOffsetMm,
    sourceHopKind: null,
    // No copper length is invented for a planned wire.
    lengthMm: null,
    widthMm: null,
    viaPour: false,
    jumperLabel: spec.label,
  };
  return {
    legId,
    legIndex,
    kind: 'virtual-jumper',
    stepIndex: spec.stepIndex,
    netName: null,
    netId: null,
    refDes: null,
    componentId: null,
    fromPin, toPin,
    side: null,
    bodyHeightMm: null,
    depth: spec.depth,
    parallelIndex: spec.parallelIndex,
    zOffsetMm,
    estimated: true,
    warnings: [warning],
    tintOverride: null,
    segments: [segment],
    metrics: null,
    jumperLabel: spec.label,
  };
}

/** Apply the hop cap in traversal order; drop legs emptied by truncation. */
function finalize(
  legs: RouteOverlayLeg[],
  options: RouteOverlayOptions,
  capTruncated: boolean,
): RouteOverlayResult {
  const maxHops = Math.max(0, options.maxHops ?? ROUTE_OVERLAY_DEFAULT_MAX_HOPS);
  const totalHops = legs.reduce((a, l) => a + l.segments.length, 0);
  let remaining = maxHops;
  const kept: RouteOverlayLeg[] = [];
  for (const leg of legs) {
    if (remaining <= 0) break;
    if (leg.segments.length <= remaining) {
      kept.push(leg);
      remaining -= leg.segments.length;
    } else {
      kept.push({ ...leg, segments: leg.segments.slice(0, remaining) });
      remaining = 0;
    }
  }
  kept.forEach((leg, i) => { leg.legIndex = i; });
  const renderedHops = kept.reduce((a, l) => a + l.segments.length, 0);
  return {
    legs: kept,
    totalHops,
    renderedHops,
    truncated: capTruncated || renderedHops < totalHops,
    stamp: options.stamp ? { ...options.stamp } : null,
  };
}

/* ---------------------------------------------------------- logical path */

/**
 * Build overlay legs for one logical {@link PathResult}. Steps walk
 * pin -> component -> pin -> net; each net step becomes a net leg between
 * its flanking pins (either flank open at a route endpoint), and each
 * component step flanked by two of its pins becomes a component-hop leg.
 * Endpoint components (route starts/ends at a component) emit no hop.
 * `shortcutNets` / `capacitorComponents` annotate the matching legs with
 * warning flags that override the leg tint (data only).
 */
export function buildLogicalRouteOverlay(
  graph: ConnectivityGraph,
  path: PathResult,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions = {},
): RouteOverlayResult {
  const prefix = options.legIdPrefix ?? 'route';
  if (!path.found || path.steps.length === 0) {
    return finalize([], options, false);
  }
  const shortcut = new Set(path.shortcutNets);
  const capacitors = new Set(path.capacitorComponents);
  const legs: RouteOverlayLeg[] = [];
  const steps = path.steps;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    // Lead steps flank legs at their pin's pad position (the lead
    // sits over the pad; the split-ring marker shows the sever).
    const flank = (idx: number) => (idx >= 0 && idx < steps.length
      && (steps[idx].kind === 'pin' || steps[idx].kind === 'lead')
      ? pinInfo(graph, steps[idx].id) : null);
    const prevPin = flank(i - 1);
    const nextPin = flank(i + 1);
    if (step.kind === 'net') {
      const net = graph.netById.get(step.id);
      const netName = net?.name ?? step.label;
      const warnings: RouteOverlayWarning[] = shortcut.has(netName)
        ? [{
          kind: 'shortcut-net', subject: netName,
          message: `Route shortcuts through ${net?.netClass ?? 'power/ground'} net ${netName}.`,
        }]
        : [];
      legs.push(buildNetLeg({
        netName, netId: step.id, from: prevPin, to: nextPin,
        stepIndex: i, depth: null, parallelIndex: 0, extraWarnings: warnings,
      }, resolved, options, `${prefix}:logical:${legs.length}:net:${netName}`, legs.length));
    } else if ((step.kind === 'pin' || step.kind === 'lead')
      && step.via === 'virtual-jumper' && prevPin) {
      const label = step.jumperLabel ?? 'jumper';
      legs.push(buildJumperLeg({
        label, from: prevPin, to: pinInfo(graph, step.id),
        stepIndex: i, depth: null, parallelIndex: 0,
      }, `${prefix}:logical:${legs.length}:jumper:${label}`, legs.length));
    } else if (step.kind === 'component' && prevPin && nextPin) {
      const comp = graph.componentById.get(step.id);
      const refDes = comp?.refDes ?? step.label;
      const warnings: RouteOverlayWarning[] = capacitors.has(refDes)
        ? [{
          kind: 'capacitor-component', subject: refDes,
          message: `Route crosses capacitor ${refDes} — not a DC connection.`,
        }]
        : [];
      legs.push(buildComponentLeg(graph, {
        refDes, componentId: step.id, from: prevPin, to: nextPin,
        stepIndex: i, depth: null, parallelIndex: 0, extraWarnings: warnings,
      }, options, `${prefix}:logical:${legs.length}:comp:${refDes}`, legs.length));
    }
    // Pin steps are leg endpoints, not legs of their own.
  }
  return finalize(legs, options, false);
}

/* ------------------------------------------------------------ power tree */

/**
 * Legs for one power-tree edge: bridge from `fromNet` into the first
 * component's fromPin, then per series component a component hop followed
 * by the collapsed intermediate net to the next component, finishing with
 * the last component's toPin out to `toNet`. Collapsed net names come from
 * `edge.collapsedNetNames` in traversal order; when the chain was
 * truncated upstream the surplus nets still emit (as fallback chords with
 * unknown pins) rather than being silently dropped.
 */
function buildPowerEdgeLegs(
  graph: ConnectivityGraph,
  edge: PowerTreeEdge,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions,
  ctx: { prefix: string; depth: number | null; parallelIndex: number; startLegIndex: number },
): RouteOverlayLeg[] {
  const legs: RouteOverlayLeg[] = [];
  const nextId = (tag: string) =>
    `${ctx.prefix}:power:${ctx.startLegIndex + legs.length}:${tag}`;
  const netNameOf = (netId: string) => graph.netById.get(netId)?.name ?? netId;
  const fromNetName = netNameOf(edge.fromNetId);
  const toNetName = netNameOf(edge.toNetId);
  const chain = edge.viaComponents;
  const chainWarnings: RouteOverlayWarning[] = edge.chainTruncated
    ? [{
      kind: 'chain-truncated', subject: edge.refDes,
      message: `Series chain ${fromNetName} -> ${toNetName} was truncated upstream; `
        + 'intermediate components beyond the cap are not shown.',
    }]
    : [];

  const entryPins = chain.map((c) => pinInfoByRef(graph, c.refDes, c.fromPin));
  const exitPins = chain.map((c) => pinInfoByRef(graph, c.refDes, c.toPin));
  const jumperLegs = (edge.viaJumpers?.length
    ? edge.viaJumpers
    : edge.viaJumperLabel
      ? [{ label: edge.viaJumperLabel, fromPinKey: edge.viaJumperFromPinKey ?? null, toPinKey: edge.viaJumperToPinKey ?? null }]
      : []).map((j) => ({
        label: j.label,
        from: pinInfoByKey(graph, j.fromPinKey),
        to: pinInfoByKey(graph, j.toPinKey),
      }));
  const jumperFromPin = jumperLegs[0]?.from ?? null;
  const jumperToPin = jumperLegs[jumperLegs.length - 1]?.to ?? null;

  // Bridge: fromNet -> first element's entry pin (open at the rail end).
  legs.push(buildNetLeg({
    netName: fromNetName, netId: edge.fromNetId,
    from: null, to: entryPins[0] ?? jumperFromPin,
    stepIndex: 0, depth: ctx.depth, parallelIndex: ctx.parallelIndex,
    extraWarnings: chainWarnings,
  }, resolved, options, nextId(`net:${fromNetName}`), ctx.startLegIndex + legs.length));

  // White-wire jumper leg. Pure jumper hop: bridge -> jumper -> exit.
  // Mixed collapsed chain: jumper position within the chain is not
  // retained on the edge, so it renders right after the bridge with
  // its exact endpoint pins (order approximate, endpoints exact).
  for (const jumper of jumperLegs) {
    legs.push(buildJumperLeg({
      label: jumper.label, from: jumper.from, to: jumper.to,
      stepIndex: 1, depth: ctx.depth, parallelIndex: ctx.parallelIndex,
    }, nextId(`jumper:${jumper.label}`), ctx.startLegIndex + legs.length));
  }

  chain.forEach((via, i) => {
    legs.push(buildComponentLeg(graph, {
      refDes: via.refDes, componentId: via.componentId,
      from: entryPins[i], to: exitPins[i],
      stepIndex: i + 1, depth: ctx.depth, parallelIndex: ctx.parallelIndex,
      extraWarnings: [],
    }, options, nextId(`comp:${via.refDes}`), ctx.startLegIndex + legs.length));

    const isLast = i === chain.length - 1;
    if (!isLast) {
      // Collapsed intermediate net between this component and the next.
      const collapsedName = edge.collapsedNetNames[i]
        ?? exitPins[i]?.key ?? `collapsed-${i}`;
      const collapsedNet = graph.nets.find((n) => n.name === collapsedName);
      legs.push(buildNetLeg({
        netName: collapsedName, netId: collapsedNet?.id ?? null,
        from: exitPins[i], to: entryPins[i + 1] ?? null,
        stepIndex: i + 1, depth: ctx.depth, parallelIndex: ctx.parallelIndex,
        extraWarnings: [],
      }, resolved, options, nextId(`net:${collapsedName}`), ctx.startLegIndex + legs.length));
    }
  });

  // Surplus collapsed nets beyond the retained chain (chainTruncated):
  // keep them visible as pin-less fallback chords, in order.
  for (let i = Math.max(0, chain.length - 1); i < edge.collapsedNetNames.length; i++) {
    if (i < chain.length - 1) continue;
    const name = edge.collapsedNetNames[i];
    const net = graph.nets.find((n) => n.name === name);
    legs.push(buildNetLeg({
      netName: name, netId: net?.id ?? null, from: null, to: null,
      stepIndex: chain.length, depth: ctx.depth,
      parallelIndex: ctx.parallelIndex, extraWarnings: chainWarnings,
    }, resolved, options, nextId(`net:${name}`), ctx.startLegIndex + legs.length));
  }

  // Exit: last element's toPin -> toNet (open at the rail end).
  legs.push(buildNetLeg({
    netName: toNetName, netId: edge.toNetId,
    from: exitPins[exitPins.length - 1] ?? jumperToPin, to: null,
    stepIndex: chain.length + 1, depth: ctx.depth,
    parallelIndex: ctx.parallelIndex, extraWarnings: [],
  }, resolved, options, nextId(`net:${toNetName}`), ctx.startLegIndex + legs.length));

  return legs;
}

/**
 * Whole-tree overlay: every power-tree edge, emitted in BFS depth order
 * (by target-net depth, stable by original edge order within a depth).
 * Parallel edges (same from/to nets) stay separate legs with distinct
 * legIds and a Z-only `parallelIndex * 0.015` mm offset — no XY offset.
 */
export function buildPowerTreeRouteOverlay(
  graph: ConnectivityGraph,
  tree: PowerTreeResult,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions = {},
): RouteOverlayResult {
  const prefix = options.legIdPrefix ?? 'route';
  if (!tree.found) return finalize([], options, false);
  const depthByNetId = new Map(tree.nodes.map((n) => [n.netId, n.depth]));
  const ordered = tree.edges
    .map((edge, index) => ({ edge, index, depth: depthByNetId.get(edge.toNetId) ?? null }))
    .sort((a, b) => (a.depth ?? Infinity) - (b.depth ?? Infinity) || a.index - b.index);

  let truncated = false;
  let selected = ordered;
  if (options.maxDepth !== undefined) {
    selected = selected.filter((e) => (e.depth ?? Infinity) <= options.maxDepth!);
    truncated ||= selected.length < ordered.length;
  }
  if (options.maxEdges !== undefined && selected.length > options.maxEdges) {
    selected = selected.slice(0, Math.max(0, options.maxEdges));
    truncated = true;
  }

  const parallelCounts = new Map<string, number>();
  const legs: RouteOverlayLeg[] = [];
  for (const { edge, depth } of selected) {
    const parallelKey = `${edge.fromNetId}\u0000${edge.toNetId}`;
    const parallelIndex = parallelCounts.get(parallelKey) ?? 0;
    parallelCounts.set(parallelKey, parallelIndex + 1);
    legs.push(...buildPowerEdgeLegs(graph, edge, resolved, options, {
      prefix, depth, parallelIndex, startLegIndex: legs.length,
    }));
  }
  return finalize(legs, options, truncated);
}

/**
 * Single-edge overlay (one power-tree hop, e.g. VBUS -[F1 -> D2]-> VCC).
 */
export function buildPowerEdgeRouteOverlay(
  graph: ConnectivityGraph,
  edge: PowerTreeEdge,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions & { depth?: number | null; parallelIndex?: number } = {},
): RouteOverlayResult {
  const legs = buildPowerEdgeLegs(graph, edge, resolved, options, {
    prefix: options.legIdPrefix ?? 'route',
    depth: options.depth ?? null,
    parallelIndex: options.parallelIndex ?? 0,
    startLegIndex: 0,
  });
  return finalize(legs, options, false);
}

/**
 * Root-to-node chain overlay: follow `parentNetId` from the target net
 * back to the root, then emit those edges root-first. When parallel edges
 * connect the same nets, the first in tree order is used (deterministic);
 * use the whole-tree builder to see every parallel leg. Returns no legs
 * when the target is unknown or unreachable from the root.
 */
export function buildPowerChainRouteOverlay(
  graph: ConnectivityGraph,
  tree: PowerTreeResult,
  targetNetId: string,
  resolved: ResolvedCopperHops,
  options: RouteOverlayOptions = {},
): RouteOverlayResult {
  const prefix = options.legIdPrefix ?? 'route';
  if (!tree.found) return finalize([], options, false);
  const nodeByNetId = new Map(tree.nodes.map((n) => [n.netId, n]));
  if (!nodeByNetId.has(targetNetId)) return finalize([], options, false);

  const chainEdges: Array<{ edge: PowerTreeEdge; depth: number }> = [];
  const seen = new Set<string>();
  let cursor: string | null = targetNetId;
  while (cursor !== null && cursor !== tree.rootNetId) {
    if (seen.has(cursor)) return finalize([], options, false); // cycle guard
    seen.add(cursor);
    const node = nodeByNetId.get(cursor);
    if (!node || node.parentNetId === null) return finalize([], options, false);
    const edge = tree.edges.find(
      (e) => e.fromNetId === node.parentNetId && e.toNetId === cursor,
    );
    if (!edge) return finalize([], options, false);
    chainEdges.push({ edge, depth: node.depth });
    cursor = node.parentNetId;
  }
  chainEdges.reverse();

  let truncated = false;
  let selected = chainEdges;
  if (options.maxDepth !== undefined) {
    selected = selected.filter((e) => e.depth <= options.maxDepth!);
    truncated = selected.length < chainEdges.length;
  }
  const legs: RouteOverlayLeg[] = [];
  for (const { edge, depth } of selected) {
    legs.push(...buildPowerEdgeLegs(graph, edge, resolved, options, {
      prefix, depth, parallelIndex: 0, startLegIndex: legs.length,
    }));
  }
  return finalize(legs, options, truncated);
}
