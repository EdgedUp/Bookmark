import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  MeshStandardMaterial,
  Shape,
  Vector2,
} from 'three';
import {
  registerModelLoader,
  type ModelComponent,
  type ModelGeometry,
  type ModelLoader,
  type ModelPart,
  type ModelSource,
} from '@boardui/viewer';
import {
  packageSpecKey,
  resolvePackageSpec,
  type PackageFamily,
  type PackagePinPosition,
  type PackageSpec,
} from './packageSpec';

export type { PackageFamily, PackageSpec };
export type ProceduralPackageSpec = PackageSpec;

export function classifyPackage(
  packageName: string,
  partName: string,
  refDes: string,
  pinCount: number,
  footprintHintMm?: { x: number; y: number; z?: number },
): PackageSpec {
  return resolvePackageSpec({
    packageName,
    partName,
    refDes,
    pinCount,
    placeholderMm: footprintHintMm,
  });
}

function mergeGeometries(geos: BufferGeometry[]): BufferGeometry {
  const nonIndexed = geos.map((raw) => {
    const geometry = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    raw.dispose();
    return geometry;
  });
  let totalVerts = 0;
  for (const geometry of nonIndexed) totalVerts += geometry.getAttribute('position').count;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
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

function createExtrudedBody(widthM: number, depthM: number, heightM: number, bevelM: number): BufferGeometry {
  const hw = widthM / 2;
  const hd = depthM / 2;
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
  quad(bottom[3], bottom[2], bottom[1], bottom[0]);
  quad(top[0], top[1], top[2], top[3]);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    quad(bottom[i], bottom[next], top[next], top[i]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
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

function createFlatLead(
  leadLengthM: number,
  widthM: number,
  heightM: number,
  thicknessM: number,
): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, heightM);
  shape.lineTo(leadLengthM * 0.45, heightM);
  shape.lineTo(leadLengthM, thicknessM);
  shape.lineTo(leadLengthM, 0);
  shape.lineTo(leadLengthM * 0.35, 0);
  shape.lineTo(0, heightM - thicknessM);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: widthM, bevelEnabled: false });
  geometry.translate(0, 0, -widthM / 2);
  return geometry;
}

type Side = 'left' | 'right' | 'bottom' | 'top';

function generatedPerimeterPoints(spec: PackageSpec): PackagePinPosition[] {
  const sides = spec.pinSides;
  const quad = spec.family.includes('qfp') || spec.family === 'qfn' || spec.family === 'plcc' || spec.family === 'lcc';
  const counts: [number, number, number, number] = sides
    ? sides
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
): void {
  const points = spec.pinPositions?.length ? spec.pinPositions : generatedPerimeterPoints(spec);
  const leadWidth = mm(spec.leadWidthMm ?? Math.min(0.4, spec.pitchMm * 0.45));
  const thickness = mm(spec.material === 'ceramic' ? 0.12 : 0.1);
  for (const point of points) {
    const side = sideForPoint(spec, point);
    const horizontal = side === 'left' || side === 'right';
    const toe = horizontal ? Math.abs(point.xMm) : Math.abs(point.yMm);
    const bodyEdge = (horizontal ? spec.bodyXmm : spec.bodyYmm) / 2;
    const lengthMm = Math.max(0.25, toe - bodyEdge + 0.18);
    const heightMm = liftMm + Math.min(spec.bodyZmm * 0.38, 0.85);
    let lead: BufferGeometry;
    if (spec.leadForm === 'flat' || spec.material === 'ceramic') {
      lead = createFlatLead(mm(lengthMm), leadWidth, mm(heightMm), thickness);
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
    }

    if (side === 'left') {
      lead.rotateY(Math.PI);
      lead.translate(mm(-spec.bodyXmm / 2 + 0.04), 0, mm(-point.yMm));
    } else if (side === 'right') {
      lead.translate(mm(spec.bodyXmm / 2 - 0.04), 0, mm(-point.yMm));
    } else if (side === 'bottom') {
      lead.rotateY(Math.PI / 2);
      lead.translate(mm(point.xMm), 0, mm(spec.bodyYmm / 2 - 0.04));
    } else {
      lead.rotateY(-Math.PI / 2);
      lead.translate(mm(point.xMm), 0, mm(-spec.bodyYmm / 2 + 0.04));
    }
    metalGeos.push(lead);
  }
}

