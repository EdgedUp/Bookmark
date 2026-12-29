import type { BomRow } from '../../core/pluginTypes';
import { escapeCsvCell, serializePcbBomToCsv } from '../../utils/activeBomHandoff';

function xmlEscape(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

import { downloadTextFile } from '../../utils/exportPipeline';
import { whatIfBanner } from './virtualDepop';

function triggerDownload(content: string, filename: string, mime: string, sourceSha256?: string | null): void {
  // Text path so ExportGateway redaction scrubs every field
  // (including WHAT-IF refDes) and fails closed on leaks.
  downloadTextFile(content, filename, mime,
    sourceSha256 === undefined ? undefined : { sourceSha256 });
}

const isRemoved = (row: BomRow, removed?: ReadonlySet<string>): boolean =>
  Boolean(removed && (removed.has(row.id) || removed.has(row.refDes)));

/** Accessory (non-PCB) rows carry Quantity/Category/Source in extras;
 *  surface those columns automatically so qty/part survive every export
 *  path. Values still pass through downloadTextFile redaction scrubbing. */
export function withAccessoryBomColumns(
  rows: readonly BomRow[],
  extraColumns: readonly string[],
): string[] {
  if (!rows.some((r) => r.extras?._source === 'user-accessory')) return [...extraColumns];
  return [...extraColumns, ...['Quantity', 'Category', 'Source'].filter((c) => !extraColumns.includes(c))];
}

/** Count PCB vs user-added accessory rows for export summaries and UI headers. */
export function countBomRowsBreakdown(rows: readonly BomRow[]): {
  total: number;
  pcb: number;
  accessory: number;
} {
  let accessory = 0;
  for (const r of rows) {
    if (r.extras?._source === 'user-accessory') accessory += 1;
  }
  return { total: rows.length, pcb: rows.length - accessory, accessory };
}

export function formatBomExportSummary(rows: readonly BomRow[]): string {
  const { pcb, accessory } = countBomRowsBreakdown(rows);
  if (accessory === 0) return `${pcb} PCB`;
  return `${pcb} PCB + ${accessory} accessory`;
}

export function serializeBomCsv(
  rows: readonly BomRow[],
  extraColumns: readonly string[],
  removedComponentIds?: ReadonlySet<string>,
  jumperCount = 0,
  scenarioName?: string | null,
): string {
  extraColumns = withAccessoryBomColumns(rows, extraColumns);
  const removedRows = rows.filter((r) => isRemoved(r, removedComponentIds));
  const banner = whatIfBanner(removedRows.map((r) => r.refDes), jumperCount, scenarioName);
  if (!banner) return serializePcbBomToCsv(rows, extraColumns);
  const header = ['RefDes', 'Part Number', 'Package', 'Side', 'Mount', 'Populate', 'Pins', 'What-If Status', ...extraColumns];
  const lines = [`# ${banner}`, header.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push([
      row.refDes, row.partNumber, row.packageName, row.side, row.mount,
      row.populate, row.pinCount,
      isRemoved(row, removedComponentIds) ? 'Virtually removed (what-if)' : '',
      ...extraColumns.map((c) => row.extras[c] ?? ''),
    ].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function exportBomCsv(rows: readonly BomRow[], extraColumns: readonly string[], boardName: string, sourceSha256?: string | null, removedComponentIds?: ReadonlySet<string>, jumperCount = 0, scenarioName?: string | null): void {
  const csv = '\uFEFF' + serializeBomCsv(rows, extraColumns, removedComponentIds, jumperCount, scenarioName);
  const safeName = (boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
  triggerDownload(csv, `${safeName}-bom.csv`, 'text/csv;charset=utf-8', sourceSha256);
}

/** Build an Excel-compatible SpreadsheetML 2003 `.xls` file with zero external dependencies. */
export function buildExcelSpreadsheetXml(rows: readonly BomRow[], extraColumns: readonly string[], removedComponentIds?: ReadonlySet<string>, jumperCount = 0, scenarioName?: string | null): string {
  extraColumns = withAccessoryBomColumns(rows, extraColumns);
  const removedRows = rows.filter((r) => isRemoved(r, removedComponentIds));
  const banner = whatIfBanner(removedRows.map((r) => r.refDes), jumperCount, scenarioName);
  const headers = ['RefDes', 'Part Number', 'Package', 'Side', 'Mount', 'Populate', 'Pins',
    ...(banner ? ['What-If Status'] : []), ...extraColumns];
  const makeRow = (cells: Array<string | number>, isHeader = false) => {
    const style = isHeader ? ' ss:StyleID="hdr"' : '';
    const inner = cells
      .map((val) => {
        const type = typeof val === 'number' && Number.isFinite(val) ? 'Number' : 'String';
        return `<Cell${style}><Data ss:Type="${type}">${xmlEscape(String(val))}</Data></Cell>`;
      })
      .join('');
    return `<Row>${inner}</Row>`;
  };
  const bodyRows = rows.map((row) =>
    makeRow([
      row.refDes,
      row.partNumber,
      row.packageName,
      row.side,
      row.mount,
      row.populate,
      row.pinCount,
      ...(banner ? [isRemoved(row, removedComponentIds) ? 'Virtually removed (what-if)' : ''] : []),
      ...extraColumns.map((c) => row.extras[c] ?? ''),
    ]),
  );
  return [
    '<?xml version="1.0"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"',
    ' xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    ' <Styles><Style ss:ID="hdr"><Font ss:Bold="1"/></Style></Styles>',
    ' <Worksheet ss:Name="BOM"><Table>',
    ...(banner ? [`  ${makeRow([banner])}`] : []),
    `  ${makeRow(headers, true)}`,
    ...bodyRows.map((r) => `  ${r}`),
    ' </Table></Worksheet>',
    '</Workbook>',
  ].join('\n');
}

export function exportBomExcel(rows: readonly BomRow[], extraColumns: readonly string[], boardName: string, sourceSha256?: string | null, removedComponentIds?: ReadonlySet<string>, jumperCount = 0, scenarioName?: string | null): void {
  const xml = buildExcelSpreadsheetXml(rows, extraColumns, removedComponentIds, jumperCount, scenarioName);
  const safeName = (boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
  triggerDownload(xml, `${safeName}-bom.xls`, 'application/vnd.ms-excel;charset=utf-8', sourceSha256);
}

export function serializeMeasurementsCsv(
  items: ReadonlyArray<{
    label: string;
    fromId: string;
    toId: string;
    euclideanMm: number;
    dxMm: number;
    dyMm: number;
    dzMm: number;
    clearance3dMm: number;
    clearanceXyMm: number;
  }>,
): string {
  const header = ['Label', 'From', 'To', '3D Distance (mm)', 'dX (mm)', 'dY (mm)', 'dZ (mm)', '3D Clearance (mm)', 'XY Clearance (mm)'];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const m of items) {
    lines.push(
      [
        m.label,
        m.fromId,
        m.toId,
        m.euclideanMm.toFixed(4),
        m.dxMm.toFixed(4),
        m.dyMm.toFixed(4),
        m.dzMm.toFixed(4),
        m.clearance3dMm.toFixed(4),
        m.clearanceXyMm.toFixed(4),
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
