/**
 * Minimal STEP Part 21 (ISO 10303-21) structural validator.
 *
 * No OCC/CadQuery/FreeCAD is available in the browser runtime (or the CI
 * VM), so exported package STEP cannot be re-imported by a real CAD
 * kernel here. This parser is the honest substitute: it tokenizes the
 * DATA section, resolves every #id reference, and reports solids,
 * analytic surfaces, styled colors, descriptive metadata, and the
 * cartesian-point bounding box so tests can assert the export is
 * structurally sound and agrees with the assembly manifest. It does
 * NOT prove a CAD kernel accepts the geometry — that still needs one
 * exported file opened in OCC/CadQuery/FreeCAD downstream.
 */

export interface StepValidationReport {
  schema: string | null;
  entityCount: number;
  /** MANIFOLD_SOLID_BREP names in file order. */
  solidNames: string[];
  /** Distinct COLOUR_RGB names. */
  colorNames: string[];
  styledItemCount: number;
  cylindricalSurfaces: number;
  sphericalSurfaces: number;
  planarFaces: number;
  advancedFaces: number;
  closedShells: number;
  /** DESCRIPTIVE_REPRESENTATION_ITEM key -> value. */
  metadata: Record<string, string>;
  /** Bbox over all CARTESIAN_POINTs (includes placement origins). */
  pointBboxMm: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number } | null;
  /** #id references that do not resolve to a defined entity. */
  danglingRefs: number[];
  problems: string[];
}

interface StepEntity {
  id: number;
  /** Uppercase type name, or '' for complex instances. */
  type: string;
  args: string;
}

function splitEntities(dataSection: string): StepEntity[] {
  const entities: StepEntity[] = [];
  // Entities end with ';' outside string literals; strings use '' escapes.
  let current = '';
  let inString = false;
  for (let i = 0; i < dataSection.length; i++) {
    const ch = dataSection[i];
    if (inString) {
      current += ch;
      if (ch === "'") {
        if (dataSection[i + 1] === "'") {
          current += dataSection[++i];
        } else {
          inString = false;
        }
      }
      continue;
    }
    if (ch === "'") {
      inString = true;
      current += ch;
    } else if (ch === ';') {
      const text = current.trim();
      current = '';
      const match = /^#(\d+)\s*=\s*([\s\S]*)$/.exec(text);
      if (!match) continue;
      const body = match[2].trim();
      const typeMatch = /^([A-Z0-9_]+)\s*\(([\s\S]*)\)$/.exec(body);
      entities.push({
        id: Number(match[1]),
        type: typeMatch ? typeMatch[1] : '',
        args: typeMatch ? typeMatch[2] : body,
      });
    } else {
      current += ch;
    }
  }
  return entities;
}

function firstStringArg(args: string): string | null {
  const match = /'((?:[^']|'')*)'/.exec(args);
  return match ? match[1].replace(/''/g, "'") : null;
}

function stringArgs(args: string): string[] {
  const out: string[] = [];
  const re = /'((?:[^']|'')*)'/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(args)) !== null) out.push(match[1].replace(/''/g, "'"));
  return out;
}

export function validateStepText(stepText: string): StepValidationReport {
  const problems: string[] = [];
  if (!stepText.startsWith('ISO-10303-21;')) problems.push('missing ISO-10303-21 header');
  if (!stepText.includes('END-ISO-10303-21;')) problems.push('missing END-ISO-10303-21 trailer');
  const schemaMatch = /FILE_SCHEMA\(\('([^']+)'\)\)/.exec(stepText);
  const schema = schemaMatch ? schemaMatch[1] : null;
  if (!schema) problems.push('missing FILE_SCHEMA');

  const dataStart = stepText.indexOf('DATA;');
  const dataEnd = stepText.lastIndexOf('ENDSEC;');
  const entities = dataStart >= 0 && dataEnd > dataStart
    ? splitEntities(stepText.slice(dataStart + 5, dataEnd))
    : [];
  if (!entities.length) problems.push('no DATA entities parsed');

  const defined = new Set(entities.map((e) => e.id));
  if (defined.size !== entities.length) problems.push('duplicate entity ids');
  const dangling = new Set<number>();
  for (const entity of entities) {
    // Strip string literals before scanning for refs (names may contain #).
    const scrubbed = entity.args.replace(/'(?:[^']|'')*'/g, "''");
    for (const match of scrubbed.matchAll(/#(\d+)/g)) {
      const ref = Number(match[1]);
      if (!defined.has(ref)) dangling.add(ref);
    }
  }
  if (dangling.size) problems.push(`${dangling.size} dangling entity reference(s)`);

  const byType = (type: string) => entities.filter((e) => e.type === type);
  const solidNames = byType('MANIFOLD_SOLID_BREP')
    .map((e) => firstStringArg(e.args) ?? '')
    .filter(Boolean);
  const colorNames = [...new Set(byType('COLOUR_RGB')
    .map((e) => firstStringArg(e.args) ?? '')
    .filter(Boolean))];
  const metadata: Record<string, string> = {};
  for (const item of byType('DESCRIPTIVE_REPRESENTATION_ITEM')) {
    const [key, value] = stringArgs(item.args);
    if (key) metadata[key] = value ?? '';
  }

  let pointBboxMm: StepValidationReport['pointBboxMm'] = null;
  for (const point of byType('CARTESIAN_POINT')) {
    const coords = /\(([-0-9.eE+]+),([-0-9.eE+]+),([-0-9.eE+]+)\)/.exec(point.args);
    if (!coords) continue;
    const [x, y, z] = [Number(coords[1]), Number(coords[2]), Number(coords[3])];
    if (![x, y, z].every(Number.isFinite)) {
      problems.push(`non-finite cartesian point #${point.id}`);
      continue;
    }
    pointBboxMm = pointBboxMm
      ? {
          minX: Math.min(pointBboxMm.minX, x), maxX: Math.max(pointBboxMm.maxX, x),
          minY: Math.min(pointBboxMm.minY, y), maxY: Math.max(pointBboxMm.maxY, y),
          minZ: Math.min(pointBboxMm.minZ, z), maxZ: Math.max(pointBboxMm.maxZ, z),
        }
      : { minX: x, maxX: x, minY: y, maxY: y, minZ: z, maxZ: z };
  }

  const closedShells = byType('CLOSED_SHELL').length;
  if (closedShells !== solidNames.length) {
    problems.push(`closed shells ${closedShells} != solids ${solidNames.length}`);
  }
  const styledItemCount = byType('STYLED_ITEM').length;
  if (styledItemCount < solidNames.length) {
    problems.push(`styled items ${styledItemCount} < solids ${solidNames.length} (uncolored solids)`);
  }

  return {
    schema,
    entityCount: entities.length,
    solidNames,
    colorNames,
    styledItemCount,
    cylindricalSurfaces: byType('CYLINDRICAL_SURFACE').length,
    sphericalSurfaces: byType('SPHERICAL_SURFACE').length,
    planarFaces: byType('PLANE').length,
    advancedFaces: byType('ADVANCED_FACE').length,
    closedShells,
    metadata,
    pointBboxMm,
    danglingRefs: [...dangling].sort((a, b) => a - b),
    problems,
  };
}
