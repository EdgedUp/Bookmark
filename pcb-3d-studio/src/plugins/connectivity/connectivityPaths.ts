import type { Confidence, ConnectivityGraph } from './connectivity';
import type { LiftedLeadPin, VirtualJumper } from '../rework/reworkJumperSync';

export type { LiftedLeadPin, VirtualJumper } from '../rework/reworkJumperSync';
import { isPowerPathComponent } from './powerTree';
import { isCapacitorComponent } from './componentKind';
export type PathNodeKind = 'pin' | 'component' | 'net' | 'lead';
export interface PathStep {
  kind: PathNodeKind;
  id: string;
  label: string;
  /** How we arrived here from the previous step. */
  via: 'start' | 'net-membership' | 'component-internal' | 'pin-of-component'
    | 'virtual-jumper' | 'lifted-lead';
  confidence: Confidence;
  /** Jumper label when arrival via === 'virtual-jumper'. */
  jumperLabel?: string;
}
export interface PathResult {
  found: boolean;
  steps: PathStep[];
  /** Nets traversed, in order. */
  netIds: string[];
  componentIds: string[];
  /** Intermediate power/ground nets crossed (endpoint nets excluded). */
  shortcutNets: string[];
  /** Capacitor refDes crossed internally — not a DC connection. */
  capacitorComponents: string[];
  /** Generic multi-pin IC refDes crossed internally (dual-rail hop:
   *  internal connection between the two rails is unproven).
   *  Optional for backwards compatibility with older PathResult
   *  literals/serialized results; findPath always sets it. */
  multiPinIcComponents?: string[];
  /** White-wire what-if jumper labels traversed (estimated hops).
   *  Optional for backwards compatibility; findPath always sets it. */
  virtualJumperLabels?: string[];
  /** Lifted-lead pin ids whose lead node the path traversed. */
  liftedLeadPinIds?: string[];
  hops: number;
  cost: number;
  physical: {
    layers: string[];
    viaCount: number;
    copperLengthMm: number;
    layerTransitions: number;
    manhattanMm: number | null;
    estimated: boolean;
  };
  note: string;
}
export interface PathOptions {
  /** Penalty for traversing through a component (internal path unproven). */
  componentPenalty?: number;
  avoidPowerGround?: boolean;
  /** Extra cost per mm of routed copper on traversed nets. */
  lengthWeight?: number;
  bannedNodeIds?: ReadonlySet<string>;
  /** Explicit bridge/via components (component id or refDes) exempt
   *  from the multi-pin IC hop penalty — the caller asserts these
   *  are intended pass-throughs. Start/goal components are always
   *  exempt. Does not exempt the capacitor penalty. */
  exemptComponentIds?: ReadonlySet<string>;
  /** Virtually removed (what-if depopulate) components, by component
   *  id or refDes: internal hops through them are banned, bare-pad
   *  endpoints on them stay queryable, and a component endpoint on
   *  one returns an explicit removed message. */
  removedComponentIds?: ReadonlySet<string>;
  /** White-wire what-if jumpers (Stage 3B): bidirectional pin-to-pin
   *  estimated edges priced at VIRTUAL_JUMPER_HOP_PENALTY. Bare pads
   *  of removed components stay bridgeable; component-internal hops
   *  through removed parts remain banned. */
  virtualJumpers?: readonly VirtualJumper[];
  /** Lifted leads (what-if): `pad-lead-lifted` blocks pin<->component
   *  (pad keeps net + pad-side jumpers); `lifted-lead` adds a
   *  `lead:<pinId>` node bonded only to the component and lead-side
   *  jumpers, never the pad net. Pin queries address the pad;
   *  component queries reach the lead through the component. */
  liftedPins?: readonly LiftedLeadPin[];
}

