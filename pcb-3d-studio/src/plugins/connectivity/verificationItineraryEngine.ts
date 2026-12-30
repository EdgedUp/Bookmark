/**
 * Rework Verification Itinerary engine (pure, query-time only).
 *
 * Evaluates each itinerary leg twice with the existing solver:
 * as-built baseline (no removals/jumpers/lifted leads) vs the
 * effective what-if state (effectiveRemovedIds union + white-wire
 * jumpers incl. lifted leads). Nothing here mutates the graph, IPC
 * geometry, rework mods, or depop state; electrical widths are never
 * touched. Trace cuts are NOT modeled (existing copper is not
 * severed) and are surfaced as partial-coverage warnings.
 *
 * Per leg: pass / fail / unknown against the expected connected or
 * severed outcome, plus the baseline->what-if change class
 * (severed / bridged / rerouted / unchanged-*), normalized chains,
 * and estimated cause attribution. Coverage maps every active
 * (visible) rework mod to the legs that verify it, or reports it
 * unverified with the reason (skipped/conflicting diagnostic, sync
 * toggle off, deadbug not modeled, no covering leg).
 */
import type { ConnectivityGraph } from './connectivity';
import {
  findPath, resolveEndpoint, type PathResult,
} from './connectivityPaths';
import { normalizeChainTokens, type WhatIfDiffRow } from './whatIfChangeDiff';
import type {
  JumperDiagnostic, LiftedLeadPin, VirtualJumper,
} from '../rework/reworkJumperSync';
import type { ReworkMod } from '../rework/reworkData';
import {
  removeComponentModRefDes,
} from '../rework/reworkDnpSync';
import {
  createItineraryStop, itineraryStopsFromMod,
  ITINERARY_MAX_CHAIN_TOKENS, ITINERARY_MAX_COVERAGE_MODS,
  ITINERARY_MAX_DIAGNOSTICS, ITINERARY_MAX_LEGS,
  ITINERARY_MAX_SEARCH_RESULTS, ITINERARY_MAX_STOPS,
  type ItineraryCheck, type ItineraryExpectation, type ItineraryStop,
  type ItineraryStopKind, type VerificationItinerary,
} from '../rework/verificationItinerary';

export type ItineraryLegStatus = 'pass' | 'fail' | 'unknown';
export type ItineraryLegChange =
  | 'severed' | 'bridged' | 'rerouted'
  | 'unchanged-connected' | 'unchanged-severed' | 'unknown';

export interface ItineraryResolvedStop {
  index: number;
  stop: ItineraryStop;
  resolved: { kind: ItineraryStopKind; id: string; label: string } | null;
  diagnostic: string | null;
  /** Stop sits on a virtually removed component (ghost DNP). */
  removedComponent: boolean;
  /** Stop pin has a modeled lifted lead. */
  lifted: boolean;
  /** This stop revisits an earlier stop (explicit cycle). */
  revisitOf: number | null;
}

export interface ItineraryLegResult {
  /** Leg ordinal (0-based) among evaluated legs. */
  index: number;
  id: string;
  fromStopIndex: number;
  toStopIndex: number;
  fromLabel: string;
  toLabel: string;
  fromSpec: string;
  toSpec: string;
  expected: ItineraryExpectation;
  status: ItineraryLegStatus;
  change: ItineraryLegChange;
  baselineFound: boolean;
  effectiveFound: boolean;
  baselineChain: string[];
  effectiveChain: string[];
  baselineHops: number;
  effectiveHops: number;
  baselineLengthMm: number | null;
  effectiveLengthMm: number | null;
  lengthDeltaMm: number | null;
  usesJumper: string[];
  usesLifted: string[];
  causes: string[];
  causesEstimated: boolean;
  /** Jumper / lifted / IC-hop / capacitor model estimate involved. */
  estimated: boolean;
  warnings: string[];
  truncated: boolean;
  selfLoop: boolean;
  cycle: boolean;
  check: ItineraryCheck;
  baselinePath: PathResult | null;
  effectivePath: PathResult | null;
}

