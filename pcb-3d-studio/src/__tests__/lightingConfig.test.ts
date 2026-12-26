import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIGHTING,
  LIGHTING_PRESETS,
  LIGHTING_STORAGE_KEY,
  loadPersistedLighting,
  normalizeLighting,
  presetLighting,
  savePersistedLighting,
} from '../utils/lightingConfig';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe('lightingConfig', () => {
  it('defaults to low-glare studio-soft preset', () => {
    expect(DEFAULT_LIGHTING.preset).toBe('studio-soft');
    expect(DEFAULT_LIGHTING.environmentIntensity).toBeLessThan(LIGHTING_PRESETS.classic.environmentIntensity);
    expect(DEFAULT_LIGHTING.keyIntensity).toBeLessThan(LIGHTING_PRESETS.classic.keyIntensity);
    expect(DEFAULT_LIGHTING.ambientIntensity).toBeGreaterThan(LIGHTING_PRESETS.classic.ambientIntensity);
  });

  it('normalizes presets, clamps out-of-range values, and ignores unknown presets', () => {
    const matte = presetLighting('matte-inspection');
    expect(matte.preset).toBe('matte-inspection');
    expect(matte.ambientIntensity).toBeGreaterThan(DEFAULT_LIGHTING.ambientIntensity);

    const clamped = normalizeLighting({
      preset: 'unknown-preset' as never,
      keyIntensity: 99,
      ambientIntensity: -5,
      environmentIntensity: 3,
      exposure: 0.1,
    });
    expect(clamped.preset).toBe('studio-soft');
    expect(clamped.keyIntensity).toBe(2.5);
    expect(clamped.ambientIntensity).toBe(0);
    expect(clamped.environmentIntensity).toBe(1.5);
    expect(clamped.exposure).toBe(0.5);
  });

  it('persists and restores lighting settings via storage and handles corrupt JSON', () => {
    const storage = makeMemoryStorage();
    const custom = { ...presetLighting('dramatic'), exposure: 1.18 };
    expect(savePersistedLighting(custom, storage)).toBe(true);
    expect(loadPersistedLighting(storage)).toEqual(custom);

    storage.setItem(LIGHTING_STORAGE_KEY, '{bad json');
    expect(loadPersistedLighting(storage)).toEqual(DEFAULT_LIGHTING);
  });
});
