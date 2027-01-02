export type Provenance = 'measured' | 'parsed' | 'inferred' | 'repaired' | 'not-in-file';
export interface TracedValue<T = number> { value: T | null; display: string; provenance: Provenance; confidence: number; source: string; }
export type AudiencePreset = 'design-review' | 'supplier-fab' | 'assembly' | 'executive' | 'full-engineering';
export type DeckThemeId = 'dark-engineering' | 'light-print' | 'hirel-formal';
export interface RedactionOptions { boardName: boolean; netNames: boolean; partNumbers: boolean; refDes: boolean; }
export interface PresentationOptions {
  title: string; subtitle: string; author: string; classification: string; revision: string;
  audience: AudiencePreset; theme: DeckThemeId; redaction: RedactionOptions;
  includedSections: string[] | null; // null = preset default
  dateIso: string;
}
export interface DeckTheme {
  id: DeckThemeId; label: string; bg: string; panel: string; ink: string; muted: string;
  accent: string; accent2: string; warn: string; danger: string; good: string; line: string;
  titleFont: string; bodyFont: string;
}
export const DECK_THEMES: Record<DeckThemeId, DeckTheme> = {
  'dark-engineering': { id: 'dark-engineering', label: 'Dark Engineering', bg: '#0b1220', panel: '#131e33', ink: '#eef4ff', muted: '#9db2d0', accent: '#38bdf8', accent2: '#f59e0b', warn: '#fbbf24', danger: '#f87171', good: '#34d399', line: '#2b3d5c', titleFont: 'Segoe UI, Arial, sans-serif', bodyFont: 'Segoe UI, Arial, sans-serif' },
  'light-print': { id: 'light-print', label: 'Light Print', bg: '#ffffff', panel: '#eef2f7', ink: '#14213a', muted: '#54657f', accent: '#0369a1', accent2: '#b45309', warn: '#b45309', danger: '#b91c1c', good: '#047857', line: '#c3cedd', titleFont: 'Segoe UI, Arial, sans-serif', bodyFont: 'Segoe UI, Arial, sans-serif' },
  'hirel-formal': { id: 'hirel-formal', label: 'Hi-Rel Formal', bg: '#101820', panel: '#1a2531', ink: '#f3ead8', muted: '#b8ad97', accent: '#c9a227', accent2: '#7dd3fc', warn: '#fbbf24', danger: '#f87171', good: '#6ee7b7', line: '#3a4656', titleFont: 'Georgia, Times New Roman, serif', bodyFont: 'Segoe UI, Arial, sans-serif' },
};

export interface Metric { label: string; value: string; sub?: string; provenance?: Provenance; }
export type SlideElement =
  | { kind: 'metrics'; metrics: Metric[] }
  | { kind: 'bullets'; items: string[]; columns?: 1 | 2 }
  | { kind: 'table'; columns: string[]; rows: string[][]; caption?: string; numericCols?: number[] }
  | { kind: 'image'; imageKey: string; caption?: string }
  | { kind: 'svg'; svg: string; caption?: string }
  | { kind: 'bars'; title?: string; bars: Array<{ label: string; value: number; display: string; color?: string }> }
  | { kind: 'callout'; tone: 'info' | 'warn' | 'danger' | 'good'; title: string; text: string }
  | { kind: 'columns'; left: SlideElement[]; right: SlideElement[] };
export interface Slide {
  id: string; section: string; kicker: string; title: string; subtitle?: string;
  elements: SlideElement[]; notes: string; appendix?: boolean;
}
export interface Deck {
  title: string; subtitle: string; author: string; classification: string; revision: string;
  boardLabel: string; dateIso: string; theme: DeckTheme; slides: Slide[];
  images: Record<string, string>; // data URLs (jpeg/png)
  redaction: RedactionOptions; provenance: Array<{ item: string; provenance: Provenance; confidence: number; source: string }>;
}

