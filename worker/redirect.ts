export interface RedirectResult {
  status: 308;
  location: string;
}

const SINGLE_SEGMENT_PATH_PATTERN = /^\/([^/]+)\/?$/;
const URL_ID_PATTERN = /^[0-9a-z]{8}$/i;
const SLUG_WITH_ID_PATTERN = /^.+-([0-9a-z]{8})$/i;

function toUrlId(id: string): string {
  return id.toLowerCase();
}

function idOfSlug(segment: string): string | null {
  const slugMatch = SLUG_WITH_ID_PATTERN.exec(segment);
  return slugMatch === null ? null : toUrlId(slugMatch[1]);
}

function idOfSegment(segment: string): string | null {
  return URL_ID_PATTERN.test(segment) ? toUrlId(segment) : idOfSlug(segment);
}

export function extractDeckUrlId(pathname: string): string | null {
  const pathMatch = SINGLE_SEGMENT_PATH_PATTERN.exec(pathname);
  return pathMatch === null ? null : idOfSegment(pathMatch[1]);
}

function readRoute(routesById: Readonly<Record<string, string>>, urlId: string): string {
  return routesById[urlId];
}

function targetOf(routesById: Readonly<Record<string, string>>, urlId: string | null) {
  return urlId !== null && Object.hasOwn(routesById, urlId) ? readRoute(routesById, urlId) : null;
}

export function resolveDeckRedirect(
  pathname: string,
  routesById: Readonly<Record<string, string>>,
): RedirectResult | null {
  const targetPath = targetOf(routesById, extractDeckUrlId(pathname));
  return targetPath === null || targetPath === pathname
    ? null
    : { status: 308, location: targetPath };
}
