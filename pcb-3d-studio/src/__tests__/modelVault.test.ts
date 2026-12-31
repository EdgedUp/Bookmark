import { describe, expect, it } from 'vitest';
import { resolvePackageSpec } from '../plugins/models/packageSpec';
import {
  DEFAULT_VAULT_TRANSFORM,
  acceptUnresolvedGroup,
  applyVaultMappingToSamePackage,
  applyVaultModelPatch,
  base64ToBytes,
  bytesToBase64,
  checkVaultHealth,
  cloneVaultMapping,
  collectVaultTags,
  createVaultModelSource,
  dedupeVaultModels,
  detectVaultMappingConflicts,
  estimateVaultBundleSize,
  estimateVaultStorage,
  exportVaultBundle,
  filterUnresolvedQueue,
  filterVaultModels,
  groupUnresolvedQueue,
  hashModelBytes,
  importVaultBundleDetailed,
  importVaultFiles,
  loadVaultQueueDecisions,
  normalizeVaultTags,
  parseVaultBundle,
  recordVaultQueueDecision,
  rejectUnresolvedGroup,
  removeVaultMappings,
  repairVaultSnapshot,
  resolveVaultMapping,
  searchUnresolvedQueue,
  searchVaultModels,
  selectVaultSnapshot,
  serializeSelectedVaultBundle,
  serializeVaultBundle,
  serializeVaultBundleWithBinaries,
  setVaultMappingsEnabled,
  sortVaultMappings,
  sortVaultModels,
  suggestVaultTransform,
  toggleVaultMappingEnabled,
  updateVaultModel,
  validateVaultBundle,
  validateVaultImport,
  validateVaultTransform,
  vaultModelDisplayName,
  vaultTransformToModelTransform,
  withVaultMappingEnabled,
  type VaultKeyValueStorage,
  type VaultMapping,
  type VaultModelMeta,
  type VaultSnapshot,
} from '../plugins/models/modelVault';

const model: VaultModelMeta = {
  id: 'abc123', name: 'CDFP14.step', aliases: [], format: 'step', sizeBytes: 123,
  stem: 'CDFP14', createdAt: 1, updatedAt: 1,
};
function mapping(partial: Partial<VaultMapping>): VaultMapping {
  return {
    id: partial.id ?? 'm1', modelId: model.id, scope: 'package', match: 'fp14',
    transform: DEFAULT_VAULT_TRANSFORM, enabled: true, priority: 0,
    origin: 'manual', createdAt: 1, updatedAt: 1, ...partial,
  };
}