/** Resolve "U1", "U1.3", a net name, or a raw id to a graph node id. */
export function resolveEndpoint(
  graph: ConnectivityGraph, spec: string,
): { kind: PathNodeKind; id: string; label: string } | null {
  const s = spec.trim();
  if (!s) return null;
  if (graph.pinById.has(s)) { const p = graph.pinById.get(s)!; return { kind: 'pin', id: p.id, label: p.key }; }
  if (graph.componentById.has(s)) { const c = graph.componentById.get(s)!; return { kind: 'component', id: c.id, label: c.refDes }; }
  if (graph.netById.has(s)) { const n = graph.netById.get(s)!; return { kind: 'net', id: n.id, label: n.name }; }
  const pin = graph.pins.find((p) => p.key.toLowerCase() === s.toLowerCase());
  if (pin) return { kind: 'pin', id: pin.id, label: pin.key };
  const comp = graph.components.find((c) => c.refDes.toLowerCase() === s.toLowerCase());
  if (comp) return { kind: 'component', id: comp.id, label: comp.refDes };
  const net = graph.nets.find((n) => n.name.toLowerCase() === s.toLowerCase());
  if (net) return { kind: 'net', id: net.id, label: net.name };
  return null;
}

export type NodeId = string; // pin:<id> | comp:<id> | net:<id>

export const POWER_SHORTCUT_PENALTY = 50;
export const GROUND_SHORTCUT_PENALTY = 200;
export const CAPACITOR_HOP_PENALTY = 400;
/** Crossing a generic multi-pin IC internally (e.g. entering on
 *  3.3V, leaving on 1.8V_VDDA) assumes an unproven internal
 *  connection between rails. Priced above a power-rail shortcut
 *  (50) so a real series path (MOSFET -> rail -> inductor) wins,
 *  below the capacitor penalty (400, not DC at all). */
export const MULTI_PIN_IC_HOP_PENALTY = 120;
/** Regulator-keyword exemption only applies at or below this pin
 *  count, so a large SoC/PMIC-class part is never exempt by name. */
export const MULTI_PIN_IC_REGULATOR_MAX_PINS = 64;
/** White-wire what-if jumper hop: priced above a physical series
 *  hop (componentPenalty ~4 + net membership) so real copper wins,
 *  below a power-rail shortcut (50) and far below an unproven
 *  multi-pin IC hop (120) — a planned wire is a deliberate bridge,
 *  but still estimated, never proven copper. */
export const VIRTUAL_JUMPER_HOP_PENALTY = 25;

/** The only regulator keywords that exempt a multi-pin hop, matched
 *  word-ish (delimited by non-alphanumerics) against part number +
 *  package. Deliberately NO loose vendor prefixes (LM/LT/TPS/ADP):
 *  an LM358 op-amp or a bare TPS7A20 part number proves nothing;
 *  "TPS7A20 LDO" / "TPS7A-LDO" does. */
const REGULATOR_KEYWORD_RE = new RegExp(
  '(?:^|[^A-Z0-9])(?:LDO|BUCK|BOOST|PMIC|DC[-_/ ]?DC|VREG|REGULATOR'
  + '|LOAD[-_ ]?SW|EFUSE)(?:$|[^A-Z0-9])',
);

export interface MultiPinHopComponent {
  refDes: string;
  partNumber: string;
  packageName: string;
  kind: string;
  pinIds: readonly string[];
}

/** True when part/package carries an exempting regulator keyword. */
export function hasRegulatorKeyword(
  comp: Pick<MultiPinHopComponent, 'partNumber' | 'packageName'>,
): boolean {
  return REGULATOR_KEYWORD_RE.test(
    `${comp.partNumber} ${comp.packageName}`.toUpperCase(),
  );
}

/**
 * Generic multi-pin component-internal hop: pinCount >= 8 (any
 * kind), or an IC with pinCount > 4. Small series elements
 * (2/3/4-pin Q/L/R/F/FB/D) keep only the base component penalty.
 * Regulator-keyword parts at <= 64 pins are exempt (a regulator is
 * an intended rail-to-rail bridge).
 */
