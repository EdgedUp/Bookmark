import { describe, expect, it } from 'vitest';
import { createBoardSessionStore } from '../core/boardSession';
import { buildCanonicalBoardModel } from '../core/canonicalBoard';
import { buildCopperGraph, countCopperIslands, shortestCopperPath } from '../core/copperGraph';
import {
  capsuleClearance,
  computeAnnularRingMm,
  pointInPolygonWithHoles,
  segmentIntersection,
} from '../core/geometry/predicates';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { classifyNetName } from '../plugins/connectivity/connectivity';
import { buildPowerDag } from '../plugins/connectivity/powerDag';
import { computeProcrustes2D, detectNetRenames } from '../plugins/diff/procrustes';
import { checkAnnularRings, evaluatePointPourClearance } from '../plugins/drc/pourDrc';
import { createAsyncTaskRunner } from '../utils/asyncTask';
import { isValidBoardKey, readBoardStorageJson, writeBoardStorageJson } from '../utils/boardStorage';
import { prepareTextExport, scanExportForLeaks } from '../utils/exportGateway';
import { prepareImportTransaction } from '../utils/importTransaction';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    map,
  };
}

describe('Phase 1 — Foundations', () => {
  it('BoardSession enforces monotonic tokens and clears identity atomically on failLoad', () => {
    const store = createBoardSessionStore();
    const t1 = store.getState().beginLoad('sample', 'SampleA');
    const t2 = store.getState().beginLoad('ipc2581', 'BoardB');

    // Stale commit/fail from t1 must strictly no-op
    expect(store.getState().commitLoad(t1, { boardName: 'SampleA', contentHash: 'aaaa1111' })).toBe(false);
    expect(store.getState().failLoad(t1, 'stale error')).toBe(false);
    expect(store.getState().session.boardName).toBe('BoardB');

    // Valid commit for t2 succeeds
    expect(store.getState().commitLoad(t2, { boardName: 'BoardB', contentHash: 'bbbb2222' })).toBe(true);
    expect(store.getState().session.status).toBe('ready');

    // Failure clears board identity atomically (no Franken-board)
    const t3 = store.getState().beginLoad('ipc2581', 'BadBoard');
    expect(store.getState().failLoad(t3, 'corrupt xml')).toBe(true);
    expect(store.getState().session.status).toBe('error');
    expect(store.getState().session.boardName).toBe('');
    expect(store.getState().session.contentHash).toBeNull();
  });

  it('AsyncTaskRunner aborts superseded tasks cleanly', async () => {
    const runner = createAsyncTaskRunner();
    const first = runner.run(async ({ signal }) => {
      await new Promise((r) => setTimeout(r, 40));
      return signal.aborted ? 'aborted-inner' : 'first';
    });
    const second = runner.run(async () => 'second');

    const [r1, r2] = await Promise.all([first, second]);
    expect(r1.status).toBe('aborted');
    expect(r2.status).toBe('ok');
    if (r2.status === 'ok') expect(r2.value).toBe('second');
  });

  it('boardStorage rejects sentinel/weak keys and supports legacy read fallback', () => {
    const storage = makeMemoryStorage();
    expect(isValidBoardKey('')).toBe(false);
    expect(isValidBoardKey('default')).toBe(false);
    expect(isValidBoardKey('unknown')).toBe(false);
    expect(isValidBoardKey('abc')).toBe(false);
    expect(isValidBoardKey('sha256_deadbeef')).toBe(true);

    expect(writeBoardStorageJson('rework', 'default', [1]).ok).toBe(false);
    storage.setItem('legacy-key', JSON.stringify({ hello: 'world' }));
    expect(
      readBoardStorageJson<{ hello: string }>('rework', 'sha256_deadbeef', { legacyKey: 'legacy-key', storage }),
    ).toEqual({ hello: 'world' });
  });
});