describe('model vault', () => {
  it('hashes and dedupes by content id with aliases', async () => {
    const a = await hashModelBytes(new TextEncoder().encode('step-data').buffer as ArrayBuffer);
    const b = await hashModelBytes(new TextEncoder().encode('step-data').buffer as ArrayBuffer);
    expect(a).toBe(b);
    const deduped = dedupeVaultModels([model, { ...model, name: 'copy.step' }]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].aliases).toContain('copy.step');
  });

  it('resolves component > part > package > family', () => {
    const spec = resolvePackageSpec({ packageName: 'fp14_hyw__space_c', partName: '5962F07A0701VXC', refDes: 'U1', pinCount: 14 });
    const component = { id: 'c1', refDes: 'U1', part: '5962F07A0701VXC', package: 'fp14_hyw__space_c' };
    const mappings = [
      mapping({ id: 'family', scope: 'family', match: 'ceramic-flatpack' }),
      mapping({ id: 'package', scope: 'package', match: 'fp14_hyw__space_c' }),
      mapping({ id: 'part', scope: 'part', match: '5962F07A0701VXC' }),
      mapping({ id: 'component', scope: 'component', match: 'U1' }),
    ];
    expect(resolveVaultMapping(component, spec, mappings)?.id).toBe('component');
    expect(resolveVaultMapping(component, spec, mappings.slice(0, 3))?.id).toBe('part');
    expect(resolveVaultMapping(component, spec, mappings.slice(0, 2))?.id).toBe('package');
    expect(resolveVaultMapping(component, spec, mappings.slice(0, 1))?.id).toBe('family');
  });

  it('validates transform and applies pin-1 rotation', () => {
    const valid = validateVaultTransform({ offsetMm: [1, Number.NaN, 2], rotationDeg: [0, 10, 0], scale: -1, pinOneCorner: 'se' });
    expect(valid.offsetMm).toEqual([1, 0, 2]);
    expect(valid.scale).toBe(1);
    expect(vaultTransformToModelTransform(valid).rotationDeg).toEqual([0, 190, 0]);
  });

  it('round-trips mapping bundle without binaries and rejects bad schema', () => {
    const text = serializeVaultBundle({ models: [model], mappings: [mapping({})], storageAvailable: true, status: '' });
    expect(text).not.toContain('dataBase64');
    const parsed = parseVaultBundle(text);
    expect(parsed.models[0].id).toBe(model.id);
    expect(parsed.mappings[0].match).toBe('fp14');
    expect(() => parseVaultBundle('{"kind":"nope"}')).toThrow();
  });

  it('vault source returns transformed lazy model ref', async () => {
    const spec = resolvePackageSpec({ packageName: 'fp14', partName: '', refDes: 'U1', pinCount: 14 });
    const source = createVaultModelSource({
      snapshot: { models: [model], mappings: [mapping({ match: 'fp14' })], storageAvailable: false, status: '' },
      specById: new Map([['c1', spec]]),
      loadBytes: async () => new ArrayBuffer(4),
    });
    const ref = await source.resolve(
      { id: 'c1', refDes: 'U1', part: '', package: 'fp14', side: 'top', mount: 'smt', attributes: {} },
      {} as never,
      new AbortController().signal,
    );
    expect(ref?.key).toContain('vault:abc123:step');
    expect((await ref?.load?.(new AbortController().signal))?.byteLength).toBe(4);
  });
});

const STEP_TEXT = 'ISO-10303-21;\nHEADER;\nFILE_NAME(\'x\');\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n';
function stepBytes(text = STEP_TEXT): ArrayBuffer {
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}
function glbBytes(declaredLength?: number): ArrayBuffer {
  const bytes = new Uint8Array(16);
  bytes.set(new TextEncoder().encode('glTF'), 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 2, true);
  view.setUint32(8, declaredLength ?? 16, true);
  return bytes.buffer as ArrayBuffer;
}
function snapshotOf(models: VaultModelMeta[], mappings: VaultMapping[]): VaultSnapshot {
  return { models, mappings, storageAvailable: false, status: '' };
}
const otherModel: VaultModelMeta = {
  id: 'def456', name: 'QFP64.step', aliases: [], format: 'step', sizeBytes: 456,
  stem: 'QFP64', createdAt: 2, updatedAt: 5,
};

