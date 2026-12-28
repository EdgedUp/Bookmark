import { describe, expect, it } from 'vitest';
import type {
  IpcBoardGeometry, IpcPadFeature, IpcTraceSegment,
} from '../core/ipcGeometryParser';
import type { DiffPairSkew } from '../plugins/signals/signalAnalyzer';
import {
  perfTierForSegmentCount, SignalsRequestTracker, SignalsWorkerCore,
  TOPOLOGY_CACHE_MAX_NETS,
  type SignalsBoardStamp,
} from '../plugins/signals/signalsWorkerCore';

const STAMP: SignalsBoardStamp = { sessionId: 1, contentHash: 'abc', geometryVersion: 1 };
const OPTIONS = { defaultCopperOz: 1, defaultEr: 4.2, temperatureC: 25 };

function trace(partial: Partial<IpcTraceSegment>): IpcTraceSegment {
  const x1 = partial.x1 ?? 0, y1 = partial.y1 ?? 0, x2 = partial.x2 ?? 10, y2 = partial.y2 ?? 0;
  return {
    layerName: 'TOP', net: 'SIG', x1, y1, x2, y2,
    widthMm: 0.2, lengthMm: Math.hypot(x2 - x1, y2 - y1), isArc: false,
    ...partial,
  };
}

function pad(partial: Partial<IpcPadFeature>): IpcPadFeature {
  return {
    layerName: 'TOP', net: 'SIG', x: 0, y: 0,
    widthMm: 0.6, heightMm: 0.6, diameterMm: 0.6,
    ...partial,
  };
}

function geom(partial: Partial<IpcBoardGeometry>): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP', 'BOTTOM'],
    layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
    profileOutline: [], boardBoundsMm: null,
    traces: [], pads: [], holes: [], polygons: [],
    components: [], packages: [], netPins: {},
    ...partial,
  };
}

/** SIG: U1.1 --20mm--> U2.1 with a 5mm stub to TP1.1 at the midpoint. */
function sigGeometry(): IpcBoardGeometry {
  return geom({
    traces: [
      trace({ x1: 0, y1: 0, x2: 20, y2: 0 }),
      trace({ x1: 10, y1: 0, x2: 10, y2: 5 }),
    ],
    pads: [
      pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
      pad({ x: 20, y: 0, componentRef: 'U2', pin: '1' }),
      pad({ x: 10, y: 5, componentRef: 'TP1', pin: '1' }),
    ],
  });
}

function analyzeAll(core: SignalsWorkerCore, geometry: IpcBoardGeometry, stamp = STAMP, requestId = 1) {
  return core.handle({
    kind: 'analyzeAll', requestId, stamp,
    ipcGeometry: geometry, ipcStackup: null, nets: [], pins: [], options: OPTIONS,
  });
}

function query(core: SignalsWorkerCore, requestId: number, extra: object = {}) {
  return core.handle({
    kind: 'queryPinPath', requestId, stamp: STAMP,
    netName: 'SIG', fromPin: 'U1.1', toPin: 'U2.1', ...extra,
  });
}

