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

export type PackageFamily =
  | 'chip'
  | 'soic'
  | 'qfp'
  | 'qfn'
  | 'bga'
  | 'sot'
  | 'electrolytic'
  | 'dip'
  | 'header'
  | 'generic';

export interface ProceduralPackageSpec {
  family: PackageFamily;
  code: string;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm: number;
  pinCount: number;
  pitchMm: number;
}

const CHIP_DIMS_MM: Readonly<Record<string, [number, number, number]>> = {
  '0201': [0.6, 0.3, 0.25],
  '0402': [1.0, 0.5, 0.4],
  '0603': [1.6, 0.8, 0.55],
  '0805': [2.0, 1.25, 0.7],
  '1206': [3.2, 1.6, 0.85],
  '1210': [3.2, 2.5, 1.0],
  '2010': [5.0, 2.5, 1.0],
  '2512': [6.3, 3.2, 1.1],
};

export function classifyPackage(
  packageName: string,
  partName: string,
  refDes: string,
  pinCount: number,
  footprintHintMm?: { x: number; y: number; z?: number },
): ProceduralPackageSpec {
  const text = `${packageName} ${partName}`.toUpperCase();
  const safePins = Math.max(1, pinCount || 2);

  // Chip passives (0201 .. 2512)
  for (const [code, [bx, by, bz]] of Object.entries(CHIP_DIMS_MM)) {
    if (new RegExp(`\\b(?:[RCLD]_?)?${code}\\b`).test(text) || text.includes(`_${code}_`) || text.includes(`-${code}`)) {
      return {
        family: 'chip',
        code,
        bodyXmm: bx,
        bodyYmm: by,
        bodyZmm: bz,
        pinCount: 2,
        pitchMm: bx * 0.75,
      };
    }
  }

  // BGA / WLCSP / LGA
  if (/\b(?:BGA|FBGA|TFBGA|LFBGA|WLCSP|CSP|LGA)\b/.test(text)) {
    const dim = Math.max(2.5, footprintHintMm?.x ?? Math.sqrt(safePins) * 0.8);
    const dimY = Math.max(2.5, footprintHintMm?.y ?? dim);
    return {
      family: 'bga',
      code: `BGA${safePins}`,
      bodyXmm: dim,
      bodyYmm: dimY,
      bodyZmm: 1.05,
      pinCount: safePins,
      pitchMm: Math.max(0.4, Math.min(1.0, dim / Math.max(2, Math.round(Math.sqrt(safePins))))),
    };
  }

  // QFP / LQFP / TQFP
  if (/\b(?:L?T?QFP|PQFP)\b/.test(text)) {
    const perSide = Math.max(4, Math.round(safePins / 4));
    const span = Math.max(5, footprintHintMm?.x ?? perSide * 0.5 + 2.2);
    return {
      family: 'qfp',
      code: `QFP${perSide * 4}`,
      bodyXmm: Math.max(3.5, span - 1.6),
      bodyYmm: Math.max(3.5, (footprintHintMm?.y ?? span) - 1.6),
      bodyZmm: 1.2,
      pinCount: perSide * 4,
      pitchMm: Math.max(0.4, (span - 2.6) / Math.max(1, perSide)),
    };
  }

  // QFN / DFN / SON
  if (/\b(?:QFN|VQFN|WQFN|DFN|SON|WSON)\b/.test(text)) {
    const side = Math.max(2.5, footprintHintMm?.x ?? Math.max(3, safePins * 0.16));
    const sideY = Math.max(2.5, footprintHintMm?.y ?? side);
    return {
      family: 'qfn',
      code: `QFN${safePins}`,
      bodyXmm: side,
      bodyYmm: sideY,
      bodyZmm: 0.85,
      pinCount: safePins,
      pitchMm: 0.5,
    };
  }

  // SOIC / SOP / SSOP / TSSOP / MSOP
  if (/\b(?:SOIC|SOP|SSOP|TSSOP|MSOP|SO-?\d+)\b/.test(text)) {
    const evenPins = Math.max(4, safePins % 2 === 0 ? safePins : safePins + 1);
    const perSide = evenPins / 2;
    const isFine = /TSSOP|SSOP|MSOP/.test(text);
    const pitch = isFine ? 0.65 : 1.27;
    return {
      family: 'soic',
      code: `SOIC${evenPins}`,
      bodyXmm: Math.max(3.0, Math.min(footprintHintMm?.x ?? 3.9, 5.5)),
      bodyYmm: Math.max(3.0, perSide * pitch + 0.6),
      bodyZmm: isFine ? 1.05 : 1.5,
      pinCount: evenPins,
      pitchMm: pitch,
    };
  }

  // SOT-223 / TO-252 / SOT-23
  if (/\b(?:SOT-?223|TO-?252|DPAK)\b/.test(text)) {
    return {
      family: 'sot',
      code: 'SOT223',
      bodyXmm: 6.5,
      bodyYmm: 3.5,
      bodyZmm: 1.6,
      pinCount: 4,
      pitchMm: 2.3,
    };
  }
  if (/\b(?:SOT-?23|SOT-?323|SC-?70)\b/.test(text)) {
    return {
      family: 'sot',
      code: `SOT23_${safePins}`,
      bodyXmm: 2.9,
      bodyYmm: 1.4,
      bodyZmm: 1.05,
      pinCount: Math.max(3, Math.min(6, safePins)),
      pitchMm: 0.95,
    };
  }

  // Electrolytic / radial cylinder capacitor
  if (/(?:^|[\s_-])(?:CAP_?ELECTRO|ELEC(?:TROLYTIC)?|RADIAL|CP|SMD_CAP_?CAN)(?:$|[\s_-])/i.test(text) || (/^C\d/i.test(refDes) && (footprintHintMm?.x ?? 0) >= 4)) {
    const dia = Math.max(3.5, Math.min(12, footprintHintMm?.x ?? 5.0));
    return {
      family: 'electrolytic',
      code: `ECAP_${Math.round(dia)}`,
      bodyXmm: dia,
      bodyYmm: dia,
      bodyZmm: Math.max(4.5, Math.min(12, footprintHintMm?.z ?? dia * 1.1)),
      pinCount: 2,
      pitchMm: dia * 0.45,
    };
  }

  // DIP
  if (/\bDIP[-_ ]?\d*\b/.test(text)) {
    const evenPins = Math.max(4, safePins % 2 === 0 ? safePins : safePins + 1);
    const perSide = evenPins / 2;
    return {
      family: 'dip',
      code: `DIP${evenPins}`,
      bodyXmm: 6.4,
      bodyYmm: Math.max(6.0, perSide * 2.54),
      bodyZmm: 3.2,
      pinCount: evenPins,
      pitchMm: 2.54,
    };
  }

  // Pin headers / connectors
  if (/\b(?:HEADER|PINHEADER|CONN|CON_|JST|USB|MOLEX)\b/.test(text) || /^J\d/i.test(refDes)) {
    const n = Math.max(2, Math.min(20, safePins));
    const bx = Math.max(2.5, footprintHintMm?.x ?? n * 2.54);
    const by = Math.max(2.5, footprintHintMm?.y ?? 2.54);
    return {
      family: 'header',
      code: `HDR_${n}`,
      bodyXmm: bx,
      bodyYmm: by,
      bodyZmm: 2.6,
      pinCount: n,
      pitchMm: 2.54,
    };
  }

  // Generic scaled body using footprint hint
  const bx = Math.max(1.2, Math.min(20, footprintHintMm?.x ?? 2.4));
  const by = Math.max(0.8, Math.min(20, footprintHintMm?.y ?? 1.6));
  const bz = Math.max(0.55, Math.min(6, footprintHintMm?.z ?? (safePins >= 8 ? 1.4 : 0.75)));
  return {
    family: 'generic',
    code: `GEN_${Math.round(bx * 10)}x${Math.round(by * 10)}_${safePins}`,
    bodyXmm: bx,
    bodyYmm: by,
    bodyZmm: bz,
    pinCount: safePins,
    pitchMm: 1.27,
  };
}