describe('vault import validation', () => {
  it('rejects bad extension, empty, oversize and clearly-wrong MIME', () => {
    expect(validateVaultImport({ name: 'notes.txt', size: 10 }).errors[0].code).toBe('unsupported-extension');
    expect(validateVaultImport({ name: 'a.step', size: 0 }).errors[0].code).toBe('empty-file');
    expect(validateVaultImport({ name: 'a.step', size: 100 }, { maxBytes: 50 }).errors[0].code).toBe('too-large');
    const mime = validateVaultImport({ name: 'a.step', type: 'image/png', bytes: stepBytes() });
    expect(mime.ok).toBe(false);
    expect(mime.errors.map((e) => e.code)).toContain('unsupported-mime');
    const unknownMime = validateVaultImport({ name: 'a.step', type: 'application/x-vendor', bytes: stepBytes() });
    expect(unknownMime.ok).toBe(true);
    expect(unknownMime.warnings.map((w) => w.code)).toContain('mime-mismatch');
  });

  it('checks STEP header/footer and GLB magic/version/length', () => {
    expect(validateVaultImport({ name: 'a.step', bytes: stepBytes() }).ok).toBe(true);
    const corrupt = validateVaultImport({ name: 'a.step', bytes: stepBytes('not a step file at all') });
    expect(corrupt.errors.map((e) => e.code)).toContain('corrupt-step-header');
    const truncated = validateVaultImport({ name: 'a.step', bytes: stepBytes('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n') });
    expect(truncated.ok).toBe(true);
    expect(truncated.warnings.map((w) => w.code)).toContain('missing-step-footer');
    expect(validateVaultImport({ name: 'a.glb', type: 'model/gltf-binary', bytes: glbBytes() }).ok).toBe(true);
    expect(validateVaultImport({ name: 'a.glb', bytes: stepBytes() }).errors[0].code).toBe('corrupt-glb-header');
    expect(validateVaultImport({ name: 'a.glb', bytes: glbBytes(999) }).errors[0].code).toBe('corrupt-glb-header');
    expect(validateVaultImport({ name: 'a.gltf', bytes: stepBytes('{"asset":{"version":"2.0"}}') }).ok).toBe(true);
    expect(validateVaultImport({ name: 'a.gltf', bytes: stepBytes('{nope') }).errors[0].code).toBe('corrupt-gltf');
    expect(validateVaultImport({ name: 'a.obj', bytes: new Uint8Array([0x76, 0x20, 0x00]).buffer as ArrayBuffer }).errors[0].code).toBe('corrupt-obj');
  });

  it('imports per-file with results; one bad file does not abort the batch', async () => {
    const uniqueStep = STEP_TEXT.replace("'x'", "'vault-import-test'");
    const result = await importVaultFiles([
      new File([uniqueStep], 'VaultImportTest.step', { type: '' }),
      new File(['garbage'], 'broken.step'),
      new File(['hello'], 'readme.txt'),
      new File([uniqueStep], 'VaultImportTestCopy.step'),
    ]);
    expect(result.added).toBe(1);
    expect(result.deduped).toBe(1);
    expect(result.skipped).toEqual(['broken.step', 'readme.txt']);
    expect(result.results.map((r) => r.status)).toEqual(['added', 'skipped', 'skipped', 'deduped']);
    expect(result.results[1].errors[0].code).toBe('corrupt-step-header');
    const imported = result.snapshot.models.find((m) => m.name === 'VaultImportTest.step');
    expect(imported?.aliases).toContain('VaultImportTestCopy.step');

    const renamed = await updateVaultModel(imported!.id, {
      displayName: 'My Flatpack', tags: 'Ceramic, flatpack, ceramic', notes: '  verified rev B  ',
    });
    const updated = renamed.models.find((m) => m.id === imported!.id)!;
    expect(vaultModelDisplayName(updated)).toBe('My Flatpack');
    expect(updated.name).toBe('VaultImportTest.step');
    expect(updated.tags).toEqual(['Ceramic', 'flatpack']);
    expect(updated.notes).toBe('verified rev B');
    await expect(updateVaultModel('no-such-id', { displayName: 'x' })).rejects.toThrow(/not found/);
  });
});

