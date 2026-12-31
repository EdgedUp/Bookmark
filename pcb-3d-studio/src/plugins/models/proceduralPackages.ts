import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import {
  registerModelLoader,
  type ModelComponent,
  type ModelGeometry,
  type ModelLoader,
  type ModelPart,
  type ModelSource,
} from '@boardui/viewer';
import { isAbortError, yieldToMain } from '../../utils/asyncTask';
import {
  createManagedWorker,
  isFileProtocol,
  type ManagedWorkerClient,
  type WorkerLike,
} from '../../utils/managedWorker';
import {
  packageSpecKey,
  resolvePackageSpec,
  usableOutlinePolygon,
  type PackageFamily,
  type PackagePinPosition,
  type PackageSpec,
} from './packageSpec';
import {
  LruCache,
  estimateGeometryBytes,
  type LruCacheStats,
} from '../performance/geometryCache';
import { packageResolveInputKey } from './footprintSignature';

export type { PackageFamily, PackageSpec };
export type ProceduralPackageSpec = PackageSpec;
export type ModelQualityPreset = 'auto' | 'high' | 'balanced' | 'performance';
export type ResolvedModelQuality = Exclude<ModelQualityPreset, 'auto'>;
export function resolveModelQuality(preset: ModelQualityPreset, componentCount: number, uniqueSpecs = 0): ResolvedModelQuality {
  if (preset !== 'auto') return preset;
  if (componentCount >= 2500 || uniqueSpecs >= 250) return 'performance';
  if (componentCount >= 801 || uniqueSpecs >= 100) return 'balanced';
  return 'high';
}
function qualitySegments(quality: ResolvedModelQuality, high: number): number {
  if (quality === 'high') return high;
  if (quality === 'balanced') return Math.max(6, Math.ceil(high * 0.65));
  return Math.max(5, Math.ceil(high * 0.4));
}
function samplePoints<T>(points: readonly T[], quality: ResolvedModelQuality, balancedCap: number, performanceCap: number): T[] {
  const cap = quality === 'high' ? Infinity : quality === 'balanced' ? balancedCap : performanceCap;
  if (points.length <= cap) return [...points];
  const stride = Math.ceil(points.length / cap);
  return points.filter((_, i) => i % stride === 0);
}

/**
 * Perimeter-preserving sampler for large BGA/CGA/LGA arrays. Keeps all pins
 * when within the quality cap; otherwise always preserves the outer two
 * rows/columns (visible from side/isometric angles) and uniformly selects
 * interior pins without 1D modulo row-striping.
 */
export function sampleArrayPoints(
  points: readonly PackagePinPosition[],
  quality: ResolvedModelQuality,
  balancedCap: number,
  performanceCap: number,
  pitchMm: number,
): PackagePinPosition[] {
  const cap = quality === 'high' ? Infinity : quality === 'balanced' ? balancedCap : performanceCap;
  if (points.length <= cap) return [...points];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.xMm < minX) minX = p.xMm;
    if (p.xMm > maxX) maxX = p.xMm;
    if (p.yMm < minY) minY = p.yMm;
    if (p.yMm > maxY) maxY = p.yMm;
  }
  const margin = Math.max(0.05, pitchMm) * 1.6;
  const perimeter: PackagePinPosition[] = [];
  const interior: PackagePinPosition[] = [];
  for (const p of points) {
    const onEdge =
      p.xMm <= minX + margin ||
      p.xMm >= maxX - margin ||
      p.yMm <= minY + margin ||
      p.yMm >= maxY - margin;
    if (onEdge) perimeter.push(p);
    else interior.push(p);
  }
  if (perimeter.length >= cap) {
    const picked: PackagePinPosition[] = [];
    for (let k = 0; k < cap; k++) {
      picked.push(perimeter[Math.floor((k * perimeter.length) / cap)]);
    }
    return picked;
  }
  const remaining = cap - perimeter.length;
  const pickedInterior: PackagePinPosition[] = [];
  for (let k = 0; k < remaining && k < interior.length; k++) {
    pickedInterior.push(interior[Math.floor((k * interior.length) / remaining)]);
  }
  return [...perimeter, ...pickedInterior];
}

/**
 * Resolves the signed diode axis direction (+1 or -1) for the cathode band
 * using explicit IPC pad labels (`K`/`C`/`CATHODE`/`NEG`), falling back to
 * `spec.pinOne` (pin 1 is cathode on JEDEC/IPC MELF diodes), then `+1`.
 */
function resolveCathodeSign(spec: PackageSpec, alongX: boolean): 1 | -1 {
  const flip: 1 | -1 = spec.polarityFlipped ? -1 : 1;
  const cathodePad = spec.pinPositions?.find((p) => {
    const label = String(p.number ?? '').trim().toUpperCase();
    return label === 'K' || label === 'C' || label === 'CATHODE' || label === 'NEG' || label === '-';
  });
  if (cathodePad) {
    const coord = alongX ? cathodePad.xMm : cathodePad.yMm;
    if (Math.abs(coord) > 1e-4) return ((coord >= 0 ? 1 : -1) * flip) as 1 | -1;
  }
  if (spec.pinOne) {
    const coord = alongX ? spec.pinOne.x : spec.pinOne.y;
    if (Math.abs(coord) > 0.05) return ((coord >= 0 ? 1 : -1) * flip) as 1 | -1;
  }
  return flip;
}

const classifyPackageCache = new Map<string, PackageSpec>();
const CLASSIFY_PACKAGE_CACHE_MAX = 512;

export function classifyPackage(
  packageName: string,
  partName: string,
  refDes: string,
  pinCount: number,
  footprintHintMm?: { x: number; y: number; z?: number },
): PackageSpec {
  const input = {
    packageName,
    partName,
    refDes,
    pinCount,
    placeholderMm: footprintHintMm,
  };
  const key = packageResolveInputKey(input);
  const cached = classifyPackageCache.get(key);
  if (cached) return cached;
  const spec = resolvePackageSpec(input);
  if (classifyPackageCache.size >= CLASSIFY_PACKAGE_CACHE_MAX) {
    // FIFO eviction: unique-package count is normally far below the cap.
    const oldest = classifyPackageCache.keys().next().value;
    if (oldest !== undefined) classifyPackageCache.delete(oldest);
  }
  classifyPackageCache.set(key, spec);
  return spec;
}

function mergeGeometries(geos: BufferGeometry[]): BufferGeometry {
  const prepared = geos.map((raw) => {
    const geometry = raw.clone();
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    raw.dispose();
    return geometry;
  });
  let allIndexed = true;
  let totalVerts = 0;
  let totalIndices = 0;
  for (const geometry of prepared) {
    const count = geometry.getAttribute('position').count;
    totalVerts += count;
    const idx = geometry.getIndex();
    if (idx) totalIndices += idx.count;
    else allIndexed = false;
  }
  if (allIndexed && totalIndices > 0) {
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const indices = totalVerts <= 65535
      ? new Uint16Array(totalIndices)
      : new Uint32Array(totalIndices);
    let vertOffset = 0;
    let indexOffset = 0;
    for (const geometry of prepared) {
      const pos = geometry.getAttribute('position');
      const norm = geometry.getAttribute('normal');
      const idx = geometry.getIndex()!;
      for (let i = 0; i < pos.count; i++) {
        const target = (vertOffset + i) * 3;
        positions[target] = pos.getX(i);
        positions[target + 1] = pos.getY(i);
        positions[target + 2] = pos.getZ(i);
        normals[target] = norm.getX(i);
        normals[target + 1] = norm.getY(i);
        normals[target + 2] = norm.getZ(i);
      }
      for (let i = 0; i < idx.count; i++) {
        indices[indexOffset + i] = idx.getX(i) + vertOffset;
      }
      vertOffset += pos.count;
      indexOffset += idx.count;
      geometry.dispose();
    }
    const merged = new BufferGeometry();
    merged.setAttribute('position', new BufferAttribute(positions, 3));
    merged.setAttribute('normal', new BufferAttribute(normals, 3));
    merged.setIndex(new BufferAttribute(indices, 1));
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }
  const nonIndexed = prepared.map((geometry) => {
    if (!geometry.index) return geometry;
    const expanded = geometry.toNonIndexed();
    geometry.dispose();
    return expanded;
  });
  let nonIndexedVerts = 0;
  for (const geometry of nonIndexed) nonIndexedVerts += geometry.getAttribute('position').count;
  const positions = new Float32Array(nonIndexedVerts * 3);
  const normals = new Float32Array(nonIndexedVerts * 3);
  let offset = 0;
  for (const geometry of nonIndexed) {
    const pos = geometry.getAttribute('position');
    const norm = geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const target = (offset + i) * 3;
      positions[target] = pos.getX(i);
      positions[target + 1] = pos.getY(i);
      positions[target + 2] = pos.getZ(i);
      normals[target] = norm.getX(i);
      normals[target + 1] = norm.getY(i);
      normals[target + 2] = norm.getZ(i);
    }
    offset += pos.count;
    geometry.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function mm(value: number): number {
  return value * 0.001;
}

function createExtrudedBody(widthM: number, depthM: number, heightM: number, bevelM: number, quality: ResolvedModelQuality = 'high'): BufferGeometry {
  // ExtrudeGeometry bevel expands outward by bevelSize; shrink the shape
  // so the finished body matches the requested dimensions exactly.
  const hw = Math.max(widthM / 2 - bevelM, widthM * 0.3);
  const hd = Math.max(depthM / 2 - bevelM, depthM * 0.3);
  const radius = Math.min(hw, hd) * 0.08;
  const shape = new Shape();
  shape.moveTo(-hw + radius, -hd);
  shape.lineTo(hw - radius, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + radius);
  shape.lineTo(hw, hd - radius);
  shape.quadraticCurveTo(hw, hd, hw - radius, hd);
  shape.lineTo(-hw + radius, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - radius);
  shape.lineTo(-hw, -hd + radius);
  shape.quadraticCurveTo(-hw, -hd, -hw + radius, -hd);
  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(heightM - bevelM * 2, heightM * 0.5),
    bevelEnabled: bevelM > 0,
    bevelSegments: 1,
    curveSegments: quality === 'performance' ? 1 : quality === 'balanced' ? 2 : 3,
    steps: 1,
    bevelSize: bevelM,
    bevelThickness: bevelM,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bevelM, 0);
  geometry.computeBoundingBox();
  if (geometry.boundingBox) geometry.translate(0, -geometry.boundingBox.min.y, 0);
  return geometry;
}

