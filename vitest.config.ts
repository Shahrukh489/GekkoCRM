import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'apps/crm/src') } },
  test: {
    include: ['apps/crm/src/**/*.test.{ts,tsx}', 'packages/*/src/**/*.test.ts', 'supabase/functions/**/*.test.ts', 'scripts/**/*.test.mjs'],
    environment: 'node',
  },
});
