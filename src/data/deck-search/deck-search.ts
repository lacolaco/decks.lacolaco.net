import type { Deck } from '../deck/deck';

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

/** The cell at `index + 1` of the next column, from the cells around it and whether the characters are the same. */
function nextCell(column: readonly number[], index: number, above: number, same: boolean) {
  return Math.min(column[index] + (same ? 0 : 1), column[index + 1] + 1, above + 1);
}

function nextColumn(column: readonly number[], term: readonly string[], char: string): number[] {
  const next = [0];
  term.forEach((termChar, index) =>
    next.push(nextCell(column, index, next[index], termChar === char)),
  );
  return next;
}

/**
 * Sellers' algorithm: whether some substring of `text` is within `maxEdits` edits of `term`. Each column of the
 * edit-distance table holds, in its last cell, the distance to the best substring ending at that character.
 */
class ApproximateSearch {
  constructor(
    private readonly text: readonly string[],
    private readonly term: readonly string[],
    private readonly maxEdits: number,
  ) {}

  /** Reads the text from `index` on with `column` as the current column, and stops at the first match. */
  matchesFrom(column: readonly number[], index: number): boolean {
    return this.isWithin(column) || (index < this.text.length && this.matchesNext(column, index));
  }

  private matchesNext(column: readonly number[], index: number): boolean {
    return this.matchesFrom(nextColumn(column, this.term, this.text[index]), index + 1);
  }

  private isWithin(column: readonly number[]): boolean {
    return column[column.length - 1] <= this.maxEdits;
  }
}

function matchesApproximately(text: readonly string[], term: readonly string[], maxEdits: number) {
  return new ApproximateSearch(text, term, maxEdits).matchesFrom(initialColumn(term), 0);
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

const isEmpty = (terms: readonly string[]): boolean => terms.length === 0;

// A query with no terms filters nothing, so no title is read.
function filterByTerms<T extends Pick<Deck, 'title'>>(
  decks: readonly T[],
  terms: readonly string[],
): T[] {
  return isEmpty(terms) ? [...decks] : searchByTerms(decks, terms);
}

/** Filters decks by title. Exact matches come first, approximate ones after, each in input order. */
export function searchDecks<T extends Pick<Deck, 'title'>>(
  decks: readonly T[],
  query: string,
): T[] {
  return filterByTerms(decks, normalize(query).split(/\s+/).filter(Boolean));
}
