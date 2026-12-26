import type { BoardLightingOptions, LightingPreset } from '@boardui/viewer';
import { safeStorageSet } from './safeStorage';

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : (globalThis.localStorage ?? null);
  } catch {
    return null;
  }
}

export const LIGHTING_STORAGE_KEY = 'dla-milspec-pcb3d-lighting-v1';

export type ResolvedLighting = Required<BoardLightingOptions>;

export const LIGHTING_PRESETS: Readonly<Record<LightingPreset, Omit<ResolvedLighting, 'preset'>>> = {
  'studio-soft': {
    keyIntensity: 0.72,
    underIntensity: 0.52,
    ambientIntensity: 0.95,
    environmentIntensity: 0.42,
    exposure: 1.02,
  },
  'matte-inspection': {
    keyIntensity: 0.4,
    underIntensity: 0.4,
    ambientIntensity: 1.35,
    environmentIntensity: 0.22,
    exposure: 1.0,
  },
  classic: {
    keyIntensity: 1.2,
    underIntensity: 0.9,
    ambientIntensity: 0.0,
    environmentIntensity: 1.0,
    exposure: 1.0,
  },
  dramatic: {
    keyIntensity: 1.15,
    underIntensity: 0.35,
    ambientIntensity: 0.45,
    environmentIntensity: 0.65,
    exposure: 1.05,
  },
};

export const DEFAULT_LIGHTING: ResolvedLighting = {
  preset: 'studio-soft',
  ...LIGHTING_PRESETS['studio-soft'],
};

const VALID_PRESETS = new Set<LightingPreset>(['studio-soft', 'matte-inspection', 'classic', 'dramatic']);

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function normalizeLighting(raw?: Partial<BoardLightingOptions> | null): ResolvedLighting {
  const presetCandidate = raw?.preset;
  const preset: LightingPreset =
    presetCandidate && VALID_PRESETS.has(presetCandidate) ? presetCandidate : DEFAULT_LIGHTING.preset;
  const base = LIGHTING_PRESETS[preset];
  return {
    preset,
    keyIntensity: clampNum(raw?.keyIntensity, 0, 2.5, base.keyIntensity),
    underIntensity: clampNum(raw?.underIntensity, 0, 2.5, base.underIntensity),
    ambientIntensity: clampNum(raw?.ambientIntensity, 0, 2.5, base.ambientIntensity),
    environmentIntensity: clampNum(raw?.environmentIntensity, 0, 1.5, base.environmentIntensity),
    exposure: clampNum(raw?.exposure, 0.5, 1.8, base.exposure),
  };
}

export function presetLighting(preset: LightingPreset): ResolvedLighting {
  return {
    preset,
    ...LIGHTING_PRESETS[preset],
  };
}

export function loadPersistedLighting(
  storage: Pick<Storage, 'getItem'> | null = defaultStorage(),
): ResolvedLighting {
  try {
    const raw = storage?.getItem(LIGHTING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LIGHTING };
    const parsed = JSON.parse(raw) as Partial<BoardLightingOptions>;
    return normalizeLighting(parsed);
  } catch {
    return { ...DEFAULT_LIGHTING };
  }
}

export function savePersistedLighting(
  lighting: BoardLightingOptions,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage(),
): boolean {
  return safeStorageSet(LIGHTING_STORAGE_KEY, JSON.stringify(normalizeLighting(lighting)), storage).ok;
}
