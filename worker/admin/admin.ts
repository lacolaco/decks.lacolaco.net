import { getDeckPath, validateDecks, type Deck, type DeckSource } from '../../src/data/deck/deck';
import {
  generateUniqueUlid,
  parseGoogleSlidesUrl,
  pdfFileName,
  type DeckSourceKind,
  type GoogleSlidesUrlParse,
} from '../../src/data/deck-entry/deck-entry';
import { editedDeck, editFields, readEditBody } from './forms/admin-edit';
import { readEntry, type Entry, type Upload } from './forms/admin-entry';
import {
  answering,
  assertAllowedRequest,
  fieldRejection,
  guardingSave,
  json,
  responseRejection,
} from './admin-http';
import { fetchSlidesThumbnail, type Fetcher } from './admin-thumbnail';
import { DECKS_CACHE_TAG, type CachePurger } from '../headers/cache-policy';
import type { DeckFiles, DeckStore } from '../storage/deck-store';

export interface AdminDeps {
  /** The outbound `fetch`; tests replace it. */
  fetch: Fetcher;
  /** The purge of Workers Cache; tests replace it. */
  purgeCache: CachePurger;
}

type Bytes = Uint8Array<ArrayBuffer>;

type PurgeErrors = CachePurgeResult['errors'];
type SourceOf = (entry: Entry, id: string, decks: readonly Deck[]) => DeckSource;
type FilesOf = (deck: Deck, upload: Upload, fetcher: Fetcher) => Promise<DeckFiles>;

function logPurgeFailure(success: boolean, errors: PurgeErrors): void {
  if (!success) {
    console.error('Purging the cached pages after saving a deck failed', errors);
  }
}

/** The deck is saved whatever the purge reports; the form tells the owner when the public pages may still show the old list. */
async function purged(purgeCache: CachePurger): Promise<boolean> {
  const { success, errors } = await purgeCache([DECKS_CACHE_TAG]);
  logPurgeFailure(success, errors);
  return success;
}

function savedBody(deck: Deck) {
  const { id } = deck;
  return { id, path: getDeckPath(deck) };
}

function assertConsistent(invalid: readonly string[]): void {
  if (invalid.length > 0) {
    throw fieldRejection('form', invalid.join(' '), 400);
  }
}

function duplicateOf(decks: readonly Deck[], source: DeckSource): Deck | undefined {
  return decks.find((entry) => JSON.stringify(entry.source) === JSON.stringify(source));
}

function assertUnused(duplicate: Deck | undefined): void {
  if (duplicate) {
    throw fieldRejection('slidesUrl', `"${duplicate.title}" already uses this presentation.`, 409);
  }
}

function assertParsed(parsed: GoogleSlidesUrlParse): asserts parsed is { source: DeckSource } {
  if ('error' in parsed) {
    throw fieldRejection('slidesUrl', parsed.error, 400);
  }
}

function unusedSource({ source }: { source: DeckSource }, decks: readonly Deck[]): DeckSource {
  assertUnused(duplicateOf(decks, source));
  return source;
}

function slidesSourceOf(
  { fields: { slidesUrl } }: Entry,
  _id: string,
  decks: readonly Deck[],
): DeckSource {
  const parsed = parseGoogleSlidesUrl(slidesUrl);
  assertParsed(parsed);
  return unusedSource(parsed, decks);
}

const SOURCES: Record<DeckSourceKind, SourceOf> = {
  pdf: ({ fields: { slug } }, id) => ({ kind: 'pdf', file: pdfFileName({ slug, id }) }),
  'google-slides': slidesSourceOf,
};

function newDeck(entry: Entry, decks: readonly Deck[]): Deck {
  const { fields, publishedAt } = entry;
  const { slug, title, kind } = fields;
  const id = generateUniqueUlid(Date.parse(publishedAt), decks);
  return { id, slug, title, publishedAt, source: SOURCES[kind](entry, id, decks) };
}

function assertConsistentWith(decks: readonly Deck[], deck: Deck): void {
  assertConsistent(validateDecks([...decks, deck]));
}

interface PdfUpload {
  pdf: Bytes;
  thumbnail: Bytes;
}

function assertPdfUpload(upload: Upload): asserts upload is PdfUpload {
  if (upload.pdf === null || upload.thumbnail === null) {
    throw new Error('A validated PDF deck has its files.');
  }
}

function pdfDeckFiles({ pdf, thumbnail }: PdfUpload): DeckFiles {
  return { pdf, thumbnail: { bytes: thumbnail, contentType: 'image/png' } };
}