describe('vault quota, health and repair', () => {
  it('estimates storage and warns near/over quota', () => {
    const snap = snapshotOf([model, otherModel], [mapping({})]);
    const plain = estimateVaultStorage(snap);
    expect(plain.totalModelBytes).toBe(123 + 456);
    expect(plain.estimatedBytes).toBeGreaterThan(plain.totalModelBytes);
    expect(plain.quotaBytes).toBeNull();
    expect(plain.warning).toBeNull();
    const near = estimateVaultStorage(snap, { quotaBytes: 1000, usageBytes: 960 });
    expect(near.usageRatio).toBeCloseTo(0.96);
    expect(near.availableBytes).toBe(40);
    expect(near.warning).toContain('96% full');
    const over = estimateVaultStorage(snap, { quotaBytes: 1000, usageBytes: 1200 });
    expect(over.overQuota).toBe(true);
    expect(over.warning).toContain('over quota');
  });

  it('reports missing blobs, orphans, duplicates and conflicts; repair fixes safely', () => {
    const snap = snapshotOf(
      [model, { ...model, name: 'CDFP14-copy.step' }, otherModel],
      [
        mapping({ id: 'keep', modelId: model.id }),
        mapping({ id: 'exact-dupe', modelId: model.id }),
        mapping({ id: 'conflict', modelId: otherModel.id, priority: 5 }),
        mapping({ id: 'orphan', modelId: 'missing-model', match: 'zzz' }),
      ],
    );
    const health = checkVaultHealth(snap, { blobIds: [otherModel.id, 'orphan-blob'] });
    expect(health.ok).toBe(false);
    expect(health.checkedBlobs).toBe(true);
    expect(health.missingBlobModelIds).toEqual([model.id]);
    expect(health.orphanBlobIds).toEqual(['orphan-blob']);
    expect(health.orphanMappingIds).toEqual(['orphan']);
    expect(health.duplicateModelIds).toEqual([model.id]);
    expect(health.duplicateMappingIds).toHaveLength(1);
    expect(health.conflicts).toHaveLength(1);
    expect(health.conflicts[0].winnerMappingId).toBe('conflict');

    const repaired = repairVaultSnapshot(snap, { blobIds: [otherModel.id], disableConflictingMappings: true });
    expect(repaired.snapshot.models).toHaveLength(2);
    expect(repaired.removedMappingIds).toContain('orphan');
    expect(repaired.removedModelIds).toEqual([]); // missing-blob metadata kept by default
    expect(repaired.disabledMappingIds).toHaveLength(1);
    expect(repaired.reportAfter.orphanMappingIds).toEqual([]);
    expect(repaired.reportAfter.conflicts).toEqual([]);

    const purged = repairVaultSnapshot(snap, { blobIds: [otherModel.id], removeMissingBlobModels: true });
    expect(purged.removedModelIds).toEqual([model.id]);
    expect(purged.snapshot.mappings.every((m) => m.modelId !== model.id)).toBe(true);
    expect(checkVaultHealth(snap).checkedBlobs).toBe(false);
  });
});

describe('vault search/filter/sort, rename/tags/notes', () => {
  const tagged: VaultModelMeta = {
    ...model, displayName: 'Ceramic Flatpack 14', tags: ['Ceramic', 'Hi-Rel'], notes: 'space grade',
  };
  it('searches name/displayName/tags/notes and filters/sorts', () => {
    expect(searchVaultModels([tagged, otherModel], 'ceramic space').map((m) => m.id)).toEqual([model.id]);
    expect(searchVaultModels([tagged, otherModel], 'qfp64').map((m) => m.id)).toEqual([otherModel.id]);
    expect(filterVaultModels([tagged, otherModel], { tag: 'hi-rel' })).toHaveLength(1);
    expect(filterVaultModels([tagged, otherModel], { hasMappings: true }, [mapping({})]).map((m) => m.id)).toEqual([model.id]);
    expect(filterVaultModels([tagged, otherModel], { onlyMissingBlobIds: [otherModel.id] }).map((m) => m.id)).toEqual([otherModel.id]);
    expect(sortVaultModels([tagged, otherModel], 'size', 'desc')[0].id).toBe(otherModel.id);
    expect(sortVaultModels([otherModel, tagged], 'name')[0].id).toBe(model.id);
    expect(collectVaultTags([tagged, { ...otherModel, tags: ['ceramic'] }]))
      .toEqual([{ tag: 'Ceramic', count: 2 }, { tag: 'Hi-Rel', count: 1 }]);
    expect(normalizeVaultTags(' a, B ,a,, c ')).toEqual(['a', 'B', 'c']);
  });

  it('patches rename/tags/notes purely and merges them on dedupe', () => {
    const patched = applyVaultModelPatch(model, { displayName: ' Renamed ', tags: ['x', 'X', 'y'], notes: 'n' }, 99);
    expect(patched.displayName).toBe('Renamed');
    expect(patched.tags).toEqual(['x', 'y']);
    expect(patched.updatedAt).toBe(99);
    expect(model.displayName).toBeUndefined();
    const merged = dedupeVaultModels([patched, { ...model, tags: ['z'] }]);
    expect(merged[0].displayName).toBe('Renamed');
    expect(merged[0].tags).toEqual(['x', 'y', 'z']);
  });
});

