/**
 * What-If From-To Change Diff (pure, delta-only).
 *
 * Compares the as-built baseline (no removals, no jumpers, no
 * lifted leads) against the effective what-if state (effective
 * removals + white-wire jumpers + lifted leads) over a bounded,
 * deterministic set of from-to pairs seeded by the mods themselves
 * — never an all-pairs board scan:
 *
 *  Tier 1: the active route pair, when one is queried.
 *  Tier 2: jumper endpoints; lifted pin pad<->component and
 *          component<->remote; removed 2-pin part pinA<->pinB.
 *  Tier 3: affected pin/component -> rail root, sorted by
 *          refDes/pin/net.
 *
 * Caps: DIFF_MAX_SEEDS seed endpoints, DIFF_MAX_PAIRS evaluated
 * pairs, DIFF_MAX_HOPS hops per chain (longer chains truncate and
 * flag). Chains normalize to net/comp/lead/jumper tokens with
 * consecutive duplicates collapsed; length/cost/estimated jitter
 * never makes a row "rerouted" — only a token difference does.
 * Unchanged pairs are omitted and counted. Power-tree delta rows
 * (rail-lost / rail-gained / reparented) come from baseline vs
 * effective trees rooted at the same rail.
 *
 * Attribution (`causes`) is estimated whenever more than one mod
 * could explain a row; the ledger lists every mod input including
 * skipped/conflicting diagnostics and trace cuts, which are NOT
 * modeled (copper is not severed).
 */
import type { ConnectivityGraph } from './connectivity';
import {
  buildAllPowerTrees, buildPowerTreeFromRail,
} from './connectivity';
import {
  findPath, type PathResult,
} from './connectivityPaths';
import {
  findPrimaryPowerInputRail, type PowerTreeResult,
} from './powerTree';
import type {
  JumperDiagnostic, LiftedLeadPin, VirtualJumper,
} from '../rework/reworkJumperSync';

export const DIFF_MAX_SEEDS = 64;
export const DIFF_MAX_PAIRS = 120;
export const DIFF_MAX_HOPS = 24;

export type WhatIfDiffStatus =
  | 'severed' | 'bridged' | 'rerouted'
  | 'rail-lost' | 'rail-gained' | 'reparented';

export const DIFF_STATUS_ORDER: readonly WhatIfDiffStatus[] = [
  'severed', 'bridged', 'rerouted',
  'rail-lost', 'rail-gained', 'reparented',
];

export interface WhatIfDiffRow {
  id: string;
  kind: 'path' | 'rail';
  tier: 1 | 2 | 3;
  fromLabel: string;
  toLabel: string;
  fromSpec: string;
  toSpec: string;
  status: WhatIfDiffStatus;
  baselineChain: string[];
  effectiveChain: string[];
  baselineLengthMm: number | null;
  effectiveLengthMm: number | null;
  lengthDeltaMm: number | null;
  baselineHops: number;
  effectiveHops: number;
  usesJumper: string[];
  usesLifted: string[];
  /** Mod labels/refDes that plausibly caused the change. */
  causes: string[];
  /** True when >1 mod could explain it (attribution estimated). */
  causesEstimated: boolean;
  estimatedNote: string | null;
  truncated: boolean;
  /** Endpoint ids for focus/highlight + overlay (path rows). */
  baselinePath: PathResult | null;
  effectivePath: PathResult | null;
}

export interface WhatIfDiffLedger {
  manualRemoved: string[];
  reworkRemoved: string[];
  jumpers: Array<{
    label: string;
    fromLabel: string;
    toLabel: string;
    fromSide: 'pad' | 'lead';
    toSide: 'pad' | 'lead';
    parallelCount: number;
    cutTraceRequired: boolean;
  }>;
  lifted: Array<{
    pinKey: string;
    mode: LiftedLeadPin['mode'];
    labels: string[];
  }>;
  skipped: string[];
  conflicting: string[];
  cutTraceRequired: string[];
  cutTraceNote: string;
}

