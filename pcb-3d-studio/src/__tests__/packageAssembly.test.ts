import { describe, expect, it } from 'vitest';
import { parseIpc2581Geometry, type IpcPackageDefinition } from '../core/ipcGeometryParser';
import { resolvePackageSpec, usableOutlinePolygon } from '../plugins/models/packageSpec';
import { prepareTextExport } from '../utils/exportGateway';
import { inferExportFormat } from '../utils/exportPipeline';
import { buildProceduralPackageGeometry } from '../plugins/models/proceduralPackages';
import {
  assemblyToStep,
  buildPackageAssembly,
  cadqueryScriptForAssembly,
  clearPackageAssemblyCache,
  getOrBuildPackageAssembly,
  getPackageAssemblyCacheStats,
  normalizePackageSpec,
  resolvePackageTemplate,
  validatePackageAssembly,
} from '../plugins/models/packageAssembly';

function gridDefinition(opts: {
  depopulate?: (row: number, col: number) => boolean;
  thermal?: boolean;
  duplicate?: boolean;
  outlineScale?: number;
} = {}): IpcPackageDefinition {
  const pins: IpcPackageDefinition['pins'] = [];
  const pitch = 1.27;
  const n = 27;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (opts.depopulate?.(row, col)) continue;
      pins.push({
        number: `${String.fromCharCode(65 + (row % 26))}${col + 1}`,
        x: (col - (n - 1) / 2) * pitch,
        y: ((n - 1) / 2 - row) * pitch,
        widthMm: 0.63,
        heightMm: 0.63,
      });
    }
  }
  if (opts.thermal) {
    pins.push({ number: 'EP', x: 0, y: 0, widthMm: 8, heightMm: 8 });
  }
  if (opts.duplicate && pins.length) pins.push({ ...pins[0] });
  const half = ((n - 1) / 2) * pitch + 1.6;
  const s = opts.outlineScale ?? 1;
  const ring = [
    { x: -half * s, y: -half * s },
    { x: half * s, y: -half * s },
    { x: half * s, y: half * s },
    { x: -half * s, y: half * s },
    { x: -half * s, y: -half * s },
  ];
  return {
    name: 'CCGA729',
    type: 'OTHER',
    heightMm: 4.2,
    pinOne: 'A1',
    outlineBoundsMm: { minX: -half * s, minY: -half * s, maxX: half * s, maxY: half * s },
    assemblyBoundsMm: { minX: -half, minY: -half, maxX: half, maxY: half },
    outlinePolygonsMm: [ring],
    assemblyPolygonsMm: [ring.map((p) => ({ x: p.x / s, y: p.y / s }))],
    pins,
  };
}

function cgaSpec(definition: IpcPackageDefinition) {
  return resolvePackageSpec({
    packageName: 'CCGA729',
    partName: '5962-TEST',
    refDes: 'U1',
    pinCount: definition.pins.length,
    packageDefinition: definition,
  });
}

describe('IPC package outline parsing', () => {
  it('captures outline/assembly polygon rings and converts inches to mm', () => {
    const xml = `<?xml version="1.0"?><IPC-2581 revision="C"><Content>
      <DictionaryStandard units="INCH"><EntryStandard id="PAD"><Circle diameter="0.025"/></EntryStandard></DictionaryStandard>
      </Content><Ecad><CadHeader units="INCH"/><CadData>
      <Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>
      <Step name="board"><Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="2" y="0"/><PolyStepSegment x="2" y="2"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
      <Package name="BGA100" height="0.1">
        <Outline><Polygon><PolyBegin x="-0.5" y="-0.5"/><PolyStepSegment x="0.5" y="-0.5"/><PolyStepCurve x="-0.5" y="0.5" centerX="0" centerY="0" clockwise="false"/><PolyStepSegment x="-0.5" y="-0.5"/></Polygon></Outline>
        <AssemblyDrawing><Outline><Polygon><PolyBegin x="-0.4" y="-0.4"/><PolyStepSegment x="0.4" y="-0.4"/><PolyStepSegment x="0.4" y="0.4"/><PolyStepSegment x="-0.4" y="-0.4"/></Polygon></Outline></AssemblyDrawing>
        <Pin number="A1"><Location x="-0.45" y="0.45"/><StandardPrimitiveRef id="PAD"/></Pin>
      </Package></Step></CadData></Ecad></IPC-2581>`;
    const geometry = parseIpc2581Geometry(xml);
    const pkg = geometry.packages[0];
    expect(pkg.outlinePolygonsMm).toHaveLength(1);
    expect(pkg.assemblyPolygonsMm).toHaveLength(1);
    // -0.5 inch = -12.7 mm; arc tessellates into multiple points.
    expect(pkg.outlinePolygonsMm![0][0].x).toBeCloseTo(-12.7);
    expect(pkg.outlinePolygonsMm![0].length).toBeGreaterThan(4);
    expect(pkg.assemblyPolygonsMm![0][0].x).toBeCloseTo(-10.16);
    expect(pkg.pins[0].x).toBeCloseTo(-11.43);
  });
});

