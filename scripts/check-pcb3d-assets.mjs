#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const TEXT_ASSET_EXT_RE = /\.(js|mjs|css|html|svg|json)$/i;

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
    return { total: 0, live: [], orphaned: [], missingDir: true };
  }

  const all = fs
    .readdirSync(assetsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  const allSet = new Set(all);
  const liveSet = new Set();
  const queue = [];

  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  for (const match of indexHtml.matchAll(/assets\/([^"'?#\s>]+)/g)) {
    const name = decodeURIComponent(match[1]);
    if (allSet.has(name) && !liveSet.has(name)) {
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
  return { total: all.length, live, orphaned, missingDir: false };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = findOrphanedPcb3dAssets();
  if (result.missingDir || result.total === 0) {
    console.error('pcb-3d-viewer/assets/ is missing or empty. Run: npm run build:pcb3d');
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
  console.log(`pcb-3d-viewer/assets/ is clean (${result.live.length} live reachable file(s), 0 orphaned).`);
}