export interface WhatIfChangeDiff {
  rows: WhatIfDiffRow[];
  unchangedCount: number;
  evaluatedPairs: number;
  seedCount: number;
  truncated: boolean;
  railRootLabel: string | null;
  ledger: WhatIfDiffLedger;
  counts: Record<WhatIfDiffStatus, number>;
}

export interface WhatIfDiffInput {
  graph: ConnectivityGraph;
  /** Effective removed component ids (manual + rework DNP union). */
  removedComponentIds?: ReadonlySet<string>;
  manualRemovedIds?: ReadonlySet<string>;
  reworkRemovedIds?: ReadonlySet<string>;
  virtualJumpers?: readonly VirtualJumper[];
  liftedPins?: readonly LiftedLeadPin[];
  diagnostics?: readonly JumperDiagnostic[];
  activeRoute?: { fromSpec: string; toSpec: string } | null;
  /** Power-tree root spec; defaults to primary input rail. */
  powerTreeRoot?: string | null;
  /** Diff every supply domain (All Supply Domains overview)
   *  instead of only the primary/root rail. */
  powerTreeAllDomains?: boolean;
  avoidPowerGround?: boolean;
  treeDepth?: number;
  voltageRailsOnly?: boolean;
  caps?: { maxSeeds?: number; maxPairs?: number; maxHops?: number };
}

const CUT_TRACE_NOTE = 'Trace cuts required by mods are NOT modeled '
  + '— existing copper is not severed in the what-if model. '
  + 'Lifted leads ARE modeled severed.';

/** Normalize a path to net/comp/lead/jumper tokens, collapsing
 *  consecutive duplicates. Pin steps carry no token (the net/comp
 *  they join does); a jumper hop inserts its label token. */
export function normalizeChainTokens(
  graph: ConnectivityGraph, path: PathResult | null,
): string[] {
  if (!path?.found) return [];
  const tokens: string[] = [];
  const push = (t: string) => {
    if (tokens[tokens.length - 1] !== t) tokens.push(t);
  };
  for (const step of path.steps) {
    if (step.via === 'virtual-jumper' && step.jumperLabel) {
      push(`jumper:${step.jumperLabel}`);
    }
    if (step.kind === 'net') push(`net:${step.label}`);
    else if (step.kind === 'component') push(`comp:${step.label}`);
    else if (step.kind === 'lead') {
      push(`lead:${graph.pinById.get(step.id)?.key ?? step.id}`);
    }
  }
  return tokens;
}

interface PairSeed {
  tier: 1 | 2 | 3;
  fromSpec: string;
  toSpec: string;
  fromLabel: string;
  toLabel: string;
  sortKey: string;
}

