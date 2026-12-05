import { resolveDeckRedirect } from './redirect';
import { DECK_ROUTES_BY_ID } from './routes.generated';

export interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const url = new URL(request.url);
    const redirect = resolveDeckRedirect(url.pathname, DECK_ROUTES_BY_ID);
    if (redirect) {
      return new Response(null, {
        status: redirect.status,
        headers: {
          Location: `${redirect.location}${url.search}`,
        },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
