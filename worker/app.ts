import { SITE_EVENTS_PATH } from '../src/data/site-event/site-event';
import { handleAdmin, isAdminPath } from './admin/admin-route';
import { applyCachePolicy, type ClassedResponse } from './headers/cache-policy';
import { handlePublic } from './public-route/public-route';
import { respondWith, type Route } from './route/route';
import type { Env, RequestContext, RouteInput, WorkerDeps } from './route/route-input';
import { recordSiteEvent } from './site-event/site-event-route';

export type { Env, RenderPage, RequestContext, WorkerDeps } from './route/route-input';

const REQUEST_ROUTES: readonly Route<RouteInput, ClassedResponse>[] = [
  {
    matches: ({ url }) => url.pathname === SITE_EVENTS_PATH,
    respond: ({ request, env, url }) => recordSiteEvent(request, env, url.origin),
  },
  { matches: ({ url }) => isAdminPath(url.pathname), respond: handleAdmin },
];

const PUBLIC_ROUTE: Route<RouteInput, ClassedResponse> = {
  matches: () => true,
  respond: handlePublic,
};

async function route(input: RouteInput): Promise<Response> {
  return applyCachePolicy(await respondWith(REQUEST_ROUTES, PUBLIC_ROUTE, input));
}

function routeInput(
  renderPage: RouteInput['renderPage'],
  deps: WorkerDeps,
  request: Request,
  env: Env,
  ctx: RequestContext,
): RouteInput {
  return { request, env, ctx, renderPage, deps, url: new URL(request.url) };
}

/**
 * The data centre's edge cache, `caches.default`. The DOM library of the shared tsconfig types `caches` without `default`,
 * and `caches` exists only in the Workers runtime, so it is read on use.
 */
function edgeCache(): Cache {
  return (caches as unknown as { default: Cache }).default;
}

const DEFAULT_DEPS: WorkerDeps = {
  fetch: (...args) => fetch(...args),
  cache: {
    match: (...args) => edgeCache().match(...args),
    put: (...args) => edgeCache().put(...args),
  },
};

/**
 * Creates the Worker. `renderPage` is the Angular server application; it is injected so the Worker can be tested without a build.
 * `deps.fetch` is the Worker's outbound `fetch` and `deps.cache` the data centre's edge cache. Every response gets the
 * caching headers of the class the route that built it chose (worker/headers/cache-policy.ts).
 */
export function createWorker(
  renderPage: RouteInput['renderPage'],
  deps: WorkerDeps = DEFAULT_DEPS,
): {
  fetch: (request: Request, env: Env, ctx: RequestContext) => Promise<Response>;
} {
  return {
    fetch: (request, env, ctx) => route(routeInput(renderPage, deps, request, env, ctx)),
  };
}
