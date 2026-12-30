import { describe, expect, it } from 'vitest';
import {
  buildConversionDiagnosticBundle,
  createConversionExceptionRecord,
  createLineIndex,
  extractGlbLayerZRanges,
  extractXmlSnippet,
  filterDiagnosticWarnings,
  formatCompactCount,
  redactDiagnosticBundle,
  scanAdditionalOccurrences,
  serializeDiagnosticBundleJson,
  serializeDiagnosticReportMarkdown,
  serializeDiagnosticWarningsCsv,
} from '../core/conversionDiagnostics';

const XML = [
  '<IPC-2581>',
  '  <CadHeader units="MILLIMETER">',
  '    <Spec name="FR4_SPEC">',
  '      <General type="MATERIAL"><Property text="FR-4" value="4.2" /></General>',
  '    </Spec>',
  '  </CadHeader>',
  '  <Ecad>',
  '    <CadData>',
  '      <Layer name="Top Layer" layerFunction="SIGNAL" side="TOP" />',
  '      <Layer name="Dielectric 1" layerFunction="CONDUCTOR" side="NONE" />',
  '      <Stackup overallThickness="0.41148" whereMeasured="OTHER">',
  '        <StackupGroup name="AllStackupLayers">',
  '          <StackupLayer layerOrGroupRef="Top Layer" materialType="Copper" thickness="0.03556" />',
  '          <StackupLayer layerOrGroupRef="Dielectric 1" materialType="FR-4" thickness="0.32004" />',
  '        </StackupGroup>',
  '      </Stackup>',
  '      <Component refDes="U1" part="SECRET_PART" />',
  '      <Net name="SECRET_NET" />',
  '      <Foo unknownAttr="1" />',
  '      <Foo unknownAttr="2" />',
  '      <Foo unknownAttr="3" />',
  '    </CadData>',
  '  </Ecad>',
  '</IPC-2581>',
].join('\n');

describe('conversionDiagnostics line index and snippets', () => {
  it('handles LF, CRLF, byte offsets, and non-ASCII text', () => {
    const xml = '<A>µ</A>\r\n<B />\n<C />';
    const index = createLineIndex(xml);
    expect(index.lineCount).toBe(3);
    expect(index.lineText(1)).toBe('<A>µ</A>');
    expect(index.lineText(2)).toBe('<B />');
    expect(index.lineAtByteOffset(index.byteStarts[1])).toBe(2);
    expect(index.charOffsetAtByteOffset(index.byteStarts[1])).toBe(index.lineStart(2));
    expect(index.byteOffsetAtCharOffset(index.lineStart(2))).toBe(index.byteStarts[1]);

    const snippet = extractXmlSnippet(xml, index, { offset: index.byteStarts[1], contextLines: 1 });
    expect(snippet?.line).toBe(2);
    expect(snippet?.sourceLine).toBe('<B />');
    expect(snippet?.lines.map((line) => line.line)).toEqual([1, 2, 3]);
  });

  it('windows minified long lines around the target offset', () => {
    const xml = `<Polygon>${'x'.repeat(900)}TARGET${'y'.repeat(900)}</Polygon>`;
    const index = createLineIndex(xml);
    const snippet = extractXmlSnippet(xml, index, {
      charOffset: xml.indexOf('TARGET'),
      contextLines: 2,
    });
    expect(snippet?.line).toBe(1);
    expect(snippet?.lineTruncated).toBe(true);
    expect(snippet?.sourceLine).toContain('TARGET');
    expect(snippet?.sourceLine.length).toBeLessThanOrEqual(402);
  });
});

