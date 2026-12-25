import { describe, expect, it } from 'vitest';
import { resolvePackageSpec, type PackageSpec } from '../plugins/models/packageSpec';
import {
  acknowledgePackageGroup,
  applyPackageWaiver,
  clearPackageGroupWaiver,
  decodePackageDesignations,
  exportPackageVerificationsCsv,
  exportPackageVerificationsJson,
  exportPackageVerificationsMarkdown,
  filterConflictsOnly,
  findPackageWaiver,
  loadPackageVerifierWaivers,
  pinOneQuadrant,
  verifyPackage,
  type WaiverStorageLike,
} from '../plugins/models/packageVerifier';
import {
  buildPackageDiagnostics,
  exportModelDiagnosticsCsv,
  exportModelDiagnosticsJson,
  exportModelDiagnosticsMarkdown,
  filterDiagnosticsConflictsOnly,
  formatModelDiagnosticsText,
} from '../plugins/models/modelDiagnostics';
import type { BomRow } from '../core/pluginTypes';

function fakeStorage(): WaiverStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
  };
}

function cqfpSpec(overrides: Partial<PackageSpec> = {}): PackageSpec {
  return {
    ...resolvePackageSpec({ packageName: 'cqfp64', partName: '5962H1321201VXC', refDes: 'U2', pinCount: 64 }),
    ...overrides,
  };
}

describe('MIL/JEDEC package verifier', () => {
  it('verifies U8C SMD-0.2 evidence chain', () => {
    const spec = resolvePackageSpec({
      packageName: 'TRXDFN3_795x541x269l200x206am',
      partName: 'JANSR2N7503U8C', refDes: 'Q1', pinCount: 3,
    });
    const result = verifyPackage({
      packageName: 'TRXDFN3_795x541x269l200x206am', partNumber: 'JANSR2N7503U8C',
      refDes: 'Q1', pinCount: 3, spec, chosenSource: 'Generated JEDEC/reference model',
    });
    expect(result.standard).toMatch(/19500/);
    expect(result.evidence.join('\n')).toMatch(/U8C|SMD-0\.2/);
    expect(result.conflicts.some((c) => c.severity === 'error')).toBe(false);
  });

  it('flags ceramic proxy and LGA without columns', () => {
    const ceramic = resolvePackageSpec({ packageName: 'cqfp64', partName: '5962H1321201VXC', refDes: 'U2', pinCount: 64 });
    const proxy = verifyPackage({ packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64, spec: ceramic, chosenSource: 'KiCad plastic proxy' });
    expect(proxy.conflicts.map((c) => c.code)).toContain('ceramic-proxy');

    const lga = { ...resolvePackageSpec({ packageName: 'LGA255-127P16X16_21', partName: '5962F07A0101VUC', refDes: 'U17', pinCount: 255 }), leadForm: 'land' as const };
    const result = verifyPackage({ packageName: 'LGA255-127P16X16_21', partNumber: '5962F07A0101VUC', pinCount: 255, spec: lga });
    expect(result.conflicts.map((c) => c.code)).toContain('lga-no-columns');
  });

  it('flags tantalum case body mismatch', () => {
    const spec = resolvePackageSpec({ packageName: 'CAPC3216X160N', partName: 'CWR19KH105KCCB', refDes: 'C1', pinCount: 2 });
    const wrong = { ...spec, bodyXmm: 7.3, bodyYmm: 4.3, bodyZmm: 3.1 };
    const result = verifyPackage({ packageName: 'CAPC3216X160N', partNumber: 'CWR19KH105KCCB', pinCount: 2, spec: wrong });
    expect(result.conflicts.map((c) => c.code)).toContain('tantalum-case');
  });
});

