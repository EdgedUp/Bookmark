import { describe, expect, it } from 'vitest';
import {
  capsuleClearance,
  computeAnnularRingMm,
  pointInPolygonWithHoles,
  segmentIntersection,
} from '../core/geometry/predicates';
import { classifyNetName } from '../plugins/connectivity/connectivity';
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
    expect(isValidBoardKey('sha256_deadbeef')).toBe(false);
    const sha = 'd'.repeat(64);
    expect(isValidBoardKey(sha)).toBe(true);

    expect(writeBoardStorageJson('rework', 'default', [1]).ok).toBe(false);
    storage.setItem('legacy-key', JSON.stringify({ hello: 'world' }));
    expect(
      readBoardStorageJson<{ hello: string }>('rework', sha, { legacyKey: 'legacy-key', storage }),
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
    expect(blocked.ok).toBe(true);
    if (blocked.ok) {
      expect(blocked.content).not.toContain('U100');
      expect(blocked.content).toContain('TOK-001');
    }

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
      expect(ok.fileName).toMatch(/^redacted-json-[0-9a-f]{8}\.json$/);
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
    expect(() => tx.apply()).toThrow(/SHA/i);
    expect(tx.apply({ allowMismatch: true })).toHaveLength(3);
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
