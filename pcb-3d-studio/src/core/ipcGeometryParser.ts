import { parseIpcUnit as parseUnit, unitToMm, type IpcUnit } from './ipcUnits';
import { isCopperLayerFunction } from './layerFunction';
import {
  findFirstTag,
  forEachXmlToken,
  isXmlTokenStream,
  parseXmlAttrs as parseAttrs,
  type XmlTokenStream,
} from './ipcXmlScanner';

export type { XmlTokenStream };

export interface IpcPoint2D {
  x: number;
  y: number;
}

export interface IpcTraceSegment {
  layerName: string;
  net: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  widthMm: number;
  lengthMm: number;
  isArc: boolean;
  centerX?: number;
  centerY?: number;
  clockwise?: boolean;
}

export interface IpcPolygonFeature {
  layerName: string;
  net: string;
  points: IpcPoint2D[];
  isHole?: boolean;
}

export interface IpcStepSummary {
  name: string;
  componentCount: number;
}

export type IpcPadShapeKind = 'round' | 'rect' | 'oval' | 'polygon' | 'annulus';

export interface IpcPadFeature {
  layerName: string;
  net: string;
  x: number;
  y: number;
  widthMm: number;
  heightMm: number;
  diameterMm: number;
  rotationDeg?: number;
  /** True when the pad's total transform mirrors (det < 0); rotationDeg is
   * then the top-view axis angle and chirality needs this flag. */
  mirror?: boolean;
  fromLayer?: string;
  toLayer?: string;
  componentRef?: string;
  pin?: string;
  padUsage?: string;
  shapeKind?: IpcPadShapeKind;
  padStackDefRef?: string;
}

export interface IpcHoleFeature {
  name: string;
  net: string;
  x: number;
  y: number;
  diameterMm: number;
  padDiameterMm: number | null;
  platingStatus: string;
  fromLayer?: string;
  toLayer?: string;
}

export interface IpcPackagePin {
  number: string;
  name?: string;
  type?: string;
  x: number;
  y: number;
  widthMm?: number;
  heightMm?: number;
}

export interface IpcPackageDefinition {
  name: string;
  type?: string;
  heightMm: number | null;
  pinOne?: string;
  pinOneOrientation?: string;
  outlineBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  assemblyBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  pins: IpcPackagePin[];
}

export interface IpcComponentPlacement {
  refDes: string;
  part: string;
  packageRef: string;
  layerRef: string;
  side: 'TOP' | 'BOTTOM' | 'OTHER';
  mountType: string;
  heightMm: number | null;
  x: number;
  y: number;
  /** IPC-2581 rotation: CCW viewed from board TOP, even for bottom parts.
   * Local package point p maps to R(rotationDeg) * M * p, where M negates
   * x when mirror is true (bottom-side placement). */
  rotationDeg: number;
  mirror?: boolean;
}

export interface IpcBoardGeometry {
  unit: IpcUnit;
  conductorLayers: string[];
  layerSides: Record<string, string>;
  profileOutline: IpcPoint2D[];
  boardBoundsMm: { minX: number; minY: number; maxX: number; maxY: number } | null;
  traces: IpcTraceSegment[];
  polygons?: IpcPolygonFeature[];
  steps?: IpcStepSummary[];
  pads: IpcPadFeature[];
  holes: IpcHoleFeature[];
  components: IpcComponentPlacement[];
  packages: IpcPackageDefinition[];
  netPins: Record<string, string[]>;
}

function num(v: string | undefined, fallback = NaN): number {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

interface PrimitiveSize {
  widthMm: number;
  heightMm: number;
  diameterMm: number;
  shapeKind: IpcPadShapeKind;
  offsetXMm: number;
  offsetYMm: number;
  provisional?: boolean;
}
function prim(w:number,h:number,kind:IpcPadShapeKind,ox=0,oy=0):PrimitiveSize{
  return {widthMm:w,heightMm:h,diameterMm:Math.max(w,h),shapeKind:kind,offsetXMm:ox,offsetYMm:oy};
}
function unionPrims(shapes:PrimitiveSize[]):PrimitiveSize|undefined{
  if(!shapes.length)return undefined;
  if(shapes.length===1)return shapes[0];
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const q of shapes){minX=Math.min(minX,q.offsetXMm-q.widthMm/2);maxX=Math.max(maxX,q.offsetXMm+q.widthMm/2);minY=Math.min(minY,q.offsetYMm-q.heightMm/2);maxY=Math.max(maxY,q.offsetYMm+q.heightMm/2);}
  return prim(maxX-minX,maxY-minY,'polygon',(minX+maxX)/2,(minY+maxY)/2);
}

/**
 * 2D affine transform, x' = a*x + c*y + e, y' = b*x + d*y + f.
 * IPC-2581 placement is Location + Xform(rotation, mirror): a local point
 * maps to location + R(rotation) * M * p, where M negates x when mirror
 * is true (rotation is CCW viewed from the board top, mirror applied
 * first). Features/Group frames compose outside-in, so an outer mirror
 * flips the sign of an inner rotation, as matrix composition requires.
 */
interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }
const IDENTITY_AFFINE: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function isIdentityAffine(t: Affine): boolean {
  return Math.abs(t.a - 1) <= 1e-12 && Math.abs(t.b) <= 1e-12 &&
    Math.abs(t.c) <= 1e-12 && Math.abs(t.d - 1) <= 1e-12 &&
    Math.abs(t.e) <= 1e-12 && Math.abs(t.f) <= 1e-12;
}
function affineFromLocRotMirror(x: number, y: number, deg: number, mirror: boolean): Affine {
  if (!x && !y && !deg && !mirror) return IDENTITY_AFFINE;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const sn = Math.sin(rad);
  // R(deg) * M, M = diag(-1, 1) when mirrored.
  return mirror
    ? { a: -c, b: -sn, c: -sn, d: c, e: x, f: y }
    : { a: c, b: sn, c: -sn, d: c, e: x, f: y };
}
function composeAffine(outer: Affine, inner: Affine): Affine {
  if (isIdentityAffine(outer)) return inner;
  if (isIdentityAffine(inner)) return outer;
  return {
    a: outer.a * inner.a + outer.c * inner.b,
    b: outer.b * inner.a + outer.d * inner.b,
    c: outer.a * inner.c + outer.c * inner.d,
    d: outer.b * inner.c + outer.d * inner.d,
    e: outer.a * inner.e + outer.c * inner.f + outer.e,
    f: outer.b * inner.e + outer.d * inner.f + outer.f,
  };
}
function applyAffine(t: Affine, x: number, y: number): IpcPoint2D {
  if (isIdentityAffine(t)) return { x, y };
  return { x: t.a * x + t.c * y + t.e, y: t.b * x + t.d * y + t.f };
}
function applyAffineLinear(t: Affine, x: number, y: number): IpcPoint2D {
  if (isIdentityAffine(t)) return { x, y };
  return { x: t.a * x + t.c * y, y: t.b * x + t.d * y };
}
function affineDet(t: Affine): number {
  return t.a * t.d - t.b * t.c;
}
function normalizeDeg(deg: number): number {
  const n = ((deg % 360) + 360) % 360;
  return n === 360 ? 0 : n + 0; // +0 folds -0
}
function parseMirrorAttr(v: string | undefined): boolean {
  const t = String(v ?? '').trim().toLowerCase();
  return t === 'true' || t === '1' || t === 'yes';
}

function arcLengthMm(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  cx: number,
  cy: number,
  clockwise: boolean,
): number {
  const r = Math.hypot(sx - cx, sy - cy);
  if (r <= 1e-9) return Math.hypot(ex - sx, ey - sy);
  const a1 = Math.atan2(sy - cy, sx - cx);
  const a2 = Math.atan2(ey - cy, ex - cx);
  let delta = clockwise ? a1 - a2 : a2 - a1;
  while (delta < 0) delta += Math.PI * 2;
  while (delta > Math.PI * 2) delta -= Math.PI * 2;
  if (delta <= 1e-7 && Math.hypot(ex - sx, ey - sy) <= 1e-5) {
    delta = Math.PI * 2;
  }
  return r * delta;
}