describe('mapping conflicts, clone, enable, bulk and selection', () => {
  it('detects same-scope different-model conflicts, ignoring disabled by default', () => {
    const mappings = [
      mapping({ id: 'a', modelId: model.id }),
      mapping({ id: 'b', modelId: otherModel.id, match: 'FP14' }),
      mapping({ id: 'c', modelId: otherModel.id, scope: 'part', match: 'fp14' }),
      mapping({ id: 'd', modelId: otherModel.id, enabled: false }),
    ];
    const conflicts = detectVaultMappingConflicts(mappings);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].modelIds.sort()).toEqual([model.id, otherModel.id].sort());
    expect(detectVaultMappingConflicts(mappings, { includeDisabled: true })[0].mappingIds).toContain('d');
    expect(detectVaultMappingConflicts([mapping({ id: 'x' }), mapping({ id: 'y' })])).toEqual([]);
  });

  it('clones with fresh id, toggles enabled, bulk-removes and sorts', () => {
    const original = mapping({ id: 'orig' });
    const clone = cloneVaultMapping(original, { match: 'fp16' }, 42);
    expect(clone.id).not.toBe('orig');
    expect(clone.match).toBe('fp16');
    expect(clone.createdAt).toBe(42);
    expect(cloneVaultMapping(original, { id: 'fixed' }).id).toBe('fixed');
    expect(withVaultMappingEnabled(original, false).enabled).toBe(false);
    expect(toggleVaultMappingEnabled(original).enabled).toBe(false);
    const bulk = setVaultMappingsEnabled([original, clone], ['orig'], false);
    expect(bulk.find((m) => m.id === 'orig')?.enabled).toBe(false);
    expect(bulk.find((m) => m.id === clone.id)?.enabled).toBe(true);
    expect(removeVaultMappings(bulk, ['orig', clone.id])).toEqual([]);
    expect(sortVaultMappings([
      mapping({ id: 'fam', scope: 'family' }),
      mapping({ id: 'comp', scope: 'component' }),
    ])[0].id).toBe('comp');
  });

  it('exports only the selected models/mappings', () => {
    const snap = snapshotOf([model, otherModel], [
      mapping({ id: 'm-a', modelId: model.id }),
      mapping({ id: 'm-b', modelId: otherModel.id, match: 'qfp64' }),
    ]);
    const byModel = selectVaultSnapshot(snap, { modelIds: [otherModel.id] });
    expect(byModel.models.map((m) => m.id)).toEqual([otherModel.id]);
    expect(byModel.mappings.map((m) => m.id)).toEqual(['m-b']);
    const byMapping = selectVaultSnapshot(snap, { mappingIds: ['m-a'] });
    expect(byMapping.models.map((m) => m.id)).toEqual([model.id]);
    const parsed = parseVaultBundle(serializeSelectedVaultBundle(snap, { modelIds: [model.id] }));
    expect(parsed.models).toHaveLength(1);
    expect(parsed.mappings).toHaveLength(1);
    expect(parsed.includesBinaries).toBe(false);
  });
});

