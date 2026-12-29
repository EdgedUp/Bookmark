// Presentation exporters: PPTX (OOXML), PDF, self-contained HTML, Markdown,
// appendix JSON and tables CSV. Pure TypeScript, offline, no dependencies.
// PPTX/PDF share a simple flow-layout engine over a 960x540pt (13.33x7.5in)
// page; elements are lowered to rect/text/line/image draw ops, then rendered
// as native PowerPoint shapes or PDF drawing operators.
import type { Deck, DeckTheme, Metric, Slide, SlideElement } from './types';
import { escapeHtml, escapeXml } from './types';
import { escapeCsvCell } from '../../utils/activeBomHandoff';

/* ------------------------------------------------------------------ utils */

const PAGE_W = 960;
const PAGE_H = 540;
const MARGIN = 48;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
function cleanText(s: string): string {
  // Strip C0/C1 controls (keep \n, \t -> space) so XML/PDF stay well-formed.
  return String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '').replace(/\t/g, '  ');
}
function hexColor(c: string | undefined, fallback: string): string {
  return c && /^#[0-9a-fA-F]{6}$/.test(c.trim()) ? c.trim().toLowerCase() : fallback;
}
function hexNoHash(c: string): string {
  return hexColor(c, '#000000').slice(1).toUpperCase();
}
function rgb(c: string): [number, number, number] {
  const h = hexNoHash(c);
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function firstFont(stack: string): string {
  const f = (stack || 'Arial').split(',')[0].replace(/["']/g, '').trim();
  return /^[A-Za-z0-9 \-]+$/.test(f) && f ? f : 'Arial';
}
function fontStack(stack: string): string {
  const safe = (stack || 'Arial, sans-serif').replace(/[^A-Za-z0-9 ,\-']/g, '');
  return safe.trim() ? safe : 'Arial, sans-serif';
}
function datePart(deck: Deck): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(deck.dateIso || '');
  return m ? m[1] : '';
}
function toneColor(theme: DeckTheme, tone: 'info' | 'warn' | 'danger' | 'good'): string {
  return tone === 'warn' ? theme.warn : tone === 'danger' ? theme.danger : tone === 'good' ? theme.good : theme.accent;
}

/** Approximate Helvetica/Arial advance width in points. */
function measure(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    if (ch === ' ') w += 0.28;
    else if ('ilj.,:;!|\'()[]'.includes(ch)) w += 0.3;
    else if ('mwMW@%'.includes(ch)) w += 0.92;
    else if (ch >= 'A' && ch <= 'Z') w += 0.68;
    else if (ch >= '0' && ch <= '9') w += 0.56;
    else if (ch === '-') w += 0.36;
    else w += 0.52;
  }
  return w * size * (bold ? 1.04 : 1);
}
function wrapText(text: string, maxW: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of cleanText(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (measure(trial, size, bold) <= maxW || !line) {
        if (measure(trial, size, bold) > maxW && !line) {
          // Break an over-long word by characters.
          let chunk = '';
          for (const ch of word) {
            if (measure(chunk + ch, size, bold) > maxW && chunk) { out.push(chunk); chunk = ch; }
            else chunk += ch;
          }
          line = chunk;
        } else line = trial;
      } else { out.push(line); line = word; }
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

/* ------------------------------------------------------- base64 / images */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LUT = (() => {
  const lut = new Int8Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) lut[B64.charCodeAt(i)] = i;
  return lut;
})();
function base64Decode(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  const maxBytes = Math.floor((len * 3) / 4);
  const out = new Uint8Array(maxBytes);
  let pos = 0;
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < len; i++) {
    const code = clean.charCodeAt(i);
    if (code === 61 /* '=' */) break;
    const val = code < 128 ? B64_LUT[code] : -1;
    if (val < 0) continue;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[pos++] = (buf >> bits) & 0xff;
    }
  }
  return pos === out.length ? out : out.subarray(0, pos);
}
export interface DecodedImage { mime: 'image/png' | 'image/jpeg'; ext: 'png' | 'jpg'; bytes: Uint8Array; width: number; height: number; components: number; }
function parseImageDims(mime: string, b: Uint8Array): { width: number; height: number; components: number } {
  if (mime === 'image/png' && b.length > 24) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { width: dv.getUint32(16), height: dv.getUint32(20), components: 3 };
  }
  if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (b[i + 5] << 8) | b[i + 6];
        const width = (b[i + 7] << 8) | b[i + 8];
        return { width, height, components: b[i + 9] || 3 };
      }
      const len = (b[i + 2] << 8) | b[i + 3];
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 0, height: 0, components: 3 };
}
let activeDecodeCache: Map<string, DecodedImage | null> | null = null;
function decodeDataUrl(dataUrl: string | undefined): DecodedImage | null {
  if (!dataUrl) return null;
  if (activeDecodeCache && activeDecodeCache.has(dataUrl)) {
    return activeDecodeCache.get(dataUrl) ?? null;
  }
  const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  let result: DecodedImage | null = null;
  if (m) {
    const mime = m[1] === 'png' ? 'image/png' : 'image/jpeg';
    const bytes = base64Decode(m[2]);
    if (bytes.length) {
      const dims = parseImageDims(mime, bytes);
      result = { mime, ext: mime === 'image/png' ? 'png' : 'jpg', bytes, ...dims };
    }
  }
  if (activeDecodeCache) activeDecodeCache.set(dataUrl, result);
  return result;
}
function isSafeImageDataUrl(s: string | undefined): s is string {
  return !!s && /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(s.trim());
}

/* ------------------------------------------------------------ draw ops */

