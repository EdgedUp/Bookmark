import type { BomRow, DnpAuditItem, DnpAuditReport, DnpMatchStatus, PdfIndexResult } from '../types/ecad';
import { expandRefDesString } from './bomParser';

const DNP_MARKER_REGEX = /\b(DNP|DNI|NO[\s-]?POP|DO\s+NOT\s+POPULATE|UNPLACED|NOT\s+STUFFED)\b/i;

export function isBomRowMarkedDnp(row: BomRow): boolean {
  if (row.quantity === 0 && row.refDesList.length > 0) return true;
  const hay = `${row.partNumber} ${row.description} ${row.refDesRaw} ${row.manufacturer}`;
  return DNP_MARKER_REGEX.test(hay);
}

function uniquePages(pages: number[]): number[] {
  return Array.from(new Set(pages)).sort((a, b) => a - b);
}

/**
 * Resolves all PDF pages where a RefDes appears, checking both BOM-matched
 * tokens (`byParentRefDes`) AND `orphanTokens` (so DNP parts properly omitted
 * from the BOM still resolve to their Schematic & PBA pages), plus Find # fallback.
 */
function findPagesForRefDes(
  index: PdfIndexResult | null,
  rd: string,
  bomFindNumber?: string
): number[] {
  if (!index) return [];
  const up = rd.toUpperCase();
  const pages: number[] = [];

  for (const m of index.byParentRefDes[up] || []) {
    pages.push(m.page);
  }

  // Also check orphanTokens (e.g. DNP parts omitted from BOM)
  const subUnitAlpha = new RegExp(`^${up}[A-Z]$`);
  const subUnitDash = new RegExp(`^${up}-[A-Z0-9]+$`);
  for (const o of index.orphanTokens || []) {
    const tok = o.token.toUpperCase();
    if (tok === up || subUnitAlpha.test(tok) || subUnitDash.test(tok)) {
      pages.push(o.page);
    }
  }

  if (pages.length === 0 && bomFindNumber) {
    for (const m of index.byFindNumber[bomFindNumber.toUpperCase()] || []) {
      pages.push(m.page);
    }
  }

  return uniquePages(pages);
}

/**
 * Performs 3-way verification between:
 *  1) User-entered Schematic DNP list (supports ranges like "R107, C14-C15, TP9")
 *  2) Uploaded / active BOM rows (detects DNP markers vs. populated parts)
 *  3) Indexed Schematic PDF & PBA Assembly PDF pages
 */
export function computeDnpAudit(
  schematicDnpRaw: string,
  bomRows: BomRow[],
  schematicIndex: PdfIndexResult | null,
  pbaIndex: PdfIndexResult | null
): DnpAuditReport {
  const schDnpList = expandRefDesString(schematicDnpRaw);
  const schDnpSet = new Set<string>(schDnpList);

  const bomRefMap = new Map<string, { row: BomRow; isDnp: boolean }>();
  const bomDnpSet = new Set<string>();

  for (const row of bomRows) {
    const markedDnp = isBomRowMarkedDnp(row);
    for (const rd of row.refDesList) {
      const up = rd.toUpperCase();
      if (!bomRefMap.has(up)) {
        bomRefMap.set(up, { row, isDnp: markedDnp });
      }
      if (markedDnp) bomDnpSet.add(up);
    }
  }

  const allDnpRefDesSet = new Set<string>([...schDnpSet, ...bomDnpSet]);
  const items: DnpAuditItem[] = [];
  let conflictCount = 0;
  let matchedCount = 0;
  let bomOnlyCount = 0;
  let notInBomCount = 0;

  for (const rd of Array.from(allDnpRefDesSet).sort()) {
    const inSchInput = schDnpSet.has(rd);
    const bomEntry = bomRefMap.get(rd);
    const inBomAsDnp = Boolean(bomEntry?.isDnp);
    const inBomAsPopulated = Boolean(bomEntry && !bomEntry.isDnp);

    const onSchematicPages = findPagesForRefDes(schematicIndex, rd);
    const onPbaPages = findPagesForRefDes(pbaIndex, rd, bomEntry?.row.findNumber);

    let status: DnpMatchStatus = 'matched-dnp';
    if (inSchInput && inBomAsPopulated) {
      status = 'bom-stuff-conflict';
      conflictCount += 1;
    } else if (inSchInput && inBomAsDnp) {
      status = 'matched-dnp';
      matchedCount += 1;
    } else if (!inSchInput && inBomAsDnp) {
      status = 'bom-only-dnp';
      bomOnlyCount += 1;
    } else {
      status = 'not-in-bom';
      notInBomCount += 1;
    }

    items.push({
      refDes: rd,
      inSchematicDnpInput: inSchInput,
      inBomAsDnp,
      inBomAsPopulated,
      onSchematicPages,
      onPbaPages,
      bomRowId: bomEntry?.row.id ?? null,
      partNumber: bomEntry?.row.partNumber ?? '',
      status,
    });
  }

  return {
    items,
    allDnpRefDesSet,
    conflictCount,
    matchedCount,
    bomOnlyCount,
    notInBomCount,
  };
}