function mergeGeometries(geos: BufferGeometry[]): BufferGeometry {
  const nonIndexed = geos.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    raw.dispose();
    return g;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const o = (offset + i) * 3;
      positions[o] = pos.getX(i);
      positions[o + 1] = pos.getY(i);
      positions[o + 2] = pos.getZ(i);
      normals[o] = norm.getX(i);
      normals[o + 1] = norm.getY(i);
      normals[o + 2] = norm.getZ(i);
    }
    offset += pos.count;
    g.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createExtrudedBody(wM: number, dM: number, hM: number, bevelM: number): BufferGeometry {
  const hw = wM / 2;
  const hd = dM / 2;
  const r = Math.min(hw, hd) * 0.08;
  const shape = new Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(hM - bevelM * 2, hM * 0.5),
    bevelEnabled: bevelM > 0,
    bevelSegments: 1,
    steps: 1,
    bevelSize: bevelM,
    bevelThickness: bevelM,
  });
  // Extrude runs along +Z; rotate so height runs along +Y resting on y = 0
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevelM, 0);
  g.computeBoundingBox();
  if (g.boundingBox) g.translate(0, -g.boundingBox.min.y, 0);
  return g;
}

function createGullWingLead(leadLenM: number, widthM: number, heightM: number, thickM: number): BufferGeometry {
  const s = new Shape();
  // Cross-section in XY (X outward from body, Y up)
  s.moveTo(0, heightM);
  s.lineTo(leadLenM * 0.35, heightM);
  s.lineTo(leadLenM * 0.65, thickM);
  s.lineTo(leadLenM, thickM);
  s.lineTo(leadLenM, 0);
  s.lineTo(leadLenM * 0.55, 0);
  s.lineTo(leadLenM * 0.25, heightM - thickM);
  s.lineTo(0, heightM - thickM);
  s.closePath();

  const g = new ExtrudeGeometry(s, { depth: widthM, bevelEnabled: false });
  g.translate(0, 0, -widthM / 2);
  return g;
}

