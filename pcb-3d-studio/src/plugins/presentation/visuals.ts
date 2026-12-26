/**
 * Pure SVG string generators for the presentation deck.
 * No DOM, no external references; every label is XML-escaped.
 */
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import {
  escapeXml,
  fmtMm,
  fmtMmShort,
  type ComponentInfo,
  type DeckTheme,
  type LayerInfo,
  type NetInfo,
  type PresentationData,
} from './types';

export interface SvgPalette {
  bg: string; panel: string; ink: string; muted: string; accent: string; accent2: string;
  warn: string; danger: string; good: string; line: string; copper: string; dielectric: string;
}

export const DEFAULT_SVG_PALETTE: SvgPalette = {
  bg: '#0b1220', panel: '#131e33', ink: '#e8eef7', muted: '#94a3b8', accent: '#38bdf8',
  accent2: '#f59e0b', warn: '#fbbf24', danger: '#f87171', good: '#34d399', line: '#475569',
  copper: '#d97706', dielectric: '#365314',
};

export function resolvePalette(theme?: DeckTheme | Partial<SvgPalette> | null): SvgPalette {
  if (!theme) return DEFAULT_SVG_PALETTE;
  const t = theme as Partial<SvgPalette> & Partial<DeckTheme>;
  return {
    ...DEFAULT_SVG_PALETTE,
    ...(t.bg ? { bg: t.bg } : {}),
    ...(t.panel ? { panel: t.panel } : {}),
    ...(t.ink ? { ink: t.ink } : {}),
    ...(t.muted ? { muted: t.muted } : {}),
    ...(t.accent ? { accent: t.accent } : {}),
    ...(t.accent2 ? { accent2: t.accent2 } : {}),
    ...(t.warn ? { warn: t.warn } : {}),
    ...(t.danger ? { danger: t.danger } : {}),
    ...(t.good ? { good: t.good } : {}),
    ...(t.line ? { line: t.line } : {}),
    ...('copper' in t && t.copper ? { copper: t.copper } : {}),
    ...('dielectric' in t && t.dielectric ? { dielectric: t.dielectric } : {}),
  };
}