function pdfFiles(_deck: Deck, upload: Upload): Promise<DeckFiles> {
  assertPdfUpload(upload);
  return Promise.resolve(pdfDeckFiles(upload));
}

async function slidesFiles(
  { source }: Deck,
  _upload: Upload,
  fetcher: Fetcher,
): Promise<DeckFiles> {
  return { thumbnail: await fetchSlidesThumbnail(source, fetcher) };
}

const FILES: Record<DeckSource['kind'], FilesOf> = {
  pdf: pdfFiles,
  'google-slides': slidesFiles,
  'google-slides-published': slidesFiles,
};

function filesOf(deck: Deck, { upload }: Entry, fetcher: Fetcher): Promise<DeckFiles> {
  const {
    source: { kind },
  } = deck;
  return FILES[kind](deck, upload, fetcher);
}

function checkedNewDeck(entry: Entry, decks: readonly Deck[]): Deck {
  const deck = newDeck(entry, decks);
  assertConsistentWith(decks, deck);
  return deck;
}

async function createDeck(store: DeckStore, entry: Entry, fetcher: Fetcher): Promise<Deck> {
  const deck = checkedNewDeck(entry, await store.readAll());
  await store.insert(deck, await filesOf(deck, entry, fetcher));
  return deck;
}

function saveDeck(store: DeckStore, entry: Entry, fetcher: Fetcher): Promise<Deck> {
  return guardingSave(() => createDeck(store, entry, fetcher), 'Registering a deck failed');
}

async function register(
  request: Request,
  store: DeckStore,
  origin: string,
  deps: AdminDeps,
): Promise<Response> {
  assertAllowedRequest(request, 'POST', origin);
  const entry = await readEntry(request);
  const deck = await saveDeck(store, entry, deps.fetch);
  return json({ ...savedBody(deck), cachePurged: await purged(deps.purgeCache) }, 201);
}

/** Registers a deck from the multipart form the `/admin` screen submits. */
export function registerDeck(
  request: Request,
  store: DeckStore,
  origin: string,
  deps: AdminDeps,
): Promise<Response> {
  return answering(() => register(request, store, origin, deps));
}

function assertFound(deck: Deck | undefined): asserts deck is Deck {
  if (deck === undefined) {
    throw fieldRejection('form', 'Deck not found.', 404);
  }
}

function existingDeck(decks: readonly Deck[], id: string): Deck {
  const existing = decks.find((entry) => entry.id === id);
  assertFound(existing);
  return existing;
}

function withReplaced(decks: readonly Deck[], updated: Deck): Deck[] {
  return decks.map((entry) => (entry.id === updated.id ? updated : entry));
}

async function applyEdit(
  store: DeckStore,
  id: string,
  body: Parameters<typeof editFields>[0],
): Promise<Deck> {
  const decks = await store.readAll();
  const updated = editedDeck(existingDeck(decks, id), editFields(body));
  assertConsistent(validateDecks(withReplaced(decks, updated)));
  await guardingSave(() => store.update(updated), 'Updating a deck failed');
  return updated;
}

async function update(
  request: Request,
  store: DeckStore,
  origin: string,
  id: string,
  deps: Pick<AdminDeps, 'purgeCache'>,
): Promise<Response> {
  assertAllowedRequest(request, 'PUT', origin);
  const body = await readEditBody(request);
  const deck = await applyEdit(store, id, body);
  return json({ ...savedBody(deck), deck, cachePurged: await purged(deps.purgeCache) }, 200);
}

/** Updates a deck's editable metadata (`title`, `slug`, `publishedDate`, `description`, `links`, `recording`) from a JSON PUT request, and answers the deck as stored. */
export function updateDeck(
  request: Request,
  store: DeckStore,
  origin: string,
  id: string,
  deps: Pick<AdminDeps, 'purgeCache'>,
): Promise<Response> {
  return answering(() => update(request, store, origin, id, deps));
}

function assertPurged(success: boolean, errors: PurgeErrors): void {
  if (!success) {
    console.error('Purging the cached pages failed', errors);
    throw responseRejection(json({ purged: false, errors }, 502));
  }
}

async function purge(request: Request, origin: string, purgeCache: CachePurger): Promise<Response> {
  assertAllowedRequest(request, 'POST', origin);
  const { success, errors } = await purgeCache([DECKS_CACHE_TAG]);
  assertPurged(success, errors);
  return json({ purged: true }, 200);
}

/** Purges every cached response built from the decks, for a change made outside the form, such as a row removed in D1. */
export function purgeDecksCache(
  request: Request,
  origin: string,
  purgeCache: CachePurger,
): Promise<Response> {
  return answering(() => purge(request, origin, purgeCache));
}
