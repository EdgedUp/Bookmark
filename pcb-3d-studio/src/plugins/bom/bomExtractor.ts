import readExcelFile from 'read-excel-file/universal-single-thread';
import type { BomRow } from '../../core/pluginTypes';

/** RFC-4180 quote-aware CSV/TSV parser. */
export function parseDelimitedText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

/** Expand comma/space-separated RefDes lists including ranges such as `R1-R4, R7`. */
export function expandRefDesList(raw: string): string[] {
  const out: string[] = [];
  const tokens = String(raw || '')
    .replace(/\s*[-–]\s*/g, '-')
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const rangeMatch = /^([A-Za-z_]+)(\d+)\s*[-–]\s*(?:([A-Za-z_]+))?(\d+)$/.exec(token);
    if (rangeMatch) {
      const prefix = rangeMatch[1];
      const prefixEnd = rangeMatch[3];
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[4]);
      if (
        (!prefixEnd || prefixEnd.toUpperCase() === prefix.toUpperCase()) &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        end >= start &&
        end - start <= 500
      ) {
        const pad = rangeMatch[2].length;
        for (let n = start; n <= end; n++) {
          const numStr = rangeMatch[2].startsWith('0') ? String(n).padStart(pad, '0') : String(n);
          out.push(`${prefix}${numStr}`);
        }
        continue;
      }
    }
    out.push(token);
  }
  return out;
}

export interface ExternalBomMergeResult {
  rows: BomRow[];
  extraColumns: string[];
  matchedCount: number;
  externalRowCount: number;
}

function normKey(s: string): string {
  return String(s || '').trim().toUpperCase();
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h));
    if (idx >= 0) return idx;
  }
  return -1;
}

/** Merge parsed external BOM table rows into board BomRows by RefDes or Part Number. */
export function mergeExternalBomTable(baseRows: readonly BomRow[], table: string[][]): ExternalBomMergeResult {
  if (table.length < 2) {
    return { rows: [...baseRows], extraColumns: [], matchedCount: 0, externalRowCount: 0 };
  }
  const headers = table[0].map((h, i) => String(h || '').trim() || `Col${i + 1}`);
  const refCol = findColumnIndex(headers, [/^ref\s*des$/i, /^reference/i, /^designator/i, /^ref$/i]);
  const partCol = findColumnIndex(headers, [/^part\s*(?:number|no|#)?$/i, /^mpn$/i, /^p\/n$/i, /^manufacturer\s*part/i]);

  const extraColumns: string[] = [];
  for (let i = 0; i < headers.length; i++) {
    if (i === refCol) continue;
    extraColumns.push(headers[i]);
  }

  const byRef = new Map<string, Record<string, string>>();
  const byPart = new Map<string, Record<string, string>>();
  let externalRowCount = 0;

  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    if (!cells || !cells.some((c) => String(c || '').trim().length > 0)) continue;
    externalRowCount++;
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (c === refCol) continue;
      const val = String(cells[c] ?? '').trim();
      if (val) record[headers[c]] = val;
    }

    if (refCol >= 0) {
      const refs = expandRefDesList(String(cells[refCol] ?? ''));
      for (const ref of refs) {
        byRef.set(normKey(ref), record);
      }
    }
    if (partCol >= 0) {
      const pn = normKey(String(cells[partCol] ?? ''));
      if (pn && !byPart.has(pn)) {
        byPart.set(pn, record);
      }
    }
  }

  let matchedCount = 0;
  const rows = baseRows.map((row) => {
    const refMatch = byRef.get(normKey(row.refDes));
    const partMatch = !refMatch && row.partNumber ? byPart.get(normKey(row.partNumber)) : undefined;
    const hit = refMatch || partMatch;
    if (!hit) return { ...row, matchedExternal: false };
    matchedCount++;
    return {
      ...row,
      extras: { ...row.extras, ...hit },
      matchedExternal: true,
    };
  });

  return { rows, extraColumns, matchedCount, externalRowCount };
}

export async function parseExternalBomFile(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    const buf = await file.arrayBuffer();
    const sheets = await readExcelFile(buf);
    const rawRows = sheets[0]?.data ?? [];
    return rawRows.map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : String(cell).trim())));
  }
  const text = await file.text();
  return parseDelimitedText(text);
}

/** Collect all unique attribute keys present across board components. */
export function collectAttributeColumns(rows: readonly BomRow[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row.attributes)) {
      seen.add(k);
    }
  }
  return [...seen];
}
