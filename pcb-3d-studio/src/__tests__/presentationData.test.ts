import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { IpcStackupData } from '../core/ipcStackupParser';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { buildConnectivity } from '../plugins/connectivity/connectivity';
import type { PackageSpec } from '../plugins/models/packageSpec';
import { buildPresentationData, inferLayerFunction, type PresentationInput } from '../plugins/presentation/data';
import { AUDIENCE_PRESETS, buildDeck } from '../plugins/presentation/deck';
import type { PresentationOptions } from '../plugins/presentation/types';
import { layerArtworkSvg, outlineSvg, stackupSvg } from '../plugins/presentation/visuals';

function spec(packageName: string, bodyXmm: number, bodyYmm: number, bodyZmm: number, pinCount: number): PackageSpec {
  return {
    family: packageName.startsWith('CAPC') || packageName.startsWith('RESC') ? 'chip' : 'qfp',
    code: packageName, material: 'plastic', leadForm: 'gull-wing',
    bodyXmm, bodyYmm, bodyZmm, pinCount, pitchMm: 0.5,
    confidence: 0.9, confidenceLabel: 'high', evidence: ['synthetic'], source: 'parsed-name',
  };
}

function bomRow(refDes: string, partNumber: string, packageName: string, pinCount: number, side = 'TOP'): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber, packageName, side, mount: 'SMT',
    populate: 'YES', pinCount, nets: [], attributes: {}, extras: {}, matchedExternal: false,
  };
}

