/**
 * Presentation data builder: merges every engine the studio already has
 * (BOM/pins, IPC geometry, stackup + sanitizer, package specs, model
 * diagnostics/verifier, connectivity, conformance, DRC) into the single
 * PresentationData contract the deck builder consumes. Pure TS, no DOM.
 * Every headline value carries provenance + confidence; absent data is
 * reported as 'not in file', never invented.
 */
import type { ConformanceReport } from '../../core/conformance';
import { gltfToBoardMm, type GeometryIndex } from '../../core/geometryIndex';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import type { StackupSanitizationSummary } from '../../core/ipcStackupSanitizer';
import type { BomRow, NetSummary, PinSummary } from '../../core/pluginTypes';
import {
  classifyNetName,
  inferComponentKind,
  type ConnectivityGraph,
} from '../connectivity/connectivity';
import type { DrcReport } from '../drc/drcEngine';
import type { ModelDiagnosticSummary, PackageDiagnosticGroup } from '../models/modelDiagnostics';
import type { PackageSpec } from '../models/packageSpec';
import {
  fmtMm,
  fmtMmShort,
  type ComponentInfo,
  type LayerInfo,
  type NetInfo,
  type PresentationData,
  type Provenance,
  type TracedValue,
} from './types';
import { densitySvg, graphSvg, layerArtworkSvg, outlineSvg, stackupSvg } from './visuals';
import { isPopulatedValue } from '../bom/bomUtils';

/** LayerState-compatible subset (see @boardui/viewer LayerState). */
export interface PresentationLayerInput {
  id: string;
  name?: string;
  visible?: boolean;
  kind?: string;
  role?: string;
  side?: string;
}

export interface PresentationInput {
  boardName: string;
  boardSha256?: string;
  exportedBy?: string | null;
  functionMode?: string | null;
  boardThicknessMm?: number | null;
  bomRows?: readonly BomRow[];
  nets?: readonly NetSummary[];
  pins?: readonly PinSummary[];
  layers?: readonly PresentationLayerInput[];
  geometryIndex?: GeometryIndex | null;
  ipcGeometry?: IpcBoardGeometry | null;
  ipcStackup?: IpcStackupData | null;
  stackupSanitization?: StackupSanitizationSummary | null;
  /** Keyed by component id, refDes, or package name (all are tried). */
  packageSpecById?: ReadonlyMap<string, PackageSpec>;
  modelDiagnostics?: { summary: ModelDiagnosticSummary; groups: readonly PackageDiagnosticGroup[] } | null;
  connectivity?: ConnectivityGraph | null;
  conformance?: ConformanceReport | null;
  drcReport?: DrcReport | null;
  verificationSummary?: PresentationData['verification'];
  reviewSummary?: PresentationData['review'];
  reworkSummary?: PresentationData['rework'];
  rawXmlText?: string | null;
}

/* ------------------------------------------------------------------ helpers */

const finite = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
const normKey = (s: string): string => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
const trunc = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const natural = (a: string, b: string): number => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

function traced(value: number | null, provenance: Provenance, confidence: number, source: string, digits = 2): TracedValue {
  if (!finite(value)) return { value: null, display: 'not in file', provenance: 'not-in-file', confidence: 0, source };
  return { value, display: fmtMm(value, digits), provenance, confidence, source };
}

export function inferLayerFunction(name: string, hints: { role?: string; kind?: string; materialType?: string } = {}): string {
  const n0 = name.toUpperCase();
  // Strong name signals win over generic exporter hints (Altium tags nearly
  // every layer SIGNAL, including assembly/courtyard/documentation layers).
  if (/PASTE|STENCIL/.test(n0)) return 'PASTE';
  if (/DIEL|CORE|PREPREG|LAMINATE/.test(n0)) return 'DIELECTRIC';
  if (/COURTYARD/.test(n0)) return 'COURTYARD';
  if (/ASSEMBLY|COMPONENT CENTER|3D BODY|KEEP-?OUT|MECHANICAL|DRAWING|GUIDE|DOCUMENTATION|FAB NOTES/.test(n0)) return 'DOCUMENTATION';
  if (/OVERLAY|SILK|LEGEND/.test(n0)) return 'SILKSCREEN';
  if (/DRILL|HOLE/.test(n0)) return 'DRILL';
  const hint = `${hints.materialType ?? ''} ${hints.role ?? ''}`.toUpperCase();
  if (hints.kind === 'drill' || /DRILL/.test(hint)) return 'DRILL';
  if (/SOLDERMASK|MASK/.test(hint)) return 'SOLDERMASK';
  if (/PASTE/.test(hint)) return 'PASTE';
  if (/SILK|LEGEND/.test(hint)) return 'SILKSCREEN';
  if (/DIELECTRIC|CORE|PREPREG/.test(hint)) return 'DIELECTRIC';
  if (/PLANE/.test(hint)) return 'PLANE';
  if (/SIGNAL|COPPER|CONDUCTOR/.test(hint)) return 'SIGNAL';
  const n = name.toUpperCase();
  if (/DRILL|HOLE/.test(n)) return 'DRILL';
  if (/MASK|SMD|SMT.*MASK/.test(n) || /(^|[^A-Z])SM([^A-Z]|$)/.test(n)) return 'SOLDERMASK';
  if (/PASTE|STENCIL/.test(n) || /(^|[^A-Z])SP([^A-Z]|$)/.test(n)) return 'PASTE';
  if (/SILK|LEGEND|OVERLAY/.test(n) || /(^|[^A-Z])SS([^A-Z]|$)/.test(n)) return 'SILKSCREEN';
  if (/DIEL|CORE|PREPREG|FR-?4|LAMINATE/.test(n)) return 'DIELECTRIC';
  if (/PLANE|PWR|POWER|GND|GROUND/.test(n) && !/SIGNAL/.test(n)) return 'PLANE';
  if (/SIGNAL|COPPER|COND|TOP|BOT|INNER|MID|^L\d+$|LAYER\s*\d+|SIG/.test(n)) return 'SIGNAL';
  if (/COURTYARD/.test(n)) return 'COURTYARD';
  if (/ASSEMBLY|FAB|DRAWING|DOC/.test(n)) return 'DOCUMENTATION';
  return 'UNKNOWN';
}

