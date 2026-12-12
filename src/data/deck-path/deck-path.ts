import { getDeckPath, getDeckUrlId, type Deck } from '../deck/deck';
import { getAdminDeckEditPath } from '../deck-entry/deck-entry';

/**
 * What a path means among the decks: a deck's page, its admin page, another spelling of a deck's page that
 * redirects to it, or none of these. The Worker and the Angular router both route by it.
 */
export type DeckPathVerdict =
  | { kind: 'deck'; deck: Deck }
  | { kind: 'admin-deck'; deck: Deck }
  | { kind: 'redirect'; location: string }
  | { kind: 'not-found' };

export type DeckRedirect = Extract<DeckPathVerdict, { kind: 'redirect' }>;

const SINGLE_SEGMENT_PATH_PATTERN = /^\/([^/]+)\/?$/;
const URL_ID_PATTERN = /^[0-9a-z]{8}$/i;
const SLUG_WITH_ID_PATTERN = /^.+-([0-9a-z]{8})$/i;

function toUrlId(id: string): string {
  return id.toLowerCase();
}

function idOfSlug(segment: string): string | null {
  const slugMatch = SLUG_WITH_ID_PATTERN.exec(segment);
  return slugMatch === null ? null : toUrlId(slugMatch[1]);
}

function idOfSegment(segment: string): string | null {
  return URL_ID_PATTERN.test(segment) ? toUrlId(segment) : idOfSlug(segment);
}

/** The url id a one-segment path names, as the url id alone or after a slug, in any case and with a trailing slash. */
function urlIdOfPath(path: string): string | null {
  const pathMatch = SINGLE_SEGMENT_PATH_PATTERN.exec(path);
  return pathMatch === null ? null : idOfSegment(pathMatch[1]);
}

function deckOfUrlId(decks: readonly Deck[], urlId: string | null): Deck | undefined {
  return urlId === null ? undefined : decksByUrlId(decks).get(urlId);
}

function decksByUrlId(decks: readonly Deck[]): Map<string, Deck> {
  return new Map(decks.map((deck) => [getDeckUrlId(deck), deck]));
}

function redirectOf(path: string, deck: Deck | undefined): DeckRedirect | null {
  const location = deck === undefined ? path : getDeckPath(deck);
  return location === path ? null : { kind: 'redirect', location };
}

function adminPageVerdict(deck: Deck | undefined): DeckPathVerdict {
  return deck === undefined ? { kind: 'not-found' } : { kind: 'admin-deck', deck };
}

function pageVerdict(deck: Deck | undefined, adminDeck: Deck | undefined): DeckPathVerdict {
  return deck === undefined ? adminPageVerdict(adminDeck) : { kind: 'deck', deck };
}

function pageOf(path: string, decks: readonly Deck[]): DeckPathVerdict {
  return pageVerdict(
    decks.find((deck) => getDeckPath(deck) === path),
    decks.find((deck) => getAdminDeckEditPath(deck) === path),
  );
}

/** What `path`, as the URL spells it, means among `decks`. */
export function resolveDeckPath(path: string, decks: readonly Deck[]): DeckPathVerdict {
  return redirectOf(path, deckOfUrlId(decks, urlIdOfPath(path))) ?? pageOf(path, decks);
}
