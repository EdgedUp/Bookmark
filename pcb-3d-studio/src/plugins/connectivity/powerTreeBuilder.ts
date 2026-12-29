/**
 * Power Distribution Tree builders extracted from connectivity.ts (Stage 4 / #9).
 * Re-exported from ./connectivity so all existing imports continue to work.
 */
import type { ConnComponent, ConnNet, ConnPin, ConnectivityGraph } from './connectivity';
import { resolveEndpoint } from './connectivityPaths';
import {
  classifyPowerComponentRole,
  isPowerPathComponent,
  isVoltageSupplyRailName,
  listVoltageSupplyRails,
  POWER_TREE_CHAIN_CAP,
  type PowerTreeEdge,
  type PowerTreeLiftedTerminator,
  type PowerTreeNode,
  type PowerTreeOptions,
  type PowerTreeRemovedTerminator,
  type PowerTreeResult,
  type PowerTreeViaComponent,
} from './powerTree';

/**
 * Expands a Power Distribution Tree starting from a root rail, component, or
 * pin across series power components up to `maxDepth` hops, recording every
 * downstream/upstream rail, decoupling capacitor count, and major load ICs (>20 pins).
 */
export function buildPowerTreeFromRail(
  graph: ConnectivityGraph,
  rootSpec: string,
  maxDepth = 4,
  options: PowerTreeOptions = {},
): PowerTreeResult {
  const voltageRailsOnly = Boolean(options.voltageRailsOnly);
  const excludedIds = new Set<string>();
  for (const spec of options.excludedComponentIds ?? []) {
    const comp = graph.componentById.get(spec)
      ?? graph.components.find((c) => c.refDes === spec);
    if (comp) excludedIds.add(comp.id);
  }
  // Stage 3B white-wire jumpers, validated against the graph:
  // endpoints that are not graph pins never traverse. Their presence
  // switches expansion to pin-island-aware mode (below); without
  // jumpers the traversal is exactly the as-built logical one.
  const jumpers = (options.virtualJumpers ?? []).filter((j) =>
    j.fromPinId !== j.toPinId
    && graph.pinById.has(j.fromPinId) && graph.pinById.has(j.toPinId));
  // Lifted leads, validated; lead-side jumper ends imply the sever
  // even if liftedPins was not passed (fail closed).
  const liftedByPin = new Map<string, { pinId: string; mode: 'pad-lead-lifted' | 'lifted-lead'; modIds: string[]; labels: string[] }>();
  for (const l of options.liftedPins ?? []) {
    if (graph.pinById.has(l.pinId)) liftedByPin.set(l.pinId, l);
  }
  for (const j of jumpers) {
    for (const [pinId, side] of [[j.fromPinId, j.fromSide], [j.toPinId, j.toSide]] as const) {
      if (side === 'lead' && !liftedByPin.has(pinId)) {
        liftedByPin.set(pinId, {
          pinId, mode: 'lifted-lead', modIds: [j.id], labels: [j.label],
        });
      }
    }
  }
  const islandAware = jumpers.length > 0;
  let islandUnknownSeen = false;
  let jumperHopSeen = false;

  /**
   * Copper island a pin sits on, when knowable. Single-island nets
   * are island 1; split nets match the pin against the exported
   * copperIslands representative pad features. Null physicalIslands,
   * a truncated island list, or a pin absent from the representative
   * sample is unknown — expansion then assumes the whole net and
   * marks the hop estimated with an island-unknown caveat.
   */
  const islandOfPin = (
    net: ConnNet, pin: ConnPin,
  ): { index: number | null; unknown: boolean } => {
    if (!islandAware) return { index: null, unknown: false };
    if (net.physicalIslands === 1) return { index: 1, unknown: false };
    if (net.physicalIslands !== null && net.physicalIslands > 1
      && net.copperIslands && net.copperIslands.length > 0) {
      for (const island of net.copperIslands) {
        if (island.features.some(
          (f) => f.refDes === pin.refDes && f.pin === pin.number,
        )) {
          return { index: island.index, unknown: false };
        }
      }
    }
    return { index: null, unknown: true };
  };

  const resolved = resolveEndpoint(graph, rootSpec);
  if (!resolved) {
    return {
      found: false,
      rootLabel: rootSpec,
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: `Could not resolve "${rootSpec}" to a net, component, or pin.`,
    };
  }
  let startNetId: string | null = null;
  let rootPin: ConnPin | null = null;
  if (resolved.kind === 'net') {
    startNetId = resolved.id;
  } else if (resolved.kind === 'pin') {
    rootPin = graph.pinById.get(resolved.id) ?? null;
    startNetId = rootPin?.netId ?? null;
  } else {
    const comp = graph.componentById.get(resolved.id);
    if (comp && excludedIds.has(comp.id)) {
      return {
        found: false,
        rootLabel: resolved.label,
        rootNetId: null,
        maxDepth,
        nodes: [],
        edges: [],
        removedTerminators: [],
        note: `${comp.refDes} is virtually removed (what-if) — restore it or root the tree at a rail/pad.`,
      };
    }
    if (comp) {
      for (const pid of comp.pinIds) {
        const nid = graph.pinById.get(pid)?.netId ?? null;
        const net = nid ? graph.netById.get(nid) : null;
        if (net && net.netClass !== 'ground' && net.netClass !== 'no-connect') {
          startNetId = net.id;
          break;
        }
      }
    }
  }
  const rootNet = startNetId ? graph.netById.get(startNetId) : null;
  if (!rootNet) {
    return {
      found: false,
      rootLabel: resolved.label,
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: `Endpoint "${resolved.label}" has no non-ground net to expand a power tree from.`,
    };
  }

  const visitedAll = new Set<string>();
  const removedTerminators: PowerTreeRemovedTerminator[] = [];
  const terminatorKeys = new Set<string>();
  const liftedTerminators: PowerTreeLiftedTerminator[] = [];
  const liftedTerminatorKeys = new Set<string>();
  /** (anchorNet, comp) already credited as lifted-fed load/decap. */
  const liftedFedKeys = new Set<string>();
  const shownNodes = new Map<string, PowerTreeNode>();
  const edges: PowerTreeEdge[] = [];
  const emittedEdgeKeys = new Set<string>();
  const queuedStateKeys = new Set<string>();
  interface BridgeEntry {
    /** Null for a white-wire jumper hop (jumperLabel set instead). */
    comp: ConnComponent | null;
    jumperLabel: string | null;
    fromPin: string | null;
    toPin: string | null;
    fromPinId: string | null;
    toPinId: string | null;
  }
  interface QueueItem {
    netId: string;
    anchorNetId: string;
    anchorDepth: number;
    /** Ordered series elements collapsed since the anchor rail. */
    bridgeChain: BridgeEntry[];
    /** Non-V intermediate net names collapsed since the anchor rail. */
    collapsedNets: string[];
    chainTruncated: boolean;
    /** Nets on this path (ancestors + collapsed intermediates) for cycle protection. */
    pathNetIds: ReadonlySet<string>;
    /** Copper island reached on netId; null = whole net (root /
     *  single-island / island-unknown expansion). Visited identity
     *  is (netId, islandIndex), so a split net reached on a second
     *  island expands again from that island's pins. */
    islandIndex: number | null;
    /** Reached via jumper / downstream of one / unknown island. */
    estimated: boolean;
    islandUnknown: boolean;
  }
  const queue: QueueItem[] = [];
  const chainKeyOf = (chain: readonly BridgeEntry[]): string =>
    chain.map((e) => (e.comp
      ? `${e.comp.id}:${e.fromPin ?? ''}>${e.toPin ?? ''}`
      : `jumper:${e.jumperLabel ?? ''}:${e.fromPinId ?? ''}>${e.toPinId ?? ''}`))
      .join('|');
  const enqueue = (item: QueueItem): void => {
    // A collapsed net reached via a different series chain is a distinct
    // parallel path and must expand separately; identical states dedupe.
    // Island identity is part of the state: the same net on another
    // copper island is a different energization.
    const key = `${item.anchorNetId}\u0000${item.netId}`
      + `\u0000${item.islandIndex ?? 'all'}\u0000${chainKeyOf(item.bridgeChain)}`;
    if (queuedStateKeys.has(key)) return;
    queuedStateKeys.add(key);
    queue.push(item);
  };

  const makeNode = (
    net: ConnNet,
    depth: number,
    parentNetId: string | null,
    viaComp: ConnComponent | null,
    flags: { estimated?: boolean; viaJumperLabel?: string | null; islandUnknown?: boolean } = {},
  ): PowerTreeNode => {
    const seenLoadIds = new Set<string>();
    const seenDecapIds = new Set<string>();
    const seenDecapTotalIds = new Set<string>();
    const loadComponents: PowerTreeNode['loadComponents'] = [];
    const removedLoadComponents: NonNullable<PowerTreeNode['removedLoadComponents']> = [];
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const comp = graph.componentById.get(pin.componentId);
      if (!comp) continue;
      // Lifted pin: severed from this pad rail — it neither decaps
      // nor loads the rail through this pin (another non-lifted pin
      // of the same part on the net still qualifies it; a lead-side
      // jumper feed credits it as estimated, once).
      if (liftedByPin.has(pid)) {
        if (/^C\d/i.test(comp.refDes)) seenDecapTotalIds.add(comp.id);
        continue;
      }
      if (/^C\d/i.test(comp.refDes)) {
        seenDecapTotalIds.add(comp.id);
        if (!excludedIds.has(comp.id)) seenDecapIds.add(comp.id);
      }
      if (!seenLoadIds.has(comp.id) && (comp.pinIds.length > 20 || /^J\d*/i.test(comp.refDes))) {
        seenLoadIds.add(comp.id);
        (excludedIds.has(comp.id) ? removedLoadComponents : loadComponents).push({
          id: comp.id,
          refDes: comp.refDes,
          partNumber: comp.partNumber,
          pinCount: comp.pinIds.length,
        });
      }
    }
    loadComponents.sort((a, b) => b.pinCount - a.pinCount || a.refDes.localeCompare(b.refDes));
    return {
      netId: net.id,
      netName: net.name,
      netClass: net.netClass,
      depth,
      parentNetId,
      viaComponentId: viaComp?.id ?? null,
      viaComponentRef: viaComp?.refDes ?? null,
      viaComponentPart: viaComp?.partNumber ?? null,
      viaComponentRole: viaComp ? classifyPowerComponentRole(viaComp) : null,
      pinCount: net.fanout,
      decapCount: seenDecapIds.size,
      decapTotal: seenDecapTotalIds.size,
      layers: [...net.layers],
      viaCount: net.viaCount,
      copperLengthMm: net.traceLengthMm,
      childrenNetIds: [],
      loadComponents: loadComponents.slice(0, 12),
      removedLoadComponents: removedLoadComponents.slice(0, 12),
      removedTerminators: [],
      ...(liftedByPin.size > 0
        ? { liftedTerminators: [], estimatedDecapCount: 0 } : {}),
      ...(flags.estimated ? { estimated: true } : {}),
      ...(flags.viaJumperLabel ? { viaJumperLabel: flags.viaJumperLabel } : {}),
      ...(flags.islandUnknown ? { islandUnknown: true } : {}),
    };
  };

  // Root island: a pin root energizes only that pin's island; a
  // net/component root is the operator asserting the rail, so the
  // whole net (all islands) expands.
  const rootIsland = rootPin
    ? islandOfPin(rootNet, rootPin)
    : { index: null, unknown: false };
  if (rootIsland.unknown) islandUnknownSeen = true;
  const rootNode = makeNode(rootNet, 0, null, null, {
    islandUnknown: rootIsland.unknown,
  });
  shownNodes.set(rootNet.id, rootNode);
  visitedAll.add(rootNet.id);
  enqueue({
    netId: rootNet.id,
    anchorNetId: rootNet.id,
    anchorDepth: 0,
    bridgeChain: [],
    collapsedNets: [],
    chainTruncated: false,
    pathNetIds: new Set([rootNet.id]),
    islandIndex: rootIsland.index,
    estimated: false,
    islandUnknown: rootIsland.unknown,
  });

  const MAX_VISITED = voltageRailsOnly ? 220 : 80;
  const MAX_SHOWN = 80;
  // Distinct collapsed chains re-expand shared intermediates (parallel paths),
  // so bound total processed states independently of distinct-net count.
  const MAX_STATES = 6000;
  let processedStates = 0;

  while (queue.length > 0 && visitedAll.size < MAX_VISITED && processedStates < MAX_STATES) {
    const item = queue.shift()!;
    processedStates += 1;
    const {
      netId, anchorNetId, anchorDepth, bridgeChain, collapsedNets,
      chainTruncated, pathNetIds,
    } = item;
    // Depth guard applies to rail hops only: a long collapsed series chain at
    // a deep anchor is bounded by POWER_TREE_CHAIN_CAP, not by maxDepth.
    if (anchorDepth >= maxDepth) continue;
    const net = graph.netById.get(netId);
    if (!net) continue;

    /**
     * May expansion leave this net through `pin`? In island-aware
     * mode a pin known to sit on a different copper island than the
     * one reached must not leak energization across the split;
     * unknown membership is allowed but flags the hop estimated.
     */
    const pinGate = (pin: ConnPin): { allowed: boolean; unknown: boolean } => {
      if (!islandAware || item.islandIndex === null) {
        return { allowed: true, unknown: item.islandUnknown };
      }
      const m = islandOfPin(net, pin);
      if (m.unknown) return { allowed: true, unknown: true };
      return { allowed: m.index === item.islandIndex, unknown: false };
    };

    /** Shared hop handling for component and jumper bridges. */
    const hop = (
      entryOrEntries: BridgeEntry | BridgeEntry[],
      nextNet: ConnNet,
      exitPin: ConnPin,
      hopUnknown: boolean,
    ): void => {
      const entries = Array.isArray(entryOrEntries)
        ? entryOrEntries : [entryOrEntries];
      const arrival = islandOfPin(nextNet, exitPin);
      const estimated = item.estimated
        || entries.some((e) => e.jumperLabel !== null)
        || hopUnknown || arrival.unknown;
      if (hopUnknown || arrival.unknown) islandUnknownSeen = true;
      if (entries.some((e) => e.jumperLabel !== null)) jumperHopSeen = true;
      const nextChain = [...bridgeChain, ...entries];
      const isVoltage = !voltageRailsOnly || isVoltageSupplyRailName(nextNet.name);
      if (isVoltage) {
        // Edge emission is separate from BFS expansion: a parallel path into
        // an already-shown rail still emits its own edge. Expansion is
        // keyed by (net, island): a rail already shown but reached on a
        // new island expands again from that island's pins.
        const edgeKey = `${anchorNetId}\u0000${nextNet.id}\u0000${chainKeyOf(nextChain)}`;
        if (emittedEdgeKeys.has(edgeKey)) return;
        const firstDiscovery = !shownNodes.has(nextNet.id);
        if (firstDiscovery && shownNodes.size >= MAX_SHOWN) return;
        emittedEdgeKeys.add(edgeKey);
        visitedAll.add(nextNet.id);
        const keptChain = nextChain.slice(0, POWER_TREE_CHAIN_CAP);
        const viaComponents: PowerTreeViaComponent[] = keptChain
          .filter((e) => e.comp !== null)
          .map((e) => ({
            componentId: e.comp!.id,
            refDes: e.comp!.refDes,
            partNumber: e.comp!.partNumber,
            role: classifyPowerComponentRole(e.comp!),
            fromPin: e.fromPin,
            toPin: e.toPin,
          }));
        const jumperEntries = keptChain.filter((e) => e.jumperLabel !== null);
        const jumperEntry = jumperEntries[0];
        const viaJumperLabel = jumperEntry?.jumperLabel ?? null;
        const pinKeyOf = (pinId: string | null): string | null =>
          (pinId ? graph.pinById.get(pinId)?.key ?? null : null);
        const viaJumpers = jumperEntries.map((e) => ({
          label: e.jumperLabel!,
          fromPinKey: pinKeyOf(e.fromPinId),
          toPinKey: pinKeyOf(e.toPinId),
        }));
        const first = viaComponents[0];
        edges.push({
          fromNetId: anchorNetId,
          toNetId: nextNet.id,
          componentId: first?.componentId ?? '',
          refDes: first?.refDes ?? viaJumperLabel ?? '',
          partNumber: first?.partNumber ?? '',
          role: first?.role ?? 'other',
          viaComponents,
          collapsedNetNames: collapsedNets.slice(0, POWER_TREE_CHAIN_CAP),
          chainTruncated: chainTruncated || nextChain.length > POWER_TREE_CHAIN_CAP,
          ...(viaJumperLabel ? {
            viaJumperLabel,
            viaJumperLabels: viaJumpers.map((j) => j.label),
            viaJumpers,
            viaJumperFromPinKey: viaJumpers[0]?.fromPinKey ?? null,
            viaJumperToPinKey: viaJumpers[0]?.toPinKey ?? null,
          } : {}),
          ...(estimated ? { estimated: true } : {}),
        });
        if (firstDiscovery) {
          const parentNode = shownNodes.get(anchorNetId);
          const childNode = makeNode(
            nextNet, anchorDepth + 1, anchorNetId,
            keptChain.find((e) => e.comp !== null)?.comp ?? null,
            {
              estimated,
              viaJumperLabel,
              islandUnknown: hopUnknown || arrival.unknown,
            },
          );
          shownNodes.set(nextNet.id, childNode);
          if (parentNode && !parentNode.childrenNetIds.includes(nextNet.id)) {
            parentNode.childrenNetIds.push(nextNet.id);
          }
        } else if (!estimated) {
          // A later proven arrival upgrades an estimated node flag;
          // downstream nodes already emitted stay estimated
          // (conservative — never the reverse).
          const existing = shownNodes.get(nextNet.id);
          if (existing?.estimated) {
            existing.estimated = false;
            // Proven arrival: stale jumper/island provenance must not
            // linger on a node that is no longer estimated.
            existing.viaJumperLabel = null;
            existing.islandUnknown = false;
          }
        }
        enqueue({
          netId: nextNet.id,
          anchorNetId: nextNet.id,
          anchorDepth: anchorDepth + 1,
          bridgeChain: [],
          collapsedNets: [],
          chainTruncated: false,
          pathNetIds: new Set([...pathNetIds, nextNet.id]),
          islandIndex: arrival.index,
          estimated,
          islandUnknown: hopUnknown || arrival.unknown,
        });
      } else {
        // Collapse the intermediate non-V net: append the element and net
        // name to the chain and keep BFS anchored at the last shown rail.
        // Beyond the cap, traversal continues but the chain is flagged
        // truncated and only the first POWER_TREE_CHAIN_CAP elements emit.
        visitedAll.add(nextNet.id);
        const truncated = chainTruncated || nextChain.length > POWER_TREE_CHAIN_CAP;
        enqueue({
          netId: nextNet.id,
          anchorNetId,
          anchorDepth,
          bridgeChain: truncated ? nextChain.slice(0, POWER_TREE_CHAIN_CAP) : nextChain,
          collapsedNets: [...collapsedNets, nextNet.name].slice(0, POWER_TREE_CHAIN_CAP),
          chainTruncated: truncated,
          pathNetIds: new Set([...pathNetIds, nextNet.id]),
          islandIndex: arrival.index,
          estimated,
          islandUnknown: hopUnknown || arrival.unknown,
        });
      }
    };

    // ---- lifted-lead helpers (what-if sever + lead-jumper feed) ----
    const recordLiftedTerminator = (
      comp: ConnComponent, pin: ConnPin, downstream: string[],
    ): void => {
      const lifted = liftedByPin.get(pin.id);
      if (!lifted || excludedIds.has(comp.id)) return;
      const key = `${anchorNetId}\u0000${comp.id}\u0000${pin.id}`;
      if (liftedTerminatorKeys.has(key)) return;
      liftedTerminatorKeys.add(key);
      const anchorNode = shownNodes.get(anchorNetId);
      const term: PowerTreeLiftedTerminator = {
        componentId: comp.id,
        refDes: comp.refDes,
        partNumber: comp.partNumber,
        pinKey: pin.key,
        mode: lifted.mode,
        labels: [...lifted.labels],
        fromNetId: anchorNetId,
        fromNetName: anchorNode?.netName ?? net.name,
        downstreamNetNames: [...new Set(downstream)].sort(),
      };
      liftedTerminators.push(term);
      anchorNode?.liftedTerminators?.push(term);
    };
    /** Credit a lead-jumper-fed load/decap on the anchor rail once
     *  (parallel jumpers / re-arrivals never double-count). */
    const creditLiftedFeed = (
      comp: ConnComponent, liftedPin: ConnPin, jumperLabel: string,
    ): void => {
      if (excludedIds.has(comp.id)) return;
      const anchorNode = shownNodes.get(anchorNetId);
      if (!anchorNode) return;
      const key = `${anchorNetId}\u0000${comp.id}`;
      if (liftedFedKeys.has(key)) return;
      // Already counted through a non-lifted pin on the anchor net.
      const anchorNet = graph.netById.get(anchorNetId);
      const alreadyCounted = (anchorNet?.pinIds ?? []).some((pid) => {
        const ap = graph.pinById.get(pid);
        return ap?.componentId === comp.id && !liftedByPin.has(pid);
      });
      if (alreadyCounted) { liftedFedKeys.add(key); return; }
      liftedFedKeys.add(key);
      if (/^C\d/i.test(comp.refDes)) {
        anchorNode.decapCount = (anchorNode.decapCount ?? 0) + 1;
        anchorNode.estimatedDecapCount =
          (anchorNode.estimatedDecapCount ?? 0) + 1;
        if ((anchorNode.decapTotal ?? 0) < (anchorNode.decapCount ?? 0)) {
          anchorNode.decapTotal = anchorNode.decapCount;
        }
      }
      if ((comp.pinIds.length > 20 || /^J\d*/i.test(comp.refDes))
        && !anchorNode.loadComponents.some((l) => l.id === comp.id)
        && !(anchorNode.removedLoadComponents ?? [])
          .some((l) => l.id === comp.id)) {
        anchorNode.loadComponents.push({
          id: comp.id, refDes: comp.refDes,
          partNumber: comp.partNumber, pinCount: comp.pinIds.length,
          estimated: true, viaJumperLabel: jumperLabel,
          liftedPinKey: liftedPin.key,
        });
      }
    };
    /**
     * Expand through a power-path component entered at `entryPin`
     * (a normal pin, or a lifted lead fed by a jumper prefix).
     * Lifted exit pins sever to their pad net; a lead-side jumper
     * on an exit pin re-feeds onward (pad net, or the next
     * component's lead) as estimated provenance. Cycle-safe via
     * pathNetIds + chain component/jumper dedupe.
     */
    const expandThroughComp = (
      comp: ConnComponent,
      entryPin: ConnPin,
      prefix: BridgeEntry[],
      hopUnknown: boolean,
    ): void => {
      const seenNextNets = new Set<string>();
      for (const cPid of comp.pinIds) {
        if (cPid === entryPin.id) continue;
        const cPin = graph.pinById.get(cPid);
        if (!cPin) continue;
        const compEntry: BridgeEntry = {
          comp, jumperLabel: null,
          fromPin: entryPin.number, toPin: cPin.number,
          fromPinId: entryPin.id, toPinId: cPin.id,
        };
        if (bridgeChain.some((e) => e.comp?.id === comp.id
          && e.fromPin === entryPin.number && e.toPin === cPin.number)) {
          continue;
        }
        if (liftedByPin.has(cPid)) {
          // Severed exit: terminator note + optional lead-jumper feed.
          const downNet = cPin.netId ? graph.netById.get(cPin.netId) : null;
          recordLiftedTerminator(comp, cPin,
            downNet && downNet.netClass !== 'ground'
              && downNet.netClass !== 'no-connect' ? [downNet.name] : []);
          for (const jumper of jumpers) {
            const ends = [
              [jumper.fromPinId, jumper.fromSide, jumper.toPinId, jumper.toSide],
              [jumper.toPinId, jumper.toSide, jumper.fromPinId, jumper.fromSide],
            ] as const;
            for (const [srcId, srcSide, dstId, dstSide] of ends) {
              if (srcId !== cPid || srcSide !== 'lead') continue;
              const dstPin = graph.pinById.get(dstId);
              if (!dstPin) continue;
              const jumperEntry: BridgeEntry = {
                comp: null, jumperLabel: jumper.label,
                fromPin: cPin.number, toPin: dstPin.number,
                fromPinId: srcId, toPinId: dstId,
              };
              const chainSoFar = [...bridgeChain, ...prefix, compEntry];
              if (chainSoFar.some((e) => e.jumperLabel === jumper.label
                && e.fromPinId === srcId && e.toPinId === dstId)) continue;
              if (dstSide === 'lead') {
                const dstComp = graph.componentById.get(dstPin.componentId);
                if (!dstComp || excludedIds.has(dstComp.id)) continue;
                creditLiftedFeed(dstComp, dstPin, jumper.label);
                if (isPowerPathComponent(dstComp)
                  && !chainSoFar.some((e) => e.comp?.id === dstComp.id)) {
                  expandThroughComp(dstComp, dstPin,
                    [...prefix, compEntry, jumperEntry], hopUnknown);
                }
              } else if (dstPin.netId && dstPin.netId !== netId
                && !pathNetIds.has(dstPin.netId)) {
                const nextNet = graph.netById.get(dstPin.netId);
                if (!nextNet || nextNet.netClass === 'ground'
                  || nextNet.netClass === 'no-connect') continue;
                hop([...prefix, compEntry, jumperEntry],
                  nextNet, dstPin, hopUnknown);
              }
            }
          }
          continue;
        }
        if (!cPin.netId || cPin.netId === netId
          || seenNextNets.has(cPin.netId)) continue;
        seenNextNets.add(cPin.netId);
        const nextNet = graph.netById.get(cPin.netId);
        if (!nextNet || nextNet.netClass === 'ground'
          || nextNet.netClass === 'no-connect') continue;
        if (pathNetIds.has(nextNet.id)) continue;
        hop([...prefix, compEntry], nextNet, cPin, hopUnknown);
      }
    };

    // Collect unique power-path components attached to this net, keeping the
    // first island-allowed non-lifted pin as entry. A component whose
    // only island-allowed pins here are lifted is severed from this
    // rail (lifted terminator, no expansion).
    const entryPinByComp = new Map<string, { pin: ConnPin; unknown: boolean }>();
    const liftedEntryByComp = new Map<string, ConnPin>();
    for (const pid of net.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const gate = pinGate(pin);
      if (!gate.allowed) continue;
      if (liftedByPin.has(pid)) {
        if (!liftedEntryByComp.has(pin.componentId)) {
          liftedEntryByComp.set(pin.componentId, pin);
        }
        continue;
      }
      if (entryPinByComp.has(pin.componentId)) continue;
      entryPinByComp.set(pin.componentId, { pin, unknown: gate.unknown });
    }
    for (const [compId, liftedPin] of liftedEntryByComp) {
      if (entryPinByComp.has(compId)) continue;
      const comp = graph.componentById.get(compId);
      if (!comp || !isPowerPathComponent(comp)) continue;
      const downstream = new Set<string>();
      for (const cPid of comp.pinIds) {
        const cPin = graph.pinById.get(cPid);
        if (!cPin?.netId || cPin.netId === netId) continue;
        const dn = graph.netById.get(cPin.netId);
        if (dn && dn.netClass !== 'ground' && dn.netClass !== 'no-connect') {
          downstream.add(dn.name);
        }
      }
      recordLiftedTerminator(comp, liftedPin, [...downstream]);
    }
    for (const [compId, entryInfo] of entryPinByComp) {
      const comp = graph.componentById.get(compId);
      if (!comp || !isPowerPathComponent(comp)) continue;
      if (excludedIds.has(comp.id)) {
        // What-if terminator: record once per (anchor rail, part),
        // naming the downstream nets it would have fed; no expansion.
        const key = `${anchorNetId}\u0000${comp.id}`;
        if (!terminatorKeys.has(key)) {
          terminatorKeys.add(key);
          const downstream = new Set<string>();
          for (const cPid of comp.pinIds) {
            const cPin = graph.pinById.get(cPid);
            if (!cPin?.netId || cPin.netId === netId) continue;
            const dn = graph.netById.get(cPin.netId);
            if (dn && dn.netClass !== 'ground' && dn.netClass !== 'no-connect') {
              downstream.add(dn.name);
            }
          }
          const anchorNode = shownNodes.get(anchorNetId);
          const term: PowerTreeRemovedTerminator = {
            componentId: comp.id,
            refDes: comp.refDes,
            partNumber: comp.partNumber,
            fromNetId: anchorNetId,
            fromNetName: anchorNode?.netName ?? net.name,
            downstreamNetNames: [...downstream].sort(),
          };
          removedTerminators.push(term);
          anchorNode?.removedTerminators?.push(term);
        }
        continue;
      }
      expandThroughComp(comp, entryInfo.pin, [], entryInfo.unknown);
    }

    // White-wire jumpers leaving this net. Only a pad-side end
    // triggers from its pad net (island gate on the pad); a
    // lead-side end never energizes from the pad net — instead the
    // wire feeds that component's lead (estimated), expanding
    // through it when it is a power-path part. Bare pads of removed
    // components bridge fine. A pad-to-pad jumper landing on
    // another island of the same net energizes that island
    // (estimated) without a self-edge; a jumper to a net already
    // on this path is a cycle.
    for (const jumper of jumpers) {
      for (const [srcId, srcSide, dstId, dstSide] of [
        [jumper.fromPinId, jumper.fromSide, jumper.toPinId, jumper.toSide],
        [jumper.toPinId, jumper.toSide, jumper.fromPinId, jumper.fromSide],
      ] as const) {
        if (srcSide === 'lead') continue;
        const srcPin = graph.pinById.get(srcId);
        const dstPin = graph.pinById.get(dstId);
        if (!srcPin || !dstPin || srcPin.netId !== netId) continue;
        const gate = pinGate(srcPin);
        if (!gate.allowed) continue;
        if (bridgeChain.some((e) => e.jumperLabel === jumper.label
          && e.fromPinId === srcId && e.toPinId === dstId)) continue;
        const entry: BridgeEntry = {
          comp: null, jumperLabel: jumper.label,
          fromPin: srcPin.number, toPin: dstPin.number,
          fromPinId: srcId, toPinId: dstId,
        };
        if (dstSide === 'lead') {
          const dstComp = graph.componentById.get(dstPin.componentId);
          if (!dstComp || excludedIds.has(dstComp.id)) continue;
          jumperHopSeen = true;
          if (gate.unknown) islandUnknownSeen = true;
          creditLiftedFeed(dstComp, dstPin, jumper.label);
          if (isPowerPathComponent(dstComp)
            && !bridgeChain.some((e) => e.comp?.id === dstComp.id)) {
            expandThroughComp(dstComp, dstPin, [entry], gate.unknown);
          }
          continue;
        }
        if (!dstPin.netId) continue;
        if (dstPin.netId === netId) {
          // Whole net already energized (net/component root): the
          // same-net jumper adds nothing.
          if (item.islandIndex === null && !item.islandUnknown) continue;
          const arrival = islandOfPin(net, dstPin);
          if (arrival.index !== null && arrival.index === item.islandIndex) continue;
          jumperHopSeen = true;
          if (gate.unknown || arrival.unknown) islandUnknownSeen = true;
          enqueue({
            netId,
            anchorNetId,
            anchorDepth,
            bridgeChain,
            collapsedNets,
            chainTruncated,
            pathNetIds,
            islandIndex: arrival.index,
            estimated: true,
            islandUnknown: gate.unknown || arrival.unknown,
          });
          continue;
        }
        if (pathNetIds.has(dstPin.netId)) continue;
        const nextNet = graph.netById.get(dstPin.netId);
        if (!nextNet || nextNet.netClass === 'ground'
          || nextNet.netClass === 'no-connect') continue;
        hop(entry, nextNet, dstPin, gate.unknown);
      }
    }
  }

  const nodes = [...shownNodes.values()];
  const hiddenCount = voltageRailsOnly ? Math.max(0, visitedAll.size - shownNodes.size) : 0;
  const whatIfNote = removedTerminators.length
    ? ` WHAT-IF: ${removedTerminators.length} removed series part(s) `
      + `(${removedTerminators.map((t) => t.refDes).join(', ')}) stop expansion; downstream rails unpowered.`
    : '';
  const liftedNote = liftedTerminators.length
    ? ` WHAT-IF: ${liftedTerminators.length} lifted lead(s) `
      + `(${liftedTerminators.map((t) => t.pinKey).join(', ')}) sever `
      + 'expansion from their pad rails; lead-side jumpers re-feed '
      + 'as estimated where modeled.'
    : '';
  const jumperNote = jumperHopSeen
    ? ' WHAT-IF: white-wire jumper(s) assumed (estimated) — rails reached '
      + 'through them are not as-built energized.'
      + (islandUnknownSeen
        ? ' Copper-island membership was unknown for some hops '
          + '(island-unknown caveat); those expansions assumed the whole net.'
        : '')
    : islandUnknownSeen
      ? ' Copper-island membership was unknown for some hops '
        + '(island-unknown caveat); those expansions assumed the whole net.'
      : '';
  return {
    found: true,
    rootLabel: rootNet.name,
    rootNetId: rootNet.id,
    maxDepth,
    nodes,
    edges,
    removedTerminators,
    ...(liftedByPin.size > 0 ? { liftedTerminators } : {}),
    note: (voltageRailsOnly
      ? `Expanded ${nodes.length} supply voltage rail(s) and ${edges.length} hop(s) from ${rootNet.name}${hiddenCount ? ` (${hiddenCount} non-V intermediate net(s) collapsed)` : ''}.`
      : `Expanded ${nodes.length} rail(s) and ${edges.length} power-element hop(s) from ${rootNet.name} (GND, capacitors, and >20-pin ICs excluded as pass-throughs).`) + whatIfNote + liftedNote + jumperNote,
  };
}

