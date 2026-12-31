/**
 * STEP Part 21 writer for package assemblies (AP214 / AP242).
 *
 * Analytic B-rep: columns/balls are CYLINDRICAL_SURFACE /
 * SPHERICAL_SURFACE solids bounded by CIRCLE edges; body/lid/leads are
 * planar ADVANCED_FACEs. Every solid carries a STYLED_ITEM color, and
 * template/outline-provenance/pin-1/evidence ride descriptive metadata
 * items. Split from packageAssembly.ts (schema/templates/solids) so the
 * writer can evolve and be validated independently (stepValidation.ts).
 */
import type { AssemblySolid, PackageAssembly } from './packageAssembly';

function polygonArea(pts: Array<{ x: number; y: number }>): number {
  let twice = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return twice / 2;
}

function dedupeRing(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  for (const pt of pts) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    const last = out[out.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1e-6) continue;
    out.push({ x: pt.x, y: pt.y });
  }
  while (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 1e-6) {
    out.pop();
  }
  return out;
}

// ---------------------------------------------------------------------------
// STEP Part 21 writer (AP214 / AP242, faceted B-rep, styled colors, mm)
// ---------------------------------------------------------------------------

export type StepSchema = 'AP214' | 'AP242';

function stepString(value: string): string {
  return `'${value.replace(/'/g, "''").replace(/[^\x20-\x7e]/g, '?')}'`;
}

function stepNumber(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  const text = Object.is(rounded, -0) ? '0' : String(rounded);
  return text.includes('.') || text.includes('e') ? text : `${text}.`;
}

class StepBuilder {
  private entities: string[] = [];
  add(type: string, args: string): number {
    this.entities.push(`${type}(${args})`);
    return this.entities.length;
  }
  addComplex(parts: string[]): number {
    this.entities.push(`(${parts.join(' ')})`);
    return this.entities.length;
  }
  ref(id: number): string {
    return `#${id}`;
  }
  render(schema: StepSchema, productName: string): string {
    const schemaId = schema === 'AP214'
      ? 'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 }'
      : 'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF { 1 0 10303 442 1 1 4 }';
    const lines = [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(('pcb-3d-studio package assembly ${schema}'),'2;1');`,
      `FILE_NAME(${stepString(`${productName}.step`)},'2026-01-01T00:00:00',('pcb-3d-studio'),(''),` +
        `'pcb-3d-studio TypeScript STEP generator','','');`,
      `FILE_SCHEMA(('${schemaId}'));`,
      'ENDSEC;',
      'DATA;',
      ...this.entities.map((entity, i) => `#${i + 1}=${entity};`),
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ];
    return lines.join('\n');
  }
}

interface Vec3 { x: number; y: number; z: number }

