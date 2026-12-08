import readExcelFile from 'read-excel-file/universal-single-thread';
import type { BomColumnKey, BomColumnMapping, BomParseResult, BomRow } from '../types/ecad';

function detectDelimiter(text: string): ',' | '\t' | ';' {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  let inQuotes = false;
  let commas = 0;
  let tabs = 0;
  let semis = 0;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === '\t') tabs += 1;
      else if (ch === ';') semis += 1;
    }
  }
  if (commas > 0) return ',';
  if (tabs > 0) return '\t';
  if (semis > 0) return ';';
  return ',';
}

export function parseDelimitedText(rawText: string): unknown[][] {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  if (!text) return [];
  const delim = detectDelimiter(text);
  const rows: unknown[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field === '') {
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }
  return rows;
}


const HEADER_ALIASES: Record<BomColumnKey, string[]> = {
  findNumber: ['find no', 'find #', 'find number', 'find', 'item no', 'item #', 'item', 'fn', 'balloon', 'callout'],
  refDes: ['refdes', 'ref des', 'reference designator', 'reference designators', 'designator', 'designators', 'reference', 'ref'],
  partNumber: ['part number', 'part no', 'p/n', 'pn', 'mpn', 'mil-spec', 'milspec', 'smd', 'manufacturer part'],
  description: ['description', 'nomenclature', 'part description', 'desc', 'title', 'name'],
  quantity: ['qty', 'quantity', 'qnty', 'count'],
  manufacturer: ['manufacturer', 'mfr', 'mfgr', 'vendor', 'cage', 'mfg', 'supplier'],
};

function normHeader(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Expands compressed reference designator expressions into discrete uppercase tokens:
 * - Comma/semicolon/whitespace: "R1, R2; R3" -> ["R1", "R2", "R3"]
 * - Full-prefix ranges: "C10-C15" -> ["C10", "C11", "C12", "C13", "C14", "C15"]
 * - Prefix-less tail ranges: "R101-105" -> ["R101", "R102", "R103", "R104", "R105"]
 * - Alpha sub-unit ranges: "U1A-U1D" -> ["U1A", "U1B", "U1C", "U1D"]
 */
export function expandRefDesString(raw: string): string[] {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/([A-Z0-9])\s+\b(?:THRU|THROUGH|TO)\b\s+([A-Z0-9])/g, '$1-$2')
    .replace(/[;|\n\r]+/g, ',')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ',');

  if (!cleaned) return [];

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const out: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (tok: string) => {
    const t = tok.trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  };

  for (const part of parts) {
    // 1. Alpha suffix range: U1A-U1D or U1A-D
    const alphaRange = /^([A-Z]+\d+)([A-Z])-([A-Z]+\d+)?([A-Z])$/.exec(part);
    if (alphaRange) {
      const prefix = alphaRange[1];
      const startCh = alphaRange[2].charCodeAt(0);
      const endPrefix = alphaRange[3];
      const endCh = alphaRange[4].charCodeAt(0);
      if ((!endPrefix || endPrefix === prefix) && endCh >= startCh && endCh - startCh <= 26) {
        for (let c = startCh; c <= endCh; c += 1) {
          pushUnique(`${prefix}${String.fromCharCode(c)}`);
        }
        continue;
      }
    }

    // 2. Numeric range with or without repeated prefix: C10-C15 or R101-105
    const numRange = /^([A-Z]+)(\d+)-([A-Z]+)?(\d+)$/.exec(part);
    if (numRange) {
      const p1 = numRange[1];
      const n1 = parseInt(numRange[2], 10);
      const p2 = numRange[3];
      const n2 = parseInt(numRange[4], 10);
      if ((!p2 || p2 === p1) && n2 >= n1 && n2 - n1 <= 500) {
        const padLen = numRange[2].length > 1 && numRange[2].startsWith('0') ? numRange[2].length : 0;
        for (let n = n1; n <= n2; n += 1) {
          const numStr = padLen > 0 ? String(n).padStart(padLen, '0') : String(n);
          pushUnique(`${p1}${numStr}`);
        }
        continue;
      }
    }

    // 3. Single token (strip stray punctuation)
    const single = part.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
    if (single) pushUnique(single);
  }

  return out;
}

