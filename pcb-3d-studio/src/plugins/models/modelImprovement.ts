/**
 * 3D-model improvement core: corpus fixtures, resolver-confidence
 * explanation, per-package user overrides, alignment preview geometry,
 * instancing/LOD planning, and deterministic visual-regression compare.
 *
 * Pure and dependency-light so every piece is unit-testable without a
 * renderer. Production wiring lives in RuntimeModelsPanel (diagnostics
 * compare / override editor / alignment preview) and packageAssembly
 * (override-aware assembly builds).
 */
import {
  normalizePackageSpec,
  resolvePackageTemplate,
  type PackageAssemblyOverride,
  type PackageTemplateId,
} from './packageAssembly';
import { packageSpecKey, usableOutlinePolygon, type PackageSpec } from './packageSpec';
import { readAppStorage, writeAppStorage } from '../../utils/appStorage';

// ---------------------------------------------------------------------------
// Corpus fixtures: vendor-variant package shapes the resolver must handle
// ---------------------------------------------------------------------------

export interface ModelCorpusFixture {
  id: string;
  vendor: 'xpedition' | 'kicad' | 'altium' | 'generic';
  note: string;
  spec: PackageSpec;
  expectTemplate: PackageTemplateId;
  expectPinCount: number;
}

function baseSpec(partial: Partial<PackageSpec> & Pick<PackageSpec, 'family' | 'code'>): PackageSpec {
  return {
    material: 'plastic',
    leadForm: 'unknown',
    bodyXmm: 10,
    bodyYmm: 10,
    bodyZmm: 1.4,
    pinCount: 0,
    pitchMm: 0.5,
    confidence: 0.9,
    confidenceLabel: 'high',
    evidence: ['corpus fixture'],
    source: 'ipc-geometry',
    dimensionSource: 'ipc package definition',
    ...partial,
  };
}

function gridPins(
  cols: number,
  rows: number,
  pitch: number,
  skip?: (row: number, col: number) => boolean,
): NonNullable<PackageSpec['pinPositions']> {
  const pins: NonNullable<PackageSpec['pinPositions']> = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (skip?.(row, col)) continue;
      pins.push({
        number: `${String.fromCharCode(65 + (row % 26))}${col + 1}`,
        xMm: (col - (cols - 1) / 2) * pitch,
        yMm: ((rows - 1) / 2 - row) * pitch,
        widthMm: pitch * 0.5,
        heightMm: pitch * 0.5,
      });
    }
  }
  return pins;
}

function perimeterPins(perSide: number, span: number, pitch: number): NonNullable<PackageSpec['pinPositions']> {
  const pins: NonNullable<PackageSpec['pinPositions']> = [];
  const sides: Array<(offset: number) => { xMm: number; yMm: number }> = [
    (o) => ({ xMm: -span / 2, yMm: o }),
    (o) => ({ xMm: o, yMm: -span / 2 }),
    (o) => ({ xMm: span / 2, yMm: -o }),
    (o) => ({ xMm: -o, yMm: span / 2 }),
  ];
  for (const side of sides) {
    for (let i = 0; i < perSide; i++) {
      pins.push({ number: String(pins.length + 1), ...side((i - (perSide - 1) / 2) * pitch) });
    }
  }
  return pins;
}

/**
 * Deterministic corpus covering the shapes that historically broke model
 * generation: depopulated/thermal grids, mirrored bottom-side outlines,
 * rotated perimeter parts, inch-derived dims, courtyard outlines, and
 * non-standard pinouts across Xpedition/KiCad/Altium-style exports.
 */