type Op =
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; strokeW?: number; radius?: number; dash?: boolean }
  | { t: 'line'; x: number; y: number; w: number; color: string; weight?: number }
  | { t: 'text'; x: number; y: number; w: number; h: number; lines: string[]; size: number; color: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'; anchor?: 'top' | 'middle'; font?: string; spacing?: number; lineH?: number }
  | { t: 'image'; x: number; y: number; w: number; h: number; dataUrl: string; caption?: string };

interface LayoutCtx { deck: Deck; slide: Slide; slideIndex: number; availH: number; elementCount: number; }
interface Rendered { ops: Op[]; height: number; }

function textOp(x: number, y: number, w: number, text: string, size: number, color: string,
  opts: { bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'; font?: string; spacing?: number; maxLines?: number; lineH?: number } = {}): { op: Op; height: number } {
  let lines = wrapText(text, w, size, opts.bold);
  if (opts.maxLines && lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/\s+\S*$/, '')}…`;
  }
  const lineH = opts.lineH ?? size * 1.22;
  const height = Math.max(lineH, lines.length * lineH);
  return {
    op: { t: 'text', x, y, w, h: height, lines, size, color, bold: opts.bold, italic: opts.italic, align: opts.align, font: opts.font, spacing: opts.spacing, lineH },
    height,
  };
}

function captionOps(x: number, y: number, w: number, caption: string | undefined, theme: DeckTheme, scale: number): Rendered {
  if (!caption) return { ops: [], height: 0 };
  const size = Math.max(8, 10.5 * scale);
  const r = textOp(x, y + 4, w, caption, size, theme.muted, { italic: true, align: 'center', maxLines: 2 });
  return { ops: [r.op], height: r.height + 4 };
}

function imageBlock(x: number, y: number, w: number, scale: number, maxH: number,
  dataUrl: string | undefined, caption: string | undefined, placeholder: string, theme: DeckTheme, capH = 330): Rendered {
  const captionH = caption ? 22 : 0;
  const availH = Math.max(40, maxH - captionH);
  const img = decodeDataUrl(dataUrl);
  let boxH: number; let boxW = w;
  if (img && img.width > 0 && img.height > 0) {
    const aspect = img.width / img.height;
    boxH = Math.min(w / aspect, capH * (0.6 + 0.4 * scale), availH);
    boxW = Math.min(w, boxH * aspect);
    if (boxW < w * 0.98) boxH = Math.min(boxW / aspect, availH);
  } else {
    boxH = Math.min(capH * 0.85 * (0.6 + 0.4 * scale), availH);
  }
  const bx = x + (w - boxW) / 2;
  const ops: Op[] = [{ t: 'rect', x: bx, y, w: boxW, h: boxH, fill: theme.panel, stroke: theme.line, strokeW: 1, radius: 6 }];
  if (img && dataUrl) {
    ops.push({ t: 'image', x: bx, y, w: boxW, h: boxH, dataUrl, caption });
  } else {
    const r = textOp(bx + 16, y + boxH / 2 - 22, boxW - 32, placeholder, Math.max(10, 13 * scale), theme.muted, { align: 'center', maxLines: 3 });
    ops.push(r.op);
  }
  const cap = captionOps(x, y + boxH, w, caption, theme, scale);
  return { ops: [...ops, ...cap.ops], height: boxH + cap.height };
}

function renderMetrics(metrics: Metric[], x: number, y: number, w: number, scale: number, theme: DeckTheme, maxH = Infinity): Rendered {
  if (!metrics.length) return { ops: [], height: 0 };
  const cols = w < 420 ? Math.min(2, metrics.length) : Math.min(4, metrics.length);
  const gap = 12;
  const cardW = (w - gap * (cols - 1)) / cols;
  const rows0 = Math.ceil(metrics.length / cols);
  const cardH = Math.max(38, Math.min(Math.max(54, 82 * scale), (maxH - (rows0 - 1) * gap) / rows0));
  const ops: Op[] = [];
  metrics.forEach((m, i) => {
    const cx = x + (i % cols) * (cardW + gap);
    const cy = y + Math.floor(i / cols) * (cardH + gap);
    ops.push({ t: 'rect', x: cx, y: cy, w: cardW, h: cardH, fill: theme.panel, stroke: theme.line, strokeW: 1, radius: 8 });
    ops.push({ t: 'rect', x: cx, y: cy, w: cardW, h: 3, fill: theme.accent });
    const label = textOp(cx + 12, cy + 9, cardW - 24, m.label.toUpperCase(), Math.max(7.5, 9.5 * scale), theme.muted, { bold: true, spacing: 60, maxLines: 1 });
    const value = textOp(cx + 12, cy + 9 + label.height + 1, cardW - 24, m.value, Math.max(14, 23 * scale), theme.ink, { bold: true, maxLines: 1, font: theme.titleFont });
    ops.push(label.op, value.op);
    const subText = [m.sub, m.provenance ? `(${m.provenance})` : ''].filter(Boolean).join(' ');
    if (subText) {
      const sub = textOp(cx + 12, cy + cardH - Math.max(11, 15 * scale), cardW - 24, subText, Math.max(7.5, 9.5 * scale), theme.muted, { maxLines: 1 });
      ops.push(sub.op);
    }
  });
  const rows = Math.ceil(metrics.length / cols);
  return { ops, height: rows * cardH + (rows - 1) * gap };
}

function renderBullets(items: string[], columns: 1 | 2, x: number, y: number, w: number, scale: number, maxH: number, theme: DeckTheme): Rendered {
  const size = Math.max(10, 15 * scale);
  const lineH = size * 1.3;
  const cols = columns === 2 && w > 420 && items.length > 2 ? 2 : 1;
  const colW = cols === 2 ? (w - 28) / 2 : w;
  const perCol = Math.ceil(items.length / cols);
  const ops: Op[] = [];
  let maxUsed = 0; let truncated = 0;
  for (let c = 0; c < cols; c++) {
    let cy = y;
    const cx = x + c * (colW + 28);
    for (const item of items.slice(c * perCol, (c + 1) * perCol)) {
      const lines = wrapText(item, colW - 20, size);
      const h = lines.length * lineH + 5;
      if (cy - y + h > maxH - 16 && cy > y) { truncated++; continue; }
      ops.push({ t: 'rect', x: cx + 1, y: cy + size * 0.42, w: 6, h: 6, fill: theme.accent, radius: 3 });
      ops.push({ t: 'text', x: cx + 18, y: cy, w: colW - 18, h: lines.length * lineH, lines, size, color: theme.ink, lineH });
      cy += h;
    }
    maxUsed = Math.max(maxUsed, cy - y);
  }
  if (truncated) {
    const note = textOp(x, y + maxUsed, w, `+ ${truncated} more item${truncated > 1 ? 's' : ''} — see notes / appendix`, Math.max(8, 10 * scale), theme.muted, { italic: true });
    ops.push(note.op); maxUsed += note.height;
  }
  return { ops, height: maxUsed };
}

function renderTable(el: Extract<SlideElement, { kind: 'table' }>, x: number, y: number, w: number, scale: number, maxH: number, theme: DeckTheme): Rendered {
  const size = Math.max(7.5, 11.5 * scale);
  const lineH = size * 1.25;
  const padX = 8; const padY = 4;
  const nCols = Math.max(1, el.columns.length);
  // Column widths proportional to longest cell, clamped.
  const weights = el.columns.map((c, i) => {
    let longest = c.length;
    for (const row of el.rows) longest = Math.max(longest, Math.min(42, (row[i] ?? '').length));
    return clamp(longest, 6, 42);
  });
  const totalWgt = weights.reduce((a, b) => a + b, 0) || 1;
  const colWs = weights.map((wt) => Math.max(46, (w * wt) / totalWgt));
  const scaleW = w / colWs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < colWs.length; i++) colWs[i] *= scaleW;
  const colX: number[] = []; let acc = x;
  for (const cw of colWs) { colX.push(acc); acc += cw; }
  const numeric = new Set(el.numericCols ?? []);
  const wrapCell = (s: string, i: number, bold = false) =>
    wrapText(s ?? '', colWs[i] - padX * 2, size, bold).slice(0, 3);
  const rowHeight = (cells: string[], bold = false) =>
    Math.max(...cells.map((c, i) => wrapCell(c, i, bold).length), 1) * lineH + padY * 2;

  const ops: Op[] = [];
  let cy = y;
  if (el.caption) {
    const cap = textOp(x, cy, w, el.caption, Math.max(8.5, 11 * scale), theme.muted, { bold: true, maxLines: 1 });
    ops.push(cap.op); cy += cap.height + 4;
  }
  const headerH = rowHeight(el.columns, true);
  ops.push({ t: 'rect', x, y: cy, w, h: headerH, fill: theme.panel, stroke: theme.line, strokeW: 0.75 });
  el.columns.forEach((c, i) => {
    ops.push({ t: 'text', x: colX[i] + padX, y: cy + padY, w: colWs[i] - padX * 2, h: headerH - padY * 2, lines: wrapCell(c, i, true), size, color: theme.accent, bold: true, align: numeric.has(i) ? 'right' : 'left', lineH });
  });
  cy += headerH;
  let shown = 0;
  for (let r = 0; r < el.rows.length; r++) {
    const cells = Array.from({ length: nCols }, (_, i) => el.rows[r][i] ?? '');
    const rh = rowHeight(cells);
    const remainingRows = el.rows.length - r;
    const reserve = remainingRows > 1 ? 18 : 0;
    if (cy - y + rh + reserve > maxH && shown > 0) break;
    if (r % 2 === 1) ops.push({ t: 'rect', x, y: cy, w, h: rh, fill: theme.panel });
    ops.push({ t: 'line', x, y: cy + rh, w, color: theme.line, weight: 0.6 });
    cells.forEach((c, i) => {
      ops.push({ t: 'text', x: colX[i] + padX, y: cy + padY, w: colWs[i] - padX * 2, h: rh - padY * 2, lines: wrapCell(c, i), size, color: theme.ink, align: numeric.has(i) ? 'right' : 'left', lineH });
    });
    cy += rh; shown++;
  }
  const hidden = el.rows.length - shown;
  if (hidden > 0) {
    const note = textOp(x, cy + 3, w, `+ ${hidden} more row${hidden > 1 ? 's' : ''} — full table in CSV / appendix`, Math.max(8, 10 * scale), theme.muted, { italic: true });
    ops.push(note.op); cy += note.height + 3;
  }
  return { ops, height: cy - y };
}

function renderBars(el: Extract<SlideElement, { kind: 'bars' }>, x: number, y: number, w: number, scale: number, maxH: number, theme: DeckTheme): Rendered {
  const ops: Op[] = [];
  let cy = y;
  if (el.title) {
    const t = textOp(x, cy, w, el.title, Math.max(10, 13 * scale), theme.ink, { bold: true, maxLines: 1 });
    ops.push(t.op); cy += t.height + 6;
  }
  const size = Math.max(9, 12 * scale);
  const rowH = Math.max(17, 25 * scale);
  const labelW = Math.min(230, w * 0.34);
  const valueW = 92;
  const trackX = x + labelW + 10;
  const trackW = Math.max(60, w - labelW - valueW - 20);
  const maxVal = Math.max(0.0001, ...el.bars.map((b) => Math.abs(b.value)));
  let shown = 0;
  for (const bar of el.bars) {
    if (cy - y + rowH > maxH - 16 && shown > 0) break;
    const label = textOp(x, cy + 2, labelW, bar.label, size, theme.muted, { align: 'right', maxLines: 1 });
    ops.push(label.op);
    ops.push({ t: 'rect', x: trackX, y: cy + 3, w: trackW, h: rowH - 9, fill: theme.panel, radius: 3 });
    const bw = Math.max(2, (Math.abs(bar.value) / maxVal) * trackW);
    ops.push({ t: 'rect', x: trackX, y: cy + 3, w: bw, h: rowH - 9, fill: hexColor(bar.color, theme.accent), radius: 3 });
    const val = textOp(trackX + trackW + 8, cy + 2, valueW, bar.display, size, theme.ink, { bold: true, maxLines: 1 });
    ops.push(val.op);
    cy += rowH; shown++;
  }
  const hidden = el.bars.length - shown;
  if (hidden > 0) {
    const note = textOp(x, cy, w, `+ ${hidden} more — see appendix`, Math.max(8, 10 * scale), theme.muted, { italic: true });
    ops.push(note.op); cy += note.height;
  }
  return { ops, height: cy - y };
}

function renderCallout(el: Extract<SlideElement, { kind: 'callout' }>, x: number, y: number, w: number, scale: number, maxH: number, theme: DeckTheme): Rendered {
  const color = toneColor(theme, el.tone);
  const titleSize = Math.max(10.5, 14 * scale);
  const bodySize = Math.max(10, 13 * scale);
  const innerW = w - 36;
  const titleLines = wrapText(el.title, innerW, titleSize, true).slice(0, 2);
  const maxBodyLines = Math.max(1, Math.floor((maxH - 24 - titleLines.length * titleSize * 1.25) / (bodySize * 1.3)));
  let bodyLines = wrapText(el.text, innerW, bodySize);
  if (bodyLines.length > maxBodyLines) {
    bodyLines = bodyLines.slice(0, maxBodyLines);
    bodyLines[bodyLines.length - 1] += '…';
  }
  const h = 20 + titleLines.length * titleSize * 1.25 + 3 + bodyLines.length * bodySize * 1.3;
  const ops: Op[] = [
    { t: 'rect', x, y, w, h, fill: theme.panel, stroke: theme.line, strokeW: 0.75, radius: 8 },
    { t: 'rect', x, y, w: 5, h, fill: color },
    { t: 'text', x: x + 18, y: y + 10, w: innerW, h: titleLines.length * titleSize * 1.25, lines: titleLines, size: titleSize, color, bold: true, lineH: titleSize * 1.25 },
    { t: 'text', x: x + 18, y: y + 13 + titleLines.length * titleSize * 1.25, w: innerW, h: bodyLines.length * bodySize * 1.3, lines: bodyLines, size: bodySize, color: theme.ink, lineH: bodySize * 1.3 },
  ];
  return { ops, height: h };
}

/** Solo visuals may fill the slide; stacked visuals leave room for text. */
function imageCapH(ctx: LayoutCtx): number {
  return ctx.elementCount <= 1 ? 345 : Math.min(258, ctx.availH * 0.68);
}
function renderElement(el: SlideElement, x: number, y: number, w: number, scale: number, maxH: number, ctx: LayoutCtx, path: string): Rendered {
  const theme = ctx.deck.theme;
  switch (el.kind) {
    case 'metrics': return renderMetrics(el.metrics, x, y, w, scale, theme, maxH);
    case 'bullets': return renderBullets(el.items, el.columns ?? 1, x, y, w, scale, maxH, theme);
    case 'table': return renderTable(el, x, y, w, scale, maxH, theme);
    case 'bars': return renderBars(el, x, y, w, scale, maxH, theme);
    case 'callout': return renderCallout(el, x, y, w, scale, maxH, theme);
    case 'image':
      return imageBlock(x, y, w, scale, maxH, ctx.deck.images[el.imageKey], el.caption,
        `image unavailable (${el.imageKey}) — see HTML deck`, theme, imageCapH(ctx));
    case 'svg': {
      const top = path.split('.')[0];
      const raster = ctx.deck.images[`svg:${ctx.slide.id}:${path}`] ?? ctx.deck.images[`svg:${ctx.slide.id}:${top}`];
      return imageBlock(x, y, w, scale, maxH, raster, el.caption,
        'vector visual — see HTML/PDF', theme, imageCapH(ctx));
    }
    case 'columns': {
      const gap = 26;
      const colW = (w - gap) / 2;
      const left = renderStack(el.left, x, y, colW, scale, maxH, ctx, `${path}.L`);
      const right = renderStack(el.right, x + colW + gap, y, colW, scale, maxH, ctx, `${path}.R`);
      return { ops: [...left.ops, ...right.ops], height: Math.max(left.height, right.height) };
    }
  }
}

function renderStack(elements: SlideElement[], x: number, y: number, w: number, scale: number, maxH: number, ctx: LayoutCtx, pathPrefix: string): Rendered {
  const ops: Op[] = [];
  let cy = y;
  elements.forEach((el, i) => {
    const remaining = maxH - (cy - y);
    if (remaining < 26) return;
    const path = pathPrefix ? `${pathPrefix}.${i}` : String(i);
    const r = renderElement(el, x, cy, w, scale, remaining, ctx, path);
    ops.push(...r.ops);
    cy += r.height + 14;
  });
  return { ops, height: elements.length ? Math.max(0, cy - y - 14) : 0 };
}

/** Lay out one slide into draw ops (shared by PPTX + PDF). */
function layoutSlide(deck: Deck, slide: Slide, index: number): Op[] {
  const theme = deck.theme;
  const ops: Op[] = [];
  const isTitle = slide.section === 'title';
  const contentW = PAGE_W - MARGIN * 2;
  let y = 30;
  if (deck.classification) {
    const c = textOp(PAGE_W - MARGIN - 300, 16, 300, deck.classification.toUpperCase(), 9, theme.warn, { bold: true, align: 'right', spacing: 80, maxLines: 1 });
    ops.push(c.op);
  }
  if (slide.kicker) {
    const k = textOp(MARGIN, y, contentW - 220, slide.kicker.toUpperCase(), isTitle ? 13 : 11, theme.accent, { bold: true, spacing: 140, maxLines: 1 });
    ops.push(k.op); y += k.height + 4;
  }
  const titleSize = isTitle ? 44 : 30;
  const title = textOp(MARGIN, y, contentW, slide.title, titleSize, theme.ink, { bold: true, font: theme.titleFont, maxLines: 2, lineH: titleSize * 1.12 });
  ops.push(title.op); y += title.height + 6;
  if (slide.subtitle) {
    const sub = textOp(MARGIN, y, contentW, slide.subtitle, isTitle ? 19 : 15, theme.muted, { maxLines: 2, lineH: (isTitle ? 19 : 15) * 1.25 });
    ops.push(sub.op); y += sub.height + 8;
  }
  ops.push({ t: 'rect', x: MARGIN, y, w: 64, h: 4, fill: theme.accent });
  ops.push({ t: 'line', x: MARGIN + 72, y: y + 2, w: contentW - 72, color: theme.line, weight: 1 });
  y += 18;
  const footerY = PAGE_H - 38;
  const avail = footerY - 12 - y;
  const ctx: LayoutCtx = { deck, slide, slideIndex: index, availH: avail, elementCount: slide.elements.length };
  let placed: Rendered | null = null;
  for (const scale of [1, 0.92, 0.85, 0.78, 0.7, 0.62, 0.55, 0.48]) {
    const r = renderStack(slide.elements, MARGIN, y, contentW, scale, avail + 400, ctx, '');
    placed = r;
    if (r.height <= avail) break;
    if (scale === 0.48 && slide.elements.length) {
      // Still overflowing: give every element a proportional share of the
      // available height so nothing is dropped outright; each element
      // truncates/shrinks internally to its budget.
      const gapTotal = 14 * (slide.elements.length - 1);
      // Images are the flexible element: cap their budget weight so text and
      // tables are not starved by a tall raster.
      const naturals = slide.elements.map((el, i) => {
        const h = renderElement(el, MARGIN, 0, contentW, scale, 10000, ctx, String(i)).height;
        return Math.max(24, el.kind === 'image' || el.kind === 'svg' ? Math.min(h, 150) : h);
      });
      const naturalTotal = naturals.reduce((a, b) => a + b, 0) || 1;
      const budgetOps: Op[] = [];
      let by = y;
      slide.elements.forEach((el, i) => {
        const cap = Math.max(30, ((avail - gapTotal) * naturals[i]) / naturalTotal);
        const r2 = renderElement(el, MARGIN, by, contentW, scale, cap, ctx, String(i));
        budgetOps.push(...r2.ops);
        by += Math.min(r2.height, cap + 18) + 14;
      });
      placed = { ops: budgetOps, height: by - y };
    }
  }
  if (placed) ops.push(...placed.ops);
  // Footer
  ops.push({ t: 'line', x: MARGIN, y: footerY, w: contentW, color: theme.line, weight: 0.75 });
  const left = [deck.boardLabel, deck.revision ? `Rev ${deck.revision}` : '', deck.author].filter(Boolean).join('  ·  ');
  ops.push(textOp(MARGIN, footerY + 8, 380, left, 9, theme.muted, { maxLines: 1 }).op);
  if (deck.classification) {
    ops.push(textOp(PAGE_W / 2 - 150, footerY + 8, 300, deck.classification.toUpperCase(), 9, theme.warn, { bold: true, align: 'center', spacing: 60, maxLines: 1 }).op);
  }
  const right = [datePart(deck), `${index + 1} / ${deck.slides.length}`].filter(Boolean).join('  ·  ');
  ops.push(textOp(PAGE_W - MARGIN - 220, footerY + 8, 220, right, 9, theme.muted, { align: 'right', maxLines: 1 }).op);
  if (slide.appendix) {
    ops.push(textOp(MARGIN, footerY - 20, 160, 'APPENDIX', 8.5, theme.muted, { bold: true, spacing: 120, maxLines: 1 }).op);
  }
  return ops;
}

/* ------------------------------------------------------------------ PPTX */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}
export interface ZipEntry { name: string; data: Uint8Array; }
/** Stored (uncompressed) ZIP — deterministic, no compression dependency. */
export function zipStore(entries: ZipEntry[], dateIso: string): Uint8Array {
  const d = new Date(dateIso || '2020-01-01T00:00:00Z');
  const valid = !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1980;
  const year = valid ? d.getUTCFullYear() : 2020;
  const dosDate = ((year - 1980) << 9) | (((valid ? d.getUTCMonth() : 0) + 1) << 5) | (valid ? d.getUTCDate() : 1);
  const dosTime = valid ? (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2) : 0;
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = utf8(entry.name);
    const crc = crc32(entry.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.data.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, entry.data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, entry.data.length, true);
    cen.setUint32(24, entry.data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
    offset += 30 + nameBytes.length + entry.data.length;
  }
  const centralSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let pos = 0;
  for (const c of all) { out.set(c, pos); pos += c.length; }
  return out;
}

const REL = {
  officeDoc: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument',
  slide: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide',
  slideMaster: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster',
  slideLayout: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout',
  notesSlide: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide',
  notesMaster: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster',
  theme: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme',
  image: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
  core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  app: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties',
};
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
function relsXml(rels: Array<{ id: string; type: string; target: string }>): string {
  return XML_DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + rels.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${escapeXml(r.target)}"/>`).join('')
    + '</Relationships>';
}
function emu(pt: number): number { return Math.round(pt * 12700); }
function solidFill(color: string): string {
  return `<a:solidFill><a:srgbClr val="${hexNoHash(color)}"/></a:solidFill>`;
}
function pptxTextBody(op: Extract<Op, { t: 'text' }>, theme: DeckTheme): string {
  const font = firstFont(op.font ?? theme.bodyFont);
  const algn = op.align === 'center' ? 'ctr' : op.align === 'right' ? 'r' : 'l';
  const anchor = op.anchor === 'middle' ? 'ctr' : 't';
  const sz = Math.round(op.size * 100);
  const paras = op.lines.map((line) => {
    const rPr = `<a:rPr lang="en-US" sz="${sz}"${op.bold ? ' b="1"' : ''}${op.italic ? ' i="1"' : ''}${op.spacing ? ` spc="${op.spacing}"` : ''} dirty="0">${solidFill(op.color)}<a:latin typeface="${escapeXml(font)}"/></a:rPr>`;
    const run = line ? `<a:r>${rPr}<a:t>${escapeXml(cleanText(line))}</a:t></a:r>` : `<a:endParaRPr lang="en-US" sz="${sz}"/>`;
    return `<a:p><a:pPr algn="${algn}"><a:lnSpc><a:spcPts val="${Math.round((op.lineH ?? op.size * 1.22) * 100)}"/></a:lnSpc></a:pPr>${run}</a:p>`;
  }).join('');
  return `<p:txBody><a:bodyPr wrap="square" anchor="${anchor}" lIns="0" tIns="0" rIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody>`;
}
function pptxShape(op: Op, id: number, theme: DeckTheme, imageRId: (dataUrl: string) => string | null): string {
  const xfrm = `<a:xfrm><a:off x="${emu(op.x)}" y="${emu(op.y)}"/><a:ext cx="${emu(Math.max(1, op.w))}" cy="${emu(Math.max(1, 'h' in op ? op.h : 1))}"/></a:xfrm>`;
  if (op.t === 'image') {
    const rId = imageRId(op.dataUrl);
    if (!rId) return '';
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="${escapeXml(cleanText(op.caption ?? ''))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
      + `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>`
      + `<p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  let geom = 'rect';
  let fill = '<a:noFill/>';
  let line = '<a:ln><a:noFill/></a:ln>';
  let txBody = '';
  if (op.t === 'rect') {
    geom = op.radius ? 'roundRect' : 'rect';
    fill = op.fill ? solidFill(op.fill) : '<a:noFill/>';
    if (op.stroke) {
      line = `<a:ln w="${Math.round((op.strokeW ?? 1) * 12700)}">${solidFill(op.stroke)}${op.dash ? '<a:prstDash val="dash"/>' : ''}</a:ln>`;
    }
  } else if (op.t === 'line') {
    fill = solidFill(op.color);
  } else if (op.t === 'text') {
    txBody = pptxTextBody(op, theme);
  }
  const adj = geom === 'roundRect' ? `<a:gd name="adj" fmla="val ${clamp(Math.round(((op.t === 'rect' ? op.radius ?? 6 : 6) / Math.max(1, Math.min(op.w, 'h' in op ? op.h : 1))) * 100000), 1000, 50000)}"/>` : '';
  const h = op.t === 'line' ? Math.max(0.75, op.weight ?? 1) : Math.max(1, op.h);
  const xfrm2 = `<a:xfrm><a:off x="${emu(op.x)}" y="${emu(op.y)}"/><a:ext cx="${emu(Math.max(1, op.w))}" cy="${emu(h)}"/></a:xfrm>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>`
    + `<p:spPr>${xfrm2}<a:prstGeom prst="${geom}"><a:avLst>${adj}</a:avLst></a:prstGeom>${fill}${line}</p:spPr>${txBody}</p:sp>`;
}
const GRP_SP_PR = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
  + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const P_NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

function themeXml(theme: DeckTheme): string {
  const clr = (name: string, c: string) => `<a:${name}><a:srgbClr val="${hexNoHash(c)}"/></a:${name}>`;
  const fillLst = '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>';
  const lnLst = '<a:lnStyleLst>' + [6350, 12700, 19050].map((w) => `<a:ln w="${w}" cap="flat"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>`).join('') + '</a:lnStyleLst>';
  const effectLst = '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>';
  const bgFillLst = '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>';
  return XML_DECL + `<a:theme ${P_NS} name="${escapeXml(theme.label)}"><a:themeElements>`
    + `<a:clrScheme name="Deck">${clr('dk1', theme.ink)}${clr('lt1', theme.bg)}${clr('dk2', theme.panel)}${clr('lt2', theme.muted)}${clr('accent1', theme.accent)}${clr('accent2', theme.accent2)}${clr('accent3', theme.good)}${clr('accent4', theme.warn)}${clr('accent5', theme.danger)}${clr('accent6', theme.line)}<a:hlink><a:srgbClr val="${hexNoHash(theme.accent)}"/></a:hlink><a:folHlink><a:srgbClr val="${hexNoHash(theme.muted)}"/></a:folHlink></a:clrScheme>`
    + `<a:fontScheme name="Deck"><a:majorFont><a:latin typeface="${escapeXml(firstFont(theme.titleFont))}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${escapeXml(firstFont(theme.bodyFont))}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>`
    + `<a:fmtScheme name="Deck">${fillLst}${lnLst}${effectLst}${bgFillLst}</a:fmtScheme>`
    + '</a:themeElements></a:theme>';
}
function masterXml(theme: DeckTheme): string {
  const txStyle = (name: string, sz: number, color: string, bold: boolean) =>
    `<p:${name}><a:lvl1pPr algn="l"><a:defRPr sz="${sz}"${bold ? ' b="1"' : ''}>${solidFill(color)}<a:latin typeface="${escapeXml(firstFont(theme.bodyFont))}"/></a:defRPr></a:lvl1pPr></p:${name}>`;
  return XML_DECL + `<p:sldMaster ${P_NS}><p:cSld><p:bg><p:bgPr>${solidFill(theme.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP_SP_PR}</p:spTree></p:cSld>`
    + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
    + `<p:txStyles>${txStyle('titleStyle', 3000, theme.ink, true)}${txStyle('bodyStyle', 1800, theme.ink, false)}${txStyle('otherStyle', 1200, theme.muted, false)}</p:txStyles></p:sldMaster>`;
}
function layoutXml(): string {
  return XML_DECL + `<p:sldLayout ${P_NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GRP_SP_PR}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}
function notesMasterXml(theme: DeckTheme): string {
  return XML_DECL + `<p:notesMaster ${P_NS}><p:cSld><p:bg><p:bgPr>${solidFill(theme.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP_SP_PR}</p:spTree></p:cSld>`
    + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
    + `<p:notesStyle><a:lvl1pPr><a:defRPr sz="1400">${solidFill(theme.ink)}<a:latin typeface="${escapeXml(firstFont(theme.bodyFont))}"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
}
function notesSlideXml(slide: Slide, theme: DeckTheme): string {
  const notes = cleanText(slide.notes || '');
  const paras = (notes ? notes.split('\n') : ['']).map((line) =>
    `<a:p><a:r><a:rPr lang="en-US" sz="1400" dirty="0">${solidFill(theme.ink)}<a:latin typeface="${escapeXml(firstFont(theme.bodyFont))}"/></a:rPr><a:t>${escapeXml(line)}</a:t></a:r></a:p>`).join('');
  const imgPh = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>'
    + `<p:spPr><a:xfrm><a:off x="${emu(72)}" y="${emu(36)}"/><a:ext cx="${emu(432)}" cy="${emu(243)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>`;
  const bodyPh = '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>'
    + `<p:spPr><a:xfrm><a:off x="${emu(72)}" y="${emu(310)}"/><a:ext cx="${emu(432)}" cy="${emu(360)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`
    + `<p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`;
  return XML_DECL + `<p:notes ${P_NS}><p:cSld><p:bg><p:bgPr>${solidFill(theme.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP_SP_PR}${imgPh}${bodyPh}</p:spTree></p:cSld>`
    + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';
}

/** Native PowerPoint deck: stored-ZIP OOXML, editable text shapes, speaker notes. */
export function deckToPptx(deck: Deck): Uint8Array {
  const prevCache = activeDecodeCache;
  activeDecodeCache = new Map();
  try {
  const theme = deck.theme;
  const slides = deck.slides.length ? deck.slides : [{ id: 'empty', section: 'title', kicker: '', title: deck.title || 'Presentation', elements: [], notes: '' }];
  // Media dedupe by data URL.
  const media = new Map<string, { name: string; img: DecodedImage }>();
  const mediaFor = (dataUrl: string): { name: string; img: DecodedImage } | null => {
    const hit = media.get(dataUrl);
    if (hit) return hit;
    const img = decodeDataUrl(dataUrl);
    if (!img) return null;
    const entry = { name: `media/image${media.size + 1}.${img.ext}`, img };
    media.set(dataUrl, entry);
    return entry;
  };
  const slideParts: Array<{ xml: string; rels: string }> = [];
  slides.forEach((slide, i) => {
    const ops = layoutSlide(deck, slide, i);
    const rels: Array<{ id: string; type: string; target: string }> = [
      { id: 'rId1', type: REL.slideLayout, target: '../slideLayouts/slideLayout1.xml' },
      { id: 'rId2', type: REL.notesSlide, target: `../notesSlides/notesSlide${i + 1}.xml` },
    ];
    const rIdByUrl = new Map<string, string>();
    const imageRId = (dataUrl: string): string | null => {
      const existing = rIdByUrl.get(dataUrl);
      if (existing) return existing;
      const m = mediaFor(dataUrl);
      if (!m) return null;
      const rId = `rId${rels.length + 1}`;
      rels.push({ id: rId, type: REL.image, target: `../${m.name}` });
      rIdByUrl.set(dataUrl, rId);
      return rId;
    };
    let shapeId = 2;
    const shapes = ops.map((op) => pptxShape(op, shapeId++, theme, imageRId)).filter(Boolean).join('');
    const xml = XML_DECL + `<p:sld ${P_NS}><p:cSld><p:bg><p:bgPr>${solidFill(theme.bg)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP_SP_PR}${shapes}</p:spTree></p:cSld>`
      + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
    slideParts.push({ xml, rels: relsXml(rels) });
  });

  const presRels: Array<{ id: string; type: string; target: string }> = [
    { id: 'rId1', type: REL.slideMaster, target: 'slideMasters/slideMaster1.xml' },
    { id: 'rId2', type: REL.notesMaster, target: 'notesMasters/notesMaster1.xml' },
    { id: 'rId3', type: REL.theme, target: 'theme/theme1.xml' },
  ];
  slides.forEach((_, i) => presRels.push({ id: `rId${i + 4}`, type: REL.slide, target: `slides/slide${i + 1}.xml` }));
  const presentation = XML_DECL + `<p:presentation ${P_NS} saveSubsetFonts="1">`
    + '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
    + '<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>'
    + `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 4}"/>`).join('')}</p:sldIdLst>`
    + `<p:sldSz cx="${emu(PAGE_W)}" cy="${emu(PAGE_H)}"/><p:notesSz cx="${emu(576)}" cy="${emu(720)}"/>`
    + '</p:presentation>';

  const overrides: string[] = [
    '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>',
    '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>',
    '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>',
    '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>',
    '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
  ];
  slides.forEach((_, i) => {
    overrides.push(`<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
    overrides.push(`<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
  });
  const contentTypes = XML_DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>'
    + overrides.join('') + '</Types>';
  const iso = /^\d{4}-\d{2}-\d{2}/.test(deck.dateIso || '') ? `${deck.dateIso.slice(0, 10)}T00:00:00Z` : '2020-01-01T00:00:00Z';
  const core = XML_DECL + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + `<dc:title>${escapeXml(cleanText(deck.title))}</dc:title><dc:creator>${escapeXml(cleanText(deck.author))}</dc:creator>`
    + `<dc:subject>${escapeXml(cleanText(deck.subtitle))}</dc:subject><cp:keywords>${escapeXml(cleanText(deck.classification))}</cp:keywords>`
    + `<cp:revision>${escapeXml(cleanText(deck.revision))}</cp:revision>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;
  const app = XML_DECL + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
    + `<Application>PCB 3D Studio</Application><Slides>${slides.length}</Slides><Company>${escapeXml(cleanText(deck.boardLabel))}</Company></Properties>`;

  const entries: ZipEntry[] = [
    { name: '[Content_Types].xml', data: utf8(contentTypes) },
    { name: '_rels/.rels', data: utf8(relsXml([
      { id: 'rId1', type: REL.officeDoc, target: 'ppt/presentation.xml' },
      { id: 'rId2', type: REL.core, target: 'docProps/core.xml' },
      { id: 'rId3', type: REL.app, target: 'docProps/app.xml' },
    ])) },
    { name: 'docProps/core.xml', data: utf8(core) },
    { name: 'docProps/app.xml', data: utf8(app) },
    { name: 'ppt/presentation.xml', data: utf8(presentation) },
    { name: 'ppt/_rels/presentation.xml.rels', data: utf8(relsXml(presRels)) },
    { name: 'ppt/slideMasters/slideMaster1.xml', data: utf8(masterXml(theme)) },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: utf8(relsXml([
      { id: 'rId1', type: REL.slideLayout, target: '../slideLayouts/slideLayout1.xml' },
      { id: 'rId2', type: REL.theme, target: '../theme/theme1.xml' },
    ])) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', data: utf8(layoutXml()) },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: utf8(relsXml([
      { id: 'rId1', type: REL.slideMaster, target: '../slideMasters/slideMaster1.xml' },
    ])) },
    { name: 'ppt/notesMasters/notesMaster1.xml', data: utf8(notesMasterXml(theme)) },
    { name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: utf8(relsXml([
      { id: 'rId1', type: REL.theme, target: '../theme/theme1.xml' },
    ])) },
    { name: 'ppt/theme/theme1.xml', data: utf8(themeXml(theme)) },
  ];
  slideParts.forEach((part, i) => {
    entries.push({ name: `ppt/slides/slide${i + 1}.xml`, data: utf8(part.xml) });
    entries.push({ name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: utf8(part.rels) });
    entries.push({ name: `ppt/notesSlides/notesSlide${i + 1}.xml`, data: utf8(notesSlideXml(slides[i], theme)) });
    entries.push({ name: `ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, data: utf8(relsXml([
      { id: 'rId1', type: REL.slide, target: `../slides/slide${i + 1}.xml` },
      { id: 'rId2', type: REL.notesMaster, target: '../notesMasters/notesMaster1.xml' },
    ])) });
  });
  for (const m of media.values()) entries.push({ name: `ppt/${m.name}`, data: m.img.bytes });
  return zipStore(entries, deck.dateIso);
  } finally {
    activeDecodeCache = prevCache;
  }
}

/* ------------------------------------------------------------------- PDF */

/** Map text to WinAnsi-safe bytes (returned as a latin1 string). */
function winAnsi(s: string): string {
  const replacements: Record<string, string> = {
    '—': '\x97', '–': '\x96', '‘': '\x91', '’': '\x92', '“': '\x93', '”': '\x94',
    '•': '\x95', '…': '\x85', '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '≠': '!=',
    '✓': 'v', '✗': 'x', '⚠': '!', 'Ω': 'ohm', 'Δ': 'd', '±': '\xb1', '°': '\xb0',
    'µ': '\xb5', '×': '\xd7', '÷': '\xf7', '−': '-', ' ': ' ', '′': "'", '″': '"',
  };
  let out = '';
  for (const ch of cleanText(s)) {
    if (replacements[ch] !== undefined) out += replacements[ch];
    else if (ch.charCodeAt(0) < 128) out += ch;
    else if (ch.charCodeAt(0) <= 255) out += ch; // latin1 == WinAnsi for most
    else out += '?';
  }
  return out;
}
function pdfString(s: string): string {
  let out = '(';
  for (const ch of winAnsi(s)) {
    const code = ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else if (code < 32 || code > 126) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += ch;
  }
  return `${out})`;
}
function num(v: number): string {
  return (Math.round(v * 100) / 100).toString();
}
function pdfColor(c: string, stroke: boolean): string {
  const [r, g, b] = rgb(c);
  return `${num(r)} ${num(g)} ${num(b)} ${stroke ? 'RG' : 'rg'}`;
}
function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  const k = 0.5523 * rr;
  return [
    `${num(x + rr)} ${num(y)} m`,
    `${num(x + w - rr)} ${num(y)} l ${num(x + w - rr + k)} ${num(y)} ${num(x + w)} ${num(y + rr - k)} ${num(x + w)} ${num(y + rr)} c`,
    `${num(x + w)} ${num(y + h - rr)} l ${num(x + w)} ${num(y + h - rr + k)} ${num(x + w - rr + k)} ${num(y + h)} ${num(x + w - rr)} ${num(y + h)} c`,
    `${num(x + rr)} ${num(y + h)} l ${num(x + rr - k)} ${num(y + h)} ${num(x)} ${num(y + h - rr + k)} ${num(x)} ${num(y + h - rr)} c`,
    `${num(x)} ${num(y + rr)} l ${num(x)} ${num(y + rr - k)} ${num(x + rr - k)} ${num(y)} ${num(x + rr)} ${num(y)} c h`,
  ].join('\n');
}

/** Print-ready PDF 1.4: vector text/shapes, JPEG images embedded as-is. */
export function deckToPdf(deck: Deck): Uint8Array {
  const prevCache = activeDecodeCache;
  activeDecodeCache = new Map();
  try {
  const theme = deck.theme;
  const slides = deck.slides.length ? deck.slides : [{ id: 'empty', section: 'title', kicker: '', title: deck.title || 'Presentation', elements: [], notes: '' }];
  // Collect JPEG images (PNG is placeholdered in PDF; UI supplies JPEG captures).
  const jpegByUrl = new Map<string, DecodedImage>();
  const slideOps = slides.map((slide, i) => layoutSlide(deck, slide, i));
  for (const ops of slideOps) {
    for (const op of ops) {
      if (op.t === 'image') {
        const img = decodeDataUrl(op.dataUrl);
        if (img && img.mime === 'image/jpeg' && img.width > 0) jpegByUrl.set(op.dataUrl, img);
      }
    }
  }
  const jpegList = [...jpegByUrl.entries()];

  // Object numbering: 1 catalog, 2 pages, 3..5 fonts, then images, then pages.
  const FONT = 3; const FONT_B = 4; const FONT_I = 5;
  const imageObj = new Map<string, number>();
  jpegList.forEach(([url], i) => imageObj.set(url, 6 + i));
  const firstPageObj = 6 + jpegList.length;
  const pageObj = (i: number) => firstPageObj + i * 2;
  const contentObj = (i: number) => firstPageObj + i * 2 + 1;
  const infoObj = firstPageObj + slides.length * 2;
  const totalObjs = infoObj;

  const objects = new Map<number, Uint8Array>();
  const setObj = (n: number, body: string) => objects.set(n, utf8(body));
  setObj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  setObj(2, `<< /Type /Pages /Kids [${slides.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${slides.length} >>`);
  setObj(FONT, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  setObj(FONT_B, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  setObj(FONT_I, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
  jpegList.forEach(([url, img]) => {
    const cs = img.components === 1 ? '/DeviceGray' : img.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    const head = utf8(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);
    const tail = utf8('\nendstream');
    const body = new Uint8Array(head.length + img.bytes.length + tail.length);
    body.set(head, 0); body.set(img.bytes, head.length); body.set(tail, head.length + img.bytes.length);
    objects.set(imageObj.get(url)!, body);
  });

  slides.forEach((slide, i) => {
    const ops = slideOps[i];
    const lines: string[] = [];
    // Background
    lines.push(pdfColor(theme.bg, false), `0 0 ${PAGE_W} ${PAGE_H} re f`);
    const yFlip = (y: number, h: number) => PAGE_H - y - h;
    const usedImages: string[] = [];
    for (const op of ops) {
      if (op.t === 'rect') {
        const y = yFlip(op.y, op.h);
        if (op.fill) lines.push(pdfColor(op.fill, false));
        if (op.stroke) lines.push(pdfColor(op.stroke, true), `${num(op.strokeW ?? 1)} w`, op.dash ? '[4 3] 0 d' : '[] 0 d');
        lines.push(op.radius ? roundedRectPath(op.x, y, op.w, op.h, op.radius) : `${num(op.x)} ${num(y)} ${num(op.w)} ${num(op.h)} re`);
        lines.push(op.fill && op.stroke ? 'B' : op.fill ? 'f' : 'S');
        if (op.dash) lines.push('[] 0 d');
      } else if (op.t === 'line') {
        const y = PAGE_H - op.y;
        lines.push(pdfColor(op.color, true), `${num(op.weight ?? 1)} w`, `${num(op.x)} ${num(y)} m ${num(op.x + op.w)} ${num(y)} l S`);
      } else if (op.t === 'image') {
        const objN = imageObj.get(op.dataUrl);
        const y = yFlip(op.y, op.h);
        if (objN !== undefined) {
          const name = `/Im${objN}`;
          if (!usedImages.includes(name)) usedImages.push(name);
          lines.push('q', `${num(op.w)} 0 0 ${num(op.h)} ${num(op.x)} ${num(y)} cm`, `${name} Do`, 'Q');
        } else {
          // PNG / undecodable: placeholder note over the panel rect already drawn.
          lines.push(pdfColor(theme.muted, false), `BT /F3 11 Tf ${num(op.x + 16)} ${num(y + op.h / 2)} Td ${pdfString('image — see HTML/PPTX deck')} Tj ET`);
        }
      } else if (op.t === 'text') {
        const font = op.bold ? '/F2' : op.italic ? '/F3' : '/F1';
        const lineH = op.lineH ?? op.size * 1.22;
        lines.push(pdfColor(op.color, false));
        op.lines.forEach((line, li) => {
          if (!line) return;
          const textW = measure(winAnsi(line), op.size, op.bold);
          let tx = op.x;
          if (op.align === 'center') tx = op.x + Math.max(0, (op.w - textW) / 2);
          else if (op.align === 'right') tx = op.x + Math.max(0, op.w - textW);
          const baseline = PAGE_H - (op.y + li * lineH + op.size * 0.92);
          const spacing = ` ${num(op.spacing ? (op.spacing / 100) * (op.size / 12) : 0)} Tc`;
          lines.push(`BT ${font} ${num(op.size)} Tf${spacing} ${num(tx)} ${num(baseline)} Td ${pdfString(line)} Tj ET`);
        });
      }
    }
    void slide;
    const stream = lines.join('\n');
    const streamBytes = utf8(stream);
    const head = utf8(`<< /Length ${streamBytes.length} >>\nstream\n`);
    const tail = utf8('\nendstream');
    const body = new Uint8Array(head.length + streamBytes.length + tail.length);
    body.set(head, 0); body.set(streamBytes, head.length); body.set(tail, head.length + streamBytes.length);
    objects.set(contentObj(i), body);
    const xobjects = usedImages.length
      ? ` /XObject << ${usedImages.map((n) => `${n} ${n.slice(3)} 0 R`).join(' ')} >>` : '';
    setObj(pageObj(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentObj(i)} 0 R /Resources << /Font << /F1 ${FONT} 0 R /F2 ${FONT_B} 0 R /F3 ${FONT_I} 0 R >>${xobjects} >> >>`);
  });

  const datePdf = /^\d{4}-\d{2}-\d{2}/.test(deck.dateIso || '')
    ? `D:${deck.dateIso.slice(0, 10).replace(/-/g, '')}000000Z` : 'D:20200101000000Z';
  setObj(infoObj, `<< /Title ${pdfString(deck.title)} /Author ${pdfString(deck.author)} /Subject ${pdfString(deck.subtitle)} /Keywords ${pdfString(deck.classification)} /Creator (PCB 3D Studio) /CreationDate (${datePdf}) /ModDate (${datePdf}) >>`);

  // Assemble with xref.
  const chunks: Uint8Array[] = [utf8('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
  let offset = chunks[0].length;
  const offsets = new Array<number>(totalObjs + 1).fill(0);
  for (let n = 1; n <= totalObjs; n++) {
    const body = objects.get(n) ?? utf8('<< >>');
    offsets[n] = offset;
    const head = utf8(`${n} 0 obj\n`);
    const tail = utf8('\nendobj\n');
    chunks.push(head, body, tail);
    offset += head.length + body.length + tail.length;
  }
  const xrefPos = offset;
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let n = 1; n <= totalObjs; n++) xref += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info ${infoObj} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  chunks.push(utf8(xref));
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
  } finally {
    activeDecodeCache = prevCache;
  }
}

/* ------------------------------------------------------------------ HTML */

/** Defensive SVG cleanup: drop scripts, handlers, foreign/active content, dangerous links. */
const SVG_ALLOWED_TAGS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'title', 'desc', 'defs', 'lineargradient', 'radialgradient',
  'stop', 'clippath', 'mask', 'pattern', 'marker', 'symbol',
]);

