import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  accessoryCaptureSize,
  resolveIncludeAccessories,
} from '../plugins/presentation/capture';
import {
  buildBoardSnapshotZip,
  normalizeSnapshotWorkspacePayload,
  parseBoardSnapshotZip,
  workspaceOptInSections,
  zipReadStore,
  WORKSPACE_SCHEMA_VERSION,
  type SnapshotWorkspacePayload,
} from '../plugins/models/boardSnapshotBundle';
import {
  createPendingAccessoryAnchor,
  moveAccessoryGroup,
  pendingAnchorForBoard,
  rayIntersectsAabb,
  type UserAccessory,
} from '../plugins/models/userAccessories';
import { buildAccessoriesFromModels } from '../plugins/models/UserAccessoriesSection';
import type { VaultModelMeta } from '../plugins/models/modelVaultTypes';

const SHA = 'e'.repeat(64);
const DATE = '2026-12-29T20:00:00.000Z';

function src(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), 'utf8');
}

function makeAcc(overrides: Partial<UserAccessory> = {}): UserAccessory {
  return {
    id: 'a1',
    boardSha256: SHA,
    label: 'Spacer',
    modelId: 'm1',
    side: 'TOP',
    anchor: { kind: 'board', xMm: 10, yMm: 10, zOffsetMm: 0, rotationDeg: [0, 0, 0] },
    scale: 1,
    visible: true,
    includeInBom: false,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function snapshotZip(workspace: unknown, enclosureMaxZMm?: number | null): Uint8Array {
  return buildBoardSnapshotZip({
    board: {
      schemaVersion: 1, boardSha256: SHA, boardName: 'FixBoard',
      boardThicknessMm: 1.6, exportedBy: null, functionMode: null,
      ipcGeometry: null, ipcStackup: null, bomRows: [], pins: [], nets: [],
    },
    sourceFileName: 'fix.xml',
    glbBytes: null,
    accessories: [],
    models: [],
    workspace: workspace as SnapshotWorkspacePayload,
    enclosureMaxZMm,
    exportedAtIso: DATE,
  });
}

describe('workspace payload validation (malformed sections fail safe)', () => {
  it('drops non-array sections with warnings and keeps valid siblings', () => {
    const { workspace, warnings } = normalizeSnapshotWorkspacePayload({
      schemaVersion: WORKSPACE_SCHEMA_VERSION,
      annotations: 'not-an-array',
      reworkMods: { nope: true },
      externalBom: { fileName: 'ext.csv', columns: 'Vendor', extrasByRowId: {} },
      savedMeasurements: 42,
      enclosureMaxZMm: 12,
      evilUnknownKey: { nested: [1, 2, 3] },
    });
    expect(workspace).not.toBeNull();
    expect(workspace?.annotations).toBeUndefined();
    expect(workspace?.reworkMods).toBeUndefined();
    expect(workspace?.externalBom).toBeUndefined();
    expect(workspace?.savedMeasurements).toBeUndefined();
    expect(workspace?.enclosureMaxZMm).toBe(12);
    expect(workspace).not.toHaveProperty('evilUnknownKey');
    expect(warnings.join(' ')).toMatch(/annotations.*dropped/);
    expect(warnings.join(' ')).toMatch(/reworkMods.*dropped/);
    expect(warnings.join(' ')).toMatch(/externalBom.*dropped/);
    expect(warnings.join(' ')).toMatch(/savedMeasurements.*dropped/);
  });

  it('normalizes entries inside sections instead of persisting garbage', () => {
    const { workspace, warnings } = normalizeSnapshotWorkspacePayload({
      schemaVersion: 1,
      externalBom: {
        fileName: 7,
        columns: ['Vendor', 9, ''],
        extrasByRowId: {
          'c/U1': { Vendor: 'ACME', Bad: 3 },
          'c/R1': 'garbage-row',
        },
      },
      annotations: [
        { id: 'n1', targetId: 'c/U1', title: 'Check', note: '', category: 'Bogus', severity: 'nope', status: 'weird', anchor: 'sideways', createdAt: '2026-01-01' },
        { title: 'missing id/target' },
        'junk',
      ],
      reworkMods: [
        { id: 'm1', label: 'Wire', kind: 'white-wire', side: 'TOP', fromPt: { xMm: 1, yMm: 2 }, toPt: { xMm: 3, yMm: 4 } },
        { id: 'm2', label: 'Bad', kind: 'explode', side: 'TOP', fromPt: { xMm: 1, yMm: 2 }, toPt: { xMm: 3, yMm: 4 } },
      ],
      savedMeasurements: [
        {
          id: 's1', label: 'U1-R1', fromId: 'c/U1', toId: 'c/R1',
          fromCenterMm: [0, 0, 0], toCenterMm: [3, 4, 0],
          dxMm: 3, dyMm: 4, dzMm: 0, euclideanMm: 5, xyDistanceMm: 5,
          clearance3dMm: 1, clearanceXyMm: 1, clearanceZMm: 0, extra: 'strip-me',
        },
        { id: 's2', fromCenterMm: [0, 0], toCenterMm: 'x' },
      ],
      enclosureMaxZMm: -5,
    });
    expect(workspace?.externalBom).toEqual({
      fileName: null,
      columns: ['Vendor'],
      extrasByRowId: { 'c/U1': { Vendor: 'ACME' } },
    });
    expect(workspace?.annotations).toHaveLength(1);
    expect(workspace?.annotations?.[0]).toMatchObject({
      id: 'n1', category: 'General', severity: 'info', status: 'open', anchor: 'top',
    });
    expect(workspace?.reworkMods?.map((m) => m.id)).toEqual(['m1']);
    expect(workspace?.savedMeasurements).toHaveLength(1);
    expect(workspace?.savedMeasurements?.[0]).not.toHaveProperty('extra');
    expect(workspace?.enclosureMaxZMm).toBeUndefined();
    expect(warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects a payload without a numeric schemaVersion and never throws on junk', () => {
    for (const junk of [null, 42, 'x', [], {}, { schemaVersion: '1' }, { schemaVersion: Number.NaN }]) {
      const { workspace, warnings } = normalizeSnapshotWorkspacePayload(junk);
      expect(workspace).toBeNull();
      expect(warnings).toHaveLength(1);
    }
  });

  it('malformed workspace.json inside a snapshot zip opens with warnings, not a throw', () => {
    const zip = snapshotZip({
      schemaVersion: 1,
      annotations: 'corrupt',
      reworkMods: [{ bogus: true }],
      externalBom: { columns: null },
      enclosureMaxZMm: 9,
    });
    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.workspace?.annotations).toBeUndefined();
    expect(parsed.workspace?.reworkMods).toEqual([]);
    expect(parsed.workspace?.externalBom).toBeUndefined();
    expect(parsed.workspace?.enclosureMaxZMm).toBe(9);
    expect(parsed.compatibilityWarnings.join(' ')).toMatch(/annotations.*dropped/);
    expect(parsed.compatibilityWarnings.join(' ')).toMatch(/reworkMods.*dropped/);
  });
});

describe('enclosure max-Z workspace.json omission', () => {
  it('max-Z alone writes no workspace.json; manifest carries it for restore', () => {
    const zip = snapshotZip(
      { schemaVersion: WORKSPACE_SCHEMA_VERSION, enclosureMaxZMm: 15 },
      15,
    );
    expect(zipReadStore(zip).has('workspace.json')).toBe(false);
    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.workspace).toBeNull();
    expect(parsed.manifest.enclosureMaxZMm).toBe(15);
    expect(parsed.manifest.workspaceSections).toBeUndefined();
  });

  it('max-Z rides along when an opt-in section forces workspace.json', () => {
    const zip = snapshotZip({
      schemaVersion: WORKSPACE_SCHEMA_VERSION,
      annotations: [],
      enclosureMaxZMm: 15,
    }, 15);
    expect(zipReadStore(zip).has('workspace.json')).toBe(true);
    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.workspace?.enclosureMaxZMm).toBe(15);
    expect(parsed.manifest.workspaceSections).toContain('annotations');
    expect(parsed.manifest.workspaceSections).toContain('enclosureMaxZMm');
  });

  it('workspaceOptInSections ignores enclosure-only payloads', () => {
    expect(workspaceOptInSections({ schemaVersion: 1, enclosureMaxZMm: 10 })).toEqual([]);
    expect(workspaceOptInSections(null)).toEqual([]);
    expect(workspaceOptInSections({ schemaVersion: 1, reworkMods: [] })).toEqual(['reworkMods']);
  });
});

