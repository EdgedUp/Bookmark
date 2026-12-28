/**
 * App-side renderer pixel-ratio cap.
 *
 * `@boardui/viewer` exposes no pixel-ratio API/option, and its canvas is in
 * shadow DOM with the Three renderer held in a private field, so the only
 * app-side lever is the value the vendored renderer reads at creation:
 * `globalThis.devicePixelRatio`. Shadowing it with a capped getter before
 * the viewer element connects caps the drawing buffer at 1.5x on DPR 2-3
 * displays (4-9x fewer fragments). The dynamic 1.0-while-orbiting half of
 * the vendored patch (scripts/patch-boardui-viewer.mjs section 10) cannot
 * be done app-side: the renderer stores the ratio at creation and never
 * re-reads it. That patch stays documented for the next tarball repack;
 * until then this static cap is the shipped behavior.
 *
 * DPR audit (capture/export paths): code whose output resolution must
 * not silently shrink reads {@link getRealDevicePixelRatio} explicitly
 * (rework overlay canvas, composited into traveler screenshots;
 * performance signals). The remaining capture paths never read DPR at
 * all and are intentionally cap-independent: presentation capture uses
 * the viewer canvas's actual pixel size / an explicit maxWidth, SVG
 * rasterization and connectivity PNG use explicit pixel sizes, the
 * power-tree PNG uses an explicit 2x scale, and the diff panel draws
 * at native raster dimensions. The vendored board viewer itself is
 * the intended capped path.
 */

export const MAX_PIXEL_RATIO = 1.5;

let readRealDevicePixelRatio: (() => number) | null = null;
const installedOn = new WeakSet<object>();

/** The display's true DPR, read live through the original getter. */
export function getRealDevicePixelRatio(): number {
  if (readRealDevicePixelRatio) return readRealDevicePixelRatio();
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}

function originalDevicePixelRatioReader(
  target: { devicePixelRatio: number },
): () => number {
  const captured = target.devicePixelRatio || 1;
  let obj: object | null = target;
  while (obj) {
    const desc = Object.getOwnPropertyDescriptor(obj, 'devicePixelRatio');
    if (desc?.get) {
      const origGet = desc.get;
      return () => Number(origGet.call(target)) || 1;
    }
    if (desc) break;
    obj = Object.getPrototypeOf(obj);
  }
  return () => captured;
}

/**
 * Shadows `devicePixelRatio` on `target` (window) with a capped getter.
 * Idempotent; returns false where the property cannot be redefined.
 */
export function installPixelRatioCap(
  target: { devicePixelRatio: number } = window,
  cap: number = MAX_PIXEL_RATIO,
): boolean {
  if (installedOn.has(target)) return true;
  const readReal = originalDevicePixelRatioReader(target);
  // A non-configurable own property cannot be shadowed; a prototype
  // accessor can (own property shadows it). Fail cleanly either way.
  const own = Object.getOwnPropertyDescriptor(target, 'devicePixelRatio');
  if (own && !own.configurable) return false;
  try {
    Object.defineProperty(target, 'devicePixelRatio', {
      configurable: true,
      get: () => Math.min(readReal(), cap),
    });
  } catch {
    return false;
  }
  readRealDevicePixelRatio = readReal;
  installedOn.add(target);
  return true;
}
