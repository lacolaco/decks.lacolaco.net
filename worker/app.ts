import { getDeckPath, getDeckUrlId, type Deck, type DeckRequestContext } from '../src/data/deck';
import { SITE_EVENTS_PATH, parseSiteEvent } from '../src/data/site-event';
import { loadDecks } from './decks';
import { buildFeedXml } from './feed';
import { isFilePath, serveFile } from './files';
import { resolveDeckRedirect } from './redirect';
import { SECURITY_HEADERS } from './security-headers';
import { buildSitemapXml } from './sitemap';

const NOT_FOUND_PATH = '/404';
// The value the static HTML pages of this site carry.
const HTML_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

export interface Env {
  EVENTS: AnalyticsEngineDataset;
  DB: D1Database;
  FILES: R2Bucket;
}

/** Renders a page with the Angular server application, or returns `null` when it has no such route. */
export type RenderPage = (
  request: Request,
  context: DeckRequestContext,
) => Promise<Response | null>;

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

/** The application's response with the headers every page of this site carries. */
function pageResponse(page: Response, method: string, status = page.status): Response {
  const headers = new Headers(page.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  headers.set('Cache-Control', HTML_CACHE_CONTROL);
  return new Response(method === 'HEAD' ? null : page.body, { status, headers });
}

/**
 * The application's not-found page, answered with status 404. It is rendered per request like every other page,
 * because the browser that hydrates it needs the decks to route a later navigation.
 */
async function notFound(
  request: Request,
  renderPage: RenderPage,
  decks: readonly Deck[],
): Promise<Response> {
  const page = await renderPage(
    new Request(new URL(NOT_FOUND_PATH, request.url), { headers: request.headers }),
    { decks },
  );
  if (!page) {
    throw new Error(`The application has no ${NOT_FOUND_PATH} route.`);
  }
  return pageResponse(page, request.method, 404);
}

function xml(request: Request, body: string): Response {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/xml',
      'Cache-Control': HTML_CACHE_CONTROL,
    },
  });
}

/** Creates the Worker. `renderPage` is the Angular server application; it is injected so the Worker can be tested without a build. */
export function createWorker(renderPage: RenderPage): {
  fetch: (request: Request, env: Env) => Promise<Response>;
} {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname === SITE_EVENTS_PATH) {
        return recordSiteEvent(request, env, url.origin);
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method Not Allowed', { status: 405, headers: SECURITY_HEADERS });
      }

      if (isFilePath(url.pathname)) {
        return (
          (await serveFile(request, env.FILES)) ??
          notFound(request, renderPage, await loadDecks(env.DB))
        );
      }

      const decks = await loadDecks(env.DB);

      if (url.pathname === '/sitemap.xml') {
        return xml(request, buildSitemapXml(decks));
      }
      if (url.pathname === '/feed.xml') {
        return xml(request, buildFeedXml(decks));
      }

      const routesById = Object.fromEntries(
        decks.map((deck) => [getDeckUrlId(deck), getDeckPath(deck)]),
      );
      const redirect = resolveDeckRedirect(url.pathname, routesById);
      if (redirect) {
        return new Response(null, {
          status: redirect.status,
          headers: {
            ...SECURITY_HEADERS,
            Location: `${redirect.location}${url.search}`,
          },
        });
      }

      if (url.pathname === '/' || Object.values(routesById).includes(url.pathname)) {
        const page = await renderPage(
          request.method === 'HEAD' ? new Request(request, { method: 'GET' }) : request,
          { decks },
        );
        if (page) {
          return pageResponse(page, request.method);
        }
      }

      return notFound(request, renderPage, decks);
    },
  };
}