export function rethemeSvg(svg: string, theme?: DeckTheme | Partial<SvgPalette> | null): string {
  if (!svg || !theme) return svg;
  const target = resolvePalette(theme);
  const map = new Map<string, string>();
  for (const key of Object.keys(DEFAULT_SVG_PALETTE) as Array<keyof SvgPalette>) {
    const from = DEFAULT_SVG_PALETTE[key].toLowerCase();
    const to = target[key];
    if (from !== to.toLowerCase()) map.set(from, to);
  }
  if (map.size === 0) return svg;
  return svg.replace(/#[0-9a-fA-F]{6}\b/g, (hex) => map.get(hex.toLowerCase()) ?? hex);
}

function hashMarkerId(seed: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const esc = escapeXml;
const n1 = (v: number): string => (Math.round(v * 10) / 10).toString();
const trunc = (s: string, max: number): string => (s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s);

function wrap(w: number, h: number, title: string, body: string, attrs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"${attrs}><title>${esc(title)}</title>${body}</svg>`;
}

export function placeholderSvg(label: string, caption: string, theme?: DeckTheme | Partial<SvgPalette> | null): string {
  const p = resolvePalette(theme);
  const body =
    `<rect x="8" y="8" width="884" height="504" rx="14" fill="${p.panel}" stroke="${p.line}" stroke-dasharray="8 6"/>` +
    `<text x="450" y="245" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="30" fill="${p.ink}">${esc(trunc(label, 60))}</text>` +
    `<text x="450" y="288" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="19" fill="${p.muted}">${esc(trunc(caption, 90))}</text>`;
  return wrap(900, 520, label, body);
}

/* ------------------------------------------------------------------ stackup */

function layerColor(layer: LayerInfo, p: SvgPalette): string {
  const f = layer.function.toUpperCase();
  if (layer.isCopper || f.includes('SIGNAL') || f.includes('PLANE') || f.includes('COPPER')) return p.copper;
  if (f.includes('DIEL') || f.includes('CORE') || f.includes('PREPREG')) return p.dielectric;
  if (f.includes('MASK')) return '#166534';
  if (f.includes('PASTE')) return '#9ca3af';
  if (f.includes('SILK') || f.includes('LEGEND')) return '#e5e7eb';
  if (f.includes('DRILL')) return p.danger;
  return p.panel;
}

/** To-scale stackup cross-section; thin layers get a labelled minimum-height clamp. */
export function stackupSvg(
  layers: readonly LayerInfo[],
  theme?: DeckTheme | Partial<SvgPalette> | null,
  opts?: { compact?: boolean; title?: string },
): string {
  const compact = opts?.compact ?? layers.length > 16;
  const p = resolvePalette(theme);
  if (layers.length === 0) return placeholderSvg('Layer stackup', 'No stackup layers in file', p);
  const known = layers.map((l) => l.thicknessMm).filter((v): v is number => v !== null && v > 0);
  const total = known.reduce((a, b) => a + b, 0);
  const targetH = 460;
  const scale = total > 0 ? targetH / total : 0;
  const MIN_H = compact ? 13 : 24;
  const MAX_H = compact ? 48 : 110;
  let clamped = false;
  const heights = layers.map((l) => {
    if (l.thicknessMm === null || l.thicknessMm <= 0 || scale === 0) { clamped = true; return compact ? 13 : 16; }
    const h = l.thicknessMm * scale;
    if (h < MIN_H || h > MAX_H) clamped = true;
    return Math.min(MAX_H, Math.max(MIN_H, h));
  });
  const bodyH = heights.reduce((a, b) => a + b, 0);
  const H = Math.ceil(bodyH + 92);
  const x0 = 36;
  const x1 = 480;
  let y = 46;
  const parts: string[] = [
    `<text x="${x0}" y="28" font-family="Segoe UI, Arial, sans-serif" font-size="19" font-weight="600" fill="${p.ink}">${esc(opts?.title ?? 'Stackup cross-section (top → bottom)')}</text>`,
  ];
  layers.forEach((layer, i) => {
    const h = heights[i];
    const fill = layerColor(layer, p);
    const dash = layer.thicknessMm === null ? ' stroke-dasharray="5 4"' : '';
    parts.push(
      `<rect x="${x0}" y="${n1(y)}" width="${x1 - x0}" height="${n1(Math.max(2, h - 1))}" fill="${fill}" fill-opacity="${layer.isCopper ? 0.95 : 0.75}" stroke="${p.line}"${dash}/>`,
    );
    const thick = layer.thicknessMm === null ? 'thickness not in file' : fmtMmShort(layer.thicknessMm, 3);
    const extra = [
      layer.material ? trunc(layer.material, 26) : '',
      layer.copperWeightOz !== null ? `${layer.copperWeightOz} oz Cu` : '',
      layer.dielectricEr !== null ? `Er ${layer.dielectricEr}` : '',
    ].filter(Boolean).join(' · ');
    if (h < 36) {
      parts.push(`<text x="${x1 + 16}" y="${n1(y + h / 2 + 5)}" font-family="Segoe UI, Arial, sans-serif" font-size="${compact ? 12 : 15}" fill="${p.ink}">${esc(trunc(layer.name, 30))} <tspan fill="${p.muted}">(${esc(trunc(layer.function, 14))}) ${esc(thick)}${extra && !compact ? ` · ${esc(trunc(extra, 20))}` : ''}</tspan></text>`);
    } else {
      parts.push(
        `<text x="${x1 + 16}" y="${n1(y + h / 2 - 2)}" font-family="Segoe UI, Arial, sans-serif" font-size="15" fill="${p.ink}">${esc(trunc(layer.name, 34))} <tspan fill="${p.muted}">(${esc(trunc(layer.function, 18))})</tspan></text>`,
        `<text x="${x1 + 16}" y="${n1(y + h / 2 + 15)}" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${p.muted}">${esc(thick)}${extra ? ` · ${esc(extra)}` : ''}</text>`,
      );
    }
    y += h;
  });
  const note = total > 0
    ? `Drawn to scale from parsed thicknesses${clamped ? `; layers thinner than ${MIN_H}px are clamped to a minimum height for legibility` : ''}. Total of known layers: ${fmtMm(total, 3)}.`
    : 'Layer thicknesses not in file; equal-height schematic only.';
  parts.push(`<text x="${x0}" y="${H - 18}" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${p.muted}">${esc(note)}</text>`);
  return wrap(980, H, 'Layer stackup cross-section', parts.join(''));
}

/* ------------------------------------------------------------- layer artwork */

export const ARTWORK_ELEMENT_CAP = 4000;

interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

function fitTransformRect(bounds: Bounds, rx: number, ry: number, rw: number, rh: number) {
  const bw = Math.max(1e-6, bounds.maxX - bounds.minX);
  const bh = Math.max(1e-6, bounds.maxY - bounds.minY);
  const s = Math.min(rw / bw, rh / bh);
  const ox = rx + (rw - bw * s) / 2;
  const oy = ry + (rh - bh * s) / 2;
  return {
    s,
    x: (v: number) => ox + (v - bounds.minX) * s,
    y: (v: number) => oy + (bounds.maxY - v) * s,
  };
}

function sampleStride(total: number, cap: number): number {
  return total <= cap ? 1 : Math.ceil(total / cap);
}

/**
 * Copper artwork for one layer, sampled to at most ARTWORK_ELEMENT_CAP
 * elements. The svg carries data-total-features / data-shown-features so the
 * deck caption can disclose sampling.
 */
export function layerArtworkSvg(
  layerName: string,
  geometry: IpcBoardGeometry | null | undefined,
  bounds: Bounds | null | undefined,
  theme?: DeckTheme | Partial<SvgPalette> | null,
): string {
  const p = resolvePalette(theme);
  const title = `Layer artwork: ${layerName}`;
  if (!geometry || !bounds) return placeholderSvg(title, 'Artwork geometry not in file', p);
  const key = layerName.trim().toLowerCase();
  const traces = geometry.traces.filter((t) => t.layerName.trim().toLowerCase() === key);
  const pads = geometry.pads.filter((pd) => pd.layerName.trim().toLowerCase() === key);
  const polygons = (geometry.polygons ?? []).filter((pg) => pg.layerName.trim().toLowerCase() === key && pg.points.length >= 3);
  const total = traces.length + pads.length + polygons.length;
  const W = 900;
  const H = 620;
  const tr = fitTransformRect(bounds, 32, 24, W - 64, H - 68);
  const parts: string[] = [
    `<rect x="${n1(tr.x(bounds.minX))}" y="${n1(tr.y(bounds.maxY))}" width="${n1((bounds.maxX - bounds.minX) * tr.s)}" height="${n1((bounds.maxY - bounds.minY) * tr.s)}" fill="${p.panel}" fill-opacity="0.55" stroke="${p.line}"/>`,
  ];
  if (geometry.profileOutline.length >= 3) {
    const pts = geometry.profileOutline.map((pt) => `${n1(tr.x(pt.x))},${n1(tr.y(pt.y))}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="none" stroke="${p.accent}" stroke-width="1.6"/>`);
  }
  const polyCap = Math.min(polygons.length, 300);
  const pPolyStride = sampleStride(polygons.length, Math.max(1, polyCap));
  let shownPolys = 0;
  for (let i = 0; i < polygons.length && shownPolys < polyCap; i += pPolyStride) {
    const pg = polygons[i];
    const pts = pg.points.map((pt) => `${n1(tr.x(pt.x))},${n1(tr.y(pt.y))}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="${p.copper}" fill-opacity="0.28" stroke="${p.copper}" stroke-width="0.6" stroke-opacity="0.45"/>`);
    shownPolys += 1;
  }
  const remainingCap = Math.max(0, ARTWORK_ELEMENT_CAP - shownPolys);
  const traceCap = Math.max(0, Math.min(traces.length, Math.floor(remainingCap * 0.75)));
  const padCap = Math.max(0, Math.min(pads.length, remainingCap - traceCap));
  const tStride = sampleStride(traces.length, Math.max(1, traceCap));
  const pStride = sampleStride(pads.length, Math.max(1, padCap));
  let shown = shownPolys;
  for (let i = 0; i < traces.length && (shown - shownPolys) < traceCap; i += tStride) {
    const t = traces[i];
    const wdt = Math.min(7, Math.max(0.7, t.widthMm * tr.s));
    parts.push(`<line x1="${n1(tr.x(t.x1))}" y1="${n1(tr.y(t.y1))}" x2="${n1(tr.x(t.x2))}" y2="${n1(tr.y(t.y2))}" stroke="${p.copper}" stroke-width="${n1(wdt)}" stroke-linecap="round" stroke-opacity="0.9"/>`);
    shown += 1;
  }
  let shownPads = 0;
  for (let i = 0; i < pads.length && shownPads < padCap; i += pStride) {
    const pd = pads[i];
    const cx = tr.x(pd.x);
    const cy = tr.y(pd.y);
    if (pd.diameterMm > 0 && pd.widthMm <= 0) {
      parts.push(`<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(Math.max(1.2, (pd.diameterMm / 2) * tr.s))}" fill="${p.accent2}" fill-opacity="0.85"/>`);
    } else {
      const wdt = Math.max(1.6, (pd.widthMm || pd.diameterMm || 0.4) * tr.s);
      const hgt = Math.max(1.6, (pd.heightMm || pd.diameterMm || 0.4) * tr.s);
      parts.push(`<rect x="${n1(cx - wdt / 2)}" y="${n1(cy - hgt / 2)}" width="${n1(wdt)}" height="${n1(hgt)}" fill="${p.accent2}" fill-opacity="0.85"/>`);
    }
    shownPads += 1;
  }
  shown += shownPads;
  if (total === 0) {
    parts.push(`<text x="450" y="300" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="${p.muted}">No trace/pad/pour features in file for this layer</text>`);
  }
  parts.push(`<text x="32" y="${H - 14}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="${p.muted}">${esc(trunc(layerName, 44))} · ${total.toLocaleString()} features${shown < total ? ` · sampled to ${shown.toLocaleString()} shown` : ''}</text>`);
  return wrap(W, H, title, parts.join(''), ` data-total-features="${total}" data-shown-features="${shown}"`);
}

/* ------------------------------------------------------------------ density */

export function densitySvg(
  components: readonly ComponentInfo[],
  bounds: Bounds | null | undefined,
  theme?: DeckTheme | Partial<SvgPalette> | null,
): string {
  const p = resolvePalette(theme);
  const placed = components.filter((c) => c.x !== null && c.y !== null);
  if (!bounds || placed.length === 0) return placeholderSvg('Component density', 'Placement coordinates not in file', p);
  const W = 900;
  const H = 600;
  const cols = 24;
  const rows = 16;
  const grid = new Array<number>(cols * rows).fill(0);
  const bw = Math.max(1e-6, bounds.maxX - bounds.minX);
  const bh = Math.max(1e-6, bounds.maxY - bounds.minY);
  for (const c of placed) {
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((((c.x as number) - bounds.minX) / bw) * cols)));
    const cy = Math.min(rows - 1, Math.max(0, Math.floor((((c.y as number) - bounds.minY) / bh) * rows)));
    grid[cy * cols + cx] += 1;
  }
  const max = Math.max(1, ...grid);
  const tr = fitTransformRect(bounds, 32, 22, W - 64, H - 64);
  const cellW = (bw * tr.s) / cols;
  const cellH = (bh * tr.s) / rows;
  const parts: string[] = [
    `<rect x="${n1(tr.x(bounds.minX))}" y="${n1(tr.y(bounds.maxY))}" width="${n1(bw * tr.s)}" height="${n1(bh * tr.s)}" fill="${p.panel}" fill-opacity="0.5" stroke="${p.line}"/>`,
  ];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const v = grid[r * cols + c];
      if (v === 0) continue;
      const x = tr.x(bounds.minX) + c * cellW;
      const y = tr.y(bounds.maxY) + (rows - 1 - r) * cellH;
      const opacity = 0.15 + 0.8 * Math.sqrt(v / max);
      parts.push(`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(Math.max(1, cellW - 0.6))}" height="${n1(Math.max(1, cellH - 0.6))}" fill="${v === max ? p.danger : p.accent}" fill-opacity="${opacity.toFixed(2)}"><title>${v} components</title></rect>`);
    }
  }
  parts.push(
    `<text x="32" y="${H - 14}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="${p.muted}">${placed.length.toLocaleString()} placed components · hottest cell ${max} · grid ${cols}×${rows} over board bounds</text>`,
  );
  return wrap(W, H, 'Component placement density', parts.join(''));
}

