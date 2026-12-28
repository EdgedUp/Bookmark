import { describe, expect, it } from 'vitest';
import {
  clearAnalysisCache,
  getCachedConformanceReport,
  getCachedConnectivityMemo,
  setPreparedConformanceInputs,
} from '../core/analysisCache';
import {
  handleBoardParseRequest,
  type BoardParseWorkerResponse,
} from '../core/boardParseHandler';
import { analyzeIpc2581Conformance } from '../core/conformance';
import { createXmlTokenStream } from '../core/ipcXmlScanner';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { buildConnectivity } from '../plugins/connectivity/connectivity';

const SAMPLE_XML =
  '<IPC-2581 revision="B"><CadHeader units="MILLIMETER"/>' +
  '<Ecad><CadData>' +
  '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
  '<Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>' +
  '<Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>' +
  '<Stackup overallThickness="1.6"><StackupGroup name="G">' +
  '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>' +
  '<StackupLayer layerOrGroupRef="CORE" sequence="2"/>' +
  '<StackupLayer layerOrGroupRef="BOT" thickness="0.035" sequence="3"/>' +
  '</StackupGroup></Stackup>' +
  '<Step name="main">' +
  '<LayerFeature layerRef="TOP"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
  '<LayerFeature layerRef="BOT"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
  '</Step>' +
  '</CadData></Ecad></IPC-2581>';

