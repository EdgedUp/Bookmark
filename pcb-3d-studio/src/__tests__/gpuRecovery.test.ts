import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachWebglContextListeners,
  captureViewerSnapshot,
  createGpuRecoveryStateMachine,
  getActiveWebGpuDevices,
  getWebglLoseContextExt,
  installWebGpuDeviceTracker,
  markIntentionalWebGpuTeardown,
  resetWebGpuDeviceTrackerForTests,
  restoreViewerSnapshot,
  restoreWebglContextAndWait,
  simulateWebGpuDeviceLoss,
  subscribeWebGpuDeviceLoss,
  waitForRemountedViewer,
  waitForRendererReady,
  type GpuRecoverySnapshot,
  type RestorableViewer,
  type TrackedGpuDevice,
} from '../utils/gpuRecovery';
import { DEFAULT_APPEARANCE } from '@boardui/viewer';

function makeMockCanvas() {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    addEventListener(type: string, fn: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string, extra?: Record<string, unknown>) {
      let prevented = false;
      const ev = {
        type,
        preventDefault() {
          prevented = true;
        },
        ...extra,
      } as unknown as Event;
      for (const fn of [...(listeners.get(type) ?? [])]) {
        fn(ev);
      }
      return { prevented };
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function makeMockGpuDevice() {
  let resolveLost!: (info: { reason?: string; message?: string }) => void;
  const lost = new Promise<{ reason?: string; message?: string }>((resolve) => {
    resolveLost = resolve;
  });
  let destroyed = false;
  const device: TrackedGpuDevice = {
    lost,
    destroy: vi.fn(() => {
      if (destroyed) return;
      destroyed = true;
      resolveLost({ reason: 'destroyed', message: 'Device destroyed' });
    }),
  };
  return {
    device,
    triggerUnexpectedLoss: (message = 'Driver reset') =>
      resolveLost({ reason: 'unknown', message }),
  };
}

describe('gpuRecovery state machine', () => {
  it('transitions active -> lost -> restoring -> active and deduplicates repeat loss', async () => {
    const events: string[] = [];
    const states: GpuRecoverySnapshot['state'][] = [];
    const machine = createGpuRecoveryStateMachine({
      onPauseLoops: (info) => events.push(`pause:${info.surface}:${info.api}`),
      onNotifyLost: (info) => events.push(`toast:${info.surface}`),
      onRebuild: async (surfaces) => {
        events.push(`rebuild:${surfaces.join(',')}`);
      },
      onRestored: (surfaces) => events.push(`restored:${surfaces.join(',')}`),
      onStateChange: (snap) => states.push(snap.state),
    });

    expect(machine.getSnapshot().state).toBe('active');

    expect(machine.handleLost({ surface: 'main', api: 'WebGL', message: 'lost' })).toBe(true);
    expect(machine.handleLost({ surface: 'main', api: 'WebGL', message: 'lost again' })).toBe(false);
    expect(machine.getSnapshot().lossCount).toBe(1);
    expect(machine.getSnapshot().state).toBe('lost');

    const ok = await machine.requestRestore();
    expect(ok).toBe(true);
    expect(machine.getSnapshot().state).toBe('active');
    expect(machine.getSnapshot().restoreCount).toBe(1);
    expect(machine.getSnapshot().lostSurfaces).toEqual([]);
    expect(events).toEqual([
      'pause:main:WebGL',
      'toast:main',
      'rebuild:main',
      'restored:main',
    ]);
    expect(states).toEqual(['lost', 'restoring', 'active']);
  });

  it('waits for all lost surfaces to report restored before auto-rebuilding', async () => {
    const rebuilt: string[][] = [];
    const machine = createGpuRecoveryStateMachine({
      onRebuild: (surfaces) => {
        rebuilt.push(surfaces);
      },
    });

    machine.handleLost({ surface: 'main', api: 'WebGL', message: 'main lost' });
    machine.handleLost({ surface: 'overlay', api: 'WebGL', message: 'overlay lost' });
    expect(machine.getSnapshot().lossCount).toBe(2);
    expect(machine.getSnapshot().lostSurfaces).toEqual(['main', 'overlay']);

    expect(await machine.handleSurfaceRestored('main')).toBe(false);
    expect(rebuilt).toEqual([]);

    expect(await machine.handleSurfaceRestored('overlay')).toBe(true);
    expect(rebuilt).toHaveLength(1);
    expect(rebuilt[0].sort()).toEqual(['main', 'overlay']);
    expect(machine.getSnapshot().state).toBe('active');
  });

  it('returns to lost state on rebuild failure and allows retry', async () => {
    let attempts = 0;
    const onFailed = vi.fn();
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('GPU unavailable');
      },
      onRebuildFailed: onFailed,
    });

    machine.handleLost({ surface: 'main', api: 'WebGPU', message: 'device lost' });
    expect(await machine.requestRestore()).toBe(false);
    expect(machine.getSnapshot().state).toBe('lost');
    expect(machine.getSnapshot().lastError).toBe('GPU unavailable');
    expect(onFailed).toHaveBeenCalledTimes(1);

    expect(await machine.requestRestore()).toBe(true);
    expect(machine.getSnapshot().state).toBe('active');
    expect(machine.getSnapshot().lastError).toBeNull();
    expect(attempts).toBe(2);
  });

  it('handles 5 consecutive loss/restore cycles cleanly and stops after dispose', async () => {
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async () => {},
    });

    for (let i = 0; i < 5; i += 1) {
      expect(machine.handleLost({ surface: 'main', api: 'WebGL', message: `loss ${i}` })).toBe(true);
      expect(await machine.requestRestore()).toBe(true);
    }
    expect(machine.getSnapshot().lossCount).toBe(5);
    expect(machine.getSnapshot().restoreCount).toBe(5);
    expect(machine.getSnapshot().state).toBe('active');

    machine.dispose();
    expect(machine.handleLost({ surface: 'main', api: 'WebGL', message: 'after dispose' })).toBe(false);
    expect(await machine.requestRestore()).toBe(false);
  });
});

