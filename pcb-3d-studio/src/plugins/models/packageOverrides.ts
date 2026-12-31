/**
 * Per-package user overrides (persisted, sanitized) — light module so
 * the model pipeline can apply material/height overrides to the
 * viewer procedural spec without importing the assembly exporter.
 * Template/chamfer/pin-1-marking remain export-fidelity fields.
 */
import type { PackageAssemblyOverride, PackageTemplateId } from './packageAssembly';
import { packageSpecKey, type PackageSpec } from './packageSpec';
import { readAppStorage, writeAppStorage } from '../../utils/appStorage';

export const PACKAGE_OVERRIDES_CHANGED_EVENT = 'pcb3d:package-overrides-changed';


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
  const ok = writeAppStorage(PACKAGE_OVERRIDES_STORAGE_KEY, sanitizePackageOverrides(overrides), 1, storage).ok;
  if (ok && storage === undefined && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PACKAGE_OVERRIDES_CHANGED_EVENT));
  }
  return ok;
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



/** Apply the viewer-visible override fields (material, height) to a
 *  resolved spec. Returns the original spec when nothing applies. */
export function applyPackageOverrideToSpec(
  spec: PackageSpec,
  override: PackageAssemblyOverride | undefined,
): PackageSpec {
  if (!override || (override.material === undefined && override.bodyZmm === undefined)) {
    return spec;
  }
  return {
    ...spec,
    material: override.material ?? spec.material,
    bodyZmm: override.bodyZmm ?? spec.bodyZmm,
    fieldProvenance: {
      body: spec.fieldProvenance?.body ?? 'inferred',
      height: override.bodyZmm !== undefined ? 'override' : (spec.fieldProvenance?.height ?? 'inferred'),
      material: override.material !== undefined ? 'override' : (spec.fieldProvenance?.material ?? 'inferred'),
      pitch: spec.fieldProvenance?.pitch ?? 'inferred',
      pinOne: spec.fieldProvenance?.pinOne ?? 'inferred',
    },
    evidence: [...spec.evidence, 'User override applied to viewer model (material/height)'],
  };
}
