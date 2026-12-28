import type { BomRow } from '../../core/pluginTypes';
import { expandRefDesList } from './bomUtils';

export interface TeamcenterDelta {
  refDes: string;
  schematicPn: string;
  officialPn: string;
  kind: 'pn-changed' | 'missing-in-teamcenter' | 'extra-in-teamcenter' | 'qty-mismatch';
  detail: string;
}
export interface TeamcenterCompare {
  rows: BomRow[];
  deltas: TeamcenterDelta[];
  matched: number;
  pnChanged: number;
  missing: number;
  extra: number;
  qtyMismatch: number;
  officialCount: number;
}

const norm = (s: string) => String(s || '').trim().toUpperCase();
/** Normalize a header for anchored matching: case/space/punct-insensitive. */
const normHeader = (s: string) => String(s || '').trim().toLowerCase()
  .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').replace(/[:.]+$/, '').trim();
function col(headers: string[], pats: RegExp[], exclude?: RegExp): number {
  const normalized = headers.map(normHeader);
  for (const p of pats) {
    const i = normalized.findIndex((h) => p.test(h) && !(exclude && exclude.test(h)));
    if (i >= 0) return i;
  }
  return -1;
}
// Headers that merely mention a part number / designator in prose must
// never hijack the official column.
const PN_EXCLUDE = /description|manufacturer|\bmfr\b|vendor|supplier|alternate|substitute|schematic|drawing|\bdesc\b/;
const REF_EXCLUDE = /description|\bdesc\b|notes?|comment/;

/** Compare board/schematic BOM against official Teamcenter BOM table.
 *  Official PN wins for display; schematic PN preserved in extras. */
export function compareTeamcenterBom(baseRows: readonly BomRow[], table: string[][]): TeamcenterCompare {
  const empty: TeamcenterCompare = { rows: [...baseRows], deltas: [], matched: 0, pnChanged: 0, missing: 0, extra: 0, qtyMismatch: 0, officialCount: 0 };
  if (table.length < 2) return empty;
  const headers = table[0].map((h) => String(h || '').trim());
  // Anchored header matching, in precedence order. "Part Number
  // Description" and "Manufacturer Part Number" are not the official
  // PN column; "Reference Designator Notes" is not RefDes.
  const pnCol = col(headers, [
    /^part (number|no|#)( \(.*\))?$/,
    /^p\/n$/,
    /^partnumber$/,
    /^component (id|number|no)$/,
    /^item (id|number|no|#)$/,
    /^official part (number|no)$/,
    /^teamcenter part (number|no)$/,
  ], PN_EXCLUDE);
  const refCol = col(headers, [
    /^ref ?des(ignator)?$/,
    /^reference designator$/,
    /^designator$/,
    /^ref$/,
    /^reference$/,
  ], REF_EXCLUDE);
  const qtyCol = col(headers, [/^qty( \(.*\))?$/, /^quantity$/, /^quantities$/]);
  if (pnCol < 0) return empty;

  const official = new Map<string, { pn: string; qty: number; record: Record<string, string> }>();
  const pnQty = new Map<string, number>();
  for (let r = 1; r < table.length; r++) {
    const cells = table[r];
    if (!cells?.some((c) => String(c || '').trim())) continue;
    const pn = String(cells[pnCol] ?? '').trim();
    if (!pn) continue;
    const qty = qtyCol >= 0 ? parseFloat(String(cells[qtyCol] ?? '')) || 0 : 0;
    if (qty) pnQty.set(norm(pn), (pnQty.get(norm(pn)) ?? 0) + qty);
    const record: Record<string, string> = {};
    headers.forEach((h, i) => { const v = String(cells[i] ?? '').trim(); if (h && v) record[`TC ${h}`] = v; });
    const refs = refCol >= 0 ? expandRefDesList(String(cells[refCol] ?? '')) : [];
    for (const ref of refs) official.set(norm(ref), { pn, qty, record });
  }

  const deltas: TeamcenterDelta[] = [];
  let matched = 0; let pnChanged = 0; let missing = 0;
  const seenRefs = new Set<string>();
  const rows = baseRows.map((row) => {
    const hit = official.get(norm(row.refDes));
    if (!hit) {
      missing++;
      deltas.push({ refDes: row.refDes, schematicPn: row.partNumber, officialPn: '', kind: 'missing-in-teamcenter', detail: 'On board/schematic, not in official Teamcenter BOM' });
      return row;
    }
    seenRefs.add(norm(row.refDes));
    matched++;
    const schematicPn = row.extras['Schematic PN'] ?? row.partNumber;
    if (norm(hit.pn) !== norm(schematicPn)) {
      pnChanged++;
      deltas.push({ refDes: row.refDes, schematicPn, officialPn: hit.pn, kind: 'pn-changed', detail: 'Schematic PN replaced by official Teamcenter PN (placeholder resolved)' });
    }
    return {
      ...row,
      partNumber: hit.pn,
      extras: { ...row.extras, ...hit.record, 'Schematic PN': schematicPn, 'Official PN (Teamcenter)': hit.pn },
      matchedExternal: true,
    };
  });
  let extra = 0;
  for (const [ref, hit] of official) {
    if (!seenRefs.has(ref)) {
      extra++;
      deltas.push({ refDes: ref, schematicPn: '', officialPn: hit.pn, kind: 'extra-in-teamcenter', detail: 'In official Teamcenter BOM, not on board (orphan / DNP / mechanical?)' });
    }
  }
  let qtyMismatch = 0;
  const boardPnQty = new Map<string, number>();
  for (const r of rows) boardPnQty.set(norm(r.partNumber), (boardPnQty.get(norm(r.partNumber)) ?? 0) + 1);
  for (const [pn, qty] of pnQty) {
    const boardQty = boardPnQty.get(pn) ?? 0;
    if (qty && boardQty && qty !== boardQty) {
      qtyMismatch++;
      deltas.push({ refDes: '—', schematicPn: '', officialPn: pn, kind: 'qty-mismatch', detail: `Teamcenter qty ${qty} vs board placements ${boardQty}` });
    }
  }
  return { rows, deltas, matched, pnChanged, missing, extra, qtyMismatch, officialCount: official.size };
}
