import { describe, expect, it } from 'vitest';
import {
  LONG_PRESS_MS,
  computeLiveRouteFeedback,
  evaluateStakePlacement,
  isLongPressCancelledByMove,
  layoutRouterLabels,
  polylineClearanceMm,
  shouldFireLongPress,
  stakeNearWireThresholdMm,
  undoRedoActionForKey,
  type RouterLabelInput,
} from '../plugins/rework/reworkRouterClarity';
import {
  createReworkHistory,
  historyCanRedo,
  historyCanUndo,
  historyCommit,
  historyRedo,
  historyUndo,
} from '../plugins/rework/reworkHistory';
import {
  buildReworkRoute,
  createDefaultReworkMod,
  type ReworkMod,
} from '../plugins/rework/reworkData';
import {
  addBondPointSeeded,
  autoStakePoints,
  bondPointFromProjection,
} from '../plugins/rework/reworkBondPoints';
import type { ReworkObstacle } from '../plugins/rework/reworkRouting';

const overlap = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

describe('layoutRouterLabels (collision avoidance)', () => {
  it('separates clustered W1·A / W1·B / M2·A style labels with no overlaps', () => {
    // Three pins within a few px of each other — fixed offsets would stack.
    const inputs: RouterLabelInput[] = [
      { id: 'w1:a', text: 'W1·A', anchor: { x: 170, y: 100 }, priority: 3 },
      { id: 'w1:b', text: 'W1·B', anchor: { x: 174, y: 103 }, priority: 3 },
      { id: 'm2:a', text: 'M2', anchor: { x: 167, y: 97 }, priority: 1, fontSize: 7 },
      { id: 'm3:a', text: 'M3', anchor: { x: 172, y: 106 }, priority: 1, fontSize: 7 },
    ];
    const placed = layoutRouterLabels(inputs, { width: 340, height: 200 });
    expect(placed).toHaveLength(4);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        expect(overlap(placed[i], placed[j]), `${placed[i].id} vs ${placed[j].id}`).toBe(0);
      }
      // Inside the viewport.
      expect(placed[i].x).toBeGreaterThanOrEqual(0);
      expect(placed[i].y).toBeGreaterThanOrEqual(0);
      expect(placed[i].x + placed[i].width).toBeLessThanOrEqual(340);
      expect(placed[i].y + placed[i].height).toBeLessThanOrEqual(200);
    }
  });

  it('is deterministic and priority wins the closest spot', () => {
    const inputs: RouterLabelInput[] = [
      { id: 'low:a', text: 'W9', anchor: { x: 100, y: 100 }, priority: 1 },
      { id: 'high:a', text: 'W1·A', anchor: { x: 100, y: 100 }, priority: 3 },
    ];
    const first = layoutRouterLabels(inputs, { width: 340, height: 200 });
    const second = layoutRouterLabels(inputs, { width: 340, height: 200 });
    expect(second).toEqual(first);
    // Nearest box edge to the anchor (centre distance penalises wider text).
    const dist = (l: (typeof first)[number]) =>
      Math.hypot(
        Math.max(l.x - 100, 0, 100 - (l.x + l.width)),
        Math.max(l.y - 100, 0, 100 - (l.y + l.height)),
      );
    const high = first.find((l) => l.id === 'high:a')!;
    const low = first.find((l) => l.id === 'low:a')!;
    expect(dist(high)).toBeLessThanOrEqual(dist(low));
    // High priority takes the preferred upper-right spot.
    expect(high.x).toBeGreaterThan(100);
    expect(high.y + high.height).toBeLessThan(100);
    expect(overlap(high, low)).toBe(0);
  });

  it('flags displaced labels for a leader line, near labels need none', () => {
    const inputs: RouterLabelInput[] = Array.from({ length: 8 }, (_, i) => ({
      id: `m${i}:a`,
      text: `W${i + 1}·A`,
      anchor: { x: 170, y: 100 },
      priority: i === 0 ? 3 : 1,
    }));
    const placed = layoutRouterLabels(inputs, { width: 340, height: 200 });
    expect(placed.some((l) => l.leader)).toBe(true);
    const solo = layoutRouterLabels(
      [{ id: 'w1:a', text: 'W1·A', anchor: { x: 170, y: 100 }, priority: 3 }],
      { width: 340, height: 200 },
    );
    expect(solo[0].leader).toBe(false);
  });

  it('avoids fixed boxes (pins / bend handles)', () => {
    const fixed = [{ x: 160, y: 80, width: 60, height: 40 }];
    const placed = layoutRouterLabels(
      [{ id: 'w1:a', text: 'W1·A', anchor: { x: 190, y: 100 }, priority: 3 }],
      { width: 340, height: 200 },
      fixed,
    );
    expect(overlap(placed[0], fixed[0])).toBe(0);
  });
});