describe('vault bundle embedded binaries and malformed bundles', () => {
  it('round-trips embedded binaries and restores bytes on import', async () => {
    const bytes = stepBytes(STEP_TEXT.replace("'x'", "'embedded-roundtrip'"));
    const id = await hashModelBytes(bytes);
    const embeddedModel: VaultModelMeta = {
      id, name: 'Embedded.step', aliases: [], format: 'step', sizeBytes: bytes.byteLength,
      stem: 'Embedded', tags: ['portable'], createdAt: 1, updatedAt: 1,
    };
    const snap = snapshotOf([embeddedModel], [mapping({ id: 'emb-map', modelId: id, match: 'embpkg' })]);
    const estimate = estimateVaultBundleSize(snap, { includeBinaries: true });
    expect(estimate.binaryBytes).toBe(bytes.byteLength);
    expect(estimate.base64Bytes).toBeGreaterThan(bytes.byteLength);
    expect(estimate.requiresConfirmation).toBe(false);
    const bigEstimate = estimateVaultBundleSize(
      snapshotOf([{ ...embeddedModel, sizeBytes: 20 * 1024 * 1024 }], []), { includeBinaries: true });
    expect(bigEstimate.requiresConfirmation).toBe(true);
    expect(bigEstimate.warning).toContain('base64');

    const exported = await serializeVaultBundleWithBinaries(snap, {
      includeBinaries: true, loadBytes: async () => bytes,
    });
    expect(exported.bundle.version).toBe(2);
    expect(exported.embeddedModelIds).toEqual([id]);
    expect(exported.text).toContain('dataBase64');
    await expect(serializeVaultBundleWithBinaries(snap, { includeBinaries: false as never }))
      .rejects.toThrow(/explicit/);
    const metadataOnly = await exportVaultBundle(snap);
    expect(metadataOnly.bundle.version).toBe(1);
    expect(metadataOnly.text).not.toContain('dataBase64');

    const imported = await importVaultBundleDetailed(exported.text);
    expect(imported.restoredModelIds).toEqual([id]);
    expect(imported.missingModelIds).toEqual([]);
    expect(imported.snapshot.models.some((m) => m.id === id)).toBe(true);
    expect(imported.snapshot.mappings.some((m) => m.id === 'emb-map')).toBe(true);
    expect(bytesToBase64(bytes)).toBe(exported.bundle.binaries![0].dataBase64);
    expect(new Uint8Array(base64ToBytes(bytesToBase64(bytes)))).toEqual(new Uint8Array(bytes));
  });

  it('rejects malformed bundles with specific errors', () => {
    expect(() => parseVaultBundle('not json')).toThrow(/not valid JSON/);
    expect(validateVaultBundle({ kind: 'pcb3d-model-vault', version: 99, models: [], mappings: [] }).errors.join(' '))
      .toContain('version 99');
    expect(validateVaultBundle({ kind: 'nope', version: 1, models: [], mappings: [] }).ok).toBe(false);
    const orphanMapping = validateVaultBundle({
      kind: 'pcb3d-model-vault', version: 1, exportedAt: '', models: [model],
      mappings: [mapping({ modelId: 'ghost' })],
    });
    expect(orphanMapping.ok).toBe(false);
    expect(orphanMapping.errors.join(' ')).toContain('not in the bundle');
    const badBase64 = validateVaultBundle({
      kind: 'pcb3d-model-vault', version: 2, exportedAt: '', includesBinaries: true,
      models: [{ ...model, sizeBytes: 3 }], mappings: [],
      binaries: [{ modelId: model.id, format: 'step', sizeBytes: 3, encoding: 'base64', dataBase64: '!!!' }],
    });
    expect(badBase64.errors.join(' ')).toContain('not valid base64');
    const sizeMismatch = validateVaultBundle({
      kind: 'pcb3d-model-vault', version: 2, exportedAt: '', includesBinaries: true,
      models: [{ ...model, sizeBytes: 999 }], mappings: [],
      binaries: [{ modelId: model.id, format: 'step', sizeBytes: 3, encoding: 'base64', dataBase64: bytesToBase64(new Uint8Array([1, 2, 3])) }],
    });
    expect(sizeMismatch.errors.join(' ')).toContain('model record says 999');
    const inconsistent = validateVaultBundle({
      kind: 'pcb3d-model-vault', version: 2, exportedAt: '', includesBinaries: false,
      models: [{ ...model, sizeBytes: 3 }], mappings: [],
      binaries: [{ modelId: model.id, format: 'step', sizeBytes: 3, encoding: 'base64', dataBase64: bytesToBase64(new Uint8Array([1, 2, 3])) }],
    });
    expect(inconsistent.ok).toBe(false);
    // Iteration-1 metadata bundle still validates.
    expect(validateVaultBundle(JSON.parse(serializeVaultBundle(snapshotOf([model], [mapping({})])))).ok).toBe(true);
  });
});

