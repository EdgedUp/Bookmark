#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const TEXT_ASSET_EXT_RE = /\.(js|mjs|css|html|svg|json)$/i;

/**
 * Lightweight CI bundle budgets for pcb-3d-viewer/assets/.
 * Sized with comfortable headroom above the current baseline
 * (57 files, 14.28 MiB total, 5.17 MiB JS+CSS, 623.6 KiB entry JS)
 * so normal feature work passes while accidental dependency bloat fails fast.
 */
export const PCB3D_ASSET_BUDGETS = Object.freeze({
  // 80 since the test coverage audit panel + widgets chunks (lazy) landed.
  maxAssetCount: 80,
  maxTotalBytes: 18 * 1024 * 1024,
  maxJsCssBytes: 7 * 1024 * 1024,
  // Stricter than 800 KB decimal (786,432 bytes = 768 KiB).
  maxEntryJsBytes: 768 * 1024,
  // Total JS eagerly fetched by pcb-3d-viewer/index.html (<script> + modulepreload).
  maxEagerJsBytes: 3_000_000,
  // Any single non-whitelisted JS/WASM asset above 800 KB fails fast.
  maxUnwhitelistedAssetBytes: 800_000,
});

/**
 * Known large WASM, worker, and vendor files intentionally allowed above
 * maxUnwhitelistedAssetBytes (800 KB). New oversized files fail until audited.
 */
export const WHITELISTED_LARGE_ASSETS = Object.freeze([
  { pattern: /^occt-import-js-[^/]+\.wasm$/i, reason: 'OpenCascade STEP importer WASM (~7.6 MB, lazy worker only)' },
  { pattern: /^boardui_wasm_bg-[^/]+\.wasm$/i, reason: 'boardui geometry kernel WASM (~1.95 MB)' },
  { pattern: /^procedural\.worker-[^/]+\.js$/i, reason: 'Procedural 3D package worker (~1.20 MB, lazy worker)' },
  { pattern: /^three-[^/]+\.js$/i, reason: 'Three.js vendor manual chunk (~1.44 MB)' },
]);

/**
 * Explicitly recognized Web Worker chunks in pcb-3d-viewer/assets/.
 */
export const WHITELISTED_WORKER_PATTERNS = Object.freeze([
  /^worker-[^/]+\.js$/i,
  /^drc\.worker-[^/]+\.js$/i,
  /^fastStep\.worker-[^/]+\.js$/i,
  /^connectivity\.worker-[^/]+\.js$/i,
  /^diff\.worker-[^/]+\.js$/i,
  /^signals\.worker-[^/]+\.js$/i,
  /^bvh\.worker-[^/]+\.js$/i,
  /^boardParse\.worker-[^/]+\.js$/i,
  /^procedural\.worker-[^/]+\.js$/i,
  /^emc\.worker-[^/]+\.js$/i,
  /^pdn\.worker-[^/]+\.js$/i,
  /^testcov\.worker-[^/]+\.js$/i,
]);

/**
 * Walk the reachability graph starting at pcb-3d-viewer/index.html and
 * return any files inside pcb-3d-viewer/assets/ that are not referenced
 * by the entry HTML or any reachable bundle/worker/stylesheet.
 */