/** Rectangular body with molded-package draft: the top face is inset. */
function createTaperedBody(
  widthM: number,
  depthM: number,
  heightM: number,
  insetM: number,
): BufferGeometry {
  const hw = widthM / 2;
  const hd = depthM / 2;
  const tw = Math.max(hw * 0.55, hw - insetM);
  const td = Math.max(hd * 0.55, hd - insetM);
  const bottom: Array<[number, number, number]> = [
    [-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd],
  ];
  const top: Array<[number, number, number]> = [
    [-tw, heightM, -td], [tw, heightM, -td], [tw, heightM, td], [-tw, heightM, td],
  ];
  const vertices: number[] = [];
  const quad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => {
    vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  quad(bottom[0], bottom[1], bottom[2], bottom[3]);
  quad(top[3], top[2], top[1], top[0]);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    quad(bottom[next], bottom[i], top[i], top[next]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Extrude the IPC <Package><Outline> polygon as the body when it
 * plausibly is the body (usableOutlinePolygon rejects courtyards).
 * Shape Y maps to -Z after rotateX(-PI/2), matching package-local
 * Y-toward-footprint-top; extrusion depth becomes +Y height. */
function createOutlineBody(
  spec: PackageSpec,
  heightMm: number,
): BufferGeometry | null {
  const ring = usableOutlinePolygon(spec);
  if (!ring) return null;
  const shape = new Shape();
  ring.forEach((pt, i) => {
    const x = mm(pt.x);
    const y = mm(pt.y);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: mm(Math.max(0.05, heightMm)),
    bevelEnabled: false,
    steps: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  if (geometry.boundingBox) geometry.translate(0, -geometry.boundingBox.min.y, 0);
  return geometry;
}

function createGullWingLead(
  leadLengthM: number,
  widthM: number,
  heightM: number,
  thicknessM: number,
): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, heightM);
  shape.lineTo(leadLengthM * 0.35, heightM);
  shape.lineTo(leadLengthM * 0.65, thicknessM);
  shape.lineTo(leadLengthM, thicknessM);
  shape.lineTo(leadLengthM, 0);
  shape.lineTo(leadLengthM * 0.55, 0);
  shape.lineTo(leadLengthM * 0.25, heightM - thicknessM);
  shape.lineTo(0, heightM - thicknessM);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: widthM, bevelEnabled: false });
  geometry.translate(0, 0, -widthM / 2);
  return geometry;
}

/** Installed flatpack lead: shoulder, bend, and solder foot ending at pad toe. */
function createFormedFlatLead(
  leadLengthM: number,
  widthM: number,
  heightM: number,
  thicknessM: number,
  quality: ResolvedModelQuality = 'high',
): BufferGeometry {
  const shoulder = Math.min(leadLengthM * 0.32, mm(0.45));
  const footStart = Math.max(shoulder + mm(0.12), leadLengthM * 0.58);
  const shape = new Shape();
  shape.moveTo(0, heightM);
  shape.lineTo(shoulder, heightM);
  shape.quadraticCurveTo(footStart, heightM * 0.72, footStart + mm(0.08), thicknessM);
  shape.lineTo(leadLengthM, thicknessM);
  shape.lineTo(leadLengthM, 0);
  shape.lineTo(footStart - mm(0.04), 0);
  shape.quadraticCurveTo(shoulder, heightM * 0.45, 0, heightM - thicknessM);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: widthM, bevelEnabled: false, curveSegments: quality === 'performance' ? 2 : quality === 'balanced' ? 4 : 12 });
  geometry.translate(0, 0, -widthM / 2);
  return geometry;
}

type Side = 'left' | 'right' | 'bottom' | 'top';

function generatedPerimeterPoints(spec: PackageSpec): PackagePinPosition[] {
  const sides = spec.pinSides;
  const quad = spec.family.includes('qfp') || (spec.family === 'qfn' && spec.subtype !== 'DFN' && spec.pinCount > 3) || spec.family === 'plcc' || spec.family === 'lcc';
  const usableSides = sides && (!quad || sides.every((c) => c > 0)) ? sides : undefined;
  const counts: [number, number, number, number] = usableSides
    ? usableSides
    : quad
      ? (() => {
          const base = Math.floor(spec.pinCount / 4);
          const remainder = spec.pinCount % 4;
          return [base + (remainder > 0 ? 1 : 0), base + (remainder > 1 ? 1 : 0), base, base + (remainder > 2 ? 1 : 0)];
        })()
      : [Math.ceil(spec.pinCount / 2), Math.floor(spec.pinCount / 2), 0, 0];
  const points: PackagePinPosition[] = [];
  let number = 1;
  const addSide = (side: Side, count: number) => {
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spec.pitchMm;
      const spanX = spec.leadSpanXmm ?? spec.bodyXmm + (spec.leadLengthMm ?? 1) * 2;
      const spanY = spec.leadSpanYmm ?? spec.bodyYmm + (spec.leadLengthMm ?? 1) * 2;
      const point =
        side === 'left' ? { xMm: -spanX / 2, yMm: offset } :
        side === 'right' ? { xMm: spanX / 2, yMm: offset } :
        side === 'bottom' ? { xMm: offset, yMm: -spanY / 2 } :
        { xMm: offset, yMm: spanY / 2 };
      points.push({ number: String(number++), ...point });
    }
  };
  addSide('left', counts[0]);
  addSide('bottom', counts[2]);
  addSide('right', counts[1]);
  addSide('top', counts[3]);
  return points;
}

function sideForPoint(spec: PackageSpec, point: PackagePinPosition): Side {
  // A point outside the body belongs to the side it extends beyond; using
  // normalized coordinates avoids choosing a short side for rectangular ICs.
  const normalizedX = Math.abs(point.xMm) / Math.max(spec.bodyXmm / 2, 0.01);
  const normalizedY = Math.abs(point.yMm) / Math.max(spec.bodyYmm / 2, 0.01);
  if (normalizedX >= normalizedY) return point.xMm < 0 ? 'left' : 'right';
  return point.yMm < 0 ? 'bottom' : 'top';
}

function addPerimeterLeads(
  spec: PackageSpec,
  metalGeos: BufferGeometry[],
  liftMm: number,
  quality: ResolvedModelQuality = 'high',
): void {
  const quadFamily = spec.family.includes('qfp') || spec.family === 'plcc' || spec.family === 'lcc';
  const actualSides = new Set((spec.pinPositions ?? []).map((point) => sideForPoint(spec, point)));
  const actualIncomplete = quadFamily && spec.pinCount >= 8 &&
    (!spec.pinPositions?.length || actualSides.size < 4 || spec.pinPositions.length < spec.pinCount * 0.8);
  const allPoints = actualIncomplete
    ? generatedPerimeterPoints(spec)
    : spec.pinPositions?.length ? spec.pinPositions : generatedPerimeterPoints(spec);
  const points = samplePoints(allPoints, quality, 256, 128);
  const leadWidth = mm(spec.leadWidthMm ?? Math.min(0.4, spec.pitchMm * 0.45));
  const thickness = mm(spec.leadThicknessMm ?? (spec.material === 'ceramic' ? 0.16 : 0.1));
  for (const point of points) {
    const side = sideForPoint(spec, point);
    const horizontal = side === 'left' || side === 'right';
    const padExtent = horizontal ? (point.widthMm ?? 0) : (point.heightMm ?? 0);
    const hasActualPad = Boolean(spec.pinPositions?.length && padExtent > 0);
    const toe = (horizontal ? Math.abs(point.xMm) : Math.abs(point.yMm)) +
      (hasActualPad ? padExtent / 2 - 0.01 : 0);
    const bodyEdge = (horizontal ? spec.bodyXmm : spec.bodyYmm) / 2;
    const lengthMm = Math.max(0.25, toe - bodyEdge + 0.04);
    const heightMm = liftMm + Math.min(spec.bodyZmm * 0.38, 0.85);
    let lead: BufferGeometry;
    if (spec.leadForm === 'formed-flat' || spec.leadForm === 'flat') {
      lead = createFormedFlatLead(mm(lengthMm), leadWidth, mm(heightMm), thickness, quality);
      const filletLen = mm(clamp(lengthMm * 0.24, 0.08, 0.28));
      const fillet = new BoxGeometry(filletLen, mm(0.06), leadWidth * 1.12);
      fillet.translate(mm(lengthMm) - filletLen * 0.5, mm(0.03), 0);
      lead = mergeGeometries([lead, fillet]);
    } else if (spec.leadForm === 'j-lead') {
      lead = createGullWingLead(mm(lengthMm * 0.72), leadWidth, mm(heightMm), thickness);
      const foot = new BoxGeometry(mm(lengthMm * 0.45), thickness, leadWidth);
      foot.translate(mm(lengthMm * 0.55), thickness / 2, 0);
      // Merge the J foot into the same local lead frame before rotation.
      lead = mergeGeometries([lead, foot]);
    } else if (spec.leadForm === 'castellated') {
      lead = new BoxGeometry(mm(0.22), mm(Math.min(spec.bodyZmm, 1.2)), leadWidth);
      lead.translate(mm(0.05), mm(Math.min(spec.bodyZmm, 1.2)) / 2, 0);
    } else if (spec.leadForm === 'no-lead') {
      lead = new BoxGeometry(mm(Math.max(0.3, lengthMm)), mm(0.18), leadWidth);
      lead.translate(mm(Math.max(0.3, lengthMm)) / 2 - mm(0.08), mm(0.09), 0);
    } else {
      lead = createGullWingLead(mm(lengthMm), leadWidth, mm(heightMm), thickness);
      const filletLen = mm(clamp(lengthMm * 0.24, 0.08, 0.28));
      const fillet = new BoxGeometry(filletLen, mm(0.05), leadWidth * 1.12);
      fillet.translate(mm(lengthMm) - filletLen * 0.5, mm(0.025), 0);
      lead = mergeGeometries([lead, fillet]);
    }

    if (side === 'left') {
      lead.rotateY(Math.PI);
      lead.translate(mm(-spec.bodyXmm / 2 + 0.04), 0, mm(-point.yMm));
    } else if (side === 'right') {
      lead.translate(mm(spec.bodyXmm / 2 - 0.04), 0, mm(-point.yMm));
    } else if (side === 'bottom') {
      // Package-local bottom is world +Z; rotate local +X outward to +Z.
      lead.rotateY(-Math.PI / 2);
      lead.translate(mm(point.xMm), 0, mm(spec.bodyYmm / 2 - 0.04));
    } else {
      lead.rotateY(Math.PI / 2);
      lead.translate(mm(point.xMm), 0, mm(-spec.bodyYmm / 2 + 0.04));
    }
    metalGeos.push(lead);
  }
}