describe('attachWebglContextListeners', () => {
  it('calls preventDefault on webglcontextlost, fires callbacks, and detaches cleanly', () => {
    const canvas = makeMockCanvas();
    const onLost = vi.fn();
    const onRestored = vi.fn();

    const detach = attachWebglContextListeners(canvas, { onLost, onRestored });
    expect(canvas.listenerCount('webglcontextlost')).toBe(1);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(1);

    const lostResult = canvas.dispatch('webglcontextlost', { statusMessage: 'context evicted' });
    expect(lostResult.prevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);

    canvas.dispatch('webglcontextrestored');
    expect(onRestored).toHaveBeenCalledTimes(1);

    detach();
    expect(canvas.listenerCount('webglcontextlost')).toBe(0);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(0);
  });

  it('safely extracts WEBGL_lose_context extension when available', () => {
    const ext = { loseContext: vi.fn(), restoreContext: vi.fn() };
    const gl = {
      getExtension: vi.fn((name: string) => (name === 'WEBGL_lose_context' ? ext : null)),
    } as unknown as WebGL2RenderingContext;
    expect(getWebglLoseContextExt(gl)).toBe(ext);
    expect(getWebglLoseContextExt(null)).toBeNull();
  });
});

describe('WebGPU device tracker', () => {
  afterEach(() => {
    resetWebGpuDeviceTrackerForTests();
  });

  it('reports unexpected device loss and ignores intentional teardown destroys', async () => {
    const created: ReturnType<typeof makeMockGpuDevice>[] = [];
    const proto = {
      async requestDevice() {
        const mock = makeMockGpuDevice();
        created.push(mock);
        return mock.device;
      },
    };
    expect(installWebGpuDeviceTracker(proto)).toBe(true);
    // Idempotent second call
    expect(installWebGpuDeviceTracker(proto)).toBe(true);

    const losses: Array<{ reason: string | null; message: string; simulated: boolean }> = [];
    const unsub = subscribeWebGpuDeviceLoss((info) => losses.push(info));

    // Device 1: intentional teardown -> should NOT notify
    await proto.requestDevice();
    expect(getActiveWebGpuDevices()).toHaveLength(1);
    markIntentionalWebGpuTeardown();
    created[0].device.destroy();
    await Promise.resolve();
    await Promise.resolve();
    expect(losses).toHaveLength(0);
    expect(getActiveWebGpuDevices()).toHaveLength(0);

    // Device 2: unexpected loss -> MUST notify
    await proto.requestDevice();
    created[1].triggerUnexpectedLoss('GPU hung');
    await Promise.resolve();
    await Promise.resolve();
    expect(losses).toHaveLength(1);
    expect(losses[0]).toEqual({ reason: 'unknown', message: 'GPU hung', simulated: false });

    // Device 3: simulated debug loss -> MUST notify with simulated=true
    await proto.requestDevice();
    const sim = simulateWebGpuDeviceLoss();
    expect(sim).toEqual({ ok: true, devicesDestroyed: 1 });
    await Promise.resolve();
    await Promise.resolve();
    expect(losses).toHaveLength(2);
    expect(losses[1].simulated).toBe(true);
    expect(getActiveWebGpuDevices()).toHaveLength(0);

    unsub();
  });
});