function addPinOneMarker(
  spec: PackageSpec,
  accentGeos: BufferGeometry[],
  topMm: number,
): void {
  const radius = mm(clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.055, 0.12, 0.45));
  const marker = new CylinderGeometry(radius, radius, mm(0.035), 14);
  const x = (spec.pinOne?.x ?? -0.72) * spec.bodyXmm * 0.38;
  const y = (spec.pinOne?.y ?? 0.72) * spec.bodyYmm * 0.38;
  marker.translate(mm(x), mm(topMm) + mm(0.018), mm(-y));
  accentGeos.push(marker);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function bodyMaterial(spec: PackageSpec): MeshStandardMaterial {
  if (spec.family === 'electrolytic') {
    return new MeshStandardMaterial({ color: '#b8c2cc', roughness: 0.3, metalness: 0.82 });
  }
  if (spec.material === 'ceramic') {
    return new MeshStandardMaterial({ color: '#4b4238', roughness: 0.42, metalness: 0.05 });
  }
  if (spec.material === 'tantalum') {
    return new MeshStandardMaterial({ color: '#b96a32', roughness: 0.48, metalness: 0.04 });
  }
  if (spec.family === 'chip') {
    return new MeshStandardMaterial({ color: '#6b5a43', roughness: 0.46, metalness: 0.03 });
  }
  return new MeshStandardMaterial({ color: '#20242b', roughness: 0.58, metalness: 0.08 });
}

function metalMaterial(spec: PackageSpec): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: spec.material === 'ceramic' ? '#d8b25c' : '#d4d8de',
    roughness: spec.material === 'ceramic' ? 0.3 : 0.24,
    metalness: 0.92,
  });
}

/**
 * Generates procedural package geometry in the boardui package frame:
 * Y-up, metres, resting at y=0, package-local X to the right and package
 * local Y toward the top of the footprint (hence negative Z here).
 */
