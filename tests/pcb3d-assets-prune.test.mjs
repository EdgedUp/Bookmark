import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  findOrphanedPcb3dAssets,
  measurePcb3dAssetBudgets,
  PCB3D_ASSET_BUDGETS,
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

// --- Bundle budget measurement (measurePcb3dAssetBudgets) ---

function makeBundleFixture(files, indexHtml) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb3d-bundle-'));
  const assetsDir = path.join(root, 'pcb-3d-viewer', 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const [name, size] of Object.entries(files)) {
    fs.writeFileSync(path.join(assetsDir, name), Buffer.alloc(size, 0x61));
  }
  fs.writeFileSync(path.join(root, 'pcb-3d-viewer', 'index.html'), indexHtml);
  return root;
}

// Budgets with the aggregate caps lifted so a test isolates one rule.
const LOOSE_BUDGETS = {
  ...PCB3D_ASSET_BUDGETS,
  maxAssetCount: 1000,
  maxTotalBytes: 1024 * 1024 * 1024,
  maxJsCssBytes: 1024 * 1024 * 1024,
};

test('bundle: entry counts index-*.js, eager counts script + modulepreload JS once, lazy/CSS excluded', () => {
  const root = makeBundleFixture(
    {
      'index-AAA.js': 1000,
      'chunk-BBB.js': 2000,
      'lazy-CCC.js': 500,
      'style-DDD.css': 300,
    },
    [
      '<script type="module" src="./assets/index-AAA.js"></script>',
      '<link rel="modulepreload" href="./assets/chunk-BBB.js">',
      '<link rel="modulepreload" href="./assets/chunk-BBB.js">',
      '<link rel="stylesheet" href="./assets/style-DDD.css">',
    ].join('\n'),
  );
  const m = measurePcb3dAssetBudgets(root, LOOSE_BUDGETS);
  assert.equal(m.entryJsBytes, 1000);
  assert.equal(m.eagerJsBytes, 3000);
  assert.deepEqual(m.eagerJsFiles.map((f) => f.name), ['index-AAA.js', 'chunk-BBB.js']);
  assert.deepEqual(m.violations, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('bundle: oversized check applies to .js/.mjs/.wasm only, images exempt', () => {
  const root = makeBundleFixture(
    {
      'index-AAA.js': 100,
      'big-AAA.js': 900_000,
      'big-BBB.mjs': 900_000,
      'big-CCC.wasm': 900_000,
      'big-DDD.png': 900_000,
    },
    '<script src="./assets/index-AAA.js"></script>',
  );
  const m = measurePcb3dAssetBudgets(root, LOOSE_BUDGETS);
  assert.deepEqual(
    m.oversizedUnwhitelisted.map((o) => o.name).sort(),
    ['big-AAA.js', 'big-BBB.mjs', 'big-CCC.wasm'],
  );
  assert.equal(m.violations.length, 3);
  fs.rmSync(root, { recursive: true, force: true });
});

test('bundle: whitelisted large assets pass the oversized check', () => {
  const root = makeBundleFixture(
    {
      'index-AAA.js': 100,
      'three-AAA.js': 1_500_000,
      'occt-import-js-AAA.wasm': 7_600_000,
      'procedural.worker-AAA.js': 1_200_000,
    },
    '<script src="./assets/index-AAA.js"></script>',
  );
  const m = measurePcb3dAssetBudgets(root, LOOSE_BUDGETS);
  assert.deepEqual(m.oversizedUnwhitelisted, []);
  assert.deepEqual(m.violations, []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('bundle: unknown *.worker-*.js chunk is a violation needing audit, known workers listed', () => {
  const root = makeBundleFixture(
    {
      'index-AAA.js': 100,
      'drc.worker-AAA.js': 1000,
      'worker-BBB.js': 1000,
      'mystery.worker-CCC.js': 1000,
    },
    '<script src="./assets/index-AAA.js"></script>',
  );
  const m = measurePcb3dAssetBudgets(root, LOOSE_BUDGETS);
  assert.deepEqual(m.unknownWorkerAssets.map((w) => w.name), ['mystery.worker-CCC.js']);
  assert.match(m.violations.join(' '), /unknown worker chunk mystery\.worker-CCC\.js.*WHITELISTED_WORKER_PATTERNS/);
  assert.deepEqual(
    m.workerAssets.map((w) => [w.name, w.whitelisted]),
    [
      ['drc.worker-AAA.js', true],
      ['mystery.worker-CCC.js', false],
      ['worker-BBB.js', true],
    ],
  );
  fs.rmSync(root, { recursive: true, force: true });
});

test('bundle: headroom reports entry/eager bytes and percent of cap', () => {
  const entryBytes = Math.floor(PCB3D_ASSET_BUDGETS.maxEntryJsBytes * 0.97);
  const root = makeBundleFixture(
    { 'index-AAA.js': entryBytes, 'chunk-BBB.js': 100_000 },
    [
      '<script src="./assets/index-AAA.js"></script>',
      '<link rel="modulepreload" href="./assets/chunk-BBB.js">',
    ].join('\n'),
  );
  const m = measurePcb3dAssetBudgets(root, LOOSE_BUDGETS);
  assert.equal(m.headroom.entryJsBytes, entryBytes);
  assert.equal(m.headroom.entryBudgetBytes, PCB3D_ASSET_BUDGETS.maxEntryJsBytes);
  assert.equal(m.headroom.entryHeadroomBytes, PCB3D_ASSET_BUDGETS.maxEntryJsBytes - entryBytes);
  assert.ok(m.headroom.entryHeadroomPct > 2.9 && m.headroom.entryHeadroomPct < 3.1);
  assert.equal(m.headroom.eagerJsBytes, entryBytes + 100_000);
  assert.equal(
    m.headroom.eagerHeadroomBytes,
    PCB3D_ASSET_BUDGETS.maxEagerJsBytes - (entryBytes + 100_000),
  );
  assert.ok(m.headroom.eagerHeadroomPct > 0);
  fs.rmSync(root, { recursive: true, force: true });
});
