import { validateDecks, type Deck, type DeckLink, type DeckSource } from '../src/data/deck';

/** A row of the `decks` table (migrations/0001_create_decks.sql). */
export interface DeckRow {
  id: string;
  slug: string;
  title: string;
  published_at: string;
  source: string;
  description: string | null;
  links: string | null;
}

const SELECT_DECKS =
  'SELECT id, slug, title, published_at, source, description, links FROM decks ORDER BY published_at DESC';

/** Turns the rows into decks. This is the only place the stored JSON text is read, and it throws on a row that is not a valid deck. */
export function parseDeckRows(rows: readonly DeckRow[]): Deck[] {
  const decks = rows.map((row): Deck => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    publishedAt: row.published_at,
    source: JSON.parse(row.source) as DeckSource,
    ...(row.description === null ? {} : { description: row.description }),
    ...(row.links === null ? {} : { links: JSON.parse(row.links) as DeckLink[] }),
  }));
  const errors = validateDecks(decks);
  if (errors.length > 0) {
    throw new Error(`Invalid deck rows: ${errors.join('; ')}`);
  }
  return decks;
}

/** Reads every deck, newest first. */
export async function loadDecks(db: D1Database): Promise<Deck[]> {
  const { results } = await db.prepare(SELECT_DECKS).run<DeckRow>();
  return parseDeckRows(results);
}
