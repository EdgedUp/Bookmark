import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyzeIpc2581Conformance,
  CONFORMANCE_RAW_STREAM_MAX_CHARS,
  applyConformanceRepairs,
  conformanceExportFileNames,
  detectVendorProfile,
  filterConformanceFindings,
  hashConformanceText,
  planRepairTransforms,
  presetFindingSelection,
  presetRepairSelection,
  serializeConformanceAudit,
} from '../core/conformance';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { createXmlTokenStream } from '../core/ipcXmlScanner';
import {
  sanitizeIpc2581Stackup,
  summarizeStackupSanitization,
} from '../core/ipcStackupSanitizer';

const XML = `<?xml version="1.0"?>
<IPC2581 revision="C">
<CadHeader units="INCH" functionMode="ASSEMBLY"/>
<Content><LayerRef name="TOP"/></Content>
<Ecad><CadData>
<Layer name="TOP" layerFunction="SIGNAL" side="TOP"/>
<Layer name="BOT" layerFunction="SIGNAL" side="BOTTOM"/>
<Layer name="IN1" layerFunction="PLANE" side="INTERNAL"/>
<Layer name="IN2" layerFunction="PLANE" side="INTERNAL"/>
<Stackup name="S" overallThickness="0.062">
<StackupLayer layerOrGroupRef="TOP" thickness="0.00138"/>
<StackupLayer layerOrGroupRef="BOT" thickness="0.00138"/>
<StackupLayer layerOrGroupRef="BOT" thickness="0.00138"/>
<StackupLayer layerOrGroupRef="IN1" thickness="0.00138"/>
<StackupLayer layerOrGroupRef="IN2" thickness="0.00138"/>
</Stackup>
<Package name="RESC1106X84N"><Pin number="0" name="1"/><Pin number="1" name="2"/></Package>
<Component refDes="R1" packageRef="RESC1106X84N"/>
<Component refDes="R2" packageRef="MISSING_PKG"/>
<LayerFeature layerRef="TOP"><Set><Pad><pinref ComponentRef="R1" Pin="2"/></Pad></Set></LayerFeature>
</CadData></Ecad>
<Bom><BomItem OEMDesignatorRef="R1"/></Bom>
</IPC2581>`;

const codes = (xml: string) => analyzeIpc2581Conformance(xml).findings.map((f) => f.code);

