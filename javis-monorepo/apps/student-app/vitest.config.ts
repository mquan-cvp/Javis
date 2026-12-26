import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  oxc: {
    jsx: {
      runtime: 'automatic',
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
  },
  resolve: {
    alias: {
      '@javis/types': path.resolve(__dirname, '../../packages/types/src'),
      '@javis/ui': path.resolve(__dirname, '../../packages/ui/src'),
    },
  },
});
