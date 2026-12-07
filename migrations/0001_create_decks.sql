-- One row per deck. `source` is the JSON of DeckSource and `links` the JSON of DeckLink[] (src/data/deck.ts).
-- `url_id` is the last 8 characters of `id`, lowercased: the part of the URL that identifies a deck.
CREATE TABLE decks (
  id TEXT PRIMARY KEY,
  url_id TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  source TEXT NOT NULL,
  description TEXT,
  links TEXT
);
