import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../..');
const patchScript = path.join(repoRoot, 'scripts/patch-boardui-viewer.mjs');
const viewerTgz = path.join(repoRoot, 'pcb-3d-studio/vendor/boardui-viewer-1.2.0.tgz');

describe('@boardui/viewer §11 overlay patch contract', () => {
  it('patch-boardui-viewer.mjs has valid syntax and avoids bare Three types in element.ts', () => {
    execFileSync(process.execPath, ['--check', patchScript]);
    const src = fs.readFileSync(patchScript, 'utf8');
    expect(src).toContain('includeOverlays?: boolean;');
    expect(src).toContain('setOcclusionClippingPlane(');
    expect(src).toContain('getOcclusionDistanceAtPoint(');
    expect(src).toContain('clearOverlay(id: string, expectedObject?: import(\'three\').Object3D)');
    expect(src).toContain('getOverlayCamera(): import(\'three\').PerspectiveCamera | null');
    expect(src).toContain('m.opacity > 0');
    // Multi-line TS import anchor (not compiled single-line JS).
    expect(src).toContain('DirectionalLight,\n  Group,\n  NeutralToneMapping,');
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

      const nmDist = path.join(repoRoot, 'pcb-3d-studio/node_modules/@boardui/viewer/dist');
      expect(fs.readFileSync(path.join(nmDist, 'renderer.js'), 'utf8')).toBe(tarRenderer);
      expect(fs.readFileSync(path.join(nmDist, 'element.js'), 'utf8')).toBe(tarElement);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
