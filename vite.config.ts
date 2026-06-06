import { defineConfig } from 'vite';

// Relative base so the production build runs from any sub-path or a plain
// file host (CrazyGames serves the bundle from an arbitrary directory).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  server: {
    open: true,
  },
});
