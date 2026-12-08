import { defineConfig } from '@playwright/test';

// The built client (dist/client) served as static files; /api is mocked per test.
// Two frames: Reddit's inline tall post (390x512) and a narrow phone (320 wide), where Core
// switches to its 320 layout.
// Each game on the shell needs its own port: several repos run e2e on this machine at once, and a
// reused server from another repo would serve the wrong game. Birdsong 4331, Stud Swap 4332,
// Stopgap 4333, Clackworks 4334.
const port = Number(process.env.E2E_PORT ?? 4332);

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, deviceScaleFactor: 2 },
  projects: [
    { name: 'inline-390x512', use: { viewport: { width: 390, height: 512 } } },
    { name: 'phone-320', use: { viewport: { width: 320, height: 512 } } },
  ],
  webServer: {
    command: `node tests/e2e/serve.mjs`,
    port,
    // Never reuse: a busy port fails loudly instead of testing another repo's build.
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { E2E_PORT: String(port) },
  },
});