describe('package decoders (defensible, provenance-labeled)', () => {
  it('decodes MIL-PRF-19500 suffixes with known outlines', () => {
    const cases: Array<[string, string, number]> = [
      ['JANSR2N2222AUBC', 'UBC', 4],
      ['JANTX2N2222AUB', 'UB', 4],
      ['JANSR2N7503U8C', 'U8C', 3],
      ['JAN2N7503U8', 'U8', 3],
      ['JANTXV1N4148UA', 'UA', 3],
      ['JANS1N4148US', 'US', 2],
    ];
    for (const [part, suffix, pins] of cases) {
      const decode = decodePackageDesignations({ packageName: 'x', partNumber: part })
        .find((d) => d.kind === 'mil-prf-19500');
      expect(decode?.fields.suffix, part).toBe(suffix);
      expect(decode?.knownOutline, part).toBe(true);
      expect(decode?.provenance, part).toBe('standard-table');
      expect(decode?.fields.pins, part).toBe(pins);
    }
  });

  it('recognizes UD/UMC without inventing an outline', () => {
    for (const part of ['JANS2N1234UD', 'JANSR2N1234UMC']) {
      const decode = decodePackageDesignations({ packageName: 'x', partNumber: part })
        .find((d) => d.kind === 'mil-prf-19500');
      expect(decode?.knownOutline, part).toBe(false);
      expect(decode?.provenance, part).toBe('recognized-only');
      expect(decode?.fields.bodyXmm, part).toBeUndefined();
    }
  });

  it('decodes JAN quality levels separately from the outline', () => {
    const quality = (part: string) => decodePackageDesignations({ packageName: 'x', partNumber: part })
      .find((d) => d.kind === 'jan-quality');
    expect(quality('JANSR2N7503U8C')?.fields.quality).toBe('JANSR');
    expect(quality('JANTXV1N4148UA')?.detail).toMatch(/visual/);
    expect(quality('JAN1N4148US')?.knownOutline).toBe(false);
  });

  it('reports the 5962 case letter as a candidate only, never an outline', () => {
    const decode = decodePackageDesignations({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64,
    }).find((d) => d.kind === '5962');
    expect(decode?.knownOutline).toBe(false);
    expect(decode?.provenance).toBe('recognized-only');
    expect(decode?.fields.caseLetterCandidate).toBe('X');
    expect(decode?.fields.classCandidate).toBe('V');
    expect(decode?.detail).toMatch(/slash-sheet-defined/);
  });

  it('decodes CDFP F-series, CLCC, CCGA/LGA, and CQFP', () => {
    const cdfp = decodePackageDesignations({ packageName: 'CDFP14', pinCount: 14 })
      .find((d) => d.kind === 'cdfp');
    expect(cdfp?.knownOutline).toBe(true);
    expect(cdfp?.fields.outline).toBe('CDFP3-F14');
    const cdfpUnknown = decodePackageDesignations({ packageName: 'CDFP99', pinCount: 99 })
      .find((d) => d.kind === 'cdfp');
    expect(cdfpUnknown?.knownOutline).toBe(false);
    expect(cdfpUnknown?.provenance).toBe('recognized-only');

    const clcc = decodePackageDesignations({ packageName: 'CLCC44', pinCount: 44 })
      .find((d) => d.kind === 'clcc');
    expect(clcc?.fields).toMatchObject({ pins: 44, pitchMm: 1.27, material: 'ceramic', leadForm: 'castellated' });

    const lga = decodePackageDesignations({ packageName: 'LGA255-127P16X16_21', pinCount: 255 })
      .find((d) => d.kind === 'ccga-lga');
    expect(lga?.fields).toMatchObject({ token: 'LGA', pins: 255, cols: 16, rows: 16 });
    const ccga = decodePackageDesignations({ packageName: 'CCGA624', pinCount: 624 })
      .find((d) => d.kind === 'ccga-lga');
    expect(ccga?.detail).toMatch(/columns, not BGA balls/);

    const cqfp = decodePackageDesignations({ packageName: 'cqfp64', pinCount: 64 })
      .find((d) => d.kind === 'cqfp');
    expect(cqfp?.fields).toMatchObject({ pins: 64, material: 'ceramic', leadForm: 'formed-flat' });
  });

  it('decodes CWR/CDR/RM only for known cases', () => {
    const cwr = decodePackageDesignations({ packageName: 'x', partNumber: 'CWR19KH105KCCB' })
      .find((d) => d.kind === 'cwr');
    expect(cwr?.knownOutline).toBe(true);
    expect(cwr?.fields.caseCode).toBe('B');
    const cwr06 = decodePackageDesignations({ packageName: 'x', partNumber: 'CWR06KC105KC' })
      .find((d) => d.kind === 'cwr');
    expect(cwr06?.knownOutline).toBe(false);
    expect(cwr06?.detail).toMatch(/rating table/);

    expect(decodePackageDesignations({ packageName: 'x', partNumber: 'CDR32BP103BKWS' })
      .find((d) => d.kind === 'cdr')?.fields.eiaCase).toBe('1206');
    expect(decodePackageDesignations({ packageName: 'x', partNumber: 'CDR99BP103BKWS' })
      .find((d) => d.kind === 'cdr')?.knownOutline).toBe(false);
    expect(decodePackageDesignations({ packageName: 'x', partNumber: 'RM1206F102CT' })
      .find((d) => d.kind === 'rm')?.knownOutline).toBe(true);
    expect(decodePackageDesignations({ packageName: 'x', partNumber: 'RM9999F102CT' })
      .find((d) => d.kind === 'rm')?.knownOutline).toBe(false);
  });
});

