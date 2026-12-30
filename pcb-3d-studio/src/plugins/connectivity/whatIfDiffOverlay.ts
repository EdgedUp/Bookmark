/**
 * What-If Change Diff 3D overlay (pure leg builder).
 *
 * Reuses routeOverlayBuilder legs (fallback chords when copper is
 * unresolved — the diff overlay never resolves copper itself):
 * severed rows draw their baseline chain red dashed, bridged rows
 * their effective chain emerald/cyan dashed, rerouted rows both
 * (baseline red dashed, effective amber), rail rows have no path
 * legs. Lifted pins get a split-ring/tick marker leg at the pad.
 * Cap DIFF_OVERLAY_MAX_LEGS legs total; the selected row's legs
 * always win priority and other rows dim. Depop ghost overlay is a
 * separate App overlay and remains untouched; hidden-layer legs
 * ghost through the existing mesh logic.
 */
import type { ConnectivityGraph } from './connectivity';
import { resolveEndpoint } from './connectivityPaths';
import {
  buildLogicalRouteOverlay, type RouteOverlayDiffTint,
  type RouteOverlayLeg, type RouteOverlayResult,
} from './routeOverlayBuilder';
import type { WhatIfChangeDiff, WhatIfDiffRow } from './whatIfChangeDiff';
import type { LiftedLeadPin } from '../rework/reworkJumperSync';

export const DIFF_OVERLAY_MAX_LEGS = 48;

export type WhatIfDiffViewMode = 'diff' | 'as-built' | 'what-if';

export interface WhatIfDiffOverlayResult {
  result: RouteOverlayResult;
  /** Legs rendered (<= DIFF_OVERLAY_MAX_LEGS). */
  shownLegs: number;
  /** Legs available before the cap. */
  totalLegs: number;
  truncated: boolean;
  /** "Showing M of N legs" label. */
  showingLabel: string;
}

function tintLegs(
  legs: RouteOverlayLeg[], tint: RouteOverlayDiffTint,
  rowId: string, dimmed: boolean, dashed: boolean,
): RouteOverlayLeg[] {
  return legs.map((leg) => ({
    ...leg,
    diffTint: tint,
    diffDimmed: dimmed,
    diffRowId: rowId,
    segments: leg.segments.map((seg) => ({
      ...seg,
      diffTint: tint,
      diffDimmed: dimmed,
      dashed: dashed || seg.dashed,
    })),
  }));
}

function rowLegs(
  graph: ConnectivityGraph, row: WhatIfDiffRow,
  view: WhatIfDiffViewMode, dimmed: boolean,
): RouteOverlayLeg[] {
  const legs: RouteOverlayLeg[] = [];
  const empty = new Map();
  const showBaseline = view !== 'what-if' && row.baselinePath
    && (row.status === 'severed' || row.status === 'rerouted'
      || view === 'as-built');
  const showEffective = view !== 'as-built' && row.effectivePath
    && (row.status === 'bridged' || row.status === 'rerouted'
      || view === 'what-if');
  if (showBaseline && row.baselinePath) {
    const built = buildLogicalRouteOverlay(graph, row.baselinePath, empty, {
      legIdPrefix: `diff:${row.id}:base`,
    });
    legs.push(...tintLegs(built.legs, 'severed', row.id, dimmed, true));
  }
  if (showEffective && row.effectivePath) {
    const built = buildLogicalRouteOverlay(graph, row.effectivePath, empty, {
      legIdPrefix: `diff:${row.id}:eff`,
    });
    const tint: RouteOverlayDiffTint = row.status === 'rerouted'
      ? 'rerouted' : 'bridged';
    legs.push(...tintLegs(
      built.legs, tint, row.id, dimmed, tint === 'bridged',
    ));
  }
  return legs;
}

export function liftedMarkerLeg(
  graph: ConnectivityGraph, lifted: LiftedLeadPin, dimmed: boolean,
): RouteOverlayLeg | null {
  const pin = graph.pinById.get(lifted.pinId);
  if (!pin?.positionMm) return null;
  const pos = { x: pin.positionMm.x, y: pin.positionMm.y };
  return {
    legId: `diff:lifted:${lifted.pinId}`,
    legIndex: 0,
    kind: 'virtual-jumper',
    stepIndex: 0,
    netName: pin.netId ? graph.netById.get(pin.netId)?.name ?? null : null,
    netId: pin.netId,
    refDes: pin.refDes,
    componentId: pin.componentId,
    fromPin: pin.key,
    toPin: pin.key,
    side: null,
    bodyHeightMm: null,
    depth: null,
    parallelIndex: 0,
    zOffsetMm: 0.03,
    estimated: true,
    warnings: [{
      kind: 'virtual-jumper',
      subject: pin.key,
      message: `Lifted lead modeled at ${pin.key} (${lifted.mode}) — `
        + 'severed from pad/component.',
      severity: 'info',
    }],
    tintOverride: null,
    diffTint: 'lifted',
    diffDimmed: dimmed,
    diffRowId: null,
    segments: [{
      kind: 'lifted-marker',
      segmentIndex: 0,
      stepIndex: 0,
      netName: pin.netId ? graph.netById.get(pin.netId)?.name ?? null : null,
      fromPin: pin.key,
      toPin: pin.key,
      refDes: pin.refDes,
      from: pos,
      to: pos,
      points: [pos],
      layerName: pin.padLayers[0] ?? null,
      toLayerName: null,
      estimated: true,
      dashed: true,
      warnings: [],
      tintOverride: null,
      zOffsetMm: 0.03,
      sourceHopKind: null,
      lengthMm: null,
      widthMm: null,
      viaPour: false,
      jumperLabel: lifted.labels[0] ?? null,
      diffTint: 'lifted',
      diffDimmed: dimmed,
    }],
  };
}

