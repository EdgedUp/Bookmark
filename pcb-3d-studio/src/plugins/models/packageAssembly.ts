/**
 * Normalized PackageSpec schema + multi-material package assembly.
 *
 * The IPC-2581 <Package> definition is the source of truth for terminal
 * placement: <Pin> coordinates drive column/ball/land/lead placement
 * (depopulated grids, thermal pads, and non-standard pinouts fall out of
 * the parsed coordinate list with no per-part overrides), and the
 * <Outline> polygon drives the body extrusion when it plausibly is the
 * body (not a courtyard).
 *
 * CadQuery is not available in the browser / file:// runtime, so the
 * assembly is built by this TypeScript generator instead: distinct
 * sub-solids (body, seal ring, lid, terminals, thermal pads) with
 * explicit material colors, exported as B-rep STEP AP214/AP242
 * (analytic cylindrical/spherical surfaces for columns/balls, planar
 * faces elsewhere, formed-lead segment solids for perimeter leads)
 * with styled items. `cadqueryScriptForAssembly` emits the equivalent
 * cq.Assembly() Python for downstream CadQuery use. The viewer renders
 * the same spec through proceduralPackages (richer lead forming); this
 * module is the interchange/verification representation and must agree
 * on pin positions, body outline, and bounding box.
 */
import { packageSpecKey, usableOutlinePolygon, type PackageSpec } from './packageSpec';

export { usableOutlinePolygon };
import { sha256HexSync } from './sha256Hex';

export const PACKAGE_ASSEMBLY_SCHEMA_VERSION = 1;

export type PackageTemplateId =
  | 'cga-columns'
  | 'lga-lands'
  | 'bga-balls'
  | 'ceramic-flatpack'
  | 'ceramic-qfp'
  | 'qfp'
  | 'flatpack'
  | 'ceramic-dip'
  | 'ceramic-discrete'
  | 'perimeter-leads'
  | 'chip-terminations'
  | 'generic';

export type TerminalKind = 'column' | 'ball' | 'land' | 'perimeter-lead' | 'termination' | 'none';

export interface AssemblyMaterial {
  name: string;
  colorHex: string;
  roughness: number;
  metalness: number;
}

export interface AssemblySolid {
  name: string;
  role: 'body' | 'seal-ring' | 'lid' | 'lid-step' | 'marking' | 'terminal' | 'thermal-pad';
  /** Analytic surface kind for STEP export; footprint is the plan-view ring. */
  shape?: 'prism' | 'cylinder' | 'sphere';
  /** Cylinder/sphere centre + radius (mm) when shape is analytic. */
  centerMm?: { x: number; y: number };
  radiusMm?: number;
  /** Formed-lead segment ('foot' | 'riser' | 'shoulder') of a terminal. */
  segment?: string;
  material: AssemblyMaterial;
  /** Footprint polygon in package-local mm (x right, y toward footprint top). */
  footprintMm: Array<{ x: number; y: number }>;
  /** Optional smaller top footprint (balls); defaults to footprintMm. */
  topFootprintMm?: Array<{ x: number; y: number }>;
  zBottomMm: number;
  zTopMm: number;
  pinNumber?: string;
}

export interface NormalizedPackageSpec {
  schemaVersion: typeof PACKAGE_ASSEMBLY_SCHEMA_VERSION;
  templateId: PackageTemplateId;
  terminalKind: TerminalKind;
  family: string;
  code: string;
  material: string;
  leadForm: string;
  bodyMm: { x: number; y: number; z: number };
  pitchMm: number;
  pinCount: number;
  pins: Array<{ number: string; xMm: number; yMm: number; widthMm?: number; heightMm?: number }>;
  thermalPads: Array<{ number: string; xMm: number; yMm: number; widthMm?: number; heightMm?: number }>;
  outlinePolygonMm?: Array<{ x: number; y: number }>;
  outlineUsedForBody: boolean;
  /** Where the outline came from and why it was/wasn't trusted as the body. */
  outlineProvenance: {
    source: 'package-outline' | 'assembly-outline' | 'none';
    verdict: 'body' | 'rejected-courtyard-or-mismatch' | 'absent';
    /** 0..1 trust that the outline is the physical body, not a courtyard. */
    confidence: number;
    detail: string;
  };
  /** Pin-1 location in package-local mm (alignment preview / STEP metadata). */
  pinOneMm?: { x: number; y: number; number?: string };
  /** Height/material evidence: parsed vs inferred defaults. */
  evidence: { height: string; material: string; pins: 'ipc' | 'generated' };
  dimensionSource?: string;
  confidence: number;
  /** Fidelity details actually generated (chamfer/lid profile/marking). */
  fidelity: {
    chamferMm: number;
    lidProfile: 'stepped' | 'flat' | 'none';
    pinOneMarking: boolean;
    bodyMaterial: string;
    terminalMaterial: string;
  };
  /** User override applied to this normalized spec, when any. */
  overrideApplied?: PackageAssemblyOverride;
  /** SHA-256 of the canonical normalized spec (schema-versioned). */
  specHash: string;
}

export interface PackageAssemblyOverride {
  templateId?: PackageTemplateId;
  material?: PackageSpec['material'];
  bodyZmm?: number;
  chamferMm?: number;
  pinOneMarking?: boolean;
}

export interface PackageAssembly {
  normalized: NormalizedPackageSpec;
  solids: AssemblySolid[];
  bboxMm: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number };
  manifest: Record<string, unknown>;
}

