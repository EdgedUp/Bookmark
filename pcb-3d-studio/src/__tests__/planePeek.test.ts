import { describe, expect, it, vi } from 'vitest';
import {
  createPlanePeekController, planePeekClearPlan, planePeekNetId,
  planePeekShowLayerIds, planePeekVisualCount,
  PLANE_PEEK_COLOR, type PlanePeekLayerState, type PlanePeekViewer,
} from '../plugins/signals/planePeek';
import {
  distinctPlaneHops, isPlaneHop, planeHopKey,
  type PlaneHopMetadata,
} from '../plugins/signals/planeFill';

const meta = (extra: Partial<PlaneHopMetadata> = {}): PlaneHopMetadata => ({
  layerName: 'pwr_19',
  netName: '1.8V',
  areaMm2: 1200,
  bboxMm: { minX: 0, minY: 0, maxX: 40, maxY: 30 },
  estimated: true,
  ...extra,
});

function fakeViewer(): PlanePeekViewer & {
  layers: PlanePeekLayerState[];
  highlights: Array<{ net: string; color: string; disposed: boolean }>;
} {
  const layers: PlanePeekLayerState[] = [
    { id: 'layer/TOP', name: 'TOP', kind: 'layer', role: 'COPPER', side: 'TOP', visible: true },
    { id: 'layer/SIG2', name: 'SIG2', kind: 'layer', role: 'COPPER', side: 'INTERNAL', visible: false },
    { id: 'layer/pwr_19', name: 'pwr_19', kind: 'layer', role: 'COPPER', side: 'INTERNAL', visible: false },
    { id: 'layer/BOTTOM', name: 'BOTTOM', kind: 'layer', role: 'COPPER', side: 'BOTTOM', visible: false },
    { id: 'layer/SILK', name: 'SILK', kind: 'layer', role: 'SILKSCREEN', side: 'TOP', visible: true },
    { id: 'drill/through', name: 'through', kind: 'drill', visible: false },
  ];
  const highlights: Array<{ net: string; color: string; disposed: boolean }> = [];
  return {
    loaded: true,
    layers,
    highlights,
    setLayerVisible(id, visible) {
      const layer = layers.find((l) => l.id === id);
      if (!layer) throw new Error(`unknown layer ${id}`);
      layer.visible = visible;
    },
    highlight(target, options) {
      const record = { net: target.net, color: options.color, disposed: false };
      highlights.push(record);
      return () => { record.disposed = true; };
    },
  };
}

const visibility = (v: ReturnType<typeof fakeViewer>) =>
  Object.fromEntries(v.layers.map((l) => [l.id, l.visible]));

describe('planePeekShowLayerIds', () => {
  it('plane + drill + outer copper only', () => {
    const v = fakeViewer();
    expect(planePeekShowLayerIds(v.layers, 'pwr_19').sort()).toEqual([
      'drill/through', 'layer/BOTTOM', 'layer/TOP', 'layer/pwr_19',
    ]);
  });

  it('falls back to first/last layer without role metadata', () => {
    const layers: PlanePeekLayerState[] = [
      { id: 'a', name: 'A', kind: 'layer', visible: false },
      { id: 'b', name: 'PWR', kind: 'layer', visible: false },
      { id: 'c', name: 'C', kind: 'layer', visible: false },
    ];
    expect(planePeekShowLayerIds(layers, 'PWR').sort()).toEqual(['a', 'b', 'c']);
  });

  it('net id prefixing', () => {
    expect(planePeekNetId('1.8V')).toBe('net/1.8V');
    expect(planePeekNetId('net/GND')).toBe('net/GND');
  });
});