describe('handleBoardParseRequest worker protocol', () => {
  it('emits decoding/normalizing/sanitizing stages for prepareBytes and returns repaired XML', () => {
    const messages: BoardParseWorkerResponse[] = [];
    const bytes = new TextEncoder().encode(SAMPLE_XML).buffer;
    handleBoardParseRequest({ id: 1, type: 'prepareBytes', xmlBytes: bytes, autoRepairStackup: true }, (m) => {
      messages.push(m);
    });

    const stages = messages.filter((m) => m.type === 'stage').map((m) => m.stage);
    expect(stages).toEqual(['decoding-xml', 'normalizing', 'sanitizing-stackup']);

    const final = messages[messages.length - 1];
    expect(final.type).toBe('prepare');
    if (final.type === 'prepare') {
      expect(final.xmlText).toBe(SAMPLE_XML);
      expect(final.changed).toBe(true);
      expect(final.stackupSanitization.repaired).toBe(true);
    }
  });

  it('handles parseIpc, analyzeConformance, buildConnectivity, buildDiagnostics, and error envelopes', () => {
    const out: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest({ id: 2, type: 'parseIpc', effectiveXmlText: SAMPLE_XML }, (m) => out.push(m));
    expect(out[0]).toEqual({ id: 2, type: 'stage', stage: 'parsing-geometry' });
    expect(out[1].type).toBe('parseIpc');

    const confOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest({ id: 3, type: 'analyzeConformance', xmlText: SAMPLE_XML }, (m) => confOut.push(m));
    expect(confOut[0]).toEqual({ id: 3, type: 'stage', stage: 'analyzing-conformance' });
    expect(confOut[1].type).toBe('analyzeConformance');

    const nets: NetSummary[] = [{ id: 'n1', name: 'GND', pinCount: 1 }];
    const pins: PinSummary[] = [{ id: 'p1', componentId: 'c1', refDes: 'U1', number: '1', name: 'GND', netId: 'n1', netName: 'GND' }];
    const bomRows: BomRow[] = [{
      id: 'c1', refDes: 'U1', partNumber: 'IC1', packageName: 'QFN', description: '',
      manufacturer: '', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 1, attributes: {},
    }];
    const connOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 4, type: 'buildConnectivity', nets, pins, bomRows, ipcGeometry: null, rawXml: null },
      (m) => connOut.push(m),
    );
    expect(connOut[0]).toEqual({ id: 4, type: 'stage', stage: 'building-connectivity' });
    expect(connOut[1].type).toBe('buildConnectivity');

    const diagOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      {
        id: 5,
        type: 'buildDiagnostics',
        rawXmlText: SAMPLE_XML,
        warnings: [],
        fileName: 'sample.xml',
        boardName: 'sample',
        glbBytes: null,
      },
      (m) => diagOut.push(m),
    );
    expect(diagOut[0]).toEqual({ id: 5, type: 'stage', stage: 'building-diagnostics' });
    expect(diagOut[1].type).toBe('buildDiagnostics');

    // Invalid GLB reference triggers graceful error response envelope.
    const errOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 6, type: 'parseGlb', glbBytes: null as unknown as ArrayBuffer },
      (m) => errOut.push(m),
    );
    expect(errOut[errOut.length - 1].type).toBe('error');
  });
  it('warmAnalyses shares one raw stream across conformance + connectivity on large XML', () => {
    // Quoted `>` truncates the legacy regex scans in both parsers; the
    // token walk does not. Padding past both 1M-char caps means only a
    // caller-supplied shared stream can produce the stream results, so
    // this proves the combined worker job activates 7d/7e on large
    // boards instead of leaving them on the legacy scans.
    const body =
      '<IPC-2581 revision="C">\n<Ecad><CadHeader units="MM"/><CadData>' +
      '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<Package name="QFN"><Pin number="1" name="GND"/></Package>' +
      '<Component part="A>B" refDes="U1" packageRef="QFN" layerRef="TOP"/>' +
      '<Net name="GND"><PinRef componentRef="U1" pin="1"/></Net>' +
      '</CadData></Ecad></IPC-2581>';
    const xml = body.replace('\n', `\n<!--${'x'.repeat(1_000_100)}-->\n`);
    expect(xml.length).toBeGreaterThan(1_000_000);

    const out: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      {
        id: 20,
        type: 'warmAnalyses',
        xmlText: xml,
        includeConformance: true,
        connectivity: { nets: [], pins: [], bomRows: [], ipcGeometry: null },
      },
      (m) => out.push(m),
    );
    expect(out.filter((m) => m.type === 'stage').map((m) => m.stage))
      .toEqual(['analyzing-conformance', 'building-connectivity']);
    const warm = out[out.length - 1];
    expect(warm.type).toBe('warmAnalyses');
    if (warm.type !== 'warmAnalyses') return;

    const stream = createXmlTokenStream(xml);
    const expectedReport = analyzeIpc2581Conformance(xml, undefined, stream);
    const expectedGraph = buildConnectivity({
      nets: [], pins: [], bomRows: [], ipcGeometry: null,
      rawXml: xml, rawTokenStream: stream,
    });
    expect(warm.report && { ...warm.report, generatedAt: '' })
      .toEqual({ ...expectedReport, generatedAt: '' });
    expect(warm.graph?.nets.map((n) => [n.name, n.fanout, n.physicalIslands]))
      .toEqual(expectedGraph.nets.map((n) => [n.name, n.fanout, n.physicalIslands]));
    // Stream-only correctness: refDes survives the quoted `>` in both.
    expect(warm.report?.componentCount).toBe(1);
    expect(warm.report?.findings.map((f) => f.code)).not.toContain('missing-refdes');
    expect(warm.graph?.nets.find((n) => n.name === 'GND')?.fanout).toBe(1);
    // Legacy string-only paths on the same large document differ,
    // confirming the shared stream (not the caps) did the work.
    expect(analyzeIpc2581Conformance(xml).findings.map((f) => f.code))
      .toContain('missing-refdes');

    // Single-analysis warm job must not tokenize solely for one parser:
    // large conformance-only stays on the legacy scan exactly.
    const singleOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      {
        id: 21,
        type: 'warmAnalyses',
        xmlText: xml,
        includeConformance: true,
        connectivity: null,
      },
      (m) => singleOut.push(m),
    );
    const single = singleOut[singleOut.length - 1];
    expect(single.type).toBe('warmAnalyses');
    if (single.type === 'warmAnalyses') {
      expect(single.graph).toBeUndefined();
      expect(single.report?.findings.map((f) => f.code)).toContain('missing-refdes');
    }
  });

});