const CERAMIC_BODY: AssemblyMaterial = { name: 'ceramic-body', colorHex: '#dcd6c8', roughness: 0.46, metalness: 0.02 };
const PLASTIC_BODY: AssemblyMaterial = { name: 'plastic-body', colorHex: '#20242b', roughness: 0.58, metalness: 0.08 };
const GOLD_LID: AssemblyMaterial = { name: 'gold-lid', colorHex: '#d4af37', roughness: 0.34, metalness: 0.62 };
const SILVER_LID: AssemblyMaterial = { name: 'metal-lid', colorHex: '#9aa5b1', roughness: 0.34, metalness: 0.62 };
const SEAL_RING: AssemblyMaterial = { name: 'seal-ring', colorHex: '#8a7a5f', roughness: 0.55, metalness: 0.12 };
const SILVER_TERMINAL: AssemblyMaterial = { name: 'solder-terminal', colorHex: '#d4d8de', roughness: 0.3, metalness: 0.68 };
const GOLD_TERMINAL: AssemblyMaterial = { name: 'gold-terminal', colorHex: '#c9a227', roughness: 0.34, metalness: 0.68 };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function resolvePackageTemplate(spec: PackageSpec): { templateId: PackageTemplateId; terminalKind: TerminalKind } {
  switch (spec.family) {
    case 'cga': return { templateId: 'cga-columns', terminalKind: 'column' };
    case 'lga': return { templateId: 'lga-lands', terminalKind: 'land' };
    case 'bga': return { templateId: 'bga-balls', terminalKind: 'ball' };
    case 'ceramic-flatpack': return { templateId: 'ceramic-flatpack', terminalKind: 'perimeter-lead' };
    case 'ceramic-qfp': return { templateId: 'ceramic-qfp', terminalKind: 'perimeter-lead' };
    case 'qfp': return { templateId: 'qfp', terminalKind: 'perimeter-lead' };
    case 'flatpack': return { templateId: 'flatpack', terminalKind: 'perimeter-lead' };
    case 'ceramic-dip': return { templateId: 'ceramic-dip', terminalKind: 'perimeter-lead' };
    case 'ceramic-discrete': return { templateId: 'ceramic-discrete', terminalKind: 'land' };
    case 'chip':
    case 'polarized-chip': return { templateId: 'chip-terminations', terminalKind: 'termination' };
    case 'testpoint': return { templateId: 'generic', terminalKind: 'none' };
    case 'soic':
    case 'qfn':
    case 'plcc':
    case 'lcc':
    case 'dip':
    case 'sot':
    case 'header': return { templateId: 'perimeter-leads', terminalKind: 'perimeter-lead' };
    default: return { templateId: 'generic', terminalKind: spec.pinPositions?.length ? 'perimeter-lead' : 'none' };
  }
}

export function terminalKindForTemplate(templateId: PackageTemplateId): TerminalKind {
  switch (templateId) {
    case 'cga-columns': return 'column';
    case 'lga-lands': case 'ceramic-discrete': return 'land';
    case 'bga-balls': return 'ball';
    case 'chip-terminations': return 'termination';
    case 'generic': return 'none';
    default: return 'perimeter-lead';
  }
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

function rectPolygon(cx: number, cy: number, w: number, h: number): Array<{ x: number; y: number }> {
  return [
    { x: cx - w / 2, y: cy - h / 2 },
    { x: cx + w / 2, y: cy - h / 2 },
    { x: cx + w / 2, y: cy + h / 2 },
    { x: cx - w / 2, y: cy + h / 2 },
  ];
}

function circlePolygon(cx: number, cy: number, radius: number, segments = 12): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
  }
  return pts;
}

function scalePolygon(pts: Array<{ x: number; y: number }>, factor: number): Array<{ x: number; y: number }> {
  const cx = pts.reduce((sum, p) => sum + p.x, 0) / pts.length;
  const cy = pts.reduce((sum, p) => sum + p.y, 0) / pts.length;
  return pts.map((p) => ({ x: cx + (p.x - cx) * factor, y: cy + (p.y - cy) * factor }));
}

/** Cut every polygon corner by chamferMm along its edges (bounded per edge). */
export function chamferPolygon(
  pts: Array<{ x: number; y: number }>,
  chamferMm: number,
): Array<{ x: number; y: number }> {
  const ring = dedupeRing(pts);
  if (ring.length < 3 || !(chamferMm > 0)) return ring;
  let signedArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    signedArea += a.x * b.y - b.x * a.y;
  }
  const orientation = Math.sign(signedArea) || 1;
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < ring.length; i++) {
    const prev = ring[(i + ring.length - 1) % ring.length];
    const cur = ring[i];
    const next = ring[(i + 1) % ring.length];
    const dPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const dNext = Math.hypot(next.x - cur.x, next.y - cur.y);
    const cutPrev = Math.min(chamferMm, dPrev * 0.3);
    const cutNext = Math.min(chamferMm, dNext * 0.3);
    // Reflex (concave) corners keep their notch; cutting them would add
    // material across the concavity and distort an L/T outline.
    const cross = (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x);
    if (cutPrev <= 1e-6 || cutNext <= 1e-6 || cross * orientation <= 1e-9) {
      out.push(cur);
      continue;
    }
    out.push({
      x: cur.x + ((prev.x - cur.x) / dPrev) * cutPrev,
      y: cur.y + ((prev.y - cur.y) / dPrev) * cutPrev,
    });
    out.push({
      x: cur.x + ((next.x - cur.x) / dNext) * cutNext,
      y: cur.y + ((next.y - cur.y) / dNext) * cutNext,
    });
  }
  return dedupeRing(out);
}

