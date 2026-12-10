import { ADMIN_PATH } from '../src/data/deck-entry';
import { SITE_EVENTS_PATH } from '../src/data/site-event';
import { FILE_CACHE_CONTROL, isFilePath } from './files';

/** The tag of every response built from the deck rows; a registration purges it. */
export const DECKS_CACHE_TAG = 'decks';

/**
 * The caching headers of each class of response. Workers Cache sits in front of the Worker and stores what these headers
 * allow; Cloudflare reads `Cloudflare-CDN-Cache-Control` and `Cache-Tag` and strips both before the response leaves the edge.
 */
const CACHE_HEADERS = {
  // Built from D1: browsers revalidate, Workers Cache keeps it for a day or until a registration purges the tag.
  // One day bounds what a purge that failed unnoticed can leave behind; each deploy starts with an empty cache anyway.
  decks: {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Cloudflare-CDN-Cache-Control': 'max-age=86400',
    'Cache-Tag': DECKS_CACHE_TAG,
  },
  // A 304 or a HEAD answer of a response built from D1: browsers revalidate as for the full response, but it has no
  // body, so Workers Cache must not store it as the entry of the URL.
  decksWithoutBody: { 'Cache-Control': 'public, max-age=0, must-revalidate' },
  // A PDF or thumbnail from R2, also kept by the data centre's `caches.default` (worker/files.ts). Its URL changes with
  // the deck, so it needs no purge.
  file: { 'Cache-Control': FILE_CACHE_CONTROL },
  // The admin screen and its API: behind Access, never stored anywhere.
  admin: { 'Cache-Control': 'private, no-store' },
  // Answers that depend on the request, never stored anywhere.
  unstored: { 'Cache-Control': 'no-store' },
} as const satisfies Record<string, Readonly<Record<string, string>>>;

export type CacheClass = keyof typeof CACHE_HEADERS;

export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}

// The statuses Workers Cache keeps of a response built from D1: a page, the not-found page and a redirect to a deck.
const DECKS_STATUSES: readonly number[] = [200, 308, 404];

// The statuses of a file that is found: the whole file, a range of it and a revalidation.
const FILE_STATUSES: readonly number[] = [200, 206, 304];

/** What decides the class of a response of the Worker. */
interface ResponseKey {
  pathname: string;
  method: string;
  status: number;
}

interface CacheRule {
  cacheClass: CacheClass;
  applies: (key: ResponseKey) => boolean;
}

/** The first rule that applies decides the class; `FALLBACK_RULE` decides when none does. */
const CACHE_RULES: readonly CacheRule[] = [
  { cacheClass: 'admin', applies: ({ pathname }) => isAdminPath(pathname) },
  // Site events and a method other than GET and HEAD.
  {
    cacheClass: 'unstored',
    applies: ({ pathname, status }) => pathname === SITE_EVENTS_PATH || status === 405,
  },
  // A missing file is answered with the not-found page, which is built from the decks; any other status of a file
  // path (a range that cannot be satisfied) falls through to `unstored`.
  {
    cacheClass: 'file',
    applies: ({ pathname, status }) => isFilePath(pathname) && FILE_STATUSES.includes(status),
  },
  { cacheClass: 'decksWithoutBody', applies: ({ status }) => status === 304 },
  // The redirect of `/index.html`, which reads no deck, and any failure.
  { cacheClass: 'unstored', applies: ({ status }) => !DECKS_STATUSES.includes(status) },
  { cacheClass: 'decks', applies: ({ method }) => method === 'GET' },
];

const FALLBACK_RULE: CacheRule = { cacheClass: 'decksWithoutBody', applies: () => true };

/** The class of a response of the Worker, from the path, the method and the status it answered. */
export function cacheClassOf(pathname: string, method: string, status: number): CacheClass {
  const key = { pathname, method, status };
  return (CACHE_RULES.find((rule) => rule.applies(key)) ?? FALLBACK_RULE).cacheClass;
}

/** Sets the caching headers of the response's class. */
export function applyCachePolicy(response: Response, cacheClass: CacheClass): Response {
  for (const [name, value] of Object.entries(CACHE_HEADERS[cacheClass])) {
    response.headers.set(name, value);
  }
  return response;
}

/** Removes the responses with any of these tags from Workers Cache in every data centre. */
export type CachePurger = (tags: string[]) => Promise<CachePurgeResult>;

const NOOP_PURGER: CachePurger = () => Promise.resolve({ success: true, errors: [] });

function failedPurge(error: unknown): CachePurgeResult {
  return { success: false, errors: [{ code: 0, message: String(error) }] };
}

function purgerOf(cache: CacheContext): CachePurger {
  return (tags) => cache.purge({ tags }).catch(failedPurge);
}

/**
 * The purge of the runtime's Workers Cache. A runtime without one (the local `vite preview`) caches nothing, so its
 * purge has nothing to do and reports success. A purge the runtime rejects is reported as a failure, so a deck that is
 * already saved is still answered as saved.
 */
export function runtimeCachePurger(cache: CacheContext | undefined): CachePurger {
  return cache ? purgerOf(cache) : NOOP_PURGER;
}
