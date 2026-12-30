import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  LinearSRGBColorSpace,
  MeshStandardMaterial,
  Sphere,
  Vector3,
} from 'three';
import type { ModelGeometry, ModelLoader, ModelPart, ModelRef } from '@boardui/viewer';
import type { FastStepWorkerRequest, FastStepWorkerResponse } from './fastStep.worker';
import {
  resolveStepTessellation,
  stepCacheVersionForPreset,
  type StepDetailPreset,
  type StepMeshData,
  type StepTessellationParams,
} from './stepMesh';
import { defaultStepMeshCache, type StepMeshCacheAdapter } from './stepMeshCache';
import { createManagedWorker, type ManagedWorkerClient } from '../../utils/managedWorker';

const DEFAULT_COLOR = new Color(0.6, 0.6, 0.6);
const DEFAULT_IDLE_TIMEOUT = 300_000;
const DEFAULT_BURST_IDLE_TIMEOUT = 30_000;

export type StepLoadStage =
  | 'queued'
  | 'cache-hit'
  | 'init-wasm'
  | 'tessellating'
  | 'done'
  | 'error';

export interface StepLoadProgressEvent {
  key: string;
  stage: StepLoadStage;
  preset: StepDetailPreset;
  ms?: number;
  error?: string;
}

export interface StepWorkerLike {
  postMessage(message: FastStepWorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<FastStepWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface FastStepLoaderOptions {
  preset?: StepDetailPreset;
  idleTimeout?: number;
  burstIdleTimeout?: number;
  createWorker?: () => StepWorkerLike;
  cache?: StepMeshCacheAdapter | null;
}

export interface FastStepLoader extends ModelLoader {
  prewarm(): void;
  getPreset(): StepDetailPreset;
  setPreset(preset: StepDetailPreset): void;
  subscribeProgress(listener: (event: StepLoadProgressEvent) => void): () => void;
  dispose(): void;
}

interface Waiter {
  resolve: (meshes: StepMeshData[]) => void;
  reject: (error: Error) => void;
  signal: AbortSignal;
  onAbort: () => void;
}

interface StepJob {
  cacheKey: string;
  refKey: string;
  preset: StepDetailPreset;
  priority: number;
  data: ArrayBuffer;
  params: StepTessellationParams;
  startedAt: number;
  waiters: Set<Waiter>;
  slot: WorkerSlot | null;
  queued: boolean;
  settled: boolean;
}

type FastStepRequestPayload =
  | { type: 'prewarm' }
  | { type: 'parse'; data: ArrayBuffer; params: StepTessellationParams };

interface WorkerSlot {
  name: 'primary' | 'burst';
  idleTimeout: number;
  client: ManagedWorkerClient<FastStepRequestPayload, FastStepWorkerResponse>;
  currentJob: StepJob | null;
  currentId: number;
  prewarmingId: number | null;
  prewarmed: boolean;
}

function makeAbortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  const err = new Error(typeof signal.reason === 'string' ? signal.reason : 'STEP load aborted');
  err.name = 'AbortError';
  return err;
}

export function stepMeshDataToPart(mesh: StepMeshData): ModelPart {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  if (mesh.normals.length > 0) {
    geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  } else {
    geometry.computeVertexNormals();
  }
  geometry.setIndex(new BufferAttribute(mesh.index, 1));
  const b = mesh.bounds;
  if (
    b &&
    b.length === 6 &&
    Number.isFinite(b[0]) &&
    Number.isFinite(b[3])
  ) {
    const box = new Box3(new Vector3(b[0], b[1], b[2]), new Vector3(b[3], b[4], b[5]));
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new Sphere());
  }
  const color = mesh.color
    ? new Color().setRGB(mesh.color[0], mesh.color[1], mesh.color[2], LinearSRGBColorSpace)
    : DEFAULT_COLOR.clone();
  return {
    geometry,
    material: new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0 }),
  };
}

function cloneMeshesForWaiter(meshes: StepMeshData[]): StepMeshData[] {
  return meshes.map((m) => ({
    color: m.color ? [m.color[0], m.color[1], m.color[2]] : null,
    positions: m.positions.slice(),
    normals: m.normals.slice(),
    index: m.index.slice(),
    bounds: [...m.bounds] as [number, number, number, number, number, number],
  }));
}

function priorityForRef(ref: ModelRef): number {
  return ref.key.startsWith('vault:') || ref.key.startsWith('local:') ? 10 : 1;
}

/**
 * Optimized STEP loader with adaptive deflection presets, priority scheduling
 * (vault/local ahead of KiCad), true AbortSignal cancellation, concurrent-key
 * deduplication, persistent IndexedDB mesh cache, warm persistent primary worker,
 * and an on-demand burst worker for high-priority user models.
 */
