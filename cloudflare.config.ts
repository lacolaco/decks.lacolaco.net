import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  // Personal account. The login can reach several accounts, so a deploy cannot pick one without this.
  accountId: '1b603c7fcf83d8b1d0306c84390c854b',
  worker: {
    name: 'decks-lacolaco-net',
    compatibilityDate: '2026-11-20',
    entrypoint: './worker/index.ts',
    // Workers Cache answers GET and HEAD before the Worker runs, as each response's caching headers allow
    // (worker/headers/cache-policy.ts). A registration purges the responses built from the decks.
    cache: { enabled: true },
    assets: {
      htmlHandling: 'drop-trailing-slash',
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: '40e606fb-676d-4514-98a5-0aca8d6c53a8', name: 'decks-lacolaco-net' }),
      FILES: bindings.r2({ name: 'decks-lacolaco-net-assets' }),
      EVENTS: bindings.analyticsEngineDataset({ name: 'decks_lacolaco_net_events' }),
      // The Access application `decks.lacolaco.net admin` protects /admin, and the Worker checks the token it adds
      // (worker/access/access.ts). Neither value is a secret. A local run sets DECKS_LOCAL_ACCESS_ISSUER to the test issuer of
      // the verify-decks skill; a build or deploy does not set it.
      ACCESS_ISSUER: bindings.text(
        process.env['DECKS_LOCAL_ACCESS_ISSUER'] ?? 'https://lacolaco.cloudflareaccess.com',
      ),
      ACCESS_AUD: bindings.text('a222ed0e06bf21ebf2b013533e1500444595d593c26dc40c4faf48c3fa7a4c4d'),
    },
  },
});