function inferSide(name: string, hint?: string): string {
  const h = (hint ?? '').toUpperCase();
  if (h.includes('TOP')) return 'TOP';
  if (h.includes('BOT')) return 'BOTTOM';
  if (h.includes('INTERNAL') || h.includes('INNER')) return 'INTERNAL';
  const n = name.toUpperCase();
  if (/TOP|_T$|COMP/.test(n)) return 'TOP';
  if (/BOT|_B$|SOLDER/.test(n)) return 'BOTTOM';
  if (/INNER|MID|^L\d+$/.test(n)) return 'INTERNAL';
  return 'UNKNOWN';
}

const isPlatedHole = (plating: string): boolean => /PLATED|VIA/.test(plating.toUpperCase()) && !/NON/.test(plating.toUpperCase());
const isViaHole = (plating: string): boolean => plating.toUpperCase().includes('VIA');

/* -------------------------------------------------------------------- build */

export function buildPresentationData(input: PresentationInput): PresentationData {
  const bomRows = input.bomRows ?? [];
  const netSummaries = input.nets ?? [];
  const pins = input.pins ?? [];
  const geom = input.ipcGeometry ?? null;
  const stackup = input.ipcStackup ?? null;
  const sanitizer = input.stackupSanitization ?? input.conformance?.stackup ?? null;
  const provenance: PresentationData['provenance'] = [];
  const note = (item: string, prov: Provenance, confidence: number, source: string): void => {
    provenance.push({ item, provenance: prov, confidence, source });
  };

  /* ---- bounds / dimensions ---- */
  const outline = geom?.profileOutline ?? [];
  let bounds: PresentationData['bounds'] = geom?.boardBoundsMm ?? null;
  let boundsSource = 'IPC-2581 board bounds';
  if (!bounds && outline.length >= 2) {
    bounds = {
      minX: Math.min(...outline.map((p) => p.x)), maxX: Math.max(...outline.map((p) => p.x)),
      minY: Math.min(...outline.map((p) => p.y)), maxY: Math.max(...outline.map((p) => p.y)),
    };
    boundsSource = 'IPC-2581 profile outline';
  }
  if (!bounds && input.geometryIndex) {
    const box = input.geometryIndex.getBoardBounds();
    if (box && box.min.every(Number.isFinite) && box.max.every(Number.isFinite)) {
      const lo = gltfToBoardMm(box.min);
      const hi = gltfToBoardMm(box.max);
      bounds = {
        minX: Math.min(lo[0], hi[0]), maxX: Math.max(lo[0], hi[0]),
        minY: Math.min(lo[1], hi[1]), maxY: Math.max(lo[1], hi[1]),
      };
      boundsSource = 'converted geometry bounds (glTF, Y-up metres → board mm)';
    }
  }
  const lengthMm = bounds
    ? traced(bounds.maxX - bounds.minX, 'parsed', 0.95, `${boundsSource} (X extent)`)
    : traced(null, 'not-in-file', 0, 'no outline, board bounds, or geometry index');
  const widthMm = bounds
    ? traced(bounds.maxY - bounds.minY, 'parsed', 0.95, `${boundsSource} (Y extent)`)
    : traced(null, 'not-in-file', 0, 'no outline, board bounds, or geometry index');
  let areaMm2: TracedValue;
  if (outline.length >= 3) {
    let twice = 0;
    for (let i = 0; i < outline.length; i += 1) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      twice += a.x * b.y - b.x * a.y;
    }
    const area = Math.abs(twice) / 2;
    areaMm2 = { value: area, display: `${area.toFixed(1)} mm²`, provenance: 'inferred', confidence: 0.9, source: 'shoelace area of profile outline' };
  } else if (finite(lengthMm.value) && finite(widthMm.value)) {
    const area = lengthMm.value * widthMm.value;
    areaMm2 = { value: area, display: `${area.toFixed(1)} mm² (bounding box)`, provenance: 'inferred', confidence: 0.7, source: 'bounding-box area; outline not in file' };
  } else {
    areaMm2 = { value: null, display: 'not in file', provenance: 'not-in-file', confidence: 0, source: 'no board bounds' };
  }
  note('Board length (X)', lengthMm.provenance, lengthMm.confidence, lengthMm.source);
  note('Board width (Y)', widthMm.provenance, widthMm.confidence, widthMm.source);
  note('Board area', areaMm2.provenance, areaMm2.confidence, areaMm2.source);

  /* ---- thickness ---- */
  const stackupSum = stackup && stackup.orderedLayers.length > 0
    ? stackup.orderedLayers.reduce((acc, l) => acc + (finite(l.thicknessMm) ? l.thicknessMm : 0), 0)
    : null;
  const stackupRawTotalMm = sanitizer?.rawTotalThicknessMm ?? (stackupSum !== null && stackupSum > 0 ? stackupSum : null);
  const stackupRepairedTotalMm = sanitizer?.repairedTotalThicknessMm ?? null;
  const stackupRepaired = sanitizer?.repaired ?? false;
  const stackupIssues = (sanitizer?.issues ?? []).map((i) => i.message);
  let thicknessMm: TracedValue;
  if (finite(stackup?.overallThicknessMm)) {
    thicknessMm = traced(stackup.overallThicknessMm, stackupRepaired ? 'repaired' : 'parsed', 0.95,
      `stackup overallThickness${stackup?.whereMeasured ? ` (measured: ${stackup.whereMeasured})` : ''}`, 3);
  } else if (finite(input.boardThicknessMm)) {
    thicknessMm = traced(input.boardThicknessMm, 'parsed', 0.9, 'converter board thickness', 3);
  } else if (finite(stackupRepairedTotalMm)) {
    thicknessMm = traced(stackupRepairedTotalMm, stackupRepaired ? 'repaired' : 'inferred', 0.8,
      'stackup sanitizer repaired total', 3);
  } else if (finite(stackupRawTotalMm)) {
    thicknessMm = traced(stackupRawTotalMm, 'inferred', 0.65, 'sum of stackup layer thicknesses', 3);
  } else {
    thicknessMm = traced(null, 'not-in-file', 0, 'no stackup overall, converter thickness, or layer thicknesses');
  }
  note('Board thickness', thicknessMm.provenance, thicknessMm.confidence, thicknessMm.source);
  if (stackupRepaired) {
    note('Stackup repair', 'repaired', 0.8,
      `sanitizer applied ${stackupIssues.length} fix(es); raw total ${fmtMmShort(stackupRawTotalMm, 3)}, repaired total ${fmtMmShort(stackupRepairedTotalMm, 3)}`);
  }

  /* ---- per-layer feature aggregation ---- */
  interface LayerAgg { features: number; nets: Set<string>; copperAreaMm2: number }
  const aggByKey = new Map<string, LayerAgg>();
  const aggFor = (layerName: string): LayerAgg => {
    const key = normKey(layerName);
    let agg = aggByKey.get(key);
    if (!agg) { agg = { features: 0, nets: new Set(), copperAreaMm2: 0 }; aggByKey.set(key, agg); }
    return agg;
  };
  for (const t of geom?.traces ?? []) {
    const agg = aggFor(t.layerName);
    agg.features += 1;
    if (t.net) agg.nets.add(t.net);
    agg.copperAreaMm2 += t.lengthMm * t.widthMm;
  }
  for (const pad of geom?.pads ?? []) {
    const agg = aggFor(pad.layerName);
    agg.features += 1;
    if (pad.net) agg.nets.add(pad.net);
    agg.copperAreaMm2 += pad.widthMm > 0 && pad.heightMm > 0
      ? pad.widthMm * pad.heightMm
      : Math.PI * (pad.diameterMm / 2) ** 2;
  }

  /* ---- layers: merge stackup + geometry + viewer ---- */
  const diagByKey = new Map((sanitizer?.diagnosticLayers ?? []).map((d) => [normKey(d.layerName), d]));
  const layers: LayerInfo[] = [];
  const layerIndexByKey = new Map<string, number>();
  const upsertLayer = (partial: Partial<LayerInfo> & { name: string }): LayerInfo => {
    const key = normKey(partial.name);
    const existingIdx = layerIndexByKey.get(key);
    if (existingIdx !== undefined) {
      const existing = layers[existingIdx];
      for (const [k, v] of Object.entries(partial)) {
        if (k === 'name') continue;
        const cur = (existing as unknown as Record<string, unknown>)[k];
        if ((cur === null || cur === undefined || cur === 'UNKNOWN' || cur === 0 || cur === false) && v !== undefined) {
          (existing as unknown as Record<string, unknown>)[k] = v;
        }
      }
      return existing;
    }
    const layer: LayerInfo = {
      name: partial.name, function: partial.function ?? 'UNKNOWN', side: partial.side ?? 'UNKNOWN',
      sequence: partial.sequence ?? null, thicknessMm: partial.thicknessMm ?? null,
      material: partial.material ?? null, copperWeightOz: partial.copperWeightOz ?? null,
      dielectricEr: partial.dielectricEr ?? null, isCopper: partial.isCopper ?? false,
      featureCount: 0, netCount: 0, copperCoveragePct: null,
      provenance: partial.provenance ?? 'parsed',
    };
    layerIndexByKey.set(key, layers.length);
    layers.push(layer);
    return layer;
  };

  for (const entry of stackup?.orderedLayers ?? []) {
    const diag = diagByKey.get(normKey(entry.layerName));
    const fn = inferLayerFunction(entry.layerName, { materialType: diag?.finalFunction ?? entry.materialType ?? undefined });
    upsertLayer({
      name: entry.layerName, function: fn,
      side: inferSide(entry.layerName, diag?.side ?? geom?.layerSides[entry.layerName]),
      sequence: entry.sequence,
      thicknessMm: stackupRepaired && finite(diag?.repairedThicknessMm) ? diag.repairedThicknessMm : entry.thicknessMm,
      material: entry.material, copperWeightOz: entry.copperWeightOz, dielectricEr: entry.dielectricEr,
      isCopper: fn === 'SIGNAL' || fn === 'PLANE',
      provenance: stackupRepaired && diag ? 'repaired' : 'parsed',
    });
  }
  for (const name of geom?.conductorLayers ?? []) {
    const fn = inferLayerFunction(name);
    upsertLayer({
      name, function: fn === 'UNKNOWN' ? 'SIGNAL' : fn, side: inferSide(name, geom?.layerSides[name]),
      isCopper: fn === 'UNKNOWN' || fn === 'SIGNAL' || fn === 'PLANE', provenance: 'parsed',
    });
  }
  for (const viewerLayer of input.layers ?? []) {
    const name = viewerLayer.name ?? viewerLayer.id;
    const fn = inferLayerFunction(name, { role: viewerLayer.role, kind: viewerLayer.kind });
    upsertLayer({
      name, function: fn, side: inferSide(name, viewerLayer.side),
      isCopper: (viewerLayer.role === 'COPPER' && fn !== 'DOCUMENTATION' && fn !== 'COURTYARD' && fn !== 'DIELECTRIC') || fn === 'SIGNAL' || fn === 'PLANE',
      provenance: 'parsed',
    });
  }
  // Any layer that only appears in artwork features.
  const artworkLayerNames = new Map<string, string>();
  for (const t of geom?.traces ?? []) artworkLayerNames.set(normKey(t.layerName), t.layerName);
  for (const pad of geom?.pads ?? []) artworkLayerNames.set(normKey(pad.layerName), pad.layerName);
  for (const name of artworkLayerNames.values()) {
    if (!layerIndexByKey.has(normKey(name))) {
      const fn = inferLayerFunction(name);
      upsertLayer({ name, function: fn, side: inferSide(name), isCopper: fn === 'SIGNAL' || fn === 'PLANE', provenance: 'inferred' });
    }
  }
  for (const layer of layers) {
    const agg = aggByKey.get(normKey(layer.name));
    layer.featureCount = agg?.features ?? 0;
    layer.netCount = agg?.nets.size ?? 0;
    if (layer.isCopper && agg && finite(areaMm2.value) && areaMm2.value > 0) {
      layer.copperCoveragePct = Math.min(100, (agg.copperAreaMm2 / areaMm2.value) * 100);
    }
    if (layer.function === 'UNKNOWN' && layer.featureCount > 0) {
      layer.function = 'SIGNAL';
      layer.isCopper = true;
      layer.provenance = 'inferred';
    }
  }
  layers.sort((a, b) => {
    const sa = a.sequence ?? Number.MAX_SAFE_INTEGER;
    const sb = b.sequence ?? Number.MAX_SAFE_INTEGER;
    return sa !== sb ? sa - sb : natural(a.name, b.name);
  });
  const copperLayers = layers.filter((l) => l.isCopper);
  note('Layer stackup', stackup ? 'parsed' : layers.length > 0 ? 'inferred' : 'not-in-file',
    stackup ? 0.95 : 0.6,
    stackup ? `${stackup.orderedLayers.length} stackup entries merged with geometry/viewer layers` : 'derived from geometry/viewer layer names');
  note('Copper coverage', 'inferred', 0.55, 'trace length×width + pad area ÷ board area, capped at 100% (pours/planes undercounted)');

  /* ---- components: merge BOM + placements + package specs ---- */
  const placementByRef = new Map((geom?.components ?? []).map((c) => [c.refDes, c]));
  const packageByName = new Map((geom?.packages ?? []).map((p) => [p.name, p]));
  const pinCountByRef = new Map<string, number>();
  for (const pin of pins) pinCountByRef.set(pin.refDes, (pinCountByRef.get(pin.refDes) ?? 0) + 1);
  const specFor = (id: string, refDes: string, packageName: string): PackageSpec | undefined =>
    input.packageSpecById?.get(id) ?? input.packageSpecById?.get(refDes) ?? input.packageSpecById?.get(packageName);
  const populateByRef = new Map(bomRows.map((r) => [r.refDes, r.populate]));

  const components: ComponentInfo[] = [];
  const seenRefs = new Set<string>();
  const pushComponent = (c: ComponentInfo): void => {
    if (seenRefs.has(c.refDes)) return;
    seenRefs.add(c.refDes);
    components.push(c);
  };
  for (const row of bomRows) {
    const placement = placementByRef.get(row.refDes);
    const spec = specFor(row.id, row.refDes, row.packageName);
    const pkg = packageByName.get(row.packageName);
    const pkgBounds = pkg?.outlineBoundsMm ?? pkg?.assemblyBoundsMm ?? null;
    pushComponent({
      refDes: row.refDes, partNumber: row.partNumber, packageName: row.packageName,
      side: (placement?.side ?? row.side ?? 'UNKNOWN').toUpperCase(),
      mount: placement?.mountType ?? row.mount ?? 'UNKNOWN',
      pinCount: row.pinCount || pinCountByRef.get(row.refDes) || pkg?.pins.length || spec?.pinCount || 0,
      x: placement?.x ?? null, y: placement?.y ?? null, rotationDeg: placement?.rotationDeg ?? null,
      bodyXmm: spec?.bodyXmm ?? (pkgBounds ? pkgBounds.maxX - pkgBounds.minX : null),
      bodyYmm: spec?.bodyYmm ?? (pkgBounds ? pkgBounds.maxY - pkgBounds.minY : null),
      heightMm: placement?.heightMm ?? spec?.bodyZmm ?? pkg?.heightMm ?? null,
      family: spec?.family ?? 'unknown', material: spec?.material ?? 'unknown',
      kind: inferComponentKind(row.refDes, row.partNumber, row.packageName),
      confidence: spec?.confidence ?? (placement ? 0.6 : 0.4),
    });
  }
  for (const placement of geom?.components ?? []) {
    if (seenRefs.has(placement.refDes)) continue;
    const spec = specFor(placement.refDes, placement.refDes, placement.packageRef);
    const pkg = packageByName.get(placement.packageRef);
    const pkgBounds = pkg?.outlineBoundsMm ?? pkg?.assemblyBoundsMm ?? null;
    pushComponent({
      refDes: placement.refDes, partNumber: placement.part, packageName: placement.packageRef,
      side: placement.side, mount: placement.mountType,
      pinCount: pinCountByRef.get(placement.refDes) || pkg?.pins.length || spec?.pinCount || 0,
      x: placement.x, y: placement.y, rotationDeg: placement.rotationDeg,
      bodyXmm: spec?.bodyXmm ?? (pkgBounds ? pkgBounds.maxX - pkgBounds.minX : null),
      bodyYmm: spec?.bodyYmm ?? (pkgBounds ? pkgBounds.maxY - pkgBounds.minY : null),
      heightMm: placement.heightMm ?? spec?.bodyZmm ?? pkg?.heightMm ?? null,
      family: spec?.family ?? 'unknown', material: spec?.material ?? 'unknown',
      kind: inferComponentKind(placement.refDes, placement.part, placement.packageRef),
      confidence: spec?.confidence ?? 0.6,
    });
  }
  components.sort((a, b) => natural(a.refDes, b.refDes));
  const isPopulated = (c: ComponentInfo): boolean =>
    isPopulatedValue(populateByRef.get(c.refDes));
  const populated = components.filter(isPopulated);
  const bodyArea = (c: ComponentInfo): number | null =>
    finite(c.bodyXmm) && finite(c.bodyYmm) ? c.bodyXmm * c.bodyYmm : null;
  const pickExtreme = (
    pool: ComponentInfo[], score: (c: ComponentInfo) => number | null, dir: 1 | -1,
  ): ComponentInfo | null => {
    let best: ComponentInfo | null = null;
    let bestScore = dir === 1 ? -Infinity : Infinity;
    for (const c of pool) {
      const s = score(c);
      if (!finite(s)) continue;
      if ((dir === 1 && s > bestScore) || (dir === -1 && s < bestScore)) { best = c; bestScore = s; }
    }
    return best;
  };
  const smallestPool = populated.filter((c) => c.kind !== 'testpoint' && c.kind !== 'mechanical');
  const extremes: PresentationData['extremes'] = {
    tallest: pickExtreme(populated, (c) => c.heightMm, 1),
    largest: pickExtreme(populated, bodyArea, 1),
    smallest: pickExtreme(smallestPool.length > 0 ? smallestPool : populated, bodyArea, -1),
    mostPins: pickExtreme(populated, (c) => (c.pinCount > 0 ? c.pinCount : null), 1),
    topClearanceMm: pickExtreme(populated.filter((c) => c.side.includes('TOP')), (c) => c.heightMm, 1)?.heightMm ?? null,
    bottomClearanceMm: pickExtreme(populated.filter((c) => c.side.includes('BOT')), (c) => c.heightMm, 1)?.heightMm ?? null,
  };
  note('Component dimensions', input.packageSpecById ? 'inferred' : 'parsed', input.packageSpecById ? 0.75 : 0.6,
    'package-spec resolver body sizes, else IPC package outline/placement height');

  /* ---- drills / vias / mounting ---- */
  const holes = geom?.holes ?? [];
  const platedHoles = holes.filter((h) => isPlatedHole(h.platingStatus));
  const viaHoles = holes.filter((h) => isViaHole(h.platingStatus));
  const spanCounts = new Map<string, number>();
  for (const hole of holes) {
    const span = hole.fromLayer && hole.toLayer ? `${hole.fromLayer} → ${hole.toLayer}` : 'through (span not in file)';
    spanCounts.set(span, (spanCounts.get(span) ?? 0) + 1);
  }
  const drillDiameters = holes.map((h) => h.diameterMm).filter((d) => d > 0);
  const smallestDrill = drillDiameters.length > 0 ? Math.min(...drillDiameters) : null;
  const drills: PresentationData['drills'] = {
    smallestMm: smallestDrill,
    largestMm: drillDiameters.length > 0 ? Math.max(...drillDiameters) : null,
    plated: platedHoles.length,
    nonPlated: holes.length - platedHoles.length,
    spans: [...spanCounts.entries()].map(([span, count]) => ({ span, count })).sort((a, b) => b.count - a.count),
    maxAspectRatio: finite(thicknessMm.value) && finite(smallestDrill) && smallestDrill > 0
      ? thicknessMm.value / smallestDrill
      : null,
  };
  const mountingHoles = holes
    .filter((h) => !isPlatedHole(h.platingStatus) && h.diameterMm >= 2)
    .map((h) => ({ x: h.x, y: h.y, diameterMm: h.diameterMm }));
  note('Drills / vias', holes.length > 0 ? 'parsed' : 'not-in-file', holes.length > 0 ? 0.85 : 0,
    'IPC hole features; vias = VIA-plated holes and VIA-usage pads (deduped by net+XY), mounting = non-plated ≥2 mm (heuristic)');

  /* ---- nets ---- */
  const netLayerLengths = new Map<string, Map<string, number>>();
  const netViaCounts = new Map<string, number>();
  for (const t of geom?.traces ?? []) {
    if (!t.net) continue;
    let byLayer = netLayerLengths.get(t.net);
    if (!byLayer) { byLayer = new Map(); netLayerLengths.set(t.net, byLayer); }
    byLayer.set(t.layerName, (byLayer.get(t.layerName) ?? 0) + t.lengthMm);
  }
  const viaSeen = new Set<string>();
  for (const hole of viaHoles) {
    const net = (hole.net ?? '').trim();
    const key = `${net}|${hole.x.toFixed(3)}|${hole.y.toFixed(3)}`;
    if (viaSeen.has(key)) continue;
    viaSeen.add(key);
    if (net) netViaCounts.set(net, (netViaCounts.get(net) ?? 0) + 1);
  }
  // padUsage="VIA" pad exporters: one pad per layer per via, dedupe against holes + other layers.
  for (const pad of geom?.pads ?? []) {
    if (!pad.net || (pad.padUsage ?? '').toUpperCase() !== 'VIA') continue;
    const net = pad.net.trim();
    const key = `${net}|${pad.x.toFixed(3)}|${pad.y.toFixed(3)}`;
    if (viaSeen.has(key)) continue;
    viaSeen.add(key);
    netViaCounts.set(net, (netViaCounts.get(net) ?? 0) + 1);
  }
  const totalViaCount = viaSeen.size;
  const testPointNets = new Set<string>();
  for (const pin of pins) {
    if (pin.netName && inferComponentKind(pin.refDes) === 'testpoint') testPointNets.add(pin.netName);
  }
  const connNetByName = new Map((input.connectivity?.nets ?? []).map((n) => [n.name, n]));
  const netNames = new Set<string>([
    ...netSummaries.map((n) => n.name),
    ...connNetByName.keys(),
    ...Object.keys(geom?.netPins ?? {}),
  ]);
  const pinCountByNet = new Map<string, number>();
  for (const pin of pins) if (pin.netName) pinCountByNet.set(pin.netName, (pinCountByNet.get(pin.netName) ?? 0) + 1);
  const summaryByName = new Map(netSummaries.map((n) => [n.name, n]));
  const nets: NetInfo[] = [...netNames].filter(Boolean).map((name) => {
    const summary = summaryByName.get(name);
    const conn = connNetByName.get(name);
    const byLayer = netLayerLengths.get(name);
    const traceLength = byLayer ? [...byLayer.values()].reduce((a, b) => a + b, 0) : null;
    return {
      name,
      pinCount: Math.max(summary?.pinCount ?? 0, conn?.fanout ?? 0, pinCountByNet.get(name) ?? 0, geom?.netPins[name]?.length ?? 0),
      classes: conn ? [...conn.classes] : classifyNetName(name).classes,
      layers: conn?.layers.length ? [...conn.layers] : byLayer ? [...byLayer.keys()] : [],
      copperLengthMm: conn && conn.traceLengthMm > 0 ? conn.traceLengthMm : traceLength,
      viaCount: Math.max(conn?.viaCount ?? 0, netViaCounts.get(name) ?? 0),
      hasTestPoint: conn?.hasTestpoint ?? testPointNets.has(name),
    };
  }).sort((a, b) => b.pinCount - a.pinCount || natural(a.name, b.name));
  const netByName = new Map(nets.map((n) => [n.name, n]));

  /* ---- connectivity summary (graph if given, else derived) ---- */
  let connectivity: PresentationData['connectivity'] = null;
  if (nets.length > 0) {
    const graph = input.connectivity ?? null;
    const classCountsMap = new Map<string, number>();
    if (graph) {
      for (const [label, count] of Object.entries(graph.analytics.classCounts)) {
        if (count) classCountsMap.set(label, count);
      }
    } else {
      for (const net of nets) classCountsMap.set(net.classes[0] ?? 'signal', (classCountsMap.get(net.classes[0] ?? 'signal') ?? 0) + 1);
    }
    const signalNets = nets.filter((n) => !n.classes.includes('power') && !n.classes.includes('ground') && !n.classes.includes('no-connect'));
    const covered = signalNets.filter((n) => n.hasTestPoint).length;
    let diffPairs: Array<{ pair: string; lengthDeltaMm: number | null }>;
    let buses: Array<{ bus: string; members: number; missing: string }>;
    if (graph) {
      diffPairs = graph.analytics.diffPairs.map((d) => ({ pair: d.label, lengthDeltaMm: d.deltaLengthMm }));
      buses = graph.analytics.buses.map((b) => ({
        bus: b.name, members: b.netIds.length,
        missing: b.missingIndices.length > 0 ? b.missingIndices.join(', ') : 'none',
      }));
    } else {
      diffPairs = [];
      for (const net of nets) {
        const m = /^(.*)(_P|\+|_DP)$/i.exec(net.name);
        if (!m) continue;
        const partner = netByName.get(`${m[1]}${m[2].startsWith('+') ? '-' : m[2].toUpperCase() === '_DP' ? '_DN' : '_N'}`);
        if (partner) {
          diffPairs.push({
            pair: `${net.name} / ${partner.name}`,
            lengthDeltaMm: finite(net.copperLengthMm) && finite(partner.copperLengthMm)
              ? Math.abs(net.copperLengthMm - partner.copperLengthMm) : null,
          });
        }
      }
      const busMap = new Map<string, number[]>();
      for (const net of nets) {
        const m = /^(.*?[A-Za-z_])(\d+)$/.exec(net.name);
        if (!m) continue;
        const list = busMap.get(m[1]) ?? [];
        list.push(Number(m[2]));
        busMap.set(m[1], list);
      }
      buses = [...busMap.entries()]
        .filter(([, idx]) => new Set(idx).size >= 3)
        .map(([bus, idx]) => {
          const sorted = [...new Set(idx)].sort((a, b) => a - b);
          const missing: number[] = [];
          const span = sorted[sorted.length - 1] - sorted[0];
          if (span <= 512 && sorted[sorted.length - 1] <= 65536) {
            const present = new Set(sorted);
            for (let i = sorted[0]; i <= sorted[sorted.length - 1]; i += 1) {
              if (!present.has(i)) missing.push(i);
            }
          }
          return { bus: `${bus}[${sorted[0]}..${sorted[sorted.length - 1]}]`, members: sorted.length, missing: missing.length ? missing.join(', ') : 'none' };
        })
        .sort((a, b) => b.members - a.members);
    }
    const checks = graph
      ? graph.checks.slice(0, 24).map((c) => ({ severity: c.severity, title: c.title, detail: c.detail }))
      : [
          ...(nets.some((n) => n.pinCount === 1)
            ? [{ severity: 'warning', title: 'Single-pin nets', detail: `${nets.filter((n) => n.pinCount === 1).length} net(s) touch one pin — stub, test, or missing connection.` }]
            : []),
          ...(pins.some((p) => !p.netName)
            ? [{ severity: 'info', title: 'Unconnected pins', detail: `${pins.filter((p) => !p.netName).length} pin(s) have no net in file.` }]
            : []),
        ];
    connectivity = {
      classCounts: [...classCountsMap.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
      topFanout: nets.slice(0, 15),
      diffPairs: diffPairs.slice(0, 24),
      buses: buses.slice(0, 24),
      testPointCoveragePct: graph
        ? graph.analytics.testpointCoverage.ratio * 100
        : signalNets.length > 0 ? (covered / signalNets.length) * 100 : null,
      checks,
      powerRails: nets.filter((n) => n.classes.includes('power') || n.classes.includes('ground')).slice(0, 24),
    };
    note('Net classification', graph ? 'inferred' : 'inferred', graph ? 0.8 : 0.6,
      graph ? 'connectivity engine classes/fanout/lengths' : 'name-convention classification; fanout from pin records');
  }

  /* ---- BOM / package rollups ---- */
  const bomGroups = new Map<string, { partNumber: string; packageName: string; qty: number; refs: string[] }>();
  for (const c of populated) {
    const key = `${c.partNumber}\u0000${c.packageName}`;
    const group = bomGroups.get(key) ?? { partNumber: c.partNumber || '(no part number)', packageName: c.packageName || '(no package)', qty: 0, refs: [] };
    group.qty += 1;
    if (group.refs.length < 4) group.refs.push(c.refDes);
    bomGroups.set(key, group);
  }
  const bomTop = [...bomGroups.values()]
    .sort((a, b) => b.qty - a.qty || natural(a.partNumber, b.partNumber))
    .slice(0, 40)
    .map((g) => ({ partNumber: g.partNumber, packageName: g.packageName, qty: g.qty, refDesSample: g.refs.join(', ') }));
  const countBy = (values: string[]): Array<{ label: string; count: number }> => {
    const map = new Map<string, number>();
    for (const v of values) map.set(v || 'unknown', (map.get(v || 'unknown') ?? 0) + 1);
    return [...map.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || natural(a.label, b.label));
  };
  const packageFamilies = countBy(populated.map((c) => c.family)).map(({ label, count }) => ({ family: label, count }));
  const materials = countBy(populated.map((c) => c.material)).map(({ label, count }) => ({ material: label, count }));

  /* ---- model coverage / verifier ---- */
  let modelCoverage: PresentationData['modelCoverage'] = null;
  let verifier: PresentationData['verifier'] = null;
  if (input.modelDiagnostics) {
    const s = input.modelDiagnostics.summary;
    const resolved = s.vault + s.local + s.kicadExact + s.kicadAlias + s.kicadClose + s.procedural;
    modelCoverage = {
      summary: `${resolved}/${s.components} components resolved to a vault/local/KiCad/procedural model; ${s.generic} generic, ${s.noModel} layout-pad-only, ${s.failed} failed.`,
      rows: [
        ['Vault / local STEP', `${s.vault} / ${s.local}`],
        ['KiCad exact / alias / close / proxy', `${s.kicadExact} / ${s.kicadAlias} / ${s.kicadClose} / ${s.kicadProxy}`],
        ['Procedural (generated)', String(s.procedural)],
        ['Generic fallback', String(s.generic)],
        ['No model (layout pad only)', String(s.noModel)],
        ['Failed', String(s.failed)],
        ['Unique packages', String(s.uniquePackages)],
      ],
    };
    const conflictGroups = input.modelDiagnostics.groups
      .map((g) => ({ g, active: g.verification.activeConflicts?.length ?? g.verification.conflicts.filter((c) => !c.waived).length }))
      .filter(({ active }) => active > 0)
      .sort((a, b) => b.active * b.g.componentCount - a.active * a.g.componentCount);
    const conflictCount = s.activeVerificationConflicts ?? conflictGroups.reduce((acc, { active, g }) => acc + active * g.componentCount, 0);
    verifier = {
      summary: conflictCount === 0
        ? 'Package verifier: no active conflicts across decoded JEDEC/MIL designations.'
        : `Package verifier: ${conflictCount} active conflict(s) (component-weighted) in ${conflictGroups.length} package group(s).`,
      conflictCount,
      rows: conflictGroups.slice(0, 16).map(({ g, active }) => [
        g.packageName,
        `${active} conflict(s) × ${g.componentCount} comp · confidence ${(g.verification.confidence * 100).toFixed(0)}% · ${g.verification.recommendedActionText}`,
      ]),
    };
    note('3D model coverage', 'inferred', 0.85, 'model diagnostics outcome tally');
    note('Package verification', 'inferred', 0.8, 'JEDEC/MIL decode cross-check vs IPC geometry');
  }

  /* ---- conformance + completeness (presence-derived) ---- */
  const hasFunction = (fn: string): boolean => layers.some((l) => l.function === fn);
  const testPointCount = components.filter((c) => c.kind === 'testpoint').length;
  const completeness: Array<{ area: string; present: boolean; detail: string }> = [
    { area: 'Board outline', present: outline.length >= 3 || bounds !== null, detail: outline.length >= 3 ? `${outline.length}-point profile` : bounds ? 'bounds only, no profile polygon' : 'not in file' },
    { area: 'Stackup', present: (stackup?.orderedLayers.length ?? 0) > 0, detail: stackup ? `${stackup.orderedLayers.length} entries${stackupRepaired ? ' (repaired)' : ''}` : 'not in file' },
    { area: 'BOM', present: bomRows.length > 0, detail: bomRows.length > 0 ? `${bomRows.length} rows` : 'not in file' },
    { area: 'Placement', present: (geom?.components.length ?? 0) > 0, detail: geom?.components.length ? `${geom.components.length} placements` : 'not in file' },
    { area: 'Netlist', present: nets.length > 0, detail: nets.length > 0 ? `${nets.length} nets, ${pins.length} pin records` : 'not in file' },
    { area: 'Drill', present: holes.length > 0 || hasFunction('DRILL'), detail: holes.length > 0 ? `${holes.length} holes` : hasFunction('DRILL') ? 'drill layer, no hole features parsed' : 'not in file' },
    { area: 'Solder mask', present: hasFunction('SOLDERMASK'), detail: hasFunction('SOLDERMASK') ? layers.filter((l) => l.function === 'SOLDERMASK').map((l) => l.name).join(', ') : 'not in file' },
    { area: 'Paste', present: hasFunction('PASTE'), detail: hasFunction('PASTE') ? layers.filter((l) => l.function === 'PASTE').map((l) => l.name).join(', ') : 'not in file' },
    { area: 'Silkscreen / legend', present: hasFunction('SILKSCREEN'), detail: hasFunction('SILKSCREEN') ? layers.filter((l) => l.function === 'SILKSCREEN').map((l) => l.name).join(', ') : 'not in file' },
    { area: 'Test points', present: testPointCount > 0, detail: testPointCount > 0 ? `${testPointCount} test-point components` : 'none identified' },
    { area: 'Function mode', present: Boolean(input.functionMode ?? input.conformance?.functionMode), detail: input.functionMode ?? input.conformance?.functionMode ?? 'not in file' },
    { area: 'Package definitions', present: (geom?.packages.length ?? 0) > 0, detail: geom?.packages.length ? `${geom.packages.length} packages` : 'not in file' },
  ];
  const report = input.conformance ?? null;
  const severityRank = { error: 0, warning: 1, info: 2 } as const;
  const conformance: PresentationData['conformance'] = {
    errors: report?.counts.error ?? 0,
    warnings: report?.counts.warning ?? 0,
    infos: report?.counts.info ?? 0,
    vendor: report?.vendor.label ?? 'unknown (conformance not run)',
    completeness,
    topFindings: report
      ? [...report.findings]
          .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.count - a.count)
          .slice(0, 8)
          .map((f) => `${f.severity.toUpperCase()}: ${f.title}${f.count > 1 ? ` (×${f.count})` : ''} — ${trunc(f.detail, 140)}`)
      : ['Conformance analysis not run for this export; completeness below is presence-derived only.'],
  };

  /* ---- DRC ---- */
  let drc: PresentationData['drc'] = null;
  if (input.drcReport) {
    const byRule = countBy(input.drcReport.violations.map((v) => v.rule))
      .map(({ label, count }) => ({ rule: label, count }));
    const markers = input.drcReport.violations
      .filter((v) => typeof v.xMm === 'number' && Number.isFinite(v.xMm) && typeof v.yMm === 'number' && Number.isFinite(v.yMm))
      .slice(0, 150)
      .map((v) => ({ xMm: v.xMm!, yMm: v.yMm!, severity: v.severity, rule: v.rule }));
    drc = { violations: input.drcReport.violations.length, byRule, ...(markers.length ? { markers } : {}) };
  }

  /* ---- risks ---- */
  const risks: string[] = [];
  const addRisk = (text: string): void => { if (text && !risks.includes(text)) risks.push(text); };
  if (stackupRepaired) addRisk(`Stackup required repair before use (${stackupIssues.length} issue(s)): ${trunc(stackupIssues[0] ?? '', 160)}`);
  for (const issue of stackupIssues.slice(stackupRepaired ? 1 : 0, 4)) addRisk(`Stackup: ${trunc(issue, 180)}`);
  if (report && report.counts.error > 0) addRisk(`IPC-2581 conformance: ${report.counts.error} error(s), ${report.counts.warning} warning(s) — review before supplier handoff.`);
  else if (report && report.counts.warning > 0) addRisk(`IPC-2581 conformance: ${report.counts.warning} warning(s) to disposition.`);
  if (!report) addRisk('Conformance analysis was not run; file completeness is presence-derived only.');
  if (drc && drc.violations > 0) addRisk(`DRC: ${drc.violations} violation(s) (${drc.byRule.slice(0, 3).map((r) => `${r.rule} ×${r.count}`).join(', ')}).`);
  if (verifier && verifier.conflictCount > 0) addRisk(verifier.summary);
  for (const check of connectivity?.checks ?? []) {
    if (check.severity === 'error' || check.severity === 'warning') addRisk(`Connectivity ${check.severity}: ${check.title} — ${trunc(check.detail, 150)}`);
  }
  if (connectivity && finite(connectivity.testPointCoveragePct) && connectivity.testPointCoveragePct < 50 && nets.length > 20) {
    addRisk(`Test-point coverage is ${connectivity.testPointCoveragePct.toFixed(0)}% of signal nets — ICT/flying-probe access may be limited.`);
  }
  if (finite(drills.maxAspectRatio) && drills.maxAspectRatio > 10) {
    addRisk(`Drill aspect ratio ${drills.maxAspectRatio.toFixed(1)}:1 (thickness ÷ smallest drill) exceeds the common 10:1 fab guideline.`);
  }
  const missingAreas = completeness.filter((c) => !c.present).map((c) => c.area);
  if (missingAreas.length > 0) addRisk(`Not in file: ${missingAreas.join(', ')} — confirm the export function mode covers the intended handoff.`);
  if (modelCoverage && input.modelDiagnostics && (input.modelDiagnostics.summary.generic > 0 || input.modelDiagnostics.summary.failed > 0)) {
    addRisk(`3D models: ${input.modelDiagnostics.summary.generic} generic fallback(s), ${input.modelDiagnostics.summary.failed} failed — heights/clearances for those parts are estimates.`);
  }
  if (extremes.tallest && finite(extremes.tallest.heightMm)) {
    addRisk(`Tallest component ${extremes.tallest.refDes} stands ${fmtMmShort(extremes.tallest.heightMm)} — verify enclosure/keep-out clearance on the ${extremes.tallest.side} side.`);
  }
  if (risks.length === 0) addRisk('No automated risks flagged; this does not replace design review or fab DFM.');

  /* ---- counts + visuals ---- */
  const counts: PresentationData['counts'] = {
    components: components.length,
    uniqueParts: new Set(populated.map((c) => c.partNumber).filter(Boolean)).size,
    uniquePackages: new Set(populated.map((c) => c.packageName).filter(Boolean)).size,
    nets: nets.length,
    pins: pins.length > 0 ? pins.length : nets.reduce((acc, n) => acc + n.pinCount, 0),
    vias: totalViaCount,
    holes: holes.length,
    pads: geom?.pads.length ?? 0,
    traces: geom?.traces.length ?? 0,
    testPoints: testPointCount,
    topSide: components.filter((c) => c.side.includes('TOP')).length,
    bottomSide: components.filter((c) => c.side.includes('BOT')).length,
  };
  if (input.verificationSummary) {
    const vs = input.verificationSummary;
    if (vs.emc.run && vs.emc.severe > 0) addRisk(`EMC stitching audit: ${vs.emc.severe} severe finding(s) (score ${vs.emc.score ?? 'n/a'}/100).`);
    if (vs.pdn.run && !vs.pdn.stale && vs.pdn.severe > 0) addRisk(`PDN decoupling audit: ${vs.pdn.severe} severe finding(s) (score ${vs.pdn.score ?? 'n/a'}/100).`);
    if (vs.testcov.run && !vs.testcov.stale && vs.testcov.severe > 0) addRisk(`Test coverage audit: ${vs.testcov.severe} severe finding(s) (score ${vs.testcov.score ?? 'n/a'}/100).`);
  }
  const layerArtwork: Record<string, string> = {};
  for (const layer of copperLayers.slice(0, 40)) {
    layerArtwork[layer.name] = layerArtworkSvg(layer.name, geom, bounds);
  }
  const partial: Omit<PresentationData, 'densitySvg' | 'outlineSvg' | 'stackupSvg' | 'graphSvg' | 'layerArtwork' | 'provenance'> = {
    boardName: input.boardName || 'Untitled board',
    boardSha256: input.boardSha256 ?? '',
    exportedBy: input.exportedBy ?? null,
    functionMode: input.functionMode ?? report?.functionMode ?? null,
    units: `mm (source: ${geom?.unit ?? stackup?.unit ?? 'MILLIMETER assumed'})`,
    lengthMm, widthMm, thicknessMm, areaMm2, outline, bounds,
    layers, copperLayerCount: copperLayers.length,
    stackupRawTotalMm, stackupRepairedTotalMm, stackupRepaired, stackupIssues,
    components, nets, counts, drills, mountingHoles, extremes, bomTop,
    packageFamilies, materials, modelCoverage, verifier, connectivity,
    conformance, drc, verification: input.verificationSummary ?? null, review: input.reviewSummary ?? null, rework: input.reworkSummary ?? null, risks: risks.slice(0, 24),
  };
  const data = partial as PresentationData;
  data.layerArtwork = layerArtwork;
  data.densitySvg = densitySvg(components, bounds);
  data.outlineSvg = outlineSvg(data);
  data.stackupSvg = stackupSvg(layers);
  data.graphSvg = graphSvg(connectivity, null, nets);
  data.provenance = provenance;
  return data;
}