export function isMultiPinIcHop(comp: MultiPinHopComponent): boolean {
  const pinCount = comp.pinIds.length;
  const generic = pinCount >= 8 || (comp.kind === 'ic' && pinCount > 4);
  if (!generic) return false;
  if (pinCount <= MULTI_PIN_IC_REGULATOR_MAX_PINS
    && hasRegulatorKeyword(comp)) return false;
  return true;
}

/** Penalty for crossing this component internally (0 when exempt
 *  by shape/keyword; start/goal/explicit-bridge exemption is the
 *  caller's, in findPath). */
export function multiPinIcHopPenalty(comp: MultiPinHopComponent): number {
  return isMultiPinIcHop(comp) ? MULTI_PIN_IC_HOP_PENALTY : 0;
}

type NeighbourEdge = {
  node: NodeId; cost: number; via: PathStep['via'];
  confidence: Confidence; jumperLabel?: string;
};

function neighbours(
  graph: ConnectivityGraph, node: NodeId,
  opts: Required<Omit<PathOptions, 'bannedNodeIds' | 'exemptComponentIds' | 'removedComponentIds' | 'virtualJumpers' | 'liftedPins'>>,
  endpointNetIds: ReadonlySet<string>, goal: NodeId,
  exemptCompNodeIds: ReadonlySet<string>,
  jumperEdges: ReadonlyMap<string, ReadonlyArray<{ node: NodeId; label: string }>>,
  liftedByPin: ReadonlyMap<string, LiftedLeadPin>,
): NeighbourEdge[] {
  const out: NeighbourEdge[] = [];
  const compHopCost = (pinComponentId: string): number => {
    const comp = graph.componentById.get(pinComponentId);
    const capPenalty = comp && `comp:${comp.id}` !== goal
      && isCapacitorComponent(comp.refDes, comp.partNumber, comp.packageName)
      ? CAPACITOR_HOP_PENALTY : 0;
    const multiPinPenalty = comp
      && !exemptCompNodeIds.has(`comp:${comp.id}`)
      ? multiPinIcHopPenalty(comp) : 0;
    return opts.componentPenalty + capPenalty + multiPinPenalty;
  };
  if (node.startsWith('lead:')) {
    // Lifted lead node: bonded to its component (same capacitor /
    // multi-pin IC penalties as a pin entry — the lead does not
    // bypass MULTI_PIN_IC_HOP_PENALTY) and to lead-side jumpers.
    // Never to the pad net.
    const pin = graph.pinById.get(node.slice(5));
    if (!pin || liftedByPin.get(pin.id)?.mode !== 'lifted-lead') return out;
    out.push({
      node: `comp:${pin.componentId}`, cost: compHopCost(pin.componentId),
      via: 'lifted-lead', confidence: 'estimated',
    });
    for (const j of jumperEdges.get(node) ?? []) {
      out.push({
        node: j.node, cost: VIRTUAL_JUMPER_HOP_PENALTY,
        via: 'virtual-jumper', confidence: 'estimated', jumperLabel: j.label,
      });
    }
    return out;
  }
  if (node.startsWith('pin:')) {
    const pin = graph.pinById.get(node.slice(4));
    if (!pin) return out;
    if (pin.netId) {
      const net = graph.netById.get(pin.netId);
      if (net && net.netClass !== 'no-connect') {
        const railPenalty = opts.avoidPowerGround && !endpointNetIds.has(net.id)
          ? net.netClass === 'ground' ? GROUND_SHORTCUT_PENALTY
            : net.netClass === 'power' ? POWER_SHORTCUT_PENALTY : 0
          : 0;
        out.push({
          node: `net:${pin.netId}`,
          cost: 1 + railPenalty + net.traceLengthMm * opts.lengthWeight,
          via: 'net-membership', confidence: 'proven',
        });
      }
    }
    // Lifted pin (either mode): pad<->component bond severed. The
    // pad keeps its net and pad-side jumpers; the component is
    // reachable only through other pins or the lead node.
    if (!liftedByPin.has(pin.id)) {
      out.push({ node: `comp:${pin.componentId}`, cost: compHopCost(pin.componentId), via: 'component-internal', confidence: 'heuristic' });
    }
    // White-wire what-if jumpers: bidirectional, estimated, landing
    // on the pad or lead node per end side. No copper length / via
    // count is invented for them.
    for (const j of jumperEdges.get(node) ?? []) {
      out.push({
        node: j.node, cost: VIRTUAL_JUMPER_HOP_PENALTY,
        via: 'virtual-jumper', confidence: 'estimated', jumperLabel: j.label,
      });
    }
  } else if (node.startsWith('net:')) {
    const net = graph.netById.get(node.slice(4));
    if (!net || net.netClass === 'no-connect') return out;
    for (const pid of net.pinIds) {
      out.push({ node: `pin:${pid}`, cost: 0.1, via: 'net-membership', confidence: 'proven' });
    }
  } else if (node.startsWith('comp:')) {
    const comp = graph.componentById.get(node.slice(5));
    if (!comp) return out;
    for (const pid of comp.pinIds) {
      const lifted = liftedByPin.get(pid);
      if (!lifted) {
        out.push({ node: `pin:${pid}`, cost: 0.1, via: 'pin-of-component', confidence: 'proven' });
      } else if (lifted.mode === 'lifted-lead') {
        // Component query / traversal exits through the lead node,
        // never the severed pad.
        out.push({ node: `lead:${pid}`, cost: 0.1, via: 'lifted-lead', confidence: 'estimated' });
      }
      // pad-lead-lifted: lead dangles isolated — no exit at all.
    }
  }
  return out;
}

