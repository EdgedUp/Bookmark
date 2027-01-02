import { getDefaultLocalStorage, safeStorageSet } from '../../utils/safeStorage';
import type { ModelQualityPreset } from '../models/proceduralPackages';

export const QUALITY_PRESET_STORAGE_KEY = 'pcb3d-model-quality-preset-v1';

export interface QualityPresetStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function defaultStorage(): QualityPresetStorageLike | null {
  return getDefaultLocalStorage();
}

export function parseQualityPreset(value: unknown): ModelQualityPreset | null {
  return value === 'auto' || value === 'high' || value === 'balanced' || value === 'performance'
    ? value
    : null;
}

/** Load the persisted preset; defaults to 'auto' on missing/corrupt/blocked storage. */
export function loadPersistedQualityPreset(
  storage: QualityPresetStorageLike | null = defaultStorage(),
): ModelQualityPreset {
  try {
    return parseQualityPreset(storage?.getItem(QUALITY_PRESET_STORAGE_KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

/** Persist the preset. Returns false when storage is unavailable/blocked. */
export function savePersistedQualityPreset(
  preset: ModelQualityPreset,
  storage: QualityPresetStorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  return safeStorageSet(QUALITY_PRESET_STORAGE_KEY, preset, storage).ok;
}