function generatedPins(spec: PackageSpec, terminalKind: TerminalKind): NormalizedPackageSpec['pins'] {
  const pins: NormalizedPackageSpec['pins'] = [];
  if (terminalKind === 'column' || terminalKind === 'ball' || terminalKind === 'land') {
    const cols = spec.cols ?? Math.ceil(Math.sqrt(spec.pinCount));
    const rows = spec.rows ?? Math.ceil(spec.pinCount / cols);
    for (let row = 0; row < rows && pins.length < spec.pinCount; row++) {
      for (let col = 0; col < cols && pins.length < spec.pinCount; col++) {
        pins.push({
          number: String(pins.length + 1),
          xMm: (col - (cols - 1) / 2) * spec.pitchMm,
          yMm: ((rows - 1) / 2 - row) * spec.pitchMm,
        });
      }
    }
    return pins;
  }
  const sides = spec.pinSides ?? [Math.ceil(spec.pinCount / 2), Math.floor(spec.pinCount / 2), 0, 0];
  const spanX = spec.leadSpanXmm ?? spec.bodyXmm + (spec.leadLengthMm ?? 1) * 2;
  const spanY = spec.leadSpanYmm ?? spec.bodyYmm + (spec.leadLengthMm ?? 1) * 2;
  const addSide = (side: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * spec.pitchMm;
      const point = side === 0 ? { xMm: -spanX / 2, yMm: offset }
        : side === 1 ? { xMm: spanX / 2, yMm: offset }
        : side === 2 ? { xMm: offset, yMm: -spanY / 2 }
        : { xMm: offset, yMm: spanY / 2 };
      pins.push({ number: String(pins.length + 1), ...point });
    }
  };
  addSide(0, sides[0]);
  addSide(2, sides[2]);
  addSide(1, sides[1]);
  addSide(3, sides[3]);
  return pins.slice(0, spec.pinCount);
}

export function normalizePackageSpec(
  specIn: PackageSpec,
  override?: PackageAssemblyOverride,
): NormalizedPackageSpec {
  const spec: PackageSpec = override
    ? {
        ...specIn,
        material: override.material ?? specIn.material,
        bodyZmm: override.bodyZmm && override.bodyZmm > 0 ? override.bodyZmm : specIn.bodyZmm,
      }
    : specIn;
  const resolved = resolvePackageTemplate(spec);
  const templateId = override?.templateId ?? resolved.templateId;
  const terminalKind = override?.templateId
    ? (templateId === 'generic' && spec.pinPositions?.length ? 'perimeter-lead' : terminalKindForTemplate(templateId))
    : resolved.terminalKind;
  const outline = usableOutlinePolygon(spec);
  const outlineProvenance: NormalizedPackageSpec['outlineProvenance'] = outline
    ? {
        source: spec.outlineSource ?? 'package-outline',
        verdict: 'body',
        confidence: spec.outlineSource === 'assembly-outline' ? 0.72 : 0.92,
        detail: spec.outlineSource === 'assembly-outline'
          ? 'AssemblyDrawing outline matches body dims; may include silkscreen/courtyard margin.'
          : 'Package <Outline> matches body dims within tolerance; treated as physical body.',
      }
    : spec.outlinePolygonMm?.length
      ? {
          source: spec.outlineSource ?? 'package-outline',
          verdict: 'rejected-courtyard-or-mismatch',
          confidence: 0.25,
          detail: 'Outline bbox/area disagrees with body dims (likely courtyard); rectangular body used.',
        }
      : { source: 'none', verdict: 'absent', confidence: 0, detail: 'No IPC outline; rectangular body from spec dims.' };
  const pins = spec.pinPositions?.length
    ? spec.pinPositions.map((p) => ({ number: p.number, xMm: p.xMm, yMm: p.yMm, widthMm: p.widthMm, heightMm: p.heightMm }))
    : terminalKind === 'none' ? [] : generatedPins(spec, terminalKind);
  // PackageSpec.pinOne is NORMALIZED (-1..1 across the lead span), not mm.
  // Prefer the exact pin-1/A1 coordinate (IPC or generated); only fall back
  // to scaling the normalized quadrant by the body half-extents.
  const pinOnePin = pins.find((pin) => pin.number === '1' || pin.number === 'A1');
  const pinOneMm = spec.pinOneMm ?? (pinOnePin
    ? { x: pinOnePin.xMm, y: pinOnePin.yMm, number: pinOnePin.number }
    : spec.pinOne
      ? {
          // Normalized across lead span, so scale by lead span not body.
          x: clamp(spec.pinOne.x, -1, 1) * (spec.leadSpanXmm ?? spec.bodyXmm) / 2,
          y: clamp(spec.pinOne.y, -1, 1) * (spec.leadSpanYmm ?? spec.bodyYmm) / 2,
          number: undefined,
        }
      : undefined);
  const base: Omit<NormalizedPackageSpec, 'specHash'> = {
    schemaVersion: PACKAGE_ASSEMBLY_SCHEMA_VERSION,
    templateId,
    terminalKind,
    family: spec.family,
    code: spec.code,
    material: spec.material,
    leadForm: spec.leadForm,
    bodyMm: { x: spec.bodyXmm, y: spec.bodyYmm, z: spec.bodyZmm },
    pitchMm: spec.pitchMm,
    pinCount: spec.pinCount,
    pins,
    thermalPads: (spec.thermalPads ?? []).map((p) => ({ number: p.number, xMm: p.xMm, yMm: p.yMm, widthMm: p.widthMm, heightMm: p.heightMm })),
    outlinePolygonMm: outline,
    outlineUsedForBody: Boolean(outline),
    outlineProvenance,
    pinOneMm,
    evidence: {
      height: override?.bodyZmm ? 'override' : spec.fieldProvenance?.height ?? 'inferred',
      material: override?.material ? 'override' : spec.fieldProvenance?.material ?? 'inferred',
      pins: spec.pinPositions?.length ? 'ipc' : 'generated',
    },
    dimensionSource: spec.dimensionSource,
    confidence: spec.confidence,
    fidelity: {
      chamferMm: override?.chamferMm ?? Math.min(0.35, Math.min(spec.bodyXmm, spec.bodyYmm) * 0.04),
      lidProfile: (templateId === 'ceramic-flatpack' || templateId === 'ceramic-qfp' ||
        templateId === 'ceramic-dip' || templateId === 'ceramic-discrete' ||
        templateId === 'lga-lands' || templateId === 'cga-columns' ||
        (!override?.templateId && spec.family === 'lcc'))
        ? 'stepped' : 'none',
      pinOneMarking: override?.pinOneMarking ?? true,
      bodyMaterial: bodyMaterial(spec).name,
      terminalMaterial: terminalMaterial(spec, templateId).name,
    },
    overrideApplied: override,
  };
  const canonical = JSON.stringify(base, (_key, value: unknown) =>
    typeof value === 'number' ? Math.round(value * 1e6) / 1e6 : value);
  return { ...base, specHash: sha256HexSync(new TextEncoder().encode(canonical)) };
}