function addPinOneMarker(
  spec: PackageSpec,
  accentGeos: BufferGeometry[],
  topMm: number,
  quality: ResolvedModelQuality = 'high',
): void {
  const radius = mm(clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.055, 0.12, 0.45));
  const marker = new CylinderGeometry(radius, radius, mm(0.035), qualitySegments(quality, 14));
  const flip = spec.polarityFlipped ? -1 : 1;
  const x = flip * (spec.pinOne?.x ?? -0.72) * spec.bodyXmm * 0.38;
  const y = flip * (spec.pinOne?.y ?? 0.72) * spec.bodyYmm * 0.38;
  marker.translate(mm(x), mm(topMm) + mm(0.018), mm(-y));
  accentGeos.push(marker);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Batch 2C: tall connector/header bodies (USB, RJ45, pin headers). */
export function isTallConnector(spec: PackageSpec): boolean {
  // Header-family bodies at/above the 2.6mm connector base height
  // (USB-C shells resolve to ~2.6-3.2mm; RJ45/headers taller).
  return spec.family === 'header' && spec.bodyZmm >= 2.5;
}

/** Port-like front face (USB/RJ45), not a narrow pin-header strip. */
export function hasConnectorPortFace(spec: PackageSpec): boolean {
  return isTallConnector(spec) && Math.min(spec.bodyXmm, spec.bodyYmm) >= 4;
}

/**
 * Edge-highlight geometry for a tall connector: EdgesGeometry
 * segments of the body box, baked into thin merged boxes (the
 * viewer merges model parts as meshes, so raw LineSegments cannot
 * ride a ModelPart). The EdgesGeometry and its source box are
 * disposed here; the returned geometry is owned by the caller and
 * disposed through the normal part/cache disposal path. Material
 * stays opaque with depthWrite on, so the viewer's X-Ray variant
 * (transparent + depthWrite off) applies uniformly.
 */
export function buildConnectorEdgeGeometry(
  spec: PackageSpec,
): BufferGeometry | null {
  if (!isTallConnector(spec)) return null;
  const width = mm(spec.bodyXmm);
  const depth = mm(spec.bodyYmm);
  const height = mm(spec.bodyZmm);
  const box = new BoxGeometry(width, height, depth);
  box.translate(0, height / 2, 0);
  const edges = new EdgesGeometry(box, 30);
  const pos = edges.getAttribute('position');
  const thickness = mm(clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.014, 0.04, 0.12));
  const segments: BufferGeometry[] = [];
  const from = new Vector3();
  const to = new Vector3();
  const mid = new Vector3();
  const dir = new Vector3();
  const xAxis = new Vector3(1, 0, 0);
  for (let i = 0; i + 1 < pos.count; i += 2) {
    from.fromBufferAttribute(pos, i);
    to.fromBufferAttribute(pos, i + 1);
    const length = from.distanceTo(to);
    if (length < 1e-7) continue;
    const seg = new BoxGeometry(length, thickness, thickness);
    dir.subVectors(to, from).normalize();
    seg.applyQuaternion(new Quaternion().setFromUnitVectors(xAxis, dir));
    mid.addVectors(from, to).multiplyScalar(0.5);
    seg.translate(mid.x, mid.y, mid.z);
    segments.push(seg);
  }
  edges.dispose();
  box.dispose();
  if (!segments.length) return null;
  const merged = mergeGeometries(segments);
  for (const seg of segments) seg.dispose();
  return merged;
}

function bodyMaterial(spec: PackageSpec): MeshStandardMaterial {
  if (isTallConnector(spec)) {
    // Gunmetal matte: dark connectors read as molded/metal shells,
    // not glossy black plastic, in both themes.
    return new MeshStandardMaterial({
      color: '#2f353d', roughness: 0.72, metalness: 0.35,
    });
  }
  if (spec.family === 'testpoint-loop') {
    return new MeshStandardMaterial({ color: '#d7dde6', roughness: 0.28, metalness: 0.85 });
  }
  if (spec.family === 'electrolytic') {
    return new MeshStandardMaterial({ color: '#b8c2cc', roughness: 0.3, metalness: 0.82 });
  }
  if (spec.family === 'thermistor') {
    return new MeshStandardMaterial({ color: '#1b1d22', roughness: 0.22, metalness: 0.06 });
  }
  if (spec.passiveKind === 'mlcc') {
    return new MeshStandardMaterial({ color: '#b7895c', roughness: 0.5, metalness: 0.02 });
  }
  if (spec.passiveKind === 'chip-resistor') {
    return new MeshStandardMaterial({ color: '#2b3440', roughness: 0.46, metalness: 0.04 });
  }
  if (spec.passiveKind === 'tantalum' || spec.material === 'tantalum') {
    return new MeshStandardMaterial({ color: '#242933', roughness: 0.52, metalness: 0.03 });
  }
  if (spec.passiveKind === 'inductor') {
    return new MeshStandardMaterial({ color: '#3a3f47', roughness: 0.62, metalness: 0.05 });
  }
  if (spec.passiveKind === 'melf') {
    return new MeshStandardMaterial({ color: '#b9483b', roughness: 0.38, metalness: 0.04 });
  }
  if (spec.passiveKind === 'diode') {
    return new MeshStandardMaterial({ color: '#1f2937', roughness: 0.48, metalness: 0.04 });
  }
  if (spec.material === 'ceramic') {
    return new MeshStandardMaterial({ color: '#dcd6c8', roughness: 0.46, metalness: 0.02 });
  }
  if (spec.family === 'chip') {
    return new MeshStandardMaterial({ color: '#8a6f4d', roughness: 0.5, metalness: 0.02 });
  }
  return new MeshStandardMaterial({ color: '#20242b', roughness: 0.58, metalness: 0.08 });
}

function metalMaterial(spec: PackageSpec): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: spec.material === 'ceramic' && spec.family !== 'chip' && spec.family !== 'lga' && spec.family !== 'cga'
      ? '#c9a227'
      : '#d4d8de',
    roughness: spec.material === 'ceramic' ? 0.34 : 0.3,
    metalness: 0.68,
  });
}

/**
 * Generates procedural package geometry in the boardui package frame:
 * Y-up, metres, resting at y=0, package-local X to the right and package
 * local Y toward the top of the footprint (hence negative Z here).
 */
