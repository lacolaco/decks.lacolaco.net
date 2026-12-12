import { setHeaders } from './headers';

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
  // A PDF or thumbnail from R2, also kept by the data centre's `caches.default` (worker/public-route/files.ts). Its URL changes with
  // the deck, so it needs no purge. The lifetime is what public/_headers gave these paths when they were static files.
  file: { 'Cache-Control': 'public, max-age=86400' },
  // The admin screen and its API: behind Access, never stored anywhere.
  admin: { 'Cache-Control': 'private, no-store' },
  // Answers that depend on the request, never stored anywhere.
  unstored: { 'Cache-Control': 'no-store' },
} as const satisfies Record<string, Readonly<Record<string, string>>>;

export type CacheClass = keyof typeof CACHE_HEADERS;

/** A response of the Worker with the class of caching headers the route that built it chose. */
export interface ClassedResponse {
  response: Response;
  cacheClass: CacheClass;
}

export function classed(response: Response, cacheClass: CacheClass): ClassedResponse {
  return { response, cacheClass };
}

/** The headers of a class, for a copy stored outside Workers Cache (worker/public-route/files.ts). */
export function cacheHeadersOf(cacheClass: CacheClass): Readonly<Record<string, string>> {
  return CACHE_HEADERS[cacheClass];
}

/** Sets the caching headers of the response's class. */
export function applyCachePolicy({ response, cacheClass }: ClassedResponse): Response {
  setHeaders(response.headers, CACHE_HEADERS[cacheClass]);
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
