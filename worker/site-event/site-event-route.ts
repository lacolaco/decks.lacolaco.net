import { parseSiteEvent, type SiteEvent } from '../../src/data/site-event/site-event';
import { readText } from './body-text';
import { classed, type ClassedResponse } from '../headers/cache-policy';
import type { Env } from '../route/route-input';
import { respondWith, type Route } from '../route/route';
import { SECURITY_HEADERS } from '../headers/security-headers';

// A report is a few dozen bytes.
const MAX_EVENT_BYTES = 1024;

function respond(status: number): Response {
  return new Response(null, { status, headers: SECURITY_HEADERS });
}

interface EventInput {
  request: Request;
  env: Env;
  origin: string;
}

function rejectionRoute(
  rejects: (input: EventInput) => boolean,
  status: number,
): Route<EventInput> {
  return { matches: rejects, respond: () => Promise.resolve(respond(status)) };
}

// Only pages of this site may report.
const REJECTIONS: readonly Route<EventInput>[] = [
  rejectionRoute(({ request }) => request.method !== 'POST', 405),
  rejectionRoute(({ request, origin }) => request.headers.get('Origin') !== origin, 403),
];

function parseBody(body: string | null): SiteEvent | null {
  return body === null ? null : parseSiteEvent(body);
}

function writeEvent(env: Env, event: SiteEvent | null): void {
  if (event !== null) {
    env.EVENTS.writeDataPoint({ indexes: [event.name], blobs: [event.name, event.path] });
  }
}

async function storeEvent({ request, env }: EventInput): Promise<Response> {
  const event = parseBody(await readText(request, MAX_EVENT_BYTES));
  writeEvent(env, event);
  return respond(event === null ? 400 : 204);
}

const STORE: Route<EventInput> = { matches: () => true, respond: storeEvent };

/** Stores a site event the browser reported. Every answer depends on the request, so none is stored. */
export async function recordSiteEvent(
  request: Request,
  env: Env,
  origin: string,
): Promise<ClassedResponse> {
  return classed(await respondWith(REJECTIONS, STORE, { request, env, origin }), 'unstored');
}