const MLCC_BODY: AssemblyMaterial = { name: 'mlcc-ceramic-body', colorHex: '#b7895c', roughness: 0.5, metalness: 0.02 };
const RESISTOR_BODY: AssemblyMaterial = { name: 'chip-resistor-body', colorHex: '#2b3440', roughness: 0.46, metalness: 0.04 };
const TANTALUM_BODY: AssemblyMaterial = { name: 'tantalum-body', colorHex: '#242933', roughness: 0.52, metalness: 0.03 };
const INDUCTOR_BODY: AssemblyMaterial = { name: 'inductor-body', colorHex: '#3a3f47', roughness: 0.62, metalness: 0.05 };
const MELF_BODY: AssemblyMaterial = { name: 'melf-body', colorHex: '#b9483b', roughness: 0.38, metalness: 0.04 };

function bodyMaterial(spec: PackageSpec): AssemblyMaterial {
  // Match proceduralPackages body colors so STEP/CadQuery exports agree
  // with the viewer (MLCC tan, resistor dark, hermetic ceramic cream).
  if (spec.passiveKind === 'mlcc') return MLCC_BODY;
  if (spec.passiveKind === 'chip-resistor') return RESISTOR_BODY;
  if (spec.passiveKind === 'tantalum' || spec.material === 'tantalum') return TANTALUM_BODY;
  if (spec.passiveKind === 'inductor') return INDUCTOR_BODY;
  if (spec.passiveKind === 'melf') return MELF_BODY;
  return spec.material === 'ceramic' ? CERAMIC_BODY : PLASTIC_BODY;
}

function terminalMaterial(spec: PackageSpec, templateId?: PackageTemplateId): AssemblyMaterial {
  // Gold only for hermetic ceramic leaded packages. Chip terminations,
  // LGA lands, and CGA columns are solder/silver in the viewer and here.
  const hermeticCeramic = spec.material === 'ceramic' &&
    (templateId === 'ceramic-flatpack' || templateId === 'ceramic-qfp' ||
      templateId === 'ceramic-dip' || templateId === 'ceramic-discrete' ||
      spec.family === 'lcc');
  return hermeticCeramic ? GOLD_TERMINAL : SILVER_TERMINAL;
}