export function findOrphanedPcb3dAssets(repoRoot = rootDir) {
  const viewerDir = path.join(repoRoot, 'pcb-3d-viewer');
  const indexPath = path.join(viewerDir, 'index.html');
  const assetsDir = path.join(viewerDir, 'assets');

  if (!fs.existsSync(indexPath) || !fs.existsSync(assetsDir)) {
    return { total: 0, live: [], orphaned: [], missing: [], missingDir: true };
  }

  const all = fs
    .readdirSync(assetsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  const allSet = new Set(all);
  const liveSet = new Set();
  const missingSet = new Set();
  const queue = [];

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  for (const match of indexHtml.matchAll(/assets\/([^"'?#\s>]+)/g)) {
    const name = decodeURIComponent(match[1]);
    if (!allSet.has(name)) {
      missingSet.add(name);
    } else if (!liveSet.has(name)) {
      liveSet.add(name);
      queue.push(name);
    }
  }

  while (queue.length > 0) {
    const cur = queue.pop();
    if (!TEXT_ASSET_EXT_RE.test(cur)) continue;
    const text = fs.readFileSync(path.join(assetsDir, cur), 'utf8');
    for (const candidate of all) {
      if (!liveSet.has(candidate) && text.includes(candidate)) {
        liveSet.add(candidate);
        queue.push(candidate);
      }
    }
  }

  const live = [...liveSet].sort((a, b) => a.localeCompare(b, 'en'));
  const orphaned = all.filter((name) => !liveSet.has(name));
  const missing = [...missingSet].sort((a, b) => a.localeCompare(b, 'en'));
  return { total: all.length, live, orphaned, missing, missingDir: false };
}

/**
 * Delete only orphaned assets (unreachable from index.html through live
 * chunks). sw.js is deliberately NOT a reachability root: a stale sw.js
 * lists orphaned chunks, so counting it would keep them alive forever.
 * Callers must resync sw.js after pruning. Refuses (throws, deletes
 * nothing) when index.html references a live asset missing on disk, so a
 * broken/partial build can never trigger deletions.
 */
export function pruneOrphanedPcb3dAssets(repoRoot = rootDir) {
  const result = findOrphanedPcb3dAssets(repoRoot);
  if (result.missingDir || result.total === 0) {
    throw new Error('pcb-3d-viewer/assets/ is missing or empty; refusing to prune.');
  }
  if (result.missing.length > 0) {
    throw new Error(
      `index.html references missing live asset(s): ${result.missing.join(', ')}; refusing to prune.`,
    );
  }
  const assetsDir = path.join(repoRoot, 'pcb-3d-viewer', 'assets');
  for (const name of result.orphaned) {
    fs.unlinkSync(path.join(assetsDir, name));
  }
  return { pruned: result.orphaned, live: result.live, total: result.total };
}

const WORKER_ASSET_RE = /(?:^worker-|\.worker-)[^/]+\.js$/i;
const NAMED_WORKER_CHUNK_RE = /\.worker-[^/]+\.js$/i;
const OVERSIZED_CHECK_EXT_RE = /\.(js|mjs|wasm)$/i;

export function measurePcb3dAssetBudgets(repoRoot = rootDir, budgets = PCB3D_ASSET_BUDGETS) {
  const viewerDir = path.join(repoRoot, 'pcb-3d-viewer');
  const indexPath = path.join(viewerDir, 'index.html');
  const assetsDir = path.join(viewerDir, 'assets');
  let count = 0;
  let totalBytes = 0;
  let jsCssBytes = 0;
  let entryJsBytes = 0;
  let eagerJsBytes = 0;
  const eagerJsFiles = [];
  const oversizedUnwhitelisted = [];
  const workerAssets = [];
  const unknownWorkerAssets = [];

  if (fs.existsSync(assetsDir)) {
    for (const entry of fs.readdirSync(assetsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const size = fs.statSync(path.join(assetsDir, entry.name)).size;
      count += 1;
      totalBytes += size;
      if (/\.(js|mjs|css)$/i.test(entry.name)) jsCssBytes += size;
      if (/^index-.*\.js$/i.test(entry.name)) entryJsBytes += size;
      if (WORKER_ASSET_RE.test(entry.name)) {
        const whitelisted = WHITELISTED_WORKER_PATTERNS.some((p) => p.test(entry.name));
        workerAssets.push({ name: entry.name, size, whitelisted });
        // A new *.worker-*.js chunk must be audited and added to
        // WHITELISTED_WORKER_PATTERNS deliberately, whatever its size.
        if (!whitelisted && NAMED_WORKER_CHUNK_RE.test(entry.name)) {
          unknownWorkerAssets.push({ name: entry.name, size });
        }
      }
      const isWhitelisted = WHITELISTED_LARGE_ASSETS.some((w) => w.pattern.test(entry.name));
      if (
        budgets.maxUnwhitelistedAssetBytes !== undefined &&
        OVERSIZED_CHECK_EXT_RE.test(entry.name) &&
        size > budgets.maxUnwhitelistedAssetBytes &&
        !isWhitelisted
      ) {
        oversizedUnwhitelisted.push({ name: entry.name, size });
      }
    }
  }
  workerAssets.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  unknownWorkerAssets.sort((a, b) => a.name.localeCompare(b.name, 'en'));

  if (fs.existsSync(indexPath) && fs.existsSync(assetsDir)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    const seen = new Set();
    for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="\.?\/?assets\/([^"'?#\s>]+)"[^>]*>/gi)) {
      const tag = match[0];
      const name = decodeURIComponent(match[1]);
      if (!/\.(?:m?js)$/i.test(name)) continue;
      if (/^<link\b/i.test(tag) && !/\brel=["']modulepreload["']/i.test(tag)) continue;
      if (seen.has(name)) continue;
      const fullPath = path.join(assetsDir, name);
      if (!fs.existsSync(fullPath)) continue;
      seen.add(name);
      const size = fs.statSync(fullPath).size;
      eagerJsBytes += size;
      eagerJsFiles.push({ name, size });
    }
  }

  const violations = [];
  if (count > budgets.maxAssetCount) {
    violations.push(`asset count ${count} > budget ${budgets.maxAssetCount}`);
  }
  if (totalBytes > budgets.maxTotalBytes) {
    violations.push(
      `total size ${(totalBytes / 1024 / 1024).toFixed(2)} MiB > budget ${(budgets.maxTotalBytes / 1024 / 1024).toFixed(2)} MiB`,
    );
  }
  if (jsCssBytes > budgets.maxJsCssBytes) {
    violations.push(
      `JS+CSS size ${(jsCssBytes / 1024 / 1024).toFixed(2)} MiB > budget ${(budgets.maxJsCssBytes / 1024 / 1024).toFixed(2)} MiB`,
    );
  }
  if (entryJsBytes > budgets.maxEntryJsBytes) {
    violations.push(
      `entry JS size ${(entryJsBytes / 1024).toFixed(1)} KiB > budget ${(budgets.maxEntryJsBytes / 1024).toFixed(1)} KiB`,
    );
  }
  if (budgets.maxEagerJsBytes !== undefined && eagerJsBytes > budgets.maxEagerJsBytes) {
    violations.push(
      `eager JS size ${(eagerJsBytes / 1000).toFixed(1)} KB > budget ${(budgets.maxEagerJsBytes / 1000).toFixed(1)} KB`,
    );
  }
  for (const item of oversizedUnwhitelisted) {
    violations.push(
      `non-whitelisted oversized asset ${item.name} (${(item.size / 1000).toFixed(1)} KB > ${(budgets.maxUnwhitelistedAssetBytes / 1000).toFixed(1)} KB)`,
    );
  }
  for (const item of unknownWorkerAssets) {
    violations.push(
      `unknown worker chunk ${item.name} (${(item.size / 1000).toFixed(1)} KB) is not in ` +
        'WHITELISTED_WORKER_PATTERNS; audit it and whitelist deliberately if intentional',
    );
  }

  const headroomFor = (bytes, budget) =>
    budget === undefined || budget === null
      ? { bytes, budgetBytes: null, headroomBytes: null, headroomPct: null }
      : {
          bytes,
          budgetBytes: budget,
          headroomBytes: budget - bytes,
          headroomPct: Number((((budget - bytes) / budget) * 100).toFixed(2)),
        };
  const entryHeadroom = headroomFor(entryJsBytes, budgets.maxEntryJsBytes);
  const eagerHeadroom = headroomFor(eagerJsBytes, budgets.maxEagerJsBytes);
  const headroom = {
    entryJsBytes,
    entryBudgetBytes: entryHeadroom.budgetBytes,
    entryHeadroomBytes: entryHeadroom.headroomBytes,
    entryHeadroomPct: entryHeadroom.headroomPct,
    eagerJsBytes,
    eagerBudgetBytes: eagerHeadroom.budgetBytes,
    eagerHeadroomBytes: eagerHeadroom.headroomBytes,
    eagerHeadroomPct: eagerHeadroom.headroomPct,
  };

  return {
    count,
    totalBytes,
    jsCssBytes,
    entryJsBytes,
    eagerJsBytes,
    eagerJsFiles,
    oversizedUnwhitelisted,
    workerAssets,
    unknownWorkerAssets,
    headroom,
    violations,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--prune')) {
  try {
    const { pruned, live } = pruneOrphanedPcb3dAssets();
    console.log(
      pruned.length === 0
        ? `No orphaned pcb-3d-viewer/assets/ chunks to prune (${live.length} live).`
        : `Pruned ${pruned.length} orphaned pcb-3d-viewer/assets/ chunk(s); ${live.length} live remain:\n  ${pruned.join('\n  ')}`,
    );
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
} else if (isMain) {
  const result = findOrphanedPcb3dAssets();
  if (result.missingDir || result.total === 0) {
    console.error('pcb-3d-viewer/assets/ is missing or empty. Run: npm run build:pcb3d');
    process.exit(1);
  }
  if (result.missing.length > 0) {
    console.error(
      `index.html references missing live asset(s) in pcb-3d-viewer/assets/:\n  ${result.missing.join('\n  ')}\n` +
      'Run `npm run build:pcb3d` to rebuild the viewer bundle.',
    );
    process.exit(1);
  }
  if (result.orphaned.length > 0) {
    const preview = result.orphaned.slice(0, 20).join('\n  ');
    const extra = result.orphaned.length > 20 ? `\n  ... (+${result.orphaned.length - 20} more)` : '';
    console.error(
      `Found ${result.orphaned.length} orphaned file(s) in pcb-3d-viewer/assets/ ` +
      `(not reachable from pcb-3d-viewer/index.html):\n  ${preview}${extra}\n` +
      'Run `npm run build:pcb3d` and stage deletions with `git add -A pcb-3d-viewer/assets`.',
    );
    process.exit(1);
  }
  const metrics = measurePcb3dAssetBudgets();
  const { headroom } = metrics;
  console.log(
    `Bundle headroom: entry JS ${(headroom.entryJsBytes / 1024).toFixed(1)} KiB of ` +
      `${(headroom.entryBudgetBytes / 1024).toFixed(1)} KiB (${headroom.entryHeadroomPct}% headroom); ` +
      `eager JS ${(headroom.eagerJsBytes / 1000).toFixed(1)} KB of ` +
      `${(headroom.eagerBudgetBytes / 1000).toFixed(1)} KB (${headroom.eagerHeadroomPct}% headroom); ` +
      `${metrics.workerAssets.length} worker chunk(s), all whitelisted: ` +
      `${metrics.unknownWorkerAssets.length === 0}.`,
  );
  if (headroom.entryHeadroomPct !== null && headroom.entryHeadroomPct < 5) {
    console.warn(
      `WARNING: entry JS headroom is ${headroom.entryHeadroomPct}% (< 5% of the ` +
        `${(headroom.entryBudgetBytes / 1024).toFixed(1)} KiB cap). The next feature may breach the ` +
        'entry budget; split a lazy chunk or raise PCB3D_ASSET_BUDGETS.maxEntryJsBytes with justification.',
    );
  }
  if (metrics.violations.length > 0) {
    console.error(
      `pcb-3d-viewer/assets/ exceeded bundle budget:\n  ${metrics.violations.join('\n  ')}\n` +
      'Inspect chunk sizes from `npm run build:pcb3d` or adjust PCB3D_ASSET_BUDGETS with justification.',
    );
    process.exit(1);
  }
  console.log(
    `pcb-3d-viewer/assets/ is clean (${result.live.length} live reachable file(s), 0 orphaned; ` +
    `${(metrics.totalBytes / 1024 / 1024).toFixed(2)} MiB total, ` +
    `${(metrics.jsCssBytes / 1024 / 1024).toFixed(2)} MiB JS+CSS, ` +
    `${(metrics.entryJsBytes / 1024).toFixed(1)} KiB entry JS, ` +
    `${(metrics.eagerJsBytes / 1000).toFixed(1)} KB eager JS).`,
  );
}