export function buildWhatIfDiffOverlay(
  graph: ConnectivityGraph,
  diff: WhatIfChangeDiff,
  liftedPins: readonly LiftedLeadPin[],
  opts: {
    view?: WhatIfDiffViewMode;
    selectedRowId?: string | null;
    maxLegs?: number;
  } = {},
): WhatIfDiffOverlayResult {
  const view = opts.view ?? 'diff';
  const maxLegs = opts.maxLegs ?? DIFF_OVERLAY_MAX_LEGS;
  const selectedId = opts.selectedRowId ?? null;
  const orderedRows = [...diff.rows].sort((a, b) =>
    (a.id === selectedId ? 0 : 1) - (b.id === selectedId ? 0 : 1));
  const all: RouteOverlayLeg[] = [];
  for (const row of orderedRows) {
    const dimmed = Boolean(selectedId && row.id !== selectedId);
    all.push(...rowLegs(graph, row, view, dimmed));
  }
  const selectedRow = selectedId
    ? diff.rows.find((r) => r.id === selectedId) : undefined;
  for (const lifted of liftedPins) {
    // A selected row that depends on this lifted pin keeps its
    // marker at full strength; unrelated markers dim.
    const pinKey = graph.pinById.get(lifted.pinId)?.key;
    const dimmed = Boolean(selectedId)
      && !(pinKey && selectedRow?.usesLifted.includes(pinKey));
    const marker = liftedMarkerLeg(graph, lifted, dimmed);
    if (marker) all.push(marker);
  }
  const totalLegs = all.length;
  const shown = all.slice(0, maxLegs)
    .map((leg, i) => ({ ...leg, legIndex: i }));
  const totalHops = shown.reduce((n, l) => n + l.segments.length, 0);
  return {
    result: {
      legs: shown,
      totalHops: all.reduce((n, l) => n + l.segments.length, 0),
      renderedHops: totalHops,
      truncated: totalLegs > shown.length,
      stamp: null,
    },
    shownLegs: shown.length,
    totalLegs,
    truncated: totalLegs > shown.length,
    showingLabel: `Showing ${shown.length} of ${totalLegs} legs`,
  };
}


/**
 * Endpoint to focus when a diff row is clicked. Rail rows from the
 * All Supply Domains overview carry the synthetic root label in
 * fromSpec (not a graph node), so fall back to the target rail in
 * toSpec instead of silently doing nothing.
 */
export function diffRowFocusEndpoint(
  graph: ConnectivityGraph, row: Pick<WhatIfDiffRow, 'fromSpec' | 'toSpec'>,
) {
  return resolveEndpoint(graph, row.fromSpec)
    ?? resolveEndpoint(graph, row.toSpec);
}

export interface DiffOverlayPaintWaitOptions {
  timeoutMs?: number;
  /** Mounted overlay leg ids; defaults to the live overlay DOM node. */
  queryLegIds?: () => readonly string[];
  requestFrame?: (cb: () => void) => void;
  now?: () => number;
}

function liveOverlayLegIds(): string[] {
  if (typeof document === 'undefined') return [];
  const el = document.querySelector('[data-testid="copper-path-overlay"]');
  const legs = el?.getAttribute('data-legs') ?? '';
  return legs ? legs.split(',').filter(Boolean) : [];
}

/**
 * Wait until the expected diff legs are actually mounted in the
 * overlay DOM, then two animation frames so the scene-injected mesh
 * has painted before capture. Replaces a fixed rAF+timeout guess,
 * which could capture before React published the overlay / the lazy
 * overlay chunk mounted / a heavy frame landed. Returns false on
 * timeout (caller should fail the export rather than ship a PNG
 * without the diff legs). No expected legs = nothing to wait for.
 */
export async function waitForWhatIfDiffOverlayPaint(
  expectedLegIds: readonly string[],
  opts: DiffOverlayPaintWaitOptions = {},
): Promise<boolean> {
  if (expectedLegIds.length === 0) return true;
  const timeoutMs = opts.timeoutMs ?? 5000;
  const query = opts.queryLegIds ?? liveOverlayLegIds;
  const raf = opts.requestFrame
    ?? ((cb: () => void) => { requestAnimationFrame(cb); });
  const now = opts.now ?? (() => performance.now());
  const nextFrame = () => new Promise<void>((resolve) => raf(resolve));
  const deadline = now() + timeoutMs;
  for (;;) {
    const mounted = new Set(query());
    if (expectedLegIds.every((id) => mounted.has(id))) {
      await nextFrame();
      await nextFrame();
      return true;
    }
    if (now() >= deadline) return false;
    await nextFrame();
  }
}

/** Generic alias: wait for any overlay leg ids to mount + paint. */
export const waitForOverlayPaint = waitForWhatIfDiffOverlayPaint;
