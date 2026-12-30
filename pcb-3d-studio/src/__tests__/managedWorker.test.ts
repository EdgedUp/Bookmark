import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChunkYielder, yieldToMain } from '../utils/asyncTask';
import { createManagedWorker, type WorkerLike } from '../utils/managedWorker';
import {
  disposeProceduralWorker,
  hasActiveProceduralWorker,
  PROCEDURAL_WORKER_IDLE_MS,
  setProceduralWorkerBoardId,
  setProceduralWorkerFactory,
} from '../plugins/models/proceduralPackages';
import { createSignalsWorkerClient } from '../plugins/signals/signalsWorkerClient';

class FakeEventWorker implements WorkerLike {
  readonly posted: Array<{ message: unknown; transfer?: Transferable[] }> = [];
  terminated = false;
  private listeners = new Map<string, Array<(ev: any) => void>>();

  addEventListener(type: string, listener: (ev: any) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  postMessage(message: unknown, transfer?: Transferable[]): void {
    this.posted.push({ message, transfer });
  }

  terminate(): void {
    this.terminated = true;
  }

  emitMessage(data: unknown): void {
    for (const fn of this.listeners.get('message') ?? []) fn({ data });
  }

  emitError(message = 'boom'): void {
    for (const fn of this.listeners.get('error') ?? []) fn({ message });
  }

  emitMessageError(): void {
    for (const fn of this.listeners.get('messageerror') ?? []) fn({});
  }
}

class FakePropertyWorker implements WorkerLike {
  readonly posted: unknown[] = [];
  terminated = false;
  onmessage: ((ev: MessageEvent<any>) => void) | null = null;
  onerror: ((ev: { message?: string; preventDefault?: () => void }) => void) | null = null;

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }
}

afterEach(() => {
  vi.useRealTimers();
  setProceduralWorkerFactory(null);
  disposeProceduralWorker();
});

