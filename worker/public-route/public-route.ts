import type { Deck, DeckRequestContext } from '../../src/data/deck/deck';
import {
  resolveDeckPath,
  type DeckPathVerdict,
  type DeckRedirect,
} from '../../src/data/deck-path/deck-path';
import { classed, type CacheClass, type ClassedResponse } from '../headers/cache-policy';
import { deckStore } from '../storage/deck-store';
import { buildFeedXml } from '../xml/feed';
import { isFilePath, serveFile, type FileSource } from './files';
import { isReadMethod, notFound, pageResponse, renderableRequest } from '../route/page-response';
import { respondWith, type Route } from '../route/route';
import type { RenderPage, RouteInput } from '../route/route-input';
import { SECURITY_HEADERS } from '../headers/security-headers';
import { buildSitemapXml } from '../xml/sitemap';
import { createTimings, type Timings } from './timings';

/** What the public routes are answered with, before the decks are read. */
interface PublicInput extends RouteInput {
  timings: Timings;
  /** `renderPage` with the wait of the render measured and the body read. */
  render: RenderPage;
  files: FileSource;
}

/** What the routes that depend on the decks are answered with. */
interface DecksInput extends PublicInput {
  decks: readonly Deck[];
  /** What the requested path means among the decks. */
  deckPath: DeckPathVerdict;
}

function xml(request: Request, body: string): Response {
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/xml' },
  });
}

function locationResponse(status: number, location: string): Response {
  return new Response(null, { status, headers: { ...SECURITY_HEADERS, Location: location } });
}

function fileSourceOf({ env, deps, ctx }: RouteInput): FileSource {
  return {
    bucket: env.FILES,
    cache: deps.cache,
    waitUntil: (promise) => {
      ctx.waitUntil(promise);
    },
  };
}

function bufferedCopy(page: Response): Promise<Response> {
  return page
    .arrayBuffer()
    .then((body) => new Response(body, { status: page.status, headers: page.headers }));
}

async function renderBuffered(
  renderPage: RenderPage,
  request: Request,
  context: DeckRequestContext,
): Promise<Response | null> {
  const page = await renderPage(request, context);
  // The application streams the HTML, so the render ends when the body has been read.
  return page === null ? null : bufferedCopy(page);
}

function bufferedRender(renderPage: RenderPage, timings: Timings): RenderPage {
  return (request, context) =>
    timings.measure('render', () => renderBuffered(renderPage, request, context));
}

function readDecks({ timings, env }: PublicInput): Promise<readonly Deck[]> {
  return timings.measure('db', () => deckStore(env).readAll());
}

/**
 * The class of a response built from the decks. A HEAD answer and a 304 have no body, so Workers Cache must not keep
 * them as the entry of the URL.
 */
function decksClass(request: Request, response: Response): CacheClass {
  return request.method === 'HEAD' || response.status === 304 ? 'decksWithoutBody' : 'decks';
}

function decksResponse(request: Request, response: Response): ClassedResponse {
  return classed(response, decksClass(request, response));
}

async function notFoundPage(
  request: Request,
  render: RenderPage,
  decks: readonly Deck[],
): Promise<ClassedResponse> {
  return decksResponse(request, await notFound(request, render, decks));
}

// The statuses of a page the application rendered: found, its revalidation, a redirect and not found.
const RENDERED_STATUSES: readonly number[] = [200, 304, 308, 404];

/** Any other status is a failure of the render, which no cache keeps. */
function renderedPage(request: Request, response: Response): ClassedResponse {
  const { status } = response;
  return RENDERED_STATUSES.includes(status)
    ? decksResponse(request, response)
    : classed(response, 'unstored');
}

async function respondFile(input: PublicInput): Promise<ClassedResponse> {
  const { request, files, timings, render } = input;
  return (
    (await serveFile(request, files, timings)) ??
    notFoundPage(request, render, await readDecks(input))
  );
}

