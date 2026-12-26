import { describe, expect, it, vi } from 'vitest';
import { packageSpecKey, resolvePackageSpec, type PackageSpec } from '../plugins/models/packageSpec';
import {
  DEFAULT_VAULT_TRANSFORM,
  createVaultModelSource,
  findComponentsAffectedByMappingChange,
  findComponentsMatchingMapping,
  type VaultComponentCandidate,
  type VaultMapping,
  type VaultModelMeta,
  type VaultSnapshot,
} from '../plugins/models/modelVault';

const modelA: VaultModelMeta = {
  id: 'mod-a',
  name: 'QFN24.step',
  aliases: [],
  format: 'step',
  sizeBytes: 1024,
  stem: 'QFN24',
  createdAt: 1,
  updatedAt: 1,
};

const modelB: VaultModelMeta = {
  id: 'mod-b',
  name: 'QFN24-ALT.step',
  aliases: [],
  format: 'step',
  sizeBytes: 2048,
  stem: 'QFN24-ALT',
  createdAt: 2,
  updatedAt: 2,
};

function makeMapping(overrides: Partial<VaultMapping>): VaultMapping {
  return {
    id: 'map-1',
    modelId: modelA.id,
    scope: 'package',
    match: 'QFN-24',
    transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: [0, 0, 0], rotationDeg: [0, 0, 0] },
    enabled: true,
    priority: 10,
    origin: 'manual',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

const rows: VaultComponentCandidate[] = [
  { id: 'c1', refDes: 'U1', partNumber: 'STM32G4', packageName: 'QFN-24' },
  { id: 'c2', refDes: 'U2', partNumber: 'STM32G4', packageName: 'QFN-24' },
  { id: 'c3', refDes: 'R1', partNumber: 'RC0402FR', packageName: 'R_0402' },
];

const qfnSpec = resolvePackageSpec({ packageName: 'QFN-24', partName: 'STM32G4', refDes: 'U1', pinCount: 24 });
const resSpec = resolvePackageSpec({ packageName: 'R_0402', partName: 'RC0402FR', refDes: 'R1', pinCount: 2 });
const specById = new Map<string, PackageSpec>([
  ['c1', qfnSpec],
  ['c2', qfnSpec],
  ['c3', resSpec],
]);

describe('createVaultModelSource fast path', () => {
  it('marks refs immutable, reads live getSnapshot updates, and caches loadBytes', async () => {
    const loadBytes = vi.fn(async (id: string) => new TextEncoder().encode(`step:${id}`).buffer);
    let snapshot: VaultSnapshot = {
      models: [modelA],
      mappings: [makeMapping({ id: 'm1', modelId: modelA.id, scope: 'package', match: 'QFN-24' })],
      storageAvailable: true,
      status: 'ok',
    };

    const source = createVaultModelSource({
      snapshot,
      getSnapshot: () => snapshot,
      specById,
      boardSha256: 'board-1',
      loadBytes,
    });

    const board = {} as Parameters<typeof source.resolve>[1];
    const signal = new AbortController().signal;
    const comp = { id: 'c1', refDes: 'U1', part: 'STM32G4', package: 'QFN-24' };

    const ref1 = await source.resolve(comp, board, signal);
    expect(ref1).not.toBeNull();
    expect(ref1!.immutable).toBe(true);
    expect(ref1!.key).toBe('vault:mod-a:step');

    const b1 = await ref1!.load!(signal);
    const b2 = await ref1!.load!(signal);
    expect(loadBytes).toHaveBeenCalledTimes(1);
    expect(b1).not.toBeNull();
    expect(b2).not.toBeNull();
    expect(b1).not.toBe(b2); // returns defensive slice

    // Mutate snapshot reference without recreating source -> resolve reflects new mapping immediately.
    snapshot = {
      ...snapshot,
      models: [modelA, modelB],
      mappings: [
        makeMapping({
          id: 'm1',
          modelId: modelB.id,
          scope: 'package',
          match: 'QFN-24',
          transform: { ...DEFAULT_VAULT_TRANSFORM, offsetMm: [1.5, 0, -2.5] },
        }),
      ],
    };

    const ref2 = await source.resolve(comp, board, signal);
    expect(ref2!.key).toBe('vault:mod-b:step');
    expect(ref2!.transform?.offsetMm).toEqual([1.5, 0, -2.5]);
  });
});

describe('findComponentsMatchingMapping', () => {
  it('matches component, part, package, manual, family scopes and honors boardSha256', () => {
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'component', match: 'U1' }))).toEqual(['c1']);
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'component', match: 'c2' }))).toEqual(['c2']);
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'part', match: 'stm32g4' }))).toEqual(['c1', 'c2']);
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'package', match: 'QFN_24' }))).toEqual(['c1', 'c2']);
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'manual', match: 'RC0402FR' }))).toEqual(['c3']);
    expect(findComponentsMatchingMapping(rows, makeMapping({ scope: 'manual', match: 'R_0402' }))).toEqual(['c3']);

    // Family scope matches either exact packageSpecKey or family name.
    expect(
      findComponentsMatchingMapping(rows, makeMapping({ scope: 'family', match: packageSpecKey(qfnSpec) }), specById),
    ).toEqual(['c1', 'c2']);
    expect(
      findComponentsMatchingMapping(rows, makeMapping({ scope: 'family', match: qfnSpec.family }), specById),
    ).toEqual(['c1', 'c2']);

    // Board-scoped mapping excluded for a different board hash.
    expect(
      findComponentsMatchingMapping(
        rows,
        makeMapping({ scope: 'component', match: 'U1', boardSha256: 'sha-other' }),
        specById,
        'sha-current',
      ),
    ).toEqual([]);
    expect(
      findComponentsMatchingMapping(
        rows,
        makeMapping({ scope: 'component', match: 'U1', boardSha256: 'sha-current' }),
        specById,
        'sha-current',
      ),
    ).toEqual(['c1']);
  });
});

