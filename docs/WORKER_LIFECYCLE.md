# PCB 3D Viewer Worker Lifecycle & `file://` Fallback Matrix

All 7 Web Workers in `pcb-3d-studio/src` are created exclusively through
[`createManagedWorker`](../pcb-3d-studio/src/utils/managedWorker.ts).

**`file://` reality:** board loading is refused outright over `file://`
(`useBoardLoader` rejects IPC-2581, sample, and GLB loads, and the viewport
shows `FileProtocolNotice`). There is no main-thread board-load fallback, so
the per-worker fallbacks below only matter after an HTTP(S) load when a worker
spawn/crash fails — they do not make the viewer usable from disk. Serve over
HTTP (`npm run serve`) or use the deployed site.

| Worker | Client / Owner | Request ID Field | Idle Timeout | Crash Behavior | Fallback (worker unavailable after HTTP load) |
|---|---|---|---|---|---|
| `core/boardParse.worker.ts` | `hooks/useBoardLoader.ts` | `id` | None (disposed on unmount) | Rejects pending, terminates & resets; next call respawns | No board-load fallback over `file://` (load refused). After HTTP load, some sub-tasks (prepare/parseIpc/GLB index/diagnostics) fall back to main-thread parsers on non-crash worker errors; worker-crash/OOM errors fail the import. |
| `plugins/drc/drc.worker.ts` | `hooks/useAnalysisWorkers.ts` | `id` | `60 s` (`DRC_WORKER_IDLE_RELEASE_MS`, clears cached `boardKey`) | Resets cached `boardKey`, rejects pending; fresh-worker failure falls back to `runDrcChecksAsync` | Async main-thread fallback yields between rules (a single long rule still blocks); cancellation lands between rules. |
| `plugins/diff/diff.worker.ts` | `hooks/useAnalysisWorkers.ts` | `id` | None (disposed on unmount) | Rejects pending, resets; fresh-worker failure falls back to main-thread `computeBoardDiff` | Dynamically imports diff engine/parsers inside `setTimeout(0)`; the diff itself then runs synchronously and may block on large boards. |
| `plugins/connectivity/connectivity.worker.ts` | `plugins/connectivity/ConnectivityPanel.tsx` | `id` | None (disposed on unmount) | Rejects pending, resets; effect falls back to main-thread graph build | Yields once so progress paints, then builds the graph synchronously on the main thread (not chunked; may block on large boards). Cached/persisted graphs avoid the build. |
| `plugins/models/procedural.worker.ts` | `plugins/models/proceduralPackages.ts` | `id` | `60 s` (`PROCEDURAL_WORKER_IDLE_MS`) | Rejects pending, resets; loader falls back to main thread | Skips worker creation on `file://`; yields once via `yieldToMain()`, then builds synchronously on the main thread. |
| `plugins/models/fastStep.worker.ts` | `plugins/models/fastStepLoader.ts` (primary + burst slots) | `id` | `300 s` primary / `30 s` burst (idle termination resets prewarm state) | Rejects active job, resets slot, and pumps queue | No main-thread OpenCascade fallback (requires `occt-import-js.wasm`); errors surface via progress listener. |
| `plugins/signals/signals.worker.ts` | `plugins/signals/signalsWorkerClient.ts` | `requestId` | None (shared singleton; `dispose()` is terminal) | Marks worker failed (sticky) and fulfills via in-process `SignalsWorkerCore` | Skips worker creation on `file://` and fulfills synchronously through `SignalsWorkerCore`. After `dispose()`, sends resolve `null` and never run locally. |

## Key Invariants

- Every `new Worker(...)` call in `pcb-3d-studio/src` lives strictly inside a factory passed to `createManagedWorker`.
- Board switches cancel stale requests via `cancelBoard(boardId)` (procedural, connectivity) or `cancelAll()` (board parse, DRC). `cancelBoard` terminates and recreates the worker so queued stale work cannot compute ahead of the new board, replaying surviving non-transferable requests under their original ids; late responses for superseded IDs are silently dropped.
- Explicit request IDs must be unique among pending requests; a duplicate pending ID rejects immediately without posting or overwriting the original entry.
- `FileProtocolNotice.tsx` is shown whenever `location.protocol === 'file:'` and states plainly that board loading is unavailable from disk and the site must be served over HTTP.
- Main-thread fallbacks yield via `yieldToMain()` in `pcb-3d-studio/src/utils/asyncTask.ts` (`scheduler.yield()` -> `MessageChannel` -> `setTimeout(0)`) only where noted above; most fallback computations themselves are synchronous and not chunked.
