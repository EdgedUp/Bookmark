import { describe, expect, it } from 'vitest';
import type { BomRow } from '../core/pluginTypes';
import type { GeometryBox } from '../core/geometryIndex';
import { inferComponentKind } from '../plugins/connectivity/componentKind';
import {
  accessoryToBomRow,
  duplicateAccessory,
  isUserAccessoryBomId,
  mergeBomWithAccessories,
  nextAvailableRefDes,
  normalizeUserAccessory,
  resolveAccessoryTransform,
  rotateOffsetMm,
  userAccessoryIdFromBomId,
  validateUserAccessory,
  type AnchorLookup,
  type UserAccessory,
} from '../plugins/models/userAccessories';

function makeBox(cxM: number, minYM: number, maxYM: number, czM: number): GeometryBox {
  return {
    min: [cxM - 0.005, minYM, czM - 0.005],
    max: [cxM + 0.005, maxYM, czM + 0.005],
    center: [cxM, (minYM + maxYM) / 2, czM],
    size: [0.01, maxYM - minYM, 0.01],
  };
}

function makeBomRow(id: string, refDes: string, partNumber = 'PN-1'): BomRow {
  return {
    id,
    refDes,
    partNumber,
    packageName: 'PKG',
    side: 'TOP',
    mount: 'SMT',
    populate: 'YES',
    pinCount: 4,
    nets: ['GND'],
    attributes: {},
    extras: {},
    matchedExternal: false,
  };
}

