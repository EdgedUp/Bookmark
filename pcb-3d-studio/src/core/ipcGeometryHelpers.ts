/**
 * Pure math, affine transform, arc sampling, primitive sizing, and layer
 * pre-scan helpers for the IPC-2581 geometry parser.
 *
 * Extracted verbatim from ipcGeometryParser.ts to keep the main token
 * walker focused and easier to maintain.
 */
import { isCopperLayerFunction } from './layerFunction';
import {
  forEachXmlToken,
  parseXmlAttrs as parseAttrs,
  type XmlTokenStream,
} from './ipcXmlScanner';
import type { IpcPadShapeKind, IpcPoint2D } from './ipcGeometryParser';

export function num(v: string | undefined, fallback = NaN): number {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export interface PrimitiveSize {
  widthMm: number;
  heightMm: number;
  diameterMm: number;
  shapeKind: IpcPadShapeKind;
  offsetXMm: number;
  offsetYMm: number;
  provisional?: boolean;
}
export function prim(w:number,h:number,kind:IpcPadShapeKind,ox=0,oy=0):PrimitiveSize{
  return {widthMm:w,heightMm:h,diameterMm:Math.max(w,h),shapeKind:kind,offsetXMm:ox,offsetYMm:oy};
}
export function unionPrims(shapes:PrimitiveSize[]):PrimitiveSize|undefined{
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
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }
export const IDENTITY_AFFINE: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function isIdentityAffine(t: Affine): boolean {
  return Math.abs(t.a - 1) <= 1e-12 && Math.abs(t.b) <= 1e-12 &&
    Math.abs(t.c) <= 1e-12 && Math.abs(t.d - 1) <= 1e-12 &&
    Math.abs(t.e) <= 1e-12 && Math.abs(t.f) <= 1e-12;
}
export function affineFromLocRotMirror(x: number, y: number, deg: number, mirror: boolean): Affine {
  if (!x && !y && !deg && !mirror) return IDENTITY_AFFINE;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const sn = Math.sin(rad);
  // R(deg) * M, M = diag(-1, 1) when mirrored.
  return mirror
    ? { a: -c, b: -sn, c: -sn, d: c, e: x, f: y }
    : { a: c, b: sn, c: -sn, d: c, e: x, f: y };
}
export function composeAffine(outer: Affine, inner: Affine): Affine {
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
export function applyAffine(t: Affine, x: number, y: number): IpcPoint2D {
  if (isIdentityAffine(t)) return { x, y };
  return { x: t.a * x + t.c * y + t.e, y: t.b * x + t.d * y + t.f };
}
export function applyAffineLinear(t: Affine, x: number, y: number): IpcPoint2D {
  if (isIdentityAffine(t)) return { x, y };
  return { x: t.a * x + t.c * y, y: t.b * x + t.d * y };
}
export function affineDet(t: Affine): number {
  return t.a * t.d - t.b * t.c;
}
export function normalizeDeg(deg: number): number {
  const n = ((deg % 360) + 360) % 360;
  return n === 360 ? 0 : n + 0; // +0 folds -0
}
export function parseMirrorAttr(v: string | undefined): boolean {
  const t = String(v ?? '').trim().toLowerCase();
  return t === 'true' || t === '1' || t === 'yes';
}

export function arcLengthMm(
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

export function appendArcPoints(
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
export interface LayerPreScan {
  vetoed: Set<string>;
  stackupOrder: string[];
  layerDecls: Map<string, { fn: string; side: string }>;
  drillSpans: Map<string, { fromLayer: string; toLayer: string }>;
  keepoutLayers: Set<string>;
}

export function layerPreScan(input: string | XmlTokenStream): LayerPreScan {
  const vetoed = new Set<string>();
  // No early-out: layer declarations / drill spans / keepout layers are
  // needed even when declared after the Step that uses them, and even
  // without a Stackup. The token stream is shared in production, so this
  // is an iteration, not a re-scan.
  const layerDecls = new Map<string, { fn: string; side: string }>();
  const stackupEntries = new Map<string, { materials: string[]; specRefs: string[] }>();
  const specHints = new Map<string, string>();
  const layersWithCopperFeatures = new Set<string>();
  // First <Stackup> only (mirrors ipcStackupParser): entries in document
  // order with their sequence attribute, for conductor ordering.
  const stackupEntriesOrdered: Array<{ ref: string; sequence: number | null; idx: number }> = [];
  const layerGroups = new Map<string, string[]>();
  const drillSpans = new Map<string, { fromLayer: string; toLayer: string }>();
  let currentLayerDecl: string | null = null;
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
      } else if (name === 'layer') {
        currentLayerDecl = null;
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
      currentLayerDecl = !token.selfClosing && attrs.name ? attrs.name : null;
    } else if (name === 'span' && currentLayerDecl) {
      const attrs = parseAttrs(token.rawAttrs);
      const decl = layerDecls.get(currentLayerDecl);
      if (decl && decl.fn === 'DRILL' && attrs.fromLayer && attrs.toLayer) {
        drillSpans.set(currentLayerDecl, { fromLayer: attrs.fromLayer, toLayer: attrs.toLayer });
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
  const keepoutLayers = new Set<string>();
  for (const [layerName, decl] of layerDecls) {
    const fnNorm = decl.fn.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const nameNorm = layerName.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (fnNorm.includes('KEEPOUT') ||
        (!isCopperLayerFunction(decl.fn) && nameNorm.includes('KEEPOUT'))) {
      keepoutLayers.add(layerName);
    }
  }
  return { vetoed, stackupOrder, layerDecls, drillSpans, keepoutLayers };
}

/**
 * Order declared conductors by stackup sequence, not <Layer> declaration
 * order (exporters commonly declare TOP,BOTTOM,INNER... while the stackup
 * interleaves inners between them; span slicing depends on true order).
 * Conductors absent from the stackup keep their declaration neighbourhood:
 * ranked between the nearest stackup-known neighbours in declaration
 * order, or just outside them at the ends.
 */
export function orderConductorsByStackup(declared: string[], stackupOrder: string[]): string[] {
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

