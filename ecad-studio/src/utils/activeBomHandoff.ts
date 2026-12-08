import type { BomRow } from '../types/ecad';
import { isBomRowMarkedDnp } from './dnpVerifier';

export const ACTIVE_BOM_STORAGE_KEY = 'dla-milspec-active-bom-v1';

export interface ActiveProjectBomRecord {
  version: 1;
  updatedAt: string;
  source: string;
  fileName: string;
  text: string;
  rowCount: number;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeBomRowsToCsv(rows: BomRow[]): string {
  const header = ['RefDes', 'Part Number', 'Qty', 'Description', 'Manufacturer', 'DNP'].join(',');
  const lines = rows.map((row) =>
    [
      row.refDesRaw || row.refDesList.join(', '),
      row.partNumber || '',
      row.quantity,
      row.description || '',
      row.manufacturer || '',
      isBomRowMarkedDnp(row) ? 'DNP' : '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...lines].join('\n');
}

export function saveActiveProjectBomFromRows(rows: BomRow[], fileName?: string | null): boolean {
  if (!rows.length) return false;
  const text = serializeBomRowsToCsv(rows);
  const record: ActiveProjectBomRecord = {
    version: 1,
    updatedAt: new Date().toISOString(),
    source: 'ecad-studio',
    fileName: fileName || 'ecad-studio-bom.csv',
    text,
    rowCount: rows.length,
  };
  try {
    window.localStorage.setItem(ACTIVE_BOM_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveProjectBom(): ActiveProjectBomRecord | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_BOM_STORAGE_KEY);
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