/* ------------------------------------------------------------------ outline */

export interface OutlineSvgInput {
  outline: Array<{ x: number; y: number }>;
  bounds: Bounds | null;
  lengthMm: { value: number | null };
  widthMm: { value: number | null };
  mountingHoles: Array<{ x: number; y: number; diameterMm: number }>;
  extremes: { tallest: ComponentInfo | null };
}

export interface OutlineSvgOptions { tallestLabel?: string | null; title?: string; markerId?: string }

export function outlineSvg(
  data: OutlineSvgInput | PresentationData,
  theme?: DeckTheme | Partial<SvgPalette> | null,
  options: OutlineSvgOptions = {},
): string {
  const p = resolvePalette(theme);
  const title = options.title ?? 'Board outline and mechanical dimensions';
  if (!data.bounds) return placeholderSvg(title, 'Board outline / bounds not in file', p);
  const b = data.bounds;
  const W = 940;
  const H = 660;
  const tr = fitTransformRect(b, 56, 46, W - 150, H - 142);
  const x0 = tr.x(b.minX);
  const x1 = tr.x(b.maxX);
  const y0 = tr.y(b.maxY);
  const y1 = tr.y(b.minY);
  const markerId = options.markerId ?? `dim-arrow-${hashMarkerId(`${title}|${options.tallestLabel ?? ''}|${b.minX},${b.minY},${b.maxX},${b.maxY}`)}`;
  const parts: string[] = [
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${p.accent}"/></marker></defs>`,
  ];
  if (data.outline.length >= 3) {
    const pts = data.outline.map((pt) => `${n1(tr.x(pt.x))},${n1(tr.y(pt.y))}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="${p.panel}" fill-opacity="0.65" stroke="${p.accent}" stroke-width="2.4"/>`);
  } else {
    parts.push(`<rect x="${n1(x0)}" y="${n1(y0)}" width="${n1(x1 - x0)}" height="${n1(y1 - y0)}" fill="${p.panel}" fill-opacity="0.65" stroke="${p.accent}" stroke-width="2.4"/>`);
  }
  // Mounting holes (cap labels, draw all up to a sane cap).
  data.mountingHoles.slice(0, 64).forEach((hole, i) => {
    const cx = tr.x(hole.x);
    const cy = tr.y(hole.y);
    const r = Math.max(3, (hole.diameterMm / 2) * tr.s);
    parts.push(
      `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}" fill="${p.bg}" stroke="${p.good}" stroke-width="1.8"/>`,
      `<line x1="${n1(cx - r - 5)}" y1="${n1(cy)}" x2="${n1(cx + r + 5)}" y2="${n1(cy)}" stroke="${p.good}" stroke-width="0.8"/>`,
      `<line x1="${n1(cx)}" y1="${n1(cy - r - 5)}" x2="${n1(cx)}" y2="${n1(cy + r + 5)}" stroke="${p.good}" stroke-width="0.8"/>`,
    );
    if (i < 6) {
      parts.push(`<text x="${n1(cx + r + 7)}" y="${n1(cy - r - 4)}" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${p.good}">Ø${hole.diameterMm.toFixed(2)}</text>`);
    }
  });
  // Tallest-component callout.
  const tallest = data.extremes.tallest;
  if (tallest && tallest.x !== null && tallest.y !== null) {
    const cx = tr.x(tallest.x);
    const cy = tr.y(tallest.y);
    const label = options.tallestLabel ?? `${tallest.refDes} tallest${tallest.heightMm !== null ? ` ${fmtMmShort(tallest.heightMm)}` : ''}`;
    const lx = Math.min(W - 250, Math.max(10, cx + 26));
    const ly = Math.max(30, cy - 44);
    parts.push(
      `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="6" fill="${p.accent2}" stroke="${p.bg}" stroke-width="1.6"/>`,
      `<line x1="${n1(cx)}" y1="${n1(cy)}" x2="${n1(lx)}" y2="${n1(ly + 6)}" stroke="${p.accent2}" stroke-width="1.4"/>`,
      `<text x="${n1(lx + 4)}" y="${n1(ly)}" font-family="Segoe UI, Arial, sans-serif" font-size="15" fill="${p.accent2}">${esc(trunc(label, 42))}</text>`,
    );
  }
  // Dimension lines: X below, Y right, with extension lines.
  const dimY = y1 + 44;
  const dimX = x1 + 48;
  parts.push(
    `<line x1="${n1(x0)}" y1="${n1(y1 + 8)}" x2="${n1(x0)}" y2="${n1(dimY + 8)}" stroke="${p.muted}" stroke-width="1"/>`,
    `<line x1="${n1(x1)}" y1="${n1(y1 + 8)}" x2="${n1(x1)}" y2="${n1(dimY + 8)}" stroke="${p.muted}" stroke-width="1"/>`,
    `<line x1="${n1(x0)}" y1="${n1(dimY)}" x2="${n1(x1)}" y2="${n1(dimY)}" stroke="${p.accent}" stroke-width="1.6" marker-start="url(#${markerId})" marker-end="url(#${markerId})"/>`,
    `<text x="${n1((x0 + x1) / 2)}" y="${n1(dimY + 26)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="17" fill="${p.ink}">X ${esc(fmtMm(data.lengthMm.value))}</text>`,
    `<line x1="${n1(x1 + 8)}" y1="${n1(y0)}" x2="${n1(dimX + 8)}" y2="${n1(y0)}" stroke="${p.muted}" stroke-width="1"/>`,
    `<line x1="${n1(x1 + 8)}" y1="${n1(y1)}" x2="${n1(dimX + 8)}" y2="${n1(y1)}" stroke="${p.muted}" stroke-width="1"/>`,
    `<line x1="${n1(dimX)}" y1="${n1(y0)}" x2="${n1(dimX)}" y2="${n1(y1)}" stroke="${p.accent}" stroke-width="1.6" marker-start="url(#${markerId})" marker-end="url(#${markerId})"/>`,
    `<text x="${n1(dimX + 16)}" y="${n1((y0 + y1) / 2)}" text-anchor="middle" transform="rotate(90 ${n1(dimX + 16)} ${n1((y0 + y1) / 2)})" font-family="Segoe UI, Arial, sans-serif" font-size="17" fill="${p.ink}">Y ${esc(fmtMm(data.widthMm.value))}</text>`,
    `<text x="${n1(x0)}" y="${n1(Math.max(18, y0 - 14))}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="${p.muted}">Top side up · origin (${b.minX.toFixed(2)}, ${b.minY.toFixed(2)}) mm</text>`,
  );
  return wrap(W, H, title, parts.join(''));
}

