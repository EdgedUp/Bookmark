# PCB 3D Viewer Worker Lifecycle & `file://` Fallback Matrix

All 7 Web Workers in `pcb-3d-studio/src` are created exclusively through
[`createManagedWorker`](../pcb-3d-studio/src/utils/managedWorker.ts).

| Worker | Client / Owner | Request ID Field | Idle Timeout | Crash Behavior | `file://` Fallback |
|---|---|---|---|---|---|
| `core/boardParse.worker.ts` | `hooks/useBoardLoader.ts` | `id` | None (disposed on unmount) | Rejects pending, terminates & resets; next call respawns | `useBoardLoader` displays `FileProtocolNotice` (`npm run serve`) because sibling `.wasm` fetches are blocked on `file://`. Main-thread fallback helpers dynamically import IPC parsers when worker spawn fails. |
| `plugins/drc/drc.worker.ts` | `hooks/useAnalysisWorkers.ts` | `id` | `60 s` (`DRC_WORKER_IDLE_RELEASE_MS`, clears cached `boardKey`) | Resets cached `boardKey`, rejects pending; initial spawn failure falls back to `runDrcChecksAsync` | Async main-thread fallback (`runDrcChecksAsync`) yields between rules so progress paints and cancellation lands promptly. |
| `plugins/diff/diff.worker.ts` | `hooks/useAnalysisWorkers.ts` | `id` | None (disposed on unmount) | Rejects pending, resets; initial spawn failure falls back to main-thread `computeBoardDiff` | Dynamically imports `boardDiffEngine` and IPC parsers inside `setTimeout(0)` on initial worker spawn failure. |
| `plugins/connectivity/connectivity.worker.ts` | `plugins/connectivity/ConnectivityPanel.tsx` | `id` | None (disposed on unmount) | Rejects pending, resets; effect falls back to cached/empty graph | Non-blocking fallback returns cached connectivity memo (or empty graph) so the UI never freezes. |
| `plugins/models/procedural.worker.ts` | `plugins/models/proceduralPackages.ts` | `id` | `60 s` (`PROCEDURAL_WORKER_IDLE_MS`) | Rejects pending, resets; loader falls back to main thread | Skips worker creation on `file://` (`isFileProtocol()`); yields via `yieldToMain()` (`utils/asyncTask.ts`) before building on the main thread. |
| `plugins/models/fastStep.worker.ts` | `plugins/models/fastStepLoader.ts` (primary + burst slots) | `id` | `300 s` primary / `30 s` burst | Rejects active job, resets slot, and pumps queue | No main-thread OpenCascade fallback (requires `occt-import-js.wasm`, blocked over `file://`; errors surface cleanly via progress listener). |
| `plugins/signals/signals.worker.ts` | `plugins/signals/signalsWorkerClient.ts` | `requestId` | None (shared singleton; `dispose()` exposed) | Marks worker failed (sticky) and fulfills via in-process `SignalsWorkerCore` | Skips worker creation on `file://` (`isFileProtocol()`) and fulfills directly through `SignalsWorkerCore`. |

## Key Invariants

- Every `new Worker(...)` call in `pcb-3d-studio/src` lives strictly inside a factory passed to `createManagedWorker`.
- Board switches cancel stale requests via `cancelBoard(boardId)` (or `cancelAll()` for non-yielding workers like DRC), and late responses for superseded IDs are silently dropped.
- `FileProtocolNotice.tsx` displays a visible alert banner (`Running on main thread (file://): large boards may be slow. Use npm run serve`) whenever `location.protocol === 'file:'`.
- Main-thread fallback chunking uses `yieldToMain()` and `createChunkYielder(8)` in `pcb-3d-studio/src/utils/asyncTask.ts` (`scheduler.yield()` -> `MessageChannel` -> `setTimeout(0)`).