function makeAccessory(overrides: Partial<UserAccessory> = {}): UserAccessory {
  return {
    id: 'acc-1',
    boardSha256: 'a'.repeat(64),
    label: 'Connector Spacer',
    modelId: 'model-sha-1',
    side: 'TOP',
    anchor: { kind: 'board', xMm: 10, yMm: 20, zOffsetMm: 0.5, rotationDeg: [0, 0, 0] },
    scale: 1,
    visible: true,
    includeInBom: false,
    bom: { refDes: 'SP1', partNumber: 'SPACER-10MM', populate: 'YES', qty: 1 },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('userAccessories', () => {
  it('rotates 2D offsets cleanly at 0/90/180/270 and mirrors X on BOTTOM', () => {
    const r0 = rotateOffsetMm(4, 2, 0, false);
    expect(r0.x).toBeCloseTo(4, 6);
    expect(r0.y).toBeCloseTo(2, 6);

    const r90 = rotateOffsetMm(4, 0, 90, false);
    expect(r90.x).toBeCloseTo(0, 6);
    expect(r90.y).toBeCloseTo(4, 6);

    const r180 = rotateOffsetMm(4, 2, 180, false);
    expect(r180.x).toBeCloseTo(-4, 6);
    expect(r180.y).toBeCloseTo(-2, 6);

    const r270 = rotateOffsetMm(0, 5, 270, false);
    expect(r270.x).toBeCloseTo(5, 6);
    expect(r270.y).toBeCloseTo(0, 6);

    const mirrored = rotateOffsetMm(4, 2, 0, true);
    expect(mirrored.x).toBeCloseTo(-4, 6);
    expect(mirrored.y).toBeCloseTo(2, 6);
  });

  it('resolves board-absolute and component-anchored transforms in world metres', () => {
    const boardAcc = makeAccessory({
      side: 'TOP',
      anchor: { kind: 'board', xMm: 10, yMm: 20, zOffsetMm: 0.2, rotationDeg: [0, 90, 0] },
    });
    const lookup: AnchorLookup = {
      boardThicknessMm: 1.6,
      findComponent: (ref) => (ref === 'J1' ? { id: 'c/J1', refDes: 'J1', side: 'TOP', rotationDeg: 90 } : null),
      getComponentBox: (id) => (id === 'c/J1' ? makeBox(0.05, 0.0008, 0.0068, -0.025) : null),
    };
    const boardTf = resolveAccessoryTransform(boardAcc, lookup);
    expect(boardTf.warning).toBeNull();
    expect(boardTf.positionM[0]).toBeCloseTo(0.01, 6);
    expect(boardTf.positionM[1]).toBeCloseTo(0.001, 6);
    expect(boardTf.positionM[2]).toBeCloseTo(-0.02, 6);

    const compAcc = makeAccessory({
      anchor: { kind: 'component', refDes: 'J1', dxMm: 5, dyMm: 0, dzMm: 1, rotationDeg: [0, 0, 0] },
    });
    const compTf = resolveAccessoryTransform(compAcc, lookup);
    expect(compTf.warning).toBeNull();
    // J1 at (50mm, 25mm) rotated +90 deg CCW -> dx=5 becomes dy=+5 -> y=30mm -> worldZ=-0.030m
    expect(compTf.positionM[0]).toBeCloseTo(0.05, 6);
    expect(compTf.positionM[1]).toBeCloseTo(0.0078, 6);
    expect(compTf.positionM[2]).toBeCloseTo(-0.03, 6);
  });

  it('warns on missing or virtually removed anchor without throwing', () => {
    const lookup: AnchorLookup = {
      boardThicknessMm: 1.6,
      findComponent: (ref) => (ref === 'J1' ? { id: 'c/J1', refDes: 'J1' } : null),
      getComponentBox: () => makeBox(0, 0, 0.002, 0),
      removedComponentIds: new Set(['c/J1']),
    };
    const missingTf = resolveAccessoryTransform(
      makeAccessory({ anchor: { kind: 'component', refDes: 'J99', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] } }),
      lookup,
    );
    expect(missingTf.warning).toContain('J99');

    const removedTf = resolveAccessoryTransform(
      makeAccessory({ anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] } }),
      lookup,
    );
    expect(removedTf.warning).toContain('virtually removed');
  });

  it('enforces RefDes collision only when includeInBom is true', () => {
    const boardRows = [makeBomRow('c/J1', 'J1')];
    const visualOnly = makeAccessory({
      includeInBom: false,
      bom: { refDes: 'J1', partNumber: 'SP-1', populate: 'YES', qty: 1 },
    });
    expect(validateUserAccessory(visualOnly, boardRows, []).ok).toBe(true);

    const includedCollision = makeAccessory({
      includeInBom: true,
      bom: { refDes: 'J1', partNumber: 'SP-1', populate: 'YES', qty: 1 },
    });
    const res = validateUserAccessory(includedCollision, boardRows, []);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('collides'))).toBe(true);

    const otherAcc = makeAccessory({
      id: 'acc-2',
      includeInBom: true,
      bom: { refDes: 'SP2', partNumber: 'SP-2', populate: 'YES', qty: 1 },
    });
    const dupRef = makeAccessory({
      id: 'acc-3',
      includeInBom: true,
      bom: { refDes: 'SP2', partNumber: 'SP-3', populate: 'YES', qty: 1 },
    });
    expect(validateUserAccessory(dupRef, boardRows, [otherAcc]).ok).toBe(false);
  });

  it('duplicates with X mirroring and allocates next available RefDes', () => {
    const src = makeAccessory({
      anchor: { kind: 'component', refDes: 'J1', dxMm: 6.5, dyMm: 1, dzMm: 0, rotationDeg: [0, 0, 0] },
      bom: { refDes: 'SP1', partNumber: 'SP-1', populate: 'YES', qty: 1 },
    });
    const mirrored = duplicateAccessory(src, { mirrorX: true, existingRefDes: new Set(['SP1', 'SP2']) });
    expect(mirrored.id).not.toBe(src.id);
    expect(mirrored.anchor.kind).toBe('component');
    if (mirrored.anchor.kind === 'component') expect(mirrored.anchor.dxMm).toBeCloseTo(-6.5, 6);
    expect(mirrored.bom?.refDes).toBe('SP3');
    expect(nextAvailableRefDes('SP1', new Set(['SP1', 'SP2', 'sp3']))).toBe('SP4');
  });

  it('merges opt-in visible accessories into derived BOM without mutating raw rows', () => {
    const raw = [makeBomRow('c/U1', 'U1', 'MCU')];
    const hiddenAcc = makeAccessory({ id: 'a1', includeInBom: true, visible: false });
    const visualAcc = makeAccessory({ id: 'a2', includeInBom: false, visible: true });
    const bomAcc = makeAccessory({
      id: 'a3',
      includeInBom: true,
      visible: true,
      bom: { refDes: 'SP1', partNumber: 'SPACER-M2', populate: 'YES', qty: 2, manufacturer: 'Keystone' },
    });

    // Hide is view-only: BOM-included accessory stays in BOM while hidden.
    expect(accessoryToBomRow(hiddenAcc)).not.toBeNull();
    expect(accessoryToBomRow(visualAcc)).toBeNull();

    const merged = mergeBomWithAccessories(raw, [visualAcc, bomAcc]);
    expect(raw).toHaveLength(1);
    expect(merged).toHaveLength(2);
    const added = merged[1];
    expect(isUserAccessoryBomId(added.id)).toBe(true);
    expect(userAccessoryIdFromBomId(added.id)).toBe('a3');
    expect(added.pinCount).toBe(0);
    expect(added.nets).toEqual([]);
    expect(added.extras._source).toBe('user-accessory');
    expect(added.attributes.Manufacturer).toBe('Keystone');
    expect(added.attributes.Quantity).toBe('2');
  });

  it('normalizes malformed records safely and classifies SP/HW as mechanical', () => {
    expect(normalizeUserAccessory({ modelId: '' }, 'b'.repeat(64))).toBeNull();
    const norm = normalizeUserAccessory({ modelId: 'm1', scale: -5, side: 'BOTTOM' }, 'b'.repeat(64));
    expect(norm?.scale).toBe(1);
    expect(norm?.side).toBe('BOTTOM');
    expect(inferComponentKind('SP1', 'spacer', 'M2')).toBe('mechanical');
    expect(inferComponentKind('HW2', 'washer', 'SS')).toBe('mechanical');
  });
});