/**
 * Discovers every independent DC supply voltage domain on the board and merges
 * them into a single full-board PowerTreeResult overview (max 120 rails).
 */
export function buildAllPowerTrees(
  graph: ConnectivityGraph,
  maxDepth = 4,
  options: PowerTreeOptions = { voltageRailsOnly: true },
): PowerTreeResult {
  const candidates = listVoltageSupplyRails(graph);
  if (candidates.length === 0) {
    return {
      found: false,
      rootLabel: 'All Supply Rails',
      rootNetId: null,
      maxDepth,
      nodes: [],
      edges: [],
      note: 'No realistic supply voltage rails containing "V" were detected on this board.',
    };
  }
  const seenNetIds = new Set<string>();
  const allNodes: PowerTreeNode[] = [];
  const allEdges: PowerTreeEdge[] = [];
  const allTerminators: PowerTreeRemovedTerminator[] = [];
  const terminatorSeen = new Set<string>();
  const allLiftedTerminators: PowerTreeLiftedTerminator[] = [];
  const liftedTerminatorSeen = new Set<string>();
  let domainCount = 0;

  for (const rail of candidates) {
    if (seenNetIds.has(rail.id)) continue;
    if (allNodes.length >= 120) break;
    const sub = buildPowerTreeFromRail(graph, rail.name, maxDepth, options);
    if (!sub.found || sub.nodes.length === 0) continue;
    const freshNodes = sub.nodes.filter((n) => !seenNetIds.has(n.netId));
    if (freshNodes.length === 0) continue;
    domainCount++;
    for (const n of freshNodes) {
      seenNetIds.add(n.netId);
      allNodes.push(n);
    }
    for (const t of sub.removedTerminators ?? []) {
      const key = `${t.fromNetId}\u0000${t.componentId}`;
      if (!terminatorSeen.has(key)) { terminatorSeen.add(key); allTerminators.push(t); }
    }
    for (const t of sub.liftedTerminators ?? []) {
      const key = `${t.fromNetId}\u0000${t.componentId}\u0000${t.pinKey}`;
      if (!liftedTerminatorSeen.has(key)) {
        liftedTerminatorSeen.add(key); allLiftedTerminators.push(t);
      }
    }
    const freshSet = new Set(freshNodes.map((n) => n.netId));
    for (const e of sub.edges) {
      if (freshSet.has(e.fromNetId) && freshSet.has(e.toNetId)) {
        allEdges.push(e);
      }
    }
  }

  return {
    found: allNodes.length > 0,
    rootLabel: `All Supply Domains (${domainCount})`,
    rootNetId: allNodes[0]?.netId ?? null,
    maxDepth,
    nodes: allNodes,
    edges: allEdges,
    removedTerminators: allTerminators,
    ...(allLiftedTerminators.length
      ? { liftedTerminators: allLiftedTerminators } : {}),
    note: `Combined ${domainCount} independent supply domain(s): ${allNodes.length} rail(s) and ${allEdges.length} hop(s).`
      + (allTerminators.length
        ? ` WHAT-IF: ${allTerminators.length} removed series part(s) stop expansion.`
        : '')
      + (allLiftedTerminators.length
        ? ` WHAT-IF: ${allLiftedTerminators.length} lifted lead(s) sever expansion from pad rails.`
        : ''),
  };
}
