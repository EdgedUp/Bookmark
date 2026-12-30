import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
} from '../core/conversionDiagnostics';
import {
  buildImportReport,
  formatImportSummaryChip,
  redactImportReport,
  serializeRedactedImportReportJson,
} from '../core/importReport';
import type { StackupSanitizationSummary } from '../core/ipcStackupSanitizerTypes';
import { useViewerStore } from '../state/viewerStore';
import { resolveConversionToleranceDetails } from '../utils/conversionTolerance';
import {
  BoardImportError,
  HARD_MAX_XML_BYTES,
  LARGE_XML_WARN_BYTES,
  classifyImportError,
  preflightValidateIpc2581,
  readPreflightSlices,
} from '../utils/importErrors';
import { restorePreviousBoardScene } from '../utils/importTransaction';
import { resolveBoardImportFailure } from '../utils/importTransaction';

function makeStackupSummary(overrides: Partial<StackupSanitizationSummary> = {}): StackupSanitizationSummary {
  return {
    repaired: false,
    issues: [],
    unit: 'MILLIMETER',
    layerCount: 2,
    copperLayerCount: 2,
    dielectricLayerCount: 1,
    stackupEntryCount: 3,
    uniqueStackupLayerCount: 3,
    duplicateStackupEntryCount: 0,
    functionCounts: {},
    overallRawThickness: 1.6,
    rawTotalThickness: 1.6,
    rawTotalThicknessMm: 1.6,
    repairedTotalThicknessMm: 1.6,
    overallThicknessMm: 1.6,
    rawToOverallRatio: 1,
    medianCopperRawThickness: 0.035,
    medianCopperThicknessMm: 0.035,
    medianDielectricThicknessMm: 1.53,
    appliedScale: null,
    appliedScaleReason: null,
    scaleCandidates: [],
    synthesizedDielectricCount: 0,
    synthesizedDielectricThicknessMm: null,
    diagnosticLayers: [],
    diagnosticsText: '',
    ...overrides,
  };
}

function makeLoadedPayload(boardName: string, sha: string) {
  return {
    boardName,
    boardSha256: sha,
    boardThicknessMm: 1.6,
    exportedBy: 'KiCad',
    functionMode: 'FULL',
    sampleId: null,
    conversion: null,
    glbBytes: null,
    rawXmlName: `${boardName}.xml`,
    rawXmlText: `<IPC-2581 revision="B"/>`,
    rawOriginalXmlText: `<IPC-2581 revision="B"/>`,
    stackupSanitization: null,
    conversionDiagnostics: null,
    lastException: null,
    geometryIndex: null,
    ipcStackup: null,
    ipcGeometry: null,
    layers: [],
    bomRows: [{ id: 'cmp/U1', refDes: 'U1', partNumber: 'LM358', packageName: 'SOIC-8', side: 'TOP', mount: 'SMT', pinCount: 8, value: '', description: '' }],
    nets: [{ id: 'net/VCC', name: 'VCC', pinCount: 1 }],
    pins: [],
    annotations: [],
    assemblyPlaced: {},
  };
}

const VALID_XML =
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<IPC-2581 revision="C"><CadHeader units="MILLIMETER"/>' +
  '<Ecad><CadData><Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/><Step name="s"/></CadData></Ecad>' +
  '</IPC-2581>';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

