import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GeometryBox, GeometryIndex } from '../core/geometryIndex';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildEcadCoordsCsv,
  buildNetlistCsv,
  buildNetlistJson,
  CrossBoardExportError,
  downloadTextFile,
  formatElementCoordsMm,
  copyToClipboard,
  safeFileStem,
} from '../utils/exportPipeline';
import { registerActiveExportContextProvider } from '../utils/exportGateway';

describe('exportPipeline', () => {
  it('converts glTF metres into board mm coordinates with Y-flip and formats strings', () => {
    const box: GeometryBox = {
      min: [0.009, 0.0008, -0.006],
      max: [0.011, 0.0016, -0.004],
      center: [0.01, 0.0012, -0.005],
    };
    const formatted = formatElementCoordsMm(box);
    expect(formatted.xMm).toBeCloseTo(10, 4);
    expect(formatted.yMm).toBeCloseTo(5, 4);
    expect(formatted.zMm).toBeCloseTo(1.2, 4);
    expect(formatted.sizeXMm).toBeCloseTo(2, 4);
    expect(formatted.sizeYMm).toBeCloseTo(2, 4);
    expect(formatted.xyText).toBe('10.000, 5.000');
    expect(formatted.xyzText).toBe('10.000, 5.000, 1.200');
  });

  it('builds ECAD centroid CSV with mm and mil columns', () => {
    const rows: BomRow[] = [
      {
        id: 'comp/U1',
        refDes: 'U1',
        partNumber: 'LM1117,3V3',
        packageName: 'SOT-223',
        side: 'TOP',
        mount: 'SMT',
        populate: 'YES',
        pinCount: 4,
        extras: {},
      },
      {
        id: 'comp/R1',
        refDes: 'R1',
        partNumber: '10K',
        packageName: '0603',
        side: 'BOTTOM',
        mount: 'SMT',
        populate: 'YES',
        pinCount: 2,
        extras: {},
      },
    ];
    const index: GeometryIndex = {
      count: 1,
      getBoardBounds: () => null,
      getBox: (id) =>
        id === 'comp/U1'
          ? {
              min: [0.024, 0, -0.013],
              max: [0.0268, 0.0015, -0.0124],
              center: [0.0254, 0.00075, -0.0127],
            }
          : null,
    };

    const csv = buildEcadCoordsCsv(rows, index);
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Center X (mm),Center Y (mm),Center Z (mm),Center X (mil),Center Y (mil)');
    expect(lines[1]).toContain('"LM1117,3V3"');
    expect(lines[1]).toContain('25.4000,12.7000,0.7500,1000.00,500.00');
    expect(lines[2]).toContain('R1,10K,0603,BOTTOM,SMT,,,,,,,,2');
  });

  it('builds netlist JSON and CSV with pin membership', () => {
    const nets: NetSummary[] = [
      { id: 'net/GND', name: 'GND', pinCount: 2 },
      { id: 'net/VIN', name: 'VIN', pinCount: 1 },
    ];
    const pins: PinSummary[] = [
      { id: 'pin/U1/1', componentId: 'comp/U1', refDes: 'U1', number: '1', name: 'GND', netId: 'net/GND', netName: 'GND' },
      { id: 'pin/C1/2', componentId: 'comp/C1', refDes: 'C1', number: '2', name: '2', netId: 'net/GND', netName: 'GND' },
      { id: 'pin/U1/3', componentId: 'comp/U1', refDes: 'U1', number: '3', name: 'IN', netId: 'net/VIN', netName: 'VIN' },
      { id: 'pin/TP1/1', componentId: 'comp/TP1', refDes: 'TP1', number: '1', name: 'NC', netId: null, netName: null },
    ];

    const parsed = JSON.parse(buildNetlistJson('LDO-PCB', nets, pins));
    expect(parsed.board).toBe('LDO-PCB');
    expect(parsed.netCount).toBe(2);
    expect(parsed.pinCount).toBe(4);
    expect(parsed.nets[0].nodes).toHaveLength(2);
    expect(parsed.nets[1].nodes[0].refDes).toBe('U1');

    const csvLines = buildNetlistCsv(nets, pins).split('\n');
    expect(csvLines).toHaveLength(4);
    expect(csvLines[0]).toBe('Net Name,Net ID,RefDes,Pin Number,Pin Name');
    expect(csvLines[1]).toBe('GND,net/GND,U1,1,GND');
    expect(csvLines[3]).toBe('VIN,net/VIN,U1,3,IN');
  });

  it('sanitizes filenames cleanly', () => {
    expect(safeFileStem('LDO Rev A / Test!')).toBe('LDO_Rev_A_Test_');
    expect(safeFileStem('')).toBe('pcb-board');
  });

  afterEach(() => {
    registerActiveExportContextProvider(null);
    vi.unstubAllGlobals();
  });

  it('copy redaction is monotonic: local off cannot disable global on; local on scrubs', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'Internal', forbiddenTokens: ['SECRET_NET', 'U99'] },
      boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: null },
    }));
    expect(await copyToClipboard('net SECRET_NET pin U99.1', { policy: { redacted: false, classification: 'Internal' } })).toEqual({ ok: true });
    expect(written[0]).not.toContain('SECRET_NET');
    expect(written[0]).not.toContain('U99');

    registerActiveExportContextProvider(() => ({
      policy: { redacted: false, classification: 'Internal', forbiddenTokens: ['SECRET_NET'] },
      boardIdentity: { boardName: '', sourceSha256: null },
    }));
    expect(await copyToClipboard('net SECRET_NET', { policy: { redacted: true, classification: 'Internal' } })).toEqual({ ok: true });
    expect(written[1]).not.toContain('SECRET_NET');
    expect(await copyToClipboard('net SECRET_NET')).toEqual({ ok: true });
    expect(written[2]).toBe('net SECRET_NET');
  });

  it('classification is monotonic: stricter local wins, local cannot lower global', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'Internal', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'ITAR' } })).toEqual({ ok: true });
    expect(written[0]).toContain('ITAR');

    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'ITAR', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'Internal' } })).toEqual({ ok: true });
    expect(written[1]).toContain('ITAR');
    expect(written[1]).not.toContain('Internal');
  });


  it('copy policy block returns structured policy reason, not clipboard failure', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'Internal', forbiddenTokens: ['TOK'] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    const res = await copyToClipboard('net TOK here');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('policy');
    expect(res.message).toContain('leak scanner');
    expect(written).toEqual([]);
  });

  it('unknown classification fails closed and is preserved over ITAR/Internal floor', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'EXPORT CONTROLLED', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'Internal' } })).toEqual({ ok: true });
    expect(written[0]).toContain('EXPORT CONTROLLED');
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'ITAR', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'SECRET' } })).toEqual({ ok: true });
    expect(written[1]).toContain('SECRET');
  });

  it('whitespace-only classification is ignored, never erases the real marking', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'ITAR', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: '   ' } })).toEqual({ ok: true });
    expect(written[0]).toContain('ITAR');

    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: '  ', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'CONFIDENTIAL' } })).toEqual({ ok: true });
    expect(written[1]).toContain('CONFIDENTIAL');
    // Both blank: fail closed to the Internal floor, not a blank marking.
    expect(await copyToClipboard('hello', { policy: { redacted: true, classification: ' ' } })).toEqual({ ok: true });
    expect(written[2]).toContain('Internal');
  });

  it('two different unknown markings are both preserved, not downgraded', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'EXPORT CONTROLLED', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(await copyToClipboard('hello', { policy: { redacted: true, classification: 'SECRET//NOFORN' } })).toEqual({ ok: true });
    } finally {
      // Both unknown labels appear in the warning, not just the first.
      const messages = warn.mock.calls.map((c) => String(c[0])).join('\n');
      warn.mockRestore();
      expect(messages).toContain('EXPORT CONTROLLED');
      expect(messages).toContain('SECRET//NOFORN');
    }
    expect(written[0]).toContain('EXPORT CONTROLLED');
    expect(written[0]).toContain('SECRET//NOFORN');
  });

  it('copy policy message does not embed forbidden tokens', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    registerActiveExportContextProvider(() => ({
      policy: { redacted: true, classification: 'Internal', forbiddenTokens: ['SECRET_NET_XYZ', 'TOK'] },
      boardIdentity: { boardName: 'B', sourceSha256: null },
    }));
    // 'TOK' remains via the scrub alias (TOK-001), so the fail-closed
    // scanner blocks; the surfaced message must name neither token.
    const res = await copyToClipboard('net SECRET_NET_XYZ here');
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('policy');
    expect(res.message).toContain('leak scanner');
    expect(res.message).not.toContain('SECRET_NET_XYZ');
    expect(res.message).not.toContain('TOK');
    expect(written).toEqual([]);
  });

  it('cross-board guard fail-closes null/mismatch with structured copy result', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    const sha = 'a'.repeat(64);
    registerActiveExportContextProvider(() => ({
      policy: { redacted: false, classification: 'Internal', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: sha },
    }));
    expect(await copyToClipboard('x', { sourceSha256: sha })).toEqual({ ok: true });
    const mismatch = await copyToClipboard('x', { sourceSha256: 'b'.repeat(64) });
    expect(mismatch.ok).toBe(false); expect(mismatch.reason).toBe('cross-board');
    const capturedNull = await copyToClipboard('x', { sourceSha256: null });
    expect(capturedNull.ok).toBe(false); expect(capturedNull.reason).toBe('cross-board');
    registerActiveExportContextProvider(() => ({
      policy: { redacted: false, classification: 'Internal', forbiddenTokens: [] },
      boardIdentity: { boardName: '', sourceSha256: null },
    }));
    const boardGone = await copyToClipboard('x', { sourceSha256: sha });
    expect(boardGone.ok).toBe(false); expect(boardGone.reason).toBe('cross-board');
    expect(await copyToClipboard('x', { sourceSha256: null })).toEqual({ ok: true });
    expect(written).toEqual(['x', 'x']);
  });

  it('cross-board abort is typed; unrelated mergePolicy errors rethrow', async () => {
    const written: string[] = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => { written.push(t); } } });
    const sha = 'a'.repeat(64);
    registerActiveExportContextProvider(() => ({
      policy: { redacted: false, classification: 'Internal', forbiddenTokens: [] },
      boardIdentity: { boardName: 'B', sourceSha256: sha },
    }));
    // The typed error maps to the structured cross-board copy result...
    const mismatch = await copyToClipboard('x', { sourceSha256: 'b'.repeat(64) });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reason).toBe('cross-board');
    // ...and propagates as CrossBoardExportError from download paths.
    expect(() => downloadTextFile('x', 'x.txt', 'text/plain', { sourceSha256: 'b'.repeat(64) }))
      .toThrow(CrossBoardExportError);

    // An unrelated failure inside mergePolicy (broken context provider)
    // must not be mislabeled cross-board: copy rethrows it verbatim.
    registerActiveExportContextProvider(() => {
      throw new Error('provider exploded');
    });
    await expect(copyToClipboard('x')).rejects.toThrow('provider exploded');
    await expect(copyToClipboard('x')).rejects.not.toThrow(CrossBoardExportError);
    expect(() => downloadTextFile('x', 'x.txt')).toThrow('provider exploded');
    expect(written).toEqual([]);
  });
});
