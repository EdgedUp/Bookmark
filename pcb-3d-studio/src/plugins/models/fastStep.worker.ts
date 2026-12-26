import occtimportjs from '@boardui/models/occt/occt-import-js.mjs';
import occtWasmUrl from '@boardui/models/occt/occt-import-js.wasm?url';
import { readStepOptimized, type OcctLike, type StepMeshData, type StepTessellationParams } from './stepMesh';

export type FastStepWorkerRequest =
  | { type: 'prewarm'; id: number }
  | { type: 'parse'; id: number; data: ArrayBuffer; params: StepTessellationParams };

export type FastStepWorkerResponse =
  | { type: 'stage'; id: number; stage: 'init-wasm' | 'tessellating' }
  | { type: 'prewarm-done'; id: number }
  | { type: 'result'; id: number; meshes: StepMeshData[] }
  | { type: 'error'; id: number; error: string };

interface WorkerScope {
  postMessage: (message: FastStepWorkerResponse, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<FastStepWorkerRequest>) => void) | null;
}

const scope = globalThis as unknown as WorkerScope;
let occtPromise: Promise<OcctLike> | null = null;

function ensureOcct(): Promise<OcctLike> {
  if (!occtPromise) {
    const resolvedWasmUrl = new URL(occtWasmUrl, import.meta.url).href;
    occtPromise = occtimportjs({ locateFile: () => resolvedWasmUrl }).then(
      (mod) => mod as unknown as OcctLike,
    ).catch((err) => {
      occtPromise = null;
      throw err;
    });
  }
  return occtPromise;
}

scope.onmessage = async ({ data: request }) => {
  try {
    if (request.type === 'prewarm') {
      scope.postMessage({ type: 'stage', id: request.id, stage: 'init-wasm' });
      await ensureOcct();
      scope.postMessage({ type: 'prewarm-done', id: request.id });
      return;
    }

    if (!occtPromise) {
      scope.postMessage({ type: 'stage', id: request.id, stage: 'init-wasm' });
    }
    const occt = await ensureOcct();
    scope.postMessage({ type: 'stage', id: request.id, stage: 'tessellating' });
    const meshes = readStepOptimized(occt, new Uint8Array(request.data), request.params);

    const transferSet = new Set<ArrayBuffer>();
    for (const mesh of meshes) {
      if (mesh.positions.byteLength > 0) transferSet.add(mesh.positions.buffer as ArrayBuffer);
      if (mesh.normals.byteLength > 0) transferSet.add(mesh.normals.buffer as ArrayBuffer);
      if (mesh.index.byteLength > 0) transferSet.add(mesh.index.buffer as ArrayBuffer);
    }
    scope.postMessage({ type: 'result', id: request.id, meshes }, [...transferSet]);
  } catch (error) {
    scope.postMessage({
      type: 'error',
      id: request.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