describe('createManagedWorker', () => {
  it('routes progress, resolves results, and rejects declared error messages', async () => {
    const worker = new FakeEventWorker();
    const stages: string[] = [];
    const client = createManagedWorker<{ kind: string }, { id: number; type: string; stage?: string; value?: number; error?: string }>({
      createWorker: () => worker,
      isProgress: (msg) => msg.type === 'stage',
      isError: (msg) => (msg.type === 'error' ? msg.error ?? 'failed' : null),
    });

    const p1 = client.send({ kind: 'ok' }, [], (msg) => {
      if (msg.stage) stages.push(msg.stage);
    });
    const req1 = worker.posted[0].message as { id: number };
    worker.emitMessage({ id: req1.id, type: 'stage', stage: 'parsing' });
    worker.emitMessage({ id: req1.id, type: 'done', value: 42 });
    await expect(p1).resolves.toEqual({ id: req1.id, type: 'done', value: 42 });
    expect(stages).toEqual(['parsing']);

    const p2 = client.send({ kind: 'bad' });
    const req2 = worker.posted[1].message as { id: number };
    worker.emitMessage({ id: req2.id, type: 'error', error: 'bad input' });
    await expect(p2).rejects.toThrow('bad input');
    expect(client.activeCount).toBe(0);
    client.dispose();
  });

  it('rejects pending requests on crash (error and messageerror), notifies onCrash, and respawns', async () => {
    const workers: FakeEventWorker[] = [];
    const crashes: string[] = [];
    const client = createManagedWorker<{ n: number }, { id: number; ok?: boolean }>({
      createWorker: () => {
        const w = new FakeEventWorker();
        workers.push(w);
        return w;
      },
      onCrash: (err) => crashes.push(err.message),
    });

    const p1 = client.send({ n: 1 });
    workers[0].emitError('worker exploded');
    await expect(p1).rejects.toThrow('worker exploded');
    expect(workers[0].terminated).toBe(true);
    expect(client.hasWorker).toBe(false);
    expect(crashes).toEqual(['worker exploded']);

    // Respawns cleanly after crash; handles messageerror too.
    const p2 = client.send({ n: 2 });
    expect(workers).toHaveLength(2);
    workers[1].emitMessageError();
    await expect(p2).rejects.toThrow('Worker serialization error');
    expect(workers[1].terminated).toBe(true);
    expect(crashes).toEqual(['worker exploded', 'Worker serialization error']);

    const p3 = client.send({ n: 3 });
    expect(workers).toHaveLength(3);
    const req3 = workers[2].posted[0].message as { id: number };
    workers[2].emitMessage({ id: req3.id, ok: true });
    await expect(p3).resolves.toEqual({ id: req3.id, ok: true });
    client.dispose();
  });

  it('cancels stale board requests without disturbing the new board (ignores late board A response)', async () => {
    const worker = new FakeEventWorker();
    const client = createManagedWorker<{ tag: string }, { id: number; tag: string }>({
      createWorker: () => worker,
    });

    const pA = client.send({ tag: 'A' }, [], undefined, { boardId: 'board-A' });
    const reqA = worker.posted[0].message as { id: number };

    const pB = client.send({ tag: 'B' }, [], undefined, { boardId: 'board-B' });
    const reqB = worker.posted[1].message as { id: number };

    const cancelled = client.cancelBoard('board-A', 'Switched to board B');
    expect(cancelled).toBe(1);
    await expect(pA).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminated).toBe(false);
    expect(client.activeCount).toBe(1);

    // Late response for board A arrives after board B loaded and is silently ignored.
    worker.emitMessage({ id: reqA.id, tag: 'stale-A' });
    expect(client.activeCount).toBe(1);

    worker.emitMessage({ id: reqB.id, tag: 'fresh-B' });
    await expect(pB).resolves.toEqual({ id: reqB.id, tag: 'fresh-B' });
    expect(client.activeCount).toBe(0);
    client.dispose();
  });

  it('terminates worker after idleTimeoutMs with no pending requests and lazily respawns', async () => {
    vi.useFakeTimers();
    const workers: FakeEventWorker[] = [];
    let idleCalls = 0;
    const client = createManagedWorker<{ n: number }, { id: number; done: boolean }>({
      createWorker: () => {
        const w = new FakeEventWorker();
        workers.push(w);
        return w;
      },
      idleTimeoutMs: 60_000,
      onIdleTerminate: () => {
        idleCalls += 1;
      },
    });

    const p1 = client.send({ n: 1 });
    // Still pending — idle timer must NOT terminate the worker.
    await vi.advanceTimersByTimeAsync(120_000);
    expect(workers[0].terminated).toBe(false);
    expect(idleCalls).toBe(0);

    const req1 = workers[0].posted[0].message as { id: number };
    workers[0].emitMessage({ id: req1.id, done: true });
    await expect(p1).resolves.toEqual({ id: req1.id, done: true });

    await vi.advanceTimersByTimeAsync(59_999);
    expect(workers[0].terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminated).toBe(true);
    expect(client.hasWorker).toBe(false);
    expect(idleCalls).toBe(1);

    // Lazy respawn on next request.
    const p2 = client.send({ n: 2 });
    expect(workers).toHaveLength(2);
    const req2 = workers[1].posted[0].message as { id: number };
    workers[1].emitMessage({ id: req2.id, done: true });
    await expect(p2).resolves.toEqual({ id: req2.id, done: true });
    client.dispose();
  });

  it('supports custom idField and minimal onmessage/onerror WorkerLike mocks', async () => {
    const worker = new FakePropertyWorker();
    const client = createManagedWorker<{ q: string }, { requestId: number; q: string }>({
      createWorker: () => worker,
      idField: 'requestId',
    });

    const p = client.send({ q: 'hello' });
    const sent = worker.posted[0] as { requestId: number; q: string };
    expect(sent.requestId).toBe(1);
    worker.onmessage?.({ data: { requestId: sent.requestId, q: 'world' } } as MessageEvent);
    await expect(p).resolves.toEqual({ requestId: 1, q: 'world' });

    const pErr = client.send({ q: 'fail' });
    worker.onerror?.({ message: 'prop worker failed' });
    await expect(pErr).rejects.toThrow('prop worker failed');
    expect(worker.terminated).toBe(true);
    client.dispose();
  });

  it('signalsWorkerClient falls back to local core after worker crash', async () => {
    const worker = new FakeEventWorker();
    const client = createSignalsWorkerClient(() => worker as unknown as Worker);

    const p = client.send((requestId) => ({
      kind: 'analyzeAll',
      requestId,
      stamp: { sessionId: 1, contentHash: 'h', geometryVersion: 1 },
      ipcGeometry: {
        unit: 'MILLIMETER',
        conductorLayers: ['TOP'],
        layerSides: { TOP: 'TOP' },
        profileOutline: [],
        boardBoundsMm: null,
        traces: [],
        pads: [],
        holes: [],
        polygons: [],
        components: [],
        packages: [],
        netPins: {},
      },
      ipcStackup: null,
      nets: [],
      pins: [],
      options: { defaultCopperOz: 1, defaultEr: 4.2, temperatureC: 25 },
    }));
    worker.emitError('signals worker crashed');
    const res = await p;
    expect(worker.terminated).toBe(true);
    expect(res).toMatchObject({ kind: 'analyzeAll' });
    client.dispose();
  });

  it('proceduralPackages worker supports dispose, board-change cancellation, and 60s idle termination', async () => {
    vi.useFakeTimers();
    const workers: FakeEventWorker[] = [];
    setProceduralWorkerFactory(() => {
      const w = new FakeEventWorker();
      workers.push(w);
      return w;
    });
    const { buildProceduralInWorker, classifyPackage } = await import('../plugins/models/proceduralPackages');
    const spec = classifyPackage('0603', 'R1', 'R1', 2);

    setProceduralWorkerBoardId('board-1');
    const p1 = buildProceduralInWorker(spec, 'high')!;
    expect(workers).toHaveLength(1);
    expect(hasActiveProceduralWorker()).toBe(true);
    const req1 = workers[0].posted[0].message as { id: number };

    // Switching boards cancels board-1's in-flight request with AbortError.
    const cancelled = setProceduralWorkerBoardId('board-2');
    expect(cancelled).toBe(1);
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });

    // Late response for board-1 is silently ignored.
    workers[0].emitMessage({ id: req1.id, parts: [] });

    // After 60s idle timeout with no active requests, worker terminates automatically.
    await vi.advanceTimersByTimeAsync(PROCEDURAL_WORKER_IDLE_MS);
    expect(workers[0].terminated).toBe(true);
    expect(hasActiveProceduralWorker()).toBe(false);

    // Respawn then dispose terminates immediately.
    const p2 = buildProceduralInWorker(spec, 'high')!;
    expect(workers).toHaveLength(2);
    disposeProceduralWorker();
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[1].terminated).toBe(true);
  });

  it('yieldToMain and createChunkYielder yield cleanly on budget', async () => {
    await yieldToMain();
    const maybeYield = createChunkYielder(0);
    await maybeYield();
    const skipYield = createChunkYielder(60_000);
    await skipYield();
  });
});