describe('pending accessory anchor prefill', () => {
  const model = {
    id: 'm1', name: 'spacer.stp', aliases: [], format: 'step',
    sizeBytes: 10, stem: 'spacer', createdAt: 1, updatedAt: 1,
  } as VaultModelMeta;

  it('next uploaded/selected model lands anchored to the pending component + side', () => {
    const [acc] = buildAccessoriesFromModels([model], {
      boardSha256: SHA, anchorRefDes: 'J1', anchorSide: 'BOTTOM', takenRefDes: new Set(),
    });
    expect(acc.anchor).toMatchObject({ kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 0 });
    expect(acc.side).toBe('BOTTOM');
    const [boardAcc] = buildAccessoriesFromModels([model], {
      boardSha256: SHA, anchorRefDes: null, takenRefDes: new Set(),
    });
    expect(boardAcc.anchor.kind).toBe('board');
    expect(boardAcc.side).toBe('TOP');
  });

  it('pending anchor is board-scoped (cleared by board swap) and validates input', () => {
    const pending = createPendingAccessoryAnchor(' J1 ', 'TOP', SHA);
    expect(pending).toEqual({ refDes: 'J1', side: 'TOP', boardSha256: SHA });
    expect(pendingAnchorForBoard(pending, SHA)).toEqual(pending);
    expect(pendingAnchorForBoard(pending, 'f'.repeat(64))).toBeNull();
    expect(pendingAnchorForBoard(pending, null)).toBeNull();
    expect(createPendingAccessoryAnchor('  ', 'TOP', SHA)).toBeNull();
    expect(createPendingAccessoryAnchor('J1', 'TOP', '')).toBeNull();
  });

  it('App context menu sets the pending anchor and the section consumes/cancels it', () => {
    const app = src('../App.tsx');
    expect(app).toContain('setPendingAccessoryAnchor(comp.refDes, side)');
    expect(app).toContain('pendingAnchorRefDes={userAccessories.pendingAnchor?.refDes ?? null}');
    const section = src('../plugins/models/UserAccessoriesSection.tsx');
    expect(section).toContain('accessory-pending-anchor-cancel');
    expect(section).toContain('onConsumePendingAnchor?.()');
    const hook = src('../hooks/useUserAccessories.ts');
    expect(hook).toContain('setPendingAnchor(null)');
  });
});