describe('weighted confidence, severity, and recommended action', () => {
  it('breaks confidence into weighted factors minus a conflict penalty', () => {
    const spec = resolvePackageSpec({
      packageName: 'TRXDFN3_795x541x269l200x206am',
      partName: 'JANSR2N7503U8C', refDes: 'Q1', pinCount: 3,
    });
    const result = verifyPackage({
      packageName: 'TRXDFN3_795x541x269l200x206am', partNumber: 'JANSR2N7503U8C',
      refDes: 'Q1', pinCount: 3, spec, chosenSource: 'Generated JEDEC/reference model',
    });
    const weighted = result.confidenceBreakdown.filter((f) => f.factor !== 'conflict-penalty');
    expect(weighted.reduce((sum, f) => sum + f.weight, 0)).toBeCloseTo(1, 6);
    expect(result.confidence).toBeGreaterThan(0.7);
    expect(result.confidenceLabel).toBe('high');
    expect(result.dimensionProvenance).toBeDefined();
    expect(result.provenance).toContain('standard-table');
    expect(result.evidenceItems.length).toBe(result.evidence.length);
    expect(result.evidenceItems.every((e) => e.weight > 0 && e.provenance)).toBe(true);
  });

  it('scores severity in bands and recommends fixing a ceramic proxy source', () => {
    const result = verifyPackage({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64,
      spec: cqfpSpec(), chosenSource: 'KiCad plastic proxy',
      candidate: { path: 'Package_QFP.3dshapes/LQFP-64_10x10mm_P0.5mm.step' },
    });
    const codes = result.conflicts.map((c) => c.code);
    expect(codes).toContain('ceramic-proxy');
    expect(codes).toContain('kicad-material-mismatch');
    expect(codes).toContain('kicad-lead-form-mismatch');
    for (const c of result.conflicts) {
      if (c.severity === 'error') expect(c.severityScore).toBeGreaterThanOrEqual(80);
      if (c.severity === 'warning') expect(c.severityScore).toBeGreaterThanOrEqual(40);
      if (c.severity === 'warning') expect(c.severityScore).toBeLessThan(80);
      if (c.severity === 'info') expect(c.severityScore).toBeLessThan(40);
      expect(c.recommendedAction).toBeDefined();
    }
    expect(result.maxSeverity).toBe('warning');
    expect(result.recommendedAction).toBe('fix-model-source');
    expect(result.severityScore).toBeGreaterThan(0);
    expect(result.activeConflicts).toEqual(result.conflicts);
    expect(result.waivedConflicts).toEqual([]);
  });
});

