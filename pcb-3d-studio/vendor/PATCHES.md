# Vendored package patches

All `@boardui/viewer` patches applied to `boardui-viewer-1.2.0.tgz` are maintained in
`scripts/patch-boardui-viewer.mjs` and reapplied by `scripts/pack-boardui.mjs` when
rebuilding the vendored tarballs:

- `renderer.ts`: `getCameraState()`, `setCameraState()`, `renderSync()`, `capturePng()`, `HemisphereLight` ambient fill, softened `RoomEnvironment` PMREM blur (`0.14`), `studio-soft` default preset, `getLighting()`, `setLighting()`
- Pending repack (in `scripts/patch-boardui-viewer.mjs` §10, not yet in the tarball): `renderer.ts` DPR cap 1.5 idle / dynamic 1.0 while orbiting, flying, or auto-rotating (restored 180 ms after orbit end). Until the tarball is repacked, the app ships a static 1.5 cap via `src/utils/pixelRatioCap.ts`.
- `materials.ts`: PBR solder mask / pad finish / silkscreen overrides, fiberglass weave bump, TSL clipping plane, and pulse boost
- `bodies.ts`: `InstancedBatch` in-place matrix/bounds updates, guarded `boundingBox` recompute, `ComponentBodies` `#modelParts`, deferred placeholder filtering (`syncPlaceholders()`), `updateComponentTransforms()`, `detachRows()`, `attachRows()`
- `board-model.ts`: `componentRow(id)` lookup
- `runtime-models.ts`: targeted `rows`, `prune`, `onFlush`, `onUnmatched`, and `skipRows()` support
- `element.ts`: appearance, lighting (`lighting` / `setLighting()`), explode, clipping plane, pulse highlight, 3D silkscreen RefDes labels, bounds APIs, `updateComponentModelTransform()`, and `refreshComponentModels()`
- `index.ts`: re-exports for the added types (`RefreshModelsResult`, `BoardLightingOptions`, `LightingPreset`, etc.)

Note: `CameraState` currently serializes `{ position, target }` only (fixed `+Y` up);
`src/core/cameraNavigation.ts` clamps polar angle to `[0.02, π - 0.02]` so top-to-bottom
rotation stays continuous without flipping at the poles.
