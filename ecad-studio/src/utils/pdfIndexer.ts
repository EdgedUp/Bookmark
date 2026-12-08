import { pdfjsLib } from './pdfSetup';
import type {
  BomRow,
  ExclusionZone,
  NetMatch,
  PdfBox,
  PdfIndexResult,
  PdfMatch,
  PdfPageMeta,
} from '../types/ecad';

export const DEFAULT_EXCLUSION_ZONES: ExclusionZone[] = [
  { id: 'title-block', label: 'Title Block (Bottom-Right)', x: 0.64, y: 0.84, w: 0.36, h: 0.16 },
  { id: 'rev-table', label: 'Revision History (Top-Right)', x: 0.72, y: 0.0, w: 0.28, h: 0.15 },
];

export interface RawSpan {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baseline: number;
  axisPos: number;
  fontSize: number;
  rotationDeg: number;
}

export interface MergedTextRun {
  text: string;
  box: PdfBox;
}

function normalizeRotation(deg: number): number {
  const snapped = Math.round(deg / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

/**
 * Converts PDF.js text items into viewport-space spans and merges horizontally
 * (or vertically for 90°/270° rotated labels) contiguous spans such as "R" + "104".
 */
export function mergeSplitSpans(
  items: Array<{ str?: string; transform?: number[]; width?: number; height?: number }>,
  viewportTransform: number[],
  pageWidth: number,
  pageHeight: number
): MergedTextRun[] {
  const spans: RawSpan[] = [];

  for (const item of items) {
    const str = item.str ?? '';
    if (!str || !str.trim() || !item.transform) continue;

    const m = pdfjsLib.Util.transform(viewportTransform, item.transform);
    const tx = m[4];
    const ty = m[5];
    const vpScale = Math.hypot(viewportTransform[0], viewportTransform[1]) || 1;
    const fontSize = Math.max(4, Math.hypot(m[0], m[1]) || item.height || 10);
    // In viewport (y-down) coordinates, m[1] < 0 means +90 deg CCW on the page
    const rawDeg = (Math.atan2(-m[1], m[0]) * 180) / Math.PI;
    const rotationDeg = normalizeRotation(rawDeg);
    const spanW = Math.max(2, Math.abs((item.width ?? 0) * vpScale) || str.length * fontSize * 0.55);
    const spanH = fontSize;

    let x = tx;
    let y = ty - spanH * 0.85;
    let w = spanW;
    let h = spanH;
    let baseline = ty;
    let axisPos = tx;

    if (rotationDeg === 90) {
      x = tx - spanH * 0.85;
      y = ty - spanW;
      w = spanH;
      h = spanW;
      baseline = tx;
      axisPos = -ty;
    } else if (rotationDeg === 270) {
      x = tx - spanH * 0.15;
      y = ty;
      w = spanH;
      h = spanW;
      baseline = tx;
      axisPos = ty;
    } else if (rotationDeg === 180) {
      x = tx - spanW;
      y = ty - spanH * 0.15;
      baseline = ty;
      axisPos = -tx;
    }

    spans.push({
      str,
      x,
      y,
      w,
      h,
      baseline,
      axisPos,
      fontSize,
      rotationDeg,
    });
  }

  // Group by rotation + baseline cluster using strict weak ordering
  spans.sort((a, b) => {
    if (a.rotationDeg !== b.rotationDeg) return a.rotationDeg - b.rotationDeg;
    if (a.baseline !== b.baseline) return a.baseline - b.baseline;
    return a.axisPos - b.axisPos;
  });

  const clusters: Array<{
    rotationDeg: number;
    anchorBaseline: number;
    maxFontSize: number;
    items: RawSpan[];
  }> = [];
  for (const sp of spans) {
    const last = clusters[clusters.length - 1];
    if (
      last &&
      last.rotationDeg === sp.rotationDeg &&
      Math.abs(sp.baseline - last.anchorBaseline) <= Math.max(last.maxFontSize, sp.fontSize) * 0.45
    ) {
      last.items.push(sp);
      if (sp.fontSize > last.maxFontSize) last.maxFontSize = sp.fontSize;
    } else {
      clusters.push({
        rotationDeg: sp.rotationDeg,
        anchorBaseline: sp.baseline,
        maxFontSize: sp.fontSize,
        items: [sp],
      });
    }
  }

  const orderedSpans: RawSpan[] = [];
  for (const cluster of clusters) {
    cluster.items.sort((a, b) => a.axisPos - b.axisPos);
    orderedSpans.push(...cluster.items);
  }

  const merged: MergedTextRun[] = [];
  let cur: {
    text: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    baseline: number;
    lastEnd: number;
    fontSize: number;
    rotationDeg: number;
  } | null = null;

  const flush = () => {
    if (!cur) return;
    merged.push({
      text: cur.text,
      box: {
        x: Math.max(0, cur.x1 / pageWidth),
        y: Math.max(0, cur.y1 / pageHeight),
        w: Math.max(0.002, (cur.x2 - cur.x1) / pageWidth),
        h: Math.max(0.002, (cur.y2 - cur.y1) / pageHeight),
        rotationDeg: cur.rotationDeg,
      },
    });
    cur = null;
  };

  for (const sp of orderedSpans) {
    const spanLen = sp.rotationDeg === 90 || sp.rotationDeg === 270 ? sp.h : sp.w;
    const charW = spanLen / Math.max(1, sp.str.length);
    const sameLine =
      cur &&
      cur.rotationDeg === sp.rotationDeg &&
      Math.abs(cur.baseline - sp.baseline) <= Math.max(cur.fontSize, sp.fontSize) * 0.45;

    const gap = cur ? sp.axisPos - cur.lastEnd : 0;
    const maxGap = Math.max(sp.fontSize * 0.75, charW * 1.4);

    if (cur && sameLine && gap >= -charW * 0.8 && gap <= maxGap) {
      cur.text += sp.str;
      cur.x1 = Math.min(cur.x1, sp.x);
      cur.y1 = Math.min(cur.y1, sp.y);
      cur.x2 = Math.max(cur.x2, sp.x + sp.w);
      cur.y2 = Math.max(cur.y2, sp.y + sp.h);
      cur.lastEnd = Math.max(cur.lastEnd, sp.axisPos + spanLen);
    } else {
      flush();
      cur = {
        text: sp.str,
        x1: sp.x,
        y1: sp.y,
        x2: sp.x + sp.w,
        y2: sp.y + sp.h,
        baseline: sp.baseline,
        lastEnd: sp.axisPos + spanLen,
        fontSize: sp.fontSize,
        rotationDeg: sp.rotationDeg,
      };
    }
  }
  flush();

  return merged;
}

export function isInExclusionZone(box: PdfBox, zones: ExclusionZone[]): boolean {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return zones.some((z) => cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h);
}

const NON_REFDES_IGNORE = new Set([
  'REV1', 'REV2', 'REV3', 'DWG1', 'SHEET1', 'SHEET2', 'PAGE1', 'PAGE2',
  'PIN1', 'PIN2', 'VCC', 'VDD', 'GND', 'VSS', 'MIL1', 'IPC1',
]);

function resolveSubUnit(
  token: string,
  bomRefDesSet: Set<string>
): { parent: string; subUnit?: string } | null {
  if (bomRefDesSet.has(token)) {
    return { parent: token };
  }
  // Multi-unit alpha suffix: U1A, U1B -> U1
  const alphaSub = /^([A-Z]+\d+)([A-Z])$/.exec(token);
  if (alphaSub && bomRefDesSet.has(alphaSub[1])) {
    return { parent: alphaSub[1], subUnit: token };
  }
  // Multi-unit dash suffix: U1-1, U1-2 -> U1
  const dashSub = /^([A-Z]+\d+)-(\d+|[A-Z])$/.exec(token);
  if (dashSub && bomRefDesSet.has(dashSub[1])) {
    return { parent: dashSub[1], subUnit: token };
  }
  return null;
}

export interface IndexPdfOptions {
  docType: 'schematic' | 'pba';
  fileName: string;
  excludeZones?: ExclusionZone[];
  onProgress?: (pct: number, page: number, totalPages: number) => void;
}

export async function indexPdfDocument(
  pdfBytes: Uint8Array,
  bomRows: BomRow[],
  options: IndexPdfOptions
): Promise<PdfIndexResult> {
  const t0 = performance.now();
  const excludeZones = options.excludeZones ?? [];

  const bomRefDesSet = new Set<string>();
  const refDesToRowId: Record<string, string> = {};
  const findNumberToRowIds: Record<string, string[]> = {};

  for (const row of bomRows) {
    for (const rd of row.refDesList) {
      const up = rd.toUpperCase();
      bomRefDesSet.add(up);
      if (!refDesToRowId[up]) refDesToRowId[up] = row.id;
    }
    if (row.findNumber) {
      const fn = row.findNumber.trim().toUpperCase();
      if (!findNumberToRowIds[fn]) findNumberToRowIds[fn] = [];
      findNumberToRowIds[fn].push(row.id);
    }
  }

  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(0),
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;

  const pages: PdfPageMeta[] = [];
  const matches: PdfMatch[] = [];
  const byParentRefDes: Record<string, PdfMatch[]> = {};
  const byToken: Record<string, PdfMatch[]> = {};
  const byFindNumber: Record<string, PdfMatch[]> = {};
  const nets: Record<string, NetMatch[]> = {};
  const orphanTokens: Array<{ token: string; page: number; box: PdfBox }> = [];
  const rawRunsByPage: Record<number, MergedTextRun[]> = {};
  const rasterPages: number[] = [];

  const pushMatch = (m: PdfMatch) => {
    matches.push(m);
    if (m.matchType === 'refdes') {
      if (!byParentRefDes[m.parentRefDes]) byParentRefDes[m.parentRefDes] = [];
      byParentRefDes[m.parentRefDes].push(m);
      if (!byToken[m.token]) byToken[m.token] = [];
      byToken[m.token].push(m);
    } else {
      if (!byFindNumber[m.token]) byFindNumber[m.token] = [];
      byFindNumber[m.token].push(m);
    }
  };

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const items = textContent.items as Array<{
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    }>;

    const hasText = items.some((it) => Boolean(it.str && it.str.trim()));
    pages.push({
      page: p,
      width: viewport.width,
      height: viewport.height,
      hasText,
      isRaster: !hasText,
    });
    if (!hasText) {
      rasterPages.push(p);
    }

    const runs = mergeSplitSpans(items, viewport.transform, viewport.width, viewport.height);
    rawRunsByPage[p] = runs;
    let runIdx = 0;

    for (const run of runs) {
      runIdx += 1;
      if (excludeZones.length && isInExclusionZone(run.box, excludeZones)) continue;

      const rawUpper = run.text.toUpperCase();
      const trimmedRun = rawUpper.trim();
      const isExplicitBalloon = (tok: string) => /^\(\d{1,4}\)$|^FN\d{1,4}$/.test(tok);
      const hasDimensionOrUnit = /\d\.\d|MM\b|IN\b|MIL\b|%|OHM|PF\b|NF\b|UF\b|KHZ|MHZ|V\b|MA\b/.test(trimmedRun);
      // Extract power rails & signal net labels for Schematic Net Probing
      if (options.docType === 'schematic') {
        const netRegex = /(?:[+-]\d+(?:\.\d+)?V(?:CC|DD|SS)?|\b(?:GND|AGND|DGND|VCC|VDD|VSS|VBAT|VREF|CLK_[A-Z0-9_]+|SPI_[A-Z0-9_]+|I2C_[A-Z0-9_]+|UART_[A-Z0-9_]+|RST_N|RESET_N)\b)/g;
        let netExec: RegExpExecArray | null;
        while ((netExec = netRegex.exec(rawUpper)) !== null) {
          const netName = netExec[0];
          const sr = netExec.index / Math.max(1, rawUpper.length);
          const lr = netName.length / Math.max(1, rawUpper.length);
          const nBox: PdfBox = {
            x: run.box.x + (run.box.rotationDeg === 0 ? run.box.w * sr : 0),
            y: run.box.y + (run.box.rotationDeg === 90 || run.box.rotationDeg === 270 ? run.box.h * sr : 0),
            w: run.box.rotationDeg === 0 ? Math.max(0.01, run.box.w * lr) : run.box.w,
            h: run.box.rotationDeg === 90 || run.box.rotationDeg === 270 ? Math.max(0.01, run.box.h * lr) : run.box.h,
            rotationDeg: run.box.rotationDeg,
          };
          if (!nets[netName]) nets[netName] = [];
          nets[netName].push({ net: netName, page: p, box: nBox });
        }
      }

      // Split run into candidate tokens with boundaries so substrings inside P/Ns or nets are not falsely matched
      const tokenRegex = /(?<![A-Z0-9_])([A-Z]{1,4}\d{1,5}(?:-[A-Z0-9]+|[A-Z])?|\(\d{1,4}\)|FN\d{1,4}|\d{1,4})(?![A-Z0-9_])/g;
      let matchExec: RegExpExecArray | null;
      while ((matchExec = tokenRegex.exec(rawUpper)) !== null) {
        const rawTok = matchExec[0];
        const cleanTok = rawTok.replace(/[()]/g, '').replace(/^FN/, '');
        const startRatio = matchExec.index / Math.max(1, rawUpper.length);
        const lenRatio = rawTok.length / Math.max(1, rawUpper.length);
        const subBox: PdfBox = {
          x: run.box.x + (run.box.rotationDeg === 0 ? run.box.w * startRatio : 0),
          y: run.box.y + (run.box.rotationDeg === 90 || run.box.rotationDeg === 270 ? run.box.h * startRatio : 0),
          w: run.box.rotationDeg === 0 ? Math.max(0.008, run.box.w * lenRatio) : run.box.w,
          h: run.box.rotationDeg === 90 || run.box.rotationDeg === 270 ? Math.max(0.008, run.box.h * lenRatio) : run.box.h,
          rotationDeg: run.box.rotationDeg,
        };

        // 1. Check RefDes / Multi-Unit match
        const resolved = resolveSubUnit(rawTok, bomRefDesSet);
        if (resolved) {
          pushMatch({
            id: `${options.docType}-p${p}-${runIdx}-${matchExec.index}`,
            token: rawTok,
            parentRefDes: resolved.parent,
            subUnit: resolved.subUnit,
            bomRowId: refDesToRowId[resolved.parent] ?? null,
            matchType: 'refdes',
            page: p,
            box: subBox,
            source: 'vector',
          });
          continue;
        }

        // 2. Check PBA Find Number balloon match (explicit balloon or short non-dimension label)
        if (
          options.docType === 'pba' &&
          /^\d{1,4}$/.test(cleanTok) &&
          findNumberToRowIds[cleanTok] &&
          (isExplicitBalloon(rawTok) || (trimmedRun.length <= 10 && !hasDimensionOrUnit))
        ) {
          const rowIds = findNumberToRowIds[cleanTok];
          pushMatch({
            id: `${options.docType}-fn-p${p}-${runIdx}-${matchExec.index}`,
            token: cleanTok,
            parentRefDes: cleanTok,
            bomRowId: rowIds[0] ?? null,
            matchType: 'findNumber',
            page: p,
            box: subBox,
            source: 'vector',
          });
          continue;
        }

        // 3. Collect orphan RefDes-like tokens for DFM/QA Audit & omitted DNP verification
        if (
          /^(R|C|L|U|Q|D|J|P|TP|FB|CR|VR|SW|Y|T|K|F|S|FL|RN|CON|HDR|LED|XTAL|MP|MH|JP|BT|DS|E|W|X|Z|RT|RV|TVS|PS|SH)\d{1,4}[A-Z]?$/.test(
            rawTok
          ) &&
          !NON_REFDES_IGNORE.has(rawTok)
        ) {
          orphanTokens.push({ token: rawTok, page: p, box: subBox });
        }
      }
    }

    if (options.onProgress) {
      options.onProgress(Math.round((p / pageCount) * 100), p, pageCount);
    }
    if (pageCount > 1 && p < pageCount) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  await pdf.destroy();

  return {
    docType: options.docType,
    fileName: options.fileName,
    pageCount,
    pages,
    matches,
    byParentRefDes,
    byToken,
    byFindNumber,
    nets,
    orphanTokens,
    rawRunsByPage,
    rasterPages,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
