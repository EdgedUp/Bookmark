import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../..');
const patchScript = path.join(repoRoot, 'scripts/patch-boardui-viewer.mjs');
const patchSectionsDir = path.join(repoRoot, 'scripts/boardui-patches');

/** Section files in PATCH_SECTIONS declared order (explicit and
 *  load-bearing, never alphabetical), parsed from the entrypoint. */
function patchSectionFiles(): string[] {
  const entry = fs.readFileSync(patchScript, 'utf8');
  const block = entry.slice(entry.indexOf('const PATCH_SECTIONS'));
  const files = [...block.matchAll(/file:\s*'([^']+)'/g)].map((m) => m[1]);
  expect(files.length).toBeGreaterThan(0);
  return files;
}

/** Entrypoint + section sources concatenated in PATCH_SECTIONS order,
 *  so parsePatchCalls sees calls in exact execution order. */
function readPatchSources(): string {
  const parts = [fs.readFileSync(patchScript, 'utf8')];
  for (const file of patchSectionFiles()) {
    parts.push(fs.readFileSync(path.join(patchSectionsDir, file), 'utf8'));
  }
  return parts.join('\n');
}
const viewerTgz = path.join(repoRoot, 'pcb-3d-studio/vendor/boardui-viewer-1.2.0.tgz');
const nmViewerDist = path.join(repoRoot, 'pcb-3d-studio/node_modules/@boardui/viewer/dist');
const threeModule = path.join(
  repoRoot, 'pcb-3d-studio/node_modules/three/build/three.module.js',
);
const tscBin = path.join(repoRoot, 'pcb-3d-studio/node_modules/typescript/bin/tsc');
const threeTypes = path.join(
  repoRoot, 'pcb-3d-studio/node_modules/@types/three/index.d.ts',
);

interface PatchCall {
  fileVar: string;
  target: string;
  replacement: string;
  label: string;
  marker: string | null;
}

const FILE_VARS: Record<string, string> = {
  rendererPath: 'renderer.ts',
  elementPath: 'element.ts',
  indexPath: 'index.ts',
  bodiesPath: 'bodies.ts',
  boardModelPath: 'board-model.ts',
  runtimeModelsPath: 'runtime-models.ts',
};

/** Parse replaceExact(file, `target`, `replacement`, 'label', 'marker'?) calls
 *  out of the patch script so the idempotency fixture is synthesized from the
 *  script itself and can never drift from it. */
function parsePatchCalls(src: string): PatchCall[] {
  const calls: PatchCall[] = [];
  let i = 0;
  const skipWs = () => { while (i < src.length && /\s/.test(src[i])) i += 1; };
  const readTemplate = (): string => {
    expect(src[i]).toBe('`');
    i += 1;
    let out = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '\\' && i + 1 < src.length) {
        const n = src[i + 1];
        if (n === '`' || n === '\\' || n === '$') { out += n; i += 2; continue; }
        if (n === 'n') { out += '\n'; i += 2; continue; }
        if (n === 't') { out += '\t'; i += 2; continue; }
        out += c; i += 1; continue;
      }
      if (c === '`') { i += 1; return out; }
      out += c; i += 1;
    }
    throw new Error('unterminated template literal in patch script');
  };
  const readQuoted = (): string => {
    expect(src[i]).toBe("'");
    i += 1;
    let out = '';
    while (i < src.length) {
      const c = src[i];
      if (c === '\\' && i + 1 < src.length) {
        const n = src[i + 1];
        if (n === 'n') out += '\n';
        else if (n === 't') out += '\t';
        else out += n;
        i += 2; continue;
      }
      if (c === "'") { i += 1; return out; }
      out += c; i += 1;
    }
    throw new Error('unterminated quoted string in patch script');
  };
  for (;;) {
    const at = src.indexOf('replaceExact(', i);
    if (at < 0) break;
    i = at + 'replaceExact('.length;
    skipWs();
    const varMatch = /^[A-Za-z]+/.exec(src.slice(i));
    if (!varMatch || !(varMatch[0] in FILE_VARS)) continue; // definition site
    const fileVar = varMatch[0];
    i += fileVar.length;
    skipWs(); expect(src[i]).toBe(','); i += 1; skipWs();
    const target = readTemplate();
    skipWs(); expect(src[i]).toBe(','); i += 1; skipWs();
    const replacement = readTemplate();
    skipWs(); expect(src[i]).toBe(','); i += 1; skipWs();
    const label = readQuoted();
    skipWs();
    let marker: string | null = null;
    if (src[i] === ',') {
      i += 1; skipWs();
      if (src[i] === "'") marker = readQuoted();
    }
    calls.push({ fileVar, target, replacement, label, marker });
  }
  return calls;
}

