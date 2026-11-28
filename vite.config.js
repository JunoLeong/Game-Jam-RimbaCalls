import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works from any folder GamePix serves it from.
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500, // three.js alone is ~540 KB

  },
  server: { host: true },
});