export function buildPackageAssembly(
  specIn: PackageSpec,
  override?: PackageAssemblyOverride,
): PackageAssembly {
  const spec: PackageSpec = override
    ? {
        ...specIn,
        material: override.material ?? specIn.material,
        bodyZmm: override.bodyZmm && override.bodyZmm > 0 ? override.bodyZmm : specIn.bodyZmm,
      }
    : specIn;
  const normalized = normalizePackageSpec(specIn, override);
  const solids: AssemblySolid[] = [];
  const bodyFootprint = chamferPolygon(
    normalized.outlinePolygonMm ?? rectPolygon(0, 0, spec.bodyXmm, spec.bodyYmm),
    normalized.fidelity.chamferMm,
  );
  const templateId = normalized.templateId;
  const ceramicHermetic = templateId === 'ceramic-flatpack' || templateId === 'ceramic-qfp' ||
    templateId === 'ceramic-dip' || templateId === 'ceramic-discrete' ||
    (!override?.templateId && spec.family === 'lcc');
  const arrayFamily = templateId === 'bga-balls' || templateId === 'lga-lands' ||
    templateId === 'cga-columns';

  const columnHeightMm = spec.columnHeightMm ?? 2.2;
  const ballRadiusMm = clamp(spec.pitchMm * 0.34, 0.09, 0.32);
  const liftMm = templateId === 'cga-columns' ? columnHeightMm
    : templateId === 'bga-balls' ? ballRadiusMm * 1.55 * 0.55
    : templateId === 'lga-lands' ? 0.04
    : ceramicHermetic ? (spec.family === 'lcc' && !override?.templateId ? 0 : 0.12)
    : spec.family === 'qfn' && !override?.templateId ? 0
    : normalized.terminalKind === 'perimeter-lead' ? 0.1
    : 0;
  // Allocate the declared/overridden total height across body + seal + lid
  // + lid step + pin-1 marking. Fidelity solids must not inflate bbox Z
  // beyond bodyZmm (array lift is inside that total, as before).
  const hasLid = ceramicHermetic || templateId === 'lga-lands' || templateId === 'cga-columns';
  const desiredLidMm = ceramicHermetic ? clamp(spec.bodyZmm * 0.2, 0.25, 0.45)
    : hasLid ? 0.18 : 0;
  const desiredSealMm = ceramicHermetic ? clamp(spec.bodyZmm * 0.14, 0.16, 0.35) : 0;
  const desiredStepMm = hasLid ? Math.min(0.12, desiredLidMm * 0.45) : 0;
  const desiredMarkingMm = normalized.fidelity.pinOneMarking && normalized.pinOneMm ? 0.025 : 0;
  // bodyZmm is total seated height, so standoff/lift is inside it for
  // every family (perimeter leads and hermetic ceramic included).
  const stackAvailableMm = Math.max(0.1, spec.bodyZmm - liftMm);
  const extrasDesiredMm = desiredLidMm + desiredSealMm + desiredStepMm + desiredMarkingMm;
  const extrasScale = extrasDesiredMm > 0
    ? Math.min(1, Math.max(0, stackAvailableMm - 0.05) / extrasDesiredMm)
    : 1;
  const lidHeightMm = desiredLidMm * extrasScale;
  const sealHeightMm = desiredSealMm * extrasScale;
  const lidStepHeightMm = desiredStepMm * extrasScale;
  const markingHeightMm = desiredMarkingMm * extrasScale;
  const bodyHeightMm = Math.max(0.05, stackAvailableMm - lidHeightMm - sealHeightMm -
    lidStepHeightMm - markingHeightMm);

  solids.push({
    name: 'body',
    role: 'body',
    material: bodyMaterial(spec),
    footprintMm: bodyFootprint,
    zBottomMm: liftMm,
    zTopMm: liftMm + bodyHeightMm,
  });
  let topMm = liftMm + bodyHeightMm;
  if (sealHeightMm > 0) {
    solids.push({
      name: 'seal-ring',
      role: 'seal-ring',
      material: SEAL_RING,
      footprintMm: scalePolygon(bodyFootprint, 0.9),
      zBottomMm: topMm,
      zTopMm: topMm + sealHeightMm,
    });
    topMm += sealHeightMm;
  }
  if (lidHeightMm > 0) {
    solids.push({
      name: 'lid',
      role: 'lid',
      material: templateId === 'lga-lands' || templateId === 'cga-columns' ? SILVER_LID : GOLD_LID,
      footprintMm: scalePolygon(bodyFootprint, templateId === 'lga-lands' || templateId === 'cga-columns' ? 0.72 : 0.8),
      zBottomMm: topMm,
      zTopMm: topMm + lidHeightMm,
    });
    topMm += lidHeightMm;
    // Stepped lid profile: a smaller raised plateau reads as a real
    // hermetic lid / heat-spreader step instead of a flat slab.
    if (lidStepHeightMm > 1e-6) {
      solids.push({
        name: 'lid-step',
        role: 'lid-step',
        material: templateId === 'lga-lands' || templateId === 'cga-columns' ? SILVER_LID : GOLD_LID,
        footprintMm: scalePolygon(bodyFootprint, templateId === 'lga-lands' || templateId === 'cga-columns' ? 0.52 : 0.58),
        zBottomMm: topMm,
        zTopMm: topMm + lidStepHeightMm,
      });
      topMm += lidStepHeightMm;
    }
  }

  const termMat = terminalMaterial(spec, templateId);
  for (const pin of normalized.pins) {
    const name = `terminal-${pin.number || 'unnamed'}`;
    if (normalized.terminalKind === 'column') {
      const radius = (spec.columnDiameterMm ?? clamp(spec.pitchMm * 0.4, 0.16, 0.51)) / 2;
      solids.push({
        name, role: 'terminal', material: termMat, pinNumber: pin.number,
        shape: 'cylinder', centerMm: { x: pin.xMm, y: pin.yMm }, radiusMm: radius,
        footprintMm: circlePolygon(pin.xMm, pin.yMm, radius),
        zBottomMm: 0, zTopMm: columnHeightMm,
      });
    } else if (normalized.terminalKind === 'ball') {
      solids.push({
        name, role: 'terminal', material: termMat, pinNumber: pin.number,
        shape: 'sphere', centerMm: { x: pin.xMm, y: pin.yMm }, radiusMm: ballRadiusMm,
        footprintMm: circlePolygon(pin.xMm, pin.yMm, ballRadiusMm),
        topFootprintMm: circlePolygon(pin.xMm, pin.yMm, ballRadiusMm * 0.55),
        zBottomMm: 0, zTopMm: ballRadiusMm * 1.55,
      });
    } else if (normalized.terminalKind === 'land') {
      const size = clamp(spec.pitchMm * 0.48, 0.18, 0.62);
      solids.push({
        name, role: 'terminal', material: termMat, pinNumber: pin.number,
        footprintMm: rectPolygon(pin.xMm, pin.yMm, pin.widthMm ?? size, pin.heightMm ?? size),
        zBottomMm: 0, zTopMm: 0.035,
      });
    } else if (normalized.terminalKind === 'termination') {
      // Component termination wraps the body end; the IPC pin primitive
      // is the PCB pad (often wider/longer than the body) and must not
      // become the exported terminal footprint.
      const pinPair = normalized.pins.length >= 2
        ? { dx: Math.abs(normalized.pins[1].xMm - normalized.pins[0].xMm), dy: Math.abs(normalized.pins[1].yMm - normalized.pins[0].yMm) }
        : null;
      const alongX = pinPair && (pinPair.dx > 0.01 || pinPair.dy > 0.01)
        ? pinPair.dx >= pinPair.dy : spec.bodyXmm >= spec.bodyYmm;
      const lengthMm = alongX ? spec.bodyXmm : spec.bodyYmm;
      const widthMm = Math.max(0.1, (alongX ? spec.bodyYmm : spec.bodyXmm) - normalized.fidelity.chamferMm);
      const termLen = clamp(spec.leadLengthMm ?? lengthMm * 0.22, 0.08, lengthMm * 0.45);
      const sign = Math.sign(alongX ? pin.xMm : pin.yMm) || 1;
      const centerAlong = sign * (lengthMm / 2 - termLen / 2);
      solids.push({
        name, role: 'terminal', material: termMat, pinNumber: pin.number,
        footprintMm: alongX
          ? rectPolygon(centerAlong, 0, termLen, widthMm)
          : rectPolygon(0, centerAlong, widthMm, termLen),
        zBottomMm: 0, zTopMm: spec.bodyZmm,
      });
    } else if (normalized.terminalKind === 'perimeter-lead') {
      const normalizedX = Math.abs(pin.xMm) / Math.max(spec.bodyXmm / 2, 0.01);
      const normalizedY = Math.abs(pin.yMm) / Math.max(spec.bodyYmm / 2, 0.01);
      const horizontal = normalizedX >= normalizedY;
      const leadWidth = spec.leadWidthMm ?? clamp(spec.pitchMm * 0.37, 0.12, 0.6);
      const thickness = spec.leadThicknessMm ?? clamp(spec.pitchMm * 0.13, 0.06, 0.2);
      const toe = horizontal ? Math.abs(pin.xMm) + (pin.widthMm ?? 0) / 2 : Math.abs(pin.yMm) + (pin.heightMm ?? 0) / 2;
      const bodyEdge = (horizontal ? spec.bodyXmm : spec.bodyYmm) / 2;
      const length = Math.max(0.25, toe - bodyEdge + 0.04);
      const sign = Math.sign(horizontal ? pin.xMm : pin.yMm) || 1;
      const centerAlong = sign * (bodyEdge + length / 2 - 0.04);
      const rectAt = (along: number, len: number) => horizontal
        ? rectPolygon(along, pin.yMm, len, leadWidth)
        : rectPolygon(pin.xMm, along, leadWidth, len);
      // Formed gull-wing profile as three solids: solder foot on the pad,
      // riser at the heel, shoulder into the body at standoff height.
      // Flat/unformed families (ceramic flatpack, LCC) keep a single foot.
      const unformed = templateId === 'ceramic-flatpack' ||
        (!override?.templateId && spec.family === 'lcc') ||
        /unformed|flat/i.test(spec.leadForm ?? '');
      if (unformed || length < 0.45) {
        solids.push({
          name, role: 'terminal', material: termMat, pinNumber: pin.number, segment: 'foot',
          footprintMm: rectAt(centerAlong, length),
          zBottomMm: 0, zTopMm: thickness,
        });
      } else {
        const footLen = Math.max(0.2, length * 0.45);
        const shoulderZ = Math.max(thickness + 0.05, liftMm + Math.min(0.35, spec.bodyZmm * 0.25));
        const footCenter = sign * (bodyEdge + length - footLen / 2 - 0.04);
        const heelAlong = sign * (bodyEdge + length - footLen);
        const shoulderLen = Math.max(0.15, length - footLen);
        const shoulderCenter = sign * (bodyEdge + shoulderLen / 2 - 0.04);
        solids.push({
          name: `${name}-foot`, role: 'terminal', material: termMat, pinNumber: pin.number, segment: 'foot',
          footprintMm: rectAt(footCenter, footLen), zBottomMm: 0, zTopMm: thickness,
        });
        solids.push({
          name: `${name}-riser`, role: 'terminal', material: termMat, pinNumber: pin.number, segment: 'riser',
          footprintMm: rectAt(heelAlong, Math.max(thickness, 0.08)), zBottomMm: 0, zTopMm: shoulderZ,
        });
        solids.push({
          name: `${name}-shoulder`, role: 'terminal', material: termMat, pinNumber: pin.number, segment: 'shoulder',
          footprintMm: rectAt(shoulderCenter, shoulderLen),
          zBottomMm: shoulderZ - thickness, zTopMm: shoulderZ,
        });
      }
    }
  }
  for (const pad of normalized.thermalPads) {
    solids.push({
      name: `thermal-${pad.number || 'pad'}`,
      role: 'thermal-pad',
      material: SILVER_TERMINAL,
      pinNumber: pad.number,
      footprintMm: rectPolygon(pad.xMm, pad.yMm, pad.widthMm ?? spec.exposedPadXmm ?? 1, pad.heightMm ?? spec.exposedPadYmm ?? 1),
      zBottomMm: 0,
      zTopMm: 0.08,
    });
  }
  if (!normalized.thermalPads.length && spec.exposedPadXmm && spec.exposedPadYmm &&
      (spec.family === 'qfn' || arrayFamily)) {
    solids.push({
      name: 'thermal-pad',
      role: 'thermal-pad',
      material: SILVER_TERMINAL,
      footprintMm: rectPolygon(0, 0, spec.exposedPadXmm, spec.exposedPadYmm),
      zBottomMm: 0,
      zTopMm: 0.08,
    });
  }

  if (normalized.fidelity.pinOneMarking && normalized.pinOneMm && markingHeightMm > 1e-6) {
    const radius = Math.min(
      clamp(Math.min(spec.bodyXmm, spec.bodyYmm) * 0.055, 0.12, 0.55),
      Math.max(0.01, Math.min(spec.bodyXmm, spec.bodyYmm) / 2 - 0.01),
    );
    const mx = clamp(normalized.pinOneMm.x, -spec.bodyXmm / 2 + radius, spec.bodyXmm / 2 - radius);
    const my = clamp(normalized.pinOneMm.y, -spec.bodyYmm / 2 + radius, spec.bodyYmm / 2 - radius);
    solids.push({
      name: 'pin-one-marking',
      role: 'marking',
      shape: 'cylinder',
      centerMm: { x: mx, y: my },
      radiusMm: radius,
      material: spec.material === 'ceramic'
        ? { name: 'marking-ink', colorHex: '#2b2b2b', roughness: 0.7, metalness: 0 }
        : { name: 'marking-ink', colorHex: '#e8e8e8', roughness: 0.7, metalness: 0 },
      footprintMm: circlePolygon(mx, my, radius, 20),
      zBottomMm: topMm,
      zTopMm: topMm + markingHeightMm,
    });
  }

  const bboxMm = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const solid of solids) {
    for (const pt of [...solid.footprintMm, ...(solid.topFootprintMm ?? [])]) {
      bboxMm.minX = Math.min(bboxMm.minX, pt.x);
      bboxMm.maxX = Math.max(bboxMm.maxX, pt.x);
      bboxMm.minY = Math.min(bboxMm.minY, pt.y);
      bboxMm.maxY = Math.max(bboxMm.maxY, pt.y);
    }
    bboxMm.minZ = Math.min(bboxMm.minZ, solid.zBottomMm);
    bboxMm.maxZ = Math.max(bboxMm.maxZ, solid.zTopMm);
  }

  const manifest: Record<string, unknown> = {
    schemaVersion: PACKAGE_ASSEMBLY_SCHEMA_VERSION,
    generator: 'pcb-3d-studio TypeScript analytic B-rep STEP generator (CadQuery unavailable in browser runtime)',
    templateId: normalized.templateId,
    terminalKind: normalized.terminalKind,
    family: normalized.family,
    code: normalized.code,
    specHash: normalized.specHash,
    specKey: packageSpecKey(spec),
    dimensionSource: normalized.dimensionSource ?? null,
    outlineUsedForBody: normalized.outlineUsedForBody,
    pinCount: normalized.pinCount,
    terminalSolids: solids.filter((s) => s.role === 'terminal').length,
    terminalPins: solids.filter((s) => s.role === 'terminal' && (!s.segment || s.segment === 'foot')).length,
    analyticSolids: solids.filter((s) => s.shape === 'cylinder' || s.shape === 'sphere').length,
    formedLeadSegments: solids.filter((s) => s.segment && s.segment !== 'foot').length,
    outlineProvenance: normalized.outlineProvenance,
    pinOneMm: normalized.pinOneMm ?? null,
    evidence: normalized.evidence,
    confidence: normalized.confidence,
    fidelity: normalized.fidelity,
    overrideApplied: normalized.overrideApplied ?? null,
    thermalPadSolids: solids.filter((s) => s.role === 'thermal-pad').length,
    solidCount: solids.length,
    materials: [...new Map(solids.map((s) => [s.material.name, s.material])).values()],
    bboxMm,
    notes: [
      'Pin coordinates are package-local mm from the IPC-2581 <Package> definition when present.',
      'Perimeter leads export as formed foot/riser/shoulder solids (unformed families: single foot).',
      'Columns/balls export as analytic cylindrical/spherical STEP surfaces; colors ride styled items per solid.',
    ],
  };
  return { normalized, solids, bboxMm, manifest };
}