describe('ImportReport builder and chip formatting', () => {
  it('produces High confidence and "Clean import" when diagnostics are clean', () => {
    const tol = resolveConversionToleranceDetails(100_000, 120);
    const report = buildImportReport({
      boardName: 'CleanBoard',
      fileName: 'CleanBoard.xml',
      conversionDiagnostics: null,
      stackupSanitization: makeStackupSummary(),
      tolerance: tol,
    });
    expect(report.confidence).toBe('High');
    expect(report.summaryChipText).toBe('Clean import');
    expect(report.categories.totalDropped).toBe(0);
    expect(report.categories.totalRepaired).toBe(0);
    expect(report.tolerance?.tierIndex).toBe(0);
    expect(report.tolerance?.toleranceUm).toBe(5);
  });

  it('produces Medium confidence with repairs chip when auto-repairs and unsupported elements occur', () => {
    const diag = buildConversionDiagnosticBundle({
      rawXmlText: VALID_XML,
      warnings: [
        { message: 'Unsupported primitive `CustomSlot` encountered', occurrences: 2 } as unknown as never,
      ],
      fileName: 'Repaired.xml',
      boardName: 'Repaired',
    });
    const report = buildImportReport({
      boardName: 'Repaired',
      fileName: 'Repaired.xml',
      conversionDiagnostics: diag,
      stackupSanitization: makeStackupSummary({
        repaired: true,
        issues: [
          {
            code: 'missing-dielectric-thickness-filled',
            message: 'Filled missing dielectric thickness on CORE_SECRET',
            layerName: 'CORE_SECRET',
          },
        ],
      }),
      compatibility: {
        pinRefCaseNormalizations: 1,
        ordinalPinPackages: 1,
        ordinalPinsNormalized: 1,
        drillPrimitiveRefsUnresolved: 0,
      },
      tolerance: resolveConversionToleranceDetails(21 * 1024 * 1024, 41_000),
    });
    expect(report.confidence).toBe('Medium');
    expect(report.categories.totalRepaired).toBe(3);
    expect(report.categories.repairedFeatures.stackup).toBe(1);
    expect(report.categories.repairedFeatures['pinref-case']).toBe(1);
    expect(report.categories.repairedFeatures['ordinal-pins']).toBe(1);
    expect(report.unsupportedElements).toContain('CustomSlot');
    expect(report.summaryChipText).toBe('Imported with 3 repairs · 1 unsupported');
    expect(report.tolerance?.tierIndex).toBe(3);
    expect(report.tolerance?.toleranceUm).toBe(25);
  });

  it('produces Low confidence when features are dropped, dielectrics synthesized, or exceptions happen', () => {
    const ex = createConversionExceptionRecord(new Error('Boom'), VALID_XML, 'Converting');
    const diag = buildConversionDiagnosticBundle({
      rawXmlText: VALID_XML,
      warnings: [
        { message: 'Skipped invalid arc on TOP', occurrences: 3 } as unknown as never,
      ],
      exception: ex,
      fileName: 'Broken.xml',
      boardName: 'Broken',
    });
    const report = buildImportReport({
      boardName: 'Broken',
      fileName: 'Broken.xml',
      conversionDiagnostics: diag,
      stackupSanitization: makeStackupSummary({
        repaired: true,
        issues: [{ code: 'dielectric-layers-synthesized', message: 'Synthesized 1 dielectric layer' }],
      }),
      compatibility: {
        pinRefCaseNormalizations: 0,
        ordinalPinPackages: 0,
        ordinalPinsNormalized: 0,
        drillPrimitiveRefsUnresolved: 2,
      },
    });
    expect(report.confidence).toBe('Low');
    expect(report.categories.totalDropped).toBe(5);
    expect(report.categories.droppedFeatures.geometry).toBe(3);
    expect(report.categories.droppedFeatures['drill-ref']).toBe(2);
    expect(report.exceptionCount).toBe(1);
    expect(report.confidenceReasons.some((r) => /exception/i.test(r))).toBe(true);
    expect(report.confidenceReasons.some((r) => /dropped/i.test(r))).toBe(true);
  });

  it('formats singular/plural chip labels accurately', () => {
    expect(formatImportSummaryChip({
      confidence: 'Medium',
      totalRepaired: 1,
      totalDropped: 0,
      unsupportedCount: 0,
      warningCount: 0,
      exceptionCount: 0,
    })).toBe('Imported with 1 repair');
    expect(formatImportSummaryChip({
      confidence: 'Medium',
      totalRepaired: 3,
      totalDropped: 0,
      unsupportedCount: 0,
      warningCount: 0,
      exceptionCount: 0,
    })).toBe('Imported with 3 repairs');
  });

  it('does not downgrade confidence or count LogicalNet skips as dropped/unsupported', () => {
    const logicalNetOnly = buildImportReport({
      boardName: 'TEST_BOARD',
      fileName: 'test.xml',
      conversionDiagnostics: {
        version: 1,
        generatedAt: '2026-01-01T00:00:00.000Z',
        fileName: 'test.xml',
        boardName: 'TEST_BOARD',
        rawXmlChars: 100,
        rawXmlBytes: 100,
        rawXmlLines: 10,
        uniqueWarningCount: 1,
        totalOccurrences: 2436,
        exceptionCount: 0,
        warnings: [
          {
            index: 0,
            source: 'converter',
            message: 'skipped unknown element LogicalNet in Step',
            occurrences: 2436,
            line: 1,
            offset: 0,
            resolution: 'matched',
            matchedSymbol: null,
            matchedTag: null,
            snippet: null,
            additionalOccurrences: [],
            additionalScanLimit: null,
          },
        ],
        exception: null,
        headerSnapshot: { cadHeader: null, layers: [], specs: [], stackup: null, glbLayers: [] },
        redacted: false,
      },
      stackupSanitization: null,
    });
    expect(logicalNetOnly.confidence).toBe('High');
    expect(logicalNetOnly.categories.totalDropped).toBe(0);
    expect(logicalNetOnly.unsupportedElements).toEqual([]);
    expect(logicalNetOnly.summaryChipText).toBe('Clean import');
    expect(logicalNetOnly.warningTotalOccurrences).toBe(2436);
    expect(logicalNetOnly.confidenceReasons.some((r) => /<LogicalNet>/.test(r))).toBe(true);

    // Alongside one real non-LogicalNet warning, confidence is Medium (not Low).
    const withRealWarning = buildImportReport({
      boardName: 'TEST_BOARD',
      fileName: 'test.xml',
      conversionDiagnostics: {
        version: 1,
        generatedAt: '2026-01-01T00:00:00.000Z',
        fileName: 'test.xml',
        boardName: 'TEST_BOARD',
        rawXmlChars: 100,
        rawXmlBytes: 100,
        rawXmlLines: 10,
        uniqueWarningCount: 2,
        totalOccurrences: 2437,
        exceptionCount: 0,
        warnings: [
          {
            index: 0,
            source: 'converter',
            message: 'skipped unknown element LogicalNet in Step',
            occurrences: 2436,
            line: 1,
            offset: 0,
            resolution: 'matched',
            matchedSymbol: null,
            matchedTag: null,
            snippet: null,
            additionalOccurrences: [],
            additionalScanLimit: null,
          },
          {
            index: 1,
            source: 'converter',
            message: 'negative layers are drawn as positive',
            occurrences: 1,
            line: 2,
            offset: 10,
            resolution: 'matched',
            matchedSymbol: null,
            matchedTag: null,
            snippet: null,
            additionalOccurrences: [],
            additionalScanLimit: null,
          },
        ],
        exception: null,
        headerSnapshot: { cadHeader: null, layers: [], specs: [], stackup: null, glbLayers: [] },
        redacted: false,
      },
      stackupSanitization: null,
    });
    expect(withRealWarning.confidence).toBe('Medium');
    expect(withRealWarning.summaryChipText).toBe('Imported with 1 warning');
  });

  it('redacts proprietary identifiers and exports valid JSON via ExportGateway', () => {
    const report = buildImportReport({
      boardName: 'FLIGHT_CTRL_SECRET',
      fileName: 'FLIGHT_CTRL_SECRET_rev3.xml',
      conversionDiagnostics: null,
      stackupSanitization: makeStackupSummary({
        repaired: true,
        issues: [
          {
            code: 'thickness-unit-rescaled',
            message: 'Rescaled layer PWR_PLANE_ALPHA on FLIGHT_CTRL_SECRET',
            layerName: 'PWR_PLANE_ALPHA',
          },
        ],
      }),
    });

    const redacted = redactImportReport(report);
    expect(redacted.boardName).toBe('REDACTED_BOARD');
    expect(redacted.fileName).toBe('REDACTED_FILE');
    expect(redacted.stackupActions[0].layerName).toBe('REDACTED_LAYER_1');
    expect(redacted.stackupActions[0].message).not.toContain('PWR_PLANE_ALPHA');
    expect(redacted.stackupActions[0].message).not.toContain('FLIGHT_CTRL_SECRET');

    const exported = serializeRedactedImportReportJson(report, {
      policy: {
        redacted: true,
        classification: 'ITAR',
        forbiddenTokens: ['FLIGHT_CTRL_SECRET', 'PWR_PLANE_ALPHA'],
      },
      boardIdentity: {
        boardName: 'FLIGHT_CTRL_SECRET',
        sourceSha256: SHA_A,
      },
    });
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      expect(exported.json).not.toContain('FLIGHT_CTRL_SECRET');
      expect(exported.json).not.toContain('PWR_PLANE_ALPHA');
      const parsed = JSON.parse(exported.json) as Record<string, unknown>;
      expect(parsed.boardName).toBe('REDACTED_BOARD');
      expect(parsed._exportManifest).toBeDefined();
    }
  });
});

