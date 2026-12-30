import { afterEach, describe, expect, it, vi } from 'vitest';
import { yieldToMain } from '../utils/asyncTask';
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

  it('cancels stale board requests, terminates the deep stale queue, and replays the new board', async () => {
    const workers: FakeEventWorker[] = [];
    const client = createManagedWorker<{ tag: string }, { id: number; tag: string }>({
      createWorker: () => {
        const w = new FakeEventWorker();
        workers.push(w);
        return w;
      },
    });

    const stale = [1, 2, 3, 4].map((n) =>
      client.send({ tag: `A${n}` }, [], undefined, { boardId: 'board-A' }),
    );
    const reqA = workers[0].posted[0].message as { id: number };
    const pB = client.send({ tag: 'B' }, [], undefined, { boardId: 'board-B' });
    const reqB = workers[0].posted[4].message as { id: number };
    expect(workers[0].posted).toHaveLength(5);

    const cancelled = client.cancelBoard('board-A', 'Switched to board B');
    expect(cancelled).toBe(4);
    for (const p of stale) await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    // Queued stale work is actually stopped, not just promise-rejected:
    // the old worker is terminated and B is replayed on a fresh worker
    // under its original id.
    expect(workers[0].terminated).toBe(true);
    expect(workers).toHaveLength(2);
    expect(workers[1].posted).toEqual([{ message: { tag: 'B', id: reqB.id }, transfer: undefined }]);
    expect(client.activeCount).toBe(1);

    // Late response for board A on the dead worker is silently ignored.
    workers[0].emitMessage({ id: reqA.id, tag: 'stale-A' });
    expect(client.activeCount).toBe(1);

    workers[1].emitMessage({ id: reqB.id, tag: 'fresh-B' });
    await expect(pB).resolves.toEqual({ id: reqB.id, tag: 'fresh-B' });
    expect(client.activeCount).toBe(0);
    client.dispose();
  });

  it('rejects a duplicate pending explicit id without overwriting or posting', async () => {
    const worker = new FakeEventWorker();
    const client = createManagedWorker<{ n: number }, { id: number; n: number }>({
      createWorker: () => worker,
    });
    const p1 = client.send({ n: 1 }, [], undefined, { id: 7 });
    await expect(client.send({ n: 2 }, [], undefined, { id: 7 })).rejects.toThrow(
      'Duplicate worker request id 7',
    );
    expect(worker.posted).toHaveLength(1);
    expect(client.activeCount).toBe(1);
    worker.emitMessage({ id: 7, n: 1 });
    await expect(p1).resolves.toEqual({ id: 7, n: 1 });
    // Reuse after settle is allowed (e.g. DRC missing-geometry retry).
    const p2 = client.send({ n: 3 }, [], undefined, { id: 7 });
    worker.emitMessage({ id: 7, n: 3 });
    await expect(p2).resolves.toEqual({ id: 7, n: 3 });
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

  it('signalsWorkerClient dispose is terminal: no local fulfillment, no respawn', async () => {
    const workers: FakeEventWorker[] = [];
    const client = createSignalsWorkerClient(() => {
      const w = new FakeEventWorker();
      workers.push(w);
      return w as unknown as Worker;
    });
    const build = (requestId: number) => ({
      kind: 'analyzeAll' as const,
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
    });
    const inFlight = client.send(build);
    expect(workers).toHaveLength(1);
    client.dispose();
    // In-flight request resolves null instead of running the heavy local
    // core after dispose.
    await expect(inFlight).resolves.toBeNull();
    expect(workers[0].terminated).toBe(true);
    // Subsequent sends stay terminal and never respawn a worker.
    await expect(client.send(build)).resolves.toBeNull();
    expect(workers).toHaveLength(1);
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

    // Board switch terminates the worker so queued stale builds stop.
    expect(workers[0].terminated).toBe(true);
    // Late response for board-1 is silently ignored.
    workers[0].emitMessage({ id: req1.id, parts: [] });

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

  it('connectivity effect cleanup cancels the stale board build; file:// copy is truthful', async () => {
    const { readFileSync } = await import('node:fs');
    const panel = readFileSync(
      new URL('../plugins/connectivity/ConnectivityPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(panel).toContain('cancelBoard(');
    expect(panel).toContain('Connectivity build superseded');
    expect(panel).toContain('return cleanupEffect;');
    const notice = readFileSync(
      new URL('../components/FileProtocolNotice.tsx', import.meta.url),
      'utf8',
    );
    expect(notice).toContain('Board loading is unavailable over file://');
    expect(notice).not.toContain('Running on main thread');
    const docs = readFileSync(new URL('../../../docs/WORKER_LIFECYCLE.md', import.meta.url), 'utf8');
    expect(docs).toContain('no main-thread board-load fallback');
    expect(docs).not.toContain('createChunkYielder');
    expect(docs).not.toContain('UI never freezes');
    const procedural = readFileSync(
      new URL('../plugins/models/proceduralPackages.ts', import.meta.url),
      'utf8',
    );
    expect(procedural).toContain('if (isAbortError(err)) throw err;');
  });

  it('yieldToMain yields cleanly', async () => {
    await yieldToMain();
  });
});
