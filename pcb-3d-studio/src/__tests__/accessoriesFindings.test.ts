import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildAccessoriesFromModels } from '../plugins/models/UserAccessoriesSection';
import { shouldShowAccessoryInstance } from '../plugins/models/UserAccessoriesOverlay';
import { sha256HexSync } from '../plugins/models/sha256Hex';
import type { VaultModelMeta } from '../plugins/models/modelVaultTypes';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function makeMeta(id: string, name: string): VaultModelMeta {
  return {
    id, name, aliases: [], format: 'step', sizeBytes: 10,
    stem: name.replace(/\.[^.]+$/, ''), createdAt: 1, updatedAt: 1,
  };
}

describe('accessories findings fixes', () => {
  it('sha256HexSync matches the known SHA-256 test vector', () => {
    expect(sha256HexSync(new TextEncoder().encode('abc')))
      .toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256HexSync(new Uint8Array(0)))
      .toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('multi-file upload batch builds every accessory with distinct RefDes', () => {
    const models = [makeMeta('m1', 'a.stp'), makeMeta('m2', 'b.stp'), makeMeta('m3', 'c.stp')];
    const added = buildAccessoriesFromModels(models, {
      boardSha256: 'a'.repeat(64), anchorRefDes: 'J1',
      takenRefDes: new Set(['SP1']), now: 42,
    });
    expect(added).toHaveLength(3);
    expect(added.map((a) => a.modelId)).toEqual(['m1', 'm2', 'm3']);
    expect(added.map((a) => a.bom?.refDes)).toEqual(['SP2', 'SP3', 'SP4']);
    expect(new Set(added.map((a) => a.id)).size).toBe(3);
    expect(added.every((a) => a.anchor.kind === 'component')).toBe(true);
    // Wiring: upload commits the batch once, not per-file against stale props.
    const section = src('../plugins/models/UserAccessoriesSection.tsx');
    expect(section).toContain('addModelsBatch(imported)');
    expect(section).not.toContain('for (const m of imported) addFromModel(m)');
    expect(section.match(/onChangeAccessories\(\[\.\.\.accessories, \.\.\.added\]\)/g)).toHaveLength(1);
  });

  it('isolate race: async-loaded non-isolated accessory must not pop in', () => {
    const latest = { visible: true, modelId: 'm1' };
    expect(shouldShowAccessoryInstance({
      accessoryId: 'a1', modelId: 'm1', latest, isolatedAccessoryId: 'a2',
    })).toBe(false);
    expect(shouldShowAccessoryInstance({
      accessoryId: 'a1', modelId: 'm1', latest, isolatedAccessoryId: 'a1',
    })).toBe(true);
    expect(shouldShowAccessoryInstance({
      accessoryId: 'a1', modelId: 'm1', latest, isolatedAccessoryId: null,
    })).toBe(true);
    expect(shouldShowAccessoryInstance({
      accessoryId: 'a1', modelId: 'm1',
      latest: { visible: false, modelId: 'm1' }, isolatedAccessoryId: null,
    })).toBe(false);
    // Wiring: resolve path checks the isolated ref, not the stale closure.
    const overlay = src('../plugins/models/UserAccessoriesOverlay.tsx');
    expect(overlay).toContain('isolatedAccessoryId: isolatedRef.current');
    expect(overlay).toContain('isolatedRef.current = isolatedAccessoryId');
  });

  it('snapshot open persists only after viewer load + commit, with session checks', () => {
    const hook = src('../hooks/useUserAccessories.ts');
    const start = hook.indexOf('handleOpenBoardSnapshotZip');
    const body = hook.slice(start, hook.indexOf('return {', start));
    const loadIdx = body.indexOf('viewerRef.current.load');
    const commitIdx = body.indexOf('commitBoardLoaded');
    expect(loadIdx).toBeGreaterThan(-1);
    expect(commitIdx).toBeGreaterThan(loadIdx);
    for (const write of [
      'importVaultFiles', 'savePersistedConnectivityGraph',
      'savePersistedConformanceReport', 'saveUserAccessories',
    ]) {
      expect(body.indexOf(write), write).toBeGreaterThan(commitIdx);
    }
    // Supersede token re-checked before the write batches.
    expect(body.slice(commitIdx).match(/isSessionCurrent\(sessionToken\)/g)?.length)
      .toBeGreaterThanOrEqual(2);
  });

  it('fit index is hoisted in the hook (built per geometry, not per accessory)', () => {
    const hook = src('../hooks/useUserAccessories.ts');
    expect(hook).toContain('buildFitComponentIndex(components)');
    expect(hook).toContain('componentIndex: fitComponents.index');
    expect(hook.match(/buildFitComponentIndex/g)).toHaveLength(1); // one build via lazy fitMod (no static import)
  });

  it('snapshot chip uses semantic token; filename scrubbed under redaction', () => {
    const toolbar = src('../components/TopToolbar.tsx');
    expect(toolbar).not.toContain('violet-');
    expect(toolbar).toContain('pcb-badge-special');
    expect(toolbar).toContain('file name hidden while redaction is active');
    const app = src('../App.tsx');
    expect(app).toContain('redactionEnabled={state.redactionEnabled}');
    const snapshotSection = src('../components/BoardSnapshotSection.tsx');
    expect(snapshotSection).toContain('(file name hidden while redaction is active)');
  });

  it('undo scope + locked-delete notes and snap filter are wired', () => {
    const section = src('../plugins/models/UserAccessoriesSection.tsx');
    expect(section).toContain('Nudge and raw field edits are not undoable');
    expect(section).toContain('lock only prevents transform edits, not deletion');
    expect(section).toContain('accessory-snap-kind-filter');
    expect(section).toContain('accessory-snap-search');
  });
});
