import {
  resolvePackageSpec,
  type PackageFamily,
  type PackageResolveInput,
  type PackageSpec,
} from './packageSpec';
import { getDefaultLocalStorage, safeStorageSet } from '../../utils/safeStorage';

/**
 * Iterative footprint-signature learning.
 *
 * A confirmed identification (MIL part-number decode, vault/manual mapping,
 * or a high-confidence standard decode) yields a signature: pin count,
 * rotation-normalized body/span dimensions, pitch, normalized pad layout,
 * and package-token pattern. Later unknown packages whose footprint matches
 * a signature reuse that canonical package identity (and therefore its
 * model asset) instead of falling through to a generic/DFN guess.
 *
 * Seeds cover the hermetic discretes whose vendor names are misleading
 * (SMD-0.2 / SMD-0.5 under TRXDFN/DIODFN names, UB/UBC, Keystone 5015).
 * Matching is deliberately strict: pin count must agree, dimensions must
 * be close under 0°/90° rotation, and a token pattern (when present) must
 * match — a 5962 case letter alone never creates or matches a signature.
 */

export type SignatureSource = 'seed' | 'mil-pn' | 'vault' | 'manual' | 'learned';

export interface FootprintSignature {
  id: string;
  canonical: string;
  family: PackageFamily;
  subtype?: string;
  designation: string;
  material: PackageSpec['material'];
  leadForm: PackageSpec['leadForm'];
  construction?: string;
  pinCount: number;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm: number;
  spanXmm?: number;
  spanYmm?: number;
  pitchMm?: number;
  /** Normalized pad centres, centred and scaled by span, sorted. */
  padLayout?: Array<{ x: number; y: number }>;
  /** Regex source matched against the normalized package name. */
  tokenPattern?: string;
  source: SignatureSource;
  confidence: number;
  createdAt: number;
}

export interface SignatureMatch {
  signature: FootprintSignature;
  score: number;
  evidence: string[];
}

export const FOOTPRINT_SIGNATURES_STORAGE_KEY = 'dla-pcb3d-footprint-signatures-v1';

export const SEED_FOOTPRINT_SIGNATURES: readonly FootprintSignature[] = [
  {
    id: 'seed-smd-0.5', canonical: 'SMD-0.5', family: 'ceramic-discrete', subtype: 'SMD-0.5',
    designation: 'SMD-0.5 ceramic metal-sealed (CBCC1-N3)', material: 'ceramic', leadForm: 'no-lead',
    construction: 'ceramic metal-sealed bottom-terminal chip carrier, 3 bottom pads, case connected to collector terminal',
    pinCount: 3, bodyXmm: 10.16, bodyYmm: 7.62, bodyZmm: 3.05, pitchMm: 2.54,
    tokenPattern: '(?:DIODFN|TRX?DFN)3', source: 'seed', confidence: 0.93, createdAt: 0,
  },
  {
    id: 'seed-smd-0.2', canonical: 'SMD-0.2', family: 'ceramic-discrete', subtype: 'U8C',
    designation: 'SMD-0.2 ceramic-lid (U8C)', material: 'ceramic', leadForm: 'no-lead',
    construction: 'ceramic base and lid, bottom pads',
    pinCount: 3, bodyXmm: 7.95, bodyYmm: 5.41, bodyZmm: 2.69, pitchMm: 2.54,
    tokenPattern: '(?:DIODFN|TRX?DFN)3', source: 'seed', confidence: 0.92, createdAt: 0,
  },
  {
    id: 'seed-ubc', canonical: 'UBC', family: 'ceramic-discrete', subtype: 'UBC',
    designation: 'UBC hermetic ceramic-lid surface-mount', material: 'ceramic', leadForm: 'no-lead',
    construction: 'hermetic ceramic body and lid, 4 bottom pads (pad 4 = lid/shield)',
    pinCount: 4, bodyXmm: 3.08, bodyYmm: 2.45, bodyZmm: 1.57, pitchMm: 1.27,
    source: 'seed', confidence: 0.9, createdAt: 0,
  },
  {
    id: 'seed-keystone-5015', canonical: 'KEYSTONE-5015', family: 'testpoint-loop', subtype: '5015',
    designation: 'Keystone 5015 SMT test-point loop', material: 'metal-lid', leadForm: 'flat',
    construction: 'formed phosphor-bronze flat-wire loop, silver finish, two solder feet',
    pinCount: 2, bodyXmm: 2.67, bodyYmm: 1.02, bodyZmm: 1.52,
    tokenPattern: '(?:KEY|KEYSTONE|STP\\d*_KEY)[-_ ]?5015', source: 'seed', confidence: 0.96, createdAt: 0,
  },
];

