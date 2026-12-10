import {
  getDeckEmbedUrl,
  getDeckPath,
  getDeckThumbnailPath,
  getDeckUrlId,
  validateDecks,
  type Deck,
  type DeckLink,
  type DeckSource,
} from '../src/data/deck';
import {
  MAX_PDF_BYTES,
  MAX_THUMBNAIL_BYTES,
  generateUniqueUlid,
  isPdf,
  isPng,
  parseGoogleSlidesUrl,
  pdfFileName,
  pdfSizeError,
  publishedAtOfDate,
  validateEditFields,
  validateEntryFields,
  DECK_SOURCE_KINDS,
  type DeckEditField,
  type DeckEditFields,
  type DeckEntryField,
  type DeckSourceKind,
} from '../src/data/deck-entry';
import { DECKS_CACHE_TAG, type CachePurger } from './cache-policy';
import { loadDecks } from './decks';
import { SECURITY_HEADERS } from './security-headers';

/** What the registration API reads from the environment. */
export interface AdminEnv {
  DB: D1Database;
  FILES: R2Bucket;
}

export interface AdminDeps {
  /** The outbound `fetch`; tests replace it. */
  fetch: Fetcher;
  /** The purge of Workers Cache; tests replace it. */
  purgeCache: CachePurger;
}

type Fetcher = (url: string | URL, init?: RequestInit) => Promise<Response>;

// The fields of a request are a few hundred bytes next to the files.
const MAX_REQUEST_BYTES = MAX_PDF_BYTES + MAX_THUMBNAIL_BYTES + 64 * 1024;
const MAX_EDIT_REQUEST_BYTES = 64 * 1024;
const OUTBOUND_TIMEOUT_MS = 10_000;

/** A failure the form can show: the field it belongs to, and why. */
class EntryError extends Error {
  constructor(
    readonly field: DeckEntryField,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json' },
  });
}

function failure(errors: readonly { field: string; message: string }[], status: number): Response {
  return json({ errors }, status);
}

async function purgeAndRespond(
  deck: Deck,
  status: number,
  purgeCache: CachePurger,
): Promise<Response> {
  // The deck is saved whatever the purge reports; the form tells the owner when the public pages may still show the old list.
  const purge = await purgeCache([DECKS_CACHE_TAG]);
  if (!purge.success) {
    console.error('Purging the cached pages after saving a deck failed', purge.errors);
  }
  return json({ id: deck.id, path: getDeckPath(deck), cachePurged: purge.success }, status);
}

