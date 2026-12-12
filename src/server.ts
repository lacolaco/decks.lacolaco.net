import { AngularAppEngine } from '@angular/ssr';
import type { DeckRequestContext } from './data/deck/deck';

const engine = new AngularAppEngine({
  // `*.lacolaco.workers.dev` hosts serve the branch previews.
  allowedHosts: ['localhost', 'decks.lacolaco.net', '*.lacolaco.workers.dev'],
});

const isProxyHeader = (name: string): boolean =>
  name === 'forwarded' || name.startsWith('x-forwarded-');

function copyWithoutProxyHeaders(source: Headers): Headers {
  const headers = new Headers(source);
  [...headers.keys()].filter(isProxyHeader).forEach((name) => {
    headers.delete(name);
  });
  return headers;
}

/**
 * Cloudflare adds `X-Forwarded-*` headers, and the engine warns about each one it was not told to trust.
 * `request.url` is already the URL the visitor asked for, so the headers are dropped instead of trusted.
 */
function withoutProxyHeaders(request: Request): Request {
  const { headers } = request;
  return new Request(request, { headers: copyWithoutProxyHeaders(headers) });
}

/** Renders a deck page, or returns `null` when the Angular routes have no such page. */
export function handle(request: Request, context: DeckRequestContext): Promise<Response | null> {
  return engine.handle(withoutProxyHeaders(request), context);
}