describe('waivers, acknowledgement persistence, and conflicts-only filter', () => {
  it('persists, applies code-specific and whole-group waivers, and clears', () => {
    const storage = fakeStorage();
    const result = verifyPackage({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64,
      spec: cqfpSpec(), chosenSource: 'KiCad plastic proxy',
    });
    expect(result.conflicts.length).toBeGreaterThan(1);

    const waivers = acknowledgePackageGroup('group-1', {
      packageName: 'cqfp64', conflictCodes: ['ceramic-proxy'], note: 'proxy accepted',
      now: new Date('2026-12-24T00:00:00Z'),
    }, storage);
    expect(loadPackageVerifierWaivers(storage)).toEqual(waivers);
    const partial = applyPackageWaiver(result, findPackageWaiver(waivers, 'group-1'));
    expect(partial.waivedConflicts.map((c) => c.code)).toEqual(['ceramic-proxy']);
    expect(partial.activeConflicts.length).toBe(result.conflicts.length - 1);
    expect(partial.conflicts.find((c) => c.code === 'ceramic-proxy')?.waived).toBe(true);

    const all = acknowledgePackageGroup('group-1', { packageName: 'cqfp64' }, storage);
    const waivedAll = applyPackageWaiver(result, findPackageWaiver(all, 'group-1'));
    expect(waivedAll.activeConflicts).toEqual([]);
    expect(waivedAll.maxSeverity).toBe('none');
    expect(waivedAll.recommendedAction).toBe('accept');
    // Confidence is acknowledgement-independent.
    expect(waivedAll.confidence).toBe(result.confidence);

    expect(clearPackageGroupWaiver('group-1', storage)).toEqual([]);
    expect(loadPackageVerifierWaivers(storage)).toEqual([]);
  });

  it('ignores expired waivers and corrupt storage', () => {
    const storage = fakeStorage();
    const waivers = acknowledgePackageGroup('g', {
      expiresAt: '2026-01-01T00:00:00Z', now: new Date('2025-12-01T00:00:00Z'),
    }, storage);
    expect(findPackageWaiver(waivers, 'g', new Date('2026-06-01T00:00:00Z'))).toBeUndefined();
    storage.setItem('pcb3d-package-verifier-waivers-v1', '{not json');
    expect(loadPackageVerifierWaivers(storage)).toEqual([]);
    expect(loadPackageVerifierWaivers(null)).toEqual([]);
  });

  it('filters conflicts-only by active state and minimum severity', () => {
    const conflicted = verifyPackage({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64,
      spec: cqfpSpec(), chosenSource: 'KiCad plastic proxy',
    });
    const cleanSpec = resolvePackageSpec({
      packageName: 'TRXDFN3_795x541x269l200x206am',
      partName: 'JANSR2N7503U8C', refDes: 'Q1', pinCount: 3,
    });
    const clean = verifyPackage({
      packageName: 'TRXDFN3_795x541x269l200x206am', partNumber: 'JANSR2N7503U8C',
      refDes: 'Q1', pinCount: 3, spec: cleanSpec, chosenSource: 'Generated JEDEC/reference model',
    });
    const waived = applyPackageWaiver(conflicted, {
      groupKey: 'g', acknowledgedAt: '2026-12-24T00:00:00Z',
    });
    const rows = [
      { id: 'conflicted', verification: conflicted },
      { id: 'clean', verification: clean },
      { id: 'waived', verification: waived },
    ];
    // The U8C row carries only an info-level pin1-unknown conflict.
    expect(clean.maxSeverity).toBe('info');
    expect(filterConflictsOnly(rows).map((r) => r.id)).toEqual(['conflicted', 'clean']);
    expect(filterConflictsOnly(rows, { minSeverity: 'warning' }).map((r) => r.id))
      .toEqual(['conflicted']);
    expect(filterConflictsOnly(rows, { includeWaived: true, minSeverity: 'warning' }).map((r) => r.id))
      .toEqual(['conflicted', 'waived']);
    expect(filterConflictsOnly(rows, { minSeverity: 'error' })).toEqual([]);
  });
});