export function buildModelCorpusFixtures(): ModelCorpusFixture[] {
  const cgaPins = gridPins(9, 9, 1.27, (r, c) => (r >= 3 && r <= 5 && c >= 3 && c <= 5) || (r === 0 && c === 0));
  const bgaPins = gridPins(16, 16, 0.8);
  const qfpPins = perimeterPins(16, 12, 0.5);
  const cfpPins = perimeterPins(6, 9.5, 1.27);
  return [
    {
      id: 'xpedition-cga-depop-thermal',
      vendor: 'xpedition',
      note: 'Depopulated CCGA grid, corner depop, thermal pad, package outline',
      expectTemplate: 'cga-columns',
      expectPinCount: cgaPins.length,
      spec: baseSpec({
        family: 'cga', code: 'CCGA81', material: 'ceramic', leadForm: 'column',
        bodyXmm: 12.7, bodyYmm: 12.7, bodyZmm: 4.2, pinCount: cgaPins.length, pitchMm: 1.27,
        pinPositions: cgaPins,
        thermalPads: [{ number: 'EP', xMm: 0, yMm: 0, widthMm: 4, heightMm: 4 }],
        outlinePolygonMm: [
          { x: -6.35, y: -6.35 }, { x: 6.35, y: -6.35 }, { x: 6.35, y: 6.35 }, { x: -6.35, y: 6.35 },
        ],
        outlineSource: 'package-outline',
        pinOne: { x: -0.8, y: 0.8 },
      }),
    },
    {
      id: 'kicad-bga256',
      vendor: 'kicad',
      note: 'Full BGA grid, generated-pin fallback shape',
      expectTemplate: 'bga-balls',
      expectPinCount: 256,
      spec: baseSpec({
        family: 'bga', code: 'BGA256', leadForm: 'ball',
        bodyXmm: 15, bodyYmm: 15, bodyZmm: 1.4, pinCount: 256, pitchMm: 0.8,
        rows: 16, cols: 16, pinPositions: bgaPins,
        pinOne: { x: -0.8, y: 0.8 },
      }),
    },
    {
      id: 'altium-qfp64-courtyard',
      vendor: 'altium',
      note: 'QFP with oversized courtyard outline that must be rejected',
      expectTemplate: 'qfp',
      expectPinCount: 64,
      spec: baseSpec({
        family: 'qfp', code: 'LQFP64', leadForm: 'gull-wing',
        bodyXmm: 10, bodyYmm: 10, bodyZmm: 1.4, pinCount: 64, pitchMm: 0.5,
        pinPositions: qfpPins,
        outlinePolygonMm: [
          { x: -8, y: -8 }, { x: 8, y: -8 }, { x: 8, y: 8 }, { x: -8, y: 8 },
        ],
        outlineSource: 'assembly-outline',
        pinOne: { x: -1, y: 0.625 },
      }),
    },
    {
      id: 'xpedition-ceramic-flatpack',
      vendor: 'xpedition',
      note: 'Ceramic flatpack, unformed leads, gold lid/seal fidelity',
      expectTemplate: 'ceramic-flatpack',
      expectPinCount: 24,
      spec: baseSpec({
        family: 'ceramic-flatpack', code: 'CDFP24', material: 'ceramic', leadForm: 'flat',
        bodyXmm: 8.5, bodyYmm: 8.5, bodyZmm: 2.2, pinCount: 24, pitchMm: 1.27,
        pinPositions: cfpPins,
        pinOne: { x: -1, y: 0.67 },
      }),
    },
    {
      id: 'kicad-lga16-mirrored',
      vendor: 'kicad',
      note: 'Bottom-side LGA: outline mirrored, pin-1 flips with placement',
      expectTemplate: 'lga-lands',
      expectPinCount: 16,
      spec: baseSpec({
        family: 'lga', code: 'LGA16', material: 'ceramic', leadForm: 'land',
        bodyXmm: 5, bodyYmm: 5, bodyZmm: 1.1, pinCount: 16, pitchMm: 1.0,
        rows: 4, cols: 4,
        // Bottom-side mirror: pin coordinates flip in X, so A1 sits at +x.
        pinPositions: gridPins(4, 4, 1.0).map((p) => ({ ...p, xMm: -p.xMm })),
        pinOne: { x: 0.857, y: 0.857 },
      }),
    },
    {
      id: 'generic-nonstandard-pinout',
      vendor: 'generic',
      note: 'Same-number pins at distinct coordinates are kept',
      expectTemplate: 'generic',
      expectPinCount: 4,
      spec: baseSpec({
        family: 'generic', code: 'CUSTOM8', bodyXmm: 6, bodyYmm: 6, bodyZmm: 1.2,
        pinCount: 4, pitchMm: 2,
        pinPositions: [
          { number: '1', xMm: -2, yMm: 2 }, { number: '1', xMm: 2, yMm: 2 },
          { number: '2', xMm: -2, yMm: -2 }, { number: '3', xMm: 2, yMm: -2 },
        ],
        confidence: 0.45, confidenceLabel: 'low', source: 'generic-fallback',
        dimensionSource: undefined,
      }),
    },
  ];
}

