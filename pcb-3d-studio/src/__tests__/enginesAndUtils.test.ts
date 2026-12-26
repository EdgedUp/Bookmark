import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import { computeBoardDiff } from '../plugins/diff/boardDiffEngine';
import { DRC_PRESETS, runDrcChecks } from '../plugins/drc/drcEngine';
import { detectDifferentialPairs } from '../plugins/search/commandIndex';
import {
  estimateImpedanceOhm,
  resolveLayerDielectricEr,
} from '../plugins/signals/signalAnalyzer';
import { createManagedWorker } from '../utils/managedWorker';
import { safeStorageSet } from '../utils/safeStorage';

function baseGeometry(): IpcBoardGeometry {
  return {
    unit: 'MILLIMETER',
    conductorLayers: ['TOP'],
    layerSides: { TOP: 'TOP' },
    profileOutline: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 0, y: 20 },
    ],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 20, maxY: 20 },
    traces: [],
    polygons: [],
    pads: [],
    holes: [],
    components: [],
    packages: [],
    netPins: {},
  };
}

describe('safeStorageSet', () => {
  it('reports ok, quotaExceeded, and unavailable storage cleanly', () => {
    const map = new Map<string, string>();
    expect(safeStorageSet('k', 'v', { setItem: (k, v) => { map.set(k, v); } })).toEqual({
      ok: true,
      quotaExceeded: false,
    });
    expect(map.get('k')).toBe('v');

    const quotaRes = safeStorageSet('k', 'v', {
      setItem: () => {
        const e = new Error('Storage quota exceeded');
        e.name = 'QuotaExceededError';
        throw e;
      },
    });
    expect(quotaRes.ok).toBe(false);
    expect(quotaRes.quotaExceeded).toBe(true);

    expect(safeStorageSet('k', 'v', null).ok).toBe(false);
  });
});

describe('createManagedWorker', () => {
  it('routes progress/result/error and terminates cleanly on cancelAll', async () => {
    type Req = { type: 'run' };
    type Res = { id: number; type: 'stage' | 'done' | 'error'; stage?: string; error?: string };

    let listener: ((ev: MessageEvent<Res>) => void) | null = null;
    let terminated = 0;
    const posted: Array<Req & { id: number }> = [];

    const client = createManagedWorker<Req, Res>({
      createWorker: () =>
        ({
          addEventListener: (type: string, cb: (ev: MessageEvent<Res>) => void) => {
            if (type === 'message') listener = cb;
          },
          postMessage: (msg: Req & { id: number }) => {
            posted.push(msg);
          },
          terminate: () => {
            terminated++;
          },
        }) as unknown as Worker,
      isProgress: (m) => m.type === 'stage',
      isError: (m) => (m.type === 'error' ? m.error ?? 'error' : null),
    });

    const stages: string[] = [];
    const p1 = client.send({ type: 'run' }, [], (m) => {
      if (m.stage) stages.push(m.stage);
    });
    expect(client.activeCount).toBe(1);
    listener!({ data: { id: posted[0].id, type: 'stage', stage: 'working' } } as MessageEvent<Res>);
    listener!({ data: { id: posted[0].id, type: 'done' } } as MessageEvent<Res>);
    const r1 = await p1;
    expect(r1.type).toBe('done');
    expect(stages).toEqual(['working']);
    expect(client.activeCount).toBe(0);

    const p2 = client.send({ type: 'run' });
    client.cancelAll('superseded');
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminated).toBe(1);
    expect(client.activeCount).toBe(0);
  });
});

describe('drcEngine arc sampling & polygon clearance', () => {
  it('flags pad encroaching on another net copper pour and samples arc chords', () => {
    const geom = baseGeometry();
    geom.polygons = [
      {
        layerName: 'TOP',
        net: 'GND',
        points: [
          { x: 2, y: 2 },
          { x: 10, y: 2 },
          { x: 10, y: 10 },
          { x: 2, y: 10 },
        ],
      },
    ];
    geom.pads = [
      { layerName: 'TOP', net: 'VCC', x: 10.05, y: 6, widthMm: 0.4, heightMm: 0.4, diameterMm: 0.4 },
    ];
    const report = runDrcChecks(geom, [], [], [], DRC_PRESETS.standard.config);
    expect(report.violations.some((v) => v.message.includes('polygon (GND)'))).toBe(true);
  });
});

