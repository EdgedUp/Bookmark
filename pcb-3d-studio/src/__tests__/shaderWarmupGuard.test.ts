import { describe, expect, it, vi } from 'vitest';
import {
  installWebGlShaderWarmupGuard,
  shouldSkipSpeculativeCompile,
} from '../utils/shaderWarmupGuard';

describe('shaderWarmupGuard', () => {
  it('skips speculative compileAsync only on WebGL2 backends lacking KHR_parallel_shader_compile', () => {
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: null })).toBe(true);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: undefined })).toBe(true);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: {} })).toBe(false);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: true, parallel: null })).toBe(false);
    expect(shouldSkipSpeculativeCompile(null)).toBe(false);
    expect(shouldSkipSpeculativeCompile(undefined)).toBe(false);
  });

  it('wraps compileAsync idempotently and delegates when parallel compile or WebGPU is available', async () => {
    const orig = vi.fn().mockResolvedValue('compiled');
    const proto = { compileAsync: orig };

    expect(installWebGlShaderWarmupGuard(proto)).toBe(true);
    expect(installWebGlShaderWarmupGuard(proto)).toBe(false); // idempotent

    // Non-parallel WebGL2 skips speculative warmup.
    const swBackend = { backend: { isWebGPUBackend: false, parallel: null } };
    await expect(proto.compileAsync.call(swBackend, 'mesh')).resolves.toBeUndefined();
    expect(orig).not.toHaveBeenCalled();

    // Parallel WebGL2 delegates normally.
    const hwWebgl = { backend: { isWebGPUBackend: false, parallel: { COMPLETION_STATUS_KHR: 1 } } };
    await expect(proto.compileAsync.call(hwWebgl, 'mesh')).resolves.toBe('compiled');
    expect(orig).toHaveBeenCalledTimes(1);

    // WebGPU delegates normally.
    const webgpu = { backend: { isWebGPUBackend: true, parallel: null } };
    await expect(proto.compileAsync.call(webgpu, 'mesh')).resolves.toBe('compiled');
    expect(orig).toHaveBeenCalledTimes(2);
  });
});