describe('parsed-pin PackageSpec', () => {
  it('drives a depopulated 27x27 CGA from parsed coordinates, not a full grid', () => {
    const definition = gridDefinition({
      depopulate: (row, col) => (row > 9 && row < 17 && col > 9 && col < 17) || (row === 0 && col === 0),
    });
    const spec = cgaSpec(definition);
    expect(spec.family).toBe('cga');
    expect(spec.pinPositions).toHaveLength(definition.pins.length);
    expect(spec.pinPositions!.length).toBeLessThan(27 * 27);
    // Corner A1 depopulated: no pin at the (-16.51, +16.51) corner.
    expect(spec.pinPositions!.some((p) => p.xMm < -16 && p.yMm > 16)).toBe(false);
    const assembly = buildPackageAssembly(spec);
    expect(assembly.normalized.templateId).toBe('cga-columns');
    expect(assembly.solids.filter((s) => s.role === 'terminal')).toHaveLength(definition.pins.length);
    expect(validatePackageAssembly(assembly)).toEqual([]);
    // Golden bbox: outline half = 13*1.27+1.6 = 18.11 mm.
    expect(assembly.bboxMm.maxX).toBeCloseTo(18.11, 2);
    expect(assembly.bboxMm.minX).toBeCloseTo(-18.11, 2);
    expect(assembly.bboxMm.minZ).toBe(0);
    expect(assembly.bboxMm.maxZ).toBeGreaterThan(2.2);
  });

  it('retains thermal pads separately and dedupes exact duplicate pins', () => {
    const definition = gridDefinition({ thermal: true, duplicate: true });
    const spec = cgaSpec(definition);
    expect(spec.thermalPads).toHaveLength(1);
    expect(spec.thermalPads![0].number).toBe('EP');
    expect(spec.pinPositions!.some((p) => p.number === 'EP')).toBe(false);
    // 729 unique signal pins despite the duplicated entry.
    expect(spec.pinPositions).toHaveLength(729);
    const assembly = buildPackageAssembly(spec);
    expect(assembly.solids.filter((s) => s.role === 'thermal-pad')).toHaveLength(1);
    expect(validatePackageAssembly(assembly)).toEqual([]);
  });

  it('rejects a courtyard outline as the body but keeps the assembly outline', () => {
    const definition = gridDefinition({ outlineScale: 1.6 });
    const spec = cgaSpec(definition);
    // Largest ring is the courtyard; body dims come from assembly bounds,
    // so the courtyard ring must not be extruded as the body.
    expect(usableOutlinePolygon(spec)).toBeUndefined();
    const assembly = buildPackageAssembly(spec);
    expect(assembly.normalized.outlineUsedForBody).toBe(false);
    expect(assembly.bboxMm.maxX).toBeLessThan(20);
  });

  it('keeps same-number pins at different coordinates (non-standard pinout)', () => {
    const definition: IpcPackageDefinition = {
      name: 'CUSTOM8', heightMm: 1.2,
      outlineBoundsMm: { minX: -3, minY: -3, maxX: 3, maxY: 3 },
      assemblyBoundsMm: { minX: -3, minY: -3, maxX: 3, maxY: 3 },
      pins: [
        { number: '1', x: -2, y: 2, widthMm: 0.4, heightMm: 0.4 },
        { number: '1', x: 2, y: 2, widthMm: 0.4, heightMm: 0.4 },
        { number: '2', x: -2, y: -2, widthMm: 0.4, heightMm: 0.4 },
        { number: '3', x: 2, y: -2, widthMm: 0.4, heightMm: 0.4 },
      ],
    };
    const spec = resolvePackageSpec({
      packageName: 'CUSTOM8', refDes: 'U2', pinCount: 4, packageDefinition: definition,
    });
    expect(spec.pinPositions).toHaveLength(4);
    expect(spec.pinPositions!.filter((p) => p.number === '1')).toHaveLength(2);
  });
});

