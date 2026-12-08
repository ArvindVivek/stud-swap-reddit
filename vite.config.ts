import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

// The game files in public/ are copied as they are (classic scripts, loaded in order by the bridge).
// Only the shell (src/client) is bundled. Nothing is inlined, so the page carries no inline script.
export default defineConfig({
  plugins: [devvit()],
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false } },
});