describe('capture compositing: presentation, PNG-pair, scale', () => {
  it('accessories follow includeOverlays by default but can be forced on for decks', () => {
    expect(resolveIncludeAccessories({})).toBe(true);
    expect(resolveIncludeAccessories({ includeOverlays: false })).toBe(false);
    expect(resolveIncludeAccessories({ includeOverlays: false, includeAccessories: true })).toBe(true);
    expect(resolveIncludeAccessories({ includeOverlays: true, includeAccessories: false })).toBe(false);
  });

  it('presentation deck capture composites accessories while excluding scene overlays', () => {
    const panel = src('../plugins/presentation/PresentationPanel.tsx');
    expect(panel).toContain('includeOverlays: false,');
    expect(panel).toContain('includeAccessories: true,');
  });

  it('PNG-pair composites accessories into populated only, bare stays bare', () => {
    const actions = src('../hooks/useExportActions.ts');
    const pair = actions.slice(actions.indexOf("kind === 'png-pair'"));
    expect(pair).toContain('compositeDataUrlWithCanvas(populatedRawUrl, accCanvas');
    expect(pair).not.toContain('compositeDataUrlWithCanvas(bareUrl');
  });

  it('accessory capture size matches board scale-2 pixels and caps runaway sizes', () => {
    expect(accessoryCaptureSize(2400, 1600)).toEqual({ width: 2400, height: 1600 });
    const capped = accessoryCaptureSize(20000, 20000);
    expect(Math.max(capped.width, capped.height)).toBeLessThanOrEqual(8192);
    expect(capped.width * capped.height).toBeLessThanOrEqual(33_554_432 + 8192);
    expect(accessoryCaptureSize(0, -3)).toEqual({ width: 1, height: 1 });
  });

  it('SharedOverlayHost answers capture requests at target size; capture guards shared layers', () => {
    const host = src('../components/SharedOverlayHost.tsx');
    expect(host).toContain("ACCESSORIES_CAPTURE_EVENT = 'pcb3d:accessories-capture'");
    expect(host).toContain('renderer.setSize(tw, th, false)');
    expect(host).toContain("captureLayers(['accessories']");
    const capture = src('../plugins/presentation/capture.ts');
    expect(capture).toContain('snapshotAccessoriesCanvasAtSize(overlayCanvas, w, h)');
    expect(capture).toContain('isSharedWithOthers ? null : overlayCanvas!');
  });
});