function board(body: string, header = '<HistoryRecord number="1" software="KiCad EDA"/>'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">
<Content><FunctionMode mode="FULL" level="2"/><StepRef name="B"/><LayerRef name="F.Cu"/></Content>
${header}
<Ecad><CadHeader units="MILLIMETER"/><CadData>
<Step name="B"/>
<Layer name="F.Cu" layerFunction="SIGNAL" side="TOP"/>
<Layer name="B.Cu" layerFunction="SIGNAL" side="BOTTOM"/>
<Stackup name="S" overallThickness="1.6">
<StackupGroup name="G" thickness="1.6">
<StackupLayer layerOrGroupRef="F.Cu" thickness="0.035" sequence="0"/>
<StackupLayer layerOrGroupRef="B.Cu" thickness="0.035" sequence="1"/>
</StackupGroup>
</Stackup>
${body}
</CadData></Ecad>
<Bom name="BOM"><BomItem quantity="1" packageRef="PART-1"><RefDes name="R1"/></BomItem></Bom>
</IPC-2581>`;
}

describe('IPC-2581 conformance center', () => {
  it('finds casing, ordinal pins, unresolved refs, duplicates, missing outline/dielectric', () => {
    const report = analyzeIpc2581Conformance(XML);
    const titles = report.findings.map((f) => f.title).join(' | ');
    expect(titles).toMatch(/PinRef casing/);
    expect(titles).toMatch(/Ordinal package pins/);
    expect(titles).toMatch(/Unresolved package/);
    expect(titles).toMatch(/Duplicate stackup/);
    expect(titles).toMatch(/without outline/);
    expect(report.compatibility.pinRefCaseNormalizations).toBe(1);
    expect(report.compatibility.ordinalPinPackages).toBe(1);
    expect(report.findings.some((f) => f.line != null && f.snippet)).toBe(true);
  });

  it('applies only selected repair transforms and preserves original', () => {
    const onlyCase = applyConformanceRepairs(XML, new Set(['pinref-case']));
    expect(onlyCase.xml).toContain('<PinRef componentRef="R1" pin="2"/>');
    expect(onlyCase.xml).toContain('number="0" name="1"');
    const both = applyConformanceRepairs(XML, new Set(['pinref-case', 'ordinal-pins', 'stackup-repair']));
    expect(both.xml).toContain('number="1" name="1"');
    expect(both.applied).toContain('ordinal-pins');
    expect(XML).toContain('<pinref');
  });

  it('exports redacted audit JSON/Markdown', () => {
    const report = analyzeIpc2581Conformance(XML);
    const preview = applyConformanceRepairs(XML, new Set(['pinref-case']));
    const audit = serializeConformanceAudit(report, preview, { redact: true, fileName: 'secret-board.xml' });
    expect(audit.json).not.toContain('secret-board');
    expect(audit.json).toContain('[redacted]');
    expect(audit.markdown).toContain('IPC-2581 Conformance Audit');
  });
});

describe('vendor/profile detection', () => {
  it('detects KiCad/Altium/Cadence/Mentor from software strings', () => {
    expect(detectVendorProfile(board('', '<HistoryRecord software="KiCad EDA"/>')).vendor).toBe('kicad');
    expect(detectVendorProfile(board('', '<HistoryRecord software="Altium Designer 24"/>')).vendor).toBe('altium');
    expect(detectVendorProfile(board('', '<HistoryRecord software="Cadence Allegro PCB Designer"/>')).vendor).toBe('cadence');
    expect(detectVendorProfile(board('', '<HistoryRecord software="Mentor Xpedition"/>')).vendor).toBe('mentor');
    expect(detectVendorProfile(board('', '<CadHeader units="MM" vendor="Siemens EDA PADS"/>')).vendor).toBe('mentor');
    const kicad = detectVendorProfile(board(''));
    expect(kicad.confidence).toBeGreaterThan(0.9);
    expect(kicad.guidance.length).toBeGreaterThan(1);
    expect(kicad.evidence.join(' ')).toMatch(/KiCad/);
  });

  it('falls back to layer-naming heuristics, then generic', () => {
    const altiumLayers = '<IPC-2581><Layer name="Top Layer"/><Layer name="Bottom Layer"/></IPC-2581>';
    const profile = detectVendorProfile(altiumLayers);
    expect(profile.vendor).toBe('altium');
    expect(profile.confidence).toBeLessThan(0.9);
    expect(detectVendorProfile('<IPC-2581><Layer name="L1"/></IPC-2581>').vendor).toBe('generic');
    expect(analyzeIpc2581Conformance(board('')).vendor.vendor).toBe('kicad');
    expect(codes(board(''))).toContain('vendor-detected');
  });
});

describe('deep conformance checks', () => {
  it('flags duplicate RefDes/package names and missing packageRef/refDes', () => {
    const xml = board(`
      <Package name="P1"><Outline/></Package><Package name="P1"><Outline/></Package>
      <Component refDes="R1" packageRef="P1" layerRef="F.Cu"/>
      <Component refDes="R1" packageRef="P1"/>
      <Component refDes="r1" packageRef="P1"/>
      <Component refDes="C1"/>
      <Component packageRef="P1"/>`);
    const found = codes(xml);
    expect(found).toContain('duplicate-refdes');
    expect(found).toContain('refdes-case-variants');
    expect(found).toContain('duplicate-package-names');
    expect(found).toContain('missing-packageref');
    expect(found).toContain('missing-refdes');
  });

  it('flags BOM vs placement mismatch and quantity disagreement', () => {
    const xml = board(`
      <Package name="P1"><Outline/></Package>
      <Component refDes="R1" packageRef="P1"/>
      <Component refDes="U9" packageRef="P1"/>`)
      .replace('<BomItem quantity="1" packageRef="PART-1"><RefDes name="R1"/></BomItem>',
        '<BomItem quantity="3"><RefDes name="R1"/><RefDes name="Q7"/></BomItem>');
    const found = codes(xml);
    expect(found).toContain('bom-not-placed');
    expect(found).toContain('placed-not-in-bom');
    expect(found).toContain('bom-quantity-mismatch');
  });

  it('resolves layer/net/pin references and flags the broken ones', () => {
    const xml = board(`
      <Package name="P1"><Outline/><Pin number="1" name="1"/><Pin number="1" name="2"/></Package>
      <Component refDes="R1" packageRef="P1" layerRef="NOPE"/>
      <PhyNet name="GND"><PinRef componentRef="R1" pin="9"/><PinRef componentRef="ZZ1" pin="1"/><PinRef pin="1"/></PhyNet>
      <PhyNet name="GND"/>`);
    const found = codes(xml);
    expect(found).toContain('unresolved-layer-refs');
    expect(found).toContain('unresolved-pin-refs');
    expect(found).toContain('pinref-unknown-component');
    expect(found).toContain('pinref-missing-attrs');
    expect(found).toContain('duplicate-net-names');
    expect(found).toContain('duplicate-package-pins');
  });

  it('flags non-finite/negative dimensions and sequence gaps/dupes', () => {
    const xml = board(`
      <Package name="P1" height="-2"><Outline/></Package>
      <Component refDes="R1" packageRef="P1"/>`)
      .replace('sequence="0"', 'sequence="0"')
      .replace('sequence="1"', 'sequence="0"')
      .replace('thickness="0.035" sequence="0"/>', 'thickness="NaN" sequence="0"/>');
    const found = codes(xml);
    expect(found).toContain('bad-dimension');
    expect(found).toContain('duplicate-stackup-sequence');
    const gapped = board('<Component refDes="R1" packageRef="P1"/>').replace('sequence="1"', 'sequence="3"');
    expect(codes(gapped)).toContain('stackup-sequence-gaps');
  });

  it('checks function-mode completeness with the real FunctionMode element', () => {
    const report = analyzeIpc2581Conformance(board('<Package name="P1"><Outline/></Package><Component refDes="R1" packageRef="P1"/>'));
    expect(report.functionMode).toBe('FULL');
    expect(report.functionLevel).toBe('2');
    expect(report.revision).toBe('C');
    expect(report.findings.map((f) => f.code)).not.toContain('missing-root');
    const fab = board('').replace('mode="FULL"', 'mode="FABRICATION"');
    expect(codes(fab)).not.toContain('function-mode-incomplete');
    const noBom = board('').replace(/<Bom[\s\S]*?<\/Bom>/, '');
    expect(codes(noBom)).toContain('function-mode-incomplete');
    const bogus = board('').replace('mode="FULL"', 'mode="WIDGET"');
    expect(codes(bogus)).toContain('unknown-function-mode');
  });

  it('ignores fake CadHeader/FunctionMode in comments/CDATA, handles quoted >', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">
<!-- <CadHeader units="INCH"/><FunctionMode mode="WIDGET" level="9"/> -->
<![CDATA[<CadHeader units="INCH"/><FunctionMode mode="WIDGET" level="9"/>]]>
<Content><FunctionMode mode="FULL" level="2" note="a>b"/></Content>
<Ecad><CadHeader units="MM" note="x>y"/><CadData/></Ecad>
</IPC-2581>`;
    const report = analyzeIpc2581Conformance(xml, undefined, createXmlTokenStream(xml));
    expect(report.units).toBe('MM');
    expect(report.functionMode).toBe('FULL');
    expect(report.functionLevel).toBe('2');
    expect(report.findings.map((f) => f.code)).not.toContain('unknown-function-mode');
    // Small doc: internally built stream gives the same result.
    expect(analyzeIpc2581Conformance(xml).units).toBe('MM');
    // Mismatched (rewritten-bound) stream is never trusted for raw header.
    const other = xml.replace('units="MM"', 'units="INCH"');
    expect(analyzeIpc2581Conformance(xml, undefined, createXmlTokenStream(other)).units).toBe('MM');
  });

  it('no-stream large document: header tags still comment/CDATA/quoted-> safe', () => {
    // Past CONFORMANCE_RAW_STREAM_MAX_CHARS with no supplied stream,
    // firstHeaderTag falls back to findFirstTag on the raw string
    // (forEachXmlTag scanner, early exit) — never a regex — so fake
    // header tags in comments/CDATA and quoted `>` stay harmless.
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">
<!-- <CadHeader units="INCH"/><FunctionMode mode="WIDGET" level="9"/> -->
<![CDATA[<CadHeader units="INCH"/><FunctionMode mode="WIDGET" level="9"/>]]>
<!--${'x'.repeat(CONFORMANCE_RAW_STREAM_MAX_CHARS)}-->
<Content><FunctionMode mode="FULL" level="2" note="a>b"/></Content>
<Ecad><CadHeader units="MM" note="x>y"/><CadData/></Ecad>
</IPC-2581>`;
    expect(xml.length).toBeGreaterThan(CONFORMANCE_RAW_STREAM_MAX_CHARS);
    const report = analyzeIpc2581Conformance(xml);
    expect(report.units).toBe('MM');
    expect(report.functionMode).toBe('FULL');
    expect(report.functionLevel).toBe('2');
    expect(report.findings.map((f) => f.code)).not.toContain('unknown-function-mode');
    expect(report.findings.map((f) => f.code)).not.toContain('missing-cadheader');
    // A mismatched supplied stream is discarded, leaving the same
    // no-stream string path with the same result.
    const other = xml.replace('units="MM"', 'units="INCH"');
    expect(analyzeIpc2581Conformance(xml, undefined, createXmlTokenStream(other)).units).toBe('MM');
  });

  it('surfaces unresolved drill primitive refs once, prepared or direct', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">
<Content><FunctionMode mode="FULL" level="2"/></Content>
<Ecad><CadHeader units="MM"/><CadData>
<Layer name="d" layerFunction="DRILL"/>
<Step name="B"><LayerFeature layerRef="d"><Set net="GND">
<Pad><Location x="1" y="1"/><StandardPrimitiveRef id="missing-std"/></Pad>
<Pad><Location x="2" y="2"/><UserPrimitiveRef id="missing-user"/></Pad>
</Set></LayerFeature></Step>
</CadData></Ecad>
</IPC-2581>`;
    const direct = analyzeIpc2581Conformance(xml);
    expect(direct.compatibility.drillPrimitiveRefsUnresolved).toBe(2);
    const directFindings = direct.findings.filter(
      (f) => f.code === 'unresolved-drill-primitive-refs',
    );
    expect(directFindings).toHaveLength(1);
    expect(directFindings[0].severity).toBe('warning');
    expect(directFindings[0].count).toBe(2);

    const compat = normalizeIpc2581Compatibility(xml);
    expect(compat.drillPrimitiveRefsUnresolved).toBe(2);
    const stackup = summarizeStackupSanitization(sanitizeIpc2581Stackup(compat.xml));
    const prepared = analyzeIpc2581Conformance(xml, {
      compatibility: {
        pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
        ordinalPinPackages: compat.ordinalPinPackages,
        ordinalPinsNormalized: compat.ordinalPinsNormalized,
        drillPrimitiveRefsUnresolved: compat.drillPrimitiveRefsUnresolved,
      },
      stackup,
    });
    expect(prepared.compatibility.drillPrimitiveRefsUnresolved).toBe(2);
    expect(prepared.findings.filter(
      (f) => f.code === 'unresolved-drill-primitive-refs',
    )).toHaveLength(1);

    // Back-compat: prepared inputs stashed before the count existed
    // (field absent) still analyze, treating the count as unknown/0.
    const legacyPrepared = analyzeIpc2581Conformance(xml, {
      compatibility: {
        pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
        ordinalPinPackages: compat.ordinalPinPackages,
        ordinalPinsNormalized: compat.ordinalPinsNormalized,
      },
      stackup,
    });
    expect(legacyPrepared.compatibility.drillPrimitiveRefsUnresolved).toBe(0);
    expect(legacyPrepared.findings.map((f) => f.code))
      .not.toContain('unresolved-drill-primitive-refs');
  });

  it('flags malformed XML: unclosed, duplicate attrs, bare &, control chars', () => {
    expect(codes('<IPC-2581><Ecad><CadData></Ecad></IPC-2581>')).toContain('unbalanced-tags');
    expect(codes('<IPC-2581><Ecad>')).toContain('unclosed-elements');
    expect(codes('<IPC-2581 revision="C" revision="B"></IPC-2581>')).toContain('duplicate-attributes');
    expect(codes('<IPC-2581><Bom name="A & B"/></IPC-2581>')).toContain('bare-ampersand');
    expect(codes('<IPC-2581>\u0001</IPC-2581>')).toContain('invalid-control-chars');
    expect(codes('not xml at all')).toContain('missing-root');
    expect(codes('')).toContain('no-xml');
  });

  it('checks XML declaration/encoding and minified lines', () => {
    expect(codes('<IPC-2581/>')).toContain('missing-xml-declaration');
    expect(codes('<?xml version="1.0"?><IPC-2581/>')).toContain('missing-encoding');
    expect(codes('<?xml version="1.0" encoding="ISO-8859-1"?><IPC-2581/>')).toContain('non-utf8-encoding');
    expect(codes('junk<?xml version="1.0" encoding="UTF-8"?><IPC-2581/>')).toContain('misplaced-xml-declaration');
    const minified = `<?xml version="1.0" encoding="UTF-8"?><IPC-2581>${'<Layer name="L"/>'.repeat(6000)}</IPC-2581>`;
    const report = analyzeIpc2581Conformance(minified);
    expect(report.lineStats.minifiedLikely).toBe(true);
    expect(report.findings.map((f) => f.code)).toContain('minified-xml');
    expect(report.encoding).toBe('UTF-8');
  });

  it('flags missing/nonpositive overall thickness', () => {
    expect(codes(board('').replace(' overallThickness="1.6"', ''))).toContain('missing-overall-thickness');
    expect(codes(board('').replace('overallThickness="1.6"', 'overallThickness="0"'))).toContain('nonpositive-overall-thickness');
  });
});

