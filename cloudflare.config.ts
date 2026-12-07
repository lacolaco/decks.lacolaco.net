import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  // Personal account. The login can reach several accounts, so a deploy cannot pick one without this.
  accountId: '1b603c7fcf83d8b1d0306c84390c854b',
  worker: {
    name: 'deck-lacolaco-net',
    compatibilityDate: '2026-11-20',
    entrypoint: './worker/index.ts',
    assets: {
      htmlHandling: 'drop-trailing-slash',
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: '22aa54ba-36a5-4dc6-b20f-649bee815498', name: 'deck-lacolaco-net' }),
      FILES: bindings.r2({ name: 'deck-lacolaco-net-assets' }),
      EVENTS: bindings.analyticsEngineDataset({ name: 'deck_lacolaco_net_events' }),
    },
  },
});