export function buildProceduralPackageGeometry(spec: PackageSpec, quality: ResolvedModelQuality = 'high'): ModelGeometry {
  const bodyGeos: BufferGeometry[] = [];
  const metalGeos: BufferGeometry[] = [];
  const accentGeos: BufferGeometry[] = [];
  const lidGeos: BufferGeometry[] = [];
  const edgeGeos: BufferGeometry[] = [];
  const recessGeos: BufferGeometry[] = [];
  const indicatorGeos: BufferGeometry[] = [];
  const width = mm(spec.bodyXmm);
  const depth = mm(spec.bodyYmm);
  const height = mm(spec.bodyZmm);

  if (spec.family === 'testpoint') {
    // Layout pads only: no procedural body/disc is generated.
    return { parts: [] };
  } else if (spec.family === 'testpoint-loop') {
    // Keystone 5015: formed flat-wire loop. Two solder feet, slanted legs,
    // and a top bridge leave a real probe-eye opening (no solid body).
    const stockMm = spec.leadThicknessMm ?? 0.25;
    const stripMm = clamp(spec.bodyYmm * 0.75, 0.5, 0.9);
    const footMm = clamp(spec.bodyXmm * 0.24, 0.45, 0.75);
    const bridgeMm = clamp(spec.bodyXmm * 0.3, 0.5, 0.95);
    const halfL = spec.bodyXmm / 2;
    const halfB = bridgeMm / 2;
    const H = spec.bodyZmm;
    // Single formed-strip profile: flat feet, slanted legs, top bridge,
    // with a genuine open probe eye underneath the bridge.
    const shape = new Shape();
    const pts: Array<[number, number]> = [
      [-halfL, 0], [-halfL, stockMm], [-halfL + footMm, stockMm],
      [-halfB, H], [halfB, H], [halfL - footMm, stockMm],
      [halfL, stockMm], [halfL, 0], [halfL - footMm, 0],
      [Math.max(0.05, halfB - stockMm * 0.7), H - stockMm], [-Math.max(0.05, halfB - stockMm * 0.7), H - stockMm],
      [-halfL + footMm, 0],
    ];
    shape.moveTo(mm(pts[0][0]), mm(pts[0][1]));
    for (const [x, y] of pts.slice(1)) shape.lineTo(mm(x), mm(y));
    shape.closePath();
    const loop = new ExtrudeGeometry(shape, { depth: mm(stripMm), bevelEnabled: false });
    loop.translate(0, 0, -mm(stripMm) / 2);
    const geos: BufferGeometry[] = [loop];
    // Orient loop along the actual pad axis when IPC pads run along Y.
    const padPts = spec.pinPositions ?? [];
    if (padPts.length >= 2) {
      const xSpan = Math.max(...padPts.map((q) => q.xMm)) - Math.min(...padPts.map((q) => q.xMm));
      const ySpan = Math.max(...padPts.map((q) => q.yMm)) - Math.min(...padPts.map((q) => q.yMm));
      if (ySpan > xSpan) for (const g of geos) g.rotateY(Math.PI / 2);
    }
    metalGeos.push(...geos);
  } else if (spec.family === 'thermistor') {
    // Radial epoxy-coated teardrop NTC/PTC bead thermistor (e.g. 311P18 / STHMS2)
    // laid horizontally flat on the board: two leads solder vertically to the pads,
    // bend flat along the PCB, and enter the glossy black teardrop bead resting on y = 0
    // with its yellow dipped tip cap facing outward.
    const radialSegs = qualitySegments(quality, 18);
    const beadDiaMm = clamp(Math.min(spec.bodyXmm, spec.bodyYmm), 1.4, 5.0);
    const beadR = mm(beadDiaMm * 0.5);
    const beadLen = mm(clamp(beadDiaMm * 1.55, 2.2, 6.5));
    const leadRun = mm(clamp(spec.leadLengthMm ?? 2.0, 1.0, 4.5));
    const tipSplit = 0.72; // outer ~28% dipped yellow cap
    const beadCenterY = beadR; // rests flush on board surface (y = 0)

    // Pad centers in Three.js XZ plane
    const padPts = spec.pinPositions ?? [];
    let leadCoords: Array<[number, number]>;
    if (padPts.length >= 2) {
      leadCoords = padPts.slice(0, 2).map((p) => [mm(p.xMm), mm(-p.yMm)]);
    } else {
      const halfPitch = mm(clamp(spec.pitchMm > 0 ? spec.pitchMm * 0.5 : 1.27, 0.6, 3.0));
      leadCoords = [[-halfPitch, 0], [halfPitch, 0]];
    }
    const [p0x, p0z] = leadCoords[0];
    const [p1x, p1z] = leadCoords[1];
    const midX = (p0x + p1x) * 0.5;
    const midZ = (p0z + p1z) * 0.5;
    const spanLen = Math.hypot(p1x - p0x, p1z - p0z);
    const axisX = spanLen > 1e-6 ? (p1x - p0x) / spanLen : 1;
    const axisZ = spanLen > 1e-6 ? (p1z - p0z) / spanLen : 0;
    // Horizontal direction perpendicular to the pad pair line
    const perpX = -axisZ;
    const perpZ = axisX;
    const yaw = Math.atan2(perpX, perpZ);

    const neckX = midX + perpX * leadRun;
    const neckZ = midZ + perpZ * leadRun;

    // Lower glossy black teardrop body profile built along +Y, then laid flat along +Z
    const bodyProfile: Vector2[] = [
      new Vector2(beadR * 0.30, 0),
      new Vector2(beadR * 0.52, beadLen * 0.16),
      new Vector2(beadR * 0.88, beadLen * 0.38),
      new Vector2(beadR * 1.00, beadLen * 0.56),
      new Vector2(beadR * 0.88, beadLen * tipSplit),
    ];
    const bodyGeo = new LatheGeometry(bodyProfile, radialSegs);
    bodyGeo.rotateX(Math.PI / 2);
    bodyGeo.rotateY(yaw);
    bodyGeo.translate(neckX, beadCenterY, neckZ);
    bodyGeos.push(bodyGeo);

    // Outer yellow dipped tip cap (rounded dome meeting bodyProfile cleanly)
    const capProfile: Vector2[] = [
      new Vector2(beadR * 0.88, beadLen * (tipSplit - 0.01)),
      new Vector2(beadR * 0.76, beadLen * 0.84),
      new Vector2(beadR * 0.48, beadLen * 0.95),
      new Vector2(0, beadLen),
    ];
    const capGeo = new LatheGeometry(capProfile, radialSegs);
    capGeo.rotateX(Math.PI / 2);
    capGeo.rotateY(yaw);
    capGeo.translate(neckX, beadCenterY, neckZ);
    accentGeos.push(capGeo);

    // Helper to build a cylinder segment between two 3D points
    const leadRadius = mm(clamp((spec.leadWidthMm ?? 0.35) * 0.5, 0.12, 0.32));
    const leadSegs = qualitySegments(quality, 10);
    const addLeadSegment = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dy, dz);
      if (segLen <= 1e-6) return;
      const cyl = new CylinderGeometry(leadRadius, leadRadius, segLen, leadSegs);
      const pitchAngle = Math.acos(clamp(dy / segLen, -1, 1));
      if (Math.abs(pitchAngle) > 1e-4) {
        const segYaw = Math.atan2(dx, dz);
        cyl.rotateX(pitchAngle);
        cyl.rotateY(segYaw);
      }
      cyl.translate((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
      metalGeos.push(cyl);
    };

    // Route both leads from their pad centers vertically up to bendY, then horizontally into the bead neck
    const bendY = Math.min(beadCenterY, mm(0.42));
    const neckOffset = beadR * 0.16;
    const entryDist = leadRun + beadLen * 0.18;
    for (let i = 0; i < 2; i += 1) {
      const [lx, lz] = leadCoords[i];
      const sign = i === 0 ? -1 : 1;
      const entryX = midX + perpX * entryDist + axisX * (sign * neckOffset);
      const entryZ = midZ + perpZ * entryDist + axisZ * (sign * neckOffset);
      // Vertical solder riser at pad (reaches y = 0)
      addLeadSegment(lx, 0, lz, lx, bendY, lz);
      // Horizontal lead lying along the board into the teardrop neck
      addLeadSegment(lx, bendY, lz, entryX, beadCenterY, entryZ);
    }
  } else if (spec.family === 'chip' || spec.family === 'polarized-chip') {
    const alongX = spec.bodyXmm >= spec.bodyYmm;
    const lengthMm = alongX ? spec.bodyXmm : spec.bodyYmm;
    const widthMm = alongX ? spec.bodyYmm : spec.bodyXmm;
    if (spec.passiveKind === 'melf' && spec.subtype !== 'round-melf') {
      // Square-endcap hermetic glass MELF (MIL-PRF-19500 US / DIOMELF):
      // two rounded-corner square metal flanges standing proud of a
      // shouldered cylindrical glass body, with cathode & junction bands.
      const capMm = clamp(spec.leadLengthMm ?? lengthMm * 0.14, 0.32, lengthMm * 0.24);
      const barrelLenMm = Math.max(0.2, lengthMm - capMm * 1.9);
      const capBevelMm = clamp(Math.min(widthMm, spec.bodyZmm) * 0.03, 0.02, 0.08);
      const flangeCenterY = height / 2;
      for (const sign of [-1, 1]) {
        const cap = createExtrudedBody(mm(widthMm), height, mm(capMm), mm(capBevelMm), quality);
        // createExtrudedBody extrudes along +Y; rotate so the square flange face
        // sits perpendicular to the diode axis (X when alongX, Z otherwise).
        cap.rotateX(Math.PI / 2);
        cap.translate(0, flangeCenterY, -mm(capMm / 2));
        if (alongX) {
          cap.rotateY(Math.PI / 2);
          cap.translate(sign * mm(lengthMm / 2 - capMm / 2), 0, 0);
        } else {
          cap.translate(0, 0, -sign * mm(lengthMm / 2 - capMm / 2));
        }
        metalGeos.push(cap);
      }
      const radialSegs = qualitySegments(quality, 20);
      const barrelR = mm(Math.min(widthMm, spec.bodyZmm) * 0.39);
      const neckR = barrelR * 0.86;
      const halfBarrel = mm(barrelLenMm / 2);
      const shoulder = mm(Math.min(barrelLenMm * 0.14, 0.24));
      const latheProfile: Vector2[] = [
        new Vector2(0.00001, -halfBarrel),
        new Vector2(neckR, -halfBarrel),
        new Vector2(barrelR, -halfBarrel + shoulder),
        new Vector2(barrelR, halfBarrel - shoulder),
        new Vector2(neckR, halfBarrel),
        new Vector2(0.00001, halfBarrel),
      ];
      const barrel = new LatheGeometry(latheProfile, radialSegs);
      if (alongX) barrel.rotateZ(-Math.PI / 2);
      else barrel.rotateX(Math.PI / 2);
      barrel.translate(0, flangeCenterY, 0);
      bodyGeos.push(barrel);

      // Cathode polarity band near the cathode end + subtle glass-seal junction band.
      const cathodeSign = resolveCathodeSign(spec, alongX);
      const bandSpecs: Array<[number, number, number]> = [
        [cathodeSign * barrelLenMm * 0.24, Math.max(0.16, barrelLenMm * 0.08), 1.018],
        [-cathodeSign * barrelLenMm * 0.04, Math.max(0.14, barrelLenMm * 0.11), 1.012],
      ];
      for (const [offsetMm, bandWidthMm, radiusScale] of bandSpecs) {
        const band = new CylinderGeometry(
          barrelR * radiusScale,
          barrelR * radiusScale,
          mm(bandWidthMm),
          radialSegs,
        );
        if (alongX) {
          band.rotateZ(Math.PI / 2);
          band.translate(mm(offsetMm), flangeCenterY, 0);
        } else {
          band.rotateX(Math.PI / 2);
          band.translate(0, flangeCenterY, -mm(offsetMm));
        }
        accentGeos.push(band);
      }
    } else if (spec.passiveKind === 'melf') {
      const cathodeSign = resolveCathodeSign(spec, alongX);
      const radius = mm(Math.min(widthMm, spec.bodyZmm) / 2);
      const body = new CylinderGeometry(radius, radius, mm(lengthMm * 0.72), qualitySegments(quality, 20));
      body.rotateZ(alongX ? Math.PI / 2 : 0);
      if (!alongX) body.rotateX(Math.PI / 2);
      body.translate(0, radius, 0);
      bodyGeos.push(body);
      for (const sign of [-1, 1]) {
        const cap = new CylinderGeometry(radius * 1.01, radius * 1.01, mm(lengthMm * 0.16), qualitySegments(quality, 20));
        cap.rotateZ(alongX ? Math.PI / 2 : 0);
        if (!alongX) cap.rotateX(Math.PI / 2);
        if (alongX) cap.translate(sign * mm(lengthMm * 0.42), radius, 0);
        else cap.translate(0, radius, sign * mm(lengthMm * 0.42));
        metalGeos.push(cap);
      }
      const band = new CylinderGeometry(radius * 1.015, radius * 1.015, mm(0.18), qualitySegments(quality, 20));
      band.rotateZ(alongX ? Math.PI / 2 : 0);
      if (!alongX) band.rotateX(Math.PI / 2);
      if (alongX) band.translate(cathodeSign * mm(lengthMm * 0.28), radius, 0);
      else band.translate(0, radius, -cathodeSign * mm(lengthMm * 0.28));
      accentGeos.push(band);
    } else {
      // Solid chip: full-width center body with solid end terminations
      // slightly proud of the body. (The previous thin wrap-around shells
      // rendered as hollow frames with visible triangulation artifacts.)
      const terminationMm = clamp(spec.leadLengthMm ?? lengthMm * 0.22, 0.06, lengthMm * 0.38);
      const centerLengthMm = Math.max(0.08, lengthMm - terminationMm * 1.15);
      const center = createExtrudedBody(
        alongX ? mm(centerLengthMm) : width * 0.985,
        alongX ? depth * 0.985 : mm(centerLengthMm),
        height * 0.97,
        mm(clamp(Math.min(widthMm, spec.bodyZmm) * 0.05, 0.012, 0.07)),
        quality,
      );
      center.translate(0, mm(0.015), 0);
      bodyGeos.push(center);
      for (const sign of [-1, 1]) {
        const capLengthMm = terminationMm * 1.15;
        const cap = alongX
          ? new BoxGeometry(mm(capLengthMm), height, depth)
          : new BoxGeometry(width, height, mm(capLengthMm));
        if (alongX) cap.translate(sign * mm(lengthMm / 2 - capLengthMm / 2), height / 2, 0);
        else cap.translate(0, height / 2, -sign * mm(lengthMm / 2 - capLengthMm / 2));
        metalGeos.push(cap);
      }

      if (spec.passiveKind === 'chip-resistor') {
        const marking = alongX
          ? new BoxGeometry(mm(centerLengthMm * 0.52), mm(0.025), depth * 0.42)
          : new BoxGeometry(width * 0.42, mm(0.025), mm(centerLengthMm * 0.52));
        marking.translate(0, height * 0.955, 0);
        accentGeos.push(marking);
      }
      if (spec.polarized || spec.passiveKind === 'tantalum' || spec.passiveKind === 'diode') {
        const stripe = alongX
          ? new BoxGeometry(mm(Math.max(0.12, lengthMm * 0.075)), mm(0.04), depth * 0.97)
          : new BoxGeometry(width * 0.97, mm(0.04), mm(Math.max(0.12, lengthMm * 0.075)));
        if (alongX) stripe.translate(width * 0.31, height + mm(0.012), 0);
        else stripe.translate(0, height + mm(0.012), -depth * 0.31);
        accentGeos.push(stripe);
        if (spec.passiveKind === 'tantalum') {
          if (spec.subtype?.startsWith('CWR')) {
            // CWR molded tantalum: compliant L-shaped terminations wrap
            // under the body and extend slightly past each end; the anode
            // riser tab is visible at the polarity end.
            for (const sign of [-1, 1]) {
              const footLengthMm = clamp((spec.leadLengthMm ?? 0.76) * 0.9, 0.3, lengthMm * 0.3);
              const foot = alongX
                ? new BoxGeometry(mm(footLengthMm), mm(0.09), depth * 0.92)
                : new BoxGeometry(width * 0.92, mm(0.09), mm(footLengthMm));
              if (alongX) foot.translate(sign * mm(lengthMm / 2 - footLengthMm / 2 + 0.06), mm(0.045), 0);
              else foot.translate(0, mm(0.045), -sign * mm(lengthMm / 2 - footLengthMm / 2 + 0.06));
              metalGeos.push(foot);
            }
            const riser = alongX
              ? new BoxGeometry(mm(0.14), height * 0.5, depth * 0.55)
              : new BoxGeometry(width * 0.55, height * 0.5, mm(0.14));
            if (alongX) riser.translate(mm(lengthMm / 2 - 0.1), height * 0.62, 0);
            else riser.translate(0, height * 0.62, -mm(lengthMm / 2 - 0.1));
            metalGeos.push(riser);
          }
        }
      }
    }
  } else if (spec.family === 'bga' || spec.family === 'lga' || spec.family === 'cga') {
    const ballRadiusMm = clamp(spec.pitchMm * 0.34, 0.09, 0.32);
    const columnHeightMm = spec.columnHeightMm ?? 2.2;
    const ballHeightMm = spec.family === 'lga'
      ? 0.08
      : spec.family === 'cga'
        ? columnHeightMm
        : ballRadiusMm * 1.55;
    const lidHeightMm = spec.family === 'lga' || spec.family === 'cga' ? 0.18 : 0;
    const baseYmm = spec.family === 'cga' ? columnHeightMm : spec.family === 'bga' ? ballHeightMm * 0.55 : 0.04;
    const substrateHeightMm = spec.family === 'cga'
      ? Math.max(0.52, spec.bodyZmm - columnHeightMm - lidHeightMm)
      : spec.family === 'bga'
        ? Math.max(0.35, spec.bodyZmm - ballHeightMm * 0.55)
        : Math.max(0.25, spec.bodyZmm - lidHeightMm - 0.04);
    const body = createOutlineBody(spec, substrateHeightMm) ?? createTaperedBody(
      width,
      depth,
      mm(substrateHeightMm),
      mm(0.08),
    );
    body.translate(0, mm(baseYmm), 0);
    bodyGeos.push(body);
    let topSurfaceMm = baseYmm + substrateHeightMm;
    if (spec.family === 'lga' || spec.family === 'cga') {
      const lid = createExtrudedBody(
        width * 0.72,
        depth * 0.72,
        mm(lidHeightMm),
        mm(0.04),
        quality,
      );
      lid.translate(0, mm(topSurfaceMm), 0);
      lidGeos.push(lid);
      topSurfaceMm += lidHeightMm;
    }
    const profileSteps = quality === 'performance' ? 3 : quality === 'balanced' ? 4 : spec.pinCount > 256 ? 4 : spec.pinCount > 64 ? 5 : 6;
    const radialSegments = quality === 'performance' ? 5 : quality === 'balanced' ? 6 : spec.pinCount > 256 ? 5 : spec.pinCount > 64 ? 6 : 7;
    const profile: Vector2[] = [];
    for (let i = 0; i <= profileSteps; i++) {
      const angle = -Math.PI / 2 + (i / profileSteps) * Math.PI;
      profile.push(new Vector2(
        Math.max(0.00001, Math.cos(angle) * mm(ballRadiusMm)),
        Math.sin(angle) * mm(ballRadiusMm) + mm(ballRadiusMm),
      ));
    }
    const baseBall = new LatheGeometry(profile, radialSegments);
    const points = spec.pinPositions?.length
      ? spec.pinPositions
      : (() => {
          const cols = spec.cols ?? Math.ceil(Math.sqrt(spec.pinCount));
          const rows = spec.rows ?? Math.ceil(spec.pinCount / cols);
          const generated: PackagePinPosition[] = [];
          for (let row = 0; row < rows && generated.length < spec.pinCount; row++) {
            for (let col = 0; col < cols && generated.length < spec.pinCount; col++) {
              generated.push({
                number: String(generated.length + 1),
                xMm: (col - (cols - 1) / 2) * spec.pitchMm,
                yMm: ((rows - 1) / 2 - row) * spec.pitchMm,
              });
            }
          }
          return generated;
        })();
    if (spec.family === 'lga') {
      // Render every LGA land across high quality and standard/large arrays
      // (perimeter-preserving decimation only on extreme arrays).
      const landPoints = sampleArrayPoints(points, quality, 2048, 1024, spec.pitchMm);
      const landSize = mm(clamp(spec.pitchMm * 0.48, 0.18, 0.62));
      const baseLand = new BoxGeometry(landSize, mm(0.035), landSize);
      for (const point of landPoints) {
        const land = baseLand.clone();
        land.translate(mm(point.xMm), mm(0.018), mm(-point.yMm));
        metalGeos.push(land);
      }
      baseLand.dispose();
    } else if (spec.family === 'cga') {
      const columnRadius = mm((spec.columnDiameterMm ?? clamp(spec.pitchMm * 0.4, 0.16, 0.51)) / 2);
      // Columns are exposed 3D features visible around the perimeter; keep all
      // columns on real-world CCGAs (e.g. 728-pin) across every quality preset
      // while reusing single template CylinderGeometry instances.
      const columnPoints = sampleArrayPoints(points, quality, 2048, 1024, spec.pitchMm);
      const columnSegments = qualitySegments(quality, 7);
      const baseColumn = new CylinderGeometry(columnRadius, columnRadius, mm(ballHeightMm), columnSegments);
      const filletHeightMm = clamp(ballHeightMm * 0.11, 0.12, 0.24);
      const baseFillet = new CylinderGeometry(columnRadius * 1.04, columnRadius * 1.32, mm(filletHeightMm), columnSegments);
      for (const point of columnPoints) {
        const tx = mm(point.xMm);
        const tz = mm(-point.yMm);
        const column = baseColumn.clone();
        column.translate(tx, mm(ballHeightMm / 2), tz);
        metalGeos.push(column);
        const fillet = baseFillet.clone();
        fillet.translate(tx, mm(filletHeightMm / 2), tz);
        metalGeos.push(fillet);
      }
      baseColumn.dispose();
      baseFillet.dispose();
    } else {
      for (const point of sampleArrayPoints(points, quality, 2048, 1024, spec.pitchMm)) {
        const ball = baseBall.clone();
        ball.translate(mm(point.xMm), 0, mm(-point.yMm));
        metalGeos.push(ball);
      }
    }
    baseBall.dispose();
    addPinOneMarker(spec, accentGeos, Math.max(spec.bodyZmm, topSurfaceMm), quality);
  } else if (spec.family === 'ceramic-discrete') {
    // Hermetic ceramic discrete (SMD-0.2 U8/U8C, UB/UBC, UA/US): ceramic
    // base, seal ring, lid (ceramic or metal), bottom pads at IPC positions
    // or a standard generated layout.
    const lidHeightMm = clamp(spec.bodyZmm * 0.26, 0.25, 0.7);
    const sealHeightMm = clamp(spec.bodyZmm * 0.07, 0.08, 0.18);
    const baseHeightMm = Math.max(0.3, spec.bodyZmm - lidHeightMm - sealHeightMm);
    const base = createOutlineBody(spec, baseHeightMm) ?? createExtrudedBody(width, depth, mm(baseHeightMm), mm(0.03), quality);
    base.translate(0, mm(0.06), 0);
    bodyGeos.push(base);
    const seal = createExtrudedBody(
      Math.max(mm(0.5), width - mm(0.7)),
      Math.max(mm(0.5), depth - mm(0.7)),
      mm(sealHeightMm),
      mm(0.02),
      quality,
    );
    seal.translate(0, mm(0.06 + baseHeightMm), 0);
    accentGeos.push(seal);
    const lid = createExtrudedBody(
      Math.max(mm(0.5), width - mm(0.9)),
      Math.max(mm(0.5), depth - mm(0.9)),
      mm(lidHeightMm),
      mm(0.05),
      quality,
    );
    lid.translate(0, mm(0.06 + baseHeightMm + sealHeightMm), 0);
    lidGeos.push(lid);
    const pads: PackagePinPosition[] = spec.pinPositions?.length
      ? spec.pinPositions
      : spec.pinCount >= 4
        ? [
            { number: '1', xMm: -spec.bodyXmm * 0.3, yMm: spec.bodyYmm * 0.28, widthMm: 0.7, heightMm: 0.6 },
            { number: '2', xMm: spec.bodyXmm * 0.3, yMm: spec.bodyYmm * 0.28, widthMm: 0.7, heightMm: 0.6 },
            { number: '3', xMm: -spec.bodyXmm * 0.3, yMm: -spec.bodyYmm * 0.28, widthMm: 0.7, heightMm: 0.6 },
            { number: '4', xMm: spec.bodyXmm * 0.3, yMm: -spec.bodyYmm * 0.28, widthMm: 0.7, heightMm: 0.6 },
          ]
        : spec.pinCount === 3
          ? [
              { number: '1', xMm: -spec.bodyXmm * 0.28, yMm: 0, widthMm: spec.bodyXmm * 0.34, heightMm: spec.bodyYmm * 0.72 },
              { number: '2', xMm: spec.bodyXmm * 0.3, yMm: spec.bodyYmm * 0.24, widthMm: spec.bodyXmm * 0.26, heightMm: spec.bodyYmm * 0.34 },
              { number: '3', xMm: spec.bodyXmm * 0.3, yMm: -spec.bodyYmm * 0.24, widthMm: spec.bodyXmm * 0.26, heightMm: spec.bodyYmm * 0.34 },
            ]
          : [
              { number: '1', xMm: -spec.bodyXmm * 0.3, yMm: 0, widthMm: 0.8, heightMm: spec.bodyYmm * 0.8 },
              { number: '2', xMm: spec.bodyXmm * 0.3, yMm: 0, widthMm: 0.8, heightMm: spec.bodyYmm * 0.8 },
            ];
    for (const pad of pads) {
      const padGeo = new BoxGeometry(
        mm(clamp(pad.widthMm ?? 0.6, 0.25, spec.bodyXmm)),
        mm(0.07),
        mm(clamp(pad.heightMm ?? 0.6, 0.25, spec.bodyYmm)),
      );
      padGeo.translate(mm(pad.xMm), mm(0.035), mm(-pad.yMm));
      metalGeos.push(padGeo);
    }
    addPinOneMarker(spec, accentGeos, spec.bodyZmm + 0.06, quality);
  } else if (spec.family === 'ceramic-qfp' || spec.family === 'ceramic-flatpack' || spec.family === 'ceramic-dip' || spec.family === 'lcc') {
    const liftMm = spec.family === 'lcc' ? 0 : 0.12;
    const lidHeightMm = clamp(spec.bodyZmm * 0.2, 0.25, 0.45);
    const sealHeightMm = clamp(spec.bodyZmm * 0.14, 0.16, 0.35);
    const baseHeightMm = Math.max(0.35, spec.bodyZmm - lidHeightMm - sealHeightMm);
    const base = createOutlineBody(spec, baseHeightMm) ?? createExtrudedBody(width, depth, mm(baseHeightMm), mm(0.035), quality);
    base.translate(0, mm(liftMm), 0);
    bodyGeos.push(base);
    const seal = createExtrudedBody(
      Math.max(mm(0.5), width - mm(1.2)),
      Math.max(mm(0.5), depth - mm(1.2)),
      mm(sealHeightMm),
      mm(0.025),
      quality,
    );
    seal.translate(0, mm(liftMm + baseHeightMm), 0);
    accentGeos.push(seal);
    const lid = createExtrudedBody(
      Math.max(mm(0.5), width - mm(2.4)),
      Math.max(mm(0.5), depth - mm(2.0)),
      mm(lidHeightMm),
      mm(0.04),
      quality,
    );
    lid.translate(0, mm(liftMm + baseHeightMm + sealHeightMm), 0);
    lidGeos.push(lid);
    if (spec.family === 'ceramic-dip') {
      const perSide = Math.ceil(spec.pinCount / 2);
      for (const side of [-1, 1]) {
        for (let i = 0; i < perSide; i++) {
          const y = (i - (perSide - 1) / 2) * spec.pitchMm;
          const leg = createFormedFlatLead(mm(spec.leadLengthMm ?? 1.2), mm(spec.leadWidthMm ?? 0.4), mm(0.55), mm(spec.leadThicknessMm ?? 0.16), quality);
          if (side < 0) leg.rotateY(Math.PI);
          leg.translate(side * (width / 2 - mm(0.03)), 0, mm(-y));
          metalGeos.push(leg);
        }
      }
    } else {
      addPerimeterLeads(spec, metalGeos, liftMm, quality);
    }
    addPinOneMarker(spec, accentGeos, liftMm + spec.bodyZmm, quality);
  } else if (
    spec.family === 'qfp' ||
    spec.family === 'flatpack' ||
    spec.family === 'soic' ||
    spec.family === 'qfn' ||
    spec.family === 'plcc'
  ) {
    const liftMm = spec.family === 'qfn' ? 0 : 0.1;
    const body = createOutlineBody(spec, spec.bodyZmm) ??
      createTaperedBody(width, depth, height, mm(clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.045, 0.04, 0.28)));
    body.translate(0, mm(liftMm), 0);
    bodyGeos.push(body);
    addPerimeterLeads(spec, metalGeos, liftMm, quality);
    if (spec.exposedPadXmm && spec.exposedPadYmm && !spec.thermalPads?.length) {
      const pad = new BoxGeometry(mm(spec.exposedPadXmm), mm(0.08), mm(spec.exposedPadYmm));
      pad.translate(0, mm(0.04), 0);
      metalGeos.push(pad);
    }
    addPinOneMarker(spec, accentGeos, liftMm + spec.bodyZmm, quality);
  } else if (spec.family === 'dip') {
    const liftMm = 0.45;
    const body = createTaperedBody(width, depth, height, mm(0.18));
    body.translate(0, mm(liftMm), 0);
    bodyGeos.push(body);
    const perSide = Math.ceil(spec.pinCount / 2);
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const y = (i - (perSide - 1) / 2) * spec.pitchMm;
        const shoulder = new BoxGeometry(mm(0.65), mm(0.18), mm(0.42));
        shoulder.translate(side * (width / 2 + mm(0.25)), mm(liftMm + 0.25), mm(-y));
        const leg = new BoxGeometry(mm(0.24), mm(liftMm + 0.35), mm(0.42));
        leg.translate(side * (width / 2 + mm(0.5)), mm((liftMm + 0.35) / 2), mm(-y));
        metalGeos.push(shoulder, leg);
      }
    }
    const notch = new CylinderGeometry(mm(0.65), mm(0.65), mm(0.04), qualitySegments(quality, 16));
    notch.translate(0, mm(liftMm + spec.bodyZmm) + mm(0.02), -depth * 0.42);
    accentGeos.push(notch);
  } else if (spec.family === 'sot') {
    const liftMm = 0.08;
    const body = createTaperedBody(width, depth, height, mm(0.08));
    body.translate(0, mm(liftMm), 0);
    bodyGeos.push(body);
    if (spec.code === 'SOT223') {
      const tab = new BoxGeometry(width * 0.55, mm(0.22), mm(0.95));
      tab.translate(0, mm(0.11), -depth / 2 - mm(0.38));
      metalGeos.push(tab);
      for (let i = 0; i < 3; i++) {
        const lead = createGullWingLead(mm(0.8), mm(0.55), mm(0.45), mm(0.12));
        lead.rotateY(-Math.PI / 2);
        lead.translate((i - 1) * mm(2.3), 0, depth / 2 - mm(0.04));
        metalGeos.push(lead);
      }
    } else if (spec.pinPositions?.length) {
      addPerimeterLeads(spec, metalGeos, liftMm, quality);
    } else {
      const allPositions: Array<[number, number]> = [
        [-0.36, 1], [-0.12, 1], [0.12, 1], [0.36, 1], [0.24, -1], [-0.24, -1],
      ];
      const positions: Array<[number, number]> =
        spec.pinCount <= 3
          ? [[-0.32, 1], [0.32, 1], [0, -1]]
          : allPositions.slice(0, spec.pinCount);
      for (const [xFactor, side] of positions) {
        const lead = createGullWingLead(mm(0.55), mm(0.32), mm(0.38), mm(0.1));
        lead.rotateY(side > 0 ? -Math.PI / 2 : Math.PI / 2);
        lead.translate(width * xFactor, 0, side * (depth / 2 - mm(0.03)));
        metalGeos.push(lead);
      }
    }
  } else if (spec.family === 'electrolytic') {
    const base = new BoxGeometry(width * 1.04, mm(0.5), depth * 1.04);
    base.translate(0, mm(0.25), 0);
    accentGeos.push(base);
    const radius = Math.min(width, depth) / 2;
    const profile = [
      new Vector2(0.00001, mm(0.5)),
      new Vector2(radius * 0.94, mm(0.5)),
      new Vector2(radius, mm(0.78)),
      new Vector2(radius, Math.max(mm(1), height - mm(0.42))),
      new Vector2(radius * 0.88, height),
      new Vector2(0.00001, height),
    ];
    bodyGeos.push(new LatheGeometry(profile, qualitySegments(quality, 24)));
    const stripe = new BoxGeometry(mm(0.55), Math.max(mm(1), height - mm(1.1)), mm(0.06));
    stripe.translate(-radius * 0.58, height / 2 + mm(0.2), -radius * 0.82);
    accentGeos.push(stripe);
    for (const rotation of [0, Math.PI / 2]) {
      const score = new BoxGeometry(radius * 1.25, mm(0.035), mm(0.09));
      score.rotateY(rotation);
      score.translate(0, height + mm(0.018), 0);
      accentGeos.push(score);
    }
    for (const sign of [-1, 1]) {
      const pin = new BoxGeometry(mm(0.8), mm(0.2), mm(1.2));
      pin.translate(sign * radius * 0.62, mm(0.1), 0);
      metalGeos.push(pin);
    }
  } else if (spec.family === 'header') {
    const base = createExtrudedBody(width, depth, height, mm(0.06), quality);
    bodyGeos.push(base);
    if (hasConnectorPortFace(spec)) {
      // Front port recess (package +Y face = -Z here): a dark inset
      // panel sitting flush with the front face, plus a small
      // indicator mark at the front-top corner.
      const recessW = width * 0.72;
      const recessH = height * 0.44;
      const recess = new BoxGeometry(recessW, recessH, mm(0.14));
      recess.translate(0, height * 0.52, -depth / 2 + mm(0.055));
      recessGeos.push(recess);
      const indicator = new BoxGeometry(mm(0.55), mm(0.55), mm(0.1));
      indicator.translate(
        width / 2 - mm(0.65), height - mm(0.65), -depth / 2 + mm(0.03),
      );
      indicatorGeos.push(indicator);
    }
    if (isTallConnector(spec)) {
      const edgeGeometry = buildConnectorEdgeGeometry(spec);
      if (edgeGeometry) edgeGeos.push(edgeGeometry);
    }
    const pinSizeMm = clamp(spec.pitchMm * 0.25, 0.18, 0.64);
    const positions = samplePoints(spec.pinPositions?.length
      ? spec.pinPositions.slice(0, spec.pinCount)
      : (() => {
          const rows = Math.max(1, spec.rows ?? 1);
          const cols = Math.max(1, spec.cols ?? Math.ceil(spec.pinCount / rows));
          const generated: PackagePinPosition[] = [];
          for (let row = 0; row < rows && generated.length < spec.pinCount; row++) {
            for (let col = 0; col < cols && generated.length < spec.pinCount; col++) {
              generated.push({
                number: String(generated.length + 1),
                xMm: (col - (cols - 1) / 2) * spec.pitchMm,
                yMm: (row - (rows - 1) / 2) * spec.pitchMm,
              });
            }
          }
          return generated;
        })(), quality, 512, 256);
    const areas = positions.map((point) => (point.widthMm ?? pinSizeMm) * (point.heightMm ?? pinSizeMm));
    const sortedAreas = [...areas].sort((a, b) => a - b);
    const medianArea = sortedAreas[Math.floor(sortedAreas.length / 2)] ?? 0;
    positions.forEach((point, index) => {
      const mountingTab = medianArea > 0 && areas[index] > medianArea * 1.8;
      if (mountingTab) {
        const tab = new BoxGeometry(mm(point.widthMm ?? pinSizeMm), mm(0.12), mm(point.heightMm ?? pinSizeMm));
        tab.translate(mm(point.xMm), mm(0.06), mm(-point.yMm));
        metalGeos.push(tab);
        return;
      }
      const pin = new BoxGeometry(mm(pinSizeMm), height * 0.9 + mm(1.6), mm(pinSizeMm));
      pin.translate(mm(point.xMm), (height * 0.9 + mm(1.6)) / 2 - mm(1.6), mm(-point.yMm));
      metalGeos.push(pin);
    });
  } else {
    const body = createOutlineBody(spec, spec.bodyZmm) ?? createTaperedBody(width, depth, height, mm(0.06));
    bodyGeos.push(body);
    if (spec.pinPositions?.length && spec.pinCount > 2) {
      addPerimeterLeads(spec, metalGeos, 0.05, quality);
    }
    addPinOneMarker(spec, accentGeos, spec.bodyZmm, quality);
  }

  if (spec.thermalPads?.length) {
    for (const pad of spec.thermalPads) {
      const thermal = new BoxGeometry(
        mm(clamp(pad.widthMm ?? spec.exposedPadXmm ?? 1, 0.1, spec.bodyXmm)),
        mm(0.08),
        mm(clamp(pad.heightMm ?? spec.exposedPadYmm ?? 1, 0.1, spec.bodyYmm)),
      );
      thermal.translate(mm(pad.xMm), mm(0.04), mm(-pad.yMm));
      metalGeos.push(thermal);
    }
  }

  const parts: ModelPart[] = [];
  if (bodyGeos.length) parts.push({ geometry: mergeGeometries(bodyGeos), material: bodyMaterial(spec) });
  if (lidGeos.length) {
    parts.push({
      geometry: mergeGeometries(lidGeos),
      material: new MeshStandardMaterial({ color: spec.family === 'ceramic-discrete' && spec.material === 'ceramic' ? '#e3dccb' : spec.family === 'lga' || spec.family === 'cga' ? '#9aa5b1' : spec.material === 'ceramic' ? '#d4af37' : '#9aa5b1', roughness: 0.34, metalness: spec.family === 'ceramic-discrete' ? 0.18 : 0.62 }),
    });
  }
  if (metalGeos.length) parts.push({ geometry: mergeGeometries(metalGeos), material: metalMaterial(spec) });
  if (accentGeos.length) {
    parts.push({
      geometry: mergeGeometries(accentGeos),
      material: new MeshStandardMaterial({
        color: spec.family === 'thermistor'
          ? '#eab308'
          : spec.family === 'electrolytic'
            ? '#1e293b'
            : spec.passiveKind === 'tantalum'
              ? '#e8e3d5'
              : spec.material === 'ceramic'
                ? '#8a7a5f'
                : '#cbd5e1',
        roughness: spec.family === 'thermistor' ? 0.24 : 0.55,
        metalness: spec.family === 'thermistor' ? 0.05 : 0.12,
      }),
    });
  }
  if (edgeGeos.length) {
    parts.push({
      geometry: mergeGeometries(edgeGeos),
      material: new MeshStandardMaterial({
        color: '#94a3b8', roughness: 0.5, metalness: 0.2,
      }),
    });
  }
  if (recessGeos.length) {
    parts.push({
      geometry: mergeGeometries(recessGeos),
      material: new MeshStandardMaterial({
        color: '#0b0e13', roughness: 0.85, metalness: 0.05,
      }),
    });
  }
  if (indicatorGeos.length) {
    parts.push({
      geometry: mergeGeometries(indicatorGeos),
      material: new MeshStandardMaterial({
        color: '#22c55e', roughness: 0.4, metalness: 0.0,
        emissive: '#14532d',
      }),
    });
  }
  if (spec.originOffsetMm && (Math.abs(spec.originOffsetMm.x) > 0.01 || Math.abs(spec.originOffsetMm.y) > 0.01)) {
    for (const part of parts) {
      (part.geometry as BufferGeometry).translate(mm(spec.originOffsetMm.x), 0, mm(-spec.originOffsetMm.y));
    }
  }
  return { parts };
}