export function sanitizeSvg(svg: string): string {
  const raw = String(svg ?? '');
  if (!raw.trim()) return '';
  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
        return sanitizeSvgFallback(raw);
      }
      const cleanNode = (node: Element) => {
        for (const child of Array.from(node.children)) {
          const tag = child.localName.toLowerCase();
          if (!SVG_ALLOWED_TAGS.has(tag)) {
            child.remove();
            continue;
          }
          for (const attr of Array.from(child.attributes)) {
            const name = attr.name.toLowerCase();
            const val = attr.value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
            if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
              child.removeAttribute(attr.name);
            } else if (
              (name === 'href' || name === 'xlink:href' || name === 'src' || name === 'action' || name === 'formaction') &&
              !val.startsWith('#')
            ) {
              child.removeAttribute(attr.name);
            } else if (/url\(\s*['"]?\s*(?:https?:)?\/\//i.test(attr.value)) {
              child.removeAttribute(attr.name);
            }
          }
          cleanNode(child);
        }
      };
      for (const attr of Array.from(root.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) root.removeAttribute(attr.name);
      }
      cleanNode(root);
      return new XMLSerializer().serializeToString(root);
    } catch {
      return sanitizeSvgFallback(raw);
    }
  }
  return sanitizeSvgFallback(raw);
}