export function detectHeaderRowAndMapping(matrix: unknown[][]): {
  headerRowIndex: number;
  headers: string[];
  mapping: BomColumnMapping;
  score: number;
} {
  const scanLimit = Math.min(matrix.length, 25);
  let bestRowIdx = 0;
  let bestScore = -1;
  let bestMapping: BomColumnMapping = {
    findNumber: null,
    refDes: null,
    partNumber: null,
    description: null,
    quantity: null,
    manufacturer: null,
  };

  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r] || [];
    if (row.length < 2) continue;

    const candidate: BomColumnMapping = {
      findNumber: null,
      refDes: null,
      partNumber: null,
      description: null,
      quantity: null,
      manufacturer: null,
    };
    const usedCols = new Set<number>();
    let score = 0;

    const keys: BomColumnKey[] = ['refDes', 'partNumber', 'findNumber', 'description', 'quantity', 'manufacturer'];
    for (const key of keys) {
      const aliases = HEADER_ALIASES[key];
      let bestCol = -1;
      let bestColScore = 0;

      for (let c = 0; c < row.length; c += 1) {
        if (usedCols.has(c)) continue;
        const cell = normHeader(row[c]);
        if (!cell) continue;

        for (let aIdx = 0; aIdx < aliases.length; aIdx += 1) {
          const alias = aliases[aIdx];
          if (cell === alias) {
            const s = 100 - aIdx;
            if (s > bestColScore) {
              bestColScore = s;
              bestCol = c;
            }
          } else if (cell.includes(alias) && cell.length <= alias.length + 14) {
            const s = 60 - aIdx;
            if (s > bestColScore) {
              bestColScore = s;
              bestCol = c;
            }
          }
        }
      }

      if (bestCol >= 0) {
        candidate[key] = bestCol;
        usedCols.add(bestCol);
        score += bestColScore + (key === 'refDes' || key === 'partNumber' ? 40 : 0);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = r;
      bestMapping = candidate;
    }
  }

  const headerRow = matrix[bestRowIdx] || [];
  const headers = headerRow.map((cell, idx) => {
    const t = String(cell ?? '').trim();
    return t || `Col ${idx + 1}`;
  });

  return {
    headerRowIndex: bestRowIdx,
    headers,
    mapping: bestMapping,
    score: bestScore,
  };
}

export function selectBestBomSheet(
  sheetsByName: Record<string, unknown[][]>,
  sheetNames: string[]
): string {
  if (!sheetNames.length) return '';
  let bestSheet = sheetNames[0];
  let bestTotal = -Infinity;

  for (const name of sheetNames) {
    const matrix = sheetsByName[name] || [];
    if (!matrix.length) continue;
    const det = detectHeaderRowAndMapping(matrix);
    let dataRows = 0;
    for (let r = det.headerRowIndex + 1; r < matrix.length; r += 1) {
      const row = matrix[r];
      if (row && row.some((c) => String(c ?? '').trim() !== '')) {
        dataRows += 1;
        if (dataRows >= 5) break;
      }
    }
    const total =
      det.score +
      (det.mapping.refDes !== null ? 30 : 0) +
      (det.mapping.partNumber !== null ? 20 : 0) +
      (dataRows > 0 ? 25 + dataRows : 0);
    if (total > bestTotal) {
      bestTotal = total;
      bestSheet = name;
    }
  }

  return bestSheet;
}

