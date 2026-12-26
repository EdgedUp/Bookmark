import type { BoardViewerElement, LayerState } from '@boardui/viewer';
import type { IpcStackupData } from '../../core/ipcStackupParser';

export interface StackupRowModel {
  id: string;
  name: string;
  kind: 'layer' | 'drill';
  role: string;
  side: string;
  visible: boolean;
  color: string;
  zMinMm: number | null;
  zMaxMm: number | null;
  thicknessMm: number | null;
  thicknessUm: number | null;
  thicknessMils: number | null;
  thicknessSource: 'FILE' | 'DEFAULT' | 'UNKNOWN';
  synthesized: boolean;
  copperWeightOz: number | null;
  copperWeightDerived: boolean;
  material: string | null;
  dielectricEr: number | null;
  tolPlusMm: number | null;
  tolMinusMm: number | null;
}

export interface DrillSpanModel {
  id: string;
  name: string;
  fromLayerId: string;
  toLayerId: string;
  fromIndex: number;
  toIndex: number;
  visible: boolean;
}

export interface StackupModel {
  layers: StackupRowModel[];
  drills: DrillSpanModel[];
  totalThicknessMm: number;
  overallSource: string | null;
}

const ROLE_DEFAULT_COLORS: Record<string, string> = {
  COPPER: '#c98a4b',
  DIELECTRIC: '#3f5b47',
  SOLDERMASK: '#227a44',
  SILKSCREEN: '#e2e8f0',
  PASTE: '#94a3b8',
  COURTYARD: '#c07aae',
  ASSEMBLY: '#7db2c4',
  DOCUMENTATION: '#9fbf73',
  DRILL: '#94a3b8',
};

const PHYSICAL_ROLES = new Set(['SOLDERMASK', 'COPPER', 'DIELECTRIC', 'SILKSCREEN', 'PASTE']);

export function buildStackupModel(
  viewer: BoardViewerElement | null,
  layerStates: readonly LayerState[],
  ipcStackup: IpcStackupData | null,
): StackupModel {
  const physicalLayers: StackupRowModel[] = [];
  const rawDrills: Array<{ id: string; name: string; from: string; to: string; visible: boolean }> = [];

  for (const ls of layerStates) {
    const info = viewer?.info(ls.id)?.properties ?? {};
    if (ls.kind === 'drill') {
      rawDrills.push({
        id: ls.id,
        name: ls.name,
        from: String(info.from ?? ''),
        to: String(info.to ?? ''),
        visible: ls.visible,
      });
      continue;
    }

    const role = String(ls.role ?? info.role ?? 'OTHER').toUpperCase();
    if (!PHYSICAL_ROLES.has(role)) continue;

    const zMinM = typeof info.zMin === 'number' ? info.zMin : null;
    const zMaxM = typeof info.zMax === 'number' ? info.zMax : null;
    const zMinMm = zMinM !== null ? zMinM * 1000 : null;
    const zMaxMm = zMaxM !== null ? zMaxM * 1000 : null;

    const xmlEntry = ipcStackup?.layersByName[ls.name];
    const thicknessMm =
      zMinMm !== null && zMaxMm !== null
        ? Math.max(0, zMaxMm - zMinMm)
        : (xmlEntry?.thicknessMm !== undefined && xmlEntry.thicknessMm !== null
            ? Math.max(0, xmlEntry.thicknessMm)
            : null);
    const thicknessUm = thicknessMm !== null ? thicknessMm * 1000 : null;
    const thicknessMils = thicknessMm !== null ? thicknessMm / 0.0254 : null;

    let copperWeightOz: number | null = xmlEntry?.copperWeightOz ?? null;
    let copperWeightDerived = false;
    if (role === 'COPPER' && copperWeightOz === null && thicknessUm !== null && thicknessUm > 0) {
      // Nominal PCB rule: 1 oz/ft^2 ≈ 34.8 µm (~1.37 mil)
      copperWeightOz = Math.round((thicknessUm / 34.8) * 100) / 100;
      copperWeightDerived = true;
    }

    const thicknessSourceRaw = String(info.thicknessSource ?? 'UNKNOWN').toUpperCase();
    const thicknessSource =
      thicknessSourceRaw === 'FILE' || thicknessSourceRaw === 'DEFAULT'
        ? thicknessSourceRaw
        : 'UNKNOWN';

    physicalLayers.push({
      id: ls.id,
      name: ls.name,
      kind: 'layer',
      role,
      side: String(ls.side ?? info.side ?? ''),
      visible: ls.visible,
      color: ls.color || ROLE_DEFAULT_COLORS[role] || '#64748b',
      zMinMm,
      zMaxMm,
      thicknessMm,
      thicknessUm,
      thicknessMils,
      thicknessSource,
      synthesized: Boolean(info.synthesized),
      copperWeightOz,
      copperWeightDerived,
      material: xmlEntry?.material ?? xmlEntry?.materialType ?? (role === 'DIELECTRIC' ? 'FR-4 (nominal)' : null),
      dielectricEr: xmlEntry?.dielectricEr ?? null,
      tolPlusMm: xmlEntry?.tolPlusMm ?? null,
      tolMinusMm: xmlEntry?.tolMinusMm ?? null,
    });
  }

  // Sort top-to-bottom by zMax descending; keep null-z entries ordered stably at the end.
  const orderIndex = new Map<StackupRowModel, number>();
  physicalLayers.forEach((l, idx) => orderIndex.set(l, idx));
  physicalLayers.sort((a, b) => {
    const aHas = a.zMaxMm !== null;
    const bHas = b.zMaxMm !== null;
    if (aHas && bHas && a.zMaxMm !== b.zMaxMm) return b.zMaxMm! - a.zMaxMm!;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0);
  });

  const idxByLayerId = new Map<string, number>();
  physicalLayers.forEach((l, idx) => idxByLayerId.set(l.id, idx));

  const drills: DrillSpanModel[] = [];
  for (const d of rawDrills) {
    const fromIdx = idxByLayerId.get(d.from);
    const toIdx = idxByLayerId.get(d.to);
    if (fromIdx === undefined || toIdx === undefined) continue;
    drills.push({
      id: d.id,
      name: d.name,
      fromLayerId: d.from,
      toLayerId: d.to,
      fromIndex: Math.min(fromIdx, toIdx),
      toIndex: Math.max(fromIdx, toIdx),
      visible: d.visible,
    });
  }

  const totalThicknessMm =
    ipcStackup?.overallThicknessMm ??
    physicalLayers.reduce((sum, l) => sum + (l.role === 'PASTE' || l.role === 'SILKSCREEN' ? 0 : (l.thicknessMm ?? 0)), 0);

  return {
    layers: physicalLayers,
    drills,
    totalThicknessMm,
    overallSource: ipcStackup?.whereMeasured ?? null,
  };
}
