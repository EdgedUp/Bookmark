import { describe, expect, it } from 'vitest';
import { resolveEcadThemeMode } from '../themeSync';

describe('ECAD themeSync', () => {
  it('maps Finder light and parchment presets to light mode', () => {
    expect(resolveEcadThemeMode('light', true)).toBe('light');
    expect(resolveEcadThemeMode('parchment', true)).toBe('light');
  });

  it('maps Finder dark presets to dark mode', () => {
    expect(resolveEcadThemeMode('dark', false)).toBe('dark');
    expect(resolveEcadThemeMode('orbital', false)).toBe('dark');
    expect(resolveEcadThemeMode('console', false)).toBe('dark');
    expect(resolveEcadThemeMode('contrast', false)).toBe('dark');
  });

  it('falls back to system preference when unset or system', () => {
    expect(resolveEcadThemeMode('system', true)).toBe('dark');
    expect(resolveEcadThemeMode('system', false)).toBe('light');
    expect(resolveEcadThemeMode(null, false)).toBe('light');
    expect(resolveEcadThemeMode('', true)).toBe('dark');
  });
});
