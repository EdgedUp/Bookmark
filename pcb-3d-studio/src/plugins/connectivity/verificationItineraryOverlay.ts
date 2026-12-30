/**
 * Verification Itinerary 3D overlay (pure leg builder, Stage 2).
 *
 * Reuses routeOverlayBuilder legs (fallback chords when copper is
 * unresolved — never resolves copper itself) tinted by leg status:
 * pass emerald, fail red, unknown amber. Diff view shows the
 * effective chain plus the baseline chain (dashed) for severed /
 * rerouted legs; As-Built shows baseline only; What-If effective
 * only. Numbered stop badges (hollow ghost badge on virtually
 * removed DNP stops), white-wire jumper segments, and lifted-lead
 * split-ring markers ride the same leg list. The depop ghost overlay
 * is a separate App overlay and remains untouched; hidden-layer
 * segments ghost through the existing mesh logic.
 *
 * Cap ITINERARY_OVERLAY_MAX_LEGS legs; the selected leg's legs and
 * its endpoint badges always win priority, other legs dim.
 */
import type { ConnectivityGraph } from './connectivity';
import {
  buildLogicalRouteOverlay, type RouteOverlayLeg,
  type RouteOverlayResult,
} from './routeOverlayBuilder';
import {
  liftedMarkerLeg, type WhatIfDiffViewMode,
} from './whatIfDiffOverlay';
import type {
  ItineraryLegResult, VerificationItineraryResult,
} from './verificationItineraryEngine';
import type { LiftedLeadPin } from '../rework/reworkJumperSync';

export const ITINERARY_OVERLAY_MAX_LEGS = 72;

export type ItineraryViewMode = WhatIfDiffViewMode;

export interface VerificationItineraryOverlayResult {
  result: RouteOverlayResult;
  shownLegs: number;
  totalLegs: number;
  truncated: boolean;
  showingLabel: string;
}

function tintLegs(
  legs: RouteOverlayLeg[], leg: ItineraryLegResult,
  dimmed: boolean, dashed: boolean,
): RouteOverlayLeg[] {
  return legs.map((overlayLeg) => ({
    ...overlayLeg,
    itineraryStatus: leg.status,
    itineraryLegIndex: leg.index,
    diffDimmed: dimmed,
    segments: overlayLeg.segments.map((seg) => ({
      ...seg,
      itineraryStatus: leg.status,
      itineraryLegIndex: leg.index,
      diffDimmed: dimmed,
      dashed: dashed || seg.dashed,
    })),
  }));
}

function legOverlayLegs(
  graph: ConnectivityGraph, leg: ItineraryLegResult,
  view: ItineraryViewMode, dimmed: boolean,
): RouteOverlayLeg[] {
  const legs: RouteOverlayLeg[] = [];
  const empty = new Map();
  const showBaseline = view !== 'what-if' && leg.baselinePath
    && (view === 'as-built' || leg.change === 'severed'
      || leg.change === 'rerouted');
  const showEffective = view !== 'as-built' && leg.effectivePath;
  if (showBaseline && leg.baselinePath) {
    const built = buildLogicalRouteOverlay(graph, leg.baselinePath, empty, {
      legIdPrefix: `itinerary:leg:${leg.index}:base`,
    });
    legs.push(...tintLegs(built.legs, leg, dimmed, true));
  }
  if (showEffective && leg.effectivePath) {
    const built = buildLogicalRouteOverlay(graph, leg.effectivePath, empty, {
      legIdPrefix: `itinerary:leg:${leg.index}:eff`,
    });
    legs.push(...tintLegs(built.legs, leg, dimmed, false));
  }
  return legs;
}

/** Badge anchor: pin pad, component pin centroid, or net pin centroid. */
function stopPosition(
  graph: ConnectivityGraph,
  resolved: { kind: string; id: string } | null,
): { x: number; y: number; layer: string | null } | null {
  if (!resolved) return null;
  const centroid = (pinIds: readonly string[]) => {
    const pts = pinIds
      .map((id) => graph.pinById.get(id))
      .filter((p) => p?.positionMm)
      .slice(0, 64);
    if (pts.length === 0) return null;
    return {
      x: pts.reduce((n, p) => n + p!.positionMm!.x, 0) / pts.length,
      y: pts.reduce((n, p) => n + p!.positionMm!.y, 0) / pts.length,
      layer: pts[0]!.padLayers[0] ?? null,
    };
  };
  if (resolved.kind === 'pin') {
    const pin = graph.pinById.get(resolved.id);
    return pin?.positionMm
      ? {
        x: pin.positionMm.x, y: pin.positionMm.y,
        layer: pin.padLayers[0] ?? null,
      }
      : null;
  }
  if (resolved.kind === 'component') {
    const comp = graph.componentById.get(resolved.id);
    return comp ? centroid(comp.pinIds) : null;
  }
  const net = graph.netById.get(resolved.id);
  return net ? centroid(net.pinIds) : null;
}