function normalizedLayout(spec: PackageSpec): Array<{ x: number; y: number }> | undefined {
  const pts = spec.pinPositions;
  if (!pts || pts.length < 2) return undefined;
  const spanX = Math.max(...pts.map((p) => p.xMm)) - Math.min(...pts.map((p) => p.xMm));
  const spanY = Math.max(...pts.map((p) => p.yMm)) - Math.min(...pts.map((p) => p.yMm));
  const scale = Math.max(spanX, spanY);
  if (!(scale > 0)) return undefined;
  const cx = (Math.max(...pts.map((p) => p.xMm)) + Math.min(...pts.map((p) => p.xMm))) / 2;
  const cy = (Math.max(...pts.map((p) => p.yMm)) + Math.min(...pts.map((p) => p.yMm))) / 2;
  // Canonical orientation: long axis horizontal (rotation normalization).
  const rotate = spanY > spanX;
  return pts
    .map((p) => {
      const x = (p.xMm - cx) / scale;
      const y = (p.yMm - cy) / scale;
      return rotate ? { x: y, y: -x } : { x, y };
    })
    .sort((a, b) => a.x - b.x || a.y - b.y);
}

export function signatureFromSpec(
  spec: PackageSpec,
  input: Pick<PackageResolveInput, 'packageName' | 'partName'>,
  source: SignatureSource,
  now = Date.now(),
): FootprintSignature | null {
  if (spec.family === 'testpoint' || spec.family === 'generic') return null;
  if (spec.source === 'generic-fallback') return null;
  if (spec.confidence < 0.85) {
    // A vault/manual mapping confirms a model assignment, not the parsed
    // package identity. Weak specs may teach only when the package name
    // itself corroborates the spec code (SOIC-8 -> SOIC8); a heuristic
    // misparse (SOT-23 read as SOIC, CUSTOMPKG8 as generic) must not
    // self-learn and persist. Learned/MIL teaching always needs >= 0.85.
    if (source !== 'vault' && source !== 'manual') return null;
    if (spec.source === 'ipc-geometry') return null;
    const squash = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const name = squash(input.packageName);
    const code = squash(spec.code);
    if (!code || !name.includes(code)) return null;
  }
  const token = /([A-Z]{2,}\d*)/.exec(input.packageName.toUpperCase())?.[1];
  return {
    id: `${source}-${spec.code}-${spec.pinCount}`.toLowerCase(),
    canonical: spec.code,
    family: spec.family,
    subtype: spec.subtype,
    designation: spec.canonicalDesignation ?? spec.code,
    material: spec.material,
    leadForm: spec.leadForm,
    construction: spec.construction,
    pinCount: spec.pinCount,
    bodyXmm: spec.bodyXmm,
    bodyYmm: spec.bodyYmm,
    bodyZmm: spec.bodyZmm,
    spanXmm: spec.leadSpanXmm,
    spanYmm: spec.leadSpanYmm,
    pitchMm: spec.pitchMm,
    padLayout: normalizedLayout(spec),
    tokenPattern: token && token.length >= 3 ? token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : undefined,
    source,
    confidence: spec.confidence,
    createdAt: now,
  };
}

function dimScore(a: number, b: number, tolerance: number): number {
  const diff = Math.abs(a - b);
  if (diff > tolerance) return -Infinity;
  return 1 - diff / tolerance;
}

