# Vendored package patches

All `@boardui/viewer` patches applied to `boardui-viewer-1.2.0.tgz` are maintained as
§1–§11 section modules in `scripts/boardui-patches/` (see its README.md), applied in
explicit `PATCH_SECTIONS` order by `scripts/patch-boardui-viewer.mjs`, and reapplied
by `scripts/pack-boardui.mjs` when
rebuilding the vendored tarballs:

- `renderer.ts`: `getCameraState()`, `setCameraState()`, `renderSync()`, `capturePng({ includeOverlays?: false })`, `HemisphereLight` ambient fill, softened `RoomEnvironment` PMREM blur (`0.14`), `studio-soft` default preset, `getLighting()`, `setLighting()`, DPR cap `1.5` idle / dynamic `1.0` while orbiting, flying, or auto-rotating (restored 180 ms after orbit end, timer cleared in `dispose()`), caller-owned `#overlays` group (`setOverlay`, `clearOverlay(id, expectedObject?)`, `clearOverlays`, `setOverlaysVisible`, `getOverlayCamera`, `setOcclusionClippingPlane`, `getOcclusionDistanceAtPoint`, `getOcclusionDistance`; never cleared by `setContent()`, never disposed by `dispose()`, unclipped by section clipping plane; occlusion raycast skips clipped-away hits, `opacity <= 0`, and checks per-face material-array opacity, bounding-sphere pre-check including `InstancedMesh`, and descends mesh children)
- `materials.ts`: PBR solder mask / pad finish / silkscreen overrides, fiberglass weave bump, TSL clipping plane, and pulse boost
- `bodies.ts`: `InstancedBatch` in-place matrix/bounds updates, guarded `boundingBox` recompute, `ComponentBodies` `#modelParts`, deferred placeholder filtering (`syncPlaceholders()`), `updateComponentTransforms()`, `detachRows()`, `attachRows()`
- `board-model.ts`: `componentRow(id)` lookup
- `runtime-models.ts`: targeted `rows`, `prune`, `onFlush`, `onUnmatched`, and `skipRows()` support
- `element.ts`: appearance, lighting (`lighting` / `setLighting()`), explode, clipping plane, pulse highlight, 3D silkscreen RefDes labels, bounds APIs, `updateComponentModelTransform()`, `refreshComponentModels()`, and overlay pass-throughs (`setOverlay`, `clearOverlay`, `clearOverlays`, `setOverlaysVisible`, `requestRender`, `getOverlayCamera`, `getOcclusionDistanceAtPoint`, `getOcclusionDistance`; `#applyClipping` forwards plane to `setOcclusionClippingPlane`)
- `index.ts`: re-exports for the added types (`RefreshModelsResult`, `BoardLightingOptions`, `LightingPreset`, etc.)

Note: vendored `CameraState` serializes `{ position, target }` only. The app's
quaternion trackball (`src/core/cameraNavigation.ts`) carries screen-up separately
through the live camera exposed by `getOverlayCamera()`, so rotation crosses both
poles continuously with no clamp/flip; a future vendor repack could fold `up` into
`CameraState` itself.
Overlays mounted via `setOverlay()` are intentionally unclipped by the section clipping plane so routed paths stay readable during cross-section inspection; occlusion raycasts respect the active clipping plane so clipped-away bodies do not block picks. While `explode > 0`, overlays stay in unexploded board coordinates and picking is paused with a visible notice.
After pulling updates to `boardui-viewer-1.2.0.tgz` (same version number), run `npm --prefix pcb-3d-studio ci` so `node_modules` picks up the repacked tarball.