export function validatePackageAssembly(assembly: PackageAssembly): string[] {
  const problems: string[] = [];
  const { normalized, solids, bboxMm } = assembly;
  if (!solids.some((s) => s.role === 'body')) problems.push('missing body solid');
  const terminals = solids.filter((s) => s.role === 'terminal');
  // One foot (or unsegmented) solid per pin; pin numbers may repeat in
  // grid naming (A1..Z27 cycles), so count solids, not distinct names.
  const terminalPins = terminals.filter((s) => !s.segment || s.segment === 'foot').length;
  if (normalized.terminalKind !== 'none' && terminalPins !== normalized.pins.length) {
    problems.push(`terminal pins ${terminalPins} != pins ${normalized.pins.length}`);
  }
  for (const solid of terminals) {
    if ((solid.shape === 'cylinder' || solid.shape === 'sphere') &&
        (!solid.centerMm || !(solid.radiusMm && solid.radiusMm > 0))) {
      problems.push(`analytic solid ${solid.name} missing centre/radius`);
    }
  }
  const seen = new Set<string>();
  for (const solid of solids) {
    if (solid.footprintMm.length < 3) problems.push(`solid ${solid.name} footprint < 3 points`);
    if (!(solid.zTopMm > solid.zBottomMm)) problems.push(`solid ${solid.name} non-positive height`);
    if (!/^#[0-9a-f]{6}$/i.test(solid.material.colorHex)) problems.push(`solid ${solid.name} bad color`);
    for (const pt of solid.footprintMm) {
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) problems.push(`solid ${solid.name} non-finite point`);
    }
    if (solid.role === 'terminal' && solid.pinNumber) {
      const key = `${solid.pinNumber}:${solid.segment ?? ''}:${solid.footprintMm[0]?.x.toFixed(4)},${solid.footprintMm[0]?.y.toFixed(4)}:${solid.zBottomMm.toFixed(4)}`;
      if (seen.has(key)) problems.push(`duplicate terminal ${key}`);
      seen.add(key);
    }
  }
  if (![bboxMm.minX, bboxMm.maxX, bboxMm.minY, bboxMm.maxY, bboxMm.minZ, bboxMm.maxZ].every(Number.isFinite)) {
    problems.push('non-finite bbox');
  }
  return problems;
}