describe('Phase 2 — Geometry kernel, classifier, export gateway, import tx', () => {
  it('computes exact capsule clearance, intersections, and polygon-with-holes membership', () => {
    const inter = segmentIntersection(
      { x1: 0, y1: 0, x2: 10, y2: 10 },
      { x1: 0, y1: 10, x2: 10, y2: 0 },
    );
    expect(inter?.x).toBeCloseTo(5, 6);
    expect(inter?.y).toBeCloseTo(5, 6);

    const clr = capsuleClearance(
      { x1: 0, y1: 0, x2: 10, y2: 0, radius: 0.25 },
      { x1: 0, y1: 1, x2: 10, y2: 1, radius: 0.25 },
    );
    expect(clr).toBeCloseTo(0.5, 6);

    const poly = {
      outer: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
      holes: [[{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }]],
    };
    expect(pointInPolygonWithHoles(1, 1, poly)).toBe(true);
    expect(pointInPolygonWithHoles(5, 5, poly)).toBe(false);
    expect(computeAnnularRingMm(0.8, 0.4)).toBeCloseTo(0.2, 6);
  });

  it('classifies key net-name table cleanly', () => {
    expect(classifyNetName('VCC_3V3').classes).toContain('power');
    expect(classifyNetName('RELAY_NC').classes).not.toContain('no-connect');
    expect(classifyNetName('CLK_3V3').classes).toContain('clock');
    expect(classifyNetName('5V_EN').classes).toContain('control');
  });

  it('exportGateway blocks leaks and raw SHA under redaction policy', () => {
    const leak = scanExportForLeaks('Net SECRET_CLK and hash 0123456789abcdef0123456789abcdef0123456789', {
      redacted: true,
      classification: 'EXTERNAL',
      forbiddenTokens: ['SECRET_CLK'],
    });
    expect(leak.clean).toBe(false);
    expect(leak.hits.length).toBe(2);

    const blocked = prepareTextExport(
      {
        format: 'json',
        label: 'appendix',
        policy: { redacted: true, classification: 'EXT', forbiddenTokens: ['U100'] },
        boardIdentity: { boardName: 'FlightBoard', sourceSha256: 'abcd'.repeat(16) },
      },
      '{"part":"U100"}',
    );
    expect(blocked.ok).toBe(false);

    const ok = prepareTextExport(
      {
        format: 'json',
        label: 'appendix',
        policy: { redacted: true, classification: 'EXT', forbiddenTokens: ['U100'] },
        boardIdentity: { boardName: 'FlightBoard', sourceSha256: 'abcd'.repeat(16) },
      },
      '{"part":"IC-1"}',
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.manifest.sourceSha256).toBeNull();
      expect(ok.fileName).toBe('redacted-appendix.json');
    }
  });

  it('importTransaction previews delta, flags board SHA mismatch, and preserves undo snapshot', () => {
    const existing = [{ id: 'a', v: 1 }, { id: 'b', v: 2 }];
    const tx = prepareImportTransaction({
      existing,
      incoming: [{ id: 'b', v: 99 }, { id: 'c', v: 3 }],
      getId: (x) => x.id,
      validate: (raw) => ({ ok: true, items: raw as Array<{ id: string; v: number }>, rejected: 0, errors: [] }),
      expectedBoardSha: 'aaa111',
      payloadBoardSha: 'bbb222',
    });
    expect(tx.preview.boardShaMismatch).toBe(true);
    expect(tx.preview.added).toHaveLength(1);
    expect(tx.preview.updated).toHaveLength(1);
    expect(tx.undoSnapshot).toEqual(existing);
    expect(tx.apply()).toHaveLength(3);
  });
});

