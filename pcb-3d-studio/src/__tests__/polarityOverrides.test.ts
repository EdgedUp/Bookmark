import { describe, expect, it } from 'vitest';
import {
  loadPolarityOverrides,
  POLARITY_OVERRIDES_STORAGE_KEY,
  savePolarityOverrides,
  togglePolarityOverride,
} from '../plugins/models/polarityOverrides';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
}

describe('polarityOverrides', () => {
  it('toggles, persists, and restores per-package/component polarity overrides', () => {
    const storage = makeMemoryStorage();
    let map = loadPolarityOverrides(storage);
    expect(map).toEqual({});

    map = togglePolarityOverride(map, 'pkg:DIOMELF4620M');
    expect(map['pkg:DIOMELF4620M']).toBe(true);
    expect(savePolarityOverrides(map, storage)).toBe(true);
    expect(loadPolarityOverrides(storage)).toEqual({ 'pkg:DIOMELF4620M': true });

    map = togglePolarityOverride(map, 'pkg:DIOMELF4620M');
    expect(map).toEqual({});

    storage.setItem(POLARITY_OVERRIDES_STORAGE_KEY, '{corrupt');
    expect(loadPolarityOverrides(storage)).toEqual({});
  });
});
