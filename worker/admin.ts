import {
  getDeckPath,
  getDeckThumbnailPath,
  getDeckUrlId,
  validateDecks,
  type Deck,
  type DeckSource,
} from '../src/data/deck';
import {
  generateUniqueUlid,
  parseGoogleSlidesUrl,
  pdfFileName,
  type DeckSourceKind,
  type GoogleSlidesUrlParse,
} from '../src/data/deck-entry';
import { editedDeck, editFields, readEditBody } from './admin-edit';
import { readEntry, type Entry, type Upload } from './admin-entry';
import {
  answering,
  assertAllowedRequest,
  fieldRejection,
  guardingSave,
  json,
  responseRejection,
} from './admin-http';
import { fetchSlidesThumbnail, type Fetcher } from './admin-thumbnail';
import { DECKS_CACHE_TAG, type CachePurger } from './cache-policy';
import { loadDecks } from './decks';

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

type Bytes = Uint8Array<ArrayBuffer>;

interface StoredFile {
  key: string;
  bytes: Bytes;
  contentType: string;
}

type PurgeErrors = CachePurgeResult['errors'];
type SourceOf = (entry: Entry, id: string, decks: readonly Deck[]) => DeckSource;
type FilesOf = (deck: Deck, upload: Upload, fetcher: Fetcher) => Promise<StoredFile[]>;

const INSERT_DECK_SQL =
  'INSERT INTO decks (id, url_id, slug, title, published_at, source, description, links) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)';
const UPDATE_DECK_SQL =
  'UPDATE decks SET slug = ?, title = ?, published_at = ?, description = ?, links = ?, recording_url = ? WHERE id = ?';

function logPurgeFailure(success: boolean, errors: PurgeErrors): void {
  if (!success) {
    console.error('Purging the cached pages after saving a deck failed', errors);
  }
}

