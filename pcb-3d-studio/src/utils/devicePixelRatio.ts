/**
 * True display device pixel ratio.
 *
 * The vendored @boardui/viewer now scales its own renderer pixel ratio
 * dynamically (patch section 10: 1.5x idle, 1.0x while orbiting), so
 * the app no longer shadows `window.devicePixelRatio`. Overlay
 * canvases and performance signals read the true DPR through this
 * helper and apply their own caps at the call site.
 */

/** The display's true DPR, read live; 1 outside a browser window. */
export function getDevicePixelRatio(): number {
  return typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
}
