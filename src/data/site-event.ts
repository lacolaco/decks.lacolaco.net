/** Where the browser reports site events; the Worker stores them in Analytics Engine. */
export const SITE_EVENTS_PATH = '/api/events';

export const SITE_EVENT_NAMES = ['page_view', 'pdf_download'] as const;
export type SiteEventName = (typeof SITE_EVENT_NAMES)[number];

/** `path` is the page the event happened on. No visitor identifier is collected. */
export interface SiteEvent {
  name: SiteEventName;
  path: string;
}

const MAX_PATH_LENGTH = 200;

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isSiteEventName = (name: unknown): name is SiteEventName =>
  typeof name === 'string' && (SITE_EVENT_NAMES as readonly string[]).includes(name);

const isEventPath = (path: unknown): path is string =>
  typeof path === 'string' && path.startsWith('/') && path.length <= MAX_PATH_LENGTH;

const fromRecord = ({ name, path }: Record<string, unknown>): SiteEvent | null =>
  isSiteEventName(name) && isEventPath(path) ? { name, path } : null;

/** Parses a request body from the browser; `null` for anything that is not a site event. */
export function parseSiteEvent(body: string): SiteEvent | null {
  const value = parseJson(body);
  return isRecord(value) ? fromRecord(value) : null;
}