function mm(v: number): number {
  return v * 0.001;
}

/**
 * Generates pure Three.js procedural 3D geometry (Y-up, metres, resting at y = 0)
 * separated into body, lead/metal, and pin-1 marker material parts.
 */
export function buildProceduralPackageGeometry(spec: ProceduralPackageSpec): ModelGeometry {
  const bodyGeos: BufferGeometry[] = [];
  const metalGeos: BufferGeometry[] = [];
  const accentGeos: BufferGeometry[] = [];

  const w = mm(spec.bodyXmm);
  const d = mm(spec.bodyYmm);
  const h = mm(spec.bodyZmm);

  let bodyColor = '#1e2229';
  let bodyRoughness = 0.58;
  let bodyMetalness = 0.08;

  if (spec.family === 'chip') {
    bodyColor = spec.code === '0402' || spec.code === '0603' ? '#3a342c' : '#2c2f36';
    const capW = w * 0.2;
    const center = new BoxGeometry(w - capW * 1.8, h * 0.92, d * 0.92);
    center.translate(0, h * 0.46, 0);
    bodyGeos.push(center);

    for (const sign of [-1, 1]) {
      const cap = new BoxGeometry(capW, h, d);
      cap.translate(sign * (w / 2 - capW / 2), h / 2, 0);
      metalGeos.push(cap);
    }
  } else if (spec.family === 'bga') {
    const ballR = Math.max(mm(0.1), Math.min(mm(0.28), mm(spec.pitchMm) * 0.34));
    const ballH = ballR * 1.6;
    const body = createExtrudedBody(w, d, Math.max(mm(0.45), h - ballH * 0.6), mm(0.05));
    body.translate(0, ballH * 0.6, 0);
    bodyGeos.push(body);

    // Lathe solder sphere profile
    const profile: Vector2[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = -Math.PI / 2 + (i / 6) * Math.PI;
      profile.push(new Vector2(Math.max(0.00001, Math.cos(a) * ballR), Math.sin(a) * ballR + ballR));
    }
    const baseBall = new LatheGeometry(profile, 8);
    const cols = Math.max(2, Math.min(10, Math.round(Math.sqrt(spec.pinCount))));
    const pitch = Math.min(w, d) / (cols + 0.6);
    for (let r = 0; r < cols; r++) {
      for (let c = 0; c < cols; c++) {
        const b = baseBall.clone();
        b.translate((c - (cols - 1) / 2) * pitch, 0, (r - (cols - 1) / 2) * pitch);
        metalGeos.push(b);
      }
    }
    baseBall.dispose();

    const dot = new CylinderGeometry(mm(0.25), mm(0.25), mm(0.03), 10);
    dot.translate(-w * 0.35, h + mm(0.02), -d * 0.35);
    accentGeos.push(dot);
  } else if (spec.family === 'soic' || spec.family === 'dip') {
    const lift = spec.family === 'dip' ? mm(0.5) : mm(0.12);
    const body = createExtrudedBody(w, d, h, mm(0.06));
    body.translate(0, lift, 0);
    bodyGeos.push(body);

    const perSide = Math.max(2, Math.min(16, Math.round(spec.pinCount / 2)));
    const pitch = Math.min(mm(spec.pitchMm), (d * 0.9) / Math.max(1, perSide - 1));
    const leadLen = spec.family === 'dip' ? mm(0.55) : mm(0.85);
    const leadW = Math.min(pitch * 0.45, mm(0.45));
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const z = (i - (perSide - 1) / 2) * pitch;
        if (spec.family === 'dip') {
          const leg = new BoxGeometry(mm(0.25), lift + h * 0.4, leadW);
          leg.translate(side * (w / 2 + mm(0.12)), (lift + h * 0.4) / 2, z);
          metalGeos.push(leg);
        } else {
          const leg = createGullWingLead(leadLen, leadW, lift + h * 0.35, mm(0.12));
          if (side < 0) leg.rotateY(Math.PI);
          leg.translate(side * (w / 2 - mm(0.04)), 0, z);
          metalGeos.push(leg);
        }
      }
    }
    const dot = new CylinderGeometry(mm(0.22), mm(0.22), mm(0.03), 10);
    dot.translate(-w * 0.32, lift + h + mm(0.02), -d * 0.36);
    accentGeos.push(dot);
  } else if (spec.family === 'qfp') {
    const lift = mm(0.1);
    const body = createExtrudedBody(w, d, h, mm(0.06));
    body.translate(0, lift, 0);
    bodyGeos.push(body);

    const perSide = Math.max(3, Math.min(16, Math.round(spec.pinCount / 4)));
    const pitchX = (w * 0.84) / Math.max(1, perSide - 1);
    const pitchZ = (d * 0.84) / Math.max(1, perSide - 1);
    const leadLen = mm(0.8);
    const leadW = Math.min(pitchX * 0.42, mm(0.3));
    for (let i = 0; i < perSide; i++) {
      const z = (i - (perSide - 1) / 2) * pitchZ;
      for (const s of [-1, 1]) {
        const leg = createGullWingLead(leadLen, leadW, lift + h * 0.32, mm(0.1));
        if (s < 0) leg.rotateY(Math.PI);
        leg.translate(s * (w / 2 - mm(0.03)), 0, z);
        metalGeos.push(leg);
      }
      const x = (i - (perSide - 1) / 2) * pitchX;
      for (const s of [-1, 1]) {
        const leg = createGullWingLead(leadLen, leadW, lift + h * 0.32, mm(0.1));
        leg.rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
        leg.translate(x, 0, s * (d / 2 - mm(0.03)));
        metalGeos.push(leg);
      }
    }
    const dot = new CylinderGeometry(mm(0.25), mm(0.25), mm(0.03), 10);
    dot.translate(-w * 0.36, lift + h + mm(0.02), -d * 0.36);
    accentGeos.push(dot);
  } else if (spec.family === 'qfn') {
    const body = createExtrudedBody(w, d, h, mm(0.04));
    bodyGeos.push(body);
    const perSide = Math.max(2, Math.min(12, Math.round(spec.pinCount / 4)));
    const padW = Math.min(mm(0.28), (w * 0.72) / (perSide * 2));
    for (let i = 0; i < perSide; i++) {
      const offZ = (i - (perSide - 1) / 2) * ((d * 0.78) / Math.max(1, perSide - 1));
      const offX = (i - (perSide - 1) / 2) * ((w * 0.78) / Math.max(1, perSide - 1));
      for (const s of [-1, 1]) {
        const p1 = new BoxGeometry(mm(0.18), mm(0.2), padW);
        p1.translate(s * (w / 2 - mm(0.04)), mm(0.1), offZ);
        metalGeos.push(p1);
        const p2 = new BoxGeometry(padW, mm(0.2), mm(0.18));
        p2.translate(offX, mm(0.1), s * (d / 2 - mm(0.04)));
        metalGeos.push(p2);
      }
    }
    const dot = new CylinderGeometry(mm(0.2), mm(0.2), mm(0.03), 10);
    dot.translate(-w * 0.35, h + mm(0.02), -d * 0.35);
    accentGeos.push(dot);
  } else if (spec.family === 'sot') {
    const lift = mm(0.08);
    const body = createExtrudedBody(w, d, h, mm(0.05));
    body.translate(0, lift, 0);
    bodyGeos.push(body);
    if (spec.code === 'SOT223') {
      const tab = new BoxGeometry(w * 0.55, mm(0.22), mm(0.9));
      tab.translate(0, mm(0.11), -d / 2 - mm(0.35));
      metalGeos.push(tab);
      for (let i = 0; i < 3; i++) {
        const leg = createGullWingLead(mm(0.75), mm(0.55), lift + mm(0.35), mm(0.12));
        leg.rotateY(-Math.PI / 2);
        leg.translate((i - 1) * mm(2.1), 0, d / 2 - mm(0.05));
        metalGeos.push(leg);
      }
    } else {
      const leg1 = new BoxGeometry(mm(0.45), mm(0.24), mm(0.65));
      leg1.translate(-w * 0.32, mm(0.12), d / 2 + mm(0.2));
      const leg2 = leg1.clone();
      leg2.translate(w * 0.64, 0, 0);
      const leg3 = new BoxGeometry(mm(0.45), mm(0.24), mm(0.65));
      leg3.translate(0, mm(0.12), -d / 2 - mm(0.2));
      metalGeos.push(leg1, leg2, leg3);
    }
  } else if (spec.family === 'electrolytic') {
    bodyColor = '#cbd5e1';
    bodyRoughness = 0.28;
    bodyMetalness = 0.85;
    const base = new BoxGeometry(w * 1.04, mm(0.5), d * 1.04);
    base.translate(0, mm(0.25), 0);
    accentGeos.push(base);

    const r = Math.min(w, d) / 2;
    const profile = [
      new Vector2(0.00001, mm(0.5)),
      new Vector2(r * 0.94, mm(0.5)),
      new Vector2(r, mm(0.75)),
      new Vector2(r, h - mm(0.4)),
      new Vector2(r * 0.88, h),
      new Vector2(0.00001, h),
    ];
    const can = new LatheGeometry(profile, 18);
    bodyGeos.push(can);
    const pinL = new BoxGeometry(mm(0.8), mm(0.2), mm(1.2));
    pinL.translate(-r * 0.72, mm(0.1), 0);
    const pinR = pinL.clone();
    pinR.translate(r * 1.44, 0, 0);
    metalGeos.push(pinL, pinR);
  } else if (spec.family === 'header') {
    const base = createExtrudedBody(w, d, h, mm(0.06));
    bodyGeos.push(base);
    const count = Math.max(2, Math.min(16, spec.pinCount));
    const pitch = (w * 0.82) / Math.max(1, count - 1);
    for (let i = 0; i < count; i++) {
      const pin = new BoxGeometry(mm(0.64), h + mm(2.8), mm(0.64));
      pin.translate((i - (count - 1) / 2) * pitch, (h + mm(2.8)) / 2, 0);
      metalGeos.push(pin);
    }
  } else {
    bodyColor = '#28303d';
    const body = createExtrudedBody(w, d, h, mm(0.05));
    bodyGeos.push(body);
    const dot = new CylinderGeometry(Math.min(w, d) * 0.08, Math.min(w, d) * 0.08, mm(0.03), 10);
    dot.translate(-w * 0.3, h + mm(0.02), -d * 0.3);
    accentGeos.push(dot);
  }

  const parts: ModelPart[] = [];
  if (bodyGeos.length > 0) {
    parts.push({
      geometry: mergeGeometries(bodyGeos),
      material: new MeshStandardMaterial({
        color: bodyColor,
        roughness: bodyRoughness,
        metalness: bodyMetalness,
      }),
    });
  }
  if (metalGeos.length > 0) {
    parts.push({
      geometry: mergeGeometries(metalGeos),
      material: new MeshStandardMaterial({
        color: '#d4d8de',
        roughness: 0.24,
        metalness: 0.92,
      }),
    });
  }
  if (accentGeos.length > 0) {
    parts.push({
      geometry: mergeGeometries(accentGeos),
      material: new MeshStandardMaterial({
        color: spec.family === 'electrolytic' ? '#1e293b' : '#cbd5e1',
        roughness: 0.55,
        metalness: 0.1,
      }),
    });
  }
  return { parts };
}