describe('Alt/Shift drag hit-test', () => {
  const min: [number, number, number] = [-0.01, 0, -0.01];
  const max: [number, number, number] = [0.01, 0.01, 0.01];

  it('ray through the accessory box hits; ray elsewhere misses', () => {
    expect(rayIntersectsAabb([0, 0.1, 0], [0, -1, 0], min, max)).toBe(true);
    expect(rayIntersectsAabb([0.05, 0.1, 0], [0, -1, 0], min, max)).toBe(false);
    expect(rayIntersectsAabb([0, 0.1, 0], [0, 1, 0], min, max)).toBe(false); // behind
    expect(rayIntersectsAabb([0.1, 0.005, 0], [-1, 0, 0], min, max)).toBe(true);
    expect(rayIntersectsAabb([0, Number.NaN, 0], [0, -1, 0], min, max)).toBe(false);
  });

  it('overlay only starts modifier drag on a hit inside the canvas', () => {
    const overlay = src('../plugins/models/UserAccessoriesOverlay.tsx');
    expect(overlay).toContain('hitsSelected');
    expect(overlay).toContain('if (sel && !sel.locked && hitsSelected)');
    expect(overlay).toContain('rayIntersectsAabb(');
  });
});

describe('group nudge XYZ', () => {
  it('moves every group member on X, Y, and Z; locked and non-members untouched', () => {
    const list = [
      makeAcc({ id: 'g1', groupId: 'grp', anchor: { kind: 'board', xMm: 10, yMm: 10, zOffsetMm: 1, rotationDeg: [0, 0, 0] } }),
      makeAcc({ id: 'g2', groupId: 'grp', anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] } }),
      makeAcc({ id: 'g3', groupId: 'grp', locked: true, anchor: { kind: 'board', xMm: 5, yMm: 5, zOffsetMm: 0, rotationDeg: [0, 0, 0] } }),
      makeAcc({ id: 'solo', anchor: { kind: 'board', xMm: 0, yMm: 0, zOffsetMm: 0, rotationDeg: [0, 0, 0] } }),
    ];
    let next = moveAccessoryGroup(list, 'grp', 0, 0.5);
    next = moveAccessoryGroup(next, 'grp', 1, -2);
    next = moveAccessoryGroup(next, 'grp', 2, 1.25);
    expect(next[0].anchor).toMatchObject({ xMm: 10.5, yMm: 8, zOffsetMm: 2.25 });
    expect(next[1].anchor).toMatchObject({ dxMm: 0.5, dyMm: -2, dzMm: 1.25 });
    expect(next[2].anchor).toMatchObject({ xMm: 5, yMm: 5, zOffsetMm: 0 });
    expect(next[3].anchor).toMatchObject({ xMm: 0, yMm: 0, zOffsetMm: 0 });
  });

  it('group bar exposes X/Y/Z nudge buttons', () => {
    const groupBar = src('../plugins/models/AccessoryEnvelopeGroupsBar.tsx');
    expect(groupBar).toContain("(['X', 'Y', 'Z'] as const)");
    expect(groupBar).toContain('accessory-group-nudge-');
  });
});
