import { describe, expect, it, vi } from 'vitest';
import { SpatialIndex } from '../core/spatialIndex';
import type { GeometryBox } from '../core/geometryIndex';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import {
  accessoryWorldBoxMm,
  boardEdgeClearanceMm,
  buildFitComponentIndex,
  buildSnapTargets,
  evaluateAccessoryFit,
  measureAccessoryToBox,
  snapAccessoryToTarget,
  type BoxMm,
  type FitComponent,
} from '../plugins/models/accessoryFit';
import {
  arrayAccessory,
  nudgeAccessory,
  resetAccessoryTransform,
  type AnchorLookup,
  type UserAccessory,
} from '../plugins/models/userAccessories';
import { serializeBomCsv, buildExcelSpreadsheetXml } from '../plugins/bom/bomExport';
import { accessoryToBomRow } from '../plugins/models/userAccessories';

const SHA = 'a'.repeat(64);
function makeAcc(over: Partial<UserAccessory> = {}): UserAccessory {
  return {
    id: 'acc-1', boardSha256: SHA, label: 'Spacer', modelId: 'm1', side: 'TOP',
    anchor: { kind: 'board', xMm: 50, yMm: 50, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
    scale: 1, visible: true, includeInBom: true,
    bom: { refDes: 'SP1', partNumber: 'SP-1', populate: 'YES', qty: 3 },
    createdAt: 1, updatedAt: 1, ...over,
  };
}
const lookup: AnchorLookup = {
  boardThicknessMm: 1.6,
  findComponent: (ref) => (ref === 'J1' ? { id: 'c/J1', refDes: 'J1', rotationDeg: 90 } : null),
  getComponentBox: (id) => (id === 'c/J1'
    ? { min: [0.045, 0.0008, -0.055], max: [0.055, 0.0068, -0.045], center: [0.05, 0.0038, -0.05] } as GeometryBox
    : null),
};
const local = { min: [-2, 0, -1] as [number, number, number], max: [2, 3, 1] as [number, number, number] };
const comp = (refDes: string, cx: number, cy: number, half = 2, zMax = 4): FitComponent => ({
  id: `c/${refDes}`, refDes,
  box: { min: [cx - half, cy - half, 0.8], max: [cx + half, cy + half, zMax], center: [cx, cy, zMax / 2] },
});
const outline = [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]];