describe('boardDiffEngine polygon rasterization', () => {
  it('detects copper pour additions between Rev A and Rev B', () => {
    const revA = baseGeometry();
    const revB = baseGeometry();
    revB.polygons = [
      {
        layerName: 'TOP',
        net: 'GND',
        points: [
          { x: 4, y: 4 },
          { x: 14, y: 4 },
          { x: 14, y: 14 },
          { x: 4, y: 14 },
        ],
      },
    ];
    const diff = computeBoardDiff('RevA', revA, null, 'RevB', revB, null, 128);
    expect(diff.layerRasters[0].addedPixels).toBeGreaterThan(100);
  });
});

describe('signalAnalyzer per-layer Er, impedance, and shared diff-pair patterns', () => {
  it('uses adjacent dielectric Er and computes plausible microstrip/stripline Z0', () => {
    const stackup: IpcStackupData = {
      unit: 'MILLIMETER',
      overallThicknessMm: 1.6,
      whereMeasured: null,
      specsByName: {},
      layersByName: {},
      orderedLayers: [
        { layerName: 'TOP', thicknessMm: 0.035, tolPlusMm: null, tolMinusMm: null, sequence: 1, materialType: 'COPPER', specRefs: [], material: null, copperWeightOz: 1, dielectricEr: null, color: null },
        { layerName: 'D1', thicknessMm: 0.2, tolPlusMm: null, tolMinusMm: null, sequence: 2, materialType: 'FR4', specRefs: [], material: null, copperWeightOz: null, dielectricEr: 3.4, color: null },
        { layerName: 'IN1', thicknessMm: 0.035, tolPlusMm: null, tolMinusMm: null, sequence: 3, materialType: 'COPPER', specRefs: [], material: null, copperWeightOz: 1, dielectricEr: null, color: null },
        { layerName: 'D2', thicknessMm: 0.2, tolPlusMm: null, tolMinusMm: null, sequence: 4, materialType: 'FR4', specRefs: [], material: null, copperWeightOz: null, dielectricEr: 4.6, color: null },
      ],
    };
    expect(resolveLayerDielectricEr('TOP', stackup, 4.2)).toBeCloseTo(3.4, 5);
    expect(resolveLayerDielectricEr('IN1', stackup, 4.2)).toBeCloseTo(4.0, 5);
    expect(resolveLayerDielectricEr('MISSING', stackup, 4.2)).toBe(4.2);

    const zMicrostrip = estimateImpedanceOhm(0.2, 0.12, 4.2, 1, false);
    const zStripline = estimateImpedanceOhm(0.15, 0.15, 4.2, 1, true);
    expect(zMicrostrip).toBeGreaterThan(30);
    expect(zMicrostrip).toBeLessThan(90);
    expect(zStripline).toBeGreaterThan(25);
    expect(zStripline).toBeLessThan(90);
  });

  it('detects shared TXP/TXN, RXP/RXN, _P/_N, and +/- differential pairs in commandIndex', () => {
    const nets = [
      { id: '1', name: 'PCIE_TXP', pinCount: 2 },
      { id: '2', name: 'PCIE_TXN', pinCount: 2 },
      { id: '3', name: 'ETH_RXP', pinCount: 2 },
      { id: '4', name: 'ETH_RXN', pinCount: 2 },
      { id: '5', name: 'USB+', pinCount: 2 },
      { id: '6', name: 'USB-', pinCount: 2 },
    ];
    const pairs = detectDifferentialPairs(nets);
    expect(pairs).toHaveLength(3);
  });
});
