import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleBoardParseRequest, type BoardParseWorkerResponse } from '../core/boardParseHandler';
import {
  asBoardKey,
  computeSha256Hex,
  useViewerStore,
} from '../state/viewerStore';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function makeLoadedPayload(name: string, sha: string) {
  return {
    boardName: name,
    boardSha256: sha,
    boardThicknessMm: 1.6,
    exportedBy: 'Xpedition',
    functionMode: 'ASSEMBLY',
    sampleId: null,
    conversion: null,
    glbBytes: null,
    rawXmlName: `${name}.xml`,
    rawXmlText: `<IPC-2581>${name}</IPC-2581>`,
    rawOriginalXmlText: `<IPC-2581>${name}</IPC-2581>`,
    stackupSanitization: null,
    conversionDiagnostics: null,
    lastException: null,
    geometryIndex: null,
    ipcStackup: null,
    ipcGeometry: null,
    layers: [],
    bomRows: [
      {
        id: `c/${name}`,
        refDes: 'U1',
        partNumber: 'PN-1',
        packageName: 'BGA',
        side: 'TOP' as const,
        mount: 'SMD' as const,
        populate: 'POPULATE' as const,
        pinCount: 1,
        xMm: 0,
        yMm: 0,
        rotationDeg: 0,
        extras: {},
      },
    ],
    nets: [{ id: `n/${name}`, name: 'VCC', pinCount: 1, componentCount: 1 }],
    pins: [{ id: `p/${name}`, refDes: 'U1', number: '1', name: 'VDD', netName: 'VCC' }],
    annotations: [],
    assemblyPlaced: {},
  };
}

