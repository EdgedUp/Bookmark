import { describe, expect, it } from 'vitest';
import {
  addBondPointSeeded,
  addBondPointSeededWithVerdict,
  duplicateStakeHint,
  analyzeBondSpacing,
  autoStakePoints,
  bondPointFromProjection,
  mirrorBondPoints,
  pointAtArcLength,
  polylineLengthMm,
  projectPointToPolyline,
  reprojectBondPoints,
  seedBondPointsFromAuto,
} from '../plugins/rework/reworkBondPoints';
import {
  buildReworkRoute,
  createDefaultReworkMod,
  validateReworkModsArray,
  type ReworkBondPoint,
} from '../plugins/rework/reworkData';

// L-shaped wire: A(0,0) -> bend(30,0) -> B(30,40); total 70 mm.
const L = [
  { xMm: 0, yMm: 0 },
  { xMm: 30, yMm: 0 },
  { xMm: 30, yMm: 40 },
];

describe('reworkBondPoints projection', () => {
  it('projects to the nearest segment interior with arc length', () => {
    const proj = projectPointToPolyline(L, { xMm: 10, yMm: 5 });
    expect(proj?.point).toEqual({ xMm: 10, yMm: 0 });
    expect(proj?.tMm).toBeCloseTo(10, 6);
    expect(proj?.distanceMm).toBeCloseTo(5, 6);
    expect(proj?.segmentIndex).toBe(0);

    const proj2 = projectPointToPolyline(L, { xMm: 36, yMm: 25 });
    expect(proj2?.point).toEqual({ xMm: 30, yMm: 25 });
    expect(proj2?.tMm).toBeCloseTo(55, 6);
    expect(proj2?.segmentIndex).toBe(1);
  });

  it('clamps projection to endpoints beyond the wire ends', () => {
    const before = projectPointToPolyline(L, { xMm: -8, yMm: 3 });
    expect(before?.point).toEqual({ xMm: 0, yMm: 0 });
    expect(before?.tMm).toBe(0);
    const after = projectPointToPolyline(L, { xMm: 30, yMm: 99 });
    expect(after?.point).toEqual({ xMm: 30, yMm: 40 });
    expect(after?.tMm).toBeCloseTo(70, 6);
  });

  it('pointAtArcLength walks segments and clamps t', () => {
    expect(polylineLengthMm(L)).toBeCloseTo(70, 6);
    expect(pointAtArcLength(L, 45)?.point).toEqual({ xMm: 30, yMm: 15 });
    expect(pointAtArcLength(L, -5)?.tMm).toBe(0);
    expect(pointAtArcLength(L, 500)?.point).toEqual({ xMm: 30, yMm: 40 });
    expect(pointAtArcLength(L, 500)?.tMm).toBeCloseTo(70, 6);
  });

  it('bondPointFromProjection stamps tMm and kind', () => {
    const bp = bondPointFromProjection(L, { xMm: 33, yMm: 10 }, 'tie-down');
    expect(bp).toEqual({ xMm: 30, yMm: 10, kind: 'tie-down', tMm: 40 });
  });
});

describe('reworkBondPoints reproject after bend edits', () => {
  it('keeps arc length when a bend moves, updating x/y', () => {
    const stakes: ReworkBondPoint[] = [{ xMm: 30, yMm: 10, kind: 'staking', tMm: 40 }];
    // Bend moves from (30,0) to (10,0): wire is (0,0)->(10,0)->(30,40).
    const moved = [
      { xMm: 0, yMm: 0 },
      { xMm: 10, yMm: 0 },
      { xMm: 30, yMm: 40 },
    ];
    const [bp] = reprojectBondPoints(moved, stakes);
    expect(bp.tMm).toBe(40);
    // 10 mm along first segment, then 30 mm along the 44.72 mm diagonal.
    const diag = Math.hypot(20, 40);
    expect(bp.xMm).toBeCloseTo(10 + 20 * (30 / diag), 1);
    expect(bp.yMm).toBeCloseTo(40 * (30 / diag), 1);
    // And it lies on the new polyline.
    expect(projectPointToPolyline(moved, bp)?.distanceMm).toBeLessThan(0.02);
  });

  it('clamps tMm when the wire gets shorter (bend deleted)', () => {
    const stakes: ReworkBondPoint[] = [{ xMm: 30, yMm: 35, kind: 'strain-relief', tMm: 65 }];
    const straight = [
      { xMm: 0, yMm: 0 },
      { xMm: 30, yMm: 0 },
    ];
    const [bp] = reprojectBondPoints(straight, stakes);
    expect(bp).toEqual({ xMm: 30, yMm: 0, kind: 'strain-relief', tMm: 30 });
  });

  it('migrates legacy x/y-only stakes via nearest segment and stamps tMm', () => {
    const legacy: ReworkBondPoint[] = [{ xMm: 28, yMm: 20, kind: 'staking' }];
    const [bp] = reprojectBondPoints(L, legacy);
    expect(bp).toEqual({ xMm: 30, yMm: 20, kind: 'staking', tMm: 50 });
  });

  it('mirrorBondPoints keeps board spots and mirrors t for A<->B swap', () => {
    const stakes: ReworkBondPoint[] = [{ xMm: 30, yMm: 10, kind: 'staking', tMm: 40 }];
    const [bp] = mirrorBondPoints(L, stakes);
    expect(bp).toEqual({ xMm: 30, yMm: 10, kind: 'staking', tMm: 30 });
  });
});