/** Deterministic synthetic board: 801 components, 4 copper layers, ~200 nets. */
function syntheticInput(): PresentationInput {
  let seed = 42;
  const rand = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const bomRows: BomRow[] = [];
  const pins: PinSummary[] = [];
  const placements: IpcBoardGeometry['components'] = [];
  const netPinCounts = new Map<string, number>();
  const addPin = (refDes: string, number: number, netName: string): void => {
    pins.push({
      id: `pin/${refDes}.${number}`, number: String(number), name: '', componentId: `comp/${refDes}`,
      refDes, netId: `net/${netName}`, netName,
    });
    netPinCounts.set(netName, (netPinCounts.get(netName) ?? 0) + 1);
  };
  for (let i = 1; i <= 801; i += 1) {
    let refDes: string;
    let partNumber: string;
    let packageName: string;
    let pinCount: number;
    if (i === 1) { refDes = 'U777'; partNumber = 'SECRETPART-999'; packageName = 'CQFP64'; pinCount = 64; }
    else if (i % 25 === 0) { refDes = `TP${i / 25}`; partNumber = 'TP-PART'; packageName = 'TPAD'; pinCount = 1; }
    else if (i % 10 === 0) { refDes = `U${i / 10}`; partNumber = `IC-${i % 7}`; packageName = 'QFP64'; pinCount = 16; }
    else if (i % 2 === 0) { refDes = `C${i / 2}`; partNumber = 'CAP-100N'; packageName = 'CAPC1005X60N'; pinCount = 2; }
    else { refDes = `R${(i + 1) / 2}`; partNumber = 'RES-10K'; packageName = 'RESC1005X40N'; pinCount = 2; }
    const side = i % 5 === 0 ? 'BOTTOM' : 'TOP';
    bomRows.push(bomRow(refDes, partNumber, packageName, pinCount, side));
    placements.push({
      refDes, part: partNumber, packageRef: packageName, layerRef: side,
      side: side as 'TOP' | 'BOTTOM', mountType: 'SMT',
      heightMm: refDes === 'U777' ? 12.5 : null,
      x: 4 + rand() * 92, y: 4 + rand() * 72, rotationDeg: (i % 4) * 90,
    });
    for (let p = 1; p <= pinCount; p += 1) {
      const netName = p === 1 ? 'GND' : p === 2 ? '3V3' : refDes === 'U777' && p === 3 ? 'SECRET_NET_ALPHA' : `SIG_${(i * 7 + p) % 180}`;
      addPin(refDes, p, netName);
    }
  }
  const nets: NetSummary[] = [...netPinCounts.entries()].map(([name, pinCount]) => ({ id: `net/${name}`, name, pinCount }));
  const copper = ['TOP', 'INNER1', 'INNER2', 'BOTTOM'];
  const traces: IpcBoardGeometry['traces'] = [];
  for (let i = 0; i < 4000; i += 1) {
    const x1 = rand() * 100;
    const y1 = rand() * 80;
    traces.push({
      layerName: copper[i % 4], net: `SIG_${i % 180}`, x1, y1,
      x2: x1 + rand() * 8 - 4, y2: y1 + rand() * 8 - 4,
      widthMm: 0.15, lengthMm: 5, isArc: false,
    });
  }
  const pads: IpcBoardGeometry['pads'] = placements.flatMap((c) => [0, 1].map((k) => ({
    layerName: c.side === 'TOP' ? 'TOP' : 'BOTTOM', net: 'GND',
    x: c.x + k, y: c.y, widthMm: 0.6, heightMm: 0.8, diameterMm: 0, componentRef: c.refDes, pin: String(k + 1),
  })));
  const holes: IpcBoardGeometry['holes'] = [
    ...Array.from({ length: 280 }, (_, i) => ({
      name: `VIA${i}`, net: 'GND', x: rand() * 100, y: rand() * 80,
      diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA', fromLayer: 'TOP', toLayer: 'BOTTOM',
    })),
    ...[[5, 5], [95, 5], [5, 75], [95, 75]].map(([x, y], i) => ({
      name: `MH${i}`, net: '', x, y, diameterMm: 3.2, padDiameterMm: null, platingStatus: 'NONPLATED',
    })),
  ];
  const ipcGeometry: IpcBoardGeometry = {
    unit: 'MILLIMETER', conductorLayers: copper,
    layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM', INNER1: 'INTERNAL', INNER2: 'INTERNAL' },
    profileOutline: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
    boardBoundsMm: { minX: 0, minY: 0, maxX: 100, maxY: 80 },
    traces, pads, holes, components: placements,
    packages: [{ name: 'QFP64', heightMm: 1.4, outlineBoundsMm: { minX: -7, minY: -7, maxX: 7, maxY: 7 }, assemblyBoundsMm: null, pins: [] }],
    netPins: {},
  };
  const layer = (layerName: string, sequence: number, thicknessMm: number, materialType: string, material: string | null = null) => ({
    layerName, thicknessMm, tolPlusMm: null, tolMinusMm: null, sequence, materialType,
    specRefs: [], material, copperWeightOz: materialType === 'CONDUCTOR' ? 1 : null,
    dielectricEr: materialType === 'DIELECTRIC' ? 4.2 : null, color: null,
  });
  const ipcStackup: IpcStackupData = {
    unit: 'MILLIMETER', overallThicknessMm: 1.6, whereMeasured: 'BOARD',
    layersByName: {}, specsByName: {},
    orderedLayers: [
      layer('TOP_MASK', 1, 0.02, 'SOLDERMASK'), layer('TOP', 2, 0.035, 'CONDUCTOR', 'Copper'),
      layer('DIEL1', 3, 0.7, 'DIELECTRIC', 'FR-4'), layer('INNER1', 4, 0.035, 'CONDUCTOR', 'Copper'),
      layer('DIEL2', 5, 0.02, 'DIELECTRIC', 'FR-4'), layer('INNER2', 6, 0.035, 'CONDUCTOR', 'Copper'),
      layer('DIEL3', 7, 0.7, 'DIELECTRIC', 'FR-4'), layer('BOTTOM', 8, 0.035, 'CONDUCTOR', 'Copper'),
      layer('BOT_SILK', 9, 0.01, 'SILKSCREEN'),
    ],
  };
  const packageSpecById = new Map<string, PackageSpec>([
    ['RESC1005X40N', spec('RESC1005X40N', 1.0, 0.5, 0.35, 2)],
    ['CAPC1005X60N', spec('CAPC1005X60N', 1.0, 0.5, 0.6, 2)],
    ['QFP64', spec('QFP64', 14, 14, 1.4, 64)],
    ['CQFP64', spec('CQFP64', 20, 20, 3.2, 64)],
    ['TPAD', spec('TPAD', 1.2, 1.2, 0.1, 1)],
  ]);
  return {
    boardName: 'SECRETBOARD-X1', boardSha256: 'abc123def456', exportedBy: 'Synthetic CAD',
    functionMode: 'FULL', boardThicknessMm: 1.6, bomRows, nets, pins,
    layers: [
      { id: 'l1', name: 'TOP', kind: 'layer', role: 'COPPER', side: 'TOP', visible: true },
      { id: 'l2', name: 'TOP_PASTE', kind: 'layer', role: 'PASTE', side: 'TOP', visible: true },
      { id: 'd1', name: 'DRILL_1', kind: 'drill', visible: true },
    ],
    geometryIndex: null, ipcGeometry, ipcStackup, stackupSanitization: null,
    packageSpecById, modelDiagnostics: null, connectivity: null,
    conformance: null, drcReport: null, reviewSummary: null, rawXmlText: null,
  };
}