export interface ItineraryCoverageEntry {
  modId: string;
  label: string;
  kind: ReworkMod['kind'];
  status: 'mapped' | 'unverified';
  legIndices: number[];
  stopIndices: number[];
  /** Why unverified; null when mapped. */
  reason: string | null;
  /** Mapped, but part of the mod is not modeled (cut / deadbug). */
  partial: boolean;
  warnings: string[];
}

export interface ItineraryDiagnostic {
  kind: 'skipped' | 'conflict' | 'unresolved' | 'cycle' | 'cap'
    | 'sync-off' | 'cut-trace' | 'info';
  message: string;
  modId?: string;
}

export interface VerificationItineraryResult {
  stops: ItineraryResolvedStop[];
  legs: ItineraryLegResult[];
  coverage: ItineraryCoverageEntry[];
  diagnostics: ItineraryDiagnostic[];
  counts: Record<ItineraryLegStatus, number>;
  changeCounts: Record<ItineraryLegChange, number>;
  coverageCounts: { mapped: number; unverified: number };
  hiddenModCount: number;
  truncated: boolean;
  /** pass only when every leg passes and every mod is mapped. */
  verdict: ItineraryLegStatus;
  verdictReasons: string[];
}

export interface VerificationItineraryInput {
  graph: ConnectivityGraph;
  itinerary: VerificationItinerary;
  removedComponentIds?: ReadonlySet<string>;
  virtualJumpers?: readonly VirtualJumper[];
  liftedPins?: readonly LiftedLeadPin[];
  diagnostics?: readonly JumperDiagnostic[];
  reworkMods?: readonly ReworkMod[];
  dnpSyncOn?: boolean;
  jumperSyncOn?: boolean;
  avoidPowerGround?: boolean;
}

function ambiguityCount(
  graph: ConnectivityGraph, stop: ItineraryStop,
): number {
  const spec = stop.spec.trim();
  const lower = spec.toLowerCase();
  if (stop.kind === 'pin') {
    if (graph.pinById.has(spec)) return 1;
    return graph.pins.filter((p) => p.key.toLowerCase() === lower).length;
  }
  if (stop.kind === 'component') {
    if (graph.componentById.has(spec)) return 1;
    return graph.components
      .filter((c) => c.refDes.toLowerCase() === lower).length;
  }
  if (graph.netById.has(spec)) return 1;
  return graph.nets.filter((n) => n.name.toLowerCase() === lower).length;
}

