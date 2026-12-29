import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../utils/contrast';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

function extractBlockVars(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`));
  if (!m) throw new Error(`Missing CSS block for ${selector}`);
  const vars: Record<string, string> = {};
  for (const line of m[1].matchAll(/(--pcb-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[line[1]] = line[2].trim();
  }
  return vars;
}

describe('semantic design tokens (Stage 2 / #7)', () => {
  const dark = extractBlockVars(':root');
  const light = extractBlockVars(":root[data-theme='light']");

  it('maintains 1:1 token parity between dark and light themes', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
    expect(Object.keys(dark).length).toBeGreaterThanOrEqual(30);
  });

  it('contains zero !important declarations outside prefers-reduced-motion', () => {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const withoutReducedMotion = withoutComments.replace(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/,
      '',
    );
    expect(withoutReducedMotion).not.toContain('!important');
  });

  it('keeps every semantic token fg/bg pair WCAG AA in both themes', () => {
    const textPairs: Array<[string, string, number]> = [
      ['--pcb-text', '--pcb-bg', 4.5],
      ['--pcb-text', '--pcb-surface', 4.5],
      ['--pcb-text', '--pcb-surface-muted', 4.5],
      ['--pcb-text-secondary', '--pcb-surface', 4.5],
      ['--pcb-text-muted', '--pcb-surface', 4.5],
      ['--pcb-text-muted', '--pcb-surface-muted', 4.5],
      ['--pcb-info-text', '--pcb-info-bg', 4.5],
      ['--pcb-info-text', '--pcb-info-bg-strong', 4.5],
      ['--pcb-info-inline-text', '--pcb-surface', 4.5],
      ['--pcb-warn-text', '--pcb-warn-bg', 4.5],
      ['--pcb-warn-inline-text', '--pcb-surface', 4.5],
      ['--pcb-ok-text', '--pcb-ok-bg', 4.5],
      ['--pcb-ok-inline-text', '--pcb-surface', 4.5],
      ['--pcb-danger-text', '--pcb-danger-bg', 4.5],
      ['--pcb-danger-inline-text', '--pcb-surface', 4.5],
      ['--pcb-critical-text', '--pcb-critical-bg', 4.5],
      ['--pcb-critical-inline-text', '--pcb-surface', 4.5],
      ['--pcb-special-text', '--pcb-special-bg', 4.5],
      ['--pcb-on-saturated', '--pcb-accent-fill', 4.5],
      ['--pcb-on-saturated', '--pcb-ok-fill', 4.5],
      ['--pcb-on-saturated', '--pcb-badge-rose-bg', 4.5],
      ['--pcb-on-saturated', '--pcb-badge-amber-bg', 4.5],
      ['--pcb-control-border', '--pcb-surface', 3.0],
      ['--pcb-info-border', '--pcb-surface', 3.0],
      ['--pcb-warn-border', '--pcb-surface', 3.0],
      ['--pcb-ok-border', '--pcb-surface', 3.0],
      ['--pcb-danger-border', '--pcb-surface', 3.0],
      ['--pcb-critical-border', '--pcb-surface', 3.0],
      ['--pcb-special-border', '--pcb-surface', 3.0],
    ];
    for (const [themeName, tokens] of [['dark', dark], ['light', light]] as const) {
      for (const [fgVar, bgVar, min] of textPairs) {
        const fg = tokens[fgVar];
        const bg = tokens[bgVar];
        expect(fg, `${themeName} missing ${fgVar}`).toMatch(/^#[0-9a-f]{6}$/i);
        expect(bg, `${themeName} missing ${bgVar}`).toMatch(/^#[0-9a-f]{6}$/i);
        const ratio = contrastRatio(fg, bg);
        expect(
          ratio,
          `${themeName}: ${fgVar} (${fg}) on ${bgVar} (${bg}) = ${ratio.toFixed(2)}:1 < ${min}:1`,
        ).toBeGreaterThanOrEqual(min);
      }
    }
  });
});
