import { describe, expect, it } from 'vitest';
import type { PinToPinMetrics } from '../plugins/signals/copperPathGraph';
import type { SignalAnalysisResult } from '../plugins/signals/signalAnalyzer';
import {
  confidenceLabel, electricalLabel, pathLayers, pathViaCount,
  serializeDiffPairSummary, serializePinPathSummary,
  serializeSignalReportCsvExtended, serializeSignalReportJson,
} from '../plugins/signals/signalExport';
import type {
  DiffPairPathResult, PinPathQueryResult,
} from '../plugins/signals/signalsWorkerCore';
import {
  prepareTextExport, scanExportForLeaks, scrubExportTokens,
  type ExportPolicy,
} from '../utils/exportGateway';

function path(partial: Partial<PinToPinMetrics>): PinToPinMetrics {
  return {
    found: true,
    netName: 'USB_P',
    from: { componentRef: 'U1', pin: '1' },
    to: { componentRef: 'J1', pin: '1' },
    metric: 'length',
    lengthMm: 20,
    delayPs: 130,
    resistanceOhm: 0.048,
    hops: [
      {
        kind: 'trace', layerName: 'TOP', from: { x: 0, y: 0 }, to: { x: 10, y: 0 },
        lengthMm: 10, widthMm: 0.2, copperOz: 1, er: 4.2, isInternal: false,
        resistanceOhm: 0.024, delayPs: 65, viaPour: false, estimated: true,
      },
      {
        kind: 'via', layerName: 'TOP', toLayerName: 'BOTTOM',
        from: { x: 10, y: 0 }, to: { x: 10, y: 0 },
        lengthMm: 0, widthMm: 0, copperOz: 1, er: 4.2, isInternal: false,
        resistanceOhm: 0.0005, delayPs: 0, viaPour: false, estimated: true,
      },
      {
        kind: 'trace', layerName: 'BOTTOM', from: { x: 10, y: 0 }, to: { x: 20, y: 0 },
        lengthMm: 10, widthMm: 0.2, copperOz: 1, er: 4.2, isInternal: false,
        resistanceOhm: 0.0235, delayPs: 65, viaPour: false, estimated: true,
      },
    ],
    confidence: 'exact',
    estimated: true,
    diagnostics: ['assumed via span'],
    ...partial,
  };
}

const RESULT: SignalAnalysisResult = {
  nets: [
    {
      netId: 'net/USB_P', netName: 'USB_P', pinCount: 3, segmentCount: 3,
      totalLengthMm: 22, avgWidthMm: 0.2, minWidthMm: 0.2, viaCount: 1,
      dcResistanceOhm: 0.053, propDelayPs: 143,
      perLayer: [{
        layerName: 'TOP', lengthMm: 22, avgWidthMm: 0.2, copperOz: 1,
        resistanceOhm: 0.053, delayPs: 143,
      }],
      isEstimated: true,
    },
    {
      netId: 'net/USB_N', netName: 'USB_N', pinCount: 2, segmentCount: 1,
      totalLengthMm: 20, avgWidthMm: 0.2, minWidthMm: 0.2, viaCount: 0,
      dcResistanceOhm: 0.048, propDelayPs: 130, perLayer: [], isEstimated: true,
    },
    {
      netId: 'net/CLK', netName: 'CLK', pinCount: 2, segmentCount: 1,
      totalLengthMm: 5, avgWidthMm: 0.15, minWidthMm: 0.15, viaCount: 0,
      dcResistanceOhm: 0.02, propDelayPs: 33, perLayer: [], isEstimated: true,
    },
  ],
  diffPairs: [{
    pairKey: 'USB (_P/_N)',
    positiveNetId: 'net/USB_P', positiveNetName: 'USB_P',
    negativeNetId: 'net/USB_N', negativeNetName: 'USB_N',
    positiveLengthMm: 22, negativeLengthMm: 20,
    deltaLengthMm: 2, deltaDelayPs: 13,
  }],
  planeCrossings: [],
  totalTraceLengthMm: 47,
  totalVias: 1,
  isEstimated: true,
  source: 'ipc-total-copper',
};

