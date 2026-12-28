import { describe, expect, it } from 'vitest';
import { getRealDevicePixelRatio, installPixelRatioCap, MAX_PIXEL_RATIO } from '../utils/pixelRatioCap';

describe('pixelRatioCap', () => {
  it('caps DPR above the max and preserves the real value', () => {
    const target = { devicePixelRatio: 3 };
    expect(installPixelRatioCap(target)).toBe(true);
    expect(target.devicePixelRatio).toBe(MAX_PIXEL_RATIO);
    expect(getRealDevicePixelRatio()).toBe(3);
  });

  it('is idempotent', () => {
    const target = { devicePixelRatio: 2 };
    expect(installPixelRatioCap(target)).toBe(true);
    expect(target.devicePixelRatio).toBe(MAX_PIXEL_RATIO);
  });
});
