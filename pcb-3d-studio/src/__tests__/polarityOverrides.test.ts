import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import { buildProceduralPackageGeometry } from '../plugins/models/proceduralPackages';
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

  it('inverts procedural MELF cathode band when polarityFlipped is true', () => {
    const base = resolvePackageSpec({ packageName: 'DIOMELF4620M', refDes: 'D12', pinCount: 2 });
    const bandCenterX = (flipped: boolean) => {
      const model = buildProceduralPackageGeometry({ ...base, polarityFlipped: flipped });
      const bandGeo = model.parts[2].geometry as BufferGeometry;
      bandGeo.computeBoundingBox();
      const cx = (bandGeo.boundingBox!.min.x + bandGeo.boundingBox!.max.x) / 2;
      for (const p of model.parts) {
        (p.geometry as BufferGeometry).dispose();
        (p.material as { dispose?: () => void }).dispose?.();
      }
      return cx;
    };
    const normal = bandCenterX(false);
    const flipped = bandCenterX(true);
    expect(Math.sign(flipped)).toBe(-Math.sign(normal));
  });
});
