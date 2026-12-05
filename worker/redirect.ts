export interface RedirectResult {
  status: 308;
  location: string;
}

const SINGLE_SEGMENT_PATH_PATTERN = /^\/([^/]+)\/?$/;
const URL_ID_PATTERN = /^[0-9a-z]{8}$/i;
const SLUG_WITH_ID_PATTERN = /^.+-([0-9a-z]{8})$/i;

export function extractDeckUrlId(pathname: string): string | null {
  const pathMatch = SINGLE_SEGMENT_PATH_PATTERN.exec(pathname);
  if (!pathMatch) {
    return null;
  }

  const segment = pathMatch[1];
  if (URL_ID_PATTERN.test(segment)) {
    return segment.toLowerCase();
  }

  const slugMatch = SLUG_WITH_ID_PATTERN.exec(segment);
  if (slugMatch) {
    return slugMatch[1].toLowerCase();
  }

  return null;
}

export function resolveDeckRedirect(
  pathname: string,
  routesById: Readonly<Record<string, string>>,
): RedirectResult | null {
  const urlId = extractDeckUrlId(pathname);
  if (!urlId || !Object.hasOwn(routesById, urlId)) {
    return null;
  }

  const targetPath = routesById[urlId];
  if (pathname === targetPath) {
    return null;
  }

  return {
    status: 308,
    location: targetPath,
  };
}