/**
 * Far-zoom simplified model for huge arrays: exact body footprint/height plus
 * one merged array plate, no per-lead/ball/column geometry. Rendering only —
 * selection and measurement use board geometry, never this silhouette, so
 * they are unaffected. Non-huge packages fall back to Performance quality.
 * High quality never routes here (see recommendDistanceLod).
 */
export function buildFarSimplifiedPackageGeometry(spec: PackageSpec): ModelGeometry {
  if (spec.family === 'testpoint') return { parts: [] };
  const hugeArray = spec.pinCount >= 256 ||
    ((spec.family === 'lga' || spec.family === 'cga' || spec.family === 'bga') && spec.pinCount >= 128);
  if (!hugeArray) return buildProceduralPackageGeometry(spec, 'performance');
  const width = mm(spec.bodyXmm);
  const depth = mm(spec.bodyYmm);
  const height = mm(spec.bodyZmm);
  const body = createOutlineBody(spec, spec.bodyZmm) ?? createExtrudedBody(width, depth, height, mm(0.04), 'performance');
  const plateHeightMm = clamp(spec.bodyZmm * 0.12, 0.05, 0.35);
  const plate = new BoxGeometry(width * 0.94, mm(plateHeightMm), depth * 0.94);
  plate.translate(0, mm(plateHeightMm / 2), 0);
  const parts: ModelPart[] = [
    { geometry: body, material: bodyMaterial(spec) },
    { geometry: plate, material: metalMaterial(spec) },
  ];
  if (spec.originOffsetMm && (Math.abs(spec.originOffsetMm.x) > 0.01 || Math.abs(spec.originOffsetMm.y) > 0.01)) {
    for (const part of parts) {
      (part.geometry as BufferGeometry).translate(mm(spec.originOffsetMm.x), 0, mm(-spec.originOffsetMm.y));
    }
  }
  return { parts };
}