function sanitizeSvgFallback(svg: string): string {
  let s = String(svg ?? '');
  const dropTags = '(?:script|foreignObject|iframe|object|embed|link|meta|base|form|style|use|image|animate|animateTransform|animateMotion|set)';
  let prev = '';
  // Repeat to prevent nested tag reconstruction (e.g. <scr<script>ipt>).
  while (s !== prev) {
    prev = s;
    s = s.replace(new RegExp(`<\\s*${dropTags}\\b[\\s\\S]*?(?:<\\/\\s*${dropTags}\\s*>|\\/>)`, 'gi'), '');
    s = s.replace(new RegExp(`<\\s*\\/?\\s*${dropTags}\\b[^>]*>`, 'gi'), '');
  }
  // Remove event handler attributes even after /, ", ', or whitespace.
  s = s.replace(/([\s/"'])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
  // Remove dangerous href / xlink:href / formaction / values / to / from URLs (quoted or unquoted, incl. entity-encoded).
  const NAMED_ENTITIES: Record<string, string> = {
    tab: '\t',
    newline: '\n',
    nbsp: ' ',
    colon: ':',
    sol: '/',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
  };
  const decodeMini = (v: string) => {
    let cur = v;
    for (let i = 0; i < 4; i++) {
      const next = cur
        .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
        .replace(/&#(\d+);?/g, (_, d: string) => String.fromCharCode(parseInt(d, 10)))
        .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
      if (next === cur) break;
      cur = next;
    }
    return cur.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
  };
  s = s.replace(/([\s/"'])(?:xlink:)?(?:href|src|action|formaction|values|attributeName)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, lead: string, dq?: string, sq?: string, uq?: string) => {
    const val = decodeMini(dq ?? sq ?? uq ?? '');
    if (/^(?:javascript|vbscript|data:text\/html|data:image\/svg\+xml|data:application\/xhtml)/.test(val)) return lead;
    if (/^(?:https?:)?\/\//.test(val)) return lead;
    return m;
  });
  s = s.replace(/url\(\s*['"]?\s*(?:https?:)?\/\//gi, 'url(');
  // Keep only the <svg>…</svg> fragment if wrapped in other markup.
  const start = s.search(/<svg\b/i);
  const end = s.toLowerCase().lastIndexOf('</svg>');
  if (start >= 0 && end > start) s = s.slice(start, end + 6);
  else if (start < 0) return '';
  return s;
}

function htmlElement(el: SlideElement, deck: Deck): string {
  const theme = deck.theme;
  switch (el.kind) {
    case 'metrics':
      return `<div class="metrics">${el.metrics.map((m) => `<div class="metric"><div class="m-label">${escapeHtml(m.label)}</div><div class="m-value">${escapeHtml(m.value)}</div>${m.sub || m.provenance ? `<div class="m-sub">${escapeHtml([m.sub, m.provenance ? `(${m.provenance})` : ''].filter(Boolean).join(' '))}</div>` : ''}</div>`).join('')}</div>`;
    case 'bullets':
      return `<ul class="bullets${el.columns === 2 ? ' two-col' : ''}">${el.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
    case 'table': {
      const numeric = new Set(el.numericCols ?? []);
      const head = el.columns.map((c, i) => `<th${numeric.has(i) ? ' class="num"' : ''}>${escapeHtml(c)}</th>`).join('');
      const body = el.rows.map((row) => `<tr>${el.columns.map((_, i) => `<td${numeric.has(i) ? ' class="num"' : ''}>${escapeHtml(row[i] ?? '')}</td>`).join('')}</tr>`).join('');
      return `<figure class="table-wrap">${el.caption ? `<figcaption>${escapeHtml(el.caption)}</figcaption>` : ''}<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></figure>`;
    }
    case 'image': {
      const src = deck.images[el.imageKey];
      const inner = isSafeImageDataUrl(src)
        ? `<img alt="${escapeHtml(el.caption ?? el.imageKey)}" src="${src.trim()}">`
        : `<div class="placeholder">image unavailable (${escapeHtml(el.imageKey)})</div>`;
      return `<figure class="visual">${inner}${el.caption ? `<figcaption>${escapeHtml(el.caption)}</figcaption>` : ''}</figure>`;
    }
    case 'svg': {
      const clean = sanitizeSvg(el.svg);
      const inner = clean || '<div class="placeholder">vector visual unavailable</div>';
      return `<figure class="visual svg-visual">${inner}${el.caption ? `<figcaption>${escapeHtml(el.caption)}</figcaption>` : ''}</figure>`;
    }
    case 'bars': {
      const maxVal = Math.max(0.0001, ...el.bars.map((b) => Math.abs(b.value)));
      const rows = el.bars.map((b) => {
        const pct = clamp((Math.abs(b.value) / maxVal) * 100, 0.5, 100);
        const color = hexColor(b.color, theme.accent);
        return `<div class="bar-row"><span class="bar-label">${escapeHtml(b.label)}</span><span class="bar-track"><span class="bar-fill" style="width:${pct.toFixed(1)}%;background:${color}"></span></span><span class="bar-value">${escapeHtml(b.display)}</span></div>`;
      }).join('');
      return `<div class="bars">${el.title ? `<div class="bars-title">${escapeHtml(el.title)}</div>` : ''}${rows}</div>`;
    }
    case 'callout':
      return `<aside class="callout tone-${el.tone}"><div class="callout-title">${escapeHtml(el.title)}</div><p>${escapeHtml(el.text)}</p></aside>`;
    case 'columns':
      return `<div class="columns"><div class="col">${el.left.map((e) => htmlElement(e, deck)).join('')}</div><div class="col">${el.right.map((e) => htmlElement(e, deck)).join('')}</div></div>`;
  }
}

/** Self-contained HTML deck: inline CSS/JS only, keyboard nav, print stylesheet. */
export function deckToHtml(deck: Deck): string {
  const theme = deck.theme;
  const c = (v: string, fb: string) => hexColor(v, fb);
  const slidesHtml = deck.slides.map((slide, i) => {
    const footerLeft = [deck.boardLabel, deck.revision ? `Rev ${deck.revision}` : '', deck.author].filter(Boolean).join(' · ');
    return `<section class="slide${slide.section === 'title' ? ' title-slide' : ''}" data-index="${i}" aria-label="${escapeHtml(slide.title)}">`
      + `<header>${slide.kicker ? `<div class="kicker">${escapeHtml(slide.kicker)}</div>` : ''}`
      + `<h${slide.section === 'title' ? '1' : '2'}>${escapeHtml(slide.title)}</h${slide.section === 'title' ? '1' : '2'}>`
      + `${slide.subtitle ? `<p class="subtitle">${escapeHtml(slide.subtitle)}</p>` : ''}<div class="rule"></div></header>`
      + `<div class="content">${slide.elements.map((el) => htmlElement(el, deck)).join('')}</div>`
      + `<footer><span>${escapeHtml(footerLeft)}</span>${deck.classification ? `<span class="foot-class">${escapeHtml(deck.classification)}</span>` : '<span></span>'}`
      + `<span>${escapeHtml([datePart(deck), `${i + 1} / ${deck.slides.length}`].filter(Boolean).join(' · '))}</span></footer>`
      + `${slide.notes ? `<aside class="notes" hidden><div class="notes-title">Presenter notes — ${escapeHtml(slide.title)}</div><p>${escapeHtml(slide.notes).replace(/\n/g, '<br>')}</p></aside>` : ''}`
      + '</section>';
  }).join('\n');

  const css = `
:root{--bg:${c(theme.bg, '#0b1220')};--panel:${c(theme.panel, '#131e33')};--ink:${c(theme.ink, '#eef4ff')};--muted:${c(theme.muted, '#9db2d0')};--accent:${c(theme.accent, '#38bdf8')};--accent2:${c(theme.accent2, '#f59e0b')};--warn:${c(theme.warn, '#fbbf24')};--danger:${c(theme.danger, '#f87171')};--good:${c(theme.good, '#34d399')};--line:${c(theme.line, '#2b3d5c')}}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:var(--bg);color:var(--ink);font-family:${fontStack(theme.bodyFont)}}
#deck{position:relative;width:min(100vw,177.78vh);height:min(56.25vw,100vh);margin:0 auto;overflow:hidden;background:var(--bg)}
.slide{position:absolute;inset:0;display:none;flex-direction:column;padding:3.2% 5% 2.2%}
.slide.active{display:flex}
.classification{position:absolute;top:1.2%;right:5%;color:var(--warn);font-weight:700;letter-spacing:.18em;font-size:clamp(9px,1.1vw,13px);text-transform:uppercase;z-index:5}
.kicker{color:var(--accent);font-weight:700;letter-spacing:.22em;text-transform:uppercase;font-size:clamp(10px,1.25vw,15px);margin-bottom:.4em}
h1{font-family:${fontStack(theme.titleFont)};font-size:clamp(30px,4.6vw,58px);line-height:1.08;margin:0 0 .25em}
h2{font-family:${fontStack(theme.titleFont)};font-size:clamp(22px,3.1vw,40px);line-height:1.12;margin:0 0 .25em}
.subtitle{color:var(--muted);font-size:clamp(14px,1.9vw,24px);margin:0 0 .5em}
.rule{height:4px;width:72px;background:var(--accent);border-radius:2px;margin:.55em 0 1em;box-shadow:76px 0 0 -1.5px var(--line)}
.content{flex:1;min-height:0;display:flex;flex-direction:column;gap:1em;overflow:hidden}
footer{display:flex;justify-content:space-between;gap:1em;border-top:1px solid var(--line);padding-top:.6em;color:var(--muted);font-size:clamp(9px,1.05vw,13px)}
.foot-class{color:var(--warn);font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.8em}
.metric{background:var(--panel);border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:10px;padding:.8em 1em}
.m-label{color:var(--muted);text-transform:uppercase;letter-spacing:.12em;font-size:.72em;font-weight:700}
.m-value{font-family:${fontStack(theme.titleFont)};font-size:clamp(18px,2.3vw,30px);font-weight:700;margin:.15em 0}
.m-sub{color:var(--muted);font-size:.82em}
.bullets{margin:0;padding-left:1.2em;font-size:clamp(13px,1.65vw,21px);line-height:1.45}
.bullets li{margin:.35em 0}.bullets li::marker{color:var(--accent)}
.bullets.two-col{columns:2;column-gap:2.5em}
.table-wrap{margin:0;overflow:auto}
.table-wrap figcaption{color:var(--muted);font-weight:700;margin-bottom:.4em}
table{border-collapse:collapse;width:100%;font-size:clamp(11px,1.3vw,16px)}
th{background:var(--panel);color:var(--accent);text-align:left;padding:.45em .7em;border-bottom:2px solid var(--line)}
td{padding:.4em .7em;border-bottom:1px solid var(--line);vertical-align:top}
tr:nth-child(even) td{background:var(--panel)}
th.num,td.num{text-align:right;font-variant-numeric:tabular-nums}
.visual{margin:0;text-align:center;flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%}
.visual img{width:auto;max-width:min(100%,1160px);height:auto;max-height:62vh;object-fit:contain;background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.35)}.visual svg{background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.35);padding:6px}
.visual svg{width:min(100%,1120px);height:auto;max-height:62vh}.columns .visual svg,.columns .visual img{max-height:40vh}.visual figcaption{color:var(--muted);font-style:italic;margin-top:.55em;font-size:.9em}
.placeholder{background:var(--panel);border:1px dashed var(--line);border-radius:10px;padding:2.5em;color:var(--muted)}
.bars-title{font-weight:700;margin-bottom:.5em}
.bar-row{display:grid;grid-template-columns:minmax(110px,24%) 1fr 92px;gap:.7em;align-items:center;margin:.32em 0}
.bar-label{color:var(--muted);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar-track{background:var(--panel);border-radius:4px;height:1.05em;display:block}
.bar-fill{display:block;height:100%;border-radius:4px}
.bar-value{font-weight:700}
.callout{background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--accent);border-radius:10px;padding:.9em 1.1em}
.callout p{margin:.3em 0 0;line-height:1.45}
.callout-title{font-weight:700;color:var(--accent)}
.tone-warn{border-left-color:var(--warn)}.tone-warn .callout-title{color:var(--warn)}
.tone-danger{border-left-color:var(--danger)}.tone-danger .callout-title{color:var(--danger)}
.tone-good{border-left-color:var(--good)}.tone-good .callout-title{color:var(--good)}
.columns{display:grid;grid-template-columns:1fr 1fr;gap:1.6em;flex:1;min-height:0}
.col{display:flex;flex-direction:column;gap:1em;min-width:0}
#progress{position:absolute;left:0;bottom:0;height:4px;background:var(--accent);width:0;z-index:6;transition:width .2s}
#counter{position:absolute;bottom:1.4%;right:1.6%;color:var(--muted);font-size:12px;z-index:6}
.nav-zone{position:absolute;top:0;bottom:0;width:12%;background:transparent;border:0;cursor:pointer;z-index:4}
#prev-zone{left:0}#next-zone{right:0}
.notes{position:absolute;left:5%;right:5%;bottom:7%;max-height:42%;overflow:auto;background:var(--panel);border:1px solid var(--accent);border-radius:12px;padding:1em 1.2em;z-index:7;box-shadow:0 12px 40px rgba(0,0,0,.45)}
.notes-title{color:var(--accent);font-weight:700;margin-bottom:.4em}
.notes p{margin:0;line-height:1.5;white-space:pre-wrap}
#hint{position:absolute;bottom:1.4%;left:1.6%;color:var(--muted);font-size:11px;z-index:6}
@media print{
 *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
 html,body{background:var(--bg)}#deck{width:100%;height:auto;overflow:visible}
 .slide{position:relative;display:flex!important;height:100vh;page-break-after:always;break-after:page}
 .notes{display:block!important;position:relative;left:auto;right:auto;bottom:auto;max-height:none;margin-top:1em;box-shadow:none}
 #progress,#counter,.nav-zone,#hint{display:none!important}
}
`;
  const js = `
(function(){
 var slides=Array.prototype.slice.call(document.querySelectorAll('.slide'));
 var idx=0,notesOn=false;
 var progress=document.getElementById('progress');
 var counter=document.getElementById('counter');
 function show(n){
   idx=Math.max(0,Math.min(slides.length-1,n));
   slides.forEach(function(s,i){
     s.classList.toggle('active',i===idx);
     var notes=s.querySelector('.notes');
     if(notes){notes.hidden=!(notesOn&&i===idx);}
   });
   if(progress){progress.style.width=(slides.length>1?(idx/(slides.length-1))*100:100)+'%';}
   if(counter){counter.textContent=(idx+1)+' / '+slides.length;}
   try{history.replaceState(null,'','#slide-'+(idx+1));}catch(e){}
 }
 function next(){show(idx+1);} function prev(){show(idx-1);}
 document.addEventListener('keydown',function(e){
   if(e.ctrlKey||e.metaKey||e.altKey){return;}
   var k=e.key;
   if(k==='ArrowRight'||k==='ArrowDown'||k==='PageDown'||k===' '){e.preventDefault();next();}
   else if(k==='ArrowLeft'||k==='ArrowUp'||k==='PageUp'){e.preventDefault();prev();}
   else if(k==='Home'){e.preventDefault();show(0);}
   else if(k==='End'){e.preventDefault();show(slides.length-1);}
   else if(k==='n'||k==='N'){notesOn=!notesOn;show(idx);}
   else if(k==='f'||k==='F'){if(document.documentElement.requestFullscreen){document.documentElement.requestFullscreen();}}
 });
 var pz=document.getElementById('prev-zone'),nz=document.getElementById('next-zone');
 if(pz){pz.addEventListener('click',prev);} if(nz){nz.addEventListener('click',next);}
 var touchX=null;
 document.addEventListener('touchstart',function(e){touchX=e.changedTouches[0].clientX;},{passive:true});
 document.addEventListener('touchend',function(e){
   if(touchX===null){return;}
   var dx=e.changedTouches[0].clientX-touchX; touchX=null;
   if(dx<-40){next();}else if(dx>40){prev();}
 },{passive:true});
 var m=/slide-(\\d+)/.exec(location.hash||'');
 show(m?parseInt(m[1],10)-1:0);
})();
`;
  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + `<title>${escapeHtml(deck.title)}</title>\n<meta name="author" content="${escapeHtml(deck.author)}">\n`
    + `<style>${css}</style>\n</head>\n<body>\n<main id="deck">\n`
    + (deck.classification ? `<div class="classification">${escapeHtml(deck.classification)}</div>\n` : '')
    + `${slidesHtml}\n`
    + '<button class="nav-zone" id="prev-zone" aria-label="Previous slide"></button>\n'
    + '<button class="nav-zone" id="next-zone" aria-label="Next slide"></button>\n'
    + '<div id="progress"></div><div id="counter"></div>\n'
    + '<div id="hint">←/→ navigate · N notes · F fullscreen</div>\n'
    + `</main>\n<script>${js}</script>\n</body>\n</html>\n`;
}

/* ------------------------------------------------- Markdown / JSON / CSV */

function mdCell(s: string): string {
  return cleanText(s).replace(/\|/g, '\\|').replace(/\n+/g, '<br>');
}
function mdElement(el: SlideElement, deck: Deck, out: string[]): void {
  switch (el.kind) {
    case 'metrics':
      out.push('| Metric | Value | Notes |', '| --- | --- | --- |');
      for (const m of el.metrics) {
        out.push(`| ${mdCell(m.label)} | **${mdCell(m.value)}** | ${mdCell([m.sub, m.provenance ? `(${m.provenance})` : ''].filter(Boolean).join(' '))} |`);
      }
      out.push('');
      break;
    case 'bullets':
      for (const item of el.items) out.push(`- ${cleanText(item)}`);
      out.push('');
      break;
    case 'table':
      if (el.caption) out.push(`**${cleanText(el.caption)}**`, '');
      out.push(`| ${el.columns.map(mdCell).join(' | ')} |`);
      out.push(`| ${el.columns.map((_, i) => (el.numericCols?.includes(i) ? '---:' : '---')).join(' | ')} |`);
      for (const row of el.rows) out.push(`| ${el.columns.map((_, i) => mdCell(row[i] ?? '')).join(' | ')} |`);
      out.push('');
      break;
    case 'image':
      out.push(`> [Image: ${el.imageKey}${el.caption ? ` — ${cleanText(el.caption)}` : ''}]`, '');
      break;
    case 'svg':
      out.push(`> [Vector visual${el.caption ? `: ${cleanText(el.caption)}` : ''} — see HTML deck]`, '');
      break;
    case 'bars':
      if (el.title) out.push(`**${cleanText(el.title)}**`, '');
      for (const b of el.bars) out.push(`- ${cleanText(b.label)}: **${cleanText(b.display)}**`);
      out.push('');
      break;
    case 'callout':
      out.push(`> **${cleanText(el.title)}** (${el.tone})`, `> ${cleanText(el.text)}`, '');
      break;
    case 'columns':
      for (const e of el.left) mdElement(e, deck, out);
      for (const e of el.right) mdElement(e, deck, out);
      break;
  }
}
export function deckToMarkdown(deck: Deck): string {
  const out: string[] = [`# ${cleanText(deck.title)}`, ''];
  if (deck.subtitle) out.push(`_${cleanText(deck.subtitle)}_`, '');
  const meta: Array<[string, string]> = [
    ['Board', deck.boardLabel], ['Author', deck.author], ['Classification', deck.classification],
    ['Revision', deck.revision], ['Date', datePart(deck)], ['Theme', deck.theme.label],
    ['Slides', String(deck.slides.length)],
  ];
  out.push('| | |', '| --- | --- |');
  for (const [k, v] of meta) if (v) out.push(`| ${k} | ${mdCell(v)} |`);
  out.push('');
  deck.slides.forEach((slide, i) => {
    out.push(`## ${i + 1}. ${cleanText(slide.title)}`, '');
    const metaLine = [slide.kicker, slide.section, slide.appendix ? 'appendix' : ''].filter(Boolean).join(' · ');
    if (metaLine) out.push(`_${cleanText(metaLine)}_`, '');
    if (slide.subtitle) out.push(cleanText(slide.subtitle), '');
    for (const el of slide.elements) mdElement(el, deck, out);
    if (slide.notes) out.push('> **Presenter notes**', ...cleanText(slide.notes).split('\n').map((l) => `> ${l}`), '');
  });
  if (deck.provenance.length) {
    out.push('## Data provenance', '', '| Item | Provenance | Confidence | Source |', '| --- | --- | ---: | --- |');
    for (const p of deck.provenance) {
      out.push(`| ${mdCell(p.item)} | ${p.provenance} | ${Math.round(p.confidence * 100)}% | ${mdCell(p.source)} |`);
    }
    out.push('');
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

function stripElementForJson(el: SlideElement): unknown {
  if (el.kind === 'svg') return { kind: 'svg', caption: el.caption ?? null, svgChars: el.svg.length };
  if (el.kind === 'columns') {
    return { kind: 'columns', left: el.left.map(stripElementForJson), right: el.right.map(stripElementForJson) };
  }
  return el;
}
/** Machine-readable appendix: deck structure (images by key/size) + raw data (omitted when redacted). */
export function deckAppendixJson(deck: Deck, data?: unknown): string {
  const r = deck.redaction;
  const isRedacted = Boolean(r && (r.boardName || r.netNames || r.partNumbers || r.refDes));
  const payload = {
    format: 'pcb-3d-studio-presentation-appendix',
    version: 1,
    deck: {
      title: deck.title, subtitle: deck.subtitle, author: isRedacted ? '' : deck.author,
      classification: deck.classification, revision: deck.revision,
      boardLabel: deck.boardLabel, dateIso: deck.dateIso,
      theme: deck.theme.id, redaction: deck.redaction,
      imageKeys: isRedacted ? [] : Object.keys(deck.images).sort().map((key) => ({
        key,
        mime: /^data:([^;]+);/.exec(deck.images[key])?.[1] ?? 'unknown',
        approxBytes: Math.floor((deck.images[key].length * 3) / 4),
      })),
      provenance: isRedacted
        ? deck.provenance.map((p) => ({
            ...p,
            item: p.item.replace(/\b[0-9a-f]{16,64}\b/gi, '[redacted-sha]'),
            source: p.source.replace(/\b[0-9a-f]{16,64}\b/gi, '[redacted-sha]'),
          }))
        : deck.provenance,
      slides: deck.slides.map((slide, i) => ({
        number: i + 1, id: slide.id, section: slide.section, kicker: slide.kicker,
        title: slide.title, subtitle: slide.subtitle ?? null, appendix: !!slide.appendix,
        notes: slide.notes, elements: slide.elements.map(stripElementForJson),
      })),
    },
    data: isRedacted ? null : (data ?? null),
    ...(isRedacted ? { redactionNote: 'Raw data payload omitted because deck redaction is enabled (fail-closed).' } : {}),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function csvField(s: string): string {
  return escapeCsvCell(cleanText(s));
}
function collectTables(elements: SlideElement[], acc: Array<Extract<SlideElement, { kind: 'table' }>>): void {
  for (const el of elements) {
    if (el.kind === 'table') acc.push(el);
    else if (el.kind === 'columns') { collectTables(el.left, acc); collectTables(el.right, acc); }
  }
}
/** Every table in the deck as CSV blocks headed by slide number + title. */
export function deckTablesCsv(deck: Deck): string {
  const blocks: string[] = [];
  deck.slides.forEach((slide, i) => {
    const tables: Array<Extract<SlideElement, { kind: 'table' }>> = [];
    collectTables(slide.elements, tables);
    tables.forEach((table, ti) => {
      const lines: string[] = [];
      lines.push(csvField(`Slide ${i + 1}: ${slide.title}${tables.length > 1 ? ` (table ${ti + 1})` : ''}`));
      if (table.caption) lines.push(csvField(table.caption));
      lines.push(table.columns.map(csvField).join(','));
      for (const row of table.rows) {
        lines.push(table.columns.map((_, ci) => csvField(row[ci] ?? '')).join(','));
      }
      blocks.push(lines.join('\r\n'));
    });
  });
  return blocks.length ? `${blocks.join('\r\n\r\n')}\r\n` : '';
}

/** Dated, sanitized download filename, e.g. `My-Board_2026-12-24_Rev-A.pptx`. */
export function presentationFileName(deck: Deck, ext: string): string {
  const sanitize = (s: string) => cleanText(s)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = sanitize(deck.boardLabel || deck.title) || 'presentation';
  const parts = [base.slice(0, 64).replace(/-+$/, '')];
  const date = datePart(deck);
  if (date) parts.push(date);
  if (deck.revision) parts.push(`Rev-${sanitize(deck.revision)}`);
  const cleanExt = ext.replace(/^\.+/, '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  return `${parts.filter(Boolean).join('_')}.${cleanExt}`;
}