export function buildWhatIfChangeDiff(
  input: WhatIfDiffInput,
): WhatIfChangeDiff {
  const { graph } = input;
  const maxSeeds = input.caps?.maxSeeds ?? DIFF_MAX_SEEDS;
  const maxPairs = input.caps?.maxPairs ?? DIFF_MAX_PAIRS;
  const maxHops = input.caps?.maxHops ?? DIFF_MAX_HOPS;
  const removed = input.removedComponentIds ?? new Set<string>();
  const jumpers = [...(input.virtualJumpers ?? [])]
    .filter((j) => graph.pinById.has(j.fromPinId)
      && graph.pinById.has(j.toPinId));
  const lifted = [...(input.liftedPins ?? [])]
    .filter((l) => graph.pinById.has(l.pinId));
  const liftedByPin = new Map(lifted.map((l) => [l.pinId, l]));

  const pinKey = (pinId: string): string =>
    graph.pinById.get(pinId)?.key ?? pinId;
  const compOfPin = (pinId: string) => {
    const pin = graph.pinById.get(pinId);
    return pin ? graph.componentById.get(pin.componentId) : undefined;
  };
  const refDesOf = (compId: string): string =>
    graph.componentById.get(compId)?.refDes ?? compId;
  const removedCompIds = [...removed]
    .map((spec) => graph.componentById.get(spec)?.id
      ?? graph.components.find((c) => c.refDes === spec)?.id)
    .filter((id): id is string => Boolean(id));
  const removedSet = new Set(removedCompIds);

  const railRoot = input.powerTreeRoot?.trim()
    || findPrimaryPowerInputRail(graph)?.name || null;

  // ---- seeds ----------------------------------------------------
  const seeds = new Set<string>();
  const seed = (spec: string) => { seeds.add(spec); };
  const pairs: PairSeed[] = [];
  const pairKeys = new Set<string>();
  let truncated = false;
  const addPair = (
    tier: 1 | 2 | 3, fromSpec: string, toSpec: string,
    fromLabel = fromSpec, toLabel = toSpec,
  ) => {
    if (!fromSpec || !toSpec || fromSpec === toSpec) return;
    const key = [fromSpec, toSpec].sort().join('\u0000');
    if (pairKeys.has(key)) return;
    // Count only NEW seeds before mutating: pairs whose endpoints
    // are already seeded stay admissible at the cap, and rejected
    // pairs never inflate the seed set.
    const newSeeds = (seeds.has(fromSpec) ? 0 : 1)
      + (fromSpec !== toSpec && !seeds.has(toSpec) ? 1 : 0);
    if (tier > 1 && seeds.size + newSeeds > maxSeeds) {
      truncated = true; return;
    }
    seed(fromSpec); seed(toSpec);
    pairKeys.add(key);
    pairs.push({
      tier, fromSpec, toSpec, fromLabel, toLabel,
      sortKey: `${fromLabel}\u0000${toLabel}`,
    });
  };

  if (input.activeRoute?.fromSpec.trim()
    && input.activeRoute?.toSpec.trim()) {
    addPair(1, input.activeRoute.fromSpec.trim(),
      input.activeRoute.toSpec.trim());
  }

  const endSpec = (pinId: string, side?: 'pad' | 'lead'): string =>
    side === 'lead' ? (compOfPin(pinId)?.refDes ?? pinKey(pinId))
      : pinKey(pinId);
  const endLabel = (pinId: string, side?: 'pad' | 'lead'): string =>
    side === 'lead' ? `${pinKey(pinId)} (lead)` : pinKey(pinId);

  const tier2: PairSeed[] = [];
  const collect = (
    fromSpec: string, toSpec: string, fromLabel: string, toLabel: string,
  ) => tier2.push({
    tier: 2, fromSpec, toSpec, fromLabel, toLabel,
    sortKey: `${fromLabel}\u0000${toLabel}`,
  });
  for (const j of [...jumpers].sort((a, b) => a.label.localeCompare(b.label))) {
    collect(endSpec(j.fromPinId, j.fromSide), endSpec(j.toPinId, j.toSide),
      endLabel(j.fromPinId, j.fromSide), endLabel(j.toPinId, j.toSide));
  }
  for (const l of [...lifted].sort((a, b) =>
    pinKey(a.pinId).localeCompare(pinKey(b.pinId)))) {
    const comp = compOfPin(l.pinId);
    if (!comp) continue;
    collect(pinKey(l.pinId), comp.refDes, pinKey(l.pinId), comp.refDes);
    // Component <-> remote: the far end of a jumper touching this
    // lead, else first other-component pin on the pad net, else rail.
    const touching = jumpers.find(
      (j) => j.fromPinId === l.pinId || j.toPinId === l.pinId,
    );
    let remote: string | null = null;
    let remoteLabel: string | null = null;
    if (touching) {
      const farId = touching.fromPinId === l.pinId
        ? touching.toPinId : touching.fromPinId;
      const farSide = touching.fromPinId === l.pinId
        ? touching.toSide : touching.fromSide;
      remote = endSpec(farId, farSide);
      remoteLabel = endLabel(farId, farSide);
    } else {
      const pin = graph.pinById.get(l.pinId);
      const net = pin?.netId ? graph.netById.get(pin.netId) : null;
      const others = (net?.pinIds ?? [])
        .map((pid) => graph.pinById.get(pid))
        .filter((p) => p && p.componentId !== comp.id)
        .sort((a, b) => (a!.key).localeCompare(b!.key));
      if (others[0]) { remote = others[0].key; remoteLabel = others[0].key; }
      else if (railRoot) { remote = railRoot; remoteLabel = railRoot; }
    }
    if (remote && remote !== comp.refDes) {
      collect(comp.refDes, remote, comp.refDes, remoteLabel ?? remote);
    }
  }
  for (const compId of [...removedSet].sort((a, b) =>
    refDesOf(a).localeCompare(refDesOf(b)))) {
    const comp = graph.componentById.get(compId);
    if (!comp || comp.pinIds.length !== 2) continue;
    const [a, b] = comp.pinIds.map(pinKey).sort();
    collect(a, b, a, b);
  }
  tier2.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  for (const p of tier2) addPair(2, p.fromSpec, p.toSpec, p.fromLabel, p.toLabel);

  if (railRoot) {
    const affected = new Map<string, string>(); // spec -> sortKey
    const affect = (spec: string, sortKey: string) => {
      if (spec && spec !== railRoot && !affected.has(spec)) {
        affected.set(spec, sortKey);
      }
    };
    for (const compId of removedSet) {
      const comp = graph.componentById.get(compId);
      if (!comp) continue;
      affect(comp.refDes, `${comp.refDes}\u0000`);
      for (const pid of comp.pinIds) {
        const pin = graph.pinById.get(pid);
        if (pin) {
          affect(pin.key,
            `${pin.refDes}\u0000${pin.number}\u0000${pin.netId ? graph.netById.get(pin.netId)?.name ?? '' : ''}`);
        }
      }
    }
    for (const j of jumpers) {
      for (const [pinId, side] of [
        [j.fromPinId, j.fromSide], [j.toPinId, j.toSide],
      ] as const) {
        const pin = graph.pinById.get(pinId);
        if (pin) affect(endSpec(pinId, side), `${pin.refDes}\u0000${pin.number}`);
      }
    }
    for (const l of lifted) {
      const pin = graph.pinById.get(l.pinId);
      if (pin) {
        affect(pin.key, `${pin.refDes}\u0000${pin.number}`);
        affect(pin.refDes, `${pin.refDes}\u0000`);
      }
    }
    const sorted = [...affected.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
    for (const [spec] of sorted) addPair(3, spec, railRoot, spec, railRoot);
  }

  const evaluated = pairs.slice(0, maxPairs);
  if (pairs.length > maxPairs) truncated = true;

  // ---- causes ---------------------------------------------------
  const removedRefDes = [...removedSet].map(refDesOf).sort();
  const allModCauses = [
    ...removedRefDes.map((r) => `removed ${r}`),
    ...jumpers.map((j) => `jumper ${j.label}`),
    ...lifted.map((l) => `lifted ${pinKey(l.pinId)}`),
  ];
  const causesFor = (
    baseline: PathResult | null, effective: PathResult | null,
    fromSpec: string, toSpec: string,
  ): string[] => {
    const causes = new Set<string>();
    const chainComps = new Set<string>();
    for (const path of [baseline, effective]) {
      for (const step of path?.steps ?? []) {
        if (step.kind === 'component') chainComps.add(step.label);
      }
    }
    for (const r of removedRefDes) {
      if (chainComps.has(r) || fromSpec === r || toSpec === r
        || fromSpec.startsWith(`${r}.`) || toSpec.startsWith(`${r}.`)) {
        causes.add(`removed ${r}`);
      }
    }
    for (const label of effective?.virtualJumperLabels ?? []) {
      causes.add(`jumper ${label}`);
    }
    const liftedKeys = new Set<string>();
    for (const path of [baseline, effective]) {
      for (const pid of path?.liftedLeadPinIds ?? []) {
        liftedKeys.add(pinKey(pid));
      }
    }
    for (const l of lifted) {
      const key = pinKey(l.pinId);
      const comp = compOfPin(l.pinId);
      if (liftedKeys.has(key) || fromSpec === key || toSpec === key
        || (comp && (fromSpec === comp.refDes || toSpec === comp.refDes)
          && (baseline?.found !== effective?.found
            || normalizeChainTokens(graph, baseline).join()
              !== normalizeChainTokens(graph, effective).join()))) {
        causes.add(`lifted ${key}`);
      }
    }
    // No specific mod implicated (e.g. knock-on reroute): attribute
    // to the whole mod set, which flags causesEstimated when >1.
    return causes.size > 0 ? [...causes].sort() : [...allModCauses].sort();
  };

  // ---- path rows ------------------------------------------------
  const rows: WhatIfDiffRow[] = [];
  let unchangedCount = 0;
  const effectiveOpts = {
    avoidPowerGround: input.avoidPowerGround ?? false,
    removedComponentIds: removed,
    virtualJumpers: jumpers,
    liftedPins: lifted,
  };
  for (const pair of evaluated) {
    const baseline = findPath(graph, pair.fromSpec, pair.toSpec, {
      avoidPowerGround: input.avoidPowerGround ?? false,
    });
    const effective = findPath(
      graph, pair.fromSpec, pair.toSpec, effectiveOpts,
    );
    const baseTokens = normalizeChainTokens(graph, baseline);
    const effTokens = normalizeChainTokens(graph, effective);
    let status: WhatIfDiffStatus | null = null;
    if (baseline.found && !effective.found) status = 'severed';
    else if (!baseline.found && effective.found) status = 'bridged';
    else if (baseline.found && effective.found
      && baseTokens.join('\u0000') !== effTokens.join('\u0000')) {
      status = 'rerouted';
    }
    if (!status) { unchangedCount += 1; continue; }
    const rowTruncated = baseline.hops > maxHops
      || effective.hops > maxHops;
    if (rowTruncated) truncated = true;
    const causes = causesFor(baseline, effective, pair.fromSpec, pair.toSpec);
    const usesJumper = effective.virtualJumperLabels ?? [];
    const usesLifted = (effective.liftedLeadPinIds ?? []).map(pinKey);
    const causesEstimated = causes.length > 1;
    rows.push({
      id: `diff:path:${pair.fromSpec}->${pair.toSpec}`,
      kind: 'path',
      tier: pair.tier,
      fromLabel: pair.fromLabel,
      toLabel: pair.toLabel,
      fromSpec: pair.fromSpec,
      toSpec: pair.toSpec,
      status,
      baselineChain: baseTokens.slice(0, maxHops),
      effectiveChain: effTokens.slice(0, maxHops),
      baselineLengthMm: baseline.found
        ? baseline.physical.copperLengthMm : null,
      effectiveLengthMm: effective.found
        ? effective.physical.copperLengthMm : null,
      lengthDeltaMm: baseline.found && effective.found
        ? effective.physical.copperLengthMm
          - baseline.physical.copperLengthMm : null,
      baselineHops: baseline.hops,
      effectiveHops: effective.hops,
      usesJumper,
      usesLifted,
      causes,
      causesEstimated,
      estimatedNote: causesEstimated
        ? 'Attribution estimated — multiple mods could explain this change.'
        : usesJumper.length || usesLifted.length
          ? 'Estimated — white-wire jumper / lifted-lead model, not as-built copper.'
          : null,
      truncated: rowTruncated,
      baselinePath: baseline.found ? baseline : null,
      effectivePath: effective.found ? effective : null,
    });
  }

  // ---- power-tree delta -----------------------------------------
  const allDomains = Boolean(input.powerTreeAllDomains);
  const treeRootLabel = allDomains ? 'All Supply Domains' : railRoot;
  if ((railRoot || allDomains) && (removedSet.size > 0
    || jumpers.length > 0 || lifted.length > 0)) {
    const treeOpts = {
      voltageRailsOnly: input.voltageRailsOnly ?? true,
    };
    const effOpts = {
      ...treeOpts,
      excludedComponentIds: removed,
      virtualJumpers: jumpers,
      liftedPins: lifted,
    };
    const baseTree = allDomains
      ? buildAllPowerTrees(graph, input.treeDepth ?? 4, treeOpts)
      : buildPowerTreeFromRail(
        graph, railRoot!, input.treeDepth ?? 4, treeOpts,
      );
    const effTree = allDomains
      ? buildAllPowerTrees(graph, input.treeDepth ?? 4, effOpts)
      : buildPowerTreeFromRail(
        graph, railRoot!, input.treeDepth ?? 4, effOpts,
      );
    if (baseTree.found && effTree.found) {
      const chainOf = (tree: PowerTreeResult, netId: string): string[] => {
        const byId = new Map(tree.nodes.map((n) => [n.netId, n]));
        const chain: string[] = [];
        let cur = byId.get(netId);
        const guard = new Set<string>();
        while (cur && !guard.has(cur.netId)) {
          guard.add(cur.netId);
          chain.unshift(`net:${cur.netName}`);
          cur = cur.parentNetId ? byId.get(cur.parentNetId) : undefined;
        }
        return chain;
      };
      const baseById = new Map(baseTree.nodes.map((n) => [n.netId, n]));
      const effById = new Map(effTree.nodes.map((n) => [n.netId, n]));
      const railCauses = (netName: string, effNode?: { viaJumperLabel?: string | null; estimated?: boolean }): string[] => {
        const causes = new Set<string>();
        for (const t of effTree.removedTerminators ?? []) {
          if (t.downstreamNetNames.includes(netName)) {
            causes.add(`removed ${t.refDes}`);
          }
        }
        for (const t of effTree.liftedTerminators ?? []) {
          if (t.downstreamNetNames.includes(netName)) {
            causes.add(`lifted ${t.pinKey}`);
          }
        }
        if (effNode?.viaJumperLabel) {
          causes.add(`jumper ${effNode.viaJumperLabel}`);
        }
        return causes.size > 0 ? [...causes].sort()
          : [...allModCauses].sort();
      };
      const railRow = (
        status: WhatIfDiffStatus, netId: string, netName: string,
      ): WhatIfDiffRow => {
        const b = baseById.get(netId);
        const e = effById.get(netId);
        const causes = railCauses(netName, e);
        const causesEstimated = causes.length > 1;
        return {
          id: `diff:rail:${treeRootLabel}->${netName}`,
          kind: 'rail',
          tier: 3,
          fromLabel: treeRootLabel!,
          toLabel: netName,
          fromSpec: treeRootLabel!,
          toSpec: netName,
          status,
          baselineChain: b ? chainOf(baseTree, netId) : [],
          effectiveChain: e ? chainOf(effTree, netId) : [],
          baselineLengthMm: b ? b.copperLengthMm : null,
          effectiveLengthMm: e ? e.copperLengthMm : null,
          lengthDeltaMm: b && e ? e.copperLengthMm - b.copperLengthMm : null,
          baselineHops: b?.depth ?? 0,
          effectiveHops: e?.depth ?? 0,
          usesJumper: e?.viaJumperLabel ? [e.viaJumperLabel] : [],
          usesLifted: (effTree.liftedTerminators ?? [])
            .filter((t) => t.downstreamNetNames.includes(netName))
            .map((t) => t.pinKey),
          causes,
          causesEstimated,
          estimatedNote: causesEstimated
            ? 'Attribution estimated — multiple mods could explain this change.'
            : e?.estimated
              ? 'Estimated — white-wire jumper / lifted-lead model, not as-built copper.'
              : null,
          truncated: false,
          baselinePath: null,
          effectivePath: null,
        };
      };
      for (const node of [...baseTree.nodes]
        .sort((a, b) => a.netName.localeCompare(b.netName))) {
        if (!effById.has(node.netId)) {
          rows.push(railRow('rail-lost', node.netId, node.netName));
        }
      }
      for (const node of [...effTree.nodes]
        .sort((a, b) => a.netName.localeCompare(b.netName))) {
        const base = baseById.get(node.netId);
        if (!base) {
          rows.push(railRow('rail-gained', node.netId, node.netName));
        } else if (base.parentNetId !== node.parentNetId
          || (base.viaComponentRef ?? '') !== (node.viaComponentRef ?? '')
          || (base.viaJumperLabel ?? '') !== (node.viaJumperLabel ?? '')) {
          rows.push(railRow('reparented', node.netId, node.netName));
        }
      }
    }
  }

  rows.sort((a, b) =>
    DIFF_STATUS_ORDER.indexOf(a.status) - DIFF_STATUS_ORDER.indexOf(b.status)
    || a.tier - b.tier
    || a.fromLabel.localeCompare(b.fromLabel)
    || a.toLabel.localeCompare(b.toLabel)
    || a.id.localeCompare(b.id));

  // ---- ledger ---------------------------------------------------
  const parallelKey = (j: VirtualJumper) => [
    [j.fromPinId, j.fromSide ?? 'pad'].join(':'),
    [j.toPinId, j.toSide ?? 'pad'].join(':'),
  ].sort().join('|');
  const parallelCounts = new Map<string, number>();
  for (const j of jumpers) {
    parallelCounts.set(parallelKey(j),
      (parallelCounts.get(parallelKey(j)) ?? 0) + 1);
  }
  const diagnostics = input.diagnostics ?? [];
  const skippedDiags = diagnostics.filter((d) => d.status === 'skipped');
  const ledger: WhatIfDiffLedger = {
    manualRemoved: [...(input.manualRemovedIds ?? [])]
      .map(refDesOf).sort(),
    reworkRemoved: [...(input.reworkRemovedIds ?? [])]
      .map(refDesOf).sort(),
    jumpers: [...jumpers]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((j) => ({
        label: j.label,
        fromLabel: endLabel(j.fromPinId, j.fromSide),
        toLabel: endLabel(j.toPinId, j.toSide),
        fromSide: j.fromSide ?? 'pad',
        toSide: j.toSide ?? 'pad',
        parallelCount: parallelCounts.get(parallelKey(j)) ?? 1,
        cutTraceRequired: Boolean(j.cutTraceRequired),
      })),
    lifted: [...lifted]
      .sort((a, b) => pinKey(a.pinId).localeCompare(pinKey(b.pinId)))
      .map((l) => ({
        pinKey: pinKey(l.pinId), mode: l.mode, labels: [...l.labels],
      })),
    skipped: skippedDiags.map((d) => d.message),
    conflicting: skippedDiags
      .filter((d) => /conflicting/i.test(d.message))
      .map((d) => d.message),
    cutTraceRequired: jumpers.filter((j) => j.cutTraceRequired)
      .map((j) => j.label).sort(),
    cutTraceNote: CUT_TRACE_NOTE,
  };
  void liftedByPin;

  const counts = Object.fromEntries(
    DIFF_STATUS_ORDER.map((s) => [s, rows.filter((r) => r.status === s).length]),
  ) as Record<WhatIfDiffStatus, number>;

  return {
    rows,
    unchangedCount,
    evaluatedPairs: evaluated.length,
    seedCount: seeds.size,
    truncated,
    railRootLabel: treeRootLabel,
    ledger,
    counts,
  };
}
