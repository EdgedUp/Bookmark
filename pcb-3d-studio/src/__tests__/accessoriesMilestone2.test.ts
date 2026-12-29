import { describe, expect, it } from 'vitest';
import type { BomRow } from '../core/pluginTypes';
import type { GeometryBox } from '../core/geometryIndex';
import { shouldCompositeAccessoryCanvas } from '../plugins/presentation/capture';
import { countBomRowsBreakdown, formatBomExportSummary } from '../plugins/bom/bomExport';
import {
  accessoryWorldBoxMm,
  cameraPoseForAccessory,
  evaluateAccessoryToAccessoryFit,
  evaluateHeightEnvelope,
  seatAccessoryOnSurface,
  type AccessoryLocalBoundsMm,
} from '../plugins/models/accessoryFit';
import {
  applyGroupLock,
  applyGroupVisibility,
  createLinkedMirrorPair,
  deleteAccessoryGroup,
  flipAccessoryZ,
  moveAccessoryGroup,
  normalizeAccessoryMaterial,
  normalizeUserAccessory,
  syncLinkedMirror,
  ungroupAccessory,
  type AnchorLookup,
  type UserAccessory,
} from '../plugins/models/userAccessories';
import {
  buildBoardSnapshotZip,
  gateBundleExport,
  parseBoardSnapshotZip,
  verifyDeferredModelHashesAsync,
  WORKSPACE_SCHEMA_VERSION,
} from '../plugins/models/boardSnapshotBundle';
import { sha256HexSync } from '../plugins/models/sha256Hex';

const SHA = 'd'.repeat(64);
const DATE = '2026-12-29T18:00:00.000Z';

function makeBox(cxM: number, minYM: number, maxYM: number, czM: number): GeometryBox {
  return {
    min: [cxM - 0.005, minYM, czM - 0.005],
    max: [cxM + 0.005, maxYM, czM + 0.005],
    center: [cxM, (minYM + maxYM) / 2, czM],
  };
}

