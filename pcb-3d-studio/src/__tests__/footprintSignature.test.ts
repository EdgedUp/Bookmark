import { describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import {
  loadStoredFootprintSignatures,
  matchFootprintSignature,
  packageResolveInputKey,
  resolvePackageSpecsTwoPass,
  saveStoredFootprintSignatures,
  SEED_FOOTPRINT_SIGNATURES,
} from '../plugins/models/footprintSignature';
import type { PackageResolveInput } from '../plugins/models/packageSpec';

describe('footprint signatures', () => {
  it('seed SMD-0.5 matches DIODFN3 footprint and identifies 5962 SMD.5', () => {
    const { specs } = resolvePackageSpecsTwoPass([
      { packageName: 'DIODFN3_1015X751X3', partName: '5962F0052302VYC', refDes: 'U18', pinCount: 3 },
    ]);
    expect(specs[0].family).toBe('ceramic-discrete');
    expect(specs[0].subtype).toBe('SMD-0.5');
    expect(specs[0].material).toBe('ceramic');
  });

  it('matches rotated footprints', () => {
    const spec = resolvePackageSpec({
      packageName: 'DIODFN3_751X1015X3', partName: 'X', refDes: 'U1', pinCount: 3,
    });
    const match = matchFootprintSignature(
      { ...spec, family: 'qfn', subtype: 'DFN', confidence: 0.5 },
      { packageName: 'DIODFN3_751X1015X3' },
      SEED_FOOTPRINT_SIGNATURES,
    );
    expect(match?.signature.canonical).toBe('SMD-0.5');
  });

  it('rejects false positives: wrong pin count, wrong size, missing token', () => {
    const base = resolvePackageSpec({
      packageName: 'DIODFN3_1015X751X3', refDes: 'U1', pinCount: 3,
    });
    const weak = { ...base, family: 'qfn' as const, confidence: 0.5 };
    expect(matchFootprintSignature({ ...weak, pinCount: 4 },
      { packageName: 'DIODFN3_1015X751X3' }, SEED_FOOTPRINT_SIGNATURES)?.signature.canonical)
      .not.toBe('SMD-0.5');
    expect(matchFootprintSignature({ ...weak, bodyXmm: 3, bodyYmm: 3 },
      { packageName: 'DIODFN3_300X300X3' }, SEED_FOOTPRINT_SIGNATURES)).toBeNull();
    expect(matchFootprintSignature(weak,
      { packageName: 'SOMETHINGELSE' }, SEED_FOOTPRINT_SIGNATURES)).toBeNull();
    // A 5962 case letter alone (no footprint) must not identify SMD.5.
    const { specs } = resolvePackageSpecsTwoPass([
      { packageName: 'QFN32', partName: '5962F0052302VYC', refDes: 'U1', pinCount: 32 },
    ]);
    expect(specs[0].subtype).not.toBe('SMD-0.5');
  });

  it('learns from a confirmed MIL identification and reuses it on unknowns', () => {
    const { specs, signatures } = resolvePackageSpecsTwoPass([
      // Confirmed by MIL PN decode (U3 -> SMD-0.5).
      { packageName: 'TRXDFN3_1015X751X305', partName: 'JANS2N6193U3', refDes: 'Q1', pinCount: 3 },
      // Unknown vendor name, same footprint token family.
      { packageName: 'DIODFN3_1016X762X305', partName: 'UNKNOWN', refDes: 'U9', pinCount: 3 },
    ]);
    expect(specs[0].subtype).toBe('SMD-0.5');
    expect(specs[1].family).toBe('ceramic-discrete');
    expect(specs[1].subtype).toBe('SMD-0.5');
    expect(signatures.some((s) => s.source === 'mil-pn' || s.source === 'seed')).toBe(true);
  });

  it('vault-confirmed rows teach signatures', () => {
    const { signatures } = resolvePackageSpecsTwoPass(
      [{ packageName: 'CUSTOMPKG8', partName: 'X', refDes: 'U1', pinCount: 8 }],
      { vaultConfirmedIndexes: new Set([0]) },
    );
    expect(signatures.some((s) => s.source === 'vault')).toBe(true);
  });

  it('persists learned signatures and survives malformed storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    const { signatures } = resolvePackageSpecsTwoPass([
      { packageName: 'TRXDFN3_1015X751X305', partName: 'JANS2N6193U3', refDes: 'Q1', pinCount: 3 },
    ]);
    saveStoredFootprintSignatures(signatures, storage);
    const loaded = loadStoredFootprintSignatures(storage);
    expect(loaded.length).toBeGreaterThan(0);
    expect(loaded.every((s) => s.source !== 'seed')).toBe(true);
    store.set([...store.keys()][0], '{not json');
    expect(loadStoredFootprintSignatures(storage)).toEqual([]);
  });

  it('resolves once per unique package: duplicates share spec, assignments unchanged', () => {
    const chip = (refDes: string, x: number): PackageResolveInput => ({
      packageName: 'RESC1005X40',
      partName: 'RC0402',
      refDes,
      pinCount: 2,
      placement: {
        refDes, part: 'RC0402', packageRef: 'RESC1005X40', layerRef: 'TOP',
        side: 'TOP', mountType: 'SMT', heightMm: 0.4, x, y: 0, rotationDeg: 0,
      },
      pads: [0, 1].map((i) => ({
        layerName: 'TOP', net: 'N', x: x + (i ? 0.5 : -0.5), y: 0,
        widthMm: 0.5, heightMm: 0.5, diameterMm: 0, componentRef: refDes, pin: String(i + 1),
      })),
      placeholderMm: { x: 1, y: 0.5, z: 0.4, rotationDeg: 0 },
    });
    const inputs = [chip('R1', 0), chip('R2', 10), chip('R3', 20)];
    const { specs } = resolvePackageSpecsTwoPass(inputs);
    // Same unique package at different placements: one shared spec object,
    // deep-equal to resolving each input individually.
    expect(specs[1]).toBe(specs[0]);
    expect(specs[2]).toBe(specs[0]);
    inputs.forEach((input, i) => {
      expect(specs[i]).toEqual(resolvePackageSpec(input));
    });
  });

  it('dedupe key separates every resolution-relevant difference', () => {
    const base: PackageResolveInput = {
      packageName: 'RESC1005X40', partName: 'RC0402', refDes: 'R1', pinCount: 2,
    };
    const key = packageResolveInputKey(base);
    // Instance number and placement position do not affect resolution.
    expect(packageResolveInputKey({ ...base, refDes: 'R999' })).toBe(key);
    // RefDes class, part, package, pins, attributes, height, placeholder do.
    expect(packageResolveInputKey({ ...base, refDes: 'C1' })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, refDes: 'TP1' })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, partName: 'OTHER' })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, packageName: 'RESC1608X55' })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, pinCount: 3 })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, attributes: { A: 'B' } })).not.toBe(key);
    // Attribute insertion order does not affect the key.
    expect(packageResolveInputKey({ ...base, attributes: { A: '1', B: '2' } }))
      .toBe(packageResolveInputKey({ ...base, attributes: { B: '2', A: '1' } }));
    expect(packageResolveInputKey({ ...base, componentHeightMm: 1.2 })).not.toBe(key);
    expect(packageResolveInputKey({ ...base, placeholderMm: { x: 2, y: 1 } })).not.toBe(key);
  });

  it('weak-spec signature matching is shared across duplicates', () => {
    const weak = (refDes: string): PackageResolveInput => ({
      packageName: 'DIODFN3_1015X751X3', partName: 'UNKNOWN', refDes, pinCount: 3,
    });
    const { specs, matches } = resolvePackageSpecsTwoPass([weak('U1'), weak('U2'), weak('U3')]);
    expect(specs[0].subtype).toBe('SMD-0.5');
    expect(specs[1]).toBe(specs[0]);
    expect(matches[1]).toBe(matches[0]);
    expect(matches[2]).toBe(matches[0]);
  });
});
