import type { ConnComponent, ConnNet, ConnectivityGraph, NetClass } from './connectivity';
import type { LiftedLeadPin, VirtualJumper } from '../rework/reworkJumperSync';

export type { LiftedLeadPin, VirtualJumper } from '../rework/reworkJumperSync';

export type PowerComponentRole =
  | 'inductor/choke'
  | 'fuse/protection'
  | 'diode/rectifier'
  | 'transistor/switch'
  | 'series-resistor'
  | 'switch/relay'
  | 'regulator/opamp'
  | 'other';

export interface PowerTreeNode {
  netId: string;
  netName: string;
  netClass: NetClass;
  depth: number;
  parentNetId: string | null;
  viaComponentId: string | null;
  viaComponentRef: string | null;
  viaComponentPart: string | null;
  viaComponentRole: PowerComponentRole | null;
  pinCount: number;
  /** Populated (not virtually removed) decoupling caps on this rail. */
  decapCount?: number;
  /** Physical decap total incl. virtually removed (copper unchanged). */
  decapTotal?: number;
  layers: string[];
  viaCount: number;
  copperLengthMm: number;
  childrenNetIds: string[];
  loadComponents: Array<{
    id: string; refDes: string; partNumber: string; pinCount: number;
    /** Fed only through a lifted-lead jumper (estimated provenance). */
    estimated?: boolean;
    viaJumperLabel?: string;
    liftedPinKey?: string;
  }>;
  /** Decaps fed only through lifted-lead jumpers (estimated);
   *  included in decapCount, never double-counted. */
  estimatedDecapCount?: number;
  /** Lifted-lead terminators severing expansion from this rail. */
  liftedTerminators?: PowerTreeLiftedTerminator[];
  /** Virtually removed loads on this rail (excluded from loadComponents). */
  removedLoadComponents?: Array<{ id: string; refDes: string; partNumber: string; pinCount: number }>;
  /** Removed series parts that would have expanded from this rail. */
  removedTerminators?: PowerTreeRemovedTerminator[];
  /** True when this rail is reached only through a white-wire
   *  what-if jumper (or downstream of one, or island membership was
   *  unknown): the energization is estimated, not as-built. */
  estimated?: boolean;
  /** Jumper label that first fed this rail, when via a jumper. */
  viaJumperLabel?: string | null;
  /** Copper-island membership of the feeding pin was unknown
   *  (no geometry / truncated island list): expansion assumed the
   *  whole net, so downstream rails are estimated. */
  islandUnknown?: boolean;
}

/** A virtually removed series element: expansion stops here and the
 *  downstream nets it fed are unpowered in the what-if scenario. */
/** A lifted lead severing a series element from a rail: expansion
 *  stops here unless a lead-side jumper re-feeds the component. */
export interface PowerTreeLiftedTerminator {
  componentId: string;
  refDes: string;
  partNumber: string;
  pinKey: string;
  mode: 'pad-lead-lifted' | 'lifted-lead';
  labels: string[];
  fromNetId: string;
  fromNetName: string;
  downstreamNetNames: string[];
}

export interface PowerTreeRemovedTerminator {
  componentId: string;
  refDes: string;
  partNumber: string;
  fromNetId: string;
  fromNetName: string;
  downstreamNetNames: string[];
}

/** One series element of a (possibly collapsed) power-tree hop, in traversal order. */
export interface PowerTreeViaComponent {
  componentId: string;
  refDes: string;
  partNumber: string;
  role: PowerComponentRole;
  /** Pin number on the net the hop entered this component from, when known. */
  fromPin: string | null;
  /** Pin number on the net the hop left this component to, when known. */
  toPin: string | null;
}

/** Maximum series elements retained per collapsed hop; longer chains set `chainTruncated`. */
export const POWER_TREE_CHAIN_CAP = 16;

export interface PowerTreeEdge {
  fromNetId: string;
  toNetId: string;
  /** Legacy scalar = first element of `viaComponents` (back-compat). */
  componentId: string;
  refDes: string;
  partNumber: string;
  role: PowerComponentRole;
  /**
   * Full ordered series chain for this hop. In voltage-rails-only mode a hop
   * may collapse several non-V intermediate nets, e.g. VBUS -[F1 -> D2]-> VCC;
   * in non-collapsed mode this is always the single bridging component.
   */
  viaComponents: PowerTreeViaComponent[];
  /** Non-V intermediate net names collapsed into this hop, in traversal order. */
  collapsedNetNames: string[];
  /** True when the series chain exceeded POWER_TREE_CHAIN_CAP and was truncated. */
  chainTruncated: boolean;
  /** First white-wire jumper label in this hop's chain (legacy scalar).
   *  A pure jumper hop has empty viaComponents and refDes = label. */
  viaJumperLabel?: string | null;
  /** Every white-wire jumper label in this (possibly collapsed) chain,
   *  in traversal order — a collapsed hop may contain several jumpers. */
  viaJumperLabels?: string[];
  /** Every jumper leg with endpoint pin keys (`REFDES.number`), in
   *  traversal order, for overlay/snapshot rendering of each leg. */
  viaJumpers?: Array<{
    label: string;
    fromPinKey: string | null;
    toPinKey: string | null;
  }>;
  /** First jumper endpoint pin keys (legacy scalar, overlay/snapshot). */
  viaJumperFromPinKey?: string | null;
  viaJumperToPinKey?: string | null;
  /** Hop includes a jumper or unknown-island expansion. */
  estimated?: boolean;
}