describe('Batch 1 — Board identity live in viewerStore', () => {
  it('validates branded BoardKey strictly as 64-hex SHA-256 only', () => {
    expect(asBoardKey(SHA_A)).toBe(SHA_A);
    expect(asBoardKey(SHA_A.toUpperCase())).toBe(SHA_A);
    expect(asBoardKey('default')).toBeNull();
    expect(asBoardKey('unknown')).toBeNull();
    expect(asBoardKey('no-board')).toBeNull();
    expect(asBoardKey('board')).toBeNull();
    expect(asBoardKey('MyBoardRevA')).toBeNull();
    expect(asBoardKey('deadbeef')).toBeNull(); // 8-hex FNV is weak, never persistable
    expect(asBoardKey('a'.repeat(63))).toBeNull();
  });

  it('computes canonical SHA-256 hex digest of source bytes', async () => {
    const bytes = new TextEncoder().encode('abc');
    const digest = await computeSha256Hex(bytes);
    expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(asBoardKey(digest)).toBe(digest);
  });

  it('double-click last-wins: stale token commit and fail strictly no-op', () => {
    const store = useViewerStore.getState();
    const t1 = store.beginSession('sample', 'FirstSample');
    const t2 = store.beginSession('ipc2581', 'SecondBoard');

    expect(t2).toBeGreaterThan(t1);
    expect(store.commitBoardLoaded(t1, makeLoadedPayload('FirstSample', SHA_A))).toBe(false);
    expect(store.failBoardLoad(t1, {
      errorText: 'stale fail',
      rawXmlName: null,
      rawXmlText: null,
      rawOriginalXmlText: null,
      stackupSanitization: null,
      conversionDiagnostics: null,
      lastException: null,
    })).toBe(false);

    expect(useViewerStore.getState().session.id).toBe(t2);
    expect(store.commitBoardLoaded(t2, makeLoadedPayload('SecondBoard', SHA_B))).toBe(true);
    const s = useViewerStore.getState();
    expect(s.session.status).toBe('ready');
    expect(s.session.contentHash).toBe(SHA_B);
    expect(s.boardName).toBe('SecondBoard');
    expect(s.bomRows).toHaveLength(1);
  });

  it('failure-after-success clears ALL board-scoped state atomically (no Franken-board)', () => {
    const store = useViewerStore.getState();
    const tOk = store.beginSession('ipc2581', 'GoodBoard');
    expect(store.commitBoardLoaded(tOk, makeLoadedPayload('GoodBoard', SHA_A))).toBe(true);
    useViewerStore.getState().setHighlightedNets([{ netId: 'n/1', netName: 'VCC', color: '#ff0000' }]);
    useViewerStore.getState().setSelection({ id: 'c/GoodBoard', kind: 'component', properties: {} });

    // Now start a new load that fails (GLB -> IPC or bad IPC drop)
    const tFail = store.beginSession('ipc2581', 'BrokenBoard');
    expect(
      store.failBoardLoad(tFail, {
        errorText: 'Corrupt XML',
        rawXmlName: 'BrokenBoard.xml',
        rawXmlText: '<bad>',
        rawOriginalXmlText: '<bad>',
        stackupSanitization: null,
        conversionDiagnostics: null,
        lastException: null,
      }),
    ).toBe(true);

    const s = useViewerStore.getState();
    expect(s.session.status).toBe('error');
    expect(s.session.contentHash).toBeNull();
    expect(s.boardName).toBe('');
    expect(s.boardSha256).toBe('');
    expect(s.bomRows).toEqual([]);
    expect(s.nets).toEqual([]);
    expect(s.pins).toEqual([]);
    expect(s.layers).toEqual([]);
    expect(s.highlightedNets).toEqual([]);
    expect(s.selection).toBeNull();
    expect(s.annotations).toEqual([]);
    expect(s.assemblyPlaced).toEqual({});
    expect(s.errorText).toBe('Corrupt XML');
  });

  it('GLB -> IPC switch replaces contentHash and increments session.id cleanly', () => {
    const store = useViewerStore.getState();
    const tGlb = store.beginSession('glb', 'LegacyGlb');
    expect(store.commitBoardLoaded(tGlb, makeLoadedPayload('LegacyGlb', SHA_A))).toBe(true);
    const idGlb = useViewerStore.getState().session.id;

    const tIpc = store.beginSession('ipc2581', 'NewIpc');
    expect(store.commitBoardLoaded(tIpc, makeLoadedPayload('NewIpc', SHA_B))).toBe(true);
    const s = useViewerStore.getState();
    expect(s.session.id).toBeGreaterThan(idGlb);
    expect(s.session.sourceKind).toBe('ipc2581');
    expect(s.session.contentHash).toBe(SHA_B);
    expect(s.boardName).toBe('NewIpc');
  });

  it('store-level abort simulation (hook not mounted): stale session cannot commit', async () => {
    const store = useViewerStore.getState();
    const controller = new AbortController();
    const tSample = store.beginSession('sample', 'SlowSample');

    // Simulate a new user load arriving while the sample fetch is still in flight
    const tNew = store.beginSession('ipc2581', 'UserDropBoard');
    controller.abort();

    expect(controller.signal.aborted).toBe(true);
    expect(store.isSessionCurrent(tSample)).toBe(false);
    expect(store.isSessionCurrent(tNew)).toBe(true);
    expect(store.commitBoardLoaded(tSample, makeLoadedPayload('SlowSample', SHA_A))).toBe(false);
    expect(store.commitBoardLoaded(tNew, makeLoadedPayload('UserDropBoard', SHA_B))).toBe(true);

    const s = useViewerStore.getState();
    expect(s.session.id).toBe(tNew);
    expect(s.boardName).toBe('UserDropBoard');
    expect(s.session.contentHash).toBe(SHA_B);
  });

  it('same-name / different-content boards stay strictly isolated in viewerStore identity', () => {
    const store = useViewerStore.getState();
    const t1 = store.beginSession('ipc2581', 'REV_BOARD.xml');
    expect(store.commitBoardLoaded(t1, makeLoadedPayload('REV_BOARD.xml', SHA_A))).toBe(true);
    const id1 = useViewerStore.getState().session.id;
    const hash1 = useViewerStore.getState().session.contentHash;

    const t2 = store.beginSession('ipc2581', 'REV_BOARD.xml');
    expect(store.commitBoardLoaded(t2, makeLoadedPayload('REV_BOARD.xml', SHA_B))).toBe(true);
    const s2 = useViewerStore.getState();
    expect(s2.session.id).toBeGreaterThan(id1);
    expect(s2.session.contentHash).not.toBe(hash1);
    expect(s2.session.contentHash).toBe(SHA_B);
  });

  it('loader sequence integration: parse handler + SHA + store commit, stale token rejected', async () => {
    // Exercises the same prepare -> parseIpc worker handler and store commit
    // sequence useBoardLoader drives; the React hook/viewer WASM are not mounted.
    const xmlPath = resolve(__dirname, '../../../pcb-3d-viewer/samples/altium-ldo-pcb/LDO-PCB.cvg');
    const bytes = readFileSync(xmlPath);
    const sha = await computeSha256Hex(new Uint8Array(bytes));
    expect(asBoardKey(sha)).toBe(sha);

    const store = useViewerStore.getState();
    const stale = store.beginSession('sample', 'SlowSample');
    const token = store.beginSession('ipc2581', 'LDO-PCB');

    const prep: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 1, type: 'prepareBytes', xmlBytes: new Uint8Array(bytes).buffer, autoRepairStackup: true },
      (m) => prep.push(m),
    );
    const prepared = prep.find((m) => m.type === 'prepare');
    expect(prepared?.type).toBe('prepare');
    if (prepared?.type !== 'prepare') throw new Error('prepare failed');

    const parsed: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 2, type: 'parseIpc', effectiveXmlText: prepared.effectiveXmlText },
      (m) => parsed.push(m),
    );
    const ipc = parsed.find((m) => m.type === 'parseIpc');
    expect(ipc?.type).toBe('parseIpc');
    if (ipc?.type !== 'parseIpc') throw new Error('parseIpc failed');
    expect(ipc.ipcGeometry.components.length).toBe(5);
    expect(ipc.ipcStackup.overallThicknessMm).toBeCloseTo(0.41148, 5);

    const payload = {
      ...makeLoadedPayload('LDO-PCB', sha!),
      boardThicknessMm: ipc.ipcStackup.overallThicknessMm,
      ipcStackup: ipc.ipcStackup,
      ipcGeometry: ipc.ipcGeometry,
      rawXmlText: prepared.effectiveXmlText,
    };
    expect(store.commitBoardLoaded(stale, payload)).toBe(false);
    expect(store.commitBoardLoaded(token, payload)).toBe(true);
    const s = useViewerStore.getState();
    expect(s.session.status).toBe('ready');
    expect(s.session.contentHash).toBe(sha);
    expect(s.ipcGeometry?.components.length).toBe(5);
  });

});
