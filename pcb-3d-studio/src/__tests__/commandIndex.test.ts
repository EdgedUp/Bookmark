import { describe, expect, it } from 'vitest';
import {
  buildUnifiedCommandIndex,
  detectDifferentialPairs,
  filterAndRankCommands,
} from '../plugins/search/commandIndex';

describe('commandIndex', () => {
  it('ranks exact RefDes/Net/Pin matches ahead of partial matches', () => {
    const entries = buildUnifiedCommandIndex({
      bomRows: [
        {
          id: 'cmp/U1',
          refDes: 'U1',
          partNumber: 'STM32',
          packageName: 'QFP48',
          side: 'TOP',
          mount: 'SMT',
          populate: 'YES',
          pinCount: 2,
          nets: ['3V3'],
          attributes: {},
          extras: {},
          matchedExternal: false,
        },
        {
          id: 'cmp/U10',
          refDes: 'U10',
          partNumber: 'LDO',
          packageName: 'SOT23',
          side: 'TOP',
          mount: 'SMT',
          populate: 'YES',
          pinCount: 3,
          nets: ['3V3'],
          attributes: {},
          extras: {},
          matchedExternal: false,
        },
      ],
      nets: [{ id: 'net/3V3', name: '3V3', pinCount: 2 }],
      pins: [{ id: 'pin/U1.1', number: '1', name: 'VDD', componentId: 'cmp/U1', refDes: 'U1', netId: 'net/3V3', netName: '3V3' }],
      layers: [{ id: 'layer/TOP', name: 'TOP', kind: 'layer', role: 'COPPER', side: 'TOP', visible: true }],
      onSelectComponent: () => {},
      onJumpNet: () => {},
      onJumpPin: () => {},
      onToggleLayer: () => {},
    });

    const u1Hits = filterAndRankCommands(entries, 'U1');
    expect(u1Hits[0].title).toBe('U1');
    expect(filterAndRankCommands(entries, 'U1.1')[0].kind).toBe('pin');
    expect(filterAndRankCommands(entries, '3v3', 'net')[0].title).toBe('3V3');
  });

  it('auto-detects differential pairs across _P/_N and +/- naming', () => {
    const pairs = detectDifferentialPairs([
      { id: 'net/USB_P', name: 'USB_P', pinCount: 2 },
      { id: 'net/USB_N', name: 'USB_N', pinCount: 2 },
      { id: 'net/CLK+', name: 'CLK+', pinCount: 2 },
      { id: 'net/CLK-', name: 'CLK-', pinCount: 2 },
      { id: 'net/GND', name: 'GND', pinCount: 10 },
    ]);
    expect(pairs).toHaveLength(2);
    expect(pairs.map((p) => p.label)).toEqual(['USB', 'CLK']);
  });
});
