/// <reference types="vite/client" />

/** Compile-time GPU debug-hook gate (see vite.config.ts define).
 *  True ONLY in E2E-harness builds; false in shipped production. */
declare const __PCB3D_E2E_DEBUG__: boolean;

declare module '@boardui/models/occt/occt-import-js.mjs' {
  const occtimportjs: (options?: {
    locateFile?: (path: string) => string;
  }) => Promise<{
    ReadStepFile(content: Uint8Array, params: Record<string, unknown> | null): unknown;
  }>;
  export default occtimportjs;
}