describe('createPlanePeekController', () => {
  it('toggle on snapshots + isolates plane/drill/outer, off restores exact', () => {
    const viewer = fakeViewer();
    const onLayersChanged = vi.fn();
    const peek = createPlanePeekController({
      getViewer: () => viewer, onLayersChanged,
    });
    const before = visibility(viewer);
    expect(peek.toggle(meta(), 'board-a')).toBe(planeHopKey(meta()));
    expect(peek.activeKey).toBe(planeHopKey(meta()));
    // Isolate: only plane/drill/outer visible; SIG2/SILK hidden.
    expect(visibility(viewer)).toEqual({
      'layer/TOP': true,
      'layer/SIG2': false,
      'layer/pwr_19': true,
      'layer/BOTTOM': true,
      'layer/SILK': false,
      'drill/through': true,
    });
    expect(viewer.highlights).toEqual([
      { net: 'net/1.8V', color: PLANE_PEEK_COLOR, disposed: false },
    ]);
    // Toggle off: disposer runs, snapshot restored exactly.
    expect(peek.toggle(meta(), 'board-a')).toBeNull();
    expect(peek.activeKey).toBeNull();
    expect(viewer.highlights[0].disposed).toBe(true);
    expect(visibility(viewer)).toEqual(before);
    expect(onLayersChanged).toHaveBeenCalled();
  });

  it('separate disposer: clear does not touch other highlights', () => {
    const viewer = fakeViewer();
    // An ordinary net highlight owned elsewhere (useHighlightControls).
    const otherDispose = viewer.highlight({ net: 'net/1.8V' }, { color: '#f59e0b' });
    const peek = createPlanePeekController({ getViewer: () => viewer });
    peek.toggle(meta(), 'board-a');
    peek.clear('board-a');
    expect(viewer.highlights[0].disposed).toBe(false); // other
    expect(viewer.highlights[1].disposed).toBe(true); // peek's own
    otherDispose();
  });

  it('switching planes restores previous snapshot before re-snapshotting', () => {
    const viewer = fakeViewer();
    const peek = createPlanePeekController({ getViewer: () => viewer });
    const before = visibility(viewer);
    peek.toggle(meta(), 'board-a');
    const other = meta({
      layerName: 'SIG2', netName: 'SIG',
      bboxMm: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, areaMm2: 400,
    });
    expect(peek.toggle(other, 'board-a')).toBe(planeHopKey(other));
    expect(viewer.highlights[0].disposed).toBe(true);
    expect(viewer.highlights[1]).toMatchObject({ net: 'net/SIG', disposed: false });
    // pwr_19 back to snapshot (hidden), SIG2 now shown.
    expect(visibility(viewer)['layer/pwr_19']).toBe(false);
    expect(visibility(viewer)['layer/SIG2']).toBe(true);
    peek.clear('board-a');
    expect(visibility(viewer)).toEqual(before);
  });

  it('stale clear (board swap) drops snapshot without restoring', () => {
    const viewer = fakeViewer();
    const peek = createPlanePeekController({ getViewer: () => viewer });
    peek.toggle(meta(), 'board-a');
    const peekVisibility = visibility(viewer);
    // Clear stamped with a different board: disposer still runs,
    // old layer ids are NOT applied.
    peek.clear('board-b');
    expect(peek.activeKey).toBeNull();
    expect(viewer.highlights[0].disposed).toBe(true);
    expect(visibility(viewer)).toEqual(peekVisibility);
    // clearStale likewise; inactive clear is a no-op.
    peek.toggle(meta(), 'board-b');
    peek.clearStale();
    expect(peek.activeKey).toBeNull();
    expect(() => peek.clear('board-b')).not.toThrow();
  });

  it('highlight failure undoes visibility forcing', () => {
    const viewer = fakeViewer();
    viewer.highlight = () => { throw new Error('unknown net'); };
    const peek = createPlanePeekController({ getViewer: () => viewer });
    const before = visibility(viewer);
    expect(peek.toggle(meta(), 'board-a')).toBeNull();
    expect(peek.activeKey).toBeNull();
    expect(visibility(viewer)).toEqual(before);
  });

  it('viewer not loaded: toggle is a no-op', () => {
    const viewer = fakeViewer();
    viewer.loaded = false;
    const peek = createPlanePeekController({ getViewer: () => viewer });
    expect(peek.toggle(meta(), 'board-a')).toBeNull();
    expect(viewer.highlights).toHaveLength(0);
  });
});

describe('plane hop metadata helpers', () => {
  it('thresholds + distinct dedupe', () => {
    expect(isPlaneHop(meta())).toBe(true);
    expect(isPlaneHop(meta({ areaMm2: 50 }))).toBe(false);
    expect(isPlaneHop(meta({
      bboxMm: { minX: 0, minY: 0, maxX: 100, maxY: 2 }, areaMm2: 200,
    }))).toBe(false);
    expect(isPlaneHop(null)).toBe(false);
    const a = meta();
    const hops = [
      { planeHop: a }, { planeHop: a }, {},
      { planeHop: meta({ layerName: 'GNDL', netName: 'GND' }) },
      { planeHop: meta({ areaMm2: 10 }) },
    ];
    expect(distinctPlaneHops(hops).map((m) => m.layerName))
      .toEqual(['pwr_19', 'GNDL']);
  });
});


describe('peek clear accounting + isolate all-on', () => {
  it('Clear counts and clears Peek with zero highlighted nets', () => {
    expect(planePeekVisualCount('k')).toBe(1);
    expect(planePeekVisualCount(null)).toBe(0);
    expect(planePeekClearPlan(0, 'k'))
      .toEqual({ clearPeek: true, clearHighlights: false });
    expect(planePeekClearPlan(2, null))
      .toEqual({ clearPeek: false, clearHighlights: true });
    expect(planePeekClearPlan(2, 'k'))
      .toEqual({ clearPeek: true, clearHighlights: true });
  });

  it('all layers on: isolate hides others, exit restores all-on exact', () => {
    const viewer = fakeViewer();
    for (const layer of viewer.layers) layer.visible = true;
    const before = visibility(viewer);
    const peek = createPlanePeekController({ getViewer: () => viewer });
    peek.toggle(meta(), 'board-a');
    expect(visibility(viewer)).toEqual({
      'layer/TOP': true,
      'layer/SIG2': false,
      'layer/pwr_19': true,
      'layer/BOTTOM': true,
      'layer/SILK': false,
      'drill/through': true,
    });
    peek.clear('board-a');
    expect(visibility(viewer)).toEqual(before);
  });
});