describe('analysisCache LRU behavior', () => {
  it('retains up to 4 boards across switches and evicts the least-recently-used entry', () => {
    clearAnalysisCache();
    const xmls = [0, 1, 2, 3, 4].map((i) => `<IPC-2581><CadHeader units="MILLIMETER"/><Step name="b${i}"/></IPC-2581>`);
    const r0 = getCachedConformanceReport('b0', xmls[0]);
    const r1 = getCachedConformanceReport('b1', xmls[1]);
    const r2 = getCachedConformanceReport('b2', xmls[2]);
    const r3 = getCachedConformanceReport('b3', xmls[3]);
    expect(getCachedConformanceReport('b0', xmls[0])).toBe(r0); // hit refreshes b0
    expect(getCachedConformanceReport('b1', xmls[1])).toBe(r1);
    expect(getCachedConformanceReport('b2', xmls[2])).toBe(r2);
    expect(getCachedConformanceReport('b3', xmls[3])).toBe(r3);

    // Adding b4 evicts b0 (oldest after b1,b2,b3 were refreshed).
    getCachedConformanceReport('b4', xmls[4]);
    expect(getCachedConformanceReport('b3', xmls[3])).toBe(r3);
    expect(getCachedConformanceReport('b0', xmls[0])).not.toBe(r0);

    // Connectivity memo also caches cleanly by key.
    const nets: NetSummary[] = [{ id: 'n1', name: 'N1', pinCount: 1 }];
    const pins: PinSummary[] = [{ id: 'p1', componentId: 'c1', refDes: 'R1', number: '1', name: '1', netId: 'n1', netName: 'N1' }];
    const bomRows: BomRow[] = [{
      id: 'c1', refDes: 'R1', partNumber: 'P1', packageName: '0402', description: '',
      manufacturer: '', side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 1, attributes: {},
    }];
    const cA = getCachedConnectivityMemo({ boardKey: 'A', nets, pins, bomRows, ipcGeometry: null, rawXml: null });
    const cB = getCachedConnectivityMemo({ boardKey: 'B', nets, pins, bomRows, ipcGeometry: null, rawXml: null });
    expect(getCachedConnectivityMemo({ boardKey: 'A', nets, pins, bomRows, ipcGeometry: null, rawXml: null })).toBe(cA);
    expect(cB).not.toBe(cA);
  });
  it('prepare -> analyzeConformance with prepared inputs matches direct analysis', () => {
    const prepOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 10, type: 'prepare', xmlText: SAMPLE_XML, autoRepairStackup: true },
      (m) => prepOut.push(m),
    );
    const prep = prepOut[prepOut.length - 1];
    expect(prep.type).toBe('prepare');
    if (prep.type !== 'prepare') return;
    const prepared = { compatibility: prep.compatibility, stackup: prep.stackupSanitization };
    const reusedOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 11, type: 'analyzeConformance', xmlText: SAMPLE_XML, prepared },
      (m) => reusedOut.push(m),
    );
    const directOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 12, type: 'analyzeConformance', xmlText: SAMPLE_XML },
      (m) => directOut.push(m),
    );
    const reused = reusedOut[1];
    const direct = directOut[1];
    expect(reused.type).toBe('analyzeConformance');
    expect(direct.type).toBe('analyzeConformance');
    if (reused.type === 'analyzeConformance' && direct.type === 'analyzeConformance') {
      expect({ ...reused.report, generatedAt: '' }).toEqual({ ...direct.report, generatedAt: '' });
    }
    // Stashed prepared inputs serve the synchronous panel path identically.
    clearAnalysisCache();
    setPreparedConformanceInputs('board-x', SAMPLE_XML, prepared);
    const panel = getCachedConformanceReport('board-x', SAMPLE_XML);
    expect(panel && { ...panel, generatedAt: '' }).toEqual(
      direct.type === 'analyzeConformance' ? { ...direct.report, generatedAt: '' } : null,
    );
    clearAnalysisCache();
  });

  it('prepare carries drillPrimitiveRefsUnresolved into prepared conformance', () => {
    const xml =
      '<IPC-2581 revision="C"><Content><FunctionMode mode="FULL"/></Content>' +
      '<Ecad><CadHeader units="MM"/><CadData>' +
      '<Layer name="d" layerFunction="DRILL"/>' +
      '<Step name="B"><LayerFeature layerRef="d"><Set net="GND">' +
      '<Pad><Location x="1" y="1"/><StandardPrimitiveRef id="missing"/></Pad>' +
      '</Set></LayerFeature></Step></CadData></Ecad></IPC-2581>';
    const prepOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      { id: 30, type: 'prepare', xmlText: xml, autoRepairStackup: true },
      (m) => prepOut.push(m),
    );
    const prep = prepOut[prepOut.length - 1];
    expect(prep.type).toBe('prepare');
    if (prep.type !== 'prepare') return;
    expect(prep.compatibility.drillPrimitiveRefsUnresolved).toBe(1);

    const reusedOut: BoardParseWorkerResponse[] = [];
    handleBoardParseRequest(
      {
        id: 31,
        type: 'analyzeConformance',
        xmlText: xml,
        prepared: { compatibility: prep.compatibility, stackup: prep.stackupSanitization },
      },
      (m) => reusedOut.push(m),
    );
    const reused = reusedOut[1];
    expect(reused.type).toBe('analyzeConformance');
    if (reused.type !== 'analyzeConformance') return;
    expect(reused.report.compatibility.drillPrimitiveRefsUnresolved).toBe(1);
    expect(reused.report.findings.filter(
      (f) => f.code === 'unresolved-drill-primitive-refs',
    )).toHaveLength(1);
    // Prepared and direct analysis agree on the surfaced count.
    const direct = analyzeIpc2581Conformance(xml);
    expect({ ...reused.report, generatedAt: '' })
      .toEqual({ ...direct, generatedAt: '' });
  });

});
