/**
 * EMC panel settings + persisted-storage normalization (pure, no
 * React) so App can validate/prune without pulling the lazy panel
 * chunk into the entry bundle.
 */
export interface EmcThresholds {
  stitchWarnMm: number;
  stitchSevereMm: number;
  highSpeedWarnMm: number;
  highSpeedSevereMm: number;
  edgeGapWarnMm: number;
  edgeGapSevereMm: number;
  connectorWarnMm: number;
  connectorSevereMm: number;
}

export const EMC_DEFAULT_THRESHOLDS: EmcThresholds = {
  stitchWarnMm: 2.54, stitchSevereMm: 5.08,
  highSpeedWarnMm: 1.27, highSpeedSevereMm: 2.54,
  edgeGapWarnMm: 12.7, edgeGapSevereMm: 25.4,
  connectorWarnMm: 2.54, connectorSevereMm: 5.08,
};

export interface EmcPanelSettings {
  thresholds: EmcThresholds;
  highSpeedTags: string;
  groundTags: string;
  powerTags: string;
  signalTags: string;
}
export const EMC_DEFAULT_SETTINGS: EmcPanelSettings = {
  thresholds: EMC_DEFAULT_THRESHOLDS,
  highSpeedTags: '', groundTags: '', powerTags: '', signalTags: '',
};

/** Deep-validate persisted settings: non-string tags / non-finite
 *  thresholds from older or corrupted storage must not crash the
 *  panel (`split` on a number) or flag everything. */
export function normalizeEmcSettings(raw: unknown): EmcPanelSettings {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? raw as Record<string, unknown> : {};
  const rawT = (o.thresholds && typeof o.thresholds === 'object')
    ? o.thresholds as Record<string, unknown> : {};
  const thresholds = { ...EMC_DEFAULT_THRESHOLDS };
  for (const k of Object.keys(thresholds) as Array<keyof EmcThresholds>) {
    const v = rawT[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) thresholds[k] = v;
  }
  thresholds.stitchSevereMm = Math.max(thresholds.stitchSevereMm, thresholds.stitchWarnMm);
  thresholds.highSpeedSevereMm = Math.max(thresholds.highSpeedSevereMm, thresholds.highSpeedWarnMm);
  thresholds.edgeGapSevereMm = Math.max(thresholds.edgeGapSevereMm, thresholds.edgeGapWarnMm);
  thresholds.connectorSevereMm = Math.max(thresholds.connectorSevereMm, thresholds.connectorWarnMm);
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2000) : '');
  return {
    thresholds,
    highSpeedTags: str(o.highSpeedTags),
    groundTags: str(o.groundTags),
    powerTags: str(o.powerTags),
    signalTags: str(o.signalTags),
  };
}

/** Per-board settings record with LRU-style pruning (last 24 boards). */
export function normalizeEmcSettingsRecord(
  raw: unknown,
): Record<string, EmcPanelSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => k && k !== '__proto__' && k !== 'constructor');
  const out: Record<string, EmcPanelSettings> = {};
  for (const [k, v] of entries.slice(-24)) out[k] = normalizeEmcSettings(v);
  return out;
}


/* Net classification (name/tag based) lives here so App can classify
 * jumper endpoints without pulling the audit engine into the entry
 * bundle. emcStitching re-exports these. */
export type EmcNetClass = 'ground' | 'power' | 'high-speed' | 'signal';