export function evaluateVerificationItinerary(
  input: VerificationItineraryInput,
): VerificationItineraryResult {
  const { graph, itinerary } = input;
  const removed = input.removedComponentIds ?? new Set<string>();
  const jumpers = [...(input.virtualJumpers ?? [])]
    .filter((j) => graph.pinById.has(j.fromPinId)
      && graph.pinById.has(j.toPinId));
  const lifted = [...(input.liftedPins ?? [])]
    .filter((l) => graph.pinById.has(l.pinId));
  const liftedPinIds = new Set(lifted.map((l) => l.pinId));
  const diagnostics: ItineraryDiagnostic[] = [];
  const pushDiag = (d: ItineraryDiagnostic) => {
    if (diagnostics.length < ITINERARY_MAX_DIAGNOSTICS) diagnostics.push(d);
  };
  let truncated = false;

  const removedCompIds = new Set<string>();
  const removedRefDes = new Set<string>();
  for (const spec of removed) {
    const comp = graph.componentById.get(spec)
      ?? graph.components.find((c) => c.refDes === spec);
    if (comp) {
      removedCompIds.add(comp.id);
      removedRefDes.add(comp.refDes);
    }
  }

  // ---- resolve stops ---------------------------------------------
  const cappedStops = itinerary.stops.slice(0, ITINERARY_MAX_STOPS);
  if (cappedStops.length < itinerary.stops.length) {
    truncated = true;
    pushDiag({
      kind: 'cap',
      message: `Itinerary truncated at ${ITINERARY_MAX_STOPS} stops `
        + `(${itinerary.stops.length} supplied).`,
    });
  }
  const firstSeenAt = new Map<string, number>();
  const stops: ItineraryResolvedStop[] = cappedStops.map((stop, index) => {
    const key = `${stop.kind}:${stop.spec.trim().toLowerCase()}`;
    const revisitOf = firstSeenAt.has(key) ? firstSeenAt.get(key)! : null;
    if (revisitOf === null) firstSeenAt.set(key, index);
    else {
      pushDiag({
        kind: 'cycle',
        message: `Stop ${index + 1} (${stop.label ?? stop.spec}) revisits `
          + `stop ${revisitOf + 1} — explicit cycle leg.`,
      });
    }
    const ambiguous = ambiguityCount(graph, stop);
    const ep = resolveEndpoint(graph, stop.spec);
    let resolved: ItineraryResolvedStop['resolved'] = null;
    let diagnostic: string | null = null;
    if (ambiguous > 1) {
      diagnostic = `Stop ${index + 1} "${stop.spec}" is ambiguous `
        + `(${ambiguous} ${stop.kind}s share that name) — not guessed.`;
      pushDiag({ kind: 'conflict', message: diagnostic });
    } else if (!ep) {
      diagnostic = `Stop ${index + 1} "${stop.spec}" does not resolve `
        + `to a ${stop.kind} on this board.`;
      pushDiag({ kind: 'unresolved', message: diagnostic });
    } else if (ep.kind !== stop.kind) {
      diagnostic = `Stop ${index + 1} "${stop.spec}" resolves to a `
        + `${ep.kind} (${ep.label}), not a ${stop.kind}.`;
      pushDiag({ kind: 'conflict', message: diagnostic });
    } else {
      resolved = { kind: stop.kind, id: ep.id, label: ep.label };
    }
    const pin = resolved?.kind === 'pin'
      ? graph.pinById.get(resolved.id) : undefined;
    const removedComponent = Boolean(
      (resolved?.kind === 'component' && removedCompIds.has(resolved.id))
      || (pin && removedCompIds.has(pin.componentId)),
    );
    return {
      index,
      stop,
      resolved,
      diagnostic,
      removedComponent,
      lifted: Boolean(pin && liftedPinIds.has(pin.id)),
      revisitOf,
    };
  });

  // ---- legs --------------------------------------------------------
  const legPairs: Array<[number, number]> = [];
  for (let i = 1; i < stops.length; i += 1) {
    if (!stops[i].stop.breakBefore) legPairs.push([i - 1, i]);
  }
  const evaluatedPairs = legPairs.slice(0, ITINERARY_MAX_LEGS);
  if (evaluatedPairs.length < legPairs.length) {
    truncated = true;
    pushDiag({
      kind: 'cap',
      message: `Legs truncated at ${ITINERARY_MAX_LEGS} `
        + `(${legPairs.length} supplied); remaining legs not evaluated.`,
    });
  }

  const allModCauses = [
    ...[...removedRefDes].sort().map((r) => `removed ${r}`),
    ...jumpers.map((j) => `jumper ${j.label}`),
    ...lifted.map((l) => `lifted ${graph.pinById.get(l.pinId)?.key ?? l.pinId}`),
  ].sort();

  const legs: ItineraryLegResult[] = evaluatedPairs.map(
    ([fromIdx, toIdx], index) => {
      const from = stops[fromIdx];
      const to = stops[toIdx];
      const expected = to.stop.expectedFromPrev;
      const fromLabel = from.resolved?.label ?? from.stop.label ?? from.stop.spec;
      const toLabel = to.resolved?.label ?? to.stop.label ?? to.stop.spec;
      const base: Omit<ItineraryLegResult, 'status' | 'change'> = {
        index,
        id: `itinerary:leg:${index}:${from.stop.id}->${to.stop.id}`,
        fromStopIndex: fromIdx,
        toStopIndex: toIdx,
        fromLabel,
        toLabel,
        fromSpec: from.stop.spec,
        toSpec: to.stop.spec,
        expected,
        baselineFound: false,
        effectiveFound: false,
        baselineChain: [],
        effectiveChain: [],
        baselineHops: 0,
        effectiveHops: 0,
        baselineLengthMm: null,
        effectiveLengthMm: null,
        lengthDeltaMm: null,
        usesJumper: [],
        usesLifted: [],
        causes: [],
        causesEstimated: false,
        estimated: false,
        warnings: [],
        truncated: false,
        selfLoop: Boolean(from.resolved && to.resolved
          && from.resolved.kind === to.resolved.kind
          && from.resolved.id === to.resolved.id),
        cycle: to.revisitOf !== null,
        check: { ...to.stop.check },
        baselinePath: null,
        effectivePath: null,
      };
      if (!from.resolved || !to.resolved) {
        return {
          ...base,
          status: 'unknown' as const,
          change: 'unknown' as const,
          warnings: [from.diagnostic, to.diagnostic]
            .filter((w): w is string => Boolean(w)),
        };
      }
      const baseline = findPath(graph, from.stop.spec, to.stop.spec, {
        avoidPowerGround: input.avoidPowerGround ?? false,
      });
      const effective = findPath(graph, from.stop.spec, to.stop.spec, {
        avoidPowerGround: input.avoidPowerGround ?? false,
        removedComponentIds: removed,
        virtualJumpers: jumpers,
        liftedPins: lifted,
      });
      const baseTokens = normalizeChainTokens(graph, baseline);
      const effTokens = normalizeChainTokens(graph, effective);
      const change: ItineraryLegChange = baseline.found && !effective.found
        ? 'severed'
        : !baseline.found && effective.found
          ? 'bridged'
          : baseline.found && effective.found
            ? (baseTokens.join('\u0000') !== effTokens.join('\u0000')
              ? 'rerouted' : 'unchanged-connected')
            : 'unchanged-severed';
      const warnings: string[] = [];
      const capacitorHop = effective.found
        && effective.capacitorComponents.length > 0;
      if (capacitorHop) {
        warnings.push(
          `What-if path crosses capacitor `
          + `${effective.capacitorComponents.join(', ')} — not a DC `
          + 'connection, so continuity is unknown.',
        );
      }
      if ((effective.multiPinIcComponents ?? []).length > 0) {
        warnings.push(
          `Dual-rail IC hop through `
          + `${(effective.multiPinIcComponents ?? []).join(', ')} `
          + '— internal connection estimated.',
        );
      }
      if (effective.shortcutNets.length > 0) {
        warnings.push(
          `Uses power/ground shortcut net(s): `
          + `${effective.shortcutNets.join(', ')}.`,
        );
      }
      const usesJumper = effective.virtualJumperLabels ?? [];
      const usesLifted = (effective.liftedLeadPinIds ?? [])
        .map((id) => graph.pinById.get(id)?.key ?? id);
      if (usesJumper.length > 0) {
        warnings.push(
          `Uses white-wire jumper(s) ${usesJumper.join(', ')} `
          + '— estimated, not as-built copper.',
        );
      }
      if (usesLifted.length > 0) {
        warnings.push(
          `Traverses lifted lead(s) ${usesLifted.join(', ')} `
          + '— modeled sever, estimated.',
        );
      }
      if (base.selfLoop) {
        warnings.push('Self-loop leg: both stops are the same node.');
      }
      const legTruncated = baseTokens.length > ITINERARY_MAX_CHAIN_TOKENS
        || effTokens.length > ITINERARY_MAX_CHAIN_TOKENS;
      if (legTruncated) truncated = true;

      // Causes (estimated when >1 mod could explain the change).
      const causes = new Set<string>();
      if (change !== 'unchanged-connected'
        && change !== 'unchanged-severed') {
        const chainComps = new Set<string>();
        for (const path of [baseline, effective]) {
          for (const step of path.steps) {
            if (step.kind === 'component') chainComps.add(step.label);
          }
        }
        for (const refDes of removedRefDes) {
          if (chainComps.has(refDes)
            || fromLabel === refDes || toLabel === refDes
            || fromLabel.startsWith(`${refDes}.`)
            || toLabel.startsWith(`${refDes}.`)) {
            causes.add(`removed ${refDes}`);
          }
        }
        for (const label of usesJumper) causes.add(`jumper ${label}`);
        for (const key of usesLifted) causes.add(`lifted ${key}`);
        for (const l of lifted) {
          const key = graph.pinById.get(l.pinId)?.key;
          if (key && (fromLabel === key || toLabel === key
            || fromLabel === graph.pinById.get(l.pinId)?.refDes
            || toLabel === graph.pinById.get(l.pinId)?.refDes)) {
            causes.add(`lifted ${key}`);
          }
        }
        if (causes.size === 0) {
          for (const c of allModCauses) causes.add(c);
        }
      }
      const causeList = [...causes].sort();
      const status: ItineraryLegStatus = capacitorHop
        ? 'unknown'
        : expected === 'connected'
          ? (effective.found ? 'pass' : 'fail')
          : (effective.found ? 'fail' : 'pass');
      return {
        ...base,
        status,
        change,
        baselineFound: baseline.found,
        effectiveFound: effective.found,
        baselineChain: baseTokens.slice(0, ITINERARY_MAX_CHAIN_TOKENS),
        effectiveChain: effTokens.slice(0, ITINERARY_MAX_CHAIN_TOKENS),
        baselineHops: baseline.hops,
        effectiveHops: effective.hops,
        baselineLengthMm: baseline.found
          ? baseline.physical.copperLengthMm : null,
        effectiveLengthMm: effective.found
          ? effective.physical.copperLengthMm : null,
        lengthDeltaMm: baseline.found && effective.found
          ? effective.physical.copperLengthMm
            - baseline.physical.copperLengthMm : null,
        usesJumper,
        usesLifted,
        causes: causeList,
        causesEstimated: causeList.length > 1,
        estimated: usesJumper.length > 0 || usesLifted.length > 0
          || capacitorHop
          || (effective.multiPinIcComponents ?? []).length > 0,
        warnings,
        truncated: legTruncated,
        baselinePath: baseline.found ? baseline : null,
        effectivePath: effective.found ? effective : null,
      };
    },
  );

  // ---- coverage ----------------------------------------------------
  const mods = input.reworkMods ?? [];
  const activeMods = mods.filter((m) => m.visible);
  const hiddenModCount = mods.length - activeMods.length;
  const cappedMods = activeMods.slice(0, ITINERARY_MAX_COVERAGE_MODS);
  if (cappedMods.length < activeMods.length) {
    truncated = true;
    pushDiag({
      kind: 'cap',
      message: `Coverage truncated at ${ITINERARY_MAX_COVERAGE_MODS} `
        + `active mods (${activeMods.length} supplied).`,
    });
  }
  const diagByMod = new Map(
    (input.diagnostics ?? []).map((d) => [d.modId, d]),
  );
  for (const d of input.diagnostics ?? []) {
    if (d.status !== 'skipped') continue;
    pushDiag({
      kind: /conflicting/i.test(d.message) ? 'conflict' : 'skipped',
      message: d.message,
      modId: d.modId,
    });
  }
  const jumperByMod = new Map(jumpers.map((j) => [j.id, j]));
  const specMatchesStop = (spec: string, stop: ItineraryStop): boolean =>
    spec.trim().toLowerCase() === stop.spec.trim().toLowerCase()
    || spec.trim().toLowerCase()
      === (stop.label ?? '').trim().toLowerCase();

  const coverage: ItineraryCoverageEntry[] = cappedMods.map((mod) => {
    const warnings: string[] = [];
    let partial = false;
    if (mod.cutTraceRequired) {
      partial = true;
      warnings.push(
        'Trace cut required but NOT modeled — existing copper is '
        + 'not severed in the what-if model.',
      );
      pushDiag({
        kind: 'cut-trace',
        message: `${mod.label}: trace cut required but not severed `
          + 'in the what-if model.',
        modId: mod.id,
      });
    }
    if (mod.kind === 'wire-and-deadbug') {
      partial = true;
      warnings.push('Wire leg modeled; deadbug component not modeled.');
    }
    const endpointStops = itineraryStopsFromMod(mod);
    const stopIndices = stops
      .filter((s) => endpointStops.some(
        (e) => specMatchesStop(e.spec, s.stop),
      ))
      .map((s) => s.index);
    const legIndices = new Set<number>();
    const jumper = jumperByMod.get(mod.id);
    const removeRefDes = mod.kind === 'remove-component'
      ? removeComponentModRefDes(mod) : null;
    for (const leg of legs) {
      const legStopSpecs = [
        stops[leg.fromStopIndex]?.stop.spec ?? '',
        stops[leg.toStopIndex]?.stop.spec ?? '',
      ];
      const endpointPair = endpointStops.length >= 2
        && endpointStops.every((e) => legStopSpecs.some(
          (spec) => spec.trim().toLowerCase()
            === e.spec.trim().toLowerCase(),
        ));
      if (jumper && (leg.usesJumper.includes(jumper.label)
        || leg.effectiveChain.includes(`jumper:${jumper.label}`))) {
        legIndices.add(leg.index);
      } else if (endpointPair
        && (mod.kind === 'white-wire'
          || mod.kind === 'wire-and-deadbug')) {
        legIndices.add(leg.index);
      }
      if (removeRefDes && (leg.causes.includes(`removed ${removeRefDes}`)
        || leg.baselineChain.includes(`comp:${removeRefDes}`)
        || leg.effectiveChain.includes(`comp:${removeRefDes}`)
        || leg.fromLabel === removeRefDes || leg.toLabel === removeRefDes
        || leg.fromLabel.startsWith(`${removeRefDes}.`)
        || leg.toLabel.startsWith(`${removeRefDes}.`))) {
        legIndices.add(leg.index);
      }
      const liftedForMod = lifted.filter((l) => l.modIds.includes(mod.id));
      if (liftedForMod.some((l) => {
        const key = graph.pinById.get(l.pinId)?.key;
        return key && (leg.usesLifted.includes(key)
          || leg.fromLabel === key || leg.toLabel === key);
      })) {
        legIndices.add(leg.index);
      }
    }

    let reason: string | null = null;
    const diag = diagByMod.get(mod.id);
    if (diag?.status === 'skipped') {
      reason = diag.message;
    } else if (mod.kind === 'deadbug') {
      reason = 'Deadbug component is not modeled in connectivity '
        + '— verify by inspection, not by itinerary leg.';
    } else if ((mod.kind === 'white-wire'
      || mod.kind === 'wire-and-deadbug') && !jumper) {
      reason = input.jumperSyncOn
        ? 'White-wire endpoints do not resolve to exact pins.'
        : 'Jumper sync is off — white-wire mod is not modeled.';
      if (!input.jumperSyncOn) {
        pushDiag({
          kind: 'sync-off',
          message: `${mod.label}: jumper sync off, mod not modeled.`,
          modId: mod.id,
        });
      }
    } else if (mod.kind === 'remove-component') {
      if (!removeRefDes
        || !graph.components.some((c) => c.refDes === removeRefDes)) {
        reason = 'Remove-component target does not resolve on this board.';
      } else if (!removedRefDes.has(removeRefDes)) {
        reason = input.dnpSyncOn
          ? 'Component is not in the effective removed set.'
          : 'DNP sync is off and the part is not manually removed.';
        if (!input.dnpSyncOn) {
          pushDiag({
            kind: 'sync-off',
            message: `${mod.label}: DNP sync off, removal not modeled.`,
            modId: mod.id,
          });
        }
      }
    }
    if (!reason && legIndices.size === 0) {
      reason = stopIndices.length > 0
        ? 'Stop present, but no itinerary leg verifies this mod.'
        : 'No itinerary leg or stop covers this mod.';
    }
    return {
      modId: mod.id,
      label: mod.label,
      kind: mod.kind,
      status: reason ? 'unverified' as const : 'mapped' as const,
      legIndices: [...legIndices].sort((a, b) => a - b),
      stopIndices,
      reason,
      partial,
      warnings,
    };
  });

  const counts: Record<ItineraryLegStatus, number> = {
    pass: legs.filter((l) => l.status === 'pass').length,
    fail: legs.filter((l) => l.status === 'fail').length,
    unknown: legs.filter((l) => l.status === 'unknown').length,
  };
  const changeKinds: ItineraryLegChange[] = [
    'severed', 'bridged', 'rerouted',
    'unchanged-connected', 'unchanged-severed', 'unknown',
  ];
  const changeCounts = Object.fromEntries(changeKinds.map((c) => [
    c, legs.filter((l) => l.change === c).length,
  ])) as Record<ItineraryLegChange, number>;
  const coverageCounts = {
    mapped: coverage.filter((c) => c.status === 'mapped').length,
    unverified: coverage.filter((c) => c.status === 'unverified').length,
  };
  const verdictReasons: string[] = [];
  if (legs.length === 0) verdictReasons.push('No legs to verify.');
  if (counts.fail > 0) {
    verdictReasons.push(`${counts.fail} leg(s) failed expectation.`);
  }
  if (counts.unknown > 0) {
    verdictReasons.push(`${counts.unknown} leg(s) unknown.`);
  }
  if (coverageCounts.unverified > 0) {
    verdictReasons.push(
      `${coverageCounts.unverified} active mod(s) unverified.`,
    );
  }
  if (truncated) verdictReasons.push('Evaluation truncated at caps.');
  const verdict: ItineraryLegStatus = counts.fail > 0
    ? 'fail'
    : legs.length > 0 && counts.unknown === 0
      && coverageCounts.unverified === 0 && !truncated
      ? 'pass' : 'unknown';

  return {
    stops,
    legs,
    coverage,
    diagnostics: diagnostics.slice(0, ITINERARY_MAX_DIAGNOSTICS),
    counts,
    changeCounts,
    coverageCounts,
    hiddenModCount,
    truncated,
    verdict,
    verdictReasons,
  };
}

