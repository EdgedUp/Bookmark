import { describe, expect, it } from 'vitest';
import {
  CAPTURE_VIEWS,
  boundsCenter,
  boundsDiagonal,
  captureBoardViews,
  collectSvgElements,
  computeContentCropRect,
  looksBlankJpeg,
  normalizeBounds,
  normalizeSvgForRaster,
  poseForView,
  svgDataUrl,
  withCapturedOverlayVisibility,
  type CaptureBounds,
  type CaptureViewer,
} from '../plugins/presentation/capture';
import type { Deck } from '../plugins/presentation/types';

// 100mm x 80mm board, 1.6mm thick, centred on the origin (metres, Y up).
const bounds: CaptureBounds = { min: [-0.05, 0, -0.04], max: [0.05, 0.0016, 0.04] };

describe('presentation capture poses', () => {
  it('exposes the five standard views in order', () => {
    expect(CAPTURE_VIEWS.map((v) => v.id)).toEqual([
      'hero',
      'iso-top',
      'iso-bottom',
      'profile',
      'exploded',
    ]);
    expect(CAPTURE_VIEWS.find((v) => v.id === 'exploded')?.explode).toBeGreaterThan(0);
    for (const v of CAPTURE_VIEWS.filter((x) => x.id !== 'exploded')) {
      expect(v.explode).toBe(0);
    }
  });

  it('targets the board centre for every view', () => {
    const center = boundsCenter(bounds);
    expect(center[0]).toBeCloseTo(0, 9);
    expect(center[1]).toBeCloseTo(0.0008, 9);
    expect(center[2]).toBeCloseTo(0, 9);
    for (const view of CAPTURE_VIEWS) {
      expect(poseForView(bounds, view.id).target).toEqual(center);
    }
  });

  it('scales camera distance with the board diagonal', () => {
    const diag = boundsDiagonal(bounds);
    expect(diag).toBeCloseTo(Math.hypot(0.1, 0.0016, 0.08), 9);
    for (const view of CAPTURE_VIEWS) {
      const pose = poseForView(bounds, view.id);
      const dist = Math.hypot(
        pose.position[0] - pose.target[0],
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      );
      expect(dist).toBeCloseTo(diag * view.distanceFactor, 9);
    }
    // A board twice as large gets a camera twice as far away.
    const big: CaptureBounds = { min: [-0.1, 0, -0.08], max: [0.1, 0.0032, 0.08] };
    const small = poseForView(bounds, 'hero');
    const large = poseForView(big, 'hero');
    const d = (p: typeof small) => Math.hypot(p.position[0], p.position[1] - p.target[1], p.position[2]);
    expect(d(large) / d(small)).toBeCloseTo(2, 6);
  });

  it('puts hero/iso-top above, iso-bottom below, profile near the board plane', () => {
    expect(poseForView(bounds, 'hero').position[1]).toBeGreaterThan(0.05);
    expect(poseForView(bounds, 'iso-top').position[1]).toBeGreaterThan(
      poseForView(bounds, 'hero').position[1],
    );
    expect(poseForView(bounds, 'iso-bottom').position[1]).toBeLessThan(-0.05);
    const profile = poseForView(bounds, 'profile');
    // Edge-on: mostly +Z offset, only slightly above the board plane.
    expect(Math.abs(profile.position[0])).toBeLessThan(1e-9);
    expect(profile.position[2]).toBeGreaterThan(0.1);
    expect(profile.position[1]).toBeGreaterThan(0);
    expect(profile.position[1]).toBeLessThan(0.03);
    // Exploded sits farther out than hero to frame the separated layers.
    const dist = (id: 'hero' | 'exploded') => {
      const p = poseForView(bounds, id);
      return Math.hypot(p.position[0], p.position[1] - p.target[1], p.position[2]);
    };
    expect(dist('exploded')).toBeGreaterThan(dist('hero'));
  });

  it('falls back to a sane default for missing/degenerate bounds', () => {
    for (const bad of [null, undefined, { min: [0, 0, 0], max: [0, 0, 0] } as CaptureBounds]) {
      const pose = poseForView(bad, 'hero');
      expect(pose.position.every(Number.isFinite)).toBe(true);
      expect(pose.target.every(Number.isFinite)).toBe(true);
      expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
    }
    // Inverted min/max are normalized rather than producing NaN poses.
    const inverted = normalizeBounds({ min: [0.05, 0.002, 0.04], max: [-0.05, 0, -0.04] });
    expect(inverted.min[0]).toBe(-0.05);
    expect(inverted.max[1]).toBe(0.002);
  });
});

