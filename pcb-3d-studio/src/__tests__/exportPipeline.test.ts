import { describe, expect, it } from 'vitest';
import type { GeometryBox, GeometryIndex } from '../core/geometryIndex';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildEcadCoordsCsv,
  buildNetlistCsv,
  buildNetlistJson,
  formatElementCoordsMm,
  safeFileStem,
} from '../utils/exportPipeline';

describe('exportPipeline', () => {
  it('converts glTF metres into board mm coordinates with Y-flip and formats strings', () => {
    const box: GeometryBox = {
      min: [0.009, 0.0008, -0.006],
      max: [0.011, 0.0016, -0.004],
      center: [0.01, 0.0012, -0.005],
    };
    const formatted = formatElementCoordsMm(box);
    expect(formatted.xMm).toBeCloseTo(10, 4);
    expect(formatted.yMm).toBeCloseTo(5, 4);
    expect(formatted.zMm).toBeCloseTo(1.2, 4);
    expect(formatted.sizeXMm).toBeCloseTo(2, 4);
    expect(formatted.sizeYMm).toBeCloseTo(2, 4);
    expect(formatted.xyText).toBe('10.000, 5.000');
    expect(formatted.xyzText).toBe('10.000, 5.000, 1.200');
  });

  it('builds ECAD centroid CSV with mm and mil columns', () => {
    const rows: BomRow[] = [
      {
        id: 'comp/U1',
        refDes: 'U1',
        partNumber: 'LM1117,3V3',
        packageName: 'SOT-223',
        side: 'TOP',
        mount: 'SMT',
        populate: 'YES',
        pinCount: 4,
        extras: {},
      },
      {
        id: 'comp/R1',
        refDes: 'R1',
        partNumber: '10K',
        packageName: '0603',
        side: 'BOTTOM',
        mount: 'SMT',
        populate: 'YES',
        pinCount: 2,
        extras: {},
      },
    ];
    const index: GeometryIndex = {
      count: 1,
      getBoardBounds: () => null,
      getBox: (id) =>
        id === 'comp/U1'
          ? {
              min: [0.024, 0, -0.013],
              max: [0.0268, 0.0015, -0.0124],
              center: [0.0254, 0.00075, -0.0127],
            }
          : null,
    };

    const csv = buildEcadCoordsCsv(rows, index);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Center X (mm),Center Y (mm),Center Z (mm),Center X (mil),Center Y (mil)');
    expect(lines[1]).toContain('"LM1117,3V3"');
    expect(lines[1]).toContain('25.4000,12.7000,0.7500,1000.00,500.00');
    expect(lines[2]).toContain('R1,10K,0603,BOTTOM,SMT,,,,,,,,2');
  });

  it('builds netlist JSON and CSV with pin membership', () => {
    const nets: NetSummary[] = [
      { id: 'net/GND', name: 'GND', pinCount: 2 },
      { id: 'net/VIN', name: 'VIN', pinCount: 1 },
    ];
    const pins: PinSummary[] = [
      { id: 'pin/U1/1', componentId: 'comp/U1', refDes: 'U1', number: '1', name: 'GND', netId: 'net/GND', netName: 'GND' },
      { id: 'pin/C1/2', componentId: 'comp/C1', refDes: 'C1', number: '2', name: '2', netId: 'net/GND', netName: 'GND' },
      { id: 'pin/U1/3', componentId: 'comp/U1', refDes: 'U1', number: '3', name: 'IN', netId: 'net/VIN', netName: 'VIN' },
      { id: 'pin/TP1/1', componentId: 'comp/TP1', refDes: 'TP1', number: '1', name: 'NC', netId: null, netName: null },
    ];

    const parsed = JSON.parse(buildNetlistJson('LDO-PCB', nets, pins));
    expect(parsed.board).toBe('LDO-PCB');
    expect(parsed.netCount).toBe(2);
    expect(parsed.pinCount).toBe(4);
    expect(parsed.nets[0].nodes).toHaveLength(2);
    expect(parsed.nets[1].nodes[0].refDes).toBe('U1');

    const csvLines = buildNetlistCsv(nets, pins).split('\n');
    expect(csvLines).toHaveLength(4);
    expect(csvLines[0]).toBe('Net Name,Net ID,RefDes,Pin Number,Pin Name');
    expect(csvLines[1]).toBe('GND,net/GND,U1,1,GND');
    expect(csvLines[3]).toBe('VIN,net/VIN,U1,3,IN');
  });

  it('sanitizes filenames cleanly', () => {
    expect(safeFileStem('LDO Rev A / Test!')).toBe('LDO_Rev_A_Test_');
    expect(safeFileStem('')).toBe('pcb-board');
  });
});