const options = (over: Partial<PresentationOptions> = {}): PresentationOptions => ({
  title: 'SECRETBOARD-X1 review', subtitle: 'Synthetic', author: 'Tester',
  classification: 'PROPRIETARY', revision: 'A', audience: 'full-engineering',
  theme: 'dark-engineering',
  redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
  includedSections: null, dateIso: '2026-12-24', ...over,
});

describe('presentation data', () => {
  it('builds 801-component board quickly with correct extremes and counts', () => {
    const started = performance.now();
    const data = buildPresentationData(syntheticInput());
    const elapsed = performance.now() - started;
    expect(elapsed).toBeLessThan(2000);
    expect(data.counts.components).toBe(801);
    expect(data.lengthMm.value).toBe(100);
    expect(data.widthMm.value).toBe(80);
    expect(data.thicknessMm.value).toBe(1.6);
    expect(data.thicknessMm.provenance).toBe('parsed');
    expect(data.copperLayerCount).toBe(4);
    expect(data.extremes.tallest?.refDes).toBe('U777');
    expect(data.extremes.tallest?.heightMm).toBe(12.5);
    expect(data.extremes.largest?.refDes).toBe('U777');
    expect(data.extremes.mostPins?.pinCount).toBe(64);
    expect(data.extremes.smallest?.kind).not.toBe('testpoint');
    expect(data.extremes.topClearanceMm).toBe(12.5);
    expect(data.mountingHoles).toHaveLength(4);
    expect(data.drills.smallestMm).toBe(0.3);
    expect(data.drills.maxAspectRatio).toBeCloseTo(1.6 / 0.3, 5);
    expect(data.counts.vias).toBe(280);
    expect(data.counts.testPoints).toBeGreaterThan(0);
    const top = data.layers.find((l) => l.name === 'TOP');
    expect(top?.isCopper).toBe(true);
    expect(top?.featureCount).toBeGreaterThan(0);
    expect(top?.copperCoveragePct).not.toBeNull();
    expect(top?.copperCoveragePct as number).toBeLessThanOrEqual(100);
    expect(data.layers.some((l) => l.function === 'PASTE')).toBe(true);
    expect(data.layers.some((l) => l.function === 'DRILL')).toBe(true);
    expect(data.bomTop[0].qty).toBeGreaterThan(100);
    expect(data.connectivity?.powerRails.some((n) => n.name === 'GND')).toBe(true);
    expect(data.conformance?.completeness.find((c) => c.area === 'Stackup')?.present).toBe(true);
    expect(data.layerArtwork.TOP).toContain('<svg');
    expect(data.stackupSvg).toContain('INNER1');
    expect(data.provenance.length).toBeGreaterThan(4);
  });

  it('accepts a real connectivity graph', () => {
    const input = syntheticInput();
    input.connectivity = buildConnectivity({
      nets: input.nets ?? [], pins: input.pins ?? [], bomRows: input.bomRows ?? [],
      ipcGeometry: input.ipcGeometry ?? null,
    });
    const data = buildPresentationData(input);
    expect(data.connectivity?.classCounts.length).toBeGreaterThan(0);
    expect(data.connectivity?.topFanout[0].name).toBe('GND');
    expect(data.connectivity?.testPointCoveragePct).not.toBeNull();
  });

  it('reports missing data as not in file, never invented', () => {
    const data = buildPresentationData({ boardName: 'Empty' });
    expect(data.lengthMm.value).toBeNull();
    expect(data.lengthMm.display).toBe('not in file');
    expect(data.thicknessMm.provenance).toBe('not-in-file');
    expect(data.extremes.tallest).toBeNull();
    expect(data.connectivity).toBeNull();
    const deck = buildDeck(data, options({ title: 'Empty' }));
    expect(deck.slides.length).toBeGreaterThan(5);
    expect(JSON.stringify(deck.slides)).toContain('not in file');
    expect(deck.slides.every((s) => s.notes.length > 0)).toBe(true);
  });
});