function xmlRoute(
  path: string,
  build: (decks: readonly Deck[]) => string,
): Route<DecksInput, ClassedResponse> {
  return {
    matches: ({ url }) => url.pathname === path,
    respond: ({ request, decks }) =>
      Promise.resolve(decksResponse(request, xml(request, build(decks)))),
  };
}

async function respondPage({ request, render, decks }: DecksInput): Promise<ClassedResponse> {
  const page = await render(renderableRequest(request), { decks });
  return page === null
    ? notFoundPage(request, render, decks)
    : renderedPage(request, await pageResponse(page, request));
}

const DECKS_ROUTES: readonly Route<DecksInput, ClassedResponse>[] = [
  xmlRoute('/sitemap.xml', buildSitemapXml),
  xmlRoute('/feed.xml', buildFeedXml),
  {
    matches: ({ deckPath }) => deckPath.kind === 'redirect',
    respond: ({ request, url, deckPath }) =>
      Promise.resolve(decksResponse(request, redirectResponse(url, deckPath))),
  },
  {
    matches: ({ url, deckPath }) => url.pathname === '/' || deckPath.kind === 'deck',
    respond: respondPage,
  },
];

function assertRedirect(verdict: DeckPathVerdict): asserts verdict is DeckRedirect {
  if (verdict.kind !== 'redirect') {
    throw new Error('The redirect route answered a path that has no redirect.');
  }
}

function redirectResponse(url: URL, verdict: DeckPathVerdict): Response {
  assertRedirect(verdict);
  const { location } = verdict;
  return locationResponse(308, `${location}${url.search}`);
}

const NOT_FOUND_ROUTE: Route<DecksInput, ClassedResponse> = {
  matches: () => true,
  respond: ({ request, render, decks }) => notFoundPage(request, render, decks),
};

async function respondDecks(input: PublicInput): Promise<ClassedResponse> {
  const { url } = input;
  const decks = await readDecks(input);
  const deckPath = resolveDeckPath(url.pathname, decks);
  return respondWith(DECKS_ROUTES, NOT_FOUND_ROUTE, { ...input, decks, deckPath });
}

const PUBLIC_ROUTES: readonly Route<PublicInput, ClassedResponse>[] = [
  {
    matches: ({ request }) => !isReadMethod(request.method),
    respond: () =>
      Promise.resolve(
        classed(
          new Response('Method Not Allowed', { status: 405, headers: SECURITY_HEADERS }),
          'unstored',
        ),
      ),
  },
  { matches: ({ url }) => isFilePath(url.pathname), respond: respondFile },
  // The static site answered this spelling of the list the same way.
  {
    matches: ({ url }) => url.pathname === '/index.html',
    respond: ({ url }) =>
      Promise.resolve(classed(locationResponse(307, `/${url.search}`), 'unstored')),
  },
];

const DECKS_ROUTE: Route<PublicInput, ClassedResponse> = {
  matches: () => true,
  respond: respondDecks,
};

function publicInput(input: RouteInput, timings: Timings): PublicInput {
  const { renderPage } = input;
  const render = bufferedRender(renderPage, timings);
  return { ...input, timings, render, files: fileSourceOf(input) };
}

function setServerTiming(headers: Headers, value: string | null): void {
  if (value !== null) {
    headers.set('Server-Timing', value);
  }
}

// Workers Cache stores this header with the response and replays it on every hit, so on a hit it describes the
// request that filled the cache, not the one being answered.
function withServerTiming(answer: ClassedResponse, timings: Timings): ClassedResponse {
  setServerTiming(answer.response.headers, timings.header());
  return answer;
}

/** The pages, feeds and files anyone may read. The time they wait on the edge cache, D1, R2 and the render goes to `Server-Timing`. */
export async function handlePublic(input: RouteInput): Promise<ClassedResponse> {
  const timings = createTimings();
  const answer = await respondWith(PUBLIC_ROUTES, DECKS_ROUTE, publicInput(input, timings));
  return withServerTiming(answer, timings);
}
