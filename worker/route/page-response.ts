import type { Deck } from '../../src/data/deck/deck';
import { setHeaders } from '../headers/headers';
import type { RenderPage } from './route-input';
import { SECURITY_HEADERS } from '../headers/security-headers';

const NOT_FOUND_PATH = '/404';

/** A weak validator of a rendered page, so a revisit that got the same HTML is answered with 304. */
async function htmlEtag(html: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', html));
  return `W/"${Array.from(digest.subarray(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')}"`;
}

function matchesEtag(request: Request, etag: string): boolean {
  const candidates = request.headers.get('If-None-Match')?.split(',') ?? [];
  return candidates.some((candidate) => candidate.trim() === etag);
}

function isNotModified(request: Request, status: number, etag: string): boolean {
  return status === 200 && matchesEtag(request, etag);
}

function bodyFor(request: Request, html: ArrayBuffer): ArrayBuffer | null {
  return request.method === 'HEAD' ? null : html;
}

function conditionalResponse(
  request: Request,
  html: ArrayBuffer,
  status: number,
  headers: Headers,
  etag: string,
): Response {
  return isNotModified(request, status, etag)
    ? new Response(null, { status: 304, headers })
    : new Response(bodyFor(request, html), { status, headers });
}

async function statusPageResponse(
  page: Response,
  request: Request,
  status: number,
): Promise<Response> {
  const html = await page.arrayBuffer();
  const etag = await htmlEtag(html);
  const headers = setHeaders(new Headers(page.headers), { ...SECURITY_HEADERS, ETag: etag });
  return conditionalResponse(request, html, status, headers, etag);
}

/** The application's response with the headers every page of this site carries. */
export function pageResponse(page: Response, request: Request): Promise<Response> {
  const { status } = page;
  return statusPageResponse(page, request, status);
}

function notFoundRequest(request: Request): Request {
  return new Request(new URL(NOT_FOUND_PATH, request.url), { headers: request.headers });
}

function assertPage(page: Response | null): asserts page is Response {
  if (!page) {
    throw new Error(`The application has no ${NOT_FOUND_PATH} route.`);
  }
}

/**
 * The application's not-found page, answered with status 404. It is rendered per request like every other page,
 * because the browser that hydrates it needs the decks to route a later navigation.
 */
export async function notFound(
  request: Request,
  renderPage: RenderPage,
  decks: readonly Deck[],
): Promise<Response> {
  const page = await renderPage(notFoundRequest(request), { decks });
  assertPage(page);
  return statusPageResponse(page, request, 404);
}

export function isReadMethod(method: string): boolean {
  return method === 'GET' || method === 'HEAD';
}

/** The request a page is rendered for: the application routes GET only, so a HEAD request is rendered as a GET. */
export function renderableRequest(request: Request): Request {
  const { method } = request;
  return method === 'HEAD' ? new Request(request, { method: 'GET' }) : request;
}