const GROUND_RE = /^([a-z]?gnd[a-z]?\d*([_-][a-z0-9]+)*|[a-z]{0,3}vss[a-z0-9]*([_-][a-z0-9]+)*|(earth|chassis|shield)([_-][a-z0-9]+)*|.*[_-]gnd([_-][a-z0-9]+)*|gndref|refgnd|gnd(plane|pwr|power|net|rail)|(?:earth|chassis|shield)gnd|pe([_-]\d+)?|rtn([_-][a-z0-9]+)*|.*[_-](rtn|common)([_-][a-z0-9]+)*|common|0v([_-][a-z0-9]+)*)$/i;
const POWER_RE = /^([+-]?(\d+(\.\d+)?v\d*[a-z]{0,3}|p\d+v\d*|pp\d+v\d*|v\d+v\d*|v\d+p\d+|\d+p\d+v)([_-].*)?|.*[_-][+-]?(\d+(\.\d+)?v\d*[a-z]{0,3}|\d+p\d+v)([_-].*)?|[a-z]{0,4}v(cc|dd|dda|ddd|ddio|ddcore)[a-z0-9]*([_-][a-z0-9]+)*|v(in|out|bus|bat|core|pll|ref|aux|ana|dig|io|reg|sys|tt|ttl|ee|pp|motor|led|fan|drv|gate|boot|heat|pump|pwr|ext|mot|boost)[a-z0-9]*([_-][a-z0-9]+)*|(vreg|ldo)([_-][a-z0-9]+)*|.*[_-](vcc|vdd|vbus|vtt|pwr|vreg|ldo)([_-][a-z0-9]+)*|pwr\d*|power|dcin|dc_in|batt|hvdc|reg_out)$/i;
// clk only as a delimited token (CLK_OUT, SYS_CLK): SCLK/SWCLK are
// not automatically high-speed. rf/ant/eth likewise token-delimited.
// Bare _P/_N is NOT high-speed (RESET_P); diff pairs need a partner.
const HIGHSPEED_RE = /(clock|((^|[_-])(clock|usb|hdmi|displayport|pcie|pci_e|sata|ethernet|rgmii|sgmii|lvds|mipi|(lp|g)?ddr\d*|serdes|thunderbolt)|(^|[_-])(clk|clkin|sysclk|mclk|hclk|pclk|fclk|aclk|eth|rf|ant|tx|rx|dp|dn)\d*([_-]|$)|[_-]clk\d*$|(^|[_-])rf(out|in)([_-]|$|\d)|[_-](dp|dn)$))/i;

export interface EmcNetTags {
  highSpeed?: ReadonlySet<string>;
  ground?: ReadonlySet<string>;
  power?: ReadonlySet<string>;
  signal?: ReadonlySet<string>;
}

const tagPatternCache = new Map<string, RegExp>();
function tagMatches(set: ReadonlySet<string> | undefined, key: string): boolean {
  if (!set?.size) return false;
  if (set.has(key)) return true;
  for (const pat of set) {
    if (!pat.includes('*')) continue;
    let re = tagPatternCache.get(pat);
    if (!re) {
      if (tagPatternCache.size > 512) tagPatternCache.clear();
      re = new RegExp(`^${pat.split('*').map(
        (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      tagPatternCache.set(pat, re);
    }
    if (re.test(key)) return true;
  }
  return false;
}

export function classifyEmcNet(
  name: string,
  tags?: ReadonlySet<string> | EmcNetTags,
): EmcNetClass {
  const rawName = name.trim();
  if (!rawName) return 'signal';
  // Hierarchical names (Sheet1/GND, /GND): classify on last segment.
  const n = rawName.split('/').filter(Boolean).pop() ?? rawName;
  const t: EmcNetTags = tags && typeof (tags as ReadonlySet<string>).has === 'function'
    ? { highSpeed: tags as ReadonlySet<string> } : ((tags as EmcNetTags) ?? {});
  const key = n.toLowerCase();
  const fullKey = rawName.toLowerCase();
  const tagHit = (set?: ReadonlySet<string>) =>
    tagMatches(set, key) || tagMatches(set, fullKey);
  if (tagHit(t.signal)) return 'signal';
  if (tagHit(t.ground)) return 'ground';
  if (tagHit(t.power)) return 'power';
  if (tagHit(t.highSpeed)) return 'high-speed';
  // Sense/enable/status nets are signals even when named after a
  // rail/ground (3V3_EN, GND_SENSE, USB_C_CC1, HDMI_CEC, TX_EN).
  if (/(?:^|[_-])(en|enable|ok|pgood|pg|sense|fb|feedback|adj|mon|det|cec|cc\d*|sbu\d*)$/i.test(n)) {
    return 'signal';
  }
  if (GROUND_RE.test(n)) return 'ground';
  if (POWER_RE.test(n)) return 'power';
  if (HIGHSPEED_RE.test(n)) return 'high-speed';
  return 'signal';
}