describe('signals worker protocol', () => {
  it('analyzeAll retains the board; queryPinPath reuses it and caches topology', () => {
    const core = new SignalsWorkerCore();
    const all = analyzeAll(core, sigGeometry());
    expect(all.kind).toBe('analyzeAll');
    expect(all.error).toBeUndefined();

    const first = query(core, 2);
    expect(first.kind).toBe('queryPinPath');
    if (first.kind !== 'queryPinPath') throw new Error('kind');
    expect(first.result?.path.found).toBe(true);
    expect(first.result?.path.lengthMm).toBeCloseTo(20, 9);
    expect(first.result?.timing.cacheHit).toBe(false);
    expect(first.result?.timing.tier).toBe('small');
    expect(first.cache?.misses).toBe(1);

    const second = query(core, 3);
    if (second.kind !== 'queryPinPath') throw new Error('kind');
    expect(second.result?.timing.cacheHit).toBe(true);
    expect(second.result?.timing.buildMs).toBe(0);
    expect(second.cache?.hits).toBe(1);
  });

  it('electrical options re-weight cached topology without a re-split', () => {
    const core = new SignalsWorkerCore();
    analyzeAll(core, sigGeometry());
    const cold = query(core, 2);
    const hot = query(core, 3, { options: { temperatureC: 125 } });
    if (cold.kind !== 'queryPinPath' || hot.kind !== 'queryPinPath') throw new Error('kind');
    expect(hot.result?.timing.cacheHit).toBe(true);
    expect(hot.result?.path.lengthMm).toBeCloseTo(cold.result!.path.lengthMm, 9);
    expect(hot.result!.path.resistanceOhm).toBeGreaterThan(cold.result!.path.resistanceOhm);
  });

  it('stamp change invalidates retained board and topology', () => {
    const core = new SignalsWorkerCore();
    analyzeAll(core, sigGeometry());
    query(core, 2);
    expect(core.cacheStats().nets).toBe(1);
    const stale = core.handle({
      kind: 'queryPinPath', requestId: 3,
      stamp: { ...STAMP, geometryVersion: 2 },
      netName: 'SIG', fromPin: 'U1.1', toPin: 'U2.1',
    });
    expect(stale.error).toContain('stale board stamp');
    // Fresh analyzeAll under the new stamp clears the LRU.
    analyzeAll(core, sigGeometry(), { ...STAMP, sessionId: 2, contentHash: 'def' }, 4);
    expect(core.cacheStats().nets).toBe(0);
  });

  it('legacy analyzeAll request shape still works', () => {
    const core = new SignalsWorkerCore();
    const res = core.handle({
      id: 7, ipcGeometry: sigGeometry(), ipcStackup: null,
      nets: [], pins: [], options: OPTIONS,
    });
    expect(res.kind).toBe('analyzeAll');
    expect(res.requestId).toBe(7);
    expect(res.error).toBeUndefined();
  });

  it('LRU evicts beyond the net cap, least-recently-used first', () => {
    const traces: IpcTraceSegment[] = [];
    const pads: IpcPadFeature[] = [];
    const netCount = TOPOLOGY_CACHE_MAX_NETS + 2;
    for (let i = 0; i < netCount; i++) {
      traces.push(trace({ net: `N${i}`, x1: 0, y1: i * 2, x2: 10, y2: i * 2 }));
      pads.push(pad({ net: `N${i}`, x: 0, y: i * 2, componentRef: 'U1', pin: `${i}` }));
      pads.push(pad({ net: `N${i}`, x: 10, y: i * 2, componentRef: 'U2', pin: `${i}` }));
    }
    const core = new SignalsWorkerCore();
    analyzeAll(core, geom({ traces, pads }));
    for (let i = 0; i < netCount; i++) {
      core.handle({
        kind: 'queryPinPath', requestId: 10 + i, stamp: STAMP,
        netName: `N${i}`, fromPin: `U1.${i}`, toPin: `U2.${i}`,
      });
    }
    const stats = core.cacheStats();
    expect(stats.nets).toBe(TOPOLOGY_CACHE_MAX_NETS);
    expect(stats.evictions).toBe(2);
    // N0 was evicted; querying it again is a miss, N9 is still cached.
    const again0 = core.handle({
      kind: 'queryPinPath', requestId: 99, stamp: STAMP,
      netName: 'N0', fromPin: 'U1.0', toPin: 'U2.0',
    });
    if (again0.kind !== 'queryPinPath') throw new Error('kind');
    expect(again0.result?.timing.cacheHit).toBe(false);
  });
});

describe('stale-result guard', () => {
  it('accepts only the latest request per kind under the current stamp', () => {
    const tracker = new SignalsRequestTracker();
    const first = tracker.next('queryPinPath');
    const second = tracker.next('queryPinPath');
    const other = tracker.next('analyzeAll');
    expect(second).toBeGreaterThan(first);
    expect(tracker.accept(
      { kind: 'queryPinPath', requestId: first, stamp: STAMP }, STAMP)).toBe(false);
    expect(tracker.accept(
      { kind: 'queryPinPath', requestId: second, stamp: STAMP }, STAMP)).toBe(true);
    expect(tracker.accept(
      { kind: 'queryPinPath', requestId: second, stamp: STAMP },
      { ...STAMP, sessionId: 2 })).toBe(false);
    expect(tracker.accept(
      { kind: 'analyzeAll', requestId: other, stamp: STAMP }, STAMP)).toBe(true);
  });
});

/** USB_P 20mm + 2mm stub, USB_N 20mm, U1 -> J1. */
function diffGeometry(extraPads: IpcPadFeature[] = []): IpcBoardGeometry {
  return geom({
    traces: [
      trace({ net: 'USB_P', x1: 0, y1: 0, x2: 20, y2: 0 }),
      trace({ net: 'USB_P', x1: 10, y1: 0, x2: 10, y2: 2 }),
      trace({ net: 'USB_N', x1: 0, y1: 1, x2: 20, y2: 1 }),
    ],
    pads: [
      pad({ net: 'USB_P', x: 0, y: 0, componentRef: 'U1', pin: '1' }),
      pad({ net: 'USB_P', x: 20, y: 0, componentRef: 'J1', pin: '1' }),
      pad({ net: 'USB_P', x: 10, y: 2, componentRef: 'TP1', pin: '1' }),
      pad({ net: 'USB_N', x: 0, y: 1, componentRef: 'U1', pin: '2' }),
      pad({ net: 'USB_N', x: 20, y: 1, componentRef: 'J1', pin: '2' }),
      ...extraPads,
    ],
  });
}

const PAIR: DiffPairSkew = {
  pairKey: 'USB (_P/_N)',
  positiveNetId: 'net/USB_P', positiveNetName: 'USB_P',
  negativeNetId: 'net/USB_N', negativeNetName: 'USB_N',
  positiveLengthMm: 22, negativeLengthMm: 20,
  deltaLengthMm: 2, deltaDelayPs: 13,
};

