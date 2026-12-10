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

function parseDeckRow(row: DeckRow): Deck {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    publishedAt: row.published_at,
    source: JSON.parse(row.source) as DeckSource,
    ...(row.description === null ? {} : { description: row.description }),
    ...(row.links === null ? {} : { links: JSON.parse(row.links) as DeckLink[] }),
    ...(row.recording_url === null ? {} : { recording: row.recording_url }),
  };
}

/**
 * Turns the rows into decks. This is the only place the stored JSON text is read.
 * A row that is not a valid deck is logged and left out, so one bad row does not take every page down.
 */
export function parseDeckRows(rows: readonly DeckRow[]): Deck[] {
  const decks: Deck[] = [];
  for (const row of rows) {
    try {
      const deck = parseDeckRow(row);
      const errors = validateDecks([deck]);
      if (errors.length > 0) {
        throw new Error(errors.join('; '));
      }
      decks.push(deck);
    } catch (error) {
      console.error(`Skipped deck row ${row.id}:`, error);
    }
  }
  return decks;
}

/** Reads every deck, newest first. */
export async function loadDecks(db: D1Database): Promise<Deck[]> {
  const { results } = await db.prepare(SELECT_DECKS).run<DeckRow>();
  return parseDeckRows(results);
}
