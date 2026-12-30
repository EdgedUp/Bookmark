import { describe, expect, it, vi } from 'vitest';
import { WebGPURenderer } from 'three/webgpu';
import {
  installWebGlShaderWarmupGuard,
  isShaderWarmupGuardInstalled,
  shouldSkipSpeculativeCompile,
} from '../utils/shaderWarmupGuard';

const mesh = { isMesh: true };
const scene = { isScene: true };
const init = { gl: {} };

describe('shaderWarmupGuard', () => {
  it('skips speculative compileAsync only on WebGL2 backends lacking KHR_parallel_shader_compile', () => {
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: null, ...init }, mesh)).toBe(true);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: undefined, ...init }, mesh)).toBe(true);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: {}, ...init }, mesh)).toBe(false);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: true, parallel: null, ...init }, mesh)).toBe(false);
    expect(shouldSkipSpeculativeCompile(null, mesh)).toBe(false);
    expect(shouldSkipSpeculativeCompile(undefined, mesh)).toBe(false);
    // Scope: explicit scene/group compiles always delegate.
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: null, ...init }, scene)).toBe(false);
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: null, ...init })).toBe(false);
    // Pre-init: parallel is still its null default, not yet probed.
    expect(shouldSkipSpeculativeCompile({ isWebGPUBackend: false, parallel: null }, mesh)).toBe(false);
  });

  it('wraps compileAsync idempotently and delegates when parallel compile or WebGPU is available', async () => {
    const orig = vi.fn().mockResolvedValue('compiled');
    const proto = { compileAsync: orig };

    expect(installWebGlShaderWarmupGuard(proto)).toBe(true);
    expect(installWebGlShaderWarmupGuard(proto)).toBe(false); // idempotent

    // Non-parallel WebGL2 skips speculative warmup.
    const swBackend = { backend: { isWebGPUBackend: false, parallel: null, gl: {} } };
    await expect(proto.compileAsync.call(swBackend, mesh)).resolves.toBeUndefined();
    expect(orig).not.toHaveBeenCalled();

    // Parallel WebGL2 delegates normally.
    const hwWebgl = { backend: { isWebGPUBackend: false, parallel: { COMPLETION_STATUS_KHR: 1 }, gl: {} } };
    await expect(proto.compileAsync.call(hwWebgl, mesh)).resolves.toBe('compiled');
    expect(orig).toHaveBeenCalledTimes(1);

    // WebGPU delegates normally.
    const webgpu = { backend: { isWebGPUBackend: true, parallel: null, gl: {} } };
    await expect(proto.compileAsync.call(webgpu, mesh)).resolves.toBe('compiled');
    expect(orig).toHaveBeenCalledTimes(2);

    // Explicit scene compile delegates even on non-parallel WebGL2.
    await expect(proto.compileAsync.call(swBackend, scene)).resolves.toBe('compiled');
    expect(orig).toHaveBeenCalledTimes(3);
  });

  it('installs on the real WebGPURenderer prototype boardui uses', () => {
    const proto = WebGPURenderer.prototype as unknown as object;
    expect(typeof (proto as { compileAsync?: unknown }).compileAsync).toBe('function');
    installWebGlShaderWarmupGuard();
    expect(isShaderWarmupGuardInstalled(proto)).toBe(true);
    expect(installWebGlShaderWarmupGuard()).toBe(false); // idempotent on real proto
  });
});
