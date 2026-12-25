# Vendored package patches

## boardui-viewer-1.2.0.tgz — camera up-vector (2026-12-25)
`CameraState` gains optional `up?: [number, number, number]`.
`renderer.js`: `getCameraState()` returns `camera.up`; `setCameraState()`
applies `state.up` to `camera.up` before `controls.update()`.
Reapply after any upstream viewer update, or trackball rotation will flip
at the poles. Repack: extract tgz, patch `package/dist/renderer.js` +
`renderer.d.ts`, `tar czf` with top-level `package/` dir, reinstall.
