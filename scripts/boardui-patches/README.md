# @boardui/viewer patch sections

`scripts/patch-boardui-viewer.mjs` applies these sections, in the
explicit `PATCH_SECTIONS` order declared there (never alphabetical),
to a boardui clone's `packages/viewer/src`. Later sections match
text earlier sections produce (e.g. §11's import block needs §1+§9),
so order is load-bearing. `patchUtils.mjs` is the leaf module
(`replaceExact`, `viewerPaths`); sections import from it, never the
reverse. Every `replaceExact` call carries an explicit stable
already-marker so re-running on a patched tree is a no-op — but a
tree patched by an *older* section version must be reset to pristine
first (the §11 stale-patch guard enforces this for overlays).

| Section | File | Target | Purpose |
| --- | --- | --- | --- |
| §1 | `section01-renderer-camera.mjs` | `renderer.ts` | `CameraState` get/set, `renderSync()`, `capturePng()` |
| §2 | `section02-materials.mjs` | `materials.ts` | Wholesale replacement: MeshPhysicalNodeMaterial finish/mask/silkscreen presets, fiberglass weave bump, TSL clipping, pulse boost |
| §3 | `section03-element-api.mjs` | `element.ts` | Layer role pass-through; camera/capture/appearance/explode/clipping APIs |
| §4 | `section04-index-exports.mjs` | `index.ts` | Export the new types |
| §5 | `section05-bodies.mjs` | `bodies.ts` | In-place transform updates, incremental per-row attach/detach |
| §6 | `section06-board-model.mjs` | `board-model.ts` | `componentRow` lookup |
| §7 | `section07-runtime-models.mjs` | `runtime-models.ts` | Targeted row runs, `skipRows`, `onFlush`, `onUnmatched`, prune control |
| §8 | `section08-element-models.mjs` | `element.ts` | `RefreshModelsResult`, `updateComponentModelTransform`, `refreshComponentModels`, deferred filter |
| §9 | `section09-lighting.mjs` | `renderer.ts`, `element.ts`, `index.ts` | Scene lighting & glare control APIs (`LIGHTING_PRESETS`, HemisphereLight fill) |
| §10 | `section10-dpr.mjs` | `renderer.ts` | DPR cap 1.5 idle, dynamic 1.0 while orbiting/flying/auto-rotating |
| §11 | `section11-overlays.mjs` | `renderer.ts`, `element.ts` | Caller-owned `#overlays` group, `capturePng({ includeOverlays })`, clipping-aware occlusion query, element pass-throughs; stale-§11 guard |

## Upgrade / repack commands

```bash
# Full repack: clone/reset boardui to pristine, patch, build, and
# rewrite pcb-3d-studio/vendor/boardui-*.tgz (see vendor/PATCHES.md)
node scripts/pack-boardui.mjs            # add --viewer-only / --keep-build-dir as needed

# Patch an existing clone by hand (reset it to pristine first!)
git -C /tmp/boardui-build reset --hard HEAD
git -C /tmp/boardui-build clean -fd -- packages/viewer/src
node scripts/patch-boardui-viewer.mjs /tmp/boardui-build

# After a same-version tarball update, refresh installed deps
npm --prefix pcb-3d-studio ci

# Verify: idempotency, stale-§11 refusal, tarball contract, tsc stub
npm --prefix pcb-3d-studio exec -- vitest run src/__tests__/boarduiPatch.test.ts
```

Adding a section: create `sectionNN-<name>.mjs` exporting
`applySectionNN(ctx)`, import it in the entrypoint, and insert it in
`PATCH_SECTIONS` at the position its text dependencies require —
`boarduiPatch.test.ts` fails if a section file is missing from
`PATCH_SECTIONS`, and its fixture synthesis parses the sections in
declared order.