/* -------------------------------------------------------------------- graph */

function netColor(net: NetInfo, p: SvgPalette): string {
  const c = net.classes.map((s) => s.toLowerCase());
  if (c.includes('ground')) return p.good;
  if (c.includes('power')) return p.accent2;
  if (c.includes('clock')) return p.warn;
  if (c.includes('diff-pair') || c.includes('bus')) return '#c084fc';
  if (c.includes('test')) return p.danger;
  return p.accent;
}

/** Hub graph of the highest-fanout nets around the board. */
export function graphSvg(
  input: readonly NetInfo[] | PresentationData['connectivity'] | null | undefined,
  theme?: DeckTheme | Partial<SvgPalette> | null,
  allNets?: readonly NetInfo[],
): string {
  const p = resolvePalette(theme);
  let nets: NetInfo[] = [];
  if (Array.isArray(input)) nets = [...input];
  else if (input) { const conn = input as NonNullable<PresentationData['connectivity']>; nets = [...conn.topFanout, ...conn.powerRails]; }
  if (nets.length === 0 && allNets) nets = [...allNets];
  const seen = new Set<string>();
  nets = nets
    .filter((net) => (seen.has(net.name) ? false : (seen.add(net.name), true)))
    .sort((a, b) => b.pinCount - a.pinCount)
    .slice(0, 14);
  if (nets.length === 0) return placeholderSvg('Connectivity hub graph', 'Net data not in file', p);
  const W = 940;
  const H = 600;
  const cx = W / 2;
  const cy = H / 2;
  const maxPins = Math.max(1, ...nets.map((net) => net.pinCount));
  const parts: string[] = [];
  nets.forEach((net, i) => {
    const angle = (i / nets.length) * Math.PI * 2 - Math.PI / 2;
    const rx = 360;
    const ry = 215;
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    const r = 17 + 30 * Math.sqrt(net.pinCount / maxPins);
    const color = netColor(net, p);
    parts.push(
      `<line x1="${cx}" y1="${cy}" x2="${n1(x)}" y2="${n1(y)}" stroke="${color}" stroke-opacity="0.55" stroke-width="${n1(1 + 4 * Math.sqrt(net.pinCount / maxPins))}"/>`,
      `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="2"><title>${esc(net.name)}: ${net.pinCount} pins</title></circle>`,
      `<text x="${n1(x)}" y="${n1(y - 2)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="600" fill="${p.ink}">${esc(trunc(net.name, 16))}</text>`,
      `<text x="${n1(x)}" y="${n1(y + 15)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="${p.muted}">${net.pinCount} pins</text>`,
    );
  });
  parts.push(
    `<rect x="${cx - 86}" y="${cy - 40}" width="172" height="80" rx="12" fill="${p.panel}" stroke="${p.accent}" stroke-width="2"/>`,
    `<text x="${cx}" y="${cy - 4}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="19" font-weight="700" fill="${p.ink}">BOARD</text>`,
    `<text x="${cx}" y="${cy + 20}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" fill="${p.muted}">top ${nets.length} nets by fanout</text>`,
  );
  return wrap(W, H, 'Connectivity hub graph (highest-fanout nets)', parts.join(''));
}

