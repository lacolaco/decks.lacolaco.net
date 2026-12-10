import { validateDecks, type Deck, type DeckLink, type DeckSource } from '../src/data/deck';

/** A row of the `decks` table (migrations/0001_create_decks.sql, 0003_add_recording_url.sql). */
export interface DeckRow {
  id: string;
  slug: string;
  title: string;
  published_at: string;
  source: string;
  description: string | null;
  links: string | null;
  recording_url: string | null;
}

const SELECT_DECKS =
  'SELECT id, slug, title, published_at, source, description, links, recording_url FROM decks ORDER BY published_at DESC';

type DeckIdentity = Pick<Deck, 'id' | 'slug' | 'title'>;
type DeckPublication = Pick<Deck, 'publishedAt' | 'source'>;

function deckIdentity(row: DeckRow): DeckIdentity {
  return { id: row.id, slug: row.slug, title: row.title };
}

function deckPublication(row: DeckRow): DeckPublication {
  return { publishedAt: row.published_at, source: JSON.parse(row.source) as DeckSource };
}

function deckOptionals(row: DeckRow): Partial<Deck> {
  return {
    ...(row.description === null ? {} : { description: row.description }),
    ...(row.links === null ? {} : { links: JSON.parse(row.links) as DeckLink[] }),
    ...(row.recording_url === null ? {} : { recording: row.recording_url }),
  };
}

function parseDeckRow(row: DeckRow): Deck {
  return { ...deckIdentity(row), ...deckPublication(row), ...deckOptionals(row) };
}

function throwIfInvalid(errors: readonly string[]): void {
  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
}

function validatedDeck(row: DeckRow): Deck {
  const deck = parseDeckRow(row);
  throwIfInvalid(validateDecks([deck]));
  return deck;
}

function logSkippedRow(row: DeckRow, error: unknown): void {
  console.error(`Skipped deck row ${row.id}:`, error);
}

function tryParseDeckRow(row: DeckRow): Deck[] {
  try {
    return [validatedDeck(row)];
  } catch (error) {
    logSkippedRow(row, error);
    return [];
  }
}

/**
 * Turns the rows into decks. This is the only place the stored JSON text is read.
 * A row that is not a valid deck is logged and left out, so one bad row does not take every page down.
 */
export function parseDeckRows(rows: readonly DeckRow[]): Deck[] {
  return rows.flatMap((row) => tryParseDeckRow(row));
}

/** Reads every deck, newest first. */
export async function loadDecks(db: D1Database): Promise<Deck[]> {
  const { results } = await db.prepare(SELECT_DECKS).run<DeckRow>();
  return parseDeckRows(results);
}
