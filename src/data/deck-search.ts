import type { Deck } from './deck';

const MIN_FUZZY_LENGTH = 4;
const LONG_TERM_LENGTH = 8;

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

const fuzzyEdits = (termLength: number): number => (termLength < LONG_TERM_LENGTH ? 1 : 2);

/** No edits below `MIN_FUZZY_LENGTH`, one up to `LONG_TERM_LENGTH`, two from there. */
const allowedEdits = (termLength: number): number =>
  termLength < MIN_FUZZY_LENGTH ? 0 : fuzzyEdits(termLength);

const initialColumn = (term: readonly string[]): number[] =>
  Array.from({ length: term.length + 1 }, (_, row) => row);

function nextCell(
  column: readonly number[],
  next: readonly number[],
  index: number,
  same: boolean,
) {
  return Math.min(column[index] + (same ? 0 : 1), column[index + 1] + 1, next[index] + 1);
}

function nextColumn(column: readonly number[], term: readonly string[], char: string): number[] {
  return term.reduce(
    (next, termChar, index) => [...next, nextCell(column, next, index, termChar === char)],
    [0],
  );
}

function* columns(text: readonly string[], term: readonly string[]): Generator<number[]> {
  let column = initialColumn(term);
  yield column;
  for (const char of text) {
    column = nextColumn(column, term, char);
    yield column;
  }
}

const lastCell = (column: readonly number[]): number => column[column.length - 1];

/** True when some substring of `text` is within `maxEdits` edits of `term` (Sellers' algorithm). */
function matchesApproximately(text: readonly string[], term: readonly string[], maxEdits: number) {
  return [...columns(text, term)].some((column) => lastCell(column) <= maxEdits);
}

type Match = 'exact' | 'approximate' | 'none';

// A year or version number with one digit changed is a different thing, not a typo.
const maxEditsOf = (term: string): number =>
  /^\d+$/.test(term) ? 0 : allowedEdits(Array.from(term).length);

function matchApproximately(title: string, term: string): Match {
  const maxEdits = maxEditsOf(term);
  return maxEdits > 0 && matchesApproximately(Array.from(title), Array.from(term), maxEdits)
    ? 'approximate'
    : 'none';
}

const includesTerm = (title: string, term: string): boolean => title.includes(term);

function matchTerm(title: string, term: string): Match {
  return includesTerm(title, term) ? 'exact' : matchApproximately(title, term);
}

const MATCH_ORDER: Record<Match, number> = { exact: 0, approximate: 1, none: 2 };

/** The weakest match among the terms; a deck matches only as well as its worst term. */
const weakestMatch = (matches: readonly Match[]): Match =>
  matches.reduce<Match>(
    (weakest, match) => (MATCH_ORDER[match] > MATCH_ORDER[weakest] ? match : weakest),
    'exact',
  );

function rankDeck(deck: Pick<Deck, 'title'>, terms: readonly string[]): Match {
  const title = normalize(deck.title);
  return weakestMatch(terms.map((term) => matchTerm(title, term)));
}

interface RankedDeck<T> {
  deck: T;
  rank: Match;
}

const decksRanked = <T>(ranked: readonly RankedDeck<T>[], rank: Match): T[] =>
  ranked.filter((entry) => entry.rank === rank).map((entry) => entry.deck);

function searchByTerms<T extends Pick<Deck, 'title'>>(
  decks: readonly T[],
  terms: readonly string[],
): T[] {
  const ranked = decks.map((deck) => ({ deck, rank: rankDeck(deck, terms) }));
  return [...decksRanked(ranked, 'exact'), ...decksRanked(ranked, 'approximate')];
}

/** Filters decks by title. Exact matches come first, approximate ones after, each in input order. */
export function searchDecks<T extends Pick<Deck, 'title'>>(
  decks: readonly T[],
  query: string,
): T[] {
  return searchByTerms(decks, normalize(query).split(/\s+/).filter(Boolean));
}