describe('preflightValidateIpc2581 and classifyImportError', () => {
  it('accepts valid 21 MB IPC-2581 files and rejects files above hard limit', () => {
    const ok21Mb = preflightValidateIpc2581(
      { name: 'testcase10-RevC-Full.xml', size: 21 * 1024 * 1024 },
      VALID_XML,
      VALID_XML,
    );
    expect(ok21Mb).toEqual({ ok: true, revision: 'C', warnLargeFile: false });

    const warn60Mb = preflightValidateIpc2581(
      { name: 'huge.xml', size: LARGE_XML_WARN_BYTES + 1024 },
      VALID_XML,
      VALID_XML,
    );
    expect(warn60Mb).toEqual({ ok: true, revision: 'C', warnLargeFile: true });

    const tooLarge = preflightValidateIpc2581({
      name: 'gigantic.xml',
      size: HARD_MAX_XML_BYTES + 1,
    });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) {
      expect(tooLarge.error.kind).toBe('file-too-large');
      expect(tooLarge.error.hardBlocked).toBe(true);
      expect(tooLarge.error.retryable).toBe(false);
    }
  });

  it('rejects non-IPC-2581 files with a clear specific message', () => {
    const html = preflightValidateIpc2581(
      { name: 'index.html', size: 128 },
      '<!doctype html><html><body>Not a board</body></html>',
      '</body></html>',
    );
    expect(html.ok).toBe(false);
    if (!html.ok) {
      expect(html.error.kind).toBe('not-ipc2581');
      expect(html.error.message).toContain('IPC-2581');
    }

    const commentedOnly = preflightValidateIpc2581(
      { name: 'fake.xml', size: 64 },
      '<!-- <IPC-2581 revision="C"> --><Other/>',
      '</Other>',
    );
    expect(commentedOnly.ok).toBe(false);
    if (!commentedOnly.ok) expect(commentedOnly.error.kind).toBe('not-ipc2581');
  });

  it('rejects truncated XML (missing closing tag or unclosed comment/tag)', () => {
    const truncated = preflightValidateIpc2581(
      { name: 'partial.xml', size: 200 },
      '<IPC-2581 revision="B"><CadHeader units="MM"/><Ecad><CadData>',
      '<Layer name="TOP"',
    );
    expect(truncated.ok).toBe(false);
    if (!truncated.ok) {
      expect(truncated.error.kind).toBe('truncated-xml');
      expect(truncated.error.message).toContain('</IPC-2581>');
    }
  });

  it('rejects unsupported IPC-2581 revisions', () => {
    const rev = preflightValidateIpc2581(
      { name: 'future.xml', size: 200 },
      '<IPC-2581 revision="Z"><CadHeader units="MM"/></IPC-2581>',
      '</IPC-2581>',
    );
    expect(rev.ok).toBe(false);
    if (!rev.ok) {
      expect(rev.error.kind).toBe('unsupported-revision');
      expect(rev.error.message).toContain('"Z"');
    }
  });

  it('classifies worker crash (retryable), out-of-memory, converter busy, and BoardImportError', () => {
    const workerCrash = classifyImportError(new Error('Board parse worker crashed'), {
      fileName: 'board.xml',
      stage: 'Normalizing exporter syntax...',
    });
    expect(workerCrash.kind).toBe('worker-crash');
    expect(workerCrash.retryable).toBe(true);

    const oom = classifyImportError(new RangeError('Array buffer allocation failed'), {
      fileName: 'dense.xml',
    });
    expect(oom.kind).toBe('out-of-memory');
    expect(oom.retryable).toBe(false);

    const wasmOom = classifyImportError(new Error('RuntimeError: memory access out of bounds'));
    expect(wasmOom.kind).toBe('out-of-memory');

    const busy = classifyImportError(new Error('attempted to take ownership of Rust value while it was borrowed'));
    expect(busy.kind).toBe('converter-busy');
    expect(busy.retryable).toBe(true);

    const wrapped = classifyImportError(new BoardImportError(workerCrash));
    expect(wrapped).toEqual(workerCrash);
  });
});

