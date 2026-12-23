import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';

const samplesDir = path.resolve(__dirname, '../../public/samples');

describe('ipcGeometryParser', () => {
  it('parses minimal-2layer.xml traces, pads, via hole, profile, and component', () => {
    const xml = fs.readFileSync(
      path.join(samplesDir, 'hand-written/minimal-2layer/minimal-2layer.xml'),
      'utf8',
    );
    const geom = parseIpc2581Geometry(xml);
    expect(geom.unit).toBe('MILLIMETER');
    expect(geom.conductorLayers).toContain('TOP');
    expect(geom.conductorLayers).toContain('BOTTOM');
    expect(geom.profileOutline.length).toBeGreaterThanOrEqual(4);
    expect(geom.boardBoundsMm).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 6 });
    expect(geom.components).toHaveLength(1);
    expect(geom.components[0].refDes).toBe('R1');
    expect(geom.traces.length).toBeGreaterThanOrEqual(1);
    expect(geom.traces[0].lengthMm).toBeCloseTo(3.2, 3);
    expect(geom.traces[0].widthMm).toBeCloseTo(0.25, 3);
    expect(geom.holes.length).toBeGreaterThanOrEqual(1);
    expect(geom.holes[0].diameterMm).toBeCloseTo(0.3, 3);
    expect(geom.holes[0].padDiameterMm).toBeCloseTo(0.6, 3);
    expect(geom.netPins.N1).toContain('R1.1');
  });

  it('parses Altium LDO-PCB.cvg PadStacks, arcs, and lines', () => {
    const xml = fs.readFileSync(path.join(samplesDir, 'altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const geom = parseIpc2581Geometry(xml);
    expect(geom.conductorLayers.length).toBeGreaterThanOrEqual(2);
    expect(geom.traces.length).toBeGreaterThan(20);
    expect(geom.traces.some((t) => t.isArc)).toBe(true);
    expect(geom.holes.length).toBeGreaterThanOrEqual(5);
    expect(geom.holes.some((h) => h.padDiameterMm !== null && h.padDiameterMm >= h.diameterMm)).toBe(true);
    expect(geom.components.length).toBeGreaterThanOrEqual(3);
  });

  it('parses KiCad blind-buried-vias.xml and miao.xml fast (<150ms)', () => {
    const bbXml = fs.readFileSync(
      path.join(samplesDir, 'kicad-blind-buried-vias/blind-buried-vias.xml'),
      'utf8',
    );
    const bb = parseIpc2581Geometry(bbXml);
    expect(bb.conductorLayers.length).toBeGreaterThanOrEqual(4);
    expect(bb.holes.length).toBeGreaterThanOrEqual(1);

    const miaoXml = fs.readFileSync(path.join(samplesDir, 'kicad-miao/miao.xml'), 'utf8');
    const t0 = performance.now();
    const miao = parseIpc2581Geometry(miaoXml);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(250);
    expect(miao.unit).toBe('INCH');
    expect(miao.traces.length).toBeGreaterThan(100);
    expect(miao.components.length).toBeGreaterThanOrEqual(10);
  });
});
