/**
 * Deck builder: turns PresentationData + options into an ordered Deck of
 * slides. Pure TS. Redaction (board / nets / part numbers / refdes) is
 * applied through stable NET-001 / PART-001 / REF-001 mappings everywhere,
 * including free text, speaker notes, and regenerated SVGs.
 */
import {
  DECK_THEMES,
  SECTION_IDS,
  SECTION_LABELS,
  fmtMm,
  fmtMmShort,
  type AudiencePreset,
  type ComponentInfo,
  type Deck,
  type Metric,
  type NetInfo,
  type PresentationData,
  type PresentationOptions,
  type Slide,
  type SlideElement,
} from './types';
import { barChartSvg, densitySvg, drcMapSvg, graphSvg, outlineSvg, placeholderSvg, rethemeSvg, stackupSvg } from './visuals';

export const AUDIENCE_PRESETS: Record<AudiencePreset, { label: string; sections: string[] }> = {
  'design-review': {
    label: 'Design Review',
    sections: [...SECTION_IDS],
  },
  'supplier-fab': {
    label: 'Supplier / Fabrication',
    sections: ['title', 'why-ipc2581', 'at-a-glance', 'mechanical', 'stackup', 'layer-gallery', 'non-copper', 'readiness', 'risks', 'appendix'],
  },
  assembly: {
    label: 'Assembly',
    sections: ['title', 'at-a-glance', 'views-3d', 'mechanical', 'non-copper', 'census', 'extremes', 'package-tech', 'bom', 'readiness', 'risks', 'appendix'],
  },
  executive: {
    label: 'Executive Summary',
    sections: ['title', 'why-ipc2581', 'at-a-glance', 'views-3d', 'census', 'connectivity', 'power', 'readiness', 'risks'],
  },
  'full-engineering': {
    label: 'Full Engineering',
    sections: [...SECTION_IDS],
  },
};

/* ------------------------------------------------------------------ helpers */

const trunc = (s: string, max = 48): string => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s);
const int = (v: number): string => v.toLocaleString('en-US');
const pct = (v: number | null, digits = 0): string => (v === null || !Number.isFinite(v) ? 'not in file' : `${v.toFixed(digits)}%`);
const natural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

class Redactor {
  private readonly netMap = new Map<string, string>();
  private readonly partMap = new Map<string, string>();
  private readonly refMap = new Map<string, string>();
  private readonly replacements: Array<{ re: RegExp; to: string }> = [];
  readonly boardLabel: string;