/** Reads the whole body, or `null` once it exceeds `maxBytes`, without reading the rest. */
async function readBytes(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (body) {
    for await (const chunk of body) {
      size += chunk.byteLength;
      if (size > maxBytes) {
        return null;
      }
      chunks.push(chunk);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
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

/** Downloads the thumbnail Google serves for a presentation: the `og:image` of its embed page. */
async function fetchSlidesThumbnail(
  source: DeckSource,
  fetcher: Fetcher,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string }> {
  const embedUrl = getDeckEmbedUrl(source);
  if (!embedUrl) {
    throw new Error('A PDF deck has no embed page.');
  }
  const unavailable = (reason: string) =>
    new EntryError('slidesUrl', `Could not get the thumbnail: ${reason}`, 502);
  const signal = AbortSignal.timeout(OUTBOUND_TIMEOUT_MS);
  let page: Response;
  try {
    page = await fetcher(embedUrl, { signal });
  } catch {
    throw unavailable('Google Slides did not answer.');
  }
  if (!page.ok) {
    throw unavailable(
      `Google Slides answered HTTP ${page.status}. Is the presentation shared by link?`,
    );
  }
  const ogImage = extractOgImageUrl(await page.text());
  if (!ogImage) {
    throw unavailable('the presentation page has no preview image. Is it shared by link?');
  }
  const imageUrl = new URL(toWideThumbnailUrl(ogImage));
  // The address comes from a response, so it is checked before the Worker fetches it.
  if (imageUrl.protocol !== 'https:' || !/(^|\.)googleusercontent\.com$/.test(imageUrl.hostname)) {
    throw unavailable('the preview image is not hosted by Google.');
  }
  let image: Response;
  try {
    // A redirect would lead to an address that was not checked, so it is not followed and counts as a failure.
    image = await fetcher(imageUrl, { signal, redirect: 'manual' });
  } catch {
    throw unavailable('the preview image did not download.');
  }
  const contentType = image.headers.get('Content-Type') ?? '';
  if (!image.ok || !contentType.startsWith('image/')) {
    throw unavailable(
      `the preview image answered HTTP ${image.status} (${contentType || 'no type'}).`,
    );
  }
  const bytes = await readBytes(image.body, MAX_THUMBNAIL_BYTES);
  if (bytes === null || bytes.byteLength === 0) {
    throw unavailable('the preview image is empty or too large.');
  }
  return { bytes, contentType };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

async function fileBytes(form: FormData, name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const value = form.get(name);
  return value instanceof File ? new Uint8Array(await value.arrayBuffer()) : null;
}

interface StoredFile {
  key: string;
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/** Registers a deck from the multipart form the `/admin` screen submits. */
export async function registerDeck(
  request: Request,
  env: AdminEnv,
  origin: string,
  deps: AdminDeps,
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...SECURITY_HEADERS, Allow: 'POST' } });
  }
  if (request.headers.get('Origin') !== origin) {
    return new Response(null, { status: 403, headers: SECURITY_HEADERS });
  }
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) {
    return failure([{ field: 'form', message: 'Send the form as multipart/form-data.' }], 400);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(length) || length > MAX_REQUEST_BYTES) {
    return failure([{ field: 'form', message: 'The request is too large.' }], 413);
  }
  const body = await readBytes(request.body, MAX_REQUEST_BYTES);
  if (body === null) {
    return failure([{ field: 'form', message: 'The request is too large.' }], 413);
  }
  let form: FormData;
  try {
    form = await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
  } catch {
    return failure([{ field: 'form', message: 'The form could not be read.' }], 400);
  }

  const kind = text(form, 'kind');
  if (!(DECK_SOURCE_KINDS as readonly string[]).includes(kind)) {
    return failure([{ field: 'form', message: 'Choose Google Slides or PDF.' }], 400);
  }
  const fields = {
    title: text(form, 'title').trim(),
    slug: text(form, 'slug'),
    publishedDate: text(form, 'publishedDate'),
    kind: kind as DeckSourceKind,
    slidesUrl: text(form, 'slidesUrl').trim(),
  };
  const errors: Partial<Record<DeckEntryField, string>> = validateEntryFields(fields);

  const pdf = fields.kind === 'pdf' ? await fileBytes(form, 'pdf') : null;
  const thumbnail = fields.kind === 'pdf' ? await fileBytes(form, 'thumbnail') : null;
  if (fields.kind === 'pdf') {
    if (pdf === null) {
      errors.pdf = 'Choose a PDF file.';
    } else if (pdfSizeError(pdf.byteLength)) {
      errors.pdf = pdfSizeError(pdf.byteLength);
    } else if (!isPdf(pdf)) {
      errors.pdf = 'The file is not a PDF.';
    } else if (
      thumbnail === null ||
      !isPng(thumbnail) ||
      thumbnail.byteLength > MAX_THUMBNAIL_BYTES
    ) {
      errors.pdf = 'The first page of the PDF could not be turned into a thumbnail.';
    }
  }
  if (Object.keys(errors).length > 0) {
    return failure(
      Object.entries(errors).map(([field, message]) => ({
        field: field as DeckEntryField,
        message,
      })),
      400,
    );
  }

  const publishedAt = publishedAtOfDate(fields.publishedDate);
  if (publishedAt === null) {
    throw new Error('A validated date has a published time.');
  }
  let saved: Deck;
  try {
    const decks = await loadDecks(env.DB);
    const id = generateUniqueUlid(Date.parse(publishedAt), decks);
    const deck: Deck = {
      id,
      slug: fields.slug,
      title: fields.title,
      publishedAt,
      source: { kind: 'pdf', file: pdfFileName({ slug: fields.slug, id }) },
    };

    if (fields.kind === 'google-slides') {
      const parsed = parseGoogleSlidesUrl(fields.slidesUrl);
      if ('error' in parsed) {
        throw new EntryError('slidesUrl', parsed.error);
      }
      deck.source = parsed.source;
      const duplicate = decks.find(
        (entry) => JSON.stringify(entry.source) === JSON.stringify(deck.source),
      );
      if (duplicate) {
        throw new EntryError(
          'slidesUrl',
          `"${duplicate.title}" already uses this presentation.`,
          409,
        );
      }
    }
    const invalid = validateDecks([...decks, deck]);
    if (invalid.length > 0) {
      throw new EntryError('form', invalid.join(' '));
    }

    const thumbnailKey = getDeckThumbnailPath(deck).slice(1);
    const files: StoredFile[] =
      deck.source.kind === 'pdf' && pdf && thumbnail
        ? [
            { key: `pdf/${deck.source.file}`, bytes: pdf, contentType: 'application/pdf' },
            { key: thumbnailKey, bytes: thumbnail, contentType: 'image/png' },
          ]
        : [{ key: thumbnailKey, ...(await fetchSlidesThumbnail(deck.source, deps.fetch)) }];
    await insertDeck(env, deck, files);
    saved = deck;
  } catch (error) {
    if (error instanceof EntryError) {
      return failure([{ field: error.field, message: error.message }], error.status);
    }
    console.error('Registering a deck failed', error);
    return failure([{ field: 'form', message: 'The deck could not be saved. Try again.' }], 500);
  }
  return purgeAndRespond(saved, 201, deps.purgeCache);
}