describe('package assembly templates', () => {
  it('routes CFP/QFP/flatpack/BGA/LGA families to dedicated templates', () => {
    const cases: Array<[string, string, number, string]> = [
      ['CDFP24', '5962-TEST', 24, 'ceramic-flatpack'],
      ['CQFP100', '5962-TEST', 100, 'ceramic-qfp'],
      ['LQFP-64_10x10mm', 'STM32', 64, 'qfp'],
      ['FBGA-256', 'DDR3', 256, 'bga-balls'],
      ['LGA16', 'PART', 16, 'lga-lands'],
    ];
    for (const [packageName, partName, pinCount, templateId] of cases) {
      const spec = resolvePackageSpec({ packageName, partName, refDes: 'U1', pinCount });
      expect(resolvePackageTemplate(spec).templateId, packageName).toBe(templateId);
      const assembly = buildPackageAssembly(spec);
      expect(validatePackageAssembly(assembly), packageName).toEqual([]);
      expect(assembly.solids.some((s) => s.role === 'body')).toBe(true);
    }
  });

  it('ceramic hermetic assembly has body, seal ring, lid, and gold terminals', () => {
    const spec = resolvePackageSpec({
      packageName: 'CQFP100', partName: '5962-TEST', refDes: 'U1', pinCount: 100,
    });
    const assembly = buildPackageAssembly(spec);
    const roles = new Set(assembly.solids.map((s) => s.role));
    expect(roles.has('body')).toBe(true);
    expect(roles.has('seal-ring')).toBe(true);
    expect(roles.has('lid')).toBe(true);
    const lid = assembly.solids.find((s) => s.role === 'lid')!;
    expect(lid.material.colorHex).toBe('#d4af37');
    const terminal = assembly.solids.find((s) => s.role === 'terminal')!;
    expect(terminal.material.colorHex).toBe('#c9a227');
    const body = assembly.solids.find((s) => s.role === 'body')!;
    expect(body.material.name).toBe('ceramic-body');
    // Lid sits above seal above body.
    const seal = assembly.solids.find((s) => s.role === 'seal-ring')!;
    expect(seal.zBottomMm).toBeCloseTo(body.zTopMm);
    expect(lid.zBottomMm).toBeCloseTo(seal.zTopMm);
  });

  it('normalized spec hash is stable and schema-versioned', () => {
    const spec = cgaSpec(gridDefinition({ depopulate: (r, c) => r === c }));
    const a = normalizePackageSpec(spec);
    const b = normalizePackageSpec(spec);
    expect(a.schemaVersion).toBe(1);
    expect(a.specHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.specHash).toBe(b.specHash);
    const other = normalizePackageSpec(cgaSpec(gridDefinition()));
    expect(other.specHash).not.toBe(a.specHash);
  });

  it('assembly cache hits by spec key and clears', () => {
    clearPackageAssemblyCache();
    const spec = cgaSpec(gridDefinition({ depopulate: (r) => r === 0 }));
    const first = getOrBuildPackageAssembly(spec);
    const second = getOrBuildPackageAssembly(spec);
    expect(second).toBe(first);
    expect(getPackageAssemblyCacheStats()).toMatchObject({ entries: 1, hits: 1, misses: 1 });
    clearPackageAssemblyCache();
    expect(getPackageAssemblyCacheStats().entries).toBe(0);
  });
});

