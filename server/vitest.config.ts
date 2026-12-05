import { defineConfig } from 'vitest/config';

process.env.NODE_ENV = 'test';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    hookTimeout: 120000,
    testTimeout: 60000,
    fileParallelism: false, // run test files sequentially so in-memory mongo doesn't contend
    setupFiles: ['./src/tests/setup.ts'],
  },
});