describe('repair planning, presets, filters', () => {
  it('orders transforms canonically and detects dependency conflicts', () => {
    const report = analyzeIpc2581Conformance(XML);
    const plan = planRepairTransforms(new Set(['stackup-repair', 'ordinal-pins', 'pinref-case']), report);
    expect(plan.order).toEqual(['pinref-case', 'ordinal-pins', 'stackup-repair']);
    const conflicted = planRepairTransforms(new Set(['ordinal-pins']), report);
    expect(conflicted.conflicts.map((c) => c.code)).toContain('missing-dependency');
    const redundant = planRepairTransforms(new Set(['stackup-repair']), analyzeIpc2581Conformance(board(
      '<Package name="P1"><Outline/></Package><Component refDes="R1" packageRef="P1"/>')));
    expect(redundant.conflicts.map((c) => c.code)).toContain('redundant-selection');
  });

  it('presets: safe excludes review-safety stackup, all includes it, none is empty', () => {
    const report = analyzeIpc2581Conformance(XML);
    expect(report.repairableTransforms).toContain('stackup-repair');
    const safe = presetRepairSelection(report, 'safe');
    expect(safe.has('pinref-case')).toBe(true);
    expect(safe.has('ordinal-pins')).toBe(true);
    expect(safe.has('stackup-repair')).toBe(false);
    expect(presetRepairSelection(report, 'all').has('stackup-repair')).toBe(true);
    expect(presetRepairSelection(report, 'none').size).toBe(0);
    const safeFindings = presetFindingSelection(report, 'safe');
    for (const f of report.findings) {
      if (f.repairId === 'stackup-repair') expect(safeFindings.has(f.id)).toBe(false);
    }
    expect(safeFindings.size).toBeGreaterThan(0);
  });

  it('filters by severity, category, query, and repairable', () => {
    const report = analyzeIpc2581Conformance(XML);
    const errors = filterConformanceFindings(report.findings, { severities: new Set(['error']) });
    expect(errors.every((f) => f.severity === 'error')).toBe(true);
    const compat = filterConformanceFindings(report.findings, { categories: new Set(['compatibility']) });
    expect(compat.length).toBeGreaterThan(0);
    expect(compat.every((f) => f.category === 'compatibility')).toBe(true);
    const searched = filterConformanceFindings(report.findings, { query: 'PINREF CASING' });
    expect(searched.map((f) => f.code)).toContain('pinref-casing');
    const repairable = filterConformanceFindings(report.findings, { onlyRepairable: true });
    expect(repairable.every((f) => f.repairId != null)).toBe(true);
    expect(filterConformanceFindings(report.findings, { query: 'zzz-no-match' })).toEqual([]);
  });
});