// ---------------------------------------------------------------------------
// Resolver confidence explanation
// ---------------------------------------------------------------------------

export interface ResolverConfidenceExplanation {
  score: number;
  label: 'high' | 'medium' | 'low';
  templateId: PackageTemplateId;
  reasons: string[];
  warnings: string[];
  fallback: string;
}

export function explainResolverConfidence(
  spec: PackageSpec,
  override?: PackageAssemblyOverride,
): ResolverConfidenceExplanation {
  const normalized = normalizePackageSpec(spec, override);
  const reasons: string[] = [];
  const warnings: string[] = [];
  let score = spec.confidence;
  const conflicts = [...(spec.evidence ?? []), ...(spec.verificationEvidence ?? [])]
    .filter((entry) => entry.startsWith('Conflict:'));
  for (const conflict of conflicts) warnings.push(conflict);
  if (conflicts.length) score = Math.min(score, 0.74);
  if (normalized.evidence.pins === 'ipc') {
    reasons.push(`${normalized.pins.length} IPC pin coordinates drive terminal placement`);
    if (!conflicts.length) score = Math.min(1, score + 0.05);
  } else if (normalized.terminalKind !== 'none') {
    warnings.push('Pins generated from grid/perimeter rules, not IPC coordinates');
    score -= 0.12;
  }
  if (normalized.outlineProvenance.verdict === 'body') {
    reasons.push(`Outline trusted as body (${normalized.outlineProvenance.source}, ${(normalized.outlineProvenance.confidence * 100).toFixed(0)}%)`);
  } else if (normalized.outlineProvenance.verdict === 'rejected-courtyard-or-mismatch') {
    warnings.push('Outline rejected as courtyard/mismatch; rectangular body used');
    score -= 0.05;
  } else {
    warnings.push('No IPC outline; body is a chamfered rectangle from spec dims');
  }
  if (normalized.evidence.height === 'parsed' || normalized.evidence.height === 'standard' || normalized.evidence.height === 'override') reasons.push(`Height provenance: ${normalized.evidence.height}`);
  else { warnings.push('Height inferred from family defaults'); score -= 0.06; }
  if (normalized.evidence.material === 'inferred' || normalized.evidence.material === 'conflict') warnings.push(`Material provenance: ${normalized.evidence.material}; lid/terminal finish may be wrong`);
  else reasons.push(`Material ${normalized.material} provenance: ${normalized.evidence.material}`);
  if (normalized.pinOneMm) reasons.push(`Pin-1 at ${normalized.pinOneMm.x.toFixed(2)}, ${normalized.pinOneMm.y.toFixed(2)} mm`);
  else warnings.push('No pin-1 marker location; alignment unverified');
  if (override) reasons.push('User override applied (template/material/height/fidelity)');
  if (spec.source === 'generic-fallback') {
    warnings.push('Generic fallback resolution; verify family and dims manually');
    score -= 0.15;
  }
  score = Math.max(0, Math.min(1, score));
  return {
    score,
    label: score >= 0.8 ? 'high' : score >= 0.55 ? 'medium' : 'low',
    templateId: normalized.templateId,
    reasons,
    warnings,
    fallback: spec.source === 'generic-fallback'
      ? 'Procedural geometry from parsed pins; assign a vault/KiCad model for exactness'
      : normalized.evidence.pins === 'ipc'
        ? 'Procedural viewer geometry from the same parsed pins/outline'
        : 'Procedural generated-pin geometry; assign a vault/KiCad model for exactness',
  };
}

// ---------------------------------------------------------------------------
// Per-package user overrides (persisted, sanitized)
// ---------------------------------------------------------------------------

export const PACKAGE_OVERRIDES_STORAGE_KEY = 'dla-pcb3d-package-overrides-v1';
export type PackageOverridesMap = Record<string, PackageAssemblyOverride>;

const TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'cga-columns', 'lga-lands', 'bga-balls', 'ceramic-flatpack', 'ceramic-qfp',
  'qfp', 'flatpack', 'ceramic-dip', 'ceramic-discrete', 'perimeter-leads',
  'chip-terminations', 'generic',
]);
const MATERIALS: ReadonlySet<string> = new Set([
  'plastic', 'ceramic', 'metal-lid', 'tantalum', 'electrolytic', 'unknown',
]);

export function sanitizePackageOverride(raw: unknown): PackageAssemblyOverride | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  const out: PackageAssemblyOverride = {};
  if (typeof input.templateId === 'string' && TEMPLATE_IDS.has(input.templateId)) {
    out.templateId = input.templateId as PackageTemplateId;
  }
  if (typeof input.material === 'string' && MATERIALS.has(input.material)) {
    out.material = input.material as PackageSpec['material'];
  }
  if (typeof input.bodyZmm === 'number' && Number.isFinite(input.bodyZmm) && input.bodyZmm > 0 && input.bodyZmm <= 50) {
    out.bodyZmm = input.bodyZmm;
  }
  if (typeof input.chamferMm === 'number' && Number.isFinite(input.chamferMm) && input.chamferMm >= 0 && input.chamferMm <= 2) {
    out.chamferMm = input.chamferMm;
  }
  if (typeof input.pinOneMarking === 'boolean') out.pinOneMarking = input.pinOneMarking;
  return Object.keys(out).length ? out : null;
}

export function sanitizePackageOverrides(raw: unknown): PackageOverridesMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: PackageOverridesMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= 500) break;
    const clean = sanitizePackageOverride(value);
    if (clean && key.length <= 300 && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
      out[key] = clean;
    }
  }
  return out;
}

function isOverridesMap(raw: unknown): raw is PackageOverridesMap {
  return sanitizePackageOverrides(raw) !== null && typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

export function loadPackageOverrides(
  storage?: Pick<Storage, 'getItem'> | null,
): PackageOverridesMap {
  const loaded = readAppStorage<PackageOverridesMap>(
    PACKAGE_OVERRIDES_STORAGE_KEY,
    { version: 1, defaultValue: {}, validate: isOverridesMap },
    storage,
  );
  return sanitizePackageOverrides(loaded);
}

export function savePackageOverrides(
  overrides: PackageOverridesMap,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  return writeAppStorage(PACKAGE_OVERRIDES_STORAGE_KEY, sanitizePackageOverrides(overrides), 1, storage).ok;
}

/** Stable override identity: survives resolver dim/material drift. */
export function stablePackageOverrideKey(spec: PackageSpec): string {
  return ['ovr1', spec.family, spec.code, spec.subtype ?? '', spec.passiveKind ?? '',
    spec.pinCount, Math.round(spec.pitchMm * 100)].join(':');
}
export function overrideForSpec(
  overrides: PackageOverridesMap,
  spec: PackageSpec,
): PackageAssemblyOverride | undefined {
  return overrides[stablePackageOverrideKey(spec)] ?? overrides[packageSpecKey(spec)];
}

export function withPackageOverride(
  overrides: PackageOverridesMap,
  spec: PackageSpec,
  override: PackageAssemblyOverride | null,
): PackageOverridesMap {
  const next = { ...overrides };
  const key = stablePackageOverrideKey(spec);
  const clean = override ? sanitizePackageOverride(override) : null;
  if (clean) next[key] = clean;
  else delete next[key];
  delete next[packageSpecKey(spec)]; // migrate legacy key
  return next;
}

// ---------------------------------------------------------------------------
// Alignment preview geometry
// ---------------------------------------------------------------------------

export interface AlignmentPreview {
  bodyPolygonMm: Array<{ x: number; y: number }>;
  pinsMm: Array<{ number: string; x: number; y: number }>;
  pinOneMm: { x: number; y: number } | null;
  bboxMm: { minX: number; minY: number; maxX: number; maxY: number };
  rotationDeg: number;
  mirrored: boolean;
}

/**
 * Plan-view alignment geometry for a placement rotation/mirror, so the
 * diagnostics preview shows exactly where pin-1 and terminals land before
 * the user trusts a model assignment.
 */
export function buildAlignmentPreview(
  spec: PackageSpec,
  opts: { rotationDeg?: number; mirrored?: boolean; override?: PackageAssemblyOverride } = {},
): AlignmentPreview {
  const normalized = normalizePackageSpec(spec, opts.override);
  const rotationDeg = ((opts.rotationDeg ?? 0) % 360 + 360) % 360;
  const mirrored = Boolean(opts.mirrored);
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const transform = (x: number, y: number) => {
    const mx = mirrored ? -x : x;
    return { x: mx * cos - y * sin, y: mx * sin + y * cos };
  };
  const outline = usableOutlinePolygon(spec);
  const body = outline ?? [
    { x: -spec.bodyXmm / 2, y: -spec.bodyYmm / 2 },
    { x: spec.bodyXmm / 2, y: -spec.bodyYmm / 2 },
    { x: spec.bodyXmm / 2, y: spec.bodyYmm / 2 },
    { x: -spec.bodyXmm / 2, y: spec.bodyYmm / 2 },
  ];
  const bodyPolygonMm = body.map((p) => transform(p.x, p.y));
  const pinsMm = normalized.pins.map((p) => ({ number: p.number, ...transform(p.xMm, p.yMm) }));
  const pinOneMm = normalized.pinOneMm ? transform(normalized.pinOneMm.x, normalized.pinOneMm.y) : null;
  const bboxMm = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const pt of bodyPolygonMm) {
    bboxMm.minX = Math.min(bboxMm.minX, pt.x); bboxMm.maxX = Math.max(bboxMm.maxX, pt.x);
    bboxMm.minY = Math.min(bboxMm.minY, pt.y); bboxMm.maxY = Math.max(bboxMm.maxY, pt.y);
  }
  for (const pt of pinsMm) {
    bboxMm.minX = Math.min(bboxMm.minX, pt.x); bboxMm.maxX = Math.max(bboxMm.maxX, pt.x);
    bboxMm.minY = Math.min(bboxMm.minY, pt.y); bboxMm.maxY = Math.max(bboxMm.maxY, pt.y);
  }
  return {
    bodyPolygonMm,
    pinsMm,
    pinOneMm,
    bboxMm,
    rotationDeg,
    mirrored,
  };
}