describe('captureViewerSnapshot & restoreViewerSnapshot', () => {
  it('captures and restores camera, layers, selection, appearance, lighting, explode, clipping, silkscreen, and highlights', () => {
    const calls: string[] = [];
    const viewer: RestorableViewer = {
      loaded: true,
      layers: [
        { id: 'L1', name: 'Top', kind: 'copper', visible: true },
        { id: 'L2', name: 'Inner', kind: 'copper', visible: false },
      ],
      selection: 'cmp/U1',
      getCameraState: () => ({ position: [0.1, 0.2, 0.3], target: [0.01, 0, -0.02] }),
      setCameraState: (pose, animate) => calls.push(`camera:${pose.position[0]},${animate}`),
      setLayerVisible: (id, visible) => calls.push(`layer:${id}=${visible}`),
      select: (id) => calls.push(`select:${id}`),
      setAppearance: (opts) => calls.push(`appearance:${opts.solderMaskColor}`),
      setLighting: (opts) => calls.push(`lighting:${opts.preset}`),
      lighting: {
        preset: 'classic',
        keyIntensity: 1.2,
        underIntensity: 0.9,
        ambientIntensity: 0,
        environmentIntensity: 1,
        exposure: 1,
      },
      setExplode: (factor, animate) => calls.push(`explode:${factor},${animate}`),
      setClippingPlane: (plane) => calls.push(`clip:${plane?.axis ?? 'none'}`),
      setSilkscreenLabelsVisible: (on) => calls.push(`silk:${on}`),
    };

    const snapshot = captureViewerSnapshot(viewer, {
      selection: { id: 'cmp/FALLBACK' },
      appearance: { ...DEFAULT_APPEARANCE, solderMaskColor: '#123456' },
      explodeFactor: 0.35,
      clippingPlane: { axis: 'y', position: 0.5, enabled: true, flipped: false },
      silkscreenLabelsVisible: false,
      highlightedNets: [{ netId: 'net/VCC', netName: 'VCC', color: '#ff0000' }],
    });

    expect(snapshot.selectionId).toBe('cmp/U1');
    expect(snapshot.layers).toEqual([
      { id: 'L1', visible: true },
      { id: 'L2', visible: false },
    ]);

    restoreViewerSnapshot(viewer, snapshot, (highlights) => {
      calls.push(`highlights:${highlights.map((h) => h.netName).join(',')}`);
    });

    expect(calls).toEqual([
      'layer:L1=true',
      'layer:L2=false',
      'appearance:#123456',
      'lighting:classic',
      'explode:0.35,false',
      'clip:y',
      'silk:false',
      'highlights:VCC',
      'select:cmp/U1',
      'camera:0.1,false',
    ]);
  });

  it('survives viewer getter errors during loss by falling back to store snapshot', () => {
    const brokenViewer = {
      getCameraState: () => {
        throw new Error('context lost');
      },
      get lighting(): never {
        throw new Error('context lost');
      },
    } as Partial<RestorableViewer>;

    const snapshot = captureViewerSnapshot(
      brokenViewer,
      {
        selection: { id: 'cmp/R1' },
        appearance: { ...DEFAULT_APPEARANCE },
        explodeFactor: 0.1,
        clippingPlane: null,
        silkscreenLabelsVisible: true,
        highlightedNets: [],
      },
      { preset: 'matte-inspection' },
    );

    expect(snapshot.camera).toBeNull();
    expect(snapshot.selectionId).toBe('cmp/R1');
    expect(snapshot.lighting).toEqual({ preset: 'matte-inspection' });
  });
});

