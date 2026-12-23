import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [react()],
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
    target: 'es2024',
    chunkSizeWarningLimit: 3000,
  },
});