/**
 * Bounded caches (iteration 2, #10): spec entries keyed by model key, and
 * built geometry *templates* keyed by spec+quality. Templates are never
 * handed to the viewer — it disposes mesh geometry — so every load returns a
 * clone; a hit still skips the extrude/merge/lathe build. Evicted templates
 * are disposed. Caps keep a long session of board/quality switches bounded.
 */
export const PROCEDURAL_SPEC_CACHE_MAX_ENTRIES = 1024;
export const PROCEDURAL_GEOMETRY_CACHE_MAX_ENTRIES = 256;
export const PROCEDURAL_GEOMETRY_CACHE_MAX_BYTES = 64 * 1024 * 1024;

const proceduralSpecCache = new LruCache<{ spec: PackageSpec; quality: ResolvedModelQuality }>({
  maxEntries: PROCEDURAL_SPEC_CACHE_MAX_ENTRIES,
  sizeOf: () => 512,
});

function disposeModelGeometry(model: ModelGeometry): void {
  for (const part of model.parts) {
    (part.geometry as BufferGeometry).dispose?.();
    const material = part.material as { dispose?: () => void } | undefined;
    material?.dispose?.();
  }
}

function shallowCloneGeometry(source: BufferGeometry): BufferGeometry {
  const cloned = new BufferGeometry();
  const pos = source.getAttribute('position');
  const norm = source.getAttribute('normal');
  const idx = source.getIndex();
  if (pos) cloned.setAttribute('position', pos);
  if (norm) cloned.setAttribute('normal', norm);
  if (idx) cloned.setIndex(idx);
  if (source.boundingBox) cloned.boundingBox = source.boundingBox.clone();
  if (source.boundingSphere) cloned.boundingSphere = source.boundingSphere.clone();
  return cloned;
}