/* --------------------------------------------------------------------- bars */

export interface BarDatum { label: string; value: number; display?: string; color?: string }

export function barChartSvg(
  bars: readonly BarDatum[],
  theme?: DeckTheme | Partial<SvgPalette> | null,
  title = 'Bar chart',
): string {
  const p = resolvePalette(theme);
  const rows = bars.slice(0, 16);
  if (rows.length === 0) return placeholderSvg(title, 'No data in file', p);
  const rowH = 34;
  const H = rows.length * rowH + 56;
  const W = 920;
  const labelW = 250;
  const max = Math.max(1e-9, ...rows.map((b) => b.value));
  const parts: string[] = [
    `<text x="24" y="28" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" fill="${p.ink}">${esc(trunc(title, 64))}</text>`,
  ];
  rows.forEach((bar, i) => {
    const y = 44 + i * rowH;
    const w = Math.max(2, ((W - labelW - 150) * bar.value) / max);
    parts.push(
      `<text x="${labelW - 12}" y="${y + 17}" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="15" fill="${p.ink}">${esc(trunc(bar.label, 30))}</text>`,
      `<rect x="${labelW}" y="${y}" width="${n1(w)}" height="21" rx="4" fill="${bar.color ?? p.accent}" fill-opacity="0.88"/>`,
      `<text x="${n1(labelW + w + 10)}" y="${y + 16}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="${p.muted}">${esc(bar.display ?? String(bar.value))}</text>`,
    );
  });
  return wrap(W, H, title, parts.join(''));
}

