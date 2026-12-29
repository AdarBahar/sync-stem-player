import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// The demo stems are optional: they are not in the repository
const hasExamples = existsSync('examples');

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    ...(hasExamples
      ? [viteStaticCopy({ targets: [{ src: 'examples', dest: '.' }] })]
      : []),
  ],
  base: './', // Use relative paths for assets
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
  publicDir: 'public',
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  css: {
    postcss: './postcss.config.js',
  },
});