describe('stake near-wire threshold', () => {
  const wire = [{ xMm: 0, yMm: 0 }, { xMm: 40, yMm: 0 }];

  it('threshold is ~16 screen px in mm, clamped at zoom extremes', () => {
    expect(stakeNearWireThresholdMm(4)).toBeCloseTo(4); // 16/4, at cap
    expect(stakeNearWireThresholdMm(8)).toBeCloseTo(2);
    expect(stakeNearWireThresholdMm(80)).toBeCloseTo(0.6); // floor
    expect(stakeNearWireThresholdMm(0.1)).toBeCloseTo(4); // cap
    expect(stakeNearWireThresholdMm(0)).toBe(2);
  });

  it('accepts a near-wire click and projects it onto the wire', () => {
    const verdict = evaluateStakePlacement(wire, { xMm: 15, yMm: 1 }, 8);
    expect(verdict.accept).toBe(true);
    expect(verdict.point).toEqual({ xMm: 15, yMm: 0 });
    expect(verdict.tMm).toBeCloseTo(15);
  });

  it('rejects a far click (no stake placed)', () => {
    const verdict = evaluateStakePlacement(wire, { xMm: 15, yMm: 12 }, 8);
    expect(verdict.accept).toBe(false);
    expect(verdict.distanceMm).toBeCloseTo(12);
    expect(verdict.thresholdMm).toBeCloseTo(2);
  });

  it('boundary: exactly at the threshold accepts, just beyond rejects', () => {
    expect(evaluateStakePlacement(wire, { xMm: 10, yMm: 2 }, 8).accept).toBe(true);
    expect(evaluateStakePlacement(wire, { xMm: 10, yMm: 2.01 }, 8).accept).toBe(false);
  });
});

describe('long-press delete menu timing', () => {
  const base = {
    startMs: 1000,
    start: { x: 50, y: 50 },
    current: { x: 52, y: 51 },
    pointerCount: 1,
  };

  it('fires at ~500 ms held still with one finger', () => {
    expect(shouldFireLongPress({ ...base, nowMs: 1000 + LONG_PRESS_MS - 1 })).toBe(false);
    expect(shouldFireLongPress({ ...base, nowMs: 1000 + LONG_PRESS_MS })).toBe(true);
  });

  it('movement beyond tolerance cancels (it is a drag, not a long-press)', () => {
    expect(isLongPressCancelledByMove(base.start, { x: 61, y: 50 })).toBe(true);
    expect(isLongPressCancelledByMove(base.start, { x: 55, y: 55 })).toBe(false);
    expect(
      shouldFireLongPress({ ...base, nowMs: 2000, current: { x: 80, y: 50 } }),
    ).toBe(false);
  });

  it('a second finger (pinch) cancels', () => {
    expect(shouldFireLongPress({ ...base, nowMs: 2000, pointerCount: 2 })).toBe(false);
  });
});

