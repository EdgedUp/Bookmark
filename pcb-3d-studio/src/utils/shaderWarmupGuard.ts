/**
 * Guards against synchronous main-thread shader-link stalls triggered by
 * speculative background `compileAsync()` calls on WebGL2 backends that lack
 * `KHR_parallel_shader_compile` (for example SwiftShader, headless CI, or
 * software/older WebGL2 drivers).
 *
 * `@boardui/viewer`'s `#preparePass()` runs inside `requestIdleCallback`
 * right after first render and calls `renderer.compile(mesh)` for every
 * mesh's unused X-Ray variant. On WebGPU and parallel-compile WebGL2 drivers
 * that compiles off-thread; without `KHR_parallel_shader_compile`, Three.js
 * `WebGLBackend.createRenderPipeline()` falls back to synchronous
 * `_completeCompile()`, freezing the main thread for 14–33 s per shader
 * during interactive orbiting on large boards like `testcase10-RevC-Full.xml`.
 *
 * When skipped, X-Ray shaders simply compile on demand if the user actually
 * toggles X-Ray.
 */
import { WebGPURenderer } from 'three/webgpu';

export interface BackendCompileCapabilities {
  isWebGPUBackend?: boolean;
  parallel?: unknown;
}

const patchedProtos = new WeakSet<object>();

export function shouldSkipSpeculativeCompile(
  backend: BackendCompileCapabilities | null | undefined,
): boolean {
  if (!backend) return false;
  if (backend.isWebGPUBackend) return false;
  return !backend.parallel;
}

export function installWebGlShaderWarmupGuard(
  proto: { compileAsync?: (...args: any[]) => Promise<unknown> } = WebGPURenderer.prototype as unknown as {
    compileAsync?: (...args: any[]) => Promise<unknown>;
  },
): boolean {
  if (!proto || typeof proto.compileAsync !== 'function' || patchedProtos.has(proto)) {
    return false;
  }
  const origCompileAsync = proto.compileAsync;
  patchedProtos.add(proto);
  proto.compileAsync = function guardedCompileAsync(this: { backend?: BackendCompileCapabilities }, ...args: any[]) {
    if (shouldSkipSpeculativeCompile(this?.backend)) {
      return Promise.resolve();
    }
    return origCompileAsync.apply(this, args);
  };
  return true;
}
