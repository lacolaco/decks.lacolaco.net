import { AngularAppEngine } from '@angular/ssr';
import type { DeckRequestContext } from './data/deck';

const engine = new AngularAppEngine({
  // `*.lacolaco.workers.dev` hosts serve the branch previews.
  allowedHosts: ['localhost', 'decks.lacolaco.net', '*.lacolaco.workers.dev'],
});

/**
 * Cloudflare adds `X-Forwarded-*` headers, and the engine warns about each one it was not told to trust.
 * `request.url` is already the URL the visitor asked for, so the headers are dropped instead of trusted.
 */
function withoutProxyHeaders(request: Request): Request {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) {
    if (name === 'forwarded' || name.startsWith('x-forwarded-')) {
      headers.delete(name);
    }
  }
  return new Request(request, { headers });
}

/** Renders a deck page, or returns `null` when the Angular routes have no such page. */
export function handle(request: Request, context: DeckRequestContext): Promise<Response | null> {
  return engine.handle(withoutProxyHeaders(request), context);
}