describe('STEP assembly export', () => {
  const spec = cgaSpec(gridDefinition({
    depopulate: (row, col) => row > 9 && row < 17 && col > 9 && col < 17,
    thermal: true,
  }));
  const assembly = buildPackageAssembly(spec);

  it.each(['AP214', 'AP242'] as const)('writes %s with sub-solids, colors, and mm units', (schema) => {
    const step = assemblyToStep(assembly, schema);
    expect(step.startsWith('ISO-10303-21;')).toBe(true);
    expect(step).toContain(schema === 'AP214' ? 'AUTOMOTIVE_DESIGN' : 'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING');
    expect(step).toContain('SI_UNIT(.MILLI.,.METRE.)');
    expect(step).toContain('ADVANCED_BREP_SHAPE_REPRESENTATION');
    expect(step).toContain('SHAPE_DEFINITION_REPRESENTATION');
    const breps = step.match(/MANIFOLD_SOLID_BREP/g) ?? [];
    expect(breps).toHaveLength(assembly.solids.length);
    const styled = step.match(/STYLED_ITEM/g) ?? [];
    expect(styled).toHaveLength(assembly.solids.length);
    expect(step).toContain('COLOUR_RGB');
    expect(step).not.toContain('NaN');
    expect(step).not.toContain('Infinity');
    // Every referenced entity id exists.
    const defined = new Set([...step.matchAll(/^#(\d+)=/gm)].map((m) => Number(m[1])));
    const missing = [...step.matchAll(/#(\d+)/g)].filter((ref) => !defined.has(Number(ref[1])));
    expect(missing).toHaveLength(0);
    // Body/lid/terminal names survive as distinct sub-solids.
    expect(step).toContain("'body'");
    expect(step).toContain("'lid'");
    expect(step).toContain("'thermal-EP'");
  });

  it('emits an equivalent CadQuery assembly script', () => {
    const script = cadqueryScriptForAssembly(assembly);
    expect(script).toContain('import cadquery as cq');
    expect(script).toContain('assembly = cq.Assembly()');
    expect(script).toContain('cq.Color("#dcd6c8")');
    expect(script).toContain('assembly.save("part.step")');
    expect(script).toContain(assembly.normalized.specHash);
  });

  it('manifest records template, hash, counts, and honest generator', () => {
    expect(assembly.manifest.templateId).toBe('cga-columns');
    expect(assembly.manifest.specHash).toBe(assembly.normalized.specHash);
    expect(assembly.manifest.terminalSolids).toBe(assembly.normalized.pins.length);
    expect(String(assembly.manifest.generator)).toContain('CadQuery unavailable');
  });
});

describe('viewer geometry from parsed outline', () => {
  it('extrudes a non-rectangular outline body and renders thermal pads', () => {
    const definition: IpcPackageDefinition = {
      name: 'QFN16', heightMm: 0.9,
      outlineBoundsMm: { minX: -2, minY: -2, maxX: 2, maxY: 2 },
      assemblyBoundsMm: { minX: -2, minY: -2, maxX: 2, maxY: 2 },
      // L-shaped body outline (missing +x/+y quadrant).
      outlinePolygonsMm: [[
        { x: -2, y: -2 }, { x: 2, y: -2 }, { x: 2, y: 0 },
        { x: 0, y: 0 }, { x: 0, y: 2 }, { x: -2, y: 2 }, { x: -2, y: -2 },
      ]],
      pins: [
        ...Array.from({ length: 4 }, (_, i) => ({ number: String(i + 1), x: -2, y: -1.5 + i, widthMm: 0.3, heightMm: 0.5 })),
        ...Array.from({ length: 4 }, (_, i) => ({ number: String(i + 5), x: -1.5 + i, y: -2, widthMm: 0.5, heightMm: 0.3 })),
        ...Array.from({ length: 4 }, (_, i) => ({ number: String(i + 9), x: 2, y: 1.5 - i, widthMm: 0.3, heightMm: 0.5 })),
        ...Array.from({ length: 4 }, (_, i) => ({ number: String(i + 13), x: 1.5 - i, y: 2, widthMm: 0.5, heightMm: 0.3 })),
        { number: 'EP', x: -0.5, y: -0.5, widthMm: 1.6, heightMm: 1.6 },
      ],
    };
    const spec = resolvePackageSpec({
      packageName: 'QFN16', refDes: 'U3', pinCount: 17, packageDefinition: definition,
    });
    expect(spec.outlinePolygonMm?.length).toBeGreaterThanOrEqual(6);
    expect(spec.thermalPads).toHaveLength(1);
    const geo = buildProceduralPackageGeometry(spec);
    expect(geo.parts.length).toBeGreaterThanOrEqual(2);
    // Body part (first) must not fill the missing quadrant: no body vertex
    // with x > 0.2mm and z < -0.2mm (package +y maps to -z) above lead height.
    const bodyPos = geo.parts[0].geometry.getAttribute('position');
    let quadrantVertices = 0;
    for (let i = 0; i < bodyPos.count; i++) {
      if (bodyPos.getX(i) > 0.0002 && bodyPos.getZ(i) < -0.0002 && bodyPos.getY(i) > 0.0002) {
        quadrantVertices++;
      }
    }
    expect(quadrantVertices).toBe(0);
    for (const part of geo.parts) {
      part.geometry.dispose();
      part.material.dispose();
    }
  });
});

describe('export gateway formats for assembly files', () => {
  it('infers step/py and embeds redacted manifest without corrupting syntax', () => {
    expect(inferExportFormat('part-ap242.step')).toBe('step');
    expect(inferExportFormat('part.stp')).toBe('step');
    expect(inferExportFormat('part.py')).toBe('py');
    const spec = resolvePackageSpec({ packageName: 'CQFP100', partName: '5962-TEST', refDes: 'U1', pinCount: 100 });
    const step = assemblyToStep(buildPackageAssembly(spec), 'AP242');
    const prepared = prepareTextExport(
      { format: 'step', label: 'part', policy: { redacted: true, classification: 'INTERNAL', forbiddenTokens: ['CQFP100'] }, boardIdentity: { boardName: 'secret-board', sourceSha256: null } },
      step,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).not.toContain('CQFP100');
      expect(prepared.content).toContain('/* export-manifest:');
      expect(prepared.content.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
    }
  });

  it('mirrors the outline for bottom-side pad-sourced pins', () => {
    const spec = resolvePackageSpec({
      packageName: 'CUSTOM4',
      refDes: 'U9',
      pinCount: 2,
      packageDefinition: {
        name: 'CUSTOM4', heightMm: 1,
        outlineBoundsMm: { minX: -2, minY: -1, maxX: 3, maxY: 1 },
        assemblyBoundsMm: null,
        outlinePolygonsMm: [[{ x: -2, y: -1 }, { x: 3, y: -1 }, { x: 3, y: 1 }, { x: -2, y: 1 }]],
        pins: [],
      },
      placement: {
        refDes: 'U9', part: 'X', packageRef: 'CUSTOM4', layerRef: 'BOTTOM',
        side: 'BOTTOM', mountType: 'SMT', heightMm: 1, x: 10, y: 10, rotationDeg: 0, mirror: true,
      },
      pads: [
        { layerName: 'BOTTOM', net: 'A', x: 8, y: 10, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, points: [], platingStatus: '', componentRef: 'U9', pin: '1' },
        { layerName: 'BOTTOM', net: 'B', x: 12, y: 10, widthMm: 0.5, heightMm: 0.5, diameterMm: 0.5, points: [], platingStatus: '', componentRef: 'U9', pin: '2' },
      ],
    });
    // Pads at local x -2/+2 flip to +2/-2; outline long side (+3) must flip to -3 side.
    const xs = (spec.outlinePolygonMm ?? []).map((p) => p.x);
    expect(Math.min(...xs)).toBeLessThan(-2.5);
    expect(Math.max(...xs)).toBeLessThan(2.5);
  });
});