// ---------------------------------------------------------------------------
// Instancing / LOD / memory planning
// ---------------------------------------------------------------------------

export interface ModelInstanceGroupInput {
  key: string;
  spec: PackageSpec;
  count: number;
}

export interface ModelLodPlanEntry {
  key: string;
  count: number;
  quality: 'high' | 'balanced' | 'performance' | 'far';
  instanced: boolean;
  estimatedTriangles: number;
  estimatedBytes: number;
}

export interface ModelLodPlan {
  entries: ModelLodPlanEntry[];
  totalInstances: number;
  totalEstimatedTriangles: number;
  totalEstimatedBytes: number;
  cacheBudgetBytes: number;
  overBudget: boolean;
}

function estimateTriangles(spec: PackageSpec, quality: ModelLodPlanEntry['quality']): number {
  const terminals = Math.max(spec.pinCount, spec.pinPositions?.length ?? 0);
  const perTerminal = quality === 'high' ? 96 : quality === 'balanced' ? 48 : quality === 'performance' ? 24 : 2;
  const body = quality === 'far' ? 12 : 240;
  return body + terminals * perTerminal;
}

/**
 * Deterministic LOD/instancing plan: repeated packages instance one
 * template, distant/small-on-screen packages drop quality tiers, and the
 * retained-template estimate is checked against a memory budget.
 */