describe('gpuRecovery queue: loss during rebuild is never swallowed', () => {
  function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => { resolve = r; });
    return { promise, resolve };
  }

  it('queues a different surface lost during restoring for its own rebuild pass', async () => {
    const gate = deferred();
    const rebuilt: string[][] = [];
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async (surfaces) => {
        rebuilt.push([...surfaces]);
        if (rebuilt.length === 1) await gate.promise;
      },
    });
    machine.handleLost({ surface: 'main', api: 'WebGL', message: 'main lost' });
    const restoring = machine.requestRestore();
    expect(machine.getSnapshot().state).toBe('restoring');
    // Overlay dies while main rebuild is in flight.
    expect(machine.handleLost({ surface: 'overlay', api: 'WebGL', message: 'overlay lost' })).toBe(true);
    expect(machine.handleLost({ surface: 'overlay', api: 'WebGL', message: 'dup' })).toBe(false);
    expect(machine.getSnapshot().state).toBe('restoring');
    expect(machine.getSnapshot().queuedSurfaces).toEqual(['overlay']);
    gate.resolve();
    expect(await restoring).toBe(true);
    expect(rebuilt).toEqual([['main'], ['overlay']]);
    expect(machine.getSnapshot().state).toBe('active');
    expect(machine.getSnapshot().lossCount).toBe(2);
    expect(machine.getSnapshot().restoreCount).toBe(2);
  });

  it('re-loss of the surface being rebuilt queues another pass and is not declared restored', async () => {
    const gate = deferred();
    const rebuilt: string[][] = [];
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async (surfaces) => {
        rebuilt.push([...surfaces]);
        if (rebuilt.length === 1) await gate.promise;
      },
    });
    machine.handleLost({ surface: 'main', api: 'WebGPU', message: 'device lost' });
    const restoring = machine.requestRestore();
    // The remounted viewer's device dies again mid-rebuild.
    expect(machine.handleLost({ surface: 'main', api: 'WebGPU', message: 'lost again' })).toBe(true);
    expect(machine.getSnapshot().queuedSurfaces).toEqual(['main']);
    gate.resolve();
    expect(await restoring).toBe(true);
    expect(rebuilt).toEqual([['main'], ['main']]);
    expect(machine.getSnapshot().lossCount).toBe(2);
    expect(machine.getSnapshot().restoreCount).toBe(2);
    expect(machine.getSnapshot().state).toBe('active');
  });

  it('requestRestore(otherSurface) during restoring queues it instead of returning the in-flight promise only', async () => {
    const gate = deferred();
    const rebuilt: string[][] = [];
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async (surfaces) => {
        rebuilt.push([...surfaces]);
        if (rebuilt.length === 1) await gate.promise;
      },
    });
    machine.handleLost({ surface: 'main', api: 'WebGL', message: 'main lost' });
    const restoring = machine.requestRestore();
    const queued = machine.requestRestore(['overlay']);
    expect(machine.getSnapshot().queuedSurfaces).toEqual(['overlay']);
    gate.resolve();
    expect(await restoring).toBe(true);
    expect(await queued).toBe(true);
    expect(rebuilt).toEqual([['main'], ['overlay']]);
  });

  it('queued surfaces stay pending when the in-flight rebuild fails, for retry', async () => {
    const gate = deferred();
    let attempts = 0;
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async () => {
        attempts += 1;
        if (attempts === 1) {
          await gate.promise;
          throw new Error('rebuild blew up');
        }
      },
    });
    machine.handleLost({ surface: 'main', api: 'WebGL', message: 'main lost' });
    const restoring = machine.requestRestore();
    machine.handleLost({ surface: 'overlay', api: 'WebGL', message: 'overlay lost' });
    gate.resolve();
    expect(await restoring).toBe(false);
    expect(machine.getSnapshot().state).toBe('lost');
    expect(machine.getSnapshot().lostSurfaces.sort()).toEqual(['main', 'overlay']);
    expect(await machine.requestRestore()).toBe(true);
    expect(machine.getSnapshot().state).toBe('active');
  });

  it('browser-restored event for the surface being rebuilt does not queue a spurious pass', async () => {
    const gate = deferred();
    const rebuilt: string[][] = [];
    const machine = createGpuRecoveryStateMachine({
      onRebuild: async (surfaces) => {
        rebuilt.push([...surfaces]);
        if (rebuilt.length === 1) await gate.promise;
      },
    });
    machine.handleLost({ surface: 'overlay', api: 'WebGL', message: 'overlay lost' });
    const restoring = machine.requestRestore();
    expect(await machine.handleSurfaceRestored('overlay')).toBe(false);
    gate.resolve();
    expect(await restoring).toBe(true);
    expect(rebuilt).toEqual([['overlay']]);
    expect(machine.getSnapshot().restoreCount).toBe(1);
  });
});