function appendArcPoints(
  pts: IpcPoint2D[],
  ex: number,
  ey: number,
  cx: number,
  cy: number,
  clockwise: boolean,
  segments = 12,
): void {
  const prev = pts[pts.length - 1];
  if (!prev) {
    pts.push({ x: ex, y: ey });
    return;
  }
  const r = Math.hypot(prev.x - cx, prev.y - cy);
  if (r <= 1e-9) {
    pts.push({ x: ex, y: ey });
    return;
  }
  const a1 = Math.atan2(prev.y - cy, prev.x - cx);
  const a2 = Math.atan2(ey - cy, ex - cx);
  let delta = clockwise ? a1 - a2 : a2 - a1;
  while (delta < 0) delta += Math.PI * 2;
  while (delta > Math.PI * 2) delta -= Math.PI * 2;
  if (delta <= 1e-7 && Math.hypot(ex - prev.x, ey - prev.y) <= 1e-5) {
    delta = Math.PI * 2;
  }
  const n = Math.max(2, Math.min(24, Math.ceil((delta / (Math.PI * 2)) * segments)));
  const dir = clockwise ? -1 : 1;
  for (let i = 1; i < n; i++) {
    const a = a1 + dir * (delta * i) / n;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  pts.push({ x: ex, y: ey });
}

// Dielectric hint aligned with ipcStackupSanitizer's DIELECTRIC_HINT
// (plus epoxy, which the geometry parser historically recognized).
const DIELECTRIC_HINT =
  /fr-?4|prepreg|bond\s*ply|bondply|\bcore\b|dielectric|laminate|substrate|polyimide|rogers|megtron|isola|nelco|taconic|ptfe|cyanate|bismaleimide|\bbt\b|epoxy/i;
// Copper feature tags inside a LayerFeature, mirroring the sanitizer's
// COPPER_FEATURE_TAG (exact local names, so fake tags like <PadFake> and
// tags inside comments/CDATA/attribute values never count).
const COPPER_FEATURE_TAGS = new Set([
  'pad', 'layerpad', 'line', 'arc', 'polyline', 'polygon', 'rect',
  'rectcenter', 'rectround', 'circle', 'oval', 'contour', 'fill',
  'trace', 'via', 'hole', 'layerhole', 'slot', 'text',
]);
// Copper classification is shared with the stackup sanitizer via
// ./layerFunction (exact match, POWER/GROUND included).

/**
 * Layers whose copper layerFunction is vetoed as misclassified dielectric.
 * Aligned with the stackup sanitizer's guard: veto only when the layer is
 * internal (INTERNAL, or NONE/undeclared as Altium writes for its
 * "Dielectric 1"), has a copper function, has a StackupLayer entry whose
 * material/spec hint is clearly dielectric, and its LayerFeature carries
 * no copper features. Real copper layers — TOP/BOTTOM, or internal layers
 * with traces/pads — keep their conductor status even when the substrate
 * material is FR-4/Rogers/etc.
 */
interface LayerPreScan { vetoed: Set<string>; stackupOrder: string[] }

function layerPreScan(input: string | XmlTokenStream): LayerPreScan {
  const vetoed = new Set<string>();
  // Early-out: no StackupLayer anywhere means nothing can be vetoed. The
  // string path keeps its historical substring test; the stream path
  // checks tokens instead (a StackupLayer token implies the substring,
  // and a substring with no such token — comment/CDATA/attribute text —
  // yields an empty veto set from the scan below either way).
  if (isXmlTokenStream(input)) {
    if (!input.tokens.some((t) => t.localName.toLowerCase() === 'stackuplayer')) return { vetoed, stackupOrder: [] };
  } else if (!/stackuplayer/i.test(input)) {
    return { vetoed, stackupOrder: [] };
  }
  const layerDecls = new Map<string, { fn: string; side: string }>();
  const stackupEntries = new Map<string, { materials: string[]; specRefs: string[] }>();
  const specHints = new Map<string, string>();
  const layersWithCopperFeatures = new Set<string>();
  // First <Stackup> only (mirrors ipcStackupParser): entries in document
  // order with their sequence attribute, for conductor ordering.
  const stackupEntriesOrdered: Array<{ ref: string; sequence: number | null; idx: number }> = [];
  const layerGroups = new Map<string, string[]>();
  let stackupDepth = 0;
  let seenStackup = false;
  let inFirstStackup = false;
  const layerGroupStack: Array<{ name: string; members: string[] }> = [];

  const specStack: Array<{ name: string; pieces: string[] }> = [];
  const stackupStack: Array<{ layerName: string; materialType: string; specRefs: string[] }> = [];
  const layerFeatureStack: Array<string | null> = [];

  const recordStackupEntry = (entry: { layerName: string; materialType: string; specRefs: string[] }) => {
    if (!entry.layerName) return;
    const prev = stackupEntries.get(entry.layerName) ?? { materials: [], specRefs: [] };
    if (entry.materialType) prev.materials.push(entry.materialType);
    prev.specRefs.push(...entry.specRefs);
    stackupEntries.set(entry.layerName, prev);
  };

  forEachXmlToken(input, (token) => {
    const name = token.localName.toLowerCase();
    if (token.isClose) {
      if (name === 'stackup') {
        if (stackupDepth > 0) stackupDepth--;
        if (stackupDepth === 0) inFirstStackup = false;
      } else if (name === 'layergroup') {
        const group = layerGroupStack.pop();
        if (group?.name && !layerGroups.has(group.name)) layerGroups.set(group.name, group.members);
      } else if (name === 'spec') {
        const spec = specStack.pop();
        if (spec?.name) specHints.set(spec.name, spec.pieces.join(' '));
      } else if (name === 'stackuplayer') {
        const entry = stackupStack.pop();
        if (entry) recordStackupEntry(entry);
      } else if (name === 'layerfeature') {
        layerFeatureStack.pop();
      }
      return;
    }
    if (COPPER_FEATURE_TAGS.has(name) && layerFeatureStack.length > 0) {
      for (const layerRef of layerFeatureStack) {
        if (layerRef) layersWithCopperFeatures.add(layerRef);
      }
    }
    if (name === 'stackup' && !token.selfClosing) {
      if (!seenStackup) { seenStackup = true; inFirstStackup = true; }
      stackupDepth++;
    } else if (name === 'layergroup') {
      const attrs = parseAttrs(token.rawAttrs);
      const group = { name: attrs.name || '', members: [] as string[] };
      if (token.selfClosing) {
        if (group.name && !layerGroups.has(group.name)) layerGroups.set(group.name, group.members);
      } else layerGroupStack.push(group);
    } else if (name === 'layerref' && layerGroupStack.length > 0) {
      const attrs = parseAttrs(token.rawAttrs);
      if (attrs.name) layerGroupStack[layerGroupStack.length - 1].members.push(attrs.name);
    } else if (name === 'layer') {
      const attrs = parseAttrs(token.rawAttrs);
      if (attrs.name && !layerDecls.has(attrs.name)) {
        layerDecls.set(attrs.name, {
          fn: (attrs.layerFunction || '').toUpperCase(),
          side: (attrs.side || '').toUpperCase(),
        });
      }
    } else if (name === 'stackuplayer') {
      const attrs = parseAttrs(token.rawAttrs);
      const entry = {
        layerName: attrs.layerOrGroupRef || attrs.name || '',
        materialType: attrs.materialType || '',
        specRefs: attrs.specRef ? [attrs.specRef] : [],
      };
      if (inFirstStackup && entry.layerName) {
        const seq = Number(attrs.sequence);
        stackupEntriesOrdered.push({
          ref: entry.layerName,
          sequence: attrs.sequence !== undefined && attrs.sequence !== '' && Number.isFinite(seq) ? seq : null,
          idx: stackupEntriesOrdered.length,
        });
      }
      if (token.selfClosing) recordStackupEntry(entry);
      else stackupStack.push(entry);
    } else if (name === 'specref' && stackupStack.length > 0) {
      const attrs = parseAttrs(token.rawAttrs);
      if (attrs.id) stackupStack[stackupStack.length - 1].specRefs.push(attrs.id);
    } else if (name === 'spec') {
      const attrs = parseAttrs(token.rawAttrs);
      const spec = { name: attrs.name || '', pieces: attrs.name ? [attrs.name] : [] };
      if (token.selfClosing) {
        if (spec.name) specHints.set(spec.name, spec.pieces.join(' '));
      } else {
        specStack.push(spec);
      }
    } else if (specStack.length > 0 && (name === 'property' || name === 'dielectric' || name === 'conductor' || name === 'general')) {
      const attrs = parseAttrs(token.rawAttrs);
      const pieces = specStack[specStack.length - 1].pieces;
      for (const key of ['text', 'value', 'type']) {
        if (attrs[key]) pieces.push(attrs[key]);
      }
    } else if (name === 'layerfeature' && !token.selfClosing) {
      const attrs = parseAttrs(token.rawAttrs);
      layerFeatureStack.push(attrs.layerRef || null);
    }
  });
  // Unclosed blocks still count as declarations/entries.
  for (const spec of specStack) {
    if (spec.name) specHints.set(spec.name, spec.pieces.join(' '));
  }
  for (const entry of stackupStack) recordStackupEntry(entry);
  for (const group of layerGroupStack) {
    if (group.name && !layerGroups.has(group.name)) layerGroups.set(group.name, group.members);
  }

  for (const [layerName, decl] of layerDecls) {
    if (!isCopperLayerFunction(decl.fn)) continue;
    // TOP/BOTTOM (and ALL) are real copper surfaces; only internal layers
    // (INTERNAL, or NONE/undeclared) can be misclassified dielectric.
    if (decl.side !== 'INTERNAL' && decl.side !== 'NONE' && decl.side !== '') continue;
    const entry = stackupEntries.get(layerName);
    if (!entry) continue;
    if (entry.materials.some((material) => /copper/i.test(material))) continue;
    const hint = [
      layerName,
      ...entry.materials,
      ...entry.specRefs.map((ref) => specHints.get(ref) ?? ref),
    ].join(' ');
    if (!DIELECTRIC_HINT.test(hint)) continue;
    if (layersWithCopperFeatures.has(layerName)) continue;
    vetoed.add(layerName);
  }
  // Stackup order: sequence ascending (unsequenced last, as in
  // ipcStackupParser), document order as tiebreak; group refs expand to
  // their member layers in group order.
  const sorted = [...stackupEntriesOrdered].sort((a, b) => {
    const sa = a.sequence ?? Infinity;
    const sb = b.sequence ?? Infinity;
    return sa !== sb ? sa - sb : a.idx - b.idx;
  });
  const stackupOrder: string[] = [];
  for (const entry of sorted) {
    const members = layerGroups.get(entry.ref);
    if (members && members.length > 0) stackupOrder.push(...members);
    else stackupOrder.push(entry.ref);
  }
  return { vetoed, stackupOrder };
}

/**
 * Order declared conductors by stackup sequence, not <Layer> declaration
 * order (exporters commonly declare TOP,BOTTOM,INNER... while the stackup
 * interleaves inners between them; span slicing depends on true order).
 * Conductors absent from the stackup keep their declaration neighbourhood:
 * ranked between the nearest stackup-known neighbours in declaration
 * order, or just outside them at the ends.
 */
function orderConductorsByStackup(declared: string[], stackupOrder: string[]): string[] {
  if (declared.length < 2 || stackupOrder.length < 2) return declared;
  const byLower = new Map(declared.map((name) => [name.toLowerCase(), name]));
  const rank = new Map<string, number>();
  for (const ref of stackupOrder) {
    const name = byLower.get(ref.toLowerCase());
    if (name && !rank.has(name)) rank.set(name, rank.size);
  }
  if (rank.size < 2) return declared;
  const keyed = declared.map((name, i) => {
    const known = rank.get(name);
    if (known !== undefined) return { name, key: known, i };
    let prev: number | null = null;
    let next: number | null = null;
    for (let j = i - 1; j >= 0; j--) {
      const r = rank.get(declared[j]);
      if (r !== undefined) { prev = r; break; }
    }
    for (let j = i + 1; j < declared.length; j++) {
      const r = rank.get(declared[j]);
      if (r !== undefined) { next = r; break; }
    }
    const key = prev !== null && next !== null
      ? (prev + next) / 2
      : prev !== null
        ? prev + 0.5
        : next !== null
          ? next - 0.5
          : i;
    return { name, key, i };
  });
  keyed.sort((a, b) => (a.key !== b.key ? a.key - b.key : a.i - b.i));
  return keyed.map((entry) => entry.name);
}

/**
 * Pure string-scanning IPC-2581 geometry extractor (no DOMParser).
 * Safe inside Main Thread, Web Workers, and Vitest Node environments.
 *
 * Accepts either the raw XML string (scanned here, as before) or a shared
 * {@link XmlTokenStream} the caller already built for other parsers, in
 * which case the CadHeader lookup, layer pre-scan, and main
 * token walk all reuse its tokens with no full-document re-scan. Both
 * forms return identical results; a stream must be bound to the exact
 * (post-compatibility/sanitization) string being parsed.
 */
export function parseIpc2581Geometry(input: string | XmlTokenStream): IpcBoardGeometry {
  // Determine global CadHeader units (comment-, CDATA-, quote-, and namespace-safe)
  let globalUnit: IpcUnit = 'MILLIMETER';
  const cadHeaderTag = findFirstTag(input, 'CadHeader');
  if (cadHeaderTag) {
    const attrs = parseAttrs(cadHeaderTag.rawAttrs);
    globalUnit = parseUnit(attrs.units, 'MILLIMETER');
  }

  // Extract DictionaryLineDesc & DictionaryStandard
  const lineWidths = new Map<string, number>();
  const stdPrims = new Map<string, PrimitiveSize>();

  // Pre-scan for misclassified dielectric layers (see dielectricVetoLayers):
  // some exporters (Altium) label a dielectric layerFunction="CONDUCTOR"
  // while its StackupLayer material is FR-4, but real copper layers with
  // features or a TOP/BOTTOM side keep their conductor status.
  const preScan = layerPreScan(input);
  const dielectricMaterialLayers = preScan.vetoed;

  // Parse blocks linearly using a lightweight tag tokenizer for open/close nesting
  const conductorLayers: string[] = [];
  const conductorSet = new Set<string>();
  const layerSides: Record<string, string> = {};
  const profileOutline: IpcPoint2D[] = [];
  const traces: IpcTraceSegment[] = [];
  const polygons: IpcPolygonFeature[] = [];
  const steps: IpcStepSummary[] = [];
  const pads: IpcPadFeature[] = [];
  const holes: IpcHoleFeature[] = [];
  const components: IpcComponentPlacement[] = [];
  const packages: IpcPackageDefinition[] = [];
  const netPinsMap = new Map<string, Set<string>>();

  const addNetPin = (net: string, refDes: string, pin: string) => {
    if (!net || !refDes) return;
    const label = pin ? `${refDes}.${pin}` : refDes;
    let set = netPinsMap.get(net);
    if (!set) {
      set = new Set<string>();
      netPinsMap.set(net, set);
    }
    set.add(label);
  };

  // Context stack tracking minimal state without building a full DOM tree
  interface Ctx {
    dictLineUnit: IpcUnit | null;
    dictStdUnit: IpcUnit | null;
    entryLineId: string | null;
    entryStdId: string | null;
    inProfile: boolean;
    inLayerFeature: string | null;
    setNet: string;
    setPadUsage: string;
    inFeatures: boolean;
    inPad: boolean;
    inPadStackNet: string | null;
    padStackHoles: IpcHoleFeature[];
    padStackPadDia: number | null;
    padX: number;
    padY: number;
    padHasLoc: boolean;
    padPrimRef: string | null;
    padLayerRef: string | null;
    padCompRef: string | null;
    padPin: string | null;
    padRotDeg: number;
    pendingHole: IpcHoleFeature | null;
    inPolyline: boolean;
    polyPts: Array<{ x: number; y: number; cx?: number; cy?: number; cw?: boolean; isArc: boolean }>;
    polyWidthMm: number;
    pendingLine: { x1: number; y1: number; x2: number; y2: number; widthMm: number; isArc: boolean; lengthMm: number } | null;
    inComponent: boolean;
    comp: Partial<IpcComponentPlacement> | null;
  }

  const stack: string[] = [];
  let dictLineUnit: IpcUnit = globalUnit;
  let dictStdUnit: IpcUnit = globalUnit;
  let entryLineId: string | null = null;
  let entryStdId: string | null = null;
  let dictPrimUnit: IpcUnit = globalUnit;
  const dictEntryStack: Array<{id:string;unit:IpcUnit;shapes:PrimitiveSize[]}> = [];
  const suppressPrimStack: string[] = [];
  let contourPts: IpcPoint2D[] | null = null;
  let contourCutoutDepth = 0;
  const padStackDefs = new Map<string,{byLayer:Map<string,string>;firstRef:string;holeDiaMm:number}>();
  let curPadStackDef: {name:string;byLayer:Map<string,string>;firstRef:string;holeDiaMm:number}|null=null;
  let curPadStackPadLayer = '';
  let curPadStackPadUse = '';
  const deferredPads: Array<{entry:IpcPadFeature;primRef:string;padStackRef:string;baseX:number;baseY:number;linear:Affine}> = [];

  let inProfile = false;
  let profileStarted = false;
  let curProfilePts: IpcPoint2D[] = [];

  let activeLayerFeature: string | null = null;
  const layerFeatureStack: Array<{ name: string | null; negative: boolean }> = [];
  // Drill layers declare their span once: <Layer name="d_1_28"
  // layerFunction="DRILL"><Span fromLayer="top_pads_1" toLayer="bot_pads_28"/>
  const drillLayerSpans = new Map<string, { fromLayer: string; toLayer: string }>();
  let currentDrillLayer: string | null = null;
  let activeSetNet = '';
  let activeSetPadUsage = '';
  const setStack: Array<{ net: string; padUsage: string; negative: boolean }> = [];
  let layerFeatureNegative = false;
  let activeSetNegative = false;
  let featuresNegative = false;
  // Transform frames for <Features> and <Group>: each frame's Location /
  // Xform (or x/y/rotation/mirror attributes) compose onto the parent
  // frame, so nested frames accumulate and closing one restores the
  // parent transform exactly. Geometry inside a frame is in that frame's
  // local coordinates.
  interface XformFrame {
    kind: string;
    parent: Affine;
    parentNegative: boolean;
    locX: number;
    locY: number;
    rotDeg: number;
    mirror: boolean;
    negativeOwn: boolean;
    affine: Affine;
  }
  const xformStack: XformFrame[] = [];
  const curAffine = (): Affine => (xformStack.length ? xformStack[xformStack.length - 1].affine : IDENTITY_AFFINE);
  const syncXformState = () => {
    const top = xformStack[xformStack.length - 1];
    inFeatures = xformStack.length > 0;
    featuresNegative = top ? top.parentNegative || top.negativeOwn : false;
  };
  const recomputeFrame = (frame: XformFrame) => {
    frame.affine = composeAffine(
      frame.parent,
      affineFromLocRotMirror(frame.locX, frame.locY, frame.rotDeg, frame.mirror),
    );
    syncXformState();
  };
  const isNegativePolarity = () => layerFeatureNegative || activeSetNegative || featuresNegative;
  let inFeatures = false;

  let inPadStackNet: string | null = null;
  let padStackHoles: IpcHoleFeature[] = [];
  let padStackLayerPads: IpcPadFeature[] = [];

  let inPad = false;
  let padLayerRef = '';
  let padX = 0;
  let padY = 0;
  let padHasLoc = false;
  let padPrimRef = '';
  let padCompRef = '';
  let padPin = '';
  let padRotDeg = 0;
  let padMirror = false;
  let padParentAffine: Affine = IDENTITY_AFFINE;
  let padInlineWidth = 0;
  let padInlineHeight = 0;
  let padInlineDia = 0;
  let padInlineShape: PrimitiveSize | null = null;
  let padStackDefRef = '';

  let curHole: IpcHoleFeature | null = null;

  let inPolyline = false;
  let polySteps: Array<{ x: number; y: number; isArc: boolean; cx: number; cy: number; cw: boolean }> = [];
  let polyWidthMm = 0;

  let inCopperPolygon = false;
  let copperPolyPts: IpcPoint2D[] = [];
  let inCutout = false;
  let cutoutPts: IpcPoint2D[] = [];
  let currentStep: IpcStepSummary | null = null;

  let pendingTrace: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isArc: boolean;
    lengthMm: number;
    widthMm: number;
    centerX?: number;
    centerY?: number;
    clockwise?: boolean;
  } | null = null;

  let inComponent = false;
  let curComp: IpcComponentPlacement | null = null;
  let compLocX = 0;
  let compLocY = 0;
  let compRotDeg = 0;
  let compMirror = false;
  let compParentAffine: Affine = IDENTITY_AFFINE;
  let inPackage = false;
  let curPackage: IpcPackageDefinition | null = null;
  let packageDepth = 0;
  let inAssemblyDrawing = false;
  let packageOutlineDepth = 0;
  let packageOutlineTarget: 'outline' | 'assembly' | null = null;
  let curPackagePin: IpcPackagePin | null = null;
  let curPackagePinPrimRef = '';

  // Unused interface guard removed cleanly via void reference pattern not needed; skip Ctx type.
  void (0 as unknown as Ctx);

  const flushTrace = () => {
    if (!pendingTrace) return;
    if (activeLayerFeature && conductorSet.has(activeLayerFeature) && !isNegativePolarity()) {
      const seg: IpcTraceSegment = {
        layerName: activeLayerFeature,
        net: activeSetNet,
        x1: pendingTrace.x1,
        y1: pendingTrace.y1,
        x2: pendingTrace.x2,
        y2: pendingTrace.y2,
        widthMm: pendingTrace.widthMm > 0 ? pendingTrace.widthMm : 0.2,
        lengthMm: pendingTrace.lengthMm,
        isArc: pendingTrace.isArc,
      };
      if (pendingTrace.isArc && pendingTrace.centerX !== undefined && pendingTrace.centerY !== undefined) {
        seg.centerX = pendingTrace.centerX;
        seg.centerY = pendingTrace.centerY;
        seg.clockwise = Boolean(pendingTrace.clockwise);
      }
      traces.push(seg);
    }
    pendingTrace = null;
  };

  const flushPolyline = () => {
    if (!inPolyline) return;
    if (activeLayerFeature && conductorSet.has(activeLayerFeature) && !isNegativePolarity() && polySteps.length >= 2) {
      const w = polyWidthMm > 0 ? polyWidthMm : 0.2;
      for (let i = 1; i < polySteps.length; i++) {
        const a = polySteps[i - 1];
        const b = polySteps[i];
        const len = b.isArc
          ? arcLengthMm(a.x, a.y, b.x, b.y, b.cx, b.cy, b.cw)
          : Math.hypot(b.x - a.x, b.y - a.y);
        if (len <= 1e-6) continue;
        const seg: IpcTraceSegment = {
          layerName: activeLayerFeature,
          net: activeSetNet,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          widthMm: w,
          lengthMm: len,
          isArc: b.isArc,
        };
        if (b.isArc) {
          seg.centerX = b.cx;
          seg.centerY = b.cy;
          seg.clockwise = b.cw;
        }
        traces.push(seg);
      }
    }
    inPolyline = false;
    polySteps = [];
    polyWidthMm = 0;
  };

  const flushPad = () => {
    if (!inPad) return;
    if (padHasLoc) {
      let shape = (padPrimRef ? stdPrims.get(padPrimRef) : undefined) ?? padInlineShape ?? undefined;
      if (!shape && padStackDefRef) { const def=padStackDefs.get(padStackDefRef); const ref=def?.byLayer.get(padLayerRef||activeLayerFeature||'')||def?.firstRef||''; shape=ref?stdPrims.get(ref):undefined; }
      const baseW = shape?.widthMm ?? (padInlineWidth || padInlineDia || 0.4);
      const baseH = shape?.heightMm ?? (padInlineHeight || padInlineDia || 0.4);
      const dia = shape?.diameterMm ?? (padInlineDia || Math.max(baseW, baseH));
      // Pad Location is in the enclosing Features/Group frame; its own
      // Xform orients the primitive. Total linear = frame * R(rot) * M.
      const center = applyAffine(padParentAffine, padX, padY);
      const totalLinear = composeAffine(
        padParentAffine,
        affineFromLocRotMirror(0, 0, padRotDeg, padMirror),
      );
      const off = shape ? applyAffineLinear(totalLinear, shape.offsetXMm, shape.offsetYMm) : {x:0,y:0};
      const padMirrored = affineDet(totalLinear) < 0;
      // Untransformed pads keep their raw rotation (e.g. 360) verbatim;
      // transformed/mirrored pads report the top-view axis angle.
      const padRotOut = isIdentityAffine(padParentAffine) && !padMirror
        ? padRotDeg
        : normalizeDeg((Math.atan2(totalLinear.b, totalLinear.a) * 180) / Math.PI);
      const targetLayer = padLayerRef || activeLayerFeature || '';
      const net = inPadStackNet !== null ? inPadStackNet : activeSetNet;
      const span = targetLayer ? drillLayerSpans.get(targetLayer) : undefined;
      const entry: IpcPadFeature = {
        layerName: targetLayer,
        net,
        x: center.x + off.x,
        y: center.y + off.y,
        widthMm: baseW,
        heightMm: baseH,
        diameterMm: dia,
        ...(padRotOut ? { rotationDeg: padRotOut } : {}),
        ...(padMirrored ? { mirror: true } : {}),
        ...(span ? { fromLayer: span.fromLayer, toLayer: span.toLayer } : {}),
        ...(padCompRef ? { componentRef: padCompRef } : {}),
        ...(padPin ? { pin: padPin } : {}),
        ...(activeSetPadUsage ? { padUsage: activeSetPadUsage } : {}),
        ...(shape ? { shapeKind: shape.shapeKind } : {}),
        ...(padStackDefRef ? { padStackDefRef } : {}),
      };
      if (!shape && (padPrimRef || padStackDefRef)) deferredPads.push({entry,primRef:padPrimRef,padStackRef:padStackDefRef,baseX:center.x,baseY:center.y,linear:totalLinear});
      if (inPadStackNet !== null) {
        padStackLayerPads.push(entry);
      }
      // Some exporters (e.g. Cadence) emit vias as Pad features with
      // padUsage="VIA" on dedicated pad layers (top_pads_i, ...) with no
      // Hole/PadStack at all — keep those pads even off conductor layers
      // so via-to-net attribution survives.
      if (!targetLayer || conductorSet.has(targetLayer) || activeSetPadUsage.toUpperCase() === 'VIA') {
        pads.push(entry);
      }
      // Drill layers whose features are Pad elements (no Hole): each pad
      // is a drill hit with the layer's declared span.
      if (targetLayer && drillLayerSpans.has(targetLayer)) {
        holes.push({
          name: '', net, x: center.x, y: center.y, diameterMm: dia, padDiameterMm: null,
          platingStatus: 'VIA', ...drillLayerSpans.get(targetLayer),
        });
      }
      if (net && padCompRef) {
        addNetPin(net, padCompRef, padPin);
      }
    }
    inPad = false;
    padLayerRef = '';
    padHasLoc = false;
    padPrimRef = '';
    padCompRef = '';
    padPin = '';
    padRotDeg = 0;
    padMirror = false;
    padParentAffine = IDENTITY_AFFINE;
    padInlineWidth = 0;
    padInlineHeight = 0;
    padInlineDia = 0;
    padInlineShape = null;
    padStackDefRef = '';
  };

  const flushPadStack = () => {
    if (inPadStackNet === null) return;
    for (const h of padStackHoles) {
      // Find largest matching conductor pad diameter at same hole XY
      let bestPadDia: number | null = null;
      for (const p of padStackLayerPads) {
        if (p.layerName && !conductorSet.has(p.layerName)) continue;
        if (Math.hypot(p.x - h.x, p.y - h.y) <= 0.05) {
          if (bestPadDia === null || p.diameterMm > bestPadDia) {
            bestPadDia = p.diameterMm;
          }
        }
      }
      h.padDiameterMm = bestPadDia;
      holes.push(h);
    }
    inPadStackNet = null;
    padStackHoles = [];
    padStackLayerPads = [];
  };

  const expandPackageBounds = (x: number, y: number) => {
    if (!curPackage || !packageOutlineTarget || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const key = packageOutlineTarget === 'assembly' ? 'assemblyBoundsMm' : 'outlineBoundsMm';
    const bounds = curPackage[key];
    if (!bounds) {
      curPackage[key] = { minX: x, minY: y, maxX: x, maxY: y };
    } else {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
  };

  const finalizeOpenTag = (rawName: string, attrText: string, selfClosing: boolean) => {
    const name = rawName.toLowerCase();
    const attrs = attrText.trim() ? parseAttrs(attrText) : {};
    const addPrimShape = (shape: PrimitiveSize) => {
      if (dictEntryStack.length) {
        const shapes=dictEntryStack[dictEntryStack.length-1].shapes;
        if (shapes.length===1 && shapes[0].provisional && !shape.provisional) shapes[0]=shape; else shapes.push(shape);
      }
      else if (inPad && (!padInlineShape || (padInlineShape.provisional && !shape.provisional))) { padInlineShape = shape; padInlineWidth=shape.widthMm; padInlineHeight=shape.heightMm; padInlineDia=shape.diameterMm; }
    };
    const primUnit = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;

    if (name === 'dictionarylinedesc') {
      dictLineUnit = parseUnit(attrs.units, globalUnit);
    } else if (name === 'dictionarystandard' || name === 'dictionaryuser') {
      dictStdUnit = parseUnit(attrs.units, globalUnit);
      dictPrimUnit = dictStdUnit;
    } else if (name === 'entrylinedesc') {
      entryLineId = attrs.id || null;
    } else if (name === 'entrystandard' || name === 'entryuser') {
      entryStdId = attrs.id || null;
      if (entryStdId) dictEntryStack.push({id:entryStdId,unit:dictPrimUnit,shapes:[]});
    } else if (name === 'linedesc') {
      const w = unitToMm(num(attrs.lineWidth, 0), entryLineId ? dictLineUnit : globalUnit);
      if (Number.isFinite(w) && w > 0) {
        if (entryLineId) lineWidths.set(entryLineId, w);
        if (pendingTrace) pendingTrace.widthMm = w;
        if (inPolyline) polyWidthMm = w;
      }
    } else if (name === 'linedescrefs' || name === 'linedescref') {
      const w = attrs.id ? lineWidths.get(attrs.id) : undefined;
      if (w && w > 0) {
        if (pendingTrace) pendingTrace.widthMm = w;
        if (inPolyline) polyWidthMm = w;
      }
    } else if (name === 'thermal' || name === 'donut') {
      const outer = unitToMm(num(attrs.outerDiameter, 0), primUnit);
      const hasPrimary = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].shapes.length>0 : Boolean(padInlineShape);
      // Thermal relief / donut hole geometry must never overwrite the pad
      // primitive; only use outer diameter when it is the sole shape.
      if (outer > 0 && !hasPrimary && suppressPrimStack.length===0) addPrimShape({...prim(outer, outer, name==='donut' ? 'annulus' : 'round'),provisional:true});
      if (!selfClosing) suppressPrimStack.push(name);
    } else if (suppressPrimStack.length > 0 && ['circle','rectcenter','rectround','rectcham','oval','contour','hexagon','triangle','diamond','butterfly','moire'].includes(name)) {
      // nested relief/hole shape: ignore
    } else if (name === 'circle') {
      const d = unitToMm(num(attrs.diameter, 0), primUnit);
      if (d > 0) addPrimShape(prim(d, d, 'round'));
    } else if (name === 'rectcenter' || name === 'rectround' || name === 'rectcham' || name === 'oval') {
      const w = unitToMm(num(attrs.width, 0), primUnit);
      const h = unitToMm(num(attrs.height, 0), primUnit);
      if (w > 0 && h > 0) addPrimShape(prim(w, h, name==='oval' ? 'oval' : 'rect'));
    } else if (name === 'contour') {
      if (dictEntryStack.length || inPad) { contourPts = []; contourCutoutDepth = 0; }
    } else if (name === 'cutout' && contourPts) {
      contourCutoutDepth++;
    } else if (['hexagon','triangle','diamond','butterfly','moire','butterfly','moire'].includes(name)) {
      const w = unitToMm(num(attrs.width, num(attrs.outerDiameter, num(attrs.diameter, 0))), primUnit);
      const h = unitToMm(num(attrs.height, num(attrs.outerDiameter, num(attrs.diameter, 0))), primUnit);
      if (w > 0 && h > 0) addPrimShape(prim(w, h, 'polygon'));
    } else if (name === 'layer') {
      const layerName = attrs.name || '';
      const fn = (attrs.layerFunction || '').toUpperCase();
      const side = (attrs.side || '').toUpperCase();
      if (layerName) {
        layerSides[layerName] = side || 'INTERNAL';
        currentDrillLayer = fn === 'DRILL' ? layerName : null;
        if (
          isCopperLayerFunction(fn) &&
          !dielectricMaterialLayers.has(layerName)
        ) {
          if (!conductorSet.has(layerName)) {
            conductorSet.add(layerName);
            conductorLayers.push(layerName);
          }
        }
      }
    } else if (name === 'step') {
      currentStep = { name: attrs.name || `step-${steps.length + 1}`, componentCount: 0 };
      steps.push(currentStep);
    } else if (name === 'profile') {
      inProfile = true;
      profileStarted = false;
      curProfilePts = [];
    } else if (name === 'package') {
      inPackage = true;
      packageDepth++;
      if (packageDepth === 1) {
        const hRaw = num(attrs.height, NaN);
        curPackage = {
          name: attrs.name || '',
          type: attrs.type || undefined,
          heightMm: Number.isFinite(hRaw) ? unitToMm(hRaw, globalUnit) : null,
          pinOne: attrs.pinOne || undefined,
          pinOneOrientation: attrs.pinOneOrientation || undefined,
          outlineBoundsMm: null,
          assemblyBoundsMm: null,
          pins: [],
        };
        inAssemblyDrawing = false;
        packageOutlineDepth = 0;
        packageOutlineTarget = null;
        curPackagePin = null;
        curPackagePinPrimRef = '';
      }
    } else if (inPackage && name === 'assemblydrawing') {
      inAssemblyDrawing = true;
    } else if (inPackage && name === 'outline') {
      packageOutlineDepth++;
      if (packageOutlineDepth === 1) {
        packageOutlineTarget = inAssemblyDrawing ? 'assembly' : 'outline';
      }
    } else if (inPackage && name === 'pin') {
      curPackagePin = {
        number: attrs.number || attrs.name || '',
        name: attrs.name || undefined,
        type: attrs.type || undefined,
        x: 0,
        y: 0,
      };
      curPackagePinPrimRef = '';
    } else if (name === 'component') {
      inComponent = true;
      const layerRef = attrs.layerRef || '';
      const sideRaw = (layerSides[layerRef] || layerRef).toUpperCase();
      const side: 'TOP' | 'BOTTOM' | 'OTHER' = sideRaw.includes('TOP') || sideRaw.includes('F.')
        ? 'TOP'
        : sideRaw.includes('BOT') || sideRaw.includes('B.')
          ? 'BOTTOM'
          : 'OTHER';
      const hRaw = num(attrs.height, NaN);
      compParentAffine = curAffine();
      compLocX = unitToMm(num(attrs.x, 0), globalUnit);
      compLocY = unitToMm(num(attrs.y, 0), globalUnit);
      compRotDeg = num(attrs.rotation, 0);
      compMirror = parseMirrorAttr(attrs.mirror);
      curComp = {
        refDes: attrs.refDes || '',
        part: attrs.part || '',
        packageRef: attrs.packageRef || '',
        layerRef,
        side,
        mountType: (attrs.mountType || 'SMT').toUpperCase(),
        heightMm: Number.isFinite(hRaw) ? unitToMm(hRaw, globalUnit) : null,
        x: 0,
        y: 0,
        rotationDeg: 0,
      };
    } else if (name === 'padstackdef') {
      curPadStackDef = {name:attrs.name||'',byLayer:new Map(),firstRef:'',holeDiaMm:0};
    } else if (name === 'padstackpaddef') {
      curPadStackPadLayer = attrs.layerRef || '';
      curPadStackPadUse = (attrs.padUse || 'REGULAR').toUpperCase();
    } else if (name === 'padstackholedef') {
      if (curPadStackDef) curPadStackDef.holeDiaMm = unitToMm(num(attrs.diameter,0), globalUnit);
    } else if (name === 'padstack') {
      inPadStackNet = attrs.net ?? '';
      padStackHoles = [];
      padStackLayerPads = [];
    } else if (name === 'layerfeature') {
      layerFeatureStack.push({ name: activeLayerFeature, negative: layerFeatureNegative });
      activeLayerFeature = attrs.layerRef || null;
      activeSetNet = '';
      activeSetPadUsage = '';
      layerFeatureNegative = String(attrs.polarity || '').toUpperCase() === 'NEGATIVE';
      activeSetNegative = false;
    } else if (name === 'set') {
      setStack.push({ net: activeSetNet, padUsage: activeSetPadUsage, negative: activeSetNegative });
      activeSetNet = attrs.net ?? '';
      activeSetPadUsage = attrs.padUsage ?? '';
      activeSetNegative = String(attrs.polarity || '').toUpperCase() === 'NEGATIVE';
    } else if (name === 'features' || name === 'group') {
      // Child <Location>/<Xform> refine this frame before its geometry;
      // x/y/rotation/mirror attributes are accepted as the same fields.
      const frame: XformFrame = {
        kind: name,
        parent: curAffine(),
        parentNegative: featuresNegative,
        locX: unitToMm(num(attrs.x, 0), globalUnit),
        locY: unitToMm(num(attrs.y, 0), globalUnit),
        rotDeg: num(attrs.rotation, 0),
        mirror: parseMirrorAttr(attrs.mirror),
        negativeOwn: String(attrs.polarity || '').toUpperCase() === 'NEGATIVE',
        affine: IDENTITY_AFFINE,
      };
      xformStack.push(frame);
      recomputeFrame(frame);
    } else if (name === 'pad' || name === 'layerpad') {
      inPad = true;
      padLayerRef = attrs.layerRef || '';
      padX = 0;
      padY = 0;
      padHasLoc = false;
      padPrimRef = '';
      padCompRef = '';
      padPin = '';
      padRotDeg = num(attrs.rotation, 0);
      padMirror = parseMirrorAttr(attrs.mirror);
      padParentAffine = curAffine();
      if (attrs.x !== undefined || attrs.y !== undefined) {
        padX = unitToMm(num(attrs.x, 0), globalUnit);
        padY = unitToMm(num(attrs.y, 0), globalUnit);
        padHasLoc = true;
      }
      padInlineWidth = 0;
      padInlineHeight = 0;
      padInlineDia = 0;
      padInlineShape = null;
      padStackDefRef = attrs.padstackDefRef || attrs.padStackDefRef || '';
    } else if (name === 'hole' || name === 'layerhole') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      const d = unitToMm(num(attrs.diameter, 0), globalUnit);
      if (Number.isFinite(d) && d > 0) {
        // x/y may arrive via a child <Location> instead of attributes.
        const holePt = Number.isFinite(x) && Number.isFinite(y)
          ? applyAffine(curAffine(), x, y)
          : { x: NaN, y: NaN };
        curHole = {
          name: attrs.name || '',
          net: inPadStackNet !== null ? inPadStackNet : activeSetNet,
          x: holePt.x,
          y: holePt.y,
          diameterMm: d,
          padDiameterMm: null,
          platingStatus: (attrs.platingStatus || 'VIA').toUpperCase(),
          ...(activeLayerFeature && drillLayerSpans.has(activeLayerFeature)
            ? drillLayerSpans.get(activeLayerFeature)
            : {}),
        };
      } else {
        curHole = null;
      }
    } else if (name === 'span') {
      if (curHole) {
        curHole.fromLayer = attrs.fromLayer || undefined;
        curHole.toLayer = attrs.toLayer || undefined;
      } else if (currentDrillLayer && attrs.fromLayer && attrs.toLayer) {
        drillLayerSpans.set(currentDrillLayer, { fromLayer: attrs.fromLayer, toLayer: attrs.toLayer });
      }
    } else if (name === 'standardprimitiveref' || name === 'userprimitiveref') {
      if (curPadStackDef && attrs.id && curPadStackPadUse==='REGULAR') {
        if (curPadStackPadLayer) curPadStackDef.byLayer.set(curPadStackPadLayer, attrs.id);
        if (!curPadStackDef.firstRef) curPadStackDef.firstRef = attrs.id;
      }
      if (inPad && attrs.id) padPrimRef = attrs.id;
      if (curPackagePin && attrs.id) curPackagePinPrimRef = attrs.id;
    } else if (name === 'pinref') {
      if (inPad) {
        padCompRef = attrs.componentRef || '';
        padPin = attrs.pin || '';
      }
    } else if (name === 'xform') {
      // Only a direct child Xform places its parent: Xforms nested in
      // dictionary polygons, package outlines, holes, etc. must not leak
      // into the enclosing Features/Group frame.
      const parent = stack[stack.length - 1];
      const hasRot = attrs.rotation !== undefined;
      const hasMirror = attrs.mirror !== undefined;
      const hasLoc = attrs.x !== undefined || attrs.y !== undefined;
      if (inComponent && curComp && parent === 'component') {
        if (hasRot) compRotDeg = num(attrs.rotation, 0);
        if (hasMirror) compMirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          compLocX = unitToMm(num(attrs.x, 0), globalUnit);
          compLocY = unitToMm(num(attrs.y, 0), globalUnit);
        }
      } else if (inPad && (parent === 'pad' || parent === 'layerpad')) {
        if (hasRot) padRotDeg = num(attrs.rotation, 0);
        if (hasMirror) padMirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          padX = unitToMm(num(attrs.x, 0), globalUnit);
          padY = unitToMm(num(attrs.y, 0), globalUnit);
          padHasLoc = true;
        }
      } else if ((parent === 'features' || parent === 'group') && xformStack.length > 0) {
        const frame = xformStack[xformStack.length - 1];
        if (hasRot) frame.rotDeg = num(attrs.rotation, 0);
        if (hasMirror) frame.mirror = parseMirrorAttr(attrs.mirror);
        if (hasLoc) {
          frame.locX = unitToMm(num(attrs.x, 0), globalUnit);
          frame.locY = unitToMm(num(attrs.y, 0), globalUnit);
        }
        recomputeFrame(frame);
      }
    } else if (name === 'location') {
      const x = unitToMm(num(attrs.x, 0), globalUnit);
      const y = unitToMm(num(attrs.y, 0), globalUnit);
      if (curPackagePin) {
        curPackagePin.x = x;
        curPackagePin.y = y;
      } else if (inComponent && curComp) {
        compLocX = x;
        compLocY = y;
      } else if (inPad) {
        padX = x;
        padY = y;
        padHasLoc = true;
      } else if (curHole) {
        const holePt = applyAffine(curAffine(), x, y);
        curHole.x = holePt.x;
        curHole.y = holePt.y;
      } else if (
        (stack[stack.length - 1] === 'features' || stack[stack.length - 1] === 'group') &&
        xformStack.length > 0
      ) {
        const frame = xformStack[xformStack.length - 1];
        frame.locX = x;
        frame.locY = y;
        recomputeFrame(frame);
      }
    } else if (name === 'line') {
      if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        const t = curAffine();
        const sp = applyAffine(t, unitToMm(num(attrs.startX, NaN), globalUnit), unitToMm(num(attrs.startY, NaN), globalUnit));
        const ep = applyAffine(t, unitToMm(num(attrs.endX, NaN), globalUnit), unitToMm(num(attrs.endY, NaN), globalUnit));
        const sx = sp.x; const sy = sp.y; const ex = ep.x; const ey = ep.y;
        if ([sx, sy, ex, ey].every(Number.isFinite)) {
          const len = Math.hypot(ex - sx, ey - sy);
          if (len > 1e-6) {
            pendingTrace = { x1: sx, y1: sy, x2: ex, y2: ey, isArc: false, lengthMm: len, widthMm: 0 };
          }
        }
      }
    } else if (name === 'arc') {
      if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        const t = curAffine();
        const sp = applyAffine(t, unitToMm(num(attrs.startX, NaN), globalUnit), unitToMm(num(attrs.startY, NaN), globalUnit));
        const ep = applyAffine(t, unitToMm(num(attrs.endX, NaN), globalUnit), unitToMm(num(attrs.endY, NaN), globalUnit));
        const cp = applyAffine(t, unitToMm(num(attrs.centerX, NaN), globalUnit), unitToMm(num(attrs.centerY, NaN), globalUnit));
        const sx = sp.x; const sy = sp.y; const ex = ep.x; const ey = ep.y;
        const cx = cp.x; const cy = cp.y;
        // Mirroring reverses arc handedness.
        const cw = (String(attrs.clockwise || '').toLowerCase() === 'true') !== (affineDet(t) < 0);
        if ([sx, sy, ex, ey, cx, cy].every(Number.isFinite)) {
          const len = arcLengthMm(sx, sy, ex, ey, cx, cy, cw);
          if (len > 1e-6) {
            pendingTrace = {
              x1: sx,
              y1: sy,
              x2: ex,
              y2: ey,
              isArc: true,
              lengthMm: len,
              widthMm: 0,
              centerX: cx,
              centerY: cy,
              clockwise: cw,
            };
          }
        }
      }
    } else if (name === 'polyline') {
      if (inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        inPolyline = true;
        polySteps = [];
        polyWidthMm = 0;
      }
    } else if (name === 'polygon') {
      if (!inProfile && inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        inCopperPolygon = true;
        copperPolyPts = [];
      }
    } else if (name === 'cutout') {
      if (!inProfile && inFeatures && !inPackage && activeLayerFeature && conductorSet.has(activeLayerFeature)) {
        inCutout = true;
        cutoutPts = [];
      }
    } else if (name === 'polybegin') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          contourPts.push({x:unitToMm(num(attrs.x,0),u),y:unitToMm(num(attrs.y,0),u)});
        } else if (inProfile && !profileStarted) {
          curProfilePts = [applyAffine(curAffine(), x, y)];
        } else if (inPolyline) {
          const pt = applyAffine(curAffine(), x, y);
          polySteps = [{ x: pt.x, y: pt.y, isArc: false, cx: 0, cy: 0, cw: false }];
        } else if (inCopperPolygon) {
          copperPolyPts = [applyAffine(curAffine(), x, y)];
        } else if (inCutout) {
          cutoutPts = [applyAffine(curAffine(), x, y)];
        }
      }
    } else if (name === 'polystepsegment') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          contourPts.push({x:unitToMm(num(attrs.x,0),u),y:unitToMm(num(attrs.y,0),u)});
        } else if (inProfile && !profileStarted) {
          curProfilePts.push(applyAffine(curAffine(), x, y));
        } else if (inPolyline) {
          const pt = applyAffine(curAffine(), x, y);
          polySteps.push({ x: pt.x, y: pt.y, isArc: false, cx: 0, cy: 0, cw: false });
        } else if (inCopperPolygon) {
          copperPolyPts.push(applyAffine(curAffine(), x, y));
        } else if (inCutout) {
          cutoutPts.push(applyAffine(curAffine(), x, y));
        }
      }
    } else if (name === 'polystepcurve') {
      const x = unitToMm(num(attrs.x, NaN), globalUnit);
      const y = unitToMm(num(attrs.y, NaN), globalUnit);
      const cx = unitToMm(num(attrs.centerX, x), globalUnit);
      const cy = unitToMm(num(attrs.centerY, y), globalUnit);
      const cw = String(attrs.clockwise || '').toLowerCase() === 'true';
      if (Number.isFinite(x) && Number.isFinite(y)) {
        expandPackageBounds(x, y);
        if (contourPts && contourCutoutDepth===0) {
          const u = dictEntryStack.length ? dictEntryStack[dictEntryStack.length-1].unit : globalUnit;
          appendArcPoints(contourPts, unitToMm(num(attrs.x,0),u), unitToMm(num(attrs.y,0),u), unitToMm(num(attrs.centerX,0),u), unitToMm(num(attrs.centerY,0),u), cw);
        } else if (inProfile && !profileStarted) {
          curProfilePts.push(applyAffine(curAffine(), x, y));
        } else if (inPolyline || inCopperPolygon || inCutout) {
          const t = curAffine();
          const pt = applyAffine(t, x, y);
          const cp = applyAffine(t, cx, cy);
          const cwOut = cw !== (affineDet(t) < 0);
          if (inPolyline) {
            polySteps.push({ x: pt.x, y: pt.y, isArc: true, cx: cp.x, cy: cp.y, cw: cwOut });
          } else if (inCopperPolygon) {
            appendArcPoints(copperPolyPts, pt.x, pt.y, cp.x, cp.y, cwOut);
          } else {
            appendArcPoints(cutoutPts, pt.x, pt.y, cp.x, cp.y, cwOut);
          }
        }
      }
    }

    if (selfClosing) {
      finalizeCloseTag(name);
    } else {
      stack.push(name);
    }
  };

  const finalizeCloseTag = (rawName: string) => {
    const name = rawName.toLowerCase();
    if (name === 'entrylinedesc') {
      entryLineId = null;
    } else if (name === 'thermal' || name === 'donut') {
      if (suppressPrimStack[suppressPrimStack.length-1]===name) suppressPrimStack.pop();
    } else if (name === 'cutout' && contourPts && contourCutoutDepth>0) {
      contourCutoutDepth--;
    } else if (name === 'contour' && contourPts) {
      const pts=contourPts; contourPts=null; contourCutoutDepth=0;
      if (pts.length>=2) {
        let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
        for(const q of pts){minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x);minY=Math.min(minY,q.y);maxY=Math.max(maxY,q.y);}
        if (maxX>minX && maxY>minY) {
          const shape=prim(maxX-minX,maxY-minY,'polygon',(minX+maxX)/2,(minY+maxY)/2);
          if (dictEntryStack.length) dictEntryStack[dictEntryStack.length-1].shapes.push(shape);
          else if (inPad && !padInlineShape) {padInlineShape=shape;padInlineWidth=shape.widthMm;padInlineHeight=shape.heightMm;padInlineDia=shape.diameterMm;}
        }
      }
    } else if (name === 'padstackdef') {
      if (curPadStackDef?.name) padStackDefs.set(curPadStackDef.name,curPadStackDef);
      curPadStackDef=null; curPadStackPadLayer='';
    } else if (name === 'padstackpaddef') {
      curPadStackPadLayer='';
    } else if (name === 'entrystandard' || name === 'entryuser') {
      const entry=dictEntryStack.pop();
      const shape=entry?unionPrims(entry.shapes):undefined;
      if (entry && shape) stdPrims.set(entry.id,shape);
      entryStdId = dictEntryStack.length?dictEntryStack[dictEntryStack.length-1].id:null;
    } else if (name === 'polygon' && inProfile && !profileStarted && curProfilePts.length >= 3) {
      profileOutline.push(...curProfilePts);
      profileStarted = true;
    } else if (name === 'polygon' && inCopperPolygon) {
      if (activeLayerFeature && conductorSet.has(activeLayerFeature) && copperPolyPts.length >= 3) {
        polygons.push({
          layerName: activeLayerFeature,
          net: activeSetNet,
          points: copperPolyPts,
          ...(inCutout || isNegativePolarity() ? { isHole: true } : {}),
        });
      }
      inCopperPolygon = false;
      copperPolyPts = [];
    } else if (name === 'cutout' && inCutout) {
      if (activeLayerFeature && conductorSet.has(activeLayerFeature) && cutoutPts.length >= 3) {
        polygons.push({
          layerName: activeLayerFeature,
          net: activeSetNet,
          points: cutoutPts,
          isHole: true,
        });
      }
      inCutout = false;
      cutoutPts = [];
    } else if (name === 'step') {
      currentStep = null;
    } else if (name === 'profile') {
      inProfile = false;
    } else if (name === 'assemblydrawing') {
      inAssemblyDrawing = false;
    } else if (name === 'outline' && inPackage) {
      packageOutlineDepth = Math.max(0, packageOutlineDepth - 1);
      if (packageOutlineDepth === 0) packageOutlineTarget = null;
    } else if (name === 'pin' && curPackage && curPackagePin) {
      const prim = curPackagePinPrimRef ? stdPrims.get(curPackagePinPrimRef) : undefined;
      if (prim) {
        curPackagePin.widthMm = prim.widthMm;
        curPackagePin.heightMm = prim.heightMm;
      }
      curPackage.pins.push(curPackagePin);
      curPackagePin = null;
      curPackagePinPrimRef = '';
    } else if (name === 'package') {
      packageDepth = Math.max(0, packageDepth - 1);
      if (packageDepth === 0) {
        if (curPackage?.name) packages.push(curPackage);
        curPackage = null;
        inPackage = false;
        inAssemblyDrawing = false;
        packageOutlineDepth = 0;
        packageOutlineTarget = null;
        curPackagePin = null;
        curPackagePinPrimRef = '';
      }
    } else if (name === 'component') {
      if (inComponent && curComp && curComp.refDes) {
        const pt = applyAffine(compParentAffine, compLocX, compLocY);
        curComp.x = pt.x;
        curComp.y = pt.y;
        // Total linear = frame * R(rot) * M. Decompose back to the IPC
        // convention R(rotationDeg) * M(mirror): an outer rotation adds
        // to rotationDeg, an outer mirror flips its sign and toggles
        // mirror. A component's own mirror (bottom side) keeps its raw
        // rotation, matching downstream side/mirror handling.
        const total = composeAffine(
          compParentAffine,
          affineFromLocRotMirror(0, 0, compRotDeg, compMirror),
        );
        const mirrored = affineDet(total) < 0;
        curComp.rotationDeg = isIdentityAffine(compParentAffine)
          ? compRotDeg
          : normalizeDeg(
              (Math.atan2(mirrored ? -total.b : total.b, mirrored ? -total.a : total.a) * 180) /
                Math.PI,
            );
        if (mirrored) {
          curComp.mirror = true;
          if (curComp.side === 'OTHER') curComp.side = 'BOTTOM';
        }
        components.push(curComp);
        if (currentStep) currentStep.componentCount++;
      }
      inComponent = false;
      curComp = null;
      compLocX = 0;
      compLocY = 0;
      compRotDeg = 0;
      compMirror = false;
      compParentAffine = IDENTITY_AFFINE;
    } else if (name === 'pad' || name === 'layerpad') {
      flushPad();
    } else if (name === 'hole' || name === 'layerhole') {
      if (curHole && Number.isFinite(curHole.x) && Number.isFinite(curHole.y)) {
        if (inPadStackNet !== null) padStackHoles.push(curHole);
        else holes.push(curHole);
      }
      curHole = null;
    } else if (name === 'padstack') {
      flushPadStack();
    } else if (name === 'line' || name === 'arc') {
      flushTrace();
    } else if (name === 'polyline') {
      flushPolyline();
    } else if (name === 'features' || name === 'group') {
      flushTrace();
      flushPolyline();
      // Restore the parent frame (accumulated transform and polarity).
      for (let i = xformStack.length - 1; i >= 0; i--) {
        if (xformStack[i].kind === name) {
          xformStack.length = i;
          break;
        }
      }
      syncXformState();
    } else if (name === 'set') {
      flushTrace();
      flushPolyline();
      const prev = setStack.pop();
      activeSetNet = prev ? prev.net : '';
      activeSetPadUsage = prev ? prev.padUsage : '';
      activeSetNegative = prev ? prev.negative : false;
    } else if (name === 'layerfeature') {
      flushTrace();
      flushPolyline();
      const prev = layerFeatureStack.pop();
      activeLayerFeature = prev ? prev.name : null;
      layerFeatureNegative = prev ? prev.negative : false;
      if (layerFeatureStack.length === 0) {
        activeSetNet = '';
        activeSetPadUsage = '';
        activeSetNegative = false;
      }
    }
  };

  forEachXmlToken(input, (token) => {
    if (token.isClose) {
      finalizeCloseTag(token.localName);
      const low = token.localName.toLowerCase();
      if (stack.length && stack[stack.length - 1] === low) stack.pop();
    } else {
      finalizeOpenTag(token.localName, token.rawAttrs, token.selfClosing);
    }
  });

  for (const d of deferredPads) {
    let ref=d.primRef && stdPrims.has(d.primRef) ? d.primRef : '';
    if (!ref && d.padStackRef) {
      const def=padStackDefs.get(d.padStackRef);
      ref=def?.byLayer.get(d.entry.layerName) || def?.firstRef || '';
    }
    const shape=ref?stdPrims.get(ref):undefined;
    if (shape) {
      const off=applyAffineLinear(d.linear,shape.offsetXMm,shape.offsetYMm);
      d.entry.x=d.baseX+off.x; d.entry.y=d.baseY+off.y;
      d.entry.widthMm=shape.widthMm; d.entry.heightMm=shape.heightMm;
      d.entry.diameterMm=shape.diameterMm; d.entry.shapeKind=shape.shapeKind;
      for (const h of holes) if (Math.hypot(h.x-d.baseX,h.y-d.baseY)<=0.05) {
        if (h.padDiameterMm===null || h.padDiameterMm<shape.diameterMm) h.padDiameterMm=shape.diameterMm;
        if (drillLayerSpans.has(d.entry.layerName)) h.diameterMm=shape.diameterMm;
      }
    }
  }
  // Fallback: match standalone `<Hole>`s to co-located conductor pads when padDiameterMm is missing
  if (holes.some((h) => h.padDiameterMm === null) && pads.length > 0) {
    const padBuckets = new Map<string, IpcPadFeature[]>();
    for (const p of pads) {
      const key = `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}`;
      const list = padBuckets.get(key) ?? [];
      list.push(p);
      padBuckets.set(key, list);
    }
    for (const h of holes) {
      if (h.padDiameterMm !== null) continue;
      const bx = Math.round(h.x * 10);
      const by = Math.round(h.y * 10);
      let best: number | null = null;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = padBuckets.get(`${bx + dx}:${by + dy}`);
          if (!list) continue;
          for (const p of list) {
            if (Math.hypot(p.x - h.x, p.y - h.y) <= 0.08) {
              if (best === null || p.diameterMm > best) best = p.diameterMm;
            }
          }
        }
      }
      if (best !== null) h.padDiameterMm = best;
    }
  }

  // Compute board bounds in mm from profile outline (or fallback to features/components)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  if (profileOutline.length > 0) {
    for (const pt of profileOutline) expand(pt.x, pt.y);
  } else {
    for (const t of traces) {
      expand(t.x1, t.y1);
      expand(t.x2, t.y2);
    }
    for (const p of pads) expand(p.x, p.y);
    for (const c of components) expand(c.x, c.y);
  }

  const netPins: Record<string, string[]> = {};
  for (const [net, set] of netPinsMap.entries()) {
    netPins[net] = [...set].sort();
  }

  return {
    unit: globalUnit,
    conductorLayers: orderConductorsByStackup(conductorLayers, preScan.stackupOrder),
    layerSides,
    profileOutline,
    boardBoundsMm: Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null,
    traces,
    polygons,
    steps,
    pads,
    holes,
    components,
    packages,
    netPins,
  };
}