describe('repair preview: diff, idempotence, hashes, audit, filenames', () => {
  it('reports before/after diff counts and resolved codes', () => {
    const preview = applyConformanceRepairs(XML, new Set(['pinref-case', 'ordinal-pins']));
    expect(preview.changed).toBe(true);
    expect(preview.order).toEqual(['pinref-case', 'ordinal-pins']);
    expect(preview.diff.resolvedCodes).toContain('pinref-casing');
    expect(preview.diff.resolvedCodes).toContain('ordinal-pins');
    expect(preview.diff.addedLines).toBeGreaterThan(0);
    expect(preview.diff.removedLines).toBeGreaterThan(0);
    const beforeTotal = preview.diff.findingsBefore.error + preview.diff.findingsBefore.warning + preview.diff.findingsBefore.info;
    const afterTotal = preview.diff.findingsAfter.error + preview.diff.findingsAfter.warning + preview.diff.findingsAfter.info;
    expect(afterTotal).toBeLessThan(beforeTotal);
  });

  it('safe repairs are idempotent: re-applying the selection is a no-op', () => {
    const selected = new Set(['pinref-case', 'ordinal-pins'] as const);
    const preview = applyConformanceRepairs(XML, selected);
    expect(preview.idempotence.checked).toBe(true);
    expect(preview.idempotence.idempotent).toBe(true);
    expect(preview.idempotence.secondPassApplied).toEqual([]);
    expect(preview.idempotence.remainingRepairable).toBe(0);
    const again = applyConformanceRepairs(preview.xml, selected);
    expect(again.changed).toBe(false);
    expect(again.applied).toEqual([]);
  });

  it('detects and warns when a repair is not idempotent', () => {
    // Whatever the sanitizer does on this fixture, the preview's
    // idempotence verdict must match a real second pass.
    const selected = new Set(['pinref-case', 'ordinal-pins', 'stackup-repair'] as const);
    const preview = applyConformanceRepairs(XML, selected);
    const again = applyConformanceRepairs(preview.xml, selected);
    expect(preview.idempotence.idempotent).toBe(!again.changed);
    if (!preview.idempotence.idempotent) {
      expect(preview.idempotence.secondPassApplied).toContain('stackup-repair');
      expect(preview.conflicts.map((c) => c.code)).toContain('non-idempotent-repair');
    }
  });

  it('hashes raw vs repaired and audits selected/unselected', () => {
    expect(hashConformanceText('abc')).toBe(hashConformanceText('abc'));
    expect(hashConformanceText('abc')).not.toBe(hashConformanceText('abd'));
    const report = analyzeIpc2581Conformance(XML);
    const selectedFindingIds = presetFindingSelection(report, 'safe');
    const preview = applyConformanceRepairs(XML, new Set(['pinref-case', 'ordinal-pins']), report);
    expect(preview.hashes.raw).not.toBe(preview.hashes.repaired);
    const audit = serializeConformanceAudit(report, preview, {
      redact: true, fileName: 'secret.xml', selectedFindingIds,
      selectedTransforms: new Set(['pinref-case', 'ordinal-pins']),
    });
    const payload = JSON.parse(audit.json) as {
      version: number;
      selection: { selectedTransforms: string[]; unselectedTransforms: string[]; selectedFindingIds: string[] };
      repairPreview: { hashes: { raw: string }; idempotence: { idempotent: boolean } };
      vendor: { id: string };
    };
    expect(payload.version).toBe(2);
    expect(payload.selection.selectedTransforms).toEqual(['pinref-case', 'ordinal-pins']);
    expect(payload.selection.unselectedTransforms).toContain('stackup-repair');
    expect(payload.selection.selectedFindingIds.length).toBe(selectedFindingIds.size);
    expect(payload.repairPreview.hashes.raw).toBe(preview.hashes.raw);
    expect(payload.repairPreview.idempotence.idempotent).toBe(true);
    expect(audit.markdown).toMatch(/idempotent: yes/);
    expect(audit.json).not.toContain('secret.xml');
  });

  it('builds dated, sanitized export filenames', () => {
    const names = conformanceExportFileNames('My Board (rev2).xml', new Date(2026, 11, 24, 19, 30));
    expect(names.repaired).toBe('My_Board_rev2_-20261224-1930.repaired.xml');
    expect(names.auditJson).toMatch(/\.conformance-audit\.json$/);
    expect(names.auditMarkdown).toMatch(/\.conformance-audit\.md$/);
    expect(conformanceExportFileNames('', new Date(2026, 0, 1, 0, 5)).repaired).toContain('board-20260101-0005');
  });

  it('prepared inputs produce identical diagnostics without duplicate scans', () => {
    const compat = normalizeIpc2581Compatibility(XML);
    const prepared = {
      compatibility: {
        pinRefCaseNormalizations: compat.pinRefCaseNormalizations,
        ordinalPinPackages: compat.ordinalPinPackages,
        ordinalPinsNormalized: compat.ordinalPinsNormalized,
        drillPrimitiveRefsUnresolved: compat.drillPrimitiveRefsUnresolved,
      },
      stackup: summarizeStackupSanitization(sanitizeIpc2581Stackup(compat.xml)),
    };
    const direct = analyzeIpc2581Conformance(XML);
    const reused = analyzeIpc2581Conformance(XML, prepared);
    const strip = (r: typeof direct) => ({ ...r, generatedAt: '' });
    expect(strip(reused)).toEqual(strip(direct));
    expect(reused.findings.map((f) => f.code)).toContain('pinref-casing');
  });
});

