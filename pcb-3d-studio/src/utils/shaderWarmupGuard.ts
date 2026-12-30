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
  /** Set only once the WebGL backend has initialized (gl context created);
   *  before init `parallel` is still its null default and must not be read
   *  as "extension missing". */
  gl?: unknown;
  extensions?: unknown;
}

const patchedProtos = new WeakSet<object>();

export function shouldSkipSpeculativeCompile(
  backend: BackendCompileCapabilities | null | undefined,
  target?: unknown,
): boolean {
  if (!backend) return false;
  if (backend.isWebGPUBackend) return false;
  // Scope: only the vendor's speculative per-mesh warmup
  // (`renderer.compile(mesh)` from #preparePass) is skipped. Explicit
  // scene/group compileAsync calls always delegate.
  if (!target || (target as { isMesh?: unknown }).isMesh !== true) return false;
  // Pre-init backends have not probed KHR_parallel_shader_compile yet;
  // delegate so three initializes normally instead of guessing.
  if (!backend.gl && !backend.extensions) return false;
  return !backend.parallel;
}

export const SHADER_WARMUP_GUARD_MARKER = '__pcb3dShaderWarmupGuard';

export function isShaderWarmupGuardInstalled(proto: object): boolean {
  const fn = (proto as { compileAsync?: Record<string, unknown> }).compileAsync;
  return Boolean(fn && fn[SHADER_WARMUP_GUARD_MARKER]);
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
  const guarded = function guardedCompileAsync(this: { backend?: BackendCompileCapabilities }, ...args: any[]) {
    if (shouldSkipSpeculativeCompile(this?.backend, args[0])) {
      return Promise.resolve();
    }
    return origCompileAsync.apply(this, args);
  };
  (guarded as unknown as Record<string, unknown>)[SHADER_WARMUP_GUARD_MARKER] = true;
  proto.compileAsync = guarded;
  return true;
}