describe('conversionDiagnostics bundle', () => {
  it('resolves parser, matched-symbol, stackup, and header snapshot data', () => {
    const bundle = buildConversionDiagnosticBundle({
      rawXmlText: XML,
      fileName: 'board.cvg',
      boardName: 'board',
      warnings: [
        { message: "ignored unknown attribute 'unknownAttr' of 'Foo'", line: 19, occurrences: 3 },
        { message: 'layer `Dielectric 1` has `layerFunction` `CONDUCTOR`', occurrences: 1 },
        { message: 'stack-up `AllStackupLayers` lists `Dielectric 1`', occurrences: 1 },
        { message: 'component `U1` uses part `SECRET_PART`', occurrences: 1 },
      ],
    });

    expect(bundle.uniqueWarningCount).toBe(4);
    expect(bundle.totalOccurrences).toBe(6);
    expect(bundle.warnings[0].resolution).toBe('parser-line');
    expect(bundle.warnings[0].snippet?.sourceLine).toContain('unknownAttr="1"');
    expect(bundle.warnings[1].resolution).toBe('matched-symbol');
    expect(bundle.warnings[1].matchedTag).toBe('Layer');
    expect(bundle.warnings[1].line).toBe(10);
    expect(bundle.warnings[2].matchedTag).toBe('StackupGroup');
    expect(bundle.warnings[2].line).toBe(12);
    expect(bundle.warnings[3].matchedTag).toBe('Component');
    expect(bundle.headerSnapshot.cadHeader?.line).toBe(2);
    expect(bundle.headerSnapshot.layers).toHaveLength(2);
    expect(bundle.headerSnapshot.specs[0].name).toBe('FR4_SPEC');
    expect(bundle.headerSnapshot.stackup?.startLine).toBe(11);
    expect(bundle.headerSnapshot.stackup?.endLine).toBe(16);
  });

  it('scans additional occurrences with configurable limits', () => {
    const bundle = buildConversionDiagnosticBundle({
      rawXmlText: XML,
      warnings: [
        { message: "ignored unknown attribute 'unknownAttr' of 'Foo'", line: 19, occurrences: 3 },
      ],
    });
    const index = createLineIndex(XML);
    expect(scanAdditionalOccurrences(bundle.warnings[0], XML, index, 1).map((o) => o.line)).toEqual([20]);
    expect(scanAdditionalOccurrences(bundle.warnings[0], XML, index, 'all').map((o) => o.line)).toEqual([20, 21]);
  });

  it('captures exception line, byte, stage, stack, and ±5 context lines', () => {
    const index = createLineIndex(XML);
    const offset = index.byteStarts[16];
    const error = new Error(`boardui failed at line 17 (byte ${offset})`);
    const record = createConversionExceptionRecord(error, XML, 'Converting...', '2026-12-24T00:00:00.000Z');
    expect(record.resolution).toBe('exception-line');
    expect(record.line).toBe(17);
    expect(record.offset).toBe(offset);
    expect(record.stage).toBe('Converting...');
    expect(record.stack).toContain('boardui failed');
    expect(record.snippet?.lines[0].line).toBe(12);
    expect(record.snippet?.lines.at(-1)?.line).toBe(22);
  });

  it('handles 2,500+ unique warnings without caps in model or exports', () => {
    const warnings = Array.from({ length: 2501 }, (_, i) => ({
      message: `warning ${i}, with comma`,
      line: 9,
      occurrences: i + 1,
    }));
    const bundle = buildConversionDiagnosticBundle({ rawXmlText: XML, warnings });
    expect(bundle.uniqueWarningCount).toBe(2501);
    expect(bundle.totalOccurrences).toBe((2501 * 2502) / 2);
    expect(JSON.parse(serializeDiagnosticBundleJson(bundle)).warnings).toHaveLength(2501);
    expect(serializeDiagnosticWarningsCsv(bundle).split('\n')).toHaveLength(2502);
    expect(serializeDiagnosticReportMarkdown(bundle)).toContain('### 2501. warning 2500, with comma');
    expect(filterDiagnosticWarnings(bundle.warnings, 'warning 2500', 'reader', 'occurrences-desc')).toHaveLength(1);
  });

  it('redacts file, net, component, and part names while preserving structure and values', () => {
    const bundle = buildConversionDiagnosticBundle({
      rawXmlText: XML,
      fileName: 'secret-board.cvg',
      boardName: 'secret-board',
      warnings: [
        { message: 'component `U1` uses part `SECRET_PART` on net `SECRET_NET`', line: 17, occurrences: 1 },
      ],
    });
    const redacted = redactDiagnosticBundle(bundle);
    const json = serializeDiagnosticBundleJson(redacted);
    expect(redacted.fileName).toBe('REDACTED_FILE');
    expect(json).not.toContain('SECRET_PART');
    expect(json).not.toContain('SECRET_NET');
    expect(json).not.toContain('secret-board');
    expect(json).toContain('layerFunction=\\"CONDUCTOR\\"');
    expect(json).toContain('thickness=\\"0.32004\\"');
    expect(serializeDiagnosticReportMarkdown(bundle, { redact: true })).not.toContain('SECRET_PART');
    expect(serializeDiagnosticWarningsCsv(bundle, { redact: true })).not.toContain('SECRET_NET');
  });

  it('extracts BOARDUI_board layer Z-ranges from a GLB JSON chunk', () => {
    const json = JSON.stringify({
      asset: { version: '2.0' },
      extensions: {
        BOARDUI_board: {
          layers: [{ id: 'layer/Top Layer', name: 'Top Layer', node: 1, zMin: 0.00037592, zMax: 0.00041148 }],
          drills: [{ id: 'drill/1', node: 2, zMin: 0, zMax: 0.00041148 }],
        },
      },
    });
    const jsonBytes = new TextEncoder().encode(json);
    const paddedLength = Math.ceil(jsonBytes.byteLength / 4) * 4;
    const glb = new ArrayBuffer(12 + 8 + paddedLength);
    const view = new DataView(glb);
    const bytes = new Uint8Array(glb);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, glb.byteLength, true);
    view.setUint32(12, paddedLength, true);
    view.setUint32(16, 0x4e4f534a, true);
    bytes.fill(0x20, 20);
    bytes.set(jsonBytes, 20);

    const ranges = extractGlbLayerZRanges(glb);
    expect(ranges).toHaveLength(2);
    expect(ranges[0].zMinMm).toBeCloseTo(0.37592);
    expect(ranges[0].zMaxMm).toBeCloseTo(0.41148);
    expect(ranges[0].thicknessMm).toBeCloseTo(0.03556);
  });

  it('formats compact badge counts', () => {
    expect(formatCompactCount(47)).toBe('47');
    expect(formatCompactCount(6400)).toBe('6.4k');
    expect(formatCompactCount(64000)).toBe('64k');
  });

  it('caps additionalOccurrences lines emitted in markdown reports', () => {
    const bundle = buildConversionDiagnosticBundle({
      rawXmlText: XML,
      warnings: [{ message: 'skipped unknown element LogicalNet in Step', line: 9, occurrences: 46 }],
    });
    bundle.warnings[0].additionalOccurrences = Array.from({ length: 45 }, (_, i) => ({
      line: 100 + i,
      offset: 1000 + i * 10,
      sourceLine: `<LogicalNet name="NET_${i}"/>`,
      snippet: null,
    }));
    const md = serializeDiagnosticReportMarkdown(bundle);
    const sampledLines = md.split('\n').filter((l) => l.startsWith('- Line '));
    expect(sampledLines).toHaveLength(20);
    expect(md).toContain('and 25 more sampled occurrence(s) omitted (showing first 20)');
  });
});
