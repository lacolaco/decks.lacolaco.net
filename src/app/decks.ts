import {
  InjectionToken,
  PLATFORM_ID,
  REQUEST_CONTEXT,
  TransferState,
  inject,
  makeStateKey,
} from '@angular/core';
import { isPlatformServer } from '@angular/common';
import type { Deck, DeckRequestContext } from '../data/deck';

const DECKS_STATE_KEY = makeStateKey<readonly Deck[]>('decks');

function serverDecks(state: TransferState): readonly Deck[] {
  const { decks } = inject(REQUEST_CONTEXT) as DeckRequestContext;
  state.set(DECKS_STATE_KEY, decks);
  return decks;
}

function requireDecks(decks: readonly Deck[] | null): asserts decks is readonly Deck[] {
  if (decks === null) {
    throw new Error('The page carries no deck data.');
  }
}

function browserDecks(state: TransferState): readonly Deck[] {
  const decks = state.get(DECKS_STATE_KEY, null);
  requireDecks(decks);
  return decks;
}

/**
 * Every deck. The Worker reads them from D1 and hands them to the server render as the request context;
 * the server render copies them into `TransferState`, so the browser takes them from the page it hydrates.
 */
export const DECKS = new InjectionToken<readonly Deck[]>('DECKS', {
  providedIn: 'root',
  factory: () => {
    const state = inject(TransferState);
    return isPlatformServer(inject(PLATFORM_ID)) ? serverDecks(state) : browserDecks(state);
  },
});
