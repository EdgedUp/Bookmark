import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { createTestcovWorkerClient } from '../plugins/testcov/testcovWorkerClient';
import { runTestCoverageAudit } from '../plugins/testcov/testCoverage';

const geometry = {
  unit: 'MILLIMETER', conductorLayers: ['TOP', 'BOTTOM'], layerSides: {},
  profileOutline: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
  boardBoundsMm: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
  traces: [], polygons: [], packages: [], netPins: {},
  components: [
    { refDes: 'U1', part: '', packageRef: 'QFN', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: null, x: 2, y: 5, rotationDeg: 0 },
    { refDes: 'U2', part: '', packageRef: 'QFN', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: null, x: 8, y: 5, rotationDeg: 0 },
  ],
  pads: [
    { layerName: 'TOP', net: 'SIG_A', x: 2, y: 5, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U1', pin: '1' },
    { layerName: 'TOP', net: 'SIG_A', x: 8, y: 5, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U2', pin: '1' },
  ],
  holes: [{
    name: 'h1', net: 'SIG_A', x: 5, y: 5, diameterMm: 0.3,
    padDiameterMm: 0.6, platingStatus: 'PLATED',
    fromLayer: 'TOP', toLayer: 'BOTTOM',
  }],
} as unknown as IpcBoardGeometry;

/** Minimal WorkerLike that runs the engine synchronously on post. */
function fakeWorkerFactory() {
  const listeners: Array<(ev: { data: unknown }) => void> = [];
  return () => ({
    postMessage(msg: { id: number; geometry: never; options: { removedRefDes?: string[] } }) {
      const { removedRefDes, ...rest } = msg.options;
      const result = runTestCoverageAudit(msg.geometry, {
        ...rest,
        removedRefDes: removedRefDes ? new Set(removedRefDes) : undefined,
      });
      for (const fn of listeners) fn({ data: { id: msg.id, stage: 'running' } });
      for (const fn of listeners) fn({ data: { id: msg.id, stage: 'done', result } });
    },
    terminate() { /* noop */ },
    addEventListener(type: string, fn: (ev: { data: unknown }) => void) {
      if (type === 'message') listeners.push(fn);
    },
  }) as unknown as Worker;
}

describe('Test coverage worker client', () => {
  it('runs through the worker protocol with stage progress', async () => {
    const client = createTestcovWorkerClient(fakeWorkerFactory());
    const stages: string[] = [];
    const r = await client.run(geometry, {}, (s) => stages.push(s));
    expect(r.stats.nets).toBe(1);
    expect(stages).toContain('running');
    client.dispose();
  });

  it('worker construction failure falls back to main thread', async () => {
    const client = createTestcovWorkerClient(() => { throw new Error('no worker'); });
    const r = await client.run(geometry, {});
    expect(r.stats.nets).toBe(1);
    client.dispose();
  });

  it('cancel rejects the in-flight run', async () => {
    const neverFactory = () => ({
      postMessage() { /* never replies */ },
      terminate() { /* noop */ },
      addEventListener() { /* noop */ },
    }) as unknown as Worker;
    const client = createTestcovWorkerClient(neverFactory);
    const pending = client.run(geometry, {});
    client.cancel();
    await expect(pending).rejects.toThrow(/cancel/i);
    client.dispose();
  });
});

describe('Test coverage worker failure policy', () => {
  it('engine error after running stage surfaces, no main-thread rerun', async () => {
    let runs = 0;
    const factory = () => {
      const listeners: Array<(ev: { data: unknown }) => void> = [];
      return {
        postMessage(msg: { id: number }) {
          runs++;
          for (const fn of listeners) fn({ data: { id: msg.id, stage: 'running' } });
          for (const fn of listeners) {
            fn({ data: { id: msg.id, stage: 'error', message: 'engine boom' } });
          }
        },
        terminate() { /* noop */ },
        addEventListener(type: string, fn: (ev: { data: unknown }) => void) {
          if (type === 'message') listeners.push(fn);
        },
      } as unknown as Worker;
    };
    const client = createTestcovWorkerClient(factory);
    await expect(client.run(geometry, {})).rejects.toThrow('engine boom');
    // Retry uses a fresh worker (not sticky main-thread fallback).
    await expect(client.run(geometry, {})).rejects.toThrow('engine boom');
    expect(runs).toBe(2);
    client.dispose();
  });
});

describe('Test coverage worker cancel token', () => {
  it('cancel during fallback yield does not resurrect on next run', async () => {
    const client = createTestcovWorkerClient(() => { throw new Error('no worker'); });
    const first = client.run(geometry, {});
    client.cancel();
    const second = client.run(geometry, {});
    await expect(first).rejects.toThrow(/cancel/i);
    await expect(second).resolves.toBeTruthy();
    client.dispose();
  });
});