describe('transactional board import preservation', () => {
  beforeEach(() => {
    const s = useViewerStore.getState();
    const t = s.beginSession('ipc2581', 'reset');
    s.failBoardLoad(t, {
      errorText: '',
      rawXmlName: null,
      rawXmlText: null,
      rawOriginalXmlText: null,
      stackupSanitization: null,
      conversionDiagnostics: null,
      lastException: null,
    });
    s.setLastImportError(null);
  });

  it('preserves previous board when replacement import fails', () => {
    const store = useViewerStore.getState();
    const tGood = store.beginSession('ipc2581', 'GoodBoard');
    store.commitBoardLoaded(tGood, makeLoadedPayload('GoodBoard', SHA_A));
    useViewerStore.getState().setSelection({ id: 'cmp/U1', kind: 'component', properties: {} }, 'cmp/U1');
    useViewerStore.getState().setHighlightedNets([{ netId: 'net/VCC', netName: 'VCC', color: '#ff0000' }]);

    const previousSnapshot = useViewerStore.getState().captureBoardSnapshot();
    expect(previousSnapshot).not.toBeNull();

    // Simulate failed replacement import
    const tFail = useViewerStore.getState().beginSession('ipc2581', 'BrokenBoard');
    const err = classifyImportError(new Error('Board parse worker crashed'), { fileName: 'BrokenBoard.xml' });

    const outcome = resolveBoardImportFailure({
      previousSnapshot,
      onPreservePrevious: (snap) => {
        useViewerStore.getState().restoreBoardSnapshotAfterFailure(tFail, snap, err, 'BrokenBoard.xml');
      },
      onClearToNoBoard: () => {
        throw new Error('Should not clear previous board');
      },
    });

    expect(outcome.mode).toBe('preserved-previous');
    const after = useViewerStore.getState();
    expect(after.session.status).toBe('ready');
    expect(after.session.id).toBe(tFail);
    expect(after.boardName).toBe('GoodBoard');
    expect(after.boardSha256).toBe(SHA_A);
    expect(after.bomRows).toHaveLength(1);
    expect(after.selection?.id).toBe('cmp/U1');
    expect(after.highlightedNets).toHaveLength(1);
    expect(after.errorText).toBeNull();
    expect(after.lastImportError?.kind).toBe('worker-crash');
    expect(after.lastImportError?.retryable).toBe(true);
    // Stale token from failed session can never commit later
    expect(after.commitBoardLoaded(tGood, makeLoadedPayload('Stale', SHA_B))).toBe(false);
  });

  it('leaves app in clean no-board state when initial import fails', () => {
    const previousSnapshot = useViewerStore.getState().captureBoardSnapshot();
    expect(previousSnapshot).toBeNull();

    const tFail = useViewerStore.getState().beginSession('ipc2581', 'BadFirstBoard');
    const err = classifyImportError(new Error('not an IPC-2581 file'), { fileName: 'BadFirstBoard.xml' });

    const outcome = resolveBoardImportFailure({
      previousSnapshot,
      onPreservePrevious: () => {
        throw new Error('No previous board to preserve');
      },
      onClearToNoBoard: () => {
        useViewerStore.getState().failBoardLoad(tFail, {
          errorText: err.message,
          rawXmlName: 'BadFirstBoard.xml',
          rawXmlText: null,
          rawOriginalXmlText: null,
          stackupSanitization: null,
          conversionDiagnostics: null,
          lastException: null,
        });
        useViewerStore.getState().setLastImportError(err, 'BadFirstBoard.xml');
      },
    });

    expect(outcome.mode).toBe('cleared-empty');
    const after = useViewerStore.getState();
    expect(after.session.status).toBe('error');
    expect(after.boardName).toBe('');
    expect(after.bomRows).toEqual([]);
    expect(after.nets).toEqual([]);
    expect(after.lastImportError?.kind).toBe('not-ipc2581');
  });
});