describe('presentation deck', () => {
  it('redacts board, nets, parts, and refdes everywhere with stable aliases', () => {
    const data = buildPresentationData(syntheticInput());
    const redacted = options({ redaction: { boardName: true, netNames: true, partNumbers: true, refDes: true } });
    const deck = buildDeck(data, redacted);
    const again = buildDeck(data, redacted);
    const blob = JSON.stringify({ title: deck.title, boardLabel: deck.boardLabel, slides: deck.slides });
    for (const secret of ['SECRETBOARD-X1', 'SECRET_NET_ALPHA', 'SECRETPART-999', 'U777']) {
      expect(blob).not.toContain(secret);
    }
    expect(blob).toContain('NET-001');
    expect(blob).toContain('PART-');
    expect(blob).toContain('REF-');
    expect(deck.boardLabel).toBe('REDACTED BOARD');
    // Stability: identical inputs produce identical alias assignment.
    expect(JSON.stringify(again.slides)).toBe(JSON.stringify(deck.slides));
    expect(deck.slides[0].kicker).toContain('PROPRIETARY');
  });

  it('paginates long tables at 14 rows with (cont.) titles', () => {
    const data = buildPresentationData(syntheticInput());
    const deck = buildDeck(data, options());
    for (const slide of deck.slides) {
      for (const el of slide.elements) {
        if (el.kind === 'table') expect(el.rows.length).toBeLessThanOrEqual(14);
      }
    }
    const netSlides = deck.slides.filter((s) => s.title.startsWith('Appendix — full net list'));
    expect(netSlides.length).toBeGreaterThan(3);
    expect(netSlides[1].title).toContain('(cont.');
    const totalNetRows = netSlides.reduce((acc, s) => acc + s.elements.reduce(
      (a, el) => a + (el.kind === 'table' ? el.rows.length : 0), 0), 0);
    expect(totalNetRows).toBe(data.nets.length);
  });

  it('filters sections by preset and by explicit inclusion', () => {
    const data = buildPresentationData(syntheticInput());
    const exec = buildDeck(data, options({ audience: 'executive' }));
    const execSections = new Set(exec.slides.map((s) => s.section));
    expect(execSections.has('layer-gallery')).toBe(false);
    expect(execSections.has('appendix')).toBe(false);
    expect([...execSections].every((s) => AUDIENCE_PRESETS.executive.sections.includes(s))).toBe(true);
    const custom = buildDeck(data, options({ includedSections: ['title', 'risks'] }));
    expect(new Set(custom.slides.map((s) => s.section))).toEqual(new Set(['title', 'risks']));
    expect(AUDIENCE_PRESETS['supplier-fab'].sections).toContain('stackup');
    expect(AUDIENCE_PRESETS.assembly.sections).toContain('bom');
  });

  it('uses hero/view images when present and placeholders otherwise', () => {
    const data = buildPresentationData(syntheticInput());
    const withImages = buildDeck(data, options(), { hero: 'data:image/png;base64,AAA', 'iso-top': 'data:image/png;base64,BBB' });
    expect(JSON.stringify(withImages.slides[0].elements)).toContain('"imageKey":"hero"');
    const views = withImages.slides.filter((s) => s.section === 'views-3d');
    expect(views).toHaveLength(4);
    expect(JSON.stringify(views[1].elements)).toContain('capture unavailable');
    const noImages = buildDeck(data, options());
    expect(JSON.stringify(noImages.slides[0].elements)).toContain('"kind":"svg"');
  });

  it('groups copper layers beyond the first eight two-up', () => {
    const input = syntheticInput();
    const geom = input.ipcGeometry as IpcBoardGeometry;
    geom.conductorLayers = Array.from({ length: 12 }, (_, i) => `CU${i + 1}`);
    const data = buildPresentationData(input);
    const deck = buildDeck(data, options({ includedSections: ['layer-gallery'] }));
    expect(data.copperLayerCount).toBeGreaterThan(8);
    expect(deck.slides).toHaveLength(8 + Math.ceil((data.copperLayerCount - 8) / 2));
    expect(deck.slides[deck.slides.length - 1].elements[0].kind).toBe('columns');
  });

  it('splits a 30-layer stackup into overview, halves, and copper-only', () => {
    const data = buildPresentationData(syntheticInput());
    const base = data.layers.find((l) => l.isCopper) ?? data.layers[0];
    data.layers = Array.from({ length: 30 }, (_, i) => ({
      ...base,
      name: `L${i + 1}`,
      function: i % 2 === 0 ? 'SIGNAL' : 'DIELECTRIC',
      isCopper: i % 2 === 0,
      sequence: i + 1,
    }));
    const deck = buildDeck(data, options({ includedSections: ['stackup'] }));
    const titles = deck.slides.map((s) => s.title);
    expect(titles.some((t) => t.includes('full overview'))).toBe(true);
    expect(titles.some((t) => t.includes('Top half'))).toBe(true);
    expect(titles.some((t) => t.includes('Bottom half'))).toBe(true);
    expect(titles.some((t) => t.includes('copper (active) layers only'))).toBe(true);
  });
});