describe('detectVendorProfile token-stream migration (step 7c)', () => {
  // Dispatch: string input runs the legacy regex + forEachXmlTag path
  // verbatim (never tokenizes — standalone tokenization regressed large
  // documents ~10x); only a caller-supplied stream takes the bucketed
  // token walk. Normal fixtures/corpus are asserted string-vs-stream
  // deep-equal against the pre-7c snapshots. The intentional deltas
  // (comment/CDATA/PI fakes, namespaces, quoted `>`) apply to the stream
  // path only and are pinned as such, with the legacy string behavior
  // asserted separately in the same tests.
  const both = (xml: string) => {
    const fromString = detectVendorProfile(xml);
    expect(detectVendorProfile(createXmlTokenStream(xml))).toEqual(fromString);
    return fromString;
  };
  const fromStream = (xml: string) => detectVendorProfile(createXmlTokenStream(xml));

  it('groups evidence by tag type (legacy collect order), not document order', () => {
    const profile = both(
      '<IPC-2581>' +
      '<CreatedBy name="Some Person"/>' +
      '<CadHeader units="MM" vendor="Acme CAD"/>' +
      '<History software="Beta Tool"/>' +
      '<HistoryRecord software="KiCad EDA"/>' +
      '</IPC-2581>',
    );
    expect(profile.vendor).toBe('kicad');
    expect(profile.confidence).toBe(0.95);
    expect(profile.evidence).toEqual([
      'HistoryRecord software="KiCad EDA"',
      'History software="Beta Tool"',
      'CadHeader vendor="Acme CAD"',
      'CreatedBy name="Some Person"',
    ]);
  });

  it('History and HistoryRecord are distinct sources; keys keep legacy order', () => {
    const profile = both(
      '<IPC-2581><HistoryRecord tool="T1" name="N1" software="Altium Designer"/>' +
      '<History software="Other"/></IPC-2581>',
    );
    expect(profile.vendor).toBe('altium');
    expect(profile.evidence).toEqual([
      'HistoryRecord software="Altium Designer"',
      'HistoryRecord name="N1"',
      'HistoryRecord tool="T1"',
      'History software="Other"',
    ]);
  });

  it('cap of 8 is checked per tag: later buckets are cut off once reached', () => {
    const records = Array.from({ length: 10 }, (_, i) => `<HistoryRecord software="Tool${i} Suite"/>`).join('');
    const profile = both(`<IPC-2581>${records}<CadHeader vendor="KiCad"/></IPC-2581>`);
    // CadHeader KiCad string is never collected, so no vendor match.
    expect(profile.vendor).toBe('generic');
    expect(profile.evidence).toHaveLength(8);
    expect(profile.evidence[7]).toBe('HistoryRecord software="Tool7 Suite"');
  });

  it('one tag may push past the cap (all its keys are collected)', () => {
    const tag = '<HistoryRecord software="Alpha" vendor="Beta" name="Gamma"/>';
    const profile = both(`<IPC-2581>${tag.repeat(3)}<CadHeader vendor="KiCad"/></IPC-2581>`);
    expect(profile.vendor).toBe('generic');
    expect(profile.evidence).toHaveLength(9);
  });

  it('delta (stream only): fake source tags in comments/CDATA/PIs do not match', () => {
    const xml =
      '<?xml version="1.0"?><!-- benign -->' +
      '<!-- <HistoryRecord software="KiCad EDA"/> -->' +
      '<![CDATA[<HistoryRecord software="Altium Designer"/>]]>' +
      '<?pi <CadHeader vendor="Cadence"/>?>' +
      '<IPC-2581><Layer name="L1"/></IPC-2581>';
    const profile = fromStream(xml);
    expect(profile.vendor).toBe('generic');
    expect(profile.evidence).toEqual([]);
    // Legacy string path: the regex scans still see the fake tags, grouped
    // by tag type (HistoryRecord before CadHeader).
    const legacy = detectVendorProfile(xml);
    expect(legacy.vendor).toBe('kicad');
    expect(legacy.confidence).toBe(0.95);
    expect(legacy.evidence).toEqual([
      'HistoryRecord software="KiCad EDA"',
      'HistoryRecord software="Altium Designer"',
      'CadHeader vendor="Cadence"',
    ]);
    // Fake layers in a comment trigger the layer fallback on neither path
    // (the legacy layer scan was already forEachXmlTag-based).
    const layers = both(
      '<!-- benign --><!-- <Layer name="F.Cu"/><Layer name="B.Cu"/> --><IPC-2581/>',
    );
    expect(layers.vendor).toBe('generic');
  });

  it('header-comment detection is unchanged', () => {
    const profile = both('<!-- Exported by KiCad 8.0 --><IPC-2581><Layer name="L1"/></IPC-2581>');
    expect(profile.vendor).toBe('kicad');
    expect(profile.confidence).toBe(0.95);
    expect(profile.evidence).toEqual(['XML header comment names the exporter']);
  });

  it('delta (stream only): namespace-prefixed source tags match via localName', () => {
    const xml = '<ipc:IPC-2581><ipc:HistoryRecord software="KiCad EDA"/></ipc:IPC-2581>';
    const profile = fromStream(xml);
    expect(profile.vendor).toBe('kicad');
    expect(profile.evidence).toEqual(['HistoryRecord software="KiCad EDA"']);
    // Legacy string path: the regex requires the bare tag name.
    const legacy = detectVendorProfile(xml);
    expect(legacy.vendor).toBe('generic');
    expect(legacy.confidence).toBe(0.4);
    expect(legacy.evidence).toEqual([]);
    // Namespaced layers match on both paths (legacy layer scan already
    // used forEachXmlTag localName).
    const layers = both('<ipc:IPC-2581><ipc:Layer name="F.Cu"/><ipc:Layer name="B.Cu"/></ipc:IPC-2581>');
    expect(layers.vendor).toBe('kicad');
    expect(layers.confidence).toBe(0.75);
    expect(layers.evidence).toEqual(['Layer naming F.Cu/B.Cu']);
  });

  it('delta (stream only): `>` inside quoted attribute values does not truncate the tag', () => {
    const before = '<IPC-2581><HistoryRecord note="a > b" software="KiCad EDA"/></IPC-2581>';
    const profile = fromStream(before);
    expect(profile.vendor).toBe('kicad');
    expect(profile.evidence).toEqual(['HistoryRecord software="KiCad EDA"']);
    const inValueXml = '<IPC-2581><HistoryRecord software="Altium > Designer"/></IPC-2581>';
    const inValue = fromStream(inValueXml);
    expect(inValue.vendor).toBe('altium');
    expect(inValue.evidence).toEqual(['HistoryRecord software="Altium > Designer"']);
    // Legacy string path: the regex capture stops at the quoted `>`, so
    // neither software attribute is ever read.
    for (const xml of [before, inValueXml]) {
      const legacy = detectVendorProfile(xml);
      expect(legacy.vendor).toBe('generic');
      expect(legacy.confidence).toBe(0.4);
      expect(legacy.evidence).toEqual([]);
    }
  });

  it('tag names are case-insensitive, attribute keys stay exact-case', () => {
    expect(both('<IPC-2581><historyrecord software="KiCad EDA"/></IPC-2581>').evidence)
      .toEqual(['HistoryRecord software="KiCad EDA"']);
    expect(both('<IPC-2581><CadHEADER vendor="Altium"/></IPC-2581>').vendor).toBe('altium');
    // Legacy behavior: SOFTWARE= was never read, and still is not.
    const upper = both('<IPC-2581><HISTORYRECORD SOFTWARE="KiCad EDA"/></IPC-2581>');
    expect(upper.vendor).toBe('generic');
    expect(upper.evidence).toEqual([]);
  });

  it('layer fallback: KiCad/Altium/generic with exact evidence and confidence', () => {
    const kicad = both('<IPC-2581><Layer name="F.Cu"/><Layer name="B.Cu"/></IPC-2581>');
    expect(kicad).toMatchObject({ vendor: 'kicad', confidence: 0.75, evidence: ['Layer naming F.Cu/B.Cu'] });
    const altium = both('<IPC-2581><Layer name="Top Layer"/><Layer name="Bottom Layer"/></IPC-2581>');
    expect(altium).toMatchObject({
      vendor: 'altium', confidence: 0.7, evidence: ['Layer naming "Top Layer"/"Bottom Layer"'],
    });
    const generic = both('<IPC-2581><Layer name="TOP"/><Layer name="BOTTOM"/></IPC-2581>');
    expect(generic).toMatchObject({ vendor: 'generic', confidence: 0.4, evidence: [] });
    // Software strings that match nothing still precede fallback evidence.
    const mixed = both(
      '<IPC-2581><HistoryRecord software="Acme CAD"/><Layer name="F.Cu"/><Layer name="B.Cu"/></IPC-2581>',
    );
    expect(mixed.vendor).toBe('kicad');
    expect(mixed.evidence).toEqual(['HistoryRecord software="Acme CAD"', 'Layer naming F.Cu/B.Cu']);
  });

  it('entity handling in evidence matches the legacy double-decode', () => {
    const profile = both('<IPC-2581><HistoryRecord software="KiCad &amp;amp; EDA"/></IPC-2581>');
    expect(profile.vendor).toBe('kicad');
    expect(profile.evidence).toEqual(['HistoryRecord software="KiCad & EDA"']);
  });

  it('bundled corpus: string and stream agree, matching pre-7c snapshots', () => {
    const samplesDir = path.resolve(__dirname, '../../public/samples');
    const cases = [
      {
        file: 'hand-written/minimal-2layer/minimal-2layer.xml',
        vendor: 'generic', label: 'Unknown / generic exporter', confidence: 0.4, evidence: [],
      },
      {
        file: 'altium-ldo-pcb/LDO-PCB.cvg',
        vendor: 'altium', label: 'Altium Designer', confidence: 0.7,
        evidence: ['Layer naming "Top Layer"/"Bottom Layer"'],
      },
      {
        file: 'kicad-blind-buried-vias/blind-buried-vias.xml',
        vendor: 'kicad', label: 'KiCad', confidence: 0.95,
        evidence: ['HistoryRecord software="KiCad EDA"'],
      },
      {
        file: 'kicad-miao/miao.xml',
        vendor: 'kicad', label: 'KiCad', confidence: 0.95,
        evidence: ['HistoryRecord software="KiCad EDA"'],
      },
    ] as const;
    for (const c of cases) {
      const xml = fs.readFileSync(path.join(samplesDir, c.file), 'utf8');
      const profile = both(xml);
      expect(profile.vendor, c.file).toBe(c.vendor);
      expect(profile.label, c.file).toBe(c.label);
      expect(profile.confidence, c.file).toBe(c.confidence);
      expect(profile.evidence, c.file).toEqual([...c.evidence]);
    }
  }, 60_000);

  it('testcase10-RevC-Full.xml: identical profile via string and stream, matching pre-7c snapshot', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    const profile = both(xml);
    expect(profile.vendor).toBe('cadence');
    expect(profile.label).toBe('Cadence (Allegro/OrCAD)');
    expect(profile.confidence).toBe(0.95);
    expect(profile.evidence).toEqual(['HistoryRecord software="allegro_17.4S019(7/14/2021)"']);
  }, 60_000);
});

