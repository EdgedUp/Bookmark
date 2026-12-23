import { describe, expect, it, vi } from 'vitest';
import {
  buildSuperCommandPreview,
  fuzzyScore,
  parseSuperCommand,
  type ParsedSuperCommand,
} from '../plugins/search/commandParser';

describe('commandParser', () => {
  it('scores exact, prefix, word-boundary, and subsequence fuzzy matches in descending order', () => {
    const exact = fuzzyScore('U1', 'U1');
    const prefix = fuzzyScore('U100', 'U1');
    const boundary = fuzzyScore('NET_U1_CLK', 'U1');
    const subseq = fuzzyScore('USB1_DP', 'U1');
    const miss = fuzzyScore('GND', 'U1');

    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(boundary);
    expect(boundary).toBeGreaterThan(subseq);
    expect(subseq).toBeGreaterThan(0);
    expect(miss).toBe(0);
    expect(fuzzyScore('U1', '')).toBe(1);
  });

  it('returns null for normal search queries and invalid super-commands', () => {
    expect(parseSuperCommand('U1')).toBeNull();
    expect(parseSuperCommand('>')).toBeNull();
    expect(parseSuperCommand('>unknown foo')).toBeNull();
    expect(parseSuperCommand('>explode abc')).toBeNull();
    expect(parseSuperCommand('>finish gold')).toBeNull();
    expect(parseSuperCommand('>mask rainbow')).toBeNull();
    expect(parseSuperCommand('>silk neon')).toBeNull();
    expect(parseSuperCommand('>export pdf')).toBeNull();
  });

  it('parses all supported > super-commands', () => {
    expect(parseSuperCommand('>focus U1')).toEqual({ type: 'focus', target: 'U1' });
    expect(parseSuperCommand('>net GND')).toEqual({ type: 'net', name: 'GND', color: undefined });
    expect(parseSuperCommand('>net +3V3 #ffd400')).toEqual({
      type: 'net',
      name: '+3V3',
      color: '#ffd400',
    });
    expect(parseSuperCommand('>clear nets')).toEqual({ type: 'clear-nets' });
    expect(parseSuperCommand('>clear')).toEqual({ type: 'clear-nets' });
    expect(parseSuperCommand('>explode 50%')).toEqual({ type: 'explode', percent: 50 });
    expect(parseSuperCommand('>explode 0.4')).toEqual({ type: 'explode', percent: 40 });
    expect(parseSuperCommand('>explode 150%')).toEqual({ type: 'explode', percent: 100 });
    expect(parseSuperCommand('>view top')).toEqual({ type: 'view', preset: 'top' });
    expect(parseSuperCommand('>view fit')).toEqual({ type: 'view', preset: 'fit' });
    expect(parseSuperCommand('>xray')).toEqual({ type: 'xray', mode: 'toggle' });
    expect(parseSuperCommand('>xray on')).toEqual({ type: 'xray', mode: 'on' });
    expect(parseSuperCommand('>xray off')).toEqual({ type: 'xray', mode: 'off' });
    expect(parseSuperCommand('>hide SILKSCREEN')).toEqual({ type: 'hide-layer', query: 'SILKSCREEN' });
    expect(parseSuperCommand('>show TOP')).toEqual({ type: 'show-layer', query: 'TOP' });
    expect(parseSuperCommand('>isolate L2')).toEqual({ type: 'isolate-layer', query: 'L2' });
    expect(parseSuperCommand('>layers reset')).toEqual({ type: 'layers-reset' });
    expect(parseSuperCommand('>finish enig')).toEqual({ type: 'finish', preset: 'enig' });
    expect(parseSuperCommand('>finish hasl')).toEqual({ type: 'finish', preset: 'hasl' });
    expect(parseSuperCommand('>mask black matte')).toEqual({
      type: 'mask',
      preset: 'matte-black',
      finish: 'matte',
    });
    expect(parseSuperCommand('>mask blue')).toEqual({
      type: 'mask',
      preset: 'blue',
      finish: undefined,
    });
    expect(parseSuperCommand('>silk yellow')).toEqual({ type: 'silk', preset: 'yellow' });
    expect(parseSuperCommand('>export png-transparent')).toEqual({
      type: 'export',
      kind: 'png-transparent',
    });
    expect(parseSuperCommand('>export pnp')).toEqual({ type: 'export', kind: 'coords-csv' });
    expect(parseSuperCommand('>export bom')).toEqual({ type: 'export', kind: 'bom-csv' });
    expect(parseSuperCommand('>export netlist')).toEqual({ type: 'export', kind: 'netlist-json' });
    expect(parseSuperCommand('>copy link')).toEqual({ type: 'copy-link' });
    expect(parseSuperCommand('>copy xy')).toEqual({ type: 'copy-xy', target: undefined });
    expect(parseSuperCommand('>copy xy R1')).toEqual({ type: 'copy-xy', target: 'R1' });
    expect(parseSuperCommand('>slice x 40% flip')).toEqual({
      type: 'slice',
      axis: 'x',
      percent: 40,
      flip: true,
    });
    expect(parseSuperCommand('>slice off')).toEqual({ type: 'slice', axis: 'off' });
    expect(parseSuperCommand('>labels on')).toEqual({ type: 'labels', mode: 'on' });
    expect(parseSuperCommand('>procedural off')).toEqual({ type: 'procedural', mode: 'off' });
    expect(parseSuperCommand('>drc')).toEqual({ type: 'drc' });
    expect(parseSuperCommand('>assembly')).toEqual({ type: 'assembly' });
  });

  it('builds executable super-command preview entries', () => {
    const dispatch = vi.fn<(cmd: ParsedSuperCommand) => boolean>(() => true);
    const items = buildSuperCommandPreview('>explode 75%', dispatch);
    expect(items[0]?.id).toBe('super:exec');
    expect(items[0]?.badge).toBe('RUN');
    items[0]?.execute();
    expect(dispatch).toHaveBeenCalledWith({ type: 'explode', percent: 75 });

    expect(buildSuperCommandPreview('regular query', dispatch)).toEqual([]);
  });
});
