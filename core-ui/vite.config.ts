import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { tvCompatPlugin } from './build-plugins/tvCompat';

// The same dist/ ships in the Android APK and the LG webOS IPK. The oldest engine we must
// boot on is webOS TV 4.x (Chromium 53), so syntax is lowered to chrome53 and the bundle is a
// classic deferred IIFE script rather than an ES module (see build-plugins/tvCompat.ts).
const TV_ENGINE_TARGET = 'chrome53';

export default defineConfig({
  plugins: [react(), tvCompatPlugin()],
  // Relative base ensures assets resolve cleanly from WebViewAssetLoader (/assets/ui/) and webOS IPK root
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: TV_ENGINE_TARGET,
    cssTarget: TV_ENGINE_TARGET,
    modulePreload: false,
    // One real stylesheet (instead of CSS injected from JS) so tvCompat can add fallbacks to it.
    cssCodeSplit: false,
    sourcemap: false,
    minify: 'esbuild',
    cssMinify: true,
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
      },
    },
  },
  esbuild: {
    drop: ['console', 'debugger'],
    legalComments: 'none',
  },
});
