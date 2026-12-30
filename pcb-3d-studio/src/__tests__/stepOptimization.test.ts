import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelRef } from '@boardui/viewer';
import {
  STEP_DETAIL_STORAGE_KEY,
  loadStepDetailPreset,
  readStepOptimized,
  resolveStepTessellation,
  saveStepDetailPreset,
  stepCacheVersionForPreset,
  type OcctLike,
  type StepMeshData,
} from '../plugins/models/stepMesh';
import {
  estimateStepMeshesBytes,
  planStepMeshCacheEvictions,
  type StepMeshCacheAdapter,
} from '../plugins/models/stepMeshCache';
import {
  createFastStepLoader,
  stepMeshDataToPart,
  type StepLoadProgressEvent,
  type StepWorkerLike,
} from '../plugins/models/fastStepLoader';
import type { FastStepWorkerRequest, FastStepWorkerResponse } from '../plugins/models/fastStep.worker';

class MockStepWorker implements StepWorkerLike {
  onmessage: ((event: MessageEvent<FastStepWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly messages: FastStepWorkerRequest[] = [];
  terminated = false;

  postMessage(message: FastStepWorkerRequest): void {
    this.messages.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(response: FastStepWorkerResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<FastStepWorkerResponse>);
  }
}

function makeSampleMesh(color: [number, number, number] | null = [0.2, 0.5, 0.8]): StepMeshData {
  return {
    color,
    positions: new Float32Array([0, 0, 0, 0.001, 0, 0, 0, 0.002, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    index: new Uint32Array([0, 1, 2]),
    bounds: [0, 0, 0, 0.001, 0.002, 0],
  };
}

function makeRef(key: string): ModelRef {
  return { key, format: 'step', immutable: true };
}

function createMemoryCache(): StepMeshCacheAdapter & { store: Map<string, StepMeshData[]>; getCalls: string[] } {
  const store = new Map<string, StepMeshData[]>();
  const getCalls: string[] = [];
  return {
    store,
    getCalls,
    async get(key) {
      getCalls.push(key);
      return store.get(key) ?? null;
    },
    async put(key, meshes) {
      store.set(key, meshes);
    },
    async clear() {
      store.clear();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('STEP tessellation presets & storage', () => {
  it('uses adaptive bounding_box_ratio for fast/balanced/high and absolute 0.02 mm for ultra', () => {
    const sizes = [10 * 1024, 600 * 1024, 4 * 1024 * 1024, 12 * 1024 * 1024];

    for (const preset of ['fast', 'balanced', 'high'] as const) {
      const deflections = sizes.map((s) => resolveStepTessellation(s, preset));
      for (const p of deflections) {
        expect(p.linearUnit).toBe('millimeter');
        expect(p.linearDeflectionType).toBe('bounding_box_ratio');
        expect(p.linearDeflection).toBeGreaterThan(0);
      }
      // Larger files never get tighter (smaller) deflection than smaller files.
      for (let i = 1; i < deflections.length; i++) {
        expect(deflections[i].linearDeflection).toBeGreaterThanOrEqual(deflections[i - 1].linearDeflection);
      }
    }

    const ultraSmall = resolveStepTessellation(1000, 'ultra');
    const ultraLarge = resolveStepTessellation(50 * 1024 * 1024, 'ultra');
    expect(ultraSmall).toEqual({
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: 0.02,
      angularDeflection: 0.5,
    });
    expect(ultraLarge).toEqual(ultraSmall);
  });

  it('persists and loads STEP detail presets safely and versions cache keys per preset', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
    });

    expect(loadStepDetailPreset()).toBe('balanced');
    expect(saveStepDetailPreset('high')).toBe(true);
    expect(JSON.parse(data.get(STEP_DETAIL_STORAGE_KEY)!)).toEqual({ v: 1, data: 'high' });
    expect(loadStepDetailPreset()).toBe('high');

    data.set(STEP_DETAIL_STORAGE_KEY, 'invalid-preset');
    expect(loadStepDetailPreset()).toBe('balanced');

    expect(stepCacheVersionForPreset('fast')).not.toBe(stepCacheVersionForPreset('balanced'));
    expect(stepCacheVersionForPreset('ultra')).toContain('ultra');
  });
});

describe('readStepOptimized', () => {
  it('groups by brep face color, falls back to mesh.color, converts Z-up mm -> Y-up m, compacts vertices, and computes bounds', () => {
    const occt: OcctLike = {
      ReadStepFile: () => ({
        success: true,
        meshes: [
          {
            color: [0.1, 0.2, 0.3],
            attributes: {
              position: {
                // 5 vertices (v4 unused to confirm compaction/dedup)
                array: [
                  0, 0, 0,
                  10, 0, 0,
                  10, 20, 0,
                  0, 0, 30,
                  999, 999, 999,
                ],
              },
              normal: {
                array: [
                  0, 0, 1,
                  0, 0, 1,
                  0, 0, 1,
                  0, 1, 0,
                  1, 0, 0,
                ],
              },
            },
            index: { array: [0, 1, 2, 0, 1, 3] },
            brep_faces: [
              { first: 0, last: 0, color: [1, 0, 0] },
              { first: 1, last: 1 }, // falls back to mesh.color
            ],
          },
        ],
      }),
    };

    const meshes = readStepOptimized(occt, new Uint8Array([1, 2, 3]), resolveStepTessellation(3, 'balanced'));
    expect(meshes).toHaveLength(2);

    const red = meshes.find((m) => m.color?.[0] === 1)!;
    expect(red).toBeDefined();
    expect(red.positions.length).toBe(9); // 3 compacted vertices (unused v3 & v4 excluded)
    expect(red.index.length).toBe(3);
    // (10, 20, 0) mm -> (0.01, 0, -0.02) m
    expect(red.bounds[0]).toBeCloseTo(0);
    expect(red.bounds[1]).toBeCloseTo(0);
    expect(red.bounds[2]).toBeCloseTo(-0.02);
    expect(red.bounds[3]).toBeCloseTo(0.01);
    expect(red.bounds[4]).toBeCloseTo(0);
    expect(red.bounds[5]).toBeCloseTo(0);

    const fallback = meshes.find((m) => m.color?.[0] === 0.1)!;
    expect(fallback).toBeDefined();
    expect(fallback.positions.length).toBe(9);
    // (0, 0, 30) mm -> (0, 0.03, 0) m; normal (0, 1, 0) -> (0, 0, -1)
    expect(fallback.bounds[4]).toBeCloseTo(0.03);
    expect(fallback.normals[6]).toBeCloseTo(0);
    expect(fallback.normals[7]).toBeCloseTo(0);
    expect(fallback.normals[8]).toBeCloseTo(-1);

    const part = stepMeshDataToPart(fallback);
    expect(part.geometry.boundingBox).not.toBeNull();
    expect(part.geometry.boundingSphere).not.toBeNull();
    part.geometry.dispose();
    part.material.dispose();
  });

  it('returns empty normals array when source mesh lacks normals and throws on failure', () => {
    const noNormals: OcctLike = {
      ReadStepFile: () => ({
        success: true,
        meshes: [
          {
            attributes: { position: { array: [0, 0, 0, 1, 0, 0, 0, 1, 0] } },
            index: { array: [0, 1, 2] },
          },
        ],
      }),
    };
    const [mesh] = readStepOptimized(noNormals, new Uint8Array([1]), resolveStepTessellation(1, 'fast'));
    expect(mesh.normals.length).toBe(0);
    expect(mesh.color).toBeNull();

    const fail: OcctLike = { ReadStepFile: () => ({ success: false, meshes: [] }) };
    expect(() => readStepOptimized(fail, new Uint8Array([1]), resolveStepTessellation(1, 'fast'))).toThrow(
      /Not a readable STEP file/,
    );
  });
});

describe('stepMeshCache pure planning helpers', () => {
  it('estimates mesh byte sizes accurately', () => {
    const mesh = makeSampleMesh();
    expect(estimateStepMeshesBytes([mesh])).toBe(
      mesh.positions.byteLength + mesh.normals.byteLength + mesh.index.byteLength,
    );
  });

  it('plans LRU evictions to honor both entry count and total byte caps', () => {
    const entries = [
      { key: 'a', byteLength: 40, updatedAt: 10 },
      { key: 'b', byteLength: 40, updatedAt: 20 },
      { key: 'c', byteLength: 40, updatedAt: 30 },
      { key: 'd', byteLength: 40, updatedAt: 40 },
    ];
    expect(planStepMeshCacheEvictions(entries, 2, 1000)).toEqual(['a', 'b']);
    expect(planStepMeshCacheEvictions(entries, 10, 80)).toEqual(['a', 'b']);
    expect(planStepMeshCacheEvictions(entries, 10, 1000)).toEqual([]);
  });
});

describe('createFastStepLoader', () => {
  it('prewarms once, prioritizes vault/local over kicad, and spawns burst worker for high-priority waits', async () => {
    const workers: MockStepWorker[] = [];
    const loader = createFastStepLoader({
      cache: null,
      createWorker: () => {
        const w = new MockStepWorker();
        workers.push(w);
        return w;
      },
    });

    loader.prewarm();
    loader.prewarm(); // duplicate ignored
    expect(workers).toHaveLength(1);
    expect(workers[0].messages).toHaveLength(1);
    expect(workers[0].messages[0].type).toBe('prewarm');
    workers[0].emit({ type: 'prewarm-done', id: workers[0].messages[0].id });

    const pLow1 = loader.load(new ArrayBuffer(16), { ref: makeRef('kicad:res1'), signal: new AbortController().signal });
    const pLow2 = loader.load(new ArrayBuffer(16), { ref: makeRef('kicad:res2'), signal: new AbortController().signal });
    const pHigh = loader.load(new ArrayBuffer(16), { ref: makeRef('vault:u1:step'), signal: new AbortController().signal });

    // Primary runs kicad:res1, burst spawns immediately for vault:u1:step ahead of queued kicad:res2.
    expect(workers).toHaveLength(2);
    const primaryReq = workers[0].messages[1];
    const burstReq = workers[1].messages[0];
    expect(primaryReq.type).toBe('parse');
    expect(burstReq.type).toBe('parse');

    workers[1].emit({ type: 'result', id: burstReq.id, meshes: [makeSampleMesh([1, 0, 0])] });
    const highGeo = await pHigh;
    expect(highGeo.parts).toHaveLength(1);

    workers[0].emit({ type: 'result', id: primaryReq.id, meshes: [makeSampleMesh([0, 1, 0])] });
    await pLow1;

    const queuedLow2Req = workers[0].messages[2];
    expect(queuedLow2Req.type).toBe('parse');
    workers[0].emit({ type: 'result', id: queuedLow2Req.id, meshes: [makeSampleMesh([0, 0, 1])] });
    await pLow2;

    loader.dispose();
  });

  it('resets prewarm state on idle termination so prewarm respawns', async () => {
    vi.useFakeTimers();
    const workers: MockStepWorker[] = [];
    const loader = createFastStepLoader({
      cache: null,
      idleTimeout: 1_000,
      burstIdleTimeout: 1_000,
      createWorker: () => {
        const w = new MockStepWorker();
        workers.push(w);
        return w;
      },
    });
    loader.prewarm();
    expect(workers).toHaveLength(1);
    workers[0].emit({ type: 'prewarm-done', id: workers[0].messages[0].id });
    loader.prewarm(); // already warm: no-op
    expect(workers[0].messages).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(workers[0].terminated).toBe(true);

    // Stale prewarmed flag must not suppress a fresh prewarm.
    loader.prewarm();
    expect(workers).toHaveLength(2);
    expect(workers[1].messages[0].type).toBe('prewarm');
    workers[1].emit({ type: 'prewarm-done', id: workers[1].messages[0].id });
    loader.dispose();
  });

  it('removes aborted queued jobs without dispatching and reclaims stalled workers on high-priority wait', async () => {
    const workers: MockStepWorker[] = [];
    const loader = createFastStepLoader({
      cache: null,
      createWorker: () => {
        const w = new MockStepWorker();
        workers.push(w);
        return w;
      },
    });

    const ac1 = new AbortController();
    const ac2 = new AbortController();
    const p1 = loader.load(new ArrayBuffer(8), { ref: makeRef('kicad:slow'), signal: ac1.signal });
    const p2 = loader.load(new ArrayBuffer(8), { ref: makeRef('kicad:queued'), signal: ac2.signal });

    // Abort queued job before dispatch.
    ac2.abort();
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });

    // Abort active job on primary -> worker stays until a high-priority job needs immediate reclaim.
    ac1.abort();
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].terminated).toBe(false);

    const pHigh = loader.load(new ArrayBuffer(8), { ref: makeRef('local:urgent'), signal: new AbortController().signal });
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    const req = workers[1].messages[0];
    expect(req.type).toBe('parse');
    workers[1].emit({ type: 'result', id: req.id, meshes: [makeSampleMesh()] });
    const geo = await pHigh;
    expect(geo.parts).toHaveLength(1);
    expect(workers[1].messages).toHaveLength(1); // aborted kicad:queued was never dispatched

    loader.dispose();
  });

  it('deduplicates concurrent loads, bypasses worker on cache hit, and updates cacheVersion on setPreset', async () => {
    const workers: MockStepWorker[] = [];
    const cache = createMemoryCache();
    const events: StepLoadProgressEvent[] = [];
    const loader = createFastStepLoader({
      cache,
      preset: 'balanced',
      createWorker: () => {
        const w = new MockStepWorker();
        workers.push(w);
        return w;
      },
    });
    loader.subscribeProgress((ev) => events.push(ev));

    const pA = loader.load(new ArrayBuffer(12), { ref: makeRef('vault:same:step'), signal: new AbortController().signal });
    const pB = loader.load(new ArrayBuffer(12), { ref: makeRef('vault:same:step'), signal: new AbortController().signal });

    await vi.waitFor(() => expect(workers[0]?.messages.length).toBe(1));
    expect(workers[0].messages[0].type).toBe('parse');
    workers[0].emit({ type: 'result', id: workers[0].messages[0].id, meshes: [makeSampleMesh()] });

    const [geoA, geoB] = await Promise.all([pA, pB]);
    expect(geoA.parts).toHaveLength(1);
    expect(geoB.parts).toHaveLength(1);
    expect(geoA.parts[0].geometry).not.toBe(geoB.parts[0].geometry);

    // Wait for async cache put, then verify cache hit bypasses worker completely.
    await vi.waitFor(() => expect(cache.store.size).toBe(1));
    const geoCached = await loader.load(new ArrayBuffer(12), { ref: makeRef('vault:same:step'), signal: new AbortController().signal });
    expect(geoCached.parts).toHaveLength(1);
    expect(workers[0].messages).toHaveLength(1);
    expect(events.some((e) => e.stage === 'cache-hit')).toBe(true);

    expect(loader.getPreset()).toBe('balanced');
    expect(loader.cacheVersion).toBe(stepCacheVersionForPreset('balanced'));
    loader.setPreset('ultra');
    expect(loader.getPreset()).toBe('ultra');
    expect(loader.cacheVersion).toBe(stepCacheVersionForPreset('ultra'));

    loader.dispose();
  });
});
