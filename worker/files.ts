import { SECURITY_HEADERS } from './security-headers';
import type { Timings } from './timings';

const FILE_PREFIXES = ['/pdf/', '/thumbnails/'];
// What public/_headers gave these paths when they were static files.
export const FILE_CACHE_CONTROL = 'public, max-age=86400';

/** The edge cache of the data centre (`caches.default`) that answers file requests before R2. */
export type FileCache = Pick<Cache, 'match' | 'put'>;

/** What serving a file needs besides the request: R2, the edge cache and the request's `waitUntil`. */
export interface FileSource {
  bucket: R2Bucket;
  cache: FileCache;
  waitUntil: (promise: Promise<unknown>) => void;
}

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
 * Serves a file from the edge cache, or from R2 on a miss, with its ETag, conditional requests (304) and byte ranges (206).
 * The cache answers ranges and conditionals of a stored file itself; a miss stores the file only when R2 sent all of it
 * to a GET, because the cache refuses a 206 and a 304 or HEAD answer has no body. The stored file carries no security
 * headers, so every answer gets those of the running deploy.
 * Returns `null` when no such object exists, so the caller can answer 404.
 */
export async function serveFile(
  request: Request,
  source: FileSource,
  timings: Timings,
): Promise<Response | null> {
  const key = fileKey(new URL(request.url).pathname);
  if (key === null) {
    return null;
  }
  const cached = await timings.measure('cache', () =>
    source.cache.match(request, { ignoreMethod: true }),
  );
  const file = cached ?? (await readObject(request, source.bucket, key, timings));
  if (file === null) {
    return null;
  }
  if (!cached && request.method === 'GET' && file.status === 200) {
    source.waitUntil(source.cache.put(request.url, file.clone()));
  }

  const headers = new Headers(file.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  if (request.method === 'HEAD') {
    await file.body?.cancel();
    return new Response(null, { status: file.status, headers });
  }
  return new Response(file.body, { status: file.status, headers });
}

/** The object as R2 answers the request's conditional and range headers, without security headers. */
async function readObject(
  request: Request,
  bucket: R2Bucket,
  key: string,
  timings: Timings,
): Promise<Response | null> {
  const object = await timings.measure('r2', () =>
    bucket.get(key, { onlyIf: request.headers, range: request.headers }),
  );
  if (object === null) {
    return null;
  }

  const headers = new Headers();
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
  return new Response(object.body, { status: partial ? 206 : 200, headers });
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