describe('import review fixes', () => {
  it('does not false-reject huge header/trailing comments', async () => {
    const header = `<!--${'x'.repeat(70 * 1024)}-->`;
    const trailing = `<!--${'y'.repeat(20 * 1024)}-->`;
    const xml = `${header}${VALID_XML}${trailing}`;
    const file = new File([xml], 'commented.xml', { type: 'application/xml' });
    const slices = await readPreflightSlices(file);
    expect(preflightValidateIpc2581({ name: file.name, size: file.size }, slices.head, slices.tail).ok).toBe(true);
    // Even unexpanded slices defer instead of hard-rejecting.
    expect(preflightValidateIpc2581(
      { name: 'commented.xml', size: xml.length },
      xml.slice(0, 64 * 1024),
      xml.slice(-16 * 1024),
    ).ok).toBe(true);
  });

  it('aggregates drill rewrites as one repair category', () => {
    const report = buildImportReport({
      boardName: 'Xpedition', fileName: 'x.xml',
      conversionDiagnostics: null, stackupSanitization: makeStackupSummary(),
      drillPadsRewritten: 3971, drillNonPlated: 32,
    });
    expect(report.categories.repairedFeatures.drill).toBe(1);
    expect(report.categories.totalRepaired).toBe(1);
    expect(report.summaryChipText).toContain('1 repair');
    expect(report.confidenceReasons.join(' ')).toContain('3971 drill Pad');
  });

  it('reports Unknown (not Clean/High) when diagnostics unavailable (GLB)', () => {
    const report = buildImportReport({
      boardName: 'GlbBoard', fileName: null,
      conversionDiagnostics: null, stackupSanitization: null,
      diagnosticsUnavailable: true,
    });
    expect(report.confidence).toBe('Unknown');
    expect(report.summaryChipText).toContain('unknown');
  });

  it('rollback reloads snapshot GLB and reapplies view state', async () => {
    const calls: string[] = [];
    const viewer = {
      layers: [{ id: 'TOP', visible: true }],
      selection: null,
      load: async (glb: ArrayBuffer) => { calls.push(`load:${glb.byteLength}`); },
      getCameraState: () => null,
      setCameraState: () => { calls.push('camera'); },
      setLayerVisible: (id: string, v: boolean) => { calls.push(`layer:${id}:${v}`); },
      select: (id: string) => { calls.push(`select:${id}`); },
      setAppearance: () => { calls.push('appearance'); },
      setLighting: () => {},
      setExplode: () => {},
      setClippingPlane: () => {},
      setSilkscreenLabelsVisible: () => {},
    };
    const ok = await restorePreviousBoardScene({
      viewer: viewer as never,
      glbBytes: new ArrayBuffer(16),
      viewSnapshot: {
        camera: { position: [0, 0, 1], target: [0, 0, 0] },
        layers: [{ id: 'TOP', visible: false }],
        selectionId: 'cmp/U1',
        appearance: {} as never,
        lighting: null,
        explodeFactor: 0,
        clippingPlane: null,
        silkscreenLabelsVisible: true,
        highlightedNets: [{ netId: 'net/VCC', netName: 'VCC', color: '#f00' }],
      },
      reapplyHighlights: (h) => { calls.push(`hl:${h.length}`); },
    });
    expect(ok).toBe(true);
    expect(calls).toEqual(expect.arrayContaining(['load:16', 'layer:TOP:false', 'select:cmp/U1', 'camera', 'hl:1']));
    await expect(restorePreviousBoardScene({
      viewer: viewer as never, glbBytes: null, viewSnapshot: null,
    })).resolves.toBe(false);
  });

  it('snapshot capture/restore carries import report inputs transactionally', () => {
    const store = useViewerStore.getState();
    const t = store.beginSession('ipc2581', 'Good');
    const tol = resolveConversionToleranceDetails(10_000_000, 500_000);
    store.commitBoardLoaded(t, {
      ...makeLoadedPayload('Good', SHA_A),
      glbBytes: new ArrayBuffer(8),
      importTolerance: tol,
      importCompatibility: {
        pinRefCaseNormalizations: 3, ordinalPinPackages: 1,
        ordinalPinsNormalized: 2, drillPrimitiveRefsUnresolved: 0,
      },
      importDrillPadsRewritten: 3971,
      importDrillNonPlated: 32,
    });
    const snap = useViewerStore.getState().captureBoardSnapshot();
    expect(snap?.glbBytes?.byteLength).toBe(8);
    const t2 = useViewerStore.getState().beginSession('ipc2581', 'Bad');
    // beginSession resets drill/tolerance (no stale inheritance, e.g. GLB)
    expect(useViewerStore.getState().importDrillPadsRewritten).toBe(0);
    expect(useViewerStore.getState().importTolerance).toBeNull();
    const err = classifyImportError(new Error('worker crashed'));
    useViewerStore.getState().restoreBoardSnapshotAfterFailure(t2, snap!, err, 'Bad.xml');
    const after = useViewerStore.getState();
    expect(after.importDrillPadsRewritten).toBe(3971);
    expect(after.importTolerance?.tierIndex).toBe(tol.tierIndex);
    expect(after.importCompatibility?.pinRefCaseNormalizations).toBe(3);
  });
});
