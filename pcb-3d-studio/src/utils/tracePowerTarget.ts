/**
 * Trace Power target picker (UI Batch 3A) — pure, deterministic.
 *
 * For a selected component, prefer its non-GND power net with the
 * highest parsed nominal voltage; named supplies without a voltage
 * (VCC/VDD/...) rank next; ties break by pin count then name so the
 * choice never depends on pin order. No power net -> the refDes
 * itself (Connectivity roots the tree at the component).
 */

export interface TracePowerPinLike {
  netName: string | null;
}

export interface TracePowerTarget {
  /** Net name to root at, or the refDes fallback. */
  target: string;
  kind: 'net' | 'component';
  /** Parsed nominal voltage when the net name carries one. */
  voltage: number | null;
}

const GROUND_RE =
  /(?:^|[^A-Z0-9])(?:GND|AGND|DGND|PGND|SGND|CGND|EARTH|CHASSIS|VSS|0V|GROUND)(?:$|[^A-Z0-9])/i;
const NAMED_SUPPLY_RE =
  /(?:^|[^A-Z0-9])(?:VCC|VDD|AVDD|DVDD|PVDD|IOVDD|VDDIO|VBUS|VBAT|VSYS|VCORE|VOUT|VIN|VSUP|VPP|VEE|VREF|VMID|VAUX|VREG|VMAIN|PWR|POWER|SUPPLY)(?:$|[^A-Z0-9])/i;
const NON_SUPPLY_RE =
  /(?:^|[^A-Z0-9])(?:LVDS|VSYNC|VCLK|VIDEO|VID|VERT|VALID|VERIFY|DEV|REV|DRV|CONV|SERV|ACTIVE|OVR|OVER|INV|DIV|SENS|SENSE)(?:$|[^A-Z0-9])/i;
// 3.3V / 3V3 / +5V / -12V / P3V3 / N5V / 0V85
const NUMERIC_V_RE =
  /(?:^|[^A-Z0-9])([PN]?[+-]?)(\d+(?:\.\d+)?)V(\d+)?(?:$|[^A-Z0-9])/i;
// V5 / V3 / V12 style named rails
const V_PREFIX_RE = /(?:^|[^A-Z0-9])V(5|3|12|24|28)(?:$|[^A-Z0-9])/i;

export function parseRailVoltage(name: string): number | null {
  const m = NUMERIC_V_RE.exec(name.trim());
  if (m) {
    const sign = (m[1] ?? '').toUpperCase();
    const negative = sign.includes('-') || sign === 'N';
    const value = m[3] !== undefined && !m[2].includes('.')
      ? Number(`${m[2]}.${m[3]}`)
      : Number(m[2]);
    if (Number.isFinite(value) && value > 0 && value <= 1000) {
      return negative ? -value : value;
    }
    return null;
  }
  const named = V_PREFIX_RE.exec(name.trim());
  return named ? Number(named[1]) : null;
}

export function isGroundNetName(name: string): boolean {
  return GROUND_RE.test(name.trim());
}

export function isPowerNetName(name: string): boolean {
  const cleaned = name.trim();
  if (!cleaned || isGroundNetName(cleaned)) return false;
  if (parseRailVoltage(cleaned) !== null) return true;
  if (NON_SUPPLY_RE.test(cleaned)) return false;
  return NAMED_SUPPLY_RE.test(cleaned);
}

export function pickTracePowerTarget(
  refDes: string,
  pins: readonly TracePowerPinLike[],
): TracePowerTarget {
  const byNet = new Map<string, number>();
  for (const pin of pins) {
    const net = pin.netName?.trim();
    if (!net || !isPowerNetName(net)) continue;
    byNet.set(net, (byNet.get(net) ?? 0) + 1);
  }
  const candidates = [...byNet.entries()].map(([net, pinCount]) => ({
    net,
    pinCount,
    voltage: parseRailVoltage(net),
  }));
  candidates.sort((a, b) => {
    const va = a.voltage === null ? -1 : Math.abs(a.voltage);
    const vb = b.voltage === null ? -1 : Math.abs(b.voltage);
    if (vb !== va) return vb - va;
    if (b.pinCount !== a.pinCount) return b.pinCount - a.pinCount;
    return a.net.localeCompare(b.net);
  });
  const best = candidates[0];
  if (!best) return { target: refDes, kind: 'component', voltage: null };
  return { target: best.net, kind: 'net', voltage: best.voltage };
}
