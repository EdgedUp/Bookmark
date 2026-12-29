#!/usr/bin/env node
// Applies the @boardui/viewer source patches (§1–§11) to a boardui
// clone: node scripts/patch-boardui-viewer.mjs <buildDir>
// where <buildDir>/packages/viewer/src is the viewer source tree.
// scripts/pack-boardui.mjs resets reused clones to pristine, runs
// this, builds, and repacks the vendored tarballs.
//
// Sections live in scripts/boardui-patches/ (see its README.md) and
// MUST run in PATCH_SECTIONS order — later sections match text that
// earlier sections produce (e.g. §11's import block needs §1+§9).
// The order below is explicit and load-bearing, never alphabetical.
import fs from 'node:fs';
import path from 'node:path';
import { viewerPaths } from './boardui-patches/patchUtils.mjs';
import { applySection01 } from './boardui-patches/section01-renderer-camera.mjs';
import { applySection02 } from './boardui-patches/section02-materials.mjs';
import { applySection03 } from './boardui-patches/section03-element-api.mjs';
import { applySection04 } from './boardui-patches/section04-index-exports.mjs';
import { applySection05 } from './boardui-patches/section05-bodies.mjs';
import { applySection06 } from './boardui-patches/section06-board-model.mjs';
import { applySection07 } from './boardui-patches/section07-runtime-models.mjs';
import { applySection08 } from './boardui-patches/section08-element-models.mjs';
import { applySection09 } from './boardui-patches/section09-lighting.mjs';
import { applySection10 } from './boardui-patches/section10-dpr.mjs';
import { applySection11 } from './boardui-patches/section11-overlays.mjs';

const PATCH_SECTIONS = [
  { id: '§1', file: 'section01-renderer-camera.mjs', apply: applySection01 },
  { id: '§2', file: 'section02-materials.mjs', apply: applySection02 },
  { id: '§3', file: 'section03-element-api.mjs', apply: applySection03 },
  { id: '§4', file: 'section04-index-exports.mjs', apply: applySection04 },
  { id: '§5', file: 'section05-bodies.mjs', apply: applySection05 },
  { id: '§6', file: 'section06-board-model.mjs', apply: applySection06 },
  { id: '§7', file: 'section07-runtime-models.mjs', apply: applySection07 },
  { id: '§8', file: 'section08-element-models.mjs', apply: applySection08 },
  { id: '§9', file: 'section09-lighting.mjs', apply: applySection09 },
  { id: '§10', file: 'section10-dpr.mjs', apply: applySection10 },
  { id: '§11', file: 'section11-overlays.mjs', apply: applySection11 },
];

const buildDir = process.argv[2] ? path.resolve(process.argv[2]) : '/tmp/boardui-build';
const ctx = viewerPaths(buildDir);

if (!fs.existsSync(ctx.viewerSrc)) {
  throw new Error(`Viewer source directory not found: ${ctx.viewerSrc}`);
}

for (const section of PATCH_SECTIONS) {
  section.apply(ctx);
}

console.log('Successfully patched @boardui/viewer source.');