describe('verifier export', () => {
  const rows = () => [{
    packageName: 'cqfp64, "mil"|test',
    groupKey: 'g1',
    partNumbers: ['5962H1321201VXC'],
    componentCount: 2,
    refDes: ['U2', 'U3'],
    verification: verifyPackage({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64,
      spec: cqfpSpec(), chosenSource: 'KiCad plastic proxy',
    }),
  }];

  it('exports JSON with decoders, breakdown, and conflicts', () => {
    const parsed = JSON.parse(exportPackageVerificationsJson(rows())) as {
      format: string; version: number;
      groups: Array<Record<string, unknown>>;
    };
    expect(parsed.format).toBe('pcb3d-package-verifier');
    expect(parsed.version).toBe(2);
    expect(parsed.groups[0].recommendedAction).toBeDefined();
    expect(Array.isArray(parsed.groups[0].decoders)).toBe(true);
    expect(Array.isArray(parsed.groups[0].confidenceBreakdown)).toBe(true);
    expect(Array.isArray(parsed.groups[0].conflicts)).toBe(true);
  });

  it('exports CSV with quoting and Markdown with pipe escaping', () => {
    const csv = exportPackageVerificationsCsv(rows());
    expect(csv.split('\n')[0]).toContain('packageName,groupKey,partNumbers');
    expect(csv).toContain('"cqfp64, ""mil""|test"');
    expect(csv).toContain('ceramic-proxy');
    const md = exportPackageVerificationsMarkdown(rows());
    expect(md).toContain('# Package verifier report');
    expect(md).toContain('cqfp64, "mil"\\|test');
    expect(md).toContain('## cqfp64, "mil"|test');
    expect(md).toContain('Decoders:');
  });
});

