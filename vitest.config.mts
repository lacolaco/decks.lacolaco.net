import { defineConfig } from 'vitest/config';

// The Worker specs build the Worker with `createWorker` and a stand-in renderer, so they run without
// the Cloudflare plugin of vite.config.mts, which loads worker/index.ts and with it the Angular build output.
export default defineConfig({});
