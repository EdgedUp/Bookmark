#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const vendorDir = path.join(rootDir, 'pcb-3d-studio', 'vendor');
const samplesDestDir = path.join(rootDir, 'pcb-3d-studio', 'public', 'samples');

const BOARDUI_REPO = process.env.BOARDUI_REPO_URL || 'https://github.com/EdgedUp/boardui.git';
const BOARDUI_REF = process.env.BOARDUI_REF || 'master';
const WASM_BINDGEN_VERSION = '0.2.129';
const BINARYEN_VERSION = 'version_133';
const keepBuildDir = process.argv.includes('--keep-build-dir');
const viewerOnly = process.argv.includes('--viewer-only');

const dirFlagIdx = process.argv.indexOf('--dir');
const buildDir =
  dirFlagIdx >= 0 && process.argv[dirFlagIdx + 1]
    ? path.resolve(process.argv[dirFlagIdx + 1])
    : process.env.BOARDUI_BUILD_DIR
      ? path.resolve(process.env.BOARDUI_BUILD_DIR)
      : path.join(os.tmpdir(), 'boardui-build');

const toolsDir = path.join(buildDir, 'target', 'tools');
const toolsBinDir = path.join(toolsDir, 'bin');

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, {
    stdio: 'inherit',
    ...opts,
  });
}

function capture(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  }).trim();
}

