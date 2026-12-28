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
    expect(installPixelRatioCap(target)).toBe(true);
    expect(target.devicePixelRatio).toBe(MAX_PIXEL_RATIO);
  });

  it('delegates to the original getter so monitor/zoom changes stay live', () => {
    let underlying = 2;
    const proto = {};
    Object.defineProperty(proto, 'devicePixelRatio', {
      configurable: true,
      get: () => underlying,
    });
    const target = Object.create(proto) as { devicePixelRatio: number };
    expect(installPixelRatioCap(target)).toBe(true);
    expect(target.devicePixelRatio).toBe(MAX_PIXEL_RATIO);
    expect(getRealDevicePixelRatio()).toBe(2);
    underlying = 1; // moved to a 1x display / zoomed out
    expect(target.devicePixelRatio).toBe(1);
    expect(getRealDevicePixelRatio()).toBe(1);
    underlying = 3;
    expect(target.devicePixelRatio).toBe(MAX_PIXEL_RATIO);
    expect(getRealDevicePixelRatio()).toBe(3);
  });

  it('fails cleanly on a non-configurable own property', () => {
    const target = {} as { devicePixelRatio: number };
    Object.defineProperty(target, 'devicePixelRatio', { value: 2, configurable: false });
    expect(installPixelRatioCap(target)).toBe(false);
    expect(target.devicePixelRatio).toBe(2);
  });
});