export function buildProceduralPackageGeometry(spec: PackageSpec): ModelGeometry {
  const bodyGeos: BufferGeometry[] = [];
  const metalGeos: BufferGeometry[] = [];
  const accentGeos: BufferGeometry[] = [];
  const lidGeos: BufferGeometry[] = [];
  const width = mm(spec.bodyXmm);
  const depth = mm(spec.bodyYmm);
  const height = mm(spec.bodyZmm);

  if (spec.family === 'chip' || spec.family === 'polarized-chip') {
    const alongX = spec.bodyXmm >= spec.bodyYmm;
    const lengthMm = alongX ? spec.bodyXmm : spec.bodyYmm;
    const terminationMm = clamp(spec.leadLengthMm ?? lengthMm * 0.22, 0.08, lengthMm * 0.42);
    const centerLengthMm = Math.max(0.1, lengthMm - terminationMm * 1.55);
    const center = alongX
      ? new BoxGeometry(mm(centerLengthMm), height * 0.94, depth * 0.94)
      : new BoxGeometry(width * 0.94, height * 0.94, mm(centerLengthMm));
    center.translate(0, height * 0.47, 0);
    bodyGeos.push(center);
    for (const sign of [-1, 1]) {
      const cap = alongX
        ? new BoxGeometry(mm(terminationMm), height, depth)
        : new BoxGeometry(width, height, mm(terminationMm));
      if (alongX) cap.translate(sign * (width / 2 - mm(terminationMm) / 2), height / 2, 0);
      else cap.translate(0, height / 2, sign * (depth / 2 - mm(terminationMm) / 2));
      metalGeos.push(cap);
      const wrap = alongX
        ? new BoxGeometry(mm(terminationMm * 0.82), mm(0.045), depth * 0.98)
        : new BoxGeometry(width * 0.98, mm(0.045), mm(terminationMm * 0.82));
      if (alongX) wrap.translate(sign * (width / 2 - mm(terminationMm * 0.55)), height + mm(0.012), 0);
      else wrap.translate(0, height + mm(0.012), sign * (depth / 2 - mm(terminationMm * 0.55)));
      metalGeos.push(wrap);
    }
    if (spec.polarized) {
      const stripe = alongX
        ? new BoxGeometry(mm(Math.max(0.12, lengthMm * 0.08)), mm(0.04), depth * 0.96)
        : new BoxGeometry(width * 0.96, mm(0.04), mm(Math.max(0.12, lengthMm * 0.08)));
      if (alongX) stripe.translate(width * 0.3, height + mm(0.025), 0);
      else stripe.translate(0, height + mm(0.025), -depth * 0.3);
      accentGeos.push(stripe);
    }
  } else if (spec.family === 'bga') {
    const ballRadiusMm = clamp(spec.pitchMm * 0.34, 0.09, 0.32);
    const ballHeightMm = ballRadiusMm * 1.55;
    const body = createTaperedBody(
      width,
      depth,
      Math.max(mm(0.35), height - mm(ballHeightMm * 0.55)),
      mm(0.08),
    );
    body.translate(0, mm(ballHeightMm * 0.55), 0);
    bodyGeos.push(body);
    const profileSteps = spec.pinCount > 256 ? 4 : spec.pinCount > 64 ? 5 : 6;
    const radialSegments = spec.pinCount > 256 ? 5 : spec.pinCount > 64 ? 6 : 7;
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
    for (const point of points) {
      const ball = baseBall.clone();
      ball.translate(mm(point.xMm), 0, mm(-point.yMm));
      metalGeos.push(ball);
    }
    baseBall.dispose();
    addPinOneMarker(spec, accentGeos, spec.bodyZmm);
  } else if (spec.family === 'ceramic-qfp' || spec.family === 'ceramic-dip' || spec.family === 'lcc') {
    const liftMm = spec.family === 'lcc' ? 0 : 0.12;
    const baseHeightMm = spec.bodyZmm * 0.42;
    const lidHeightMm = spec.bodyZmm * 0.42;
    const sealHeightMm = Math.max(0.12, spec.bodyZmm - baseHeightMm - lidHeightMm);
    const base = createExtrudedBody(width, depth, mm(baseHeightMm), mm(0.035));
    base.translate(0, mm(liftMm), 0);
    bodyGeos.push(base);
    const seal = createExtrudedBody(width * 0.94, depth * 0.94, mm(sealHeightMm), mm(0.025));
    seal.translate(0, mm(liftMm + baseHeightMm), 0);
    accentGeos.push(seal);
    const lid = createExtrudedBody(width * 0.82, depth * 0.82, mm(lidHeightMm), mm(0.04));
    lid.translate(0, mm(liftMm + baseHeightMm + sealHeightMm), 0);
    lidGeos.push(lid);
    if (spec.family === 'ceramic-dip') {
      const perSide = Math.ceil(spec.pinCount / 2);
      for (const side of [-1, 1]) {
        for (let i = 0; i < perSide; i++) {
          const y = (i - (perSide - 1) / 2) * spec.pitchMm;
          const leg = createFlatLead(mm(spec.leadLengthMm ?? 1.2), mm(spec.leadWidthMm ?? 0.4), mm(0.55), mm(0.12));
          if (side < 0) leg.rotateY(Math.PI);
          leg.translate(side * (width / 2 - mm(0.03)), 0, mm(-y));
          metalGeos.push(leg);
        }
      }
    } else {
      addPerimeterLeads(spec, metalGeos, liftMm);
    }
    addPinOneMarker(spec, accentGeos, liftMm + spec.bodyZmm);
  } else if (
    spec.family === 'qfp' ||
    spec.family === 'soic' ||
    spec.family === 'qfn' ||
    spec.family === 'plcc'
  ) {
    const liftMm = spec.family === 'qfn' ? 0 : 0.1;
    const body = createTaperedBody(width, depth, height, mm(clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.045, 0.04, 0.28)));
    body.translate(0, mm(liftMm), 0);
    bodyGeos.push(body);
    addPerimeterLeads(spec, metalGeos, liftMm);
    if (spec.exposedPadXmm && spec.exposedPadYmm) {
      const pad = new BoxGeometry(mm(spec.exposedPadXmm), mm(0.08), mm(spec.exposedPadYmm));
      pad.translate(0, mm(0.04), 0);
      metalGeos.push(pad);
    }
    addPinOneMarker(spec, accentGeos, liftMm + spec.bodyZmm);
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
    const notch = new CylinderGeometry(mm(0.65), mm(0.65), mm(0.04), 16);
    notch.translate(0, mm(liftMm + spec.bodyZmm) + mm(0.02), depth * 0.42);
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
      addPerimeterLeads(spec, metalGeos, liftMm);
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
    bodyGeos.push(new LatheGeometry(profile, 24));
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
    const base = createExtrudedBody(width, depth, height, mm(0.06));
    bodyGeos.push(base);
    const pinSizeMm = clamp(spec.pitchMm * 0.25, 0.18, 0.64);
    const exposedMm = clamp(spec.pitchMm * 0.9, 0.7, 2.8);
    const positions = spec.pinPositions?.length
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
        })();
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
      const pin = new BoxGeometry(mm(pinSizeMm), height + mm(exposedMm), mm(pinSizeMm));
      pin.translate(mm(point.xMm), (height + mm(exposedMm)) / 2, mm(-point.yMm));
      metalGeos.push(pin);
    });
  } else {
    const body = createTaperedBody(width, depth, height, mm(0.06));
    bodyGeos.push(body);
    if (spec.pinPositions?.length && spec.pinCount > 2) {
      addPerimeterLeads(spec, metalGeos, 0.05);
    }
    addPinOneMarker(spec, accentGeos, spec.bodyZmm);
  }

  const parts: ModelPart[] = [];
  if (bodyGeos.length) parts.push({ geometry: mergeGeometries(bodyGeos), material: bodyMaterial(spec) });
  if (lidGeos.length) {
    parts.push({
      geometry: mergeGeometries(lidGeos),
      material: new MeshStandardMaterial({ color: '#8a7a5f', roughness: 0.34, metalness: 0.55 }),
    });
  }
  if (metalGeos.length) parts.push({ geometry: mergeGeometries(metalGeos), material: metalMaterial(spec) });
  if (accentGeos.length) {
    parts.push({
      geometry: mergeGeometries(accentGeos),
      material: new MeshStandardMaterial({
        color: spec.family === 'electrolytic' ? '#1e293b' : spec.material === 'ceramic' ? '#2f2a24' : '#cbd5e1',
        roughness: 0.55,
        metalness: 0.12,
      }),
    });
  }
  return { parts };
}

const proceduralCache = new Map<string, PackageSpec>();

const proceduralLoader: ModelLoader = {
  async load(_data, { ref }) {
    const spec = proceduralCache.get(ref.key) ??
      classifyPackage(ref.key.replace(/^proc2?:/, ''), '', '', 4);
    return buildProceduralPackageGeometry(spec);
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
      const spec = hint?.spec ?? classifyPackage(
        component.package,
        component.part,
        component.refDes,
        hint?.pinCount ?? 2,
        hint?.widthMm && hint?.heightMm ? { x: hint.widthMm, y: hint.heightMm } : undefined,
      );
      const key = packageSpecKey(spec);
      proceduralCache.set(key, spec);
      options.onResolve?.(component, spec);
      return {
        key,
        format: 'procedural',
        load: async () => new ArrayBuffer(0),
      };
    },
  };
}
