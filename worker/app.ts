import { getDeckPath, getDeckUrlId, type Deck, type DeckRequestContext } from '../src/data/deck';
import {
  ADMIN_CACHE_PURGE_API_PATH,
  ADMIN_SESSION_API_PATH,
  ADMIN_DECKS_API_PATH,
  ADMIN_DECKS_PATH,
  ADMIN_NEW_DECK_PATH,
  ADMIN_PATH,
} from '../src/data/deck-entry';
import { SITE_EVENTS_PATH, parseSiteEvent } from '../src/data/site-event';
import { verifyAccessToken } from './access';
import { purgeDecksCache, registerDeck, updateDeck, type AdminDeps } from './admin';
import { applyCachePolicy, cacheClassOf, isAdminPath, runtimeCachePurger } from './cache-policy';
import { loadDecks } from './decks';
import { buildFeedXml } from './feed';
import { isFilePath, serveFile, type FileCache, type FileSource } from './files';
import { resolveDeckRedirect } from './redirect';
import { SECURITY_HEADERS } from './security-headers';
import { buildSitemapXml } from './sitemap';
import { createTimings, type Timings } from './timings';

const NOT_FOUND_PATH = '/404';

export interface Env {
  EVENTS: AnalyticsEngineDataset;
  DB: D1Database;
  FILES: R2Bucket;
  /** The Access team domain as an origin; the `iss` of the tokens the admin routes accept. */
  ACCESS_ISSUER: string;
  /** The `aud` tag of the Access application that protects `/admin`. */
  ACCESS_AUD: string;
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

/** A weak validator of a rendered page, so a revisit that got the same HTML is answered with 304. */
async function htmlEtag(html: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', html));
  return `W/"${Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')}"`;
}

function matchesEtag(request: Request, etag: string): boolean {
  const candidates = request.headers.get('If-None-Match')?.split(',') ?? [];
  return candidates.some((candidate) => candidate.trim() === etag);
}

/** The application's response with the headers every page of this site carries. */
async function pageResponse(
  page: Response,
  request: Request,
  status = page.status,
): Promise<Response> {
  const html = await page.arrayBuffer();
  const etag = await htmlEtag(html);
  const headers = new Headers(page.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  headers.set('ETag', etag);
  if (status === 200 && matchesEtag(request, etag)) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === 'HEAD' ? null : html, { status, headers });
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
  return pageResponse(page, request, 404);
}

function xml(request: Request, body: string): Response {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/xml' },
  });
}

function isAdminPagePath(pathname: string, decks: readonly Deck[]): boolean {
  if (pathname === ADMIN_PATH || pathname === ADMIN_NEW_DECK_PATH) {
    return true;
  }
  const prefix = `${ADMIN_DECKS_PATH}/`;
  if (!pathname.startsWith(prefix)) {
    return false;
  }
  const urlId = pathname.slice(prefix.length);
  return (
    urlId.length > 0 && !urlId.includes('/') && decks.some((deck) => getDeckUrlId(deck) === urlId)
  );
}

/** The admin screen and its API. Cloudflare Access is the first gate; the token it adds to the request is checked again here. */
async function handleAdmin(
  request: Request,
  env: Env,
  url: URL,
  renderPage: RenderPage,
  deps: AdminDeps,
): Promise<Response> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const signedIn = await verifyAccessToken(token, {
    issuer: env.ACCESS_ISSUER,
    audience: env.ACCESS_AUD,
  });
  // The answer is the check itself; a 403 here would surface as a console error on every public page.
  if (url.pathname === ADMIN_SESSION_API_PATH && request.method === 'GET') {
    return Response.json({ signedIn }, { headers: SECURITY_HEADERS });
  }
  if (!signedIn) {
    return new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS });
  }
  if (url.pathname === ADMIN_DECKS_API_PATH) {
    return registerDeck(request, env, url.origin, deps);
  }
  if (url.pathname.startsWith(`${ADMIN_DECKS_API_PATH}/`)) {
    const id = url.pathname.slice(ADMIN_DECKS_API_PATH.length + 1);
    if (id && !id.includes('/')) {
      return updateDeck(request, env, url.origin, id, deps);
    }
  }
  if (url.pathname === ADMIN_CACHE_PURGE_API_PATH) {
    return purgeDecksCache(request, url.origin, deps.purgeCache);
  }
  const decks = await loadDecks(env.DB);
  if (
    isAdminPagePath(url.pathname, decks) &&
    (request.method === 'GET' || request.method === 'HEAD')
  ) {
    const page = await renderPage(
      request.method === 'HEAD' ? new Request(request, { method: 'GET' }) : request,
      { decks },
    );
    if (page) {
      // The admin page is never cached, so it carries no validator and is never answered with 304.
      const response = await pageResponse(
        page,
        new Request(request.url, { method: request.method }),
      );
      response.headers.delete('ETag');
      response.headers.set('X-Robots-Tag', 'noindex');
      return response;
    }
  }
  return notFound(request, renderPage, decks);
}

