import type {
  BomDiffResult,
  BomPartRollupDelta,
  BomPartRollupStatus,
  BomRow,
  EcoChange,
  EcoFieldDelta,
  EcoStatus,
} from '../types/ecad';
import { isBomRowMarkedDnp } from './dnpVerifier';

interface RefSnapshot {
  refDes: string;
  partNumber: string;
  description: string;
  manufacturer: string;
  findNumber: string;
  isDnp: boolean;
  rowId: string;
}

export function compareRefDesNatural(a: string, b: string): number {
  const re = /^([A-Z]+)(\d+)(.*)$/;
  const ma = re.exec(a.toUpperCase());
  const mb = re.exec(b.toUpperCase());
  if (ma && mb) {
    if (ma[1] !== mb[1]) return ma[1].localeCompare(mb[1]);
    const na = parseInt(ma[2], 10);
    const nb = parseInt(mb[2], 10);
    if (na !== nb) return na - nb;
    return ma[3].localeCompare(mb[3]);
  }
  return a.localeCompare(b);
}

function flattenByRefDes(rows: BomRow[]): Map<string, RefSnapshot> {
  const map = new Map<string, RefSnapshot>();
  for (const row of rows) {
    const markedDnp = isBomRowMarkedDnp(row);
    for (const rd of row.refDesList) {
      const up = rd.toUpperCase();
      if (!map.has(up)) {
        map.set(up, {
          refDes: up,
          partNumber: row.partNumber.trim(),
          description: row.description.trim(),
          manufacturer: row.manufacturer.trim(),
          findNumber: row.findNumber.trim(),
          isDnp: markedDnp,
          rowId: row.id,
        });
      }
    }
  }
  return map;
}

function groupByPartNumber(map: Map<string, RefSnapshot>): Map<string, {
  partNumber: string;
  description: string;
  manufacturer: string;
  refs: Set<string>;
}> {
  const grouped = new Map<
    string,
    { partNumber: string; description: string; manufacturer: string; refs: Set<string> }
  >();
  for (const snap of map.values()) {
    const key = snap.partNumber ? snap.partNumber.toUpperCase() : '(NO P/N)';
    let entry = grouped.get(key);
    if (!entry) {
      entry = {
        partNumber: snap.partNumber || '(NO P/N)',
        description: snap.description,
        manufacturer: snap.manufacturer,
        refs: new Set<string>(),
      };
      grouped.set(key, entry);
    } else {
      if (!entry.description && snap.description) entry.description = snap.description;
      if (!entry.manufacturer && snap.manufacturer) entry.manufacturer = snap.manufacturer;
    }
    entry.refs.add(snap.refDes);
  }
  return grouped;
}

