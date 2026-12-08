import type {
  BomReconciliationReport,
  BomRow,
  DuplicateRefDesItem,
  PbaBalloonMismatchItem,
  PbaBalloonStatus,
  PdfIndexResult,
  QtyMismatchItem,
} from '../types/ecad';
import { compareRefDesNatural } from './bomDiff';
import { isBomRowMarkedDnp } from './dnpVerifier';

export function computeBomReconciliation(
  bomRows: BomRow[],
  pbaIndex: PdfIndexResult | null
): BomReconciliationReport {
  const qtyMismatches: QtyMismatchItem[] = [];
  const duplicateRefDes: DuplicateRefDesItem[] = [];
  const pbaBalloonMismatches: PbaBalloonMismatchItem[] = [];
  const rowIssueBadges: Record<string, string[]> = {};

  const addBadge = (rowId: string, badge: string) => {
    if (!rowIssueBadges[rowId]) rowIssueBadges[rowId] = [];
    if (!rowIssueBadges[rowId].includes(badge)) rowIssueBadges[rowId].push(badge);
  };

  // Track discrete RefDes occurrences across all BOM rows
  const refOccurrences = new Map<
    string,
    Array<{ rowId: string; rowIndex: number; findNumber: string; partNumber: string; description: string }>
  >();

  for (const row of bomRows) {
    const markedDnp = isBomRowMarkedDnp(row);

    // 1. Qty vs. Expanded RefDes Count (skip bulk/mechanical items with 0 RefDes, and explicit QTY=0 DNP rows)
    if (row.refDesList.length > 0 && !(markedDnp && row.quantity === 0) && row.quantity !== row.refDesList.length) {
      qtyMismatches.push({
        rowId: row.id,
        rowIndex: row.rowIndex,
        findNumber: row.findNumber,
        partNumber: row.partNumber,
        statedQty: row.quantity,
        refDesCount: row.refDesList.length,
        delta: row.refDesList.length - row.quantity,
        refDesList: row.refDesList,
        refDesRaw: row.refDesRaw,
        isDnp: markedDnp,
      });
      addBadge(row.id, `QTY ${row.quantity}\u2260${row.refDesList.length}`);
    }

    // Collect RefDes for duplicate check
    for (const rd of row.refDesList) {
      const up = rd.toUpperCase();
      let list = refOccurrences.get(up);
      if (!list) {
        list = [];
        refOccurrences.set(up, list);
      }
      if (!list.some((occ) => occ.rowId === row.id)) {
        list.push({
          rowId: row.id,
          rowIndex: row.rowIndex,
          findNumber: row.findNumber,
          partNumber: row.partNumber,
          description: row.description,
        });
      }
    }

    // 3. PBA Find-Number Balloon Count Reconciliation
    if (pbaIndex && row.findNumber.trim() && row.refDesList.length > 0 && !markedDnp) {
      const fnKey = row.findNumber.trim().toUpperCase();
      const balloonMatches = pbaIndex.byFindNumber[fnKey] || [];
      const pbaBalloonCount = balloonMatches.length;
      const pages = Array.from(new Set(balloonMatches.map((m) => m.page))).sort((a, b) => a - b);
      const pbaRefMatchCount = row.refDesList.filter(
        (rd) => (pbaIndex.byParentRefDes[rd.toUpperCase()]?.length || 0) > 0
      ).length;
      const expectedQty = row.refDesList.length;

      let status: PbaBalloonStatus | null = null;
      let severity: 'error' | 'info' = 'error';

      if (pbaBalloonCount === 0 && pbaRefMatchCount < expectedQty) {
        status = 'missing-balloons';
        severity = 'error';
        addBadge(row.id, 'PBA #0');
      } else if (pbaBalloonCount > 0 && pbaBalloonCount < expectedQty) {
        status = 'under-count';
        severity = 'error';
        addBadge(row.id, 'PBA # LOW');
      } else if (pbaBalloonCount > expectedQty && pages.length <= 1) {
        status = 'over-count';
        severity = 'error';
        addBadge(row.id, 'PBA # HIGH');
      } else if (pbaBalloonCount > expectedQty && pages.length > 1) {
        status = 'multi-view';
        severity = 'info';
      }

      if (status) {
        pbaBalloonMismatches.push({
          rowId: row.id,
          findNumber: row.findNumber.trim(),
          partNumber: row.partNumber,
          expectedQty,
          pbaBalloonCount,
          pbaRefMatchCount,
          pages,
          status,
          severity,
        });
      }
    }
  }

  // 2. Finalize Duplicate RefDes items in natural order
  const dupKeys = Array.from(refOccurrences.keys())
    .filter((k) => (refOccurrences.get(k)?.length || 0) > 1)
    .sort(compareRefDesNatural);

  for (const rd of dupKeys) {
    const occs = refOccurrences.get(rd)!;
    duplicateRefDes.push({
      refDes: rd,
      occurrences: occs,
    });
    for (const occ of occs) {
      addBadge(occ.rowId, 'DUP REF');
    }
  }

  const totalIssues =
    qtyMismatches.length +
    duplicateRefDes.length +
    pbaBalloonMismatches.filter((m) => m.severity === 'error').length;

  return {
    qtyMismatches,
    duplicateRefDes,
    pbaBalloonMismatches,
    rowIssueBadges,
    totalIssues,
  };
}
