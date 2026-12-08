import { defineConfig } from 'vitest/config';

// Server and shared logic. The game's own rule checks run with plain node (npm run test:game).
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
