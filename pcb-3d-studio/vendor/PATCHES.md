# Vendored package patches

All `@boardui/viewer` patches applied to `boardui-viewer-1.2.0.tgz` are maintained in
`scripts/patch-boardui-viewer.mjs` and reapplied by `scripts/pack-boardui.mjs` when
rebuilding the vendored tarballs:

- `renderer.ts`: `getCameraState()`, `setCameraState()`, `renderSync()`, `capturePng({ includeOverlays?: false })`, `HemisphereLight` ambient fill, softened `RoomEnvironment` PMREM blur (`0.14`), `studio-soft` default preset, `getLighting()`, `setLighting()`, DPR cap `1.5` idle / dynamic `1.0` while orbiting, flying, or auto-rotating (restored 180 ms after orbit end, timer cleared in `dispose()`), caller-owned `#overlays` group (`setOverlay`, `clearOverlay(id, expectedObject?)`, `clearOverlays`, `setOverlaysVisible`, `getOverlayCamera`, `getOcclusionDistanceAtPoint`, `getOcclusionDistance`; never cleared by `setContent()`, never disposed by `dispose()`, unclipped by section clipping plane; per-face material-array opacity check and bounding-sphere pre-check)
- `materials.ts`: PBR solder mask / pad finish / silkscreen overrides, fiberglass weave bump, TSL clipping plane, and pulse boost
- `bodies.ts`: `InstancedBatch` in-place matrix/bounds updates, guarded `boundingBox` recompute, `ComponentBodies` `#modelParts`, deferred placeholder filtering (`syncPlaceholders()`), `updateComponentTransforms()`, `detachRows()`, `attachRows()`
- `board-model.ts`: `componentRow(id)` lookup
- `runtime-models.ts`: targeted `rows`, `prune`, `onFlush`, `onUnmatched`, and `skipRows()` support
- `element.ts`: appearance, lighting (`lighting` / `setLighting()`), explode, clipping plane, pulse highlight, 3D silkscreen RefDes labels, bounds APIs, `updateComponentModelTransform()`, `refreshComponentModels()`, and overlay pass-throughs (`setOverlay`, `clearOverlay`, `clearOverlays`, `setOverlaysVisible`, `requestRender`, `getOverlayCamera`, `getOcclusionDistanceAtPoint`, `getOcclusionDistance`)
- `index.ts`: re-exports for the added types (`RefreshModelsResult`, `BoardLightingOptions`, `LightingPreset`, etc.)

Note: `CameraState` currently serializes `{ position, target }` only (fixed `+Y` up);
`src/core/cameraNavigation.ts` clamps polar angle to `[0.02, π - 0.02]` so top-to-bottom
rotation stays continuous without flipping at the poles.
Overlays mounted via `setOverlay()` are intentionally unclipped by the section clipping plane so routed paths stay readable during cross-section inspection.
After pulling updates to `boardui-viewer-1.2.0.tgz` (same version number), run `npm --prefix pcb-3d-studio ci` so `node_modules` picks up the repacked tarball.

