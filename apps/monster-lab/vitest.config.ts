import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}'],
    testTimeout: 60000,
    passWithNoTests: true,
    // The property tests drive full scan runs; more workers on a small machine only adds timeouts.
    maxWorkers: 2,
    minWorkers: 1,
  },
});