export function matchFootprintSignature(
  spec: PackageSpec,
  input: Pick<PackageResolveInput, 'packageName' | 'partName'>,
  signatures: readonly FootprintSignature[],
): SignatureMatch | null {
  const name = input.packageName.toUpperCase();
  let best: SignatureMatch | null = null;
  for (const sig of signatures) {
    if (sig.pinCount !== spec.pinCount) continue;
    if (sig.tokenPattern) { try { if (!new RegExp(sig.tokenPattern).test(name)) continue; } catch { continue; } }
    // Rotation-normalized body comparison (0° and 90°).
    const tolX = Math.max(0.45, sig.bodyXmm * 0.14);
    const tolY = Math.max(0.45, sig.bodyYmm * 0.14);
    const direct = Math.min(
      dimScore(spec.bodyXmm, sig.bodyXmm, tolX),
      dimScore(spec.bodyYmm, sig.bodyYmm, tolY),
    );
    const rotated = Math.min(
      dimScore(spec.bodyXmm, sig.bodyYmm, tolY),
      dimScore(spec.bodyYmm, sig.bodyXmm, tolX),
    );
    const bodyScore = Math.max(direct, rotated);
    if (!Number.isFinite(bodyScore)) continue;
    let score = 0.55 + bodyScore * 0.3;
    const evidence: string[] = [
      `Footprint signature ${sig.canonical} (${sig.source}): ${sig.pinCount} pins, body ${sig.bodyXmm.toFixed(2)}×${sig.bodyYmm.toFixed(2)} mm vs resolved ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm`,
    ];
    if (sig.tokenPattern) {
      score += 0.08;
      evidence.push(`Package token matches signature pattern ${sig.tokenPattern}`);
    }
    const layout = normalizedLayout(spec);
    if (layout && sig.padLayout && layout.length === sig.padLayout.length) {
      const meanErr = layout.reduce((sum, p, i) =>
        sum + Math.hypot(p.x - sig.padLayout![i].x, p.y - sig.padLayout![i].y), 0) / layout.length;
      if (meanErr > 0.22) continue;
      score += Math.max(0, 0.07 - meanErr * 0.2);
      evidence.push(`Pad layout matches signature (mean normalized error ${meanErr.toFixed(3)})`);
    }
    if (sig.pitchMm && spec.pitchMm && Math.abs(sig.pitchMm - spec.pitchMm) / sig.pitchMm <= 0.2) {
      score += 0.03;
    }
    score = Math.min(0.98, score);
    if (score >= 0.72 && (!best || score > best.score)) {
      best = { signature: sig, score, evidence };
    }
  }
  return best;
}

export function applySignatureMatch(spec: PackageSpec, match: SignatureMatch): PackageSpec {
  const sig = match.signature;
  if (spec.family === sig.family && spec.subtype === sig.subtype) {
    return {
      ...spec,
      evidence: [...spec.evidence, ...match.evidence, 'Signature confirms resolved package identity'],
    };
  }
  return {
    ...spec,
    family: sig.family,
    code: sig.canonical,
    subtype: sig.subtype,
    canonicalDesignation: sig.designation,
    construction: sig.construction ?? spec.construction,
    material: sig.material,
    leadForm: sig.leadForm,
    // Keep IPC pad positions/span; body follows the canonical outline,
    // rotated to the resolved orientation.
    bodyXmm: Math.abs(spec.bodyXmm - sig.bodyXmm) <= Math.abs(spec.bodyXmm - sig.bodyYmm) ? sig.bodyXmm : sig.bodyYmm,
    bodyYmm: Math.abs(spec.bodyXmm - sig.bodyXmm) <= Math.abs(spec.bodyXmm - sig.bodyYmm) ? sig.bodyYmm : sig.bodyXmm,
    bodyZmm: sig.bodyZmm,
    dimensionSource: `footprint signature (${sig.source}: ${sig.canonical})`,
    confidence: Math.max(spec.confidence, match.score),
    confidenceLabel: match.score >= 0.85 ? 'high' : 'medium',
    evidence: [
      ...spec.evidence,
      ...match.evidence,
      `Reused canonical package/model asset ${sig.canonical} via footprint signature (score ${match.score.toFixed(2)})`,
    ],
    verificationEvidence: [
      ...(spec.verificationEvidence ?? []),
      `Footprint-signature identification: ${sig.designation} from ${sig.source} signature`,
    ],
    source: 'standard-table',
  };
}

export interface ConfirmedIdentification {
  input: PackageResolveInput;
  spec: PackageSpec;
  confirmedBy: SignatureSource;
}

/** Learn signatures from confirmed identifications; de-duplicates by canonical+pinCount. */
export function learnFootprintSignatures(
  confirmed: readonly ConfirmedIdentification[],
  existing: readonly FootprintSignature[] = [],
  now = Date.now(),
): FootprintSignature[] {
  const byKey = new Map(existing.map((s) => [`${s.canonical}:${s.pinCount}:${Math.round(s.bodyXmm*10)}x${Math.round(s.bodyYmm*10)}:${s.source === 'seed' ? 'seed' : 'learned'}`, s]));
  for (const entry of confirmed) {
    const sig = signatureFromSpec(entry.spec, entry.input, entry.confirmedBy, now);
    if (!sig) continue;
    const key = `${sig.canonical}:${sig.pinCount}:${Math.round(sig.bodyXmm*10)}x${Math.round(sig.bodyYmm*10)}:${sig.source === 'seed' ? 'seed' : 'learned'}`;
    const prior = byKey.get(key);
    if (!prior || sig.confidence > prior.confidence) byKey.set(key, sig);
  }
  return [...byKey.values()];
}

