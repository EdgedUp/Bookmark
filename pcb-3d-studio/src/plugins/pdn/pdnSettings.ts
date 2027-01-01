/**
 * PDN decoupling panel settings + persisted-storage normalization
 * (pure, no React) so App can validate/prune without pulling the
 * lazy panel chunk into the entry bundle. Mirrors emcSettings.
 */
export interface PdnThresholds {
  /** Load power pin to nearest decap power pad. */
  capWarnMm: number;
  capSevereMm: number;
  /** Estimated mounting loop inductance (load->cap->ground). */
  loopWarnNh: number;
  loopSevereNh: number;
  /** Decap ground pad to nearest ground via/pad (same ground net). */
  returnWarnMm: number;
  returnSevereMm: number;
  /** Minimum decaps per load on a rail before coverage warns. */
  minCapsPerLoad: number;
}

export const PDN_DEFAULT_THRESHOLDS: PdnThresholds = {
  capWarnMm: 5, capSevereMm: 10,
  loopWarnNh: 5, loopSevereNh: 10,
  returnWarnMm: 2.54, returnSevereMm: 5.08,
  minCapsPerLoad: 0.5,
};

/** Sane upper bounds: corrupt/typo settings must not silently
 *  disable the audit (e.g. capWarnMm=1e9 scoring every board 100). */
export const PDN_THRESHOLD_CAPS: PdnThresholds = {
  capWarnMm: 100, capSevereMm: 200,
  loopWarnNh: 100, loopSevereNh: 200,
  returnWarnMm: 50, returnSevereMm: 100,
  minCapsPerLoad: 10,
};

export interface PdnPanelSettings {
  thresholds: PdnThresholds;
  groundTags: string;
  powerTags: string;
  signalTags: string;
}
export const PDN_DEFAULT_SETTINGS: PdnPanelSettings = {
  thresholds: PDN_DEFAULT_THRESHOLDS,
  groundTags: '', powerTags: '', signalTags: '',
};

/** Deep-validate persisted settings (corrupt storage must not crash
 *  the panel or flag everything). */
export function normalizePdnSettings(raw: unknown): PdnPanelSettings {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? raw as Record<string, unknown> : {};
  const rawT = (o.thresholds && typeof o.thresholds === 'object')
    ? o.thresholds as Record<string, unknown> : {};
  const thresholds = { ...PDN_DEFAULT_THRESHOLDS };
  for (const k of Object.keys(thresholds) as Array<keyof PdnThresholds>) {
    const v = rawT[k];
    if (typeof v === 'number' && Number.isFinite(v)
      && (v > 0 || (v === 0 && k === 'minCapsPerLoad'))) {
      thresholds[k] = Math.min(v, PDN_THRESHOLD_CAPS[k]);
    }
  }
  thresholds.capSevereMm = Math.max(thresholds.capSevereMm, thresholds.capWarnMm);
  thresholds.loopSevereNh = Math.max(thresholds.loopSevereNh, thresholds.loopWarnNh);
  thresholds.returnSevereMm = Math.max(thresholds.returnSevereMm, thresholds.returnWarnMm);
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2000) : '');
  return {
    thresholds,
    groundTags: str(o.groundTags),
    powerTags: str(o.powerTags),
    signalTags: str(o.signalTags),
  };
}

/** Per-board settings record with LRU-style pruning (last 24 boards). */
export function normalizePdnSettingsRecord(
  raw: unknown,
): Record<string, PdnPanelSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => k && k !== '__proto__' && k !== 'constructor');
  const out: Record<string, PdnPanelSettings> = {};
  for (const [k, v] of entries.slice(-24)) out[k] = normalizePdnSettings(v);
  return out;
}

let geoSeq = 0;
const geoIds = new WeakMap<object, number>();
export function pdnStableGeoId(obj: object | null): number {
  if (!obj) return 0;
  let id = geoIds.get(obj);
  if (!id) { geoSeq += 1; id = geoSeq; geoIds.set(obj, id); }
  return id;
}
/** Single source for run/stale signature (App + panel). */
export function pdnRunSignature(args: {
  boardSha256: string | null;
  geometry: object | null;
  settings: PdnPanelSettings;
  removedRefDes: ReadonlySet<string>;
}): string {
  const s = normalizePdnSettings(args.settings);
  return JSON.stringify({
    board: args.boardSha256, geoId: pdnStableGeoId(args.geometry),
    thresholds: s.thresholds, groundTags: s.groundTags,
    powerTags: s.powerTags, signalTags: s.signalTags,
    removed: [...args.removedRefDes].sort(),
  });
}
