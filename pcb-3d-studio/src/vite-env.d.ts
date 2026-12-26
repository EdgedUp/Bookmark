/// <reference types="vite/client" />

declare module '@boardui/models/occt/occt-import-js.mjs' {
  const occtimportjs: (options?: {
    locateFile?: (path: string) => string;
  }) => Promise<{
    ReadStepFile(content: Uint8Array, params: Record<string, unknown> | null): unknown;
  }>;
  export default occtimportjs;
}