/** Ordered chain label, e.g. `F1 → D2`; optionally truncated for display pills. */
/** All jumper labels on an edge (list field, legacy scalar fallback). */
export function powerTreeJumperLabels(
  edge: Pick<PowerTreeEdge, 'viaJumperLabel' | 'viaJumperLabels'>,
): string[] {
  if (edge.viaJumperLabels?.length) return [...edge.viaJumperLabels];
  return edge.viaJumperLabel ? [edge.viaJumperLabel] : [];
}

export function powerTreeChainLabel(
  viaComponents: readonly Pick<PowerTreeViaComponent, 'refDes'>[],
  maxChars?: number,
  viaJumperLabel?: string | readonly string[] | null,
): string {
  const parts = viaComponents.map((c) => c.refDes);
  const labels = Array.isArray(viaJumperLabel)
    ? viaJumperLabel
    : viaJumperLabel ? [viaJumperLabel] : [];
  for (const label of labels) parts.push(`${label} (jumper)`);
  const full = parts.join(' → ');
  if (maxChars === undefined || full.length <= maxChars) return full;
  if (parts.length > 2) {
    const ends = `${parts[0]} → … → ${parts[parts.length - 1]}`;
    if (ends.length <= maxChars) return ends;
  }
  return `${full.slice(0, Math.max(1, maxChars - 1))}…`;
}

/** Tooltip/detail text naming every collapsed intermediate net of an edge. */
export function powerTreeCollapsedLabel(edge: Pick<PowerTreeEdge, 'collapsedNetNames' | 'chainTruncated'>): string {
  const parts: string[] = [];
  if (edge.collapsedNetNames.length > 0) {
    parts.push(`Collapsed via ${edge.collapsedNetNames.join(' → ')}`);
  }
  if (edge.chainTruncated) {
    parts.push(`Series chain truncated at ${POWER_TREE_CHAIN_CAP} elements`);
  }
  return parts.join(' · ');
}

export interface PowerTreeResult {
  found: boolean;
  rootLabel: string;
  rootNetId: string | null;
  maxDepth: number;
  nodes: PowerTreeNode[];
  edges: PowerTreeEdge[];
  /** Removed series terminators (what-if); empty/absent as-built. */
  removedTerminators?: PowerTreeRemovedTerminator[];
  liftedTerminators?: PowerTreeLiftedTerminator[];
  note: string;
}

export interface PowerTreeOptions {
  /**
   * When true, traverses through non-V intermediate switching nodes (e.g. SW/LX)
   * so downstream voltage rails remain reachable, while displaying only realistic
   * supply voltage rails containing `V` (plus the root node).
   */
  voltageRailsOnly?: boolean;
  /** Virtually removed (what-if depopulate) components by id or
   *  refDes: no expansion across them, terminator notes emitted,
   *  decap/load counts decrement; copper metrics unchanged. */
  excludedComponentIds?: ReadonlySet<string>;
  /** White-wire what-if jumpers (Stage 3B): pin-to-pin estimated
   *  bridges between rails. Enables pin-island-aware expansion:
   *  a split net only expands from pins on the island actually
   *  reached; unknown island membership marks hops estimated. */
  virtualJumpers?: readonly VirtualJumper[];
  /** Lifted leads (what-if): sever the component from the pad rail,
   *  emit lifted terminator notes, and let lead-side jumpers feed
   *  the component / downstream rails / loads / decaps as estimated
   *  provenance. Island rules apply on the pad side. */
  liftedPins?: readonly LiftedLeadPin[];
}

