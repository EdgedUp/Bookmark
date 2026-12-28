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

import { downloadBlobFile } from '../../utils/exportPipeline';

function triggerDownload(blob: Blob, filename: string, sourceSha256?: string | null): void {
  downloadBlobFile(blob, filename, sourceSha256 === undefined ? undefined : { sourceSha256 });
}

export function exportBomCsv(rows: readonly BomRow[], extraColumns: readonly string[], boardName: string, sourceSha256?: string | null): void {
  const csv = '\uFEFF' + serializePcbBomToCsv(rows, extraColumns);
  const safeName = (boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeName}-bom.csv`, sourceSha256);
}

/** Build an Excel-compatible SpreadsheetML 2003 `.xls` file with zero external dependencies. */
export function buildExcelSpreadsheetXml(rows: readonly BomRow[], extraColumns: readonly string[]): string {
  const headers = ['RefDes', 'Part Number', 'Package', 'Side', 'Mount', 'Populate', 'Pins', ...extraColumns];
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
    `  ${makeRow(headers, true)}`,
    ...bodyRows.map((r) => `  ${r}`),
    ' </Table></Worksheet>',
    '</Workbook>',
  ].join('\n');
}

export function exportBomExcel(rows: readonly BomRow[], extraColumns: readonly string[], boardName: string, sourceSha256?: string | null): void {
  const xml = buildExcelSpreadsheetXml(rows, extraColumns);
  const safeName = (boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
  triggerDownload(new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }), `${safeName}-bom.xls`, sourceSha256);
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
