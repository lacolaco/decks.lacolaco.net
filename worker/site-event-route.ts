import { parseSiteEvent, type SiteEvent } from '../src/data/site-event';
import { readText } from './body-text';
import type { Env } from './route-input';
import { SECURITY_HEADERS } from './security-headers';

// A report is a few dozen bytes.
const MAX_EVENT_BYTES = 1024;

function respond(status: number): Response {
  return new Response(null, { status, headers: SECURITY_HEADERS });
}

function methodRejection(request: Request): number | null {
  return request.method === 'POST' ? null : 405;
}

function originRejection(request: Request, origin: string): number | null {
  return request.headers.get('Origin') === origin ? null : 403;
}

function parseBody(body: string | null): SiteEvent | null {
  return body === null ? null : parseSiteEvent(body);
}

function writeEvent(env: Env, event: SiteEvent): number {
  env.EVENTS.writeDataPoint({ indexes: [event.name], blobs: [event.name, event.path] });
  return 204;
}

async function storeEvent(request: Request, env: Env): Promise<number> {
  const event = parseBody(await readText(request, MAX_EVENT_BYTES));
  return event ? writeEvent(env, event) : 400;
}

/** Stores a site event the browser reported. Only pages of this site may report. */
export async function recordSiteEvent(
  request: Request,
  env: Env,
  origin: string,
): Promise<Response> {
  const rejection = methodRejection(request) ?? originRejection(request, origin);
  return respond(rejection ?? (await storeEvent(request, env)));
}
