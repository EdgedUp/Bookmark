import { describe, expect, it } from 'vitest';
import {
  buildCopperPathOverlayData,
  buildCopperPathOverlayMesh,
  copperPathLayerColor,
} from '../plugins/signals/CopperPathOverlay';
import type { CopperPathHop, PinToPinMetrics } from '../plugins/signals/copperPathGraph';

function hop(partial: Partial<CopperPathHop>): CopperPathHop {
  return {
    kind: 'trace', layerName: 'F.Cu',
    from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
    lengthMm: 10, widthMm: 0.25, copperOz: 1, er: 4.2, isInternal: false,
    resistanceOhm: 0.01, delayPs: 60, viaPour: false, estimated: false,
    ...partial,
  };
}

function path(netName: string, hops: CopperPathHop[], found = true): PinToPinMetrics {
  return {
    found, netName,
    from: { componentRef: 'U1', pin: '1' }, to: { componentRef: 'J1', pin: '1' },
    metric: 'length',
    lengthMm: hops.reduce((a, h) => a + h.lengthMm, 0),
    delayPs: 0, resistanceOhm: 0, hops,
    confidence: found ? 'exact' : 'disconnected', estimated: false, diagnostics: [],
  };
}

const opts = {
  boardThicknessMm: 1.6,
  conductorLayers: ['F.Cu', 'In1.Cu', 'B.Cu'],
  layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
  viewerLayers: [],
};

describe('buildCopperPathOverlayData', () => {
  it('drops disconnected/missing legs and caps hops with truncation flag', () => {
    const many = Array.from({ length: 10 }, (_, i) => hop({
      from: { x: i, y: 0 }, to: { x: i + 1, y: 0 }, lengthMm: 1,
    }));
    const data = buildCopperPathOverlayData([
      { id: 'P', label: 'P', colorMode: 'leg', color: '#22d3ee', path: path('DP', many) },
      { id: 'N', label: 'N', colorMode: 'leg', color: '#f472b6', path: path('DN', many, false) },
      { id: 'X', label: 'X', colorMode: 'leg', color: '#fff', path: null },
    ], null, 6)!;
    expect(data.legs.map((l) => l.id)).toEqual(['P']);
    expect(data.totalHops).toBe(10);
    expect(data.renderedHops).toBe(6);
    expect(data.truncated).toBe(true);
  });

  it('validates hover leg/hop', () => {
    const inputs = [{
      id: 'pin', label: 'SIG', colorMode: 'layer' as const, color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }];
    expect(buildCopperPathOverlayData(inputs, { legId: 'pin', hopIndex: 0 })!.hovered)
      .toEqual({ legId: 'pin', hopIndex: 0 });
    expect(buildCopperPathOverlayData(inputs, { legId: 'pin', hopIndex: 5 })!.hovered).toBeNull();
    expect(buildCopperPathOverlayData(inputs, { legId: 'nope', hopIndex: null })!.hovered).toBeNull();
  });

  it('returns null when nothing found', () => {
    expect(buildCopperPathOverlayData([
      { id: 'pin', label: 'SIG', colorMode: 'layer', color: '#fff', path: path('SIG', [], false) },
    ])).toBeNull();
  });
});

describe('copperPathLayerColor', () => {
  it('top cyan, bottom orange, inner distinct, unknown slate', () => {
    expect(copperPathLayerColor('F.Cu', opts.conductorLayers)).toBe('#22d3ee');
    expect(copperPathLayerColor('B.Cu', opts.conductorLayers)).toBe('#f59e0b');
    expect(copperPathLayerColor('In1.Cu', opts.conductorLayers)).not.toBe('#22d3ee');
    expect(copperPathLayerColor('???', opts.conductorLayers)).toBe('#e2e8f0');
  });
});

describe('buildCopperPathOverlayMesh', () => {
  it('builds trace + via barrel + pour geometry with vertex colors', () => {
    const data = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [
        hop({}),
        hop({
          kind: 'via', from: { x: 10, y: 0 }, to: { x: 10, y: 0 },
          layerName: 'F.Cu', toLayerName: 'B.Cu', lengthMm: 1.6,
        }),
        hop({
          kind: 'pour', viaPour: true, layerName: 'B.Cu',
          from: { x: 10, y: 0 }, to: { x: 20, y: 5 }, lengthMm: 11,
        }),
      ]),
    }])!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    expect(mesh).not.toBeNull();
    const pos = mesh.geometry.getAttribute('position');
    const col = mesh.geometry.getAttribute('color');
    expect(pos.count).toBeGreaterThan(50);
    expect(col.count).toBe(pos.count);
    expect(mesh.geometry.getIndex()!.count).toBeGreaterThan(50);
    // Via barrel spans board thickness: y range covers both faces.
    let minY = Infinity; let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minY = Math.min(minY, pos.getY(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(maxY - minY).toBeGreaterThan(0.0016);
    mesh.geometry.dispose();
  });

  it('diff P/N legs keep leg colors; hover dims other leg', () => {
    const mk = (net: string) => path(net, [hop({})]);
    const data = buildCopperPathOverlayData([
      { id: 'P', label: 'P', colorMode: 'leg', color: '#22d3ee', path: mk('DP') },
      { id: 'N', label: 'N', colorMode: 'leg', color: '#f472b6', path: mk('DN') },
    ], { legId: 'P', hopIndex: null })!;
    const mesh = buildCopperPathOverlayMesh(data, opts)!;
    const col = mesh.geometry.getAttribute('color');
    let maxR = 0; let maxB = 0;
    for (let i = 0; i < col.count; i++) {
      maxR = Math.max(maxR, col.getX(i));
      maxB = Math.max(maxB, col.getZ(i));
    }
    // Hovered P brightened toward white; N pink still present but dimmed.
    expect(maxB).toBeGreaterThan(0.8);
    expect(maxR).toBeGreaterThan(0.4);
    mesh.geometry.dispose();
  });

  it('hidden viewer layers skip hops', () => {
    const data = buildCopperPathOverlayData([{
      id: 'pin', label: 'SIG', colorMode: 'layer', color: '#22d3ee',
      path: path('SIG', [hop({})]),
    }])!;
    const mesh = buildCopperPathOverlayMesh(data, {
      ...opts,
      viewerLayers: [{ id: 'f.cu', name: 'F.Cu', visible: false }],
    });
    expect(mesh).toBeNull();
  });
});
