import { describe, expect, it } from 'vitest';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { loadAnnotationsFromStorage, saveAnnotationsToStorage } from '../plugins/annotations/annotationSchema';
import { loadAssemblyState, saveAssemblyState } from '../plugins/assembly/assemblyStorage';
import { loadDrcWaivers, saveDrcWaivers } from '../plugins/drc/drcWaivers';
import { buildReworkRoute, createDefaultReworkMod } from '../plugins/rework/reworkData';
import { autoRouteWithStatus } from '../plugins/rework/reworkRouting';
import { escapeCsvCell } from '../utils/activeBomHandoff';
import {
  BOARD_STORAGE_SCHEMA_VERSION,
  isValidBoardKey,
  onBoardStorageError,
  readBoardStorageJson,
  writeBoardStorageJson,
} from '../utils/boardStorage';
import { scanExportForLeaks } from '../utils/exportGateway';
import { prepareImportTransaction } from '../utils/importTransaction';

const VALID_SHA = 'c'.repeat(64);

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    map,
  };
}

describe('Batch 2 — Strict SHA-256 boardStorage & sentinel rejection', () => {
  it('accepts strictly 64-hex SHA-256 keys and wraps payloads in versioned envelopes', () => {
    expect(isValidBoardKey(VALID_SHA)).toBe(true);
    expect(isValidBoardKey('default')).toBe(false);
    expect(isValidBoardKey('unknown')).toBe(false);
    expect(isValidBoardKey('no-board')).toBe(false);
    expect(isValidBoardKey('board')).toBe(false);
    expect(isValidBoardKey('MyBoardFile')).toBe(false);

    const storage = makeMemoryStorage();
    const res = writeBoardStorageJson('rework', VALID_SHA, [{ id: 'm1' }], storage);
    expect(res.ok).toBe(true);
    const raw = JSON.parse([...storage.map.values()][0]) as { v: number; data: unknown };
    expect(raw.v).toBe(BOARD_STORAGE_SCHEMA_VERSION);
    expect(raw.data).toEqual([{ id: 'm1' }]);
    expect(readBoardStorageJson('rework', VALID_SHA, { storage })).toEqual([{ id: 'm1' }]);
  });

  it('surfaces storage quota failures via onBoardStorageError listener', () => {
    const events: string[] = [];
    const off = onBoardStorageError((res, ns) => {
      if (res.quotaExceeded) events.push(ns);
    });
    const throwingStorage = {
      setItem: () => {
        const e = new Error('Quota exceeded');
        e.name = 'QuotaExceededError';
        throw e;
      },
    };
    const res = writeBoardStorageJson('annotations', VALID_SHA, [1, 2], throwingStorage);
    off();
    expect(res.ok).toBe(false);
    expect(res.quotaExceeded).toBe(true);
    expect(events).toEqual(['annotations']);
  });

  it('refuses sentinel keys across assembly, annotation, and DRC waiver stores', () => {
    expect(saveAssemblyState('default', { g1: true })).toBe(false);
    expect(loadAssemblyState('unknown')).toEqual({});
    expect(saveAnnotationsToStorage('no-board', [])).toBe(false);
    expect(loadAnnotationsFromStorage('board')).toEqual([]);
    expect(saveDrcWaivers('default', {})).toBe(false);
    expect(loadDrcWaivers('unknown')).toEqual({});
  });
});

