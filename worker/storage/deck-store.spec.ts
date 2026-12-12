import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/data/deck/deck';
import { FIXTURE_DECKS } from '../../src/data/deck/deck.fixture';
import { deckStore, type DeckStore } from './deck-store';
import { storedObjects, useTestStorage } from './test-storage';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.7\nbody');
// A deck of the seeded rows (migrations/0002_seed_decks.sql).
const EXISTING = FIXTURE_DECKS[0];

const PDF_DECK: Deck = {
  id: '01KYAAAAAA00000000PDF00001',
  slug: 'a-pdf-deck',
  title: 'A PDF deck',
  publishedAt: '2026-12-01T00:00:00+09:00',
  source: { kind: 'pdf', file: 'a-pdf-deck-pdf00001.pdf' },
  description: 'About\nthe deck',
  links: [{ title: 'Repository', url: 'https://github.com/lacolaco' }],
  recording: 'https://www.youtube.com/watch?v=abc&t=20',
};

const SLIDES_DECK: Deck = {
  id: '01KYAAAAAA00000000GSD00002',
  slug: 'a-slides-deck',
  title: 'A Google Slides deck',
  publishedAt: '2026-12-02T00:00:00+09:00',
  source: { kind: 'google-slides', presentationId: 'newpresentation1' },
};

const storage = useTestStorage();
let store: DeckStore;
let seeded: Deck[];

beforeEach(async () => {
  store = deckStore(storage);
  seeded = await store.readAll();
});

async function storedDeck(id: string): Promise<Deck | undefined> {
  return (await store.readAll()).find((deck) => deck.id === id);
}

describe('readAll', () => {
  it('reads every seeded deck, newest first', () => {
    expect(seeded.length).toBeGreaterThan(0);
    expect(seeded[0]).toEqual(EXISTING);
    expect(seeded.map((deck) => deck.publishedAt)).toEqual(
      seeded
        .map((deck) => deck.publishedAt)
        .sort()
        .reverse(),
    );
  });

  it('leaves out a row that is not a valid deck and keeps the rest', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const [first, second, third] = seeded;
    await store.update({ ...first, slug: 'Not A Slug' });
    await store.update({ ...second, recording: 'https://example.com/v' });
    // A row edited by hand in D1, outside the store.
    await storage.DB.prepare("UPDATE decks SET source = '{' WHERE id = ?").bind(third.id).run();
    expect(await store.readAll()).toEqual(seeded.slice(3));
    expect(errors).toHaveBeenCalledTimes(3);
    errors.mockRestore();
  });
});

describe('insert', () => {
  it('stores a PDF deck that reads back the same, with its PDF and thumbnail at the paths the site serves', async () => {
    await store.insert(PDF_DECK, {
      pdf: PDF,
      thumbnail: { bytes: PNG, contentType: 'image/png' },
    });
    expect(await store.readAll()).toEqual([PDF_DECK, ...seeded]);
    expect(await storedObjects(storage.FILES)).toEqual([
      { key: 'pdf/a-pdf-deck-pdf00001.pdf', size: PDF.byteLength, contentType: 'application/pdf' },
      { key: 'pdf/a-pdf-deck-pdf00001.png', size: PNG.byteLength, contentType: 'image/png' },
    ]);
  });

  it('stores a Google Slides deck with its thumbnail under its URL id', async () => {
    await store.insert(SLIDES_DECK, { thumbnail: { bytes: PNG, contentType: 'image/png' } });
    expect(await storedDeck(SLIDES_DECK.id)).toEqual(SLIDES_DECK);
    expect(await storedObjects(storage.FILES)).toEqual([
      { key: 'thumbnails/gsd00002.png', size: PNG.byteLength, contentType: 'image/png' },
    ]);
  });

  it('removes the files it put and throws when D1 refuses the row', async () => {
    const duplicate: Deck = {
      ...PDF_DECK,
      id: EXISTING.id,
      source: { kind: 'pdf', file: 'x.pdf' },
    };
    await expect(
      store.insert(duplicate, { pdf: PDF, thumbnail: { bytes: PNG, contentType: 'image/png' } }),
    ).rejects.toThrow();
    expect(await storedObjects(storage.FILES)).toEqual([]);
    expect(await store.readAll()).toEqual(seeded);
  });
});

describe('update', () => {
  it('writes the editable fields and reads them back', async () => {
    const edited: Deck = {
      ...EXISTING,
      slug: 'renamed-deck',
      title: 'Updated title',
      publishedAt: '2026-10-01T00:00:00+09:00',
      description: 'Line one\nLine two',
      links: [{ title: 'Repository', url: 'https://github.com/lacolaco' }],
      recording: 'https://www.youtube.com/watch?v=abc&t=20',
    };
    await store.update(edited);
    expect(await storedDeck(EXISTING.id)).toEqual(edited);

    await store.update(EXISTING);
    expect(await store.readAll()).toEqual(seeded);
  });

  it('keeps the source, which no edit changes', async () => {
    await store.update({ ...EXISTING, source: { kind: 'pdf', file: 'other.pdf' } });
    expect(await store.readAll()).toEqual(seeded);
  });
});
