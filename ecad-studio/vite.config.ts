import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function classicFileProtocolPlugin(): Plugin {
  return {
    name: 'classic-file-protocol',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(/<script\s+type="module"\s+crossorigin\s+/g, '<script defer ')
        .replace(/<link\s+rel="stylesheet"\s+crossorigin\s+/g, '<link rel="stylesheet" ');
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react(), classicFileProtocolPlugin()],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  build: {
    outDir: '../ecad-cross-probe',
    commonjsOptions: { include: [/pin-decoder\.js$/, /node_modules/] },
    emptyOutDir: true,
    sourcemap: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'assets/ecad-studio.js',
        assetFileNames: 'assets/ecad-studio[extname]',
      },
    },
  },
});