const packageDefinitionIds = new WeakMap<object, number>();
let nextPackageDefinitionId = 1;

function packageDefinitionKey(definition: PackageResolveInput['packageDefinition']): string {
  if (!definition) return '';
  let id = packageDefinitionIds.get(definition);
  if (id === undefined) {
    id = nextPackageDefinitionId++;
    packageDefinitionIds.set(definition, id);
  }
  return `def${id}`;
}

/**
 * RefDes only influences resolution through its leading letter prefix
 * (R/C/L/D/TP/FD/RT/J…), whether a digit follows it, and a Keystone-5015
 * token embedded in it — never through its instance number. Collapsing
 * R1…R4000 to one class is what makes per-package dedupe possible.
 */
function refDesClass(refDes: string | undefined): string {
  const ref = (refDes ?? '').trim().toUpperCase();
  const prefix = /^[A-Z]+/.exec(ref)?.[0] ?? '';
  const digitAfter = /^\d/.test(ref.slice(prefix.length)) ? '1' : '0';
  const keystone = /(?:STP\d*[_-]?KEY|KEYSTONE|KEY)[-_ ]?5015/.test(ref) ? 'K' : '';
  // Keystone detection also reads KEY/TEST/STP/TP/5015 substrings anywhere
  // in the refDes, not just its prefix.
  const substrings = ['KEY', 'TEST', 'STP', 'TP', '5015']
    .filter((token) => ref.includes(token))
    .join(',');
  return `${prefix}${digitAfter}${keystone}:${substrings}`;
}

const round6 = (value: number | null | undefined): number | null =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.round(value * 1e6) / 1e6;

/**
 * Exact key over every input field resolvePackageSpec actually reads.
 * Components sharing a key resolve identically, so a component-heavy board
 * resolves once per unique package/footprint instead of once per placement.
 * Placement position itself is excluded; pads enter as placement-relative
 * offsets (the only form resolution uses). Package definitions key by
 * object identity — the pipeline passes one shared definition per package.
 */