/** Updates a deck's editable metadata (`title`, `slug`, `publishedDate`, `description`, `links`, `recording`) from a JSON PUT request. */
export async function updateDeck(
  request: Request,
  env: Pick<AdminEnv, 'DB'>,
  origin: string,
  id: string,
  deps: Pick<AdminDeps, 'purgeCache'>,
): Promise<Response> {
  if (request.method !== 'PUT') {
    return new Response(null, { status: 405, headers: { ...SECURITY_HEADERS, Allow: 'PUT' } });
  }
  if (request.headers.get('Origin') !== origin) {
    return new Response(null, { status: 403, headers: SECURITY_HEADERS });
  }
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return failure([{ field: 'form', message: 'Send the update as JSON.' }], 400);
  }
  const lengthHeader = request.headers.get('Content-Length');
  if (lengthHeader !== null) {
    const length = Number(lengthHeader);
    if (!Number.isFinite(length) || length > MAX_EDIT_REQUEST_BYTES) {
      return failure([{ field: 'form', message: 'The request is too large.' }], 413);
    }
  }
  const body = await readBytes(request.body, MAX_EDIT_REQUEST_BYTES);
  if (body === null) {
    return failure([{ field: 'form', message: 'The request is too large.' }], 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return failure([{ field: 'form', message: 'The request body must be valid JSON.' }], 400);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return failure([{ field: 'form', message: 'Send a JSON object.' }], 400);
  }
  const raw = parsed as {
    title?: unknown;
    slug?: unknown;
    publishedDate?: unknown;
    description?: unknown;
    links?: unknown;
    recording?: unknown;
  };

  const decks = await loadDecks(env.DB);
  const existing = decks.find((entry) => entry.id === id);
  if (!existing) {
    return failure([{ field: 'form', message: 'Deck not found.' }], 404);
  }

  if (
    raw.description !== undefined &&
    raw.description !== null &&
    typeof raw.description !== 'string'
  ) {
    return failure([{ field: 'description', message: 'Description must be text.' }], 400);
  }
  if (raw.links !== undefined && raw.links !== null && !Array.isArray(raw.links)) {
    return failure([{ field: 'links', message: 'Links must be a list.' }], 400);
  }
  if (raw.recording !== undefined && raw.recording !== null && typeof raw.recording !== 'string') {
    return failure([{ field: 'recording', message: 'Recording must be a URL.' }], 400);
  }
  const rawLinks: unknown[] = Array.isArray(raw.links) ? raw.links : [];
  const links: DeckLink[] = [];
  for (const [index, item] of rawLinks.entries()) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return failure(
        [
          {
            field: `links.${index}.title` as DeckEditField,
            message: 'Each link must have a title and URL.',
          },
        ],
        400,
      );
    }
    const entry = item as { title?: unknown; url?: unknown };
    links.push({
      title: typeof entry.title === 'string' ? entry.title.trim() : '',
      url: typeof entry.url === 'string' ? entry.url.trim() : '',
    });
  }

  const fields: DeckEditFields = {
    title: typeof raw.title === 'string' ? raw.title.trim() : '',
    slug: typeof raw.slug === 'string' ? raw.slug : '',
    publishedDate: typeof raw.publishedDate === 'string' ? raw.publishedDate : '',
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    links,
    recording: typeof raw.recording === 'string' ? raw.recording.trim() : '',
  };
  const errors = validateEditFields(fields);
  if (errors.length > 0) {
    return failure(errors, 400);
  }

  const publishedAt = publishedAtOfDate(fields.publishedDate);
  if (publishedAt === null) {
    throw new Error('A validated date has a published time.');
  }
  const updated: Deck = {
    id: existing.id,
    slug: fields.slug,
    title: fields.title,
    publishedAt,
    source: existing.source,
    ...(fields.description.length > 0 ? { description: fields.description } : {}),
    ...(fields.links.length > 0 ? { links: [...fields.links] } : {}),
    ...(fields.recording.length > 0 ? { recording: fields.recording } : {}),
  };
  const invalid = validateDecks(decks.map((entry) => (entry.id === id ? updated : entry)));
  if (invalid.length > 0) {
    return failure([{ field: 'form', message: invalid.join(' ') }], 400);
  }

  try {
    await env.DB.prepare(
      'UPDATE decks SET slug = ?, title = ?, published_at = ?, description = ?, links = ?, recording_url = ? WHERE id = ?',
    )
      .bind(
        updated.slug,
        updated.title,
        updated.publishedAt,
        updated.description ?? null,
        updated.links ? JSON.stringify(updated.links) : null,
        updated.recording ?? null,
        updated.id,
      )
      .run();
  } catch (error) {
    console.error('Updating a deck failed', error);
    return failure([{ field: 'form', message: 'The deck could not be saved. Try again.' }], 500);
  }

  return purgeAndRespond(updated, 200, deps.purgeCache);
}