function cloneModelGeometry(model: ModelGeometry): ModelGeometry {
  return {
    parts: model.parts.map((part) => ({
      geometry: shallowCloneGeometry(part.geometry as BufferGeometry),
      material: (part.material as MeshStandardMaterial | undefined)?.clone?.() ?? part.material,
    })),
  };
}

const proceduralGeometryCache = new LruCache<ModelGeometry>({
  maxEntries: PROCEDURAL_GEOMETRY_CACHE_MAX_ENTRIES,
  maxBytes: PROCEDURAL_GEOMETRY_CACHE_MAX_BYTES,
  sizeOf: (model) => model.parts.reduce(
    (sum, part) => sum + estimateGeometryBytes(part.geometry as BufferGeometry),
    0,
  ),
  onEvict: disposeModelGeometry,
});

export interface ProceduralCacheStats {
  spec: LruCacheStats;
  geometry: LruCacheStats;
}

export function getProceduralCacheStats(): ProceduralCacheStats {
  return { spec: proceduralSpecCache.stats(), geometry: proceduralGeometryCache.stats() };
}

/** Adjust geometry-template caps at runtime (trims/disposes immediately). */
export function setProceduralGeometryCacheLimits(limits: {
  maxEntries?: number;
  maxBytes?: number | null;
}): void {
  proceduralGeometryCache.setLimits(limits);
}