export function parseBomMatrix(
  matrix: unknown[][],
  fileName: string,
  overrideHeaderRowIndex?: number,
  overrideMapping?: BomColumnMapping
): BomParseResult {
  const detected = detectHeaderRowAndMapping(matrix);
  const headerRowIndex = overrideHeaderRowIndex !== undefined ? overrideHeaderRowIndex : detected.headerRowIndex;
  const headerRow = matrix[headerRowIndex] || [];
  const headers = headerRow.map((cell, idx) => {
    const t = String(cell ?? '').trim();
    return t || `Col ${idx + 1}`;
  });
  const mapping = overrideMapping ?? detected.mapping;

  const rows: BomRow[] = [];
  const refDesToRowId: Record<string, string> = {};
  const findNumberToRowIds: Record<string, string[]> = {};

  const cellStr = (row: unknown[], col: number | null): string => {
    if (col === null || col < 0 || col >= row.length) return '';
    return String(row[col] ?? '').trim();
  };

  for (let r = headerRowIndex + 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r];
    if (!rawRow || rawRow.every((c) => String(c ?? '').trim() === '')) continue;

    const findNumber = cellStr(rawRow, mapping.findNumber);
    const refDesRaw = cellStr(rawRow, mapping.refDes);
    const partNumber = cellStr(rawRow, mapping.partNumber);
    const description = cellStr(rawRow, mapping.description);
    const qtyStr = cellStr(rawRow, mapping.quantity);
    const manufacturer = cellStr(rawRow, mapping.manufacturer);

    if (!refDesRaw && !partNumber && !findNumber) continue;

    const refDesList = expandRefDesString(refDesRaw);
    const cleanedQty = qtyStr.replace(/[^0-9.]/g, '');
    const parsedQty = cleanedQty !== '' ? parseFloat(cleanedQty) : NaN;
    const quantity =
      Number.isFinite(parsedQty) && parsedQty >= 0
        ? parsedQty
        : Math.max(1, refDesList.length || 1);

    const id = `bom-${r}`;
    rows.push({
      id,
      rowIndex: r,
      findNumber,
      refDesRaw,
      refDesList,
      partNumber,
      description,
      quantity,
      manufacturer,
    });

    for (const rd of refDesList) {
      if (!refDesToRowId[rd]) refDesToRowId[rd] = id;
    }

    if (findNumber) {
      const fnKey = findNumber.toUpperCase();
      if (!findNumberToRowIds[fnKey]) findNumberToRowIds[fnKey] = [];
      findNumberToRowIds[fnKey].push(id);
    }
  }

  return {
    fileName,
    rows,
    rawMatrix: matrix,
    headerRowIndex,
    headers,
    mapping,
    refDesToRowId,
    findNumberToRowIds,
  };
}

function normalizeSheetCell(cell: unknown): unknown {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10);
  }
  return cell;
}

export function parseBomText(rawText: string, fileName = 'active-project-bom.csv'): BomParseResult {
  let matrix = parseDelimitedText(rawText);
  let overrideIdx: number | undefined;
  let overrideMap: BomColumnMapping | undefined;
  if (matrix.length > 0) {
    const det = detectHeaderRowAndMapping(matrix);
    const maxCols = matrix.reduce((m, r) => Math.max(m, r.length), 0);
    if (det.mapping.refDes === null && det.mapping.partNumber === null && maxCols === 1) {
      const firstCell = normHeader(matrix[0]?.[0]);
      const looksLikeHeader = HEADER_ALIASES.partNumber.includes(firstCell) || firstCell === 'part number';
      if (!looksLikeHeader) {
        matrix = [['Part Number'], ...matrix];
      }
      overrideIdx = 0;
      overrideMap = {
        findNumber: null,
        refDes: null,
        partNumber: 0,
        description: null,
        quantity: null,
        manufacturer: null,
      };
    }
  }
  const parsed = parseBomMatrix(matrix, fileName, overrideIdx, overrideMap);
  return {
    ...parsed,
    sheetNames: ['CSV'],
    activeSheetName: 'CSV',
    sheetsByName: { CSV: matrix },
  };
}

export async function parseBomFile(file: File): Promise<BomParseResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xls')) {
    throw new Error('Legacy binary .xls files are not supported. Please re-save as .xlsx or .csv.');
  }

  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = await file.text();
    return parseBomText(text, file.name);
  }

  const buf = await file.arrayBuffer();
  const sheets = await readExcelFile(buf);
  if (!sheets.length) {
    throw new Error('No worksheets found in BOM file.');
  }

  const sheetNames: string[] = [];
  const sheetsByName: Record<string, unknown[][]> = {};
  for (const s of sheets) {
    const name = s.sheet || `Sheet ${sheetNames.length + 1}`;
    sheetNames.push(name);
    sheetsByName[name] = (s.data || []).map((row) => row.map(normalizeSheetCell));
  }

  const activeSheetName = selectBestBomSheet(sheetsByName, sheetNames);
  const matrix = sheetsByName[activeSheetName] || [];
  const parsed = parseBomMatrix(matrix, file.name);
  return {
    ...parsed,
    sheetNames,
    activeSheetName,
    sheetsByName,
  };
}