export function createFastStepLoader(options: FastStepLoaderOptions = {}): FastStepLoader {
  let activePreset: StepDetailPreset = options.preset ?? 'balanced';
  const idleTimeout = options.idleTimeout ?? DEFAULT_IDLE_TIMEOUT;
  const burstIdleTimeout = options.burstIdleTimeout ?? DEFAULT_BURST_IDLE_TIMEOUT;
  const cache = options.cache === undefined ? defaultStepMeshCache : options.cache;
  const createWorker =
    options.createWorker ??
    (() =>
      new Worker(new URL('./fastStep.worker.ts', import.meta.url), {
        type: 'module',
        name: 'pcb3d-fast-step',
      }) as unknown as StepWorkerLike);

  const listeners = new Set<(event: StepLoadProgressEvent) => void>();
  const inflight = new Map<string, StepJob>();
  const queue: StepJob[] = [];
  let nextId = 1;
  let disposed = false;

  const makeSlot = (name: 'primary' | 'burst', slotIdleTimeout: number): WorkerSlot => {
    const slot: WorkerSlot = {
      name,
      idleTimeout: slotIdleTimeout,
      client: createManagedWorker<FastStepRequestPayload, FastStepWorkerResponse>({
        createWorker,
        idleTimeoutMs: slotIdleTimeout,
        onIdleTerminate: () => {
          // Idle termination drops the warm WASM instance; without this
          // reset prewarm() would no-op forever on a stale prewarmed flag.
          slot.prewarmed = false;
          slot.prewarmingId = null;
        },
        preventErrorDefault: true,
        isProgress: (data) => data.type === 'stage',
        isError: (data) => (data.type === 'error' ? data.error : null),
        onResult: (data, id) => {
          if (data.type === 'prewarm-done' && slot.prewarmingId === id) {
            slot.prewarmingId = null;
            slot.prewarmed = true;
            pump();
            return;
          }
          const job = slot.currentJob;
          if (!job || slot.currentId !== id) return;
          slot.currentJob = null;
          slot.currentId = 0;
          job.slot = null;
          if (data.type === 'error') {
            failJob(job, new Error(data.error));
          } else if (data.type === 'result') {
            resolveJob(job, data.meshes);
          }
          pump();
        },
        onCrash: (err) => {
          const job = slot.currentJob;
          slot.currentJob = null;
          slot.currentId = 0;
          slot.prewarmingId = null;
          slot.prewarmed = false;
          if (job) {
            job.slot = null;
            if (!job.settled) {
              if (job.waiters.size === 0) finishJobCancel(job);
              else failJob(job, new Error(err.message || 'The STEP worker failed'));
            }
          }
          pump();
        },
      }),
      currentJob: null,
      currentId: 0,
      prewarmingId: null,
      prewarmed: false,
    };
    return slot;
  };

  const primary = makeSlot('primary', idleTimeout);
  const burst = makeSlot('burst', burstIdleTimeout);

  const emit = (event: StepLoadProgressEvent) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // ignore listener error
      }
    }
  };

  const terminateSlot = (slot: WorkerSlot, failCurrentWith?: Error) => {
    const job = slot.currentJob;
    slot.currentJob = null;
    slot.currentId = 0;
    slot.prewarmingId = null;
    slot.prewarmed = false;
    slot.client.cancelAll(failCurrentWith?.message || 'STEP worker terminated');
    if (job) {
      job.slot = null;
      if (!job.settled) {
        if (job.waiters.size === 0) {
          finishJobCancel(job);
        } else if (failCurrentWith) {
          failJob(job, failCurrentWith);
        }
      }
    }
  };

  const detachWaiter = (job: StepJob, waiter: Waiter) => {
    waiter.signal.removeEventListener('abort', waiter.onAbort);
    job.waiters.delete(waiter);
  };

  const finishJobCancel = (job: StepJob) => {
    if (job.settled) return;
    job.settled = true;
    if (inflight.get(job.cacheKey) === job) inflight.delete(job.cacheKey);
    if (job.queued) {
      job.queued = false;
      const idx = queue.indexOf(job);
      if (idx >= 0) queue.splice(idx, 1);
    }
  };

  const failJob = (job: StepJob, error: Error) => {
    if (job.settled) return;
    job.settled = true;
    if (inflight.get(job.cacheKey) === job) inflight.delete(job.cacheKey);
    if (job.queued) {
      job.queued = false;
      const idx = queue.indexOf(job);
      if (idx >= 0) queue.splice(idx, 1);
    }
    emit({ key: job.refKey, stage: 'error', preset: job.preset, error: error.message });
    const waiters = [...job.waiters];
    for (const waiter of waiters) {
      detachWaiter(job, waiter);
      waiter.reject(error);
    }
  };

  const resolveJob = (job: StepJob, meshes: StepMeshData[]) => {
    if (job.settled) return;
    job.settled = true;
    if (inflight.get(job.cacheKey) === job) inflight.delete(job.cacheKey);
    emit({
      key: job.refKey,
      stage: 'done',
      preset: job.preset,
      ms: Math.round(performance.now() - job.startedAt),
    });
    const waiters = [...job.waiters];
    waiters.forEach((waiter, idx) => {
      detachWaiter(job, waiter);
      waiter.resolve(idx === 0 ? meshes : cloneMeshesForWaiter(meshes));
    });
    if (cache && meshes.length > 0) {
      // Cache persists copies asynchronously; callers hold their own buffers.
      void cache.put(job.cacheKey, cloneMeshesForWaiter(meshes)).catch(() => {});
    }
  };

  const sortQueue = () => {
    queue.sort((a, b) => b.priority - a.priority || a.startedAt - b.startedAt);
  };

  const dispatchToSlot = (slot: WorkerSlot, job: StepJob) => {
    job.queued = false;
    job.slot = slot;
    slot.currentJob = job;
    const id = nextId++;
    slot.currentId = id;
    void slot.client
      .send(
        { type: 'parse', data: job.data, params: job.params },
        [job.data],
        (data) => {
          if (data.type === 'stage' && slot.currentJob === job && slot.currentId === id) {
            emit({ key: job.refKey, stage: data.stage, preset: job.preset });
          }
        },
        { id },
      )
      .then((data) => {
        if (slot.currentJob !== job || slot.currentId !== id) return;
        slot.currentJob = null;
        slot.currentId = 0;
        job.slot = null;
        if (data.type === 'result') {
          resolveJob(job, data.meshes);
        }
        pump();
      })
      .catch((err) => {
        if (slot.currentJob !== job || slot.currentId !== id) return;
        slot.currentJob = null;
        slot.currentId = 0;
        job.slot = null;
        if (!job.settled) {
          if (job.waiters.size === 0) finishJobCancel(job);
          else failJob(job, err instanceof Error ? err : new Error(String(err)));
        }
        pump();
      });
  };

  const pump = () => {
    if (disposed || queue.length === 0) return;
    sortQueue();

    // If a worker is stuck on an abandoned job while a high-priority job waits, reclaim immediately.
    if (queue[0] && queue[0].priority >= 10) {
      for (const slot of [primary, burst]) {
        if (slot.currentJob && slot.currentJob.waiters.size === 0) {
          terminateSlot(slot);
        }
      }
    }

    if (!primary.currentJob && primary.prewarmingId === null && queue.length > 0) {
      const next = queue.shift()!;
      dispatchToSlot(primary, next);
    }

    // Spawn at most one burst worker when a high-priority user model is blocked behind primary.
    if (
      queue.length > 0 &&
      queue[0].priority >= 10 &&
      primary.currentJob &&
      !burst.currentJob &&
      burst.prewarmingId === null
    ) {
      const next = queue.shift()!;
      dispatchToSlot(burst, next);
    }
  };

  const enqueue = (job: StepJob) => {
    job.queued = true;
    queue.push(job);
    emit({ key: job.refKey, stage: 'queued', preset: job.preset });
    pump();
  };

  const loader: FastStepLoader = {
    get cacheVersion() {
      return stepCacheVersionForPreset(activePreset);
    },
    getPreset() {
      return activePreset;
    },
    setPreset(preset: StepDetailPreset) {
      activePreset = preset;
    },
    subscribeProgress(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    prewarm() {
      if (disposed || primary.currentJob || primary.prewarmed || primary.prewarmingId !== null) return;
      const id = nextId++;
      primary.prewarmingId = id;
      void primary.client
        .send({ type: 'prewarm' }, [], undefined, { id })
        .then((data) => {
          if (data.type === 'prewarm-done' && primary.prewarmingId === id) {
            primary.prewarmingId = null;
            primary.prewarmed = true;
            pump();
          }
        })
        .catch(() => {
          if (primary.prewarmingId === id) {
            primary.prewarmingId = null;
            pump();
          }
        });
    },
    dispose() {
      disposed = true;
      const err = new Error('The STEP loader was disposed');
      terminateSlot(primary, err);
      terminateSlot(burst, err);
      primary.client.dispose();
      burst.client.dispose();
      while (queue.length > 0) {
        const job = queue.shift()!;
        failJob(job, err);
      }
      inflight.clear();
      listeners.clear();
    },
    async load(data: ArrayBuffer, { ref, signal }): Promise<ModelGeometry> {
      signal.throwIfAborted();
      if (disposed) throw new Error('The STEP loader was disposed');
      const preset = activePreset;
      const cacheKey = `${ref.key}@${stepCacheVersionForPreset(preset)}`;
      const priority = priorityForRef(ref);

      // 1. Check in-flight deduplicated job first.
      const existing = inflight.get(cacheKey);
      if (existing && !existing.settled) {
        if (priority > existing.priority) existing.priority = priority;
        const meshes = await new Promise<StepMeshData[]>((resolve, reject) => {
          const waiter: Waiter = {
            resolve,
            reject,
            signal,
            onAbort: () => {
              detachWaiter(existing, waiter);
              reject(makeAbortError(signal));
              if (existing.waiters.size === 0) {
                if (existing.queued) finishJobCancel(existing);
                else if (existing.slot && queue.some((q) => q.priority >= 10)) {
                  terminateSlot(existing.slot);
                  pump();
                }
              }
            },
          };
          existing.waiters.add(waiter);
          signal.addEventListener('abort', waiter.onAbort, { once: true });
        });
        return { parts: meshes.map(stepMeshDataToPart) };
      }

      // 2. Check persistent IndexedDB mesh cache before spawning WASM work.
      if (cache) {
        const cached = await cache.get(cacheKey).catch(() => null);
        signal.throwIfAborted();
        if (cached && cached.length > 0) {
          emit({ key: ref.key, stage: 'cache-hit', preset, ms: 0 });
          return { parts: cached.map(stepMeshDataToPart) };
        }
      }

      // 3. Re-check in-flight map after async cache lookup to preserve dedup.
      const racing = inflight.get(cacheKey);
      if (racing && !racing.settled) {
        if (priority > racing.priority) racing.priority = priority;
        const meshes = await new Promise<StepMeshData[]>((resolve, reject) => {
          const waiter: Waiter = {
            resolve,
            reject,
            signal,
            onAbort: () => {
              detachWaiter(racing, waiter);
              reject(makeAbortError(signal));
              if (racing.waiters.size === 0) {
                if (racing.queued) finishJobCancel(racing);
                else if (racing.slot && queue.some((q) => q.priority >= 10)) {
                  terminateSlot(racing.slot);
                  pump();
                }
              }
            },
          };
          racing.waiters.add(waiter);
          signal.addEventListener('abort', waiter.onAbort, { once: true });
        });
        return { parts: meshes.map(stepMeshDataToPart) };
      }

      // 4. Create and schedule a new prioritized worker job.
      const job: StepJob = {
        cacheKey,
        refKey: ref.key,
        preset,
        priority,
        data,
        params: resolveStepTessellation(data.byteLength, preset),
        startedAt: performance.now(),
        waiters: new Set(),
        slot: null,
        queued: false,
        settled: false,
      };
      inflight.set(cacheKey, job);

      const meshes = await new Promise<StepMeshData[]>((resolve, reject) => {
        const waiter: Waiter = {
          resolve,
          reject,
          signal,
          onAbort: () => {
            detachWaiter(job, waiter);
            reject(makeAbortError(signal));
            if (job.waiters.size === 0) {
              if (job.queued) {
                finishJobCancel(job);
              } else if (job.slot && queue.some((q) => q.priority >= 10)) {
                terminateSlot(job.slot);
                pump();
              }
            }
          },
        };
        job.waiters.add(waiter);
        signal.addEventListener('abort', waiter.onAbort, { once: true });
        enqueue(job);
      });

      return { parts: meshes.map(stepMeshDataToPart) };
    },
  };

  return loader;
}

