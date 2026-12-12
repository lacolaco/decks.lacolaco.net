import type { DeckRequestContext } from '../../src/data/deck/deck';
import type { AdminDeps } from '../admin/admin';
import type { FileCache } from '../public-route/files';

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

/** Everything one request is routed with. */
export interface RouteInput {
  request: Request;
  env: Env;
  url: URL;
  renderPage: RenderPage;
  deps: WorkerDeps;
  ctx: RequestContext;
}
