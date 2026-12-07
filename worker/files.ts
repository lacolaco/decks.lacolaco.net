import { SECURITY_HEADERS } from './security-headers';
import type { Timings } from './timings';

const FILE_PREFIXES = ['/pdf/', '/thumbnails/'];
// What public/_headers gave these paths when they were static files.
const FILE_CACHE_CONTROL = 'public, max-age=86400';

export function isFilePath(pathname: string): boolean {
  return FILE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** The R2 object key of a file URL, or `null` when the path is not valid UTF-8 percent-encoding. */
export function fileKey(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname.slice(1));
  } catch {
    return null;
  }
}

/**
 * Serves a file from R2 with its ETag, conditional requests (304) and byte ranges (206).
 * Returns `null` when no such object exists, so the caller can answer 404.
 */
export async function serveFile(
  request: Request,
  bucket: R2Bucket,
  timings: Timings,
): Promise<Response | null> {
  const key = fileKey(new URL(request.url).pathname);
  if (key === null) {
    return null;
  }
  const object = await timings.measure('r2', () =>
    bucket.get(key, { onlyIf: request.headers, range: request.headers }),
  );
  if (object === null) {
    return null;
  }

  const headers = new Headers(SECURITY_HEADERS);
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Cache-Control', FILE_CACHE_CONTROL);
  headers.set('Accept-Ranges', 'bytes');

  if (!('body' in object)) {
    return new Response(null, { status: 304, headers });
  }

  const bytes = servedBytes(object.range, object.size);
  const partial = bytes.length !== object.size;
  if (partial) {
    headers.set(
      'Content-Range',
      `bytes ${bytes.start}-${bytes.start + bytes.length - 1}/${object.size}`,
    );
  }
  headers.set('Content-Length', String(bytes.length));
  const status = partial ? 206 : 200;
  if (request.method === 'HEAD') {
    await object.body.cancel();
    return new Response(null, { status, headers });
  }
  return new Response(object.body, { status, headers });
}

/** The byte span R2 returned for the requested range, or the whole object when no range applied. */
function servedBytes(
  range: { offset?: number; length?: number; suffix?: number } | undefined,
  size: number,
): { start: number; length: number } {
  const { offset, length, suffix } = range ?? {};
  if (suffix !== undefined) {
    const suffixLength = Math.min(suffix, size);
    return { start: size - suffixLength, length: suffixLength };
  }
  const start = offset ?? 0;
  return { start, length: Math.min(length ?? size - start, size - start) };
}