describe('geometry / polarity / exposed-pad / height cross-checks', () => {
  it('flags pad span far beyond body+lead and lead-span disagreement', () => {
    const spec = cqfpSpec({
      pinOne: { x: -1, y: 1 },
      pinPositions: [
        { number: '1', xMm: -20, yMm: 20, widthMm: 0.4, heightMm: 1 },
        { number: '17', xMm: 20, yMm: 20, widthMm: 0.4, heightMm: 1 },
        { number: '33', xMm: 20, yMm: -20, widthMm: 0.4, heightMm: 1 },
        { number: '49', xMm: -20, yMm: -20, widthMm: 0.4, heightMm: 1 },
      ],
    });
    const result = verifyPackage({
      packageName: 'cqfp64', partNumber: '5962H1321201VXC', pinCount: 64, spec,
    });
    expect(result.conflicts).toContainEqual(expect.objectContaining({
      code: 'pad-span-mismatch', severity: 'error', recommendedAction: 'verify-outline',
    }));
    expect(result.evidence.join('\n')).toMatch(/Pad span/);

    const leadSpan = verifyPackage({
      packageName: 'cqfp64', pinCount: 64,
      spec: cqfpSpec({ leadSpanXmm: 40, leadSpanYmm: 40 }),
    });
    expect(leadSpan.conflicts.map((c) => c.code)).toContain('lead-span-mismatch');
  });

  it('checks pin-1 quadrant against the IPC pin-1 pad', () => {
    expect(pinOneQuadrant({ x: -1, y: 1 })).toBe('NW');
    expect(pinOneQuadrant({ x: 1, y: -1 })).toBe('SE');
    expect(pinOneQuadrant({ x: 0, y: 0 })).toBe('center');
    const spec = cqfpSpec({
      pinOne: { x: -1, y: 1 },
      pinPositions: [
        { number: '1', xMm: 8, yMm: -8, widthMm: 0.4, heightMm: 1 },
        { number: '17', xMm: -8, yMm: -8, widthMm: 0.4, heightMm: 1 },
        { number: '33', xMm: -8, yMm: 8, widthMm: 0.4, heightMm: 1 },
        { number: '49', xMm: 8, yMm: 8, widthMm: 0.4, heightMm: 1 },
      ],
    });
    const result = verifyPackage({ packageName: 'cqfp64', pinCount: 64, spec });
    expect(result.conflicts.map((c) => c.code)).toContain('pin1-quadrant-mismatch');
    expect(result.evidence.join('\n')).toMatch(/quadrant NW/);
  });

  it('flags unmarked tantalum/diode polarity and unknown pin mapping', () => {
    const tantalum = resolvePackageSpec({
      packageName: 'CAPC3216X160N', partName: 'CWR19KH105KCCB', refDes: 'C1', pinCount: 2,
    });
    const unmarked = verifyPackage({
      packageName: 'CAPC3216X160N', partNumber: 'CWR19KH105KCCB', pinCount: 2,
      spec: { ...tantalum, polarized: false },
    });
    expect(unmarked.conflicts).toContainEqual(expect.objectContaining({
      code: 'polarity-unmarked', recommendedAction: 'verify-polarity',
    }));

    const numeric = verifyPackage({
      packageName: 'CAPC3216X160N', partNumber: 'CWR19KH105KCCB', pinCount: 2,
      spec: {
        ...tantalum,
        pinPositions: [
          { number: '1', xMm: -1, yMm: 0, widthMm: 0.8, heightMm: 1.6 },
          { number: '2', xMm: 1, yMm: 0, widthMm: 0.8, heightMm: 1.6 },
        ],
      },
    });
    expect(numeric.conflicts.map((c) => c.code)).toContain('polarity-pin-mapping-unknown');

    const diode = verifyPackage({
      packageName: 'DIODFN3_1015X751X3', refDes: 'D1', pinCount: 3,
      spec: {
        ...resolvePackageSpec({ packageName: 'DIODFN3_1015X751X3', refDes: 'D1', pinCount: 3 }),
        passiveKind: 'diode' as const, polarized: false,
      },
    });
    expect(diode.conflicts.map((c) => c.code)).toContain('polarity-unmarked');
  });

  it('flags oversize/unmodeled/unknown exposed pads', () => {
    const oversize = verifyPackage({
      packageName: 'QFN32', pinCount: 32,
      spec: {
        ...resolvePackageSpec({ packageName: 'QFN32', refDes: 'U1', pinCount: 32 }),
        exposedPadXmm: 99, exposedPadYmm: 99,
      },
    });
    expect(oversize.conflicts).toContainEqual(expect.objectContaining({
      code: 'exposed-pad-oversize', severity: 'error',
    }));

    const qfn = resolvePackageSpec({ packageName: 'QFN32', refDes: 'U1', pinCount: 32 });
    const unknown = verifyPackage({
      packageName: 'QFN32', pinCount: 32,
      spec: { ...qfn, exposedPadXmm: undefined, exposedPadYmm: undefined },
    });
    expect(unknown.conflicts.map((c) => c.code)).toContain('exposed-pad-unknown');

    const unmodeled = verifyPackage({
      packageName: 'QFN32', pinCount: 32,
      spec: {
        ...qfn, exposedPadXmm: undefined, exposedPadYmm: undefined,
        pinPositions: [
          { number: 'EP', xMm: 0, yMm: 0, widthMm: qfn.bodyXmm * 0.6, heightMm: qfn.bodyYmm * 0.6 },
          { number: '1', xMm: -qfn.bodyXmm / 2, yMm: qfn.bodyYmm / 2, widthMm: 0.25, heightMm: 0.5 },
          { number: '9', xMm: qfn.bodyXmm / 2, yMm: qfn.bodyYmm / 2, widthMm: 0.25, heightMm: 0.5 },
          { number: '17', xMm: qfn.bodyXmm / 2, yMm: -qfn.bodyYmm / 2, widthMm: 0.25, heightMm: 0.5 },
          { number: '25', xMm: -qfn.bodyXmm / 2, yMm: -qfn.bodyYmm / 2, widthMm: 0.25, heightMm: 0.5 },
        ],
      },
    });
    expect(unmodeled.conflicts.map((c) => c.code)).toContain('exposed-pad-unmodeled');
  });

  it('flags placeholder height and extrapolated dimensions', () => {
    const placeholder = verifyPackage({
      packageName: 'cqfp64', pinCount: 64, spec: cqfpSpec({ bodyZmm: 0.254 }),
    });
    expect(placeholder.conflicts.map((c) => c.code)).toContain('placeholder-height');

    const extrapolated = verifyPackage({
      packageName: 'CDFP99', pinCount: 99,
      spec: {
        ...resolvePackageSpec({ packageName: 'CDFP99', refDes: 'U9', pinCount: 99 }),
        dimensionSource: 'extrapolated prior (no exact JEDEC/MIL outline for this pin count/pitch)',
      },
    });
    expect(extrapolated.dimensionProvenance).toBe('extrapolated-prior');
    expect(extrapolated.conflicts.map((c) => c.code)).toContain('dimension-extrapolated');
  });

  it('does not flag a matching KiCad tantalum candidate', () => {
    const spec = resolvePackageSpec({
      packageName: 'CAPC3216X160N', partName: 'CWR19KH105KCCB', refDes: 'C1', pinCount: 2,
    });
    const result = verifyPackage({
      packageName: 'CAPC3216X160N', partNumber: 'CWR19KH105KCCB', pinCount: 2, spec,
      chosenSource: 'KiCad close equivalent',
      candidate: { path: 'Capacitor_Tantalum_SMD.3dshapes/CP_EIA-3216-12_Kemet-B.step' },
    });
    expect(result.conflicts.map((c) => c.code)).not.toContain('kicad-material-mismatch');
    expect(result.conflicts.map((c) => c.code)).not.toContain('kicad-lead-form-mismatch');
  });
});

