import { describe, expect, it } from 'vitest';
import type { BomRow, PinSummary } from '../core/pluginTypes';
import {
  buildAssemblyGroups,
  serializeAssemblyChecklistCsv,
} from '../plugins/assembly/assemblyStorage';

describe('assemblyStorage', () => {
  it('groups BOM items by side/part/package in SMT-passive → SMT-IC → THMT order', () => {
    const bomRows: BomRow[] = [
      { id: 'cmp/J1', refDes: 'J1', partNumber: 'HDR-4', packageName: 'DIP4', side: 'TOP', mount: 'THMT', populate: 'YES', pinCount: 4, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'cmp/U1', refDes: 'U1', partNumber: 'LM1117', packageName: 'SOT-223', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 4, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'cmp/R2', refDes: 'R2', partNumber: '10K', packageName: '0603', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'cmp/R1', refDes: 'R1', partNumber: '10K', packageName: '0603', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'cmp/R9', refDes: 'R9', partNumber: 'DNP', packageName: '0603', side: 'TOP', mount: 'SMT', populate: 'DNP', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
    ];
    const pins: PinSummary[] = [
      { id: 'pin/R1/1', number: '1', name: '1', componentId: 'cmp/R1', refDes: 'R1', netId: 'net/GND', netName: 'GND' },
    ];
    const groups = buildAssemblyGroups(bomRows, pins);
    expect(groups).toHaveLength(3);
    expect(groups[0].partNumber).toBe('10K');
    expect(groups[0].refDesList).toEqual(['R1', 'R2']);
    expect(groups[0].pinIds).toEqual(['pin/R1/1']);
    expect(groups[1].partNumber).toBe('LM1117');
    expect(groups[2].partNumber).toBe('HDR-4');

    const csv = serializeAssemblyChecklistCsv(groups, { 'cmp/R1': true });
    expect(csv).toContain('R1,PLACED');
    expect(csv).toContain('R2,PENDING');
  });
});