function hasCommand(cmd, envPath) {
  const dirs = (envPath || process.env.PATH || '').split(path.delimiter);
  for (const d of dirs) {
    if (!d) continue;
    const candidate = path.join(d, cmd);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function ensureWasmTarget() {
  const installed = capture('rustup', ['target', 'list', '--installed']);
  if (!installed.split(/\r?\n/).includes('wasm32-unknown-unknown')) {
    run('rustup', ['target', 'add', 'wasm32-unknown-unknown']);
  } else {
    console.log('rustup target wasm32-unknown-unknown already installed.');
  }
}

function ensureWasmBindgen() {
  fs.mkdirSync(toolsBinDir, { recursive: true });
  const existing = path.join(toolsBinDir, 'wasm-bindgen');
  if (fs.existsSync(existing)) {
    const ver = capture(existing, ['--version']);
    if (ver.includes(WASM_BINDGEN_VERSION)) {
      console.log(`Found ${ver} in ${toolsBinDir}`);
      return;
    }
  }

  const sysBin = hasCommand('wasm-bindgen');
  if (sysBin) {
    try {
      const ver = capture(sysBin, ['--version']);
      if (ver.includes(WASM_BINDGEN_VERSION)) {
        console.log(`Found matching ${ver} at ${sysBin}`);
        return;
      }
    } catch {
      // fall through to install
    }
  }

  const platform = process.platform;
  const arch = process.arch;
  if (platform === 'linux' && arch === 'x64') {
    const url = `https://github.com/rustwasm/wasm-bindgen/releases/download/${WASM_BINDGEN_VERSION}/wasm-bindgen-${WASM_BINDGEN_VERSION}-x86_64-unknown-linux-musl.tar.gz`;
    const tmpTar = path.join(toolsDir, 'wasm-bindgen.tar.gz');
    try {
      console.log(`Downloading prebuilt wasm-bindgen ${WASM_BINDGEN_VERSION}...`);
      run('curl', ['-fsSL', url, '-o', tmpTar]);
      run('tar', ['-xzf', tmpTar, '-C', toolsDir, '--strip-components=1']);
      const extracted = path.join(toolsDir, 'wasm-bindgen');
      if (fs.existsSync(extracted) && !fs.existsSync(existing)) {
        fs.copyFileSync(extracted, existing);
        fs.chmodSync(existing, 0o755);
      }
      fs.rmSync(tmpTar, { force: true });
      if (fs.existsSync(existing)) {
        console.log(`Installed ${capture(existing, ['--version'])}`);
        return;
      }
    } catch (err) {
      console.warn(`Prebuilt wasm-bindgen download failed (${err.message}); falling back to cargo install.`);
      fs.rmSync(tmpTar, { force: true });
    }
  }

  run('cargo', [
    'install',
    'wasm-bindgen-cli',
    '--version',
    WASM_BINDGEN_VERSION,
    '--locked',
    '--root',
    toolsDir,
  ]);
}

function ensureWasmOpt() {
  const existing = path.join(toolsBinDir, 'wasm-opt');
  if (fs.existsSync(existing) || hasCommand('wasm-opt')) {
    console.log('wasm-opt already available.');
    return;
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    const url = `https://github.com/WebAssembly/binaryen/releases/download/${BINARYEN_VERSION}/binaryen-${BINARYEN_VERSION}-x86_64-linux.tar.gz`;
    const tmpTar = path.join(toolsDir, 'binaryen.tar.gz');
    try {
      console.log(`Downloading optional wasm-opt (${BINARYEN_VERSION})...`);
      run('curl', ['-fsSL', url, '-o', tmpTar]);
      run('tar', ['-xzf', tmpTar, '-C', toolsDir]);
      const unpackedBin = path.join(toolsDir, `binaryen-${BINARYEN_VERSION}`, 'bin', 'wasm-opt');
      if (fs.existsSync(unpackedBin)) {
        fs.copyFileSync(unpackedBin, existing);
        fs.chmodSync(existing, 0o755);
        console.log(`Installed wasm-opt to ${existing}`);
      }
      fs.rmSync(tmpTar, { force: true });
    } catch (err) {
      console.warn(`Optional wasm-opt download skipped (${err.message}).`);
      fs.rmSync(tmpTar, { force: true });
    }
  }
}

function copySampleFile(relSrc, relDest = relSrc) {
  const src = path.join(buildDir, 'spec', 'samples', relSrc);
  const dst = path.join(samplesDestDir, relDest);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing expected sample file: ${src}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function verifyTarballContains(tgzPath, requiredEntries) {
  const listing = capture('tar', ['-tzf', tgzPath]);
  const lines = new Set(listing.split(/\r?\n/).filter(Boolean));
  for (const entry of requiredEntries) {
    if (!lines.has(entry)) {
      throw new Error(`Tarball ${path.basename(tgzPath)} is missing expected entry: ${entry}`);
    }
  }
  console.log(`Verified ${path.basename(tgzPath)} (${(fs.statSync(tgzPath).size / 1e6).toFixed(2)} MB)`);
}

function main() {
  if (!fs.existsSync(path.join(buildDir, '.git'))) {
    fs.rmSync(buildDir, { recursive: true, force: true });
    run('git', ['clone', '--depth=1', '--branch', BOARDUI_REF, BOARDUI_REPO, buildDir]);
  } else {
    // Reused clone: reset to pristine BEFORE patching. Re-running the patch
    // on a tree patched by an older patch version is the upgrade trap —
    // coarse already-markers skip new code while later sections forward to
    // APIs that were never added, yielding an inconsistent viewer build.
    // Tracked modifications are discarded everywhere; untracked files are
    // cleaned only under packages/viewer/src (the patched tree) so tool
    // caches (target/tools, node_modules) survive for speed.
    console.log(`Reusing existing clone at ${buildDir}; resetting to pristine before patching`);
    run('git', ['-C', buildDir, 'reset', '--hard', 'HEAD']);
    run('git', ['-C', buildDir, 'clean', '-fd', '--', 'packages/viewer/src']);
  }

  const patchScript = path.join(__dirname, 'patch-boardui-viewer.mjs');
  if (fs.existsSync(patchScript)) {
    run('node', [patchScript, buildDir]);
  }

  const buildEnv = {
    ...process.env,
    RUSTUP_TOOLCHAIN: process.env.RUSTUP_TOOLCHAIN || 'stable',
    PATH: `${toolsBinDir}${path.delimiter}${process.env.PATH || ''}`,
  };

  if (viewerOnly) {
    const convTgz = path.join(vendorDir, 'boardui-converter-1.2.0.tgz');
    if (!fs.existsSync(convTgz)) {
      throw new Error(`--viewer-only requires existing ${convTgz}`);
    }
    const convDir = path.join(buildDir, 'packages', 'converter');
    run('tar', ['-xzf', convTgz, '-C', convDir, '--strip-components=1', 'package/dist', 'package/wasm']);
    run('pnpm', ['install', '--frozen-lockfile', '--config.engine-strict=false'], {
      cwd: buildDir,
      env: buildEnv,
    });
    run('pnpm', ['--filter', '@boardui/viewer', 'build'], {
      cwd: buildDir,
      env: buildEnv,
    });
    fs.mkdirSync(vendorDir, { recursive: true });
    run('pnpm', ['pack', '--pack-destination', vendorDir], {
      cwd: path.join(buildDir, 'packages', 'viewer'),
      env: buildEnv,
    });
    verifyTarballContains(path.join(vendorDir, 'boardui-viewer-1.2.0.tgz'), [
      'package/dist/index.js',
      'package/dist/bvh.worker.js',
      'package/dist/materials.js',
      'package/dist/renderer.js',
    ]);
    if (!keepBuildDir) {
      fs.rmSync(buildDir, { recursive: true, force: true });
      console.log(`Removed temporary build directory ${buildDir}`);
    }
    return;
  }

  ensureWasmTarget();
  ensureWasmBindgen();
  ensureWasmOpt();

  run('pnpm', ['install', '--frozen-lockfile', '--config.engine-strict=false'], {
    cwd: buildDir,
    env: buildEnv,
  });

  run(
    'pnpm',
    [
      '--filter',
      '@boardui/converter',
      '--filter',
      '@boardui/viewer',
      '--filter',
      '@boardui/models',
      '--filter',
      '@boardui/react',
      'build',
    ],
    {
      cwd: buildDir,
      env: buildEnv,
    }
  );

  fs.rmSync(vendorDir, { recursive: true, force: true });
  fs.mkdirSync(vendorDir, { recursive: true });

  const packages = [
    {
      dir: 'packages/converter',
      expected: 'boardui-converter-1.2.0.tgz',
      mustContain: ['package/dist/index.js', 'package/dist/worker.js', 'package/wasm/boardui_wasm_bg.wasm'],
    },
    {
      dir: 'packages/viewer',
      expected: 'boardui-viewer-1.2.0.tgz',
      mustContain: ['package/dist/index.js', 'package/dist/bvh.worker.js'],
    },
    {
      dir: 'packages/models',
      expected: 'boardui-models-1.2.0.tgz',
      mustContain: ['package/dist/index.js', 'package/dist/step.worker.js', 'package/occt/occt-import-js.wasm'],
    },
    {
      dir: 'packages/react',
      expected: 'boardui-react-1.2.0.tgz',
      mustContain: ['package/dist/board-viewer.js', 'package/dist/widget.js'],
    },
  ];

  for (const pkg of packages) {
    const pkgDir = path.join(buildDir, pkg.dir);
    run('pnpm', ['pack', '--pack-destination', vendorDir], {
      cwd: pkgDir,
      env: buildEnv,
    });
    const tgzPath = path.join(vendorDir, pkg.expected);
    if (!fs.existsSync(tgzPath)) {
      const files = fs.readdirSync(vendorDir).join(', ');
      throw new Error(`Expected ${pkg.expected} in ${vendorDir}, found: ${files}`);
    }
    verifyTarballContains(tgzPath, pkg.mustContain);
  }

  fs.rmSync(samplesDestDir, { recursive: true, force: true });
  fs.mkdirSync(samplesDestDir, { recursive: true });

  const sampleFiles = [
    'altium-ldo-pcb/LDO-PCB.cvg',
    'altium-ldo-pcb/LICENSE',
    'kicad-blind-buried-vias/blind-buried-vias.xml',
    'kicad-blind-buried-vias/LICENSE',
    'kicad-miao/miao.xml',
    'kicad-miao/LICENSE',
    'hand-written/minimal-2layer/minimal-2layer.xml',
    'hand-written/user-models/user-models.xml',
    'hand-written/user-models/models.json',
    'hand-written/user-models/r0603.gltf',
  ];
  for (const rel of sampleFiles) {
    copySampleFile(rel);
  }
  console.log(`Copied ${sampleFiles.length} sample files to ${samplesDestDir}`);

  if (!keepBuildDir) {
    fs.rmSync(buildDir, { recursive: true, force: true });
    console.log(`Removed temporary build directory ${buildDir}`);
  } else {
    console.log(`Kept build directory ${buildDir}`);
  }
}

main();