export function packageResolveInputKey(input: PackageResolveInput): string {
  const definition = input.packageDefinition ?? null;
  const definitionPins = definition?.pins.length ? definition.pins.length : 0;
  let padKey: unknown = null;
  if (!definitionPins && input.placement && input.pads?.length) {
    const placement = input.placement;
    padKey = [
      placement.side,
      round6(placement.rotationDeg),
      input.pads
        .filter((pad) => pad.componentRef === placement.refDes)
        .map((pad) => [
          pad.pin ?? '',
          round6(pad.x - placement.x),
          round6(pad.y - placement.y),
          round6(pad.widthMm),
          round6(pad.heightMm),
        ]),
    ];
  }
  return JSON.stringify([
    input.packageName,
    input.partName ?? '',
    refDesClass(input.refDes),
    input.pinCount ?? 0,
    input.attributes
      ? Object.entries(input.attributes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      : [],
    packageDefinitionKey(definition),
    round6(input.componentHeightMm),
    input.placeholderMm
      ? [
          round6(input.placeholderMm.x),
          round6(input.placeholderMm.y),
          round6(input.placeholderMm.z),
          round6(input.placeholderMm.rotationDeg),
        ]
      : null,
    padKey,
  ]);
}

function isWeakSpec(spec: PackageSpec): boolean {
  return spec.family === 'generic' || spec.confidence < 0.85 ||
    (spec.family === 'qfn' && spec.pinCount <= 3);
}

/**
 * Two-pass board resolution: resolve all, learn signatures from confirmed
 * (MIL-decoded / high-confidence / vault-mapped) rows, then re-identify
 * weak rows by footprint signature. Returns specs in input order.
 */
export function resolvePackageSpecsTwoPass(
  inputs: readonly PackageResolveInput[],
  options: {
    storedSignatures?: readonly FootprintSignature[];
    /** Indexes (or package names) confirmed by a vault/manual mapping. */
    vaultConfirmedIndexes?: ReadonlySet<number>;
    now?: number;
  } = {},
): { specs: PackageSpec[]; signatures: FootprintSignature[]; matches: Array<SignatureMatch | null> } {
  // Resolve once per unique package/footprint: identical inputs share the
  // resulting spec object (treated as immutable downstream), so cost scales
  // with unique packages, not placements.
  const inputKeys = inputs.map(packageResolveInputKey);
  const specByInputKey = new Map<string, PackageSpec>();
  const first = inputs.map((input, i) => {
    let spec = specByInputKey.get(inputKeys[i]);
    if (!spec) {
      spec = resolvePackageSpec(input);
      specByInputKey.set(inputKeys[i], spec);
    }
    return spec;
  });
  const confirmed: ConfirmedIdentification[] = [];
  const confirmedKeys = new Set<string>();
  first.forEach((spec, i) => {
    const milConfirmed = Boolean(!isWeakSpec(spec) && spec.partNumberDecode && spec.confidence >= 0.85 &&
      spec.family !== 'generic');
    const confirmedBy: SignatureSource | null = options.vaultConfirmedIndexes?.has(i)
      ? 'vault'
      : milConfirmed
        ? 'mil-pn'
        : !isWeakSpec(spec) && spec.confidence >= 0.92 && spec.family !== 'generic'
          ? 'learned'
          : null;
    if (!confirmedBy) return;
    // Learning de-duplicates by canonical+pinCount anyway; one entry per
    // unique input+source keeps signatureFromSpec off the per-placement path
    // while preserving vault-vs-learned provenance.
    const key = `${confirmedBy}:${inputKeys[i]}`;
    if (confirmedKeys.has(key)) return;
    confirmedKeys.add(key);
    confirmed.push({ input: inputs[i], spec, confirmedBy });
  });
  const signatures = learnFootprintSignatures(
    confirmed,
    [...SEED_FOOTPRINT_SIGNATURES, ...(options.storedSignatures ?? [])],
    options.now,
  );
  const matches: Array<SignatureMatch | null> = [];
  const matchedByInputKey = new Map<string, { match: SignatureMatch | null; spec: PackageSpec }>();
  const specs = first.map((spec, i) => {
    if (!isWeakSpec(spec)) {
      matches.push(null);
      return spec;
    }
    let entry = matchedByInputKey.get(inputKeys[i]);
    if (!entry) {
      const match = matchFootprintSignature(spec, inputs[i], signatures);
      entry = { match, spec: match ? applySignatureMatch(spec, match) : spec };
      matchedByInputKey.set(inputKeys[i], entry);
    }
    matches.push(entry.match);
    return entry.spec;
  });
  return { specs, signatures, matches };
}

export function loadStoredFootprintSignatures(
  storage: Pick<Storage, 'getItem'> | undefined = getDefaultLocalStorage() ?? undefined,
): FootprintSignature[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FOOTPRINT_SIGNATURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is FootprintSignature =>
      Boolean(s) && typeof s === 'object' &&
      typeof (s as FootprintSignature).canonical === 'string' &&
      (s as FootprintSignature).family !== 'generic' &&
      (s as FootprintSignature).family !== 'testpoint' &&
      Number.isFinite((s as FootprintSignature).confidence) &&
      (s as FootprintSignature).confidence >= 0.5 &&
      Number.isFinite((s as FootprintSignature).pinCount) &&
      (s as FootprintSignature).pinCount > 0 &&
      Number.isFinite((s as FootprintSignature).bodyXmm) &&
      (s as FootprintSignature).bodyXmm > 0 &&
      Number.isFinite((s as FootprintSignature).bodyYmm) &&
      (s as FootprintSignature).bodyYmm > 0);
  } catch {
    return [];
  }
}

export function saveStoredFootprintSignatures(
  signatures: readonly FootprintSignature[],
  storage: Pick<Storage, 'setItem'> | undefined = getDefaultLocalStorage() ?? undefined,
): void {
  if (!storage) return;
  try {
    const learned = signatures.filter((s) => s.source !== 'seed' && s.family !== 'generic' && s.family !== 'testpoint').slice(-200);
    safeStorageSet(FOOTPRINT_SIGNATURES_STORAGE_KEY, JSON.stringify(learned), storage);
  } catch {
    // Storage full/blocked: signatures remain session-only.
  }
}