describe('findComponentsAffectedByMappingChange', () => {
  it('detects added/removed mappings, modelId changes, and all transform field changes only for impacted components', () => {
    const base = makeMapping({ id: 'm-qfn', scope: 'package', match: 'QFN-24', modelId: modelA.id });

    // Added
    expect(findComponentsAffectedByMappingChange(rows, [], [base], specById)).toEqual(['c1', 'c2']);
    // Removed
    expect(findComponentsAffectedByMappingChange(rows, [base], [], specById)).toEqual(['c1', 'c2']);
    // Unchanged
    expect(findComponentsAffectedByMappingChange(rows, [base], [{ ...base }], specById)).toEqual([]);
    // modelId changed
    expect(
      findComponentsAffectedByMappingChange(rows, [base], [{ ...base, modelId: modelB.id }], specById),
    ).toEqual(['c1', 'c2']);
    // offsetMm changed
    expect(
      findComponentsAffectedByMappingChange(
        rows,
        [base],
        [{ ...base, transform: { ...base.transform, offsetMm: [0.5, 0, 0] } }],
        specById,
      ),
    ).toEqual(['c1', 'c2']);
    // rotationDeg changed
    expect(
      findComponentsAffectedByMappingChange(
        rows,
        [base],
        [{ ...base, transform: { ...base.transform, rotationDeg: [0, 90, 0] } }],
        specById,
      ),
    ).toEqual(['c1', 'c2']);
    // scale changed
    expect(
      findComponentsAffectedByMappingChange(
        rows,
        [base],
        [{ ...base, transform: { ...base.transform, scale: 1.25 } }],
        specById,
      ),
    ).toEqual(['c1', 'c2']);
    // pinOneCorner changed
    expect(
      findComponentsAffectedByMappingChange(
        rows,
        [base],
        [{ ...base, transform: { ...base.transform, pinOneCorner: 'se' } }],
        specById,
      ),
    ).toEqual(['c1', 'c2']);

    // Component-scoped override affects only U1.
    const u1Override = makeMapping({ id: 'm-u1', scope: 'component', match: 'U1', modelId: modelB.id });
    expect(findComponentsAffectedByMappingChange(rows, [base], [base, u1Override], specById)).toEqual(['c1']);
  });
});
