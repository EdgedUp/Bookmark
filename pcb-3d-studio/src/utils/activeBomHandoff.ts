import { safeStorageSet } from './safeStorage';
import { readRawAppStorage } from './appStorage';

export const ACTIVE_BOM_STORAGE_KEY = 'dla-milspec-active-bom-v1';

export interface ActiveProjectBomRecord {
  version: 1;
  updatedAt: string;
  source: string;
  fileName: string;
  text: string;
  rowCount: number;
}

export interface BomExportableRow {
  refDes: string;
  partNumber: string;
  packageName: string;
  side: string;
  mount: string;
  populate: string;
  pinCount: number;
  extras?: Record<string, string>;
}

const NUMERIC_CELL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * Single shared CSV encoder with formula-injection neutralization:
 * trims leading whitespace when testing for dangerous prefixes
 * (`=`, `+`, `-`, `@`, `|`, `\t`, `\r`), exempting genuine numeric literals.
 */
export function escapeCsvCell(value: unknown): string {
  let s = String(value ?? '');
  const trimmed = s.trimStart();
  if (
    trimmed.length > 0 &&
    !NUMERIC_CELL_RE.test(trimmed) &&
    /^[=+\-@|\t\r]/.test(trimmed)
  ) {
    s = `'${s}`;
  } else if (/^[\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializePcbBomToCsv(rows: readonly BomExportableRow[], extraColumns: readonly string[] = []): string {
  const header = ['RefDes', 'Part Number', 'Package', 'Side', 'Mount', 'Populate', 'Pins', ...extraColumns];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    const cells = [
      row.refDes,
      row.partNumber,
      row.packageName,
      row.side,
      row.mount,
      row.populate,
      row.pinCount,
      ...extraColumns.map((col) => row.extras?.[col] ?? ''),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function saveActiveProjectBom(
  rows: readonly BomExportableRow[],
  extraColumns: readonly string[] = [],
  fileName?: string | null,
): boolean {
  if (!rows.length) return false;
  const text = serializePcbBomToCsv(rows, extraColumns);
  const record: ActiveProjectBomRecord = {
    version: 1,
    updatedAt: new Date().toISOString(),
    source: 'pcb-3d-viewer',
    fileName: fileName || 'pcb-3d-bom.csv',
    text,
    rowCount: rows.length,
  };
  const res = safeStorageSet(ACTIVE_BOM_STORAGE_KEY, JSON.stringify(record));
  return res.ok;
}

export function loadActiveProjectBom(): ActiveProjectBomRecord | null {
  try {
    const raw = readRawAppStorage(ACTIVE_BOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveProjectBomRecord>;
    if (!parsed || typeof parsed.text !== 'string' || !parsed.text.trim()) return null;
    return {
      version: 1,
      updatedAt: String(parsed.updatedAt || ''),
      source: String(parsed.source || 'finder'),
      fileName: String(parsed.fileName || 'active-project-bom.csv'),
      text: parsed.text,
      rowCount: Number(parsed.rowCount) || parsed.text.split(/\r?\n/).filter((l) => l.trim()).length,
    };
  } catch {
    return null;
  }
}
