import { FIXTURE_DECKS } from '../deck/deck.fixture';
import { resolveDeckPath, type DeckPathVerdict } from './deck-path';

// The url ids of these fixture decks are mh6w7ey1 and 73rmzfje.
const [whyWriteTests, , whenToWriteTests] = FIXTURE_DECKS;
const DECK_PATH = '/why-write-tests-mh6w7ey1';
const redirect = (location: string): DeckPathVerdict => ({ kind: 'redirect', location });
const NOT_FOUND: DeckPathVerdict = { kind: 'not-found' };

describe('resolveDeckPath', () => {
  it.each<[string, DeckPathVerdict]>([
    // A deck's page.
    [DECK_PATH, { kind: 'deck', deck: whyWriteTests }],
    ['/when-to-write-tests-73rmzfje', { kind: 'deck', deck: whenToWriteTests }],
    // Other spellings of a deck's page.
    ['/mh6w7ey1', redirect(DECK_PATH)],
    ['/MH6W7EY1', redirect(DECK_PATH)],
    ['/mh6w7ey1/', redirect(DECK_PATH)],
    ['/old-slug-mh6w7ey1', redirect(DECK_PATH)],
    ['/WHY-WRITE-TESTS-MH6W7EY1', redirect(DECK_PATH)],
    ['/a-very-old-name-MH6W7EY1/', redirect(DECK_PATH)],
    [`${DECK_PATH}/`, redirect(DECK_PATH)],
    // A deck's admin page.
    ['/admin/decks/mh6w7ey1', { kind: 'admin-deck', deck: whyWriteTests }],
    // Not a page of any deck.
    ['/', NOT_FOUND],
    ['/sitemap.xml', NOT_FOUND],
    ['/nope', NOT_FOUND],
    ['/nope-00000000', NOT_FOUND],
    ['/00000000', NOT_FOUND],
    ['/toString', NOT_FOUND],
    ['/__proto__', NOT_FOUND],
    ['/-mh6w7ey1', NOT_FOUND],
    ['/mh6w7ey1x', NOT_FOUND],
    [`${DECK_PATH}//`, NOT_FOUND],
    [`/nested${DECK_PATH}`, NOT_FOUND],
    [`${DECK_PATH}/extra`, NOT_FOUND],
    ['/admin/decks/MH6W7EY1', NOT_FOUND],
    ['/admin/decks/mh6w7ey1/', NOT_FOUND],
    ['/admin/decks/zzzzzzzz', NOT_FOUND],
    ['/admin/decks/new', NOT_FOUND],
    ['/admin/decks/', NOT_FOUND],
    ['/admin/decks/why-write-tests-mh6w7ey1', NOT_FOUND],
    ['/admin/mh6w7ey1', NOT_FOUND],
  ])('resolves %s', (path, verdict) => {
    expect(resolveDeckPath(path, FIXTURE_DECKS)).toEqual(verdict);
  });
});
