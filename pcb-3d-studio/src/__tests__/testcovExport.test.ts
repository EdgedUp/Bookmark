import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import { runTestCoverageAudit } from '../plugins/testcov/testCoverage';
import {
  exportTestcovAudit, redactTestcovModel, serializeTestcovMarkdown,
  type TestcovExportModel,
} from '../plugins/testcov/testcovExport';

const geometry = {
  unit: 'MILLIMETER', conductorLayers: ['TOP', 'BOTTOM'], layerSides: {},
  profileOutline: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
  boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 80 },
  traces: [], polygons: [], packages: [], netPins: {},
  components: [
    { refDes: 'U1', part: '', packageRef: 'QFN', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: null, x: 20, y: 20, rotationDeg: 0 },
    { refDes: 'U2', part: '', packageRef: 'QFN', layerRef: 'TOP', side: 'TOP', mountType: 'SMT', heightMm: null, x: 60, y: 20, rotationDeg: 0 },
  ],
  pads: [
    { layerName: 'TOP', net: 'SECRET_PWR', x: 20, y: 20, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U1', pin: '1' },
    { layerName: 'TOP', net: 'SECRET_PWR', x: 60, y: 20, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, componentRef: 'U2', pin: '1' },
  ],
  holes: [],
} as unknown as IpcBoardGeometry;

function model(): TestcovExportModel {
  return {
    boardName: 'SecretBoard', exportedAtIso: '2027-01-01T00:00:00.000Z',
    result: runTestCoverageAudit(geometry),
  };
}

describe('testcov export', () => {
  it('markdown carries coverage, class table, thresholds', () => {
    const md = serializeTestcovMarkdown(model(), { includeImages: true });
    expect(md).toContain('# Test Coverage / Probe Access Audit');
    expect(md).toContain('Coverage by net class');
    expect(md).toContain('SECRET_PWR');
    expect(md).toContain('testcov-heatmap.png');
  });

  it('redaction aliases nets and withholds geometry', () => {
    const md = serializeTestcovMarkdown(
      redactTestcovModel(model()), { includeImages: false });
    expect(md).not.toContain('SECRET_PWR');
    expect(md).not.toContain('SecretBoard');
    expect(md).toContain('NET-1');
    expect(md).toContain('withheld (redaction)');
    expect(md).not.toContain('(0.00, 0.00)');
  });

  it('stale signature downloads nothing', async () => {
    const downloads: string[] = [];
    const r = await exportTestcovAudit({
      model: model(), signature: 'a', getLiveSignature: () => 'b',
      localRedact: false, boardName: 'SecretBoard', sourceSha256: null,
      heatmapPngBytes: new Uint8Array([1]), heatmapJpegDataUrl: 'data:,',
      downloadText: (_c, f) => downloads.push(f),
      downloadBundle: (_b, f) => downloads.push(f),
      toast: () => {},
    });
    expect(r.ok).toBe(false);
    expect(downloads).toHaveLength(0);
  });

  it('redacted export is markdown only; unredacted is a zip bundle', async () => {
    const texts: string[] = []; const bundles: string[] = [];
    const base = {
      model: model(), signature: 'a', getLiveSignature: () => 'a',
      boardName: 'SecretBoard', sourceSha256: null,
      heatmapPngBytes: new Uint8Array([137, 80, 78, 71]),
      heatmapJpegDataUrl: 'data:image/jpeg;base64,/9j/',
      downloadText: (_c: string, f: string) => texts.push(f),
      downloadBundle: (_b: Uint8Array, f: string) => bundles.push(f),
      toast: () => {},
    };
    const red = await exportTestcovAudit({ ...base, localRedact: true });
    expect(red).toEqual({ ok: true, redacted: true });
    expect(texts).toEqual(['test-coverage-audit.md']);
    expect(bundles).toHaveLength(0);
    const full = await exportTestcovAudit({ ...base, localRedact: false });
    expect(full.ok).toBe(true);
    expect(bundles).toHaveLength(1);
    expect(bundles[0]).toMatch(/\.zip$/);
  });
});
