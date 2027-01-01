import { describe, expect, it, vi } from 'vitest';
import {
  exportPdnAudit, redactPdnModel, serializePdnMarkdown,
} from '../plugins/pdn/pdnExport';
import { PDN_DEFAULT_THRESHOLDS, type PdnAuditResult } from '../plugins/pdn/pdnDecoupling';

const result: PdnAuditResult = {
  findings: [{
    id: 'pdn-1', category: 'load-distance', severity: 'severe',
    netName: 'SECRET_RAIL', layerName: 'TOP',
    xMm: 12.34, yMm: 56.78, measuredMm: 30.5, limitMm: 10,
    loopNh: 19.4, risk: 80, confidence: 'high',
    evidence: 'Nearest SECRET_RAIL decap to U9 is C9 at 30.50 mm.',
    suggestion: 'Move/add a decap.',
    refDes: 'U9', capRefDes: 'C9',
  }],
  score: 94, counts: { info: 0, warning: 0, severe: 1 },
  byCategory: {
    'load-distance': 1, 'loop-inductance': 0, 'cap-return': 0,
    'rail-coverage': 0, 'cap-misconnected': 0, 'plane-pair': 0,
    'depop-impact': 0,
  },
  rails: [{
    rail: 'SECRET_RAIL', loads: 1, loadPins: 2, decaps: 1, bulkCaps: 0,
    hfCaps: 1, midCaps: 0, unknownCaps: 0, knownCapacitanceF: 1e-7,
    worstLoadDistanceMm: 30.5, medianLoadDistanceMm: 30.5, loadsWithoutCap: 0,
  }],
  stats: {
    rails: 1, loads: 1, loadRails: 1, decaps: 1, capacitors: 1,
    removedDecaps: 0, truncated: false, whatIf: false,
  },
  caveats: ['Heuristic audit only.'], thresholds: PDN_DEFAULT_THRESHOLDS,
};
const model = { boardName: 'SecretBoard', exportedAtIso: '2026-12-31T00:00:00Z', result };

describe('PDN export', () => {
  it('markdown carries rails, method, findings', () => {
    const md = serializePdnMarkdown(model, { includeImages: true });
    expect(md).toContain('SECRET_RAIL');
    expect(md).toContain('pdn-heatmap.png');
    expect(md).toContain('not PDN impedance simulation');
    expect(md).toContain('100.0 nF');
  });

  it('redaction scrubs rail, coords, refDes, board, distances', () => {
    const md = serializePdnMarkdown(redactPdnModel(model), { includeImages: false });
    expect(md).not.toContain('SECRET_RAIL');
    expect(md).not.toContain('SecretBoard');
    expect(md).not.toContain('12.34');
    expect(md).not.toContain('U9');
    expect(md).not.toContain('C9');
    expect(md).not.toContain('30.50'); // measured/rail distances withheld
    expect(md).not.toContain('19.4'); // loop estimate withheld
  });

  it('redacted export downloads MD only; stale signature downloads nothing', async () => {
    const downloadText = vi.fn(); const downloadBundle = vi.fn(); const toast = vi.fn();
    const base = {
      model, signature: 'sig', localRedact: true, boardName: 'SecretBoard',
      sourceSha256: null, heatmapPngBytes: new Uint8Array([1, 2, 3]),
      heatmapJpegDataUrl: 'data:image/jpeg;base64,x',
      downloadText, downloadBundle, toast,
    };
    const ok = await exportPdnAudit({ ...base, getLiveSignature: () => 'sig' });
    expect(ok).toEqual({ ok: true, redacted: true });
    expect(downloadText).toHaveBeenCalledTimes(1);
    expect(downloadBundle).not.toHaveBeenCalled();
    expect(String(downloadText.mock.calls[0][0])).not.toContain('SECRET_RAIL');

    downloadText.mockClear();
    const stale = await exportPdnAudit({ ...base, getLiveSignature: () => 'changed' });
    expect(stale.ok).toBe(false);
    expect(downloadText).not.toHaveBeenCalled();
    expect(downloadBundle).not.toHaveBeenCalled();
  });

  it('unredacted export bundles MD+PDF+PNG zip', async () => {
    const downloadBundle = vi.fn(); const toast = vi.fn();
    const r = await exportPdnAudit({
      model, signature: 's', getLiveSignature: () => 's', localRedact: false,
      boardName: 'Board', sourceSha256: null,
      heatmapPngBytes: new Uint8Array([137, 80, 78, 71]),
      heatmapJpegDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      downloadText: vi.fn(), downloadBundle, toast,
    });
    expect(r.ok).toBe(true);
    const bytes = downloadBundle.mock.calls[0][0] as Uint8Array;
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('pdn-decoupling-audit.md');
    expect(text).toContain('pdn-decoupling-audit.pdf');
    expect(text).toContain('pdn-heatmap.png');
    expect(text).toContain('%PDF');
  });
});

describe('PDN export regressions', () => {
  it('redacted aliases stable per rail; known-C withheld; MD escaped', () => {
    const multi: PdnAuditResult = {
      ...result,
      findings: [
        result.findings[0],
        { ...result.findings[0], id: 'pdn-2', category: 'cap-return' },
        { ...result.findings[0], id: 'pdn-3', netName: 'OTHER|RAIL' },
      ],
      rails: [
        result.rails[0],
        { ...result.rails[0], rail: 'OTHER|RAIL' },
      ],
    };
    const redacted = redactPdnModel({ ...model, result: multi });
    expect(redacted.result.findings[0].netName)
      .toBe(redacted.result.rails[0].rail);
    expect(redacted.result.findings[1].netName)
      .toBe(redacted.result.findings[0].netName);
    expect(redacted.result.findings[2].netName)
      .toBe(redacted.result.rails[1].rail);
    expect(redacted.result.rails[0].knownCapacitanceF).toBeNull();
    const md = serializePdnMarkdown({ ...model, result: multi }, { includeImages: false });
    expect(md).toContain('OTHER\\|RAIL');
    expect(md).not.toContain('| OTHER|RAIL |');
  });
});