export function classifyPowerComponentRole(comp: Pick<ConnComponent, 'refDes' | 'pinIds'>): PowerComponentRole {
  const ref = comp.refDes.trim().toUpperCase();
  if (/^(?:L|FB|FL)(?:\d|$)/.test(ref)) return 'inductor/choke';
  if (/^(?:F|FU|PTC|RT)(?:\d|$)/.test(ref)) return 'fuse/protection';
  if (/^(?:D|CR|VR)(?:\d|$)/.test(ref)) return 'diode/rectifier';
  if (/^(?:Q|M|FET)(?:\d|$)/.test(ref)) return 'transistor/switch';
  if (/^(?:R|RN)(?:\d|$)/.test(ref) && comp.pinIds.length <= 8) return 'series-resistor';
  if (/^(?:SW|S|K)(?:\d|$)/.test(ref)) return 'switch/relay';
  if (/^(?:U|IC|REG|PS)(?:\d|$)/.test(ref) && comp.pinIds.length <= 20) return 'regulator/opamp';
  return 'other';
}

export function isPowerPathComponent(comp: Pick<ConnComponent, 'refDes' | 'pinIds'>): boolean {
  const role = classifyPowerComponentRole(comp);
  return role !== 'other';
}

const NON_SUPPLY_V_RE = /(?:^|[^A-Z0-9])(?:LVDS|VSYNC|VCLK|VIDEO|VID|VERT|VALID|VERIFY|DEV|REV|DRV|CONV|SERV|ACTIVE|OVR|OVER|INV|DIV|SENS|SENSE)(?:$|[^A-Z0-9])/i;
const NUMERIC_V_RAIL_RE = /(?:^|[^A-Z0-9])([PN]?[+-]?)(\d+(?:\.\d+)?)V(\d+)?(?:$|[^A-Z0-9])/i;
const NAMED_V_SUPPLY_RE = /(?:^|[^A-Z0-9])(?:VCC|VDD|AVDD|DVDD|PVDD|IOVDD|VDDIO|VBUS|VBAT|VSYS|VCORE|VOUT|VIN|VSUP|VPP|VEE|VREF|VMID|VAUX|VREG|VMAIN|V5|V3|V12|V24|V28)(?:$|[^A-Z0-9])/i;

/**
 * Extracts nominal DC voltage from a rail name when present:
 * e.g. `1.1V` -> `1.1`, `1V1` -> `1.1`, `3.3V_ENET` -> `3.3`, `P3V3` -> `3.3`,
 * `-5V` -> `-5`, `5V` -> `5`, `0V85` -> `0.85`.
 */
export function extractNominalVoltage(name: string): number | null {
  const cleaned = name.trim();
  if (!cleaned) return null;
  const m = NUMERIC_V_RAIL_RE.exec(cleaned);
  if (m) {
    const signStr = (m[1] ?? '').toUpperCase();
    const isNeg = signStr.includes('-') || signStr === 'N';
    const intPart = m[2];
    const fracPart = m[3];
    const val = fracPart !== undefined && !intPart.includes('.')
      ? Number(`${intPart}.${fracPart}`)
      : Number(intPart);
    if (Number.isFinite(val) && Math.abs(val) > 0 && Math.abs(val) <= 1000) {
      return isNeg ? -val : val;
    }
  }
  const named = /(?:^|[^A-Z0-9])V(5|3|12|24|28)(?:$|[^A-Z0-9])/i.exec(cleaned);
  if (named) return Number(named[1]);
  return null;
}

/**
 * Returns true for realistic DC supply voltage rail names containing the letter
 * `V` (e.g. `1.1V`, `1V1`, `5V`, `3.3V_ENET`, `VIN_5V`, `VCC_3V3`, `VDD`, `VBUS`),
 * while excluding obvious non-supply signals that happen to contain `V`.
 */
export function isVoltageSupplyRailName(name: string): boolean {
  const cleaned = name.trim();
  if (!cleaned || !/v/i.test(cleaned)) return false;
  if (NUMERIC_V_RAIL_RE.test(cleaned)) return true;
  if (NON_SUPPLY_V_RE.test(cleaned)) return false;
  return NAMED_V_SUPPLY_RE.test(cleaned);
}

/**
 * Lists all realistic DC supply voltage rail nets in the graph (excluding ground
 * and no-connect), sorted by highest |voltage| first, then fanout, then name.
 */