export function buildVerificationItineraryOverlay(
  graph: ConnectivityGraph,
  result: VerificationItineraryResult,
  liftedPins: readonly LiftedLeadPin[],
  opts: {
    view?: ItineraryViewMode;
    selectedLegIndex?: number | null;
    maxLegs?: number;
  } = {},
): VerificationItineraryOverlayResult {
  const view = opts.view ?? 'diff';
  const maxLegs = opts.maxLegs ?? ITINERARY_OVERLAY_MAX_LEGS;
  const selected = opts.selectedLegIndex ?? null;

  // Selected leg first (priority under the cap), then itinerary order.
  const orderedLegs = [...result.legs].sort((a, b) =>
    (a.index === selected ? 0 : 1) - (b.index === selected ? 0 : 1)
    || a.index - b.index);
  const all: RouteOverlayLeg[] = [];
  for (const leg of orderedLegs) {
    const dimmed = selected !== null && leg.index !== selected;
    all.push(...legOverlayLegs(graph, leg, view, dimmed));
  }

  // Numbered stop badges. Status = worst adjacent leg status
  // (fail > unknown > pass); segment endpoints use their one leg.
  const statusRank = { pass: 0, unknown: 1, fail: 2 } as const;
  const badgeLegs: RouteOverlayLeg[] = [];
  for (const stop of result.stops) {
    const pos = stopPosition(graph, stop.resolved);
    if (!pos) continue;
    const adjacent = result.legs.filter(
      (l) => l.fromStopIndex === stop.index
        || l.toStopIndex === stop.index,
    );
    const status = adjacent.length === 0
      ? 'unknown' as const
      : adjacent.reduce((worst, l) =>
        statusRank[l.status] > statusRank[worst] ? l.status : worst,
      'pass' as ItineraryLegResult['status']);
    const dimmed = selected !== null
      && !adjacent.some((l) => l.index === selected);
    badgeLegs.push({
      legId: `itinerary:badge:${stop.index}`,
      legIndex: 0,
      kind: 'virtual-jumper',
      stepIndex: stop.index,
      netName: null,
      netId: null,
      refDes: stop.resolved?.kind === 'component'
        ? stop.resolved.label : null,
      componentId: stop.resolved?.kind === 'component'
        ? stop.resolved.id : null,
      fromPin: stop.resolved?.kind === 'pin' ? stop.resolved.label : null,
      toPin: stop.resolved?.kind === 'pin' ? stop.resolved.label : null,
      side: null,
      bodyHeightMm: null,
      depth: null,
      parallelIndex: 0,
      zOffsetMm: 0.05,
      estimated: true,
      warnings: stop.removedComponent ? [{
        kind: 'virtual-jumper',
        subject: stop.resolved?.label ?? stop.stop.spec,
        message: 'Stop is on a virtually removed component (ghost DNP).',
        severity: 'info',
      }] : [],
      tintOverride: null,
      diffDimmed: dimmed,
      itineraryStatus: status,
      itineraryLegIndex: adjacent[0]?.index ?? null,
      badgeNumber: stop.index + 1,
      ghostDnp: stop.removedComponent,
      segments: [{
        kind: 'itinerary-badge',
        segmentIndex: 0,
        stepIndex: stop.index,
        netName: null,
        fromPin: stop.resolved?.kind === 'pin'
          ? stop.resolved.label : null,
        toPin: stop.resolved?.kind === 'pin' ? stop.resolved.label : null,
        refDes: stop.resolved?.kind === 'component'
          ? stop.resolved.label : null,
        from: { x: pos.x, y: pos.y },
        to: { x: pos.x, y: pos.y },
        points: [{ x: pos.x, y: pos.y }],
        layerName: pos.layer,
        toLayerName: null,
        estimated: true,
        dashed: stop.removedComponent,
        warnings: [],
        tintOverride: null,
        zOffsetMm: 0.05,
        sourceHopKind: null,
        lengthMm: null,
        widthMm: null,
        viaPour: false,
        jumperLabel: null,
        diffDimmed: dimmed,
        itineraryStatus: status,
        itineraryLegIndex: adjacent[0]?.index ?? null,
        badgeNumber: stop.index + 1,
        ghostDnp: stop.removedComponent,
      }],
    });
  }
  // Selected leg's endpoint badges first among badges.
  badgeLegs.sort((a, b) =>
    (a.diffDimmed ? 1 : 0) - (b.diffDimmed ? 1 : 0)
    || (a.badgeNumber ?? 0) - (b.badgeNumber ?? 0));
  all.push(...badgeLegs);

  const selectedLeg = selected !== null
    ? result.legs.find((l) => l.index === selected) : undefined;
  for (const lifted of liftedPins) {
    const pinKey = graph.pinById.get(lifted.pinId)?.key;
    const dimmed = selected !== null
      && !(pinKey && selectedLeg?.usesLifted.includes(pinKey));
    const marker = liftedMarkerLeg(graph, lifted, dimmed);
    if (marker) all.push(marker);
  }

  const totalLegs = all.length;
  const shown = all.slice(0, maxLegs)
    .map((leg, i) => ({ ...leg, legIndex: i }));
  return {
    result: {
      legs: shown,
      totalHops: all.reduce((n, l) => n + l.segments.length, 0),
      renderedHops: shown.reduce((n, l) => n + l.segments.length, 0),
      truncated: totalLegs > shown.length,
      stamp: null,
    },
    shownLegs: shown.length,
    totalLegs,
    truncated: totalLegs > shown.length,
    showingLabel: `Showing ${shown.length} of ${totalLegs} legs`,
  };
}
