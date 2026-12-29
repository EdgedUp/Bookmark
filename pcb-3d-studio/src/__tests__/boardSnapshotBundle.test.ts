import { describe, expect, it } from 'vitest';
import { zipStore } from '../plugins/presentation/exporters';
import {
  buildAccessoriesPackZip,
  buildBoardSnapshotZip,
  crc32Bytes,
  gateBundleExport,
  isBoardSnapshotZip,
  parseAccessoriesPackZip,
  parseBoardSnapshotZip,
  zipReadStore,
  type BuiltBundleModel,
} from '../plugins/models/boardSnapshotBundle';
import type { UserAccessory } from '../plugins/models/userAccessories';
import { sha256HexSync } from '../plugins/models/sha256Hex';

const SAMPLE_SHA = 'c'.repeat(64);
const SAMPLE_DATE = '2026-12-29T12:00:00.000Z';

function makeModel(id: string, bytes: Uint8Array, name = 'spacer.stp'): BuiltBundleModel {
  return {
    meta: {
      id,
      name,
      aliases: [],
      format: 'step',
      sizeBytes: bytes.length,
      stem: name.replace(/\.[^.]+$/, ''),
      createdAt: 1,
      updatedAt: 1,
    },
    bytes,
  };
}

function makeAccessory(modelId: string): UserAccessory {
  return {
    id: 'acc-sp1',
    boardSha256: SAMPLE_SHA,
    label: 'J1 Spacer Left',
    modelId,
    side: 'TOP',
    anchor: { kind: 'component', refDes: 'J1', dxMm: -4, dyMm: 0, dzMm: 0.5, rotationDeg: [0, 0, 0] },
    scale: 1,
    visible: true,
    includeInBom: true,
    bom: { refDes: 'SP1', partNumber: 'SPACER-J1', populate: 'YES', qty: 1 },
    createdAt: 10,
    updatedAt: 10,
  };
}

