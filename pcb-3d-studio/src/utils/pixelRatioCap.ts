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
 */

export const MAX_PIXEL_RATIO = 1.5;

let realDevicePixelRatio: number | null = null;
const installedOn = new WeakSet<object>();

/** The display's true DPR, captured before the cap shadows it. */
export function getRealDevicePixelRatio(): number {
  if (realDevicePixelRatio !== null) return realDevicePixelRatio;
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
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
  const real = target.devicePixelRatio || 1;
  try {
    Object.defineProperty(target, 'devicePixelRatio', {
      configurable: true,
      get: () => Math.min(real, cap),
    });
  } catch {
    return false;
  }
  realDevicePixelRatio = real;
  installedOn.add(target);
  return true;
}