describe('Batch 3 — >25mm stackup warning & CSV encoder', () => {
  it('warns without crushing a self-consistent >25mm thick stackup', () => {
    const xml = `
      <IPC-2581>
        <CadHeader units="MILLIMETER"/>
        <Stackup overallThickness="28">
          <StackupLayer layerOrGroupRef="TOP" materialType="COPPER" thickness="0.07" sequence="1"/>
          <StackupLayer layerOrGroupRef="CORE" materialType="FR-4" thickness="27.86" sequence="2"/>
          <StackupLayer layerOrGroupRef="BOT" materialType="COPPER" thickness="0.07" sequence="3"/>
        </Stackup>
        <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
        <Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>
        <Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>
      </IPC-2581>`;
    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repairedTotalThicknessMm).toBeCloseTo(28, 2);
    expect(result.issues.map((i) => i.code)).toContain('thick-stackup-warning');
  });

  it('escapes trimmed formula prefixes including pipe while exempting numeric literals', () => {
    expect(escapeCsvCell('  =1+1')).toBe("'  =1+1");
    expect(escapeCsvCell('|powershell')).toBe("'|powershell");
    expect(escapeCsvCell('-4.5')).toBe('-4.5');
    expect(escapeCsvCell('+12')).toBe('+12');
  });
});

describe('Batch 4 — Export leak scan & import transaction enforcement', () => {
  it('catches short <3-char forbidden tokens on word boundaries without substring false positives', () => {
    const hit = scanExportForLeaks('Pin U1 connected', {
      redacted: true,
      classification: 'EXT',
      forbiddenTokens: ['U1'],
    });
    expect(hit.clean).toBe(false);
    expect(hit.hits).toContain('U1');

    const miss = scanExportForLeaks('Component U100 connected', {
      redacted: true,
      classification: 'EXT',
      forbiddenTokens: ['U1'],
    });
    expect(miss.clean).toBe(true);
  });

  it('blocks apply() on boardShaMismatch and zero valid items, and deep-clones undoSnapshot', () => {
    const orig = [{ id: 'a', nested: { v: 1 } }];
    const txMismatch = prepareImportTransaction({
      existing: orig,
      incoming: [{ id: 'b', nested: { v: 2 } }],
      getId: (x) => x.id,
      validate: (raw) => ({ ok: true, items: raw as typeof orig, rejected: 0, errors: [] }),
      expectedBoardSha: 'a'.repeat(64),
      payloadBoardSha: 'b'.repeat(64),
    });
    orig[0].nested.v = 999;
    expect(txMismatch.undoSnapshot[0].nested.v).toBe(1);
    expect(() => txMismatch.apply()).toThrow(/SHA/i);

    const txEmpty = prepareImportTransaction({
      existing: orig,
      incoming: [],
      getId: (x) => x.id,
      validate: () => ({ ok: false, items: [], rejected: 1, errors: ['No valid items'] }),
    });
    expect(() => txEmpty.apply()).toThrow(/No valid items/i);
  });
});

describe('Batch 5 — Two-leg through-via route & A* blocked status', () => {
  it('routes through transitionViaPt when crossing board sides', () => {
    const mod = createDefaultReworkMod(1, 'white-wire');
    mod.side = 'TOP';
    mod.toSide = 'BOT';
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.transitionViaPt = { xMm: 10, yMm: 10 };
    mod.toPt = { xMm: 20, yMm: 0 };
    mod.waypoints = [];
    const route = buildReworkRoute(mod);
    expect(route.points).toHaveLength(3);
    expect(route.points[1]).toEqual({ xMm: 10, yMm: 10 });
    expect(route.lengthMm).toBeCloseTo(20 * Math.SQRT2, 3);
  });

  it('autoRouteWithStatus reports blocked when target is completely enclosed', () => {
    const mod = createDefaultReworkMod(2, 'white-wire');
    mod.side = 'TOP';
    mod.fromPt = { xMm: 0, yMm: 0 };
    mod.toPt = { xMm: 20, yMm: 0 };
    const box = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
      id, kind: 'component' as const, label: id, side: 'TOP' as const,
      minXMm: x0, minYMm: y0, maxXMm: x1, maxYMm: y1,
    });
    const walls = [
      box('wN', 15, 2, 25, 6),
      box('wS', 15, -6, 25, -2),
      box('wW', 15, -6, 18, 6),
      box('wE', 22, -6, 25, 6),
    ];
    const res = autoRouteWithStatus(mod, walls, 1.0);
    expect(res.status).toBe('blocked');
    expect(res.remainingHits).toBeGreaterThan(0);
  });
});