describe('modelDiagnostics integration', () => {
  it('passes candidate paths, applies waivers, filters, and exports', () => {
    const spec = cqfpSpec();
    const row: BomRow = {
      id: 'c1', refDes: 'U2', partNumber: '5962H1321201VXC', packageName: 'cqfp64',
      side: 'top', mount: 'smt', populate: 'yes', pinCount: 64,
      nets: [], attributes: {}, extras: {}, matchedExternal: false,
    };
    const outcomes = new Map([['c1', {
      componentId: 'c1', refDes: 'U2', packageName: 'cqfp64',
      kind: 'kicad-proxy' as const, detail: 'KiCad plastic proxy',
      candidatePath: 'Package_QFP.3dshapes/LQFP-64_10x10mm_P0.5mm.step',
    }]]);
    const specs = new Map([['c1', spec]]);

    const first = buildPackageDiagnostics([row], specs, outcomes);
    expect(first.groups[0].candidatePaths).toEqual([
      'Package_QFP.3dshapes/LQFP-64_10x10mm_P0.5mm.step',
    ]);
    expect(first.groups[0].verification.conflicts.map((c) => c.code))
      .toContain('kicad-lead-form-mismatch');
    expect(first.summary.groupsWithActiveConflicts).toBe(1);
    expect(first.summary.activeVerificationConflicts).toBe(first.summary.verificationConflicts);
    expect(filterDiagnosticsConflictsOnly(first.groups)).toHaveLength(1);

    const waived = buildPackageDiagnostics([row], specs, outcomes, {
      waivers: [{ groupKey: first.groups[0].key, acknowledgedAt: '2026-12-24T00:00:00Z' }],
    });
    expect(waived.groups[0].verification.activeConflicts).toEqual([]);
    expect(waived.summary.waivedVerificationConflicts).toBe(waived.summary.verificationConflicts);
    expect(filterDiagnosticsConflictsOnly(waived.groups)).toEqual([]);
    expect(filterDiagnosticsConflictsOnly(waived.groups, { includeWaived: true })).toHaveLength(1);

    const text = formatModelDiagnosticsText(waived.groups, waived.summary);
    expect(text).toContain('PCB 3D model-source diagnostics');
    expect(text).toContain('Verifier conflicts:');
    expect(text).toContain('Waiver: acknowledged');
    expect(exportModelDiagnosticsCsv(waived.groups)).toContain('cqfp64');
    expect(JSON.parse(exportModelDiagnosticsJson(waived.groups, waived.summary)).summary)
      .toBeDefined();
    expect(exportModelDiagnosticsMarkdown(waived.groups, waived.summary))
      .toContain('# Package verifier report');
  });
});
