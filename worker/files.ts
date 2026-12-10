import { setHeaders } from './headers';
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

/** The R2 object key of the file the request asks for, or `null` when its path is not valid UTF-8 percent-encoding. */
function requestFileKey(request: Request): string | null {
  return fileKey(new URL(request.url).pathname);
}

/**
 * Serves a file from the edge cache, or from R2 on a miss, with its ETag, conditional requests (304) and byte ranges (206).
 * The cache answers ranges and conditionals of a stored file itself; a miss stores the file only when R2 sent all of it
 * to a GET, because the cache refuses a 206 and a 304 or HEAD answer has no body. The stored file carries no security
 * headers, so every answer gets those of the running deploy.
 * Returns `null` when no such object exists, so the caller can answer 404.
 */
export function serveFile(
  request: Request,
  source: FileSource,
  timings: Timings,
): Promise<Response | null> {
  return lookupOf(requestFileKey(request)).serve(request, source, timings);
}

/** A file the request may name: one with an R2 key, or none when the path has no key. */
interface FileLookup {
  serve: (request: Request, source: FileSource, timings: Timings) => Promise<Response | null>;
}

const NO_FILE: FileLookup = { serve: () => Promise.resolve(null) };

function keyedFile(key: string): FileLookup {
  return { serve: (request, source, timings) => serveKey(request, source, timings, key) };
}

function lookupOf(key: string | null): FileLookup {
  return key === null ? NO_FILE : keyedFile(key);
}

async function serveKey(
  request: Request,
  source: FileSource,
  timings: Timings,
  key: string,
): Promise<Response | null> {
  const cached = await matchCache(request, source, timings);
  const file = cached ?? (await readObject(request, source, timings, key));
  storeMiss(request, source, file, cached !== undefined);
  await discardHeadBody(request, file);
  return file === null ? null : secured(request, file);
}

function matchCache(
  request: Request,
  source: FileSource,
  timings: Timings,
): Promise<Response | undefined> {
  return timings.measure('cache', () => source.cache.match(request, { ignoreMethod: true }));
}

function storeMiss(
  request: Request,
  source: FileSource,
  file: Response | null,
  cached: boolean,
): void {
  if (file !== null && !cached && request.method === 'GET' && file.status === 200) {
    source.waitUntil(source.cache.put(request.url, file.clone()));
  }
}

// A HEAD answer sends no body, so the one read from the cache or R2 is released.
async function discardHeadBody(request: Request, file: Response | null): Promise<void> {
  if (file !== null && request.method === 'HEAD') {
    await file.body?.cancel();
  }
}

/** The file with the security headers of the running deploy, and without a body when the request is a HEAD. */
function secured(request: Request, file: Response): Response {
  const { status, body, headers } = file;
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: setHeaders(new Headers(headers), SECURITY_HEADERS),
  });
}

/** The object as R2 answers the request's conditional and range headers, without security headers. */
async function readObject(
  request: Request,
  source: FileSource,
  timings: Timings,
  key: string,
): Promise<Response | null> {
  const { bucket } = source;
  const object = await timings.measure('r2', () =>
    bucket.get(key, { onlyIf: request.headers, range: request.headers }),
  );
  return object === null ? null : objectResponse(object);
}

type StoredObject = R2Object | R2ObjectBody;

function objectResponse(object: StoredObject): Response {
  const headers = objectHeaders(object);
  return 'body' in object
    ? bodyResponse(object, headers)
    : new Response(null, { status: 304, headers });
}

function metadataHeaders(object: R2Object): Headers {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  return headers;
}

function objectHeaders(object: R2Object): Headers {
  const { httpEtag } = object;
  return setHeaders(metadataHeaders(object), {
    ETag: httpEtag,
    'Cache-Control': FILE_CACHE_CONTROL,
    'Accept-Ranges': 'bytes',
  });
}

function bodyResponse(object: R2ObjectBody, headers: Headers): Response {
  const { range, size, body } = object;
  const span = servedBytes(range, size);
  setHeaders(headers, spanHeaders(span, size));
  return new Response(body, { status: isPartial(span, size) ? 206 : 200, headers });
}

function isPartial(span: ByteSpan, size: number): boolean {
  return span.length !== size;
}

function spanHeaders(span: ByteSpan, size: number): Record<string, string> {
  const { start, length } = span;
  const range: Record<string, string> = isPartial(span, size)
    ? { 'Content-Range': contentRange(start, length, size) }
    : {};
  return { ...range, 'Content-Length': String(length) };
}

function contentRange(start: number, length: number, size: number): string {
  return `bytes ${start}-${start + length - 1}/${size}`;
}

interface ByteSpan {
  start: number;
  length: number;
}

type R2RangeRequest = { offset?: number; length?: number; suffix?: number } | undefined;

/** The byte span R2 returned for the requested range, or the whole object when no range applied. */
function servedBytes(range: R2RangeRequest, size: number): ByteSpan {
  const { offset, length, suffix } = range ?? {};
  return suffix === undefined ? forwardBytes(offset, length, size) : suffixBytes(suffix, size);
}

function suffixBytes(suffix: number, size: number): ByteSpan {
  const length = Math.min(suffix, size);
  return { start: size - length, length };
}

function forwardBytes(
  offset: number | undefined,
  length: number | undefined,
  size: number,
): ByteSpan {
  const start = offset ?? 0;
  return { start, length: Math.min(length ?? size - start, size - start) };
}
