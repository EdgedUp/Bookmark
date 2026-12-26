import { safeStorageSet } from '../../utils/safeStorage';

export const POLARITY_OVERRIDES_STORAGE_KEY = 'dla-milspec-pcb3d-polarity-v1';

export type PolarityOverridesMap = Record<string, boolean>;

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : (globalThis.localStorage ?? null);
  } catch {
    return null;
  }
}

export function loadPolarityOverrides(
  storage: Pick<Storage, 'getItem'> | null = defaultStorage(),
): PolarityOverridesMap {
  try {
    const raw = storage?.getItem(POLARITY_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: PolarityOverridesMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === true) clean[k] = true;
    }
    return clean;
  } catch {
    return {};
  }
}

export function savePolarityOverrides(
  overrides: PolarityOverridesMap,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage(),
): boolean {
  return safeStorageSet(POLARITY_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides), storage).ok;
}

export function togglePolarityOverride(
  overrides: PolarityOverridesMap,
  key: string,
): PolarityOverridesMap {
  const next = { ...overrides };
  if (next[key]) delete next[key];
  else next[key] = true;
  return next;
}