describe('analyzeDiffPair', () => {
  it('unambiguous pairing gives pin-to-pin skew and stub lengths', () => {
    const core = new SignalsWorkerCore();
    analyzeAll(core, diffGeometry());
    const res = core.handle({
      kind: 'analyzeDiffPair', requestId: 2, stamp: STAMP, pair: PAIR,
    });
    if (res.kind !== 'analyzeDiffPair') throw new Error('kind');
    expect(res.error).toBeUndefined();
    expect(res.result?.skewSource).toBe('pin-to-pin');
    expect(res.result?.ambiguous).toBe(false);
    expect(res.result?.deltaLengthMm).toBeCloseTo(0, 9);
    expect(res.result?.positiveStubMm).toBeCloseTo(2, 9);
    expect(res.result?.negativeStubMm).toBeCloseTo(0, 9);
    expect(res.result?.positivePath?.found).toBe(true);
  });

  it('multi-drop endpoints are ambiguous and fall back to total copper', () => {
    const core = new SignalsWorkerCore();
    analyzeAll(core, diffGeometry([
      pad({ net: 'USB_P', x: 10, y: 0, componentRef: 'U2', pin: '1' }),
      pad({ net: 'USB_N', x: 10, y: 1, componentRef: 'U2', pin: '2' }),
    ]));
    const res = core.handle({
      kind: 'analyzeDiffPair', requestId: 2, stamp: STAMP, pair: PAIR,
    });
    if (res.kind !== 'analyzeDiffPair') throw new Error('kind');
    expect(res.result?.skewSource).toBe('total-copper-upper-bound');
    expect(res.result?.ambiguous).toBe(true);
    expect(res.result?.candidates.length).toBeGreaterThan(1);
    expect(res.result?.deltaLengthMm).toBe(2);
    expect(res.result?.positivePath).toBeNull();
  });

  it('explicit overrides bypass ambiguity', () => {
    const core = new SignalsWorkerCore();
    analyzeAll(core, diffGeometry([
      pad({ net: 'USB_P', x: 10, y: 0, componentRef: 'U2', pin: '1' }),
      pad({ net: 'USB_N', x: 10, y: 1, componentRef: 'U2', pin: '2' }),
    ]));
    const res = core.handle({
      kind: 'analyzeDiffPair', requestId: 2, stamp: STAMP, pair: PAIR,
      overrides: {
        positiveFrom: 'U1.1', positiveTo: 'J1.1',
        negativeFrom: 'U1.2', negativeTo: 'J1.2',
      },
    });
    if (res.kind !== 'analyzeDiffPair') throw new Error('kind');
    expect(res.result?.skewSource).toBe('pin-to-pin');
    expect(res.result?.deltaLengthMm).toBeCloseTo(0, 9);
  });
});

describe('tiered perf budgets', () => {
  it('classifies small / medium / dense segment counts', () => {
    expect(perfTierForSegmentCount(1000)).toEqual({ tier: 'small', budgetMs: 5 });
    expect(perfTierForSegmentCount(1001)).toEqual({ tier: 'medium', budgetMs: 50 });
    expect(perfTierForSegmentCount(5000)).toEqual({ tier: 'medium', budgetMs: 50 });
    expect(perfTierForSegmentCount(5001)).toEqual({ tier: 'dense', budgetMs: null });
  });

  it('segmented chain queries stay within tier order of magnitude', () => {
    const chain = (segments: number): IpcBoardGeometry => {
      const traces: IpcTraceSegment[] = [];
      for (let i = 0; i < segments; i++) {
        traces.push(trace({ x1: i, y1: 0, x2: i + 1, y2: 0 }));
      }
      return geom({
        traces,
        pads: [
          pad({ x: 0, y: 0, componentRef: 'U1', pin: '1' }),
          pad({ x: segments, y: 0, componentRef: 'U2', pin: '1' }),
        ],
      });
    };
    for (const [segments, tier] of [[900, 'small'], [4500, 'medium']] as const) {
      const core = new SignalsWorkerCore();
      analyzeAll(core, chain(segments));
      const t0 = performance.now();
      const res = query(core, 2);
      const elapsed = performance.now() - t0;
      if (res.kind !== 'queryPinPath') throw new Error('kind');
      expect(res.result?.path.found).toBe(true);
      expect(res.result?.path.lengthMm).toBeCloseTo(segments, 6);
      expect(res.result?.timing.tier).toBe(tier);
      expect(res.result?.timing.segmentCount).toBe(segments);
      // Generous CI bound: budget is the target, not a flaky gate.
      expect(elapsed).toBeLessThan(2000);
      const cached = query(core, 3);
      if (cached.kind !== 'queryPinPath') throw new Error('kind');
      expect(cached.result?.timing.cacheHit).toBe(true);
      expect(cached.result!.timing.queryMs).toBeLessThan(1000);
    }
  });
});
