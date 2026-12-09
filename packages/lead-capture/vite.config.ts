import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2019',
    lib: { entry: 'src/browser.ts', name: 'GeckoLeads', formats: ['iife'], fileName: () => 'gecko-leads.js' },
    minify: true,
    emptyOutDir: true,
  },
});
