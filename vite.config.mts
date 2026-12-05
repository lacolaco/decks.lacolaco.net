import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
  publicDir: 'dist/deck.lacolaco.net/browser',
  optimizeDeps: {
    noDiscovery: true,
  },
});