describe('boardSnapshotBundle', () => {
  it('round-trips deterministic STORE ZIP entries and verifies CRC32', () => {
    const payload = new TextEncoder().encode('ISO-10303-21;STEP TEST');
    const a = zipStore([{ name: 'a.txt', data: payload }], SAMPLE_DATE);
    const b = zipStore([{ name: 'a.txt', data: payload }], SAMPLE_DATE);
    expect(Array.from(a)).toEqual(Array.from(b));

    const read = zipReadStore(a);
    expect(Array.from(read.get('a.txt') ?? [])).toEqual(Array.from(payload));
    expect(crc32Bytes(payload)).toBeGreaterThan(0);

    // Corrupt a single payload byte and ensure CRC32 check rejects it
    const corrupted = a.slice();
    corrupted[35] ^= 0xff;
    expect(() => zipReadStore(corrupted)).toThrow(/CRC mismatch/i);
  });

  it('rejects path traversal entries inside ZIP central directory', () => {
    const badZip = zipStore([{ name: '../evil.txt', data: new Uint8Array([1, 2, 3]) }], SAMPLE_DATE);
    expect(() => zipReadStore(badZip)).toThrow(/unsafe entry path/i);
  });

  it('round-trips Accessories Pack (.zip) with model binaries', () => {
    const stpBytes = new TextEncoder().encode('ISO-10303-21;HEADER;END-ISO-10303-21;');
    const model = makeModel('sha-spacer-1', stpBytes, 'j1_spacer.stp');
    const acc = makeAccessory(model.meta.id);
    const zip = buildAccessoriesPackZip({
      boardSha256: SAMPLE_SHA,
      boardName: 'TestBoard',
      exportedAtIso: SAMPLE_DATE,
      accessories: [acc],
      models: [model],
    });
    expect(isBoardSnapshotZip(zip)).toBe(false);

    const parsed = parseAccessoriesPackZip(zip);
    expect(parsed.manifest.boardSha256).toBe(SAMPLE_SHA);
    expect(parsed.accessories).toHaveLength(1);
    expect(parsed.accessories[0].bom?.refDes).toBe('SP1');
    const restored = parsed.modelBytesById.get(model.meta.id);
    expect(restored).toBeDefined();
    expect(Array.from(restored!.bytes)).toEqual(Array.from(stpBytes));
  });

  it('round-trips Reusable Board Snapshot (.zip) without and with optional source.xml', () => {
    const stpBytes = new TextEncoder().encode('STEP-DATA');
    const glbBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]);
    const model = makeModel('sha-m1', stpBytes);
    const acc = makeAccessory(model.meta.id);

    const baseArgs = {
      board: {
        schemaVersion: 1,
        boardSha256: SAMPLE_SHA,
        boardName: 'RevB_Board',
        boardThicknessMm: 1.6,
        exportedBy: 'KiCad',
        functionMode: 'ASSEMBLY',
        ipcGeometry: null,
        ipcStackup: null,
        bomRows: [],
        pins: [],
        nets: [],
      },
      sourceFileName: 'revb.xml',
      glbBytes,
      accessories: [acc],
      models: [model],
      exportedAtIso: SAMPLE_DATE,
    };

    const snapNoXml = buildBoardSnapshotZip(baseArgs);
    expect(isBoardSnapshotZip(snapNoXml)).toBe(true);
    const parsedNoXml = parseBoardSnapshotZip(snapNoXml);
    expect(parsedNoXml.manifest.schemaVersion).toBe(2);
    expect(parsedNoXml.manifest.compatibility?.boardSha256).toBe(SAMPLE_SHA);
    expect(parsedNoXml.manifest.compatibility?.models[0].modelHash).toBe(model.meta.id);
    expect(parsedNoXml.manifest.compatibility?.accessories[0].anchor).toEqual(acc.anchor);
    expect(parsedNoXml.compatibilityWarnings).toEqual([]);
    expect(parsedNoXml.manifest.includesRawXml).toBe(false);
    expect(parsedNoXml.rawXmlText).toBeNull();
    expect(parsedNoXml.glbBytes?.length).toBe(glbBytes.length);
    expect(parsedNoXml.accessories).toHaveLength(1);
    expect(parsedNoXml.modelBytesById.size).toBe(1);

    const snapWithXml = buildBoardSnapshotZip({ ...baseArgs, rawXmlText: '<IPC-2581/>' });
    const parsedWithXml = parseBoardSnapshotZip(snapWithXml);
    expect(parsedWithXml.manifest.includesRawXml).toBe(true);
    expect(parsedWithXml.rawXmlText).toBe('<IPC-2581/>');
  });

  it('fails closed on binary ZIP export when redaction policy is active or board changed', () => {
    const zip = buildAccessoriesPackZip({
      boardSha256: SAMPLE_SHA,
      boardName: 'SecretBoard',
      exportedAtIso: SAMPLE_DATE,
      accessories: [],
      models: [],
    });
    const blocked = gateBundleExport('board-snapshot', zip, 'SecretBoard', null, {
      policy: {
        redacted: true,
        classification: 'CUI',
        forbiddenTokens: ['SecretBoard'],
      },
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toMatch(/withheld/i);

    const allowed = gateBundleExport('accessories-pack', zip, 'OpenBoard', null, {
      policy: {
        redacted: false,
        classification: 'INTERNAL',
        forbiddenTokens: [],
      },
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.fileName).toBe('OpenBoard-accessories-pack.zip');

    // Cross-board export abort guard
    expect(() => gateBundleExport('board-snapshot', zip, 'OtherBoard', SAMPLE_SHA)).toThrow(/board changed/i);
  });
});

describe('bundle compatibility warnings', () => {
  it('detects a same-length model byte swap via SHA-256 (v2 manifest)', () => {
    const good = new TextEncoder().encode('STEP-DATA-AAAA');
    const swapped = new TextEncoder().encode('STEP-DATA-BBBB');
    expect(swapped.length).toBe(good.length);
    const model = makeModel(sha256HexSync(good), good);
    const acc = makeAccessory(model.meta.id);
    const board = {
      schemaVersion: 1, boardSha256: SAMPLE_SHA, boardName: 'B',
      boardThicknessMm: 1.6, exportedBy: null, functionMode: null,
      ipcGeometry: null, ipcStackup: null, bomRows: [], pins: [], nets: [],
    };
    const okZip = buildBoardSnapshotZip({
      board, sourceFileName: null, glbBytes: null,
      accessories: [acc], models: [model], exportedAtIso: SAMPLE_DATE,
    });
    expect(parseBoardSnapshotZip(okZip).compatibilityWarnings).toEqual([]);

    // Same manifest (hash + size), different bytes of identical length.
    const badZip = buildBoardSnapshotZip({
      board, sourceFileName: null, glbBytes: null,
      accessories: [acc], models: [{ meta: model.meta, bytes: swapped }],
      exportedAtIso: SAMPLE_DATE,
    });
    const parsed = parseBoardSnapshotZip(badZip);
    expect(parsed.compatibilityWarnings.some((w) => /content hash mismatch/.test(w))).toBe(true);
    expect(parsed.compatibilityWarnings.some((w) => /size mismatch/.test(w))).toBe(false);

    // Accessories pack path verifies meta.id the same way.
    const badPack = buildAccessoriesPackZip({
      boardSha256: SAMPLE_SHA, boardName: 'B', exportedAtIso: SAMPLE_DATE,
      accessories: [acc], models: [{ meta: model.meta, bytes: swapped }],
    });
    expect(parseAccessoriesPackZip(badPack).compatibilityWarnings
      .some((w) => /content hash mismatch/.test(w))).toBe(true);
  });

  it('warns on missing model bytes', () => {
    const acc = makeAccessory('missing-model-id');
    const zip = buildBoardSnapshotZip({
      board: {
        schemaVersion: 1, boardSha256: SAMPLE_SHA, boardName: 'B',
        boardThicknessMm: 1.6, exportedBy: null, functionMode: null,
        ipcGeometry: null, ipcStackup: null, bomRows: [], pins: [], nets: [],
      },
      sourceFileName: null, glbBytes: null,
      accessories: [acc], models: [], exportedAtIso: SAMPLE_DATE,
    });
    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.compatibilityWarnings.some((w) => /missing from the bundle/.test(w))).toBe(true);
  });

  it('parses a real legacy v1 manifest (no compatibility block) with a warning', () => {
    const enc = new TextEncoder();
    const acc = makeAccessory('legacy-model');
    const zip = zipStore([
      {
        name: 'manifest.json',
        data: enc.encode(JSON.stringify({
          kind: 'pcb3d-board-snapshot', schemaVersion: 1,
          boardSha256: SAMPLE_SHA, boardName: 'LegacyBoard',
          sourceFileName: null, includesRawXml: false, hasGlb: false,
          accessoryCount: 1, modelCount: 0, exportedAtIso: SAMPLE_DATE,
          // deliberately NO compatibility block: this is the v1 shape
        })),
      },
      {
        name: 'parsed-board.json',
        data: enc.encode(JSON.stringify({
          schemaVersion: 1, boardSha256: SAMPLE_SHA, boardName: 'LegacyBoard',
          boardThicknessMm: 1.6, exportedBy: null, functionMode: null,
          ipcGeometry: null, ipcStackup: null, bomRows: [], pins: [], nets: [],
        })),
      },
      {
        name: 'accessories.json',
        data: enc.encode(JSON.stringify({
          kind: 'pcb3d-accessories-pack', schemaVersion: 1,
          boardSha256: SAMPLE_SHA, boardName: 'LegacyBoard',
          exportedAtIso: SAMPLE_DATE, accessories: [acc], models: [],
        })),
      },
    ], SAMPLE_DATE);
    const parsed = parseBoardSnapshotZip(zip);
    expect(parsed.manifest.schemaVersion).toBe(1);
    expect(parsed.manifest.compatibility).toBeUndefined();
    expect(parsed.accessories).toHaveLength(1);
    expect(parsed.compatibilityWarnings.some((w) => /Legacy snapshot manifest/.test(w))).toBe(true);
  });
});