describe('reworkBondPoints seeding and auto-stake', () => {
  it('first custom stake seeds auto stakes instead of replacing them', () => {
    const mod = createDefaultReworkMod(1);
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.toPt = { xMm: 30, yMm: 40 };
    mod.waypoints = [{ xMm: 30, yMm: 0 }];
    const route = buildReworkRoute(mod);
    expect(route.bondPoints.length).toBeGreaterThan(0);
    const added = bondPointFromProjection(route.points, { xMm: 15, yMm: 2 }, 'strain-relief')!;
    const next = addBondPointSeeded(route.points, undefined, route.bondPoints, added);
    expect(next.length).toBe(route.bondPoints.length + 1);
    expect(next.every((bp) => typeof bp.tMm === 'number')).toBe(true);
    expect(next[next.length - 1].kind).toBe('strain-relief');
  });

  it('adding on top of a seeded stake does not duplicate it', () => {
    const seeded = seedBondPointsFromAuto(L, [{ xMm: 6, yMm: 0 }, { xMm: 30, yMm: 10 }]);
    expect(seeded.map((bp) => bp.tMm)).toEqual([6, 40]);
    const dupe = bondPointFromProjection(L, { xMm: 6.4, yMm: 1 })!;
    const next = addBondPointSeeded(L, undefined, [{ xMm: 6, yMm: 0 }, { xMm: 30, yMm: 10 }], dupe);
    expect(next.length).toBe(2);
  });

  it('duplicate-stake verdict reports rejection with a user hint; far stake adds', () => {
    const auto = [{ xMm: 6, yMm: 0 }, { xMm: 30, yMm: 10 }];
    const dupe = bondPointFromProjection(L, { xMm: 6.4, yMm: 1 })!;
    const rejected = addBondPointSeededWithVerdict(L, undefined, auto, dupe);
    expect(rejected.added).toBe(false);
    expect(rejected.points.length).toBe(2);
    expect(rejected.duplicateOfTMm).toBeCloseTo(6, 6);
    expect(rejected.hint).toBe(duplicateStakeHint(6));
    expect(rejected.hint).toContain('within 1 mm');
    expect(rejected.hint).toContain('6.0 mm along the wire');

    const far = bondPointFromProjection(L, { xMm: 15, yMm: 1 })!;
    const added = addBondPointSeededWithVerdict(L, undefined, auto, far);
    expect(added.added).toBe(true);
    expect(added.hint).toBeNull();
    expect(added.duplicateOfTMm).toBeNull();
    expect(added.points.length).toBe(3);

    // Exactly 1 mm away is allowed (guard is strictly < 1 mm).
    const edge = bondPointFromProjection(L, { xMm: 7, yMm: 0 })!;
    expect(addBondPointSeededWithVerdict(L, undefined, auto, edge).added).toBe(true);
  });

  it('legacy bond points without kind default to staking on reproject/mirror', () => {
    const legacy = [{ xMm: 10, yMm: 0 }, { xMm: 30, yMm: 10, tMm: 40 }] as unknown as ReworkBondPoint[];
    const reprojected = reprojectBondPoints(L, legacy);
    expect(reprojected.map((bp) => bp.kind)).toEqual(['staking', 'staking']);
    expect(reprojected[0].tMm).toBeCloseTo(10, 6);
    const mirrored = mirrorBondPoints(L, legacy);
    expect(mirrored.map((bp) => bp.kind)).toEqual(['staking', 'staking']);
    expect(reprojectBondPoints([], legacy).map((bp) => bp.kind)).toEqual(['staking', 'staking']);
  });

  it('autoStakePoints spaces interior stakes so every gap <= N', () => {
    const stakes = autoStakePoints(L, 25);
    // 70 mm / 25 -> 3 segments -> stakes at 23.33 and 46.67.
    expect(stakes.map((bp) => bp.tMm)).toEqual([23.33, 46.67]);
    expect(stakes.every((bp) => bp.kind === 'staking')).toBe(true);
    const analysis = analyzeBondSpacing(L, stakes, 25);
    expect(analysis.hasViolation).toBe(false);
    expect(analysis.gaps.every((g) => g.gapMm <= 25)).toBe(true);
  });

  it('autoStakePoints on a short wire places one midpoint stake', () => {
    const stakes = autoStakePoints([{ xMm: 0, yMm: 0 }, { xMm: 10, yMm: 0 }], 25);
    expect(stakes).toEqual([{ xMm: 5, yMm: 0, kind: 'staking', tMm: 5 }]);
    expect(autoStakePoints(L, 0)).toEqual([]);
  });
});