/** The deck is saved whatever the purge reports; the form tells the owner when the public pages may still show the old list. */
async function purgeAndRespond(
  deck: Deck,
  status: number,
  purgeCache: CachePurger,
): Promise<Response> {
  const { id } = deck;
  const { success, errors } = await purgeCache([DECKS_CACHE_TAG]);
  logPurgeFailure(success, errors);
  return json({ id, path: getDeckPath(deck), cachePurged: success }, status);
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

function thumbnailKeyOf(deck: Deck): string {
  return getDeckThumbnailPath(deck).slice(1);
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

function storedPdfFiles(deck: Deck, { pdf, thumbnail }: PdfUpload): StoredFile[] {
  return [
    { key: `pdf/${pdfFileName(deck)}`, bytes: pdf, contentType: 'application/pdf' },
    { key: thumbnailKeyOf(deck), bytes: thumbnail, contentType: 'image/png' },
  ];
}

function pdfFiles(deck: Deck, upload: Upload): Promise<StoredFile[]> {
  assertPdfUpload(upload);
  return Promise.resolve(storedPdfFiles(deck, upload));
}

async function slidesFiles(deck: Deck, _upload: Upload, fetcher: Fetcher): Promise<StoredFile[]> {
  const { source } = deck;
  const thumbnail = await fetchSlidesThumbnail(source, fetcher);
  return [{ key: thumbnailKeyOf(deck), ...thumbnail }];
}

const FILES: Record<DeckSource['kind'], FilesOf> = {
  pdf: pdfFiles,
  'google-slides': slidesFiles,
  'google-slides-published': slidesFiles,
};

function filesOf(deck: Deck, upload: Upload, fetcher: Fetcher): Promise<StoredFile[]> {
  const {
    source: { kind },
  } = deck;
  return FILES[kind](deck, upload, fetcher);
}

/** Puts files into R2 and remembers which keys it wrote, so that a later failure can remove them. */
class StagedFiles {
  private readonly keys: string[] = [];

  constructor(private readonly bucket: R2Bucket) {}

  async putAll(files: readonly StoredFile[]): Promise<void> {
    for (const file of files) {
      await this.put(file);
    }
  }

  /** Runs `action`; when it fails, removes the files put so far and throws on. */
  async discardOnFailure(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      await this.discard();
      throw error;
    }
  }

  private async put({ key, bytes, contentType }: StoredFile): Promise<void> {
    await this.bucket.put(key, bytes, { httpMetadata: { contentType } });
    this.keys.push(key);
  }

  private discard(): Promise<unknown> {
    return Promise.allSettled(this.keys.map((key) => this.bucket.delete(key)));
  }
}

function insertValues(deck: Deck): unknown[] {
  const { id, slug, title, publishedAt, source } = deck;
  return [id, getDeckUrlId(deck), slug, title, publishedAt, JSON.stringify(source)];
}

function insertRow(db: D1Database, deck: Deck): Promise<unknown> {
  return db
    .prepare(INSERT_DECK_SQL)
    .bind(...insertValues(deck))
    .run();
}

/** Puts the files into R2, then the row into D1. A failure after the first file removes what was stored. */
async function insertDeck(env: AdminEnv, deck: Deck, files: readonly StoredFile[]): Promise<void> {
  const staged = new StagedFiles(env.FILES);
  await staged.discardOnFailure(async () => {
    await staged.putAll(files);
    await insertRow(env.DB, deck);
  });
}

async function storeDeck(
  env: AdminEnv,
  deck: Deck,
  { upload }: Entry,
  fetcher: Fetcher,
): Promise<Deck> {
  await insertDeck(env, deck, await filesOf(deck, upload, fetcher));
  return deck;
}

async function createDeck(env: AdminEnv, entry: Entry, fetcher: Fetcher): Promise<Deck> {
  const { DB } = env;
  const decks = await loadDecks(DB);
  const deck = newDeck(entry, decks);
  assertConsistentWith(decks, deck);
  return storeDeck(env, deck, entry, fetcher);
}

function saveDeck(env: AdminEnv, entry: Entry, fetcher: Fetcher): Promise<Deck> {
  return guardingSave(() => createDeck(env, entry, fetcher), 'Registering a deck failed');
}

async function register(
  request: Request,
  env: AdminEnv,
  origin: string,
  deps: AdminDeps,
): Promise<Response> {
  assertAllowedRequest(request, 'POST', origin);
  const entry = await readEntry(request);
  const deck = await saveDeck(env, entry, deps.fetch);
  return purgeAndRespond(deck, 201, deps.purgeCache);
}

/** Registers a deck from the multipart form the `/admin` screen submits. */
export function registerDeck(
  request: Request,
  env: AdminEnv,
  origin: string,
  deps: AdminDeps,
): Promise<Response> {
  return answering(() => register(request, env, origin, deps));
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

function optionalColumns({ description, links, recording }: Deck): (string | null)[] {
  return [description ?? null, links ? JSON.stringify(links) : null, recording ?? null];
}

function updateValues(deck: Deck): (string | null)[] {
  const { id, slug, title, publishedAt } = deck;
  return [slug, title, publishedAt, ...optionalColumns(deck), id];
}

function updateRow(db: D1Database, deck: Deck): Promise<unknown> {
  return db
    .prepare(UPDATE_DECK_SQL)
    .bind(...updateValues(deck))
    .run();
}

async function applyEdit(
  env: Pick<AdminEnv, 'DB'>,
  id: string,
  body: Parameters<typeof editFields>[0],
): Promise<Deck> {
  const decks = await loadDecks(env.DB);
  const updated = editedDeck(existingDeck(decks, id), editFields(body));
  assertConsistent(validateDecks(withReplaced(decks, updated)));
  await guardingSave(() => updateRow(env.DB, updated), 'Updating a deck failed');
  return updated;
}

async function update(
  request: Request,
  env: Pick<AdminEnv, 'DB'>,
  origin: string,
  id: string,
  deps: Pick<AdminDeps, 'purgeCache'>,
): Promise<Response> {
  assertAllowedRequest(request, 'PUT', origin);
  const body = await readEditBody(request);
  const updated = await applyEdit(env, id, body);
  return purgeAndRespond(updated, 200, deps.purgeCache);
}

/** Updates a deck's editable metadata (`title`, `slug`, `publishedDate`, `description`, `links`, `recording`) from a JSON PUT request. */
export function updateDeck(
  request: Request,
  env: Pick<AdminEnv, 'DB'>,
  origin: string,
  id: string,
  deps: Pick<AdminDeps, 'purgeCache'>,
): Promise<Response> {
  return answering(() => update(request, env, origin, id, deps));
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