export function listVoltageSupplyRails(graph: ConnectivityGraph): ConnNet[] {
  return graph.nets
    .filter((n) => n.netClass !== 'ground' && n.netClass !== 'no-connect' && isVoltageSupplyRailName(n.name))
    .sort((a, b) => {
      const va = Math.abs(extractNominalVoltage(a.name) ?? -1);
      const vb = Math.abs(extractNominalVoltage(b.name) ?? -1);
      if (vb !== va) return vb - va;
      if (b.fanout !== a.fanout) return b.fanout - a.fanout;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Picks the most likely primary board input rail: prefers connector-attached
 * voltage supply rails (e.g. `J1 -> 28V/12V/5V`), then highest |voltage|, then
 * highest fanout.
 */
export function findPrimaryPowerInputRail(graph: ConnectivityGraph): ConnNet | null {
  const rails = listVoltageSupplyRails(graph);
  if (rails.length === 0) return null;
  const scored = rails.map((n) => {
    const v = Math.abs(extractNominalVoltage(n.name) ?? 0);
    const hasInToken = /(?:^|[_-])(?:VIN|IN|INPUT|BUS|BAT|MAIN|EXT|PWR)(?:$|[_-])/i.test(n.name);
    const score =
      (n.hasConnector ? 1000 : 0) +
      (hasInToken ? 400 : 0) +
      Math.min(200, v * 10) +
      Math.min(50, n.fanout * 0.5);
    return { net: n, score };
  });
  scored.sort((a, b) => b.score - a.score || a.net.name.localeCompare(b.net.name));
  return scored[0]?.net ?? null;
}

export function formatPowerTreeReport(tree: PowerTreeResult): string {
  if (!tree.found) return `Power tree unavailable for ${tree.rootLabel}: ${tree.note}`;
  const nameById = new Map(tree.nodes.map((n) => [n.netId, n.netName]));
  const incoming = new Map<string, PowerTreeEdge[]>();
  for (const e of tree.edges) {
    const arr = incoming.get(e.toNetId) ?? [];
    arr.push(e);
    incoming.set(e.toNetId, arr);
  }
  const chainWithRoles = (e: PowerTreeEdge): string => [
    ...e.viaComponents.map((c) => `${c.refDes} (${c.role})`),
    ...powerTreeJumperLabels(e)
      .map((label) => `${label} (white-wire what-if jumper, estimated)`),
  ].join(' → ');
  const collapsedSuffix = (e: PowerTreeEdge): string =>
    e.collapsedNetNames.length ? ` (via ${e.collapsedNetNames.join(' → ')})` : '';
  const lines = [`Power Tree from ${tree.rootLabel} (${tree.nodes.length} rails, ${tree.edges.length} hops):`];
  for (const n of tree.nodes) {
    const indent = '  '.repeat(n.depth);
    const edgesIn = incoming.get(n.netId) ?? [];
    // Row detail reads the full chain from incoming edge(s); the node scalar
    // viaComponent* fields are only a legacy fallback when no edge is present.
    const via = edgesIn.length
      ? `via ${edgesIn.map((e) => `${chainWithRoles(e)}${collapsedSuffix(e)}`).join(' | ')} -> `
      : n.viaComponentRef
        ? `via ${n.viaComponentRef} (${n.viaComponentRole}) -> `
        : '';
    const decap = n.decapTotal && n.decapTotal !== n.decapCount
      ? `, ${n.decapCount ?? 0}/${n.decapTotal}C populated`
      : n.decapCount ? `, ${n.decapCount}C` : '';
    const loads = n.loadComponents.length ? ` | loads: ${n.loadComponents.map((l) => l.refDes).join(', ')}` : '';
    const estBadge = n.estimated
      ? ` [estimated${n.viaJumperLabel ? ` via jumper ${n.viaJumperLabel}` : ''}`
        + `${n.islandUnknown ? '; island unknown' : ''}]`
      : '';
    lines.push(`${indent}- ${via}${n.netName} (${n.pinCount} pins, ${n.viaCount} vias${decap}, layers: ${n.layers.join('/') || '?'})${estBadge}${loads}`);
    for (const t of n.removedTerminators ?? []) {
      lines.push(`${indent}  - ~~${t.refDes}~~ Removed (what-if) — downstream unpowered: ${t.downstreamNetNames.join(', ') || 'none'}`);
    }
    for (const t of n.liftedTerminators ?? []) {
      lines.push(`${indent}  - ${t.pinKey} lifted lead (${t.mode}, ${t.labels.join(', ')}) severed from ${t.fromNetName} — downstream not fed from this rail: ${t.downstreamNetNames.join(', ') || 'none'}`);
    }
  }
  for (const e of tree.edges) {
    const from = nameById.get(e.fromNetId) ?? e.fromNetId;
    const to = nameById.get(e.toNetId) ?? e.toNetId;
    const truncated = e.chainTruncated ? ' [chain truncated]' : '';
    lines.push(`  ${from} -[${powerTreeChainLabel(e.viaComponents, undefined, powerTreeJumperLabels(e))}]-> ${to}${collapsedSuffix(e)}${truncated}${e.estimated ? ' [estimated]' : ''}`);
  }
  lines.push(tree.note);
  return lines.join('\n');
}
