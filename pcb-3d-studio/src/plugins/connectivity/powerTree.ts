import type { ConnComponent, ConnNet, ConnectivityGraph, NetClass } from './connectivity';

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
  decapCount?: number;
  layers: string[];
  viaCount: number;
  copperLengthMm: number;
  childrenNetIds: string[];
  loadComponents: Array<{ id: string; refDes: string; partNumber: string; pinCount: number }>;
}

export interface PowerTreeEdge {
  fromNetId: string;
  toNetId: string;
  componentId: string;
  refDes: string;
  partNumber: string;
  role: PowerComponentRole;
}

export interface PowerTreeResult {
  found: boolean;
  rootLabel: string;
  rootNetId: string | null;
  maxDepth: number;
  nodes: PowerTreeNode[];
  edges: PowerTreeEdge[];
  note: string;
}

export interface PowerTreeOptions {
  /**
   * When true, traverses through non-V intermediate switching nodes (e.g. SW/LX)
   * so downstream voltage rails remain reachable, while displaying only realistic
   * supply voltage rails containing `V` (plus the root node).
   */
  voltageRailsOnly?: boolean;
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
  const lines = [`Power Tree from ${tree.rootLabel} (${tree.nodes.length} rails, ${tree.edges.length} hops):`];
  for (const n of tree.nodes) {
    const indent = '  '.repeat(n.depth);
    const via = n.viaComponentRef ? `via ${n.viaComponentRef} (${n.viaComponentRole}) -> ` : '';
    const decap = n.decapCount ? `, ${n.decapCount}C` : '';
    const loads = n.loadComponents.length ? ` | loads: ${n.loadComponents.map((l) => l.refDes).join(', ')}` : '';
    lines.push(`${indent}- ${via}${n.netName} (${n.pinCount} pins, ${n.viaCount} vias${decap}, layers: ${n.layers.join('/') || '?'})${loads}`);
  }
  lines.push(tree.note);
  return lines.join('\n');
}
