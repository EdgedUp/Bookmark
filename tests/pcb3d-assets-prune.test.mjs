import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  findOrphanedPcb3dAssets,
  pruneOrphanedPcb3dAssets,
} from '../scripts/check-pcb3d-assets.mjs';

function makeFixture(files, indexRefs) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-prune-'));
  const assetsDir = path.join(root, 'pcb-3d-viewer', 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(assetsDir, name), content);
  }
  const tags = indexRefs.map((name) => `<script src="./assets/${name}"></script>`).join('\n');
  fs.writeFileSync(path.join(root, 'pcb-3d-viewer', 'index.html'), tags);
  return { root, assetsDir };
}

test('prune deletes only orphaned chunks, keeps index + transitively live', () => {
  const { root, assetsDir } = makeFixture(
    {
      'index-AAA.js': 'import "./chunk-BBB.js";',
      'chunk-BBB.js': 'export const x = "worker-CCC.js";',
      'worker-CCC.js': 'export {};',
      'index-OLD.js': 'stale entry',
      'chunk-OLD.js': 'stale chunk',
    },
    ['index-AAA.js'],
  );
  const result = pruneOrphanedPcb3dAssets(root);
  assert.deepEqual(result.pruned, ['chunk-OLD.js', 'index-OLD.js']);
  assert.deepEqual(fs.readdirSync(assetsDir).sort(), [
    'chunk-BBB.js',
    'index-AAA.js',
    'worker-CCC.js',
  ]);
  // Idempotent: second prune is a no-op.
  assert.deepEqual(pruneOrphanedPcb3dAssets(root).pruned, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('prune refuses and deletes nothing when a live asset is missing', () => {
  const { root, assetsDir } = makeFixture(
    { 'index-AAA.js': 'x', 'orphan-OLD.js': 'stale' },
    ['index-AAA.js', 'index-MISSING.js'],
  );
  const found = findOrphanedPcb3dAssets(root);
  assert.deepEqual(found.missing, ['index-MISSING.js']);
  assert.throws(() => pruneOrphanedPcb3dAssets(root), /missing live asset/);
  assert.deepEqual(fs.readdirSync(assetsDir).sort(), ['index-AAA.js', 'orphan-OLD.js']);
  fs.rmSync(root, { recursive: true, force: true });
});

test('prune refuses when assets dir is missing or empty', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-prune-'));
  assert.throws(() => pruneOrphanedPcb3dAssets(root), /missing or empty/);
  fs.rmSync(root, { recursive: true, force: true });
});
