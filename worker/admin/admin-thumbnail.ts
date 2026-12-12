import { getDeckEmbedUrl, type DeckSource } from '../../src/data/deck/deck';
import { MAX_THUMBNAIL_BYTES } from '../../src/data/deck-entry/deck-entry';
import { contentTypeOf, fieldRejection, readBytes } from './admin-http';

type FetchUrl = string | URL;

export type Fetcher = (url: FetchUrl, init?: RequestInit) => Promise<Response>;

export interface Thumbnail {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

const OUTBOUND_TIMEOUT_MS = 10_000;

function unavailable(reason: string): Error {
  return fieldRejection('slidesUrl', `Could not get the thumbnail: ${reason}`, 502);
}

function imageTooLarge(): Error {
  return unavailable('the preview image is empty or too large.');
}

function extractOgImageUrl(html: string): string | null {
  const match =
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html);
  return match ? match[1].replace(/&amp;/g, '&') : null;
}

function toWideThumbnailUrl(ogImageUrl: string): string {
  return ogImageUrl.replace(/=w\d+-h\d+(?:-[a-z]+)?$/i, '=w960');
}

function assertEmbedPage(embedUrl: string | null): asserts embedUrl is string {
  if (!embedUrl) {
    throw new Error('A PDF deck has no embed page.');
  }
}

function embedUrlOf(source: DeckSource): string {
  const embedUrl = getDeckEmbedUrl(source);
  assertEmbedPage(embedUrl);
  return embedUrl;
}

async function fetchOrUnavailable(
  fetcher: Fetcher,
  url: FetchUrl,
  init: RequestInit,
  reason: string,
): Promise<Response> {
  try {
    return await fetcher(url, init);
  } catch {
    throw unavailable(reason);
  }
}

function assertPageAnswered(ok: boolean, status: number): void {
  if (!ok) {
    throw unavailable(`Google Slides answered HTTP ${status}. Is the presentation shared by link?`);
  }
}

function fetchEmbedPage(
  embedUrl: string,
  fetcher: Fetcher,
  signal: AbortSignal,
): Promise<Response> {
  return fetchOrUnavailable(fetcher, embedUrl, { signal }, 'Google Slides did not answer.');
}

async function fetchEmbedHtml(
  embedUrl: string,
  fetcher: Fetcher,
  signal: AbortSignal,
): Promise<string> {
  const page = await fetchEmbedPage(embedUrl, fetcher, signal);
  const { ok, status } = page;
  assertPageAnswered(ok, status);
  return page.text();
}

function assertOgImage(ogImage: string | null): asserts ogImage is string {
  if (!ogImage) {
    throw unavailable('the presentation page has no preview image. Is it shared by link?');
  }
}

function ogImageOf(html: string): string {
  const ogImage = extractOgImageUrl(html);
  assertOgImage(ogImage);
  return ogImage;
}

function assertGoogleHosted({ protocol, hostname }: URL): void {
  if (protocol !== 'https:' || !/(^|\.)googleusercontent\.com$/.test(hostname)) {
    throw unavailable('the preview image is not hosted by Google.');
  }
}

/** The address comes from a response, so it is checked before the Worker fetches it. */
function googleImageUrl(ogImage: string): URL {
  const imageUrl = new URL(toWideThumbnailUrl(ogImage));
  assertGoogleHosted(imageUrl);
  return imageUrl;
}

/** A redirect would lead to an address that was not checked, so it is not followed and counts as a failure. */
function downloadImage(imageUrl: URL, fetcher: Fetcher, signal: AbortSignal): Promise<Response> {
  const init: RequestInit = { signal, redirect: 'manual' };
  return fetchOrUnavailable(fetcher, imageUrl, init, 'the preview image did not download.');
}

function assertImage({ ok, status }: Response, contentType: string): void {
  if (!ok || !contentType.startsWith('image/')) {
    throw unavailable(`the preview image answered HTTP ${status} (${contentType || 'no type'}).`);
  }
}

function assertNotEmpty({ byteLength }: Uint8Array): void {
  if (byteLength === 0) {
    throw imageTooLarge();
  }
}

async function readImageBytes({ body }: Response): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await readBytes(body, MAX_THUMBNAIL_BYTES, imageTooLarge);
  assertNotEmpty(bytes);
  return bytes;
}

async function readImage(image: Response): Promise<Thumbnail> {
  const contentType = contentTypeOf(image);
  assertImage(image, contentType);
  return { bytes: await readImageBytes(image), contentType };
}

/** Downloads the thumbnail Google serves for a presentation: the `og:image` of its embed page. */
export async function fetchSlidesThumbnail(
  source: DeckSource,
  fetcher: Fetcher,
): Promise<Thumbnail> {
  const embedUrl = embedUrlOf(source);
  const signal = AbortSignal.timeout(OUTBOUND_TIMEOUT_MS);
  const ogImage = ogImageOf(await fetchEmbedHtml(embedUrl, fetcher, signal));
  const image = await downloadImage(googleImageUrl(ogImage), fetcher, signal);
  return readImage(image);
}