describe('live length + clearance feedback during drag', () => {
  const obstacle: ReworkObstacle = {
    id: 'obs-1', kind: 'component', label: 'U7', side: 'TOP',
    minXMm: 18, minYMm: -3, maxXMm: 24, maxYMm: 3,
  };

  it('length tracks the drag-preview polyline, not the committed route', () => {
    const committed = [{ xMm: 0, yMm: 0 }, { xMm: 20, yMm: 10 }, { xMm: 40, yMm: 0 }];
    const preview = [{ xMm: 0, yMm: 0 }, { xMm: 20, yMm: 25 }, { xMm: 40, yMm: 0 }];
    const a = computeLiveRouteFeedback({ points: committed });
    const b = computeLiveRouteFeedback({ points: preview });
    expect(a.lengthMm).toBeCloseTo(2 * Math.hypot(20, 10), 6);
    expect(b.lengthMm).toBeCloseTo(2 * Math.hypot(20, 25), 6);
    expect(b.lengthMm).toBeGreaterThan(a.lengthMm);
  });

  it('warns live when the preview crosses an obstacle, clears when dragged away', () => {
    const crossing = computeLiveRouteFeedback({
      points: [{ xMm: 0, yMm: 0 }, { xMm: 40, yMm: 0 }],
      obstacles: [obstacle],
      side: 'TOP',
    });
    expect(crossing.obstacleHitLabels).toEqual(['U7']);
    expect(crossing.warnings.join(' ')).toMatch(/crosses U7/);
    const clear = computeLiveRouteFeedback({
      points: [{ xMm: 0, yMm: 0 }, { xMm: 20, yMm: 12 }, { xMm: 40, yMm: 0 }],
      obstacles: [obstacle],
      side: 'TOP',
    });
    expect(clear.obstacleHitLabels).toEqual([]);
    expect(clear.warnings).toEqual([]);
  });

  it('other-wire clearance: crossing and tight spacing warn, spacing ok is silent', () => {
    const other = { label: 'W2', points: [{ xMm: 0, yMm: 5 }, { xMm: 40, yMm: 5 }] };
    expect(polylineClearanceMm([{ xMm: 0, yMm: 0 }, { xMm: 40, yMm: 0 }], other.points)).toBeCloseTo(5);
    const tight = computeLiveRouteFeedback({
      points: [{ xMm: 0, yMm: 4.6 }, { xMm: 40, yMm: 4.6 }],
      otherWires: [other],
    });
    expect(tight.nearestOtherWire?.label).toBe('W2');
    expect(tight.warnings.join(' ')).toMatch(/0\.4 mm from wire W2/);
    const crossing = computeLiveRouteFeedback({
      points: [{ xMm: 20, yMm: 0 }, { xMm: 20, yMm: 10 }],
      otherWires: [other],
    });
    expect(crossing.warnings.join(' ')).toMatch(/crosses wire W2/);
    const fine = computeLiveRouteFeedback({
      points: [{ xMm: 0, yMm: 0 }, { xMm: 40, yMm: 0 }],
      otherWires: [other],
    });
    expect(fine.warnings).toEqual([]);
  });
});