describe('presentation capture pure helpers', () => {
  it('encodes SVG data URLs without raw markup', () => {
    const url = svgDataUrl('<svg><text>a & b #1</text></svg>');
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(url).not.toContain('<svg>');
    expect(decodeURIComponent(url.split(',')[1])).toBe('<svg><text>a & b #1</text></svg>');
  });

  it('normalizes SVG roots for rasterization', () => {
    const bare = normalizeSvgForRaster('<svg viewBox="0 0 100 50"><rect/></svg>', 1600, 900);
    expect(bare).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(bare).toContain('width="1600"');
    expect(bare).toContain('height="900"');
    expect(bare).toContain('viewBox="0 0 100 50"');
    // Existing attributes are preserved, not duplicated.
    const full = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"></svg>';
    expect(normalizeSvgForRaster(full, 1600, 900)).toBe(full);
    // Non-SVG input passes through untouched.
    expect(normalizeSvgForRaster('not svg', 100, 100)).toBe('not svg');
  });

  it('flags cleared-frame JPEGs as blank but not real frames', () => {
    const blank = `data:image/jpeg;base64,${'A'.repeat(900)}`;
    expect(looksBlankJpeg(blank, 1600, 900)).toBe(true);
    const real = `data:image/jpeg;base64,${'A'.repeat(120_000)}`;
    expect(looksBlankJpeg(real, 1600, 900)).toBe(false);
    expect(looksBlankJpeg(null, 1600, 900)).toBe(true);
    expect(looksBlankJpeg('', 1600, 900)).toBe(true);
    expect(looksBlankJpeg('data:text/plain,hello', 100, 100)).toBe(true);
  });

  it('collects SVG elements with exporter image keys, including nested columns', () => {
    const deck: Pick<Deck, 'slides'> = {
      slides: [
        {
          id: 'stackup',
          section: 'stackup',
          kicker: 'Stackup',
          title: 'Layer stackup',
          elements: [
            { kind: 'metrics', metrics: [{ label: 'Layers', value: '4' }] },
            { kind: 'svg', svg: '<svg id="a"/>', caption: 'Stack' },
            {
              kind: 'columns',
              left: [{ kind: 'svg', svg: '<svg id="b"/>' }],
              right: [{ kind: 'bullets', items: ['x'] }, { kind: 'svg', svg: '<svg id="c"/>' }],
            },
          ],
          notes: '',
        },
        {
          id: 'title',
          section: 'title',
          kicker: '',
          title: 'Title',
          elements: [{ kind: 'image', imageKey: 'hero' }],
          notes: '',
        },
      ],
    };
    const refs = collectSvgElements(deck);
    expect(refs.map((r) => r.key)).toEqual([
      'svg:stackup:1',
      'svg:stackup:2.L.0',
      'svg:stackup:2.R.1',
    ]);
    expect(refs[0].caption).toBe('Stack');
    expect(collectSvgElements({ slides: [] })).toEqual([]);
  });
});

describe('captureBoardViews degradation', () => {
  it('returns {} without a viewer or DOM, without throwing', async () => {
    await expect(captureBoardViews(null, bounds)).resolves.toEqual({});
    await expect(captureBoardViews(undefined, null)).resolves.toEqual({});
  });

  it('restores camera/explode/layers even when no canvas is available', async () => {
    // Node test env has no document, so capture short-circuits to {} before
    // touching the viewer — the viewer must be left exactly as found.
    const calls: string[] = [];
    const viewer: CaptureViewer = {
      loaded: true,
      explode: 0.25,
      layers: [{ id: 'layer/top', visible: true }],
      getCameraState: () => ({ position: [0, 0.2, 0.1], target: [0, 0, 0] }),
      setCameraState: () => calls.push('camera'),
      setExplode: () => calls.push('explode'),
      setLayerVisible: () => calls.push('layer'),
      getBoardBounds: () => bounds,
    };
    await expect(captureBoardViews(viewer, bounds)).resolves.toEqual({});
    expect(calls).toEqual([]);
  });

  it('crops off-center board content tightly with balanced margins and ignores uniform frames', () => {
    const w = 200;
    const h = 120;
    const blank = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < blank.length; i += 4) {
      blank[i] = 11;
      blank[i + 1] = 18;
      blank[i + 2] = 32;
      blank[i + 3] = 255;
    }
    expect(computeContentCropRect(blank, w, h)).toBeNull();

    // Paint an off-center rectangle at x:[20..80], y:[15..55]
    const withBoard = new Uint8ClampedArray(blank);
    for (let y = 15; y < 55; y++) {
      for (let x = 20; x < 80; x++) {
        const idx = (y * w + x) * 4;
        withBoard[idx] = 220;
        withBoard[idx + 1] = 180;
        withBoard[idx + 2] = 90;
      }
    }
    const rect = computeContentCropRect(withBoard, w, h);
    expect(rect).not.toBeNull();
    expect(rect!.sx).toBeLessThanOrEqual(20);
    expect(rect!.sy).toBeLessThanOrEqual(15);
    expect(rect!.sx + rect!.sw).toBeGreaterThanOrEqual(80);
    expect(rect!.sy + rect!.sh).toBeGreaterThanOrEqual(55);
    expect(rect!.sw).toBeLessThan(w * 0.6);
    expect(rect!.sh).toBeLessThan(h * 0.6);
  });
});

describe('withCapturedOverlayVisibility', () => {
  it('restores prior overlay visibility, not unconditionally visible', async () => {
    for (const prior of [false, true]) {
      let visible = prior;
      const seen: boolean[] = [];
      const viewer = {
        getOverlaysVisible: () => visible,
        setOverlaysVisible: (v: boolean) => { visible = v; seen.push(v); },
      };
      const out = await withCapturedOverlayVisibility(viewer, !prior, async () => {
        expect(visible).toBe(!prior);
        return 'shot';
      });
      expect(out).toBe('shot');
      expect(visible).toBe(prior);
      expect(seen).toEqual([!prior, prior]);
    }
  });

  it('defaults prior to visible when the viewer cannot report it, even on throw', async () => {
    const seen: boolean[] = [];
    const viewer = { setOverlaysVisible: (v: boolean) => seen.push(v) };
    await expect(withCapturedOverlayVisibility(viewer, false, async () => {
      throw new Error('capture failed');
    })).rejects.toThrow('capture failed');
    expect(seen).toEqual([false, true]);
  });
});