describe('restoreWebglContextAndWait (overlay restore must await the event)', () => {
  it('resolves false on timeout and never declares restored early', async () => {
    const canvas = makeMockCanvas();
    let lost = true;
    const ext = { loseContext: vi.fn(), restoreContext: vi.fn() };
    let timerFn: (() => void) | null = null;
    const pending = restoreWebglContextAndWait({
      canvas: canvas as unknown as HTMLCanvasElement,
      ext,
      isContextLost: () => lost,
      timeoutMs: 5000,
      setTimeoutFn: (fn) => { timerFn = fn; return 1; },
      clearTimeoutFn: () => {},
    });
    expect(ext.restoreContext).toHaveBeenCalledTimes(1);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(1);
    // No restored event yet: still pending, context still lost.
    timerFn!();
    expect(await pending).toBe(false);
    expect(lost).toBe(true);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(0);
  });

  it('resolves true only after webglcontextrestored with live context not lost', async () => {
    const canvas = makeMockCanvas();
    let lost = true;
    const ext = {
      loseContext: vi.fn(),
      restoreContext: vi.fn(() => {
        lost = false;
        canvas.dispatch('webglcontextrestored');
      }),
    };
    const ok = await restoreWebglContextAndWait({
      canvas: canvas as unknown as HTMLCanvasElement,
      ext,
      isContextLost: () => lost,
    });
    expect(ok).toBe(true);
  });

  it('restored event while live context still reports lost resolves false', async () => {
    const canvas = makeMockCanvas();
    const ext = {
      loseContext: vi.fn(),
      restoreContext: vi.fn(() => canvas.dispatch('webglcontextrestored')),
    };
    const ok = await restoreWebglContextAndWait({
      canvas: canvas as unknown as HTMLCanvasElement,
      ext,
      isContextLost: () => true,
    });
    expect(ok).toBe(false);
  });

  it('missing extension resolves false (stays lost/retryable); not-lost resolves true', async () => {
    const canvas = makeMockCanvas();
    expect(await restoreWebglContextAndWait({
      canvas: canvas as unknown as HTMLCanvasElement,
      ext: null,
      isContextLost: () => true,
    })).toBe(false);
    expect(await restoreWebglContextAndWait({
      canvas: null,
      ext: null,
      isContextLost: () => false,
    })).toBe(true);
  });
});

