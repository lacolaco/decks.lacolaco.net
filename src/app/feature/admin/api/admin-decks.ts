import { Service, inject, signal } from '@angular/core';
import { getDeckUrlId, type Deck } from '../../../../data/deck/deck';
import { DECKS } from '../../../core/decks/decks';

/** Client-side view of the registered decks for the admin pages, kept current after edits. */
@Service()
export class AdminDecks {
  private readonly state = signal<readonly Deck[]>(inject(DECKS));
  readonly decks = this.state.asReadonly();

  byUrlId(urlId: string): Deck | undefined {
    return this.state().find((deck) => getDeckUrlId(deck) === urlId);
  }

  replace(updated: Deck): void {
    this.state.update((list) => list.map((deck) => (deck.id === updated.id ? updated : deck)));
  }
}