export function computeBomDiff(baselineRows: BomRow[], activeRows: BomRow[]): BomDiffResult {
  const baseMap = flattenByRefDes(baselineRows);
  const actMap = flattenByRefDes(activeRows);
  const allRefs = Array.from(new Set<string>([...baseMap.keys(), ...actMap.keys()])).sort(compareRefDesNatural);

  const changesByRefDes: Record<string, EcoChange> = {};
  const changes: EcoChange[] = [];
  const unchangedItems: EcoChange[] = [];

  let addedCount = 0;
  let removedCount = 0;
  let pnChangedCount = 0;
  let mfrChangedCount = 0;
  let descChangedCount = 0;
  let findChangedCount = 0;
  let dnpChangedCount = 0;
  let unchangedCount = 0;

  for (const rd of allRefs) {
    const b = baseMap.get(rd);
    const a = actMap.get(rd);

    if (!b && a) {
      addedCount += 1;
      const ch: EcoChange = {
        refDes: rd,
        status: 'added',
        newPn: a.partNumber,
        newDesc: a.description,
        newMfr: a.manufacturer,
        newFind: a.findNumber,
        newDnp: a.isDnp,
        activeRowId: a.rowId,
      };
      changesByRefDes[rd] = ch;
      changes.push(ch);
      continue;
    }

    if (b && !a) {
      removedCount += 1;
      const ch: EcoChange = {
        refDes: rd,
        status: 'removed',
        oldPn: b.partNumber,
        oldDesc: b.description,
        oldMfr: b.manufacturer,
        oldFind: b.findNumber,
        oldDnp: b.isDnp,
        baselineRowId: b.rowId,
      };
      changesByRefDes[rd] = ch;
      changes.push(ch);
      continue;
    }

    if (b && a) {
      const changedFields: EcoFieldDelta[] = [];
      if (b.partNumber.toUpperCase() !== a.partNumber.toUpperCase()) changedFields.push('partNumber');
      if (b.isDnp !== a.isDnp) changedFields.push('dnp');
      if (b.manufacturer.toUpperCase() !== a.manufacturer.toUpperCase()) changedFields.push('manufacturer');
      if (b.findNumber.toUpperCase() !== a.findNumber.toUpperCase()) changedFields.push('findNumber');
      if (b.description.toUpperCase() !== a.description.toUpperCase()) changedFields.push('description');

      let status: EcoStatus = 'unchanged';
      if (changedFields.includes('partNumber')) {
        status = 'pn-changed';
        pnChangedCount += 1;
      } else if (changedFields.includes('dnp')) {
        status = 'dnp-changed';
        dnpChangedCount += 1;
      } else if (changedFields.includes('manufacturer')) {
        status = 'mfr-changed';
        mfrChangedCount += 1;
      } else if (changedFields.includes('findNumber')) {
        status = 'find-changed';
        findChangedCount += 1;
      } else if (changedFields.includes('description')) {
        status = 'desc-changed';
        descChangedCount += 1;
      } else {
        unchangedCount += 1;
      }

      const entry: EcoChange = {
        refDes: rd,
        status,
        changedFields,
        oldPn: b.partNumber,
        newPn: a.partNumber,
        oldDesc: b.description,
        newDesc: a.description,
        oldMfr: b.manufacturer,
        newMfr: a.manufacturer,
        oldFind: b.findNumber,
        newFind: a.findNumber,
        oldDnp: b.isDnp,
        newDnp: a.isDnp,
        baselineRowId: b.rowId,
        activeRowId: a.rowId,
      };

      if (status === 'unchanged') {
        unchangedItems.push(entry);
      } else {
        changesByRefDes[rd] = entry;
        changes.push(entry);
      }
    }
  }

  // Per-Part-Number Quantity & RefDes Rollup
  const baseByPn = groupByPartNumber(baseMap);
  const actByPn = groupByPartNumber(actMap);
  const allPns = Array.from(new Set<string>([...baseByPn.keys(), ...actByPn.keys()]));

  const partRollups: BomPartRollupDelta[] = allPns.map((pnKey) => {
    const bGrp = baseByPn.get(pnKey);
    const aGrp = actByPn.get(pnKey);
    const oldRefs = bGrp ? bGrp.refs : new Set<string>();
    const newRefs = aGrp ? aGrp.refs : new Set<string>();

    const addedRefs = Array.from(newRefs)
      .filter((r) => !oldRefs.has(r))
      .sort(compareRefDesNatural);
    const removedRefs = Array.from(oldRefs)
      .filter((r) => !newRefs.has(r))
      .sort(compareRefDesNatural);
    const retainedRefs = Array.from(newRefs)
      .filter((r) => oldRefs.has(r))
      .sort(compareRefDesNatural);

    const oldQty = oldRefs.size;
    const newQty = newRefs.size;
    const qtyDelta = newQty - oldQty;

    let status: BomPartRollupStatus = 'unchanged';
    if (oldQty === 0 && newQty > 0) status = 'added';
    else if (oldQty > 0 && newQty === 0) status = 'removed';
    else if (qtyDelta > 0) status = 'qty-increased';
    else if (qtyDelta < 0) status = 'qty-decreased';
    else if (addedRefs.length > 0 || removedRefs.length > 0) status = 'refs-moved';

    return {
      partNumber: aGrp?.partNumber || bGrp?.partNumber || pnKey,
      description: aGrp?.description || bGrp?.description || '',
      manufacturer: aGrp?.manufacturer || bGrp?.manufacturer || '',
      oldQty,
      newQty,
      qtyDelta,
      addedRefs,
      removedRefs,
      retainedRefs,
      status,
    };
  });

  partRollups.sort((x, y) => {
    const xChanged = x.status !== 'unchanged' ? 0 : 1;
    const yChanged = y.status !== 'unchanged' ? 0 : 1;
    if (xChanged !== yChanged) return xChanged - yChanged;
    return x.partNumber.localeCompare(y.partNumber);
  });

  return {
    addedCount,
    removedCount,
    pnChangedCount,
    mfrChangedCount,
    descChangedCount,
    findChangedCount,
    dnpChangedCount,
    unchangedCount,
    baselineTotalRefs: baseMap.size,
    revisedTotalRefs: actMap.size,
    changesByRefDes,
    changes,
    unchangedItems,
    partRollups,
  };
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildBomDiffCsv(diff: BomDiffResult, baselineName: string, revisedName: string): string {
  const lines: string[] = [
    [
      'BaselineBOM',
      'RevisedBOM',
      'RefDes',
      'Status',
      'ChangedFields',
      'OldPN',
      'NewPN',
      'OldMfr',
      'NewMfr',
      'OldFind',
      'NewFind',
      'OldDNP',
      'NewDNP',
      'OldDescription',
      'NewDescription',
    ]
      .map(csvCell)
      .join(','),
  ];

  for (const ch of diff.changes) {
    lines.push(
      [
        baselineName,
        revisedName,
        ch.refDes,
        ch.status,
        (ch.changedFields || []).join('; '),
        ch.oldPn || '',
        ch.newPn || '',
        ch.oldMfr || '',
        ch.newMfr || '',
        ch.oldFind || '',
        ch.newFind || '',
        ch.oldDnp ?? '',
        ch.newDnp ?? '',
        ch.oldDesc || '',
        ch.newDesc || '',
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}

export function buildBomDiffMarkdown(diff: BomDiffResult, baselineName: string, revisedName: string): string {
  const esc = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines: string[] = [
    `# BOM Revision Compare Report`,
    ``,
    `- **Baseline (Rev A):** ${esc(baselineName)} (${diff.baselineTotalRefs} discrete refs)`,
    `- **Revised (Rev B):** ${esc(revisedName)} (${diff.revisedTotalRefs} discrete refs)`,
    `- **Summary:** +${diff.addedCount} Added | -${diff.removedCount} Removed | ${diff.pnChangedCount} P/N Changed | ${diff.dnpChangedCount} DNP Changed | ${diff.mfrChangedCount} Mfr Changed | ${diff.findChangedCount} Find # Changed | ${diff.descChangedCount} Desc Changed | ${diff.unchangedCount} Unchanged`,
    ``,
    `## Per-Circuit-Reference Deltas (${diff.changes.length})`,
    ``,
    `| RefDes | Status | Changed Fields | Rev A (Old) | Rev B (New) |`,
    `| --- | --- | --- | --- | --- |`,
  ];

  if (diff.changes.length === 0) {
    lines.push(`| — | unchanged | — | No differences detected | No differences detected |`);
  } else {
    for (const ch of diff.changes) {
      const oldSummary = ch.oldPn ? `${ch.oldPn}${ch.oldMfr ? ` (${ch.oldMfr})` : ''}` : '—';
      const newSummary = ch.newPn ? `${ch.newPn}${ch.newMfr ? ` (${ch.newMfr})` : ''}` : '—';
      lines.push(
        `| ${esc(ch.refDes)} | ${esc(ch.status)} | ${esc((ch.changedFields || []).join(', ') || ch.status)} | ${esc(oldSummary)} | ${esc(newSummary)} |`
      );
    }
  }

  const changedRollups = diff.partRollups.filter((r) => r.status !== 'unchanged');
  lines.push(``);
  lines.push(`## Part-Number Quantity Rollup (${changedRollups.length} changed P/Ns)`);
  lines.push(``);
  lines.push(`| Part Number | Status | Rev A Qty | Rev B Qty | Net Δ | Added Refs | Removed Refs |`);
  lines.push(`| --- | --- | ---: | ---: | ---: | --- | --- |`);
  if (changedRollups.length === 0) {
    lines.push(`| — | unchanged | 0 | 0 | 0 | — | — |`);
  } else {
    for (const r of changedRollups) {
      const deltaStr = r.qtyDelta > 0 ? `+${r.qtyDelta}` : String(r.qtyDelta);
      lines.push(
        `| ${esc(r.partNumber)} | ${esc(r.status)} | ${r.oldQty} | ${r.newQty} | ${deltaStr} | ${esc(r.addedRefs.join(', ') || '—')} | ${esc(r.removedRefs.join(', ') || '—')} |`
      );
    }
  }

  return lines.join('\n');
}

/**
 * Generates a realistic Rev B baseline BOM from the active Rev C BOM
 * for instant ECO Diff demonstration (R104 P/N change, TP4 added, C99 removed).
 */
export function buildDemoBaselineBomRows(activeRows: BomRow[]): BomRow[] {
  const cloned = activeRows.map((r) => ({ ...r, refDesList: [...r.refDesList] }));

  // Split R104 out with an older P/N in Rev B, and remove TP4 from TP1-TP4
  const out: BomRow[] = [];
  for (const r of cloned) {
    if (r.refDesList.includes('R104')) {
      out.push({
        ...r,
        refDesList: r.refDesList.filter((x) => x !== 'R104'),
      });
      out.push({
        id: 'base-r104',
        rowIndex: 99,
        findNumber: r.findNumber,
        refDesRaw: 'R104',
        refDesList: ['R104'],
        partNumber: 'M55342K06B10K0M',
        description: 'RES CHIP 10.0K OHM 5% 0805 (REV B LEGACY)',
        quantity: 1,
        manufacturer: 'Vishay',
      });
    } else if (r.refDesList.includes('TP1')) {
      out.push({
        ...r,
        refDesList: ['TP1', 'TP2', 'TP3'],
        quantity: 3,
      });
    } else {
      out.push(r);
    }
  }

  out.push({
    id: 'base-c99',
    rowIndex: 100,
    findNumber: '99',
    refDesRaw: 'C99',
    refDesList: ['C99'],
    partNumber: 'CDR32BP472BKUS',
    description: 'CAP CER 4700PF 50V (REMOVED IN REV C)',
    quantity: 1,
    manufacturer: 'KEMET',
  });

  return out;
}