function makeAcc(overrides: Partial<UserAccessory> = {}): UserAccessory {
  return {
    id: 'a1',
    boardSha256: SHA,
    label: 'Spacer L',
    modelId: 'm1',
    side: 'TOP',
    anchor: { kind: 'board', xMm: 10, yMm: 10, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
    scale: 1,
    visible: true,
    includeInBom: false,
    bom: { refDes: 'SP1', partNumber: 'SP-M2', populate: 'YES', qty: 1 },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

const BASE_LOOKUP: AnchorLookup = {
  boardThicknessMm: 1.6,
  findComponent: (ref) => (ref === 'J1' ? { id: 'c/J1', refDes: 'J1', side: 'TOP', rotationDeg: 0 } : null),
  getComponentBox: (id) => (id === 'c/J1' ? makeBox(0.02, 0.0008, 0.0058, -0.02) : null),
};

describe('Accessories Milestone 2', () => {
  it('capture compositing guard excludes hidden, zero-size, opacity-0, and accessoriesHidden canvases', () => {
    expect(shouldCompositeAccessoryCanvas(null)).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 0, height: 100 })).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 100, height: 100, style: { display: 'none' } })).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 100, height: 100, style: { visibility: 'hidden' } })).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 100, height: 100, style: { opacity: '0' } })).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 100, height: 100, dataset: { accessoriesHidden: '1' } })).toBe(false);
    expect(shouldCompositeAccessoryCanvas({ width: 800, height: 600, dataset: { accessoriesHidden: '0' } })).toBe(true);
  });

  it('seats accessories flush on TOP board face, BOTTOM board face, and component top, and respects lock', () => {
    // Model whose origin is 2mm ABOVE its bottom (min.y = -2, max.y = +3)
    const local: AccessoryLocalBoundsMm = { min: [-2, -2, -2], max: [2, 3, 2] };
    const topRes = seatAccessoryOnSurface(makeAcc({ side: 'TOP' }), BASE_LOOKUP, local);
    expect(topRes.estimated).toBe(false);
    expect(topRes.deltaMm).toBeCloseTo(2, 5);
    const seatedTop = accessoryWorldBoxMm(topRes.accessory, BASE_LOOKUP, local).box;
    expect(seatedTop.min[2]).toBeCloseTo(0.8, 4); // TOP board face = +1.6/2

    const botRes = seatAccessoryOnSurface(makeAcc({ side: 'BOTTOM' }), BASE_LOOKUP, local);
    const seatedBot = accessoryWorldBoxMm(botRes.accessory, BASE_LOOKUP, local).box;
    expect(seatedBot.max[2]).toBeCloseTo(-0.8, 4); // BOTTOM board face = -1.6/2

    const compAcc = makeAcc({
      anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 1, rotationDeg: [0, 0, 0] },
    });
    const compRes = seatAccessoryOnSurface(compAcc, BASE_LOOKUP, local);
    const seatedComp = accessoryWorldBoxMm(compRes.accessory, BASE_LOOKUP, local).box;
    expect(seatedComp.min[2]).toBeCloseTo(5.8, 4); // J1 maxY = 0.0058m

    const lockedRes = seatAccessoryOnSurface(makeAcc({ locked: true }), BASE_LOOKUP, null);
    expect(lockedRes.skippedLocked).toBe(true);
    expect(lockedRes.estimated).toBe(true);
    expect(lockedRes.deltaMm).toBe(0);

    const flipped = flipAccessoryZ(makeAcc());
    expect(Math.abs(flipped.anchor.rotationDeg[0])).toBeCloseTo(180, 6);
  });

  it('detects accessory-to-accessory collisions, excludes hidden, and flags locked pairs', () => {
    const local: AccessoryLocalBoundsMm = { min: [-2, 0, -2], max: [2, 4, 2] };
    const bounds = new Map<string, AccessoryLocalBoundsMm>([['m1', local]]);
    const a = makeAcc({ id: 'a', label: 'A', anchor: { kind: 'board', xMm: 10, yMm: 10, zOffsetMm: 0, rotationDeg: [0, 0, 0] } });
    const b = makeAcc({ id: 'b', label: 'B', locked: true, anchor: { kind: 'board', xMm: 12, yMm: 10, zOffsetMm: 0, rotationDeg: [0, 0, 0] } });
    const hidden = makeAcc({ id: 'h', label: 'H', visible: false, anchor: { kind: 'board', xMm: 10, yMm: 10, zOffsetMm: 0, rotationDeg: [0, 0, 0] } });
    const far = makeAcc({ id: 'f', label: 'F', anchor: { kind: 'board', xMm: 60, yMm: 60, zOffsetMm: 0, rotationDeg: [0, 0, 0] } });

    const rep = evaluateAccessoryToAccessoryFit({ accessories: [a, b, hidden, far], lookup: BASE_LOOKUP, modelBoundsMm: bounds });
    expect(rep.skippedHiddenCount).toBe(1);
    expect(rep.collisionCount).toBe(1);
    expect(rep.collidingIds.has('a')).toBe(true);
    expect(rep.collidingIds.has('b')).toBe(true);
    expect(rep.pairs[0].lockedPair).toBe(true);
    expect(rep.pairs[0].overlapDepthMm).toBeCloseTo(2, 4);
  });

  it('evaluates max-Z height envelope and reports protruding items', () => {
    const local: AccessoryLocalBoundsMm = { min: [-1, 0, -1], max: [1, 12, 1] };
    const bounds = new Map<string, AccessoryLocalBoundsMm>([['m1', local]]);
    const tall = makeAcc({ id: 't1', label: 'Tall Shield', side: 'TOP' });
    const bot = makeAcc({ id: 'b1', label: 'Bot Foot', side: 'BOTTOM' });

    const env = evaluateHeightEnvelope({ accessories: [tall, bot], lookup: BASE_LOOKUP, modelBoundsMm: bounds, maxHeightMm: 10 });
    expect(env.topMaxMm).toBeCloseTo(12, 4);
    expect(env.bottomMaxMm).toBeCloseTo(12, 4);
    expect(env.totalStackMm).toBeCloseTo(12 + 1.6 + 12, 4);
    expect(env.exceedingItems).toHaveLength(2);
    expect(env.exceedingItems[0].protrusionMm).toBeCloseTo(2, 4);
  });

  it('manages groups and linked mirror pairs cleanly', () => {
    const src = makeAcc({ id: 's1', label: 'J1 Spacer', anchor: { kind: 'board', xMm: 8, yMm: 5, zOffsetMm: 0, rotationDeg: [0, 0, 0] } });
    const pair = createLinkedMirrorPair(src, new Set(['SP1']));
    expect(pair.mirror.anchor.kind).toBe('board');
    if (pair.mirror.anchor.kind === 'board') expect(pair.mirror.anchor.xMm).toBeCloseTo(-8, 6);
    expect(pair.updatedSource.linkedMirrorOf).toBe(pair.mirror.id);
    expect(pair.mirror.linkedMirrorOf).toBe(pair.updatedSource.id);

    let list = [pair.updatedSource, pair.mirror];
    list = syncLinkedMirror(list, pair.updatedSource.id, {
      modelId: 'm2',
      material: { preset: 'brass' },
      anchor: { kind: 'board', xMm: 9, yMm: 5, zOffsetMm: 2.5, rotationDeg: [0, 0, 0] },
    });
    expect(list[1].modelId).toBe('m2');
    expect(list[1].material?.preset).toBe('brass');
    if (list[1].anchor.kind === 'board') expect(list[1].anchor.zOffsetMm).toBeCloseTo(2.5, 6);

    list = applyGroupVisibility(list, pair.groupId, false);
    expect(list.every((a) => !a.visible)).toBe(true);
    list = applyGroupLock(list, pair.groupId, true);
    expect(list.every((a) => a.locked)).toBe(true);
    // Locked partner must ignore synced edit
    list = syncLinkedMirror(list, pair.updatedSource.id, { modelId: 'm3' });
    expect(list[0].modelId).toBe('m3');
    expect(list[1].modelId).toBe('m2');

    list = applyGroupLock(list, pair.groupId, false);
    list = moveAccessoryGroup(list, pair.groupId, 0, 1);
    if (list[0].anchor.kind === 'board' && list[1].anchor.kind === 'board') {
      expect(list[0].anchor.xMm).toBeCloseTo(10, 6);
      expect(list[1].anchor.xMm).toBeCloseTo(-7, 6);
    }

    const ungrouped = ungroupAccessory(list, list[0].id);
    expect(ungrouped[0].groupId).toBeUndefined();
    expect(ungrouped[1].linkedMirrorOf).toBeUndefined();
    expect(deleteAccessoryGroup(list, pair.groupId)).toEqual([]);
  });

  it('normalizes and persists material presets + optional workspace state in v3 snapshot bundles', () => {
    expect(normalizeAccessoryMaterial({ preset: 'brass' })).toEqual({ preset: 'brass' });
    expect(normalizeAccessoryMaterial({ preset: 'custom', customColorHex: '#FF00AA' })).toEqual({ preset: 'custom', customColorHex: '#ff00aa' });
    expect(normalizeAccessoryMaterial({ preset: 'custom', customColorHex: 'bad' })?.customColorHex).toBe('#64748b');

    const acc = normalizeUserAccessory({
      ...makeAcc(),
      material: { preset: 'black-anodized' },
      groupId: 'grp-1',
      groupName: 'J1 Pair',
    }, SHA)!;

    const zip = buildBoardSnapshotZip({
      board: {
        schemaVersion: 1, boardSha256: SHA, boardName: 'WsBoard',
        boardThicknessMm: 1.6, exportedBy: null, functionMode: null,
        ipcGeometry: null, ipcStackup: null, bomRows: [], pins: [], nets: [],
      },
      sourceFileName: 'ws.xml',
      glbBytes: null,
      accessories: [acc],
      models: [],
      enclosureMaxZMm: 15,
      workspace: {
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        externalBom: { fileName: 'ext.csv', columns: ['Vendor'], extrasByRowId: { 'c/U1': { Vendor: 'ACME' } } },
        annotations: [],
        enclosureMaxZMm: 15,
      },
      exportedAtIso: DATE,
    });

    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.manifest.schemaVersion).toBe(3);
    expect(parsed.manifest.workspaceSections).toContain('externalBom');
    expect(parsed.manifest.compatibility?.accessories[0].material).toEqual({ preset: 'black-anodized' });
    expect(parsed.workspace?.externalBom?.columns).toEqual(['Vendor']);
    expect(parsed.manifest.enclosureMaxZMm).toBe(15);

    const blocked = gateBundleExport('board-snapshot', zip, 'WsBoard', null, {
      policy: { redacted: true, classification: 'CUI', forbiddenTokens: ['WsBoard'] },
      workspaceSections: ['externalBom', 'reworkMods'],
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toContain('externalBom');
      expect(blocked.reason).toContain('withheld');
    }
  });

  it('verifies deferred hashes asynchronously via SHA-256 and formats BOM breakdown summary', async () => {
    const good = new TextEncoder().encode('STEP-LARGE-GOOD');
    const bad = new TextEncoder().encode('STEP-LARGE-BAD!');
    const goodHash = sha256HexSync(good);
    const meta = { id: goodHash, name: 'big.stp', aliases: [], format: 'step' as const, sizeBytes: good.length, stem: 'big', createdAt: 1, updatedAt: 1 };
    const checks = [{ modelId: goodHash, expectedHash: goodHash, label: 'big.stp' }];

    const okRes = await verifyDeferredModelHashesAsync(checks, new Map([[goodHash, { meta, bytes: good }]]));
    expect(okRes).toEqual([]);
    const badRes = await verifyDeferredModelHashesAsync(checks, new Map([[goodHash, { meta, bytes: bad }]]));
    expect(badRes.some((w) => /content hash mismatch/i.test(w))).toBe(true);

    const rows: BomRow[] = [
      { id: 'c/U1', refDes: 'U1', partNumber: 'MCU', packageName: 'QFN', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 16, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'c/R1', refDes: 'R1', partNumber: '10k', packageName: '0402', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 2, nets: [], attributes: {}, extras: {}, matchedExternal: false },
      { id: 'acc/a1', refDes: 'SP1', partNumber: 'SP-1', packageName: 'Spacer', side: 'TOP', mount: 'OTHER', populate: 'YES', pinCount: 0, nets: [], attributes: {}, extras: { _source: 'user-accessory' }, matchedExternal: false },
    ];
    expect(countBomRowsBreakdown(rows)).toEqual({ total: 3, pcb: 2, accessory: 1 });
    expect(formatBomExportSummary(rows)).toBe('2 PCB + 1 accessory');

    const pose = cameraPoseForAccessory(makeAcc(), BASE_LOOKUP, null);
    expect(pose.target).toHaveLength(3);
    expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
  });
});
