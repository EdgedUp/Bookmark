import { describe, expect, it } from 'vitest';
import { compareTeamcenterBom } from '../plugins/bom/teamcenterBom';
import type { BomRow } from '../core/pluginTypes';

const row = (refDes: string, partNumber: string): BomRow => ({
  id: refDes, refDes, partNumber, packageName: '0402', side: 'TOP', mount: 'SMT',
  populate: 'yes', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false,
});

describe('Teamcenter BOM compare', () => {
  it('official PN wins, deltas classified', () => {
    const base = [row('R1', 'PLACEHOLDER'), row('R2', 'ABC123'), row('R3', 'XYZ')];
    const table = [
      ['Item ID', 'RefDes', 'Qty', 'Description'],
      ['M55342K06B1B00R', 'R1', '1', 'Resistor'],
      ['ABC123', 'R2', '5', 'Resistor'],
      ['NEWPN', 'R99', '1', 'Extra'],
    ];
    const r = compareTeamcenterBom(base, table);
    expect(r.rows[0].partNumber).toBe('M55342K06B1B00R');
    expect(r.rows[0].extras['Schematic PN']).toBe('PLACEHOLDER');
    expect(r.pnChanged).toBe(1);
    expect(r.missing).toBe(1);
    expect(r.extra).toBe(1);
    expect(r.qtyMismatch).toBe(1);
  });
});

describe('column precedence (P1-16)', () => {
  it('Part Number beats Item No; Find No is not RefDes', () => {
    const r = compareTeamcenterBom([row('R1', 'OLD')], [
      ['Find No', 'Item No', 'Part Number', 'RefDes'],
      ['100', '200', 'REALPN', 'R1'],
    ]);
    expect(r.rows[0].partNumber).toBe('REALPN');
  });
});
