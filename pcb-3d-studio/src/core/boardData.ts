import type { BoardViewerElement } from '@boardui/viewer';
import type { BomRow, NetSummary, PinSummary } from './pluginTypes';

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

export interface ExtractedBoardData {
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  boardSha256: string;
  boardThicknessMm: number | null;
  exportedBy: string | null;
  functionMode: string | null;
}

export function extractBoardData(viewer: BoardViewerElement): ExtractedBoardData {
  const boardInfo = viewer.info('board')?.properties ?? {};
  const source = (boardInfo.source ?? {}) as {
    sha256?: string;
    functionMode?: string;
    software?: { name?: string; revision?: string };
  };
  const boardThicknessMm =
    typeof boardInfo.thickness === 'number' && Number.isFinite(boardInfo.thickness)
      ? boardInfo.thickness * 1000
      : null;
  const exportedBy = source.software?.name
    ? source.software.revision
      ? `${source.software.name} ${source.software.revision}`
      : source.software.name
    : null;

  const netNameById = new Map<string, string>();
  const netPinCount = new Map<string, number>();
  for (const netId of viewer.ids('net')) {
    const info = viewer.info(netId);
    const name = String((info?.properties?.name as string | undefined) || netId.replace(/^net\//, ''));
    netNameById.set(netId, name);
    netPinCount.set(netId, 0);
  }

  const compPinCount = new Map<string, number>();
  const compNets = new Map<string, Set<string>>();
  const compRefMap = new Map<string, string>();

  for (const cmpId of viewer.ids('component')) {
    const info = viewer.info(cmpId);
    const refDes = String((info?.properties?.refDes as string | undefined) || cmpId.replace(/^cmp\//, ''));
    compRefMap.set(cmpId, refDes);
    compPinCount.set(cmpId, 0);
    compNets.set(cmpId, new Set());
  }

  const pins: PinSummary[] = [];
  for (const pinId of viewer.ids('pin')) {
    const p = viewer.info(pinId)?.properties ?? {};
    const componentId = typeof p.component === 'string' ? p.component : '';
    const netId = typeof p.net === 'string' ? p.net : null;
    const netName = netId ? (netNameById.get(netId) ?? netId.replace(/^net\//, '')) : null;
    const refDes = componentId ? (compRefMap.get(componentId) ?? componentId.replace(/^cmp\//, '')) : '';
    if (componentId) {
      compPinCount.set(componentId, (compPinCount.get(componentId) ?? 0) + 1);
      if (netName) compNets.get(componentId)?.add(netName);
    }
    if (netId) {
      netPinCount.set(netId, (netPinCount.get(netId) ?? 0) + 1);
    }
    pins.push({
      id: pinId,
      number: String(p.number ?? ''),
      name: String(p.name ?? ''),
      componentId,
      refDes,
      netId,
      netName,
    });
  }
  pins.sort((a, b) => naturalCompare(`${a.refDes}.${a.number}`, `${b.refDes}.${b.number}`));

  const nets: NetSummary[] = [...netNameById.entries()]
    .map(([id, name]) => ({ id, name, pinCount: netPinCount.get(id) ?? 0 }))
    .sort((a, b) => naturalCompare(a.name, b.name));

  const bomRows: BomRow[] = viewer
    .ids('component')
    .map((id) => {
      const p = viewer.info(id)?.properties ?? {};
      const attrsRaw = p.attributes && typeof p.attributes === 'object' ? (p.attributes as Record<string, unknown>) : {};
      const attributes: Record<string, string> = {};
      for (const [k, v] of Object.entries(attrsRaw)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          attributes[k] = String(v);
        }
      }
      return {
        id,
        refDes: String(p.refDes ?? id.replace(/^cmp\//, '')),
        partNumber: String(p.part ?? ''),
        packageName: String(p.package ?? ''),
        side: String(p.side ?? ''),
        mount: String(p.mount ?? ''),
        populate: String(p.populate ?? 'UNKNOWN'),
        pinCount: compPinCount.get(id) ?? 0,
        nets: [...(compNets.get(id) ?? [])].sort(naturalCompare),
        attributes,
        extras: {},
        matchedExternal: false,
      };
    })
    .sort((a, b) => naturalCompare(a.refDes, b.refDes));

  let boardKey = source.sha256 ? String(source.sha256) : '';
  if (!boardKey) {
    const boardTitle = typeof boardInfo.name === 'string' ? boardInfo.name : (source.software?.name ?? '');
    const seed = `${boardTitle}|${bomRows.length}|${bomRows.map((r) => r.refDes).join(',')}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    boardKey = `fnv-${bomRows.length}-${(h >>> 0).toString(16).padStart(8, '0')}`;
  }

  return {
    bomRows,
    nets,
    pins,
    boardSha256: boardKey,
    boardThicknessMm,
    exportedBy,
    functionMode: source.functionMode ? String(source.functionMode) : null,
  };
}
