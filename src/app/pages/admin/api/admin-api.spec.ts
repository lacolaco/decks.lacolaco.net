import { TestBed } from '@angular/core/testing';
import { FIXTURE_DECKS } from '../../../../data/deck/deck.fixture';
import type { DeckEditFields } from '../../../../data/deck-entry/deck-entry';
import { DECK_UPDATER } from './admin-api';

const DECK = FIXTURE_DECKS[0];

const FIELDS: DeckEditFields = {
  title: DECK.title,
  slug: DECK.slug,
  publishedDate: '2024-01-01',
  description: '',
  links: [],
  recording: '',
};

describe('DECK_UPDATER', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function update(status: number, body: unknown) {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json(body, { status })));
    return TestBed.inject(DECK_UPDATER)({ id: DECK.id, fields: FIELDS });
  }

  it('reports the deck the server stored', async () => {
    const result = await update(200, { id: DECK.id, path: '/x', deck: DECK, cachePurged: true });
    expect(result).toEqual({ ok: true, path: '/x', deck: DECK, cachePurged: true });
  });

  it('fails a success answer that carries no deck', async () => {
    const result = await update(200, { id: DECK.id, path: '/x', cachePurged: true });
    expect(result).toEqual({
      ok: false,
      errors: [{ field: 'form', message: 'The server answered HTTP 200.' }],
    });
  });
});