describe('presentation visuals', () => {
  it('escapes XML in generated SVGs', () => {
    const data = buildPresentationData(syntheticInput());
    const evil = { ...data.layers[0], name: '<script>alert("x")</script> & Co' };
    const svg = stackupSvg([evil]);
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).not.toContain('<script>');
    const artwork = layerArtworkSvg('<b>TOP</b>', syntheticInput().ipcGeometry, data.bounds);
    expect(artwork).not.toContain('<b>TOP</b>');
    const outline = outlineSvg(data, null, { tallestLabel: '<img src=x> & "y"' });
    expect(outline).toContain('&lt;img');
    expect(outline).not.toContain('<img');
  });

  it('stackup svg is to-scale labelled and contains every layer name', () => {
    const data = buildPresentationData(syntheticInput());
    const svg = stackupSvg(data.layers);
    for (const layer of data.layers) expect(svg).toContain(layer.name);
    expect(svg).toContain('to scale');
    expect(svg).toContain('viewBox');
  });
});

describe('Altium layer classification (visual QA regression)', () => {
  it('name signals win over generic SIGNAL exporter hints', () => {
    const hint = { materialType: 'SIGNAL' };
    expect(inferLayerFunction('Top Paste', hint)).toBe('PASTE');
    expect(inferLayerFunction('Dielectric 1', hint)).toBe('DIELECTRIC');
    expect(inferLayerFunction('Top Assembly', hint)).toBe('DOCUMENTATION');
    expect(inferLayerFunction('Bottom Courtyard', hint)).toBe('COURTYARD');
    expect(inferLayerFunction('Top 3D Body', hint)).toBe('DOCUMENTATION');
    expect(inferLayerFunction('Top Overlay', hint)).toBe('SILKSCREEN');
    expect(inferLayerFunction('Top Layer', hint)).toBe('SIGNAL');
    expect(inferLayerFunction('Bottom Layer', hint)).toBe('SIGNAL');
  });
});