/** Drop cached specs/templates (disposing templates), e.g. on board close. */
export function clearProceduralCaches(resetStats = false): void {
  proceduralSpecCache.clear(resetStats);
  proceduralGeometryCache.clear(resetStats);
}

/**
 * Cache-aware build used by the loader: returns a fresh clone the caller may
 * dispose/transform; the template stays in the LRU. `far` builds the
 * far-simplified silhouette instead of a quality tier.
 */
export function getOrBuildProceduralGeometry(
  spec: PackageSpec,
  quality: ResolvedModelQuality | 'far' = 'high',
): ModelGeometry {
  const key = `${packageSpecKey(spec)}:${quality}${spec.polarityFlipped ? ':flip' : ''}`;
  const template = proceduralGeometryCache.get(key);
  if (template) return cloneModelGeometry(template);
  const built = quality === 'far'
    ? buildFarSimplifiedPackageGeometry(spec)
    : buildProceduralPackageGeometry(spec, quality);
  // If oversize-bypassed, `built` was not retained, so hand it over directly
  // instead of cloning (and leaking the original).
  if (!proceduralGeometryCache.set(key, built)) return built;
  return cloneModelGeometry(built);
}

export const PROCEDURAL_WORKER_IDLE_MS = 60_000;

interface ProceduralWorkerRequest {
  spec: PackageSpec;
  quality: ResolvedModelQuality;
}

interface ProceduralWorkerResponse {
  id: number;
  parts?: Parameters<typeof deserializeProceduralParts>[0];
  error?: string;
}

let procWorkerDisabled = false;
let procActiveBoardId: string | number | null = null;
let procCustomFactory: (() => WorkerLike) | null = null;
let procClient: ManagedWorkerClient<ProceduralWorkerRequest, ProceduralWorkerResponse> | null = null;

function defaultProceduralWorkerFactory(): WorkerLike {
  return new Worker(new URL('./procedural.worker.ts', import.meta.url), {
    type: 'module',
  });
}

function getProceduralClient(): ManagedWorkerClient<ProceduralWorkerRequest, ProceduralWorkerResponse> | null {
  if (procClient) return procClient;
  if (procWorkerDisabled) return null;
  if (
    !procCustomFactory &&
    (typeof Worker === 'undefined' || typeof window === 'undefined' || isFileProtocol())
  ) {
    procWorkerDisabled = true;
    return null;
  }
  procClient = createManagedWorker<ProceduralWorkerRequest, ProceduralWorkerResponse>({
    createWorker: () => (procCustomFactory ? procCustomFactory() : defaultProceduralWorkerFactory()),
    idleTimeoutMs: PROCEDURAL_WORKER_IDLE_MS,
    isError: (msg) => (msg.error || !msg.parts ? msg.error || 'Procedural worker failed' : null),
  });
  return procClient;
}

/** Update the active board identity; cancels in-flight procedural builds for the previous board. */
export function setProceduralWorkerBoardId(boardId: string | number | null): number {
  const prev = procActiveBoardId;
  procActiveBoardId = boardId;
  if (prev !== null && prev !== boardId && procClient) {
    return procClient.cancelBoard(prev, 'Board changed');
  }
  return 0;
}

/** Cancel in-flight procedural worker builds belonging to a specific board. */
export function cancelProceduralWorkerForBoard(boardId: string | number): number {
  return procClient ? procClient.cancelBoard(boardId, 'Board changed') : 0;
}

/** Terminate the shared procedural worker and reject any pending requests. */
export function disposeProceduralWorker(): void {
  procClient?.dispose();
  procClient = null;
  procWorkerDisabled = false;
}

/** Test helper to inject a mock worker factory (pass `null` to restore default). */
export function setProceduralWorkerFactory(factory: (() => WorkerLike) | null): void {
  disposeProceduralWorker();
  procCustomFactory = factory;
}

/** Inspect whether the shared procedural worker currently holds a live worker instance. */
export function hasActiveProceduralWorker(): boolean {
  return procClient?.hasWorker ?? false;
}

function deserializeProceduralParts(
  parts: Array<{
    positions: Float32Array;
    normals: Float32Array;
    index?: Uint16Array | Uint32Array;
    material: {
      color: number;
      roughness: number;
      metalness: number;
      opacity: number;
      transparent: boolean;
    };
  }>,
): ModelGeometry {
  return {
    parts: parts.map((p) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(p.positions, 3));
      geometry.setAttribute('normal', new BufferAttribute(p.normals, 3));
      if (p.index) geometry.setIndex(new BufferAttribute(p.index, 1));
      const material = new MeshStandardMaterial({
        color: p.material.color,
        roughness: p.material.roughness,
        metalness: p.material.metalness,
        opacity: p.material.opacity,
        transparent: p.material.transparent,
      });
      return { geometry, material };
    }),
  };
}

export function buildProceduralInWorker(
  spec: PackageSpec,
  quality: ResolvedModelQuality,
  boardId: string | number | null = procActiveBoardId,
): Promise<ModelGeometry> | null {
  const client = getProceduralClient();
  if (!client) return null;
  return client
    .send({ spec, quality }, [], undefined, boardId !== null ? { boardId } : undefined)
    .then((res) => deserializeProceduralParts(res.parts!));
}

const proceduralLoader: ModelLoader = {
  async load(_data, { ref }) {
    const cached = proceduralSpecCache.get(ref.key);
    const spec = cached?.spec ??
      classifyPackage(ref.key.replace(/^proc\d?:/, ''), '', '', 4);
    const quality = cached?.quality ?? 'high';
    const cacheKey = `${packageSpecKey(spec)}:${quality}${spec.polarityFlipped ? ':flip' : ''}`;
    const existing = proceduralGeometryCache.get(cacheKey);
    if (existing) return cloneModelGeometry(existing);

    const workerPromise = buildProceduralInWorker(spec, quality);
    if (workerPromise) {
      try {
        const built = await workerPromise;
        if (!proceduralGeometryCache.set(cacheKey, built)) return built;
        return cloneModelGeometry(built);
      } catch (err) {
        // Board-switch cancellation must not resurrect stale builds on
        // the main thread; only genuine worker failures fall back.
        if (isAbortError(err)) throw err;
      }
    }
    await yieldToMain();
    return getOrBuildProceduralGeometry(spec, quality);
  },
};

let loaderRegistered = false;
export function registerProceduralModelLoader(): void {
  if (loaderRegistered) return;
  registerModelLoader('procedural', proceduralLoader);
  loaderRegistered = true;
}

export interface ProceduralMetaHint {
  pinCount: number;
  widthMm?: number;
  heightMm?: number;
  spec?: PackageSpec;
}

export interface ProceduralSourceOptions {
  onResolve?: (component: ModelComponent, spec: PackageSpec) => void;
  quality?: ResolvedModelQuality;
  isPolarityFlipped?: (component: ModelComponent, spec: PackageSpec) => boolean;
}

export function createProceduralModelSource(
  metaById: ReadonlyMap<string, ProceduralMetaHint>,
  options: ProceduralSourceOptions = {},
): ModelSource {
  return {
    name: 'Procedural 3D Packages (Offline)',
    attribution: {
      text: 'Built-in package-spec resolver and procedural IC/passive synthesizer',
    },
    async resolve(component: ModelComponent) {
      const hint = metaById.get(component.id);
      const baseSpec = hint?.spec ?? classifyPackage(
        component.package,
        component.part,
        component.refDes,
        hint?.pinCount ?? 2,
        hint?.widthMm && hint?.heightMm ? { x: hint.widthMm, y: hint.heightMm } : undefined,
      );
      const flipped = options.isPolarityFlipped?.(component, baseSpec) ?? false;
      const spec = flipped !== Boolean(baseSpec.polarityFlipped)
        ? { ...baseSpec, polarityFlipped: flipped }
        : baseSpec;
      options.onResolve?.(component, spec);
      if (spec.family === 'testpoint') return null;
      const quality = options.quality ?? 'high';
      const key = `${packageSpecKey(spec)}:${quality}${spec.polarityFlipped ? ':flip' : ''}`;
      proceduralSpecCache.set(key, { spec, quality });
      return {
        key,
        format: 'procedural',
        load: async () => new ArrayBuffer(0),
      };
    },
  };
}

export { yieldToMain };
