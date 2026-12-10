-- The URL of the event's official recording of the talk on YouTube (Deck.recording in src/data/deck.ts), apart from the related links.
ALTER TABLE decks ADD COLUMN recording_url TEXT;