describe('undo/redo keyboard mapping', () => {
  it('Ctrl+Z undo, Ctrl+Shift+Z and Ctrl+Y redo, Cmd variants too', () => {
    expect(undoRedoActionForKey({ key: 'z', ctrlKey: true })).toBe('undo');
    expect(undoRedoActionForKey({ key: 'Z', ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(undoRedoActionForKey({ key: 'y', ctrlKey: true })).toBe('redo');
    expect(undoRedoActionForKey({ key: 'z', metaKey: true })).toBe('undo');
    expect(undoRedoActionForKey({ key: 'y', metaKey: true })).toBe('redo');
  });

  it('plain keys and Alt combos are not undo/redo', () => {
    expect(undoRedoActionForKey({ key: 'z' })).toBeNull();
    expect(undoRedoActionForKey({ key: 'z', ctrlKey: true, altKey: true })).toBeNull();
    expect(undoRedoActionForKey({ key: 'x', ctrlKey: true })).toBeNull();
  });
});

describe('snapshot history covers every edit type', () => {
  const baseMod = (): ReworkMod => ({
    ...createDefaultReworkMod(1, 'white-wire'),
    id: 'mod-1',
    label: 'W1',
    fromPt: { xMm: 0, yMm: 0 },
    toPt: { xMm: 40, yMm: 0 },
    fromTarget: 'U1.1',
    toTarget: 'U2.1',
    routeStyle: 'direct' as ReworkMod['routeStyle'],
    waypoints: [{ xMm: 20, yMm: 8 }],
  });

  /** Apply one edit through the same commit path the panel uses. */
  const edit = (
    history: ReturnType<typeof createReworkHistory<ReworkMod[]>>,
    current: ReworkMod[],
    next: ReworkMod[],
  ) => {
    historyCommit(history, current);
    return next;
  };

  it('bend add/move/delete, stake add/move/delete/auto, field edit: undo+redo each', () => {
    const history = createReworkHistory<ReworkMod[]>();
    let mods = [baseMod()];
    const routePts = () => buildReworkRoute(mods[0]).points;
    const stake = bondPointFromProjection(routePts(), { xMm: 10, yMm: 4 })!;
    const edits: Array<[string, (m: ReworkMod) => ReworkMod]> = [
      ['bend add', (m) => ({ ...m, waypoints: [...m.waypoints, { xMm: 30, yMm: 8 }] })],
      ['bend move', (m) => ({ ...m, waypoints: m.waypoints.map((w, i) => (i === 0 ? { xMm: 18, yMm: 12 } : w)) })],
      ['bend delete', (m) => ({ ...m, waypoints: m.waypoints.slice(0, -1) })],
      ['stake add', (m) => ({
        ...m,
        customBondPoints: addBondPointSeeded(
          buildReworkRoute(m).points, m.customBondPoints, buildReworkRoute(m).bondPoints, stake,
        ),
      })],
      ['stake move', (m) => ({
        ...m,
        customBondPoints: m.customBondPoints?.map((bp, i) =>
          i === 0 ? { ...bp, xMm: bp.xMm + 2, tMm: (bp.tMm ?? 0) + 2 } : bp),
      })],
      ['stake delete', (m) => ({ ...m, customBondPoints: m.customBondPoints?.slice(1) })],
      ['auto-stake', (m) => ({
        ...m,
        customBondPoints: autoStakePoints(buildReworkRoute(m).points, 10),
      })],
      ['field edit', (m) => ({ ...m, label: 'W1-renamed', slackPct: 20 })],
      ['cut place', (m) => ({ ...m, cutTraceRequired: true, cutPt: { xMm: 12, yMm: 3 } })],
      ['via place', (m) => ({ ...m, toSide: 'BOT' as const, transitionViaPt: { xMm: 25, yMm: 4 } })],
    ];
    for (const [name, apply] of edits) {
      const before = mods;
      mods = edit(history, mods, [apply(mods[0])]);
      expect(historyCanUndo(history), name).toBe(true);
      const undone = historyUndo(history, mods);
      expect(undone, `${name} undo`).toEqual(before);
      expect(historyCanRedo(history), name).toBe(true);
      const redone = historyRedo(history, undone!);
      expect(redone, `${name} redo`).toEqual(mods);
      mods = redone!;
    }
  });

  it('a new edit clears redo; empty stacks report disabled', () => {
    const history = createReworkHistory<string[]>();
    expect(historyCanUndo(history)).toBe(false);
    expect(historyUndo(history, ['a'])).toBeNull();
    historyCommit(history, ['a']);
    expect(historyUndo(history, ['b'])).toEqual(['a']);
    expect(historyCanRedo(history)).toBe(true);
    historyCommit(history, ['a']);
    expect(historyCanRedo(history)).toBe(false);
  });

  it('typing coalesces into one snapshot; distinct edits do not', () => {
    const history = createReworkHistory<string[]>();
    historyCommit(history, [''], { coalesceKey: 'field:mod-1:label', nowMs: 0 });
    historyCommit(history, ['W'], { coalesceKey: 'field:mod-1:label', nowMs: 200 });
    historyCommit(history, ['W1'], { coalesceKey: 'field:mod-1:label', nowMs: 400 });
    expect(history.past).toHaveLength(1);
    expect(historyUndo(history, ['W1x'])).toEqual(['']);
    // A geometry edit right after typing is its own step.
    const h2 = createReworkHistory<string[]>();
    historyCommit(h2, ['a'], { coalesceKey: 'field:m:label', nowMs: 0 });
    historyCommit(h2, ['b'], { coalesceKey: null, nowMs: 100 });
    expect(h2.past).toHaveLength(2);
    // Same field after the window is a new step.
    const h3 = createReworkHistory<string[]>();
    historyCommit(h3, ['a'], { coalesceKey: 'field:m:label', nowMs: 0 });
    historyCommit(h3, ['b'], { coalesceKey: 'field:m:label', nowMs: 5000 });
    expect(h3.past).toHaveLength(2);
  });

  it('stack is capped', () => {
    const history = createReworkHistory<number>();
    for (let i = 0; i < 40; i++) historyCommit(history, i, { nowMs: i * 2000 });
    expect(history.past.length).toBeLessThanOrEqual(30);
    expect(history.past[history.past.length - 1]).toBe(39);
  });
});