/* ------------------------------------------------------- builders */

function stopForSpec(
  graph: ConnectivityGraph, spec: string, id: string,
  opts: {
    breakBefore?: boolean;
    expectedFromPrev?: ItineraryExpectation;
    label?: string;
  } = {},
): ItineraryStop {
  const ep = resolveEndpoint(graph, spec);
  const kind: ItineraryStopKind = ep && ep.kind !== 'lead'
    ? ep.kind
    : spec.includes('.') ? 'pin' : 'component';
  return createItineraryStop({
    id, kind, spec: ep?.label ?? spec,
    label: opts.label, breakBefore: opts.breakBefore,
    expectedFromPrev: opts.expectedFromPrev,
  });
}

export function itineraryStopsFromRoute(
  graph: ConnectivityGraph, fromSpec: string, toSpec: string,
): ItineraryStop[] {
  if (!fromSpec.trim() || !toSpec.trim()) return [];
  return [
    stopForSpec(graph, fromSpec.trim(), 'stop-route-a', { breakBefore: true }),
    stopForSpec(graph, toSpec.trim(), 'stop-route-b'),
  ];
}

/** One segment per Changes row; severed rows expect severed. */
export function itineraryStopsFromDiffRows(
  graph: ConnectivityGraph, rows: readonly WhatIfDiffRow[],
): ItineraryStop[] {
  const out: ItineraryStop[] = [];
  for (const row of rows.slice(0, ITINERARY_MAX_LEGS)) {
    const expected: ItineraryExpectation =
      row.status === 'severed' || row.status === 'rail-lost'
        ? 'severed' : 'connected';
    out.push(stopForSpec(graph, row.fromSpec, `stop-diff-${out.length}`, {
      breakBefore: true, label: row.fromLabel,
    }));
    out.push(stopForSpec(graph, row.toSpec, `stop-diff-${out.length}`, {
      expectedFromPrev: expected, label: row.toLabel,
    }));
    if (out.length >= ITINERARY_MAX_STOPS) break;
  }
  return out.slice(0, ITINERARY_MAX_STOPS);
}