/* ------------------------------------------------------------------ drc map */

export interface DrcMapMarker {
  xMm: number;
  yMm: number;
  severity: 'error' | 'warning';
  rule: string;
}

/** Plots DRC/DFM violation coordinates onto the board outline. */
export function drcMapSvg(
  data: Pick<PresentationData, 'outline' | 'bounds'>,
  markers: readonly DrcMapMarker[],
  theme?: DeckTheme | Partial<SvgPalette> | null,
): string {
  const p = resolvePalette(theme);
  const title = 'DRC / DFM spatial violation map';
  if (!data.bounds || markers.length === 0) {
    return placeholderSvg(title, 'No spatial DRC violation coordinates', p);
  }
  const b = data.bounds;
  const W = 900;
  const H = 600;
  const tr = fitTransformRect(b, 32, 22, W - 64, H - 64);
  const x0 = tr.x(b.minX);
  const x1 = tr.x(b.maxX);
  const y0 = tr.y(b.maxY);
  const y1 = tr.y(b.minY);
  const parts: string[] = [];
  if (data.outline.length >= 3) {
    const pts = data.outline.map((pt) => `${n1(tr.x(pt.x))},${n1(tr.y(pt.y))}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="${p.panel}" fill-opacity="0.65" stroke="${p.line}" stroke-width="1.8"/>`);
  } else {
    parts.push(`<rect x="${n1(x0)}" y="${n1(y0)}" width="${n1(x1 - x0)}" height="${n1(y1 - y0)}" fill="${p.panel}" fill-opacity="0.65" stroke="${p.line}" stroke-width="1.8"/>`);
  }
  let errs = 0;
  let warns = 0;
  for (const m of markers.slice(0, 150)) {
    const cx = tr.x(m.xMm);
    const cy = tr.y(m.yMm);
    const isErr = m.severity === 'error';
    if (isErr) errs += 1;
    else warns += 1;
    const color = isErr ? p.danger : p.warn;
    parts.push(
      `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${isErr ? 6 : 4.5}" fill="${color}" fill-opacity="0.82" stroke="${p.bg}" stroke-width="1.2"><title>${esc(m.rule)} (${m.severity})</title></circle>`,
    );
  }
  parts.push(
    `<text x="32" y="${H - 14}" font-family="Segoe UI, Arial, sans-serif" font-size="14" fill="${p.muted}">Red = error (${errs}), Amber = warning (${warns}) · ${markers.length} plotted location(s)</text>`,
  );
  return wrap(W, H, title, parts.join(''));
}
