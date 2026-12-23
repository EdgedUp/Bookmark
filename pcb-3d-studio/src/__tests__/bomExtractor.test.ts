import { describe, expect, it } from 'vitest';
import type { BomRow } from '../core/pluginTypes';
import { expandRefDesList, mergeExternalBomTable, parseDelimitedText } from '../plugins/bom/bomExtractor';
import { buildExcelSpreadsheetXml } from '../plugins/bom/bomExport';
import { serializePcbBomToCsv } from '../utils/activeBomHandoff';

const SAMPLE_ROWS: BomRow[] = [
  {
    id: 'cmp/R1',
    refDes: 'R1',
    partNumber: 'M55342K06B100DR',
    packageName: 'R0603',
    side: 'TOP',
    mount: 'SMT',
    populate: 'YES',
    pinCount: 2,
    nets: ['GND', 'SIG'],
    attributes: {},
    extras: {},
    matchedExternal: false,
  },
  {
    id: 'cmp/R2',
    refDes: 'R2',
    partNumber: 'M55342K06B100DR',
    packageName: 'R0603',
    side: 'TOP',
    mount: 'SMT',
    populate: 'YES',
    pinCount: 2,
    nets: ['3V3', 'SIG'],
    attributes: {},
    extras: {},
    matchedExternal: false,
  },
  {
    id: 'cmp/U1',
    refDes: 'U1',
    partNumber: 'LM117',
    packageName: 'SOT-223',
    side: 'BOTTOM',
    mount: 'SMT',
    populate: 'YES',
    pinCount: 4,
    nets: ['3V3', 'GND', 'VIN'],
    attributes: {},
    extras: {},
    matchedExternal: false,
  },
];

describe('bomExtractor & export', () => {
  it('expands comma-separated and range RefDes expressions', () => {
    expect(expandRefDesList('R1-R3, C01-C02, U5')).toEqual(['R1', 'R2', 'R3', 'C01', 'C02', 'U5']);
  });

  it('parses RFC-4180 quoted CSV fields and merges extra columns by RefDes or Part Number', () => {
    const csv = [
      'RefDes,MPN,Manufacturer,Unit Cost,Lifecycle',
      '"R1-R2",M55342K06B100DR,"Vishay, Inc.",1.25,Active',
      'U99,LM117,TI,2.50,Active',
    ].join('\n');
    const table = parseDelimitedText(csv);
    const merged = mergeExternalBomTable(SAMPLE_ROWS, table);
    expect(merged.matchedCount).toBe(3); // R1 & R2 by RefDes range, U1 by Part Number fallback
    expect(merged.extraColumns).toEqual(['MPN', 'Manufacturer', 'Unit Cost', 'Lifecycle']);
    expect(merged.rows[0].extras.Manufacturer).toBe('Vishay, Inc.');
    expect(merged.rows[2].extras.MPN).toBe('LM117');
  });

  it('serializes BOM to CSV and Excel SpreadsheetML', () => {
    const csv = serializePcbBomToCsv(SAMPLE_ROWS, ['Cost']);
    expect(csv).toContain('RefDes,Part Number,Package,Side,Mount,Populate,Pins,Cost');
    expect(csv).toContain('R1,M55342K06B100DR,R0603,TOP,SMT,YES,2,');

    const xls = buildExcelSpreadsheetXml(SAMPLE_ROWS, ['MPN']);
    expect(xls).toContain('<?mso-application progid="Excel.Sheet"?>');
    expect(xls).toContain('<Data ss:Type="String">R1</Data>');
    expect(xls).toContain('<Data ss:Type="Number">4</Data>');
  });
});
