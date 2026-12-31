import { describe, expect, it, vi } from 'vitest';
import {
  exportEmcAudit, redactEmcModel, serializeEmcMarkdown,
} from '../plugins/emc/emcExport';
import { EMC_DEFAULT_THRESHOLDS, type EmcAuditResult } from '../plugins/emc/emcStitching';

const result: EmcAuditResult = {
  findings: [{
    id: 'emc-0', category: 'via-stitch', severity: 'severe',
    netName: 'SECRET_CLK', netClass: 'high-speed', layerName: 'TOP',
    xMm: 12.34, yMm: 56.78, measuredMm: 9.5, limitMm: 1.27,
    detourMm: 19, risk: 90, confidence: 'high',
    evidence: 'Nearest ground stitch via 9.50 mm away.',
    suggestion: 'Add a ground stitch via.',
    suggestedStitch: { xMm: 13.14, yMm: 56.78 }, refDes: 'J9',
  }],
  score: 94, counts: { info: 0, warning: 0, severe: 1 },
  byCategory: {
    'via-stitch': 1, 'reference-transition': 0, 'plane-split': 0,
    'ground-island': 0, 'edge-stitch': 0, 'connector-return': 0,
    'diff-pair': 0, 'plane-perforation': 0, 'ground-density': 0, 'chassis-bond': 0,
  },
  stats: {
    signalVias: 1, groundVias: 1, highSpeedVias: 1, groundIslands: 0,
    isolatedIslands: 0, edgeSamples: 0, connectors: 0,
    truncated: false, whatIf: false,
  },
  caveats: ['Heuristic audit only.'], thresholds: EMC_DEFAULT_THRESHOLDS,
};
const model = { boardName: 'SecretBoard', exportedAtIso: '2026-12-31T00:00:00Z', result };

describe('EMC export', () => {
  it('markdown carries method, thresholds, findings', () => {
    const md = serializeEmcMarkdown(model, { includeImages: true });
    expect(md).toContain('SECRET_CLK');
    expect(md).toContain('emc-heatmap.png');
    expect(md).toContain('not EMC compliance');
  });

  it('redaction scrubs net, coords, refDes, board', () => {
    const md = serializeEmcMarkdown(redactEmcModel(model), { includeImages: false });
    expect(md).not.toContain('SECRET_CLK');
    expect(md).not.toContain('SecretBoard');
    expect(md).not.toContain('12.34');
    expect(md).not.toContain('J9');
    expect(md).not.toContain('9.50'); // measured distance withheld
    expect(md).not.toContain('19.00'); // detour withheld
  });

  it('redacted export downloads MD only; stale signature downloads nothing', async () => {
    const downloadText = vi.fn(); const downloadBundle = vi.fn(); const toast = vi.fn();
    const base = {
      model, signature: 'sig', localRedact: true, boardName: 'SecretBoard',
      sourceSha256: null, heatmapPngBytes: new Uint8Array([1, 2, 3]),
      heatmapJpegDataUrl: 'data:image/jpeg;base64,x',
      downloadText, downloadBundle, toast,
    };
    const ok = await exportEmcAudit({ ...base, getLiveSignature: () => 'sig' });
    expect(ok).toEqual({ ok: true, redacted: true });
    expect(downloadText).toHaveBeenCalledTimes(1);
    expect(downloadBundle).not.toHaveBeenCalled();
    expect(String(downloadText.mock.calls[0][0])).not.toContain('SECRET_CLK');

    downloadText.mockClear();
    const stale = await exportEmcAudit({ ...base, getLiveSignature: () => 'changed' });
    expect(stale.ok).toBe(false);
    expect(downloadText).not.toHaveBeenCalled();
    expect(downloadBundle).not.toHaveBeenCalled();
  });

  it('unredacted export bundles MD+PDF+PNG zip', async () => {
    const downloadBundle = vi.fn(); const toast = vi.fn();
    const r = await exportEmcAudit({
      model, signature: 's', getLiveSignature: () => 's', localRedact: false,
      boardName: 'Board', sourceSha256: null,
      heatmapPngBytes: new Uint8Array([137, 80, 78, 71]),
      heatmapJpegDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      downloadText: vi.fn(), downloadBundle, toast,
    });
    expect(r.ok).toBe(true);
    const bytes = downloadBundle.mock.calls[0][0] as Uint8Array;
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('emc-stitching-audit.md');
    expect(text).toContain('emc-stitching-audit.pdf');
    expect(text).toContain('emc-heatmap.png');
    expect(text).toContain('%PDF');
  });
});