export function planModelInstancing(
  groups: readonly ModelInstanceGroupInput[],
  opts: { boardDiagonalMm?: number; cameraDistanceMm?: number; cacheBudgetBytes?: number } = {},
): ModelLodPlan {
  const boardDiagonalMm = opts.boardDiagonalMm ?? 300;
  const cameraDistanceMm = opts.cameraDistanceMm ?? boardDiagonalMm * 1.2;
  const cacheBudgetBytes = opts.cacheBudgetBytes ?? 96 * 1024 * 1024;
  const entries: ModelLodPlanEntry[] = groups.map((group) => {
    const count = Number.isFinite(group.count) ? Math.max(0, Math.floor(group.count)) : 0;
    const screenFraction = Math.max(group.spec.bodyXmm, group.spec.bodyYmm) / Math.max(cameraDistanceMm, 1);
    const quality: ModelLodPlanEntry['quality'] =
      screenFraction < 0.004 ? 'far'
        : screenFraction < 0.012 || count >= 200 ? 'performance'
          : screenFraction < 0.04 || count >= 50 ? 'balanced'
            : 'high';
    const templateTriangles = estimateTriangles(group.spec, quality);
    return {
      key: group.key,
      count,
      quality,
      instanced: count > 1,
      // Instanced groups pay the template once, not per placement.
      estimatedTriangles: count === 0 ? 0 : count > 1 ? templateTriangles : templateTriangles * count,
      estimatedBytes: count === 0 ? 0 : templateTriangles * 36,
    };
  });
  const totalEstimatedBytes = entries.reduce((sum, e) => sum + e.estimatedBytes, 0);
  return {
    entries,
    totalInstances: entries.reduce((sum, e) => sum + e.count, 0),
    totalEstimatedTriangles: entries.reduce((sum, e) => sum + e.estimatedTriangles, 0),
    totalEstimatedBytes,
    cacheBudgetBytes,
    overBudget: totalEstimatedBytes > cacheBudgetBytes,
  };
}

// ---------------------------------------------------------------------------
// Deterministic visual regression
// ---------------------------------------------------------------------------

export interface VisualRegressionView {
  id: 'top' | 'bottom' | 'xray' | 'accessory';
  camera: { azimuthDeg: number; polarDeg: number; distanceScale: number };
  dpr: number;
  seed: string;
}

export const VISUAL_REGRESSION_VIEWS: readonly VisualRegressionView[] = Object.freeze([
  { id: 'top', camera: { azimuthDeg: 0, polarDeg: 8, distanceScale: 1.25 }, dpr: 1, seed: 'testcase10-top' },
  { id: 'bottom', camera: { azimuthDeg: 180, polarDeg: 172, distanceScale: 1.25 }, dpr: 1, seed: 'testcase10-bottom' },
  { id: 'xray', camera: { azimuthDeg: 35, polarDeg: 55, distanceScale: 1.1 }, dpr: 1, seed: 'testcase10-xray' },
  { id: 'accessory', camera: { azimuthDeg: -35, polarDeg: 55, distanceScale: 1.1 }, dpr: 1, seed: 'accessory-fit' },
]);

export interface FrameCompareResult {
  pass: boolean;
  changedPixelRatio: number;
  meanChannelDelta: number;
  maxChannelDelta: number;
  comparedPixels: number;
}

/**
 * Tolerance compare for deterministic screenshot baselines. Pixel data is
 * RGBA; a pixel counts as changed when any channel moves beyond
 * channelTolerance, and the frame passes under maxChangedRatio.
 */
export function compareRgbaFrames(
  baseline: Uint8ClampedArray | readonly number[],
  actual: Uint8ClampedArray | readonly number[],
  opts: { channelTolerance?: number; maxChangedRatio?: number } = {},
): FrameCompareResult {
  const channelTolerance = opts.channelTolerance ?? 12;
  const maxChangedRatio = opts.maxChangedRatio ?? 0.002;
  const pixels = Math.floor(Math.min(baseline.length, actual.length) / 4);
  if (!pixels || baseline.length !== actual.length) {
    return { pass: false, changedPixelRatio: 1, meanChannelDelta: 255, maxChannelDelta: 255, comparedPixels: pixels };
  }
  let changed = 0;
  let deltaSum = 0;
  let maxDelta = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    let pixelChanged = false;
    for (let channel = 0; channel < 4; channel++) {
      const delta = Math.abs(baseline[i + channel] - actual[i + channel]);
      deltaSum += delta;
      if (delta > maxDelta) maxDelta = delta;
      if (delta > channelTolerance) pixelChanged = true;
    }
    if (pixelChanged) changed++;
  }
  const changedPixelRatio = changed / pixels;
  return {
    pass: changedPixelRatio <= maxChangedRatio,
    changedPixelRatio,
    meanChannelDelta: deltaSum / (pixels * 4),
    maxChannelDelta: maxDelta,
    comparedPixels: pixels,
  };
}

export { resolvePackageTemplate };
