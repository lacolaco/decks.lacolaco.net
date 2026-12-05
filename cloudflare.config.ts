import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  worker: {
    name: 'deck-lacolaco-net',
    compatibilityDate: '2026-11-20',
    entrypoint: './worker/index.ts',
    assets: {
      htmlHandling: 'drop-trailing-slash',
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
