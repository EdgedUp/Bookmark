import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import {
  StaleAccessoryProtoError,
  loadSharedAccessoryProto,
  loadSharedAccessoryProtoWithRetry,
} from '../plugins/models/UserAccessoriesOverlay';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('accessory overlay lifecycle (disappear-on-click-off regression)', () => {
  it('getCameraPose lives in a ref; renderer effect depends on visible only', () => {
    const overlay = src('../plugins/models/UserAccessoriesOverlay.tsx');
    // App passes an inline closure: a new identity on every App render.
    // Depending on it tore down scene + proto cache per render, and the
    // instance-sync effect did not re-run to repopulate the scene.
    expect(overlay).toContain('const getCameraPoseRef = useRef(getCameraPose);');
    expect(overlay).toContain('getCameraPoseRef.current = getCameraPose;');
    expect(overlay.match(/getCameraPoseRef\.current\(\)/g)).toHaveLength(2);
    expect(overlay).not.toContain('const pose = getCameraPose();');
    expect(overlay).toContain('}, [visible, sharedHost]);');
    expect(overlay).not.toContain('[visible, getCameraPose]');
    // Sync-effect cleanup must not abort the shared proto parse.
    expect(overlay).not.toContain('abortCtrl');
    expect(overlay).toContain('protoGenerationRef.current += 1;');
  });

  it('proto parse is shared across effect runs and caches for the next run', async () => {
    const cache = new Map<string, Group>();
    const loading = new Map<string, Promise<Group>>();
    const generation = { current: 0 };
    const gate = deferred<Group>();
    const parse = vi.fn(() => gate.promise);
    const args = { modelId: 'm1', cache, loading, generation, parse, dispose: vi.fn() };

    // First sync-effect run starts the parse, then is "cancelled" by a
    // rerun (click off / isolate) before tessellation finishes.
    const first = loadSharedAccessoryProto(args);
    let firstCancelled = false;
    void first.then(() => { /* cancelled run ignores the result */ });
    firstCancelled = true;
    // Second run asks for the same model: same promise, no re-parse,
    // no cancellation rejection.
    const second = loadSharedAccessoryProto(args);
    expect(second).toBe(first);
    expect(parse).toHaveBeenCalledTimes(1);

    const group = new Group();
    gate.resolve(group);
    await expect(second).resolves.toBe(group);
    expect(firstCancelled).toBe(true);
    expect(cache.get('m1')).toBe(group);
    expect(loading.size).toBe(0);
    // Later runs hit the cache without parsing again.
    await expect(loadSharedAccessoryProto(args)).resolves.toBe(group);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('teardown-invalidated parse is disposed and retried in the live generation', async () => {
    const cache = new Map<string, Group>();
    const loading = new Map<string, Promise<Group>>();
    const generation = { current: 0 };
    const dispose = vi.fn();
    const gates = [deferred<Group>(), deferred<Group>()];
    let parseCalls = 0;
    const load = () => loadSharedAccessoryProto({
      modelId: 'm1', cache, loading, generation, dispose,
      parse: () => gates[parseCalls++].promise,
    });

    const result = loadSharedAccessoryProtoWithRetry(load, () => true);
    // Renderer teardown while parsing, then a fresh scene asks again.
    generation.current += 1;
    loading.clear(); // teardown clears the registry
    const staleGroup = new Group();
    gates[0].resolve(staleGroup);
    // Let the stale rejection + retry start the second parse.
    await vi.waitFor(() => expect(parseCalls).toBe(2));
    expect(dispose).toHaveBeenCalledWith(staleGroup);
    expect(cache.has('m1')).toBe(false);

    const liveGroup = new Group();
    gates[1].resolve(liveGroup);
    await expect(result).resolves.toBe(liveGroup);
    expect(cache.get('m1')).toBe(liveGroup);
    expect(loading.size).toBe(0);
  });

  it('stale cleanup never deletes a newer generation load entry', async () => {
    const cache = new Map<string, Group>();
    const loading = new Map<string, Promise<Group>>();
    const generation = { current: 0 };
    const oldGate = deferred<Group>();
    const newGate = deferred<Group>();
    const dispose = vi.fn();

    const oldLoad = loadSharedAccessoryProto({
      modelId: 'm1', cache, loading, generation, dispose, parse: () => oldGate.promise,
    });
    generation.current += 1;
    loading.clear();
    const newLoad = loadSharedAccessoryProto({
      modelId: 'm1', cache, loading, generation, dispose, parse: () => newGate.promise,
    });
    oldGate.resolve(new Group());
    await expect(oldLoad).rejects.toBeInstanceOf(StaleAccessoryProtoError);
    // The old promise's finally must not evict the live entry.
    expect(loading.get('m1')).toBe(newLoad);
    const liveGroup = new Group();
    newGate.resolve(liveGroup);
    await expect(newLoad).resolves.toBe(liveGroup);
    expect(cache.get('m1')).toBe(liveGroup);
  });

  it('retry only for stale errors while the caller is still live', async () => {
    const boom = new Error('parse failed');
    const loadBoom = vi.fn(async (): Promise<Group> => { throw boom; });
    await expect(loadSharedAccessoryProtoWithRetry(loadBoom, () => true)).rejects.toBe(boom);
    expect(loadBoom).toHaveBeenCalledTimes(1);

    const loadStale = vi.fn(async (): Promise<Group> => { throw new StaleAccessoryProtoError('m1'); });
    await expect(loadSharedAccessoryProtoWithRetry(loadStale, () => false))
      .rejects.toBeInstanceOf(StaleAccessoryProtoError);
    expect(loadStale).toHaveBeenCalledTimes(1);
  });
});
