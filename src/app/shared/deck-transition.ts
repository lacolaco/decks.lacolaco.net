import { Service, signal } from '@angular/core';

@Service()
export class DeckTransition {
  /** Route segment of the deck the running navigation enters or leaves; its list card carries the shared name. */
  readonly segment = signal<string | null>(null);
}