const procCache = new Map<string, ProceduralPackageSpec>();

const proceduralLoader: ModelLoader = {
  async load(_data, { ref }) {
    const spec =
      procCache.get(ref.key) ??
      classifyPackage(ref.key.replace(/^proc:/, ''), '', '', 4);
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
}

export function createProceduralModelSource(
  metaById: ReadonlyMap<string, ProceduralMetaHint>,
): ModelSource {
  return {
    name: 'Procedural 3D Packages (Offline)',
    attribution: {
      text: 'Built-in procedural IC/passive package synthesizer (Extrude/Lathe, instanced)',
    },
    async resolve(component: ModelComponent) {
      const hint = metaById.get(component.id);
      const spec = classifyPackage(
        component.package,
        component.part,
        component.refDes,
        hint?.pinCount ?? 2,
        hint?.widthMm && hint?.heightMm
          ? { x: hint.widthMm, y: hint.heightMm }
          : undefined,
      );
      const key = `proc:${spec.family}:${spec.code}:${Math.round(spec.bodyXmm * 10)}x${Math.round(spec.bodyYmm * 10)}x${Math.round(spec.bodyZmm * 10)}:${spec.pinCount}`;
      procCache.set(key, spec);
      return {
        key,
        format: 'procedural',
        load: async () => new ArrayBuffer(0),
      };
    },
  };
}