function sub(a: Vec3, b: Vec3): Vec3 { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function assemblyToStep(assembly: PackageAssembly, schema: StepSchema = 'AP242'): string {
  const b = new StepBuilder();
  const productName = `${assembly.normalized.code || 'package'}-${assembly.normalized.templateId}`
    .replace(/[^A-Za-z0-9_.-]+/g, '_');

  const pointIds = new Map<string, number>();
  const cartesian = (p: Vec3): number => {
    const key = `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)}`;
    let id = pointIds.get(key);
    if (!id) {
      id = b.add('CARTESIAN_POINT', `' ',(${stepNumber(p.x)},${stepNumber(p.y)},${stepNumber(p.z)})`);
      pointIds.set(key, id);
    }
    return id;
  };
  const vertexIds = new Map<string, number>();
  const vertex = (p: Vec3): number => {
    const key = `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)}`;
    let id = vertexIds.get(key);
    if (!id) {
      id = b.add('VERTEX_POINT', `' ',${b.ref(cartesian(p))}`);
      vertexIds.set(key, id);
    }
    return id;
  };
  const directionIds = new Map<string, number>();
  const direction = (v: Vec3): number => {
    const n = normalize(v);
    const key = `${n.x.toFixed(6)},${n.y.toFixed(6)},${n.z.toFixed(6)}`;
    let id = directionIds.get(key);
    if (!id) {
      id = b.add('DIRECTION', `' ',(${stepNumber(n.x)},${stepNumber(n.y)},${stepNumber(n.z)})`);
      directionIds.set(key, id);
    }
    return id;
  };
  const edgeIds = new Map<string, number>();
  const orientedEdge = (from: Vec3, to: Vec3): number => {
    const keyOf = (p: Vec3) => `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)}`;
    const forwardKey = `${keyOf(from)}>${keyOf(to)}`;
    const reverseKey = `${keyOf(to)}>${keyOf(from)}`;
    let edge = edgeIds.get(forwardKey);
    let orientation = '.T.';
    if (!edge) {
      edge = edgeIds.get(reverseKey);
      if (edge) orientation = '.F.';
    }
    if (!edge) {
      const delta = sub(to, from);
      const length = Math.hypot(delta.x, delta.y, delta.z);
      const vector = b.add('VECTOR', `' ',${b.ref(direction(delta))},${stepNumber(length)}`);
      const line = b.add('LINE', `' ',${b.ref(cartesian(from))},${b.ref(vector)}`);
      edge = b.add('EDGE_CURVE', `' ',${b.ref(vertex(from))},${b.ref(vertex(to))},${b.ref(line)},.T.`);
      edgeIds.set(forwardKey, edge);
    }
    return b.add('ORIENTED_EDGE', `' ',*,*,${b.ref(edge)},${orientation}`);
  };
  const face = (ring: Vec3[]): number => {
    const edges = ring.map((pt, i) => orientedEdge(pt, ring[(i + 1) % ring.length]));
    const loop = b.add('EDGE_LOOP', `' ',(${edges.map((e) => b.ref(e)).join(',')})`);
    const bound = b.add('FACE_BOUND', `' ',${b.ref(loop)},.T.`);
    // Newell normal for the (planar) ring.
    let normal: Vec3 = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const c = ring[(i + 1) % ring.length];
      normal = {
        x: normal.x + (a.y - c.y) * (a.z + c.z),
        y: normal.y + (a.z - c.z) * (a.x + c.x),
        z: normal.z + (a.x - c.x) * (a.y + c.y),
      };
    }
    normal = normalize(normal);
    const refDir = normalize(sub(ring[1], ring[0]));
    const placement = b.add(
      'AXIS2_PLACEMENT_3D',
      `' ',${b.ref(cartesian(ring[0]))},${b.ref(direction(normal))},${b.ref(direction(refDir))}`,
    );
    const plane = b.add('PLANE', `' ',${b.ref(placement)}`);
    return b.add('ADVANCED_FACE', `' ',(${b.ref(bound)}),${b.ref(plane)},.T.`);
  };


  // Analytic cylinder/sphere solids: true CYLINDRICAL_SURFACE /
  // SPHERICAL_SURFACE lateral faces bounded by CIRCLE edges and a seam,
  // with planar circular caps — not faceted prisms.
  const circleEdge = (cx: number, cy: number, z: number, radius: number): number => {
    const seam: Vec3 = { x: cx + radius, y: cy, z };
    const placement = b.add('AXIS2_PLACEMENT_3D',
      `' ',${b.ref(cartesian({ x: cx, y: cy, z }))},${b.ref(direction({ x: 0, y: 0, z: 1 }))},${b.ref(direction({ x: 1, y: 0, z: 0 }))}`);
    const circle = b.add('CIRCLE', `' ',${b.ref(placement)},${stepNumber(radius)}`);
    return b.add('EDGE_CURVE', `' ',${b.ref(vertex(seam))},${b.ref(vertex(seam))},${b.ref(circle)},.T.`);
  };
  const oriented = (edge: number, forward: boolean): number =>
    b.add('ORIENTED_EDGE', `' ',*,*,${b.ref(edge)},${forward ? '.T.' : '.F.'}`);
  const capFace = (cx: number, cy: number, z: number, radius: number, up: boolean): number => {
    const loop = b.add('EDGE_LOOP', `' ',(${b.ref(oriented(circleEdge(cx, cy, z, radius), up))})`);
    const bound = b.add('FACE_BOUND', `' ',${b.ref(loop)},.T.`);
    const placement = b.add('AXIS2_PLACEMENT_3D',
      `' ',${b.ref(cartesian({ x: cx, y: cy, z }))},${b.ref(direction({ x: 0, y: 0, z: up ? 1 : -1 }))},${b.ref(direction({ x: 1, y: 0, z: 0 }))}`);
    const plane = b.add('PLANE', `' ',${b.ref(placement)}`);
    return b.add('ADVANCED_FACE', `' ',(${b.ref(bound)}),${b.ref(plane)},.T.`);
  };
  const analyticFaces = (solid: AssemblySolid): number[] => {
    const cx = solid.centerMm!.x;
    const cy = solid.centerMm!.y;
    const r = solid.radiusMm!;
    const z0 = solid.zBottomMm;
    const z1 = solid.zTopMm;
    if (solid.shape === 'cylinder') {
      const bottom = circleEdge(cx, cy, z0, r);
      const top = circleEdge(cx, cy, z1, r);
      const seamBottom: Vec3 = { x: cx + r, y: cy, z: z0 };
      const seamTop: Vec3 = { x: cx + r, y: cy, z: z1 };
      const loop = b.add('EDGE_LOOP', `' ',(${[
        oriented(bottom, true),
        orientedEdge(seamBottom, seamTop),
        oriented(top, false),
        orientedEdge(seamTop, seamBottom),
      ].map((e) => b.ref(e)).join(',')})`);
      const bound = b.add('FACE_BOUND', `' ',${b.ref(loop)},.T.`);
      const placement = b.add('AXIS2_PLACEMENT_3D',
        `' ',${b.ref(cartesian({ x: cx, y: cy, z: z0 }))},${b.ref(direction({ x: 0, y: 0, z: 1 }))},${b.ref(direction({ x: 1, y: 0, z: 0 }))}`);
      const surface = b.add('CYLINDRICAL_SURFACE', `' ',${b.ref(placement)},${stepNumber(r)}`);
      const lateral = b.add('ADVANCED_FACE', `' ',(${b.ref(bound)}),${b.ref(surface)},.T.`);
      return [capFace(cx, cy, z0, r, false), capFace(cx, cy, z1, r, true), lateral];
    }
    // Sphere band: bottom circle radius r at z0, top circle 0.55r at
    // z0+1.55r => centre z0+0.55r, sphere radius sqrt(1.3025)*r.
    const centerZ = z0 + 0.55 * r;
    const sphereR = Math.sqrt(1.3025) * r;
    const topR = 0.55 * r;
    const bottom = circleEdge(cx, cy, z0, r);
    const top = circleEdge(cx, cy, z1, topR);
    const seamBottom: Vec3 = { x: cx + r, y: cy, z: z0 };
    const seamTop: Vec3 = { x: cx + topR, y: cy, z: z1 };
    // Seam is a circular arc in the x/z plane through the sphere centre
    // (a straight chord would not lie on the spherical surface).
    const seamPlacement = b.add('AXIS2_PLACEMENT_3D',
      `' ',${b.ref(cartesian({ x: cx, y: cy, z: centerZ }))},${b.ref(direction({ x: 0, y: 1, z: 0 }))},${b.ref(direction({ x: 1, y: 0, z: 0 }))}`);
    const seamCircle = b.add('CIRCLE', `' ',${b.ref(seamPlacement)},${stepNumber(sphereR)}`);
    const seam = b.add('EDGE_CURVE',
      `' ',${b.ref(vertex(seamBottom))},${b.ref(vertex(seamTop))},${b.ref(seamCircle)},.T.`);
    const loop = b.add('EDGE_LOOP', `' ',(${[
      oriented(bottom, true),
      oriented(seam, true),
      oriented(top, false),
      oriented(seam, false),
    ].map((e) => b.ref(e)).join(',')})`);
    const bound = b.add('FACE_BOUND', `' ',${b.ref(loop)},.T.`);
    const placement = b.add('AXIS2_PLACEMENT_3D',
      `' ',${b.ref(cartesian({ x: cx, y: cy, z: centerZ }))},${b.ref(direction({ x: 0, y: 0, z: 1 }))},${b.ref(direction({ x: 1, y: 0, z: 0 }))}`);
    const surface = b.add('SPHERICAL_SURFACE', `' ',${b.ref(placement)},${stepNumber(sphereR)}`);
    const lateral = b.add('ADVANCED_FACE', `' ',(${b.ref(bound)}),${b.ref(surface)},.T.`);
    return [capFace(cx, cy, z0, r, false), capFace(cx, cy, z1, topR, true), lateral];
  };

  const solidIds: number[] = [];
  const styledItemIds: number[] = [];
  for (const solid of assembly.solids) {
    let footprint = dedupeRing(solid.footprintMm);
    let top = dedupeRing(solid.topFootprintMm ?? solid.footprintMm);
    if (polygonArea(footprint) < 0) {
      footprint = [...footprint].reverse();
      top = [...top].reverse();
    }
    const bottom: Vec3[] = footprint.map((p) => ({ x: p.x, y: p.y, z: solid.zBottomMm }));
    const topRing: Vec3[] = top.map((p) => ({ x: p.x, y: p.y, z: solid.zTopMm }));
    if (solid.shape === 'cylinder' || solid.shape === 'sphere') {
      const shell = b.add('CLOSED_SHELL', `' ',(${analyticFaces(solid).map((f) => b.ref(f)).join(',')})`);
      const brep = b.add('MANIFOLD_SOLID_BREP', `${stepString(solid.name)},${b.ref(shell)}`);
      solidIds.push(brep);
      const hexA = solid.material.colorHex;
      const rgbA = [1, 3, 5].map((i) => parseInt(hexA.slice(i, i + 2), 16) / 255);
      const colourA = b.add('COLOUR_RGB', `${stepString(solid.material.name)},${rgbA.map(stepNumber).join(',')}`);
      const fillColourA = b.add('FILL_AREA_STYLE_COLOUR', `' ',${b.ref(colourA)}`);
      const fillStyleA = b.add('FILL_AREA_STYLE', `' ',(${b.ref(fillColourA)})`);
      const surfaceFillA = b.add('SURFACE_STYLE_FILL_AREA', b.ref(fillStyleA));
      const sideStyleA = b.add('SURFACE_SIDE_STYLE', `' ',(${b.ref(surfaceFillA)})`);
      const usageA = b.add('SURFACE_STYLE_USAGE', `.BOTH.,${b.ref(sideStyleA)}`);
      const assignmentA = b.add('PRESENTATION_STYLE_ASSIGNMENT', `(${b.ref(usageA)})`);
      styledItemIds.push(b.add('STYLED_ITEM', `${stepString(solid.material.name)},(${b.ref(assignmentA)}),${b.ref(brep)}`));
      continue;
    }
    const faces: number[] = [];
    faces.push(face([...bottom].reverse()));
    faces.push(face(topRing));
    const n = Math.min(bottom.length, topRing.length);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push(face([bottom[i], bottom[j], topRing[j], topRing[i]]));
    }
    const shell = b.add('CLOSED_SHELL', `' ',(${faces.map((f) => b.ref(f)).join(',')})`);
    const brep = b.add('MANIFOLD_SOLID_BREP', `${stepString(solid.name)},${b.ref(shell)}`);
    solidIds.push(brep);
    const hex = solid.material.colorHex;
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const colour = b.add('COLOUR_RGB', `${stepString(solid.material.name)},${rgb.map(stepNumber).join(',')}`);
    const fillColour = b.add('FILL_AREA_STYLE_COLOUR', `' ',${b.ref(colour)}`);
    const fillStyle = b.add('FILL_AREA_STYLE', `' ',(${b.ref(fillColour)})`);
    const surfaceFill = b.add('SURFACE_STYLE_FILL_AREA', b.ref(fillStyle));
    const sideStyle = b.add('SURFACE_SIDE_STYLE', `' ',(${b.ref(surfaceFill)})`);
    const usage = b.add('SURFACE_STYLE_USAGE', `.BOTH.,${b.ref(sideStyle)}`);
    const assignment = b.add('PRESENTATION_STYLE_ASSIGNMENT', `(${b.ref(usage)})`);
    styledItemIds.push(b.add('STYLED_ITEM', `${stepString(solid.material.name)},(${b.ref(assignment)}),${b.ref(brep)}`));
  }

  // Units + representation context (mm, radians, steradians).
  const lengthUnit = b.addComplex(['LENGTH_UNIT()', 'NAMED_UNIT(*)', 'SI_UNIT(.MILLI.,.METRE.)']);
  const angleUnit = b.addComplex(['NAMED_UNIT(*)', 'PLANE_ANGLE_UNIT()', 'SI_UNIT($,.RADIAN.)']);
  const solidAngleUnit = b.addComplex(['NAMED_UNIT(*)', 'SI_UNIT($,.STERADIAN.)', 'SOLID_ANGLE_UNIT()']);
  const uncertainty = b.add('UNCERTAINTY_MEASURE_WITH_UNIT',
    `LENGTH_MEASURE(0.001),${b.ref(lengthUnit)},'DISTANCE_ACCURACY_VALUE','Maximum Tolerance'`);
  const context = b.addComplex([
    'GEOMETRIC_REPRESENTATION_CONTEXT(3)',
    `GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${b.ref(uncertainty)}))`,
    `GLOBAL_UNIT_ASSIGNED_CONTEXT((${b.ref(lengthUnit)},${b.ref(angleUnit)},${b.ref(solidAngleUnit)}))`,
    `REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY')`,
  ]);
  const origin = cartesian({ x: 0, y: 0, z: 0 });
  const zDir = direction({ x: 0, y: 0, z: 1 });
  const xDir = direction({ x: 1, y: 0, z: 0 });
  const axisPlacement = b.add('AXIS2_PLACEMENT_3D', `' ',${b.ref(origin)},${b.ref(zDir)},${b.ref(xDir)}`);
  const representation = b.add('ADVANCED_BREP_SHAPE_REPRESENTATION',
    `${stepString(productName)},(${[...solidIds, axisPlacement].map((id) => b.ref(id)).join(',')}),${b.ref(context)}`);
  const product = b.add('PRODUCT', `${stepString(productName)},${stepString(productName)},'',()`);
  const formation = b.add('PRODUCT_FORMATION', `' ',' ',${b.ref(product)}`);
  const propertyDef = b.add('PROPERTY_DEFINITION', `'shape',' ',${b.ref(formation)}`);
  b.add('SHAPE_DEFINITION_REPRESENTATION', `${b.ref(propertyDef)},${b.ref(representation)}`);
  // AP214/AP242 metadata: template, outline provenance/confidence, pin-1,
  // evidence — descriptive items tied to the product formation so CAD
  // importers can surface them without parsing the manifest sidecar.
  const n = assembly.normalized;
  const metaItems = [
    ['templateId', n.templateId],
    ['family', n.family],
    ['specHash', n.specHash],
    ['confidence', n.confidence.toFixed(3)],
    ['outlineSource', n.outlineProvenance.source],
    ['outlineVerdict', n.outlineProvenance.verdict],
    ['outlineConfidence', n.outlineProvenance.confidence.toFixed(3)],
    ['pinOneMm', n.pinOneMm ? `${n.pinOneMm.number ?? '1'} @ ${n.pinOneMm.x.toFixed(4)},${n.pinOneMm.y.toFixed(4)}` : 'unknown'],
    ['evidence', `height=${n.evidence.height} material=${n.evidence.material} pins=${n.evidence.pins}`],
    ['dimensionSource', n.dimensionSource ?? 'inferred'],
  ].map(([key, value]) => b.add('DESCRIPTIVE_REPRESENTATION_ITEM', `${stepString(key)},${stepString(value)}`));
  const metaRepresentation = b.add('REPRESENTATION',
    `'package-metadata',(${metaItems.map((id) => b.ref(id)).join(',')}),${b.ref(context)}`);
  const metaProperty = b.add('PROPERTY_DEFINITION', `'package-metadata',' ',${b.ref(formation)}`);
  b.add('PROPERTY_DEFINITION_REPRESENTATION', `${b.ref(metaProperty)},${b.ref(metaRepresentation)}`);
  void styledItemIds;
  return b.render(schema, productName);
}