describe('unresolved queue', () => {
  const spec = {
    family: 'ceramic-flatpack', code: 'CDFP14', bodyXmm: 10, bodyYmm: 10, bodyZmm: 2,
    pinCount: 14, pinOne: { x: 0.8, y: 0.8 },
  };
  it('groups by package, counts only unresolved outcomes, searches and filters', () => {
    const groups = groupUnresolvedQueue([
      {
        key: 'k1', packageName: 'fp14_hyw', componentCount: 3, refDes: ['U1', 'U2'],
        partNumbers: ['5962F1'], outcomes: { procedural: 2, vault: 1 }, spec,
      },
      {
        key: 'k2', packageName: 'FP14_HYW', componentCount: 1, refDes: ['U3'],
        outcomes: { generic: 1 }, spec,
      },
      { key: 'k3', packageName: 'sot23', componentCount: 5, outcomes: { kicadAlias: 5 } },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].componentCount).toBe(4);
    expect(groups[0].unresolvedCount).toBe(3);
    expect(groups[0].refDes).toEqual(['U1', 'U2', 'U3']);
    expect(groups[0].suggestedScope).toBe('package');
    expect(groups[0].suggestedTransform.pinOneCorner).toBe('ne');
    expect(searchUnresolvedQueue(groups, '5962f1')).toHaveLength(1);
    expect(filterUnresolvedQueue(groups, { family: 'ceramic-flatpack', minUnresolvedCount: 3 })).toHaveLength(1);
    expect(filterUnresolvedQueue(groups, { status: 'rejected' })).toHaveLength(0);
  });

  it('suggests scale from model-vs-spec body size (inch/mm catch)', () => {
    const suggestion = suggestVaultTransform(spec, { modelBodyMm: { x: 10 / 25.4, y: 10 / 25.4 } });
    expect(suggestion.transform.scale).toBeCloseTo(25.4, 3);
    expect(suggestion.rationale.join(' ')).toContain('inch/mm');
    expect(suggestVaultTransform(null).confidence).toBe('low');
    expect(suggestVaultTransform(spec).transform.scale).toBe(1);
  });

  it('persists accept/reject decisions and applies mapping to same package', () => {
    const store = new Map<string, string>();
    const storage: VaultKeyValueStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => { store.set(k, v); },
      removeItem: (k) => { store.delete(k); },
    };
    const groups = groupUnresolvedQueue([{ packageName: 'fp14_hyw', componentCount: 2, spec }]);
    const { mapping: accepted, decision } = acceptUnresolvedGroup(groups[0], model.id, { id: 'acc-1', now: 7 });
    expect(accepted.scope).toBe('package');
    expect(accepted.origin).toBe('accepted-suggestion');
    recordVaultQueueDecision(decision, storage);
    const rejected = rejectUnresolvedGroup({ key: 'other|key', packageName: 'other' }, { now: 8 });
    recordVaultQueueDecision(rejected, storage);
    const loaded = loadVaultQueueDecisions(storage);
    expect(loaded[groups[0].key].status).toBe('accepted');
    expect(loaded['other|key'].status).toBe('rejected');
    const regrouped = groupUnresolvedQueue(
      [{ packageName: 'fp14_hyw', componentCount: 2, spec }], { decisions: loaded });
    expect(regrouped[0].status).toBe('accepted');

    const componentMapping = mapping({ id: 'comp-1', scope: 'component', match: 'U1', modelId: model.id });
    const applied = applyVaultMappingToSamePackage([componentMapping], componentMapping, 'fp14_hyw', { id: 'pkg-1' });
    expect(applied.created).toBe(true);
    expect(applied.mapping.scope).toBe('package');
    const reapplied = applyVaultMappingToSamePackage(applied.mappings, componentMapping, 'FP14_HYW');
    expect(reapplied.created).toBe(false);
    expect(reapplied.mapping.id).toBe('pkg-1');
    const rival = mapping({ id: 'rival', scope: 'package', match: 'fp14_hyw', modelId: otherModel.id });
    const conflicted = applyVaultMappingToSamePackage([rival], componentMapping, 'fp14_hyw');
    expect(conflicted.conflictingMappingIds).toEqual(['rival']);
    const replaced = applyVaultMappingToSamePackage([rival], componentMapping, 'fp14_hyw', { replaceExisting: true });
    expect(replaced.disabledMappingIds).toEqual(['rival']);
    expect(replaced.mappings.find((m) => m.id === 'rival')?.enabled).toBe(false);
  });
});