describe('Phase 3 — Canonical board, copper graph, power DAG', () => {
  it('builds canonical board model sorted by stackup sequence with pour holes', () => {
    const geom = {
      profileOutline: [],
      traces: [],
      pads: [],
      holes: [{ name: 'V1', net: 'GND', x: 1, y: 2, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'TOP', toLayer: 'BOT' }],
      components: [],
      packages: [],
      steps: [],
      polygons: [
        { layerName: 'GND_2', net: 'GND', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] },
        { layerName: 'GND_2', net: 'GND', isHole: true, points: [{ x: 4, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 6 }, { x: 4, y: 6 }] },
      ],
    } as unknown as IpcBoardGeometry;
    const model = buildCanonicalBoardModel(geom, {
      unit: 'MILLIMETER',
      overallThicknessMm: null,
      whereMeasured: null,
      layersByName: {},
      specsByName: {},
      orderedLayers: [
        { layerName: 'BOT', materialType: 'CONDUCTOR', sequence: 2, thicknessMm: 0.035, tolPlusMm: null, tolMinusMm: null, specRefs: [], material: null, copperWeightOz: null, dielectricEr: null, color: null },
        { layerName: 'TOP', materialType: 'CONDUCTOR', sequence: 1, thicknessMm: 0.035, tolPlusMm: null, tolMinusMm: null, specRefs: [], material: null, copperWeightOz: null, dielectricEr: null, color: null },
      ],
    });
    expect(model.layers.map((l) => l.name)).toEqual(['TOP', 'BOT']);
    expect(model.vias[0].plating).toBe('PTH');
    expect(model.vias[0].spanKind).toBe('through');
    expect(model.pours[0].shape.holes).toHaveLength(1);
    expect(model.thicknessProvenance).toBe('derived');
  });

  it('splits T-junctions in copperGraph and computes shortest-path pin-to-pin length', () => {
    const g = buildCopperGraph('SIG', [
      { layerName: 'TOP', net: 'SIG', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2 },
      { layerName: 'TOP', net: 'SIG', x1: 5, y1: 0, x2: 5, y2: 5, widthMm: 0.2 },
    ]);
    expect(countCopperIslands(g)).toBe(1);
    const start = g.nodeCoords.findIndex((p) => Math.abs(p.x) < 0.01 && Math.abs(p.y) < 0.01);
    const end = g.nodeCoords.findIndex((p) => Math.abs(p.x - 5) < 0.01 && Math.abs(p.y - 5) < 0.01);
    const path = shortestCopperPath(g, start, end);
    expect(path.connected).toBe(true);
    expect(path.lengthMm).toBeCloseTo(10, 4);
    expect(path.resistanceOhm).toBeGreaterThan(0);
    // Total copper includes unused branch (15mm > 10mm pin-to-pin)
    expect(g.totalCopperLengthMm).toBeCloseTo(15, 4);
  });

  it('builds powerDag with ground-checked decaps and per-edge IR drop', () => {
    const dag = buildPowerDag(
      {
        nets: [
          { id: 'n_vin', name: '5V_IN', netClass: 'power', componentIds: ['c_fb', 'c_dcap', 'c_bad'] },
          { id: 'n_out', name: '3V3', netClass: 'power', componentIds: ['c_fb'] },
          { id: 'n_gnd', name: 'GND', netClass: 'ground', componentIds: ['c_dcap'] },
        ],
        components: [
          { id: 'c_fb', refDes: 'FB1', pinIds: ['p1', 'p2'] },
          { id: 'c_dcap', refDes: 'C1', pinIds: ['p3', 'p4'] },
          { id: 'c_bad', refDes: 'C2', pinIds: ['p5', 'p6'] },
        ],
        pins: [
          { id: 'p1', componentId: 'c_fb', netId: 'n_vin' },
          { id: 'p2', componentId: 'c_fb', netId: 'n_out' },
          { id: 'p3', componentId: 'c_dcap', netId: 'n_vin' },
          { id: 'p4', componentId: 'c_dcap', netId: 'n_gnd' },
          { id: 'p5', componentId: 'c_bad', netId: 'n_vin' },
          { id: 'p6', componentId: 'c_bad', netId: 'n_out' },
        ],
      } as unknown as Parameters<typeof buildPowerDag>[0],
      ['n_vin'],
      { '3V3': 0.5 },
    );
    const vinNode = dag.nodes.find((n) => n.netName === '5V_IN')!;
    expect(vinNode.groundCheckedDecapCount).toBe(1);
    expect(vinNode.ungroundedCapCount).toBe(1);
    expect(dag.edges[0].irDropVolts).toBeCloseTo(0.04, 4);
  });
});

describe('Phase 4 — Procrustes diff & exact pour DRC', () => {
  it('recovers 90-degree rigid transform and detects net renames', () => {
    const reg = computeProcrustes2D([
      { ax: 0, ay: 0, bx: 10, by: 20 },
      { ax: 10, ay: 0, bx: 10, by: 30 },
      { ax: 0, ay: 10, bx: 0, by: 20 },
    ]);
    expect(reg.rmsResidualMm).toBeLessThan(1e-6);
    expect(reg.thetaRad).toBeCloseTo(Math.PI / 2, 6);

    const renames = detectNetRenames(
      new Map([['NET_OLD', ['U1.1', 'R1.2']]]),
      new Map([['NET_NEW', ['R1.2', 'U1.1']]]),
    );
    expect(renames).toEqual([{ fromNet: 'NET_OLD', toNet: 'NET_NEW', sharedPins: 2 }]);
  });

  it('flags annular ring violations and evaluates pour hole clearance', () => {
    const findings = checkAnnularRings([
      { name: 'V_NARROW', net: 'SIG', x: 1, y: 1, diameterMm: 0.4, padDiameterMm: 0.5, platingStatus: 'VIA' },
      { name: 'V_OK', net: 'SIG', x: 2, y: 2, diameterMm: 0.4, padDiameterMm: 0.8, platingStatus: 'VIA' },
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0].holeName).toBe('V_NARROW');

    const pour = {
      outer: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
      holes: [[{ x: 4, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 6 }, { x: 4, y: 6 }]],
    };
    const res = evaluatePointPourClearance(5, 5, 0.3, pour);
    expect(res.insideCopper).toBe(false);
    expect(res.clearanceMm).toBeCloseTo(0.7, 4);
  });
});
