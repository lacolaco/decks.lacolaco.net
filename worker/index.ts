import { resolveDeckRedirect } from './redirect';
import { DECK_ROUTES_BY_ID } from './routes.generated';
import { SECURITY_HEADERS } from './security-headers';

export interface Env {
  ASSETS: Fetcher;
}

export default {
  fetch(request: Request): Response {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: SECURITY_HEADERS });
    }

    const url = new URL(request.url);
    const redirect = resolveDeckRedirect(url.pathname, DECK_ROUTES_BY_ID);
    if (redirect) {
      return new Response(null, {
        status: redirect.status,
        headers: {
          ...SECURITY_HEADERS,
          Location: `${redirect.location}${url.search}`,
        },
      });
    }

    return new Response('Not Found', { status: 404, headers: SECURITY_HEADERS });
  },
} satisfies ExportedHandler<Env>;
