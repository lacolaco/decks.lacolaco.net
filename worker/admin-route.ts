import {
  ADMIN_CACHE_PURGE_API_PATH,
  ADMIN_DECKS_API_PATH,
  ADMIN_DECKS_PATH,
  ADMIN_NEW_DECK_PATH,
  ADMIN_PATH,
  ADMIN_SESSION_API_PATH,
} from '../src/data/deck-entry';
import { getDeckUrlId, type Deck } from '../src/data/deck';
import { verifyAccessToken } from './access';
import { purgeDecksCache, registerDeck, updateDeck, type AdminDeps } from './admin';
import { runtimeCachePurger } from './cache-policy';
import { deckStore, type DeckStore } from './deck-store';
import { isReadMethod, notFound, pageResponse, renderableRequest } from './page-response';
import { respondWith, type Route } from './route';
import type { RouteInput } from './route-input';
import { SECURITY_HEADERS } from './security-headers';

/** What the admin routes are answered with: the request's input, the admin dependencies, the deck store and the Access verdict. */
interface AdminInput extends RouteInput {
  adminDeps: AdminDeps;
  store: DeckStore;
  signedIn: boolean;
}

const ADMIN_DECK_API_PREFIX = `${ADMIN_DECKS_API_PATH}/`;
const ADMIN_DECK_PAGE_PREFIX = `${ADMIN_DECKS_PATH}/`;
const ADMIN_FIXED_PAGE_PATHS: readonly string[] = [ADMIN_PATH, ADMIN_NEW_DECK_PATH];

function isKnownDeckUrlId(urlId: string, decks: readonly Deck[]): boolean {
  return (
    urlId.length > 0 && !urlId.includes('/') && decks.some((deck) => getDeckUrlId(deck) === urlId)
  );
}

function isAdminDeckPath(pathname: string, decks: readonly Deck[]): boolean {
  return (
    pathname.startsWith(ADMIN_DECK_PAGE_PREFIX) &&
    isKnownDeckUrlId(pathname.slice(ADMIN_DECK_PAGE_PREFIX.length), decks)
  );
}

function isAdminPagePath(pathname: string, decks: readonly Deck[]): boolean {
  return ADMIN_FIXED_PAGE_PATHS.includes(pathname) || isAdminDeckPath(pathname, decks);
}

function deckIdOf(pathname: string): string {
  return pathname.slice(ADMIN_DECK_API_PREFIX.length);
}

function isDeckId(id: string): boolean {
  return id !== '' && !id.includes('/');
}

function hasDeckApiPrefix(pathname: string): boolean {
  return pathname.startsWith(ADMIN_DECK_API_PREFIX);
}

function isDeckApiPath(pathname: string): boolean {
  return hasDeckApiPrefix(pathname) && isDeckId(deckIdOf(pathname));
}

async function isSignedIn({ request, env }: RouteInput): Promise<boolean> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  return verifyAccessToken(token, { issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUD });
}

function adminDepsOf({ deps, ctx }: RouteInput): AdminDeps {
  return { fetch: deps.fetch, purgeCache: runtimeCachePurger(ctx.cache) };
}

function storeOf({ env }: RouteInput): DeckStore {
  return deckStore(env);
}

function adminInput(input: RouteInput, signedIn: boolean): AdminInput {
  return { ...input, signedIn, adminDeps: adminDepsOf(input), store: storeOf(input) };
}

/** The admin page is never cached, so it carries no validator and is never answered with 304. */
async function adminPageResponse(page: Response, request: Request): Promise<Response> {
  const response = await pageResponse(page, new Request(request.url, { method: request.method }));
  response.headers.delete('ETag');
  response.headers.set('X-Robots-Tag', 'noindex');
  return response;
}

async function renderScreen(input: AdminInput, decks: readonly Deck[]): Promise<Response | null> {
  const { request, renderPage } = input;
  const page = await renderPage(renderableRequest(request), { decks });
  return page === null ? null : adminPageResponse(page, request);
}

function renderAdminScreen(input: AdminInput, decks: readonly Deck[]): Promise<Response | null> {
  const { request, url } = input;
  const isScreen = isReadMethod(request.method) && isAdminPagePath(url.pathname, decks);
  return isScreen ? renderScreen(input, decks) : Promise.resolve(null);
}

async function respondAdminPage(input: AdminInput): Promise<Response> {
  const { request, store, renderPage } = input;
  const decks = await store.readAll();
  return (await renderAdminScreen(input, decks)) ?? notFound(request, renderPage, decks);
}

const ADMIN_ROUTES: readonly Route<AdminInput>[] = [
  // The answer is the check itself; a 403 here would surface as a console error on every public page.
  {
    matches: ({ url, request }) =>
      url.pathname === ADMIN_SESSION_API_PATH && request.method === 'GET',
    respond: ({ signedIn }) =>
      Promise.resolve(Response.json({ signedIn }, { headers: SECURITY_HEADERS })),
  },
  {
    matches: ({ signedIn }) => !signedIn,
    respond: () =>
      Promise.resolve(new Response('Forbidden', { status: 403, headers: SECURITY_HEADERS })),
  },
  {
    matches: ({ url }) => url.pathname === ADMIN_DECKS_API_PATH,
    respond: ({ request, store, url, adminDeps }) =>
      registerDeck(request, store, url.origin, adminDeps),
  },
  {
    matches: ({ url }) => isDeckApiPath(url.pathname),
    respond: ({ request, store, url, adminDeps }) =>
      updateDeck(request, store, url.origin, deckIdOf(url.pathname), adminDeps),
  },
  {
    matches: ({ url }) => url.pathname === ADMIN_CACHE_PURGE_API_PATH,
    respond: ({ request, url, adminDeps }) =>
      purgeDecksCache(request, url.origin, adminDeps.purgeCache),
  },
];

const ADMIN_PAGE_ROUTE: Route<AdminInput> = { matches: () => true, respond: respondAdminPage };

/** The admin screen and its API. Cloudflare Access is the first gate; the token it adds to the request is checked again here. */
export async function handleAdmin(input: RouteInput): Promise<Response> {
  const signedIn = await isSignedIn(input);
  return respondWith(ADMIN_ROUTES, ADMIN_PAGE_ROUTE, adminInput(input, signedIn));
}