export interface SharedFastStepLoaderHandle {
  loader: FastStepLoader;
  /** Idempotent release; disposes the shared worker only when all holders release. */
  release: () => void;
}

let sharedStepLoader: FastStepLoader | null = null;
let sharedStepRefCount = 0;

/**
 * Borrow the app-wide FastStepLoader so component models (useModelVault) and
 * user accessories (UserAccessoriesOverlay) share a single OpenCascade worker
 * and warm 7.3 MB WASM instance instead of spawning two independent workers.
 */
export function acquireSharedFastStepLoader(
  options: FastStepLoaderOptions = {},
): SharedFastStepLoaderHandle {
  if (!sharedStepLoader) {
    sharedStepLoader = createFastStepLoader(options);
    sharedStepRefCount = 0;
  }
  const acquired = sharedStepLoader;
  sharedStepRefCount += 1;
  let released = false;
  return {
    loader: acquired,
    release: () => {
      if (released) return;
      released = true;
      if (sharedStepLoader !== acquired) return;
      sharedStepRefCount = Math.max(0, sharedStepRefCount - 1);
      if (sharedStepRefCount === 0) {
        sharedStepLoader = null;
        acquired.dispose();
      }
    },
  };
}

/** Test-only inspection helper for shared loader ref-count verification. */
export function getSharedFastStepLoaderRefCount(): number {
  return sharedStepRefCount;
}
