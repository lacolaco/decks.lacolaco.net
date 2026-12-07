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

/** Parses a request body from the browser; `null` for anything that is not a site event. */
export function parseSiteEvent(body: string): SiteEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { name, path } = value as Record<string, unknown>;
  if (
    typeof name !== 'string' ||
    !(SITE_EVENT_NAMES as readonly string[]).includes(name) ||
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.length > MAX_PATH_LENGTH
  ) {
    return null;
  }
  return { name: name as SiteEventName, path };
}
