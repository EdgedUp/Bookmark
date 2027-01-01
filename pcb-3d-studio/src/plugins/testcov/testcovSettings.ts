/**
 * Test coverage / probe access panel settings + persisted-storage
 * normalization (pure, no React) so App can validate/prune without
 * pulling the lazy panel chunk into the entry bundle. Mirrors
 * pdnSettings.
 */
export interface TestcovThresholds {
  /** Probe target diameter: warn below warn, severe below severe
   *  (ICT targets are typically >= 0.89 mm / 35 mil). */
  targetWarnMm: number;
  targetSevereMm: number;
  /** Edge clearance from probe target to other-net copper /
   *  component bodies on the probe side. */
  clearanceWarnMm: number;
  clearanceSevereMm: number;
  /** Same-side probe center-to-center spacing (75/50 mil ICT). */
  spacingWarnMm: number;
  spacingSevereMm: number;
  /** Probe center to board outline / cutout. */
  edgeWarnMm: number;
  edgeSevereMm: number;
  /** Dedicated+via testable net coverage percent. */
  coverageWarnPct: number;
  coverageSeverePct: number;
  /** Estimated total fixture probe force (newtons). */
  forceWarnN: number;
}

export const TESTCOV_DEFAULT_THRESHOLDS: TestcovThresholds = {
  targetWarnMm: 0.89, targetSevereMm: 0.5,
  clearanceWarnMm: 0.5, clearanceSevereMm: 0.25,
  spacingWarnMm: 1.91, spacingSevereMm: 1.27,
  edgeWarnMm: 3.0, edgeSevereMm: 1.5,
  coverageWarnPct: 90, coverageSeverePct: 70,
  forceWarnN: 2000,
};

export const TESTCOV_THRESHOLD_CAPS: TestcovThresholds = {
  targetWarnMm: 5, targetSevereMm: 5,
  clearanceWarnMm: 10, clearanceSevereMm: 10,
  spacingWarnMm: 25, spacingSevereMm: 25,
  edgeWarnMm: 50, edgeSevereMm: 50,
  coverageWarnPct: 100, coverageSeverePct: 100,
  forceWarnN: 100000,
};

export interface TestcovPanelSettings {
  thresholds: TestcovThresholds;
  groundTags: string;
  powerTags: string;
  signalTags: string;
  criticalTags: string;
}
export const TESTCOV_DEFAULT_SETTINGS: TestcovPanelSettings = {
  thresholds: TESTCOV_DEFAULT_THRESHOLDS,
  groundTags: '', powerTags: '', signalTags: '', criticalTags: '',
};

/** Deep-validate persisted settings (corrupt storage must not crash
 *  the panel or flag everything). */
export function normalizeTestcovSettings(raw: unknown): TestcovPanelSettings {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw))
    ? raw as Record<string, unknown> : {};
  const rawT = (o.thresholds && typeof o.thresholds === 'object')
    ? o.thresholds as Record<string, unknown> : {};
  const thresholds = { ...TESTCOV_DEFAULT_THRESHOLDS };
  for (const k of Object.keys(thresholds) as Array<keyof TestcovThresholds>) {
    const v = rawT[k];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      thresholds[k] = Math.min(v, TESTCOV_THRESHOLD_CAPS[k]);
    }
  }
  // "Below" thresholds: severe must not exceed warn.
  thresholds.targetSevereMm = Math.min(thresholds.targetSevereMm, thresholds.targetWarnMm);
  thresholds.coverageSeverePct = Math.min(
    thresholds.coverageSeverePct, thresholds.coverageWarnPct);
  // "Above" thresholds: severe is the larger distance.
  thresholds.clearanceSevereMm = Math.min(
    thresholds.clearanceSevereMm, thresholds.clearanceWarnMm);
  thresholds.spacingSevereMm = Math.min(
    thresholds.spacingSevereMm, thresholds.spacingWarnMm);
  thresholds.edgeSevereMm = Math.min(thresholds.edgeSevereMm, thresholds.edgeWarnMm);
  const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2000) : '');
  return {
    thresholds,
    groundTags: str(o.groundTags),
    powerTags: str(o.powerTags),
    signalTags: str(o.signalTags),
    criticalTags: str(o.criticalTags),
  };
}

/** Per-board settings record with LRU-style pruning (last 24 boards). */
export function normalizeTestcovSettingsRecord(
  raw: unknown,
): Record<string, TestcovPanelSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k]) => k && k !== '__proto__' && k !== 'constructor');
  const out: Record<string, TestcovPanelSettings> = {};
  for (const [k, v] of entries.slice(-24)) out[k] = normalizeTestcovSettings(v);
  return out;
}

let geoSeq = 0;
const geoIds = new WeakMap<object, number>();
export function testcovStableGeoId(obj: object | null): number {
  if (!obj) return 0;
  let id = geoIds.get(obj);
  if (!id) { geoSeq += 1; id = geoSeq; geoIds.set(obj, id); }
  return id;
}
/** Single source for run/stale signature (App + panel). */
export function testcovRunSignature(args: {
  boardSha256: string | null;
  geometry: object | null;
  settings: TestcovPanelSettings;
  removedRefDes: ReadonlySet<string>;
}): string {
  const s = normalizeTestcovSettings(args.settings);
  return JSON.stringify({
    board: args.boardSha256, geoId: testcovStableGeoId(args.geometry),
    thresholds: s.thresholds, groundTags: s.groundTags,
    powerTags: s.powerTags, signalTags: s.signalTags,
    criticalTags: s.criticalTags,
    removed: [...args.removedRefDes].sort(),
  });
}