export interface LayerInfo {
  name: string; function: string; side: string; sequence: number | null;
  thicknessMm: number | null; material: string | null; copperWeightOz: number | null;
  dielectricEr: number | null; isCopper: boolean; featureCount: number; netCount: number;
  copperCoveragePct: number | null; provenance: Provenance;
}
export interface ComponentInfo {
  refDes: string; partNumber: string; packageName: string; side: string; mount: string;
  pinCount: number; x: number | null; y: number | null; rotationDeg: number | null;
  bodyXmm: number | null; bodyYmm: number | null; heightMm: number | null;
  family: string; material: string; kind: string; confidence: number;
}
export interface NetInfo {
  name: string; pinCount: number; classes: string[]; layers: string[];
  copperLengthMm: number | null; viaCount: number; hasTestPoint: boolean;
}
export interface PresentationData {
  boardName: string; boardSha256: string; exportedBy: string | null; functionMode: string | null;
  units: string; lengthMm: TracedValue; widthMm: TracedValue; thicknessMm: TracedValue;
  areaMm2: TracedValue; outline: Array<{ x: number; y: number }>;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  layers: LayerInfo[]; copperLayerCount: number;
  stackupRawTotalMm: number | null; stackupRepairedTotalMm: number | null; stackupRepaired: boolean;
  stackupIssues: string[];
  components: ComponentInfo[]; nets: NetInfo[];
  counts: { components: number; uniqueParts: number; uniquePackages: number; nets: number; pins: number; vias: number; holes: number; pads: number; traces: number; testPoints: number; topSide: number; bottomSide: number };
  drills: { smallestMm: number | null; largestMm: number | null; plated: number; nonPlated: number; spans: Array<{ span: string; count: number }>; maxAspectRatio: number | null };
  mountingHoles: Array<{ x: number; y: number; diameterMm: number }>;
  extremes: { tallest: ComponentInfo | null; largest: ComponentInfo | null; smallest: ComponentInfo | null; mostPins: ComponentInfo | null; topClearanceMm: number | null; bottomClearanceMm: number | null };
  bomTop: Array<{ partNumber: string; packageName: string; qty: number; refDesSample: string }>;
  packageFamilies: Array<{ family: string; count: number }>;
  materials: Array<{ material: string; count: number }>;
  modelCoverage: { summary: string; rows: Array<[string, string]> } | null;
  verifier: { summary: string; conflictCount: number; rows: Array<[string, string]> } | null;
  connectivity: {
    classCounts: Array<{ label: string; count: number }>; topFanout: NetInfo[];
    diffPairs: Array<{ pair: string; lengthDeltaMm: number | null }>;
    buses: Array<{ bus: string; members: number; missing: string }>;
    testPointCoveragePct: number | null; checks: Array<{ severity: string; title: string; detail: string }>;
    powerRails: NetInfo[];
  } | null;
  conformance: { errors: number; warnings: number; infos: number; vendor: string; completeness: Array<{ area: string; present: boolean; detail: string }>; topFindings: string[] } | null;
  drc: {
    violations: number;
    byRule: Array<{ rule: string; count: number }>;
    markers?: Array<{ xMm: number; yMm: number; severity: 'error' | 'warning'; rule: string }>;
  } | null;
  verification?: {
    drc: { run: boolean; errors: number; warnings: number; total: number };
    emc: { run: boolean; score: number | null; severe: number; warning: number; info: number; waived?: number };
    pdn: { run: boolean; score: number | null; severe: number; warning: number; info: number; stale?: boolean; waived?: number };
    testcov: { run: boolean; score: number | null; testablePct: number | null; severe: number; warning: number; info: number; stale?: boolean; waived?: number };
  } | null;
  review: { readiness: number | null; openBySeverity: Array<{ severity: string; count: number }>; checklistPct: number | null; gate: string } | null;
  rework?: {
    modCount: number;
    dnpCount: number;
    passCount: number;
    warnCount: number;
    failCount: number;
    wireSummary: string[];
    svg?: string;
  } | null;
  risks: string[];
  layerArtwork: Record<string, string>; // layer name -> svg
  densitySvg: string; outlineSvg: string; stackupSvg: string; graphSvg: string;
  provenance: Deck['provenance'];
}
export const SECTION_IDS = [
  'title', 'why-ipc2581', 'at-a-glance', 'views-3d', 'mechanical', 'stackup', 'layer-gallery',
  'non-copper', 'census', 'extremes', 'package-tech', 'bom', 'connectivity', 'signals', 'power',
  'readiness', 'review-status', 'risks', 'appendix',
] as const;
export const SECTION_LABELS: Record<string, string> = {
  title: 'Title', 'why-ipc2581': 'Why IPC-2581', 'at-a-glance': 'Board at a Glance', 'views-3d': '3D Views',
  mechanical: 'Mechanical Dimensions', stackup: 'Layer Stackup', 'layer-gallery': 'Layer Gallery',
  'non-copper': 'Mask / Paste / Silk / Drill', census: 'Component Census', extremes: 'Component Extremes',
  'package-tech': 'Package Technology', bom: 'BOM Highlights', connectivity: 'Connectivity',
  signals: 'Signal Inventory', power: 'Power Architecture', readiness: 'Manufacturing Readiness',
  'review-status': 'Review Status', risks: 'Risks & Open Items', appendix: 'Appendix',
};
export function fmtMm(mm: number | null | undefined, digits = 2): string {
  if (mm === null || mm === undefined || !Number.isFinite(mm)) return 'not in file';
  return `${mm.toFixed(digits)} mm (${(mm / 25.4).toFixed(3)} in / ${(mm / 0.0254).toFixed(1)} mil)`;
}
export function fmtMmShort(mm: number | null | undefined, digits = 2): string {
  if (mm === null || mm === undefined || !Number.isFinite(mm)) return '—';
  return `${mm.toFixed(digits)} mm`;
}
export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function escapeXml(s: string): string { return escapeHtml(s); }
