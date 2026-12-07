import { SITE_EVENTS_PATH, parseSiteEvent } from '../src/data/site-event';
import { resolveDeckRedirect } from './redirect';
import { DECK_ROUTES_BY_ID } from './routes.generated';
import { SECURITY_HEADERS } from './security-headers';

const NOT_FOUND_PATH = '/404';
// The value the static HTML pages of this site carry.
const NOT_FOUND_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

export interface Env {
  ASSETS: Fetcher;
  EVENTS: AnalyticsEngineDataset;
}

// A report is a few dozen bytes.
const MAX_EVENT_BYTES = 1024;

/** Reads the body as text, or `null` once it exceeds `maxBytes`, without reading the rest. */
async function readText(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) {
    return '';
  }
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const chunk of request.body as ReadableStream<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      return null;
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/** Stores a site event the browser reported. Only pages of this site may report. */
async function recordSiteEvent(request: Request, env: Env, origin: string): Promise<Response> {
  const respond = (status: number) => new Response(null, { status, headers: SECURITY_HEADERS });
  if (request.method !== 'POST') {
    return respond(405);
  }
  if (request.headers.get('Origin') !== origin) {
    return respond(403);
  }
  const body = await readText(request, MAX_EVENT_BYTES);
  const event = body === null ? null : parseSiteEvent(body);
  if (!event) {
    return respond(400);
  }
  env.EVENTS.writeDataPoint({ indexes: [event.name], blobs: [event.name, event.path] });
  return respond(204);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === SITE_EVENTS_PATH) {
      return recordSiteEvent(request, env, url.origin);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: SECURITY_HEADERS });
    }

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
