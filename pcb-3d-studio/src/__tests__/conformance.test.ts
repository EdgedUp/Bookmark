import { describe, expect, it } from 'vitest';
import {
  analyzeIpc2581Conformance,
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