describe('accessoryFit', () => {
  it('world AABB from local bounds + scale + yaw rotation', () => {
    const { box, estimated } = accessoryWorldBoxMm(makeAcc(), lookup, local);
    expect(estimated).toBe(false);
    expect(box.min[0]).toBeCloseTo(48, 6);
    expect(box.max[0]).toBeCloseTo(52, 6);
    expect(box.min[1]).toBeCloseTo(49, 6);
    expect(box.max[2]).toBeCloseTo(0.8 + 3, 6);
    const yawed = accessoryWorldBoxMm(
      makeAcc({ anchor: { kind: 'board', xMm: 50, yMm: 50, zOffsetMm: 0, rotationDeg: [0, 90, 0] } }),
      lookup, local,
    ).box;
    // 4x2 footprint becomes 2x4 after 90° yaw
    expect(yawed.max[0] - yawed.min[0]).toBeCloseTo(2, 5);
    expect(yawed.max[1] - yawed.min[1]).toBeCloseTo(4, 5);
    expect(accessoryWorldBoxMm(makeAcc(), lookup, null).estimated).toBe(true);
  });

  it('clearance, collision, anchor exclusion, spatial bound, edge overhang', () => {
    const fit = evaluateAccessoryFit({
      accessory: makeAcc(), lookup, localBounds: local,
      components: [comp('U1', 58, 50), comp('U2', 51, 50), comp('FAR', 500, 500)],
      outlines: outline,
    });
    expect(fit.candidateCount).toBe(2); // FAR outside search radius
    expect(fit.collisionCount).toBe(1);
    expect(fit.entries[0].refDes).toBe('U2');
    expect(fit.entries[0].collision).toBe(true);
    expect(fit.minClearanceMm).toBe(0);
    expect(fit.overhangsBoard).toBe(false);
    expect(fit.boardEdgeClearanceMm).toBeCloseTo(48, 5);
    expect(fit.caveat).toMatch(/Estimated AABB/);

    const near = evaluateAccessoryFit({
      accessory: makeAcc(), lookup, localBounds: local,
      components: [comp('U1', 58, 50)], outlines: outline,
    });
    expect(near.minClearanceMm).toBeCloseTo(4, 6); // 56-52
    expect(near.nearestRefDes).toBe('U1');

    const anchored = evaluateAccessoryFit({
      accessory: makeAcc({ anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] } }),
      lookup, localBounds: local,
      components: [comp('J1', 50, 50, 5, 6.8), comp('U1', 70, 50)],
      outlines: outline,
    });
    expect(anchored.entries.some((e) => e.isAnchor)).toBe(true);
    expect(anchored.collisionCount).toBe(0); // anchor contact excluded

    const edge = boardEdgeClearanceMm(
      { min: [-3, 40, 0], max: [1, 44, 2], center: [-1, 42, 1] } as BoxMm, outline,
    );
    expect(edge.overhangs).toBe(true);
    expect(edge.clearanceMm).toBeLessThan(0);
  });

  it('cutout clearance: corner-in-cutout, spanning slot, enclosed cutout, clear, touching', () => {
    const box = { min: [40, 40, 0], max: [60, 60, 2], center: [50, 50, 1] } as BoxMm;
    // Corner (40,40) inside cutout 35..45 x 35..45: depth to cutout edge = 5.
    const corner = boardEdgeClearanceMm(box, outline, [
      [{ x: 35, y: 35 }, { x: 45, y: 35 }, { x: 45, y: 45 }, { x: 35, y: 45 }],
    ]);
    expect(corner.overhangs).toBe(true);
    expect(corner.clearanceMm).toBeLessThan(0);
    expect(corner.clearanceMm).toBeCloseTo(-5, 6);

    // Vertical slot 44..46 spanning the footprint: no corner/centre inside.
    const slot = boardEdgeClearanceMm(box, outline, [
      [{ x: 44, y: 30 }, { x: 46, y: 30 }, { x: 46, y: 70 }, { x: 44, y: 70 }],
    ]);
    expect(slot.overhangs).toBe(true);
    expect(slot.clearanceMm).toBeLessThan(0);
    expect(slot.clearanceMm).toBeCloseTo(-1, 6); // ~half slot width

    // Small cutout wholly inside the footprint.
    const enclosed = boardEdgeClearanceMm(box, outline, [
      [{ x: 48, y: 48 }, { x: 52, y: 48 }, { x: 52, y: 52 }, { x: 48, y: 52 }],
    ]);
    expect(enclosed.overhangs).toBe(true);
    expect(enclosed.clearanceMm).toBeLessThan(0);

    // Clear and separated: nearest cutout edge 5 mm from footprint side.
    const clear = boardEdgeClearanceMm(box, outline, [
      [{ x: 65, y: 45 }, { x: 75, y: 45 }, { x: 75, y: 55 }, { x: 65, y: 55 }],
    ]);
    expect(clear.overhangs).toBe(false);
    expect(clear.clearanceMm).toBeCloseTo(5, 6);

    // Exactly touching a cutout edge: clearance 0, not an overhang.
    const touching = boardEdgeClearanceMm(box, outline, [
      [{ x: 60, y: 45 }, { x: 70, y: 45 }, { x: 70, y: 55 }, { x: 60, y: 55 }],
    ]);
    expect(touching.overhangs).toBe(false);
    expect(touching.clearanceMm).toBe(0);

    // Concave outline notch intruding into the footprint (corners inside).
    const lOutline = [[
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 55, y: 100 },
      { x: 55, y: 55 }, { x: 45, y: 55 }, { x: 45, y: 100 }, { x: 0, y: 100 },
    ]];
    const notch = boardEdgeClearanceMm(box, lOutline);
    expect(notch.overhangs).toBe(true);
    expect(notch.clearanceMm).toBeLessThan(0);
  });

  it('shared component index is built once for many fit evaluations', () => {
    const components = Array.from({ length: 64 }, (_, i) => comp(`U${i}`, 10 + i, 50));
    const spy = vi.spyOn(SpatialIndex, 'bulkLoad');
    try {
      const index = buildFitComponentIndex(components);
      for (let i = 0; i < 64; i++) {
        evaluateAccessoryFit({
          accessory: makeAcc({ id: `acc-${i}` }), lookup, localBounds: local,
          components, componentIndex: index, outlines: outline,
        });
      }
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('snap targets from pins/pads/edges and exact snap incl. component anchor inversion', () => {
    const ipc = {
      profileOutline: outline[0], profileOutlines: outline, profileCutouts: [],
      components: [{ refDes: 'J1', part: 'CONN', packageRef: 'PKG', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: 6, x: 50, y: 50, rotationDeg: 90 }],
      packages: [{ name: 'PKG', heightMm: 6, outlineBoundsMm: null, assemblyBoundsMm: null, pins: [{ number: '1', x: 5, y: 0 }] }],
      pads: [{ layerName: 'TOP', net: 'GND', x: 10, y: 10, widthMm: 1, heightMm: 1, diameterMm: 1, componentRef: 'J1', pin: '2', rotationDeg: 0 }],
    } as unknown as IpcBoardGeometry;
    const targets = buildSnapTargets(ipc, { nearXMm: 50, nearYMm: 55, radiusMm: 80 });
    const pin = targets.find((t) => t.kind === 'pin');
    // J1 at (50,50) rot90: pin local (5,0) -> board (50,55)
    expect(pin?.xMm).toBeCloseTo(50, 6);
    expect(pin?.yMm).toBeCloseTo(55, 6);
    expect(targets.some((t) => t.kind === 'pad')).toBe(true);
    expect(targets.some((t) => t.kind === 'board-edge')).toBe(true);
    const pinsOnly = buildSnapTargets(ipc, { nearXMm: 50, nearYMm: 55, radiusMm: 80, kinds: ['pin'] });
    expect(pinsOnly.length).toBeGreaterThan(0);
    expect(pinsOnly.every((t) => t.kind === 'pin')).toBe(true);
    const searched = buildSnapTargets(ipc, { nearXMm: 50, nearYMm: 55, radiusMm: 80, query: 'j1.2' });
    expect(searched.map((t) => t.label)).toContain('J1.2');
    expect(buildSnapTargets(ipc, { query: 'no-such-ref' })).toEqual([]);

    const boardSnap = snapAccessoryToTarget(makeAcc(), pin!, lookup, { alignRotation: true });
    expect(boardSnap.anchor.kind).toBe('board');
    if (boardSnap.anchor.kind === 'board') {
      expect(boardSnap.anchor.xMm).toBeCloseTo(50, 6);
      expect(boardSnap.anchor.yMm).toBeCloseTo(55, 6);
      expect(boardSnap.anchor.rotationDeg[1]).toBe(90);
    }
    const compAcc = makeAcc({ anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 1, rotationDeg: [0, 0, 0] } });
    const compSnap = snapAccessoryToTarget(compAcc, pin!, lookup, { alignRotation: true });
    expect(compSnap.anchor.kind).toBe('component');
    if (compSnap.anchor.kind === 'component') {
      expect(compSnap.anchor.dxMm).toBeCloseTo(5, 6);
      expect(compSnap.anchor.dyMm).toBeCloseTo(0, 6);
      expect(compSnap.anchor.dzMm).toBe(1);
      expect(compSnap.anchor.rotationDeg[1]).toBe(0); // relative to J1 yaw
    }
    const locked = snapAccessoryToTarget(makeAcc({ locked: true }), pin!, lookup);
    expect(locked.anchor).toEqual(makeAcc().anchor);
  });

  it('nudge steps, reset, array with RefDes allocation, measure', () => {
    const nudged = nudgeAccessory(makeAcc(), 0, 0.05);
    expect(nudged.anchor.kind === 'board' && nudged.anchor.xMm).toBeCloseTo(50.05, 6);
    expect(nudgeAccessory(makeAcc({ locked: true }), 0, 1).anchor).toEqual(makeAcc().anchor);
    const reset = resetAccessoryTransform(makeAcc({ scale: 2 }));
    expect(reset.scale).toBe(1);
    const copies = arrayAccessory(makeAcc(), {
      rows: 2, cols: 3, pitchXMm: 10, pitchYMm: 20, existingRefDes: new Set(['SP1', 'SP2']),
    });
    expect(copies).toHaveLength(5);
    expect(copies.map((c) => c.bom?.refDes)).toEqual(['SP3', 'SP4', 'SP5', 'SP6', 'SP7']);
    const last = copies[copies.length - 1];
    expect(last.anchor.kind === 'board' && last.anchor.xMm).toBe(70);
    expect(last.anchor.kind === 'board' && last.anchor.yMm).toBe(70);

    const m = measureAccessoryToBox(makeAcc(), lookup, local, 'U1', comp('U1', 58, 50).box);
    expect(m.clearance3dMm).toBeCloseTo(4, 6);
    expect(m.xyDistanceMm).toBeCloseTo(8, 6);
    expect(m.estimated).toBe(false);
  });

  it('BOM export carries accessory qty/part/category; hidden stays in BOM', () => {
    const row = accessoryToBomRow(makeAcc({ visible: false }));
    expect(row).not.toBeNull();
    const csv = serializeBomCsv([row!], []);
    expect(csv).toContain('Quantity');
    expect(csv).toContain('SP1');
    expect(csv).toContain('SP-1');
    expect(csv).toContain('Mechanical (non-PCB)');
    expect(csv.split('\n')[1]).toContain(',3,');
    const xls = buildExcelSpreadsheetXml([row!], []);
    expect(xls).toContain('Quantity');
    expect(xls).toContain('SP-1');
  });
});
