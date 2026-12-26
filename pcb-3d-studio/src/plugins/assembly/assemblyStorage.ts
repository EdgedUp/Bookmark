import type { BomRow, PinSummary } from '../../core/pluginTypes';
import { escapeCsvCell } from '../../utils/activeBomHandoff';

export interface AssemblyGroup {
  key: string;
  side: string;
  partNumber: string;
  packageName: string;
  mount: string;
  orderRank: number;
  componentIds: string[];
  refDesList: string[];
  pinIds: string[];
}

export type AssemblyPlacedMap = Record<string, boolean>;

const STORAGE_PREFIX = 'dla-pcb3d-assembly-v1:';

function assemblyRank(row: BomRow): number {
  const isSmt = row.mount.toUpperCase().includes('SMT') || row.mount.toUpperCase().includes('SMD');
  const isPassive = /^(R|C|L|FB|D)\d/i.test(row.refDes);
  const sidePenalty = row.side.toUpperCase() === 'BOTTOM' ? 10 : 0;
  if (isSmt && isPassive) return sidePenalty + 1;
  if (isSmt) return sidePenalty + 2;
  return sidePenalty + 3; // THMT / mechanical last
}

export function buildAssemblyGroups(
  bomRows: readonly BomRow[],
  pins: readonly PinSummary[],
): AssemblyGroup[] {
  const pinsByComp = new Map<string, string[]>();
  for (const p of pins) {
    const list = pinsByComp.get(p.componentId) ?? [];
    list.push(p.id);
    pinsByComp.set(p.componentId, list);
  }

  const DNP_TOKENS = new Set([
    'NO',
    'DNP',
    'DNI',
    'DNF',
    'FALSE',
    'NF',
    'UNPOPULATED',
    'NOT POPULATED',
    'DO NOT POPULATE',
    '0',
  ]);
  const map = new Map<string, AssemblyGroup>();
  for (const row of bomRows) {
    if (DNP_TOKENS.has(row.populate.trim().toUpperCase())) continue;
    const key = `${row.side || 'TOP'}|${row.partNumber || 'UNSPEC'}|${row.packageName || 'PKG'}`;
    let grp = map.get(key);
    if (!grp) {
      grp = {
        key,
        side: row.side || 'TOP',
        partNumber: row.partNumber || '—',
        packageName: row.packageName || '—',
        mount: row.mount || 'SMT',
        orderRank: assemblyRank(row),
        componentIds: [],
        refDesList: [],
        pinIds: [],
      };
      map.set(key, grp);
    }
    grp.componentIds.push(row.id);
    grp.refDesList.push(row.refDes);
    const compPins = pinsByComp.get(row.id);
    if (compPins) grp.pinIds.push(...compPins);
    grp.orderRank = Math.min(grp.orderRank, assemblyRank(row));
  }

  const groups = [...map.values()];
  for (const g of groups) {
    const pairs = g.componentIds.map((id, i) => ({ id, ref: g.refDesList[i] ?? id }));
    pairs.sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
    g.componentIds = pairs.map((p) => p.id);
    g.refDesList = pairs.map((p) => p.ref);
  }
  groups.sort(
    (a, b) =>
      a.orderRank - b.orderRank ||
      a.packageName.localeCompare(b.packageName) ||
      a.partNumber.localeCompare(b.partNumber),
  );
  return groups;
}

export function loadAssemblyState(boardSha256: string): AssemblyPlacedMap {
  if (!boardSha256 || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${boardSha256}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: AssemblyPlacedMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === true) out[k] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveAssemblyState(boardSha256: string, placed: AssemblyPlacedMap): boolean {
  if (!boardSha256 || typeof localStorage === 'undefined') return false;
  try {
    const compact: AssemblyPlacedMap = {};
    for (const [k, v] of Object.entries(placed)) {
      if (v) compact[k] = true;
    }
    localStorage.setItem(`${STORAGE_PREFIX}${boardSha256}`, JSON.stringify(compact));
    return true;
  } catch {
    return false;
  }
}

export function serializeAssemblyChecklistCsv(
  groups: readonly AssemblyGroup[],
  placed: AssemblyPlacedMap,
): string {
  const headers = ['Side', 'Part Number', 'Package', 'Mount', 'RefDes', 'Status'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const g of groups) {
    for (let i = 0; i < g.componentIds.length; i++) {
      const id = g.componentIds[i];
      const ref = g.refDesList[i] ?? id;
      lines.push(
        [g.side, g.partNumber, g.packageName, g.mount, ref, placed[id] ? 'PLACED' : 'PENDING']
          .map(escapeCsvCell)
          .join(','),
      );
    }
  }
  return lines.join('\n');
}