/** Synthesize a pristine-like viewer/src tree from the patch targets.
 *  Chained targets (already contained in an earlier replacement for the
 *  same file) are omitted: in a real tree they only exist after the
 *  earlier patch lands, exactly as the script expects. */
function synthesizeFixture(calls: PatchCall[]): Map<string, string> {
  const files = new Map<string, string[]>();
  const earlierReplacements = new Map<string, string[]>();
  const earlierMarkers = new Map<string, string[]>();
  for (const call of calls) {
    const file = FILE_VARS[call.fileVar];
    const earlier = earlierReplacements.get(file) ?? [];
    const markers = earlierMarkers.get(file) ?? [];
    // Omit chained targets (inside an earlier replacement) and composed
    // targets (containing an earlier marker, e.g. the §11 import block
    // that §1+§9 jointly produce): in a real tree both only exist after
    // the earlier patches land.
    const chained = earlier.some((r) => r.includes(call.target));
    const composed = markers.some((m) => call.target.includes(m));
    if (!chained && !composed) {
      const parts = files.get(file) ?? [];
      parts.push(call.target);
      files.set(file, parts);
    }
    earlier.push(call.replacement);
    earlierReplacements.set(file, earlier);
    if (call.marker) markers.push(call.marker);
    earlierMarkers.set(file, markers);
  }
  const out = new Map<string, string>();
  for (const [file, parts] of files) {
    out.set(file, `${parts.join('\n/* ---- fixture separator ---- */\n')}\n`);
  }
  // Element three-import injection needs an existing three import.
  out.set('element.ts', `import { Vector3 } from 'three';\n${out.get('element.ts') ?? ''}`);
  out.set('materials.ts', '// pristine materials placeholder\n');
  return out;
}

function writeFixture(root: string, files: Map<string, string>): void {
  const srcDir = path.join(root, 'packages', 'viewer', 'src');
  fs.mkdirSync(srcDir, { recursive: true });
  for (const [file, content] of files) {
    fs.writeFileSync(path.join(srcDir, file), content, 'utf8');
  }
}

function readFixture(root: string): Map<string, string> {
  const srcDir = path.join(root, 'packages', 'viewer', 'src');
  const out = new Map<string, string>();
  for (const file of fs.readdirSync(srcDir).sort()) {
    out.set(file, fs.readFileSync(path.join(srcDir, file), 'utf8'));
  }
  return out;
}

function runPatch(root: string): string {
  // stdio pipe capture: a passing run must be silent on stderr, and a
  // failing run's stack trace is asserted from the captured stderr
  // instead of leaking bogus traces into the test output.
  const result = spawnSync(process.execPath, [patchScript, root], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    throw Object.assign(
      new Error(`patch-boardui-viewer exited ${result.status}`),
      { stderr: result.stderr, stdout: result.stdout, status: result.status },
    );
  }
  expect(result.stderr).toBe('');
  return result.stdout;
}