  constructor(data: PresentationData, private readonly options: PresentationOptions) {
    const r = options.redaction;
    this.boardLabel = r.boardName ? 'REDACTED BOARD' : data.boardName;
    if (r.netNames) data.nets.forEach((n, i) => this.netMap.set(n.name, `NET-${String(i + 1).padStart(3, '0')}`));
    if (r.partNumbers) {
      const parts = [...new Set([
        ...data.components.map((c) => c.partNumber),
        ...data.bomTop.map((b) => b.partNumber),
      ].filter(Boolean))].sort(natural);
      parts.forEach((p, i) => this.partMap.set(p, `PART-${String(i + 1).padStart(3, '0')}`));
    }
    if (r.refDes) {
      const refs = [...new Set(data.components.map((c) => c.refDes).filter(Boolean))].sort(natural);
      refs.forEach((ref, i) => this.refMap.set(ref, `REF-${String(i + 1).padStart(3, '0')}`));
    }
    const pairs: Array<[string, string]> = [];
    if (r.boardName && data.boardName) pairs.push([data.boardName, 'REDACTED BOARD']);
    for (const [from, to] of this.netMap) pairs.push([from, to]);
    for (const [from, to] of this.partMap) pairs.push([from, to]);
    for (const [from, to] of this.refMap) pairs.push([from, to]);
    // Longest first so DATA0 is replaced before DATA can match inside it.
    pairs.sort((a, b) => b[0].length - a[0].length);
    for (const [from, to] of pairs) {
      if (from.length < 2) continue;
      this.replacements.push({ re: new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(from)}(?![A-Za-z0-9_])`, 'g'), to });
    }
  }

  get active(): boolean {
    const r = this.options.redaction;
    return r.boardName || r.netNames || r.partNumbers || r.refDes;
  }

  net(name: string): string { return this.netMap.get(name) ?? name; }
  part(name: string): string { return this.partMap.get(name) ?? name; }
  ref(name: string): string { return this.refMap.get(name) ?? name; }
  refSample(sample: string): string {
    return sample.split(',').map((s) => this.ref(s.trim())).join(', ');
  }
  /** Free-text redaction for bullets, notes, risks, findings, titles. */
  text(s: string): string {
    let out = s;
    for (const { re, to } of this.replacements) out = out.replace(re, to);
    return out;
  }
  netInfo(net: NetInfo): NetInfo {
    return this.options.redaction.netNames ? { ...net, name: this.net(net.name) } : net;
  }
}

interface Ctx {
  data: PresentationData;
  options: PresentationOptions;
  images: Record<string, string>;
  theme: Deck['theme'];
  red: Redactor;
  slides: Slide[];
  seq: number;
}

function redactSlideElement(ctx: Ctx, el: SlideElement): SlideElement {
  switch (el.kind) {
    case 'table':
      return {
        ...el,
        columns: el.columns.map((c) => ctx.red.text(c)),
        rows: el.rows.map((row) => row.map((cell) => ctx.red.text(cell))),
        caption: el.caption ? ctx.red.text(el.caption) : el.caption,
      };
    case 'bullets':
      return { ...el, items: el.items.map((i) => ctx.red.text(i)) };
    case 'callout':
      return { ...el, title: ctx.red.text(el.title), text: ctx.red.text(el.text) };
    case 'metrics':
      return {
        ...el,
        metrics: el.metrics.map((m) => ({
          ...m,
          label: ctx.red.text(m.label),
          value: ctx.red.text(m.value),
          sub: m.sub ? ctx.red.text(m.sub) : m.sub,
        })),
      };
    case 'columns':
      return {
        ...el,
        left: el.left.map((child) => redactSlideElement(ctx, child)),
        right: el.right.map((child) => redactSlideElement(ctx, child)),
      };
    case 'image':
    case 'svg':
      return el.caption ? { ...el, caption: ctx.red.text(el.caption) } : el;
    default:
      return el;
  }
}

function addSlide(ctx: Ctx, section: string, title: string, elements: SlideElement[], notes: string, opts: { subtitle?: string; appendix?: boolean } = {}): void {
  ctx.seq += 1;
  const classification = ctx.options.classification.trim();
  const safeElements = ctx.red.active ? elements.map((el) => redactSlideElement(ctx, el)) : elements;
  ctx.slides.push({
    id: `${section}-${ctx.seq}`,
    section,
    kicker: classification ? `${SECTION_LABELS[section] ?? section} · ${classification}` : (SECTION_LABELS[section] ?? section),
    title: trunc(ctx.red.text(title), 110),
    subtitle: opts.subtitle ? trunc(ctx.red.text(opts.subtitle), 160) : undefined,
    elements: safeElements,
    notes: ctx.red.text(notes),
    appendix: opts.appendix,
  });
}

const bullets = (ctx: Ctx, items: string[], columns?: 1 | 2): SlideElement => ({
  kind: 'bullets',
  items: items.filter(Boolean).slice(0, 10).map((s) => trunc(ctx.red.text(s), 190)),
  columns,
});
const callout = (ctx: Ctx, tone: 'info' | 'warn' | 'danger' | 'good', title: string, text: string): SlideElement => ({
  kind: 'callout', tone, title: trunc(ctx.red.text(title), 90), text: trunc(ctx.red.text(text), 320),
});
const table = (columns: string[], rows: string[][], caption?: string, numericCols?: number[]): SlideElement => ({
  kind: 'table',
  columns,
  rows: rows.map((row) => row.map((cell, i) => trunc(cell, i === 0 ? 56 : 44))),
  caption,
  numericCols,
});

/** Paginated table slides: ~14 rows per slide, "(cont.)" titles. */
function addTableSlides(
  ctx: Ctx, section: string, title: string, columns: string[], rows: string[][],
  opts: { caption?: string; numericCols?: number[]; notes: string; rowsPerSlide?: number; appendix?: boolean; lead?: SlideElement[] },
): void {
  const per = opts.rowsPerSlide ?? 14;
  const chunks: string[][][] = [];
  if (rows.length === 0) chunks.push([]);
  for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
  chunks.forEach((chunk, idx) => {
    const suffix = chunks.length > 1 ? (idx === 0 ? ` (1/${chunks.length})` : ` (cont. ${idx + 1}/${chunks.length})`) : '';
    addSlide(ctx, section, `${title}${suffix}`, [
      ...(idx === 0 ? (opts.lead ?? []) : []),
      table(columns, chunk.length > 0 ? chunk : [['not in file', ...columns.slice(1).map(() => '—')]], opts.caption, opts.numericCols),
    ], opts.notes, { appendix: opts.appendix });
  });
}

function headlineMetrics(ctx: Ctx): Metric[] {
  const d = ctx.data;
  return [
    { label: 'Board size (X × Y)', value: d.lengthMm.value !== null && d.widthMm.value !== null ? `${d.lengthMm.value.toFixed(1)} × ${d.widthMm.value.toFixed(1)} mm` : 'not in file', sub: d.areaMm2.display, provenance: d.lengthMm.provenance },
    { label: 'Thickness', value: fmtMmShort(d.thicknessMm.value, 3), sub: d.thicknessMm.source, provenance: d.thicknessMm.provenance },
    { label: 'Copper layers', value: String(d.copperLayerCount), sub: `${d.layers.length} layers total`, provenance: 'parsed' },
    { label: 'Components', value: int(d.counts.components), sub: `${int(d.counts.uniqueParts)} unique parts · ${int(d.counts.topSide)} top / ${int(d.counts.bottomSide)} bottom` },
    { label: 'Nets / pins', value: `${int(d.counts.nets)} / ${int(d.counts.pins)}`, sub: `${int(d.counts.vias)} vias · ${int(d.counts.testPoints)} test points` },
    { label: 'Function mode', value: d.functionMode ?? 'not in file', sub: d.exportedBy ? `exported by ${d.exportedBy}` : undefined, provenance: d.functionMode ? 'parsed' : 'not-in-file' },
  ];
}

const compLabel = (ctx: Ctx, c: ComponentInfo | null): string =>
  c ? `${ctx.red.ref(c.refDes)} (${trunc(ctx.red.part(c.partNumber || 'no part number'), 30)}, ${trunc(c.packageName || 'no package', 24)})` : 'not in file';

/* ------------------------------------------------------------------ sections */

function sectionTitle(ctx: Ctx): void {
  const d = ctx.data;
  const hero: SlideElement = ctx.images.hero
    ? { kind: 'image', imageKey: 'hero', caption: `${ctx.red.boardLabel} — 3D render` }
    : { kind: 'svg', svg: outlineSvg(d, ctx.theme, { markerId: 'dim-arrow-title', tallestLabel: d.extremes.tallest ? `${ctx.red.ref(d.extremes.tallest.refDes)} tallest ${fmtMmShort(d.extremes.tallest.heightMm)}` : null }), caption: 'Board outline (3D capture unavailable)' };
  const left: SlideElement[] = [{ kind: 'metrics', metrics: headlineMetrics(ctx) }];
  if (ctx.options.classification.trim()) {
    left.push(callout(ctx, 'warn', ctx.options.classification, 'Handle per the classification marking on every slide. Redaction settings for this deck are listed in the appendix.'));
  }
  const elements: SlideElement[] = [{ kind: 'columns', left, right: [hero] }];
  addSlide(ctx, 'title', ctx.options.title || ctx.red.boardLabel, elements,
    `Introduce ${ctx.red.boardLabel}${!ctx.red.active && ctx.options.revision ? ` revision ${ctx.options.revision}` : ''}. ` +
    `Headline: ${d.lengthMm.display} × ${d.widthMm.display}, ${fmtMmShort(d.thicknessMm.value, 3)} thick, ` +
    `${d.copperLayerCount} copper layers, ${int(d.counts.components)} components, ${int(d.counts.nets)} nets. ` +
    `Source file SHA-256 ${ctx.red.active ? 'redacted' : d.boardSha256 ? `${d.boardSha256.slice(0, 16)}…` : 'not recorded'}.`,
    { subtitle: [ctx.options.subtitle, ctx.red.active ? '' : ctx.options.author, !ctx.red.active && ctx.options.revision ? `Rev ${ctx.options.revision}` : '', ctx.options.dateIso.slice(0, 10)].filter(Boolean).join(' · ') || undefined });
}

function sectionWhy(ctx: Ctx): void {
  const d = ctx.data;
  const present = d.conformance?.completeness.filter((c) => c.present).length ?? 0;
  const total = d.conformance?.completeness.length ?? 0;
  addSlide(ctx, 'why-ipc2581', 'Why IPC-2581: one intelligent handoff file', [
    bullets(ctx, [
      'A single XML file carries board geometry, layer stackup, netlist, BOM, placement, and drill data — no Gerber + drill + BOM + centroid reconciliation.',
      'Intelligent data (nets, pins, packages, stackup materials) enables DFM, test-coverage, and assembly checks before fabrication, not after.',
      'Function modes (e.g. FABRICATION, ASSEMBLY, FULL) declare exactly what the file is meant to support; completeness can be checked against the mode.',
      'Open, vendor-neutral standard (IPC-2581, maintained by IPC) — the same file feeds fab, assembly, test, and this review.',
      `This file: function mode ${d.functionMode ?? 'not in file'}, exported by ${d.exportedBy ?? 'unknown'}, ${present}/${total} completeness areas present.`,
      d.stackupRepaired
        ? 'Caution: this export needed stackup repair on import — repaired values are flagged wherever they appear.'
        : 'This export imported without stackup repair.',
    ]),
    callout(ctx, d.functionMode ? 'info' : 'warn', 'What to verify with the supplier',
      'Confirm the supplier consumes IPC-2581 at the declared function mode, and agree which areas (mask, paste, silk, test) they still need as separate outputs.'),
  ], 'Frame the format before the board: the audience should know every number that follows traces back to this one file, with provenance labels (parsed / inferred / repaired / not in file).');
}

function sectionGlance(ctx: Ctx): void {
  const d = ctx.data;
  addSlide(ctx, 'at-a-glance', 'Board at a glance', [
    { kind: 'metrics', metrics: headlineMetrics(ctx) },
    {
      kind: 'columns',
      left: [table(['Item', 'Value'], [
        ['Length (X)', d.lengthMm.display],
        ['Width (Y)', d.widthMm.display],
        ['Thickness', d.thicknessMm.display],
        ['Area', d.areaMm2.display],
        ['Units', d.units],
        ['SHA-256', ctx.red.active ? 'redacted' : d.boardSha256 ? `${d.boardSha256.slice(0, 20)}…` : 'not recorded'],
      ])],
      right: [bullets(ctx, [
        `${int(d.counts.traces)} trace segments, ${int(d.counts.pads)} pads, ${int(d.counts.holes)} holes (${int(d.counts.vias)} vias).`,
        `Tallest part ${compLabel(ctx, d.extremes.tallest)} at ${fmtMmShort(d.extremes.tallest?.heightMm)}.`,
        `Clearance needed: top ${fmtMmShort(d.extremes.topClearanceMm)}, bottom ${fmtMmShort(d.extremes.bottomClearanceMm)}.`,
        d.connectivity ? `Test-point coverage ${pct(d.connectivity.testPointCoveragePct)} of signal nets.` : 'Connectivity data not in file.',
        `${d.risks.length} automated risk item(s) flagged — see Risks section.`,
      ])],
    },
  ], 'One-slide summary. Call out anything marked not in file explicitly; absence is information about the export, not the board.');
}

const VIEW_KEYS: Array<{ key: string; label: string }> = [
  { key: 'iso-top', label: 'Isometric — top' },
  { key: 'iso-bottom', label: 'Isometric — bottom' },
  { key: 'profile', label: 'Profile / side elevation' },
  { key: 'exploded', label: 'Exploded layer view' },
];

function sectionViews(ctx: Ctx): void {
  for (const view of VIEW_KEYS) {
    const has = Boolean(ctx.images[view.key]);
    addSlide(ctx, 'views-3d', view.label, [
      has
        ? { kind: 'image', imageKey: view.key, caption: `${ctx.red.boardLabel} — ${view.label.toLowerCase()}` }
        : { kind: 'svg', svg: placeholderSvg(view.label, 'capture unavailable', ctx.theme), caption: 'capture unavailable — regenerate with the 3D viewer attached' },
    ], has
      ? `Walk the ${view.label.toLowerCase()} view: component height extremes, connector overhang, and keep-outs.`
      : `The ${view.label.toLowerCase()} capture was unavailable for this export; do not present the placeholder as board data.`);
  }
}

function sectionMechanical(ctx: Ctx): void {
  const d = ctx.data;
  addSlide(ctx, 'mechanical', 'Mechanical dimensions', [
    { kind: 'columns',
      left: [{ kind: 'svg', svg: outlineSvg(d, ctx.theme, { markerId: 'dim-arrow-mech', tallestLabel: d.extremes.tallest ? `${ctx.red.ref(d.extremes.tallest.refDes)} tallest ${fmtMmShort(d.extremes.tallest.heightMm)}` : null }), caption: 'Dimensioned outline; green = mounting holes, amber = tallest component' }],
      right: [table(['Dimension', 'Value', 'Provenance'], [
      ['Length (X)', d.lengthMm.display, d.lengthMm.provenance],
      ['Width (Y)', d.widthMm.display, d.widthMm.provenance],
      ['Thickness', d.thicknessMm.display, d.thicknessMm.provenance],
      ['Area', d.areaMm2.display, d.areaMm2.provenance],
      ['Top clearance (max height)', fmtMm(d.extremes.topClearanceMm), 'inferred'],
      ['Bottom clearance (max height)', fmtMm(d.extremes.bottomClearanceMm), 'inferred'],
      ['Mounting holes (non-plated ≥2 mm)', d.mountingHoles.length > 0 ? `${d.mountingHoles.length} × Ø${[...new Set(d.mountingHoles.map((h) => h.diameterMm.toFixed(2)))].join('/Ø')} mm` : 'none identified', 'inferred'],
      ['Smallest / largest drill', `${fmtMmShort(d.drills.smallestMm, 3)} / ${fmtMmShort(d.drills.largestMm, 3)}`, d.drills.smallestMm !== null ? 'parsed' : 'not-in-file'],
      ['Max drill aspect ratio', d.drills.maxAspectRatio !== null ? `${d.drills.maxAspectRatio.toFixed(1)}:1` : 'not in file', 'inferred'],
    ])] },
  ], `Mechanical envelope for enclosure and fixture design. Length/width source: ${d.lengthMm.source}. Mounting-hole identification is a heuristic (large non-plated holes); confirm against the fab drawing.`);
  if (d.mountingHoles.length > 0) {
    addTableSlides(ctx, 'mechanical', 'Mounting hole positions',
      ['#', 'X (mm)', 'Y (mm)', 'Ø (mm)'],
      d.mountingHoles.map((h, i) => [String(i + 1), h.x.toFixed(3), h.y.toFixed(3), h.diameterMm.toFixed(3)]),
      { numericCols: [1, 2, 3], notes: 'Coordinates in board space from the IPC-2581 origin. Confirm datum scheme with the mechanical drawing before tooling.' });
  }
}

const layerRows = (_ctx: Ctx, layers: PresentationData['layers']): string[][] =>
  layers.map((l) => [
    l.sequence !== null ? String(l.sequence) : '—',
    trunc(l.name, 40),
    l.function,
    l.side,
    fmtMmShort(l.thicknessMm, 3),
    trunc(l.material ?? 'not in file', 28),
    l.copperWeightOz !== null ? `${l.copperWeightOz} oz` : '—',
    l.dielectricEr !== null ? String(l.dielectricEr) : '—',
    int(l.featureCount),
    l.copperCoveragePct !== null ? `${l.copperCoveragePct.toFixed(1)}%*` : '—',
  ]);
const LAYER_COLUMNS = ['Seq', 'Layer', 'Function', 'Side', 'Thickness', 'Material', 'Cu', 'Er', 'Features', 'Coverage'];

function sectionStackup(ctx: Ctx): void {
  const d = ctx.data;
  const physical = d.layers.filter((l) => ['SIGNAL', 'PLANE', 'DIELECTRIC', 'SOLDERMASK', 'PASTE'].includes(l.function));
  const docCount = d.layers.length - physical.length;
  const lead: SlideElement[] = [
    { kind: 'svg', svg: stackupSvg(physical.length ? physical : d.layers, ctx.theme), caption: `Physical construction only (${physical.length} layers${docCount ? `; ${docCount} documentation/silk/drill layers in appendix` : ''}). *Coverage inferred (traces+pads ÷ board area; pours undercounted)` },
    { kind: 'metrics', metrics: [
      { label: 'Copper layers', value: String(d.copperLayerCount) },
      { label: 'Total layers', value: String(d.layers.length) },
      { label: 'Thickness', value: fmtMmShort(d.thicknessMm.value, 3), provenance: d.thicknessMm.provenance },
      { label: 'Stackup raw total', value: fmtMmShort(d.stackupRawTotalMm, 3) },
      { label: 'Repaired total', value: fmtMmShort(d.stackupRepairedTotalMm, 3), sub: d.stackupRepaired ? 'repair applied' : 'no repair' },
    ] },
  ];
  if (d.stackupIssues.length > 0) {
    lead.push(callout(ctx, 'warn', 'Stackup sanitizer findings', d.stackupIssues.slice(0, 3).join(' ')));
  }
  addSlide(ctx, 'stackup', physical.length > 16 ? 'Layer stackup — full overview' : 'Layer stackup', lead,
    `Cross-section is drawn to scale with a labelled minimum-height clamp for thin layers. ${d.stackupRepaired ? 'The source stackup was repaired on import; agree the repaired construction with the fabricator before quoting impedance.' : 'No stackup repair was needed.'}`);
  if (physical.length > 16) {
    const mid = Math.ceil(physical.length / 2);
    const halves: Array<[string, typeof physical]> = [
      [`Top half (layers 1–${mid} of ${physical.length})`, physical.slice(0, mid)],
      [`Bottom half (layers ${mid + 1}–${physical.length} of ${physical.length})`, physical.slice(mid)],
    ];
    for (const [label, part] of halves) {
      addSlide(ctx, 'stackup', `Layer stackup — ${label}`, [
        { kind: 'svg', svg: stackupSvg(part, ctx.theme, { compact: false, title: `Stackup cross-section — ${label}` }), caption: 'Detailed view at readable scale; see full overview for whole construction.' },
      ], `${label}: detailed cross-section so layer names/materials stay legible on a ${physical.length}-layer stackup.`);
    }
    const copperOnly = physical.filter((l) => l.isCopper);
    if (copperOnly.length > 0 && copperOnly.length < physical.length) {
      addSlide(ctx, 'stackup', 'Layer stackup — copper (active) layers only', [
        { kind: 'svg', svg: stackupSvg(copperOnly, ctx.theme, { compact: copperOnly.length > 16, title: `Copper layers only (${copperOnly.length})` }), caption: 'Dielectric/mask/paste omitted; spacing not to scale between copper layers.' },
      ], 'Copper-only view for signal/plane assignment review; dielectric thicknesses are in the detail table.');
    }
  }
  addTableSlides(ctx, 'stackup', 'Stackup detail', LAYER_COLUMNS, layerRows(ctx, physical.length ? physical : d.layers), {
    numericCols: [0, 4, 8, 9],
    caption: '*Copper coverage inferred from trace/pad area; plane pours are undercounted.',
    notes: 'Full ordered construction. Thickness/material/Er are parsed where present; not in file means the export omitted them, not that they are zero.',
  });
}

function artworkCaption(svg: string): string {
  const total = /data-total-features="(\d+)"/.exec(svg)?.[1];
  const shown = /data-shown-features="(\d+)"/.exec(svg)?.[1];
  if (total && shown && Number(shown) < Number(total)) {
    return `Artwork sampled: ${int(Number(shown))} of ${int(Number(total))} features shown (cap 4,000 elements)`;
  }
  return total ? `${int(Number(total))} artwork features` : 'Layer artwork';
}

function sectionLayerGallery(ctx: Ctx): void {
  const d = ctx.data;
  const copper = d.layers.filter((l) => l.isCopper);
  if (copper.length === 0) {
    addSlide(ctx, 'layer-gallery', 'Layer gallery', [
      callout(ctx, 'warn', 'No copper layers identified', 'Copper layer artwork is not in file, or layer functions could not be inferred from the export.'),
    ], 'Absence of copper layers usually means a partial function-mode export; confirm with the design owner.');
    return;
  }
  const individual = copper.slice(0, 8);
  const rest = copper.slice(8);
  for (const layer of individual) {
    const rawSvg = d.layerArtwork[layer.name];
    const svg = rawSvg ? rethemeSvg(rawSvg, ctx.theme) : placeholderSvg(layer.name, 'artwork not in file', ctx.theme);
    addSlide(ctx, 'layer-gallery', `Layer ${layer.name} (${layer.function}, ${layer.side})`, [
      { kind: 'svg', svg, caption: artworkCaption(svg) },
      { kind: 'metrics', metrics: [
        { label: 'Features', value: int(layer.featureCount) },
        { label: 'Nets touched', value: int(layer.netCount) },
        { label: 'Copper coverage*', value: pct(layer.copperCoveragePct, 1), provenance: 'inferred' },
        { label: 'Thickness', value: fmtMmShort(layer.thicknessMm, 3) },
        { label: 'Material', value: trunc(layer.material ?? 'not in file', 24) },
      ] },
    ], `${layer.name}: ${int(layer.featureCount)} features across ${int(layer.netCount)} nets. Coverage is inferred and undercounts pours.`);
  }
  for (let i = 0; i < rest.length; i += 2) {
    const group = rest.slice(i, i + 2);
    const cell = (layer: PresentationData['layers'][number]): SlideElement[] => {
      const rawSvg = d.layerArtwork[layer.name];
      const svg = rawSvg ? rethemeSvg(rawSvg, ctx.theme) : placeholderSvg(layer.name, 'artwork not in file', ctx.theme);
      return [
        { kind: 'svg', svg, caption: `${layer.name} · ${artworkCaption(svg)}` },
        { kind: 'metrics', metrics: [
          { label: 'Features', value: int(layer.featureCount) },
          { label: 'Nets', value: int(layer.netCount) },
          { label: 'Coverage*', value: pct(layer.copperCoveragePct, 1), provenance: 'inferred' },
        ] },
      ];
    };
    addSlide(ctx, 'layer-gallery', `Inner copper layers ${group.map((l) => l.name).join(', ')}`, [
      { kind: 'columns', left: cell(group[0]), right: group[1] ? cell(group[1]) : [callout(ctx, 'info', 'Grouped view', 'See appendix for the full layer table.')] },
    ], 'Inner-layer artwork two-up at readable size; feature counts are in the stackup table.');
  }
}

function sectionNonCopper(ctx: Ctx): void {
  const d = ctx.data;
  const nonCopper = d.layers.filter((l) => !l.isCopper);
  const presence = (fn: string): string => {
    const found = d.layers.filter((l) => l.function === fn);
    return found.length > 0 ? found.map((l) => l.name).join(', ') : 'not in file';
  };
  addSlide(ctx, 'non-copper', 'Mask / paste / silk / drill', [
    table(['Layer type', 'In file'], [
      ['Solder mask', trunc(presence('SOLDERMASK'), 70)],
      ['Paste / stencil', trunc(presence('PASTE'), 70)],
      ['Silkscreen / legend', trunc(presence('SILKSCREEN'), 70)],
      ['Dielectric', trunc(presence('DIELECTRIC'), 70)],
      ['Drill', trunc(presence('DRILL'), 70)],
    ]),
    table(['Drill statistic', 'Value'], [
      ['Holes total', int(d.counts.holes)],
      ['Vias (heuristic)', int(d.counts.vias)],
      ['Plated / non-plated', `${int(d.drills.plated)} / ${int(d.drills.nonPlated)}`],
      ['Smallest / largest Ø', `${fmtMmShort(d.drills.smallestMm, 3)} / ${fmtMmShort(d.drills.largestMm, 3)}`],
      ['Max aspect ratio', d.drills.maxAspectRatio !== null ? `${d.drills.maxAspectRatio.toFixed(1)}:1` : 'not in file'],
      ...d.drills.spans.slice(0, 6).map((s) => [`Span ${trunc(s.span, 34)}`, int(s.count)] as [string, string]),
    ]),
  ], 'Non-copper layers decide whether fab and assembly can proceed from this file alone. Missing mask/paste/silk usually means a reduced function-mode export.');
  if (nonCopper.length > 0) {
    addTableSlides(ctx, 'non-copper', 'Non-copper layer detail', LAYER_COLUMNS, layerRows(ctx, nonCopper), {
      numericCols: [0, 4, 8, 9],
      notes: 'Every non-copper layer found in the merged stackup/geometry/viewer layer list, with inferred function where the file was silent.',
    });
  }
}

function countBars(values: string[], cap = 10): Array<{ label: string; value: number; display: string }> {
  const map = new Map<string, number>();
  for (const v of values) map.set(v || 'unknown', (map.get(v || 'unknown') ?? 0) + 1);
  return [...map.entries()].map(([label, value]) => ({ label, value, display: int(value) }))
    .sort((a, b) => b.value - a.value).slice(0, cap);
}

function sectionCensus(ctx: Ctx): void {
  const d = ctx.data;
  addSlide(ctx, 'census', 'Component census', [
    { kind: 'metrics', metrics: headlineMetrics(ctx).slice(3, 5).concat([
      { label: 'Unique packages', value: int(d.counts.uniquePackages) },
      { label: 'Test points', value: int(d.counts.testPoints) },
      { label: 'Pins', value: int(d.counts.pins) },
    ]) },
    {
      kind: 'columns',
      left: [{ kind: 'bars', title: 'By component kind', bars: countBars(d.components.map((c) => c.kind)) }],
      right: [{ kind: 'bars', title: 'By side / mount', bars: countBars(d.components.map((c) => `${c.side} · ${c.mount}`)) }],
    },
  ], 'Kind is inferred from reference-designator prefixes; treat the split as indicative, not a BOM classification.');
  addSlide(ctx, 'census', 'Placement density', [
    { kind: 'svg', svg: densitySvg(d.components, d.bounds, ctx.theme), caption: 'Heat grid of placed component origins over the board bounds' },
    bullets(ctx, [
      `${int(d.counts.topSide)} top-side vs ${int(d.counts.bottomSide)} bottom-side components.`,
      'Hot cells flag rework access, thermal crowding, and fixture probe conflicts.',
      d.components.some((c) => c.x === null) ? `${int(d.components.filter((c) => c.x === null).length)} component(s) have no placement coordinates in file.` : 'Every component carries placement coordinates.',
    ]),
  ], 'Density uses placement origins only; large-body parts can still crowd neighbours outside their origin cell.');
}

function sectionExtremes(ctx: Ctx): void {
  const d = ctx.data;
  const e = d.extremes;
  const row = (label: string, c: ComponentInfo | null, measure: string): string[] => [
    label, c ? ctx.red.ref(c.refDes) : 'not in file',
    c ? trunc(ctx.red.part(c.partNumber || '—'), 34) : '—',
    c ? trunc(c.packageName || '—', 26) : '—',
    c?.side ?? '—', measure,
  ];
  addSlide(ctx, 'extremes', 'Component extremes', [
    table(['Extreme', 'RefDes', 'Part number', 'Package', 'Side', 'Measure'], [
      row('Tallest', e.tallest, fmtMm(e.tallest?.heightMm)),
      row('Largest body', e.largest, e.largest?.bodyXmm && e.largest?.bodyYmm ? `${e.largest.bodyXmm.toFixed(2)} × ${e.largest.bodyYmm.toFixed(2)} mm` : 'not in file'),
      row('Smallest body*', e.smallest, e.smallest?.bodyXmm && e.smallest?.bodyYmm ? `${e.smallest.bodyXmm.toFixed(2)} × ${e.smallest.bodyYmm.toFixed(2)} mm` : 'not in file'),
      row('Most pins', e.mostPins, e.mostPins ? `${int(e.mostPins.pinCount)} pins` : 'not in file'),
    ], '*Smallest excludes test points and mechanical parts when populated alternatives exist.'),
    bullets(ctx, [
      `Enclosure clearance: top ${fmtMm(e.topClearanceMm)}, bottom ${fmtMm(e.bottomClearanceMm)} (max component height per side, before tolerances).`,
      'Heights come from placement data where present, else the package-spec resolver — confirm the tallest part against its datasheet.',
      e.smallest ? `Smallest populated body ${compLabel(ctx, e.smallest)} drives placement/inspection capability.` : 'Body sizes not in file; extremes by size unavailable.',
    ]),
  ], 'Extremes are computed over populated components only. DNP parts are excluded so clearance reflects the as-built board.');
}

function sectionPackageTech(ctx: Ctx): void {
  const d = ctx.data;
  const elements: SlideElement[] = [
    {
      kind: 'columns',
      left: [{ kind: 'svg', svg: barChartSvg(d.packageFamilies.map((f) => ({ label: f.family, value: f.count, display: int(f.count) })), ctx.theme, 'Package families'), caption: 'Decoded package families (populated)' }],
      right: [{ kind: 'bars', title: 'Package materials', bars: d.materials.map((m) => ({ label: m.material, value: m.count, display: int(m.count) })) }],
    },
  ];
  if (d.modelCoverage) {
    elements.push(table(['3D model outcome', 'Count'], d.modelCoverage.rows.map(([a, b]) => [a, b]), d.modelCoverage.summary));
  } else {
    elements.push(callout(ctx, 'info', 'Model coverage not computed', 'Run model diagnostics before export to populate KiCad/procedural/generic coverage.'));
  }
  addSlide(ctx, 'package-tech', 'Package technology', elements,
    'Families/materials come from the package-spec resolver (JEDEC/MIL decode + IPC geometry). Ceramic/metal-lid share is a hi-rel signal worth naming explicitly.');
  if (d.verifier) {
    addTableSlides(ctx, 'package-tech', 'Package verifier findings', ['Package', 'Finding'],
      d.verifier.rows.length > 0 ? d.verifier.rows.map(([a, b]) => [trunc(a, 40), trunc(ctx.red.text(b), 90)]) : [['—', 'No active conflicts']],
      { caption: d.verifier.summary, notes: 'Verifier cross-checks decoded JEDEC/MIL designations against IPC package geometry; conflicts need disposition, not silent acceptance.' });
  }
}

function sectionBom(ctx: Ctx): void {
  const d = ctx.data;
  addTableSlides(ctx, 'bom', 'BOM highlights (top by quantity)', ['Part number', 'Package', 'Qty', 'RefDes (sample)'],
    d.bomTop.slice(0, 28).map((b) => [trunc(ctx.red.part(b.partNumber), 44), trunc(b.packageName, 30), int(b.qty), trunc(ctx.red.refSample(b.refDesSample), 36)]),
    {
      numericCols: [2],
      lead: [{ kind: 'metrics', metrics: [
        { label: 'Components', value: int(d.counts.components) },
        { label: 'Unique parts', value: int(d.counts.uniqueParts) },
        { label: 'Unique packages', value: int(d.counts.uniquePackages) },
        { label: 'Top line qty', value: d.bomTop[0] ? int(d.bomTop[0].qty) : '—' },
      ] }],
      notes: 'Grouped by part number + package over populated components. Full BOM lives in the source file / BOM export, not this deck.',
    });
}

const netRow = (ctx: Ctx, n: NetInfo): string[] => [
  trunc(ctx.red.net(n.name), 40),
  int(n.pinCount),
  trunc(n.classes.join(', '), 26),
  trunc(n.layers.join(', ') || '—', 34),
  n.copperLengthMm !== null ? n.copperLengthMm.toFixed(1) : '—',
  int(n.viaCount),
  n.hasTestPoint ? 'yes' : 'no',
];
const NET_COLUMNS = ['Net', 'Pins', 'Classes', 'Layers', 'Copper mm', 'Vias', 'Test pt'];

function sectionConnectivity(ctx: Ctx): void {
  const d = ctx.data;
  const conn = d.connectivity;
  if (!conn) {
    addSlide(ctx, 'connectivity', 'Connectivity', [
      callout(ctx, 'warn', 'Net data not in file', 'No nets, pin records, or connectivity graph were available for this export.'),
    ], 'Without a netlist this deck cannot speak to signal integrity, power, or test coverage.');
    return;
  }
  addSlide(ctx, 'connectivity', 'Connectivity overview', [
    { kind: 'svg', svg: graphSvg(conn.topFanout.map((n) => ctx.red.netInfo(n)), ctx.theme), caption: 'Hub graph: highest-fanout nets (node size ∝ pins)' },
    { kind: 'bars', title: 'Nets by class', bars: conn.classCounts.map((c) => ({ label: c.label, value: c.count, display: int(c.count) })) },
    { kind: 'metrics', metrics: [
      { label: 'Nets', value: int(d.counts.nets) },
      { label: 'Pins', value: int(d.counts.pins) },
      { label: 'Test coverage', value: pct(conn.testPointCoveragePct), sub: 'signal nets with a test point' },
      { label: 'Diff pairs', value: int(conn.diffPairs.length) },
      { label: 'Buses', value: int(conn.buses.length) },
    ] },
  ], 'Classes are inferred from net-name conventions and connectivity evidence; fanout is pin count per net.');
  addTableSlides(ctx, 'connectivity', 'Highest-fanout nets', NET_COLUMNS, conn.topFanout.map((n) => netRow(ctx, n)), {
    numericCols: [1, 4, 5],
    notes: 'High-fanout nets are usually power/ground or global control; check decoupling and return paths for each.',
  });
  const detail: SlideElement[] = [];
  if (conn.diffPairs.length > 0) {
    detail.push(table(['Differential pair', 'Length Δ (mm)'],
      conn.diffPairs.slice(0, 12).map((p, i) => [
        ctx.options.redaction.netNames ? `DIFF-${String(i + 1).padStart(3, '0')}` : trunc(ctx.red.text(p.pair), 52),
        p.lengthDeltaMm !== null ? p.lengthDeltaMm.toFixed(2) : 'not in file',
      ])));
  }
  if (conn.buses.length > 0) {
    detail.push(table(['Bus', 'Members', 'Missing indices'],
      conn.buses.slice(0, 12).map((b, i) => [ctx.options.redaction.netNames ? `BUS-${String(i + 1).padStart(3, '0')}` : trunc(b.bus, 40), int(b.members), trunc(b.missing, 30)])));
  }
  if (conn.checks.length > 0) {
    detail.push(bullets(ctx, conn.checks.slice(0, 8).map((c) => `${c.severity.toUpperCase()}: ${c.title} — ${c.detail}`)));
  }
  if (detail.length > 0) {
    addSlide(ctx, 'connectivity', 'Pairs, buses & integrity checks', detail,
      'Length deltas use routed copper length from geometry; missing bus indices can be intentional (spares) or a naming slip — disposition each.');
  }
}

function sectionSignals(ctx: Ctx): void {
  const d = ctx.data;
  const byClass = new Map<string, NetInfo[]>();
  for (const net of d.nets) {
    const key = net.classes[0] ?? 'signal';
    const list = byClass.get(key) ?? [];
    list.push(net);
    byClass.set(key, list);
  }
  const rows = [...byClass.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([cls, list]) => [
      cls, int(list.length), int(list.reduce((acc, n) => acc + n.pinCount, 0)),
      trunc(list.slice(0, 4).map((n) => ctx.red.net(n.name)).join(', '), 64),
      pct(list.length > 0 ? (list.filter((n) => n.hasTestPoint).length / list.length) * 100 : null),
    ]);
  addSlide(ctx, 'signals', 'Signal inventory by class', [
    table(['Class', 'Nets', 'Pins', 'Examples', 'Test-pt %'], rows, 'Full net list is paginated in the appendix.'),
    bullets(ctx, [
      `${int(d.nets.filter((n) => n.pinCount === 1).length)} single-pin net(s) — stubs, test access, or missing connections.`,
      `${int(d.nets.filter((n) => n.copperLengthMm === null).length)} net(s) have no routed-length data in file.`,
      'Clock/reset/control classes are name-inferred; confirm against the schematic before timing claims.',
    ]),
  ], 'Grouped inventory for review discussion; the appendix carries every net for the record.');
}

function sectionPower(ctx: Ctx): void {
  const d = ctx.data;
  const rails = d.connectivity?.powerRails ?? [];
  if (rails.length === 0) {
    addSlide(ctx, 'power', 'Power architecture', [
      callout(ctx, 'warn', 'No power/ground rails identified', 'Rail naming may not follow convention, or the netlist is not in file. Confirm rails from the schematic.'),
    ], 'Do not infer a power tree from absence; name the rails explicitly in review.');
    return;
  }
  const powerCount = rails.filter((n) => n.classes.includes('power')).length;
  const gndCount = rails.filter((n) => n.classes.includes('ground')).length;
  const unstitchedCount = rails.filter((n) => n.pinCount >= 6 && (n.viaCount ?? 0) === 0).length;
  const topRails = rails.slice(0, 12).map((n) => ({
    label: ctx.red.net(n.name),
    value: n.pinCount,
    display: `${n.pinCount}p · ${n.viaCount ?? 0}v`,
    color: n.classes.includes('ground') ? '#34d399' : '#f59e0b',
  }));
  addSlide(ctx, 'power', 'Power architecture overview', [
    {
      kind: 'metrics',
      metrics: [
        { label: 'Power rails', value: int(powerCount) },
        { label: 'Ground nets', value: int(gndCount) },
        { label: 'Top rail fanout', value: rails[0] ? int(rails[0].pinCount) : '0', sub: rails[0] ? ctx.red.net(rails[0].name) : '' },
        { label: 'Unstitched (≥6p, 0v)', value: int(unstitchedCount) },
      ],
    },
    ...(unstitchedCount > 0 ? [callout(ctx, 'warn', `${unstitchedCount} high-fanout rail(s) have zero vias`, 'Verify plane connectivity and return-path stitching vias on those rails.')] : []),
    {
      kind: 'svg',
      svg: barChartSvg(topRails, ctx.theme, 'Top power & ground rails (pins · vias)'),
      caption: 'Green = ground nets, Amber = power rails; verify stitching vias on high-fanout rails',
    },
  ], 'Walk each rail from primary input through series regulators/inductors/pass elements to loads and verify return-path stitching.');
  addTableSlides(ctx, 'power', 'Power & ground rails', NET_COLUMNS, rails.map((n) => netRow(ctx, n)), {
    numericCols: [1, 4, 5],
    lead: [bullets(ctx, [
      `${gndCount} ground net(s), ${powerCount} power rail(s) identified by name/connectivity.`,
      'Via counts show layer stitching; a large rail with zero vias deserves a return-path question.',
      'Copper length is routed length, not plane area — plane coverage is in the stackup section (inferred).',
    ])],
    notes: 'Rails sorted by fanout. Walk each rail: source, loads, decoupling proximity, and plane assignment.',
  });
}

function sectionReadiness(ctx: Ctx): void {
  const d = ctx.data;
  const conf = d.conformance;
  const elements: SlideElement[] = [
    { kind: 'metrics', metrics: [
      { label: 'Conformance errors', value: conf ? int(conf.errors) : 'not run' },
      { label: 'Warnings', value: conf ? int(conf.warnings) : 'not run' },
      { label: 'Exporter / vendor', value: trunc(conf?.vendor ?? 'unknown', 26) },
      { label: 'DRC violations', value: d.drc ? int(d.drc.violations) : 'not run' },
      { label: 'Completeness', value: conf ? `${conf.completeness.filter((c) => c.present).length}/${conf.completeness.length} areas` : '—' },
    ] },
  ];
  if (conf) {
    elements.push(table(['Completeness area', 'Present', 'Detail'],
      conf.completeness.map((c) => [c.area, c.present ? 'yes' : 'NOT IN FILE', trunc(c.detail, 52)])));
  }
  if (d.drc && d.drc.byRule.length > 0) {
    const errMarkers = d.drc.markers?.filter((m) => m.severity === 'error').length ?? 0;
    const warnMarkers = d.drc.markers?.filter((m) => m.severity === 'warning').length ?? 0;
    const topRule = d.drc.byRule[0];
    if (topRule) {
      elements.push(
        callout(
          ctx,
          errMarkers > 0 ? 'warn' : 'info',
          `Top DRC rule: ${topRule.rule} (${int(topRule.count)})`,
          d.drc.markers?.length
            ? `Plotted sample: ${errMarkers} error(s), ${warnMarkers} warning(s). Review waived vs. active findings in the DRC panel before fab release.`
            : 'Review waived vs. active findings in the DRC panel before fab release.',
        ),
      );
    }
    elements.push({ kind: 'bars', title: 'DRC violations by rule', bars: d.drc.byRule.map((r) => ({ label: r.rule, value: r.count, display: int(r.count) })) });
  }
  if (d.verification) {
    const v = d.verification;
    elements.push(table(
      ['Audit', 'Status', 'Score', 'Severe / Error', 'Warnings', 'Info', 'Waived'],
      [
        ['DRC / DFM', v.drc.run ? 'run' : 'not run', '—', v.drc.run ? int(v.drc.errors) : '—', v.drc.run ? int(v.drc.warnings) : '—', '—', '—'],
        ['EMC Stitching', v.emc.run ? 'run' : 'not run', v.emc.run && v.emc.score !== null ? `${v.emc.score}/100` : '—', v.emc.run ? int(v.emc.severe) : '—', v.emc.run ? int(v.emc.warning) : '—', v.emc.run ? int(v.emc.info) : '—', v.emc.waived ? int(v.emc.waived) : '0'],
        ['PDN Decoupling', v.pdn.run ? (v.pdn.stale ? 'stale' : 'run') : 'not run', v.pdn.run && v.pdn.score !== null ? `${v.pdn.score}/100` : '—', v.pdn.run ? int(v.pdn.severe) : '—', v.pdn.run ? int(v.pdn.warning) : '—', v.pdn.run ? int(v.pdn.info) : '—', v.pdn.waived ? int(v.pdn.waived) : '0'],
        ['Test Coverage', v.testcov.run ? (v.testcov.stale ? 'stale' : 'run') : 'not run', v.testcov.run && v.testcov.score !== null ? `${v.testcov.score}/100${v.testcov.testablePct !== null ? ` (${v.testcov.testablePct.toFixed(0)}%)` : ''}` : '—', v.testcov.run ? int(v.testcov.severe) : '—', v.testcov.run ? int(v.testcov.warning) : '—', v.testcov.run ? int(v.testcov.info) : '—', v.testcov.waived ? int(v.testcov.waived) : '0'],
      ],
      'Unified verification summary (aggregate counts and scores only).',
    ));
  }
  addSlide(ctx, 'readiness', 'Manufacturing readiness', elements,
    'Readiness here is file readiness: conformance, completeness, and DRC as exported. It does not replace fab DFM or assembly DFA.');
  if (d.drc?.markers && d.drc.markers.length > 0 && d.bounds) {
    addSlide(ctx, 'readiness', 'DRC / DFM spatial violation map', [
      {
        kind: 'svg',
        svg: drcMapSvg(d, d.drc.markers, ctx.theme),
        caption: `Spatial clustering of ${d.drc.markers.length} plotted DRC/DFM finding(s) on board outline`,
      },
    ], 'Inspect dense clusters (e.g. under BGAs or near board edges) for systemic rule vs. footprint issues.');
  }
  if (conf && conf.topFindings.length > 0) {
    addSlide(ctx, 'readiness', 'Top conformance findings', [
      bullets(ctx, conf.topFindings),
      callout(ctx, conf.errors > 0 ? 'danger' : conf.warnings > 0 ? 'warn' : 'good',
        conf.errors > 0 ? 'Errors must be dispositioned' : 'No conformance errors',
        conf.errors > 0
          ? 'Fix at the CAD source or apply reviewed repairs; do not hand-edit the handoff file silently.'
          : 'Warnings/infos still need an owner and a disposition in the review record.'),
    ], 'Findings are ranked by severity then count. Repaired items are labelled repaired wherever their values appear.');
  }
}

function sectionReview(ctx: Ctx): void {
  const review = ctx.data.review;
  if (!review) {
    addSlide(ctx, 'review-status', 'Review status', [
      callout(ctx, 'info', 'No design-review session attached', 'Start or load a review session for this board hash to populate readiness, open findings, checklist progress, and gate status.'),
    ], 'This slide is intentionally present so the review gap is visible in the record, not silently omitted.');
    return;
  }
  addSlide(ctx, 'review-status', 'Review status', [
    { kind: 'metrics', metrics: [
      { label: 'Readiness', value: review.readiness !== null ? `${review.readiness.toFixed(0)}%` : 'not scored' },
      { label: 'Checklist complete', value: pct(review.checklistPct) },
      { label: 'Gate', value: trunc(ctx.red.text(review.gate || 'not set'), 30) },
      { label: 'Open findings', value: int(review.openBySeverity.reduce((acc, s) => acc + s.count, 0)) },
    ] },
    table(['Open finding severity', 'Count'], review.openBySeverity.map((s) => [s.severity, int(s.count)])),
  ], 'Review state is loaded from the saved session for this board; confirm it matches the current revision before gating.');

  const rework = ctx.data.rework;
  const r = ctx.options.redaction;
  const isRedacted = Boolean(r && (r.boardName || r.netNames || r.partNumbers || r.refDes));
  if (rework && rework.modCount > 0) {
    const rwElements: SlideElement[] = [
      {
        kind: 'metrics',
        metrics: [
          { label: 'Total mods', value: int(rework.modCount) },
          { label: 'Removed (DNP)', value: int(rework.dnpCount) },
          { label: 'IPC pass / warn / fail', value: `${rework.passCount} / ${rework.warnCount} / ${rework.failCount}` },
        ],
      },
    ];
    if (isRedacted) {
      rwElements.push({
        kind: 'callout',
        tone: 'warn',
        title: 'Rework diagram and wire details omitted (redaction enabled)',
        text: 'Board-level rework SVG and target/net summaries are suppressed while any redaction flag is active.',
      });
    } else {
      if (rework.svg) {
        rwElements.push({
          kind: 'svg',
          svg: rework.svg,
          caption: 'Planned white-wire routes, staking/bond points, deadbug parts & DNP removals',
        });
      }
      if (rework.wireSummary.length > 0) {
        rwElements.push(bullets(ctx, rework.wireSummary));
      }
    }
    addSlide(
      ctx,
      'review-status',
      'Board modifications & rework plan',
      rwElements,
      'Verify IPC-7711/7721 bend radius, adhesive staking intervals, and DNP pad dressing before QA sign-off.',
    );
  }
}

function sectionRisks(ctx: Ctx): void {
  const d = ctx.data;
  const chunks: string[][] = [];
  for (let i = 0; i < d.risks.length; i += 8) chunks.push(d.risks.slice(i, i + 8));
  if (chunks.length === 0) chunks.push(['No automated risks flagged.']);
  chunks.forEach((chunk, idx) => {
    addSlide(ctx, 'risks', `Risks & open items${chunks.length > 1 ? ` (${idx + 1}/${chunks.length})` : ''}`, [
      bullets(ctx, chunk),
      ...(idx === chunks.length - 1
        ? [callout(ctx, 'info', 'Ownership', 'Assign an owner and due date to each item in the review record; automated flags are starting points, not dispositions.')]
        : []),
    ], 'Risks aggregate stackup repair, conformance, DRC, verifier, connectivity, test coverage, and missing-data flags.');
  });
}

function sectionAppendix(ctx: Ctx): void {
  const d = ctx.data;
  const r = ctx.options.redaction;
  addSlide(ctx, 'appendix', 'Appendix — redaction & provenance notice', [
    bullets(ctx, [
      `Classification: ${ctx.options.classification || 'unmarked'}. Board label ${r.boardName ? 'redacted' : 'shown'}; net names ${r.netNames ? 'replaced with stable NET-001… aliases' : 'shown'}; part numbers ${r.partNumbers ? 'replaced with PART-001… aliases' : 'shown'}; reference designators ${r.refDes ? 'replaced with REF-001… aliases' : 'shown'}.`,
      'Aliases are stable within this deck only; the mapping is not included.',
      'Provenance labels: parsed = read from file, inferred = computed/heuristic, repaired = sanitizer-corrected, not in file = absent from the export.',
      `Source: ${ctx.red.boardLabel}, SHA-256 ${ctx.red.active ? 'redacted' : d.boardSha256 || 'not recorded'}, units ${d.units}, function mode ${d.functionMode ?? 'not in file'}.`,
      'Layer artwork may be sampled to 4,000 elements per layer; sampling is disclosed in each caption.',
    ]),
  ], 'State the redaction posture out loud before sharing the deck outside the review.', { appendix: true });
  addTableSlides(ctx, 'appendix', 'Appendix — full layer table', LAYER_COLUMNS, layerRows(ctx, d.layers), {
    numericCols: [0, 4, 8, 9], appendix: true,
    notes: 'Complete merged layer list for the record.',
  });
  const sortedNets = [...d.nets].sort((a, b) => natural(a.name, b.name));
  addTableSlides(ctx, 'appendix', 'Appendix — full net list', NET_COLUMNS, sortedNets.map((n) => netRow(ctx, n)), {
    numericCols: [1, 4, 5], appendix: true,
    notes: 'Every net in the file, alphabetical. Copper length is routed trace length where geometry exists.',
  });
  const e = d.extremes;
  addSlide(ctx, 'appendix', 'Appendix — extremes & clearances', [
    table(['Item', 'Detail'], [
      ['Tallest', `${compLabel(ctx, e.tallest)} — ${fmtMm(e.tallest?.heightMm)}`],
      ['Largest body', `${compLabel(ctx, e.largest)} — ${e.largest?.bodyXmm && e.largest?.bodyYmm ? `${e.largest.bodyXmm.toFixed(2)} × ${e.largest.bodyYmm.toFixed(2)} mm` : 'not in file'}`],
      ['Smallest body', `${compLabel(ctx, e.smallest)} — ${e.smallest?.bodyXmm && e.smallest?.bodyYmm ? `${e.smallest.bodyXmm.toFixed(2)} × ${e.smallest.bodyYmm.toFixed(2)} mm` : 'not in file'}`],
      ['Most pins', `${compLabel(ctx, e.mostPins)} — ${e.mostPins ? int(e.mostPins.pinCount) : '—'} pins`],
      ['Top clearance', fmtMm(e.topClearanceMm)],
      ['Bottom clearance', fmtMm(e.bottomClearanceMm)],
    ]),
  ], 'Extremes over populated components; see the extremes section for method notes.', { appendix: true });
  addTableSlides(ctx, 'appendix', 'Appendix — provenance', ['Item', 'Provenance', 'Confidence', 'Source'],
    d.provenance.map((p) => [trunc(p.item, 36), p.provenance, `${(p.confidence * 100).toFixed(0)}%`, trunc(ctx.red.text(p.source), 72)]),
    { appendix: true, notes: 'How each headline value was obtained. Low-confidence inferred values should be confirmed before contractual use.' });
}

/* --------------------------------------------------------------------- build */

const SECTION_BUILDERS: Record<string, (ctx: Ctx) => void> = {
  title: sectionTitle,
  'why-ipc2581': sectionWhy,
  'at-a-glance': sectionGlance,
  'views-3d': sectionViews,
  mechanical: sectionMechanical,
  stackup: sectionStackup,
  'layer-gallery': sectionLayerGallery,
  'non-copper': sectionNonCopper,
  census: sectionCensus,
  extremes: sectionExtremes,
  'package-tech': sectionPackageTech,
  bom: sectionBom,
  connectivity: sectionConnectivity,
  signals: sectionSignals,
  power: sectionPower,
  readiness: sectionReadiness,
  'review-status': sectionReview,
  risks: sectionRisks,
  appendix: sectionAppendix,
};

export function buildDeck(
  data: PresentationData,
  options: PresentationOptions,
  images: Record<string, string> = {},
): Deck {
  const preset = AUDIENCE_PRESETS[options.audience] ?? AUDIENCE_PRESETS['full-engineering'];
  const requested = options.includedSections ?? preset.sections;
  const sections = [...new Set(requested)].filter((s) => SECTION_IDS.includes(s as typeof SECTION_IDS[number]));
  const red = new Redactor(data, options);
  const ctx: Ctx = {
    data, options, images, theme: DECK_THEMES[options.theme] ?? DECK_THEMES['dark-engineering'],
    red, slides: [], seq: 0,
  };
  for (const section of sections) SECTION_BUILDERS[section]?.(ctx);
  const r = options.redaction;
  const isRedacted = Boolean(r && (r.boardName || r.netNames || r.partNumbers || r.refDes));
  const scrubSha = (s: string) => s.replace(/\b[0-9a-f]{16,64}\b/gi, '[redacted-sha]');
  return {
    title: red.text(options.title || red.boardLabel),
    subtitle: red.text(options.subtitle),
    author: isRedacted ? '' : options.author,
    classification: options.classification,
    revision: isRedacted ? '' : options.revision,
    boardLabel: red.boardLabel,
    dateIso: options.dateIso,
    theme: ctx.theme,
    slides: ctx.slides,
    images: isRedacted ? {} : images,
    redaction: options.redaction,
    provenance: data.provenance.map((p) => ({
      ...p,
      item: isRedacted ? scrubSha(red.text(p.item)) : red.text(p.item),
      source: isRedacted ? scrubSha(red.text(p.source)) : red.text(p.source),
    })),
  };
}
