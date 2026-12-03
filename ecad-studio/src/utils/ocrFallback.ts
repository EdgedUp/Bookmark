import type { BomRow, PdfMatch } from '../types/ecad';

const OCR_DB_NAME = 'ecad-cross-probe-ocr';
const OCR_STORE_NAME = 'ocr-pages';

function openOcrDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(OCR_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OCR_STORE_NAME)) {
        db.createObjectStore(OCR_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedOcrMatches(cacheKey: string): Promise<PdfMatch[] | null> {
  try {
    const db = await openOcrDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(OCR_STORE_NAME, 'readonly');
      const store = tx.objectStore(OCR_STORE_NAME);
      const getReq = store.get(cacheKey);
      getReq.onsuccess = () => resolve((getReq.result as PdfMatch[]) ?? null);
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveCachedOcrMatches(cacheKey: string, matches: PdfMatch[]): Promise<void> {
  try {
    const db = await openOcrDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(OCR_STORE_NAME, 'readwrite');
      tx.objectStore(OCR_STORE_NAME).put(matches, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal in air-gapped environments
  }
}

export interface OcrRunResult {
  status: 'cached' | 'completed' | 'unavailable';
  matches: PdfMatch[];
  message: string;
}

/**
 * Modular client-side OCR hook for scanned/raster PDF pages.
 * Checks IndexedDB cache first; if uncached, attempts to load a local
 * Tesseract.js bundle if provided on window or installed locally.
 */
export async function runRasterPageOcr(
  docKey: string,
  page: number,
  canvas: HTMLCanvasElement | null,
  bomRows: BomRow[]
): Promise<OcrRunResult> {
  const cacheKey = `${docKey}:p${page}`;
  const cached = await getCachedOcrMatches(cacheKey);
  if (cached && cached.length > 0) {
    return {
      status: 'cached',
      matches: cached,
      message: `Restored ${cached.length} OCR matches from IndexedDB cache.`,
    };
  }

  const globalTess = (typeof window !== 'undefined'
    ? (window as unknown as { Tesseract?: { recognize: (img: HTMLCanvasElement, lang: string) => Promise<{ data: { words: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> } }> } }).Tesseract
    : undefined);

  if (!globalTess || !canvas) {
    return {
      status: 'unavailable',
      matches: [],
      message:
        'Raster page detected. Local Tesseract.js worker is not loaded in air-gapped bundle; vector PDFs are indexed natively.',
    };
  }

  const result = await globalTess.recognize(canvas, 'eng');
  const bomMap = new Map<string, string>();
  for (const row of bomRows) {
    for (const rd of row.refDesList) {
      bomMap.set(rd.toUpperCase(), row.id);
    }
  }

  const ocrMatches: PdfMatch[] = [];
  const words = result.data.words || [];
  words.forEach((w, idx) => {
    const tok = w.text.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const rowId = bomMap.get(tok);
    if (!rowId) return;
    ocrMatches.push({
      id: `ocr-${docKey}-p${page}-${idx}`,
      token: tok,
      parentRefDes: tok,
      bomRowId: rowId,
      matchType: 'refdes',
      page,
      box: {
        x: w.bbox.x0 / Math.max(1, canvas.width),
        y: w.bbox.y0 / Math.max(1, canvas.height),
        w: (w.bbox.x1 - w.bbox.x0) / Math.max(1, canvas.width),
        h: (w.bbox.y1 - w.bbox.y0) / Math.max(1, canvas.height),
        rotationDeg: 0,
      },
      source: 'ocr',
    });
  });

  await saveCachedOcrMatches(cacheKey, ocrMatches);
  return {
    status: 'completed',
    matches: ocrMatches,
    message: `OCR extracted ${ocrMatches.length} BOM matches on page ${page}.`,
  };
}
