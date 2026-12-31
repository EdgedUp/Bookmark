import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { createEmcWorkerClient } from '../plugins/emc/emcWorkerClient';
import { runEmcStitchingAudit } from '../plugins/emc/emcStitching';

const geometry = {
  unit: 'MILLIMETER', conductorLayers: ['TOP', 'BOTTOM'], layerSides: {},
  profileOutline: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
  boardBoundsMm: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
  traces: [], polygons: [], pads: [], components: [], packages: [], netPins: {},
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
    postMessage(msg: { id: number; geometry: never; stackup: never; options: { removedRefDes?: string[] } }) {
      const { removedRefDes, ...rest } = msg.options;
      const result = runEmcStitchingAudit(msg.geometry, msg.stackup, {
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

describe('EMC worker client', () => {
  it('runs through the worker protocol with stage progress', async () => {
    const client = createEmcWorkerClient(fakeWorkerFactory());
    const stages: string[] = [];
    const r = await client.run(geometry, null, {}, (s) => stages.push(s));
    expect(r.stats.signalVias).toBe(1);
    expect(stages).toContain('running');
    client.dispose();
  });

  it('worker construction failure falls back to main thread', async () => {
    const client = createEmcWorkerClient(() => { throw new Error('no worker'); });
    const r = await client.run(geometry, null, {});
    expect(r.stats.signalVias).toBe(1);
    client.dispose();
  });

  it('cancel rejects the in-flight run', async () => {
    const neverFactory = () => ({
      postMessage() { /* never replies */ },
      terminate() { /* noop */ },
      addEventListener() { /* noop */ },
    }) as unknown as Worker;
    const client = createEmcWorkerClient(neverFactory);
    const pending = client.run(geometry, null, {});
    client.cancel();
    await expect(pending).rejects.toThrow(/cancel/i);
    client.dispose();
  });
});

describe('EMC worker failure policy', () => {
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
    const client = createEmcWorkerClient(factory);
    await expect(client.run(geometry, null, {})).rejects.toThrow('engine boom');
    // Retry uses a fresh worker (not sticky main-thread fallback).
    await expect(client.run(geometry, null, {})).rejects.toThrow('engine boom');
    expect(runs).toBe(2);
    client.dispose();
  });
});
