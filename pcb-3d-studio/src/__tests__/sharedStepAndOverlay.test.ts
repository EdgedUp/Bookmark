import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  acquireSharedFastStepLoader,
  getSharedFastStepLoaderRefCount,
  type StepWorkerLike,
} from '../plugins/models/fastStepLoader';
import {
  composeSharedRenderKey,
  filterCaptureLayers,
  OVERLAY_ORDER,
  sortOverlayLayers,
} from '../components/SharedOverlayHost';
import { buildAccessoryCommandEntries } from '../hooks/accessoryCommandEntries';
import { createAccessoryId, type UserAccessory } from '../plugins/models/userAccessories';

function fakeWorker(): StepWorkerLike {
  return {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: null,
    onerror: null,
  };
}

describe('acquireSharedFastStepLoader (#4)', () => {
  it('shares one loader across callers, handles idempotent release, and disposes at zero', () => {
    const startCount = getSharedFastStepLoaderRefCount();
    expect(startCount).toBe(0);

    const a = acquireSharedFastStepLoader({ createWorker: fakeWorker, cache: null });
    const b = acquireSharedFastStepLoader({ createWorker: fakeWorker, cache: null });
    expect(b.loader).toBe(a.loader);
    expect(getSharedFastStepLoaderRefCount()).toBe(2);

    a.release();
    a.release(); // idempotent
    expect(getSharedFastStepLoaderRefCount()).toBe(1);

    b.release();
    expect(getSharedFastStepLoaderRefCount()).toBe(0);

    // Next acquire after full release creates a fresh loader
    const c = acquireSharedFastStepLoader({ createWorker: fakeWorker, cache: null });
    expect(c.loader).not.toBe(a.loader);
    expect(getSharedFastStepLoaderRefCount()).toBe(1);
    c.release();
    expect(getSharedFastStepLoaderRefCount()).toBe(0);
  });

  it('both useModelVault and UserAccessoriesOverlay use acquireSharedFastStepLoader', () => {
    const vault = readFileSync(new URL('../hooks/useModelVault.ts', import.meta.url), 'utf8');
    const overlay = readFileSync(new URL('../plugins/models/UserAccessoriesOverlay.tsx', import.meta.url), 'utf8');
    expect(vault).toContain('acquireSharedFastStepLoader');
    expect(vault).not.toContain('createFastStepLoader(');
    expect(overlay).toContain('acquireSharedFastStepLoader');
    expect(overlay).not.toContain('createFastStepLoader(');
  });
});

describe('SharedOverlayHost pure helpers (#5)', () => {
  it('sorts layers deterministically by ascending order then id', () => {
    const sorted = sortOverlayLayers([
      { id: 'accessories', order: OVERLAY_ORDER.accessories },
      { id: 'depop-ghosts', order: OVERLAY_ORDER.depopGhosts },
      { id: 'rework', order: OVERLAY_ORDER.rework },
      { id: 'copper-b', order: 20 },
      { id: 'copper-a', order: 20 },
    ]);
    expect(sorted.map((l) => l.id)).toEqual([
      'depop-ghosts',
      'copper-a',
      'copper-b',
      'rework',
      'accessories',
    ]);
  });

  it('filters capture layers strictly by requested id, enabled, and capturable flags', () => {
    const layers = [
      { id: 'depop-ghosts', order: 10 },
      { id: 'rework', order: 40, enabled: () => true },
      { id: 'accessories', order: 50, enabled: () => true, capturable: () => false },
    ];
    expect(filterCaptureLayers(layers, ['rework']).map((l) => l.id)).toEqual(['rework']);
    expect(filterCaptureLayers(layers, ['accessories']).map((l) => l.id)).toEqual([]);
    expect(filterCaptureLayers(layers, ['rework', 'depop-ghosts']).map((l) => l.id)).toEqual([
      'depop-ghosts',
      'rework',
    ]);
  });

  it('composes stable idle-skip render keys and forces redraw when any layer omits getRenderKey', () => {
    const pose = { position: [0, 0.1, 0.1] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
    const k1 = composeSharedRenderKey(pose, 800, 600, 2, [
      { id: 'copper-island', getRenderKey: () => 'v1' },
    ]);
    const k2 = composeSharedRenderKey(pose, 800, 600, 2, [
      { id: 'copper-island', getRenderKey: () => 'v2' },
    ]);
    expect(k1).toBeTruthy();
    expect(k1).not.toBe(k2);
    expect(composeSharedRenderKey(pose, 800, 600, 2, [
      { id: 'copper-island', getRenderKey: () => 'v1' },
      { id: 'accessories' },
    ])).toBeNull();
  });

  it('keeps exactly one WebGLRenderer across all overlay modules', () => {
    const overlayFiles = [
      '../plugins/bom/VirtualDepopGhostOverlay.tsx',
      '../plugins/connectivity/CopperIslandOverlay.tsx',
      '../plugins/signals/CopperPathOverlay.tsx',
      '../plugins/rework/Rework3DOverlay.tsx',
      '../plugins/models/UserAccessoriesOverlay.tsx',
    ];
    for (const rel of overlayFiles) {
      const code = readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(code, rel).not.toContain('new WebGLRenderer');
    }
    const host = readFileSync(new URL('../components/SharedOverlayHost.tsx', import.meta.url), 'utf8');
    expect(host).toContain('new WebGLRenderer');
  });
});

describe('buildAccessoryCommandEntries (#6)', () => {
  it('builds snapshot, conditional undo, and jump-to-accessory entries', () => {
    const acc: UserAccessory = {
      id: createAccessoryId(),
      modelId: 'm1',
      label: 'Spacer M3',
      side: 'TOP',
      visible: true,
      locked: false,
      opacity: 1,
      anchor: { kind: 'component', refDes: 'J1', dxMm: 0, dyMm: 0, dzMm: 0, rotationDeg: [0, 0, 0] },
      includeInBom: true,
      bom: { refDes: 'SP1', partNumber: '9774060360R', populate: 'YES', qty: 1 },
      createdAt: 1,
      updatedAt: 1,
    };
    const onJump = vi.fn();
    const onUndo = vi.fn();

    const noUndo = buildAccessoryCommandEntries({
      accessories: [acc],
      undoDepth: 0,
      onExportSnapshot: vi.fn(),
      onOpenSnapshot: vi.fn(),
      onUndoAccessories: onUndo,
      onJumpToAccessory: onJump,
    });
    expect(noUndo.map((e) => e.id)).toEqual(['act:snapshot-save', 'act:snapshot-open', `acc:${acc.id}`]);

    const withUndo = buildAccessoryCommandEntries({
      accessories: [acc],
      undoDepth: 3,
      onExportSnapshot: vi.fn(),
      onOpenSnapshot: vi.fn(),
      onUndoAccessories: onUndo,
      onJumpToAccessory: onJump,
    });
    expect(withUndo.map((e) => e.id)).toContain('act:accessory-undo');
    withUndo.find((e) => e.id === 'act:accessory-undo')?.execute();
    expect(onUndo).toHaveBeenCalledTimes(1);
    withUndo.find((e) => e.id === `acc:${acc.id}`)?.execute();
    expect(onJump).toHaveBeenCalledWith(acc.id);
  });
});
