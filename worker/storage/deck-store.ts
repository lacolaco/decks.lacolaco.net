import {
  getDeckPdfUrl,
  getDeckThumbnailPath,
  getDeckUrlId,
  validateDecks,
  type Deck,
  type DeckLink,
  type DeckSource,
} from '../../src/data/deck/deck';

/** The bindings that hold the decks: the `decks` table in D1 and the files registration puts in R2. */
export interface DeckStorage {
  DB: D1Database;
  FILES: R2Bucket;
}

type Bytes = Uint8Array<ArrayBuffer>;

/** A file's bytes and the `Content-Type` it is served with. */
interface FileBody {
  bytes: Bytes;
  contentType: string;
}

/** The files registration stores with a deck: its thumbnail, and the PDF of a PDF deck. */
export interface DeckFiles {
  thumbnail: FileBody;
  pdf?: Bytes;
}

/** The decks of the site, with their rows in D1 and the files registration put in R2. */
export interface DeckStore {
  /** Every deck, newest first. A row that is not a valid deck is logged and left out, so one bad row does not take every page down. */
  readAll(): Promise<Deck[]>;
  /** Puts the files at the paths the site serves them from, then the row. When the row is not written, the files put are removed and the error is thrown. */
  insert(deck: Deck, files: DeckFiles): Promise<void>;
  /** Writes what an edit may change (slug, title, publishedAt, description, links, recording) to the row of the deck's id. */
  update(deck: Deck): Promise<void>;
}

/** A row of the `decks` table (migrations/). `source` and `links` hold JSON. */
interface DeckRow {
  id: string;
  url_id: string;
  slug: string;
  title: string;
  published_at: string;
  source: string;
  description: string | null;
  links: string | null;
  recording_url: string | null;
}

type Column = keyof DeckRow;

const COLUMNS = [
  'id',
  'url_id',
  'slug',
  'title',
  'published_at',
  'source',
  'description',
  'links',
  'recording_url',
] as const satisfies readonly Column[];

const EDITABLE_COLUMNS = [
  'slug',
  'title',
  'published_at',
  'description',
  'links',
  'recording_url',
] as const satisfies readonly Column[];

const SELECT_SQL = `SELECT ${COLUMNS.join(', ')} FROM decks ORDER BY published_at DESC`;
const INSERT_SQL = `INSERT INTO decks (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`;
const UPDATE_SQL = `UPDATE decks SET ${EDITABLE_COLUMNS.map((column) => `${column} = ?`).join(', ')} WHERE id = ?`;

type RowIdentity = Pick<DeckRow, 'id' | 'url_id' | 'slug' | 'title'>;
type RowPublication = Pick<DeckRow, 'published_at' | 'source'>;
type RowOptionals = Pick<DeckRow, 'description' | 'links' | 'recording_url'>;

function encodeIdentity({ id, slug, title }: Deck): RowIdentity {
  return { id, url_id: getDeckUrlId(id), slug, title };
}

function encodePublication({ publishedAt, source }: Deck): RowPublication {
  return { published_at: publishedAt, source: JSON.stringify(source) };
}

function encodeOptionals({ description, links, recording }: Deck): RowOptionals {
  return {
    description: description ?? null,
    links: links === undefined ? null : JSON.stringify(links),
    recording_url: recording ?? null,
  };
}

function encodeDeck(deck: Deck): DeckRow {
  return { ...encodeIdentity(deck), ...encodePublication(deck), ...encodeOptionals(deck) };
}

function valuesOf(row: DeckRow, columns: readonly Column[]): (string | null)[] {
  return columns.map((column) => row[column]);
}

type DeckIdentity = Pick<Deck, 'id' | 'slug' | 'title'>;
type DeckPublication = Pick<Deck, 'publishedAt' | 'source'>;

function decodeIdentity({ id, slug, title }: DeckRow): DeckIdentity {
  return { id, slug, title };
}

function decodePublication({ published_at, source }: DeckRow): DeckPublication {
  return { publishedAt: published_at, source: JSON.parse(source) as DeckSource };
}

function decodeOptionals({ description, links, recording_url }: DeckRow): Partial<Deck> {
  return {
    ...(description === null ? {} : { description }),
    ...(links === null ? {} : { links: JSON.parse(links) as DeckLink[] }),
    ...(recording_url === null ? {} : { recording: recording_url }),
  };
}

function decodeDeck(row: DeckRow): Deck {
  return { ...decodeIdentity(row), ...decodePublication(row), ...decodeOptionals(row) };
}

function throwIfInvalid(errors: readonly string[]): void {
  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
}

function validatedDeck(row: DeckRow): Deck {
  const deck = decodeDeck(row);
  throwIfInvalid(validateDecks([deck]));
  return deck;
}

function logSkippedRow(row: DeckRow, error: unknown): void {
  console.error(`Skipped deck row ${row.id}:`, error);
}

function tryDecodeDeck(row: DeckRow): Deck[] {
  try {
    return [validatedDeck(row)];
  } catch (error) {
    logSkippedRow(row, error);
    return [];
  }
}

async function readAll(db: D1Database): Promise<Deck[]> {
  const { results } = await db.prepare(SELECT_SQL).run<DeckRow>();
  return results.flatMap((row) => tryDecodeDeck(row));
}

interface StoredFile extends FileBody {
  key: string;
}

/** The R2 key of a site path: the path without its leading slash (worker/public-route/files.ts). */
function keyOf(path: string): string {
  return path.slice(1);
}

function assertPdfPath(path: string | null): asserts path is string {
  if (path === null) {
    throw new Error('Only a PDF deck has a PDF.');
  }
}

function pdfKeyOf({ source }: Deck): string {
  const path = getDeckPdfUrl(source);
  assertPdfPath(path);
  return keyOf(path);
}

function pdfFiles(deck: Deck, pdf: Bytes | undefined): StoredFile[] {
  return pdf === undefined
    ? []
    : [{ key: pdfKeyOf(deck), bytes: pdf, contentType: 'application/pdf' }];
}

function storedFiles(deck: Deck, { thumbnail, pdf }: DeckFiles): StoredFile[] {
  return [...pdfFiles(deck, pdf), { key: keyOf(getDeckThumbnailPath(deck)), ...thumbnail }];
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

function insertRow(db: D1Database, deck: Deck): Promise<unknown> {
  return db
    .prepare(INSERT_SQL)
    .bind(...valuesOf(encodeDeck(deck), COLUMNS))
    .run();
}

async function insert(
  db: D1Database,
  bucket: R2Bucket,
  deck: Deck,
  files: DeckFiles,
): Promise<void> {
  const staged = new StagedFiles(bucket);
  await staged.discardOnFailure(async () => {
    await staged.putAll(storedFiles(deck, files));
    await insertRow(db, deck);
  });
}

async function update(db: D1Database, deck: Deck): Promise<void> {
  await db
    .prepare(UPDATE_SQL)
    .bind(...valuesOf(encodeDeck(deck), [...EDITABLE_COLUMNS, 'id']))
    .run();
}

/** The deck store over the given bindings. */
export function deckStore({ DB, FILES }: DeckStorage): DeckStore {
  return {
    readAll: () => readAll(DB),
    insert: (deck, files) => insert(DB, FILES, deck, files),
    update: (deck) => update(DB, deck),
  };
}
