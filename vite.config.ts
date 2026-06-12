import { defineConfig } from 'vite';

// Relative base so the production build runs from any sub-path or a plain
// file host (CrazyGames serves the bundle from an arbitrary directory).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    // Single static bundle, no dynamic imports — and skipping the polyfill
    // keeps dist/ headlessly importable (node) for the economy sim harness.
    modulePreload: { polyfill: false },
  },
  server: {
    open: true,
  },
  preview: {
    open: false,   // headless-friendly (CI / sandboxed QA runs)
  },
});
