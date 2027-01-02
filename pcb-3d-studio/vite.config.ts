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
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // Keep manualChunks strictly scoped so lazy chunks (like analysis-core)
        // never swallow eagerly imported helpers back into index.html preloads.
        onlyExplicitManualChunks: true,
        experimentalMinChunkSize: 8000,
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
          if (
            id.includes('/src/plugins/drc/DrcPanel.tsx') ||
            id.includes('/src/plugins/drc/auditWaivers.ts') ||
            id.includes('/src/components/VerifyAuditsSection.tsx') ||
            id.includes('/src/plugins/emc/emcSettings.ts') ||
            id.includes('/src/plugins/pdn/pdnSettings.ts') ||
            id.includes('/src/plugins/testcov/testcovSettings.ts')
          ) {
            return 'design-checks';
          }
          if (
            id.includes('/src/core/analysisCache.ts') ||
            id.includes('/src/core/conformance.ts') ||
            id.includes('/src/core/conformanceRepair.ts') ||
            id.includes('/src/core/conversionDiagnostics.ts') ||
            id.includes('/src/core/ipc2581Compatibility.ts') ||
            id.includes('/src/core/ipcStackupSanitizer.ts') ||
            id.includes('/src/core/ipcXmlScanner.ts') ||
            id.includes('/src/core/ipcStepSelection.ts') ||
            id.includes('/src/core/ipcUnits.ts') ||
            id.includes('/src/core/layerFunction.ts') ||
            id.includes('/src/core/geometry/predicates.ts') ||
            id.includes('/src/plugins/connectivity/connectivity.ts') ||
            id.includes('/src/plugins/connectivity/connectivityGeometry.ts') ||
            id.includes('/src/plugins/connectivity/connectivityChecks.ts') ||
            id.includes('/src/plugins/connectivity/connectivityPaths.ts') ||
            id.includes('/src/plugins/connectivity/connectivityQueries.ts') ||
            id.includes('/src/plugins/connectivity/connectivitySerializers.ts') ||
            id.includes('/src/plugins/connectivity/connectivityXml.ts') ||
            id.includes('/src/plugins/connectivity/componentKind.ts')
          ) {
            return 'analysis-core';
          }
          return undefined;
        },
      },
    },
  },
});