export { assemblyToStep, type StepSchema } from './packageStep';

/** Equivalent CadQuery script for downstream use where CadQuery exists. */
export function cadqueryScriptForAssembly(assembly: PackageAssembly): string {
  const lines: string[] = [
    '"""Generated by pcb-3d-studio from the IPC-2581 <Package> definition.',
    `Template: ${assembly.normalized.templateId}; spec hash: ${assembly.normalized.specHash}`,
    'Pin coordinates are package-local mm; depopulated/thermal/non-standard',
    'terminals come from the parsed coordinate list, not a hardcoded grid.',
    '"""',
    'import cadquery as cq',
    '',
    'assembly = cq.Assembly()',
    '',
  ];
  for (const solid of assembly.solids) {
    const height = solid.zTopMm - solid.zBottomMm;
    const pts = dedupeRing(solid.footprintMm);
    const varName = solid.name.replace(/[^A-Za-z0-9_]+/g, '_');
    lines.push(`# ${solid.name} (${solid.role}, ${solid.material.name} ${solid.material.colorHex})`);
    lines.push(`${varName} = (`);
    lines.push('    cq.Workplane("XY")');
    lines.push(`    .polyline([${pts.map((p) => `(${round6(p.x)}, ${round6(p.y)})`).join(', ')}])`);
    lines.push('    .close()');
    lines.push(`    .extrude(${round6(height)})`);
    lines.push(`    .translate((0, 0, ${round6(solid.zBottomMm)}))`);
    lines.push(')');
    lines.push(
      `assembly.add(${varName}, name=${JSON.stringify(solid.name)}, ` +
      `color=cq.Color(${JSON.stringify(solid.material.colorHex)}))`,
    );
    lines.push('');
  }
  lines.push('# STEP AP242 (assembly.save writes AP214/AP242 per OCC settings);');
  lines.push('# sub-solids and colors are preserved as separate assembly children.');
  lines.push('assembly.save("part.step")');
  lines.push('');
  return lines.join('\n');
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

// ---------------------------------------------------------------------------
// Bounded assembly cache keyed by spec key + schema version
// ---------------------------------------------------------------------------

export const PACKAGE_ASSEMBLY_CACHE_MAX = 128;
const assemblyCache = new Map<string, PackageAssembly>();
let assemblyCacheHits = 0;
let assemblyCacheMisses = 0;

export function getOrBuildPackageAssembly(
  spec: PackageSpec,
  override?: PackageAssemblyOverride,
): PackageAssembly {
  const key = `${PACKAGE_ASSEMBLY_SCHEMA_VERSION}:${packageSpecKey(spec)}:${override ? JSON.stringify(override) : ''}`;
  const cached = assemblyCache.get(key);
  if (cached) {
    assemblyCacheHits++;
    assemblyCache.delete(key);
    assemblyCache.set(key, cached);
    return cached;
  }
  assemblyCacheMisses++;
  const built = buildPackageAssembly(spec, override);
  assemblyCache.set(key, built);
  while (assemblyCache.size > PACKAGE_ASSEMBLY_CACHE_MAX) {
    const oldest = assemblyCache.keys().next().value;
    if (oldest === undefined) break;
    assemblyCache.delete(oldest);
  }
  return built;
}

export function getPackageAssemblyCacheStats(): { entries: number; hits: number; misses: number } {
  return { entries: assemblyCache.size, hits: assemblyCacheHits, misses: assemblyCacheMisses };
}

export function clearPackageAssemblyCache(): void {
  assemblyCache.clear();
  assemblyCacheHits = 0;
  assemblyCacheMisses = 0;
}