describe('remount / renderer-ready waits', () => {
  it('remount timeout resolves null, never the old viewer', async () => {
    const oldViewer = { isConnected: true };
    let now = 0;
    const result = await waitForRemountedViewer(() => oldViewer, oldViewer, {
      timeoutMs: 100,
      nowFn: () => now,
      scheduleFn: (fn) => { now += 50; fn(); },
    });
    expect(result).toBeNull();
  });

  it('remount resolves the new connected viewer', async () => {
    const oldViewer = { isConnected: true };
    const newViewer = { isConnected: true };
    let current: typeof oldViewer | null = oldViewer;
    const result = await waitForRemountedViewer(() => current, oldViewer, {
      timeoutMs: 1000,
      scheduleFn: (fn) => { current = newViewer; fn(); },
    });
    expect(result).toBe(newViewer);
  });

  it('renderer-ready timeout resolves false (a rebuild failure, not restored)', async () => {
    let now = 0;
    const ready = await waitForRendererReady(() => false, {
      timeoutMs: 100,
      nowFn: () => now,
      scheduleFn: (fn) => { now += 50; fn(); },
    });
    expect(ready).toBe(false);
    expect(await waitForRendererReady(() => true)).toBe(true);
  });
});

describe('GPU recovery wiring (source contract)', () => {
  const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

  it('hide disposers reapply on viewerGeneration + viewerReadyGeneration', () => {
    const app = src('../App.tsx');
    expect(app).toContain('useBareBoardView(viewerRef, state.boardSha256, state.modelsShown, showToast, viewerGeneration, viewerReadyGeneration)');
    expect(app).toContain('viewerGeneration, viewerReadyGeneration,\n  );');
    expect(app).toContain('viewerGeneration,\n    viewerReadyGeneration,\n  });');
    expect(src('../hooks/useBareBoardView.ts')).toContain('viewerGeneration, viewerReadyGeneration]');
    expect(src('../hooks/useVirtualDepop.ts')).toContain('viewerGeneration, viewerReadyGeneration]');
    expect(src('../hooks/useModelPipeline.ts')).toContain('viewerGeneration, viewerReadyGeneration]');
  });

  it('failed rebuild preserves snapshot; ready=false throws; overlay restore is awaited', () => {
    const hook = src('../hooks/useGpuRecovery.ts');
    // Snapshot cleared only on the success path, not in finally.
    const finallyBlock = hook.slice(hook.indexOf('} finally {'), hook.indexOf('} finally {') + 400);
    expect(finallyBlock).not.toContain('savedSnapshotRef.current = null');
    expect(hook).toContain('setViewerReadyGeneration((g) => g + 1)');
    expect(hook).toContain("throw new Error('3D viewer renderer did not become ready after remount')");
    expect(hook).toContain('const restored = await host.restoreContext()');
    expect(hook).toContain("throw new Error('Overlay graphics context could not be restored')");
  });

  it('debug hook is dev/E2E-build only; ?debug does not enable it in production', () => {
    const util = src('../utils/gpuRecovery.ts');
    const gate = util.slice(util.indexOf('export const GPU_DEBUG_ENABLED'));
    expect(gate).toContain('import.meta.env.DEV');
    expect(gate).toContain('__PCB3D_E2E_DEBUG__');
    expect(src('../../vite.config.ts')).toContain("process.env.VITE_PCB3D_E2E_DEBUG === '1'");
    expect(gate).not.toContain('URLSearchParams');
    expect(gate).not.toContain("has('debug')");
  });

  it('overlay host awaits restored event and forceRestore refuses while still lost', () => {
    const host = src('../components/SharedOverlayHost.tsx');
    expect(host).toContain('restoreWebglContextAndWait({');
    expect(host).toContain('restoreContext: () => Promise<boolean>');
    expect(host).toContain('if (liveContextLost()) {');
    expect(host).not.toContain('forceRestore();\n        return true;');
  });
});
