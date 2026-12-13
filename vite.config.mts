import { resolve } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
  resolve: {
    alias: {
      // The Angular server bundle `ng build` writes; the Worker imports it under this name.
      'decks-app-server': resolve(import.meta.dirname, 'dist/decks.lacolaco.net/server/server.mjs'),
      // The server bundle reaches xhr2 through @angular/common/http, which this site does not use; it needs Node's net module.
      xhr2: resolve(import.meta.dirname, 'worker/server-bundle/xhr2-stub.ts'),
    },
  },
  publicDir: 'dist/decks.lacolaco.net/browser',
  optimizeDeps: {
    noDiscovery: true,
  },
});
