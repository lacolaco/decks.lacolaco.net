import type { Deck } from './deck';

const MIN_FUZZY_LENGTH = 4;
const LONG_TERM_LENGTH = 8;

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}

function allowedEdits(termLength: number): number {
  if (termLength < MIN_FUZZY_LENGTH) {
    return 0;
  }
  return termLength < LONG_TERM_LENGTH ? 1 : 2;
}

/** True when some substring of `text` is within `maxEdits` edits of `term` (Sellers' algorithm). */
function matchesApproximately(text: readonly string[], term: readonly string[], maxEdits: number) {
  let column = Array.from({ length: term.length + 1 }, (_, row) => row);
  if (column[term.length] <= maxEdits) {
    return true;
  }
  for (const char of text) {
    const next = [0];
    for (let row = 1; row <= term.length; row++) {
      const substitution = column[row - 1] + (term[row - 1] === char ? 0 : 1);
      next.push(Math.min(substitution, column[row] + 1, next[row - 1] + 1));
    }
    if (next[term.length] <= maxEdits) {
      return true;
    }
    column = next;
  }
  return false;
}

type Match = 'exact' | 'approximate' | 'none';

function matchTerm(title: string, term: string): Match {
  if (title.includes(term)) {
    return 'exact';
  }
  const termChars = Array.from(term);
  // A year or version number with one digit changed is a different thing, not a typo.
  const maxEdits = /^\d+$/.test(term) ? 0 : allowedEdits(termChars.length);
  return maxEdits > 0 && matchesApproximately(Array.from(title), termChars, maxEdits)
    ? 'approximate'
    : 'none';
}

/** Filters decks by title. Exact matches come first, approximate ones after, each in input order. */
export function searchDecks<T extends Pick<Deck, 'title'>>(
  decks: readonly T[],
  query: string,
): T[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return [...decks];
  }
  const exact: T[] = [];
  const approximate: T[] = [];
  for (const deck of decks) {
    const title = normalize(deck.title);
    const matches = terms.map((term) => matchTerm(title, term));
    if (matches.includes('none')) {
      continue;
    }
    (matches.includes('approximate') ? approximate : exact).push(deck);
  }
  return [...exact, ...approximate];
}