const PIN_QUERY: PinPathQueryResult = {
  path: path({}),
  timing: {
    tier: 'small', segmentCount: 3, budgetMs: 5,
    buildMs: 1.25, queryMs: 0.5, cacheHit: true,
  },
};

const DIFF: DiffPairPathResult = {
  pairKey: 'USB (_P/_N)',
  skewSource: 'pin-to-pin',
  ambiguous: false,
  candidates: ['J1<->U1'],
  endpoints: {
    positiveFrom: { componentRef: 'U1', pin: '1' },
    positiveTo: { componentRef: 'J1', pin: '1' },
    negativeFrom: { componentRef: 'U1', pin: '2' },
    negativeTo: { componentRef: 'J1', pin: '2' },
  },
  positivePath: path({}),
  negativePath: path({
    netName: 'USB_N',
    from: { componentRef: 'U1', pin: '2' },
    to: { componentRef: 'J1', pin: '2' },
    lengthMm: 19.8, delayPs: 128.7, confidence: 'pour', estimated: false,
    diagnostics: [],
  }),
  deltaLengthMm: 0.2,
  deltaDelayPs: 1.3,
  deltaViaCount: 1,
  positiveStubMm: 2,
  negativeStubMm: 0.2,
  timing: [PIN_QUERY.timing, { ...PIN_QUERY.timing, cacheHit: false }],
  diagnostics: [],
};

const EXTRAS = {
  pinPath: PIN_QUERY,
  diffPairPaths: new Map([[DIFF.pairKey, DIFF]]),
  generatedAtIso: '2026-12-28T00:00:00.000Z',
};

