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

/**
 * Every deck. The Worker reads them from D1 and hands them to the server render as the request context;
 * the server render copies them into `TransferState`, so the browser takes them from the page it hydrates.
 */
export const DECKS = new InjectionToken<readonly Deck[]>('DECKS', {
  providedIn: 'root',
  factory: () => {
    const state = inject(TransferState);
    if (isPlatformServer(inject(PLATFORM_ID))) {
      const { decks } = inject(REQUEST_CONTEXT) as DeckRequestContext;
      state.set(DECKS_STATE_KEY, decks);
      return decks;
    }
    const decks = state.get(DECKS_STATE_KEY, null);
    if (decks === null) {
      throw new Error('The page carries no deck data.');
    }
    return decks;
  },
});
