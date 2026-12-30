import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  // GPU debug hook gate: compile-time false unless the E2E harness
  // explicitly builds with VITE_PCB3D_E2E_DEBUG=1 (temp outDir only).
  // The shipped production build therefore contains no debug hook.
  define: {
    __PCB3D_E2E_DEBUG__: JSON.stringify(process.env.VITE_PCB3D_E2E_DEBUG === '1'),
  },
  publicDir: 'public',
  plugins: [
    react(),
    {
      name: 'drop-unreferenced-legacy-step-worker',
      apply: 'build',
      generateBundle(_options, bundle) {
        const keys = Object.keys(bundle).filter((key) => /(?:^|\/)step\.worker-[^/]+\.js$/.test(key));
        for (const key of keys) {
          const baseName = key.split('/').pop()!;
          const referenced = Object.values(bundle).some(
            (item) => item.type === 'chunk' && item.fileName !== key && item.code.includes(baseName),
          );
          if (!referenced) {
            delete bundle[key];
          }
        }
      },
    },
  ],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@boardui/converter', '@boardui/viewer', '@boardui/models'],
  },
  build: {
    outDir: '../pcb-3d-viewer',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('node_modules/read-excel-file/')) return 'read-excel-file';
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/lucide-react/')) return 'icons';
          if (
            id.includes('/src/plugins/models/modelVault') ||
            id.includes('/src/plugins/models/packageSpec') ||
            id.includes('/src/plugins/models/packageVerifier') ||
            id.includes('/src/plugins/models/kicadAliasSource') ||
            id.includes('/src/plugins/models/modelDiagnostics') ||
            id.includes('/src/plugins/models/footprintSignature')
          ) {
            return 'model-engine';
          }
          if (id.includes('node_modules/@boardui/')) return 'boardui';
          return undefined;
        },
      },
    },
  },
});