describe('conformance main scan token-stream migration (step 7d)', () => {
  // One raw-bound shared XmlTokenStream feeds the main scan and
  // detectVendorProfile when the caller supplies it (any size) or when
  // the document is at/under CONFORMANCE_RAW_STREAM_MAX_CHARS (built
  // inside; standalone tokenization of a large document measured as a
  // regression — see the cap's doc comment). Large string-only
  // documents keep the legacy TAG_RE scan. Padding a fixture past the
  // cap with a comment forces the legacy path on the identical
  // document, so legacy-vs-stream reports are directly comparable.
  const strip = (r: ReturnType<typeof analyzeIpc2581Conformance>) =>
    ({ ...r, generatedAt: '' });
  const padPastCap = (xml: string) => {
    const need = CONFORMANCE_RAW_STREAM_MAX_CHARS + 10 - xml.length;
    return xml.replace('\n', `\n<!--${'x'.repeat(Math.max(0, need))}-->\n`);
  };
  const legacyVsStream = (xml: string) => {
    const padded = padPastCap(xml);
    expect(padded.length).toBeGreaterThan(CONFORMANCE_RAW_STREAM_MAX_CHARS);
    return {
      legacy: analyzeIpc2581Conformance(padded),
      stream: analyzeIpc2581Conformance(padded, undefined, createXmlTokenStream(padded)),
    };
  };
  const head =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<IPC-2581 revision="C" xmlns="http://webstds.ipc.org/2581">' +
    '<Content><FunctionMode mode="FULL"/></Content>' +
    '<HistoryRecord software="KiCad EDA"/>' +
    '<Ecad><CadHeader units="MM"/><CadData>';
  const tail =
    '</CadData></Ecad><Bom name="B"><BomItem quantity="1">' +
    '<RefDes name="R1"/></BomItem></Bom></IPC-2581>';
  const normalBody =
    '<Step name="B"/><Layer name="F.Cu"/><Layer name="B.Cu"/>' +
    '<Package name="P1"><Outline/></Package>' +
    '<Component refDes="R1" packageRef="P1" layerRef="F.Cu"/>';

  it('normal document: legacy and stream reports are deep-equal', () => {
    const { legacy, stream } = legacyVsStream(head + normalBody + tail);
    expect(strip(stream)).toEqual(strip(legacy));
    expect(stream.layerCount).toBe(2);
    expect(stream.componentCount).toBe(1);
    expect(stream.vendor.vendor).toBe('kicad');
  });

  it('fake tags in comments/CDATA/PIs are ignored on both paths', () => {
    const xml = head +
      '<!-- <Layer name="FAKE"/><Component refDes="RX"/> -->' +
      '<![CDATA[<Layer name="FAKE2"/>]]><?pi <Layer name="FAKE3"/>?>' +
      '<Layer name="F.Cu"/><Package name="P1"><Outline/></Package>' +
      '<Component refDes="R1" packageRef="P1"/>' + tail;
    const { legacy, stream } = legacyVsStream(xml);
    expect(strip(stream)).toEqual(strip(legacy));
    expect(stream.layerCount).toBe(1);
    expect(stream.componentCount).toBe(1);
  });

  it('duplicate attributes, dimensions, and tag balance agree on both paths', () => {
    const dup = legacyVsStream(head +
      '<Layer name="F.Cu" name="F.Cu" thickness="-1"/>' +
      '<Package name="P1"><Outline/></Package>' +
      '<Component refDes="R1" packageRef="P1"/>' + tail);
    expect(strip(dup.stream)).toEqual(strip(dup.legacy));
    expect(dup.stream.findings.map((f) => f.code))
      .toEqual(expect.arrayContaining(['duplicate-attributes', 'bad-dimension']));
    const unbalanced = legacyVsStream(head +
      '<Layer name="F.Cu"><Package name="P1"></Layer>' +
      '<Component refDes="R1" packageRef="P1"/>' + tail);
    expect(strip(unbalanced.stream)).toEqual(strip(unbalanced.legacy));
    expect(unbalanced.stream.findings.map((f) => f.code)).toContain('unbalanced-tags');
  });

  it('delta (stream only): namespace-prefixed tags match via localName', () => {
    const xml = head.replace('<IPC-2581', '<ipc:IPC-2581') +
      '<ipc:Layer name="F.Cu"/>' +
      '<ipc:Package name="P1"><ipc:Outline/></ipc:Package>' +
      '<ipc:Component refDes="R1" packageRef="P1"/>' +
      tail.replace('</IPC-2581>', '</ipc:IPC-2581>');
    const { legacy, stream } = legacyVsStream(xml);
    // Legacy TAG_RE switch compared the full prefixed name.
    expect(legacy.layerCount).toBe(0);
    expect(legacy.componentCount).toBe(0);
    expect(stream.layerCount).toBe(1);
    expect(stream.componentCount).toBe(1);
    expect(stream.packageCount).toBe(1);
  });

  it('delta (stream only): `>` inside quoted attribute values does not truncate', () => {
    const xml = head +
      '<Layer name="F.Cu"/><Package name="P1"><Outline/></Package>' +
      '<Component note="a > b" refDes="R1" packageRef="P1"/>' + tail;
    const { legacy, stream } = legacyVsStream(xml);
    expect(legacy.findings.map((f) => f.code))
      .toEqual(expect.arrayContaining(['missing-refdes', 'missing-packageref']));
    expect(stream.findings.map((f) => f.code))
      .not.toEqual(expect.arrayContaining(['missing-refdes', 'missing-packageref']));
    expect(stream.componentCount).toBe(1);
  });

  it('delta (stream only): fake tags in a DOCTYPE subset and `<x / >`', () => {
    const doctype = legacyVsStream(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE IPC-2581 [<!ENTITY x "<Layer name=\'FAKE\'/>">]>\n' +
      head.split('\n')[1] +
      '<Layer name="F.Cu"/><Package name="P1"><Outline/></Package>' +
      '<Component refDes="R1" packageRef="P1"/>' + tail);
    expect(doctype.legacy.layerCount).toBe(2);
    expect(doctype.stream.layerCount).toBe(1);
    const spaced = legacyVsStream(head +
      '<Layer name="F.Cu"/><Package name="P1" / >' +
      '<Component refDes="R1" packageRef="P1"/>' + tail);
    expect(spaced.legacy.findings.map((f) => f.code)).toContain('unbalanced-tags');
    expect(spaced.stream.findings.map((f) => f.code)).not.toContain('unbalanced-tags');
  });

  it('small string-only documents use the stream; large ones keep legacy', () => {
    const xml = head +
      '<ipc:Layer name="F.Cu"/><ipc:Component refDes="R1" packageRef="P1"/>' + tail;
    // Under the cap the raw stream is built inside conformance.
    expect(analyzeIpc2581Conformance(xml).layerCount).toBe(1);
    // Past the cap, string-only input is the legacy scan exactly.
    expect(analyzeIpc2581Conformance(padPastCap(xml)).layerCount).toBe(0);
  });

  it('a stream bound to another document is ignored, never trusted', () => {
    // Simulates mistakenly passing the pipeline's rewritten-bound stream:
    // diagnostics must describe the raw xml argument, not the stream.
    const rewritten = head + '<Layer name="REWRITTEN"/>' + tail;
    const report = analyzeIpc2581Conformance(
      head + normalBody + tail, undefined, createXmlTokenStream(rewritten));
    expect(report.layerCount).toBe(2);
    expect(strip(report)).toEqual(strip(analyzeIpc2581Conformance(head + normalBody + tail)));
  });

  it('bundled corpus: stream and legacy reports are deep-equal', () => {
    const samplesDir = path.resolve(__dirname, '../../public/samples');
    const files = [
      'hand-written/minimal-2layer/minimal-2layer.xml',
      'hand-written/user-models/user-models.xml',
      'altium-ldo-pcb/LDO-PCB.cvg',
      'kicad-blind-buried-vias/blind-buried-vias.xml',
      'kicad-miao/miao.xml',
    ];
    for (const file of files) {
      const xml = fs.readFileSync(path.join(samplesDir, file), 'utf8');
      const { legacy, stream } = legacyVsStream(xml);
      expect(strip(stream), file).toEqual(strip(legacy));
      // Default (under-cap, stream built inside) matches the stream path
      // on the unpadded document too.
      expect(strip(analyzeIpc2581Conformance(
        xml, undefined, createXmlTokenStream(xml))), file)
        .toEqual(strip(analyzeIpc2581Conformance(xml)));
    }
  }, 60_000);

  it('testcase10-RevC-Full.xml: supplied raw stream deep-equals legacy default', () => {
    const xml = fs.readFileSync(
      path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml'),
      'utf8',
    );
    expect(xml.length).toBeGreaterThan(CONFORMANCE_RAW_STREAM_MAX_CHARS);
    const legacy = analyzeIpc2581Conformance(xml);
    const stream = analyzeIpc2581Conformance(xml, undefined, createXmlTokenStream(xml));
    expect(strip(stream)).toEqual(strip(legacy));
  }, 60_000);
});
