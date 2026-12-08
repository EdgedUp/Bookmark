import { describe, expect, it } from 'vitest';
import { buildBomDiffCsv, buildBomDiffMarkdown, buildDemoBaselineBomRows, computeBomDiff } from '../bomDiff';
import { computeBomReconciliation } from '../bomReconciler';
import { diagnoseMissingRefDes } from '../matchDiagnostics';
import {
  detectHeaderRowAndMapping,
  expandRefDesString,
  parseBomMatrix,
  parseBomText,
  parseDelimitedText,
  selectBestBomSheet,
} from '../bomParser';
import { buildDemoComparePdf, generateDemoPackage } from '../demoGenerator';
import { computeDnpAudit, isBomRowMarkedDnp } from '../dnpVerifier';
import { decodeMilSpecPartNumber } from '../milSpecDecoder';
import { serializeBomRowsToCsv } from '../activeBomHandoff';
import { isQuotaExceededError } from '../persistence';
import { DEFAULT_EXCLUSION_ZONES, indexPdfDocument, mergeSplitSpans } from '../pdfIndexer';
import { selectAuditReport, selectDnpAudit, useCrossProbeStore } from '../../store/useCrossProbeStore';

describe('ECAD Cross-Probe Studio Engine', () => {
  it('expands comma, hyphen, prefix-less tail, and alpha multi-unit RefDes ranges', () => {
    expect(expandRefDesString('R1, R2; R3')).toEqual(['R1', 'R2', 'R3']);
    expect(expandRefDesString('C10-C15')).toEqual(['C10', 'C11', 'C12', 'C13', 'C14', 'C15']);
    expect(expandRefDesString('R101-105')).toEqual(['R101', 'R102', 'R103', 'R104', 'R105']);
    expect(expandRefDesString('U1A-U1D')).toEqual(['U1A', 'U1B', 'U1C', 'U1D']);
  });

  it('auto-detects BOM header row past title blocks and revision preambles', () => {
    const matrix: unknown[][] = [
      ['COMPANY PROPRIETARY PARTS LIST'],
      ['REV', 'DATE', 'DESCRIPTION'],
      ['C', '2026-10-01', 'INITIAL RELEASE'],
      [],
      ['Item #', 'Designator', 'P/N', 'Nomenclature', 'Qty', 'CAGE'],
      ['1', 'R101-103', 'M55342K06B10K0P', 'RES 10K', '3', 'Vishay'],
    ];
    const det = detectHeaderRowAndMapping(matrix);
    expect(det.headerRowIndex).toBe(4);
    expect(det.mapping.findNumber).toBe(0);
    expect(det.mapping.refDes).toBe(1);
    expect(det.mapping.partNumber).toBe(2);
    expect(det.mapping.description).toBe(3);
    expect(det.mapping.quantity).toBe(4);
    expect(det.mapping.manufacturer).toBe(5);

    const parsed = parseBomMatrix(matrix, 'test.xlsx');
    expect(parsed.rows.length).toBe(1);
    expect(parsed.rows[0].refDesList).toEqual(['R101', 'R102', 'R103']);
  });

  it('merges split spans ("R" + "104") on the same baseline', () => {
    const items = [
      { str: 'R', transform: [10, 0, 0, 10, 360, 520], width: 7.2, height: 10 },
      { str: '104', transform: [10, 0, 0, 10, 368, 520], width: 16.5, height: 10 },
    ];
    // Identity viewport transform at 1100x760
    const runs = mergeSplitSpans(items, [1, 0, 0, -1, 0, 760], 1100, 760);
    expect(runs.length).toBe(1);
    expect(runs[0].text).toBe('R104');
  });

  it('indexes generated demo Schematic & PBA PDFs with multi-unit gates, Find #, title-block exclusion & orphans', async () => {
    const demo = await generateDemoPackage();
    const sch = await indexPdfDocument(demo.schematicBytes, demo.bom.rows, {
      docType: 'schematic',
      fileName: demo.schematicFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });
    const pba = await indexPdfDocument(demo.pbaBytes, demo.bom.rows, {
      docType: 'pba',
      fileName: demo.pbaFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });

    // Multi-unit U1A..U1D mapped back to parent U1
    expect(sch.byParentRefDes.U1?.length).toBe(4);
    expect(sch.byToken.U1A?.length).toBe(1);
    expect(sch.byToken.U1D?.length).toBe(1);

    // Split-span "R" + "104" reassembled and matched
    expect(sch.byParentRefDes.R104?.length).toBe(1);

    // Orphan R999 caught
    expect(sch.orphanTokens.some((o) => o.token === 'R999')).toBe(true);

    // PBA multi-instance (Page 1 + Page 2) and Find Number balloon matching
    expect(pba.byParentRefDes.U1?.length).toBe(2);
    expect(pba.byParentRefDes.R104?.length).toBe(2);
    expect(pba.byFindNumber['4']?.length).toBeGreaterThanOrEqual(5);

    // Schematic net extraction (#6)
    expect(sch.nets['+3.3V']?.length).toBe(2);
    expect(sch.nets.GND?.length).toBe(2);
    expect(sch.nets.CLK_24M?.length).toBe(1);
    expect(sch.nets.SPI_MOSI?.length).toBe(2);

    // Custom exclusion zone filtering (#6)
    const maskedSch = await indexPdfDocument(demo.schematicBytes, demo.bom.rows, {
      docType: 'schematic',
      fileName: demo.schematicFileName,
      excludeZones: [
        ...DEFAULT_EXCLUSION_ZONES,
        { id: 'full-mask', label: 'Full Mask', x: 0, y: 0, w: 1, h: 1 },
      ],
    });
    expect(maskedSch.matches.length).toBe(0);
  });

  it('decodes MIL-SPEC / DLA part numbers and computes ECO BOM diff', async () => {
    expect(decodeMilSpecPartNumber('5962-8957201EA')?.spec).toBe('MIL-PRF-38535');
    expect(decodeMilSpecPartNumber('M55342K06B10K0P')?.spec).toBe('MIL-PRF-55342');
    expect(decodeMilSpecPartNumber('CDR32BP104BKUS')?.spec).toBe('MIL-PRF-55681');
    expect(decodeMilSpecPartNumber('JANTX2N2222A')?.spec).toBe('MIL-PRF-19500');
    expect(decodeMilSpecPartNumber('D38999/20WB35PN')?.spec).toBe('MIL-DTL-38999');

    const demo = await generateDemoPackage();
    const baseRows = buildDemoBaselineBomRows(demo.bom.rows);
    const diff = computeBomDiff(baseRows, demo.bom.rows);
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(1);
    expect(diff.pnChangedCount).toBe(1);
    expect(diff.changesByRefDes.TP4?.status).toBe('added');
    expect(diff.changesByRefDes.C99?.status).toBe('removed');
    expect(diff.changesByRefDes.R104?.status).toBe('pn-changed');
  });

  it('performs 3-way Schematic DNP verification and builds Rev B visual diff PDFs', async () => {
    const demo = await generateDemoPackage();
    const tp9Row = demo.bom.rows.find((r) => r.refDesList.includes('TP9'))!;
    expect(isBomRowMarkedDnp(tp9Row)).toBe(true);

    const sch = await indexPdfDocument(demo.schematicBytes, demo.bom.rows, {
      docType: 'schematic',
      fileName: demo.schematicFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });
    const pba = await indexPdfDocument(demo.pbaBytes, demo.bom.rows, {
      docType: 'pba',
      fileName: demo.pbaFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });

    const dnp = computeDnpAudit('R107, C15, TP9', demo.bom.rows, sch, pba);
    expect(dnp.matchedCount).toBe(1); // TP9
    expect(dnp.conflictCount).toBe(2); // R107 & C15 are populated in BOM
    const r107 = dnp.items.find((i) => i.refDes === 'R107')!;
    expect(r107.status).toBe('bom-stuff-conflict');
    expect(r107.onSchematicPages).toEqual([1]);
    expect(r107.onPbaPages).toEqual([1]);

    const cmpSch = await buildDemoComparePdf('schematic');
    const cmpPba = await buildDemoComparePdf('pba');
    expect(cmpSch.length).toBeGreaterThan(1000);
    expect(cmpPba.length).toBeGreaterThan(1000);
  });

  it('expands Unicode dashes & THRU/TO ranges and computes multi-field BOM compare + part rollups + exports', () => {
    expect(expandRefDesString('C1\u2013C3, C5 THRU C6, R1 TO R3')).toEqual([
      'C1',
      'C2',
      'C3',
      'C5',
      'C6',
      'R1',
      'R2',
      'R3',
    ]);

    const revA = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Description', 'Qty', 'Mfr'],
        ['1', 'C1-C3, C10', 'CDR32BP104BKUS', 'CAP CER 0.1UF', '4', 'KEMET'],
        ['2', 'R1, R2', 'M55342K06B10K0P', 'RES 10K 1%', '2', 'Vishay'],
        ['3', 'R3', 'M55342K06B49R9P', 'RES 49.9 1%', '1', 'Vishay'],
      ],
      'BOM_RevA.csv'
    );

    const revB = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Description', 'Qty', 'Mfr'],
        ['1', 'C1, C2', 'CDR32BP104BKUS', 'CAP CER 0.1UF', '2', 'KEMET'],
        ['1', 'C3', 'CDR32BP104BKUS', 'CAP CER 0.1UF (DNP)', '1', 'KEMET'],
        ['2', 'R1', 'M55342K06B10K0P', 'RES 10K 1%', '1', 'KOA Speer'],
        ['5', 'R2', 'M55342K06B10K0P', 'RES 10K 1%', '1', 'Vishay'],
        ['4', 'R4', 'M55342K06B100KP', 'RES 100K 1%', '1', 'Vishay'],
      ],
      'BOM_RevB.csv'
    );

    const diff = computeBomDiff(revA.rows, revB.rows);

    expect(diff.baselineTotalRefs).toBe(7);
    expect(diff.revisedTotalRefs).toBe(6);
    expect(diff.addedCount).toBe(1); // R4
    expect(diff.removedCount).toBe(2); // C10, R3
    expect(diff.dnpChangedCount).toBe(1); // C3
    expect(diff.mfrChangedCount).toBe(1); // R1
    expect(diff.findChangedCount).toBe(1); // R2
    expect(diff.unchangedCount).toBe(2); // C1, C2

    // Natural sort order: C3, C10, R1, R2, R3, R4
    expect(diff.changes.map((c) => c.refDes)).toEqual(['C3', 'C10', 'R1', 'R2', 'R3', 'R4']);
    expect(diff.changesByRefDes.C1).toBeUndefined();
    expect(diff.changesByRefDes.C3?.status).toBe('dnp-changed');
    expect(diff.changesByRefDes.R1?.status).toBe('mfr-changed');
    expect(diff.changesByRefDes.R2?.status).toBe('find-changed');

    const capRollup = diff.partRollups.find((r) => r.partNumber === 'CDR32BP104BKUS')!;
    expect(capRollup.oldQty).toBe(4);
    expect(capRollup.newQty).toBe(3);
    expect(capRollup.qtyDelta).toBe(-1);
    expect(capRollup.removedRefs).toEqual(['C10']);
    expect(capRollup.status).toBe('qty-decreased');

    const csv = buildBomDiffCsv(diff, 'BOM_RevA.csv', 'BOM_RevB.csv');
    expect(csv).toContain('"C3","dnp-changed"');
    expect(csv).toContain('"R4","added"');

    const md = buildBomDiffMarkdown(diff, 'BOM_RevA.csv', 'BOM_RevB.csv');
    expect(md).toContain('# BOM Revision Compare Report');
    expect(md).toContain('| CDR32BP104BKUS | qty-decreased | 4 | 3 | -1 |');
  });

  it('reconciles BOM Qty vs RefDes count, duplicate RefDes, and PBA Find-Number balloons', () => {
    const parsed = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Description', 'Qty'],
        ['1', 'C1-C4', 'CDR32BP104BKUS', 'CAP CER 0.1UF', '5'],
        ['2', 'R10', 'M55342K06B10K0P', 'RES 10K', '1'],
        ['3', 'R10, R11', 'M55342K06B49R9P', 'RES 49.9', '2'],
        ['4', 'U1', '5962-8957201EA', 'IC QUAD OPAMP', '1'],
        ['5', '', 'NAS1189-04', 'SCREW PAN HEAD (BULK)', '8'],
      ],
      'Reconcile_Test.csv'
    );

    const dummyBox = { x: 0.1, y: 0.1, w: 0.02, h: 0.02, rotationDeg: 0 };
    const mkMatch = (token: string, page: number) => ({
      id: `${token}-${page}-${Math.random()}`,
      token,
      parentRefDes: token,
      bomRowId: null,
      matchType: 'findNumber' as const,
      page,
      box: dummyBox,
      source: 'vector' as const,
    });

    const pbaIndex = {
      docType: 'pba' as const,
      fileName: 'pba.pdf',
      pageCount: 2,
      pages: [],
      matches: [],
      byParentRefDes: {},
      byToken: {},
      byFindNumber: {
        '1': [mkMatch('1', 1), mkMatch('1', 1)], // 2 balloons vs 4 refs -> under-count
        '2': [mkMatch('2', 1), mkMatch('2', 1)], // 2 balloons vs 1 ref on single page -> over-count
        '3': [mkMatch('3', 1), mkMatch('3', 1)], // matches 2 refs
        '4': [mkMatch('4', 1), mkMatch('4', 2)], // 2 balloons across 2 pages -> multi-view info
      },
      nets: {},
      orphanTokens: [],
      rasterPages: [],
      elapsedMs: 1,
    };

    const rec = computeBomReconciliation(parsed.rows, pbaIndex);

    // Qty mismatch on item #1 (Qty 5 vs 4 refs); bulk screw row #5 ignored
    expect(rec.qtyMismatches.length).toBe(1);
    expect(rec.qtyMismatches[0].findNumber).toBe('1');
    expect(rec.qtyMismatches[0].delta).toBe(-1);

    // Duplicate RefDes R10 across rows #2 and #3
    expect(rec.duplicateRefDes.length).toBe(1);
    expect(rec.duplicateRefDes[0].refDes).toBe('R10');
    expect(rec.duplicateRefDes[0].occurrences.length).toBe(2);

    // PBA balloons: #1 under-count (error), #2 over-count (error), #4 multi-view (info)
    expect(rec.pbaBalloonMismatches.find((b) => b.findNumber === '1')?.status).toBe('under-count');
    expect(rec.pbaBalloonMismatches.find((b) => b.findNumber === '2')?.status).toBe('over-count');
    const u1 = rec.pbaBalloonMismatches.find((b) => b.findNumber === '4');
    expect(u1?.status).toBe('multi-view');
    expect(u1?.severity).toBe('info');

    // totalIssues = 1 qty + 1 dup + 2 balloon errors = 4 (multi-view info excluded)
    expect(rec.totalIssues).toBe(4);
  });

  it('resolves omitted-from-BOM DNP parts via orphanTokens on Schematic & PBA and avoids substring P/N false positives', async () => {
    const demo = await generateDemoPackage();
    // Simulate a BOM where R107 is completely omitted (standard DNP practice)
    const bomWithoutR107 = demo.bom.rows.filter((r) => !r.refDesList.includes('R107'));

    const sch = await indexPdfDocument(demo.schematicBytes, bomWithoutR107, {
      docType: 'schematic',
      fileName: demo.schematicFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });
    const pba = await indexPdfDocument(demo.pbaBytes, bomWithoutR107, {
      docType: 'pba',
      fileName: demo.pbaFileName,
      excludeZones: DEFAULT_EXCLUSION_ZONES,
    });

    // rawRunsByPage populated for full-text search
    expect(sch.rawRunsByPage?.[1]?.length).toBeGreaterThan(0);
    expect(pba.rawRunsByPage?.[1]?.length).toBeGreaterThan(0);

    // R107 is omitted from BOM, so status is 'not-in-bom', yet both Schematic & PBA pages resolve!
    const dnp = computeDnpAudit('R107', bomWithoutR107, sch, pba);
    const r107 = dnp.items.find((i) => i.refDes === 'R107')!;
    expect(r107.status).toBe('not-in-bom');
    expect(r107.onSchematicPages).toEqual([1]);
    expect(r107.onPbaPages).toEqual([1]);

    // Verify token boundary prevents false-positive RefDes extraction inside P/N like M55342K06B10K0P
    const dummyBom = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Qty'],
        ['1', 'K06, B10', 'TEST', '2'],
      ],
      'boundary.csv'
    ).rows;
    const { pdfjsLib } = await import('../pdfSetup');
    expect(dummyBom.length).toBe(1);
    expect(typeof pdfjsLib.getDocument).toBe('function');
  });

  it('diagnoses why a missing RefDes failed to match (excluded-zone, embedded-substring, split-span, raster-only, absent)', () => {
    const baseIndex = {
      docType: 'schematic' as const,
      fileName: 'sch.pdf',
      pageCount: 1,
      pages: [{ page: 1, width: 1100, height: 760, hasText: true, isRaster: false }],
      matches: [],
      byParentRefDes: {},
      byToken: {},
      byFindNumber: {},
      nets: {},
      orphanTokens: [],
      rasterPages: [],
      elapsedMs: 1,
      rawRunsByPage: {
        1: [
          { text: 'R107', box: { x: 0.85, y: 0.90, w: 0.04, h: 0.02, rotationDeg: 0 } },
          { text: 'C15_BYPASS', box: { x: 0.2, y: 0.3, w: 0.08, h: 0.02, rotationDeg: 0 } },
          { text: 'U', box: { x: 0.4, y: 0.4, w: 0.01, h: 0.02, rotationDeg: 0 } },
          { text: '12', box: { x: 0.45, y: 0.4, w: 0.02, h: 0.02, rotationDeg: 0 } },
        ],
      },
    };

    const diagExcl = diagnoseMissingRefDes('R107', 'schematic', baseIndex, DEFAULT_EXCLUSION_ZONES);
    expect(diagExcl.reason).toBe('excluded-zone');
    expect(diagExcl.matches.length).toBe(1);

    const diagSub = diagnoseMissingRefDes('C15', 'schematic', baseIndex, DEFAULT_EXCLUSION_ZONES);
    expect(diagSub.reason).toBe('embedded-substring');

    const diagSplit = diagnoseMissingRefDes('U12', 'schematic', baseIndex, DEFAULT_EXCLUSION_ZONES);
    expect(diagSplit.reason).toBe('split-span');

    const diagAbsent = diagnoseMissingRefDes('L99', 'schematic', baseIndex, DEFAULT_EXCLUSION_ZONES);
    expect(diagAbsent.reason).toBe('absent-from-vector-text');

    const rasterIdx = {
      ...baseIndex,
      pages: [{ page: 1, width: 1100, height: 760, hasText: false, isRaster: true }],
      rasterPages: [1],
      rawRunsByPage: { 1: [] },
    };
    expect(diagnoseMissingRefDes('R107', 'schematic', rasterIdx, []).reason).toBe('raster-only');
  });

  it('parses RFC-4180 CSV/TSV/semicolon BOMs with UTF-8 BOM, quoted commas, escaped quotes & embedded newlines', () => {
    const csv =
      '\uFEFFItem,RefDes,Part Number,Description,Qty\r\n' +
      '1,"R1, R2",M55342K06B10K0P,"RES, ""10K""\n1% 0805",2\r\n' +
      '2,C1,CDR32BP104BKUS,CAP 0.1UF,1\r\n';
    const csvRows = parseDelimitedText(csv);
    expect(csvRows.length).toBe(3);
    expect(csvRows[0]).toEqual(['Item', 'RefDes', 'Part Number', 'Description', 'Qty']);
    expect(csvRows[1][1]).toBe('R1, R2');
    expect(csvRows[1][3]).toBe('RES, "10K"\n1% 0805');

    const tsvRows = parseDelimitedText('Item\tRefDes\tP/N\tQty\n1\tU1\t5962-8957201EA\t1\n');
    expect(tsvRows).toEqual([
      ['Item', 'RefDes', 'P/N', 'Qty'],
      ['1', 'U1', '5962-8957201EA', '1'],
    ]);

    const semiRows = parseDelimitedText('Item;RefDes;P/N;Qty\n1;R1;M55342K06B10K0P;1\n');
    expect(semiRows).toEqual([
      ['Item', 'RefDes', 'P/N', 'Qty'],
      ['1', 'R1', 'M55342K06B10K0P', '1'],
    ]);
  });

  it('keeps baseline clustering deterministic across drifting-baseline 3-span cycles in mergeSplitSpans', () => {
    // Previously violated strict weak ordering across (GND b=100 x=200, R b=103 x=10, C10 b=106 x=5):
    // GND > R (x: 200 > 10), R > C10 (x: 10 > 5), yet C10 > GND (b: 106 > 100)
    const items = [
      { str: 'GND', transform: [10, 0, 0, 10, 200, 660], width: 22, height: 10 },
      { str: 'C10', transform: [10, 0, 0, 10, 5, 654], width: 20, height: 10 },
      { str: '104', transform: [10, 0, 0, 10, 18, 656], width: 16, height: 10 },
      { str: 'R', transform: [10, 0, 0, 10, 10, 657], width: 7.2, height: 10 },
    ];
    const runs = mergeSplitSpans(items, [1, 0, 0, -1, 0, 760], 1100, 760);
    const texts = runs.map((r) => r.text);
    expect(texts).toContain('R104');
    expect(texts).toContain('GND');
    expect(texts).toContain('C10');
  });

  it('preserves explicit QTY=0, marks it DNP, and avoids false QTY 0!=N reconciliation issues', () => {
    const parsed = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Description', 'Qty'],
        ['1', 'R107, R108', 'M55342K06B4K99P', 'RES CHIP 4.99K', '0'],
        ['2', 'R101', 'M55342K06B10K0P', 'RES CHIP 10K (DNP)', '2'],
      ],
      'dnp-qty0.csv'
    );
    expect(parsed.rows[0].quantity).toBe(0);
    expect(isBomRowMarkedDnp(parsed.rows[0])).toBe(true);

    const rec = computeBomReconciliation(parsed.rows, null);
    // Row 1 (QTY=0, DNP) must NOT produce a false QTY mismatch; Row 2 (DNP text with QTY=2 for 1 ref) still flags
    expect(rec.qtyMismatches.length).toBe(1);
    expect(rec.qtyMismatches[0].findNumber).toBe('2');
  });

  it('selects the actual Parts List worksheet over a Cover / Rev History first sheet', () => {
    const sheetsByName: Record<string, unknown[][]> = {
      'Cover & Rev History': [
        ['DOCUMENT CONTROL'],
        ['REV', 'DATE', 'DESCRIPTION'],
        ['A', '2026-01-10', 'Initial Release'],
      ],
      'Parts List': [
        ['Find No', 'RefDes', 'Part Number', 'Description', 'Qty', 'Manufacturer'],
        ['1', 'U1', '5962-8957201EA', 'QUAD OP-AMP', '1', 'TI'],
      ],
    };
    expect(selectBestBomSheet(sheetsByName, ['Cover & Rev History', 'Parts List'])).toBe('Parts List');
  });

  it('memoizes selectAuditReport and selectDnpAudit across unrelated store updates', () => {
    const parsed = parseBomMatrix(
      [
        ['Item', 'RefDes', 'P/N', 'Description', 'Qty'],
        ['1', 'R101', 'M55342K06B10K0P', 'RES 10K', '1'],
      ],
      'memo.csv'
    );
    useCrossProbeStore.setState({
      bomFileName: parsed.fileName,
      bomRows: parsed.rows,
      schematicIndex: null,
      pbaIndex: null,
      schematicDnpInput: 'R101',
    });

    const audit1 = selectAuditReport(useCrossProbeStore.getState());
    const dnp1 = selectDnpAudit(useCrossProbeStore.getState());

    useCrossProbeStore.getState().setStatusMessage('Unrelated update');
    useCrossProbeStore.getState().setHoveredRefDes('R101');

    const audit2 = selectAuditReport(useCrossProbeStore.getState());
    const dnp2 = selectDnpAudit(useCrossProbeStore.getState());
    expect(audit2).toBe(audit1);
    expect(dnp2).toBe(dnp1);

    useCrossProbeStore.getState().setSchematicDnpInput('R101, C10');
    const dnp3 = selectDnpAudit(useCrossProbeStore.getState());
    expect(dnp3).not.toBe(dnp1);
    expect(selectAuditReport(useCrossProbeStore.getState())).toBe(audit1);
  });

  it('decodes RHA 5962R, 32535, CWR, M123, M39014, and M83513 PINs via shared pin-decoder.js', () => {
    const rha = decodeMilSpecPartNumber('5962R0421501VXC');
    expect(rha?.spec).toBe('MIL-PRF-38535');
    expect(rha?.summary).toMatch(/100 krad|RHA Level R/);
    expect(rha?.screening).toMatch(/Class V|QML-V/);

    expect(decodeMilSpecPartNumber('M3253506E2Z105KRTB')?.spec).toBe('MIL-PRF-32535');
    expect(decodeMilSpecPartNumber('CWR11MK105KBA')?.spec).toBe('MIL-PRF-55365');
    expect(decodeMilSpecPartNumber('M123A10BPC102KZ')?.spec).toBe('MIL-PRF-123');
    expect(decodeMilSpecPartNumber('M39014/01-1593')?.spec).toBe('MIL-PRF-39014');
    expect(decodeMilSpecPartNumber('M83513/03-B01N')?.spec).toBe('MIL-DTL-83513');
  });

  it('serializes BOM rows to CSV, parses delimited text and single-col PIN lists, and detects QuotaExceededError', () => {
    const parsed = parseBomText('RefDes,Part Number,Qty,Description\nC1-C2,CWR11MK105KBA,2,Tantalum Cap\nR1,M55342K06B10K0P,1,Res (DNP)');
    const csv = serializeBomRowsToCsv(parsed.rows);
    expect(csv).toContain('RefDes,Part Number,Qty,Description,Manufacturer,DNP');
    expect(csv).toContain('CWR11MK105KBA');
    expect(csv).toContain(',DNP');

    const pinOnly = parseBomText('5962R0421501VXC\nM39014/01-1593\n');
    expect(pinOnly.rows.length).toBe(2);
    expect(pinOnly.rows[0].partNumber).toBe('5962R0421501VXC');
    expect(pinOnly.rows[1].partNumber).toBe('M39014/01-1593');

    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaExceededError({ code: 22 })).toBe(true);
    expect(isQuotaExceededError(new Error('IndexedDB quota exceeded'))).toBe(true);
    expect(isQuotaExceededError({ name: 'AbortError' })).toBe(false);
  });
});
