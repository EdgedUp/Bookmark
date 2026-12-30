#!/usr/bin/env node
// Regenerate pcb-3d-studio/src/__tests__/fixtures/drc-golden-snapshots.json
// from the current DRC engine. Review the diff before committing: any change
// is a deliberate violation order/ID/count change, not a formality.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const studioDir = path.join(rootDir, 'pcb-3d-studio');
const outPath = path.join(studioDir, 'src', '__tests__', 'fixtures', 'drc-golden-snapshots.json');
const captureImport = path.join(studioDir, 'src', '__tests__', 'drcGoldenCapture.ts');

const require = createRequire(import.meta.url);
const esbuild = require(path.join(studioDir, 'node_modules', 'esbuild'));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drc-golden-'));
try {
  const entryTs = path.join(tmpDir, 'entry.ts');
  const outCjs = path.join(tmpDir, 'capture.cjs');
  fs.writeFileSync(
    entryTs,
    `import { writeDrcGolden } from ${JSON.stringify(captureImport)};\n` +
      `writeDrcGolden(process.argv[2], process.argv[3]);\n`,
    'utf8',
  );
  esbuild.buildSync({
    entryPoints: [entryTs],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: outCjs,
    target: 'node22',
    logLevel: 'silent',
  });
  execFileSync(process.execPath, [outCjs, studioDir, outPath], { stdio: 'inherit', timeout: 300_000 });
  console.log(`Wrote ${path.relative(rootDir, outPath)}`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