describe('signalExport serializers', () => {
  it('path helpers count vias and layers in traversal order', () => {
    expect(pathViaCount(PIN_QUERY.path)).toBe(1);
    expect(pathLayers(PIN_QUERY.path)).toEqual(['TOP', 'BOTTOM']);
    expect(pathViaCount(null)).toBe(0);
    expect(pathLayers(undefined)).toEqual([]);
    // Length confidence and electrical estimation stay separate labels.
    expect(confidenceLabel('exact')).toContain('exact');
    expect(confidenceLabel('pour')).toContain('pour');
    expect(confidenceLabel('disconnected')).toContain('disconnected');
    expect(electricalLabel(true)).toContain('estimated');
    expect(electricalLabel(false)).toContain('stackup');
  });

  it('extended CSV keeps legacy columns first and adds pin/diff columns', () => {
    const csv = serializeSignalReportCsvExtended(RESULT, EXTRAS);
    const [header, usbP, usbN, clk] = csv.split('\n');
    expect(header.startsWith(
      'Net Name,Net ID,Pins,Segments,Total Copper Upper Bound (mm)',
    )).toBe(true);
    for (const col of [
      'Pin Path From', 'Pin Path Length (mm)', 'Pin Path Stub/Branch (mm)',
      'Pin Path Length Confidence', 'Pin Path Electrical Estimated',
      'Diff Skew Source', 'Diff Delta Length (mm)', 'Diff Delta Vias',
      'Diff Leg Stub (mm)',
    ]) {
      expect(header).toContain(col);
    }
    // Pin columns only on the queried net; stub = total - pin length.
    expect(usbP).toContain('U1.1');
    expect(usbP).toContain('20.0000');
    expect(usbP).toContain('2.0000');
    expect(usbP).toContain('TOP > BOTTOM');
    expect(usbP).toContain('exact');
    expect(usbP).toContain('pin-to-pin');
    expect(usbP).toContain('positive');
    expect(usbN).toContain('negative');
    expect(usbN).toContain('pour');
    // Pin-path columns blank on USB_N (U1.1 appears only in diff endpoints).
    const pinFromIdx = header.split(',').indexOf('Pin Path From');
    expect(usbN.split(',')[pinFromIdx]).toBe('');
    expect(usbP.split(',')[pinFromIdx]).toBe('U1.1');
    // Unrelated net gets blank pin/diff columns, not another net's data.
    expect(clk).not.toContain('pin-to-pin');
    expect(clk.split(',')).toHaveLength(header.split(',').length);
  });

  it('extended CSV without extras still emits the full header', () => {
    const csv = serializeSignalReportCsvExtended(RESULT);
    expect(csv.split('\n')).toHaveLength(4);
    expect(csv).toContain('Pin Path From');
    expect(csv).not.toContain('U1.1');
  });

  it('JSON export carries totals, pin path hops, diff analysis and timing', () => {
    const parsed = JSON.parse(serializeSignalReportJson(RESULT, EXTRAS));
    expect(parsed.kind).toBe('pcb3d-signal-report');
    expect(parsed.generatedAt).toBe('2026-12-28T00:00:00.000Z');
    expect(parsed.totals.totalCopperUpperBoundMm).toBe(47);
    expect(parsed.nets).toHaveLength(3);
    expect(parsed.pinPath.from).toBe('U1.1');
    expect(parsed.pinPath.lengthConfidence).toBe('exact');
    expect(parsed.pinPath.electricalEstimated).toBe(true);
    expect(parsed.pinPath.viaCount).toBe(1);
    expect(parsed.pinPath.layers).toEqual(['TOP', 'BOTTOM']);
    expect(parsed.pinPath.hops).toHaveLength(3);
    expect(parsed.pinPath.timing.cacheHit).toBe(true);
    const pair = parsed.diffPairs[0];
    expect(pair.totalCopper.deltaLengthMm).toBe(2);
    expect(pair.analysis.skewSource).toBe('pin-to-pin');
    expect(pair.analysis.deltaLengthMm).toBeCloseTo(0.2);
    expect(pair.analysis.deltaViaCount).toBe(1);
    expect(pair.analysis.positiveStubMm).toBe(2);
    expect(pair.analysis.endpoints.negativeTo).toBe('J1.2');
    expect(pair.analysis.negativePath.lengthConfidence).toBe('pour');
    expect(pair.analysis.negativePath.electricalEstimated).toBe(false);
  });

  it('JSON export without extras has null pinPath/analysis, not placeholders', () => {
    const parsed = JSON.parse(serializeSignalReportJson(RESULT));
    expect(parsed.pinPath).toBeNull();
    expect(parsed.diffPairs[0].analysis).toBeNull();
  });

  it('copy summaries separate confidence from electrical estimation', () => {
    const pin = serializePinPathSummary(PIN_QUERY, 22);
    expect(pin).toContain('USB_P U1.1 -> J1.1');
    expect(pin).toContain('stub/branch 2.000 mm');
    expect(pin).toContain('Length: exact copper path');
    expect(pin).toContain('Electrical: estimated');
    expect(pin).toContain('cache hit');
    const diff = serializeDiffPairSummary(DIFF);
    expect(diff).toContain('skew source pin-to-pin');
    expect(diff).toContain('Delta length 0.200 mm');
    expect(diff).toContain('Delta vias 1');
  });

  it('redacted CSV/JSON survive the exportGateway scrub + leak scan', () => {
    const policy: ExportPolicy = {
      redacted: true,
      classification: 'Internal',
      forbiddenTokens: ['USB_P', 'USB_N', 'U1', 'J1', 'TOP', 'BOTTOM', 'SECRET_BOARD'],
    };
    for (const [format, content] of [
      ['csv', serializeSignalReportCsvExtended(RESULT, EXTRAS)],
      ['json', serializeSignalReportJson(RESULT, EXTRAS)],
      ['txt', serializePinPathSummary(PIN_QUERY, 22)],
    ] as const) {
      const prepared = prepareTextExport(
        {
          format,
          label: 'SECRET_BOARD-signals',
          policy,
          boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: null },
        },
        content,
      );
      expect(prepared.ok).toBe(true);
      if (!prepared.ok) throw new Error(prepared.reason);
      expect(prepared.fileName).toMatch(/^redacted-/);
      expect(prepared.content).not.toContain('USB_P');
      expect(prepared.content).not.toContain('SECRET_BOARD');
      expect(scanExportForLeaks(prepared.content, policy).clean).toBe(true);
      const scrubbed = scrubExportTokens(content, policy);
      expect(scrubbed.replacements).toBeGreaterThan(0);
      expect(scanExportForLeaks(scrubbed.text, policy).clean).toBe(true);
    }
  });
});