describe('reworkBondPoints spacing analysis', () => {
  it('flags gaps including endpoints over maxBondSpacingMm, sorted by t', () => {
    const stakes: ReworkBondPoint[] = [
      { xMm: 30, yMm: 30, kind: 'staking', tMm: 60 },
      { xMm: 5, yMm: 0, kind: 'tie-down', tMm: 5 },
    ];
    const analysis = analyzeBondSpacing(L, stakes, 25, ['TOP', 'BOT'], 'TOP');
    expect(analysis.entries.map((e) => e.tMm)).toEqual([5, 60]);
    expect(analysis.entries[0].side).toBe('TOP');
    expect(analysis.entries[1].side).toBe('BOT');
    expect(analysis.entries[1].gapExceeds).toBe(true);
    expect(analysis.gaps.map((g) => [g.fromLabel, g.toLabel, g.exceeds])).toEqual([
      ['A', 'S1', false],
      ['S1', 'S2', true],
      ['S2', 'B', false],
    ]);
    expect(analysis.hasViolation).toBe(true);
  });

  it('no stakes on a long wire violates A->B gap', () => {
    const analysis = analyzeBondSpacing(L, [], 25);
    expect(analysis.gaps).toHaveLength(1);
    expect(analysis.hasViolation).toBe(true);
  });
});

describe('reworkBondPoints import validation', () => {
  const baseMod = () => {
    const mod = createDefaultReworkMod(1);
    mod.fromTarget = 'pin/U1.1';
    mod.toTarget = 'pin/U2.1';
    return mod;
  };

  it('preserves tMm through validate/import round-trip', () => {
    const mod = baseMod();
    mod.customBondPoints = [{ xMm: 30, yMm: 10, kind: 'tie-down', tMm: 40 }];
    const roundTripped = JSON.parse(JSON.stringify([mod])) as unknown;
    const { mods, rejected } = validateReworkModsArray(roundTripped);
    expect(rejected).toBe(0);
    expect(mods[0].customBondPoints).toEqual([{ xMm: 30, yMm: 10, kind: 'tie-down', tMm: 40 }]);
  });

  it('accepts legacy x/y-only bond points', () => {
    const mod = baseMod();
    mod.customBondPoints = [{ xMm: 5, yMm: 5, kind: 'staking' }];
    const { mods, rejected } = validateReworkModsArray([mod]);
    expect(rejected).toBe(0);
    expect(mods[0].customBondPoints?.[0].tMm).toBeUndefined();
  });

  it('rejects negative / non-finite tMm and unknown kinds', () => {
    for (const bad of [
      { xMm: 1, yMm: 1, kind: 'staking', tMm: -3 },
      { xMm: 1, yMm: 1, kind: 'staking', tMm: Number.NaN },
      { xMm: 1, yMm: 1, kind: 'glue', tMm: 3 },
    ]) {
      const mod = baseMod();
      mod.customBondPoints = [bad as ReworkBondPoint];
      const { mods, rejected, errors } = validateReworkModsArray([mod]);
      expect(rejected).toBe(1);
      expect(mods).toHaveLength(0);
      expect(errors[0]).toContain('customBondPoints');
    }
  });
});
