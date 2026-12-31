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

