import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDevicePixelRatio } from '../utils/devicePixelRatio';

describe('getDevicePixelRatio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the live window DPR', () => {
    const fakeWindow = { devicePixelRatio: 2 };
    vi.stubGlobal('window', fakeWindow);
    expect(getDevicePixelRatio()).toBe(2);
    fakeWindow.devicePixelRatio = 3; // monitor move / zoom change
    expect(getDevicePixelRatio()).toBe(3);
  });

  it('falls back to 1 for a missing or zero DPR', () => {
    vi.stubGlobal('window', { devicePixelRatio: 0 });
    expect(getDevicePixelRatio()).toBe(1);
    vi.stubGlobal('window', undefined);
    expect(getDevicePixelRatio()).toBe(1);
  });
});
