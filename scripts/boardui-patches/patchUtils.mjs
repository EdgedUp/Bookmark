// Leaf utilities for the @boardui/viewer patch sections.
// This module imports nothing from the section modules (acyclic):
// sections import replaceExact from here, never the reverse.
import fs from 'node:fs';
import path from 'node:path';

/**
 * Idempotent exact-string patch: skip when the already-marker (or the
 * replacement itself) is present, throw when the target is missing so
 * a stale/pristine mismatch fails loudly instead of half-applying.
 * Every call site carries an explicit stable already-marker.
 */
export function replaceExact(filePath, target, replacement, label, alreadyMarker) {
  const raw = fs.readFileSync(filePath, 'utf8');
  if (alreadyMarker ? raw.includes(alreadyMarker) : raw.includes(replacement)) {
    console.log(`Already patched (${label}) in ${path.basename(filePath)}`);
    return;
  }
  if (!raw.includes(target)) {
    throw new Error(`Patch target not found (${label}) in ${filePath}`);
  }
  fs.writeFileSync(filePath, raw.replace(target, replacement), 'utf8');
  console.log(`Patched (${label}) in ${path.basename(filePath)}`);
}

/** Absolute paths of every viewer source file the sections patch. */
export function viewerPaths(buildDir) {
  const viewerSrc = path.join(buildDir, 'packages', 'viewer', 'src');
  return {
    buildDir,
    viewerSrc,
    rendererPath: path.join(viewerSrc, 'renderer.ts'),
    materialsPath: path.join(viewerSrc, 'materials.ts'),
    elementPath: path.join(viewerSrc, 'element.ts'),
    indexPath: path.join(viewerSrc, 'index.ts'),
    bodiesPath: path.join(viewerSrc, 'bodies.ts'),
    boardModelPath: path.join(viewerSrc, 'board-model.ts'),
    runtimeModelsPath: path.join(viewerSrc, 'runtime-models.ts'),
  };
}
