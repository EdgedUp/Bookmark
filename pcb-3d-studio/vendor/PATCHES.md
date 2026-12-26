# Vendored package patches

All `@boardui/viewer` patches applied to `boardui-viewer-1.2.0.tgz` are maintained in
`scripts/patch-boardui-viewer.mjs` and reapplied by `scripts/pack-boardui.mjs` when
rebuilding the vendored tarballs:

- `renderer.ts`: `getCameraState()`, `setCameraState()`, `renderSync()`, `capturePng()`
- `materials.ts`: PBR solder mask / pad finish / silkscreen overrides, fiberglass weave bump, TSL clipping plane, and pulse boost
- `bodies.ts`: `InstancedBatch` in-place matrix/bounds updates, guarded `boundingBox` recompute, `ComponentBodies` `#modelParts`, deferred placeholder filtering (`syncPlaceholders()`), `updateComponentTransforms()`, `detachRows()`, `attachRows()`
- `board-model.ts`: `componentRow(id)` lookup
- `runtime-models.ts`: targeted `rows`, `prune`, `onFlush`, `onUnmatched`, and `skipRows()` support
- `element.ts`: appearance, explode, clipping plane, pulse highlight, 3D silkscreen RefDes labels, bounds APIs, `updateComponentModelTransform()`, and `refreshComponentModels()`
- `index.ts`: re-exports for the added types (`RefreshModelsResult`, etc.)

Note: `CameraState` currently serializes `{ position, target }` only (fixed `+Y` up);
`src/core/cameraNavigation.ts` clamps polar angle to `[0.02, π - 0.02]` so top-to-bottom
rotation stays continuous without flipping at the poles.
