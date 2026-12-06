import { resolveDeckRedirect } from './redirect';
import { DECK_ROUTES_BY_ID } from './routes.generated';
import { SECURITY_HEADERS } from './security-headers';

const NOT_FOUND_PATH = '/404';
// The value the static HTML pages of this site carry.
const NOT_FOUND_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

export interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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

    // The prerendered not-found page is a static asset (see src/app/app.routes.server.ts); serve it as a 404.
    const page = await env.ASSETS.fetch(new URL(NOT_FOUND_PATH, url));
    return new Response(request.method === 'HEAD' ? null : page.body, {
      status: 404,
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': NOT_FOUND_CACHE_CONTROL,
      },
    });
  },
} satisfies ExportedHandler<Env>;