/**
 * Endpoint segment per active mod. Resolved jumpers use exact pin
 * keys (lead side stops on the component, which is what the lead
 * bonds to); remove-component mods become a severed leg across the
 * part (pin-to-pin for 2-pin parts, component-to-pin otherwise).
 */
export function itineraryStopsFromActiveMods(
  graph: ConnectivityGraph,
  mods: readonly ReworkMod[],
  jumpers: readonly VirtualJumper[] = [],
): ItineraryStop[] {
  const out: ItineraryStop[] = [];
  const jumperByMod = new Map(jumpers.map((j) => [j.id, j]));
  for (const mod of mods.filter((m) => m.visible)) {
    if (out.length >= ITINERARY_MAX_STOPS) break;
    const jumper = jumperByMod.get(mod.id);
    if (jumper) {
      const endStop = (
        pinId: string, side: 'pad' | 'lead' | undefined,
        breakBefore: boolean,
      ): ItineraryStop | null => {
        const pin = graph.pinById.get(pinId);
        if (!pin) return null;
        if (side === 'lead') {
          return createItineraryStop({
            id: `stop-mod-${mod.id}-${breakBefore ? 'a' : 'b'}`,
            kind: 'component', spec: pin.refDes,
            label: `${pin.key} (lead)`, breakBefore,
          });
        }
        return createItineraryStop({
          id: `stop-mod-${mod.id}-${breakBefore ? 'a' : 'b'}`,
          kind: 'pin', spec: pin.key, breakBefore,
        });
      };
      const a = endStop(jumper.fromPinId, jumper.fromSide, true);
      const b = endStop(jumper.toPinId, jumper.toSide, false);
      if (a) out.push(a);
      if (b) out.push(b);
      continue;
    }
    if (mod.kind === 'remove-component') {
      const refDes = removeComponentModRefDes(mod);
      const comp = refDes
        ? graph.components.find((c) => c.refDes === refDes) : undefined;
      if (comp && comp.pinIds.length >= 2) {
        const pins = comp.pinIds
          .map((id) => graph.pinById.get(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .sort((a, b) => a.key.localeCompare(b.key));
        if (comp.pinIds.length === 2 && pins.length === 2) {
          out.push(createItineraryStop({
            id: `stop-mod-${mod.id}-a`, kind: 'pin',
            spec: pins[0].key, breakBefore: true,
          }));
          out.push(createItineraryStop({
            id: `stop-mod-${mod.id}-b`, kind: 'pin',
            spec: pins[1].key, expectedFromPrev: 'severed',
          }));
          continue;
        }
        out.push(createItineraryStop({
          id: `stop-mod-${mod.id}-a`, kind: 'component',
          spec: comp.refDes, breakBefore: true,
        }));
        out.push(createItineraryStop({
          id: `stop-mod-${mod.id}-b`, kind: 'pin',
          spec: pins[0].key, expectedFromPrev: 'severed',
        }));
        continue;
      }
    }
    out.push(...itineraryStopsFromMod(mod));
  }
  return out.slice(0, ITINERARY_MAX_STOPS);
}

/** Bounded stop search over pins / components / nets. */
export function searchItineraryStops(
  graph: ConnectivityGraph, query: string,
  cap = ITINERARY_MAX_SEARCH_RESULTS,
): ItineraryStop[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: ItineraryStop[] = [];
  const push = (kind: ItineraryStopKind, spec: string) => {
    if (out.length < cap
      && !out.some((s) => s.kind === kind && s.spec === spec)) {
      out.push(createItineraryStop({
        id: `stop-search-${out.length}`, kind, spec,
      }));
    }
  };
  for (const pin of graph.pins) {
    if (pin.key.toLowerCase().includes(q)) push('pin', pin.key);
    if (out.length >= cap) return out;
  }
  for (const comp of graph.components) {
    if (comp.refDes.toLowerCase().includes(q)) {
      push('component', comp.refDes);
    }
    if (out.length >= cap) return out;
  }
  for (const net of graph.nets) {
    if (net.name.toLowerCase().includes(q)) push('net', net.name);
    if (out.length >= cap) return out;
  }
  return out;
}

/** Endpoint to focus for a leg row (from stop, else to stop). */
export function itineraryLegFocusEndpoint(
  graph: ConnectivityGraph, leg: Pick<ItineraryLegResult, 'fromSpec' | 'toSpec'>,
) {
  return resolveEndpoint(graph, leg.fromSpec)
    ?? resolveEndpoint(graph, leg.toSpec);
}