/** Purges every cached response built from the decks, for a change made outside the form, such as a row removed in D1. */
export async function purgeDecksCache(
  request: Request,
  origin: string,
  purgeCache: CachePurger,
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { ...SECURITY_HEADERS, Allow: 'POST' } });
  }
  if (request.headers.get('Origin') !== origin) {
    return new Response(null, { status: 403, headers: SECURITY_HEADERS });
  }
  const purge = await purgeCache([DECKS_CACHE_TAG]);
  if (!purge.success) {
    console.error('Purging the cached pages failed', purge.errors);
    return json({ purged: false, errors: purge.errors }, 502);
  }
  return json({ purged: true }, 200);
}

/** Puts the files into R2, then the row into D1. A failure after the first file removes what was stored. */
async function insertDeck(env: AdminEnv, deck: Deck, files: readonly StoredFile[]): Promise<void> {
  const put: string[] = [];
  try {
    for (const file of files) {
      await env.FILES.put(file.key, file.bytes, {
        httpMetadata: { contentType: file.contentType },
      });
      put.push(file.key);
    }
    await env.DB.prepare(
      'INSERT INTO decks (id, url_id, slug, title, published_at, source, description, links) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)',
    )
      .bind(
        deck.id,
        getDeckUrlId(deck),
        deck.slug,
        deck.title,
        deck.publishedAt,
        JSON.stringify(deck.source),
      )
      .run();
  } catch (error) {
    await Promise.allSettled(put.map((key) => env.FILES.delete(key)));
    throw error;
  }
}
