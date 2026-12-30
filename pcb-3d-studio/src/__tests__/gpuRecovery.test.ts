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
  simulateWebGpuDeviceLoss,
  subscribeWebGpuDeviceLoss,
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