class MinHeap {
  private keys: number[] = [];
  private vals: NodeId[] = [];
  get size(): number { return this.keys.length; }
  push(key: number, val: NodeId): void {
    this.keys.push(key); this.vals.push(val);
    let i = this.keys.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent] <= this.keys[i]) break;
      [this.keys[parent], this.keys[i]] = [this.keys[i], this.keys[parent]];
      [this.vals[parent], this.vals[i]] = [this.vals[i], this.vals[parent]];
      i = parent;
    }
  }
  pop(): { key: number; val: NodeId } | null {
    if (this.keys.length === 0) return null;
    const top = { key: this.keys[0], val: this.vals[0] };
    const lastKey = this.keys.pop()!; const lastVal = this.vals.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastKey; this.vals[0] = lastVal;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1;
        let smallest = i;
        if (l < this.keys.length && this.keys[l] < this.keys[smallest]) smallest = l;
        if (r < this.keys.length && this.keys[r] < this.keys[smallest]) smallest = r;
        if (smallest === i) break;
        [this.keys[smallest], this.keys[i]] = [this.keys[i], this.keys[smallest]];
        [this.vals[smallest], this.vals[i]] = [this.vals[i], this.vals[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

const nodeKind = (node: NodeId): PathNodeKind =>
  node.startsWith('pin:') ? 'pin'
    : node.startsWith('lead:') ? 'lead'
    : node.startsWith('net:') ? 'net' : 'component';
const nodeRawId = (node: NodeId): string => node.slice(node.indexOf(':') + 1);
export const toNode = (kind: PathNodeKind, id: string): NodeId =>
  kind === 'pin' ? `pin:${id}`
    : kind === 'lead' ? `lead:${id}`
    : kind === 'net' ? `net:${id}` : `comp:${id}`;

export function findPath(
  graph: ConnectivityGraph, fromSpec: string, toSpec: string, options: PathOptions = {},
): PathResult {
  const empty: PathResult = {
    found: false, steps: [], netIds: [], componentIds: [], shortcutNets: [], capacitorComponents: [], multiPinIcComponents: [], virtualJumperLabels: [], liftedLeadPinIds: [], hops: 0, cost: 0,
    physical: { layers: [], viaCount: 0, copperLengthMm: 0, layerTransitions: 0, manhattanMm: null, estimated: true },
    note: '',
  };
  const from = resolveEndpoint(graph, fromSpec);
  const to = resolveEndpoint(graph, toSpec);
  if (!from || !to) {
    return { ...empty, note: `Could not resolve ${!from ? `"${fromSpec}"` : `"${toSpec}"`} to a pin, component, or net.` };
  }
  const opts = {
    componentPenalty: options.componentPenalty ?? 4,
    avoidPowerGround: options.avoidPowerGround ?? false,
    lengthWeight: options.lengthWeight ?? 0,
  };
  const removedComps = new Map<string, string>(); // comp id -> refDes
  for (const spec of options.removedComponentIds ?? []) {
    const comp = graph.componentById.get(spec)
      ?? graph.components.find((c) => c.refDes === spec);
    if (comp) removedComps.set(comp.id, comp.refDes);
  }
  for (const ep of [from, to]) {
    if (ep.kind === 'component' && removedComps.has(ep.id)) {
      const refDes = removedComps.get(ep.id)!;
      const firstPin = graph.componentById.get(ep.id)?.pinIds
        .map((pid) => graph.pinById.get(pid)?.number).find(Boolean);
      return {
        ...empty,
        note: `${refDes} is virtually removed (what-if) — restore it or `
          + `query a bare pad like ${refDes}.${firstPin ?? '1'}.`,
      };
    }
  }
  const start = toNode(from.kind, from.id);
  const goal = toNode(to.kind, to.id);
  const banned = new Set<string>(options.bannedNodeIds ?? []);
  for (const compId of removedComps.keys()) banned.add(`comp:${compId}`);
  const endpointNetIds = new Set<string>();
  for (const ep of [from, to]) {
    if (ep.kind === 'net') endpointNetIds.add(ep.id);
    else if (ep.kind === 'pin') {
      const nid = graph.pinById.get(ep.id)?.netId;
      if (nid) endpointNetIds.add(nid);
    }
  }
  // Start/goal components and explicit bridge/via components are
  // exempt from the multi-pin IC penalty (entering the component
  // you asked for, or one the caller asserted as a pass-through,
  // is not an assumed dual-rail hop). Pin endpoints do NOT exempt
  // their component: crossing it from that pin is exactly the hop
  // being priced.
  const exemptCompNodeIds = new Set<string>();
  for (const ep of [from, to]) {
    if (ep.kind === 'component') exemptCompNodeIds.add(`comp:${ep.id}`);
  }
  for (const spec of options.exemptComponentIds ?? []) {
    const comp = graph.componentById.get(spec)
      ?? graph.components.find((c) => c.refDes === spec);
    if (comp) exemptCompNodeIds.add(`comp:${comp.id}`);
  }
  // Lifted pins validated against the graph; a lead-side jumper
  // end implies the lifted-lead sever even if the caller forgot
  // liftedPins (fail closed: never bond lead wire to pad net).
  const liftedByPin = new Map<string, LiftedLeadPin>();
  for (const l of options.liftedPins ?? []) {
    if (graph.pinById.has(l.pinId)) liftedByPin.set(l.pinId, l);
  }
  for (const j of options.virtualJumpers ?? []) {
    for (const [pinId, side] of [
      [j.fromPinId, j.fromSide], [j.toPinId, j.toSide],
    ] as const) {
      if (side === 'lead' && graph.pinById.has(pinId)
        && !liftedByPin.has(pinId)) {
        liftedByPin.set(pinId, {
          pinId, mode: 'lifted-lead', modIds: [j.id], labels: [j.label],
        });
      }
    }
  }
  // Jumper adjacency keyed by endpoint node (pad or lead),
  // validated against the graph: endpoints that are not graph pins
  // (stale/other board) simply never traverse.
  const jumperEdges = new Map<string, Array<{ node: NodeId; label: string }>>();
  const endNode = (pinId: string, side: VirtualJumper['fromSide']): NodeId =>
    side === 'lead' ? `lead:${pinId}` : `pin:${pinId}`;
  for (const j of options.virtualJumpers ?? []) {
    if (j.fromPinId === j.toPinId) continue;
    if (!graph.pinById.has(j.fromPinId) || !graph.pinById.has(j.toPinId)) continue;
    const fromNode = endNode(j.fromPinId, j.fromSide);
    const toNodeId = endNode(j.toPinId, j.toSide);
    const fwd = jumperEdges.get(fromNode) ?? [];
    fwd.push({ node: toNodeId, label: j.label });
    jumperEdges.set(fromNode, fwd);
    const rev = jumperEdges.get(toNodeId) ?? [];
    rev.push({ node: fromNode, label: j.label });
    jumperEdges.set(toNodeId, rev);
  }
  const dist = new Map<NodeId, number>([[start, 0]]);
  const prev = new Map<NodeId, { from: NodeId; via: PathStep['via']; confidence: Confidence; jumperLabel?: string }>();
  const heap = new MinHeap();
  heap.push(0, start);
  const settled = new Set<NodeId>();
  while (heap.size > 0) {
    const { key: d, val: node } = heap.pop()!;
    if (settled.has(node)) continue;
    settled.add(node);
    if (node === goal) break;
    for (const edge of neighbours(graph, node, opts, endpointNetIds, goal, exemptCompNodeIds, jumperEdges, liftedByPin)) {
      if (banned.has(edge.node) && edge.node !== goal) continue;
      const nd = d + edge.cost;
      if (nd < (dist.get(edge.node) ?? Infinity)) {
        dist.set(edge.node, nd);
        prev.set(edge.node, { from: node, via: edge.via, confidence: edge.confidence, jumperLabel: edge.jumperLabel });
        heap.push(nd, edge.node);
      }
    }
  }
  if (!dist.has(goal)) {
    const removedNote = removedComps.size
      ? ` ${removedComps.size} component(s) virtually removed (what-if): ${[...removedComps.values()].join(', ')}.`
      : '';
    const liftedNote = liftedByPin.size
      ? ` ${liftedByPin.size} lifted lead(s) modeled severed from pad/component.`
      : '';
    return { ...empty, note: `No logical path between ${from.label} and ${to.label} (separate islands, or only reachable through unconnected pins).${removedNote}${liftedNote}` };
  }
  const nodes: NodeId[] = [goal];
  while (nodes[nodes.length - 1] !== start) {
    const p = prev.get(nodes[nodes.length - 1]);
    if (!p) break;
    nodes.push(p.from);
  }
  nodes.reverse();
  const steps: PathStep[] = nodes.map((node, i) => {
    const kind = nodeKind(node);
    const id = nodeRawId(node);
    const label = kind === 'pin' ? graph.pinById.get(id)?.key ?? id
      : kind === 'lead' ? `${graph.pinById.get(id)?.key ?? id} (lifted lead)`
      : kind === 'net' ? graph.netById.get(id)?.name ?? id
      : graph.componentById.get(id)?.refDes ?? id;
    const arrival = i === 0 ? null : prev.get(node);
    return {
      kind, id, label,
      via: i === 0 ? 'start' : arrival?.via ?? 'net-membership',
      confidence: i === 0 ? 'proven' : arrival?.confidence ?? 'proven',
      ...(arrival?.jumperLabel ? { jumperLabel: arrival.jumperLabel } : {}),
    };
  });
  const netIds = steps.filter((s) => s.kind === 'net').map((s) => s.id);
  const componentIds = steps.filter((s) => s.kind === 'component').map((s) => s.id);
  const layers = new Set<string>();
  let viaCount = 0; let copper = 0; let transitions = 0;
  for (const id of netIds) {
    const net = graph.netById.get(id);
    if (!net) continue;
    net.layers.forEach((l) => layers.add(l));
    viaCount += net.viaCount;
    copper += net.traceLengthMm;
    transitions += Math.max(0, net.layers.length - 1);
  }
  const fromPin = from.kind === 'pin' ? graph.pinById.get(from.id) : null;
  const toPin = to.kind === 'pin' ? graph.pinById.get(to.id) : null;
  const manhattan = fromPin?.positionMm && toPin?.positionMm
    ? Math.abs(fromPin.positionMm.x - toPin.positionMm.x) + Math.abs(fromPin.positionMm.y - toPin.positionMm.y)
    : null;
  const throughComponent = steps.slice(0, -1).some((s) => s.via === 'component-internal');
  const virtualJumperLabels = [...new Set(steps
    .map((s) => prev.get(toNode(s.kind, s.id))?.jumperLabel)
    .filter((l): l is string => Boolean(l)))];
  const liftedLeadPinIds = [...new Set(steps
    .filter((s) => s.kind === 'lead').map((s) => s.id))];
  const shortcutNets = [...new Set(steps
    .filter((s) => s.kind === 'net' && !endpointNetIds.has(s.id))
    .map((s) => graph.netById.get(s.id))
    .filter((n) => n && (n.netClass === 'power' || n.netClass === 'ground'))
    .map((n) => n!.name))];
  const endpointCompIds = new Set([from, to].filter((e) => e.kind === 'component').map((e) => e.id));
  const capacitorComponents = [...new Set(steps
    .filter((s) => s.kind === 'component' && !endpointCompIds.has(s.id))
    .map((s) => graph.componentById.get(s.id))
    .filter((c) => c && isCapacitorComponent(c.refDes, c.partNumber, c.packageName))
    .map((c) => c!.refDes))];
  const multiPinIcComponents = [...new Set(steps
    .filter((s) => s.kind === 'component'
      && !exemptCompNodeIds.has(`comp:${s.id}`))
    .map((s) => graph.componentById.get(s.id))
    .filter((c) => c && isMultiPinIcHop(c))
    .map((c) => c!.refDes))];
  return {
    found: true, steps, netIds, componentIds, shortcutNets, capacitorComponents,
    multiPinIcComponents,
    virtualJumperLabels,
    liftedLeadPinIds,
    hops: Math.max(0, steps.length - 1), cost: dist.get(goal) ?? 0,
    physical: {
      layers: [...layers], viaCount, copperLengthMm: copper,
      layerTransitions: transitions, manhattanMm: manhattan,
      // A jumper hop is estimated even when the copper legs resolved;
      // it contributes no copper length or vias of its own.
      estimated: copper === 0 || virtualJumperLabels.length > 0 || liftedLeadPinIds.length > 0,
    },
    note: [
      capacitorComponents.length
        ? `Crosses capacitor ${capacitorComponents.join(', ')} — not a DC connection.`
        : '',
      multiPinIcComponents.length
        ? `Dual-rail IC hop through ${multiPinIcComponents.join(', ')} — verify internally connected.`
        : '',
      shortcutNets.length ? `Uses power/ground shortcut net(s): ${shortcutNets.join(', ')}.` : '',
      virtualJumperLabels.length
        ? `Uses white-wire what-if jumper(s) ${virtualJumperLabels.join(', ')} — estimated, not as-built copper.`
        : '',
      liftedLeadPinIds.length
        ? `Traverses lifted lead(s) ${liftedLeadPinIds.map((id) => graph.pinById.get(id)?.key ?? id).join(', ')} — modeled sever from pad net (estimated).`
        : '',
      throughComponent
        ? 'Path traverses at least one component internally — that hop is a logical assumption, not proven copper.'
        : virtualJumperLabels.length
          ? 'Every other hop is proven net membership.'
          : 'Every hop is proven net membership.',
    ].filter(Boolean).join(' '),
  };
}

/** k alternate paths by successively banning one intermediate node. */
export function findAlternatePaths(
  graph: ConnectivityGraph, fromSpec: string, toSpec: string, k = 3, options: PathOptions = {},
): PathResult[] {
  const primary = findPath(graph, fromSpec, toSpec, options);
  if (!primary.found) return [primary];
  const results = [primary];
  const signatures = new Set([primary.steps.map((s) => `${s.kind}:${s.id}`).join('>')]);
  const intermediates = primary.steps.slice(1, -1).filter((s) => s.kind !== 'pin');
  for (const mid of intermediates) {
    if (results.length >= k) break;
    const banned = new Set([...(options.bannedNodeIds ?? []), toNode(mid.kind, mid.id)]);
    const alt = findPath(graph, fromSpec, toSpec, { ...options, bannedNodeIds: banned });
    if (!alt.found) continue;
    const sig = alt.steps.map((s) => `${s.kind}:${s.id}`).join('>');
    if (signatures.has(sig)) continue;
    signatures.add(sig);
    results.push(alt);
  }
  return [results[0], ...results.slice(1).sort((a, b) => a.cost - b.cost)];
}

export function formatPathReport(path: PathResult, fromLabel: string, toLabel: string): string {
  if (!path.found) return `No path ${fromLabel} -> ${toLabel}. ${path.note}`;
  const lines = [
    `Path ${fromLabel} -> ${toLabel}: ${path.hops} hops, cost ${path.cost.toFixed(2)}`,
    path.steps.map((s) => s.label).join(' -> '),
    `Nets: ${path.netIds.length}, layers: ${path.physical.layers.join(', ') || 'unknown'}, vias: ${path.physical.viaCount}, copper: ${path.physical.copperLengthMm.toFixed(2)} mm${path.physical.estimated ? ' (no routed length; estimate unavailable)' : ''}`,
    ...(path.shortcutNets.length ? [`Shortcut nets: ${path.shortcutNets.join(', ')}`] : []),
    ...(path.capacitorComponents.length ? [`Capacitor hop (not DC): ${path.capacitorComponents.join(', ')}`] : []),
    ...((path.virtualJumperLabels ?? []).length
      ? [`White-wire what-if jumper(s): ${(path.virtualJumperLabels ?? []).join(', ')} (estimated)`]
      : []),
    ...((path.liftedLeadPinIds ?? []).length
      ? [`Lifted lead(s) traversed: ${(path.liftedLeadPinIds ?? []).join(', ')} (modeled, estimated)`]
      : []),
    ...((path.multiPinIcComponents ?? []).length
      ? [`Dual-rail IC hop: ${(path.multiPinIcComponents ?? []).join(', ')} — verify internally connected`]
      : []),
    path.note,
  ];
  return lines.join('\n');
}

/**
 * Finds paths between two rails/pins/components restricted strictly to DC
 * power-delivery components (inductors, ferrite beads, fuses, diodes, MOSFETs,
 * series resistors, switches, and <=20-pin regulators/op-amps), blocking GND
 * and large digital ICs so paths never shortcut through ground or an ASIC.
 */
export function findPowerRailPaths(
  graph: ConnectivityGraph,
  fromSpec: string,
  toSpec: string,
  k = 3,
  options: Pick<PathOptions, 'removedComponentIds' | 'virtualJumpers' | 'liftedPins'> = {},
): PathResult[] {
  const from = resolveEndpoint(graph, fromSpec);
  const to = resolveEndpoint(graph, toSpec);
  const banned = new Set<string>();
  for (const net of graph.nets) {
    if (net.netClass === 'ground' || net.netClass === 'no-connect') {
      const id = `net:${net.id}`;
      if (id !== (from ? toNode(from.kind, from.id) : '') && id !== (to ? toNode(to.kind, to.id) : '')) {
        banned.add(id);
      }
    }
  }
  for (const comp of graph.components) {
    if (!isPowerPathComponent(comp)) {
      const id = `comp:${comp.id}`;
      if (id !== (from ? toNode(from.kind, from.id) : '') && id !== (to ? toNode(to.kind, to.id) : '')) {
        banned.add(id);
      }
    }
  }
  return findAlternatePaths(graph, fromSpec, toSpec, k, {
    avoidPowerGround: false,
    componentPenalty: 2.5,
    bannedNodeIds: banned,
    removedComponentIds: options.removedComponentIds,
    virtualJumpers: options.virtualJumpers,
    liftedPins: options.liftedPins,
  });
}