/** What the Worker reaches outside the request; tests replace it. */
export interface WorkerDeps extends Pick<AdminDeps, 'fetch'> {
  /** The edge cache that answers files before R2. */
  cache: FileCache;
}

/**
 * The context the runtime passes with a request. `waitUntil` lets the edge cache store a file after the answer is sent;
 * `cache` is Workers Cache, which the runtime leaves out where it does not cache (locally).
 */
export type RequestContext = Pick<ExecutionContext, 'waitUntil' | 'cache'>;

/** The pages, feeds and files anyone may read. The time they wait on the edge cache, D1, R2 and the render goes to `timings`. */
async function handlePublic(
  request: Request,
  env: Env,
  url: URL,
  renderPage: RenderPage,
  files: FileSource,
  timings: Timings,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: SECURITY_HEADERS });
  }

  const readDecks = () => timings.measure('db', () => loadDecks(env.DB));
  const render: RenderPage = (pageRequest, context) =>
    timings.measure('render', async () => {
      const page = await renderPage(pageRequest, context);
      // The application streams the HTML, so the render ends when the body has been read.
      return (
        page &&
        new Response(await page.arrayBuffer(), { status: page.status, headers: page.headers })
      );
    });

  if (isFilePath(url.pathname)) {
    return (
      (await serveFile(request, files, timings)) ?? notFound(request, render, await readDecks())
    );
  }

  // The static site answered this spelling of the list the same way.
  if (url.pathname === '/index.html') {
    return new Response(null, {
      status: 307,
      headers: { ...SECURITY_HEADERS, Location: `/${url.search}` },
    });
  }

  const decks = await readDecks();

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
    const page = await render(
      request.method === 'HEAD' ? new Request(request, { method: 'GET' }) : request,
      { decks },
    );
    if (page) {
      return pageResponse(page, request);
    }
  }

  return notFound(request, render, decks);
}

/**
 * The data centre's edge cache, `caches.default`. The DOM library of the shared tsconfig types `caches` without `default`,
 * and `caches` exists only in the Workers runtime, so it is read on use.
 */
function edgeCache(): Cache {
  return (caches as unknown as { default: Cache }).default;
}

/**
 * Creates the Worker. `renderPage` is the Angular server application; it is injected so the Worker can be tested without a build.
 * `deps.fetch` is the Worker's outbound `fetch` and `deps.cache` the data centre's edge cache. Every response gets the
 * caching headers of its class (worker/cache-policy.ts).
 */
export function createWorker(
  renderPage: RenderPage,
  deps: WorkerDeps = {
    fetch: (...args) => fetch(...args),
    cache: {
      match: (...args) => edgeCache().match(...args),
      put: (...args) => edgeCache().put(...args),
    },
  },
): {
  fetch: (request: Request, env: Env, ctx: RequestContext) => Promise<Response>;
} {
  const route = async (request: Request, env: Env, ctx: RequestContext, url: URL) => {
    if (url.pathname === SITE_EVENTS_PATH) {
      return recordSiteEvent(request, env, url.origin);
    }
    if (isAdminPath(url.pathname)) {
      return handleAdmin(request, env, url, renderPage, {
        fetch: deps.fetch,
        purgeCache: runtimeCachePurger(ctx.cache),
      });
    }

    const timings = createTimings();
    const files: FileSource = {
      bucket: env.FILES,
      cache: deps.cache,
      waitUntil: (promise) => {
        ctx.waitUntil(promise);
      },
    };
    const response = await handlePublic(request, env, url, renderPage, files, timings);
    // Workers Cache stores this header with the response and replays it on every hit, so on a hit it describes the
    // request that filled the cache, not the one being answered.
    const serverTiming = timings.header();
    if (serverTiming !== null) {
      response.headers.set('Server-Timing', serverTiming);
    }
    return response;
  };

  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const response = await route(request, env, ctx, url);
      return applyCachePolicy(
        response,
        cacheClassOf(url.pathname, request.method, response.status),
      );
    },
  };
}