describe('@boardui/viewer §11 overlay patch contract', () => {
  it('patch-boardui-viewer.mjs has valid syntax and avoids bare Three types in element.ts', () => {
    execFileSync(process.execPath, ['--check', patchScript], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Every section file (except the leaf patchUtils/README) must be
    // declared in PATCH_SECTIONS, and every declared file must exist
    // and parse. Order is the declared order, never alphabetical.
    const declared = patchSectionFiles();
    const onDisk = fs.readdirSync(patchSectionsDir)
      .filter((f) => f.endsWith('.mjs') && f !== 'patchUtils.mjs')
      .sort();
    expect([...declared].sort()).toEqual(onDisk);
    // One node process imports every section + patchUtils (syntax and
    // link check; sections only define functions on import). Spawning
    // node --check per file times out under parallel test load.
    const sectionUrls = [...declared, 'patchUtils.mjs']
      .map((file) => pathToFileURL(path.join(patchSectionsDir, file)).href);
    execFileSync(process.execPath, [
      '--input-type=module',
      '-e',
      `await Promise.all(${JSON.stringify(sectionUrls)}.map((u) => import(u)));`,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const src = readPatchSources();
    expect(src).toContain('includeOverlays?: boolean;');
    expect(src).toContain('setOcclusionClippingPlane(');
    expect(src).toContain('getOcclusionDistanceAtPoint(');
    expect(src).toContain("clearOverlay(id: string, expectedObject?: import('three').Object3D)");
    expect(src).toContain("getOverlayCamera(): import('three').PerspectiveCamera | null");
    expect(src).toContain('m.opacity > 0');
    // Multi-line TS import anchor (not compiled single-line JS), with the
    // §9 HemisphereLight line §11 must match after §9 has run.
    expect(src).toContain('DirectionalLight,\n  Group,\n  HemisphereLight,\n  NeutralToneMapping,');
    // Script text aligned to the committed tarball: obj direct, no mesh cast.
    expect(src).not.toContain('const mesh = obj as');
    expect(src).toContain('Intended for stationary occluded clicks only.');
  });

  it('committed tarball and installed dist contain matching clipping-aware overlay APIs', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bui-verify-'));
    try {
      execFileSync('tar', ['-xzf', viewerTgz, '-C', tmp]);
      const tarRenderer = fs.readFileSync(path.join(tmp, 'package/dist/renderer.js'), 'utf8');
      const tarElement = fs.readFileSync(path.join(tmp, 'package/dist/element.js'), 'utf8');
      const tarElementDts = fs.readFileSync(path.join(tmp, 'package/dist/element.d.ts'), 'utf8');
      const tarRendererDts = fs.readFileSync(path.join(tmp, 'package/dist/renderer.d.ts'), 'utf8');

      for (const sym of [
        'setOverlay(',
        'clearOverlay(',
        'clearOverlays(',
        'setOverlaysVisible(',
        'getOverlayCamera(',
        'setOcclusionClippingPlane(',
        'getOcclusionDistanceAtPoint(',
        'getOcclusionDistance(',
        'includeOverlays',
        'm.opacity > 0',
      ]) {
        expect(tarRenderer, `renderer.js missing ${sym}`).toContain(sym);
      }
      expect(tarRendererDts).toContain('includeOverlays?: boolean;');
      expect(tarRendererDts).toContain('setOcclusionClippingPlane(');
      expect(tarElement).toContain('this.#renderer?.setOcclusionClippingPlane(');
      expect(tarElement).toContain('getOcclusionDistanceAtPoint(');
      expect(tarElementDts).toContain("import('three').Object3D");
      expect(tarElementDts).toContain("import('three').PerspectiveCamera");

      if (!fs.existsSync(path.join(nmViewerDist, 'renderer.js'))) {
        // Fresh checkout without npm ci: tarball contract above still holds.
        console.warn('node_modules/@boardui/viewer absent — skipping installed-dist comparison (run npm ci)');
      } else {
        // Present but stale is a hard failure: installed dist must equal tarball.
        expect(fs.readFileSync(path.join(nmViewerDist, 'renderer.js'), 'utf8')).toBe(tarRenderer);
        expect(fs.readFileSync(path.join(nmViewerDist, 'element.js'), 'utf8')).toBe(tarElement);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('patch is idempotent: second run on the same tree is a no-op with no duplicate methods', () => {
    const calls = parsePatchCalls(readPatchSources());
    expect(calls.length).toBeGreaterThan(50);
    // Every call carries an explicit stable already-marker; replacement-text
    // matching alone breaks when a later section edits inside an earlier
    // replacement (the reused-clone upgrade trap).
    expect(calls.filter((c) => !c.marker).map((c) => c.label)).toEqual([]);

    const fixture = synthesizeFixture(calls);
    // No marker may be present before patching, or that call is unproven.
    const premature = calls
      .filter((c) => c.marker && (fixture.get(FILE_VARS[c.fileVar]) ?? '').includes(c.marker))
      .map((c) => c.label);
    expect(premature).toEqual([]);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bui-idem-'));
    try {
      writeFixture(tmp, fixture);
      runPatch(tmp);
      const afterFirst = readFixture(tmp);
      // Sanity: first run actually applied §11.
      expect(afterFirst.get('renderer.ts')).toContain('setOcclusionClippingPlane(normal: Vector3 | null');
      expect(afterFirst.get('element.ts')).toContain('this.#renderer?.setOcclusionClippingPlane(');

      runPatch(tmp);
      const afterSecond = readFixture(tmp);
      expect([...afterSecond.keys()]).toEqual([...afterFirst.keys()]);
      for (const [file, content] of afterFirst) {
        expect(afterSecond.get(file), `${file} changed on second patch run`).toBe(content);
      }
      const renderer = afterSecond.get('renderer.ts') ?? '';
      for (const method of [
        'setOcclusionClippingPlane(normal',
        'getOcclusionDistanceAtPoint(x: number',
        'getCameraState(): CameraState',
        'setOverlay(id: string',
      ]) {
        expect(renderer.split(method).length - 1, `duplicate ${method}`).toBe(1);
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('patch refuses a stale §11 tree instead of producing an inconsistent API', () => {
    const calls = parsePatchCalls(readPatchSources());
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bui-stale-'));
    try {
      writeFixture(tmp, synthesizeFixture(calls));
      runPatch(tmp);
      // Simulate a clone patched by the older §11: overlays exist, the
      // clipping-aware occlusion API does not.
      const rendererPath = path.join(tmp, 'packages', 'viewer', 'src', 'renderer.ts');
      const downgraded = fs.readFileSync(rendererPath, 'utf8')
        .replace('setOcclusionClippingPlane(normal: Vector3 | null', 'setOcclusionClippingPlaneOld(normal: Vector3 | null');
      fs.writeFileSync(rendererPath, downgraded, 'utf8');
      let caught: (Error & { stderr?: string }) | null = null;
      try {
        runPatch(tmp);
      } catch (err) {
        caught = err as Error & { stderr?: string };
      }
      expect(caught).not.toBeNull();
      expect(caught?.stderr ?? '').toContain('Stale @boardui/viewer §11 patch');
      // And it must not have half-applied: element forwarding unchanged count.
      const element = fs.readFileSync(
        path.join(tmp, 'packages', 'viewer', 'src', 'element.ts'), 'utf8',
      );
      expect(element.split('this.#renderer?.setOcclusionClippingPlane(').length - 1).toBe(2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('patched §11 renderer methods typecheck with tsc (catches out-of-scope names string asserts miss)', () => {
    if (!fs.existsSync(tscBin) || !fs.existsSync(threeTypes)) {
      console.warn('typescript/@types/three absent — skipping §11 typecheck (run npm ci)');
      return;
    }
    const calls = parsePatchCalls(readPatchSources());
    const replacementFor = (label: string): string => {
      const call = calls.find((c) => c.label === label);
      expect(call, `patch call ${label}`).toBeDefined();
      return call!.replacement;
    };
    // Compile the exact replacement text the script injects into
    // renderer.ts, inside a minimal class stub providing the members the
    // real BoardRenderer already has. A name used out of scope (the
    // `as typeof obj` TS2304 that slipped past string asserts) fails here.
    const fixture = `
import { Group, Object3D, PerspectiveCamera, Raycaster, Sphere, Vector3 } from 'three';

class RendererOverlayStub {
  camera = new PerspectiveCamera();
  requestRender(): void {}
  rayAt(_clientX: number, _clientY: number, _ray: import('three').Ray): void {}
${replacementFor('renderer #overlays and clipping fields')}
${replacementFor('renderer overlay API methods')}
}
export { RendererOverlayStub };
`;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bui-tsc-'));
    try {
      fs.writeFileSync(path.join(tmp, 'renderer-overlay-stub.ts'), fixture, 'utf8');
      fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
          paths: { three: [threeTypes] },
        },
        files: ['renderer-overlay-stub.ts'],
      }), 'utf8');
      execFileSync(process.execPath, [tscBin, '-p', path.join(tmp, 'tsconfig.json')], {
        encoding: 'utf8',
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }, 60_000);

  it('clipping occlusion sign: clipped-away hits do not occlude, kept-side hits do (tarball production code)', async () => {
    if (!fs.existsSync(threeModule)) {
      console.warn('node_modules/three absent — skipping clipping-sign test (run npm ci)');
      return;
    }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bui-clip-'));
    try {
      execFileSync('tar', ['-xzf', viewerTgz, '-C', tmp]);
      const rendererJs = fs.readFileSync(path.join(tmp, 'package/dist/renderer.js'), 'utf8');
      // Extract the production occlusion methods verbatim from the tarball
      // and run them against real three.js geometry.
      const extractMethod = (name: string): string => {
        const start = rendererJs.indexOf(`    ${name}(`);
        expect(start, `method ${name} in tarball renderer.js`).toBeGreaterThanOrEqual(0);
        let depth = 0;
        for (let i = rendererJs.indexOf('{', start); i < rendererJs.length; i += 1) {
          if (rendererJs[i] === '{') depth += 1;
          else if (rendererJs[i] === '}') {
            depth -= 1;
            if (depth === 0) return rendererJs.slice(start, i + 1);
          }
        }
        throw new Error(`unterminated method ${name}`);
      };
      const modulePath = path.join(tmp, 'occlusion-under-test.mjs');
      fs.writeFileSync(modulePath, `
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Sphere, Vector3 }
  from ${JSON.stringify(pathToFileURL(threeModule).href)};
export class OcclusionUnderTest {
  #content = [];
  #occlusionRaycaster = new Raycaster();
  #clipNormal = new Vector3(0, 1, 0);
  #clipConstant = 0;
  #clipEnabled = false;
  camera = new PerspectiveCamera(45, 1, 0.001, 10);
  constructor() {
    this.camera.position.set(0, 0.05, 0);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld(true);
    // Opaque component box spanning y in [0.01, 0.03], centred on the axis.
    const box = new Mesh(
      new BoxGeometry(0.02, 0.02, 0.02),
      new MeshBasicMaterial({ color: 0xffffff }),
    );
    box.position.set(0, 0.02, 0);
    box.updateMatrixWorld(true);
    this.#content = [box];
  }
${extractMethod('setOcclusionClippingPlane')}
${extractMethod('getOcclusionDistanceAtPoint')}
${extractMethod('#raycastOpaqueContent')}
}
`, 'utf8');
      // Run the extracted production code in plain node (vite will not
      // load modules from os.tmpdir) and report distances as JSON.
      const runnerPath = path.join(tmp, 'run-occlusion.mjs');
      fs.writeFileSync(runnerPath, `
import { OcclusionUnderTest } from ${JSON.stringify(pathToFileURL(modulePath).href)};
import { Vector3 } from ${JSON.stringify(pathToFileURL(threeModule).href)};
const occ = new OcclusionUnderTest();
const out = {};
out.noClip = occ.getOcclusionDistanceAtPoint(0, 0, 0);
occ.setOcclusionClippingPlane(new Vector3(0, 1, 0), -0.04, true);
out.clippedAway = occ.getOcclusionDistanceAtPoint(0, 0, 0);
occ.setOcclusionClippingPlane(new Vector3(0, 1, 0), 0, true);
out.keptSide = occ.getOcclusionDistanceAtPoint(0, 0, 0);
occ.setOcclusionClippingPlane(new Vector3(0, 1, 0), -0.04, false);
out.disabled = occ.getOcclusionDistanceAtPoint(0, 0, 0);
console.log(JSON.stringify(out));
`, 'utf8');
      const out = JSON.parse(
        execFileSync(process.execPath, [runnerPath], { encoding: 'utf8' }),
      ) as Record<string, number | null>;
      // No clipping: box top (y=0.03, 0.02 from camera) occludes origin.
      expect(out.noClip).toBeCloseTo(0.02, 6);
      // Plane +Y constant -0.04: kept y >= 0.04; hit y=0.03 clipped away
      // (dot + constant < 0) must not occlude.
      expect(out.clippedAway).toBeNull();
      // Constant 0: kept y >= 0; hit kept and occludes.
      expect(out.keptSide).toBeCloseTo(0.02, 6);
      // Disabling clipping restores occlusion regardless of plane.
      expect(out.disabled).toBeCloseTo(0.02, 6);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
